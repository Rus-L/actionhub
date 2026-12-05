from datetime import UTC, datetime, timedelta
from zoneinfo import ZoneInfo

from httpx import AsyncClient
from sqlalchemy import text

from tests.test_work import register

_ZONE = ZoneInfo("Europe/Moscow")


def _at(hour: int, minute: int = 0, days: int = 0) -> datetime:
    moment = datetime.now(_ZONE) + timedelta(days=days)
    return moment.replace(hour=hour, minute=minute, second=0, microsecond=0)


def _iso(moment: datetime) -> str:
    return moment.astimezone(UTC).isoformat()


def _instant(value: str) -> datetime:
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


async def test_morning_places_a_block_and_evening_only_marks_the_day(client: AsyncClient) -> None:
    await register(client, "ritual@example.com")
    deadline = _iso(_at(18))
    created = await client.post(
        "/api/v1/tasks",
        json={"title": "Главное", "deadline": deadline, "duration_minutes": 45},
    )
    assert created.status_code == 201, created.text
    task_id = created.json()["id"]
    placed = await client.put(
        "/api/v1/ritual/picks",
        json={"position": 1, "task_id": task_id, "starts_at": _iso(_at(9))},
    )
    assert placed.status_code == 200, placed.text
    choice = placed.json()["picks"][0]
    assert choice["title"] == "Главное"
    assert _instant(choice["starts_at"]) == _at(9).astimezone(UTC)
    blocks = await client.get(f"/api/v1/tasks/{task_id}/blocks")
    assert blocks.status_code == 200, blocks.text
    assert _instant(blocks.json()[0]["starts_at"]) == _at(9).astimezone(UTC)
    closed = await client.post("/api/v1/ritual/close")
    assert closed.status_code == 200, closed.text
    assert closed.json()["closed_at"]
    again = await client.post("/api/v1/ritual/close")
    assert again.json()["closed_at"] == closed.json()["closed_at"]
    task = await client.get("/api/v1/tasks")
    assert task.json()[0]["deadline"] == created.json()["deadline"]
    kept = await client.get(f"/api/v1/tasks/{task_id}/blocks")
    assert _instant(kept.json()[0]["starts_at"]) == _at(9).astimezone(UTC)
    later = await client.put(
        "/api/v1/ritual/picks",
        json={"position": 1, "task_id": task_id, "starts_at": _iso(_at(9, days=1))},
    )
    assert later.status_code == 422


async def test_three_picks_and_a_removed_choice_keeps_the_block(client: AsyncClient) -> None:
    await register(client, "ritual-three@example.com")
    ids = []
    for index, title in enumerate(("Раз", "Два", "Три"), start=1):
        created = await client.post("/api/v1/tasks", json={"title": title})
        assert created.status_code == 201, created.text
        ids.append(created.json()["id"])
        saved = await client.put(
            "/api/v1/ritual/picks",
            json={
                "position": index,
                "task_id": created.json()["id"],
                "starts_at": _iso(_at(8 + index)),
            },
        )
        assert saved.status_code == 200, saved.text
    extra = await client.post("/api/v1/tasks", json={"title": "Четыре"})
    overflow = await client.put(
        "/api/v1/ritual/picks",
        json={"position": 4, "task_id": extra.json()["id"]},
    )
    assert overflow.status_code == 422
    duplicate = await client.put(
        "/api/v1/ritual/picks",
        json={"position": 2, "task_id": ids[0]},
    )
    assert duplicate.status_code == 409
    cleared = await client.delete("/api/v1/ritual/picks/1")
    assert cleared.status_code == 200, cleared.text
    assert [item["position"] for item in cleared.json()["picks"]] == [2, 3]
    kept = await client.get(f"/api/v1/tasks/{ids[0]}/blocks")
    assert len(kept.json()) == 1
    hidden = await client.patch("/api/v1/auth/me", json={"hidden_task_statuses": ["archived"]})
    assert hidden.status_code == 200, hidden.text
    archived = await client.post("/api/v1/tasks", json={"title": "Старая", "status": "archived"})
    assert archived.status_code == 201, archived.text
    view = await client.get("/api/v1/ritual")
    assert all(item["title"] != "Старая" for item in view.json()["tasks"])


