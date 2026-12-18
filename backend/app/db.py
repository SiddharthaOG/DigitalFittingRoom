from __future__ import annotations

import logging
from typing import cast

import asyncpg

from app.config import settings

logger = logging.getLogger("dfr.db")
_pool: asyncpg.Pool | None = None


async def init_pool() -> bool:
    """Attempt pool creation without making a transient database outage fatal."""
    global _pool
    if _pool is not None:
        return True
    if not settings.database_url:
        logger.warning("DATABASE_URL is not configured")
        return False

    try:
        _pool = await asyncpg.create_pool(
            dsn=settings.database_url,
            min_size=settings.db_pool_min_size,
            max_size=settings.db_pool_max_size,
            ssl="require" if settings.database_ssl else False,
            timeout=4,
            command_timeout=15,
        )
        async with _pool.acquire() as connection:
            await connection.execute("SELECT 1")
        logger.info("database_pool_ready")
        return True
    except Exception:
        logger.exception("database_pool_initialization_failed")
        if _pool is not None:
            await _pool.close()
            _pool = None
        return False


async def close_pool() -> None:
    global _pool
    if _pool is not None:
        await _pool.close()
        _pool = None


def get_pool() -> asyncpg.Pool:
    if _pool is None:
        raise RuntimeError("Database connection is unavailable")
    return cast(asyncpg.Pool, _pool)


async def probe_database() -> bool:
    if _pool is None:
        return False
    try:
        async with _pool.acquire() as connection:
            return await connection.fetchval("SELECT 1") == 1
    except Exception:
        logger.exception("database_readiness_probe_failed")
        return False
