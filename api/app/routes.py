import asyncio
import hashlib
import json
import os
import re
import secrets
from collections import Counter
from datetime import timedelta
from uuid import uuid4

import httpx
from fastapi import APIRouter, Cookie, Depends, HTTPException, Query, Response
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from . import providers, schemas
from .community_routes import exclusions, snapshot
from .content import questions, seed_demo
from .db import Encounter, Memory, Message, Room, User, get_db, iso_now, now
from .deployment import PUBLIC_DEPLOYMENT
from .security import COOKIE, charge, current_user, end_session, lock_user, password_hash, reserve_adaption, sign_in, verify_password

router = APIRouter(prefix="/api/v1")
DB = Depends(get_db)
AUTH = Depends(current_user)
MAX_TURNS = max(1, min(4, int(os.getenv("MAX_AI_CONVERSATION_TURNS", "4"))))
PROVIDER_ERRORS = (httpx.HTTPError, ValueError, TypeError, AttributeError, TimeoutError)


def missing():
    return HTTPException(404, "対象が見つかりません。")


def personal(user):
    return {"id": user.id, "handle": user.handle, "profile": user.profile, "persona": user.persona,
            "publication": user.publication or {"mode": "private", "fields": [], "memory_ids": []},
            "demo": user.demo}


@router.post("/auth/register", status_code=201)
def register(data: schemas.Register, response: Response, db=DB):
    user = User(handle=data.handle, password=password_hash(data.password),
                profile=schemas.Profile(name=data.name).model_dump())
    db.add(user)
    try:
        db.flush()
        sign_in(db, user, response)
    except IntegrityError:
        raise HTTPException(409, "このユーザーIDはすでに使用されています。")
    return personal(user)


@router.post("/auth/login")
def login(data: schemas.Credentials, response: Response, db=DB):
    user = db.scalar(select(User).where(User.handle == data.handle))
    if not verify_password(data.password, user.password if user else None):
        raise HTTPException(401, "ユーザーIDとパスワードを確認してください。")
    sign_in(db, user, response)
    return personal(user)


@router.post("/auth/demo")
def demo(data: schemas.Demo, response: Response, db=DB):
    if os.getenv("ENABLE_DEMO", "true").lower() != "true":
        raise missing()
    user = seed_demo(db, data.handle)
    user.handle = f"demo-{data.handle}-{secrets.token_hex(6)}"
    sign_in(db, user, response)
    return personal(user)


@router.post("/auth/logout", status_code=204)
def logout(response: Response, db=DB, token: str | None = Cookie(default=None, alias=COOKIE)):
    end_session(db, token, response)


@router.get("/users/me")
def me(user=AUTH):
    return personal(user)


@router.put("/users/me")
def profile(data: schemas.Profile, user=AUTH, db=DB):
    user.profile = data.model_dump()
    db.commit()
    return personal(user)


@router.delete("/users/me", status_code=204)
def delete_account(response: Response, user=AUTH, db=DB):
    db.delete(user)
    db.commit()
    response.delete_cookie(COOKIE)


@router.get("/personas/interview/{mode}")
def interview(mode: schemas.Mode, user=AUTH):
    draft = user.drafts.get(mode, {})
    return {"questions": questions(mode, draft.get("answers", {})), "draft": draft}


@router.put("/personas/interview")
def draft_interview(data: schemas.Interview, user=AUTH, db=DB):
    user = lock_user(db, user.id)
    user.drafts = {**user.drafts, data.mode: data.model_dump()}
    db.commit()
    return {"questions": questions(data.mode, data.answers)}


@router.post("/personas/create")
def create_persona(data: schemas.Interview, user=AUTH, db=DB):
    prompts = questions(data.mode, data.answers)
    answers = [{"question": question, "answer": data.answers[str(index)]}
               for index, question in enumerate(prompts) if data.answers.get(str(index))]
    if not answers:
        raise HTTPException(422, "回答を1つ以上入力してください。")
    charge(db, user, "persona")
    quick = data.mode == "quick"
    user.persona = {"pronoun": data.pronoun or "私", "tone": data.tone, "answers": answers,
                    "challenge": data.answers.get("1" if quick else "3", ""),
                    "goal": data.answers.get("2" if quick else "15", ""),
                    "year_goal": data.year_goal}
    user.drafts = {**user.drafts, data.mode: data.model_dump()}
    db.commit()
    return personal(user)


def timestamp(value):
    return (value if value.tzinfo else value.replace(tzinfo=now().tzinfo)).isoformat()


def memory_data(row):
    return {**row.data, "id": row.id, "created_at": timestamp(row.created_at)}


