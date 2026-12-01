from dataclasses import dataclass


@dataclass
class ScoringWeights:
    human_impact: float = 0.30
    damage_severity: float = 0.25
    isolation_score: float = 0.20
    accessibility_difficulty: float = 0.15
    critical_infra_impact: float = 0.10


def calculate_priority_score(
    human_impact: float,
    damage_severity: float,
    isolation_score: float,
    accessibility_difficulty: float,
    critical_infra_impact: float,
    weights: ScoringWeights = ScoringWeights(),
) -> tuple[float, str]:
    clamp = lambda v: max(0.0, min(100.0, float(v)))
    score = round(
        weights.human_impact * clamp(human_impact)
        + weights.damage_severity * clamp(damage_severity)
        + weights.isolation_score * clamp(isolation_score)
        + weights.accessibility_difficulty * clamp(accessibility_difficulty)
        + weights.critical_infra_impact * clamp(critical_infra_impact),
        2,
    )
    if score >= 75:
        category = "Critical"
    elif score >= 55:
        category = "High"
    elif score >= 35:
        category = "Moderate"
    else:
        category = "Low"
    return score, category
