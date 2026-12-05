from fastapi import APIRouter, Depends

from app.deps import current_user, get_ritual_service
from app.domain.ritual import RitualService
from app.models.settings import UserSettings
from app.models.user import User
from app.schemas.ritual import RitualPickWrite, RitualResponse

router = APIRouter(tags=["ritual"])


def _shown(view: object) -> RitualResponse:
    return RitualResponse.model_validate(view, from_attributes=True)


@router.get("/ritual", response_model=RitualResponse)
async def read_ritual(
    user: tuple[User, UserSettings] = Depends(current_user),
    ritual: RitualService = Depends(get_ritual_service),
) -> RitualResponse:
    return _shown(await ritual.today(user[0], user[1]))


@router.put("/ritual/picks", response_model=RitualResponse)
async def choose_pick(
    body: RitualPickWrite,
    user: tuple[User, UserSettings] = Depends(current_user),
    ritual: RitualService = Depends(get_ritual_service),
) -> RitualResponse:
    return _shown(
        await ritual.choose(user[0], user[1], body.position, body.task_id, body.starts_at)
    )


@router.delete("/ritual/picks/{position}", response_model=RitualResponse)
async def clear_pick(
    position: int,
    user: tuple[User, UserSettings] = Depends(current_user),
    ritual: RitualService = Depends(get_ritual_service),
) -> RitualResponse:
    return _shown(await ritual.clear(user[0], user[1], position))


@router.post("/ritual/close", response_model=RitualResponse)
async def close_day(
    user: tuple[User, UserSettings] = Depends(current_user),
    ritual: RitualService = Depends(get_ritual_service),
) -> RitualResponse:
    return _shown(await ritual.close(user[0], user[1]))
