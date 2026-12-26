"""`python -m app.cli reset-db` and the 0002 migration, exercised end-to-end in subprocesses against SCRATCH databases
(never the dev DB, never the pytest DB)."""
import json
import os
import subprocess
import sys
import uuid
from pathlib import Path

import asyncpg
import pytest
from sqlalchemy.engine import make_url

from app.core.config import settings

BACKEND = Path(__file__).resolve().parents[1]
_base = make_url(settings.database_url)
STRONG_SECRET = "x" * 48


def _env(db: str, **extra) -> dict:
    env = os.environ.copy()
    env.update({
        "DATABASE_URL": _base.set(database=db).render_as_string(hide_password=False),
        "REDIS_URL": settings.redis_url.rsplit("/", 1)[0] + "/14",
        "JOBS_ENABLED": "false",
        "APP_ENV": "development",
        "SEED_ADMIN_EMAIL": "root@scratch.test",
        "SEED_ADMIN_PASSWORD": "Scratch@12345",
    })
    env.update(extra)
    return env


def _cli(db: str, *args, **extra) -> subprocess.CompletedProcess:
    return subprocess.run([sys.executable, "-m", "app.cli", "reset-db", *args], cwd=BACKEND, env=_env(db, **extra), capture_output=True, text=True, timeout=240)


async def _admin_conn():
    return await asyncpg.connect(user=_base.username, password=_base.password, host=_base.host, port=_base.port, database="postgres")


@pytest.fixture
async def scratch():
    name = f"fmf_scratch_{uuid.uuid4().hex[:8]}"
    c = await _admin_conn()
    await c.execute(f'CREATE DATABASE "{name}"')
    await c.close()
    yield name
    c = await _admin_conn()
    await c.execute(f'DROP DATABASE IF EXISTS "{name}" WITH (FORCE)')
    await c.close()


async def _q(db: str, sql: str, *a):
    c = await asyncpg.connect(user=_base.username, password=_base.password, host=_base.host, port=_base.port, database=db)
    try:
        return await c.fetch(sql, *a)
    finally:
        await c.close()


async def _x(db: str, sql: str):
    c = await asyncpg.connect(user=_base.username, password=_base.password, host=_base.host, port=_base.port, database=db)
    try:
        await c.execute(sql)
    finally:
        await c.close()


async def test_reset_requires_yes_and_touches_nothing(scratch):
    await _x(scratch, "CREATE TABLE precious (id int)")
    r = _cli(scratch)
    assert r.returncode != 0 and "--yes" in (r.stdout + r.stderr)
    assert [x["tablename"] for x in await _q(scratch, "SELECT tablename FROM pg_tables WHERE schemaname='public'")] == ["precious"]


async def test_reset_wipes_migrates_seeds_and_prints_logins(scratch):
    await _x(scratch, "CREATE TABLE leftovers (id int); INSERT INTO leftovers VALUES (1); CREATE TABLE users (junk int)")  # stale/foreign schema
    r = _cli(scratch, "--yes")
    assert r.returncode == 0, r.stdout + r.stderr
    out = r.stdout
    assert "root@scratch.test" in out and "Scratch@12345" in out and "sales@fitmindflows.com" in out and "Demo@12345" in out
    tables = {x["tablename"] for x in await _q(scratch, "SELECT tablename FROM pg_tables WHERE schemaname='public'")}
    assert "leftovers" not in tables and {"users", "referrals", "roles", "plans", "alembic_version"} <= tables
    assert (await _q(scratch, "SELECT version_num FROM alembic_version"))[0]["version_num"] == "0002"
    emails = {x["email"] for x in await _q(scratch, "SELECT email FROM users")}
    assert {"root@scratch.test", "sales@fitmindflows.com", "member@fitmindflows.com"} <= emails
    assert (await _q(scratch, "SELECT count(*) c FROM users WHERE referral_code IS NULL"))[0]["c"] == 0  # seeded users all have a referral code
    assert (await _q(scratch, "SELECT count(*) c FROM branches"))[0]["c"] >= 1 and (await _q(scratch, "SELECT count(*) c FROM plans"))[0]["c"] >= 1
    assert (await _q(scratch, "SELECT value FROM settings WHERE key='referral_reward_days'"))[0]["value"] == "7"
    # running it again on the now-populated database is clean and idempotent
    r2 = _cli(scratch, "--yes")
    assert r2.returncode == 0, r2.stdout + r2.stderr
    assert (await _q(scratch, "SELECT count(*) c FROM users"))[0]["c"] == len(emails)


