"""Сохранение маршрута, пересчёт времени в пути и уведомление о выезде."""

import asyncio
from datetime import UTC, datetime, timedelta
from uuid import UUID
from zoneinfo import ZoneInfo

import structlog
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Settings, utcnow
from app.domain.recurrence import expand
from app.domain.road import departure_text, layout_road
from app.models.notice import DepartureNotice
from app.models.object import (
    EventDetails,
    EventRoutePoint,
    ObjectItem,
    TaskBlock,
    TaskBlockRoutePoint,
)
from app.models.push import PushSubscription
from app.models.settings import UserSettings
from app.services.push import PushPoster, accepts, payload_of

_LOOKAHEAD = timedelta(hours=24)
# (время последней правки объектов с дорогой, ближайший будущий выезд)
_travel_cache: tuple[datetime | None, datetime] | None = None

log = structlog.get_logger()

_NOTICE_GRACE = timedelta(minutes=15)


async def points_of_events(db: AsyncSession, event_ids: list[UUID]) -> dict[UUID, list[str]]:
    if not event_ids:
        return {}
    rows = await db.scalars(
        select(EventRoutePoint)
        .where(EventRoutePoint.event_id.in_(event_ids))
        .order_by(EventRoutePoint.position)
    )
    found: dict[UUID, list[str]] = {}
    for row in rows:
        found.setdefault(row.event_id, [row.address])
    return found


async def points_of_blocks(db: AsyncSession, block_ids: list[UUID]) -> dict[UUID, list[str]]:
    if not block_ids:
        return {}
    rows = await db.scalars(
        select(TaskBlockRoutePoint)
        .where(TaskBlockRoutePoint.block_id.in_(block_ids))
        .order_by(TaskBlockRoutePoint.position)
    )
    found: dict[UUID, list[str]] = {}
    for row in rows:
        found.setdefault(row.block_id, [row.address])
    return found


async def write_event_route(
    db: AsyncSession,
    details: EventDetails,
    event_id: UUID,
    changes: dict[str, object],
) -> None:
    if not _touched(changes):
        return
    _apply_scalars(details, changes)
    if "route_points" in changes:
        await _replace_event_points(db, event_id, _addresses(changes["route_points"]))


async def write_block_route(
    db: AsyncSession,
    block: TaskBlock,
    changes: dict[str, object],
) -> None:
    if not _touched(changes):
        return
    _apply_scalars(block, changes)
    if "route_points" in changes:
        await _replace_block_points(db, block.id, _addresses(changes["route_points"]))


async def refresh_travel(
    db: AsyncSession,
    settings: Settings,
    gateway: PushPoster | None = None,
    now: datetime | None = None,
) -> None:
    global _travel_cache
    moment = _clock(now or utcnow())
    watermark = await _travel_watermark(db)
    cached = _travel_cache
    if cached is not None and cached[0] == watermark and moment < cached[1]:
        return
    far = moment + _LOOKAHEAD
    upcoming = far
    for candidate in (
        await _refresh_events(db, settings, gateway, moment, far),
        await _refresh_blocks(db, settings, gateway, moment, far),
    ):
        if candidate is not None and candidate < upcoming:
            upcoming = candidate
    _travel_cache = (watermark, upcoming)
    await db.commit()


async def _refresh_events(
    db: AsyncSession,
    settings: Settings,
    gateway: PushPoster | None,
    moment: datetime,
    far: datetime,
) -> datetime | None:
    upcoming: datetime | None = None
    rows = await db.execute(
        select(ObjectItem, EventDetails, UserSettings)
        .join(EventDetails, EventDetails.object_id == ObjectItem.id)
        .join(UserSettings, UserSettings.user_id == ObjectItem.user_id)
        .where(ObjectItem.deleted_at.is_(None), EventDetails.travel_minutes.is_not(None))
    )
    for item, details, account in rows.all():
        points = (await points_of_events(db, [item.id])).get(item.id, [])
        starts = _starts(details, account.timezone, moment, far)
        if not starts:
            continue
        for start in starts:
            layout = layout_road(start, details.buffer_before_minutes, details.travel_minutes)
            if layout is not None and moment < _clock(layout.road_start) < far:
                depart = _clock(layout.road_start)
                if upcoming is None or depart < upcoming:
                    upcoming = depart
            await _maybe_notify(
                db,
                settings,
                gateway,
                moment,
                user_id=item.user_id,
                event_id=item.id,
                block_id=None,
                object_id=item.id,
                object_type="event",
                title=item.title,
                points=points,
                start=start,
                zone=account.timezone,
                channel=account.reminder_channel,
                main_before=details.buffer_before_minutes,
                travel=details.travel_minutes,
            )
    return upcoming


async def _refresh_blocks(
    db: AsyncSession,
    settings: Settings,
    gateway: PushPoster | None,
    moment: datetime,
    far: datetime,
) -> datetime | None:
    upcoming: datetime | None = None
    rows = await db.execute(
        select(TaskBlock, ObjectItem, UserSettings)
        .join(ObjectItem, ObjectItem.id == TaskBlock.object_id)
        .join(UserSettings, UserSettings.user_id == ObjectItem.user_id)
        .where(
            ObjectItem.deleted_at.is_(None),
            TaskBlock.travel_minutes.is_not(None),
            TaskBlock.starts_at >= moment,
            TaskBlock.starts_at < far,
        )
    )
    for block, item, account in rows.all():
        points = (await points_of_blocks(db, [block.id])).get(block.id, [])
        layout = layout_road(block.starts_at, block.buffer_before_minutes, block.travel_minutes)
        if layout is not None and moment < _clock(layout.road_start) < far:
            depart = _clock(layout.road_start)
            if upcoming is None or depart < upcoming:
                upcoming = depart
        await _maybe_notify(
            db,
            settings,
            gateway,
            moment,
            user_id=item.user_id,
            event_id=None,
            block_id=block.id,
            object_id=item.id,
            object_type="task",
            title=item.title,
            points=points,
            start=block.starts_at,
            zone=account.timezone,
            channel=account.reminder_channel,
            main_before=block.buffer_before_minutes,
            travel=block.travel_minutes,
        )
    return upcoming


