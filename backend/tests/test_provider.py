from __future__ import annotations

import httpx
import pytest

from app.clothsy import (
    ClothsyClient,
    ProviderMalformedResponse,
    ProviderTimeout,
)


@pytest.mark.asyncio
async def test_upload_and_create_use_server_auth_consent_and_idempotency():
    seen = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        if request.url.path == "/images":
            assert request.method == "POST"
            assert request.headers["Authorization"] == "Bearer private-test-key"
            assert b'"kind":"person"' in request.read()
            return httpx.Response(201, json={"image_id": "img_person_1"})
        assert request.url.path == "/tryons"
        assert request.headers["Idempotency-Key"] == "same-request-key-01"
        body = request.read()
        assert b'"consent":true' in body
        assert b'"garment_title":"Blue Shirt"' in body
        return httpx.Response(202, json={"data": {"tryon_id": "provider-job-1"}})

    client = ClothsyClient(
        "private-test-key", "https://clothsy.example", transport=httpx.MockTransport(handler)
    )
    try:
        image_id = await client.upload_image("ZmFrZQ==", "person")
        provider_id = await client.create_tryon(
            image_id,
            "img_garment_1",
            "Blue Shirt",
            consent=True,
            idempotency_key="same-request-key-01",
        )
    finally:
        await client.aclose()
    assert image_id == "img_person_1"
    assert provider_id == "provider-job-1"
    assert len(seen) == 2
    assert "private-test-key" not in repr(seen[0].url)


@pytest.mark.asyncio
async def test_get_retries_429_and_honours_retry_after():
    attempts = 0
    delays = []

    async def sleep(delay: float) -> None:
        delays.append(delay)

    def handler(_request: httpx.Request) -> httpx.Response:
        nonlocal attempts
        attempts += 1
        if attempts == 1:
            return httpx.Response(429, headers={"Retry-After": "2"})
        return httpx.Response(
            200, json={"status": "completed", "result_url": "https://cdn.example/result.png"}
        )

    client = ClothsyClient(
        "key",
        "https://clothsy.example",
        transport=httpx.MockTransport(handler),
        sleep=sleep,
        random_fn=lambda: 0.0,
    )
    try:
        result = await client.get_tryon("provider-job-1")
    finally:
        await client.aclose()
    assert result["status"] == "completed"
    assert attempts == 2
    assert delays == [2.0]


@pytest.mark.asyncio
async def test_get_retries_transient_5xx_with_bounded_backoff():
    attempts = 0
    delays = []

    async def sleep(delay: float) -> None:
        delays.append(delay)

    def handler(_request: httpx.Request) -> httpx.Response:
        nonlocal attempts
        attempts += 1
        if attempts < 3:
            return httpx.Response(503)
        return httpx.Response(200, json={"status": "processing"})

    client = ClothsyClient(
        "key",
        "https://clothsy.example",
        transport=httpx.MockTransport(handler),
        sleep=sleep,
        random_fn=lambda: 0.0,
    )
    try:
        result = await client.get_tryon("provider-job-1")
    finally:
        await client.aclose()
    assert result["status"] == "processing"
    assert attempts == 3
    assert delays == [0.5, 1.0]


@pytest.mark.asyncio
async def test_non_idempotent_create_is_not_retried_after_503():
    attempts = 0

    def handler(_request: httpx.Request) -> httpx.Response:
        nonlocal attempts
        attempts += 1
        return httpx.Response(503)

    client = ClothsyClient("key", "https://clothsy.example", transport=httpx.MockTransport(handler))
    try:
        with pytest.raises(Exception):
            await client.create_tryon(
                "person",
                "garment",
                "Shirt",
                consent=True,
                idempotency_key="idempotent-request-01",
            )
    finally:
        await client.aclose()
    assert attempts == 1


@pytest.mark.asyncio
async def test_get_timeout_retries_then_raises_provider_timeout():
    attempts = 0

    def handler(_request: httpx.Request) -> httpx.Response:
        nonlocal attempts
        attempts += 1
        raise httpx.ReadTimeout("test timeout")

    async def no_sleep(_delay: float) -> None:
        return None

    client = ClothsyClient(
        "key",
        "https://clothsy.example",
        transport=httpx.MockTransport(handler),
        sleep=no_sleep,
        random_fn=lambda: 0.0,
    )
    try:
        with pytest.raises(ProviderTimeout):
            await client.get_tryon("provider-job-1")
    finally:
        await client.aclose()
    assert attempts == 4


@pytest.mark.asyncio
async def test_malformed_provider_responses_are_rejected():
    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"status": "future-unknown-state"})

    client = ClothsyClient("key", "https://clothsy.example", transport=httpx.MockTransport(handler))
    try:
        with pytest.raises(ProviderMalformedResponse):
            await client.get_tryon("provider-job-1")
    finally:
        await client.aclose()


@pytest.mark.asyncio
async def test_provider_failure_state_maps_to_failed():
    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"status": "failed"})

    client = ClothsyClient("key", "https://clothsy.example", transport=httpx.MockTransport(handler))
    try:
        result = await client.get_tryon("provider-job-1")
    finally:
        await client.aclose()
    assert result["status"] == "failed"
