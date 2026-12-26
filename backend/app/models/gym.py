import uuid
from datetime import date, datetime, time
from decimal import Decimal

from sqlalchemy import (
    Boolean,
    Column,
    Date,
    DateTime,
    ForeignKey,
    Integer,
    Numeric,
    String,
    Table,
    Text,
    Time,
    UniqueConstraint,
    func,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, IdMixin, SoftDeleteMixin
from app.models.core import FK


def _assoc(name: str, a: str, b: str, a_table: str, b_table: str) -> Table:
    return Table(
        name,
        Base.metadata,
        Column(f"{a}_id", UUID(as_uuid=True), ForeignKey(f"{a_table}.id", ondelete="CASCADE"), primary_key=True),
        Column(f"{b}_id", UUID(as_uuid=True), ForeignKey(f"{b_table}.id", ondelete="CASCADE"), primary_key=True),
    )


branch_amenities = _assoc("branch_amenities", "branch", "amenity", "branches", "amenities")
program_branches = _assoc("program_branches", "program", "branch", "programs", "branches")
trainer_branches = _assoc("trainer_branches", "trainer", "branch", "trainers", "branches")


class Branch(IdMixin, SoftDeleteMixin, Base):
    __tablename__ = "branches"
    slug: Mapped[str] = mapped_column(String(150), unique=True)
    name: Mapped[str] = mapped_column(String(200))
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    address: Mapped[str | None] = mapped_column(Text, nullable=True)
    city: Mapped[str | None] = mapped_column(String(100), nullable=True)
    state: Mapped[str | None] = mapped_column(String(100), nullable=True)
    pincode: Mapped[str | None] = mapped_column(String(10), nullable=True)
    lat: Mapped[float | None] = mapped_column(Numeric(9, 6), nullable=True)
    lng: Mapped[float | None] = mapped_column(Numeric(9, 6), nullable=True)
    phone: Mapped[str | None] = mapped_column(String(30), nullable=True)
    whatsapp: Mapped[str | None] = mapped_column(String(30), nullable=True)
    email: Mapped[str | None] = mapped_column(String(255), nullable=True)
    timings: Mapped[dict | None] = mapped_column(JSONB, default=dict)
    gallery: Mapped[list | None] = mapped_column(JSONB, default=list)
    hero_image: Mapped[str | None] = mapped_column(Text, nullable=True)
    google_place_id: Mapped[str | None] = mapped_column(String(200), nullable=True)
    rating: Mapped[float | None] = mapped_column(Numeric(3, 2), nullable=True)
    review_count: Mapped[int] = mapped_column(Integer, default=0)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    seo: Mapped[dict | None] = mapped_column(JSONB, default=dict)
    sort: Mapped[int] = mapped_column(Integer, default=0)


class Amenity(IdMixin, Base):
    __tablename__ = "amenities"
    name: Mapped[str] = mapped_column(String(120), unique=True)
    icon: Mapped[str | None] = mapped_column(String(80), nullable=True)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)


