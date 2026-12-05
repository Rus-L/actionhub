"""Чтение календаря корпоративного Exchange по EWS. Запись на сервер не выполняется."""

import html
import logging
import re
from dataclasses import dataclass
from datetime import UTC, date, datetime, time
from zoneinfo import ZoneInfo

from dateutil.rrule import rrulestr

from app.config import utcnow
from app.domain.recurrence import canonicalize

log = logging.getLogger(__name__)

_TAG = re.compile(r"(?s)<[^>]+>")
_BLOCK = re.compile(r"(?is)<(script|style|head)\b[^>]*>.*?</\1>")
_COMMENT = re.compile(r"(?s)<!--.*?-->")
_BREAK = re.compile(r"(?i)<br\s*/?>|</p>|</div>|</tr>|</li>|</h[1-6]>")


@dataclass(frozen=True)
class RemoteEvent:
    external_id: str
    title: str
    description: str | None
    starts_at: datetime
    ends_at: datetime
    modified_at: datetime
    kind: str = "Single"
    attendees: str | None = None
    organizer: str | None = None
    location: str | None = None
    response: str | None = None
    rrule: str | None = None
    until_on: date | None = None
    repeat_count: int | None = None
    removed: tuple[datetime, ...] = ()
    shifted: tuple[tuple[datetime, datetime, datetime], ...] = ()
    covered: tuple[datetime, ...] = ()


def read_calendar(
    server: str,
    email: str,
    username: str,
    password: str,
    start: datetime,
    end: datetime,
) -> list[RemoteEvent]:
    from exchangelib import DELEGATE, Account, Configuration, Credentials, FailFast

    account = Account(
        primary_smtp_address=email,
        autodiscover=False,
        access_type=DELEGATE,
        config=Configuration(
            service_endpoint=server,
            credentials=Credentials(username=username, password=password),
            retry_policy=FailFast(),
        ),
    )
    try:
        found: list[RemoteEvent] = []
        grouped: dict[str, list[object]] = {}
        view = account.calendar.view(start=start.astimezone(UTC), end=end.astimezone(UTC))
        for item in view:
            kind = str(getattr(item, "type", "") or "")
            if kind == "RecurringMaster":
                continue
            uid = str(getattr(item, "uid", "") or "")
            if kind in ("Occurrence", "Exception") and uid:
                grouped.setdefault(uid, []).append(item)
                continue
            one = _single(item, kind)
            if one is not None:
                found.append(one)
        for uid, items in grouped.items():
            series = _series(uid, items)
            if series is not None:
                found.append(series)
                continue
            for item in items:
                one = _single(item, str(getattr(item, "type", "") or ""))
                if one is not None:
                    found.append(one)
        return found
    finally:
        protocol = getattr(account, "protocol", None)
        if protocol is not None:
            protocol.close()


def _as_utc(value: object) -> datetime | None:
    if not isinstance(value, datetime):
        return None
    if value.tzinfo is None:
        return value.replace(tzinfo=UTC)
    # EWSDateTime.astimezone не принимает обычный UTC.
    return datetime.fromtimestamp(value.timestamp(), UTC)


def _plain(value: object) -> str | None:
    if value is None:
        return None
    inner = getattr(value, "body", None)
    raw = inner if isinstance(inner, str) else str(value)
    raw = _COMMENT.sub(" ", raw)
    raw = _BLOCK.sub(" ", raw)
    raw = _BREAK.sub("\n", raw)
    raw = _TAG.sub(" ", raw)
    raw = html.unescape(raw).replace("\xa0", " ")
    lines = [re.sub(r"[ \t]+", " ", line).strip() for line in raw.splitlines()]
    text = re.sub(r"\n{2,}", "\n", "\n".join(lines)).strip()
    return text[:4000] or None


def _place(value: object) -> str | None:
    text = _plain(value)
    if text is None:
        return None
    flat = re.sub(r"\s+", " ", text).strip()
    return flat[:500] or None


def _organizer(item: object) -> str | None:
    labeled = _label(getattr(item, "organizer", None))
    if labeled is None:
        return None
    return labeled[1][:500]


def _attendees(item: object) -> str | None:
    skip: set[str] = set()
    host = _label(getattr(item, "organizer", None))
    if host is not None:
        skip.add(host[0])
    rows: list[object] = []
    rows.extend(getattr(item, "required_attendees", None) or [])
    rows.extend(getattr(item, "optional_attendees", None) or [])
    seen: set[str] = set()
    names: list[str] = []
    for person in rows:
        labeled = _label(person)
        if labeled is None or labeled[0] in seen or labeled[0] in skip:
            continue
        seen.add(labeled[0])
        names.append(labeled[1])
    text = ", ".join(names)
    return text[:2000] or None


