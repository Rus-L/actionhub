"""Reminders and Web Push."""

import asyncio
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from uuid import UUID

from sqlalchemy import and_, delete, func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import utcnow
from app.domain.errors import InvalidReminderMinutes, InvalidRRule, NotFound
from app.domain.recurrence import account_date, canonicalize, expand, is_occurrence
from app.models.notice import DepartureNotice, Reminder, ReminderDispatch
from app.models.object import (
    EventDetails,
    EventOccurrenceBuffer,
    EventOccurrenceExclusion,
    EventOccurrenceMove,
    ObjectItem,
    TaskBlock,
    TaskDetails,
)
from app.models.push import PushSubscription
from app.models.settings import UserSettings
from app.models.user import User
from app.services.push import PushPoster, accepts, payload_of

GRACE = timedelta(minutes=2)
# Пока объекты и настройки не менялись, серии не разворачиваются чаще этого окна.
PLAN_GAP = timedelta(hours=12)
_last_plan: dict[UUID, datetime] = {}
# Буфер до и время на дорогу — каждое не больше 240 минут.
MAX_LEAD = 480


def _offset(reminder: Reminder, settings: UserSettings) -> int:
    if reminder.uses_default or reminder.offset_minutes is None:
        return settings.default_reminder_minutes
    return reminder.offset_minutes


def _lead(before: int | None, travel: int | None) -> int:
    """Минуты до starts_at: буфер до и время на дорогу. Буфер после сюда не входит."""
    return (before or 0) + (travel or 0)


@dataclass
class NoticeView:
    id: UUID
    scheduled_at: datetime
    status: str
    title: str
    object_id: UUID
    object_type: str
    block_id: UUID | None
    object_starts_at: datetime
    seen: bool


@dataclass
class ReminderView:
    id: UUID
    object_id: UUID
    block_id: UUID | None
    kind: str
    offset_minutes: int | None
    offset_unit: str
    uses_default: bool
    rrule: str | None
    channel: str


