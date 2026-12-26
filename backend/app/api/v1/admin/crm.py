"""Bodybuilding Gym CRM endpoints: customer 360 profile, activity timeline, BCA measurements,
strength PRs, PT packages, coach check-ins, subscription freeze/unfreeze, and retention/renewal radar.
"""
import uuid
from datetime import UTC, date as DateType, datetime, timedelta
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, Field
from sqlalchemy import and_, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.admin.extra import _member
from app.core.deps import AuthUser, require_permission
from app.db.session import get_db
from app.models import (
    Attendance, CoachCheckin, Lead, MemberActivity, MemberCrmProfile, Plan,
    ProgressLog, PtPackage, StrengthPr, Subscription, Trainer, User,
)
from app.services.common import audit, serialize

router = APIRouter(tags=["admin:crm"])

GOALS = {"bulking", "cutting", "recomp", "contest_prep", "powerlifting", "general_fitness"}
EXPERIENCE = {"beginner", "intermediate", "advanced", "competitive"}
ACTIVITY_KINDS = {"note", "call", "whatsapp", "email", "check_in_review", "freeze", "renewal", "pt_session", "waiver"}


async def _log_activity(
    db: AsyncSession,
    user_id: uuid.UUID,
    actor_id: uuid.UUID | None,
    kind: str,
    summary: str,
    details: str | None = None,
    meta: dict | None = None,
) -> MemberActivity:
    act = MemberActivity(
        user_id=user_id,
        actor_id=actor_id,
        kind=kind,
        summary=summary[:300],
        details=details,
        meta=meta or {},
    )
    db.add(act)
    await db.flush()
    return act


# ---- 1. Member CRM Profile (Goals, PAR-Q, Waiver, Injuries, Coach, Tags) ----
class CrmProfileIn(BaseModel):
    goal: str | None = None
    experience_level: str | None = None
    training_split: str | None = None
    height_cm: float | None = None
    target_weight_kg: float | None = None
    target_body_fat: float | None = None
    assigned_trainer_id: uuid.UUID | None = None
    tags: list[str] | None = None
    parq_completed: bool | None = None
    sign_waiver: bool | None = None
    injuries: str | None = None
    medical_conditions: str | None = None
    supplement_stack: str | None = None
    notes: str | None = None


@router.patch("/members/{member_id}/crm-profile")
async def upsert_crm_profile(
    member_id: uuid.UUID,
    body: CrmProfileIn,
    request: Request,
    au: AuthUser = Depends(require_permission("crm:update")),
    db: AsyncSession = Depends(get_db),
):
    u = await _member(db, au, member_id)
    data = body.model_dump(exclude_unset=True)
    if data.get("goal") and data["goal"] not in GOALS:
        raise HTTPException(422, f"goal must be one of {sorted(GOALS)}")
    if data.get("experience_level") and data["experience_level"] not in EXPERIENCE:
        raise HTTPException(422, f"experience_level must be one of {sorted(EXPERIENCE)}")

    prof = (await db.execute(select(MemberCrmProfile).where(MemberCrmProfile.user_id == u.id))).scalars().first()
    if not prof:
        prof = MemberCrmProfile(user_id=u.id)
        db.add(prof)

    sign_waiver = data.pop("sign_waiver", None)
    if sign_waiver is True and not prof.waiver_signed_at:
        prof.waiver_signed_at = datetime.now(UTC)
        prof.parq_completed = True
        await _log_activity(db, u.id, au.id, "waiver", "PAR-Q & Liability Waiver signed")
    elif sign_waiver is False:
        prof.waiver_signed_at = None

    prev_trainer = prof.assigned_trainer_id
    for k, v in data.items():
        setattr(prof, k, v)
    await db.flush()

    if "assigned_trainer_id" in data and data["assigned_trainer_id"] != prev_trainer and data["assigned_trainer_id"]:
        tr = (await db.execute(select(Trainer).where(Trainer.id == data["assigned_trainer_id"]))).scalars().first()
        await _log_activity(db, u.id, au.id, "note", f"Assigned coach: {tr.name if tr else data['assigned_trainer_id']}")

    await audit(db, request, au.id, "update", "member_crm_profiles", prof.id)
    return serialize(prof)