class Program(IdMixin, SoftDeleteMixin, Base):
    __tablename__ = "programs"
    slug: Mapped[str] = mapped_column(String(150), unique=True)
    title: Mapped[str] = mapped_column(String(200))
    tagline: Mapped[str | None] = mapped_column(String(300), nullable=True)
    description_html: Mapped[str | None] = mapped_column(Text, nullable=True)
    category: Mapped[str] = mapped_column(String(30), default="strength")
    image: Mapped[str | None] = mapped_column(Text, nullable=True)
    icon: Mapped[str | None] = mapped_column(String(80), nullable=True)
    benefits: Mapped[list | None] = mapped_column(JSONB, default=list)
    duration: Mapped[str | None] = mapped_column(String(60), nullable=True)
    level: Mapped[str | None] = mapped_column(String(40), nullable=True)
    is_featured: Mapped[bool] = mapped_column(Boolean, default=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    seo: Mapped[dict | None] = mapped_column(JSONB, default=dict)
    sort: Mapped[int] = mapped_column(Integer, default=0)


class Plan(IdMixin, SoftDeleteMixin, Base):
    __tablename__ = "plans"
    slug: Mapped[str] = mapped_column(String(150), unique=True)
    name: Mapped[str] = mapped_column(String(150))
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    price: Mapped[Decimal] = mapped_column(Numeric(10, 2))
    mrp: Mapped[Decimal | None] = mapped_column(Numeric(10, 2), nullable=True)
    duration_days: Mapped[int] = mapped_column(Integer, default=30)
    plan_type: Mapped[str] = mapped_column(String(20), default="gym")
    features: Mapped[list | None] = mapped_column(JSONB, default=list)
    is_popular: Mapped[bool] = mapped_column(Boolean, default=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    branch_id: Mapped[uuid.UUID | None] = mapped_column(FK("branches"), nullable=True)
    sessions_included: Mapped[int | None] = mapped_column(Integer, nullable=True)
    gst_percent: Mapped[Decimal] = mapped_column(Numeric(5, 2), default=18)
    sort: Mapped[int] = mapped_column(Integer, default=0)


class Coupon(IdMixin, Base):
    __tablename__ = "coupons"
    code: Mapped[str] = mapped_column(String(50), unique=True)
    type: Mapped[str] = mapped_column(String(10), default="percent")
    value: Mapped[Decimal] = mapped_column(Numeric(10, 2))
    max_discount: Mapped[Decimal | None] = mapped_column(Numeric(10, 2), nullable=True)
    min_amount: Mapped[Decimal | None] = mapped_column(Numeric(10, 2), nullable=True)
    valid_from: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    valid_to: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    usage_limit: Mapped[int | None] = mapped_column(Integer, nullable=True)
    used_count: Mapped[int] = mapped_column(Integer, default=0)
    plan_ids: Mapped[list | None] = mapped_column(JSONB, default=list)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)


class Payment(IdMixin, Base):
    __tablename__ = "payments"
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), index=True)
    subscription_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("subscriptions.id", ondelete="SET NULL", use_alter=True), nullable=True
    )
    amount: Mapped[Decimal] = mapped_column(Numeric(10, 2))
    currency: Mapped[str] = mapped_column(String(5), default="INR")
    gateway: Mapped[str] = mapped_column(String(20), default="razorpay")
    gateway_order_id: Mapped[str | None] = mapped_column(String(100), nullable=True, index=True)
    gateway_payment_id: Mapped[str | None] = mapped_column(String(100), nullable=True)
    status: Mapped[str] = mapped_column(String(20), default="created")
    invoice_no: Mapped[str | None] = mapped_column(String(40), unique=True, nullable=True)
    meta: Mapped[dict | None] = mapped_column(JSONB, default=dict)


class Subscription(IdMixin, Base):
    __tablename__ = "subscriptions"
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), index=True)
    plan_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("plans.id"))
    branch_id: Mapped[uuid.UUID | None] = mapped_column(FK("branches"), nullable=True)
    start_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    end_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    status: Mapped[str] = mapped_column(String(20), default="pending")
    freeze_days_used: Mapped[int] = mapped_column(Integer, default=0)
    frozen_until: Mapped[date | None] = mapped_column(Date, nullable=True)
    total_fee: Mapped[Decimal | None] = mapped_column(Numeric(10, 2), nullable=True)
    amount_paid: Mapped[Decimal] = mapped_column(Numeric(10, 2), default=0)
    coupon_id: Mapped[uuid.UUID | None] = mapped_column(FK("coupons"), nullable=True)
    payment_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("payments.id", ondelete="SET NULL", use_alter=True), nullable=True
    )


