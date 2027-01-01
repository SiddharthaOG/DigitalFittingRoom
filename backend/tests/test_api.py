from __future__ import annotations

import json
from contextlib import asynccontextmanager
from datetime import UTC, datetime, timedelta
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from app import main, routes
from app.clothsy import (
    ProviderRejected,
    ProviderTimeout,
)
from app.config import settings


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
        now = datetime.now(UTC)
        self.sessions = {}
        self.provider_image_cache = {}
        self.garments = {
            "shirt-blue": {
                "garment_id": "shirt-blue",
                "title": "Blue shirt",
                "image_url": "https://cdn.example/shirt.jpg",
                "provider_image_id": "clothsy-shirt-1",
                "provider_image_uploaded_at": now,
                "provider_image_expires_at": now + timedelta(hours=24),
                "sizes": ["S", "M", "L"],
                "size_chart": json.dumps(
                    {
                        "unit": "cm",
                        "sizes": {"S": {"chest": 96}, "M": {"chest": 102}, "L": {"chest": 108}},
                    }
                ),
                "style_tag": "everyday",
            }
        }
        self.garments["garment-001"] = {
            "garment_id": "garment-001",
            "title": "The Everyday Tee",
            "image_url": "https://cdn.example/tee.webp",
            "provider_image_id": "clothsy-garment-001",
            "provider_image_uploaded_at": now,
            "provider_image_expires_at": now + timedelta(hours=24),
            "sizes": ["S", "M", "L", "XL"],
            "size_chart": json.dumps({"unit": "cm", "sizes": {}}),
            "style_tag": "everyday",
        }
        self.jobs = {}
        self.idempotency = {}
        self.fail_on_confirmed_write = False
        self.fail_on_unknown_write = False

    async def fetchrow(self, query, *args):
        compact = " ".join(query.lower().split())

        if "insert into sessions" in compact:
            session_id = uuid4()
            if "person_image_hash" in compact:
                (
                    image_id,
                    expires_at,
                    image_hash,
                    uploaded_at,
                    provider_expires_at,
                    upload_ms,
                ) = args
                consent = True
            else:
                image_id, consent = args
                expires_at = datetime.now(UTC) + timedelta(hours=24)
                image_hash = None
                uploaded_at = None
                provider_expires_at = None
                upload_ms = None
            self.sessions[session_id] = {
                "id": session_id,
                "person_image_id": image_id,
                "consent": consent,
                "expires_at": expires_at,
                "person_image_hash": image_hash,
                "person_image_uploaded_at": uploaded_at,
                "person_image_expires_at": provider_expires_at,
                "upload_ms": upload_ms,
            }
            if "returning id, expires_at" in compact:
                return {"id": session_id, "expires_at": expires_at}
            return {"id": session_id}

        if "select provider_image_id, uploaded_at, expires_at from provider_image_cache" in compact:
            cached = self.provider_image_cache.get(("person", args[0]))
            if cached and cached["expires_at"] > datetime.now(UTC) + timedelta(minutes=5):
                return dict(cached)
            return None

        if "select id, person_image_id, consent, expires_at" in compact:
            session = self.sessions.get(args[0])
            return dict(session) if session else None

        if "select person_image_id from sessions" in compact:
            session = self.sessions.get(args[0])
            legacy_mock_allowed = len(args) > 1 and args[1] is True
            if (
                session
                and (session["consent"] or legacy_mock_allowed)
                and session["expires_at"] > datetime.now(UTC)
            ):
                return {"person_image_id": session["person_image_id"]}
            return None

        if (
            "select garment_id, title, sizes, provider_image_id" in compact
            and "from garments" in compact
        ):
            garment = self.garments.get(args[0])
            return dict(garment) if garment else None

        if "select garment_id, title, sizes, size_chart, style_tag" in compact:
            garment = self.garments.get(args[0])
            return dict(garment) if garment else None

        if "select title from garments" in compact:
            garment = self.garments.get(args[0])
            return {"title": garment["title"]} if garment else None

        if "select id, request_fingerprint, provider_tryon_id" in compact:
            job_id = self.idempotency.get(args[0])
            if job_id:
                return dict(self.jobs[job_id])
            return None

        if "insert into tryon_results" in compact and "returning id" in compact:
            (
                session_id,
                garment_id,
                session_garment_id,
                selected_size,
                title,
                provider_id,
                idem,
                fingerprint,
                db_status,
                fit_payload,
                provider_status,
                submission_state,
                attempts,
                submitted_at,
                upload_ms,
            ) = args
            job_id = uuid4()
            row = {
                "id": job_id,
                "session_id": session_id,
                "garment_id": garment_id,
                "session_garment_id": session_garment_id,
                "selected_size": selected_size,
                "garment_title": title,
                "provider_tryon_id": provider_id,
                "idempotency_key": idem,
                "request_fingerprint": fingerprint,
                "status": db_status,
                "provider_status": provider_status,
                "provider_submission_state": submission_state,
                "provider_submission_attempts": attempts,
                "provider_submitted_at": submitted_at,
                "last_error_code": None,
                "result_url": None,
                "fit_payload": json.loads(fit_payload),
                "created_at": datetime.now(UTC),
                "completed_at": None,
                "upload_ms": upload_ms,
                "tryon_ms": None,
                "poll_total_ms": 0,
                "end_to_end_ms": None,
                "updated_at": datetime.now(UTC),
            }
            self.jobs[job_id] = row
            self.idempotency[idem] = job_id
            return {"id": job_id, **row}

        if (
            "update tryon_results" in compact
            and "provider_submission_state = 'submitting'" in compact
        ):
            row = self.jobs.get(args[0])
            if row is None or row["provider_tryon_id"] is not None:
                return None
            max_attempts = args[1] if len(args) > 1 else 3
            if row["provider_submission_attempts"] >= max_attempts:
                return None
            stale_submitting = row["provider_submission_state"] == "submitting" and row[
                "updated_at"
            ] <= datetime.now(UTC) - timedelta(minutes=2)
            if (
                row["provider_submission_state"] not in {"pending", "unknown"}
                and not stale_submitting
            ):
                return None
            row["provider_submission_state"] = "submitting"
            row["provider_submission_attempts"] += 1
            row["last_error_code"] = None
            row["updated_at"] = datetime.now(UTC)
            return {
                key: row[key]
                for key in (
                    "id",
                    "provider_tryon_id",
                    "provider_status",
                    "provider_submission_state",
                    "provider_submission_attempts",
                    "last_error_code",
                    "status",
                )
            }

        if "select id, provider_tryon_id, provider_status" in compact:
            row = self.jobs.get(args[0])
            return dict(row) if row else None

        if "select provider_status from tryon_results" in compact:
            row = self.jobs.get(args[0])
            return {"provider_status": row["provider_status"]} if row else None

        if "select id, status, provider_status, provider_tryon_id" in compact:
            row = self.jobs.get(args[0])
            return dict(row) if row else None

        if "update tryon_results" in compact and "returning fit_payload" in compact:
            row = self.jobs.get(args[0])
            if row is None:
                return None
            _job_id, provider_status, db_status, result_url, poll_ms = args
            row.update(
                {
                    "provider_status": provider_status,
                    "status": db_status,
                    "result_url": result_url,
                    "poll_total_ms": (row["poll_total_ms"] or 0) + poll_ms,
                    "updated_at": datetime.now(UTC),
                }
            )
            if provider_status in {"completed", "failed", "timed_out"}:
                row["completed_at"] = datetime.now(UTC)
                row["end_to_end_ms"] = 1
            return {"fit_payload": row["fit_payload"]}

        if "update tryon_results" in compact and "returning status, provider_status" in compact:
            row = self.jobs.get(args[0])
            if row is None or row["status"] != "processing":
                return None
            elapsed = (datetime.now(UTC) - row["created_at"]).total_seconds()
            if elapsed < args[2]:
                return None
            row.update(
                {
                    "status": "done",
                    "provider_status": "completed",
                    "result_url": args[1],
                    "completed_at": datetime.now(UTC),
                    "end_to_end_ms": max(0, int(elapsed * 1000)),
                    "updated_at": datetime.now(UTC),
                }
            )
            return {
                key: row[key]
                for key in (
                    "status",
                    "provider_status",
                    "result_url",
                    "fit_payload",
                    "created_at",
                    "completed_at",
                    "upload_ms",
                    "tryon_ms",
                    "poll_total_ms",
                    "end_to_end_ms",
                )
            }

        if "update tryon_results" in compact and "where id = (" in compact:
            jobs = [job for job in self.jobs.values() if job["session_id"] == args[0]]
            if not jobs:
                return None
            row = max(jobs, key=lambda job: job["created_at"])
            elapsed = (datetime.now(UTC) - row["created_at"]).total_seconds()
            if row["status"] != "processing" or elapsed < 5:
                return None
            row.update(
                {
                    "status": "done",
                    "provider_status": "completed",
                    "result_url": args[1],
                    "completed_at": datetime.now(UTC),
                }
            )
            return {"status": row["status"], "result_url": row["result_url"]}

        if "select status, result_url from tryon_results" in compact:
            jobs = [job for job in self.jobs.values() if job["session_id"] == args[0]]
            if not jobs:
                return None
            latest = max(jobs, key=lambda job: job["created_at"])
            return {"status": latest["status"], "result_url": latest["result_url"]}

        if "update tryon_results" in compact:
            return None

        raise AssertionError(f"Unexpected SQL: {query}")

    async def execute(self, query, *args):
        compact = " ".join(query.lower().split())
        if "insert into provider_image_cache" in compact:
            image_hash, image_id, uploaded_at, expires_at = args
            self.provider_image_cache[("person", image_hash)] = {
                "provider_image_id": image_id,
                "uploaded_at": uploaded_at,
                "expires_at": expires_at,
            }
            return "INSERT 0 1"
        if "insert into tryon_results" in compact:
            session_id, garment_id, title, provider_id, idem, fingerprint = args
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
                "provider_status": "processing",
                "provider_submission_state": "submitted",
                "provider_submission_attempts": 1,
                "result_url": None,
                "fit_payload": {"status": "insufficient_data", "overall_score": None},
                "created_at": datetime.now(UTC),
                "completed_at": None,
                "upload_ms": 0,
                "tryon_ms": None,
                "poll_total_ms": 0,
                "end_to_end_ms": None,
            }
            self.idempotency[idem] = job_id
            return "INSERT 0 1"

        if "update tryon_results" in compact:
            job_id = args[0]
            row = self.jobs.get(job_id)
            if row is None:
                return "UPDATE 0"
            if "provider_tryon_id = $2" in compact:
                if self.fail_on_confirmed_write:
                    raise RuntimeError("simulated DB failure on confirmed write")
                row.update(
                    {
                        "provider_tryon_id": args[1],
                        "provider_status": "processing",
                        "provider_submission_state": "submitted",
                        "provider_submitted_at": datetime.now(UTC),
                        "status": "processing",
                        "tryon_ms": args[2],
                        "last_error_code": None,
                        "updated_at": datetime.now(UTC),
                    }
                )
            elif "provider_submission_state = 'unknown'" in compact:
                if self.fail_on_unknown_write:
                    raise RuntimeError("simulated DB failure on unknown write")
                if (
                    "and provider_tryon_id is null" in compact
                    and row["provider_tryon_id"] is not None
                ):
                    return "UPDATE 0"
                if "last_error_code = $2" in compact:
                    error_code = args[1]
                elif "provider_submission_attempts_exhausted" in compact:
                    error_code = "PROVIDER_SUBMISSION_ATTEMPTS_EXHAUSTED"
                elif "provider_persistence_failed" in compact:
                    error_code = "PROVIDER_PERSISTENCE_FAILED"
                else:
                    error_code = "PROVIDER_OUTCOME_UNKNOWN"
                row.update(
                    {
                        "provider_submission_state": "unknown",
                        "provider_status": "queued",
                        "status": "queued",
                        "last_error_code": error_code,
                        "updated_at": datetime.now(UTC),
                    }
                )
            elif "provider_submission_state = 'pending'" in compact:
                if (
                    "and provider_tryon_id is null" in compact
                    and row["provider_tryon_id"] is not None
                ):
                    return "UPDATE 0"
                row.update(
                    {
                        "provider_submission_state": "pending",
                        "provider_status": "queued",
                        "status": "queued",
                        "last_error_code": "PROVIDER_RATE_LIMITED",
                        "updated_at": datetime.now(UTC),
                    }
                )
            elif "provider_submission_state = 'failed'" in compact:
                if (
                    "and provider_tryon_id is null" in compact
                    and row["provider_tryon_id"] is not None
                ):
                    return "UPDATE 0"
                row.update(
                    {
                        "provider_submission_state": "failed",
                        "provider_status": "failed",
                        "status": "failed",
                        "last_error_code": "PROVIDER_REJECTED",
                        "updated_at": datetime.now(UTC),
                    }
                )
            return "UPDATE 1"
        raise AssertionError(f"Unexpected execute SQL: {query}")

    async def fetch(self, query, *_args):
        assert "FROM garments" in query
        return list(self.garments.values())


