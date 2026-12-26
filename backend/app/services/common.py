import asyncio
import logging
import re
import uuid
from datetime import date, datetime, time
from decimal import Decimal
from typing import Any

import httpx
from fastapi import Request
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.inspection import inspect

from app.core.config import settings
from app.core.ratelimit import client_ip
from app.models import AuditLog

log = logging.getLogger("app.services")
HIDDEN = {"password_hash", "google_sub"}


def jsonable(v: Any) -> Any:
    if isinstance(v, uuid.UUID):
        return str(v)
    if isinstance(v, datetime):
        return v.isoformat()
    if isinstance(v, (date, time)):
        return v.isoformat()
    if isinstance(v, Decimal):
        return float(v)
    if isinstance(v, dict):
        return {k: jsonable(x) for k, x in v.items()}
    if isinstance(v, (list, tuple)):
        return [jsonable(x) for x in v]
    return v


def serialize(obj: Any, exclude: set[str] | None = None) -> dict:
    ex = HIDDEN | (exclude or set())
    return {c.key: jsonable(getattr(obj, c.key)) for c in inspect(obj).mapper.column_attrs if c.key not in ex}


def slugify(s: str) -> str:
    s = re.sub(r"[^a-zA-Z0-9]+", "-", s.strip().lower()).strip("-")
    return s or uuid.uuid4().hex[:8]


def normalize_phone(p: str | None) -> str | None:
    if not p:
        return None
    digits = re.sub(r"[^\d+]", "", p)
    if digits.startswith("+"):
        return digits
    digits = digits.lstrip("0")
    if len(digits) == 10:
        return "+91" + digits
    if len(digits) == 12 and digits.startswith("91"):
        return "+" + digits
    return "+" + digits if digits else None


async def audit(
    db: AsyncSession,
    request: Request | None,
    user_id: uuid.UUID | None,
    action: str,
    resource: str,
    resource_id: Any = None,
    diff: dict | None = None,
) -> None:
    db.add(
        AuditLog(
            user_id=user_id,
            action=action,
            resource=resource,
            resource_id=str(resource_id) if resource_id else None,
            diff=jsonable(diff) if diff else None,
            ip=client_ip(request) if request else None,
            ua=(request.headers.get("user-agent", "")[:300] if request else None),
        )
    )


_bg: set[asyncio.Task] = set()


def fire_and_forget(coro) -> None:
    t = asyncio.ensure_future(coro)
    _bg.add(t)
    t.add_done_callback(_bg.discard)


async def _revalidate(tags: list[str], paths: list[str]) -> None:
    base = (settings.revalidate_url or settings.frontend_url).rstrip("/")
    if not base:
        return
    try:
        async with httpx.AsyncClient(timeout=5) as c:
            await c.post(
                f"{base}/api/revalidate",
                json={"secret": settings.revalidate_secret, "tags": tags, "paths": paths},
                headers={"x-revalidate-secret": settings.revalidate_secret},
            )
    except Exception as e:  # noqa: BLE001
        log.info("revalidate ping skipped: %s", e.__class__.__name__)


def revalidate(tags: list[str] | None = None, paths: list[str] | None = None) -> None:
    """Fire-and-forget ping to Next.js on-demand ISR. No tags and no paths = refresh everything public."""
    fire_and_forget(_revalidate(tags or [], paths or []))  # both empty -> the web app refreshes every public tag
