import json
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
                # asyncpg returns JSON/JSONB as encoded text unless a codec is registered.
                "size_chart": json.dumps({
                    "unit": "cm",
                    "sizes": {"S": {"chest": 96}, "M": {"chest": 102}, "L": {"chest": 108}},
                }),
                "style_tag": "everyday",
            }
        }
        self.garments["garment-001"] = {
            "garment_id": "garment-001",
            "title": "The Everyday Tee",
            "image_url": "https://cdn.example/tee.webp",
            "sizes": ["S", "M", "L", "XL"],
            "size_chart": json.dumps({"unit": "cm", "sizes": {}}),
            "style_tag": "everyday",
            "provider_image_id": "clothsy-garment-001",
        }
        self.jobs = {}
        self.idempotency = {}

    async def fetchrow(self, query, *args):
        if "INSERT INTO sessions" in query:
            session_id = uuid4()
            expires_at = datetime.now(UTC) + timedelta(hours=24)
            self.sessions[session_id] = {
                "person_image_id": args[0],
                "consent": args[1] if len(args) > 1 else True,
                "expires_at": expires_at,
            }
            return {"id": session_id, "expires_at": expires_at}

        if "SELECT person_image_id" in query and "FROM sessions" in query:
            session = self.sessions.get(args[0])
            legacy_mock_allowed = len(args) > 1 and args[1] is True
            if (
                session
                and (session["consent"] or legacy_mock_allowed)
                and session["expires_at"] > datetime.now(UTC)
            ):
                return {"person_image_id": session["person_image_id"]}
            return None

        if "SELECT provider_image_id" in query and "FROM garments" in query:
            garment = self.garments.get(args[0])
            return {"provider_image_id": garment["provider_image_id"]} if garment else None

        if "SELECT title" in query and "FROM garments" in query:
            garment = self.garments.get(args[0])
            return {"title": garment["title"]} if garment else None

        if "SELECT status, result_url FROM tryon_results" in query:
            jobs = [job for job in self.jobs.values() if job["session_id"] == args[0]]
            if not jobs:
                return None
            latest = max(jobs, key=lambda job: job["created_at"])
            return {"status": latest["status"], "result_url": latest["result_url"]}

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
            if "WHERE id = $1" in query:
                job = self.jobs.get(args[0])
                if job and job["created_at"] <= datetime.now(UTC) - timedelta(seconds=5):
                    job["status"] = "done"
                    job["result_url"] = args[1]
                    job["completed_at"] = datetime.now(UTC)
                    return {key: job[key] for key in (
                        "status", "result_url", "fit_payload", "created_at", "completed_at",
                        "upload_ms", "tryon_ms", "poll_total_ms", "end_to_end_ms",
                    )}
            elif "WHERE id = (" in query:
                jobs = [job for job in self.jobs.values() if job["session_id"] == args[0]]
                if jobs:
                    job = max(jobs, key=lambda item: item["created_at"])
                    if (
                        job["status"] == "processing"
                        and job["created_at"] <= datetime.now(UTC) - timedelta(seconds=5)
                    ):
                        job["status"] = "done"
                        job["result_url"] = args[1]
                        return {"status": job["status"], "result_url": job["result_url"]}
            return None

        raise AssertionError(f"Unexpected SQL: {query}")

    async def execute(self, query, *args):
        if "INSERT INTO tryon_results" not in query:
            raise AssertionError(f"Unexpected execute SQL: {query}")
        session_id, garment_id, title, provider_id, idem, fingerprint = args
        job_id = uuid4()
        self.jobs[job_id] = {
            "id": job_id, "session_id": session_id, "garment_id": garment_id,
            "garment_title": title, "provider_tryon_id": provider_id,
            "idempotency_key": idem, "request_fingerprint": fingerprint,
            "status": "processing", "result_url": None, "created_at": datetime.now(UTC),
        }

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
    assert response.json()[0]["sizes"] == ["S", "M", "L"]
    assert response.json()[0]["size_chart"] == {
        "unit": "cm",
        "sizes": {"S": {"chest": 96}, "M": {"chest": 102}, "L": {"chest": 108}},
    }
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


