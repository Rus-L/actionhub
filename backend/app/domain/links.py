"""User-entered links and the SiYuan host from the profile."""

from urllib.parse import urlsplit

from app.domain.errors import InvalidLink, InvalidSiyuanDomain

LIMIT = 20
MAX_URL = 2000


def clean_links(values: list[str] | None) -> list[str]:
    """Drop blanks and duplicates. Reject a list that is too long or a huge URL."""
    if not values:
        return []
    if len(values) > LIMIT:
        raise InvalidLink()
    found: list[str] = []
    seen: set[str] = set()
    for raw in values:
        text = raw.strip()
        if not text:
            continue
        if len(text) > MAX_URL or text in seen:
            if len(text) > MAX_URL:
                raise InvalidLink()
            continue
        seen.add(text)
        found.append(text)
    return found


def link_host(url: str) -> str:
    text = url.strip()
    if "://" not in text:
        text = "https://" + text
    host = (urlsplit(text).hostname or "").lower().rstrip(".")
    if host.startswith("www."):
        host = host[4:]
    return host


def host_matches(url: str, domain: str) -> bool:
    host = link_host(url)
    name = domain.lower()
    return bool(host) and (host == name or host.endswith("." + name))


def matched_siyuan(urls: list[str], domain: str | None) -> str | None:
    if not domain:
        return None
    for url in urls:
        if host_matches(url, domain):
            return url
    return None


def normalize_domain(value: object) -> str | None:
    """Host only. Empty means the account has no SiYuan domain."""
    if value is None:
        return None
    text = str(value).strip().lower()
    if not text:
        return None
    if "://" in text:
        text = urlsplit(text).hostname or ""
    else:
        text = text.split("/")[0].split("?")[0].split(":")[0]
    if text.startswith("www."):
        text = text[4:]
    text = text.strip(".")
    if not text or len(text) > 253 or any(char.isspace() for char in text):
        raise InvalidSiyuanDomain()
    labels = text.split(".")
    for label in labels:
        if not label or label.startswith("-") or label.endswith("-"):
            raise InvalidSiyuanDomain()
        if not label.replace("-", "").isalnum():
            raise InvalidSiyuanDomain()
    return text


def swap_link(urls: list[str], previous: str | None, nxt: str | None) -> list[str]:
    found = [url for url in urls if url != previous]
    if nxt and nxt not in found:
        found.append(nxt)
    return found
