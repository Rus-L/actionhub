"""След жёсткого удаления, чтобы другое устройство увидело его по since."""

from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from app.config import utcnow
from app.models.sync import SyncTombstone


def mark_deleted(db: AsyncSession, user_id: UUID, kind: str, entity_id: UUID) -> None:
    db.add(
        SyncTombstone(
            user_id=user_id,
            kind=kind,
            entity_id=entity_id,
            deleted_at=utcnow(),
        )
    )
