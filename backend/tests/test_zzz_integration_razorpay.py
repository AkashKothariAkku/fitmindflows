"""Razorpay against a local fake REST server (RAZORPAY_API_BASE): order create, HMAC checkout signature (valid / tampered /
replayed), gateway cross-check, webhook signature + duplicate event ids, refunds. Real code paths, fake network peer."""
import hashlib
import hmac
import json
import uuid
from datetime import date

import pytest
from sqlalchemy import select

from app.core.config import settings
from app.db.session import SessionLocal
from app.models import Coupon, Payment, Subscription
from tests.conftest import bearer
from tests.fakes.razorpay import FakeRazorpay

WH_SECRET = "whsec_fake_webhook_secret"


def hmac_hex(secret: str, msg: str | bytes) -> str:  # independent of app code on purpose
    return hmac.new(secret.encode(), msg.encode() if isinstance(msg, str) else msg, hashlib.sha256).hexdigest()


@pytest.fixture(scope="module")
def fake():
    f = FakeRazorpay().start()
    yield f
    f.stop()


@pytest.fixture(autouse=True)
def _gateway(fake, monkeypatch):
    fake.fail.clear()
    monkeypatch.setattr(settings, "razorpay_api_base", fake.base)
    monkeypatch.setattr(settings, "razorpay_key_id", fake.key_id)
    monkeypatch.setattr(settings, "razorpay_key_secret", fake.key_secret)
    monkeypatch.setattr(settings, "razorpay_webhook_secret", WH_SECRET)


async def _member(client):
    email = f"rz-{uuid.uuid4().hex[:8]}@example.com"
    r = await client.post("/auth/signup", json={"full_name": "Pay Tester", "email": email, "password": "Passw0rd!x"})
    assert r.status_code == 201, r.text
    return bearer(r.json())


async def _plan(client):
    return (await client.get("/public/plans", params={"type": "gym"})).json()["items"][1]


async def _order(client, h, coupon=None):
    body = {"plan_id": (await _plan(client))["id"]}
    if coupon:
        body["coupon"] = coupon
    r = await client.post("/me/checkout", headers=h, json=body)
    assert r.status_code == 200, r.text
    return r.json()


def _verify_body(order_id, payment_id, secret=None):
    return {"razorpay_order_id": order_id, "razorpay_payment_id": payment_id,
            "razorpay_signature": hmac_hex(secret or settings.razorpay_key_secret, f"{order_id}|{payment_id}")}


async def _payment(order_id) -> Payment:
    async with SessionLocal() as db:
        return (await db.execute(select(Payment).where(Payment.gateway_order_id == order_id))).scalars().one()


# ------------------------------------------------------------------ order creation
async def test_order_created_on_gateway_with_correct_amount_and_auth(client, fake):
    h = await _member(client)
    plan = await _plan(client)
    o = await _order(client, h)
    assert o["mock"] is False and o["order_id"].startswith("order_") and not o["order_id"].startswith("order_dev_")
    assert o["key_id"] == fake.key_id
    g = fake.orders[o["order_id"]]  # the order really exists on the (fake) gateway
    assert g["amount"] == int(round(plan["price"] * 100)) == o["amount"]
    assert g["currency"] == "INR" and g["notes"]["plan"] == plan["slug"] and len(g["receipt"]) <= 40
    assert any(m == "POST" and p == "/orders" for m, p, _ in fake.calls)


async def test_order_creation_fails_cleanly_when_gateway_down_or_rejects_credentials(client, fake, monkeypatch):
    h = await _member(client)
    plan = await _plan(client)
    fake.fail["POST /orders"] = 503
    r = await client.post("/me/checkout", headers=h, json={"plan_id": plan["id"]})
    assert r.status_code == 502 and "gateway" in r.json()["detail"].lower()
    fake.fail.clear()
    monkeypatch.setattr(settings, "razorpay_key_secret", "wrong-secret")
    r = await client.post("/me/checkout", headers=h, json={"plan_id": plan["id"]})
    assert r.status_code == 502 and "wrong-secret" not in r.text


async def test_unreachable_gateway_is_502_not_500(client, monkeypatch):
    h = await _member(client)
    monkeypatch.setattr(settings, "razorpay_api_base", "http://127.0.0.1:1/v1")
    r = await client.post("/me/checkout", headers=h, json={"plan_id": (await _plan(client))["id"]})
    assert r.status_code == 502


