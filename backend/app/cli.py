"""CLI helpers: `python -m app.cli generate-sessions --days 14`, `python -m app.cli run-jobs` (cron-friendly),
`python -m app.cli reset-db --yes [--no-demo] [--i-am-sure]` (wipe + migrate + seed the configured database)."""
import argparse
import asyncio
import os
import subprocess
import sys

from app.db.session import SessionLocal
from app.services.schedule import generate_sessions


async def _gen(days: int) -> None:
    async with SessionLocal() as db:
        n = await generate_sessions(db, days=days)
        await db.commit()
    print(f"created {n} class sessions for the next {days} days")


async def _run_jobs(days: int | None) -> None:
    from app.core.redis import reset_redis
    from app.db.session import engine
    from app.services.jobs import run_jobs

    try:
        res = await run_jobs(days=days)
        print(f"sessions_created={res['sessions_created']} posts_published={res['posts_published']} subscriptions_expired={res['subscriptions_expired']}")
    finally:
        await reset_redis()
        await engine.dispose()


BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REDIS_PREFIXES = ("pub:", "rl:", "otp", "deny:", "lock:")


def _run(args: list[str]) -> None:
    res = subprocess.run([sys.executable, *args], cwd=BACKEND_DIR, env=os.environ.copy())
    if res.returncode != 0:
        raise SystemExit(f"command failed ({res.returncode}): {' '.join(args)}")


async def _drop_everything() -> list[str]:
    from sqlalchemy import text

    from app.db.session import engine

    async with engine.begin() as c:
        names = [r[0] for r in await c.execute(text("SELECT tablename FROM pg_tables WHERE schemaname = 'public'"))]
        for n in names:
            await c.execute(text(f'DROP TABLE IF EXISTS "{n}" CASCADE'))
    await engine.dispose()
    return names


async def _clear_redis() -> int:
    """Forget cached public GETs, rate-limit counters, OTPs, denied tokens and job locks (only those key families)."""
    from app.core.redis import get_redis, reset_redis

    n = 0
    try:
        r = get_redis()
        for prefix in REDIS_PREFIXES:
            keys = [k async for k in r.scan_iter(match=prefix + "*", count=500)]
            if keys:
                n += await r.delete(*keys)
    except Exception as e:  # noqa: BLE001
        print(f"  (redis not cleared: {e.__class__.__name__})")
    finally:
        await reset_redis()
    return n


def _reset_db(args) -> None:
    from sqlalchemy.engine import make_url

    from app.core.config import settings

    url = make_url(settings.database_url)
    target = f"{url.host}:{url.port}/{url.database}"
    if not args.yes:
        raise SystemExit(f"Refusing: this DELETES ALL DATA in {target}. Re-run with --yes to confirm.")
    if settings.is_prod and not args.i_am_sure:
        raise SystemExit(f"Refusing: APP_ENV=production and target is {target}. Add --i-am-sure if you really mean it.")
    print(f"Resetting database {target} (APP_ENV={settings.app_env}) ...")
    dropped = asyncio.run(_drop_everything())
    print(f"  dropped {len(dropped)} tables")
    print("  running migrations (alembic upgrade head) ...")
    _run(["-m", "alembic", "upgrade", "head"])
    print("  seeding ...")
    _run(["-m", "app.seed", *(["--no-demo"] if args.no_demo else [])])
    print(f"  cleared {asyncio.run(_clear_redis())} cache/limiter/otp keys in redis")
    print("\nDatabase reset complete. Seeded logins:")
    pw = "(hidden in production)" if settings.is_prod else settings.seed_admin_password
    print(f"  super_admin      {settings.seed_admin_email}  /  {pw}")
    if not settings.is_prod and not args.no_demo:
        for email, role in (("sales", "sales"), ("frontdesk", "front_desk"), ("editor", "content_editor"), ("trainer", "trainer"),
                            ("accountant", "accountant"), ("member", "member")):
            print(f"  {role:<16} {email}@fitmindflows.com  /  Demo@12345")
    print("Uploaded files on disk (UPLOAD_DIR) are not touched.")


def main() -> None:
    p = argparse.ArgumentParser(prog="app.cli")
    sub = p.add_subparsers(dest="cmd", required=True)
    g = sub.add_parser("generate-sessions", help="Generate class sessions from templates")
    g.add_argument("--days", type=int, default=14)
    j = sub.add_parser("run-jobs", help="Generate sessions (14d), publish scheduled posts, expire subscriptions; idempotent")
    j.add_argument("--days", type=int, default=None)
    rd = sub.add_parser("reset-db", help="DROP all tables in the configured database, re-run migrations and the seed")
    rd.add_argument("--yes", action="store_true", help="confirm that all data in DATABASE_URL will be deleted")
    rd.add_argument("--no-demo", action="store_true", help="do not create the demo staff/member logins")
    rd.add_argument("--i-am-sure", action="store_true", help="required in addition to --yes when APP_ENV=production")
    args = p.parse_args()
    if args.cmd == "reset-db":
        _reset_db(args)
    elif args.cmd == "generate-sessions":
        asyncio.run(_gen(args.days))
    elif args.cmd == "run-jobs":
        asyncio.run(_run_jobs(args.days))


if __name__ == "__main__":
    main()
