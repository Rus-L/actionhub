"""Move a task from «Готово» to «Архив» on the next account day."""

from datetime import UTC, datetime
from uuid import UUID
from zoneinfo import ZoneInfo

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import utcnow
from app.models.object import ObjectItem, TaskDetails
from app.models.settings import UserSettings


def due_for_archive(done_at: datetime, now: datetime, zone_name: str) -> bool:
    """True once the account's calendar date is after the day the task was marked done."""
    zone = ZoneInfo(zone_name)
    finished = done_at if done_at.tzinfo is not None else done_at.replace(tzinfo=UTC)
    moment = now if now.tzinfo is not None else now.replace(tzinfo=UTC)
    return finished.astimezone(zone).date() < moment.astimezone(zone).date()


async def archive_done_tasks(db: AsyncSession, user_id: UUID | None = None) -> None:
    query = (
        select(TaskDetails, ObjectItem, UserSettings.timezone)
        .join(ObjectItem, ObjectItem.id == TaskDetails.object_id)
        .join(UserSettings, UserSettings.user_id == ObjectItem.user_id)
        .where(
            ObjectItem.deleted_at.is_(None),
            TaskDetails.status == "done",
            TaskDetails.done_at.is_not(None),
        )
    )
    if user_id is not None:
        query = query.where(ObjectItem.user_id == user_id)
    rows = (await db.execute(query)).all()
    now = utcnow()
    changed = False
    for details, item, zone_name in rows:
        if details.done_at is not None and due_for_archive(details.done_at, now, zone_name):
            details.status = "archived"
            item.updated_at = now
            changed = True
    if changed:
        await db.commit()
