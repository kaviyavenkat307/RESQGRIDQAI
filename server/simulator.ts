import crypto from 'crypto';
import type {
  GridCell,
  Hospital,
  RescueResource,
  RoadSegment,
  Shelter,
  SimulationComparisonResult,
  SimulationParameters,
} from '../src/types/resqgrid.ts';
import { generateDeterministicRescuePlan } from './planning.ts';
import { buildCellReasoningSummary, calculateCellRiskScore, clampScore } from './risk_grid.ts';

export function runWhatIfSimulation(params: {
  scenarioId: string;
  baseWaterLevelM: number;
  simParams: SimulationParameters;
  originalCells: GridCell[];
  originalRoads: RoadSegment[];
  originalResources: RescueResource[];
  originalShelters: Shelter[];
  originalHospitals: Hospital[];
}): SimulationComparisonResult {
  const { simParams } = params;
  const waterDelta = simParams.water_level_m - params.baseWaterLevelM;

  // 1. Adjust road segments under simulated water level, road availability %, and bridge status
  const simulatedRoads: RoadSegment[] = params.originalRoads.map((road, idx) => {
    let status = road.status;
    let depth = Math.max(0, road.water_depth_m + waterDelta);

    if (road.is_bridge) {
      if (simParams.bridge_status === 'collapsed') {
        status = 'closed';
        depth = Math.max(depth, 2.2);
      } else if (simParams.bridge_status === 'restricted') {
        status = 'partially_flooded';
      } else if (waterDelta < -0.4) {
        status = 'passable';
      }
    } else {
      if (depth >= 0.7) status = 'closed';
      else if (depth >= 0.25) status = 'partially_flooded';
      else status = 'passable';

      // Apply road availability slider deterministically across non-bridge segments
      const roadThreshold = Math.round((params.originalRoads.length * simParams.road_availability_pct) / 100);
      if (idx >= roadThreshold && status === 'passable') {
        status = 'closed';
      } else if (idx < roadThreshold && simParams.road_availability_pct >= 85 && waterDelta <= 0 && !road.is_bridge) {
        status = 'passable';
      }
    }

    return { ...road, status, water_depth_m: Number(depth.toFixed(2)) };
  });

  // 2. Adjust simulated resource fleet counts
  const simulatedResources: RescueResource[] = [];
  for (let i = 0; i < simParams.rescue_boats; i++) {
    simulatedResources.push({
      id: `sim-boat-${i}`,
      scenario_id: params.scenarioId,
      name: `Sim Swiftwater Boat #${i + 1}`,
      resource_type: 'rescue_boat',
      capacity: 8,
      status: 'available',
      base_lat: params.originalCells[0]?.center_lat ?? 28.415,
      base_lon: params.originalCells[0]?.center_lon ?? -81.584,
      assigned_cell_id: null,
    });
  }
  for (let i = 0; i < simParams.ambulances; i++) {
    simulatedResources.push({
      id: `sim-amb-${i}`,
      scenario_id: params.scenarioId,
      name: `Sim ALS Ambulance #${i + 1}`,
      resource_type: 'ambulance',
      capacity: 2,
      status: 'available',
      base_lat: params.originalCells[0]?.center_lat ?? 28.415,
      base_lon: params.originalCells[0]?.center_lon ?? -81.584,
      assigned_cell_id: null,
    });
  }
  for (let i = 0; i < simParams.rescue_teams; i++) {
    simulatedResources.push({
      id: `sim-team-${i}`,
      scenario_id: params.scenarioId,
      name: `Sim SAR Team #${i + 1}`,
      resource_type: 'sar_team',
      capacity: 6,
      status: 'available',
      base_lat: params.originalCells[0]?.center_lat ?? 28.415,
      base_lon: params.originalCells[0]?.center_lon ?? -81.584,
      assigned_cell_id: null,
    });
  }

  // 3. Adjust shelters by capacity percentage
  const simulatedShelters: Shelter[] = params.originalShelters.map((s) => {
    const newCap = Math.max(20, Math.round((s.capacity * simParams.shelter_capacity_pct) / 100));
    return {
      ...s,
      capacity: newCap,
      status: s.current_occupancy >= newCap ? 'closed' : s.current_occupancy >= newCap * 0.85 ? 'near_capacity' : 'open',
    };
  });

  // 4. Recalculate every grid cell
  const roadPassableRatio =
    simulatedRoads.length > 0
      ? simulatedRoads.filter((r) => r.status === 'passable').length / simulatedRoads.length
      : 0.5;
  const bridgePenalty = simParams.bridge_status === 'collapsed' ? 22 : simParams.bridge_status === 'restricted' ? 10 : -5;
  const resourceMitigation = Math.min(18, (simParams.rescue_boats * 2 + simParams.rescue_teams * 1.5) - 10);

  const simulatedCells: GridCell[] = params.originalCells.map((cell) => {
    const simDepth = Math.max(0, Number((cell.water_depth_m + waterDelta).toFixed(2)));
    const simFloodSeverity = clampScore(cell.flood_severity + waterDelta * 18);
    const simPop = Math.max(0, Math.round(cell.affected_population * simParams.population_multiplier));
    const simHumanImpact = clampScore(
      cell.estimated_human_impact * simParams.population_multiplier + waterDelta * 8
    );
    const simDamage = clampScore(cell.damage_severity + waterDelta * 12);
    const simIsolation = clampScore(
      cell.isolation_score + waterDelta * 14 + (1 - roadPassableRatio) * 25 + bridgePenalty * 0.5
    );
    const simAccessDiff = clampScore(
      cell.accessibility_difficulty +
        (1 - roadPassableRatio) * 30 +
        bridgePenalty -
        resourceMitigation * 0.4
    );
    const simInfra = clampScore(cell.critical_infra_impact + (simParams.bridge_status === 'collapsed' ? 10 : 0) + waterDelta * 6);

    const { score, category } = calculateCellRiskScore({
      human_impact: simHumanImpact,
      damage_severity: simDamage,
      isolation_score: simIsolation,
      accessibility_difficulty: simAccessDiff,
      critical_infra_impact: simInfra,
    });

    const roadAccess =
      simDepth >= 0.85 || simAccessDiff >= 75
        ? 'Impassable'
        : simDepth >= 0.35 || simAccessDiff >= 48
        ? 'Partially Blocked'
        : 'Passable';

    return {
      ...cell,
      water_depth_m: simDepth,
      flood_severity: simFloodSeverity,
      affected_population: simPop,
      estimated_human_impact: simHumanImpact,
      damage_severity: simDamage,
      isolation_score: simIsolation,
      accessibility_difficulty: simAccessDiff,
      critical_infra_impact: simInfra,
      road_accessibility: roadAccess,
      risk_score: score,
      priority_category: category,
      reasoning_summary: buildCellReasoningSummary({
        cell_code: cell.cell_code,
        affected_population: simPop,
        water_depth_m: simDepth,
        road_accessibility: roadAccess,
        detection_count: cell.detection_count,
        score,
        category,
      }),
      is_simulated: true,
    };
  });

  // 5. Generate original vs simulated plans to detect route & priority deltas
  const originalPlan = generateDeterministicRescuePlan({
    scenarioId: params.scenarioId,
    cells: params.originalCells,
    roads: params.originalRoads,
    resources: params.originalResources,
    shelters: params.originalShelters,
    hospitals: params.originalHospitals,
  });

  const simulatedPlan = generateDeterministicRescuePlan({
    scenarioId: params.scenarioId,
    cells: simulatedCells,
    roads: simulatedRoads,
    resources: simulatedResources,
    shelters: simulatedShelters,
    hospitals: params.originalHospitals,
  });

  const newlyCriticalCells = simulatedCells
    .filter((sc) => {
      const orig = params.originalCells.find((oc) => oc.id === sc.id);
      return sc.priority_category === 'Critical' && orig && orig.priority_category !== 'Critical';
    })
    .map((c) => c.cell_code);

  const changedPriorities = simulatedCells
    .map((sc) => {
      const orig = params.originalCells.find((oc) => oc.id === sc.id)!;
      const delta = Number((sc.risk_score - orig.risk_score).toFixed(1));
      return {
        cell_code: sc.cell_code,
        original_score: orig.risk_score,
        simulated_score: sc.risk_score,
        original_priority: orig.priority_category,
        simulated_priority: sc.priority_category,
        explanation:
          delta >= 0
            ? `+${delta} pts (${orig.priority_category} -> ${sc.priority_category}) driven by ${simDepthStr(sc.water_depth_m - orig.water_depth_m)} depth & bridge/road state`
            : `${delta} pts (${orig.priority_category} -> ${sc.priority_category}) mitigated by lower water / open corridors`,
      };
    })
    .filter((item) => Math.abs(item.simulated_score - item.original_score) >= 2.0)
    .sort((a, b) => Math.abs(b.simulated_score - b.original_score) - Math.abs(a.simulated_score - a.original_score))
    .slice(0, 8);

  const changedRoutes = simulatedPlan
    .map((sp) => {
      const op = originalPlan.find((o) => o.cell_code === sp.cell_code);
      if (!op || op.route_summary === sp.route_summary) return null;
      return {
        cell_code: sp.cell_code,
        original_route: op.route_summary,
        simulated_route: sp.route_summary,
      };
    })
    .filter((x): x is { cell_code: string; original_route: string; simulated_route: string } => x !== null);

  const summarize = (cells: GridCell[], roads: RoadSegment[], shelters: Shelter[]) => ({
    critical_cells: cells.filter((c) => c.priority_category === 'Critical').length,
    high_cells: cells.filter((c) => c.priority_category === 'High').length,
    mean_risk_score: Number((cells.reduce((s, c) => s + c.risk_score, 0) / Math.max(1, cells.length)).toFixed(1)),
    passable_roads: roads.filter((r) => r.status === 'passable').length,
    closed_roads: roads.filter((r) => r.status === 'closed').length,
    total_affected_population: cells.reduce((s, c) => s + c.affected_population, 0),
    available_shelter_spots: shelters.reduce(
      (s, sh) => s + (sh.status !== 'closed' ? Math.max(0, sh.capacity - sh.current_occupancy) : 0),
      0
    ),
  });

  const origSummary = summarize(params.originalCells, params.originalRoads, params.originalShelters);
  const simSummary = summarize(simulatedCells, simulatedRoads, simulatedShelters);

  const explanation = `Simulated scenario (${simParams.water_level_m.toFixed(1)}m water level, bridge ${simParams.bridge_status}, ${simParams.rescue_boats} boats, ${simParams.ambulances} ambulances): Critical cells changed from ${origSummary.critical_cells} to ${simSummary.critical_cells}. Mean grid risk shifted from ${origSummary.mean_risk_score} to ${simSummary.mean_risk_score}. ${newlyCriticalCells.length > 0 ? `Newly critical cells: ${newlyCriticalCells.join(', ')}.` : 'No additional cells crossed into Critical threshold.'}`;

  return {
    id: `sim-${crypto.randomUUID().slice(0, 8)}`,
    scenario_id: params.scenarioId,
    is_simulated: true,
    disclaimer: 'SIMULATED WHAT-IF SCENARIO — For planning exploration only; not a real-world hydrological forecast.',
    parameters: simParams,
    original_summary: origSummary,
    simulated_summary: simSummary,
    newly_critical_cells: newlyCriticalCells,
    changed_routes: changedRoutes,
    changed_priorities: changedPriorities,
    simulated_cells: simulatedCells,
    explanation,
    created_at: new Date().toISOString(),
  };
}

function simDepthStr(delta: number): string {
  return `${delta >= 0 ? '+' : ''}${delta.toFixed(1)}m`;
}
