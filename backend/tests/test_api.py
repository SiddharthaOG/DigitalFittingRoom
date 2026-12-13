from contextlib import asynccontextmanager
from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient

from app import main, routes


@pytest.fixture
def client(monkeypatch):
    @asynccontextmanager
    async def no_lifespan(_app):
        yield

    monkeypatch.setattr(main.app.router, "lifespan_context", no_lifespan)
    monkeypatch.setattr(main.settings, "database_url", "")
    with TestClient(main.app) as test_client:
        yield test_client


class FakeAcquire:
    def __init__(self, connection):
        self.connection = connection

    async def __aenter__(self):
        return self.connection

    async def __aexit__(self, *_args):
        return None


class FakePool:
    def __init__(self, connection):
        self.connection = connection

    def acquire(self):
        return FakeAcquire(self.connection)


class SessionConnection:
    async def fetchrow(self, query, *_args):
        assert "INSERT INTO sessions" in query
        return {"id": UUID("a3e8b8d5-c52a-4f24-8f5c-4b7a70f6e08d")}


class TryOnConnection:
    async def fetchval(self, query, *_args):
        assert "SELECT EXISTS" in query
        return True

    async def fetchrow(self, query, *_args):
        assert "SELECT person_image_id" in query
        return {"person_image_id": "mock-image-123"}

    async def execute(self, query, *_args):
        assert "INSERT INTO tryon_results" in query
        return "INSERT 0 1"


class StatusConnection:
    def __init__(self, updated_row=None, latest_row=None):
        self.updated_row = updated_row
        self.latest_row = latest_row
        self.calls = 0

    async def fetchrow(self, query, *_args):
        self.calls += 1
        if self.calls == 1:
            assert "SELECT id, clothsy_tryon_id" in query
            return self.latest_row or self.updated_row
        assert "UPDATE tryon_results" in query
        return self.updated_row


def test_health_contract_and_no_database_access(client, monkeypatch):
    def fail_if_called():
        raise AssertionError("health must not access the database")

    monkeypatch.setattr(routes, "get_pool", fail_if_called)
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_create_session_contract(client, monkeypatch):
    monkeypatch.setattr(routes, "get_pool", lambda: FakePool(SessionConnection()))

    async def mock_image(_payload):
        return "mock-image-123"

    monkeypatch.setattr(routes, "_mock_clothsy_create_image", mock_image)
    response = client.post("/session", json={"person_image_base64": "ZmFrZQ=="})

    assert response.status_code == 201
    assert response.json() == {"session_id": "a3e8b8d5-c52a-4f24-8f5c-4b7a70f6e08d"}


def test_create_session_rejects_empty_image(client):
    response = client.post("/session", json={"person_image_base64": " "})
    assert response.status_code == 422


def test_create_tryon_contract(client, monkeypatch):
    monkeypatch.setattr(routes, "get_pool", lambda: FakePool(TryOnConnection()))

    async def mock_tryon(_image_id, _garment_id):
        return "mock-tryon-123"

    monkeypatch.setattr(routes, "_mock_clothsy_create_tryon", mock_tryon)
    response = client.post(
        "/tryon",
        json={
            "session_id": "a3e8b8d5-c52a-4f24-8f5c-4b7a70f6e08d",
            "garment_id": "garment-001",
        },
    )

    assert response.status_code == 202
    assert response.json() == {"status": "processing"}


def test_create_tryon_returns_404_for_missing_session(client, monkeypatch):
    class MissingSessionConnection:
        async def fetchval(self, _query, *_args):
            return False

    monkeypatch.setattr(routes, "get_pool", lambda: FakePool(MissingSessionConnection()))
    response = client.post(
        "/tryon",
        json={
            "session_id": str(uuid4()),
            "garment_id": "garment-001",
        },
    )
    assert response.status_code == 404


def test_tryon_status_returns_processing_before_five_seconds(client, monkeypatch):
    row = {"status": "processing", "result_url": None, "fit_score": None}
    monkeypatch.setattr(
        routes,
        "get_pool",
        lambda: FakePool(
            StatusConnection(
                latest_row={
                    "id": UUID("a3e8b8d5-c52a-4f24-8f5c-4b7a70f6e08d"),
                    "clothsy_tryon_id": "mock-tryon-123",
                    **row,
                }
            )
        ),
    )
    response = client.get("/tryon/a3e8b8d5-c52a-4f24-8f5c-4b7a70f6e08d/status")
    assert response.status_code == 200
    assert response.json() == {"status": "processing"}


