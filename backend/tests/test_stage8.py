from datetime import UTC, datetime, timedelta
from zoneinfo import ZoneInfo

from httpx import AsyncClient
from sqlalchemy import func, select

from app.domain.notices import NoticeService
from app.models.notice import ReminderDispatch
from app.models.push import PushSubscription


class ScriptedPush:
    """Test double: returns prepared HTTP statuses and records endpoints."""

    def __init__(self, codes: list[int]) -> None:
        self.codes = codes
        self.calls: list[str] = []

    def post(self, endpoint: str, p256dh: str, auth: str, payload: str, ttl: int) -> int:
        self.calls.append(endpoint)
        return self.codes[min(len(self.calls) - 1, len(self.codes) - 1)]


async def register(client: AsyncClient, email: str) -> None:
    response = await client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": "password10", "timezone": "Europe/Moscow"},
    )
    assert response.status_code == 201, response.text


async def login(client: AsyncClient, email: str) -> None:
    response = await client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": "password10"},
    )
    assert response.status_code == 200, response.text


def subscribe(client: AsyncClient, endpoint: str, agent: str = "Mozilla/5.0"):
    return client.post(
        "/api/v1/push/subscribe",
        json={"endpoint": endpoint, "keys": {"p256dh": "key", "auth": "auth"}},
        headers={"user-agent": agent},
    )


async def event_at(client: AsyncClient, moment: datetime, title: str) -> None:
    start = (moment + timedelta(minutes=15)).strftime("%Y-%m-%dT%H:%M:%SZ")
    end = (moment + timedelta(minutes=30)).strftime("%Y-%m-%dT%H:%M:%SZ")
    created = await client.post(
        "/api/v1/events",
        json={"title": title, "starts_at": start, "ends_at": end},
    )
    assert created.status_code == 201, created.text


async def deliver(client: AsyncClient, moment: datetime, push: ScriptedPush) -> None:
    app = client.app_under_test  # type: ignore[attr-defined]
    async with app.state.session_factory() as db:
        await NoticeService(db, 14, push, 86400, [30, 120, 600, 3600], 5).run_all(moment)


async def test_eleventh_subscription_is_rejected_and_logout_keeps_the_rest(
    client: AsyncClient,
) -> None:
    await register(client, "push@example.com")
    for index in range(10):
        created = await subscribe(client, f"https://push.example/device-{index}")
        assert created.status_code == 201, created.text
    again = await subscribe(client, "https://push.example/device-0")
    assert again.status_code == 201, again.text
    blocked = await subscribe(client, "https://push.example/device-10")
    assert blocked.status_code == 409
    assert blocked.json()["message"] == "Уже 10 устройств принимают пуш"
    listed = await client.get("/api/v1/push/subscriptions")
    assert len(listed.json()) == 10
    await client.post("/api/v1/auth/logout")
    await login(client, "push@example.com")
    kept = await client.get("/api/v1/push/subscriptions")
    assert len(kept.json()) == 10


async def test_the_same_browser_moves_to_the_logged_in_account(client: AsyncClient) -> None:
    await register(client, "first@example.com")
    created = await subscribe(client, "https://push.example/shared")
    assert created.status_code == 201, created.text
    await client.post("/api/v1/auth/logout")
    await register(client, "second@example.com")
    moved = await subscribe(client, "https://push.example/shared")
    assert moved.status_code == 201, moved.text
    second = await client.get("/api/v1/push/subscriptions")
    assert len(second.json()) == 1
    await client.post("/api/v1/auth/logout")
    await login(client, "first@example.com")
    first = await client.get("/api/v1/push/subscriptions")
    assert first.json() == []


async def test_public_key_does_not_include_the_private_key(client: AsyncClient) -> None:
    await register(client, "key@example.com")
    missing = await client.get("/api/v1/push/key")
    assert missing.status_code == 503
    settings = client.app_under_test.state.settings  # type: ignore[attr-defined]
    settings.vapid_public_key = "public-half"
    settings.vapid_private_key = "private-half"
    shown = await client.get("/api/v1/push/key")
    assert shown.status_code == 200
    assert shown.json() == {"public_key": "public-half"}
    assert "private-half" not in shown.text


async def test_a_due_reminder_is_pushed_once(client: AsyncClient) -> None:
    await register(client, "once@example.com")
    moment = datetime.now(UTC).replace(microsecond=0)
    await event_at(client, moment, "Созвон")
    created = await subscribe(client, "https://push.example/desktop")
    assert created.status_code == 201, created.text
    push = ScriptedPush([201])
    await deliver(client, moment, push)
    await deliver(client, moment, push)
    assert push.calls == ["https://push.example/desktop"]


