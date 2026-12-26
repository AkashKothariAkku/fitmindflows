"""Non-generic admin endpoints: dashboard, leads CRM, members 360, POS, attendance, payments, reports, media, audit."""
import secrets
import uuid
from datetime import UTC, date, datetime, time, timedelta

import httpx
import jwt
from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Request, UploadFile
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import Date, and_, cast, func, literal_column, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.admin.crud import apply_query, csv_response, out_items
from app.api.v1.admin.resources import CONFIGS, EXPORT_ONLY, LEAD_STATUS, LEAD_TYPES, trainer_client_ids
from app.core.cache import cache_invalidate
from app.core.config import settings
from app.core.deps import AuthUser, require_permission
from app.core.permissions import ACTIONS, CATALOG, RESOURCES
from app.core.security import decode_token, hash_password
from app.db.session import get_db
from app.models import (
    Attendance, AuditLog, Booking, Branch, ClassSession, CoachCheckin, Coupon, Lead, Media, MemberActivity,
    MemberCrmProfile, Payment, Plan, ProgressLog, PtPackage, Referral, Role, StrengthPr, Subscription, Trainer, User,
)
from app.services import storage
from app.services import razorpay as rzp
from app.services.billing import CouponError, activate_subscription, find_coupon, invoice_number, money, razorpay_enabled
from app.services.referrals import reward_referral_on_paid
from app.services.common import audit, normalize_phone, revalidate, serialize
from app.services.schedule import generate_sessions

router = APIRouter(tags=["admin"])


def page_out(items, total, page, page_size):
    return {"items": items, "total": total, "page": page, "page_size": page_size}


async def paginate(db: AsyncSession, stmt, page: int, page_size: int):
    total = (await db.execute(select(func.count()).select_from(stmt.order_by(None).subquery()))).scalar_one()
    rows = (await db.execute(stmt.limit(page_size).offset((page - 1) * page_size))).all()
    return total, rows


def parse_range(d_from: str | None, d_to: str | None, default_days: int = 30) -> tuple[datetime, datetime]:
    try:
        end_d = date.fromisoformat(d_to[:10]) if d_to else date.today()
        start_d = date.fromisoformat(d_from[:10]) if d_from else end_d - timedelta(days=default_days)
    except ValueError:
        raise HTTPException(422, "from/to must be ISO dates (YYYY-MM-DD)")
    return datetime.combine(start_d, time.min, tzinfo=UTC), datetime.combine(end_d, time.max, tzinfo=UTC)


def pay_scope(stmt, au: AuthUser):
    if au.branch_id:
        return stmt.where(Payment.subscription_id.in_(select(Subscription.id).where(Subscription.branch_id == au.branch_id)))
    return stmt


async def member_role_id(db: AsyncSession) -> uuid.UUID:
    return (await db.execute(select(Role.id).where(Role.name == "member"))).scalar_one()


# ======================= dashboard =======================
@router.get("/dashboard/stats")
async def dashboard_stats(au: AuthUser = Depends(require_permission("dashboard:read")), db: AsyncSession = Depends(get_db)):
    today = date.today()
    now = datetime.now(UTC)
    month_start = datetime.combine(today.replace(day=1), time.min, tzinfo=UTC)
    bid = au.branch_id
    mrole = await member_role_id(db)

    sub_q = select(func.count(func.distinct(Subscription.user_id))).where(Subscription.status == "active", Subscription.end_date >= today)
    if bid:
        sub_q = sub_q.where(Subscription.branch_id == bid)
    active_members = (await db.execute(sub_q)).scalar_one()
    total_members = (await db.execute(select(func.count()).select_from(User).where(User.role_id == mrole, User.deleted_at.is_(None)))).scalar_one()

    rev = select(func.coalesce(func.sum(Payment.amount), 0)).where(Payment.status == "paid", Payment.created_at >= month_start)
    revenue_mtd = (await db.execute(pay_scope(rev, au))).scalar_one()

    lq = select(func.count()).select_from(Lead).where(Lead.deleted_at.is_(None))
    if bid:
        lq = lq.where(Lead.branch_id == bid)
    new_leads_7d = (await db.execute(lq.where(Lead.created_at >= now - timedelta(days=7)))).scalar_one()
    new_leads_today = (await db.execute(lq.where(Lead.created_at >= datetime.combine(today, time.min, tzinfo=UTC)))).scalar_one()
    uncontacted = (await db.execute(lq.where(Lead.status == "new"))).scalar_one()

    exp = select(func.count()).select_from(Subscription).where(Subscription.status == "active", Subscription.end_date.between(today, today + timedelta(days=7)))
    if bid:
        exp = exp.where(Subscription.branch_id == bid)
    expiring = (await db.execute(exp)).scalar_one()

    att = select(func.count()).select_from(Attendance).where(Attendance.checked_in_at >= datetime.combine(today, time.min, tzinfo=UTC))
    if bid:
        att = att.where(Attendance.branch_id == bid)
    attendance_today = (await db.execute(att)).scalar_one()

    # charts
    since = now - timedelta(days=29)
    day = cast(Payment.created_at, Date)
    rev_rows = (await db.execute(pay_scope(select(day, func.sum(Payment.amount)).where(Payment.status == "paid", Payment.created_at >= since).group_by(day).order_by(day), au))).all()
    rev_map = {r[0]: float(r[1]) for r in rev_rows}
    revenue_chart = [{"date": (since.date() + timedelta(days=i)).isoformat(), "value": rev_map.get(since.date() + timedelta(days=i), 0.0)} for i in range(30)]
    ldy = cast(Lead.created_at, Date)
    lead_rows = (await db.execute(select(ldy, func.count()).where(Lead.created_at >= since, Lead.deleted_at.is_(None), *( [Lead.branch_id == bid] if bid else [])).group_by(ldy))).all()
    lead_map = {r[0]: r[1] for r in lead_rows}
    leads_chart = [{"date": (since.date() + timedelta(days=i)).isoformat(), "value": lead_map.get(since.date() + timedelta(days=i), 0)} for i in range(30)]
    by_status = (await db.execute(select(Lead.status, func.count()).where(Lead.deleted_at.is_(None), *([Lead.branch_id == bid] if bid else [])).group_by(Lead.status))).all()
    att_day = cast(Attendance.checked_in_at, Date)
    att_rows = (await db.execute(select(att_day, func.count()).where(Attendance.checked_in_at >= since, *([Attendance.branch_id == bid] if bid else [])).group_by(att_day))).all()
    att_map = {r[0]: r[1] for r in att_rows}
    attendance_chart = [{"date": (since.date() + timedelta(days=i)).isoformat(), "value": att_map.get(since.date() + timedelta(days=i), 0)} for i in range(30)]
    top_plans = (
        await db.execute(
            select(Plan.name, func.count(Subscription.id), func.coalesce(func.sum(Subscription.amount_paid), 0))
            .join(Subscription, Subscription.plan_id == Plan.id).where(Subscription.status.in_(["active", "expired"]))
            .group_by(Plan.name).order_by(func.count(Subscription.id).desc()).limit(6)
        )
    ).all()
    recent_leads = (await db.execute(select(Lead).where(Lead.deleted_at.is_(None), *([Lead.branch_id == bid] if bid else [])).order_by(Lead.created_at.desc()).limit(6))).scalars().all()
    return {
        "members": {"total": total_members, "active": active_members},
        "revenue_mtd": float(revenue_mtd), "new_leads": new_leads_7d, "new_leads_today": new_leads_today,
        "uncontacted_leads": uncontacted, "expiring": expiring, "attendance_today": attendance_today,
        "charts": {
            "revenue": revenue_chart, "leads": leads_chart, "attendance": attendance_chart,
            "leads_by_status": [{"status": s, "count": n} for s, n in by_status],
            "top_plans": [{"plan": n, "subscriptions": c, "revenue": float(r)} for n, c, r in top_plans],
        },
        "recent_leads": [serialize(x) for x in recent_leads],
        "generated_at": now.isoformat(),
    }


