from __future__ import annotations

import hashlib
import json
import logging
from uuid import UUID, uuid4

from fastapi import APIRouter, Header, HTTPException, status

from app.db import get_pool
from app.models import (
    FitAssessment,
    GarmentResponse,
    SessionCreateRequest,
    SessionCreateResponse,
    TryOnCreateRequest,
    TryOnCreateResponse,
    TryOnStatusResponse,
)

logger = logging.getLogger("dfr.routes")
router = APIRouter()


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
            SELECT garment_id, title, image_url, sizes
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
                    result_url = 'https://mock.com/img.jpg',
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
