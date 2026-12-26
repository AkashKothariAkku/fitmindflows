"""Declarative configs for every generic admin CRUD resource."""
import re
from datetime import UTC, datetime

from fastapi import HTTPException
from sqlalchemy import select

from app.api.v1.admin.crud import CrudConfig
from app.core.deps import AuthUser
from app.core.permissions import CATALOG
from app.core.security import hash_password
from app.models import (
    Amenity, Attendance, BlogCategory, BlogPost, Booking, Branch, ClassSession, ClassTemplate, Coupon,
    DietPlan, Faq, GalleryItem, JobPosting, Lead, Notification, Offer, Page, Payment, Plan, Program, Role,
    SeoRedirect, Setting, Testimonial, Trainer, User, WorkoutPlan,
)
from app.models.gym import branch_amenities, program_branches, trainer_branches
from app.services.common import normalize_phone, slugify


def slug_from(*sources: str):
    async def hook(data, au, db, obj, payload):
        if obj is None and not data.get("slug"):
            for s in sources:
                if data.get(s):
                    data["slug"] = slugify(data[s])
                    break
        elif data.get("slug"):
            data["slug"] = slugify(data["slug"])

    return hook


def chain(*hooks):
    async def hook(data, au, db, obj, payload):
        for h in hooks:
            await h(data, au, db, obj, payload)

    return hook


# ---- users ----
async def users_pre(data, au: AuthUser, db, obj, payload):
    if "email" in data and data["email"]:
        data["email"] = data["email"].strip().lower()
    if "phone" in data:
        data["phone"] = normalize_phone(data["phone"])
    if payload.get("password"):
        if len(payload["password"]) < 8:
            raise HTTPException(422, "Password must be at least 8 characters")
        data["password_hash"] = hash_password(payload["password"])
    if payload.get("role") and not data.get("role_id"):
        r = (await db.execute(select(Role).where(Role.name == payload["role"]))).scalars().first()
        if not r:
            raise HTTPException(422, "Unknown role")
        data["role_id"] = r.id
    if obj is None and not data.get("role_id"):
        r = (await db.execute(select(Role).where(Role.name == "member"))).scalars().first()
        data["role_id"] = r.id
    # only wildcard users may hand out / touch super_admin
    target_ids = [x for x in (data.get("role_id"), obj.role_id if obj else None) if x]
    if target_ids:
        roles = (await db.execute(select(Role).where(Role.id.in_(target_ids)))).scalars().all()
        if any(r.name == "super_admin" for r in roles) and "*" not in au.permissions:
            raise HTTPException(403, detail={"detail": "Only a super admin can manage super admin accounts", "required": "*"})


async def users_out(items, db):
    roles = {str(r.id): r for r in (await db.execute(select(Role))).scalars().all()}
    for it in items:
        r = roles.get(it["role_id"])
        it["role_name"] = r.name if r else None
        it["role_label"] = r.label if r else None


async def users_post(obj, au: AuthUser, db, payload, request):
    plan_id = payload.get("plan_id")
    if plan_id:
        from app.api.v1.admin.extra import _create_offline_subscription
        import uuid as _uuid
        await _create_offline_subscription(
            db, request, au, obj, _uuid.UUID(str(plan_id)),
            branch_id=obj.branch_id, method=payload.get("payment_method") or "cash",
        )


# ---- roles ----
async def roles_pre(data, au, db, obj, payload):
    if obj is not None and obj.name == "super_admin":
        raise HTTPException(403, detail={"detail": "The super_admin role cannot be modified", "required": "*"})
    if obj is not None and obj.is_system:
        data.pop("name", None)
    if "name" in data:
        data["name"] = slugify(data["name"]).replace("-", "_")
    if "permissions" in data:
        perms = data["permissions"] or []
        if not isinstance(perms, list):
            raise HTTPException(422, "permissions must be a list of 'resource:action' strings")
        bad = [p for p in perms if p not in CATALOG and p != "*"]
        if bad:
            raise HTTPException(422, f"Unknown permission(s): {', '.join(map(str, bad))}")
        if "*" in perms and "*" not in au.permissions:
            raise HTTPException(403, detail={"detail": "Only super admin can grant '*'", "required": "*"})


# ---- blog ----
async def blog_pre(data, au, db, obj, payload):
    await slug_from("title")(data, au, db, obj, payload)
    if obj is None and not data.get("author_id"):
        data["author_id"] = au.id
    if "content_html" in data and data["content_html"] is not None:
        words = len(re.sub(r"<[^>]+>", " ", data["content_html"]).split())
        data["reading_minutes"] = max(1, round(words / 200))
    status = data.get("status") or (obj.status if obj else "draft")
    if status == "published" and not data.get("published_at") and not (obj and obj.published_at):
        data["published_at"] = datetime.now(UTC)