class NoticeService:
    def __init__(
        self,
        db: AsyncSession,
        horizon_days: int = 14,
        gateway: PushPoster | None = None,
        push_ttl: int = 86400,
        push_delays: list[int] | None = None,
        push_max: int = 5,
    ) -> None:
        self.db = db
        self.horizon_days = horizon_days
        self.gateway = gateway
        self.push_ttl = push_ttl
        self.push_delays = push_delays or [30, 120, 600, 3600]
        self.push_max = push_max
        self._placed_cache: dict[tuple[UUID, datetime], set[datetime]] = {}
        self._alive_cache: dict[UUID, bool] = {}

    async def run_all(self, now: datetime | None = None) -> None:
        moment = _stamp(now or utcnow())
        rows = await self.db.execute(select(User, UserSettings).join(UserSettings))
        for user, settings in rows.all():
            if await self._plan_due(user.id, settings, moment):
                await self._sync(user, settings, moment)
                _last_plan[user.id] = moment
            else:
                await self._deliver(user, settings, moment)
                await self._push(user, settings, moment)
        await self.db.commit()

    async def refresh(
        self, user: User, settings: UserSettings, now: datetime | None = None
    ) -> None:
        await self._sync(user, settings, _stamp(now or utcnow()))
        await self.db.commit()

    async def list_notices(self, user: User, settings: UserSettings) -> list[NoticeView]:
        rows = await self.db.execute(
            select(ReminderDispatch, Reminder, ObjectItem)
            .join(Reminder, Reminder.id == ReminderDispatch.reminder_id)
            .join(ObjectItem, ObjectItem.id == Reminder.object_id)
            .where(
                ObjectItem.user_id == user.id,
                ReminderDispatch.status.in_(("sent", "failed")),
            )
            .order_by(ReminderDispatch.scheduled_at.desc())
            .limit(100)
        )
        reminders = [
            await self._shown(dispatch, reminder, item, settings)
            for dispatch, reminder, item in rows.all()
        ]
        departures = await self._departure_views(user)
        return sorted(
            [*reminders, *departures], key=lambda row: row.scheduled_at, reverse=True
        )[:100]

    async def see(self, user: User, settings: UserSettings, notice_id: UUID) -> NoticeView:
        try:
            dispatch, reminder, item = await self._owned_dispatch(user, notice_id)
        except NotFound:
            return await self._see_departure(user, notice_id)
        if dispatch.status == "sent" and dispatch.seen_at is None:
            dispatch.seen_at = utcnow()
            await self.db.commit()
        return await self._shown(dispatch, reminder, item, settings)

    async def _departure_views(self, user: User) -> list[NoticeView]:
        rows = await self.db.scalars(
            select(DepartureNotice)
            .where(DepartureNotice.user_id == user.id)
            .order_by(DepartureNotice.depart_at.desc())
            .limit(100)
        )
        views: list[NoticeView] = []
        for notice in rows:
            views.append(await self._departure_view(notice))
        return views

    async def _see_departure(self, user: User, notice_id: UUID) -> NoticeView:
        notice = await self.db.get(DepartureNotice, notice_id)
        if notice is None or notice.user_id != user.id:
            raise NotFound()
        if notice.seen_at is None:
            notice.seen_at = utcnow()
            await self.db.commit()
        return await self._departure_view(notice)

    async def _departure_view(self, notice: DepartureNotice) -> NoticeView:
        if notice.event_id is not None:
            item = await self.db.get(ObjectItem, notice.event_id)
            object_id = notice.event_id
            object_type = "event"
            starts = notice.depart_at
            if item is not None:
                details = await self.db.get(EventDetails, notice.event_id)
                if details is not None:
                    starts = details.starts_at
            title = item.title if item is not None else notice.title
        else:
            block = await self.db.get(TaskBlock, notice.block_id)
            item = await self.db.get(ObjectItem, block.object_id) if block is not None else None
            object_id = item.id if item is not None else notice.id
            object_type = "task"
            starts = block.starts_at if block is not None else notice.depart_at
            title = item.title if item is not None else notice.title
        return NoticeView(
            id=notice.id,
            scheduled_at=notice.depart_at,
            status="sent",
            title=notice.title or title,
            object_id=object_id,
            object_type=object_type,
            block_id=notice.block_id,
            object_starts_at=starts,
            seen=notice.seen_at is not None,
        )

    async def list_reminders(self, user: User, object_id: UUID) -> list[ReminderView]:
        await self._object(user, object_id)
        rows = await self.db.scalars(select(Reminder).where(Reminder.object_id == object_id))
        return [_reminder_view(row) for row in rows]

    async def set_reminder(
        self,
        user: User,
        settings: UserSettings,
        object_id: UUID,
        block_id: UUID | None,
        mode: str,
        offset_minutes: int | None,
        rule: str | None,
        channel: str | None = None,
        offsets: list[object] | None = None,
    ) -> ReminderView | None:
        item = await self._object(user, object_id)
        item.updated_at = utcnow()
        if block_id is not None:
            await self._block(object_id, block_id)
        if mode == "rrule":
            if block_id is not None:
                raise InvalidRRule()
            stored = await self._kind(object_id, None, "rrule")
            if rule is None or not rule.strip():
                if stored is not None:
                    await self._drop_open(stored.id)
                    await self.db.delete(stored)
                    await self.db.commit()
                return None
            canonical = canonicalize(rule)
            if stored is None:
                stored = Reminder(
                    object_id=object_id,
                    block_id=None,
                    kind="rrule",
                    uses_default=False,
                    rrule=canonical,
                    channel="both",
                )
                self.db.add(stored)
            else:
                stored.rrule = canonical
            if channel in {"phone", "computer", "both"}:
                stored.channel = channel
            await self.db.flush()
            await self._apply_channel(object_id, block_id, channel)
            await self._sync(user, settings, _stamp(utcnow()))
            await self.db.commit()
            return _reminder_view(stored)
        specs = _offset_specs(mode, offset_minutes, offsets)
        rows = await self._offset_rows(object_id, block_id)
        for row in rows:
            await self._drop_open(row.id)
        kept = rows[: len(specs)]
        for row in rows[len(specs) :]:
            await self.db.delete(row)
        await self.db.flush()
        stored: Reminder | None = None
        chosen = channel if channel in {"phone", "computer", "both"} else None
        for index, (kind, minutes, uses_default, unit) in enumerate(specs):
            if index < len(kept):
                stored = kept[index]
            else:
                stored = Reminder(
                    object_id=object_id,
                    block_id=block_id,
                    kind=kind,
                    channel=chosen or "both",
                )
                self.db.add(stored)
            stored.kind = kind
            stored.offset_minutes = minutes
            stored.offset_unit = unit
            stored.uses_default = uses_default
            stored.rrule = None
            if chosen is not None:
                stored.channel = chosen
        await self.db.flush()
        await self._apply_channel(object_id, block_id, channel)
        await self._sync(user, settings, _stamp(utcnow()))
        await self.db.commit()
        return _reminder_view(stored) if stored is not None else None

    async def _plan_due(self, user_id: UUID, settings: UserSettings, moment: datetime) -> bool:
        """Полный план нужен после правки объектов или настроек и раз в 12 часов."""
        last = _last_plan.get(user_id)
        if last is None or moment - last >= PLAN_GAP:
            return True
        latest = await self.db.scalar(
            select(func.max(ObjectItem.updated_at)).where(ObjectItem.user_id == user_id)
        )
        if latest is not None and _stamp(latest) > last:
            return True
        return _stamp(settings.updated_at) > last

    async def _sync(self, user: User, settings: UserSettings, moment: datetime) -> None:
        self._placed_cache = {}
        self._alive_cache = {}
        await self._ensure(user, settings)
        await drop_open_for_deleted(self.db, user.id)
        await self._plan(user, settings, moment)
        await self._deliver(user, settings, moment)
        await self._push(user, settings, moment)

    async def _ensure(self, user: User, settings: UserSettings) -> None:
        events = await self.db.execute(
            select(ObjectItem, EventDetails)
            .join(EventDetails, EventDetails.object_id == ObjectItem.id)
            .where(
                ObjectItem.user_id == user.id,
                ObjectItem.type == "event",
                ObjectItem.deleted_at.is_(None),
            )
        )
        blocks = await self.db.execute(
            select(TaskBlock)
            .join(ObjectItem, ObjectItem.id == TaskBlock.object_id)
            .where(
                ObjectItem.user_id == user.id,
                ObjectItem.type == "task",
                ObjectItem.deleted_at.is_(None),
            )
        )
        existing = list(
            await self.db.scalars(
                select(Reminder)
                .join(ObjectItem, ObjectItem.id == Reminder.object_id)
                .where(ObjectItem.user_id == user.id, Reminder.kind != "rrule")
            )
        )
        wanted: set[tuple[UUID, UUID | None]] = set()
        for item, _details in events.all():
            wanted.add((item.id, None))
            if _find(existing, item.id, None) is None:
                row = Reminder(
                    object_id=item.id,
                    kind="offset",
                    uses_default=True,
                    offset_minutes=settings.default_reminder_minutes,
                    channel="both",
                )
                self.db.add(row)
                existing.append(row)
        for block in blocks.scalars():
            wanted.add((block.object_id, block.id))
            if _find(existing, block.object_id, block.id) is None:
                row = Reminder(
                    object_id=block.object_id,
                    block_id=block.id,
                    kind="offset",
                    uses_default=True,
                    offset_minutes=settings.default_reminder_minutes,
                    channel="both",
                )
                self.db.add(row)
                existing.append(row)
        await self.db.flush()

    async def _plan(self, user: User, settings: UserSettings, moment: datetime) -> None:
        horizon = moment + timedelta(days=self.horizon_days)
        reminders = list(
            await self.db.scalars(
                select(Reminder)
                .join(ObjectItem, ObjectItem.id == Reminder.object_id)
                .where(ObjectItem.user_id == user.id, ObjectItem.deleted_at.is_(None))
            )
        )
        for reminder in reminders:
            fires = await self._fires(reminder, settings, moment, horizon)
            await self._store_fires(reminder, settings, fires, moment, horizon)

    async def _fires(
        self, reminder: Reminder, settings: UserSettings, moment: datetime, horizon: datetime
    ) -> dict[datetime, datetime | None]:
        """Момент отправки → начало блока на сетке. У REM-03 начала нет."""
        if reminder.kind == "off":
            return {}
        if reminder.kind == "rrule" and reminder.rrule:
            found = expand(reminder.rrule, moment - GRACE, horizon, settings.timezone)
            return {
                _stamp(item): None for item in found if moment - GRACE <= _stamp(item) < horizon
            }
        offset = _offset(reminder, settings)
        starts = await self._starts(reminder, settings, moment, horizon, offset)
        fires: dict[datetime, datetime | None] = {}
        for start, lead in starts:
            fire = _stamp(start - timedelta(minutes=offset + lead))
            if moment - GRACE <= fire < horizon:
                fires[fire] = start
        return fires

    async def _starts(
        self,
        reminder: Reminder,
        settings: UserSettings,
        moment: datetime,
        horizon: datetime,
        offset: int,
    ) -> list[tuple[datetime, int]]:
        if reminder.block_id is not None:
            block = await self.db.get(TaskBlock, reminder.block_id)
            if block is None:
                return []
            task = await self.db.get(TaskDetails, block.object_id)
            if task is None or task.status in {"done", "archived"}:
                return []
            return [
                (
                    _stamp(block.starts_at),
                    _lead(block.buffer_before_minutes, block.travel_minutes),
                )
            ]
        details = await self.db.get(EventDetails, reminder.object_id)
        if details is None:
            return []
        if not details.rrule:
            return [
                (
                    _stamp(details.starts_at),
                    _lead(details.buffer_before_minutes, details.travel_minutes),
                )
            ]
        window_from = moment - GRACE
        window_to = horizon + timedelta(minutes=offset + MAX_LEAD)
        floor = details.first_on or account_date(details.starts_at, settings.timezone)
        produced = expand(details.rrule, window_from, window_to, settings.timezone, floor)
        excluded = await self._excluded(reminder.object_id)
        overrides = await self._buffer_overrides(reminder.object_id)
        moves = await self.db.scalars(
            select(EventOccurrenceMove).where(EventOccurrenceMove.event_id == reminder.object_id)
        )
        by_original = {
            _stamp(move.original_starts_at): _stamp(move.starts_at) for move in moves
        }
        starts: list[tuple[datetime, int]] = []
        seen: set[datetime] = set()

        def point(original: datetime, start: datetime) -> tuple[datetime, int]:
            before = (
                overrides[original] if original in overrides else details.buffer_before_minutes
            )
            return (start, _lead(before, details.travel_minutes))

        for original in produced:
            stamp = _stamp(original)
            if stamp in excluded:
                continue
            starts.append(point(stamp, by_original.get(stamp, stamp)))
            seen.add(stamp)
        for original, moved in by_original.items():
            if original in excluded:
                continue
            if (
                original not in seen
                and is_occurrence(details.rrule, original, settings.timezone, floor)
                and account_date(original, settings.timezone) >= floor
                and window_from <= moved < window_to
            ):
                starts.append(point(original, moved))
        return starts

    async def _buffer_overrides(self, event_id: UUID) -> dict[datetime, int | None]:
        rows = await self.db.scalars(
            select(EventOccurrenceBuffer).where(EventOccurrenceBuffer.event_id == event_id)
        )
        return {_stamp(row.original_starts_at): row.buffer_before_minutes for row in rows}

    async def _shown(
        self,
        dispatch: ReminderDispatch,
        reminder: Reminder,
        item: ObjectItem,
        settings: UserSettings,
    ) -> NoticeView:
        return _notice(
            dispatch, reminder, item, settings, await self._lead_at(reminder, settings, dispatch)
        )

    async def _lead_at(
        self, reminder: Reminder, settings: UserSettings, dispatch: ReminderDispatch
    ) -> int:
        if reminder.kind != "offset":
            return 0
        offset = _offset(reminder, settings)
        scheduled = _stamp(dispatch.scheduled_at)
        points = await self._starts(
            reminder,
            settings,
            scheduled,
            scheduled + timedelta(minutes=offset + MAX_LEAD + 1),
            offset,
        )
        for start, lead in points:
            if _stamp(start - timedelta(minutes=offset + lead)) == scheduled:
                return lead
        return 0

    async def _excluded(self, event_id: UUID) -> set[datetime]:
        rows = await self.db.scalars(
            select(EventOccurrenceExclusion).where(EventOccurrenceExclusion.event_id == event_id)
        )
        return {_stamp(row.original_starts_at) for row in rows}

    async def _store_fires(
        self,
        reminder: Reminder,
        settings: UserSettings,
        fires: dict[datetime, datetime | None],
        moment: datetime,
        horizon: datetime,
    ) -> None:
        rows = list(
            await self.db.scalars(
                select(ReminderDispatch).where(
                    ReminderDispatch.reminder_id == reminder.id,
                    or_(
                        ReminderDispatch.status.in_(_OPEN),
                        and_(
                            ReminderDispatch.scheduled_at >= moment - GRACE,
                            ReminderDispatch.scheduled_at < horizon,
                        ),
                    ),
                )
            )
        )
        known: set[datetime] = set()
        for row in rows:
            stamp = _stamp(row.scheduled_at)
            in_window = moment - GRACE <= stamp < horizon
            if row.status in _OPEN and stamp not in fires:
                overdue = not in_window
                if overdue and await self._still_placed(reminder, settings, row):
                    known.add(stamp)
                    continue
                await self.db.delete(row)
                continue
            if stamp in fires and row.grid_starts_at is None:
                row.grid_starts_at = fires[stamp]
            known.add(stamp)
        for fire, grid_start in fires.items():
            if fire not in known:
                self.db.add(
                    ReminderDispatch(
                        reminder_id=reminder.id,
                        scheduled_at=fire,
                        grid_starts_at=grid_start,
                        status="pending",
                        attempts=0,
                    )
                )
        await self.db.flush()

    async def _object_alive(self, object_id: UUID) -> bool:
        if object_id not in self._alive_cache:
            item = await self.db.get(ObjectItem, object_id)
            self._alive_cache[object_id] = item is not None and item.deleted_at is None
        return self._alive_cache[object_id]

    async def _placed_at(
        self, reminder: Reminder, settings: UserSettings, moment: datetime
    ) -> set[datetime]:
        key = (reminder.id, moment)
        cached = self._placed_cache.get(key)
        if cached is not None:
            return cached
        offset = _offset(reminder, settings)
        points = await self._starts(
            reminder,
            settings,
            moment,
            moment + timedelta(seconds=1),
            offset,
        )
        found = {start for start, _lead in points}
        self._placed_cache[key] = found
        return found

    async def _still_placed(
        self, reminder: Reminder, settings: UserSettings, dispatch: ReminderDispatch
    ) -> bool:
        """Блок, для которого поставлена отправка, всё ещё стоит на сетке."""
        if not await self._object_alive(reminder.object_id):
            return False
        if reminder.kind == "rrule":
            return True
        if dispatch.grid_starts_at is not None:
            placed = await self._placed_at(reminder, settings, _stamp(dispatch.grid_starts_at))
            return _stamp(dispatch.grid_starts_at) in placed
        scheduled = _stamp(dispatch.scheduled_at)
        offset = _offset(reminder, settings)
        points = await self._starts(
            reminder,
            settings,
            scheduled,
            scheduled + timedelta(minutes=offset + MAX_LEAD + 1),
            offset,
        )
        return any(
            _stamp(start - timedelta(minutes=offset + lead)) == scheduled for start, lead in points
        )

    async def _deliver(self, user: User, settings: UserSettings, moment: datetime) -> None:
        rows = await self.db.execute(
            select(ReminderDispatch, Reminder)
            .join(Reminder, Reminder.id == ReminderDispatch.reminder_id)
            .join(ObjectItem, ObjectItem.id == Reminder.object_id)
            .where(
                ObjectItem.user_id == user.id,
                ObjectItem.deleted_at.is_(None),
                ReminderDispatch.status == "pending",
                ReminderDispatch.scheduled_at <= moment,
            )
        )
        for dispatch, reminder in rows.all():
            if not await self._still_placed(reminder, settings, dispatch):
                await self.db.delete(dispatch)
                continue
            dispatch.status = "sent"
            dispatch.attempts = 1
            dispatch.push_status = "pending"
            dispatch.push_next_at = moment

    async def _object(self, user: User, object_id: UUID) -> ObjectItem:
        item = await self.db.get(ObjectItem, object_id)
        if item is None or item.user_id != user.id or item.deleted_at is not None:
            raise NotFound()
        return item

    async def _block(self, object_id: UUID, block_id: UUID) -> None:
        block = await self.db.get(TaskBlock, block_id)
        if block is None or block.object_id != object_id:
            raise NotFound()

    async def _offset_rows(self, object_id: UUID, block_id: UUID | None) -> list[Reminder]:
        rows = await self.db.scalars(
            select(Reminder)
            .where(
                Reminder.object_id == object_id,
                Reminder.block_id == block_id,
                Reminder.kind != "rrule",
            )
            .order_by(Reminder.offset_minutes.asc().nullsfirst(), Reminder.id)
        )
        return list(rows)

    async def _kind(self, object_id: UUID, block_id: UUID | None, kind: str) -> Reminder | None:
        query = select(Reminder).where(Reminder.object_id == object_id)
        if kind == "rrule":
            query = query.where(Reminder.kind == "rrule")
        else:
            query = query.where(Reminder.kind != "rrule", Reminder.block_id == block_id)
        return await self.db.scalar(query)

    async def _drop_open(self, reminder_id: UUID) -> None:
        await self.db.execute(
            delete(ReminderDispatch).where(
                ReminderDispatch.reminder_id == reminder_id,
                ReminderDispatch.status == "pending",
            )
        )

    async def _owned_dispatch(
        self, user: User, notice_id: UUID
    ) -> tuple[ReminderDispatch, Reminder, ObjectItem]:
        row = await self.db.execute(
            select(ReminderDispatch, Reminder, ObjectItem)
            .join(Reminder, Reminder.id == ReminderDispatch.reminder_id)
            .join(ObjectItem, ObjectItem.id == Reminder.object_id)
            .where(ReminderDispatch.id == notice_id, ObjectItem.user_id == user.id)
        )
        found = row.first()
        if found is None:
            raise NotFound()
        return found

    async def _apply_channel(
        self, object_id: UUID, block_id: UUID | None, channel: str | None
    ) -> None:
        if channel not in {"phone", "computer", "both"}:
            return
        rows = await self.db.scalars(select(Reminder).where(Reminder.object_id == object_id))
        for row in rows:
            if row.block_id == block_id:
                row.channel = channel

    async def _push(self, user: User, settings: UserSettings, moment: datetime) -> None:
        rows = await self.db.execute(
            select(ReminderDispatch, Reminder, ObjectItem)
            .join(Reminder, Reminder.id == ReminderDispatch.reminder_id)
            .join(ObjectItem, ObjectItem.id == Reminder.object_id)
            .where(
                ObjectItem.user_id == user.id,
                ReminderDispatch.push_status == "pending",
                or_(
                    ReminderDispatch.push_next_at.is_(None),
                    ReminderDispatch.push_next_at <= moment,
                ),
            )
        )
        subs = list(
            await self.db.scalars(
                select(PushSubscription).where(PushSubscription.user_id == user.id)
            )
        )
        for dispatch, reminder, item in rows.all():
            if not await self._still_placed(reminder, settings, dispatch):
                dispatch.push_status = "skipped"
                dispatch.push_next_at = None
                continue
            await self._send_one(dispatch, reminder, item, settings, subs, moment)

    async def _send_one(
        self,
        dispatch: ReminderDispatch,
        reminder: Reminder,
        item: ObjectItem,
        settings: UserSettings,
        subs: list[PushSubscription],
        moment: datetime,
    ) -> None:
        chosen = [sub for sub in subs if accepts(settings.reminder_channel, sub.user_agent)]
        if not chosen:
            dispatch.push_status = "skipped"
            dispatch.push_next_at = None
            return
        if self.gateway is None:
            dispatch.push_status = "failed"
            dispatch.push_error = "gateway missing"
            dispatch.push_next_at = None
            return
        body = payload_of(
            item.title,
            str(item.id),
            item.type,
            (await self._shown(dispatch, reminder, item, settings)).object_starts_at.isoformat(),
            str(dispatch.id),
        )
        delivered = False
        retry = False
        removed = False
        for sub in chosen:
            code = await asyncio.to_thread(
                self.gateway.post, sub.endpoint, sub.p256dh, sub.auth, body, self.push_ttl
            )
            if code == 201:
                delivered = True
                sub.last_seen_at = moment
            elif code in {404, 410}:
                removed = True
                await self.db.delete(sub)
            elif code in {0, 429} or code >= 500:
                retry = True
                dispatch.push_error = str(code)
            else:
                dispatch.push_error = str(code)
        if delivered:
            dispatch.push_status = "sent"
            dispatch.push_next_at = None
            dispatch.push_error = None
            return
        if retry:
            dispatch.push_attempts += 1
            if dispatch.push_attempts >= self.push_max:
                dispatch.push_status = "failed"
                dispatch.push_next_at = None
                return
            index = min(dispatch.push_attempts - 1, len(self.push_delays) - 1)
            dispatch.push_status = "pending"
            dispatch.push_next_at = moment + timedelta(seconds=self.push_delays[index])
            return
        if removed or dispatch.push_error:
            dispatch.push_status = "failed"
            dispatch.push_next_at = None


