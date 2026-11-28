import {
  EvStationAvailability,
  GeocodeResult,
  LatLng,
  LiveHazardReport,
  LiveHazardType,
  LiveRoadContext,
  LiveTrafficStatus,
  OsrmProfile,
  PoiCategory,
  PoiSearchScope,
  PointOfInterest,
  ReachableRangeResult,
  RoadGraph,
  RouteOption,
  RoutePreferences,
  RouteTrafficSummary,
  RouteWeatherPoint,
  TrafficIncident,
} from '../types/map';
import { formatManeuverInstruction } from '../utils/physics';

export async function searchPlaces(
  query: string,
  bias?: LatLng,
  signal?: AbortSignal
): Promise<GeocodeResult[]> {
  const params = new URLSearchParams({ q: query });
  if (bias) {
    params.set('lat', String(bias.lat));
    params.set('lon', String(bias.lng));
  }
  const res = await fetch(`/api/geocode?${params.toString()}`, { signal });
  if (!res.ok) throw new Error('Search failed');
  const data = await res.json();
  return Array.isArray(data.results) ? data.results : [];
}

export async function reverseGeocode(
  lat: number,
  lng: number
): Promise<{
  name: string;
  address: string;
  lat: number;
  lng: number;
  speedLimitKmh?: number;
}> {
  const res = await fetch(`/api/reverse?lat=${lat.toFixed(6)}&lng=${lng.toFixed(6)}`);
  if (!res.ok) {
    return {
      name: 'Pinned Location',
      address: `${lat.toFixed(5)}° N, ${lng.toFixed(5)}° E`,
      lat,
      lng,
    };
  }
  return res.json();
}

export async function fetchRoutes(
  waypoints: LatLng[],
  profile: OsrmProfile,
  signal?: AbortSignal,
  diversePaths = false,
  preferences?: RoutePreferences
): Promise<RouteOption[]> {
  const res = await fetch('/api/route', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      waypoints,
      profile,
      diversePaths,
      routeType: preferences?.routeType || 'fastest',
      avoidTolls: Boolean(preferences?.avoidTolls),
      avoidMotorways: Boolean(preferences?.avoidMotorways),
      avoidUnpaved: Boolean(preferences?.avoidUnpaved),
      departAt: preferences?.departAt || undefined,
    }),
    signal,
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Could not compute route');
  }
  const rawRoutes: any[] = Array.isArray(data.routes) ? data.routes : [];
  return rawRoutes.map((r) => ({
    ...r,
    steps: (r.steps || []).map((st: any) => ({
      ...st,
      instruction:
        st.instruction && String(st.instruction).trim().length > 0
          ? String(st.instruction)
          : formatManeuverInstruction(st.maneuver, st.roadName, st.ref, st.mode),
    })),
  }));
}

export async function optimizeTripOrder(
  waypoints: LatLng[],
  profile: OsrmProfile
): Promise<{ order: number[]; distanceMeters: number } | null> {
  try {
    const res = await fetch('/api/optimize-trip', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ waypoints, profile }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (Array.isArray(data.order) && data.order.length === waypoints.length) {
      return { order: data.order, distanceMeters: Number(data.distanceMeters) || 0 };
    }
    return null;
  } catch {
    return null;
  }
}

export async function fetchElevations(
  points: { lat: number; lng: number }[],
  signal?: AbortSignal
): Promise<number[]> {
  const res = await fetch('/api/elevation', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ points }),
    signal,
  });
  if (!res.ok) throw new Error('Elevation lookup failed');
  const data = await res.json();
  return Array.isArray(data.elevations) ? data.elevations : [];
}

export async function fetchRouteWeather(
  points: {
    role: 'origin' | 'pass' | 'destination';
    label: string;
    lat: number;
    lng: number;
    elevationM?: number;
  }[],
  signal?: AbortSignal
): Promise<RouteWeatherPoint[]> {
  const res = await fetch('/api/weather', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ points }),
    signal,
  });
  if (!res.ok) throw new Error('Weather lookup failed');
  const data = await res.json();
  return Array.isArray(data.points) ? data.points : [];
}

