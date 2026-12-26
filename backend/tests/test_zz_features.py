"""Filters, trainer scoping, relation names, resume upload, scheduled jobs, email verification, Google login, hardening."""
import io
import uuid
import zipfile
from datetime import UTC, date, datetime, timedelta

import httpx
import pytest
from sqlalchemy import select

from app.core.config import Settings, settings
from app.core.redis import get_redis
from app.db.session import SessionLocal
from app.main import app
from app.models import BlogPost, Booking, ClassSession, Subscription, User
from tests.conftest import bearer, login


async def _clear_rl(pattern: str) -> None:
    r = get_redis()
    for k in [k async for k in r.scan_iter(match=pattern)]:
        await r.delete(k)


def _email() -> str:
    return f"t-{uuid.uuid4().hex[:8]}@example.com"


# ---------------------------------------------------------------- class-sessions filters + names
async def _branch(client, admin_h) -> dict:
    return (await client.get("/admin/branches", headers=admin_h)).json()["items"][0]


async def _mk_trainer(client, admin_h):
    email = _email()
    u = await client.post("/admin/users", headers=admin_h, json={"email": email, "full_name": "Scoped Coach", "password": "Passw0rd!x", "role": "trainer"})
    assert u.status_code == 201, u.text
    t = await client.post("/admin/trainers", headers=admin_h, json={"name": f"Coach {uuid.uuid4().hex[:5]}", "user_id": u.json()["id"]})
    assert t.status_code == 201, t.text
    h = bearer(await login(client, email, "Passw0rd!x"))
    return u.json(), t.json(), h


async def _mk_session(client, admin_h, branch_id, trainer_id, when: datetime, program_id=None, title="Scoped class"):
    body = {"branch_id": branch_id, "trainer_id": trainer_id, "title": title, "starts_at": when.isoformat(),
            "ends_at": (when + timedelta(hours=1)).isoformat(), "capacity": 10}
    if program_id:
        body["program_id"] = program_id
    r = await client.post("/admin/class-sessions", headers=admin_h, json=body)
    assert r.status_code == 201, r.text
    return r.json()


async def test_class_session_filters_and_names(client, admin_h):
    branch = await _branch(client, admin_h)
    _, tr, _ = await _mk_trainer(client, admin_h)
    prog = (await client.get("/admin/programs", headers=admin_h)).json()["items"][0]
    s1 = await _mk_session(client, admin_h, branch["id"], tr["id"], datetime(2033, 3, 10, 9, 0, tzinfo=UTC), prog["id"])
    s2 = await _mk_session(client, admin_h, branch["id"], tr["id"], datetime(2033, 3, 20, 9, 0, tzinfo=UTC))
    await client.patch(f"/admin/class-sessions/{s2['id']}", headers=admin_h, json={"status": "cancelled"})

    async def ids(**params):
        r = await client.get("/admin/class-sessions", headers=admin_h, params={"page_size": 200, **params})
        assert r.status_code == 200, r.text
        return {i["id"] for i in r.json()["items"]}, r.json()

    got, body = await ids(trainer_id=tr["id"])
    assert got == {s1["id"], s2["id"]}
    row = next(i for i in body["items"] if i["id"] == s1["id"])
    assert row["branch_name"] == branch["name"] and row["trainer_name"] == tr["name"] and row["program_title"] == prog["title"]
    assert next(i for i in body["items"] if i["id"] == s2["id"])["program_title"] is None
    assert (await ids(trainer_id=tr["id"], **{"from": "2033-03-15"}))[0] == {s2["id"]}
    assert (await ids(trainer_id=tr["id"], to="2033-03-10"))[0] == {s1["id"]}  # bare `to` date is inclusive of that whole day
    assert (await ids(trainer_id=tr["id"], **{"from": "2033-03-10T00:00:00Z", "to": "2033-03-11T00:00:00Z"}))[0] == {s1["id"]}
    assert (await ids(trainer_id=tr["id"], status="cancelled"))[0] == {s2["id"]}
    assert (await ids(trainer_id=tr["id"], status="scheduled", branch_id=branch["id"]))[0] == {s1["id"]}
    assert (await ids(trainer_id=tr["id"], branch_id=str(uuid.uuid4())))[0] == set()
    bad = await client.get("/admin/class-sessions", headers=admin_h, params={"from": "not-a-date"})
    assert bad.status_code == 422


