"""Referral programme: codes, signup attach, public lookup, first-payment reward (once, idempotent, race-safe), discount, admin."""
import asyncio
import json
import uuid
from datetime import date, timedelta

import pytest
from sqlalchemy import func, select

from app.core.config import settings
from app.core.redis import get_redis
from app.core.security import hmac_sha256
from app.db.session import SessionLocal
from app.models import Coupon, Notification, Referral, Subscription, User
from app.services import referrals as svc
from tests.conftest import bearer, login


def _email() -> str:
    return f"ref-{uuid.uuid4().hex[:8]}@example.com"


async def _signup(client, name="Riya Sharma", code=None, email=None):
    email = email or _email()
    body = {"full_name": name, "email": email, "password": "Passw0rd!x"}
    if code is not None:
        body["referral_code"] = code
    r = await client.post("/auth/signup", json=body)
    assert r.status_code == 201, r.text
    return r.json()["user"], bearer(r.json()), email


async def _plan(client, i=1):
    return (await client.get("/public/plans", params={"type": "gym"})).json()["items"][i]


async def _pay(client, h, plan, order_only=False):
    o = (await client.post("/me/checkout", headers=h, json={"plan_id": plan["id"]})).json()
    if order_only:
        return o
    v = await client.post("/me/checkout/verify", headers=h, json={"razorpay_order_id": o["order_id"]})
    assert v.status_code == 200, v.text
    return o, v.json()


async def _active_sub_end(client, h):
    subs = (await client.get("/me/subscriptions", headers=h)).json()["items"]
    act = [s for s in subs if s["status"] == "active"]
    return date.fromisoformat(max(s["end_date"] for s in act)) if act else None


async def _ref_row(referee_id):
    async with SessionLocal() as db:
        return (await db.execute(select(Referral).where(Referral.referee_id == uuid.UUID(referee_id)))).scalars().first()


async def _member_with_plan(client):
    u, h, email = await _signup(client, "Kabir Referrer")
    await _pay(client, h, await _plan(client))
    return u, h


# ------------------------------------------------------------------ codes / signup
async def test_code_generated_at_signup_and_link(client, monkeypatch):
    monkeypatch.setattr(settings, "next_public_site_url", "https://www.example-gym.test")
    u, h, _ = await _signup(client)
    assert u["referral_code"] and len(u["referral_code"]) == 8 and u["referral_code"] == u["referral_code"].upper()
    r = (await client.get("/me/referral", headers=h)).json()
    assert r["code"] == u["referral_code"]
    assert r["link"] == f"https://www.example-gym.test/signup?ref={r['code']}"
    assert (r["referred_count"], r["rewarded_count"], r["reward_days_earned"], r["referrals"]) == (0, 0, 0, [])
    assert r["reward_days_per_referral"] == 7
    assert (await client.get("/me/referral")).status_code == 401


async def test_lazy_code_for_user_without_one(client):
    _, h, email = await _signup(client)
    async with SessionLocal() as db:
        u = (await db.execute(select(User).where(User.email == email))).scalars().one()
        u.referral_code = None
        await db.commit()
    code = (await client.get("/me/referral", headers=h)).json()["code"]
    assert len(code) == 8
    assert (await client.get("/me/referral", headers=h)).json()["code"] == code  # stable afterwards


async def test_signup_with_code_attaches_referral(client):
    ru, rh, _ = await _signup(client, "Anita Kapoor")
    code = ru["referral_code"]
    eu, eh, _ = await _signup(client, "Vikram Singh Rathore", code=code.lower())  # case-insensitive
    row = await _ref_row(eu["id"])
    assert row and row.status == "pending" and str(row.referrer_id) == ru["id"] and row.code_used == code and row.reward_days == 7
    mine = (await client.get("/me/referral", headers=rh)).json()
    assert mine["referred_count"] == 1 and mine["rewarded_count"] == 0
    assert mine["referrals"][0]["name"] == "Vikram R." and mine["referrals"][0]["status"] == "pending"
    assert set(mine["referrals"][0]) == {"name", "joined_at", "status"}  # no email / ids leaked


async def test_invalid_code_is_ignored_silently(client):
    for bad in ("ZZZZZZZZ", "short", "not a code!!", "", "12345678"):
        u, _, _ = await _signup(client, code=bad)
        assert await _ref_row(u["id"]) is None
    u, _, _ = await _signup(client, code="ABCDEFGH")
    assert await _ref_row(u["id"]) is None


