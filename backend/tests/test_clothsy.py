from __future__ import annotations

import base64
from datetime import datetime, timedelta, timezone
from email.utils import format_datetime
from pathlib import Path

import httpx
import pytest

from app.clothsy import (
    ClothsyClient,
    ProviderMalformedResponse,
    ProviderRateLimited,
    ProviderRejected,
    ProviderTimeout,
    ProviderUnavailable,
)

FIXTURE_BASE64 = base64.b64encode(
    (Path(__file__).parent / "fixtures" / "person-test.png").read_bytes()
).decode("ascii")


def make_client(handler, **kwargs):
    return ClothsyClient(
        "test-provider-key",
        "https://clothsy.invalid/api/v1",
        transport=httpx.MockTransport(handler),
        sleep=kwargs.pop("sleep", _no_sleep),
        random_fn=lambda: 0.0,
        **kwargs,
    )


async def _no_sleep(_delay: float) -> None:
    return None


@pytest.mark.asyncio
async def test_client_uses_distinct_connect_read_write_and_pool_timeouts():
    client = ClothsyClient(
        "key",
        "https://clothsy.invalid/api/v1",
        connect_timeout=1.0,
        read_timeout=2.0,
        write_timeout=3.0,
        pool_timeout=4.0,
    )
    try:
        timeout = client._client.timeout
        assert timeout.connect == 1.0
        assert timeout.read == 2.0
        assert timeout.write == 3.0
        assert timeout.pool == 4.0
    finally:
        await client.aclose()


@pytest.mark.asyncio
async def test_get_retries_429_and_honours_retry_after_header():
    attempts = 0
    delays = []

    async def sleep(delay: float) -> None:
        delays.append(delay)

    def handler(_request: httpx.Request) -> httpx.Response:
        nonlocal attempts
        attempts += 1
        if attempts == 1:
            return httpx.Response(429, headers={"Retry-After": "2"})
        return httpx.Response(200, json={"status": "completed"})

    client = make_client(handler, sleep=sleep)
    try:
        result = await client.get_tryon("job-1")
    finally:
        await client.aclose()
    assert result["status"] == "completed"
    assert attempts == 2
    assert delays == [2.0]


@pytest.mark.asyncio
async def test_get_retries_5xx_with_bounded_exponential_backoff():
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

    client = make_client(handler, sleep=sleep, max_attempts=3)
    try:
        result = await client.get_tryon("job-1")
    finally:
        await client.aclose()
    assert result["status"] == "processing"
    assert attempts == 3
    assert delays == [0.5, 1.0]


@pytest.mark.asyncio
async def test_get_retry_elapsed_time_cap_stops_before_next_attempt():
    attempts = 0
    elapsed = 0.0

    async def sleep(delay: float) -> None:
        nonlocal elapsed
        elapsed += delay

    def monotonic() -> float:
        return elapsed

    def handler(_request: httpx.Request) -> httpx.Response:
        nonlocal attempts
        attempts += 1
        return httpx.Response(503)

    client = ClothsyClient(
        "key",
        "https://clothsy.invalid/api/v1",
        transport=httpx.MockTransport(handler),
        sleep=sleep,
        monotonic=monotonic,
        random_fn=lambda: 0.0,
        max_attempts=10,
        max_elapsed_seconds=0.6,
    )
    try:
        with pytest.raises(ProviderTimeout):
            await client.get_tryon("job-1")
    finally:
        await client.aclose()
    assert attempts == 2
    assert elapsed == 0.5


@pytest.mark.asyncio
async def test_create_retries_retryable_response_with_exact_same_idempotency_key():
    attempts = 0
    seen_keys = []

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal attempts
        attempts += 1
        seen_keys.append(request.headers["Idempotency-Key"])
        assert request.method == "POST"
        assert request.url.path == "/api/v1/tryons"
        body = request.read()
        assert b'"personImageId":"person-image-1"' in body
        assert b'"garmentImageId":"garment-image-1"' in body
        assert b'"consent":true' in body
        assert b'"title":"The Everyday Tee"' in body
        if attempts == 1:
            return httpx.Response(503)
        if attempts == 2:
            return httpx.Response(429, headers={"Retry-After": "0"})
        return httpx.Response(202, json={"id": "provider-job-1", "status": "pending"})

    client = make_client(handler)
    try:
        provider_id = await client.create_tryon(
            "person-image-1",
            "garment-image-1",
            "The Everyday Tee",
            consent=True,
            idempotency_key="same-app-idempotency-key",
        )
    finally:
        await client.aclose()
    assert provider_id == "provider-job-1"
    assert attempts == 3
    assert seen_keys == ["same-app-idempotency-key"] * 3


