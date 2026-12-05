"""ordinary priority is required"""

import sqlalchemy as sa

from alembic import op

revision: str = "20261117_priority_default"
down_revision: str | None = "20261116_four_hours"
branch_labels: str | None = None
depends_on: str | None = None


def upgrade() -> None:
    op.execute("UPDATE task_details SET priority = 3 WHERE priority IS NULL")
    op.drop_constraint("task_priority_known", "task_details", type_="check")
    op.alter_column(
        "task_details",
        "priority",
        existing_type=sa.SmallInteger(),
        nullable=False,
        server_default="3",
    )
    op.create_check_constraint("task_priority_known", "task_details", "priority between 1 and 3")


def downgrade() -> None:
    op.drop_constraint("task_priority_known", "task_details", type_="check")
    op.alter_column(
        "task_details",
        "priority",
        existing_type=sa.SmallInteger(),
        nullable=True,
        server_default=None,
    )
    op.execute("ALTER TABLE task_details ALTER COLUMN priority DROP DEFAULT")
    op.create_check_constraint(
        "task_priority_known",
        "task_details",
        "priority is null or priority between 1 and 3",
    )
