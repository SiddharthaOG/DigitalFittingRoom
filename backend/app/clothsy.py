from __future__ import annotations

import asyncio
import email.utils
import logging
import random
import time
from datetime import datetime, timezone
from typing import Any

import httpx

logger = logging.getLogger("dfr.clothsy")


class ProviderError(RuntimeError):
    def __init__(self, message: str, *, status_code: int | None = None) -> None:
        super().__init__(message)
        self.status_code = status_code


class ProviderUnavailable(ProviderError):
    pass


class ProviderRateLimited(ProviderError):
    def __init__(self, retry_after: float | None) -> None:
        super().__init__("Clothsy rate limit reached", status_code=429)
        self.retry_after = retry_after


class ProviderTimeout(ProviderError):
    pass


class ProviderMalformedResponse(ProviderError):
    pass


class ClothsyClient:
    """Server-only Clothsy adapter. POST creation is never retried automatically."""

    def __init__(
        self,
        api_key: str,
        base_url: str,
        *,
        transport: httpx.AsyncBaseTransport | None = None,
        max_elapsed_seconds: float = 35.0,
        sleep=asyncio.sleep,
        random_fn=random.random,
    ) -> None:
        if not api_key:
            raise ValueError("CLOTHSY_API_KEY is required in real-provider mode")
        timeout = httpx.Timeout(connect=4.0, read=22.0, write=18.0, pool=4.0)
        self._client = httpx.AsyncClient(
            base_url=base_url.rstrip("/"),
            headers={"Authorization": f"Bearer {api_key}", "Accept": "application/json"},
            timeout=timeout,
            transport=transport,
        )
        self._max_elapsed = max_elapsed_seconds
        self._sleep = sleep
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
                return max(0.0, min((parsed - datetime.now(timezone.utc)).total_seconds(), 30.0))
            except (TypeError, ValueError, OverflowError):
                return None

    @staticmethod
    def _extract_data(response: httpx.Response) -> dict[str, Any]:
        try:
            payload = response.json()
        except ValueError as exc:
            raise ProviderMalformedResponse("Clothsy returned invalid JSON") from exc
        if not isinstance(payload, dict):
            raise ProviderMalformedResponse("Clothsy response must be a JSON object")
        data = payload.get("data", payload)
        if not isinstance(data, dict):
            raise ProviderMalformedResponse("Clothsy response data must be a JSON object")
        return data

    async def _get(self, path: str) -> httpx.Response:
        deadline = time.monotonic() + self._max_elapsed
        attempt = 0
        while True:
            try:
                response = await self._client.get(path)
            except (httpx.TimeoutException, httpx.NetworkError) as exc:
                if time.monotonic() >= deadline or attempt >= 3:
                    if isinstance(exc, httpx.TimeoutException):
                        raise ProviderTimeout("Clothsy request timed out") from exc
                    raise ProviderUnavailable("Clothsy network request failed") from exc
                delay = min(0.5 * (2**attempt) + self._random() * 0.25, 5.0)
                if time.monotonic() + delay > deadline:
                    raise ProviderTimeout("Clothsy retry deadline exceeded") from exc
                await self._sleep(delay)
                attempt += 1
                continue

            if response.status_code == 429:
                retry_after = self._retry_after(response.headers.get("Retry-After"))
                if attempt >= 3 or time.monotonic() >= deadline:
                    raise ProviderRateLimited(retry_after)
                delay = (
                    retry_after
                    if retry_after is not None
                    else min(0.5 * (2**attempt) + self._random() * 0.25, 5.0)
                )
                if time.monotonic() + delay > deadline:
                    raise ProviderRateLimited(retry_after)
                await self._sleep(delay)
                attempt += 1
                continue

            if response.status_code >= 500:
                if attempt >= 3 or time.monotonic() >= deadline:
                    raise ProviderUnavailable(
                        "Clothsy is temporarily unavailable", status_code=response.status_code
                    )
                delay = min(0.5 * (2**attempt) + self._random() * 0.25, 5.0)
                if time.monotonic() + delay > deadline:
                    raise ProviderTimeout("Clothsy retry deadline exceeded")
                await self._sleep(delay)
                attempt += 1
                continue
            return response

    @staticmethod
    def _raise_response_error(response: httpx.Response) -> None:
        if response.status_code == 429:
            raise ProviderRateLimited(
                ClothsyClient._retry_after(response.headers.get("Retry-After"))
            )
        if response.status_code >= 500:
            raise ProviderUnavailable(
                "Clothsy is temporarily unavailable", status_code=response.status_code
            )
        if response.status_code >= 400:
            raise ProviderError("Clothsy rejected the request", status_code=response.status_code)

    async def upload_image(self, image_base64: str, kind: str) -> str:
        try:
            response = await self._client.post(
                "/images", json={"image": image_base64, "kind": kind}
            )
        except httpx.TimeoutException as exc:
            raise ProviderTimeout("Clothsy image upload timed out; it was not retried") from exc
        except httpx.NetworkError as exc:
            raise ProviderUnavailable("Clothsy image upload failed; it was not retried") from exc
        self._raise_response_error(response)
        data = self._extract_data(response)
        image_id = data.get("image_id") or data.get("id")
        if not isinstance(image_id, str) or not image_id:
            raise ProviderMalformedResponse("Clothsy image response did not contain an image id")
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
            raise ValueError("Explicit consent is required")
        try:
            response = await self._client.post(
                "/tryons",
                json={
                    "person_image_id": person_image_id,
                    "garment_image_id": garment_image_id,
                    "garment_title": garment_title,
                    "consent": True,
                },
                headers={"Idempotency-Key": idempotency_key},
            )
        except httpx.TimeoutException as exc:
            raise ProviderTimeout(
                "Clothsy creation outcome is unknown; do not submit a new key"
            ) from exc
        except httpx.NetworkError as exc:
            raise ProviderUnavailable(
                "Clothsy creation outcome is unknown; do not submit a new key"
            ) from exc
        self._raise_response_error(response)
        data = self._extract_data(response)
        tryon_id = data.get("tryon_id") or data.get("id")
        if not isinstance(tryon_id, str) or not tryon_id:
            raise ProviderMalformedResponse("Clothsy try-on response did not contain a job id")
        return tryon_id

    async def get_tryon(self, provider_tryon_id: str) -> dict[str, Any]:
        response = await self._get(f"/tryons/{provider_tryon_id}")
        self._raise_response_error(response)
        data = self._extract_data(response)
        raw_status = str(data.get("status", "")).strip().lower()
        mapping = {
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
        if raw_status not in mapping:
            raise ProviderMalformedResponse("Clothsy returned an unknown job status")
        result_url = data.get("result_url") or data.get("image_url")
        if result_url is not None and (
            not isinstance(result_url, str) or not result_url.startswith(("https://", "http://"))
        ):
            raise ProviderMalformedResponse("Clothsy returned an invalid result URL")
        return {"status": mapping[raw_status], "result_url": result_url}
