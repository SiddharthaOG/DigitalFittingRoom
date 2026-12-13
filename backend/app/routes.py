from __future__ import annotations

import logging
from uuid import UUID, uuid4

from fastapi import APIRouter, HTTPException, status

from app.clothsy import ClothsyClient
from app.config import settings
from app.db import get_pool
from app.models import (
    HealthResponse,
    SessionCreateRequest,
    SessionCreateResponse,
    StylistSuggestRequest,
    StylistSuggestResponse,
    TryOnCreateRequest,
    TryOnCreateResponse,
    TryOnStatusResponse,
    WardrobeItem,
    WardrobeListResponse,
    WardrobeSaveRequest,
    WardrobeSaveResponse,
)

logger = logging.getLogger("dfr.routes")
router = APIRouter()


async def _mock_clothsy_create_image(_person_image_base64: str) -> str:
    return f"mock-image-{uuid4().hex}"


async def _mock_clothsy_create_tryon(_image_id: str, _garment_id: str) -> str:
    return f"mock-tryon-{uuid4().hex}"


@router.post(
    "/session",
    response_model=SessionCreateResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_session(payload: SessionCreateRequest) -> SessionCreateResponse:
    if settings.use_mock_clothsy:
        image_id = await _mock_clothsy_create_image(payload.person_image_base64)
    else:
        async with ClothsyClient(settings.clothsy_api_key, settings.clothsy_base_url) as client:
            image_id = await client.upload_image(payload.person_image_base64)

    pool = get_pool()
    async with pool.acquire() as connection:
        row = await connection.fetchrow(
            "INSERT INTO sessions (person_image_id) VALUES ($1) RETURNING id",
            image_id,
        )
    return SessionCreateResponse(session_id=row["id"])


@router.post(
    "/tryon",
    response_model=TryOnCreateResponse,
    status_code=status.HTTP_202_ACCEPTED,
)
async def create_tryon(payload: TryOnCreateRequest) -> TryOnCreateResponse:
    pool = get_pool()
    async with pool.acquire() as connection:
        session_exists = await connection.fetchval(
            "SELECT EXISTS(SELECT 1 FROM sessions WHERE id = $1)", payload.session_id
        )
        if not session_exists:
            raise HTTPException(status_code=404, detail="Session not found")
        session = await connection.fetchrow(
            "SELECT person_image_id FROM sessions WHERE id = $1", payload.session_id
        )

        if settings.use_mock_clothsy:
            provider_tryon_id = await _mock_clothsy_create_tryon(
                session["person_image_id"], payload.garment_id
            )
        else:
            async with ClothsyClient(settings.clothsy_api_key, settings.clothsy_base_url) as client:
                # garment_id must be a Clothsy image ID from the catalogue upload flow.
                provider_tryon_id = await client.create_tryon(
                    session["person_image_id"], payload.garment_id, payload.garment_id
                )

        await connection.execute(
            """
            INSERT INTO tryon_results (session_id, garment_id, clothsy_tryon_id, status)
            VALUES ($1, $2, $3, 'processing')
            """,
            payload.session_id,
            payload.garment_id,
            provider_tryon_id,
        )
    return TryOnCreateResponse()


@router.get(
    "/tryon/{session_id}/status",
    response_model=TryOnStatusResponse,
    response_model_exclude_none=True,
)
async def get_tryon_status(session_id: str) -> TryOnStatusResponse:
    try:
        parsed_session_id = UUID(session_id)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail="Invalid session UUID") from exc

    pool = get_pool()
    async with pool.acquire() as connection:
        row = await connection.fetchrow(
            """
            SELECT id, clothsy_tryon_id, status, result_url, fit_score
            FROM tryon_results
            WHERE session_id = $1
            ORDER BY created_at DESC, id DESC
            LIMIT 1
            """,
            parsed_session_id,
        )
        if row is None:
            raise HTTPException(status_code=404, detail="Try-on not found")

        if settings.use_mock_clothsy:
            if row["status"] == "processing":
                row = (
                    await connection.fetchrow(
                        """
                        UPDATE tryon_results
                        SET status = 'done', result_url = 'https://mock.com/img.jpg', fit_score = 87.5
                        WHERE id = $1 AND created_at <= NOW() - INTERVAL '5 seconds'
                        RETURNING status, result_url, fit_score
                        """,
                        row["id"],
                    )
                    or row
                )
        else:
            async with ClothsyClient(settings.clothsy_api_key, settings.clothsy_base_url) as client:
                provider_status = await client.get_tryon_status(row["clothsy_tryon_id"])
            if provider_status["status"] == "done":
                row = await connection.fetchrow(
                    """
                    UPDATE tryon_results
                    SET status = 'done', result_url = $2
                    WHERE id = $1
                    RETURNING status, result_url, fit_score
                    """,
                    row["id"],
                    provider_status.get("result_url"),
                )
            else:
                row = {
                    "status": provider_status.get("status") or "processing",
                    "result_url": None,
                    "fit_score": None,
                }

    return TryOnStatusResponse(
        status=row["status"], result_url=row["result_url"], fit_score=row["fit_score"]
    )


@router.post(
    "/stylist/suggest",
    response_model=StylistSuggestResponse,
)
async def stylist_suggest(payload: StylistSuggestRequest) -> StylistSuggestResponse:
    """Return deterministic demo guidance; this is not an AI stylist or fit diagnosis."""
    if payload.fit_score < 50:
        suggestion = (
            f"The current estimate for {payload.garment_title} is relatively low. "
            "Consider trying a different size or cut, and compare the garment against "
            "your own measurements before purchasing."
        )
    elif payload.fit_score < 75:
        suggestion = (
            f"{payload.garment_title} may be worth comparing in an alternate size. "
            "Check the shoulder, chest and length measurements against the brand's size chart."
        )
    else:
        suggestion = (
            f"{payload.garment_title} has a relatively high demo score. "
            "Review the garment measurements and product details before making a decision."
        )
    return StylistSuggestResponse(suggestion=suggestion)


@router.post(
    "/wardrobe/save",
    response_model=WardrobeSaveResponse,
    status_code=status.HTTP_201_CREATED,
)
async def save_wardrobe_item(payload: WardrobeSaveRequest) -> WardrobeSaveResponse:
    pool = get_pool()
    async with pool.acquire() as connection:
        row = await connection.fetchrow(
            """
            INSERT INTO wardrobe (user_id, result_url, fit_score)
            VALUES ($1, $2, $3)
            RETURNING id, user_id, result_url, fit_score, created_at
            """,
            payload.user_id,
            str(payload.result_url),
            payload.fit_score,
        )
    return WardrobeSaveResponse(**dict(row))


@router.get(
    "/wardrobe/{user_id}",
    response_model=WardrobeListResponse,
)
async def get_wardrobe(user_id: UUID) -> WardrobeListResponse:
    pool = get_pool()
    async with pool.acquire() as connection:
        rows = await connection.fetch(
            """
            SELECT id, user_id, result_url, fit_score, created_at
            FROM wardrobe
            WHERE user_id = $1
            ORDER BY created_at DESC, id DESC
            """,
            user_id,
        )
    return WardrobeListResponse(
        items=[WardrobeItem(**dict(row)) for row in rows]
    )


@router.get("/health", response_model=HealthResponse)
async def health() -> HealthResponse:
    return HealthResponse()
