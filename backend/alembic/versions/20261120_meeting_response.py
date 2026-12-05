"""exchange meeting response on the event"""

import sqlalchemy as sa

from alembic import op

revision: str = "20261120_meeting_response"
down_revision: str | None = "20261119_label_color"
branch_labels: str | None = None
depends_on: str | None = None


def upgrade() -> None:
    op.add_column("event_details", sa.Column("response", sa.String(length=16), nullable=True))
    op.create_check_constraint(
        "event_response_known",
        "event_details",
        "response is null or response in ('none', 'tentative')",
    )


def downgrade() -> None:
    op.drop_constraint("event_response_known", "event_details", type_="check")
    op.drop_column("event_details", "response")
