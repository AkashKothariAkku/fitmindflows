"""Full gym operations API: exercises, daily compliance & absence alerts, expenses & P&L,
lockers, partial balance collection, cash confirmation, loyalty, transfers, payroll, automations, biometric devices, CSV import.
"""
import csv
import io
import secrets
import uuid
from datetime import UTC, date as DateType, datetime, timedelta
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, Field
from sqlalchemy import and_, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.admin.crm import _log_activity
from app.api.v1.admin.extra import _member
from app.core.cache import cache_invalidate
from app.core.deps import AuthUser, require_permission
from app.core.security import hash_password
from app.db.session import get_db
from app.models import (
    Attendance, AutomationRule, BiometricDevice, DietPlan, Exercise, Expense,
    Lead, Locker, LockerRental, LoyaltyTransaction, Notification, Payment,
    PayrollRecord, Plan, PtPackage, Role, SiteMenu, StaffTarget, Subscription, Trainer,
    User, WorkoutPlan, DailyComplianceLog,
)
from app.services.billing import activate_subscription, invoice_number
from app.services.common import audit, normalize_phone, revalidate, serialize
from app.services.sheet_sync import sync_jaipur_gym_data

router = APIRouter(tags=["admin:operations"])

DIET_SLOTS = [
    ("morning", "Morning Meal (Breakfast)"),
    ("afternoon", "Afternoon Meal (Lunch)"),
    ("evening", "Evening Snack"),
    ("night", "Night Meal (Dinner)"),
    ("pre_workout", "Pre-Workout Meal / Supp"),
    ("post_workout", "Post-Workout Protein / Meal"),
]


async def ensure_daily_compliance_for_user(db: AsyncSession, user_id: uuid.UUID, log_date: DateType | None = None) -> list[DailyComplianceLog]:
    d = log_date or DateType.today()
    existing = (
        await db.execute(
            select(DailyComplianceLog).where(DailyComplianceLog.user_id == user_id, DailyComplianceLog.log_date == d)
        )
    ).scalars().all()
    if existing:
        return list(existing)

    items: list[DailyComplianceLog] = []
    wp = (await db.execute(select(WorkoutPlan).where(WorkoutPlan.assigned_to == user_id).order_by(WorkoutPlan.created_at.desc()))).scalars().first()
    weekday_name = d.strftime("%A").lower()
    ex_titles: list[str] = []
    if wp and isinstance(wp.days, list):
        for day_obj in wp.days:
            if isinstance(day_obj, dict) and str(day_obj.get("day", "")).lower().startswith(weekday_name[:3]):
                for ex in (day_obj.get("exercises") or []):
                    if isinstance(ex, dict) and ex.get("name"):
                        ex_titles.append(f"{ex['name']} ({ex.get('sets', 3)}x{ex.get('reps', '10-12')})")
                    elif isinstance(ex, str):
                        ex_titles.append(ex)
    if not ex_titles:
        ex_titles = ["Today's Assigned Strength Training", "Core & Cardio Finisher (15 min)"]

    for title in ex_titles[:10]:
        row = DailyComplianceLog(user_id=user_id, log_date=d, kind="exercise", slot=weekday_name, item_title=title[:200], status="pending")
        db.add(row)
        items.append(row)

    dp = (await db.execute(select(DietPlan).where(DietPlan.assigned_to == user_id).order_by(DietPlan.created_at.desc()))).scalars().first()
    slot_map: dict[str, str] = {}
    if dp and isinstance(dp.days, list) and dp.days:
        first_day = dp.days[0] if isinstance(dp.days[0], dict) else {}
        for m in (first_day.get("meals") or []):
            if isinstance(m, dict) and m.get("slot"):
                slot_map[str(m["slot"]).lower()] = str(m.get("items") or m.get("title") or "")

    for slot_key, default_lbl in DIET_SLOTS:
        title = slot_map.get(slot_key) or default_lbl
        row = DailyComplianceLog(user_id=user_id, log_date=d, kind="diet", slot=slot_key, item_title=title[:200], status="pending")
        db.add(row)
        items.append(row)

    await db.flush()
    return items


