import logging
from contextlib import asynccontextmanager
from datetime import UTC, datetime

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.db import close_pool, get_pool, init_pool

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
            logger.info("Database pool initialized and SELECT 1 succeeded")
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
    version="0.1.0",
    description="Orchestration API for the DigitalFittingRoom experience.",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health", tags=["operations"])
async def health() -> dict[str, str]:
    """Liveness endpoint; deliberately does not depend on PostgreSQL."""
    return {"status": "ok", "timestamp": datetime.now(UTC).isoformat()}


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
