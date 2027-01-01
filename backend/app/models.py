from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator


class SessionCreateRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    person_image_base64: str = Field(min_length=1, max_length=20_000_000)
    consent: Literal[True]


class SessionCreateResponse(BaseModel):
    session_id: UUID
    expires_at: datetime


class SessionGarmentCreateResponse(BaseModel):
    """Public response for a session-scoped custom garment (never exposes provider_image_id)."""

    session_garment_id: UUID
    session_id: UUID
    title: str
    brand: str | None = None
    category: str | None = None
    style_tag: str | None = None
    sizes: list[str]
    size_chart: dict[str, object] = Field(default_factory=dict)
    created_at: datetime
    expires_at: datetime


class TryOnCreateRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    session_id: UUID
    garment_id: str | None = Field(default=None, min_length=1, max_length=255)
    session_garment_id: UUID | None = None
    selected_size: str | None = Field(default=None, min_length=1, max_length=24)
    garment_title: str | None = Field(default=None, min_length=1, max_length=120)
    consent: Literal[True]
    idempotency_key: str = Field(min_length=8, max_length=128, pattern=r"^[A-Za-z0-9_-]{8,128}$")

    @model_validator(mode="after")
    def _validate_single_garment_source(self) -> "TryOnCreateRequest":
        has_catalogue = self.garment_id is not None
        has_custom = self.session_garment_id is not None
        if has_catalogue == has_custom:
            raise ValueError("Provide exactly one of garment_id or session_garment_id.")
        return self


class FitAssessment(BaseModel):
    status: Literal["estimated", "insufficient_data"]
    overall_score: float | None = None
    confidence: str
    recommended_size: str | None = None
    reason: str
    zones: list[dict[str, object]] = Field(default_factory=list)


class ConciergeAskRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    question: str = Field(min_length=1, max_length=500)
    garment_id: str | None = Field(default=None, min_length=1, max_length=255)
    garment_title: str | None = Field(default=None, min_length=1, max_length=120)
    style_tag: str | None = Field(default=None, max_length=120)
    available_sizes: list[str] = Field(default_factory=list, max_length=12)
    selected_size: str | None = Field(default=None, min_length=1, max_length=24)


class ConciergeSuggestedAction(BaseModel):
    type: Literal["try_size", "try_garment", "explain"]
    value: str | None = None


class ConciergeAskResponse(BaseModel):
    answer: str
    suggested_action: ConciergeSuggestedAction | None = None
    disclaimer: str


ProviderSubmissionState = Literal["pending", "submitting", "submitted", "unknown", "failed"]
ProviderStatus = Literal[
    "queued",
    "processing",
    "completed",
    "failed",
    "timed_out",
    "submission_unknown",
]


class DemoTryOnResponse(BaseModel):
    session_id: UUID
    tryon_id: UUID


class TryOnCreateResponse(BaseModel):
    tryon_id: UUID
    provider_status: ProviderStatus
    status_url: str
    provider_submission_state: ProviderSubmissionState | None = None
    provider_job_confirmed: bool | None = None
    last_error_code: str | None = None


class TryOnStatusResponse(BaseModel):
    tryon_id: UUID
    status: ProviderStatus
    result_url: str | None = None
    fit: FitAssessment
    created_at: datetime
    completed_at: datetime | None = None
    upload_ms: int | None = None
    tryon_ms: int | None = None
    poll_total_ms: int | None = None
    end_to_end_ms: int | None = None
    provider_submission_state: ProviderSubmissionState | None = None
    provider_job_confirmed: bool | None = None
    last_error_code: str | None = None
    selected_size: str | None = None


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
