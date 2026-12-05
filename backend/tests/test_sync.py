from datetime import UTC, datetime
from uuid import uuid4

from httpx import AsyncClient


async def register(client: AsyncClient, email: str) -> None:
    response = await client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": "password10", "timezone": "Europe/Moscow"},
    )
    assert response.status_code == 201, response.text


def _op(
    kind: str, entity: str, body: dict[str, object], when: str | None = None
) -> dict[str, object]:
    row: dict[str, object] = {
        "op_id": str(uuid4()),
        "kind": kind,
        "entity_id": entity,
        "body": body,
    }
    if when is not None:
        row["updated_at"] = when
    return row


async def test_offline_queue_is_idempotent_and_ignores_the_client_clock(
    client: AsyncClient,
) -> None:
    await register(client, "sync@example.com")
    task_id = str(uuid4())
    op = _op("task.create", task_id, {"title": "Офлайн"}, "2099-01-01T00:00:00Z")
    first = await client.post("/api/v1/sync/push", json={"operations": [op]})
    assert first.status_code == 200, first.text
    second = await client.post("/api/v1/sync/push", json={"operations": [op]})
    assert second.status_code == 200, second.text
    listed = await client.get("/api/v1/tasks")
    assert listed.status_code == 200
    rows = listed.json()
    assert len(rows) == 1
    assert rows[0]["id"] == task_id
    assert rows[0]["title"] == "Офлайн"
    assert not str(rows[0]["updated_at"]).startswith("2099")


async def test_later_server_write_wins_and_since_skips_the_past(client: AsyncClient) -> None:
    await register(client, "later@example.com")
    task_id = str(uuid4())
    created = await client.post(
        "/api/v1/sync/push",
        json={"operations": [_op("task.create", task_id, {"title": "Первая"})]},
    )
    assert created.status_code == 200, created.text
    renamed = await client.post(
        "/api/v1/sync/push",
        json={
            "operations": [
                _op("task.update", task_id, {"title": "Вторая"}),
                _op("task.update", task_id, {"title": "Третья"}),
            ]
        },
    )
    assert renamed.status_code == 200, renamed.text
    listed = await client.get("/api/v1/tasks")
    assert listed.json()[0]["title"] == "Третья"
    before = datetime(2000, 1, 1, tzinfo=UTC).isoformat()
    seen = await client.get("/api/v1/sync/changes", params={"since": before})
    assert seen.status_code == 200, seen.text
    assert task_id in seen.json()["tasks"]
    after = await client.get("/api/v1/sync/changes", params={"since": seen.json()["now"]})
    assert after.json()["tasks"] == []
    await client.post(
        "/api/v1/sync/push",
        json={
            "operations": [
                _op("task.delete", task_id, {}),
                _op("task.update", task_id, {"title": "Снова"}),
            ]
        },
    )
    restored = await client.get("/api/v1/tasks")
    assert restored.json()[0]["title"] == "Снова"
    other = await client.post(
        "/api/v1/auth/register",
        json={
            "email": "other-sync@example.com",
            "password": "password10",
            "timezone": "Europe/Moscow",
        },
    )
    assert other.status_code == 201, other.text
    foreign = await client.get("/api/v1/tasks")
    assert foreign.json() == []
    hidden = await client.get("/api/v1/sync/changes", params={"since": before})
    assert hidden.json()["tasks"] == []
