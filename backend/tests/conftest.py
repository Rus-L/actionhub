import os
from collections.abc import AsyncIterator

import docker
import pytest
from alembic.config import Config
from httpx import ASGITransport, AsyncClient
from sqlalchemy import text
from testcontainers.postgres import PostgresContainer

from alembic import command
from app.config import Settings
from app.main import create_app


def _async_url(container: PostgresContainer) -> str:
    # Адрес контейнера в сети Docker, порт Postgres внутри контейнера.
    client = docker.from_env()
    inspected = client.containers.get(container.get_wrapped_container().id)
    networks = inspected.attrs["NetworkSettings"]["Networks"]
    ip = next(item["IPAddress"] for item in networks.values() if item.get("IPAddress"))
    return f"postgresql+asyncpg://actionhub:actionhub@{ip}:5432/actionhub"


@pytest.fixture(scope="session")
def postgres_url() -> str:
    with PostgresContainer(
        "postgres:16",
        username="actionhub",
        password="actionhub",
        dbname="actionhub",
    ) as postgres:
        yield _async_url(postgres)


@pytest.fixture
def settings(postgres_url: str) -> Settings:
    return Settings(
        database_url=postgres_url,
        cookie_secure=False,
        login_fail_limit=3,
        login_fail_window_seconds=60,
        register_limit=5,
        register_window_seconds=60,
        access_ttl_seconds=900,
        refresh_ttl_seconds=3600,
        argon2_time_cost=1,
        argon2_memory_kib=8192,
        cors_origins=["http://localhost:5173"],
    )


@pytest.fixture
def alembic_config(postgres_url: str) -> Config:
    os.environ["DATABASE_URL"] = postgres_url
    config = Config("alembic.ini")
    sync_url = postgres_url.replace("postgresql+asyncpg", "postgresql+psycopg")
    config.set_main_option("sqlalchemy.url", sync_url)
    return config


@pytest.fixture
def migrated(alembic_config: Config) -> Config:
    command.upgrade(alembic_config, "head")
    return alembic_config


@pytest.fixture
async def client(settings: Settings, migrated: Config) -> AsyncIterator[AsyncClient]:
    application = create_app(settings)
    async with application.router.lifespan_context(application):
        async with application.state.session_factory() as db:
            await db.execute(text("TRUNCATE users CASCADE"))
            await db.commit()
        transport = ASGITransport(app=application)
        async with AsyncClient(transport=transport, base_url="http://test") as http:
            http.app_under_test = application  # type: ignore[attr-defined]
            yield http
        application.state.login_attempts.clear()
        application.state.register_attempts.clear()
