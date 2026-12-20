import pytest

from app.deployment import public_database_url, validate_public_settings


@pytest.fixture
def public_settings(monkeypatch):
    for key, value in {
        "ENABLE_DEMO": "false", "ENABLE_API_DOCS": "false", "COOKIE_SECURE": "true",
        "PERSONA_PROVIDER": "adaption", "COMMUNITY_AI_PROVIDER": "rules",
        "EMOTION_PROVIDER": "rules", "AVATAR_PROVIDER": "disabled", "PERFECT_CORP_LIVE_LIMIT": "0",
        "ADAPTION_DAILY_REQUEST_LIMIT": "0",
    }.items():
        monkeypatch.setenv(key, value)


@pytest.mark.parametrize(("key", "value"), [
    ("ENABLE_DEMO", "true"), ("PERSONA_PROVIDER", "mock"), ("COMMUNITY_AI_PROVIDER", "mock"),
    ("AVATAR_PROVIDER", "mock"), ("EMOTION_PROVIDER", "mock"), ("COOKIE_SECURE", "false"),
])
def test_public_settings_reject_local_modes(public_settings, monkeypatch, key, value):
    monkeypatch.setenv(key, value)
    with pytest.raises(RuntimeError, match=key):
        validate_public_settings({"https://public.example.test"})


def test_public_settings_require_https_and_explicit_paid_credentials(public_settings, monkeypatch):
    validate_public_settings({"https://public.example.test"})
    with pytest.raises(RuntimeError, match="HTTPS"):
        validate_public_settings({"http://public.example.test"})
    monkeypatch.setenv("ADAPTION_DAILY_REQUEST_LIMIT", "1")
    monkeypatch.delenv("ADAPTION_API_KEY", raising=False)
    with pytest.raises(RuntimeError, match="credentials"):
        validate_public_settings({"https://public.example.test"})


def test_public_database_rejects_development_password(monkeypatch):
    monkeypatch.setenv("POSTGRES_PASSWORD", "local-development-only")
    with pytest.raises(RuntimeError, match="separate database password"):
        public_database_url()
    strong = "synthetic$/:@24characters-in-test"
    monkeypatch.setenv("POSTGRES_PASSWORD", strong)
    assert public_database_url().password == strong

@pytest.mark.parametrize(("key", "value"), [
    ("PERFECT_CORP_API_KEY", ""),
    ("PERFECT_CORP_LIVE_LIMIT", "0"),
    ("PERFECT_CORP_LIVE_LIMIT", "101"),
    ("AVATAR_DAILY_LIMIT", "2"),
])
def test_public_avatar_settings_require_explicit_bounded_access(public_settings, monkeypatch, key, value):
    monkeypatch.setenv("AVATAR_PROVIDER", "perfect_corp")
    monkeypatch.setenv("AVATAR_DAILY_LIMIT", "1")
    monkeypatch.setenv("PERFECT_CORP_LIVE_LIMIT", "3")
    monkeypatch.setenv("PERFECT_CORP_API_KEY", "synthetic-avatar-key")
    validate_public_settings({"https://public.example.test"})
    monkeypatch.setenv(key, value)
    with pytest.raises(RuntimeError, match="Perfect Corp"):
        validate_public_settings({"https://public.example.test"})