def _notice(
    dispatch: ReminderDispatch,
    reminder: Reminder,
    item: ObjectItem,
    settings: UserSettings,
    lead: int = 0,
) -> NoticeView:
    if dispatch.grid_starts_at is not None:
        starts = _stamp(dispatch.grid_starts_at)
    elif reminder.kind == "rrule":
        starts = dispatch.scheduled_at
    else:
        starts = dispatch.scheduled_at + timedelta(minutes=_offset(reminder, settings) + lead)
    return NoticeView(
        id=dispatch.id,
        scheduled_at=dispatch.scheduled_at,
        status=dispatch.status,
        title=item.title,
        object_id=item.id,
        object_type=item.type,
        block_id=reminder.block_id,
        object_starts_at=starts,
        seen=dispatch.seen_at is not None,
    )


def _offset_specs(
    mode: str,
    offset_minutes: int | None,
    offsets: list[object] | None,
) -> list[tuple[str, int | None, bool, str]]:
    if mode == "off":
        return [("off", None, False, "minute")]
    if mode == "default":
        return [("offset", None, True, "minute")]
    if mode == "minutes":
        if offset_minutes is None or not 1 <= offset_minutes <= 1440:
            raise InvalidReminderMinutes()
        return [("offset", offset_minutes, False, "minute")]
    if mode == "offsets":
        cleaned: list[tuple[int, str]] = []
        for item in offsets or []:
            value, unit = _offset_value(item)
            if unit == "hour":
                if not 1 <= value <= 24:
                    raise InvalidReminderMinutes()
                minutes = value * 60
            else:
                if not 1 <= value <= 1440:
                    raise InvalidReminderMinutes()
                minutes = value
            if minutes not in {stored for stored, _unit in cleaned}:
                cleaned.append((minutes, unit))
        if len(cleaned) > 8:
            raise InvalidReminderMinutes()
        if not cleaned:
            return [("off", None, False, "minute")]
        return [("offset", minutes, False, unit) for minutes, unit in cleaned]
    raise InvalidReminderMinutes()


