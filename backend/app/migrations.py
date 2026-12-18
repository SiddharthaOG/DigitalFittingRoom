from __future__ import annotations

import hashlib
from pathlib import Path

import asyncpg

MIGRATIONS_DIR = Path(__file__).resolve().parents[1] / "migrations"


async def apply_migrations(pool: asyncpg.Pool) -> list[str]:
    applied: list[str] = []
    async with pool.acquire() as connection:
        await connection.execute(
            """
            CREATE TABLE IF NOT EXISTS schema_migrations (
                version TEXT PRIMARY KEY,
                checksum CHAR(64) NOT NULL,
                applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            )
            """
        )
        for migration in sorted(MIGRATIONS_DIR.glob("[0-9]*.sql")):
            sql = migration.read_text(encoding="utf-8")
            checksum = hashlib.sha256(sql.encode("utf-8")).hexdigest()
            async with connection.transaction():
                existing = await connection.fetchrow(
                    "SELECT checksum FROM schema_migrations WHERE version = $1",
                    migration.name,
                )
                if existing is not None:
                    if existing["checksum"].strip() != checksum:
                        raise RuntimeError(f"Applied migration was modified: {migration.name}")
                    continue
                await connection.execute(sql)
                await connection.execute(
                    "INSERT INTO schema_migrations (version, checksum) VALUES ($1, $2)",
                    migration.name,
                    checksum,
                )
                applied.append(migration.name)
    return applied