class FakeClothsy:
    def __init__(self, create_errors=None):
        self.upload_calls = []
        self.create_calls = []
        self.poll_calls = []
        self.correlation_ids = {"upload": [], "create": [], "poll": []}
        self.create_errors = list(create_errors or [])

    async def upload_image(self, image_base64, kind, *, correlation_id=None):
        self.upload_calls.append((image_base64, kind))
        self.correlation_ids["upload"].append(correlation_id)
        return (
            f"provider-image-{len(self.upload_calls)}",
            datetime.now(UTC) + timedelta(hours=24),
        )

    async def create_tryon(
        self,
        person_image_id,
        garment_image_id,
        garment_title,
        *,
        consent,
        idempotency_key,
        correlation_id=None,
    ):
        self.create_calls.append(
            (person_image_id, garment_image_id, garment_title, consent, idempotency_key)
        )
        self.correlation_ids["create"].append(correlation_id)
        if self.create_errors:
            error = self.create_errors.pop(0)
            if error is not None:
                raise error
        return f"provider-job-{len(self.create_calls)}"

    async def get_tryon(self, provider_tryon_id, *, correlation_id=None):
        self.poll_calls.append(provider_tryon_id)
        self.correlation_ids["poll"].append(correlation_id)
        return {"status": "completed", "result_url": "https://provider.example/result.webp"}


