"""low priority is the fourth value"""

from alembic import op

revision: str = "20261117_priority_low"
down_revision: str | None = "20261117_priority_default"
branch_labels: str | None = None
depends_on: str | None = None


def upgrade() -> None:
    op.drop_constraint("task_priority_known", "task_details", type_="check")
    op.create_check_constraint("task_priority_known", "task_details", "priority between 1 and 4")


def downgrade() -> None:
    op.execute("UPDATE task_details SET priority = 3 WHERE priority = 4")
    op.drop_constraint("task_priority_known", "task_details", type_="check")
    op.create_check_constraint("task_priority_known", "task_details", "priority between 1 and 3")
