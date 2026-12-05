"""drop objects.siyuan_url; the address already lives in object_links"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "20261115_drop_siyuan_url"
down_revision: str | None = "20261115_event_buffer"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute(
        """
        INSERT INTO object_links (id, object_id, url, position)
        SELECT gen_random_uuid(), o.id, btrim(o.siyuan_url),
               COALESCE(
                   (SELECT MAX(l.position) + 1 FROM object_links l WHERE l.object_id = o.id),
                   0
               )
        FROM objects o
        WHERE o.siyuan_url IS NOT NULL
          AND btrim(o.siyuan_url) <> ''
          AND NOT EXISTS (
              SELECT 1 FROM object_links l
              WHERE l.object_id = o.id AND l.url = btrim(o.siyuan_url)
          )
        """
    )
    op.drop_column("objects", "siyuan_url")


def downgrade() -> None:
    op.add_column("objects", sa.Column("siyuan_url", sa.Text(), nullable=True))
