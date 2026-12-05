from fastapi import APIRouter, Depends, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Settings
from app.deps import current_user, get_db, get_settings
from app.domain.exchange import ExchangeService, ExchangeStatus
from app.models.settings import UserSettings
from app.models.user import User
from app.schemas.exchange import ExchangeStatusResponse, ExchangeWrite

router = APIRouter(tags=["exchange"])


def _shown(view: ExchangeStatus) -> ExchangeStatusResponse:
    return ExchangeStatusResponse.model_validate(view, from_attributes=True)


def _service(
    request: Request,
    db: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> ExchangeService:
    reader = getattr(request.app.state, "exchange_reader", None)
    return ExchangeService(db, settings, reader)


@router.get("/exchange", response_model=ExchangeStatusResponse)
async def read_exchange(
    user: tuple[User, UserSettings] = Depends(current_user),
    exchange: ExchangeService = Depends(_service),
) -> ExchangeStatusResponse:
    return _shown(await exchange.status(user[0]))


@router.put("/exchange", response_model=ExchangeStatusResponse)
async def connect_exchange(
    body: ExchangeWrite,
    user: tuple[User, UserSettings] = Depends(current_user),
    exchange: ExchangeService = Depends(_service),
) -> ExchangeStatusResponse:
    return _shown(
        await exchange.connect(user[0], body.server, body.email, body.username, body.password)
    )


@router.post("/exchange/sync", response_model=ExchangeStatusResponse)
async def sync_exchange(
    user: tuple[User, UserSettings] = Depends(current_user),
    exchange: ExchangeService = Depends(_service),
) -> ExchangeStatusResponse:
    return _shown(await exchange.sync(user[0]))


@router.delete("/exchange", status_code=204)
async def disconnect_exchange(
    user: tuple[User, UserSettings] = Depends(current_user),
    exchange: ExchangeService = Depends(_service),
) -> None:
    await exchange.disconnect(user[0])
