from dataclasses import dataclass, field
from datetime import UTC, date, datetime, time, timedelta
from uuid import UUID, uuid4
from zoneinfo import ZoneInfo

from sqlalchemy import delete, func, or_, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import utcnow
from app.domain.archive import archive_done_tasks
from app.domain.errors import (
    InvalidInterval,
    InvalidLabel,
    InvalidNoteParent,
    InvalidProject,
    InvalidRRule,
    InvalidTaskParent,
    LabelTaken,
    NextOccurrenceTouched,
    NoteLinkLimit,
    NotFound,
    ProjectTaken,
    SeriesDeadline,
    SeriesShape,
)
from app.domain.fragments import links_of, strip_task, wikilink
from app.domain.links import clean_links, matched_siyuan, swap_link
from app.domain.meetings import meeting_links
from app.domain.notices import (
    drop_open_for_block,
    drop_open_for_object,
    drop_open_for_occurrence,
)
from app.domain.recurrence import (
    account_date,
    canonicalize,
    expand,
    is_occurrence,
    next_slot,
    with_clock,
)
from app.domain.tombstone import mark_deleted
from app.domain.travel import (
    points_of_blocks,
    points_of_events,
    write_block_route,
    write_event_route,
)
from app.models.notice import Reminder
from app.models.object import (
    EventDetails,
    EventLink,
    EventOccurrenceBuffer,
    EventOccurrenceExclusion,
    EventOccurrenceMove,
    EventRoutePoint,
    Label,
    NoteDetails,
    NoteFragment,
    NoteLink,
    ObjectItem,
    ObjectLabel,
    ObjectLink,
    Project,
    TaskBlock,
    TaskBlockRoutePoint,
    TaskDetails,
    TaskOccurrenceMove,
)
from app.models.settings import UserSettings
from app.models.user import User
from app.schemas.work import (
    EventPatch,
    EventWrite,
    LabelPatch,
    LabelWrite,
    NotePatch,
    NoteWrite,
    OccurrenceMove,
    ProjectPatch,
    ProjectWrite,
    TaskPatch,
    TaskWrite,
)


@dataclass
class ProjectView:
    id: UUID
    title: str
    area: str | None
    links: int


@dataclass
class LabelView:
    id: UUID
    name: str
    color: str | None
    uses: int


@dataclass
class NoteRef:
    id: UUID
    title: str


@dataclass
class RelatedRef:
    id: UUID
    title: str
    type: str
    starts_at: datetime | None = None


@dataclass
class NoteLinkView:
    note_id: UUID
    note_title: str
    object_id: UUID
    object_title: str
    object_type: str
    starts_at: datetime | None


@dataclass
class NoteChoice:
    id: UUID
    title: str
    type: str
    starts_at: datetime | None = None


@dataclass
class TaskView:
    id: UUID
    title: str
    description: str | None
    siyuan_url: str | None
    project_id: UUID | None
    project_title: str | None
    label_ids: list[UUID]
    due_at: datetime | None
    deadline: datetime | None
    duration_minutes: int | None
    priority: int
    status: str
    rrule: str | None
    links: list[str]
    on_calendar: bool
    board_order: int | None
    created_at: datetime
    updated_at: datetime
    notes: list[NoteRef] = field(default_factory=list)
    parent_id: UUID | None = None
    fragment: "FragmentView | None" = None
    block_start: datetime | None = None


@dataclass
class FragmentView:
    note_id: UUID
    note_title: str
    block_id: str
    wikilink: str


@dataclass
class BlockView:
    id: UUID
    task_id: UUID
    title: str
    description: str | None
    status: str
    priority: int
    duration_minutes: int | None
    starts_at: datetime
    ends_at: datetime
    buffer_before_minutes: int | None
    buffer_after_minutes: int | None
    route_points: list[str]
    transport: str | None
    travel_minutes: int | None
    travel_stale: bool
    deadline: datetime | None
    label_ids: list[UUID] = field(default_factory=list)
    notes: list[NoteRef] = field(default_factory=list)


@dataclass
class JoinView:
    url: str
    kind: str


@dataclass
class EventView:
    id: UUID
    title: str
    description: str | None
    siyuan_url: str | None
    link: str | None
    links: list[str]
    source: str
    starts_at: datetime
    ends_at: datetime
    join_links: list[JoinView]
    project_id: UUID | None
    project_title: str | None
    rrule: str | None
    first_on: date | None
    buffer_before_minutes: int | None
    buffer_after_minutes: int | None
    route_points: list[str]
    transport: str | None
    travel_minutes: int | None
    travel_stale: bool
    location: str | None
    attendees: str | None
    organizer: str | None
    response: str | None
    label_ids: list[UUID]
    created_at: datetime
    updated_at: datetime
    notes: list[NoteRef] = field(default_factory=list)


@dataclass
class NoteView:
    id: UUID
    title: str
    parent_id: UUID | None
    icon: str | None
    body: str
    siyuan_url: str | None
    project_id: UUID | None
    project_title: str | None
    label_ids: list[UUID]
    links: list[str]
    created_at: datetime
    updated_at: datetime
    related: list[RelatedRef] = field(default_factory=list)


@dataclass
class EventOccurrenceView:
    event_id: UUID
    title: str
    description: str | None
    siyuan_url: str | None
    link: str | None
    links: list[str]
    project_id: UUID | None
    rrule: str
    series_starts_at: datetime
    series_ends_at: datetime
    original_starts_at: datetime
    starts_at: datetime
    ends_at: datetime
    buffer_before_minutes: int | None
    buffer_after_minutes: int | None
    series_buffer_before_minutes: int | None
    series_buffer_after_minutes: int | None
    route_points: list[str]
    transport: str | None
    travel_minutes: int | None
    travel_stale: bool
    label_ids: list[UUID]
    source: str = "local"
    organizer: str | None = None
    attendees: str | None = None
    location: str | None = None
    response: str | None = None
    notes: list[NoteRef] = field(default_factory=list)


@dataclass
class OccurrenceView:
    task_id: UUID
    title: str
    description: str | None
    status: str
    priority: int
    duration_minutes: int | None
    original_starts_at: datetime
    starts_at: datetime
    ends_at: datetime
    deadline: datetime | None
    label_ids: list[UUID] = field(default_factory=list)
    notes: list[NoteRef] = field(default_factory=list)


