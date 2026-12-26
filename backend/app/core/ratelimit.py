import logging

from fastapi import HTTPException, Request

from app.core.config import settings
from app.core.redis import get_redis

log = logging.getLogger("app.ratelimit")


def client_ip(request: Request) -> str:
    """Peer address as resolved by the ASGI server. X-Forwarded-For is deliberately NOT read here: it is
    client-controlled and would let anyone dodge per-IP limits. Behind a reverse proxy, start uvicorn with
    --proxy-headers and FORWARDED_ALLOW_IPS=<proxy ip(s)> so `request.client` is already the real client."""
    return request.client.host if request.client else "unknown"


async def hit(key: str, limit: int, window: int) -> None:
    """Fixed-window counter in Redis. Raises 429 when exceeded. Fails open if Redis is down."""
    if not settings.rate_limit_enabled:
        return
    try:
        r = get_redis()
        k = f"rl:{key}"
        n = await r.incr(k)
        if n == 1:
            await r.expire(k, window)
        if n > limit:
            ttl = await r.ttl(k)
            raise HTTPException(429, detail=f"Too many requests. Try again in {max(ttl, 1)}s.")
    except HTTPException:
        raise
    except Exception as e:  # noqa: BLE001
        log.warning("rate limit backend error: %s", e)


def limiter(scope: str, limit: int, window: int):
    async def dep(request: Request) -> None:
        await hit(f"{scope}:{client_ip(request)}", limit, window)

    return dep