# ======================= leads CRM =======================
def _lead_scope(stmt, au: AuthUser):
    stmt = stmt.where(Lead.deleted_at.is_(None))
    if au.branch_id:
        stmt = stmt.where(or_(Lead.branch_id == au.branch_id, Lead.branch_id.is_(None)))
    return stmt


async def _lead_out(db: AsyncSession, leads: list[Lead]) -> list[dict]:
    uids = {l.assigned_to for l in leads if l.assigned_to}
    users = {u.id: u for u in (await db.execute(select(User).where(User.id.in_(uids)))).scalars().all()} if uids else {}
    bids = {l.branch_id for l in leads if l.branch_id}
    brs = {b.id: b for b in (await db.execute(select(Branch).where(Branch.id.in_(bids)))).scalars().all()} if bids else {}
    out = []
    for l in leads:
        d = serialize(l)
        d["assigned_to_name"] = users[l.assigned_to].full_name if l.assigned_to in users else None
        d["branch_name"] = brs[l.branch_id].name if l.branch_id in brs else None
        d["whatsapp_url"] = f"https://wa.me/{(l.phone or '').lstrip('+')}" if l.phone else None
        out.append(d)
    return out


@router.get("/leads")
async def list_leads(
    request: Request, q: str | None = None, type: str | None = None, status: str | None = None, branch_id: uuid.UUID | None = None,
    assigned_to: uuid.UUID | None = None, from_: str | None = Query(None, alias="from"), to: str | None = None,
    sort: str = "-created_at", page: int = Query(1, ge=1), page_size: int = Query(20, ge=1, le=500),
    au: AuthUser = Depends(require_permission("leads:read")), db: AsyncSession = Depends(get_db),
):
    stmt = _lead_scope(select(Lead), au)
    if q:
        like = f"%{q}%"
        stmt = stmt.where(or_(Lead.name.ilike(like), Lead.phone.ilike(like), Lead.email.ilike(like), Lead.message.ilike(like)))
    for col, val in ((Lead.type, type), (Lead.status, status), (Lead.branch_id, branch_id), (Lead.assigned_to, assigned_to)):
        if val:
            stmt = stmt.where(col == val)
    if from_ or to:
        a, b = parse_range(from_, to, 3650)
        stmt = stmt.where(Lead.created_at.between(a, b))
    col = {"created_at": Lead.created_at, "name": Lead.name, "status": Lead.status, "follow_up_at": Lead.follow_up_at}.get(sort.lstrip("-"), Lead.created_at)
    stmt = stmt.order_by(col.desc() if sort.startswith("-") else col.asc())
    total = (await db.execute(select(func.count()).select_from(stmt.order_by(None).subquery()))).scalar_one()
    rows = (await db.execute(stmt.limit(page_size).offset((page - 1) * page_size))).scalars().all()
    return page_out(await _lead_out(db, list(rows)), total, page, page_size)


async def _get_lead(db: AsyncSession, au: AuthUser, lead_id: uuid.UUID) -> Lead:
    l = (await db.execute(_lead_scope(select(Lead), au).where(Lead.id == lead_id))).scalars().first()
    if not l:
        raise HTTPException(404, "Lead not found")
    return l


@router.get("/leads/{lead_id}")
async def get_lead(lead_id: uuid.UUID, au: AuthUser = Depends(require_permission("leads:read")), db: AsyncSession = Depends(get_db)):
    return (await _lead_out(db, [await _get_lead(db, au, lead_id)]))[0]


class LeadCreate(BaseModel):
    type: str = "enquiry"
    name: str = Field(min_length=2)
    phone: str | None = None
    email: EmailStr | None = None
    branch_id: uuid.UUID | None = None
    program_id: uuid.UUID | None = None
    plan_id: uuid.UUID | None = None
    message: str | None = None
    source: dict | None = None
    follow_up_at: datetime | None = None


@router.post("/leads", status_code=201)
async def create_lead(body: LeadCreate, request: Request, au: AuthUser = Depends(require_permission("leads:create")), db: AsyncSession = Depends(get_db)):
    if body.type not in LEAD_TYPES:
        raise HTTPException(422, "Invalid lead type")
    data = body.model_dump()
    data["phone"] = normalize_phone(data["phone"])
    l = Lead(**data, status="new", notes=[], meta={"created_by": str(au.id)}, assigned_to=au.id if au.role.name == "sales" else None)
    if au.branch_id:
        l.branch_id = au.branch_id
    db.add(l)
    await db.flush()
    await audit(db, request, au.id, "create", "leads", l.id, serialize(l))
    return (await _lead_out(db, [l]))[0]


class LeadPatch(BaseModel):
    name: str | None = None
    phone: str | None = None
    email: EmailStr | None = None
    status: str | None = None
    assigned_to: uuid.UUID | None = None
    follow_up_at: datetime | None = None
    branch_id: uuid.UUID | None = None
    message: str | None = None
    meta: dict | None = None


@router.patch("/leads/{lead_id}")
async def patch_lead(lead_id: uuid.UUID, body: LeadPatch, request: Request, au: AuthUser = Depends(require_permission("leads:update")), db: AsyncSession = Depends(get_db)):
    l = await _get_lead(db, au, lead_id)
    data = body.model_dump(exclude_unset=True)
    if "status" in data and data["status"] not in LEAD_STATUS:
        raise HTTPException(422, f"status must be one of: {', '.join(sorted(LEAD_STATUS))}")
    if data.get("assigned_to") and not await db.get(User, data["assigned_to"]):
        raise HTTPException(422, "Unknown user")
    if "phone" in data:
        data["phone"] = normalize_phone(data["phone"])
    diff = {}
    for k, v in data.items():
        if getattr(l, k) != v:
            diff[k] = [str(getattr(l, k)), str(v)]
            setattr(l, k, v)
    await audit(db, request, au.id, "update", "leads", l.id, diff)
    await db.flush()
    return (await _lead_out(db, [l]))[0]


