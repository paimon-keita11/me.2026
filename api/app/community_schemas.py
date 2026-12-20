from ipaddress import ip_address
from typing import Annotated, Literal
from urllib.parse import urlsplit, urlunsplit

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator, model_validator

Tag = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=60)]
SITE_HOSTS = {
    "github": {"github.com", "www.github.com"},
    "x": {"x.com", "twitter.com", "www.x.com", "www.twitter.com"},
    "instagram": {"instagram.com", "www.instagram.com"},
    "qiita": {"qiita.com", "www.qiita.com"},
    "zenn": {"zenn.dev", "www.zenn.dev"},
    "linkedin": {"linkedin.com", "www.linkedin.com", "jp.linkedin.com"},
}
Site = Literal["github", "x", "instagram", "qiita", "zenn", "linkedin", "website"]


class Payload(BaseModel):
    model_config = ConfigDict(extra="forbid")


class CommunityInput(Payload):
    display_name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=50)]
    bio: str = Field(default="", max_length=700)
    interests: list[Tag] = Field(default_factory=list, max_length=12)
    values: list[Tag] = Field(default_factory=list, max_length=12)
    skills: list[Tag] = Field(default_factory=list, max_length=12)
    looking_for: list[Tag] = Field(default_factory=list, max_length=12)
    goals: list[Tag] = Field(default_factory=list, max_length=12)
    experiences: list[Tag] = Field(default_factory=list, max_length=12)
    personality: str = Field(default="", max_length=300)
    pronoun: str = Field(default="", max_length=30)
    tone: str = Field(default="", max_length=160)
    public: bool = False
    recommend: bool = False
    show_avatar: bool = False

    @model_validator(mode="before")
    @classmethod
    def accept_legacy_profile(cls, data):
        if isinstance(data, dict) and "show_animal" in data:
            return {key: value for key, value in data.items() if key != "show_animal"}
        return data


class SocialInput(Payload):
    site: Site
    url: Annotated[str, StringConstraints(strip_whitespace=True, max_length=500)]
    public: bool = False

    @field_validator("url")
    @classmethod
    def validate_url(cls, value, info):
        try:
            parsed = urlsplit(value)
            host = (parsed.hostname or "").encode("idna").decode().lower()
            if (parsed.scheme != "https" or not host or parsed.username or parsed.password or
                    parsed.port not in (None, 443) or "\\" in value or any(ord(char) < 33 for char in value)):
                raise ValueError
            domains = SITE_HOSTS.get(info.data.get("site"))
            if domains is not None:
                if host not in domains or not parsed.path.strip("/"):
                    raise ValueError
            else:
                try:
                    address = ip_address(host)
                except ValueError:
                    if "." not in host or host.endswith((".local", ".localhost", ".internal")):
                        raise ValueError("invalid hostname")
                else:
                    if not address.is_global:
                        raise ValueError
        except (ValueError, UnicodeError):
            raise ValueError("対象SNSの公開プロフィール、またはHTTPSのWebサイトを入力してください。") from None
        authority = f"[{host}]" if ":" in host else host
        return urlunsplit(("https", authority, parsed.path or "/", "", ""))


class RelationshipInput(Payload):
    action: Literal["hide", "block", "clear"]
