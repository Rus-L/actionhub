from fastapi import APIRouter, Depends, Request

from app.config import Settings
from app.deps import current_user, get_settings, get_subscription_service
from app.domain.subscriptions import SubscriptionService
from app.models.settings import UserSettings
from app.models.user import User
from app.schemas.push import (
    PushKeyResponse,
    PushSubscribe,
    PushSubscriptionResponse,
    PushUnsubscribe,
)

router = APIRouter(prefix="/push", tags=["push"])


@router.get("/key", response_model=PushKeyResponse)
async def public_key(
    settings: Settings = Depends(get_settings),
    subscriptions: SubscriptionService = Depends(get_subscription_service),
    _user: tuple[User, UserSettings] = Depends(current_user),
) -> PushKeyResponse:
    return PushKeyResponse(public_key=subscriptions.public_key(settings))


@router.get("/subscriptions", response_model=list[PushSubscriptionResponse])
async def list_subscriptions(
    user: tuple[User, UserSettings] = Depends(current_user),
    subscriptions: SubscriptionService = Depends(get_subscription_service),
) -> list[PushSubscriptionResponse]:
    rows = await subscriptions.list_for(user[0])
    return [PushSubscriptionResponse.model_validate(row, from_attributes=True) for row in rows]


@router.post("/subscribe", response_model=PushSubscriptionResponse, status_code=201)
async def subscribe(
    body: PushSubscribe,
    request: Request,
    user: tuple[User, UserSettings] = Depends(current_user),
    subscriptions: SubscriptionService = Depends(get_subscription_service),
) -> PushSubscriptionResponse:
    agent = request.headers.get("user-agent", "")[:500]
    row = await subscriptions.subscribe(
        user[0], body.endpoint, body.keys.p256dh, body.keys.auth, agent
    )
    return PushSubscriptionResponse.model_validate(row, from_attributes=True)


@router.delete("/unsubscribe", status_code=204)
async def unsubscribe(
    body: PushUnsubscribe,
    user: tuple[User, UserSettings] = Depends(current_user),
    subscriptions: SubscriptionService = Depends(get_subscription_service),
) -> None:
    await subscriptions.unsubscribe(user[0], body.endpoint)
