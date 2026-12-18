from __future__ import annotations

import base64
import json
import logging
import time
from datetime import datetime, timedelta, timezone
from typing import Any
from uuid import UUID, uuid4

from fastapi import APIRouter, HTTPException, Request, status

from app.clothsy import (
    ClothsyClient,
    ProviderError,
    ProviderMalformedResponse,
    ProviderRateLimited,
    ProviderTimeout,
    ProviderUnavailable,
)
from app.config import settings
from app.db import get_pool
from app.fit_scoring import score_fit
from app.garment_images import GarmentImageError, get_or_upload_garment_image
from app.image_validation import ImageTooLarge, InvalidImage, decode_image
from app.models import (
    DebugTryOnResponse,
    FitPayload,
    GarmentListResponse,
    SessionCreateRequest,
    SessionCreateResponse,
    TimingPayload,
    TryOnCreateRequest,
    TryOnCreateResponse,
    TryOnStatusResponse,
)

logger = logging.getLogger("dfr.routes")
router = APIRouter()


def _fail(code: str, message: str, http_status: int) -> None:
    raise HTTPException(status_code=http_status, detail={"error": message, "code": code})


def _json_object(value: Any) -> dict[str, Any]:
    if isinstance(value, str):
        try:
            value = json.loads(value)
        except ValueError:
            return {}
    return value if isinstance(value, dict) else {}


def _event(request: Request, event: str, **fields: Any) -> None:
    record = {"event": event, "correlation_id": request.state.correlation_id, **fields}
    logger.info(json.dumps(record, separators=(",", ":"), default=str))


def _provider(request: Request) -> ClothsyClient:
    client = getattr(request.app.state, "clothsy", None)
    if client is None:
        _fail("PROVIDER_UNAVAILABLE", "Real provider mode is not configured", 503)
    return client


def _provider_exception(exc: ProviderError) -> None:
    if isinstance(exc, ProviderRateLimited):
        _fail(
            "PROVIDER_THROTTLED",
            f"Clothsy rate limited the request; retry after {exc.retry_after or 1:.1f}s",
            429,
        )
    if isinstance(exc, ProviderTimeout):
        _fail("PROVIDER_TIMEOUT", str(exc), 504)
    if isinstance(exc, ProviderUnavailable):
        _fail("PROVIDER_UNAVAILABLE", str(exc), 503)
    if isinstance(exc, ProviderMalformedResponse):
        _fail("PROVIDER_BAD_RESPONSE", str(exc), 502)
    _fail("PROVIDER_ERROR", str(exc), 502)


def _insufficient_fit(reason: str = "Measurements are unavailable.") -> dict[str, Any]:
    return {
        "status": "insufficient_data",
        "overall_score": None,
        "confidence": None,
        "recommended_size": None,
        "reason": reason,
        "zones": {},
    }


@router.post("/sessions", response_model=SessionCreateResponse, status_code=status.HTTP_201_CREATED)
async def create_session(payload: SessionCreateRequest, request: Request) -> SessionCreateResponse:
    if payload.consent is not True:
        _fail("CONSENT_REQUIRED", "Explicit consent is required before uploading a photo", 400)
    try:
        image = decode_image(payload.person_image_base64, settings.image_max_bytes)
    except ImageTooLarge as exc:
        _fail("IMAGE_TOO_LARGE", str(exc), 413)
    except InvalidImage as exc:
        _fail("INVALID_IMAGE", str(exc), 422)

    started = time.perf_counter()
    image_id: str | None = None
    pool = get_pool()
    async with pool.acquire() as connection:
        cached = await connection.fetchrow(
            """
            SELECT provider_image_id FROM provider_images
            WHERE kind = 'person' AND image_hash = $1 AND expires_at > NOW()
            """,
            image.sha256_hex,
        )
    if cached is not None:
        image_id = cached["provider_image_id"]
        upload_ms = 0
    elif settings.clothsy_mock:
        image_id = f"mock-person-{image.sha256_hex[:24]}"
        upload_ms = int((time.perf_counter() - started) * 1000)
    else:
        try:
            encoded = base64.b64encode(image.data).decode("ascii")
            image_id = await _provider(request).upload_image(encoded, "person")
        except ProviderError as exc:
            _provider_exception(exc)
        upload_ms = int((time.perf_counter() - started) * 1000)

    expires_at = datetime.now(timezone.utc) + timedelta(hours=settings.session_ttl_hours)
    provider_image_expires_at = datetime.now(timezone.utc) + timedelta(
        hours=settings.provider_image_ttl_hours
    )
    async with pool.acquire() as connection:
        async with connection.transaction():
            await connection.execute(
                """
                INSERT INTO provider_images (kind, image_hash, provider_image_id, expires_at)
                VALUES ('person', $1, $2, $3)
                ON CONFLICT (kind, image_hash) DO UPDATE
                SET provider_image_id = EXCLUDED.provider_image_id,
                    expires_at = EXCLUDED.expires_at,
                    created_at = NOW()
                """,
                image.sha256_hex,
                image_id,
                provider_image_expires_at,
            )
            row = await connection.fetchrow(
                """
                INSERT INTO sessions (
                    person_image_id, person_image_hash, upload_ms, consent_at, expires_at
                )
                VALUES ($1, $2, $3, NOW(), $4)
                RETURNING id, expires_at
                """,
                image_id,
                image.sha256_hex,
                upload_ms,
                expires_at,
            )
    _event(
        request,
        "session_created",
        session_id=row["id"],
        upload_ms=upload_ms,
        mocked=settings.clothsy_mock,
    )
    if cached is None:
        _event(
            request,
            "image_uploaded",
            image_kind="person",
            upload_ms=upload_ms,
            mocked=settings.clothsy_mock,
        )
    return SessionCreateResponse(session_id=row["id"], expires_at=row["expires_at"])


