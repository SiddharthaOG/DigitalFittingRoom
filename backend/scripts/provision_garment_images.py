from __future__ import annotations

import argparse
import asyncio
import base64
import hashlib
import io
import json
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

import asyncpg
import httpx
from PIL import Image, UnidentifiedImageError

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.clothsy import ClothsyClient
from app.config import settings

GARMENT_IDS = ("garment-001", "garment-002")
MAX_IMAGE_BYTES = 4 * 1024 * 1024


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _normalize_clothsy_image(image_bytes: bytes) -> bytes:
    """Keep JPEG/PNG as-is and convert WebP catalogue assets to PNG."""
    try:
        with Image.open(io.BytesIO(image_bytes)) as image:
            image.verify()
        with Image.open(io.BytesIO(image_bytes)) as image:
            image_format = image.format
            if image_format in {"JPEG", "PNG"}:
                normalized = image_bytes
            elif image_format == "WEBP":
                has_alpha = "A" in image.getbands() or "transparency" in image.info
                converted = image.convert("RGBA" if has_alpha else "RGB")
                output = io.BytesIO()
                converted.save(output, format="PNG", optimize=True)
                normalized = output.getvalue()
            else:
                raise ValueError("Clothsy accepts JPEG or PNG; source must be JPEG, PNG, or WebP")
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError) as exc:
        raise ValueError("Catalogue image is not a valid supported image") from exc

    if not normalized or len(normalized) > MAX_IMAGE_BYTES:
        raise ValueError("Normalized catalogue image is empty or exceeds 4 MiB")
    return normalized


async def provision_garment(
    pool: Any,
    provider: ClothsyClient | None,
    assets: httpx.AsyncClient,
    garment: dict[str, Any],
    *,
    dry_run: bool,
) -> dict[str, Any]:
    now = _utcnow()
    if (
        garment.get("provider_image_id")
        and garment.get("provider_image_hash")
        and garment.get("provider_image_uploaded_at")
        and garment.get("provider_image_expires_at")
        and garment["provider_image_expires_at"] > now + timedelta(seconds=300)
    ):
        return {"garment_id": garment["garment_id"], "action": "already_provisioned"}

    image_url = garment.get("image_url")
    if not isinstance(image_url, str) or not image_url.startswith("https://"):
        raise ValueError(f"{garment['garment_id']} has no approved HTTPS image_url")
    response = await assets.get(image_url)
    response.raise_for_status()
    source_bytes = response.content
    if not source_bytes or len(source_bytes) > MAX_IMAGE_BYTES:
        raise ValueError(f"{garment['garment_id']} source image is empty or exceeds 4 MiB")
    image_bytes = _normalize_clothsy_image(source_bytes)
    image_hash = hashlib.sha256(image_bytes).hexdigest()

    async with pool.acquire() as connection:
        cached = await connection.fetchrow(
            """SELECT provider_image_id, uploaded_at, expires_at
               FROM provider_image_cache
               WHERE image_kind='garment' AND image_hash=$1
                 AND expires_at > NOW() + INTERVAL '5 minutes'""",
            image_hash,
        )

    if cached is not None:
        provider_image_id = cached["provider_image_id"]
        uploaded_at = cached["uploaded_at"]
        expires_at = cached["expires_at"]
        action = "cache_reuse"
    else:
        if dry_run:
            return {
                "garment_id": garment["garment_id"],
                "action": "would_upload",
                "sha256": image_hash,
                "image_bytes": len(image_bytes),
            }
        if provider is None:
            raise RuntimeError("Clothsy client is required unless --dry-run is used")
        encoded = base64.b64encode(image_bytes).decode("ascii")
        provider_image_id, expires_at = await provider.upload_image(encoded, "garment")
        uploaded_at = _utcnow()
        action = "uploaded"

    if dry_run:
        return {
            "garment_id": garment["garment_id"],
            "action": action,
            "provider_image_id_present": bool(provider_image_id),
            "sha256": image_hash,
            "expires_at": expires_at.isoformat(),
        }

    async with pool.acquire() as connection:
        async with connection.transaction():
            await connection.execute(
                """INSERT INTO provider_image_cache
                   (image_kind,image_hash,provider_image_id,uploaded_at,expires_at)
                   VALUES ('garment',$1,$2,$3,$4)
                   ON CONFLICT (image_kind,image_hash) DO UPDATE
                   SET provider_image_id=EXCLUDED.provider_image_id,
                       uploaded_at=EXCLUDED.uploaded_at, expires_at=EXCLUDED.expires_at""",
                image_hash,
                provider_image_id,
                uploaded_at,
                expires_at,
            )
            await connection.execute(
                """UPDATE garments SET provider_image_id=$2, provider_image_hash=$3,
                   provider_image_uploaded_at=$4, provider_image_expires_at=$5,
                   updated_at=NOW() WHERE garment_id=$1""",
                garment["garment_id"],
                provider_image_id,
                image_hash,
                uploaded_at,
                expires_at,
            )

    return {
        "garment_id": garment["garment_id"],
        "action": action,
        "sha256": image_hash,
        "expires_at": expires_at.isoformat(),
    }


async def run(*, dry_run: bool) -> list[dict[str, Any]]:
    if not settings.database_url:
        raise RuntimeError("DATABASE_URL is required")
    if not dry_run and (not settings.clothsy_api_key or not settings.clothsy_base_url):
        raise RuntimeError("CLOTHSY_API_KEY and verified CLOTHSY_BASE_URL are required")

    pool = await asyncpg.create_pool(
        dsn=settings.database_url, ssl="require", min_size=1, max_size=2
    )
    provider = None
    try:
        async with pool.acquire() as connection:
            rows = await connection.fetch(
                """SELECT garment_id,title,image_url,provider_image_id,provider_image_hash,
                          provider_image_uploaded_at,provider_image_expires_at
                   FROM garments WHERE active=TRUE AND garment_id=ANY($1::text[])
                   ORDER BY garment_id""",
                list(GARMENT_IDS),
            )
        found = {row["garment_id"] for row in rows}
        missing = set(GARMENT_IDS) - found
        if missing:
            raise RuntimeError(f"Missing active catalogue garments: {sorted(missing)}")

        if not dry_run:
            provider = ClothsyClient(
                settings.clothsy_api_key,
                settings.clothsy_base_url,
                connect_timeout=settings.provider_connect_timeout_seconds,
                read_timeout=settings.provider_read_timeout_seconds,
                write_timeout=settings.provider_write_timeout_seconds,
                pool_timeout=settings.provider_pool_timeout_seconds,
                max_attempts=settings.provider_max_attempts,
                max_elapsed_seconds=settings.provider_max_elapsed_seconds,
            )
        async with httpx.AsyncClient(timeout=20.0, follow_redirects=False) as assets:
            results = []
            for row in rows:
                results.append(
                    await provision_garment(pool, provider, assets, dict(row), dry_run=dry_run)
                )
            return results
    finally:
        if provider is not None:
            await provider.aclose()
        await pool.close()


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Provision the two approved catalogue garment images in Clothsy."
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="hash and inspect assets without provider calls or DB writes",
    )
    args = parser.parse_args()
    results = asyncio.run(run(dry_run=args.dry_run))
    print(json.dumps(results, indent=2))


if __name__ == "__main__":
    main()