def test_legacy_routes_preserve_old_shapes_without_fake_fit_score(client):
    test_client, connection = client
    session_response = test_client.post(
        "/session", json={"person_image_base64": "ZmFrZQ=="}
    )
    assert session_response.status_code == 201
    assert set(session_response.json()) == {"session_id"}
    session_id = session_response.json()["session_id"]
    assert connection.sessions[next(iter(connection.sessions))]["consent"] is False

    tryon_response = test_client.post(
        "/tryon", json={"session_id": session_id, "garment_id": "shirt-blue"}
    )
    assert tryon_response.status_code == 202
    assert tryon_response.json() == {"status": "processing"}

    status_response = test_client.get(f"/tryon/{session_id}/status")
    assert status_response.status_code == 200
    assert status_response.json()["status"] == "processing"
    assert status_response.json()["fit_score"] is None


def test_legacy_session_requires_consent_when_real_mode_is_enabled(client, monkeypatch):
    test_client, _ = client
    monkeypatch.setattr(routes.settings, "use_mock_clothsy", False)
    response = test_client.post(
        "/session", json={"person_image_base64": "ZmFrZQ=="}
    )
    assert response.status_code == 503
    assert response.json()["code"] == "service_unavailable"


def test_legacy_tryon_is_disabled_in_real_mode(client, monkeypatch):
    test_client, _ = client
    monkeypatch.setattr(routes.settings, "use_mock_clothsy", False)
    response = test_client.post(
        "/tryon",
        json={"session_id": str(uuid4()), "garment_id": "shirt-blue", "consent": True},
    )
    assert response.status_code == 503
    assert response.json()["code"] == "service_unavailable"


def test_demo_tryon_creates_one_consent_gated_mock_job(client):
    test_client, connection = client
    response = test_client.post("/demo/tryon")
    assert response.status_code == 202, response.text
    body = response.json()
    assert body["session_id"]
    assert body["tryon_id"]
    session_id = __import__("uuid").UUID(body["session_id"])
    assert connection.sessions[session_id]["consent"] is True
    assert len(connection.jobs) == 1
    job = connection.jobs[__import__("uuid").UUID(body["tryon_id"])]
    assert job["garment_id"] == "garment-001"
    assert job["idempotency_key"].startswith("demo-")


def test_demo_tryon_is_disabled_outside_mock_mode(client, monkeypatch):
    test_client, connection = client
    monkeypatch.setattr(routes.settings, "use_mock_clothsy", False)
    response = test_client.post("/demo/tryon")
    assert response.status_code == 503
    assert connection.sessions == {}
    assert connection.jobs == {}


def test_b1_mock_completion_uses_configured_result_url(client, monkeypatch):
    test_client, connection = client
    monkeypatch.setattr(
        routes.settings,
        "mock_result_url",
        "https://digital-fitting-room.vercel.app/editorial/mock-tryon-result.webp",
    )
    session = create_session(test_client)
    created = test_client.post("/tryons", json={
        "session_id": session["session_id"],
        "garment_id": "shirt-blue",
        "garment_title": "Blue shirt",
        "consent": True,
        "idempotency_key": "mock-result-url-test-01",
    }).json()
    job_id = __import__("uuid").UUID(created["tryon_id"])
    connection.jobs[job_id]["created_at"] = datetime.now(UTC) - timedelta(seconds=10)
    result = test_client.get(f"/tryons/{job_id}")
    assert result.status_code == 200
    assert result.json()["status"] == "done"
    assert result.json()["result_url"] == routes.settings.mock_result_url


def test_legacy_completion_uses_configured_result_url(client, monkeypatch):
    test_client, connection = client
    monkeypatch.setattr(routes.settings, "mock_result_url", "https://assets.example/mock.webp")
    session = create_session(test_client)
    created = test_client.post("/tryons", json={
        "session_id": session["session_id"],
        "garment_id": "shirt-blue",
        "garment_title": "Blue shirt",
        "consent": True,
        "idempotency_key": "legacy-mock-result-url-01",
    }).json()
    job_id = __import__("uuid").UUID(created["tryon_id"])
    connection.jobs[job_id]["created_at"] = datetime.now(UTC) - timedelta(seconds=10)
    result = test_client.get(f"/tryon/{session['session_id']}/status")
    assert result.status_code == 200
    assert result.json()["result_url"] == routes.settings.mock_result_url
