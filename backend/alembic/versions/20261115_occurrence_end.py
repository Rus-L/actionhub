"""a moved event occurrence can keep its own end"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "20261115_occurrence_end"
down_revision: str | None = "20261115_drop_siyuan_url"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "event_occurrence_moves",
        sa.Column("ends_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_check_constraint(
        "event_occurrence_move_end",
        "event_occurrence_moves",
        "ends_at IS NULL OR ends_at > starts_at",
    )


def downgrade() -> None:
    op.drop_constraint("event_occurrence_move_end", "event_occurrence_moves", type_="check")
    op.drop_column("event_occurrence_moves", "ends_at")
