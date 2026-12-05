from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, Field


class PushKeys(BaseModel):
    p256dh: str = Field(min_length=1)
    auth: str = Field(min_length=1)


class PushSubscribe(BaseModel):
    endpoint: str = Field(min_length=1)
    keys: PushKeys


class PushUnsubscribe(BaseModel):
    endpoint: str = Field(min_length=1)


class PushKeyResponse(BaseModel):
    public_key: str


class PushSubscriptionResponse(BaseModel):
    id: UUID
    endpoint: str
    user_agent: str
    created_at: datetime
    last_seen_at: datetime
