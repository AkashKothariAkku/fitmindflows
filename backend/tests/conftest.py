import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import asyncpg  # noqa: E402
import httpx  # noqa: E402
import pytest_asyncio  # noqa: E402
from sqlalchemy.engine import make_url  # noqa: E402

from app.core.config import settings  # noqa: E402

# ---- point the app at an isolated test database + redis db 15 BEFORE importing the app ----
_url = make_url(settings.database_url)
TEST_DB = "fitmindflows_test"
settings.database_url = _url.set(database=TEST_DB).render_as_string(hide_password=False)
settings.redis_url = settings.redis_url.rsplit("/", 1)[0] + "/15"
settings.rate_limit_enabled = False
settings.jobs_enabled = False
settings.site_url = ""  # disables revalidate pings
settings.next_public_site_url = ""
settings.upload_dir = str(Path(__file__).resolve().parents[1] / "uploads_test")

from app.core.redis import get_redis, reset_redis  # noqa: E402
from app.db.base import Base  # noqa: E402
from app.db.session import engine  # noqa: E402
import app.models  # noqa: E402,F401
from app import seed  # noqa: E402
from app.main import app  # noqa: E402


async def _recreate_db() -> None:
    conn = await asyncpg.connect(
        user=_url.username, password=_url.password, host=_url.host, port=_url.port, database="postgres"
    )
    await conn.execute(f'DROP DATABASE IF EXISTS "{TEST_DB}" WITH (FORCE)')
    await conn.execute(f'CREATE DATABASE "{TEST_DB}"')
    await conn.close()


@pytest_asyncio.fixture(scope="session", autouse=True)
async def _setup():
    await _recreate_db()
    async with engine.begin() as c:
        await c.run_sync(Base.metadata.create_all)
    await get_redis().flushdb()
    await seed.main()
    yield
    await engine.dispose()
    await reset_redis()


@pytest_asyncio.fixture(scope="session")
async def client():
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test/api/v1") as c:
        yield c


ADMIN = (settings.seed_admin_email, settings.seed_admin_password)


async def login(client: httpx.AsyncClient, email: str, password: str) -> dict:
    r = await client.post("/auth/login", json={"email": email, "password": password})
    assert r.status_code == 200, r.text
    return r.json()


def bearer(tokens: dict) -> dict:
    return {"Authorization": f"Bearer {tokens['access_token']}"}


@pytest_asyncio.fixture(scope="session")
async def admin_h(client):
    return bearer(await login(client, *ADMIN))


@pytest_asyncio.fixture(scope="session")
async def sales_h(client):
    return bearer(await login(client, "sales@fitmindflows.com", "Demo@12345"))


@pytest_asyncio.fixture(scope="session")
async def editor_h(client):
    return bearer(await login(client, "editor@fitmindflows.com", "Demo@12345"))


@pytest_asyncio.fixture(scope="session")
async def member_h(client):
    return bearer(await login(client, "member@fitmindflows.com", "Demo@12345"))
