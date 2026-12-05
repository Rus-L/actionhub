from httpx import AsyncClient

from tests.test_work import register

RULE = "FREQ=WEEKLY;BYDAY=TU;BYHOUR=16;BYMINUTE=0"
WINDOW = {"starts_from": "2026-11-01T00:00:00Z", "starts_to": "2027-01-01T00:00:00Z"}


async def _series(client: AsyncClient, email: str, starts_at: str = "2026-12-08T13:00:00Z") -> str:
    await register(client, email)
    created = await client.post(
        "/api/v1/tasks",
        json={"title": "Зарядка", "duration_minutes": 30, "deadline": "2026-12-01T00:00:00Z"},
    )
    assert created.status_code == 201, created.text
    task_id = created.json()["id"]
    placed = await client.post(f"/api/v1/tasks/{task_id}/blocks", json={"starts_at": starts_at})
    assert placed.status_code == 201, placed.text
    saved = await client.patch(f"/api/v1/tasks/{task_id}", json={"rrule": RULE})
    assert saved.status_code == 200, saved.text
    assert saved.json()["status"] == "series"
    assert saved.json()["deadline"] is None
    assert saved.json()["rrule"] == RULE
    return task_id


async def test_repeat_moves_the_block_onto_one_occurrence(client: AsyncClient) -> None:
    task_id = await _series(client, "series-open@example.com")
    listed = (await client.get("/api/v1/tasks")).json()
    child = next(item for item in listed if item["parent_id"] == task_id)
    assert child["status"] == "todo"
    assert child["block_start"].startswith("2026-12-08T13:00:00")
    blocks = (await client.get("/api/v1/task-blocks", params=WINDOW)).json()
    assert [row["task_id"] for row in blocks] == [child["id"]]
    assert (await client.get(f"/api/v1/tasks/{task_id}/occurrences", params=WINDOW)).json() == []
    refused = await client.patch(
        f"/api/v1/tasks/{task_id}",
        json={"deadline": "2026-12-20T00:00:00Z"},
    )
    assert refused.status_code == 422


async def test_done_places_the_next_future_slot_and_undo_removes_it(client: AsyncClient) -> None:
    task_id = await _series(client, "series-done@example.com", "2026-11-10T13:00:00Z")
    listed = (await client.get("/api/v1/tasks")).json()
    child = next(item for item in listed if item["parent_id"] == task_id)
    done = await client.patch(f"/api/v1/tasks/{child['id']}", json={"status": "done"})
    assert done.status_code == 200, done.text
    again = (await client.get("/api/v1/tasks")).json()
    children = [item for item in again if item["parent_id"] == task_id]
    live = next(item for item in children if item["status"] == "todo")
    finished = next(item for item in children if item["status"] == "done")
    assert live["block_start"].startswith("2026-12-08T13:00:00")
    assert finished["on_calendar"] is True
    visible = (await client.get("/api/v1/task-blocks", params=WINDOW)).json()
    assert [row["task_id"] for row in visible] == [finished["id"], live["id"]]
    undone = await client.patch(f"/api/v1/tasks/{child['id']}", json={"status": "todo"})
    assert undone.status_code == 200, undone.text
    restored = (await client.get("/api/v1/tasks")).json()
    left = [
        item
        for item in restored
        if item["parent_id"] == task_id and item["status"] != "archived"
    ]
    assert [item["id"] for item in left] == [child["id"]]
    assert left[0]["status"] == "todo"


async def test_a_moved_next_occurrence_blocks_undo(client: AsyncClient) -> None:
    task_id = await _series(client, "series-touch@example.com", "2026-11-10T13:00:00Z")
    rows = (await client.get("/api/v1/tasks")).json()
    child = next(item for item in rows if item["parent_id"] == task_id)
    await client.patch(f"/api/v1/tasks/{child['id']}", json={"status": "done"})
    live = next(
        item
        for item in (await client.get("/api/v1/tasks")).json()
        if item["parent_id"] == task_id and item["status"] == "todo"
    )
    block = (await client.get(f"/api/v1/tasks/{live['id']}/blocks")).json()[0]
    moved = await client.patch(
        f"/api/v1/task-blocks/{block['id']}",
        json={"starts_at": "2026-12-08T15:00:00Z", "ends_at": "2026-12-08T15:30:00Z"},
    )
    assert moved.status_code == 200, moved.text
    refused = await client.patch(f"/api/v1/tasks/{child['id']}", json={"status": "todo"})
    assert refused.status_code == 422