class NoteIn(BaseModel):
    text: str = Field(min_length=1, max_length=4000)


@router.post("/leads/{lead_id}/notes", status_code=201)
async def add_note(lead_id: uuid.UUID, body: NoteIn, request: Request, au: AuthUser = Depends(require_permission("leads:update")), db: AsyncSession = Depends(get_db)):
    l = await _get_lead(db, au, lead_id)
    l.notes = [*(l.notes or []), {"id": uuid.uuid4().hex[:8], "text": body.text, "by": str(au.id), "by_name": au.user.full_name, "at": datetime.now(UTC).isoformat()}]
    await audit(db, request, au.id, "note", "leads", l.id, {"text": body.text[:200]})
    await db.flush()
    return (await _lead_out(db, [l]))[0]


class AssignIn(BaseModel):
    user_id: uuid.UUID | None = None


@router.post("/leads/{lead_id}/assign")
async def assign_lead(lead_id: uuid.UUID, body: AssignIn, request: Request, au: AuthUser = Depends(require_permission("leads:update")), db: AsyncSession = Depends(get_db)):
    l = await _get_lead(db, au, lead_id)
    if body.user_id and not await db.get(User, body.user_id):
        raise HTTPException(422, "Unknown user")
    await audit(db, request, au.id, "assign", "leads", l.id, {"assigned_to": [str(l.assigned_to), str(body.user_id)]})
    l.assigned_to = body.user_id
    await db.flush()
    return (await _lead_out(db, [l]))[0]


class StatusIn(BaseModel):
    status: str


@router.post("/leads/{lead_id}/status")
async def lead_status(lead_id: uuid.UUID, body: StatusIn, request: Request, au: AuthUser = Depends(require_permission("leads:update")), db: AsyncSession = Depends(get_db)):
    return await patch_lead(lead_id, LeadPatch(status=body.status), request, au, db)


@router.delete("/leads/{lead_id}")
async def delete_lead(lead_id: uuid.UUID, request: Request, au: AuthUser = Depends(require_permission("leads:delete")), db: AsyncSession = Depends(get_db)):
    l = await _get_lead(db, au, lead_id)
    l.deleted_at = datetime.now(UTC)
    await audit(db, request, au.id, "delete", "leads", l.id, serialize(l))
    return {"ok": True}


# ======================= members =======================
async def _active_subs(db: AsyncSession, user_ids: list) -> dict:
    today = date.today()
    rows = (
        await db.execute(
            select(Subscription, Plan.name).join(Plan, Plan.id == Subscription.plan_id)
            .where(Subscription.user_id.in_(user_ids), Subscription.status.in_(["active", "frozen"]), Subscription.end_date >= today)
            .order_by(Subscription.end_date.desc())
        )
    ).all()
    m: dict = {}
    for s, pname in rows:
        m.setdefault(s.user_id, {**serialize(s), "plan_name": pname, "days_left": (s.end_date - today).days})
    return m


@router.get("/members")
async def list_members(
    q: str | None = None, branch_id: uuid.UUID | None = None, status: str | None = Query(None, description="active|expired|none"),
    sort: str = "-created_at", page: int = Query(1, ge=1), page_size: int = Query(20, ge=1, le=200),
    au: AuthUser = Depends(require_permission("members:read")), db: AsyncSession = Depends(get_db),
):
    today = date.today()
    stmt = select(User).where(User.deleted_at.is_(None), User.role_id == await member_role_id(db))
    if au.role.name == "trainer":
        stmt = stmt.where(User.id.in_(trainer_client_ids(au)))
    if q:
        like = f"%{q}%"
        stmt = stmt.where(or_(User.full_name.ilike(like), User.email.ilike(like), User.phone.ilike(like)))
    scope_b = au.branch_id or branch_id
    if scope_b:
        stmt = stmt.where(or_(User.branch_id == scope_b, User.id.in_(select(Subscription.user_id).where(Subscription.branch_id == scope_b))))
    active_ids = select(Subscription.user_id).where(Subscription.status.in_(["active", "frozen"]), Subscription.end_date >= today)
    if status == "active":
        stmt = stmt.where(User.id.in_(active_ids))
    elif status == "none":
        stmt = stmt.where(~User.id.in_(select(Subscription.user_id).where(Subscription.status != "pending")))
    elif status == "expired":
        stmt = stmt.where(~User.id.in_(active_ids), User.id.in_(select(Subscription.user_id).where(Subscription.status != "pending")))
    col = {"created_at": User.created_at, "full_name": User.full_name, "last_login_at": User.last_login_at}.get(sort.lstrip("-"), User.created_at)
    stmt = stmt.order_by(col.desc() if sort.startswith("-") else col.asc())
    total = (await db.execute(select(func.count()).select_from(stmt.order_by(None).subquery()))).scalar_one()
    rows = list((await db.execute(stmt.limit(page_size).offset((page - 1) * page_size))).scalars().all())
    subs = await _active_subs(db, [u.id for u in rows]) if rows else {}
    last = dict((await db.execute(select(Attendance.user_id, func.max(Attendance.checked_in_at)).where(Attendance.user_id.in_([u.id for u in rows])).group_by(Attendance.user_id))).all()) if rows else {}
    items = []
    for u in rows:
        d = serialize(u)
        d["active_subscription"] = subs.get(u.id)
        d["membership_status"] = "active" if u.id in subs else "inactive"
        d["last_visit"] = last[u.id].isoformat() if u.id in last else None
        items.append(d)
    return page_out(items, total, page, page_size)


class MemberCreate(BaseModel):
    full_name: str = Field(min_length=2)
    phone: str | None = None
    email: EmailStr | None = None
    branch_id: uuid.UUID | None = None
    dob: date | None = None
    gender: str | None = None
    address: str | None = None
    emergency_contact: str | None = None
    plan_id: uuid.UUID | None = None
    payment_method: str = "cash"
    start_date: date | None = None
    amount: float | None = None


