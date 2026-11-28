export type LatLng = {
  lat: number;
  lng: number;
};

export type MapLayerId = 'daylight' | 'terrain' | 'satellite' | 'night';

export type RouteColorMode = 'classic' | 'traffic' | 'slope';

export type SheetView =
  | 'closed'
  | 'search_results'
  | 'place'
  | 'directions'
  | 'menu'
  | 'sos'
  | 'algo_lab';

export type MobileSheetSnap = 'peek' | 'half' | 'full';

export type VehiclePresetId =
  | 'bike'
  | 'car'
  | 'suv'
  | 'truck'
  | 'cycle'
  | 'walk';

export type OsrmProfile = 'driving' | 'cycling' | 'foot';

export type TomTomRouteType = 'fastest' | 'eco' | 'shortest';

export interface RoutePreferences {
  routeType: TomTomRouteType;
  avoidTolls: boolean;
  avoidMotorways: boolean;
  avoidUnpaved: boolean;
  departAt?: string; // ISO string or undefined for "Leave now"
}

export interface VehiclePreset {
  id: VehiclePresetId;
  label: string;
  osrmProfile: OsrmProfile;
  defaultSpeedKmh: number;
  minSpeedKmh: number;
  maxSpeedKmh: number;
  uphillPenaltyFactor: number;
  downhillSafeCapKmh: number;
  defaultMileageKmPerUnit: number;
  defaultFuelType: 'petrol' | 'diesel' | 'ev';
  summary: string;
}

export interface SpeedPhysicsConfig {
  vehiclePreset: VehiclePresetId;
  baseSpeedKmh: number;
  hillGradeEnabled: boolean;
  roadZonesEnabled: boolean;
}

export interface FuelCostConfig {
  enabled: boolean;
  fuelType: 'petrol' | 'diesel' | 'ev';
  mileageKmPerUnit: number;
  pricePerUnitInr: number;
  travelers: number;
}

export interface FuelTripEstimate {
  unitsNeeded: number;
  unitLabel: 'L' | 'kWh';
  totalCostInr: number;
  perPersonInr: number;
  hillFuelExtraPct: number;
}

export interface Waypoint {
  id: string;
  label: string;
  address?: string;
  lat: number | null;
  lng: number | null;
}

export interface EvConnectorAvailability {
  type: string;
  powerKw?: number;
  available: number;
  occupied: number;
  outOfService: number;
  total: number;
}

export interface EvStationAvailability {
  chargingAvailabilityId: string;
  connectors: EvConnectorAvailability[];
  totalAvailable: number;
  totalPlugs: number;
  fetchedAt: number;
}

export interface GeocodeResult {
  id: string;
  name: string;
  address: string;
  category?: string;
  state?: string;
  lat: number;
  lng: number;
  phone?: string;
  website?: string;
  openingHours?: string;
  openNow?: boolean;
  brand?: string;
  distanceMeters?: number;
  chargingAvailabilityId?: string;
  source?: 'tomtom' | 'photon' | 'nominatim';
}

export interface SelectedPlace {
  id: string;
  name: string;
  address: string;
  category?: string;
  subCategory?: string;
  lat: number;
  lng: number;
  distanceMeters?: number;
  detourTimeSec?: number;
  phone?: string;
  website?: string;
  openingHours?: string;
  openNow?: boolean;
  brand?: string;
  fuelTypes?: string;
  cuisine?: string;
  elevation?: string;
  chargingAvailabilityId?: string;
  speedLimitKmh?: number;
}

export interface RouteManeuver {
  type: string;
  modifier?: string;
  location: [number, number]; // [lng, lat]
  exit?: number;
}

export interface RouteStep {
  id: string;
  instruction: string;
  roadName: string;
  ref?: string;
  mode?: string;
  distanceMeters: number;
  defaultDurationSec: number;
  maneuver: RouteManeuver;
  geometry: [number, number][]; // [lat, lng][]
  cumulativeDistanceM: number;
}

export interface ElevationSample {
  distanceM: number;
  lat: number;
  lng: number;
  elevationM: number;
  gradePct: number;
}

export interface ElevationSummary {
  samples: ElevationSample[];
  totalAscentM: number;
  totalDescentM: number;
  minElevationM: number;
  maxElevationM: number;
  maxGradePct: number;
  steepestDropPct: number;
}

