import asyncio
import base64
import json
from io import BytesIO
from uuid import uuid4

import httpx
import pytest
from PIL import Image

from app import avatar_routes, perfect_corp
from test_app import PREFIX, app, client, demo


def photo(extra=None):
    buffer = BytesIO()
    Image.new("RGB", (160, 160), "purple").save(buffer, format="PNG", pnginfo=extra)
    return base64.b64encode(buffer.getvalue()).decode()


def test_consent_deduplication_and_owner_access(client, monkeypatch):
    monkeypatch.setattr(avatar_routes, "AVATAR_MODE", "mock")
    demo(client)
    endpoint = PREFIX + "/avatars"
    original_owner = client.cookies.get("me2026_session")
    data = {"photo": photo(), "template": "studio", "consent": True}
    assert client.post(endpoint, json={**data, "consent": False}).status_code == 422
    assert client.post(endpoint, json={**data, "photo": "invalid!"}).status_code == 422
    created = client.post(endpoint, json=data)
    assert created.status_code == 202, created.text
    job = created.json()
    assert job["status"] == "ready" and job["year"] == 2026
    assert client.post(endpoint, json=data).json()["id"] == job["id"]
    url = endpoint + "/" + job["id"]
    image = client.get(job["image"])
    assert image.status_code == 200 and image.headers["content-type"] == "image/jpeg"
    assert image.headers["cache-control"] == "no-store"
    demo(client, "mina")
    assert client.get(endpoint).json() == []
    assert client.get(url).status_code == 404
    assert client.get(job["image"]).status_code == 404
    assert client.delete(url).status_code == 404
    client.cookies.set("me2026_session", original_owner)
    assert client.delete(url).status_code == 204
    assert client.get(job["image"]).status_code == 404
    assert client.post(endpoint, json=data).status_code == 409


def test_avatar_is_bound_to_year_and_regeneration_is_idempotent(client, monkeypatch):
    monkeypatch.setattr(avatar_routes, "AVATAR_MODE", "mock")
    demo(client)
    endpoint = PREFIX + "/avatars"
    data = {"photo": photo(), "template": "studio", "consent": True, "year": 2027}
    assert client.post(endpoint, json=data).status_code == 409
    profile = client.put(PREFIX + "/community/me/2027", json={"display_name":"未来", "public":True, "show_avatar":True})
    assert profile.status_code == 200, profile.text
    initial = client.post(endpoint, json=data).json()
    new_request = {**data, "regeneration_key":str(uuid4())}
    regenerated = client.post(endpoint, json=new_request).json()
    assert regenerated["id"] != initial["id"]
    assert client.post(endpoint, json=new_request).json()["id"] == regenerated["id"]
    assert client.get(endpoint, params={"year":2026}).json() == []
    assert [job["id"] for job in client.get(endpoint, params={"year":2027}).json()] == [regenerated["id"], initial["id"]]
    assert client.get(endpoint, params={"year":2025}).status_code == 422

    demo(client, "mina")
    public = client.get(PREFIX + "/community/profiles/" + profile.json()["id"])
    assert public.status_code == 200, public.text
    assert client.get(public.json()["avatar"]).status_code == 200
    assert client.get(regenerated["image"]).status_code == 404
    assert client.get(endpoint + "/years").json() == []


def test_retained_avatars_are_accessible_after_deleting_year_profile(client, monkeypatch):
    monkeypatch.setattr(avatar_routes, "AVATAR_MODE", "mock")
    demo(client)
    profile_url = PREFIX + "/community/me/2027"
    endpoint = PREFIX + "/avatars"
    assert client.put(profile_url, json={"display_name":"残す写真"}).status_code == 200
    job = client.post(endpoint, json={"year":2027,"photo":photo(),"template":"studio","consent":True}).json()
    assert client.delete(profile_url).status_code == 204
    assert client.get(endpoint + "/years").json() == [2027]
    assert client.get(job["image"]).status_code == 200
    assert client.delete(endpoint + "/" + job["id"]).status_code == 204
    assert client.get(endpoint + "/years").json() == []


def test_live_generation_is_disabled_before_supplier_call(client, monkeypatch):
    monkeypatch.setattr(avatar_routes, "AVATAR_MODE", "perfect_corp")
    monkeypatch.setattr(avatar_routes, "LIVE_LIMIT", 0)
    monkeypatch.setattr(avatar_routes, "PerfectCorp", lambda: pytest.fail("unexpected live call"))
    demo(client)
    result = client.post(PREFIX + "/avatars", json={"photo": photo(), "template": "approved-style", "consent": True})
    assert result.status_code == 429
    assert client.get(PREFIX + "/avatars").json() == []


