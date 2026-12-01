import {
  Activity,
  Bot,
  ClipboardCheck,
  FileText,
  FlaskConical,
  LayoutDashboard,
  Map as MapIcon,
  Menu,
  RotateCcw,
  Video,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { AgentCenterPage } from './pages/AgentCenterPage';
import { AssessmentReportsPage } from './pages/AssessmentReportsPage';
import { CommandDashboardPage } from './pages/CommandDashboardPage';
import { DroneVisionPage } from './pages/DroneVisionPage';
import { GeospatialIntelPage } from './pages/GeospatialIntelPage';
import { RescuePlanningPage } from './pages/RescuePlanningPage';
import { WhatIfSimulatorPage } from './pages/WhatIfSimulatorPage';
import { api, type ScenarioBundle } from './services/api';
import type { GridCell } from './types/resqgrid';

type PageId =
  | 'dashboard'
  | 'geospatial'
  | 'vision'
  | 'agents'
  | 'planning'
  | 'simulator'
  | 'reports';

const NAV_ITEMS: Array<{ id: PageId; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'dashboard', label: 'Command Dashboard', icon: LayoutDashboard },
  { id: 'geospatial', label: 'Geospatial Intel', icon: MapIcon },
  { id: 'vision', label: 'Drone & Vision', icon: Video },
  { id: 'agents', label: 'Agent Center', icon: Bot },
  { id: 'planning', label: 'Rescue Planning', icon: ClipboardCheck },
  { id: 'simulator', label: 'What-If Simulator', icon: FlaskConical },
  { id: 'reports', label: 'Assessment Reports', icon: FileText },
];

export default function App() {
  const [activePage, setActivePage] = useState<PageId>('dashboard');
  const [bundle, setBundle] = useState<ScenarioBundle | null>(null);
  const [selectedCell, setSelectedCell] = useState<GridCell | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [runningPipeline, setRunningPipeline] = useState(false);
  const [loadingDemo, setLoadingDemo] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const loadInitial = useCallback(async () => {
    setError(null);
    try {
      const { scenarios } = await api.getScenarios();
      const targetId = scenarios[0]?.id;
      if (!targetId) {
        const demo = await api.loadDemoScenario();
        setBundle(demo);
        setSelectedCell(demo.cells[0] || null);
      } else {
        const detail = await api.getScenarioDetail(targetId);
        setBundle(detail);
        setSelectedCell((prev) =>
          prev ? detail.cells.find((c) => c.id === prev.id) || detail.cells[0] || null : detail.cells[0] || null
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to connect to RESQGRID backend.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadInitial();
  }, [loadInitial]);

  const handleLoadDemo = async () => {
    setLoadingDemo(true);
    try {
      const demo = await api.loadDemoScenario();
      setBundle(demo);
      setSelectedCell(demo.cells[0] || null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load demo scenario');
    } finally {
      setLoadingDemo(false);
    }
  };

  const handleRunPipeline = async () => {
    if (!bundle) return;
    setRunningPipeline(true);
    try {
      await api.startAgentAnalysis(bundle.scenario.id);
      await loadInitial();
    } finally {
      setRunningPipeline(false);
    }
  };

  const currentNav = NAV_ITEMS.find((n) => n.id === activePage);

  return (
    <div className="min-h-screen flex bg-[#F6F7F9] text-[#0F172A]">
      {/* Deep Navy Left Navigation Rail */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-60 bg-[#0B1628] text-slate-100 flex flex-col transition-transform lg:static lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-14 px-5 flex items-center justify-between border-b border-slate-800">
          <span className="font-display text-base font-bold tracking-tight text-white whitespace-nowrap">
            RESQGRID AI
          </span>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden text-slate-400 hover:text-white"
            aria-label="Close navigation"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActivePage(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#0F766E] text-white'
                    : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800 text-[11px] text-slate-400 space-y-1">
          <div className="text-slate-300 font-medium">Observe &rarr; Detect &rarr; Locate</div>
          <div>Understand &rarr; Prioritize &rarr; Respond</div>
        </div>
      </aside>

      {/* Main Workspace */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Clean 3-Zone Top Header */}
        <header className="h-14 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-6 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 rounded border border-slate-200 text-slate-700"
              aria-label="Open navigation"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-xs sm:text-sm truncate">
              <span className="text-slate-500 hidden sm:inline">Operations</span>
              <span className="text-slate-400 hidden sm:inline">/</span>
              <span className="font-semibold text-[#0B1628] truncate">{currentNav?.label}</span>
            </div>
          </div>

          <div className="hidden md:flex items-center gap-2 text-xs text-slate-500 whitespace-nowrap">
            <Activity className="w-3.5 h-3.5 text-[#0F766E]" />
            <span>{bundle ? bundle.scenario.data_label : 'Loading Scenario'}</span>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={handleLoadDemo}
              disabled={loadingDemo}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[#0B1628] text-white text-xs font-medium hover:bg-slate-800 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <RotateCcw className={`w-3.5 h-3.5 ${loadingDemo ? 'animate-spin' : ''}`} />
              {loadingDemo ? 'Loading Demo...' : 'Load Demo Scenario'}
            </button>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          {loading ? (
            <div className="bg-white border border-slate-200 rounded-lg p-12 text-center text-sm text-slate-500">
              Initializing RESQGRID AI geospatial intelligence &amp; SQLite database...
            </div>
          ) : error || !bundle ? (
            <div className="bg-white border border-red-200 rounded-lg p-8 text-center space-y-3">
              <div className="text-sm font-semibold text-red-700">{error || 'Scenario data unavailable.'}</div>
              <button
                type="button"
                onClick={handleLoadDemo}
                className="px-4 py-2 rounded-md bg-[#0F766E] text-white text-xs font-medium cursor-pointer"
              >
                Retry Demo Initialization
              </button>
            </div>
          ) : (
            <>
              {activePage === 'dashboard' && (
                <CommandDashboardPage
                  bundle={bundle}
                  selectedCell={selectedCell}
                  onSelectCell={(cell) => {
                    setSelectedCell(cell);
                    setActivePage('geospatial');
                  }}
                  onRunPipeline={handleRunPipeline}
                  isRunningPipeline={runningPipeline}
                  onNavigate={(p) => setActivePage(p as PageId)}
                />
              )}
              {activePage === 'geospatial' && (
                <GeospatialIntelPage
                  bundle={bundle}
                  selectedCell={selectedCell}
                  onSelectCell={setSelectedCell}
                />
              )}
              {activePage === 'vision' && (
                <DroneVisionPage bundle={bundle} onRefresh={loadInitial} />
              )}
              {activePage === 'agents' && (
                <AgentCenterPage
                  bundle={bundle}
                  onRunPipeline={handleRunPipeline}
                  isRunningPipeline={runningPipeline}
                />
              )}
              {activePage === 'planning' && (
                <RescuePlanningPage bundle={bundle} onRefresh={loadInitial} />
              )}
              {activePage === 'simulator' && <WhatIfSimulatorPage bundle={bundle} />}
              {activePage === 'reports' && <AssessmentReportsPage bundle={bundle} />}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
