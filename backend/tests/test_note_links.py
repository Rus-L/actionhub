from httpx import AsyncClient

from tests.test_work import register


async def test_note_links_task_and_event_and_drops_with_either_side(client: AsyncClient) -> None:
    await register(client, "links@example.com")
    task = (await client.post("/api/v1/tasks", json={"title": "Сделать"})).json()
    note = (await client.post("/api/v1/notes", json={"title": "Конспект", "body": ""})).json()
    event = (
        await client.post(
            "/api/v1/events",
            json={
                "title": "Встреча",
                "starts_at": "2026-11-20T09:00:00Z",
                "ends_at": "2026-11-20T10:00:00Z",
            },
        )
    ).json()

    linked = await client.post(
        "/api/v1/note-links",
        json={"note_id": note["id"], "object_id": task["id"]},
    )
    assert linked.status_code == 200, linked.text
    again = await client.post(
        "/api/v1/note-links",
        json={"note_id": note["id"], "object_id": task["id"]},
    )
    assert again.status_code == 200

    choices = await client.get("/api/v1/note-links/choices", params={"side": "notes"})
    assert choices.status_code == 200
    assert choices.json() == [{"id": note["id"], "title": "Конспект", "type": "note", "starts_at": None}]

    tasks = (await client.get("/api/v1/tasks")).json()
    assert tasks[0]["notes"] == [{"id": note["id"], "title": "Конспект"}]
    notes = (await client.get("/api/v1/notes")).json()
    assert notes[0]["related"] == [
        {"id": task["id"], "title": "Сделать", "type": "task", "starts_at": None}
    ]

    meeting = await client.post(
        "/api/v1/note-links",
        json={"note_id": note["id"], "object_id": event["id"]},
    )
    assert meeting.status_code == 200
    assert meeting.json()["starts_at"].startswith("2026-11-20")
    related = (await client.get("/api/v1/notes")).json()[0]["related"]
    assert {item["type"] for item in related} == {"task", "event"}

    removed = await client.delete(f"/api/v1/note-links/{note['id']}/{task['id']}")
    assert removed.status_code == 204
    assert (await client.get("/api/v1/tasks")).json()[0]["notes"] == []

    await client.delete(f"/api/v1/events/{event['id']}")
    assert (await client.get("/api/v1/notes")).json()[0]["related"] == []

    foreign = await client.post(
        "/api/v1/note-links",
        json={"note_id": note["id"], "object_id": note["id"]},
    )
    assert foreign.status_code == 404


async def test_note_link_stops_at_twenty(client: AsyncClient) -> None:
    await register(client, "many-links@example.com")
    task = (await client.post("/api/v1/tasks", json={"title": "Пачка"})).json()
    for index in range(20):
        note = (
            await client.post("/api/v1/notes", json={"title": f"Заметка {index}", "body": ""})
        ).json()
        linked = await client.post(
            "/api/v1/note-links",
            json={"note_id": note["id"], "object_id": task["id"]},
        )
        assert linked.status_code == 200, linked.text
    extra = (await client.post("/api/v1/notes", json={"title": "Лишняя", "body": ""})).json()
    denied = await client.post(
        "/api/v1/note-links",
        json={"note_id": extra["id"], "object_id": task["id"]},
    )
    assert denied.status_code == 422