@router.post("/tryons", response_model=TryOnCreateResponse, status_code=status.HTTP_202_ACCEPTED)
async def create_tryon(payload: TryOnCreateRequest, request: Request) -> TryOnCreateResponse:
    if payload.consent is not True:
        _fail("CONSENT_REQUIRED", "Explicit consent is required before creating a try-on", 400)
    pool = get_pool()
    async with pool.acquire() as connection:
        session = await connection.fetchrow(
            "SELECT id, person_image_id, upload_ms, expires_at FROM sessions WHERE id = $1",
            payload.session_id,
        )
        if session is None:
            _fail("SESSION_NOT_FOUND", "Session was not found", 404)
        if session["expires_at"] <= datetime.now(timezone.utc):
            _fail("SESSION_EXPIRED", "Session has expired; upload the photo again", 410)
        garment = await connection.fetchrow(
            """
            SELECT id, title, image_url, size_chart, clothsy_image_id, provider_image_expires_at
            FROM garments WHERE id = $1 AND active = TRUE
            """,
            payload.garment_id,
        )
        if garment is None:
            _fail("GARMENT_NOT_FOUND", "Garment is not present in the active catalogue", 404)
        if payload.garment_title.casefold() != garment["title"].casefold():
            _fail("GARMENT_TITLE_MISMATCH", "garment_title must match the catalogue title", 422)
        async with connection.transaction():
            reserved = await connection.fetchrow(
                """
                INSERT INTO tryon_results (
                    session_id, garment_id, garment_title, idempotency_key, selected_size,
                    status, provider_status, upload_ms, expires_at, mocked, correlation_id,
                    fit_payload
                )
                VALUES (
                    $1, $2, $3, $4, $5, 'queued', 'queued', $6,
                    NOW() + ($7 * INTERVAL '1 hour'),
                        $8, $9, $10::jsonb)
                ON CONFLICT (idempotency_key) DO NOTHING
                RETURNING id
                """,
                payload.session_id,
                payload.garment_id,
                garment["title"],
                payload.idempotency_key,
                payload.selected_size,
                session["upload_ms"],
                settings.tryon_ttl_hours,
                settings.clothsy_mock,
                request.state.correlation_id,
                json.dumps(_insufficient_fit()),
            )
            if reserved is None:
                existing = await connection.fetchrow(
                    """
                    SELECT id, session_id, garment_id FROM tryon_results
                    WHERE idempotency_key = $1
                    """,
                    payload.idempotency_key,
                )
                if existing is None:
                    _fail("IDEMPOTENCY_CONFLICT", "Idempotent request could not be resolved", 409)
                if (
                    existing["session_id"] != payload.session_id
                    or existing["garment_id"] != payload.garment_id
                ):
                    _fail(
                        "IDEMPOTENCY_CONFLICT",
                        "Idempotency key was already used for a different request",
                        409,
                    )
                return TryOnCreateResponse(
                    tryon_id=existing["id"],
                    provider_status="processing",
                    status_url=f"/tryons/{existing['id']}",
                )
            tryon_id = reserved["id"]

    garment_upload_ms = 0
    create_started = time.perf_counter()
    try:
        if settings.clothsy_mock:
            provider_tryon_id = f"mock-tryon-{uuid4().hex}"
        else:
            provider = _provider(request)
            garment_image_id, garment_upload_ms = await get_or_upload_garment_image(
                pool, provider, garment
            )
            create_started = time.perf_counter()
            provider_tryon_id = await provider.create_tryon(
                session["person_image_id"],
                garment_image_id,
                garment["title"],
                consent=True,
                idempotency_key=payload.idempotency_key,
            )
    except GarmentImageError as exc:
        async with pool.acquire() as connection:
            await connection.execute(
                """
                UPDATE tryon_results SET status = 'failed',
                    last_error_code = 'GARMENT_IMAGE_INVALID', completed_at = NOW(),
                    updated_at = NOW() WHERE id = $1
                """,
                tryon_id,
            )
        _fail("INVALID_IMAGE", str(exc), 422)
    except ProviderRateLimited as exc:
        async with pool.acquire() as connection:
            await connection.execute(
                """
                UPDATE tryon_results SET status = 'queued',
                    last_error_code = 'PROVIDER_RATE_LIMITED', updated_at = NOW()
                WHERE id = $1
                """,
                tryon_id,
            )
        _provider_exception(exc)
    except ProviderError as exc:
        # A timeout/network error can mean the provider accepted the request. Keep the job
        # reserved and never create another provider job with a different idempotency key.
        async with pool.acquire() as connection:
            await connection.execute(
                """
                UPDATE tryon_results SET status = 'queued',
                    last_error_code = 'PROVIDER_OUTCOME_UNKNOWN', updated_at = NOW()
                WHERE id = $1
                """,
                tryon_id,
            )
        _provider_exception(exc)

    create_ms = int((time.perf_counter() - create_started) * 1000)
    async with pool.acquire() as connection:
        await connection.execute(
            """
            UPDATE tryon_results
            SET provider_tryon_id = $2, provider_status = 'processing',
                status = 'processing', upload_ms = COALESCE(upload_ms, 0) + $3,
                tryon_ms = $4, updated_at = NOW(), last_error_code = NULL
            WHERE id = $1
            """,
            tryon_id,
            provider_tryon_id,
            garment_upload_ms,
            create_ms,
        )
    _event(
        request,
        "tryon_submitted",
        tryon_id=tryon_id,
        provider_tryon_id=provider_tryon_id,
        tryon_ms=create_ms,
        mocked=settings.clothsy_mock,
    )
    return TryOnCreateResponse(
        tryon_id=tryon_id,
        provider_status="processing",
        status_url=f"/tryons/{tryon_id}",
    )


