from contextlib import asynccontextmanager

import structlog
from apscheduler.schedulers.asyncio import AsyncIOScheduler
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.api.v1.notices import bind_scheduler
from app.api.v1.router import api
from app.config import Settings, json_error
from app.core.logging import configure_logging
from app.domain.errors import AppError
from app.domain.rate_limit import SlidingWindow

configure_logging()
log = structlog.get_logger()


def create_app(settings: Settings | None = None) -> FastAPI:
    current = settings or Settings()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        engine = create_async_engine(current.database_url, pool_pre_ping=True)
        app.state.engine = engine
        app.state.session_factory = async_sessionmaker(engine, expire_on_commit=False)
        scheduler = AsyncIOScheduler()
        bind_scheduler(scheduler, app.state.session_factory, current)
        scheduler.start()
        app.state.scheduler = scheduler
        yield
        scheduler.shutdown(wait=False)
        await engine.dispose()

    app = FastAPI(title="Action Hub", lifespan=lifespan)
    app.state.settings = current
    app.state.login_attempts = SlidingWindow(
        current.login_fail_limit, current.login_fail_window_seconds
    )
    app.state.register_attempts = SlidingWindow(
        current.register_limit, current.register_window_seconds
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=current.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    app.include_router(api)

    @app.exception_handler(AppError)
    async def app_error(_request: Request, exc: AppError) -> JSONResponse:
        log.info("app_error", code=exc.code, status=exc.status)
        payload = json_error(exc.code, exc.message, exc.details)
        return JSONResponse(status_code=exc.status, content=payload)

    @app.exception_handler(RequestValidationError)
    async def validation_error(request: Request, exc: RequestValidationError) -> JSONResponse:
        auth_form = request.url.path in {
            "/api/v1/auth/login",
            "/api/v1/auth/register",
            "/api/v1/auth/extension/login",
        }
        message = "Неверный email или пароль" if auth_form else "Проверьте поля формы"
        return JSONResponse(
            status_code=422,
            content=json_error("validation_error", message, _jsonable(exc.errors())),
        )

    return app


def _jsonable(value: object) -> object:
    if isinstance(value, BaseException):
        return str(value)
    if isinstance(value, dict):
        return {str(key): _jsonable(item) for key, item in value.items()}
    if isinstance(value, list | tuple):
        return [_jsonable(item) for item in value]
    return value


app = create_app()
