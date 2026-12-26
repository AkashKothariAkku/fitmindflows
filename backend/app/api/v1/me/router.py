import json
import logging
import secrets
import datetime as dt
import uuid
from datetime import UTC, date, datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, Field
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.deps import AuthUser, get_current_user
from app.core.security import create_purpose_token, hmac_sha256
from app.services import razorpay as rzp
from app.services import referrals as referral_svc
from app.db.session import get_db
from app.models import (
    Attendance, Booking, Branch, ClassSession, Coupon, DietPlan, Notification, NotificationRead, Payment, Plan,
    CoachCheckin, DailyComplianceLog, MemberCrmProfile, ProgressLog, PtPackage, Referral, Setting, StrengthPr, Subscription, Trainer, User, WorkoutPlan,
)
from app.services.billing import CouponError, find_coupon, mark_paid, money, razorpay_enabled, tax_breakdown
from app.services.common import serialize

log = logging.getLogger("app.me")
router = APIRouter(prefix="/me", tags=["member"])
webhook_router = APIRouter(tags=["webhooks"])

FREEZE_MAX_DAYS = 30


def page_out(items, total, page, page_size):
    return {"items": items, "total": total, "page": page, "page_size": page_size}


# ---------------- subscriptions ----------------
async def _sub_out(db: AsyncSession, subs: list[Subscription]) -> list[dict]:
    plans = {p.id: p for p in (await db.execute(select(Plan).where(Plan.id.in_({s.plan_id for s in subs})))).scalars().all()} if subs else {}
    bids = {s.branch_id for s in subs if s.branch_id}
    brs = {b.id: b for b in (await db.execute(select(Branch).where(Branch.id.in_(bids)))).scalars().all()} if bids else {}
    today = date.today()
    out = []
    for s in subs:
        d = serialize(s)
        p = plans.get(s.plan_id)
        d["plan"] = serialize(p) if p else None
        b = brs.get(s.branch_id)
        d["branch"] = {"id": str(b.id), "name": b.name, "slug": b.slug} if b else None
        d["days_left"] = max((s.end_date - today).days, 0) if s.end_date and s.status in ("active", "frozen") else 0
        out.append(d)
    return out


async def _refresh_statuses(db: AsyncSession, subs: list[Subscription]) -> None:
    today = date.today()
    for s in subs:
        if s.status == "frozen" and s.frozen_until and s.frozen_until < today:
            s.status = "active"
        if s.status == "active" and s.end_date and s.end_date < today:
            s.status = "expired"


