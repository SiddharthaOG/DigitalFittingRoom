import json

import httpx
import pytest
from httpx_retries import Retry

from app.clothsy import ClothsyClient


@pytest.mark.asyncio
async def test_upload_image_posts_payload_and_returns_image_id():
    requests = []

    def handler(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        assert request.method == "POST"
        assert request.url.path == "/images"
        assert request.headers["Authorization"] == "Bearer unit-test-key"
        assert json.loads(request.content) == {"image": "ZmFrZS1pbWFnZQ=="}
        return httpx.Response(201, json={"image_id": "person-image-123"})

    async with ClothsyClient(
        "unit-test-key",
        transport=httpx.MockTransport(handler),
    ) as client:
        image_id = await client.upload_image("ZmFrZS1pbWFnZQ==")

    assert image_id == "person-image-123"
    assert len(requests) == 1


@pytest.mark.asyncio
async def test_upload_image_retries_429_with_exponential_backoff(monkeypatch):
    attempts = 0
    backoff_delays = []

    async def record_backoff(self, response):
        delay = self._calculate_sleep(
            response.headers if isinstance(response, httpx.Response) else {}
        )
        backoff_delays.append(delay)
        self.elapsed_sleep += delay

    # Make the configured full-jitter strategy deterministic for this test:
    # always choose the upper bound of the exponential backoff interval.
    monkeypatch.setattr(Retry, "asleep", record_backoff)
    monkeypatch.setattr("httpx_retries.retry.random.uniform", lambda _low, high: high)

    def handler(_request: httpx.Request) -> httpx.Response:
        nonlocal attempts
        attempts += 1
        if attempts <= 2:
            return httpx.Response(429, json={"detail": "rate limited"})
        return httpx.Response(201, json={"image_id": "image-after-retry"})

    async with ClothsyClient(
        "unit-test-key",
        transport=httpx.MockTransport(handler),
    ) as client:
        image_id = await client.upload_image("image-payload")

    assert image_id == "image-after-retry"
    assert attempts == 3  # Initial request plus two retries.
    assert len(backoff_delays) == 2
    assert backoff_delays[0] > 0
    assert backoff_delays[1] == pytest.approx(backoff_delays[0] * 2)


@pytest.mark.asyncio
async def test_create_tryon_posts_images_title_and_consent():
    def handler(request: httpx.Request) -> httpx.Response:
        assert request.method == "POST"
        assert request.url.path == "/tryons"
        assert request.headers["Authorization"] == "Bearer unit-test-key"
        assert json.loads(request.content) == {
            "person_image_id": "person-123",
            "garment_image_id": "garment-456",
            "garment_title": "Everyday Tee",
            "consent": True,
        }
        return httpx.Response(202, json={"tryon_id": "tryon-789"})

    async with ClothsyClient(
        "unit-test-key",
        transport=httpx.MockTransport(handler),
    ) as client:
        tryon_id = await client.create_tryon(
            "person-123",
            "garment-456",
            "Everyday Tee",
        )

    assert tryon_id == "tryon-789"
