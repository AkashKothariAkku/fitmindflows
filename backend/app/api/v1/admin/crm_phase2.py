"""Phase 2 CRM endpoints: message templates, in-gym retail POS (supplements/merch/lockers), and owner CRM analytics."""
import secrets
import uuid
from datetime import UTC, datetime, timedelta
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.admin.crm import _log_activity
from app.core.deps import AuthUser, require_permission
from app.db.session import get_db
from app.models import (
    CoachCheckin, Lead, MemberCrmProfile, MessageTemplate, Payment, Plan,
    PosOrder, PosProduct, PtPackage, Subscription, Trainer, User,
)
from app.services.common import audit, serialize

router = APIRouter(tags=["admin:crm2"])

POS_CATEGORIES = {"supplement", "merch", "locker", "day_pass", "other"}
POS_METHODS = {"cash", "upi", "card", "pos"}
CHANNELS = {"whatsapp", "email", "sms"}


# ---- 1. Message Templates ----
class TemplateIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    channel: str = "whatsapp"
    category: str = "general"
    body: str = Field(min_length=1)
    is_active: bool = True


class TemplatePatch(BaseModel):
    name: str | None = None
    channel: str | None = None
    category: str | None = None
    body: str | None = None
    is_active: bool | None = None


@router.get("/crm/templates")
async def list_templates(
    au: AuthUser = Depends(require_permission("crm:read")),
    db: AsyncSession = Depends(get_db),
):
    rows = (await db.execute(select(MessageTemplate).order_by(MessageTemplate.category.asc(), MessageTemplate.name.asc()))).scalars().all()
    return {"items": [serialize(r) for r in rows]}


@router.post("/crm/templates", status_code=201)
async def create_template(
    body: TemplateIn,
    au: AuthUser = Depends(require_permission("crm:create")),
    db: AsyncSession = Depends(get_db),
):
    if body.channel not in CHANNELS:
        raise HTTPException(422, f"channel must be one of {sorted(CHANNELS)}")
    row = MessageTemplate(**body.model_dump())
    db.add(row)
    await db.flush()
    return serialize(row)


@router.patch("/crm/templates/{tpl_id}")
async def update_template(
    tpl_id: uuid.UUID,
    body: TemplatePatch,
    au: AuthUser = Depends(require_permission("crm:update")),
    db: AsyncSession = Depends(get_db),
):
    row = (await db.execute(select(MessageTemplate).where(MessageTemplate.id == tpl_id))).scalars().first()
    if not row:
        raise HTTPException(404, "Template not found")
    data = body.model_dump(exclude_unset=True)
    if data.get("channel") and data["channel"] not in CHANNELS:
        raise HTTPException(422, f"channel must be one of {sorted(CHANNELS)}")
    for k, v in data.items():
        setattr(row, k, v)
    await db.flush()
    return serialize(row)


@router.delete("/crm/templates/{tpl_id}")
async def delete_template(
    tpl_id: uuid.UUID,
    au: AuthUser = Depends(require_permission("crm:delete")),
    db: AsyncSession = Depends(get_db),
):
    row = (await db.execute(select(MessageTemplate).where(MessageTemplate.id == tpl_id))).scalars().first()
    if not row:
        raise HTTPException(404, "Template not found")
    await db.delete(row)
    return {"ok": True}