async def _create_offline_subscription(
    db: AsyncSession,
    request: Request,
    au: AuthUser,
    u: User,
    plan_id: uuid.UUID,
    branch_id: uuid.UUID | None = None,
    method: str = "cash",
    amount_override: float | None = None,
    total_fee_override: float | None = None,
    coupon_code: str | None = None,
    start_date: date | None = None,
    reference: str | None = None,
    notes: str | None = None,
) -> dict:
    if method not in ("cash", "upi", "card", "pos"):
        raise HTTPException(422, "method must be one of cash, upi, card, pos")
    plan = (await db.execute(select(Plan).where(Plan.id == plan_id, Plan.deleted_at.is_(None)))).scalars().first()
    if not plan:
        raise HTTPException(404, "Plan not found")
    subtotal, discount, coupon = money(plan.price), money(0), None
    if coupon_code:
        try:
            coupon, discount = await find_coupon(db, coupon_code, plan, subtotal)
        except CouponError as e:
            raise HTTPException(422, str(e))
    amount = money(amount_override) if amount_override is not None else subtotal - discount
    total_fee = money(total_fee_override) if total_fee_override is not None else subtotal - discount
    resolved_branch = au.branch_id or branch_id or plan.branch_id or u.branch_id
    sub = Subscription(user_id=u.id, plan_id=plan.id, branch_id=resolved_branch, status="pending", coupon_id=coupon.id if coupon else None, total_fee=total_fee, amount_paid=amount)
    db.add(sub)
    await db.flush()
    pay = Payment(user_id=u.id, subscription_id=sub.id, amount=amount, gateway=method, status="paid", invoice_no=invoice_number(),
                  gateway_payment_id=reference,
                  meta={"offline": True, "recorded_by": str(au.id), "subtotal": float(subtotal), "discount": float(discount), "notes": notes, "coupon": coupon.code if coupon else None})
    db.add(pay)
    await db.flush()
    sub.payment_id = pay.id
    bonus = await activate_subscription(db, sub, plan)
    if start_date:
        sub.start_date = start_date
        sub.end_date = start_date + timedelta(days=plan.duration_days + bonus)
    if coupon:
        coupon.used_count += 1
    await reward_referral_on_paid(db, pay)
    await audit(db, request, au.id, "offline_sale", "subscriptions", sub.id, {"member": str(u.id), "plan": plan.slug, "amount": float(amount), "method": method})
    await db.flush()
    return {"subscription": serialize(sub), "payment": serialize(pay), "invoice_no": pay.invoice_no}


@router.post("/members", status_code=201)
async def create_member(body: MemberCreate, request: Request, au: AuthUser = Depends(require_permission("members:create")), db: AsyncSession = Depends(get_db)):
    phone = normalize_phone(body.phone)
    if not phone and not body.email:
        raise HTTPException(422, "Provide a phone number or email")
    email = (body.email or f"{phone.lstrip('+')}@walkin.fitmindflows.local").lower()
    data = body.model_dump(exclude={"email", "phone", "plan_id", "payment_method", "start_date", "amount", "branch_id"})
    u = User(email=email, phone=phone, role_id=await member_role_id(db), branch_id=au.branch_id or body.branch_id, is_verified=False,
             password_hash=hash_password(secrets.token_urlsafe(12)), **data)
    db.add(u)
    try:
        await db.flush()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(409, "A member with this email or phone already exists")
    await audit(db, request, au.id, "create", "members", u.id, {"email": email})
    out = serialize(u)
    if body.plan_id:
        sale = await _create_offline_subscription(
            db, request, au, u, body.plan_id, branch_id=body.branch_id,
            method=body.payment_method, amount_override=body.amount, start_date=body.start_date,
        )
        out["subscription"] = sale["subscription"]
        out["invoice_no"] = sale["invoice_no"]
    return out


async def _member(db: AsyncSession, au: AuthUser, member_id: uuid.UUID) -> User:
    u = (await db.execute(select(User).where(User.id == member_id, User.deleted_at.is_(None)))).scalars().first()
    if not u:
        raise HTTPException(404, "Member not found")
    if au.branch_id and u.branch_id not in (au.branch_id, None):
        raise HTTPException(404, "Member not found")
    if au.role.name == "trainer" and (await db.execute(select(User.id).where(User.id == u.id, User.id.in_(trainer_client_ids(au))))).first() is None:
        raise HTTPException(404, "Member not found")
    return u


@router.get("/members/{member_id}")
async def member_360(member_id: uuid.UUID, au: AuthUser = Depends(require_permission("members:read")), db: AsyncSession = Depends(get_db)):
    u = await _member(db, au, member_id)
    subs = list((await db.execute(select(Subscription, Plan.name).join(Plan, Plan.id == Subscription.plan_id).where(Subscription.user_id == u.id, Subscription.status != "pending").order_by(Subscription.created_at.desc()))).all())
    pays = (await db.execute(select(Payment).where(Payment.user_id == u.id, Payment.status != "created").order_by(Payment.created_at.desc()).limit(50))).scalars().all()
    att = (await db.execute(select(Attendance).where(Attendance.user_id == u.id).order_by(Attendance.checked_in_at.desc()).limit(50))).scalars().all()
    books = (await db.execute(select(Booking).where(Booking.user_id == u.id).order_by(Booking.booked_at.desc()).limit(20))).scalars().all()
    prog = (await db.execute(select(ProgressLog).where(ProgressLog.user_id == u.id).order_by(ProgressLog.date.desc()).limit(25))).scalars().all()
    crm_row = (await db.execute(select(MemberCrmProfile, Trainer.name).outerjoin(Trainer, Trainer.id == MemberCrmProfile.assigned_trainer_id).where(MemberCrmProfile.user_id == u.id))).first()
    acts = (await db.execute(select(MemberActivity, User.full_name).outerjoin(User, User.id == MemberActivity.actor_id).where(MemberActivity.user_id == u.id).order_by(MemberActivity.created_at.desc()).limit(50))).all()
    pts = (await db.execute(select(PtPackage, Trainer.name).outerjoin(Trainer, Trainer.id == PtPackage.trainer_id).where(PtPackage.user_id == u.id).order_by(PtPackage.created_at.desc()).limit(20))).all()
    chks = (await db.execute(select(CoachCheckin, Trainer.name).outerjoin(Trainer, Trainer.id == CoachCheckin.trainer_id).where(CoachCheckin.user_id == u.id).order_by(CoachCheckin.checkin_date.desc()).limit(20))).all()
    prs = (await db.execute(select(StrengthPr).where(StrengthPr.user_id == u.id).order_by(StrengthPr.recorded_at.desc()).limit(30))).scalars().all()
    total_visits = (await db.execute(select(func.count()).select_from(Attendance).where(Attendance.user_id == u.id))).scalar_one()
    today = date.today()
    return {
        "profile": serialize(u),
        "crm_profile": ({**serialize(crm_row[0]), "assigned_trainer_name": crm_row[1]} if crm_row else None),
        "subscriptions": [{**serialize(s), "plan_name": n, "days_left": max((s.end_date - today).days, 0) if s.end_date else 0} for s, n in subs],
        "payments": [serialize(p) for p in pays],
        "attendance": [serialize(a) for a in att],
        "bookings": [serialize(b) for b in books],
        "progress": [serialize(p) for p in prog],
        "activities": [{**serialize(a), "actor_name": name} for a, name in acts],
        "pt_packages": [{**serialize(p), "trainer_name": tname, "sessions_left": max(p.sessions_total - p.sessions_used, 0)} for p, tname in pts],
        "checkins": [{**serialize(c), "trainer_name": tname} for c, tname in chks],
        "prs": [serialize(r) for r in prs],
        "stats": {"total_visits": total_visits, "lifetime_value": float(sum(p.amount for p in pays if p.status == "paid")),
                  "last_visit": att[0].checked_in_at.isoformat() if att else None},
    }


