"""drop task chains"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "20261114_drop_chains"
down_revision: str | None = "20261113_links"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.drop_table("object_dependencies")


def downgrade() -> None:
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
