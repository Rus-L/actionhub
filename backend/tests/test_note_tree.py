from httpx import AsyncClient

from tests.test_work import register


async def test_note_nests_under_another_and_refuses_a_cycle(client: AsyncClient) -> None:
    await register(client, "tree@example.com")
    root = (await client.post("/api/v1/notes", json={"title": "Хобби", "body": ""})).json()
    child = (
        await client.post(
            "/api/v1/notes",
            json={"title": "Дайвинг", "body": "", "parent_id": root["id"]},
        )
    ).json()
    assert child["parent_id"] == root["id"]
    nested = (
        await client.post(
            "/api/v1/notes",
            json={"title": "Египет", "body": "", "parent_id": child["id"]},
        )
    ).json()
    listed = {row["id"]: row["parent_id"] for row in (await client.get("/api/v1/notes")).json()}
    assert listed[child["id"]] == root["id"]
    assert listed[nested["id"]] == child["id"]
    assert listed[root["id"]] is None

    cycle = await client.patch(f"/api/v1/notes/{root['id']}", json={"parent_id": nested["id"]})
    assert cycle.status_code == 422
    itself = await client.patch(f"/api/v1/notes/{child['id']}", json={"parent_id": child["id"]})
    assert itself.status_code == 422
    missing = await client.post(
        "/api/v1/notes",
        json={"title": "Чужая", "body": "", "parent_id": "00000000-0000-0000-0000-000000000000"},
    )
    assert missing.status_code == 404


async def test_deleting_a_parent_lifts_its_children(client: AsyncClient) -> None:
    await register(client, "lift@example.com")
    root = (await client.post("/api/v1/notes", json={"title": "IT", "body": ""})).json()
    child = (
        await client.post(
            "/api/v1/notes",
            json={"title": "Linux", "body": "", "parent_id": root["id"]},
        )
    ).json()
    leaf = (
        await client.post(
            "/api/v1/notes",
            json={"title": "Сеть", "body": "", "parent_id": child["id"]},
        )
    ).json()
    assert (await client.delete(f"/api/v1/notes/{child['id']}")).status_code == 204
    listed = {row["id"]: row["parent_id"] for row in (await client.get("/api/v1/notes")).json()}
    assert child["id"] not in listed
    assert listed[leaf["id"]] == root["id"]
    assert (await client.delete(f"/api/v1/notes/{root['id']}")).status_code == 204
    left = {row["id"]: row["parent_id"] for row in (await client.get("/api/v1/notes")).json()}
    assert left[leaf["id"]] is None
