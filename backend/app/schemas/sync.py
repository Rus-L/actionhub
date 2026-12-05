from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, Field


class SyncOp(BaseModel):
    op_id: UUID
    kind: str = Field(min_length=1, max_length=64)
    entity_id: UUID | None = None
    body: dict[str, object] = Field(default_factory=dict)
    updated_at: datetime | None = None


class SyncPush(BaseModel):
    operations: list[SyncOp] = Field(default_factory=list, max_length=200)


class SyncPushResult(BaseModel):
    applied: list[UUID]


class SyncChanges(BaseModel):
    now: datetime
    tasks: list[UUID]
    notes: list[UUID]
    events: list[UUID]
    projects: list[UUID]
    labels: list[UUID]
    reminders: list[UUID]
    ritual: list[UUID]
    settings: bool
    removed: list[UUID]