async def test_self_referral_impossible(client):
    u, h, email = await _signup(client, "Self Refer")
    # re-signing up with the same email + own code is just a duplicate account
    r = await client.post("/auth/signup", json={"full_name": "Self Refer", "email": email, "password": "Passw0rd!x", "referral_code": u["referral_code"]})
    assert r.status_code == 409
    # and the service itself refuses to link a user to their own code
    async with SessionLocal() as db:
        me = (await db.execute(select(User).where(User.email == email))).scalars().one()
        assert await svc.attach_referral(db, me, me.referral_code) is None
        await db.rollback()
    assert await _ref_row(u["id"]) is None


async def test_public_lookup_shape_and_privacy(client):
    ru, _, _ = await _signup(client, "Meera Nair Iyer")
    r = await client.get(f"/public/referral/{ru['referral_code']}")
    assert r.status_code == 200
    assert r.headers["cache-control"] == "no-store"
    assert r.json() == {"valid": True, "referrer_first_name": "Meera", "referee_discount_percent": 10}
    lower = await client.get(f"/public/referral/{ru['referral_code'].lower()}")
    assert lower.json()["valid"] is True
    for bad in ("ZZZZZZZZ", "x", "a" * 60):
        b = await client.get(f"/public/referral/{bad}")
        assert b.status_code == 200 and b.json() == {"valid": False, "referrer_first_name": None, "referee_discount_percent": 0}
    assert "Nair" not in r.text and "@" not in r.text


async def test_public_lookup_is_rate_limited(client, monkeypatch):
    r = get_redis()
    for k in [k async for k in r.scan_iter(match="rl:referral-lookup:*")]:
        await r.delete(k)
    monkeypatch.setattr(settings, "rate_limit_enabled", True)
    try:
        codes = [(await client.get("/public/referral/ABCDEFGH")).status_code for _ in range(32)]
    finally:
        for k in [k async for k in r.scan_iter(match="rl:referral-lookup:*")]:
            await r.delete(k)
    assert codes[:30] == [200] * 30 and codes[30:] == [429, 429]


# ------------------------------------------------------------------ discount + reward
async def test_referee_discount_and_reward_on_first_payment_only(client):
    ru, rh = await _member_with_plan(client)
    before = await _active_sub_end(client, rh)
    plan = await _plan(client)
    eu, eh, _ = await _signup(client, "Neha Verma", code=ru["referral_code"])

    o = await _pay(client, eh, plan, order_only=True)
    assert o["referral_discount_percent"] == 10
    assert o["referral_discount"] == pytest.approx(plan["price"] * 0.10, abs=0.01)
    assert o["total"] == pytest.approx(plan["price"] * 0.90, abs=0.01)
    assert o["subtotal"] == plan["price"] and o["discount"] == 0
    assert (await client.get("/me/referral", headers=rh)).json()["rewarded_count"] == 0  # checkout alone rewards nothing
    assert await _active_sub_end(client, rh) == before

    v1 = await client.post("/me/checkout/verify", headers=eh, json={"razorpay_order_id": o["order_id"]})
    assert v1.status_code == 200
    v2 = await client.post("/me/checkout/verify", headers=eh, json={"razorpay_order_id": o["order_id"]})  # replay
    assert v2.status_code == 200 and v2.json()["invoice_no"] == v1.json()["invoice_no"]
    assert await _active_sub_end(client, rh) == before + timedelta(days=7)

    mine = (await client.get("/me/referral", headers=rh)).json()
    assert (mine["referred_count"], mine["rewarded_count"], mine["reward_days_earned"]) == (1, 1, 7)
    assert mine["referrals"][0]["status"] == "rewarded"
    notes = (await client.get("/me/notifications", headers=rh)).json()["items"]
    assert sum(1 for n in notes if n["kind"] == "referral") == 1

    # the referee's SECOND payment: no discount, no further reward
    o2 = await _pay(client, eh, plan, order_only=True)
    assert o2["referral_discount"] == 0 and o2["total"] == plan["price"]
    await client.post("/me/checkout/verify", headers=eh, json={"razorpay_order_id": o2["order_id"]})
    assert await _active_sub_end(client, rh) == before + timedelta(days=7)
    assert (await client.get("/me/referral", headers=rh)).json()["reward_days_earned"] == 7
    inv = (await client.get(f"/me/invoices/{v1.json()['payment']['id']}", headers=eh)).json()
    assert inv["discount"] == pytest.approx(plan["price"] * 0.10, abs=0.01)


