from httpx import AsyncClient


async def register(client: AsyncClient, email: str) -> None:
    response = await client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": "password10", "timezone": "Europe/Moscow"},
    )
    assert response.status_code == 201, response.text


async def task(client: AsyncClient, title: str, **extra: object) -> str:
    created = await client.post("/api/v1/tasks", json={"title": title, **extra})
    assert created.status_code == 201, created.text
    return created.json()["id"]


def grid(client: AsyncClient):
    return client.get(
        "/api/v1/task-blocks",
        params={"starts_from": "2026-11-01T00:00:00Z", "starts_to": "2026-12-01T00:00:00Z"},
    )


async def test_empty_duration_becomes_half_an_hour_on_the_grid(client: AsyncClient) -> None:
    await register(client, "blocks@example.com")
    task_id = await task(client, "Черновик", description="заметка к черновику")
    placed = await client.post(
        f"/api/v1/tasks/{task_id}/blocks",
        json={"starts_at": "2026-11-12T07:00:00Z"},
    )
    assert placed.status_code == 201, placed.text
    body = placed.json()
    assert body["starts_at"].startswith("2026-11-12T07:00:00")
    assert body["ends_at"].startswith("2026-11-12T07:30:00")
    assert body["duration_minutes"] == 30
    assert body["description"] == "заметка к черновику"
    saved = await client.get(f"/api/v1/tasks/{task_id}/blocks")
    assert saved.status_code == 200
    assert len(saved.json()) == 1
    listed = await grid(client)
    assert [item["id"] for item in listed.json()] == [body["id"]]
    stored = await client.get("/api/v1/tasks")
    assert stored.json()[0]["duration_minutes"] == 30
    assert stored.json()[0]["on_calendar"] is True


async def test_given_duration_sets_the_block_length(client: AsyncClient) -> None:
    await register(client, "length@example.com")
    task_id = await task(client, "Созвон", duration_minutes=45)
    placed = await client.post(
        f"/api/v1/tasks/{task_id}/blocks",
        json={"starts_at": "2026-11-12T08:00:00Z"},
    )
    assert placed.status_code == 201, placed.text
    assert placed.json()["ends_at"].startswith("2026-11-12T08:45:00")
    patched = await client.patch(f"/api/v1/tasks/{task_id}", json={"duration_minutes": 60})
    assert patched.status_code == 200
    listed = await grid(client)
    assert listed.json()[0]["ends_at"].startswith("2026-11-12T09:00:00")


async def test_stretching_one_block_keeps_the_other(client: AsyncClient) -> None:
    await register(client, "stretch-block@example.com")
    task_id = await task(client, "Две", duration_minutes=30)
    first = await client.post(
        f"/api/v1/tasks/{task_id}/blocks",
        json={"starts_at": "2026-11-12T07:00:00Z"},
    )
    second = await client.post(
        f"/api/v1/tasks/{task_id}/blocks",
        json={"starts_at": "2026-11-12T10:00:00Z"},
    )
    assert first.status_code == 201 and second.status_code == 201
    stretched = await client.patch(
        f"/api/v1/task-blocks/{first.json()['id']}",
        json={"starts_at": "2026-11-12T07:00:00Z", "ends_at": "2026-11-12T08:00:00Z"},
    )
    assert stretched.status_code == 200, stretched.text
    assert stretched.json()["ends_at"].startswith("2026-11-12T08:00:00")
    moved = await client.patch(
        f"/api/v1/task-blocks/{first.json()['id']}",
        json={"starts_at": "2026-11-12T09:00:00Z"},
    )
    assert moved.status_code == 200, moved.text
    assert moved.json()["starts_at"].startswith("2026-11-12T09:00:00")
    assert moved.json()["ends_at"].startswith("2026-11-12T10:00:00")
    listed = await client.get(f"/api/v1/tasks/{task_id}/blocks")
    by_id = {item["id"]: item for item in listed.json()}
    assert by_id[second.json()["id"]]["ends_at"].startswith("2026-11-12T10:30:00")
    stored = await client.get("/api/v1/tasks")
    assert next(item["duration_minutes"] for item in stored.json() if item["id"] == task_id) == 30


async def test_task_without_a_block_is_not_an_interval(client: AsyncClient) -> None:
    await register(client, "untimed@example.com")
    await task(client, "Без времени", duration_minutes=30)
    listed = await grid(client)
    assert listed.json() == []


