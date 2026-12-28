from __future__ import annotations

import asyncio
import base64
import binascii
import email.utils
import logging
import random
import re
import time
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any, Callable

import httpx

logger = logging.getLogger("dfr.clothsy")

_REQUEST_ID_HEADERS = (
    "x-request-id",
    "request-id",
    "x-correlation-id",
    "cf-ray",
    "x-amzn-requestid",
    "x-trace-id",
)
_CONTROL_CHARS_RE = re.compile(r"[\x00-\x1f\x7f]+")
_WHITESPACE_RE = re.compile(r"\s+")
_BEARER_RE = re.compile(r"\bBearer\s+[A-Za-z0-9._~+/=-]+", re.IGNORECASE)
_SECRET_KV_RE = re.compile(
    r"\b(api[_-]?key|token|secret|password|authorization)(\s*[:=]\s*)([^\s,;\"']+)",
    re.IGNORECASE,
)
_API_KEY_PREFIX_RE = re.compile(r"\b(?:sk|pk|ck|cl|clothsy)[_-][A-Za-z0-9_-]{8,}\b", re.IGNORECASE)
_DATA_URI_RE = re.compile(r"data:image/[^\s\"',;]+(?:;base64,[A-Za-z0-9+/=]+)?", re.IGNORECASE)
_EMAIL_RE = re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")
_LONG_TOKEN_RE = re.compile(r"[A-Za-z0-9+/=_-]{40,}")


def _sanitize_text(
    value: str | None,
    *,
    max_len: int = 200,
    redact_values: tuple[str, ...] = (),
) -> str | None:
    if not isinstance(value, str):
        return None
    cleaned = _CONTROL_CHARS_RE.sub(" ", value)
    cleaned = _WHITESPACE_RE.sub(" ", cleaned).strip()
    if not cleaned:
        return None
    for secret in redact_values:
        if secret and len(secret) >= 4 and secret in cleaned:
            cleaned = cleaned.replace(secret, "[REDACTED]")
    cleaned = _DATA_URI_RE.sub("[REDACTED_IMAGE]", cleaned)
    cleaned = _BEARER_RE.sub("Bearer [REDACTED]", cleaned)
    cleaned = _SECRET_KV_RE.sub(r"\1\2[REDACTED]", cleaned)
    cleaned = _API_KEY_PREFIX_RE.sub("[REDACTED]", cleaned)
    cleaned = _EMAIL_RE.sub("[REDACTED_EMAIL]", cleaned)
    cleaned = _LONG_TOKEN_RE.sub("[REDACTED]", cleaned)
    if len(cleaned) > max_len:
        cleaned = cleaned[: max_len - 3].rstrip() + "..."
    return cleaned or None


def _sanitize_content_type(headers: httpx.Headers) -> str | None:
    raw = headers.get("content-type")
    if not raw:
        return None
    media_type = raw.split(";", 1)[0].strip().lower()
    if not media_type:
        return None
    return _CONTROL_CHARS_RE.sub("", media_type)[:80] or None


def _extract_request_id(
    headers: httpx.Headers,
    *,
    redact_values: tuple[str, ...] = (),
) -> str | None:
    for header in _REQUEST_ID_HEADERS:
        raw = headers.get(header)
        if raw:
            cleaned = _CONTROL_CHARS_RE.sub("", raw).strip()
            for secret in redact_values:
                if secret and len(secret) >= 4 and secret in cleaned:
                    cleaned = cleaned.replace(secret, "[REDACTED]")
            cleaned = _API_KEY_PREFIX_RE.sub("[REDACTED]", cleaned)
            cleaned = _EMAIL_RE.sub("[REDACTED_EMAIL]", cleaned)
            if cleaned:
                return cleaned[:128]
    return None


