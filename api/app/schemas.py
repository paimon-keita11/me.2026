from datetime import date
from typing import Annotated, Literal
from urllib.parse import urlparse

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator

Short = Annotated[str, StringConstraints(strip_whitespace=True, max_length=80)]
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=50)]
Handle = Annotated[str, StringConstraints(pattern=r"^[a-z0-9_]{3,32}$")]
Answer = Annotated[str, StringConstraints(strip_whitespace=True, max_length=700)]
Mode = Literal["quick", "full"]
Permission = Literal["private", "chat", "encounters"]
Category = Literal["仕事", "勉強", "恋愛", "家族", "趣味", "旅行", "挑戦", "その他"]
Emotion = Literal["喜び", "悲しみ", "怒り", "不安", "驚き", "期待", "中立"]


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Credentials(Input):
    handle: Handle
    password: str = Field(min_length=10, max_length=128)


class Register(Credentials):
    name: Name


class Demo(Input):
    handle: Literal["kei", "mina", "sora", "yuu", "aoi"]


class Profile(Input):
    name: Name
    age: Short = ""
    occupation: Short = ""
    hobbies: list[Short] = Field(default_factory=list, max_length=12)
    bio: str = Field(default="", max_length=700)
    avatar: str = Field(default="", max_length=600)

    @field_validator("avatar")
    @classmethod
    def validate_avatar(cls, value):
        if value and (urlparse(value).scheme != "https" or not urlparse(value).hostname):
            raise ValueError("プロフィール画像URLは https:// で入力してください。")
        return value


class Interview(Input):
    mode: Mode
    answers: dict[Annotated[str, StringConstraints(pattern=r"^(?:[0-9]|1[0-9]|2[0-5])$")], Answer] = Field(max_length=26)
    pronoun: Short = "私"
    tone: Short = ""
    year_goal: Answer = ""


class MemoryInput(Input):
    title: Name
    date: date
    body: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=5000)]
    category: Category = "その他"
    emotion: Emotion | None = None
    public: bool = False

    @field_validator("date")
    @classmethod
    def year(cls, value):
        if not 1900 <= value.year <= date.today().year:
            raise ValueError("過去または今年の日付を選択してください。")
        return value


class Publication(Input):
    mode: Permission = "private"
    fields: list[Literal["occupation", "hobbies", "bio", "avatar", "challenge", "goal", "style"]] = Field(default_factory=list, max_length=7)
    memory_ids: list[Annotated[str, StringConstraints(max_length=36)]] = Field(default_factory=list, max_length=100)


class ChatInput(Input):
    year: int = Field(default=2026, ge=1900, le=2100)
    target: str | None = Field(default=None, max_length=36)
    message: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2000)]


class Rating(Input):
    rating: Literal["up", "down"]


class StartEncounter(Input):
    target: str = Field(max_length=36)
    theme: Name
    request_key: Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9_-]{8,80}$")]
