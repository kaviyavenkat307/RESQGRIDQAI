import { AlertTriangle, RotateCcw, Sliders } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { DisasterGridMap } from '../maps/DisasterGridMap';
import { api, type ScenarioBundle } from '../services/api';
import type { SimulationComparisonResult, SimulationParameters } from '../types/resqgrid';

interface WhatIfSimulatorPageProps {
  bundle: ScenarioBundle;
}

const DEFAULT_SIM_PARAMS: SimulationParameters = {
  water_level_m: 2.4,
  road_availability_pct: 55,
  bridge_status: 'restricted',
  rescue_boats: 3,
  ambulances: 3,
  rescue_teams: 2,
  shelter_capacity_pct: 100,
  population_multiplier: 1.0,
};

export function WhatIfSimulatorPage({ bundle }: WhatIfSimulatorPageProps) {
  const [params, setParams] = useState<SimulationParameters>({
    ...DEFAULT_SIM_PARAMS,
    water_level_m: bundle.scenario.water_level_m,
  });
  const [result, setResult] = useState<SimulationComparisonResult | null>(null);
  const [running, setRunning] = useState(false);

  const runSim = async (nextParams: SimulationParameters) => {
    setRunning(true);
    try {
      const res = await api.runSimulation(bundle.scenario.id, nextParams);
      setResult(res);
    } finally {
      setRunning(false);
    }
  };

  useEffect(() => {
    runSim(params);
  }, [bundle.scenario.id]);

  const handleReset = () => {
    const resetParams = { ...DEFAULT_SIM_PARAMS, water_level_m: bundle.scenario.water_level_m };
    setParams(resetParams);
    runSim(resetParams);
  };

  const chartData = result
    ? [
        {
          metric: 'Critical Cells',
          Original: result.original_summary.critical_cells,
          Simulated: result.simulated_summary.critical_cells,
        },
        {
          metric: 'High Cells',
          Original: result.original_summary.high_cells,
          Simulated: result.simulated_summary.high_cells,
        },
        {
          metric: 'Closed Roads',
          Original: result.original_summary.closed_roads,
          Simulated: result.simulated_summary.closed_roads,
        },
        {
          metric: 'Mean Risk Score',
          Original: result.original_summary.mean_risk_score,
          Simulated: result.simulated_summary.mean_risk_score,
        },
      ]
    : [];

  return (
    <div className="space-y-6">
      {/* Explicit Simulation Notice */}
      <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-[#B45309] shrink-0 mt-0.5" />
          <div>
            <h1 className="text-base font-semibold text-[#0B1628]">What-If Rescue Scenario Simulator</h1>
            <p className="text-xs text-amber-900 mt-0.5">
              SIMULATED SCENARIO ENVIRONMENT — Parameter changes model operational sensitivity and do not represent a real-world hydrological forecast.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleReset}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-amber-300 bg-white text-slate-800 text-xs font-medium hover:bg-amber-100 cursor-pointer whitespace-nowrap shrink-0"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Reset to Baseline
        </button>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left Control Column */}
        <div className="xl:col-span-4 bg-white border border-slate-200 rounded-lg p-4 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
            <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#0B1628]">
              <Sliders className="w-4 h-4 text-[#0F766E]" />
              Scenario Parameters
            </span>
            {running && <span className="text-xs font-mono text-[#0F766E]">Updating...</span>}
          </div>

          <div className="space-y-3 text-xs">
            <label className="block space-y-1">
              <div className="flex justify-between">
                <span className="text-slate-700 font-medium">Flood Water Level</span>
                <span className="font-mono font-semibold tabular-nums">{params.water_level_m.toFixed(1)} m</span>
              </div>
              <input
                type="range"
                min={0.5}
                max={4.5}
                step={0.1}
                value={params.water_level_m}
                onChange={(e) => setParams((p) => ({ ...p, water_level_m: Number(e.target.value) }))}
                className="w-full accent-[#0F766E]"
              />
            </label>

            <label className="block space-y-1">
              <div className="flex justify-between">
                <span className="text-slate-700 font-medium">Road Network Availability</span>
                <span className="font-mono font-semibold tabular-nums">{params.road_availability_pct}%</span>
              </div>
              <input
                type="range"
                min={10}
                max={100}
                step={5}
                value={params.road_availability_pct}
                onChange={(e) => setParams((p) => ({ ...p, road_availability_pct: Number(e.target.value) }))}
                className="w-full accent-[#0F766E]"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-slate-700 font-medium block">River Bridge Status</span>
              <select
                value={params.bridge_status}
                onChange={(e) =>
                  setParams((p) => ({ ...p, bridge_status: e.target.value as SimulationParameters['bridge_status'] }))
                }
                className="w-full border border-slate-200 rounded px-2.5 py-1.5 bg-white"
              >
                <option value="intact">Intact &amp; Passable</option>
                <option value="restricted">Restricted / Partially Flooded</option>
                <option value="collapsed">Collapsed / Impassable</option>
              </select>
            </label>

            <div className="grid grid-cols-3 gap-2 pt-1">
              <label className="space-y-1">
                <span className="text-slate-600 block">Boats</span>
                <input
                  type="number"
                  min={0}
                  max={15}
                  value={params.rescue_boats}
                  onChange={(e) => setParams((p) => ({ ...p, rescue_boats: Number(e.target.value) }))}
                  className="w-full border border-slate-200 rounded px-2 py-1 font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-600 block">Ambulances</span>
                <input
                  type="number"
                  min={0}
                  max={15}
                  value={params.ambulances}
                  onChange={(e) => setParams((p) => ({ ...p, ambulances: Number(e.target.value) }))}
                  className="w-full border border-slate-200 rounded px-2 py-1 font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-600 block">SAR Teams</span>
                <input
                  type="number"
                  min={0}
                  max={15}
                  value={params.rescue_teams}
                  onChange={(e) => setParams((p) => ({ ...p, rescue_teams: Number(e.target.value) }))}
                  className="w-full border border-slate-200 rounded px-2 py-1 font-mono"
                />
              </label>
            </div>

            <label className="block space-y-1">
              <div className="flex justify-between">
                <span className="text-slate-700 font-medium">Shelter Capacity Factor</span>
                <span className="font-mono font-semibold tabular-nums">{params.shelter_capacity_pct}%</span>
              </div>
              <input
                type="range"
                min={50}
                max={150}
                step={5}
                value={params.shelter_capacity_pct}
                onChange={(e) => setParams((p) => ({ ...p, shelter_capacity_pct: Number(e.target.value) }))}
                className="w-full accent-[#0F766E]"
              />
            </label>

            <label className="block space-y-1">
              <div className="flex justify-between">
                <span className="text-slate-700 font-medium">Affected Population Multiplier</span>
                <span className="font-mono font-semibold tabular-nums">{params.population_multiplier.toFixed(2)}x</span>
              </div>
              <input
                type="range"
                min={0.5}
                max={1.8}
                step={0.05}
                value={params.population_multiplier}
                onChange={(e) => setParams((p) => ({ ...p, population_multiplier: Number(e.target.value) }))}
                className="w-full accent-[#0F766E]"
              />
            </label>

            <button
              type="button"
              onClick={() => runSim(params)}
              disabled={running}
              className="w-full py-2 px-4 rounded-md bg-[#0B1628] text-white font-medium hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
            >
              {running ? 'Recalculating Grid & Routes...' : 'Run Simulation'}
            </button>
          </div>
        </div>

        {/* Right Output Column */}
        <div className="xl:col-span-8 space-y-5">
          {result && (
            <>
              {/* Explanation & Delta Cards */}
              <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
                <div className="text-xs font-semibold text-[#0F766E]">Simulation Delta Analysis</div>
                <p className="text-sm text-slate-800">{result.explanation}</p>
                {result.newly_critical_cells.length > 0 && (
                  <div className="text-xs text-[#B91C1C] font-medium">
                    Newly Critical Cells: {result.newly_critical_cells.join(', ')}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                {/* Bar Chart Comparison */}
                <div className="bg-white border border-slate-200 rounded-lg p-4">
                  <div className="text-xs font-semibold text-slate-700 mb-3">Original vs. Simulated Scenario</div>
                  <div className="h-56">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={chartData} margin={{ top: 5, right: 10, left: -16, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                        <XAxis dataKey="metric" tick={{ fontSize: 11, fill: '#334155' }} />
                        <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                        <Tooltip />
                        <Legend wrapperStyle={{ fontSize: 11 }} />
                        <Bar dataKey="Original" fill="#64748B" />
                        <Bar dataKey="Simulated" fill="#0F766E" />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                {/* Simulated Grid Map */}
                <DisasterGridMap
                  cells={result.simulated_cells}
                  detections={bundle.detections}
                  roads={bundle.roads}
                  hospitals={bundle.hospitals}
                  shelters={bundle.shelters}
                  resources={bundle.resources}
                  heightClass="h-[260px]"
                  showControls={false}
                />
              </div>

              {/* Priority & Route Shifts */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-2">
                  <div className="text-xs font-semibold text-[#0B1628]">Priority Score Shifts</div>
                  {result.changed_priorities.length === 0 ? (
                    <div className="text-xs text-slate-500">No significant cell score shifts (&ge;2 pts).</div>
                  ) : (
                    <div className="space-y-2 text-xs">
                      {result.changed_priorities.map((c) => (
                        <div key={c.cell_code} className="border-b border-slate-100 pb-1.5 last:border-0">
                          <div className="flex justify-between font-mono font-semibold text-slate-900">
                            <span>Cell {c.cell_code}</span>
                            <span>
                              {c.original_score.toFixed(1)} &rarr; {c.simulated_score.toFixed(1)}
                            </span>
                          </div>
                          <div className="text-slate-600">{c.explanation}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-2">
                  <div className="text-xs font-semibold text-[#0B1628]">Changed Rescue Routes</div>
                  {result.changed_routes.length === 0 ? (
                    <div className="text-xs text-slate-500">All primary rescue corridors remain unchanged.</div>
                  ) : (
                    <div className="space-y-2 text-xs">
                      {result.changed_routes.map((rt) => (
                        <div key={rt.cell_code} className="border-b border-slate-100 pb-1.5 last:border-0">
                          <div className="font-mono font-semibold text-slate-900">Cell {rt.cell_code}</div>
                          <div className="text-slate-500">Orig: {rt.original_route}</div>
                          <div className="text-[#0F766E] font-medium">Sim: {rt.simulated_route}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
