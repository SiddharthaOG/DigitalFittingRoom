import asyncpg

from app.config import settings

_pool: asyncpg.Pool | None = None


async def init_pool() -> asyncpg.Pool:
    """Create the process-wide PostgreSQL pool once."""
    global _pool

    if _pool is None:
        if not settings.database_url:
            raise RuntimeError("DATABASE_URL is not configured")
        _pool = await asyncpg.create_pool(
            dsn=settings.database_url,
            min_size=settings.db_pool_min_size,
            max_size=settings.db_pool_max_size,
            ssl="require",
            command_timeout=15,
        )
    return _pool


async def close_pool() -> None:
    """Close the pool during application shutdown."""
    global _pool

    if _pool is not None:
        await _pool.close()
        _pool = None


def get_pool() -> asyncpg.Pool:
    """Return the initialized pool or fail clearly."""
    if _pool is None:
        raise RuntimeError("Database connection pool is not initialized")
    return _pool