def owned_memories(db, owner):
    rows = db.scalars(select(Memory).where(Memory.owner == owner))
    return sorted((memory_data(row) for row in rows), key=lambda item: item["date"], reverse=True)


@router.get("/memories")
def memories(q: str = "", month: int | None = None, user=AUTH, db=DB):
    term = q.casefold().strip()
    return [item for item in owned_memories(db, user.id)
            if (not term or term in (item["title"] + " " + item["body"]).casefold())
            and (month is None or int(item["date"][5:7]) == month)]


async def analyze(text):
    try:
        return await asyncio.wait_for(providers.emotion_provider.analyze(text), timeout=providers.TIMEOUT)
    except PROVIDER_ERRORS:
        return None


async def store_memory(data, db, record):
    values = data.model_dump(mode="json")
    if not values["emotion"]:
        values["emotion"] = await analyze(values["body"]) or "中立"
    record.data = {**values, "updated_at": iso_now()}
    db.add(record)
    db.commit()
    return memory_data(record)


@router.post("/memories", status_code=201)
async def create_memory(data: schemas.MemoryInput, user=AUTH, db=DB):
    return await store_memory(data, db, Memory(owner=user.id))


def get_owned(db, model, item, user):
    result = db.scalar(select(model).where(model.id == item, model.owner == user.id))
    if not result:
        raise missing()
    return result


@router.put("/memories/{item}")
async def update_memory(item: str, data: schemas.MemoryInput, user=AUTH, db=DB):
    return await store_memory(data, db, get_owned(db, Memory, item, user))


@router.delete("/memories/{item}", status_code=204)
def delete_memory(item: str, user=AUTH, db=DB):
    db.delete(get_owned(db, Memory, item, user))
    db.commit()


def publication_mode(user):
    return (user.publication or {}).get("mode", "private")


def public_details(db, user, viewer=None):
    publication = user.publication or {}
    fields = publication.get("fields", [])
    profile = {key: value for key, value in user.profile.items() if key == "name" or key in fields}
    persona = {key: (user.persona or {}).get(key, "") for key in ("challenge", "goal") if key in fields}
    allowed = set(publication.get("memory_ids", []))
    items = [item for item in owned_memories(db, user.id) if item["id"] in allowed and item["public"]]
    common = sorted(set(viewer.profile.get("hobbies", [])) & set(profile.get("hobbies", []))) if viewer else []
    return {"id": user.id, "profile": profile, **persona, "memories": items,
            "mode": publication_mode(user), "common": common}


@router.put("/personas/publication")
def publication(data: schemas.Publication, user=AUTH, db=DB):
    user = lock_user(db, user.id)
    if data.mode != "private" and not user.persona:
        raise HTTPException(409, "公開する前に分身AIを作成してください。")
    allowed = {item["id"] for item in owned_memories(db, user.id) if item["public"]}
    if not set(data.memory_ids) <= allowed:
        raise HTTPException(422, "公開許可した思い出だけを選択してください。")
    user.publication = data.model_dump()
    user.listed = data.mode != "private"
    db.commit()
    return personal(user)


@router.get("/personas")
def discover(user=AUTH, db=DB):
    blocked, _ = exclusions(db, user.id)
    other_users = db.scalars(select(User).where(User.listed.is_(True), User.id.not_in(blocked | {user.id})).order_by(User.handle))
    return [public_details(db, item, user) for item in other_users]


def target_for(db, user, target_id, encounter=False):
    target = db.get(User, target_id, populate_existing=True)
    if not target or not target.persona or (target.id != user.id and target.id in exclusions(db, user.id)[0]):
        raise missing()
    if encounter:
        if user.id == target.id or publication_mode(user) != "encounters" or publication_mode(target) != "encounters":
            raise HTTPException(403, "両方の分身でAI同士の交流を許可してください。")
    elif target.id != user.id and publication_mode(target) not in ("chat", "encounters"):
        raise missing()
    return target