async def test_gone_subscription_is_deleted_and_retry_stops_after_five(
    client: AsyncClient,
) -> None:
    await register(client, "gone@example.com")
    moment = datetime.now(UTC).replace(microsecond=0)
    await event_at(client, moment, "Пропала")
    await subscribe(client, "https://push.example/gone")
    push = ScriptedPush([410])
    await deliver(client, moment, push)
    app = client.app_under_test  # type: ignore[attr-defined]
    async with app.state.session_factory() as db:
        left = await db.scalar(select(func.count()).select_from(PushSubscription))
        dispatch = await db.scalar(select(ReminderDispatch))
    assert left == 0
    assert dispatch is not None
    assert dispatch.status == "sent"
    assert dispatch.push_status == "failed"


async def test_retry_waits_and_then_fails(client: AsyncClient) -> None:
    await register(client, "retry@example.com")
    moment = datetime.now(UTC).replace(microsecond=0)
    await event_at(client, moment, "Занято")
    await subscribe(client, "https://push.example/busy")
    push = ScriptedPush([429, 429, 500, 429, 429])
    await deliver(client, moment, push)
    await deliver(client, moment + timedelta(seconds=10), push)
    await deliver(client, moment + timedelta(seconds=30), push)
    await deliver(client, moment + timedelta(seconds=30 + 120), push)
    await deliver(client, moment + timedelta(seconds=30 + 120 + 600), push)
    await deliver(client, moment + timedelta(seconds=30 + 120 + 600 + 3600), push)
    assert len(push.calls) == 5
    app = client.app_under_test  # type: ignore[attr-defined]
    async with app.state.session_factory() as db:
        dispatch = await db.scalar(select(ReminderDispatch))
    assert dispatch is not None
    assert dispatch.push_status == "failed"
    assert dispatch.status == "sent"


async def test_cancelling_an_occurrence_does_not_send_its_pending_push(
    client: AsyncClient,
) -> None:
    await register(client, "cancel-push@example.com")
    moment = datetime.now(UTC).replace(microsecond=0)
    local = (moment + timedelta(minutes=15)).astimezone(ZoneInfo("Europe/Moscow"))
    local = local.replace(second=0, microsecond=0)
    start_at = local.astimezone(UTC)
    created = await client.post(
        "/api/v1/events",
        json={
            "title": "Без пуша",
            "starts_at": start_at.strftime("%Y-%m-%dT%H:%M:%SZ"),
            "ends_at": (start_at + timedelta(minutes=30)).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "rrule": f"FREQ=DAILY;BYHOUR={local.hour};BYMINUTE={local.minute}",
        },
    )
    assert created.status_code == 201, created.text
    event_id = created.json()["id"]
    listed = await client.get(
        f"/api/v1/events/{event_id}/occurrences",
        params={
            "starts_from": moment.strftime("%Y-%m-%dT%H:%M:%SZ"),
            "starts_to": (moment + timedelta(days=2)).strftime("%Y-%m-%dT%H:%M:%SZ"),
        },
    )
    assert listed.status_code == 200, listed.text
    first = listed.json()[0]
    subscribed = await subscribe(client, "https://push.example/cancel")
    assert subscribed.status_code == 201, subscribed.text
    push = ScriptedPush([429, 201])
    fire = start_at - timedelta(minutes=15)
    await deliver(client, fire, push)
    assert push.calls == ["https://push.example/cancel"]
    removed = await client.delete(
        f"/api/v1/events/{event_id}/occurrences",
        params={"original_starts_at": first["original_starts_at"]},
    )
    assert removed.status_code == 204, removed.text
    await deliver(client, fire + timedelta(seconds=30), push)
    assert push.calls == ["https://push.example/cancel"]
    app = client.app_under_test  # type: ignore[attr-defined]
    async with app.state.session_factory() as db:
        dispatch = await db.scalar(
            select(ReminderDispatch).where(ReminderDispatch.push_status == "skipped")
        )
    assert dispatch is not None
    assert dispatch.status == "sent"


async def test_computer_channel_skips_the_phone(client: AsyncClient) -> None:
    await register(client, "channel@example.com")
    moment = datetime.now(UTC).replace(microsecond=0)
    start = (moment + timedelta(hours=2)).strftime("%Y-%m-%dT%H:%M:%SZ")
    end = (moment + timedelta(hours=2, minutes=30)).strftime("%Y-%m-%dT%H:%M:%SZ")
    created = await client.post(
        "/api/v1/events",
        json={"title": "Только компьютер", "starts_at": start, "ends_at": end},
    )
    assert created.status_code == 201, created.text
    saved = await client.put(
        "/api/v1/reminders",
        json={"object_id": created.json()["id"], "mode": "default"},
    )
    assert saved.status_code == 200, saved.text
    profile = await client.patch("/api/v1/auth/me", json={"reminder_channel": "computer"})
    assert profile.status_code == 200, profile.text
    assert profile.json()["reminder_channel"] == "computer"
    await subscribe(client, "https://push.example/phone", "Mozilla/5.0 (Linux; Android 14)")
    await subscribe(client, "https://push.example/desk", "Mozilla/5.0 (Windows NT 10.0)")
    push = ScriptedPush([201])
    await deliver(client, moment + timedelta(hours=2) - timedelta(minutes=15), push)
    assert push.calls == ["https://push.example/desk"]

