"""drop focus sessions"""

import sqlalchemy as sa

from alembic import op

revision: str = "20261123_drop_focus"
down_revision: str | None = "20261123_goal_deadline"
branch_labels: str | None = None
depends_on: str | None = None


def upgrade() -> None:
    op.execute("UPDATE reminder_dispatches SET status = 'pending' WHERE status = 'held'")
    op.drop_constraint("dispatch_status_known", "reminder_dispatches", type_="check")
    op.create_check_constraint(
        "dispatch_status_known",
        "reminder_dispatches",
        "status in ('pending', 'sent', 'suppressed', 'failed')",
    )
    op.drop_column("reminder_dispatches", "held_by_focus")
    op.drop_table("focus_sessions")


def downgrade() -> None:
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
    op.add_column(
        "reminder_dispatches",
        sa.Column("held_by_focus", sa.Boolean(), nullable=False, server_default=sa.false()),
    )
    op.alter_column("reminder_dispatches", "held_by_focus", server_default=None)
    op.drop_constraint("dispatch_status_known", "reminder_dispatches", type_="check")
    op.create_check_constraint(
        "dispatch_status_known",
        "reminder_dispatches",
        "status in ('pending', 'sent', 'suppressed', 'held', 'failed')",
    )
