import json

import httpx
import pytest

from scripts import check_adaption

adaption = pytest.importorskip("adaption")
pytest.importorskip("dotenv")

MODEL = "stack/gemma-4-26b-a4b-it-1"
KEY = "synthetic-test-key"


@pytest.fixture(autouse=True)
def credentials(monkeypatch):
    monkeypatch.setenv("ADAPTION_API_KEY", KEY)
    monkeypatch.setenv("ADAPTION_MODEL", MODEL)


@pytest.fixture
def mock_sdk(monkeypatch):
    client = adaption.Adaption
    requests = []

    def install(handler):
        def capture(request):
            requests.append(request)
            return handler(request)

        def create(**options):
            assert options["timeout"] == 60.0
            assert options["max_retries"] == 0
            return client(http_client=httpx.Client(transport=httpx.MockTransport(capture)), **options)

        monkeypatch.setattr(adaption, "Adaption", create)
        return requests

    return install


def response(text, status="completed"):
    return httpx.Response(200, json={
        "id": "resp_test",
        "object": "response",
        "created_at": 1750000000,
        "model": MODEL,
        "status": status,
        "output": [
            {"type": "file_search_call", "status": "completed", "results": [{"text": "example"}]},
            {"type": "message", "role": "assistant", "content": [
                {"type": "output_text", "text": text, "annotations": []},
            ]},
            {"type": "message", "role": "assistant", "content": [
                {"type": "refusal", "refusal": "not response text"},
            ]},
        ],
    })


def test_live_calls_requested_model_once_with_fictional_input(mock_sdk, monkeypatch, capsys):
    monkeypatch.setenv("ADAPTION_BASE_URL", "https://unused.invalid")
    requests = mock_sdk(lambda _request: response(f"俺は挑戦して成長したと思う。{KEY}"))

    assert check_adaption.main(["--live"]) == 0
    request, = requests
    assert request.method == "POST"
    assert request.url.host == "api.prod.adaptionlabs.ai"
    assert request.url.path == "/api/v1/responses"
    assert request.headers["authorization"] == f"Bearer {KEY}"
    body = json.loads(request.content)
    assert body["model"] == MODEL and body["max_output_tokens"] == 512
    assert body["tools"] == [{"type": "file_search"}] and body["tool_choice"] == "auto"
    assert not body["store"] and not body["agentic_memory"] and not body["self_improvement"]
    assert "ユウキ" in body["input"] and "AWS認定資格" in body["input"] and "2027年" in body["input"]
    assert "肯定も否定もせず" in body["instructions"] and "日本語" in body["instructions"]
    output = capsys.readouterr()
    assert "俺は挑戦" in output.out and KEY not in output.out and not output.err


@pytest.mark.parametrize(("identifier", "expected"), [(MODEL, 0), ("absent-model", 1), ("stack:test", 0)])
def test_catalog_is_a_read_only_check(mock_sdk, monkeypatch, identifier, expected):
    monkeypatch.setenv("ADAPTION_MODEL", identifier)
    models = [{"id": value, "object": "model", "created": 0, "owned_by": "test"}
              for value in (MODEL, "stack/test")]
    requests = mock_sdk(lambda _request: httpx.Response(200, json={"object": "list", "data": models}))

    assert check_adaption.main(["--check-model"]) == expected
    request, = requests
    assert request.method == "GET" and request.url.path == "/api/v1/models"


def test_explicit_env_file_is_used_without_echoing_key(tmp_path, monkeypatch, mock_sdk, capsys):
    monkeypatch.delenv("ADAPTION_API_KEY")
    env_file = tmp_path / ".env"
    env_file.write_text(f"ADAPTION_API_KEY={KEY}\nADAPTION_MODEL=ignored\n", encoding="utf-8")
    requests = mock_sdk(lambda _request: response("俺は技術ブログを書き始めた。"))

    assert check_adaption.main(["--env-file", str(env_file), "--live"]) == 0
    request, = requests
    assert request.headers["authorization"] == f"Bearer {KEY}"
    assert json.loads(request.content)["model"] == MODEL
    assert KEY not in capsys.readouterr().out


@pytest.mark.parametrize("name", ["ADAPTION_API_KEY", "ADAPTION_MODEL"])
def test_missing_configuration_does_not_construct_sdk_client(monkeypatch, name, capsys):
    monkeypatch.delenv(name)
    monkeypatch.setattr(adaption, "Adaption", lambda **_: pytest.fail("unexpected SDK client"))

    assert check_adaption.main(["--live"]) == 2
    assert name in capsys.readouterr().err


def test_command_requires_explicit_mode(monkeypatch):
    monkeypatch.setattr(adaption, "Adaption", lambda **_: pytest.fail("unexpected SDK client"))
    with pytest.raises(SystemExit) as result:
        check_adaption.main([])
    assert result.value.code == 2


@pytest.mark.parametrize(("status", "phrase"), [
    (401, "認証"), (403, "権限"), (404, "モデル"), (422, "設定"),
    (429, "レート制限"), (503, "一時的"),
])
def test_status_errors_have_safe_messages_and_no_retries(mock_sdk, capsys, status, phrase):
    requests = mock_sdk(lambda _: httpx.Response(status, json={"error": {"message": KEY}}))

    assert check_adaption.main(["--live"]) == 1
    assert len(requests) == 1
    output = capsys.readouterr()
    assert phrase in output.err and KEY not in output.err and not output.out


def test_timeout_is_reported_without_retry(mock_sdk, capsys):
    def timeout(request):
        raise httpx.ReadTimeout(KEY, request=request)

    requests = mock_sdk(timeout)
    assert check_adaption.main(["--live"]) == 1
    assert len(requests) == 1
    output = capsys.readouterr()
    assert "タイムアウト" in output.err and KEY not in output.err


@pytest.mark.parametrize(("answer", "status", "phrase"), [
    ("  ", "completed", "空"),
    ("途中までの回答", "incomplete", "完了"),
])
def test_empty_or_incomplete_answer_fails(mock_sdk, capsys, answer, status, phrase):
    mock_sdk(lambda _: response(answer, status))

    assert check_adaption.main(["--live"]) == 1
    output = capsys.readouterr()
    assert phrase in output.err and not output.out
