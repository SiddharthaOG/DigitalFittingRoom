from __future__ import annotations

import base64
import binascii
import re
from dataclasses import dataclass


class InvalidImage(ValueError):
    pass


class ImageTooLarge(ValueError):
    pass


@dataclass(frozen=True)
class ValidatedImage:
    data: bytes
    media_type: str
    sha256_hex: str


def decode_image(payload: str, max_bytes: int) -> ValidatedImage:
    import hashlib

    encoded = payload.strip()
    declared_type = None
    if encoded.startswith("data:"):
        match = re.fullmatch(r"data:(image/(?:png|jpeg|webp));base64,(.*)", encoded, re.DOTALL)
        if match is None:
            raise InvalidImage("Only PNG, JPEG, and WebP data URLs are accepted")
        declared_type, encoded = match.groups()

    try:
        data = base64.b64decode(encoded, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise InvalidImage("Image data must be valid base64") from exc

    if len(data) > max_bytes:
        raise ImageTooLarge(f"Decoded image exceeds the {max_bytes}-byte limit")
    if not data:
        raise InvalidImage("Image data is empty")

    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        media_type = "image/png"
    elif data.startswith(b"\xff\xd8\xff"):
        media_type = "image/jpeg"
    elif len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        media_type = "image/webp"
    else:
        raise InvalidImage("Image content must be a valid PNG, JPEG, or WebP file")

    if declared_type and declared_type != media_type:
        raise InvalidImage("Declared image MIME type does not match the file content")

    return ValidatedImage(data, media_type, hashlib.sha256(data).hexdigest())
