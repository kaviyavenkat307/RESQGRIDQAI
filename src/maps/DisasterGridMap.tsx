import { useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import { Layers, RotateCcw } from 'lucide-react';

maplibregl.setWorkerUrl('/maplibre-gl-worker.mjs');
import type {
  DetectionRecord,
  GridCell,
  Hospital,
  PriorityCategory,
  RescueResource,
  ResponseRecommendation,
  RoadSegment,
  Shelter,
} from '../types/resqgrid';

interface DisasterGridMapProps {
  cells: GridCell[];
  detections: DetectionRecord[];
  roads: RoadSegment[];
  hospitals: Hospital[];
  shelters: Shelter[];
  resources: RescueResource[];
  recommendations?: ResponseRecommendation[];
  selectedCellId?: string | null;
  onSelectCell?: (cell: GridCell) => void;
  riskFilter?: PriorityCategory | 'All';
  classFilter?: string;
  heightClass?: string;
  showControls?: boolean;
}

const PRIORITY_COLORS: Record<PriorityCategory, string> = {
  Critical: '#DC2626',
  High: '#D97706',
  Moderate: '#0D9488',
  Low: '#64748B',
};

export function DisasterGridMap({
  cells,
  detections,
  roads,
  hospitals,
  shelters,
  resources,
  recommendations = [],
  selectedCellId,
  onSelectCell,
  riskFilter = 'All',
  classFilter = 'All',
  heightClass = 'h-[480px]',
  showControls = true,
}: DisasterGridMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<maplibregl.Marker[]>([]);
  const [mapReady, setMapReady] = useState(false);

  const [layers, setLayers] = useState({
    grid: true,
    flood: true,
    heatmap: false,
    roads: true,
    routes: true,
    detections: true,
    facilities: true,
  });

  // Self-contained vector/GeoJSON base style (renders reliably offline & in sandboxed iframes)
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: {
        version: 8,
        sources: {
          'basemap-terrain': {
            type: 'geojson',
            data: {
              type: 'FeatureCollection',
              features: [
                {
                  type: 'Feature',
                  properties: { kind: 'valley' },
                  geometry: {
                    type: 'Polygon',
                    coordinates: [
                      [
                        [-81.63, 28.45],
                        [-81.54, 28.45],
                        [-81.54, 28.38],
                        [-81.63, 28.38],
                        [-81.63, 28.45],
                      ],
                    ],
                  },
                },
                {
                  type: 'Feature',
                  properties: { kind: 'river' },
                  geometry: {
                    type: 'Polygon',
                    coordinates: [
                      [
                        [-81.5885, 28.44],
                        [-81.5855, 28.44],
                        [-81.5835, 28.423],
                        [-81.5842, 28.414],
                        [-81.5875, 28.404],
                        [-81.5895, 28.39],
                        [-81.5925, 28.39],
                        [-81.5905, 28.404],
                        [-81.5868, 28.414],
                        [-81.5862, 28.423],
                        [-81.5885, 28.44],
                      ],
                    ],
                  },
                },
              ],
            },
          },
        },
        layers: [
          {
            id: 'bg-canvas',
            type: 'background',
            paint: { 'background-color': '#EEF2F6' },
          },
          {
            id: 'valley-land',
            type: 'fill',
            source: 'basemap-terrain',
            filter: ['==', ['get', 'kind'], 'valley'],
            paint: { 'fill-color': '#F4F6F9' },
          },
          {
            id: 'river-channel',
            type: 'fill',
            source: 'basemap-terrain',
            filter: ['==', ['get', 'kind'], 'river'],
            paint: { 'fill-color': '#93C5FD', 'fill-opacity': 0.7 },
          },
        ],
      },
      center: [-81.584, 28.415],
      zoom: 13.3,
      minZoom: 11,
      maxZoom: 17,
      attributionControl: false,
    });

    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');

    map.on('load', () => {
      // Flood Extent Polygon Source
      map.addSource('flood-extent', {
        type: 'geojson',
        data: {
          type: 'FeatureCollection',
          features: [
            {
              type: 'Feature',
              properties: { label: 'Primary Flood Inundation Zone' },
              geometry: {
                type: 'Polygon',
                coordinates: [
                  [
                    [-81.594, 28.424],
                    [-81.579, 28.424],
                    [-81.576, 28.414],
                    [-81.578, 28.404],
                    [-81.595, 28.405],
                    [-81.597, 28.416],
                    [-81.594, 28.424],
                  ],
                ],
              },
            },
          ],
        },
      });

      map.addLayer({
        id: 'flood-extent-fill',
        type: 'fill',
        source: 'flood-extent',
        paint: {
          'fill-color': '#0284C7',
          'fill-opacity': 0.16,
        },
      });

      map.addLayer({
        id: 'flood-extent-outline',
        type: 'line',
        source: 'flood-extent',
        paint: {
          'line-color': '#0369A1',
          'line-width': 1.5,
          'line-dasharray': [3, 2],
        },
      });

      // Grid Cells Source
      map.addSource('grid-cells', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });

      map.addLayer({
        id: 'grid-cells-fill',
        type: 'fill',
        source: 'grid-cells',
        paint: {
          'fill-color': ['get', 'color'],
          'fill-opacity': ['case', ['boolean', ['get', 'selected'], false], 0.45, 0.24],
        },
      });

      map.addLayer({
        id: 'grid-cells-outline',
        type: 'line',
        source: 'grid-cells',
        paint: {
          'line-color': ['case', ['boolean', ['get', 'selected'], false], '#0B1628', '#334155'],
          'line-width': ['case', ['boolean', ['get', 'selected'], false], 2.5, 1],
        },
      });

      // Heatmap Circles Source
      map.addSource('risk-heatmap', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });

      map.addLayer({
        id: 'risk-heatmap-layer',
        type: 'heatmap',
        source: 'risk-heatmap',
        layout: { visibility: 'none' },
        paint: {
          'heatmap-weight': ['interpolate', ['linear'], ['get', 'risk_score'], 0, 0, 100, 1],
          'heatmap-intensity': 1.2,
          'heatmap-radius': 44,
          'heatmap-opacity': 0.72,
          'heatmap-color': [
            'interpolate',
            ['linear'],
            ['heatmap-density'],
            0,
            'rgba(15, 118, 110, 0)',
            0.3,
            'rgba(13, 148, 136, 0.5)',
            0.6,
            'rgba(217, 119, 6, 0.75)',
            1,
            'rgba(220, 38, 38, 0.9)',
          ],
        },
      });

      // Roads Source
      map.addSource('road-network', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });

      map.addLayer({
        id: 'road-network-passable',
        type: 'line',
        source: 'road-network',
        filter: ['==', ['get', 'status'], 'passable'],
        paint: { 'line-color': '#0F766E', 'line-width': 3 },
      });

      map.addLayer({
        id: 'road-network-partial',
        type: 'line',
        source: 'road-network',
        filter: ['==', ['get', 'status'], 'partially_flooded'],
        paint: { 'line-color': '#D97706', 'line-width': 3, 'line-dasharray': [2, 1.5] },
      });

      map.addLayer({
        id: 'road-network-closed',
        type: 'line',
        source: 'road-network',
        filter: ['==', ['get', 'status'], 'closed'],
        paint: { 'line-color': '#DC2626', 'line-width': 3.5, 'line-dasharray': [1.5, 1.5] },
      });

      // Rescue Routes Source
      map.addSource('rescue-routes', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });

      map.addLayer({
        id: 'rescue-routes-line',
        type: 'line',
        source: 'rescue-routes',
        paint: {
          'line-color': '#0B1628',
          'line-width': 2.5,
          'line-dasharray': [4, 2],
        },
      });

      map.on('click', 'grid-cells-fill', (e: maplibregl.MapLayerMouseEvent) => {
        const feat = e.features?.[0];
        if (!feat?.properties?.id) return;
        const matched = cellsRef.current.find((c) => c.id === feat.properties.id);
        if (matched && onSelectCellRef.current) {
          onSelectCellRef.current(matched);
        }
      });

      map.on('mouseenter', 'grid-cells-fill', () => {
        map.getCanvas().style.cursor = 'pointer';
      });
      map.on('mouseleave', 'grid-cells-fill', () => {
        map.getCanvas().style.cursor = '';
      });

      setMapReady(true);
    });

    mapRef.current = map;

    return () => {
      markersRef.current.forEach((m) => m.remove());
      map.remove();
      mapRef.current = null;
    };
  }, []);

  const cellsRef = useRef(cells);
  cellsRef.current = cells;
  const onSelectCellRef = useRef(onSelectCell);
  onSelectCellRef.current = onSelectCell;

  // Update GeoJSON layers when data, filters, or layer visibility change
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    const filteredCells = cells.filter((c) => riskFilter === 'All' || c.priority_category === riskFilter);

    const gridSource = map.getSource('grid-cells') as maplibregl.GeoJSONSource | undefined;
    if (gridSource) {
      gridSource.setData({
        type: 'FeatureCollection',
        features: filteredCells.map((c) => ({
          type: 'Feature',
          geometry: JSON.parse(c.bounds_geojson),
          properties: {
            id: c.id,
            cell_code: c.cell_code,
            risk_score: c.risk_score,
            priority_category: c.priority_category,
            color: PRIORITY_COLORS[c.priority_category],
            selected: c.id === selectedCellId,
          },
        })),
      });
    }

    const heatSource = map.getSource('risk-heatmap') as maplibregl.GeoJSONSource | undefined;
    if (heatSource) {
      heatSource.setData({
        type: 'FeatureCollection',
        features: filteredCells.map((c) => ({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [c.center_lon, c.center_lat] },
          properties: { risk_score: c.risk_score },
        })),
      });
    }

    const roadSource = map.getSource('road-network') as maplibregl.GeoJSONSource | undefined;
    if (roadSource) {
      roadSource.setData({
        type: 'FeatureCollection',
        features: roads.map((r) => ({
          type: 'Feature',
          geometry: {
            type: 'LineString',
            coordinates: [
              [r.from_lon, r.from_lat],
              [r.to_lon, r.to_lat],
            ],
          },
          properties: { id: r.id, name: r.name, status: r.status },
        })),
      });
    }

    const routeSource = map.getSource('rescue-routes') as maplibregl.GeoJSONSource | undefined;
    if (routeSource) {
      routeSource.setData({
        type: 'FeatureCollection',
        features: recommendations
          .filter((rec) => rec.route_coordinates.length >= 2)
          .slice(0, 4)
          .map((rec) => ({
            type: 'Feature',
            geometry: { type: 'LineString', coordinates: rec.route_coordinates },
            properties: { cell_code: rec.cell_code },
          })),
      });
    }

    // Layer visibility sync
    map.setLayoutProperty('grid-cells-fill', 'visibility', layers.grid ? 'visible' : 'none');
    map.setLayoutProperty('grid-cells-outline', 'visibility', layers.grid ? 'visible' : 'none');
    map.setLayoutProperty('flood-extent-fill', 'visibility', layers.flood ? 'visible' : 'none');
    map.setLayoutProperty('flood-extent-outline', 'visibility', layers.flood ? 'visible' : 'none');
    map.setLayoutProperty('risk-heatmap-layer', 'visibility', layers.heatmap ? 'visible' : 'none');
    map.setLayoutProperty('road-network-passable', 'visibility', layers.roads ? 'visible' : 'none');
    map.setLayoutProperty('road-network-partial', 'visibility', layers.roads ? 'visible' : 'none');
    map.setLayoutProperty('road-network-closed', 'visibility', layers.roads ? 'visible' : 'none');
    map.setLayoutProperty('rescue-routes-line', 'visibility', layers.routes ? 'visible' : 'none');

    // Clear and rebuild DOM markers cleanly (cell labels, detections, facilities)
    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];

    // Grid Cell Code & Score Labels
    if (layers.grid) {
      for (const c of filteredCells) {
        const el = document.createElement('button');
        el.type = 'button';
        el.className =
          'px-1.5 py-0.5 text-[10px] font-mono font-semibold rounded border shadow-xs cursor-pointer transition-transform hover:scale-105';
        el.style.backgroundColor = c.id === selectedCellId ? '#0B1628' : 'rgba(255,255,255,0.92)';
        el.style.color = c.id === selectedCellId ? '#FFFFFF' : '#0F172A';
        el.style.borderColor = PRIORITY_COLORS[c.priority_category];
        el.textContent = `${c.cell_code} · ${Math.round(c.risk_score)}`;
        el.onclick = () => onSelectCellRef.current?.(c);

        const m = new maplibregl.Marker({ element: el, anchor: 'center' })
          .setLngLat([c.center_lon, c.center_lat])
          .addTo(map);
        markersRef.current.push(m);
      }
    }

    // Facilities (Hospitals, Shelters, Rescue Resources)
    if (layers.facilities) {
      for (const h of hospitals) {
        const el = document.createElement('div');
        el.className =
          'w-6 h-6 rounded bg-[#0B1628] text-white border border-white flex items-center justify-center text-[11px] font-bold shadow cursor-pointer';
        el.textContent = 'H';
        el.title = `${h.name} (${h.er_beds_available} ER beds)`;
        const popup = new maplibregl.Popup({ offset: 14 }).setHTML(
          `<div class="p-2.5 text-xs"><div class="font-semibold text-slate-900">${h.name}</div><div class="text-slate-600 mt-0.5">${h.trauma_level} · ${h.er_beds_available} ER beds · ${h.status}</div></div>`
        );
        markersRef.current.push(
          new maplibregl.Marker({ element: el }).setLngLat([h.longitude, h.latitude]).setPopup(popup).addTo(map)
        );
      }

      for (const s of shelters) {
        const el = document.createElement('div');
        el.className =
          'w-6 h-6 rounded bg-[#0F766E] text-white border border-white flex items-center justify-center text-[11px] font-bold shadow cursor-pointer';
        el.textContent = 'S';
        el.title = s.name;
        const avail = Math.max(0, s.capacity - s.current_occupancy);
        const popup = new maplibregl.Popup({ offset: 14 }).setHTML(
          `<div class="p-2.5 text-xs"><div class="font-semibold text-slate-900">${s.name}</div><div class="text-slate-600 mt-0.5">${avail}/${s.capacity} beds open · ${s.status}</div></div>`
        );
        markersRef.current.push(
          new maplibregl.Marker({ element: el }).setLngLat([s.longitude, s.latitude]).setPopup(popup).addTo(map)
        );
      }

      for (const r of resources.slice(0, 6)) {
        const el = document.createElement('div');
        el.className =
          'w-5 h-5 rounded-full bg-[#D97706] text-white border border-white flex items-center justify-center text-[10px] font-mono font-bold shadow cursor-pointer';
        el.textContent = r.resource_type === 'rescue_boat' ? 'B' : r.resource_type === 'ambulance' ? 'A' : 'R';
        const popup = new maplibregl.Popup({ offset: 12 }).setHTML(
          `<div class="p-2.5 text-xs"><div class="font-semibold text-slate-900">${r.name}</div><div class="text-slate-600 mt-0.5">Capacity: ${r.capacity} · ${r.status}</div></div>`
        );
        markersRef.current.push(
          new maplibregl.Marker({ element: el }).setLngLat([r.base_lon, r.base_lat]).setPopup(popup).addTo(map)
        );
      }
    }

    // Georeferenced Detections
    if (layers.detections) {
      const visibleDetections = detections.filter(
        (d) =>
          d.georeferencing_status === 'georeferenced' &&
          d.latitude !== null &&
          d.longitude !== null &&
          (classFilter === 'All' || d.object_class === classFilter)
      );

      for (const d of visibleDetections) {
        const el = document.createElement('div');
        const bg =
          d.object_class === 'person'
            ? '#DC2626'
            : d.object_class === 'vehicle'
            ? '#EA580C'
            : d.object_class === 'debris'
            ? '#9333EA'
            : '#0284C7';
        el.className = 'w-3.5 h-3.5 rounded-full border-2 border-white shadow cursor-pointer';
        el.style.backgroundColor = bg;
        const popup = new maplibregl.Popup({ offset: 10 }).setHTML(
          `<div class="p-2.5 text-xs max-w-[240px]">
            <div class="font-semibold text-slate-900 capitalize">${d.object_class.replace('_', ' ')} · ${Math.round(
            d.confidence * 100
          )}%</div>
            <div class="text-slate-600 mt-1">${d.evidence_note}</div>
            <div class="font-mono text-[10px] text-slate-500 mt-1.5">${d.latitude?.toFixed(5)}, ${d.longitude?.toFixed(
            5
          )} (±${d.positional_uncertainty_m}m)</div>
          </div>`
        );
        markersRef.current.push(
          new maplibregl.Marker({ element: el })
            .setLngLat([d.longitude!, d.latitude!])
            .setPopup(popup)
            .addTo(map)
        );
      }
    }
  }, [mapReady, cells, detections, roads, hospitals, shelters, resources, recommendations, selectedCellId, riskFilter, classFilter, layers]);

  const handleResetView = () => {
    mapRef.current?.flyTo({ center: [-81.584, 28.415], zoom: 13.3, duration: 400 });
  };

  return (
    <div className="relative rounded-lg border border-slate-200 bg-white overflow-hidden">
      <div ref={containerRef} className={`w-full ${heightClass}`} />

      {/* Layer Controls Overlay */}
      {showControls && (
        <div className="absolute top-3 left-3 bg-white/95 backdrop-blur-sm border border-slate-200 rounded-md p-2.5 shadow-sm max-w-[230px]">
          <div className="flex items-center justify-between gap-2 pb-2 mb-2 border-b border-slate-100">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800">
              <Layers className="w-3.5 h-3.5 text-[#0F766E]" />
              Map Layers
            </span>
            <button
              type="button"
              onClick={handleResetView}
              className="inline-flex items-center gap-1 text-[11px] text-slate-600 hover:text-slate-900 cursor-pointer"
              title="Reset map viewport"
            >
              <RotateCcw className="w-3 h-3" />
              Reset
            </button>
          </div>
          <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs text-slate-700">
            {(
              [
                ['grid', 'Decision Grid'],
                ['flood', 'Flood Zone'],
                ['roads', 'Road Graph'],
                ['detections', 'Detections'],
                ['facilities', 'Shelters/Hosp'],
                ['routes', 'Rescue Routes'],
                ['heatmap', 'Risk Heatmap'],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={layers[key]}
                  onChange={() => setLayers((prev) => ({ ...prev, [key]: !prev[key] }))}
                  className="rounded border-slate-300 text-[#0F766E] focus:ring-[#0F766E]"
                />
                <span className="truncate">{label}</span>
              </label>
            ))}
          </div>
        </div>
      )}

      {/* Map Legend */}
      <div className="border-t border-slate-200 bg-slate-50 px-3.5 py-2 flex flex-wrap items-center justify-between gap-x-5 gap-y-1.5 text-[11px] text-slate-600">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-[#DC2626]" /> Critical (&ge;75)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-[#D97706]" /> High (55-74)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-[#0D9488]" /> Moderate (35-54)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-[#64748B]" /> Low (&lt;35)
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-4 h-0.5 bg-[#0F766E]" /> Road Open
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-4 h-0.5 bg-[#DC2626]" /> Road Closed
          </span>
          <span className="inline-flex items-center gap-1.5 font-mono">
            <span className="px-1 bg-[#0B1628] text-white rounded text-[9px]">H</span> Hospital
          </span>
          <span className="inline-flex items-center gap-1.5 font-mono">
            <span className="px-1 bg-[#0F766E] text-white rounded text-[9px]">S</span> Shelter
          </span>
        </div>
      </div>
    </div>
  );
}