# ---- 2. Unified Activity & Communication Timeline ----
class ActivityIn(BaseModel):
    kind: str = "note"
    summary: str = Field(min_length=1, max_length=300)
    details: str | None = None


@router.get("/members/{member_id}/activities")
async def list_activities(
    member_id: uuid.UUID,
    au: AuthUser = Depends(require_permission("crm:read")),
    db: AsyncSession = Depends(get_db),
):
    u = await _member(db, au, member_id)
    rows = (
        await db.execute(
            select(MemberActivity, User.full_name)
            .outerjoin(User, User.id == MemberActivity.actor_id)
            .where(MemberActivity.user_id == u.id)
            .order_by(MemberActivity.created_at.desc())
            .limit(100)
        )
    ).all()
    return {"items": [{**serialize(a), "actor_name": name} for a, name in rows]}


@router.post("/members/{member_id}/activities", status_code=201)
async def create_activity(
    member_id: uuid.UUID,
    body: ActivityIn,
    au: AuthUser = Depends(require_permission("crm:create")),
    db: AsyncSession = Depends(get_db),
):
    u = await _member(db, au, member_id)
    if body.kind not in ACTIVITY_KINDS:
        raise HTTPException(422, f"kind must be one of {sorted(ACTIVITY_KINDS)}")
    act = await _log_activity(db, u.id, au.id, body.kind, body.summary.strip(), body.details)
    return {**serialize(act), "actor_name": au.user.full_name}


# ---- 3. Bodybuilding BCA & Body Measurements ----
class MeasurementIn(BaseModel):
    date: DateType | None = None
    weight_kg: float | None = None
    body_fat: float | None = None
    muscle_mass_kg: float | None = None
    bmr_kcal: int | None = None
    visceral_fat: float | None = None
    chest: float | None = None
    shoulders: float | None = None
    waist: float | None = None
    hips: float | None = None
    arms: float | None = None
    arms_left: float | None = None
    arms_right: float | None = None
    forearms: float | None = None
    thighs: float | None = None
    thighs_left: float | None = None
    thighs_right: float | None = None
    calves: float | None = None
    notes: str | None = None
    photos: list[str] = []


@router.get("/members/{member_id}/measurements")
async def list_measurements(
    member_id: uuid.UUID,
    au: AuthUser = Depends(require_permission("members:read")),
    db: AsyncSession = Depends(get_db),
):
    u = await _member(db, au, member_id)
    rows = (await db.execute(select(ProgressLog).where(ProgressLog.user_id == u.id).order_by(ProgressLog.date.desc()).limit(50))).scalars().all()
    return {"items": [serialize(r) for r in rows]}


@router.post("/members/{member_id}/measurements", status_code=201)
async def add_measurement(
    member_id: uuid.UUID,
    body: MeasurementIn,
    request: Request,
    au: AuthUser = Depends(require_permission("crm:update")),
    db: AsyncSession = Depends(get_db),
):
    u = await _member(db, au, member_id)
    data = body.model_dump()
    data["date"] = data["date"] or DateType.today()
    row = ProgressLog(user_id=u.id, **data)
    db.add(row)
    await db.flush()
    parts = [f"{row.weight_kg}kg" if row.weight_kg else None, f"{row.body_fat}% BF" if row.body_fat else None, f"{row.muscle_mass_kg}kg SMM" if row.muscle_mass_kg else None]
    summary = "Logged BCA / measurements" + (f" ({', '.join(p for p in parts if p)})" if any(parts) else "")
    await _log_activity(db, u.id, au.id, "check_in_review", summary)
    await audit(db, request, au.id, "create", "progress_logs", row.id)
    return serialize(row)


# ---- 4. Strength & PR Tracker ----
class PrIn(BaseModel):
    exercise: str = Field(min_length=1, max_length=120)
    weight_kg: float = Field(gt=0)
    reps: int = Field(default=1, ge=1, le=100)
    recorded_at: DateType | None = None
    notes: str | None = None