@pytest.mark.asyncio
async def test_create_timeout_retries_with_the_same_idempotency_key():
    attempts = 0
    seen_keys = []

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal attempts
        attempts += 1
        seen_keys.append(request.headers["Idempotency-Key"])
        if attempts == 1:
            raise httpx.ReadTimeout("simulated ambiguous timeout")
        return httpx.Response(202, json={"id": "provider-job-recovered", "status": "pending"})

    client = make_client(handler, max_attempts=2)
    try:
        provider_id = await client.create_tryon(
            "person-1",
            "garment-1",
            "The Everyday Tee",
            consent=True,
            idempotency_key="stable-key-timeout",
        )
    finally:
        await client.aclose()
    assert provider_id == "provider-job-recovered"
    assert attempts == 2
    assert seen_keys == ["stable-key-timeout", "stable-key-timeout"]


@pytest.mark.asyncio
@pytest.mark.parametrize("invalid_key", ["short", "contains spaces", "x" * 129, "period.key"])
async def test_create_rejects_idempotency_keys_outside_clothsy_contract(invalid_key):
    client = make_client(lambda _request: httpx.Response(202, json={"id": "unused"}))
    try:
        with pytest.raises(ValueError, match="Idempotency-Key"):
            await client.create_tryon(
                "person-image",
                "garment-image",
                "The Everyday Tee",
                consent=True,
                idempotency_key=invalid_key,
            )
    finally:
        await client.aclose()


@pytest.mark.asyncio
async def test_upload_post_is_never_automatically_retried():
    attempts = 0

    def handler(_request: httpx.Request) -> httpx.Response:
        nonlocal attempts
        attempts += 1
        return httpx.Response(503)

    client = make_client(handler, max_attempts=5)
    try:
        with pytest.raises(ProviderUnavailable):
            await client.upload_image(FIXTURE_BASE64, "person")
    finally:
        await client.aclose()
    assert attempts == 1


@pytest.mark.asyncio
async def test_provider_boundary_rejects_missing_consent_before_network():
    attempts = 0

    def handler(_request: httpx.Request) -> httpx.Response:
        nonlocal attempts
        attempts += 1
        return httpx.Response(202, json={"tryon_id": "job"})

    client = make_client(handler)
    try:
        with pytest.raises(ValueError, match="Explicit consent"):
            await client.create_tryon(
                "person-1",
                "garment-1",
                "Shirt",
                consent=False,
                idempotency_key="stable-consent-key",
            )
    finally:
        await client.aclose()
    assert attempts == 0


@pytest.mark.asyncio
async def test_missing_api_key_fails_at_client_construction():
    with pytest.raises(ValueError, match="CLOTHSY_API_KEY"):
        ClothsyClient("", "https://clothsy.invalid")


@pytest.mark.asyncio
async def test_malformed_json_response_is_not_treated_as_success():
    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, text="not-json")

    client = make_client(handler)
    try:
        with pytest.raises(ProviderMalformedResponse):
            await client.get_tryon("job-1")
    finally:
        await client.aclose()


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("queued", "queued"),
        ("pending", "queued"),
        ("created", "queued"),
        ("processing", "processing"),
        ("running", "processing"),
        ("in_progress", "processing"),
        ("completed", "completed"),
        ("done", "completed"),
        ("succeeded", "completed"),
        ("success", "completed"),
        ("failed", "failed"),
        ("error", "failed"),
        ("rejected", "failed"),
        ("timed_out", "timed_out"),
        ("timeout", "timed_out"),
        ("expired", "timed_out"),
    ],
)
@pytest.mark.asyncio
async def test_provider_status_normalization(raw, expected):
    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"status": raw})

    client = make_client(handler)
    try:
        result = await client.get_tryon("job-1")
    finally:
        await client.aclose()
    assert result["status"] == expected


@pytest.mark.asyncio
async def test_unknown_provider_status_is_rejected():
    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"status": "mystery-state"})

    client = make_client(handler)
    try:
        with pytest.raises(ProviderMalformedResponse):
            await client.get_tryon("job-1")
    finally:
        await client.aclose()


@pytest.mark.asyncio
async def test_image_upload_parses_provider_image_id():
    def handler(request: httpx.Request) -> httpx.Response:
        assert request.url.path == "/api/v1/images"
        assert request.headers["content-type"].startswith("multipart/form-data;")
        body = request.read()
        assert b'name="file"' in body
        assert b"image/png" in body
        return httpx.Response(
            201,
            json={"id": "provider-image-1", "expiresAt": "2099-12-20T00:00:00.000Z"},
        )

    client = make_client(handler)
    try:
        image_id, expires_at = await client.upload_image(FIXTURE_BASE64, "person")
    finally:
        await client.aclose()
    assert image_id == "provider-image-1"
    assert expires_at.tzinfo is not None
    assert expires_at > datetime.now(timezone.utc)