# ---- 2. In-Gym Retail / POS ----
class ProductIn(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    sku: str | None = None
    category: str = "supplement"
    price: float = Field(ge=0)
    stock_qty: int = Field(default=0, ge=0)
    branch_id: uuid.UUID | None = None
    is_active: bool = True


class ProductPatch(BaseModel):
    name: str | None = None
    sku: str | None = None
    category: str | None = None
    price: float | None = Field(default=None, ge=0)
    stock_qty: int | None = Field(default=None, ge=0)
    is_active: bool | None = None


@router.get("/pos/products")
async def list_pos_products(
    category: str | None = None,
    active_only: bool = False,
    au: AuthUser = Depends(require_permission("payments:read")),
    db: AsyncSession = Depends(get_db),
):
    stmt = select(PosProduct).order_by(PosProduct.category.asc(), PosProduct.name.asc())
    if category:
        stmt = stmt.where(PosProduct.category == category)
    if active_only:
        stmt = stmt.where(PosProduct.is_active.is_(True))
    if au.branch_id:
        stmt = stmt.where((PosProduct.branch_id == au.branch_id) | (PosProduct.branch_id.is_(None)))
    rows = (await db.execute(stmt)).scalars().all()
    return {"items": [serialize(r) for r in rows]}


@router.post("/pos/products", status_code=201)
async def create_pos_product(
    body: ProductIn,
    request: Request,
    au: AuthUser = Depends(require_permission("payments:create")),
    db: AsyncSession = Depends(get_db),
):
    if body.category not in POS_CATEGORIES:
        raise HTTPException(422, f"category must be one of {sorted(POS_CATEGORIES)}")
    row = PosProduct(
        name=body.name.strip(),
        sku=body.sku,
        category=body.category,
        price=Decimal(str(body.price)),
        stock_qty=body.stock_qty,
        branch_id=body.branch_id or au.branch_id,
        is_active=body.is_active,
    )
    db.add(row)
    await db.flush()
    await audit(db, request, au.id, "create", "pos_products", row.id)
    return serialize(row)


@router.patch("/pos/products/{prod_id}")
async def update_pos_product(
    prod_id: uuid.UUID,
    body: ProductPatch,
    au: AuthUser = Depends(require_permission("payments:create")),
    db: AsyncSession = Depends(get_db),
):
    row = (await db.execute(select(PosProduct).where(PosProduct.id == prod_id))).scalars().first()
    if not row:
        raise HTTPException(404, "Product not found")
    data = body.model_dump(exclude_unset=True)
    if data.get("category") and data["category"] not in POS_CATEGORIES:
        raise HTTPException(422, f"category must be one of {sorted(POS_CATEGORIES)}")
    if "price" in data and data["price"] is not None:
        data["price"] = Decimal(str(data["price"]))
    for k, v in data.items():
        setattr(row, k, v)
    await db.flush()
    return serialize(row)


class OrderItemIn(BaseModel):
    product_id: uuid.UUID
    qty: int = Field(ge=1, le=100)


class PosOrderIn(BaseModel):
    user_id: uuid.UUID | None = None
    branch_id: uuid.UUID | None = None
    items: list[OrderItemIn] = Field(min_length=1)
    payment_method: str = "cash"
    reference: str | None = None
    notes: str | None = None


@router.get("/pos/orders")
async def list_pos_orders(
    user_id: uuid.UUID | None = None,
    au: AuthUser = Depends(require_permission("payments:read")),
    db: AsyncSession = Depends(get_db),
):
    stmt = (
        select(PosOrder, User.full_name)
        .outerjoin(User, User.id == PosOrder.user_id)
        .order_by(PosOrder.created_at.desc())
        .limit(100)
    )
    if user_id:
        stmt = stmt.where(PosOrder.user_id == user_id)
    if au.branch_id:
        stmt = stmt.where((PosOrder.branch_id == au.branch_id) | (PosOrder.branch_id.is_(None)))
    rows = (await db.execute(stmt)).all()
    return {"items": [{**serialize(o), "member_name": m_name or "Walk-in"} for o, m_name in rows]}


@router.post("/pos/orders", status_code=201)
async def create_pos_order(
    body: PosOrderIn,
    request: Request,
    au: AuthUser = Depends(require_permission("payments:create")),
    db: AsyncSession = Depends(get_db),
):
    if body.payment_method not in POS_METHODS:
        raise HTTPException(422, f"payment_method must be one of {sorted(POS_METHODS)}")

    pids = [it.product_id for it in body.items]
    prods = {p.id: p for p in (await db.execute(select(PosProduct).where(PosProduct.id.in_(pids)).with_for_update())).scalars().all()}

    line_items = []
    total = Decimal("0.00")
    for it in body.items:
        p = prods.get(it.product_id)
        if not p or not p.is_active:
            raise HTTPException(404, f"Product {it.product_id} not found or inactive")
        if p.stock_qty < it.qty:
            raise HTTPException(409, f"Insufficient stock for {p.name} (available: {p.stock_qty})")
        p.stock_qty -= it.qty
        line_total = Decimal(p.price) * it.qty
        total += line_total
        line_items.append({
            "product_id": str(p.id),
            "name": p.name,
            "qty": it.qty,
            "unit_price": float(p.price),
            "line_total": float(line_total),
        })

    inv = f"POS-{datetime.now(UTC).strftime('%Y%m%d')}-{secrets.token_hex(2).upper()}"
    order = PosOrder(
        user_id=body.user_id,
        branch_id=body.branch_id or au.branch_id,
        actor_id=au.id,
        items=line_items,
        total=total,
        payment_method=body.payment_method,
        invoice_no=inv,
        reference=body.reference,
        notes=body.notes,
    )
    db.add(order)
    await db.flush()

    if body.user_id:
        summary = f"POS purchase {inv}: " + ", ".join(f"{x['qty']}x {x['name']}" for x in line_items) + f" (₹{total:.0f})"
        await _log_activity(db, body.user_id, au.id, "note", summary)

    await audit(db, request, au.id, "create", "pos_orders", order.id, {"total": str(total)})
    return serialize(order)


# ---- 3. Owner CRM Analytics & Staff/Trainer Scorecards ----
@router.get("/crm/analytics")
async def crm_analytics(
    au: AuthUser = Depends(require_permission("reports:read")),
    db: AsyncSession = Depends(get_db),
):
    now = datetime.now(UTC)
    ago_30d = now - timedelta(days=30)

    # Active subscriptions & MRR estimate
    sub_rows = (
        await db.execute(
            select(Subscription.status, Plan.price, Plan.duration_days)
            .join(Plan, Plan.id == Subscription.plan_id)
            .where(Subscription.status.in_(["active", "frozen", "expired"]))
        )
    ).all()
    mrr = Decimal("0.00")
    status_counts = {"active": 0, "frozen": 0, "expired": 0}
    for st, price, dur in sub_rows:
        status_counts[st] = status_counts.get(st, 0) + 1
        if st == "active" and price and dur:
            mrr += (Decimal(price) / Decimal(max(dur, 1))) * Decimal(30)

    total_subs = sum(status_counts.values())
    retention_pct = round(((status_counts["active"] + status_counts["frozen"]) / total_subs) * 100, 1) if total_subs else 0.0
    churn_pct = round((status_counts["expired"] / total_subs) * 100, 1) if total_subs else 0.0

    # Revenues
    mem_rev_30d = (
        await db.execute(select(func.coalesce(func.sum(Payment.amount), 0)).where(Payment.status == "paid", Payment.created_at >= ago_30d))
    ).scalar_one()
    pt_rev = (await db.execute(select(func.coalesce(func.sum(PtPackage.price), 0)))).scalar_one()
    pos_rev = (await db.execute(select(func.coalesce(func.sum(PosOrder.total), 0)))).scalar_one()

    total_paid = (await db.execute(select(func.coalesce(func.sum(Payment.amount), 0)).where(Payment.status == "paid"))).scalar_one()
    paying_members = (await db.execute(select(func.count(func.distinct(Payment.user_id))).where(Payment.status == "paid"))).scalar_one()
    avg_ltv = round(float(total_paid) / paying_members, 2) if paying_members else 0.0

    # Goal distribution
    goal_rows = (
        await db.execute(select(MemberCrmProfile.goal, func.count()).group_by(MemberCrmProfile.goal))
    ).all()
    goals = {(g or "unset"): c for g, c in goal_rows}

    # Lead funnel & sales leaderboard
    lead_rows = (await db.execute(select(Lead.status, Lead.assigned_to, User.full_name).outerjoin(User, User.id == Lead.assigned_to).where(Lead.deleted_at.is_(None)))).all()
    funnel: dict[str, int] = {}
    reps: dict[str, dict] = {}
    for st, uid, uname in lead_rows:
        funnel[st] = funnel.get(st, 0) + 1
        if uid:
            key = str(uid)
            if key not in reps:
                reps[key] = {"user_id": key, "name": uname or "Staff", "assigned": 0, "converted": 0}
            reps[key]["assigned"] += 1
            if st == "converted":
                reps[key]["converted"] += 1
    sales_board = sorted(
        [{**r, "conversion_pct": round((r["converted"] / r["assigned"]) * 100, 1) if r["assigned"] else 0.0} for r in reps.values()],
        key=lambda x: x["converted"],
        reverse=True,
    )
    total_leads = sum(funnel.values())
    conv_pct = round((funnel.get("converted", 0) / total_leads) * 100, 1) if total_leads else 0.0

    # Trainer scorecard
    trainers = (await db.execute(select(Trainer).where(Trainer.deleted_at.is_(None), Trainer.is_active.is_(True)))).scalars().all()
    assigned_counts = dict((await db.execute(select(MemberCrmProfile.assigned_trainer_id, func.count()).where(MemberCrmProfile.assigned_trainer_id.is_not(None)).group_by(MemberCrmProfile.assigned_trainer_id))).all())
    pt_stats = {
        tid: (cnt, used or 0)
        for tid, cnt, used in (
            await db.execute(
                select(PtPackage.trainer_id, func.count(), func.coalesce(func.sum(PtPackage.sessions_used), 0))
                .where(PtPackage.trainer_id.is_not(None))
                .group_by(PtPackage.trainer_id)
            )
        ).all()
    }
    chk_counts = dict((await db.execute(select(CoachCheckin.trainer_id, func.count()).where(CoachCheckin.trainer_id.is_not(None), CoachCheckin.status == "reviewed").group_by(CoachCheckin.trainer_id))).all())

    trainer_scorecard = [
        {
            "trainer_id": str(t.id),
            "name": t.name,
            "assigned_members": assigned_counts.get(t.id, 0),
            "pt_packages": pt_stats.get(t.id, (0, 0))[0],
            "sessions_delivered": int(pt_stats.get(t.id, (0, 0))[1]),
            "checkins_reviewed": chk_counts.get(t.id, 0),
        }
        for t in trainers
    ]

    return {
        "revenue": {
            "mrr_estimate": round(float(mrr), 2),
            "membership_30d": float(mem_rev_30d),
            "pt_total": float(pt_rev),
            "pos_total": float(pos_rev),
            "avg_ltv": avg_ltv,
        },
        "membership_health": {
            **status_counts,
            "retention_rate_pct": retention_pct,
            "churn_rate_pct": churn_pct,
        },
        "goal_distribution": goals,
        "lead_funnel": {**funnel, "total": total_leads, "conversion_rate_pct": conv_pct},
        "sales_leaderboard": sales_board,
        "trainer_scorecard": trainer_scorecard,
    }
