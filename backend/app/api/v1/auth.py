from fastapi import APIRouter, Depends, Request, Response

from app.config import Settings
from app.deps import COOKIE, current_user, get_auth_service, get_settings, presented_session
from app.domain.auth import AuthService
from app.models.settings import UserSettings
from app.models.user import User
from app.schemas.auth import (
    Credentials,
    ExtensionSession,
    ProfilePatch,
    ProfileResponse,
    RegisterRequest,
)

router = APIRouter(prefix="/auth", tags=["auth"])


def client_ip(request: Request) -> str | None:
    if request.client is None:
        return None
    return request.client.host


def profile_of(user: User, settings: UserSettings) -> ProfileResponse:
    return ProfileResponse.model_validate(
        {
            "email": user.email,
            "timezone": settings.timezone,
            "theme": settings.theme,
            "font_size": settings.font_size,
            "week_start": settings.week_start,
            "day_start_hour": settings.day_start_hour,
            "work_end_hour": settings.work_end_hour,
            "default_reminder_minutes": settings.default_reminder_minutes,
            "reminder_channel": settings.reminder_channel,
            "siyuan_domain": settings.siyuan_domain,
            "hidden_task_statuses": list(settings.hidden_task_statuses),
            "created_at": user.created_at,
        }
    )


def write_session_cookie(response: Response, settings: Settings, session_id: str) -> None:
    response.set_cookie(
        key=COOKIE,
        value=session_id,
        httponly=True,
        secure=settings.cookie_secure,
        samesite="lax",
        max_age=settings.refresh_ttl_seconds,
        path="/",
    )


def clear_session_cookie(response: Response, settings: Settings) -> None:
    response.delete_cookie(
        key=COOKIE,
        httponly=True,
        secure=settings.cookie_secure,
        samesite="lax",
        path="/",
    )


@router.post("/register", status_code=201)
async def register(
    body: RegisterRequest,
    request: Request,
    response: Response,
    auth: AuthService = Depends(get_auth_service),
    settings: Settings = Depends(get_settings),
) -> ProfileResponse:
    user, stored, session_id = await auth.register(
        body.email,
        body.password,
        body.timezone,
        request.headers.get("user-agent"),
        client_ip(request),
    )
    write_session_cookie(response, settings, session_id)
    return profile_of(user, stored)


@router.post("/login")
async def login(
    body: Credentials,
    request: Request,
    response: Response,
    auth: AuthService = Depends(get_auth_service),
    settings: Settings = Depends(get_settings),
) -> ProfileResponse:
    user, stored, session_id = await auth.login(
        body.email,
        body.password,
        request.headers.get("user-agent"),
        client_ip(request),
    )
    write_session_cookie(response, settings, session_id)
    return profile_of(user, stored)


@router.post("/extension/login", response_model=ExtensionSession)
async def extension_login(
    body: Credentials,
    request: Request,
    auth: AuthService = Depends(get_auth_service),
) -> ExtensionSession:
    _user, _stored, session_id = await auth.login(
        body.email,
        body.password,
        request.headers.get("user-agent"),
        client_ip(request),
    )
    return ExtensionSession(session_id=session_id)


@router.post("/refresh", status_code=204)
async def refresh(
    request: Request,
    response: Response,
    auth: AuthService = Depends(get_auth_service),
    settings: Settings = Depends(get_settings),
) -> None:
    session_id = await auth.refresh(
        request.cookies.get(COOKIE),
        request.headers.get("user-agent"),
        client_ip(request),
    )
    write_session_cookie(response, settings, session_id)


@router.post("/logout", status_code=204)
async def logout(
    request: Request,
    response: Response,
    auth: AuthService = Depends(get_auth_service),
    settings: Settings = Depends(get_settings),
) -> None:
    session_id, extension = presented_session(request)
    await auth.logout(session_id)
    if not extension:
        clear_session_cookie(response, settings)


@router.get("/me")
async def me(
    actor: tuple[User, UserSettings] = Depends(current_user),
) -> ProfileResponse:
    user, stored = actor
    return profile_of(user, stored)


@router.patch("/me")
async def patch_me(
    body: ProfilePatch,
    auth: AuthService = Depends(get_auth_service),
    actor: tuple[User, UserSettings] = Depends(current_user),
) -> ProfileResponse:
    user, _stored = actor
    updated = await auth.update_settings(user, body.model_dump(exclude_unset=True))
    return profile_of(user, updated)
