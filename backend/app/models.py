from __future__ import annotations

from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, HttpUrl


class SessionCreateRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")
    person_image_base64: str = Field(min_length=1)
    consent: Literal[True]


class SessionCreateResponse(BaseModel):
    session_id: UUID
    expires_at: datetime


class TryOnCreateRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")
    session_id: UUID
    garment_id: str = Field(min_length=1, max_length=255)
    garment_title: str = Field(min_length=1, max_length=255)
    consent: Literal[True]
    idempotency_key: str = Field(min_length=8, max_length=255)
    selected_size: str | None = Field(default=None, max_length=32)


class TryOnCreateResponse(BaseModel):
    tryon_id: UUID
    provider_status: Literal["processing"]
    status_url: str


TryOnStatus = Literal["queued", "processing", "completed", "failed", "timed_out"]


class FitZone(BaseModel):
    score: float | None = None
    delta_cm: float | None = None
    assessment: str


class FitPayload(BaseModel):
    status: Literal["scored", "insufficient_data"]
    overall_score: float | None = None
    confidence: float | None = None
    recommended_size: str | None = None
    reason: str
    zones: dict[str, FitZone] = Field(default_factory=dict)


class TimingPayload(BaseModel):
    upload_ms: int | None = None
    tryon_ms: int | None = None
    poll_total_ms: int | None = None
    end_to_end_ms: int | None = None
    mocked: bool = False


class TryOnStatusResponse(BaseModel):
    tryon_id: UUID
    status: TryOnStatus
    result_url: HttpUrl | None = None
    fit: FitPayload
    timing: TimingPayload


class GarmentResponse(BaseModel):
    id: str
    title: str
    image_url: HttpUrl
    size_chart: dict[str, Any]
    category: str | None = None
    available_sizes: list[str] = Field(default_factory=list)


class GarmentListResponse(BaseModel):
    items: list[GarmentResponse]


class DebugTryOnResponse(BaseModel):
    tryon_id: UUID
    status: TryOnStatus
    provider_status: str | None = None
    created_at: datetime
    updated_at: datetime
    timing: TimingPayload
