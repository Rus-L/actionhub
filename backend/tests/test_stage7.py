from datetime import UTC, datetime, timedelta
from uuid import UUID
from zoneinfo import ZoneInfo

from httpx import AsyncClient
from sqlalchemy import select

from app.domain.notices import NoticeService
from app.models.notice import Reminder, ReminderDispatch
from app.models.object import ObjectItem


async def register(client: AsyncClient, email: str) -> None:
    response = await client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": "password10", "timezone": "Europe/Moscow"},
    )
    assert response.status_code == 201, response.text


async def run_at(client: AsyncClient, moment: datetime) -> None:
    app = client.app_under_test  # type: ignore[attr-defined]
    async with app.state.session_factory() as db:
        await NoticeService(db, app.state.settings.scheduler_horizon_days).run_all(moment)


async def test_offset_reminder_fires_once_and_a_restart_delivers_it(client: AsyncClient) -> None:
    await register(client, "remind@example.com")
    profile = await client.get("/api/v1/auth/me")
    assert profile.json()["default_reminder_minutes"] == 15
    moment = datetime.now(UTC).replace(microsecond=0)
    start = (moment + timedelta(minutes=15)).strftime("%Y-%m-%dT%H:%M:%SZ")
    end = (moment + timedelta(minutes=16)).strftime("%Y-%m-%dT%H:%M:%SZ")
    event = await client.post(
        "/api/v1/events",
        json={"title": "Созвон", "starts_at": start, "ends_at": end},
    )
    assert event.status_code == 201, event.text
    due = await client.post(
        "/api/v1/tasks", json={"title": "Только срок", "due_at": "2026-11-20T00:00:00Z"}
    )
    assert due.status_code == 201, due.text
    task = await client.post("/api/v1/tasks", json={"title": "С блоком"})
    assert task.status_code == 201, task.text
    block = await client.post(
        f"/api/v1/tasks/{task.json()['id']}/blocks",
        json={"starts_at": start},
    )
    assert block.status_code == 201, block.text

    await run_at(client, moment - timedelta(minutes=10))
    await run_at(client, moment)
    await run_at(client, moment)
    notices = await client.get("/api/v1/notifications")
    assert notices.status_code == 200, notices.text
    titles = sorted(item["title"] for item in notices.json())
    assert titles == ["С блоком", "Созвон"]
    assert {item["status"] for item in notices.json()} == {"sent"}
    assert all(item["seen"] is False for item in notices.json())


async def test_muted_reminder_is_not_recreated(client: AsyncClient) -> None:
    await register(client, "mute@example.com")
    moment = datetime.now(UTC).replace(microsecond=0)
    start = (moment + timedelta(hours=2)).strftime("%Y-%m-%dT%H:%M:%SZ")
    end = (moment + timedelta(hours=3)).strftime("%Y-%m-%dT%H:%M:%SZ")
    event = await client.post(
        "/api/v1/events",
        json={"title": "Тихо", "starts_at": start, "ends_at": end},
    )
    assert event.status_code == 201, event.text
    await run_at(client, moment)
    muted = await client.put(
        "/api/v1/reminders",
        json={"object_id": event.json()["id"], "mode": "off"},
    )
    assert muted.status_code == 200, muted.text
    assert muted.json()["kind"] == "off"
    await run_at(client, moment)
    notices = await client.get("/api/v1/notifications")
    assert notices.json() == []


