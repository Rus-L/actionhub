"""exchange attendees on the event"""

import sqlalchemy as sa

from alembic import op

revision: str = "20261117_attendees"
down_revision: str | None = "20261117_exchange"
branch_labels: str | None = None
depends_on: str | None = None


def upgrade() -> None:
    op.add_column("event_details", sa.Column("attendees", sa.Text(), nullable=True))


def downgrade() -> None:
    op.drop_column("event_details", "attendees")
