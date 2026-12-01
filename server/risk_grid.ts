import type { PriorityCategory, ScoringWeights } from '../src/types/resqgrid.ts';

export const DEFAULT_SCORING_WEIGHTS: ScoringWeights = {
  human_impact: 0.3,
  damage_severity: 0.25,
  isolation_score: 0.2,
  accessibility_difficulty: 0.15,
  critical_infra_impact: 0.1,
};

export const PROTOTYPE_WEIGHT_DISCLAIMER =
  'Prototype scoring weights (0.30 / 0.25 / 0.20 / 0.15 / 0.10) are transparent initial assumptions requiring domain-expert validation.';

export function clampScore(val: number): number {
  return Math.max(0, Math.min(100, Number(val.toFixed(2))));
}

export function normalizeWeights(weights?: Partial<ScoringWeights>): ScoringWeights {
  const raw: ScoringWeights = {
    human_impact: weights?.human_impact ?? DEFAULT_SCORING_WEIGHTS.human_impact,
    damage_severity: weights?.damage_severity ?? DEFAULT_SCORING_WEIGHTS.damage_severity,
    isolation_score: weights?.isolation_score ?? DEFAULT_SCORING_WEIGHTS.isolation_score,
    accessibility_difficulty:
      weights?.accessibility_difficulty ?? DEFAULT_SCORING_WEIGHTS.accessibility_difficulty,
    critical_infra_impact:
      weights?.critical_infra_impact ?? DEFAULT_SCORING_WEIGHTS.critical_infra_impact,
  };
  const total =
    raw.human_impact +
    raw.damage_severity +
    raw.isolation_score +
    raw.accessibility_difficulty +
    raw.critical_infra_impact;

  if (total <= 0) return DEFAULT_SCORING_WEIGHTS;
  return {
    human_impact: Number((raw.human_impact / total).toFixed(4)),
    damage_severity: Number((raw.damage_severity / total).toFixed(4)),
    isolation_score: Number((raw.isolation_score / total).toFixed(4)),
    accessibility_difficulty: Number((raw.accessibility_difficulty / total).toFixed(4)),
    critical_infra_impact: Number((raw.critical_infra_impact / total).toFixed(4)),
  };
}

export function calculateCellRiskScore(
  factors: {
    human_impact: number;
    damage_severity: number;
    isolation_score: number;
    accessibility_difficulty: number;
    critical_infra_impact: number;
  },
  weights: ScoringWeights = DEFAULT_SCORING_WEIGHTS
): { score: number; category: PriorityCategory } {
  const h = clampScore(factors.human_impact);
  const d = clampScore(factors.damage_severity);
  const i = clampScore(factors.isolation_score);
  const a = clampScore(factors.accessibility_difficulty);
  const c = clampScore(factors.critical_infra_impact);

  const score = Number(
    (
      weights.human_impact * h +
      weights.damage_severity * d +
      weights.isolation_score * i +
      weights.accessibility_difficulty * a +
      weights.critical_infra_impact * c
    ).toFixed(2)
  );

  let category: PriorityCategory = 'Low';
  if (score >= 75) category = 'Critical';
  else if (score >= 55) category = 'High';
  else if (score >= 35) category = 'Moderate';

  return { score, category };
}

export function buildCellReasoningSummary(factors: {
  cell_code: string;
  affected_population: number;
  water_depth_m: number;
  road_accessibility: string;
  detection_count: number;
  score: number;
  category: PriorityCategory;
}): string {
  return `${factors.cell_code} rated ${factors.category} (${factors.score}/100): ~${factors.affected_population} residents exposed, ${factors.water_depth_m.toFixed(1)}m flood depth, road access ${factors.road_accessibility.toLowerCase()}, ${factors.detection_count} verified detections.`;
}