export async function fetchTrafficStatus(): Promise<LiveTrafficStatus> {
  try {
    const res = await fetch('/api/traffic/status');
    if (!res.ok) return { configured: false, provider: 'unconfigured' };
    return res.json();
  } catch {
    return { configured: false, provider: 'unconfigured' };
  }
}

export async function fetchRouteTraffic(
  points: { lat: number; lng: number }[],
  signal?: AbortSignal
): Promise<RouteTrafficSummary | null> {
  try {
    const res = await fetch('/api/traffic/route', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ points }),
      signal,
    });
    if (!res.ok) return null;
    return res.json();
  } catch {
    return null;
  }
}

export async function fetchViewportIncidents(
  bounds: { south: number; west: number; north: number; east: number },
  signal?: AbortSignal
): Promise<TrafficIncident[]> {
  try {
    const res = await fetch('/api/traffic/incidents', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bounds }),
      signal,
    });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data.incidents) ? data.incidents : [];
  } catch {
    return [];
  }
}

export async function fetchReachableRange(params: {
  lat: number;
  lng: number;
  label: string;
  timeBudgetMinutes: 15 | 30 | 60;
  travelMode: 'car' | 'bicycle' | 'pedestrian';
}): Promise<ReachableRangeResult> {
  const res = await fetch('/api/tomtom/reachable-range', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      lat: params.lat,
      lng: params.lng,
      timeBudgetMinutes: params.timeBudgetMinutes,
      travelMode: params.travelMode,
    }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Reachable range unavailable');
  }
  return {
    center: { lat: params.lat, lng: params.lng },
    label: params.label,
    timeBudgetMinutes: params.timeBudgetMinutes,
    travelMode: params.travelMode,
    polygon: Array.isArray(data.polygon) ? data.polygon : [],
  };
}

export async function fetchEvChargingAvailability(
  chargingAvailabilityId: string
): Promise<EvStationAvailability | null> {
  try {
    const res = await fetch(
      `/api/tomtom/ev-availability?id=${encodeURIComponent(chargingAvailabilityId)}`
    );
    if (!res.ok) return null;
    return res.json();
  } catch {
    return null;
  }
}

export async function fetchLiveRoadContext(
  lat: number,
  lng: number
): Promise<LiveRoadContext | null> {
  try {
    const res = await fetch('/api/tomtom/road-context', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lat, lng }),
    });
    if (!res.ok) return null;
    return res.json();
  } catch {
    return null;
  }
}

export async function fetchLiveHazards(): Promise<LiveHazardReport[]> {
  try {
    const res = await fetch('/api/live/hazards');
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data.hazards) ? data.hazards : [];
  } catch {
    return [];
  }
}

export async function reportLiveHazard(payload: {
  type: LiveHazardType;
  lat: number;
  lng: number;
  note: string;
}): Promise<LiveHazardReport> {
  const res = await fetch('/api/live/hazards', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Could not submit report');
  return data.hazard as LiveHazardReport;
}

export async function voteLiveHazard(
  id: string,
  action: 'confirm' | 'clear'
): Promise<void> {
  await fetch(`/api/live/hazards/${encodeURIComponent(id)}/vote`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action }),
  });
}

export async function fetchNearbyPois(params: {
  category: PoiCategory;
  scope: PoiSearchScope;
  bounds?: { south: number; west: number; north: number; east: number };
  routeSamples?: { lat: number; lng: number }[];
  center: LatLng;
  customQuery?: string;
  signal?: AbortSignal;
}): Promise<PointOfInterest[]> {
  const res = await fetch('/api/pois', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      category: params.category,
      scope: params.scope,
      bounds: params.bounds,
      routeSamples: params.routeSamples,
      center: params.center,
      customQuery: params.customQuery,
    }),
    signal: params.signal,
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Could not fetch nearby places');
  }
  return Array.isArray(data.pois) ? data.pois : [];
}

export async function fetchLiveRoadGraph(
  centerLat: number,
  centerLng: number,
  includeFootways = false
): Promise<RoadGraph> {
  const res = await fetch('/api/road-graph', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ centerLat, centerLng, includeFootways }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Could not extract live road graph');
  }
  return data.graph as RoadGraph;
}
