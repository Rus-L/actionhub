import uuid
from datetime import UTC, datetime

import sqlalchemy as sa
from sqlalchemy import CheckConstraint, DateTime, ForeignKey, SmallInteger, String, Uuid
from sqlalchemy.dialects.postgresql import ARRAY
from sqlalchemy.orm import Mapped, mapped_column

from app.models.user import Base


class UserSettings(Base):
    __tablename__ = "user_settings"
    __table_args__ = (
        CheckConstraint("theme in ('light', 'dark')", name="theme_known"),
        CheckConstraint("font_size in ('small', 'medium', 'large')", name="font_size_known"),
        CheckConstraint("week_start between 1 and 7", name="week_start_range"),
        CheckConstraint("day_start_hour between 0 and 23", name="day_start_hour_range"),
        CheckConstraint("work_end_hour between 0 and 23", name="work_end_hour_range"),
        CheckConstraint("work_end_hour > day_start_hour", name="work_hours_order"),
        CheckConstraint(
            "buffer_before_minutes is null or buffer_before_minutes in (5, 10, 15)",
            name="buffer_before_known",
        ),
        CheckConstraint(
            "reminder_channel in ('phone', 'computer', 'both')",
            name="reminder_channel_account",
        ),
        CheckConstraint(
            "hidden_task_statuses <@ ARRAY["
            "'todo','queued','in_progress','waiting','done','archived']::varchar[]",
            name="hidden_task_statuses_known",
        ),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id"), primary_key=True)
    timezone: Mapped[str] = mapped_column(String(64), nullable=False)
    default_reminder_minutes: Mapped[int] = mapped_column(SmallInteger, nullable=False, default=15)
    reminder_channel: Mapped[str] = mapped_column(String(16), nullable=False, default="both")
    theme: Mapped[str] = mapped_column(String(16), nullable=False, default="light")
    font_size: Mapped[str] = mapped_column(String(16), nullable=False, default="medium")
    week_start: Mapped[int] = mapped_column(SmallInteger, nullable=False, default=1)
    day_start_hour: Mapped[int] = mapped_column(SmallInteger, nullable=False, default=8)
    work_end_hour: Mapped[int] = mapped_column(SmallInteger, nullable=False, default=18)
    buffer_before_minutes: Mapped[int | None] = mapped_column(SmallInteger, nullable=True)
    siyuan_domain: Mapped[str | None] = mapped_column(String(253), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=lambda: datetime.now(UTC)
    )
    hidden_task_statuses: Mapped[list[str]] = mapped_column(
        ARRAY(String(16)), nullable=False, default=list, server_default=sa.text("'{}'")
    )
