"""Ссылки Obsidian на фрагмент: [[задача#^блок|фраза]] в тексте и [[заметка#^блок]] у задачи."""

import re
from uuid import UUID

_LINK = re.compile(
    r"\[\[([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})#\^([a-z0-9]{6})\|([^\]\n]+)\]\]"
)


def wikilink(title: str, block_id: str) -> str:
    clean = title.replace("[", "").replace("]", "").replace("|", "").replace("#", "").strip()
    return f"[[{clean or 'Заметка'}#^{block_id}]]"


def task_link(task_id: UUID, block_id: str, alias: str) -> str:
    phrase = alias.replace("]", "").replace("[", "").replace("\n", " ").strip()
    return f"[[{task_id}#^{block_id}|{phrase}]]"


def links_of(text: str) -> list[tuple[UUID, str, str]]:
    found: list[tuple[UUID, str, str]] = []
    for match in _LINK.finditer(text):
        found.append((UUID(match.group(1)), match.group(2), match.group(3)))
    return found


def reveal(text: str) -> str:
    return _LINK.sub(lambda match: match.group(3), text)


def strip_task(text: str, task_id: UUID) -> str:
    token = str(task_id)

    def gone(match: re.Match[str]) -> str:
        return match.group(3) if match.group(1) == token else match.group(0)

    return _LINK.sub(gone, text)
