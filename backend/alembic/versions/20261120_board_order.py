"""task order on the board"""

import sqlalchemy as sa

from alembic import op

revision: str = "20261120_board_order"
down_revision: str | None = "20261120_meeting_response"
branch_labels: str | None = None
depends_on: str | None = None


def upgrade() -> None:
    op.add_column("task_details", sa.Column("board_order", sa.Integer(), nullable=True))


def downgrade() -> None:
    op.drop_column("task_details", "board_order")
