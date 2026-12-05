from datetime import datetime
from typing import Literal

from pydantic import BaseModel, EmailStr, Field, field_validator

from app.core.security import MIN_PASSWORD_LENGTH

TaskStatus = Literal["todo", "queued", "in_progress", "waiting", "done", "archived"]


class Credentials(BaseModel):
    email: EmailStr
    password: str = Field(min_length=MIN_PASSWORD_LENGTH)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        return value.lower()


class RegisterRequest(Credentials):
    timezone: str = Field(min_length=1, max_length=64)


class ProfilePatch(BaseModel):
    timezone: str | None = Field(default=None, min_length=1, max_length=64)
    theme: Literal["light", "dark"] | None = None
    font_size: Literal["small", "medium", "large"] | None = None
    week_start: int | None = Field(default=None, ge=1, le=7)
    day_start_hour: int | None = Field(default=None, ge=0, le=23)
    work_end_hour: int | None = Field(default=None, ge=0, le=23)
    default_reminder_minutes: int | None = Field(default=None, ge=1, le=1440)
    reminder_channel: Literal["phone", "computer", "both"] | None = None
    siyuan_domain: str | None = None
    hidden_task_statuses: list[TaskStatus] | None = None

    @field_validator("hidden_task_statuses")
    @classmethod
    def unique_statuses(cls, value: list[TaskStatus] | None) -> list[TaskStatus] | None:
        if value is None:
            return None
        seen: list[TaskStatus] = []
        for item in value:
            if item not in seen:
                seen.append(item)
        return seen


class ExtensionSession(BaseModel):
    session_id: str


class ProfileResponse(BaseModel):
    email: str
    timezone: str
    theme: Literal["light", "dark"]
    font_size: Literal["small", "medium", "large"]
    week_start: int
    day_start_hour: int
    work_end_hour: int
    default_reminder_minutes: int
    reminder_channel: Literal["phone", "computer", "both"]
    siyuan_domain: str | None
    hidden_task_statuses: list[TaskStatus]
    created_at: datetime
