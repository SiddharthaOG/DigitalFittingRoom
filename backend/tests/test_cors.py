from contextlib import asynccontextmanager

import pytest
from fastapi.routing import APIRoute
from fastapi.testclient import TestClient

from app import main

PREVIEW_ORIGINS = [
    "https://digital-fitting-room-gsf97m769-siddharthaog.vercel.app",
    "https://digital-fitting-room-git-fix-cors-vercel-pr-d70b9b-siddharthaog.vercel.app",
]
PRODUCTION_ORIGIN = "https://digital-fitting-room.vercel.app"


@pytest.fixture
def client(monkeypatch):
    @asynccontextmanager
    async def no_lifespan(_app):
        yield

    monkeypatch.setattr(main.api.router, "lifespan_context", no_lifespan)
    with TestClient(main.app, raise_server_exceptions=False) as test_client:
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


@pytest.mark.parametrize("origin", PREVIEW_ORIGINS)
def test_vercel_preview_origins_are_allowed_for_garments_preflight(
    client: TestClient, origin: str
) -> None:
    response = preflight(client, origin)

    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == origin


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
        "https://digital-fitting-room-git-fix-cors-vercel-pr-d70b9b-siddharthaog.vercel.app.evil.com",
    ],
)
def test_unapproved_origins_are_rejected(client: TestClient, origin: str) -> None:
    response = preflight(client, origin)

    assert response.status_code == 400
    assert "access-control-allow-origin" not in response.headers


def test_unhandled_500_keeps_cors_for_allowed_origin_only(client):
    async def explode():
        raise RuntimeError("simulated unhandled failure")

    route = APIRoute("/__test/unhandled", explode, methods=["GET"])
    main.api.router.routes.append(route)
    try:
        allowed = client.get(
            "/__test/unhandled",
            headers={"Origin": PRODUCTION_ORIGIN},
        )
        assert allowed.status_code == 500
        assert allowed.json() == {
            "error": "Internal server error",
            "code": "internal_error",
        }
        assert allowed.headers["access-control-allow-origin"] == PRODUCTION_ORIGIN

        denied = client.get(
            "/__test/unhandled",
            headers={"Origin": "https://evil.example"},
        )
        assert denied.status_code == 500
        assert "access-control-allow-origin" not in denied.headers
    finally:
        main.api.router.routes.remove(route)
