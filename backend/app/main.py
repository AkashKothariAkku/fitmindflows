import asyncio
import logging
import time
import uuid
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from sqlalchemy import text
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.api.v1.admin.router import router as admin_router
from app.api.v1.auth.router import router as auth_router
from app.api.v1.me.router import router as me_router
from app.api.v1.me.router import webhook_router
from app.api.v1.public.router import router as public_router
from app.core.cache import cache_get, cache_set, ttl_for
from app.core.config import settings
from app.core.logging import request_id_ctx, setup_logging
from app.core.ratelimit import client_ip
from app.core.redis import get_redis
from app.db.session import engine

setup_logging(debug=not settings.is_prod)
log = logging.getLogger("app.request")


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings.upload_path.mkdir(parents=True, exist_ok=True)
    if not settings.razorpay_key_id:
        logging.getLogger("app").warning("Razorpay keys blank: checkout runs in DEV MOCK mode")
    task = None
    if settings.jobs_enabled:
        from app.services.jobs import jobs_loop

        task = asyncio.create_task(jobs_loop(), name="fmf-jobs")
    yield
    if task:
        task.cancel()
        try:
            await task
        except asyncio.CancelledError:
            pass
    await engine.dispose()


app = FastAPI(title="FitMindFlows API", version="1.0.0", lifespan=lifespan, docs_url="/docs", openapi_url="/openapi.json")

@app.middleware("http")
async def request_context(request: Request, call_next):
    rid = request.headers.get("x-request-id") or uuid.uuid4().hex[:16]
    token = request_id_ctx.set(rid)
    start = time.perf_counter()
    path = request.url.path
    cache_key = None
    try:
        if request.method == "GET" and path.startswith("/api/v1/public/") and not path.startswith("/api/v1/public/referral/"):
            cache_key = f"{path}?{request.url.query}"
            hit = await cache_get(cache_key)
            if hit is not None:
                resp: Response = Response(hit, media_type="application/json", headers={"X-Cache": "HIT", "Cache-Control": f"public, max-age=0, s-maxage={ttl_for(path)}"})
                resp.headers["X-Request-ID"] = rid
                return resp
        try:
            resp = await call_next(request)
        except Exception:
            log.exception("unhandled error", extra={"method": request.method, "path": path})
            resp = JSONResponse({"detail": "Internal server error"}, status_code=500)
        if cache_key and resp.status_code == 200:
            body = b"".join([chunk async for chunk in resp.body_iterator])
            await cache_set(cache_key, body.decode(), ttl_for(path))
            headers = {k: v for k, v in resp.headers.items() if k.lower() not in ("content-length",)}
            headers["X-Cache"] = "MISS"
            headers["Cache-Control"] = f"public, max-age=0, s-maxage={ttl_for(path)}"
            resp = Response(body, status_code=200, headers=headers, media_type="application/json")
        resp.headers["X-Request-ID"] = rid
        ms = round((time.perf_counter() - start) * 1000, 1)
        log.info("request", extra={"method": request.method, "path": path, "status": resp.status_code, "duration_ms": ms, "ip": client_ip(request)})
        return resp
    finally:
        request_id_ctx.reset(token)


@app.middleware("http")
async def security_headers(request: Request, call_next):
    resp = await call_next(request)
    resp.headers.setdefault("X-Content-Type-Options", "nosniff")
    resp.headers.setdefault("Referrer-Policy", "no-referrer")
    return resp


app.add_middleware(
    CORSMiddleware, allow_origins=settings.cors_list, allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "Accept", "X-Request-ID"],
    expose_headers=["X-Request-ID", "X-Cache"],
)


@app.exception_handler(StarletteHTTPException)
async def http_exc(request: Request, exc: StarletteHTTPException):
    body = exc.detail if isinstance(exc.detail, dict) else {"detail": exc.detail}
    return JSONResponse(body, status_code=exc.status_code, headers=getattr(exc, "headers", None))


@app.exception_handler(RequestValidationError)
async def validation_exc(request: Request, exc: RequestValidationError):
    errors = [{"loc": [str(x) for x in e["loc"]], "msg": e["msg"], "type": e["type"]} for e in exc.errors()]
    first = errors[0] if errors else {"loc": [], "msg": "Invalid request"}
    field = ".".join(x for x in first["loc"] if x not in ("body", "query", "path"))
    return JSONResponse({"detail": f"{field}: {first['msg']}" if field else first["msg"], "errors": errors}, status_code=422)


@app.get("/health", tags=["health"])
@app.get("/api/v1/health", tags=["health"], include_in_schema=False)
async def health():
    status = {"status": "ok", "db": "ok", "redis": "ok"}
    try:
        async with engine.connect() as c:
            await c.execute(text("select 1"))
    except Exception as e:  # noqa: BLE001
        status.update(status="degraded", db=f"error: {e.__class__.__name__}")
    try:
        await get_redis().ping()
    except Exception as e:  # noqa: BLE001
        status.update(status="degraded", redis=f"error: {e.__class__.__name__}")
    return JSONResponse(status, status_code=200 if status["status"] == "ok" else 503)


API = "/api/v1"
app.include_router(public_router, prefix=API)
app.include_router(auth_router, prefix=API)
app.include_router(me_router, prefix=API)
app.include_router(webhook_router, prefix=API)
app.include_router(admin_router, prefix=API)

settings.upload_path.mkdir(parents=True, exist_ok=True)


class SafeUploads(StaticFiles):
    """Serve user uploads without ever letting the browser run them: nosniff everywhere, SVG gets a sandboxing CSP,
    Office documents are forced to download."""

    async def get_response(self, path: str, scope):
        resp = await super().get_response(path, scope)
        resp.headers["X-Content-Type-Options"] = "nosniff"
        low = path.lower()
        if low.endswith((".svg", ".html", ".htm", ".xml")):
            resp.headers["Content-Security-Policy"] = "default-src 'none'; style-src 'unsafe-inline'; sandbox"
        if low.endswith((".doc", ".docx", ".svg", ".html", ".htm", ".xml")):
            resp.headers["Content-Disposition"] = "attachment"
        return resp


app.mount("/uploads", SafeUploads(directory=str(settings.upload_path)), name="uploads")
