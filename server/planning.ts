import type {
  GridCell,
  Hospital,
  RescueResource,
  ResponseRecommendation,
  RoadSegment,
  Shelter,
} from '../src/types/resqgrid.ts';
import { haversineMeters } from './georeferencing.ts';

interface GraphEdge {
  to: string;
  segment: RoadSegment;
  weight: number;
}

/**
 * Deterministic Dijkstra shortest-path router on the OpenStreetMap-style road segment graph.
 * Excludes 'closed' road segments and optionally penalizes partially flooded roads.
 */
export function findBestRoute(
  startLat: number,
  startLon: number,
  targetLat: number,
  targetLon: number,
  roads: RoadSegment[],
  allowPartiallyFlooded = false
): {
  found: boolean;
  distance_m: number;
  road_names: string[];
  coordinates: Array<[number, number]>;
} {
  // Build node coordinate map and adjacency graph
  const nodeCoords = new Map<string, [number, number]>();
  const adj = new Map<string, GraphEdge[]>();

  for (const r of roads) {
    nodeCoords.set(r.from_node, [r.from_lon, r.from_lat]);
    nodeCoords.set(r.to_node, [r.to_lon, r.to_lat]);
    if (!adj.has(r.from_node)) adj.set(r.from_node, []);
    if (!adj.has(r.to_node)) adj.set(r.to_node, []);

    if (r.status === 'closed') continue;
    if (r.status === 'partially_flooded' && !allowPartiallyFlooded) continue;

    const penalty = r.status === 'partially_flooded' ? 2.4 : 1.0;
    const w = r.length_m * penalty;
    adj.get(r.from_node)!.push({ to: r.to_node, segment: r, weight: w });
    adj.get(r.to_node)!.push({ to: r.from_node, segment: r, weight: w });
  }

  if (nodeCoords.size === 0) {
    return { found: false, distance_m: Infinity, road_names: [], coordinates: [] };
  }

  const findNearestNode = (lat: number, lon: number): string | null => {
    let bestId: string | null = null;
    let bestDist = Infinity;
    for (const [id, [nLon, nLat]] of nodeCoords.entries()) {
      const d = haversineMeters(lat, lon, nLat, nLon);
      if (d < bestDist) {
        bestDist = d;
        bestId = id;
      }
    }
    return bestId;
  };

  const startNode = findNearestNode(startLat, startLon);
  const endNode = findNearestNode(targetLat, targetLon);
  if (!startNode || !endNode) {
    return { found: false, distance_m: Infinity, road_names: [], coordinates: [] };
  }

  // Standard Dijkstra
  const dist = new Map<string, number>();
  const prev = new Map<string, { node: string; roadName: string } | null>();
  const visited = new Set<string>();

  for (const n of nodeCoords.keys()) {
    dist.set(n, Infinity);
    prev.set(n, null);
  }
  dist.set(startNode, 0);

  while (true) {
    let u: string | null = null;
    let minD = Infinity;
    for (const [n, d] of dist.entries()) {
      if (!visited.has(n) && d < minD) {
        minD = d;
        u = n;
      }
    }
    if (!u || u === endNode || minD === Infinity) break;
    visited.add(u);

    for (const edge of adj.get(u) ?? []) {
      const alt = minD + edge.weight;
      if (alt < (dist.get(edge.to) ?? Infinity)) {
        dist.set(edge.to, alt);
        prev.set(edge.to, { node: u, roadName: edge.segment.name });
      }
    }
  }

  if ((dist.get(endNode) ?? Infinity) === Infinity) {
    return { found: false, distance_m: Infinity, road_names: [], coordinates: [] };
  }

  const pathNodes: string[] = [];
  const roadNames: string[] = [];
  let curr: string | null = endNode;
  while (curr) {
    pathNodes.unshift(curr);
    const p = prev.get(curr);
    if (p) {
      roadNames.unshift(p.roadName);
      curr = p.node;
    } else {
      curr = null;
    }
  }

  const coords: Array<[number, number]> = pathNodes.map((n) => nodeCoords.get(n)!);
  return {
    found: true,
    distance_m: Math.round(dist.get(endNode)!),
    road_names: [...new Set(roadNames)],
    coordinates: coords,
  };
}