async def test_changing_a_reminder_rule_drops_future_sends_only(client: AsyncClient) -> None:
    await register(client, "rule@example.com")
    moment = datetime.now(UTC).replace(microsecond=0)
    local = moment.astimezone(ZoneInfo("Europe/Moscow"))
    task = await client.post("/api/v1/tasks", json={"title": "Пятница"})
    assert task.status_code == 201, task.text
    saved = await client.put(
        "/api/v1/reminders",
        json={
            "object_id": task.json()["id"],
            "mode": "rrule",
            "rrule": f"FREQ=DAILY;BYHOUR={local.hour};BYMINUTE={local.minute}",
        },
    )
    assert saved.status_code == 200, saved.text
    await run_at(client, moment)
    later_minute = (local.minute + 30) % 60
    later_hour = local.hour if local.minute < 30 else (local.hour + 1) % 24
    changed = await client.put(
        "/api/v1/reminders",
        json={
            "object_id": task.json()["id"],
            "mode": "rrule",
            "rrule": f"FREQ=DAILY;BYHOUR={later_hour};BYMINUTE={later_minute}",
        },
    )
    assert changed.status_code == 200, changed.text
    app = client.app_under_test  # type: ignore[attr-defined]
    async with app.state.session_factory() as db:
        rows = list(await db.scalars(select(ReminderDispatch)))
    sent = [row for row in rows if row.status == "sent"]
    pending = [row for row in rows if row.status == "pending"]
    assert len(sent) == 1
    assert sent[0].scheduled_at.astimezone(ZoneInfo("Europe/Moscow")).minute == local.minute
    assert pending
    assert all(
        row.scheduled_at.astimezone(ZoneInfo("Europe/Moscow")).minute != local.minute
        for row in pending
    )


async def test_several_offsets_restore_to_the_profile_value(client: AsyncClient) -> None:
    await register(client, "offsets@example.com")
    moment = datetime.now(UTC).replace(microsecond=0)
    start = (moment + timedelta(hours=2)).strftime("%Y-%m-%dT%H:%M:%SZ")
    end = (moment + timedelta(hours=3)).strftime("%Y-%m-%dT%H:%M:%SZ")
    event = await client.post(
        "/api/v1/events",
        json={"title": "Два напоминания", "starts_at": start, "ends_at": end},
    )
    assert event.status_code == 201, event.text
    saved = await client.put(
        "/api/v1/reminders",
        json={
            "object_id": event.json()["id"],
            "mode": "offsets",
            "offsets": [20, {"value": 1, "unit": "hour"}, 20],
        },
    )
    assert saved.status_code == 200, saved.text
    listed = await client.get("/api/v1/reminders", params={"object_id": event.json()["id"]})
    assert listed.status_code == 200, listed.text
    offsets = [row for row in listed.json() if row["kind"] == "offset"]
    assert sorted(row["offset_minutes"] for row in offsets) == [20, 60]
    assert {row["offset_minutes"]: row["offset_unit"] for row in offsets} == {
        20: "minute",
        60: "hour",
    }
    assert all(row["uses_default"] is False for row in offsets)
    app = client.app_under_test  # type: ignore[attr-defined]
    async with app.state.session_factory() as db:
        pending = list(
            await db.scalars(select(ReminderDispatch).where(ReminderDispatch.status == "pending"))
        )
    assert len(pending) == 2
    restored = await client.put(
        "/api/v1/reminders",
        json={"object_id": event.json()["id"], "mode": "default"},
    )
    assert restored.status_code == 200, restored.text
    assert restored.json()["uses_default"] is True
    again = await client.get("/api/v1/reminders", params={"object_id": event.json()["id"]})
    live = [row for row in again.json() if row["kind"] != "rrule"]
    assert len(live) == 1
    assert live[0]["uses_default"] is True
    rejected = await client.put(
        "/api/v1/reminders",
        json={"object_id": event.json()["id"], "mode": "offsets", "offsets": [0]},
    )
    assert rejected.status_code == 422
    assert rejected.json()["code"] == "invalid_reminder_minutes"


def _instant(value: str) -> datetime:
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


