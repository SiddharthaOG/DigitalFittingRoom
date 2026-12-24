import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.clothsy import ClothsyClient
from app.config import settings
from app.db import close_pool, get_pool, init_pool
from app.models import HealthResponse
from app.routes import router

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(name)s %(message)s",
)
logger = logging.getLogger("dfr")


@asynccontextmanager
async def lifespan(app: FastAPI):
    if settings.database_url:
        try:
            pool = await init_pool()
            async with pool.acquire() as connection:
                await connection.execute("SELECT 1")
            logger.info("Database pool initialized")
        except Exception:
            logger.exception("Database pool initialization failed")
            await close_pool()
            raise
    else:
        logger.warning("DATABASE_URL is not configured; database readiness is disabled")

    app.state.clothsy = None
    if not settings.use_mock_clothsy:
        if not settings.clothsy_api_key or not settings.clothsy_base_url:
            # Never silently run mock logic when the operator explicitly enabled real mode.
            logger.error("real_provider_mode_requires_clothsy_api_key_and_base_url")
        else:
            app.state.clothsy = ClothsyClient(
                settings.clothsy_api_key,
                settings.clothsy_base_url,
                connect_timeout=settings.provider_connect_timeout_seconds,
                read_timeout=settings.provider_read_timeout_seconds,
                write_timeout=settings.provider_write_timeout_seconds,
                pool_timeout=settings.provider_pool_timeout_seconds,
                max_attempts=settings.provider_max_attempts,
                max_elapsed_seconds=settings.provider_max_elapsed_seconds,
            )
    try:
        yield
    finally:
        client = getattr(app.state, "clothsy", None)
        if client is not None:
            await client.aclose()
        await close_pool()


api = FastAPI(
    title="DigitalFittingRoom API",
    version="0.4.0",
    description="Job-oriented try-on orchestration. Mock provider mode is explicit.",
    lifespan=lifespan,
)

api.include_router(router)


@api.exception_handler(HTTPException)
async def http_error_handler(_: Request, exc: HTTPException) -> JSONResponse:
    detail = exc.detail
    if (
        isinstance(detail, dict)
        and isinstance(detail.get("error"), str)
        and isinstance(detail.get("code"), str)
    ):
        body = detail
    else:
        message = detail if isinstance(detail, str) else "Request failed"
        code = {
            400: "bad_request",
            401: "unauthorized",
            403: "forbidden",
            404: "not_found",
            409: "conflict",
            410: "gone",
            413: "payload_too_large",
            422: "validation_error",
            429: "rate_limited",
            502: "provider_error",
            503: "service_unavailable",
            504: "provider_timeout",
        }.get(exc.status_code, "http_error")
        body = {"error": message, "code": code}
    return JSONResponse(
        status_code=exc.status_code,
        content=body,
        headers=exc.headers,
    )


@api.exception_handler(RequestValidationError)
async def validation_error_handler(_: Request, exc: RequestValidationError) -> JSONResponse:
    consent_missing = any(error.get("loc", ())[-1:] == ("consent",) for error in exc.errors())
    return JSONResponse(
        status_code=422,
        content={
            "error": "Explicit consent is required"
            if consent_missing
            else "Request validation failed",
            "code": "CONSENT_REQUIRED" if consent_missing else "VALIDATION_ERROR",
        },
    )


@api.exception_handler(Exception)
async def unexpected_error_handler(_: Request, exc: Exception) -> JSONResponse:
    logger.exception("Unhandled request failure", exc_info=exc)
    return JSONResponse(
        status_code=500,
        content={"error": "Internal server error", "code": "internal_error"},
    )


@api.get("/health", response_model=HealthResponse, tags=["operations"])
async def health() -> HealthResponse:
    """Liveness endpoint; deliberately does not query PostgreSQL."""
    return HealthResponse()


@api.get("/ready", tags=["operations"])
async def ready() -> dict[str, str | int]:
    """Readiness endpoint; succeeds only when PostgreSQL answers SELECT 1."""
    if not settings.database_url:
        raise HTTPException(
            status_code=503,
            detail={"error": "DATABASE_URL is not configured", "code": "DATABASE_NOT_CONFIGURED"},
        )

    try:
        async with get_pool().acquire() as connection:
            probe = await connection.fetchval("SELECT 1")
    except Exception as exc:
        logger.exception("Database readiness probe failed")
        raise HTTPException(
            status_code=503,
            detail={"error": "Database is unavailable", "code": "DATABASE_UNAVAILABLE"},
        ) from exc

    if probe != 1:
        raise HTTPException(
            status_code=503,
            detail={"error": "Database probe failed", "code": "DATABASE_PROBE_FAILED"},
        )

    return {"status": "ok", "db": "connected", "probe": probe}

# Keep CORS outside FastAPI's ServerErrorMiddleware. This ensures even an
# unhandled exception response receives CORS headers for allow-listed origins.
app = CORSMiddleware(
    app=api,
    allow_origins=settings.cors_origins,
    allow_origin_regex=settings.cors_origin_regex if settings.cors_origin_regex else None,
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization", "Idempotency-Key"],
)