# ------------------------------------------------------------------ checkout signature
async def test_valid_signature_marks_paid_and_activates(client, fake):
    h = await _member(client)
    o = await _order(client, h)
    pid = fake.capture_payment(o["order_id"])
    r = await client.post("/me/checkout/verify", headers=h, json=_verify_body(o["order_id"], pid))
    assert r.status_code == 200, r.text
    j = r.json()
    assert j["status"] == "paid" and j["invoice_no"] and j["subscription"]["status"] == "active"
    assert j["payment"]["gateway_payment_id"] == pid
    assert fake.calls_to("GET", f"/payments/{pid}") == [None]  # the payment was fetched from the gateway and cross-checked
    subs = (await client.get("/me/subscriptions", headers=h)).json()
    assert subs["total"] == 1 and subs["items"][0]["end_date"] > date.today().isoformat()


async def test_tampered_signature_rejected_and_payment_not_paid(client, fake):
    h = await _member(client)
    o = await _order(client, h)
    pid = fake.capture_payment(o["order_id"])
    body = _verify_body(o["order_id"], pid)
    sig = body["razorpay_signature"]
    for bad in (sig[:-1] + ("0" if sig[-1] != "0" else "1"), sig.upper(), "", "deadbeef", "é" * 64,
                _verify_body(o["order_id"], pid, secret="attacker-secret")["razorpay_signature"]):
        r = await client.post("/me/checkout/verify", headers=h, json={**body, "razorpay_signature": bad})
        assert r.status_code == 400, (bad, r.text)
    # tampering with the payment id invalidates the signature too
    r = await client.post("/me/checkout/verify", headers=h, json={**body, "razorpay_payment_id": fake.capture_payment(o["order_id"])})
    assert r.status_code == 400
    assert (await _payment(o["order_id"])).status == "failed"
    assert (await client.get("/me/subscriptions", headers=h)).json()["total"] == 0  # nothing activated
    # a genuine signature afterwards still succeeds
    ok = await client.post("/me/checkout/verify", headers=h, json=body)
    assert ok.status_code == 200 and ok.json()["status"] == "paid"


async def test_forged_signature_after_payment_cannot_downgrade_paid_order(client, fake):
    h = await _member(client)
    o = await _order(client, h)
    pid = fake.capture_payment(o["order_id"])
    body = _verify_body(o["order_id"], pid)
    assert (await client.post("/me/checkout/verify", headers=h, json=body)).status_code == 200
    r = await client.post("/me/checkout/verify", headers=h, json={**body, "razorpay_signature": "0" * 64})
    assert r.status_code == 400
    assert (await _payment(o["order_id"])).status == "paid"  # was flipped to "failed" before this fix


async def test_replayed_valid_signature_is_idempotent(client, fake):
    h = await _member(client)
    o = await _order(client, h, coupon="WELCOME10")
    pid = fake.capture_payment(o["order_id"])
    body = _verify_body(o["order_id"], pid)
    first = (await client.post("/me/checkout/verify", headers=h, json=body)).json()
    async with SessionLocal() as db:
        used = (await db.execute(select(Coupon.used_count).where(Coupon.code == "WELCOME10"))).scalar_one()
    for _ in range(3):
        again = await client.post("/me/checkout/verify", headers=h, json=body)
        assert again.status_code == 200 and again.json()["invoice_no"] == first["invoice_no"]
        assert again.json()["subscription"]["end_date"] == first["subscription"]["end_date"]
    subs = (await client.get("/me/subscriptions", headers=h)).json()
    assert subs["total"] == 1
    async with SessionLocal() as db:
        assert (await db.execute(select(Coupon.used_count).where(Coupon.code == "WELCOME10"))).scalar_one() == used  # not re-counted


async def test_signature_from_another_order_cannot_be_replayed_here(client, fake):
    h = await _member(client)
    a, b = await _order(client, h), await _order(client, h)
    pa = fake.capture_payment(a["order_id"])
    fake.capture_payment(b["order_id"])
    r = await client.post("/me/checkout/verify", headers=h, json={**_verify_body(a["order_id"], pa), "razorpay_order_id": b["order_id"]})
    assert r.status_code == 400
    assert (await _payment(b["order_id"])).status != "paid"


async def test_other_users_cannot_verify_my_order(client, fake):
    h, h2 = await _member(client), await _member(client)
    o = await _order(client, h)
    pid = fake.capture_payment(o["order_id"])
    assert (await client.post("/me/checkout/verify", headers=h2, json=_verify_body(o["order_id"], pid))).status_code == 404


async def test_missing_fields_rejected(client, fake):
    h = await _member(client)
    o = await _order(client, h)
    assert (await client.post("/me/checkout/verify", headers=h, json={"razorpay_order_id": o["order_id"]})).status_code == 400


