import re
import uuid
from datetime import UTC, date, datetime, time, timedelta
from urllib.parse import quote

from fastapi import APIRouter, Depends, File, HTTPException, Query, Request, Response, UploadFile
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import and_, func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.ratelimit import limiter
from app.db.session import get_db
from app.models import (
    Amenity, BlogCategory, BlogPost, Branch, ClassSession, Coupon, Faq, GalleryItem, JobPosting, Lead,
    NewsletterSubscriber, Offer, Page, Plan, Program, SeoRedirect, Setting, SiteMenu, Testimonial, Trainer, User,
)
from app.models.gym import branch_amenities, program_branches, trainer_branches
from app.services.billing import CouponError, find_coupon, money
from app.services.common import fire_and_forget, normalize_phone, serialize
from app.services import storage
from app.services.notify import send_email

router = APIRouter(prefix="/public", tags=["public"])

SENSITIVE_SETTING_GROUPS = {"private", "secrets"}


def _pub(obj, exclude: set[str] | None = None) -> dict:
    d = serialize(obj, exclude)
    if "seo" in d:
        d["seo"] = d["seo"] or {}
    d.pop("deleted_at", None)
    return d


def page_out(items: list, total: int, page: int, page_size: int) -> dict:
    return {"items": items, "total": total, "page": page, "page_size": page_size}


async def _paginate(db: AsyncSession, stmt, page: int, page_size: int, fmt=_pub):
    total = (await db.execute(select(func.count()).select_from(stmt.order_by(None).subquery()))).scalar_one()
    rows = (await db.execute(stmt.limit(page_size).offset((page - 1) * page_size))).scalars().all()
    return page_out([fmt(r) for r in rows], total, page, page_size)


async def _branch_id(db: AsyncSession, val: str | None) -> uuid.UUID | None:
    if not val:
        return None
    try:
        return uuid.UUID(val)
    except ValueError:
        b = (await db.execute(select(Branch.id).where(Branch.slug == val, Branch.deleted_at.is_(None)))).scalar()
        if not b:
            raise HTTPException(404, "Branch not found")
        return b


async def _amenities_for(db: AsyncSession, branch_ids: list) -> dict:
    rows = (
        await db.execute(
            select(branch_amenities.c.branch_id, Amenity)
            .join(Amenity, Amenity.id == branch_amenities.c.amenity_id)
            .where(branch_amenities.c.branch_id.in_(branch_ids))
            .order_by(Amenity.name)
        )
    ).all()
    m: dict = {}
    for bid, a in rows:
        m.setdefault(bid, []).append({"id": str(a.id), "name": a.name, "icon": a.icon, "description": a.description})
    return m


async def _branch_items(db: AsyncSession, branches: list[Branch]) -> list[dict]:
    am = await _amenities_for(db, [b.id for b in branches]) if branches else {}
    out = []
    for b in branches:
        d = _pub(b)
        d["amenities"] = am.get(b.id, [])
        d["amenity_ids"] = [a["id"] for a in d["amenities"]]
        out.append(d)
    return out


def _branch_mini(b: Branch) -> dict:
    return {"id": str(b.id), "slug": b.slug, "name": b.name, "city": b.city, "address": b.address, "hero_image": b.hero_image}


# ---------------- settings & pages ----------------
@router.get("/settings")
async def public_settings(db: AsyncSession = Depends(get_db)):
    rows = (await db.execute(select(Setting).where(Setting.group.notin_(SENSITIVE_SETTING_GROUPS)))).scalars().all()
    out = {s.key: s.value for s in rows}
    out.setdefault("whatsapp_number", settings.whatsapp_number)
    return out


@router.get("/menus")
async def public_menus(db: AsyncSession = Depends(get_db)):
    rows = (
        await db.execute(select(SiteMenu).where(SiteMenu.is_visible.is_(True)).order_by(SiteMenu.location.asc(), SiteMenu.sort_order.asc()))
    ).scalars().all()
    return {"items": [serialize(r) for r in rows]}


@router.get("/pages/{slug}")
async def public_page(slug: str, db: AsyncSession = Depends(get_db)):
    p = (await db.execute(select(Page).where(Page.slug == slug, Page.status == "published", Page.deleted_at.is_(None)))).scalars().first()
    if not p:
        raise HTTPException(404, "Page not found")
    return _pub(p)


