"""task statuses queued, waiting, archived and the day a task was finished"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "20261113_status"
down_revision: str | None = "20261112_push"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.drop_constraint("task_status_known", "task_details", type_="check")
    op.add_column("task_details", sa.Column("done_at", sa.DateTime(timezone=True), nullable=True))
    op.execute(
        """
        UPDATE task_details AS details
        SET done_at = objects.updated_at
        FROM objects
        WHERE objects.id = details.object_id AND details.status = 'done'
        """
    )
    op.create_check_constraint(
        "task_status_known",
        "task_details",
        "status in ('todo', 'queued', 'in_progress', 'waiting', 'done', 'archived')",
    )


def downgrade() -> None:
    op.execute("UPDATE task_details SET status = 'done' WHERE status = 'archived'")
    op.execute("UPDATE task_details SET status = 'todo' WHERE status IN ('queued', 'waiting')")
    op.drop_constraint("task_status_known", "task_details", type_="check")
    op.create_check_constraint(
        "task_status_known",
        "task_details",
        "status in ('todo', 'in_progress', 'done')",
    )
    op.drop_column("task_details", "done_at")
