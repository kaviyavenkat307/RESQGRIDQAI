import { useMemo, useState } from 'react';
import { PriorityLabel } from '../components/PriorityLabel';
import { DisasterGridMap } from '../maps/DisasterGridMap';
import type { ScenarioBundle } from '../services/api';
import type { GridCell, PriorityCategory } from '../types/resqgrid';

interface GeospatialIntelPageProps {
  bundle: ScenarioBundle;
  selectedCell: GridCell | null;
  onSelectCell: (cell: GridCell) => void;
}

export function GeospatialIntelPage({ bundle, selectedCell, onSelectCell }: GeospatialIntelPageProps) {
  const [riskFilter, setRiskFilter] = useState<PriorityCategory | 'All'>('All');
  const [classFilter, setClassFilter] = useState<string>('All');

  const activeCell = useMemo(
    () => selectedCell || [...bundle.cells].sort((a, b) => b.risk_score - a.risk_score)[0] || null,
    [selectedCell, bundle.cells]
  );

  const cellDetections = useMemo(
    () =>
      activeCell
        ? bundle.detections.filter((d) => d.grid_cell_id === activeCell.id)
        : [],
    [activeCell, bundle.detections]
  );

  return (
    <div className="space-y-5">
      {/* Filter Toolbar */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-lg font-semibold text-[#0B1628]">Geospatial Intelligence &amp; Decision Grid</h1>
          <p className="text-xs text-slate-500">
            Interactive MapLibre vector workspace · {bundle.scenario.data_label} · Click any cell to inspect evidence
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-md">
            {(['All', 'Critical', 'High', 'Moderate', 'Low'] as const).map((tier) => (
              <button
                key={tier}
                type="button"
                onClick={() => setRiskFilter(tier)}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  riskFilter === tier
                    ? 'bg-white text-[#0B1628] shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tier}
              </button>
            ))}
          </div>

          <select
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            aria-label="Filter detections by object class"
            className="text-xs border border-slate-200 rounded-md px-3 py-1.5 bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
          >
            <option value="All">All Object Classes</option>
            <option value="person">People</option>
            <option value="vehicle">Vehicles</option>
            <option value="building">Buildings</option>
            <option value="flooded_road">Flooded Roads</option>
            <option value="debris">Debris</option>
            <option value="rescue_boat">Rescue Boats</option>
          </select>
        </div>
      </div>

      {/* Main Split: Map + Grid Cell Intelligence Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-8">
          <DisasterGridMap
            cells={bundle.cells}
            detections={bundle.detections}
            roads={bundle.roads}
            hospitals={bundle.hospitals}
            shelters={bundle.shelters}
            resources={bundle.resources}
            recommendations={bundle.recommendations}
            selectedCellId={activeCell?.id}
            onSelectCell={onSelectCell}
            riskFilter={riskFilter}
            classFilter={classFilter}
            heightClass="h-[580px]"
            showControls
          />
        </div>

        {/* Cell Intelligence Profile Inspector */}
        <div className="xl:col-span-4 bg-white border border-slate-200 rounded-lg p-4 space-y-4">
          {activeCell ? (
            <>
              <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <div className="text-xs text-slate-500">Decision Grid Cell</div>
                  <div className="text-xl font-mono font-bold text-[#0B1628]">
                    Cell {activeCell.cell_code}
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 mt-0.5 tabular-nums">
                    {activeCell.center_lat.toFixed(5)}, {activeCell.center_lon.toFixed(5)}
                  </div>
                </div>
                <div className="text-right">
                  <PriorityLabel category={activeCell.priority_category} />
                  <div className="text-2xl font-mono font-bold text-[#0B1628] tabular-nums mt-0.5">
                    {activeCell.risk_score.toFixed(1)}
                    <span className="text-xs font-normal text-slate-400"> /100</span>
                  </div>
                </div>
              </div>

              {/* Factor Breakdown */}
              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-700">Scoring Factor Profile (0–100)</div>
                {[
                  ['Human Impact (0.30)', activeCell.estimated_human_impact],
                  ['Damage Severity (0.25)', activeCell.damage_severity],
                  ['Isolation Score (0.20)', activeCell.isolation_score],
                  ['Access Difficulty (0.15)', activeCell.accessibility_difficulty],
                  ['Critical Infra (0.10)', activeCell.critical_infra_impact],
                ].map(([label, val]) => (
                  <div key={String(label)} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="text-slate-600">{label}</span>
                      <span className="font-mono font-medium text-slate-900 tabular-nums">{Number(val).toFixed(0)}</span>
                    </div>
                    <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#0F766E]"
                        style={{ width: `${Math.min(100, Number(val))}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              {/* Situational Attributes */}
              <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-slate-100 text-xs">
                <div>
                  <span className="text-slate-500 block">Flood Depth</span>
                  <span className="font-mono font-semibold text-slate-900 tabular-nums">
                    {activeCell.water_depth_m.toFixed(2)} m ({activeCell.flood_severity}%)
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Est. Residents</span>
                  <span className="font-mono font-semibold text-slate-900 tabular-nums">
                    ~{activeCell.affected_population.toLocaleString()}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Road Access</span>
                  <span className="font-semibold text-slate-900">{activeCell.road_accessibility}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Loc. Uncertainty</span>
                  <span className="font-mono font-semibold text-slate-900 tabular-nums">
                    ±{activeCell.location_uncertainty_m ?? 'N/A'} m
                  </span>
                </div>
              </div>

              {/* Infrastructure & Recommendation */}
              <div className="pt-2 border-t border-slate-100 space-y-2 text-xs">
                <div>
                  <span className="text-slate-500">Nearby Hospitals: </span>
                  <span className="text-slate-800">{activeCell.nearby_hospitals.join(', ')}</span>
                </div>
                <div>
                  <span className="text-slate-500">Nearby Shelters: </span>
                  <span className="text-slate-800">{activeCell.nearby_shelters.join(', ')}</span>
                </div>
                <div>
                  <span className="text-slate-500">Recommended Action: </span>
                  <span className="text-slate-900 font-medium">{activeCell.recommended_action}</span>
                </div>
              </div>

              {/* Cell Detection Evidence */}
              <div className="pt-2 border-t border-slate-100 space-y-2">
                <div className="text-xs font-semibold text-slate-700">
                  Detection Evidence ({cellDetections.length})
                </div>
                {cellDetections.length === 0 ? (
                  <div className="text-xs text-slate-500">No direct object detections pinned in this cell.</div>
                ) : (
                  <div className="space-y-2 max-h-44 overflow-y-auto pr-1">
                    {cellDetections.map((d) => (
                      <div key={d.id} className="text-xs border border-slate-100 rounded p-2 bg-slate-50">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold capitalize text-slate-900">
                            {d.object_class.replace('_', ' ')}
                          </span>
                          <span className="font-mono text-[11px] text-slate-600 tabular-nums">
                            {Math.round(d.confidence * 100)}% conf
                          </span>
                        </div>
                        <div className="text-slate-600 mt-0.5">{d.evidence_note}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="text-sm text-slate-500 py-8 text-center">Select a grid cell on the map to inspect.</div>
          )}
        </div>
      </div>
    </div>
  );
}