@pytest.fixture
def client(monkeypatch):
    @asynccontextmanager
    async def no_lifespan(_app):
        yield

    monkeypatch.setattr(main.api.router, "lifespan_context", no_lifespan)
    monkeypatch.setattr(settings, "use_mock_clothsy", True)
    connection = MemoryConnection()
    monkeypatch.setattr(routes, "get_pool", lambda: FakePool(connection))
    main.api.state.clothsy = None
    with TestClient(main.app) as test_client:
        yield test_client, connection


def create_session(client):
    response = client.post(
        "/sessions",
        json={"person_image_base64": "ZmFrZQ==", "consent": True},
    )
    assert response.status_code == 201, response.text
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
    assert response.json()["code"] == "CONSENT_REQUIRED"


def test_session_returns_expiry(client):
    test_client, _ = client
    result = create_session(test_client)
    assert result["session_id"]
    assert datetime.fromisoformat(result["expires_at"]) > datetime.now(UTC)


def test_session_persists_upload_duration(client):
    test_client, connection = client
    result = create_session(test_client)
    session_id = __import__("uuid").UUID(result["session_id"])
    assert connection.sessions[session_id]["upload_ms"] == 0


def test_garment_catalogue_is_database_backed(client):
    test_client, _ = client
    response = test_client.get("/garments")
    assert response.status_code == 200
    assert response.json()[0]["garment_id"] == "shirt-blue"
    assert "provider_image_id" not in response.json()[0]


