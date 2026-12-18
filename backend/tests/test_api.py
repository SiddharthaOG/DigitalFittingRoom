from __future__ import annotations

import asyncio
import base64
import os
from datetime import datetime, timedelta, timezone
from uuid import uuid4

import asyncpg
import httpx
import pytest
import pytest_asyncio

from app import db, main
from app.config import settings
from app.migrations import apply_migrations


def png_payload(seed: bytes = b"sample") -> str:
    return base64.b64encode(b"\x89PNG\r\n\x1a\n" + seed).decode("ascii")


@pytest_asyncio.fixture
async def service(monkeypatch):
    dsn = os.getenv("TEST_DATABASE_URL")
    if not dsn:
        pytest.skip("TEST_DATABASE_URL is required for PostgreSQL-backed API tests")
    schema = f"api_test_{uuid4().hex}"
    admin = await asyncpg.connect(dsn)
    pool = None
    await admin.execute(f'CREATE SCHEMA "{schema}"')
    try:
        pool = await asyncpg.create_pool(
            dsn=dsn,
            min_size=0,
            max_size=3,
            ssl=False,
            server_settings={"search_path": schema},
        )
        await apply_migrations(pool)
        monkeypatch.setattr(db, "_pool", pool)
        monkeypatch.setattr(settings, "clothsy_mock", True)
        monkeypatch.setattr(settings, "mock_tryon_duration_seconds", 0)
        main.app.state.clothsy = None
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=main.app),
            base_url="http://testserver",
        ) as client:
            yield client, pool
    finally:
        if pool is not None:
            await pool.close()
        await admin.execute(f'DROP SCHEMA IF EXISTS "{schema}" CASCADE')
        await admin.close()


async def add_garment(pool, garment_id: str = "garment-shirt", title: str = "Blue Shirt") -> None:
    await pool.execute(
        """
        INSERT INTO garments (id, title, image_url, category, size_chart, available_sizes)
        VALUES ($1, $2, 'https://images.example.com/shirt.png', 'top',
                '{"sizes":{"S":{"shoulders":42,"chest":100,"waist":84,"hips":102}}}'::jsonb,
                ARRAY['S','M'])
        ON CONFLICT (id) DO NOTHING
        """,
        garment_id,
        title,
    )


async def create_session(client: httpx.AsyncClient, payload: str | None = None) -> str:
    response = await client.post(
        "/sessions",
        json={"person_image_base64": payload or png_payload(), "consent": True},
    )
    assert response.status_code == 201, response.text
    return response.json()["session_id"]


async def create_tryon(
    client: httpx.AsyncClient,
    session_id: str,
    key: str,
    garment_id: str = "garment-shirt",
    title: str = "Blue Shirt",
) -> httpx.Response:
    return await client.post(
        "/tryons",
        json={
            "session_id": session_id,
            "garment_id": garment_id,
            "garment_title": title,
            "consent": True,
            "idempotency_key": key,
        },
    )


@pytest.mark.asyncio
async def test_session_requires_explicit_consent(service):
    client, _pool = service
    missing = await client.post("/sessions", json={"person_image_base64": png_payload()})
    rejected = await client.post(
        "/sessions",
        json={"person_image_base64": png_payload(), "consent": False},
    )
    assert missing.status_code == rejected.status_code == 422
    assert missing.json()["code"] == rejected.json()["code"] == "CONSENT_REQUIRED"


@pytest.mark.asyncio
async def test_invalid_base64_mime_and_size_are_rejected(service, monkeypatch):
    client, _pool = service
    bad_base64 = await client.post(
        "/sessions", json={"person_image_base64": "%%%bad%%%", "consent": True}
    )
    bad_mime = await client.post(
        "/sessions",
        json={"person_image_base64": "data:image/jpeg;base64," + png_payload(), "consent": True},
    )
    monkeypatch.setattr(settings, "image_max_bytes", 8)
    too_large = await client.post(
        "/sessions", json={"person_image_base64": png_payload(b"too-large"), "consent": True}
    )
    assert bad_base64.status_code == 422
    assert bad_base64.json()["code"] == "INVALID_IMAGE"
    assert bad_mime.status_code == 422
    assert bad_mime.json()["code"] == "INVALID_IMAGE"
    assert too_large.status_code == 413
    assert too_large.json()["code"] == "IMAGE_TOO_LARGE"


@pytest.mark.asyncio
async def test_person_image_id_is_reused_for_24_hours(service):
    client, pool = service
    session_a = await create_session(client)
    session_b = await create_session(client)
    count = await pool.fetchval("SELECT COUNT(*) FROM provider_images WHERE kind = 'person'")
    assert count == 1
    first_id = await pool.fetchval("SELECT person_image_id FROM sessions WHERE id = $1", session_a)
    second_id = await pool.fetchval("SELECT person_image_id FROM sessions WHERE id = $1", session_b)
    assert first_id == second_id

    await pool.execute(
        "UPDATE provider_images SET expires_at = NOW() - INTERVAL '1 second' WHERE kind = 'person'"
    )
    session_c = await create_session(client)
    assert await pool.fetchval("SELECT COUNT(*) FROM provider_images WHERE kind = 'person'") == 1
    third_id = await pool.fetchval("SELECT person_image_id FROM sessions WHERE id = $1", session_c)
    assert third_id == first_id