def _offset_value(item: object) -> tuple[int, str]:
    value = getattr(item, "value", None)
    unit = getattr(item, "unit", "minute")
    if not isinstance(value, int) or isinstance(value, bool) or unit not in {"minute", "hour"}:
        raise InvalidReminderMinutes()
    return value, unit


def _find(rows: list[Reminder], object_id: UUID, block_id: UUID | None) -> Reminder | None:
    for row in rows:
        if row.object_id == object_id and row.block_id == block_id:
            return row
    return None


def _reminder_view(row: Reminder) -> ReminderView:
    return ReminderView(
        id=row.id,
        object_id=row.object_id,
        block_id=row.block_id,
        kind=row.kind,
        offset_minutes=row.offset_minutes,
        offset_unit=row.offset_unit,
        uses_default=row.uses_default,
        rrule=row.rrule,
        channel=row.channel,
    )


def _stamp(value: datetime) -> datetime:
    return value.astimezone(UTC).replace(microsecond=0)


_OPEN = ("pending",)


async def drop_open_for_object(db: AsyncSession, object_id: UUID) -> None:
    """Снимает ещё не показанные отправки объекта. История sent не трогается."""
    ids = select(Reminder.id).where(Reminder.object_id == object_id)
    await db.execute(
        delete(ReminderDispatch).where(
            ReminderDispatch.reminder_id.in_(ids),
            ReminderDispatch.status.in_(_OPEN),
        )
    )