class MemberPatch(BaseModel):
    full_name: str | None = None
    phone: str | None = None
    email: EmailStr | None = None
    dob: date | None = None
    gender: str | None = None
    address: str | None = None
    emergency_contact: str | None = None
    is_active: bool | None = None
    branch_id: uuid.UUID | None = None
    payer_id: uuid.UUID | None = None
    shift: str | None = None


@router.patch("/members/{member_id}")
async def update_member(member_id: uuid.UUID, body: MemberPatch, request: Request, au: AuthUser = Depends(require_permission("members:update")), db: AsyncSession = Depends(get_db)):
    u = await _member(db, au, member_id)
    data = body.model_dump(exclude_unset=True)
    if "phone" in data:
        data["phone"] = normalize_phone(data["phone"])
    if data.get("email"):
        data["email"] = data["email"].lower()
    for k, v in data.items():
        setattr(u, k, v)
    try:
        await db.flush()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(409, "Email or phone already in use")
    await audit(db, request, au.id, "update", "members", u.id, {k: str(v) for k, v in data.items()})
    return serialize(u)


class SaleIn(BaseModel):
    plan_id: uuid.UUID
    branch_id: uuid.UUID | None = None
    method: str = "cash"  # cash | upi | card | pos
    amount: float | None = None
    total_fee: float | None = None
    coupon: str | None = None
    start_date: date | None = None
    reference: str | None = None
    notes: str | None = None


@router.post("/members/{member_id}/subscriptions", status_code=201)
async def offline_sale(member_id: uuid.UUID, body: SaleIn, request: Request, au: AuthUser = Depends(require_permission("memberships:create")), db: AsyncSession = Depends(get_db)):
    u = await _member(db, au, member_id)
    return await _create_offline_subscription(
        db, request, au, u, body.plan_id, branch_id=body.branch_id, method=body.method,
        amount_override=body.amount, total_fee_override=body.total_fee, coupon_code=body.coupon, start_date=body.start_date,
        reference=body.reference, notes=body.notes,
    )


# ======================= attendance =======================
class CheckInIn(BaseModel):
    member_id: uuid.UUID | None = None
    token: str | None = None
    phone: str | None = None
    branch_id: uuid.UUID | None = None
    method: str | None = None
    force: bool = False


@router.post("/attendance/check-in")
async def check_in(body: CheckInIn, request: Request, au: AuthUser = Depends(require_permission("attendance:create")), db: AsyncSession = Depends(get_db)):
    method = body.method or ("qr" if body.token else "manual")
    if body.token:
        try:
            uid = uuid.UUID(decode_token(body.token, "checkin")["sub"])
        except (jwt.PyJWTError, ValueError):
            raise HTTPException(400, "QR code is invalid or expired")
    elif body.member_id:
        uid = body.member_id
    elif body.phone:
        found = (await db.execute(select(User.id).where(User.phone == normalize_phone(body.phone), User.deleted_at.is_(None)))).scalar()
        if not found:
            raise HTTPException(404, "No member with that phone number")
        uid = found
    else:
        raise HTTPException(422, "Provide member_id, token or phone")
    u = await _member(db, au, uid)
    today = date.today()
    sub = (
        await db.execute(select(Subscription, Plan.name).join(Plan, Plan.id == Subscription.plan_id)
                         .where(Subscription.user_id == u.id, Subscription.status.in_(["active"]), Subscription.end_date >= today, Subscription.start_date <= today)
                         .order_by(Subscription.end_date.desc()).limit(1))
    ).first()
    member = {"id": str(u.id), "full_name": u.full_name, "phone": u.phone, "avatar_url": u.avatar_url}
    if not sub and not body.force:
        return {"ok": False, "allowed": False, "reason": "No active membership", "member": member}
    recent = (await db.execute(select(Attendance).where(Attendance.user_id == u.id, Attendance.checked_in_at >= datetime.now(UTC) - timedelta(minutes=5)))).scalars().first()
    if recent:
        return {"ok": True, "allowed": True, "duplicate": True, "member": member, "attendance": serialize(recent)}
    a = Attendance(user_id=u.id, branch_id=au.branch_id or body.branch_id or u.branch_id, method=method if method in ("qr", "manual", "self") else "manual")
    db.add(a)
    await db.flush()
    from app.api.v1.admin.operations import ensure_daily_compliance_for_user
    from app.models import Notification as _Notif
    await ensure_daily_compliance_for_user(db, u.id, today)
    db.add(_Notif(
        user_id=u.id,
        title="Checked in! Today's Workout & Diet Ready",
        body="Complete your assigned exercises and 6 diet meals (morning, afternoon, evening, night, pre & post workout) and check them off.",
        kind="compliance",
        link="/account/coaching",
    ))
    await audit(db, request, au.id, "check_in", "attendance", a.id, {"member": str(u.id)})
    days_left = (sub[0].end_date - today).days if sub else None
    return {"ok": True, "allowed": True, "duplicate": False, "member": member, "attendance": serialize(a),
            "subscription": {"plan_name": sub[1], "end_date": sub[0].end_date.isoformat(), "days_left": days_left} if sub else None,
            "warning": "Membership expires soon" if days_left is not None and days_left <= 7 else None}


@router.post("/attendance/{att_id}/check-out")
async def check_out(att_id: uuid.UUID, au: AuthUser = Depends(require_permission("attendance:update")), db: AsyncSession = Depends(get_db)):
    a = await db.get(Attendance, att_id)
    if not a:
        raise HTTPException(404, "Attendance record not found")
    a.checked_out_at = datetime.now(UTC)
    return serialize(a)


@router.get("/attendance")
async def list_attendance(
    branch_id: uuid.UUID | None = None, user_id: uuid.UUID | None = None, from_: str | None = Query(None, alias="from"), to: str | None = None,
    page: int = Query(1, ge=1), page_size: int = Query(50, ge=1, le=200), au: AuthUser = Depends(require_permission("attendance:read")), db: AsyncSession = Depends(get_db),
):
    a, b = parse_range(from_, to, 1)
    stmt = select(Attendance, User.full_name, User.phone).join(User, User.id == Attendance.user_id).where(Attendance.checked_in_at.between(a, b))
    if au.branch_id or branch_id:
        stmt = stmt.where(Attendance.branch_id == (au.branch_id or branch_id))
    if user_id:
        stmt = stmt.where(Attendance.user_id == user_id)
    total, rows = await paginate(db, stmt.order_by(Attendance.checked_in_at.desc()), page, page_size)
    return page_out([{**serialize(x), "member_name": n, "member_phone": p} for x, n, p in rows], total, page, page_size)


