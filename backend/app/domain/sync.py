"""Очередь правок и выдача изменений после серверного времени. OFF-01, OFF-02."""

from datetime import UTC, datetime, timedelta
from uuid import UUID

import structlog
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import utcnow
from app.domain.auth import AuthService
from app.domain.errors import NotFound
from app.domain.notices import NoticeService
from app.domain.rate_limit import SlidingWindow
from app.domain.ritual import RitualService
from app.domain.work import WorkService
from app.models.notice import Reminder
from app.models.object import Label, ObjectItem, Project
from app.models.ritual import DayClosure, RitualPick
from app.models.settings import UserSettings
from app.models.sync import SyncOperation, SyncTombstone
from app.models.user import User
from app.schemas.auth import ProfilePatch
from app.schemas.notices import ReminderWrite
from app.schemas.ritual import RitualPickWrite
from app.schemas.sync import SyncChanges, SyncOp
from app.schemas.work import (
    EventPatch,
    EventWrite,
    LabelPatch,
    LabelWrite,
    NotePatch,
    NoteWrite,
    OccurrenceBufferWrite,
    OccurrenceMove,
    ProjectPatch,
    ProjectWrite,
    TaskBlockWrite,
    TaskOrderWrite,
    TaskPatch,
    TaskWrite,
)

log = structlog.get_logger()
_FUTURE = timedelta(minutes=1)


