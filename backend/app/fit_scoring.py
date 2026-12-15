from __future__ import annotations

from typing import Any

REQUIRED_ZONES = ("chest", "waist", "hip")
TIGHT_EASE_CM = -2.0
LOOSE_EASE_CM = 4.0


def calculate_fit_score(
    zone_ease_cm: dict[str, float] | None,
    garment_size: str | None,
) -> dict[str, Any]:
    """Classify measured garment ease; this is not a body/pose estimator.

    Inputs must be independently measured garment-minus-body ease in cm.
    A photo's pixel dimensions cannot establish body measurements, garment
    drape, posture or comfort. We therefore return insufficient_data unless
    all required zones are supplied. Thresholds are provisional heuristics,
    not a validated apparel sizing standard.
    """
    if not zone_ease_cm or not garment_size:
        return _insufficient_data("Measured chest, waist and hip ease are required.")

    normalized_size = garment_size.strip().upper()
    if normalized_size not in {"S", "M", "L"}:
        return _insufficient_data("A supported garment size (S, M or L) is required.")

    missing = [zone for zone in REQUIRED_ZONES if zone not in zone_ease_cm]
    if missing:
        return _insufficient_data(
            "Missing measured zones: " + ", ".join(missing) + "."
        )

    zones: list[dict[str, str | float]] = []
    penalties: list[int] = []
    for zone in REQUIRED_ZONES:
        ease = zone_ease_cm[zone]
        if not isinstance(ease, (int, float)) or isinstance(ease, bool):
            return _insufficient_data(f"The {zone} ease measurement must be numeric.")
        if ease < TIGHT_EASE_CM:
            assessment = "tight"
            penalty = min(50, 20 + round(abs(ease - TIGHT_EASE_CM) * 10))
        elif ease > LOOSE_EASE_CM:
            assessment = "loose"
            penalty = min(50, 20 + round((ease - LOOSE_EASE_CM) * 8))
        else:
            assessment = "comfortable"
            penalty = 0
        penalties.append(penalty)
        zones.append({
            "zone": zone,
            "ease_cm": round(float(ease), 1),
            "assessment": assessment,
        })

    overall_score = max(0, 100 - round(sum(penalties) / len(penalties)))
    all_comfortable = all(zone["assessment"] == "comfortable" for zone in zones)
    recommended_size = normalized_size if all_comfortable else None
    reason = (
        "All supplied zones fall within the provisional ease band. "
        "This heuristic is not a validated fit prediction."
        if all_comfortable
        else "One or more zones fall outside the provisional ease band; "
        "manual review is recommended. No alternate size is inferred."
    )
    return {
        "status": "estimated",
        "overall_score": overall_score,
        "confidence": "low",
        "recommended_size": recommended_size,
        "reason": reason,
        "zones": zones,
    }


def _insufficient_data(reason: str) -> dict[str, Any]:
    return {
        "status": "insufficient_data",
        "overall_score": None,
        "confidence": "insufficient_data",
        "recommended_size": None,
        "reason": reason,
        "zones": [],
    }