# ======================= bookings =======================
@router.get("/bookings")
async def admin_bookings(
    status: str | None = None, session_id: uuid.UUID | None = None, user_id: uuid.UUID | None = None, branch_id: uuid.UUID | None = None,
    page: int = Query(1, ge=1), page_size: int = Query(50, ge=1, le=200), au: AuthUser = Depends(require_permission("bookings:read")), db: AsyncSession = Depends(get_db),
):
    stmt = select(Booking, User.full_name, ClassSession).join(User, User.id == Booking.user_id).join(ClassSession, ClassSession.id == Booking.session_id)
    if status:
        stmt = stmt.where(Booking.status == status)
    if session_id:
        stmt = stmt.where(Booking.session_id == session_id)
    if user_id:
        stmt = stmt.where(Booking.user_id == user_id)
    if au.branch_id or branch_id:
        stmt = stmt.where(ClassSession.branch_id == (au.branch_id or branch_id))
    if au.role.name == "trainer":
        from app.models import Trainer
        stmt = stmt.where(ClassSession.trainer_id.in_(select(Trainer.id).where(Trainer.user_id == au.id)))
    total, rows = await paginate(db, stmt.order_by(ClassSession.starts_at.desc()), page, page_size)
    return page_out([{**serialize(b), "member_name": n, "session": serialize(s)} for b, n, s in rows], total, page, page_size)


class BookingPatch(BaseModel):
    status: str


@router.patch("/bookings/{booking_id}")
async def admin_booking_status(booking_id: uuid.UUID, body: BookingPatch, request: Request, au: AuthUser = Depends(require_permission("bookings:update")), db: AsyncSession = Depends(get_db)):
    if body.status not in ("booked", "waitlist", "cancelled", "attended", "no_show"):
        raise HTTPException(422, "Invalid status")
    b = await db.get(Booking, booking_id)
    if not b:
        raise HTTPException(404, "Booking not found")
    s = await db.get(ClassSession, b.session_id)
    if b.status == "booked" and body.status == "cancelled":
        s.booked_count = max(s.booked_count - 1, 0)
    await audit(db, request, au.id, "update", "bookings", b.id, {"status": [b.status, body.status]})
    b.status = body.status
    return serialize(b)


# ======================= payments =======================
@router.get("/payments")
async def admin_payments(
    q: str | None = None, status: str | None = None, gateway: str | None = None, user_id: uuid.UUID | None = None,
    from_: str | None = Query(None, alias="from"), to: str | None = None, page: int = Query(1, ge=1), page_size: int = Query(20, ge=1, le=200),
    au: AuthUser = Depends(require_permission("payments:read")), db: AsyncSession = Depends(get_db),
):
    stmt = pay_scope(select(Payment, User.full_name, User.email).join(User, User.id == Payment.user_id), au)
    if q:
        like = f"%{q}%"
        stmt = stmt.where(or_(User.full_name.ilike(like), User.email.ilike(like), Payment.invoice_no.ilike(like), Payment.gateway_order_id.ilike(like)))
    for col, val in ((Payment.status, status), (Payment.gateway, gateway), (Payment.user_id, user_id)):
        if val:
            stmt = stmt.where(col == val)
    if from_ or to:
        a, b = parse_range(from_, to, 3650)
        stmt = stmt.where(Payment.created_at.between(a, b))
    total, rows = await paginate(db, stmt.order_by(Payment.created_at.desc()), page, page_size)
    sub_ids = [p.subscription_id for p, _, _ in rows if p.subscription_id]
    plans = dict((await db.execute(select(Subscription.id, Plan.name).join(Plan, Plan.id == Subscription.plan_id).where(Subscription.id.in_(sub_ids)))).all()) if sub_ids else {}
    return page_out([{**serialize(p), "member_name": n, "member_email": e, "plan_name": plans.get(p.subscription_id)} for p, n, e in rows], total, page, page_size)


class RefundIn(BaseModel):
    reason: str | None = None


@router.post("/payments/{payment_id}/refund")
async def refund(payment_id: uuid.UUID, body: RefundIn, request: Request, au: AuthUser = Depends(require_permission("payments:update")), db: AsyncSession = Depends(get_db)):
    p = await db.get(Payment, payment_id)
    if not p:
        raise HTTPException(404, "Payment not found")
    if p.status != "paid":
        raise HTTPException(409, "Only paid payments can be refunded")
    real = p.gateway == "razorpay" and razorpay_enabled() and p.gateway_payment_id and not p.gateway_payment_id.startswith("pay_dev_")
    refund_id = None
    if real:
        try:
            rf = await rzp.refund_payment(p.gateway_payment_id, int(round(p.amount * 100)), {"reason": body.reason or ""})
        except rzp.GatewayError as e:
            raise HTTPException(502, f"Gateway refused refund: {e.body[:200] if e.status else 'gateway unreachable'}")
        refund_id = rf.get("id")
    p.status = "refunded"
    p.meta = {**(p.meta or {}), "refund_reason": body.reason, "refunded_by": str(au.id), "refunded_at": datetime.now(UTC).isoformat(), "refund_gateway": bool(real), "refund_id": refund_id}
    if p.subscription_id:
        s = await db.get(Subscription, p.subscription_id)
        if s:
            s.status = "cancelled"
    await audit(db, request, au.id, "refund", "payments", p.id, {"amount": float(p.amount), "reason": body.reason})
    return serialize(p)


