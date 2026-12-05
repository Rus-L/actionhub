"""buffer steps run to four hours"""

from collections.abc import Sequence

from alembic import op

revision: str = "20261116_four_hours"
down_revision: str | None = "20261116_drop_road_buffer"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_CHECKS = (
    ("task_blocks", "task_block_buffer_before_step", "buffer_before_minutes"),
    ("task_blocks", "task_block_buffer_after_step", "buffer_after_minutes"),
    ("event_details", "event_buffer_before_step", "buffer_before_minutes"),
    ("event_details", "event_buffer_after_step", "buffer_after_minutes"),
    ("event_occurrence_buffers", "occurrence_buffer_before_step", "buffer_before_minutes"),
    ("event_occurrence_buffers", "occurrence_buffer_after_step", "buffer_after_minutes"),
)


def _sql(column: str, upper: int) -> str:
    return f"{column} is null or ({column} between 5 and {upper} and {column} % 5 = 0)"


def _bounds(upper: int) -> None:
    for table, name, column in _CHECKS:
        op.drop_constraint(name, table, type_="check")
        op.create_check_constraint(name, table, _sql(column, upper))


def upgrade() -> None:
    _bounds(240)


def downgrade() -> None:
    _bounds(120)