def _response(item: object) -> str | None:
    raw = getattr(item, "my_response_type", None)
    token = str(getattr(raw, "value", raw) or "").rsplit(".", 1)[-1]
    if token == "Tentative":
        return "tentative"
    if token == "NoResponseReceived":
        return "none"
    if token == "Unknown" and getattr(item, "is_meeting", False) is True:
        return "none"
    return None


def _label(person: object | None) -> tuple[str, str] | None:
    if person is None:
        return None
    box = getattr(person, "mailbox", None)
    source = box if box is not None else person
    email = str(getattr(source, "email_address", "") or "").strip()
    name = str(getattr(source, "name", "") or "").strip()
    key = (email or name).casefold()
    if not key:
        return None
    return key, name or email


def _single(item: object, kind: str) -> RemoteEvent | None:
    starts = _as_utc(getattr(item, "start", None))
    ends = _as_utc(getattr(item, "end", None))
    item_id = str(getattr(item, "id", "") or "")
    if starts is None or ends is None or ends <= starts or not item_id:
        return None
    stamp = starts.strftime("%Y%m%dT%H%M%SZ")
    return RemoteEvent(
        external_id=f"{item_id}|{stamp}",
        title=_title(item),
        description=_plain(getattr(item, "body", None)),
        starts_at=starts,
        ends_at=ends,
        modified_at=_as_utc(getattr(item, "last_modified_time", None)) or utcnow(),
        kind=kind or "Single",
        attendees=_attendees(item),
        organizer=_organizer(item),
        location=_place(getattr(item, "location", None)),
        response=_response(item),
    )


def _series(uid: str, items: list[object]) -> RemoteEvent | None:
    try:
        master = items[0].recurring_master()  # type: ignore[attr-defined]
        master.refresh()
    except Exception:
        log.warning("exchange_series_unread")
        return None
    pattern = exchange_pattern(getattr(master, "recurrence", None))
    if pattern is None:
        return None
    starts = _as_utc(getattr(master, "start", None))
    ends = _as_utc(getattr(master, "end", None))
    if starts is None or ends is None or ends <= starts:
        return None
    until_on, count = exchange_bounds(getattr(master, "recurrence", None))
    removed: list[datetime] = []
    for row in getattr(master, "deleted_occurrences", None) or []:
        stamp = _as_utc(getattr(row, "start", None))
        if stamp is not None:
            removed.append(stamp.replace(microsecond=0))
    shifted: list[tuple[datetime, datetime, datetime]] = []
    for row in getattr(master, "modified_occurrences", None) or []:
        original = _as_utc(getattr(row, "original_start", None))
        start = _as_utc(getattr(row, "start", None))
        end = _as_utc(getattr(row, "end", None))
        if original is None or start is None or end is None or end <= start:
            continue
        shifted.append(
            (
                original.replace(microsecond=0),
                start.replace(microsecond=0),
                end.replace(microsecond=0),
            )
        )
    covered: list[datetime] = []
    for item in items:
        stamp = _as_utc(getattr(item, "start", None))
        if stamp is not None:
            covered.append(stamp.replace(microsecond=0))
    return RemoteEvent(
        external_id=f"series:{uid}",
        title=_title(master),
        description=_plain(getattr(master, "body", None)),
        starts_at=starts,
        ends_at=ends,
        modified_at=_as_utc(getattr(master, "last_modified_time", None)) or utcnow(),
        kind="RecurringMaster",
        attendees=_attendees(master),
        organizer=_organizer(master),
        location=_place(getattr(master, "location", None)),
        response=_response(master),
        rrule=pattern,
        until_on=until_on,
        repeat_count=count,
        removed=tuple(removed),
        shifted=tuple(shifted),
        covered=tuple(covered),
    )


def _title(item: object) -> str:
    return str(getattr(item, "subject", "") or "").strip()[:500] or "Без названия"


_WEEKDAY = {
    "monday": "MO",
    "tuesday": "TU",
    "wednesday": "WE",
    "thursday": "TH",
    "friday": "FR",
    "saturday": "SA",
    "sunday": "SU",
    "mo": "MO",
    "tu": "TU",
    "we": "WE",
    "th": "TH",
    "fr": "FR",
    "sa": "SA",
    "su": "SU",
}
_MONTH = {
    "january": 1,
    "february": 2,
    "march": 3,
    "april": 4,
    "may": 5,
    "june": 6,
    "july": 7,
    "august": 8,
    "september": 9,
    "october": 10,
    "november": 11,
    "december": 12,
}


