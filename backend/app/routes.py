from __future__ import annotations

import base64
import hashlib
import json
import logging
import time
import warnings
from datetime import datetime, timedelta, timezone
from io import BytesIO
from typing import Any
from uuid import UUID, uuid4

from fastapi import APIRouter, File, Form, Header, HTTPException, Request, UploadFile, status
from PIL import Image, UnidentifiedImageError

from app.clothsy import (
    ClothsyClient,
    ProviderError,
    ProviderMalformedResponse,
    ProviderRateLimited,
    ProviderRejected,
    ProviderTimeout,
    ProviderUnavailable,
)
from app.config import settings
from app.db import get_pool
from app.models import (
    ConciergeAskRequest,
    ConciergeAskResponse,
    ConciergeSuggestedAction,
    DemoTryOnResponse,
    FitAssessment,
    GarmentResponse,
    LegacySessionCreateRequest,
    LegacyTryOnCreateRequest,
    ProviderStatus,
    SessionCreateRequest,
    SessionCreateResponse,
    SessionGarmentCreateResponse,
    TryOnCreateRequest,
    TryOnCreateResponse,
    TryOnStatusResponse,
)

logger = logging.getLogger("dfr.routes")
router = APIRouter()

TERMINAL_PROVIDER_STATUSES = {"completed", "failed", "timed_out"}
PROVIDER_TO_DB_STATUS = {
    "queued": "queued",
    "processing": "processing",
    "completed": "done",
    "failed": "failed",
    "timed_out": "expired",
}
DB_TO_PROVIDER_STATUS = {
    "queued": "queued",
    "processing": "processing",
    "done": "completed",
    "completed": "completed",
    "failed": "failed",
    "expired": "timed_out",
    "timed_out": "timed_out",
}


def _error(
    code: str,
    message: str,
    http_status: int,
    *,
    headers: dict[str, str] | None = None,
) -> None:
    raise HTTPException(
        status_code=http_status,
        detail={"error": message, "code": code},
        headers=headers,
    )


def _row_value(row: Any, key: str, default: Any = None) -> Any:
    if row is None:
        return default
    if isinstance(row, dict):
        return row.get(key, default)
    try:
        return row[key]
    except (KeyError, IndexError, TypeError):
        return default


def _provider(request: Request) -> ClothsyClient:
    client = getattr(request.app.state, "clothsy", None)
    if client is None:
        _error(
            "PROVIDER_NOT_CONFIGURED",
            "Real-provider mode requires CLOTHSY_API_KEY and CLOTHSY_BASE_URL; no mock fallback.",
            503,
        )
    return client


def _provider_error(exc: ProviderError, *, tryon_id: UUID | None = None) -> None:
    diag = getattr(exc, "diagnostics", None)
    extra = diag.to_log_extra() if diag is not None else {}
    if tryon_id is not None:
        extra["tryon_id"] = str(tryon_id)
    if isinstance(exc, ProviderRateLimited):
        logger.warning("provider_request_rate_limited", extra=extra)
        retry_after_header = (
            str(max(1, int(exc.retry_after + 0.999))) if exc.retry_after is not None else None
        )
        _error(
            "PROVIDER_RATE_LIMITED",
            f"Clothsy rate limited the request; retry after {exc.retry_after or 1:.1f}s.",
            429,
            headers={"Retry-After": retry_after_header} if retry_after_header else None,
        )
    if isinstance(exc, ProviderTimeout):
        logger.error("provider_request_timeout", extra=extra)
        _error("PROVIDER_TIMEOUT", str(exc), 504)
    if isinstance(exc, ProviderUnavailable):
        logger.error("provider_request_unavailable", extra=extra)
        _error("PROVIDER_UNAVAILABLE", str(exc), 503)
    if isinstance(exc, ProviderMalformedResponse):
        logger.error("provider_request_malformed", extra=extra)
        _error("PROVIDER_BAD_RESPONSE", str(exc), 502)
    if isinstance(exc, ProviderRejected):
        logger.error("provider_request_rejected", extra=extra)
        _error("PROVIDER_REJECTED", str(exc), 502)
    logger.error("provider_request_error", extra=extra)
    _error("PROVIDER_ERROR", str(exc), 502)


def _json_object(value: object) -> dict[str, object]:
    """Normalize asyncpg JSON/JSONB values to a Python object."""
    if isinstance(value, (str, bytes, bytearray)):
        value = json.loads(value)
    return value if isinstance(value, dict) else {}


def _fit_payload(value: object) -> FitAssessment:
    if isinstance(value, str):
        try:
            value = json.loads(value)
        except ValueError:
            value = None
    if not isinstance(value, dict):
        return FitAssessment(
            status="insufficient_data",
            confidence="insufficient_data",
            reason="Measured body and garment data are not available.",
        )
    return FitAssessment.model_validate(value)


def _decode_image_payload(value: str) -> tuple[bytes, str]:
    encoded = value.split(",", 1)[1] if value.startswith("data:") and "," in value else value
    try:
        image_bytes = base64.b64decode(encoded, validate=True)
    except (ValueError, base64.binascii.Error) as exc:
        _error("INVALID_IMAGE", "The supplied image is not valid base64.", 422)
        raise AssertionError("unreachable") from exc
    if not image_bytes:
        _error("INVALID_IMAGE", "The supplied image is empty.", 422)
    if len(image_bytes) > settings.image_max_bytes:
        _error("IMAGE_TOO_LARGE", "The supplied image exceeds the configured size limit.", 413)
    return image_bytes, base64.b64encode(image_bytes).decode("ascii")


def _response_status(row: Any) -> ProviderStatus:
    submission_state = _row_value(row, "provider_submission_state")
    provider_tryon_id = _row_value(row, "provider_tryon_id")
    if submission_state == "unknown" and not provider_tryon_id:
        return "submission_unknown"
    raw = _row_value(row, "provider_status")
    if raw in {"queued", "processing", "completed", "failed", "timed_out"}:
        return raw
    db_status = _row_value(row, "status")
    return DB_TO_PROVIDER_STATUS.get(db_status, "queued")


def _create_response(tryon_id: UUID, row: Any) -> TryOnCreateResponse:
    provider_tryon_id = _row_value(row, "provider_tryon_id")
    return TryOnCreateResponse(
        tryon_id=tryon_id,
        provider_status=_response_status(row),
        status_url=f"/tryons/{tryon_id}",
        provider_submission_state=_row_value(row, "provider_submission_state"),
        provider_job_confirmed=bool(provider_tryon_id),
        last_error_code=_row_value(row, "last_error_code"),
    )


