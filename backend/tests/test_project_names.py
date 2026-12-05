from httpx import AsyncClient


async def register(client: AsyncClient, email: str) -> None:
    response = await client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": "password10", "timezone": "Europe/Moscow"},
    )
    assert response.status_code == 201, response.text


async def test_projects_are_listed_alphabetically_and_a_card_keeps_one(client: AsyncClient) -> None:
    await register(client, "projects-alpha@example.com")
    for title in ("Яблоко", "арбуз", "Дом"):
        created = await client.post("/api/v1/projects", json={"title": title, "area": None})
        assert created.status_code == 201, created.text
    listed = await client.get("/api/v1/projects")
    assert [row["title"] for row in listed.json()] == ["арбуз", "Дом", "Яблоко"]

    house = next(row for row in listed.json() if row["title"] == "Дом")
    task = await client.post("/api/v1/tasks", json={"title": "Собрать", "project_name": "дом"})
    assert task.status_code == 201, task.text
    assert task.json()["project_id"] == house["id"]
    assert task.json()["project_title"] == "Дом"

    other = await client.post("/api/v1/projects", json={"title": "Другая", "area": None})
    replaced = await client.patch(
        f"/api/v1/tasks/{task.json()['id']}",
        json={"project_id": other.json()["id"], "project_name": "Переезд"},
    )
    assert replaced.status_code == 200, replaced.text
    assert replaced.json()["project_title"] == "Переезд"
    assert replaced.json()["project_id"] != other.json()["id"]

    note = await client.post("/api/v1/notes", json={"title": "Список", "project_name": "Переезд"})
    assert note.status_code == 201, note.text
    assert note.json()["project_id"] == replaced.json()["project_id"]
    event = await client.post(
        "/api/v1/events",
        json={
            "title": "Смотр",
            "starts_at": "2026-11-13T10:00:00Z",
            "ends_at": "2026-11-13T11:00:00Z",
            "project_name": "переезд",
        },
    )
    assert event.status_code == 201, event.text
    assert event.json()["project_id"] == replaced.json()["project_id"]
    assert event.json()["project_title"] == "Переезд"

    cleared = await client.patch(f"/api/v1/tasks/{task.json()['id']}", json={"project_name": "  "})
    assert cleared.status_code == 200, cleared.text
    assert cleared.json()["project_id"] is None
    names = [row["title"] for row in (await client.get("/api/v1/projects")).json()]
    assert names == ["арбуз", "Дом", "Другая", "Переезд", "Яблоко"]


async def test_a_project_is_renamed_counted_and_removed(client: AsyncClient) -> None:
    await register(client, "projects-edit@example.com")
    created = await client.post("/api/v1/projects", json={"title": "Дом", "area": None})
    assert created.status_code == 201, created.text
    project_id = created.json()["id"]
    task = await client.post("/api/v1/tasks", json={"title": "Полка", "project_id": project_id})
    note = await client.post("/api/v1/notes", json={"title": "Список", "project_id": project_id})
    assert task.status_code == 201 and note.status_code == 201
    listed = await client.get("/api/v1/projects")
    assert listed.json()[0]["links"] == 2

    renamed = await client.patch(f"/api/v1/projects/{project_id}", json={"title": "Квартира"})
    assert renamed.status_code == 200, renamed.text
    assert renamed.json()["title"] == "Квартира"
    assert renamed.json()["links"] == 2
    tasks = await client.get("/api/v1/tasks")
    again = next(row for row in tasks.json() if row["id"] == task.json()["id"])
    assert again["project_title"] == "Квартира"

    other = await client.post("/api/v1/projects", json={"title": "Дача", "area": None})
    clash = await client.patch(f"/api/v1/projects/{project_id}", json={"title": "дача"})
    assert clash.status_code == 409
    assert clash.json()["code"] == "project_taken"
    empty = await client.patch(f"/api/v1/projects/{project_id}", json={"title": "  "})
    assert empty.status_code == 422

    removed = await client.delete(f"/api/v1/projects/{other.json()['id']}")
    assert removed.status_code == 204
    kept = next(
        row for row in (await client.get("/api/v1/tasks")).json() if row["id"] == task.json()["id"]
    )
    assert kept["project_id"] == project_id
    gone = await client.delete(f"/api/v1/projects/{project_id}")
    assert gone.status_code == 204
    detached = next(
        row for row in (await client.get("/api/v1/tasks")).json() if row["id"] == task.json()["id"]
    )
    assert detached["project_id"] is None


async def test_project_longer_than_two_hundred_characters_is_rejected(client: AsyncClient) -> None:
    await register(client, "projects-long@example.com")
    response = await client.post(
        "/api/v1/tasks", json={"title": "Длинная", "project_name": "а" * 201}
    )
    assert response.status_code == 422
    assert response.json()["code"] == "invalid_project"
