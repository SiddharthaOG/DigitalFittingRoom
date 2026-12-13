from decimal import Decimal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, HttpUrl


class SessionCreateRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    person_image_base64: str = Field(min_length=1, max_length=20_000_000)


class SessionCreateResponse(BaseModel):
    session_id: UUID


class TryOnCreateRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    session_id: UUID
    garment_id: str = Field(min_length=1, max_length=255)


class TryOnCreateResponse(BaseModel):
    status: str = "processing"


class TryOnStatusResponse(BaseModel):
    status: str
    result_url: str | None = None
    fit_score: Decimal | float | None = None


class StylistSuggestRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    fit_score: float = Field(ge=0, le=100)
    garment_title: str = Field(min_length=1, max_length=255)


class StylistSuggestResponse(BaseModel):
    suggestion: str


class WardrobeSaveRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    user_id: UUID
    result_url: HttpUrl
    fit_score: float = Field(ge=0, le=100)


class WardrobeItem(BaseModel):
    id: UUID
    user_id: UUID
    result_url: str
    fit_score: Decimal | float
    created_at: str


class WardrobeSaveResponse(BaseModel):
    id: UUID
    user_id: UUID
    result_url: str
    fit_score: Decimal | float
    created_at: str


class WardrobeListResponse(BaseModel):
    items: list[WardrobeItem]


class HealthResponse(BaseModel):
    status: str = "ok"
