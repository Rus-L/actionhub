from httpx import AsyncClient

from tests.test_work import register


async def test_a_task_repeat_is_not_painted_as_virtual_occurrences(client: AsyncClient) -> None:
    await register(client, "series@example.com")
    created = await client.post(
        "/api/v1/tasks",
        json={"title": "Пятёрка", "rrule": "FREQ=WEEKLY;BYDAY=TU;BYHOUR=16;BYMINUTE=0"},
    )
    assert created.status_code == 201, created.text
    task_id = created.json()["id"]
    listed = await client.get(
        f"/api/v1/tasks/{task_id}/occurrences",
        params={"starts_from": "2026-11-09T00:00:00Z", "starts_to": "2026-11-25T00:00:00Z"},
    )
    assert listed.status_code == 200, listed.text
    assert listed.json() == []
    refused = await client.patch(
        f"/api/v1/tasks/{task_id}",
        json={"rrule": "FREQ=WEEKLY;BYDAY=TU;BYHOUR=16;BYMINUTE=0"},
    )
    assert refused.status_code == 422
