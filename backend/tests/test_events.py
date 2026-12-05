from httpx import AsyncClient

from app.domain.meetings import meeting_links


def test_meeting_links_keep_each_url_once() -> None:
    jazz = "https://salutejazz.ru/calls/1"
    zoom = "https://zoom.us/j/42"
    found = meeting_links(
        f"Созвон {jazz} и ещё раз {jazz}",
        f"Запасная {zoom}",
        jazz,
    )
    assert found == [(jazz, "salutejazz"), (zoom, "zoom")]
    assert meeting_links("https://example.com/meet", None, "https://zoom.us.evil/j/1") == []


def test_zoom_collects_only_a_conference() -> None:
    join = "https://us02web.zoom.us/j/85234567890?pwd=abc"
    start = "https://zoom.us/s/42"
    room = "https://zoom.us/my/jane.doe"
    web = "https://company.zoom.us/wc/join/7"
    confno = "https://zoom.us/join?confno=15&pwd=x"
    text = f"Созвон {join}. Ещё {start}, {room}, {web}, {confno}."
    noise = "https://zoom.us/download https://zoom.us/pricing https://zoom.us/rec/share/abc"
    found = meeting_links(text, noise, "https://support.zoom.us/hc/en-us", "https://notzoom.us/j/1")
    assert [url for url, kind in found] == [join, start, room, web, confno]
    assert {kind for _, kind in found} == {"zoom"}


def test_zoom_notes_join_is_dropped_when_a_plain_link_exists() -> None:
    plain = "https://us06web.zoom.us/j/81607558548?pwd=abc"
    notes = f"{plain}&mynotes=on"
    chat = "https://us06web.zoom.us/launch/jc/81607558548"
    text = (
        "Присоединиться к конференции Zoom\n"
        f"{plain}\n"
        "Подключиться (с заметками)\n"
        f"{notes}\n"
        "Ссылка на чат конференции\n"
        f"{chat}"
    )
    assert meeting_links(text) == [(plain, "zoom")]
    assert meeting_links(notes) == [(notes, "zoom")]


async def register(client: AsyncClient, email: str) -> None:
    response = await client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": "password10", "timezone": "Europe/Moscow"},
    )
    assert response.status_code == 201, response.text


async def test_event_stays_in_its_slot_and_is_hidden_from_tasks(client: AsyncClient) -> None:
    await register(client, "events@example.com")
    created = await client.post(
        "/api/v1/events",
        json={
            "title": "Планёрка",
            "starts_at": "2026-11-12T07:00:00Z",
            "ends_at": "2026-11-12T08:00:00Z",
        },
    )
    assert created.status_code == 201, created.text
    body = created.json()
    assert body["source"] == "local"
    assert body["starts_at"].startswith("2026-11-12T07:00:00")
    assert body["ends_at"].startswith("2026-11-12T08:00:00")
    assert body["join_links"] == []
    listed = await client.get(
        "/api/v1/events",
        params={"starts_from": "2026-11-12T00:00:00Z", "starts_to": "2026-11-13T00:00:00Z"},
    )
    assert [item["id"] for item in listed.json()] == [body["id"]]
    tasks = await client.get("/api/v1/tasks")
    assert tasks.json() == []
    notes = await client.get("/api/v1/notes")
    assert notes.json() == []


async def test_several_links_become_several_buttons(client: AsyncClient) -> None:
    await register(client, "links@example.com")
    jazz = "https://salutejazz.ru/calls/room"
    zoom_a = "https://zoom.us/j/111"
    zoom_b = "https://zoom.us/j/222"
    created = await client.post(
        "/api/v1/events",
        json={
            "title": f"Встреча {jazz}",
            "description": f"{zoom_a} {zoom_a}",
            "link": zoom_b,
            "starts_at": "2026-11-12T10:00:00Z",
            "ends_at": "2026-11-12T11:00:00Z",
        },
    )
    assert created.status_code == 201, created.text
    assert created.json()["join_links"] == [
        {"url": jazz, "kind": "salutejazz"},
        {"url": zoom_a, "kind": "zoom"},
        {"url": zoom_b, "kind": "zoom"},
    ]
    assert created.json()["link"] == zoom_b


async def test_saved_links_keep_a_siyuan_host(client: AsyncClient) -> None:
    await register(client, "siyuan-links@example.com")
    domain = await client.patch("/api/v1/auth/me", json={"siyuan_domain": "https://notes.example.com/path"})
    assert domain.status_code == 200, domain.text
    assert domain.json()["siyuan_domain"] == "notes.example.com"
    created = await client.post(
        "/api/v1/events",
        json={
            "title": "Заметка https://notes.example.com/block/9",
            "links": ["https://example.com/agenda", "https://notes.example.com/block/2"],
            "starts_at": "2026-11-12T10:00:00Z",
            "ends_at": "2026-11-12T11:00:00Z",
        },
    )
    assert created.status_code == 201, created.text
    body = created.json()
    assert body["links"] == ["https://example.com/agenda", "https://notes.example.com/block/2"]
    assert body["siyuan_url"] == "https://notes.example.com/block/2"
    assert body["link"] == "https://example.com/agenda"


async def test_plain_link_is_kept_without_a_join_button(client: AsyncClient) -> None:
    await register(client, "plain@example.com")
    created = await client.post(
        "/api/v1/events",
        json={
            "title": "Очно",
            "link": "https://example.com/agenda",
            "starts_at": "2026-11-12T10:00:00Z",
            "ends_at": "2026-11-12T11:00:00Z",
        },
    )
    assert created.status_code == 201, created.text
    assert created.json()["join_links"] == []
    assert created.json()["link"] == "https://example.com/agenda"


async def test_event_end_must_follow_the_start(client: AsyncClient) -> None:
    await register(client, "interval@example.com")
    created = await client.post(
        "/api/v1/events",
        json={
            "title": "Наоборот",
            "starts_at": "2026-11-12T11:00:00Z",
            "ends_at": "2026-11-12T10:00:00Z",
        },
    )
    assert created.status_code == 422
    assert created.json()["message"] == "Окончание позже начала"


async def test_deleted_event_leaves_the_grid_and_stays_private(client: AsyncClient) -> None:
    await register(client, "owner@example.com")
    created = await client.post(
        "/api/v1/events",
        json={
            "title": "Личное",
            "starts_at": "2026-11-12T07:00:00Z",
            "ends_at": "2026-11-12T08:00:00Z",
        },
    )
    event_id = created.json()["id"]
    await register(client, "other@example.com")
    foreign = await client.delete(f"/api/v1/events/{event_id}")
    assert foreign.status_code == 404
    logged = await client.post(
        "/api/v1/auth/login",
        json={"email": "owner@example.com", "password": "password10"},
    )
    assert logged.status_code == 200, logged.text
    removed = await client.delete(f"/api/v1/events/{event_id}")
    assert removed.status_code == 204
    listed = await client.get(
        "/api/v1/events",
        params={"starts_from": "2026-11-01T00:00:00Z", "starts_to": "2026-12-01T00:00:00Z"},
    )
    assert listed.json() == []
