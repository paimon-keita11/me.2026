from typing import Annotated
from unicodedata import normalize

from fastapi import APIRouter, Depends, HTTPException, Path, Query, Response
from sqlalchemy import or_, select

from . import community_analysis
from .community_schemas import CommunityInput, DiagnosisInput, RelationshipInput, SocialInput
from .db import AvatarJob, CommunityProfile, Relationship, SocialLink, User, get_db, iso_now
from .security import charge, current_user, lock_user

router = APIRouter(prefix="/api/v1/community")
DB = Depends(get_db)
AUTH = Depends(current_user)
Year = Annotated[int, Path(ge=2026, le=2100)]
SHARED = (("values", "価値観", 30), ("interests", "関心", 25), ("goals", "目標", 20),
          ("skills", "得意分野", 15), ("experiences", "活動", 10))


def missing():
    return HTTPException(404, "公開プロフィールが見つかりません。")


def snapshot(db, owner, year):
    return db.scalar(select(CommunityProfile).where(CommunityProfile.owner == owner, CommunityProfile.year == year))


def profile_response(row, user, year):
    initial = {"display_name": user.profile["name"]}
    if year == 2026:
        initial.update(bio=user.profile.get("bio", ""), interests=user.profile.get("hobbies", []))
    data = row.data if row else CommunityInput(**initial).model_dump()
    return {"id": row.id if row else None, "year": year, **data, "diagnosis": row.diagnosis if row else None}


@router.get("/me")
def years(user=AUTH, db=DB):
    saved = db.scalars(select(CommunityProfile.year).where(CommunityProfile.owner == user.id))
    return sorted({2026, *saved})


@router.get("/me/{year}")
def get_own(year: Year, user=AUTH, db=DB):
    return profile_response(snapshot(db, user.id, year), user, year)


@router.put("/me/{year}")
def save_own(year: Year, data: CommunityInput, user=AUTH, db=DB):
    lock_user(db, user.id)
    row = snapshot(db, user.id, year) or CommunityProfile(owner=user.id, year=year)
    updated = data.model_dump()
    if row.diagnosis and any(row.data.get(key, []) != updated[key] for key, _, _ in SHARED):
        row.diagnosis = {**row.diagnosis, "stale": True}
    row.data, row.visible, row.recommend = updated, data.public, data.recommend
    db.add(row)
    db.commit()
    return profile_response(row, user, year)


@router.delete("/me/{year}", status_code=204)
def delete_own(year: Year, user=AUTH, db=DB):
    lock_user(db, user.id)
    row = snapshot(db, user.id, year)
    if not row:
        raise HTTPException(404, "年度プロフィールが見つかりません。")
    db.delete(row)
    db.commit()


@router.get("/diagnosis/questions")
def questions(_user=AUTH):
    return {"questions": community_analysis.QUESTIONS, "provider": community_analysis.AI_MODE}


@router.post("/me/{year}/diagnosis")
async def analyze(year: Year, data: DiagnosisInput, user=AUTH, db=DB):
    row = snapshot(db, user.id, year)
    if not row:
        raise HTTPException(409, "先に年度プロフィールを保存してください。")
    result = community_analysis.diagnose(data.answers)
    if community_analysis.AI_MODE == "adaption":
        if not data.consent_ai:
            raise HTTPException(422, "Adaptionへのプロフィール送信に同意してください。")
        charge(db, user, "analysis")
        profile = {key: row.data.get(key, []) for key in ("interests", "values", "skills", "goals", "experiences")}
        saved_id = row.id
        db.commit()
        try:
            result = await community_analysis.describe_traits(result, profile)
        except ValueError:
            raise HTTPException(503, "性格傾向を分析できませんでした。時間をおいて再度お試しください。")
        lock_user(db, user.id)
        db.expire_all()
        row = snapshot(db, user.id, year)
        if not row or row.id != saved_id or any(row.data.get(key, []) != before for key, before in profile.items()):
            raise HTTPException(409, "分析中にプロフィールが変更されました。再度お試しください。")
    row.diagnosis = result
    db.commit()
    return result


def link_data(link):
    return {"id": link.id, "site": link.site, "url": link.url, "public": link.public,
            "created_at": link.created_at.isoformat(), "updated_at": link.updated_at}


@router.get("/social")
def own_links(user=AUTH, db=DB):
    return [link_data(link) for link in db.scalars(select(SocialLink).where(
        SocialLink.owner == user.id).order_by(SocialLink.created_at, SocialLink.id))]