@router.get("/tryons/{tryon_id}", response_model=TryOnStatusResponse)
async def get_tryon(tryon_id: UUID, request: Request) -> TryOnStatusResponse:
    pool = get_pool()
    async with pool.acquire() as connection:
        row = await connection.fetchrow(
            """
            SELECT tr.*, s.expires_at AS session_expires_at,
                   fp.body_measurements_cm, g.size_chart
            FROM tryon_results tr
            JOIN sessions s ON s.id = tr.session_id
            LEFT JOIN garments g ON g.id = tr.garment_id
            LEFT JOIN LATERAL (
                SELECT body_measurements_cm FROM fit_profiles
                WHERE session_id = tr.session_id ORDER BY updated_at DESC LIMIT 1
            ) fp ON TRUE
            WHERE tr.id = $1
            """,
            tryon_id,
        )
    if row is None:
        _fail("TRYON_NOT_FOUND", "Try-on job was not found", 404)

    current_status = row["status"]
    result_url = row["result_url"]
    fit_payload = _json_object(row["fit_payload"]) or _insufficient_fit()
    poll_ms = 0
    now = datetime.now(timezone.utc)
    expires_at = row["expires_at"]

    if current_status not in {"completed", "failed", "timed_out"} and (
        expires_at <= now or row["session_expires_at"] <= now
    ):
        current_status = "timed_out"
        async with pool.acquire() as connection:
            await connection.execute(
                """
                UPDATE tryon_results SET status = 'timed_out', provider_status = 'timed_out',
                    completed_at = NOW(),
                    end_to_end_ms = GREATEST(
                        0, (EXTRACT(EPOCH FROM (NOW() - created_at)) * 1000)::integer
                    ),
                    updated_at = NOW() WHERE id = $1
                """,
                tryon_id,
            )
        _event(request, "tryon_failed", tryon_id=tryon_id, reason="expired")

    elif settings.clothsy_mock and current_status in {"queued", "processing"}:
        age = (now - row["created_at"]).total_seconds()
        if age >= settings.mock_tryon_duration_seconds:
            current_status = "completed"
            async with pool.acquire() as connection:
                updated = await connection.fetchrow(
                    """
                    UPDATE tryon_results
                    SET status = 'completed', provider_status = 'completed', completed_at = NOW(),
                        end_to_end_ms = (EXTRACT(EPOCH FROM (NOW() - created_at)) * 1000)::integer,
                        fit_payload = $2::jsonb, updated_at = NOW()
                    WHERE id = $1 RETURNING fit_payload, end_to_end_ms
                    """,
                    tryon_id,
                    json.dumps(
                        _insufficient_fit("Mock mode does not generate an image or fit estimate.")
                    ),
                )
            fit_payload = _json_object(updated["fit_payload"])
            _event(request, "tryon_completed", tryon_id=tryon_id, mocked=True)

    elif (
        not settings.clothsy_mock
        and current_status in {"queued", "processing"}
        and row["provider_tryon_id"]
    ):
        started = time.perf_counter()
        try:
            provider_result = await _provider(request).get_tryon(row["provider_tryon_id"])
        except ProviderError as exc:
            _provider_exception(exc)
        poll_ms = int((time.perf_counter() - started) * 1000)
        provider_status = provider_result["status"]
        current_status = provider_status
        result_url = provider_result.get("result_url")
        measurements = _json_object(row["body_measurements_cm"])
        size_chart = _json_object(row["size_chart"])
        if current_status == "completed":
            fit_payload = score_fit(measurements, size_chart, row["selected_size"])
        async with pool.acquire() as connection:
            updated = await connection.fetchrow(
                """
                UPDATE tryon_results
                SET status = $2, provider_status = $2, result_url = $3,
                    poll_total_ms = poll_total_ms + $4,
                    completed_at = CASE
                        WHEN $2 IN ('completed', 'failed', 'timed_out') THEN NOW()
                        ELSE completed_at END,
                    end_to_end_ms = CASE WHEN $2 IN ('completed', 'failed', 'timed_out')
                        THEN (EXTRACT(EPOCH FROM (NOW() - created_at)) * 1000)::integer
                        ELSE end_to_end_ms END,
                    fit_payload = $5::jsonb, updated_at = NOW()
                WHERE id = $1
                RETURNING fit_payload
                """,
                tryon_id,
                current_status,
                result_url,
                poll_ms,
                json.dumps(fit_payload),
            )
            fit_payload = _json_object(updated["fit_payload"])
        _event(
            request,
            "provider_poll",
            tryon_id=tryon_id,
            provider_status=current_status,
            poll_ms=poll_ms,
        )
        if current_status == "completed":
            _event(request, "tryon_completed", tryon_id=tryon_id, mocked=False)
        elif current_status in {"failed", "timed_out"}:
            _event(request, "tryon_failed", tryon_id=tryon_id, provider_status=current_status)

    async with pool.acquire() as connection:
        timing_row = await connection.fetchrow(
            """
            SELECT upload_ms, tryon_ms, poll_total_ms, end_to_end_ms, mocked
            FROM tryon_results WHERE id = $1
            """,
            tryon_id,
        )
    timing = TimingPayload(
        upload_ms=timing_row["upload_ms"],
        tryon_ms=timing_row["tryon_ms"],
        poll_total_ms=timing_row["poll_total_ms"],
        end_to_end_ms=timing_row["end_to_end_ms"],
        mocked=timing_row["mocked"],
    )
    return TryOnStatusResponse(
        tryon_id=tryon_id,
        status=current_status,
        result_url=result_url,
        fit=FitPayload.model_validate(fit_payload),
        timing=timing,
    )


