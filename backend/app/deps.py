from collections.abc import AsyncIterator

from fastapi import Depends, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Settings
from app.domain.auth import AuthService
from app.domain.notices import NoticeService
from app.domain.rate_limit import SlidingWindow
from app.domain.ritual import RitualService
from app.domain.subscriptions import SubscriptionService
from app.domain.work import WorkService
from app.models.settings import UserSettings
from app.models.user import User
from app.services.push import WebPushGateway

COOKIE = "session_id"


def get_settings(request: Request) -> Settings:
    return request.app.state.settings


def get_login_attempts(request: Request) -> SlidingWindow:
    return request.app.state.login_attempts


def get_register_attempts(request: Request) -> SlidingWindow:
    return request.app.state.register_attempts


async def get_db(request: Request) -> AsyncIterator[AsyncSession]:
    factory = request.app.state.session_factory
    async with factory() as session:
        try:
            yield session
        except Exception:
            await session.rollback()
            raise


def get_auth_service(
    db: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
    login_attempts: SlidingWindow = Depends(get_login_attempts),
    register_attempts: SlidingWindow = Depends(get_register_attempts),
) -> AuthService:
    return AuthService(db, settings, login_attempts, register_attempts)


def get_work_service(db: AsyncSession = Depends(get_db)) -> WorkService:
    return WorkService(db)


def get_ritual_service(db: AsyncSession = Depends(get_db)) -> RitualService:
    return RitualService(db)


def get_notice_service(
    db: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> NoticeService:
    return NoticeService(
        db,
        settings.scheduler_horizon_days,
        WebPushGateway(settings),
        settings.push_ttl_seconds,
        settings.push_retry_delays,
        settings.push_retry_max,
    )


def get_subscription_service(db: AsyncSession = Depends(get_db)) -> SubscriptionService:
    return SubscriptionService(db)


def presented_session(request: Request) -> tuple[str | None, bool]:
    header = request.headers.get("x-extension-session", "").strip()
    if header:
        return header, True
    return request.cookies.get(COOKIE), False


async def current_user(
    request: Request,
    auth: AuthService = Depends(get_auth_service),
) -> tuple[User, UserSettings]:
    session_id, _extension = presented_session(request)
    return await auth.current_user(session_id)
