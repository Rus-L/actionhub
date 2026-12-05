import re

_MATERIAL = re.compile(r"^[a-z][a-z0-9_]{0,63}$")


def note_icon(value: str | None) -> str | None:
    if value is None:
        return None
    text = value.strip()
    if not text:
        return None
    if _MATERIAL.fullmatch(text):
        return text
    if len(text) > 16 or any(ch.isspace() or (ch.isascii() and ch.isalnum()) for ch in text):
        raise ValueError("Неизвестная иконка")
    return text
