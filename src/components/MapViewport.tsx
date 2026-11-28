import React, { useEffect, useImperativeHandle, useRef } from 'react';
import L from 'leaflet';
import {
  AlgoPaintMode,
  AlgorithmRunResult,
  ContextMenuState,
  DriveSimState,
  ElevationSample,
  ElevationSummary,
  LatLng,
  LiveHazardReport,
  MapLayerId,
  PointOfInterest,
  ReachableRangeResult,
  RoadGraph,
  RouteColorMode,
  RouteOption,
  RouteTrafficSummary,
  SheetView,
  TrafficIncident,
  Waypoint,
} from '../types/map';
import { HAZARD_META, MAP_TILE_LAYERS, POI_CATEGORIES } from '../data/presets';
import {
  calculateBearing,
  canonicalEdgeKey,
  formatDistance,
  formatDuration,
  haversineMeters,
} from '../utils/physics';

export interface MapViewportHandle {
  flyTo: (lat: number, lng: number, zoom?: number) => void;
  fitCoordinates: (coords: [number, number][], paddingBottom?: number) => void;
  zoomIn: () => void;
  zoomOut: () => void;
  getBounds: () => { south: number; west: number; north: number; east: number } | null;
  getCenter: () => LatLng;
  getZoom: () => number;
}

interface MapViewportProps {
  mapLayer: MapLayerId;
  isDark: boolean;
  sheetView: SheetView;
  trafficOverlayEnabled: boolean;
  trafficConfigured: boolean;
  incidentsEnabled: boolean;
  viewportIncidents: TrafficIncident[];
  reachableRange: ReachableRangeResult | null;
  routeColorMode: RouteColorMode;
  routeTraffic: RouteTrafficSummary | null;
  activeElevation: ElevationSummary | null;
  waypoints: Waypoint[];
  routes: RouteOption[];
  selectedRouteIndex: number;
  routeDurationsSec: number[];
  focusedStepCoord: LatLng | null;
  pois: PointOfInterest[];
  selectedPoi: PointOfInterest | null;
  explorePin: { lat: number; lng: number; name: string } | null;
  hoveredElevation: ElevationSample | null;
  liveHazards: LiveHazardReport[];
  measureMode: boolean;
  measurePoints: LatLng[];
  reportHazardMode: boolean;
  activeGraph: RoadGraph | null;
  algoStartNodeId: string | null;
  algoEndNodeId: string | null;
  algoResult: AlgorithmRunResult | null;
  algoVisibleEdges: number;
  algoPaintMode: AlgoPaintMode;
  algoBlockedEdges: Set<string>;
  algoSlowEdges: Set<string>;
  driveSim: DriveSimState;
  onSelectRoute: (index: number) => void;
  onWaypointDragEnd: (waypointId: string, lat: number, lng: number) => void;
  onReshapeRoute: (lat: number, lng: number) => void;
  onSelectPoi: (poi: PointOfInterest) => void;
  onSelectHazard: (hazard: LiveHazardReport) => void;
  onSelectIncident: (incident: TrafficIncident) => void;
  onContextMenu: (menu: ContextMenuState) => void;
  onMapClick: (lat: number, lng: number) => void;
  onMapMoveEnd: (center: LatLng, zoom: number) => void;
}

function createWaypointIcon(label: string, color: string): L.DivIcon {
  return L.divIcon({
    className: '',
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    html: `<div style="width:28px;height:28px;border-radius:9999px;background:${color};color:#ffffff;border:2.5px solid #ffffff;box-shadow:0 3px 10px rgba(28,25,23,0.35);display:flex;align-items:center;justify-content:center;font-family:'Plus Jakarta Sans',sans-serif;font-weight:700;font-size:12px;cursor:grab;">${label}</div>`,
  });
}

function createReshapeHandleIcon(): L.DivIcon {
  return L.divIcon({
    className: '',
    iconSize: [16, 16],
    iconAnchor: [8, 8],
    html: `<div style="width:16px;height:16px;border-radius:9999px;background:#ffffff;border:3px solid #3730a3;box-shadow:0 2px 6px rgba(28,25,23,0.35);cursor:grab;"></div>`,
  });
}

function createPoiIcon(color: string, isSelected: boolean): L.DivIcon {
  const size = isSelected ? 24 : 16;
  const ring = isSelected
    ? '0 0 0 4px rgba(55,48,163,0.28), 0 3px 10px rgba(28,25,23,0.35)'
    : '0 1px 4px rgba(28,25,23,0.3)';
  return L.divIcon({
    className: '',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    html: `<div style="width:${size}px;height:${size}px;border-radius:9999px;background:${color};border:2px solid #ffffff;box-shadow:${ring};transition:transform 0.12s ease;"></div>`,
  });
}

function createHazardIcon(color: string, textChar: string): L.DivIcon {
  return L.divIcon({
    className: '',
    iconSize: [26, 26],
    iconAnchor: [13, 13],
    html: `<div style="width:26px;height:26px;border-radius:8px;background:${color};color:#ffffff;border:2px solid #ffffff;box-shadow:0 2px 8px rgba(28,25,23,0.4);display:flex;align-items:center;justify-content:center;font-family:'Plus Jakarta Sans',sans-serif;font-weight:800;font-size:11px;cursor:pointer;">${textChar}</div>`,
  });
}

function createClusterIcon(count: number, isDark: boolean): L.DivIcon {
  const size = count >= 25 ? 36 : 30;
  const bg = isDark ? '#6366F1' : '#3730A3';
  return L.divIcon({
    className: '',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    html: `<div style="width:${size}px;height:${size}px;border-radius:9999px;background:${bg};color:#ffffff;border:2.5px solid #ffffff;box-shadow:0 3px 10px rgba(55,48,163,0.38);display:flex;align-items:center;justify-content:center;font-family:'JetBrains Mono',monospace;font-weight:700;font-size:11px;cursor:pointer;">${count}</div>`,
  });
}