export function generateDeterministicRescuePlan(params: {
  scenarioId: string;
  cells: GridCell[];
  roads: RoadSegment[];
  resources: RescueResource[];
  shelters: Shelter[];
  hospitals: Hospital[];
}): ResponseRecommendation[] {
  const sortedCells = [...params.cells]
    .filter((c) => c.priority_category === 'Critical' || c.priority_category === 'High' || c.risk_score >= 45)
    .sort((a, b) => b.risk_score - a.risk_score)
    .slice(0, 8);

  const availableBoats = params.resources.filter((r) => r.resource_type === 'rescue_boat');
  const availableAmbulances = params.resources.filter((r) => r.resource_type === 'ambulance');
  const availableTeams = params.resources.filter((r) => r.resource_type === 'sar_team');
  const availableHelis = params.resources.filter((r) => r.resource_type === 'helicopter');

  let boatIdx = 0;
  let ambIdx = 0;
  let teamIdx = 0;
  let heliIdx = 0;

  const openShelters = params.shelters.filter((s) => s.status !== 'closed' && s.capacity - s.current_occupancy > 0);
  const now = new Date().toISOString();

  return sortedCells.map((cell, index) => {
    const allocated: string[] = [];
    const constraints: string[] = [];

    // Deterministic water-depth and road-access resource matching
    if (cell.water_depth_m >= 0.8 || cell.road_accessibility === 'Impassable') {
      if (boatIdx < availableBoats.length) {
        allocated.push(availableBoats[boatIdx++].name);
      } else {
        constraints.push('All swiftwater rescue boats already allocated to higher-ranked cells');
      }
    }

    if (cell.road_accessibility !== 'Impassable') {
      if (ambIdx < availableAmbulances.length) {
        allocated.push(availableAmbulances[ambIdx++].name);
      } else {
        constraints.push('Ambulance fleet capacity constrained; mutual aid staging advised');
      }
    } else {
      constraints.push('Ground ambulance access blocked by floodwaters/road closure');
    }

    if (teamIdx < availableTeams.length) {
      allocated.push(availableTeams[teamIdx++].name);
    }

    if (cell.priority_category === 'Critical' && cell.isolation_score >= 70 && heliIdx < availableHelis.length) {
      allocated.push(availableHelis[heliIdx++].name);
    }

    // Find nearest open shelter with capacity
    const rankedShelters = [...openShelters].sort(
      (a, b) =>
        haversineMeters(cell.center_lat, cell.center_lon, a.latitude, a.longitude) -
        haversineMeters(cell.center_lat, cell.center_lon, b.latitude, b.longitude)
    );
    const targetShelter = rankedShelters[0];
    const shelterLabel = targetShelter
      ? `${targetShelter.name} (${targetShelter.capacity - targetShelter.current_occupancy} beds open)`
      : 'No open shelter capacity available';

    // Route calculation from primary depot/shelter to cell
    const depotLat = targetShelter?.latitude ?? cell.center_lat + 0.015;
    const depotLon = targetShelter?.longitude ?? cell.center_lon + 0.015;

    const primaryRoute = findBestRoute(depotLat, depotLon, cell.center_lat, cell.center_lon, params.roads, false);
    const fallbackRoute = findBestRoute(depotLat, depotLon, cell.center_lat, cell.center_lon, params.roads, true);

    const routeSummary = primaryRoute.found
      ? `Clear ground route (${(primaryRoute.distance_m / 1000).toFixed(2)} km) via ${primaryRoute.road_names.join(' -> ')}`
      : 'No dry ground corridor open; waterborne / air extraction staging required';

    const altRouteSummary = fallbackRoute.found
      ? `High-clearance / staging route (${(fallbackRoute.distance_m / 1000).toFixed(2)} km) via ${fallbackRoute.road_names.join(' -> ')}`
      : 'Direct marine boat launch from Valverde East Basin or helicopter hoist extraction';

    const routeCoords: Array<[number, number]> = primaryRoute.found
      ? primaryRoute.coordinates
      : fallbackRoute.found
      ? fallbackRoute.coordinates
      : [
          [depotLon, depotLat],
          [cell.center_lon, cell.center_lat],
        ];

    const suggestedResponse =
      cell.water_depth_m >= 0.8
        ? `Deploy ${allocated.join(' + ') || 'nearest staging unit'} for rooftop/upper-floor water extraction to ${targetShelter?.name ?? 'Staging Area'}.`
        : `Dispatch ${allocated.join(' + ') || 'ground response unit'} along passable arterial corridor for priority evacuation.`;

    const alternativeResponse =
      cell.road_accessibility === 'Impassable'
        ? 'Establish forward boat launch perimeter at nearest dry intersection and shuttle evacuees to high-ground ambulance transfer point.'
        : 'Reroute via high-clearance tactical corridor if water rises >0.3m on secondary feeder roads.';

    return {
      id: `rec-${cell.cell_code.toLowerCase()}`,
      scenario_id: params.scenarioId,
      grid_cell_id: cell.id,
      cell_code: cell.cell_code,
      rank_order: index + 1,
      risk_score: cell.risk_score,
      priority_category: cell.priority_category,
      reason_for_prioritization: cell.reasoning_summary,
      road_accessibility: cell.road_accessibility,
      suggested_response: suggestedResponse,
      alternative_response: alternativeResponse,
      allocated_resources: allocated.length > 0 ? allocated : ['Mutual-Aid Request Pending'],
      target_shelter: shelterLabel,
      route_summary: routeSummary,
      alternative_route_summary: altRouteSummary,
      route_coordinates: routeCoords,
      constraints: constraints.length > 0 ? constraints : ['Nominal resource & corridor availability'],
      review_status: 'pending_review',
      reviewer_note: null,
      requires_human_review: true,
      created_at: now,
    };
  });
}