async def _upload_person_image(
    request: Request,
    pool: Any,
    image_hash: str,
    image_base64: str,
) -> tuple[str, datetime, datetime, int]:
    uploaded_at = datetime.now(timezone.utc)
    expires_at = uploaded_at + timedelta(hours=settings.provider_image_ttl_hours)

    if settings.use_mock_clothsy:
        return f"mock-person-{image_hash[:24]}", uploaded_at, expires_at, 0

    client = _provider(request)
    async with pool.acquire() as connection:
        cached = await connection.fetchrow(
            """
            SELECT provider_image_id, uploaded_at, expires_at
            FROM provider_image_cache
            WHERE image_kind = 'person' AND image_hash = $1
              AND expires_at > NOW() + INTERVAL '5 minutes'
            """,
            image_hash,
        )
    if cached is not None:
        return (
            cached["provider_image_id"],
            cached["uploaded_at"],
            cached["expires_at"],
            0,
        )

    started = time.perf_counter()
    try:
        image_id, expires_at = await client.upload_image(
            image_base64,
            "person",
            correlation_id=f"person-upload-{image_hash[:12]}",
        )
    except ProviderError as exc:
        _provider_error(exc)
        raise AssertionError("unreachable") from exc
    upload_ms = int((time.perf_counter() - started) * 1000)
    uploaded_at = datetime.now(timezone.utc)
    async with pool.acquire() as connection:
        await connection.execute(
            """
            INSERT INTO provider_image_cache (
                image_kind, image_hash, provider_image_id, uploaded_at, expires_at
            )
            VALUES ('person', $1, $2, $3, $4)
            ON CONFLICT (image_kind, image_hash) DO UPDATE
            SET provider_image_id = EXCLUDED.provider_image_id,
                uploaded_at = EXCLUDED.uploaded_at,
                expires_at = EXCLUDED.expires_at
            """,
            image_hash,
            image_id,
            uploaded_at,
            expires_at,
        )
    return image_id, uploaded_at, expires_at, upload_ms


