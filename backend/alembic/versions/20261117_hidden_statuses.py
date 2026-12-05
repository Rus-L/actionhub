"""profile can hide task statuses"""

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "20261117_hidden_statuses"
down_revision: str | None = "20261117_priority_low"
branch_labels: str | None = None
depends_on: str | None = None

_KNOWN = "ARRAY['todo','queued','in_progress','waiting','done','archived']::varchar[]"


def upgrade() -> None:
    op.add_column(
        "user_settings",
        sa.Column(
            "hidden_task_statuses",
            postgresql.ARRAY(sa.String(16)),
            nullable=False,
            server_default=sa.text("'{}'"),
        ),
    )
    op.create_check_constraint(
        "hidden_task_statuses_known",
        "user_settings",
        f"hidden_task_statuses <@ {_KNOWN}",
    )


def downgrade() -> None:
    op.drop_constraint("hidden_task_statuses_known", "user_settings", type_="check")
    op.drop_column("user_settings", "hidden_task_statuses")
