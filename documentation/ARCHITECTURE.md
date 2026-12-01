# RESQGRID AI — Architecture & API Documentation

## Core Innovation: The Disaster Decision Grid
Instead of displaying only raw bounding boxes or an unactionable flood heatmap, RESQGRID AI partitions the disaster area into discrete 800m × 800m **Decision Grid Cells** (`A1`–`D4`). Each cell fuses multi-source observations into an explainable operational unit:

```
Priority Score = 0.30 × Human Impact
               + 0.25 × Damage Severity
               + 0.20 × Isolation Score
               + 0.15 × Accessibility Difficulty
               + 0.10 × Critical Infrastructure Impact
```
*(Weights are normalized 0–100, configurable at runtime, and explicitly marked as prototype assumptions requiring validation.)*

## End-to-End Pipeline
`Observe (Satellite & UAV Media) → Detect (Modular CV & Change Detection) → Locate (Pinhole Ray-Plane Projection & Ground-Truth Error Check) → Understand (Disaster Decision Grid Scoring) → Prioritize (5-Agent Workflow) → Respond (Dijkstra Road-Graph Rescue Planning + Human Approval)`

## REST API Endpoints
- `GET /api/scenarios` — List stored disaster scenarios
- `POST /api/scenarios/load-demo` — Reset/reload the Valverde Flood Demo Scenario
- `GET /api/scenarios/:id` — Retrieve full scenario bundle (cells, detections, accuracy, roads, shelters, hospitals, resources, recommendations, agent runs, files)
- `POST /api/uploads` — Upload JPEG/PNG/WEBP/MP4/WEBM with optional UAV GPS & camera telemetry (25MB max, MIME allowlist)
- `POST /api/analysis/start` — Execute the 5-Agent workflow (`Vision → Geo → Risk → Rescue Planning → Command`)
- `GET /api/detections` & `GET /api/georeferencing/accuracy` — Retrieve georeferenced records & Haversine positional error metrics
- `GET /api/grid-cells` & `POST /api/grid-cells/recalculate` — Inspect or re-weight Decision Grid cells
- `GET /api/rescue-plan`, `POST /api/rescue-plan`, `PATCH /api/rescue-plan/:id/review` — Generate deterministic plans & submit human coordinator approval/deferral
- `POST /api/simulation/run` — Run non-destructive What-If simulation comparing original vs. modified risk, routes, and priorities
- `POST /api/reports/export` — Export structured CSV, GeoJSON, or PDF reports
