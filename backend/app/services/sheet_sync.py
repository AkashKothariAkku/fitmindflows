"""Idempotent sync for Jaipur single-branch setup + Google Sheet Ratelist plans, FMF Sales customers & walking leads."""
import secrets
from datetime import date, timedelta
from decimal import Decimal

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import hash_password
from app.models import Branch, Lead, Payment, Plan, Role, Subscription, User
from app.services.common import slugify

RATELIST_PLANS = [
    ("YEARLY GOLD MEMBERSHIP", 11999, 365, "gym", True),
    ("HALF YEARLY GOLD MEMBERSHIP", 8299, 180, "gym", False),
    ("QUARTERLY GOLD MEMBERSHIP", 5499, 90, "gym", False),
    ("MONTHLY GOLD MEMBERSHIP", 2199, 30, "gym", False),
    ("YEARLY BASIC MEMBERSHIP", 9999, 365, "gym", False),
    ("HALF YEARLY BASIC MEMBERSHIP", 6999, 180, "gym", False),
    ("QUARTERLY BASIC MEMBERSHIP", 4499, 90, "gym", True),
    ("MONTHLY BASIC MEMBERSHIP", 1799, 30, "gym", False),
    ("YEARLY PRIME MEMBERSHIP", 14499, 365, "gym", False),
    ("HALF YEARLY PRIME MEMBERSHIP", 9299, 180, "gym", False),
    ("QUARTERLY PRIME MEMBERSHIP", 6899, 90, "gym", False),
    ("YEARLY GOLD FEMALE MEMBERSHIP", 9499, 365, "gym", False),
    ("HALF YEARLY GOLD FEMALE MEMBERSHIP", 6999, 180, "gym", False),
    ("QUARTERLY GOLD FEMALE MEMBERSHIP", 4499, 90, "gym", False),
    ("MONTHLY GOLD FEMALE MEMBERSHIP", 1699, 30, "gym", False),
    ("YEARLY BASIC FEMALE MEMBERSHIP", 7499, 365, "gym", False),
    ("HALF YEARLY BASIC FEMALE MEMBERSHIP", 5699, 180, "gym", False),
    ("QUARTERLY BASIC FEMALE MEMBERSHIP", 3499, 90, "gym", False),
    ("MONTHLY BASIC FEMALE MEMBERSHIP", 1299, 30, "gym", False),
]

FMF_SALES = [
    ("FMF001", "ABHISHEK GUPTA", None, "EVENING", "YEARLY GOLD MEMBERSHIP", date(2026, 12, 15), 90, 11999, 5499, "upi"),
    ("FMF002", "SUBHASH SAINI", "+918000236929", "MORNING", "HALF YEARLY BASIC MEMBERSHIP", date(2026, 12, 15), 30, 6999, 1799, "cash"),
    ("FMF003", "MOHIT JAGA", "+918875009964", "MORNING", "QUARTERLY BASIC MEMBERSHIP", date(2026, 12, 15), 25, 4499, 1500, "upi"),
    ("FMF004", "ROMI MEHRA", "+919119199379", "EVENING", "MONTHLY BASIC FEMALE MEMBERSHIP", date(2026, 12, 15), 30, 1299, 1299, "upi"),
    ("FMF005", "KRISHNA KUMARI", "+919521080872", "EVENING", "MONTHLY BASIC FEMALE MEMBERSHIP", date(2026, 12, 15), 30, 1299, 1299, "upi"),
    ("FMF006", "VIKAS CHOUHAN", None, "MORNING", "QUARTERLY BASIC MEMBERSHIP", date(2026, 12, 15), 15, 4499, 1000, "upi"),
    ("FMF007", "ANAND SHAKHALA", "+918114400436", "MORNING", "QUARTERLY BASIC MEMBERSHIP", date(2026, 12, 16), 15, 4499, 1000, "upi"),
    ("FMF008", "Tanisha panwar", "+919672840024", "EVENING", "MONTHLY BASIC FEMALE MEMBERSHIP", date(2026, 12, 17), 30, 1299, 1299, "upi"),
    ("FMF009", "Manjul mishra", None, "MORNING", "QUARTERLY BASIC MEMBERSHIP", date(2026, 12, 17), 14, 4499, 1500, "cash"),
    ("FMF010", "Rahul Saini", None, "MORNING", "QUARTERLY BASIC MEMBERSHIP", date(2026, 12, 17), 14, 4499, 2000, "upi"),
    ("FMF011", "chetan saini", None, "MORNING", "MONTHLY GOLD MEMBERSHIP", date(2026, 12, 18), 30, 2199, 2199, "upi"),
    ("FMF012", "Kishor Soni", None, "MORNING", "MONTHLY BASIC MEMBERSHIP", date(2026, 12, 19), 30, 1799, 1799, "upi"),
    ("FMF013", "VINAY SAINI", "+918955339521", "MORNING", "QUARTERLY BASIC MEMBERSHIP", date(2026, 12, 18), 25, 4499, 1500, "cash"),
    ("FMF014", "LUCKY KHANDELWAL", "+918118828970", "MORNING", "MONTHLY BASIC MEMBERSHIP", date(2026, 12, 21), 30, 1799, 1799, "cash"),
    ("FMF015", "RAVI KHANDELWAL", "+919079373618", "MORNING", "HALF YEARLY BASIC MEMBERSHIP", date(2026, 12, 21), 30, 6999, 1799, "cash"),
    ("FMF016", "MADHU SAINI", None, "MORNING", "MONTHLY GOLD FEMALE MEMBERSHIP", date(2026, 12, 21), 30, 1699, 1699, "upi"),
]

