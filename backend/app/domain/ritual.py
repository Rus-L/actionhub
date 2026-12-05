"""Утро и вечер сегодняшнего дня. Время ставит пользователь, занятость совпадает с сеткой."""

from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta
from uuid import UUID
from zoneinfo import ZoneInfo

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import utcnow
from app.domain.errors import NotFound, RitualDay, RitualHidden, RitualPickTaken
from app.domain.recurrence import account_date
from app.domain.road import layout_road
from app.domain.tombstone import mark_deleted
from app.domain.work import WorkService
from app.models.object import ObjectItem, TaskBlock, TaskDetails
from app.models.ritual import DayClosure, RitualPick
from app.models.settings import UserSettings
from app.models.user import User

_RANK = {"road": 0, "buffer": 1, "event": 2, "block": 3}


@dataclass
class RitualSpan:
    starts_at: datetime
    ends_at: datetime


@dataclass
class OccupiedSpan:
    kind: str
    title: str
    starts_at: datetime
    ends_at: datetime


@dataclass
class RitualChoice:
    position: int
    task_id: UUID
    title: str
    status: str
    starts_at: datetime | None
    ends_at: datetime | None


@dataclass
class RitualTask:
    id: UUID
    title: str
    status: str


@dataclass
class RitualDayView:
    local_date: date
    closed_at: datetime | None
    picks: list[RitualChoice]
    tasks: list[RitualTask]
    occupied: list[OccupiedSpan]
    free: list[RitualSpan]


class RitualService:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db
        self.work = WorkService(db)

    async def today(self, user: User, settings: UserSettings) -> RitualDayView:
        zone = settings.timezone
        local = account_date(utcnow(), zone)
        return await self._view(user, settings, local, zone)

    async def choose(
        self,
        user: User,
        settings: UserSettings,
        position: int,
        task_id: UUID,
        starts_at: datetime | None,
    ) -> RitualDayView:
        zone = settings.timezone
        local = account_date(utcnow(), zone)
        item, details = await self._task(user, task_id)
        row = await self._pick(user.id, local, position)
        if details.status in settings.hidden_task_statuses and (
            row is None or row.object_id != item.id
        ):
            raise RitualHidden()
        other = await self.db.scalar(
            select(RitualPick).where(
                RitualPick.user_id == user.id,
                RitualPick.local_date == local,
                RitualPick.object_id == item.id,
                RitualPick.position != position,
            )
        )
        if other is not None:
            raise RitualPickTaken()
        if starts_at is not None:
            placed = _aware(starts_at)
            if account_date(placed, zone) != local:
                raise RitualDay()
            await self._place(item, details, placed, zone, local)
        if row is None:
            self.db.add(
                RitualPick(
                    user_id=user.id,
                    local_date=local,
                    object_id=item.id,
                    position=position,
                    updated_at=utcnow(),
                )
            )
        else:
            row.object_id = item.id
            row.updated_at = utcnow()
        await self.db.commit()
        return await self._view(user, settings, local, zone)

    async def clear(self, user: User, settings: UserSettings, position: int) -> RitualDayView:
        zone = settings.timezone
        local = account_date(utcnow(), zone)
        row = await self._pick(user.id, local, position)
        if row is not None:
            mark_deleted(self.db, user.id, "ritual", row.id)
            await self.db.delete(row)
        await self.db.commit()
        return await self._view(user, settings, local, zone)

    async def close(self, user: User, settings: UserSettings) -> RitualDayView:
        zone = settings.timezone
        local = account_date(utcnow(), zone)
        existing = await self._closure(user.id, local)
        if existing is None:
            self.db.add(DayClosure(user_id=user.id, local_date=local, closed_at=utcnow()))
            await self.db.commit()
        return await self._view(user, settings, local, zone)

    async def _view(
        self, user: User, settings: UserSettings, local: date, zone: str
    ) -> RitualDayView:
        clock = ZoneInfo(zone)
        start = datetime.combine(local, time.min, tzinfo=clock)
        end = start + timedelta(days=1)
        occupied = await self._occupied(user, zone, start, end)
        closure = await self._closure(user.id, local)
        picks = await self._choices(user, local, zone)
        hidden = set(settings.hidden_task_statuses)
        tasks = await self._open_tasks(user, hidden)
        return RitualDayView(
            local_date=local,
            closed_at=closure.closed_at if closure else None,
            picks=picks,
            tasks=tasks,
            occupied=occupied,
            free=_free(start, end, occupied),
        )

    async def _occupied(
        self, user: User, zone: str, start: datetime, end: datetime
    ) -> list[OccupiedSpan]:
        spans: list[OccupiedSpan] = []
        for event in await self.work.list_events(user, start, end):
            if event.rrule:
                continue
            _cover(
                spans,
                "event",
                event.title,
                event.starts_at,
                event.ends_at,
                event.buffer_before_minutes,
                event.buffer_after_minutes,
                event.travel_minutes,
                event.route_points,
            )
        for item in await self.work.list_event_occurrences(user, start, end, zone):
            _cover(
                spans,
                "event",
                item.title,
                item.starts_at,
                item.ends_at,
                item.buffer_before_minutes,
                item.buffer_after_minutes,
                item.travel_minutes,
                item.route_points,
            )
        for block in await self.work.list_blocks(user, start, end):
            _cover(
                spans,
                "block",
                block.title,
                block.starts_at,
                block.ends_at,
                block.buffer_before_minutes,
                block.buffer_after_minutes,
                block.travel_minutes,
                block.route_points,
            )
        for item in await self.work.list_occurrences(user, start, end, zone):
            spans.append(OccupiedSpan("block", item.title, item.starts_at, item.ends_at))
        return sorted(spans, key=lambda row: (row.starts_at, _RANK[row.kind], row.title))

    async def _choices(self, user: User, local: date, zone: str) -> list[RitualChoice]:
        rows = await self.db.scalars(
            select(RitualPick)
            .where(RitualPick.user_id == user.id, RitualPick.local_date == local)
            .order_by(RitualPick.position)
        )
        found: list[RitualChoice] = []
        for pick in rows:
            item = await self.db.get(ObjectItem, pick.object_id)
            if item is None or item.deleted_at is not None or item.type != "task":
                continue
            details = await self.db.get(TaskDetails, item.id)
            if details is None:
                continue
            placed = await self._today_block(item.id, local, zone)
            found.append(
                RitualChoice(
                    position=pick.position,
                    task_id=item.id,
                    title=item.title,
                    status=details.status,
                    starts_at=placed.starts_at if placed else None,
                    ends_at=placed.ends_at if placed else None,
                )
            )
        return found

    async def _open_tasks(self, user: User, hidden: set[str]) -> list[RitualTask]:
        rows = (
            await self.db.execute(
                select(ObjectItem, TaskDetails)
                .join(TaskDetails, TaskDetails.object_id == ObjectItem.id)
                .where(
                    ObjectItem.user_id == user.id,
                    ObjectItem.type == "task",
                    ObjectItem.deleted_at.is_(None),
                )
                .order_by(ObjectItem.title)
            )
        ).all()
        return [
            RitualTask(item.id, item.title, details.status)
            for item, details in rows
            if details.status not in hidden
        ]

    async def _place(
        self,
        item: ObjectItem,
        details: TaskDetails,
        starts_at: datetime,
        zone: str,
        local: date,
    ) -> None:
        if details.duration_minutes is None:
            details.duration_minutes = 30
        length = timedelta(minutes=details.duration_minutes)
        current = await self._today_block(item.id, local, zone)
        if current is None:
            self.db.add(
                TaskBlock(object_id=item.id, starts_at=starts_at, ends_at=starts_at + length)
            )
        else:
            current.starts_at = starts_at
            current.ends_at = starts_at + (current.ends_at - current.starts_at)
        item.updated_at = utcnow()

    async def _today_block(self, task_id: UUID, local: date, zone: str) -> TaskBlock | None:
        rows = await self.db.scalars(
            select(TaskBlock).where(TaskBlock.object_id == task_id).order_by(TaskBlock.starts_at)
        )
        for block in rows:
            if account_date(block.starts_at, zone) == local:
                return block
        return None

    async def _task(self, user: User, task_id: UUID) -> tuple[ObjectItem, TaskDetails]:
        item = await self.db.get(ObjectItem, task_id)
        details = await self.db.get(TaskDetails, task_id)
        if (
            item is None
            or details is None
            or item.user_id != user.id
            or item.type != "task"
            or item.deleted_at is not None
        ):
            raise NotFound()
        return item, details

    async def _pick(self, user_id: UUID, local: date, position: int) -> RitualPick | None:
        return await self.db.scalar(
            select(RitualPick).where(
                RitualPick.user_id == user_id,
                RitualPick.local_date == local,
                RitualPick.position == position,
            )
        )

    async def _closure(self, user_id: UUID, local: date) -> DayClosure | None:
        return await self.db.scalar(
            select(DayClosure).where(DayClosure.user_id == user_id, DayClosure.local_date == local)
        )


