"""nested notes"""

import sqlalchemy as sa

from alembic import op

revision: str = "20261121_note_parent"
down_revision: str | None = "20261120_board_order"
branch_labels: str | None = None
depends_on: str | None = None


def upgrade() -> None:
    op.add_column("note_details", sa.Column("parent_id", sa.Uuid(), nullable=True))
    op.create_foreign_key(
        "note_details_parent_fk",
        "note_details",
        "objects",
        ["parent_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.create_index("note_details_parent", "note_details", ["parent_id"])
    op.create_check_constraint(
        "note_parent_not_self",
        "note_details",
        "parent_id is null or parent_id <> object_id",
    )


def downgrade() -> None:
    op.drop_constraint("note_parent_not_self", "note_details", type_="check")
    op.drop_index("note_details_parent", table_name="note_details")
    op.drop_constraint("note_details_parent_fk", "note_details", type_="foreignkey")
    op.drop_column("note_details", "parent_id")
