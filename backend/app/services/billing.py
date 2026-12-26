import logging
import uuid
from datetime import UTC, date, datetime, timedelta
from decimal import ROUND_HALF_UP, Decimal

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.models import Coupon, Payment, Plan, Subscription

log = logging.getLogger("app.billing")
TWO = Decimal("0.01")


class CouponError(Exception):
    pass


def money(v) -> Decimal:
    return Decimal(str(v)).quantize(TWO, rounding=ROUND_HALF_UP)


async def find_coupon(db: AsyncSession, code: str, plan: Plan | None, amount: Decimal) -> tuple[Coupon, Decimal]:
    c = (await db.execute(select(Coupon).where(Coupon.code == code.strip().upper()))).scalars().first()
    now = datetime.now(UTC)
    if not c or not c.is_active:
        raise CouponError("Invalid coupon code")
    if c.valid_from and c.valid_from > now:
        raise CouponError("This coupon is not active yet")
    if c.valid_to and c.valid_to < now:
        raise CouponError("This coupon has expired")
    if c.usage_limit is not None and c.used_count >= c.usage_limit:
        raise CouponError("This coupon has reached its usage limit")
    if c.min_amount and amount < c.min_amount:
        raise CouponError(f"Minimum order amount is INR {c.min_amount}")
    if c.plan_ids and plan is not None and str(plan.id) not in [str(x) for x in c.plan_ids]:
        raise CouponError("This coupon is not valid for the selected plan")
    if c.type == "percent":
        disc = amount * Decimal(c.value) / 100
        if c.max_discount:
            disc = min(disc, Decimal(c.max_discount))
    else:
        disc = Decimal(c.value)
    disc = min(money(disc), amount)
    return c, disc


def invoice_number() -> str:
    return f"FMF-{datetime.now(UTC):%Y%m%d}-{uuid.uuid4().hex[:6].upper()}"


def tax_breakdown(total: Decimal, gst_percent) -> dict:
    """Prices are GST-inclusive; split the paid total into taxable value and GST."""
    rate = Decimal(str(gst_percent or 0))
    taxable = money(total / (1 + rate / 100)) if rate else money(total)
    return {"taxable_value": float(taxable), "gst_percent": float(rate), "gst_amount": float(money(total - taxable)),
            "total": float(money(total))}


async def activate_subscription(db: AsyncSession, sub: Subscription, plan: Plan) -> int:
    """Start (or extend, when renewing an active plan of the same user) a paid subscription.
    Returns the referral bonus days (if any were waiting for this user) added on top of the plan duration."""
    from app.services.referrals import consume_bonus_days

    today = date.today()
    prev_end = (
        await db.execute(
            select(Subscription.end_date)
            .where(Subscription.user_id == sub.user_id, Subscription.status == "active",
                   Subscription.id != sub.id, Subscription.end_date >= today)
            .order_by(Subscription.end_date.desc())
        )
    ).scalars().first()
    start = (prev_end + timedelta(days=1)) if prev_end else today
    sub.start_date = start
    bonus = await consume_bonus_days(db, sub.user_id)
    sub.end_date = start + timedelta(days=plan.duration_days + bonus)
    sub.status = "active"
    return bonus


async def mark_paid(db: AsyncSession, payment: Payment, gateway_payment_id: str | None, dev: bool = False) -> Payment:
    """Idempotently mark a payment paid, activate its subscription and reward a referrer.

    Concurrency-safe: the payment row is locked (SELECT ... FOR UPDATE) and re-read, so when the checkout-verify call and the
    Razorpay webhook race, the second one blocks until the first commits, then sees `paid` and does nothing.
    """
    payment = (
        await db.execute(select(Payment).where(Payment.id == payment.id).with_for_update().execution_options(populate_existing=True))
    ).scalars().one()
    if payment.status == "paid":
        return payment
    payment.status = "paid"
    payment.gateway_payment_id = gateway_payment_id or payment.gateway_payment_id
    payment.invoice_no = payment.invoice_no or invoice_number()
    payment.meta = {**(payment.meta or {}), "dev_mode": dev, "paid_at": datetime.now(UTC).isoformat()}
    if dev:
        log.warning("DEV MODE: Razorpay keys not configured - payment %s marked PAID without a real charge", payment.id)
    if payment.subscription_id:
        sub = await db.get(Subscription, payment.subscription_id)
        plan = await db.get(Plan, sub.plan_id)
        sub.amount_paid = payment.amount
        await activate_subscription(db, sub, plan)
        if sub.coupon_id:
            await db.execute(update(Coupon).where(Coupon.id == sub.coupon_id).values(used_count=Coupon.used_count + 1))
    from app.services.referrals import reward_referral_on_paid

    await reward_referral_on_paid(db, payment)
    return payment


def razorpay_enabled() -> bool:
    return bool(settings.razorpay_key_id and settings.razorpay_key_secret)