# ---- misc ----
async def settings_pre(data, au, db, obj, payload):
    if obj is None:
        if not data.get("key"):
            raise HTTPException(422, "Missing required field(s): key")
        if "value" not in data:
            data["value"] = None
    else:
        data.pop("key", None)


async def redirects_pre(data, au, db, obj, payload):
    if "code" in data and data["code"] not in (301, 302, 307, 308):
        raise HTTPException(422, "code must be 301 or 302")
    for k in ("from_path", "to_path"):
        if data.get(k) and not data[k].startswith(("/", "http")):
            data[k] = "/" + data[k]


async def owner_pre(data, au, db, obj, payload):
    if obj is None and not data.get("created_by"):
        data["created_by"] = au.id


def trainer_scope_sessions(stmt, au: AuthUser):
    if au.role.name == "trainer":
        return stmt.where(ClassSession.trainer_id.in_(select(Trainer.id).where(Trainer.user_id == au.id, Trainer.deleted_at.is_(None))))
    return stmt


def trainer_scope_templates(stmt, au: AuthUser):
    if au.role.name == "trainer":
        return stmt.where(ClassTemplate.trainer_id.in_(select(Trainer.id).where(Trainer.user_id == au.id)))
    return stmt


def created_by_scope(model):
    def f(stmt, au: AuthUser):
        return stmt.where(model.created_by == au.id) if au.role.name == "trainer" else stmt

    return f


def trainer_client_ids(au: AuthUser):
    """Member ids a trainer may see: people booked on their sessions, or holding a plan they authored.
    A trainer-role user with no linked `trainers` row matches nobody."""
    my_trainer = select(Trainer.id).where(Trainer.user_id == au.id, Trainer.deleted_at.is_(None))
    booked = select(Booking.user_id).join(ClassSession, ClassSession.id == Booking.session_id).where(ClassSession.trainer_id.in_(my_trainer))
    w = select(WorkoutPlan.assigned_to).where(WorkoutPlan.created_by == au.id, WorkoutPlan.assigned_to.is_not(None))
    d = select(DietPlan.assigned_to).where(DietPlan.created_by == au.id, DietPlan.assigned_to.is_not(None))
    return booked.union(w, d)


def member_scope(stmt, au):
    stmt = stmt.where(User.role_id.in_(select(Role.id).where(Role.name == "member")))
    if au.role.name == "trainer":
        stmt = stmt.where(User.id.in_(trainer_client_ids(au)))
    return stmt


LEAD_STATUS = {"new", "contacted", "trial_booked", "converted", "lost"}
LEAD_TYPES = {"free_trial", "contact", "enquiry", "franchise", "corporate", "callback", "career"}

