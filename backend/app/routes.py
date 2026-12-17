from __future__ import annotations

import hashlib
import json
import logging
from uuid import UUID, uuid4

from fastapi import APIRouter, Header, HTTPException, status

from app.config import settings
from app.db import get_pool
from app.models import (
    DemoTryOnResponse,
    FitAssessment,
    GarmentResponse,
    LegacySessionCreateRequest,
    LegacyTryOnCreateRequest,
    SessionCreateRequest,
    SessionCreateResponse,
    TryOnCreateRequest,
    TryOnCreateResponse,
    TryOnStatusResponse,
)

logger = logging.getLogger("dfr.routes")
router = APIRouter()


def _json_object(value: object) -> dict[str, object]:
    """Normalize asyncpg JSON/JSONB values to a Python object."""
    if isinstance(value, (str, bytes, bytearray)):
        value = json.loads(value)
    return value if isinstance(value, dict) else {}


def _fit_payload(value: object) -> FitAssessment:
    if not isinstance(value, dict):
        return FitAssessment(
            status="insufficient_data",
            confidence="insufficient_data",
            reason="Measured body and garment data are not available.",
        )
    return FitAssessment.model_validate(value)


@router.post(
    "/sessions",
    response_model=SessionCreateResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_session(payload: SessionCreateRequest) -> SessionCreateResponse:
    # Mock mode stores only a provider-like reference, never the uploaded image.
    image_id = f"mock-image-{uuid4().hex}"
    pool = get_pool()
    async with pool.acquire() as connection:
        row = await connection.fetchrow(
            """
            INSERT INTO sessions (person_image_id, consent, expires_at)
            VALUES ($1, TRUE, NOW() + INTERVAL '24 hours')
            RETURNING id, expires_at
            """,
            image_id,
        )
    return SessionCreateResponse(session_id=row["id"], expires_at=row["expires_at"])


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


@router.post(
    "/tryons",
    response_model=TryOnCreateResponse,
    status_code=status.HTTP_202_ACCEPTED,
)
async def create_tryon(
    payload: TryOnCreateRequest,
    idempotency_header: str | None = Header(default=None, alias="Idempotency-Key"),
) -> TryOnCreateResponse:
    if idempotency_header and idempotency_header != payload.idempotency_key:
        raise HTTPException(status_code=400, detail="Idempotency key mismatch")

    fingerprint = hashlib.sha256(
        json.dumps(
            {
                "session_id": str(payload.session_id),
                "garment_id": payload.garment_id,
                "garment_title": payload.garment_title,
                "consent": payload.consent,
            },
            sort_keys=True,
            separators=(",", ":"),
        ).encode("utf-8")
    ).hexdigest()

    pool = get_pool()
    async with pool.acquire() as connection:
        session = await connection.fetchrow(
            """
            SELECT person_image_id
            FROM sessions
            WHERE id = $1 AND consent = TRUE AND expires_at > NOW()
            """,
            payload.session_id,
        )
        if session is None:
            raise HTTPException(status_code=404, detail="Session not found or expired")

        garment = await connection.fetchrow(
            """
            SELECT provider_image_id
            FROM garments
            WHERE garment_id = $1 AND active = TRUE
            """,
            payload.garment_id,
        )
        if garment is None:
            raise HTTPException(status_code=404, detail="Garment not found")

        existing = await connection.fetchrow(
            """
            SELECT id, request_fingerprint
            FROM tryon_results
            WHERE idempotency_key = $1
            """,
            payload.idempotency_key,
        )
        if existing:
            if existing["request_fingerprint"] != fingerprint:
                raise HTTPException(
                    status_code=409,
                    detail="Idempotency key was already used for a different request",
                )
            return TryOnCreateResponse(
                tryon_id=existing["id"],
                provider_status="processing",
                status_url=f"/tryons/{existing['id']}",
            )

        # The provider ID is persisted atomically with the job before returning.
        # This mock adapter is deliberately explicit; real provider calls are a
        # separate B2 change and must not silently fall back here.
        provider_tryon_id = f"mock-tryon-{uuid4().hex}"
        row = await connection.fetchrow(
            """
            INSERT INTO tryon_results (
                session_id, garment_id, garment_title, provider_tryon_id,
                idempotency_key, request_fingerprint, status, fit_payload
            )
            VALUES ($1, $2, $3, $4, $5, $6, 'processing', $7::jsonb)
            ON CONFLICT (idempotency_key) DO NOTHING
            RETURNING id
            """,
            payload.session_id,
            payload.garment_id,
            payload.garment_title,
            provider_tryon_id,
            payload.idempotency_key,
            fingerprint,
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
        )
        if row is None:
            # Handles concurrent requests that raced on the unique idempotency key.
            existing = await connection.fetchrow(
                """
                SELECT id, request_fingerprint
                FROM tryon_results
                WHERE idempotency_key = $1
                """,
                payload.idempotency_key,
            )
            if existing["request_fingerprint"] != fingerprint:
                raise HTTPException(status_code=409, detail="Idempotency key conflict")
            tryon_id = existing["id"]
        else:
            tryon_id = row["id"]

    return TryOnCreateResponse(
        tryon_id=tryon_id,
        provider_status="processing",
        status_url=f"/tryons/{tryon_id}",
    )


@router.post("/demo/tryon", response_model=DemoTryOnResponse, status_code=status.HTTP_202_ACCEPTED)
async def create_demo_tryon() -> DemoTryOnResponse:
    """Create a consented mock session and a try-on for the primary demo garment."""
    if not settings.use_mock_clothsy:
        raise HTTPException(status_code=503, detail="Demo endpoint is available only in mock mode")

    session = await create_session(
        SessionCreateRequest(person_image_base64="ZGVtby1wZXJzb24=", consent=True)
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
        idempotency_header=None,
    )
    return DemoTryOnResponse(session_id=session.session_id, tryon_id=tryon.tryon_id)


@router.get("/tryons/{tryon_id}", response_model=TryOnStatusResponse)
async def get_tryon(tryon_id: UUID) -> TryOnStatusResponse:
    async with get_pool().acquire() as connection:
        row = await connection.fetchrow(
            """
            SELECT id, status, result_url, fit_payload, created_at, completed_at,
                   upload_ms, tryon_ms, poll_total_ms, end_to_end_ms
            FROM tryon_results
            WHERE id = $1
            """,
            tryon_id,
        )
        if row is None:
            raise HTTPException(status_code=404, detail="Try-on not found")

        # Deterministic mock completion, scoped to this job ID (never latest session job).
        if row["status"] == "processing":
            completed = await connection.fetchrow(
                """
                UPDATE tryon_results
                SET status = 'done',
                    result_url = $2,
                    completed_at = NOW(),
                    end_to_end_ms = GREATEST(
                        0, (EXTRACT(EPOCH FROM (NOW() - created_at)) * 1000)::INTEGER
                    )
                WHERE id = $1
                  AND status = 'processing'
                  AND created_at <= NOW() - INTERVAL '5 seconds'
                RETURNING status, result_url, fit_payload, created_at, completed_at,
                          upload_ms, tryon_ms, poll_total_ms, end_to_end_ms
                """,
                tryon_id,
                settings.mock_result_url,
            )
            if completed:
                row = {"id": row["id"], **dict(completed)}

    return TryOnStatusResponse(
        tryon_id=row["id"],
        status=row["status"],
        result_url=row["result_url"],
        fit=_fit_payload(row["fit_payload"]),
        created_at=row["created_at"],
        completed_at=row["completed_at"],
        upload_ms=row["upload_ms"],
        tryon_ms=row["tryon_ms"],
        poll_total_ms=row["poll_total_ms"],
        end_to_end_ms=row["end_to_end_ms"],
    )


# Deprecated compatibility routes for the currently deployed frontend.
# Migrate callers to /sessions, /tryons, and /tryons/{tryon_id}.


@router.post(
    "/session",
    deprecated=True,
    status_code=status.HTTP_201_CREATED,
)
async def legacy_create_session(payload: LegacySessionCreateRequest) -> dict[str, UUID]:
    """Legacy route kept for the currently deployed frontend; migrate to
    /sessions, /tryons, /tryons/{tryon_id}.
    """
    if not settings.use_mock_clothsy:
        raise HTTPException(status_code=503, detail="Legacy route disabled in real mode")
    if payload.consent is False:
        raise HTTPException(status_code=403, detail="Explicit consent is required")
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
    """Legacy route kept for the currently deployed frontend; migrate to
    /sessions, /tryons, /tryons/{tryon_id}.
    """
    if not settings.use_mock_clothsy:
        raise HTTPException(status_code=503, detail="Legacy route disabled in real mode")
    # Missing consent is tolerated only for the old mock-only browser flow. It is
    # never accepted in real mode, and explicit false is always rejected.
    if payload.consent is False:
        raise HTTPException(status_code=403, detail="Explicit consent is required")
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
            raise HTTPException(status_code=404, detail="Session not found or expired")
        garment = await connection.fetchrow(
            """
            SELECT title FROM garments
            WHERE garment_id = $1 AND active = TRUE
            """,
            payload.garment_id,
        )
        if garment is None:
            raise HTTPException(status_code=404, detail="Garment not found")
        job_idempotency_key = f"legacy-{uuid4().hex}"
        fingerprint = hashlib.sha256(
            f"{payload.session_id}:{payload.garment_id}:{job_idempotency_key}".encode("utf-8")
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
            job_idempotency_key,
            fingerprint,
        )
    return {"status": "processing"}


@router.get(
    "/tryon/{session_id}/status",
    deprecated=True,
    response_model_exclude_none=False,
)
async def legacy_get_tryon_status(session_id: UUID) -> dict[str, object]:
    """Legacy route kept for the currently deployed frontend; migrate to
    /sessions, /tryons, /tryons/{tryon_id}.
    """
    async with get_pool().acquire() as connection:
        row = await connection.fetchrow(
            """
            UPDATE tryon_results
            SET status = 'done', result_url = $2, completed_at = NOW()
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
        raise HTTPException(status_code=404, detail="Try-on not found")
    # The old response shape is preserved, but fabricated fit precision is not.
    return {"status": row["status"], "result_url": row["result_url"], "fit_score": None}
