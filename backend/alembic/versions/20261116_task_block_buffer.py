"""buffer before and after a task block"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "20261116_task_block_buffer"
down_revision: str | None = "20261116_task_stretch"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "task_blocks",
        sa.Column("buffer_before_minutes", sa.SmallInteger(), nullable=True),
    )
    op.add_column(
        "task_blocks",
        sa.Column("buffer_after_minutes", sa.SmallInteger(), nullable=True),
    )
    op.create_check_constraint(
        "task_block_buffer_before_step",
        "task_blocks",
        "buffer_before_minutes is null or "
        "(buffer_before_minutes between 5 and 120 and buffer_before_minutes % 5 = 0)",
    )
    op.create_check_constraint(
        "task_block_buffer_after_step",
        "task_blocks",
        "buffer_after_minutes is null or "
        "(buffer_after_minutes between 5 and 120 and buffer_after_minutes % 5 = 0)",
    )


def downgrade() -> None:
    op.drop_constraint("task_block_buffer_after_step", "task_blocks", type_="check")
    op.drop_constraint("task_block_buffer_before_step", "task_blocks", type_="check")
    op.drop_column("task_blocks", "buffer_after_minutes")
    op.drop_column("task_blocks", "buffer_before_minutes")
