import pytest

from app.fit_scoring import calculate_fit_score


def test_normal_fit_returns_structured_low_confidence_estimate():
    result = calculate_fit_score({"chest": 2.0, "waist": 1.0, "hip": 3.0}, "M")
    assert result["status"] == "estimated"
    assert result["overall_score"] == 100
    assert result["confidence"] == "low"
    assert result["recommended_size"] == "M"
    assert {zone["assessment"] for zone in result["zones"]} == {"comfortable"}
    assert "not a validated fit prediction" in result["reason"]


def test_tight_zone_is_identified_without_inventing_size():
    result = calculate_fit_score({"chest": -5.0, "waist": 1.0, "hip": 2.0}, "M")
    assert result["status"] == "estimated"
    assert result["overall_score"] < 100
    assert result["recommended_size"] is None
    assert result["zones"][0]["assessment"] == "tight"


def test_loose_zone_is_identified_without_inventing_size():
    result = calculate_fit_score({"chest": 2.0, "waist": 7.0, "hip": 2.0}, "M")
    assert result["status"] == "estimated"
    assert result["overall_score"] < 100
    assert result["recommended_size"] is None
    assert result["zones"][1]["assessment"] == "loose"


@pytest.mark.parametrize(
    "measurements,size",
    [(None, "M"), ({"chest": 1.0}, "M"), ({"chest": 1, "waist": 1}, None)],
)
def test_missing_measurements_return_insufficient_data(measurements, size):
    result = calculate_fit_score(measurements, size)
    assert result["status"] == "insufficient_data"
    assert result["overall_score"] is None
    assert result["confidence"] == "insufficient_data"
    assert result["recommended_size"] is None
    assert result["zones"] == []


def test_unsupported_size_returns_insufficient_data():
    result = calculate_fit_score({"chest": 1, "waist": 1, "hip": 1}, "XXL")
    assert result["status"] == "insufficient_data"