def test_concierge_answers_size_question_from_catalogue_reference_data(client):
    test_client, _ = client
    response = test_client.post(
        "/concierge/ask",
        json={
            "question": "What measurements are listed for size M?",
            "garment_id": "shirt-blue",
            "selected_size": "M",
        },
    )

    assert response.status_code == 200, response.text
    body = response.json()
    assert "Blue shirt lists these sizes: S, M, L." in body["answer"]
    assert "chest: 102 cm" in body["answer"]
    assert "reference information only" in body["answer"]
    assert "not a fit recommendation" in body["disclaimer"].lower()


def test_concierge_never_invents_a_fit_score_or_recommended_size(client):
    test_client, _ = client
    response = test_client.post(
        "/concierge/ask",
        json={
            "question": "Why don't I have a fit score or recommended size?",
            "garment_id": "shirt-blue",
            "selected_size": "M",
        },
    )

    assert response.status_code == 200, response.text
    answer = response.json()["answer"].lower()
    assert "verified fit assessment is not available" in answer
    assert "insufficient data" in answer
    assert "not a fit recommendation" in answer
    assert "%" not in answer


def test_concierge_identifies_custom_garment_details_as_unverified(client):
    test_client, _ = client
    response = test_client.post(
        "/concierge/ask",
        json={
            "question": "Which sizes can I try?",
            "garment_title": "My Custom Overshirt",
            "style_tag": "relaxed",
            "available_sizes": ["S", "M", "L"],
            "selected_size": "M",
        },
    )

    assert response.status_code == 200, response.text
    answer = response.json()["answer"]
    assert "My Custom Overshirt lists these sizes: S, M, L." in answer
    assert "No manufacturer size chart was supplied" in answer
    assert "not a fit recommendation" in response.json()["disclaimer"].lower()


