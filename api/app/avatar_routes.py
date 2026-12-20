import base64
import binascii
import hashlib
import os
from datetime import timedelta
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import func, select, text

from .community_routes import snapshot
from .db import AvatarBudget, AvatarJob, get_db, now
from .perfect_corp import AVATAR_MODE, MAX_PHOTO, MOCK_STYLES, PerfectCorp, PerfectCorpError, image_jpeg, mock_image
from .security import current_user, lock_user

router = APIRouter(prefix="/api/v1/avatars")
DB = Depends(get_db)
AUTH = Depends(current_user)
MAX_AVATAR_BODY = (MAX_PHOTO * 4 // 3) + 4096
DAILY_LIMIT = max(1, int(os.getenv("AVATAR_DAILY_LIMIT", "3")))
LIVE_LIMIT = max(0, int(os.getenv("PERFECT_CORP_LIVE_LIMIT", "0")))


class GenerateAvatar(BaseModel):
    model_config = ConfigDict(extra="forbid")

    consent: Literal[True]
    year: int = Field(default=2026, ge=2026, le=2100)
    regeneration_key: UUID | None = None
    template: str = Field(min_length=1, max_length=200)
    photo: str = Field(min_length=1, max_length=MAX_AVATAR_BODY - 1024)


def job_data(job):
    return {
        "id": job.id, "year": job.year, "status": job.status, "provider": job.provider,
        "image": f"/api/v1/avatars/{job.id}/image" if job.status == "ready" else None,
    }


def owned(db, user, job_id, lock=False):
    query = select(AvatarJob).where(AvatarJob.owner == user.id, AvatarJob.id == job_id)
    if lock:
        query = query.with_for_update().execution_options(populate_existing=True)
    job = db.scalar(query)
    if not job or job.status == "deleted":
        raise HTTPException(404, "アバターが見つかりません。")
    return job


@router.get("/templates")
async def list_templates(_user=AUTH, db=DB):
    if AVATAR_MODE == "disabled":
        return {"provider": "disabled", "enabled": False, "templates": []}
    if AVATAR_MODE == "mock":
        return {"provider": "mock", "enabled": True, "templates": [{"id": key, "name": value[0]} for key, value in MOCK_STYLES.items()]}
    budget = db.get(AvatarBudget, 1)
    if (budget.used if budget else 0) >= LIVE_LIMIT:
        return {"provider": AVATAR_MODE, "enabled": False, "templates": []}
    try:
        return {"provider": AVATAR_MODE, "enabled": True, "templates": await PerfectCorp().templates()}
    except PerfectCorpError:
        raise HTTPException(503, "アバターのスタイルを取得できませんでした。")


@router.get("/years")
def avatar_years(user=AUTH, db=DB):
    return list(db.scalars(select(AvatarJob.year).where(
        AvatarJob.owner == user.id, AvatarJob.status != "deleted"
    ).distinct().order_by(AvatarJob.year)))


@router.get("")
def list_avatars(year: Annotated[int | None, Query(ge=2026, le=2100)] = None, user=AUTH, db=DB):
    query = select(AvatarJob).where(AvatarJob.owner == user.id, AvatarJob.status != "deleted")
    if year is not None:
        query = query.where(AvatarJob.year == year)
    return [job_data(job) for job in db.scalars(query.order_by(AvatarJob.created_at.desc()).limit(15))]


@router.post("", status_code=202)
async def generate(data: GenerateAvatar, user=AUTH, db=DB):
    if AVATAR_MODE == "mock" and data.template not in MOCK_STYLES:
        raise HTTPException(422, "有効なスタイルを選択してください。")
    if AVATAR_MODE not in {"mock", "perfect_corp"}:
        raise HTTPException(503, "アバターの設定を確認してください。")
    try:
        photo = image_jpeg(base64.b64decode(data.photo, validate=True), MAX_PHOTO, 4096)
    except (ValueError, binascii.Error) as error:
        raise HTTPException(422, f"写真を確認してください。{error}") from None
    content = photo + b"\0" + data.template.encode()
    if data.regeneration_key:
        content += b"\0" + data.regeneration_key.bytes
    fingerprint = hashlib.sha256(content).hexdigest()
    lock_user(db, user.id)
    if data.year != 2026 and not snapshot(db, user.id, data.year):
        raise HTTPException(409, "先に対象年度のプロフィールを保存してください。")
    existing = db.scalar(select(AvatarJob).where(
        AvatarJob.owner == user.id, AvatarJob.year == data.year, AvatarJob.provider == AVATAR_MODE,
        AvatarJob.fingerprint == fingerprint,
    ))
    if existing:
        if existing.status == "deleted":
            raise HTTPException(409, "同じ写真とスタイルは使用済みです。再生成を選ぶか、別のスタイルを選んでください。")
        return job_data(existing)
    recent = db.scalar(select(func.count()).select_from(AvatarJob).where(
        AvatarJob.owner == user.id, AvatarJob.provider == AVATAR_MODE, AvatarJob.created_at >= now() - timedelta(days=1),
    ))
    if recent >= DAILY_LIMIT:
        raise HTTPException(429, "アバター生成の上限に達しました。")
    provider = None
    if AVATAR_MODE == "perfect_corp":
        if db.bind.dialect.name == "postgresql":
            db.execute(text("SELECT pg_advisory_xact_lock(5072026)"))
        budget = db.get(AvatarBudget, 1) or AvatarBudget(id=1, used=0)
        if budget.used >= LIVE_LIMIT:
            raise HTTPException(429, "実画像生成の許可枠に達しました。")
        try:
            provider = PerfectCorp()
        except PerfectCorpError:
            raise HTTPException(503, "Perfect Corpの接続設定を確認してください。")
        budget.used += 1
        db.add(budget)
    job = AvatarJob(owner=user.id, year=data.year, provider=AVATAR_MODE, fingerprint=fingerprint, status="pending")
    db.add(job)
    db.commit()

    if provider is None:
        job.image = mock_image(data.template)
        job.status = "ready"
    else:
        try:
            job.external_id = await provider.start(photo, data.template)
        except PerfectCorpError:
            job.status = "failed"
            db.commit()
            raise HTTPException(503, "アバター生成を開始できませんでした。生成枠と接続を確認してください。")
    db.commit()
    return job_data(job)


@router.get("/{job_id}")
async def get_avatar(job_id: str, user=AUTH, db=DB):
    job = owned(db, user, job_id)
    if job.status == "pending" and now() - job.created_at.replace(tzinfo=now().tzinfo) >= timedelta(minutes=10):
        job = owned(db, user, job_id, lock=True)
        if job.status == "pending":
            job.status = "failed"
            db.commit()
    if job.status == "pending" and job.external_id:
        try:
            status, image = await PerfectCorp().poll(job.external_id)
        except PerfectCorpError:
            raise HTTPException(503, "アバターの進行状況を取得できませんでした。")
        if status != "pending":
            job = owned(db, user, job_id, lock=True)
            if job.status == "pending":
                job.status, job.image = status, image
                db.commit()
    return job_data(job)


@router.get("/{job_id}/image")
def get_image(job_id: str, user=AUTH, db=DB):
    job = owned(db, user, job_id)
    if job.status != "ready" or not job.image:
        raise HTTPException(404, "画像が見つかりません。")
    return Response(job.image, media_type="image/jpeg", headers={"Cache-Control": "private, no-store"})


@router.delete("/{job_id}", status_code=204)
def delete_avatar(job_id: str, user=AUTH, db=DB):
    job = owned(db, user, job_id, lock=True)
    if job.status == "pending":
        raise HTTPException(409, "生成完了後に削除してください。")
    job.status = "deleted"
    job.image = None
    db.commit()
