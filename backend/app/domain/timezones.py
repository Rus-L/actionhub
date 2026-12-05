from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from app.domain.errors import InvalidTimezone


def require_timezone(name: str) -> str:
    try:
        ZoneInfo(name)
    except ZoneInfoNotFoundError as exc:
        raise InvalidTimezone(details=name) from exc
    return name
