from datetime import UTC, datetime

from httpx import AsyncClient

from app.domain.road import departure_text, layout_road


def test_road_ends_at_the_main_buffer() -> None:
    laid = layout_road(datetime(2026, 11, 16, 12, tzinfo=UTC), 10, 40)
    assert laid is not None
    assert laid.buffer_end == datetime(2026, 11, 16, 11, 50, tzinfo=UTC)
    assert laid.road_end == datetime(2026, 11, 16, 11, 50, tzinfo=UTC)
    assert laid.road_start == datetime(2026, 11, 16, 11, 10, tzinfo=UTC)


def test_unknown_travel_does_not_invent_a_road() -> None:
    assert layout_road(datetime(2026, 11, 16, 12, tzinfo=UTC), 10, None) is None


def test_departure_sentence_uses_the_typed_minutes() -> None:
    text = departure_text(title="Стенд", points=["Офис"], when="10:55", travel=40)
    assert text == "Выезд 10:55 · Стенд · Офис · 40 мин"


async def test_typed_travel_is_stored(client: AsyncClient) -> None:
    registered = await client.post(
        "/api/v1/auth/register",
        json={"email": "road@example.com", "password": "password10", "timezone": "Europe/Moscow"},
    )
    assert registered.status_code == 201, registered.text
    created = await client.post(
        "/api/v1/events",
        json={
            "title": "Стенд",
            "starts_at": "2026-11-16T09:00:00Z",
            "ends_at": "2026-11-16T10:00:00Z",
            "route_points": ["Офис"],
            "buffer_before_minutes": 5,
            "travel_minutes": 40,
        },
    )
    assert created.status_code == 201, created.text
    body = created.json()
    assert body["route_points"] == ["Офис"]
    assert body["travel_minutes"] == 40
    assert "road_buffer_minutes" not in body
    assert "delay_minutes" not in body
    second = await client.patch(
        f"/api/v1/events/{body['id']}",
        json={"route_points": ["Дом", "Офис"]},
    )
    assert second.status_code == 422
    odd = await client.patch(
        f"/api/v1/events/{body['id']}",
        json={"travel_minutes": 7},
    )
    assert odd.status_code == 422
    four_hours = await client.patch(
        f"/api/v1/events/{body['id']}",
        json={"travel_minutes": 240},
    )
    assert four_hours.status_code == 200, four_hours.text
    assert four_hours.json()["travel_minutes"] == 240
    too_long = await client.patch(
        f"/api/v1/events/{body['id']}",
        json={"travel_minutes": 245},
    )
    assert too_long.status_code == 422


async def test_address_suggestions_reuse_saved_addresses(client: AsyncClient) -> None:
    registered = await client.post(
        "/api/v1/auth/register",
        json={"email": "places@example.com", "password": "password10", "timezone": "Europe/Moscow"},
    )
    assert registered.status_code == 201, registered.text

    async def event(title: str, address: str) -> str:
        created = await client.post(
            "/api/v1/events",
            json={
                "title": title,
                "starts_at": "2026-11-16T09:00:00Z",
                "ends_at": "2026-11-16T10:00:00Z",
                "route_points": [address],
                "travel_minutes": 15,
            },
        )
        assert created.status_code == 201, created.text
        return str(created.json()["id"])

    await event("Первый", "Офис")
    await event("Второй", "Офис")
    await event("Третий", "офис")
    await event("Арена", "Арена")
    gone = await event("Старый", "Старый")
    removed = await client.delete(f"/api/v1/events/{gone}")
    assert removed.status_code == 204, removed.text
    task = await client.post("/api/v1/tasks", json={"title": "Выезд"})
    assert task.status_code == 201, task.text
    placed = await client.post(
        f"/api/v1/tasks/{task.json()['id']}/blocks",
        json={"starts_at": "2026-11-16T12:00:00Z"},
    )
    assert placed.status_code == 201, placed.text
    saved = await client.patch(
        f"/api/v1/task-blocks/{placed.json()['id']}",
        json={
            "starts_at": placed.json()["starts_at"],
            "route_points": ["Лед"],
            "travel_minutes": 20,
        },
    )
    assert saved.status_code == 200, saved.text
    listed = await client.get("/api/v1/addresses")
    assert listed.status_code == 200, listed.text
    assert listed.json() == ["Офис", "Арена", "Лед"]
    other = await client.post(
        "/api/v1/auth/register",
        json={
            "email": "places-other@example.com",
            "password": "password10",
            "timezone": "Europe/Moscow",
        },
    )
    assert other.status_code == 201, other.text
    foreign = await client.get("/api/v1/addresses")
    assert foreign.status_code == 200, foreign.text
    assert foreign.json() == []
