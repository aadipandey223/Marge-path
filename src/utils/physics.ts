import {
  AdjustedRouteMetrics,
  ElevationSample,
  ElevationSummary,
  FuelCostConfig,
  FuelTripEstimate,
  LatLng,
  OsrmProfile,
  RouteManeuver,
  RouteOption,
  SpeedPhysicsConfig,
  VehiclePresetId,
  Waypoint,
} from '../types/map';
import { VEHICLE_PRESETS } from '../data/presets';

const EARTH_RADIUS_M = 6371000;

export function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function toDeg(rad: number): number {
  return (rad * 180) / Math.PI;
}

export function haversineMeters(a: LatLng, b: LatLng): number {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return 2 * EARTH_RADIUS_M * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

export function calculateBearing(a: LatLng, b: LatLng): number {
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const dLng = toRad(b.lng - a.lng);
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

/**
 * Perpendicular distance in meters from point `p` to segment `a-b` using local tangent plane projection.
 */
export function pointToSegmentMeters(p: LatLng, a: LatLng, b: LatLng): number {
  const cosLat = Math.cos(toRad((a.lat + b.lat) / 2));
  const mPerDegLat = 111132;
  const mPerDegLng = 111320 * cosLat;

  const px = (p.lng - a.lng) * mPerDegLng;
  const py = (p.lat - a.lat) * mPerDegLat;
  const bx = (b.lng - a.lng) * mPerDegLng;
  const by = (b.lat - a.lat) * mPerDegLat;

  const lenSq = bx * bx + by * by;
  if (lenSq <= 0.01) return Math.hypot(px, py);
  const t = Math.max(0, Math.min(1, (px * bx + py * by) / lenSq));
  const cx = bx * t;
  const cy = by * t;
  return Math.hypot(px - cx, py - cy);
}

/**
 * Compute shortest distance from a GPS point or hazard to a route polyline, plus distance along route.
 */
export function projectPointOntoPolyline(
  pt: LatLng,
  coords: [number, number][]
): { distanceMeters: number; alongDistanceM: number; nearestIndex: number } {
  if (coords.length === 0) {
    return { distanceMeters: Infinity, alongDistanceM: 0, nearestIndex: 0 };
  }
  if (coords.length === 1) {
    return {
      distanceMeters: haversineMeters(pt, { lat: coords[0][0], lng: coords[0][1] }),
      alongDistanceM: 0,
      nearestIndex: 0,
    };
  }

  let bestDist = Infinity;
  let bestAlong = 0;
  let bestIdx = 0;
  let cumDist = 0;

  for (let i = 1; i < coords.length; i++) {
    const a = { lat: coords[i - 1][0], lng: coords[i - 1][1] };
    const b = { lat: coords[i][0], lng: coords[i][1] };
    const segLen = haversineMeters(a, b);
    const d = pointToSegmentMeters(pt, a, b);
    if (d < bestDist) {
      bestDist = d;
      bestIdx = i;
      const distFromA = haversineMeters(a, pt);
      const alongInSeg = Math.max(0, Math.min(segLen, Math.sqrt(Math.max(0, distFromA * distFromA - d * d))));
      bestAlong = cumDist + alongInSeg;
    }
    cumDist += segLen;
  }

  return { distanceMeters: bestDist, alongDistanceM: bestAlong, nearestIndex: bestIdx };
}

export function canonicalEdgeKey(uId: string, vId: string): string {
  return uId < vId ? `${uId}|${vId}` : `${vId}|${uId}`;
}

export function samplePolyline(
  coords: [number, number][],
  maxSamples = 80
): { lat: number; lng: number; distanceM: number }[] {
  if (coords.length === 0) return [];
  if (coords.length === 1) {
    return [{ lat: coords[0][0], lng: coords[0][1], distanceM: 0 }];
  }

  const cumDist: number[] = [0];
  for (let i = 1; i < coords.length; i++) {
    const seg = haversineMeters(
      { lat: coords[i - 1][0], lng: coords[i - 1][1] },
      { lat: coords[i][0], lng: coords[i][1] }
    );
    cumDist.push(cumDist[i - 1] + seg);
  }

  const totalDist = cumDist[cumDist.length - 1];
  if (totalDist <= 1) {
    return [{ lat: coords[0][0], lng: coords[0][1], distanceM: 0 }];
  }

  const count = Math.min(maxSamples, Math.max(2, coords.length));
  const result: { lat: number; lng: number; distanceM: number }[] = [];

  let segIdx = 0;
  for (let k = 0; k < count; k++) {
    const targetDist = (totalDist * k) / (count - 1);
    while (segIdx < cumDist.length - 2 && cumDist[segIdx + 1] < targetDist) {
      segIdx++;
    }
    const segStart = cumDist[segIdx];
    const segEnd = cumDist[segIdx + 1];
    const ratio = segEnd > segStart ? (targetDist - segStart) / (segEnd - segStart) : 0;
    const lat = coords[segIdx][0] + (coords[segIdx + 1][0] - coords[segIdx][0]) * ratio;
    const lng = coords[segIdx][1] + (coords[segIdx + 1][1] - coords[segIdx][1]) * ratio;
    result.push({ lat, lng, distanceM: targetDist });
  }

  return result;
}

export function interpolateAlongPolyline(
  coords: [number, number][],
  targetDistanceM: number
): { coord: LatLng; bearingDeg: number; clampedDistanceM: number; totalDistanceM: number } {
  if (coords.length === 0) {
    return { coord: { lat: 28.6139, lng: 77.209 }, bearingDeg: 0, clampedDistanceM: 0, totalDistanceM: 0 };
  }
  if (coords.length === 1) {
    return { coord: { lat: coords[0][0], lng: coords[0][1] }, bearingDeg: 0, clampedDistanceM: 0, totalDistanceM: 0 };
  }

  let acc = 0;
  let totalDist = 0;
  for (let i = 1; i < coords.length; i++) {
    totalDist += haversineMeters(
      { lat: coords[i - 1][0], lng: coords[i - 1][1] },
      { lat: coords[i][0], lng: coords[i][1] }
    );
  }

  const clamped = Math.max(0, Math.min(targetDistanceM, totalDist));

  for (let i = 1; i < coords.length; i++) {
    const a = { lat: coords[i - 1][0], lng: coords[i - 1][1] };
    const b = { lat: coords[i][0], lng: coords[i][1] };
    const seg = haversineMeters(a, b);
    if (acc + seg >= clamped || i === coords.length - 1) {
      const ratio = seg > 0 ? Math.max(0, Math.min(1, (clamped - acc) / seg)) : 0;
      return {
        coord: {
          lat: a.lat + (b.lat - a.lat) * ratio,
          lng: a.lng + (b.lng - a.lng) * ratio,
        },
        bearingDeg: calculateBearing(a, b),
        clampedDistanceM: clamped,
        totalDistanceM: totalDist,
      };
    }
    acc += seg;
  }

  const last = coords[coords.length - 1];
  return {
    coord: { lat: last[0], lng: last[1] },
    bearingDeg: 0,
    clampedDistanceM: totalDist,
    totalDistanceM: totalDist,
  };
}

export function buildElevationSummary(
  sampledPoints: { lat: number; lng: number; distanceM: number }[],
  elevations: number[]
): ElevationSummary | null {
  if (sampledPoints.length < 2 || elevations.length !== sampledPoints.length) return null;

  const smoothed = elevations.map((val, i) => {
    if (i === 0 || i === elevations.length - 1) return val;
    return elevations[i - 1] * 0.25 + val * 0.5 + elevations[i + 1] * 0.25;
  });

  const samples: ElevationSample[] = [];
  let totalAscentM = 0;
  let totalDescentM = 0;
  let minElevationM = Infinity;
  let maxElevationM = -Infinity;
  let maxGradePct = 0;
  let steepestDropPct = 0;

  for (let i = 0; i < sampledPoints.length; i++) {
    const elev = Math.round(smoothed[i]);
    if (elev < minElevationM) minElevationM = elev;
    if (elev > maxElevationM) maxElevationM = elev;

    let gradePct = 0;
    if (i > 0) {
      const dDist = sampledPoints[i].distanceM - sampledPoints[i - 1].distanceM;
      const dElev = smoothed[i] - smoothed[i - 1];
      if (dElev > 1.2) totalAscentM += dElev;
      if (dElev < -1.2) totalDescentM += Math.abs(dElev);
      if (dDist > 12) {
        gradePct = Math.max(-25, Math.min(25, (dElev / dDist) * 100));
      }
      if (gradePct > maxGradePct) maxGradePct = gradePct;
      if (gradePct < steepestDropPct) steepestDropPct = gradePct;
    }

    samples.push({
      distanceM: sampledPoints[i].distanceM,
      lat: sampledPoints[i].lat,
      lng: sampledPoints[i].lng,
      elevationM: elev,
      gradePct: Number(gradePct.toFixed(1)),
    });
  }

  return {
    samples,
    totalAscentM: Math.round(totalAscentM),
    totalDescentM: Math.round(totalDescentM),
    minElevationM: Math.round(minElevationM),
    maxElevationM: Math.round(maxElevationM),
    maxGradePct: Number(maxGradePct.toFixed(1)),
    steepestDropPct: Number(steepestDropPct.toFixed(1)),
  };
}

export function computeEffectiveSegmentSpeedKmh(
  baseSpeedKmh: number,
  gradePct: number,
  config: SpeedPhysicsConfig
): number {
  const safeBase = Math.max(2, baseSpeedKmh);
  if (!config.hillGradeEnabled) return safeBase;

  const preset = VEHICLE_PRESETS[config.vehiclePreset];
  if (gradePct > 1.5) {
    const effectiveGrade = gradePct - 1.5;
    const multiplier = 1 / (1 + effectiveGrade * preset.uphillPenaltyFactor);
    return Math.max(safeBase * 0.32, safeBase * multiplier);
  }
  if (gradePct < -4.5) {
    const steepness = Math.abs(gradePct) - 4.5;
    const cautiousCap = Math.max(
      preset.downhillSafeCapKmh * 0.65,
      preset.downhillSafeCapKmh - steepness * 1.4
    );
    return Math.min(safeBase, cautiousCap);
  }
  return safeBase;
}

function isIndianHighwayStep(roadName: string, ref?: string): 'expressway' | 'highway' | 'city' {
  const combined = `${ref || ''} ${roadName || ''}`.toUpperCase();
  if (/\b(NE|EXPRESSWAY|EXPWY|YAMUNA|DELHI-MUMBAI)\b/.test(combined)) {
    return 'expressway';
  }
  if (/\b(NH|SH|AH|HIGHWAY|BYPASS|RING ROAD|OUTER RING)\b/.test(combined)) {
    return 'highway';
  }
  return 'city';
}

/**
 * Pure deterministic ETA engine combining user average speed, India Road-Class Speed Zones (NH/Expressway vs City/Local),
 * and Copernicus DEM Hill-Grade Slowdown Physics.
 */
export function calculateAdjustedRouteMetrics(
  route: RouteOption,
  config: SpeedPhysicsConfig,
  elevationSummary: ElevationSummary | null,
  now: Date = new Date(),
  liveTrafficDelaySec = 0
): AdjustedRouteMetrics {
  const safeSpeedKmh = Math.max(2, config.baseSpeedKmh);
  const speedMs = safeSpeedKmh / 3.6;
  const flatDurationSec = route.distanceMeters / speedMs;

  // 1. Classify Highway vs City/Local distances from real OSM step refs & road names
  let highwayDistanceM = 0;
  let cityDistanceM = 0;
  let roadZoneDurationSec = 0;
  const rawStepZoneSec: number[] = [];

  const isMotorized =
    config.vehiclePreset !== 'walk' && config.vehiclePreset !== 'cycle';

  for (const step of route.steps) {
    const cls = isIndianHighwayStep(step.roadName, step.ref);
    if (cls === 'expressway' || cls === 'highway') {
      highwayDistanceM += step.distanceMeters;
    } else {
      cityDistanceM += step.distanceMeters;
    }

    let zoneFactor = 1;
    if (config.roadZonesEnabled && isMotorized) {
      if (cls === 'expressway') zoneFactor = 1.15;
      else if (cls === 'highway') zoneFactor = 1.04;
      else {
        // Dense Indian urban streets / local bazaar roads run slower than highway cruise speed
        zoneFactor = safeSpeedKmh > 45 ? 0.68 : 0.82;
      }
    }
    const stepSpdMs = Math.max(2, safeSpeedKmh * zoneFactor) / 3.6;
    const stepSec = step.distanceMeters / stepSpdMs;
    rawStepZoneSec.push(stepSec);
    roadZoneDurationSec += stepSec;
  }

  if (roadZoneDurationSec <= 0) {
    roadZoneDurationSec = flatDurationSec;
  }
  const roadZoneDeltaSec = config.roadZonesEnabled && isMotorized
    ? roadZoneDurationSec - flatDurationSec
    : 0;

  // 2. Hill-Grade Slowdown Physics from real DEM elevation profile
  let hillMultiplier = 1;
  let hillPenaltySec = 0;
  if (config.hillGradeEnabled && elevationSummary && elevationSummary.samples.length >= 2) {
    let demFlatSec = 0;
    let demHillSec = 0;
    const samples = elevationSummary.samples;
    for (let i = 1; i < samples.length; i++) {
      const segDistM = Math.max(0, samples[i].distanceM - samples[i - 1].distanceM);
      demFlatSec += segDistM / speedMs;
      const segSpeedKmh = computeEffectiveSegmentSpeedKmh(
        safeSpeedKmh,
        samples[i].gradePct,
        config
      );
      demHillSec += segDistM / (segSpeedKmh / 3.6);
    }
    if (demFlatSec > 0 && demHillSec > 0) {
      hillMultiplier = demHillSec / demFlatSec;
      hillPenaltySec = Math.max(0, roadZoneDurationSec * (hillMultiplier - 1));
    }
  }

  const adjustedDurationSec =
    roadZoneDurationSec * hillMultiplier + Math.max(0, liveTrafficDelaySec);

  const stepScale = roadZoneDurationSec > 0 ? adjustedDurationSec / roadZoneDurationSec : 1;
  const stepDurationsSec = rawStepZoneSec.map((s) => s * stepScale);

  const effectiveAvgSpeedKmh =
    adjustedDurationSec > 0
      ? (route.distanceMeters / 1000) / (adjustedDurationSec / 3600)
      : safeSpeedKmh;

  const arrivalTime = new Date(now.getTime() + adjustedDurationSec * 1000);

  return {
    distanceMeters: route.distanceMeters,
    flatDurationSec,
    adjustedDurationSec,
    hillPenaltySec,
    roadZoneDeltaSec,
    highwayDistanceM,
    cityDistanceM,
    effectiveAvgSpeedKmh,
    arrivalTime,
    stepDurationsSec,
  };
}

export function calculateFuelEstimate(
  distanceMeters: number,
  config: FuelCostConfig,
  elevationSummary: ElevationSummary | null,
  hillGradeEnabled: boolean
): FuelTripEstimate {
  const distKm = Math.max(0, distanceMeters / 1000);
  const safeMileage = Math.max(1, config.mileageKmPerUnit);
  const safeTravelers = Math.max(1, Math.round(config.travelers));
  const safePrice = Math.max(0, config.pricePerUnitInr);

  // Climbing steep Himalayan elevation adds realistic fuel draw (~1.4% per 100m net ascent per 10km)
  let hillFuelExtraPct = 0;
  if (hillGradeEnabled && elevationSummary && distKm > 0.5) {
    const ascentPerKm = elevationSummary.totalAscentM / distKm;
    hillFuelExtraPct = Math.min(35, Math.round(ascentPerKm * 0.45));
  }

  const multiplier = 1 + hillFuelExtraPct / 100;
  const unitsNeeded =
    config.fuelType === 'ev'
      ? (distKm / safeMileage) * multiplier // mileageKmPerUnit = km per kWh
      : (distKm / safeMileage) * multiplier;

  const totalCostInr = unitsNeeded * safePrice;
  const perPersonInr = totalCostInr / safeTravelers;

  return {
    unitsNeeded: Number(unitsNeeded.toFixed(2)),
    unitLabel: config.fuelType === 'ev' ? 'kWh' : 'L',
    totalCostInr: Math.round(totalCostInr),
    perPersonInr: Math.round(perPersonInr),
    hillFuelExtraPct,
  };
}

/**
 * Fast client-side Nearest-Neighbor + 2-Opt TSP fallback keeping Origin (index 0) and Destination (last index) fixed.
 */
export function optimizeWaypointsClient2Opt(
  waypoints: (Waypoint & { lat: number; lng: number })[]
): number[] {
  const n = waypoints.length;
  if (n <= 3) return waypoints.map((_, i) => i);

  const origin = waypoints[0];
  const dest = waypoints[n - 1];
  const remaining = new Set<number>();
  for (let i = 1; i < n - 1; i++) remaining.add(i);

  const order: number[] = [0];
  let cur = origin;
  while (remaining.size > 0) {
    let bestIdx = -1;
    let bestD = Infinity;
    for (const idx of remaining) {
      const d = haversineMeters(cur, waypoints[idx]);
      if (d < bestD) {
        bestD = d;
        bestIdx = idx;
      }
    }
    order.push(bestIdx);
    remaining.delete(bestIdx);
    cur = waypoints[bestIdx];
  }
  order.push(n - 1);

  const pathDist = (ord: number[]) => {
    let total = 0;
    for (let i = 0; i < ord.length - 1; i++) {
      total += haversineMeters(waypoints[ord[i]], waypoints[ord[i + 1]]);
    }
    return total;
  };

  // 2-opt refinement on intermediate indices 1..n-2
  let improved = true;
  let guard = 0;
  while (improved && guard < 40) {
    improved = false;
    guard++;
    for (let i = 1; i < n - 2; i++) {
      for (let j = i + 1; j < n - 1; j++) {
        const candidate = [
          ...order.slice(0, i),
          ...order.slice(i, j + 1).reverse(),
          ...order.slice(j + 1),
        ];
        if (pathDist(candidate) + 5 < pathDist(order)) {
          for (let k = 0; k < order.length; k++) order[k] = candidate[k];
          improved = true;
        }
      }
    }
  }
  void dest;
  return order;
}

// ============================================================================
// SHAREABLE URL HASH CODEC (#trip=...) & XML-ESCAPED GPX EXPORTER
// ============================================================================
interface SharedTripPayload {
  v: 2;
  w: [string, number, number][]; // [label, lat, lng]
  p: VehiclePresetId;
  s: number; // baseSpeedKmh
  h: 0 | 1; // hillGradeEnabled
  z: 0 | 1; // roadZonesEnabled
  r?: OsrmProfile;
}

export function encodeTripShareHash(
  waypoints: Waypoint[],
  speedConfig: SpeedPhysicsConfig,
  routingProfile: OsrmProfile
): string {
  const valid = waypoints
    .filter((w): w is Waypoint & { lat: number; lng: number } => w.lat !== null && w.lng !== null)
    .slice(0, 12);
  if (valid.length < 2) return '';

  const payload: SharedTripPayload = {
    v: 2,
    w: valid.map((w) => [
      (w.label || 'Stop').slice(0, 60),
      Number(w.lat.toFixed(5)),
      Number(w.lng.toFixed(5)),
    ]),
    p: speedConfig.vehiclePreset,
    s: Math.round(speedConfig.baseSpeedKmh),
    h: speedConfig.hillGradeEnabled ? 1 : 0,
    z: speedConfig.roadZonesEnabled ? 1 : 0,
    r: routingProfile,
  };

  const json = JSON.stringify(payload);
  return `#trip=${encodeURIComponent(json)}`;
}

export function decodeTripShareHash(hash: string): {
  waypoints: Waypoint[];
  speedConfig: SpeedPhysicsConfig;
  routingProfile?: OsrmProfile;
} | null {
  if (!hash || !hash.startsWith('#trip=')) return null;
  try {
    const raw = decodeURIComponent(hash.slice(6));
    if (raw.length > 4000) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.w) || parsed.w.length < 2 || parsed.w.length > 12) {
      return null;
    }

    const waypoints: Waypoint[] = [];
    for (let i = 0; i < parsed.w.length; i++) {
      const entry = parsed.w[i];
      if (!Array.isArray(entry) || entry.length < 3) return null;
      const lat = Number(entry[1]);
      const lng = Number(entry[2]);
      if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lng) || lng < -180 || lng > 180) {
        return null;
      }
      const label = String(entry[0] || `Stop ${i + 1}`).replace(/[<>]/g, '').slice(0, 80);
      waypoints.push({
        id: i === 0 ? 'wp_origin' : i === parsed.w.length - 1 ? 'wp_dest' : `wp_shared_${i}`,
        label,
        address: label,
        lat,
        lng,
      });
    }

    const validPresetIds = new Set(Object.keys(VEHICLE_PRESETS));
    const preset: VehiclePresetId = validPresetIds.has(parsed.p) ? parsed.p : 'car';
    const presetCfg = VEHICLE_PRESETS[preset];
    const speedRaw = Number(parsed.s);
    const baseSpeedKmh = Number.isFinite(speedRaw)
      ? Math.max(presetCfg.minSpeedKmh, Math.min(presetCfg.maxSpeedKmh, Math.round(speedRaw)))
      : presetCfg.defaultSpeedKmh;

    const validProfiles = new Set<OsrmProfile>(['driving', 'cycling', 'foot']);
    const routingProfile = validProfiles.has(parsed.r) ? (parsed.r as OsrmProfile) : undefined;

    return {
      waypoints,
      speedConfig: {
        vehiclePreset: preset,
        baseSpeedKmh,
        hillGradeEnabled: parsed.h !== 0,
        roadZonesEnabled: parsed.z !== 0,
      },
      routingProfile,
    };
  } catch {
    return null;
  }
}