def _cover(
    spans: list[OccupiedSpan],
    kind: str,
    title: str,
    starts_at: datetime,
    ends_at: datetime,
    before: int | None,
    after: int | None,
    travel: int | None,
    points: list[str],
) -> None:
    start = _aware(starts_at)
    end = _aware(ends_at)
    if before:
        spans.append(
            OccupiedSpan("buffer", title, start - timedelta(minutes=before), start)
        )
    spans.append(OccupiedSpan(kind, title, start, end))
    if after:
        spans.append(OccupiedSpan("buffer", title, end, end + timedelta(minutes=after)))
    road = layout_road(start, before, travel)
    if road is None:
        return
    label = next((point for point in points if point.strip()), title)
    spans.append(OccupiedSpan("road", label, road.road_start, road.road_end))


def _free(start: datetime, end: datetime, occupied: list[OccupiedSpan]) -> list[RitualSpan]:
    pieces: list[tuple[datetime, datetime]] = []
    for row in occupied:
        left = max(_aware(row.starts_at), start)
        right = min(_aware(row.ends_at), end)
        if right <= left:
            continue
        if pieces and left <= pieces[-1][1]:
            pieces[-1] = (pieces[-1][0], max(pieces[-1][1], right))
        else:
            pieces.append((left, right))
    pieces.sort()
    merged: list[tuple[datetime, datetime]] = []
    for left, right in pieces:
        if merged and left <= merged[-1][1]:
            merged[-1] = (merged[-1][0], max(merged[-1][1], right))
        else:
            merged.append((left, right))
    free: list[RitualSpan] = []
    cursor = start
    for left, right in merged:
        if left > cursor:
            free.append(RitualSpan(cursor, left))
        cursor = max(cursor, right)
    if cursor < end:
        free.append(RitualSpan(cursor, end))
    return free


def _aware(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=UTC)
    return value.astimezone(UTC)
