"""recurring tasks become a series with one live occurrence"""

import uuid
from collections.abc import Sequence
from datetime import UTC, datetime, timedelta

import sqlalchemy as sa

from alembic import op
from app.domain.errors import SeriesEnded
from app.domain.recurrence import next_slot

revision: str = "20261205_task_series"
down_revision: str | None = "20261202_drop_goals"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.drop_constraint("task_status_known", "task_details", type_="check")
    op.create_check_constraint(
        "task_status_known",
        "task_details",
        "status in ('todo', 'queued', 'in_progress', 'waiting', 'done', 'archived', 'series')",
    )
    bind = op.get_bind()
    rows = bind.execute(
        sa.text(
            """
            SELECT objects.id, objects.user_id, objects.title, objects.description,
                   objects.project_id,
                   details.status, details.priority, details.duration_minutes, details.rrule,
                   details.done_at, settings.timezone
            FROM task_details AS details
            JOIN objects ON objects.id = details.object_id
            JOIN user_settings AS settings ON settings.user_id = objects.user_id
            WHERE details.rrule IS NOT NULL AND objects.deleted_at IS NULL
            """
        )
    ).mappings()
    now = datetime.now(UTC)
    for row in rows:
        _convert(bind, row, now)
    bind.execute(
        sa.text(
            """
            DELETE FROM task_occurrence_moves
            WHERE task_id IN (SELECT object_id FROM task_details WHERE status = 'series')
            """
        )
    )


def downgrade() -> None:
    bind = op.get_bind()
    bind.execute(
        sa.text(
            """
            UPDATE task_blocks AS block
            SET object_id = parent.object_id
            FROM task_details AS child
            JOIN task_details AS parent
              ON parent.object_id = child.parent_id AND parent.status = 'series'
            WHERE block.object_id = child.object_id
            """
        )
    )
    bind.execute(
        sa.text(
            """
            UPDATE reminders AS reminder
            SET object_id = block.object_id
            FROM task_blocks AS block
            WHERE reminder.block_id = block.id AND reminder.object_id <> block.object_id
            """
        )
    )
    bind.execute(
        sa.text(
            """
            DELETE FROM objects
            WHERE id IN (
                SELECT child.object_id
                FROM task_details AS child
                JOIN task_details AS parent ON parent.object_id = child.parent_id
                WHERE parent.status = 'series'
            )
            """
        )
    )
    bind.execute(sa.text("UPDATE task_details SET status = 'todo' WHERE status = 'series'"))
    op.drop_constraint("task_status_known", "task_details", type_="check")
    op.create_check_constraint(
        "task_status_known",
        "task_details",
        "status in ('todo', 'queued', 'in_progress', 'waiting', 'done', 'archived')",
    )


def _convert(bind: sa.Connection, row: sa.RowMapping, now: datetime) -> None:
    parent_id = row["id"]
    blocks = bind.execute(
        sa.text(
            """
            SELECT id, starts_at FROM task_blocks
            WHERE object_id = :task
            ORDER BY starts_at
            """
        ),
        {"task": parent_id},
    ).mappings().all()
    if blocks:
        start = blocks[0]["starts_at"]
        if start.tzinfo is None:
            start = start.replace(tzinfo=UTC)
    else:
        try:
            start = next_slot(row["rrule"], now - timedelta(days=1), now, row["timezone"])
        except SeriesEnded:
            bind.execute(
                sa.text("UPDATE task_details SET rrule = NULL WHERE object_id = :id"),
                {"id": parent_id},
            )
            return
    child_id = _child(bind, row, parent_id, start, row["status"], row["done_at"], now)
    if blocks:
        kept = blocks[0]["id"]
        for extra in blocks[1:]:
            bind.execute(sa.text("DELETE FROM task_blocks WHERE id = :id"), {"id": extra["id"]})
        bind.execute(
            sa.text("UPDATE task_blocks SET object_id = :child WHERE id = :id"),
            {"child": child_id, "id": kept},
        )
        bind.execute(
            sa.text("UPDATE reminders SET object_id = :child WHERE block_id = :id"),
            {"child": child_id, "id": kept},
        )
    else:
        _block(bind, child_id, start, row["duration_minutes"] or 30)
    if row["status"] in {"done", "archived"}:
        try:
            nxt = next_slot(row["rrule"], start, now, row["timezone"])
        except SeriesEnded:
            nxt = None
        if nxt is not None:
            follower = _child(bind, row, parent_id, nxt, "todo", None, now)
            _block(bind, follower, nxt, row["duration_minutes"] or 30)
    bind.execute(
        sa.text(
            """
            UPDATE task_details
            SET status = 'series', deadline = NULL, done_at = NULL
            WHERE object_id = :id
            """
        ),
        {"id": parent_id},
    )


def _child(
    bind: sa.Connection,
    row: sa.RowMapping,
    parent_id: uuid.UUID,
    start: datetime,
    status: str,
    done_at: datetime | None,
    now: datetime,
) -> uuid.UUID:
    child_id = uuid.uuid4()
    bind.execute(
        sa.text(
            """
            INSERT INTO objects (
                id, user_id, type, title, description, project_id, source, created_at, updated_at
            )
            VALUES (
                :id, :user_id, 'task', :title, :description, :project_id, 'local', :now, :now
            )
            """
        ),
        {
            "id": child_id,
            "user_id": row["user_id"],
            "title": row["title"],
            "description": row["description"],
            "project_id": row["project_id"],
            "now": now,
        },
    )
    bind.execute(
        sa.text(
            """
            INSERT INTO task_details (
                object_id, due_at, deadline, duration_minutes, priority, rrule,
                status, done_at, parent_id
            )
            VALUES (
                :id, :due_at, NULL, :duration, :priority, NULL, :status, :done_at, :parent
            )
            """
        ),
        {
            "id": child_id,
            "due_at": start,
            "duration": row["duration_minutes"],
            "priority": row["priority"],
            "status": status if status != "series" else "todo",
            "done_at": done_at if status == "done" else None,
            "parent": parent_id,
        },
    )
    bind.execute(
        sa.text(
            """
            INSERT INTO object_labels (object_id, label_id)
            SELECT :child, label_id FROM object_labels WHERE object_id = :parent
            """
        ),
        {"child": child_id, "parent": parent_id},
    )
    for link in bind.execute(
        sa.text(
            "SELECT url, position FROM object_links WHERE object_id = :parent ORDER BY position"
        ),
        {"parent": parent_id},
    ).mappings():
        bind.execute(
            sa.text(
                """
                INSERT INTO object_links (id, object_id, url, position)
                VALUES (:id, :object_id, :url, :position)
                """
            ),
            {
                "id": uuid.uuid4(),
                "object_id": child_id,
                "url": link["url"],
                "position": link["position"],
            },
        )
    bind.execute(
        sa.text(
            """
            INSERT INTO note_links (note_id, object_id, created_at)
            SELECT note_id, :child, :now FROM note_links WHERE object_id = :parent
            """
        ),
        {"child": child_id, "parent": parent_id, "now": now},
    )
    return child_id


def _block(bind: sa.Connection, object_id: uuid.UUID, start: datetime, minutes: int) -> None:
    bind.execute(
        sa.text(
            """
            INSERT INTO task_blocks (id, object_id, starts_at, ends_at, travel_stale)
            VALUES (:id, :object_id, :starts_at, :ends_at, false)
            """
        ),
        {
            "id": uuid.uuid4(),
            "object_id": object_id,
            "starts_at": start,
            "ends_at": start + timedelta(minutes=minutes),
        },
    )