def social_owned(db, user, link_id):
    link = db.scalar(select(SocialLink).where(SocialLink.id == link_id, SocialLink.owner == user.id))
    if not link:
        raise HTTPException(404, "SNSリンクが見つかりません。")
    return link


def save_link(db, link, data):
    link.site, link.url, link.public = data.site, data.url, data.public
    link.updated_at = iso_now()
    db.add(link)
    db.commit()
    return link_data(link)


@router.post("/social", status_code=201)
def create_link(data: SocialInput, user=AUTH, db=DB):
    lock_user(db, user.id)
    if len(own_links(user, db)) >= 12:
        raise HTTPException(409, "登録できるSNSリンクは12件までです。")
    return save_link(db, SocialLink(owner=user.id), data)


@router.put("/social/{link_id}")
def update_link(link_id: str, data: SocialInput, user=AUTH, db=DB):
    return save_link(db, social_owned(db, user, link_id), data)


@router.delete("/social/{link_id}", status_code=204)
def delete_link(link_id: str, user=AUTH, db=DB):
    db.delete(social_owned(db, user, link_id))
    db.commit()


def exclusions(db, viewer):
    rows = db.scalars(select(Relationship).where(or_(
        Relationship.owner == viewer, Relationship.target == viewer,
    )))
    blocked, hidden = set(), set()
    for row in rows:
        if row.action == "block":
            blocked.add(row.target if row.owner == viewer else row.owner)
        elif row.owner == viewer:
            hidden.add(row.target)
    return blocked, hidden


@router.get("/relationships")
def own_relationships(user=AUTH, db=DB):
    records = db.scalars(select(Relationship).where(Relationship.owner == user.id).order_by(Relationship.target)).all()
    names = {row.owner: row.data["display_name"] for row in db.scalars(select(CommunityProfile).where(
        CommunityProfile.owner.in_([record.target for record in records]), CommunityProfile.visible.is_(True),
        CommunityProfile.year == 2026,
    ))}
    return [{"id": row.target, "action": row.action, "name": names.get(row.target)} for row in records]


@router.put("/relationships/{target}", status_code=204)
def relationship(target: str, data: RelationshipInput, user=AUTH, db=DB):
    if target == user.id or not db.get(User, target):
        raise missing()
    lock_user(db, user.id)
    row = db.get(Relationship, (user.id, target))
    if data.action == "clear":
        if row:
            db.delete(row)
    else:
        row = row or Relationship(owner=user.id, target=target)
        row.action = data.action
        db.add(row)
    db.commit()


def latest_avatar(db, profile):
    return db.scalar(select(AvatarJob).where(
        AvatarJob.owner == profile.owner, AvatarJob.year == profile.year, AvatarJob.status == "ready",
    ).order_by(AvatarJob.created_at.desc()).limit(1))


def public_view(db, row, links=False):
    data = row.data
    view = {
        "id": row.id, "user_id": row.owner, "year": row.year, "display_name": data["display_name"],
        "bio": data["bio"], "looking_for": data["looking_for"],
        **{key: data[key] for key, _, _ in SHARED},
        "animal": (row.diagnosis or {}).get("animal") if data.get("show_animal") and not (row.diagnosis or {}).get("stale") else None,
        "avatar": f"/api/v1/community/profiles/{row.id}/avatar" if data.get("show_avatar") and latest_avatar(db, row) else None,
    }
    if links:
        view["links"] = [{"site": link.site, "url": link.url} for link in db.scalars(select(SocialLink).where(
            SocialLink.owner == row.owner, SocialLink.public.is_(True)
        ).order_by(SocialLink.created_at, SocialLink.id))]
    return view


def visible(db, viewer, profile_id):
    row = db.get(CommunityProfile, profile_id)
    if not row or not row.visible or row.owner in exclusions(db, viewer)[0]:
        raise missing()
    return row


@router.get("/profiles/{profile_id}")
def get_public(profile_id: str, user=AUTH, db=DB):
    return public_view(db, visible(db, user.id, profile_id), links=True)


@router.get("/profiles/{profile_id}/avatar")
def public_avatar(profile_id: str, user=AUTH, db=DB):
    row = visible(db, user.id, profile_id)
    job = latest_avatar(db, row) if row.data.get("show_avatar") else None
    if not job or not job.image:
        raise missing()
    return Response(job.image, media_type="image/jpeg")


def normalized(tags):
    return {normalize("NFKC", tag).casefold().strip(): tag for tag in tags}