# ---------------- branches ----------------
@router.get("/branches")
async def list_branches(
    q: str | None = None, city: str | None = None, page: int = Query(1, ge=1), page_size: int = Query(50, ge=1, le=100),
    db: AsyncSession = Depends(get_db),
):
    stmt = select(Branch).where(Branch.is_active.is_(True), Branch.deleted_at.is_(None))
    if q:
        stmt = stmt.where(or_(Branch.name.ilike(f"%{q}%"), Branch.address.ilike(f"%{q}%"), Branch.city.ilike(f"%{q}%")))
    if city:
        stmt = stmt.where(Branch.city.ilike(city))
    stmt = stmt.order_by(Branch.sort, Branch.name)
    total = (await db.execute(select(func.count()).select_from(stmt.order_by(None).subquery()))).scalar_one()
    rows = (await db.execute(stmt.limit(page_size).offset((page - 1) * page_size))).scalars().all()
    return page_out(await _branch_items(db, list(rows)), total, page, page_size)


@router.get("/branches/{slug}")
async def branch_detail(slug: str, db: AsyncSession = Depends(get_db)):
    b = (await db.execute(select(Branch).where(Branch.slug == slug, Branch.is_active.is_(True), Branch.deleted_at.is_(None)))).scalars().first()
    if not b:
        raise HTTPException(404, "Branch not found")
    d = (await _branch_items(db, [b]))[0]
    trainers = (
        await db.execute(
            select(Trainer).join(trainer_branches, trainer_branches.c.trainer_id == Trainer.id)
            .where(trainer_branches.c.branch_id == b.id, Trainer.is_active.is_(True), Trainer.deleted_at.is_(None)).order_by(Trainer.sort)
        )
    ).scalars().all()
    programs = (
        await db.execute(
            select(Program).join(program_branches, program_branches.c.program_id == Program.id)
            .where(program_branches.c.branch_id == b.id, Program.is_active.is_(True), Program.deleted_at.is_(None)).order_by(Program.sort)
        )
    ).scalars().all()
    plans = (
        await db.execute(
            select(Plan).where(Plan.is_active.is_(True), Plan.deleted_at.is_(None), or_(Plan.branch_id == b.id, Plan.branch_id.is_(None))).order_by(Plan.sort)
        )
    ).scalars().all()
    tms = (
        await db.execute(
            select(Testimonial).where(Testimonial.is_active.is_(True), or_(Testimonial.branch_id == b.id, Testimonial.branch_id.is_(None)))
            .order_by(Testimonial.is_featured.desc(), Testimonial.created_at.desc()).limit(6)
        )
    ).scalars().all()
    gal = (await db.execute(select(GalleryItem).where(GalleryItem.branch_id == b.id).order_by(GalleryItem.sort).limit(24))).scalars().all()
    d.update(
        trainers=[_pub(t, {"bio_html"}) for t in trainers], programs=[_pub(p, {"description_html"}) for p in programs],
        plans=[_pub(p) for p in plans], testimonials=[_pub(t) for t in tms], gallery_items=[_pub(g) for g in gal],
    )
    return d


# ---------------- programs ----------------
async def _with_branch_ids(db: AsyncSession, items: list[dict], link, self_col: str) -> None:
    if not items:
        return
    ids = [uuid.UUID(i["id"]) for i in items]
    rows = (await db.execute(select(link.c[self_col], link.c.branch_id).where(link.c[self_col].in_(ids)))).all()
    m: dict = {}
    for a, b in rows:
        m.setdefault(str(a), []).append(str(b))
    for i in items:
        i["branch_ids"] = m.get(i["id"], [])


@router.get("/programs")
async def list_programs(
    q: str | None = None, category: str | None = None, featured: bool | None = None, branch: str | None = None,
    page: int = Query(1, ge=1), page_size: int = Query(50, ge=1, le=100), db: AsyncSession = Depends(get_db),
):
    stmt = select(Program).where(Program.is_active.is_(True), Program.deleted_at.is_(None))
    if q:
        stmt = stmt.where(or_(Program.title.ilike(f"%{q}%"), Program.tagline.ilike(f"%{q}%")))
    if category:
        stmt = stmt.where(Program.category == category)
    if featured is not None:
        stmt = stmt.where(Program.is_featured.is_(featured))
    if branch:
        bid = await _branch_id(db, branch)
        stmt = stmt.where(Program.id.in_(select(program_branches.c.program_id).where(program_branches.c.branch_id == bid)))
    res = await _paginate(db, stmt.order_by(Program.sort, Program.title), page, page_size, lambda p: _pub(p, {"description_html"}))
    await _with_branch_ids(db, res["items"], program_branches, "program_id")
    return res


