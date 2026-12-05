"""reminders, dispatches, and focus sessions"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "20261112_notices"
down_revision: str | None = "20261112_event_repeat"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute(
        "UPDATE user_settings SET default_reminder_minutes = 15 "
        "WHERE default_reminder_minutes IS NULL"
    )
    op.alter_column(
        "user_settings",
        "default_reminder_minutes",
        existing_type=sa.SmallInteger(),
        nullable=False,
        server_default="15",
    )
    op.create_check_constraint(
        "reminder_minutes_range",
        "user_settings",
        "default_reminder_minutes between 1 and 1440",
    )
    op.create_table(
        "reminders",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("object_id", sa.Uuid(), nullable=False),
        sa.Column("block_id", sa.Uuid(), nullable=True),
        sa.Column("kind", sa.String(length=16), nullable=False),
        sa.Column("offset_minutes", sa.Integer(), nullable=True),
        sa.Column("uses_default", sa.Boolean(), nullable=False),
        sa.Column("rrule", sa.Text(), nullable=True),
        sa.Column("channel", sa.String(length=16), nullable=False),
        sa.CheckConstraint("kind in ('offset', 'rrule', 'off')", name="reminder_kind_known"),
        sa.CheckConstraint("channel = 'in_app'", name="reminder_channel_known"),
        sa.ForeignKeyConstraint(["block_id"], ["task_blocks.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["object_id"], ["objects.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "reminder_object_offset",
        "reminders",
        ["object_id"],
        unique=True,
        postgresql_where=sa.text("block_id IS NULL AND kind <> 'rrule'"),
    )
    op.create_index(
        "reminder_block_offset",
        "reminders",
        ["block_id"],
        unique=True,
        postgresql_where=sa.text("block_id IS NOT NULL"),
    )
    op.create_index(
        "reminder_object_rrule",
        "reminders",
        ["object_id"],
        unique=True,
        postgresql_where=sa.text("kind = 'rrule'"),
    )
    op.create_table(
        "reminder_dispatches",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("reminder_id", sa.Uuid(), nullable=False),
        sa.Column("scheduled_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("status", sa.String(length=16), nullable=False),
        sa.Column("attempts", sa.Integer(), nullable=False),
        sa.Column("last_error", sa.Text(), nullable=True),
        sa.Column("seen_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("held_by_focus", sa.Boolean(), nullable=False),
        sa.CheckConstraint(
            "status in ('pending', 'sent', 'suppressed', 'held', 'failed')",
            name="dispatch_status_known",
        ),
        sa.ForeignKeyConstraint(["reminder_id"], ["reminders.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("reminder_id", "scheduled_at", name="dispatch_once"),
    )
    op.create_index("reminder_dispatches_due", "reminder_dispatches", ["status", "scheduled_at"])
    op.create_table(
        "focus_sessions",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("starts_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("ends_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("stopped_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )


def downgrade() -> None:
    op.drop_table("focus_sessions")
    op.drop_index("reminder_dispatches_due", table_name="reminder_dispatches")
    op.drop_table("reminder_dispatches")
    op.drop_index("reminder_object_rrule", table_name="reminders")
    op.drop_index("reminder_block_offset", table_name="reminders")
    op.drop_index("reminder_object_offset", table_name="reminders")
    op.drop_table("reminders")
    op.drop_constraint("reminder_minutes_range", "user_settings", type_="check")
    op.alter_column(
        "user_settings",
        "default_reminder_minutes",
        existing_type=sa.SmallInteger(),
        nullable=True,
        server_default=None,
    )
