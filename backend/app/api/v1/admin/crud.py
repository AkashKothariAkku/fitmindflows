"""Reusable generic admin CRUD router factory (search/sort/filter/paginate/CSV export/audit)."""
import csv
import io
import uuid
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, time, timedelta
from zoneinfo import ZoneInfo
from decimal import Decimal, InvalidOperation
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import Response
from sqlalchemy import Table, Uuid, and_, delete, func, insert, or_, select
from sqlalchemy import Boolean, Date, DateTime, Integer, Numeric, String, Text, Time
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.cache import cache_invalidate
from app.core.deps import AuthUser, require_permission
from app.db.session import get_db
from app.services.common import HIDDEN, audit, jsonable, revalidate, serialize

Hook = Callable[..., Awaitable[None]]


@dataclass
class CrudConfig:
    path: str
    model: Any
    resource: str  # permission resource
    search: list[str] = field(default_factory=list)
    filters: list[str] = field(default_factory=list)
    sort_default: str = "-created_at"
    m2m: dict[str, tuple[Table, str, str]] = field(default_factory=dict)
    choices: dict[str, set[str]] = field(default_factory=dict)
    readonly: set[str] = field(default_factory=lambda: {"id", "created_at", "updated_at", "deleted_at"})
    exclude_out: set[str] = field(default_factory=set)
    pre_save: Hook | None = None  # async (data, au, db, obj_or_None)
    post_save: Hook | None = None  # async (obj, au, db, payload, request)
    post_out: Callable[[list[dict], AsyncSession], Awaitable[None]] | None = None
    scope: Callable[[Any, AuthUser], Any] | None = None  # stmt filter for trainer etc.
    tags: list[str] = field(default_factory=lambda: ["all"])
    protect_delete: Callable[[Any], str | None] | None = None
    export_only: bool = False
    content: bool = True  # ping Next revalidate after write
    pk_is_uuid: bool = True
    date_range: str | None = None  # datetime/date column filtered by ?from= / ?to= (ISO date or datetime)


def _cols(model):
    return {c.key: c for c in model.__mapper__.columns}


IST = ZoneInfo("Asia/Kolkata")


def parse_bound(v: str, end: bool) -> tuple[datetime, bool]:
    """ISO date/datetime -> (aware datetime, inclusive?). A bare date is a whole IST day: `to` becomes the next midnight (exclusive)."""
    v = v.strip()
    try:
        if len(v) <= 10:
            d = datetime.combine(date.fromisoformat(v), time.min, tzinfo=IST)
            return (d + timedelta(days=1), False) if end else (d, True)
        d = datetime.fromisoformat(v.replace("Z", "+00:00"))
        return (d if d.tzinfo else d.replace(tzinfo=IST)), True
    except ValueError:
        raise HTTPException(422, "from/to must be ISO dates or datetimes")


def _relation_specs():
    """FK column -> (related model, display attribute, output key). Applied only where the model has that FK column."""
    from app.models import BlogCategory, Branch, Plan, Program, Trainer, User

    return {
        "branch_id": (Branch, "name", "branch_name"),
        "trainer_id": (Trainer, "name", "trainer_name"),
        "program_id": (Program, "title", "program_title"),
        "plan_id": (Plan, "name", "plan_name"),
        "category_id": (BlogCategory, "name", "category_name"),
        "author_id": (User, "full_name", "author_name"),
        "user_id": (User, "full_name", "user_name"),
        "assigned_to": (User, "full_name", "assigned_to_name"),
        "created_by": (User, "full_name", "created_by_name"),
    }


async def add_relation_names(model, items: list[dict], db: AsyncSession) -> None:
    """Read-only `*_name` companions for FK columns (adds keys, never changes existing ones)."""
    cols = _cols(model)
    for fk, (rel_model, attr, out_key) in _relation_specs().items():
        if fk not in cols:
            continue
        ids = {uuid.UUID(str(it[fk])) for it in items if it.get(fk)}
        names: dict = {}
        if ids:
            rows = (await db.execute(select(rel_model.id, getattr(rel_model, attr)).where(rel_model.id.in_(ids)))).all()
            names = {str(i): n for i, n in rows}
        for it in items:
            if out_key not in it:
                it[out_key] = names.get(str(it.get(fk))) if it.get(fk) else None