@router.get("/garments", response_model=GarmentListResponse)
async def list_garments() -> GarmentListResponse:
    pool = get_pool()
    async with pool.acquire() as connection:
        rows = await connection.fetch(
            """
            SELECT id, title, image_url, size_chart, category, available_sizes
            FROM garments WHERE active = TRUE ORDER BY title
            """
        )
    items = []
    for row in rows:
        items.append(
            {
                "id": row["id"],
                "title": row["title"],
                "image_url": row["image_url"],
                "size_chart": _json_object(row["size_chart"]),
                "category": row["category"],
                "available_sizes": row["available_sizes"] or [],
            }
        )
    return GarmentListResponse(items=items)


@router.get("/debug/tryons/{tryon_id}", response_model=DebugTryOnResponse)
async def debug_tryon(tryon_id: UUID) -> DebugTryOnResponse:
    pool = get_pool()
    async with pool.acquire() as connection:
        row = await connection.fetchrow(
            """
            SELECT id, status, provider_status, created_at, updated_at, upload_ms,
                   tryon_ms, poll_total_ms, end_to_end_ms, mocked
            FROM tryon_results WHERE id = $1
            """,
            tryon_id,
        )
    if row is None:
        _fail("TRYON_NOT_FOUND", "Try-on job was not found", 404)
    return DebugTryOnResponse(
        tryon_id=row["id"],
        status=row["status"],
        provider_status=row["provider_status"],
        created_at=row["created_at"],
        updated_at=row["updated_at"],
        timing=TimingPayload(
            upload_ms=row["upload_ms"],
            tryon_ms=row["tryon_ms"],
            poll_total_ms=row["poll_total_ms"],
            end_to_end_ms=row["end_to_end_ms"],
            mocked=row["mocked"],
        ),
    )
