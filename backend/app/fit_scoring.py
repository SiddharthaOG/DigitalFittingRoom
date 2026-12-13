from __future__ import annotations

import base64
import binascii
import struct

GARMENT_SHOULDER_CM = {"S": 40.0, "M": 44.0, "L": 48.0}
_ASSUMED_REFERENCE_HEIGHT_CM = 170.0
_SHOULDER_FRACTION_OF_FRAME_WIDTH = 0.45


def _decode_image_dimensions(image_base64: str) -> tuple[int, int]:
    """Read PNG/JPEG dimensions without loading or retaining image pixels."""
    encoded = image_base64.partition(",")[2] if image_base64.startswith("data:") else image_base64
    try:
        image = base64.b64decode(encoded, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise ValueError("person_image_base64 must contain valid base64 image data") from exc

    if image.startswith(b"\x89PNG\r\n\x1a\n") and len(image) >= 24:
        width, height = struct.unpack(">II", image[16:24])
    elif image.startswith(b"\xff\xd8"):
        width, height = _jpeg_dimensions(image)
    else:
        raise ValueError("Only PNG and JPEG images are supported for fit scoring")

    if width <= 0 or height <= 0 or width > 20_000 or height > 20_000:
        raise ValueError("Image dimensions are invalid or exceed the supported limit")
    return width, height


def _jpeg_dimensions(image: bytes) -> tuple[int, int]:
    index = 2
    sof_markers = {0xC0, 0xC1, 0xC2, 0xC3, 0xC5, 0xC6, 0xC7, 0xC9, 0xCA, 0xCB, 0xCD, 0xCE, 0xCF}
    while index + 4 <= len(image):
        if image[index] != 0xFF:
            index += 1
            continue
        while index < len(image) and image[index] == 0xFF:
            index += 1
        if index >= len(image):
            break
        marker = image[index]
        index += 1
        if marker in (0xD8, 0xD9, 0x01) or 0xD0 <= marker <= 0xD7:
            continue
        if index + 2 > len(image):
            break
        segment_length = int.from_bytes(image[index:index + 2], "big")
        if segment_length < 2 or index + segment_length > len(image):
            break
        if marker in sof_markers:
            if segment_length < 7:
                break
            height, width = struct.unpack(">HH", image[index + 3:index + 7])
            return width, height
        index += segment_length
    raise ValueError("Could not read dimensions from JPEG image")


def calculate_fit_score(person_image_base64: str, garment_size: str) -> float:
    """Return a 0-100 framing proxy, not a measured body-fit prediction.

    The image frame aspect ratio is a weak proxy after applying an assumed
    shoulder fraction. It cannot identify shoulders, height, pose, or drape.
    Production scoring requires pose landmarks and calibrated measurements.
    """
    size = garment_size.strip().upper()
    if size not in GARMENT_SHOULDER_CM:
        raise ValueError(f"Unsupported garment size: {garment_size!r}")
    width, height = _decode_image_dimensions(person_image_base64)
    estimated_ratio = (width / height) * _SHOULDER_FRACTION_OF_FRAME_WIDTH
    target_ratio = GARMENT_SHOULDER_CM[size] / _ASSUMED_REFERENCE_HEIGHT_CM
    deviation = abs(estimated_ratio - target_ratio)
    return round(max(0.0, min(100.0, 100.0 - deviation * 1200.0)), 1)
