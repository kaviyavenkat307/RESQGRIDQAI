import { ArrowRight, Play } from 'lucide-react';
import { PriorityLabel, ReviewStatusLabel } from '../components/PriorityLabel';
import { DisasterGridMap } from '../maps/DisasterGridMap';
import type { ScenarioBundle } from '../services/api';
import type { GridCell } from '../types/resqgrid';

interface CommandDashboardPageProps {
  bundle: ScenarioBundle;
  selectedCell: GridCell | null;
  onSelectCell: (cell: GridCell) => void;
  onRunPipeline: () => void;
  isRunningPipeline: boolean;
  onNavigate: (page: string) => void;
}

export function CommandDashboardPage({
  bundle,
  selectedCell,
  onSelectCell,
  onRunPipeline,
  isRunningPipeline,
  onNavigate,
}: CommandDashboardPageProps) {
  const { scenario, cells, detections, roads, resources, hospitals, shelters, recommendations, agent_runs } =
    bundle;

  const criticalCount = cells.filter((c) => c.priority_category === 'Critical').length;
  const affectedPopulation = cells.reduce((sum, c) => sum + c.affected_population, 0);
  const closedRoadsCount = roads.filter((r) => r.status === 'closed').length;
  const availableResourcesCount = resources.filter((r) => r.status === 'available').length;

  const latestBatchId = agent_runs[0]?.run_batch_id;
  const latestBatch = agent_runs
    .filter((r) => r.run_batch_id === latestBatchId)
    .sort((a, b) => a.step_order - b.step_order);
  const commandAgent = latestBatch.find((r) => r.agent_name === 'Command Agent');
  const commandSummary =
    (commandAgent?.output_payload?.assessment_summary as string | undefined) || scenario.summary;

  return (
    <div className="space-y-6">
      {/* Scenario Context Header */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span className="font-semibold text-[#0F766E]">{scenario.data_label}</span>
            <span aria-hidden="true">·</span>
            <span>{scenario.disaster_type}</span>
            <span aria-hidden="true">·</span>
            <span>{scenario.region_name}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">Water Stage {scenario.water_level_m.toFixed(1)}m</span>
          </div>
          <h1 className="text-xl font-semibold text-[#0B1628] text-balance">{scenario.name}</h1>
          <p className="text-sm text-slate-600 max-w-3xl">{scenario.summary}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onRunPipeline}
            disabled={isRunningPipeline}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-[#0F766E] text-white text-sm font-medium hover:bg-[#0D655E] disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Play className="w-4 h-4" />
            {isRunningPipeline ? 'Running Agents...' : 'Run Agent Pipeline'}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('geospatial')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-slate-200 bg-white text-slate-700 text-sm font-medium hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Inspect Grid Map
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* 6-Metric Operational Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { label: 'Affected Grid Cells', value: String(cells.length), sub: '4x4 Decision Grid' },
          { label: 'Critical Priority Cells', value: String(criticalCount), sub: 'Score >= 75/100', tone: 'text-[#B91C1C]' },
          { label: 'Detected Objects', value: String(detections.length), sub: `${detections.filter((d) => d.georeferencing_status === 'georeferenced').length} georeferenced` },
          { label: 'Est. Affected Pop.', value: affectedPopulation.toLocaleString(), sub: 'Demo census estimate' },
          { label: 'Road Closures', value: String(closedRoadsCount), sub: `of ${roads.length} links monitored`, tone: 'text-[#B45309]' },
          { label: 'Rescue Resources', value: String(availableResourcesCount), sub: 'Boats, ALS, SAR, Air' },
        ].map((kpi) => (
          <div key={kpi.label} className="bg-white border border-slate-200 rounded-lg p-3.5">
            <div className="text-xs text-slate-500 truncate">{kpi.label}</div>
            <div className={`text-2xl font-mono font-semibold tabular-nums mt-1 ${kpi.tone || 'text-[#0B1628]'}`}>
              {kpi.value}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5 truncate">{kpi.sub}</div>
          </div>
        ))}
      </div>

      {/* Main Split: Interactive Map + Latest Command Assessment & Agent Timeline */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-7 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#0B1628]">Disaster Decision Grid Overview</h2>
            <span className="text-xs text-slate-500">Click any cell to inspect intelligence</span>
          </div>
          <DisasterGridMap
            cells={cells}
            detections={detections}
            roads={roads}
            hospitals={hospitals}
            shelters={shelters}
            resources={resources}
            recommendations={recommendations}
            selectedCellId={selectedCell?.id}
            onSelectCell={onSelectCell}
            heightClass="h-[430px]"
            showControls={false}
          />
        </div>

        <div className="xl:col-span-5 space-y-5">
          {/* Latest Command Assessment */}
          <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <h2 className="text-sm font-semibold text-[#0B1628]">Latest Command Assessment</h2>
              <button
                type="button"
                onClick={() => onNavigate('agents')}
                className="text-xs font-medium text-[#0F766E] hover:underline cursor-pointer"
              >
                Open Agent Center
              </button>
            </div>
            <p className="text-sm text-slate-700 leading-relaxed">{commandSummary}</p>
            <div className="pt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 font-mono">
              <span>Mean Geo Error: {bundle.accuracy.mean_error_m}m</span>
              <span>Target &le;10m: {bundle.accuracy.target_met ? 'Met' : 'Pending'}</span>
            </div>
          </div>

          {/* Agent Activity Timeline */}
          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5 mb-3">
              <h2 className="text-sm font-semibold text-[#0B1628]">Agent Activity Timeline</h2>
              <span className="text-[11px] font-mono text-slate-500">{latestBatchId || 'Initial Run'}</span>
            </div>
            <div className="space-y-2.5">
              {latestBatch.map((run) => (
                <div key={run.id} className="flex items-start justify-between gap-3 py-1.5 border-b border-slate-100 last:border-0">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono text-slate-400">0{run.step_order}.</span>
                      <span className="text-xs font-semibold text-slate-900">{run.agent_name}</span>
                      <span className="text-[11px] text-slate-400">·</span>
                      <span
                        className={`text-[11px] font-medium ${
                          run.status === 'warning' ? 'text-[#B45309]' : 'text-[#0F766E]'
                        }`}
                      >
                        {run.status === 'warning' ? 'Completed with Warnings' : 'Completed'}
                      </span>
                    </div>
                    <div className="text-xs text-slate-600 truncate mt-0.5 pl-6">{run.current_task}</div>
                  </div>
                  <div className="text-right shrink-0 font-mono text-[11px] text-slate-500 tabular-nums">
                    <div>{run.duration_ms}ms</div>
                    <div>{Math.round(run.confidence * 100)}% conf</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* High-Priority Response Recommendations */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-[#0B1628]">High-Priority Response Recommendations</h2>
            <p className="text-xs text-slate-500">All rescue deployments require human emergency coordinator approval.</p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('planning')}
            className="text-xs font-medium text-[#0F766E] hover:underline cursor-pointer whitespace-nowrap shrink-0"
          >
            Review &amp; Approve Plans
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
                <th className="py-2.5 px-4 font-medium">Rank</th>
                <th className="py-2.5 px-4 font-medium">Grid Cell</th>
                <th className="py-2.5 px-4 font-medium">Priority</th>
                <th className="py-2.5 px-4 font-medium text-right">Score</th>
                <th className="py-2.5 px-4 font-medium">Recommended Action</th>
                <th className="py-2.5 px-4 font-medium">Allocated Units</th>
                <th className="py-2.5 px-4 font-medium">Human Review</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {recommendations.slice(0, 5).map((rec) => (
                <tr key={rec.id} className="hover:bg-slate-50/70">
                  <td className="py-2.5 px-4 font-mono text-xs text-slate-500 tabular-nums">#{rec.rank_order}</td>
                  <td className="py-2.5 px-4 font-mono font-semibold text-slate-900">{rec.cell_code}</td>
                  <td className="py-2.5 px-4">
                    <PriorityLabel category={rec.priority_category} />
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono font-semibold tabular-nums text-slate-900">
                    {rec.risk_score.toFixed(1)}
                  </td>
                  <td className="py-2.5 px-4 text-xs text-slate-700 max-w-md">{rec.suggested_response}</td>
                  <td className="py-2.5 px-4 text-xs text-slate-600">{rec.allocated_resources.join(', ')}</td>
                  <td className="py-2.5 px-4">
                    <ReviewStatusLabel status={rec.review_status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