# ======================= reports =======================
@router.get("/reports/{kind}")
async def reports(
    kind: str, from_: str | None = Query(None, alias="from"), to: str | None = None,
    au: AuthUser = Depends(require_permission("reports:read")), db: AsyncSession = Depends(get_db),
):
    a, b = parse_range(from_, to)
    rng = {"from": a.date().isoformat(), "to": b.date().isoformat()}
    if kind == "revenue":
        day = cast(Payment.created_at, Date)
        base = [Payment.status == "paid", Payment.created_at.between(a, b)]
        daily = (await db.execute(pay_scope(select(day, func.sum(Payment.amount), func.count()).where(*base).group_by(day).order_by(day), au))).all()
        by_gw = (await db.execute(pay_scope(select(Payment.gateway, func.sum(Payment.amount), func.count()).where(*base).group_by(Payment.gateway), au))).all()
        by_plan = (await db.execute(pay_scope(select(Plan.name, func.sum(Payment.amount), func.count()).join(Subscription, Subscription.id == Payment.subscription_id).join(Plan, Plan.id == Subscription.plan_id).where(*base).group_by(Plan.name).order_by(func.sum(Payment.amount).desc()), au))).all()
        refunded = (await db.execute(pay_scope(select(func.coalesce(func.sum(Payment.amount), 0)).where(Payment.status == "refunded", Payment.created_at.between(a, b)), au))).scalar_one()
        total = sum(float(r[1]) for r in daily)
        return {**rng, "total": total, "count": sum(r[2] for r in daily), "refunded": float(refunded),
                "daily": [{"date": d.isoformat(), "amount": float(s), "count": c} for d, s, c in daily],
                "by_gateway": [{"gateway": g, "amount": float(s), "count": c} for g, s, c in by_gw],
                "by_plan": [{"plan": n, "amount": float(s), "count": c} for n, s, c in by_plan]}
    if kind == "leads":
        base = [Lead.created_at.between(a, b), Lead.deleted_at.is_(None), *([Lead.branch_id == au.branch_id] if au.branch_id else [])]
        day = cast(Lead.created_at, Date)
        daily = (await db.execute(select(day, func.count()).where(*base).group_by(day).order_by(day))).all()
        by_status = (await db.execute(select(Lead.status, func.count()).where(*base).group_by(Lead.status))).all()
        by_type = (await db.execute(select(Lead.type, func.count()).where(*base).group_by(Lead.type))).all()
        src = Lead.source.op("->>")(literal_column("'utm_source'"))
        by_src = (await db.execute(select(src, func.count()).where(*base).group_by(src))).all()
        total = sum(c for _, c in by_status)
        conv = dict(by_status).get("converted", 0)
        return {**rng, "total": total, "converted": conv, "conversion_rate": round(conv / total * 100, 2) if total else 0.0,
                "daily": [{"date": d.isoformat(), "count": c} for d, c in daily],
                "by_status": [{"status": s, "count": c} for s, c in by_status], "by_type": [{"type": t, "count": c} for t, c in by_type],
                "by_source": [{"source": s or "direct", "count": c} for s, c in by_src]}
    if kind == "attendance":
        base = [Attendance.checked_in_at.between(a, b), *([Attendance.branch_id == au.branch_id] if au.branch_id else [])]
        day = cast(Attendance.checked_in_at, Date)
        daily = (await db.execute(select(day, func.count()).where(*base).group_by(day).order_by(day))).all()
        hr = func.extract("hour", func.timezone("Asia/Kolkata", Attendance.checked_in_at))
        hours = (await db.execute(select(hr, func.count()).where(*base).group_by(hr).order_by(hr))).all()
        by_branch = (await db.execute(select(Branch.name, func.count()).select_from(Attendance).join(Branch, Branch.id == Attendance.branch_id).where(*base).group_by(Branch.name))).all()
        uniq = (await db.execute(select(func.count(func.distinct(Attendance.user_id))).where(*base))).scalar_one()
        return {**rng, "total_visits": sum(c for _, c in daily), "unique_members": uniq,
                "daily": [{"date": d.isoformat(), "count": c} for d, c in daily],
                "by_hour": [{"hour": int(h), "count": c} for h, c in hours], "by_branch": [{"branch": n, "count": c} for n, c in by_branch]}
    if kind == "retention":
        today = date.today()
        sub_scope = [Subscription.branch_id == au.branch_id] if au.branch_id else []
        expired = (await db.execute(select(Subscription.user_id).where(Subscription.end_date.between(a.date(), b.date()), Subscription.status.in_(["active", "expired"]), *sub_scope))).scalars().all()
        expired_users = set(expired)
        renewed = set((await db.execute(select(Subscription.user_id).where(Subscription.user_id.in_(expired_users), Subscription.start_date > a.date(), Subscription.status.in_(["active", "expired"]), Subscription.created_at >= a))).scalars().all()) if expired_users else set()
        active = (await db.execute(select(func.count(func.distinct(Subscription.user_id))).where(Subscription.status == "active", Subscription.end_date >= today, *sub_scope))).scalar_one()
        soon = (await db.execute(select(func.count()).select_from(Subscription).where(Subscription.status == "active", Subscription.end_date.between(today, today + timedelta(days=14)), *sub_scope))).scalar_one()
        # each expired member counts once; renewed = they hold another subscription created in window
        n_exp = len(expired_users)
        return {**rng, "active_members": active, "expiring_14d": soon, "expired_in_range": n_exp, "renewed": len(renewed),
                "retention_rate": round(len(renewed) / n_exp * 100, 2) if n_exp else None,
                "churn_rate": round((n_exp - len(renewed)) / n_exp * 100, 2) if n_exp else None}
    raise HTTPException(404, "Unknown report. Use revenue, leads, attendance or retention")


# ======================= media =======================
@router.post("/media", status_code=201)
async def upload_media(
    request: Request, file: UploadFile = File(...), alt: str | None = Form(None),
    au: AuthUser = Depends(require_permission("media:create")), db: AsyncSession = Depends(get_db),
):
    mime = file.content_type or "application/octet-stream"
    if mime not in storage.ALLOWED:
        raise HTTPException(415, f"Unsupported file type. Allowed: {', '.join(sorted(storage.ALLOWED))}")
    content = await file.read(storage.MAX_BYTES + 1)
    if len(content) > storage.MAX_BYTES:
        raise HTTPException(413, "File too large (max 25MB)")
    if not content:
        raise HTTPException(422, "Empty file")
    if mime == "image/svg+xml" and not storage.svg_is_safe(content):
        raise HTTPException(422, "SVG contains scripts or unsafe elements")
    url = await storage.save_upload(file.filename or "upload", content, mime)
    m = Media(url=url, filename=file.filename or "upload", mime=mime, size=len(content), alt=alt, uploaded_by=au.id)
    db.add(m)
    await db.flush()
    await audit(db, request, au.id, "create", "media", m.id, {"filename": m.filename, "size": m.size})
    out = serialize(m)
    out["absolute_url"] = url if url.startswith("http") else settings.api_url.rstrip("/") + url
    return out


@router.get("/media")
async def list_media(q: str | None = None, mime: str | None = None, page: int = Query(1, ge=1), page_size: int = Query(40, ge=1, le=200),
                     au: AuthUser = Depends(require_permission("media:read")), db: AsyncSession = Depends(get_db)):
    stmt = select(Media)
    if q:
        stmt = stmt.where(or_(Media.filename.ilike(f"%{q}%"), Media.alt.ilike(f"%{q}%")))
    if mime:
        stmt = stmt.where(Media.mime.like(f"{mime}%"))
    stmt = stmt.order_by(Media.created_at.desc())
    total = (await db.execute(select(func.count()).select_from(stmt.order_by(None).subquery()))).scalar_one()
    rows = (await db.execute(stmt.limit(page_size).offset((page - 1) * page_size))).scalars().all()
    return page_out([serialize(m) for m in rows], total, page, page_size)


class MediaPatch(BaseModel):
    alt: str | None = None


@router.patch("/media/{media_id}")
async def patch_media(media_id: uuid.UUID, body: MediaPatch, au: AuthUser = Depends(require_permission("media:update")), db: AsyncSession = Depends(get_db)):
    m = await db.get(Media, media_id)
    if not m:
        raise HTTPException(404, "Media not found")
    m.alt = body.alt
    return serialize(m)


