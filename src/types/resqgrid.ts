export type PriorityCategory = 'Critical' | 'High' | 'Moderate' | 'Low';

export type ReviewStatus = 'pending_review' | 'approved' | 'deferred' | 'modified';

export interface DisasterScenario {
  id: string;
  name: string;
  disaster_type: string;
  region_name: string;
  center_lat: number;
  center_lon: number;
  water_level_m: number;
  is_demo: boolean;
  data_label: string;
  status: string;
  created_at: string;
  summary: string;
}

export interface GridCell {
  id: string;
  scenario_id: string;
  cell_code: string;
  row_idx: number;
  col_idx: number;
  center_lat: number;
  center_lon: number;
  bounds_geojson: string; // GeoJSON Polygon string
  flood_severity: number; // 0-100
  water_depth_m: number;
  estimated_human_impact: number; // 0-100
  affected_population: number;
  damage_severity: number; // 0-100
  isolation_score: number; // 0-100
  accessibility_difficulty: number; // 0-100
  critical_infra_impact: number; // 0-100
  road_accessibility: string; // 'Passable' | 'Partially Blocked' | 'Impassable'
  nearby_hospitals: string[];
  nearby_shelters: string[];
  available_resources: string[];
  detection_count: number;
  detection_confidence: number;
  location_uncertainty_m: number | null;
  risk_score: number;
  priority_category: PriorityCategory;
  recommended_action: string;
  reasoning_summary: string;
  is_simulated?: boolean;
}

export interface DetectionRecord {
  id: string;
  scenario_id: string;
  upload_id: string | null;
  image_id: string;
  source_type: 'satellite' | 'drone_image' | 'drone_video';
  object_class: 'person' | 'vehicle' | 'building' | 'flooded_road' | 'debris' | 'rescue_boat';
  confidence: number;
  bbox_x: number; // normalized 0-1
  bbox_y: number;
  bbox_w: number;
  bbox_h: number;
  video_timestamp_sec: number | null;
  grid_cell_id: string | null;
  cell_code?: string;
  latitude: number | null;
  longitude: number | null;
  crs: string;
  positional_uncertainty_m: number | null;
  georeferencing_method: string;
  georeferencing_status: 'georeferenced' | 'unavailable';
  is_demo: boolean;
  evidence_note: string;
  created_at: string;
}

export interface GeoreferenceAccuracyMetrics {
  mean_error_m: number;
  median_error_m: number;
  max_error_m: number;
  evaluated_points: number;
  target_threshold_m: number;
  target_met: boolean;
  evaluation_label: string;
  point_errors: Array<{
    point_id: string;
    label: string;
    estimated_lat: number;
    estimated_lon: number;
    reference_lat: number;
    reference_lon: number;
    error_m: number;
  }>;
}

export interface RescueResource {
  id: string;
  scenario_id: string;
  name: string;
  resource_type: 'rescue_boat' | 'ambulance' | 'sar_team' | 'helicopter';
  capacity: number;
  status: 'available' | 'assigned' | 'en_route';
  base_lat: number;
  base_lon: number;
  assigned_cell_id: string | null;
}

export interface Shelter {
  id: string;
  scenario_id: string;
  name: string;
  latitude: number;
  longitude: number;
  capacity: number;
  current_occupancy: number;
  status: 'open' | 'near_capacity' | 'closed';
}

export interface Hospital {
  id: string;
  scenario_id: string;
  name: string;
  latitude: number;
  longitude: number;
  er_beds_available: number;
  trauma_level: string;
  status: 'operational' | 'limited' | 'cut_off';
}

export interface RoadSegment {
  id: string;
  scenario_id: string;
  name: string;
  from_node: string;
  to_node: string;
  from_lat: number;
  from_lon: number;
  to_lat: number;
  to_lon: number;
  length_m: number;
  is_bridge: boolean;
  status: 'passable' | 'partially_flooded' | 'closed';
  water_depth_m: number;
}

export interface ResponseRecommendation {
  id: string;
  scenario_id: string;
  grid_cell_id: string;
  cell_code: string;
  rank_order: number;
  risk_score: number;
  priority_category: PriorityCategory;
  reason_for_prioritization: string;
  road_accessibility: string;
  suggested_response: string;
  alternative_response: string;
  allocated_resources: string[];
  target_shelter: string;
  route_summary: string;
  alternative_route_summary: string;
  route_coordinates: Array<[number, number]>;
  constraints: string[];
  review_status: ReviewStatus;
  reviewer_note: string | null;
  requires_human_review: boolean;
  created_at: string;
}

export interface AgentRunRecord {
  id: string;
  scenario_id: string;
  run_batch_id: string;
  agent_name: 'Vision Agent' | 'Geo Agent' | 'Risk Agent' | 'Rescue Planning Agent' | 'Command Agent';
  step_order: number;
  status: 'completed' | 'warning' | 'failed';
  current_task: string;
  input_payload: Record<string, unknown>;
  output_payload: Record<string, unknown>;
  duration_ms: number;
  confidence: number;
  evidence_references: string[];
  created_at: string;
}

export interface UploadedFileRecord {
  id: string;
  scenario_id: string;
  filename: string;
  original_name: string;
  media_type: 'satellite_before' | 'satellite_after' | 'drone_image' | 'drone_video';
  mime_type: string;
  size_bytes: number;
  file_url: string;
  has_gps_metadata: boolean;
  uav_lat: number | null;
  uav_lon: number | null;
  uav_alt_m: number | null;
  camera_pitch_deg: number | null;
  camera_yaw_deg: number | null;
  fov_deg: number | null;
  is_demo: boolean;
  created_at: string;
}

export interface ScoringWeights {
  human_impact: number;
  damage_severity: number;
  isolation_score: number;
  accessibility_difficulty: number;
  critical_infra_impact: number;
}

export interface SimulationParameters {
  water_level_m: number;
  road_availability_pct: number;
  bridge_status: 'intact' | 'restricted' | 'collapsed';
  rescue_boats: number;
  ambulances: number;
  rescue_teams: number;
  shelter_capacity_pct: number;
  population_multiplier: number;
}

export interface SimulationComparisonResult {
  id: string;
  scenario_id: string;
  is_simulated: true;
  disclaimer: string;
  parameters: SimulationParameters;
  original_summary: {
    critical_cells: number;
    high_cells: number;
    mean_risk_score: number;
    passable_roads: number;
    closed_roads: number;
    total_affected_population: number;
    available_shelter_spots: number;
  };
  simulated_summary: {
    critical_cells: number;
    high_cells: number;
    mean_risk_score: number;
    passable_roads: number;
    closed_roads: number;
    total_affected_population: number;
    available_shelter_spots: number;
  };
  newly_critical_cells: string[];
  changed_routes: Array<{
    cell_code: string;
    original_route: string;
    simulated_route: string;
  }>;
  changed_priorities: Array<{
    cell_code: string;
    original_score: number;
    simulated_score: number;
    original_priority: PriorityCategory;
    simulated_priority: PriorityCategory;
    explanation: string;
  }>;
  simulated_cells: GridCell[];
  explanation: string;
  created_at: string;
}
