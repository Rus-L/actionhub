"""per-event buffer before and after, with a per-occurrence override"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "20261115_event_buffer"
down_revision: str | None = "20261114_event_exclusion"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_BEFORE = (
    "buffer_before_minutes is null or "
    "(buffer_before_minutes between 5 and 120 and buffer_before_minutes % 5 = 0)"
)
_AFTER = (
    "buffer_after_minutes is null or "
    "(buffer_after_minutes between 5 and 120 and buffer_after_minutes % 5 = 0)"
)


def upgrade() -> None:
    op.add_column("event_details", sa.Column("buffer_before_minutes", sa.SmallInteger(), nullable=True))
    op.add_column("event_details", sa.Column("buffer_after_minutes", sa.SmallInteger(), nullable=True))
    op.create_check_constraint("event_buffer_before_step", "event_details", _BEFORE)
    op.create_check_constraint("event_buffer_after_step", "event_details", _AFTER)
    op.create_table(
        "event_occurrence_buffers",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("event_id", sa.Uuid(), nullable=False),
        sa.Column("original_starts_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("buffer_before_minutes", sa.SmallInteger(), nullable=True),
        sa.Column("buffer_after_minutes", sa.SmallInteger(), nullable=True),
        sa.CheckConstraint(_BEFORE, name="occurrence_buffer_before_step"),
        sa.CheckConstraint(_AFTER, name="occurrence_buffer_after_step"),
        sa.ForeignKeyConstraint(["event_id"], ["objects.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("event_id", "original_starts_at", name="event_occurrence_buffer_unique"),
    )


def downgrade() -> None:
    op.drop_table("event_occurrence_buffers")
    op.drop_constraint("event_buffer_after_step", "event_details", type_="check")
    op.drop_constraint("event_buffer_before_step", "event_details", type_="check")
    op.drop_column("event_details", "buffer_after_minutes")
    op.drop_column("event_details", "buffer_before_minutes")
