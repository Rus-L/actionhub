"""drop quiet hours"""

import sqlalchemy as sa

from alembic import op

revision: str = "20261124_drop_quiet_hours"
down_revision: str | None = "20261123_drop_focus"
branch_labels: str | None = None
depends_on: str | None = None


def upgrade() -> None:
    op.execute("UPDATE reminder_dispatches SET status = 'sent' WHERE status = 'suppressed'")
    op.drop_constraint("dispatch_status_known", "reminder_dispatches", type_="check")
    op.create_check_constraint(
        "dispatch_status_known",
        "reminder_dispatches",
        "status in ('pending', 'sent', 'failed')",
    )
    op.drop_column("user_settings", "quiet_hours_start")
    op.drop_column("user_settings", "quiet_hours_end")


def downgrade() -> None:
    op.add_column("user_settings", sa.Column("quiet_hours_start", sa.Time(), nullable=True))
    op.add_column("user_settings", sa.Column("quiet_hours_end", sa.Time(), nullable=True))
    op.drop_constraint("dispatch_status_known", "reminder_dispatches", type_="check")
    op.create_check_constraint(
        "dispatch_status_known",
        "reminder_dispatches",
        "status in ('pending', 'sent', 'suppressed', 'failed')",
    )