@router.get("/subscriptions")
async def my_subscriptions(au: AuthUser = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    subs = list((await db.execute(select(Subscription).where(Subscription.user_id == au.id, Subscription.status != "pending").order_by(Subscription.created_at.desc()))).scalars())
    await _refresh_statuses(db, subs)
    items = await _sub_out(db, subs)
    return page_out(items, len(items), 1, max(len(items), 1))


class FreezeIn(BaseModel):
    days: int = Field(ge=1, le=FREEZE_MAX_DAYS)


@router.post("/subscriptions/{sub_id}/freeze")
async def freeze(sub_id: uuid.UUID, body: FreezeIn, au: AuthUser = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    s = (await db.execute(select(Subscription).where(Subscription.id == sub_id, Subscription.user_id == au.id))).scalars().first()
    if not s:
        raise HTTPException(404, "Subscription not found")
    await _refresh_statuses(db, [s])
    if s.status != "active":
        raise HTTPException(409, "Only an active membership can be frozen")
    if s.freeze_days_used + body.days > FREEZE_MAX_DAYS:
        raise HTTPException(409, f"Freeze limit is {FREEZE_MAX_DAYS} days per membership ({FREEZE_MAX_DAYS - s.freeze_days_used} left)")
    s.status = "frozen"
    s.frozen_until = date.today() + timedelta(days=body.days)
    s.freeze_days_used += body.days
    s.end_date = (s.end_date or date.today()) + timedelta(days=body.days)
    return (await _sub_out(db, [s]))[0]


# ---------------- checkout ----------------
class CheckoutIn(BaseModel):
    plan_id: uuid.UUID
    branch_id: uuid.UUID | None = None
    coupon: str | None = None


class VerifyIn(BaseModel):
    razorpay_order_id: str
    razorpay_payment_id: str | None = None
    razorpay_signature: str | None = None


class CheckoutIn(BaseModel):
    plan_id: uuid.UUID
    branch_id: uuid.UUID | None = None
    coupon: str | None = None
    payment_mode: str | None = None  # cash | razorpay (defaults to setting payment_gateway_enabled)


@router.post("/checkout")
async def checkout(body: CheckoutIn, au: AuthUser = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    plan = (await db.execute(select(Plan).where(Plan.id == body.plan_id, Plan.is_active.is_(True), Plan.deleted_at.is_(None)))).scalars().first()
    if not plan:
        raise HTTPException(404, "Plan not found")
    branch_id = body.branch_id or plan.branch_id
    if branch_id and not await db.get(Branch, branch_id):
        raise HTTPException(422, "Unknown branch")
    subtotal = money(plan.price)
    discount, coupon = money(0), None
    if body.coupon:
        try:
            coupon, discount = await find_coupon(db, body.coupon, plan, subtotal)
        except CouponError as e:
            raise HTTPException(422, str(e))
    ref_pct, ref_discount = await referral_svc.referral_discount(db, au.id, subtotal - discount)
    total = subtotal - discount - ref_discount
    gw_setting = (await db.execute(select(Setting.value).where(Setting.key == "payment_gateway_enabled"))).scalar_one_or_none()
    gw_enabled = bool(gw_setting) and razorpay_enabled()
    mode = body.payment_mode or ("razorpay" if gw_enabled else "cash")

    sub = Subscription(user_id=au.id, plan_id=plan.id, branch_id=branch_id, status="pending", coupon_id=coupon.id if coupon else None, total_fee=total)
    db.add(sub)
    await db.flush()

    if mode == "cash":
        inv = f"CASH-{secrets.token_hex(3).upper()}"
        pay = Payment(
            user_id=au.id, subscription_id=sub.id, amount=total, gateway="cash", status="pending",
            invoice_no=inv,
            meta={"plan_id": str(plan.id), "subtotal": float(subtotal), "discount": float(discount),
                  "coupon": coupon.code if coupon else None, "cash_reservation": True,
                  "referral_discount": float(ref_discount), "referral_discount_percent": ref_pct},
        )
        db.add(pay)
        await db.flush()
        sub.payment_id = pay.id
        return {
            "cash_mode": True, "invoice_no": inv, "payment_id": str(pay.id), "subscription_id": str(sub.id),
            "plan": {"id": str(plan.id), "name": plan.name, "slug": plan.slug, "duration_days": plan.duration_days},
            "subtotal": float(subtotal), "discount": float(discount), "referral_discount": float(ref_discount),
            "referral_discount_percent": ref_pct, "total": float(total),
        }

    mock = not razorpay_enabled()
    order_id = f"order_dev_{secrets.token_hex(8)}" if mock else await rzp.create_order(
        int(total * 100), f"fmf_{sub.id.hex[:20]}", {"plan": plan.slug, "user": str(au.id)}
    )
    pay = Payment(user_id=au.id, subscription_id=sub.id, amount=total, gateway="razorpay", gateway_order_id=order_id, status="created",
                  meta={"plan_id": str(plan.id), "subtotal": float(subtotal), "discount": float(discount), "coupon": coupon.code if coupon else None, "mock": mock,
                        "referral_discount": float(ref_discount), "referral_discount_percent": ref_pct})
    db.add(pay)
    await db.flush()
    sub.payment_id = pay.id
    if mock:
        log.warning("DEV MODE checkout: Razorpay keys blank - order %s is a mock; verify endpoint will mark it paid", order_id)
    return {
        "cash_mode": False, "order_id": order_id, "amount": int(total * 100), "currency": "INR", "key_id": settings.razorpay_key_id or None,
        "mock": mock, "payment_id": str(pay.id), "subscription_id": str(sub.id),
        "plan": {"id": str(plan.id), "name": plan.name, "slug": plan.slug, "duration_days": plan.duration_days},
        "subtotal": float(subtotal), "discount": float(discount), "referral_discount": float(ref_discount),
        "referral_discount_percent": ref_pct, "total": float(total),
        "prefill": {"name": au.user.full_name, "email": au.user.email, "contact": au.user.phone},
        "name": settings.app_name, "description": plan.name,
    }


async def _cross_check_gateway_payment(pay: Payment, order_id: str, payment_id: str) -> None:
    """After the HMAC check, ask the gateway for the payment and reject definite mismatches (order, amount, failed status).
    Network trouble does not block a payment whose signature is already valid."""
    try:
        rp = await rzp.fetch_payment(payment_id)
    except rzp.GatewayError as e:
        if e.status in (400, 404):
            raise HTTPException(400, "Payment not found at the gateway")
        log.warning("gateway payment fetch skipped: %s", e)
        return
    if rp.get("order_id") != order_id or int(rp.get("amount") or 0) != int(round(pay.amount * 100)) or rp.get("status") == "failed":
        log.error("gateway payment mismatch for %s: %s", order_id, {k: rp.get(k) for k in ("order_id", "amount", "status")})
        raise HTTPException(400, "Payment details do not match this order")


@router.post("/checkout/verify")
async def checkout_verify(body: VerifyIn, au: AuthUser = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    pay = (await db.execute(select(Payment).where(Payment.gateway_order_id == body.razorpay_order_id, Payment.user_id == au.id))).scalars().first()
    if not pay:
        raise HTTPException(404, "Order not found")
    is_mock = body.razorpay_order_id.startswith("order_dev_")
    if is_mock:
        if razorpay_enabled():
            raise HTTPException(400, "Mock order cannot be verified when payment gateway is enabled")
        await mark_paid(db, pay, body.razorpay_payment_id or f"pay_dev_{secrets.token_hex(6)}", dev=True)
    else:
        if not (body.razorpay_payment_id and body.razorpay_signature):
            raise HTTPException(400, "Missing payment id or signature")
        if not rzp.signature_ok(rzp.checkout_signature(body.razorpay_order_id, body.razorpay_payment_id), body.razorpay_signature):
            if pay.status != "paid":  # a forged signature must never downgrade an already-paid order
                pay.status = "failed"
                await db.commit()
            raise HTTPException(400, "Payment signature verification failed")
        if pay.status != "paid":
            await _cross_check_gateway_payment(pay, body.razorpay_order_id, body.razorpay_payment_id)
        await mark_paid(db, pay, body.razorpay_payment_id)
    sub = await db.get(Subscription, pay.subscription_id) if pay.subscription_id else None
    return {"ok": True, "status": pay.status, "payment": serialize(pay),
            "subscription": (await _sub_out(db, [sub]))[0] if sub else None, "invoice_no": pay.invoice_no}


@webhook_router.post("/webhooks/razorpay")
async def razorpay_webhook(request: Request, db: AsyncSession = Depends(get_db)):
    raw = await request.body()
    secret = settings.razorpay_webhook_secret
    if not secret:
        raise HTTPException(503, "Webhook secret not configured")
    sig = request.headers.get("x-razorpay-signature", "")
    if not rzp.signature_ok(hmac_sha256(secret, raw), sig):
        raise HTTPException(400, "Invalid signature")
    try:
        event = json.loads(raw)
    except ValueError:
        raise HTTPException(400, "Invalid payload")
    kind = event.get("event")
    event_id = request.headers.get("x-razorpay-event-id") or event.get("id")
    ent = (event.get("payload", {}).get("payment", {}) or {}).get("entity", {})
    order_id, pay_id = ent.get("order_id"), ent.get("id")
    if not order_id:
        order_id = ((event.get("payload", {}).get("order", {}) or {}).get("entity", {}) or {}).get("id")
    pay = (await db.execute(select(Payment).where(Payment.gateway_order_id == order_id).with_for_update().execution_options(populate_existing=True))).scalars().first() if order_id else None
    if pay:
        seen = list((pay.meta or {}).get("webhook_events") or [])
        if event_id and event_id in seen:  # Razorpay retries / duplicate deliveries: recorded atomically with the state change
            return {"ok": True, "duplicate": True}
        if kind in ("payment.captured", "order.paid"):
            await mark_paid(db, pay, pay_id)
        elif kind == "payment.failed" and pay.status != "paid":
            pay.status = "failed"
        elif kind in ("refund.processed", "payment.refunded") and pay.status == "paid":
            pay.status = "refunded"
        if event_id:
            pay.meta = {**(pay.meta or {}), "webhook_events": (seen + [event_id])[-50:]}
    return {"ok": True}


# ---------------- payments / invoices ----------------
@router.get("/payments")
async def my_payments(page: int = Query(1, ge=1), page_size: int = Query(20, ge=1, le=100), au: AuthUser = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    stmt = select(Payment).where(Payment.user_id == au.id, Payment.status != "created").order_by(Payment.created_at.desc())
    total = (await db.execute(select(func.count()).select_from(stmt.order_by(None).subquery()))).scalar_one()
    rows = (await db.execute(stmt.limit(page_size).offset((page - 1) * page_size))).scalars().all()
    return page_out([serialize(p) for p in rows], total, page, page_size)


@router.get("/invoices/{payment_id}")
async def invoice(payment_id: uuid.UUID, au: AuthUser = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    p = (await db.execute(select(Payment).where(Payment.id == payment_id, Payment.user_id == au.id))).scalars().first()
    if not p or p.status not in ("paid", "refunded"):
        raise HTTPException(404, "Invoice not found")
    sub = await db.get(Subscription, p.subscription_id) if p.subscription_id else None
    plan = await db.get(Plan, sub.plan_id) if sub else None
    branch = await db.get(Branch, sub.branch_id) if sub and sub.branch_id else None
    cfg = {s.key: s.value for s in (await db.execute(select(Setting).where(Setting.key.in_(["site_name", "gst_no", "invoice_footer", "contact"])))).scalars()}
    return {
        "invoice_no": p.invoice_no, "date": p.created_at.isoformat(), "status": p.status, "payment": serialize(p),
        "customer": {"name": au.user.full_name, "email": au.user.email, "phone": au.user.phone},
        "item": {"plan": plan.name if plan else "Membership", "duration_days": plan.duration_days if plan else None,
                 "start_date": sub.start_date.isoformat() if sub and sub.start_date else None,
                 "end_date": sub.end_date.isoformat() if sub and sub.end_date else None},
        "branch": {"name": branch.name, "address": branch.address} if branch else None,
        "tax": tax_breakdown(p.amount, plan.gst_percent if plan else 18),
        "discount": float((p.meta or {}).get("discount", 0) or 0) + float((p.meta or {}).get("referral_discount", 0) or 0),
        "referral_discount": (p.meta or {}).get("referral_discount", 0),
        "seller": {"name": cfg.get("site_name") or settings.app_name, "gst_no": cfg.get("gst_no"), "footer": cfg.get("invoice_footer"), "contact": cfg.get("contact")},
    }


# ---------------- bookings ----------------
class BookingIn(BaseModel):
    session_id: uuid.UUID


async def _booking_out(db: AsyncSession, rows: list[Booking]) -> list[dict]:
    sess = {s.id: s for s in (await db.execute(select(ClassSession).where(ClassSession.id.in_({b.session_id for b in rows})))).scalars().all()} if rows else {}
    out = []
    for b in rows:
        d = serialize(b)
        s = sess.get(b.session_id)
        d["session"] = serialize(s) if s else None
        out.append(d)
    return out


@router.get("/bookings")
async def my_bookings(upcoming: bool | None = None, page: int = Query(1, ge=1), page_size: int = Query(20, ge=1, le=100), au: AuthUser = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    stmt = select(Booking).join(ClassSession, ClassSession.id == Booking.session_id).where(Booking.user_id == au.id)
    if upcoming is True:
        stmt = stmt.where(ClassSession.starts_at >= datetime.now(UTC), Booking.status.in_(["booked", "waitlist"]))
    stmt = stmt.order_by(ClassSession.starts_at.desc())
    total = (await db.execute(select(func.count()).select_from(stmt.order_by(None).subquery()))).scalar_one()
    rows = (await db.execute(stmt.limit(page_size).offset((page - 1) * page_size))).scalars().all()
    return page_out(await _booking_out(db, list(rows)), total, page, page_size)


@router.post("/bookings", status_code=201)
async def create_booking(body: BookingIn, au: AuthUser = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    s = (await db.execute(select(ClassSession).where(ClassSession.id == body.session_id).with_for_update())).scalars().first()
    if not s or s.status != "scheduled":
        raise HTTPException(404, "Class session not available")
    if s.starts_at < datetime.now(UTC):
        raise HTTPException(409, "This class has already started")
    today = date.today()
    active = (
        await db.execute(select(Subscription.id).where(Subscription.user_id == au.id, Subscription.status == "active", Subscription.end_date >= today).limit(1))
    ).first()
    if not active:
        raise HTTPException(402, "An active membership is required to book classes")
    existing = (await db.execute(select(Booking).where(Booking.user_id == au.id, Booking.session_id == s.id))).scalars().first()
    if existing and existing.status in ("booked", "waitlist"):
        raise HTTPException(409, "You already booked this class")
    status = "booked" if s.booked_count < s.capacity else "waitlist"
    if existing:
        existing.status, existing.booked_at, b = status, datetime.now(UTC), existing
    else:
        b = Booking(user_id=au.id, session_id=s.id, status=status)
        db.add(b)
    if status == "booked":
        s.booked_count += 1
    try:
        await db.flush()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(409, "You already booked this class")
    return (await _booking_out(db, [b]))[0]


@router.delete("/bookings/{booking_id}")
async def cancel_booking(booking_id: uuid.UUID, au: AuthUser = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    b = (await db.execute(select(Booking).where(Booking.id == booking_id, Booking.user_id == au.id))).scalars().first()
    if not b:
        raise HTTPException(404, "Booking not found")
    if b.status not in ("booked", "waitlist"):
        raise HTTPException(409, "This booking can no longer be cancelled")
    s = (await db.execute(select(ClassSession).where(ClassSession.id == b.session_id).with_for_update())).scalars().one()
    was_booked = b.status == "booked"
    b.status = "cancelled"
    if was_booked:
        s.booked_count = max(s.booked_count - 1, 0)
        nxt = (await db.execute(select(Booking).where(Booking.session_id == s.id, Booking.status == "waitlist").order_by(Booking.booked_at).limit(1))).scalars().first()
        if nxt:
            nxt.status = "booked"
            s.booked_count += 1
    return {"ok": True}


# ---------------- attendance / progress ----------------
@router.get("/attendance")
async def my_attendance(page: int = Query(1, ge=1), page_size: int = Query(50, ge=1, le=200), au: AuthUser = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    stmt = select(Attendance).where(Attendance.user_id == au.id).order_by(Attendance.checked_in_at.desc())
    total = (await db.execute(select(func.count()).select_from(stmt.order_by(None).subquery()))).scalar_one()
    rows = (await db.execute(stmt.limit(page_size).offset((page - 1) * page_size))).scalars().all()
    days = sorted({a.checked_in_at.date() for a in (await db.execute(select(Attendance).where(Attendance.user_id == au.id))).scalars()}, reverse=True)
    streak, cur = 0, date.today()
    if days and days[0] < cur:
        cur = days[0] if (cur - days[0]).days <= 1 else None
    while cur is not None and cur in days:
        streak += 1
        cur -= timedelta(days=1)
    res = page_out([serialize(a) for a in rows], total, page, page_size)
    res["streak"] = streak
    res["total_visits"] = total
    return res


class ProgressIn(BaseModel):
    date: dt.date | None = None
    weight_kg: float | None = None
    body_fat: float | None = None
    chest: float | None = None
    waist: float | None = None
    hips: float | None = None
    arms: float | None = None
    thighs: float | None = None
    notes: str | None = None
    photos: list[str] | None = None


@router.get("/progress")
async def get_progress(au: AuthUser = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    rows = (await db.execute(select(ProgressLog).where(ProgressLog.user_id == au.id).order_by(ProgressLog.date))).scalars().all()
    return page_out([serialize(r) for r in rows], len(rows), 1, max(len(rows), 1))


@router.post("/progress", status_code=201)
async def add_progress(body: ProgressIn, au: AuthUser = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    data = body.model_dump()
    data["date"] = data["date"] or date.today()
    p = ProgressLog(user_id=au.id, **data)
    db.add(p)
    await db.flush()
    return serialize(p)


# ---------------- plans ----------------
async def _my_plans(model, au: AuthUser, db: AsyncSession):
    rows = (await db.execute(select(model).where(model.assigned_to == au.id).order_by(model.created_at.desc()))).scalars().all()
    return page_out([serialize(r) for r in rows], len(rows), 1, max(len(rows), 1))


@router.get("/workout-plans")
async def my_workouts(au: AuthUser = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    return await _my_plans(WorkoutPlan, au, db)


@router.get("/diet-plans")
async def my_diets(au: AuthUser = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    return await _my_plans(DietPlan, au, db)


# ---------------- notifications ----------------
@router.get("/notifications")
async def my_notifications(page: int = Query(1, ge=1), page_size: int = Query(30, ge=1, le=100), au: AuthUser = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    stmt = select(Notification).where(or_(Notification.user_id == au.id, Notification.user_id.is_(None))).order_by(Notification.created_at.desc())
    total = (await db.execute(select(func.count()).select_from(stmt.order_by(None).subquery()))).scalar_one()
    rows = (await db.execute(stmt.limit(page_size).offset((page - 1) * page_size))).scalars().all()
    read_ids = {r for r in (await db.execute(select(NotificationRead.notification_id).where(NotificationRead.user_id == au.id))).scalars()}
    items = []
    for n in rows:
        d = serialize(n)
        d["is_read"] = n.is_read if n.user_id else n.id in read_ids
        items.append(d)
    unread = sum(1 for i in items if not i["is_read"])
    return {**page_out(items, total, page, page_size), "unread": unread}


@router.post("/notifications/{nid}/read")
async def read_notification(nid: uuid.UUID, au: AuthUser = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    n = (await db.execute(select(Notification).where(Notification.id == nid, or_(Notification.user_id == au.id, Notification.user_id.is_(None))))).scalars().first()
    if not n:
        raise HTTPException(404, "Notification not found")
    if n.user_id:
        n.is_read = True
    elif not (await db.execute(select(NotificationRead.id).where(NotificationRead.notification_id == n.id, NotificationRead.user_id == au.id))).first():
        db.add(NotificationRead(notification_id=n.id, user_id=au.id))
    return {"ok": True}


@router.get("/qr")
async def my_qr(au: AuthUser = Depends(get_current_user)):
    return {"token": create_purpose_token(str(au.id), "checkin", 10), "expires_in": 600}


# ---------------- referrals ----------------
@router.get("/referral")
async def my_referral(au: AuthUser = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    user = await db.get(User, au.id)
    code = await referral_svc.ensure_referral_code(db, user)
    rows = (
        await db.execute(
            select(Referral, User.full_name).join(User, User.id == Referral.referee_id)
            .where(Referral.referrer_id == au.id).order_by(Referral.created_at.desc()).limit(500)
        )
    ).all()
    agg = (
        await db.execute(
            select(func.count(), func.count().filter(Referral.status == "rewarded"),
                   func.coalesce(func.sum(Referral.reward_days).filter(Referral.status == "rewarded"), 0))
            .where(Referral.referrer_id == au.id)
        )
    ).one()
    return {
        "code": code,
        "link": f"{settings.frontend_url}/signup?ref={code}",
        "referred_count": int(agg[0]),
        "rewarded_count": int(agg[1]),
        "reward_days_earned": int(agg[2]),
        "reward_days_per_referral": await referral_svc.reward_days_setting(db),
        "referee_discount_percent": await referral_svc.discount_percent_setting(db),
        "pending_bonus_days": int(user.pending_bonus_days or 0),
        "referrals": [{"name": referral_svc.short_name(n), "joined_at": r.created_at.isoformat(), "status": r.status} for r, n in rows],
    }


# ---------------- coaching, PT & strength PRs ----------------
@router.get("/crm")
async def my_crm(au: AuthUser = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    crm_row = (
        await db.execute(
            select(MemberCrmProfile, Trainer.name)
            .outerjoin(Trainer, Trainer.id == MemberCrmProfile.assigned_trainer_id)
            .where(MemberCrmProfile.user_id == au.id)
        )
    ).first()
    pts = (
        await db.execute(
            select(PtPackage, Trainer.name)
            .outerjoin(Trainer, Trainer.id == PtPackage.trainer_id)
            .where(PtPackage.user_id == au.id)
            .order_by(PtPackage.created_at.desc())
            .limit(20)
        )
    ).all()
    chks = (
        await db.execute(
            select(CoachCheckin, Trainer.name)
            .outerjoin(Trainer, Trainer.id == CoachCheckin.trainer_id)
            .where(CoachCheckin.user_id == au.id)
            .order_by(CoachCheckin.checkin_date.desc(), CoachCheckin.created_at.desc())
            .limit(30)
        )
    ).all()
    prs = (
        await db.execute(
            select(StrengthPr)
            .where(StrengthPr.user_id == au.id)
            .order_by(StrengthPr.recorded_at.desc(), StrengthPr.created_at.desc())
            .limit(50)
        )
    ).scalars().all()
    return {
        "crm_profile": ({**serialize(crm_row[0]), "assigned_trainer_name": crm_row[1]} if crm_row else None),
        "pt_packages": [
            {**serialize(p), "trainer_name": tname, "sessions_left": max(p.sessions_total - p.sessions_used, 0)}
            for p, tname in pts
        ],
        "checkins": [{**serialize(c), "trainer_name": tname} for c, tname in chks],
        "prs": [serialize(r) for r in prs],
    }


class MeCheckinIn(BaseModel):
    checkin_date: dt.date | None = None
    weight_kg: float | None = None
    adherence_diet: int | None = Field(default=None, ge=1, le=10)
    adherence_training: int | None = Field(default=None, ge=1, le=10)
    sleep_hours: float | None = Field(default=None, ge=0, le=24)
    energy_level: int | None = Field(default=None, ge=1, le=10)
    soreness_level: int | None = Field(default=None, ge=1, le=10)
    client_notes: str | None = None


@router.post("/checkins", status_code=201)
async def submit_my_checkin(body: MeCheckinIn, au: AuthUser = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    prof = (await db.execute(select(MemberCrmProfile).where(MemberCrmProfile.user_id == au.id))).scalars().first()
    row = CoachCheckin(
        user_id=au.id,
        trainer_id=prof.assigned_trainer_id if prof else None,
        checkin_date=body.checkin_date or dt.date.today(),
        weight_kg=body.weight_kg,
        adherence_diet=body.adherence_diet,
        adherence_training=body.adherence_training,
        sleep_hours=body.sleep_hours,
        energy_level=body.energy_level,
        soreness_level=body.soreness_level,
        client_notes=body.client_notes,
        status="pending",
    )
    db.add(row)
    await db.flush()
    return serialize(row)


# ---------------- daily exercise & diet compliance ----------------
@router.get("/daily-checklist")
async def my_daily_checklist(au: AuthUser = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    from zoneinfo import ZoneInfo
    from app.api.v1.admin.operations import ensure_daily_compliance_for_user
    ist = ZoneInfo("Asia/Kolkata")
    today = datetime.now(ist).date()
    items = await ensure_daily_compliance_for_user(db, au.id, today)
    start_dt = datetime.combine(today, dt.time.min, tzinfo=ist).astimezone(UTC)
    checked_in = (await db.execute(select(Attendance.id).where(Attendance.user_id == au.id, Attendance.checked_in_at >= start_dt))).first() is not None
    exercises = [serialize(x) for x in items if x.kind == "exercise"]
    diets = [serialize(x) for x in items if x.kind == "diet"]
    pending_count = sum(1 for x in items if x.kind in ("exercise", "diet") and x.status == "pending")
    return {"date": today.isoformat(), "checked_in_today": checked_in, "pending_count": pending_count, "exercises": exercises, "diets": diets}


@router.post("/daily-checklist/{item_id}/toggle")
async def toggle_daily_checklist_item(item_id: uuid.UUID, au: AuthUser = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    row = (await db.execute(select(DailyComplianceLog).where(DailyComplianceLog.id == item_id, DailyComplianceLog.user_id == au.id))).scalars().first()
    if not row:
        raise HTTPException(404, "Checklist item not found")
    if row.status == "completed":
        row.status = "pending"
        row.completed_at = None
    else:
        row.status = "completed"
        row.completed_at = datetime.now(UTC)
        row.marked_by = au.id
    await db.flush()
    return serialize(row)


class MePrIn(BaseModel):
    exercise: str = Field(min_length=1, max_length=120)
    weight_kg: float = Field(gt=0)
    reps: int = Field(default=1, ge=1, le=100)
    recorded_at: dt.date | None = None
    notes: str | None = None


@router.post("/prs", status_code=201)
async def log_my_pr(body: MePrIn, au: AuthUser = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    est_1rm = round(body.weight_kg * (1 + body.reps / 30), 2) if body.reps > 1 else round(body.weight_kg, 2)
    row = StrengthPr(
        user_id=au.id,
        exercise=body.exercise.strip(),
        weight_kg=body.weight_kg,
        reps=body.reps,
        estimated_1rm=est_1rm,
        recorded_at=body.recorded_at or dt.date.today(),
        notes=body.notes,
    )
    db.add(row)
    await db.flush()
    return serialize(row)


# ---------------- daily exercise & diet compliance ----------------
@router.get("/daily-checklist")
async def my_daily_checklist(au: AuthUser = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    from zoneinfo import ZoneInfo
    from app.api.v1.admin.operations import ensure_daily_compliance_for_user
    ist = ZoneInfo("Asia/Kolkata")
    today = datetime.now(ist).date()
    items = await ensure_daily_compliance_for_user(db, au.id, today)
    start_dt = datetime.combine(today, dt.time.min, tzinfo=ist).astimezone(UTC)
    checked_in = (await db.execute(select(Attendance.id).where(Attendance.user_id == au.id, Attendance.checked_in_at >= start_dt))).first() is not None
    exercises = [serialize(x) for x in items if x.kind == "exercise"]
    diets = [serialize(x) for x in items if x.kind == "diet"]
    pending_count = sum(1 for x in items if x.kind in ("exercise", "diet") and x.status == "pending")
    return {"date": today.isoformat(), "checked_in_today": checked_in, "pending_count": pending_count, "exercises": exercises, "diets": diets}


@router.post("/daily-checklist/{item_id}/toggle")
async def toggle_daily_checklist_item(item_id: uuid.UUID, au: AuthUser = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    row = (await db.execute(select(DailyComplianceLog).where(DailyComplianceLog.id == item_id, DailyComplianceLog.user_id == au.id))).scalars().first()
    if not row:
        raise HTTPException(404, "Checklist item not found")
    if row.status == "completed":
        row.status = "pending"
        row.completed_at = None
    else:
        row.status = "completed"
        row.completed_at = datetime.now(UTC)
        row.marked_by = au.id
    await db.flush()
    return serialize(row)
