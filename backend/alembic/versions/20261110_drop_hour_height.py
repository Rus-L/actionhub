"""drop hour_height_dp"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "20261110_hour"
down_revision: str | None = "20261110_work_end"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.drop_constraint("hour_height_range", "user_settings", type_="check")
    op.drop_column("user_settings", "hour_height_dp")


def downgrade() -> None:
    op.add_column(
        "user_settings",
        sa.Column("hour_height_dp", sa.SmallInteger(), nullable=False, server_default="48"),
    )
    op.create_check_constraint("hour_height_range", "user_settings", "hour_height_dp between 32 and 96")
    op.alter_column("user_settings", "hour_height_dp", server_default=None)
