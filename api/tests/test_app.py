import asyncio
import json
import os
from concurrent.futures import ThreadPoolExecutor
from threading import Event

os.environ.setdefault("DATABASE_URL", "sqlite://")
os.environ.setdefault("ENABLE_DEMO", "true")

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app import db, main, providers
from app.db import Memory, User


PREFIX = "/api/v1"
PASSWORD = "a-long-test-password"
PRIVATE = "PRIVATE-MEMORY-canary"
PUBLIC = "PUBLIC-MEMORY-canary"


@pytest.fixture
def app(monkeypatch):
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    db.enable_foreign_keys_on_engine(engine)
    db.Base.metadata.create_all(engine)
    sessions = sessionmaker(engine, expire_on_commit=False)
    monkeypatch.setattr(db, "SessionLocal", sessions)
    monkeypatch.setattr(main, "SessionLocal", sessions)
    yield main.app
    engine.dispose()


@pytest.fixture
def client(app):
    with TestClient(app, base_url="http://testserver") as browser:
        yield browser


def register(client, handle="writer"):
    response = client.post(PREFIX + "/auth/register", json={"handle": handle, "name": handle, "password": PASSWORD})
    assert response.status_code == 201, response.text
    return response.json()


def demo(client, handle="kei"):
    response = client.post(PREFIX + "/auth/demo", json={"handle": handle})
    assert response.status_code == 200, response.text
    return response.json()


def create_memory(client, title=PUBLIC, public=True):
    response = client.post(PREFIX + "/memories", json={
        "title":title, "date":"2026-02-01", "body":"とてもうれしかった。", "category":"挑戦", "public":public,
    })
    assert response.status_code == 201, response.text
    return response.json()


def persona(client, mode="quick"):
    result = client.post(PREFIX + "/personas/create", json={
        "mode":mode, "answers":{"0":"勉強", "1":"山に登った", "2":"本を書く"}, "pronoun":"僕", "tone":"穏やかで率直",
    })
    assert result.status_code == 200, result.text
    return result.json()


def publish(client, memory_ids=(), mode="encounters"):
    response = client.put(PREFIX + "/personas/publication", json={
        "mode":mode, "fields":["hobbies", "challenge"], "memory_ids":list(memory_ids),
    })
    assert response.status_code == 200, response.text


def start(client, key="example-key"):
    other = next(item for item in client.get(PREFIX + "/personas").json() if item["mode"] == "encounters")
    return client.post(PREFIX + "/encounters/start", json={"target":other["id"], "theme":"2026年の挑戦", "request_key":key})


def test_password_storage_fits_postgres_and_accepts_legacy_encoding():
    from app.db import User
    from app.security import password_digest, password_hash, verify_password

    salt = "ab" * 16
    stored = password_hash(PASSWORD, salt)
    legacy = f"{salt}:{password_digest(PASSWORD, salt).hex()}"
    assert len(stored) <= User.__table__.c.password.type.length
    assert verify_password(PASSWORD, stored)
    assert verify_password(PASSWORD, legacy)
    assert not verify_password("wrong", stored)
    assert not verify_password(PASSWORD, "invalid:hash")


def test_chat_requires_own_persona(client):
    viewer = register(client)
    target = next(item for item in client.get(PREFIX + "/personas").json() if item["id"] != viewer["id"])
    assert client.post(PREFIX + "/chats/send", json={"target":target["id"], "message":"こんにちは"}).status_code == 409


def test_register_login_logout_delete_and_cookie(client):
    assert client.get(PREFIX + "/users/me").status_code == 401
    user = register(client)
    assert "me2026_session" in client.cookies
    assert register_conflict(client) == 409
    assert client.post(PREFIX + "/auth/logout").status_code == 204
    assert client.get(PREFIX + "/users/me").status_code == 401
    login = client.post(PREFIX + "/auth/login", json={"handle":"writer", "password":PASSWORD})
    assert login.json()["id"] == user["id"]
    assert "HttpOnly" in login.headers["set-cookie"]
    assert "SameSite=lax" in login.headers["set-cookie"]
    memory = create_memory(client)
    assert client.delete(PREFIX + "/users/me").status_code == 204
    with db.SessionLocal() as session:
        assert session.get(User, user["id"]) is None
        assert session.get(Memory, memory["id"]) is None