def coerce(col, v: Any) -> Any:
    """Convert JSON value to the python type of the SQLAlchemy column."""
    t = col.type
    if v is None:
        return None
    if isinstance(v, str) and v.strip() == "" and not isinstance(t, (String, Text)):
        return None
    try:
        if isinstance(t, (Uuid, UUID)):
            return v if isinstance(v, uuid.UUID) else uuid.UUID(str(v))
        if isinstance(t, DateTime):
            if isinstance(v, datetime):
                d = v
            else:
                d = datetime.fromisoformat(str(v).replace("Z", "+00:00"))
            return d if d.tzinfo else d.replace(tzinfo=UTC)
        if isinstance(t, Date):
            return v if isinstance(v, date) else date.fromisoformat(str(v)[:10])
        if isinstance(t, Time):
            return v if isinstance(v, time) else time.fromisoformat(str(v))
        if isinstance(t, Boolean):
            if isinstance(v, str):
                return v.lower() in ("1", "true", "yes", "on")
            return bool(v)
        if isinstance(t, Integer):
            return int(v)
        if isinstance(t, Numeric):
            return Decimal(str(v))
        if isinstance(t, JSONB):
            return v
        return str(v) if not isinstance(v, str) else v
    except (ValueError, TypeError, InvalidOperation):
        raise HTTPException(422, f"Invalid value for '{col.key}'")


def clean_payload(cfg: CrudConfig, payload: dict, creating: bool) -> dict:
    cols = _cols(cfg.model)
    out: dict[str, Any] = {}
    for k, v in payload.items():
        if k in cols and k not in cfg.readonly and k not in HIDDEN:
            out[k] = coerce(cols[k], v)
    for k, allowed in cfg.choices.items():
        if k in out and out[k] is not None and out[k] not in allowed:
            raise HTTPException(422, f"'{k}' must be one of: {', '.join(sorted(allowed))}")
    return out


def check_required(cfg: CrudConfig, data: dict) -> None:
    missing = [
        k for k, c in _cols(cfg.model).items()
        if not c.nullable and c.default is None and c.server_default is None and not c.primary_key
        and k not in cfg.readonly and data.get(k) is None
    ]
    if missing:
        raise HTTPException(422, f"Missing required field(s): {', '.join(missing)}")


async def _load_m2m(cfg: CrudConfig, db: AsyncSession, ids: list) -> dict[str, dict]:
    res: dict[str, dict] = {}
    for fname, (table, self_col, other_col) in cfg.m2m.items():
        rows = (
            await db.execute(select(table.c[self_col], table.c[other_col]).where(table.c[self_col].in_(ids)))
        ).all()
        m: dict = {}
        for a, b in rows:
            m.setdefault(a, []).append(str(b))
        res[fname] = m
    return res


async def _set_m2m(cfg: CrudConfig, db: AsyncSession, pk, payload: dict) -> None:
    for fname, (table, self_col, other_col) in cfg.m2m.items():
        if fname in payload and payload[fname] is not None:
            await db.execute(delete(table).where(table.c[self_col] == pk))
            for oid in dict.fromkeys(payload[fname]):
                await db.execute(insert(table).values({self_col: pk, other_col: uuid.UUID(str(oid))}))


async def out_items(cfg: CrudConfig, db: AsyncSession, objs: list) -> list[dict]:
    items = [serialize(o, cfg.exclude_out) for o in objs]
    if objs and cfg.m2m:
        pk_name = cfg.model.__mapper__.primary_key[0].key
        m = await _load_m2m(cfg, db, [getattr(o, pk_name) for o in objs])
        for it, o in zip(items, objs):
            for fname in cfg.m2m:
                it[fname] = m[fname].get(getattr(o, pk_name), [])
    if items:
        await add_relation_names(cfg.model, items, db)
    if cfg.post_out:
        await cfg.post_out(items, db)
    return items


