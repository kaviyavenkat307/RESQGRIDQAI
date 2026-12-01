import os
import sqlite3
from pathlib import Path
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from app.database.db import init_db
from app.geospatial.georeferencing import project_pixel_to_geo
from app.risk.scoring import ScoringWeights, calculate_priority_score

app = FastAPI(
    title="RESQGRID AI API",
    description="Disaster Assessment & Rescue Decision Grid FastAPI Backend",
    version="1.0.0",
)

allowed_origins = os.getenv("ALLOWED_ORIGINS", "http://localhost:3000,http://localhost:5173").split(",")
app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=False,
    allow_methods=["GET", "POST", "PATCH"],
    allow_headers=["Content-Type"],
)

DB_PATH = Path(__file__).resolve().parents[2] / "resqgrid.db"


class ScoreRequest(BaseModel):
    human_impact: float
    damage_severity: float
    isolation_score: float
    accessibility_difficulty: float
    critical_infra_impact: float


class GeorefRequest(BaseModel):
    cx_norm: float
    cy_norm: float
    uav_lat: float | None = None
    uav_lon: float | None = None
    uav_alt_m: float | None = None
    pitch_deg: float = -60.0
    yaw_deg: float = 0.0


@app.on_event("startup")
def on_startup() -> None:
    init_db()


@app.get("/api/health")
def health() -> dict:
    return {"status": "ok", "service": "resqgrid-fastapi"}


@app.get("/api/scenarios")
def list_scenarios() -> dict:
    if not DB_PATH.exists():
        return {"scenarios": []}
    with sqlite3.connect(DB_PATH) as conn:
        conn.row_factory = sqlite3.Row
        rows = conn.execute("SELECT * FROM disaster_scenarios").fetchall()
        return {"scenarios": [dict(r) for r in rows]}


@app.get("/api/grid-cells")
def list_grid_cells(scenario_id: str = "demo-valverde-flood-2026") -> dict:
    if not DB_PATH.exists():
        raise HTTPException(status_code=404, detail="Database not seeded yet")
    with sqlite3.connect(DB_PATH) as conn:
        conn.row_factory = sqlite3.Row
        rows = conn.execute(
            "SELECT * FROM grid_cells WHERE scenario_id = ? ORDER BY risk_score DESC",
            (scenario_id,),
        ).fetchall()
        return {"cells": [dict(r) for r in rows]}


@app.post("/api/risk/score")
def score_cell(payload: ScoreRequest) -> dict:
    score, category = calculate_priority_score(
        payload.human_impact,
        payload.damage_severity,
        payload.isolation_score,
        payload.accessibility_difficulty,
        payload.critical_infra_impact,
        ScoringWeights(),
    )
    return {"priority_score": score, "priority_category": category}


@app.post("/api/georeference/project")
def georeference_detection(payload: GeorefRequest) -> dict:
    return project_pixel_to_geo(
        payload.cx_norm,
        payload.cy_norm,
        payload.uav_lat,
        payload.uav_lon,
        payload.uav_alt_m,
        payload.pitch_deg,
        payload.yaw_deg,
    )
