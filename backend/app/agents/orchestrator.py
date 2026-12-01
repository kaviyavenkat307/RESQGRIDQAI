from dataclasses import dataclass, asdict
from typing import Any
from app.risk.scoring import calculate_priority_score


@dataclass
class AgentStepOutput:
    agent_name: str
    step_order: int
    status: str
    confidence: float
    output: dict[str, Any]


class VisionAgent:
    def run(self, detections: list[dict[str, Any]]) -> AgentStepOutput:
        return AgentStepOutput(
            agent_name="Vision Agent",
            step_order=1,
            status="completed",
            confidence=0.91,
            output={"total_detections": len(detections), "mode": "Modular CV / Demo Profile"},
        )


class GeoAgent:
    def run(self, detections: list[dict[str, Any]]) -> AgentStepOutput:
        georef = [d for d in detections if d.get("latitude") is not None]
        return AgentStepOutput(
            agent_name="Geo Agent",
            step_order=2,
            status="completed" if len(georef) == len(detections) else "warning",
            confidence=0.92,
            output={"georeferenced": len(georef), "unavailable": len(detections) - len(georef)},
        )


class RiskAgent:
    def run(self, cells: list[dict[str, Any]]) -> AgentStepOutput:
        scored = []
        for c in cells:
            score, cat = calculate_priority_score(
                c["estimated_human_impact"],
                c["damage_severity"],
                c["isolation_score"],
                c["accessibility_difficulty"],
                c["critical_infra_impact"],
            )
            scored.append({"cell_code": c["cell_code"], "score": score, "priority": cat})
        return AgentStepOutput(
            agent_name="Risk Agent",
            step_order=3,
            status="completed",
            confidence=0.91,
            output={"scored_cells": scored},
        )


class RescuePlanningAgent:
    def run(self, ranked_cells: list[dict[str, Any]]) -> AgentStepOutput:
        return AgentStepOutput(
            agent_name="Rescue Planning Agent",
            step_order=4,
            status="completed",
            confidence=0.89,
            output={"plans_staged": len(ranked_cells), "requires_human_review": True},
        )


class CommandAgent:
    def run(self, steps: list[AgentStepOutput]) -> AgentStepOutput:
        return AgentStepOutput(
            agent_name="Command Agent",
            step_order=5,
            status="completed",
            confidence=0.90,
            output={"upstream_steps": [s.agent_name for s in steps], "human_gate": "pending_approval"},
        )


def execute_pipeline(detections: list[dict[str, Any]], cells: list[dict[str, Any]]) -> list[dict[str, Any]]:
    s1 = VisionAgent().run(detections)
    s2 = GeoAgent().run(detections)
    s3 = RiskAgent().run(cells)
    s4 = RescuePlanningAgent().run(s3.output["scored_cells"])
    s5 = CommandAgent().run([s1, s2, s3, s4])
    return [asdict(s) for s in (s1, s2, s3, s4, s5)]
