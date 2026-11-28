import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlgoPaintMode,
  AlgorithmRunResult,
  AlgorithmType,
  CachedGpsLocation,
  CityPreset,
  ContextMenuState,
  ContextualHintId,
  DriveSimState,
  ElevationSample,
  ElevationSummary,
  EvStationAvailability,
  FuelCostConfig,
  GeocodeResult,
  HomeWorkConfig,
  LatLng,
  LiveHazardReport,
  LiveHazardType,
  MapLayerId,
  MobileSheetSnap,
  OfflineRoutePackage,
  OsrmProfile,
  PoiCategory,
  PointOfInterest,
  ReachableRangeResult,
  RecentTripRecord,
  RoadGraph,
  RouteColorMode,
  RouteOption,
  RoutePreferences,
  RouteTrafficSummary,
  RouteWeatherPoint,
  SampleRoutePreset,
  SavedPlace,
  SelectedPlace,
  SheetView,
  SosCategory,
  SpeedPhysicsConfig,
  TrafficIncident,
  UndoToastState,
  UserNavPreferences,
  VehiclePresetId,
  Waypoint,
} from './types/map';
import {
  BUILTIN_ROAD_GRAPHS,
  FUEL_PRICE_DEFAULTS_INR,
  VEHICLE_PRESETS,
} from './data/presets';
import {
  buildElevationSummary,
  calculateAdjustedRouteMetrics,
  calculateBearing,
  calculateFuelEstimate,
  canonicalEdgeKey,
  computeEffectiveSegmentSpeedKmh,
  decodeTripShareHash,
  encodeTripShareHash,
  formatDistance,
  formatDuration,
  generateGpxXml,
  getElevationAtDistance,
  haversineMeters,
  interpolateAlongPolyline,
  optimizeWaypointsClient2Opt,
  projectPointOntoPolyline,
  samplePolyline,
} from './utils/physics';
import {
  findNearestGraphEdge,
  findNearestGraphNode,
  runPathfindingAlgorithm,
} from './utils/algorithms';
import {
  fetchElevations,
  fetchEvChargingAvailability,
  fetchLiveHazards,
  fetchLiveRoadContext,
  fetchLiveRoadGraph,
  fetchNearbyPois,
  fetchReachableRange,
  fetchRoutes,
  fetchRouteTraffic,
  fetchRouteWeather,
  fetchTrafficStatus,
  fetchViewportIncidents,
  optimizeTripOrder,
  reportLiveHazard,
  reverseGeocode,
  voteLiveHazard,
} from './services/api';
import { MapViewport, MapViewportHandle } from './components/MapViewport';
import { FloatingSearchBar } from './components/FloatingSearchBar';
import { TopCategoryBar } from './components/TopCategoryBar';
import { ContextualSheet } from './components/ContextualSheet';
import { DriveHud } from './components/DriveHud';
import { MapControls } from './components/MapControls';
import { ContextMenu } from './components/ContextMenu';
import { KeyboardShortcutsModal } from './components/KeyboardShortcutsModal';
import { OfflineIndicator } from './components/PWAInstallButton';

const STORAGE_KEYS = {
  savedPlaces: 'margpath_saved_places_v1',
  recentSearches: 'margpath_recent_searches_v1',
  recentTrips: 'margpath_recent_trips_v1',
  homeWork: 'margpath_home_work_v1',
  offlineRoutes: 'margpath_offline_routes_v1',
  navPrefs: 'margpath_nav_prefs_v1',
  dismissedHints: 'margpath_dismissed_hints_v1',
  mapLayer: 'margpath_map_layer_v2',
  speedConfig: 'margpath_speed_config_v2',
};

const DEFAULT_NAV_PREFS: UserNavPreferences = {
  autoUseCurrentLocation: true,
  voiceLang: 'en-IN',
  hapticTurnAlerts: true,
};

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function makeWaypoint(
  id: string,
  label = '',
  lat: number | null = null,
  lng: number | null = null,
  address = ''
): Waypoint {
  return { id, label, address, lat, lng };
}

function poiToSelectedPlace(poi: PointOfInterest): SelectedPlace {
  return {
    id: poi.id,
    name: poi.name,
    address: poi.tags.address || `${poi.lat.toFixed(5)}° N, ${poi.lng.toFixed(5)}° E`,
    category: poi.category,
    subCategory: poi.subCategory || poi.tags.shopType,
    lat: poi.lat,
    lng: poi.lng,
    distanceMeters: poi.distanceMeters,
    detourTimeSec: poi.detourTimeSec,
    phone: poi.tags.phone,
    website: poi.tags.website,
    openingHours: poi.tags.openingHours,
    openNow: poi.tags.openNow,
    brand: poi.tags.brand,
    fuelTypes: poi.tags.fuelTypes,
    cuisine: poi.tags.cuisine,
    elevation: poi.tags.elevation,
    chargingAvailabilityId: poi.chargingAvailabilityId,
  };
}

function geocodeToSelectedPlace(place: GeocodeResult): SelectedPlace {
  return {
    id: place.id,
    name: place.name,
    address: place.address,
    category: place.category,
    subCategory: place.brand || place.category,
    lat: place.lat,
    lng: place.lng,
    distanceMeters: place.distanceMeters,
    phone: place.phone,
    website: place.website,
    openingHours: place.openingHours,
    openNow: place.openNow,
    brand: place.brand,
    chargingAvailabilityId: place.chargingAvailabilityId,
  };
}