def evidence(viewer, candidate):
    matches = {}
    score = 0.0
    for field, _label, weight in SHARED:
        own = normalized(viewer.data[field])
        other = normalized(candidate.data[field])
        if field == "skills":
            own = normalized(viewer.data["looking_for"])
            reverse = normalized(viewer.data["skills"]).keys() & normalized(candidate.data["looking_for"]).keys()
        else:
            reverse = set()
        common = own.keys() & other.keys()
        found = common | reverse
        if found:
            source = {**normalized(viewer.data["skills"]), **other}
            matches[field] = [source[key] for key in sorted(found)]
            score += weight * len(found) / max(1, len(own.keys() | other.keys() | reverse))
    return score, matches


def reason(matches, focus=None):
    parts = {field: f"{label}（{'、'.join(matches[field][:3])}）" for field, label, _ in SHARED if field in matches}
    order = ([focus] if focus in parts else []) + [field for field in parts if field != focus]
    return "、".join(parts[field] for field in order[:3]) + "に共通点や接点があり、話題のきっかけになりそうです。"


def participating(db, owner, year):
    row = snapshot(db, owner, year)
    if not row or not row.visible or not row.recommend:
        raise HTTPException(409, "公開プロフィールとレコメンド参加をそれぞれ有効にしてください。")
    return row


@router.get("/recommendations")
def recommendations(year: Annotated[int, Query(ge=2026, le=2100)] = 2026, user=AUTH, db=DB):
    own = participating(db, user.id, year)
    blocked, hidden = exclusions(db, user.id)
    candidates = db.scalars(select(CommunityProfile).where(
        CommunityProfile.year == year, CommunityProfile.visible.is_(True), CommunityProfile.recommend.is_(True),
        CommunityProfile.owner.not_in(blocked | hidden | {user.id}),
    ))
    ranked = sorted(((*evidence(own, row), row) for row in candidates), key=lambda item: (-item[0], item[2].id))
    return {"provider": community_analysis.AI_MODE, "items": [
        {**public_view(db, row, links=True), "matches": matches, "reason": reason(matches)}
        for score, matches, row in ranked[:10] if score > 0
    ]}


@router.post("/recommendations/{profile_id}/reason")
async def ai_reason(profile_id: str, user=AUTH, db=DB):
    candidate = visible(db, user.id, profile_id)
    own = participating(db, user.id, candidate.year)
    if candidate.owner == user.id or not candidate.recommend or candidate.owner in exclusions(db, user.id)[1]:
        raise missing()
    _, matches = evidence(own, candidate)
    if not matches:
        raise missing()
    if community_analysis.AI_MODE != "adaption":
        return {"reason": reason(matches), "provider": "mock"}
    charge(db, user, "recommend_reason")
    db.commit()
    try:
        # The model only chooses emphasis. The explanation is composed from verified public overlap.
        output = await community_analysis.ask_adaption(
            '公開情報から最も会話のきっかけになりそうな項目のキーを選ぶ。JSONのみ {"focus":"キー"} を返す。',
            matches, stack_env="ADAPTION_COMPATIBILITY_STACK",
        )
        if not isinstance(output, dict) or not isinstance(output.get("focus"), str):
            raise ValueError("Invalid recommendation focus")
    except ValueError:
        raise HTTPException(503, "推薦理由を調整できませんでした。")
    db.expire_all()
    current = visible(db, user.id, profile_id)
    own = participating(db, user.id, current.year)
    if not current.recommend or current.owner in exclusions(db, user.id)[1] or evidence(own, current)[1] != matches:
        raise HTTPException(409, "公開プロフィールが更新されました。再読み込みしてください。")
    return {"reason": reason(matches, output.get("focus")), "provider": "adaption"}


def seed_catalog_community(db, user):
    if snapshot(db, user.id, 2026):
        return
    interests = user.profile.get("hobbies", [])
    data = CommunityInput(display_name=user.profile["name"], bio=user.profile.get("bio", ""),
                          interests=interests, values=["実践", "成長"], goals=["仲間と学ぶ"],
                          skills=interests[:1], looking_for=["技術", "写真", "旅"], public=True, recommend=True,
                          show_animal=True)
    index = sum(ord(letter) for letter in user.handle)
    diagnosis = community_analysis.diagnose([1 + (index + position * 7) % 5 for position in range(16)])
    db.add(CommunityProfile(owner=user.id, year=2026, data=data.model_dump(), visible=True, recommend=True,
                            diagnosis=diagnosis))
