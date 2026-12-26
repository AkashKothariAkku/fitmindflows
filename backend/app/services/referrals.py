"""Referral programme: codes, attaching a referee at signup, first-payment reward (idempotent), welcome discount."""
import logging
import re
import secrets
import uuid
from datetime import date, timedelta
from decimal import Decimal

from sqlalchemy import func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Notification, Payment, Referral, Setting, Subscription, User

log = logging.getLogger("app.referrals")

# no 0/O/1/I so codes survive being read out over the phone
CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
CODE_LEN = 8
CODE_RE = re.compile(rf"^[{CODE_ALPHABET}]{{{CODE_LEN}}}$")
DEFAULT_REWARD_DAYS = 7
DEFAULT_DISCOUNT_PERCENT = 10


def normalize_code(code: str | None) -> str | None:
    c = (code or "").strip().upper()
    return c if CODE_RE.match(c) else None


def gen_code() -> str:
    return "".join(secrets.choice(CODE_ALPHABET) for _ in range(CODE_LEN))


async def _int_setting(db: AsyncSession, key: str, default: int, lo: int = 0, hi: int = 3650) -> int:
    s = await db.get(Setting, key)
    v = default
    if s is not None and s.value is not None and not isinstance(s.value, (dict, list, bool)):
        try:
            v = int(float(s.value))
        except (TypeError, ValueError):
            v = default
    return max(lo, min(hi, v))


async def reward_days_setting(db: AsyncSession) -> int:
    return await _int_setting(db, "referral_reward_days", DEFAULT_REWARD_DAYS)


async def discount_percent_setting(db: AsyncSession) -> int:
    return await _int_setting(db, "referral_welcome_discount_percent", DEFAULT_DISCOUNT_PERCENT, 0, 100)


async def ensure_referral_code(db: AsyncSession, user: User) -> str:
    """Return the user's referral code, generating one (race-safe, collision-safe) if they have none yet."""
    if user.referral_code:
        return user.referral_code
    for _ in range(10):
        try:
            async with db.begin_nested():
                res = await db.execute(
                    update(User).where(User.id == user.id, User.referral_code.is_(None)).values(referral_code=gen_code()).returning(User.referral_code)
                    .execution_options(synchronize_session=False)
                )
                row = res.first()
        except IntegrityError:  # code collision with another user: try a fresh one
            continue
        if row:
            user.referral_code = row[0]
            return row[0]
        await db.refresh(user, ["referral_code"])  # someone else assigned one concurrently
        if user.referral_code:
            return user.referral_code
    raise RuntimeError("could not allocate a referral code")


async def find_referrer(db: AsyncSession, code: str | None) -> User | None:
    c = normalize_code(code)
    if not c:
        return None
    return (
        await db.execute(select(User).where(User.referral_code == c, User.deleted_at.is_(None), User.is_active.is_(True)))
    ).scalars().first()


async def attach_referral(db: AsyncSession, referee: User, code: str | None) -> Referral | None:
    """Silently link a freshly created user to whoever owns `code`. Unknown/invalid codes and self-referrals are ignored."""
    if not code:
        return None
    try:
        referrer = await find_referrer(db, code)
        if referrer is None or referrer.id == referee.id:
            return None
        days = await reward_days_setting(db)
        async with db.begin_nested():
            ref = Referral(referrer_id=referrer.id, referee_id=referee.id, code_used=normalize_code(code), status="pending", reward_days=days)
            db.add(ref)
            await db.flush()
        return ref
    except Exception as e:  # noqa: BLE001 - a bad referral must never break signup
        log.warning("referral attach skipped: %s", e.__class__.__name__)
        return None


async def consume_bonus_days(db: AsyncSession, user_id: uuid.UUID) -> int:
    """Take (and zero) the user's stored bonus days; called when one of their subscriptions is activated."""
    row = (await db.execute(select(User.pending_bonus_days).where(User.id == user_id).with_for_update())).first()
    n = int(row[0] or 0) if row else 0
    if n > 0:
        await db.execute(update(User).where(User.id == user_id).values(pending_bonus_days=0).execution_options(synchronize_session=False))
    return n


async def reward_referral_on_paid(db: AsyncSession, payment: Payment) -> Referral | None:
    """Called exactly when a payment becomes `paid`. Rewards the referrer once, ever, for the referee's first payment.

    The pending->rewarded flip is a single conditional UPDATE, so under concurrency (verify + webhook + offline sale)
    Postgres serialises on the row and only one transaction ever sees it as still pending.
    """
    row = (
        await db.execute(
            update(Referral)
            .where(Referral.referee_id == payment.user_id, Referral.status == "pending")
            .values(status="rewarded", rewarded_at=func.now())
            .returning(Referral.id, Referral.referrer_id, Referral.reward_days)
            .execution_options(synchronize_session=False)
        )
    ).first()
    if row is None:
        return None
    ref_id, referrer_id, days = row
    if days and days > 0:
        today = date.today()
        sub = (
            await db.execute(
                select(Subscription)
                .where(Subscription.user_id == referrer_id, Subscription.status.in_(["active", "frozen"]), Subscription.end_date >= today)
                .order_by(Subscription.end_date.desc())
                .limit(1)
                .with_for_update()
                .execution_options(populate_existing=True)
            )
        ).scalars().first()
        if sub:
            sub.end_date = sub.end_date + timedelta(days=days)
            applied = f"Your membership now ends {sub.end_date.strftime('%d %b %Y')}."
        else:
            await db.execute(update(User).where(User.id == referrer_id).values(pending_bonus_days=User.pending_bonus_days + days).execution_options(synchronize_session=False))
            applied = "The bonus days will be added when you next activate a membership."
        referee = await db.get(User, payment.user_id)
        who = referee.full_name.split()[0] if referee and referee.full_name else "Your friend"
        db.add(Notification(
            user_id=referrer_id, kind="referral", title=f"You earned {days} bonus days!",
            body=f"{who} joined with your referral code and made their first payment. {applied}", link="/account/referrals",
        ))
    log.info("referral %s rewarded (%s days) to referrer %s", ref_id, days, referrer_id)
    return await db.get(Referral, ref_id, populate_existing=True)


async def referral_discount(db: AsyncSession, user_id: uuid.UUID, base_amount) -> tuple[int, Decimal]:
    """(percent, amount) welcome discount for a referred user who has not paid yet; (0, 0.00) otherwise."""
    from app.services.billing import money

    pending = (await db.execute(select(Referral.id).where(Referral.referee_id == user_id, Referral.status == "pending"))).first()
    if not pending:
        return 0, money(0)
    pct = await discount_percent_setting(db)
    if pct <= 0:
        return 0, money(0)
    base = money(base_amount)
    return pct, min(money(base * pct / 100), base)


def first_name(full_name: str | None) -> str:
    parts = (full_name or "").split()
    return parts[0] if parts else "Member"


def short_name(full_name: str | None) -> str:
    parts = (full_name or "").split()
    if not parts:
        return "Member"
    return f"{parts[0]} {parts[-1][0].upper()}." if len(parts) > 1 else parts[0]