function createRouteCalloutIcon(
  primaryText: string,
  secondaryText: string,
  active: boolean,
  isDark: boolean
): L.DivIcon {
  const wrap = document.createElement('div');
  wrap.style.cssText = active
    ? `display:inline-flex;flex-direction:column;padding:4px 9px;border-radius:10px;background:#3730a3;color:#ffffff;border:1.5px solid #ffffff;box-shadow:0 4px 14px rgba(55,48,163,0.38);white-space:nowrap;cursor:pointer;font-family:'JetBrains Mono',monospace;`
    : `display:inline-flex;flex-direction:column;padding:4px 9px;border-radius:10px;background:${
        isDark ? '#161926' : '#ffffff'
      };color:${isDark ? '#f5f3ee' : '#1c1917'};border:1.5px solid ${
        isDark ? '#3f4562' : '#d6d3d1'
      };box-shadow:0 3px 10px rgba(28,25,23,0.18);white-space:nowrap;cursor:pointer;font-family:'JetBrains Mono',monospace;`;
  const line1 = document.createElement('span');
  line1.style.cssText = 'font-size:11px;font-weight:700;line-height:1.15;';
  line1.textContent = primaryText;
  wrap.appendChild(line1);
  if (secondaryText) {
    const line2 = document.createElement('span');
    line2.style.cssText = active
      ? 'font-size:9.5px;opacity:0.9;font-family:"DM Sans",sans-serif;line-height:1.15;'
      : `font-size:9.5px;color:${isDark ? '#9ca3af' : '#57534e'};font-family:"DM Sans",sans-serif;line-height:1.15;`;
    line2.textContent = secondaryText;
    wrap.appendChild(line2);
  }
  return L.divIcon({
    className: '',
    html: wrap,
    iconSize: [0, 0],
    iconAnchor: [40, 16],
  });
}

function createExplorePinIcon(): L.DivIcon {
  return L.divIcon({
    className: '',
    iconSize: [30, 38],
    iconAnchor: [15, 36],
    html: `<svg width="30" height="38" viewBox="0 0 30 38" fill="none" xmlns="http://www.w3.org/2000/svg" style="filter:drop-shadow(0 3px 6px rgba(28,25,23,0.35));"><path d="M15 0C6.71573 0 0 6.71573 0 15C0 25.5 15 38 15 38C15 38 30 25.5 30 15C30 6.71573 23.2843 0 15 0Z" fill="#3730A3"/><circle cx="15" cy="14.5" r="5.5" fill="#FFFFFF"/></svg>`,
  });
}

function safeTooltipNode(text: string): HTMLElement {
  const span = document.createElement('span');
  span.textContent = text;
  return span;
}

function createVehicleIcon(bearingDeg: number, isLiveGps: boolean): L.DivIcon {
  const fill = isLiveGps ? '#15803D' : '#3730A3';
  return L.divIcon({
    className: '',
    iconSize: [36, 36],
    iconAnchor: [18, 18],
    html: `<div style="width:36px;height:36px;display:flex;align-items:center;justify-content:center;transform:rotate(${Math.round(
      bearingDeg
    )}deg);"><svg width="32" height="32" viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg" style="filter:drop-shadow(0 3px 6px rgba(28,25,23,0.45));"><circle cx="16" cy="16" r="14" fill="${fill}" stroke="#FFFFFF" stroke-width="2.5"/><path d="M16 7L22.5 22L16 18.8L9.5 22L16 7Z" fill="#FFFFFF"/></svg></div>`,
  });
}

function slopeGradeToColor(gradePct: number): string {
  if (gradePct >= 6.5) return '#dc2626';
  if (gradePct >= 3) return '#d97706';
  if (gradePct <= -6) return '#4338ca';
  return '#15803d';
}

function trafficLevelToColor(level: 'free' | 'moderate' | 'heavy' | 'severe'): string {
  switch (level) {
    case 'severe':
      return '#dc2626';
    case 'heavy':
      return '#ea580c';
    case 'moderate':
      return '#d97706';
    default:
      return '#15803d';
  }
}

