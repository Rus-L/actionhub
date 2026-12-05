"""Browser push subscriptions. Logout does not remove them."""

from dataclasses import dataclass
from datetime import datetime
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Settings, utcnow
from app.domain.errors import InvalidPushSubscription, PushNotConfigured, SubscriptionLimit
from app.models.push import PushSubscription
from app.models.user import User

LIMIT = 10


@dataclass
class SubscriptionView:
    id: UUID
    endpoint: str
    user_agent: str
    created_at: datetime
    last_seen_at: datetime


class SubscriptionService:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    def public_key(self, settings: Settings) -> str:
        if not settings.vapid_public_key or not settings.vapid_private_key:
            raise PushNotConfigured()
        return settings.vapid_public_key

    async def list_for(self, user: User) -> list[SubscriptionView]:
        rows = await self.db.scalars(
            select(PushSubscription)
            .where(PushSubscription.user_id == user.id)
            .order_by(PushSubscription.created_at)
        )
        return [_view(row) for row in rows]

    async def subscribe(
        self, user: User, endpoint: str, p256dh: str, auth: str, user_agent: str
    ) -> SubscriptionView:
        if not endpoint.strip() or not p256dh.strip() or not auth.strip():
            raise InvalidPushSubscription()
        moment = utcnow()
        existing = await self.db.scalar(
            select(PushSubscription).where(PushSubscription.endpoint == endpoint)
        )
        if existing is not None and existing.user_id == user.id:
            existing.p256dh = p256dh
            existing.auth = auth
            existing.user_agent = user_agent
            existing.last_seen_at = moment
            await self.db.commit()
            return _view(existing)
        count = await self.db.scalar(
            select(func.count())
            .select_from(PushSubscription)
            .where(PushSubscription.user_id == user.id)
        )
        if int(count or 0) >= LIMIT:
            raise SubscriptionLimit()
        if existing is None:
            existing = PushSubscription(
                user_id=user.id,
                endpoint=endpoint,
                p256dh=p256dh,
                auth=auth,
                user_agent=user_agent,
                created_at=moment,
                last_seen_at=moment,
            )
            self.db.add(existing)
        else:
            existing.user_id = user.id
            existing.p256dh = p256dh
            existing.auth = auth
            existing.user_agent = user_agent
            existing.last_seen_at = moment
        await self.db.commit()
        await self.db.refresh(existing)
        return _view(existing)

    async def unsubscribe(self, user: User, endpoint: str) -> None:
        row = await self.db.scalar(
            select(PushSubscription).where(
                PushSubscription.endpoint == endpoint,
                PushSubscription.user_id == user.id,
            )
        )
        if row is not None:
            await self.db.delete(row)
            await self.db.commit()


def _view(row: PushSubscription) -> SubscriptionView:
    return SubscriptionView(row.id, row.endpoint, row.user_agent, row.created_at, row.last_seen_at)