def model_context(db, user, public, year=2026):
    if not public:
        yearly = snapshot(db, user.id, year)
        context = {**user.profile, **(user.persona or {})} if year == 2026 else {}
        records = [item for item in owned_memories(db, user.id) if item["date"][:4] == str(year)]
        if yearly:
            data = yearly.data
            context.pop("occupation", None)
            context.update(name=data["display_name"], bio=data.get("bio", ""), hobbies=data.get("interests", []))
            context["yearly_profile"] = {
                field: data.get(field, []) for field in ("experiences", "values", "interests", "skills", "goals")
            }
            for field in ("pronoun", "tone", "personality"):
                if data.get(field):
                    context[field] = data[field]
            for experience in dict.fromkeys(data.get("experiences", [])):
                reference = hashlib.sha256(f"{year}:{experience}".encode()).hexdigest()[:24]
                records.append({"id": "experience-" + reference, "title": experience, "body": experience,
                                "date": f"{year:04d}", "category": "経験"})
        return {**context, "year": year}, records
    details = public_details(db, user)
    persona = {**details["profile"], **{key: details[key] for key in ("goal", "challenge") if key in details}}
    if "style" in (user.publication or {}).get("fields", []):
        persona.update({key: (user.persona or {}).get(key, "") for key in ("pronoun", "tone")})
    return persona, details["memories"]


def public_version(db, user):
    blob = json.dumps(model_context(db, user, True), sort_keys=True, ensure_ascii=False)
    return hashlib.sha256(blob.encode()).hexdigest()


def ranked_memories(items, text, year=2026):
    relevant = ("思い出", str(year), "今年", "経験", "頑張", "挑戦", "趣味", "仕事", "資格", "旅", "写真")
    folded = text.casefold()
    matching = [item for item in items if any(word and word.casefold() in folded for word in (item["title"], item["category"]))]
    return (matching or (items if any(word in folded for word in relevant) else []))[:4]


async def reply(persona, items, history, text, emotion, *, chat=False):
    if PUBLIC_DEPLOYMENT and not chat:
        raise ValueError("Persona encounters are unavailable in public deployment")
    provider = providers.adaption_persona_provider if chat and providers.PERSONA_MODE == "adaption" else providers.persona_provider
    return await asyncio.wait_for(provider.generate_reply(
        persona, items, history, text, emotion), timeout=providers.TIMEOUT)


def chat_room(db, user, target_id, year=2026):
    return db.scalar(select(Room).where(Room.owner == user.id, Room.target == target_id, Room.year == year)
                     .order_by(Room.created_at, Room.id))


def messages(db, room):
    if not room:
        return []
    records = db.scalars(select(Message).where(Message.room == room.id).order_by(Message.created_at, Message.id))
    return [{**record.data, "id": record.id, "created_at": timestamp(record.created_at)} for record in records]


def visible_messages(history, available, version=None):
    allowed = {item["id"] for item in available}
    return [{**{key: value for key, value in message.items() if key != "public_version"},
             "citations": [item for item in message.get("citations", []) if item["id"] in allowed]}
            for message in history if not version or message["role"] == "user" or message.get("public_version") == version]


def own_chat_year(db, user, year):
    if year > now().year:
        raise HTTPException(409, "未来の年度はプロフィールの記録まで利用できます。")
    return (year == 2026 and bool(user.persona)) or snapshot(db, user.id, year) is not None


@router.get("/chats")
def chat_history(target: str | None = None, year: int = Query(2026, ge=1900, le=2100), user=AUTH, db=DB):
    if target and target != user.id:
        if PUBLIC_DEPLOYMENT or year != 2026:
            raise missing()
        partner = target_for(db, user, target)
    else:
        if not own_chat_year(db, user, year):
            return []
        partner = user
    public = partner.id != user.id
    _, available = model_context(db, partner, public, year)
    version = public_version(db, partner) if public else None
    return visible_messages(messages(db, chat_room(db, user, partner.id, year)), available, version)