@router.get("/members/{member_id}/prs")
async def list_prs(
    member_id: uuid.UUID,
    au: AuthUser = Depends(require_permission("members:read")),
    db: AsyncSession = Depends(get_db),
):
    u = await _member(db, au, member_id)
    rows = (await db.execute(select(StrengthPr).where(StrengthPr.user_id == u.id).order_by(StrengthPr.recorded_at.desc(), StrengthPr.created_at.desc()).limit(100))).scalars().all()
    return {"items": [serialize(r) for r in rows]}


@router.post("/members/{member_id}/prs", status_code=201)
async def add_pr(
    member_id: uuid.UUID,
    body: PrIn,
    au: AuthUser = Depends(require_permission("crm:update")),
    db: AsyncSession = Depends(get_db),
):
    u = await _member(db, au, member_id)
    est_1rm = round(body.weight_kg * (1 + body.reps / 30), 2) if body.reps > 1 else round(body.weight_kg, 2)
    row = StrengthPr(
        user_id=u.id,
        exercise=body.exercise.strip(),
        weight_kg=body.weight_kg,
        reps=body.reps,
        estimated_1rm=est_1rm,
        recorded_at=body.recorded_at or DateType.today(),
        notes=body.notes,
    )
    db.add(row)
    await db.flush()
    await _log_activity(db, u.id, au.id, "note", f"New PR: {row.exercise} {row.weight_kg}kg x {row.reps} (e1RM {est_1rm}kg)")
    return serialize(row)


# ---- 5. Personal Training (PT) Packages & Session Credits ----
class PtPackageIn(BaseModel):
    user_id: uuid.UUID
    trainer_id: uuid.UUID | None = None
    branch_id: uuid.UUID | None = None
    title: str = Field(min_length=1, max_length=200)
    sessions_total: int = Field(ge=1, le=500)
    price: float = Field(default=0, ge=0)
    starts_on: DateType | None = None
    expires_on: DateType | None = None
    notes: str | None = None


@router.get("/pt-packages")
async def list_pt_packages(
    user_id: uuid.UUID | None = None,
    trainer_id: uuid.UUID | None = None,
    status: str | None = None,
    au: AuthUser = Depends(require_permission("pt_packages:read")),
    db: AsyncSession = Depends(get_db),
):
    stmt = (
        select(PtPackage, User.full_name, Trainer.name)
        .join(User, User.id == PtPackage.user_id)
        .outerjoin(Trainer, Trainer.id == PtPackage.trainer_id)
        .order_by(PtPackage.created_at.desc())
    )
    if user_id:
        stmt = stmt.where(PtPackage.user_id == user_id)
    if trainer_id:
        stmt = stmt.where(PtPackage.trainer_id == trainer_id)
    if status:
        stmt = stmt.where(PtPackage.status == status)
    if au.branch_id:
        stmt = stmt.where(or_(PtPackage.branch_id == au.branch_id, PtPackage.branch_id.is_(None)))
    rows = (await db.execute(stmt.limit(100))).all()
    return {
        "items": [
            {
                **serialize(p),
                "member_name": m_name,
                "trainer_name": t_name,
                "sessions_left": max(p.sessions_total - p.sessions_used, 0),
            }
            for p, m_name, t_name in rows
        ]
    }


@router.post("/pt-packages", status_code=201)
async def create_pt_package(
    body: PtPackageIn,
    request: Request,
    au: AuthUser = Depends(require_permission("pt_packages:create")),
    db: AsyncSession = Depends(get_db),
):
    u = await _member(db, au, body.user_id)
    pkg = PtPackage(
        user_id=u.id,
        trainer_id=body.trainer_id,
        branch_id=body.branch_id or u.branch_id or au.branch_id,
        title=body.title.strip(),
        sessions_total=body.sessions_total,
        sessions_used=0,
        price=Decimal(str(body.price)),
        status="active",
        starts_on=body.starts_on or DateType.today(),
        expires_on=body.expires_on,
        notes=body.notes,
    )
    db.add(pkg)
    await db.flush()
    await _log_activity(db, u.id, au.id, "pt_session", f"Added PT package: {pkg.title} ({pkg.sessions_total} sessions)")
    await audit(db, request, au.id, "create", "pt_packages", pkg.id)
    return {**serialize(pkg), "sessions_left": pkg.sessions_total}