export interface RouteTrafficSegment {
  startIdx: number;
  endIdx: number;
  currentSpeedKmh: number;
  freeFlowSpeedKmh: number;
  congestionLevel: 'free' | 'moderate' | 'heavy' | 'severe';
}

export interface RouteOption {
  id: string;
  index: number;
  summary: string;
  pathTag?: string;
  hasSteps?: boolean;
  hasTollRoad?: boolean;
  hasUnpaved?: boolean;
  routeType?: TomTomRouteType;
  provider?: 'tomtom' | 'osrm' | 'fossgis';
  trafficDelaySec?: number;
  noTrafficDurationSec?: number;
  liveTrafficSegments?: RouteTrafficSegment[];
  profile?: OsrmProfile;
  distanceMeters: number;
  defaultDurationSec: number;
  coordinates: [number, number][]; // [lat, lng][]
  steps: RouteStep[];
  legDistancesM: number[];
}

export interface AdjustedRouteMetrics {
  distanceMeters: number;
  flatDurationSec: number;
  adjustedDurationSec: number;
  hillPenaltySec: number;
  roadZoneDeltaSec: number;
  highwayDistanceM: number;
  cityDistanceM: number;
  effectiveAvgSpeedKmh: number;
  arrivalTime: Date;
  stepDurationsSec: number[];
}

export type PoiCategory =
  | 'all_shops'
  | 'ev_charging'
  | 'fuel'
  | 'general_store'
  | 'restaurant'
  | 'pharmacy'
  | 'mall'
  | 'cafe'
  | 'hospital'
  | 'police'
  | 'atm'
  | 'hotel'
  | 'parking'
  | 'landmark';

export type SosCategory = 'hospital' | 'pharmacy' | 'police' | 'fuel';

export type PoiSearchScope = 'viewport' | 'route';

export interface PointOfInterest {
  id: string;
  osmId: string;
  name: string;
  category: PoiCategory;
  subCategory?: string;
  lat: number;
  lng: number;
  distanceMeters?: number;
  detourTimeSec?: number;
  chargingAvailabilityId?: string;
  tags: {
    address?: string;
    brand?: string;
    cuisine?: string;
    openingHours?: string;
    openNow?: boolean;
    fuelTypes?: string;
    phone?: string;
    website?: string;
    elevation?: string;
    shopType?: string;
  };
}

export interface ReachableRangeResult {
  center: LatLng;
  label: string;
  timeBudgetMinutes: 15 | 30 | 60;
  travelMode: 'car' | 'bicycle' | 'pedestrian';
  polygon: [number, number][]; // [lat, lng][]
}

export interface LiveRoadContext {
  snappedLat: number;
  snappedLng: number;
  roadName: string;
  speedLimitKmh: number | null;
  currentTrafficSpeedKmh: number | null;
  congestionLevel: 'free' | 'moderate' | 'heavy' | 'severe';
}

export interface SavedPlace {
  id: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  savedAt: number;
}

export interface CityPreset {
  id: string;
  name: string;
  region: string;
  lat: number;
  lng: number;
  zoom: number;
  highlight?: boolean;
  isMarket?: boolean;
  elevationM?: number;
}

export interface SampleRoutePreset {
  id: string;
  title: string;
  subtitle: string;
  origin: { label: string; address: string; lat: number; lng: number };
  destination: { label: string; address: string; lat: number; lng: number };
  stops?: { label: string; address: string; lat: number; lng: number }[];
  recommendedPreset: VehiclePresetId;
  routingProfileOverride?: OsrmProfile;
}

// Live Weather Types
export interface RouteWeatherPoint {
  role: 'origin' | 'pass' | 'destination';
  label: string;
  lat: number;
  lng: number;
  elevationM?: number;
  temperatureC: number;
  windKmh: number;
  precipitationMm: number;
  weatherCode: number;
  conditionLabel: string;
  severity: 'nominal' | 'caution' | 'warning';
  advisory?: string;
}

// Live Traffic Types (Real TomTom API — zero fake data)
export interface LiveTrafficStatus {
  configured: boolean;
  provider: 'tomtom' | 'unconfigured';
}

