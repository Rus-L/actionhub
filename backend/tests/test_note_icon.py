import pytest
from httpx import AsyncClient
from pydantic import ValidationError

from app.schemas.work import NoteWrite
from tests.test_work import register


def test_note_icon_accepts_a_symbol_or_an_emoji() -> None:
    assert NoteWrite(title="План", body="", icon="folder").icon == "folder"
    assert NoteWrite(title="План", body="", icon=" 🔥 ").icon == "🔥"
    assert NoteWrite(title="План", body="", icon="  ").icon is None
    with pytest.raises(ValidationError):
        NoteWrite(title="План", body="", icon="не иконка")


async def test_note_keeps_its_icon(client: AsyncClient) -> None:
    await register(client, "icon@example.com")
    created = (
        await client.post("/api/v1/notes", json={"title": "Без названия", "body": "", "icon": "🔥"})
    ).json()
    assert created["icon"] == "🔥"
    listed = (await client.get("/api/v1/notes")).json()
    assert listed[0]["icon"] == "🔥"
    cleared = await client.patch(f"/api/v1/notes/{created['id']}", json={"icon": None})
    assert cleared.status_code == 200
    assert cleared.json()["icon"] is None
    rejected = await client.patch(f"/api/v1/notes/{created['id']}", json={"icon": "bad icon"})
    assert rejected.status_code == 422