class Trainer(IdMixin, SoftDeleteMixin, Base):
    __tablename__ = "trainers"
    user_id: Mapped[uuid.UUID | None] = mapped_column(FK("users"), nullable=True)
    slug: Mapped[str] = mapped_column(String(150), unique=True)
    name: Mapped[str] = mapped_column(String(150))
    photo: Mapped[str | None] = mapped_column(Text, nullable=True)
    bio_html: Mapped[str | None] = mapped_column(Text, nullable=True)
    specialties: Mapped[list | None] = mapped_column(JSONB, default=list)
    certifications: Mapped[list | None] = mapped_column(JSONB, default=list)
    experience_years: Mapped[int] = mapped_column(Integer, default=0)
    instagram: Mapped[str | None] = mapped_column(String(200), nullable=True)
    rating: Mapped[float | None] = mapped_column(Numeric(3, 2), nullable=True)
    is_featured: Mapped[bool] = mapped_column(Boolean, default=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    sort: Mapped[int] = mapped_column(Integer, default=0)


class ClassTemplate(IdMixin, Base):
    __tablename__ = "class_templates"
    program_id: Mapped[uuid.UUID | None] = mapped_column(FK("programs"), nullable=True)
    branch_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("branches.id", ondelete="CASCADE"))
    trainer_id: Mapped[uuid.UUID | None] = mapped_column(FK("trainers"), nullable=True)
    title: Mapped[str] = mapped_column(String(200))
    weekday: Mapped[int] = mapped_column(Integer)
    start_time: Mapped[time] = mapped_column(Time)
    end_time: Mapped[time] = mapped_column(Time)
    capacity: Mapped[int] = mapped_column(Integer, default=20)
    room: Mapped[str | None] = mapped_column(String(80), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)


class ClassSession(IdMixin, Base):
    __tablename__ = "class_sessions"
    __table_args__ = (UniqueConstraint("template_id", "starts_at"),)
    template_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("class_templates.id", ondelete="SET NULL"), nullable=True
    )
    branch_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("branches.id", ondelete="CASCADE"))
    trainer_id: Mapped[uuid.UUID | None] = mapped_column(FK("trainers"), nullable=True)
    program_id: Mapped[uuid.UUID | None] = mapped_column(FK("programs"), nullable=True)
    title: Mapped[str | None] = mapped_column(String(200), nullable=True)
    room: Mapped[str | None] = mapped_column(String(80), nullable=True)
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    ends_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    capacity: Mapped[int] = mapped_column(Integer, default=20)
    booked_count: Mapped[int] = mapped_column(Integer, default=0)
    status: Mapped[str] = mapped_column(String(20), default="scheduled")


class Booking(IdMixin, Base):
    __tablename__ = "bookings"
    __table_args__ = (UniqueConstraint("user_id", "session_id"),)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    session_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("class_sessions.id", ondelete="CASCADE"))
    status: Mapped[str] = mapped_column(String(20), default="booked")
    booked_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Attendance(IdMixin, Base):
    __tablename__ = "attendance"
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    branch_id: Mapped[uuid.UUID | None] = mapped_column(FK("branches"), nullable=True)
    checked_in_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    checked_out_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    method: Mapped[str] = mapped_column(String(10), default="manual")


class Lead(IdMixin, SoftDeleteMixin, Base):
    __tablename__ = "leads"
    type: Mapped[str] = mapped_column(String(20), default="contact", index=True)
    name: Mapped[str] = mapped_column(String(150))
    phone: Mapped[str | None] = mapped_column(String(30), nullable=True)
    email: Mapped[str | None] = mapped_column(String(255), nullable=True)
    branch_id: Mapped[uuid.UUID | None] = mapped_column(FK("branches"), nullable=True)
    program_id: Mapped[uuid.UUID | None] = mapped_column(FK("programs"), nullable=True)
    plan_id: Mapped[uuid.UUID | None] = mapped_column(FK("plans"), nullable=True)
    message: Mapped[str | None] = mapped_column(Text, nullable=True)
    source: Mapped[dict | None] = mapped_column(JSONB, default=dict)
    status: Mapped[str] = mapped_column(String(20), default="new", index=True)
    assigned_to: Mapped[uuid.UUID | None] = mapped_column(FK("users"), nullable=True)
    notes: Mapped[list | None] = mapped_column(JSONB, default=list)
    follow_up_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    meta: Mapped[dict | None] = mapped_column(JSONB, default=dict)


