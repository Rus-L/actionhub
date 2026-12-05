from httpx import AsyncClient

from tests.test_work import register


async def test_event_buffer_is_stored_and_rejects_a_bad_step(client: AsyncClient) -> None:
    await register(client, "event-buffer@example.com")
    created = await client.post(
        "/api/v1/events",
        json={
            "title": "Встреча",
            "starts_at": "2026-11-10T13:00:00Z",
            "ends_at": "2026-11-10T14:00:00Z",
            "buffer_before_minutes": 15,
            "buffer_after_minutes": 10,
        },
    )
    assert created.status_code == 201, created.text
    assert created.json()["buffer_before_minutes"] == 15
    assert created.json()["buffer_after_minutes"] == 10
    rejected = await client.post(
        "/api/v1/events",
        json={
            "title": "Встреча",
            "starts_at": "2026-11-10T15:00:00Z",
            "ends_at": "2026-11-10T16:00:00Z",
            "buffer_before_minutes": 7,
        },
    )
    assert rejected.status_code == 422, rejected.text


async def test_one_occurrence_can_override_the_series_buffer(client: AsyncClient) -> None:
    await register(client, "event-buffer-series@example.com")
    created = await client.post(
        "/api/v1/events",
        json={
            "title": "Планёрка",
            "starts_at": "2026-11-10T13:00:00Z",
            "ends_at": "2026-11-10T14:00:00Z",
            "rrule": "FREQ=WEEKLY;BYDAY=TU;BYHOUR=16;BYMINUTE=0",
            "buffer_before_minutes": 15,
            "buffer_after_minutes": 10,
        },
    )
    assert created.status_code == 201, created.text
    event_id = created.json()["id"]
    listed = await client.get(
        f"/api/v1/events/{event_id}/occurrences",
        params={"starts_from": "2026-11-09T00:00:00Z", "starts_to": "2026-11-25T00:00:00Z"},
    )
    assert listed.status_code == 200, listed.text
    first, second = listed.json()[0], listed.json()[1]
    assert first["buffer_before_minutes"] == 15
    assert second["series_buffer_after_minutes"] == 10
    changed = await client.post(
        f"/api/v1/events/{event_id}/occurrences/buffer",
        json={
            "original_starts_at": first["original_starts_at"],
            "buffer_before_minutes": 20,
            "buffer_after_minutes": None,
        },
    )
    assert changed.status_code == 204, changed.text
    refreshed = await client.get(
        f"/api/v1/events/{event_id}/occurrences",
        params={"starts_from": "2026-11-09T00:00:00Z", "starts_to": "2026-11-25T00:00:00Z"},
    )
    rows = refreshed.json()
    assert rows[0]["buffer_before_minutes"] == 20
    assert rows[0]["buffer_after_minutes"] is None
    assert rows[1]["buffer_before_minutes"] == 15
    assert rows[1]["buffer_after_minutes"] == 10
    restored = await client.post(
        f"/api/v1/events/{event_id}/occurrences/buffer",
        json={
            "original_starts_at": first["original_starts_at"],
            "buffer_before_minutes": 15,
            "buffer_after_minutes": 10,
        },
    )
    assert restored.status_code == 204, restored.text
    again = await client.get(
        f"/api/v1/events/{event_id}/occurrences",
        params={"starts_from": "2026-11-09T00:00:00Z", "starts_to": "2026-11-25T00:00:00Z"},
    )
    assert again.json()[0]["buffer_before_minutes"] == 15
    assert again.json()[0]["buffer_after_minutes"] == 10
