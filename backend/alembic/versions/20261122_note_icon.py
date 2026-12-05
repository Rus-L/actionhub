"""note icon"""

import sqlalchemy as sa

from alembic import op

revision: str = "20261122_note_icon"
down_revision: str | None = "20261121_note_parent"
branch_labels: str | None = None
depends_on: str | None = None


def upgrade() -> None:
    op.add_column("note_details", sa.Column("icon", sa.String(length=64), nullable=True))


def downgrade() -> None:
    op.drop_column("note_details", "icon")