def register_conflict(client):
    return client.post(PREFIX + "/auth/register", json={"handle":"writer","name":"other","password":PASSWORD}).status_code


def test_demo_isolation(client):
    first = demo(client)
    create_memory(client, PRIVATE, False)
    second = demo(client)
    assert first["id"] != second["id"]
    assert PRIVATE not in client.get(PREFIX + "/memories").text


def test_interview_drafts_and_followups(client):
    register(client)
    assert len(client.get(PREFIX + "/personas/interview/quick").json()["questions"]) == 3
    response = client.put(PREFIX + "/personas/interview", json={"mode":"full","answers":{"0":"富士山"},"pronoun":"私"})
    prompts = response.json()["questions"]
    assert len(prompts) == 26 and all("富士山" in value for value in prompts[20:])
    assert client.get(PREFIX + "/personas/interview/full").json()["draft"]["answers"]["0"] == "富士山"
    assert persona(client)["persona"]["goal"] == "本を書く"


def test_memory_crud_and_report(client):
    register(client)
    memory = create_memory(client)
    assert memory["emotion"] == "喜び"
    assert client.get(PREFIX + "/memories", params={"month":2,"q":PUBLIC}).json()[0]["id"] == memory["id"]
    endpoint = PREFIX + "/memories/" + memory["id"]
    assert client.put(endpoint, json={"title":"編集後","date":"2027-01-01","body":"body"}).status_code == 422
    assert client.put(endpoint, json={"title":"編集後","date":"2026-05-01","body":"body","emotion":"期待"}).status_code == 200
    report = client.get(PREFIX + "/reports/year").json()
    assert report["months"][4] == 1 and report["emotions"] == {"期待":1}
    with db.SessionLocal() as session:
        assert session.get(Memory, memory["id"]).data["title"] == "編集後"
    assert client.delete(endpoint).status_code == 204
    assert client.get(PREFIX + "/memories").json() == []


def test_chat_citations_feedback_and_clear(client):
    demo(client)
    response = client.post(PREFIX + "/chats/send", json={"message":"旅行の思い出を教えて"})
    assert response.status_code == 200, response.text
    user, ai = response.json()
    assert user["role"] == "user" and ai["role"] == "ai"
    assert ai["citations"][0]["title"] == "京都で過ごした静かな午後"
    assert client.put(PREFIX + "/chats/messages/" + ai["id"] + "/feedback", json={"rating":"up"}).status_code == 200
    assert client.get(PREFIX + "/chats").json()[-1]["rating"] == "up"
    assert client.delete(PREFIX + "/chats").status_code == 204
    assert client.get(PREFIX + "/chats").json() == []


def test_public_scope_and_revocation(client):
    author = register(client)
    persona(client)
    open_memory = create_memory(client, PUBLIC)
    private_memory = create_memory(client, PRIVATE, False)
    assert client.put(PREFIX + "/personas/publication", json={"mode":"chat","memory_ids":[private_memory["id"]]}).status_code == 422
    publish(client, [open_memory["id"]], mode="chat")
    author_token = client.cookies.get("me2026_session")
    demo(client, "mina")
    listing = next(item for item in client.get(PREFIX + "/personas").json() if item["id"] == author["id"])
    assert listing["memories"][0]["title"] == PUBLIC
    assert PRIVATE not in str(listing) and "bio" not in listing["profile"]
    assert client.delete(PREFIX + "/memories/" + private_memory["id"]).status_code == 404
    response = client.post(PREFIX + "/chats/send", json={"target":author["id"],"message":"2026年の挑戦"})
    assert response.status_code == 200
    assert PUBLIC in response.text and PRIVATE not in response.text
    viewer_token = client.cookies.get("me2026_session")
    client.cookies.clear()
    client.cookies.set("me2026_session", author_token)
    publish(client, mode="private")
    client.cookies.clear()
    client.cookies.set("me2026_session", viewer_token)
    assert client.get(PREFIX + "/chats", params={"target":author["id"]}).status_code == 404