async def test_no_demo_creates_only_the_admin(scratch):
    r = _cli(scratch, "--yes", "--no-demo")
    assert r.returncode == 0, r.stdout + r.stderr
    assert "sales@fitmindflows.com" not in r.stdout
    assert [x["email"] for x in await _q(scratch, "SELECT email FROM users")] == ["root@scratch.test"]


async def test_production_refused_unless_i_am_sure(scratch):
    prod = dict(APP_ENV="production", JWT_SECRET=STRONG_SECRET, CORS_ORIGINS="https://www.example.com")
    await _x(scratch, "CREATE TABLE precious (id int)")
    r = _cli(scratch, "--yes", **prod)
    assert r.returncode != 0 and "--i-am-sure" in (r.stdout + r.stderr)
    assert [x["tablename"] for x in await _q(scratch, "SELECT tablename FROM pg_tables WHERE schemaname='public'")] == ["precious"]
    ok = _cli(scratch, "--yes", "--i-am-sure", **prod)
    assert ok.returncode == 0, ok.stdout + ok.stderr
    assert "Scratch@12345" not in ok.stdout  # password never echoed in production
    assert [x["email"] for x in await _q(scratch, "SELECT email FROM users")] == ["root@scratch.test"]  # no demo accounts in production


async def test_migration_0002_backfills_existing_rows_and_downgrades(scratch):
    def alembic(*a):
        return subprocess.run([sys.executable, "-m", "alembic", *a], cwd=BACKEND, env=_env(scratch), capture_output=True, text=True, timeout=240)

    assert alembic("upgrade", "0001").returncode == 0
    role = {}
    for name, perms in (("admin", ["plans:manage"]), ("branch_manager", ["members:manage"]), ("sales", ["leads:manage", "referrals:read"]),
                        ("accountant", ["payments:manage"]), ("member", [])):
        rid = uuid.uuid4()
        role[name] = rid
        await _q(scratch, "INSERT INTO roles (id, name, label, permissions, is_system) VALUES ($1,$2,$2,$3::jsonb,true)", rid, name, json.dumps(perms))
    for i in range(25):
        await _q(scratch, "INSERT INTO users (id, email, full_name, role_id, is_active, is_verified) VALUES ($1,$2,'Old User',$3,true,true)",
                 uuid.uuid4(), f"old{i}@example.com", role["member"])
    await _q(scratch, "INSERT INTO settings (key, value, \"group\") VALUES ('referral_reward_days','30'::jsonb,'referral')")  # admin pre-set value must survive
    r = alembic("upgrade", "head")
    assert r.returncode == 0, r.stdout + r.stderr
    codes = [x["referral_code"] for x in await _q(scratch, "SELECT referral_code FROM users")]
    assert len(codes) == 25 and len(set(codes)) == 25 and all(c and len(c) == 8 for c in codes)
    perms = {x["name"]: json.loads(x["permissions"]) for x in await _q(scratch, "SELECT name, permissions::text AS permissions FROM roles")}
    assert "referrals:manage" in perms["admin"] and "referrals:read" in perms["branch_manager"]
    assert perms["sales"].count("referrals:read") == 1 and perms["accountant"] == ["payments:manage"]
    s = {x["key"]: x["value"] for x in await _q(scratch, "SELECT key, value::text AS value FROM settings")}
    assert s["referral_reward_days"] == "30" and s["referral_welcome_discount_percent"] == "10"
    assert (await _q(scratch, "SELECT pending_bonus_days FROM users LIMIT 1"))[0][0] == 0
    # unique constraints are real
    with pytest.raises(asyncpg.UniqueViolationError):
        await _q(scratch, "UPDATE users SET referral_code = $1", codes[0])
    d = alembic("downgrade", "0001")
    assert d.returncode == 0, d.stdout + d.stderr
    cols = {x["column_name"] for x in await _q(scratch, "SELECT column_name FROM information_schema.columns WHERE table_name='users'")}
    assert "referral_code" not in cols and "pending_bonus_days" not in cols
    assert not await _q(scratch, "SELECT 1 FROM pg_tables WHERE tablename='referrals'")
    assert alembic("upgrade", "head").returncode == 0  # and forward again
