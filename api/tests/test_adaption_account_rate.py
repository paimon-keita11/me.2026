import json
from datetime import datetime, timedelta, timezone
from email.utils import format_datetime

import httpx
import pytest

from app import providers, security
from test_app import PREFIX, adaption_reply, app, client, demo
from test_career_matching import provider

CHAT = PREFIX + "/chats/send"
COMMUNITY = PREFIX + "/community"


@pytest.fixture
def clock(monkeypatch):
    class Frozen:
        instant = datetime(2026, 12, 16, 12, 0, 59, tzinfo=timezone.utc)

        def advance(self, seconds):
            self.instant += timedelta(seconds=seconds)

    frozen = Frozen()
    monkeypatch.setattr(security, "now", lambda: frozen.instant)
    monkeypatch.setattr(security, "ADAPTION_DAILY_LIMIT", 100)
    monkeypatch.setattr(security, "ADAPTION_MINUTE_LIMIT", 20)
    monkeypatch.setattr(providers, "PERSONA_MODE", "adaption")
    monkeypatch.setenv("ADAPTION_MODEL", "stack/career-contract-fixture")
    return frozen


def prepare_viewer(client):
    demo(client)
    saved = client.put(COMMUNITY + "/me/2026", json={
        "display_name":"架空ユーザー", "public":True, "recommend":True, "values":["実践"],
    })
    assert saved.status_code == 200
    item = client.get(COMMUNITY + "/recommendations").json()["items"][0]
    return f"{COMMUNITY}/recommendations/{item['id']}/reason"


def test_rolling_minute_shares_twenty_requests_across_both_routes(client, provider, clock):
    def reply(request):
        payload = json.loads(json.loads(request.content)["input"])
        return adaption_reply('{"reply":"確認しました","memory_refs":[]}' if "message" in payload else '{"focus":"values"}')

    requests = provider(reply)
    for _ in range(2):
        for _ in range(5):
            reason_url = prepare_viewer(client)
            assert client.post(CHAT, json={"message":"こんにちは"}).status_code == 200
            assert client.post(reason_url).status_code == 200
        clock.advance(1)

    reason_url = prepare_viewer(client)
    blocked = client.post(reason_url)
    assert blocked.status_code == 429
    assert blocked.headers["Retry-After"] == "58"
    assert client.post(CHAT, json={"message":"こんにちは"}).status_code == 429
    assert len(requests) == 20
    clock.advance(58)
    assert client.post(reason_url).status_code == 200
    assert len(requests) == 21


@pytest.mark.parametrize(("style", "expected_wait"), [("seconds", 17), ("http-date", 37), ("missing", 60), ("invalid", 60)])
def test_upstream_429_applies_account_cooldown_without_retry(client, provider, clock, style, expected_wait):
    header = {
        "seconds":"17",
        "http-date":format_datetime(clock.instant + timedelta(seconds=37), usegmt=True),
        "missing":None, "invalid":"invalid",
    }[style]
    requests = provider(lambda _: httpx.Response(
        429, headers={"Retry-After":header} if header else {},
        json={"error":{"message":"upstream response stays private"}},
    ))
    prepare_viewer(client)
    first = client.post(CHAT, json={"message":"こんにちは"})
    assert first.status_code == 429
    assert first.headers["Retry-After"] == str(expected_wait)
    assert "upstream response stays private" not in first.text
    assert client.get(PREFIX + "/chats").json() == []
    clock.advance(2)
    reason_url = prepare_viewer(client)
    gated = client.post(reason_url)
    assert gated.status_code == 429
    assert gated.headers["Retry-After"] == str(expected_wait - 2)
    assert len(requests) == 1
