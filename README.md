# RESQGRID AI — From Disaster Detection to Intelligent Rescue Decisions

Built for **PromptWars × TechSpark**.

RESQGRID AI transforms raw satellite and UAV/drone disaster imagery into explainable, geographically grounded rescue decisions via the **Disaster Decision Grid** and a structured **5-Agent AI Workflow** (`Vision → Geo → Risk → Rescue Planning → Command`).

---

## Core Innovation
Rather than stopping at isolated bounding boxes or a flood heatmap, RESQGRID AI divides the affected region into discrete **Disaster Decision Grid** units (`A1`–`D4`). Each cell combines detected objects, flood severity, population exposure, road-network accessibility, hospital/shelter capacity, and positional uncertainty into a transparent, configurable priority score and deterministic rescue plan gated by human coordinator approval.

---

## Tech Stack
- **Frontend**: React 19, Vite, TypeScript, Tailwind CSS, MapLibre GL JS, Recharts, Lucide Icons, jsPDF
- **Live Full-Stack Runtime**: Node.js + Express + Vite + built-in SQLite (`resqgrid.db`, 15 normalized tables)
- **Python FastAPI Companion Backend** (`/backend`): FastAPI, SQLAlchemy, Pydantic, Shapely, OpenCV/Pillow-compatible inference pipeline
- **Georeferencing & Routing**: WGS-84 pinhole camera ray-plane projection, Haversine ground-truth accuracy evaluator (≤ 10m target), deterministic Dijkstra road-graph shortest-path router

---

## Setup & Startup Commands

### Option A — Full-Stack Web App (Recommended for Instant Demo)
```powershell
# Windows PowerShell
npm install
npm run dev
```
Open `http://localhost:3000`. The SQLite database (`resqgrid.db`) seeds automatically with the **Valverde River Basin Flash Flood (Demo Scenario)**.

### Option B — Python FastAPI Companion Backend (Windows PowerShell)
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
uvicorn app.main:app --reload --port 8000
```

---

## 90-Second Hackathon Demo Flow
1. **Load Demo Scenario**: Click `Load Demo Scenario` in the top bar on **Command Dashboard**.
2. **Inspect Decision Grid**: View the 16-cell MapLibre map, KPI strip, Agent Activity Timeline, and latest Command Assessment.
3. **Geospatial Intel**: Click cell `C2` or `B2` to inspect scoring breakdown, road closures, hospitals, shelters, and detection evidence.
4. **Drone & Vision**: Toggle `Before / After Satellite Diff`, scrub frame extraction timestamps, toggle bounding boxes & flood segmentation, upload a file (with or without GPS metadata), and export an annotated PNG frame or WebM video.
5. **Agent Center**: Click `Execute Full Agent Workflow` to inspect typed JSON inputs/outputs and Command Agent missing-metadata warnings.
6. **Rescue Planning**: Adjust scoring weights, view the stacked risk chart, and **Approve** or **Defer** deterministic rescue plans.
7. **What-If Simulator**: Increase `Flood Water Level` or set `River Bridge Status` to `Collapsed` and observe newly critical cells and rerouted corridors.
8. **Assessment Reports**: Verify georeferencing accuracy (`Mean Error <= 10m`) and export **CSV**, **GeoJSON**, or **PDF**.

---

## Known Limitations
- Demonstration mode uses pre-calibrated flood imagery and synthetic geospatial coordinates (`Valverde Corridor`) so the workflow runs reliably offline without paid LLM or satellite API keys.
- Uploaded imagery without live GPU YOLO weights executes the clearly labelled modular CV heuristic fallback and enforces strict metadata checks (`"Location estimate unavailable or insufficient metadata"` when GPS/altitude is absent).
- Prototype scoring weights (`0.30 / 0.25 / 0.20 / 0.15 / 0.10`) require domain-expert calibration before operational deployment.