WALKING_LEADS = [
    ("raghu + karan", "+918824038344", "will join from 1st jan"),
    ("harshit + ajat", "+919694013984", "will join around 25 dec"),
    ("rahul + devraj", "+916378124616", "will join in jan end or new year"),
    ("varun rajput + mahi", "+918949556464", "will join from monday with wife mahi"),
    ("SANJAY", "+918005939711", "WILL JOIN IN 1-2 DAYS WITH POOJA"),
    ("DILIP", "+919214990253", "HIS DAUGHTER WILL JOIN SOON"),
    ("sachin sharma", "+917891680067", "Walk-in enquiry"),
    ("daksh sain", "+918302460059", "took trial today will join around 15 jan"),
]


async def sync_jaipur_gym_data(db: AsyncSession) -> dict:
    # 1. Single branch on frontend: keep only Jaisinghpura Khor active
    await db.execute(update(Branch).where(Branch.slug != "jaisinghpura-khor").values(is_active=False))
    hq = (await db.execute(select(Branch).where(Branch.slug == "jaisinghpura-khor"))).scalars().first()
    if hq:
        hq.is_active = True
        hq.name = "FitMindFlows Jaisinghpura Khor"
        hq.city = "Jaipur"
        hq.state = "Rajasthan"

    # 2. Sync 19 Ratelist plans
    plan_map: dict[str, Plan] = {}
    for idx, (name, price, days, cat, pop) in enumerate(RATELIST_PLANS):
        slug = slugify(name)
        p = (await db.execute(select(Plan).where(Plan.slug == slug))).scalars().first()
        if not p:
            p = Plan(
                slug=slug, name=name, plan_type=cat, price=Decimal(str(price)),
                duration_days=days, is_popular=pop, is_active=True,
                branch_id=hq.id if hq else None, sort=idx + 1,
                features=["Full gym floor access", "Jaisinghpura Khor, Jaipur"],
            )
            db.add(p)
        else:
            p.price = Decimal(str(price))
            p.duration_days = days
            p.is_active = True
            p.deleted_at = None
        await db.flush()
        plan_map[name] = p

    # 3. Sync FMF_SALES customers
    member_role = (await db.execute(select(Role).where(Role.name == "member"))).scalars().first()
    imported_members = 0
    for code, name, phone, shift, plan_name, join_d, days, total_fee, paid, mode in FMF_SALES:
        u = (await db.execute(select(User).where(User.member_code == code))).scalars().first()
        if not u and phone:
            u = (await db.execute(select(User).where(User.phone == phone))).scalars().first()
        if not u:
            email = f"{code.lower()}@fitmindflows.local"
            u = User(
                email=email, phone=phone, full_name=name.title(),
                role_id=member_role.id, branch_id=hq.id if hq else None,
                member_code=code, shift=shift, is_active=True, is_verified=True,
                password_hash=hash_password("Demo@12345"),
            )
            db.add(u)
            await db.flush()
            imported_members += 1
        else:
            u.member_code = code
            u.shift = shift

        plan = plan_map.get(plan_name)
        if plan:
            existing_sub = (await db.execute(select(Subscription).where(Subscription.user_id == u.id))).scalars().first()
            if not existing_sub:
                exp = join_d + timedelta(days=days)
                sub = Subscription(
                    user_id=u.id, plan_id=plan.id, branch_id=hq.id if hq else None,
                    start_date=join_d, end_date=exp,
                    status="active" if exp >= date.today() else "expired",
                    total_fee=Decimal(str(total_fee)), amount_paid=Decimal(str(paid)),
                )
                db.add(sub)
                await db.flush()
                pay = Payment(
                    user_id=u.id, subscription_id=sub.id, amount=Decimal(str(paid)),
                    gateway=mode, status="paid", invoice_no=f"FMF-{code}-{secrets.token_hex(2).upper()}",
                    meta={"sheet_import": True, "member_code": code},
                )
                db.add(pay)
                await db.flush()
                sub.payment_id = pay.id

    # 4. Sync walking leads
    imported_leads = 0
    for name, phone, remark in WALKING_LEADS:
        exists = (await db.execute(select(Lead).where(Lead.phone == phone))).scalars().first()
        if not exists:
            db.add(Lead(
                type="walkin", name=name.title(), phone=phone,
                branch_id=hq.id if hq else None, status="new",
                message=remark, source={"sheet": "walking"},
            ))
            imported_leads += 1
    await db.flush()
    return {"plans_synced": len(plan_map), "members_imported": imported_members, "leads_imported": imported_leads}