@router.delete("/media/{media_id}")
async def delete_media(media_id: uuid.UUID, request: Request, au: AuthUser = Depends(require_permission("media:delete")), db: AsyncSession = Depends(get_db)):
    m = await db.get(Media, media_id)
    if not m:
        raise HTTPException(404, "Media not found")
    if m.url.startswith("/uploads/"):
        (settings.upload_path / m.url.removeprefix("/uploads/")).unlink(missing_ok=True)
    await audit(db, request, au.id, "delete", "media", m.id, {"filename": m.filename})
    await db.delete(m)
    return {"ok": True}


# ======================= audit / permissions / export / revalidate / schedule =======================
@router.get("/audit-logs")
async def audit_logs(
    resource: str | None = None, action: str | None = None, user_id: uuid.UUID | None = None, q: str | None = None,
    from_: str | None = Query(None, alias="from"), to: str | None = None,
    page: int = Query(1, ge=1), page_size: int = Query(50, ge=1, le=200), au: AuthUser = Depends(require_permission("audit:read")), db: AsyncSession = Depends(get_db),
):
    stmt = select(AuditLog, User.full_name, User.email).outerjoin(User, User.id == AuditLog.user_id)
    for col, val in ((AuditLog.resource, resource), (AuditLog.action, action), (AuditLog.user_id, user_id)):
        if val:
            stmt = stmt.where(col == val)
    if q:
        stmt = stmt.where(or_(AuditLog.resource.ilike(f"%{q}%"), AuditLog.resource_id.ilike(f"%{q}%"), User.full_name.ilike(f"%{q}%")))
    if from_ or to:
        a, b = parse_range(from_, to, 3650)
        stmt = stmt.where(AuditLog.created_at.between(a, b))
    total, rows = await paginate(db, stmt.order_by(AuditLog.created_at.desc()), page, page_size)
    return page_out([{**serialize(l), "user_name": n, "user_email": e} for l, n, e in rows], total, page, page_size)


@router.get("/permissions")
async def permission_catalog(au: AuthUser = Depends(require_permission("roles:read")), db: AsyncSession = Depends(get_db)):
    roles = (await db.execute(select(Role).order_by(Role.name))).scalars().all()
    return {"resources": RESOURCES, "actions": ACTIONS, "catalog": CATALOG, "wildcard": "*",
            "roles": [serialize(r) for r in roles]}


EXPORTS = {c.path: c for c in [*CONFIGS, *EXPORT_ONLY]}
EXPORTS.update({c.path.replace("-", "_"): c for c in list(EXPORTS.values())})


@router.get("/export/{resource}.csv")
async def export_csv(resource: str, request: Request, au: AuthUser = Depends(require_permission("dashboard:read")), db: AsyncSession = Depends(get_db)):
    cfg = EXPORTS.get(resource)
    if not cfg:
        raise HTTPException(404, "Unknown resource")
    if not au.can(f"{cfg.resource}:read"):
        raise HTTPException(403, detail={"detail": "Forbidden", "required": f"{cfg.resource}:read"})
    from app.api.v1.admin.crud import base_stmt
    stmt = apply_query(cfg, base_stmt(cfg, au), dict(request.query_params)).limit(50000)
    objs = (await db.execute(stmt)).scalars().all()
    rows = await out_items(cfg, db, list(objs))
    return csv_response(rows, cfg.path)


class RevalidateIn(BaseModel):
    tags: list[str] | None = None
    paths: list[str] | None = None


@router.post("/revalidate")
async def admin_revalidate(body: RevalidateIn | None = None, au: AuthUser = Depends(require_permission("seo:update")), db: AsyncSession = Depends(get_db)):
    await cache_invalidate()
    revalidate(body.tags if body else None, body.paths if body else None)
    return {"ok": True, "target": f"{settings.frontend_url}/api/revalidate"}


class GenerateIn(BaseModel):
    days: int = Field(default=14, ge=1, le=90)
    start: date | None = None
    branch_id: uuid.UUID | None = None
    template_id: uuid.UUID | None = None


@router.post("/class-sessions/generate")
async def generate(body: GenerateIn, request: Request, au: AuthUser = Depends(require_permission("classes:create")), db: AsyncSession = Depends(get_db)):
    n = await generate_sessions(db, body.days, body.start, au.branch_id or body.branch_id, body.template_id)
    await audit(db, request, au.id, "generate", "class-sessions", None, {"days": body.days, "created": n})
    await db.commit()
    await cache_invalidate()
    revalidate(["classes"])
    return {"ok": True, "created": n, "days": body.days}


# ======================= referrals =======================
@router.get("/referrals/stats")
async def referral_stats(au: AuthUser = Depends(require_permission("referrals:read")), db: AsyncSession = Depends(get_db)):
    total, rewarded, days = (await db.execute(
        select(func.count(), func.count().filter(Referral.status == "rewarded"),
               func.coalesce(func.sum(Referral.reward_days).filter(Referral.status == "rewarded"), 0)))).one()
    top = (await db.execute(
        select(User.id, User.full_name, User.email, func.count(), func.count().filter(Referral.status == "rewarded"))
        .join(Referral, Referral.referrer_id == User.id).group_by(User.id).order_by(func.count().desc(), User.full_name).limit(10))).all()
    from app.services import referrals as svc

    return {
        "total": total, "pending": total - rewarded, "rewarded": rewarded, "reward_days_granted": int(days),
        "conversion_rate": round(rewarded / total * 100, 2) if total else 0.0,
        "reward_days_per_referral": await svc.reward_days_setting(db),
        "referee_discount_percent": await svc.discount_percent_setting(db),
        "top_referrers": [{"user_id": str(i), "name": n, "email": e, "referred": c, "rewarded": w} for i, n, e, c, w in top],
    }


@router.get("/referrals")
async def list_referrals(
    q: str | None = None, status: str | None = Query(None, pattern="^(pending|rewarded)$"), referrer_id: uuid.UUID | None = None,
    page: int = Query(1, ge=1), page_size: int = Query(20, ge=1, le=200),
    au: AuthUser = Depends(require_permission("referrals:read")), db: AsyncSession = Depends(get_db),
):
    from sqlalchemy.orm import aliased

    er, ee = aliased(User), aliased(User)
    stmt = select(Referral, er.full_name, er.email, ee.full_name, ee.email).join(er, er.id == Referral.referrer_id).join(ee, ee.id == Referral.referee_id)
    if status:
        stmt = stmt.where(Referral.status == status)
    if referrer_id:
        stmt = stmt.where(Referral.referrer_id == referrer_id)
    if q:
        like = f"%{q}%"
        stmt = stmt.where(or_(er.full_name.ilike(like), er.email.ilike(like), ee.full_name.ilike(like), ee.email.ilike(like), Referral.code_used.ilike(like)))
    total, rows = await paginate(db, stmt.order_by(Referral.created_at.desc()), page, page_size)
    items = [{**serialize(r), "referrer_name": rn, "referrer_email": re_, "referee_name": en, "referee_email": ee_} for r, rn, re_, en, ee_ in rows]
    return page_out(items, total, page, page_size)
