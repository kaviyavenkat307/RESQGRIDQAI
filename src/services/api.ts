import { jsPDF } from 'jspdf';
import type {
  AgentRunRecord,
  DetectionRecord,
  DisasterScenario,
  GeoreferenceAccuracyMetrics,
  GridCell,
  Hospital,
  RescueResource,
  ResponseRecommendation,
  ReviewStatus,
  RoadSegment,
  ScoringWeights,
  Shelter,
  SimulationComparisonResult,
  SimulationParameters,
  UploadedFileRecord,
} from '../types/resqgrid';

export interface ScenarioBundle {
  scenario: DisasterScenario;
  cells: GridCell[];
  detections: DetectionRecord[];
  accuracy: GeoreferenceAccuracyMetrics;
  roads: RoadSegment[];
  resources: RescueResource[];
  shelters: Shelter[];
  hospitals: Hospital[];
  recommendations: ResponseRecommendation[];
  agent_runs: AgentRunRecord[];
  files: UploadedFileRecord[];
}

async function requestJson<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, options);
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const errBody = await res.json();
      if (errBody?.error) msg = errBody.error;
    } catch {
      // ignore json parse error
    }
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

export const api = {
  getScenarios: () => requestJson<{ scenarios: DisasterScenario[] }>('/api/scenarios'),

  getScenarioDetail: (scenarioId: string) =>
    requestJson<ScenarioBundle>(`/api/scenarios/${encodeURIComponent(scenarioId)}`),

  loadDemoScenario: () =>
    requestJson<ScenarioBundle & { message: string }>('/api/scenarios/load-demo', {
      method: 'POST',
    }),

  startAgentAnalysis: (scenarioId: string) =>
    requestJson<{
      run_batch_id: string;
      runs: AgentRunRecord[];
      recommendations: ResponseRecommendation[];
      command_summary: string;
    }>('/api/analysis/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scenario_id: scenarioId }),
    }),

  recalculateGridWeights: (scenarioId: string, weights: ScoringWeights) =>
    requestJson<{ weights: ScoringWeights; assumptions_note: string; cells: GridCell[] }>(
      '/api/grid-cells/recalculate',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scenario_id: scenarioId, weights }),
      }
    ),

  regenerateRescuePlan: (scenarioId: string) =>
    requestJson<{ recommendations: ResponseRecommendation[] }>('/api/rescue-plan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scenario_id: scenarioId }),
    }),

  reviewRecommendation: (id: string, reviewStatus: ReviewStatus, reviewerNote?: string) =>
    requestJson<{ id: string; review_status: ReviewStatus; reviewer_note: string | null }>(
      `/api/rescue-plan/${encodeURIComponent(id)}/review`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ review_status: reviewStatus, reviewer_note: reviewerNote }),
      }
    ),

  runSimulation: (scenarioId: string, parameters: SimulationParameters) =>
    requestJson<SimulationComparisonResult>('/api/simulation/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scenario_id: scenarioId, parameters }),
    }),

  uploadMedia: async (formData: FormData) => {
    const res = await fetch('/api/uploads', {
      method: 'POST',
      body: formData,
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new Error(body.error || `Upload failed (${res.status})`);
    }
    return res.json();
  },

  exportCsvOrGeoJson: async (scenarioId: string, format: 'csv' | 'geojson') => {
    const res = await fetch('/api/reports/export', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scenario_id: scenarioId, format }),
    });
    if (!res.ok) throw new Error('Export failed');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download =
      format === 'csv'
        ? `resqgrid_assessment_${scenarioId}.csv`
        : `resqgrid_geospatial_${scenarioId}.geojson`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },

  exportPdfReport: async (bundle: ScenarioBundle) => {
    // Log export event on backend
    await requestJson('/api/reports/export', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scenario_id: bundle.scenario.id, format: 'pdf' }),
    }).catch(() => null);

    const doc = new jsPDF({ unit: 'pt', format: 'letter' });
    let y = 44;
    const left = 42;
    const lineHeight = 15;

    const addLine = (text: string, size = 10, bold = false, color: [number, number, number] = [15, 23, 42]) => {
      if (y > 740) {
        doc.addPage();
        y = 44;
      }
      doc.setFont('helvetica', bold ? 'bold' : 'normal');
      doc.setFontSize(size);
      doc.setTextColor(...color);
      const wrapped = doc.splitTextToSize(text, 520);
      doc.text(wrapped, left, y);
      y += wrapped.length * (size + 4) + 3;
    };

    addLine('RESQGRID AI — DISASTER ASSESSMENT & RESCUE REPORT', 15, true, [11, 22, 40]);
    addLine(
      `Scenario: ${bundle.scenario.name} | Label: ${bundle.scenario.data_label} | Water Level: ${bundle.scenario.water_level_m}m`,
      10,
      false,
      [71, 85, 105]
    );
    addLine(`Generated: ${new Date().toISOString()}`, 9, false, [100, 116, 139]);
    y += 8;

    addLine('1. Executive Summary & Georeferencing Accuracy', 12, true, [15, 118, 110]);
    addLine(bundle.scenario.summary, 10);
    addLine(
      `Georeferencing Accuracy (${bundle.accuracy.evaluated_points} reference points): Mean Error = ${bundle.accuracy.mean_error_m}m | Median = ${bundle.accuracy.median_error_m}m | Max = ${bundle.accuracy.max_error_m}m | Target <= 10m: ${bundle.accuracy.target_met ? 'MET' : 'NOT MET'}`,
      9.5,
      true
    );
    y += 8;

    addLine('2. Ranked Disaster Decision Grid Priorities', 12, true, [15, 118, 110]);
    const topCells = [...bundle.cells].sort((a, b) => b.risk_score - a.risk_score).slice(0, 8);
    for (const c of topCells) {
      addLine(
        `[${c.cell_code}] ${c.priority_category.toUpperCase()} (${c.risk_score}/100) — Depth: ${c.water_depth_m}m | Pop: ~${c.affected_population} | Roads: ${c.road_accessibility} — ${c.recommended_action}`,
        9
      );
    }
    y += 8;

    addLine('3. Rescue Plan Recommendations (Human Review Status)', 12, true, [15, 118, 110]);
    for (const r of bundle.recommendations) {
      addLine(
        `#${r.rank_order} Cell ${r.cell_code} [${r.review_status.toUpperCase()}] | Resources: ${r.allocated_resources.join(', ')} | Shelter: ${r.target_shelter}`,
        9,
        true
      );
      addLine(`   Route: ${r.route_summary}`, 8.5, false, [51, 65, 85]);
    }
    y += 8;

    addLine('4. Georeferenced Detection Records', 12, true, [15, 118, 110]);
    for (const d of bundle.detections.slice(0, 14)) {
      const coordStr =
        d.latitude !== null && d.longitude !== null
          ? `${d.latitude.toFixed(5)}, ${d.longitude.toFixed(5)} (±${d.positional_uncertainty_m}m)`
          : 'Location estimate unavailable / insufficient metadata';
      addLine(
        `${d.id} | ${d.object_class} (${Math.round(d.confidence * 100)}%) | ${coordStr} | Source: ${d.image_id}`,
        8.5
      );
    }

    doc.save(`resqgrid_assessment_${bundle.scenario.id}.pdf`);
  },
};
