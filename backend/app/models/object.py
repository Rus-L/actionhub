import uuid
from datetime import date, datetime

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    SmallInteger,
    String,
    Text,
    UniqueConstraint,
    Uuid,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.models.user import Base


class Project(Base):
    __tablename__ = "projects"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    area: Mapped[str | None] = mapped_column(String(100), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)


class Label(Base):
    __tablename__ = "labels"
    __table_args__ = (UniqueConstraint("user_id", "name", name="label_name_unique"),)

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    name: Mapped[str] = mapped_column(String(80), nullable=False)
    color: Mapped[str | None] = mapped_column(String(16), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)


class ObjectItem(Base):
    __tablename__ = "objects"
    __table_args__ = (
        CheckConstraint("type in ('task', 'note', 'event')", name="object_type_known"),
        CheckConstraint(
            "source in ('local', 'email', 'google', 'exchange')", name="object_source_known"
        ),
        Index("objects_user_type_updated", "user_id", "type", "updated_at"),
        Index("objects_user_project", "user_id", "project_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    type: Mapped[str] = mapped_column(String(16), nullable=False)
    title: Mapped[str] = mapped_column(String(500), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    project_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("projects.id", ondelete="SET NULL"), nullable=True
    )
    source: Mapped[str] = mapped_column(String(32), nullable=False, default="local")
    source_message_id: Mapped[str | None] = mapped_column(String(255), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class TaskDetails(Base):
    __tablename__ = "task_details"
    __table_args__ = (
        CheckConstraint("priority between 1 and 4", name="task_priority_known"),
        CheckConstraint(
            "status in ('todo', 'queued', 'in_progress', 'waiting', 'done', 'archived')",
            name="task_status_known",
        ),
        CheckConstraint("parent_id is null or parent_id <> object_id", name="task_parent_not_self"),
    )

    object_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("objects.id", ondelete="CASCADE"), primary_key=True
    )
    due_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    deadline: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    duration_minutes: Mapped[int | None] = mapped_column(SmallInteger, nullable=True)
    priority: Mapped[int] = mapped_column(
        SmallInteger, nullable=False, default=3, server_default="3"
    )
    rrule: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="todo")
    done_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    board_order: Mapped[int | None] = mapped_column(Integer, nullable=True)
    parent_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("objects.id", ondelete="SET NULL"), nullable=True
    )


class TaskBlock(Base):
    __tablename__ = "task_blocks"
    __table_args__ = (
        CheckConstraint("ends_at > starts_at", name="task_block_interval"),
        CheckConstraint(
            "buffer_before_minutes is null or "
            "(buffer_before_minutes between 5 and 240 and buffer_before_minutes % 5 = 0)",
            name="task_block_buffer_before_step",
        ),
        CheckConstraint(
            "buffer_after_minutes is null or "
            "(buffer_after_minutes between 5 and 240 and buffer_after_minutes % 5 = 0)",
            name="task_block_buffer_after_step",
        ),
        CheckConstraint(
            "transport is null or transport in ('car', 'public_transport')",
            name="task_block_transport_known",
        ),
        Index("task_blocks_object", "object_id"),
        Index("task_blocks_span", "starts_at", "ends_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    object_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("objects.id", ondelete="CASCADE"), nullable=False
    )
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    ends_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    buffer_before_minutes: Mapped[int | None] = mapped_column(SmallInteger, nullable=True)
    buffer_after_minutes: Mapped[int | None] = mapped_column(SmallInteger, nullable=True)
    transport: Mapped[str | None] = mapped_column(String(32), nullable=True)
    travel_minutes: Mapped[int | None] = mapped_column(SmallInteger, nullable=True)
    travel_stale: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    travel_checked_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )


class NoteDetails(Base):
    __tablename__ = "note_details"
    __table_args__ = (
        CheckConstraint("parent_id is null or parent_id <> object_id", name="note_parent_not_self"),
    )

    object_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("objects.id", ondelete="CASCADE"), primary_key=True
    )
    body: Mapped[str] = mapped_column(Text, nullable=False, default="")
    icon: Mapped[str | None] = mapped_column(String(64), nullable=True)
    parent_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("objects.id", ondelete="SET NULL"), nullable=True
    )


class EventDetails(Base):
    __tablename__ = "event_details"
    __table_args__ = (
        CheckConstraint(
            "transport is null or transport in ('car', 'public_transport')",
            name="event_transport_known",
        ),
        CheckConstraint(
            "buffer_before_minutes is null or "
            "(buffer_before_minutes between 5 and 240 and buffer_before_minutes % 5 = 0)",
            name="event_buffer_before_step",
        ),
        CheckConstraint(
            "buffer_after_minutes is null or "
            "(buffer_after_minutes between 5 and 240 and buffer_after_minutes % 5 = 0)",
            name="event_buffer_after_step",
        ),
        CheckConstraint(
            "response is null or response in ('none', 'tentative')",
            name="event_response_known",
        ),
    )

    object_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("objects.id", ondelete="CASCADE"), primary_key=True
    )
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    ends_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    location: Mapped[str | None] = mapped_column(Text, nullable=True)
    attendees: Mapped[str | None] = mapped_column(Text, nullable=True)
    organizer: Mapped[str | None] = mapped_column(Text, nullable=True)
    response: Mapped[str | None] = mapped_column(String(16), nullable=True)
    provider: Mapped[str | None] = mapped_column(String(32), nullable=True)
    external_id: Mapped[str | None] = mapped_column(Text, nullable=True)
    transport: Mapped[str | None] = mapped_column(String(32), nullable=True)
    rrule: Mapped[str | None] = mapped_column(Text, nullable=True)
    first_on: Mapped[date | None] = mapped_column(Date, nullable=True)
    buffer_before_minutes: Mapped[int | None] = mapped_column(SmallInteger, nullable=True)
    buffer_after_minutes: Mapped[int | None] = mapped_column(SmallInteger, nullable=True)
    travel_minutes: Mapped[int | None] = mapped_column(SmallInteger, nullable=True)
    travel_stale: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    travel_checked_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )


class EventRoutePoint(Base):
    __tablename__ = "event_route_points"
    __table_args__ = (UniqueConstraint("event_id", "position", name="event_route_point_order"),)

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    event_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("objects.id", ondelete="CASCADE"), nullable=False
    )
    position: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    address: Mapped[str] = mapped_column(Text, nullable=False)


class TaskBlockRoutePoint(Base):
    __tablename__ = "task_block_route_points"
    __table_args__ = (
        UniqueConstraint("block_id", "position", name="task_block_route_point_order"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    block_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("task_blocks.id", ondelete="CASCADE"), nullable=False
    )
    position: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    address: Mapped[str] = mapped_column(Text, nullable=False)


class NoteFragment(Base):
    __tablename__ = "note_fragments"
    __table_args__ = (UniqueConstraint("task_id", name="note_fragment_one_task"),)

    note_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("objects.id", ondelete="CASCADE"), primary_key=True
    )
    block_id: Mapped[str] = mapped_column(String(6), primary_key=True)
    task_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("objects.id", ondelete="CASCADE"), nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)


class NoteLink(Base):
    __tablename__ = "note_links"
    __table_args__ = (
        CheckConstraint("note_id <> object_id", name="note_link_distinct"),
        Index("note_links_object", "object_id"),
    )

    note_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("objects.id", ondelete="CASCADE"), primary_key=True
    )
    object_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("objects.id", ondelete="CASCADE"), primary_key=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)


class ObjectLink(Base):
    __tablename__ = "object_links"
    __table_args__ = (UniqueConstraint("object_id", "url", name="object_link_unique"),)

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    object_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("objects.id", ondelete="CASCADE"), nullable=False
    )
    url: Mapped[str] = mapped_column(Text, nullable=False)
    position: Mapped[int] = mapped_column(SmallInteger, nullable=False, default=0)


class EventLink(Base):
    __tablename__ = "event_links"
    __table_args__ = (UniqueConstraint("event_id", "url", name="event_link_unique"),)

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    event_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("objects.id", ondelete="CASCADE"), nullable=False
    )
    url: Mapped[str] = mapped_column(Text, nullable=False)


class TaskOccurrenceMove(Base):
    __tablename__ = "task_occurrence_moves"
    __table_args__ = (
        UniqueConstraint("task_id", "original_starts_at", name="occurrence_move_unique"),
        CheckConstraint(
            "ends_at IS NULL OR ends_at > starts_at",
            name="task_occurrence_move_end",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    task_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("objects.id", ondelete="CASCADE"), nullable=False
    )
    original_starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    ends_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class EventOccurrenceMove(Base):
    __tablename__ = "event_occurrence_moves"
    __table_args__ = (
        UniqueConstraint("event_id", "original_starts_at", name="event_occurrence_move_unique"),
        CheckConstraint(
            "ends_at IS NULL OR ends_at > starts_at",
            name="event_occurrence_move_end",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    event_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("objects.id", ondelete="CASCADE"), nullable=False
    )
    original_starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    ends_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class EventOccurrenceExclusion(Base):
    __tablename__ = "event_occurrence_exclusions"
    __table_args__ = (
        UniqueConstraint(
            "event_id", "original_starts_at", name="event_occurrence_exclusion_unique"
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    event_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("objects.id", ondelete="CASCADE"), nullable=False
    )
    original_starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)


class EventOccurrenceBuffer(Base):
    __tablename__ = "event_occurrence_buffers"
    __table_args__ = (
        UniqueConstraint("event_id", "original_starts_at", name="event_occurrence_buffer_unique"),
        CheckConstraint(
            "buffer_before_minutes is null or "
            "(buffer_before_minutes between 5 and 240 and buffer_before_minutes % 5 = 0)",
            name="occurrence_buffer_before_step",
        ),
        CheckConstraint(
            "buffer_after_minutes is null or "
            "(buffer_after_minutes between 5 and 240 and buffer_after_minutes % 5 = 0)",
            name="occurrence_buffer_after_step",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    event_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("objects.id", ondelete="CASCADE"), nullable=False
    )
    original_starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    buffer_before_minutes: Mapped[int | None] = mapped_column(SmallInteger, nullable=True)
    buffer_after_minutes: Mapped[int | None] = mapped_column(SmallInteger, nullable=True)


class ObjectLabel(Base):
    __tablename__ = "object_labels"

    object_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("objects.id", ondelete="CASCADE"), primary_key=True
    )
    label_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("labels.id", ondelete="CASCADE"), primary_key=True
    )