class WorkService:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def create_project(self, user: User, body: ProjectWrite) -> ProjectView:
        now = utcnow()
        if body.id is not None:
            found = await self.db.get(Project, body.id)
            if found is not None:
                if found.user_id != user.id:
                    raise NotFound()
                return ProjectView(
                    id=found.id,
                    title=found.title,
                    area=found.area,
                    links=await self._project_links(user, found.id),
                )
        row = Project(
            id=body.id or uuid4(),
            user_id=user.id,
            title=body.title.strip(),
            area=_blank(body.area),
            created_at=now,
            updated_at=now,
        )
        self.db.add(row)
        await self.db.commit()
        await self.db.refresh(row)
        return ProjectView(id=row.id, title=row.title, area=row.area, links=0)

    async def list_projects(self, user: User) -> list[ProjectView]:
        rows = list(await self.db.scalars(select(Project).where(Project.user_id == user.id)))
        counted = (
            await self.db.execute(
                select(ObjectItem.project_id, func.count())
                .where(
                    ObjectItem.user_id == user.id,
                    ObjectItem.deleted_at.is_(None),
                    ObjectItem.project_id.is_not(None),
                )
                .group_by(ObjectItem.project_id)
            )
        ).all()
        links = {project_id: int(count) for project_id, count in counted}
        rows.sort(key=lambda row: (row.title.casefold(), row.created_at))
        return [
            ProjectView(id=row.id, title=row.title, area=row.area, links=links.get(row.id, 0))
            for row in rows
        ]

    async def update_project(self, user: User, project_id: UUID, body: ProjectPatch) -> ProjectView:
        row = await self._project(user, project_id)
        rows = list(await self.db.scalars(select(Project).where(Project.user_id == user.id)))
        folded = body.title.casefold()
        clash = next(
            (item for item in rows if item.id != row.id and item.title.casefold() == folded),
            None,
        )
        if clash is not None:
            raise ProjectTaken()
        row.title = body.title
        row.updated_at = utcnow()
        await self.db.commit()
        await self.db.refresh(row)
        return ProjectView(
            id=row.id,
            title=row.title,
            area=row.area,
            links=await self._project_links(user, row.id),
        )

    async def _project_links(self, user: User, project_id: UUID) -> int:
        count = await self.db.scalar(
            select(func.count())
            .select_from(ObjectItem)
            .where(
                ObjectItem.user_id == user.id,
                ObjectItem.project_id == project_id,
                ObjectItem.deleted_at.is_(None),
            )
        )
        return int(count or 0)

    async def delete_project(self, user: User, project_id: UUID) -> None:
        row = await self._project(user, project_id)
        mark_deleted(self.db, user.id, "project", row.id)
        await self.db.delete(row)
        await self.db.commit()

    async def create_label(self, user: User, body: LabelWrite) -> LabelView:
        if body.id is not None:
            found = await self.db.get(Label, body.id)
            if found is not None:
                if found.user_id != user.id:
                    raise NotFound()
                return LabelView(id=found.id, name=found.name, color=found.color, uses=0)
        now = utcnow()
        row = Label(
            id=body.id or uuid4(),
            user_id=user.id,
            name=body.name.strip(),
            created_at=now,
            updated_at=now,
        )
        self.db.add(row)
        try:
            await self.db.commit()
        except IntegrityError as exc:
            await self.db.rollback()
            raise LabelTaken() from exc
        await self.db.refresh(row)
        return LabelView(id=row.id, name=row.name, color=row.color, uses=0)

    async def update_label(self, user: User, label_id: UUID, body: LabelPatch) -> LabelView:
        row = await self._label(user, label_id)
        row.name = body.name
        row.color = body.color
        row.updated_at = utcnow()
        try:
            await self.db.commit()
        except IntegrityError as exc:
            await self.db.rollback()
            raise LabelTaken() from exc
        await self.db.refresh(row)
        return LabelView(
            id=row.id,
            name=row.name,
            color=row.color,
            uses=await self._label_uses(user, row.id),
        )

    async def _label_uses(self, user: User, label_id: UUID) -> int:
        count = await self.db.scalar(
            select(func.count())
            .select_from(ObjectLabel)
            .join(ObjectItem, ObjectItem.id == ObjectLabel.object_id)
            .where(
                ObjectLabel.label_id == label_id,
                ObjectItem.user_id == user.id,
                ObjectItem.deleted_at.is_(None),
            )
        )
        return int(count or 0)

    async def list_labels(self, user: User) -> list[LabelView]:
        labels = list(
            await self.db.scalars(select(Label).where(Label.user_id == user.id))
        )
        counted = (
            await self.db.execute(
                select(ObjectLabel.label_id, func.count())
                .join(ObjectItem, ObjectItem.id == ObjectLabel.object_id)
                .where(ObjectItem.user_id == user.id, ObjectItem.deleted_at.is_(None))
                .group_by(ObjectLabel.label_id)
            )
        ).all()
        uses = {label_id: int(count) for label_id, count in counted}
        labels.sort(key=lambda row: (-uses.get(row.id, 0), row.name.casefold()))
        return [
            LabelView(id=row.id, name=row.name, color=row.color, uses=uses.get(row.id, 0))
            for row in labels
        ]

    async def list_addresses(self, user: User) -> list[str]:
        events = await self.db.execute(
            select(EventRoutePoint.address, func.count())
            .join(ObjectItem, ObjectItem.id == EventRoutePoint.event_id)
            .where(ObjectItem.user_id == user.id, ObjectItem.deleted_at.is_(None))
            .group_by(EventRoutePoint.address)
        )
        blocks = await self.db.execute(
            select(TaskBlockRoutePoint.address, func.count())
            .join(TaskBlock, TaskBlock.id == TaskBlockRoutePoint.block_id)
            .join(ObjectItem, ObjectItem.id == TaskBlock.object_id)
            .where(ObjectItem.user_id == user.id, ObjectItem.deleted_at.is_(None))
            .group_by(TaskBlockRoutePoint.address)
        )
        kept: dict[str, tuple[str, int]] = {}

        def add(address: str, count: int) -> None:
            text = address.strip()
            if not text:
                return
            key = text.casefold()
            current = kept.get(key)
            if current is None or count > current[1]:
                kept[key] = (text, (current[1] if current else 0) + count)
            else:
                kept[key] = (current[0], current[1] + count)

        for address, count in (*events.all(), *blocks.all()):
            add(str(address), int(count))
        ranked = sorted(kept.values(), key=lambda item: (-item[1], item[0].casefold()))
        return [address for address, _count in ranked]

    async def delete_label(self, user: User, label_id: UUID) -> None:
        row = await self._label(user, label_id)
        mark_deleted(self.db, user.id, "label", row.id)
        await self.db.delete(row)
        await self.db.commit()

    async def create_event(self, user: User, body: EventWrite) -> EventView:
        _require_interval(body.starts_at, body.ends_at)
        rule = _rule(body.rrule)
        kept = await self._reuse(user, body.id, "event")
        if kept is not None:
            return await self._event_view(user, kept.id)
        now = utcnow()
        project_id = await self._project_for_write(user, body.project_id, body.project_name)
        item = self._object(user, "event", body.title, body.description, project_id, now, body.id)
        self.db.add(item)
        await self.db.flush()
        details = EventDetails(
            object_id=item.id,
            starts_at=body.starts_at,
            ends_at=body.ends_at,
            rrule=rule,
            first_on=await self._first_on(user.id, body.starts_at) if rule else None,
            buffer_before_minutes=body.buffer_before_minutes,
            buffer_after_minutes=body.buffer_after_minutes,
        )
        self.db.add(details)
        await self.db.flush()
        await write_event_route(
            self.db,
            details,
            item.id,
            {
                "route_points": body.route_points or [],
                "transport": body.transport,
                "travel_minutes": body.travel_minutes,
            },
        )
        urls = (
            clean_links(body.links)
            if body.links is not None
            else clean_links([body.link or "", body.siyuan_url or ""])
        )
        await self._replace_object_links(item.id, urls)
        await self._replace_links(item.id, body.title, body.description, *urls)
        await self._assign_labels(user, item.id, None, body.label_names)
        await self.db.commit()
        return await self._event_view(user, item.id)

    async def list_events(
        self,
        user: User,
        starts_from: datetime,
        starts_to: datetime,
    ) -> list[EventView]:
        rows = await self._events_between(user, starts_from, starts_to)
        domain = await self._siyuan_domain(user.id)
        ids = [item.id for item, _details in rows]
        links = await self._link_map(ids)
        stored_links = await self._object_link_map(ids)
        labels = await self._label_map(ids)
        routes = await points_of_events(self.db, ids)
        projects = await self._project_title_map(
            {item.project_id for item, _details in rows if item.project_id}
        )
        views = [
            self._event_from(
                item,
                details,
                links.get(item.id, []),
                projects.get(item.project_id) if item.project_id else None,
                labels.get(item.id, []),
                stored_links.get(item.id, []),
                domain,
                routes.get(item.id, []),
            )
            for item, details in rows
        ]
        await self._fill_object_notes(views, lambda row: row.id)
        return views

    async def update_event(self, user: User, event_id: UUID, patch: EventPatch) -> EventView:
        item, details = await self._event(user, event_id)
        changes = patch.model_dump(exclude_unset=True)
        starts = changes.get("starts_at", details.starts_at)
        ends = changes.get("ends_at", details.ends_at)
        _require_interval(starts, ends)
        if "title" in changes:
            item.title = changes["title"].strip()
        if "description" in changes:
            item.description = _blank(changes["description"])
        if "project_name" in changes:
            item.project_id = await self._ensure_project(user, changes["project_name"])
        elif "project_id" in changes:
            await self._project_optional(user, changes["project_id"])
            item.project_id = changes["project_id"]
        if item.source != "local" and "rrule" in changes:
            changes.pop("rrule")
        previous_rule = details.rrule
        if "rrule" in changes:
            rule = _rule(changes["rrule"])
            if item.source != "local" and rule is not None:
                raise InvalidRRule("Повтор доступен только у локального события")
            if rule is None:
                details.first_on = None
            elif details.rrule is None:
                details.first_on = await self._first_on(user.id, starts)
            elif _monthly_day_changed(details.rrule, rule):
                floor = details.first_on
                if floor is None:
                    floor = await self._first_on(user.id, details.starts_at)
                details.first_on = floor.replace(day=1)
            details.rrule = rule
        if (
            item.source == "exchange"
            and details.rrule
            and _stamp(starts) != _stamp(details.starts_at)
        ):
            zone = ZoneInfo(await self._account_zone(user.id))
            local = starts.astimezone(zone)
            details.rrule = with_clock(details.rrule, local.hour, local.minute)
        if details.rrule and (
            _stamp(starts) != _stamp(details.starts_at) or details.rrule != previous_rule
        ):
            await self._keep_removed_occurrences(
                item.id, details.rrule, await self._account_zone(user.id), details.first_on
            )
        if "buffer_before_minutes" in changes:
            details.buffer_before_minutes = changes["buffer_before_minutes"]
        if "buffer_after_minutes" in changes:
            details.buffer_after_minutes = changes["buffer_after_minutes"]
        await write_event_route(self.db, details, item.id, changes)
        details.starts_at = starts
        details.ends_at = ends
        item.updated_at = utcnow()
        await self._apply_event_links(user, item, changes)
        if "label_names" in changes:
            await self._assign_labels(user, item.id, None, changes["label_names"])
        await self.db.commit()
        return await self._event_view(user, item.id)

    async def delete_event(self, user: User, event_id: UUID) -> None:
        item, _details = await self._event(user, event_id)
        await drop_open_for_object(self.db, item.id)
        await self._clear_note_links(item.id)
        item.deleted_at = utcnow()
        item.updated_at = item.deleted_at
        await self.db.commit()

    async def create_task(self, user: User, body: TaskWrite) -> TaskView:
        kept = await self._reuse(user, body.id, "task")
        if kept is not None:
            return await self._task_view(user, kept.id)
        now = utcnow()
        project_id = await self._project_for_write(user, body.project_id, body.project_name)
        item = self._object(user, "task", body.title, body.description, project_id, now, body.id)
        self.db.add(item)
        await self.db.flush()
        self.db.add(
            TaskDetails(
                object_id=item.id,
                due_at=body.due_at,
                deadline=body.deadline,
                duration_minutes=body.duration_minutes,
                priority=body.priority,
                status=body.status,
                done_at=now if body.status == "done" else None,
                rrule=_rule(body.rrule),
                parent_id=await self._task_parent(user, body.parent_id, item.id),
            )
        )
        await self._assign_labels(user, item.id, body.label_ids, body.label_names)
        task_links = (
            clean_links(body.links)
            if body.links is not None
            else clean_links([body.siyuan_url or ""])
        )
        await self._replace_object_links(item.id, task_links)
        await self.db.commit()
        return await self._task_view(user, item.id)

    async def list_tasks(self, user: User) -> list[TaskView]:
        await archive_done_tasks(self.db, user.id)
        rows = await self._live(user, "task")
        domain = await self._siyuan_domain(user.id)
        ids = [item.id for item, _details, _title in rows]
        labels = await self._label_map(ids)
        stored_links = await self._object_link_map(ids)
        scheduled = await self._calendar_ids(ids)
        views = [
            self._task_from(
                item,
                details,
                title,
                labels.get(item.id, []),
                stored_links.get(item.id, []),
                domain,
                item.id in scheduled,
            )
            for item, details, title in rows
        ]
        await self._fill_object_notes(views, lambda row: row.id)
        await self._fill_fragments(views)
        await self._attach_block_starts(views)
        return views

    async def update_task(self, user: User, task_id: UUID, patch: TaskPatch) -> TaskView:
        item, details = await self._task(user, task_id)
        parent = await self._parent_details(details.parent_id)
        series_child = parent is not None and parent.status == "series"
        previous_status = details.status
        changes = patch.model_dump(exclude_unset=True)
        if series_child:
            for key in (
                "title",
                "description",
                "links",
                "siyuan_url",
                "project_name",
                "project_id",
                "label_names",
                "label_ids",
                "due_at",
                "deadline",
                "priority",
                "rrule",
                "parent_id",
            ):
                changes.pop(key, None)
        if changes.get("status") == "series" and details.status != "series":
            changes.pop("status")
        if details.status == "series":
            if "status" in changes and changes["status"] != "series":
                changes.pop("status")
            changes.pop("parent_id", None)
            if changes.get("deadline") is not None:
                raise SeriesDeadline()
        elif "rrule" in changes and _rule(changes.get("rrule")) is not None:
            changes["deadline"] = None
        if "title" in changes:
            item.title = changes["title"].strip()
        if "description" in changes:
            item.description = _blank(changes["description"])
        if "links" in changes or "siyuan_url" in changes:
            await self._apply_plain_links(user, item, changes)
        if "project_name" in changes:
            item.project_id = await self._ensure_project(user, changes["project_name"])
        elif "project_id" in changes:
            await self._project_optional(user, changes["project_id"])
            item.project_id = changes["project_id"]
        shift = None
        if "due_at" in changes:
            shift = _calendar_shift(details.due_at, changes["due_at"])
            details.due_at = changes["due_at"]
        if "deadline" in changes:
            details.deadline = changes["deadline"]
        if "duration_minutes" in changes:
            details.duration_minutes = changes["duration_minutes"]
        if shift is not None or (
            "duration_minutes" in changes and changes["duration_minutes"] is not None
        ):
            minutes = changes.get("duration_minutes")
            for block in await self._task_blocks(item.id):
                if shift is not None:
                    block.starts_at = block.starts_at + shift
                    block.ends_at = block.ends_at + shift
                if isinstance(minutes, int):
                    block.ends_at = block.starts_at + timedelta(minutes=minutes)
        if "priority" in changes and changes["priority"] is not None:
            details.priority = changes["priority"]
        if "status" in changes:
            incoming = changes["status"]
            if (
                series_child
                and previous_status in {"done", "archived"}
                and incoming not in {"done", "archived"}
            ):
                await self._undo_done(parent, item)
            if incoming == "done" and previous_status != "done":
                details.done_at = utcnow()
            elif incoming not in {"done", "archived"}:
                details.done_at = None
            details.status = incoming
            spawning = series_child and incoming == "done" and previous_status != "done"
            if spawning and parent is not None:
                for block in await self._task_blocks(item.id):
                    await drop_open_for_block(self.db, block.id)
                series_item = await self.db.get(ObjectItem, parent.object_id)
                if series_item is not None:
                    await self._spawn_next(user, series_item, parent, item, details)
        if "rrule" in changes and not series_child:
            rule = _rule(changes["rrule"])
            if details.status == "series":
                if rule is None:
                    await self._dissolve_series(item, details)
                else:
                    details.rrule = rule
            elif rule is not None:
                details.rrule = rule
                await self._become_series(user, item, details)
            else:
                details.rrule = None
        if "label_names" in changes:
            await self._assign_labels(user, item.id, None, changes["label_names"])
        elif "label_ids" in changes:
            await self._assign_labels(user, item.id, changes["label_ids"], None)
        if "parent_id" in changes:
            details.parent_id = await self._task_parent(user, changes["parent_id"], item.id)
        if details.status == "series":
            await self._mirror_open_child(item, details)
        item.updated_at = utcnow()
        await self.db.commit()
        return await self._task_view(user, item.id)

    async def order_tasks(self, user: User, ids: list[UUID]) -> None:
        ordered: list[UUID] = []
        seen: set[UUID] = set()
        for task_id in ids:
            if task_id in seen:
                continue
            seen.add(task_id)
            ordered.append(task_id)
        if not ordered:
            return
        rows = await self.db.execute(
            select(ObjectItem, TaskDetails)
            .join(TaskDetails, TaskDetails.object_id == ObjectItem.id)
            .where(
                ObjectItem.user_id == user.id,
                ObjectItem.type == "task",
                ObjectItem.deleted_at.is_(None),
                ObjectItem.id.in_(ordered),
            )
        )
        found = {item.id: (item, details) for item, details in rows.all()}
        now = utcnow()
        index = 0
        for task_id in ordered:
            pair = found.get(task_id)
            if pair is None:
                continue
            item, details = pair
            if details.board_order != index:
                details.board_order = index
                item.updated_at = now
            index += 1
        await self.db.commit()

    async def duplicate_task(self, user: User, task_id: UUID) -> TaskView:
        item, details = await self._task(user, task_id)
        parent = await self._parent_details(details.parent_id)
        plain = details.status == "series" or (parent is not None and parent.status == "series")
        labels = await self._label_map([item.id])
        now = utcnow()
        copy = self._object(user, "task", item.title, item.description, item.project_id, now)
        self.db.add(copy)
        await self.db.flush()
        self.db.add(
            TaskDetails(
                object_id=copy.id,
                due_at=None if plain else details.due_at,
                deadline=None if plain else details.deadline,
                duration_minutes=details.duration_minutes,
                priority=details.priority,
                status="todo" if plain else details.status,
                done_at=None if plain else details.done_at,
                rrule=None if plain else details.rrule,
            )
        )
        await self._set_labels(copy.id, labels.get(item.id, []))
        await self._replace_object_links(copy.id, await self._object_urls(item.id))
        await self.db.commit()
        return await self._task_view(user, copy.id)

    async def delete_task(self, user: User, task_id: UUID) -> None:
        item, details = await self._task(user, task_id)
        parent = await self._parent_details(details.parent_id)
        if parent is not None and parent.status == "series":
            raise SeriesShape("Появление удаляется вместе с серией")
        if details.status == "series":
            for child_id in await self._child_ids(item.id):
                child = await self.db.get(ObjectItem, child_id)
                if child is not None and child.deleted_at is None:
                    await self._erase_child(child)
        await drop_open_for_object(self.db, item.id)
        await self._clear_note_links(item.id)
        await self._release_children(item.id)
        await self._drop_fragments(user, item.id)
        item.deleted_at = utcnow()
        item.updated_at = item.deleted_at
        await self.db.commit()

    async def list_blocks(
        self,
        user: User,
        starts_from: datetime,
        starts_to: datetime,
    ) -> list[BlockView]:
        query = (
            select(TaskBlock, ObjectItem, TaskDetails)
            .join(ObjectItem, ObjectItem.id == TaskBlock.object_id)
            .join(TaskDetails, TaskDetails.object_id == ObjectItem.id)
            .where(
                ObjectItem.user_id == user.id,
                ObjectItem.deleted_at.is_(None),
                TaskBlock.starts_at < starts_to,
                TaskBlock.ends_at > starts_from,
            )
            .order_by(TaskBlock.starts_at)
        )
        rows = (await self.db.execute(query)).all()
        routes = await points_of_blocks(self.db, [block.id for block, _item, _details in rows])
        views = [
            self._block_view(block, item, details, routes.get(block.id, []))
            for block, item, details in rows
        ]
        await self._fill_object_notes(views, lambda row: row.task_id)
        await self._stamp_task_labels(views)
        return views

    async def list_task_blocks(self, user: User, task_id: UUID) -> list[BlockView]:
        item, details = await self._task(user, task_id)
        blocks = await self._task_blocks(task_id)
        routes = await points_of_blocks(self.db, [block.id for block in blocks])
        views = [
            self._block_view(block, item, details, routes.get(block.id, [])) for block in blocks
        ]
        await self._fill_object_notes(views, lambda row: row.task_id)
        await self._stamp_task_labels(views)
        return views

    async def place_block(self, user: User, task_id: UUID, starts_at: datetime) -> BlockView:
        item, details = await self._task(user, task_id)
        parent = await self._parent_details(details.parent_id)
        if details.status == "series":
            raise SeriesShape("Блок серии стоит на текущем появлении")
        if parent is not None and parent.status == "series" and await self._task_blocks(item.id):
            raise SeriesShape("У появления уже есть блок")
        if details.duration_minutes is None:
            details.duration_minutes = 30
        ends_at = starts_at + timedelta(minutes=details.duration_minutes)
        _require_interval(starts_at, ends_at)
        block = TaskBlock(object_id=item.id, starts_at=starts_at, ends_at=ends_at)
        self.db.add(block)
        await self.db.flush()
        if details.rrule and details.status != "series":
            await self._become_series(user, item, details)
        item.updated_at = utcnow()
        await self.db.commit()
        await self.db.refresh(block)
        owner = await self.db.get(ObjectItem, block.object_id)
        owner_details = await self.db.get(TaskDetails, block.object_id)
        view = self._block_view(block, owner or item, owner_details or details, [])
        await self._fill_object_notes([view], lambda row: row.task_id)
        await self._stamp_task_labels([view])
        return view

    async def move_block(
        self,
        user: User,
        block_id: UUID,
        starts_at: datetime,
        ends_at: datetime | None = None,
        buffers: dict[str, int | None] | None = None,
        road: dict[str, object] | None = None,
    ) -> BlockView:
        block, item, details = await self._owned_block(user, block_id)
        if ends_at is None:
            ends_at = starts_at + (block.ends_at - block.starts_at)
        _require_interval(starts_at, ends_at)
        block.starts_at = starts_at
        block.ends_at = ends_at
        if buffers:
            if "buffer_before_minutes" in buffers:
                block.buffer_before_minutes = buffers["buffer_before_minutes"]
            if "buffer_after_minutes" in buffers:
                block.buffer_after_minutes = buffers["buffer_after_minutes"]
        if road:
            await write_block_route(self.db, block, road)
        item.updated_at = utcnow()
        await self.db.commit()
        points = (await points_of_blocks(self.db, [block.id])).get(block.id, [])
        view = self._block_view(block, item, details, points)
        await self._fill_object_notes([view], lambda row: row.task_id)
        await self._stamp_task_labels([view])
        return view

    async def delete_block(self, user: User, block_id: UUID) -> None:
        block, item, _details = await self._owned_block(user, block_id)
        await drop_open_for_block(self.db, block.id)
        await self.db.delete(block)
        item.updated_at = utcnow()
        await self.db.commit()

    async def clear_calendar(self, user: User, task_id: UUID) -> None:
        item, details = await self._task(user, task_id)
        parent = await self._parent_details(details.parent_id)
        if parent is not None and parent.status == "series":
            raise SeriesShape("Появление снимается вместе с повтором серии")
        if details.status == "series":
            await self._dissolve_series(item, details)
        for block in await self._task_blocks(task_id):
            await drop_open_for_block(self.db, block.id)
            await self.db.delete(block)
        await self.db.execute(
            delete(TaskOccurrenceMove).where(TaskOccurrenceMove.task_id == item.id)
        )
        details.rrule = None
        item.updated_at = utcnow()
        await self.db.commit()

    async def create_note(self, user: User, body: NoteWrite) -> NoteView:
        kept = await self._reuse(user, body.id, "note")
        if kept is not None:
            return await self._note_view(user, kept.id)
        now = utcnow()
        project_id = await self._project_for_write(user, body.project_id, body.project_name)
        parent_id = await self._note_parent(user, body.parent_id, None)
        item = self._object(user, "note", body.title, None, project_id, now, body.id)
        self.db.add(item)
        await self.db.flush()
        self.db.add(
            NoteDetails(object_id=item.id, body=body.body, parent_id=parent_id, icon=body.icon)
        )
        await self._assign_labels(user, item.id, body.label_ids, body.label_names)
        note_links = (
            clean_links(body.links)
            if body.links is not None
            else clean_links([body.siyuan_url or ""])
        )
        await self._replace_object_links(item.id, note_links)
        await self._sync_fragments(user, item.id, body.body)
        await self.db.commit()
        return await self._note_view(user, item.id)

    async def list_notes(self, user: User) -> list[NoteView]:
        rows = await self._notes(user)
        domain = await self._siyuan_domain(user.id)
        ids = [item.id for item, _body, _parent, _icon, _title in rows]
        labels = await self._label_map(ids)
        stored_links = await self._object_link_map(ids)
        views = [
            self._note_from(
                item,
                body,
                parent_id,
                icon,
                title,
                labels.get(item.id, []),
                stored_links.get(item.id, []),
                domain,
            )
            for item, body, parent_id, icon, title in rows
        ]
        await self._fill_related(views)
        return views

    async def update_note(self, user: User, note_id: UUID, patch: NotePatch) -> NoteView:
        item, details = await self._note(user, note_id)
        changes = patch.model_dump(exclude_unset=True)
        if "title" in changes:
            item.title = changes["title"].strip()
        if "body" in changes:
            details.body = changes["body"]
            await self._sync_fragments(user, item.id, changes["body"])
        if "icon" in changes:
            details.icon = changes["icon"]
        if "parent_id" in changes:
            details.parent_id = await self._note_parent(user, changes["parent_id"], item.id)
        if "links" in changes or "siyuan_url" in changes:
            await self._apply_plain_links(user, item, changes)
        if "project_name" in changes:
            item.project_id = await self._ensure_project(user, changes["project_name"])
        elif "project_id" in changes:
            await self._project_optional(user, changes["project_id"])
            item.project_id = changes["project_id"]
        if "label_names" in changes:
            await self._assign_labels(user, item.id, None, changes["label_names"])
        elif "label_ids" in changes:
            await self._assign_labels(user, item.id, changes["label_ids"], None)
        item.updated_at = utcnow()
        await self.db.commit()
        return await self._note_view(user, item.id)

    async def delete_note(self, user: User, note_id: UUID) -> None:
        item, details = await self._note(user, note_id)
        await self.db.execute(
            update(NoteDetails)
            .where(NoteDetails.parent_id == item.id)
            .values(parent_id=details.parent_id)
        )
        await self._clear_note_links(item.id)
        item.deleted_at = utcnow()
        item.updated_at = item.deleted_at
        await self.db.commit()

    async def link_note(self, user: User, note_id: UUID, object_id: UUID) -> NoteLinkView:
        note_item, _details = await self._note(user, note_id)
        item = await self.db.get(ObjectItem, object_id)
        if (
            item is None
            or item.user_id != user.id
            or item.deleted_at is not None
            or item.type not in {"task", "event"}
        ):
            raise NotFound()
        existing = await self.db.get(NoteLink, {"note_id": note_id, "object_id": object_id})
        if existing is None:
            note_count = await self.db.scalar(
                select(func.count()).select_from(NoteLink).where(NoteLink.object_id == object_id)
            )
            object_count = await self.db.scalar(
                select(func.count()).select_from(NoteLink).where(NoteLink.note_id == note_id)
            )
            if (note_count or 0) >= 20 or (object_count or 0) >= 20:
                raise NoteLinkLimit()
            self.db.add(
                NoteLink(note_id=note_id, object_id=object_id, created_at=utcnow())
            )
        now = utcnow()
        note_item.updated_at = now
        item.updated_at = now
        await self.db.commit()
        starts = None
        if item.type == "event":
            details = await self.db.get(EventDetails, item.id)
            starts = details.starts_at if details is not None else None
        return NoteLinkView(
            note_id=note_item.id,
            note_title=note_item.title,
            object_id=item.id,
            object_title=item.title,
            object_type=item.type,
            starts_at=starts,
        )

    async def unlink_note(self, user: User, note_id: UUID, object_id: UUID) -> None:
        note_item = await self.db.get(ObjectItem, note_id)
        item = await self.db.get(ObjectItem, object_id)
        if (
            note_item is None
            or item is None
            or note_item.user_id != user.id
            or item.user_id != user.id
        ):
            raise NotFound()
        row = await self.db.get(NoteLink, {"note_id": note_id, "object_id": object_id})
        if row is None:
            return
        await self.db.delete(row)
        now = utcnow()
        if note_item.deleted_at is None:
            note_item.updated_at = now
        if item.deleted_at is None:
            item.updated_at = now
        await self.db.commit()

    async def note_link_choices(self, user: User, side: str) -> list[NoteChoice]:
        types = ("note",) if side == "notes" else ("task", "event")
        rows = (
            await self.db.execute(
                select(ObjectItem.id, ObjectItem.title, ObjectItem.type, EventDetails.starts_at)
                .outerjoin(EventDetails, EventDetails.object_id == ObjectItem.id)
                .where(
                    ObjectItem.user_id == user.id,
                    ObjectItem.deleted_at.is_(None),
                    ObjectItem.type.in_(types),
                )
            )
        ).all()
        choices = [
            NoteChoice(
                id=object_id,
                title=title,
                type=kind,
                starts_at=starts if kind == "event" else None,
            )
            for object_id, title, kind, starts in rows
        ]
        choices.sort(key=lambda item: item.title.casefold())
        return choices

    async def move_occurrence(
        self, user: User, task_id: UUID, body: OccurrenceMove, time_zone: str
    ) -> OccurrenceView:
        item, details = await self._task(user, task_id)
        if not details.rrule:
            raise InvalidRRule()
        original = body.original_starts_at.astimezone(UTC).replace(microsecond=0)
        starts = body.starts_at.astimezone(UTC).replace(microsecond=0)
        if not is_occurrence(details.rrule, original, time_zone):
            raise NotFound("Это появление не входит в серию")
        series = timedelta(minutes=details.duration_minutes or 30)
        changes = body.model_dump(exclude_unset=True)
        row = await self.db.scalar(
            select(TaskOccurrenceMove).where(
                TaskOccurrenceMove.task_id == item.id,
                TaskOccurrenceMove.original_starts_at == original,
            )
        )
        if "ends_at" in changes and changes["ends_at"] is not None:
            ends = changes["ends_at"].astimezone(UTC).replace(microsecond=0)
            _require_interval(starts, ends)
            stored_end = None if ends - starts == series else ends
        elif row is not None and row.ends_at is not None:
            ended = row.ends_at.astimezone(UTC).replace(microsecond=0)
            began = row.starts_at.astimezone(UTC).replace(microsecond=0)
            length = ended - began
            stored_end = None if length == series else starts + length
        else:
            stored_end = None
        if row is None:
            self.db.add(
                TaskOccurrenceMove(
                    task_id=item.id,
                    original_starts_at=original,
                    starts_at=starts,
                    ends_at=stored_end,
                )
            )
        else:
            row.starts_at = starts
            row.ends_at = stored_end
        item.updated_at = utcnow()
        await self.db.commit()
        view = self._occurrence(item, details, original, starts, stored_end)
        await self._fill_object_notes([view], lambda row: row.task_id)
        await self._stamp_task_labels([view])
        return view

    async def list_occurrences(
        self,
        user: User,
        starts_from: datetime,
        starts_to: datetime,
        time_zone: str,
        task_id: UUID | None = None,
    ) -> list[OccurrenceView]:
        if task_id is not None:
            await self._task(user, task_id)
        del starts_from, starts_to, time_zone
        return []

    async def move_event_occurrence(
        self, user: User, event_id: UUID, body: OccurrenceMove, time_zone: str
    ) -> EventOccurrenceView:
        item, details = await self._event(user, event_id)
        if not details.rrule:
            raise InvalidRRule()
        original = body.original_starts_at.astimezone(UTC).replace(microsecond=0)
        starts = body.starts_at.astimezone(UTC).replace(microsecond=0)
        floor = _series_floor(details, time_zone)
        if not is_occurrence(details.rrule, original, time_zone, floor):
            raise NotFound("Это появление не входит в серию")
        if not _on_or_after(original, floor, time_zone):
            raise NotFound("Это появление не входит в серию")
        series = _series_length(details)
        changes = body.model_dump(exclude_unset=True)
        row = await self.db.scalar(
            select(EventOccurrenceMove).where(
                EventOccurrenceMove.event_id == item.id,
                EventOccurrenceMove.original_starts_at == original,
            )
        )
        if "ends_at" in changes and changes["ends_at"] is not None:
            ends = changes["ends_at"].astimezone(UTC).replace(microsecond=0)
            _require_interval(starts, ends)
            stored_end = None if ends - starts == series else ends
        elif row is not None and row.ends_at is not None:
            ended = row.ends_at.astimezone(UTC).replace(microsecond=0)
            began = row.starts_at.astimezone(UTC).replace(microsecond=0)
            length = ended - began
            stored_end = None if length == series else starts + length
        else:
            stored_end = None
        if row is None:
            row = EventOccurrenceMove(
                event_id=item.id,
                original_starts_at=original,
                starts_at=starts,
                ends_at=stored_end,
            )
            self.db.add(row)
        else:
            row.starts_at = starts
            row.ends_at = stored_end
        item.updated_at = utcnow()
        await self.db.commit()
        urls = await self._urls(item.id)
        labels = await self._label_map([item.id])
        stored = await self._object_urls(item.id)
        overrides = await self._occurrence_buffers(item.id)
        domain = await self._siyuan_domain(user.id)
        shown = self._event_occurrence(
            item,
            details,
            urls,
            labels.get(item.id, []),
            stored,
            original,
            starts,
            _occurrence_end(starts, series, row),
            domain,
            overrides.get(original),
        )
        await self._fill_object_notes([shown], lambda row: row.event_id)
        return shown

    async def exclude_event_occurrence(
        self, user: User, event_id: UUID, original_starts_at: datetime, time_zone: str
    ) -> None:
        item, details = await self._event(user, event_id)
        if not details.rrule:
            raise InvalidRRule()
        original = original_starts_at.astimezone(UTC).replace(microsecond=0)
        floor = _series_floor(details, time_zone)
        if not is_occurrence(details.rrule, original, time_zone, floor):
            raise NotFound("Это появление не входит в серию")
        if not _on_or_after(original, floor, time_zone):
            raise NotFound("Это появление не входит в серию")
        row = await self.db.scalar(
            select(EventOccurrenceExclusion).where(
                EventOccurrenceExclusion.event_id == item.id,
                EventOccurrenceExclusion.original_starts_at == original,
            )
        )
        if row is None:
            self.db.add(EventOccurrenceExclusion(event_id=item.id, original_starts_at=original))
        account = await self.db.get(UserSettings, user.id)
        if account is not None:
            await drop_open_for_occurrence(self.db, item.id, original, account)
        kept = await self._occurrence_buffers(item.id)
        override = kept.get(original)
        if override is not None:
            await self.db.delete(override)
        item.updated_at = utcnow()
        await self.db.commit()

    async def set_occurrence_buffer(
        self,
        user: User,
        event_id: UUID,
        original_starts_at: datetime,
        before: int | None,
        after: int | None,
        time_zone: str,
    ) -> None:
        item, details = await self._event(user, event_id)
        if not details.rrule:
            raise InvalidRRule()
        original = original_starts_at.astimezone(UTC).replace(microsecond=0)
        floor = _series_floor(details, time_zone)
        if not is_occurrence(details.rrule, original, time_zone, floor):
            raise NotFound("Это появление не входит в серию")
        if not _on_or_after(original, floor, time_zone):
            raise NotFound("Это появление не входит в серию")
        if original in await self._excluded(item.id):
            raise NotFound("Это появление не входит в серию")
        overrides = await self._occurrence_buffers(item.id)
        row = overrides.get(original)
        same = before == details.buffer_before_minutes and after == details.buffer_after_minutes
        if same:
            if row is not None:
                await self.db.delete(row)
        elif row is None:
            self.db.add(
                EventOccurrenceBuffer(
                    event_id=item.id,
                    original_starts_at=original,
                    buffer_before_minutes=before,
                    buffer_after_minutes=after,
                )
            )
        else:
            row.buffer_before_minutes = before
            row.buffer_after_minutes = after
        item.updated_at = utcnow()
        await self.db.commit()

    async def _occurrence_buffers(self, event_id: UUID) -> dict[datetime, EventOccurrenceBuffer]:
        rows = await self.db.scalars(
            select(EventOccurrenceBuffer).where(EventOccurrenceBuffer.event_id == event_id)
        )
        return {
            row.original_starts_at.astimezone(UTC).replace(microsecond=0): row for row in rows
        }

    async def _excluded(self, event_id: UUID) -> set[datetime]:
        rows = await self.db.scalars(
            select(EventOccurrenceExclusion).where(EventOccurrenceExclusion.event_id == event_id)
        )
        return {row.original_starts_at.astimezone(UTC).replace(microsecond=0) for row in rows}

    async def list_event_occurrences(
        self,
        user: User,
        starts_from: datetime,
        starts_to: datetime,
        time_zone: str,
        event_id: UUID | None = None,
    ) -> list[EventOccurrenceView]:
        if event_id is not None:
            await self._event(user, event_id)
        query = (
            select(ObjectItem, EventDetails)
            .join(EventDetails, EventDetails.object_id == ObjectItem.id)
            .where(
                ObjectItem.user_id == user.id,
                ObjectItem.type == "event",
                ObjectItem.deleted_at.is_(None),
                EventDetails.rrule.is_not(None),
            )
        )
        if event_id is not None:
            query = query.where(ObjectItem.id == event_id)
        rows = (await self.db.execute(query)).all()
        domain = await self._siyuan_domain(user.id)
        ids = [item.id for item, _details in rows]
        links = await self._link_map(ids)
        stored_links = await self._object_link_map(ids)
        labels = await self._label_map(ids)
        found: list[EventOccurrenceView] = []
        for item, details in rows:
            found.extend(
                await self._expand_event(
                    item,
                    details,
                    links.get(item.id, []),
                    labels.get(item.id, []),
                    stored_links.get(item.id, []),
                    starts_from,
                    starts_to,
                    time_zone,
                    domain,
                )
            )
        found.sort(key=lambda row: (row.starts_at, row.title))
        await self._fill_object_notes(found, lambda row: row.event_id)
        return found

    async def _expand_event(
        self,
        item: ObjectItem,
        details: EventDetails,
        urls: list[str],
        label_ids: list[UUID],
        stored: list[str],
        starts_from: datetime,
        starts_to: datetime,
        time_zone: str,
        domain: str | None,
    ) -> list[EventOccurrenceView]:
        if not details.rrule:
            return []
        route = (await points_of_events(self.db, [item.id])).get(item.id, [])
        floor = _series_floor(details, time_zone)
        produced = expand(details.rrule, starts_from, starts_to, time_zone, floor)
        excluded = await self._excluded(item.id)
        overrides = await self._occurrence_buffers(item.id)
        moves = await self.db.scalars(
            select(EventOccurrenceMove).where(EventOccurrenceMove.event_id == item.id)
        )
        by_original = {
            move.original_starts_at.astimezone(UTC).replace(microsecond=0): move for move in moves
        }
        shown: list[EventOccurrenceView] = []
        seen: set[datetime] = set()
        for original in produced:
            if original in excluded:
                continue
            move = by_original.get(original)
            starts = move.starts_at.astimezone(UTC).replace(microsecond=0) if move else original
            series = _series_length(details)
            if starts_from <= starts < starts_to:
                shown.append(
                    self._event_occurrence(
                        item,
                        details,
                        urls,
                        label_ids,
                        stored,
                        original,
                        starts,
                        _occurrence_end(starts, series, move),
                        domain,
                        overrides.get(original),
                        route,
                    )
                )
            seen.add(original)
        for original, move in by_original.items():
            if original in seen or original in excluded:
                continue
            if not is_occurrence(details.rrule, original, time_zone, floor):
                continue
            if not _on_or_after(original, floor, time_zone):
                continue
            starts = move.starts_at.astimezone(UTC).replace(microsecond=0)
            series = _series_length(details)
            if starts_from <= starts < starts_to:
                shown.append(
                    self._event_occurrence(
                        item,
                        details,
                        urls,
                        label_ids,
                        stored,
                        original,
                        starts,
                        _occurrence_end(starts, series, move),
                        domain,
                        overrides.get(original),
                        route,
                    )
                )
        return shown

    def _event_occurrence(
        self,
        item: ObjectItem,
        details: EventDetails,
        urls: list[str],
        label_ids: list[UUID],
        stored: list[str],
        original: datetime,
        starts: datetime,
        ends: datetime,
        domain: str | None,
        override: EventOccurrenceBuffer | None = None,
        route: list[str] | None = None,
    ) -> EventOccurrenceView:
        rule = details.rrule or ""
        siyuan = matched_siyuan(stored, domain)
        shown_link = _explicit_link(item, urls)
        return EventOccurrenceView(
            event_id=item.id,
            title=item.title,
            description=item.description,
            siyuan_url=siyuan,
            link=shown_link,
            links=_visible_links(stored, siyuan, shown_link),
            project_id=item.project_id,
            rrule=rule,
            series_starts_at=details.starts_at,
            series_ends_at=details.ends_at,
            original_starts_at=original,
            starts_at=starts,
            ends_at=ends,
            buffer_before_minutes=(
                override.buffer_before_minutes if override else details.buffer_before_minutes
            ),
            buffer_after_minutes=(
                override.buffer_after_minutes if override else details.buffer_after_minutes
            ),
            series_buffer_before_minutes=details.buffer_before_minutes,
            series_buffer_after_minutes=details.buffer_after_minutes,
            route_points=route or [],
            transport=details.transport,
            travel_minutes=details.travel_minutes,
            travel_stale=details.travel_stale,
            label_ids=label_ids,
            source=item.source,
            organizer=details.organizer,
            attendees=details.attendees,
            location=details.location,
            response=details.response,
        )

    def _occurrence(
        self,
        item: ObjectItem,
        details: TaskDetails,
        original: datetime,
        starts: datetime,
        ends: datetime | None = None,
    ) -> OccurrenceView:
        minutes = details.duration_minutes or 30
        shown = ends if ends is not None else starts + timedelta(minutes=minutes)
        return OccurrenceView(
            task_id=item.id,
            title=item.title,
            description=item.description,
            status=details.status,
            priority=details.priority,
            duration_minutes=details.duration_minutes,
            original_starts_at=original,
            starts_at=starts,
            ends_at=shown,
            deadline=details.deadline,
        )

    def _object(
        self,
        user: User,
        kind: str,
        title: str,
        description: str | None,
        project_id: UUID | None,
        now: datetime,
        object_id: UUID | None = None,
    ) -> ObjectItem:
        return ObjectItem(
            id=object_id or uuid4(),
            user_id=user.id,
            type=kind,
            title=title.strip(),
            description=_blank(description),
            project_id=project_id,
            source="local",
            created_at=now,
            updated_at=now,
        )

    async def _assign_labels(
        self,
        user: User,
        object_id: UUID,
        label_ids: list[UUID] | None,
        label_names: list[str] | None,
    ) -> None:
        if label_names is not None:
            ids = await self._ensure_labels(user, label_names)
        else:
            ids = list(dict.fromkeys(label_ids or []))
            await self._labels_owned(user, ids)
        await self._set_labels(object_id, ids)

    async def _ensure_labels(self, user: User, names: list[str]) -> list[UUID]:
        wanted: list[str] = []
        seen: set[str] = set()
        for raw in names:
            name = raw.strip()
            if not name:
                continue
            if len(name) > 80:
                raise InvalidLabel()
            key = name.casefold()
            if key in seen:
                continue
            seen.add(key)
            wanted.append(name)
        rows = list(await self.db.scalars(select(Label).where(Label.user_id == user.id)))
        by_name = {row.name.casefold(): row for row in rows}
        ids: list[UUID] = []
        for name in wanted:
            found = by_name.get(name.casefold())
            if found is None:
                now = utcnow()
                found = Label(user_id=user.id, name=name, created_at=now, updated_at=now)
                self.db.add(found)
                await self.db.flush()
                by_name[name.casefold()] = found
            ids.append(found.id)
        return ids

    async def _set_labels(self, object_id: UUID, label_ids: list[UUID]) -> None:
        await self.db.execute(delete(ObjectLabel).where(ObjectLabel.object_id == object_id))
        for label_id in dict.fromkeys(label_ids):
            self.db.add(ObjectLabel(object_id=object_id, label_id=label_id))

    async def _project(self, user: User, project_id: UUID) -> Project:
        row = await self.db.get(Project, project_id)
        if row is None or row.user_id != user.id:
            raise NotFound()
        return row

    async def _project_optional(self, user: User, project_id: UUID | None) -> None:
        if project_id is not None:
            await self._project(user, project_id)

    async def _project_for_write(
        self, user: User, project_id: UUID | None, project_name: str | None
    ) -> UUID | None:
        if project_name is not None:
            return await self._ensure_project(user, project_name)
        await self._project_optional(user, project_id)
        return project_id

    async def _ensure_project(self, user: User, raw: str | None) -> UUID | None:
        title = (raw or "").strip()
        if not title:
            return None
        if len(title) > 200:
            raise InvalidProject()
        rows = list(
            await self.db.scalars(
                select(Project).where(Project.user_id == user.id).order_by(Project.created_at)
            )
        )
        exact = next((row for row in rows if row.title == title), None)
        if exact is not None:
            return exact.id
        folded = next((row for row in rows if row.title.casefold() == title.casefold()), None)
        if folded is not None:
            return folded.id
        now = utcnow()
        created = Project(
            user_id=user.id,
            title=title,
            area=None,
            created_at=now,
            updated_at=now,
        )
        self.db.add(created)
        await self.db.flush()
        return created.id

    async def _project_title(self, project_id: UUID | None) -> str | None:
        if project_id is None:
            return None
        row = await self.db.get(Project, project_id)
        return None if row is None else row.title

    async def _project_title_map(self, project_ids: set[UUID]) -> dict[UUID, str]:
        if not project_ids:
            return {}
        rows = await self.db.scalars(select(Project).where(Project.id.in_(project_ids)))
        return {row.id: row.title for row in rows}

    async def _label(self, user: User, label_id: UUID) -> Label:
        row = await self.db.get(Label, label_id)
        if row is None or row.user_id != user.id:
            raise NotFound()
        return row

    async def _labels_owned(self, user: User, label_ids: list[UUID]) -> None:
        for label_id in dict.fromkeys(label_ids):
            await self._label(user, label_id)

    async def _reuse(self, user: User, object_id: UUID | None, kind: str) -> ObjectItem | None:
        if object_id is None:
            return None
        found = await self.db.get(ObjectItem, object_id)
        if found is None:
            return None
        if found.user_id != user.id or found.type != kind:
            raise NotFound()
        return found

    async def _task(self, user: User, task_id: UUID) -> tuple[ObjectItem, TaskDetails]:
        item = await self.db.get(ObjectItem, task_id)
        details = await self.db.get(TaskDetails, task_id)
        if (
            item is None
            or details is None
            or item.user_id != user.id
            or item.type != "task"
            or item.deleted_at
        ):
            raise NotFound()
        return item, details

    async def _task_blocks(self, task_id: UUID) -> list[TaskBlock]:
        rows = await self.db.scalars(
            select(TaskBlock).where(TaskBlock.object_id == task_id).order_by(TaskBlock.starts_at)
        )
        return list(rows)

    async def _owned_block(
        self, user: User, block_id: UUID
    ) -> tuple[TaskBlock, ObjectItem, TaskDetails]:
        block = await self.db.get(TaskBlock, block_id)
        if block is None:
            raise NotFound()
        item, details = await self._task(user, block.object_id)
        return block, item, details

    def _block_view(
        self,
        block: TaskBlock,
        item: ObjectItem,
        details: TaskDetails,
        route: list[str] | None = None,
    ) -> BlockView:
        return BlockView(
            id=block.id,
            task_id=item.id,
            title=item.title,
            description=item.description,
            status=details.status,
            priority=details.priority,
            duration_minutes=details.duration_minutes,
            starts_at=block.starts_at,
            ends_at=block.ends_at,
            buffer_before_minutes=block.buffer_before_minutes,
            buffer_after_minutes=block.buffer_after_minutes,
            route_points=route or [],
            transport=block.transport,
            travel_minutes=block.travel_minutes,
            travel_stale=block.travel_stale,
            deadline=details.deadline,
        )

    async def _event(self, user: User, event_id: UUID) -> tuple[ObjectItem, EventDetails]:
        item = await self.db.get(ObjectItem, event_id)
        details = await self.db.get(EventDetails, event_id)
        if (
            item is None
            or details is None
            or item.user_id != user.id
            or item.type != "event"
            or item.deleted_at
        ):
            raise NotFound()
        return item, details

    async def _events_between(
        self,
        user: User,
        starts_from: datetime,
        starts_to: datetime,
    ) -> list[tuple[ObjectItem, EventDetails]]:
        query = (
            select(ObjectItem, EventDetails)
            .join(EventDetails, EventDetails.object_id == ObjectItem.id)
            .where(
                ObjectItem.user_id == user.id,
                ObjectItem.type == "event",
                ObjectItem.deleted_at.is_(None),
                EventDetails.starts_at < starts_to,
                EventDetails.ends_at > starts_from,
            )
            .order_by(EventDetails.starts_at)
        )
        return list((await self.db.execute(query)).all())

    async def _urls(self, event_id: UUID) -> list[str]:
        rows = await self.db.scalars(select(EventLink.url).where(EventLink.event_id == event_id))
        return list(rows)

    async def _link_map(self, event_ids: list[UUID]) -> dict[UUID, list[str]]:
        if not event_ids:
            return {}
        rows = await self.db.scalars(select(EventLink).where(EventLink.event_id.in_(event_ids)))
        found: dict[UUID, list[str]] = {}
        for row in rows:
            found.setdefault(row.event_id, []).append(row.url)
        return found

    async def _replace_links(
        self, event_id: UUID, title: str, description: str | None, *explicit: str | None
    ) -> None:
        await self.db.execute(delete(EventLink).where(EventLink.event_id == event_id))
        urls = [url for url, _kind in meeting_links(title, description, *explicit)]
        for link in explicit:
            text = _blank(link)
            if text and text not in urls:
                urls.append(text)
        for url in dict.fromkeys(urls):
            self.db.add(EventLink(event_id=event_id, url=url))

    async def _keep_removed_occurrences(
        self, event_id: UUID, rule: str, zone: str, floor: date | None
    ) -> None:
        """Снятый день остаётся снятым, когда время серии меняется."""
        clock = ZoneInfo(zone)

        def slot(moment: datetime) -> datetime | None:
            day = account_date(moment, zone)
            start = datetime.combine(day, time.min, tzinfo=clock)
            produced = expand(rule, start, start + timedelta(days=1), zone, floor)
            return produced[0] if len(produced) == 1 else None

        async def align(
            rows: list[EventOccurrenceExclusion | EventOccurrenceMove | EventOccurrenceBuffer],
        ) -> None:
            kept: dict[datetime, object] = {}
            for row in rows:
                current = _stamp(row.original_starts_at)
                target = slot(current)
                key = current if target is None else target
                if key in kept:
                    await self.db.delete(row)
                    continue
                if target is not None and target != current:
                    row.original_starts_at = target
                kept[key] = row

        exclusions = list(
            await self.db.scalars(
                select(EventOccurrenceExclusion).where(
                    EventOccurrenceExclusion.event_id == event_id
                )
            )
        )
        moves = list(
            await self.db.scalars(
                select(EventOccurrenceMove).where(EventOccurrenceMove.event_id == event_id)
            )
        )
        buffers = list(
            await self.db.scalars(
                select(EventOccurrenceBuffer).where(EventOccurrenceBuffer.event_id == event_id)
            )
        )
        await align(exclusions)
        await align(moves)
        await align(buffers)

    async def _account_zone(self, user_id: UUID) -> str:
        settings = await self.db.get(UserSettings, user_id)
        return settings.timezone if settings is not None else "UTC"

    async def _first_on(self, user_id: UUID, starts_at: datetime) -> date:
        return account_date(starts_at, await self._account_zone(user_id))

    async def _siyuan_domain(self, user_id: UUID) -> str | None:
        settings = await self.db.get(UserSettings, user_id)
        if settings is None:
            return None
        return settings.siyuan_domain

    async def _object_urls(self, object_id: UUID) -> list[str]:
        rows = await self.db.scalars(
            select(ObjectLink)
            .where(ObjectLink.object_id == object_id)
            .order_by(ObjectLink.position, ObjectLink.url)
        )
        return [row.url for row in rows]

    async def _object_link_map(self, object_ids: list[UUID]) -> dict[UUID, list[str]]:
        if not object_ids:
            return {}
        rows = await self.db.scalars(
            select(ObjectLink)
            .where(ObjectLink.object_id.in_(object_ids))
            .order_by(ObjectLink.position, ObjectLink.url)
        )
        found: dict[UUID, list[str]] = {}
        for row in rows:
            found.setdefault(row.object_id, []).append(row.url)
        return found

    async def _replace_object_links(self, object_id: UUID, urls: list[str]) -> None:
        await self.db.execute(delete(ObjectLink).where(ObjectLink.object_id == object_id))
        for index, url in enumerate(urls):
            self.db.add(ObjectLink(object_id=object_id, url=url, position=index))

    async def _apply_plain_links(
        self, user: User, item: ObjectItem, changes: dict[str, object]
    ) -> None:
        if "links" in changes:
            raw = changes["links"]
            urls = clean_links(raw if isinstance(raw, list) else [])
        else:
            urls = await self._object_urls(item.id)
            raw_siyuan = changes.get("siyuan_url")
            nxt = _blank(raw_siyuan if isinstance(raw_siyuan, str) else None)
            previous = matched_siyuan(urls, await self._siyuan_domain(user.id))
            if nxt != previous:
                urls = swap_link(urls, previous, nxt)
        await self._replace_object_links(item.id, urls)

    async def _apply_event_links(
        self, user: User, item: ObjectItem, changes: dict[str, object]
    ) -> None:
        current = await self._object_urls(item.id)
        if "links" in changes:
            raw = changes["links"]
            urls = clean_links(raw if isinstance(raw, list) else [])
        else:
            urls = list(current)
            if "siyuan_url" in changes:
                raw_siyuan = changes.get("siyuan_url")
                nxt = _blank(raw_siyuan if isinstance(raw_siyuan, str) else None)
                previous = matched_siyuan(urls, await self._siyuan_domain(user.id))
                if nxt != previous:
                    urls = swap_link(urls, previous, nxt)
            if "link" in changes:
                extra = _blank(changes["link"] if isinstance(changes.get("link"), str) else None)
                previous = _explicit_link(item, await self._urls(item.id))
                urls = swap_link(urls, previous, extra)
        await self._replace_object_links(item.id, urls)
        await self._replace_links(item.id, item.title, item.description, *urls)

    async def _event_view(self, user: User, event_id: UUID) -> EventView:
        item, details = await self._event(user, event_id)
        urls = await self._urls(event_id)
        labels = await self._label_map([event_id])
        stored = await self._object_urls(event_id)
        route = (await points_of_events(self.db, [event_id])).get(event_id, [])
        view = self._event_from(
            item,
            details,
            urls,
            await self._project_title(item.project_id),
            labels.get(event_id, []),
            stored,
            await self._siyuan_domain(user.id),
            route,
        )
        await self._fill_object_notes([view], lambda row: row.id)
        return view

    def _event_from(
        self,
        item: ObjectItem,
        details: EventDetails,
        urls: list[str],
        project_title: str | None,
        label_ids: list[UUID],
        stored: list[str],
        domain: str | None,
        route: list[str] | None = None,
    ) -> EventView:
        joins = meeting_links(item.title, item.description, details.location, *urls)
        explicit = _explicit_link(item, urls)
        siyuan = matched_siyuan(stored, domain)
        return EventView(
            id=item.id,
            title=item.title,
            description=item.description,
            siyuan_url=siyuan,
            link=explicit,
            links=_visible_links(stored, siyuan, explicit),
            source=item.source,
            starts_at=details.starts_at,
            ends_at=details.ends_at,
            join_links=[JoinView(url=url, kind=kind) for url, kind in joins],
            project_id=item.project_id,
            project_title=project_title,
            rrule=details.rrule,
            first_on=details.first_on,
            buffer_before_minutes=details.buffer_before_minutes,
            buffer_after_minutes=details.buffer_after_minutes,
            route_points=route or [],
            transport=details.transport,
            travel_minutes=details.travel_minutes,
            travel_stale=details.travel_stale,
            location=details.location,
            attendees=details.attendees,
            organizer=details.organizer,
            response=details.response,
            label_ids=label_ids,
            created_at=item.created_at,
            updated_at=item.updated_at,
        )

    async def _note(self, user: User, note_id: UUID) -> tuple[ObjectItem, NoteDetails]:
        item = await self.db.get(ObjectItem, note_id)
        details = await self.db.get(NoteDetails, note_id)
        if (
            item is None
            or details is None
            or item.user_id != user.id
            or item.type != "note"
            or item.deleted_at
        ):
            raise NotFound()
        return item, details

    async def _live(
        self, user: User, kind: str
    ) -> list[tuple[ObjectItem, TaskDetails, str | None]]:
        query = (
            select(ObjectItem, TaskDetails, Project.title)
            .join(TaskDetails, TaskDetails.object_id == ObjectItem.id)
            .outerjoin(Project, Project.id == ObjectItem.project_id)
            .where(
                ObjectItem.user_id == user.id,
                ObjectItem.type == kind,
                ObjectItem.deleted_at.is_(None),
            )
            .order_by(ObjectItem.created_at.desc())
        )
        return list((await self.db.execute(query)).all())

    async def _notes(
        self, user: User
    ) -> list[tuple[ObjectItem, str, UUID | None, str | None, str | None]]:
        query = (
            select(
                ObjectItem,
                NoteDetails.body,
                NoteDetails.parent_id,
                NoteDetails.icon,
                Project.title,
            )
            .join(NoteDetails, NoteDetails.object_id == ObjectItem.id)
            .outerjoin(Project, Project.id == ObjectItem.project_id)
            .where(
                ObjectItem.user_id == user.id,
                ObjectItem.type == "note",
                ObjectItem.deleted_at.is_(None),
            )
            .order_by(ObjectItem.created_at.desc())
        )
        return list((await self.db.execute(query)).all())

    async def _calendar_ids(self, object_ids: list[UUID]) -> set[UUID]:
        if not object_ids:
            return set()
        rows = await self.db.scalars(
            select(TaskBlock.object_id).where(TaskBlock.object_id.in_(object_ids)).distinct()
        )
        return set(rows.all())

    async def _stamp_task_labels(self, views: list[BlockView] | list[OccurrenceView]) -> None:
        if not views:
            return
        labels = await self._label_map([row.task_id for row in views])
        for row in views:
            row.label_ids = labels.get(row.task_id, [])

    async def _label_map(self, object_ids: list[UUID]) -> dict[UUID, list[UUID]]:
        if not object_ids:
            return {}
        rows = await self.db.scalars(
            select(ObjectLabel).where(ObjectLabel.object_id.in_(object_ids))
        )
        found: dict[UUID, list[UUID]] = {}
        for row in rows:
            found.setdefault(row.object_id, []).append(row.label_id)
        return found

    async def _notes_of(self, object_ids: list[UUID]) -> dict[UUID, list[NoteRef]]:
        unique = list(dict.fromkeys(object_ids))
        if not unique:
            return {}
        rows = (
            await self.db.execute(
                select(NoteLink.object_id, ObjectItem.id, ObjectItem.title)
                .join(ObjectItem, ObjectItem.id == NoteLink.note_id)
                .where(NoteLink.object_id.in_(unique), ObjectItem.deleted_at.is_(None))
            )
        ).all()
        found: dict[UUID, list[NoteRef]] = {}
        for object_id, note_id, title in rows:
            found.setdefault(object_id, []).append(NoteRef(id=note_id, title=title))
        for bucket in found.values():
            bucket.sort(key=lambda item: item.title.casefold())
        return found

    async def _related_of(self, note_ids: list[UUID]) -> dict[UUID, list[RelatedRef]]:
        unique = list(dict.fromkeys(note_ids))
        if not unique:
            return {}
        rows = (
            await self.db.execute(
                select(
                    NoteLink.note_id,
                    ObjectItem.id,
                    ObjectItem.type,
                    ObjectItem.title,
                    EventDetails.starts_at,
                )
                .join(ObjectItem, ObjectItem.id == NoteLink.object_id)
                .outerjoin(EventDetails, EventDetails.object_id == ObjectItem.id)
                .where(
                    NoteLink.note_id.in_(unique),
                    ObjectItem.deleted_at.is_(None),
                    ObjectItem.type.in_(("task", "event")),
                )
            )
        ).all()
        found: dict[UUID, list[RelatedRef]] = {}
        for note_id, object_id, kind, title, starts in rows:
            found.setdefault(note_id, []).append(
                RelatedRef(
                    id=object_id,
                    title=title,
                    type=kind,
                    starts_at=starts if kind == "event" else None,
                )
            )
        for bucket in found.values():
            bucket.sort(key=lambda item: item.title.casefold())
        return found

    async def _fill_object_notes(self, rows: list, key) -> None:
        found = await self._notes_of([key(row) for row in rows])
        for row in rows:
            row.notes = found.get(key(row), [])

    async def _fill_related(self, rows: list[NoteView]) -> None:
        found = await self._related_of([row.id for row in rows])
        for row in rows:
            row.related = found.get(row.id, [])

    async def _clear_note_links(self, object_id: UUID) -> None:
        rows = list(
            await self.db.scalars(
                select(NoteLink).where(
                    or_(NoteLink.note_id == object_id, NoteLink.object_id == object_id)
                )
            )
        )
        if not rows:
            return
        now = utcnow()
        peer_ids = [row.object_id if row.note_id == object_id else row.note_id for row in rows]
        for row in rows:
            await self.db.delete(row)
        peers = await self.db.scalars(select(ObjectItem).where(ObjectItem.id.in_(peer_ids)))
        for peer in peers:
            if peer.deleted_at is None:
                peer.updated_at = now

    async def _task_view(self, user: User, task_id: UUID) -> TaskView:
        rows = [row for row in await self._live(user, "task") if row[0].id == task_id]
        if not rows:
            raise NotFound()
        labels = await self._label_map([task_id])
        stored = await self._object_link_map([task_id])
        item, details, title = rows[0]
        scheduled = await self._calendar_ids([task_id])
        view = self._task_from(
            item,
            details,
            title,
            labels.get(task_id, []),
            stored.get(task_id, []),
            await self._siyuan_domain(user.id),
            task_id in scheduled,
        )
        await self._fill_object_notes([view], lambda row: row.id)
        await self._fill_fragments([view])
        await self._attach_block_starts([view])
        return view

    async def _note_view(self, user: User, note_id: UUID) -> NoteView:
        rows = [row for row in await self._notes(user) if row[0].id == note_id]
        if not rows:
            raise NotFound()
        labels = await self._label_map([note_id])
        stored = await self._object_link_map([note_id])
        item, body, parent_id, icon, title = rows[0]
        view = self._note_from(
            item,
            body,
            parent_id,
            icon,
            title,
            labels.get(note_id, []),
            stored.get(note_id, []),
            await self._siyuan_domain(user.id),
        )
        await self._fill_related([view])
        return view

    def _task_from(
        self,
        item: ObjectItem,
        details: TaskDetails,
        project_title: str | None,
        label_ids: list[UUID],
        stored: list[str],
        domain: str | None,
        on_calendar: bool,
    ) -> TaskView:
        siyuan = matched_siyuan(stored, domain)
        return TaskView(
            id=item.id,
            title=item.title,
            description=item.description,
            siyuan_url=siyuan,
            project_id=item.project_id,
            project_title=project_title,
            label_ids=label_ids,
            due_at=details.due_at,
            deadline=details.deadline,
            duration_minutes=details.duration_minutes,
            priority=details.priority,
            status=details.status,
            rrule=details.rrule,
            links=_visible_links(stored, siyuan, None),
            on_calendar=on_calendar,
            board_order=details.board_order,
            created_at=item.created_at,
            updated_at=item.updated_at,
            parent_id=details.parent_id,
        )

    async def _attach_block_starts(self, views: list[TaskView]) -> None:
        if not views:
            return
        starts = await self._block_start_map([view.id for view in views])
        for view in views:
            view.block_start = starts.get(view.id)

    async def _block_start_map(self, object_ids: list[UUID]) -> dict[UUID, datetime]:
        if not object_ids:
            return {}
        rows = await self.db.execute(
            select(TaskBlock.object_id, func.min(TaskBlock.starts_at))
            .where(TaskBlock.object_id.in_(object_ids))
            .group_by(TaskBlock.object_id)
        )
        return {object_id: start for object_id, start in rows.all()}

    async def _parent_details(self, parent_id: UUID | None) -> TaskDetails | None:
        if parent_id is None:
            return None
        return await self.db.get(TaskDetails, parent_id)

    async def _child_ids(self, series_id: UUID) -> list[UUID]:
        rows = await self.db.scalars(
            select(TaskDetails.object_id).where(TaskDetails.parent_id == series_id)
        )
        return list(rows.all())

    async def _open_child_row(self, series_id: UUID) -> tuple[ObjectItem, TaskDetails] | None:
        rows = await self.db.execute(
            select(ObjectItem, TaskDetails)
            .join(TaskDetails, TaskDetails.object_id == ObjectItem.id)
            .where(
                TaskDetails.parent_id == series_id,
                ObjectItem.deleted_at.is_(None),
                TaskDetails.status.notin_(("done", "archived")),
            )
            .order_by(ObjectItem.created_at.desc())
        )
        found = rows.first()
        if found is None:
            return None
        return found[0], found[1]

    async def _erase_child(self, child: ObjectItem) -> None:
        now = utcnow()
        await drop_open_for_object(self.db, child.id)
        for block in await self._task_blocks(child.id):
            await drop_open_for_block(self.db, block.id)
            await self.db.delete(block)
        child.deleted_at = now
        child.updated_at = now

    async def _become_series(self, user: User, item: ObjectItem, details: TaskDetails) -> None:
        if details.parent_id is not None:
            raise SeriesShape("Повтор доступен у задачи без родителя")
        kids = await self.db.scalar(
            select(func.count())
            .select_from(TaskDetails)
            .join(ObjectItem, ObjectItem.id == TaskDetails.object_id)
            .where(
                TaskDetails.parent_id == item.id,
                ObjectItem.deleted_at.is_(None),
                TaskDetails.status.notin_(("done", "archived")),
            )
        )
        if kids:
            raise SeriesShape("Сначала уберите подзадачи")
        blocks = await self._task_blocks(item.id)
        if not blocks:
            raise SeriesShape("Повтор включается у задачи, которая стоит на календаре")
        kept = blocks[0]
        for extra in blocks[1:]:
            await drop_open_for_block(self.db, extra.id)
            await self.db.delete(extra)
        await self.db.flush()
        status = details.status if details.status != "series" else "todo"
        now = utcnow()
        child = self._object(user, "task", item.title, item.description, item.project_id, now)
        self.db.add(child)
        await self.db.flush()
        self.db.add(
            TaskDetails(
                object_id=child.id,
                due_at=kept.starts_at,
                deadline=None,
                duration_minutes=details.duration_minutes,
                priority=details.priority,
                status=status,
                done_at=details.done_at if status == "done" else None,
                rrule=None,
                parent_id=item.id,
            )
        )
        kept.object_id = child.id
        await self._retarget_block_reminder(kept.id, child.id)
        await self._copy_labels(item.id, child.id)
        await self._copy_links(item.id, child.id)
        await self._replace_notes(item.id, child.id)
        child.updated_at = child.created_at
        details.status = "series"
        details.deadline = None
        details.done_at = None
        await self.db.flush()
        if status in {"done", "archived"}:
            await drop_open_for_block(self.db, kept.id)
            await self._spawn_next(user, item, details, child, await self._must_details(child.id))

    async def _live_children(self, series_id: UUID) -> list[tuple[ObjectItem, TaskDetails]]:
        rows = await self.db.execute(
            select(ObjectItem, TaskDetails)
            .join(TaskDetails, TaskDetails.object_id == ObjectItem.id)
            .where(
                TaskDetails.parent_id == series_id,
                ObjectItem.deleted_at.is_(None),
                TaskDetails.status.notin_(("done", "archived")),
            )
        )
        return [(row[0], row[1]) for row in rows.all()]

    async def _dissolve_series(self, item: ObjectItem, details: TaskDetails) -> None:
        live = await self._live_children(item.id)
        if not live:
            details.status = "todo"
            details.done_at = None
        else:
            ranked: list[tuple[datetime, datetime, ObjectItem, TaskDetails]] = []
            for child, child_details in live:
                blocks = await self._task_blocks(child.id)
                start = blocks[0].starts_at if blocks else datetime.max.replace(tzinfo=UTC)
                ranked.append((start, child.created_at, child, child_details))
            ranked.sort(key=lambda row: (row[0], row[1]))
            kept, kept_details = ranked[0][2], ranked[0][3]
            for block in await self._task_blocks(kept.id):
                block.object_id = item.id
                await self._retarget_block_reminder(block.id, item.id)
            details.status = kept_details.status
            details.done_at = kept_details.done_at
            await self.db.flush()
            for _start, _created, child, _child_details in ranked:
                await self._erase_child(child)
        details.rrule = None
        item.updated_at = utcnow()

    async def _spawn_next(
        self,
        user: User,
        series_item: ObjectItem,
        series_details: TaskDetails,
        done_item: ObjectItem,
        done_details: TaskDetails,
    ) -> None:
        if not series_details.rrule or await self._open_child_row(series_item.id) is not None:
            return
        blocks = await self._task_blocks(done_item.id)
        template = blocks[0] if blocks else None
        slot = done_details.due_at or (template.starts_at if template is not None else utcnow())
        start = next_slot(
            series_details.rrule, slot, utcnow(), await self._account_zone(user.id)
        )
        if series_details.duration_minutes is not None:
            minutes = series_details.duration_minutes
        elif template is None:
            minutes = 30
        else:
            minutes = max(1, int((template.ends_at - template.starts_at).total_seconds() // 60))
        await self._clone_occurrence(
            user, series_item, series_details, start, start + timedelta(minutes=minutes), template
        )

    async def _clone_occurrence(
        self,
        user: User,
        series_item: ObjectItem,
        series_details: TaskDetails,
        start: datetime,
        end: datetime,
        template: TaskBlock | None,
    ) -> None:
        now = utcnow()
        child = self._object(
            user, "task", series_item.title, series_item.description, series_item.project_id, now
        )
        self.db.add(child)
        await self.db.flush()
        self.db.add(
            TaskDetails(
                object_id=child.id,
                due_at=start,
                deadline=None,
                duration_minutes=series_details.duration_minutes,
                priority=series_details.priority,
                status="todo",
                rrule=None,
                parent_id=series_item.id,
            )
        )
        block = TaskBlock(object_id=child.id, starts_at=start, ends_at=end)
        if template is not None:
            block.buffer_before_minutes = template.buffer_before_minutes
            block.buffer_after_minutes = template.buffer_after_minutes
            block.transport = template.transport
            block.travel_minutes = template.travel_minutes
            block.travel_stale = template.travel_stale
            block.travel_checked_at = template.travel_checked_at
        self.db.add(block)
        await self.db.flush()
        if template is not None:
            points = await self.db.scalars(
                select(TaskBlockRoutePoint)
                .where(TaskBlockRoutePoint.block_id == template.id)
                .order_by(TaskBlockRoutePoint.position)
            )
            for point in points:
                self.db.add(
                    TaskBlockRoutePoint(
                        block_id=block.id, position=point.position, address=point.address
                    )
                )
            reminder = await self.db.scalar(
                select(Reminder).where(Reminder.block_id == template.id, Reminder.kind != "rrule")
            )
            if reminder is not None:
                self.db.add(
                    Reminder(
                        object_id=child.id,
                        block_id=block.id,
                        kind=reminder.kind,
                        offset_minutes=reminder.offset_minutes,
                        offset_unit=reminder.offset_unit,
                        uses_default=reminder.uses_default,
                        channel=reminder.channel,
                    )
                )
        await self._copy_labels(series_item.id, child.id)
        await self._copy_links(series_item.id, child.id)
        await self._replace_notes(series_item.id, child.id)
        child.updated_at = child.created_at

    async def _undo_done(self, parent: TaskDetails | None, item: ObjectItem) -> None:
        if parent is None:
            return
        nxt = await self._open_child_row(parent.object_id)
        if nxt is None or nxt[0].id == item.id:
            return
        child, _details = nxt
        if child.updated_at != child.created_at:
            raise NextOccurrenceTouched()
        await self._erase_child(child)

    async def _mirror_open_child(self, item: ObjectItem, details: TaskDetails) -> None:
        live = await self._open_child_row(item.id)
        if live is None:
            return
        child, child_details = live
        stamp = child.updated_at
        child.title = item.title
        child.description = item.description
        child.project_id = item.project_id
        child_details.priority = details.priority
        child_details.duration_minutes = details.duration_minutes
        await self._copy_labels(item.id, child.id)
        await self._copy_links(item.id, child.id)
        await self._replace_notes(item.id, child.id)
        child.updated_at = stamp

    async def _must_details(self, object_id: UUID) -> TaskDetails:
        details = await self.db.get(TaskDetails, object_id)
        if details is None:
            raise NotFound()
        return details

    async def _retarget_block_reminder(self, block_id: UUID, object_id: UUID) -> None:
        rows = await self.db.scalars(select(Reminder).where(Reminder.block_id == block_id))
        for row in rows:
            row.object_id = object_id

    async def _copy_labels(self, source_id: UUID, target_id: UUID) -> None:
        labels = await self._label_map([source_id])
        await self._set_labels(target_id, labels.get(source_id, []))

    async def _copy_links(self, source_id: UUID, target_id: UUID) -> None:
        await self._replace_object_links(target_id, await self._object_urls(source_id))

    async def _replace_notes(self, source_id: UUID, target_id: UUID) -> None:
        await self.db.execute(delete(NoteLink).where(NoteLink.object_id == target_id))
        rows = await self.db.scalars(select(NoteLink).where(NoteLink.object_id == source_id))
        now = utcnow()
        for row in rows:
            self.db.add(NoteLink(note_id=row.note_id, object_id=target_id, created_at=now))

    async def _task_parent(
        self, user: User, parent_id: UUID | None, task_id: UUID
    ) -> UUID | None:
        if parent_id is None:
            return None
        if parent_id == task_id:
            raise InvalidTaskParent()
        _item, parent = await self._task(user, parent_id)
        if parent.parent_id is not None:
            raise InvalidTaskParent()
        if parent.status == "series":
            raise SeriesShape("У серии появление создаётся само")
        children = await self.db.scalar(
            select(func.count()).select_from(TaskDetails).where(TaskDetails.parent_id == task_id)
        )
        if children:
            raise InvalidTaskParent()
        return parent_id

    async def _release_children(self, task_id: UUID) -> None:
        await self.db.execute(
            update(TaskDetails).where(TaskDetails.parent_id == task_id).values(parent_id=None)
        )

    async def _drop_fragments(self, user: User, task_id: UUID) -> None:
        rows = await self.db.execute(
            select(NoteDetails, ObjectItem)
            .join(ObjectItem, ObjectItem.id == NoteDetails.object_id)
            .where(
                ObjectItem.user_id == user.id,
                ObjectItem.deleted_at.is_(None),
                NoteDetails.body.contains(str(task_id)),
            )
        )
        now = utcnow()
        for details, item in rows.all():
            cleared = strip_task(details.body, task_id)
            if cleared == details.body:
                continue
            details.body = cleared
            item.updated_at = now
        await self.db.execute(delete(NoteFragment).where(NoteFragment.task_id == task_id))

    async def _sync_fragments(self, user: User, note_id: UUID, body: str) -> None:
        previous = set(
            await self.db.scalars(
                select(NoteFragment.task_id).where(NoteFragment.note_id == note_id)
            )
        )
        wanted: dict[UUID, str] = {}
        for task_id, block_id, _alias in links_of(body):
            wanted[task_id] = block_id
        live: set[UUID] = set()
        if wanted:
            live = set(
                await self.db.scalars(
                    select(ObjectItem.id).where(
                        ObjectItem.user_id == user.id,
                        ObjectItem.type == "task",
                        ObjectItem.deleted_at.is_(None),
                        ObjectItem.id.in_(list(wanted)),
                    )
                )
            )
        await self.db.execute(delete(NoteFragment).where(NoteFragment.note_id == note_id))
        if live:
            await self.db.execute(delete(NoteFragment).where(NoteFragment.task_id.in_(live)))
        now = utcnow()
        for task_id, block_id in wanted.items():
            if task_id not in live:
                continue
            self.db.add(
                NoteFragment(
                    note_id=note_id, block_id=block_id, task_id=task_id, created_at=now
                )
            )
        touch = live | previous
        if touch:
            await self.db.execute(
                update(ObjectItem).where(ObjectItem.id.in_(touch)).values(updated_at=now)
            )

    async def _fill_fragments(self, views: list[TaskView]) -> None:
        ids = [row.id for row in views]
        if not ids:
            return
        rows = await self.db.execute(
            select(NoteFragment, ObjectItem.title)
            .join(ObjectItem, ObjectItem.id == NoteFragment.note_id)
            .where(NoteFragment.task_id.in_(ids), ObjectItem.deleted_at.is_(None))
        )
        found = {fragment.task_id: (fragment, title) for fragment, title in rows.all()}
        for view in views:
            pair = found.get(view.id)
            if pair is None:
                continue
            fragment, title = pair
            view.fragment = FragmentView(
                note_id=fragment.note_id,
                note_title=title,
                block_id=fragment.block_id,
                wikilink=wikilink(title, fragment.block_id),
            )

    async def _note_parent(
        self, user: User, parent_id: UUID | None, note_id: UUID | None
    ) -> UUID | None:
        if parent_id is None:
            return None
        if note_id is not None and parent_id == note_id:
            raise InvalidNoteParent()
        await self._note(user, parent_id)
        if note_id is None:
            return parent_id
        current: UUID | None = parent_id
        seen: set[UUID] = set()
        while current is not None:
            if current == note_id:
                raise InvalidNoteParent()
            if current in seen:
                break
            seen.add(current)
            row = await self.db.get(NoteDetails, current)
            current = row.parent_id if row is not None else None
        return parent_id

    def _note_from(
        self,
        item: ObjectItem,
        body: str,
        parent_id: UUID | None,
        icon: str | None,
        project_title: str | None,
        label_ids: list[UUID],
        stored: list[str],
        domain: str | None,
    ) -> NoteView:
        siyuan = matched_siyuan(stored, domain)
        return NoteView(
            id=item.id,
            title=item.title,
            parent_id=parent_id,
            icon=icon,
            body=body,
            siyuan_url=siyuan,
            project_id=item.project_id,
            project_title=project_title,
            label_ids=label_ids,
            links=_visible_links(stored, siyuan, None),
            created_at=item.created_at,
            updated_at=item.updated_at,
        )


def _calendar_shift(previous: datetime | None, nxt: datetime | None) -> timedelta | None:
    if previous is None or nxt is None:
        return None
    days = (_utc(nxt).date() - _utc(previous).date()).days
    if days == 0:
        return None
    return timedelta(days=days)


def _utc(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=UTC)
    return value.astimezone(UTC)


def _stamp(value: datetime) -> datetime:
    return _utc(value).replace(microsecond=0)


def _series_floor(details: EventDetails, time_zone: str) -> date:
    if details.first_on is not None:
        return details.first_on
    return account_date(details.starts_at, time_zone)


def _on_or_after(instant: datetime, first_on: date, time_zone: str) -> bool:
    return account_date(instant, time_zone) >= first_on


def _monthly_day_changed(previous: str | None, nxt: str) -> bool:
    old = _month_day(previous)
    new = _month_day(nxt)
    return old is not None and new is not None and old != new


def _month_day(rule: str | None) -> str | None:
    if not rule:
        return None
    parts = dict(piece.split("=", 1) for piece in rule.split(";"))
    if parts.get("FREQ") != "MONTHLY":
        return None
    return parts.get("BYMONTHDAY")


def _rule(value: str | None) -> str | None:
    if value is None or not value.strip():
        return None
    return canonicalize(value)


def _blank(value: str | None) -> str | None:
    if value is None:
        return None
    stripped = value.strip()
    return stripped or None


def _task_span_end(
    starts: datetime, details: TaskDetails, move: TaskOccurrenceMove | None
) -> datetime:
    if move is not None and move.ends_at is not None:
        return move.ends_at.astimezone(UTC).replace(microsecond=0)
    return starts + timedelta(minutes=details.duration_minutes or 30)


def _series_length(details: EventDetails) -> timedelta:
    start = details.starts_at.astimezone(UTC).replace(microsecond=0)
    end = details.ends_at.astimezone(UTC).replace(microsecond=0)
    return end - start


def _occurrence_end(
    starts: datetime, series: timedelta, move: EventOccurrenceMove | None
) -> datetime:
    if move is not None and move.ends_at is not None:
        return move.ends_at.astimezone(UTC).replace(microsecond=0)
    return starts + series


def _require_interval(starts_at: datetime, ends_at: datetime) -> None:
    if ends_at <= starts_at:
        raise InvalidInterval()


def _visible_links(stored: list[str], siyuan: str | None, explicit: str | None) -> list[str]:
    if stored:
        return stored
    found: list[str] = []
    if explicit:
        found.append(explicit)
    if siyuan and siyuan not in found:
        found.append(siyuan)
    return found


def _explicit_link(item: ObjectItem, urls: list[str]) -> str | None:
    found = {url for url, _kind in meeting_links(item.title, item.description)}
    extras = [url for url in urls if url not in found]
    return extras[0] if extras else None
