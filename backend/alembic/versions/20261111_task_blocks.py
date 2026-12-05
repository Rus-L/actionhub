"""task blocks for time blocking"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "20261111_task_blocks"
down_revision: str | None = "20261111_events"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "task_blocks",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("object_id", sa.Uuid(), nullable=False),
        sa.Column("starts_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("ends_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("ends_at > starts_at", name="task_block_interval"),
        sa.ForeignKeyConstraint(["object_id"], ["objects.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("task_blocks_object", "task_blocks", ["object_id"])
    op.create_index("task_blocks_span", "task_blocks", ["starts_at", "ends_at"])


def downgrade() -> None:
    op.drop_index("task_blocks_span", table_name="task_blocks")
    op.drop_index("task_blocks_object", table_name="task_blocks")
    op.drop_table("task_blocks")
