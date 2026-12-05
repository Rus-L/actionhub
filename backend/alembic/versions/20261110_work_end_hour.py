"""work_end_hour"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "20261110_work_end"
down_revision: str | None = "20261110_users"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "user_settings",
        sa.Column("work_end_hour", sa.SmallInteger(), nullable=False, server_default="18"),
    )
    op.create_check_constraint("work_end_hour_range", "user_settings", "work_end_hour between 0 and 23")
    op.create_check_constraint("work_hours_order", "user_settings", "work_end_hour > day_start_hour")
    op.alter_column("user_settings", "work_end_hour", server_default=None)


def downgrade() -> None:
    op.drop_constraint("work_hours_order", "user_settings", type_="check")
    op.drop_constraint("work_end_hour_range", "user_settings", type_="check")
    op.drop_column("user_settings", "work_end_hour")
