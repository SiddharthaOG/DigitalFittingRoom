from __future__ import annotations

import asyncio
import email.utils
import logging
import random
import time
from datetime import datetime, timezone
from typing import Any, Callable

import httpx

logger = logging.getLogger("dfr.clothsy")


class ProviderError(RuntimeError):
    def __init__(self, message: str, *, status_code: int | None = None) -> None:
        super().__init__(message)
        self.status_code = status_code


class ProviderUnavailable(ProviderError):
    """The provider could not be reached or returned a transient server error."""


class ProviderTimeout(ProviderError):
    """The provider request exceeded its bounded time budget."""


class ProviderRateLimited(ProviderError):
    def __init__(self, retry_after: float | None = None) -> None:
        super().__init__("Clothsy rate limited the request", status_code=429)
        self.retry_after = retry_after


class ProviderRejected(ProviderError):
    """The provider returned a non-retryable client error."""


class ProviderMalformedResponse(ProviderError):
    """The provider response does not match the expected contract."""


class ClothsyClient:
    """HTTP adapter with explicit timeouts and operation-specific retry rules.

    Image upload is a non-idempotent POST and is never retried automatically.
    Try-on creation is retried only for explicit 429/5xx responses, reusing the
    exact caller-supplied Idempotency-Key. Network and timeout failures are
    ambiguous and are surfaced without automatic resubmission.
    """

    def __init__(
        self,
        api_key: str,
        base_url: str,
        *,
        transport: httpx.AsyncBaseTransport | None = None,
        connect_timeout: float = 4.0,
        read_timeout: float = 22.0,
        write_timeout: float = 18.0,
        pool_timeout: float = 4.0,
        max_attempts: int = 3,
        max_elapsed_seconds: float = 35.0,
        sleep: Callable[[float], Any] = asyncio.sleep,
        monotonic: Callable[[], float] = time.monotonic,
        random_fn: Callable[[], float] = random.random,
    ) -> None:
        if not api_key.strip():
            raise ValueError("CLOTHSY_API_KEY is required in real-provider mode")
        if max_attempts < 1 or max_elapsed_seconds <= 0:
            raise ValueError("Provider retry limits must be positive")
        self._client = httpx.AsyncClient(
            base_url=base_url.rstrip("/"),
            headers={
                "Authorization": f"Bearer {api_key}",
                "Accept": "application/json",
            },
            timeout=httpx.Timeout(
                connect=connect_timeout,
                read=read_timeout,
                write=write_timeout,
                pool=pool_timeout,
            ),
            transport=transport,
        )
        self._connect_timeout = connect_timeout
        self._read_timeout = read_timeout
        self._write_timeout = write_timeout
        self._pool_timeout = pool_timeout
        self._max_attempts = max_attempts
        self._max_elapsed = max_elapsed_seconds
        self._sleep = sleep
        self._monotonic = monotonic
        self._random = random_fn

    async def aclose(self) -> None:
        await self._client.aclose()

    @staticmethod
    def _retry_after(value: str | None) -> float | None:
        if not value:
            return None
        try:
            return max(0.0, min(float(value), 30.0))
        except ValueError:
            try:
                parsed = email.utils.parsedate_to_datetime(value)
                if parsed.tzinfo is None:
                    parsed = parsed.replace(tzinfo=timezone.utc)
                delta = (parsed - datetime.now(timezone.utc)).total_seconds()
                return max(0.0, min(delta, 30.0))
            except (TypeError, ValueError, OverflowError):
                return None

    @staticmethod
    def _payload(response: httpx.Response) -> dict[str, Any]:
        try:
            decoded = response.json()
        except ValueError as exc:
            raise ProviderMalformedResponse("Clothsy returned invalid JSON") from exc
        if not isinstance(decoded, dict):
            raise ProviderMalformedResponse("Clothsy response must be a JSON object")
        data = decoded.get("data", decoded)
        if not isinstance(data, dict):
            raise ProviderMalformedResponse("Clothsy response data must be a JSON object")
        return data

    @staticmethod
    def _raise_status(response: httpx.Response) -> None:
        if response.status_code == 429:
            raise ProviderRateLimited(
                ClothsyClient._retry_after(response.headers.get("Retry-After"))
            )
        if response.status_code >= 500:
            raise ProviderUnavailable(
                "Clothsy is temporarily unavailable",
                status_code=response.status_code,
            )
        if response.status_code >= 400:
            raise ProviderRejected(
                "Clothsy rejected the request",
                status_code=response.status_code,
            )

    def _backoff(self, attempt: int, retry_after: float | None = None) -> float:
        if retry_after is not None:
            return min(retry_after, 30.0)
        return min(0.5 * (2**attempt) + self._random() * 0.25, 5.0)

    async def _request_with_retry(
        self,
        method: str,
        path: str,
        *,
        json_body: dict[str, Any] | None = None,
        idempotency_key: str | None = None,
        retry_network_errors: bool,
    ) -> httpx.Response:
        started = self._monotonic()
        attempt = 0
        headers = {"Idempotency-Key": idempotency_key} if idempotency_key else None

        while True:
            remaining = self._max_elapsed - (self._monotonic() - started)
            if remaining <= 0:
                raise ProviderTimeout("Clothsy retry elapsed-time limit exceeded")

            try:
                response = await asyncio.wait_for(
                    self._client.request(
                        method,
                        path,
                        json=json_body,
                        headers=headers,
                        timeout=httpx.Timeout(
                            connect=min(self._connect_timeout, remaining),
                            read=min(self._read_timeout, remaining),
                            write=min(self._write_timeout, remaining),
                            pool=min(self._pool_timeout, remaining),
                        ),
                    ),
                    timeout=remaining,
                )
            except (httpx.TimeoutException, TimeoutError) as exc:
                # A POST may have reached Clothsy. Even with an idempotency key,
                # an ambiguous transport failure is not blindly retried here.
                if (
                    method.upper() == "GET"
                    and retry_network_errors
                    and attempt + 1 < self._max_attempts
                ):
                    delay = self._backoff(attempt)
                    if self._monotonic() - started + delay >= self._max_elapsed:
                        raise ProviderTimeout("Clothsy retry elapsed-time limit exceeded") from exc
                    await self._sleep(delay)
                    attempt += 1
                    continue
                raise ProviderTimeout(
                    "Clothsy request timed out; provider outcome may be unknown"
                ) from exc
            except httpx.NetworkError as exc:
                if (
                    method.upper() == "GET"
                    and retry_network_errors
                    and attempt + 1 < self._max_attempts
                ):
                    delay = self._backoff(attempt)
                    if self._monotonic() - started + delay >= self._max_elapsed:
                        raise ProviderTimeout("Clothsy retry elapsed-time limit exceeded") from exc
                    await self._sleep(delay)
                    attempt += 1
                    continue
                raise ProviderUnavailable(
                    "Clothsy network request failed; provider outcome may be unknown"
                ) from exc

            if response.status_code == 429 or response.status_code >= 500:
                retry_after = self._retry_after(response.headers.get("Retry-After"))
                retry_allowed = method.upper() == "GET" or (
                    method.upper() == "POST" and bool(idempotency_key)
                )
                if retry_allowed and attempt + 1 < self._max_attempts:
                    delay = self._backoff(attempt, retry_after)
                    if self._monotonic() - started + delay >= self._max_elapsed:
                        if response.status_code == 429:
                            raise ProviderRateLimited(retry_after)
                        raise ProviderTimeout("Clothsy retry elapsed-time limit exceeded")
                    await self._sleep(delay)
                    attempt += 1
                    continue
            return response

        # Keep a typed error when the final response exhausted the retry budget.
        if response.status_code == 429:
            raise ProviderRateLimited(self._retry_after(response.headers.get("Retry-After")))
        raise ProviderUnavailable(
            "Clothsy is temporarily unavailable",
            status_code=response.status_code,
        )

    async def upload_image(self, image_base64: str, kind: str) -> str:
        if not image_base64:
            raise ValueError("Image payload must not be empty")
        if kind not in {"person", "garment"}:
            raise ValueError("Image kind must be person or garment")
        try:
            response = await asyncio.wait_for(
                self._client.post(
                    "/images",
                    json={"image": image_base64, "kind": kind},
                ),
                timeout=self._max_elapsed,
            )
        except (httpx.TimeoutException, TimeoutError) as exc:
            raise ProviderTimeout("Clothsy image upload timed out; upload was not retried") from exc
        except httpx.NetworkError as exc:
            raise ProviderUnavailable(
                "Clothsy image upload failed; upload was not retried"
            ) from exc
        self._raise_status(response)
        data = self._payload(response)
        image_id = data.get("image_id") or data.get("id")
        if not isinstance(image_id, str) or not image_id.strip():
            raise ProviderMalformedResponse("Clothsy image response did not contain image_id")
        return image_id

    async def create_tryon(
        self,
        person_image_id: str,
        garment_image_id: str,
        garment_title: str,
        *,
        consent: bool,
        idempotency_key: str,
    ) -> str:
        if consent is not True:
            raise ValueError("Explicit consent is required at the provider boundary")
        if not idempotency_key or len(idempotency_key) < 8:
            raise ValueError("A stable idempotency key is required")
        response = await self._request_with_retry(
            "POST",
            "/tryons",
            json_body={
                "person_image_id": person_image_id,
                "garment_image_id": garment_image_id,
                "garment_title": garment_title,
                "consent": True,
            },
            idempotency_key=idempotency_key,
            retry_network_errors=False,
        )
        self._raise_status(response)
        data = self._payload(response)
        provider_id = data.get("tryon_id") or data.get("id")
        if not isinstance(provider_id, str) or not provider_id.strip():
            raise ProviderMalformedResponse("Clothsy try-on response did not contain tryon_id")
        return provider_id

    async def get_tryon(self, provider_tryon_id: str) -> dict[str, Any]:
        if not provider_tryon_id:
            raise ValueError("provider_tryon_id is required")
        response = await self._request_with_retry(
            "GET",
            f"/tryons/{provider_tryon_id}",
            retry_network_errors=True,
        )
        self._raise_status(response)
        data = self._payload(response)
        raw_status = str(data.get("status", "")).strip().lower()
        statuses = {
            "queued": "queued",
            "pending": "queued",
            "created": "queued",
            "processing": "processing",
            "running": "processing",
            "in_progress": "processing",
            "completed": "completed",
            "done": "completed",
            "succeeded": "completed",
            "success": "completed",
            "failed": "failed",
            "error": "failed",
            "rejected": "failed",
            "timed_out": "timed_out",
            "timeout": "timed_out",
            "expired": "timed_out",
        }
        if raw_status not in statuses:
            raise ProviderMalformedResponse("Clothsy returned an unknown job status")
        result_url = data.get("result_url") or data.get("image_url")
        if result_url is not None and (
            not isinstance(result_url, str) or not result_url.startswith(("https://", "http://"))
        ):
            raise ProviderMalformedResponse("Clothsy returned an invalid result URL")
        return {"status": statuses[raw_status], "result_url": result_url}
