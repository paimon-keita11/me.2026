import os
import re
from io import BytesIO
from urllib.parse import quote, urlsplit

import httpx
from PIL import Image, ImageDraw, ImageOps, UnidentifiedImageError

PRODUCTION_HOST = "yce-api-01.makeupar.com"
PRODUCTION_URL = f"https://{PRODUCTION_HOST}"
AVATAR_MODE = os.getenv("AVATAR_PROVIDER", "mock")
MAX_PHOTO = 2 * 1024 * 1024
MAX_RESULT = 5 * 1024 * 1024
TASK = "/s2s/v2.0/task/ai-avatar-single"
TEMPLATES = "/s2s/v2.0/task/template/ai-avatar"
FILE = "/s2s/v2.0/file/ai-avatar"
MOCK_STYLES = {"studio": ("スタジオ", "#eeeaff", "#635bff"), "sky": ("ブルー", "#dcf3ff", "#24799c")}


class PerfectCorpError(Exception):
    """The provider operation failed or returned an invalid response."""


def image_jpeg(raw, limit, max_side):
    if not raw or len(raw) > limit:
        raise ValueError("画像サイズが上限を超えています。")
    try:
        with Image.open(BytesIO(raw), formats=("JPEG", "PNG")) as image:
            if min(image.size) < 64 or max(image.size) > max_side or getattr(image, "n_frames", 1) != 1:
                raise ValueError("画像の寸法または形式に対応していません。")
            cleaned = ImageOps.exif_transpose(image).convert("RGB")
            buffer = BytesIO()
            cleaned.save(buffer, "JPEG", quality=88, optimize=True)
            if buffer.tell() > limit:
                raise ValueError("画像サイズが上限を超えています。")
            return buffer.getvalue()
    except (UnidentifiedImageError, Image.DecompressionBombError, OSError, SyntaxError):
        raise ValueError("JPEGまたはPNGの画像を選択してください。") from None


def mock_image(template):
    _, background, accent = MOCK_STYLES[template]
    image = Image.new("RGB", (320, 320), background)
    draw = ImageDraw.Draw(image)
    draw.ellipse((46, 46, 274, 274), outline=accent, width=3)
    draw.ellipse((116, 73, 204, 161), fill=accent)
    draw.rounded_rectangle((82, 176, 238, 247), radius=34, fill=accent)
    buffer = BytesIO()
    image.save(buffer, "JPEG", quality=88)
    return buffer.getvalue()


def permitted_asset(url):
    try:
        parsed = urlsplit(url)
        host = parsed.hostname or ""
        supplier = host.endswith((".makeupar.com", ".perfectcorp.com"))
        bucket = re.fullmatch(r"yce-[a-z0-9-]+\.s3(?:-accelerate|[.-][a-z0-9-]+)?\.amazonaws\.com", host)
        return (parsed.scheme == "https" and not parsed.username and not parsed.password
                and parsed.port in (None, 443) and bool(supplier or bucket))
    except (TypeError, ValueError):
        return False


class PerfectCorp:
    def __init__(self):
        self.key = os.getenv("PERFECT_CORP_API_KEY", "").strip()
        self.base_url = os.getenv("PERFECT_CORP_BASE_URL", PRODUCTION_URL).rstrip("/")
        if not self.key or self.base_url != PRODUCTION_URL:
            raise PerfectCorpError("Perfect Corp configuration is missing or invalid")

    async def request(self, method, path, body=None):
        try:
            async with httpx.AsyncClient(timeout=15, follow_redirects=False) as client:
                response = await client.request(method, self.base_url + path,
                                                headers={"Authorization": f"Bearer {self.key}"}, json=body)
                response.raise_for_status()
                result = response.json()
                if result.get("status") != 200 or not isinstance(result.get("data"), dict):
                    raise PerfectCorpError("Invalid Perfect Corp response")
                return result["data"]
        except (httpx.HTTPError, TypeError, ValueError, AttributeError):
            raise PerfectCorpError("Perfect Corp request failed") from None

    async def templates(self):
        data = await self.request("GET", TEMPLATES)
        templates = data.get("templates")
        if not isinstance(templates, list):
            raise PerfectCorpError("Missing templates in Perfect Corp response")
        return [{"id": item["id"], "name": item.get("title") or item["id"]} for item in templates
                if isinstance(item, dict) and isinstance(item.get("id"), str)]

    async def start(self, photo, template):
        data = await self.request("POST", FILE, {
            "files": [{"content_type": "image/jpeg", "file_name": "portrait.jpg", "file_size": len(photo)}],
        })
        try:
            file = data["files"][0]
            upload = file["requests"][0]
            if upload["method"] != "PUT" or not permitted_asset(upload["url"]):
                raise PerfectCorpError("Unexpected upload destination")
            headers = {name: value for name, value in upload.get("headers", {}).items()
                       if name.lower() in {"content-type", "content-length"} or name.lower().startswith("x-amz-")}
            async with httpx.AsyncClient(timeout=20, follow_redirects=False) as client:
                response = await client.put(upload["url"], content=photo, headers=headers)
                response.raise_for_status()
            result = await self.request("POST", TASK, {"template_id": template, "src_file_id": file["file_id"]})
            task = result["task_id"]
            if not isinstance(task, str) or not task or len(task) > 512:
                raise PerfectCorpError("Invalid task ID")
            return task
        except (httpx.HTTPError, IndexError, KeyError, TypeError, AttributeError):
            raise PerfectCorpError("Perfect Corp upload or task creation failed") from None

    async def poll(self, task):
        data = await self.request("GET", f"{TASK}/{quote(task, safe='')}")
        status = data.get("task_status")
        if status == "error":
            return "failed", None
        if status != "success":
            return "pending", None
        results = data.get("results")
        url = results.get("url") if isinstance(results, dict) else None
        if not url or not permitted_asset(url):
            raise PerfectCorpError("Unexpected result destination")
        try:
            async with httpx.AsyncClient(timeout=20, follow_redirects=False) as client:
                buffer = bytearray()
                async with client.stream("GET", url, headers={"Accept-Encoding": "identity"}) as response:
                    response.raise_for_status()
                    async for chunk in response.aiter_bytes(65536):
                        if len(buffer) + len(chunk) > MAX_RESULT:
                            raise PerfectCorpError("Perfect Corp image was too large")
                        buffer.extend(chunk)
            return "ready", image_jpeg(bytes(buffer), MAX_RESULT, 4096)
        except (httpx.HTTPError, ValueError):
            raise PerfectCorpError("Perfect Corp image download failed") from None
