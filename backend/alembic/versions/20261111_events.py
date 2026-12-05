"""event times and meeting links"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "20261111_events"
down_revision: str | None = "20261110_objects"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "event_details",
        sa.Column("object_id", sa.Uuid(), nullable=False),
        sa.Column("starts_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("ends_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("location", sa.Text(), nullable=True),
        sa.Column("provider", sa.String(length=32), nullable=True),
        sa.Column("external_id", sa.String(length=255), nullable=True),
        sa.Column("transport", sa.String(length=32), nullable=True),
        sa.Column("delay_minutes", sa.SmallInteger(), nullable=True),
        sa.CheckConstraint(
            "transport is null or transport in ('car', 'public_transport')",
            name="event_transport_known",
        ),
        sa.ForeignKeyConstraint(["object_id"], ["objects.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("object_id"),
    )
    op.create_index("event_starts_at", "event_details", ["starts_at"])
    op.create_table(
        "event_links",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("event_id", sa.Uuid(), nullable=False),
        sa.Column("url", sa.Text(), nullable=False),
        sa.ForeignKeyConstraint(["event_id"], ["objects.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("event_id", "url", name="event_link_unique"),
    )


def downgrade() -> None:
    op.drop_table("event_links")
    op.drop_index("event_starts_at", table_name="event_details")
    op.drop_table("event_details")
