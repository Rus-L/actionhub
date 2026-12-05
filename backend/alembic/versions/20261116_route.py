"""route points, road buffer and the current travel duration"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "20261116_route"
down_revision: str | None = "20261116_task_block_buffer"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_STEP = "{name} is null or ({name} between 5 and 120 and {name} % 5 = 0)"


def upgrade() -> None:
    op.add_column(
        "event_details",
        sa.Column("road_buffer_minutes", sa.SmallInteger(), nullable=True),
    )
    op.add_column("event_details", sa.Column("travel_minutes", sa.SmallInteger(), nullable=True))
    op.add_column(
        "event_details",
        sa.Column("travel_stale", sa.Boolean(), nullable=False, server_default=sa.false()),
    )
    op.add_column("event_details", sa.Column("travel_checked_at", sa.DateTime(timezone=True)))
    op.create_check_constraint(
        "event_road_buffer_step",
        "event_details",
        _STEP.format(name="road_buffer_minutes"),
    )
    op.create_check_constraint(
        "event_delay_step",
        "event_details",
        "delay_minutes is null or (delay_minutes between 5 and 120 and delay_minutes % 5 = 0)",
    )
    op.add_column("task_blocks", sa.Column("transport", sa.String(length=32), nullable=True))
    op.add_column("task_blocks", sa.Column("delay_minutes", sa.SmallInteger(), nullable=True))
    op.add_column("task_blocks", sa.Column("road_buffer_minutes", sa.SmallInteger(), nullable=True))
    op.add_column("task_blocks", sa.Column("travel_minutes", sa.SmallInteger(), nullable=True))
    op.add_column(
        "task_blocks",
        sa.Column("travel_stale", sa.Boolean(), nullable=False, server_default=sa.false()),
    )
    op.add_column("task_blocks", sa.Column("travel_checked_at", sa.DateTime(timezone=True)))
    op.create_check_constraint(
        "task_block_transport_known",
        "task_blocks",
        "transport is null or transport in ('car', 'public_transport')",
    )
    op.create_check_constraint(
        "task_block_delay_step",
        "task_blocks",
        "delay_minutes is null or (delay_minutes between 5 and 120 and delay_minutes % 5 = 0)",
    )
    op.create_check_constraint(
        "task_block_road_buffer_step",
        "task_blocks",
        _STEP.format(name="road_buffer_minutes"),
    )
    op.create_table(
        "event_route_points",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("event_id", sa.Uuid(), nullable=False),
        sa.Column("position", sa.SmallInteger(), nullable=False),
        sa.Column("address", sa.Text(), nullable=False),
        sa.ForeignKeyConstraint(["event_id"], ["objects.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("event_id", "position", name="event_route_point_order"),
    )
    op.create_table(
        "task_block_route_points",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("block_id", sa.Uuid(), nullable=False),
        sa.Column("position", sa.SmallInteger(), nullable=False),
        sa.Column("address", sa.Text(), nullable=False),
        sa.ForeignKeyConstraint(["block_id"], ["task_blocks.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("block_id", "position", name="task_block_route_point_order"),
    )
    op.create_table(
        "departure_notices",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("event_id", sa.Uuid(), nullable=True),
        sa.Column("block_id", sa.Uuid(), nullable=True),
        sa.Column("depart_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("title", sa.Text(), nullable=False),
        sa.Column("seen_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint(
            "(event_id is null) <> (block_id is null)",
            name="departure_one_owner",
        ),
        sa.ForeignKeyConstraint(["block_id"], ["task_blocks.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["event_id"], ["objects.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("event_id", "depart_at", name="departure_event_once"),
        sa.UniqueConstraint("block_id", "depart_at", name="departure_block_once"),
    )


def downgrade() -> None:
    op.drop_table("departure_notices")
    op.drop_table("task_block_route_points")
    op.drop_table("event_route_points")
    op.drop_constraint("task_block_road_buffer_step", "task_blocks", type_="check")
    op.drop_constraint("task_block_delay_step", "task_blocks", type_="check")
    op.drop_constraint("task_block_transport_known", "task_blocks", type_="check")
    op.drop_column("task_blocks", "travel_checked_at")
    op.drop_column("task_blocks", "travel_stale")
    op.drop_column("task_blocks", "travel_minutes")
    op.drop_column("task_blocks", "road_buffer_minutes")
    op.drop_column("task_blocks", "delay_minutes")
    op.drop_column("task_blocks", "transport")
    op.drop_constraint("event_delay_step", "event_details", type_="check")
    op.drop_constraint("event_road_buffer_step", "event_details", type_="check")
    op.drop_column("event_details", "travel_checked_at")
    op.drop_column("event_details", "travel_stale")
    op.drop_column("event_details", "travel_minutes")
    op.drop_column("event_details", "road_buffer_minutes")