class SyncService:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db
        self.work = WorkService(db)
        self.notices = NoticeService(db)
        self.ritual = RitualService(db)

    async def push(
        self, user: User, settings: UserSettings, operations: list[SyncOp]
    ) -> list[UUID]:
        applied: list[UUID] = []
        for op in operations:
            if await self._seen(user.id, op.op_id):
                applied.append(op.op_id)
                continue
            self._clock(op)
            self.db.add(SyncOperation(user_id=user.id, op_id=op.op_id, applied_at=utcnow()))
            await self.db.flush()
            await self._apply(user, settings, op)
            applied.append(op.op_id)
        return applied

    async def changes(self, user: User, since: datetime) -> SyncChanges:
        moment = since if since.tzinfo is not None else since.replace(tzinfo=UTC)
        now = utcnow()
        tasks = await self._objects(user.id, "task", moment)
        notes = await self._objects(user.id, "note", moment)
        events = await self._objects(user.id, "event", moment)
        projects = list(
            await self.db.scalars(
                select(Project.id).where(Project.user_id == user.id, Project.updated_at > moment)
            )
        )
        labels = list(
            await self.db.scalars(
                select(Label.id).where(Label.user_id == user.id, Label.updated_at > moment)
            )
        )
        reminders = list(
            await self.db.scalars(
                select(ObjectItem.id)
                .join(Reminder, Reminder.object_id == ObjectItem.id)
                .where(ObjectItem.user_id == user.id, ObjectItem.updated_at > moment)
            )
        )
        ritual = list(
            await self.db.scalars(
                select(RitualPick.id).where(
                    RitualPick.user_id == user.id, RitualPick.updated_at > moment
                )
            )
        )
        ritual.extend(
            await self.db.scalars(
                select(DayClosure.id).where(
                    DayClosure.user_id == user.id, DayClosure.closed_at > moment
                )
            )
        )
        stored = await self.db.get(UserSettings, user.id)
        removed = list(
            await self.db.scalars(
                select(SyncTombstone.entity_id).where(
                    SyncTombstone.user_id == user.id,
                    SyncTombstone.deleted_at > moment,
                )
            )
        )
        return SyncChanges(
            now=now,
            tasks=tasks,
            notes=notes,
            events=events,
            projects=projects,
            labels=labels,
            reminders=list(dict.fromkeys(reminders)),
            ritual=list(ritual),
            settings=stored is not None and stored.updated_at > moment,
            removed=removed,
        )

    async def _apply(self, user: User, settings: UserSettings, op: SyncOp) -> None:
        kind = op.kind
        body = op.body
        work = self.work
        if kind == "task.create":
            await work.create_task(user, TaskWrite.model_validate(_with_id(body, op)))
        elif kind == "task.order":
            await work.order_tasks(user, TaskOrderWrite.model_validate(body).ids)
        elif kind == "task.update":
            await self._revive(user, _required(op.entity_id))
            await work.update_task(user, _required(op.entity_id), TaskPatch.model_validate(body))
        elif kind == "task.delete":
            await work.delete_task(user, _required(op.entity_id))
        elif kind == "task.duplicate":
            await work.duplicate_task(user, _required(op.entity_id))
        elif kind == "note.create":
            await work.create_note(user, NoteWrite.model_validate(_with_id(body, op)))
        elif kind == "note.update":
            await self._revive(user, _required(op.entity_id))
            await work.update_note(user, _required(op.entity_id), NotePatch.model_validate(body))
        elif kind == "note.delete":
            await work.delete_note(user, _required(op.entity_id))
        elif kind == "note.link":
            await work.link_note(user, UUID(str(body["note_id"])), UUID(str(body["object_id"])))
        elif kind == "note.unlink":
            await work.unlink_note(user, UUID(str(body["note_id"])), UUID(str(body["object_id"])))
        elif kind == "event.create":
            await work.create_event(user, EventWrite.model_validate(_with_id(body, op)))
        elif kind == "event.update":
            await self._revive(user, _required(op.entity_id))
            await work.update_event(user, _required(op.entity_id), EventPatch.model_validate(body))
        elif kind == "event.delete":
            await work.delete_event(user, _required(op.entity_id))
        elif kind == "project.create":
            await work.create_project(user, ProjectWrite.model_validate(_with_id(body, op)))
        elif kind == "project.update":
            patch = ProjectPatch.model_validate(body)
            await work.update_project(user, _required(op.entity_id), patch)
        elif kind == "project.delete":
            await work.delete_project(user, _required(op.entity_id))
        elif kind == "label.create":
            await work.create_label(user, LabelWrite.model_validate(_with_id(body, op)))
        elif kind == "label.update":
            await work.update_label(user, _required(op.entity_id), LabelPatch.model_validate(body))
        elif kind == "label.delete":
            await work.delete_label(user, _required(op.entity_id))
        elif kind == "settings.update":
            patch = ProfilePatch.model_validate(body)
            await AuthService(
                self.db, _bare_settings(), SlidingWindow(1, 1), SlidingWindow(1, 1)
            ).update_settings(user, patch.model_dump(exclude_unset=True))
        elif kind == "reminder.save":
            written = ReminderWrite.model_validate(body)
            await self.notices.set_reminder(
                user,
                settings,
                written.object_id,
                written.block_id,
                written.mode,
                written.offset_minutes,
                written.rrule,
                written.channel,
                written.offsets,
            )
        elif kind == "ritual.choose":
            pick = RitualPickWrite.model_validate(body)
            await self.ritual.choose(user, settings, pick.position, pick.task_id, pick.starts_at)
        elif kind == "ritual.clear":
            await self.ritual.clear(user, settings, int(body["position"]))
        elif kind == "ritual.close":
            await self.ritual.close(user, settings)
        elif kind == "block.place":
            placed = TaskBlockWrite.model_validate(body)
            await work.place_block(user, _required(op.entity_id), placed.starts_at)
        elif kind == "block.move":
            moved = TaskBlockWrite.model_validate(body)
            changes = moved.model_dump(exclude_unset=True)
            await work.move_block(
                user,
                _required(op.entity_id),
                moved.starts_at,
                changes.get("ends_at"),
                {
                    key: changes[key]
                    for key in ("buffer_before_minutes", "buffer_after_minutes")
                    if key in changes
                }
                or None,
                {
                    key: changes[key]
                    for key in ("route_points", "transport", "travel_minutes")
                    if key in changes
                }
                or None,
            )
        elif kind == "block.delete":
            await work.delete_block(user, _required(op.entity_id))
        elif kind == "calendar.clear":
            await work.clear_calendar(user, _required(op.entity_id))
        elif kind == "occurrence.move":
            await work.move_occurrence(
                user, _required(op.entity_id), OccurrenceMove.model_validate(body)
            )
        elif kind == "event.occurrence.exclude":
            stamp = datetime.fromisoformat(str(body["original_starts_at"]))
            await work.exclude_event_occurrence(
                user, _required(op.entity_id), stamp, settings.timezone
            )
        elif kind == "event.occurrence.move":
            move = OccurrenceMove.model_validate(body)
            await work.move_event_occurrence(
                user, _required(op.entity_id), move, settings.timezone
            )
        elif kind == "event.occurrence.buffer":
            written = OccurrenceBufferWrite.model_validate(body)
            await work.set_occurrence_buffer(
                user,
                _required(op.entity_id),
                written.original_starts_at,
                written.buffer_before_minutes,
                written.buffer_after_minutes,
                settings.timezone,
            )
        else:
            raise NotFound("Неизвестная правка")

    async def _seen(self, user_id: UUID, op_id: UUID) -> bool:
        row = await self.db.get(SyncOperation, {"user_id": user_id, "op_id": op_id})
        return row is not None

    async def _revive(self, user: User, entity_id: UUID) -> None:
        item = await self.db.get(ObjectItem, entity_id)
        if item is None or item.user_id != user.id or item.deleted_at is None:
            return
        item.deleted_at = None
        await self.db.flush()

    async def _objects(self, user_id: UUID, kind: str, since: datetime) -> list[UUID]:
        return list(
            await self.db.scalars(
                select(ObjectItem.id).where(
                    ObjectItem.user_id == user_id,
                    ObjectItem.type == kind,
                    ObjectItem.updated_at > since,
                )
            )
        )

    def _clock(self, op: SyncOp) -> None:
        if op.updated_at is None:
            return
        stamp = op.updated_at
        if stamp.tzinfo is None:
            stamp = stamp.replace(tzinfo=UTC)
        if stamp > utcnow() + _FUTURE:
            log.warning("sync_future_timestamp", op_id=str(op.op_id))


def _with_id(body: dict[str, object], op: SyncOp) -> dict[str, object]:
    chosen = op.entity_id or body.get("id")
    return {**body, "id": chosen}


def _required(value: UUID | None) -> UUID:
    if value is None:
        raise NotFound("Нет объекта правки")
    return value


def _bare_settings():
    from app.config import Settings

    return Settings()