async def test_occupied_time_matches_the_grid(client: AsyncClient) -> None:
    await register(client, "ritual-grid@example.com")
    meeting = _at(16)
    created = await client.post(
        "/api/v1/events",
        json={
            "title": "Встреча",
            "starts_at": _iso(meeting),
            "ends_at": _iso(meeting + timedelta(hours=1)),
            "buffer_before_minutes": 10,
            "buffer_after_minutes": 5,
            "travel_minutes": 20,
            "route_points": ["Офис"],
        },
    )
    assert created.status_code == 201, created.text
    bare = await client.post(
        "/api/v1/events",
        json={
            "title": "Без буфера",
            "starts_at": _iso(_at(12)),
            "ends_at": _iso(_at(13)),
        },
    )
    assert bare.status_code == 201, bare.text
    async with client.app_under_test.state.session_factory() as db:  # type: ignore[attr-defined]
        await db.execute(text("UPDATE user_settings SET buffer_before_minutes = 15"))
        await db.commit()
    series = await client.post(
        "/api/v1/events",
        json={
            "title": "Серия",
            "starts_at": _iso(_at(11)),
            "ends_at": _iso(_at(11, 30)),
            "rrule": "FREQ=DAILY;BYHOUR=11;BYMINUTE=0",
        },
    )
    assert series.status_code == 201, series.text
    listed = await client.get(
        f"/api/v1/events/{series.json()['id']}/occurrences",
        params={"starts_from": _iso(_at(0)), "starts_to": _iso(_at(0, days=1))},
    )
    assert listed.status_code == 200, listed.text
    original = listed.json()[0]["original_starts_at"]
    removed = await client.delete(
        f"/api/v1/events/{series.json()['id']}/occurrences",
        params={"original_starts_at": original},
    )
    assert removed.status_code == 204, removed.text
    repeated = await client.post(
        "/api/v1/tasks",
        json={
            "title": "Повтор задачи",
            "rrule": "FREQ=DAILY;BYHOUR=11;BYMINUTE=30",
            "duration_minutes": 30,
        },
    )
    assert repeated.status_code == 201, repeated.text
    placed = await client.post(
        f"/api/v1/tasks/{repeated.json()['id']}/blocks",
        json={"starts_at": _iso(_at(11, 30))},
    )
    assert placed.status_code == 201, placed.text
    view = await client.get("/api/v1/ritual")
    assert view.status_code == 200, view.text
    rows = view.json()["occupied"]
    assert _span(rows, "road", "Офис") == (_at(15, 30), _at(15, 50))
    buffers = _spans(rows, "buffer", "Встреча")
    assert (_at(15, 50), _at(16)) in buffers
    assert (_at(17), _at(17, 5)) in buffers
    assert _span(rows, "event", "Встреча") == (_at(16), _at(17))
    assert _span(rows, "event", "Без буфера") == (_at(12), _at(13))
    assert all(item["title"] != "Серия" for item in rows)
    assert _span(rows, "block", "Повтор задачи") == (_at(11, 30), _at(12))
    other = await register_other(client)
    assert other.status_code == 201, other.text
    foreign = await client.put(
        "/api/v1/ritual/picks",
        json={"position": 1, "task_id": repeated.json()["id"]},
    )
    assert foreign.status_code == 404


def _span(rows: list[dict[str, str]], kind: str, title: str) -> tuple[datetime, datetime]:
    found = _spans(rows, kind, title)
    assert len(found) == 1
    return found[0]


def _spans(rows: list[dict[str, str]], kind: str, title: str) -> list[tuple[datetime, datetime]]:
    return [
        (_instant(item["starts_at"]), _instant(item["ends_at"]))
        for item in rows
        if item["kind"] == kind and item["title"] == title
    ]


async def register_other(client: AsyncClient):
    return await client.post(
        "/api/v1/auth/register",
        json={
            "email": "ritual-other@example.com",
            "password": "password10",
            "timezone": "Europe/Moscow",
        },
    )