@router.get("/programs/{slug}")
async def program_detail(slug: str, db: AsyncSession = Depends(get_db)):
    p = (await db.execute(select(Program).where(Program.slug == slug, Program.is_active.is_(True), Program.deleted_at.is_(None)))).scalars().first()
    if not p:
        raise HTTPException(404, "Program not found")
    d = _pub(p)
    branches = (
        await db.execute(
            select(Branch).join(program_branches, program_branches.c.branch_id == Branch.id)
            .where(program_branches.c.program_id == p.id, Branch.is_active.is_(True), Branch.deleted_at.is_(None)).order_by(Branch.sort)
        )
    ).scalars().all()
    related = (
        await db.execute(
            select(Program).where(Program.id != p.id, Program.is_active.is_(True), Program.deleted_at.is_(None), Program.category == p.category)
            .order_by(Program.sort).limit(4)
        )
    ).scalars().all()
    if len(related) < 3:
        more = (
            await db.execute(select(Program).where(Program.id != p.id, Program.is_active.is_(True), Program.deleted_at.is_(None)).order_by(Program.sort).limit(4))
        ).scalars().all()
        related = list({r.id: r for r in [*related, *more]}.values())[:4]
    d["branch_ids"] = [str(b.id) for b in branches]
    d["branches"] = [_branch_mini(b) for b in branches]
    d["related"] = [_pub(r, {"description_html"}) for r in related]
    return d


# ---------------- plans ----------------
@router.get("/plans")
async def list_plans(
    branch: str | None = None, type: str | None = None, page: int = Query(1, ge=1), page_size: int = Query(50, ge=1, le=100),
    db: AsyncSession = Depends(get_db),
):
    stmt = select(Plan).where(Plan.is_active.is_(True), Plan.deleted_at.is_(None))
    if branch:
        bid = await _branch_id(db, branch)
        stmt = stmt.where(or_(Plan.branch_id == bid, Plan.branch_id.is_(None)))
    if type:
        stmt = stmt.where(Plan.plan_type == type)
    return await _paginate(db, stmt.order_by(Plan.sort, Plan.price), page, page_size)


# ---------------- trainers ----------------
@router.get("/trainers")
async def list_trainers(
    q: str | None = None, branch: str | None = None, featured: bool | None = None,
    page: int = Query(1, ge=1), page_size: int = Query(50, ge=1, le=100), db: AsyncSession = Depends(get_db),
):
    stmt = select(Trainer).where(Trainer.is_active.is_(True), Trainer.deleted_at.is_(None))
    if q:
        stmt = stmt.where(Trainer.name.ilike(f"%{q}%"))
    if featured is not None:
        stmt = stmt.where(Trainer.is_featured.is_(featured))
    if branch:
        bid = await _branch_id(db, branch)
        stmt = stmt.where(Trainer.id.in_(select(trainer_branches.c.trainer_id).where(trainer_branches.c.branch_id == bid)))
    res = await _paginate(db, stmt.order_by(Trainer.sort, Trainer.name), page, page_size, lambda t: _pub(t, {"user_id"}))
    await _with_branch_ids(db, res["items"], trainer_branches, "trainer_id")
    return res


@router.get("/trainers/{slug}")
async def trainer_detail(slug: str, db: AsyncSession = Depends(get_db)):
    t = (await db.execute(select(Trainer).where(Trainer.slug == slug, Trainer.is_active.is_(True), Trainer.deleted_at.is_(None)))).scalars().first()
    if not t:
        raise HTTPException(404, "Trainer not found")
    d = _pub(t, {"user_id"})
    branches = (
        await db.execute(select(Branch).join(trainer_branches, trainer_branches.c.branch_id == Branch.id).where(trainer_branches.c.trainer_id == t.id, Branch.is_active.is_(True)))
    ).scalars().all()
    d["branch_ids"] = [str(b.id) for b in branches]
    d["branches"] = [_branch_mini(b) for b in branches]
    return d


