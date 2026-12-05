from datetime import UTC, datetime
from typing import Any

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = "postgresql+asyncpg://actionhub:actionhub@172.28.0.10:5432/actionhub"
    cookie_secure: bool = False
    login_fail_limit: int = 10
    login_fail_window_seconds: int = 60
    register_limit: int = 10
    register_window_seconds: int = 60
    access_ttl_seconds: int = 900
    refresh_ttl_seconds: int = 2_592_000
    argon2_time_cost: int = 2
    argon2_memory_kib: int = 65536
    cors_origins: list[str] = Field(default_factory=lambda: ["http://localhost:5173"])
    scheduler_horizon_days: int = 14
    push_retry_delays: list[int] = Field(default_factory=lambda: [30, 120, 600, 3600])
    push_retry_max: int = 5
    push_ttl_seconds: int = 86400
    vapid_private_key: str = ""
    vapid_public_key: str = ""
    vapid_subject: str = "mailto:actionhub@localhost"
    exchange_token_key: str = ""

    def sync_database_url(self) -> str:
        return self.database_url.replace("postgresql+asyncpg", "postgresql+psycopg")


def utcnow() -> datetime:
    return datetime.now(UTC)


def json_error(code: str, message: str, details: Any = None) -> dict[str, Any]:
    return {"code": code, "message": message, "details": details}
