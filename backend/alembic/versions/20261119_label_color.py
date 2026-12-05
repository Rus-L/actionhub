"""label stores a saturated palette color and the time it was edited"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "20261119_label_color"
down_revision: str | None = "20261119_grid_reminders"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("labels", sa.Column("color", sa.String(length=16), nullable=True))
    op.add_column("labels", sa.Column("updated_at", sa.DateTime(timezone=True), nullable=True))
    op.execute("UPDATE labels SET updated_at = created_at")
    op.alter_column("labels", "updated_at", nullable=False)


def downgrade() -> None:
    op.drop_column("labels", "updated_at")
    op.drop_column("labels", "color")
