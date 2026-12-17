from contextlib import asynccontextmanager

import pytest
from fastapi.testclient import TestClient

from app import main

PREVIEW_ORIGIN = "https://digital-fitting-room-gsf97m769-siddharthaog.vercel.app"
PRODUCTION_ORIGIN = "https://digital-fitting-room.vercel.app"


@pytest.fixture
def client(monkeypatch):
    @asynccontextmanager
    async def no_lifespan(_app):
        yield

    monkeypatch.setattr(main.app.router, "lifespan_context", no_lifespan)
    with TestClient(main.app) as test_client:
        yield test_client


def preflight(client: TestClient, origin: str):
    return client.options(
        "/garments",
        headers={
            "Origin": origin,
            "Access-Control-Request-Method": "GET",
            "Access-Control-Request-Headers": "authorization,content-type",
        },
    )


def test_vercel_preview_origin_is_allowed_for_garments_preflight(client: TestClient) -> None:
    response = preflight(client, PREVIEW_ORIGIN)

    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == PREVIEW_ORIGIN


def test_production_origin_remains_allowed_by_exact_allowlist(client: TestClient) -> None:
    response = preflight(client, PRODUCTION_ORIGIN)

    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == PRODUCTION_ORIGIN


@pytest.mark.parametrize(
    "origin",
    [
        "https://evil.com",
        "http://localhost:5174",
        "https://digital-fitting-room-gsf97m769-siddharthaog.vercel.app.evil.com",
    ],
)
def test_unapproved_origins_are_rejected(client: TestClient, origin: str) -> None:
    response = preflight(client, origin)

    assert response.status_code == 400
    assert "access-control-allow-origin" not in response.headers
