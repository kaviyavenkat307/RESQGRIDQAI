import { Play } from 'lucide-react';
import { useState } from 'react';
import type { ScenarioBundle } from '../services/api';

interface AgentCenterPageProps {
  bundle: ScenarioBundle;
  onRunPipeline: () => Promise<void>;
  isRunningPipeline: boolean;
}

export function AgentCenterPage({ bundle, onRunPipeline, isRunningPipeline }: AgentCenterPageProps) {
  const latestBatchId = bundle.agent_runs[0]?.run_batch_id;
  const latestRuns = bundle.agent_runs
    .filter((r) => r.run_batch_id === latestBatchId)
    .sort((a, b) => a.step_order - b.step_order);

  const [selectedAgentId, setSelectedAgentId] = useState<string>(latestRuns[0]?.id || '');
  const activeAgent = latestRuns.find((r) => r.id === selectedAgentId) || latestRuns[0];

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-lg font-semibold text-[#0B1628]">Agent Intelligence Center</h1>
          <p className="text-xs text-slate-500">
            5-Agent deterministic &amp; typed orchestration pipeline · Batch {latestBatchId || 'Initial'}
          </p>
        </div>

        <button
          type="button"
          onClick={onRunPipeline}
          disabled={isRunningPipeline}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-[#0F766E] text-white text-sm font-medium hover:bg-[#0D655E] disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
        >
          <Play className="w-4 h-4" />
          {isRunningPipeline ? 'Executing 5-Agent Pipeline...' : 'Execute Full Agent Workflow'}
        </button>
      </div>

      {/* 5-Step Pipeline Cards */}
      <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
        {latestRuns.map((agent) => {
          const selected = activeAgent?.id === agent.id;
          return (
            <button
              key={agent.id}
              type="button"
              onClick={() => setSelectedAgentId(agent.id)}
              className={`text-left p-3.5 rounded-lg border transition-colors cursor-pointer ${
                selected
                  ? 'border-[#0F766E] bg-[#0F766E]/5'
                  : 'border-slate-200 bg-white hover:bg-slate-50'
              }`}
            >
              <div className="flex items-center justify-between text-xs text-slate-500 font-mono">
                <span>Step 0{agent.step_order}</span>
                <span>{agent.duration_ms}ms</span>
              </div>
              <div className="text-sm font-semibold text-[#0B1628] mt-1">{agent.agent_name}</div>
              <div className="text-xs text-slate-600 mt-1 line-clamp-2">{agent.current_task}</div>
              <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-between text-[11px]">
                <span className={agent.status === 'warning' ? 'text-[#B45309] font-medium' : 'text-[#0F766E] font-medium'}>
                  {agent.status === 'warning' ? 'With Warnings' : 'Nominal'}
                </span>
                <span className="font-mono tabular-nums text-slate-600">{Math.round(agent.confidence * 100)}% conf</span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Structured Input / Output & Evidence Inspector */}
      {activeAgent && (
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-base font-semibold text-[#0B1628]">{activeAgent.agent_name} — Structured Telemetry</h2>
              <p className="text-xs text-slate-600 mt-0.5">{activeAgent.current_task}</p>
            </div>
            <div className="flex items-center gap-4 text-xs font-mono text-slate-600 tabular-nums">
              <span>Duration: {activeAgent.duration_ms} ms</span>
              <span>Confidence: {(activeAgent.confidence * 100).toFixed(1)}%</span>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-slate-700">Typed Input Received</div>
              <pre className="bg-slate-50 border border-slate-200 rounded p-3 text-xs font-mono text-slate-800 overflow-x-auto max-h-64">
                {JSON.stringify(activeAgent.input_payload, null, 2)}
              </pre>
            </div>
            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-slate-700">Typed Output Produced</div>
              <pre className="bg-[#0B1628] text-slate-100 rounded p-3 text-xs font-mono overflow-x-auto max-h-64">
                {JSON.stringify(activeAgent.output_payload, null, 2)}
              </pre>
            </div>
          </div>

          <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center gap-2 text-xs">
            <span className="font-medium text-slate-700">Evidence References:</span>
            <span className="font-mono text-slate-600">
              {activeAgent.evidence_references.join(' · ') || 'None'}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