async def test_reminder_includes_buffer_before_and_travel(client: AsyncClient) -> None:
    await register(client, "lead@example.com")
    moment = datetime.now(UTC).replace(microsecond=0)
    start_at = moment + timedelta(hours=3)
    start = start_at.strftime("%Y-%m-%dT%H:%M:%SZ")
    end = (start_at + timedelta(minutes=30)).strftime("%Y-%m-%dT%H:%M:%SZ")
    both = await client.post(
        "/api/v1/events",
        json={
            "title": "Оба",
            "starts_at": start,
            "ends_at": end,
            "buffer_before_minutes": 10,
            "buffer_after_minutes": 15,
            "travel_minutes": 40,
            "route_points": ["Офис"],
        },
    )
    assert both.status_code == 201, both.text
    only_buffer = await client.post(
        "/api/v1/events",
        json={
            "title": "Только буфер",
            "starts_at": start,
            "ends_at": end,
            "buffer_before_minutes": 10,
        },
    )
    assert only_buffer.status_code == 201, only_buffer.text
    only_travel = await client.post(
        "/api/v1/events",
        json={
            "title": "Только дорога",
            "starts_at": start,
            "ends_at": end,
            "travel_minutes": 40,
            "route_points": ["Офис"],
        },
    )
    assert only_travel.status_code == 201, only_travel.text
    task = await client.post("/api/v1/tasks", json={"title": "Блок"})
    assert task.status_code == 201, task.text
    placed = await client.post(
        f"/api/v1/tasks/{task.json()['id']}/blocks",
        json={"starts_at": start},
    )
    assert placed.status_code == 201, placed.text
    saved = await client.patch(
        f"/api/v1/task-blocks/{placed.json()['id']}",
        json={
            "starts_at": start,
            "buffer_before_minutes": 10,
            "buffer_after_minutes": 15,
            "travel_minutes": 40,
            "route_points": ["Офис"],
        },
    )
    assert saved.status_code == 200, saved.text

    async def titles(minutes: int) -> list[dict[str, object]]:
        await run_at(client, moment + timedelta(minutes=minutes))
        notices = await client.get("/api/v1/notifications")
        assert notices.status_code == 200, notices.text
        return notices.json()

    watched = {"Оба", "Блок", "Только буфер", "Только дорога"}
    early = {row["title"] for row in await titles(114)}
    assert early.isdisjoint(watched)
    ready = await titles(115)
    ready_titles = {row["title"] for row in ready}
    assert {"Оба", "Блок"} <= ready_titles
    assert ready_titles.isdisjoint({"Только буфер", "Только дорога"})
    both_notice = next(row for row in ready if row["title"] == "Оба")
    assert _instant(str(both_notice["scheduled_at"])) == start_at - timedelta(minutes=65)
    assert _instant(str(both_notice["object_starts_at"])) == start_at
    road = await titles(125)
    assert "Только дорога" in {row["title"] for row in road}
    assert "Только буфер" not in {row["title"] for row in road}
    buffered = await titles(155)
    assert "Только буфер" in {row["title"] for row in buffered}


async def open_times(client: AsyncClient, object_id: str) -> set[datetime]:
    app = client.app_under_test  # type: ignore[attr-defined]
    async with app.state.session_factory() as db:
        rows = await db.scalars(
            select(ReminderDispatch.scheduled_at)
            .join(Reminder, Reminder.id == ReminderDispatch.reminder_id)
            .where(
                Reminder.object_id == UUID(object_id),
                ReminderDispatch.status == "pending",
            )
        )
    return set(rows.all())


async def test_removing_an_event_clears_its_reminder_queue(client: AsyncClient) -> None:
    await register(client, "gone-queue@example.com")
    moment = datetime.now(UTC).replace(microsecond=0)
    start_at = moment + timedelta(hours=3)
    event = await client.post(
        "/api/v1/events",
        json={
            "title": "111",
            "starts_at": start_at.strftime("%Y-%m-%dT%H:%M:%SZ"),
            "ends_at": (start_at + timedelta(minutes=30)).strftime("%Y-%m-%dT%H:%M:%SZ"),
        },
    )
    assert event.status_code == 201, event.text
    event_id = event.json()["id"]
    await run_at(client, moment)
    assert await open_times(client, event_id)
    removed = await client.delete(f"/api/v1/events/{event_id}")
    assert removed.status_code == 204, removed.text
    assert await open_times(client, event_id) == set()
    await run_at(client, start_at - timedelta(minutes=15))
    notices = await client.get("/api/v1/notifications")
    assert notices.status_code == 200, notices.text
    assert all(item["title"] != "111" for item in notices.json())


