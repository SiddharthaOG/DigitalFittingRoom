import base64
import struct

import pytest

from app.fit_scoring import calculate_fit_score


def png_base64(width: int = 680, height: int = 1000) -> str:
    header = b"\x89PNG\r\n\x1a\n" + b"\x00\x00\x00\x0dIHDR"
    header += struct.pack(">II", width, height) + b"\x08\x02\x00\x00\x00"
    return base64.b64encode(header).decode("ascii")


def test_calculate_fit_score_returns_bounded_numeric_score():
    score = calculate_fit_score(png_base64(), "M")
    assert isinstance(score, float)
    assert 0.0 <= score <= 100.0


def test_calculate_fit_score_accepts_data_uri_and_normalizes_size():
    score = calculate_fit_score("data:image/png;base64," + png_base64(), "m")
    assert 0.0 <= score <= 100.0


def test_calculate_fit_score_rejects_invalid_base64():
    with pytest.raises(ValueError, match="valid base64"):
        calculate_fit_score("not-base64", "M")


def test_calculate_fit_score_rejects_unsupported_size():
    with pytest.raises(ValueError, match="Unsupported garment size"):
        calculate_fit_score(png_base64(), "XXL")


def test_calculate_fit_score_rejects_unsupported_image_format():
    with pytest.raises(ValueError, match="Only PNG and JPEG"):
        calculate_fit_score(base64.b64encode(b"GIF89a").decode(), "M")