async def test_gateway_crosscheck_rejects_wrong_amount_unknown_payment_and_wrong_order(client, fake):
    h = await _member(client)
    o = await _order(client, h)
    cheap = fake.capture_payment(o["order_id"], amount=100)  # signature valid, but the gateway says 1 rupee was paid
    r = await client.post("/me/checkout/verify", headers=h, json=_verify_body(o["order_id"], cheap))
    assert r.status_code == 400 and "do not match" in r.json()["detail"]
    ghost = "pay_doesnotexist01"
    r = await client.post("/me/checkout/verify", headers=h, json=_verify_body(o["order_id"], ghost))
    assert r.status_code == 400 and "not found" in r.json()["detail"].lower()
    other = await _order(client, h)
    wrong_order = fake.capture_payment(other["order_id"])
    r = await client.post("/me/checkout/verify", headers=h, json=_verify_body(o["order_id"], wrong_order))
    assert r.status_code == 400
    assert (await _payment(o["order_id"])).status != "paid"


async def test_gateway_outage_on_fetch_does_not_block_a_validly_signed_payment(client, fake):
    h = await _member(client)
    o = await _order(client, h)
    pid = fake.capture_payment(o["order_id"])
    fake.fail["GET /payments"] = 500
    r = await client.post("/me/checkout/verify", headers=h, json=_verify_body(o["order_id"], pid))
    assert r.status_code == 200 and r.json()["status"] == "paid"


# ------------------------------------------------------------------ webhooks
def _event(kind, order_id, pid, event_id=None):
    payload = json.dumps({"entity": "event", "event": kind, "payload": {"payment": {"entity": {"id": pid, "order_id": order_id, "status": "captured"}}}}).encode()
    return payload, {"x-razorpay-signature": hmac_hex(WH_SECRET, payload), "x-razorpay-event-id": event_id or f"evt_{uuid.uuid4().hex[:14]}",
                     "content-type": "application/json"}


async def test_webhook_signature_valid_and_invalid(client, fake):
    h = await _member(client)
    o = await _order(client, h)
    payload, hdr = _event("payment.captured", o["order_id"], "pay_hook_1")
    for bad in ({**hdr, "x-razorpay-signature": "0" * 64}, {**hdr, "x-razorpay-signature": ""}, {k: v for k, v in hdr.items() if k != "x-razorpay-signature"},
                {**hdr, "x-razorpay-signature": ("é" * 64).encode()}, {**hdr, "x-razorpay-signature": hmac_hex("other-secret", payload)}):
        r = await client.post("/webhooks/razorpay", content=payload, headers=bad)
        assert r.status_code == 400, r.text
    # signature over a different body than the one sent
    r = await client.post("/webhooks/razorpay", content=payload + b" ", headers=hdr)
    assert r.status_code == 400
    assert (await _payment(o["order_id"])).status == "created"
    ok = await client.post("/webhooks/razorpay", content=payload, headers=hdr)
    assert ok.status_code == 200 and ok.json() == {"ok": True}
    p = await _payment(o["order_id"])
    assert p.status == "paid" and p.gateway_payment_id == "pay_hook_1" and p.invoice_no
    assert (await client.get("/me/subscriptions", headers=h)).json()["items"][0]["status"] == "active"


async def test_webhook_without_secret_configured_is_503(client, monkeypatch):
    monkeypatch.setattr(settings, "razorpay_webhook_secret", "")
    r = await client.post("/webhooks/razorpay", content=b"{}", headers={"x-razorpay-signature": "x"})
    assert r.status_code == 503


async def test_webhook_duplicate_event_ids_are_processed_once(client, fake):
    h = await _member(client)
    o = await _order(client, h, coupon="WELCOME10")
    payload, hdr = _event("payment.captured", o["order_id"], "pay_hook_dup", event_id="evt_dup_0001")
    async with SessionLocal() as db:
        used = (await db.execute(select(Coupon.used_count).where(Coupon.code == "WELCOME10"))).scalar_one()
    first = await client.post("/webhooks/razorpay", content=payload, headers=hdr)
    assert first.json() == {"ok": True}
    for _ in range(3):
        dup = await client.post("/webhooks/razorpay", content=payload, headers=hdr)
        assert dup.status_code == 200 and dup.json() == {"ok": True, "duplicate": True}
    async with SessionLocal() as db:
        assert (await db.execute(select(Coupon.used_count).where(Coupon.code == "WELCOME10"))).scalar_one() == used + 1
        p = (await db.execute(select(Payment).where(Payment.gateway_order_id == o["order_id"]))).scalars().one()
        assert p.meta["webhook_events"] == ["evt_dup_0001"]
    # a *different* event id for the same captured payment is still harmless (mark_paid is idempotent)
    payload2, hdr2 = _event("payment.captured", o["order_id"], "pay_hook_dup")
    assert (await client.post("/webhooks/razorpay", content=payload2, headers=hdr2)).status_code == 200
    assert (await client.get("/me/subscriptions", headers=h)).json()["total"] == 1


