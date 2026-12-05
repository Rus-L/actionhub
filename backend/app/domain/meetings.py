"""Meeting links found in an event's own text. The app does not join the call."""

import re
from urllib.parse import parse_qs, urlsplit

_ZOOM_TOKEN = re.compile(r"https://(?:[a-z0-9-]+\.)*zoom\.us/[^\s<>\"']+", re.IGNORECASE)
_TRAIL = re.compile(r"[),.;>]+$")
_JOIN = re.compile(r"^/(?:j|s)/\d+$")
_ROOM = re.compile(r"^/my/[A-Za-z0-9][A-Za-z0-9._-]*$")
_WEB = re.compile(r"^/wc/(?:join/\d+|\d+/join)$")
SALUTEJAZZ = re.compile(r"https://salutejazz\.ru/[^\s]+")


def meeting_links(*parts: str | None) -> list[tuple[str, str]]:
    """Unique Zoom conferences and Salutejazz URLs, in the order the parts were given."""
    found: list[tuple[str, str]] = []
    notes: set[str] = set()
    seen: set[str] = set()
    for part in parts:
        if not part:
            continue
        for raw in _ZOOM_TOKEN.findall(part):
            url = _zoom_conference(raw)
            if url is None or url in seen:
                continue
            seen.add(url)
            if _with_notes(url):
                notes.add(url)
            found.append((url, "zoom"))
        for url in SALUTEJAZZ.findall(part):
            if url in seen:
                continue
            seen.add(url)
            found.append((url, "salutejazz"))
    if any(kind == "zoom" and url not in notes for url, kind in found):
        found = [(url, kind) for url, kind in found if url not in notes]
    return found


def _zoom_conference(raw: str) -> str | None:
    text = _TRAIL.sub("", raw)
    parts = urlsplit(text)
    host = (parts.hostname or "").lower()
    if host != "zoom.us" and not host.endswith(".zoom.us"):
        return None
    path = parts.path.rstrip("/") or "/"
    if _JOIN.fullmatch(path) or _ROOM.fullmatch(path) or _WEB.fullmatch(path):
        return text
    if path == "/join" and _confno(parts.query):
        return text
    return None


def _confno(query: str) -> bool:
    values = parse_qs(query).get("confno", [])
    return bool(values) and values[0].isdigit()


def _with_notes(url: str) -> bool:
    for key, values in parse_qs(urlsplit(url).query).items():
        if key.lower() == "mynotes" and any(value.lower() == "on" for value in values):
            return True
    return False
