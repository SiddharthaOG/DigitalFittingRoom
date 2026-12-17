import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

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
async def lifespan(_: FastAPI):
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

    yield
    await close_pool()


app = FastAPI(
    title="DigitalFittingRoom API",
    version="0.3.0",
    description="Job-oriented try-on orchestration. Mock provider mode is explicit.",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_origin_regex=settings.cors_origin_regex if settings.cors_origin_regex else None,
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization", "Idempotency-Key"],
)
app.include_router(router)


@app.exception_handler(HTTPException)
async def http_error_handler(_: Request, exc: HTTPException) -> JSONResponse:
    detail = exc.detail
    message = detail if isinstance(detail, str) else "Request failed"
    code = {
        400: "bad_request",
        401: "unauthorized",
        403: "forbidden",
        404: "not_found",
        409: "conflict",
        422: "validation_error",
        429: "rate_limited",
        503: "service_unavailable",
    }.get(exc.status_code, "http_error")
    return JSONResponse(
        status_code=exc.status_code,
        content={"error": message, "code": code},
        headers=exc.headers,
    )


@app.exception_handler(RequestValidationError)
async def validation_error_handler(_: Request, exc: RequestValidationError) -> JSONResponse:
    return JSONResponse(
        status_code=422,
        content={"error": "Request validation failed", "code": "validation_error"},
    )


@app.exception_handler(Exception)
async def unexpected_error_handler(_: Request, exc: Exception) -> JSONResponse:
    logger.exception("Unhandled request failure", exc_info=exc)
    return JSONResponse(
        status_code=500,
        content={"error": "Internal server error", "code": "internal_error"},
    )


@app.get("/health", response_model=HealthResponse, tags=["operations"])
async def health() -> HealthResponse:
    """Liveness endpoint; deliberately does not query PostgreSQL."""
    return HealthResponse()


@app.get("/ready", tags=["operations"])
async def ready() -> dict[str, str | int]:
    """Readiness endpoint; succeeds only when PostgreSQL answers SELECT 1."""
    if not settings.database_url:
        raise HTTPException(
            status_code=503,
            detail={"status": "degraded", "db": "not_configured"},
        )

    try:
        async with get_pool().acquire() as connection:
            probe = await connection.fetchval("SELECT 1")
    except Exception as exc:
        logger.exception("Database readiness probe failed")
        raise HTTPException(
            status_code=503,
            detail={"status": "degraded", "db": "unavailable"},
        ) from exc

    if probe != 1:
        raise HTTPException(
            status_code=503,
            detail={"status": "degraded", "db": "probe_failed"},
        )

    return {"status": "ok", "db": "connected", "probe": probe}
