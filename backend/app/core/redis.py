import logging

import redis.asyncio as aioredis

from app.core.config import settings

log = logging.getLogger("app.redis")
_client: aioredis.Redis | None = None


def get_redis() -> aioredis.Redis:
    global _client
    if _client is None:
        _client = aioredis.from_url(settings.redis_url, decode_responses=True)
    return _client


async def reset_redis() -> None:
    """Drop the cached client (used by tests which run on multiple event loops)."""
    global _client
    if _client is not None:
        try:
            await _client.aclose()
        except Exception:  # noqa: BLE001
            pass
    _client = None
