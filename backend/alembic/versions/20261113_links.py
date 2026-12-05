"""stored links on an object and the SiYuan domain on the account"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "20261113_links"
down_revision: str | None = "20261113_place"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("user_settings", sa.Column("siyuan_domain", sa.String(length=253), nullable=True))
    op.create_table(
        "object_links",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("object_id", sa.Uuid(), nullable=False),
        sa.Column("url", sa.Text(), nullable=False),
        sa.Column("position", sa.SmallInteger(), nullable=False, server_default="0"),
        sa.ForeignKeyConstraint(["object_id"], ["objects.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("object_id", "url", name="object_link_unique"),
    )
    op.execute(
        """
        INSERT INTO object_links (id, object_id, url, position)
        SELECT gen_random_uuid(), id, btrim(siyuan_url), 0
        FROM objects
        WHERE siyuan_url IS NOT NULL AND btrim(siyuan_url) <> ''
        """
    )
    op.execute(
        """
        INSERT INTO object_links (id, object_id, url, position)
        SELECT gen_random_uuid(), event_id, url,
               1000 + row_number() OVER (PARTITION BY event_id ORDER BY url)
        FROM event_links
        ON CONFLICT (object_id, url) DO NOTHING
        """
    )


def downgrade() -> None:
    op.drop_table("object_links")
    op.drop_column("user_settings", "siyuan_domain")
