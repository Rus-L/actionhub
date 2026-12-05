"""drop the road delay"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "20261116_drop_delay"
down_revision: str | None = "20261116_route"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_DELAY = "delay_minutes is null or (delay_minutes between 5 and 120 and delay_minutes % 5 = 0)"


def upgrade() -> None:
    op.drop_constraint("event_delay_step", "event_details", type_="check")
    op.drop_column("event_details", "delay_minutes")
    op.drop_constraint("task_block_delay_step", "task_blocks", type_="check")
    op.drop_column("task_blocks", "delay_minutes")


def downgrade() -> None:
    op.add_column("event_details", sa.Column("delay_minutes", sa.SmallInteger(), nullable=True))
    op.create_check_constraint("event_delay_step", "event_details", _DELAY)
    op.add_column("task_blocks", sa.Column("delay_minutes", sa.SmallInteger(), nullable=True))
    op.create_check_constraint("task_block_delay_step", "task_blocks", _DELAY)
