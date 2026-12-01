import math
from typing import Optional


EARTH_RADIUS_M = 6_371_000.0


def haversine_meters(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r_lat1, r_lon1, r_lat2, r_lon2 = map(math.radians, [lat1, lon1, lat2, lon2])
    d_lat = r_lat2 - r_lat1
    d_lon = r_lon2 - r_lon1
    a = math.sin(d_lat / 2) ** 2 + math.cos(r_lat1) * math.cos(r_lat2) * math.sin(d_lon / 2) ** 2
    return EARTH_RADIUS_M * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def project_pixel_to_geo(
    cx_norm: float,
    cy_norm: float,
    uav_lat: Optional[float],
    uav_lon: Optional[float],
    uav_alt_m: Optional[float],
    pitch_deg: float = -60.0,
    yaw_deg: float = 0.0,
    fov_deg: float = 70.0,
) -> dict:
    if uav_lat is None or uav_lon is None or uav_alt_m is None or uav_alt_m <= 0:
        return {
            "latitude": None,
            "longitude": None,
            "crs": "EPSG:4326",
            "positional_uncertainty_m": None,
            "georeferencing_status": "unavailable",
            "message": "Location estimate unavailable or insufficient metadata.",
        }

    h_fov = math.radians(fov_deg)
    v_fov = h_fov / (16.0 / 9.0)
    dx_ang = (cx_norm - 0.5) * h_fov
    dy_ang = (0.5 - cy_norm) * v_fov

    nadir_ang = max(0.08, min(math.pi / 2 - 0.05, math.radians(90.0 + pitch_deg) + dy_ang))
    forward_m = uav_alt_m * math.tan(nadir_ang)
    lateral_m = math.hypot(uav_alt_m, forward_m) * math.tan(dx_ang)

    yaw_rad = math.radians(yaw_deg)
    north_m = forward_m * math.cos(yaw_rad) - lateral_m * math.sin(yaw_rad)
    east_m = forward_m * math.sin(yaw_rad) + lateral_m * math.cos(yaw_rad)

    d_lat = math.degrees(north_m / EARTH_RADIUS_M)
    d_lon = math.degrees(east_m / (EARTH_RADIUS_M * math.cos(math.radians(uav_lat))))

    uncertainty = round(3.6 + abs(90 + pitch_deg) * 0.08 + (abs(cx_norm - 0.5) + abs(cy_norm - 0.5)) * 2.1, 2)
    return {
        "latitude": round(uav_lat + d_lat, 6),
        "longitude": round(uav_lon + d_lon, 6),
        "crs": "EPSG:4326",
        "positional_uncertainty_m": uncertainty,
        "georeferencing_status": "georeferenced",
    }
