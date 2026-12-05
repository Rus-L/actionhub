from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, field_validator


class NoticeResponse(BaseModel):
    id: UUID
    scheduled_at: datetime
    status: Literal["sent", "failed", "pending"]
    title: str
    object_id: UUID
    object_type: Literal["task", "note", "event"]
    block_id: UUID | None
    object_starts_at: datetime
    seen: bool


class ReminderOffsetWrite(BaseModel):
    value: int
    unit: Literal["minute", "hour"] = "minute"


class ReminderWrite(BaseModel):
    object_id: UUID
    block_id: UUID | None = None
    mode: Literal["default", "off", "minutes", "rrule", "offsets"]
    offset_minutes: int | None = None
    offsets: list[ReminderOffsetWrite] | None = None
    rrule: str | None = None
    channel: Literal["phone", "computer", "both"] | None = None

    @field_validator("offsets", mode="before")
    @classmethod
    def coerce_offsets(cls, value: object) -> object:
        if not isinstance(value, list):
            return value
        coerced: list[object] = []
        for item in value:
            if isinstance(item, int) and not isinstance(item, bool):
                coerced.append({"value": item, "unit": "minute"})
            else:
                coerced.append(item)
        return coerced


class ReminderResponse(BaseModel):
    id: UUID
    object_id: UUID
    block_id: UUID | None
    kind: Literal["offset", "rrule", "off"]
    offset_minutes: int | None
    offset_unit: Literal["minute", "hour"] = "minute"
    uses_default: bool
    rrule: str | None
    channel: Literal["phone", "computer", "both"]