async def _maybe_notify(
    db: AsyncSession,
    settings: Settings,
    gateway: PushPoster | None,
    moment: datetime,
    *,
    user_id: UUID,
    event_id: UUID | None,
    block_id: UUID | None,
    object_id: UUID,
    object_type: str,
    title: str,
    points: list[str],
    start: datetime,
    zone: str,
    channel: str,
    main_before: int | None,
    travel: int | None,
) -> None:
    layout = layout_road(start, main_before, travel)
    if layout is None or travel is None:
        return
    depart = layout.road_start
    if not (depart <= moment < start):
        return
    existing = await _existing_notice(db, event_id, block_id, depart)
    if existing is not None:
        return
    clock = depart.astimezone(ZoneInfo(zone)).strftime("%H:%M")
    text = departure_text(
        title=title,
        points=points,
        when=clock,
        travel=travel,
    )
    notice = DepartureNotice(
        user_id=user_id,
        event_id=event_id,
        block_id=block_id,
        depart_at=depart,
        title=text,
    )
    db.add(notice)
    await db.flush()
    await _push(
        db, gateway, settings, user_id, channel, text, object_id, object_type, start, notice.id
    )


async def _existing_notice(
    db: AsyncSession, event_id: UUID | None, block_id: UUID | None, depart: datetime
) -> DepartureNotice | None:
    query = select(DepartureNotice).where(DepartureNotice.depart_at == depart)
    if event_id is not None:
        query = query.where(DepartureNotice.event_id == event_id)
    else:
        query = query.where(DepartureNotice.block_id == block_id)
    return await db.scalar(query)


async def _push(
    db: AsyncSession,
    gateway: PushPoster | None,
    settings: Settings,
    user_id: UUID,
    channel: str,
    title: str,
    object_id: UUID,
    object_type: str,
    start: datetime,
    notice_id: UUID,
) -> None:
    if gateway is None:
        return
    subs = list(
        await db.scalars(select(PushSubscription).where(PushSubscription.user_id == user_id))
    )
    body = payload_of(
        title, str(object_id), object_type, start.isoformat(), str(notice_id), "Выезд"
    )
    for sub in subs:
        if not accepts(channel, sub.user_agent):
            continue
        code = await asyncio.to_thread(
            gateway.post, sub.endpoint, sub.p256dh, sub.auth, body, settings.push_ttl_seconds
        )
        if code in {404, 410}:
            await db.delete(sub)


async def _travel_watermark(db: AsyncSession) -> datetime | None:
    event_at = await db.scalar(
        select(func.max(ObjectItem.updated_at))
        .join(EventDetails, EventDetails.object_id == ObjectItem.id)
        .where(EventDetails.travel_minutes.is_not(None))
    )
    block_at = await db.scalar(
        select(func.max(ObjectItem.updated_at))
        .join(TaskBlock, TaskBlock.object_id == ObjectItem.id)
        .where(TaskBlock.travel_minutes.is_not(None))
    )
    marks = [_clock(item) for item in (event_at, block_at) if item is not None]
    if not marks:
        return None
    return max(marks)


def _clock(value: datetime) -> datetime:
    stamped = value if value.tzinfo is not None else value.replace(tzinfo=UTC)
    return stamped.astimezone(UTC).replace(microsecond=0)


def _starts(details: EventDetails, zone: str, moment: datetime, far: datetime) -> list[datetime]:
    if not details.rrule:
        start = details.starts_at.astimezone(UTC).replace(microsecond=0)
        return [start] if moment <= start < far else []
    try:
        return expand(details.rrule, moment, far, zone, details.first_on)
    except Exception as exc:
        log.info("travel_rrule_skipped", error=str(exc))
        return []


def _touched(changes: dict[str, object]) -> bool:
    return bool(
        {"route_points", "transport", "travel_minutes"}
        & changes.keys()
    )


def _apply_scalars(row: EventDetails | TaskBlock, changes: dict[str, object]) -> None:
    if "transport" in changes:
        row.transport = changes["transport"] if isinstance(changes["transport"], str) else None
    if "travel_minutes" in changes:
        row.travel_minutes = _minutes(changes["travel_minutes"])
        row.travel_stale = False


def _minutes(value: object) -> int | None:
    if value is None:
        return None
    if isinstance(value, int) and not isinstance(value, bool):
        return value
    return None


def _addresses(value: object) -> list[str]:
    if not isinstance(value, list):
        return []
    return [item for item in value if isinstance(item, str) and item.strip()]


async def _replace_event_points(db: AsyncSession, event_id: UUID, addresses: list[str]) -> None:
    await db.execute(delete(EventRoutePoint).where(EventRoutePoint.event_id == event_id))
    for position, address in enumerate(addresses):
        db.add(EventRoutePoint(event_id=event_id, position=position, address=address))
    await db.flush()


async def _replace_block_points(db: AsyncSession, block_id: UUID, addresses: list[str]) -> None:
    await db.execute(delete(TaskBlockRoutePoint).where(TaskBlockRoutePoint.block_id == block_id))
    for position, address in enumerate(addresses):
        db.add(TaskBlockRoutePoint(block_id=block_id, position=position, address=address))
    await db.flush()
