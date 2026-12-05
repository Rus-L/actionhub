from datetime import date, datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field, field_validator

from app.domain.note_icon import note_icon

TaskStatus = Literal["todo", "queued", "in_progress", "waiting", "done", "archived", "series"]


class ProjectWrite(BaseModel):
    id: UUID | None = None
    title: str = Field(min_length=1, max_length=200)
    area: str | None = Field(default=None, max_length=100)


class ProjectPatch(BaseModel):
    title: str = Field(min_length=1, max_length=200)

    @field_validator("title")
    @classmethod
    def trimmed(cls, value: str) -> str:
        text = value.strip()
        if not text:
            raise ValueError("Название проекта пустое")
        return text


class ProjectResponse(BaseModel):
    id: UUID
    title: str
    area: str | None
    links: int


LABEL_COLORS = frozenset(
    {
        "red",
        "rose",
        "magenta",
        "purple",
        "violet",
        "indigo",
        "blue",
        "sky",
        "cyan",
        "teal",
        "green",
        "lime",
        "yellow",
        "amber",
        "orange",
        "brown",
    }
)


class LabelWrite(BaseModel):
    id: UUID | None = None
    name: str = Field(min_length=1, max_length=80)


class LabelPatch(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    color: str | None = None

    @field_validator("name")
    @classmethod
    def trimmed(cls, value: str) -> str:
        text = value.strip()
        if not text:
            raise ValueError("Название метки пустое")
        return text

    @field_validator("color")
    @classmethod
    def saturated(cls, value: str | None) -> str | None:
        if value is not None and value not in LABEL_COLORS:
            raise ValueError("Цвет метки выбирается из палитры")
        return value


class LabelResponse(BaseModel):
    id: UUID
    name: str
    color: str | None = None
    uses: int


class TaskWrite(BaseModel):
    id: UUID | None = None
    title: str = Field(min_length=1, max_length=500)
    description: str | None = None
    siyuan_url: str | None = None
    links: list[str] | None = None
    project_id: UUID | None = None
    project_name: str | None = None
    label_ids: list[UUID] = Field(default_factory=list)
    label_names: list[str] | None = None
    due_at: datetime | None = None
    deadline: datetime | None = None
    duration_minutes: int | None = Field(default=None, ge=1, le=1440)
    priority: Literal[1, 2, 3, 4] = 3
    status: TaskStatus = "todo"
    rrule: str | None = None
    parent_id: UUID | None = None


class TaskPatch(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=500)
    description: str | None = None
    siyuan_url: str | None = None
    links: list[str] | None = None
    project_id: UUID | None = None
    project_name: str | None = None
    label_ids: list[UUID] | None = None
    label_names: list[str] | None = None
    due_at: datetime | None = None
    deadline: datetime | None = None
    duration_minutes: int | None = Field(default=None, ge=1, le=1440)
    priority: Literal[1, 2, 3, 4] | None = None
    status: TaskStatus | None = None
    rrule: str | None = None
    parent_id: UUID | None = None


class LinkedNote(BaseModel):
    id: UUID
    title: str


class LinkedObject(BaseModel):
    id: UUID
    title: str
    type: Literal["task", "event"]
    starts_at: datetime | None = None


class NoteLinkWrite(BaseModel):
    note_id: UUID
    object_id: UUID


class NoteLinkResult(BaseModel):
    note_id: UUID
    note_title: str
    object_id: UUID
    object_title: str
    object_type: Literal["task", "event"]
    starts_at: datetime | None = None


class NoteLinkChoice(BaseModel):
    id: UUID
    title: str
    type: Literal["note", "task", "event"]
    starts_at: datetime | None = None


class TaskOrderWrite(BaseModel):
    ids: list[UUID] = Field(max_length=5000)


class TaskFragment(BaseModel):
    note_id: UUID
    note_title: str
    block_id: str
    wikilink: str


class TaskResponse(BaseModel):
    id: UUID
    title: str
    description: str | None
    siyuan_url: str | None
    links: list[str] = Field(default_factory=list)
    project_id: UUID | None
    project_title: str | None
    label_ids: list[UUID]
    due_at: datetime | None
    deadline: datetime | None
    duration_minutes: int | None
    priority: int
    status: TaskStatus
    rrule: str | None
    on_calendar: bool
    board_order: int | None
    created_at: datetime
    updated_at: datetime
    notes: list[LinkedNote] = Field(default_factory=list)
    parent_id: UUID | None = None
    fragment: TaskFragment | None = None
    block_start: datetime | None = None


class TaskBlockWrite(BaseModel):
    starts_at: datetime
    ends_at: datetime | None = None
    buffer_before_minutes: int | None = None
    buffer_after_minutes: int | None = None
    route_points: list[str] | None = None
    transport: Literal["car", "public_transport"] | None = None
    travel_minutes: int | None = None

    @field_validator("buffer_before_minutes", "buffer_after_minutes")
    @classmethod
    def buffer_step(cls, value: int | None) -> int | None:
        return _buffer_step(value)

    @field_validator("travel_minutes")
    @classmethod
    def travel_known(cls, value: int | None) -> int | None:
        return _travel_minutes(value)

    @field_validator("route_points")
    @classmethod
    def route_points_known(cls, value: list[str] | None) -> list[str] | None:
        return _route_points(value)


class TaskBlockResponse(BaseModel):
    id: UUID
    task_id: UUID
    title: str
    description: str | None
    status: TaskStatus
    priority: int
    duration_minutes: int | None
    starts_at: datetime
    ends_at: datetime
    buffer_before_minutes: int | None
    buffer_after_minutes: int | None
    route_points: list[str] = Field(default_factory=list)
    transport: Literal["car", "public_transport"] | None = None
    travel_minutes: int | None = None
    travel_stale: bool = False
    deadline: datetime | None = None
    label_ids: list[UUID] = Field(default_factory=list)
    notes: list[LinkedNote] = Field(default_factory=list)


class NoteWrite(BaseModel):
    id: UUID | None = None
    title: str = Field(min_length=1, max_length=500)
    body: str = ""
    parent_id: UUID | None = None
    icon: str | None = None
    siyuan_url: str | None = None
    links: list[str] | None = None
    project_id: UUID | None = None
    project_name: str | None = None
    label_ids: list[UUID] = Field(default_factory=list)
    label_names: list[str] | None = None

    @field_validator("icon")
    @classmethod
    def known_icon(cls, value: str | None) -> str | None:
        return note_icon(value)


class NotePatch(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=500)
    body: str | None = None
    parent_id: UUID | None = None
    icon: str | None = None
    siyuan_url: str | None = None
    links: list[str] | None = None
    project_id: UUID | None = None
    project_name: str | None = None
    label_ids: list[UUID] | None = None
    label_names: list[str] | None = None

    @field_validator("icon")
    @classmethod
    def known_icon(cls, value: str | None) -> str | None:
        return note_icon(value)


class NoteResponse(BaseModel):
    id: UUID
    title: str
    parent_id: UUID | None = None
    icon: str | None = None
    body: str
    siyuan_url: str | None
    links: list[str] = Field(default_factory=list)
    project_id: UUID | None
    project_title: str | None
    label_ids: list[UUID]
    created_at: datetime
    updated_at: datetime
    related: list[LinkedObject] = Field(default_factory=list)


class EventWrite(BaseModel):
    id: UUID | None = None
    title: str = Field(min_length=1, max_length=500)
    description: str | None = None
    siyuan_url: str | None = None
    link: str | None = None
    links: list[str] | None = None
    starts_at: datetime
    ends_at: datetime
    project_id: UUID | None = None
    project_name: str | None = None
    rrule: str | None = None
    label_names: list[str] | None = None
    buffer_before_minutes: int | None = None
    buffer_after_minutes: int | None = None
    route_points: list[str] | None = None
    transport: Literal["car", "public_transport"] | None = None
    travel_minutes: int | None = None

    @field_validator("buffer_before_minutes", "buffer_after_minutes")
    @classmethod
    def buffer_step(cls, value: int | None) -> int | None:
        return _buffer_step(value)

    @field_validator("travel_minutes")
    @classmethod
    def travel_known(cls, value: int | None) -> int | None:
        return _travel_minutes(value)

    @field_validator("route_points")
    @classmethod
    def route_points_known(cls, value: list[str] | None) -> list[str] | None:
        return _route_points(value)


class EventPatch(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=500)
    description: str | None = None
    siyuan_url: str | None = None
    link: str | None = None
    links: list[str] | None = None
    starts_at: datetime | None = None
    ends_at: datetime | None = None
    project_id: UUID | None = None
    project_name: str | None = None
    rrule: str | None = None
    label_names: list[str] | None = None
    buffer_before_minutes: int | None = None
    buffer_after_minutes: int | None = None
    route_points: list[str] | None = None
    transport: Literal["car", "public_transport"] | None = None
    travel_minutes: int | None = None

    @field_validator("buffer_before_minutes", "buffer_after_minutes")
    @classmethod
    def buffer_step(cls, value: int | None) -> int | None:
        return _buffer_step(value)

    @field_validator("travel_minutes")
    @classmethod
    def travel_known(cls, value: int | None) -> int | None:
        return _travel_minutes(value)

    @field_validator("route_points")
    @classmethod
    def route_points_known(cls, value: list[str] | None) -> list[str] | None:
        return _route_points(value)


class JoinLink(BaseModel):
    url: str
    kind: Literal["zoom", "salutejazz"]


class EventResponse(BaseModel):
    id: UUID
    title: str
    description: str | None
    siyuan_url: str | None
    link: str | None
    links: list[str] = Field(default_factory=list)
    source: Literal["local", "email", "google", "exchange"]
    starts_at: datetime
    ends_at: datetime
    join_links: list[JoinLink]
    project_id: UUID | None
    project_title: str | None
    rrule: str | None
    first_on: date | None
    buffer_before_minutes: int | None
    buffer_after_minutes: int | None
    route_points: list[str] = Field(default_factory=list)
    transport: Literal["car", "public_transport"] | None = None
    travel_minutes: int | None = None
    travel_stale: bool = False
    location: str | None = None
    attendees: str | None = None
    organizer: str | None = None
    response: Literal["none", "tentative"] | None = None
    label_ids: list[UUID]
    created_at: datetime
    updated_at: datetime
    notes: list[LinkedNote] = Field(default_factory=list)


class OccurrenceMove(BaseModel):
    original_starts_at: datetime
    starts_at: datetime
    ends_at: datetime | None = None


class OccurrenceBufferWrite(BaseModel):
    original_starts_at: datetime
    buffer_before_minutes: int | None = None
    buffer_after_minutes: int | None = None

    @field_validator("buffer_before_minutes", "buffer_after_minutes")
    @classmethod
    def buffer_step(cls, value: int | None) -> int | None:
        return _buffer_step(value)


class EventOccurrenceResponse(BaseModel):
    event_id: UUID
    title: str
    description: str | None
    siyuan_url: str | None
    link: str | None
    links: list[str] = Field(default_factory=list)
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
    route_points: list[str] = Field(default_factory=list)
    transport: Literal["car", "public_transport"] | None = None
    travel_minutes: int | None = None
    travel_stale: bool = False
    label_ids: list[UUID]
    source: str = "local"
    organizer: str | None = None
    attendees: str | None = None
    location: str | None = None
    response: Literal["none", "tentative"] | None = None
    notes: list[LinkedNote] = Field(default_factory=list)


def _buffer_step(value: int | None) -> int | None:
    return _minute_step(value, "Буфер от 5 до 240 минут с шагом 5")


def _minute_step(value: int | None, message: str) -> int | None:
    if value is None:
        return None
    if value < 5 or value > 240 or value % 5 != 0:
        raise ValueError(message)
    return value


def _travel_minutes(value: int | None) -> int | None:
    return _minute_step(value, "Время от 5 до 240 минут с шагом 5")


def _route_points(value: list[str] | None) -> list[str] | None:
    if value is None:
        return None
    cleaned = [item.strip() for item in value if item.strip()]
    if len(cleaned) > 1:
        raise ValueError("Адрес один")
    if any(len(item) > 300 for item in cleaned):
        raise ValueError("Адрес длиннее 300 символов")
    return cleaned


class OccurrenceResponse(BaseModel):
    task_id: UUID
    title: str
    description: str | None
    status: TaskStatus
    priority: int
    duration_minutes: int | None
    original_starts_at: datetime
    starts_at: datetime
    ends_at: datetime
    deadline: datetime | None = None
    label_ids: list[UUID] = Field(default_factory=list)
    notes: list[LinkedNote] = Field(default_factory=list)
