"""one occurrence of a local event series can be removed"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "20261114_event_exclusion"
down_revision: str | None = "20261114_event_first_on"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "event_occurrence_exclusions",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("event_id", sa.Uuid(), nullable=False),
        sa.Column("original_starts_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["event_id"], ["objects.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "event_id", "original_starts_at", name="event_occurrence_exclusion_unique"
        ),
    )


def downgrade() -> None:
    op.drop_table("event_occurrence_exclusions")