class WorkoutPlan(IdMixin, Base):
    __tablename__ = "workout_plans"
    title: Mapped[str] = mapped_column(String(200))
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    days: Mapped[list | None] = mapped_column(JSONB, default=list)
    created_by: Mapped[uuid.UUID | None] = mapped_column(FK("users"), nullable=True)
    assigned_to: Mapped[uuid.UUID | None] = mapped_column(FK("users"), nullable=True)
    is_template: Mapped[bool] = mapped_column(Boolean, default=False)


class DietPlan(IdMixin, Base):
    __tablename__ = "diet_plans"
    title: Mapped[str] = mapped_column(String(200))
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    days: Mapped[list | None] = mapped_column(JSONB, default=list)
    created_by: Mapped[uuid.UUID | None] = mapped_column(FK("users"), nullable=True)
    assigned_to: Mapped[uuid.UUID | None] = mapped_column(FK("users"), nullable=True)
    is_template: Mapped[bool] = mapped_column(Boolean, default=False)


class ProgressLog(IdMixin, Base):
    __tablename__ = "progress_logs"
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    date: Mapped[date] = mapped_column(Date)
    weight_kg: Mapped[float | None] = mapped_column(Numeric(5, 2), nullable=True)
    body_fat: Mapped[float | None] = mapped_column(Numeric(4, 1), nullable=True)
    muscle_mass_kg: Mapped[float | None] = mapped_column(Numeric(5, 2), nullable=True)
    bmr_kcal: Mapped[int | None] = mapped_column(Integer, nullable=True)
    visceral_fat: Mapped[float | None] = mapped_column(Numeric(4, 1), nullable=True)
    chest: Mapped[float | None] = mapped_column(Numeric(5, 1), nullable=True)
    shoulders: Mapped[float | None] = mapped_column(Numeric(5, 1), nullable=True)
    waist: Mapped[float | None] = mapped_column(Numeric(5, 1), nullable=True)
    hips: Mapped[float | None] = mapped_column(Numeric(5, 1), nullable=True)
    arms: Mapped[float | None] = mapped_column(Numeric(5, 1), nullable=True)
    arms_left: Mapped[float | None] = mapped_column(Numeric(5, 1), nullable=True)
    arms_right: Mapped[float | None] = mapped_column(Numeric(5, 1), nullable=True)
    forearms: Mapped[float | None] = mapped_column(Numeric(5, 1), nullable=True)
    thighs: Mapped[float | None] = mapped_column(Numeric(5, 1), nullable=True)
    thighs_left: Mapped[float | None] = mapped_column(Numeric(5, 1), nullable=True)
    thighs_right: Mapped[float | None] = mapped_column(Numeric(5, 1), nullable=True)
    calves: Mapped[float | None] = mapped_column(Numeric(5, 1), nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    photos: Mapped[list | None] = mapped_column(JSONB, default=list)


class MemberCrmProfile(IdMixin, Base):
    """Bodybuilding & fitness CRM profile (1-to-1 with User)."""

    __tablename__ = "member_crm_profiles"
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), unique=True, index=True)
    goal: Mapped[str | None] = mapped_column(String(40), nullable=True)  # bulking | cutting | recomp | contest_prep | powerlifting | general_fitness
    experience_level: Mapped[str | None] = mapped_column(String(30), nullable=True)  # beginner | intermediate | advanced | competitive
    training_split: Mapped[str | None] = mapped_column(String(80), nullable=True)
    height_cm: Mapped[float | None] = mapped_column(Numeric(5, 1), nullable=True)
    target_weight_kg: Mapped[float | None] = mapped_column(Numeric(5, 2), nullable=True)
    target_body_fat: Mapped[float | None] = mapped_column(Numeric(4, 1), nullable=True)
    assigned_trainer_id: Mapped[uuid.UUID | None] = mapped_column(FK("trainers"), nullable=True, index=True)
    tags: Mapped[list | None] = mapped_column(JSONB, default=list)
    parq_completed: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    waiver_signed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    injuries: Mapped[str | None] = mapped_column(Text, nullable=True)
    medical_conditions: Mapped[str | None] = mapped_column(Text, nullable=True)
    supplement_stack: Mapped[str | None] = mapped_column(Text, nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)


