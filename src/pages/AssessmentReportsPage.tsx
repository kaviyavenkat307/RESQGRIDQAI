import { Download, FileJson, FileSpreadsheet, FileText } from 'lucide-react';
import { useState } from 'react';
import { PriorityLabel, ReviewStatusLabel } from '../components/PriorityLabel';
import { api, type ScenarioBundle } from '../services/api';

interface AssessmentReportsPageProps {
  bundle: ScenarioBundle;
}

export function AssessmentReportsPage({ bundle }: AssessmentReportsPageProps) {
  const [exportNote, setExportNote] = useState<string | null>(null);

  const handleCsv = async () => {
    await api.exportCsvOrGeoJson(bundle.scenario.id, 'csv');
    setExportNote('Exported CSV report containing grid intelligence and georeferenced detections.');
  };

  const handleGeoJson = async () => {
    await api.exportCsvOrGeoJson(bundle.scenario.id, 'geojson');
    setExportNote('Exported RFC-7946 GeoJSON FeatureCollection with grid polygons and detection pins.');
  };

  const handlePdf = async () => {
    await api.exportPdfReport(bundle);
    setExportNote('Generated and downloaded PDF Disaster Assessment Report.');
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-lg font-semibold text-[#0B1628]">Assessment Reports &amp; Geospatial Exports</h1>
          <p className="text-xs text-slate-500">
            Audit-ready disaster overview, georeferencing accuracy verification, grid priorities, and approved rescue actions
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-slate-200 bg-white text-slate-800 text-xs font-medium hover:bg-slate-50 cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-[#0F766E]" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={handleGeoJson}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-slate-200 bg-white text-slate-800 text-xs font-medium hover:bg-slate-50 cursor-pointer"
          >
            <FileJson className="w-3.5 h-3.5 text-[#0284C7]" />
            Export GeoJSON
          </button>
          <button
            type="button"
            onClick={handlePdf}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-[#0B1628] text-white text-xs font-medium hover:bg-slate-800 cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" />
            Export PDF Report
          </button>
        </div>
      </div>

      {exportNote && (
        <div className="bg-[#0F766E]/10 border border-[#0F766E]/30 text-[#0F766E] rounded-lg px-4 py-2.5 text-xs font-medium flex items-center gap-2">
          <Download className="w-4 h-4" />
          {exportNote}
        </div>
      )}

      {/* Georeferencing Accuracy Evaluation Module */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h2 className="text-sm font-semibold text-[#0B1628]">Georeferencing Accuracy Evaluation (vs. Ground Reference Points)</h2>
            <p className="text-xs text-slate-500">{bundle.accuracy.evaluation_label}</p>
          </div>
          <span
            className={`text-xs font-semibold ${
              bundle.accuracy.target_met ? 'text-[#0F766E]' : 'text-[#B45309]'
            }`}
          >
            Hackathon Target (&le; 10.0m Mean Error): {bundle.accuracy.target_met ? 'ACHIEVED' : 'NOT MET'}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div>
            <div className="text-xs text-slate-500">Mean Positional Error</div>
            <div className="text-2xl font-mono font-bold text-[#0B1628] tabular-nums mt-0.5">
              {bundle.accuracy.mean_error_m} m
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Median Positional Error</div>
            <div className="text-2xl font-mono font-bold text-[#0B1628] tabular-nums mt-0.5">
              {bundle.accuracy.median_error_m} m
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Maximum Error</div>
            <div className="text-2xl font-mono font-bold text-[#0B1628] tabular-nums mt-0.5">
              {bundle.accuracy.max_error_m} m
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Evaluated Points</div>
            <div className="text-2xl font-mono font-bold text-[#0B1628] tabular-nums mt-0.5">
              {bundle.accuracy.evaluated_points}
            </div>
          </div>
        </div>
      </div>

      {/* Report Preview: Grid Risk & Rescue Plans */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200">
          <h2 className="text-sm font-semibold text-[#0B1628]">Priority Grid Units &amp; Recommended Actions</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th className="py-2.5 px-4 font-medium">Cell</th>
                <th className="py-2.5 px-4 font-medium">Priority</th>
                <th className="py-2.5 px-4 font-medium text-right">Score</th>
                <th className="py-2.5 px-4 font-medium text-right">Depth</th>
                <th className="py-2.5 px-4 font-medium">Review Status</th>
                <th className="py-2.5 px-4 font-medium">Action &amp; Evidence</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {bundle.cells.slice(0, 10).map((cell) => {
                const rec = bundle.recommendations.find((r) => r.grid_cell_id === cell.id);
                return (
                  <tr key={cell.id}>
                    <td className="py-2.5 px-4 font-mono font-semibold text-slate-900">{cell.cell_code}</td>
                    <td className="py-2.5 px-4">
                      <PriorityLabel category={cell.priority_category} />
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold">
                      {cell.risk_score.toFixed(1)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">{cell.water_depth_m.toFixed(1)}m</td>
                    <td className="py-2.5 px-4">
                      {rec ? <ReviewStatusLabel status={rec.review_status} /> : <span className="text-slate-400">Monitoring</span>}
                    </td>
                    <td className="py-2.5 px-4 text-slate-700 max-w-md">{cell.recommended_action}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Report Preview: Georeferenced Detection Log */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200">
          <h2 className="text-sm font-semibold text-[#0B1628]">Georeferenced Detection &amp; Uncertainty Ledger</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th className="py-2.5 px-4 font-medium">Detection ID</th>
                <th className="py-2.5 px-4 font-medium">Object Class</th>
                <th className="py-2.5 px-4 font-medium text-right">Conf.</th>
                <th className="py-2.5 px-4 font-medium">BBox (norm)</th>
                <th className="py-2.5 px-4 font-medium">Coordinates</th>
                <th className="py-2.5 px-4 font-medium">Method / Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {bundle.detections.map((d) => (
                <tr key={d.id}>
                  <td className="py-2 px-4 font-mono text-slate-500">{d.id}</td>
                  <td className="py-2 px-4 font-medium capitalize">{d.object_class.replace('_', ' ')}</td>
                  <td className="py-2 px-4 text-right font-mono tabular-nums">{Math.round(d.confidence * 100)}%</td>
                  <td className="py-2 px-4 font-mono text-[11px] text-slate-500 tabular-nums">
                    [{d.bbox_x}, {d.bbox_y}, {d.bbox_w}, {d.bbox_h}]
                  </td>
                  <td className="py-2 px-4 font-mono tabular-nums">
                    {d.georeferencing_status === 'georeferenced' && d.latitude !== null
                      ? `${d.latitude.toFixed(5)}, ${d.longitude?.toFixed(5)} (±${d.positional_uncertainty_m}m)`
                      : 'Location estimate unavailable'}
                  </td>
                  <td className="py-2 px-4 text-slate-600">{d.georeferencing_method}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