@dataclass(frozen=True)
class ProviderDiagnostics:
    """Safe, redacted metadata captured for Clothsy HTTP responses and failures."""

    operation: str
    status_code: int | None = None
    provider_code: str | None = None
    provider_message: str | None = None
    request_id: str | None = None
    retry_after: float | None = None
    retry_after_raw: str | None = None
    attempt: int | None = None
    correlation_id: str | None = None
    idempotency_key_supplied: bool = False
    content_type: str | None = None
    response_kind: str | None = None

    def to_log_extra(self) -> dict[str, Any]:
        payload: dict[str, Any] = {
            "provider_operation": self.operation,
            "idempotency_key_supplied": self.idempotency_key_supplied,
        }
        for key, value in (
            ("provider_status_code", self.status_code),
            ("provider_code", self.provider_code),
            ("provider_message", self.provider_message),
            ("provider_request_id", self.request_id),
            ("retry_after_seconds", self.retry_after),
            ("retry_after_raw", self.retry_after_raw),
            ("provider_attempt", self.attempt),
            ("correlation_id", self.correlation_id),
            ("provider_content_type", self.content_type),
            ("provider_response_kind", self.response_kind),
        ):
            if value is not None:
                payload[key] = value
        return payload


class ProviderError(RuntimeError):
    def __init__(
        self,
        message: str,
        *,
        status_code: int | None = None,
        diagnostics: ProviderDiagnostics | None = None,
    ) -> None:
        super().__init__(message)
        self.diagnostics = diagnostics
        self.status_code = (
            status_code
            if status_code is not None
            else (diagnostics.status_code if diagnostics else None)
        )


class ProviderUnavailable(ProviderError):
    """The provider could not be reached or returned a transient server error."""


class ProviderTimeout(ProviderError):
    """The provider request exceeded its bounded time budget."""


class ProviderRateLimited(ProviderError):
    def __init__(
        self,
        retry_after: float | None = None,
        *,
        status_code: int = 429,
        diagnostics: ProviderDiagnostics | None = None,
    ) -> None:
        super().__init__(
            "Clothsy rate limited the request",
            status_code=status_code,
            diagnostics=diagnostics,
        )
        self.retry_after = retry_after


class ProviderRejected(ProviderError):
    """The provider returned a non-retryable client error."""


class ProviderMalformedResponse(ProviderError):
    """The provider response does not match the expected contract."""


