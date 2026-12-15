from contextlib import asynccontextmanager
from datetime import UTC, datetime, timedelta
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from app import main, routes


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


class MemoryConnection:
    def __init__(self):
        self.sessions = {}
        self.garments = {
            "shirt-blue": {
                "garment_id": "shirt-blue",
                "title": "Blue shirt",
                "image_url": "https://cdn.example/shirt.jpg",
                "provider_image_id": "clothsy-shirt-1",
                "sizes": ["S", "M", "L"],
            }
        }
        self.jobs = {}
        self.idempotency = {}

    async def fetchrow(self, query, *args):
        if "INSERT INTO sessions" in query:
            session_id = uuid4()
            expires_at = datetime.now(UTC) + timedelta(hours=24)
            self.sessions[session_id] = {
                "person_image_id": args[0],
                "consent": True,
                "expires_at": expires_at,
            }
            return {"id": session_id, "expires_at": expires_at}

        if "SELECT person_image_id" in query and "FROM sessions" in query:
            session = self.sessions.get(args[0])
            if session and session["consent"] and session["expires_at"] > datetime.now(UTC):
                return {"person_image_id": session["person_image_id"]}
            return None

        if "SELECT provider_image_id" in query and "FROM garments" in query:
            garment = self.garments.get(args[0])
            return {"provider_image_id": garment["provider_image_id"]} if garment else None

        if "SELECT id, request_fingerprint" in query:
            job_id = self.idempotency.get(args[0])
            if job_id:
                return {
                    "id": job_id,
                    "request_fingerprint": self.jobs[job_id]["request_fingerprint"],
                }
            return None

        if "INSERT INTO tryon_results" in query:
            session_id, garment_id, title, provider_id, idem, fingerprint, fit = args
            job_id = uuid4()
            self.jobs[job_id] = {
                "id": job_id,
                "session_id": session_id,
                "garment_id": garment_id,
                "garment_title": title,
                "provider_tryon_id": provider_id,
                "idempotency_key": idem,
                "request_fingerprint": fingerprint,
                "status": "processing",
                "result_url": None,
                "fit_payload": __import__("json").loads(fit),
                "created_at": datetime.now(UTC),
                "completed_at": None,
                "upload_ms": None,
                "tryon_ms": None,
                "poll_total_ms": None,
                "end_to_end_ms": None,
            }
            self.idempotency[idem] = job_id
            return {"id": job_id}

        if "SELECT id, status, result_url, fit_payload" in query:
            return self.jobs.get(args[0])

        if "UPDATE tryon_results" in query:
            return None

        raise AssertionError(f"Unexpected SQL: {query}")

    async def fetch(self, query, *_args):
        assert "FROM garments" in query
        return list(self.garments.values())


@pytest.fixture
def client(monkeypatch):
    @asynccontextmanager
    async def no_lifespan(_app):
        yield

    monkeypatch.setattr(main.app.router, "lifespan_context", no_lifespan)
    connection = MemoryConnection()
    monkeypatch.setattr(routes, "get_pool", lambda: FakePool(connection))
    with TestClient(main.app) as test_client:
        yield test_client, connection


def create_session(client):
    response = client.post(
        "/sessions",
        json={"person_image_base64": "ZmFrZQ==", "consent": True},
    )
    assert response.status_code == 201
    return response.json()


def test_health_does_not_require_database(client, monkeypatch):
    test_client, _ = client

    def fail_if_called():
        raise AssertionError("health must not access the database")

    monkeypatch.setattr(routes, "get_pool", fail_if_called)
    response = test_client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_session_requires_explicit_true_consent(client):
    test_client, _ = client
    response = test_client.post(
        "/sessions",
        json={"person_image_base64": "ZmFrZQ==", "consent": False},
    )
    assert response.status_code == 422
    assert response.json()["code"] == "validation_error"


def test_session_returns_expiry(client):
    test_client, _ = client
    result = create_session(test_client)
    assert result["session_id"]
    assert datetime.fromisoformat(result["expires_at"]) > datetime.now(UTC)


def test_garment_catalogue_is_database_backed(client):
    test_client, _ = client
    response = test_client.get("/garments")
    assert response.status_code == 200
    assert response.json()[0]["garment_id"] == "shirt-blue"
    assert "provider_image_id" not in response.json()[0]


def test_multiple_tryons_are_independent_and_idempotent(client):
    test_client, connection = client
    session = create_session(test_client)
    payload = {
        "session_id": session["session_id"],
        "garment_id": "shirt-blue",
        "garment_title": "Blue shirt",
        "consent": True,
        "idempotency_key": "job-blue-shirt-001",
    }

    first = test_client.post("/tryons", json=payload)
    second = test_client.post("/tryons", json=payload)
    other = test_client.post(
        "/tryons",
        json={**payload, "idempotency_key": "job-blue-shirt-002"},
    )

    assert first.status_code == second.status_code == other.status_code == 202
    assert first.json()["tryon_id"] == second.json()["tryon_id"]
    assert first.json()["tryon_id"] != other.json()["tryon_id"]
    assert len(connection.jobs) == 2
    assert first.json()["provider_status"] == "processing"
    assert first.json()["status_url"] == f"/tryons/{first.json()['tryon_id']}"


def test_idempotency_key_cannot_be_reused_for_different_payload(client):
    test_client, _ = client
    session = create_session(test_client)
    payload = {
        "session_id": session["session_id"],
        "garment_id": "shirt-blue",
        "garment_title": "Blue shirt",
        "consent": True,
        "idempotency_key": "job-blue-shirt-003",
    }
    assert test_client.post("/tryons", json=payload).status_code == 202
    conflict = test_client.post(
        "/tryons",
        json={**payload, "garment_title": "Different title"},
    )
    assert conflict.status_code == 409
    assert conflict.json()["code"] == "conflict"


def test_tryon_status_is_scoped_to_app_job_id(client):
    test_client, _ = client
    session = create_session(test_client)
    created = test_client.post(
        "/tryons",
        json={
            "session_id": session["session_id"],
            "garment_id": "shirt-blue",
            "garment_title": "Blue shirt",
            "consent": True,
            "idempotency_key": "job-blue-shirt-004",
        },
    ).json()
    response = test_client.get(created["status_url"])
    assert response.status_code == 200
    body = response.json()
    assert body["tryon_id"] == created["tryon_id"]
    assert body["status"] == "processing"
    assert body["fit"]["status"] == "insufficient_data"
    assert body["fit"]["overall_score"] is None


def test_missing_garment_and_expired_session_fail(client):
    test_client, connection = client
    session = create_session(test_client)
    payload = {
        "session_id": session["session_id"],
        "garment_id": "not-in-catalogue",
        "garment_title": "Unknown",
        "consent": True,
        "idempotency_key": "job-missing-garment",
    }
    assert test_client.post("/tryons", json=payload).status_code == 404
    connection.sessions[next(iter(connection.sessions))]["expires_at"] = datetime.now(UTC)
    payload["garment_id"] = "shirt-blue"
    assert test_client.post("/tryons", json=payload).status_code == 404


def test_tryon_requires_explicit_consent(client):
    test_client, _ = client
    session = create_session(test_client)
    response = test_client.post(
        "/tryons",
        json={
            "session_id": session["session_id"],
            "garment_id": "shirt-blue",
            "garment_title": "Blue shirt",
            "consent": False,
            "idempotency_key": "job-no-consent",
        },
    )
    assert response.status_code == 422
    assert response.json()["code"] == "validation_error"
