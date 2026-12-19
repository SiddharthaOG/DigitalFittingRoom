from __future__ import annotations

import argparse
import asyncio
import base64
import json
import sys
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any
from uuid import uuid4

import asyncpg
import httpx

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.clothsy import ClothsyClient
from app.config import settings


class TimingTransport(httpx.AsyncBaseTransport):
    """Wrap an async transport and retain HTTP status/timing without logging secrets."""

    def __init__(self, inner: httpx.AsyncBaseTransport) -> None:
        self.inner = inner
        self.events: list[dict[str, Any]] = []

    async def handle_async_request(self, request: httpx.Request) -> httpx.Response:
        started = time.perf_counter()
        response = await self.inner.handle_async_request(request)
        self.events.append(
            {
                "method": request.method,
                "path": request.url.path,
                "status": response.status_code,
                "elapsed_ms": round((time.perf_counter() - started) * 1000),
            }
        )
        return response

    async def aclose(self) -> None:
        await self.inner.aclose()


async def run_sandbox_flow(
    client: ClothsyClient,
    garment: dict[str, Any],
    person_image_base64: str,
    *,
    timeout_seconds: float = 60.0,
    poll_interval_seconds: float = 2.0,
) -> dict[str, Any]:
    if not garment.get("provider_image_id"):
        raise RuntimeError(
            "Selected catalogue garment has no provider_image_id; provision it first"
        )
    if not garment.get("title"):
        raise RuntimeError("Catalogue garment title is missing")

    started = time.perf_counter()
    upload_started = time.perf_counter()
    person_image_id, _person_image_expires_at = await client.upload_image(
        person_image_base64, "person"
    )
    upload_ms = round((time.perf_counter() - upload_started) * 1000)

    idempotency_key = str(uuid4())
    tryon_started = time.perf_counter()
    provider_tryon_id = await client.create_tryon(
        person_image_id,
        garment["provider_image_id"],
        garment["title"],
        consent=True,
        idempotency_key=idempotency_key,
    )
    tryon_ms = round((time.perf_counter() - tryon_started) * 1000)

    deadline = time.monotonic() + min(max(timeout_seconds, 1.0), 60.0)
    poll_ms = 0
    status = "queued"
    result_url = None
    while time.monotonic() < deadline:
        poll_started = time.perf_counter()
        result = await client.get_tryon(provider_tryon_id)
        poll_ms += round((time.perf_counter() - poll_started) * 1000)
        status = result["status"]
        result_url = result.get("result_url")
        if status in {"completed", "failed", "timed_out"}:
            break
        await asyncio.sleep(min(poll_interval_seconds, max(0.0, deadline - time.monotonic())))
    else:
        status = "poll_timeout"

    return {
        "provider_tryon_id": provider_tryon_id,
        "status": status,
        "result_url": result_url,
        "upload_ms": upload_ms,
        "tryon_ms": tryon_ms,
        "poll_ms": poll_ms,
        "end_to_end_ms": round((time.perf_counter() - started) * 1000),
    }


async def load_garment() -> dict[str, Any]:
    if not settings.database_url:
        raise RuntimeError("DATABASE_URL is required")
    pool = await asyncpg.create_pool(
        dsn=settings.database_url, ssl="require", min_size=1, max_size=1
    )
    try:
        async with pool.acquire() as connection:
            row = await connection.fetchrow(
                """SELECT garment_id,title,provider_image_id,provider_image_expires_at
                   FROM garments WHERE garment_id='garment-001' AND active=TRUE"""
            )
        if row is None:
            raise RuntimeError("garment-001 is missing or inactive")
        if row["provider_image_expires_at"] is None:
            raise RuntimeError("garment-001 provider image expiry is missing")
        if row["provider_image_expires_at"] <= datetime.now(timezone.utc) + timedelta(minutes=5):
            raise RuntimeError("garment-001 provider image reference is expired or near expiry")
        return dict(row)
    finally:
        await pool.close()


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Run exactly one explicitly authorized Clothsy sandbox try-on."
    )
    parser.add_argument(
        "--sandbox",
        action="store_true",
        help="required explicit acknowledgement before real sandbox requests",
    )
    parser.add_argument(
        "--fixture",
        type=Path,
        required=True,
        help="approved synthetic adult JPEG/PNG; the bundled 1x1 test fixture is not a real photo",
    )
    args = parser.parse_args()
    if not args.sandbox:
        parser.error("--sandbox is required; without it this script will not contact Clothsy")
    if not settings.clothsy_api_key or not settings.clothsy_base_url:
        parser.error("CLOTHSY_API_KEY and verified sandbox CLOTHSY_BASE_URL are required")
    if not args.fixture.is_file():
        parser.error(f"Synthetic test fixture not found: {args.fixture}")

    async def execute() -> None:
        garment = await load_garment()
        fixture_bytes = args.fixture.read_bytes()
        if not fixture_bytes or len(fixture_bytes) > 4 * 1024 * 1024:
            raise RuntimeError("Sandbox fixture is empty or exceeds Clothsy's 4 MB limit")
        if not (
            fixture_bytes.startswith(b"\x89PNG\r\n\x1a\n") or fixture_bytes.startswith(b"\xff\xd8")
        ):
            raise RuntimeError("Sandbox fixture must be a JPEG or PNG")
        transport = TimingTransport(httpx.AsyncHTTPTransport(retries=0))
        client = ClothsyClient(
            settings.clothsy_api_key,
            settings.clothsy_base_url,
            transport=transport,
            connect_timeout=settings.provider_connect_timeout_seconds,
            read_timeout=settings.provider_read_timeout_seconds,
            write_timeout=settings.provider_write_timeout_seconds,
            pool_timeout=settings.provider_pool_timeout_seconds,
            max_attempts=settings.provider_max_attempts,
            max_elapsed_seconds=settings.provider_max_elapsed_seconds,
        )
        try:
            result = await run_sandbox_flow(
                client,
                garment,
                base64.b64encode(fixture_bytes).decode("ascii"),
                timeout_seconds=60.0,
            )
            print(json.dumps({"requests": transport.events, "result": result}, indent=2))
            if result["status"] != "completed":
                raise SystemExit(f"Sandbox try-on did not complete: {result['status']}")
        finally:
            await client.aclose()

    asyncio.run(execute())


if __name__ == "__main__":
    main()