async def test_generic_relation_names(client, admin_h):
    branch = await _branch(client, admin_h)
    tpl = (await client.get("/admin/class-templates", headers=admin_h, params={"page_size": 5})).json()["items"][0]
    assert tpl["branch_name"] and tpl["trainer_name"] and "branch_id" in tpl  # existing keys untouched
    post = (await client.get("/admin/blog-posts", headers=admin_h, params={"page_size": 5})).json()["items"][0]
    assert post["category_name"] and post["author_name"] is None or "author_name" in post
    plans = (await client.get("/admin/plans", headers=admin_h)).json()["items"]
    assert all("branch_name" in p for p in plans)
    one = (await client.get(f"/admin/branches/{branch['id']}", headers=admin_h)).json()
    assert "branch_name" not in one  # no FK -> no companion field
    prog = (await client.get("/admin/programs", headers=admin_h)).json()["items"][0]
    assert "program_title" not in prog


# ---------------------------------------------------------------- trainer scoping
async def test_trainer_scoping(client, admin_h):
    branch = await _branch(client, admin_h)
    ua, ta, ha = await _mk_trainer(client, admin_h)
    ub, tb, hb = await _mk_trainer(client, admin_h)
    when = datetime(2034, 5, 1, 9, 0, tzinfo=UTC)
    sa = await _mk_session(client, admin_h, branch["id"], ta["id"], when)
    sb = await _mk_session(client, admin_h, branch["id"], tb["id"], when + timedelta(days=1))
    tmpl = {"branch_id": branch["id"], "title": "T", "weekday": 2, "start_time": "07:00", "end_time": "08:00"}
    tpa = (await client.post("/admin/class-templates", headers=admin_h, json={**tmpl, "trainer_id": ta["id"]})).json()
    tpb = (await client.post("/admin/class-templates", headers=admin_h, json={**tmpl, "trainer_id": tb["id"]})).json()

    # clients: m1 booked with A, m2 given a diet plan by B, m3 unrelated
    async def member(name):
        r = await client.post("/admin/members", headers=admin_h, json={"full_name": name, "email": _email()})
        assert r.status_code == 201, r.text
        return r.json()["id"]

    m1, m2, m3 = await member("Client One"), await member("Client Two"), await member("Client Three")
    async with SessionLocal() as db:
        db.add(Booking(user_id=uuid.UUID(m1), session_id=uuid.UUID(sa["id"]), status="booked"))
        await db.commit()
    wa = await client.post("/admin/workout-plans", headers=ha, json={"title": "A workout", "assigned_to": m3})
    wb = await client.post("/admin/workout-plans", headers=hb, json={"title": "B workout"})
    da = await client.post("/admin/diet-plans", headers=ha, json={"title": "A diet"})
    db_ = await client.post("/admin/diet-plans", headers=hb, json={"title": "B diet", "assigned_to": m2})
    assert all(r.status_code == 201 for r in (wa, wb, da, db_)), (wa.text, db_.text)

    async def listing(h, path):
        r = await client.get(f"/admin/{path}", headers=h, params={"page_size": 200})
        assert r.status_code == 200, r.text
        return {i["id"] for i in r.json()["items"]}

    assert await listing(ha, "class-sessions") == {sa["id"]}
    assert await listing(hb, "class-sessions") == {sb["id"]}
    assert await listing(ha, "class-templates") == {tpa["id"]}
    assert await listing(hb, "class-templates") == {tpb["id"]}
    assert await listing(ha, "workout-plans") == {wa.json()["id"]}
    assert await listing(ha, "diet-plans") == {da.json()["id"]}
    assert await listing(hb, "diet-plans") == {db_.json()["id"]}
    assert await listing(ha, "members") == {m1, m3}
    assert await listing(hb, "members") == {m2}
    # a client that isn't theirs is not reachable by id either
    assert (await client.get(f"/admin/members/{m2}", headers=ha)).status_code == 404
    assert (await client.get(f"/admin/members/{m1}", headers=ha)).status_code == 200
    assert (await client.get(f"/admin/class-sessions/{sb['id']}", headers=ha)).status_code == 404
    assert (await client.get(f"/admin/workout-plans/{wb.json()['id']}", headers=ha)).status_code == 404
    # admin still sees everything
    assert {sa["id"], sb["id"]} <= await listing(admin_h, "class-sessions")

    # trainer role without a linked trainers row sees nothing
    email = _email()
    await client.post("/admin/users", headers=admin_h, json={"email": email, "full_name": "Unlinked", "password": "Passw0rd!x", "role": "trainer"})
    hu = bearer(await login(client, email, "Passw0rd!x"))
    assert await listing(hu, "class-sessions") == set() and await listing(hu, "members") == set()


