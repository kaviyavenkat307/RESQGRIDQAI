import { Check, RefreshCw, SlidersHorizontal, X } from 'lucide-react';
import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { PriorityLabel, ReviewStatusLabel } from '../components/PriorityLabel';
import { api, type ScenarioBundle } from '../services/api';
import type { ReviewStatus, ScoringWeights } from '../types/resqgrid';

interface RescuePlanningPageProps {
  bundle: ScenarioBundle;
  onRefresh: () => Promise<void>;
}

export function RescuePlanningPage({ bundle, onRefresh }: RescuePlanningPageProps) {
  const [weights, setWeights] = useState<ScoringWeights>({
    human_impact: 0.3,
    damage_severity: 0.25,
    isolation_score: 0.2,
    accessibility_difficulty: 0.15,
    critical_infra_impact: 0.1,
  });
  const [showWeights, setShowWeights] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [recalculating, setRecalculating] = useState(false);

  const handleWeightApply = async () => {
    setRecalculating(true);
    try {
      await api.recalculateGridWeights(bundle.scenario.id, weights);
      await api.regenerateRescuePlan(bundle.scenario.id);
      await onRefresh();
    } finally {
      setRecalculating(false);
    }
  };

  const handleReview = async (id: string, status: ReviewStatus) => {
    setBusyId(id);
    try {
      await api.reviewRecommendation(id, status, `Reviewed by coordinator at ${new Date().toLocaleTimeString()}`);
      await onRefresh();
    } finally {
      setBusyId(null);
    }
  };

  const topCellsChartData = [...bundle.cells]
    .sort((a, b) => b.risk_score - a.risk_score)
    .slice(0, 8)
    .map((c) => ({
      cell: c.cell_code,
      human: Number((c.estimated_human_impact * weights.human_impact).toFixed(1)),
      damage: Number((c.damage_severity * weights.damage_severity).toFixed(1)),
      isolation: Number((c.isolation_score * weights.isolation_score).toFixed(1)),
      access: Number((c.accessibility_difficulty * weights.accessibility_difficulty).toFixed(1)),
      infra: Number((c.critical_infra_impact * weights.critical_infra_impact).toFixed(1)),
    }));

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-lg font-semibold text-[#0B1628]">Rescue Planning &amp; Human Authorization</h1>
          <p className="text-xs text-slate-500">
            Deterministic Dijkstra routing &amp; resource matching · Prototype weights require domain-expert validation · Human review mandatory
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowWeights((s) => !s)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-200 bg-white text-slate-700 text-xs font-medium hover:bg-slate-50 cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            Configure Weights
          </button>
          <button
            type="button"
            onClick={handleWeightApply}
            disabled={recalculating}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[#0F766E] text-white text-xs font-medium hover:bg-[#0D655E] disabled:opacity-60 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${recalculating ? 'animate-spin' : ''}`} />
            Recalculate Plan
          </button>
        </div>
      </div>

      {/* Configurable Scoring Weights Panel */}
      {showWeights && (
        <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#0B1628]">Disaster Decision Grid Scoring Weights (Normalized on Apply)</h2>
            <span className="text-xs text-slate-500">Prototype baseline: 0.30 / 0.25 / 0.20 / 0.15 / 0.10</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-5 gap-4">
            {(
              [
                ['human_impact', 'Human Impact'],
                ['damage_severity', 'Damage Severity'],
                ['isolation_score', 'Isolation'],
                ['accessibility_difficulty', 'Access Difficulty'],
                ['critical_infra_impact', 'Critical Infra'],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="space-y-1 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-600">{label}</span>
                  <span className="font-mono font-semibold tabular-nums">{weights[key].toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={0.05}
                  max={0.6}
                  step={0.05}
                  value={weights[key]}
                  onChange={(e) => setWeights((prev) => ({ ...prev, [key]: Number(e.target.value) }))}
                  className="w-full accent-[#0F766E]"
                />
              </label>
            ))}
          </div>
        </div>
      )}

      {/* Factor Contribution Chart */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[#0B1628]">Top 8 Priority Cells — Weighted Risk Decomposition</h2>
          <span className="text-xs text-slate-500">Stacked contribution to 0–100 Priority Score</span>
        </div>
        <div className="h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={topCellsChartData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
              <XAxis dataKey="cell" tick={{ fontSize: 12, fill: '#334155' }} />
              <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748B' }} />
              <Tooltip />
              <Bar dataKey="human" stackId="a" name="Human Impact" fill="#DC2626" />
              <Bar dataKey="damage" stackId="a" name="Damage" fill="#D97706" />
              <Bar dataKey="isolation" stackId="a" name="Isolation" fill="#0F766E" />
              <Bar dataKey="access" stackId="a" name="Access Diff." fill="#0284C7" />
              <Bar dataKey="infra" stackId="a" name="Critical Infra" fill="#475569" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Actionable Ranked Recommendations */}
      <div className="space-y-3">
        {bundle.recommendations.map((rec) => (
          <div key={rec.id} className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 border-b border-slate-100 pb-3">
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-mono text-sm font-bold text-slate-400 tabular-nums">#{rec.rank_order}</span>
                <span className="font-mono text-base font-bold text-[#0B1628]">Cell {rec.cell_code}</span>
                <PriorityLabel category={rec.priority_category} />
                <span className="text-xs font-mono font-semibold text-slate-700 tabular-nums">
                  Score {rec.risk_score.toFixed(1)}/100
                </span>
                <span className="text-xs text-slate-500">· Road Access: {rec.road_accessibility}</span>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <ReviewStatusLabel status={rec.review_status} />
                <button
                  type="button"
                  disabled={busyId === rec.id}
                  onClick={() => handleReview(rec.id, 'approved')}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#0F766E] text-white text-xs font-medium hover:bg-[#0D655E] disabled:opacity-50 cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  Approve
                </button>
                <button
                  type="button"
                  disabled={busyId === rec.id}
                  onClick={() => handleReview(rec.id, 'deferred')}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 bg-white text-slate-700 text-xs font-medium hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  Defer
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 text-xs">
              <div className="space-y-1">
                <div className="font-semibold text-slate-700">Prioritization &amp; Suggested Response</div>
                <p className="text-slate-600">{rec.reason_for_prioritization}</p>
                <p className="text-slate-900 font-medium pt-1">{rec.suggested_response}</p>
              </div>
              <div className="space-y-1">
                <div className="font-semibold text-slate-700">Routing &amp; Alternative Response</div>
                <p className="text-slate-700">{rec.route_summary}</p>
                <p className="text-slate-500">Alt: {rec.alternative_route_summary}</p>
                <p className="text-slate-600 pt-1">Fallback: {rec.alternative_response}</p>
              </div>
              <div className="space-y-1">
                <div className="font-semibold text-slate-700">Allocated Resources &amp; Constraints</div>
                <div className="text-slate-900 font-medium">{rec.allocated_resources.join(' · ')}</div>
                <div className="text-slate-600">Target Shelter: {rec.target_shelter}</div>
                <div className="text-[#B45309] pt-1">Constraints: {rec.constraints.join('; ')}</div>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
