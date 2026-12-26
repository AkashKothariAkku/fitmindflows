import uuid
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import ClassSession, ClassTemplate

IST = ZoneInfo("Asia/Kolkata")


async def generate_sessions(
    db: AsyncSession, days: int = 14, start: date | None = None, branch_id: uuid.UUID | None = None,
    template_id: uuid.UUID | None = None,
) -> int:
    """Create class_sessions from active templates for the next `days` days (idempotent). Returns #created."""
    start = start or datetime.now(IST).date()
    stmt = select(ClassTemplate).where(ClassTemplate.is_active.is_(True))
    if branch_id:
        stmt = stmt.where(ClassTemplate.branch_id == branch_id)
    if template_id:
        stmt = stmt.where(ClassTemplate.id == template_id)
    templates = (await db.execute(stmt)).scalars().all()
    if not templates:
        return 0
    window_start = datetime.combine(start, datetime.min.time(), tzinfo=IST)
    window_end = window_start + timedelta(days=days)
    existing = {
        (s.template_id, s.starts_at)
        for s in (
            await db.execute(
                select(ClassSession).where(
                    ClassSession.template_id.in_([t.id for t in templates]),
                    ClassSession.starts_at >= window_start, ClassSession.starts_at < window_end,
                )
            )
        ).scalars()
    }
    created = 0
    for offset in range(days):
        day = start + timedelta(days=offset)
        for t in templates:
            if t.weekday != day.weekday():
                continue
            s_at = datetime.combine(day, t.start_time, tzinfo=IST)
            e_at = datetime.combine(day, t.end_time, tzinfo=IST)
            if (t.id, s_at) in existing:
                continue
            db.add(ClassSession(template_id=t.id, branch_id=t.branch_id, trainer_id=t.trainer_id, program_id=t.program_id,
                                title=t.title, room=t.room, starts_at=s_at, ends_at=e_at, capacity=t.capacity))
            created += 1
    await db.flush()
    return created