@router.post("/chats/send")
async def chat_send(data: schemas.ChatInput, user=AUTH, db=DB):
    year = data.year
    if not own_chat_year(db, user, year):
        raise HTTPException(409, "先に対象年度のプロフィールを保存してください。")
    public = bool(data.target and data.target != user.id)
    if public and (PUBLIC_DEPLOYMENT or year != 2026):
        raise missing()
    partner = target_for(db, user, data.target) if public else user
    paid = providers.PERSONA_MODE == "adaption"
    if not paid:
        charge(db, user, "chat")
    history = messages(db, chat_room(db, user, partner.id, year))
    context, available = model_context(db, partner, public, year)
    version = public_version(db, partner) if public else None
    context_history = visible_messages(history, available, version)[-12:]
    inputs = ranked_memories(available, data.message, year)
    if not public and re.match(r"^(その|それ|あの|当時)", data.message.strip()):
        latest_reply = next((turn for turn in reversed(context_history) if turn["role"] == "ai"), {})
        previous_ids = {citation["id"] for citation in latest_reply.get("citations", [])}
        inputs = list({item["id"]: item for item in
                       [*inputs, *(item for item in available if item["id"] in previous_ids)]}.values())[:4]
    db.commit()
    emotion = await analyze(data.message)
    if paid:
        charge(db, user, "chat")
        reserve_adaption(db)
        db.commit()
    try:
        result = await reply(context, inputs, context_history, data.message, emotion, chat=True)
    except PROVIDER_ERRORS:
        raise HTTPException(503, "AIの応答を取得できませんでした。時間をおいてお試しください。")
    lock_user(db, user.id)
    if public:
        partner = target_for(db, user, partner.id)
    else:
        partner = db.get(User, user.id, populate_existing=True)
        if not partner or not own_chat_year(db, partner, year):
            raise missing()
    _, new_items = model_context(db, partner, public, year)
    if public and public_version(db, partner) != version:
        raise HTTPException(409, "分身の公開情報が変更されました。もう一度お試しください。")
    room = chat_room(db, user, partner.id, year)
    if not room:
        room = Room(owner=user.id, target=partner.id, year=year)
        db.add(room)
        db.flush()
    sent_at = now()
    user_message = Message(room=room.id, created_at=sent_at, data={"role": "user", "text": data.message, "emotion": emotion})
    ai = Message(room=room.id, created_at=sent_at + timedelta(microseconds=1), data={"role": "ai", "text": result["reply"], "public_version": version, "citations": [
        {"id": item["id"], "title": item["title"]} for item in inputs if item["id"] in result["memory_ids"]]})
    db.add_all([user_message, ai])
    db.commit()
    return visible_messages(messages(db, room), new_items, version)


@router.delete("/chats", status_code=204)
def clear_chat(target: str | None = None, year: int = Query(2026, ge=1900, le=2100), user=AUTH, db=DB):
    if target and target != user.id and (PUBLIC_DEPLOYMENT or year != 2026):
        raise missing()
    lock_user(db, user.id)
    room = chat_room(db, user, target or user.id, year)
    if room:
        db.delete(room)
        db.commit()


@router.put("/chats/messages/{item}/feedback")
def feedback(item: str, data: schemas.Rating, user=AUTH, db=DB):
    record = db.scalar(select(Message).join(Room, Room.id == Message.room).where(Message.id == item, Room.owner == user.id))
    if not record or record.data["role"] != "ai":
        raise missing()
    room = db.get(Room, record.room)
    if room.target != user.id and PUBLIC_DEPLOYMENT:
        raise missing()
    partner = target_for(db, user, room.target) if room.target != user.id else user
    if partner.id != user.id and record.data.get("public_version") != public_version(db, partner):
        raise missing()
    record.data = {**record.data, "rating": data.rating}
    db.commit()
    return {"rating": data.rating}


def encounter_result(record):
    return {"id": record.id, "target": record.target, "status": record.status,
            **{key: value for key, value in record.data.items() if key not in ("claim", "versions")}}


def locked_encounter(db, record_id, user):
    record = db.scalar(select(Encounter).where(Encounter.id == record_id, Encounter.owner == user.id)
                       .with_for_update().execution_options(populate_existing=True))
    if not record:
        raise missing()
    return record


def validate_encounter(db, record, user):
    if record.status == "running" and now().isoformat() >= record.data["expires_at"]:
        record.status = "timed_out"
        db.commit()
    db.refresh(user)
    partner = target_for(db, user, record.target, encounter=True)
    if record.data.get("versions") != [public_version(db, user), public_version(db, partner)]:
        if record.status == "running":
            record.status = "stopped"
            db.commit()
        raise HTTPException(409, "公開情報が変更されたため、この交流履歴は表示できません。")
    return partner


@router.get("/encounters")
def encounter_list(user=AUTH, db=DB):
    rows = db.scalars(select(Encounter).where(Encounter.owner == user.id).order_by(Encounter.created_at.desc()).limit(20)).all()
    results = []
    for row in rows:
        try:
            validate_encounter(db, row, user)
            results.append(encounter_result(row))
        except HTTPException:
            continue
    return results