# ---------------- class schedule ----------------
@router.get("/classes/schedule")
async def class_schedule(
    branch: str | None = None, program: str | None = None, trainer: str | None = None,
    from_: str | None = Query(None, alias="from"), to: str | None = None, db: AsyncSession = Depends(get_db),
):
    try:
        d_from = date.fromisoformat(from_[:10]) if from_ else date.today()
        d_to = date.fromisoformat(to[:10]) if to else d_from + timedelta(days=7)
    except ValueError:
        raise HTTPException(422, "from/to must be ISO dates (YYYY-MM-DD)")
    if (d_to - d_from).days > 62:
        raise HTTPException(422, "Date range too large (max 62 days)")
    start = datetime.combine(d_from, time.min, tzinfo=UTC)
    end = datetime.combine(d_to, time.max, tzinfo=UTC)
    stmt = select(ClassSession).where(ClassSession.starts_at >= start, ClassSession.starts_at <= end, ClassSession.status != "cancelled")
    if branch:
        stmt = stmt.where(ClassSession.branch_id == await _branch_id(db, branch))
    if program:
        pid = program
        try:
            pid = uuid.UUID(program)
        except ValueError:
            pid = (await db.execute(select(Program.id).where(Program.slug == program))).scalar()
        stmt = stmt.where(ClassSession.program_id == pid)
    if trainer:
        try:
            stmt = stmt.where(ClassSession.trainer_id == uuid.UUID(trainer))
        except ValueError:
            stmt = stmt.where(ClassSession.trainer_id == select(Trainer.id).where(Trainer.slug == trainer).scalar_subquery())
    sessions = (await db.execute(stmt.order_by(ClassSession.starts_at).limit(1000))).scalars().all()
    tr = {t.id: t for t in (await db.execute(select(Trainer).where(Trainer.id.in_({s.trainer_id for s in sessions if s.trainer_id})))).scalars().all()} if sessions else {}
    br = {b.id: b for b in (await db.execute(select(Branch).where(Branch.id.in_({s.branch_id for s in sessions})))).scalars().all()} if sessions else {}
    pr = {p.id: p for p in (await db.execute(select(Program).where(Program.id.in_({s.program_id for s in sessions if s.program_id})))).scalars().all()} if sessions else {}
    items = []
    for s in sessions:
        d = serialize(s)
        d["title"] = s.title or (pr[s.program_id].title if s.program_id in pr else "Class")
        d["spots_left"] = max(s.capacity - s.booked_count, 0)
        d["is_full"] = s.booked_count >= s.capacity
        d["trainer"] = {"id": str(s.trainer_id), "name": tr[s.trainer_id].name, "slug": tr[s.trainer_id].slug, "photo": tr[s.trainer_id].photo} if s.trainer_id in tr else None
        d["branch"] = {"id": str(s.branch_id), "name": br[s.branch_id].name, "slug": br[s.branch_id].slug} if s.branch_id in br else None
        d["program"] = {"id": str(s.program_id), "title": pr[s.program_id].title, "slug": pr[s.program_id].slug, "category": pr[s.program_id].category} if s.program_id in pr else None
        items.append(d)
    return page_out(items, len(items), 1, max(len(items), 1))


# ---------------- testimonials / faqs / gallery ----------------
@router.get("/testimonials")
async def list_testimonials(
    branch: str | None = None, program: str | None = None, featured: bool | None = None,
    page: int = Query(1, ge=1), page_size: int = Query(20, ge=1, le=100), db: AsyncSession = Depends(get_db),
):
    stmt = select(Testimonial).where(Testimonial.is_active.is_(True))
    if branch:
        stmt = stmt.where(Testimonial.branch_id == await _branch_id(db, branch))
    if featured is not None:
        stmt = stmt.where(Testimonial.is_featured.is_(featured))
    if program:
        try:
            stmt = stmt.where(Testimonial.program_id == uuid.UUID(program))
        except ValueError:
            stmt = stmt.where(Testimonial.program_id == select(Program.id).where(Program.slug == program).scalar_subquery())
    return await _paginate(db, stmt.order_by(Testimonial.is_featured.desc(), Testimonial.created_at.desc()), page, page_size)


@router.get("/faqs")
async def list_faqs(
    page_: str | None = Query(None, alias="page"), category: str | None = None, q: str | None = None, db: AsyncSession = Depends(get_db)
):
    stmt = select(Faq).where(Faq.is_active.is_(True))
    if page_:
        stmt = stmt.where(Faq.page == page_)
    if category:
        stmt = stmt.where(Faq.category == category)
    if q:
        stmt = stmt.where(or_(Faq.question.ilike(f"%{q}%"), Faq.answer_html.ilike(f"%{q}%")))
    rows = (await db.execute(stmt.order_by(Faq.sort, Faq.created_at))).scalars().all()
    return page_out([_pub(r) for r in rows], len(rows), 1, max(len(rows), 1))