# ---------------------------------------------------------------- sort / filter hardening
async def test_sort_and_filter_cannot_reference_non_columns(client, admin_h):
    for sort in ("password_hash", "-password_hash", "__class__", "role", "id;drop table users", "metadata", "(select 1)"):
        r = await client.get("/admin/users", headers=admin_h, params={"sort": sort})
        assert r.status_code == 200, (sort, r.text)
    r = await client.get("/admin/users", headers=admin_h, params={"password_hash": "x", "q": "%' or 1=1 --"})
    assert r.status_code == 200
    r = await client.get("/admin/users", headers=admin_h, params={"role_id": "not-a-uuid"})
    assert r.status_code == 422


async def test_hidden_columns_are_not_writable(client, admin_h):
    email = _email()
    u = (await client.post("/admin/users", headers=admin_h, json={"email": email, "full_name": "Mass Assign", "password": "Passw0rd!x", "password_hash": "evil", "google_sub": "x"})).json()
    await login(client, email, "Passw0rd!x")  # still the real hash
    r = await client.patch(f"/admin/users/{u['id']}", headers=admin_h, json={"google_sub": "abc", "password_hash": "evil"})
    assert r.status_code == 200
    async with SessionLocal() as db:
        row = await db.get(User, uuid.UUID(u["id"]))
        assert row.google_sub is None and row.password_hash != "evil"


# ---------------------------------------------------------------- resume upload
def _docx() -> bytes:
    b = io.BytesIO()
    with zipfile.ZipFile(b, "w") as z:
        z.writestr("[Content_Types].xml", "<x/>")
    return b.getvalue()


PDF = b"%PDF-1.4\n%fake\n"
DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"