async def test_clearing_the_calendar_drops_the_series_and_keeps_the_task(
    client: AsyncClient,
) -> None:
    await register(client, "clear-calendar@example.com")
    task_id = await task(
        client,
        "Серия",
        duration_minutes=30,
        rrule="FREQ=WEEKLY;BYDAY=TU;BYHOUR=16;BYMINUTE=0",
    )
    placed = await client.post(
        f"/api/v1/tasks/{task_id}/blocks",
        json={"starts_at": "2026-11-10T13:00:00Z"},
    )
    assert placed.status_code == 201, placed.text
    window = {"starts_from": "2026-11-09T00:00:00Z", "starts_to": "2026-11-25T00:00:00Z"}
    assert (await client.get(f"/api/v1/tasks/{task_id}/occurrences", params=window)).json() == []
    cleared = await client.delete(f"/api/v1/tasks/{task_id}/calendar")
    assert cleared.status_code == 204, cleared.text
    assert (await client.get(f"/api/v1/tasks/{task_id}/blocks")).json() == []
    assert (await client.get("/api/v1/task-blocks", params=window)).json() == []
    assert (await client.get(f"/api/v1/tasks/{task_id}/occurrences", params=window)).json() == []
    listed_tasks = (await client.get("/api/v1/tasks")).json()
    saved = next(item for item in listed_tasks if item["id"] == task_id)
    assert saved["title"] == "Серия"
    assert saved["rrule"] is None


async def test_removing_one_block_keeps_the_task_and_the_other(client: AsyncClient) -> None:
    await register(client, "sessions@example.com")
    task_id = await task(client, "Две сессии", duration_minutes=30)
    first = await client.post(
        f"/api/v1/tasks/{task_id}/blocks",
        json={"starts_at": "2026-11-12T07:00:00Z"},
    )
    second = await client.post(
        f"/api/v1/tasks/{task_id}/blocks",
        json={"starts_at": "2026-11-13T09:00:00Z"},
    )
    assert first.status_code == 201
    assert second.status_code == 201
    removed = await client.delete(f"/api/v1/task-blocks/{first.json()['id']}")
    assert removed.status_code == 204
    left = await client.get(f"/api/v1/tasks/{task_id}/blocks")
    assert [item["id"] for item in left.json()] == [second.json()["id"]]
    titles = [item["title"] for item in (await client.get("/api/v1/tasks")).json()]
    assert titles == ["Две сессии"]


async def test_completion_belongs_to_the_task(client: AsyncClient) -> None:
    await register(client, "done@example.com")
    task_id = await task(client, "Закрыть", duration_minutes=30)
    await client.post(
        f"/api/v1/tasks/{task_id}/blocks", json={"starts_at": "2026-11-12T07:00:00Z"}
    )
    await client.post(
        f"/api/v1/tasks/{task_id}/blocks", json={"starts_at": "2026-11-12T10:00:00Z"}
    )
    patched = await client.patch(f"/api/v1/tasks/{task_id}", json={"status": "done"})
    assert patched.status_code == 200
    listed = await grid(client)
    assert [item["status"] for item in listed.json()] == ["done", "done"]


async def test_moving_the_due_date_shifts_every_block(client: AsyncClient) -> None:
    await register(client, "shift@example.com")
    task_id = await task(client, "Перенос", due_at="2026-11-12T00:00:00Z", duration_minutes=30)
    await client.post(
        f"/api/v1/tasks/{task_id}/blocks", json={"starts_at": "2026-11-12T07:15:00Z"}
    )
    await client.post(
        f"/api/v1/tasks/{task_id}/blocks", json={"starts_at": "2026-11-14T12:00:00Z"}
    )
    patched = await client.patch(
        f"/api/v1/tasks/{task_id}",
        json={"due_at": "2026-11-13T00:00:00Z", "deadline": "2026-11-20T00:00:00Z"},
    )
    assert patched.status_code == 200
    assert patched.json()["deadline"].startswith("2026-11-20")
    listed = await grid(client)
    assert listed.json()[0]["deadline"].startswith("2026-11-20")
    starts = sorted(item["starts_at"] for item in listed.json())
    assert starts[0].startswith("2026-11-13T07:15:00")
    assert starts[1].startswith("2026-11-15T12:00:00")


async def test_setting_a_due_date_does_not_move_blocks(client: AsyncClient) -> None:
    await register(client, "firstdate@example.com")
    task_id = await task(client, "Без даты", duration_minutes=30)
    await client.post(
        f"/api/v1/tasks/{task_id}/blocks", json={"starts_at": "2026-11-12T07:00:00Z"}
    )
    patched = await client.patch(
        f"/api/v1/tasks/{task_id}", json={"due_at": "2026-11-18T00:00:00Z"}
    )
    assert patched.status_code == 200
    listed = await grid(client)
    assert listed.json()[0]["starts_at"].startswith("2026-11-12T07:00:00")