async def drop_open_for_block(db: AsyncSession, block_id: UUID) -> None:
    ids = select(Reminder.id).where(Reminder.block_id == block_id)
    await db.execute(
        delete(ReminderDispatch).where(
            ReminderDispatch.reminder_id.in_(ids),
            ReminderDispatch.status.in_(_OPEN),
        )
    )


async def drop_open_for_deleted(db: AsyncSession, user_id: UUID) -> None:
    ids = (
        select(Reminder.id)
        .join(ObjectItem, ObjectItem.id == Reminder.object_id)
        .where(ObjectItem.user_id == user_id, ObjectItem.deleted_at.is_not(None))
    )
    await db.execute(
        delete(ReminderDispatch).where(
            ReminderDispatch.reminder_id.in_(ids),
            ReminderDispatch.status.in_(_OPEN),
        )
    )


async def drop_open_for_occurrence(
    db: AsyncSession, object_id: UUID, original: datetime, settings: UserSettings
) -> None:
    """Снимает очередь одного появления. Остальные появления серии остаются."""
    original = _stamp(original)
    details = await db.get(EventDetails, object_id)
    if details is None:
        return
    moves = await db.scalars(
        select(EventOccurrenceMove).where(EventOccurrenceMove.event_id == object_id)
    )
    moved = {_stamp(row.original_starts_at): _stamp(row.starts_at) for row in moves}
    start = moved.get(original, original)
    buffers = await db.scalars(
        select(EventOccurrenceBuffer).where(EventOccurrenceBuffer.event_id == object_id)
    )
    overrides = {_stamp(row.original_starts_at): row.buffer_before_minutes for row in buffers}
    before = overrides[original] if original in overrides else details.buffer_before_minutes
    lead = _lead(before, details.travel_minutes)
    reminders = list(
        await db.scalars(
            select(Reminder).where(Reminder.object_id == object_id, Reminder.kind != "rrule")
        )
    )
    if not reminders:
        return
    reminder_ids = [row.id for row in reminders]
    fires = [
        _stamp(start - timedelta(minutes=_offset(row, settings) + lead))
        for row in reminders
        if row.kind != "off"
    ]
    matched = [ReminderDispatch.grid_starts_at.in_((start, original))]
    if fires:
        matched.append(ReminderDispatch.scheduled_at.in_(fires))
    owned = ReminderDispatch.reminder_id.in_(reminder_ids)
    hit = or_(*matched)
    await db.execute(
        delete(ReminderDispatch).where(
            owned,
            ReminderDispatch.status.in_(_OPEN),
            hit,
        )
    )
    await db.execute(
        update(ReminderDispatch)
        .where(owned, ReminderDispatch.push_status == "pending", hit)
        .values(push_status="skipped", push_next_at=None)
    )
