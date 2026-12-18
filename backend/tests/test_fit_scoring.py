from app.fit_scoring import score_fit


def test_fit_scoring_returns_insufficient_data_without_measurements():
    result = score_fit(None, {"sizes": {"M": {"chest": 100}}})
    assert result["status"] == "insufficient_data"
    assert result["overall_score"] is None
    assert result["confidence"] is None
    assert result["recommended_size"] is None


def test_fit_scoring_recommends_best_size_across_measurement_profiles():
    body = {"shoulders": 40, "chest": 92, "waist": 78, "hips": 96}
    chart = {
        "sizes": {
            "S": {"shoulders": 42, "chest": 100, "waist": 84, "hips": 102},
            "M": {"shoulders": 44, "chest": 106, "waist": 90, "hips": 108},
            "L": {"shoulders": 48, "chest": 112, "waist": 96, "hips": 114},
        }
    }
    result = score_fit(body, chart)
    assert result["status"] == "scored"
    assert result["recommended_size"] == "S"
    assert 0 <= result["overall_score"] <= 100
    assert result["confidence"] <= 0.75
    assert set(result["zones"]) == {"shoulders", "chest", "waist", "hips"}


def test_selected_size_reports_that_size_but_keeps_recommendation():
    body = {"shoulders": 40, "chest": 92, "waist": 78, "hips": 96}
    chart = {
        "sizes": {
            "S": {"shoulders": 42, "chest": 100, "waist": 84, "hips": 102},
            "L": {"shoulders": 48, "chest": 112, "waist": 96, "hips": 114},
        }
    }
    result = score_fit(body, chart, selected_size="L")
    assert result["recommended_size"] == "S"
    assert "size L" in result["reason"]


def test_fit_scoring_requires_two_comparable_zones():
    result = score_fit(
        {"chest": 92},
        {"sizes": {"M": {"chest": 100}}},
    )
    assert result["status"] == "insufficient_data"