function escapeXml(str: string): string {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function generateGpxXml(route: RouteOption, waypoints: Waypoint[]): string {
  const validWps = waypoints.filter(
    (w): w is Waypoint & { lat: number; lng: number } => w.lat !== null && w.lng !== null
  );
  const name = escapeXml(
    validWps.length >= 2
      ? `${validWps[0].label || 'Origin'} to ${validWps[validWps.length - 1].label || 'Destination'}`
      : route.summary || 'MargPath Route'
  );
  const wptXml = validWps
    .map(
      (w, idx) =>
        `  <wpt lat="${w.lat.toFixed(6)}" lon="${w.lng.toFixed(6)}"><name>${escapeXml(
          w.label || `Stop ${idx + 1}`
        )}</name></wpt>`
    )
    .join('\n');

  const trkpts = route.coordinates
    .map(([lat, lng]) => `      <trkpt lat="${lat.toFixed(6)}" lon="${lng.toFixed(6)}" />`)
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="MargPath Open Navigation" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata>
    <name>${name}</name>
    <time>${new Date().toISOString()}</time>
  </metadata>
${wptXml}
  <trk>
    <name>${name}</name>
    <trkseg>
${trkpts}
    </trkseg>
  </trk>
</gpx>
`;
}

export function getElevationAtDistance(
  summary: ElevationSummary | null,
  distanceM: number
): { elevationM: number; gradePct: number } | null {
  if (!summary || summary.samples.length === 0) return null;
  const samples = summary.samples;
  if (distanceM <= samples[0].distanceM) {
    return { elevationM: samples[0].elevationM, gradePct: samples[0].gradePct };
  }
  for (let i = 1; i < samples.length; i++) {
    if (samples[i].distanceM >= distanceM) {
      const prev = samples[i - 1];
      const curr = samples[i];
      const span = curr.distanceM - prev.distanceM;
      const t = span > 0 ? (distanceM - prev.distanceM) / span : 0;
      return {
        elevationM: Math.round(prev.elevationM + (curr.elevationM - prev.elevationM) * t),
        gradePct: curr.gradePct,
      };
    }
  }
  const last = samples[samples.length - 1];
  return { elevationM: last.elevationM, gradePct: last.gradePct };
}

export function formatDistance(meters: number): string {
  if (!Number.isFinite(meters) || meters < 0) return '0 m';
  if (meters < 1000) return `${Math.round(meters)} m`;
  if (meters < 10000) return `${(meters / 1000).toFixed(1)} km`;
  return `${Math.round(meters / 1000).toLocaleString('en-IN')} km`;
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0 min';
  const totalMin = Math.max(1, Math.round(seconds / 60));
  const hrs = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  if (hrs === 0) return `${mins} min`;
  if (mins === 0) return `${hrs} hr`;
  return `${hrs} hr ${mins} min`;
}

export function formatClockTime(date: Date): string {
  return date.toLocaleTimeString('en-IN', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}

export function formatManeuverInstruction(
  maneuver: RouteManeuver,
  roadName: string,
  ref?: string,
  mode?: string
): string {
  const target = roadName
    ? ref && !roadName.includes(ref)
      ? `${roadName} (${ref})`
      : roadName
    : ref || (mode === 'walking' || mode === 'foot' ? 'the bazaar lane' : 'the road ahead');

  const mod = maneuver.modifier ? maneuver.modifier.replace(/_/g, ' ') : '';
  const suffix = mode === 'pushing bike' ? ' (narrow steps / push)' : '';

  switch (maneuver.type) {
    case 'depart':
      return `${roadName ? `Head ${mod || 'out'} on ${target}` : `Depart ${mod || 'forward'}`}${suffix}`;
    case 'arrive':
      return 'Arrive at destination';
    case 'turn':
      return `Turn ${mod || 'ahead'} onto ${target}${suffix}`;
    case 'new name':
      return `Continue onto ${target}${suffix}`;
    case 'continue':
      return `Continue ${mod || 'straight'} on ${target}${suffix}`;
    case 'merge':
      return `Merge ${mod || ''} onto ${target}${suffix}`.replace(/\s+/g, ' ');
    case 'on ramp':
      return `Take ramp ${mod || ''} onto ${target}`.replace(/\s+/g, ' ');
    case 'off ramp':
      return `Take exit ${mod || ''} toward ${target}`.replace(/\s+/g, ' ');
    case 'fork':
      return `Keep ${mod || 'straight'} at fork onto ${target}${suffix}`;
    case 'end of road':
      return `At end of lane, turn ${mod || ''} onto ${target}${suffix}`.replace(/\s+/g, ' ');
    case 'roundabout':
    case 'rotary':
      return `At roundabout, take exit ${maneuver.exit || 1} onto ${target}`;
    default:
      return `${roadName ? `Continue on ${target}` : 'Proceed ahead'}${suffix}`;
  }
}

export function isSafeHttpUrl(url?: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}
