from fastapi import APIRouter

from app.api.v1.auth import router as auth_router
from app.api.v1.exchange import router as exchange_router
from app.api.v1.notices import router as notices_router
from app.api.v1.push import router as push_router
from app.api.v1.ritual import router as ritual_router
from app.api.v1.sync import router as sync_router
from app.api.v1.work import router as work_router

api = APIRouter(prefix="/api/v1")
api.include_router(auth_router)
api.include_router(work_router)
api.include_router(ritual_router)
api.include_router(sync_router)
api.include_router(exchange_router)
api.include_router(notices_router)
api.include_router(push_router)
