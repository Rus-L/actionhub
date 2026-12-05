"""exchange organizer on the event"""

import sqlalchemy as sa

from alembic import op

revision: str = "20261118_organizer"
down_revision: str | None = "20261117_attendees"
branch_labels: str | None = None
depends_on: str | None = None


def upgrade() -> None:
    op.add_column("event_details", sa.Column("organizer", sa.Text(), nullable=True))


def downgrade() -> None:
    op.drop_column("event_details", "organizer")
