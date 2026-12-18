import base64

import pytest

from app.image_validation import ImageTooLarge, InvalidImage, decode_image


def test_valid_png_bytes_are_decoded_and_hashed():
    raw = b"\x89PNG\r\n\x1a\n" + b"fixture"
    result = decode_image(base64.b64encode(raw).decode("ascii"), 100)
    assert result.media_type == "image/png"
    assert result.data == raw
    assert len(result.sha256_hex) == 64


def test_invalid_base64_is_rejected():
    with pytest.raises(InvalidImage, match="valid base64"):
        decode_image("%%%not-base64%%%", 100)


def test_unsupported_mime_magic_is_rejected():
    with pytest.raises(InvalidImage, match="PNG, JPEG, or WebP"):
        decode_image(base64.b64encode(b"GIF89a").decode(), 100)


def test_mime_data_url_must_match_magic():
    raw = b"\x89PNG\r\n\x1a\n" + b"fixture"
    data_uri = "data:image/jpeg;base64," + base64.b64encode(raw).decode()
    with pytest.raises(InvalidImage, match="does not match"):
        decode_image(data_uri, 100)


def test_oversized_decoded_image_returns_413_error_type():
    raw = b"\x89PNG\r\n\x1a\n" + b"0123456789"
    with pytest.raises(ImageTooLarge):
        decode_image(base64.b64encode(raw).decode(), 8)
