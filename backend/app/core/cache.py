import logging

from app.core.config import settings
from app.core.redis import get_redis

log = logging.getLogger("app.cache")
PREFIX = "pub:"


async def cache_get(key: str) -> str | None:
    if not settings.cache_enabled:
        return None
    try:
        return await get_redis().get(PREFIX + key)
    except Exception as e:  # noqa: BLE001
        log.warning("cache get failed: %s", e)
        return None


async def cache_set(key: str, value: str, ttl: int = 120) -> None:
    if not settings.cache_enabled:
        return
    try:
        await get_redis().setex(PREFIX + key, ttl, value)
    except Exception as e:  # noqa: BLE001
        log.warning("cache set failed: %s", e)


async def cache_invalidate() -> None:
    """Drop every cached public GET. Called after any admin write."""
    try:
        r = get_redis()
        keys = [k async for k in r.scan_iter(match=PREFIX + "*", count=500)]
        if keys:
            await r.delete(*keys)
    except Exception as e:  # noqa: BLE001
        log.warning("cache invalidate failed: %s", e)


def ttl_for(path: str) -> int:
    if path.endswith("/settings") or "/pages/" in path or path.endswith("/offers/active"):
        return 300
    if "/classes/schedule" in path or "/search" in path:
        return 60
    return 120