def exchange_pattern(recurrence: object) -> str | None:
    """RRULE body without the clock, or None when the Exchange pattern has no matching rule."""
    pattern = getattr(recurrence, "pattern", None)
    if pattern is None:
        return None
    name = type(pattern).__name__
    interval = getattr(pattern, "interval", None)
    if name == "DailyPattern":
        return _freq("DAILY", interval)
    if name == "WeeklyPattern":
        days = _days(getattr(pattern, "weekdays", None))
        if not days:
            return None
        return _freq("WEEKLY", interval, f"BYDAY={','.join(days)}")
    if name == "AbsoluteMonthlyPattern":
        day = getattr(pattern, "day_of_month", None)
        if not isinstance(day, int):
            return None
        return _freq("MONTHLY", interval, f"BYMONTHDAY={day}")
    if name == "RelativeMonthlyPattern":
        day = _day(getattr(pattern, "weekday", None))
        index = _week_index(getattr(pattern, "week_number", None))
        if day is None or index is None:
            return None
        return _freq("MONTHLY", interval, f"BYDAY={index}{day}")
    if name == "AbsoluteYearlyPattern":
        month = _month(getattr(pattern, "month", None))
        day = getattr(pattern, "day_of_month", None)
        if month is None or not isinstance(day, int):
            return None
        return f"FREQ=YEARLY;BYMONTH={month};BYMONTHDAY={day}"
    return None


def exchange_bounds(recurrence: object) -> tuple[date | None, int | None]:
    boundary = getattr(recurrence, "boundary", None)
    end = _as_date(getattr(boundary, "end", None))
    number = getattr(boundary, "number", None)
    if end is not None:
        return end, None
    if isinstance(number, int) and 1 <= number <= 999:
        return None, number
    return None, None


def series_rule(
    pattern: str,
    starts: datetime,
    zone_name: str,
    until_on: date | None = None,
    count: int | None = None,
) -> str:
    """Canonical RRULE in the account timezone, with an end when Exchange has one."""
    zone = ZoneInfo(zone_name)
    local = starts.astimezone(zone)
    parts = [pattern, f"BYHOUR={local.hour}", f"BYMINUTE={local.minute}"]
    if count is not None and count > 0:
        until = _count_until(";".join(parts), local.replace(microsecond=0), count)
        parts.append(until.strftime("UNTIL=%Y%m%dT%H%M%SZ"))
    elif until_on is not None:
        end = datetime.combine(until_on, time(23, 59, 59), tzinfo=zone)
        parts.append(end.astimezone(UTC).strftime("UNTIL=%Y%m%dT%H%M%SZ"))
    return canonicalize(";".join(parts))


def _count_until(clocked: str, start: datetime, count: int) -> datetime:
    last = start
    for index, item in enumerate(rrulestr(clocked, dtstart=start)):
        last = item
        if index + 1 >= count:
            break
    return last.astimezone(UTC).replace(microsecond=0)


def _freq(freq: str, interval: object, extra: str = "") -> str:
    parts = [f"FREQ={freq}"]
    if isinstance(interval, int) and interval > 1:
        parts.append(f"INTERVAL={interval}")
    if extra:
        parts.append(extra)
    return ";".join(parts)


_ISO = ("MO", "TU", "WE", "TH", "FR", "SA", "SU")


def _days(value: object) -> list[str]:
    rows = value if isinstance(value, (list, tuple, set)) else [value]
    found: list[str] = []
    for row in rows:
        code = _day(row)
        if code and code not in found:
            found.append(code)
    return [day for day in _ISO if day in found]


_WEEK_INDEX = {
    "1": "1",
    "2": "2",
    "3": "3",
    "4": "4",
    "5": "-1",
    "first": "1",
    "second": "2",
    "third": "3",
    "fourth": "4",
    "last": "-1",
}


def _week_index(value: object) -> str | None:
    if isinstance(value, int):
        return _WEEK_INDEX.get(str(value))
    return _WEEK_INDEX.get(str(value).strip().lower())


def _as_date(value: object) -> date | None:
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    year = getattr(value, "year", None)
    month = getattr(value, "month", None)
    day = getattr(value, "day", None)
    if isinstance(year, int) and isinstance(month, int) and isinstance(day, int):
        return date(year, month, day)
    return None


def _day(value: object) -> str | None:
    if isinstance(value, int):
        return _ISO[value - 1] if 1 <= value <= 7 else None
    text = str(value).strip().lower()
    if text.isdigit():
        number = int(text)
        return _ISO[number - 1] if 1 <= number <= 7 else None
    return _WEEKDAY.get(text)


def _month(value: object) -> int | None:
    if isinstance(value, int) and 1 <= value <= 12:
        return value
    number = _MONTH.get(str(value).strip().lower())
    return number
