"""several minute offsets on one card"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "20261113_offsets"
down_revision: str | None = "20261113_status"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.drop_index("reminder_object_offset", table_name="reminders")
    op.drop_index("reminder_block_offset", table_name="reminders")
    op.create_index(
        "reminder_object_offset",
        "reminders",
        ["object_id"],
        unique=False,
        postgresql_where=sa.text("block_id IS NULL AND kind <> 'rrule'"),
    )
    op.create_index(
        "reminder_block_offset",
        "reminders",
        ["block_id"],
        unique=False,
        postgresql_where=sa.text("block_id IS NOT NULL"),
    )


def downgrade() -> None:
    op.execute(
        """
        DELETE FROM reminders AS extra
        USING reminders AS kept
        WHERE extra.object_id = kept.object_id
          AND extra.block_id IS NOT DISTINCT FROM kept.block_id
          AND extra.kind <> 'rrule'
          AND kept.kind <> 'rrule'
          AND extra.id > kept.id
        """
    )
    op.drop_index("reminder_object_offset", table_name="reminders")
    op.drop_index("reminder_block_offset", table_name="reminders")
    op.create_index(
        "reminder_object_offset",
        "reminders",
        ["object_id"],
        unique=True,
        postgresql_where=sa.text("block_id IS NULL AND kind <> 'rrule'"),
    )
    op.create_index(
        "reminder_block_offset",
        "reminders",
        ["block_id"],
        unique=True,
        postgresql_where=sa.text("block_id IS NOT NULL"),
    )
