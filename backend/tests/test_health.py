from contextlib import asynccontextmanager

from fastapi.testclient import TestClient

from app import db, main


def test_health_returns_ok() -> None:
    with TestClient(main.app) as client:
        response = client.get("/health")

    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert "timestamp" in body


def test_health_does_not_require_db(monkeypatch) -> None:
    monkeypatch.setattr(db, "_pool", None)
    monkeypatch.setattr(main.settings, "database_url", "")

    with TestClient(main.app) as client:
        response = client.get("/health")

    assert response.status_code == 200
    assert response.json()["status"] == "ok"


def test_ready_returns_service_unavailable_without_database(monkeypatch) -> None:
    monkeypatch.setattr(main.settings, "database_url", "")

    with TestClient(main.app) as client:
        response = client.get("/ready")

    assert response.status_code == 503
    assert response.json()["detail"] == {
        "status": "degraded",
        "db": "not_configured",
    }


def test_ready_returns_connected_when_probe_succeeds(monkeypatch) -> None:
    class FakeConnection:
        async def fetchval(self, query: str) -> int:
            assert query == "SELECT 1"
            return 1

    class FakeAcquire:
        async def __aenter__(self):
            return FakeConnection()

        async def __aexit__(self, *_args):
            return None

    class FakePool:
        def acquire(self):
            return FakeAcquire()

    @asynccontextmanager
    async def fake_lifespan(_app):
        yield

    monkeypatch.setattr(main.app.router, "lifespan_context", fake_lifespan)
    monkeypatch.setattr(main.settings, "database_url", "postgresql://test")
    monkeypatch.setattr(main, "get_pool", lambda: FakePool())

    with TestClient(main.app) as client:
        response = client.get("/ready")

    assert response.status_code == 200
    assert response.json() == {"status": "ok", "db": "connected", "probe": 1}
