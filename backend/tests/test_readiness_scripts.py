from __future__ import annotations

import base64
import io
import json
from datetime import datetime, timedelta, timezone
from pathlib import Path

import httpx
import pytest
from PIL import Image

from app.clothsy import ClothsyClient
from scripts.provision_garment_images import provision_garment
from scripts.verify_clothsy_sandbox import TimingTransport, run_sandbox_flow

IMAGE_BYTES = (Path(__file__).parent / "fixtures" / "person-test.png").read_bytes()
IMAGE_BASE64 = base64.b64encode(IMAGE_BYTES).decode("ascii")
_FUTURE_EXPIRY = "2099-12-20T00:00:00.000Z"
_webp_buffer = io.BytesIO()
Image.new("RGB", (4, 4), color=(120, 80, 40)).save(_webp_buffer, format="WEBP")
WEBP_BYTES = _webp_buffer.getvalue()


class FakeAcquire:
    def __init__(self, connection):
        self.connection = connection

    async def __aenter__(self):
        return self.connection

    async def __aexit__(self, *_args):
        return None


class FakeTransaction:
    async def __aenter__(self):
        return None

    async def __aexit__(self, *_args):
        return None


class FakeConnection:
    def __init__(self):
        self.writes = []

    async def fetchrow(self, query, *_args):
        assert "provider_image_cache" in query
        return None

    async def execute(self, query, *args):
        self.writes.append((query, args))

    def transaction(self):
        return FakeTransaction()


class FakePool:
    def __init__(self):
        self.connection = FakeConnection()

    def acquire(self):
        return FakeAcquire(self.connection)


@pytest.mark.asyncio
async def test_garment_provisioning_uploads_once_and_persists_metadata():
    image = WEBP_BYTES
    calls = []

    def asset_handler(request):
        assert request.url == "https://assets.example/tee.webp"
        return httpx.Response(200, content=image)

    def provider_handler(request):
        calls.append(request)
        assert request.method == "POST" and request.url.path == "/api/v1/images"
        assert request.headers["content-type"].startswith("multipart/form-data;")
        body = request.read()
        assert b'name="file"' in body
        assert b'filename="clothsy-garment.png"' in body
        assert b"image/png" in body
        assert b"\x89PNG\r\n\x1a\n" in body
        return httpx.Response(
            201,
            json={"id": "provider-garment-1", "expiresAt": _FUTURE_EXPIRY},
        )

    pool = FakePool()
    provider = ClothsyClient(
        "test-key", "https://clothsy.test/api/v1", transport=httpx.MockTransport(provider_handler)
    )
    assets = httpx.AsyncClient(transport=httpx.MockTransport(asset_handler))
    try:
        result = await provision_garment(
            pool,
            provider,
            assets,
            {"garment_id": "garment-001", "image_url": "https://assets.example/tee.webp"},
            dry_run=False,
        )
    finally:
        await provider.aclose()
        await assets.aclose()
    assert result["action"] == "uploaded"
    assert len(calls) == 1
    assert len(pool.connection.writes) == 2
    assert pool.connection.writes[0][1][1] == "provider-garment-1"
    assert pool.connection.writes[0][1][3].isoformat() == "2099-12-20T00:00:00+00:00"
    assert len(pool.connection.writes[1][1]) == 5


@pytest.mark.asyncio
async def test_garment_provisioning_dry_run_never_calls_provider_or_writes():
    image = WEBP_BYTES

    def asset_handler(_request):
        return httpx.Response(200, content=image)

    pool = FakePool()
    assets = httpx.AsyncClient(transport=httpx.MockTransport(asset_handler))
    try:
        result = await provision_garment(
            pool,
            None,
            assets,
            {"garment_id": "garment-002", "image_url": "https://assets.example/tee.webp"},
            dry_run=True,
        )
    finally:
        await assets.aclose()
    assert result["action"] == "would_upload"
    assert result["sha256"]
    assert pool.connection.writes == []


@pytest.mark.asyncio
async def test_sandbox_verification_uses_one_upload_one_tryon_and_polls_to_completion():
    events = []

    def handler(request):
        events.append((request.method, request.url.path))
        if request.method == "POST" and request.url.path == "/api/v1/images":
            assert request.headers["content-type"].startswith("multipart/form-data;")
            assert b'name="file"' in request.read()
            return httpx.Response(
                201,
                json={"id": "person-image-1", "expiresAt": _FUTURE_EXPIRY},
            )
        if request.method == "POST" and request.url.path == "/api/v1/tryons":
            body = json.loads(request.read())
            assert body["consent"] is True
            assert body["personImageId"] == "person-image-1"
            assert body["garmentImageId"] == "garment-image-1"
            assert body["title"] == "The Everyday Tee"
            return httpx.Response(202, json={"id": "provider-job-1", "status": "pending"})
        if request.method == "GET" and request.url.path == "/api/v1/tryons/provider-job-1":
            return httpx.Response(
                200, json={"status": "success", "resultUrl": "https://result.example/fit.webp"}
            )
        raise AssertionError(f"Unexpected provider request: {request.method} {request.url}")

    timing = TimingTransport(httpx.MockTransport(handler))
    client = ClothsyClient("test-key", "https://clothsy.test/api/v1", transport=timing)
    try:
        result = await run_sandbox_flow(
            client,
            {"provider_image_id": "garment-image-1", "title": "The Everyday Tee"},
            IMAGE_BASE64,
            timeout_seconds=5,
            poll_interval_seconds=0,
        )
    finally:
        await client.aclose()
    assert result["status"] == "completed"
    assert result["result_url"] == "https://result.example/fit.webp"
    assert events == [
        ("POST", "/api/v1/images"),
        ("POST", "/api/v1/tryons"),
        ("GET", "/api/v1/tryons/provider-job-1"),
    ]
    assert [event["status"] for event in timing.events] == [201, 202, 200]


@pytest.mark.asyncio
async def test_garment_provisioning_skips_valid_unexpired_provider_reference():
    now = datetime.now(timezone.utc)
    pool = FakePool()
    result = await provision_garment(
        pool,
        None,
        httpx.AsyncClient(
            transport=httpx.MockTransport(
                lambda _request: (_ for _ in ()).throw(
                    AssertionError("asset fetch must be skipped")
                )
            )
        ),
        {
            "garment_id": "garment-001",
            "provider_image_id": "existing-provider-id",
            "provider_image_hash": "a" * 64,
            "provider_image_uploaded_at": now - timedelta(hours=1),
            "provider_image_expires_at": now + timedelta(hours=2),
        },
        dry_run=False,
    )
    assert result["action"] == "already_provisioned"
    assert pool.connection.writes == []