def base_stmt(cfg: CrudConfig, au: AuthUser):
    M = cfg.model
    stmt = select(M)
    cols = _cols(M)
    if "deleted_at" in cols:
        stmt = stmt.where(M.deleted_at.is_(None))
    if au.branch_id:
        if "branch_id" in cols:
            stmt = stmt.where(or_(M.branch_id == au.branch_id, M.branch_id.is_(None)) if cfg.path == "plans" else M.branch_id == au.branch_id)
        elif cfg.path == "branches":
            stmt = stmt.where(M.id == au.branch_id)
    if cfg.scope:
        stmt = cfg.scope(stmt, au)
    return stmt


def apply_query(cfg: CrudConfig, stmt, params: dict[str, Any]):
    M = cfg.model
    cols = _cols(M)
    q = params.get("q")
    if q and cfg.search:
        like = f"%{q}%"
        stmt = stmt.where(or_(*[cols[c].cast(String).ilike(like) for c in cfg.search if c in cols]))
    for f in cfg.filters:
        # `page` is also the pagination param, so a `page` column filter uses `filter_page`
        v = params.get("filter_page") if f == "page" else params.get(f)
        if v is not None and v != "" and f in cols:
            stmt = stmt.where(cols[f] == coerce(cols[f], v))
    if cfg.date_range and cfg.date_range in cols:
        dc = cols[cfg.date_range]
        if params.get("from"):
            stmt = stmt.where(dc >= parse_bound(params["from"], False)[0])
        if params.get("to"):
            b, inclusive = parse_bound(params["to"], True)
            stmt = stmt.where(dc <= b if inclusive else dc < b)
    sort = params.get("sort") or cfg.sort_default
    order = []
    for part in str(sort).split(",")[:3]:
        desc = part.startswith("-")
        name = part.lstrip("-+ ")
        # only real, non-hidden table columns are sortable (never arbitrary attributes, never password_hash etc.)
        if name in cols and name not in HIDDEN and name not in cfg.exclude_out:
            order.append(cols[name].desc() if desc else cols[name].asc())
    return stmt.order_by(*order) if order else stmt


