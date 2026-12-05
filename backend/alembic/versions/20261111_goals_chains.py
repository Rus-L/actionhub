"""goals, task chains, and one-occurrence moves"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "20261111_goals_chains"
down_revision: str | None = "20261111_task_blocks"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "goals",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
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
    op.create_table(
        "object_dependencies",
        sa.Column("object_id", sa.Uuid(), nullable=False),
        sa.Column("depends_on_id", sa.Uuid(), nullable=False),
        sa.CheckConstraint("object_id <> depends_on_id", name="dependency_not_self"),
        sa.ForeignKeyConstraint(["depends_on_id"], ["objects.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["object_id"], ["objects.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("object_id"),
        sa.UniqueConstraint("depends_on_id", name="dependency_one_successor"),
    )
    op.create_table(
        "task_occurrence_moves",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("task_id", sa.Uuid(), nullable=False),
        sa.Column("original_starts_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("starts_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["task_id"], ["objects.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("task_id", "original_starts_at", name="occurrence_move_unique"),
    )


def downgrade() -> None:
    op.drop_table("task_occurrence_moves")
    op.drop_table("object_dependencies")
    op.drop_index("objects_user_goal", table_name="objects")
    op.drop_constraint("objects_goal_id_fkey", "objects", type_="foreignkey")
    op.drop_column("objects", "goal_id")
    op.drop_table("goals")
