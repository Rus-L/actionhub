"""reminder unit on the card and the account notification channel"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "20261113_place"
down_revision: str | None = "20261113_offsets"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "reminders",
        sa.Column("offset_unit", sa.String(length=16), nullable=False, server_default="minute"),
    )
    op.create_check_constraint(
        "reminder_offset_unit_known",
        "reminders",
        "offset_unit in ('minute', 'hour')",
    )
    op.add_column(
        "user_settings",
        sa.Column("reminder_channel", sa.String(length=16), nullable=False, server_default="both"),
    )
    op.create_check_constraint(
        "reminder_channel_account",
        "user_settings",
        "reminder_channel in ('phone', 'computer', 'both')",
    )


def downgrade() -> None:
    op.drop_constraint("reminder_channel_account", "user_settings", type_="check")
    op.drop_column("user_settings", "reminder_channel")
    op.drop_constraint("reminder_offset_unit_known", "reminders", type_="check")
    op.drop_column("reminders", "offset_unit")
