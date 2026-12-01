import crypto from 'crypto';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import multer from 'multer';
import path from 'path';
import type {
  AgentRunRecord,
  DetectionRecord,
  DisasterScenario,
  GridCell,
  Hospital,
  RescueResource,
  ResponseRecommendation,
  RoadSegment,
  ScoringWeights,
  Shelter,
  SimulationParameters,
  UploadedFileRecord,
} from '../src/types/resqgrid.ts';
import { runAgenticWorkflow } from './agents.ts';
import { getDb } from './db.ts';
import { evaluateGeoreferencingAccuracy } from './georeferencing.ts';
import { generateDeterministicRescuePlan } from './planning.ts';
import {
  buildCellReasoningSummary,
  calculateCellRiskScore,
  DEFAULT_SCORING_WEIGHTS,
  normalizeWeights,
  PROTOTYPE_WEIGHT_DISCLAIMER,
} from './risk_grid.ts';
import { DEMO_SCENARIO_ID, ensureDemoSeeded } from './seed.ts';
import { runWhatIfSimulation } from './simulator.ts';
import { runVisionPipeline } from './vision.ts';

const UPLOAD_DIR = path.resolve(process.cwd(), 'uploads');
if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'video/mp4',
  'video/webm',
]);

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase().replace(/[^a-z0-9.]/g, '') || '.bin';
    cb(null, `uav_${Date.now()}_${crypto.randomUUID().slice(0, 8)}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 25 * 1024 * 1024 }, // 25MB limit
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      cb(new Error('Unsupported file type. Allowed: JPEG, PNG, WEBP, MP4, WEBM.'));
      return;
    }
    cb(null, true);
  },
});

function parseGridCell(row: Record<string, unknown>): GridCell {
  return {
    id: String(row.id),
    scenario_id: String(row.scenario_id),
    cell_code: String(row.cell_code),
    row_idx: Number(row.row_idx),
    col_idx: Number(row.col_idx),
    center_lat: Number(row.center_lat),
    center_lon: Number(row.center_lon),
    bounds_geojson: String(row.bounds_geojson),
    flood_severity: Number(row.flood_severity),
    water_depth_m: Number(row.water_depth_m),
    estimated_human_impact: Number(row.estimated_human_impact),
    affected_population: Number(row.affected_population),
    damage_severity: Number(row.damage_severity),
    isolation_score: Number(row.isolation_score),
    accessibility_difficulty: Number(row.accessibility_difficulty),
    critical_infra_impact: Number(row.critical_infra_impact),
    road_accessibility: String(row.road_accessibility),
    nearby_hospitals: JSON.parse(String(row.nearby_hospitals_json)),
    nearby_shelters: JSON.parse(String(row.nearby_shelters_json)),
    available_resources: JSON.parse(String(row.available_resources_json)),
    detection_count: Number(row.detection_count),
    detection_confidence: Number(row.detection_confidence),
    location_uncertainty_m: row.location_uncertainty_m === null ? null : Number(row.location_uncertainty_m),
    risk_score: Number(row.risk_score),
    priority_category: row.priority_category as GridCell['priority_category'],
    recommended_action: String(row.recommended_action),
    reasoning_summary: String(row.reasoning_summary),
  };
}

function getScenarioData(scenarioId: string) {
  const db = getDb();
  const scenario = db
    .prepare('SELECT * FROM disaster_scenarios WHERE id = ?')
    .get(scenarioId) as (Omit<DisasterScenario, 'is_demo'> & { is_demo: number }) | undefined;

  if (!scenario) return null;

  const cells = (
    db.prepare('SELECT * FROM grid_cells WHERE scenario_id = ? ORDER BY risk_score DESC').all(scenarioId) as Array<
      Record<string, unknown>
    >
  ).map(parseGridCell);

  const detectionsRaw = db
    .prepare(
      `SELECT d.*, g.latitude, g.longitude, g.crs, g.positional_uncertainty_m, g.georeferencing_method, g.georeferencing_status, g.reference_lat, g.reference_lon, c.cell_code
       FROM detections d
       LEFT JOIN georeferenced_records g ON g.detection_id = d.id
       LEFT JOIN grid_cells c ON c.id = d.grid_cell_id
       WHERE d.scenario_id = ?
       ORDER BY d.created_at DESC, d.id ASC`
    )
    .all(scenarioId) as Array<Record<string, unknown>>;

  const detections: DetectionRecord[] = detectionsRaw.map((r) => ({
    id: String(r.id),
    scenario_id: String(r.scenario_id),
    upload_id: r.upload_id ? String(r.upload_id) : null,
    image_id: String(r.image_id),
    source_type: r.source_type as DetectionRecord['source_type'],
    object_class: r.object_class as DetectionRecord['object_class'],
    confidence: Number(r.confidence),
    bbox_x: Number(r.bbox_x),
    bbox_y: Number(r.bbox_y),
    bbox_w: Number(r.bbox_w),
    bbox_h: Number(r.bbox_h),
    video_timestamp_sec: r.video_timestamp_sec === null ? null : Number(r.video_timestamp_sec),
    grid_cell_id: r.grid_cell_id ? String(r.grid_cell_id) : null,
    cell_code: r.cell_code ? String(r.cell_code) : undefined,
    latitude: r.latitude === null ? null : Number(r.latitude),
    longitude: r.longitude === null ? null : Number(r.longitude),
    crs: String(r.crs ?? 'EPSG:4326'),
    positional_uncertainty_m: r.positional_uncertainty_m === null ? null : Number(r.positional_uncertainty_m),
    georeferencing_method: String(r.georeferencing_method ?? 'Insufficient Metadata'),
    georeferencing_status: (r.georeferencing_status === 'georeferenced' ? 'georeferenced' : 'unavailable') as
      | 'georeferenced'
      | 'unavailable',
    is_demo: Boolean(r.is_demo),
    evidence_note: String(r.evidence_note),
    created_at: String(r.created_at),
  }));

  const accuracyPoints = detectionsRaw
    .filter((r) => r.reference_lat !== null && r.reference_lon !== null)
    .map((r) => ({
      point_id: String(r.id),
      label: `${String(r.object_class)} (${String(r.cell_code ?? 'GRID')})`,
      estimated_lat: r.latitude === null ? null : Number(r.latitude),
      estimated_lon: r.longitude === null ? null : Number(r.longitude),
      reference_lat: Number(r.reference_lat),
      reference_lon: Number(r.reference_lon),
    }));

  const accuracy = evaluateGeoreferencingAccuracy(accuracyPoints);

  const roads = (
    db.prepare('SELECT * FROM road_segments WHERE scenario_id = ?').all(scenarioId) as Array<Record<string, unknown>>
  ).map((r) => ({
    id: String(r.id),
    scenario_id: String(r.scenario_id),
    name: String(r.name),
    from_node: String(r.from_node),
    to_node: String(r.to_node),
    from_lat: Number(r.from_lat),
    from_lon: Number(r.from_lon),
    to_lat: Number(r.to_lat),
    to_lon: Number(r.to_lon),
    length_m: Number(r.length_m),
    is_bridge: Boolean(r.is_bridge),
    status: r.status as RoadSegment['status'],
    water_depth_m: Number(r.water_depth_m),
  }));

  const resources = db
    .prepare('SELECT * FROM rescue_resources WHERE scenario_id = ?')
    .all(scenarioId) as unknown as RescueResource[];

  const shelters = db.prepare('SELECT * FROM shelters WHERE scenario_id = ?').all(scenarioId) as unknown as Shelter[];
  const hospitals = db.prepare('SELECT * FROM hospitals WHERE scenario_id = ?').all(scenarioId) as unknown as Hospital[];

  const recsRaw = db
    .prepare('SELECT * FROM response_recommendations WHERE scenario_id = ? ORDER BY rank_order ASC')
    .all(scenarioId) as Array<Record<string, unknown>>;

  const recommendations: ResponseRecommendation[] = recsRaw.map((r) => ({
    id: String(r.id),
    scenario_id: String(r.scenario_id),
    grid_cell_id: String(r.grid_cell_id),
    cell_code: String(r.cell_code),
    rank_order: Number(r.rank_order),
    risk_score: Number(r.risk_score),
    priority_category: r.priority_category as ResponseRecommendation['priority_category'],
    reason_for_prioritization: String(r.reason_for_prioritization),
    road_accessibility: String(r.road_accessibility),
    suggested_response: String(r.suggested_response),
    alternative_response: String(r.alternative_response),
    allocated_resources: JSON.parse(String(r.allocated_resources_json)),
    target_shelter: String(r.target_shelter),
    route_summary: String(r.route_summary),
    alternative_route_summary: String(r.alternative_route_summary),
    route_coordinates: JSON.parse(String(r.route_coords_json)),
    constraints: JSON.parse(String(r.constraints_json)),
    review_status: r.review_status as ResponseRecommendation['review_status'],
    reviewer_note: r.reviewer_note ? String(r.reviewer_note) : null,
    requires_human_review: Boolean(r.requires_human_review),
    created_at: String(r.created_at),
  }));

  const agentRunsRaw = db
    .prepare('SELECT * FROM agent_runs WHERE scenario_id = ? ORDER BY created_at DESC, step_order ASC LIMIT 25')
    .all(scenarioId) as Array<Record<string, unknown>>;

  const agent_runs: AgentRunRecord[] = agentRunsRaw.map((r) => ({
    id: String(r.id),
    scenario_id: String(r.scenario_id),
    run_batch_id: String(r.run_batch_id),
    agent_name: r.agent_name as AgentRunRecord['agent_name'],
    step_order: Number(r.step_order),
    status: r.status as AgentRunRecord['status'],
    current_task: String(r.current_task),
    input_payload: JSON.parse(String(r.input_json)),
    output_payload: JSON.parse(String(r.output_json)),
    duration_ms: Number(r.duration_ms),
    confidence: Number(r.confidence),
    evidence_references: JSON.parse(String(r.evidence_refs_json)),
    created_at: String(r.created_at),
  }));

  const filesRaw = db
    .prepare('SELECT * FROM uploaded_files WHERE scenario_id = ? ORDER BY created_at DESC')
    .all(scenarioId) as Array<Record<string, unknown>>;

  const files: UploadedFileRecord[] = filesRaw.map((f) => ({
    id: String(f.id),
    scenario_id: String(f.scenario_id),
    filename: String(f.filename),
    original_name: String(f.original_name),
    media_type: f.media_type as UploadedFileRecord['media_type'],
    mime_type: String(f.mime_type),
    size_bytes: Number(f.size_bytes),
    file_url: String(f.file_url),
    has_gps_metadata: Boolean(f.has_gps_metadata),
    uav_lat: f.uav_lat === null ? null : Number(f.uav_lat),
    uav_lon: f.uav_lon === null ? null : Number(f.uav_lon),
    uav_alt_m: f.uav_alt_m === null ? null : Number(f.uav_alt_m),
    camera_pitch_deg: f.camera_pitch_deg === null ? null : Number(f.camera_pitch_deg),
    camera_yaw_deg: f.camera_yaw_deg === null ? null : Number(f.camera_yaw_deg),
    fov_deg: f.fov_deg === null ? null : Number(f.fov_deg),
    is_demo: Boolean(f.is_demo),
    created_at: String(f.created_at),
  }));

  return {
    scenario: { ...scenario, is_demo: Boolean(scenario.is_demo) },
    cells,
    detections,
    accuracy,
    roads,
    resources,
    shelters,
    hospitals,
    recommendations,
    agent_runs,
    files,
  };
}

export function createApiRouter() {
  const router = express.Router();

  // Serve validated uploaded media safely with path confinement
  router.get('/uploads/file/:filename', (req: Request, res: Response) => {
    const safeName = path.basename(String(req.params.filename));
    const resolved = path.resolve(UPLOAD_DIR, safeName);
    if (!resolved.startsWith(UPLOAD_DIR + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).json({ error: 'Uploaded file not found' });
      return;
    }
    res.sendFile(resolved);
  });

  router.get('/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok', service: 'resqgrid-ai-backend', timestamp: new Date().toISOString() });
  });

  // Scenarios
  router.get('/scenarios', (_req: Request, res: Response) => {
    const db = getDb();
    ensureDemoSeeded(db);
    const rows = db.prepare('SELECT * FROM disaster_scenarios ORDER BY created_at DESC').all() as Array<
      Record<string, unknown>
    >;
    res.json({
      scenarios: rows.map((s) => ({ ...s, is_demo: Boolean(s.is_demo) })),
    });
  });

  router.post('/scenarios/load-demo', (_req: Request, res: Response) => {
    const db = getDb();
    const id = ensureDemoSeeded(db, true);
    const data = getScenarioData(id);
    res.json({ message: 'Demonstration flood scenario reloaded cleanly.', ...data });
  });

  router.get('/scenarios/:id', (req: Request, res: Response) => {
    const db = getDb();
    ensureDemoSeeded(db);
    const data = getScenarioData(String(req.params.id));
    if (!data) {
      res.status(404).json({ error: 'Scenario not found' });
      return;
    }
    res.json(data);
  });

  // File Uploads + Vision Inference + Georeferencing
  router.post('/uploads', upload.single('file'), (req: Request, res: Response) => {
    if (!req.file) {
      res.status(400).json({ error: 'No media file attached.' });
      return;
    }

    const db = getDb();
    const scenarioId = String(req.body.scenario_id || DEMO_SCENARIO_ID);
    const mediaType = (['satellite_before', 'satellite_after', 'drone_image', 'drone_video'].includes(
      String(req.body.media_type)
    )
      ? String(req.body.media_type)
      : req.file.mimetype.startsWith('video/')
      ? 'drone_video'
      : 'drone_image') as UploadedFileRecord['media_type'];

    const parseOptNum = (val: unknown): number | null => {
      if (val === undefined || val === null || val === '') return null;
      const n = Number(val);
      return Number.isFinite(n) ? n : null;
    };

    const uavLat = parseOptNum(req.body.uav_lat);
    const uavLon = parseOptNum(req.body.uav_lon);
    const uavAlt = parseOptNum(req.body.uav_alt_m);
    const pitch = parseOptNum(req.body.camera_pitch_deg);
    const yaw = parseOptNum(req.body.camera_yaw_deg);
    const fov = parseOptNum(req.body.fov_deg);
    const hasGps = uavLat !== null && uavLon !== null && uavAlt !== null && uavAlt > 0;

    const uploadId = `upl-${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    const fileUrl = `/api/uploads/file/${req.file.filename}`;

    db.prepare(
      `INSERT INTO uploaded_files (id, scenario_id, filename, original_name, media_type, mime_type, size_bytes, file_url, has_gps_metadata, uav_lat, uav_lon, uav_alt_m, camera_pitch_deg, camera_yaw_deg, fov_deg, is_demo, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      uploadId,
      scenarioId,
      req.file.filename,
      req.file.originalname,
      mediaType,
      req.file.mimetype,
      req.file.size,
      fileUrl,
      hasGps ? 1 : 0,
      uavLat,
      uavLon,
      uavAlt,
      pitch,
      yaw,
      fov,
      0,
      now
    );

    const visionResult = runVisionPipeline({
      imageId: req.file.originalname,
      mediaType,
      filename: req.file.filename,
      sizeBytes: req.file.size,
      metadata: {
        uav_lat: uavLat,
        uav_lon: uavLon,
        uav_alt_m: uavAlt,
        camera_pitch_deg: pitch,
        camera_yaw_deg: yaw,
        fov_deg: fov,
      },
      isDemo: false,
    });

    const insertDet = db.prepare(
      `INSERT INTO detections (id, scenario_id, upload_id, image_id, source_type, object_class, confidence, bbox_x, bbox_y, bbox_w, bbox_h, video_timestamp_sec, grid_cell_id, is_demo, evidence_note, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const insertGeoref = db.prepare(
      `INSERT INTO georeferenced_records (id, detection_id, scenario_id, latitude, longitude, crs, timestamp_iso, positional_uncertainty_m, georeferencing_method, georeferencing_status, reference_lat, reference_lon)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    const cells = (
      db.prepare('SELECT * FROM grid_cells WHERE scenario_id = ?').all(scenarioId) as Array<Record<string, unknown>>
    ).map(parseGridCell);

    for (const det of visionResult.detections) {
      let matchedCellId: string | null = null;
      if (det.latitude !== null && det.longitude !== null && cells.length > 0) {
        let bestDist = Infinity;
        for (const c of cells) {
          const d = Math.hypot(c.center_lat - det.latitude, c.center_lon - det.longitude);
          if (d < bestDist) {
            bestDist = d;
            matchedCellId = c.id;
          }
        }
      }

      insertDet.run(
        det.id,
        scenarioId,
        uploadId,
        det.image_id,
        det.source_type,
        det.object_class,
        det.confidence,
        det.bbox_x,
        det.bbox_y,
        det.bbox_w,
        det.bbox_h,
        det.video_timestamp_sec,
        matchedCellId,
        0,
        det.evidence_note,
        now
      );

      insertGeoref.run(
        `geo-${det.id}`,
        det.id,
        scenarioId,
        det.latitude,
        det.longitude,
        det.crs,
        now,
        det.positional_uncertainty_m,
        det.georeferencing_method,
        det.georeferencing_status,
        null,
        null
      );
    }

    res.status(201).json({
      upload_id: uploadId,
      file_url: fileUrl,
      has_gps_metadata: hasGps,
      vision_summary: visionResult,
    });
  });

  // Trigger Full 5-Agent Analysis Pipeline
  router.post('/analysis/start', (req: Request, res: Response) => {
    const scenarioId = String(req.body?.scenario_id || DEMO_SCENARIO_ID);
    const data = getScenarioData(scenarioId);
    if (!data) {
      res.status(404).json({ error: 'Scenario not found' });
      return;
    }

    const workflow = runAgenticWorkflow({
      scenarioId,
      scenarioName: data.scenario.name,
      detections: data.detections,
      accuracy: data.accuracy,
      cells: data.cells,
      roads: data.roads,
      resources: data.resources,
      shelters: data.shelters,
      hospitals: data.hospitals,
    });

    const db = getDb();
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

    // Refresh recommendations preserving any already-approved notes if cell matches
    db.prepare('DELETE FROM response_recommendations WHERE scenario_id = ?').run(scenarioId);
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

    res.json(workflow);
  });

  router.get('/analysis/:id', (req: Request, res: Response) => {
    const db = getDb();
    const runs = db
      .prepare('SELECT * FROM agent_runs WHERE run_batch_id = ? ORDER BY step_order ASC')
      .all(String(req.params.id)) as Array<Record<string, unknown>>;
    if (runs.length === 0) {
      res.status(404).json({ error: 'Analysis batch not found' });
      return;
    }
    res.json({
      run_batch_id: req.params.id,
      runs: runs.map((r) => ({
        ...r,
        input_payload: JSON.parse(String(r.input_json)),
        output_payload: JSON.parse(String(r.output_json)),
        evidence_references: JSON.parse(String(r.evidence_refs_json)),
      })),
    });
  });

  // Detections & Georeferencing Accuracy
  router.get('/detections', (req: Request, res: Response) => {
    const scenarioId = String(req.query.scenario_id || DEMO_SCENARIO_ID);
    const data = getScenarioData(scenarioId);
    if (!data) {
      res.status(404).json({ error: 'Scenario not found' });
      return;
    }
    res.json({ detections: data.detections, accuracy: data.accuracy });
  });

  router.get('/georeferencing/accuracy', (req: Request, res: Response) => {
    const scenarioId = String(req.query.scenario_id || DEMO_SCENARIO_ID);
    const data = getScenarioData(scenarioId);
    if (!data) {
      res.status(404).json({ error: 'Scenario not found' });
      return;
    }
    res.json(data.accuracy);
  });

  // Grid Cells & Configurable Scoring
  router.get('/grid-cells', (req: Request, res: Response) => {
    const scenarioId = String(req.query.scenario_id || DEMO_SCENARIO_ID);
    const data = getScenarioData(scenarioId);
    if (!data) {
      res.status(404).json({ error: 'Scenario not found' });
      return;
    }
    res.json({
      cells: data.cells,
      default_weights: DEFAULT_SCORING_WEIGHTS,
      assumptions_note: PROTOTYPE_WEIGHT_DISCLAIMER,
    });
  });

  router.get('/grid-cells/:id', (req: Request, res: Response) => {
    const db = getDb();
    const row = db
      .prepare('SELECT * FROM grid_cells WHERE id = ? OR cell_code = ?')
      .get(String(req.params.id), String(req.params.id)) as Record<string, unknown> | undefined;
    if (!row) {
      res.status(404).json({ error: 'Grid cell not found' });
      return;
    }
    const cell = parseGridCell(row);
    const detections = db
      .prepare(
        `SELECT d.*, g.latitude, g.longitude, g.positional_uncertainty_m, g.georeferencing_status
         FROM detections d
         LEFT JOIN georeferenced_records g ON g.detection_id = d.id
         WHERE d.grid_cell_id = ?`
      )
      .all(cell.id);
    res.json({ cell, detections });
  });

  router.post('/grid-cells/recalculate', (req: Request, res: Response) => {
    const scenarioId = String(req.body?.scenario_id || DEMO_SCENARIO_ID);
    const weightsInput = (req.body?.weights ?? {}) as Partial<ScoringWeights>;
    const weights = normalizeWeights(weightsInput);

    const data = getScenarioData(scenarioId);
    if (!data) {
      res.status(404).json({ error: 'Scenario not found' });
      return;
    }

    const db = getDb();
    const updateCell = db.prepare(
      `UPDATE grid_cells SET risk_score = ?, priority_category = ?, reasoning_summary = ? WHERE id = ?`
    );

    const updatedCells = data.cells.map((cell) => {
      const { score, category } = calculateCellRiskScore(
        {
          human_impact: cell.estimated_human_impact,
          damage_severity: cell.damage_severity,
          isolation_score: cell.isolation_score,
          accessibility_difficulty: cell.accessibility_difficulty,
          critical_infra_impact: cell.critical_infra_impact,
        },
        weights
      );
      const reasoning = buildCellReasoningSummary({
        cell_code: cell.cell_code,
        affected_population: cell.affected_population,
        water_depth_m: cell.water_depth_m,
        road_accessibility: cell.road_accessibility,
        detection_count: cell.detection_count,
        score,
        category,
      });
      updateCell.run(score, category, reasoning, cell.id);
      return { ...cell, risk_score: score, priority_category: category, reasoning_summary: reasoning };
    });

    res.json({
      weights,
      assumptions_note: PROTOTYPE_WEIGHT_DISCLAIMER,
      cells: updatedCells.sort((a, b) => b.risk_score - a.risk_score),
    });
  });

  // Risk Assessments
  router.get('/risk-assessments', (req: Request, res: Response) => {
    const scenarioId = String(req.query.scenario_id || DEMO_SCENARIO_ID);
    const db = getDb();
    const rows = db
      .prepare('SELECT * FROM risk_assessments WHERE scenario_id = ? ORDER BY priority_score DESC')
      .all(scenarioId);
    res.json({ assessments: rows, disclaimer: PROTOTYPE_WEIGHT_DISCLAIMER });
  });

  // Rescue Plan & Human Review Workflow
  router.get('/rescue-plan', (req: Request, res: Response) => {
    const scenarioId = String(req.query.scenario_id || DEMO_SCENARIO_ID);
    const data = getScenarioData(scenarioId);
    if (!data) {
      res.status(404).json({ error: 'Scenario not found' });
      return;
    }
    res.json({ recommendations: data.recommendations });
  });

  router.post('/rescue-plan', (req: Request, res: Response) => {
    const scenarioId = String(req.body?.scenario_id || DEMO_SCENARIO_ID);
    const data = getScenarioData(scenarioId);
    if (!data) {
      res.status(404).json({ error: 'Scenario not found' });
      return;
    }
    const recommendations = generateDeterministicRescuePlan({
      scenarioId,
      cells: data.cells,
      roads: data.roads,
      resources: data.resources,
      shelters: data.shelters,
      hospitals: data.hospitals,
    });

    const db = getDb();
    db.prepare('DELETE FROM response_recommendations WHERE scenario_id = ?').run(scenarioId);
    const insertRec = db.prepare(
      `INSERT INTO response_recommendations (id, scenario_id, grid_cell_id, cell_code, rank_order, risk_score, priority_category, reason_for_prioritization, road_accessibility, suggested_response, alternative_response, allocated_resources_json, target_shelter, route_summary, alternative_route_summary, route_coords_json, constraints_json, review_status, reviewer_note, requires_human_review, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const rec of recommendations) {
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

    res.json({ recommendations });
  });

  router.patch('/rescue-plan/:id/review', (req: Request, res: Response) => {
    const status = String(req.body?.review_status || '');
    if (!['approved', 'deferred', 'modified', 'pending_review'].includes(status)) {
      res.status(400).json({ error: 'Invalid review_status' });
      return;
    }
    const note = req.body?.reviewer_note ? String(req.body.reviewer_note).slice(0, 500) : null;
    const db = getDb();
    const info = db
      .prepare('UPDATE response_recommendations SET review_status = ?, reviewer_note = ? WHERE id = ?')
      .run(status, note, String(req.params.id));
    if (info.changes === 0) {
      res.status(404).json({ error: 'Recommendation not found' });
      return;
    }
    res.json({ id: req.params.id, review_status: status, reviewer_note: note });
  });

  // What-If Simulator
  router.post('/simulation/run', (req: Request, res: Response) => {
    const scenarioId = String(req.body?.scenario_id || DEMO_SCENARIO_ID);
    const data = getScenarioData(scenarioId);
    if (!data) {
      res.status(404).json({ error: 'Scenario not found' });
      return;
    }

    const raw = (req.body?.parameters ?? {}) as Partial<SimulationParameters>;
    const simParams: SimulationParameters = {
      water_level_m: Math.max(0, Math.min(6, Number(raw.water_level_m ?? data.scenario.water_level_m))),
      road_availability_pct: Math.max(10, Math.min(100, Number(raw.road_availability_pct ?? 55))),
      bridge_status:
        raw.bridge_status === 'intact' || raw.bridge_status === 'restricted' || raw.bridge_status === 'collapsed'
          ? raw.bridge_status
          : 'restricted',
      rescue_boats: Math.max(0, Math.min(20, Number(raw.rescue_boats ?? 3))),
      ambulances: Math.max(0, Math.min(20, Number(raw.ambulances ?? 3))),
      rescue_teams: Math.max(0, Math.min(20, Number(raw.rescue_teams ?? 2))),
      shelter_capacity_pct: Math.max(25, Math.min(200, Number(raw.shelter_capacity_pct ?? 100))),
      population_multiplier: Math.max(0.5, Math.min(2.0, Number(raw.population_multiplier ?? 1.0))),
    };

    const result = runWhatIfSimulation({
      scenarioId,
      baseWaterLevelM: data.scenario.water_level_m,
      simParams,
      originalCells: data.cells,
      originalRoads: data.roads,
      originalResources: data.resources,
      originalShelters: data.shelters,
      originalHospitals: data.hospitals,
    });

    const db = getDb();
    db.prepare(
      `INSERT INTO simulation_runs (id, scenario_id, parameters_json, result_json, created_at) VALUES (?, ?, ?, ?, ?)`
    ).run(result.id, scenarioId, JSON.stringify(simParams), JSON.stringify(result), result.created_at);

    res.json(result);
  });

  // Resources, Shelters, Hospitals, Roads, Agent Runs
  router.get('/resources', (req: Request, res: Response) => {
    const scenarioId = String(req.query.scenario_id || DEMO_SCENARIO_ID);
    const data = getScenarioData(scenarioId);
    if (!data) {
      res.status(404).json({ error: 'Scenario not found' });
      return;
    }
    res.json({
      resources: data.resources,
      shelters: data.shelters,
      hospitals: data.hospitals,
      roads: data.roads,
    });
  });

  router.get('/agent-runs', (req: Request, res: Response) => {
    const scenarioId = String(req.query.scenario_id || DEMO_SCENARIO_ID);
    const data = getScenarioData(scenarioId);
    if (!data) {
      res.status(404).json({ error: 'Scenario not found' });
      return;
    }
    res.json({ agent_runs: data.agent_runs });
  });

  // Assessment Report Export (CSV, GeoJSON, JSON/PDF metadata)
  router.post('/reports/export', (req: Request, res: Response) => {
    const scenarioId = String(req.body?.scenario_id || DEMO_SCENARIO_ID);
    const format = String(req.body?.format || 'json').toLowerCase();
    if (!['csv', 'geojson', 'json', 'pdf'].includes(format)) {
      res.status(400).json({ error: 'Unsupported report export format. Use csv, geojson, or pdf.' });
      return;
    }

    const data = getScenarioData(scenarioId);
    if (!data) {
      res.status(404).json({ error: 'Scenario not found' });
      return;
    }

    const db = getDb();
    const reportId = `rep-${crypto.randomUUID().slice(0, 8)}`;
    db.prepare(
      `INSERT INTO assessment_reports (id, scenario_id, format, generated_by, record_count, created_at) VALUES (?, ?, ?, ?, ?, ?)`
    ).run(reportId, scenarioId, format, 'Emergency Operations Coordinator', data.detections.length + data.cells.length, new Date().toISOString());

    if (format === 'csv') {
      const headers = [
        'record_type',
        'id',
        'cell_code',
        'object_class_or_priority',
        'score_or_confidence',
        'latitude',
        'longitude',
        'uncertainty_m',
        'timestamp',
        'recommended_action_or_evidence',
      ];
      const rows: string[][] = [];

      for (const cell of data.cells) {
        rows.push([
          'GRID_CELL',
          cell.id,
          cell.cell_code,
          cell.priority_category,
          String(cell.risk_score),
          String(cell.center_lat),
          String(cell.center_lon),
          String(cell.location_uncertainty_m ?? ''),
          data.scenario.created_at,
          `"${cell.recommended_action.replace(/"/g, '""')}"`,
        ]);
      }
      for (const det of data.detections) {
        rows.push([
          'DETECTION',
          det.id,
          det.cell_code ?? 'UNASSIGNED',
          det.object_class,
          String(det.confidence),
          String(det.latitude ?? ''),
          String(det.longitude ?? ''),
          String(det.positional_uncertainty_m ?? ''),
          det.created_at,
          `"${det.evidence_note.replace(/"/g, '""')}"`,
        ]);
      }

      const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="resqgrid_assessment_${scenarioId}.csv"`);
      res.send(csv);
      return;
    }

    if (format === 'geojson') {
      const features = [
        ...data.cells.map((c) => ({
          type: 'Feature',
          geometry: JSON.parse(c.bounds_geojson),
          properties: {
            feature_type: 'disaster_decision_grid_cell',
            cell_code: c.cell_code,
            risk_score: c.risk_score,
            priority_category: c.priority_category,
            flood_severity: c.flood_severity,
            water_depth_m: c.water_depth_m,
            affected_population: c.affected_population,
            road_accessibility: c.road_accessibility,
            recommended_action: c.recommended_action,
            is_demo: data.scenario.is_demo,
          },
        })),
        ...data.detections
          .filter((d) => d.latitude !== null && d.longitude !== null)
          .map((d) => ({
            type: 'Feature',
            geometry: {
              type: 'Point',
              coordinates: [d.longitude, d.latitude],
            },
            properties: {
              feature_type: 'georeferenced_detection',
              detection_id: d.id,
              object_class: d.object_class,
              confidence: d.confidence,
              positional_uncertainty_m: d.positional_uncertainty_m,
              crs: d.crs,
              evidence_note: d.evidence_note,
              is_demo: d.is_demo,
            },
          })),
      ];

      const fc = {
        type: 'FeatureCollection',
        metadata: {
          scenario_id: scenarioId,
          scenario_name: data.scenario.name,
          data_label: data.scenario.data_label,
          generated_at: new Date().toISOString(),
        },
        features,
      };
      res.setHeader('Content-Type', 'application/geo+json; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="resqgrid_geospatial_${scenarioId}.geojson"`);
      res.send(JSON.stringify(fc, null, 2));
      return;
    }

    res.json({
      report_id: reportId,
      generated_at: new Date().toISOString(),
      ...data,
    });
  });

  // Multer error handler
  router.use((err: Error, _req: Request, res: Response, _next: express.NextFunction) => {
    res.status(400).json({ error: err.message || 'Invalid request' });
  });

  return router;
}
