"""goal deadline"""

import sqlalchemy as sa

from alembic import op

revision: str = "20261123_goal_deadline"
down_revision: str | None = "20261122_note_icon"
branch_labels: str | None = None
depends_on: str | None = None


def upgrade() -> None:
    op.add_column("goals", sa.Column("deadline", sa.Date(), nullable=True))


def downgrade() -> None:
    op.drop_column("goals", "deadline")
