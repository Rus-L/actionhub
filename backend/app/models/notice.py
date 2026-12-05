import uuid
from datetime import datetime

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    Uuid,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.models.user import Base


class Reminder(Base):
    __tablename__ = "reminders"
    __table_args__ = (
        CheckConstraint("kind in ('offset', 'rrule', 'off')", name="reminder_kind_known"),
        CheckConstraint(
            "channel in ('phone', 'computer', 'both')", name="reminder_channel_known"
        ),
        CheckConstraint("offset_unit in ('minute', 'hour')", name="reminder_offset_unit_known"),
        Index(
            "reminder_object_offset",
            "object_id",
            postgresql_where=text("block_id IS NULL AND kind <> 'rrule'"),
        ),
        Index(
            "reminder_block_offset",
            "block_id",
            postgresql_where=text("block_id IS NOT NULL"),
        ),
        Index(
            "reminder_object_rrule",
            "object_id",
            unique=True,
            postgresql_where=text("kind = 'rrule'"),
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    object_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("objects.id", ondelete="CASCADE"), nullable=False
    )
    block_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("task_blocks.id", ondelete="CASCADE"), nullable=True
    )
    kind: Mapped[str] = mapped_column(String(16), nullable=False)
    offset_minutes: Mapped[int | None] = mapped_column(Integer, nullable=True)
    offset_unit: Mapped[str] = mapped_column(String(16), nullable=False, default="minute")
    uses_default: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    rrule: Mapped[str | None] = mapped_column(Text, nullable=True)
    channel: Mapped[str] = mapped_column(String(16), nullable=False, default="both")


class ReminderDispatch(Base):
    __tablename__ = "reminder_dispatches"
    __table_args__ = (
        UniqueConstraint("reminder_id", "scheduled_at", name="dispatch_once"),
        CheckConstraint(
            "status in ('pending', 'sent', 'failed')",
            name="dispatch_status_known",
        ),
        CheckConstraint(
            "push_status is null or push_status in ('pending', 'sent', 'failed', 'skipped')",
            name="dispatch_push_status_known",
        ),
        Index("reminder_dispatches_due", "status", "scheduled_at"),
        Index("reminder_dispatches_grid", "reminder_id", "grid_starts_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    reminder_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("reminders.id", ondelete="CASCADE"), nullable=False
    )
    scheduled_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    grid_starts_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="pending")
    attempts: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    last_error: Mapped[str | None] = mapped_column(Text, nullable=True)
    seen_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    push_status: Mapped[str | None] = mapped_column(String(16), nullable=True)
    push_attempts: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    push_next_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    push_error: Mapped[str | None] = mapped_column(Text, nullable=True)


class DepartureNotice(Base):
    __tablename__ = "departure_notices"
    __table_args__ = (
        CheckConstraint("(event_id is null) <> (block_id is null)", name="departure_one_owner"),
        UniqueConstraint("event_id", "depart_at", name="departure_event_once"),
        UniqueConstraint("block_id", "depart_at", name="departure_block_once"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    event_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("objects.id", ondelete="CASCADE"), nullable=True
    )
    block_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("task_blocks.id", ondelete="CASCADE"), nullable=True
    )
    depart_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    title: Mapped[str] = mapped_column(Text, nullable=False)
    seen_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
