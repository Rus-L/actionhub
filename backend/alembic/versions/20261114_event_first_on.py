"""event series stores the date of its first occurrence"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "20261114_event_first_on"
down_revision: str | None = "20261114_drop_chains"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("event_details", sa.Column("first_on", sa.Date(), nullable=True))
    op.execute(
        """
        UPDATE event_details AS d
        SET first_on = (d.starts_at AT TIME ZONE s.timezone)::date
        FROM objects AS o
        JOIN user_settings AS s ON s.user_id = o.user_id
        WHERE d.object_id = o.id AND d.rrule IS NOT NULL
        """
    )


def downgrade() -> None:
    op.drop_column("event_details", "first_on")
