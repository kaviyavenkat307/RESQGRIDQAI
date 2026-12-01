import os
from sqlalchemy import (
    Boolean,
    Column,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    create_engine,
)
from sqlalchemy.orm import declarative_base, sessionmaker

DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///./resqgrid.db")
connect_args = {"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {}

engine = create_engine(DATABASE_URL, connect_args=connect_args)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


class DisasterScenarioModel(Base):
    __tablename__ = "disaster_scenarios"
    id = Column(String, primary_key=True, index=True)
    name = Column(String, nullable=False)
    disaster_type = Column(String, nullable=False)
    region_name = Column(String, nullable=False)
    center_lat = Column(Float, nullable=False)
    center_lon = Column(Float, nullable=False)
    water_level_m = Column(Float, nullable=False)
    is_demo = Column(Boolean, default=True)
    data_label = Column(String, nullable=False)
    status = Column(String, nullable=False)
    summary = Column(Text, nullable=False)
    created_at = Column(String, nullable=False)


class GridCellModel(Base):
    __tablename__ = "grid_cells"
    id = Column(String, primary_key=True, index=True)
    scenario_id = Column(String, ForeignKey("disaster_scenarios.id", ondelete="CASCADE"), index=True)
    cell_code = Column(String, nullable=False)
    center_lat = Column(Float, nullable=False)
    center_lon = Column(Float, nullable=False)
    bounds_geojson = Column(Text, nullable=False)
    flood_severity = Column(Float, nullable=False)
    water_depth_m = Column(Float, nullable=False)
    estimated_human_impact = Column(Float, nullable=False)
    affected_population = Column(Integer, nullable=False)
    damage_severity = Column(Float, nullable=False)
    isolation_score = Column(Float, nullable=False)
    accessibility_difficulty = Column(Float, nullable=False)
    critical_infra_impact = Column(Float, nullable=False)
    road_accessibility = Column(String, nullable=False)
    risk_score = Column(Float, nullable=False)
    priority_category = Column(String, nullable=False)
    recommended_action = Column(Text, nullable=False)
    reasoning_summary = Column(Text, nullable=False)


def init_db() -> None:
    Base.metadata.create_all(bind=engine)