def test_encounter_limits_completion_and_privacy(client):
    demo(client)
    private = create_memory(client, PRIVATE, False)
    assert start(client).status_code == 403
    publish(client)
    result = start(client)
    assert result.status_code == 201, result.text
    item = result.json()["id"]
    assert start(client).json()["id"] == item
    assert start(client, "another-key").status_code == 409
    for _ in range(4):
        result = client.post(PREFIX + "/encounters/" + item + "/step")
        assert result.status_code == 200, result.text
    report = result.json()
    assert report["status"] == "completed" and len(report["messages"]) == 4
    assert report["messages"][0]["speaker"] == report["messages"][2]["speaker"]
    assert PRIVATE not in result.text and private["id"] not in result.text
    assert report["report"]["next_theme"]


def test_encounter_stop_and_quota(client):
    demo(client)
    publish(client)
    for index in range(3):
        item = start(client, f"example-{index}").json()["id"]
        endpoint = PREFIX + "/encounters/" + item
        assert client.post(endpoint + "/stop").json()["status"] == "stopped"
        result = client.post(endpoint + "/step").json()
        assert result["status"] == "stopped" and not result["messages"]
    assert start(client, "fourth-key").status_code == 429


def test_emotion_failure_and_persona_failure(client, monkeypatch):
    demo(client)

    class Down:
        async def analyze(self, _text):
            raise httpx.ConnectError("internal model address")

        async def generate_reply(self, *_args):
            raise httpx.ConnectError("internal model address")

    monkeypatch.setattr(providers, "emotion_provider", Down())
    assert client.post(PREFIX + "/chats/send", json={"message":"不安"}).status_code == 200
    monkeypatch.setattr(providers, "persona_provider", Down())
    result = client.post(PREFIX + "/chats/send", json={"message":"不安"})
    assert result.status_code == 503
    assert "internal model address" not in result.text
    assert len(client.get(PREFIX + "/chats").json()) == 2


def test_stop_during_inflight_encounter(client, monkeypatch):
    demo(client)
    publish(client)
    item = start(client).json()["id"]
    ready, release = Event(), Event()

    class SlowPersona:
        async def generate_reply(self, *_args):
            ready.set()
            await asyncio.to_thread(release.wait, 5)
            return {"reply":"This late response must not be saved.", "memory_ids":[]}

    monkeypatch.setattr(providers, "persona_provider", SlowPersona())
    endpoint = PREFIX + "/encounters/" + item
    with ThreadPoolExecutor(max_workers=1) as pool:
        pending = pool.submit(client.post, endpoint + "/step")
        try:
            assert ready.wait(5)
            assert client.post(endpoint + "/stop").json()["status"] == "stopped"
        finally:
            release.set()
        result = pending.result(timeout=5).json()
    assert result["status"] == "stopped" and result["messages"] == []


def test_encounter_withdrawn_public_content_is_hidden(client):
    demo(client)
    public = create_memory(client)
    publish(client, [public["id"]])
    item = start(client).json()["id"]
    assert client.post(PREFIX + "/encounters/" + item + "/step").status_code == 200
    publish(client)
    assert client.get(PREFIX + "/encounters").json() == []
    assert client.post(PREFIX + "/encounters/" + item + "/step").status_code == 409


def test_size_origin_and_validation(client):
    data = {"handle":"writer","name":"name","password":PASSWORD}
    assert client.post(PREFIX + "/auth/register", json=data, headers={"Origin":"https://example.invalid"}).status_code == 403
    assert client.post(PREFIX + "/auth/register", content="x" * 65537).status_code == 413
    invalid_secret = "test-secret"
    result = client.post(PREFIX + "/auth/register", json={**data,"handle":"!!", "password":invalid_secret})
    assert result.status_code == 422 and invalid_secret not in result.text


@pytest.fixture
def adaption_chat(monkeypatch):
    import adaption

    monkeypatch.setattr(providers, "PERSONA_MODE", "adaption")
    monkeypatch.setenv("ADAPTION_API_KEY", "synthetic-stack-key")
    monkeypatch.setenv("ADAPTION_MODEL", "stack/gemma-4-26b-a4b-it-1")
    real_client = adaption.AsyncAdaption
    requests = []

    def mock(handler):
        async def transport(request):
            requests.append(json.loads(request.content))
            assert request.headers["authorization"] == "Bearer synthetic-stack-key"
            assert request.url.path == "/api/v1/responses"
            return handler()

        def make_client(**kwargs):
            assert kwargs["max_retries"] == 0
            client = httpx.AsyncClient(transport=httpx.MockTransport(transport))
            return real_client(http_client=client, **kwargs)

        monkeypatch.setattr(adaption, "AsyncAdaption", make_client)
        return requests

    return mock