def test_concierge_answers_style_from_catalogue_without_encoding_artifacts(client):
    test_client, _ = client
    response = test_client.post(
        "/concierge/ask",
        json={"question": "What style is this?", "garment_id": "shirt-blue"},
    )

    assert response.status_code == 200, response.text
    answer = response.json()["answer"]
    assert 'style tag "everyday"' in answer
    assert chr(0xFFFD) not in answer


def test_concierge_ignores_a_selected_size_not_in_the_catalogue(client):
    test_client, _ = client
    response = test_client.post(
        "/concierge/ask",
        json={
            "question": "What size measurements are listed?",
            "garment_id": "shirt-blue",
            "selected_size": "XXL",
        },
    )

    assert response.status_code == 200, response.text
    answer = response.json()["answer"]
    assert "No available size is currently selected." in answer
    assert "chest: 102 cm" not in answer


def test_concierge_rejects_unknown_catalogue_garment(client):
    test_client, _ = client
    response = test_client.post(
        "/concierge/ask",
        json={"question": "What sizes are available?", "garment_id": "missing-shirt"},
    )

    assert response.status_code == 404
    assert response.json()["code"] == "GARMENT_NOT_FOUND"


def test_concierge_validates_question_length_and_requires_context(client):
    test_client, _ = client
    too_long = test_client.post(
        "/concierge/ask",
        json={"question": "x" * 501, "garment_id": "shirt-blue"},
    )
    no_context = test_client.post(
        "/concierge/ask",
        json={"question": "What can you tell me?"},
    )

    assert too_long.status_code == 422
    assert no_context.status_code == 422
    assert no_context.json()["code"] == "GARMENT_CONTEXT_REQUIRED"


def test_tryon_copies_session_upload_duration_into_job(client):
    test_client, connection = client
    session = create_session(test_client)
    session_id = __import__("uuid").UUID(session["session_id"])
    connection.sessions[session_id]["upload_ms"] = 123

    response = test_client.post(
        "/tryons",
        json={
            "session_id": session["session_id"],
            "garment_id": "shirt-blue",
            "garment_title": "Blue shirt",
            "consent": True,
            "idempotency_key": "session-upload-duration-001",
        },
    )

    assert response.status_code == 202, response.text
    assert next(iter(connection.jobs.values()))["upload_ms"] == 123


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
    assert conflict.json()["code"] == "IDEMPOTENCY_CONFLICT"


@pytest.mark.parametrize("invalid_key", ["short", "contains spaces", "x" * 129, "period.key"])
def test_rejects_provider_idempotency_keys_outside_clothsy_contract(client, invalid_key):
    test_client, _ = client
    session = create_session(test_client)
    payload = {
        "session_id": str(session["session_id"]),
        "garment_id": "garment-001",
        "garment_title": "The Everyday Tee",
        "consent": True,
        "idempotency_key": invalid_key,
    }
    response = test_client.post("/tryons", json=payload)
    assert response.status_code == 422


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