class MemberActivity(IdMixin, Base):
    """Unified CRM activity & communication timeline per member."""

    __tablename__ = "member_activities"
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    actor_id: Mapped[uuid.UUID | None] = mapped_column(FK("users"), nullable=True)
    kind: Mapped[str] = mapped_column(String(30), default="note", index=True)  # note | call | whatsapp | email | check_in_review | freeze | renewal | pt_session | waiver
    summary: Mapped[str] = mapped_column(String(300))
    details: Mapped[str | None] = mapped_column(Text, nullable=True)
    meta: Mapped[dict | None] = mapped_column(JSONB, default=dict)


class PtPackage(IdMixin, Base):
    """Personal Training (PT) package & session credit tracking."""

    __tablename__ = "pt_packages"
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    trainer_id: Mapped[uuid.UUID | None] = mapped_column(FK("trainers"), nullable=True, index=True)
    branch_id: Mapped[uuid.UUID | None] = mapped_column(FK("branches"), nullable=True)
    title: Mapped[str] = mapped_column(String(200))
    sessions_total: Mapped[int] = mapped_column(Integer)
    sessions_used: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    price: Mapped[Decimal] = mapped_column(Numeric(10, 2), default=0)
    status: Mapped[str] = mapped_column(String(20), default="active", index=True)  # active | completed | expired | cancelled
    starts_on: Mapped[date | None] = mapped_column(Date, nullable=True)
    expires_on: Mapped[date | None] = mapped_column(Date, nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)


class CoachCheckin(IdMixin, Base):
    """Weekly bodybuilding / physique coach check-in."""

    __tablename__ = "coach_checkins"
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    trainer_id: Mapped[uuid.UUID | None] = mapped_column(FK("trainers"), nullable=True, index=True)
    checkin_date: Mapped[date] = mapped_column(Date, index=True)
    weight_kg: Mapped[float | None] = mapped_column(Numeric(5, 2), nullable=True)
    adherence_diet: Mapped[int | None] = mapped_column(Integer, nullable=True)
    adherence_training: Mapped[int | None] = mapped_column(Integer, nullable=True)
    sleep_hours: Mapped[float | None] = mapped_column(Numeric(3, 1), nullable=True)
    energy_level: Mapped[int | None] = mapped_column(Integer, nullable=True)
    soreness_level: Mapped[int | None] = mapped_column(Integer, nullable=True)
    client_notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    coach_feedback: Mapped[str | None] = mapped_column(Text, nullable=True)
    macro_adjustments: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(String(20), default="pending", index=True)  # pending | reviewed


class StrengthPr(IdMixin, Base):
    """Strength & Personal Record (PR) tracker."""

    __tablename__ = "strength_prs"
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    exercise: Mapped[str] = mapped_column(String(120), index=True)
    weight_kg: Mapped[float] = mapped_column(Numeric(6, 2))
    reps: Mapped[int] = mapped_column(Integer, default=1)
    estimated_1rm: Mapped[float | None] = mapped_column(Numeric(6, 2), nullable=True)
    recorded_at: Mapped[date] = mapped_column(Date, index=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)


class MessageTemplate(IdMixin, Base):
    """Reusable WhatsApp / SMS / Email outreach templates for CRM."""

    __tablename__ = "message_templates"
    name: Mapped[str] = mapped_column(String(120))
    channel: Mapped[str] = mapped_column(String(20), default="whatsapp")  # whatsapp | email | sms
    category: Mapped[str] = mapped_column(String(40), default="general")  # welcome | renewal | winback | missed_workout | birthday | pt
    body: Mapped[str] = mapped_column(Text)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, server_default="true")


