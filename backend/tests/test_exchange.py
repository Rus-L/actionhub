from datetime import UTC, datetime, timedelta

from exchangelib.errors import UnauthorizedError
from exchangelib.ewsdatetime import UTC as EWS_UTC
from exchangelib.ewsdatetime import EWSDateTime
from httpx import AsyncClient

from app.domain.ews import (
    RemoteEvent,
    _as_utc,
    _attendees,
    _organizer,
    _plain,
    _response,
    exchange_bounds,
    exchange_pattern,
    series_rule,
)
from app.domain.recurrence import expand
from tests.test_work import register

_SECRET = "mailbox-secret"


def _at(hours: int) -> datetime:
    return (datetime.now(UTC) + timedelta(days=1, hours=hours)).replace(microsecond=0)


def _item(
    external: str,
    title: str,
    hours: int,
    kind: str = "Single",
    people: str | None = None,
    host: str | None = None,
    place: str | None = None,
    response: str | None = None,
) -> RemoteEvent:
    start = _at(hours)
    return RemoteEvent(
        external_id=external,
        title=title,
        description="из Exchange",
        starts_at=start,
        ends_at=start + timedelta(minutes=30),
        modified_at=datetime(2026, 11, 1, tzinfo=UTC),
        kind=kind,
        attendees=people,
        organizer=host,
        location=place,
        response=response,
    )


def _reader(state: dict[str, object]):
    def read(
        server: str, email: str, username: str, password: str, start: datetime, end: datetime
    ) -> list[RemoteEvent]:
        del start, end
        seen = state["seen"]
        assert isinstance(seen, list)
        seen.append((server, email, username, password))
        if state.get("fail") == "auth":
            raise UnauthorizedError("denied")
        if state.get("fail") == "down":
            raise TimeoutError("down")
        single = _item(
            "single-1",
            "Одиночное",
            1,
            people="Борис, Вера",
            host="Анна",
            place="Переговорная https://zoom.us/j/42",
        )
        first = _item("occ-1", "Первое", 2, "Occurrence", response="tentative")
        second = _item(
            "occ-2",
            "Второе",
            3,
            "Occurrence",
            place="https://salutejazz.ru/calls/9",
            response="none",
        )
        master = _item("master-1", "Серия целиком", 4, "RecurringMaster")
        if state.get("drop"):
            return [single, second]
        return [single, first, second, master]

    return read


def _arm(client: AsyncClient, state: dict[str, object]) -> None:
    app = client.app_under_test  # type: ignore[attr-defined]
    app.state.settings.exchange_token_key = "exchange-test-key"
    app.state.exchange_reader = _reader(state)


async def _titles(client: AsyncClient) -> list[dict[str, object]]:
    start = (datetime.now(UTC) - timedelta(days=2)).isoformat()
    end = (datetime.now(UTC) + timedelta(days=10)).isoformat()
    listed = await client.get("/api/v1/events", params={"starts_from": start, "starts_to": end})
    assert listed.status_code == 200, listed.text
    return listed.json()


def test_exchange_html_becomes_plain_lines() -> None:
    raw = "<style>p{margin:0}</style><p>Первая&nbsp;строка</p><br>Вторая"
    assert _plain(raw) == "Первая строка\nВторая"


def test_exchange_people_lists_each_address_once() -> None:
    class Mailbox:
        def __init__(self, name: str, email: str) -> None:
            self.name = name
            self.email_address = email

    class Guest:
        def __init__(self, name: str, email: str) -> None:
            self.mailbox = Mailbox(name, email)

    class Item:
        organizer = Mailbox("Анна", "a@x.ru")
        required_attendees = [Guest("Анна", "a@x.ru"), Guest("", "b@x.ru")]
        optional_attendees = [Guest("Борис", "c@x.ru")]

    assert _organizer(Item()) == "Анна"
    assert _attendees(Item()) == "b@x.ru, Борис"


def test_exchange_open_meetings_keep_a_response_and_accepted_ones_do_not() -> None:
    class Open:
        my_response_type = "NoResponseReceived"
        is_meeting = True

    class Tentative:
        my_response_type = "Tentative"
        is_meeting = True

    class Accepted:
        my_response_type = "Accept"
        is_meeting = True

    class Own:
        my_response_type = "Unknown"
        is_meeting = False

    class UnknownMeeting:
        my_response_type = "Unknown"
        is_meeting = True

    assert _response(Open()) == "none"
    assert _response(Tentative()) == "tentative"
    assert _response(Accepted()) is None
    assert _response(Own()) is None
    assert _response(UnknownMeeting()) == "none"


class WeeklyPattern:
    interval = 1
    weekdays = ["Thursday", "Tuesday"]


class RelativeMonthlyPattern:
    interval = 1
    weekday = "Tuesday"
    week_number = "Second"