async def test_non_referred_user_gets_no_discount(client):
    _, h, _ = await _signup(client, "No Referrer")
    o = await _pay(client, h, await _plan(client), order_only=True)
    assert o["referral_discount"] == 0 and o["referral_discount_percent"] == 0


async def test_reward_stored_as_bonus_when_referrer_has_no_active_plan_then_applied(client):
    ru, rh, _ = await _signup(client, "Dormant Referrer")
    _, eh, _ = await _signup(client, "Fresh Friend", code=ru["referral_code"])
    await _pay(client, eh, await _plan(client))
    mine = (await client.get("/me/referral", headers=rh)).json()
    assert mine["rewarded_count"] == 1 and mine["pending_bonus_days"] == 7
    plan = await _plan(client)
    await _pay(client, rh, plan)
    end = await _active_sub_end(client, rh)
    assert end == date.today() + timedelta(days=plan["duration_days"] + 7)
    assert (await client.get("/me/referral", headers=rh)).json()["pending_bonus_days"] == 0  # consumed exactly once
    await _pay(client, rh, plan)
    subs = (await client.get("/me/subscriptions", headers=rh)).json()["items"]
    assert sorted(s["end_date"] for s in subs)[-1] == (end + timedelta(days=plan["duration_days"] + 1)).isoformat()  # renewal starts the day after the previous end (existing rule), bonus not re-applied


async def test_reward_days_follow_the_setting(client, admin_h):
    r = await client.patch("/admin/settings/referral_reward_days", headers=admin_h, json={"value": 12})
    assert r.status_code in (200, 201), r.text
    try:
        ru, rh = await _member_with_plan(client)
        before = await _active_sub_end(client, rh)
        _, eh, _ = await _signup(client, "Setting Friend", code=ru["referral_code"])
        await _pay(client, eh, await _plan(client))
        assert await _active_sub_end(client, rh) == before + timedelta(days=12)
        assert (await client.get("/me/referral", headers=rh)).json()["reward_days_per_referral"] == 12
    finally:
        await client.patch("/admin/settings/referral_reward_days", headers=admin_h, json={"value": 7})


async def test_offline_sale_triggers_reward(client, admin_h):
    ru, rh = await _member_with_plan(client)
    before = await _active_sub_end(client, rh)
    eu, _, _ = await _signup(client, "Walkin Friend", code=ru["referral_code"])
    plan = await _plan(client)
    sale = await client.post(f"/admin/members/{eu['id']}/subscriptions", headers=admin_h, json={"plan_id": plan["id"], "method": "cash"})
    assert sale.status_code == 201, sale.text
    assert await _active_sub_end(client, rh) == before + timedelta(days=7)
    again = await client.post(f"/admin/members/{eu['id']}/subscriptions", headers=admin_h, json={"plan_id": plan["id"], "method": "cash"})
    assert again.status_code == 201
    assert await _active_sub_end(client, rh) == before + timedelta(days=7)


@pytest.mark.parametrize("round_", range(4))
async def test_concurrent_verify_and_webhook_reward_exactly_once(client, monkeypatch, round_):
    secret = "whsec_test_concurrency"
    monkeypatch.setattr(settings, "razorpay_webhook_secret", secret)
    ru, rh = await _member_with_plan(client)
    before = await _active_sub_end(client, rh)
    _, eh, _ = await _signup(client, "Racer Friend", code=ru["referral_code"])
    plan = await _plan(client)
    o = (await client.post("/me/checkout", headers=eh, json={"plan_id": plan["id"], "coupon": "WELCOME10"})).json()
    async with SessionLocal() as db:
        used_before = (await db.execute(select(Coupon.used_count).where(Coupon.code == "WELCOME10"))).scalar_one()
    payload = json.dumps({"event": "payment.captured", "payload": {"payment": {"entity": {"id": "pay_race123", "order_id": o["order_id"]}}}}).encode()
    hdr = {"x-razorpay-signature": hmac_sha256(secret, payload), "content-type": "application/json", "x-razorpay-event-id": f"evt_{uuid.uuid4().hex}"}

    async def verify():
        return await client.post("/me/checkout/verify", headers=eh, json={"razorpay_order_id": o["order_id"]})

    async def hook():
        return await client.post("/webhooks/razorpay", content=payload, headers=hdr)

    res = await asyncio.gather(verify(), hook(), hook(), verify())
    assert [r.status_code for r in res] == [200, 200, 200, 200], [r.text for r in res]
    assert await _active_sub_end(client, rh) == before + timedelta(days=7)  # +7 exactly once, not +14/+28
    async with SessionLocal() as db:
        assert (await db.execute(select(Coupon.used_count).where(Coupon.code == "WELCOME10"))).scalar_one() == used_before + 1
    async with SessionLocal() as db:
        n = (await db.execute(select(func.count()).select_from(Notification).where(Notification.user_id == uuid.UUID(ru["id"]), Notification.kind == "referral"))).scalar_one()
        assert n == 1
        subs = (await db.execute(select(Subscription).where(Subscription.user_id == uuid.UUID(await _uid(eh))))).scalars().all()
        assert len([s for s in subs if s.status == "active"]) == 1
    assert (await client.get("/me/referral", headers=rh)).json()["reward_days_earned"] == 7


