"""users, sessions, user_settings"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "20261110_users"
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "users",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("email", sa.String(length=320), nullable=False),
        sa.Column("password_hash", sa.String(length=255), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("email"),
    )
    op.create_table(
        "sessions",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("refresh_token_hash", sa.String(length=64), nullable=False),
        sa.Column("access_exp", sa.DateTime(timezone=True), nullable=False),
        sa.Column("refresh_exp", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("user_agent", sa.String(length=512), nullable=True),
        sa.Column("ip", sa.String(length=64), nullable=True),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_sessions_user_id", "sessions", ["user_id"])
    op.create_table(
        "user_settings",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("timezone", sa.String(length=64), nullable=False),
        sa.Column("quiet_hours_start", sa.Time(), nullable=True),
        sa.Column("quiet_hours_end", sa.Time(), nullable=True),
        sa.Column("default_reminder_minutes", sa.SmallInteger(), nullable=True),
        sa.Column("theme", sa.String(length=16), nullable=False),
        sa.Column("font_size", sa.String(length=16), nullable=False),
        sa.Column("week_start", sa.SmallInteger(), nullable=False),
        sa.Column("day_start_hour", sa.SmallInteger(), nullable=False),
        sa.Column("hour_height_dp", sa.SmallInteger(), nullable=False),
        sa.Column("buffer_before_minutes", sa.SmallInteger(), nullable=True),
        sa.CheckConstraint("theme in ('light', 'dark')", name="theme_known"),
        sa.CheckConstraint("font_size in ('small', 'medium', 'large')", name="font_size_known"),
        sa.CheckConstraint("week_start between 1 and 7", name="week_start_range"),
        sa.CheckConstraint("day_start_hour between 0 and 23", name="day_start_hour_range"),
        sa.CheckConstraint("hour_height_dp between 32 and 96", name="hour_height_range"),
        sa.CheckConstraint(
            "buffer_before_minutes is null or buffer_before_minutes in (5, 10, 15)",
            name="buffer_before_known",
        ),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"]),
        sa.PrimaryKeyConstraint("user_id"),
    )


def downgrade() -> None:
    op.drop_table("user_settings")
    op.drop_index("ix_sessions_user_id", table_name="sessions")
    op.drop_table("sessions")
    op.drop_table("users")
