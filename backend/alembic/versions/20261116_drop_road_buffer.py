"""drop the road buffer"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "20261116_drop_road_buffer"
down_revision: str | None = "20261116_drop_delay"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_STEP = (
    "road_buffer_minutes is null or "
    "(road_buffer_minutes between 5 and 120 and road_buffer_minutes % 5 = 0)"
)


def upgrade() -> None:
    op.drop_constraint("event_road_buffer_step", "event_details", type_="check")
    op.drop_column("event_details", "road_buffer_minutes")
    op.drop_constraint("task_block_road_buffer_step", "task_blocks", type_="check")
    op.drop_column("task_blocks", "road_buffer_minutes")


def downgrade() -> None:
    op.add_column(
        "event_details",
        sa.Column("road_buffer_minutes", sa.SmallInteger(), nullable=True),
    )
    op.create_check_constraint("event_road_buffer_step", "event_details", _STEP)
    op.add_column("task_blocks", sa.Column("road_buffer_minutes", sa.SmallInteger(), nullable=True))
    op.create_check_constraint("task_block_road_buffer_step", "task_blocks", _STEP)