class _Bounds:
    def __init__(self, end: object = None, number: int | None = None) -> None:
        self.end = end
        self.number = number


class _Recurrence:
    def __init__(self, pattern: object, boundary: object | None = None) -> None:
        self.pattern = pattern
        self.boundary = boundary


def test_exchange_weekly_and_nth_weekday_become_rules() -> None:
    assert exchange_pattern(_Recurrence(WeeklyPattern())) == "FREQ=WEEKLY;BYDAY=TU,TH"
    numbered = WeeklyPattern()
    numbered.weekdays = [1, 2, 3, 4, 5]
    assert exchange_pattern(_Recurrence(numbered)) == "FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR"
    assert exchange_pattern(_Recurrence(RelativeMonthlyPattern())) == "FREQ=MONTHLY;BYDAY=2TU"
    third = RelativeMonthlyPattern()
    third.weekday = 2
    third.week_number = 3
    assert exchange_pattern(_Recurrence(third)) == "FREQ=MONTHLY;BYDAY=3TU"
    last = RelativeMonthlyPattern()
    last.weekday = 2
    last.week_number = 5
    assert exchange_pattern(_Recurrence(last)) == "FREQ=MONTHLY;BYDAY=-1TU"
    end = datetime(2026, 12, 1, tzinfo=UTC)
    until, count = exchange_bounds(_Recurrence(WeeklyPattern(), _Bounds(end=end)))
    assert until == datetime(2026, 12, 1, tzinfo=UTC).date()
    assert count is None


def test_exchange_series_keeps_two_counted_tuesdays() -> None:
    start = datetime(2026, 11, 24, 7, 0, tzinfo=UTC)
    rule = series_rule("FREQ=WEEKLY;BYDAY=TU", start, "Europe/Moscow", count=2)
    found = expand(
        rule,
        datetime(2026, 11, 1, tzinfo=UTC),
        datetime(2026, 12, 31, tzinfo=UTC),
        "Europe/Moscow",
        start.date(),
    )
    assert found == [
        datetime(2026, 11, 24, 7, 0, tzinfo=UTC),
        datetime(2026, 12, 1, 7, 0, tzinfo=UTC),
    ]


def test_exchange_time_converts_without_the_library_timezone() -> None:
    value = EWSDateTime(2026, 11, 18, 10, 30, tzinfo=EWS_UTC)
    assert _as_utc(value) == datetime(2026, 11, 18, 10, 30, tzinfo=UTC)


async def test_profile_exchange_imports_mailbox_and_drops_one_occurrence(
    client: AsyncClient,
) -> None:
    await register(client, "exchange@example.com")
    start = datetime.now(UTC) + timedelta(days=1)
    own = await client.post(
        "/api/v1/events",
        json={
            "title": "Своё",
            "starts_at": start.isoformat(),
            "ends_at": (start + timedelta(hours=1)).isoformat(),
        },
    )
    assert own.status_code == 201, own.text
    state: dict[str, object] = {"seen": [], "drop": False}
    _arm(client, state)
    saved = await client.put(
        "/api/v1/exchange",
        json={
            "server": "mail.company.ru",
            "email": "worker@company.ru",
            "username": "",
            "password": _SECRET,
        },
    )
    assert saved.status_code == 200, saved.text
    body = saved.json()
    assert body["connected"] is True
    assert body["email"] == "worker@company.ru"
    assert body["server"] == "https://mail.company.ru/EWS/Exchange.asmx"
    assert _SECRET not in saved.text
    seen = state["seen"]
    assert isinstance(seen, list)
    assert seen[0][2] == "worker@company.ru"
    assert seen[0][3] == _SECRET
    rows = await _titles(client)
    imported = [row for row in rows if row["source"] == "exchange"]
    assert {row["title"] for row in imported} == {"Одиночное", "Первое", "Второе"}
    alone = next(row for row in imported if row["title"] == "Одиночное")
    assert alone["organizer"] == "Анна"
    assert alone["response"] is None
    tentative = next(row for row in imported if row["title"] == "Первое")
    assert tentative["response"] == "tentative"
    assert alone["attendees"] == "Борис, Вера"
    assert alone["location"] == "Переговорная https://zoom.us/j/42"
    assert alone["join_links"] == [{"url": "https://zoom.us/j/42", "kind": "zoom"}]
    later = next(row for row in imported if row["title"] == "Второе")
    assert later["join_links"] == [{"url": "https://salutejazz.ru/calls/9", "kind": "salutejazz"}]
    assert later["response"] == "none"
    assert all(row["rrule"] is None for row in imported)
    assert "Серия целиком" not in {row["title"] for row in rows}
    kept = await client.put(
        "/api/v1/exchange",
        json={
            "server": "mail.company.ru",
            "email": "worker@company.ru",
            "username": "CORP\\user",
            "password": "",
        },
    )
    assert kept.status_code == 200, kept.text
    assert kept.json()["username"] == "CORP\\user"
    assert seen[-1][2] == "CORP\\user"
    assert seen[-1][3] == _SECRET
    state["drop"] = True
    synced = await client.post("/api/v1/exchange/sync")
    assert synced.status_code == 200, synced.text
    titles = {row["title"] for row in await _titles(client)}
    assert "Первое" not in titles
    assert {"Одиночное", "Второе", "Своё"} <= titles
    await register(client, "exchange-other@example.com")
    assert await _titles(client) == []