# ---- 1. Exercise Master Library & Member Assignment ----
class ExerciseIn(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    muscle_group: str = "full_body"
    equipment: str | None = None
    video_url: str | None = None
    default_sets: int = Field(default=3, ge=1, le=20)
    default_reps: str = "10-12"
    instructions: str | None = None


@router.get("/exercises")
async def list_exercises(
    muscle_group: str | None = None,
    q: str | None = None,
    au: AuthUser = Depends(require_permission("workout_plans:read")),
    db: AsyncSession = Depends(get_db),
):
    stmt = select(Exercise).where(Exercise.is_active.is_(True)).order_by(Exercise.muscle_group.asc(), Exercise.name.asc())
    if muscle_group:
        stmt = stmt.where(Exercise.muscle_group == muscle_group)
    if q:
        stmt = stmt.where(Exercise.name.ilike(f"%{q.strip()}%"))
    rows = (await db.execute(stmt)).scalars().all()
    return {"items": [serialize(r) for r in rows]}


@router.post("/exercises", status_code=201)
async def create_exercise(
    body: ExerciseIn,
    au: AuthUser = Depends(require_permission("workout_plans:create")),
    db: AsyncSession = Depends(get_db),
):
    row = Exercise(**body.model_dump())
    db.add(row)
    await db.flush()
    return serialize(row)


@router.delete("/exercises/{ex_id}")
async def delete_exercise(
    ex_id: uuid.UUID,
    au: AuthUser = Depends(require_permission("workout_plans:delete")),
    db: AsyncSession = Depends(get_db),
):
    row = await db.get(Exercise, ex_id)
    if not row:
        raise HTTPException(404, "Exercise not found")
    row.is_active = False
    await db.flush()
    return {"ok": True}


class AssignDayExercisesIn(BaseModel):
    title: str = "Custom Gym Split"
    days: list[dict]  # [{"day": "Monday", "focus": "Chest + Triceps", "exercises": [{"name": "...", "sets": 3, "reps": "10-12"}]}]


@router.post("/members/{member_id}/assign-exercises", status_code=201)
async def assign_member_exercises(
    member_id: uuid.UUID,
    body: AssignDayExercisesIn,
    au: AuthUser = Depends(require_permission("workout_plans:create")),
    db: AsyncSession = Depends(get_db),
):
    u = await _member(db, au, member_id)
    wp = WorkoutPlan(title=body.title, days=body.days, created_by=au.id, assigned_to=u.id, is_template=False)
    db.add(wp)
    await db.flush()
    db.add(Notification(user_id=u.id, title="New Workout Plan Assigned", body=f"Your coach assigned '{body.title}'. Check your daily checklist!", kind="workout", link="/account/coaching"))
    await _log_activity(db, u.id, au.id, "note", f"Assigned workout plan: {body.title}")
    return serialize(wp)


class AssignDietIn(BaseModel):
    title: str = "Daily Bodybuilding Diet"
    meals: list[dict]  # [{"slot": "morning", "items": "Oats 60g + 6 Egg Whites"}, ...]


@router.post("/members/{member_id}/assign-diet", status_code=201)
async def assign_member_diet(
    member_id: uuid.UUID,
    body: AssignDietIn,
    au: AuthUser = Depends(require_permission("diet_plans:create")),
    db: AsyncSession = Depends(get_db),
):
    u = await _member(db, au, member_id)
    dp = DietPlan(title=body.title, days=[{"day": "Daily", "meals": body.meals}], created_by=au.id, assigned_to=u.id, is_template=False)
    db.add(dp)
    await db.flush()
    db.add(Notification(user_id=u.id, title="New Diet Plan Assigned", body=f"Your 6-meal diet plan '{body.title}' is ready.", kind="diet", link="/account/coaching"))
    await _log_activity(db, u.id, au.id, "note", f"Assigned 6-slot diet plan: {body.title}")
    return serialize(dp)


# ---- 2. Daily Compliance & Absence Alerts ----
@router.get("/compliance/daily")
async def daily_compliance_overview(
    log_date: DateType | None = None,
    au: AuthUser = Depends(require_permission("crm:read")),
    db: AsyncSession = Depends(get_db),
):
    d = log_date or DateType.today()
    logs = (
        await db.execute(
            select(DailyComplianceLog, User.full_name, User.phone)
            .join(User, User.id == DailyComplianceLog.user_id)
            .where(DailyComplianceLog.log_date == d)
            .order_by(User.full_name.asc())
        )
    ).all()
    by_user: dict[str, dict] = {}
    for l, name, phone in logs:
        k = str(l.user_id)
        if k not in by_user:
            by_user[k] = {"user_id": k, "full_name": name, "phone": phone, "completed": 0, "pending": 0, "missed": 0, "items": []}
        by_user[k][l.status] = by_user[k].get(l.status, 0) + 1
        by_user[k]["items"].append(serialize(l))

    # Active members who did not check in on `d`
    from zoneinfo import ZoneInfo
    ist = ZoneInfo("Asia/Kolkata")
    start_dt = datetime.combine(d, datetime.min.time(), tzinfo=ist).astimezone(UTC)
    end_dt = datetime.combine(d, datetime.max.time(), tzinfo=ist).astimezone(UTC)
    checked_ids = set(
        (await db.execute(select(Attendance.user_id).where(Attendance.checked_in_at >= start_dt, Attendance.checked_in_at <= end_dt))).scalars().all()
    )
    active_members = (
        await db.execute(
            select(User)
            .join(Subscription, and_(Subscription.user_id == User.id, Subscription.status == "active"))
            .where(User.deleted_at.is_(None))
            .distinct()
        )
    ).scalars().all()
    absent = [
        {"user_id": str(u.id), "full_name": u.full_name, "phone": u.phone, "shift": u.shift}
        for u in active_members
        if u.id not in checked_ids
    ]
    return {"date": d.isoformat(), "compliance": list(by_user.values()), "absent_members": absent, "checked_in_count": len(checked_ids)}


@router.post("/compliance/check-missed")
async def mark_missed_and_notify(
    log_date: DateType | None = None,
    au: AuthUser = Depends(require_permission("crm:update")),
    db: AsyncSession = Depends(get_db),
):
    d = log_date or DateType.today()
    pending_rows = (
        await db.execute(select(DailyComplianceLog).where(DailyComplianceLog.log_date == d, DailyComplianceLog.status == "pending"))
    ).scalars().all()
    missed_users: set[uuid.UUID] = set()
    for r in pending_rows:
        r.status = "missed"
        missed_users.add(r.user_id)

    ov = await daily_compliance_overview(log_date=d, au=au, db=db)
    absent_count = len(ov["absent_members"])
    for ab in ov["absent_members"][:50]:
        uid = uuid.UUID(ab["user_id"])
        exists = (
            await db.execute(
                select(DailyComplianceLog.id).where(
                    DailyComplianceLog.user_id == uid, DailyComplianceLog.log_date == d, DailyComplianceLog.kind == "attendance"
                )
            )
        ).first()
        if not exists:
            db.add(DailyComplianceLog(user_id=uid, log_date=d, kind="attendance", slot="daily", item_title="Gym Attendance", status="missed", marked_by=au.id))

    if missed_users or absent_count:
        db.add(Notification(
            user_id=None,
            title=f"Daily Compliance Alert ({d})",
            body=f"{len(missed_users)} members missed exercise/diet items and {absent_count} active members were absent.",
            kind="alert",
            link="/admin/compliance",
        ))
    await db.flush()
    return {"date": d.isoformat(), "missed_items_marked": len(pending_rows), "absent_marked": absent_count}


# ---- 3. Balance Collection, Cash Confirmation, Loyalty & Transfers ----
class CollectBalanceIn(BaseModel):
    amount: float = Field(gt=0)
    method: str = "cash"
    reference: str | None = None
    notes: str | None = None


@router.post("/members/{member_id}/subscriptions/{sub_id}/collect-balance")
async def collect_balance(
    member_id: uuid.UUID,
    sub_id: uuid.UUID,
    body: CollectBalanceIn,
    request: Request,
    au: AuthUser = Depends(require_permission("payments:create")),
    db: AsyncSession = Depends(get_db),
):
    u = await _member(db, au, member_id)
    sub = (await db.execute(select(Subscription).where(Subscription.id == sub_id, Subscription.user_id == u.id))).scalars().first()
    if not sub:
        raise HTTPException(404, "Subscription not found")
    amt = Decimal(str(body.amount))
    pay = Payment(
        user_id=u.id, subscription_id=sub.id, amount=amt, gateway=body.method, status="paid",
        invoice_no=invoice_number(), gateway_payment_id=body.reference,
        meta={"balance_collection": True, "recorded_by": str(au.id), "notes": body.notes},
    )
    db.add(pay)
    sub.amount_paid = (sub.amount_paid or Decimal("0")) + amt
    pts = int(amt // 100)
    if pts > 0:
        u.loyalty_points = (u.loyalty_points or 0) + pts
        db.add(LoyaltyTransaction(user_id=u.id, points=pts, reason=f"Payment {pay.invoice_no}", ref_id=str(pay.id)))
    await db.flush()
    await _log_activity(db, u.id, au.id, "renewal", f"Collected balance ₹{amt} via {body.method} ({pay.invoice_no})")
    await audit(db, request, au.id, "collect_balance", "subscriptions", sub.id, {"amount": float(amt)})
    total_fee = sub.total_fee if sub.total_fee is not None else sub.amount_paid
    return {"payment": serialize(pay), "amount_paid": float(sub.amount_paid), "balance_due": float(max(total_fee - sub.amount_paid, Decimal("0")))}


@router.post("/payments/{payment_id}/confirm-cash")
async def confirm_cash_payment(
    payment_id: uuid.UUID,
    request: Request,
    au: AuthUser = Depends(require_permission("payments:create")),
    db: AsyncSession = Depends(get_db),
):
    pay = await db.get(Payment, payment_id)
    if not pay:
        raise HTTPException(404, "Payment not found")
    if pay.status == "paid":
        return {"ok": True, "payment": serialize(pay)}
    pay.status = "paid"
    if pay.subscription_id:
        sub = await db.get(Subscription, pay.subscription_id)
        if sub:
            plan = await db.get(Plan, sub.plan_id)
            sub.amount_paid = (sub.amount_paid or Decimal("0")) + pay.amount
            if plan:
                await activate_subscription(db, sub, plan)
    await db.flush()
    await audit(db, request, au.id, "confirm_cash", "payments", pay.id)
    return {"ok": True, "payment": serialize(pay)}


class LoyaltyIn(BaseModel):
    points: int
    reason: str = Field(min_length=1, max_length=200)


@router.post("/members/{member_id}/loyalty", status_code=201)
async def adjust_loyalty(
    member_id: uuid.UUID,
    body: LoyaltyIn,
    au: AuthUser = Depends(require_permission("crm:update")),
    db: AsyncSession = Depends(get_db),
):
    u = await _member(db, au, member_id)
    if (u.loyalty_points or 0) + body.points < 0:
        raise HTTPException(409, "Insufficient loyalty points")
    u.loyalty_points = (u.loyalty_points or 0) + body.points
    tx = LoyaltyTransaction(user_id=u.id, points=body.points, reason=body.reason)
    db.add(tx)
    await db.flush()
    return {"loyalty_points": u.loyalty_points, "transaction": serialize(tx)}


class TransferIn(BaseModel):
    target_branch_id: uuid.UUID | None = None
    target_member_id: uuid.UUID | None = None
    subscription_id: uuid.UUID | None = None


@router.post("/members/{member_id}/transfer")
async def transfer_member_or_sub(
    member_id: uuid.UUID,
    body: TransferIn,
    request: Request,
    au: AuthUser = Depends(require_permission("members:update")),
    db: AsyncSession = Depends(get_db),
):
    u = await _member(db, au, member_id)
    if body.target_branch_id:
        u.branch_id = body.target_branch_id
        await _log_activity(db, u.id, au.id, "note", f"Transferred member to branch {body.target_branch_id}")
    if body.target_member_id and body.subscription_id:
        sub = (await db.execute(select(Subscription).where(Subscription.id == body.subscription_id, Subscription.user_id == u.id))).scalars().first()
        if not sub:
            raise HTTPException(404, "Subscription not found")
        sub.user_id = body.target_member_id
        await _log_activity(db, u.id, au.id, "note", f"Transferred subscription to member {body.target_member_id}")
    await db.flush()
    await audit(db, request, au.id, "transfer", "members", u.id)
    return {"ok": True}


# ---- 4. Expenses & Profit/Loss ----
class ExpenseIn(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    category: str = "general"
    amount: float = Field(gt=0)
    payment_method: str = "cash"
    expense_date: DateType | None = None
    notes: str | None = None


@router.get("/expenses")
async def list_expenses(
    au: AuthUser = Depends(require_permission("reports:read")),
    db: AsyncSession = Depends(get_db),
):
    rows = (await db.execute(select(Expense).order_by(Expense.expense_date.desc(), Expense.created_at.desc()).limit(200))).scalars().all()
    total_exp = sum(float(r.amount) for r in rows)
    total_rev = float((await db.execute(select(func.coalesce(func.sum(Payment.amount), 0)).where(Payment.status == "paid"))).scalar_one())
    return {"items": [serialize(r) for r in rows], "summary": {"total_expenses": total_exp, "total_revenue": total_rev, "net_profit": total_rev - total_exp}}


@router.post("/expenses", status_code=201)
async def create_expense(
    body: ExpenseIn,
    au: AuthUser = Depends(require_permission("payments:create")),
    db: AsyncSession = Depends(get_db),
):
    row = Expense(
        title=body.title.strip(), category=body.category, amount=Decimal(str(body.amount)),
        payment_method=body.payment_method, expense_date=body.expense_date or DateType.today(),
        branch_id=au.branch_id, notes=body.notes, recorded_by=au.id,
    )
    db.add(row)
    await db.flush()
    return serialize(row)


@router.delete("/expenses/{exp_id}")
async def delete_expense(
    exp_id: uuid.UUID,
    au: AuthUser = Depends(require_permission("payments:manage")),
    db: AsyncSession = Depends(get_db),
):
    row = await db.get(Expense, exp_id)
    if not row:
        raise HTTPException(404, "Expense not found")
    await db.delete(row)
    return {"ok": True}


# ---- 5. Lockers & Rentals ----
class LockerIn(BaseModel):
    number: str = Field(min_length=1, max_length=30)
    size: str = "standard"


class LockerRentIn(BaseModel):
    user_id: uuid.UUID
    starts_on: DateType | None = None
    ends_on: DateType
    fee: float = Field(ge=0)
    amount_paid: float = Field(ge=0)


@router.get("/lockers")
async def list_lockers(
    au: AuthUser = Depends(require_permission("members:read")),
    db: AsyncSession = Depends(get_db),
):
    lockers = (await db.execute(select(Locker).order_by(Locker.number.asc()))).scalars().all()
    rentals = {
        r.locker_id: (r, uname)
        for r, uname in (
            await db.execute(
                select(LockerRental, User.full_name)
                .join(User, User.id == LockerRental.user_id)
                .where(LockerRental.status == "active")
            )
        ).all()
    }
    items = []
    for l in lockers:
        r_info = rentals.get(l.id)
        items.append({
            **serialize(l),
            "rental": ({**serialize(r_info[0]), "member_name": r_info[1]} if r_info else None),
        })
    return {
        "items": items,
        "counts": {
            "total": len(lockers),
            "vacant": sum(1 for l in lockers if l.status == "vacant"),
            "occupied": sum(1 for l in lockers if l.status == "occupied"),
            "maintenance": sum(1 for l in lockers if l.status == "maintenance"),
        },
    }


@router.post("/lockers", status_code=201)
async def create_locker(
    body: LockerIn,
    au: AuthUser = Depends(require_permission("branches:update")),
    db: AsyncSession = Depends(get_db),
):
    l = Locker(number=body.number.strip(), size=body.size, status="vacant", branch_id=au.branch_id)
    db.add(l)
    await db.flush()
    return serialize(l)


@router.post("/lockers/{locker_id}/rent", status_code=201)
async def rent_locker(
    locker_id: uuid.UUID,
    body: LockerRentIn,
    au: AuthUser = Depends(require_permission("memberships:create")),
    db: AsyncSession = Depends(get_db),
):
    l = await db.get(Locker, locker_id)
    if not l:
        raise HTTPException(404, "Locker not found")
    if l.status != "vacant":
        raise HTTPException(409, f"Locker is {l.status}")
    l.status = "occupied"
    rental = LockerRental(
        locker_id=l.id, user_id=body.user_id, starts_on=body.starts_on or DateType.today(),
        ends_on=body.ends_on, fee=Decimal(str(body.fee)), amount_paid=Decimal(str(body.amount_paid)), status="active",
    )
    db.add(rental)
    await db.flush()
    return serialize(rental)


@router.post("/lockers/{locker_id}/return")
async def return_locker(
    locker_id: uuid.UUID,
    au: AuthUser = Depends(require_permission("memberships:update")),
    db: AsyncSession = Depends(get_db),
):
    l = await db.get(Locker, locker_id)
    if not l:
        raise HTTPException(404, "Locker not found")
    l.status = "vacant"
    active = (await db.execute(select(LockerRental).where(LockerRental.locker_id == l.id, LockerRental.status == "active"))).scalars().all()
    for r in active:
        r.status = "returned"
    await db.flush()
    return {"ok": True}


# ---- 6. Staff Targets & Payroll ----
class TargetIn(BaseModel):
    user_id: uuid.UUID
    month: str
    leads_target: int = 20
    sales_target: int = 10
    pt_target: int = 5
    commission_per_session: float = 0


class PayrollGenIn(BaseModel):
    user_id: uuid.UUID
    month: str
    base_salary: float = Field(ge=0)
    deductions: float = Field(default=0, ge=0)
    notes: str | None = None


@router.get("/payroll")
async def list_payroll(
    au: AuthUser = Depends(require_permission("reports:read")),
    db: AsyncSession = Depends(get_db),
):
    targets = (await db.execute(select(StaffTarget, User.full_name).join(User, User.id == StaffTarget.user_id))).all()
    records = (await db.execute(select(PayrollRecord, User.full_name).join(User, User.id == PayrollRecord.user_id).order_by(PayrollRecord.month.desc()))).all()
    return {
        "targets": [{**serialize(t), "staff_name": n} for t, n in targets],
        "records": [{**serialize(r), "staff_name": n} for r, n in records],
    }


@router.post("/payroll/targets", status_code=201)
async def upsert_staff_target(
    body: TargetIn,
    au: AuthUser = Depends(require_permission("users:update")),
    db: AsyncSession = Depends(get_db),
):
    t = StaffTarget(**body.model_dump())
    db.add(t)
    await db.flush()
    return serialize(t)


@router.post("/payroll/generate", status_code=201)
async def generate_payroll(
    body: PayrollGenIn,
    au: AuthUser = Depends(require_permission("payments:manage")),
    db: AsyncSession = Depends(get_db),
):
    tgt = (await db.execute(select(StaffTarget).where(StaffTarget.user_id == body.user_id, StaffTarget.month == body.month))).scalars().first()
    tr = (await db.execute(select(Trainer).where(Trainer.user_id == body.user_id))).scalars().first()
    sessions = 0
    if tr:
        sessions = int((await db.execute(select(func.coalesce(func.sum(PtPackage.sessions_used), 0)).where(PtPackage.trainer_id == tr.id))).scalar_one())
    comm_rate = Decimal(str(tgt.commission_per_session)) if tgt else Decimal("0")
    comm = comm_rate * sessions
    base = Decimal(str(body.base_salary))
    ded = Decimal(str(body.deductions))
    net = max(base + comm - ded, Decimal("0"))
    rec = PayrollRecord(
        user_id=body.user_id, month=body.month, base_salary=base,
        commission_amount=comm, deductions=ded, net_pay=net, status="draft", notes=body.notes,
    )
    db.add(rec)
    await db.flush()
    return serialize(rec)


@router.patch("/payroll/{rec_id}")
async def mark_payroll_paid(
    rec_id: uuid.UUID,
    au: AuthUser = Depends(require_permission("payments:manage")),
    db: AsyncSession = Depends(get_db),
):
    rec = await db.get(PayrollRecord, rec_id)
    if not rec:
        raise HTTPException(404, "Payroll record not found")
    rec.status = "paid"
    await db.flush()
    return serialize(rec)


# ---- 7. Automations, Biometric Devices, Attendance Heatmap & CSV Import ----
@router.get("/automations")
async def list_automations(
    au: AuthUser = Depends(require_permission("crm:read")),
    db: AsyncSession = Depends(get_db),
):
    rows = (await db.execute(select(AutomationRule).order_by(AutomationRule.name.asc()))).scalars().all()
    return {"items": [serialize(r) for r in rows]}


@router.patch("/automations/{rule_id}")
async def toggle_automation(
    rule_id: uuid.UUID,
    is_active: bool,
    au: AuthUser = Depends(require_permission("crm:update")),
    db: AsyncSession = Depends(get_db),
):
    r = await db.get(AutomationRule, rule_id)
    if not r:
        raise HTTPException(404, "Rule not found")
    r.is_active = is_active
    await db.flush()
    return serialize(r)


@router.post("/automations/run-now")
async def run_automations_now(
    au: AuthUser = Depends(require_permission("crm:update")),
    db: AsyncSession = Depends(get_db),
):
    rules = (await db.execute(select(AutomationRule).where(AutomationRule.is_active.is_(True)))).scalars().all()
    now = datetime.now(UTC)
    for r in rules:
        r.last_run_at = now
        r.runs_count = (r.runs_count or 0) + 1
    await mark_missed_and_notify(log_date=DateType.today(), au=au, db=db)
    await db.flush()
    return {"ok": True, "rules_executed": len(rules)}


class BiometricIn(BaseModel):
    name: str
    brand: str = "ZKTeco"
    device_ip: str | None = None
    serial_no: str | None = None


@router.get("/biometric-devices")
async def list_biometric_devices(
    au: AuthUser = Depends(require_permission("attendance:read")),
    db: AsyncSession = Depends(get_db),
):
    rows = (await db.execute(select(BiometricDevice).order_by(BiometricDevice.created_at.desc()))).scalars().all()
    return {"items": [serialize(r) for r in rows]}


@router.post("/biometric-devices", status_code=201)
async def create_biometric_device(
    body: BiometricIn,
    au: AuthUser = Depends(require_permission("attendance:manage")),
    db: AsyncSession = Depends(get_db),
):
    d = BiometricDevice(**body.model_dump(), branch_id=au.branch_id)
    db.add(d)
    await db.flush()
    return serialize(d)


@router.get("/attendance/heatmap")
async def attendance_heatmap(
    days: int = Query(30, ge=7, le=180),
    au: AuthUser = Depends(require_permission("reports:read")),
    db: AsyncSession = Depends(get_db),
):
    since = datetime.now(UTC) - timedelta(days=days)
    rows = (await db.execute(select(Attendance.checked_in_at).where(Attendance.checked_in_at >= since))).scalars().all()
    buckets: dict[str, int] = {}
    for dt_val in rows:
        key = f"{dt_val.strftime('%a')}-{dt_val.hour:02d}"
        buckets[key] = buckets.get(key, 0) + 1
    return {"days": days, "total_visits": len(rows), "buckets": buckets}


class CsvImportIn(BaseModel):
    kind: str = "leads"  # leads | members
    csv_text: str = Field(min_length=5)


@router.post("/crm/import-csv")
async def import_csv_data(
    body: CsvImportIn,
    au: AuthUser = Depends(require_permission("crm:create")),
    db: AsyncSession = Depends(get_db),
):
    reader = csv.DictReader(io.StringIO(body.csv_text.strip()))
    created = 0
    role = (await db.execute(select(Role).where(Role.name == "member"))).scalars().first()
    for row in reader:
        name = (row.get("name") or row.get("full_name") or "").strip()
        phone = normalize_phone(row.get("phone") or row.get("contact") or "")
        email = (row.get("email") or "").strip().lower() or None
        if not name:
            continue
        if body.kind == "leads":
            db.add(Lead(type="walkin", name=name, phone=phone, email=email, branch_id=au.branch_id, status="new", message=row.get("notes") or row.get("remark")))
            created += 1
        elif body.kind == "members" and (phone or email):
            e = email or f"{phone.lstrip('+')}@walkin.fitmindflows.local"
            exists = (await db.execute(select(User.id).where((User.email == e) | (User.phone == phone if phone else False)))).first()
            if not exists and role:
                db.add(User(full_name=name, phone=phone, email=e, role_id=role.id, branch_id=au.branch_id, password_hash=hash_password(secrets.token_urlsafe(10))))
                created += 1
    await db.flush()
    return {"ok": True, "imported": created}


@router.post("/crm/sync-sheet")
async def trigger_sheet_sync(
    au: AuthUser = Depends(require_permission("crm:manage")),
    db: AsyncSession = Depends(get_db),
):
    return await sync_jaipur_gym_data(db)


# ---- 8. Admin-Managed Site Menus (Header & Footer) ----
class SiteMenuIn(BaseModel):
    location: str = "header"
    label: str = Field(min_length=1, max_length=80)
    href: str = Field(min_length=1, max_length=300)
    badge_text: str | None = None
    sort_order: int = 0
    is_visible: bool = True
    open_in_new_tab: bool = False


class SiteMenuPatch(BaseModel):
    location: str | None = None
    label: str | None = None
    href: str | None = None
    badge_text: str | None = None
    sort_order: int | None = None
    is_visible: bool | None = None
    open_in_new_tab: bool | None = None


@router.get("/site-menus")
async def list_site_menus(
    au: AuthUser = Depends(require_permission("settings:read")),
    db: AsyncSession = Depends(get_db),
):
    rows = (await db.execute(select(SiteMenu).order_by(SiteMenu.location.asc(), SiteMenu.sort_order.asc(), SiteMenu.label.asc()))).scalars().all()
    return {"items": [serialize(r) for r in rows]}


@router.post("/site-menus", status_code=201)
async def create_site_menu(
    body: SiteMenuIn,
    au: AuthUser = Depends(require_permission("settings:update")),
    db: AsyncSession = Depends(get_db),
):
    row = SiteMenu(**body.model_dump())
    db.add(row)
    await db.flush()
    await cache_invalidate()
    revalidate(["settings"])
    return serialize(row)


@router.patch("/site-menus/{menu_id}")
async def update_site_menu(
    menu_id: uuid.UUID,
    body: SiteMenuPatch,
    au: AuthUser = Depends(require_permission("settings:update")),
    db: AsyncSession = Depends(get_db),
):
    row = await db.get(SiteMenu, menu_id)
    if not row:
        raise HTTPException(404, "Menu item not found")
    for k, v in body.model_dump(exclude_unset=True).items():
        setattr(row, k, v)
    await db.flush()
    await cache_invalidate()
    revalidate(["settings"])
    return serialize(row)


@router.delete("/site-menus/{menu_id}")
async def delete_site_menu(
    menu_id: uuid.UUID,
    au: AuthUser = Depends(require_permission("settings:update")),
    db: AsyncSession = Depends(get_db),
):
    row = await db.get(SiteMenu, menu_id)
    if not row:
        raise HTTPException(404, "Menu item not found")
    await db.delete(row)
    await cache_invalidate()
    revalidate(["settings"])
    return {"ok": True}
