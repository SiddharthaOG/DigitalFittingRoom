from __future__ import annotations

from typing import Any

ZONE_EASE_CM = {
    "shoulders": 2.0,
    "chest": 8.0,
    "waist": 6.0,
    "hips": 6.0,
    "hem": 5.0,
}
MIN_ZONES_FOR_SCORE = 2


def score_fit(
    body_measurements_cm: dict[str, float] | None,
    size_chart: dict[str, Any] | None,
    selected_size: str | None = None,
) -> dict[str, Any]:
    """Estimate ease from supplied measurements; no pose/image inference is performed."""
    empty = {
        "status": "insufficient_data",
        "overall_score": None,
        "confidence": None,
        "recommended_size": None,
        "reason": (
            "Body measurements and a comparable garment size chart are required; "
            "no score was inferred from the photo."
        ),
        "zones": {},
    }
    if not body_measurements_cm or not isinstance(size_chart, dict):
        return empty

    chart_sizes = size_chart.get("sizes", size_chart)
    if not isinstance(chart_sizes, dict):
        return empty

    scored: dict[str, dict[str, Any]] = {}
    for size, measurements in chart_sizes.items():
        if not isinstance(measurements, dict):
            continue
        zone_scores: dict[str, dict[str, Any]] = {}
        for zone, target_ease in ZONE_EASE_CM.items():
            body_value = body_measurements_cm.get(zone)
            garment_value = measurements.get(zone)
            if isinstance(body_value, (int, float)) and isinstance(garment_value, (int, float)):
                delta = float(garment_value) - float(body_value)
                score = max(0.0, min(100.0, 100.0 - abs(delta - target_ease) * 8.0))
                assessment = "close" if score >= 80 else "review"
                zone_scores[zone] = {
                    "score": round(score, 1),
                    "delta_cm": round(delta, 1),
                    "assessment": assessment,
                }
        if len(zone_scores) >= MIN_ZONES_FOR_SCORE:
            overall = sum(item["score"] for item in zone_scores.values()) / len(zone_scores)
            scored[str(size)] = {"overall": overall, "zones": zone_scores}

    if not scored:
        return empty

    recommended = max(scored, key=lambda size: scored[size]["overall"])
    chosen = selected_size.strip() if selected_size else recommended
    chosen_fit = scored.get(chosen)
    if chosen_fit is None:
        chosen = recommended
        chosen_fit = scored[recommended]
    confidence = min(0.75, 0.35 + 0.1 * len(chosen_fit["zones"]))
    return {
        "status": "scored",
        "overall_score": round(chosen_fit["overall"], 1),
        "confidence": round(confidence, 2),
        "recommended_size": recommended,
        "reason": (
            f"Rule-based ease estimate for size {chosen}; recommendation is {recommended}. "
            "This is not a validated prediction of visual fit or garment drape."
        ),
        "zones": chosen_fit["zones"],
    }
