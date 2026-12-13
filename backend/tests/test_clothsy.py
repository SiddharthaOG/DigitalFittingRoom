import httpx
import pytest

from app.clothsy import ClothsyClient


@pytest.mark.asyncio
async def test_upload_image_returns_provider_image_id():
    def handler(request):
        assert request.method == "POST"
        assert request.url.path == "/images"
        assert request.headers["Authorization"] == "Bearer test-key"
        assert request.read() == b'{"image":"ZmFrZQ=="}'
        return httpx.Response(201, json={"image_id": "img_person_123"})

    async with ClothsyClient("test-key", transport=httpx.MockTransport(handler)) as client:
        assert await client.upload_image("ZmFrZQ==") == "img_person_123"


@pytest.mark.asyncio
async def test_create_tryon_sends_explicit_consent_and_returns_id():
    def handler(request):
        assert request.url.path == "/tryons"
        assert request.read() == (
            b'{"person_image_id":"person-1","garment_image_id":"garment-1",'
            b'"garment_title":"Blue shirt","consent":true}'
        )
        return httpx.Response(202, json={"tryon_id": "tryon_123"})

    async with ClothsyClient("test-key", transport=httpx.MockTransport(handler)) as client:
        result = await client.create_tryon("person-1", "garment-1", "Blue shirt")
    assert result == "tryon_123"


@pytest.mark.asyncio
async def test_get_tryon_status_returns_result_url_when_done():
    def handler(request):
        assert request.method == "GET"
        assert request.url.path == "/tryons/tryon_123"
        return httpx.Response(
            200,
            json={"status": "completed", "result_url": "https://cdn.example/result.jpg"},
        )

    async with ClothsyClient("test-key", transport=httpx.MockTransport(handler)) as client:
        result = await client.get_tryon_status("tryon_123")
    assert result == {"status": "done", "result_url": "https://cdn.example/result.jpg"}


@pytest.mark.asyncio
async def test_retry_transport_retries_429_and_503():
    attempts = 0

    def handler(_request):
        nonlocal attempts
        attempts += 1
        if attempts < 3:
            return httpx.Response(503 if attempts == 1 else 429)
        return httpx.Response(200, json={"image_id": "img_after_retry"})

    async with ClothsyClient("test-key", transport=httpx.MockTransport(handler)) as client:
        assert await client.upload_image("image") == "img_after_retry"
    assert attempts == 3


@pytest.mark.asyncio
async def test_upload_image_429_uses_exponential_backoff(monkeypatch):
    from httpx_retries import Retry

    attempts = 0
    delays = []

    async def capture_asleep(self, response):
        delay = self._calculate_sleep(response.headers)
        delays.append(delay)
        self.elapsed_sleep += delay

    monkeypatch.setattr(Retry, "asleep", capture_asleep)
    monkeypatch.setattr("httpx_retries.retry.random.uniform", lambda _low, high: high)

    def handler(_request):
        nonlocal attempts
        attempts += 1
        if attempts < 3:
            return httpx.Response(429)
        return httpx.Response(201, json={"image_id": "image-after-backoff"})

    async with ClothsyClient(
        "test-key", transport=httpx.MockTransport(handler)
    ) as client:
        assert await client.upload_image("image") == "image-after-backoff"

    assert attempts == 3
    assert delays == pytest.approx([0.5, 1.0])