def test_catalogue_title_is_authoritative_in_mock_job(client):
    test_client, connection = client
    session = create_session(test_client)
    response = test_client.post(
        "/tryons",
        json={
            "session_id": session["session_id"],
            "garment_id": "shirt-blue",
            "garment_title": "Client-supplied spoof title",
            "consent": True,
            "idempotency_key": "job-authoritative-title-01",
        },
    )
    assert response.status_code == 202
    job = connection.jobs[uuid4()] if False else next(iter(connection.jobs.values()))
    assert job["garment_title"] == "Blue shirt"


def test_real_mode_without_key_fails_closed_without_mock_session(client, monkeypatch):
    test_client, connection = client
    monkeypatch.setattr(settings, "use_mock_clothsy", False)
    main.api.state.clothsy = None
    response = test_client.post(
        "/sessions",
        json={"person_image_base64": "ZmFrZQ==", "consent": True},
    )
    assert response.status_code == 503
    assert response.json()["code"] == "PROVIDER_NOT_CONFIGURED"
    assert connection.sessions == {}


def test_legacy_routes_preserve_old_shapes_without_fake_fit_score(client):
    test_client, connection = client
    session_response = test_client.post("/session", json={"person_image_base64": "ZmFrZQ=="})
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


def test_legacy_routes_are_disabled_in_real_mode(client, monkeypatch):
    test_client, _ = client
    monkeypatch.setattr(settings, "use_mock_clothsy", False)
    session_response = test_client.post("/session", json={"person_image_base64": "ZmFrZQ=="})
    assert session_response.status_code == 503
    assert session_response.json()["code"] == "LEGACY_ROUTE_DISABLED"
    tryon_response = test_client.post(
        "/tryon",
        json={"session_id": str(uuid4()), "garment_id": "shirt-blue", "consent": True},
    )
    assert tryon_response.status_code == 503
    assert tryon_response.json()["code"] == "LEGACY_ROUTE_DISABLED"


def test_real_session_upload_is_reused_from_24_hour_image_cache(client, monkeypatch):
    test_client, connection = client
    provider = FakeClothsy()
    main.api.state.clothsy = provider
    monkeypatch.setattr(settings, "use_mock_clothsy", False)
    payload = {"person_image_base64": "ZmFrZQ==", "consent": True}

    first = test_client.post("/sessions", json=payload)
    second = test_client.post("/sessions", json=payload)

    assert first.status_code == second.status_code == 201
    assert len(provider.upload_calls) == 1
    assert len(connection.sessions) == 2
    first_session = connection.sessions[next(iter(connection.sessions))]
    assert first_session["person_image_id"] == "provider-image-1"
    assert first_session["person_image_hash"]
    assert first_session["person_image_uploaded_at"] is not None
    assert first_session["person_image_expires_at"] > datetime.now(UTC)


def test_real_submission_uses_catalogue_title_provider_image_and_same_key(client, monkeypatch):
    test_client, connection = client
    session = create_session(test_client)
    provider = FakeClothsy()
    main.api.state.clothsy = provider
    monkeypatch.setattr(settings, "use_mock_clothsy", False)
    payload = {
        "session_id": session["session_id"],
        "garment_id": "shirt-blue",
        "garment_title": "untrusted client title",
        "consent": True,
        "idempotency_key": "stable-provider-job-key-01",
    }

    created = test_client.post("/tryons", json=payload)
    replay = test_client.post("/tryons", json=payload)

    assert created.status_code == replay.status_code == 202
    assert created.json()["tryon_id"] == replay.json()["tryon_id"]
    assert created.json()["provider_status"] == "processing"
    assert len(provider.create_calls) == 1
    assert provider.create_calls[0] == (
        connection.sessions[next(iter(connection.sessions))]["person_image_id"],
        "clothsy-shirt-1",
        "Blue shirt",
        True,
        "stable-provider-job-key-01",
    )
    job = next(iter(connection.jobs.values()))
    assert job["garment_title"] == "Blue shirt"
    assert job["provider_tryon_id"] == "provider-job-1"
    assert job["provider_submission_state"] == "submitted"
    assert job["provider_submission_attempts"] == 1


