from uuid import UUID

from fastapi import APIRouter, Depends

from app.config import Settings
from app.deps import current_user, get_notice_service
from app.domain.notices import NoticeService
from app.models.settings import UserSettings
from app.models.user import User
from app.schemas.notices import NoticeResponse, ReminderResponse, ReminderWrite
from app.services.push import WebPushGateway

router = APIRouter(tags=["notices"])


@router.get("/notifications", response_model=list[NoticeResponse])
async def list_notifications(
    user: tuple[User, UserSettings] = Depends(current_user),
    notices: NoticeService = Depends(get_notice_service),
) -> list[NoticeResponse]:
    rows = await notices.list_notices(user[0], user[1])
    return [NoticeResponse.model_validate(row, from_attributes=True) for row in rows]


@router.post("/notifications/{notice_id}/seen", response_model=NoticeResponse)
async def see_notification(
    notice_id: UUID,
    user: tuple[User, UserSettings] = Depends(current_user),
    notices: NoticeService = Depends(get_notice_service),
) -> NoticeResponse:
    row = await notices.see(user[0], user[1], notice_id)
    return NoticeResponse.model_validate(row, from_attributes=True)


@router.get("/reminders", response_model=list[ReminderResponse])
async def list_reminders(
    object_id: UUID,
    user: tuple[User, UserSettings] = Depends(current_user),
    notices: NoticeService = Depends(get_notice_service),
) -> list[ReminderResponse]:
    rows = await notices.list_reminders(user[0], object_id)
    return [ReminderResponse.model_validate(row, from_attributes=True) for row in rows]


@router.put("/reminders", response_model=ReminderResponse | None)
async def set_reminder(
    body: ReminderWrite,
    user: tuple[User, UserSettings] = Depends(current_user),
    notices: NoticeService = Depends(get_notice_service),
) -> ReminderResponse | None:
    row = await notices.set_reminder(
        user[0],
        user[1],
        body.object_id,
        body.block_id,
        body.mode,
        body.offset_minutes,
        body.rrule,
        body.channel,
        body.offsets,
    )
    if row is None:
        return None
    return ReminderResponse.model_validate(row, from_attributes=True)


def bind_scheduler(scheduler: object, session_factory: object, settings: Settings) -> None:
    async def tick() -> None:
        from structlog import get_logger

        log = get_logger()
        try:
            from app.domain.archive import archive_done_tasks

            async with session_factory() as db:  # type: ignore[operator]
                await archive_done_tasks(db)
        except Exception as exc:
            log.error("archive_tick_failed", error=str(exc))
        try:
            async with session_factory() as db:  # type: ignore[operator]
                service = NoticeService(
                    db,
                    settings.scheduler_horizon_days,
                    WebPushGateway(settings),
                    settings.push_ttl_seconds,
                    settings.push_retry_delays,
                    settings.push_retry_max,
                )
                await service.run_all()
        except Exception as exc:
            log.error("notices_tick_failed", error=str(exc))
        try:
            from app.domain.travel import refresh_travel

            async with session_factory() as db:  # type: ignore[operator]
                await refresh_travel(db, settings, WebPushGateway(settings))
        except Exception as exc:
            log.error("travel_tick_failed", error=str(exc))
        try:
            from app.domain.exchange import ExchangeService

            async with session_factory() as db:  # type: ignore[operator]
                await ExchangeService(db, settings).pull_due()
        except Exception as exc:
            log.error("exchange_tick_failed", error=type(exc).__name__)

    scheduler.add_job(tick, "interval", seconds=30, id="notices", max_instances=1, coalesce=True)  # type: ignore[attr-defined]