CONFIGS: list[CrudConfig] = [
    CrudConfig("users", User, "users", ["full_name", "email", "phone"], ["role_id", "branch_id", "is_active", "is_verified"],
               pre_save=users_pre, post_save=users_post, post_out=users_out, content=False,
               readonly={"id", "created_at", "updated_at", "deleted_at", "referral_code", "pending_bonus_days"}),
    CrudConfig("roles", Role, "roles", ["name", "label"], ["is_system"], sort_default="name", pre_save=roles_pre,
               protect_delete=lambda o: "System roles cannot be deleted" if o.is_system else None, content=False),
    CrudConfig("branches", Branch, "branches", ["name", "slug", "city", "address"], ["city", "is_active"],
               sort_default="sort", pre_save=slug_from("name"), tags=["branches"],
               m2m={"amenity_ids": (branch_amenities, "branch_id", "amenity_id")}),
    CrudConfig("amenities", Amenity, "branches", ["name"], [], sort_default="name", tags=["branches"]),
    CrudConfig("programs", Program, "programs", ["title", "slug", "tagline"], ["category", "is_active", "is_featured"],
               sort_default="sort", pre_save=slug_from("title"), tags=["programs"],
               m2m={"branch_ids": (program_branches, "program_id", "branch_id")},
               choices={"category": {"strength", "cardio", "hiit", "yoga", "zumba", "mma", "pilates", "crossfit",
                                     "nutrition", "corporate", "online", "kids", "women", "mind"}}),
    CrudConfig("plans", Plan, "plans", ["name", "slug"], ["plan_type", "is_active", "branch_id", "is_popular"],
               sort_default="sort", pre_save=slug_from("name"), tags=["plans"],
               choices={"plan_type": {"gym", "pt", "group", "online", "corporate", "day_pass"}}),
    CrudConfig("coupons", Coupon, "coupons", ["code"], ["type", "is_active"], tags=["plans"],
               choices={"type": {"percent", "flat"}}),
    CrudConfig("trainers", Trainer, "trainers", ["name", "slug"], ["is_active", "is_featured"], sort_default="sort",
               pre_save=slug_from("name"), tags=["trainers"],
               m2m={"branch_ids": (trainer_branches, "trainer_id", "branch_id")}),
    CrudConfig("class-templates", ClassTemplate, "classes", ["title", "room"], ["branch_id", "trainer_id", "program_id", "weekday", "is_active"],
               sort_default="weekday", scope=trainer_scope_templates, tags=["classes"]),
    CrudConfig("class-sessions", ClassSession, "classes", ["title", "room"], ["branch_id", "trainer_id", "program_id", "status"],
               sort_default="starts_at", scope=trainer_scope_sessions, tags=["classes"], date_range="starts_at",
               choices={"status": {"scheduled", "cancelled", "done"}}),
    CrudConfig("testimonials", Testimonial, "testimonials", ["name", "body"], ["branch_id", "program_id", "is_active", "is_featured", "source"],
               tags=["testimonials"]),
    CrudConfig("faqs", Faq, "faqs", ["question", "category"], ["page", "category", "is_active"], sort_default="sort", tags=["faqs"]),
    CrudConfig("gallery", GalleryItem, "gallery", ["caption", "alt", "category"], ["branch_id", "category", "kind"], sort_default="sort",
               tags=["gallery"], choices={"kind": {"image", "video"}}),
    CrudConfig("blog-posts", BlogPost, "blog", ["title", "slug", "excerpt"], ["status", "category_id", "is_featured", "author_id"],
               pre_save=blog_pre, tags=["blog"], choices={"status": {"draft", "scheduled", "published"}}),
    CrudConfig("blog-categories", BlogCategory, "blog", ["name", "slug"], [], sort_default="name",
               pre_save=slug_from("name"), tags=["blog"]),
    CrudConfig("pages", Page, "pages", ["title", "slug"], ["status"], sort_default="slug", pre_save=slug_from("title"), tags=["pages"]),
    CrudConfig("offers", Offer, "offers", ["title", "subtitle"], ["kind", "is_active"], tags=["offers"],
               choices={"kind": {"top_bar", "popup", "hero"}}),
    CrudConfig("jobs", JobPosting, "careers", ["title", "dept", "location"], ["is_active", "dept"], pre_save=slug_from("title"), tags=["jobs"]),
    CrudConfig("redirects", SeoRedirect, "seo", ["from_path", "to_path"], [], sort_default="from_path", pre_save=redirects_pre, tags=["redirects"]),
    CrudConfig("settings", Setting, "settings", ["key", "group"], ["group"], sort_default="key", pre_save=settings_pre,
               readonly={"created_at", "updated_at"}, pk_is_uuid=False, tags=["settings"]),
    CrudConfig("workout-plans", WorkoutPlan, "workout_plans", ["title"], ["assigned_to", "created_by", "is_template"],
               pre_save=owner_pre, scope=created_by_scope(WorkoutPlan), content=False),
    CrudConfig("diet-plans", DietPlan, "diet_plans", ["title"], ["assigned_to", "created_by", "is_template"],
               pre_save=owner_pre, scope=created_by_scope(DietPlan), content=False),
    CrudConfig("notifications", Notification, "notifications", ["title", "body"], ["user_id", "kind", "is_read"], content=False),
]

# Read-only configs that only back CSV export
EXPORT_ONLY: list[CrudConfig] = [
    CrudConfig("leads", Lead, "leads", ["name", "phone", "email", "message"], ["type", "status", "branch_id", "assigned_to"], export_only=True),
    CrudConfig("payments", Payment, "payments", ["invoice_no", "gateway_order_id"], ["status", "gateway", "user_id"], export_only=True),
    CrudConfig("bookings", Booking, "bookings", [], ["status", "user_id", "session_id"], export_only=True),
    CrudConfig("attendance", Attendance, "attendance", [], ["branch_id", "user_id"], export_only=True, sort_default="-checked_in_at"),
    CrudConfig("members", User, "members", ["full_name", "email", "phone"], ["branch_id", "is_active"], export_only=True, scope=member_scope,
               exclude_out={"password_hash"}),
]
