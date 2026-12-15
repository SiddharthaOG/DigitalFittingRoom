from decimal import Decimal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class SessionCreateRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    person_image_base64: str = Field(min_length=1, max_length=20_000_000)


class SessionCreateResponse(BaseModel):
    session_id: UUID


class TryOnCreateRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    session_id: UUID
    garment_id: str = Field(min_length=1, max_length=255)
    garment_size: str | None = Field(default=None, pattern="^(S|M|L)$")
    fit_measurements: dict[str, float] | None = None


class TryOnCreateResponse(BaseModel):
    status: str = "processing"


class TryOnStatusResponse(BaseModel):
    status: str
    result_url: str | None = None
    fit_score: Decimal | float | None = None


class HealthResponse(BaseModel):
    status: str = "ok"
