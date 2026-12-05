"""local event series and one-occurrence moves"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "20261112_event_repeat"
down_revision: str | None = "20261111_goals_chains"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("event_details", sa.Column("rrule", sa.Text(), nullable=True))
    op.create_table(
        "event_occurrence_moves",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("event_id", sa.Uuid(), nullable=False),
        sa.Column("original_starts_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("starts_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["event_id"], ["objects.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "event_id", "original_starts_at", name="event_occurrence_move_unique"
        ),
    )


def downgrade() -> None:
    op.drop_table("event_occurrence_moves")
    op.drop_column("event_details", "rrule")