async def test_a_sent_notice_stays_after_the_event_is_removed(client: AsyncClient) -> None:
    await register(client, "kept-sent@example.com")
    moment = datetime.now(UTC).replace(microsecond=0)
    start_at = moment + timedelta(minutes=20)
    event = await client.post(
        "/api/v1/events",
        json={
            "title": "Уже показано",
            "starts_at": start_at.strftime("%Y-%m-%dT%H:%M:%SZ"),
            "ends_at": (start_at + timedelta(minutes=30)).strftime("%Y-%m-%dT%H:%M:%SZ"),
        },
    )
    assert event.status_code == 201, event.text
    event_id = event.json()["id"]
    await run_at(client, start_at - timedelta(minutes=15))
    removed = await client.delete(f"/api/v1/events/{event_id}")
    assert removed.status_code == 204, removed.text
    notices = await client.get("/api/v1/notifications")
    assert [item["title"] for item in notices.json()] == ["Уже показано"]
    assert notices.json()[0]["status"] == "sent"


async def test_scheduler_drops_a_queue_left_on_a_deleted_event(client: AsyncClient) -> None:
    await register(client, "left-queue@example.com")
    moment = datetime.now(UTC).replace(microsecond=0)
    start_at = moment + timedelta(hours=3)
    event = await client.post(
        "/api/v1/events",
        json={
            "title": "Старая очередь",
            "starts_at": start_at.strftime("%Y-%m-%dT%H:%M:%SZ"),
            "ends_at": (start_at + timedelta(minutes=30)).strftime("%Y-%m-%dT%H:%M:%SZ"),
        },
    )
    assert event.status_code == 201, event.text
    event_id = event.json()["id"]
    await run_at(client, moment)
    assert await open_times(client, event_id)
    app = client.app_under_test  # type: ignore[attr-defined]
    async with app.state.session_factory() as db:
        item = await db.get(ObjectItem, UUID(event_id))
        assert item is not None
        item.deleted_at = moment
        await db.commit()
    await run_at(client, start_at - timedelta(minutes=15))
    assert await open_times(client, event_id) == set()
    notices = await client.get("/api/v1/notifications")
    assert all(item["title"] != "Старая очередь" for item in notices.json())


async def test_excluding_one_occurrence_drops_only_its_reminder(client: AsyncClient) -> None:
    await register(client, "drop-one@example.com")
    moment = datetime.now(UTC).replace(microsecond=0)
    local = (moment + timedelta(days=1)).astimezone(ZoneInfo("Europe/Moscow"))
    start_at = local.replace(hour=10, minute=0, second=0, microsecond=0).astimezone(UTC)
    event = await client.post(
        "/api/v1/events",
        json={
            "title": "Серия",
            "starts_at": start_at.strftime("%Y-%m-%dT%H:%M:%SZ"),
            "ends_at": (start_at + timedelta(minutes=30)).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "rrule": "FREQ=DAILY;BYHOUR=10;BYMINUTE=0",
        },
    )
    assert event.status_code == 201, event.text
    event_id = event.json()["id"]
    await run_at(client, moment)
    listed = await client.get(
        f"/api/v1/events/{event_id}/occurrences",
        params={
            "starts_from": moment.strftime("%Y-%m-%dT%H:%M:%SZ"),
            "starts_to": (moment + timedelta(days=4)).strftime("%Y-%m-%dT%H:%M:%SZ"),
        },
    )
    assert listed.status_code == 200, listed.text
    first, second = listed.json()[0], listed.json()[1]
    first_fire = _instant(first["starts_at"]) - timedelta(minutes=15)
    second_fire = _instant(second["starts_at"]) - timedelta(minutes=15)
    queued = await open_times(client, event_id)
    assert first_fire in queued
    assert second_fire in queued
    removed = await client.delete(
        f"/api/v1/events/{event_id}/occurrences",
        params={"original_starts_at": first["original_starts_at"]},
    )
    assert removed.status_code == 204, removed.text
    left = await open_times(client, event_id)
    assert first_fire not in left
    assert second_fire in left


async def test_clearing_the_calendar_drops_the_block_reminder(client: AsyncClient) -> None:
    await register(client, "clear-queue@example.com")
    moment = datetime.now(UTC).replace(microsecond=0)
    start_at = moment + timedelta(hours=3)
    task = await client.post("/api/v1/tasks", json={"title": "На сетке"})
    assert task.status_code == 201, task.text
    task_id = task.json()["id"]
    placed = await client.post(
        f"/api/v1/tasks/{task_id}/blocks",
        json={"starts_at": start_at.strftime("%Y-%m-%dT%H:%M:%SZ")},
    )
    assert placed.status_code == 201, placed.text
    await run_at(client, moment)
    assert await open_times(client, task_id)
    cleared = await client.delete(f"/api/v1/tasks/{task_id}/calendar")
    assert cleared.status_code == 204, cleared.text
    assert await open_times(client, task_id) == set()