export const MapViewport = React.forwardRef<MapViewportHandle, MapViewportProps>(
  function MapViewport(
    {
      mapLayer,
      isDark,
      sheetView,
      trafficOverlayEnabled,
      trafficConfigured,
      incidentsEnabled,
      viewportIncidents,
      reachableRange,
      routeColorMode,
      routeTraffic,
      activeElevation,
      waypoints,
      routes,
      selectedRouteIndex,
      routeDurationsSec,
      focusedStepCoord,
      pois,
      selectedPoi,
      explorePin,
      hoveredElevation,
      liveHazards,
      measureMode,
      measurePoints,
      reportHazardMode,
      activeGraph,
      algoStartNodeId,
      algoEndNodeId,
      algoResult,
      algoVisibleEdges,
      algoPaintMode,
      algoBlockedEdges,
      algoSlowEdges,
      driveSim,
      onSelectRoute,
      onWaypointDragEnd,
      onReshapeRoute,
      onSelectPoi,
      onSelectHazard,
      onSelectIncident,
      onContextMenu,
      onMapClick,
      onMapMoveEnd,
    },
    ref
  ) {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const mapRef = useRef<L.Map | null>(null);
    const tileLayerRef = useRef<L.TileLayer | null>(null);
    const trafficLayerRef = useRef<L.TileLayer | null>(null);
    const canvasRendererRef = useRef<L.Canvas | null>(null);
    const [renderZoom, setRenderZoom] = React.useState(5);

    const isochroneGroupRef = useRef<L.LayerGroup | null>(null);
    const routeGroupRef = useRef<L.LayerGroup | null>(null);
    const waypointGroupRef = useRef<L.LayerGroup | null>(null);
    const poiGroupRef = useRef<L.LayerGroup | null>(null);
    const hazardGroupRef = useRef<L.LayerGroup | null>(null);
    const exploreGroupRef = useRef<L.LayerGroup | null>(null);
    const elevGroupRef = useRef<L.LayerGroup | null>(null);
    const measureGroupRef = useRef<L.LayerGroup | null>(null);
    const algoBaseGroupRef = useRef<L.LayerGroup | null>(null);
    const algoAnimGroupRef = useRef<L.LayerGroup | null>(null);
    const driveMarkerRef = useRef<L.Marker | null>(null);

    const callbacksRef = useRef({
      onSelectRoute,
      onWaypointDragEnd,
      onReshapeRoute,
      onSelectPoi,
      onSelectHazard,
      onSelectIncident,
      onContextMenu,
      onMapClick,
      onMapMoveEnd,
    });
    callbacksRef.current = {
      onSelectRoute,
      onWaypointDragEnd,
      onReshapeRoute,
      onSelectPoi,
      onSelectHazard,
      onSelectIncident,
      onContextMenu,
      onMapClick,
      onMapMoveEnd,
    };

    useEffect(() => {
      if (!containerRef.current || mapRef.current) return;

      const map = L.map(containerRef.current, {
        center: [23.8, 79.0],
        zoom: 5,
        zoomControl: false,
        preferCanvas: true,
        minZoom: 4,
        maxZoom: 19,
      });

      canvasRendererRef.current = L.canvas({ padding: 0.6, tolerance: 8 });

      isochroneGroupRef.current = L.layerGroup().addTo(map);
      routeGroupRef.current = L.layerGroup().addTo(map);
      algoBaseGroupRef.current = L.layerGroup().addTo(map);
      algoAnimGroupRef.current = L.layerGroup().addTo(map);
      poiGroupRef.current = L.layerGroup().addTo(map);
      hazardGroupRef.current = L.layerGroup().addTo(map);
      waypointGroupRef.current = L.layerGroup().addTo(map);
      exploreGroupRef.current = L.layerGroup().addTo(map);
      elevGroupRef.current = L.layerGroup().addTo(map);
      measureGroupRef.current = L.layerGroup().addTo(map);

      map.on('contextmenu', (e: L.LeafletMouseEvent) => {
        e.originalEvent.preventDefault();
        callbacksRef.current.onContextMenu({
          x: e.originalEvent.clientX,
          y: e.originalEvent.clientY,
          lat: e.latlng.lat,
          lng: e.latlng.lng,
        });
      });

      map.on('click', (e: L.LeafletMouseEvent) => {
        callbacksRef.current.onMapClick(e.latlng.lat, e.latlng.lng);
      });

      map.on('moveend', () => {
        const c = map.getCenter();
        const z = map.getZoom();
        setRenderZoom(z);
        callbacksRef.current.onMapMoveEnd({ lat: c.lat, lng: c.lng }, z);
      });

      mapRef.current = map;

      const initTimer = setTimeout(() => map.invalidateSize(), 150);
      const resizeObserver = new ResizeObserver(() => map.invalidateSize());
      resizeObserver.observe(containerRef.current);

      return () => {
        clearTimeout(initTimer);
        resizeObserver.disconnect();
        map.remove();
        mapRef.current = null;
      };
    }, []);

    useImperativeHandle(ref, () => ({
      flyTo(lat: number, lng: number, zoom = 13) {
        mapRef.current?.flyTo([lat, lng], zoom, { duration: 0.75 });
      },
      fitCoordinates(coords: [number, number][], paddingBottom?: number) {
        const map = mapRef.current;
        if (!map || coords.length === 0) return;
        const bounds = L.latLngBounds(coords);
        if (bounds.isValid()) {
          const w = window.innerWidth;
          const padLeft = w >= 1200 ? 430 : w >= 768 ? 380 : 28;
          const padTop = w >= 1200 ? 78 : 124;
          const padBot = paddingBottom ?? (w < 768 ? 220 : 60);
          map.fitBounds(bounds, {
            paddingTopLeft: [padLeft, padTop],
            paddingBottomRight: [48, padBot],
            maxZoom: 17,
            animate: true,
          });
        }
      },
      zoomIn() {
        mapRef.current?.zoomIn();
      },
      zoomOut() {
        mapRef.current?.zoomOut();
      },
      getBounds() {
        const map = mapRef.current;
        if (!map) return null;
        const b = map.getBounds();
        return {
          south: b.getSouth(),
          west: b.getWest(),
          north: b.getNorth(),
          east: b.getEast(),
        };
      },
      getCenter() {
        const map = mapRef.current;
        if (!map) return { lat: 28.6139, lng: 77.209 };
        const c = map.getCenter();
        return { lat: c.lat, lng: c.lng };
      },
      getZoom() {
        return mapRef.current?.getZoom() ?? 5;
      },
    }));

    // Update Base Tile Layer (Zero-flash cross-fade + keepBuffer:4 + updateWhenZooming:false)
    useEffect(() => {
      const map = mapRef.current;
      if (!map) return;
      const cfg = MAP_TILE_LAYERS[mapLayer];
      const prevLayer = tileLayerRef.current;

      let tileErrors = 0;
      let fellBack = false;
      const layer = L.tileLayer(cfg.url, {
        attribution: cfg.attribution,
        maxZoom: cfg.maxZoom,
        keepBuffer: 4,
        updateWhenZooming: false,
        updateInterval: 120,
        crossOrigin: true,
      }).addTo(map);

      let removedPrev = false;
      const cleanupPrev = () => {
        if (removedPrev || !prevLayer) return;
        removedPrev = true;
        if (map.hasLayer(prevLayer)) map.removeLayer(prevLayer);
      };

      layer.once('load', cleanupPrev);
      const fadeTimer = window.setTimeout(cleanupPrev, 550);

      layer.on('tileerror', () => {
        tileErrors++;
        if (tileErrors >= 6 && !fellBack) {
          fellBack = true;
          map.removeLayer(layer);
          cleanupPrev();
          tileLayerRef.current = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
            attribution: '&copy; OpenStreetMap contributors',
            maxZoom: 19,
            keepBuffer: 4,
            updateWhenZooming: false,
            crossOrigin: true,
          }).addTo(map);
        }
      });

      tileLayerRef.current = layer;
      return () => {
        window.clearTimeout(fadeTimer);
      };
    }, [mapLayer]);

    // Real-Time TomTom Traffic Flow Tile Overlay (Buffered & Zoom-Throttled)
    useEffect(() => {
      const map = mapRef.current;
      if (!map) return;
      if (trafficLayerRef.current) {
        map.removeLayer(trafficLayerRef.current);
        trafficLayerRef.current = null;
      }
      if (trafficOverlayEnabled && trafficConfigured) {
        trafficLayerRef.current = L.tileLayer('/api/tiles/traffic/{z}/{x}/{y}.png', {
          maxZoom: 19,
          opacity: 0.86,
          zIndex: 25,
          keepBuffer: 3,
          updateWhenZooming: false,
          updateInterval: 150,
        }).addTo(map);
      }
    }, [trafficOverlayEnabled, trafficConfigured]);

    // Render TomTom Reachable Range (15 / 30 / 60 min Isochrone Polygon)
    useEffect(() => {
      const group = isochroneGroupRef.current;
      if (!group) return;
      group.clearLayers();
      if (!reachableRange || reachableRange.polygon.length < 3) return;

      L.polygon(reachableRange.polygon, {
        color: isDark ? '#818CF8' : '#3730A3',
        weight: 2.5,
        dashArray: '6 4',
        fillColor: isDark ? '#6366F1' : '#4338CA',
        fillOpacity: isDark ? 0.2 : 0.14,
      })
        .bindTooltip(
          safeTooltipNode(
            `${reachableRange.timeBudgetMinutes} min live traffic reach from ${reachableRange.label}`
          ),
          { sticky: true, className: 'margpath-tooltip', direction: 'top' }
        )
        .addTo(group);

      L.circleMarker([reachableRange.center.lat, reachableRange.center.lng], {
        radius: 6,
        color: '#ffffff',
        weight: 2.5,
        fillColor: '#3730A3',
        fillOpacity: 1,
      }).addTo(group);
    }, [reachableRange, isDark]);

    // Crosshair cursor when measuring, reporting a hazard, or painting Algorithm Lab
    useEffect(() => {
      const el = containerRef.current;
      if (!el) return;
      if (
        measureMode ||
        reportHazardMode ||
        (sheetView === 'algo_lab' && algoPaintMode !== 'none')
      ) {
        el.style.cursor = 'crosshair';
      } else {
        el.style.cursor = '';
      }
    }, [measureMode, reportHazardMode, sheetView, algoPaintMode]);

    // Render Primary + Alternative Routes + Clickable Callouts + Traffic/Slope Coloring
    useEffect(() => {
      const group = routeGroupRef.current;
      if (!group) return;
      group.clearLayers();
      if (routes.length === 0) return;

      const primaryDur =
        routeDurationsSec[selectedRouteIndex] ?? routes[selectedRouteIndex]?.defaultDurationSec ?? 0;

      const renderer = canvasRendererRef.current || undefined;

      routes.forEach((route, idx) => {
        if (idx === selectedRouteIndex || route.coordinates.length < 2) return;
        const altCasing = L.polyline(route.coordinates, {
          renderer,
          smoothFactor: 1.6,
          color: isDark ? '#0f111a' : '#ffffff',
          weight: 8,
          opacity: 0.78,
          lineCap: 'round',
          lineJoin: 'round',
        }).addTo(group);

        const altLine = L.polyline(route.coordinates, {
          renderer,
          smoothFactor: 1.6,
          color: isDark ? '#64748b' : '#a8a29e',
          weight: 5,
          opacity: 0.9,
          dashArray: '8 6',
          lineCap: 'round',
          lineJoin: 'round',
        }).addTo(group);

        const dur = routeDurationsSec[idx] ?? route.defaultDurationSec;
        const deltaMin = Math.round((dur - primaryDur) / 60);
        const deltaStr =
          deltaMin === 0 ? 'Same ETA' : deltaMin > 0 ? `+${deltaMin} min` : `${deltaMin} min`;

        const handlePick = () => callbacksRef.current.onSelectRoute(idx);
        altLine.on('click', handlePick);
        altCasing.on('click', handlePick);

        const midIdx = Math.floor(route.coordinates.length * (idx % 2 === 0 ? 0.42 : 0.58));
        const midCoord = route.coordinates[midIdx] || route.coordinates[0];
        if (midCoord && !driveSim.active) {
          const tagMarker = L.marker(midCoord, {
            icon: createRouteCalloutIcon(
              `${formatDuration(dur)} · ${formatDistance(route.distanceMeters)}`,
              `${deltaStr}${route.hasTollRoad ? ' · Tolls' : ''}`,
              false,
              isDark
            ),
            zIndexOffset: 460 + idx,
          }).addTo(group);
          tagMarker.on('click', handlePick);
        }
      });

      const active = routes[selectedRouteIndex];
      if (active && active.coordinates.length >= 2) {
        L.polyline(active.coordinates, {
          renderer,
          smoothFactor: 1.5,
          color: isDark ? '#0f111a' : '#ffffff',
          weight: 10.5,
          opacity: 0.94,
          lineCap: 'round',
          lineJoin: 'round',
        }).addTo(group);

        const canDrawSlope =
          routeColorMode === 'slope' &&
          activeElevation &&
          activeElevation.samples.length >= 2;

        const hasDirectTomTomSegments =
          routeColorMode === 'traffic' &&
          Array.isArray(active.liveTrafficSegments) &&
          active.liveTrafficSegments.length > 0;

        const hasSampledTrafficSegments =
          routeColorMode === 'traffic' &&
          !hasDirectTomTomSegments &&
          routeTraffic?.configured &&
          routeTraffic.segments.length > 0;

        if (canDrawSlope && activeElevation) {
          const samples = activeElevation.samples;
          for (let i = 1; i < samples.length; i++) {
            const segColor = slopeGradeToColor(samples[i].gradePct);
            L.polyline(
              [
                [samples[i - 1].lat, samples[i - 1].lng],
                [samples[i].lat, samples[i].lng],
              ],
              {
                renderer,
                color: segColor,
                weight: 6,
                opacity: 1,
                lineCap: 'round',
              }
            ).addTo(group);
          }
        } else if (hasDirectTomTomSegments && active.liveTrafficSegments) {
          for (const seg of active.liveTrafficSegments) {
            const slice = active.coordinates.slice(
              seg.startIdx,
              Math.min(active.coordinates.length, Math.max(seg.startIdx + 2, seg.endIdx + 1))
            );
            if (slice.length >= 2) {
              L.polyline(slice, {
                renderer,
                smoothFactor: 1.5,
                color: trafficLevelToColor(seg.congestionLevel),
                weight: 6,
                opacity: 1,
                lineCap: 'round',
              }).addTo(group);
            }
          }
        } else if (hasSampledTrafficSegments && routeTraffic) {
          const totalPts = active.coordinates.length;
          const denom = Math.max(
            1,
            routeTraffic.segments[routeTraffic.segments.length - 1].endIdx
          );
          for (const seg of routeTraffic.segments) {
            const sIdx = Math.max(0, Math.floor((seg.startIdx / denom) * (totalPts - 1)));
            const eIdx = Math.min(totalPts - 1, Math.ceil((seg.endIdx / denom) * (totalPts - 1)));
            const slice = active.coordinates.slice(sIdx, Math.max(sIdx + 2, eIdx + 1));
            if (slice.length >= 2) {
              L.polyline(slice, {
                renderer,
                smoothFactor: 1.5,
                color: trafficLevelToColor(seg.congestionLevel),
                weight: 6,
                opacity: 1,
                lineCap: 'round',
              }).addTo(group);
            }
          }
        } else {
          const activeLine = L.polyline(active.coordinates, {
            renderer,
            smoothFactor: 1.5,
            color: isDark ? '#6366F1' : '#3730A3',
            weight: 6,
            opacity: 1,
            lineCap: 'round',
            lineJoin: 'round',
          }).addTo(group);
          activeLine.bindTooltip(
            safeTooltipNode(
              `${formatDuration(primaryDur)} · ${formatDistance(active.distanceMeters)}`
            ),
            { sticky: true, className: 'margpath-tooltip', direction: 'top' }
          );
        }

        if (!driveSim.active && active.coordinates.length >= 4) {
          const calloutCoord = active.coordinates[Math.floor(active.coordinates.length * 0.35)];
          const delayMin = active.trafficDelaySec ? Math.round(active.trafficDelaySec / 60) : 0;
          const subText =
            delayMin > 0
              ? `+${delayMin}m traffic${active.hasTollRoad ? ' · Tolls' : ''}`
              : active.pathTag || active.summary.slice(0, 26);
          L.marker(calloutCoord, {
            icon: createRouteCalloutIcon(
              `${formatDuration(primaryDur)} · ${formatDistance(active.distanceMeters)}`,
              subText,
              true,
              isDark
            ),
            interactive: false,
            zIndexOffset: 520,
          }).addTo(group);

          const midCoord = active.coordinates[Math.floor(active.coordinates.length * 0.52)];
          const reshapeHandle = L.marker(midCoord, {
            draggable: true,
            icon: createReshapeHandleIcon(),
            zIndexOffset: 690,
          }).addTo(group);
          reshapeHandle.bindTooltip(safeTooltipNode('Drag to reshape route'), {
            direction: 'top',
            offset: [0, -10],
            className: 'margpath-tooltip',
          });
          reshapeHandle.on('dragend', () => {
            const p = reshapeHandle.getLatLng();
            callbacksRef.current.onReshapeRoute(p.lat, p.lng);
          });
        }

        if (focusedStepCoord) {
          L.circleMarker([focusedStepCoord.lat, focusedStepCoord.lng], {
            radius: 12,
            color: '#3730A3',
            weight: 3,
            fillColor: '#6366F1',
            fillOpacity: 0.28,
          }).addTo(group);
        }
      }
    }, [
      routes,
      selectedRouteIndex,
      routeDurationsSec,
      routeColorMode,
      activeElevation,
      routeTraffic,
      focusedStepCoord,
      driveSim.active,
      isDark,
    ]);

    // Render Draggable Waypoints
    useEffect(() => {
      const group = waypointGroupRef.current;
      if (!group) return;
      group.clearLayers();

      const validWaypoints = waypoints.filter(
        (w): w is Waypoint & { lat: number; lng: number } => w.lat !== null && w.lng !== null
      );

      validWaypoints.forEach((wp, idx) => {
        const isOrigin = idx === 0;
        const isDest = idx === validWaypoints.length - 1 && validWaypoints.length > 1;
        const label = isOrigin ? 'A' : isDest ? 'B' : String(idx);
        const color = isOrigin ? '#15803D' : isDest ? '#DC2626' : '#D97706';

        const marker = L.marker([wp.lat, wp.lng], {
          draggable: !driveSim.active,
          icon: createWaypointIcon(label, color),
          zIndexOffset: 700 + idx,
        }).addTo(group);

        if (wp.label) {
          marker.bindTooltip(safeTooltipNode(wp.label), {
            direction: 'top',
            offset: [0, -14],
            className: 'margpath-tooltip',
          });
        }

        marker.on('dragend', () => {
          const pos = marker.getLatLng();
          callbacksRef.current.onWaypointDragEnd(wp.id, pos.lat, pos.lng);
        });
      });
    }, [waypoints, driveSim.active]);

    // Render Nearby POIs, EV Chargers & Street Shops (Canvas-Accelerated + Screen-Space Grid Clustering)
    useEffect(() => {
      const group = poiGroupRef.current;
      const map = mapRef.current;
      if (!group || !map) return;
      group.clearLayers();

      // Distraction-free driving: strip non-essential POI pins while actively navigating
      if (driveSim.active || pois.length === 0) return;

      const renderer = canvasRendererRef.current || undefined;
      const catColorMap = new Map(
        POI_CATEGORIES.map((c) => [c.id, isDark ? c.darkColor : c.color])
      );
      catColorMap.set('police', isDark ? '#F87171' : '#DC2626');

      const shouldCluster = pois.length >= 18 && renderZoom < 16;

      if (!shouldCluster) {
        pois.forEach((poi) => {
          const isSel = selectedPoi?.id === poi.id;
          const color = catColorMap.get(poi.category) || '#3730A3';
          const tip = poi.subCategory ? `${poi.name} · ${poi.subCategory}` : poi.name;

          if (isSel) {
            const marker = L.marker([poi.lat, poi.lng], {
              icon: createPoiIcon(color, true),
              zIndexOffset: 650,
            }).addTo(group);
            marker.bindTooltip(safeTooltipNode(tip), {
              direction: 'top',
              offset: [0, -12],
              className: 'margpath-tooltip',
            });
            marker.on('click', () => callbacksRef.current.onSelectPoi(poi));
          } else {
            const dot = L.circleMarker([poi.lat, poi.lng], {
              renderer,
              radius: 7,
              color: '#ffffff',
              weight: 2,
              fillColor: color,
              fillOpacity: 0.95,
            }).addTo(group);
            dot.bindTooltip(safeTooltipNode(tip), {
              direction: 'top',
              offset: [0, -8],
              className: 'margpath-tooltip',
            });
            dot.on('click', () => callbacksRef.current.onSelectPoi(poi));
          }
        });
        return;
      }

      // Fast O(N) screen-space grid clustering (54px buckets) for 60fps mobile panning
      const cellPx = 54;
      const buckets = new Map<string, PointOfInterest[]>();
      pois.forEach((poi) => {
        if (selectedPoi?.id === poi.id) {
          const color = catColorMap.get(poi.category) || '#3730A3';
          const marker = L.marker([poi.lat, poi.lng], {
            icon: createPoiIcon(color, true),
            zIndexOffset: 650,
          }).addTo(group);
          marker.bindTooltip(safeTooltipNode(poi.name), {
            direction: 'top',
            offset: [0, -12],
            className: 'margpath-tooltip',
          });
          marker.on('click', () => callbacksRef.current.onSelectPoi(poi));
          return;
        }
        const pt = map.latLngToContainerPoint([poi.lat, poi.lng]);
        const key = `${Math.floor(pt.x / cellPx)}_${Math.floor(pt.y / cellPx)}`;
        const arr = buckets.get(key);
        if (arr) arr.push(poi);
        else buckets.set(key, [poi]);
      });

      buckets.forEach((items) => {
        if (items.length === 1) {
          const poi = items[0];
          const color = catColorMap.get(poi.category) || '#3730A3';
          const tip = poi.subCategory ? `${poi.name} · ${poi.subCategory}` : poi.name;
          const dot = L.circleMarker([poi.lat, poi.lng], {
            renderer,
            radius: 7,
            color: '#ffffff',
            weight: 2,
            fillColor: color,
            fillOpacity: 0.95,
          }).addTo(group);
          dot.bindTooltip(safeTooltipNode(tip), {
            direction: 'top',
            offset: [0, -8],
            className: 'margpath-tooltip',
          });
          dot.on('click', () => callbacksRef.current.onSelectPoi(poi));
        } else {
          let sumLat = 0;
          let sumLng = 0;
          items.forEach((p) => {
            sumLat += p.lat;
            sumLng += p.lng;
          });
          const cLat = sumLat / items.length;
          const cLng = sumLng / items.length;
          const clusterMarker = L.marker([cLat, cLng], {
            icon: createClusterIcon(items.length, isDark),
            zIndexOffset: 380,
          }).addTo(group);
          clusterMarker.bindTooltip(
            safeTooltipNode(`${items.length} places here — click to zoom in`),
            {
              direction: 'top',
              offset: [0, -14],
              className: 'margpath-tooltip',
            }
          );
          clusterMarker.on('click', () => {
            map.flyTo([cLat, cLng], Math.min(17, map.getZoom() + 2), { duration: 0.45 });
          });
        }
      });
    }, [pois, selectedPoi, isDark, renderZoom, driveSim.active]);

    // Render Live Crowd Hazards + TomTom v5 Viewport & Route Traffic Incidents
    useEffect(() => {
      const group = hazardGroupRef.current;
      if (!group) return;
      group.clearLayers();

      liveHazards.forEach((hz) => {
        const meta = HAZARD_META[hz.type];
        const marker = L.marker([hz.lat, hz.lng], {
          icon: createHazardIcon(meta.color, '!'),
          zIndexOffset: 620,
        }).addTo(group);

        const tipText = hz.note
          ? `${meta.label}: ${hz.note} (${hz.confirmations}x confirmed)`
          : `${meta.label} (${hz.confirmations}x confirmed)`;
        marker.bindTooltip(safeTooltipNode(tipText), {
          direction: 'top',
          offset: [0, -14],
          className: 'margpath-tooltip',
        });
        marker.on('click', () => callbacksRef.current.onSelectHazard(hz));
      });

      const mergedIncidents = new Map<string, TrafficIncident>();
      if (incidentsEnabled) {
        viewportIncidents.forEach((inc) => mergedIncidents.set(inc.id, inc));
      }
      if (routeTraffic?.configured && routeTraffic.incidents.length > 0) {
        routeTraffic.incidents.forEach((inc) => mergedIncidents.set(inc.id, inc));
      }

      mergedIncidents.forEach((inc) => {
        const color =
          inc.severity === 'severe'
            ? '#DC2626'
            : inc.severity === 'moderate'
            ? '#EA580C'
            : '#D97706';
        const marker = L.marker([inc.lat, inc.lng], {
          icon: createHazardIcon(color, 'T'),
          zIndexOffset: 615,
        }).addTo(group);
        const delayMin = inc.delaySeconds > 0 ? ` (+${Math.round(inc.delaySeconds / 60)}m)` : '';
        marker.bindTooltip(
          safeTooltipNode(`${inc.description} · ${inc.roadName}${delayMin}`),
          {
            direction: 'top',
            offset: [0, -14],
            className: 'margpath-tooltip',
          }
        );
        marker.on('click', () => callbacksRef.current.onSelectIncident(inc));
      });
    }, [liveHazards, incidentsEnabled, viewportIncidents, routeTraffic]);

    // Render Explore / Selected Place Pin
    useEffect(() => {
      const group = exploreGroupRef.current;
      if (!group) return;
      group.clearLayers();
      if (!explorePin) return;

      const marker = L.marker([explorePin.lat, explorePin.lng], {
        icon: createExplorePinIcon(),
        zIndexOffset: 600,
      }).addTo(group);
      marker.bindTooltip(safeTooltipNode(explorePin.name), {
        direction: 'top',
        offset: [0, -34],
        className: 'margpath-tooltip',
      });
    }, [explorePin]);

    // Render Elevation Hover Pin
    useEffect(() => {
      const group = elevGroupRef.current;
      if (!group) return;
      group.clearLayers();
      if (!hoveredElevation) return;

      const circle = L.circleMarker([hoveredElevation.lat, hoveredElevation.lng], {
        radius: 7,
        color: '#ffffff',
        weight: 2.5,
        fillColor: '#3730A3',
        fillOpacity: 1,
      }).addTo(group);

      circle
        .bindTooltip(
          safeTooltipNode(
            `${hoveredElevation.elevationM} m · ${hoveredElevation.gradePct > 0 ? '+' : ''}${
              hoveredElevation.gradePct
            }% · ${formatDistance(hoveredElevation.distanceM)}`
          ),
          {
            permanent: true,
            direction: 'top',
            offset: [0, -10],
            className: 'margpath-tooltip',
          }
        )
        .openTooltip();
    }, [hoveredElevation]);

    // Render Geodesic Distance Measurement Ruler
    useEffect(() => {
      const group = measureGroupRef.current;
      if (!group) return;
      group.clearLayers();
      if (measurePoints.length === 0) return;

      if (measurePoints.length >= 2) {
        const coords: [number, number][] = measurePoints.map((p) => [p.lat, p.lng]);
        L.polyline(coords, {
          color: '#1C1917',
          weight: 5,
          opacity: 0.35,
          dashArray: '8 8',
        }).addTo(group);
        L.polyline(coords, {
          color: '#3730A3',
          weight: 3,
          opacity: 0.95,
          dashArray: '8 8',
        }).addTo(group);
      }

      let cumDist = 0;
      measurePoints.forEach((pt, idx) => {
        if (idx > 0) {
          cumDist += haversineMeters(measurePoints[idx - 1], pt);
        }
        const dot = L.circleMarker([pt.lat, pt.lng], {
          radius: idx === measurePoints.length - 1 ? 6 : 4.5,
          color: '#ffffff',
          weight: 2,
          fillColor: '#3730A3',
          fillOpacity: 1,
        }).addTo(group);

        if (idx === 0) {
          dot.bindTooltip(safeTooltipNode('Start (0 m)'), {
            direction: 'top',
            offset: [0, -8],
            className: 'margpath-tooltip',
          });
        } else {
          const bearing = Math.round(calculateBearing(measurePoints[idx - 1], pt));
          dot
            .bindTooltip(safeTooltipNode(`${formatDistance(cumDist)} · ${bearing}°`), {
              permanent: idx === measurePoints.length - 1,
              direction: 'top',
              offset: [0, -8],
              className: 'margpath-tooltip',
            })
            .openTooltip();
        }
      });
    }, [measurePoints]);

    // Render Algorithm Lab Base Graph + Obstacles
    useEffect(() => {
      const baseGroup = algoBaseGroupRef.current;
      const renderer = canvasRendererRef.current;
      if (!baseGroup || !renderer) return;
      baseGroup.clearLayers();

      if (sheetView !== 'algo_lab' || !activeGraph) return;

      const drawn = new Set<string>();
      const normalSegments: [number, number][][] = [];
      const blockedSegments: [number, number][][] = [];
      const slowSegments: [number, number][][] = [];

      for (const [uId, edges] of Object.entries(activeGraph.adjacency)) {
        const u = activeGraph.nodes[uId];
        if (!u) continue;
        for (const e of edges) {
          const key = canonicalEdgeKey(uId, e.to);
          if (drawn.has(key)) continue;
          drawn.add(key);
          const v = activeGraph.nodes[e.to];
          if (!v) continue;
          const seg: [number, number][] = [
            [u.lat, u.lng],
            [v.lat, v.lng],
          ];
          if (algoBlockedEdges.has(key)) blockedSegments.push(seg);
          else if (algoSlowEdges.has(key)) slowSegments.push(seg);
          else normalSegments.push(seg);
        }
      }

      if (normalSegments.length > 0) {
        L.polyline(normalSegments, {
          renderer,
          color: isDark ? '#64748b' : '#78716c',
          weight: 2,
          opacity: isDark ? 0.55 : 0.45,
          interactive: false,
        }).addTo(baseGroup);
      }
      if (slowSegments.length > 0) {
        L.polyline(slowSegments, {
          renderer,
          color: '#d97706',
          weight: 5,
          opacity: 0.92,
          dashArray: '6 5',
          interactive: false,
        }).addTo(baseGroup);
      }
      if (blockedSegments.length > 0) {
        L.polyline(blockedSegments, {
          renderer,
          color: '#dc2626',
          weight: 6,
          opacity: 0.95,
          dashArray: '4 6',
          interactive: false,
        }).addTo(baseGroup);
      }

      if (algoStartNodeId && activeGraph.nodes[algoStartNodeId]) {
        const s = activeGraph.nodes[algoStartNodeId];
        L.marker([s.lat, s.lng], {
          icon: createWaypointIcon('S', '#15803D'),
          zIndexOffset: 800,
        })
          .bindTooltip(safeTooltipNode(s.label ? `Start: ${s.label}` : 'Algorithm Start Node'), {
            direction: 'top',
            offset: [0, -14],
            className: 'margpath-tooltip',
          })
          .addTo(baseGroup);
      }

      if (algoEndNodeId && activeGraph.nodes[algoEndNodeId]) {
        const e = activeGraph.nodes[algoEndNodeId];
        L.marker([e.lat, e.lng], {
          icon: createWaypointIcon('T', '#DC2626'),
          zIndexOffset: 800,
        })
          .bindTooltip(safeTooltipNode(e.label ? `Target: ${e.label}` : 'Algorithm Target Node'), {
            direction: 'top',
            offset: [0, -14],
            className: 'margpath-tooltip',
          })
          .addTo(baseGroup);
      }
    }, [
      sheetView,
      activeGraph,
      algoStartNodeId,
      algoEndNodeId,
      algoBlockedEdges,
      algoSlowEdges,
      isDark,
    ]);

    // Render Algorithm Lab Animated Exploration + Optimal Path
    useEffect(() => {
      const animGroup = algoAnimGroupRef.current;
      const renderer = canvasRendererRef.current;
      if (!animGroup || !renderer) return;
      animGroup.clearLayers();

      if (sheetView !== 'algo_lab' || !algoResult) return;

      const count = Math.min(algoVisibleEdges, algoResult.visitedEdges.length);
      if (count > 0) {
        const forwardSegs: [number, number][][] = [];
        const backwardSegs: [number, number][][] = [];

        for (let i = 0; i < count; i++) {
          const step = algoResult.visitedEdges[i];
          const seg: [number, number][] = [
            [step.fromLat, step.fromLng],
            [step.toLat, step.toLng],
          ];
          if (step.direction === 'backward') backwardSegs.push(seg);
          else forwardSegs.push(seg);
        }

        if (forwardSegs.length > 0) {
          L.polyline(forwardSegs, {
            renderer,
            color: isDark ? '#818CF8' : '#4338CA',
            weight: 3,
            opacity: 0.72,
            interactive: false,
          }).addTo(animGroup);
        }

        if (backwardSegs.length > 0) {
          L.polyline(backwardSegs, {
            renderer,
            color: isDark ? '#2DD4BF' : '#0D9488',
            weight: 3,
            opacity: 0.72,
            interactive: false,
          }).addTo(animGroup);
        }
      }

      if (
        algoResult.found &&
        algoResult.pathCoords.length >= 2 &&
        count >= algoResult.visitedEdges.length
      ) {
        L.polyline(algoResult.pathCoords, {
          renderer,
          color: isDark ? '#0f111a' : '#ffffff',
          weight: 9,
          opacity: 0.9,
          interactive: false,
        }).addTo(animGroup);

        L.polyline(algoResult.pathCoords, {
          renderer,
          color: '#D97706',
          weight: 5,
          opacity: 1,
          interactive: false,
        }).addTo(animGroup);
      }
    }, [sheetView, algoResult, algoVisibleEdges, isDark]);

    // Render Live GPS / Preview Vehicle Marker
    useEffect(() => {
      const map = mapRef.current;
      if (!map) return;

      if (!driveSim.active || !driveSim.currentCoord) {
        if (driveMarkerRef.current) {
          map.removeLayer(driveMarkerRef.current);
          driveMarkerRef.current = null;
        }
        return;
      }

      const pos: [number, number] = [driveSim.currentCoord.lat, driveSim.currentCoord.lng];
      const isLiveGps = driveSim.mode === 'live_gps';
      if (!driveMarkerRef.current) {
        driveMarkerRef.current = L.marker(pos, {
          icon: createVehicleIcon(driveSim.bearingDeg, isLiveGps),
          zIndexOffset: 1000,
        }).addTo(map);
      } else {
        driveMarkerRef.current.setLatLng(pos);
        driveMarkerRef.current.setIcon(createVehicleIcon(driveSim.bearingDeg, isLiveGps));
      }

      if (driveSim.autoFollow) {
        map.panTo(pos, { animate: false });
      }
    }, [
      driveSim.active,
      driveSim.mode,
      driveSim.currentCoord,
      driveSim.bearingDeg,
      driveSim.autoFollow,
    ]);

    return (
      <div
        ref={containerRef}
        className="w-full h-full relative z-0 select-none bg-[#EDE9E1] dark:bg-[#131622]"
        aria-label="Interactive live navigation map of India"
      />
    );
  }
);