export interface TrafficIncident {
  id: string;
  lat: number;
  lng: number;
  category: string;
  severity: 'minor' | 'moderate' | 'severe';
  roadName: string;
  description: string;
  delaySeconds: number;
}

export interface RouteTrafficSummary {
  configured: boolean;
  provider: 'tomtom' | 'unconfigured';
  totalDelaySeconds: number;
  averageCongestionRatio: number;
  segments: RouteTrafficSegment[];
  incidents: TrafficIncident[];
  fetchedAt: number;
}

// Keyless Real-Time SSE Crowd Hazards
export type LiveHazardType = 'jam' | 'closure' | 'accident' | 'construction' | 'waterlogging';

export interface LiveHazardReport {
  id: string;
  type: LiveHazardType;
  lat: number;
  lng: number;
  note: string;
  confirmations: number;
  createdAt: number;
  expiresAt: number;
}

// Algorithm Lab Types
export type AlgorithmType = 'dijkstra' | 'astar' | 'bi_astar' | 'greedy';
export type AlgoPaintMode = 'none' | 'start' | 'end' | 'block' | 'slow';

export interface GraphNode {
  id: string;
  lat: number;
  lng: number;
  label?: string;
}

export interface GraphEdge {
  from: string;
  to: string;
  weightM: number;
  roadName?: string;
}

export interface RoadGraph {
  id: string;
  name: string;
  description: string;
  nodes: Record<string, GraphNode>;
  adjacency: Record<string, { to: string; weightM: number; roadName?: string }[]>;
  defaultStartId: string;
  defaultEndId: string;
  center: LatLng;
  zoom: number;
}

export interface VisitedEdgeStep {
  fromLat: number;
  fromLng: number;
  toLat: number;
  toLng: number;
  direction: 'forward' | 'backward';
}

export interface AlgorithmRunResult {
  algorithm: AlgorithmType;
  found: boolean;
  pathNodeIds: string[];
  pathCoords: [number, number][];
  visitedEdges: VisitedEdgeStep[];
  nodesVisited: number;
  edgesRelaxed: number;
  computeMs: number;
  pathDistanceM: number;
  optimalityRatio?: number;
}

export type NavMode = 'idle' | 'live_gps' | 'preview';

export interface DriveSimState {
  active: boolean;
  mode: NavMode;
  paused: boolean;
  playbackMultiplier: number; // 1, 2, 5, 10 (preview mode only)
  progressDistanceM: number;
  currentCoord: LatLng | null;
  bearingDeg: number;
  currentSpeedKmh: number;
  currentAltitudeM: number | null;
  currentGradePct: number;
  activeStepIndex: number;
  distanceToNextTurnM: number;
  voiceEnabled: boolean;
  autoFollow: boolean;
  gpsAccuracyM: number | null;
  offRouteMeters: number;
  isRerouting: boolean;
  speedLimitKmh: number | null;
  snappedRoadName: string | null;
}

export interface ContextMenuState {
  x: number;
  y: number;
  lat: number;
  lng: number;
}

export interface HomeWorkConfig {
  home: SavedPlace | null;
  work: SavedPlace | null;
}

export interface RecentTripRecord {
  id: string;
  originLabel: string;
  destLabel: string;
  waypoints: Waypoint[];
  profile: OsrmProfile;
  savedAt: number;
}

export interface OfflineRoutePackage {
  id: string;
  title: string;
  savedAt: number;
  waypoints: Waypoint[];
  profile: OsrmProfile;
  route: RouteOption;
  elevation: ElevationSummary | null;
  fuelEstimate: FuelTripEstimate | null;
}

export interface UserNavPreferences {
  autoUseCurrentLocation: boolean;
  voiceLang: 'en-IN' | 'hi-IN';
  hapticTurnAlerts: boolean;
}

export interface CachedGpsLocation {
  lat: number;
  lng: number;
  name: string;
  address: string;
  capturedAt: number;
}

export type ContextualHintId =
  | 'route_reshape'
  | 'reachable_area'
  | 'bazaar_alleys'
  | 'compare_routes';

export interface UndoToastState {
  id: number;
  message: string;
  undoLabel?: string;
  onUndo?: () => void;
}