@router.get("/gallery")
async def list_gallery(
    branch: str | None = None, category: str | None = None, page: int = Query(1, ge=1), page_size: int = Query(60, ge=1, le=200),
    db: AsyncSession = Depends(get_db),
):
    stmt = select(GalleryItem)
    if branch:
        stmt = stmt.where(GalleryItem.branch_id == await _branch_id(db, branch))
    if category:
        stmt = stmt.where(GalleryItem.category == category)
    return await _paginate(db, stmt.order_by(GalleryItem.sort, GalleryItem.created_at), page, page_size)


# ---------------- blog ----------------
def _published():
    return and_(BlogPost.deleted_at.is_(None), BlogPost.status.in_(("published", "scheduled")), BlogPost.published_at <= func.now())


async def _blog_out(db: AsyncSession, posts: list[BlogPost], full: bool = False) -> list[dict]:
    cats = {c.id: c for c in (await db.execute(select(BlogCategory))).scalars().all()}
    aids = {p.author_id for p in posts if p.author_id}
    authors = {u.id: u for u in (await db.execute(select(User).where(User.id.in_(aids)))).scalars().all()} if aids else {}
    out = []
    for p in posts:
        d = _pub(p, set() if full else {"content_html"})
        c = cats.get(p.category_id)
        d["category"] = {"id": str(c.id), "slug": c.slug, "name": c.name} if c else None
        a = authors.get(p.author_id)
        d["author"] = {"id": str(a.id), "name": a.full_name, "avatar_url": a.avatar_url} if a else None
        out.append(d)
    return out


@router.get("/blog/categories")
async def blog_categories(db: AsyncSession = Depends(get_db)):
    rows = (
        await db.execute(
            select(BlogCategory, func.count(BlogPost.id))
            .outerjoin(BlogPost, and_(BlogPost.category_id == BlogCategory.id, _published()))
            .group_by(BlogCategory.id).order_by(BlogCategory.name)
        )
    ).all()
    items = [{**_pub(c), "post_count": n} for c, n in rows]
    return page_out(items, len(items), 1, max(len(items), 1))


@router.get("/blog")
async def blog_list(
    q: str | None = None, category: str | None = None, tag: str | None = None, featured: bool | None = None,
    page: int = Query(1, ge=1), page_size: int = Query(12, ge=1, le=50), db: AsyncSession = Depends(get_db),
):
    stmt = select(BlogPost).where(_published())
    if q:
        stmt = stmt.where(or_(BlogPost.title.ilike(f"%{q}%"), BlogPost.excerpt.ilike(f"%{q}%")))
    if category:
        stmt = stmt.where(BlogPost.category_id == select(BlogCategory.id).where(BlogCategory.slug == category).scalar_subquery())
    if tag:
        stmt = stmt.where(BlogPost.tags.contains([tag]))
    if featured is not None:
        stmt = stmt.where(BlogPost.is_featured.is_(featured))
    stmt = stmt.order_by(BlogPost.published_at.desc())
    total = (await db.execute(select(func.count()).select_from(stmt.order_by(None).subquery()))).scalar_one()
    rows = (await db.execute(stmt.limit(page_size).offset((page - 1) * page_size))).scalars().all()
    return page_out(await _blog_out(db, list(rows)), total, page, page_size)


@router.get("/blog/{slug}")
async def blog_detail(slug: str, db: AsyncSession = Depends(get_db)):
    p = (await db.execute(select(BlogPost).where(BlogPost.slug == slug, _published()))).scalars().first()
    if not p:
        raise HTTPException(404, "Post not found")
    d = (await _blog_out(db, [p], full=True))[0]
    rel_stmt = select(BlogPost).where(_published(), BlogPost.id != p.id)
    if p.category_id:
        rel_stmt = rel_stmt.where(BlogPost.category_id == p.category_id)
    rel = list((await db.execute(rel_stmt.order_by(BlogPost.published_at.desc()).limit(3))).scalars().all())
    if len(rel) < 3:  # top up with latest posts from other categories
        more = (await db.execute(select(BlogPost).where(_published(), BlogPost.id != p.id).order_by(BlogPost.published_at.desc()).limit(3))).scalars().all()
        rel = list({r.id: r for r in [*rel, *more]}.values())[:3]
    d["related"] = await _blog_out(db, rel)
    return d