def _stamp(value: datetime) -> datetime:
    return value.astimezone(UTC).replace(microsecond=0)


async def test_a_late_tick_still_delivers_a_block_that_stays_on_the_grid(
    client: AsyncClient,
) -> None:
    await register(client, "late-grid@example.com")
    moment = datetime.now(UTC).replace(microsecond=0)
    start_at = moment + timedelta(minutes=20)
    created = await client.post(
        "/api/v1/events",
        json={
            "title": "Опоздал",
            "starts_at": start_at.strftime("%Y-%m-%dT%H:%M:%SZ"),
            "ends_at": (start_at + timedelta(minutes=30)).strftime("%Y-%m-%dT%H:%M:%SZ"),
        },
    )
    assert created.status_code == 201, created.text
    await run_at(client, moment)
    await run_at(client, moment + timedelta(minutes=8))
    notices = await client.get("/api/v1/notifications")
    assert notices.status_code == 200, notices.text
    assert [item["title"] for item in notices.json()] == ["Опоздал"]
    assert notices.json()[0]["status"] == "sent"


async def test_cancelled_occurrence_is_not_sent_when_its_queued_time_no_longer_matches(
    client: AsyncClient,
) -> None:
    await register(client, "stale-fire@example.com")
    moment = datetime.now(UTC).replace(microsecond=0)
    local = (moment + timedelta(minutes=40)).astimezone(ZoneInfo("Europe/Moscow"))
    local = local.replace(second=0, microsecond=0)
    start_at = local.astimezone(UTC)
    created = await client.post(
        "/api/v1/events",
        json={
            "title": "Снятый день",
            "starts_at": start_at.strftime("%Y-%m-%dT%H:%M:%SZ"),
            "ends_at": (start_at + timedelta(minutes=30)).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "rrule": f"FREQ=DAILY;BYHOUR={local.hour};BYMINUTE={local.minute}",
        },
    )
    assert created.status_code == 201, created.text
    event_id = created.json()["id"]
    await run_at(client, moment)
    window = {
        "starts_from": moment.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "starts_to": (moment + timedelta(days=3)).strftime("%Y-%m-%dT%H:%M:%SZ"),
    }
    listed = await client.get(f"/api/v1/events/{event_id}/occurrences", params=window)
    assert listed.status_code == 200, listed.text
    first, second = listed.json()[0], listed.json()[1]
    first_start = _stamp(_instant(first["starts_at"]))
    second_start = _stamp(_instant(second["starts_at"]))
    app = client.app_under_test  # type: ignore[attr-defined]
    async with app.state.session_factory() as db:
        rows = list(
            await db.scalars(
                select(ReminderDispatch)
                .join(Reminder, Reminder.id == ReminderDispatch.reminder_id)
                .where(Reminder.object_id == UUID(event_id))
            )
        )
        aged = next(
            row for row in rows if _stamp(row.scheduled_at) == first_start - timedelta(minutes=15)
        )
        aged.scheduled_at = moment - timedelta(minutes=10)
        aged.grid_starts_at = None
        await db.commit()
    changed = await client.patch("/api/v1/auth/me", json={"default_reminder_minutes": 30})
    assert changed.status_code == 200, changed.text
    removed = await client.delete(
        f"/api/v1/events/{event_id}/occurrences",
        params={"original_starts_at": first["original_starts_at"]},
    )
    assert removed.status_code == 204, removed.text
    await run_at(client, moment)
    notices = await client.get("/api/v1/notifications")
    assert notices.status_code == 200, notices.text
    assert notices.json() == []
    left = {_stamp(item) for item in await open_times(client, event_id)}
    assert first_start - timedelta(minutes=15) not in left
    assert first_start - timedelta(minutes=30) not in left
    assert second_start - timedelta(minutes=30) in left