@pytest.mark.asyncio
async def test_diagnostics_redact_secrets_images_emails_and_html():
    api_key = "clothsy_live_supersecret_value_12345"
    opaque_token = "A" * 52

    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            400,
            headers={"x-request-id": f"req-123-{api_key}"},
            json={
                "error": {
                    "code": "INVALID_INPUT",
                    "message": (
                        f"Bearer secret-tok api_key=abc123 key={api_key} "
                        f"data:image/png;base64,iVBORw0KGgoAAAANSUhEUg== "
                        f"user@example.com {opaque_token}"
                    ),
                }
            },
        )

    client = ClothsyClient(
        api_key,
        "https://clothsy.invalid/api/v1",
        transport=httpx.MockTransport(handler),
        sleep=_no_sleep,
        random_fn=lambda: 0.0,
    )
    try:
        with pytest.raises(ProviderRejected) as exc_info:
            await client.create_tryon(
                "person-img-1",
                "garment-img-1",
                "The Everyday Tee",
                consent=True,
                idempotency_key="redact-diagnostics-key-1",
                correlation_id="corr-uuid-123",
            )
    finally:
        await client.aclose()

    diag = exc_info.value.diagnostics
    assert diag is not None
    extra = diag.to_log_extra()
    serialized = repr(extra)
    assert api_key not in serialized
    assert "secret-tok" not in serialized
    assert "abc123" not in serialized
    assert "iVBORw0KGgo" not in serialized
    assert "user@example.com" not in serialized
    assert opaque_token not in serialized
    assert extra["provider_operation"] == "create_tryon"
    assert extra["provider_status_code"] == 400
    assert extra["provider_code"] == "INVALID_INPUT"
    assert extra["correlation_id"] == "corr-uuid-123"
    assert extra["idempotency_key_supplied"] is True
    assert extra["provider_response_kind"] == "json"
    assert "[REDACTED]" in extra["provider_request_id"]
    assert "[REDACTED]" in extra["provider_message"]


@pytest.mark.asyncio
async def test_retry_after_http_date_is_parsed_for_rate_limit():
    future_date = format_datetime(datetime.now(timezone.utc) + timedelta(seconds=12), usegmt=True)

    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            429,
            headers={
                "Retry-After": future_date,
                "x-request-id": "req-rate-limit-429",
            },
            json={"message": "Slow down"},
        )

    client = make_client(handler, max_attempts=1)
    try:
        with pytest.raises(ProviderRateLimited) as exc_info:
            await client.get_tryon("job-429", correlation_id="corr-429")
    finally:
        await client.aclose()

    exc = exc_info.value
    assert exc.retry_after is not None
    assert 0.0 < exc.retry_after <= 30.0
    assert exc.diagnostics is not None
    assert exc.diagnostics.retry_after == exc.retry_after
    assert exc.diagnostics.retry_after_raw == future_date
    assert exc.diagnostics.request_id == "req-rate-limit-429"
    assert exc.diagnostics.correlation_id == "corr-429"


@pytest.mark.asyncio
async def test_x_request_id_and_html_body_are_captured_safely():
    html_body = "<!DOCTYPE html><html><body>502 Bad Gateway SECRET_TOKEN_XYZ</body></html>"

    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            502,
            headers={"content-type": "text/html; charset=utf-8", "x-request-id": "req-html-502"},
            text=html_body,
        )

    client = make_client(handler, max_attempts=1)
    try:
        with pytest.raises(ProviderUnavailable) as exc_info:
            await client.get_tryon("job-html", correlation_id="corr-html-1")
    finally:
        await client.aclose()

    diag = exc_info.value.diagnostics
    assert diag is not None
    assert diag.request_id == "req-html-502"
    assert diag.content_type == "text/html"
    assert diag.response_kind == "html"
    assert diag.provider_message == "Upstream returned an HTML response"
    assert "SECRET_TOKEN_XYZ" not in repr(diag.to_log_extra())


@pytest.mark.asyncio
async def test_malformed_json_and_missing_id_diagnostics_are_recorded():
    def bad_json_handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            headers={"content-type": "application/json; charset=utf-8", "x-request-id": "req-bad"},
            text="{not-valid-json",
        )

    client = make_client(bad_json_handler)
    try:
        with pytest.raises(ProviderMalformedResponse) as exc_info:
            await client.get_tryon("job-bad-json", correlation_id="corr-bad-json")
    finally:
        await client.aclose()

    diag = exc_info.value.diagnostics
    assert diag is not None
    assert diag.status_code == 200
    assert diag.request_id == "req-bad"
    assert diag.content_type == "application/json"
    assert diag.response_kind == "malformed_json"
    assert diag.correlation_id == "corr-bad-json"

    def missing_id_handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            202,
            headers={"content-type": "application/json", "x-request-id": "req-missing-id"},
            json={"status": "pending"},
        )

    client2 = make_client(missing_id_handler)
    try:
        with pytest.raises(ProviderMalformedResponse) as exc_info2:
            await client2.create_tryon(
                "person-1",
                "garment-1",
                "The Everyday Tee",
                consent=True,
                idempotency_key="missing-id-diag-key",
                correlation_id="corr-missing-id",
            )
    finally:
        await client2.aclose()

    diag2 = exc_info2.value.diagnostics
    assert diag2 is not None
    assert diag2.request_id == "req-missing-id"
    assert diag2.correlation_id == "corr-missing-id"
    assert diag2.idempotency_key_supplied is True
    assert diag2.response_kind == "json"
