import secrets
from datetime import timedelta
from hashlib import sha256

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Settings, utcnow
from app.core.security import hash_password, hasher_from, verify_password
from app.domain.errors import (
    AccessExpired,
    EmailTaken,
    InvalidCredentials,
    InvalidReminderMinutes,
    InvalidWorkHours,
    RateLimited,
    SessionInvalid,
)
from app.domain.links import normalize_domain
from app.domain.rate_limit import SlidingWindow
from app.domain.timezones import require_timezone
from app.models.session import Session
from app.models.settings import UserSettings
from app.models.user import User

SESSION_ID_BYTES = 32


def new_secret() -> str:
    return secrets.token_urlsafe(SESSION_ID_BYTES)


def hash_refresh(token: str) -> str:
    return sha256(token.encode()).hexdigest()


class AuthService:
    def __init__(
        self,
        db: AsyncSession,
        settings: Settings,
        login_attempts: SlidingWindow,
        register_attempts: SlidingWindow,
    ) -> None:
        self.db = db
        self.settings = settings
        self.login_attempts = login_attempts
        self.register_attempts = register_attempts

    async def register(
        self,
        email: str,
        password: str,
        timezone: str,
        user_agent: str | None,
        ip: str | None,
    ) -> tuple[User, UserSettings, str]:
        if not self.register_attempts.allow(ip or "unknown"):
            raise RateLimited()
        zone = require_timezone(timezone)
        user = User(
            email=email,
            password_hash=hash_password(hasher_from(self.settings), password),
            created_at=utcnow(),
        )
        self.db.add(user)
        try:
            await self.db.flush()
        except IntegrityError as exc:
            await self.db.rollback()
            raise EmailTaken() from exc
        stored = UserSettings(
            user_id=user.id,
            timezone=zone,
            theme="light",
            font_size="medium",
            week_start=1,
            day_start_hour=8,
            work_end_hour=18,
            default_reminder_minutes=15,
            reminder_channel="both",
            hidden_task_statuses=[],
        )
        self.db.add(stored)
        session_id = await self._open_session(user, user_agent, ip)
        await self.db.commit()
        return user, stored, session_id

    async def login(
        self,
        email: str,
        password: str,
        user_agent: str | None,
        ip: str | None,
    ) -> tuple[User, UserSettings, str]:
        key = ip or "unknown"
        if self.login_attempts.blocked(key):
            raise RateLimited()
        user = await self._user_by_email(email)
        if user is None:
            self.login_attempts.add(key)
            raise InvalidCredentials()
        try:
            verify_password(hasher_from(self.settings), user.password_hash, password)
        except InvalidCredentials:
            self.login_attempts.add(key)
            raise
        stored = await self._settings(user.id)
        session_id = await self._open_session(user, user_agent, ip)
        await self.db.commit()
        return user, stored, session_id

    async def refresh(self, session_id: str | None, user_agent: str | None, ip: str | None) -> str:
        current = await self._live_session(session_id, require_access=False)
        current.revoked_at = utcnow()
        user = await self.db.get(User, current.user_id)
        if user is None:
            raise SessionInvalid()
        new_id = await self._open_session(user, user_agent, ip)
        await self.db.commit()
        return new_id

    async def logout(self, session_id: str | None) -> None:
        if not session_id:
            return
        current = await self.db.get(Session, session_id)
        if current is not None and current.revoked_at is None:
            current.revoked_at = utcnow()
            await self.db.commit()

    async def current_user(self, session_id: str | None) -> tuple[User, UserSettings]:
        current = await self._live_session(session_id, require_access=True)
        user = await self.db.get(User, current.user_id)
        if user is None:
            raise SessionInvalid()
        return user, await self._settings(user.id)

    async def update_settings(self, user: User, changes: dict[str, object]) -> UserSettings:
        stored = await self._settings(user.id)
        if changes.get("timezone") is not None:
            stored.timezone = require_timezone(str(changes["timezone"]))
        if changes.get("day_start_hour") is None:
            start = stored.day_start_hour
        else:
            start = int(changes["day_start_hour"])
        if changes.get("work_end_hour") is None:
            end = stored.work_end_hour
        else:
            end = int(changes["work_end_hour"])
        if end <= start:
            raise InvalidWorkHours()
        stored.day_start_hour = start
        stored.work_end_hour = end
        for field in ("theme", "font_size", "week_start"):
            if changes.get(field) is not None:
                setattr(stored, field, changes[field])
        if "default_reminder_minutes" in changes:
            minutes = changes["default_reminder_minutes"]
            if (
                not isinstance(minutes, int)
                or isinstance(minutes, bool)
                or not 1 <= minutes <= 1440
            ):
                raise InvalidReminderMinutes()
            stored.default_reminder_minutes = minutes
        if changes.get("reminder_channel") in {"phone", "computer", "both"}:
            stored.reminder_channel = str(changes["reminder_channel"])
        if "siyuan_domain" in changes:
            stored.siyuan_domain = normalize_domain(changes["siyuan_domain"])
        stored.updated_at = utcnow()
        if "hidden_task_statuses" in changes:
            raw = changes["hidden_task_statuses"]
            stored.hidden_task_statuses = (
                [str(item) for item in raw] if isinstance(raw, list) else []
            )
        await self.db.commit()
        await self.db.refresh(stored)
        return stored

    async def _open_session(self, user: User, user_agent: str | None, ip: str | None) -> str:
        now = utcnow()
        session_id = new_secret()
        self.db.add(
            Session(
                id=session_id,
                user_id=user.id,
                refresh_token_hash=hash_refresh(new_secret()),
                access_exp=now + timedelta(seconds=self.settings.access_ttl_seconds),
                refresh_exp=now + timedelta(seconds=self.settings.refresh_ttl_seconds),
                created_at=now,
                user_agent=(user_agent or "")[:512] or None,
                ip=(ip or "")[:64] or None,
            )
        )
        await self.db.flush()
        return session_id

    async def _live_session(self, session_id: str | None, require_access: bool) -> Session:
        if not session_id:
            raise SessionInvalid()
        current = await self.db.get(Session, session_id)
        now = utcnow()
        if current is None or current.revoked_at is not None or current.refresh_exp <= now:
            raise SessionInvalid()
        if require_access and current.access_exp <= now:
            raise AccessExpired()
        return current

    async def _user_by_email(self, email: str) -> User | None:
        result = await self.db.scalars(select(User).where(User.email == email))
        return result.first()

    async def _settings(self, user_id: object) -> UserSettings:
        stored = await self.db.get(UserSettings, user_id)
        if stored is None:
            raise SessionInvalid()
        return stored
