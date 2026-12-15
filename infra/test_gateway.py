"""Verify the running local gateway with synthetic values."""
import json
import os
import subprocess
import urllib.error
import urllib.request
from uuid import uuid4

GATEWAY = os.getenv("TEST_GATEWAY_URL", "http://127.0.0.1:8200/api/v1")
marker = uuid4().hex
canaries = {key: f"{key}-{marker}" for key in ("password", "token", "cookie", "key", "chat", "answer", "memory", "query", "profile")}


def post(path, body):
    request = urllib.request.Request(GATEWAY + path + "?probe=" + canaries["query"], data=json.dumps(body).encode(), headers={
        "Content-Type":"application/json", "Authorization":"Bearer " + canaries["token"],
        "Cookie":"me2026_session=" + canaries["cookie"], "X-API-Key":canaries["key"],
        "X-Kong-Request-Id":"query-" + marker,
    })
    try:
        with urllib.request.urlopen(request, timeout=8) as response:
            return response.status
    except urllib.error.HTTPError as error:
        return error.code


assert post("/auth/login", {"handle":"invaliduser","password":canaries["password"]}) == 401
assert post("/personas/create", {"mode":"quick","answers":{"0":canaries["answer"]}}) == 401
assert post("/memories", {"title":canaries["profile"][:48], "body":canaries["memory"],"date":"2026-01-01"}) == 401
codes = []
for _ in range(21):
    codes.append(post("/chats/send", {"message":canaries["chat"]}))
    if codes[-1] == 429:
        break
assert codes[-1] == 429 and 401 in codes, codes

raw = subprocess.check_output(["docker","compose","exec","-T","gateway","cat","/tmp/me2026-access.log"], text=True)
assert all(value not in raw for value in canaries.values()), "Synthetic private value leaked into the gateway log"
entries = [json.loads(line) for line in raw.splitlines()]
fields = {"started_at","method","route_name","status","latencies","request_id"}
rows = [row for row in entries if row.get("route_name") == "chat-send" and row.get("status") == 429]
assert rows and fields <= rows[-1].keys(), rows
assert isinstance(rows[-1]["latencies"]["request"], (int, float))
assert not any(set(row) - fields for row in entries), "Unexpected fields in access log"
print("Gateway verification passed: routing, HTTP 429, sanitized log fields and synthetic secrets.")
