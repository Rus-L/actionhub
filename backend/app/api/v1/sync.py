from datetime import datetime

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.deps import current_user, get_db
from app.domain.sync import SyncService
from app.models.settings import UserSettings
from app.models.user import User
from app.schemas.sync import SyncChanges, SyncPush, SyncPushResult

router = APIRouter(tags=["sync"])


@router.post("/sync/push", response_model=SyncPushResult)
async def push_changes(
    body: SyncPush,
    user: tuple[User, UserSettings] = Depends(current_user),
    db: AsyncSession = Depends(get_db),
) -> SyncPushResult:
    applied = await SyncService(db).push(user[0], user[1], body.operations)
    return SyncPushResult(applied=applied)


@router.get("/sync/changes", response_model=SyncChanges)
async def pull_changes(
    since: datetime = Query(),
    user: tuple[User, UserSettings] = Depends(current_user),
    db: AsyncSession = Depends(get_db),
) -> SyncChanges:
    return await SyncService(db).changes(user[0], since)
