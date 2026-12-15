import base64
import hashlib
import os
import secrets
from datetime import timedelta
from hmac import compare_digest

from fastapi import Cookie, Depends, HTTPException, Response
from sqlalchemy import func, select

from .db import AuthSession, Usage, User, get_db, now

COOKIE = "me2026_session"
SECURE = os.getenv("COOKIE_SECURE", "false").lower() == "true"
DAILY_LIMIT = max(1, int(os.getenv("DAILY_AI_REQUEST_LIMIT", "40")))
RULES = {"chat": (10, 60), "encounter": (3, 60), "persona": (5, 3600), "analysis": (5, 3600), "recommend_reason": (4, 60)}


def password_digest(password, salt):
    return hashlib.scrypt(password.encode(), salt=bytes.fromhex(salt), n=16384, r=8, p=1)


def password_hash(password, salt=None):
    salt = salt or secrets.token_hex(16)
    digest = base64.urlsafe_b64encode(password_digest(password, salt)).decode("ascii")
    return f"{salt}:b64:{digest}"


DUMMY_PASSWORD_HASH = password_hash(secrets.token_hex(16))


def verify_password(password, encoded):
    candidate = encoded or DUMMY_PASSWORD_HASH
    salt, _, stored = candidate.partition(":")
    try:
        digest = password_digest(password, salt)
        expected = ("b64:" + base64.urlsafe_b64encode(digest).decode("ascii")
                    if stored.startswith("b64:") else digest.hex())
        return bool(encoded and compare_digest(stored.encode(), expected.encode()))
    except ValueError:
        return False


def digest(token):
    return hashlib.sha256(token.encode()).hexdigest()


def sign_in(db, user, response):
    token = secrets.token_urlsafe(32)
    db.add(AuthSession(digest=digest(token), owner=user.id, expires=now() + timedelta(days=7)))
    db.commit()
    response.set_cookie(COOKIE, token, httponly=True, secure=SECURE, samesite="lax", max_age=604800)


def current_user(db=Depends(get_db), token: str | None = Cookie(default=None, alias=COOKIE)):
    user = db.scalar(select(User).join(AuthSession, AuthSession.owner == User.id).where(
        AuthSession.digest == digest(token or ""), AuthSession.expires > now()))
    if not user:
        raise HTTPException(401, "ログインしてください。")
    return user


def end_session(db, token, response):
    if token:
        record = db.get(AuthSession, digest(token))
        if record:
            db.delete(record)
            db.commit()
    response.delete_cookie(COOKIE, secure=SECURE, httponly=True, samesite="lax")


def lock_user(db, user_id):
    return db.scalar(select(User).where(User.id == user_id).with_for_update().execution_options(populate_existing=True))


def charge(db, user, action):
    lock_user(db, user.id)
    count, seconds = RULES[action]
    since = now() - timedelta(seconds=seconds)
    recent = db.scalar(select(func.count()).select_from(Usage).where(
        Usage.owner == user.id, Usage.action == action, Usage.created_at >= since))
    today = now().replace(hour=0, minute=0, second=0, microsecond=0)
    daily = db.scalar(select(func.count()).select_from(Usage).where(Usage.owner == user.id, Usage.created_at >= today))
    if recent >= count or daily >= DAILY_LIMIT:
        raise HTTPException(429, "短時間に多くのリクエストが送信されました。しばらく待ってから再度お試しください。")
    db.add(Usage(owner=user.id, action=action))
