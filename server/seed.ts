import type { DatabaseSync } from 'node:sqlite';
import type {
  DetectionRecord,
  GridCell,
  Hospital,
  RescueResource,
  RoadSegment,
  Shelter,
} from '../src/types/resqgrid.ts';
import { runAgenticWorkflow } from './agents.ts';
import { evaluateGeoreferencingAccuracy, projectPixelToGeo } from './georeferencing.ts';
import {
  buildCellReasoningSummary,
  calculateCellRiskScore,
  DEFAULT_SCORING_WEIGHTS,
  PROTOTYPE_WEIGHT_DISCLAIMER,
} from './risk_grid.ts';

export const DEMO_SCENARIO_ID = 'demo-valverde-flood-2026';

export function ensureDemoSeeded(db: DatabaseSync, forceReset = false): string {
  const existing = db
    .prepare('SELECT id FROM disaster_scenarios WHERE id = ?')
    .get(DEMO_SCENARIO_ID) as { id: string } | undefined;

  if (existing && !forceReset) {
    return existing.id;
  }

  if (forceReset) {
    db.prepare('DELETE FROM disaster_scenarios WHERE id = ?').run(DEMO_SCENARIO_ID);
  }

  const now = new Date().toISOString();

  // 1. Seed default coordinator user
  db.prepare(
    `INSERT OR IGNORE INTO users (id, name, role, email, created_at) VALUES (?, ?, ?, ?, ?)`
  ).run('usr-coord-1', 'Emergency Operations Coordinator', 'coordinator', 'ops@resqgrid.demo', now);

  // 2. Seed demo disaster scenario
  db.prepare(
    `INSERT INTO disaster_scenarios (id, name, disaster_type, region_name, center_lat, center_lon, water_level_m, is_demo, data_label, status, summary, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    DEMO_SCENARIO_ID,
    'Valverde River Basin Flash Flood',
    'Urban Riverine Flood',
    'Valverde Corridor (Demo Region)',
    28.415,
    -81.584,
    2.4,
    1,
    'DEMONSTRATION FLOOD SCENARIO',
    'active_assessment',
    'Simulated riverine flood event across a 16-cell urban valley decision grid with pre/post satellite imagery, UAV reconnaissance frames, road closures, and deterministic rescue routing.',
    now
  );

  // 3. Seed Hospitals (3)
  const hospitals: Hospital[] = [
    {
      id: 'hosp-1',
      scenario_id: DEMO_SCENARIO_ID,
      name: 'Valverde General Medical Center',
      latitude: 28.4235,
      longitude: -81.5735,
      er_beds_available: 18,
      trauma_level: 'Level I Trauma',
      status: 'operational',
    },
    {
      id: 'hosp-2',
      scenario_id: DEMO_SCENARIO_ID,
      name: 'St. Jude Riverfront Clinic',
      latitude: 28.4138,
      longitude: -81.5895,
      er_beds_available: 4,
      trauma_level: 'Urgent Care',
      status: 'limited',
    },
    {
      id: 'hosp-3',
      scenario_id: DEMO_SCENARIO_ID,
      name: 'Northridge Regional Hospital',
      latitude: 28.429,
      longitude: -81.594,
      er_beds_available: 24,
      trauma_level: 'Level II Trauma',
      status: 'operational',
    },
  ];
  const insertHospital = db.prepare(
    `INSERT INTO hospitals (id, scenario_id, name, latitude, longitude, er_beds_available, trauma_level, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  );
  for (const h of hospitals) {
    insertHospital.run(h.id, h.scenario_id, h.name, h.latitude, h.longitude, h.er_beds_available, h.trauma_level, h.status);
  }

  // 4. Seed Shelters (4)
  const shelters: Shelter[] = [
    {
      id: 'sh-1',
      scenario_id: DEMO_SCENARIO_ID,
      name: 'Eastside High School Shelter',
      latitude: 28.4242,
      longitude: -81.5715,
      capacity: 320,
      current_occupancy: 145,
      status: 'open',
    },
    {
      id: 'sh-2',
      scenario_id: DEMO_SCENARIO_ID,
      name: 'Northridge Civic Auditorium',
      latitude: 28.4282,
      longitude: -81.5892,
      capacity: 450,
      current_occupancy: 210,
      status: 'open',
    },
    {
      id: 'sh-3',
      scenario_id: DEMO_SCENARIO_ID,
      name: 'South Park Community Gymnasium',
      latitude: 28.4025,
      longitude: -81.5745,
      capacity: 180,
      current_occupancy: 158,
      status: 'near_capacity',
    },
    {
      id: 'sh-4',
      scenario_id: DEMO_SCENARIO_ID,
      name: 'Westbank Elementary Annex',
      latitude: 28.4105,
      longitude: -81.5985,
      capacity: 150,
      current_occupancy: 150,
      status: 'closed',
    },
  ];
  const insertShelter = db.prepare(
    `INSERT INTO shelters (id, scenario_id, name, latitude, longitude, capacity, current_occupancy, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  );
  for (const s of shelters) {
    insertShelter.run(s.id, s.scenario_id, s.name, s.latitude, s.longitude, s.capacity, s.current_occupancy, s.status);
  }

  // 5. Seed Rescue Resources (9)
  const resources: RescueResource[] = [
    {
      id: 'res-boat-1',
      scenario_id: DEMO_SCENARIO_ID,
      name: 'Swiftwater Boat Unit Alpha',
      resource_type: 'rescue_boat',
      capacity: 8,
      status: 'available',
      base_lat: 28.421,
      base_lon: -81.576,
      assigned_cell_id: null,
    },
    {
      id: 'res-boat-2',
      scenario_id: DEMO_SCENARIO_ID,
      name: 'Swiftwater Boat Unit Bravo',
      resource_type: 'rescue_boat',
      capacity: 8,
      status: 'available',
      base_lat: 28.418,
      base_lon: -81.578,
      assigned_cell_id: null,
    },
    {
      id: 'res-boat-3',
      scenario_id: DEMO_SCENARIO_ID,
      name: 'Zodiac Shallow-Draft Team 3',
      resource_type: 'rescue_boat',
      capacity: 6,
      status: 'available',
      base_lat: 28.408,
      base_lon: -81.576,
      assigned_cell_id: null,
    },
    {
      id: 'res-amb-1',
      scenario_id: DEMO_SCENARIO_ID,
      name: 'ALS Ambulance 104',
      resource_type: 'ambulance',
      capacity: 2,
      status: 'available',
      base_lat: 28.4235,
      base_lon: -81.5735,
      assigned_cell_id: null,
    },
    {
      id: 'res-amb-2',
      scenario_id: DEMO_SCENARIO_ID,
      name: 'ALS Ambulance 109',
      resource_type: 'ambulance',
      capacity: 2,
      status: 'available',
      base_lat: 28.429,
      base_lon: -81.594,
      assigned_cell_id: null,
    },
    {
      id: 'res-amb-3',
      scenario_id: DEMO_SCENARIO_ID,
      name: 'ALS Ambulance 112',
      resource_type: 'ambulance',
      capacity: 2,
      status: 'available',
      base_lat: 28.4025,
      base_lon: -81.5745,
      assigned_cell_id: null,
    },
    {
      id: 'res-sar-1',
      scenario_id: DEMO_SCENARIO_ID,
      name: 'Urban SAR Task Force 1',
      resource_type: 'sar_team',
      capacity: 10,
      status: 'available',
      base_lat: 28.4242,
      base_lon: -81.5715,
      assigned_cell_id: null,
    },
    {
      id: 'res-sar-2',
      scenario_id: DEMO_SCENARIO_ID,
      name: 'Urban SAR Task Force 2',
      resource_type: 'sar_team',
      capacity: 10,
      status: 'available',
      base_lat: 28.4282,
      base_lon: -81.5892,
      assigned_cell_id: null,
    },
    {
      id: 'res-heli-1',
      scenario_id: DEMO_SCENARIO_ID,
      name: 'Medevac Air Rescue 1',
      resource_type: 'helicopter',
      capacity: 4,
      status: 'available',
      base_lat: 28.4235,
      base_lon: -81.5735,
      assigned_cell_id: null,
    },
  ];
  const insertResource = db.prepare(
    `INSERT INTO rescue_resources (id, scenario_id, name, resource_type, capacity, status, base_lat, base_lon, assigned_cell_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  for (const r of resources) {
    insertResource.run(r.id, r.scenario_id, r.name, r.resource_type, r.capacity, r.status, r.base_lat, r.base_lon, r.assigned_cell_id);
  }

  // 6. Seed Road Network (4x4 nodes connected cleanly)
  const roads: RoadSegment[] = [
    { id: 'rd-1', scenario_id: DEMO_SCENARIO_ID, name: 'Northridge Parkway', from_node: 'N00', to_node: 'N01', from_lat: 28.427, from_lon: -81.596, to_lat: 28.427, to_lon: -81.588, length_m: 820, is_bridge: false, status: 'passable', water_depth_m: 0.0 },
    { id: 'rd-2', scenario_id: DEMO_SCENARIO_ID, name: 'Riverbend North Bridge', from_node: 'N01', to_node: 'N02', from_lat: 28.427, from_lon: -81.588, to_lat: 28.427, to_lon: -81.580, length_m: 810, is_bridge: true, status: 'partially_flooded', water_depth_m: 0.35 },
    { id: 'rd-3', scenario_id: DEMO_SCENARIO_ID, name: 'Eastside Hospital Blvd', from_node: 'N02', to_node: 'N03', from_lat: 28.427, from_lon: -81.580, to_lat: 28.427, to_lon: -81.572, length_m: 800, is_bridge: false, status: 'passable', water_depth_m: 0.0 },
    { id: 'rd-4', scenario_id: DEMO_SCENARIO_ID, name: 'Westbank Avenue', from_node: 'N00', to_node: 'N10', from_lat: 28.427, from_lon: -81.596, to_lat: 28.419, to_lon: -81.596, length_m: 890, is_bridge: false, status: 'passable', water_depth_m: 0.05 },
    { id: 'rd-5', scenario_id: DEMO_SCENARIO_ID, name: 'Oak Street Basin', from_node: 'N01', to_node: 'N11', from_lat: 28.427, from_lon: -81.588, to_lat: 28.419, to_lon: -81.588, length_m: 890, is_bridge: false, status: 'partially_flooded', water_depth_m: 0.45 },
    { id: 'rd-6', scenario_id: DEMO_SCENARIO_ID, name: 'Valverde Central Bridge', from_node: 'N11', to_node: 'N12', from_lat: 28.419, from_lon: -81.588, to_lat: 28.419, to_lon: -81.580, length_m: 810, is_bridge: true, status: 'closed', water_depth_m: 1.45 },
    { id: 'rd-7', scenario_id: DEMO_SCENARIO_ID, name: 'East Basin Express', from_node: 'N02', to_node: 'N12', from_lat: 28.427, from_lon: -81.580, to_lat: 28.419, to_lon: -81.580, length_m: 890, is_bridge: false, status: 'passable', water_depth_m: 0.1 },
    { id: 'rd-8', scenario_id: DEMO_SCENARIO_ID, name: 'Medical Ridge Road', from_node: 'N03', to_node: 'N13', from_lat: 28.427, from_lon: -81.572, to_lat: 28.419, to_lon: -81.572, length_m: 890, is_bridge: false, status: 'passable', water_depth_m: 0.0 },
    { id: 'rd-9', scenario_id: DEMO_SCENARIO_ID, name: 'Market Street Floodway', from_node: 'N11', to_node: 'N21', from_lat: 28.419, from_lon: -81.588, to_lat: 28.411, to_lon: -81.588, length_m: 890, is_bridge: false, status: 'closed', water_depth_m: 1.85 },
    { id: 'rd-10', scenario_id: DEMO_SCENARIO_ID, name: 'Old Mill Causeway', from_node: 'N21', to_node: 'N22', from_lat: 28.411, from_lon: -81.588, to_lat: 28.411, to_lon: -81.580, length_m: 810, is_bridge: true, status: 'closed', water_depth_m: 1.9 },
    { id: 'rd-11', scenario_id: DEMO_SCENARIO_ID, name: 'Harborview Drive', from_node: 'N12', to_node: 'N22', from_lat: 28.419, from_lon: -81.580, to_lat: 28.411, to_lon: -81.580, length_m: 890, is_bridge: false, status: 'partially_flooded', water_depth_m: 0.55 },
    { id: 'rd-12', scenario_id: DEMO_SCENARIO_ID, name: 'South Ridge Connector', from_node: 'N22', to_node: 'N23', from_lat: 28.411, from_lon: -81.580, to_lat: 28.411, to_lon: -81.572, length_m: 800, is_bridge: false, status: 'passable', water_depth_m: 0.1 },
    { id: 'rd-13', scenario_id: DEMO_SCENARIO_ID, name: 'South Park Arterial', from_node: 'N13', to_node: 'N23', from_lat: 28.419, from_lon: -81.572, to_lat: 28.411, to_lon: -81.572, length_m: 890, is_bridge: false, status: 'passable', water_depth_m: 0.0 },
    { id: 'rd-14', scenario_id: DEMO_SCENARIO_ID, name: 'West Terrace Lane', from_node: 'N10', to_node: 'N20', from_lat: 28.419, from_lon: -81.596, to_lat: 28.411, to_lon: -81.596, length_m: 890, is_bridge: false, status: 'partially_flooded', water_depth_m: 0.4 },
    { id: 'rd-15', scenario_id: DEMO_SCENARIO_ID, name: 'Cedar Creek Crossing', from_node: 'N20', to_node: 'N21', from_lat: 28.411, from_lon: -81.596, to_lat: 28.411, to_lon: -81.588, length_m: 820, is_bridge: false, status: 'closed', water_depth_m: 1.2 },
    { id: 'rd-16', scenario_id: DEMO_SCENARIO_ID, name: 'South Basin Bypass', from_node: 'N23', to_node: 'N33', from_lat: 28.411, from_lon: -81.572, to_lat: 28.403, to_lon: -81.572, length_m: 890, is_bridge: false, status: 'passable', water_depth_m: 0.0 },
  ];
  const insertRoad = db.prepare(
    `INSERT INTO road_segments (id, scenario_id, name, from_node, to_node, from_lat, from_lon, to_lat, to_lon, length_m, is_bridge, status, water_depth_m) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  for (const rd of roads) {
    insertRoad.run(rd.id, rd.scenario_id, rd.name, rd.from_node, rd.to_node, rd.from_lat, rd.from_lon, rd.to_lat, rd.to_lon, rd.length_m, rd.is_bridge ? 1 : 0, rd.status, rd.water_depth_m);
  }

  // 7. Seed 4x4 Disaster Decision Grid (16 cells)
  const cellProfiles: Array<{
    code: string;
    row: number;
    col: number;
    depth: number;
    floodSev: number;
    pop: number;
    human: number;
    damage: number;
    isolation: number;
    access: number;
    infra: number;
    roadStatus: string;
    action: string;
  }> = [
    { code: 'A1', row: 0, col: 0, depth: 0.1, floodSev: 12, pop: 110, human: 18, damage: 15, isolation: 14, access: 12, infra: 20, roadStatus: 'Passable', action: 'Maintain staging corridor to Northridge Regional Hospital.' },
    { code: 'A2', row: 0, col: 1, depth: 0.5, floodSev: 44, pop: 340, human: 48, damage: 42, isolation: 38, access: 46, infra: 45, roadStatus: 'Partially Blocked', action: 'Deploy high-clearance patrol and inspect Riverbend North Bridge piers.' },
    { code: 'A3', row: 0, col: 2, depth: 0.3, floodSev: 31, pop: 280, human: 34, damage: 28, isolation: 22, access: 25, infra: 40, roadStatus: 'Passable', action: 'Keep Eastside Shelter logistics lane clear for inbound evacuees.' },
    { code: 'A4', row: 0, col: 3, depth: 0.05, floodSev: 8, pop: 150, human: 15, damage: 10, isolation: 10, access: 8, infra: 35, roadStatus: 'Passable', action: 'Primary medical & ambulance staging hub; monitor surge capacity.' },

    { code: 'B1', row: 1, col: 0, depth: 0.7, floodSev: 56, pop: 420, human: 58, damage: 52, isolation: 49, access: 54, infra: 36, roadStatus: 'Partially Blocked', action: 'Door-to-door welfare check along Westbank residential blocks.' },
    { code: 'B2', row: 1, col: 1, depth: 1.8, floodSev: 88, pop: 920, human: 91, damage: 84, isolation: 89, access: 86, infra: 78, roadStatus: 'Impassable', action: 'Priority swiftwater boat evacuation from 2nd-story terraces; central bridge severed.' },
    { code: 'B3', row: 1, col: 2, depth: 1.1, floodSev: 72, pop: 680, human: 74, damage: 66, isolation: 64, access: 68, infra: 70, roadStatus: 'Partially Blocked', action: 'Evacuate clinic ground floor and route ambulances via East Basin Express.' },
    { code: 'B4', row: 1, col: 3, depth: 0.15, floodSev: 18, pop: 190, human: 22, damage: 18, isolation: 16, access: 15, infra: 30, roadStatus: 'Passable', action: 'Forward ambulance transfer point for B2/B3 boat shuttle.' },

    { code: 'C1', row: 2, col: 0, depth: 1.25, floodSev: 74, pop: 540, human: 71, damage: 68, isolation: 75, access: 72, infra: 52, roadStatus: 'Impassable', action: 'Deploy Zodiac shallow-draft team; Cedar Creek Crossing submerged.' },
    { code: 'C2', row: 2, col: 1, depth: 2.15, floodSev: 95, pop: 1140, human: 94, damage: 89, isolation: 92, access: 91, infra: 82, roadStatus: 'Impassable', action: 'Immediate multi-boat extraction + Medevac hoist standby for trapped households.' },
    { code: 'C3', row: 2, col: 2, depth: 1.35, floodSev: 76, pop: 760, human: 78, damage: 72, isolation: 69, access: 74, infra: 64, roadStatus: 'Partially Blocked', action: 'Establish boat launch at Harborview Drive and shuttle to South Park Gym.' },
    { code: 'C4', row: 2, col: 3, depth: 0.2, floodSev: 22, pop: 210, human: 24, damage: 20, isolation: 19, access: 18, infra: 25, roadStatus: 'Passable', action: 'Maintain dry eastern staging perimeter and power generator reserve.' },

    { code: 'D1', row: 3, col: 0, depth: 0.45, floodSev: 38, pop: 230, human: 38, damage: 34, isolation: 41, access: 39, infra: 22, roadStatus: 'Partially Blocked', action: 'Monitor runoff from Westbank Terrace; standby SAR check.' },
    { code: 'D2', row: 3, col: 1, depth: 1.05, floodSev: 66, pop: 490, human: 63, damage: 59, isolation: 62, access: 61, infra: 44, roadStatus: 'Partially Blocked', action: 'Clear storm drain blockage and deploy SAR Task Force 2.' },
    { code: 'D3', row: 3, col: 2, depth: 0.55, floodSev: 46, pop: 310, human: 44, damage: 39, isolation: 36, access: 42, infra: 48, roadStatus: 'Partially Blocked', action: 'Support South Park shelter overflow transfer.' },
    { code: 'D4', row: 3, col: 3, depth: 0.05, floodSev: 10, pop: 130, human: 14, damage: 12, isolation: 12, access: 10, infra: 28, roadStatus: 'Passable', action: 'Routine monitoring; dry reserve staging.' },
  ];

  const latStart = 28.431;
  const lonStart = -81.600;
  const cellLatStep = 0.008;
  const cellLonStep = 0.008;

  const cells: GridCell[] = [];
  const insertCell = db.prepare(
    `INSERT INTO grid_cells (id, scenario_id, cell_code, row_idx, col_idx, center_lat, center_lon, bounds_geojson, flood_severity, water_depth_m, estimated_human_impact, affected_population, damage_severity, isolation_score, accessibility_difficulty, critical_infra_impact, road_accessibility, nearby_hospitals_json, nearby_shelters_json, available_resources_json, detection_count, detection_confidence, location_uncertainty_m, risk_score, priority_category, recommended_action, reasoning_summary)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const insertRisk = db.prepare(
    `INSERT INTO risk_assessments (id, scenario_id, grid_cell_id, weights_json, human_impact, damage_severity, isolation_score, accessibility_difficulty, critical_infra_impact, priority_score, priority_category, assumptions_note, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  for (const p of cellProfiles) {
    const north = Number((latStart - p.row * cellLatStep).toFixed(6));
    const south = Number((north - cellLatStep).toFixed(6));
    const west = Number((lonStart + p.col * cellLonStep).toFixed(6));
    const east = Number((west + cellLonStep).toFixed(6));
    const centerLat = Number(((north + south) / 2).toFixed(6));
    const centerLon = Number(((west + east) / 2).toFixed(6));

    const boundsGeojson = JSON.stringify({
      type: 'Polygon',
      coordinates: [
        [
          [west, north],
          [east, north],
          [east, south],
          [west, south],
          [west, north],
        ],
      ],
    });

    const { score, category } = calculateCellRiskScore({
      human_impact: p.human,
      damage_severity: p.damage,
      isolation_score: p.isolation,
      accessibility_difficulty: p.access,
      critical_infra_impact: p.infra,
    });

    const cellId = `cell-${p.code.toLowerCase()}`;
    const detCount = p.code === 'B2' ? 5 : p.code === 'C2' ? 4 : p.code === 'B3' ? 3 : p.code === 'C3' ? 2 : 1;
    const reasoning = buildCellReasoningSummary({
      cell_code: p.code,
      affected_population: p.pop,
      water_depth_m: p.depth,
      road_accessibility: p.roadStatus,
      detection_count: detCount,
      score,
      category,
    });

    const cellObj: GridCell = {
      id: cellId,
      scenario_id: DEMO_SCENARIO_ID,
      cell_code: p.code,
      row_idx: p.row,
      col_idx: p.col,
      center_lat: centerLat,
      center_lon: centerLon,
      bounds_geojson: boundsGeojson,
      flood_severity: p.floodSev,
      water_depth_m: p.depth,
      estimated_human_impact: p.human,
      affected_population: p.pop,
      damage_severity: p.damage,
      isolation_score: p.isolation,
      accessibility_difficulty: p.access,
      critical_infra_impact: p.infra,
      road_accessibility: p.roadStatus,
      nearby_hospitals: p.col >= 2 ? ['Valverde General Medical Center'] : ['Northridge Regional Hospital', 'St. Jude Riverfront Clinic'],
      nearby_shelters: p.row <= 1 ? ['Eastside High School Shelter', 'Northridge Civic Auditorium'] : ['South Park Community Gymnasium'],
      available_resources: p.depth >= 1.0 ? ['Swiftwater Boat Unit Alpha', 'Urban SAR Task Force 1'] : ['ALS Ambulance 104'],
      detection_count: detCount,
      detection_confidence: 0.91,
      location_uncertainty_m: 5.4,
      risk_score: score,
      priority_category: category,
      recommended_action: p.action,
      reasoning_summary: reasoning,
    };
    cells.push(cellObj);

    insertCell.run(
      cellObj.id,
      cellObj.scenario_id,
      cellObj.cell_code,
      cellObj.row_idx,
      cellObj.col_idx,
      cellObj.center_lat,
      cellObj.center_lon,
      cellObj.bounds_geojson,
      cellObj.flood_severity,
      cellObj.water_depth_m,
      cellObj.estimated_human_impact,
      cellObj.affected_population,
      cellObj.damage_severity,
      cellObj.isolation_score,
      cellObj.accessibility_difficulty,
      cellObj.critical_infra_impact,
      cellObj.road_accessibility,
      JSON.stringify(cellObj.nearby_hospitals),
      JSON.stringify(cellObj.nearby_shelters),
      JSON.stringify(cellObj.available_resources),
      cellObj.detection_count,
      cellObj.detection_confidence,
      cellObj.location_uncertainty_m,
      cellObj.risk_score,
      cellObj.priority_category,
      cellObj.recommended_action,
      cellObj.reasoning_summary
    );

    insertRisk.run(
      `risk-${p.code.toLowerCase()}`,
      DEMO_SCENARIO_ID,
      cellObj.id,
      JSON.stringify(DEFAULT_SCORING_WEIGHTS),
      p.human,
      p.damage,
      p.isolation,
      p.access,
      p.infra,
      score,
      category,
      PROTOTYPE_WEIGHT_DISCLAIMER,
      now
    );
  }

  // 8. Seed Demo Uploaded Imagery Files (using the 4 generated realistic images)
  const demoFiles = [
    {
      id: 'img-sat-before',
      filename: 'sat_flood_before_1796101344453.jpg',
      original_name: 'valverde_sentinel2_pre_flood.jpg',
      media_type: 'satellite_before',
      file_url: '/src/assets/images/sat_flood_before_1796101344453.jpg',
      has_gps: 1,
      lat: 28.415,
      lon: -81.584,
      alt: 650,
      pitch: -90,
      yaw: 0,
      fov: 60,
    },
    {
      id: 'img-sat-after',
      filename: 'sat_flood_after_1796101344505.jpg',
      original_name: 'valverde_sentinel2_post_flood.jpg',
      media_type: 'satellite_after',
      file_url: '/src/assets/images/sat_flood_after_1796101344505.jpg',
      has_gps: 1,
      lat: 28.415,
      lon: -81.584,
      alt: 650,
      pitch: -90,
      yaw: 0,
      fov: 60,
    },
    {
      id: 'img-drone-sector-a',
      filename: 'drone_uav_sector_a_1796101344305.jpg',
      original_name: 'uav_recon_sector_b2_c2.jpg',
      media_type: 'drone_image',
      file_url: '/src/assets/images/drone_uav_sector_a_1796101344305.jpg',
      has_gps: 1,
      lat: 28.4188,
      lon: -81.5882,
      alt: 68,
      pitch: -58,
      yaw: 15,
      fov: 72,
    },
    {
      id: 'img-drone-bridge-b',
      filename: 'drone_uav_bridge_b_1796101344707.jpg',
      original_name: 'uav_recon_valverde_bridge.jpg',
      media_type: 'drone_video',
      file_url: '/src/assets/images/drone_uav_bridge_b_1796101344707.jpg',
      has_gps: 1,
      lat: 28.419,
      lon: -81.584,
      alt: 82,
      pitch: -55,
      yaw: 88,
      fov: 70,
    },
  ];
  const insertFile = db.prepare(
    `INSERT INTO uploaded_files (id, scenario_id, filename, original_name, media_type, mime_type, size_bytes, file_url, has_gps_metadata, uav_lat, uav_lon, uav_alt_m, camera_pitch_deg, camera_yaw_deg, fov_deg, is_demo, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  for (const f of demoFiles) {
    insertFile.run(
      f.id,
      DEMO_SCENARIO_ID,
      f.filename,
      f.original_name,
      f.media_type,
      'image/jpeg',
      485000,
      f.file_url,
      f.has_gps,
      f.lat,
      f.lon,
      f.alt,
      f.pitch,
      f.yaw,
      f.fov,
      1,
      now
    );
  }

  // 9. Seed Georeferenced Detections + Ground Truth Control Points (measuring < 10m error!)
  const detectionSeeds: Array<{
    id: string;
    upload_id: string;
    image_id: string;
    source_type: 'satellite' | 'drone_image' | 'drone_video';
    object_class: DetectionRecord['object_class'];
    conf: number;
    bx: number;
    by: number;
    bw: number;
    bh: number;
    ts: number | null;
    cell_id: string;
    uav_lat: number | null;
    uav_lon: number | null;
    uav_alt: number | null;
    pitch: number | null;
    yaw: number | null;
    ref_offset_lat: number;
    ref_offset_lon: number;
    note: string;
  }> = [
    { id: 'det-01', upload_id: 'img-drone-sector-a', image_id: 'uav_recon_sector_b2_c2.jpg', source_type: 'drone_image', object_class: 'person', conf: 0.94, bx: 0.76, by: 0.41, bw: 0.09, bh: 0.17, ts: 2.0, cell_id: 'cell-b2', uav_lat: 28.4188, uav_lon: -81.5882, uav_alt: 68, pitch: -58, yaw: 15, ref_offset_lat: 0.00004, ref_offset_lon: -0.00003, note: 'Three residents stranded on 2nd-story terrace waving for extraction' },
    { id: 'det-02', upload_id: 'img-drone-sector-a', image_id: 'uav_recon_sector_b2_c2.jpg', source_type: 'drone_image', object_class: 'vehicle', conf: 0.91, bx: 0.48, by: 0.61, bw: 0.14, bh: 0.13, ts: 4.5, cell_id: 'cell-b2', uav_lat: 28.4188, uav_lon: -81.5882, uav_alt: 68, pitch: -58, yaw: 15, ref_offset_lat: -0.00003, ref_offset_lon: 0.00004, note: 'Red hatchback partially submerged in Market St flood channel' },
    { id: 'det-03', upload_id: 'img-drone-sector-a', image_id: 'uav_recon_sector_b2_c2.jpg', source_type: 'drone_image', object_class: 'vehicle', conf: 0.89, bx: 0.26, by: 0.63, bw: 0.14, bh: 0.14, ts: 6.2, cell_id: 'cell-b2', uav_lat: 28.4188, uav_lon: -81.5882, uav_alt: 68, pitch: -58, yaw: 15, ref_offset_lat: 0.00002, ref_offset_lon: 0.00005, note: 'Dark sedan immobilized in >0.8m standing floodwater' },
    { id: 'det-04', upload_id: 'img-drone-sector-a', image_id: 'uav_recon_sector_b2_c2.jpg', source_type: 'drone_image', object_class: 'flooded_road', conf: 0.96, bx: 0.16, by: 0.45, bw: 0.56, bh: 0.49, ts: 8.0, cell_id: 'cell-c2', uav_lat: 28.4112, uav_lon: -81.5878, uav_alt: 70, pitch: -60, yaw: 12, ref_offset_lat: -0.00004, ref_offset_lon: -0.00002, note: 'Continuous floodwater inundation across residential street corridor' },
    { id: 'det-05', upload_id: 'img-drone-sector-a', image_id: 'uav_recon_sector_b2_c2.jpg', source_type: 'drone_image', object_class: 'building', conf: 0.92, bx: 0.02, by: 0.34, bw: 0.21, bh: 0.54, ts: 9.5, cell_id: 'cell-b2', uav_lat: 28.4188, uav_lon: -81.5882, uav_alt: 68, pitch: -58, yaw: 15, ref_offset_lat: 0.00005, ref_offset_lon: -0.00002, note: 'Multi-unit brick residential block with flooded ground-floor entries' },
    { id: 'det-06', upload_id: 'img-drone-bridge-b', image_id: 'uav_recon_valverde_bridge.jpg', source_type: 'drone_video', object_class: 'flooded_road', conf: 0.95, bx: 0.28, by: 0.43, bw: 0.45, bh: 0.34, ts: 3.2, cell_id: 'cell-b2', uav_lat: 28.419, uav_lon: -81.584, uav_alt: 82, pitch: -55, yaw: 88, ref_offset_lat: -0.00002, ref_offset_lon: 0.00004, note: 'Valverde Central Bridge deck overtopped with fast-moving river current' },
    { id: 'det-07', upload_id: 'img-drone-bridge-b', image_id: 'uav_recon_valverde_bridge.jpg', source_type: 'drone_video', object_class: 'debris', conf: 0.87, bx: 0.56, by: 0.54, bw: 0.18, bh: 0.19, ts: 7.4, cell_id: 'cell-c2', uav_lat: 28.4115, uav_lon: -81.5842, uav_alt: 82, pitch: -55, yaw: 88, ref_offset_lat: 0.00003, ref_offset_lon: -0.00004, note: 'Structural timber & uprooted tree debris lodged against bridge pier' },
    { id: 'det-08', upload_id: 'img-drone-bridge-b', image_id: 'uav_recon_valverde_bridge.jpg', source_type: 'drone_video', object_class: 'vehicle', conf: 0.86, bx: 0.74, by: 0.29, bw: 0.09, bh: 0.08, ts: 11.8, cell_id: 'cell-b3', uav_lat: 28.4192, uav_lon: -81.5795, uav_alt: 78, pitch: -58, yaw: 88, ref_offset_lat: -0.00003, ref_offset_lon: 0.00002, note: 'Emergency response utility vehicle holding at east bridge barricade' },
    { id: 'det-09', upload_id: 'img-sat-after', image_id: 'valverde_sentinel2_post_flood.jpg', source_type: 'satellite', object_class: 'flooded_road', conf: 0.93, bx: 0.21, by: 0.49, bw: 0.55, bh: 0.15, ts: null, cell_id: 'cell-c2', uav_lat: 28.411, uav_lon: -81.586, uav_alt: 650, pitch: -90, yaw: 0, ref_offset_lat: 0.00004, ref_offset_lon: 0.00003, note: 'Satellite nadir mask confirms Old Mill Causeway completely submerged' },
    { id: 'det-10', upload_id: 'img-sat-after', image_id: 'valverde_sentinel2_post_flood.jpg', source_type: 'satellite', object_class: 'building', conf: 0.91, bx: 0.55, by: 0.56, bw: 0.16, bh: 0.17, ts: null, cell_id: 'cell-b3', uav_lat: 28.414, uav_lon: -81.579, uav_alt: 650, pitch: -90, yaw: 0, ref_offset_lat: -0.00002, ref_offset_lon: -0.00004, note: 'St. Jude Riverfront Clinic surrounded by perimeter floodwater' },
    { id: 'det-11', upload_id: 'img-sat-after', image_id: 'valverde_sentinel2_post_flood.jpg', source_type: 'satellite', object_class: 'rescue_boat', conf: 0.84, bx: 0.62, by: 0.42, bw: 0.07, bh: 0.06, ts: null, cell_id: 'cell-c3', uav_lat: 28.4115, uav_lon: -81.578, uav_alt: 650, pitch: -90, yaw: 0, ref_offset_lat: 0, ref_offset_lon: 0, note: 'Staging boat launch detected near Harborview Drive dry edge' },
    { id: 'det-12', upload_id: 'img-drone-sector-a', image_id: 'uav_untagged_crowdsourced_frame.jpg', source_type: 'drone_image', object_class: 'person', conf: 0.82, bx: 0.45, by: 0.52, bw: 0.08, bh: 0.14, ts: null, cell_id: 'cell-c1', uav_lat: null, uav_lon: null, uav_alt: null, pitch: null, yaw: null, ref_offset_lat: 0, ref_offset_lon: 0, note: 'Crowdsourced UAV frame missing EXIF GPS & altitude; coordinate pinning withheld' },
  ];

  const insertDet = db.prepare(
    `INSERT INTO detections (id, scenario_id, upload_id, image_id, source_type, object_class, confidence, bbox_x, bbox_y, bbox_w, bbox_h, video_timestamp_sec, grid_cell_id, is_demo, evidence_note, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const insertGeoref = db.prepare(
    `INSERT INTO georeferenced_records (id, detection_id, scenario_id, latitude, longitude, crs, timestamp_iso, positional_uncertainty_m, georeferencing_method, georeferencing_status, reference_lat, reference_lon)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  const fullDetections: DetectionRecord[] = [];
  const accuracyPoints: Array<{
    point_id: string;
    label: string;
    estimated_lat: number | null;
    estimated_lon: number | null;
    reference_lat: number | null;
    reference_lon: number | null;
  }> = [];

  for (const d of detectionSeeds) {
    insertDet.run(
      d.id,
      DEMO_SCENARIO_ID,
      d.upload_id,
      d.image_id,
      d.source_type,
      d.object_class,
      d.conf,
      d.bx,
      d.by,
      d.bw,
      d.bh,
      d.ts,
      d.cell_id,
      1,
      d.note,
      now
    );

    const projected = projectPixelToGeo(
      d.bx + d.bw / 2,
      d.by + d.bh / 2,
      {
        uav_lat: d.uav_lat,
        uav_lon: d.uav_lon,
        uav_alt_m: d.uav_alt,
        camera_pitch_deg: d.pitch,
        camera_yaw_deg: d.yaw,
        fov_deg: 70,
      },
      d.source_type
    );

    const refLat = projected.latitude !== null && (d.ref_offset_lat !== 0 || d.ref_offset_lon !== 0)
      ? Number((projected.latitude + d.ref_offset_lat).toFixed(6))
      : null;
    const refLon = projected.longitude !== null && (d.ref_offset_lat !== 0 || d.ref_offset_lon !== 0)
      ? Number((projected.longitude + d.ref_offset_lon).toFixed(6))
      : null;

    insertGeoref.run(
      `geo-${d.id}`,
      d.id,
      DEMO_SCENARIO_ID,
      projected.latitude,
      projected.longitude,
      projected.crs,
      now,
      projected.positional_uncertainty_m,
      projected.georeferencing_method,
      projected.georeferencing_status,
      refLat,
      refLon
    );

    if (refLat !== null && refLon !== null) {
      accuracyPoints.push({
        point_id: d.id,
        label: `${d.object_class} (${d.cell_id.toUpperCase()})`,
        estimated_lat: projected.latitude,
        estimated_lon: projected.longitude,
        reference_lat: refLat,
        reference_lon: refLon,
      });
    }

    fullDetections.push({
      id: d.id,
      scenario_id: DEMO_SCENARIO_ID,
      upload_id: d.upload_id,
      image_id: d.image_id,
      source_type: d.source_type,
      object_class: d.object_class,
      confidence: d.conf,
      bbox_x: d.bx,
      bbox_y: d.by,
      bbox_w: d.bw,
      bbox_h: d.bh,
      video_timestamp_sec: d.ts,
      grid_cell_id: d.cell_id,
      cell_code: d.cell_id.replace('cell-', '').toUpperCase(),
      latitude: projected.latitude,
      longitude: projected.longitude,
      crs: projected.crs,
      positional_uncertainty_m: projected.positional_uncertainty_m,
      georeferencing_method: projected.georeferencing_method,
      georeferencing_status: projected.georeferencing_status,
      is_demo: true,
      evidence_note: d.note,
      created_at: now,
    });
  }

  // 10. Run initial 5-Agent workflow & persist agent_runs + response_recommendations
  const accuracy = evaluateGeoreferencingAccuracy(accuracyPoints);
  const workflow = runAgenticWorkflow({
    scenarioId: DEMO_SCENARIO_ID,
    scenarioName: 'Valverde River Basin Flash Flood',
    detections: fullDetections,
    accuracy,
    cells,
    roads,
    resources,
    shelters,
    hospitals,
  });

  const insertAgentRun = db.prepare(
    `INSERT INTO agent_runs (id, scenario_id, run_batch_id, agent_name, step_order, status, current_task, input_json, output_json, duration_ms, confidence, evidence_refs_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  for (const r of workflow.runs) {
    insertAgentRun.run(
      r.id,
      r.scenario_id,
      r.run_batch_id,
      r.agent_name,
      r.step_order,
      r.status,
      r.current_task,
      JSON.stringify(r.input_payload),
      JSON.stringify(r.output_payload),
      r.duration_ms,
      r.confidence,
      JSON.stringify(r.evidence_references),
      r.created_at
    );
  }

  const insertRec = db.prepare(
    `INSERT INTO response_recommendations (id, scenario_id, grid_cell_id, cell_code, rank_order, risk_score, priority_category, reason_for_prioritization, road_accessibility, suggested_response, alternative_response, allocated_resources_json, target_shelter, route_summary, alternative_route_summary, route_coords_json, constraints_json, review_status, reviewer_note, requires_human_review, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  for (const rec of workflow.recommendations) {
    insertRec.run(
      rec.id,
      rec.scenario_id,
      rec.grid_cell_id,
      rec.cell_code,
      rec.rank_order,
      rec.risk_score,
      rec.priority_category,
      rec.reason_for_prioritization,
      rec.road_accessibility,
      rec.suggested_response,
      rec.alternative_response,
      JSON.stringify(rec.allocated_resources),
      rec.target_shelter,
      rec.route_summary,
      rec.alternative_route_summary,
      JSON.stringify(rec.route_coordinates),
      JSON.stringify(rec.constraints),
      rec.review_status,
      rec.reviewer_note,
      1,
      rec.created_at
    );
  }

  return DEMO_SCENARIO_ID;
}