async def test_exchange_failure_keeps_the_local_calendar(client: AsyncClient) -> None:
    await register(client, "exchange-down@example.com")
    start = datetime.now(UTC) + timedelta(days=1)
    created = await client.post(
        "/api/v1/events",
        json={
            "title": "Своё",
            "starts_at": start.isoformat(),
            "ends_at": (start + timedelta(minutes=30)).isoformat(),
        },
    )
    assert created.status_code == 201, created.text
    state: dict[str, object] = {"seen": [], "fail": "auth"}
    _arm(client, state)
    rejected = await client.put(
        "/api/v1/exchange",
        json={
            "server": "https://mail.company.ru/EWS/Exchange.asmx",
            "email": "worker@company.ru",
            "password": "wrong",
        },
    )
    assert rejected.status_code == 422, rejected.text
    assert rejected.json()["message"] == "Неверная учётная запись или пароль"
    quiet = await client.get("/api/v1/exchange")
    assert quiet.json()["connected"] is False
    state["fail"] = None
    connected = await client.put(
        "/api/v1/exchange",
        json={
            "server": "mail.company.ru",
            "email": "worker@company.ru",
            "password": _SECRET,
        },
    )
    assert connected.status_code == 200, connected.text
    state["fail"] = "down"
    synced = await client.post("/api/v1/exchange/sync")
    assert synced.status_code == 200, synced.text
    assert synced.json()["last_error"] == "Сервер Exchange недоступен"
    rows = await _titles(client)
    assert "Своё" in {row["title"] for row in rows}
    assert "Одиночное" in {row["title"] for row in rows}


async def test_exchange_series_is_one_event_and_hides_a_removed_tuesday(
    client: AsyncClient,
) -> None:
    await register(client, "exchange-series@example.com")
    start = datetime(2026, 11, 24, 7, 0, tzinfo=UTC)

    def read(
        server: str,
        email: str,
        username: str,
        password: str,
        window_start: datetime,
        window_end: datetime,
    ) -> list[RemoteEvent]:
        del server, email, username, password, window_start, window_end
        return [
            RemoteEvent(
                external_id="series:plan",
                title="Планёрка",
                description="из Exchange",
                starts_at=start,
                ends_at=start + timedelta(minutes=30),
                modified_at=datetime(2026, 11, 1, tzinfo=UTC),
                kind="RecurringMaster",
                organizer="Анна",
                response="tentative",
                rrule="FREQ=WEEKLY;BYDAY=TU",
                removed=(datetime(2026, 12, 1, 7, 0, tzinfo=UTC),),
            )
        ]

    app = client.app_under_test  # type: ignore[attr-defined]
    app.state.settings.exchange_token_key = "exchange-test-key"
    app.state.exchange_reader = read
    saved = await client.put(
        "/api/v1/exchange",
        json={"server": "mail.company.ru", "email": "worker@company.ru", "password": _SECRET},
    )
    assert saved.status_code == 200, saved.text
    rows = await _titles(client)
    series = [row for row in rows if row["source"] == "exchange"]
    assert len(series) == 1
    assert series[0]["title"] == "Планёрка"
    assert series[0]["rrule"] == "FREQ=WEEKLY;BYDAY=TU;BYHOUR=10;BYMINUTE=0"
    assert series[0]["response"] == "tentative"
    listed = await client.get(
        "/api/v1/event-occurrences",
        params={
            "starts_from": datetime(2026, 11, 1, tzinfo=UTC).isoformat(),
            "starts_to": datetime(2026, 12, 20, tzinfo=UTC).isoformat(),
        },
    )
    assert listed.status_code == 200, listed.text
    stamps = [item["starts_at"] for item in listed.json()]
    assert datetime(2026, 12, 1, 7, 0, tzinfo=UTC).isoformat().replace("+00:00", "Z") not in {
        stamp.replace("+00:00", "Z") for stamp in stamps
    }
    assert len(stamps) == 3
    assert listed.json()[0]["source"] == "exchange"
    assert listed.json()[0]["organizer"] == "Анна"
    assert listed.json()[0]["event_id"] == series[0]["id"]