def test_tryon_status_returns_completed_result(client, monkeypatch):
    row = {
        "status": "done",
        "result_url": "https://mock.com/img.jpg",
        "fit_score": 87.5,
    }
    monkeypatch.setattr(
        routes,
        "get_pool",
        lambda: FakePool(
            StatusConnection(
                latest_row={
                    "id": UUID("a3e8b8d5-c52a-4f24-8f5c-4b7a70f6e08d"),
                    "clothsy_tryon_id": "mock-tryon-123",
                    **row,
                }
            )
        ),
    )
    response = client.get("/tryon/a3e8b8d5-c52a-4f24-8f5c-4b7a70f6e08d/status")
    assert response.status_code == 200
    assert response.json() == {
        "status": "done",
        "result_url": "https://mock.com/img.jpg",
        "fit_score": 87.5,
    }


def test_tryon_status_returns_404_when_no_result(client, monkeypatch):
    monkeypatch.setattr(routes, "get_pool", lambda: FakePool(StatusConnection()))
    response = client.get("/tryon/a3e8b8d5-c52a-4f24-8f5c-4b7a70f6e08d/status")
    assert response.status_code == 404


def test_tryon_status_rejects_invalid_uuid(client):
    response = client.get("/tryon/not-a-uuid/status")
    assert response.status_code == 422


def test_stylist_suggest_returns_score_based_guidance(client):
    response = client.post(
        "/stylist/suggest",
        json={"fit_score": 45, "garment_title": "Everyday Tee"},
    )
    assert response.status_code == 200
    assert "Everyday Tee" in response.json()["suggestion"]
    assert "relatively low" in response.json()["suggestion"]


def test_stylist_suggest_rejects_score_outside_range(client):
    response = client.post(
        "/stylist/suggest",
        json={"fit_score": 145, "garment_title": "Everyday Tee"},
    )
    assert response.status_code == 422


def test_wardrobe_save_persists_item(client, monkeypatch):
    user_id = UUID("a3e8b8d5-c52a-4f24-8f5c-4b7a70f6e08d")
    item_id = UUID("b4e8b8d5-c52a-4f24-8f5c-4b7a70f6e08d")

    class WardrobeConnection:
        async def fetchrow(self, query, *args):
            from datetime import datetime, timezone

            assert "INSERT INTO wardrobe" in query
            assert args[0] == user_id
            assert args[1] == "https://cdn.example/result.jpg"
            assert float(args[2]) == 87
            return {
                "id": item_id,
                "user_id": user_id,
                "result_url": "https://cdn.example/result.jpg",
                "fit_score": 87,
                "created_at": datetime(2026, 12, 13, tzinfo=timezone.utc),
            }

    monkeypatch.setattr(routes, "get_pool", lambda: FakePool(WardrobeConnection()))
    response = client.post(
        "/wardrobe/save",
        json={
            "user_id": str(user_id),
            "result_url": "https://cdn.example/result.jpg",
            "fit_score": 87,
        },
    )

    assert response.status_code == 201
    assert response.json()["id"] == str(item_id)
    assert response.json()["fit_score"] == 87


def test_wardrobe_list_filters_by_user_and_returns_items(client, monkeypatch):
    user_id = UUID("a3e8b8d5-c52a-4f24-8f5c-4b7a70f6e08d")

    class WardrobeConnection:
        async def fetch(self, query, *args):
            from datetime import datetime, timezone

            assert "WHERE user_id = $1" in query
            assert "ORDER BY created_at DESC" in query
            assert args == (user_id,)
            return [{
                "id": UUID("b4e8b8d5-c52a-4f24-8f5c-4b7a70f6e08d"),
                "user_id": user_id,
                "result_url": "https://cdn.example/result.jpg",
                "fit_score": 87,
                "created_at": datetime(2026, 12, 13, tzinfo=timezone.utc),
            }]

    monkeypatch.setattr(routes, "get_pool", lambda: FakePool(WardrobeConnection()))
    response = client.get(f"/wardrobe/{user_id}")

    assert response.status_code == 200
    assert len(response.json()["items"]) == 1
    assert response.json()["items"][0]["user_id"] == str(user_id)


def test_wardrobe_save_rejects_invalid_score(client):
    response = client.post(
        "/wardrobe/save",
        json={
            "user_id": "a3e8b8d5-c52a-4f24-8f5c-4b7a70f6e08d",
            "result_url": "https://cdn.example/result.jpg",
            "fit_score": 101,
        },
    )
    assert response.status_code == 422