async def test_duplicate_copies_duration_and_not_the_blocks(client: AsyncClient) -> None:
    await register(client, "copyblock@example.com")
    task_id = await task(client, "Оригинал", duration_minutes=40)
    await client.post(
        f"/api/v1/tasks/{task_id}/blocks", json={"starts_at": "2026-11-12T07:00:00Z"}
    )
    copy = await client.post(f"/api/v1/tasks/{task_id}/duplicate")
    assert copy.status_code == 201
    assert copy.json()["duration_minutes"] == 40
    own = await client.get(f"/api/v1/tasks/{copy.json()['id']}/blocks")
    assert own.json() == []


async def test_another_account_cannot_place_or_remove_a_block(client: AsyncClient) -> None:
    await register(client, "blockowner@example.com")
    task_id = await task(client, "Личное", duration_minutes=30)
    placed = await client.post(
        f"/api/v1/tasks/{task_id}/blocks", json={"starts_at": "2026-11-12T07:00:00Z"}
    )
    block_id = placed.json()["id"]
    await register(client, "blockother@example.com")
    foreign = await client.delete(f"/api/v1/task-blocks/{block_id}")
    assert foreign.status_code == 404
    missed = await client.post(
        f"/api/v1/tasks/{task_id}/blocks", json={"starts_at": "2026-11-12T08:00:00Z"}
    )
    assert missed.status_code == 404
    logged = await client.post(
        "/api/v1/auth/login",
        json={"email": "blockowner@example.com", "password": "password10"},
    )
    assert logged.status_code == 200
    left = await client.get(f"/api/v1/tasks/{task_id}/blocks")
    assert [item["id"] for item in left.json()] == [block_id]


async def test_task_block_keeps_its_own_buffer(client: AsyncClient) -> None:
    await register(client, "block-buffer@example.com")
    task_id = await task(client, "Буфер", duration_minutes=30)
    placed = await client.post(
        f"/api/v1/tasks/{task_id}/blocks",
        json={"starts_at": "2026-11-12T07:00:00Z"},
    )
    assert placed.status_code == 201, placed.text
    assert placed.json()["buffer_before_minutes"] is None
    assert placed.json()["buffer_after_minutes"] is None
    block_id = placed.json()["id"]
    saved = await client.patch(
        f"/api/v1/task-blocks/{block_id}",
        json={
            "starts_at": "2026-11-12T07:00:00Z",
            "ends_at": "2026-11-12T07:30:00Z",
            "buffer_before_minutes": 10,
            "buffer_after_minutes": 15,
        },
    )
    assert saved.status_code == 200, saved.text
    assert saved.json()["buffer_before_minutes"] == 10
    assert saved.json()["buffer_after_minutes"] == 15
    moved = await client.patch(
        f"/api/v1/task-blocks/{block_id}",
        json={"starts_at": "2026-11-12T08:00:00Z"},
    )
    assert moved.status_code == 200, moved.text
    assert moved.json()["buffer_before_minutes"] == 10
    assert moved.json()["buffer_after_minutes"] == 15
    assert moved.json()["starts_at"].startswith("2026-11-12T08:00:00")
    rejected = await client.patch(
        f"/api/v1/task-blocks/{block_id}",
        json={
            "starts_at": "2026-11-12T08:00:00Z",
            "buffer_before_minutes": 7,
        },
    )
    assert rejected.status_code == 422
    cleared = await client.patch(
        f"/api/v1/task-blocks/{block_id}",
        json={
            "starts_at": "2026-11-12T08:00:00Z",
            "ends_at": "2026-11-12T08:30:00Z",
            "buffer_before_minutes": None,
            "buffer_after_minutes": None,
        },
    )
    assert cleared.status_code == 200, cleared.text
    assert cleared.json()["buffer_before_minutes"] is None
    assert cleared.json()["buffer_after_minutes"] is None


async def test_deleted_task_leaves_the_grid(client: AsyncClient) -> None:
    await register(client, "gone@example.com")
    task_id = await task(client, "Удалить", duration_minutes=30)
    await client.post(
        f"/api/v1/tasks/{task_id}/blocks", json={"starts_at": "2026-11-12T07:00:00Z"}
    )
    removed = await client.delete(f"/api/v1/tasks/{task_id}")
    assert removed.status_code == 204
    listed = await grid(client)
    assert listed.json() == []
