from __future__ import annotations

from typing import Any

import httpx
from httpx_retries import Retry, RetryTransport


class ClothsyClient:
    """Async server-side client for Clothsy's image and try-on API."""

    def __init__(
        self,
        api_key: str,
        base_url: str = "https://api.clothsyai.fabricvton.com",
        *,
        timeout: float = 30.0,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        if not api_key:
            raise ValueError("CLOTHSY_API_KEY is required when mock mode is disabled")
        self._retry = Retry(
            total=3,
            allowed_methods={"GET", "POST"},
            backoff_factor=0.5,
            status_forcelist={429, 503},
            respect_retry_after_header=True,
        )
        self._transport = RetryTransport(transport=transport, retry=self._retry)
        self._client = httpx.AsyncClient(
            base_url=base_url.rstrip("/"),
            headers={"Authorization": f"Bearer {api_key}"},
            timeout=timeout,
            transport=self._transport,
        )

    async def __aenter__(self) -> "ClothsyClient":
        return self

    async def __aexit__(self, *_: object) -> None:
        await self.aclose()

    async def aclose(self) -> None:
        await self._client.aclose()

    @staticmethod
    def _data(payload: dict[str, Any]) -> dict[str, Any]:
        data = payload.get("data", payload)
        if not isinstance(data, dict):
            raise ValueError("Clothsy returned an unexpected response payload")
        return data

    async def upload_image(self, image_base64: str) -> str:
        response = await self._client.post("/images", json={"image": image_base64})
        response.raise_for_status()
        data = self._data(response.json())
        image_id = data.get("image_id") or data.get("id")
        if not isinstance(image_id, str) or not image_id:
            raise ValueError("Clothsy POST /images response did not contain an image id")
        return image_id

    async def create_tryon(
        self,
        person_image_id: str,
        garment_image_id: str,
        garment_title: str,
    ) -> str:
        response = await self._client.post(
            "/tryons",
            json={
                "person_image_id": person_image_id,
                "garment_image_id": garment_image_id,
                "garment_title": garment_title,
                "consent": True,
            },
        )
        response.raise_for_status()
        data = self._data(response.json())
        tryon_id = data.get("tryon_id") or data.get("id")
        if not isinstance(tryon_id, str) or not tryon_id:
            raise ValueError("Clothsy POST /tryons response did not contain a try-on id")
        return tryon_id

    async def get_tryon_status(self, tryon_id: str) -> dict[str, Any]:
        response = await self._client.get(f"/tryons/{tryon_id}")
        response.raise_for_status()
        data = self._data(response.json())
        result: dict[str, Any] = {"status": data.get("status")}
        if str(data.get("status", "")).lower() in {"done", "completed", "succeeded"}:
            result["status"] = "done"
            result_url = data.get("result_url") or data.get("image_url")
            if result_url:
                result["result_url"] = result_url
        return result