# ---------------- offers / jobs ----------------
@router.get("/offers/active")
async def active_offers(kind: str | None = None, db: AsyncSession = Depends(get_db)):
    now = datetime.now(UTC)
    stmt = select(Offer).where(
        Offer.is_active.is_(True), or_(Offer.starts_at.is_(None), Offer.starts_at <= now), or_(Offer.ends_at.is_(None), Offer.ends_at >= now)
    )
    if kind:
        stmt = stmt.where(Offer.kind == kind)
    rows = (await db.execute(stmt.order_by(Offer.created_at.desc()))).scalars().all()
    return page_out([_pub(r) for r in rows], len(rows), 1, max(len(rows), 1))


@router.get("/jobs")
async def list_jobs(db: AsyncSession = Depends(get_db)):
    rows = (await db.execute(select(JobPosting).where(JobPosting.is_active.is_(True)).order_by(JobPosting.created_at.desc()))).scalars().all()
    return page_out([_pub(r, {"description_html"}) for r in rows], len(rows), 1, max(len(rows), 1))


@router.get("/jobs/{slug}")
async def job_detail(slug: str, db: AsyncSession = Depends(get_db)):
    j = (await db.execute(select(JobPosting).where(JobPosting.slug == slug, JobPosting.is_active.is_(True)))).scalars().first()
    if not j:
        raise HTTPException(404, "Job not found")
    return _pub(j)


# ---------------- sitemap / redirects ----------------
def _indexable(seo: dict | None) -> bool:
    return not (seo or {}).get("noindex")


@router.get("/sitemap")
async def sitemap(db: AsyncSession = Depends(get_db)):
    base = settings.frontend_url
    items: list[dict] = []

    def add(path: str, lastmod, freq: str = "weekly", prio: float = 0.7):
        items.append({"path": path, "loc": base + path, "lastmod": lastmod.isoformat() if lastmod else None,
                      "changefreq": freq, "priority": prio})

    now = datetime.now(UTC)
    for path, prio in (("/memberships", 0.9), ("/classes", 0.8), ("/programs", 0.9), ("/locations", 0.9), ("/trainers", 0.7),
                       ("/blog", 0.8), ("/gallery", 0.5), ("/free-trial", 0.9), ("/faq", 0.6), ("/careers", 0.5)):
        add(path, now, "weekly", prio)
    for p in (await db.execute(select(Page).where(Page.status == "published", Page.deleted_at.is_(None)))).scalars():
        if _indexable(p.seo):
            add("/" if p.slug == "home" else f"/{p.slug}", p.updated_at, "weekly", 1.0 if p.slug == "home" else 0.6)
    for b in (await db.execute(select(Branch).where(Branch.is_active.is_(True), Branch.deleted_at.is_(None)))).scalars():
        if _indexable(b.seo):
            add(f"/locations/{b.slug}", b.updated_at, "weekly", 0.9)
    for p in (await db.execute(select(Program).where(Program.is_active.is_(True), Program.deleted_at.is_(None)))).scalars():
        if _indexable(p.seo):
            add(f"/programs/{p.slug}", p.updated_at, "monthly", 0.8)
    for t in (await db.execute(select(Trainer).where(Trainer.is_active.is_(True), Trainer.deleted_at.is_(None)))).scalars():
        add(f"/trainers/{t.slug}", t.updated_at, "monthly", 0.6)
    for c in (await db.execute(select(BlogCategory))).scalars():
        add(f"/blog/category/{c.slug}", c.updated_at, "weekly", 0.5)
    for p in (await db.execute(select(BlogPost).where(_published()))).scalars():
        if _indexable(p.seo):
            add(f"/blog/{p.slug}", p.updated_at, "monthly", 0.7)
    for j in (await db.execute(select(JobPosting).where(JobPosting.is_active.is_(True)))).scalars():
        add(f"/careers/{j.slug}", j.updated_at, "monthly", 0.4)
    return page_out(items, len(items), 1, max(len(items), 1)) | {"base_url": base}


@router.get("/redirects")
async def redirects(db: AsyncSession = Depends(get_db)):
    rows = (await db.execute(select(SeoRedirect).order_by(SeoRedirect.from_path))).scalars().all()
    items = [
        {"from_path": r.from_path, "to_path": r.to_path, "code": r.code, "source": r.from_path, "destination": r.to_path,
         "permanent": r.code in (301, 308)}
        for r in rows
    ]
    return page_out(items, len(items), 1, max(len(items), 1))


