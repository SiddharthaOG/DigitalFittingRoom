from __future__ import annotations

import asyncio

from app.db import close_pool, get_pool, init_pool
from app.migrations import apply_migrations


async def main() -> None:
    if not await init_pool():
        raise RuntimeError("Database unavailable; migrations were not applied")
    try:
        applied = await apply_migrations(get_pool())
        print({"applied": applied, "status": "ok"})
    finally:
        await close_pool()


if __name__ == "__main__":
    asyncio.run(main())
