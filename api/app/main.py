import os
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from .adaption_provider import AdaptionRateLimited
from .avatar_routes import MAX_AVATAR_BODY, router as avatar_router
from .community_routes import router as community_router, seed_catalog_community
from .content import DEMOS, seed_demo
from .db import SessionLocal, User
from .deployment import PUBLIC_DEPLOYMENT, validate_public_settings
from .routes import router
from .providers import EMOTION_MODE, PERSONA_MODE
from .security import record_adaption_throttle

MAX_BODY = 65536
EXCLUDED_PUBLIC_ROUTES = (
    "/api/v1/community/social", "/api/v1/community/recommendations",
    "/api/v1/community/profiles", "/api/v1/community/relationships",
    "/api/v1/personas/publication", "/api/v1/encounters",
)
ALLOWED_ORIGINS = set(filter(None, (origin.strip() for origin in os.getenv(
    "WEB_ALLOWED_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000").split(","))))
ENABLE_DEMO = os.getenv("ENABLE_DEMO", "true").lower() == "true"


@asynccontextmanager
async def lifespan(_app):
    if PUBLIC_DEPLOYMENT:
        validate_public_settings(ALLOWED_ORIGINS)
        with SessionLocal() as db:
            if db.scalar(select(User.id).where(User.demo.is_(True)).limit(1)):
                raise RuntimeError("Public deployment cannot reuse a demo database")
    if ENABLE_DEMO:
        with SessionLocal() as db:
            for handle in DEMOS:
                try:
                    with db.begin_nested():
                        sample = db.scalar(select(User).where(User.handle == f"sample-{handle}"))
                        sample = sample or seed_demo(db, handle, catalog=True)
                        seed_catalog_community(db, sample)
                except IntegrityError:
                    pass
            db.commit()
    yield


ENABLE_API_DOCS = os.getenv("ENABLE_API_DOCS", "false").lower() == "true"
app = FastAPI(
    title="me.2026", version="1.0.0", lifespan=lifespan,
    docs_url="/api/v1/docs", openapi_url="/api/v1/openapi.json" if ENABLE_API_DOCS else None,
    redoc_url=None,
)
app.include_router(router)
app.include_router(avatar_router)
app.include_router(community_router)


@app.get("/api/v1/health")
def health():
    return {"status": "ok", "demo_enabled": ENABLE_DEMO, "persona_provider": PERSONA_MODE, "emotion_provider": EMOTION_MODE}


@app.exception_handler(AdaptionRateLimited)
def adaption_throttled(_request, error):
    with SessionLocal() as db:
        wait = record_adaption_throttle(db, error.retry_after)
    return JSONResponse({"detail": "Adaptionの利用制限に達しました。"}, status_code=429,
                        headers={"Retry-After": str(wait)})


@app.exception_handler(RequestValidationError)
async def validation_error(_request, exc):
    issues = [{"field": list(error["loc"]), "message": error["msg"]} for error in exc.errors()]
    return JSONResponse({"detail": "入力内容を確認してください。", "issues": issues}, status_code=422)


@app.middleware("http")
async def request_limits(request: Request, call_next):
    path = request.url.path.rstrip("/")
    if PUBLIC_DEPLOYMENT and (path == "/api/v1/personas" or any(
        path == excluded or path.startswith(excluded + "/") for excluded in EXCLUDED_PUBLIC_ROUTES
    )):
        return JSONResponse({"detail": "この機能は利用できません。"}, status_code=404,
                            headers={"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"})
    if request.method in {"POST", "PUT", "PATCH", "DELETE"}:
        origin = request.headers.get("origin")
        cross_origin = bool(origin and origin not in ALLOWED_ORIGINS)
        if request.headers.get("sec-fetch-site") == "cross-site" or cross_origin:
            return JSONResponse({"detail": "リクエストの送信元を確認できません。"}, status_code=403)
        limit = MAX_AVATAR_BODY if request.method == "POST" and request.url.path == "/api/v1/avatars" else MAX_BODY
        size = 0
        chunks = []
        async for chunk in request.stream():
            size += len(chunk)
            if size > limit:
                return JSONResponse({"detail": "送信可能なサイズを超えています。"}, status_code=413)
            if chunk:
                chunks.append(chunk)
        request._body = b"".join(chunks)
    response = await call_next(request)
    response.headers["Cache-Control"] = "no-store"
    response.headers["X-Content-Type-Options"] = "nosniff"
    return response
