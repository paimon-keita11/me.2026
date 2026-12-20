import os
from datetime import datetime, timezone
from uuid import uuid4

from sqlalchemy import JSON, DateTime, ForeignKey, Index, LargeBinary, String, UniqueConstraint, create_engine, event
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, sessionmaker

from .deployment import PUBLIC_DEPLOYMENT, public_database_url

URL = public_database_url() if PUBLIC_DEPLOYMENT else os.getenv("DATABASE_URL", "sqlite:///./me2026.db")
engine = create_engine(URL, hide_parameters=True)

def enable_foreign_keys_on_engine(database):
    @event.listens_for(database, "connect")
    def enable_foreign_keys(connection, _record):
        connection.execute("PRAGMA foreign_keys=ON")

if engine.dialect.name == "sqlite":
    enable_foreign_keys_on_engine(engine)

SessionLocal = sessionmaker(engine, expire_on_commit=False)


def now():
    return datetime.now(timezone.utc)


def iso_now():
    return now().isoformat()


class Base(DeclarativeBase):
    pass


class Record:
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class User(Record, Base):
    __tablename__ = "users"
    handle: Mapped[str] = mapped_column(String(32), unique=True)
    password: Mapped[str | None] = mapped_column(String(160))
    profile: Mapped[dict] = mapped_column(JSON)
    persona: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    drafts: Mapped[dict] = mapped_column(JSON, default=dict)
    publication: Mapped[dict] = mapped_column(JSON, default=dict)
    demo: Mapped[bool] = mapped_column(default=False)
    listed: Mapped[bool] = mapped_column(default=False, index=True)


class Owned:
    owner: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)


class AuthSession(Owned, Base):
    __tablename__ = "sessions"
    digest: Mapped[str] = mapped_column(String(64), primary_key=True)
    expires: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class Memory(Record, Owned, Base):
    __tablename__ = "memories"
    data: Mapped[dict] = mapped_column(JSON)


class Room(Record, Owned, Base):
    __tablename__ = "chat_rooms"
    __table_args__ = (Index("ix_chat_rooms_owner_target_year", "owner", "target", "year"),)
    year: Mapped[int] = mapped_column(server_default="2026")
    target: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)


class Message(Record, Base):
    __tablename__ = "chat_messages"
    room: Mapped[str] = mapped_column(ForeignKey("chat_rooms.id", ondelete="CASCADE"), index=True)
    data: Mapped[dict] = mapped_column(JSON)


class Encounter(Record, Owned, Base):
    __tablename__ = "ai_encounters"
    target: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    status: Mapped[str] = mapped_column(String(16), index=True)
    data: Mapped[dict] = mapped_column(JSON)
    request_key: Mapped[str] = mapped_column(String(80))


class AvatarJob(Record, Owned, Base):
    __tablename__ = "avatar_jobs"
    __table_args__ = (UniqueConstraint("owner", "year", "provider", "fingerprint"),)
    year: Mapped[int]
    provider: Mapped[str] = mapped_column(String(20))
    fingerprint: Mapped[str] = mapped_column(String(64))
    status: Mapped[str] = mapped_column(String(16))
    external_id: Mapped[str | None] = mapped_column(String(512))
    image: Mapped[bytes | None] = mapped_column(LargeBinary, deferred=True)


class AvatarBudget(Base):
    __tablename__ = "avatar_budget"
    id: Mapped[int] = mapped_column(primary_key=True)
    used: Mapped[int]


class CommunityProfile(Record, Owned, Base):
    __tablename__ = "community_profiles"
    __table_args__ = (UniqueConstraint("owner", "year"),
                      Index("ix_community_profiles_eligibility", "year", "visible", "recommend"))
    year: Mapped[int]
    data: Mapped[dict] = mapped_column(JSON)
    # Retained for existing profile records after the questionnaire was retired.
    diagnosis: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    visible: Mapped[bool]
    recommend: Mapped[bool]


class SocialLink(Record, Owned, Base):
    __tablename__ = "social_links"
    site: Mapped[str] = mapped_column(String(20))
    url: Mapped[str] = mapped_column(String(500))
    public: Mapped[bool]
    updated_at: Mapped[str] = mapped_column(String(40))


class Relationship(Base):
    __tablename__ = "relationships"
    owner: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    target: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True, index=True)
    action: Mapped[str] = mapped_column(String(12))


class Usage(Record, Owned, Base):
    __tablename__ = "usage_logs"
    action: Mapped[str] = mapped_column(String(20))


class AdaptionDailyBudget(Base):
    __tablename__ = "adaption_daily_budget"
    day: Mapped[str] = mapped_column(String(10), primary_key=True)
    used: Mapped[int]


class AdaptionInferenceWindow(Base):
    __tablename__ = "adaption_inference_window"
    id: Mapped[int] = mapped_column(primary_key=True)
    reservations: Mapped[list] = mapped_column(JSON)
    blocked_until: Mapped[float]


def get_db():
    with SessionLocal() as db:
        yield db
