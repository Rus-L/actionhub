from datetime import UTC, datetime

from httpx import AsyncClient
from sqlalchemy import text

from app.domain.archive import due_for_archive


def test_archive_starts_on_the_next_account_day() -> None:
    done = datetime(2026, 11, 13, 20, 30, tzinfo=UTC)
    same_evening = datetime(2026, 11, 13, 20, 59, tzinfo=UTC)
    next_midnight = datetime(2026, 11, 13, 21, 0, tzinfo=UTC)
    assert due_for_archive(done, same_evening, "Europe/Moscow") is False
    assert due_for_archive(done, next_midnight, "Europe/Moscow") is True


async def test_done_task_stays_until_the_next_day_then_archives(client: AsyncClient) -> None:
    registered = await client.post(
        "/api/v1/auth/register",
        json={
            "email": "archive@example.com",
            "password": "password10",
            "timezone": "Europe/Moscow",
        },
    )
    assert registered.status_code == 201, registered.text
    created = await client.post("/api/v1/tasks", json={"title": "Закрыть", "status": "queued"})
    assert created.status_code == 201, created.text
    task_id = created.json()["id"]
    finished = await client.patch(f"/api/v1/tasks/{task_id}", json={"status": "done"})
    assert finished.status_code == 200, finished.text
    assert finished.json()["status"] == "done"
    listed = await client.get("/api/v1/tasks")
    assert listed.json()[0]["status"] == "done"
    async with client.app_under_test.state.session_factory() as db:  # type: ignore[attr-defined]
        await db.execute(text("UPDATE task_details SET done_at = done_at - interval '2 days'"))
        await db.commit()
    archived = await client.get("/api/v1/tasks")
    assert archived.status_code == 200
    assert archived.json()[0]["status"] == "archived"
    again = await client.get("/api/v1/tasks")
    assert again.json()[0]["status"] == "archived"