def test_v2_single_photo_contract_and_no_asset_authorization(monkeypatch):
    monkeypatch.setenv("PERFECT_CORP_API_KEY", "fake-provider-key")
    captured = []
    asset_host = "yce-us.s3-accelerate.amazonaws.com"
    image = perfect_corp.mock_image("studio")

    def transport(request):
        captured.append((request.method, request.url.path))
        if request.url.host == asset_host:
            assert "authorization" not in request.headers
            if request.method == "PUT":
                return httpx.Response(200)
            return httpx.Response(200, content=image)
        assert request.headers["authorization"] == "Bearer fake-provider-key"
        if request.url.path == perfect_corp.TEMPLATES:
            return httpx.Response(200, json={"status": 200, "data": {"templates": [{"id": "style", "title": "Style"}]}})
        if request.url.path == perfect_corp.FILE:
            return httpx.Response(200, json={"status": 200, "data": {"files": [
                {"file_id": "file", "requests": [{"method": "PUT", "url": f"https://{asset_host}/upload"}]},
            ]}})
        if request.url.path == perfect_corp.TASK:
            assert json.loads(request.content) == {"template_id": "style", "src_file_id": "file"}
            return httpx.Response(200, json={"status": 200, "data": {"task_id": "one"}})
        assert request.url.path == perfect_corp.TASK + "/one"
        return httpx.Response(200, json={"status": 200, "data": {
            "task_status": "success", "results": {"url": f"https://{asset_host}/result"},
        }})

    original = httpx.AsyncClient
    monkeypatch.setattr(perfect_corp.httpx, "AsyncClient",
                        lambda **kwargs: original(transport=httpx.MockTransport(transport), **kwargs))

    async def run():
        provider = perfect_corp.PerfectCorp()
        assert await provider.templates() == [{"id": "style", "name": "Style"}]
        assert await provider.start(image, "style") == "one"
        status, output = await provider.poll("one")
        assert status == "ready" and output.startswith(b"\xff\xd8")

    asyncio.run(run())
    assert captured.count(("POST", perfect_corp.TASK)) == 1
    assert not perfect_corp.permitted_asset("https://127.0.0.1/photo")
    assert not perfect_corp.permitted_asset("https://yce-api-01.makeupar.com.attacker.invalid/upload")
    assert not perfect_corp.permitted_asset("https://someone@yce-api-01.makeupar.com/upload")

def test_avatar_shared_budget_and_private_image_after_exhaustion(client, monkeypatch):
    calls = []

    class StubProvider:
        async def templates(self):
            return [{"id": "approved-style", "name": "Approved Style"}]

        async def start(self, image, template):
            calls.append(template)
            return "mock-task"

        async def poll(self, external_id):
            return "ready", perfect_corp.mock_image("studio")

    monkeypatch.setattr(avatar_routes, "AVATAR_MODE", "perfect_corp")
    monkeypatch.setattr(avatar_routes, "DAILY_LIMIT", 1)
    monkeypatch.setattr(avatar_routes, "LIVE_LIMIT", 1)
    monkeypatch.setattr(avatar_routes, "PerfectCorp", StubProvider)
    demo(client)
    endpoint = PREFIX + "/avatars"
    assert client.get(endpoint + "/templates").json()["enabled"]
    original_owner = client.cookies.get("me2026_session")
    data = {"photo": photo(), "template": "approved-style", "consent": True}
    created = client.post(endpoint, json=data)
    assert created.status_code == 202, created.text
    job_url = endpoint + "/" + created.json()["id"]
    assert client.post(endpoint, json=data).json()["id"] == created.json()["id"]
    assert client.post(endpoint, json={**data, "regeneration_key": str(uuid4())}).status_code == 429

    demo(client, "mina")
    assert client.get(endpoint + "/templates").json() == {
        "provider": "perfect_corp", "enabled": False, "templates": [],
    }
    assert client.post(endpoint, json=data).status_code == 429
    assert client.get(job_url + "/image").status_code == 404
    client.cookies.set("me2026_session", original_owner)
    assert client.get(job_url).json()["status"] == "ready"
    assert client.get(job_url + "/image").headers["content-type"] == "image/jpeg"
    assert calls == ["approved-style"]
