import os
from urllib.parse import urlsplit

from sqlalchemy import URL

PUBLIC_DEPLOYMENT = os.getenv("DEPLOYMENT_PROFILE") == "public"


def public_database_url():
    password = os.getenv("POSTGRES_PASSWORD", "")
    if len(password) < 24 or password == "local-development-only":
        raise RuntimeError("Public deployment requires a separate database password of at least 24 characters")
    return URL.create(
        "postgresql+psycopg", username=os.getenv("POSTGRES_USER", "me2026"), password=password,
        host="db", database=os.getenv("POSTGRES_DB", "me2026"),
    )


def validate_public_settings(origins):
    expected = {
        "ENABLE_DEMO": "false", "ENABLE_API_DOCS": "false", "COOKIE_SECURE": "true",
        "PERSONA_PROVIDER": "adaption", "COMMUNITY_AI_PROVIDER": "rules",
        "EMOTION_PROVIDER": "rules",
    }
    for key, value in expected.items():
        if os.getenv(key) != value:
            raise RuntimeError(f"Invalid setting for public deployment: {key}")
    avatar = os.getenv("AVATAR_PROVIDER", "disabled")
    if avatar not in {"disabled", "perfect_corp"}:
        raise RuntimeError("Invalid setting for public deployment: AVATAR_PROVIDER")
    try:
        avatar_limit = int(os.getenv("PERFECT_CORP_LIVE_LIMIT", "0"))
    except ValueError:
        raise RuntimeError("Invalid public Perfect Corp generation limit") from None
    if avatar == "disabled" and avatar_limit != 0:
        raise RuntimeError("Disabled public avatar generation requires a zero Perfect Corp limit")
    if avatar == "perfect_corp" and (
        not 1 <= avatar_limit <= 100 or not os.getenv("PERFECT_CORP_API_KEY", "").strip()
        or os.getenv("AVATAR_DAILY_LIMIT") != "1"
    ):
        raise RuntimeError("Public Perfect Corp generation requires credentials and bounded generation limits")
    if len(origins) != 1:
        raise RuntimeError("Public deployment requires one HTTPS application origin")
    origin = next(iter(origins))
    parsed = urlsplit(origin)
    if (parsed.scheme != "https" or not parsed.hostname or parsed.username or parsed.password
            or parsed.path or parsed.query or parsed.fragment):
        raise RuntimeError("Public deployment requires one HTTPS application origin")
    stack = os.getenv("ADAPTION_MODEL", "").strip()
    if int(os.getenv("ADAPTION_DAILY_REQUEST_LIMIT", "0")) > 0 and (
        not os.getenv("ADAPTION_API_KEY", "").strip()
        or not stack.startswith("stack/") or not stack.removeprefix("stack/")
    ):
        raise RuntimeError("Public Adaption inference requires explicit credentials and an existing Stack")
