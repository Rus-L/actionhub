"""exchange calendar connection, read only"""

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "20261117_exchange"
down_revision: str | None = "20261117_ritual"
branch_labels: str | None = None
depends_on: str | None = None


def upgrade() -> None:
    op.alter_column(
        "event_details",
        "external_id",
        type_=sa.Text(),
        existing_type=sa.String(length=255),
    )
    op.create_table(
        "calendar_connections",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("provider", sa.Text(), nullable=False),
        sa.Column("external_calendar_id", sa.Text(), nullable=True),
        sa.Column("calendar_name", sa.Text(), nullable=True),
        sa.Column("credentials_encrypted", sa.Text(), nullable=False),
        sa.Column("sync_token", sa.Text(), nullable=True),
        sa.Column("last_synced_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_error", sa.Text(), nullable=True),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.UniqueConstraint("user_id", "provider", name="calendar_connection_user_provider"),
    )


def downgrade() -> None:
    op.drop_table("calendar_connections")
    op.alter_column(
        "event_details",
        "external_id",
        type_=sa.String(length=255),
        existing_type=sa.Text(),
    )