class PosProduct(IdMixin, Base):
    """In-gym retail products: supplements, merch, day passes, locker rentals."""

    __tablename__ = "pos_products"
    name: Mapped[str] = mapped_column(String(200))
    sku: Mapped[str | None] = mapped_column(String(60), nullable=True, index=True)
    category: Mapped[str] = mapped_column(String(40), default="supplement")  # supplement | merch | locker | day_pass | other
    price: Mapped[Decimal] = mapped_column(Numeric(10, 2))
    stock_qty: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    branch_id: Mapped[uuid.UUID | None] = mapped_column(FK("branches"), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, server_default="true")


class PosOrder(IdMixin, Base):
    """In-gym POS sale order (supplements, merch, day pass, locker)."""

    __tablename__ = "pos_orders"
    user_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    branch_id: Mapped[uuid.UUID | None] = mapped_column(FK("branches"), nullable=True)
    actor_id: Mapped[uuid.UUID | None] = mapped_column(FK("users"), nullable=True)
    items: Mapped[list] = mapped_column(JSONB, default=list)  # [{product_id, name, qty, unit_price, line_total}]
    total: Mapped[Decimal] = mapped_column(Numeric(10, 2))
    payment_method: Mapped[str] = mapped_column(String(20), default="cash")  # cash | upi | card | pos
    invoice_no: Mapped[str] = mapped_column(String(60), unique=True)
    reference: Mapped[str | None] = mapped_column(String(120), nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)


class Exercise(IdMixin, Base):
    """Master exercise library managed by admin and assigned to members."""

    __tablename__ = "exercises"
    name: Mapped[str] = mapped_column(String(160), unique=True)
    muscle_group: Mapped[str] = mapped_column(String(60), default="full_body", index=True)
    equipment: Mapped[str | None] = mapped_column(String(80), nullable=True)
    video_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    default_sets: Mapped[int] = mapped_column(Integer, default=3, server_default="3")
    default_reps: Mapped[str] = mapped_column(String(40), default="10-12", server_default="10-12")
    instructions: Mapped[str | None] = mapped_column(Text, nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, server_default="true")


class DailyComplianceLog(IdMixin, Base):
    """Daily exercise & diet meal-slot compliance tracking per member."""

    __tablename__ = "daily_compliance_logs"
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    log_date: Mapped[date] = mapped_column(Date, index=True)
    kind: Mapped[str] = mapped_column(String(20), index=True)  # exercise | diet | attendance
    slot: Mapped[str] = mapped_column(String(30))  # morning | afternoon | evening | night | pre_workout | post_workout | workout_item | daily
    item_title: Mapped[str] = mapped_column(String(200))
    status: Mapped[str] = mapped_column(String(20), default="pending", index=True)  # pending | completed | missed
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    marked_by: Mapped[uuid.UUID | None] = mapped_column(FK("users"), nullable=True)


