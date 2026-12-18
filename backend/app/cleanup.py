from __future__ import annotations

import asyncio
import logging

from app.db import close_pool, get_pool, init_pool

logger = logging.getLogger("dfr.cleanup")


async def cleanup_expired_records() -> dict[str, int]:
    pool = get_pool()
    async with pool.acquire() as connection:
        async with connection.transaction():
            expired_jobs = await connection.fetchval(
                """
                WITH deleted AS (
                    DELETE FROM tryon_results WHERE expires_at <= NOW() RETURNING 1
                )
                SELECT COUNT(*) FROM deleted
                """
            )
            expired_sessions = await connection.fetchval(
                """
                WITH deleted AS (
                    DELETE FROM sessions WHERE expires_at <= NOW() RETURNING 1
                )
                SELECT COUNT(*) FROM deleted
                """
            )
            expired_images = await connection.fetchval(
                """
                WITH deleted AS (
                    DELETE FROM provider_images WHERE expires_at <= NOW() RETURNING 1
                )
                SELECT COUNT(*) FROM deleted
                """
            )
    result = {
        "tryons": int(expired_jobs),
        "sessions": int(expired_sessions),
        "provider_images": int(expired_images),
    }
    logger.info("retention_cleanup_completed %s", result)
    return result


async def main() -> None:
    if not await init_pool():
        raise RuntimeError("Database unavailable; retention cleanup did not run")
    try:
        await cleanup_expired_records()
    finally:
        await close_pool()


if __name__ == "__main__":
    asyncio.run(main())
