from decimal import Decimal
from typing import Literal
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
    garment_size: Literal["S", "M", "L"] = "M"
    person_image_base64: str | None = Field(default=None, min_length=1, max_length=20_000_000)


class TryOnCreateResponse(BaseModel):
    status: str = "processing"


class TryOnStatusResponse(BaseModel):
    status: str
    result_url: str | None = None
    fit_score: Decimal | float | None = None


class HealthResponse(BaseModel):
    status: str = "ok"