@router.post("/pt-packages/{pkg_id}/use-session")
async def use_pt_session(
    pkg_id: uuid.UUID,
    notes: str | None = None,
    au: AuthUser = Depends(require_permission("pt_packages:update")),
    db: AsyncSession = Depends(get_db),
):
    pkg = (await db.execute(select(PtPackage).where(PtPackage.id == pkg_id))).scalars().first()
    if not pkg:
        raise HTTPException(404, "PT package not found")
    if pkg.status != "active":
        raise HTTPException(409, f"PT package is {pkg.status}")
    if pkg.sessions_used >= pkg.sessions_total:
        raise HTTPException(409, "All sessions in this PT package have been used")
    pkg.sessions_used += 1
    if pkg.sessions_used >= pkg.sessions_total:
        pkg.status = "completed"
    await db.flush()
    await _log_activity(
        db,
        pkg.user_id,
        au.id,
        "pt_session",
        f"PT session completed ({pkg.sessions_used}/{pkg.sessions_total}) - {pkg.title}",
        details=notes,
    )
    return {**serialize(pkg), "sessions_left": max(pkg.sessions_total - pkg.sessions_used, 0)}


# ---- 6. Weekly Coach Check-ins ----
class CheckinIn(BaseModel):
    user_id: uuid.UUID
    trainer_id: uuid.UUID | None = None
    checkin_date: DateType | None = None
    weight_kg: float | None = None
    adherence_diet: int | None = Field(default=None, ge=1, le=10)
    adherence_training: int | None = Field(default=None, ge=1, le=10)
    sleep_hours: float | None = Field(default=None, ge=0, le=24)
    energy_level: int | None = Field(default=None, ge=1, le=10)
    soreness_level: int | None = Field(default=None, ge=1, le=10)
    client_notes: str | None = None


class CheckinReviewIn(BaseModel):
    coach_feedback: str | None = None
    macro_adjustments: str | None = None
    status: str = "reviewed"


@router.get("/coach-checkins")
async def list_coach_checkins(
    user_id: uuid.UUID | None = None,
    status: str | None = None,
    au: AuthUser = Depends(require_permission("crm:read")),
    db: AsyncSession = Depends(get_db),
):
    stmt = (
        select(CoachCheckin, User.full_name, Trainer.name)
        .join(User, User.id == CoachCheckin.user_id)
        .outerjoin(Trainer, Trainer.id == CoachCheckin.trainer_id)
        .order_by(CoachCheckin.checkin_date.desc(), CoachCheckin.created_at.desc())
    )
    if user_id:
        stmt = stmt.where(CoachCheckin.user_id == user_id)
    if status:
        stmt = stmt.where(CoachCheckin.status == status)
    rows = (await db.execute(stmt.limit(100))).all()
    return {"items": [{**serialize(c), "member_name": m_name, "trainer_name": t_name} for c, m_name, t_name in rows]}