def test_ambiguous_provider_submission_recovers_with_same_key(client, monkeypatch):
    test_client, connection = client
    session = create_session(test_client)
    provider = FakeClothsy(create_errors=[ProviderTimeout("ambiguous timeout")])
    main.api.state.clothsy = provider
    monkeypatch.setattr(settings, "use_mock_clothsy", False)
    payload = {
        "session_id": session["session_id"],
        "garment_id": "shirt-blue",
        "garment_title": "Blue shirt",
        "consent": True,
        "idempotency_key": "recover-provider-job-key",
    }

    first = test_client.post("/tryons", json=payload)
    job = next(iter(connection.jobs.values()))
    assert first.status_code == 202
    assert first.json()["provider_status"] == "submission_unknown"
    assert job["provider_submission_state"] == "unknown"
    assert job["provider_tryon_id"] is None

    second = test_client.post("/tryons", json=payload)
    assert second.status_code == 202
    assert second.json()["tryon_id"] == first.json()["tryon_id"]
    assert second.json()["provider_status"] == "processing"
    assert len(connection.jobs) == 1
    assert [call[-1] for call in provider.create_calls] == [
        "recover-provider-job-key",
        "recover-provider-job-key",
    ]
    assert job["provider_submission_state"] == "submitted"


def test_provider_rejection_is_persisted_as_failed_not_mock_success(client, monkeypatch):
    test_client, connection = client
    session = create_session(test_client)
    provider = FakeClothsy(
        create_errors=[ProviderRejected("invalid provider request", status_code=400)]
    )
    main.api.state.clothsy = provider
    monkeypatch.setattr(settings, "use_mock_clothsy", False)
    response = test_client.post(
        "/tryons",
        json={
            "session_id": session["session_id"],
            "garment_id": "shirt-blue",
            "garment_title": "Blue shirt",
            "consent": True,
            "idempotency_key": "provider-rejection-key",
        },
    )
    assert response.status_code == 502
    assert response.json()["code"] == "PROVIDER_REJECTED"
    job = next(iter(connection.jobs.values()))
    assert job["status"] == "failed"
    assert job["provider_status"] == "failed"
    assert job["provider_submission_state"] == "failed"
    assert job["result_url"] is None


def test_real_poll_normalizes_provider_terminal_status(client, monkeypatch):
    test_client, _connection = client
    session = create_session(test_client)
    provider = FakeClothsy()
    main.api.state.clothsy = provider
    monkeypatch.setattr(settings, "use_mock_clothsy", False)
    created = test_client.post(
        "/tryons",
        json={
            "session_id": session["session_id"],
            "garment_id": "shirt-blue",
            "garment_title": "Blue shirt",
            "consent": True,
            "idempotency_key": "provider-poll-key",
        },
    )
    assert created.status_code == 202

    polled = test_client.get(created.json()["status_url"])
    assert polled.status_code == 200
    assert polled.json()["status"] == "completed"
    assert polled.json()["result_url"] == "https://provider.example/result.webp"
    assert polled.json()["fit"]["status"] == "insufficient_data"
    assert polled.json()["fit"]["overall_score"] is None
    assert provider.poll_calls == ["provider-job-1"]


def test_real_mode_refuses_missing_or_expired_garment_provider_image(client, monkeypatch):
    test_client, connection = client
    session = create_session(test_client)
    provider = FakeClothsy()
    main.api.state.clothsy = provider
    monkeypatch.setattr(settings, "use_mock_clothsy", False)
    connection.garments["shirt-blue"]["provider_image_expires_at"] = datetime.now(UTC)

    response = test_client.post(
        "/tryons",
        json={
            "session_id": session["session_id"],
            "garment_id": "shirt-blue",
            "garment_title": "Blue shirt",
            "consent": True,
            "idempotency_key": "expired-garment-image-key",
        },
    )
    assert response.status_code == 503
    assert response.json()["code"] == "GARMENT_IMAGE_NOT_READY"
    assert connection.jobs == {}
    assert provider.create_calls == []


