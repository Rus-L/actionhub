from datetime import timedelta

from httpx import AsyncClient
from sqlalchemy import select, update

from alembic import command
from app.config import utcnow
from app.models.session import Session
from app.models.user import User


async def register(
    client: AsyncClient,
    email: str = "a@example.com",
    password: str = "password10",
) -> dict:
    response = await client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": password, "timezone": "Europe/Moscow"},
    )
    assert response.status_code == 201, response.text
    return response.json()


async def test_register_logs_in_and_stores_argon2_and_timezone(client: AsyncClient) -> None:
    body = await register(client)
    assert body["email"] == "a@example.com"
    assert body["timezone"] == "Europe/Moscow"
    assert body["theme"] == "light"
    assert body["font_size"] == "medium"
    assert "password" not in body
    assert "access_token" not in body
    assert "refresh" not in body
    cookie = client.cookies.get("session_id")
    assert cookie is not None
    assert len(cookie) >= 43
    me = await client.get("/api/v1/auth/me")
    assert me.status_code == 200
    assert me.json()["email"] == "a@example.com"
    application = client.app_under_test  # type: ignore[attr-defined]
    async with application.state.session_factory() as db:
        user = (await db.scalars(select(User).where(User.email == "a@example.com"))).one()
    assert user.password_hash.startswith("$argon2id$")
    assert "password10" not in user.password_hash


async def test_short_password_and_unknown_timezone_and_duplicate_email(client: AsyncClient) -> None:
    short = await client.post(
        "/api/v1/auth/register",
        json={"email": "short@example.com", "password": "short", "timezone": "Europe/Moscow"},
    )
    assert short.status_code == 422
    assert short.json()["message"] == "Неверный email или пароль"
    bad_zone = await client.post(
        "/api/v1/auth/register",
        json={"email": "zone@example.com", "password": "password10", "timezone": "Not/AZone"},
    )
    assert bad_zone.status_code == 422
    assert bad_zone.json()["code"] == "invalid_timezone"
    await register(client, "dup@example.com")
    again = await client.post(
        "/api/v1/auth/register",
        json={"email": "dup@example.com", "password": "password10", "timezone": "Europe/Moscow"},
    )
    assert again.status_code == 409


async def test_wrong_password_does_not_open_session(client: AsyncClient) -> None:
    await register(client)
    client.cookies.clear()
    response = await client.post(
        "/api/v1/auth/login",
        json={"email": "a@example.com", "password": "wrong-password"},
    )
    assert response.status_code == 401
    assert response.cookies.get("session_id") is None
    assert (await client.get("/api/v1/auth/me")).status_code == 401


async def test_logout_revokes_session(client: AsyncClient) -> None:
    await register(client)
    session_id = client.cookies.get("session_id")
    logout = await client.post("/api/v1/auth/logout")
    assert logout.status_code == 204
    assert "httponly" in logout.headers["set-cookie"].lower()
    me = await client.get("/api/v1/auth/me")
    assert me.status_code == 401
    application = client.app_under_test  # type: ignore[attr-defined]
    async with application.state.session_factory() as db:
        row = await db.get(Session, session_id)
    assert row is not None
    assert row.revoked_at is not None


async def test_refresh_rotation_retires_previous_session(client: AsyncClient) -> None:
    await register(client)
    previous = client.cookies.get("session_id")
    refreshed = await client.post("/api/v1/auth/refresh")
    assert refreshed.status_code == 204
    assert client.cookies.get("session_id") != previous
    assert (await client.get("/api/v1/auth/me")).status_code == 200
    client.cookies.clear()
    client.cookies.set("session_id", previous)
    assert (await client.get("/api/v1/auth/me")).status_code == 401
    assert (await client.post("/api/v1/auth/refresh")).status_code == 401


async def test_expired_access_refreshes_and_expired_refresh_does_not(client: AsyncClient) -> None:
    await register(client)
    session_id = client.cookies.get("session_id")
    application = client.app_under_test  # type: ignore[attr-defined]
    async with application.state.session_factory() as db:
        await db.execute(
            update(Session)
            .where(Session.id == session_id)
            .values(access_exp=utcnow() - timedelta(seconds=5))
        )
        await db.commit()
    denied = await client.get("/api/v1/auth/me")
    assert denied.status_code == 401
    assert denied.json()["code"] == "access_expired"
    assert (await client.post("/api/v1/auth/refresh")).status_code == 204
    assert (await client.get("/api/v1/auth/me")).status_code == 200
    current = client.cookies.get("session_id")
    async with application.state.session_factory() as db:
        await db.execute(
            update(Session)
            .where(Session.id == current)
            .values(refresh_exp=utcnow() - timedelta(seconds=5))
        )
        await db.commit()
    assert (await client.post("/api/v1/auth/refresh")).status_code == 401
    assert (await client.get("/api/v1/auth/me")).status_code == 401


