from httpx import AsyncClient


async def register(client: AsyncClient, email: str) -> None:
    response = await client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": "password10", "timezone": "Europe/Moscow"},
    )
    assert response.status_code == 201, response.text


async def test_task_is_created_listed_and_hidden_from_notes(client: AsyncClient) -> None:
    await register(client, "tasks@example.com")
    created = await client.post("/api/v1/tasks", json={"title": "Позвонить"})
    assert created.status_code == 201, created.text
    body = created.json()
    assert body["status"] == "todo"
    assert body["priority"] == 3
    assert body["on_calendar"] is False
    notes = await client.post("/api/v1/notes", json={"title": "Мысль", "body": "текст"})
    assert notes.status_code == 201
    listed = await client.get("/api/v1/tasks")
    assert listed.status_code == 200
    assert [item["title"] for item in listed.json()] == ["Позвонить"]
    note_list = await client.get("/api/v1/notes")
    assert [item["title"] for item in note_list.json()] == ["Мысль"]


async def test_board_order_follows_the_given_ids_and_a_copy_has_none(client: AsyncClient) -> None:
    await register(client, "order@example.com")
    first = (await client.post("/api/v1/tasks", json={"title": "Первая"})).json()
    second = (await client.post("/api/v1/tasks", json={"title": "Вторая"})).json()
    assert first["board_order"] is None
    ordered = await client.put("/api/v1/tasks/order", json={"ids": [second["id"], first["id"]]})
    assert ordered.status_code == 204, ordered.text
    rows = (await client.get("/api/v1/tasks")).json()
    listed = {item["id"]: item["board_order"] for item in rows}
    assert listed[second["id"]] == 0
    assert listed[first["id"]] == 1
    copy = await client.post(f"/api/v1/tasks/{first['id']}/duplicate")
    assert copy.status_code == 201
    assert copy.json()["board_order"] is None
    skipped = await client.put(
        "/api/v1/tasks/order",
        json={"ids": ["00000000-0000-0000-0000-000000000000", second["id"]]},
    )
    assert skipped.status_code == 204, skipped.text
    fresh = (await client.get("/api/v1/tasks")).json()
    again = {item["id"]: item["board_order"] for item in fresh}
    assert again[second["id"]] == 0
    assert again[first["id"]] == 1


async def test_duplicate_is_a_new_task_and_delete_hides_it(client: AsyncClient) -> None:
    await register(client, "copy@example.com")
    created = await client.post("/api/v1/tasks", json={"title": "Черновик", "priority": 1})
    task_id = created.json()["id"]
    copy = await client.post(f"/api/v1/tasks/{task_id}/duplicate")
    assert copy.status_code == 201
    assert copy.json()["id"] != task_id
    assert copy.json()["title"] == "Черновик"
    assert copy.json()["priority"] == 1
    removed = await client.delete(f"/api/v1/tasks/{task_id}")
    assert removed.status_code == 204
    titles = [item["title"] for item in (await client.get("/api/v1/tasks")).json()]
    assert titles == ["Черновик"]
    assert (await client.get("/api/v1/tasks")).json()[0]["id"] == copy.json()["id"]


async def test_low_priority_is_stored_below_ordinary(client: AsyncClient) -> None:
    await register(client, "low@example.com")
    created = await client.post("/api/v1/tasks", json={"title": "Потом", "priority": 4})
    assert created.status_code == 201, created.text
    assert created.json()["priority"] == 4
    rejected = await client.post("/api/v1/tasks", json={"title": "Чужой", "priority": 5})
    assert rejected.status_code == 422


async def test_due_and_deadline_change_independently(client: AsyncClient) -> None:
    await register(client, "dates@example.com")
    created = await client.post(
        "/api/v1/tasks",
        json={
            "title": "Срок",
            "due_at": "2026-11-12T00:00:00Z",
            "deadline": "2026-11-20T00:00:00Z",
        },
    )
    task_id = created.json()["id"]
    patched = await client.patch(
        f"/api/v1/tasks/{task_id}", json={"due_at": "2026-11-13T00:00:00Z"}
    )
    assert patched.status_code == 200
    assert patched.json()["due_at"].startswith("2026-11-13")
    assert patched.json()["deadline"].startswith("2026-11-20")


async def test_project_and_labels_stay_on_the_owner(client: AsyncClient) -> None:
    await register(client, "org@example.com")
    project = await client.post("/api/v1/projects", json={"title": "Работа", "area": "Работа"})
    label = await client.post("/api/v1/labels", json={"name": "@звонок"})
    assert project.status_code == 201
    assert label.status_code == 201
    created = await client.post(
        "/api/v1/tasks",
        json={
            "title": "Созвон",
            "project_id": project.json()["id"],
            "label_ids": [label.json()["id"]],
            "links": ["siyuan://note"],
        },
    )
    assert created.status_code == 201
    assert created.json()["project_title"] == "Работа"
    assert created.json()["label_ids"] == [label.json()["id"]]
    assert created.json()["links"] == ["siyuan://note"]
    assert created.json()["siyuan_url"] is None
    cleared = await client.patch(f"/api/v1/tasks/{created.json()['id']}", json={"links": []})
    assert cleared.json()["links"] == []
    await client.delete(f"/api/v1/projects/{project.json()['id']}")
    listed = await client.get("/api/v1/tasks")
    assert listed.json()[0]["project_id"] is None
    await client.post("/api/v1/auth/logout")
    await register(client, "other@example.com")
    foreign = await client.get("/api/v1/tasks")
    assert foreign.json() == []
    missing = await client.patch(f"/api/v1/tasks/{created.json()['id']}", json={"title": "Чужое"})
    assert missing.status_code == 404


async def test_completion_sets_done_and_note_can_be_edited(client: AsyncClient) -> None:
    await register(client, "done@example.com")
    created = await client.post("/api/v1/tasks", json={"title": "Сделать"})
    task_id = created.json()["id"]
    done = await client.patch(f"/api/v1/tasks/{task_id}", json={"status": "done"})
    assert done.json()["status"] == "done"
    note = await client.post("/api/v1/notes", json={"title": "Заметка", "body": "было"})
    note_id = note.json()["id"]
    edited = await client.patch(
        f"/api/v1/notes/{note_id}", json={"body": "стало", "title": "Новое"}
    )
    assert edited.status_code == 200
    assert edited.json()["body"] == "стало"
    assert (await client.delete(f"/api/v1/notes/{note_id}")).status_code == 204
    assert (await client.get("/api/v1/notes")).json() == []


async def test_same_label_name_is_rejected(client: AsyncClient) -> None:
    await register(client, "labels@example.com")
    assert (await client.post("/api/v1/labels", json={"name": "@дом"})).status_code == 201
    again = await client.post("/api/v1/labels", json={"name": "@дом"})
    assert again.status_code == 409
    assert again.json()["message"] == "Такая метка уже есть"
