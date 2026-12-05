"""reminder dispatch stores the grid block it was queued for"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "20261119_grid_reminders"
down_revision: str | None = "20261119_note_links"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "reminder_dispatches",
        sa.Column("grid_starts_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index(
        "reminder_dispatches_grid",
        "reminder_dispatches",
        ["reminder_id", "grid_starts_at"],
    )


def downgrade() -> None:
    op.drop_index("reminder_dispatches_grid", table_name="reminder_dispatches")
    op.drop_column("reminder_dispatches", "grid_starts_at")
