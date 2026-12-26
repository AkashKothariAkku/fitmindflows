import asyncio
import uuid
from pathlib import Path

from app.core.config import settings
from app.services.common import slugify

ALLOWED = {
    "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "image/gif": ".gif",
    "image/svg+xml": ".svg", "image/avif": ".avif", "video/mp4": ".mp4", "application/pdf": ".pdf",
}
MAX_BYTES = 25 * 1024 * 1024

# resumes (public, unauthenticated uploads): strict allow-list of mime + extension + magic bytes
RESUME_MAX_BYTES = 5 * 1024 * 1024
RESUME_TYPES = {
    "application/pdf": (".pdf", (b"%PDF-",)),
    "application/msword": (".doc", (b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1",)),
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document": (".docx", (b"PK\x03\x04",)),
}


def svg_is_safe(content: bytes) -> bool:
    """Reject SVGs carrying script, event handlers, javascript: URLs, foreignObject or external entities."""
    import re

    t = content.decode("utf-8", "ignore").lower()
    return not re.search(r"<\s*script|<\s*foreignobject|<!entity|<!doctype[^>]*\[|\son[a-z]+\s*=|javascript:|data:text/html", t)


async def save_upload(filename: str, content: bytes, mime: str, subdir: str = "", ext: str | None = None, token_len: int = 10) -> str:
    """Persist bytes; returns public URL (relative /uploads/... for local). The stored name is server-generated:
    random token + slugified stem + extension derived from the mime type, so client filenames cannot traverse paths."""
    ext = ext or ALLOWED.get(mime) or Path(filename.replace("\\", "/")).suffix.lower() or ".bin"
    stem = slugify(Path(filename.replace("\\", "/")).stem)[:60]
    key = f"{uuid.uuid4().hex[:token_len]}-{stem}{ext}"
    if subdir:
        key = f"{subdir}/{key}"
    if settings.storage_backend == "s3" and settings.s3_bucket:
        return await asyncio.to_thread(_s3_put, key, content, mime)
    d = settings.upload_path
    d.mkdir(parents=True, exist_ok=True)
    target = (d / key).resolve()
    if d.resolve() not in target.parents:
        raise ValueError("invalid upload path")
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(content)
    return f"/uploads/{key}"


def _s3_put(key: str, content: bytes, mime: str) -> str:
    import boto3

    s3 = boto3.client(
        "s3",
        region_name=settings.s3_region or None,
        endpoint_url=settings.s3_endpoint_url or None,
        aws_access_key_id=settings.s3_access_key or None,
        aws_secret_access_key=settings.s3_secret_key or None,
    )
    s3.put_object(Bucket=settings.s3_bucket, Key=f"uploads/{key}", Body=content, ContentType=mime)
    base = settings.s3_public_base_url.rstrip("/") or f"https://{settings.s3_bucket}.s3.amazonaws.com"
    return f"{base}/uploads/{key}"
