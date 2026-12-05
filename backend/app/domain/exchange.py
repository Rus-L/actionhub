"""Чтение календаря Exchange из профиля пользователя. В Exchange ничего не отправляется."""

import asyncio
import base64
import hashlib
import json
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from urllib.parse import urlparse, urlunparse
from uuid import UUID
from zoneinfo import ZoneInfo

import structlog
from cryptography.fernet import Fernet
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Settings, utcnow
from app.domain.errors import ExchangeRejected, ExchangeUnavailable, NotFound
from app.domain.ews import RemoteEvent, read_calendar, series_rule
from app.domain.recurrence import with_clock
from app.models.connection import CalendarConnection
from app.models.object import (
    EventDetails,
    EventOccurrenceExclusion,
    EventOccurrenceMove,
    NoteLink,
    ObjectItem,
    ObjectLabel,
)
from app.models.settings import UserSettings
from app.models.user import User

log = structlog.get_logger()

_PROVIDER = "exchange"
_WINDOW_PAST = timedelta(days=30)
_WINDOW_FUTURE = timedelta(days=180)
_MIN_GAP = timedelta(minutes=5)
_READ_ERROR = "Не удалось прочитать календарь Exchange"
Reader = Callable[[str, str, str, str, datetime, datetime], list[RemoteEvent]]


@dataclass
class ExchangeStatus:
    connected: bool
    server: str | None
    email: str | None
    username: str | None
    last_error: str | None


