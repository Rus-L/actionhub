"""RRULE subset for a task series. One moved appearance is stored apart from the rule."""

import re
from datetime import UTC, date, datetime, timedelta
from zoneinfo import ZoneInfo

from dateutil.rrule import rrulestr

from app.domain.errors import InvalidRRule, SeriesEnded

_FREQ = {"DAILY", "WEEKLY", "MONTHLY", "YEARLY"}
_DAY_ORDER = ("MO", "TU", "WE", "TH", "FR", "SA", "SU")
_DAYS = set(_DAY_ORDER)
_KEYS = (
    "FREQ",
    "INTERVAL",
    "COUNT",
    "UNTIL",
    "BYDAY",
    "BYMONTH",
    "BYMONTHDAY",
    "BYHOUR",
    "BYMINUTE",
)
_UNTIL = re.compile(r"\d{8}T\d{6}Z")
_NTH = re.compile(r"^(-1|[1-4])(MO|TU|WE|TH|FR|SA|SU)$")


def canonicalize(rule: str) -> str:
    """Return a stable RRULE body or raise when the rule is outside the supported subset."""
    text = rule.strip()
    if text.upper().startswith("RRULE:"):
        text = text[6:].strip()
    parts: dict[str, str] = {}
    for piece in text.split(";"):
        if not piece or "=" not in piece:
            raise InvalidRRule()
        key, value = piece.split("=", 1)
        key = key.strip().upper()
        if key not in _KEYS or key in parts or not value.strip():
            raise InvalidRRule()
        parts[key] = value.strip().upper()
    freq = parts.get("FREQ")
    if freq not in _FREQ:
        raise InvalidRRule()
    if "INTERVAL" in parts:
        if not parts["INTERVAL"].isdigit() or int(parts["INTERVAL"]) < 1:
            raise InvalidRRule()
    if "COUNT" in parts and (not parts["COUNT"].isdigit() or not 1 <= int(parts["COUNT"]) <= 999):
        raise InvalidRRule()
    if "UNTIL" in parts and _UNTIL.fullmatch(parts["UNTIL"]) is None:
        raise InvalidRRule()
    if "BYHOUR" in parts and not _in_range(parts["BYHOUR"], 0, 23):
        raise InvalidRRule()
    if "BYMINUTE" in parts and not _in_range(parts["BYMINUTE"], 0, 59):
        raise InvalidRRule()
    if freq == "WEEKLY":
        days = [day for day in parts.get("BYDAY", "").split(",") if day]
        if not days or any(day not in _DAYS for day in days) or len(days) != len(set(days)):
            raise InvalidRRule()
        parts["BYDAY"] = ",".join(day for day in _DAY_ORDER if day in days)
    elif freq == "DAILY" and "BYDAY" in parts:
        days = [day for day in parts["BYDAY"].split(",") if day]
        ordered = [day for day in _DAY_ORDER if day in days]
        if ordered != ["MO", "TU", "WE", "TH", "FR"] or len(days) != len(set(days)):
            raise InvalidRRule()
        parts["BYDAY"] = "MO,TU,WE,TH,FR"
    elif freq == "MONTHLY" and "BYDAY" in parts:
        if "BYMONTHDAY" in parts or _NTH.fullmatch(parts["BYDAY"]) is None:
            raise InvalidRRule()
    elif "BYDAY" in parts:
        raise InvalidRRule()
    if freq == "YEARLY":
        if "BYMONTH" not in parts or not _in_range(parts["BYMONTH"], 1, 12):
            raise InvalidRRule()
        if "BYMONTHDAY" not in parts or not _in_range(parts["BYMONTHDAY"], 1, 31):
            raise InvalidRRule()
    elif "BYMONTH" in parts:
        raise InvalidRRule()
    if freq == "MONTHLY" and "BYDAY" not in parts:
        if "BYMONTHDAY" not in parts or not _in_range(parts["BYMONTHDAY"], 1, 31):
            raise InvalidRRule()
    elif freq != "YEARLY" and "BYMONTHDAY" in parts:
        raise InvalidRRule()
    return ";".join(f"{key}={parts[key]}" for key in _KEYS if key in parts)


def with_clock(rule: str, hour: int, minute: int) -> str:
    """Same rule with the wall-clock hour and minute replaced."""
    text = canonicalize(rule)
    parts = dict(piece.split("=", 1) for piece in text.split(";"))
    parts["BYHOUR"] = str(hour)
    parts["BYMINUTE"] = str(minute)
    return canonicalize(";".join(f"{key}={value}" for key, value in parts.items()))


def account_date(instant: datetime, time_zone: str) -> date:
    """Calendar date of an instant in the account timezone."""
    return instant.astimezone(ZoneInfo(time_zone)).date()


def expand(
    rule: str,
    start: datetime,
    end: datetime,
    time_zone: str,
    not_before: date | None = None,
) -> list[datetime]:
    """Occurrences of the rule in [start, end), as UTC instants, using the account timezone.

    Dates before not_before are left out. The date not_before itself stays.
    """
    canonical = canonicalize(rule)
    parts = dict(piece.split("=", 1) for piece in canonical.split(";"))
    zone = ZoneInfo(time_zone)
    hour = int(parts.get("BYHOUR", "9"))
    minute = int(parts.get("BYMINUTE", "0"))
    # Шаг больше одного считается от первого появления. Иначе фаза берётся от
    # понедельника 2020-01-06 и серия «через неделю» попадает на чужую неделю.
    interval = int(parts.get("INTERVAL", "1"))
    anchor = not_before if interval > 1 and not_before is not None else date(2020, 1, 6)
    dtstart = datetime(anchor.year, anchor.month, anchor.day, hour, minute, tzinfo=zone)
    occurred = rrulestr(canonical, dtstart=dtstart)
    found = occurred.between(start.astimezone(zone), end.astimezone(zone), inc=False)
    if not_before is not None:
        found = [item for item in found if item.astimezone(zone).date() >= not_before]
    return [item.astimezone(UTC).replace(microsecond=0) for item in found]


def next_slot(rule: str, after: datetime, now: datetime, time_zone: str) -> datetime:
    """Next start after `after`. If that start is already due, the next one still ahead of `now`."""
    after_utc = _stamp(after)
    now_utc = _stamp(now)
    horizon = max(after_utc, now_utc) + timedelta(days=366 * 8)
    candidate = _first_after(rule, after_utc, horizon, time_zone)
    if candidate > now_utc:
        return candidate
    return _first_after(rule, now_utc, horizon, time_zone)


def _first_after(rule: str, moment: datetime, horizon: datetime, time_zone: str) -> datetime:
    found = [item for item in expand(rule, moment, horizon, time_zone) if item > moment]
    if not found:
        raise SeriesEnded()
    return found[0]


def _stamp(moment: datetime) -> datetime:
    if moment.tzinfo is None:
        moment = moment.replace(tzinfo=UTC)
    return moment.astimezone(UTC).replace(microsecond=0)


def is_occurrence(
    rule: str, instant: datetime, time_zone: str, not_before: date | None = None
) -> bool:
    """True when instant is one start the rule itself would produce."""
    moment = instant.astimezone(UTC).replace(microsecond=0)
    found = expand(
        rule, moment - timedelta(days=2), moment + timedelta(days=2), time_zone, not_before
    )
    return moment in found


def _in_range(value: str, low: int, high: int) -> bool:
    return value.isdigit() and low <= int(value) <= high
