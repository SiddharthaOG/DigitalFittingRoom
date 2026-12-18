from __future__ import annotations

import os
from uuid import uuid4

import asyncpg
import pytest

from app.migrations import apply_migrations


@pytest.mark.asyncio
@pytest.mark.skipif(
    not os.getenv("TEST_DATABASE_URL"), reason="TEST_DATABASE_URL is not configured"
)
async def test_versioned_migrations_apply_to_fresh_postgres_schema():
    dsn = os.environ["TEST_DATABASE_URL"]
    schema = f"migration_test_{uuid4().hex}"
    admin = await asyncpg.connect(dsn)
    pool = None
    try:
        await admin.execute(f'CREATE SCHEMA "{schema}"')
        pool = await asyncpg.create_pool(
            dsn=dsn,
            min_size=0,
            max_size=2,
            ssl=False,
            server_settings={"search_path": schema},
        )
        applied = await apply_migrations(pool)
        assert applied == ["0001_job_orchestration.sql"]
        assert await apply_migrations(pool) == []
        async with pool.acquire() as connection:
            tables = await connection.fetch(
                "SELECT tablename FROM pg_tables WHERE schemaname = $1",
                schema,
            )
            names = {row["tablename"] for row in tables}
            assert {
                "sessions",
                "provider_images",
                "fit_profiles",
                "garments",
                "tryon_results",
                "schema_migrations",
            } <= names
            columns = await connection.fetch(
                """
                SELECT column_name FROM information_schema.columns
                WHERE table_schema = $1 AND table_name = 'tryon_results'
                """,
                schema,
            )
            column_names = {row["column_name"] for row in columns}
            assert {
                "provider_tryon_id",
                "idempotency_key",
                "expires_at",
                "completed_at",
                "upload_ms",
                "tryon_ms",
                "poll_total_ms",
                "end_to_end_ms",
                "fit_payload",
            } <= column_names
    finally:
        if pool is not None:
            await pool.close()
        await admin.execute(f'DROP SCHEMA IF EXISTS "{schema}" CASCADE')
        await admin.close()