def make_crud_router(cfg: CrudConfig) -> APIRouter:
    r = APIRouter()
    M = cfg.model
    res = cfg.resource
    pk_col = M.__mapper__.primary_key[0]
    cols = _cols(M)

    def pk_val(raw: str):
        return coerce(pk_col, raw) if cfg.pk_is_uuid else raw

    async def get_obj(db: AsyncSession, au: AuthUser, raw_id: str):
        try:
            pk = pk_val(raw_id)
        except HTTPException:
            raise HTTPException(404, "Not found")
        obj = (await db.execute(base_stmt(cfg, au).where(pk_col == pk))).scalars().first()
        if not obj:
            raise HTTPException(404, "Not found")
        return obj

    async def finish(db: AsyncSession) -> None:
        await db.commit()
        await cache_invalidate()
        if cfg.content:
            revalidate(cfg.tags)

    @r.get("", dependencies=[])
    async def list_items(
        request: Request,
        page: int = Query(1, ge=1),
        page_size: int = Query(20, ge=1, le=200),
        au: AuthUser = Depends(require_permission(f"{res}:read")),
        db: AsyncSession = Depends(get_db),
    ):
        params = dict(request.query_params)
        stmt = apply_query(cfg, base_stmt(cfg, au), params)
        total = (await db.execute(select(func.count()).select_from(stmt.order_by(None).subquery()))).scalar_one()
        objs = (await db.execute(stmt.limit(page_size).offset((page - 1) * page_size))).scalars().all()
        return {"items": await out_items(cfg, db, list(objs)), "total": total, "page": page, "page_size": page_size}

    if cfg.export_only:
        return r

    @r.get("/{item_id}")
    async def get_item(
        item_id: str,
        au: AuthUser = Depends(require_permission(f"{res}:read")),
        db: AsyncSession = Depends(get_db),
    ):
        obj = await get_obj(db, au, item_id)
        return (await out_items(cfg, db, [obj]))[0]

    @r.post("", status_code=201)
    async def create_item(
        request: Request,
        payload: dict[str, Any],
        au: AuthUser = Depends(require_permission(f"{res}:create")),
        db: AsyncSession = Depends(get_db),
    ):
        data = clean_payload(cfg, payload, creating=True)
        if au.branch_id and "branch_id" in cols:
            data["branch_id"] = au.branch_id
        if cfg.pre_save:
            await cfg.pre_save(data, au, db, None, payload)
        check_required(cfg, data)
        obj = M(**data)
        db.add(obj)
        try:
            await db.flush()
            await _set_m2m(cfg, db, getattr(obj, pk_col.key), payload)
            if cfg.post_save:
                await cfg.post_save(obj, au, db, payload, request)
        except IntegrityError as e:
            await db.rollback()
            raise HTTPException(409, _integrity_msg(e))
        out = (await out_items(cfg, db, [obj]))[0]
        await audit(db, request, au.id, "create", cfg.path, getattr(obj, pk_col.key), jsonable(out))
        await finish(db)
        return out

    @r.patch("/{item_id}")
    async def update_item(
        item_id: str,
        request: Request,
        payload: dict[str, Any],
        au: AuthUser = Depends(require_permission(f"{res}:update")),
        db: AsyncSession = Depends(get_db),
    ):
        obj = await get_obj(db, au, item_id)
        data = clean_payload(cfg, payload, creating=False)
        if au.branch_id and "branch_id" in cols:
            data.pop("branch_id", None)
        if cfg.pre_save:
            await cfg.pre_save(data, au, db, obj, payload)
        diff = {}
        for k, v in data.items():
            old = getattr(obj, k)
            if old != v:
                diff[k] = [jsonable(old) if k != "password_hash" else "***", jsonable(v) if k != "password_hash" else "***"]
                setattr(obj, k, v)
        try:
            await db.flush()
            await _set_m2m(cfg, db, getattr(obj, pk_col.key), payload)
            if cfg.post_save:
                await cfg.post_save(obj, au, db, payload, request)
        except IntegrityError as e:
            await db.rollback()
            raise HTTPException(409, _integrity_msg(e))
        await db.refresh(obj)
        out = (await out_items(cfg, db, [obj]))[0]
        for f in cfg.m2m:
            if f in payload:
                diff[f] = "updated"
        await audit(db, request, au.id, "update", cfg.path, getattr(obj, pk_col.key), diff)
        await finish(db)
        return out

    @r.delete("/{item_id}")
    async def delete_item(
        item_id: str,
        request: Request,
        au: AuthUser = Depends(require_permission(f"{res}:delete")),
        db: AsyncSession = Depends(get_db),
    ):
        obj = await get_obj(db, au, item_id)
        if cfg.protect_delete and (msg := cfg.protect_delete(obj)):
            raise HTTPException(409, msg)
        snapshot = serialize(obj, cfg.exclude_out)
        if "deleted_at" in cols:
            obj.deleted_at = datetime.now(UTC)
            suffix = f"--del-{uuid.uuid4().hex[:6]}"
            for uniq in ("slug", "email"):
                if uniq in cols and getattr(obj, uniq):
                    setattr(obj, uniq, str(getattr(obj, uniq))[: 140] + suffix)
            if hasattr(obj, "phone") and "phone" in cols:
                obj.phone = None if cfg.path == "users" else obj.phone
            if "is_active" in cols:
                obj.is_active = False
        else:
            try:
                await db.delete(obj)
                await db.flush()
            except IntegrityError as e:
                await db.rollback()
                raise HTTPException(409, _integrity_msg(e))
        await audit(db, request, au.id, "delete", cfg.path, getattr(obj, pk_col.key), snapshot)
        await finish(db)
        return {"ok": True}

    return r


def _integrity_msg(e: IntegrityError) -> str:
    m = str(getattr(e, "orig", e))
    if "unique" in m.lower() or "duplicate" in m.lower():
        return "A record with the same unique value already exists"
    if "foreign key" in m.lower():
        return "Referenced record does not exist or is still in use"
    return "Database constraint violated"


def csv_response(rows: list[dict], name: str) -> Response:
    buf = io.StringIO()
    if rows:
        keys = list(rows[0].keys())
        w = csv.DictWriter(buf, fieldnames=keys, extrasaction="ignore")
        w.writeheader()
        for row in rows:
            w.writerow({k: (str(v) if isinstance(v, (dict, list)) else v) for k, v in row.items()})
    return Response(
        buf.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{name}.csv"'},
    )
