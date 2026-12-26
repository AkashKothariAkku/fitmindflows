"""Scheduled maintenance jobs.

- generate class sessions for the next N days from active templates (idempotent, unique(template_id, starts_at))
- publish blog posts whose `published_at` has arrived
- mark subscriptions past `end_date` as expired (and thaw frozen ones whose freeze ended)

Run either by the in-process loop started from the FastAPI lifespan (guarded by a Redis lock so N workers do not
duplicate work) or externally: `python -m app.cli run-jobs`.
"""
import asyncio
import logging
import uuid
from datetime import UTC, date, datetime

from sqlalchemy import select, update

from app.core.cache import cache_invalidate
from app.core.config import settings
from app.core.redis import get_redis
from app.db.session import SessionLocal
from app.models import BlogPost, Subscription
from app.services.common import revalidate
from app.services.schedule import IST, generate_sessions

log = logging.getLogger("app.jobs")
LOCK_KEY = "lock:jobs:tick"


async def publish_scheduled_posts(db) -> int:
    now = datetime.now(UTC)
    ids = (
        await db.execute(
            select(BlogPost.id).where(BlogPost.status == "scheduled", BlogPost.published_at <= now, BlogPost.deleted_at.is_(None))
        )
    ).scalars().all()
    if ids:
        await db.execute(update(BlogPost).where(BlogPost.id.in_(ids)).values(status="published"))
    return len(ids)


async def expire_subscriptions(db, today: date | None = None) -> int:
    today = today or datetime.now(IST).date()
    # a freeze that has run its course goes back to active first, then falls through to the expiry rule
    await db.execute(
        update(Subscription).where(Subscription.status == "frozen", Subscription.frozen_until < today).values(status="active")
    )
    res = await db.execute(
        update(Subscription).where(Subscription.status == "active", Subscription.end_date < today).values(status="expired")
    )
    return res.rowcount or 0


async def run_jobs(*, generate: bool = True, days: int | None = None) -> dict:
    """Run every job once in its own transaction. Safe to call concurrently / repeatedly (all steps are idempotent)."""
    out = {"sessions_created": 0, "posts_published": 0, "subscriptions_expired": 0}
    async with SessionLocal() as db:
        if generate:
            out["sessions_created"] = await generate_sessions(db, days or settings.jobs_session_days)
        out["posts_published"] = await publish_scheduled_posts(db)
        out["subscriptions_expired"] = await expire_subscriptions(db)
        await db.commit()
    if out["sessions_created"] or out["posts_published"]:
        await cache_invalidate()
        revalidate(["classes"] if not out["posts_published"] else ["classes", "blog"])
    log.info("jobs finished %s", out)
    return out


async def acquire_lock(key: str, ttl: int) -> str | None:
    """SET NX EX. Returns an owner token, or None if someone else holds it. Fails open (returns a token) when Redis is down."""
    token = uuid.uuid4().hex
    try:
        ok = await get_redis().set(key, token, nx=True, ex=max(ttl, 1))
    except Exception as e:  # noqa: BLE001
        log.warning("jobs lock unavailable (%s); running without lock", e.__class__.__name__)
        return token
    return token if ok else None


_RELEASE = "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end"


async def release_lock(key: str, token: str) -> None:
    try:
        await get_redis().eval(_RELEASE, 1, key, token)
    except Exception:  # noqa: BLE001
        pass


async def tick() -> dict | None:
    """One scheduler tick. The tick lock is deliberately NOT released: it lives for slightly less than the interval,
    so exactly one worker per interval runs the jobs. Session generation additionally runs once per IST day."""
    ttl = max(settings.jobs_interval_seconds - 5, 5)
    if not await acquire_lock(LOCK_KEY, ttl):
        return None
    day_key = f"jobs:sessions:{datetime.now(IST).date().isoformat()}"
    generate = True
    try:
        generate = bool(await get_redis().set(day_key, "1", nx=True, ex=86400 + 3600))
    except Exception:  # noqa: BLE001
        pass
    try:
        return await run_jobs(generate=generate)
    except Exception:
        if generate:
            try:
                await get_redis().delete(day_key)  # retry generation on the next tick
            except Exception:  # noqa: BLE001
                pass
        raise


async def jobs_loop() -> None:
    await asyncio.sleep(5)  # let the app finish booting
    while True:
        try:
            await tick()
        except asyncio.CancelledError:
            raise
        except Exception:  # noqa: BLE001
            log.exception("scheduled jobs failed")
        await asyncio.sleep(max(settings.jobs_interval_seconds, 10))
