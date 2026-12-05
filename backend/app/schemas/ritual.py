from datetime import date, datetime
from uuid import UUID

from pydantic import BaseModel, Field


class RitualPickWrite(BaseModel):
    position: int = Field(ge=1, le=3)
    task_id: UUID
    starts_at: datetime | None = None


class RitualSpanResponse(BaseModel):
    starts_at: datetime
    ends_at: datetime


class OccupiedResponse(BaseModel):
    kind: str
    title: str
    starts_at: datetime
    ends_at: datetime


class RitualChoiceResponse(BaseModel):
    position: int
    task_id: UUID
    title: str
    status: str
    starts_at: datetime | None
    ends_at: datetime | None


class RitualTaskResponse(BaseModel):
    id: UUID
    title: str
    status: str


class RitualResponse(BaseModel):
    local_date: date
    closed_at: datetime | None
    picks: list[RitualChoiceResponse]
    tasks: list[RitualTaskResponse]
    occupied: list[OccupiedResponse]
    free: list[RitualSpanResponse]
