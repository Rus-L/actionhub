"""subtasks and note fragments"""

import sqlalchemy as sa

from alembic import op

revision: str = "20261125_subtasks_fragments"
down_revision: str | None = "20261124_drop_quiet_hours"
branch_labels: str | None = None
depends_on: str | None = None


def upgrade() -> None:
    op.add_column("task_details", sa.Column("parent_id", sa.Uuid(), nullable=True))
    op.create_index("task_details_parent", "task_details", ["parent_id"])
    op.create_foreign_key(
        "task_details_parent_fk",
        "task_details",
        "objects",
        ["parent_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.create_check_constraint(
        "task_parent_not_self",
        "task_details",
        "parent_id is null or parent_id <> object_id",
    )
    op.create_table(
        "note_fragments",
        sa.Column("note_id", sa.Uuid(), nullable=False),
        sa.Column("block_id", sa.String(length=6), nullable=False),
        sa.Column("task_id", sa.Uuid(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["note_id"], ["objects.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["task_id"], ["objects.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("note_id", "block_id"),
        sa.UniqueConstraint("task_id", name="note_fragment_one_task"),
    )


def downgrade() -> None:
    op.drop_table("note_fragments")
    op.drop_constraint("task_parent_not_self", "task_details", type_="check")
    op.drop_constraint("task_details_parent_fk", "task_details", type_="foreignkey")
    op.drop_index("task_details_parent", table_name="task_details")
    op.drop_column("task_details", "parent_id")