class Expense(IdMixin, Base):
    """Gym operating expenses for Profit & Loss tracking."""

    __tablename__ = "expenses"
    title: Mapped[str] = mapped_column(String(200))
    category: Mapped[str] = mapped_column(String(60), default="general", index=True)
    amount: Mapped[Decimal] = mapped_column(Numeric(10, 2))
    payment_method: Mapped[str] = mapped_column(String(20), default="cash")
    expense_date: Mapped[date] = mapped_column(Date, index=True)
    branch_id: Mapped[uuid.UUID | None] = mapped_column(FK("branches"), nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    recorded_by: Mapped[uuid.UUID | None] = mapped_column(FK("users"), nullable=True)


class Locker(IdMixin, Base):
    """Gym locker inventory."""

    __tablename__ = "lockers"
    number: Mapped[str] = mapped_column(String(30), unique=True)
    size: Mapped[str] = mapped_column(String(30), default="standard")
    status: Mapped[str] = mapped_column(String(20), default="vacant", index=True)  # vacant | occupied | maintenance
    branch_id: Mapped[uuid.UUID | None] = mapped_column(FK("branches"), nullable=True)


class LockerRental(IdMixin, Base):
    """Locker rental assignment & dues."""

    __tablename__ = "locker_rentals"
    locker_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("lockers.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    starts_on: Mapped[date] = mapped_column(Date)
    ends_on: Mapped[date] = mapped_column(Date)
    fee: Mapped[Decimal] = mapped_column(Numeric(10, 2), default=0)
    amount_paid: Mapped[Decimal] = mapped_column(Numeric(10, 2), default=0)
    status: Mapped[str] = mapped_column(String(20), default="active", index=True)  # active | returned


class LoyaltyTransaction(IdMixin, Base):
    """Loyalty & reward points ledger."""

    __tablename__ = "loyalty_transactions"
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    points: Mapped[int] = mapped_column(Integer)
    reason: Mapped[str] = mapped_column(String(200))
    ref_id: Mapped[str | None] = mapped_column(String(80), nullable=True)


class StaffTarget(IdMixin, Base):
    """Monthly targets & PT commission rates per staff member."""

    __tablename__ = "staff_targets"
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    month: Mapped[str] = mapped_column(String(7), index=True)  # YYYY-MM
    leads_target: Mapped[int] = mapped_column(Integer, default=20)
    sales_target: Mapped[int] = mapped_column(Integer, default=10)
    pt_target: Mapped[int] = mapped_column(Integer, default=5)
    commission_per_session: Mapped[Decimal] = mapped_column(Numeric(10, 2), default=0)


class PayrollRecord(IdMixin, Base):
    """Monthly payroll & commission slip per staff member."""

    __tablename__ = "payroll_records"
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    month: Mapped[str] = mapped_column(String(7), index=True)
    base_salary: Mapped[Decimal] = mapped_column(Numeric(10, 2), default=0)
    commission_amount: Mapped[Decimal] = mapped_column(Numeric(10, 2), default=0)
    deductions: Mapped[Decimal] = mapped_column(Numeric(10, 2), default=0)
    net_pay: Mapped[Decimal] = mapped_column(Numeric(10, 2), default=0)
    status: Mapped[str] = mapped_column(String(20), default="draft")  # draft | paid
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)


class AutomationRule(IdMixin, Base):
    """Automated reminder & compliance rule."""

    __tablename__ = "automation_rules"
    name: Mapped[str] = mapped_column(String(160))
    trigger: Mapped[str] = mapped_column(String(50), index=True)
    channel: Mapped[str] = mapped_column(String(20), default="in_app")  # in_app | whatsapp | email
    template_id: Mapped[uuid.UUID | None] = mapped_column(FK("message_templates"), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, server_default="true")
    last_run_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    runs_count: Mapped[int] = mapped_column(Integer, default=0, server_default="0")


class BiometricDevice(IdMixin, Base):
    """Biometric device registry (ZKTeco / eSSL / RFID)."""

    __tablename__ = "biometric_devices"
    name: Mapped[str] = mapped_column(String(120))
    brand: Mapped[str] = mapped_column(String(40), default="ZKTeco")
    device_ip: Mapped[str | None] = mapped_column(String(64), nullable=True)
    serial_no: Mapped[str | None] = mapped_column(String(120), unique=True, nullable=True)
    branch_id: Mapped[uuid.UUID | None] = mapped_column(FK("branches"), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, server_default="true")
    last_sync_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class SiteMenu(IdMixin, Base):
    """Admin-managed navigation links for Header, More dropdown, and Footer columns."""

    __tablename__ = "site_menus"
    location: Mapped[str] = mapped_column(String(40), index=True)  # header | header_more | footer_company | footer_resources
    label: Mapped[str] = mapped_column(String(80))
    href: Mapped[str] = mapped_column(String(300))
    badge_text: Mapped[str | None] = mapped_column(String(30), nullable=True)
    sort_order: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    is_visible: Mapped[bool] = mapped_column(Boolean, default=True, server_default="true")
    open_in_new_tab: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
