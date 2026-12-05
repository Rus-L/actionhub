from datetime import datetime, timedelta

from httpx import AsyncClient

from tests.test_work import register


async def test_moving_one_event_keeps_the_weekly_rule(client: AsyncClient) -> None:
    await register(client, "event-series@example.com")
    created = await client.post(
        "/api/v1/events",
        json={
            "title": "Планёрка",
            "starts_at": "2026-11-10T13:00:00Z",
            "ends_at": "2026-11-10T14:00:00Z",
            "rrule": "FREQ=WEEKLY;BYDAY=TU;BYHOUR=16;BYMINUTE=0",
        },
    )
    assert created.status_code == 201, created.text
    event_id = created.json()["id"]
    rule = created.json()["rrule"]
    listed = await client.get(
        f"/api/v1/events/{event_id}/occurrences",
        params={"starts_from": "2026-11-09T00:00:00Z", "starts_to": "2026-11-25T00:00:00Z"},
    )
    assert listed.status_code == 200, listed.text
    first, second = listed.json()[0], listed.json()[1]
    assert first["starts_at"].startswith("2026-11-10T13:00:00")
    assert first["ends_at"].startswith("2026-11-10T14:00:00")
    moved = await client.post(
        f"/api/v1/events/{event_id}/occurrences/move",
        json={
            "original_starts_at": first["original_starts_at"],
            "starts_at": "2026-11-10T15:00:00Z",
        },
    )
    assert moved.status_code == 200, moved.text
    assert moved.json()["starts_at"].startswith("2026-11-10T15:00:00")
    assert moved.json()["ends_at"].startswith("2026-11-10T16:00:00")
    assert moved.json()["rrule"] == rule
    refreshed = await client.get(
        f"/api/v1/events/{event_id}/occurrences",
        params={"starts_from": "2026-11-09T00:00:00Z", "starts_to": "2026-11-25T00:00:00Z"},
    )
    starts = [item["starts_at"] for item in refreshed.json()]
    assert starts[0].startswith("2026-11-10T15:00:00")
    assert starts[1].startswith(second["starts_at"][:19])
    stored = await client.get(
        "/api/v1/events",
        params={"starts_from": "2026-11-10T00:00:00Z", "starts_to": "2026-11-11T00:00:00Z"},
    )
    assert stored.json()[0]["rrule"] == rule
    assert stored.json()[0]["starts_at"].startswith("2026-11-10T13:00:00")
    assert stored.json()[0]["first_on"] == "2026-11-10"


async def test_series_hides_occurrences_before_the_first_date(client: AsyncClient) -> None:
    await register(client, "event-first@example.com")
    created = await client.post(
        "/api/v1/events",
        json={
            "title": "Планёрка",
            "starts_at": "2026-11-10T13:00:00Z",
            "ends_at": "2026-11-10T14:00:00Z",
            "rrule": "FREQ=WEEKLY;BYDAY=TU;BYHOUR=16;BYMINUTE=0",
        },
    )
    assert created.status_code == 201, created.text
    assert created.json()["first_on"] == "2026-11-10"
    event_id = created.json()["id"]
    listed = await client.get(
        f"/api/v1/events/{event_id}/occurrences",
        params={"starts_from": "2020-01-01T00:00:00Z", "starts_to": "2026-11-25T00:00:00Z"},
    )
    assert listed.status_code == 200, listed.text
    assert listed.json()[0]["starts_at"].startswith("2026-11-10T13:00:00")
    shifted = await client.patch(
        f"/api/v1/events/{event_id}",
        json={
            "starts_at": "2026-11-17T12:00:00Z",
            "ends_at": "2026-11-17T13:00:00Z",
            "rrule": "FREQ=WEEKLY;BYDAY=TU;BYHOUR=15;BYMINUTE=0",
        },
    )
    assert shifted.status_code == 200, shifted.text
    assert shifted.json()["first_on"] == "2026-11-10"
    assert shifted.json()["starts_at"].startswith("2026-11-17T12:00:00")


async def test_a_new_monthly_day_starts_from_the_first_of_that_month(client: AsyncClient) -> None:
    await register(client, "event-month-day@example.com")
    created = await client.post(
        "/api/v1/events",
        json={
            "title": "Планёрка",
            "starts_at": "2026-11-15T13:00:00Z",
            "ends_at": "2026-11-15T14:00:00Z",
            "rrule": "FREQ=MONTHLY;BYMONTHDAY=15;BYHOUR=16;BYMINUTE=0",
        },
    )
    assert created.status_code == 201, created.text
    assert created.json()["first_on"] == "2026-11-15"
    event_id = created.json()["id"]
    window = {"starts_from": "2026-09-01T00:00:00Z", "starts_to": "2026-12-20T00:00:00Z"}
    shifted = await client.patch(
        f"/api/v1/events/{event_id}",
        json={"rrule": "FREQ=MONTHLY;BYMONTHDAY=10;BYHOUR=16;BYMINUTE=0"},
    )
    assert shifted.status_code == 200, shifted.text
    assert shifted.json()["first_on"] == "2026-11-01"
    listed = await client.get(f"/api/v1/events/{event_id}/occurrences", params=window)
    assert listed.status_code == 200, listed.text
    starts = [item["starts_at"] for item in listed.json()]
    assert starts[0].startswith("2026-11-10T13:00:00")
    assert all(not item.startswith("2026-10-10") for item in starts)
    timed = await client.patch(
        f"/api/v1/events/{event_id}",
        json={"rrule": "FREQ=MONTHLY;BYMONTHDAY=10;BYHOUR=17;BYMINUTE=0"},
    )
    assert timed.status_code == 200, timed.text
    assert timed.json()["first_on"] == "2026-11-01"