@router.post("/encounters/start", status_code=201)
def encounter_start(data: schemas.StartEncounter, user=AUTH, db=DB):
    if PUBLIC_DEPLOYMENT:
        raise HTTPException(503, "公開環境ではAI同士の交流を提供していません。")
    user = lock_user(db, user.id)
    partner = target_for(db, user, data.target, encounter=True)
    existing = db.scalar(select(Encounter).where(Encounter.owner == user.id, Encounter.request_key == data.request_key))
    if existing:
        validate_encounter(db, existing, user)
        if existing.target != data.target or existing.data["theme"] != data.theme:
            raise HTTPException(409, "この操作IDは別の交流に使用されています。")
        return encounter_result(existing)
    running = db.scalar(select(Encounter).where(Encounter.owner == user.id, Encounter.status == "running"))
    if running:
        if now().isoformat() < running.data["expires_at"]:
            raise HTTPException(409, "進行中の交流を停止するか、完了を待ってください。")
        running.status = "timed_out"
    charge(db, user, "encounter")
    record = Encounter(owner=user.id, target=partner.id, request_key=data.request_key, status="running",
                       data={"theme": data.theme, "messages": [], "target_name": partner.profile["name"],
                             "versions": [public_version(db, user), public_version(db, partner)],
                             "expires_at": (now() + timedelta(seconds=MAX_TURNS * (providers.TIMEOUT + 5) + 20)).isoformat()})
    db.add(record)
    db.commit()
    return encounter_result(record)


@router.post("/encounters/{item}/step")
async def encounter_step(item: str, user=AUTH, db=DB):
    record = locked_encounter(db, item, user)
    partner = validate_encounter(db, record, user)
    if record.status != "running" or record.data.get("claim"):
        return encounter_result(record)
    history = record.data["messages"]
    theme = record.data["theme"]
    speaker = user if len(history) % 2 == 0 else partner
    context, items = model_context(db, speaker, True)
    selected = ranked_memories(items, theme) or items[:2]
    claim = str(uuid4())
    record.data = {**record.data, "claim": claim}
    db.commit()
    try:
        generated = await reply(context, selected, history, theme, None)
    except PROVIDER_ERRORS:
        record = locked_encounter(db, item, user)
        if record.status == "running":
            record.status = "failed"
            db.commit()
        return encounter_result(record)

    record = locked_encounter(db, item, user)
    if record.status != "running" or record.data.get("claim") != claim:
        return encounter_result(record)
    try:
        partner = validate_encounter(db, record, user)
    except HTTPException:
        record.status = "stopped"
        db.commit()
        raise
    if record.status != "running":
        return encounter_result(record)
    speaker = user if len(history) % 2 == 0 else partner
    current_context, items = model_context(db, speaker, True)
    if current_context != context or (ranked_memories(items, theme) or items[:2]) != selected:
        record.status = "stopped"
        db.commit()
        raise HTTPException(409, "公開情報が変更されたため交流を停止しました。")
    history = [*history, {"speaker": speaker.profile["name"], "text": generated["reply"], "created_at": iso_now()}]
    record.data = {**record.data, "messages": history, "claim": None}
    if len(history) == MAX_TURNS:
        first = public_details(db, user)
        second = public_details(db, partner, user)
        common = sorted(set(first["profile"].get("hobbies", [])) & set(second["profile"].get("hobbies", [])))
        record.status = "completed"
        record.data = {**record.data, "report": {
            "summary": f"「{theme}」をテーマに{len(history)}回の発言を交わしました。最初の発言は「{history[0]['text'][:75]}」です。",
            "common": common, "interests": {first["profile"]["name"]: first["profile"].get("hobbies", []),
                                               second["profile"]["name"]: second["profile"].get("hobbies", [])},
            "next_theme": f"{common[0]}の思い出" if common else "来年挑戦したいこと",
        }}
    db.commit()
    return encounter_result(record)


@router.post("/encounters/{item}/stop")
def stop(item: str, user=AUTH, db=DB):
    record = locked_encounter(db, item, user)
    if record.status == "running":
        record.status = "stopped"
        db.commit()
    validate_encounter(db, record, user)
    return encounter_result(record)


@router.get("/reports/year")
def report(user=AUTH, db=DB):
    records = [record for record in owned_memories(db, user.id) if record["date"].startswith("2026-")]
    months = Counter(int(record["date"][5:7]) for record in records)
    keywords = Counter(word.casefold() for record in records
                       for word in re.findall(r"[一-龯]{2,}|[ァ-ヶー]{2,}|[a-zA-Z0-9]{2,}", record["title"]))
    emotion_months = [dict(Counter(record["emotion"] for record in records if int(record["date"][5:7]) == month))
                      for month in range(1, 13)]
    return {"total": len(records), "months": [months[month] for month in range(1, 13)],
            "emotions": dict(Counter(record["emotion"] for record in records)), "emotion_months": emotion_months,
            "keywords": keywords.most_common(8),
            "challenges": [record["title"] for record in records if record["category"] == "挑戦"],
            "year_goal": (user.persona or {}).get("year_goal", ""),
            "next_goal": (user.persona or {}).get("goal", "")}