@router.post(
    "/sessions",
    response_model=SessionCreateResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_session(payload: SessionCreateRequest, request: Request) -> SessionCreateResponse:
    if payload.consent is not True:
        _error("CONSENT_REQUIRED", "Explicit consent is required before image upload.", 400)
    image_bytes, encoded_image = _decode_image_payload(payload.person_image_base64)
    image_hash = hashlib.sha256(image_bytes).hexdigest()
    pool = get_pool()
    try:
        image_id, uploaded_at, provider_expires_at, upload_ms = await _upload_person_image(
            request,
            pool,
            image_hash,
            encoded_image,
        )
    except ProviderError as exc:
        _provider_error(exc)
        raise AssertionError("unreachable") from exc

    expires_at = datetime.now(timezone.utc) + timedelta(hours=settings.session_ttl_hours)
    async with pool.acquire() as connection:
        row = await connection.fetchrow(
            """
            INSERT INTO sessions (
                person_image_id, consent, expires_at, person_image_hash,
                person_image_uploaded_at, person_image_expires_at, upload_ms
            )
            VALUES ($1, TRUE, $2, $3, $4, $5, $6)
            RETURNING id, expires_at
            """,
            image_id,
            expires_at,
            image_hash,
            uploaded_at,
            provider_expires_at,
            upload_ms,
        )
    logger.info(
        "session_created",
        extra={
            "session_id": str(row["id"]),
            "upload_ms": upload_ms,
            "mocked": settings.use_mock_clothsy,
        },
    )
    return SessionCreateResponse(session_id=row["id"], expires_at=row["expires_at"])


def _validate_garment_image_bytes(
    image_bytes: bytes,
    *,
    filename: str | None = None,
    content_type: str | None = None,
) -> tuple[str, str]:
    """Validate actual JPEG/PNG structure, MIME type, extension, and pixel dimensions."""
    if not image_bytes:
        _error("INVALID_IMAGE", "The supplied garment image is empty.", 422)
    if len(image_bytes) > settings.image_max_bytes:
        _error("IMAGE_TOO_LARGE", "Garment images must not exceed 4 MB.", 413)

    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            with Image.open(BytesIO(image_bytes)) as image:
                image_format = image.format
                width, height = image.size
                if image_format not in {"JPEG", "PNG"}:
                    _error(
                        "UNSUPPORTED_IMAGE_FORMAT",
                        "Only valid JPEG or PNG garment images are supported.",
                        415,
                    )
                if width <= 0 or height <= 0 or width * height > 40_000_000:
                    _error(
                        "IMAGE_DIMENSIONS_INVALID",
                        "Garment images must have valid dimensions and no more than 40 megapixels.",
                        422,
                    )
                image.verify()
    except HTTPException:
        raise
    except (
        Image.DecompressionBombError,
        Image.DecompressionBombWarning,
        UnidentifiedImageError,
        OSError,
        ValueError,
    ) as exc:
        _error(
            "INVALID_IMAGE",
            "The uploaded image is corrupted or cannot be safely decoded.",
            422,
        )
        raise AssertionError("unreachable") from exc

    detected_kind = "jpeg" if image_format == "JPEG" else "png"
    detected_mime = "image/jpeg" if detected_kind == "jpeg" else "image/png"
    normalized_mime = (content_type or "").split(";", 1)[0].strip().lower()
    allowed_mimes = {"image/jpeg", "image/jpg", "image/png"}
    if normalized_mime and normalized_mime not in allowed_mimes:
        _error(
            "IMAGE_MIME_MISMATCH",
            "The uploaded file MIME type does not match a JPEG or PNG image.",
            422,
        )
    if normalized_mime in {"image/jpeg", "image/jpg"} and detected_kind != "jpeg":
        _error(
            "IMAGE_MIME_MISMATCH",
            "The uploaded file claims to be JPEG but its content is not JPEG.",
            422,
        )
    if normalized_mime == "image/png" and detected_kind != "png":
        _error(
            "IMAGE_MIME_MISMATCH",
            "The uploaded file claims to be PNG but its content is not PNG.",
            422,
        )

    if filename:
        suffix = filename.strip().lower().rsplit(".", 1)[-1] if "." in filename else ""
        if suffix and suffix not in {"jpg", "jpeg", "png"}:
            _error(
                "IMAGE_EXTENSION_MISMATCH",
                "Only .jpg, .jpeg, or .png garment image files are supported.",
                422,
            )
        if suffix in {"jpg", "jpeg"} and detected_kind != "jpeg":
            _error(
                "IMAGE_EXTENSION_MISMATCH",
                "The file extension (.jpg/.jpeg) does not match the image content.",
                422,
            )
        if suffix == "png" and detected_kind != "png":
            _error(
                "IMAGE_EXTENSION_MISMATCH",
                "The file extension (.png) does not match the image content.",
                422,
            )

    return detected_kind, detected_mime


def _parse_sizes_field(raw_sizes: str) -> list[str]:
    """Parse a JSON array or comma-separated list of garment sizes."""
    cleaned = (raw_sizes or "").strip()
    if not cleaned:
        _error("SIZES_REQUIRED", "At least one available garment size is required.", 422)
    items: list[str]
    if cleaned.startswith("["):
        try:
            decoded = json.loads(cleaned)
        except ValueError:
            _error(
                "INVALID_SIZES",
                "Sizes must be a valid JSON list or comma-separated values.",
                422,
            )
            raise AssertionError("unreachable")
        if not isinstance(decoded, list):
            _error("INVALID_SIZES", "Sizes must be a list of strings.", 422)
        items = [str(item).strip() for item in decoded if str(item).strip()]
    else:
        items = [part.strip() for part in cleaned.split(",") if part.strip()]

    deduped: list[str] = []
    seen: set[str] = set()
    for item in items:
        if len(item) > 24:
            _error("INVALID_SIZES", "Each size label must be 24 characters or fewer.", 422)
        key = item.lower()
        if key not in seen:
            seen.add(key)
            deduped.append(item)
    if not deduped:
        _error("SIZES_REQUIRED", "At least one available garment size is required.", 422)
    if len(deduped) > 20:
        _error("INVALID_SIZES", "A garment cannot have more than 20 size options.", 422)
    return deduped


def _parse_size_chart_field(raw_chart: str | None) -> dict[str, object]:
    if not raw_chart or not raw_chart.strip():
        return {}
    try:
        decoded = json.loads(raw_chart)
    except ValueError:
        _error("INVALID_SIZE_CHART", "Size chart must be valid JSON.", 422)
        raise AssertionError("unreachable")
    if not isinstance(decoded, dict):
        _error("INVALID_SIZE_CHART", "Size chart must be a JSON object.", 422)
    return decoded


async def _upload_garment_image(
    request: Request,
    pool: Any,
    image_hash: str,
    image_base64: str,
) -> tuple[str, datetime, datetime, int]:
    uploaded_at = datetime.now(timezone.utc)
    expires_at = uploaded_at + timedelta(hours=settings.provider_image_ttl_hours)

    if settings.use_mock_clothsy:
        return f"mock-garment-{image_hash[:24]}", uploaded_at, expires_at, 0

    client = _provider(request)
    async with pool.acquire() as connection:
        cached = await connection.fetchrow(
            """
            SELECT provider_image_id, uploaded_at, expires_at
            FROM provider_image_cache
            WHERE image_kind = 'garment' AND image_hash = $1
              AND expires_at > NOW() + INTERVAL '5 minutes'
            """,
            image_hash,
        )
    if cached is not None:
        return (
            cached["provider_image_id"],
            cached["uploaded_at"],
            cached["expires_at"],
            0,
        )

    started = time.perf_counter()
    try:
        image_id, expires_at = await client.upload_image(
            image_base64,
            "garment",
            correlation_id=f"garment-upload-{image_hash[:12]}",
        )
    except ProviderError as exc:
        _provider_error(exc)
        raise AssertionError("unreachable") from exc
    upload_ms = int((time.perf_counter() - started) * 1000)
    uploaded_at = datetime.now(timezone.utc)
    async with pool.acquire() as connection:
        await connection.execute(
            """
            INSERT INTO provider_image_cache (
                image_kind, image_hash, provider_image_id, uploaded_at, expires_at
            )
            VALUES ('garment', $1, $2, $3, $4)
            ON CONFLICT (image_kind, image_hash) DO UPDATE
            SET provider_image_id = EXCLUDED.provider_image_id,
                uploaded_at = EXCLUDED.uploaded_at,
                expires_at = EXCLUDED.expires_at
            """,
            image_hash,
            image_id,
            uploaded_at,
            expires_at,
        )
    return image_id, uploaded_at, expires_at, upload_ms


@router.post(
    "/sessions/{session_id}/garments",
    response_model=SessionGarmentCreateResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_session_garment(
    session_id: UUID,
    request: Request,
    file: UploadFile = File(...),
    title: str = Form(...),
    sizes: str = Form(...),
    brand: str | None = Form(default=None),
    category: str | None = Form(default=None),
    style_tag: str | None = Form(default=None),
    size_chart: str | None = Form(default=None),
) -> SessionGarmentCreateResponse:
    cleaned_title = (title or "").strip()
    if not cleaned_title or len(cleaned_title) > 120:
        _error(
            "GARMENT_TITLE_INVALID",
            "Garment name is required and must be 1-120 characters.",
            422,
        )
    parsed_sizes = _parse_sizes_field(sizes)
    parsed_size_chart = _parse_size_chart_field(size_chart)
    cleaned_brand = (brand or "").strip() or None
    cleaned_category = (category or "").strip() or None
    cleaned_style_tag = (style_tag or "").strip() or None
    if cleaned_brand is not None and len(cleaned_brand) > 120:
        _error("GARMENT_BRAND_INVALID", "Brand must be 120 characters or fewer.", 422)
    if cleaned_category is not None and len(cleaned_category) > 80:
        _error("GARMENT_CATEGORY_INVALID", "Category must be 80 characters or fewer.", 422)
    if cleaned_style_tag is not None and len(cleaned_style_tag) > 120:
        _error("GARMENT_STYLE_INVALID", "Style description must be 120 characters or fewer.", 422)

    image_bytes = await file.read(settings.image_max_bytes + 1)
    _validate_garment_image_bytes(
        image_bytes,
        filename=file.filename,
        content_type=file.content_type,
    )
    image_hash = hashlib.sha256(image_bytes).hexdigest()
    encoded_image = base64.b64encode(image_bytes).decode("ascii")

    pool = get_pool()
    async with pool.acquire() as connection:
        session = await connection.fetchrow(
            """
            SELECT id, consent, expires_at
            FROM sessions
            WHERE id = $1
            """,
            session_id,
        )
    if session is None:
        _error("SESSION_NOT_FOUND", "Session was not found.", 404)
    if session["consent"] is not True:
        _error("CONSENT_REQUIRED", "Session does not have recorded consent.", 403)
    if session["expires_at"] <= datetime.now(timezone.utc):
        _error("SESSION_EXPIRED", "Session has expired.", 410)

    # Reuse existing record for the exact same session + image hash + title
    # if its provider reference is still safely unexpired.
    safe_expiry = datetime.now(timezone.utc) + timedelta(
        seconds=settings.provider_image_expiry_safety_seconds
    )
    async with pool.acquire() as connection:
        existing = await connection.fetchrow(
            """
            SELECT id, session_id, title, brand, category, style_tag,
                   sizes, size_chart, provider_image_expires_at, created_at
            FROM session_garments
            WHERE session_id = $1 AND image_hash = $2 AND title = $3
              AND provider_image_expires_at > $4
            """,
            session_id,
            image_hash,
            cleaned_title,
            safe_expiry,
        )
    if existing is not None:
        async with pool.acquire() as connection:
            updated = await connection.fetchrow(
                """
                UPDATE session_garments
                SET brand = $3,
                    category = $4,
                    style_tag = $5,
                    sizes = $6,
                    size_chart = $7::jsonb
                WHERE id = $1 AND session_id = $2
                RETURNING id, session_id, title, brand, category, style_tag,
                          sizes, size_chart, provider_image_expires_at, created_at
                """,
                existing["id"],
                session_id,
                cleaned_brand,
                cleaned_category,
                cleaned_style_tag,
                parsed_sizes,
                json.dumps(parsed_size_chart),
            )
        if updated is None:
            _error(
                "GARMENT_PERSISTENCE_FAILED",
                "The uploaded garment could not be refreshed. Please upload it again.",
                503,
            )
        return SessionGarmentCreateResponse(
            session_garment_id=updated["id"],
            session_id=updated["session_id"],
            title=updated["title"],
            brand=updated["brand"],
            category=updated["category"],
            style_tag=updated["style_tag"],
            sizes=list(updated["sizes"] or []),
            size_chart=_json_object(updated["size_chart"]),
            created_at=updated["created_at"],
            expires_at=updated["provider_image_expires_at"],
        )

    image_id, uploaded_at, provider_expires_at, upload_ms = await _upload_garment_image(
        request,
        pool,
        image_hash,
        encoded_image,
    )
    try:
        async with pool.acquire() as connection:
            row = await connection.fetchrow(
                """
                INSERT INTO session_garments (
                    session_id, title, brand, category, style_tag,
                    sizes, size_chart, image_hash,
                    provider_image_id, provider_image_uploaded_at, provider_image_expires_at
                )
                VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, $10, $11)
                ON CONFLICT (session_id, image_hash, title) DO UPDATE
                SET brand = EXCLUDED.brand,
                    category = EXCLUDED.category,
                    style_tag = EXCLUDED.style_tag,
                    sizes = EXCLUDED.sizes,
                    size_chart = EXCLUDED.size_chart,
                    provider_image_id = EXCLUDED.provider_image_id,
                    provider_image_uploaded_at = EXCLUDED.provider_image_uploaded_at,
                    provider_image_expires_at = EXCLUDED.provider_image_expires_at
                RETURNING id, session_id, title, brand, category, style_tag,
                          sizes, size_chart, provider_image_expires_at, created_at
                """,
                session_id,
                cleaned_title,
                cleaned_brand,
                cleaned_category,
                cleaned_style_tag,
                parsed_sizes,
                json.dumps(parsed_size_chart),
                image_hash,
                image_id,
                uploaded_at,
                provider_expires_at,
            )
    except Exception as exc:
        logger.error(
            "session_garment_persistence_failed",
            extra={
                "session_id": str(session_id),
                "image_hash_prefix": image_hash[:12],
                "mocked": settings.use_mock_clothsy,
            },
        )
        _error(
            "GARMENT_PERSISTENCE_FAILED",
            "Could not save the uploaded garment metadata. Please retry.",
            503,
        )
        raise AssertionError("unreachable") from exc

    logger.info(
        "session_garment_created",
        extra={
            "session_id": str(session_id),
            "session_garment_id": str(row["id"]),
            "upload_ms": upload_ms,
            "mocked": settings.use_mock_clothsy,
        },
    )
    return SessionGarmentCreateResponse(
        session_garment_id=row["id"],
        session_id=row["session_id"],
        title=row["title"],
        brand=row["brand"],
        category=row["category"],
        style_tag=row["style_tag"],
        sizes=list(row["sizes"] or []),
        size_chart=_json_object(row["size_chart"]),
        created_at=row["created_at"],
        expires_at=row["provider_image_expires_at"],
    )


@router.get(
    "/sessions/{session_id}/garments",
    response_model=list[SessionGarmentCreateResponse],
)
async def list_session_garments(session_id: UUID) -> list[SessionGarmentCreateResponse]:
    pool = get_pool()
    async with pool.acquire() as connection:
        session = await connection.fetchrow(
            "SELECT id, consent, expires_at FROM sessions WHERE id = $1",
            session_id,
        )
        if session is None:
            _error("SESSION_NOT_FOUND", "Session was not found.", 404)
        if session["consent"] is not True:
            _error("CONSENT_REQUIRED", "Session does not have recorded consent.", 403)
        if session["expires_at"] <= datetime.now(timezone.utc):
            _error("SESSION_EXPIRED", "Session has expired.", 410)
        rows = await connection.fetch(
            """
            SELECT id, session_id, title, brand, category, style_tag,
                   sizes, size_chart, provider_image_expires_at, created_at
            FROM session_garments
            WHERE session_id = $1
            ORDER BY created_at DESC
            """,
            session_id,
        )
    return [
        SessionGarmentCreateResponse(
            session_garment_id=row["id"],
            session_id=row["session_id"],
            title=row["title"],
            brand=row["brand"],
            category=row["category"],
            style_tag=row["style_tag"],
            sizes=list(row["sizes"] or []),
            size_chart=_json_object(row["size_chart"]),
            created_at=row["created_at"],
            expires_at=row["provider_image_expires_at"],
        )
        for row in rows
    ]


@router.get("/garments", response_model=list[GarmentResponse])
async def list_garments() -> list[GarmentResponse]:
    async with get_pool().acquire() as connection:
        rows = await connection.fetch(
            """
            SELECT garment_id, title, image_url, sizes, size_chart, style_tag
            FROM garments
            WHERE active = TRUE
            ORDER BY display_order, title, garment_id
            """
        )
    return [
        GarmentResponse(
            garment_id=row["garment_id"],
            title=row["title"],
            image_url=row["image_url"],
            sizes=row["sizes"] or [],
            size_chart=_json_object(row["size_chart"]),
            style_tag=row["style_tag"],
        )
        for row in rows
    ]


CONCIERGE_DISCLAIMER = (
    "Reference information only; not a fit recommendation or a guaranteed measurement."
)


@router.post("/concierge/ask", response_model=ConciergeAskResponse)
async def ask_fit_concierge(payload: ConciergeAskRequest) -> ConciergeAskResponse:
    """Answer fitting questions from catalogue facts without inventing fit results."""
    catalogue_garment = payload.garment_id is not None
    if catalogue_garment:
        async with get_pool().acquire() as connection:
            garment = await connection.fetchrow(
                """
                SELECT garment_id, title, sizes, size_chart, style_tag
                FROM garments
                WHERE garment_id = $1 AND active = TRUE
                """,
                payload.garment_id,
            )
        if garment is None:
            _error("GARMENT_NOT_FOUND", "The selected catalogue garment was not found.", 404)
        title = garment["title"]
        available_sizes = list(garment["sizes"] or [])
        size_chart = _json_object(garment["size_chart"])
        style_tag = garment["style_tag"]
        source_label = "catalogue"
    else:
        title = (payload.garment_title or "").strip()
        if not title:
            _error(
                "GARMENT_CONTEXT_REQUIRED",
                "Select a catalogue garment or provide a custom garment title.",
                422,
            )
        # Custom garment details come from the shopper's own form and are not
        # presented as verified product or manufacturer specifications.
        available_sizes = payload.available_sizes
        size_chart = {}
        style_tag = payload.style_tag
        source_label = "custom garment details supplied by the shopper"

    selected_size = payload.selected_size if payload.selected_size in available_sizes else None
    question = payload.question.casefold()
    action = ConciergeSuggestedAction(type="explain")

    if any(term in question for term in ("fit", "score", "why", "recommend")):
        answer = (
            f"A verified fit assessment is not available for {title}. DigitalFittingRoom "
            "currently reports insufficient data until verified body measurements and "
            "verified manufacturer garment measurements are available. The selected size "
            "is not a fit recommendation."
        )
    elif any(term in question for term in ("size", "sizing", "another")):
        if not available_sizes:
            answer = (
                f"No size options are recorded for {title}. Add sizes to the custom garment "
                "details or choose a catalogue item with listed sizes."
            )
        else:
            size_list = ", ".join(available_sizes)
            if selected_size is None:
                selection = "No available size is currently selected."
            else:
                selection = f"The current selection is size {selected_size}."
            chart_sizes = size_chart.get("sizes", {})
            if not isinstance(chart_sizes, dict):
                chart_sizes = {}
            reference = chart_sizes.get(selected_size, {}) if selected_size else {}
            details: list[str] = []
            if isinstance(reference, dict):
                unit = str(size_chart.get("unit") or "").strip()
                for name, value in reference.items():
                    if isinstance(value, (str, int, float)) and not isinstance(value, bool):
                        suffix = f" {unit}" if unit else ""
                        details.append(f"{str(name).replace('_', ' ')}: {value}{suffix}")
            if details:
                measurement_text = (
                    f" Reference chart for size {selected_size}: {', '.join(details)}."
                )
            elif catalogue_garment:
                measurement_text = " No reference measurements are recorded for this size."
            else:
                measurement_text = (
                    " No manufacturer size chart was supplied for this custom garment."
                )
            answer = (
                f"{title} lists these sizes: {size_list}. {selection}"
                f"{measurement_text} These values are reference information only; "
                "they do not establish how the garment will fit you."
            )
    elif any(term in question for term in ("fabric", "material", "composition", "cotton")):
        answer = (
            f"The available {source_label} for {title} does not verify its fabric composition. "
            "I can't identify the material from the digital garment preview alone."
        )
    elif any(term in question for term in ("style", "category", "type")):
        if style_tag:
            answer = (
                f"{title} is labelled with the style tag “{style_tag}” in the "
                f"{source_label} information."
            )
        else:
            answer = f"No verified style or category details are recorded for {title}."
    else:
        sizes_text = ", ".join(available_sizes) if available_sizes else "not listed"
        answer = (
            f"I can explain {title}, its available sizes ({sizes_text}), reference measurements, "
            "and why a fit assessment may be unavailable. I won't infer material or recommend "
            "a size without verified measurements."
        )

    return ConciergeAskResponse(
        answer=answer,
        suggested_action=action,
        disclaimer=CONCIERGE_DISCLAIMER,
    )


async def _reserve_tryon(
    connection: Any,
    payload: TryOnCreateRequest,
    garment: Any,
    fingerprint: str,
    upload_ms: int | None,
) -> tuple[UUID, bool, Any]:
    existing = await connection.fetchrow(
        """
        SELECT id, request_fingerprint, provider_tryon_id, provider_status,
               provider_submission_state, provider_submission_attempts,
               last_error_code, status
        FROM tryon_results
        WHERE idempotency_key = $1
        """,
        payload.idempotency_key,
    )
    if existing is not None:
        if existing["request_fingerprint"] != fingerprint:
            _error(
                "IDEMPOTENCY_CONFLICT",
                "Idempotency key was already used for a different request.",
                409,
            )
        return existing["id"], False, existing

    mock_provider_id = f"mock-tryon-{uuid4().hex}" if settings.use_mock_clothsy else None
    initial_status = "processing" if settings.use_mock_clothsy else "queued"
    initial_provider_status = "processing" if settings.use_mock_clothsy else "queued"
    initial_submission_state = "submitted" if settings.use_mock_clothsy else "pending"
    row = await connection.fetchrow(
        """
        INSERT INTO tryon_results (
            session_id, garment_id, session_garment_id, selected_size,
            garment_title, provider_tryon_id, idempotency_key, request_fingerprint,
            status, fit_payload, provider_status, provider_submission_state,
            provider_submission_attempts, provider_submitted_at, upload_ms
        )
        VALUES (
            $1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb,
            $11, $12, $13, $14, $15
        )
        ON CONFLICT (idempotency_key) DO NOTHING
        RETURNING id, request_fingerprint, provider_tryon_id, provider_status,
                  provider_submission_state, provider_submission_attempts,
                  last_error_code, status
        """,
        payload.session_id,
        payload.garment_id,
        payload.session_garment_id,
        payload.selected_size,
        garment["title"],
        mock_provider_id,
        payload.idempotency_key,
        fingerprint,
        initial_status,
        json.dumps(
            {
                "status": "insufficient_data",
                "overall_score": None,
                "confidence": "insufficient_data",
                "recommended_size": None,
                "reason": "No verified body measurements and garment size chart supplied.",
                "zones": [],
            }
        ),
        initial_provider_status,
        initial_submission_state,
        1 if settings.use_mock_clothsy else 0,
        datetime.now(timezone.utc) if settings.use_mock_clothsy else None,
        upload_ms,
    )
    if row is not None:
        return row["id"], True, row

    existing = await connection.fetchrow(
        """
        SELECT id, request_fingerprint, provider_tryon_id, provider_status,
               provider_submission_state, provider_submission_attempts,
               last_error_code, status
        FROM tryon_results
        WHERE idempotency_key = $1
        """,
        payload.idempotency_key,
    )
    if existing is None or existing["request_fingerprint"] != fingerprint:
        _error("IDEMPOTENCY_CONFLICT", "Idempotency key could not be reserved.", 409)
    return existing["id"], False, existing


async def _fetch_submission_row(pool: Any, tryon_id: UUID) -> dict[str, Any]:
    async with pool.acquire() as connection:
        row = await connection.fetchrow(
            """
            SELECT id, provider_tryon_id, provider_status,
                   provider_submission_state, provider_submission_attempts,
                   last_error_code, status
            FROM tryon_results
            WHERE id = $1
            """,
            tryon_id,
        )
    if row is None:
        return {
            "id": tryon_id,
            "provider_tryon_id": None,
            "provider_status": "queued",
            "provider_submission_state": "unknown",
            "provider_submission_attempts": 0,
            "last_error_code": "PROVIDER_OUTCOME_UNKNOWN",
            "status": "queued",
        }
    return dict(row)


async def _submit_real_tryon(
    request: Request,
    pool: Any,
    tryon_id: UUID,
    payload: TryOnCreateRequest,
    session: Any,
    garment: Any,
    existing_state: str,
) -> dict[str, Any]:
    if existing_state not in {"pending", "unknown", "submitting"}:
        return await _fetch_submission_row(pool, tryon_id)

    max_attempts = max(1, settings.provider_max_submission_attempts)
    async with pool.acquire() as connection:
        claimed = await connection.fetchrow(
            """
            UPDATE tryon_results
            SET provider_submission_state = 'submitting',
                provider_submission_attempts = provider_submission_attempts + 1,
                updated_at = NOW(),
                last_error_code = NULL
            WHERE id = $1
              AND provider_tryon_id IS NULL
              AND provider_submission_attempts < $2
              AND (
                  provider_submission_state IN ('pending', 'unknown')
                  OR (
                      provider_submission_state = 'submitting'
                      AND updated_at <= NOW() - INTERVAL '2 minutes'
                  )
              )
            RETURNING id, provider_tryon_id, provider_status,
                      provider_submission_state, provider_submission_attempts,
                      last_error_code, status
            """,
            tryon_id,
            max_attempts,
        )
    if claimed is None:
        current = await _fetch_submission_row(pool, tryon_id)
        if (
            not current.get("provider_tryon_id")
            and current.get("provider_submission_state") in {"pending", "unknown"}
            and (current.get("provider_submission_attempts") or 0) >= max_attempts
        ):
            logger.warning(
                "provider_tryon_submission_attempts_exhausted",
                extra={
                    "tryon_id": str(tryon_id),
                    "provider_submission_attempts": current.get("provider_submission_attempts"),
                },
            )
            async with pool.acquire() as connection:
                await connection.execute(
                    """
                    UPDATE tryon_results
                    SET provider_submission_state = 'unknown',
                        provider_status = 'queued',
                        status = 'queued',
                        last_error_code = 'PROVIDER_SUBMISSION_ATTEMPTS_EXHAUSTED',
                        updated_at = NOW()
                    WHERE id = $1 AND provider_tryon_id IS NULL
                    """,
                    tryon_id,
                )
            current.update(
                {
                    "provider_submission_state": "unknown",
                    "provider_status": "queued",
                    "status": "queued",
                    "last_error_code": "PROVIDER_SUBMISSION_ATTEMPTS_EXHAUSTED",
                }
            )
        return current

    attempts = _row_value(claimed, "provider_submission_attempts", 1)
    client = _provider(request)
    catalogue_title = (garment["title"] or "").strip()
    started = time.perf_counter()
    try:
        provider_id = await client.create_tryon(
            session["person_image_id"],
            garment["provider_image_id"],
            catalogue_title,
            consent=True,
            idempotency_key=payload.idempotency_key,
            correlation_id=str(tryon_id),
        )
    except ProviderRateLimited as exc:
        async with pool.acquire() as connection:
            await connection.execute(
                """
                UPDATE tryon_results
                SET provider_submission_state = 'pending',
                    provider_status = 'queued', status = 'queued',
                    last_error_code = 'PROVIDER_RATE_LIMITED', updated_at = NOW()
                WHERE id = $1 AND provider_tryon_id IS NULL
                """,
                tryon_id,
            )
        _provider_error(exc, tryon_id=tryon_id)
        raise AssertionError("unreachable") from exc
    except (ProviderTimeout, ProviderUnavailable, ProviderMalformedResponse) as exc:
        # Submission outcome is uncertain. Keep the app job/key durable and recover
        # by checking status or replaying the same request with the same key.
        error_code = (
            "PROVIDER_BAD_RESPONSE"
            if isinstance(exc, ProviderMalformedResponse)
            else "PROVIDER_OUTCOME_UNKNOWN"
        )
        diag = getattr(exc, "diagnostics", None)
        extra = diag.to_log_extra() if diag is not None else {}
        extra["tryon_id"] = str(tryon_id)
        try:
            async with pool.acquire() as connection:
                await connection.execute(
                    """
                    UPDATE tryon_results
                    SET provider_submission_state = 'unknown',
                        provider_status = 'queued', status = 'queued',
                        last_error_code = $2, updated_at = NOW()
                    WHERE id = $1 AND provider_tryon_id IS NULL
                    """,
                    tryon_id,
                    error_code,
                )
        except Exception as db_exc:
            logger.error("provider_tryon_unknown_state_persistence_failed", extra=extra)
            _error(
                "PROVIDER_PERSISTENCE_FAILED",
                (
                    "The fitting outcome could not be confirmed and saving its status failed. "
                    "Do not submit a new fitting."
                ),
                503,
            )
            raise AssertionError("unreachable") from db_exc
        logger.warning("provider_tryon_submission_outcome_unknown", extra=extra)
        return {
            "id": tryon_id,
            "provider_tryon_id": None,
            "provider_status": "queued",
            "provider_submission_state": "unknown",
            "provider_submission_attempts": attempts,
            "last_error_code": error_code,
            "status": "queued",
        }
    except ProviderError as exc:
        async with pool.acquire() as connection:
            await connection.execute(
                """
                UPDATE tryon_results
                SET provider_submission_state = 'failed',
                    provider_status = 'failed', status = 'failed',
                    last_error_code = 'PROVIDER_REJECTED',
                    completed_at = NOW(), updated_at = NOW()
                WHERE id = $1 AND provider_tryon_id IS NULL
                """,
                tryon_id,
            )
        _provider_error(exc, tryon_id=tryon_id)
        raise AssertionError("unreachable") from exc

    tryon_ms = int((time.perf_counter() - started) * 1000)
    try:
        async with pool.acquire() as connection:
            await connection.execute(
                """
                UPDATE tryon_results
                SET provider_tryon_id = $2,
                    provider_status = 'processing',
                    provider_submission_state = 'submitted',
                    provider_submitted_at = NOW(),
                    status = 'processing',
                    tryon_ms = $3,
                    last_error_code = NULL,
                    updated_at = NOW()
                WHERE id = $1
                """,
                tryon_id,
                provider_id,
                tryon_ms,
            )
    except Exception as exc:
        logger.error(
            "provider_tryon_persistence_failed",
            extra={
                "tryon_id": str(tryon_id),
                "correlation_id": str(tryon_id),
                "provider_job_confirmed": True,
            },
        )
        try:
            async with pool.acquire() as connection:
                await connection.execute(
                    """
                    UPDATE tryon_results
                    SET provider_submission_state = 'unknown',
                        provider_status = 'queued',
                        status = 'queued',
                        last_error_code = 'PROVIDER_PERSISTENCE_FAILED',
                        updated_at = NOW()
                    WHERE id = $1 AND provider_tryon_id IS NULL
                    """,
                    tryon_id,
                )
        except Exception:
            pass
        _error(
            "PROVIDER_PERSISTENCE_FAILED",
            (
                "Clothsy accepted this fitting, but saving its status failed. "
                "Do not submit a new fitting."
            ),
            503,
        )
        raise AssertionError("unreachable") from exc
    return {
        "id": tryon_id,
        "provider_tryon_id": provider_id,
        "provider_status": "processing",
        "provider_submission_state": "submitted",
        "provider_submission_attempts": attempts,
        "last_error_code": None,
        "status": "processing",
    }


@router.post(
    "/tryons",
    response_model=TryOnCreateResponse,
    status_code=status.HTTP_202_ACCEPTED,
)
async def create_tryon(
    payload: TryOnCreateRequest,
    request: Request,
    idempotency_header: str | None = Header(default=None, alias="Idempotency-Key"),
) -> TryOnCreateResponse:
    if payload.consent is not True:
        _error("CONSENT_REQUIRED", "Explicit consent is required before creating a try-on.", 400)
    if idempotency_header and idempotency_header != payload.idempotency_key:
        _error("IDEMPOTENCY_KEY_MISMATCH", "Header and body idempotency keys must match.", 400)

    fingerprint = hashlib.sha256(
        json.dumps(
            {
                "session_id": str(payload.session_id),
                "garment_id": payload.garment_id,
                "session_garment_id": (
                    str(payload.session_garment_id) if payload.session_garment_id else None
                ),
                "selected_size": payload.selected_size,
                "garment_title": payload.garment_title,
                "consent": True,
            },
            sort_keys=True,
            separators=(",", ":"),
        ).encode("utf-8")
    ).hexdigest()

    pool = get_pool()
    async with pool.acquire() as connection:
        existing_row = await connection.fetchrow(
            """
            SELECT id, request_fingerprint, provider_tryon_id, provider_status,
                   provider_submission_state, provider_submission_attempts,
                   last_error_code, status
            FROM tryon_results
            WHERE idempotency_key = $1
            """,
            payload.idempotency_key,
        )
        if existing_row is not None:
            if existing_row["request_fingerprint"] != fingerprint:
                _error(
                    "IDEMPOTENCY_CONFLICT",
                    "Idempotency key was already used for a different request.",
                    409,
                )
            if settings.use_mock_clothsy or existing_row["provider_tryon_id"]:
                return _create_response(existing_row["id"], existing_row)
            if _row_value(existing_row, "provider_submission_state") == "failed":
                return _create_response(existing_row["id"], existing_row)

        session = await connection.fetchrow(
            """
            SELECT id, person_image_id, consent, expires_at,
                   person_image_expires_at, upload_ms
            FROM sessions
            WHERE id = $1
            """,
            payload.session_id,
        )
        if session is None:
            _error("SESSION_NOT_FOUND", "Session was not found.", 404)
        if session["consent"] is not True:
            _error("CONSENT_REQUIRED", "Session does not have recorded consent.", 403)
        if existing_row is None and session["expires_at"] <= datetime.now(timezone.utc):
            _error("SESSION_EXPIRED", "Session has expired.", 410)

        if payload.session_garment_id is not None:
            garment = await connection.fetchrow(
                """
                SELECT id, session_id, title, sizes, provider_image_id,
                       provider_image_uploaded_at, provider_image_expires_at
                FROM session_garments
                WHERE id = $1
                """,
                payload.session_garment_id,
            )
            if garment is None:
                _error(
                    "GARMENT_NOT_FOUND",
                    "Uploaded garment was not found for this session.",
                    404,
                )
            if garment["session_id"] != payload.session_id:
                _error(
                    "GARMENT_SESSION_MISMATCH",
                    "Uploaded garment does not belong to this fitting session.",
                    403,
                )
        else:
            garment = await connection.fetchrow(
                """
                SELECT garment_id, title, sizes, provider_image_id,
                       provider_image_uploaded_at, provider_image_expires_at
                FROM garments
                WHERE garment_id = $1 AND active = TRUE
                """,
                payload.garment_id,
            )
            if garment is None:
                _error("GARMENT_NOT_FOUND", "Garment is not present in the active catalogue.", 404)

        if payload.session_garment_id is not None and not payload.selected_size:
            _error(
                "INVALID_GARMENT_SIZE",
                "Select an available size for the uploaded garment.",
                422,
            )
        if payload.selected_size is not None and payload.selected_size not in (
            garment["sizes"] or []
        ):
            _error(
                "INVALID_GARMENT_SIZE",
                "The selected size is not available for this garment.",
                422,
            )

        # The payload title is only part of the idempotency fingerprint.
        # The stored garment title is the only title sent to Clothsy.

        if not settings.use_mock_clothsy:
            _provider(request)
            stored_title = (garment["title"] or "").strip()
            if not stored_title or len(stored_title) > 120:
                _error(
                    "GARMENT_TITLE_INVALID",
                    "Stored garment title must be 1-120 characters before submitting to Clothsy.",
                    503,
                )
            # A same-key replay with no confirmed provider job still needs live
            # person/garment image references. Never submit using expired IDs.
            if not existing_row or not _row_value(existing_row, "provider_tryon_id"):
                safe_expiry = datetime.now(timezone.utc) + timedelta(
                    seconds=settings.provider_image_expiry_safety_seconds
                )
                if (
                    not garment["provider_image_id"]
                    or garment["provider_image_uploaded_at"] is None
                    or garment["provider_image_expires_at"] is None
                    or garment["provider_image_expires_at"] <= safe_expiry
                ):
                    _error(
                        "GARMENT_IMAGE_NOT_READY",
                        (
                            "This garment has no verified, unexpired Clothsy image ID. "
                            "Upload it through Clothsy POST /images and update the "
                            "catalogue metadata."
                        ),
                        503,
                    )
                if (
                    not session["person_image_expires_at"]
                    or session["person_image_expires_at"] <= safe_expiry
                ):
                    _error(
                        "PERSON_IMAGE_EXPIRED",
                        "The uploaded person image reference has expired. Create a new session.",
                        410,
                    )

    if existing_row is not None:
        tryon_id, existing = existing_row["id"], existing_row
    else:
        async with pool.acquire() as connection:
            tryon_id, _created, existing = await _reserve_tryon(
                connection,
                payload,
                garment,
                fingerprint,
                session["upload_ms"],
            )

    if settings.use_mock_clothsy or existing["provider_tryon_id"]:
        return _create_response(tryon_id, existing)

    updated_row = await _submit_real_tryon(
        request,
        pool,
        tryon_id,
        payload,
        session,
        garment,
        existing["provider_submission_state"],
    )
    return _create_response(tryon_id, updated_row)


@router.post("/demo/tryon", response_model=DemoTryOnResponse, status_code=status.HTTP_202_ACCEPTED)
async def create_demo_tryon(request: Request) -> DemoTryOnResponse:
    """Create a consented mock session and a try-on for the primary demo garment."""
    if not settings.use_mock_clothsy:
        raise HTTPException(status_code=503, detail="Demo endpoint is available only in mock mode")

    session = await create_session(
        SessionCreateRequest(person_image_base64="ZGVtby1wZXJzb24=", consent=True),
        request,
    )
    async with get_pool().acquire() as connection:
        garment = await connection.fetchrow(
            "SELECT title FROM garments WHERE garment_id = $1 AND active = TRUE",
            "garment-001",
        )
    if garment is None:
        raise HTTPException(status_code=503, detail="Demo garment is not available")

    tryon = await create_tryon(
        TryOnCreateRequest(
            session_id=session.session_id,
            garment_id="garment-001",
            garment_title=garment["title"],
            consent=True,
            idempotency_key=f"demo-{uuid4().hex}",
        ),
        request,
        idempotency_header=None,
    )
    return DemoTryOnResponse(session_id=session.session_id, tryon_id=tryon.tryon_id)


@router.get("/tryons/{tryon_id}", response_model=TryOnStatusResponse)
async def get_tryon(tryon_id: UUID, request: Request) -> TryOnStatusResponse:
    pool = get_pool()
    async with pool.acquire() as connection:
        row = await connection.fetchrow(
            """
            SELECT id, status, provider_status, provider_tryon_id,
                   provider_submission_state, last_error_code, result_url,
                   fit_payload, created_at, completed_at, upload_ms, tryon_ms,
                   poll_total_ms, end_to_end_ms, selected_size
            FROM tryon_results
            WHERE id = $1
            """,
            tryon_id,
        )
    if row is None:
        _error("TRYON_NOT_FOUND", "Try-on job was not found.", 404)

    provider_status = _response_status(row)
    result_url = row["result_url"]
    poll_ms = 0

    if settings.use_mock_clothsy:
        if row["status"] == "processing":
            completed = await _complete_mock_job(pool, tryon_id)
            if completed is not None:
                row = {**dict(row), **dict(completed)}
                provider_status = "completed"
                result_url = row["result_url"]
    elif (
        provider_status in {"queued", "processing"}
        and _row_value(row, "provider_submission_state") != "unknown"
        and row["provider_tryon_id"]
        and not str(row["provider_tryon_id"]).startswith("mock-")
    ):
        client = _provider(request)
        started = time.perf_counter()
        try:
            provider_result = await client.get_tryon(
                row["provider_tryon_id"],
                correlation_id=str(tryon_id),
            )
        except ProviderError as exc:
            _provider_error(exc, tryon_id=tryon_id)
            raise AssertionError("unreachable") from exc
        poll_ms = int((time.perf_counter() - started) * 1000)
        provider_status = provider_result["status"]
        result_url = provider_result["result_url"]
        db_status = PROVIDER_TO_DB_STATUS[provider_status]
        async with pool.acquire() as connection:
            updated = await connection.fetchrow(
                """
                UPDATE tryon_results
                SET provider_status = $2::text, status = $3, result_url = $4,
                    poll_total_ms = COALESCE(poll_total_ms, 0) + $5,
                    completed_at = CASE WHEN $2::text IN ('completed', 'failed', 'timed_out')
                        THEN NOW() ELSE completed_at END,
                    end_to_end_ms = CASE WHEN $2::text IN ('completed', 'failed', 'timed_out')
                        THEN GREATEST(0, (EXTRACT(EPOCH FROM (NOW() - created_at)) * 1000)::INTEGER)
                        ELSE end_to_end_ms END,
                    updated_at = NOW()
                WHERE id = $1
                RETURNING fit_payload, created_at, completed_at, upload_ms,
                          tryon_ms, poll_total_ms, end_to_end_ms
                """,
                tryon_id,
                provider_status,
                db_status,
                result_url,
                poll_ms,
            )
        row = {**dict(row), **dict(updated)}

    return TryOnStatusResponse(
        tryon_id=row["id"],
        status=provider_status,
        result_url=result_url,
        fit=_fit_payload(row["fit_payload"]),
        created_at=row["created_at"],
        completed_at=row["completed_at"],
        upload_ms=row["upload_ms"],
        tryon_ms=row["tryon_ms"],
        poll_total_ms=row["poll_total_ms"],
        end_to_end_ms=row["end_to_end_ms"],
        provider_submission_state=_row_value(row, "provider_submission_state"),
        provider_job_confirmed=bool(_row_value(row, "provider_tryon_id")),
        last_error_code=_row_value(row, "last_error_code"),
        selected_size=_row_value(row, "selected_size"),
    )


async def _complete_mock_job(pool: Any, tryon_id: UUID) -> Any | None:
    async with pool.acquire() as connection:
        return await connection.fetchrow(
            """
            UPDATE tryon_results
            SET status = 'done',
                provider_status = 'completed',
                result_url = $2,
                completed_at = NOW(),
                end_to_end_ms = GREATEST(
                    0, (EXTRACT(EPOCH FROM (NOW() - created_at)) * 1000)::INTEGER
                ),
                updated_at = NOW()
            WHERE id = $1
              AND status = 'processing'
              AND created_at <= NOW() - ($3 * INTERVAL '1 second')
            RETURNING status, provider_status, result_url, fit_payload, created_at,
                      completed_at, upload_ms, tryon_ms, poll_total_ms, end_to_end_ms
            """,
            tryon_id,
            settings.mock_result_url,
            settings.mock_tryon_duration_seconds,
        )


# Deprecated compatibility routes for the currently deployed frontend. They are
# deliberately unavailable whenever real Clothsy mode is enabled.


@router.post(
    "/session",
    deprecated=True,
    status_code=status.HTTP_201_CREATED,
)
async def legacy_create_session(payload: LegacySessionCreateRequest) -> dict[str, UUID]:
    """Legacy route kept for the currently deployed frontend; migrate to B1 routes."""
    if not settings.use_mock_clothsy:
        _error("LEGACY_ROUTE_DISABLED", "Legacy route disabled in real mode.", 503)
    if payload.consent is False:
        _error("CONSENT_REQUIRED", "Explicit consent is required.", 403)
    consent = payload.consent is True
    if payload.consent is None:
        logger.warning("Legacy POST /session called without consent; recording consent=false")
    image_id = f"mock-image-{uuid4().hex}"
    async with get_pool().acquire() as connection:
        row = await connection.fetchrow(
            """
            INSERT INTO sessions (person_image_id, consent, expires_at)
            VALUES ($1, $2, NOW() + INTERVAL '24 hours')
            RETURNING id
            """,
            image_id,
            consent,
        )
    return {"session_id": row["id"]}


@router.post("/tryon", deprecated=True, status_code=status.HTTP_202_ACCEPTED)
async def legacy_create_tryon(payload: LegacyTryOnCreateRequest) -> dict[str, str]:
    """Legacy route kept for the currently deployed frontend; migrate to B1 routes."""
    if not settings.use_mock_clothsy:
        _error("LEGACY_ROUTE_DISABLED", "Legacy route disabled in real mode.", 503)
    if payload.consent is False:
        _error("CONSENT_REQUIRED", "Explicit consent is required.", 403)
    legacy_mock_consent = payload.consent is None and settings.use_mock_clothsy
    async with get_pool().acquire() as connection:
        session = await connection.fetchrow(
            """
            SELECT person_image_id FROM sessions
            WHERE id = $1 AND expires_at > NOW()
              AND (consent = TRUE OR ($2::boolean AND consent = FALSE))
            """,
            payload.session_id,
            legacy_mock_consent,
        )
        if session is None:
            _error("SESSION_NOT_FOUND", "Session not found or expired.", 404)
        garment = await connection.fetchrow(
            "SELECT title FROM garments WHERE garment_id = $1 AND active = TRUE",
            payload.garment_id,
        )
        if garment is None:
            _error("GARMENT_NOT_FOUND", "Garment not found.", 404)
        job_key = f"legacy-{uuid4().hex}"
        fingerprint = hashlib.sha256(
            f"{payload.session_id}:{payload.garment_id}:{job_key}".encode("utf-8")
        ).hexdigest()
        await connection.execute(
            """
            INSERT INTO tryon_results (
                session_id, garment_id, garment_title, provider_tryon_id,
                idempotency_key, request_fingerprint, status
            )
            VALUES ($1, $2, $3, $4, $5, $6, 'processing')
            """,
            payload.session_id,
            payload.garment_id,
            garment["title"],
            f"mock-tryon-{uuid4().hex}",
            job_key,
            fingerprint,
        )
    return {"status": "processing"}


@router.get("/tryon/{session_id}/status", deprecated=True)
async def legacy_get_tryon_status(session_id: UUID) -> dict[str, object]:
    """Legacy status response retained for the pre-B1 frontend."""
    async with get_pool().acquire() as connection:
        row = await connection.fetchrow(
            """
            UPDATE tryon_results
            SET status = 'done', provider_status = 'completed',
                result_url = $2, completed_at = NOW()
            WHERE id = (
                SELECT id FROM tryon_results
                WHERE session_id = $1
                ORDER BY created_at DESC, id DESC LIMIT 1
            )
              AND status = 'processing'
              AND created_at <= NOW() - INTERVAL '5 seconds'
            RETURNING status, result_url
            """,
            session_id,
            settings.mock_result_url,
        )
        if row is None:
            row = await connection.fetchrow(
                """
                SELECT status, result_url FROM tryon_results
                WHERE session_id = $1
                ORDER BY created_at DESC, id DESC LIMIT 1
                """,
                session_id,
            )
    if row is None:
        _error("TRYON_NOT_FOUND", "Try-on not found.", 404)
    return {"status": row["status"], "result_url": row["result_url"], "fit_score": None}
