"""drop goals"""

import sqlalchemy as sa

from alembic import op

revision: str = "20261202_drop_goals"
down_revision: str | None = "20261125_subtasks_fragments"
branch_labels: str | None = None
depends_on: str | None = None


def upgrade() -> None:
    op.execute("DELETE FROM sync_tombstones WHERE kind = 'goal'")
    op.drop_index("objects_user_goal", table_name="objects")
    op.drop_constraint("objects_goal_id_fkey", "objects", type_="foreignkey")
    op.drop_column("objects", "goal_id")
    op.drop_table("goals")


def downgrade() -> None:
    op.create_table(
        "goals",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("deadline", sa.Date(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.add_column("objects", sa.Column("goal_id", sa.Uuid(), nullable=True))
    op.create_foreign_key(
        "objects_goal_id_fkey", "objects", "goals", ["goal_id"], ["id"], ondelete="SET NULL"
    )
    op.create_index("objects_user_goal", "objects", ["user_id", "goal_id"])