class ClothsyClient:
    """HTTP adapter with explicit timeouts, safe diagnostics, and operation-specific retry rules.

    Image upload is a non-idempotent POST and is never retried automatically.
    Try-on creation retries retryable responses and transport failures only
    with the exact same Idempotency-Key. Clothsy guarantees same-key replay
    returns the original try-on rather than charging for a duplicate.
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
        self._api_key = api_key
        self._client = httpx.AsyncClient(
            base_url=base_url.rstrip("/") + "/",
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

    def _redact_tuple(self, extra: tuple[str, ...] = ()) -> tuple[str, ...]:
        return tuple(value for value in (self._api_key, *extra) if value)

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
    def _extract_json_error_fields(
        decoded: dict[str, Any],
        *,
        redact_values: tuple[str, ...] = (),
    ) -> tuple[str | None, str | None]:
        candidates: list[dict[str, Any]] = [decoded]
        for nested_key in ("error", "data"):
            nested = decoded.get(nested_key)
            if isinstance(nested, dict):
                candidates.append(nested)
        errors_list = decoded.get("errors")
        if isinstance(errors_list, list) and errors_list and isinstance(errors_list[0], dict):
            candidates.append(errors_list[0])

        provider_code: str | None = None
        provider_message: str | None = None
        for obj in candidates:
            if provider_code is None:
                for key in ("code", "error_code", "errorCode", "type"):
                    val = obj.get(key)
                    if isinstance(val, str) and val.strip():
                        provider_code = _sanitize_text(val, max_len=80, redact_values=redact_values)
                        if provider_code:
                            break
            if provider_message is None:
                for key in ("message", "detail", "reason", "title", "error"):
                    val = obj.get(key)
                    if isinstance(val, str) and val.strip():
                        provider_message = _sanitize_text(
                            val, max_len=200, redact_values=redact_values
                        )
                        if provider_message:
                            break
        return provider_code, provider_message

    @classmethod
    def _inspect_response(
        cls,
        response: httpx.Response,
        *,
        operation: str,
        attempt: int | None = None,
        correlation_id: str | None = None,
        idempotency_key_supplied: bool = False,
        redact_values: tuple[str, ...] = (),
    ) -> ProviderDiagnostics:
        content_type = _sanitize_content_type(response.headers)
        request_id = _extract_request_id(response.headers, redact_values=redact_values)
        retry_after_header = response.headers.get("Retry-After")
        retry_after = cls._retry_after(retry_after_header)
        retry_after_raw = _sanitize_text(
            retry_after_header, max_len=64, redact_values=redact_values
        )

        raw_text = response.text or ""
        stripped = raw_text.lstrip()
        provider_code: str | None = None
        provider_message: str | None = None
        response_kind: str

        if not stripped:
            response_kind = "empty"
        elif (
            (content_type and ("html" in content_type or "xhtml" in content_type))
            or stripped[:15].lower().startswith("<!doctype html")
            or stripped[:6].lower().startswith("<html")
        ):
            # Never log raw upstream HTML error pages.
            response_kind = "html"
            provider_message = "Upstream returned an HTML response"
        else:
            try:
                decoded = response.json()
            except ValueError:
                if content_type and "json" in content_type:
                    response_kind = "malformed_json"
                    provider_message = "Clothsy returned invalid JSON"
                else:
                    response_kind = "plain_text"
                    provider_message = _sanitize_text(
                        stripped[:400], max_len=160, redact_values=redact_values
                    )
            else:
                if isinstance(decoded, dict):
                    response_kind = "json"
                    provider_code, provider_message = cls._extract_json_error_fields(
                        decoded, redact_values=redact_values
                    )
                else:
                    response_kind = "malformed_json"
                    provider_message = "Clothsy response must be a JSON object"

        return ProviderDiagnostics(
            operation=operation,
            status_code=response.status_code,
            provider_code=provider_code,
            provider_message=provider_message,
            request_id=request_id,
            retry_after=retry_after,
            retry_after_raw=retry_after_raw,
            attempt=attempt,
            correlation_id=correlation_id,
            idempotency_key_supplied=idempotency_key_supplied,
            content_type=content_type,
            response_kind=response_kind,
        )

    @classmethod
    def _payload(
        cls,
        response: httpx.Response,
        *,
        diagnostics: ProviderDiagnostics | None = None,
    ) -> dict[str, Any]:
        try:
            decoded = response.json()
        except ValueError as exc:
            logger.error(
                "clothsy_malformed_json",
                extra=diagnostics.to_log_extra() if diagnostics else {},
            )
            raise ProviderMalformedResponse(
                "Clothsy returned invalid JSON",
                status_code=response.status_code,
                diagnostics=diagnostics,
            ) from exc
        if not isinstance(decoded, dict):
            logger.error(
                "clothsy_non_object_json",
                extra=diagnostics.to_log_extra() if diagnostics else {},
            )
            raise ProviderMalformedResponse(
                "Clothsy response must be a JSON object",
                status_code=response.status_code,
                diagnostics=diagnostics,
            )
        data = decoded.get("data", decoded)
        if not isinstance(data, dict):
            logger.error(
                "clothsy_non_object_data",
                extra=diagnostics.to_log_extra() if diagnostics else {},
            )
            raise ProviderMalformedResponse(
                "Clothsy response data must be a JSON object",
                status_code=response.status_code,
                diagnostics=diagnostics,
            )
        return data

    @classmethod
    def _raise_status(
        cls,
        response: httpx.Response,
        *,
        diagnostics: ProviderDiagnostics | None = None,
    ) -> None:
        if response.status_code == 429:
            retry_after = (
                diagnostics.retry_after
                if diagnostics is not None
                else cls._retry_after(response.headers.get("Retry-After"))
            )
            logger.warning(
                "clothsy_rate_limited",
                extra=diagnostics.to_log_extra() if diagnostics else {"provider_status_code": 429},
            )
            raise ProviderRateLimited(
                retry_after,
                status_code=429,
                diagnostics=diagnostics,
            )
        if response.status_code >= 500:
            logger.error(
                "clothsy_server_error",
                extra=(
                    diagnostics.to_log_extra()
                    if diagnostics
                    else {"provider_status_code": response.status_code}
                ),
            )
            raise ProviderUnavailable(
                "Clothsy is temporarily unavailable",
                status_code=response.status_code,
                diagnostics=diagnostics,
            )
        if response.status_code >= 400:
            logger.error(
                "clothsy_request_rejected",
                extra=(
                    diagnostics.to_log_extra()
                    if diagnostics
                    else {"provider_status_code": response.status_code}
                ),
            )
            raise ProviderRejected(
                "Clothsy rejected the request",
                status_code=response.status_code,
                diagnostics=diagnostics,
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
        operation: str,
        json_body: dict[str, Any] | None = None,
        idempotency_key: str | None = None,
        retry_network_errors: bool,
        correlation_id: str | None = None,
        redact_values: tuple[str, ...] = (),
    ) -> tuple[httpx.Response, int]:
        started = self._monotonic()
        attempt = 0
        idempotency_supplied = bool(idempotency_key)
        headers = {"Idempotency-Key": idempotency_key} if idempotency_key else None
        all_redact = self._redact_tuple(redact_values)

        while True:
            attempt_number = attempt + 1
            remaining = self._max_elapsed - (self._monotonic() - started)
            if remaining <= 0:
                diag = ProviderDiagnostics(
                    operation=operation,
                    attempt=attempt_number,
                    correlation_id=correlation_id,
                    idempotency_key_supplied=idempotency_supplied,
                    response_kind="timeout",
                )
                logger.warning("clothsy_retry_budget_exhausted", extra=diag.to_log_extra())
                raise ProviderTimeout(
                    "Clothsy retry elapsed-time limit exceeded",
                    diagnostics=diag,
                )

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
                diag = ProviderDiagnostics(
                    operation=operation,
                    attempt=attempt_number,
                    correlation_id=correlation_id,
                    idempotency_key_supplied=idempotency_supplied,
                    response_kind="timeout",
                )
                # Retrying is safe only for GETs or POSTs carrying the same provider key.
                retryable_method = method.upper() == "GET" or (
                    method.upper() == "POST" and idempotency_supplied
                )
                if retry_network_errors and retryable_method and attempt + 1 < self._max_attempts:
                    delay = self._backoff(attempt)
                    if self._monotonic() - started + delay >= self._max_elapsed:
                        logger.error("clothsy_timeout_budget_exhausted", extra=diag.to_log_extra())
                        raise ProviderTimeout(
                            "Clothsy retry elapsed-time limit exceeded",
                            diagnostics=diag,
                        ) from exc
                    logger.warning(
                        "clothsy_timeout_retrying",
                        extra={**diag.to_log_extra(), "retry_delay_seconds": round(delay, 3)},
                    )
                    await self._sleep(delay)
                    attempt += 1
                    continue
                logger.error("clothsy_request_timed_out", extra=diag.to_log_extra())
                raise ProviderTimeout(
                    "Clothsy request timed out; provider outcome may be unknown",
                    diagnostics=diag,
                ) from exc
            except httpx.NetworkError as exc:
                diag = ProviderDiagnostics(
                    operation=operation,
                    attempt=attempt_number,
                    correlation_id=correlation_id,
                    idempotency_key_supplied=idempotency_supplied,
                    response_kind="network_error",
                )
                retryable_method = method.upper() == "GET" or (
                    method.upper() == "POST" and idempotency_supplied
                )
                if retry_network_errors and retryable_method and attempt + 1 < self._max_attempts:
                    delay = self._backoff(attempt)
                    if self._monotonic() - started + delay >= self._max_elapsed:
                        logger.error("clothsy_network_budget_exhausted", extra=diag.to_log_extra())
                        raise ProviderTimeout(
                            "Clothsy retry elapsed-time limit exceeded",
                            diagnostics=diag,
                        ) from exc
                    logger.warning(
                        "clothsy_network_error_retrying",
                        extra={**diag.to_log_extra(), "retry_delay_seconds": round(delay, 3)},
                    )
                    await self._sleep(delay)
                    attempt += 1
                    continue
                logger.error("clothsy_network_error", extra=diag.to_log_extra())
                raise ProviderUnavailable(
                    "Clothsy network request failed; provider outcome may be unknown",
                    diagnostics=diag,
                ) from exc

            if response.status_code == 429 or response.status_code >= 500:
                diag = self._inspect_response(
                    response,
                    operation=operation,
                    attempt=attempt_number,
                    correlation_id=correlation_id,
                    idempotency_key_supplied=idempotency_supplied,
                    redact_values=all_redact,
                )
                retry_allowed = method.upper() == "GET" or (
                    method.upper() == "POST" and idempotency_supplied
                )
                if retry_allowed and attempt + 1 < self._max_attempts:
                    delay = self._backoff(attempt, diag.retry_after)
                    if self._monotonic() - started + delay >= self._max_elapsed:
                        if response.status_code == 429:
                            logger.warning(
                                "clothsy_rate_limit_budget_exhausted",
                                extra=diag.to_log_extra(),
                            )
                            raise ProviderRateLimited(diag.retry_after, diagnostics=diag)
                        logger.error(
                            "clothsy_server_error_budget_exhausted",
                            extra=diag.to_log_extra(),
                        )
                        raise ProviderTimeout(
                            "Clothsy retry elapsed-time limit exceeded",
                            status_code=response.status_code,
                            diagnostics=diag,
                        )
                    logger.warning(
                        "clothsy_retryable_status_retrying",
                        extra={**diag.to_log_extra(), "retry_delay_seconds": round(delay, 3)},
                    )
                    await self._sleep(delay)
                    attempt += 1
                    continue
            return response, attempt_number

    async def get_account(self, *, correlation_id: str | None = None) -> dict[str, Any]:
        """Read-only account probe for diagnostics; never logs credentials or account secrets."""
        response, attempt_number = await self._request_with_retry(
            "GET",
            "account",
            operation="account",
            retry_network_errors=True,
            correlation_id=correlation_id,
        )
        diag = self._inspect_response(
            response,
            operation="account",
            attempt=attempt_number,
            correlation_id=correlation_id,
            idempotency_key_supplied=False,
            redact_values=self._redact_tuple(),
        )
        self._raise_status(response, diagnostics=diag)
        data = self._payload(response, diagnostics=diag)
        logger.info(
            "clothsy_account_ok",
            extra={
                "provider_operation": "account",
                "provider_status_code": diag.status_code,
                "provider_attempt": attempt_number,
                **({"provider_request_id": diag.request_id} if diag.request_id else {}),
                **({"correlation_id": correlation_id} if correlation_id else {}),
            },
        )
        return data

    async def upload_image(
        self,
        image_base64: str,
        kind: str,
        *,
        correlation_id: str | None = None,
    ) -> tuple[str, datetime]:
        if not image_base64:
            raise ValueError("Image payload must not be empty")
        if kind not in {"person", "garment"}:
            raise ValueError("Image kind must be person or garment")
        encoded = (
            image_base64.split(",", 1)[1]
            if image_base64.startswith("data:") and "," in image_base64
            else image_base64
        )
        try:
            image_bytes = base64.b64decode(encoded, validate=True)
        except (ValueError, binascii.Error) as exc:
            raise ValueError("Image payload must be valid base64") from exc
        if not image_bytes:
            raise ValueError("Image payload must not be empty")
        if len(image_bytes) > 4 * 1024 * 1024:
            raise ValueError("Clothsy images must not exceed 4 MB")
        if image_bytes.startswith(b"\x89PNG\r\n\x1a\n"):
            extension, media_type = "png", "image/png"
        elif image_bytes.startswith(b"\xff\xd8"):
            extension, media_type = "jpg", "image/jpeg"
        else:
            raise ValueError("Clothsy accepts JPEG or PNG images only")

        redact_values = self._redact_tuple((encoded[:64],))
        try:
            response = await asyncio.wait_for(
                self._client.post(
                    "images",
                    files={"file": (f"clothsy-{kind}.{extension}", image_bytes, media_type)},
                ),
                timeout=self._max_elapsed,
            )
        except (httpx.TimeoutException, TimeoutError) as exc:
            diag = ProviderDiagnostics(
                operation="upload_image",
                attempt=1,
                correlation_id=correlation_id,
                idempotency_key_supplied=False,
                response_kind="timeout",
            )
            logger.error("clothsy_image_upload_timed_out", extra=diag.to_log_extra())
            raise ProviderTimeout(
                "Clothsy image upload timed out; upload was not retried",
                diagnostics=diag,
            ) from exc
        except httpx.NetworkError as exc:
            diag = ProviderDiagnostics(
                operation="upload_image",
                attempt=1,
                correlation_id=correlation_id,
                idempotency_key_supplied=False,
                response_kind="network_error",
            )
            logger.error("clothsy_image_upload_network_error", extra=diag.to_log_extra())
            raise ProviderUnavailable(
                "Clothsy image upload failed; upload was not retried",
                diagnostics=diag,
            ) from exc

        diag = self._inspect_response(
            response,
            operation="upload_image",
            attempt=1,
            correlation_id=correlation_id,
            idempotency_key_supplied=False,
            redact_values=redact_values,
        )
        self._raise_status(response, diagnostics=diag)
        data = self._payload(response, diagnostics=diag)
        image_id = data.get("id") or data.get("image_id")
        if not isinstance(image_id, str) or not image_id.strip():
            logger.error("clothsy_image_missing_id", extra=diag.to_log_extra())
            raise ProviderMalformedResponse(
                "Clothsy image response did not contain id",
                status_code=response.status_code,
                diagnostics=diag,
            )

        expires_at_raw = data.get("expiresAt")
        if not isinstance(expires_at_raw, str) or not expires_at_raw.strip():
            logger.error("clothsy_image_missing_expiry", extra=diag.to_log_extra())
            raise ProviderMalformedResponse(
                "Clothsy image response did not contain expiresAt",
                status_code=response.status_code,
                diagnostics=diag,
            )
        try:
            expires_at = datetime.fromisoformat(expires_at_raw.replace("Z", "+00:00"))
        except ValueError as exc:
            logger.error("clothsy_image_invalid_expiry", extra=diag.to_log_extra())
            raise ProviderMalformedResponse(
                "Clothsy image response contained an invalid expiresAt",
                status_code=response.status_code,
                diagnostics=diag,
            ) from exc
        if expires_at.tzinfo is None or expires_at.utcoffset() is None:
            logger.error("clothsy_image_naive_expiry", extra=diag.to_log_extra())
            raise ProviderMalformedResponse(
                "Clothsy expiresAt must include a timezone",
                status_code=response.status_code,
                diagnostics=diag,
            )
        expires_at = expires_at.astimezone(timezone.utc)
        if expires_at <= datetime.now(timezone.utc):
            logger.error("clothsy_image_expired", extra=diag.to_log_extra())
            raise ProviderMalformedResponse(
                "Clothsy returned an already-expired image reference",
                status_code=response.status_code,
                diagnostics=diag,
            )
        logger.info(
            "clothsy_image_upload_ok",
            extra={
                "provider_operation": "upload_image",
                "image_kind": kind,
                "provider_status_code": diag.status_code,
                "provider_attempt": 1,
                **({"provider_request_id": diag.request_id} if diag.request_id else {}),
                **({"correlation_id": correlation_id} if correlation_id else {}),
            },
        )
        return image_id, expires_at

    async def create_tryon(
        self,
        person_image_id: str,
        garment_image_id: str,
        garment_title: str,
        *,
        consent: bool,
        idempotency_key: str,
        correlation_id: str | None = None,
    ) -> str:
        if consent is not True:
            raise ValueError("Explicit consent is required at the provider boundary")
        if re.fullmatch(r"[A-Za-z0-9_-]{8,128}", idempotency_key or "") is None:
            raise ValueError("Clothsy Idempotency-Key must be 8-128 allowed characters")
        cleaned_title = (garment_title or "").strip()
        if not cleaned_title or len(cleaned_title) > 120:
            raise ValueError("Clothsy garment title must be 1-120 characters")

        redact_values = (person_image_id, garment_image_id, idempotency_key)
        response, attempt_number = await self._request_with_retry(
            "POST",
            "tryons",
            operation="create_tryon",
            json_body={
                "personImageId": person_image_id,
                "garmentImageId": garment_image_id,
                "title": cleaned_title,
                "consent": True,
            },
            idempotency_key=idempotency_key,
            # Clothsy guarantees same-key replay returns the original job.
            retry_network_errors=True,
            correlation_id=correlation_id,
            redact_values=redact_values,
        )
        diag = self._inspect_response(
            response,
            operation="create_tryon",
            attempt=attempt_number,
            correlation_id=correlation_id,
            idempotency_key_supplied=True,
            redact_values=self._redact_tuple(redact_values),
        )
        self._raise_status(response, diagnostics=diag)
        data = self._payload(response, diagnostics=diag)
        provider_id = data.get("tryon_id") or data.get("id")
        if not isinstance(provider_id, str) or not provider_id.strip():
            logger.error("clothsy_tryon_missing_id", extra=diag.to_log_extra())
            raise ProviderMalformedResponse(
                "Clothsy try-on response did not contain tryon_id",
                status_code=response.status_code,
                diagnostics=diag,
            )
        logger.info(
            "clothsy_tryon_created",
            extra={
                "provider_operation": "create_tryon",
                "provider_status_code": diag.status_code,
                "provider_attempt": attempt_number,
                "idempotency_key_supplied": True,
                "provider_job_confirmed": True,
                **({"provider_request_id": diag.request_id} if diag.request_id else {}),
                **({"correlation_id": correlation_id} if correlation_id else {}),
            },
        )
        return provider_id

    async def get_tryon(
        self,
        provider_tryon_id: str,
        *,
        correlation_id: str | None = None,
    ) -> dict[str, Any]:
        if not provider_tryon_id:
            raise ValueError("provider_tryon_id is required")
        redact_values = (provider_tryon_id,)
        response, attempt_number = await self._request_with_retry(
            "GET",
            f"tryons/{provider_tryon_id}",
            operation="get_tryon",
            retry_network_errors=True,
            correlation_id=correlation_id,
            redact_values=redact_values,
        )
        diag = self._inspect_response(
            response,
            operation="get_tryon",
            attempt=attempt_number,
            correlation_id=correlation_id,
            idempotency_key_supplied=False,
            redact_values=self._redact_tuple(redact_values),
        )
        self._raise_status(response, diagnostics=diag)
        data = self._payload(response, diagnostics=diag)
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
            logger.error("clothsy_unknown_status", extra=diag.to_log_extra())
            raise ProviderMalformedResponse(
                "Clothsy returned an unknown job status",
                status_code=response.status_code,
                diagnostics=diag,
            )
        result_url = data.get("resultUrl") or data.get("result_url") or data.get("image_url")
        if result_url is not None and (
            not isinstance(result_url, str) or not result_url.startswith("https://")
        ):
            logger.error("clothsy_invalid_result_url", extra=diag.to_log_extra())
            raise ProviderMalformedResponse(
                "Clothsy returned an invalid result URL",
                status_code=response.status_code,
                diagnostics=diag,
            )
        return {"status": statuses[raw_status], "result_url": result_url}