def adaption_reply(answer):
    return httpx.Response(200, json={
        "id": "response-test", "object": "response", "created_at": 1750000000, "status": "completed",
        "model": "stack/gemma-4-26b-a4b-it-1",
        "output": [{"type": "message", "role": "assistant", "content": [{"type": "output_text", "text": answer}]}],
    })


def test_adaption_chat_isolates_private_records_and_history(client, adaption_chat):
    requests = adaption_chat(lambda: adaption_reply('{"reply":"思い出したよ。","memory_refs":[1,99,true,1]}'))
    owner = demo(client)
    secret = create_memory(client, PRIVATE, public=False)
    public = create_memory(client, PUBLIC, public=True)
    own_message = "2026年の思い出 " + PRIVATE
    result = client.post(PREFIX + "/chats/send", json={"message": own_message})
    assert result.status_code == 200
    assert result.json()[-1]["citations"] == [{"id": secret["id"], "title": PRIVATE}]
    publish(client, [public["id"]], mode="chat")
    observer = demo(client, "mina")
    result = client.post(PREFIX + "/chats/send", json={"target": owner["id"], "message": "2026年の挑戦"})
    assert result.status_code == 200
    assert result.json()[-1]["citations"] == [{"id": public["id"], "title": PUBLIC}]

    first, second = requests
    assert first["model"] == second["model"] == "stack/gemma-4-26b-a4b-it-1"
    assert not second["store"] and not second["agentic_memory"] and not second["self_improvement"]
    assert second["tools"] == [{"type": "file_search"}] and second["tool_choice"] == "auto"
    assert "架空の例" in second["instructions"] and "肯定も否定もせず" in second["instructions"]
    public_input = json.loads(second["input"])
    assert public_input["year"] == 2026 and public_input["profile"]["name"] == owner["profile"]["name"]
    assert PRIVATE not in second["input"] and public_input["history"] == []
    assert secret["id"] not in first["input"] and public["id"] not in second["input"]
    assert "pronoun" not in public_input["profile"] and "avatar" not in public_input["profile"]
    assert client.get(PREFIX + "/chats").json() == []
    assert observer["id"] != owner["id"]


@pytest.mark.parametrize("provider_reply", [
    lambda: httpx.Response(429, json={"error": {"message": "synthetic-stack-key"}}),
    lambda: adaption_reply(" "),
    lambda: adaption_reply('{"reply":"partial"}'),
])
def test_adaption_chat_error_keeps_history_unchanged(client, adaption_chat, provider_reply):
    requests = adaption_chat(provider_reply)
    demo(client)
    result = client.post(PREFIX + "/chats/send", json={"message": "2026年の経験"})
    assert result.status_code == 503 and "synthetic-stack-key" not in result.text
    assert client.get(PREFIX + "/chats").json() == []
    assert len(requests) == 1


def test_local_model_adapter_contract(monkeypatch):
    async def transport(request):
        import json

        data = json.loads(request.content)
        if request.url.path == "/emotion":
            assert data == {"text":"うれしい"}
            return httpx.Response(200,json={"emotion":"喜び"})
        assert request.headers["Authorization"] == "Bearer test-adapter-token"
        assert "2027年" in data["system"] and data["memories"] == [{"id":"allowed"}]
        return httpx.Response(200,json={"reply":"思い出した。","memory_ids":["allowed","blocked","allowed"]})

    factory = httpx.AsyncClient
    monkeypatch.setattr(providers.httpx, "AsyncClient", lambda **kwargs: factory(transport=httpx.MockTransport(transport), **kwargs))
    monkeypatch.setenv("PERSONA_MODEL_URL","http://dummy/persona")
    monkeypatch.setenv("PERSONA_MODEL_TOKEN","test-adapter-token")
    monkeypatch.setenv("EMOTION_MODEL_URL","http://dummy/emotion")
    result = asyncio.run(providers.LocalPersonaProvider().generate_reply({}, [{"id":"allowed"}], [], "教えて", None))
    assert result == {"reply":"思い出した。","memory_ids":["allowed"]}
    assert asyncio.run(providers.LocalEmotionProvider().analyze("うれしい")) == "喜び"