async def test_excluding_one_event_keeps_the_rest_of_the_series(client: AsyncClient) -> None:
    await register(client, "event-drop@example.com")
    created = await client.post(
        "/api/v1/events",
        json={
            "title": "Планёрка",
            "starts_at": "2026-11-10T13:00:00Z",
            "ends_at": "2026-11-10T14:00:00Z",
            "rrule": "FREQ=WEEKLY;BYDAY=TU;BYHOUR=16;BYMINUTE=0",
        },
    )
    assert created.status_code == 201, created.text
    event_id = created.json()["id"]
    listed = await client.get(
        f"/api/v1/events/{event_id}/occurrences",
        params={"starts_from": "2026-11-09T00:00:00Z", "starts_to": "2026-11-25T00:00:00Z"},
    )
    first = listed.json()[0]
    removed = await client.delete(
        f"/api/v1/events/{event_id}/occurrences",
        params={"original_starts_at": first["original_starts_at"]},
    )
    assert removed.status_code == 204, removed.text
    refreshed = await client.get(
        f"/api/v1/events/{event_id}/occurrences",
        params={"starts_from": "2026-11-09T00:00:00Z", "starts_to": "2026-11-25T00:00:00Z"},
    )
    starts = [item["starts_at"] for item in refreshed.json()]
    assert all(not item.startswith("2026-11-10T13:00:00") for item in starts)
    assert any(item.startswith("2026-11-17T13:00:00") for item in starts)
    assert created.json()["rrule"] == refreshed.json()[0]["rrule"]
    edited = await client.patch(
        f"/api/v1/events/{event_id}",
        json={
            "title": "Планёрка позже",
            "starts_at": "2026-11-10T13:15:00Z",
            "ends_at": "2026-11-10T14:15:00Z",
            "rrule": "FREQ=WEEKLY;BYDAY=TU;BYHOUR=16;BYMINUTE=15",
        },
    )
    assert edited.status_code == 200, edited.text
    moved = await client.get(
        f"/api/v1/events/{event_id}/occurrences",
        params={"starts_from": "2026-11-09T00:00:00Z", "starts_to": "2026-11-25T00:00:00Z"},
    )
    assert moved.status_code == 200, moved.text
    times = [item["starts_at"] for item in moved.json()]
    assert all(not item.startswith("2026-11-10T13:15:00") for item in times)
    assert any(item.startswith("2026-11-17T13:15:00") for item in times)


async def test_stretching_one_event_keeps_the_series_length(client: AsyncClient) -> None:
    await register(client, "event-stretch@example.com")
    created = await client.post(
        "/api/v1/events",
        json={
            "title": "Планёрка",
            "starts_at": "2026-11-10T13:00:00Z",
            "ends_at": "2026-11-10T14:00:00Z",
            "rrule": "FREQ=WEEKLY;BYDAY=TU;BYHOUR=16;BYMINUTE=0",
        },
    )
    assert created.status_code == 201, created.text
    event_id = created.json()["id"]
    listed = await client.get(
        f"/api/v1/events/{event_id}/occurrences",
        params={"starts_from": "2026-11-09T00:00:00Z", "starts_to": "2026-11-25T00:00:00Z"},
    )
    first, second = listed.json()[0], listed.json()[1]
    stretched = await client.post(
        f"/api/v1/events/{event_id}/occurrences/move",
        json={
            "original_starts_at": first["original_starts_at"],
            "starts_at": first["starts_at"],
            "ends_at": "2026-11-10T14:30:00Z",
        },
    )
    assert stretched.status_code == 200, stretched.text
    assert stretched.json()["ends_at"].startswith("2026-11-10T14:30:00")
    moved = await client.post(
        f"/api/v1/events/{event_id}/occurrences/move",
        json={
            "original_starts_at": first["original_starts_at"],
            "starts_at": "2026-11-10T15:00:00Z",
        },
    )
    assert moved.status_code == 200, moved.text
    assert moved.json()["starts_at"].startswith("2026-11-10T15:00:00")
    assert moved.json()["ends_at"].startswith("2026-11-10T16:30:00")
    restored = await client.post(
        f"/api/v1/events/{event_id}/occurrences/move",
        json={
            "original_starts_at": first["original_starts_at"],
            "starts_at": "2026-11-10T15:00:00Z",
            "ends_at": "2026-11-10T16:00:00Z",
        },
    )
    assert restored.status_code == 200, restored.text
    assert restored.json()["ends_at"].startswith("2026-11-10T16:00:00")
    shortened = await client.patch(
        f"/api/v1/events/{event_id}",
        json={"ends_at": "2026-11-10T13:30:00Z"},
    )
    assert shortened.status_code == 200, shortened.text
    refreshed = await client.get(
        f"/api/v1/events/{event_id}/occurrences",
        params={"starts_from": "2026-11-09T00:00:00Z", "starts_to": "2026-11-25T00:00:00Z"},
    )
    rows = {item["original_starts_at"]: item for item in refreshed.json()}
    for original in (first["original_starts_at"], second["original_starts_at"]):
        start = datetime.fromisoformat(rows[original]["starts_at"])
        end = datetime.fromisoformat(rows[original]["ends_at"])
        assert end - start == timedelta(minutes=30)
    assert rows[first["original_starts_at"]]["starts_at"].startswith("2026-11-10T15:00:00")
