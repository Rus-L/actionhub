"""note links between notes and tasks or events"""

import sqlalchemy as sa

from alembic import op

revision: str = "20261119_note_links"
down_revision: str | None = "20261118_sync"
branch_labels: str | None = None
depends_on: str | None = None


def upgrade() -> None:
    op.create_table(
        "note_links",
        sa.Column("note_id", sa.Uuid(), nullable=False),
        sa.Column("object_id", sa.Uuid(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("note_id <> object_id", name="note_link_distinct"),
        sa.ForeignKeyConstraint(["note_id"], ["objects.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["object_id"], ["objects.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("note_id", "object_id"),
    )
    op.create_index("note_links_object", "note_links", ["object_id"])


def downgrade() -> None:
    op.drop_index("note_links_object", table_name="note_links")
    op.drop_table("note_links")