class ExchangeService:
    def __init__(self, db: AsyncSession, settings: Settings, read: Reader | None = None) -> None:
        self.db = db
        self.settings = settings
        self.read = read or read_calendar

    async def status(self, user: User) -> ExchangeStatus:
        return await self._status(user.id)

    async def connect(
        self, user: User, server: str, email: str, username: str, password: str
    ) -> ExchangeStatus:
        self._require_key()
        user_id = user.id
        endpoint = _endpoint(server)
        mailbox = email.strip()
        if "@" not in mailbox or " " in mailbox:
            raise ExchangeRejected("Укажите почту ящика")
        login = username.strip() or mailbox
        secret = password
        if not secret:
            current = await self._connection(user_id)
            stored = None if current is None else self._creds(current)
            secret = "" if stored is None else stored.get("password", "")
        if not secret:
            raise ExchangeRejected("Укажите пароль")
        try:
            await asyncio.to_thread(
                self.read, endpoint, mailbox, login, secret, utcnow(), utcnow() + timedelta(hours=1)
            )
        except Exception as exc:
            log.error("exchange_connect_failed", error=type(exc).__name__)
            raise ExchangeRejected(_failure(exc)) from None
        packed = _encrypt(
            self.settings.exchange_token_key,
            json.dumps(
                {"server": endpoint, "email": mailbox, "username": login, "password": secret}
            ),
        )
        row = await self._connection(user_id)
        if row is None:
            row = CalendarConnection(
                user_id=user_id,
                provider=_PROVIDER,
                credentials_encrypted=packed,
            )
            self.db.add(row)
        row.credentials_encrypted = packed
        row.external_calendar_id = endpoint
        row.calendar_name = mailbox
        row.last_error = None
        await self.db.commit()
        fresh = await self._connection(user_id)
        if fresh is not None:
            await self.pull(fresh, force=True)
        return await self._status(user_id)

    async def sync(self, user: User) -> ExchangeStatus:
        user_id = user.id
        row = await self._connection(user_id)
        if row is None:
            raise NotFound("Exchange не подключён")
        await self.pull(row, force=True)
        return await self._status(user_id)

    async def disconnect(self, user: User) -> None:
        user_id = user.id
        row = await self._connection(user_id)
        if row is None:
            return
        await self.db.execute(delete(CalendarConnection).where(CalendarConnection.id == row.id))
        await self._hide_imported(user_id)
        await self.db.commit()

    async def pull_due(self) -> None:
        pending = list(
            await self.db.execute(
                select(
                    CalendarConnection.id,
                    CalendarConnection.last_synced_at,
                    CalendarConnection.last_error,
                ).where(CalendarConnection.provider == _PROVIDER)
            )
        )
        for connection_id, synced, error in pending:
            if _recent(synced) and error is None:
                continue
            row = await self.db.get(CalendarConnection, connection_id)
            if row is not None:
                await self.pull(row, force=False)

    async def pull(self, row: CalendarConnection, force: bool) -> None:
        if not self.settings.exchange_token_key:
            return
        user_id = row.user_id
        try:
            creds = self._creds(row)
            start = utcnow() - _WINDOW_PAST
            end = utcnow() + _WINDOW_FUTURE
            items = await asyncio.to_thread(
                self.read,
                creds["server"],
                creds["email"],
                creds["username"],
                creds["password"],
                start,
                end,
            )
            seen: set[str] = set()
            zone = await self._zone(user_id)
            for item in items:
                if not item.external_id or (item.kind == "RecurringMaster" and not item.rrule):
                    continue
                seen.add(item.external_id)
                await self._upsert(user_id, item, zone)
            await self._hide_window(user_id, start, end, seen)
            fresh = await self._connection(user_id)
            if fresh is None:
                await self.db.commit()
                return
            fresh.last_error = None
            fresh.last_synced_at = utcnow()
            await self.db.commit()
        except Exception as exc:
            await self._failed(user_id, exc)

    async def _failed(self, user_id: UUID, exc: Exception) -> None:
        await self.db.rollback()
        fresh = await self._connection(user_id)
        if fresh is None:
            return
        fresh.last_error = _failure(exc)
        fresh.last_synced_at = utcnow()
        log.error("exchange_read_failed", error=type(exc).__name__)
        await self.db.commit()

    async def _upsert(self, user_id: UUID, item: RemoteEvent, zone: str) -> None:
        current = await self._event(user_id, item.external_id)
        rule = _rule(item, zone)
        if current is not None and current[0].updated_at >= item.modified_at:
            obj, details = current
            details.location = item.location
            details.attendees = item.attendees
            details.organizer = item.organizer
            details.response = item.response
            details.rrule = _kept_clock(rule, details.starts_at, item.starts_at, zone)
            if rule is not None and details.first_on is None:
                details.first_on = item.starts_at.astimezone(ZoneInfo(zone)).date()
            if _imported_markup(obj.description):
                obj.description = item.description
            await self._series_shape(obj.id, item)
            await self._adopt(user_id, obj.id, obj.title, item.covered)
            return
        now = utcnow()
        title = item.title.strip()[:500] or "Без названия"
        if current is None:
            obj = ObjectItem(
                user_id=user_id,
                type="event",
                title=title,
                description=item.description,
                source=_PROVIDER,
                created_at=now,
                updated_at=now,
            )
            self.db.add(obj)
            await self.db.flush()
            self.db.add(
                EventDetails(
                    object_id=obj.id,
                    starts_at=item.starts_at,
                    ends_at=item.ends_at,
                    provider=_PROVIDER,
                    external_id=item.external_id,
                    location=item.location,
                    attendees=item.attendees,
                    organizer=item.organizer,
                    response=item.response,
                    rrule=rule,
                    first_on=item.starts_at.astimezone(ZoneInfo(zone)).date() if rule else None,
                )
            )
            await self._series_shape(obj.id, item)
            await self._adopt(user_id, obj.id, title, item.covered)
            return
        obj, details = current
        obj.title = title
        obj.description = item.description
        obj.deleted_at = None
        obj.updated_at = now
        details.starts_at = item.starts_at
        details.ends_at = item.ends_at
        details.rrule = rule
        details.first_on = item.starts_at.astimezone(ZoneInfo(zone)).date() if rule else None
        details.location = item.location
        details.attendees = item.attendees
        details.organizer = item.organizer
        details.response = item.response
        await self._series_shape(obj.id, item)
        await self._adopt(user_id, obj.id, title, item.covered)

    async def _hide_window(
        self, user_id: UUID, start: datetime, end: datetime, seen: set[str]
    ) -> None:
        rows = await self.db.execute(
            select(ObjectItem, EventDetails)
            .join(EventDetails, EventDetails.object_id == ObjectItem.id)
            .where(
                ObjectItem.user_id == user_id,
                ObjectItem.source == _PROVIDER,
                ObjectItem.deleted_at.is_(None),
                EventDetails.starts_at >= start,
                EventDetails.starts_at < end,
            )
        )
        now = utcnow()
        for obj, details in rows.all():
            if details.external_id not in seen:
                obj.deleted_at = now
                obj.updated_at = now

    async def _hide_imported(self, user_id: UUID) -> None:
        rows = await self.db.execute(
            select(ObjectItem).where(
                ObjectItem.user_id == user_id,
                ObjectItem.source == _PROVIDER,
                ObjectItem.deleted_at.is_(None),
            )
        )
        now = utcnow()
        for obj in rows.scalars():
            obj.deleted_at = now
            obj.updated_at = now

    async def _event(self, user_id: UUID, external: str) -> tuple[ObjectItem, EventDetails] | None:
        row = (
            await self.db.execute(
                select(ObjectItem, EventDetails)
                .join(EventDetails, EventDetails.object_id == ObjectItem.id)
                .where(
                    ObjectItem.user_id == user_id,
                    EventDetails.provider == _PROVIDER,
                    EventDetails.external_id == external,
                )
            )
        ).first()
        return None if row is None else (row[0], row[1])

    async def _zone(self, user_id: UUID) -> str:
        settings = await self.db.get(UserSettings, user_id)
        return settings.timezone if settings is not None else "UTC"

    async def _series_shape(self, event_id: UUID, item: RemoteEvent) -> None:
        if not item.rrule:
            return
        await self.db.execute(
            delete(EventOccurrenceExclusion).where(EventOccurrenceExclusion.event_id == event_id)
        )
        await self.db.execute(
            delete(EventOccurrenceMove).where(EventOccurrenceMove.event_id == event_id)
        )
        removed = {stamp.replace(microsecond=0) for stamp in item.removed}
        for stamp in removed:
            self.db.add(EventOccurrenceExclusion(event_id=event_id, original_starts_at=stamp))
        seen: set[datetime] = set()
        for original, starts, ends in item.shifted:
            original = original.replace(microsecond=0)
            if original in removed or original in seen:
                continue
            seen.add(original)
            self.db.add(
                EventOccurrenceMove(
                    event_id=event_id,
                    original_starts_at=original,
                    starts_at=starts,
                    ends_at=ends,
                )
            )

    async def _adopt(
        self, user_id: UUID, series_id: UUID, title: str, covered: tuple[datetime, ...]
    ) -> None:
        if not covered:
            return
        rows = await self.db.execute(
            select(ObjectItem.id)
            .join(EventDetails, EventDetails.object_id == ObjectItem.id)
            .where(
                ObjectItem.user_id == user_id,
                ObjectItem.source == _PROVIDER,
                ObjectItem.deleted_at.is_(None),
                ObjectItem.id != series_id,
                ObjectItem.title == title,
                EventDetails.starts_at.in_(covered),
            )
        )
        for (old_id,) in rows.all():
            await self._move_labels(old_id, series_id)
            await self._move_notes(old_id, series_id)

    async def _move_labels(self, old_id: UUID, series_id: UUID) -> None:
        rows = list(
            await self.db.scalars(select(ObjectLabel).where(ObjectLabel.object_id == old_id))
        )
        for row in rows:
            kept = await self.db.scalar(
                select(ObjectLabel).where(
                    ObjectLabel.object_id == series_id,
                    ObjectLabel.label_id == row.label_id,
                )
            )
            if kept is None:
                self.db.add(ObjectLabel(object_id=series_id, label_id=row.label_id))
            await self.db.delete(row)

    async def _move_notes(self, old_id: UUID, series_id: UUID) -> None:
        rows = list(await self.db.scalars(select(NoteLink).where(NoteLink.object_id == old_id)))
        for row in rows:
            kept = await self.db.scalar(
                select(NoteLink).where(
                    NoteLink.note_id == row.note_id,
                    NoteLink.object_id == series_id,
                )
            )
            if kept is None and row.note_id != series_id:
                self.db.add(
                    NoteLink(note_id=row.note_id, object_id=series_id, created_at=row.created_at)
                )
            await self.db.delete(row)

    async def _connection(self, user_id: UUID) -> CalendarConnection | None:
        return await self.db.scalar(
            select(CalendarConnection).where(
                CalendarConnection.user_id == user_id,
                CalendarConnection.provider == _PROVIDER,
            )
        )

    async def _status(self, user_id: UUID) -> ExchangeStatus:
        row = await self._connection(user_id)
        if row is None:
            return ExchangeStatus(False, None, None, None, None)
        creds = self._creds(row)
        return ExchangeStatus(
            connected=True,
            server=row.external_calendar_id,
            email=row.calendar_name,
            username=creds.get("username") or row.calendar_name,
            last_error=row.last_error,
        )

    def _creds(self, row: CalendarConnection) -> dict[str, str]:
        if not self.settings.exchange_token_key:
            return {}
        try:
            payload = json.loads(
                _decrypt(self.settings.exchange_token_key, row.credentials_encrypted)
            )
        except Exception:
            return {}
        if not isinstance(payload, dict):
            return {}
        return {str(key): str(value) for key, value in payload.items()}

    def _require_key(self) -> None:
        if not self.settings.exchange_token_key:
            raise ExchangeUnavailable()