# ---------------- leads ----------------
class LeadIn(BaseModel):
    type: str = "contact"
    name: str = Field(min_length=2, max_length=150)
    phone: str | None = Field(default=None, max_length=30)
    email: EmailStr | None = None
    branch_id: uuid.UUID | None = None
    branch: str | None = None  # slug alternative
    program_id: uuid.UUID | None = None
    plan_id: uuid.UUID | None = None
    message: str | None = Field(default=None, max_length=4000)
    source: dict | None = None
    meta: dict | None = None
    website: str | None = None  # honeypot
    hp: str | None = None


LEAD_TYPES = {"free_trial", "contact", "enquiry", "franchise", "corporate", "callback", "career"}


@router.post("/leads", status_code=201, dependencies=[Depends(limiter("lead", 10, 600))])
async def create_lead(body: LeadIn, request: Request, db: AsyncSession = Depends(get_db)):
    if body.website or body.hp:  # bots: pretend success, store nothing
        return {"ok": True, "id": str(uuid.uuid4()), "whatsapp_url": None}
    if body.type not in LEAD_TYPES:
        raise HTTPException(422, f"type must be one of: {', '.join(sorted(LEAD_TYPES))}")
    phone = normalize_phone(body.phone)
    if not phone and not body.email:
        raise HTTPException(422, "Provide a phone number or an email")
    if body.type in ("free_trial", "callback") and not phone:
        raise HTTPException(422, "Phone number is required")
    bid = body.branch_id or (await _branch_id(db, body.branch) if body.branch else None)
    if bid and not await db.get(Branch, bid):
        raise HTTPException(422, "Unknown branch")
    ru = (body.meta or {}).get("resume_url")
    if ru is not None and not (isinstance(ru, str) and len(ru) <= 500 and re.match(r"^(https?://|/uploads/)", ru)):
        raise HTTPException(422, "meta.resume_url must be an http(s) or /uploads/ URL")
    lead = Lead(type=body.type, name=body.name.strip(), phone=phone, email=body.email.lower() if body.email else None,
                branch_id=bid, program_id=body.program_id, plan_id=body.plan_id, message=body.message,
                source=body.source or {}, meta=body.meta or {}, status="new", notes=[])
    db.add(lead)
    try:
        await db.flush()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(422, "Unknown program, plan or branch reference")
    text = f"New {body.type} lead: {lead.name} | {phone or ''} | {lead.email or ''}\n{lead.message or ''}"
    fire_and_forget(send_email(settings.leads_notify_email, f"[FitMindFlows] New {body.type} lead - {lead.name}", text))
    wa_text = quote(f"Hi FitMindFlows, I am {lead.name}. I just submitted a {body.type.replace('_', ' ')} request on your website.")
    return {"ok": True, "id": str(lead.id), "message": "Thanks! Our team will contact you shortly.",
            "whatsapp_url": f"https://wa.me/{settings.whatsapp_number}?text={wa_text}"}


@router.post("/uploads/resume", status_code=201, dependencies=[Depends(limiter("resume-upload", 5, 3600))])
async def upload_resume(file: UploadFile = File(...)):
    """Public CV upload for careers applications. Attach the returned `url` as `meta.resume_url` on POST /public/leads."""
    name = (file.filename or "resume").replace("\\", "/").rsplit("/", 1)[-1]
    ext = "." + name.rsplit(".", 1)[-1].lower() if "." in name else ""
    mime = (file.content_type or "").split(";")[0].strip().lower()
    spec = storage.RESUME_TYPES.get(mime)
    if not spec or ext != spec[0]:
        raise HTTPException(415, "Only PDF, DOC or DOCX resumes are accepted (mime type and file extension must match)")
    content = await file.read(storage.RESUME_MAX_BYTES + 1)
    if len(content) > storage.RESUME_MAX_BYTES:
        raise HTTPException(413, "Resume is too large (max 5MB)")
    if not content:
        raise HTTPException(422, "Empty file")
    if not any(content.startswith(m) for m in spec[1]):
        raise HTTPException(415, "File content does not match its type")
    url = await storage.save_upload(name, content, mime, subdir="resumes", ext=spec[0], token_len=32)
    absolute = url if url.startswith("http") else settings.api_url.rstrip("/") + url
    return {"url": absolute, "path": url, "filename": name[:120], "size": len(content)}


class NewsletterIn(BaseModel):
    email: EmailStr
    source: str | None = None
    website: str | None = None


