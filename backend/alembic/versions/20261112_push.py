"""web push subscriptions and per-dispatch push outcome"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "20261112_push"
down_revision: str | None = "20261112_notices"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.drop_constraint("reminder_channel_known", "reminders", type_="check")
    op.execute("UPDATE reminders SET channel = 'both' WHERE channel = 'in_app'")
    op.create_check_constraint(
        "reminder_channel_known",
        "reminders",
        "channel in ('phone', 'computer', 'both')",
    )
    op.add_column("reminder_dispatches", sa.Column("push_status", sa.String(length=16), nullable=True))
    op.add_column(
        "reminder_dispatches",
        sa.Column("push_attempts", sa.Integer(), nullable=False, server_default="0"),
    )
    op.add_column(
        "reminder_dispatches", sa.Column("push_next_at", sa.DateTime(timezone=True), nullable=True)
    )
    op.add_column("reminder_dispatches", sa.Column("push_error", sa.Text(), nullable=True))
    op.create_check_constraint(
        "dispatch_push_status_known",
        "reminder_dispatches",
        "push_status is null or push_status in ('pending', 'sent', 'failed', 'skipped')",
    )
    op.create_table(
        "push_subscriptions",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("endpoint", sa.Text(), nullable=False),
        sa.Column("p256dh", sa.Text(), nullable=False),
        sa.Column("auth", sa.Text(), nullable=False),
        sa.Column("user_agent", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("last_seen_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("endpoint"),
    )
    op.create_index("push_subscriptions_user", "push_subscriptions", ["user_id"])


def downgrade() -> None:
    op.drop_index("push_subscriptions_user", table_name="push_subscriptions")
    op.drop_table("push_subscriptions")
    op.drop_constraint("dispatch_push_status_known", "reminder_dispatches", type_="check")
    op.drop_column("reminder_dispatches", "push_error")
    op.drop_column("reminder_dispatches", "push_next_at")
    op.drop_column("reminder_dispatches", "push_attempts")
    op.drop_column("reminder_dispatches", "push_status")
    op.drop_constraint("reminder_channel_known", "reminders", type_="check")
    op.execute("UPDATE reminders SET channel = 'in_app'")
    op.create_check_constraint("reminder_channel_known", "reminders", "channel = 'in_app'")
