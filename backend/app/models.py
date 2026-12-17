from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class SessionCreateRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    person_image_base64: str = Field(min_length=1, max_length=20_000_000)
    consent: Literal[True]


class SessionCreateResponse(BaseModel):
    session_id: UUID
    expires_at: datetime


class TryOnCreateRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    session_id: UUID
    garment_id: str = Field(min_length=1, max_length=255)
    garment_title: str = Field(min_length=1, max_length=255)
    consent: Literal[True]
    idempotency_key: str = Field(min_length=8, max_length=255)


class FitAssessment(BaseModel):
    status: Literal["estimated", "insufficient_data"]
    overall_score: float | None = None
    confidence: str
    recommended_size: str | None = None
    reason: str
    zones: list[dict[str, object]] = Field(default_factory=list)


class DemoTryOnResponse(BaseModel):
    session_id: UUID
    tryon_id: UUID


class TryOnCreateResponse(BaseModel):
    tryon_id: UUID
    provider_status: Literal["processing"]
    status_url: str


class TryOnStatusResponse(BaseModel):
    tryon_id: UUID
    status: Literal["queued", "processing", "done", "failed", "expired"]
    result_url: str | None = None
    fit: FitAssessment
    created_at: datetime
    completed_at: datetime | None = None
    upload_ms: int | None = None
    tryon_ms: int | None = None
    poll_total_ms: int | None = None
    end_to_end_ms: int | None = None


class GarmentResponse(BaseModel):
    garment_id: str
    title: str
    image_url: str | None = None
    sizes: list[str] = Field(default_factory=list)
    size_chart: dict[str, object] = Field(default_factory=dict)
    style_tag: str | None = None


class HealthResponse(BaseModel):
    status: str = "ok"


class LegacySessionCreateRequest(BaseModel):
    """Compatibility request for the frontend deployed before B1."""
    model_config = ConfigDict(str_strip_whitespace=True)

    person_image_base64: str = Field(min_length=1, max_length=20_000_000)
    consent: bool | None = None


class LegacyTryOnCreateRequest(BaseModel):
    """Compatibility request for the frontend deployed before B1."""
    model_config = ConfigDict(str_strip_whitespace=True)

    session_id: UUID
    garment_id: str = Field(min_length=1, max_length=255)
    consent: bool | None = None