@router.post("/coach-checkins", status_code=201)
async def create_coach_checkin(
    body: CheckinIn,
    au: AuthUser = Depends(require_permission("crm:update")),
    db: AsyncSession = Depends(get_db),
):
    u = await _member(db, au, body.user_id)
    row = CoachCheckin(
        user_id=u.id,
        trainer_id=body.trainer_id,
        checkin_date=body.checkin_date or DateType.today(),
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


@router.patch("/coach-checkins/{checkin_id}")
async def review_coach_checkin(
    checkin_id: uuid.UUID,
    body: CheckinReviewIn,
    au: AuthUser = Depends(require_permission("crm:update")),
    db: AsyncSession = Depends(get_db),
):
    row = (await db.execute(select(CoachCheckin).where(CoachCheckin.id == checkin_id))).scalars().first()
    if not row:
        raise HTTPException(404, "Check-in not found")
    if body.status not in ("pending", "reviewed"):
        raise HTTPException(422, "status must be pending or reviewed")
    if body.coach_feedback is not None:
        row.coach_feedback = body.coach_feedback
    if body.macro_adjustments is not None:
        row.macro_adjustments = body.macro_adjustments
    row.status = body.status
    await db.flush()
    await _log_activity(db, row.user_id, au.id, "check_in_review", f"Coach reviewed check-in ({row.checkin_date})", details=body.coach_feedback)
    return serialize(row)


# ---- 7. Membership Freeze / Unfreeze ----
class FreezeIn(BaseModel):
    days: int = Field(ge=1, le=180)
    reason: str | None = None


@router.post("/members/{member_id}/subscriptions/{sub_id}/freeze")
async def freeze_subscription(
    member_id: uuid.UUID,
    sub_id: uuid.UUID,
    body: FreezeIn,
    request: Request,
    au: AuthUser = Depends(require_permission("memberships:update")),
    db: AsyncSession = Depends(get_db),
):
    u = await _member(db, au, member_id)
    sub = (await db.execute(select(Subscription).where(Subscription.id == sub_id, Subscription.user_id == u.id))).scalars().first()
    if not sub:
        raise HTTPException(404, "Subscription not found")
    if sub.status != "active":
        raise HTTPException(409, f"Only active subscriptions can be frozen (current: {sub.status})")
    today = DateType.today()
    sub.status = "frozen"
    sub.freeze_days_used = (sub.freeze_days_used or 0) + body.days
    sub.frozen_until = today + timedelta(days=body.days)
    if sub.end_date:
        sub.end_date = sub.end_date + timedelta(days=body.days)
    await db.flush()
    await _log_activity(db, u.id, au.id, "freeze", f"Membership frozen for {body.days} days (until {sub.frozen_until})", details=body.reason)
    await audit(db, request, au.id, "freeze", "subscriptions", sub.id, {"days": body.days})
    return serialize(sub)


@router.post("/members/{member_id}/subscriptions/{sub_id}/unfreeze")
async def unfreeze_subscription(
    member_id: uuid.UUID,
    sub_id: uuid.UUID,
    request: Request,
    au: AuthUser = Depends(require_permission("memberships:update")),
    db: AsyncSession = Depends(get_db),
):
    u = await _member(db, au, member_id)
    sub = (await db.execute(select(Subscription).where(Subscription.id == sub_id, Subscription.user_id == u.id))).scalars().first()
    if not sub:
        raise HTTPException(404, "Subscription not found")
    if sub.status != "frozen":
        raise HTTPException(409, "Subscription is not frozen")
    sub.status = "active"
    sub.frozen_until = None
    await db.flush()
    await _log_activity(db, u.id, au.id, "freeze", "Membership unfrozen and reactivated")
    await audit(db, request, au.id, "unfreeze", "subscriptions", sub.id)
    return serialize(sub)


# ---- 8. Retention, Churn Radar, Renewal Pipeline & Follow-up Queue ----
@router.get("/crm/overview")
async def crm_overview(
    inactive_days: int = Query(14, ge=3, le=90),
    au: AuthUser = Depends(require_permission("crm:read")),
    db: AsyncSession = Depends(get_db),
):
    today = DateType.today()
    now = datetime.now(UTC)
    in_7d = today + timedelta(days=7)
    ago_30d = today - timedelta(days=30)
    cutoff_visit = now - timedelta(days=inactive_days)

    branch_filter = [User.branch_id == au.branch_id] if au.branch_id else []

    # Renewals: active expiring <= 7d or expired in last 30d
    ren_stmt = (
        select(Subscription, User, Plan.name)
        .join(User, User.id == Subscription.user_id)
        .join(Plan, Plan.id == Subscription.plan_id)
        .where(
            User.deleted_at.is_(None),
            *branch_filter,
            or_(
                and_(Subscription.status == "active", Subscription.end_date <= in_7d),
                and_(Subscription.status == "expired", Subscription.end_date >= ago_30d),
            ),
        )
        .order_by(Subscription.end_date.asc())
        .limit(50)
    )
    ren_rows = (await db.execute(ren_stmt)).all()
    renewals = [
        {
            "subscription_id": str(s.id),
            "user_id": str(u.id),
            "full_name": u.full_name,
            "phone": u.phone,
            "email": u.email,
            "plan_name": pname,
            "status": s.status,
            "end_date": s.end_date.isoformat() if s.end_date else None,
            "days_left": (s.end_date - today).days if s.end_date else 0,
        }
        for s, u, pname in ren_rows
    ]

    # At-risk active members (0 check-ins in last `inactive_days`)
    last_att = (
        select(Attendance.user_id, func.max(Attendance.checked_in_at).label("last_visit"))
        .group_by(Attendance.user_id)
        .subquery()
    )
    risk_stmt = (
        select(User, Subscription.end_date, Plan.name, last_att.c.last_visit)
        .join(Subscription, and_(Subscription.user_id == User.id, Subscription.status == "active"))
        .join(Plan, Plan.id == Subscription.plan_id)
        .outerjoin(last_att, last_att.c.user_id == User.id)
        .where(
            User.deleted_at.is_(None),
            *branch_filter,
            or_(last_att.c.last_visit.is_(None), last_att.c.last_visit < cutoff_visit),
        )
        .order_by(last_att.c.last_visit.asc().nulls_first())
        .limit(50)
    )
    risk_rows = (await db.execute(risk_stmt)).all()
    at_risk = [
        {
            "user_id": str(u.id),
            "full_name": u.full_name,
            "phone": u.phone,
            "email": u.email,
            "plan_name": pname,
            "end_date": end_d.isoformat() if end_d else None,
            "last_visit": lv.isoformat() if lv else None,
            "days_since_visit": (now - lv).days if lv else None,
        }
        for u, end_d, pname, lv in risk_rows
    ]

    # Follow-up queue: leads with follow_up_at <= end of today
    end_of_today = datetime.combine(today, datetime.max.time(), tzinfo=UTC)
    fu_stmt = (
        select(Lead)
        .where(
            Lead.deleted_at.is_(None),
            Lead.status.notin_(["converted", "lost"]),
            Lead.follow_up_at.is_not(None),
            Lead.follow_up_at <= end_of_today,
        )
        .order_by(Lead.follow_up_at.asc())
        .limit(50)
    )
    if au.branch_id:
        fu_stmt = fu_stmt.where(or_(Lead.branch_id == au.branch_id, Lead.branch_id.is_(None)))
    fu_rows = (await db.execute(fu_stmt)).scalars().all()
    followups = [
        {**serialize(l), "overdue": l.follow_up_at < now if l.follow_up_at else False}
        for l in fu_rows
    ]

    # Pending coach check-ins
    chk_stmt = (
        select(CoachCheckin, User.full_name)
        .join(User, User.id == CoachCheckin.user_id)
        .where(CoachCheckin.status == "pending")
        .order_by(CoachCheckin.checkin_date.asc())
        .limit(30)
    )
    chk_rows = (await db.execute(chk_stmt)).all()
    pending_checkins = [{**serialize(c), "member_name": m_name} for c, m_name in chk_rows]

    active_pt = (await db.execute(select(func.count()).select_from(PtPackage).where(PtPackage.status == "active"))).scalar_one()
    active_members = (
        await db.execute(
            select(func.count(func.distinct(Subscription.user_id)))
            .select_from(Subscription)
            .where(Subscription.status == "active")
        )
    ).scalar_one()

    return {
        "kpis": {
            "active_members": active_members,
            "expiring_7d": sum(1 for r in renewals if r["status"] == "active"),
            "expired_30d": sum(1 for r in renewals if r["status"] == "expired"),
            "at_risk_count": len(at_risk),
            "active_pt_packages": active_pt,
            "pending_checkins": len(pending_checkins),
            "followups_due": len(followups),
            "overdue_followups": sum(1 for f in followups if f["overdue"]),
        },
        "renewals": renewals,
        "at_risk": at_risk,
        "followups": followups,
        "pending_checkins": pending_checkins,
    }
