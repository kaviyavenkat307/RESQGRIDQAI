import { DatabaseSync } from 'node:sqlite';
import path from 'path';

const DB_PATH = path.resolve(process.cwd(), 'resqgrid.db');

let dbInstance: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (!dbInstance) {
    dbInstance = new DatabaseSync(DB_PATH);
    dbInstance.exec('PRAGMA journal_mode = WAL;');
    dbInstance.exec('PRAGMA foreign_keys = ON;');
    initializeSchema(dbInstance);
  }
  return dbInstance;
}

function initializeSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      role TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS disaster_scenarios (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      disaster_type TEXT NOT NULL,
      region_name TEXT NOT NULL,
      center_lat REAL NOT NULL,
      center_lon REAL NOT NULL,
      water_level_m REAL NOT NULL,
      is_demo INTEGER NOT NULL DEFAULT 1,
      data_label TEXT NOT NULL,
      status TEXT NOT NULL,
      summary TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS uploaded_files (
      id TEXT PRIMARY KEY,
      scenario_id TEXT NOT NULL,
      filename TEXT NOT NULL,
      original_name TEXT NOT NULL,
      media_type TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      file_url TEXT NOT NULL,
      has_gps_metadata INTEGER NOT NULL DEFAULT 0,
      uav_lat REAL,
      uav_lon REAL,
      uav_alt_m REAL,
      camera_pitch_deg REAL,
      camera_yaw_deg REAL,
      fov_deg REAL,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY (scenario_id) REFERENCES disaster_scenarios(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS grid_cells (
      id TEXT PRIMARY KEY,
      scenario_id TEXT NOT NULL,
      cell_code TEXT NOT NULL,
      row_idx INTEGER NOT NULL,
      col_idx INTEGER NOT NULL,
      center_lat REAL NOT NULL,
      center_lon REAL NOT NULL,
      bounds_geojson TEXT NOT NULL,
      flood_severity REAL NOT NULL,
      water_depth_m REAL NOT NULL,
      estimated_human_impact REAL NOT NULL,
      affected_population INTEGER NOT NULL,
      damage_severity REAL NOT NULL,
      isolation_score REAL NOT NULL,
      accessibility_difficulty REAL NOT NULL,
      critical_infra_impact REAL NOT NULL,
      road_accessibility TEXT NOT NULL,
      nearby_hospitals_json TEXT NOT NULL,
      nearby_shelters_json TEXT NOT NULL,
      available_resources_json TEXT NOT NULL,
      detection_count INTEGER NOT NULL DEFAULT 0,
      detection_confidence REAL NOT NULL DEFAULT 0,
      location_uncertainty_m REAL,
      risk_score REAL NOT NULL,
      priority_category TEXT NOT NULL,
      recommended_action TEXT NOT NULL,
      reasoning_summary TEXT NOT NULL,
      FOREIGN KEY (scenario_id) REFERENCES disaster_scenarios(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS detections (
      id TEXT PRIMARY KEY,
      scenario_id TEXT NOT NULL,
      upload_id TEXT,
      image_id TEXT NOT NULL,
      source_type TEXT NOT NULL,
      object_class TEXT NOT NULL,
      confidence REAL NOT NULL,
      bbox_x REAL NOT NULL,
      bbox_y REAL NOT NULL,
      bbox_w REAL NOT NULL,
      bbox_h REAL NOT NULL,
      video_timestamp_sec REAL,
      grid_cell_id TEXT,
      is_demo INTEGER NOT NULL DEFAULT 1,
      evidence_note TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (scenario_id) REFERENCES disaster_scenarios(id) ON DELETE CASCADE,
      FOREIGN KEY (grid_cell_id) REFERENCES grid_cells(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS georeferenced_records (
      id TEXT PRIMARY KEY,
      detection_id TEXT NOT NULL,
      scenario_id TEXT NOT NULL,
      latitude REAL,
      longitude REAL,
      crs TEXT NOT NULL DEFAULT 'EPSG:4326',
      timestamp_iso TEXT NOT NULL,
      positional_uncertainty_m REAL,
      georeferencing_method TEXT NOT NULL,
      georeferencing_status TEXT NOT NULL,
      reference_lat REAL,
      reference_lon REAL,
      FOREIGN KEY (detection_id) REFERENCES detections(id) ON DELETE CASCADE,
      FOREIGN KEY (scenario_id) REFERENCES disaster_scenarios(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS risk_assessments (
      id TEXT PRIMARY KEY,
      scenario_id TEXT NOT NULL,
      grid_cell_id TEXT NOT NULL,
      weights_json TEXT NOT NULL,
      human_impact REAL NOT NULL,
      damage_severity REAL NOT NULL,
      isolation_score REAL NOT NULL,
      accessibility_difficulty REAL NOT NULL,
      critical_infra_impact REAL NOT NULL,
      priority_score REAL NOT NULL,
      priority_category TEXT NOT NULL,
      assumptions_note TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (scenario_id) REFERENCES disaster_scenarios(id) ON DELETE CASCADE,
      FOREIGN KEY (grid_cell_id) REFERENCES grid_cells(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS rescue_resources (
      id TEXT PRIMARY KEY,
      scenario_id TEXT NOT NULL,
      name TEXT NOT NULL,
      resource_type TEXT NOT NULL,
      capacity INTEGER NOT NULL,
      status TEXT NOT NULL,
      base_lat REAL NOT NULL,
      base_lon REAL NOT NULL,
      assigned_cell_id TEXT,
      FOREIGN KEY (scenario_id) REFERENCES disaster_scenarios(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS shelters (
      id TEXT PRIMARY KEY,
      scenario_id TEXT NOT NULL,
      name TEXT NOT NULL,
      latitude REAL NOT NULL,
      longitude REAL NOT NULL,
      capacity INTEGER NOT NULL,
      current_occupancy INTEGER NOT NULL,
      status TEXT NOT NULL,
      FOREIGN KEY (scenario_id) REFERENCES disaster_scenarios(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS hospitals (
      id TEXT PRIMARY KEY,
      scenario_id TEXT NOT NULL,
      name TEXT NOT NULL,
      latitude REAL NOT NULL,
      longitude REAL NOT NULL,
      er_beds_available INTEGER NOT NULL,
      trauma_level TEXT NOT NULL,
      status TEXT NOT NULL,
      FOREIGN KEY (scenario_id) REFERENCES disaster_scenarios(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS road_segments (
      id TEXT PRIMARY KEY,
      scenario_id TEXT NOT NULL,
      name TEXT NOT NULL,
      from_node TEXT NOT NULL,
      to_node TEXT NOT NULL,
      from_lat REAL NOT NULL,
      from_lon REAL NOT NULL,
      to_lat REAL NOT NULL,
      to_lon REAL NOT NULL,
      length_m REAL NOT NULL,
      is_bridge INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL,
      water_depth_m REAL NOT NULL DEFAULT 0,
      FOREIGN KEY (scenario_id) REFERENCES disaster_scenarios(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS agent_runs (
      id TEXT PRIMARY KEY,
      scenario_id TEXT NOT NULL,
      run_batch_id TEXT NOT NULL,
      agent_name TEXT NOT NULL,
      step_order INTEGER NOT NULL,
      status TEXT NOT NULL,
      current_task TEXT NOT NULL,
      input_json TEXT NOT NULL,
      output_json TEXT NOT NULL,
      duration_ms INTEGER NOT NULL,
      confidence REAL NOT NULL,
      evidence_refs_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (scenario_id) REFERENCES disaster_scenarios(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS response_recommendations (
      id TEXT PRIMARY KEY,
      scenario_id TEXT NOT NULL,
      grid_cell_id TEXT NOT NULL,
      cell_code TEXT NOT NULL,
      rank_order INTEGER NOT NULL,
      risk_score REAL NOT NULL,
      priority_category TEXT NOT NULL,
      reason_for_prioritization TEXT NOT NULL,
      road_accessibility TEXT NOT NULL,
      suggested_response TEXT NOT NULL,
      alternative_response TEXT NOT NULL,
      allocated_resources_json TEXT NOT NULL,
      target_shelter TEXT NOT NULL,
      route_summary TEXT NOT NULL,
      alternative_route_summary TEXT NOT NULL,
      route_coords_json TEXT NOT NULL,
      constraints_json TEXT NOT NULL,
      review_status TEXT NOT NULL DEFAULT 'pending_review',
      reviewer_note TEXT,
      requires_human_review INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      FOREIGN KEY (scenario_id) REFERENCES disaster_scenarios(id) ON DELETE CASCADE,
      FOREIGN KEY (grid_cell_id) REFERENCES grid_cells(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS simulation_runs (
      id TEXT PRIMARY KEY,
      scenario_id TEXT NOT NULL,
      parameters_json TEXT NOT NULL,
      result_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (scenario_id) REFERENCES disaster_scenarios(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS assessment_reports (
      id TEXT PRIMARY KEY,
      scenario_id TEXT NOT NULL,
      format TEXT NOT NULL,
      generated_by TEXT NOT NULL,
      record_count INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (scenario_id) REFERENCES disaster_scenarios(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_grid_cells_scenario ON grid_cells(scenario_id, risk_score DESC);
    CREATE INDEX IF NOT EXISTS idx_detections_scenario ON detections(scenario_id, grid_cell_id);
    CREATE INDEX IF NOT EXISTS idx_georef_detection ON georeferenced_records(detection_id);
    CREATE INDEX IF NOT EXISTS idx_agent_runs_batch ON agent_runs(scenario_id, run_batch_id, step_order);
    CREATE INDEX IF NOT EXISTS idx_recs_scenario ON response_recommendations(scenario_id, rank_order);
  `);
}
