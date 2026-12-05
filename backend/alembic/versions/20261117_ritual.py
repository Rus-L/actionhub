"""morning picks and day closure"""

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "20261117_ritual"
down_revision: str | None = "20261117_hidden_statuses"
branch_labels: str | None = None
depends_on: str | None = None


def upgrade() -> None:
    op.create_table(
        "day_closures",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("local_date", sa.Date(), nullable=False),
        sa.Column("closed_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.UniqueConstraint("user_id", "local_date", name="day_closure_unique"),
    )
    op.create_table(
        "ritual_picks",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("local_date", sa.Date(), nullable=False),
        sa.Column("object_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("position", sa.SmallInteger(), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["object_id"], ["objects.id"], ondelete="CASCADE"),
        sa.UniqueConstraint(
            "user_id", "local_date", "position", name="ritual_pick_position_unique"
        ),
        sa.UniqueConstraint(
            "user_id", "local_date", "object_id", name="ritual_pick_task_unique"
        ),
        sa.CheckConstraint("position between 1 and 3", name="ritual_pick_position"),
    )


def downgrade() -> None:
    op.drop_table("ritual_picks")
    op.drop_table("day_closures")
