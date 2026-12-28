from __future__ import annotations

import json
from contextlib import asynccontextmanager
from datetime import UTC, datetime, timedelta
from io import BytesIO
from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app import main, routes
from app.config import settings


class Acquire:
    def __init__(self, connection):
        self.connection = connection

    async def __aenter__(self):
        return self.connection

    async def __aexit__(self, *_args):
        return None


class Pool:
    def __init__(self, connection):
        self.connection = connection

    def acquire(self):
        return Acquire(self.connection)


class GarmentMemoryConnection:
    def __init__(self):
        self.sessions = {}
        self.session_garments = {}
        self.garments_by_key = {}
        self.provider_image_cache = {}
        self.jobs = {}
        self.idempotency = {}

    async def fetchrow(self, query, *args):
        compact = " ".join(query.lower().split())

        if "insert into sessions" in compact:
            image_id, expires_at, image_hash, uploaded_at, provider_expires_at, upload_ms = args
            session_id = uuid4()
            row = {
                "id": session_id,
                "person_image_id": image_id,
                "consent": True,
                "expires_at": expires_at,
                "person_image_hash": image_hash,
                "person_image_uploaded_at": uploaded_at,
                "person_image_expires_at": provider_expires_at,
                "upload_ms": upload_ms,
            }
            self.sessions[session_id] = row
            return {"id": session_id, "expires_at": expires_at}

        if "from sessions" in compact and "where id = $1" in compact:
            row = self.sessions.get(args[0])
            return dict(row) if row else None

        if "select provider_image_id, uploaded_at, expires_at from provider_image_cache" in compact:
            kind = "garment" if "image_kind = 'garment'" in compact else "person"
            cached = self.provider_image_cache.get((kind, args[0]))
            if cached and cached["expires_at"] > datetime.now(UTC) + timedelta(minutes=5):
                return dict(cached)
            return None

        if (
            "from session_garments" in compact
            and "where session_id = $1 and image_hash = $2 and title = $3" in compact
        ):
            key = (args[0], args[1], args[2])
            row = self.garments_by_key.get(key)
            if row and row["provider_image_expires_at"] > args[3]:
                return dict(row)
            return None

        if "insert into session_garments" in compact:
            (
                session_id,
                title,
                brand,
                category,
                style_tag,
                sizes,
                size_chart,
                image_hash,
                provider_image_id,
                uploaded_at,
                expires_at,
            ) = args
            key = (session_id, image_hash, title)
            row = self.garments_by_key.get(key)
            if row is None:
                row = {
                    "id": uuid4(),
                    "session_id": session_id,
                    "title": title,
                    "created_at": datetime.now(UTC),
                }
                self.garments_by_key[key] = row
            row.update(
                {
                    "brand": brand,
                    "category": category,
                    "style_tag": style_tag,
                    "sizes": list(sizes),
                    "size_chart": json.loads(size_chart),
                    "image_hash": image_hash,
                    "provider_image_id": provider_image_id,
                    "provider_image_uploaded_at": uploaded_at,
                    "provider_image_expires_at": expires_at,
                }
            )
            self.session_garments[row["id"]] = row
            return dict(row)

        if "update session_garments" in compact:
            (
                garment_id,
                session_id,
                brand,
                category,
                style_tag,
                sizes,
                size_chart,
            ) = args
            row = self.session_garments.get(garment_id)
            if row is None or row["session_id"] != session_id:
                return None
            row.update(
                {
                    "brand": brand,
                    "category": category,
                    "style_tag": style_tag,
                    "sizes": list(sizes),
                    "size_chart": json.loads(size_chart),
                }
            )
            return dict(row)

        if (
            "select id, session_id, title, sizes, provider_image_id" in compact
            and "from session_garments" in compact
        ):
            row = self.session_garments.get(args[0])
            return dict(row) if row else None

        if (
            "select id, request_fingerprint, provider_tryon_id" in compact
            and "from tryon_results" in compact
        ):
            job_id = self.idempotency.get(args[0])
            return dict(self.jobs[job_id]) if job_id else None

        if "insert into tryon_results" in compact and "returning id" in compact:
            (
                session_id,
                garment_id,
                session_garment_id,
                selected_size,
                title,
                provider_id,
                idempotency_key,
                fingerprint,
                db_status,
                fit_payload,
                provider_status,
                submission_state,
                attempts,
                submitted_at,
                upload_ms,
            ) = args
            row = {
                "id": uuid4(),
                "session_id": session_id,
                "garment_id": garment_id,
                "session_garment_id": session_garment_id,
                "selected_size": selected_size,
                "garment_title": title,
                "provider_tryon_id": provider_id,
                "idempotency_key": idempotency_key,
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
            self.jobs[row["id"]] = row
            self.idempotency[idempotency_key] = row["id"]
            return dict(row)

        if (
            "update tryon_results" in compact
            and "provider_submission_state = 'submitting'" in compact
        ):
            row = self.jobs.get(args[0])
            if row is None or row["provider_tryon_id"] is not None:
                return None
            if row["provider_submission_state"] not in {"pending", "unknown"}:
                return None
            if row["provider_submission_attempts"] >= args[1]:
                return None
            row["provider_submission_state"] = "submitting"
            row["provider_submission_attempts"] += 1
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

        if (
            "select id, provider_tryon_id, provider_status" in compact
            and "from tryon_results" in compact
        ):
            row = self.jobs.get(args[0])
            return dict(row) if row else None

        raise AssertionError(f"Unexpected fetchrow SQL: {query}")

    async def execute(self, query, *args):
        compact = " ".join(query.lower().split())

        if "insert into provider_image_cache" in compact:
            image_hash, image_id, uploaded_at, expires_at = args
            kind = "garment" if "values ('garment'" in compact else "person"
            self.provider_image_cache[(kind, image_hash)] = {
                "provider_image_id": image_id,
                "uploaded_at": uploaded_at,
                "expires_at": expires_at,
            }
            return "INSERT 0 1"

        if "update tryon_results" in compact and "provider_tryon_id = $2" in compact:
            row = self.jobs.get(args[0])
            if row is not None:
                row.update(
                    {
                        "provider_tryon_id": args[1],
                        "provider_status": "processing",
                        "provider_submission_state": "submitted",
                        "provider_submitted_at": datetime.now(UTC),
                        "status": "processing",
                        "tryon_ms": args[2],
                        "last_error_code": None,
                    }
                )
            return "UPDATE 1"

        raise AssertionError(f"Unexpected execute SQL: {query}")

    async def fetch(self, query, *args):
        compact = " ".join(query.lower().split())
        if "from session_garments" in compact:
            session_id = args[0]
            return [
                dict(row)
                for row in self.session_garments.values()
                if row["session_id"] == session_id
            ]
        raise AssertionError(f"Unexpected fetch SQL: {query}")


class FakeClothsy:
    def __init__(self):
        self.upload_calls = []
        self.create_calls = []

    async def upload_image(self, image_base64, kind, *, correlation_id=None):
        provider_id = f"clothsy-{kind}-{len(self.upload_calls) + 1}"
        self.upload_calls.append(
            {
                "image_base64": image_base64,
                "kind": kind,
                "correlation_id": correlation_id,
                "provider_image_id": provider_id,
            }
        )
        return provider_id, datetime.now(UTC) + timedelta(hours=24)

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
        call = {
            "person_image_id": person_image_id,
            "garment_image_id": garment_image_id,
            "garment_title": garment_title,
            "consent": consent,
            "idempotency_key": idempotency_key,
            "correlation_id": correlation_id,
        }
        self.create_calls.append(call)
        return "clothsy-job-123"


@pytest.fixture
def harness(monkeypatch):
    @asynccontextmanager
    async def no_lifespan(_app):
        yield

    monkeypatch.setattr(main.api.router, "lifespan_context", no_lifespan)
    monkeypatch.setattr(settings, "use_mock_clothsy", True)
    monkeypatch.setattr(settings, "image_max_bytes", 4 * 1024 * 1024)
    connection = GarmentMemoryConnection()
    monkeypatch.setattr(routes, "get_pool", lambda: Pool(connection))
    main.api.state.clothsy = None
    with TestClient(main.app) as client:
        yield client, connection


def image_bytes(image_format="JPEG"):
    image = Image.new("RGB", (12, 16), (120, 60, 30))
    output = BytesIO()
    image.save(output, format=image_format)
    return output.getvalue()


def create_person_session(client):
    response = client.post(
        "/sessions",
        json={"person_image_base64": "ZmFrZQ==", "consent": True},
    )
    assert response.status_code == 201, response.text
    return response.json()["session_id"]


def upload_garment(
    client, session_id, payload=None, filename="shirt.jpg", content_type="image/jpeg", **fields
):
    data = {"title": "My Uploaded Shirt", "sizes": json.dumps(["S", "M", "L"]), **fields}
    files = {"file": (filename, payload if payload is not None else image_bytes(), content_type)}
    return client.post(f"/sessions/{session_id}/garments", data=data, files=files)


def test_custom_garment_upload_is_session_scoped_and_hidden_from_public_response(harness):
    client, connection = harness
    session_id = create_person_session(client)

    response = upload_garment(
        client,
        session_id,
        brand="Example",
        category="tops",
        style_tag="casual",
    )

    assert response.status_code == 201, response.text
    body = response.json()
    assert body["session_id"] == str(session_id)
    assert body["title"] == "My Uploaded Shirt"
    assert body["sizes"] == ["S", "M", "L"]
    assert "provider_image_id" not in body

    stored = connection.session_garments[UUID(body["session_garment_id"])]
    assert stored["session_id"] == UUID(session_id)
    assert stored["provider_image_id"].startswith("mock-garment-")
    assert len(stored["image_hash"]) == 64

    listed = client.get(f"/sessions/{session_id}/garments")
    assert listed.status_code == 200, listed.text
    assert listed.json()[0]["session_garment_id"] == body["session_garment_id"]
    assert "provider_image_id" not in listed.text


@pytest.mark.parametrize(
    ("payload", "filename", "content_type", "expected_code", "expected_status"),
    [
        (b"", "empty.jpg", "image/jpeg", "INVALID_IMAGE", 422),
        (b"not an image", "bad.jpg", "image/jpeg", "INVALID_IMAGE", 422),
        (b"\x89PNG\r\n\x1a\ncorrupt", "broken.png", "image/png", "INVALID_IMAGE", 422),
        (image_bytes("JPEG"), "wrong.png", "image/jpeg", "IMAGE_EXTENSION_MISMATCH", 422),
        (image_bytes("JPEG"), "wrong.jpg", "image/png", "IMAGE_MIME_MISMATCH", 422),
        (image_bytes("JPEG"), "photo.gif", "image/jpeg", "IMAGE_EXTENSION_MISMATCH", 422),
        (b"x" * (4 * 1024 * 1024 + 1), "large.jpg", "image/jpeg", "IMAGE_TOO_LARGE", 413),
    ],
    ids=[
        "empty",
        "invalid-bytes",
        "corrupt-png",
        "extension-mismatch",
        "mime-mismatch",
        "unsupported-extension",
        "over-4mb",
    ],
)
def test_custom_garment_upload_rejects_invalid_images(
    harness, payload, filename, content_type, expected_code, expected_status
):
    client, _ = harness
    session_id = create_person_session(client)
    response = upload_garment(
        client,
        session_id,
        payload=payload,
        filename=filename,
        content_type=content_type,
    )
    assert response.status_code == expected_status
    assert response.json()["code"] == expected_code


def test_reuploading_same_garment_updates_metadata_without_duplicate_record(harness):
    client, connection = harness
    session_id = create_person_session(client)
    payload = image_bytes()

    first = upload_garment(
        client,
        session_id,
        payload=payload,
        brand="Old Brand",
        sizes=json.dumps(["S", "M"]),
    )
    second = upload_garment(
        client,
        session_id,
        payload=payload,
        brand="New Brand",
        sizes=json.dumps(["S", "L"]),
    )

    assert first.status_code == 201, first.text
    assert second.status_code == 201, second.text
    assert second.json()["session_garment_id"] == first.json()["session_garment_id"]
    assert len(connection.session_garments) == 1
    stored = connection.session_garments[UUID(second.json()["session_garment_id"])]
    assert stored["brand"] == "New Brand"
    assert stored["sizes"] == ["S", "L"]


def test_custom_garment_upload_rejects_overlong_metadata(harness):
    client, _ = harness
    session_id = create_person_session(client)
    response = upload_garment(client, session_id, brand="x" * 121)
    assert response.status_code == 422
    assert response.json()["code"] == "GARMENT_BRAND_INVALID"


def test_custom_garment_upload_rejects_unknown_or_unconsented_session(harness):
    client, connection = harness
    unknown = uuid4()
    response = upload_garment(client, unknown)
    assert response.status_code == 404
    assert response.json()["code"] == "SESSION_NOT_FOUND"

    unconsented_id = uuid4()
    connection.sessions[unconsented_id] = {
        "id": unconsented_id,
        "person_image_id": "not-uploaded",
        "consent": False,
        "expires_at": datetime.now(UTC) + timedelta(hours=1),
        "person_image_expires_at": None,
        "upload_ms": None,
    }
    response = upload_garment(client, unconsented_id)
    assert response.status_code == 403
    assert response.json()["code"] == "CONSENT_REQUIRED"


def test_custom_garment_upload_rejects_expired_session(harness):
    client, connection = harness
    session_id = uuid4()
    connection.sessions[session_id] = {
        "id": session_id,
        "person_image_id": "old-person-image",
        "consent": True,
        "expires_at": datetime.now(UTC) - timedelta(seconds=1),
        "person_image_expires_at": datetime.now(UTC) + timedelta(hours=1),
        "upload_ms": 0,
    }
    response = upload_garment(client, session_id)
    assert response.status_code == 410
    assert response.json()["code"] == "SESSION_EXPIRED"


def test_tryon_rejects_custom_garment_without_selected_size(harness):
    client, _ = harness
    session_id = create_person_session(client)
    uploaded = upload_garment(client, session_id)
    session_garment_id = uploaded.json()["session_garment_id"]

    response = client.post(
        "/tryons",
        json={
            "session_id": str(session_id),
            "session_garment_id": session_garment_id,
            "consent": True,
            "idempotency_key": "missing-custom-size-1",
        },
    )
    assert response.status_code == 422
    assert response.json()["code"] == "INVALID_GARMENT_SIZE"


def test_tryon_accepts_custom_garment_and_persists_exclusive_source(harness):
    client, connection = harness
    session_id = create_person_session(client)
    uploaded = upload_garment(client, session_id)
    assert uploaded.status_code == 201, uploaded.text
    session_garment_id = uploaded.json()["session_garment_id"]

    response = client.post(
        "/tryons",
        json={
            "session_id": str(session_id),
            "session_garment_id": session_garment_id,
            "selected_size": "M",
            "garment_title": "My Uploaded Shirt",
            "consent": True,
            "idempotency_key": "custom-garment-tryon-1",
        },
    )
    assert response.status_code == 202, response.text

    job = connection.jobs[UUID(response.json()["tryon_id"])]
    assert job["garment_id"] is None
    assert str(job["session_garment_id"]) == session_garment_id
    assert job["selected_size"] == "M"
    assert job["garment_title"] == "My Uploaded Shirt"


def test_tryon_rejects_a_size_not_offered_by_the_custom_garment(harness):
    client, _ = harness
    session_id = create_person_session(client)
    uploaded = upload_garment(client, session_id)
    session_garment_id = uploaded.json()["session_garment_id"]

    response = client.post(
        "/tryons",
        json={
            "session_id": str(session_id),
            "session_garment_id": session_garment_id,
            "selected_size": "XXL",
            "consent": True,
            "idempotency_key": "invalid-custom-size-1",
        },
    )
    assert response.status_code == 422
    assert response.json()["code"] == "INVALID_GARMENT_SIZE"


def test_tryon_rejects_custom_garment_from_another_session(harness):
    client, _ = harness
    session_a = create_person_session(client)
    session_b = create_person_session(client)
    uploaded = upload_garment(client, session_a)
    session_garment_id = uploaded.json()["session_garment_id"]

    response = client.post(
        "/tryons",
        json={
            "session_id": str(session_b),
            "session_garment_id": session_garment_id,
            "consent": True,
            "idempotency_key": "cross-session-key-1",
        },
    )
    assert response.status_code == 403
    assert response.json()["code"] == "GARMENT_SESSION_MISMATCH"


@pytest.mark.parametrize(
    "garment_fields",
    [
        {},
        {"garment_id": "garment-001", "session_garment_id": str(uuid4())},
    ],
)
def test_tryon_requires_exactly_one_garment_source(harness, garment_fields):
    client, _ = harness
    session_id = create_person_session(client)
    response = client.post(
        "/tryons",
        json={
            "session_id": str(session_id),
            "consent": True,
            "idempotency_key": "single-source-key-1",
            **garment_fields,
        },
    )
    assert response.status_code == 422


def test_real_custom_garment_provider_id_is_used_in_tryon(monkeypatch):
    @asynccontextmanager
    async def no_lifespan(_app):
        yield

    monkeypatch.setattr(main.api.router, "lifespan_context", no_lifespan)
    monkeypatch.setattr(settings, "use_mock_clothsy", False)
    monkeypatch.setattr(settings, "provider_image_expiry_safety_seconds", 300)
    connection = GarmentMemoryConnection()
    provider = FakeClothsy()
    monkeypatch.setattr(routes, "get_pool", lambda: Pool(connection))
    main.api.state.clothsy = provider

    with TestClient(main.app) as client:
        session_response = client.post(
            "/sessions",
            json={"person_image_base64": "ZmFrZQ==", "consent": True},
        )
        assert session_response.status_code == 201, session_response.text
        session_id = session_response.json()["session_id"]

        upload_response = upload_garment(client, session_id)
        assert upload_response.status_code == 201, upload_response.text
        custom_id = upload_response.json()["session_garment_id"]

        tryon_response = client.post(
            "/tryons",
            json={
                "session_id": session_id,
                "session_garment_id": custom_id,
                "selected_size": "M",
                "garment_title": "Untrusted title is ignored",
                "consent": True,
                "idempotency_key": "real-custom-garment-key",
            },
        )
        assert tryon_response.status_code == 202, tryon_response.text

    assert [call["kind"] for call in provider.upload_calls] == ["person", "garment"]
    uploaded_garment_provider_id = provider.upload_calls[1]["provider_image_id"]
    create_call = provider.create_calls[0]
    assert create_call["person_image_id"] == provider.upload_calls[0]["provider_image_id"]
    assert create_call["garment_image_id"] == uploaded_garment_provider_id
    assert create_call["garment_title"] == "My Uploaded Shirt"
    assert create_call["consent"] is True
    assert create_call["idempotency_key"] == "real-custom-garment-key"
    assert create_call["correlation_id"]
    tryon_id = UUID(tryon_response.json()["tryon_id"])
    assert connection.jobs[tryon_id]["provider_tryon_id"] == "clothsy-job-123"
    assert connection.jobs[tryon_id]["selected_size"] == "M"