async def _uid(h):
    import jwt

    return jwt.decode(h["Authorization"][7:], options={"verify_signature": False})["sub"]


# ------------------------------------------------------------------ admin
async def test_admin_referrals_permissions(client, admin_h, sales_h, member_h, editor_h):
    assert (await client.get("/admin/referrals", headers=admin_h)).status_code == 200
    assert (await client.get("/admin/referrals/stats", headers=admin_h)).status_code == 200
    assert (await client.get("/admin/referrals", headers=sales_h)).status_code == 200  # sales has referrals:read
    r = await client.get("/admin/referrals", headers=editor_h)
    assert r.status_code == 403 and r.json()["required"] == "referrals:read"
    assert (await client.get("/admin/referrals/stats", headers=editor_h)).status_code == 403
    assert (await client.get("/admin/referrals", headers=member_h)).status_code == 403
    assert (await client.get("/admin/referrals")).status_code == 401
    cat = (await client.get("/admin/permissions", headers=admin_h)).json()
    assert "referrals" in cat["resources"] and "referrals:read" in cat["catalog"]
    roles = {x["name"]: x["permissions"] for x in cat["roles"]}
    assert "referrals:read" in roles["sales"] and "referrals:read" in roles["branch_manager"]
    assert "referrals:manage" in roles["admin"] and "referrals:read" not in roles["accountant"]
    accountant = bearer(await login(client, "accountant@fitmindflows.com", "Demo@12345"))
    assert (await client.get("/admin/referrals", headers=accountant)).status_code == 403
    bm = await client.post("/admin/users", headers=admin_h, json={"email": _email(), "full_name": "BM", "password": "Passw0rd!x", "role": "branch_manager"})
    assert bm.status_code == 201, bm.text


async def test_admin_referral_list_filter_search_and_stats(client, admin_h):
    ru, rh = await _member_with_plan(client)
    paid, ph, pe = await _signup(client, "Paid Friend", code=ru["referral_code"])
    idle, _, ie = await _signup(client, "Idle Friend", code=ru["referral_code"])
    await _pay(client, ph, await _plan(client))

    everything = (await client.get("/admin/referrals", headers=admin_h, params={"q": ru["referral_code"]})).json()
    assert everything["total"] == 2
    row = next(i for i in everything["items"] if i["referee_email"] == pe)
    assert row["status"] == "rewarded" and row["rewarded_at"] and row["reward_days"] == 7 and row["referrer_name"] == "Kabir Referrer"
    assert row["code_used"] == ru["referral_code"] and row["referee_id"] == paid["id"]
    pending = (await client.get("/admin/referrals", headers=admin_h, params={"q": ru["referral_code"], "status": "pending"})).json()
    assert [i["referee_email"] for i in pending["items"]] == [ie]
    done = (await client.get("/admin/referrals", headers=admin_h, params={"q": pe, "status": "rewarded"})).json()
    assert done["total"] == 1
    assert (await client.get("/admin/referrals", headers=admin_h, params={"status": "bogus"})).status_code == 422
    by_ref = (await client.get("/admin/referrals", headers=admin_h, params={"referrer_id": ru["id"]})).json()
    assert by_ref["total"] == 2

    st = (await client.get("/admin/referrals/stats", headers=admin_h)).json()
    assert st["total"] >= 2 and st["rewarded"] >= 1 and st["pending"] == st["total"] - st["rewarded"]
    assert st["reward_days_per_referral"] == 7 and st["referee_discount_percent"] == 10
    top = next(t for t in st["top_referrers"] if t["user_id"] == ru["id"])
    assert (top["referred"], top["rewarded"]) == (2, 1)
