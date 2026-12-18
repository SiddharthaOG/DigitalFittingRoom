from __future__ import annotations

import asyncio
import base64
import hashlib
import ipaddress
import socket
import time
from datetime import datetime, timedelta, timezone
from typing import Any
from urllib.parse import urlsplit

import asyncpg
import httpx

from app.config import settings
from app.image_validation import decode_image


class GarmentImageError(ValueError):
    pass


async def _download_public_image(url: str) -> bytes:
    parsed = urlsplit(url)
    if parsed.scheme != "https" or not parsed.hostname or parsed.username or parsed.password:
        raise GarmentImageError("Catalogue image URLs must be public HTTPS URLs")
    host = parsed.hostname.lower()
    if host in {"localhost"} or host.endswith((".local", ".internal", ".test")):
        raise GarmentImageError("Private catalogue image hosts are not allowed")
    try:
        addresses = await asyncio.get_running_loop().getaddrinfo(
            host, parsed.port or 443, type=socket.SOCK_STREAM
        )
    except OSError as exc:
        raise GarmentImageError("Catalogue image host could not be resolved") from exc
    for address in addresses:
        ip = ipaddress.ip_address(address[4][0])
        if not ip.is_global:
            raise GarmentImageError("Catalogue image host resolves to a non-public address")

    async with httpx.AsyncClient(timeout=httpx.Timeout(10.0), follow_redirects=False) as client:
        response = await client.get(url)
    if response.status_code != 200:
        raise GarmentImageError("Catalogue image could not be downloaded")
    content_type = response.headers.get("content-type", "").split(";")[0].lower()
    if content_type not in {"image/png", "image/jpeg", "image/webp"}:
        raise GarmentImageError("Catalogue image must be PNG, JPEG, or WebP")
    if len(response.content) > settings.image_max_bytes:
        raise GarmentImageError("Catalogue image exceeds the configured size limit")
    try:
        decode_image(base64.b64encode(response.content).decode("ascii"), settings.image_max_bytes)
    except ValueError as exc:
        raise GarmentImageError("Catalogue image content is invalid") from exc
    return response.content


async def get_or_upload_garment_image(
    pool: asyncpg.Pool,
    provider: Any,
    garment: asyncpg.Record,
) -> tuple[str, int]:
    now = datetime.now(timezone.utc)
    if (
        garment["clothsy_image_id"]
        and garment["provider_image_expires_at"] is not None
        and garment["provider_image_expires_at"] > now + timedelta(minutes=5)
    ):
        return garment["clothsy_image_id"], 0

    started = time.perf_counter()
    image_bytes = await _download_public_image(garment["image_url"])
    image_hash = hashlib.sha256(image_bytes).hexdigest()
    async with pool.acquire() as connection:
        cached = await connection.fetchrow(
            """
            SELECT provider_image_id FROM provider_images
            WHERE kind = 'garment' AND image_hash = $1 AND expires_at > NOW()
            """,
            image_hash,
        )
    if cached is not None:
        image_id = cached["provider_image_id"]
    else:
        image_id = await provider.upload_image(
            base64.b64encode(image_bytes).decode("ascii"), "garment"
        )
    expires_at = datetime.now(timezone.utc) + timedelta(hours=settings.provider_image_ttl_hours)
    async with pool.acquire() as connection:
        async with connection.transaction():
            await connection.execute(
                """
                INSERT INTO provider_images (kind, image_hash, provider_image_id, expires_at)
                VALUES ('garment', $1, $2, $3)
                ON CONFLICT (kind, image_hash) DO UPDATE
                SET provider_image_id = EXCLUDED.provider_image_id,
                    expires_at = EXCLUDED.expires_at,
                    created_at = NOW()
                """,
                image_hash,
                image_id,
                expires_at,
            )
            await connection.execute(
                """
                UPDATE garments SET clothsy_image_id = $2, provider_image_expires_at = $3,
                    updated_at = NOW() WHERE id = $1
                """,
                garment["id"],
                image_id,
                expires_at,
            )
    return image_id, int((time.perf_counter() - started) * 1000)
