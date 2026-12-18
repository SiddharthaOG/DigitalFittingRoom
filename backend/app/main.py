from __future__ import annotations

import logging
import re
from contextlib import asynccontextmanager
from uuid import uuid4

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.clothsy import ClothsyClient
from app.config import settings
from app.db import close_pool, get_pool, init_pool, probe_database
from app.request_limits import RequestBodyLimitMiddleware
from app.routes import router

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
logger = logging.getLogger("dfr")


@asynccontextmanager
async def lifespan(app: FastAPI):
    await init_pool()
    app.state.clothsy = None
    if not settings.clothsy_mock and settings.clothsy_api_key:
        app.state.clothsy = ClothsyClient(
            settings.clothsy_api_key,
            settings.clothsy_base_url,
            max_elapsed_seconds=settings.provider_max_elapsed_seconds,
        )
    elif not settings.clothsy_mock:
        logger.error("real_provider_mode_enabled_without_api_key")
    try:
        yield
    finally:
        client = getattr(app.state, "clothsy", None)
        if client is not None:
            await client.aclose()
        await close_pool()


app = FastAPI(
    title="DigitalFittingRoom API",
    version="1.0.0",
    description="Job-oriented fitting-room orchestration API. Mock mode is explicitly labelled.",
    lifespan=lifespan,
)
app.add_middleware(RequestBodyLimitMiddleware, max_bytes=settings.request_max_bytes)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization", "Idempotency-Key", "X-Correlation-ID"],
)
app.include_router(router)


@app.middleware("http")
async def correlation_id(request: Request, call_next):
    supplied = request.headers.get("x-correlation-id", "")
    correlation = supplied if re.fullmatch(r"[A-Za-z0-9._-]{8,64}", supplied) else uuid4().hex
    request.state.correlation_id = correlation
    response = await call_next(request)
    response.headers["X-Correlation-ID"] = correlation
    return response


@app.exception_handler(HTTPException)
async def http_error_handler(_request: Request, exc: HTTPException) -> JSONResponse:
    if isinstance(exc.detail, dict) and "error" in exc.detail and "code" in exc.detail:
        body = exc.detail
    else:
        body = {"error": str(exc.detail), "code": "HTTP_ERROR"}
    return JSONResponse(status_code=exc.status_code, content=body, headers=exc.headers)


@app.exception_handler(RequestValidationError)
async def validation_error_handler(_request: Request, exc: RequestValidationError) -> JSONResponse:
    errors = exc.errors()
    consent_missing = any(error.get("loc", ())[-1:] == ("consent",) for error in errors)
    return JSONResponse(
        status_code=422,
        content={
            "error": "Explicit consent is required"
            if consent_missing
            else "Request validation failed",
            "code": "CONSENT_REQUIRED" if consent_missing else "VALIDATION_ERROR",
        },
    )


@app.exception_handler(Exception)
async def unexpected_error_handler(_request: Request, exc: Exception) -> JSONResponse:
    logger.exception("unhandled_api_error", exc_info=exc)
    return JSONResponse(
        status_code=500,
        content={"error": "An internal error occurred", "code": "INTERNAL_ERROR"},
    )


@app.get("/health", tags=["operations"])
async def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/ready", tags=["operations"])
async def ready() -> JSONResponse:
    if not await probe_database():
        return JSONResponse(
            status_code=503,
            content={"status": "degraded", "database": "unavailable", "provider": "not_checked"},
        )
    try:
        async with get_pool().acquire() as connection:
            migration_table = await connection.fetchval(
                "SELECT to_regclass('schema_migrations') IS NOT NULL"
            )
    except Exception:
        migration_table = False
    if not migration_table:
        return JSONResponse(
            status_code=503,
            content={"status": "degraded", "database": "not_migrated", "provider": "not_checked"},
        )
    if not settings.clothsy_mock and not settings.clothsy_api_key:
        return JSONResponse(
            status_code=503,
            content={"status": "degraded", "database": "connected", "provider": "missing_api_key"},
        )
    provider = "mock" if settings.clothsy_mock else "configured"
    return JSONResponse(
        status_code=200,
        content={"status": "ok", "database": "connected", "provider": provider},
    )