@router.post("/newsletter", status_code=201, dependencies=[Depends(limiter("newsletter", 10, 600))])
async def newsletter(body: NewsletterIn, db: AsyncSession = Depends(get_db)):
    if body.website:
        return {"ok": True}
    email = body.email.lower()
    if not (await db.execute(select(NewsletterSubscriber.id).where(NewsletterSubscriber.email == email))).first():
        db.add(NewsletterSubscriber(email=email, source=body.source))
    return {"ok": True, "message": "You are subscribed."}


# ---------------- search ----------------
@router.get("/search")
async def search(q: str = Query(..., min_length=2, max_length=80), limit: int = Query(6, ge=1, le=20), db: AsyncSession = Depends(get_db)):
    like = f"%{re.sub(r'[%_]', '', q)}%"
    results: list[dict] = []
    for p in (await db.execute(select(Program).where(Program.is_active.is_(True), Program.deleted_at.is_(None), or_(Program.title.ilike(like), Program.tagline.ilike(like))).limit(limit))).scalars():
        results.append({"type": "program", "title": p.title, "url": f"/programs/{p.slug}", "excerpt": p.tagline, "image": p.image})
    for b in (await db.execute(select(Branch).where(Branch.is_active.is_(True), Branch.deleted_at.is_(None), or_(Branch.name.ilike(like), Branch.address.ilike(like), Branch.city.ilike(like))).limit(limit))).scalars():
        results.append({"type": "branch", "title": b.name, "url": f"/locations/{b.slug}", "excerpt": b.address, "image": b.hero_image})
    for t in (await db.execute(select(Trainer).where(Trainer.is_active.is_(True), Trainer.deleted_at.is_(None), Trainer.name.ilike(like)).limit(limit))).scalars():
        results.append({"type": "trainer", "title": t.name, "url": f"/trainers/{t.slug}", "excerpt": ", ".join(t.specialties or []), "image": t.photo})
    for p in (await db.execute(select(BlogPost).where(_published(), or_(BlogPost.title.ilike(like), BlogPost.excerpt.ilike(like))).order_by(BlogPost.published_at.desc()).limit(limit))).scalars():
        results.append({"type": "blog", "title": p.title, "url": f"/blog/{p.slug}", "excerpt": p.excerpt, "image": p.cover_image})
    for p in (await db.execute(select(Plan).where(Plan.is_active.is_(True), Plan.deleted_at.is_(None), Plan.name.ilike(like)).limit(limit))).scalars():
        results.append({"type": "plan", "title": p.name, "url": "/memberships", "excerpt": p.description, "image": None})
    return {"q": q, "items": results, "results": results, "total": len(results), "page": 1, "page_size": len(results) or 1}


# ---------------- coupons ----------------
class CouponIn(BaseModel):
    code: str = Field(min_length=2, max_length=50)
    plan_id: uuid.UUID | None = None
    amount: float | None = None


@router.post("/coupons/validate", dependencies=[Depends(limiter("coupon", 30, 300))])
async def validate_coupon(body: CouponIn, db: AsyncSession = Depends(get_db)):
    plan = await db.get(Plan, body.plan_id) if body.plan_id else None
    amount = money(plan.price if plan else (body.amount or 0))
    try:
        c, disc = await find_coupon(db, body.code, plan, amount)
    except CouponError as e:
        return {"valid": False, "message": str(e), "code": body.code.upper(), "discount": 0, "final_amount": float(amount)}
    return {"valid": True, "message": "Coupon applied", "code": c.code, "type": c.type, "value": float(c.value),
            "discount": float(disc), "final_amount": float(amount - disc)}


# ---------------- referral lookup ----------------
@router.get("/referral/{code}", dependencies=[Depends(limiter("referral-lookup", 30, 60))])
async def referral_lookup(code: str, response: Response, db: AsyncSession = Depends(get_db)):
    """Is this referral code real? Reveals only the referrer's first name (never email/phone/id). Not cached (see main.py) so the
    per-IP rate limit applies to every call and codes can't be enumerated."""
    from app.services import referrals as svc

    response.headers["Cache-Control"] = "no-store"
    referrer = await svc.find_referrer(db, code)
    if not referrer:
        return {"valid": False, "referrer_first_name": None, "referee_discount_percent": 0}
    return {"valid": True, "referrer_first_name": svc.first_name(referrer.full_name), "referee_discount_percent": await svc.discount_percent_setting(db)}
