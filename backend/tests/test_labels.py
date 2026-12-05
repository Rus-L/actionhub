from httpx import AsyncClient


async def register(client: AsyncClient, email: str) -> None:
    response = await client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": "password10", "timezone": "Europe/Moscow"},
    )
    assert response.status_code == 201, response.text


async def test_labels_are_ordered_by_how_many_cards_use_them(client: AsyncClient) -> None:
    await register(client, "labels-count@example.com")
    task = await client.post(
        "/api/v1/tasks",
        json={"title": "Дом", "label_names": ["дом", "Дом", "работа"]},
    )
    assert task.status_code == 201, task.text
    note = await client.post("/api/v1/notes", json={"title": "Заметка", "label_names": ["работа"]})
    assert note.status_code == 201, note.text
    event = await client.post(
        "/api/v1/events",
        json={
            "title": "Встреча",
            "starts_at": "2026-11-13T10:00:00Z",
            "ends_at": "2026-11-13T11:00:00Z",
            "label_names": ["работа", "срочно"],
        },
    )
    assert event.status_code == 201, event.text
    assert event.json()["label_ids"]
    listed = await client.get("/api/v1/labels")
    assert listed.status_code == 200
    rows = listed.json()
    assert [(row["name"], row["uses"]) for row in rows] == [
        ("работа", 3),
        ("дом", 1),
        ("срочно", 1),
    ]
    cleared = await client.patch(f"/api/v1/tasks/{task.json()['id']}", json={"label_names": []})
    assert cleared.status_code == 200
    assert cleared.json()["label_ids"] == []
    again = await client.get("/api/v1/labels")
    assert [(row["name"], row["uses"]) for row in again.json()] == [
        ("работа", 2),
        ("срочно", 1),
        ("дом", 0),
    ]


async def test_a_label_is_renamed_painted_and_removed(client: AsyncClient) -> None:
    await register(client, "labels-color@example.com")
    created = await client.post("/api/v1/labels", json={"name": "дом"})
    assert created.status_code == 201, created.text
    assert created.json()["color"] is None
    label_id = created.json()["id"]
    pale = await client.patch(f"/api/v1/labels/{label_id}", json={"name": "дом", "color": "gray"})
    assert pale.status_code == 422
    painted = await client.patch(
        f"/api/v1/labels/{label_id}", json={"name": "Дом", "color": "orange"}
    )
    assert painted.status_code == 200, painted.text
    assert painted.json()["name"] == "Дом"
    assert painted.json()["color"] == "orange"
    listed = await client.get("/api/v1/labels")
    assert listed.json()[0]["color"] == "orange"
    taken = await client.post("/api/v1/labels", json={"name": "работа"})
    assert taken.status_code == 201, taken.text
    clash = await client.patch(
        f"/api/v1/labels/{label_id}", json={"name": "работа", "color": "orange"}
    )
    assert clash.status_code == 409
    removed = await client.delete(f"/api/v1/labels/{label_id}")
    assert removed.status_code == 204
    left = await client.get("/api/v1/labels")
    assert [row["name"] for row in left.json()] == ["работа"]


async def test_label_longer_than_eighty_characters_is_rejected(client: AsyncClient) -> None:
    await register(client, "labels-long@example.com")
    created = await client.post(
        "/api/v1/tasks",
        json={"title": "Длинная", "label_names": ["а" * 81]},
    )
    assert created.status_code == 422
    assert created.json()["code"] == "invalid_label"