@pytest.mark.asyncio
async def test_multiple_tryons_in_one_session_have_independent_job_ids(service):
    client, pool = service
    await add_garment(pool)
    session_id = await create_session(client)
    first = await create_tryon(client, session_id, "idempotency-job-0001")
    second = await create_tryon(client, session_id, "idempotency-job-0002")
    assert first.status_code == second.status_code == 202
    first_id = first.json()["tryon_id"]
    second_id = second.json()["tryon_id"]
    assert first_id != second_id
    first_status, second_status = await asyncio.gather(
        client.get(f"/tryons/{first_id}"),
        client.get(f"/tryons/{second_id}"),
    )
    assert first_status.json()["tryon_id"] == first_id
    assert second_status.json()["tryon_id"] == second_id
    assert first_status.json()["status"] == second_status.json()["status"] == "completed"
    assert first_status.json()["result_url"] is None
    assert first_status.json()["fit"]["status"] == "insufficient_data"
    assert first_status.json()["timing"]["mocked"] is True
    assert (
        await pool.fetchval("SELECT COUNT(*) FROM tryon_results WHERE session_id = $1", session_id)
        == 2
    )


@pytest.mark.asyncio
async def test_idempotency_reuses_same_job_and_rejects_key_reuse_for_other_request(service):
    client, pool = service
    await add_garment(pool)
    session_id = await create_session(client)
    first = await create_tryon(client, session_id, "idempotency-same-key-01")
    repeat = await create_tryon(client, session_id, "idempotency-same-key-01")
    assert first.json()["tryon_id"] == repeat.json()["tryon_id"]
    assert await pool.fetchval("SELECT COUNT(*) FROM tryon_results") == 1

    await add_garment(pool, "other-garment", "Other")
    conflict = await create_tryon(
        client, session_id, "idempotency-same-key-01", "other-garment", "Other"
    )
    assert conflict.status_code == 409
    assert conflict.json()["code"] == "IDEMPOTENCY_CONFLICT"


@pytest.mark.asyncio
async def test_concurrent_duplicate_requests_create_one_job(service):
    client, pool = service
    await add_garment(pool)
    session_id = await create_session(client)
    first, second = await asyncio.gather(
        create_tryon(client, session_id, "idempotency-concurrent-01"),
        create_tryon(client, session_id, "idempotency-concurrent-01"),
    )
    assert first.status_code == second.status_code == 202
    assert first.json()["tryon_id"] == second.json()["tryon_id"]
    assert await pool.fetchval("SELECT COUNT(*) FROM tryon_results") == 1


@pytest.mark.asyncio
async def test_expired_session_and_missing_job_use_standard_errors(service):
    client, pool = service
    await add_garment(pool)
    session_id = await create_session(client)
    await pool.execute(
        "UPDATE sessions SET expires_at = $2 WHERE id = $1",
        session_id,
        datetime.now(timezone.utc) - timedelta(seconds=1),
    )
    expired = await create_tryon(client, session_id, "idempotency-expired-01")
    missing = await client.get(f"/tryons/{uuid4()}")
    assert expired.status_code == 410
    assert expired.json()["code"] == "SESSION_EXPIRED"
    assert missing.status_code == 404
    assert missing.json()["code"] == "TRYON_NOT_FOUND"


@pytest.mark.asyncio
async def test_catalogue_endpoint_returns_real_catalogue_fields(service):
    client, pool = service
    await add_garment(pool)
    response = await client.get("/garments")
    assert response.status_code == 200
    item = response.json()["items"][0]
    assert item["id"] == "garment-shirt"
    assert item["title"] == "Blue Shirt"
    assert item["image_url"] == "https://images.example.com/shirt.png"
    assert "sizes" in item["size_chart"]


@pytest.mark.asyncio
async def test_expired_job_times_out_and_debug_endpoint_is_sanitized(service):
    client, pool = service
    await add_garment(pool)
    session_id = await create_session(client)
    created = await create_tryon(client, session_id, "idempotency-expiry-job-01")
    tryon_id = created.json()["tryon_id"]
    await pool.execute(
        "UPDATE tryon_results SET expires_at = NOW() - INTERVAL '1 second' WHERE id = $1",
        tryon_id,
    )
    response = await client.get(f"/tryons/{tryon_id}")
    debug = await client.get(f"/debug/tryons/{tryon_id}")
    assert response.json()["status"] == "timed_out"
    assert debug.status_code == 200
    assert "provider_tryon_id" not in debug.json()
    assert "result_url" not in debug.json()
    assert "image" not in debug.text.lower()


@pytest.mark.asyncio
async def test_real_provider_failure_is_persisted_as_failed(service, monkeypatch):
    client, pool = service
    await add_garment(pool)
    await pool.execute(
        """
        UPDATE garments SET clothsy_image_id = 'provider-garment-1',
            provider_image_expires_at = NOW() + INTERVAL '23 hours'
        WHERE id = 'garment-shirt'
        """
    )
    session_id = await create_session(client)

    class FakeProvider:
        async def create_tryon(self, *_args, **_kwargs):
            return "provider-job-fail"

        async def get_tryon(self, _job_id):
            return {"status": "failed", "result_url": None}

    monkeypatch.setattr(settings, "clothsy_mock", False)
    main.app.state.clothsy = FakeProvider()
    created = await create_tryon(client, session_id, "idempotency-provider-fail-01")
    assert created.status_code == 202
    result = await client.get(f"/tryons/{created.json()['tryon_id']}")
    assert result.status_code == 200
    assert result.json()["status"] == "failed"
    assert (
        await pool.fetchval(
            "SELECT status FROM tryon_results WHERE id = $1", created.json()["tryon_id"]
        )
        == "failed"
    )


@pytest.mark.asyncio
async def test_real_mode_without_key_fails_safely(service, monkeypatch):
    client, _pool = service
    monkeypatch.setattr(settings, "clothsy_mock", False)
    main.app.state.clothsy = None
    response = await client.post(
        "/sessions",
        json={"person_image_base64": png_payload(b"a-different-photo"), "consent": True},
    )
    assert response.status_code == 503
    assert response.json()["code"] == "PROVIDER_UNAVAILABLE"