def _rule(item: RemoteEvent, zone: str) -> str | None:
    if not item.rrule:
        return None
    return series_rule(item.rrule, item.starts_at, zone, item.until_on, item.repeat_count)


def _kept_clock(rule: str | None, kept: datetime, remote: datetime, zone: str) -> str | None:
    if rule is None:
        return None
    left = kept.astimezone(UTC).replace(microsecond=0)
    right = remote.astimezone(UTC).replace(microsecond=0)
    same = left == right
    if same:
        return rule
    local = kept.astimezone(ZoneInfo(zone))
    return with_clock(rule, local.hour, local.minute)


def _endpoint(value: str) -> str:
    text = value.strip()
    if not text:
        raise ExchangeRejected("Укажите сервер Exchange")
    if "://" not in text:
        text = f"https://{text}"
    parsed = urlparse(text)
    if parsed.scheme not in {"https", "http"} or not parsed.netloc:
        raise ExchangeRejected("Укажите сервер Exchange")
    path = parsed.path.rstrip("/")
    if not path.lower().endswith("exchange.asmx"):
        path = f"{path}/EWS/Exchange.asmx" if path else "/EWS/Exchange.asmx"
    return urlunparse((parsed.scheme, parsed.netloc, path, "", "", ""))


def _imported_markup(text: str | None) -> bool:
    if not text:
        return False
    return any(mark in text for mark in ("&nbsp;", "&lt;", "&gt;", "&amp;", "&#", "<"))


def _recent(moment: datetime | None) -> bool:
    return moment is not None and utcnow() - moment < _MIN_GAP


def _failure(exc: Exception) -> str:
    name = type(exc).__name__
    if name in {"UnauthorizedError", "ErrorInvalidCredentials", "ErrorAccessDenied"}:
        return "Неверная учётная запись или пароль"
    if name in {"TransportError", "ErrorTimeoutExpired", "TimeoutError", "ConnectionError"}:
        return "Сервер Exchange недоступен"
    if isinstance(exc, ExchangeRejected):
        return exc.message
    return _READ_ERROR


def _encrypt(secret: str, text: str) -> str:
    return _box(secret).encrypt(text.encode()).decode()


def _decrypt(secret: str, text: str) -> str:
    return _box(secret).decrypt(text.encode()).decode()


def _box(secret: str) -> Fernet:
    digest = hashlib.sha256(secret.encode()).digest()
    return Fernet(base64.urlsafe_b64encode(digest))