export default function App() {
  const mapRef = useRef<MapViewportHandle | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const cachedGpsRef = useRef<CachedGpsLocation | null>(null);
  const skipNextRouteFetchRef = useRef<boolean>(false);

  // Core V4 Adaptive Navigation Surface (starts closed for 90%+ unobstructed map canvas)
  const [sheetView, setSheetView] = useState<SheetView>('closed');
  const [mobileSnap, setMobileSnap] = useState<MobileSheetSnap>('half');
  const [mapLayer, setMapLayer] = useState<MapLayerId>(() =>
    loadJson<MapLayerId>(STORAGE_KEYS.mapLayer, 'daylight')
  );
  const [mapCenter, setMapCenter] = useState<LatLng>({ lat: 23.8, lng: 79.0 });
  const [mapZoom, setMapZoom] = useState<number>(5);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [toast, setToast] = useState<UndoToastState | null>(null);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  // V4 Preferences, Home/Work, Recent Trips, Offline Saved Routes & Dismissible Hints
  const [navPrefs, setNavPrefs] = useState<UserNavPreferences>(() => ({
    ...DEFAULT_NAV_PREFS,
    ...loadJson<Partial<UserNavPreferences>>(STORAGE_KEYS.navPrefs, DEFAULT_NAV_PREFS),
  }));
  const [homeWork, setHomeWork] = useState<HomeWorkConfig>(() =>
    loadJson<HomeWorkConfig>(STORAGE_KEYS.homeWork, { home: null, work: null })
  );
  const [editingHomeWork, setEditingHomeWork] = useState<'home' | 'work' | null>(null);
  const [recentTrips, setRecentTrips] = useState<RecentTripRecord[]>(() =>
    loadJson<RecentTripRecord[]>(STORAGE_KEYS.recentTrips, [])
  );
  const [offlineRoutes, setOfflineRoutes] = useState<OfflineRoutePackage[]>(() =>
    loadJson<OfflineRoutePackage[]>(STORAGE_KEYS.offlineRoutes, [])
  );
  const [dismissedHints, setDismissedHints] = useState<ContextualHintId[]>(() =>
    loadJson<ContextualHintId[]>(STORAGE_KEYS.dismissedHints, [])
  );
  const [locatingWaypointId, setLocatingWaypointId] = useState<string | null>(null);
  const [routeRetryNonce, setRouteRetryNonce] = useState(0);

  // Emergency SOS State
  const [sosCategory, setSosCategory] = useState<SosCategory>('hospital');
  const [sosPois, setSosPois] = useState<PointOfInterest[]>([]);
  const [sosLoading, setSosLoading] = useState(false);
  const [sosUsingGps, setSosUsingGps] = useState(false);
  const sosAbortRef = useRef<AbortController | null>(null);

  // TomTom Real-Time Traffic, Viewport Incidents v5 & Live SSE Crowd Hazards
  const [trafficConfigured, setTrafficConfigured] = useState(false);
  const [trafficOverlayEnabled, setTrafficOverlayEnabled] = useState(false);
  const [incidentsEnabled, setIncidentsEnabled] = useState(true);
  const [viewportIncidents, setViewportIncidents] = useState<TrafficIncident[]>([]);
  const [selectedIncident, setSelectedIncident] = useState<TrafficIncident | null>(null);
  const [routeTraffic, setRouteTraffic] = useState<RouteTrafficSummary | null>(null);
  const [trafficLoading, setTrafficLoading] = useState(false);
  const [liveHazards, setLiveHazards] = useState<LiveHazardReport[]>([]);
  const [selectedHazard, setSelectedHazard] = useState<LiveHazardReport | null>(null);
  const [reportHazardMode, setReportHazardMode] = useState(false);
  const [reportHazardType, setReportHazardType] = useState<LiveHazardType>('jam');
  const [reportHazardNote, setReportHazardNote] = useState('');

  // TomTom Reachable Range (Isochrone 15 / 30 / 60 min)
  const [reachableRange, setReachableRange] = useState<ReachableRangeResult | null>(null);
  const [reachableLoading, setReachableLoading] = useState(false);

  // Geodesic Distance Measurement Ruler
  const [measureMode, setMeasureMode] = useState(false);
  const [measurePoints, setMeasurePoints] = useState<LatLng[]>([]);

  // Saved Places & Recent Searches (localStorage)
  const [savedPlaces, setSavedPlaces] = useState<SavedPlace[]>(() =>
    loadJson<SavedPlace[]>(STORAGE_KEYS.savedPlaces, [])
  );
  const [recentSearches, setRecentSearches] = useState<GeocodeResult[]>(() =>
    loadJson<GeocodeResult[]>(STORAGE_KEYS.recentSearches, [])
  );

  // Floating Search Bar, Place Card & Live EV Charger Availability
  const [searchQuery, setSearchQuery] = useState('');
  const [customPoiQuery, setCustomPoiQuery] = useState('');
  const [selectedPlace, setSelectedPlace] = useState<SelectedPlace | null>(null);
  const [evAvailability, setEvAvailability] = useState<EvStationAvailability | null>(null);
  const [evAvailabilityLoading, setEvAvailabilityLoading] = useState(false);

  // Viewport POIs & Shops
  const [activePoiCategory, setActivePoiCategory] = useState<PoiCategory | null>(null);
  const [pois, setPois] = useState<PointOfInterest[]>([]);
  const [selectedPoi, setSelectedPoi] = useState<PointOfInterest | null>(null);
  const [poisLoading, setPoisLoading] = useState(false);
  const [poiViewportStale, setPoiViewportStale] = useState(false);
  const lastPoiViewportRef = useRef<{ center: LatLng; zoom: number; spanDeg: number } | null>(null);

  // Along-Route Stops (TomTom Search Along Route)
  const [alongRouteCategory, setAlongRouteCategory] = useState<PoiCategory | null>(null);
  const [alongRoutePois, setAlongRoutePois] = useState<PointOfInterest[]>([]);
  const [alongRouteLoading, setAlongRouteLoading] = useState(false);

  // Multi-stop Directions, TomTom Route Preferences, Street Network Profile, Speed & Fuel
  const [waypoints, setWaypoints] = useState<Waypoint[]>([
    makeWaypoint('wp_origin'),
    makeWaypoint('wp_dest'),
  ]);
  const [routingProfile, setRoutingProfile] = useState<OsrmProfile>('driving');
  const [routePreferences, setRoutePreferences] = useState<RoutePreferences>({
    routeType: 'fastest',
    avoidTolls: false,
    avoidMotorways: false,
    avoidUnpaved: false,
  });
  const [diversePathBoost, setDiversePathBoost] = useState(0);
  const [routes, setRoutes] = useState<RouteOption[]>([]);
  const [selectedRouteIndex, setSelectedRouteIndex] = useState(0);
  const [routeColorMode, setRouteColorMode] = useState<RouteColorMode>('traffic');
  const [focusedStepCoord, setFocusedStepCoord] = useState<LatLng | null>(null);
  const [routesLoading, setRoutesLoading] = useState(false);
  const [routesError, setRoutesError] = useState<string | null>(null);
  const [optimizingStops, setOptimizingStops] = useState(false);
  const [speedConfig, setSpeedConfig] = useState<SpeedPhysicsConfig>(() =>
    loadJson<SpeedPhysicsConfig>(STORAGE_KEYS.speedConfig, {
      vehiclePreset: 'car',
      baseSpeedKmh: VEHICLE_PRESETS.car.defaultSpeedKmh,
      hillGradeEnabled: true,
      roadZonesEnabled: true,
    })
  );
  const [fuelConfig, setFuelConfig] = useState<FuelCostConfig>({
    enabled: true,
    fuelType: VEHICLE_PRESETS.car.defaultFuelType,
    mileageKmPerUnit: VEHICLE_PRESETS.car.defaultMileageKmPerUnit,
    pricePerUnitInr: FUEL_PRICE_DEFAULTS_INR[VEHICLE_PRESETS.car.defaultFuelType],
    travelers: 1,
  });

  // Copernicus DEM Elevation & Multi-Point Live Route Weather
  const [elevationByRouteId, setElevationByRouteId] = useState<
    Record<string, ElevationSummary | null>
  >({});
  const [hoveredElevation, setHoveredElevation] = useState<ElevationSample | null>(null);
  const [routeWeather, setRouteWeather] = useState<RouteWeatherPoint[]>([]);
  const [weatherLoading, setWeatherLoading] = useState(false);

  // Algorithm Lab state
  const [algoGraph, setAlgoGraph] = useState<RoadGraph>(BUILTIN_ROAD_GRAPHS[0]);
  const [algoStartNodeId, setAlgoStartNodeId] = useState<string>(
    BUILTIN_ROAD_GRAPHS[0].defaultStartId
  );
  const [algoEndNodeId, setAlgoEndNodeId] = useState<string>(
    BUILTIN_ROAD_GRAPHS[0].defaultEndId
  );
  const [algoSelected, setAlgoSelected] = useState<AlgorithmType>('astar');
  const [algoPaintMode, setAlgoPaintMode] = useState<AlgoPaintMode>('none');
  const [algoBlockedEdges, setAlgoBlockedEdges] = useState<Set<string>>(() => new Set());
  const [algoSlowEdges, setAlgoSlowEdges] = useState<Set<string>>(() => new Set());
  const [algoResult, setAlgoResult] = useState<AlgorithmRunResult | null>(null);
  const [algoBenchmarks, setAlgoBenchmarks] = useState<AlgorithmRunResult[]>([]);
  const [algoAnimPlaying, setAlgoAnimPlaying] = useState(false);
  const [algoAnimSpeed, setAlgoAnimSpeed] = useState(6);
  const [algoVisibleEdges, setAlgoVisibleEdges] = useState(0);
  const [algoLoadingLive, setAlgoLoadingLive] = useState(false);
  const [algoLiveError, setAlgoLiveError] = useState<string | null>(null);

  // Live GPS Drive / Route Preview state (with TomTom Speed Limit & Snapped Road Name)
  const [driveSim, setDriveSim] = useState<DriveSimState>({
    active: false,
    mode: 'idle',
    paused: false,
    playbackMultiplier: 5,
    progressDistanceM: 0,
    currentCoord: null,
    bearingDeg: 0,
    currentSpeedKmh: 58,
    currentAltitudeM: null,
    currentGradePct: 0,
    activeStepIndex: 0,
    distanceToNextTurnM: 0,
    voiceEnabled: false,
    autoFollow: true,
    gpsAccuracyM: null,
    offRouteMeters: 0,
    isRerouting: false,
    speedLimitKmh: null,
    snappedRoadName: null,
  });

  const lastSpokenStepRef = useRef<number>(-1);
  const routeAbortRef = useRef<AbortController | null>(null);
  const poiAbortRef = useRef<AbortController | null>(null);
  const alongRouteAbortRef = useRef<AbortController | null>(null);
  const elevAbortRef = useRef<AbortController | null>(null);
  const weatherAbortRef = useRef<AbortController | null>(null);
  const trafficAbortRef = useRef<AbortController | null>(null);
  const incidentAbortRef = useRef<AbortController | null>(null);
  const incidentDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const gpsWatchIdRef = useRef<number | null>(null);
  const offRouteStreakRef = useRef<number>(0);
  const lastGpsCoordRef = useRef<{ coord: LatLng; ts: number } | null>(null);
  const lastRoadContextRef = useRef<{ coord: LatLng; ts: number } | null>(null);

  const isDark = mapLayer === 'night';

  const showToast = useCallback(
    (msg: string, undo?: { label?: string; onUndo: () => void }) => {
      setToast({
        id: Date.now() + Math.random(),
        message: msg,
        undoLabel: undo?.label || (undo ? 'Undo' : undefined),
        onUndo: undo?.onUndo,
      });
    },
    []
  );

  useEffect(() => {
    if (!toast) return;
    const ms = toast.onUndo ? 5200 : 3200;
    const t = setTimeout(() => setToast(null), ms);
    return () => clearTimeout(t);
  }, [toast]);

  // 60-second cached GPS location helper for instant 1-tap auto-origin & SOS
  const resolveCurrentLocation = useCallback(
    async (forceFresh = false): Promise<CachedGpsLocation | null> => {
      const cached = cachedGpsRef.current;
      if (!forceFresh && cached && Date.now() - cached.capturedAt < 60_000) {
        return cached;
      }
      if (!('geolocation' in navigator)) {
        return null;
      }
      return new Promise<CachedGpsLocation | null>((resolve) => {
        navigator.geolocation.getCurrentPosition(
          async (pos) => {
            const { latitude, longitude } = pos.coords;
            let name = 'Current Location';
            let address = `${latitude.toFixed(5)}° N, ${longitude.toFixed(5)}° E`;
            try {
              const rev = await reverseGeocode(latitude, longitude);
              name = rev.name || 'Current Location';
              address = rev.address || address;
            } catch {
              // offline or reverse geocode failed — keep coordinates cleanly
            }
            const loc: CachedGpsLocation = {
              lat: latitude,
              lng: longitude,
              name,
              address,
              capturedAt: Date.now(),
            };
            cachedGpsRef.current = loc;
            resolve(loc);
          },
          () => resolve(null),
          { enableHighAccuracy: true, timeout: 6500, maximumAge: 30_000 }
        );
      });
    },
    []
  );

  // Hydrate shared #trip=... URL hash on mount
  useEffect(() => {
    const decoded = decodeTripShareHash(window.location.hash);
    if (decoded) {
      setWaypoints(decoded.waypoints);
      setSpeedConfig(decoded.speedConfig);
      if (decoded.routingProfile) setRoutingProfile(decoded.routingProfile);
      setSheetView('directions');
      setMobileSnap('half');
      showToast('Loaded shared trip route');
    }
  }, [showToast]);

  // Check TomTom Live Traffic availability + subscribe to Real-Time SSE Crowd Hazards
  useEffect(() => {
    fetchTrafficStatus().then((st) => {
      setTrafficConfigured(st.configured);
      if (st.configured) {
        setTrafficOverlayEnabled(true);
        setRouteColorMode('traffic');
      } else {
        setRouteColorMode('classic');
      }
    });

    fetchLiveHazards().then(setLiveHazards);

    let es: EventSource | null = null;
    try {
      es = new EventSource('/api/live/stream');
      es.addEventListener('snapshot', (ev: MessageEvent) => {
        try {
          const parsed = JSON.parse(ev.data);
          if (Array.isArray(parsed.hazards)) setLiveHazards(parsed.hazards);
        } catch {
          // ignore
        }
      });
      es.addEventListener('hazard_added', (ev: MessageEvent) => {
        try {
          const hz: LiveHazardReport = JSON.parse(ev.data);
          setLiveHazards((prev) => [hz, ...prev.filter((p) => p.id !== hz.id)]);
        } catch {
          // ignore
        }
      });
      es.addEventListener('hazard_updated', (ev: MessageEvent) => {
        try {
          const hz: LiveHazardReport = JSON.parse(ev.data);
          setLiveHazards((prev) => prev.map((p) => (p.id === hz.id ? hz : p)));
        } catch {
          // ignore
        }
      });
      es.addEventListener('hazard_removed', (ev: MessageEvent) => {
        try {
          const { id } = JSON.parse(ev.data);
          setLiveHazards((prev) => prev.filter((p) => p.id !== id));
        } catch {
          // ignore
        }
      });
    } catch {
      // ignore
    }

    return () => {
      es?.close();
    };
  }, []);

  // Sync Tailwind v4 `.dark` class with Night map theme
  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    try {
      localStorage.setItem(STORAGE_KEYS.mapLayer, JSON.stringify(mapLayer));
    } catch {
      // ignore
    }
  }, [isDark, mapLayer]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.savedPlaces, JSON.stringify(savedPlaces));
    } catch {
      // ignore
    }
  }, [savedPlaces]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.recentSearches, JSON.stringify(recentSearches));
    } catch {
      // ignore
    }
  }, [recentSearches]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.speedConfig, JSON.stringify(speedConfig));
    } catch {
      // ignore
    }
  }, [speedConfig]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.navPrefs, JSON.stringify(navPrefs));
    } catch {
      // ignore
    }
  }, [navPrefs]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.homeWork, JSON.stringify(homeWork));
    } catch {
      // ignore
    }
  }, [homeWork]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.recentTrips, JSON.stringify(recentTrips));
    } catch {
      // ignore
    }
  }, [recentTrips]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.offlineRoutes, JSON.stringify(offlineRoutes));
    } catch {
      // ignore
    }
  }, [offlineRoutes]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.dismissedHints, JSON.stringify(dismissedHints));
    } catch {
      // ignore
    }
  }, [dismissedHints]);

  // Refresh live TomTom EV Charger Availability whenever selectedPlace has chargingAvailabilityId
  const loadEvAvailability = useCallback(async (availabilityId: string) => {
    setEvAvailabilityLoading(true);
    try {
      const data = await fetchEvChargingAvailability(availabilityId);
      setEvAvailability(data);
    } finally {
      setEvAvailabilityLoading(false);
    }
  }, []);

  useEffect(() => {
    if (selectedPlace?.chargingAvailabilityId) {
      setEvAvailability(null);
      loadEvAvailability(selectedPlace.chargingAvailabilityId);
    } else {
      setEvAvailability(null);
      setEvAvailabilityLoading(false);
    }
  }, [selectedPlace?.chargingAvailabilityId, loadEvAvailability]);

  // Active route derived state
  const activeRoute = routes[selectedRouteIndex] || null;
  const activeElevation = activeRoute ? elevationByRouteId[activeRoute.id] ?? null : null;

  // Geodesic ruler total distance
  const measureTotalMeters = useMemo(() => {
    let total = 0;
    for (let i = 1; i < measurePoints.length; i++) {
      total += haversineMeters(measurePoints[i - 1], measurePoints[i]);
    }
    return total;
  }, [measurePoints]);

  // Real crowd hazards within 350m of the active route
  const routeHazardsNearby = useMemo(() => {
    if (!activeRoute || activeRoute.coordinates.length < 2 || liveHazards.length === 0) return [];
    return liveHazards.filter(
      (hz) =>
        projectPointOntoPolyline({ lat: hz.lat, lng: hz.lng }, activeRoute.coordinates)
          .distanceMeters <= 350
    );
  }, [activeRoute, liveHazards]);

  // Synchronous ETA calculations across all alternative paths (respecting TomTom live traffic delay)
  const routeMetricsList = useMemo(() => {
    const now = new Date();
    return routes.map((rt, idx) => {
      const routeEmbeddedDelay = rt.trafficDelaySec ?? 0;
      const sampledDelay =
        idx === selectedRouteIndex && routeTraffic?.configured
          ? routeTraffic.totalDelaySeconds
          : 0;
      const effectiveDelaySec = Math.max(routeEmbeddedDelay, sampledDelay);
      return calculateAdjustedRouteMetrics(
        rt,
        speedConfig,
        elevationByRouteId[rt.id] ?? null,
        now,
        effectiveDelaySec
      );
    });
  }, [routes, selectedRouteIndex, speedConfig, elevationByRouteId, routeTraffic]);

  const routeDurationsSec = useMemo(
    () => routeMetricsList.map((m) => m.adjustedDurationSec),
    [routeMetricsList]
  );

  const activeMetrics = routeMetricsList[selectedRouteIndex] || null;

  const fuelEstimate = useMemo(() => {
    if (!activeRoute) return null;
    return calculateFuelEstimate(
      activeRoute.distanceMeters,
      fuelConfig,
      activeElevation,
      speedConfig.hillGradeEnabled
    );
  }, [activeRoute, fuelConfig, activeElevation, speedConfig.hillGradeEnabled]);

  const validWaypoints = useMemo(
    () =>
      waypoints.filter(
        (w): w is Waypoint & { lat: number; lng: number } =>
          w.lat !== null && w.lng !== null
      ),
    [waypoints]
  );

  const routeQueryKey = useMemo(() => {
    if (validWaypoints.length < 2) return '';
    return [
      routingProfile,
      diversePathBoost,
      routeRetryNonce,
      routePreferences.routeType,
      routePreferences.avoidTolls ? 'nt' : 't',
      routePreferences.avoidMotorways ? 'nm' : 'm',
      routePreferences.avoidUnpaved ? 'nu' : 'u',
      routePreferences.departAt || 'now',
      validWaypoints.map((w) => `${w.lat.toFixed(5)},${w.lng.toFixed(5)}`).join(';'),
    ].join('|');
  }, [validWaypoints, routingProfile, diversePathBoost, routeRetryNonce, routePreferences]);

  // Fetch routes via TomTom Traffic-Aware Routing v1 / Hybrid Bazaar Foot Probing / OSRM fallback
  useEffect(() => {
    if (skipNextRouteFetchRef.current) {
      skipNextRouteFetchRef.current = false;
      return;
    }
    if (!routeQueryKey) {
      setRoutes([]);
      setRoutesError(null);
      setRoutesLoading(false);
      setRouteWeather([]);
      setRouteTraffic(null);
      setAlongRoutePois([]);
      setAlongRouteCategory(null);
      setFocusedStepCoord(null);
      return;
    }

    routeAbortRef.current?.abort();
    const ctrl = new AbortController();
    routeAbortRef.current = ctrl;
    setRoutesLoading(true);
    setRoutesError(null);
    setFocusedStepCoord(null);
    setAlongRoutePois([]);
    setAlongRouteCategory(null);

    const wpsSnapshot = validWaypoints.map((w) => ({ ...w }));

    fetchRoutes(
      wpsSnapshot.map((w) => ({ lat: w.lat, lng: w.lng })),
      routingProfile,
      ctrl.signal,
      diversePathBoost > 0,
      routePreferences
    )
      .then((fetched) => {
        setRoutes(fetched);
        setSelectedRouteIndex(0);
        if (fetched[0]?.coordinates.length && !driveSim.active) {
          mapRef.current?.fitCoordinates(fetched[0].coordinates);
        }
        // Record 1-tap recent trip for instant replay
        if (fetched.length > 0 && wpsSnapshot.length >= 2) {
          const originLabel = wpsSnapshot[0].label || 'Origin';
          const destLabel = wpsSnapshot[wpsSnapshot.length - 1].label || 'Destination';
          setRecentTrips((prev) => {
            const key = `${originLabel.toLowerCase()}->${destLabel.toLowerCase()}`;
            const filtered = prev.filter(
              (t) => `${t.originLabel.toLowerCase()}->${t.destLabel.toLowerCase()}` !== key
            );
            const rec: RecentTripRecord = {
              id: `trip_${Date.now()}`,
              originLabel,
              destLabel,
              waypoints: wpsSnapshot,
              profile: routingProfile,
              savedAt: Date.now(),
            };
            return [rec, ...filtered].slice(0, 6);
          });
        }
      })
      .catch((err: any) => {
        if (err?.name !== 'AbortError') {
          setRoutes([]);
          setRoutesError(err?.message || 'Unable to find route between these locations.');
        }
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setRoutesLoading(false);
      });

    return () => ctrl.abort();
  }, [routeQueryKey]);

  // Fetch Copernicus 90m DEM elevations for the active route
  useEffect(() => {
    if (!activeRoute || activeRoute.coordinates.length < 2) return;
    if (elevationByRouteId[activeRoute.id] !== undefined) return;

    elevAbortRef.current?.abort();
    const ctrl = new AbortController();
    elevAbortRef.current = ctrl;

    const sampled = samplePolyline(activeRoute.coordinates, 72);
    fetchElevations(
      sampled.map((s) => ({ lat: s.lat, lng: s.lng })),
      ctrl.signal
    )
      .then((elevs) => {
        const summary = buildElevationSummary(sampled, elevs);
        setElevationByRouteId((prev) => ({ ...prev, [activeRoute.id]: summary }));
      })
      .catch((err: any) => {
        if (err?.name !== 'AbortError') {
          setElevationByRouteId((prev) => ({ ...prev, [activeRoute.id]: null }));
        }
      });

    return () => ctrl.abort();
  }, [activeRoute?.id]);

  // Fetch Multi-Point Real Open-Meteo Weather along Origin, Peak Pass/Midpoint & Destination
  useEffect(() => {
    if (!activeRoute || activeRoute.coordinates.length < 2) {
      setRouteWeather([]);
      setWeatherLoading(false);
      return;
    }

    weatherAbortRef.current?.abort();
    const ctrl = new AbortController();
    weatherAbortRef.current = ctrl;
    setWeatherLoading(true);

    const startCoord = activeRoute.coordinates[0];
    const endCoord = activeRoute.coordinates[activeRoute.coordinates.length - 1];
    let passLat = activeRoute.coordinates[Math.floor(activeRoute.coordinates.length / 2)][0];
    let passLng = activeRoute.coordinates[Math.floor(activeRoute.coordinates.length / 2)][1];
    let passElev: number | undefined;
    let originElev: number | undefined;
    let destElev: number | undefined;

    if (activeElevation && activeElevation.samples.length >= 2) {
      originElev = activeElevation.samples[0].elevationM;
      destElev = activeElevation.samples[activeElevation.samples.length - 1].elevationM;
      let peak = activeElevation.samples[Math.floor(activeElevation.samples.length / 2)];
      for (const s of activeElevation.samples) {
        if (s.elevationM > peak.elevationM) peak = s;
      }
      passLat = peak.lat;
      passLng = peak.lng;
      passElev = peak.elevationM;
    }

    const pts = [
      {
        role: 'origin' as const,
        label: validWaypoints[0]?.label || 'Origin',
        lat: startCoord[0],
        lng: startCoord[1],
        elevationM: originElev,
      },
      {
        role: 'pass' as const,
        label: 'Peak / Midpoint',
        lat: passLat,
        lng: passLng,
        elevationM: passElev,
      },
      {
        role: 'destination' as const,
        label: validWaypoints[validWaypoints.length - 1]?.label || 'Destination',
        lat: endCoord[0],
        lng: endCoord[1],
        elevationM: destElev,
      },
    ];

    fetchRouteWeather(pts, ctrl.signal)
      .then((wx) => setRouteWeather(wx))
      .catch(() => {
        if (!ctrl.signal.aborted) setRouteWeather([]);
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setWeatherLoading(false);
      });

    return () => ctrl.abort();
  }, [activeRoute?.id, activeElevation?.maxElevationM]);

  // Fetch Real TomTom Route Flow & Incidents for active route
  useEffect(() => {
    if (!trafficConfigured || !activeRoute || activeRoute.coordinates.length < 2) {
      setRouteTraffic(null);
      setTrafficLoading(false);
      return;
    }
    trafficAbortRef.current?.abort();
    const ctrl = new AbortController();
    trafficAbortRef.current = ctrl;
    setTrafficLoading(true);

    const sampled = samplePolyline(activeRoute.coordinates, 36).map((p) => ({
      lat: p.lat,
      lng: p.lng,
    }));
    fetchRouteTraffic(sampled, ctrl.signal)
      .then((summary) => {
        if (!ctrl.signal.aborted) setRouteTraffic(summary);
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setTrafficLoading(false);
      });

    return () => ctrl.abort();
  }, [trafficConfigured, activeRoute?.id]);

  // Refresh TomTom Viewport Traffic Incidents v5 when zoomed to city/corridor level
  const refreshViewportIncidents = useCallback(
    (zoomLevel: number) => {
      if (!trafficConfigured || !incidentsEnabled || zoomLevel < 10) {
        setViewportIncidents([]);
        return;
      }
      const bounds = mapRef.current?.getBounds();
      if (!bounds) return;

      if (incidentDebounceRef.current) clearTimeout(incidentDebounceRef.current);
      incidentDebounceRef.current = setTimeout(() => {
        incidentAbortRef.current?.abort();
        const ctrl = new AbortController();
        incidentAbortRef.current = ctrl;
        fetchViewportIncidents(bounds, ctrl.signal).then((list) => {
          if (!ctrl.signal.aborted) setViewportIncidents(list);
        });
      }, 450);
    },
    [trafficConfigured, incidentsEnabled]
  );

  useEffect(() => {
    if (!incidentsEnabled) {
      setViewportIncidents([]);
    } else if (trafficConfigured && mapZoom >= 10) {
      refreshViewportIncidents(mapZoom);
    }
  }, [incidentsEnabled, trafficConfigured, mapZoom, refreshViewportIncidents]);

  // Fetch Nearby Shops, EV Chargers & POIs (Viewport)
  const triggerPoiSearch = useCallback(
    async (category: PoiCategory, customQueryStr = '') => {
      poiAbortRef.current?.abort();
      const ctrl = new AbortController();
      poiAbortRef.current = ctrl;
      setPoisLoading(true);
      setPoiViewportStale(false);

      try {
        const center = mapRef.current?.getCenter() || mapCenter;
        const bounds = mapRef.current?.getBounds() || undefined;
        const zoom = mapRef.current?.getZoom() ?? mapZoom;

        if (bounds) {
          lastPoiViewportRef.current = {
            center,
            zoom,
            spanDeg: Math.max(0.005, bounds.east - bounds.west),
          };
        }

        const fetched = await fetchNearbyPois({
          category,
          scope: 'viewport',
          bounds,
          center,
          customQuery: customQueryStr.trim() || undefined,
          signal: ctrl.signal,
        });
        setPois(fetched);
      } catch (err: any) {
        if (err?.name !== 'AbortError') {
          setPois([]);
          showToast(err?.message || 'Nearby search temporarily unavailable');
        }
      } finally {
        if (!ctrl.signal.aborted) setPoisLoading(false);
      }
    },
    [mapCenter, mapZoom, showToast]
  );

  const handleSelectPoiCategory = useCallback(
    (cat: PoiCategory) => {
      if (activePoiCategory === cat && !customPoiQuery && sheetView === 'search_results') {
        setActivePoiCategory(null);
        setPois([]);
        setSelectedPoi(null);
        setSheetView('closed');
        return;
      }
      setActivePoiCategory(cat);
      setCustomPoiQuery('');
      setSelectedPoi(null);
      setSelectedPlace(null);
      setSelectedHazard(null);
      setSelectedIncident(null);
      setPoiViewportStale(false);
      setSheetView('search_results');
      setMobileSnap('half');
      triggerPoiSearch(cat, '');
    },
    [activePoiCategory, customPoiQuery, sheetView, triggerPoiSearch]
  );

  const handleSubmitFreeSearch = useCallback(
    (text: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      setActivePoiCategory('all_shops');
      setCustomPoiQuery(trimmed);
      setSelectedPoi(null);
      setSelectedPlace(null);
      setSelectedHazard(null);
      setSelectedIncident(null);
      setSheetView('search_results');
      setMobileSnap('half');
      triggerPoiSearch('all_shops', trimmed);
    },
    [triggerPoiSearch]
  );

  // TomTom Search Along Route (EV chargers, petrol, dhabas, pharmacies with +X min detour)
  const handleFetchAlongRouteCategory = useCallback(
    async (cat: PoiCategory) => {
      if (!activeRoute || activeRoute.coordinates.length < 2) return;
      if (alongRouteCategory === cat && alongRoutePois.length > 0) {
        setAlongRouteCategory(null);
        setAlongRoutePois([]);
        return;
      }
      alongRouteAbortRef.current?.abort();
      const ctrl = new AbortController();
      alongRouteAbortRef.current = ctrl;
      setAlongRouteCategory(cat);
      setAlongRouteLoading(true);
      try {
        const center = mapRef.current?.getCenter() || mapCenter;
        const routeSamples = samplePolyline(activeRoute.coordinates, 16).map((p) => ({
          lat: p.lat,
          lng: p.lng,
        }));
        const fetched = await fetchNearbyPois({
          category: cat,
          scope: 'route',
          routeSamples,
          center,
          signal: ctrl.signal,
        });
        setAlongRoutePois(fetched);
      } catch (err: any) {
        if (err?.name !== 'AbortError') {
          setAlongRoutePois([]);
          showToast('Could not search stops along route');
        }
      } finally {
        if (!ctrl.signal.aborted) setAlongRouteLoading(false);
      }
    },
    [activeRoute, alongRouteCategory, alongRoutePois.length, mapCenter, showToast]
  );

  // TomTom Reachable Range / Isochrone Polygon (15 / 30 / 60 min)
  const handleTriggerReachableRange = useCallback(
    async (mins: 15 | 30 | 60, origin?: { lat: number; lng: number; label: string }) => {
      const center = origin || {
        ...(selectedPlace
          ? { lat: selectedPlace.lat, lng: selectedPlace.lng, label: selectedPlace.name }
          : { ...(mapRef.current?.getCenter() || mapCenter), label: 'Map Center' }),
      };
      const travelMode: 'car' | 'bicycle' | 'pedestrian' =
        routingProfile === 'foot'
          ? 'pedestrian'
          : routingProfile === 'cycling'
          ? 'bicycle'
          : 'car';

      setReachableLoading(true);
      try {
        const res = await fetchReachableRange({
          lat: center.lat,
          lng: center.lng,
          label: center.label,
          timeBudgetMinutes: mins,
          travelMode,
        });
        setReachableRange(res);
        if (res.polygon.length >= 3) {
          mapRef.current?.fitCoordinates(res.polygon);
        }
        showToast(`Showing ${mins} min live-traffic reachable area from ${center.label}`);
      } catch (err: any) {
        showToast(err?.message || 'Reachable range temporarily unavailable');
      } finally {
        setReachableLoading(false);
      }
    },
    [selectedPlace, mapCenter, routingProfile, showToast]
  );

  const handleMapMoveEnd = useCallback(
    (center: LatLng, zoom: number) => {
      setMapCenter(center);
      setMapZoom(zoom);
      refreshViewportIncidents(zoom);
      if (activePoiCategory || customPoiQuery.trim()) {
        const last = lastPoiViewportRef.current;
        if (last) {
          const movedDeg = Math.hypot(center.lat - last.center.lat, center.lng - last.center.lng);
          if (movedDeg > last.spanDeg * 0.22 || Math.abs(zoom - last.zoom) >= 1) {
            setPoiViewportStale(true);
          }
        }
      }
    },
    [activePoiCategory, customPoiQuery, refreshViewportIncidents]
  );

  // Recent Searches & Place Selection
  const pushRecentSearch = useCallback((place: GeocodeResult) => {
    setRecentSearches((prev) => {
      const filtered = prev.filter((p) => p.name.toLowerCase() !== place.name.toLowerCase());
      return [place, ...filtered].slice(0, 8);
    });
  }, []);

  const handleSelectSearchPlace = useCallback(
    (place: GeocodeResult) => {
      setSearchQuery(place.name);
      setSelectedPoi(null);
      setSelectedHazard(null);
      setSelectedIncident(null);
      setSelectedPlace(geocodeToSelectedPlace(place));
      pushRecentSearch(place);
      setSheetView('place');
      setMobileSnap('half');
      mapRef.current?.flyTo(place.lat, place.lng, 15);
    },
    [pushRecentSearch]
  );

  const handleSelectPoi = useCallback((poi: PointOfInterest) => {
    setSelectedPoi(poi);
    setSelectedHazard(null);
    setSelectedIncident(null);
    setSelectedPlace(poiToSelectedPlace(poi));
    setSearchQuery(poi.name);
    setSheetView('place');
    setMobileSnap('half');
    mapRef.current?.flyTo(poi.lat, poi.lng, 17);
  }, []);

  const handleJumpCity = useCallback((city: CityPreset) => {
    setSearchQuery(city.name);
    setSelectedPoi(null);
    setSelectedHazard(null);
    setSelectedIncident(null);
    setSelectedPlace({
      id: `city_${city.name}`,
      name: city.name,
      address: `${city.region}, India`,
      lat: city.lat,
      lng: city.lng,
      subCategory: city.isMarket
        ? `Street Market · ${city.elevationM || 0} m`
        : city.elevationM
        ? `City · ${city.elevationM} m`
        : 'City',
    });
    setSheetView('place');
    setMobileSnap('peek');
    mapRef.current?.flyTo(city.lat, city.lng, city.zoom);
  }, []);

  const handleToggleSavePlace = useCallback(
    (place: { name: string; address: string; lat: number; lng: number }) => {
      setSavedPlaces((prev) => {
        const exists = prev.some(
          (s) => Math.abs(s.lat - place.lat) < 0.0004 && Math.abs(s.lng - place.lng) < 0.0004
        );
        if (exists) {
          showToast(`Removed ${place.name} from saved places`);
          return prev.filter(
            (s) => !(Math.abs(s.lat - place.lat) < 0.0004 && Math.abs(s.lng - place.lng) < 0.0004)
          );
        }
        showToast(`Saved ${place.name}`);
        return [
          {
            id: `save_${Date.now()}`,
            name: place.name,
            address: place.address,
            lat: place.lat,
            lng: place.lng,
            savedAt: Date.now(),
          },
          ...prev,
        ];
      });
    },
    [showToast]
  );

  const isSelectedPlaceSaved = useMemo(() => {
    if (!selectedPlace) return false;
    return savedPlaces.some(
      (s) =>
        Math.abs(s.lat - selectedPlace.lat) < 0.0004 &&
        Math.abs(s.lng - selectedPlace.lng) < 0.0004
    );
  }, [selectedPlace, savedPlaces]);

  // Directions, Multi-Path Bazaar & Multi-Stop Handlers
  const handleLoadSampleRoute = useCallback((sample: SampleRoutePreset) => {
    const newWps: Waypoint[] = [
      makeWaypoint(
        'wp_origin',
        sample.origin.label,
        sample.origin.lat,
        sample.origin.lng,
        sample.origin.address
      ),
      ...(sample.stops || []).map((st, idx) =>
        makeWaypoint(`wp_stop_${idx}_${Date.now()}`, st.label, st.lat, st.lng, st.address)
      ),
      makeWaypoint(
        'wp_dest',
        sample.destination.label,
        sample.destination.lat,
        sample.destination.lng,
        sample.destination.address
      ),
    ];
    setWaypoints(newWps);
    const preset = VEHICLE_PRESETS[sample.recommendedPreset];
    setRoutingProfile(sample.routingProfileOverride || preset.osrmProfile);
    setDiversePathBoost(sample.routingProfileOverride === 'foot' ? 1 : 0);
    setSpeedConfig((prev) => ({
      ...prev,
      vehiclePreset: sample.recommendedPreset,
      baseSpeedKmh: preset.defaultSpeedKmh,
      hillGradeEnabled: true,
    }));
    setFuelConfig((prev) => ({
      ...prev,
      fuelType: preset.defaultFuelType,
      mileageKmPerUnit: preset.defaultMileageKmPerUnit,
      pricePerUnitInr: FUEL_PRICE_DEFAULTS_INR[preset.defaultFuelType],
    }));
    setSelectedPlace(null);
    setSelectedHazard(null);
    setSelectedIncident(null);
    setSheetView('directions');
    setMobileSnap('half');
  }, []);

  // 1-Tap Use My Current Location for any waypoint
  const handleUseCurrentLocationForWaypoint = useCallback(
    async (waypointId: string, forceFresh = false, silentOnDeny = false) => {
      setLocatingWaypointId(waypointId);
      try {
        const loc = await resolveCurrentLocation(forceFresh);
        if (!loc) {
          if (!silentOnDeny) {
            showToast('GPS unavailable — type a starting point or allow location access');
          }
          return;
        }
        setWaypoints((prev) =>
          prev.map((w) =>
            w.id === waypointId
              ? { ...w, label: loc.name, address: loc.address, lat: loc.lat, lng: loc.lng }
              : w
          )
        );
      } finally {
        setLocatingWaypointId((cur) => (cur === waypointId ? null : cur));
      }
    },
    [resolveCurrentLocation, showToast]
  );

  const handleOpenDirectionsToPlace = useCallback(
    (place: { name: string; address?: string; lat: number; lng: number }) => {
      let originNeedsGpsId: string | null = null;
      setWaypoints((prev) => {
        const copy = [...prev];
        const lastIdx = copy.length - 1;
        copy[lastIdx] = {
          ...copy[lastIdx],
          label: place.name,
          address: place.address || '',
          lat: place.lat,
          lng: place.lng,
        };
        if (navPrefs.autoUseCurrentLocation && copy[0].lat === null) {
          originNeedsGpsId = copy[0].id;
        }
        return copy;
      });
      setSheetView('directions');
      setMobileSnap('half');
      if (originNeedsGpsId) {
        void handleUseCurrentLocationForWaypoint(originNeedsGpsId, false, true);
      }
    },
    [navPrefs.autoUseCurrentLocation, handleUseCurrentLocationForWaypoint]
  );

  const handleOpenDirectionsBlank = useCallback(() => {
    setSheetView('directions');
    setMobileSnap('half');
    if (navPrefs.autoUseCurrentLocation && waypoints[0]?.lat === null) {
      void handleUseCurrentLocationForWaypoint(waypoints[0].id, false, true);
    }
  }, [navPrefs.autoUseCurrentLocation, waypoints, handleUseCurrentLocationForWaypoint]);

  const handleReorderWaypoints = useCallback((fromIndex: number, toIndex: number) => {
    setWaypoints((prev) => {
      if (
        fromIndex < 0 ||
        toIndex < 0 ||
        fromIndex >= prev.length ||
        toIndex >= prev.length ||
        fromIndex === toIndex
      ) {
        return prev;
      }
      const next = [...prev];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      return next;
    });
  }, []);

  // Home & Work 1-Tap Commute & Save Handlers
  const handleSaveHomeWorkPlace = useCallback(
    (kind: 'home' | 'work', place: { name: string; address: string; lat: number; lng: number }) => {
      const saved: SavedPlace = {
        id: `hw_${kind}_${Date.now()}`,
        name: place.name,
        address: place.address,
        lat: place.lat,
        lng: place.lng,
        savedAt: Date.now(),
      };
      setHomeWork((prev) => ({ ...prev, [kind]: saved }));
      setEditingHomeWork(null);
      showToast(`Saved ${kind === 'home' ? 'Home' : 'Work'}: ${place.name}`);
    },
    [showToast]
  );

  const handleSaveHomeWorkFromGps = useCallback(
    async (kind: 'home' | 'work') => {
      showToast('Reading GPS location…');
      const loc = await resolveCurrentLocation(true);
      if (!loc) {
        showToast('Could not read GPS — search an address instead');
        return;
      }
      handleSaveHomeWorkPlace(kind, {
        name: loc.name,
        address: loc.address,
        lat: loc.lat,
        lng: loc.lng,
      });
    },
    [resolveCurrentLocation, handleSaveHomeWorkPlace, showToast]
  );

  const handleRouteHomeWork = useCallback(
    (kind: 'home' | 'work') => {
      const target = homeWork[kind];
      if (!target) {
        setEditingHomeWork(kind);
        setSheetView('menu');
        setMobileSnap('half');
        return;
      }
      handleOpenDirectionsToPlace({
        name: target.name,
        address: target.address,
        lat: target.lat,
        lng: target.lng,
      });
    },
    [homeWork, handleOpenDirectionsToPlace]
  );

  const handleReplayRecentTrip = useCallback((trip: RecentTripRecord) => {
    setWaypoints(trip.waypoints.map((w) => ({ ...w })));
    setRoutingProfile(trip.profile);
    setSheetView('directions');
    setMobileSnap('half');
  }, []);

  // Offline Saved Route Persistence (works with zero signal!)
  const handleSaveRouteOffline = useCallback(() => {
    if (!activeRoute || validWaypoints.length < 2) {
      showToast('Calculate a route first before saving offline');
      return;
    }
    const originName = validWaypoints[0]?.label || 'Origin';
    const destName = validWaypoints[validWaypoints.length - 1]?.label || 'Destination';
    const title = `${originName} → ${destName}`;
    const pkg: OfflineRoutePackage = {
      id: `off_${Date.now()}`,
      title,
      savedAt: Date.now(),
      waypoints: waypoints.map((w) => ({ ...w })),
      profile: routingProfile,
      route: activeRoute,
      elevation: activeElevation,
      fuelEstimate,
    };
    setOfflineRoutes((prev) => {
      const deduped = prev.filter((p) => p.title.toLowerCase() !== title.toLowerCase());
      return [pkg, ...deduped].slice(0, 10);
    });
    showToast(`Saved "${title}" for offline access`);
  }, [activeRoute, validWaypoints, waypoints, routingProfile, activeElevation, fuelEstimate, showToast]);

  const handleLoadOfflineRoute = useCallback(
    (pkg: OfflineRoutePackage) => {
      skipNextRouteFetchRef.current = true;
      setWaypoints(pkg.waypoints.map((w) => ({ ...w })));
      setRoutingProfile(pkg.profile);
      setRoutes([pkg.route]);
      setSelectedRouteIndex(0);
      setRoutesError(null);
      setRoutesLoading(false);
      if (pkg.elevation) {
        setElevationByRouteId((prev) => ({ ...prev, [pkg.route.id]: pkg.elevation }));
      }
      setSheetView('directions');
      setMobileSnap('half');
      if (pkg.route.coordinates.length > 0) {
        mapRef.current?.fitCoordinates(pkg.route.coordinates);
      }
      showToast(`Opened offline route: ${pkg.title}`);
    },
    [showToast]
  );

  const handleDeleteOfflineRoute = useCallback(
    (id: string) => {
      const removed = offlineRoutes.find((r) => r.id === id);
      if (!removed) return;
      setOfflineRoutes((prev) => prev.filter((r) => r.id !== id));
      showToast(`Deleted offline route`, {
        onUndo: () => setOfflineRoutes((prev) => [removed, ...prev].slice(0, 10)),
      });
    },
    [offlineRoutes, showToast]
  );

  // Emergency SOS Live Nearby Essentials Finder
  const fetchSosResults = useCallback(
    async (category: SosCategory, tryGps = false) => {
      sosAbortRef.current?.abort();
      const ctrl = new AbortController();
      sosAbortRef.current = ctrl;
      setSosLoading(true);
      try {
        let center = mapRef.current?.getCenter() || mapCenter;
        let usedGps = false;
        if (tryGps) {
          const loc = await resolveCurrentLocation(false);
          if (loc) {
            center = { lat: loc.lat, lng: loc.lng };
            usedGps = true;
            mapRef.current?.flyTo(loc.lat, loc.lng, 14);
          }
        }
        setSosUsingGps(usedGps);
        const span = 0.08;
        const bounds = {
          south: center.lat - span,
          north: center.lat + span,
          west: center.lng - span,
          east: center.lng + span,
        };
        const fetched = await fetchNearbyPois({
          category,
          scope: 'viewport',
          center,
          bounds,
          signal: ctrl.signal,
        });
        if (!ctrl.signal.aborted) {
          setSosPois(fetched);
        }
      } catch (err: any) {
        if (err?.name !== 'AbortError') {
          setSosPois([]);
        }
      } finally {
        if (!ctrl.signal.aborted) setSosLoading(false);
      }
    },
    [mapCenter, resolveCurrentLocation]
  );

  const handleOpenSos = useCallback(() => {
    setSelectedPlace(null);
    setSelectedPoi(null);
    setSelectedHazard(null);
    setSelectedIncident(null);
    setSheetView('sos');
    setMobileSnap('half');
    void fetchSosResults(sosCategory, true);
  }, [fetchSosResults, sosCategory]);

  const handleSelectSosCategory = useCallback(
    (cat: SosCategory) => {
      setSosCategory(cat);
      void fetchSosResults(cat, sosUsingGps);
    },
    [fetchSosResults, sosUsingGps]
  );

  const handleRefreshSosGps = useCallback(() => {
    void fetchSosResults(sosCategory, true);
  }, [fetchSosResults, sosCategory]);

  const handleClearAllLocalData = useCallback(() => {
    const snapshot = {
      savedPlaces,
      recentSearches,
      recentTrips,
      homeWork,
      offlineRoutes,
      dismissedHints,
    };
    setSavedPlaces([]);
    setRecentSearches([]);
    setRecentTrips([]);
    setHomeWork({ home: null, work: null });
    setOfflineRoutes([]);
    setDismissedHints([]);
    showToast('Cleared all local MargPath data', {
      onUndo: () => {
        setSavedPlaces(snapshot.savedPlaces);
        setRecentSearches(snapshot.recentSearches);
        setRecentTrips(snapshot.recentTrips);
        setHomeWork(snapshot.homeWork);
        setOfflineRoutes(snapshot.offlineRoutes);
        setDismissedHints(snapshot.dismissedHints);
      },
    });
  }, [savedPlaces, recentSearches, recentTrips, homeWork, offlineRoutes, dismissedHints, showToast]);

  const handleRouteFromPlace = useCallback(
    (place: { name: string; address: string; lat: number; lng: number }) => {
      setWaypoints((prev) => {
        const copy = [...prev];
        copy[0] = {
          ...copy[0],
          label: place.name,
          address: place.address,
          lat: place.lat,
          lng: place.lng,
        };
        return copy;
      });
      setSheetView('directions');
      setMobileSnap('half');
    },
    []
  );

  const handleAddPlaceAsStop = useCallback(
    (place: { name: string; address: string; lat: number; lng: number }) => {
      setWaypoints((prev) => {
        if (prev[0].lat === null) {
          const c = [...prev];
          c[0] = {
            ...c[0],
            label: place.name,
            address: place.address,
            lat: place.lat,
            lng: place.lng,
          };
          return c;
        }
        if (prev[prev.length - 1].lat === null) {
          const c = [...prev];
          c[c.length - 1] = {
            ...c[c.length - 1],
            label: place.name,
            address: place.address,
            lat: place.lat,
            lng: place.lng,
          };
          return c;
        }
        if (prev.length >= 10) return prev;
        const inserted = makeWaypoint(
          `wp_${Date.now()}`,
          place.name,
          place.lat,
          place.lng,
          place.address
        );
        return [...prev.slice(0, -1), inserted, prev[prev.length - 1]];
      });
      showToast(`Added ${place.name} as stop`);
      setSheetView('directions');
      setMobileSnap('half');
    },
    [showToast]
  );

  const handleWaypointDragEnd = useCallback(async (waypointId: string, lat: number, lng: number) => {
    setWaypoints((prev) =>
      prev.map((w) =>
        w.id === waypointId ? { ...w, lat, lng, label: `${lat.toFixed(4)}, ${lng.toFixed(4)}` } : w
      )
    );
    const rev = await reverseGeocode(lat, lng);
    setWaypoints((prev) =>
      prev.map((w) => (w.id === waypointId ? { ...w, label: rev.name, address: rev.address } : w))
    );
  }, []);

  const handleReshapeRoute = useCallback(
    async (lat: number, lng: number) => {
      if (waypoints.length >= 10) {
        showToast('Maximum 10 stops reached');
        return;
      }
      const viaId = `wp_via_${Date.now()}`;
      setWaypoints((prev) => {
        const via = makeWaypoint(viaId, `${lat.toFixed(4)}, ${lng.toFixed(4)}`, lat, lng);
        return [...prev.slice(0, -1), via, prev[prev.length - 1]];
      });
      showToast('Reshaped route via new road point');
      const rev = await reverseGeocode(lat, lng);
      setWaypoints((prev) =>
        prev.map((w) => (w.id === viaId ? { ...w, label: rev.name, address: rev.address } : w))
      );
    },
    [waypoints.length, showToast]
  );

  const handleOptimizeStops = useCallback(async () => {
    if (validWaypoints.length < 3) return;
    setOptimizingStops(true);
    try {
      const osrmRes = await optimizeTripOrder(
        validWaypoints.map((w) => ({ lat: w.lat, lng: w.lng })),
        routingProfile
      );
      const order =
        osrmRes && osrmRes.order.length === validWaypoints.length
          ? osrmRes.order
          : optimizeWaypointsClient2Opt(validWaypoints);

      const reordered = order.map((idx) => validWaypoints[idx]);
      setWaypoints(reordered);
      showToast(
        osrmRes ? 'Stops reordered via road-network TSP' : 'Stops optimized for shortest distance'
      );
    } finally {
      setOptimizingStops(false);
    }
  }, [validWaypoints, routingProfile, showToast]);

  // WhatsApp-Ready Live ETA & Trip Summary Share (Web Share API + clipboard fallback)
  const handleCopyShareLink = useCallback(async () => {
    const hash = encodeTripShareHash(waypoints, speedConfig, routingProfile);
    if (!hash) {
      showToast('Add at least two stops first');
      return;
    }
    const shareUrl = `${window.location.origin}${window.location.pathname}${hash}`;
    window.history.replaceState(null, '', hash);

    const originName = validWaypoints[0]?.label || 'Origin';
    const destName = validWaypoints[validWaypoints.length - 1]?.label || 'Destination';
    const distPart = activeRoute ? formatDistance(activeRoute.distanceMeters) : '';
    const durPart = activeMetrics
      ? formatDuration(activeMetrics.adjustedDurationSec)
      : activeRoute
      ? formatDuration(activeRoute.defaultDurationSec)
      : '';
    const etaPart = activeMetrics
      ? activeMetrics.arrivalTime.toLocaleTimeString('en-IN', {
          hour: '2-digit',
          minute: '2-digit',
          hour12: true,
        })
      : '';
    const fuelPart = fuelEstimate ? ` · Est. ₹${Math.round(fuelEstimate.totalCostInr)}` : '';
    const summaryText = `MargPath: ${originName} → ${destName}${
      distPart ? `\n${distPart} · ${durPart}${etaPart ? ` (ETA ${etaPart})` : ''}${fuelPart}` : ''
    }\n${shareUrl}`;

    if (typeof navigator !== 'undefined' && 'share' in navigator) {
      try {
        await navigator.share({
          title: `MargPath: ${originName} → ${destName}`,
          text: summaryText,
          url: shareUrl,
        });
        return;
      } catch {
        // user cancelled or unsupported — fall through to clipboard copy
      }
    }

    navigator.clipboard?.writeText(summaryText).catch(() => {});
    showToast('WhatsApp-ready ETA summary & trip link copied');
  }, [
    waypoints,
    validWaypoints,
    activeRoute,
    activeMetrics,
    fuelEstimate,
    speedConfig,
    routingProfile,
    showToast,
  ]);

  const handleExportGpx = useCallback(() => {
    if (!activeRoute) return;
    const gpx = generateGpxXml(activeRoute, waypoints);
    const blob = new Blob([gpx], { type: 'application/gpx+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `margpath-route-${Date.now()}.gpx`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast('Exported GPX track file');
  }, [activeRoute, waypoints, showToast]);

  const handleContextDirection = useCallback(
    async (mode: 'from' | 'stop' | 'to', lat: number, lng: number) => {
      const placeholder = `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
      if (mode === 'from') handleRouteFromPlace({ name: placeholder, address: placeholder, lat, lng });
      else if (mode === 'to')
        handleOpenDirectionsToPlace({ name: placeholder, address: placeholder, lat, lng });
      else handleAddPlaceAsStop({ name: placeholder, address: placeholder, lat, lng });

      const rev = await reverseGeocode(lat, lng);
      setWaypoints((prev) =>
        prev.map((w) =>
          w.lat !== null &&
          w.lng !== null &&
          Math.abs(w.lat - lat) < 0.0001 &&
          Math.abs(w.lng - lng) < 0.0001
            ? { ...w, label: rev.name, address: rev.address }
            : w
        )
      );
    },
    [handleRouteFromPlace, handleOpenDirectionsToPlace, handleAddPlaceAsStop]
  );

  const handleClearAll = useCallback(() => {
    const hadContent =
      routes.length > 0 ||
      Boolean(selectedPlace) ||
      Boolean(activePoiCategory) ||
      Boolean(reachableRange);
    const prevSnapshot = {
      searchQuery,
      customPoiQuery,
      activePoiCategory,
      pois,
      selectedPoi,
      selectedPlace,
      waypoints,
      routes,
      selectedRouteIndex,
      reachableRange,
      sheetView,
    };

    setSearchQuery('');
    setCustomPoiQuery('');
    setActivePoiCategory(null);
    setPois([]);
    setSelectedPoi(null);
    setSelectedPlace(null);
    setSelectedHazard(null);
    setSelectedIncident(null);
    setAlongRoutePois([]);
    setAlongRouteCategory(null);
    setWaypoints([makeWaypoint('wp_origin'), makeWaypoint('wp_dest')]);
    setRoutes([]);
    setSelectedRouteIndex(0);
    setRoutesError(null);
    setHoveredElevation(null);
    setRouteWeather([]);
    setRouteTraffic(null);
    setFocusedStepCoord(null);
    setReachableRange(null);
    setSheetView('closed');

    if (hadContent) {
      showToast('Cleared map selection & route', {
        onUndo: () => {
          skipNextRouteFetchRef.current = prevSnapshot.routes.length > 0;
          setSearchQuery(prevSnapshot.searchQuery);
          setCustomPoiQuery(prevSnapshot.customPoiQuery);
          setActivePoiCategory(prevSnapshot.activePoiCategory);
          setPois(prevSnapshot.pois);
          setSelectedPoi(prevSnapshot.selectedPoi);
          setSelectedPlace(prevSnapshot.selectedPlace);
          setWaypoints(prevSnapshot.waypoints);
          setRoutes(prevSnapshot.routes);
          setSelectedRouteIndex(prevSnapshot.selectedRouteIndex);
          setReachableRange(prevSnapshot.reachableRange);
          setSheetView(prevSnapshot.sheetView);
        },
      });
    }
  }, [
    routes,
    selectedPlace,
    activePoiCategory,
    reachableRange,
    searchQuery,
    customPoiQuery,
    pois,
    selectedPoi,
    waypoints,
    selectedRouteIndex,
    sheetView,
    showToast,
  ]);

  // ============================================================================
  // ALGORITHM LAB EXECUTION & DYNAMIC OBSTACLE REROUTING
  // ============================================================================
  const runSingleAlgo = useCallback(
    (
      algo: AlgorithmType,
      graph = algoGraph,
      sId = algoStartNodeId,
      eId = algoEndNodeId,
      blocked = algoBlockedEdges,
      slow = algoSlowEdges
    ) => {
      const res = runPathfindingAlgorithm(graph, sId, eId, algo, {
        blockedEdges: blocked,
        slowEdges: slow,
      });
      setAlgoSelected(algo);
      setAlgoResult(res);
      setAlgoVisibleEdges(algoAnimSpeed >= 9999 ? res.visitedEdges.length : 0);
      setAlgoAnimPlaying(algoAnimSpeed < 9999);
    },
    [algoGraph, algoStartNodeId, algoEndNodeId, algoBlockedEdges, algoSlowEdges, algoAnimSpeed]
  );

  const runBenchmarkRace = useCallback(
    (blocked = algoBlockedEdges, slow = algoSlowEdges) => {
      const algos: AlgorithmType[] = ['dijkstra', 'astar', 'bi_astar', 'greedy'];
      const results = algos.map((a) =>
        runPathfindingAlgorithm(algoGraph, algoStartNodeId, algoEndNodeId, a, {
          blockedEdges: blocked,
          slowEdges: slow,
        })
      );
      const dijkstraDist = results[0]?.pathDistanceM || 0;
      const enriched = results.map((r) => ({
        ...r,
        optimalityRatio:
          dijkstraDist > 0 && r.pathDistanceM > 0
            ? Number((r.pathDistanceM / dijkstraDist).toFixed(3))
            : 1,
      }));
      setAlgoBenchmarks(enriched);
      const active = enriched.find((r) => r.algorithm === algoSelected) || enriched[1];
      if (active) {
        setAlgoResult(active);
        setAlgoVisibleEdges(algoAnimSpeed >= 9999 ? active.visitedEdges.length : 0);
        setAlgoAnimPlaying(algoAnimSpeed < 9999);
      }
    },
    [
      algoGraph,
      algoStartNodeId,
      algoEndNodeId,
      algoBlockedEdges,
      algoSlowEdges,
      algoSelected,
      algoAnimSpeed,
    ]
  );

  useEffect(() => {
    if (!algoAnimPlaying || !algoResult) return;
    let rafId = 0;
    const stepFrame = () => {
      setAlgoVisibleEdges((prev) => {
        const next = prev + algoAnimSpeed;
        if (next >= algoResult.visitedEdges.length) {
          setAlgoAnimPlaying(false);
          return algoResult.visitedEdges.length;
        }
        return next;
      });
      rafId = requestAnimationFrame(stepFrame);
    };
    rafId = requestAnimationFrame(stepFrame);
    return () => cancelAnimationFrame(rafId);
  }, [algoAnimPlaying, algoResult, algoAnimSpeed]);

  const handleSelectAlgoGraph = useCallback((graph: RoadGraph) => {
    setAlgoGraph(graph);
    setAlgoStartNodeId(graph.defaultStartId);
    setAlgoEndNodeId(graph.defaultEndId);
    setAlgoBlockedEdges(new Set());
    setAlgoSlowEdges(new Set());
    setAlgoPaintMode('none');
    setAlgoResult(null);
    setAlgoBenchmarks([]);
    setAlgoVisibleEdges(0);
    setAlgoAnimPlaying(false);
    setAlgoLiveError(null);
    mapRef.current?.flyTo(graph.center.lat, graph.center.lng, graph.zoom);
  }, []);

  const handleExtractLiveGraph = useCallback(
    async (includeFootways = false) => {
      setAlgoLoadingLive(true);
      setAlgoLiveError(null);
      try {
        const c = mapRef.current?.getCenter() || mapCenter;
        const liveGraph = await fetchLiveRoadGraph(c.lat, c.lng, includeFootways);
        handleSelectAlgoGraph(liveGraph);
        showToast(
          `Loaded ${Object.keys(liveGraph.nodes).length} real ${
            includeFootways ? 'bazaar street' : 'road'
          } junctions`
        );
      } catch (err: any) {
        setAlgoLiveError(err?.message || 'Failed to load live street network');
      } finally {
        setAlgoLoadingLive(false);
      }
    },
    [mapCenter, handleSelectAlgoGraph, showToast]
  );

  const handleExtractMarketGraph = useCallback(
    async (lat: number, lng: number, label: string) => {
      setAlgoLoadingLive(true);
      setAlgoLiveError(null);
      mapRef.current?.flyTo(lat, lng, 16);
      try {
        const liveGraph = await fetchLiveRoadGraph(lat, lng, true);
        handleSelectAlgoGraph(liveGraph);
        showToast(`Loaded real ${label} alley graph (${Object.keys(liveGraph.nodes).length} junctions)`);
      } catch (err: any) {
        setAlgoLiveError(err?.message || `Failed to extract ${label} streets`);
      } finally {
        setAlgoLoadingLive(false);
      }
    },
    [handleSelectAlgoGraph, showToast]
  );

  const handleDropRandomRoadblock = useCallback(() => {
    const currentRes =
      algoResult ||
      runPathfindingAlgorithm(algoGraph, algoStartNodeId, algoEndNodeId, algoSelected, {
        blockedEdges: algoBlockedEdges,
        slowEdges: algoSlowEdges,
      });
    if (!currentRes.found || currentRes.pathNodeIds.length < 3) {
      showToast('No active open path left to block');
      return;
    }
    const midIdx = Math.floor(currentRes.pathNodeIds.length / 2);
    const key = canonicalEdgeKey(
      currentRes.pathNodeIds[midIdx - 1],
      currentRes.pathNodeIds[midIdx]
    );
    const nextBlocked = new Set(algoBlockedEdges);
    nextBlocked.add(key);
    const nextSlow = new Set(algoSlowEdges);
    nextSlow.delete(key);
    setAlgoBlockedEdges(nextBlocked);
    setAlgoSlowEdges(nextSlow);
    runSingleAlgo(algoSelected, algoGraph, algoStartNodeId, algoEndNodeId, nextBlocked, nextSlow);
    if (algoBenchmarks.length > 0) runBenchmarkRace(nextBlocked, nextSlow);
    showToast('Roadblock dropped on active path — rerouting live');
  }, [
    algoResult,
    algoGraph,
    algoStartNodeId,
    algoEndNodeId,
    algoSelected,
    algoBlockedEdges,
    algoSlowEdges,
    algoBenchmarks.length,
    runSingleAlgo,
    runBenchmarkRace,
    showToast,
  ]);

  const handleOpenAlgoLab = useCallback(() => {
    setSheetView('algo_lab');
    setMobileSnap('half');
    mapRef.current?.flyTo(algoGraph.center.lat, algoGraph.center.lng, algoGraph.zoom);
    if (!algoResult) {
      runSingleAlgo(algoSelected, algoGraph, algoStartNodeId, algoEndNodeId);
    }
  }, [algoGraph, algoResult, algoSelected, algoStartNodeId, algoEndNodeId, runSingleAlgo]);

  // Unified Map Click Handler (Ruler, Live Hazard Reporter, Algorithm Lab Painter, or Google-Maps-Style Tap-to-Inspect Place)
  const handleMapClick = useCallback(
    async (lat: number, lng: number) => {
      setContextMenu(null);

      if (measureMode) {
        setMeasurePoints((prev) => [...prev, { lat, lng }]);
        return;
      }

      if (reportHazardMode) {
        try {
          const created = await reportLiveHazard({
            type: reportHazardType,
            lat,
            lng,
            note: reportHazardNote,
          });
          setLiveHazards((prev) => [created, ...prev.filter((p) => p.id !== created.id)]);
          setReportHazardMode(false);
          setReportHazardNote('');
          showToast('Live road hazard broadcast to map');
        } catch (err: any) {
          showToast(err?.message || 'Could not report hazard');
        }
        return;
      }

      if (sheetView === 'algo_lab' && algoPaintMode !== 'none') {
        if (algoPaintMode === 'start' || algoPaintMode === 'end') {
          const nearest = findNearestGraphNode(algoGraph, lat, lng);
          if (nearest) {
            const nextStart = algoPaintMode === 'start' ? nearest : algoStartNodeId;
            const nextEnd = algoPaintMode === 'end' ? nearest : algoEndNodeId;
            setAlgoStartNodeId(nextStart);
            setAlgoEndNodeId(nextEnd);
            setAlgoPaintMode('none');
            runSingleAlgo(algoSelected, algoGraph, nextStart, nextEnd);
          }
          return;
        }

        if (algoPaintMode === 'block' || algoPaintMode === 'slow') {
          const edgeKey = findNearestGraphEdge(algoGraph, lat, lng, 340);
          if (!edgeKey) {
            showToast('Click directly on a street segment in the graph');
            return;
          }
          const nextBlocked = new Set(algoBlockedEdges);
          const nextSlow = new Set(algoSlowEdges);
          if (algoPaintMode === 'block') {
            if (nextBlocked.has(edgeKey)) nextBlocked.delete(edgeKey);
            else {
              nextBlocked.add(edgeKey);
              nextSlow.delete(edgeKey);
            }
          } else {
            if (nextSlow.has(edgeKey)) nextSlow.delete(edgeKey);
            else {
              nextSlow.add(edgeKey);
              nextBlocked.delete(edgeKey);
            }
          }
          setAlgoBlockedEdges(nextBlocked);
          setAlgoSlowEdges(nextSlow);
          runSingleAlgo(
            algoSelected,
            algoGraph,
            algoStartNodeId,
            algoEndNodeId,
            nextBlocked,
            nextSlow
          );
          if (algoBenchmarks.length > 0) runBenchmarkRace(nextBlocked, nextSlow);
          return;
        }
      }

      // Google-Maps-style single tap to drop pin & inspect street + posted speed limit via TomTom Reverse Geocode
      if (!driveSim.active && sheetView !== 'directions' && sheetView !== 'algo_lab') {
        setSelectedPoi(null);
        setSelectedHazard(null);
        setSelectedIncident(null);
        const placeholder: SelectedPlace = {
          id: `pin_${Date.now()}`,
          name: 'Inspecting location…',
          address: `${lat.toFixed(5)}° N, ${lng.toFixed(5)}° E`,
          lat,
          lng,
        };
        setSelectedPlace(placeholder);
        setSheetView('place');
        setMobileSnap('peek');

        const rev = await reverseGeocode(lat, lng);
        setSelectedPlace({
          id: `pin_${lat.toFixed(5)}_${lng.toFixed(5)}`,
          name: rev.name,
          address: rev.address,
          lat: rev.lat,
          lng: rev.lng,
          speedLimitKmh: rev.speedLimitKmh,
          subCategory: 'Dropped Pin',
        });
      }
    },
    [
      measureMode,
      reportHazardMode,
      reportHazardType,
      reportHazardNote,
      sheetView,
      algoPaintMode,
      algoGraph,
      algoStartNodeId,
      algoEndNodeId,
      algoSelected,
      algoBlockedEdges,
      algoSlowEdges,
      algoBenchmarks.length,
      driveSim.active,
      runSingleAlgo,
      runBenchmarkRace,
      showToast,
    ]
  );

  // ============================================================================
  // REAL LIVE GPS NAVIGATION (watchPosition + TOMTOM ROAD SNAP & SPEED LIMIT + AUTO-REROUTE)
  // ============================================================================
  const stopLiveGpsWatcher = useCallback(() => {
    if (gpsWatchIdRef.current !== null && 'geolocation' in navigator) {
      navigator.geolocation.clearWatch(gpsWatchIdRef.current);
      gpsWatchIdRef.current = null;
    }
    offRouteStreakRef.current = 0;
    lastGpsCoordRef.current = null;
    lastRoadContextRef.current = null;
  }, []);

  const handleStartLiveGps = useCallback(() => {
    if (!activeRoute || activeRoute.coordinates.length < 2) return;
    if (!('geolocation' in navigator)) {
      showToast('Device GPS is unavailable in this browser. Use Preview Route instead.');
      return;
    }

    stopLiveGpsWatcher();
    lastSpokenStepRef.current = -1;
    setSheetView('closed');
    setDriveSim({
      active: true,
      mode: 'live_gps',
      paused: false,
      playbackMultiplier: 1,
      progressDistanceM: 0,
      currentCoord: { lat: activeRoute.coordinates[0][0], lng: activeRoute.coordinates[0][1] },
      bearingDeg: 0,
      currentSpeedKmh: 0,
      currentAltitudeM: null,
      currentGradePct: 0,
      activeStepIndex: 0,
      distanceToNextTurnM: activeRoute.steps[0]?.distanceMeters ?? 0,
      voiceEnabled: true,
      autoFollow: true,
      gpsAccuracyM: null,
      offRouteMeters: 0,
      isRerouting: false,
      speedLimitKmh: null,
      snappedRoadName: activeRoute.steps[0]?.roadName || null,
    });

    gpsWatchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const nowTs = Date.now();
        const curCoord: LatLng = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        let speedKmh =
          typeof pos.coords.speed === 'number' &&
          Number.isFinite(pos.coords.speed) &&
          pos.coords.speed >= 0
            ? pos.coords.speed * 3.6
            : 0;
        let heading =
          typeof pos.coords.heading === 'number' && Number.isFinite(pos.coords.heading)
            ? pos.coords.heading
            : 0;

        if (lastGpsCoordRef.current) {
          const movedM = haversineMeters(lastGpsCoordRef.current.coord, curCoord);
          const dtSec = Math.max(0.5, (nowTs - lastGpsCoordRef.current.ts) / 1000);
          if (speedKmh === 0 && movedM > 3) {
            speedKmh = Math.min(160, (movedM / dtSec) * 3.6);
          }
          if (heading === 0 && movedM > 3) {
            heading = calculateBearing(lastGpsCoordRef.current.coord, curCoord);
          }
        }
        lastGpsCoordRef.current = { coord: curCoord, ts: nowTs };

        const proj = projectPointOntoPolyline(curCoord, activeRoute.coordinates);
        const elev = getElevationAtDistance(activeElevation, proj.alongDistanceM);

        let stepIdx = 0;
        for (let i = 0; i < activeRoute.steps.length; i++) {
          if (activeRoute.steps[i].cumulativeDistanceM <= proj.alongDistanceM) {
            stepIdx = i;
          } else {
            break;
          }
        }
        const nextStep = activeRoute.steps[stepIdx + 1];
        const distToTurn = nextStep
          ? Math.max(0, nextStep.cumulativeDistanceM - proj.alongDistanceM)
          : Math.max(0, activeRoute.distanceMeters - proj.alongDistanceM);

        // Throttled TomTom Live Road Snapping & Speed Limit Check (every >= 8s or >= 120m moved)
        const shouldRefreshRoadContext =
          trafficConfigured &&
          (!lastRoadContextRef.current ||
            nowTs - lastRoadContextRef.current.ts >= 8000 ||
            haversineMeters(lastRoadContextRef.current.coord, curCoord) >= 120);

        if (shouldRefreshRoadContext) {
          lastRoadContextRef.current = { coord: curCoord, ts: nowTs };
          fetchLiveRoadContext(curCoord.lat, curCoord.lng).then((ctx) => {
            if (!ctx) return;
            setDriveSim((prev) =>
              prev.active && prev.mode === 'live_gps'
                ? {
                    ...prev,
                    currentCoord: { lat: ctx.snappedLat, lng: ctx.snappedLng },
                    speedLimitKmh: ctx.speedLimitKmh ?? prev.speedLimitKmh,
                    snappedRoadName: ctx.roadName || prev.snappedRoadName,
                  }
                : prev
            );
          });
        }

        // Off-route automatic real rerouting (> 65 m off polyline for 2 consecutive fixes)
        let triggerReroute = false;
        if (proj.distanceMeters > 65 && validWaypoints.length >= 2) {
          offRouteStreakRef.current += 1;
          if (offRouteStreakRef.current >= 2) {
            offRouteStreakRef.current = 0;
            triggerReroute = true;
          }
        } else {
          offRouteStreakRef.current = 0;
        }

        setDriveSim((prev) => {
          if (stepIdx !== lastSpokenStepRef.current && nextStep) {
            if (navPrefs.hapticTurnAlerts && typeof navigator !== 'undefined' && 'vibrate' in navigator) {
              try {
                navigator.vibrate([40, 30, 40]);
              } catch {
                // ignore
              }
            }
            if (prev.voiceEnabled && 'speechSynthesis' in window) {
              lastSpokenStepRef.current = stepIdx;
              try {
                window.speechSynthesis.cancel();
                window.speechSynthesis.speak(new SpeechSynthesisUtterance(nextStep.instruction));
              } catch {
                // ignore
              }
            } else {
              lastSpokenStepRef.current = stepIdx;
            }
          }
          return {
            ...prev,
            currentCoord: curCoord,
            bearingDeg: heading || prev.bearingDeg,
            currentSpeedKmh: speedKmh,
            progressDistanceM: proj.alongDistanceM,
            currentAltitudeM:
              typeof pos.coords.altitude === 'number' && Number.isFinite(pos.coords.altitude)
                ? Math.round(pos.coords.altitude)
                : elev?.elevationM ?? null,
            currentGradePct: elev?.gradePct ?? 0,
            activeStepIndex: stepIdx,
            distanceToNextTurnM: distToTurn,
            gpsAccuracyM: pos.coords.accuracy ?? null,
            offRouteMeters: Math.round(proj.distanceMeters),
            isRerouting: triggerReroute ? true : prev.isRerouting,
          };
        });

        if (triggerReroute) {
          const destWp = validWaypoints[validWaypoints.length - 1];
          fetchRoutes(
            [curCoord, { lat: destWp.lat, lng: destWp.lng }],
            routingProfile,
            undefined,
            false,
            routePreferences
          )
            .then((newRoutes) => {
              if (newRoutes.length > 0) {
                setRoutes(newRoutes);
                setSelectedRouteIndex(0);
              }
            })
            .catch(() => {})
            .finally(() => {
              setDriveSim((prev) => ({ ...prev, isRerouting: false }));
            });
        }
      },
      () => {
        showToast('GPS permission denied or signal lost. Switch to Preview Route to inspect turns.');
        stopLiveGpsWatcher();
        setDriveSim((prev) => ({ ...prev, active: false, mode: 'idle' }));
        setSheetView('directions');
      },
      { enableHighAccuracy: true, maximumAge: 2000, timeout: 12000 }
    );
  }, [
    activeRoute,
    activeElevation,
    validWaypoints,
    routingProfile,
    routePreferences,
    trafficConfigured,
    stopLiveGpsWatcher,
    showToast,
  ]);

  useEffect(() => () => stopLiveGpsWatcher(), [stopLiveGpsWatcher]);

  // Dry-Run Route Preview Loop (also queries TomTom posted speed limit at start point!)
  const handleStartPreviewDrive = useCallback(() => {
    if (!activeRoute || activeRoute.coordinates.length < 2) return;
    stopLiveGpsWatcher();
    const startPt = interpolateAlongPolyline(activeRoute.coordinates, 0);
    const elev = getElevationAtDistance(activeElevation, 0);
    const firstStepDist = activeRoute.steps[0]?.distanceMeters ?? 0;
    lastSpokenStepRef.current = -1;

    setSheetView('closed');
    setDriveSim({
      active: true,
      mode: 'preview',
      paused: false,
      playbackMultiplier: 5,
      progressDistanceM: 0,
      currentCoord: startPt.coord,
      bearingDeg: startPt.bearingDeg,
      currentSpeedKmh: speedConfig.baseSpeedKmh,
      currentAltitudeM: elev?.elevationM ?? null,
      currentGradePct: elev?.gradePct ?? 0,
      activeStepIndex: 0,
      distanceToNextTurnM: firstStepDist,
      voiceEnabled: false,
      autoFollow: true,
      gpsAccuracyM: null,
      offRouteMeters: 0,
      isRerouting: false,
      speedLimitKmh: null,
      snappedRoadName: activeRoute.steps[0]?.roadName || null,
    });
    mapRef.current?.flyTo(startPt.coord.lat, startPt.coord.lng, 16);

    if (trafficConfigured) {
      fetchLiveRoadContext(startPt.coord.lat, startPt.coord.lng).then((ctx) => {
        if (!ctx) return;
        setDriveSim((prev) =>
          prev.active && prev.mode === 'preview'
            ? {
                ...prev,
                speedLimitKmh: ctx.speedLimitKmh ?? null,
                snappedRoadName: ctx.roadName || prev.snappedRoadName,
              }
            : prev
        );
      });
    }
  }, [activeRoute, activeElevation, speedConfig.baseSpeedKmh, trafficConfigured, stopLiveGpsWatcher]);

  useEffect(() => {
    if (!driveSim.active || driveSim.mode !== 'preview' || driveSim.paused || !activeRoute) return;

    let rafId = 0;
    let lastTs = performance.now();

    const tick = (now: number) => {
      const dtSec = Math.min(0.15, (now - lastTs) / 1000);
      lastTs = now;

      setDriveSim((prev) => {
        if (!prev.active || prev.mode !== 'preview' || prev.paused) return prev;
        const elevInfo = getElevationAtDistance(activeElevation, prev.progressDistanceM);
        const gradePct = elevInfo?.gradePct ?? 0;
        const liveSpeedKmh = computeEffectiveSegmentSpeedKmh(
          speedConfig.baseSpeedKmh,
          gradePct,
          speedConfig
        );

        const simDistanceDeltaM = (liveSpeedKmh / 3.6) * dtSec * prev.playbackMultiplier * 3;
        const nextDistM = Math.min(
          activeRoute.distanceMeters,
          prev.progressDistanceM + simDistanceDeltaM
        );
        const interp = interpolateAlongPolyline(activeRoute.coordinates, nextDistM);

        let stepIdx = 0;
        for (let i = 0; i < activeRoute.steps.length; i++) {
          if (activeRoute.steps[i].cumulativeDistanceM <= nextDistM) stepIdx = i;
          else break;
        }
        const nextStep = activeRoute.steps[stepIdx + 1];
        const distToTurn = nextStep
          ? Math.max(0, nextStep.cumulativeDistanceM - nextDistM)
          : Math.max(0, activeRoute.distanceMeters - nextDistM);

        if (
          prev.voiceEnabled &&
          stepIdx !== lastSpokenStepRef.current &&
          nextStep &&
          typeof window !== 'undefined' &&
          'speechSynthesis' in window
        ) {
          lastSpokenStepRef.current = stepIdx;
          try {
            window.speechSynthesis.cancel();
            const utter = new SpeechSynthesisUtterance(nextStep.instruction);
            utter.rate = 1.05;
            window.speechSynthesis.speak(utter);
          } catch {
            // ignore
          }
        }

        const reachedEnd = nextDistM >= activeRoute.distanceMeters - 5;

        return {
          ...prev,
          progressDistanceM: nextDistM,
          currentCoord: interp.coord,
          bearingDeg: interp.bearingDeg,
          currentSpeedKmh: liveSpeedKmh,
          currentAltitudeM: elevInfo?.elevationM ?? null,
          currentGradePct: gradePct,
          activeStepIndex: stepIdx,
          distanceToNextTurnM: distToTurn,
          snappedRoadName: activeRoute.steps[stepIdx]?.roadName || prev.snappedRoadName,
          paused: reachedEnd ? true : prev.paused,
        };
      });

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [driveSim.active, driveSim.mode, driveSim.paused, activeRoute, activeElevation, speedConfig]);

  // Geolocation Locate Me
  const handleLocateMe = useCallback(() => {
    if (!('geolocation' in navigator)) {
      showToast('Browser geolocation is unavailable here.');
      return;
    }
    showToast('Locating your GPS position…');
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const { latitude, longitude } = pos.coords;
        mapRef.current?.flyTo(latitude, longitude, 15);
        const rev = await reverseGeocode(latitude, longitude);
        setSelectedPlace({
          id: `gps_${Date.now()}`,
          name: rev.name,
          address: rev.address,
          lat: latitude,
          lng: longitude,
          speedLimitKmh: rev.speedLimitKmh,
          subCategory: 'Your GPS Location',
        });
        setSheetView('place');
        setMobileSnap('peek');
      },
      () => {
        showToast('Location permission denied — search or pick a city from Menu.');
      },
      { enableHighAccuracy: true, timeout: 7000 }
    );
  }, [showToast]);

  // Global Keyboard Shortcuts (/, D, E, L, M, ?, Esc) for desktop & tablet power users
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const isTyping =
        Boolean(target) &&
        (target!.tagName === 'INPUT' ||
          target!.tagName === 'TEXTAREA' ||
          target!.tagName === 'SELECT' ||
          target!.isContentEditable);

      if (e.key === 'Escape') {
        if (shortcutsOpen) {
          setShortcutsOpen(false);
          return;
        }
        if (contextMenu) {
          setContextMenu(null);
          return;
        }
        if (measureMode) {
          setMeasureMode(false);
          setMeasurePoints([]);
          return;
        }
        if (reportHazardMode) {
          setReportHazardMode(false);
          return;
        }
        if (sheetView !== 'closed') {
          setSheetView('closed');
          setSelectedHazard(null);
          setSelectedIncident(null);
        }
        return;
      }

      if (isTyping || driveSim.active) return;

      if (e.key === '/') {
        e.preventDefault();
        if (sheetView === 'directions') {
          setSheetView('closed');
        }
        setTimeout(() => searchInputRef.current?.focus(), 0);
      } else if (e.key === 'd' || e.key === 'D') {
        e.preventDefault();
        handleOpenDirectionsBlank();
      } else if (e.key === 'e' || e.key === 'E') {
        e.preventDefault();
        handleOpenSos();
      } else if (e.key === 'l' || e.key === 'L') {
        e.preventDefault();
        setMapLayer((prev) => (prev === 'night' ? 'daylight' : 'night'));
      } else if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        setReportHazardMode(false);
        setMeasureMode((m) => {
          if (m) setMeasurePoints([]);
          return !m;
        });
      } else if (e.key === '?') {
        e.preventDefault();
        setShortcutsOpen((v) => !v);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    shortcutsOpen,
    contextMenu,
    measureMode,
    reportHazardMode,
    sheetView,
    driveSim.active,
    handleOpenDirectionsBlank,
    handleOpenSos,
  ]);

  const driveRemainingDistM = activeRoute
    ? Math.max(0, activeRoute.distanceMeters - driveSim.progressDistanceM)
    : 0;
  const driveRemainingSec =
    activeMetrics && activeRoute && activeRoute.distanceMeters > 0
      ? (driveRemainingDistM / activeRoute.distanceMeters) * activeMetrics.adjustedDurationSec
      : 0;

  // Combine viewport POIs with SOS essentials or along-route stops
  const visibleMapPois = useMemo(() => {
    if (sheetView === 'sos' && sosPois.length > 0) {
      return sosPois;
    }
    if (sheetView === 'directions' && alongRoutePois.length > 0) {
      return alongRoutePois;
    }
    return pois;
  }, [sheetView, sosPois, alongRoutePois, pois]);

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#FAF8F4] dark:bg-[#0F111A]">
      {/* Full-Bleed Interactive Map Canvas */}
      <MapViewport
        ref={mapRef}
        mapLayer={mapLayer}
        isDark={isDark}
        sheetView={sheetView}
        trafficOverlayEnabled={trafficOverlayEnabled}
        trafficConfigured={trafficConfigured}
        incidentsEnabled={incidentsEnabled}
        viewportIncidents={viewportIncidents}
        reachableRange={reachableRange}
        routeColorMode={routeColorMode}
        routeTraffic={routeTraffic}
        activeElevation={activeElevation}
        waypoints={waypoints}
        routes={routes}
        selectedRouteIndex={selectedRouteIndex}
        routeDurationsSec={routeDurationsSec}
        focusedStepCoord={focusedStepCoord}
        pois={visibleMapPois}
        selectedPoi={selectedPoi}
        explorePin={
          selectedPlace && !selectedPoi && routes.length === 0
            ? {
                lat: selectedPlace.lat,
                lng: selectedPlace.lng,
                name: selectedPlace.name,
              }
            : null
        }
        hoveredElevation={hoveredElevation}
        liveHazards={liveHazards}
        measureMode={measureMode}
        measurePoints={measurePoints}
        reportHazardMode={reportHazardMode}
        activeGraph={algoGraph}
        algoStartNodeId={algoStartNodeId}
        algoEndNodeId={algoEndNodeId}
        algoResult={algoResult}
        algoVisibleEdges={algoVisibleEdges}
        algoPaintMode={algoPaintMode}
        algoBlockedEdges={algoBlockedEdges}
        algoSlowEdges={algoSlowEdges}
        driveSim={driveSim}
        onSelectRoute={setSelectedRouteIndex}
        onWaypointDragEnd={handleWaypointDragEnd}
        onReshapeRoute={handleReshapeRoute}
        onSelectPoi={handleSelectPoi}
        onSelectHazard={(hz) => {
          setSelectedHazard(hz);
          setSelectedIncident(null);
          setSelectedPlace(null);
          setSelectedPoi(null);
          setSheetView('place');
          setMobileSnap('half');
        }}
        onSelectIncident={(inc) => {
          setSelectedIncident(inc);
          setSelectedHazard(null);
          setSelectedPlace(null);
          setSelectedPoi(null);
          setSheetView('place');
          setMobileSnap('half');
        }}
        onContextMenu={setContextMenu}
        onMapClick={handleMapClick}
        onMapMoveEnd={handleMapMoveEnd}
      />

      {/* V4 Floating Search Command Bar (English/Hindi Voice, Home/Work, Emergency SOS, Recent Trips) */}
      <FloatingSearchBar
        query={searchQuery}
        mapCenter={mapCenter}
        recentSearches={recentSearches}
        recentTrips={recentTrips}
        homeWork={homeWork}
        voiceLang={navPrefs.voiceLang}
        searchInputRef={searchInputRef}
        hidden={driveSim.active || sheetView === 'directions'}
        sheetOpen={sheetView !== 'closed'}
        onQueryChange={setSearchQuery}
        onSelectResult={handleSelectSearchPlace}
        onSubmitFreeSearch={handleSubmitFreeSearch}
        onOpenDirections={handleOpenDirectionsBlank}
        onOpenMenu={() => {
          setEditingHomeWork(null);
          setSheetView((prev) => (prev === 'menu' ? 'closed' : 'menu'));
          setMobileSnap('half');
        }}
        onOpenSos={handleOpenSos}
        onRouteHomeWork={handleRouteHomeWork}
        onOpenSetHomeWork={(kind) => {
          setEditingHomeWork(kind);
          setSheetView('menu');
          setMobileSnap('half');
        }}
        onReplayRecentTrip={handleReplayRecentTrip}
        onChangeVoiceLang={(lang) => setNavPrefs((prev) => ({ ...prev, voiceLang: lang }))}
        onClearAll={handleClearAll}
      />

      {/* Single-Row Discovery Category Strip (Desktop beside search bar, Mobile/Tablet right below) */}
      <TopCategoryBar
        activeCategory={activePoiCategory}
        loading={poisLoading}
        areaStale={poiViewportStale}
        mapZoom={mapZoom}
        hidden={
          driveSim.active ||
          sheetView === 'directions' ||
          sheetView === 'algo_lab' ||
          sheetView === 'sos'
        }
        onSelectCategory={handleSelectPoiCategory}
        onSearchThisArea={() => {
          triggerPoiSearch(activePoiCategory || 'all_shops', customPoiQuery);
        }}
      />

      {/* Adaptive Contextual Sheet (Desktop 400px / Tablet 360px / Mobile 3-Snap Swipeable Bottom Drawer) */}
      <ContextualSheet
        sheetView={sheetView}
        mobileSnap={mobileSnap}
        isDark={isDark}
        mapCenter={mapCenter}
        hidden={driveSim.active}
        selectedPlace={selectedPlace}
        evAvailability={evAvailability}
        evAvailabilityLoading={evAvailabilityLoading}
        isSelectedPlaceSaved={isSelectedPlaceSaved}
        reachableRange={reachableRange}
        reachableLoading={reachableLoading}
        selectedHazard={selectedHazard}
        selectedIncident={selectedIncident}
        activePoiCategory={activePoiCategory}
        pois={pois}
        poisLoading={poisLoading}
        customPoiQuery={customPoiQuery}
        waypoints={waypoints}
        routes={routes}
        selectedRouteIndex={selectedRouteIndex}
        routesLoading={routesLoading}
        routesError={routesError}
        routingProfile={routingProfile}
        routePreferences={routePreferences}
        routeColorMode={routeColorMode}
        routeMetricsList={routeMetricsList}
        activeMetrics={activeMetrics}
        activeElevation={activeElevation}
        routeWeather={routeWeather}
        weatherLoading={weatherLoading}
        routeTraffic={routeTraffic}
        trafficLoading={trafficLoading}
        routeHazardsNearby={routeHazardsNearby}
        speedConfig={speedConfig}
        fuelConfig={fuelConfig}
        fuelEstimate={fuelEstimate}
        optimizingStops={optimizingStops}
        alongRoutePois={alongRoutePois}
        alongRouteCategory={alongRouteCategory}
        alongRouteLoading={alongRouteLoading}
        savedPlaces={savedPlaces}
        homeWork={homeWork}
        editingHomeWork={editingHomeWork}
        offlineRoutes={offlineRoutes}
        navPrefs={navPrefs}
        dismissedHints={dismissedHints}
        locatingWaypointId={locatingWaypointId}
        sosCategory={sosCategory}
        sosPois={sosPois}
        sosLoading={sosLoading}
        sosUsingGps={sosUsingGps}
        activeGraph={algoGraph}
        selectedAlgo={algoSelected}
        algoStartNodeId={algoStartNodeId}
        algoEndNodeId={algoEndNodeId}
        algoPaintMode={algoPaintMode}
        algoBlockedCount={algoBlockedEdges.size}
        algoSlowCount={algoSlowEdges.size}
        algoResult={algoResult}
        algoBenchmarks={algoBenchmarks}
        algoAnimPlaying={algoAnimPlaying}
        algoAnimSpeed={algoAnimSpeed}
        algoVisibleEdges={algoVisibleEdges}
        loadingLiveGraph={algoLoadingLive}
        liveGraphError={algoLiveError}
        onCloseSheet={() => {
          setSheetView('closed');
          setEditingHomeWork(null);
          setSelectedHazard(null);
          setSelectedIncident(null);
        }}
        onChangeMobileSnap={setMobileSnap}
        onToggleTheme={() =>
          setMapLayer((prev) => (prev === 'night' ? 'daylight' : 'night'))
        }
        onOpenDirectionsFromPlace={handleOpenDirectionsToPlace}
        onToggleSavePlace={handleToggleSavePlace}
        onTriggerReachableRangeFromPlace={(place, mins) =>
          handleTriggerReachableRange(mins, {
            lat: place.lat,
            lng: place.lng,
            label: place.name,
          })
        }
        onRefreshEvAvailability={loadEvAvailability}
        onSharePlace={(place) => {
          const text = `${place.name} (${place.lat.toFixed(5)}, ${place.lng.toFixed(5)})`;
          navigator.clipboard?.writeText(text).catch(() => {});
          showToast('Place location copied to clipboard');
        }}
        onSelectPoi={handleSelectPoi}
        onSearchCustomPoi={handleSubmitFreeSearch}
        onVoteHazard={async (id, action) => {
          await voteLiveHazard(id, action);
          showToast(action === 'confirm' ? 'Confirmed road hazard' : 'Marked hazard cleared');
        }}
        onClearHazardSelection={() => {
          setSelectedHazard(null);
          setSelectedIncident(null);
          setSheetView('closed');
        }}
        onChangeWaypointText={(id, text) =>
          setWaypoints((prev) =>
            prev.map((w) => (w.id === id ? { ...w, label: text, lat: null, lng: null } : w))
          )
        }
        onSelectWaypointPlace={(id, place) => {
          pushRecentSearch(place);
          setWaypoints((prev) =>
            prev.map((w) =>
              w.id === id
                ? {
                    ...w,
                    label: place.name,
                    address: place.address,
                    lat: place.lat,
                    lng: place.lng,
                  }
                : w
            )
          );
        }}
        onUseCurrentLocationForWaypoint={(id) => {
          void handleUseCurrentLocationForWaypoint(id, false, false);
        }}
        onReorderWaypoints={handleReorderWaypoints}
        onAddWaypoint={() =>
          setWaypoints((prev) => {
            if (prev.length >= 10) return prev;
            const newStop = makeWaypoint(`wp_${Date.now()}`);
            return [...prev.slice(0, -1), newStop, prev[prev.length - 1]];
          })
        }
        onRemoveWaypoint={(id) => {
          const prevWps = waypoints;
          if (prevWps.length <= 2) return;
          const removed = prevWps.find((w) => w.id === id);
          setWaypoints((prev) => prev.filter((w) => w.id !== id));
          if (removed) {
            showToast(`Removed stop${removed.label ? `: ${removed.label}` : ''}`, {
              onUndo: () => setWaypoints(prevWps),
            });
          }
        }}
        onSwapWaypoints={() => setWaypoints((prev) => [...prev].reverse())}
        onOptimizeStopOrder={handleOptimizeStops}
        onRetryRoutes={() => setRouteRetryNonce((n) => n + 1)}
        onSelectRoute={setSelectedRouteIndex}
        onChangeRoutingProfile={(prof) => {
          setRoutingProfile(prof);
          if (prof === 'foot') {
            setSpeedConfig((prev) => ({
              ...prev,
              vehiclePreset: 'walk',
              baseSpeedKmh: VEHICLE_PRESETS.walk.defaultSpeedKmh,
            }));
          } else if (prof === 'cycling') {
            setSpeedConfig((prev) => ({
              ...prev,
              vehiclePreset: 'cycle',
              baseSpeedKmh: VEHICLE_PRESETS.cycle.defaultSpeedKmh,
            }));
          } else if (speedConfig.vehiclePreset === 'walk' || speedConfig.vehiclePreset === 'cycle') {
            setSpeedConfig((prev) => ({
              ...prev,
              vehiclePreset: 'car',
              baseSpeedKmh: VEHICLE_PRESETS.car.defaultSpeedKmh,
            }));
          }
        }}
        onChangeRoutePreferences={(patch) =>
          setRoutePreferences((prev) => ({ ...prev, ...patch }))
        }
        onFindMoreStreetPaths={() => {
          setDiversePathBoost((n) => n + 1);
          showToast('Probing parallel bazaar & street corridors…');
        }}
        onChangeRouteColorMode={setRouteColorMode}
        onStartLiveGps={handleStartLiveGps}
        onStartPreview={handleStartPreviewDrive}
        onShareTripLink={() => {
          void handleCopyShareLink();
        }}
        onSaveRouteOffline={handleSaveRouteOffline}
        onExportGpx={handleExportGpx}
        onFetchAlongRouteCategory={handleFetchAlongRouteCategory}
        onAddPoiAsStop={(poi) =>
          handleAddPlaceAsStop({
            name: poi.name,
            address: poi.tags.address || `${poi.lat.toFixed(4)}, ${poi.lng.toFixed(4)}`,
            lat: poi.lat,
            lng: poi.lng,
          })
        }
        onChangeVehiclePreset={(presetId: VehiclePresetId) => {
          const p = VEHICLE_PRESETS[presetId];
          setRoutingProfile(p.osrmProfile);
          setSpeedConfig((prev) => ({
            ...prev,
            vehiclePreset: presetId,
            baseSpeedKmh: p.defaultSpeedKmh,
          }));
          setFuelConfig((prev) => ({
            ...prev,
            fuelType: p.defaultFuelType,
            mileageKmPerUnit: p.defaultMileageKmPerUnit,
            pricePerUnitInr: FUEL_PRICE_DEFAULTS_INR[p.defaultFuelType],
          }));
        }}
        onChangeSpeedConfig={(patch) => setSpeedConfig((prev) => ({ ...prev, ...patch }))}
        onChangeFuelConfig={(patch) => setFuelConfig((prev) => ({ ...prev, ...patch }))}
        onFocusStep={(lat, lng) => {
          setFocusedStepCoord({ lat, lng });
          mapRef.current?.flyTo(lat, lng, 17);
        }}
        onHoverElevation={setHoveredElevation}
        onOpenSos={handleOpenSos}
        onSelectSosCategory={handleSelectSosCategory}
        onRefreshSosGps={handleRefreshSosGps}
        onNavigateSosPoi={(poi) =>
          handleOpenDirectionsToPlace({
            name: poi.name,
            address: poi.tags.address,
            lat: poi.lat,
            lng: poi.lng,
          })
        }
        onOpenShortcuts={() => setShortcutsOpen(true)}
        onSetEditingHomeWork={setEditingHomeWork}
        onSaveHomeWorkPlace={handleSaveHomeWorkPlace}
        onSaveHomeWorkFromGps={handleSaveHomeWorkFromGps}
        onRouteHomeWork={handleRouteHomeWork}
        onUpdateNavPrefs={(patch) => setNavPrefs((prev) => ({ ...prev, ...patch }))}
        onLoadOfflineRoute={handleLoadOfflineRoute}
        onDeleteOfflineRoute={handleDeleteOfflineRoute}
        onDismissHint={(hint) =>
          setDismissedHints((prev) => (prev.includes(hint) ? prev : [...prev, hint]))
        }
        onResetHints={() => {
          setDismissedHints([]);
          showToast('Helpful feature tips restored');
        }}
        onClearAllLocalData={handleClearAllLocalData}
        onJumpCity={handleJumpCity}
        onLoadSampleRoute={handleLoadSampleRoute}
        onRemoveSavedPlace={(id) => {
          const removed = savedPlaces.find((p) => p.id === id);
          if (!removed) return;
          setSavedPlaces((prev) => prev.filter((p) => p.id !== id));
          showToast(`Removed ${removed.name}`, {
            onUndo: () => setSavedPlaces((prev) => [removed, ...prev]),
          });
        }}
        onOpenAlgoLab={handleOpenAlgoLab}
        onSelectGraph={handleSelectAlgoGraph}
        onExtractLiveGraph={handleExtractLiveGraph}
        onExtractMarketGraph={handleExtractMarketGraph}
        onSelectAlgo={setAlgoSelected}
        onSetAlgoPaintMode={setAlgoPaintMode}
        onDropRandomRoadblock={handleDropRandomRoadblock}
        onClearAlgoObstacles={() => {
          const emptyB = new Set<string>();
          const emptyS = new Set<string>();
          setAlgoBlockedEdges(emptyB);
          setAlgoSlowEdges(emptyS);
          runSingleAlgo(algoSelected, algoGraph, algoStartNodeId, algoEndNodeId, emptyB, emptyS);
          if (algoBenchmarks.length > 0) runBenchmarkRace(emptyB, emptyS);
        }}
        onRandomizeAlgoNodes={() => {
          const ids = Object.keys(algoGraph.nodes);
          if (ids.length < 2) return;
          const s = ids[Math.floor(Math.random() * ids.length)];
          let e = ids[Math.floor(Math.random() * ids.length)];
          if (e === s) e = ids[(ids.indexOf(s) + Math.floor(ids.length / 2)) % ids.length];
          setAlgoStartNodeId(s);
          setAlgoEndNodeId(e);
          runSingleAlgo(algoSelected, algoGraph, s, e);
        }}
        onRunSingleAlgo={(algo) => runSingleAlgo(algo)}
        onRunBenchmarkRace={() => runBenchmarkRace()}
        onToggleAlgoAnimPlay={() => setAlgoAnimPlaying((p) => !p)}
        onResetAlgoAnim={() => {
          setAlgoVisibleEdges(0);
          setAlgoAnimPlaying(true);
        }}
        onChangeAlgoAnimSpeed={(spd) => {
          setAlgoAnimSpeed(spd);
          if (spd >= 9999 && algoResult) {
            setAlgoVisibleEdges(algoResult.visitedEdges.length);
            setAlgoAnimPlaying(false);
          }
        }}
      />

      {/* Live GPS Navigation / Route Preview HUD */}
      {driveSim.active && activeRoute && (
        <DriveHud
          driveSim={driveSim}
          route={activeRoute}
          remainingDistanceM={driveRemainingDistM}
          remainingDurationSec={driveRemainingSec}
          onTogglePause={() => setDriveSim((prev) => ({ ...prev, paused: !prev.paused }))}
          onChangeMultiplier={(m) =>
            setDriveSim((prev) => ({ ...prev, playbackMultiplier: m }))
          }
          onToggleVoice={() =>
            setDriveSim((prev) => ({ ...prev, voiceEnabled: !prev.voiceEnabled }))
          }
          onToggleFollow={() =>
            setDriveSim((prev) => ({ ...prev, autoFollow: !prev.autoFollow }))
          }
          onStop={() => {
            stopLiveGpsWatcher();
            if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
              window.speechSynthesis.cancel();
            }
            setDriveSim((prev) => ({ ...prev, active: false, mode: 'idle', isRerouting: false }));
            setSheetView('directions');
            setMobileSnap('half');
            if (activeRoute.coordinates.length > 0) {
              mapRef.current?.fitCoordinates(activeRoute.coordinates);
            }
          }}
        />
      )}

      {/* Calm Bottom-Right Corner Stack (Layers & Tools Popover, Locate Me, Desktop Zoom) */}
      <MapControls
        mapLayer={mapLayer}
        trafficOverlayEnabled={trafficOverlayEnabled}
        trafficConfigured={trafficConfigured}
        incidentsEnabled={incidentsEnabled}
        incidentCount={viewportIncidents.length}
        measureMode={measureMode}
        measureTotalMeters={measureTotalMeters}
        measurePointCount={measurePoints.length}
        reportHazardMode={reportHazardMode}
        reportHazardType={reportHazardType}
        reportHazardNote={reportHazardNote}
        reachableRange={reachableRange}
        reachableLoading={reachableLoading}
        mobileSheetOpen={sheetView !== 'closed'}
        hidden={driveSim.active}
        onChangeLayer={setMapLayer}
        onToggleTrafficOverlay={() => setTrafficOverlayEnabled((v) => !v)}
        onToggleIncidents={() => setIncidentsEnabled((v) => !v)}
        onToggleMeasureMode={() => {
          setReportHazardMode(false);
          setMeasureMode((m) => {
            if (m) setMeasurePoints([]);
            return !m;
          });
        }}
        onUndoMeasurePoint={() => setMeasurePoints((pts) => pts.slice(0, -1))}
        onClearMeasure={() => {
          const prevPts = measurePoints;
          if (prevPts.length === 0) return;
          setMeasurePoints([]);
          showToast('Cleared measurement ruler', {
            onUndo: () => setMeasurePoints(prevPts),
          });
        }}
        onToggleReportHazardMode={() => {
          setMeasureMode(false);
          setMeasurePoints([]);
          setReportHazardMode((v) => !v);
        }}
        onChangeReportHazardType={setReportHazardType}
        onChangeReportHazardNote={setReportHazardNote}
        onTriggerReachableRange={(mins) => handleTriggerReachableRange(mins)}
        onClearReachableRange={() => {
          const prevRange = reachableRange;
          setReachableRange(null);
          if (prevRange) {
            showToast('Cleared reachable area', {
              onUndo: () => setReachableRange(prevRange),
            });
          }
        }}
        onOpenAlgoLab={handleOpenAlgoLab}
        onZoomIn={() => mapRef.current?.zoomIn()}
        onZoomOut={() => mapRef.current?.zoomOut()}
        onLocateMe={handleLocateMe}
      />

      {/* Right-Click Context Menu */}
      <ContextMenu
        menu={contextMenu}
        onClose={() => setContextMenu(null)}
        onDirectionsFrom={(lat, lng) => handleContextDirection('from', lat, lng)}
        onAddStop={(lat, lng) => handleContextDirection('stop', lat, lng)}
        onDirectionsTo={(lat, lng) => handleContextDirection('to', lat, lng)}
        onReachableRange={(lat, lng) =>
          handleTriggerReachableRange(15, {
            lat,
            lng,
            label: `${lat.toFixed(3)}, ${lng.toFixed(3)}`,
          })
        }
        onFindNearbyFuel={(lat, lng) => {
          mapRef.current?.flyTo(lat, lng, 16);
          setTimeout(() => handleSelectPoiCategory('all_shops'), 350);
        }}
        onCopyCoords={(lat, lng) => {
          const text = `${lat.toFixed(6)}, ${lng.toFixed(6)}`;
          navigator.clipboard?.writeText(text).catch(() => {});
          showToast(`Copied coordinates: ${text}`);
        }}
      />

      {/* Global Keyboard Shortcuts Guide (?) */}
      <KeyboardShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />

      {/* PWA Offline Network Status Indicator */}
      <OfflineIndicator />

      {/* Actionable 5s Undo Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl bg-[#1C1917] dark:bg-[#F5F3EE] text-[#FAF8F4] dark:text-[#0F111A] text-xs font-semibold shadow-[0_10px_28px_rgba(28,25,23,0.28)] flex items-center gap-3 max-w-[92vw]"
        >
          <span className="truncate">{toast.message}</span>
          {toast.onUndo && (
            <button
              type="button"
              onClick={() => {
                const fn = toast.onUndo;
                setToast(null);
                fn?.();
              }}
              className="px-2 py-0.5 rounded-md bg-[#6366F1] dark:bg-[#3730A3] text-white text-[11px] font-bold hover:opacity-90 cursor-pointer shrink-0"
            >
              {toast.undoLabel || 'Undo'}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