async def test_resume_upload(client):
    r = await client.post("/public/uploads/resume", files={"file": ("../../My CV.pdf", PDF, "application/pdf")})
    assert r.status_code == 201, r.text
    url = r.json()["url"]
    assert "/uploads/resumes/" in url and url.endswith(".pdf") and ".." not in url
    saved = settings.upload_path / "resumes" / url.rsplit("/", 1)[-1]
    assert saved.read_bytes() == PDF
    assert (await client.post("/public/uploads/resume", files={"file": ("cv.docx", _docx(), DOCX_MIME)})).status_code == 201
    assert (await client.post("/public/uploads/resume", files={"file": ("cv.doc", b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1" + b"0" * 50, "application/msword")})).status_code == 201
    # wrong mime, wrong extension, mismatching magic bytes, empty, too big
    assert (await client.post("/public/uploads/resume", files={"file": ("cv.pdf", PDF, "text/html")})).status_code == 415
    assert (await client.post("/public/uploads/resume", files={"file": ("cv.exe", PDF, "application/pdf")})).status_code == 415
    assert (await client.post("/public/uploads/resume", files={"file": ("cv.html", b"<script>", "application/pdf")})).status_code == 415
    assert (await client.post("/public/uploads/resume", files={"file": ("cv.pdf", b"<html><script>alert(1)</script>", "application/pdf")})).status_code == 415
    assert (await client.post("/public/uploads/resume", files={"file": ("cv.pdf", b"", "application/pdf")})).status_code == 422
    big = await client.post("/public/uploads/resume", files={"file": ("cv.pdf", PDF + b"0" * (5 * 1024 * 1024), "application/pdf")})
    assert big.status_code == 413
    assert (await client.post("/public/uploads/resume")).status_code == 422

    # careers application carrying the resume
    lead = await client.post("/public/leads", json={"type": "career", "name": "Job Seeker", "email": _email(), "meta": {"resume_url": url, "role": "Trainer"}})
    assert lead.status_code == 201
    bad = await client.post("/public/leads", json={"type": "career", "name": "Job Seeker", "email": _email(), "meta": {"resume_url": "javascript:alert(1)"}})
    assert bad.status_code == 422


async def test_resume_upload_rate_limited(client):
    settings.rate_limit_enabled = True
    try:
        await _clear_rl("rl:resume-upload:*")
        codes = [(await client.post("/public/uploads/resume", files={"file": ("cv.pdf", PDF, "application/pdf")})).status_code for _ in range(7)]
    finally:
        settings.rate_limit_enabled = False
        await _clear_rl("rl:resume-upload:*")
    assert codes[:5] == [201] * 5 and codes[5:] == [429, 429]


# ---------------------------------------------------------------- upload serving safety
async def test_uploads_are_served_safely(client, admin_h):
    svg_ok = b'<svg xmlns="http://www.w3.org/2000/svg"><rect width="1" height="1"/></svg>'
    r = await client.post("/admin/media", headers=admin_h, files={"file": ("ok.svg", svg_ok, "image/svg+xml")})
    assert r.status_code == 201, r.text
    for evil in (b'<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
                 b'<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>',
                 b'<svg xmlns="http://www.w3.org/2000/svg"><a href="javascript:alert(1)"><rect/></a></svg>'):
        assert (await client.post("/admin/media", headers=admin_h, files={"file": ("bad.svg", evil, "image/svg+xml")})).status_code == 422
    assert (await client.post("/admin/media", headers=admin_h, files={"file": ("x.html", b"<script>", "text/html")})).status_code == 415
    # filename traversal is neutralised: the stored name is server generated and stays inside the upload dir
    t = await client.post("/admin/media", headers=admin_h, files={"file": ("../../../evil.png", b"\x89PNG\r\n", "image/png")})
    assert t.status_code == 201 and t.json()["url"].startswith("/uploads/") and ".." not in t.json()["url"]

    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as root:
        svg = await root.get(r.json()["url"])
        assert svg.status_code == 200
        assert "sandbox" in svg.headers["content-security-policy"] and svg.headers["x-content-type-options"] == "nosniff"
        assert svg.headers["content-disposition"] == "attachment"
        png = await root.get(t.json()["url"])
        assert png.headers["x-content-type-options"] == "nosniff"
        for p in ("/uploads/../app/main.py", "/uploads/%2e%2e/app/main.py", "/uploads/..%2f..%2fapp/main.py", "/uploads/....//app/main.py"):
            assert (await root.get(p)).status_code in (400, 404), p


# ---------------------------------------------------------------- scheduled jobs
async def test_run_jobs_publishes_expires_and_generates(client, admin_h):
    from app.services.jobs import run_jobs

    slug = f"sched-{uuid.uuid4().hex[:6]}"
    past = datetime.now(UTC) - timedelta(minutes=5)
    future = datetime.now(UTC) + timedelta(days=3)
    r = await client.post("/admin/blog-posts", headers=admin_h, json={"title": "Sched due", "slug": slug, "status": "scheduled", "published_at": past.isoformat(), "content_html": "<p>x</p>"})
    r2 = await client.post("/admin/blog-posts", headers=admin_h, json={"title": "Sched later", "slug": slug + "-f", "status": "scheduled", "published_at": future.isoformat(), "content_html": "<p>x</p>"})
    assert r.status_code == 201 and r2.status_code == 201, (r.text, r2.text)

    plan = (await client.get("/admin/plans", headers=admin_h)).json()["items"][0]
    member = (await client.post("/admin/members", headers=admin_h, json={"full_name": "Lapsed Member", "email": _email()})).json()
    today = date.today()
    async with SessionLocal() as db:
        old = Subscription(user_id=uuid.UUID(member["id"]), plan_id=uuid.UUID(plan["id"]), status="active", start_date=today - timedelta(days=40), end_date=today - timedelta(days=1))
        cur = Subscription(user_id=uuid.UUID(member["id"]), plan_id=uuid.UUID(plan["id"]), status="active", start_date=today, end_date=today + timedelta(days=5))
        pend = Subscription(user_id=uuid.UUID(member["id"]), plan_id=uuid.UUID(plan["id"]), status="pending", start_date=today - timedelta(days=40), end_date=today - timedelta(days=1))
        db.add_all([old, cur, pend])
        await db.commit()
        ids = (old.id, cur.id, pend.id)

    res = await run_jobs()
    assert res["posts_published"] >= 1 and res["subscriptions_expired"] >= 1
    async with SessionLocal() as db:
        st = {i: (await db.get(Subscription, i)).status for i in ids}
        assert st == {ids[0]: "expired", ids[1]: "active", ids[2]: "pending"}
        posts = {p.slug: p.status for p in (await db.execute(select(BlogPost).where(BlogPost.slug.in_([slug, slug + "-f"])))).scalars()}
        assert posts == {slug: "published", slug + "-f": "scheduled"}
    again = await run_jobs()
    assert again["posts_published"] == 0 and again["subscriptions_expired"] == 0 and again["sessions_created"] == 0  # idempotent


async def test_job_session_generation_is_idempotent(client, admin_h):
    from app.services.jobs import run_jobs

    async with SessionLocal() as db:
        await db.execute(ClassSession.__table__.delete().where(ClassSession.template_id.is_not(None), ClassSession.starts_at >= datetime.now(UTC)))
        await db.commit()
    first = await run_jobs()
    assert first["sessions_created"] > 0
    assert (await run_jobs())["sessions_created"] == 0
    async with SessionLocal() as db:
        latest = (await db.execute(select(ClassSession.starts_at).order_by(ClassSession.starts_at.desc()).limit(1))).scalar_one()
    assert datetime.now(UTC) < latest  # sessions exist ahead of now


async def test_jobs_lock_prevents_duplicate_runs(client):
    from app.services import jobs

    r = get_redis()
    await r.delete(jobs.LOCK_KEY, "lock:test")
    t1 = await jobs.acquire_lock("lock:test", 30)
    assert t1 and await jobs.acquire_lock("lock:test", 30) is None
    await jobs.release_lock("lock:test", "someone-else")
    assert await jobs.acquire_lock("lock:test", 30) is None  # only the owner can release
    await jobs.release_lock("lock:test", t1)
    assert await jobs.acquire_lock("lock:test", 30)
    await r.delete("lock:test")

    # two concurrent workers ticking: exactly one runs
    await r.delete(jobs.LOCK_KEY)
    import asyncio

    results = await asyncio.gather(jobs.tick(), jobs.tick())
    assert sum(x is not None for x in results) == 1
    await r.delete(jobs.LOCK_KEY)


def test_cli_run_jobs_registered():
    import subprocess
    import sys

    out = subprocess.run([sys.executable, "-m", "app.cli", "run-jobs", "--help"], capture_output=True, text=True, cwd=str(settings.upload_path.parent))
    assert out.returncode == 0 and "run-jobs" in out.stdout


# ---------------------------------------------------------------- email verification
async def test_email_verification_flow(client):
    email = _email()
    r = await client.post("/auth/signup", json={"full_name": "Verify Me", "email": email, "password": "Passw0rd!x"})
    assert r.status_code == 201
    body = r.json()
    assert body["user"]["is_verified"] is False  # login is not blocked by an unverified email
    assert (await client.post("/auth/login", json={"email": email, "password": "Passw0rd!x"})).status_code == 200
    token = body["dev_verify_token"]
    assert (await client.post("/auth/verify-email", json={"token": "junk"})).status_code == 400
    assert (await client.post("/auth/verify-email", json={"token": body["access_token"]})).status_code == 400  # wrong token type
    ok = await client.post("/auth/verify-email", json={"token": token})
    assert ok.status_code == 200 and ok.json()["already_verified"] is False
    assert (await client.get("/auth/me", headers=bearer(body))).json()["is_verified"] is True
    # verifying again is harmless
    assert (await client.post("/auth/verify-email", json={"token": token})).json()["already_verified"] is True


async def test_resend_verification_and_token_single_use(client):
    email = _email()
    body = (await client.post("/auth/signup", json={"full_name": "Resend Me", "email": email, "password": "Passw0rd!x"})).json()
    assert (await client.post("/auth/resend-verification")).status_code == 401
    r = await client.post("/auth/resend-verification", headers=bearer(body))
    assert r.status_code == 200 and r.json()["already_verified"] is False
    t2 = r.json()["dev_verify_token"]
    assert (await client.post("/auth/verify-email", json={"token": t2})).status_code == 200
    again = await client.post("/auth/resend-verification", headers=bearer(body))
    assert again.json()["already_verified"] is True and "dev_verify_token" not in again.json()

    # a token minted for an old email address stops working after the email changes
    e2 = _email()
    b2 = (await client.post("/auth/signup", json={"full_name": "Changer", "email": e2, "password": "Passw0rd!x"})).json()
    async with SessionLocal() as db:
        u = await db.get(User, uuid.UUID(b2["user"]["id"]))
        u.email = _email()
        await db.commit()
    assert (await client.post("/auth/verify-email", json={"token": b2["dev_verify_token"]})).status_code == 400


async def test_reset_token_is_single_use_even_when_raced(client):
    import asyncio

    email = _email()
    await client.post("/auth/signup", json={"full_name": "Race", "email": email, "password": "OldPassw0rd!"})
    tok = (await client.post("/auth/forgot-password", json={"email": email})).json()["dev_reset_token"]
    rs = await asyncio.gather(*[client.post("/auth/reset-password", json={"token": tok, "new_password": f"NewPassw0rd!{i}"}) for i in range(4)])
    assert sorted(r.status_code for r in rs) == [200, 400, 400, 400]


# ---------------------------------------------------------------- rate limits
async def test_forgot_password_and_otp_rate_limits(client):
    r = get_redis()
    settings.rate_limit_enabled = True
    try:
        email = _email()
        codes = [(await client.post("/auth/forgot-password", json={"email": email})).status_code for _ in range(5)]
        assert codes == [200, 200, 200, 429, 429]  # per-address cap (3/15min) trips before the per-IP one
        phone = f"9{uuid.uuid4().int % 10**9:09d}"
        codes = [(await client.post("/auth/otp/request", json={"phone": phone})).status_code for _ in range(7)]
        assert codes[:5] == [200] * 5 and codes[5:] == [429, 429]
        bad = [(await client.post("/auth/otp/verify", json={"phone": phone, "otp": "000000"})).status_code for _ in range(7)]
        assert 429 in bad
    finally:
        settings.rate_limit_enabled = False
        await _clear_rl("rl:*")


async def test_client_ip_ignores_spoofed_forwarded_for(client):
    from starlette.requests import Request

    from app.core.ratelimit import client_ip

    scope = {"type": "http", "headers": [(b"x-forwarded-for", b"6.6.6.6")], "client": ("10.1.2.3", 1234)}
    assert client_ip(Request(scope)) == "10.1.2.3"


# ---------------------------------------------------------------- google login
GOOGLE_CLAIMS = {"aud": "cid.apps.googleusercontent.com", "iss": "accounts.google.com", "email": "g.user@example.com", "email_verified": True, "sub": "1234567890", "name": "G User", "picture": "http://x/p.png"}


@pytest.fixture
def google_cfg():
    old = settings.google_client_id
    settings.google_client_id = "cid.apps.googleusercontent.com"
    yield
    settings.google_client_id = old


async def test_google_login_with_mocked_verifier(client, monkeypatch, google_cfg):
    import app.services.google as g

    seen = {}

    def fake_verify(token, request, audience=None):
        seen["audience"] = audience
        if token != "good":
            raise ValueError("Token used too late")
        return {**GOOGLE_CLAIMS, "email": f"g-{uuid.uuid4().hex[:6]}@example.com"} if False else GOOGLE_CLAIMS

    monkeypatch.setattr(g.id_token, "verify_oauth2_token", fake_verify)
    r = await client.post("/auth/google", json={"id_token": "good"})
    assert r.status_code == 200, r.text
    assert seen["audience"] == "cid.apps.googleusercontent.com"
    assert r.json()["user"]["email"] == "g.user@example.com" and r.json()["user"]["is_verified"] is True
    assert (await client.post("/auth/google", json={"id_token": "expired"})).status_code == 401
    # second login re-uses the account
    again = await client.post("/auth/google", json={"id_token": "good"})
    assert again.json()["user"]["id"] == r.json()["user"]["id"]

    # same email but a different Google subject is refused
    monkeypatch.setattr(g.id_token, "verify_oauth2_token", lambda t, rq, audience=None: {**GOOGLE_CLAIMS, "sub": "someone-else"})
    assert (await client.post("/auth/google", json={"id_token": "good"})).status_code == 401


async def test_google_verifier_rejects_bad_claims(monkeypatch, google_cfg):
    import app.services.google as g

    monkeypatch.setattr(g.id_token, "verify_oauth2_token", lambda t, rq, audience=None: {**GOOGLE_CLAIMS, "aud": "other-client"})
    with pytest.raises(g.GoogleTokenError):
        await g.verify_google_token("t")
    monkeypatch.setattr(g.id_token, "verify_oauth2_token", lambda t, rq, audience=None: {**GOOGLE_CLAIMS, "email_verified": False})
    with pytest.raises(g.GoogleTokenError):
        await g.verify_google_token("t")
    monkeypatch.setattr(g.id_token, "verify_oauth2_token", lambda t, rq, audience=None: GOOGLE_CLAIMS)
    assert (await g.verify_google_token("t"))["sub"] == "1234567890"


async def test_google_login_unconfigured_and_real_verifier_rejects_garbage(client, monkeypatch):
    assert settings.google_client_id == ""
    assert (await client.post("/auth/google", json={"id_token": "x"})).status_code == 501
    settings.google_client_id = "cid.apps.googleusercontent.com"
    try:
        # no mocking: a malformed JWT is rejected by google-auth before any network call
        assert (await client.post("/auth/google", json={"id_token": "not.a.jwt"})).status_code == 401
    finally:
        settings.google_client_id = ""


# ---------------------------------------------------------------- production config guards
def test_production_rejects_default_jwt_secret_and_wildcard_cors():
    with pytest.raises(ValueError):
        Settings(_env_file=None, app_env="production", jwt_secret="change-me-to-a-long-random-string")
    with pytest.raises(ValueError):
        Settings(_env_file=None, app_env="production", jwt_secret="short")
    with pytest.raises(ValueError):
        Settings(_env_file=None, app_env="production", jwt_secret="x" * 40, cors_origins="*")
    ok = Settings(_env_file=None, app_env="production", jwt_secret="x" * 40, cors_origins="https://a.com")
    assert ok.is_prod
    assert Settings(_env_file=None, app_env="development", jwt_secret="change-me").app_env == "development"


async def test_cors_only_allows_configured_origins(client):
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as root:
        ok = await root.options("/api/v1/auth/login", headers={"Origin": settings.cors_list[0], "Access-Control-Request-Method": "POST"})
        assert ok.headers.get("access-control-allow-origin") == settings.cors_list[0]
        bad = await root.options("/api/v1/auth/login", headers={"Origin": "https://evil.example", "Access-Control-Request-Method": "POST"})
        assert "access-control-allow-origin" not in bad.headers
        assert (await root.get("/health")).headers["x-content-type-options"] == "nosniff"