async def test_webhook_failed_refund_and_unknown_order(client, fake):
    h = await _member(client)
    o = await _order(client, h)
    p1, h1 = _event("payment.failed", o["order_id"], "pay_x")
    assert (await client.post("/webhooks/razorpay", content=p1, headers=h1)).status_code == 200
    assert (await _payment(o["order_id"])).status == "failed"
    # unknown order: acknowledged (so Razorpay stops retrying) but nothing happens
    p2, h2 = _event("payment.captured", "order_unknown_123", "pay_y")
    assert (await client.post("/webhooks/razorpay", content=p2, headers=h2)).status_code == 200
    # a late `payment.failed` must never undo a paid payment
    o2 = await _order(client, h)
    ok, okh = _event("payment.captured", o2["order_id"], "pay_z")
    await client.post("/webhooks/razorpay", content=ok, headers=okh)
    late, lh = _event("payment.failed", o2["order_id"], "pay_z")
    await client.post("/webhooks/razorpay", content=late, headers=lh)
    assert (await _payment(o2["order_id"])).status == "paid"
    rf, rh = _event("refund.processed", o2["order_id"], "pay_z")
    await client.post("/webhooks/razorpay", content=rf, headers=rh)
    assert (await _payment(o2["order_id"])).status == "refunded"


# ------------------------------------------------------------------ refunds
async def _paid_order(client, fake, h=None):
    h = h or await _member(client)
    o = await _order(client, h)
    pid = fake.capture_payment(o["order_id"])
    assert (await client.post("/me/checkout/verify", headers=h, json=_verify_body(o["order_id"], pid))).status_code == 200
    p = await _payment(o["order_id"])
    return h, o, pid, p


async def test_admin_refund_calls_gateway_and_updates_state(client, fake, admin_h):
    h, o, pid, p = await _paid_order(client, fake)
    r = await client.post(f"/admin/payments/{p.id}/refund", headers=admin_h, json={"reason": "duplicate purchase"})
    assert r.status_code == 200, r.text
    j = r.json()
    assert j["status"] == "refunded" and j["meta"]["refund_gateway"] is True and j["meta"]["refund_id"].startswith("rfnd_")
    call = fake.calls_to("POST", f"/payments/{pid}/refund")[-1]
    assert call["amount"] == fake.orders[o["order_id"]]["amount"] and call["notes"]["reason"] == "duplicate purchase"
    assert fake.refunds[j["meta"]["refund_id"]]["payment_id"] == pid
    assert fake.payments[pid]["amount_refunded"] == call["amount"]
    async with SessionLocal() as db:
        sub = (await db.execute(select(Subscription).where(Subscription.payment_id == p.id))).scalars().one()
        assert sub.status == "cancelled"
    assert (await client.post(f"/admin/payments/{p.id}/refund", headers=admin_h, json={})).status_code == 409  # not refunded twice
    inv = await client.get(f"/me/invoices/{p.id}", headers=h)
    assert inv.status_code == 200 and inv.json()["status"] == "refunded"


async def test_refund_refused_by_gateway_leaves_payment_paid(client, fake, admin_h):
    h, o, pid, p = await _paid_order(client, fake)
    fake.payments[pid]["status"] = "authorized"  # gateway will answer 400 "not captured"
    r = await client.post(f"/admin/payments/{p.id}/refund", headers=admin_h, json={})
    assert r.status_code == 502 and "not been captured" in r.json()["detail"]
    assert (await _payment(o["order_id"])).status == "paid"
    fake.payments[pid]["status"] = "captured"
    fake.fail["POST /payments"] = 500
    assert (await client.post(f"/admin/payments/{p.id}/refund", headers=admin_h, json={})).status_code == 502
    assert (await _payment(o["order_id"])).status == "paid"


async def test_refund_permission_required(client, fake, sales_h, member_h):
    _, _, _, p = await _paid_order(client, fake)
    assert (await client.post(f"/admin/payments/{p.id}/refund", headers=sales_h, json={})).status_code == 403
    assert (await client.post(f"/admin/payments/{p.id}/refund", headers=member_h, json={})).status_code == 403
