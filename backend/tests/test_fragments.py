from httpx import AsyncClient

from tests.test_work import register


async def test_subtask_is_one_level_and_survives_parent_delete(client: AsyncClient) -> None:
    await register(client, "sub@example.com")
    parent = (await client.post("/api/v1/tasks", json={"title": "Родитель"})).json()
    child = (
        await client.post("/api/v1/tasks", json={"title": "Шаг", "parent_id": parent["id"]})
    ).json()
    assert child["parent_id"] == parent["id"]
    deeper = await client.post(
        "/api/v1/tasks", json={"title": "Глубже", "parent_id": child["id"]}
    )
    assert deeper.status_code == 422
    self = await client.patch(f"/api/v1/tasks/{parent['id']}", json={"parent_id": parent["id"]})
    assert self.status_code == 422
    await client.delete(f"/api/v1/tasks/{parent['id']}")
    left = (await client.get("/api/v1/tasks")).json()
    assert left[0]["id"] == child["id"]
    assert left[0]["parent_id"] is None


async def test_fragment_link_is_obsidian_and_leaves_with_the_task(client: AsyncClient) -> None:
    await register(client, "frag@example.com")
    task = (await client.post("/api/v1/tasks", json={"title": "Сделать"})).json()
    body = f"см [[{task['id']}#^ab12cd|важная мысль]] дальше"
    note = (
        await client.post("/api/v1/notes", json={"title": "Конспект", "body": body})
    ).json()
    assert "[[Сделать" not in note["body"]
    tasks = (await client.get("/api/v1/tasks")).json()
    assert tasks[0]["fragment"]["wikilink"] == "[[Конспект#^ab12cd]]"
    assert tasks[0]["fragment"]["note_id"] == note["id"]
    await client.delete(f"/api/v1/tasks/{task['id']}")
    notes = (await client.get("/api/v1/notes")).json()
    assert notes[0]["body"] == "см важная мысль дальше"