async def test_accounts_do_not_see_each_other(client: AsyncClient) -> None:
    await register(client, "one@example.com")
    patched = await client.patch("/api/v1/auth/me", json={"theme": "dark", "font_size": "large"})
    assert patched.status_code == 200
    assert patched.json()["theme"] == "dark"
    client.cookies.clear()
    await register(client, "two@example.com")
    mine = await client.get("/api/v1/auth/me")
    assert mine.json()["email"] == "two@example.com"
    assert mine.json()["theme"] == "light"


async def test_work_hours_are_saved_and_end_after_start(client: AsyncClient) -> None:
    body = await register(client, "hours@example.com")
    assert body["day_start_hour"] == 8
    assert body["work_end_hour"] == 18
    saved = await client.patch("/api/v1/auth/me", json={"day_start_hour": 9, "work_end_hour": 17})
    assert saved.status_code == 200
    assert saved.json()["work_end_hour"] == 17
    rejected = await client.patch("/api/v1/auth/me", json={"work_end_hour": 9})
    assert rejected.status_code == 422
    assert rejected.json()["code"] == "invalid_work_hours"


async def test_hidden_task_statuses_are_saved(client: AsyncClient) -> None:
    body = await register(client, "hide@example.com")
    assert body["hidden_task_statuses"] == []
    saved = await client.patch(
        "/api/v1/auth/me",
        json={"hidden_task_statuses": ["done", "done", "archived"]},
    )
    assert saved.status_code == 200, saved.text
    assert saved.json()["hidden_task_statuses"] == ["done", "archived"]
    rejected = await client.patch("/api/v1/auth/me", json={"hidden_task_statuses": ["later"]})
    assert rejected.status_code == 422


async def test_login_failure_limit(client: AsyncClient) -> None:
    await register(client, "limit@example.com")
    client.cookies.clear()
    for _ in range(3):
        response = await client.post(
            "/api/v1/auth/login",
            json={"email": "limit@example.com", "password": "wrong-password"},
        )
        assert response.status_code == 401
    blocked = await client.post(
        "/api/v1/auth/login",
        json={"email": "limit@example.com", "password": "password10"},
    )
    assert blocked.status_code == 429


async def test_extension_login_does_not_use_the_site_cookie(client: AsyncClient) -> None:
    await register(client, "extension@example.com")
    site = client.cookies.get("session_id")
    assert site is not None
    signed = await client.post(
        "/api/v1/auth/extension/login",
        json={"email": "extension@example.com", "password": "password10"},
    )
    assert signed.status_code == 200, signed.text
    assert "session_id" not in signed.cookies
    assert "set-cookie" not in signed.headers
    token = signed.json()["session_id"]
    assert token != site
    assert len(token) >= 43
    assert "password" not in signed.json()
    header = {"X-Extension-Session": token}
    me = await client.get("/api/v1/auth/me", headers=header)
    assert me.status_code == 200
    assert me.json()["email"] == "extension@example.com"
    created = await client.post(
        "/api/v1/tasks",
        headers=header,
        json={"title": "Страница", "links": ["https://example.com/a"], "description": "абзац"},
    )
    assert created.status_code == 201, created.text
    assert created.json()["title"] == "Страница"
    assert created.json()["links"] == ["https://example.com/a"]
    assert created.json()["description"] == "абзац"
    gone = await client.post("/api/v1/auth/logout", headers=header)
    assert gone.status_code == 204
    assert "set-cookie" not in gone.headers
    assert client.cookies.get("session_id") == site
    assert (await client.get("/api/v1/auth/me", headers=header)).status_code == 401
    still = await client.get("/api/v1/auth/me")
    assert still.status_code == 200
    assert still.json()["email"] == "extension@example.com"


async def test_migration_downgrade_and_upgrade(migrated, postgres_url: str) -> None:
    command.downgrade(migrated, "-1")
    command.upgrade(migrated, "head")
    assert postgres_url.startswith("postgresql+asyncpg://")