def test_stale_submitting_state_is_recovered_after_process_crash(client, monkeypatch):
    test_client, connection = client
    session = create_session(test_client)
    provider = FakeClothsy()
    main.api.state.clothsy = provider
    monkeypatch.setattr(settings, "use_mock_clothsy", False)
    payload = {
        "session_id": session["session_id"],
        "garment_id": "shirt-blue",
        "garment_title": "Blue shirt",
        "consent": True,
        "idempotency_key": "stale-submission-recovery-key",
    }

    first = test_client.post("/tryons", json=payload)
    assert first.status_code == 202
    job = next(iter(connection.jobs.values()))
    assert job["provider_submission_state"] == "submitted"

    # Simulate a worker crash after state was set to submitting but before the
    # provider response could be persisted.
    job["provider_tryon_id"] = None
    job["provider_submission_state"] = "submitting"
    job["provider_status"] = "queued"
    job["status"] = "queued"
    job["updated_at"] = datetime.now(UTC) - timedelta(minutes=3)
    provider.create_calls.clear()

    recovered = test_client.post("/tryons", json=payload)
    assert recovered.status_code == 202
    assert recovered.json()["tryon_id"] == first.json()["tryon_id"]
    assert recovered.json()["provider_status"] == "processing"
    assert len(connection.jobs) == 1
    assert len(provider.create_calls) == 1
    assert provider.create_calls[0][-1] == "stale-submission-recovery-key"
    assert job["provider_submission_state"] == "submitted"
    assert job["provider_submission_attempts"] == 2


def test_demo_tryon_creates_one_consent_gated_mock_job(client):
    test_client, connection = client
    response = test_client.post("/demo/tryon")
    assert response.status_code == 202, response.text
    body = response.json()
    session_id = __import__("uuid").UUID(body["session_id"])
    tryon_id = __import__("uuid").UUID(body["tryon_id"])
    assert connection.sessions[session_id]["consent"] is True
    assert len(connection.jobs) == 1
    job = connection.jobs[tryon_id]
    assert job["garment_id"] == "garment-001"
    assert job["idempotency_key"].startswith("demo-")


def test_demo_tryon_is_disabled_outside_mock_mode(client, monkeypatch):
    test_client, connection = client
    monkeypatch.setattr(settings, "use_mock_clothsy", False)
    response = test_client.post("/demo/tryon")
    assert response.status_code == 503
    assert connection.sessions == {}
    assert connection.jobs == {}


def test_b1_mock_completion_uses_configured_result_url(client, monkeypatch):
    test_client, connection = client
    result_url = "https://digital-fitting-room.vercel.app/editorial/mock-tryon-result.webp"
    monkeypatch.setattr(settings, "mock_result_url", result_url)
    session = create_session(test_client)
    created = test_client.post(
        "/tryons",
        json={
            "session_id": session["session_id"],
            "garment_id": "shirt-blue",
            "garment_title": "Blue shirt",
            "consent": True,
            "idempotency_key": "mock-result-url-test-01",
        },
    ).json()
    job_id = __import__("uuid").UUID(created["tryon_id"])
    connection.jobs[job_id]["created_at"] = datetime.now(UTC) - timedelta(seconds=10)
    result = test_client.get(f"/tryons/{job_id}")
    assert result.status_code == 200
    assert result.json()["status"] == "completed"
    assert result.json()["result_url"] == result_url


def test_legacy_completion_uses_configured_result_url(client, monkeypatch):
    test_client, connection = client
    result_url = "https://assets.example/mock.webp"
    monkeypatch.setattr(settings, "mock_result_url", result_url)
    session = create_session(test_client)
    test_client.post(
        "/tryon",
        json={"session_id": session["session_id"], "garment_id": "shirt-blue"},
    )
    job = next(iter(connection.jobs.values()))
    job["created_at"] = datetime.now(UTC) - timedelta(seconds=10)
    result = test_client.get(f"/tryon/{session['session_id']}/status")
    assert result.status_code == 200
    assert result.json()["status"] == "done"
    assert result.json()["result_url"] == result_url
