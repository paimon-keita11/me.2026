import pytest

from app import community_analysis
from test_app import PREFIX, PRIVATE, app, client, create_memory, demo

API = PREFIX + "/community"


def save(client, name, year=2026, public=True, recommend=True, **fields):
    result = client.put(f"{API}/me/{year}", json={
        "display_name": name, "interests": ["OSS"], "values": ["実践"],
        "public": public, "recommend": recommend, **fields,
    })
    assert result.status_code == 200, result.text
    return result.json()


def switch(client, token):
    client.cookies.clear()
    client.cookies.set("me2026_session", token)


def test_year_snapshot_and_stable_animal_result(client, monkeypatch):
    monkeypatch.setattr(community_analysis, "AI_MODE", "mock")
    demo(client)
    initial = client.get(API + "/me/2026").json()
    assert not initial["public"] and not initial["recommend"]
    save(client, "2026のプロフィール", show_animal=True)
    save(client, "2027のプロフィール", year=2027)
    results = [client.post(API + "/me/2026/diagnosis", json={"answers": [4] * 16}) for _ in range(2)]
    assert all(result.status_code == 200 for result in results)
    assert results[0].json() == results[1].json()
    assert set(results[0].json()["scores"]) == set(community_analysis.AXES)
    assert client.get(API + "/me").json() == [2026, 2027]
    assert client.get(API + "/me/2026").json()["display_name"] == "2026のプロフィール"
    assert client.get(API + "/me/2027").json()["diagnosis"] is None


def test_deleting_a_year_preserves_other_years_and_removes_public_access(client):
    demo(client)
    own = save(client, "残す年度")
    removed = save(client, "削除する年度", year=2027)
    original = client.cookies.get("me2026_session")
    demo(client, "mina")
    assert client.delete(API + "/me/2027").status_code == 404
    assert client.get(f'{API}/profiles/{removed["id"]}').status_code == 200
    switch(client, original)
    assert client.delete(API + "/me/2027").status_code == 204
    assert client.get(API + "/me/2027").json()["id"] is None
    assert client.get(API + "/me/2026").json()["id"] == own["id"]
    assert client.get(f'{API}/profiles/{removed["id"]}').status_code == 404


def test_diagnosis_is_stale_only_when_analysis_inputs_change(client, monkeypatch):
    monkeypatch.setattr(community_analysis, "AI_MODE", "mock")
    demo(client)
    profile = save(client, "診断対象", show_animal=True)
    result = client.post(API + "/me/2026/diagnosis", json={"answers":[3] * 16}).json()
    assert save(client, "表示名だけ変更", show_animal=True)["diagnosis"] == result
    changed = save(client, "表示名だけ変更", experiences=["読書会"], show_animal=True)
    assert changed["diagnosis"]["stale"] is True
    assert client.get(f'{API}/profiles/{profile["id"]}').json()["animal"] is None
    assert not client.post(API + "/me/2026/diagnosis", json={"answers":[3] * 16}).json().get("stale")


@pytest.mark.parametrize(("site", "url"), [
    ("github", "https://github.com.attacker.invalid/user"),
    ("x", "https://x.com@attacker.invalid/user"),
    ("website", "javascript:alert(1)"),
    ("website", "https://127.0.0.1/private"),
    ("website", "https://dev.internal/private"),
])
def test_social_rejects_untrusted_urls(client, site, url):
    demo(client)
    result = client.post(API + "/social", json={"site": site, "url": url, "public": True})
    assert result.status_code == 422


def test_public_links_and_recommendation_eligibility(client):
    owner = demo(client)
    owner_token = client.cookies.get("me2026_session")
    public = save(client, "公開プロフィール", recommend=False)
    create_memory(client, PRIVATE, public=False)
    private_link = client.post(API + "/social", json={"site":"github","url":"https://github.com/demo-hidden"}).json()
    shared_link = client.post(API + "/social", json={
        "site":"github","url":"https://github.com/demo-visible?token=test#private","public":True,
    }).json()
    viewer = demo(client, "mina")
    viewer_token = client.cookies.get("me2026_session")
    view_snapshot = save(client, "閲覧者")
    path = API + "/profiles/" + public["id"]
    shown = client.get(path)
    assert shown.status_code == 200
    assert shown.json()["links"] == [{"site":"github","url":"https://github.com/demo-visible"}]
    assert "demo-hidden" not in shown.text and PRIVATE not in shown.text
    assert client.delete(API + "/social/" + private_link["id"]).status_code == 404
    absent = client.get(API + "/recommendations").json()["items"]
    assert not any(item["user_id"] in {owner["id"], viewer["id"]} for item in absent)

    switch(client, owner_token)
    save(client, "公開プロフィール")
    assert client.put(API + "/social/" + shared_link["id"], json={
        "site":"github","url":"https://github.com/demo-visible","public":False,
    }).status_code == 200
    switch(client, viewer_token)
    ranked = client.get(API + "/recommendations").json()["items"]
    match, = [item for item in ranked if item["user_id"] == owner["id"]]
    assert match["matches"]["interests"] == ["OSS"]
    assert "実践" in match["reason"] and PRIVATE not in str(match)
    assert not any(item["user_id"] == viewer["id"] for item in ranked)
    assert client.get(path).json()["links"] == []

    assert client.put(API + "/relationships/" + owner["id"], json={"action":"hide"}).status_code == 204
    assert not any(item["user_id"] == owner["id"] for item in client.get(API + "/recommendations").json()["items"])
    assert client.get(path).status_code == 200
    assert client.put(API + "/relationships/" + owner["id"], json={"action":"block"}).status_code == 204
    assert client.get(path).status_code == 404
    switch(client, owner_token)
    assert client.get(API + "/profiles/" + view_snapshot["id"]).status_code == 404
    assert not any(item["user_id"] == viewer["id"] for item in client.get(API + "/recommendations").json()["items"])


def test_ai_diagnosis_requires_consent_and_keeps_previous_result(client, monkeypatch):
    demo(client)
    save(client, "診断ユーザー")
    monkeypatch.setattr(community_analysis, "AI_MODE", "mock")
    request = {"answers":[3] * 16}
    previous = client.post(API + "/me/2026/diagnosis", json=request).json()

    async def fails(*_args):
        raise ValueError("secret upstream response")

    monkeypatch.setattr(community_analysis, "AI_MODE", "adaption")
    monkeypatch.setattr(community_analysis, "describe_traits", fails)
    assert client.post(API + "/me/2026/diagnosis", json=request).status_code == 422
    result = client.post(API + "/me/2026/diagnosis", json={**request, "consent_ai":True})
    assert result.status_code == 503 and "secret upstream" not in result.text
    assert client.get(API + "/me/2026").json()["diagnosis"] == previous


def test_ai_recommendation_uses_only_public_matches(client, monkeypatch):
    demo(client)
    public_profile = save(client, "共同開発仲間")
    create_memory(client, PRIVATE, public=False)
    demo(client, "mina")
    save(client, "閲覧者")
    monkeypatch.setattr(community_analysis, "AI_MODE", "adaption")

    async def choose(_instructions, data, *, stack_env):
        assert stack_env == "ADAPTION_COMPATIBILITY_STACK"
        assert data == {"values":["実践"], "interests":["OSS"]}
        return {"focus":"interests"}

    monkeypatch.setattr(community_analysis, "ask_adaption", choose)
    response = client.post(f'{API}/recommendations/{public_profile["id"]}/reason')
    assert response.status_code == 200, response.text
    assert response.json()["provider"] == "adaption"
    assert response.json()["reason"].startswith("関心（OSS）")
    assert PRIVATE not in response.text