async def test_restoring_an_archived_occurrence_removes_the_next_one(client: AsyncClient) -> None:
    task_id = await _series(client, "series-archive@example.com", "2026-11-10T13:00:00Z")
    listed = (await client.get("/api/v1/tasks")).json()
    child = next(item for item in listed if item["parent_id"] == task_id)
    done = await client.patch(f"/api/v1/tasks/{child['id']}", json={"status": "done"})
    assert done.status_code == 200, done.text
    archived = await client.patch(f"/api/v1/tasks/{child['id']}", json={"status": "archived"})
    assert archived.status_code == 200, archived.text
    restored = await client.patch(f"/api/v1/tasks/{child['id']}", json={"status": "todo"})
    assert restored.status_code == 200, restored.text
    left = [
        item
        for item in (await client.get("/api/v1/tasks")).json()
        if item["parent_id"] == task_id and item["status"] != "archived"
    ]
    assert [item["id"] for item in left] == [child["id"]]
    assert left[0]["status"] == "todo"


async def test_clearing_repeat_drops_later_live_occurrences(client: AsyncClient) -> None:
    task_id = await _series(client, "series-again@example.com", "2026-11-10T13:00:00Z")
    listed = (await client.get("/api/v1/tasks")).json()
    child = next(item for item in listed if item["parent_id"] == task_id)
    done = await client.patch(f"/api/v1/tasks/{child['id']}", json={"status": "done"})
    assert done.status_code == 200, done.text
    cleared = await client.patch(f"/api/v1/tasks/{task_id}", json={"rrule": None})
    assert cleared.status_code == 200, cleared.text
    body = cleared.json()
    assert body["status"] == "todo"
    assert body["parent_id"] is None
    rows = (await client.get("/api/v1/tasks")).json()
    live = [
        item["id"] for item in rows if item["parent_id"] == task_id and item["status"] == "todo"
    ]
    assert live == []
    assert any(item["parent_id"] == task_id and item["status"] == "done" for item in rows)
    blocks = (await client.get(f"/api/v1/tasks/{task_id}/blocks")).json()
    assert len(blocks) == 1
    assert blocks[0]["starts_at"].startswith("2026-12-08T13:00:00")
    again = await client.patch(f"/api/v1/tasks/{task_id}", json={"rrule": RULE})
    assert again.status_code == 200, again.text
    assert again.json()["status"] == "series"


async def test_clearing_repeat_returns_the_open_block(client: AsyncClient) -> None:
    task_id = await _series(client, "series-off@example.com")
    cleared = await client.patch(f"/api/v1/tasks/{task_id}", json={"rrule": None})
    assert cleared.status_code == 200, cleared.text
    body = cleared.json()
    assert body["status"] == "todo"
    assert body["rrule"] is None
    blocks = (await client.get(f"/api/v1/tasks/{task_id}/blocks")).json()
    assert len(blocks) == 1
    assert blocks[0]["starts_at"].startswith("2026-12-08T13:00:00")


async def test_stretch_does_not_change_the_next_length(client: AsyncClient) -> None:
    task_id = await _series(client, "series-stretch@example.com")
    rows = (await client.get("/api/v1/tasks")).json()
    child = next(item for item in rows if item["parent_id"] == task_id)
    block = (await client.get(f"/api/v1/tasks/{child['id']}/blocks")).json()[0]
    stretched = await client.patch(
        f"/api/v1/task-blocks/{block['id']}",
        json={"starts_at": block["starts_at"], "ends_at": "2026-12-08T14:00:00Z"},
    )
    assert stretched.status_code == 200, stretched.text
    await client.patch(f"/api/v1/tasks/{child['id']}", json={"status": "done"})
    live = next(
        item
        for item in (await client.get("/api/v1/tasks")).json()
        if item["parent_id"] == task_id and item["status"] == "todo"
    )
    nxt = (await client.get(f"/api/v1/tasks/{live['id']}/blocks")).json()[0]
    assert nxt["starts_at"].startswith("2026-12-15T13:00:00")
    assert nxt["ends_at"].startswith("2026-12-15T13:30:00")
    saved = (await client.get("/api/v1/tasks")).json()
    series = next(item for item in saved if item["id"] == task_id)
    assert series["duration_minutes"] == 30
