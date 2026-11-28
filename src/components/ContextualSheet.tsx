import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownUp,
  ArrowUpDown,
  Bike,
  Bookmark,
  Briefcase,
  Car,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock,
  CloudRain,
  Columns2,
  Compass,
  Download,
  ExternalLink,
  Footprints,
  Fuel,
  GitBranch,
  Globe,
  GripVertical,
  Home,
  Keyboard,
  Leaf,
  Lightbulb,
  Loader2,
  LocateFixed,
  Moon,
  Mountain,
  Navigation,
  Phone,
  Play,
  Plus,
  RefreshCw,
  Route,
  Save,
  Search,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Store,
  Sun,
  ThumbsUp,
  Trash2,
  Vibrate,
  WifiOff,
  X,
  Zap,
} from 'lucide-react';
import {
  AdjustedRouteMetrics,
  AlgoPaintMode,
  AlgorithmRunResult,
  AlgorithmType,
  CityPreset,
  ContextualHintId,
  ElevationSample,
  ElevationSummary,
  EvStationAvailability,
  FuelCostConfig,
  FuelTripEstimate,
  GeocodeResult,
  HomeWorkConfig,
  LatLng,
  LiveHazardReport,
  MobileSheetSnap,
  OfflineRoutePackage,
  OsrmProfile,
  PoiCategory,
  PointOfInterest,
  ReachableRangeResult,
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
  UserNavPreferences,
  VehiclePresetId,
  Waypoint,
} from '../types/map';
import {
  FUEL_PRICE_DEFAULTS_INR,
  HAZARD_META,
  INDIA_CITY_PRESETS,
  POI_CATEGORIES,
  SAMPLE_ROUTES,
  VEHICLE_PRESETS,
  VEHICLE_PRESET_LIST,
} from '../data/presets';
import { formatDistance, formatDuration } from '../utils/physics';
import { PlaceAutocompleteInput } from './PlaceAutocompleteInput';
import { AlgorithmLabPanel } from './AlgorithmLabPanel';
import { EmergencySosView } from './EmergencySosView';
import { RouteCompareGrid } from './RouteCompareGrid';
import { PWAInstallButton } from './PWAInstallButton';

interface ContextualSheetProps {
  sheetView: SheetView;
  mobileSnap: MobileSheetSnap;
  isDark: boolean;
  mapCenter: LatLng;
  hidden?: boolean;
  // Place details view
  selectedPlace: SelectedPlace | null;
  evAvailability: EvStationAvailability | null;
  evAvailabilityLoading: boolean;
  isSelectedPlaceSaved: boolean;
  reachableRange: ReachableRangeResult | null;
  reachableLoading: boolean;
  // Selected Hazard or Traffic Incident
  selectedHazard: LiveHazardReport | null;
  selectedIncident: TrafficIncident | null;
  // Search Results / POI list
  activePoiCategory: PoiCategory | null;
  pois: PointOfInterest[];
  poisLoading: boolean;
  customPoiQuery: string;
  // Directions & Routes
  waypoints: Waypoint[];
  routes: RouteOption[];
  selectedRouteIndex: number;
  routesLoading: boolean;
  routesError: string | null;
  routingProfile: OsrmProfile;
  routePreferences: RoutePreferences;
  routeColorMode: RouteColorMode;
  routeMetricsList: (AdjustedRouteMetrics | null)[];
  activeMetrics: AdjustedRouteMetrics | null;
  activeElevation: ElevationSummary | null;
  routeWeather: RouteWeatherPoint[];
  weatherLoading: boolean;
  routeTraffic: RouteTrafficSummary | null;
  trafficLoading: boolean;
  routeHazardsNearby: LiveHazardReport[];
  speedConfig: SpeedPhysicsConfig;
  fuelConfig: FuelCostConfig;
  fuelEstimate: FuelTripEstimate | null;
  optimizingStops: boolean;
  alongRoutePois: PointOfInterest[];
  alongRouteCategory: PoiCategory | null;
  alongRouteLoading: boolean;
  // Saved Places, Home/Work, Offline Routes & V4 Preferences
  savedPlaces: SavedPlace[];
  homeWork: HomeWorkConfig;
  editingHomeWork: 'home' | 'work' | null;
  offlineRoutes: OfflineRoutePackage[];
  navPrefs: UserNavPreferences;
  dismissedHints: ContextualHintId[];
  locatingWaypointId: string | null;
  // Emergency SOS
  sosCategory: SosCategory;
  sosPois: PointOfInterest[];
  sosLoading: boolean;
  sosUsingGps: boolean;
  // Algorithm Lab
  activeGraph: RoadGraph;
  selectedAlgo: AlgorithmType;
  algoStartNodeId: string;
  algoEndNodeId: string;
  algoPaintMode: AlgoPaintMode;
  algoBlockedCount: number;
  algoSlowCount: number;
  algoResult: AlgorithmRunResult | null;
  algoBenchmarks: AlgorithmRunResult[];
  algoAnimPlaying: boolean;
  algoAnimSpeed: number;
  algoVisibleEdges: number;
  loadingLiveGraph: boolean;
  liveGraphError: string | null;
  // Callbacks
  onCloseSheet: () => void;
  onChangeMobileSnap: (snap: MobileSheetSnap) => void;
  onToggleTheme: () => void;
  onOpenDirectionsFromPlace: (place: { name: string; address?: string; lat: number; lng: number }) => void;
  onToggleSavePlace: (place: { name: string; address: string; lat: number; lng: number }) => void;
  onTriggerReachableRangeFromPlace: (place: SelectedPlace, mins: 15 | 30 | 60) => void;
  onRefreshEvAvailability: (chargingAvailabilityId: string) => void;
  onSharePlace: (place: SelectedPlace) => void;
  onSelectPoi: (poi: PointOfInterest) => void;
  onSearchCustomPoi: (text: string) => void;
  onVoteHazard: (id: string, action: 'confirm' | 'clear') => void;
  onClearHazardSelection: () => void;
  // Directions callbacks
  onChangeWaypointText: (id: string, text: string) => void;
  onSelectWaypointPlace: (id: string, place: GeocodeResult) => void;
  onUseCurrentLocationForWaypoint: (id: string) => void;
  onReorderWaypoints: (fromIndex: number, toIndex: number) => void;
  onAddWaypoint: () => void;
  onRemoveWaypoint: (id: string) => void;
  onSwapWaypoints: () => void;
  onOptimizeStopOrder: () => void;
  onRetryRoutes: () => void;
  onSelectRoute: (index: number) => void;
  onChangeRoutingProfile: (profile: OsrmProfile) => void;
  onChangeRoutePreferences: (prefs: Partial<RoutePreferences>) => void;
  onFindMoreStreetPaths: () => void;
  onChangeRouteColorMode: (mode: RouteColorMode) => void;
  onStartLiveGps: () => void;
  onStartPreview: () => void;
  onShareTripLink: () => void;
  onSaveRouteOffline: () => void;
  onExportGpx: () => void;
  onFetchAlongRouteCategory: (cat: PoiCategory) => void;
  onAddPoiAsStop: (poi: PointOfInterest) => void;
  onChangeVehiclePreset: (preset: VehiclePresetId) => void;
  onChangeSpeedConfig: (patch: Partial<SpeedPhysicsConfig>) => void;
  onChangeFuelConfig: (patch: Partial<FuelCostConfig>) => void;
  onFocusStep: (lat: number, lng: number) => void;
  onHoverElevation: (sample: ElevationSample | null) => void;
  // V4 SOS, Menu, Home/Work, Offline & Preferences callbacks
  onOpenSos: () => void;
  onSelectSosCategory: (cat: SosCategory) => void;
  onRefreshSosGps: () => void;
  onNavigateSosPoi: (poi: PointOfInterest) => void;
  onOpenShortcuts: () => void;
  onSetEditingHomeWork: (kind: 'home' | 'work' | null) => void;
  onSaveHomeWorkPlace: (kind: 'home' | 'work', place: { name: string; address: string; lat: number; lng: number }) => void;
  onSaveHomeWorkFromGps: (kind: 'home' | 'work') => void;
  onRouteHomeWork: (kind: 'home' | 'work') => void;
  onUpdateNavPrefs: (patch: Partial<UserNavPreferences>) => void;
  onLoadOfflineRoute: (pkg: OfflineRoutePackage) => void;
  onDeleteOfflineRoute: (id: string) => void;
  onDismissHint: (hint: ContextualHintId) => void;
  onResetHints: () => void;
  onClearAllLocalData: () => void;
  // Menu callbacks
  onJumpCity: (city: CityPreset) => void;
  onLoadSampleRoute: (sample: SampleRoutePreset) => void;
  onRemoveSavedPlace: (id: string) => void;
  onOpenAlgoLab: () => void;
  // Algorithm Lab callbacks
  onSelectGraph: (g: RoadGraph) => void;
  onExtractLiveGraph: (includeFootways?: boolean) => void;
  onExtractMarketGraph: (lat: number, lng: number, label: string) => void;
  onSelectAlgo: (algo: AlgorithmType) => void;
  onSetAlgoPaintMode: (mode: AlgoPaintMode) => void;
  onDropRandomRoadblock: () => void;
  onClearAlgoObstacles: () => void;
  onRandomizeAlgoNodes: () => void;
  onRunSingleAlgo: (algo: AlgorithmType) => void;
  onRunBenchmarkRace: () => void;
  onToggleAlgoAnimPlay: () => void;
  onResetAlgoAnim: () => void;
  onChangeAlgoAnimSpeed: (speed: number) => void;
}

const ALONG_ROUTE_CHIPS: { id: PoiCategory; label: string }[] = [
  { id: 'ev_charging', label: 'EV Chargers' },
  { id: 'fuel', label: 'Petrol' },
  { id: 'restaurant', label: 'Food & Dhabas' },
  { id: 'pharmacy', label: 'Pharmacy' },
  { id: 'atm', label: 'ATM' },
];

export const ContextualSheet: React.FC<ContextualSheetProps> = ({
  sheetView,
  mobileSnap,
  isDark,
  mapCenter,
  hidden = false,
  selectedPlace,
  evAvailability,
  evAvailabilityLoading,
  isSelectedPlaceSaved,
  reachableRange,
  reachableLoading,
  selectedHazard,
  selectedIncident,
  activePoiCategory,
  pois,
  poisLoading,
  customPoiQuery,
  waypoints,
  routes,
  selectedRouteIndex,
  routesLoading,
  routesError,
  routingProfile,
  routePreferences,
  routeColorMode,
  routeMetricsList,
  activeMetrics,
  activeElevation,
  routeWeather,
  weatherLoading,
  routeTraffic,
  trafficLoading,
  routeHazardsNearby,
  speedConfig,
  fuelConfig,
  fuelEstimate,
  optimizingStops,
  alongRoutePois,
  alongRouteCategory,
  alongRouteLoading,
  savedPlaces,
  homeWork,
  editingHomeWork,
  offlineRoutes,
  navPrefs,
  dismissedHints,
  locatingWaypointId,
  sosCategory,
  sosPois,
  sosLoading,
  sosUsingGps,
  activeGraph,
  selectedAlgo,
  algoStartNodeId,
  algoEndNodeId,
  algoPaintMode,
  algoBlockedCount,
  algoSlowCount,
  algoResult,
  algoBenchmarks,
  algoAnimPlaying,
  algoAnimSpeed,
  algoVisibleEdges,
  loadingLiveGraph,
  liveGraphError,
  onCloseSheet,
  onChangeMobileSnap,
  onToggleTheme,
  onOpenDirectionsFromPlace,
  onToggleSavePlace,
  onTriggerReachableRangeFromPlace,
  onRefreshEvAvailability,
  onSharePlace,
  onSelectPoi,
  onSearchCustomPoi,
  onVoteHazard,
  onClearHazardSelection,
  onChangeWaypointText,
  onSelectWaypointPlace,
  onUseCurrentLocationForWaypoint,
  onReorderWaypoints,
  onAddWaypoint,
  onRemoveWaypoint,
  onSwapWaypoints,
  onOptimizeStopOrder,
  onRetryRoutes,
  onSelectRoute,
  onChangeRoutingProfile,
  onChangeRoutePreferences,
  onFindMoreStreetPaths,
  onChangeRouteColorMode,
  onStartLiveGps,
  onStartPreview,
  onShareTripLink,
  onSaveRouteOffline,
  onExportGpx,
  onFetchAlongRouteCategory,
  onAddPoiAsStop,
  onChangeVehiclePreset,
  onChangeSpeedConfig,
  onChangeFuelConfig,
  onFocusStep,
  onHoverElevation,
  onOpenSos,
  onSelectSosCategory,
  onRefreshSosGps,
  onNavigateSosPoi,
  onOpenShortcuts,
  onSetEditingHomeWork,
  onSaveHomeWorkPlace,
  onSaveHomeWorkFromGps,
  onRouteHomeWork,
  onUpdateNavPrefs,
  onLoadOfflineRoute,
  onDeleteOfflineRoute,
  onDismissHint,
  onResetHints,
  onClearAllLocalData,
  onJumpCity,
  onLoadSampleRoute,
  onRemoveSavedPlace,
  onOpenAlgoLab,
  onSelectGraph,
  onExtractLiveGraph,
  onExtractMarketGraph,
  onSelectAlgo,
  onSetAlgoPaintMode,
  onDropRandomRoadblock,
  onClearAlgoObstacles,
  onRandomizeAlgoNodes,
  onRunSingleAlgo,
  onRunBenchmarkRace,
  onToggleAlgoAnimPlay,
  onResetAlgoAnim,
  onChangeAlgoAnimSpeed,
}) => {
  // Contextual Progressive Disclosure accordions inside Directions (collapsed by default!)
  const [openDrawer, setOpenDrawer] = useState<
    'none' | 'stops' | 'weather' | 'cost' | 'steps'
  >('none');
  const [listFilter, setListFilter] = useState('');
  const [departPickerOpen, setDepartPickerOpen] = useState(false);
  const [compareMode, setCompareMode] = useState(false);
  const [draggedWpIdx, setDraggedWpIdx] = useState<number | null>(null);
  const [dragOverWpIdx, setDragOverWpIdx] = useState<number | null>(null);
  const [homeWorkQuery, setHomeWorkQuery] = useState('');

  // Swipe gesture state for mobile bottom sheet grab handle
  const swipeStartRef = useRef<{ y: number; ts: number } | null>(null);
  const swipedRef = useRef(false);

  const toggleDrawer = (key: 'stops' | 'weather' | 'cost' | 'steps') => {
    setOpenDrawer((prev) => (prev === key ? 'none' : key));
  };

  const activeRoute = routes[selectedRouteIndex] || null;
  const isHintVisible = (id: ContextualHintId) => !dismissedHints.includes(id);

  const formatLocalDatetime = (d: Date) => {
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
      d.getHours()
    )}:${pad(d.getMinutes())}:00`;
  };

  const applyDepartPreset = (preset: 'in_30' | 'tomorrow_8am' | 'tomorrow_6pm') => {
    const d = new Date();
    if (preset === 'in_30') {
      d.setMinutes(d.getMinutes() + 30);
    } else if (preset === 'tomorrow_8am') {
      d.setDate(d.getDate() + 1);
      d.setHours(8, 0, 0, 0);
    } else {
      d.setDate(d.getDate() + 1);
      d.setHours(18, 0, 0, 0);
    }
    onChangeRoutePreferences({ departAt: formatLocalDatetime(d) });
  };

  const filteredPois = useMemo(() => {
    const q = listFilter.trim().toLowerCase();
    if (!q) return pois;
    return pois.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        (p.subCategory || '').toLowerCase().includes(q) ||
        (p.tags.address || '').toLowerCase().includes(q)
    );
  }, [pois, listFilter]);

  const weatherWarning = useMemo(
    () => routeWeather.find((w) => w.severity === 'warning') || null,
    [routeWeather]
  );

  // Build inline SVG elevation path inside the Steps & Elevation accordion
  const elevSvg = useMemo(() => {
    if (!activeElevation || activeElevation.samples.length < 2) return null;
    const samples = activeElevation.samples;
    const w = 320;
    const h = 76;
    const minE = activeElevation.minElevationM;
    const maxE = Math.max(minE + 10, activeElevation.maxElevationM);
    const maxD = Math.max(1, samples[samples.length - 1].distanceM);
    const pts = samples.map((s) => {
      const x = (s.distanceM / maxD) * w;
      const y = h - 6 - ((s.elevationM - minE) / (maxE - minE)) * (h - 14);
      return { x, y, sample: s };
    });
    const linePath = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
    const areaPath = `${linePath} L${w},${h} L0,${h} Z`;
    return { w, h, linePath, areaPath, pts };
  }, [activeElevation]);

  if (hidden || sheetView === 'closed') return null;

  const cycleMobileSnap = () => {
    if (swipedRef.current) {
      swipedRef.current = false;
      return;
    }
    const next: MobileSheetSnap =
      mobileSnap === 'peek' ? 'half' : mobileSnap === 'half' ? 'full' : 'peek';
    onChangeMobileSnap(next);
  };

  const handleSwipeStart = (clientY: number) => {
    swipeStartRef.current = { y: clientY, ts: Date.now() };
    swipedRef.current = false;
  };

  const handleSwipeEnd = (clientY: number) => {
    if (!swipeStartRef.current) return;
    const deltaY = clientY - swipeStartRef.current.y;
    const dtMs = Math.max(1, Date.now() - swipeStartRef.current.ts);
    const velocity = Math.abs(deltaY) / dtMs;
    swipeStartRef.current = null;

    if (Math.abs(deltaY) < 24 && velocity < 0.35) return;
    swipedRef.current = true;
    if (deltaY < 0) {
      // Swiped up -> expand
      onChangeMobileSnap(mobileSnap === 'peek' ? 'half' : 'full');
    } else {
      // Swiped down -> collapse
      if (mobileSnap === 'full') onChangeMobileSnap('half');
      else if (mobileSnap === 'half') onChangeMobileSnap('peek');
      else onCloseSheet();
    }
  };

  const mobileHeightClass =
    mobileSnap === 'peek'
      ? 'h-[164px]'
      : mobileSnap === 'half'
      ? 'h-[54vh]'
      : 'h-[86vh]';

  const sheetTitle =
    sheetView === 'place'
      ? selectedPlace?.name || 'Place details'
      : sheetView === 'search_results'
      ? customPoiQuery
        ? `Results for "${customPoiQuery}"`
        : POI_CATEGORIES.find((c) => c.id === activePoiCategory)?.label || 'Nearby places'
      : sheetView === 'directions'
      ? 'Directions'
      : sheetView === 'sos'
      ? 'Emergency SOS'
      : sheetView === 'algo_lab'
      ? 'Shortest-Path Lab'
      : 'MargPath';

  const validWaypointsCount = waypoints.filter((w) => w.lat !== null && w.lng !== null).length;

  return (
    <aside
      aria-label={sheetTitle}
      className={`fixed z-30 left-0 right-0 bottom-0 md:left-3 md:right-auto md:top-[126px] xl:top-[76px] md:bottom-4 md:w-[360px] xl:w-[400px] md:h-auto ${mobileHeightClass} flex flex-col bg-[#FFFFFF]/97 dark:bg-[#161926]/97 backdrop-blur-md border-t md:border border-[#1C1917]/10 dark:border-[#F5F3EE]/12 rounded-t-3xl md:rounded-2xl shadow-[0_-8px_30px_rgba(28,25,23,0.16)] md:shadow-[0_12px_36px_rgba(28,25,23,0.14)] dark:shadow-[0_12px_36px_rgba(0,0,0,0.55)] overflow-hidden transition-[height] duration-200 ease-out`}
    >
      {/* Mobile 3-Snap Swipeable Grab Handle */}
      <button
        type="button"
        onClick={cycleMobileSnap}
        onTouchStart={(e) => handleSwipeStart(e.touches[0].clientY)}
        onTouchEnd={(e) => handleSwipeEnd(e.changedTouches[0].clientY)}
        onPointerDown={(e) => {
          if (e.pointerType === 'mouse') handleSwipeStart(e.clientY);
        }}
        onPointerUp={(e) => {
          if (e.pointerType === 'mouse') handleSwipeEnd(e.clientY);
        }}
        aria-label="Swipe or tap to resize panel"
        className="md:hidden w-full pt-2.5 pb-2 flex flex-col items-center justify-center shrink-0 cursor-grab active:cursor-grabbing touch-none"
      >
        <span className="w-11 h-1.5 rounded-full bg-[#D6D3D1] dark:bg-[#3F4562]" />
      </button>

      {/* Clean Contextual Sheet Header */}
      <div className="px-4 py-2.5 md:pt-3.5 border-b border-[#1C1917]/8 dark:border-[#F5F3EE]/8 flex items-center justify-between gap-2 shrink-0">
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-base font-semibold text-[#1C1917] dark:text-[#F5F3EE] truncate">
            {sheetTitle}
          </h2>
          {sheetView === 'search_results' && !poisLoading && (
            <div className="text-xs text-[#57534E] dark:text-[#9CA3AF]">
              {filteredPois.length} real place{filteredPois.length === 1 ? '' : 's'} in view
            </div>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={cycleMobileSnap}
            className="md:hidden min-w-[36px] min-h-[36px] flex items-center justify-center rounded-xl text-[#57534E] dark:text-[#9CA3AF] hover:bg-[#F2EFE9] dark:hover:bg-[#222638] cursor-pointer"
            aria-label={mobileSnap === 'full' ? 'Collapse sheet' : 'Expand sheet'}
          >
            {mobileSnap === 'full' ? (
              <ChevronDown className="w-4 h-4" />
            ) : (
              <ChevronUp className="w-4 h-4" />
            )}
          </button>
          <button
            type="button"
            onClick={onCloseSheet}
            aria-label="Close panel"
            className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-xl text-[#57534E] dark:text-[#9CA3AF] hover:text-[#1C1917] dark:hover:text-white hover:bg-[#F2EFE9] dark:hover:bg-[#222638] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Scrollable Sheet Body */}
      <div className="flex-1 overflow-y-auto custom-scroll px-4 py-3.5 space-y-4">
        {/* Live Selected Incident or Crowd Hazard Inline Card (if user tapped an incident pin) */}
        {selectedIncident && (
          <div className="pb-3 border-b border-[#1C1917]/8 dark:border-[#F5F3EE]/8 space-y-1.5">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#DC2626] dark:text-[#F87171]">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{selectedIncident.description}</span>
              </div>
              <button
                type="button"
                onClick={onClearHazardSelection}
                className="text-[#78716C] hover:text-[#1C1917] dark:hover:text-white cursor-pointer"
                aria-label="Dismiss incident"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="text-xs text-[#57534E] dark:text-[#9CA3AF]">
              {selectedIncident.roadName}
              {selectedIncident.delaySeconds > 0 && (
                <>
                  <span aria-hidden="true"> · </span>
                  <span className="font-mono tabular-nums text-[#DC2626] dark:text-[#F87171]">
                    +{Math.round(selectedIncident.delaySeconds / 60)} min delay
                  </span>
                </>
              )}
            </div>
          </div>
        )}

        {selectedHazard && (
          <div className="pb-3 border-b border-[#1C1917]/8 dark:border-[#F5F3EE]/8 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-xs font-semibold text-[#D97706] flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>{HAZARD_META[selectedHazard.type].label}</span>
                </div>
                {selectedHazard.note && (
                  <p className="text-xs text-[#57534E] dark:text-[#9CA3AF] mt-0.5">
                    {selectedHazard.note}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={onClearHazardSelection}
                className="text-[#78716C] hover:text-[#1C1917] dark:hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onVoteHazard(selectedHazard.id, 'confirm')}
                className="px-3 py-1.5 rounded-lg bg-[#F2EFE9] dark:bg-[#222638] text-xs font-medium text-[#1C1917] dark:text-[#F5F3EE] flex items-center gap-1.5 cursor-pointer"
              >
                <ThumbsUp className="w-3.5 h-3.5 text-[#15803D]" />
                <span>Still there ({selectedHazard.confirmations})</span>
              </button>
              <button
                type="button"
                onClick={() => onVoteHazard(selectedHazard.id, 'clear')}
                className="px-3 py-1.5 rounded-lg bg-[#F2EFE9] dark:bg-[#222638] text-xs font-medium text-[#57534E] dark:text-[#9CA3AF] hover:text-[#DC2626] cursor-pointer"
              >
                Cleared
              </button>
            </div>
          </div>
        )}

        {/* ============================================================ */}
        {/* VIEW 1: RICH PLACE DETAILS (TomTom + EV Availability + Reach) */}
        {/* ============================================================ */}
        {sheetView === 'place' && selectedPlace && (
          <div className="space-y-4">
            <div>
              {/* Clean Unboxed Metadata Line (Zero-Pill Discipline) */}
              <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-[#57534E] dark:text-[#9CA3AF]">
                {selectedPlace.subCategory && (
                  <span className="capitalize font-medium text-[#1C1917] dark:text-[#D6D3D1]">
                    {selectedPlace.subCategory}
                  </span>
                )}
                {selectedPlace.distanceMeters !== undefined && (
                  <>
                    {selectedPlace.subCategory && <span aria-hidden="true">·</span>}
                    <span className="font-mono tabular-nums">
                      {formatDistance(selectedPlace.distanceMeters)}
                    </span>
                  </>
                )}
                {selectedPlace.openingHours && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span
                      className={
                        selectedPlace.openNow
                          ? 'text-[#15803D] dark:text-[#4ADE80] font-medium'
                          : ''
                      }
                    >
                      {selectedPlace.openingHours}
                    </span>
                  </>
                )}
                {selectedPlace.speedLimitKmh && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {selectedPlace.speedLimitKmh} km/h road
                    </span>
                  </>
                )}
              </div>

              <p className="text-xs text-[#57534E] dark:text-[#9CA3AF] mt-1.5 leading-relaxed">
                {selectedPlace.address}
              </p>
            </div>

            {/* Dominant Primary CTA + Secondary Action Row */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onOpenDirectionsFromPlace(selectedPlace)}
                className="flex-1 min-h-[44px] px-4 rounded-xl bg-[#3730A3] hover:bg-[#312E81] dark:bg-[#6366F1] dark:hover:bg-[#4F46E5] text-white text-sm font-semibold flex items-center justify-center gap-2 shadow-xs transition-colors cursor-pointer"
              >
                <Navigation className="w-4 h-4" />
                <span>Directions</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  onToggleSavePlace({
                    name: selectedPlace.name,
                    address: selectedPlace.address,
                    lat: selectedPlace.lat,
                    lng: selectedPlace.lng,
                  })
                }
                aria-label={isSelectedPlaceSaved ? 'Remove saved place' : 'Save place'}
                className={`min-w-[44px] min-h-[44px] px-3 rounded-xl border text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                  isSelectedPlaceSaved
                    ? 'border-[#D97706] bg-[#FEF3C7]/60 dark:bg-[#D97706]/20 text-[#92400E] dark:text-[#FCD34D]'
                    : 'border-[#1C1917]/12 dark:border-[#F5F3EE]/12 text-[#1C1917] dark:text-[#F5F3EE] hover:bg-[#FAF8F4] dark:hover:bg-[#1F2336]'
                }`}
              >
                <Bookmark className="w-4 h-4" />
                <span className="hidden sm:inline">{isSelectedPlaceSaved ? 'Saved' : 'Save'}</span>
              </button>

              <button
                type="button"
                onClick={() => onSharePlace(selectedPlace)}
                aria-label="Share place link"
                className="min-w-[44px] min-h-[44px] rounded-xl border border-[#1C1917]/12 dark:border-[#F5F3EE]/12 text-[#1C1917] dark:text-[#F5F3EE] hover:bg-[#FAF8F4] dark:hover:bg-[#1F2336] flex items-center justify-center cursor-pointer"
              >
                <Share2 className="w-4 h-4" />
              </button>
            </div>

            {/* Live TomTom EV Charging Station Availability Block */}
            {(selectedPlace.chargingAvailabilityId || selectedPlace.fuelTypes) && (
              <div className="pt-3 border-t border-[#1C1917]/8 dark:border-[#F5F3EE]/8 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-display font-semibold text-[#1C1917] dark:text-[#F5F3EE] flex items-center gap-1.5">
                    <Zap className="w-4 h-4 text-[#0D9488] dark:text-[#2DD4BF]" />
                    <span>Live EV Charging Status</span>
                  </span>
                  {selectedPlace.chargingAvailabilityId && (
                    <button
                      type="button"
                      onClick={() => onRefreshEvAvailability(selectedPlace.chargingAvailabilityId!)}
                      className="text-xs font-medium text-[#3730A3] dark:text-[#818CF8] hover:underline cursor-pointer"
                    >
                      Refresh
                    </button>
                  )}
                </div>

                {evAvailabilityLoading ? (
                  <div className="flex items-center gap-2 text-xs text-[#57534E] dark:text-[#9CA3AF]">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0D9488]" />
                    <span>Checking live plug availability…</span>
                  </div>
                ) : evAvailability && evAvailability.connectors.length > 0 ? (
                  <div className="space-y-1.5">
                    <div className="text-xs font-mono tabular-nums text-[#0D9488] dark:text-[#2DD4BF] font-semibold">
                      {evAvailability.totalAvailable} of {evAvailability.totalPlugs} plugs available now
                    </div>
                    <div className="divide-y divide-[#1C1917]/6 dark:divide-[#F5F3EE]/6">
                      {evAvailability.connectors.map((c, idx) => (
                        <div
                          key={`${c.type}_${idx}`}
                          className="py-1.5 flex items-center justify-between text-xs"
                        >
                          <span className="text-[#1C1917] dark:text-[#F5F3EE]">
                            {c.type}
                            {c.powerKw ? ` · ${c.powerKw} kW` : ''}
                          </span>
                          <span className="font-mono tabular-nums text-[#57534E] dark:text-[#9CA3AF]">
                            {c.available}/{c.total} free
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="text-xs text-[#57534E] dark:text-[#9CA3AF]">
                    {selectedPlace.fuelTypes || 'Connectors listed on station'}
                  </div>
                )}
              </div>
            )}

            {/* Live TomTom Reachable Range (15 / 30 / 60 min Isochrone) */}
            <div className="pt-3 border-t border-[#1C1917]/8 dark:border-[#F5F3EE]/8 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-display font-semibold text-[#1C1917] dark:text-[#F5F3EE] flex items-center gap-1.5">
                  <Compass className="w-4 h-4 text-[#3730A3] dark:text-[#818CF8]" />
                  <span>How far can I reach from here?</span>
                </span>
                {reachableLoading && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#3730A3] dark:text-[#818CF8]" />
                )}
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {([15, 30, 60] as const).map((mins) => {
                  const active =
                    reachableRange?.timeBudgetMinutes === mins &&
                    Math.abs(reachableRange.center.lat - selectedPlace.lat) < 0.001;
                  return (
                    <button
                      key={mins}
                      type="button"
                      disabled={reachableLoading}
                      onClick={() => onTriggerReachableRangeFromPlace(selectedPlace, mins)}
                      className={`min-h-[38px] rounded-xl text-xs font-mono tabular-nums font-semibold transition-colors cursor-pointer border ${
                        active
                          ? 'bg-[#3730A3] dark:bg-[#6366F1] text-white border-transparent'
                          : 'bg-[#FAF8F4] dark:bg-[#1F2336] text-[#1C1917] dark:text-[#F5F3EE] border-[#1C1917]/8 dark:border-[#F5F3EE]/10 hover:bg-[#F2EFE9] dark:hover:bg-[#262B42]'
                      }`}
                    >
                      {mins} min
                    </button>
                  );
                })}
              </div>
              {isHintVisible('reachable_area') && (
                <div className="flex items-start justify-between gap-2 px-2.5 py-2 rounded-xl bg-[#FAF8F4] dark:bg-[#1D2133] border border-[#1C1917]/6 dark:border-[#F5F3EE]/8 text-[11px] text-[#57534E] dark:text-[#A1A1AA]">
                  <span className="flex items-start gap-1.5">
                    <Lightbulb className="w-3.5 h-3.5 text-[#D97706] shrink-0 mt-0.5" />
                    <span>Tap 15–60 min to draw your real live-traffic reachable zone on the map.</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => onDismissHint('reachable_area')}
                    aria-label="Dismiss tip"
                    className="text-[#78716C] hover:text-[#1C1917] dark:hover:text-white shrink-0 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              )}
            </div>

            {/* Contact & Rich Details */}
            {(selectedPlace.phone || selectedPlace.website || selectedPlace.brand || selectedPlace.elevation) && (
              <div className="pt-3 border-t border-[#1C1917]/8 dark:border-[#F5F3EE]/8 space-y-2 text-xs">
                {selectedPlace.phone && (
                  <a
                    href={`tel:${selectedPlace.phone.replace(/[^\d+]/g, '')}`}
                    className="flex items-center gap-2.5 text-[#1C1917] dark:text-[#F5F3EE] hover:text-[#3730A3] dark:hover:text-[#818CF8]"
                  >
                    <Phone className="w-4 h-4 text-[#78716C] shrink-0" />
                    <span className="font-mono tabular-nums">{selectedPlace.phone}</span>
                  </a>
                )}
                {selectedPlace.website && (
                  <a
                    href={selectedPlace.website}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="flex items-center gap-2.5 text-[#3730A3] dark:text-[#818CF8] hover:underline truncate"
                  >
                    <Globe className="w-4 h-4 shrink-0" />
                    <span className="truncate">{selectedPlace.website.replace(/^https?:\/\//, '')}</span>
                    <ExternalLink className="w-3 h-3 shrink-0" />
                  </a>
                )}
                <div className="text-[11px] font-mono tabular-nums text-[#78716C] dark:text-[#9CA3AF]">
                  {selectedPlace.lat.toFixed(5)}° N · {selectedPlace.lng.toFixed(5)}° E
                  {selectedPlace.elevation ? ` · ${selectedPlace.elevation}` : ''}
                </div>
              </div>
            )}
          </div>
        )}

        {/* ============================================================ */}
        {/* VIEW 2: SEARCH & CATEGORY RESULTS LIST                       */}
        {/* ============================================================ */}
        {sheetView === 'search_results' && (
          <div className="space-y-3">
            {/* Inline quick filter or refine search */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (listFilter.trim().length >= 2) {
                  onSearchCustomPoi(listFilter.trim());
                }
              }}
              className="flex items-center gap-2"
            >
              <div className="flex-1 flex items-center gap-2 px-3 py-2 rounded-xl bg-[#FAF8F4] dark:bg-[#1F2336] border border-[#1C1917]/10 dark:border-[#F5F3EE]/12">
                <Search className="w-3.5 h-3.5 text-[#78716C] shrink-0" />
                <input
                  type="text"
                  value={listFilter}
                  onChange={(e) => setListFilter(e.target.value)}
                  placeholder="Filter list or search e.g. bakery, Tata EV…"
                  className="w-full bg-transparent text-xs text-[#1C1917] dark:text-[#F5F3EE] placeholder:text-[#78716C] outline-none"
                />
                {listFilter && (
                  <button
                    type="button"
                    onClick={() => setListFilter('')}
                    className="text-[#78716C] hover:text-[#1C1917] dark:hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </form>

            {poisLoading ? (
              <div className="py-8 flex flex-col items-center justify-center gap-2 text-xs text-[#57534E] dark:text-[#9CA3AF]">
                <Loader2 className="w-5 h-5 animate-spin text-[#3730A3] dark:text-[#818CF8]" />
                <span>Searching live TomTom & street shops…</span>
              </div>
            ) : filteredPois.length === 0 ? (
              <div className="py-6 text-center space-y-2">
                <p className="text-xs text-[#57534E] dark:text-[#9CA3AF]">
                  No places matched in this viewport. Zoom into a town or try another search term.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[#1C1917]/8 dark:divide-[#F5F3EE]/8 -mx-1">
                {filteredPois.map((poi) => (
                  <div
                    key={poi.id}
                    className="py-2.5 px-1 flex items-start justify-between gap-2.5 hover:bg-[#FAF8F4] dark:hover:bg-[#1F2336]/70 rounded-xl transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => onSelectPoi(poi)}
                      className="flex-1 min-w-0 text-left cursor-pointer"
                    >
                      <div className="text-sm font-medium text-[#1C1917] dark:text-[#F5F3EE] truncate">
                        {poi.name}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-1.5 text-xs text-[#57534E] dark:text-[#9CA3AF] mt-0.5">
                        {poi.subCategory && <span className="capitalize">{poi.subCategory}</span>}
                        {poi.distanceMeters !== undefined && (
                          <>
                            {poi.subCategory && <span aria-hidden="true">·</span>}
                            <span className="font-mono tabular-nums">
                              {formatDistance(poi.distanceMeters)}
                            </span>
                          </>
                        )}
                        {poi.tags.openingHours && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span
                              className={
                                poi.tags.openNow
                                  ? 'text-[#15803D] dark:text-[#4ADE80] font-medium'
                                  : ''
                              }
                            >
                              {poi.tags.openingHours}
                            </span>
                          </>
                        )}
                      </div>
                      {poi.tags.address && (
                        <div className="text-[11px] text-[#78716C] dark:text-[#9CA3AF] truncate mt-0.5">
                          {poi.tags.address}
                        </div>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        onOpenDirectionsFromPlace({
                          name: poi.name,
                          address: poi.tags.address,
                          lat: poi.lat,
                          lng: poi.lng,
                        })
                      }
                      aria-label={`Directions to ${poi.name}`}
                      className="min-w-[38px] min-h-[38px] rounded-xl bg-[#EEF2FF] dark:bg-[#3730A3]/30 text-[#3730A3] dark:text-[#A5B4FC] hover:bg-[#E0E7FF] dark:hover:bg-[#3730A3]/45 flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                    >
                      <Navigation className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ============================================================ */}
        {/* VIEW 3: DIRECTIONS & ROUTE PLANNER (Progressive Disclosure)  */}
        {/* ============================================================ */}
        {sheetView === 'directions' && (
          <div className="space-y-4">
            {/* Travel Mode Segmented Control */}
            <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#F2EFE9] dark:bg-[#1F2336]">
              {(
                [
                  { id: 'driving', label: 'Drive', icon: <Car className="w-3.5 h-3.5" /> },
                  { id: 'cycling', label: 'Bike / Alley', icon: <Bike className="w-3.5 h-3.5" /> },
                  { id: 'foot', label: 'Walk / Gali', icon: <Footprints className="w-3.5 h-3.5" /> },
                ] as const
              ).map((m) => {
                const active = routingProfile === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onChangeRoutingProfile(m.id)}
                    className={`min-h-[36px] px-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-[#FFFFFF] dark:bg-[#161926] text-[#3730A3] dark:text-[#A5B4FC] shadow-xs'
                        : 'text-[#57534E] dark:text-[#9CA3AF] hover:text-[#1C1917] dark:hover:text-white'
                    }`}
                  >
                    {m.icon}
                    <span>{m.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Subtle Contextual Hint for Street-Level Bazaar Paths */}
            {(routingProfile === 'foot' || routingProfile === 'cycling') &&
              isHintVisible('bazaar_alleys') && (
                <div className="flex items-start justify-between gap-2 px-2.5 py-2 rounded-xl bg-[#FAF8F4] dark:bg-[#1D2133] border border-[#1C1917]/6 dark:border-[#F5F3EE]/8 text-[11px] text-[#57534E] dark:text-[#A1A1AA]">
                  <span className="flex items-start gap-1.5">
                    <Lightbulb className="w-3.5 h-3.5 text-[#D97706] shrink-0 mt-0.5" />
                    <span>Walk &amp; Bike modes probe parallel narrow market lanes and bazaar shortcuts.</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => onDismissHint('bazaar_alleys')}
                    aria-label="Dismiss bazaar tip"
                    className="text-[#78716C] hover:text-[#1C1917] dark:hover:text-white shrink-0 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              )}

            {/* Auto-Use Current Location Toggle Strip */}
            <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-[#FAF8F4] dark:bg-[#1D2133] border border-[#1C1917]/6 dark:border-[#F5F3EE]/8">
              <label className="flex items-center gap-2 text-[11px] font-medium text-[#1C1917] dark:text-[#F5F3EE] cursor-pointer select-none">
                <LocateFixed className="w-3.5 h-3.5 text-[#3730A3] dark:text-[#818CF8] shrink-0" />
                <span>Auto-select my GPS as start</span>
              </label>
              <button
                type="button"
                role="switch"
                aria-checked={navPrefs.autoUseCurrentLocation}
                onClick={() =>
                  onUpdateNavPrefs({ autoUseCurrentLocation: !navPrefs.autoUseCurrentLocation })
                }
                className={`relative w-9 h-5 rounded-full transition-colors cursor-pointer shrink-0 ${
                  navPrefs.autoUseCurrentLocation
                    ? 'bg-[#3730A3] dark:bg-[#6366F1]'
                    : 'bg-[#D6D3D1] dark:bg-[#374151]'
                }`}
              >
                <span
                  className={`block w-3.5 h-3.5 rounded-full bg-white shadow-xs transition-transform ${
                    navPrefs.autoUseCurrentLocation ? 'translate-x-[18px]' : 'translate-x-[3px]'
                  }`}
                />
              </button>
            </div>

            {/* Drag-and-Drop Reorderable Origin / Stops / Destination Inputs */}
            <div className="space-y-2">
              {waypoints.map((wp, idx) => {
                const isOrigin = idx === 0;
                const isDest = idx === waypoints.length - 1;
                const dotColor = isOrigin
                  ? 'bg-[#15803D]'
                  : isDest
                  ? 'bg-[#DC2626]'
                  : 'bg-[#D97706]';
                const isLocatingThis = locatingWaypointId === wp.id;
                const isDragOver = dragOverWpIdx === idx && draggedWpIdx !== null && draggedWpIdx !== idx;

                return (
                  <div
                    key={wp.id}
                    draggable
                    onDragStart={(e) => {
                      setDraggedWpIdx(idx);
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('text/plain', String(idx));
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      if (dragOverWpIdx !== idx) setDragOverWpIdx(idx);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (draggedWpIdx !== null && draggedWpIdx !== idx) {
                        onReorderWaypoints(draggedWpIdx, idx);
                      }
                      setDraggedWpIdx(null);
                      setDragOverWpIdx(null);
                    }}
                    onDragEnd={() => {
                      setDraggedWpIdx(null);
                      setDragOverWpIdx(null);
                    }}
                    className={`flex items-center gap-1 rounded-xl transition-all ${
                      isDragOver ? 'ring-2 ring-[#3730A3]/50 dark:ring-[#818CF8]/60 bg-[#EEF2FF]/40 dark:bg-[#3730A3]/15' : ''
                    } ${draggedWpIdx === idx ? 'opacity-50' : ''}`}
                  >
                    {/* Drag Grip Handle */}
                    <div
                      title="Drag to reorder stop"
                      className="text-[#A8A29E] hover:text-[#57534E] dark:hover:text-[#D6D3D1] cursor-grab active:cursor-grabbing px-0.5 shrink-0"
                    >
                      <GripVertical className="w-3.5 h-3.5" />
                    </div>

                    <PlaceAutocompleteInput
                      value={wp.label}
                      placeholder={
                        isOrigin
                          ? 'Starting point (city, street, or GPS)'
                          : isDest
                          ? 'Choose destination'
                          : `Stop ${idx}`
                      }
                      biasCenter={mapCenter}
                      leadingBadge={
                        <span
                          className={`w-2.5 h-2.5 rounded-full ${dotColor} shrink-0`}
                          aria-hidden="true"
                        />
                      }
                      onChangeText={(text) => onChangeWaypointText(wp.id, text)}
                      onSelectPlace={(place) => onSelectWaypointPlace(wp.id, place)}
                    />

                    {/* 1-Tap Use My Current Location Button */}
                    <button
                      type="button"
                      disabled={isLocatingThis}
                      onClick={() => onUseCurrentLocationForWaypoint(wp.id)}
                      title="Use my current GPS location"
                      aria-label="Use my current location for this stop"
                      className="min-w-[34px] min-h-[34px] rounded-xl bg-[#FAF8F4] dark:bg-[#1F2336] border border-[#1C1917]/8 dark:border-[#F5F3EE]/10 text-[#3730A3] dark:text-[#A5B4FC] hover:bg-[#EEF2FF] dark:hover:bg-[#3730A3]/30 flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-50"
                    >
                      {isLocatingThis ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <LocateFixed className="w-3.5 h-3.5" />
                      )}
                    </button>

                    {/* Touch-friendly Up/Down Nudge when >= 3 stops */}
                    {waypoints.length > 2 && (
                      <div className="flex flex-col shrink-0">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => onReorderWaypoints(idx, idx - 1)}
                          aria-label="Move stop up"
                          className="p-0.5 text-[#78716C] hover:text-[#1C1917] dark:hover:text-white disabled:opacity-25 cursor-pointer"
                        >
                          <ChevronUp className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === waypoints.length - 1}
                          onClick={() => onReorderWaypoints(idx, idx + 1)}
                          aria-label="Move stop down"
                          className="p-0.5 text-[#78716C] hover:text-[#1C1917] dark:hover:text-white disabled:opacity-25 cursor-pointer"
                        >
                          <ChevronDown className="w-3 h-3" />
                        </button>
                      </div>
                    )}

                    {waypoints.length > 2 && !isOrigin && !isDest && (
                      <button
                        type="button"
                        onClick={() => onRemoveWaypoint(wp.id)}
                        aria-label="Remove stop"
                        className="min-w-[32px] min-h-[34px] rounded-xl text-[#78716C] hover:text-[#DC2626] hover:bg-red-50 dark:hover:bg-red-950/30 flex items-center justify-center cursor-pointer shrink-0"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}

                    {isOrigin && waypoints.length === 2 && (
                      <button
                        type="button"
                        onClick={onSwapWaypoints}
                        title="Swap origin and destination"
                        aria-label="Swap start and destination"
                        className="min-w-[34px] min-h-[34px] rounded-xl bg-[#FAF8F4] dark:bg-[#1F2336] border border-[#1C1917]/8 dark:border-[#F5F3EE]/10 text-[#57534E] dark:text-[#D6D3D1] hover:text-[#3730A3] flex items-center justify-center cursor-pointer shrink-0"
                      >
                        <ArrowDownUp className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}

              {/* Compact Waypoint Controls Row */}
              <div className="flex items-center justify-between gap-2 pt-0.5">
                <div className="flex items-center gap-3">
                  {waypoints.length < 8 && (
                    <button
                      type="button"
                      onClick={onAddWaypoint}
                      className="text-xs font-medium text-[#3730A3] dark:text-[#818CF8] hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add stop</span>
                    </button>
                  )}

                  {validWaypointsCount >= 3 && (
                    <button
                      type="button"
                      onClick={onOptimizeStopOrder}
                      disabled={optimizingStops}
                      className="text-xs font-medium text-[#D97706] hover:underline flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      {optimizingStops ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <ArrowUpDown className="w-3.5 h-3.5" />
                      )}
                      <span>Optimize order</span>
                    </button>
                  )}
                </div>

                {validWaypointsCount === 2 && (
                  <button
                    type="button"
                    onClick={onFindMoreStreetPaths}
                    disabled={routesLoading}
                    className="text-xs font-medium text-[#57534E] dark:text-[#9CA3AF] hover:text-[#3730A3] dark:hover:text-[#818CF8] cursor-pointer"
                  >
                    More street lanes
                  </button>
                )}
              </div>
            </div>

            {/* TomTom Route Preferences (Drive mode: Fastest / Eco / Shortest + Avoid Tolls + Departure Planner) */}
            {routingProfile === 'driving' && (
              <div className="space-y-2 pt-2 border-t border-[#1C1917]/8 dark:border-[#F5F3EE]/8">
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                  {(
                    [
                      { id: 'fastest', label: 'Fastest' },
                      { id: 'eco', label: 'Eco' },
                      { id: 'shortest', label: 'Shortest' },
                    ] as const
                  ).map((rt) => {
                    const active = routePreferences.routeType === rt.id;
                    return (
                      <button
                        key={rt.id}
                        type="button"
                        onClick={() => onChangeRoutePreferences({ routeType: rt.id })}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                          active
                            ? 'bg-[#3730A3] dark:bg-[#6366F1] text-white'
                            : 'bg-[#FAF8F4] dark:bg-[#1F2336] text-[#57534E] dark:text-[#D6D3D1] hover:bg-[#F2EFE9] dark:hover:bg-[#262B42]'
                        }`}
                      >
                        {rt.id === 'eco' && <Leaf className="w-3 h-3" />}
                        <span>{rt.label}</span>
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    onClick={() =>
                      onChangeRoutePreferences({ avoidTolls: !routePreferences.avoidTolls })
                    }
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors border ${
                      routePreferences.avoidTolls
                        ? 'bg-[#EEF2FF] dark:bg-[#3730A3]/30 border-[#3730A3] dark:border-[#6366F1] text-[#3730A3] dark:text-[#C7D2FE]'
                        : 'bg-transparent border-[#1C1917]/12 dark:border-[#F5F3EE]/12 text-[#57534E] dark:text-[#9CA3AF]'
                    }`}
                  >
                    {routePreferences.avoidTolls ? 'No tolls ✓' : 'Avoid tolls'}
                  </button>

                  <button
                    type="button"
                    onClick={() => setDepartPickerOpen((v) => !v)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer border ${
                      routePreferences.departAt
                        ? 'bg-[#FEF3C7]/70 dark:bg-[#D97706]/20 border-[#D97706]/40 text-[#92400E] dark:text-[#FCD34D]'
                        : 'bg-transparent border-[#1C1917]/12 dark:border-[#F5F3EE]/12 text-[#57534E] dark:text-[#9CA3AF]'
                    }`}
                  >
                    <Clock className="w-3 h-3" />
                    <span>{routePreferences.departAt ? 'Depart at' : 'Leave now'}</span>
                  </button>
                </div>

                {departPickerOpen && (
                  <div className="bg-[#FAF8F4] dark:bg-[#1F2336] p-2.5 rounded-xl space-y-2 border border-[#1C1917]/8 dark:border-[#F5F3EE]/10">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => applyDepartPreset('in_30')}
                        className="px-2 py-1 rounded-lg bg-[#FFFFFF] dark:bg-[#161926] border border-[#1C1917]/10 dark:border-[#F5F3EE]/12 text-[11px] font-medium text-[#1C1917] dark:text-[#F5F3EE] hover:border-[#3730A3] cursor-pointer"
                      >
                        In 30 min
                      </button>
                      <button
                        type="button"
                        onClick={() => applyDepartPreset('tomorrow_8am')}
                        className="px-2 py-1 rounded-lg bg-[#FFFFFF] dark:bg-[#161926] border border-[#1C1917]/10 dark:border-[#F5F3EE]/12 text-[11px] font-medium text-[#1C1917] dark:text-[#F5F3EE] hover:border-[#3730A3] cursor-pointer"
                      >
                        Tomorrow 8 AM
                      </button>
                      <button
                        type="button"
                        onClick={() => applyDepartPreset('tomorrow_6pm')}
                        className="px-2 py-1 rounded-lg bg-[#FFFFFF] dark:bg-[#161926] border border-[#1C1917]/10 dark:border-[#F5F3EE]/12 text-[11px] font-medium text-[#1C1917] dark:text-[#F5F3EE] hover:border-[#3730A3] cursor-pointer"
                      >
                        Tomorrow 6 PM
                      </button>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="datetime-local"
                        value={routePreferences.departAt ? routePreferences.departAt.slice(0, 16) : ''}
                        onChange={(e) =>
                          onChangeRoutePreferences({
                            departAt: e.target.value ? `${e.target.value}:00` : undefined,
                          })
                        }
                        className="flex-1 bg-[#FFFFFF] dark:bg-[#161926] px-2.5 py-1.5 rounded-lg border border-[#1C1917]/10 dark:border-[#F5F3EE]/12 text-xs font-mono text-[#1C1917] dark:text-[#F5F3EE] outline-none"
                      />
                      {routePreferences.departAt && (
                        <button
                          type="button"
                          onClick={() => {
                            onChangeRoutePreferences({ departAt: undefined });
                            setDepartPickerOpen(false);
                          }}
                          className="text-xs font-semibold text-[#3730A3] dark:text-[#818CF8] cursor-pointer px-1.5"
                        >
                          Leave now
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Skeleton Loading State (Faster perceived speed!) */}
            {routesLoading && (
              <div className="space-y-2 py-1">
                {[0, 1].map((idx) => (
                  <div
                    key={idx}
                    className="h-[74px] rounded-xl bg-[#EFECE6] dark:bg-[#1C2032] animate-pulse"
                  />
                ))}
                <div className="flex items-center justify-center gap-2 text-xs text-[#57534E] dark:text-[#9CA3AF]">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#3730A3] dark:text-[#818CF8]" />
                  <span>Calculating live traffic routes…</span>
                </div>
              </div>
            )}

            {routesError && !routesLoading && (
              <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/40 text-xs text-red-700 dark:text-red-300 flex items-center justify-between gap-2">
                <span>{routesError}</span>
                <button
                  type="button"
                  onClick={onRetryRoutes}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-[#161926] text-[#991B1B] dark:text-[#FCA5A5] font-semibold shrink-0 cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Retry</span>
                </button>
              </div>
            )}

            {/* Active Route Alert Banners (Only shown if a REAL hazard or weather warning exists) */}
            {!routesLoading && activeRoute && (weatherWarning || routeHazardsNearby.length > 0) && (
              <div className="space-y-1.5 text-xs">
                {routeHazardsNearby.length > 0 && (
                  <div className="px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/40 text-amber-900 dark:text-amber-200 flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-[#D97706] shrink-0" />
                    <span>
                      {routeHazardsNearby.length} live road hazard
                      {routeHazardsNearby.length > 1 ? 's' : ''} reported along this route.
                    </span>
                  </div>
                )}
                {weatherWarning && (
                  <div className="px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/40 text-amber-900 dark:text-amber-200 flex items-center gap-2">
                    <CloudRain className="w-4 h-4 text-[#D97706] shrink-0" />
                    <span className="truncate">
                      {weatherWarning.label}: {weatherWarning.advisory || weatherWarning.conditionLabel}
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* Scannable Route Option Cards or Side-by-Side Comparison Grid */}
            {!routesLoading && routes.length > 0 && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-medium text-[#57534E] dark:text-[#9CA3AF]">
                      {routes.length} route{routes.length > 1 ? 's' : ''}
                    </span>
                    {routes.length >= 2 && (
                      <button
                        type="button"
                        onClick={() => setCompareMode((v) => !v)}
                        className={`px-2 py-0.5 rounded-md text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors border ${
                          compareMode
                            ? 'bg-[#3730A3] dark:bg-[#6366F1] text-white border-transparent'
                            : 'bg-[#FAF8F4] dark:bg-[#1F2336] border-[#1C1917]/10 dark:border-[#F5F3EE]/12 text-[#3730A3] dark:text-[#A5B4FC]'
                        }`}
                      >
                        <Columns2 className="w-3 h-3" />
                        <span>{compareMode ? 'List' : 'Compare'}</span>
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-1 bg-[#F2EFE9] dark:bg-[#1F2336] p-0.5 rounded-lg">
                    {(
                      [
                        { id: 'classic', label: 'Classic' },
                        { id: 'traffic', label: 'Traffic' },
                        { id: 'slope', label: 'Slope' },
                      ] as const
                    ).map((cm) => (
                      <button
                        key={cm.id}
                        type="button"
                        onClick={() => onChangeRouteColorMode(cm.id)}
                        className={`px-2 py-0.5 rounded-md text-[11px] font-medium cursor-pointer transition-colors ${
                          routeColorMode === cm.id
                            ? 'bg-white dark:bg-[#161926] text-[#3730A3] dark:text-[#A5B4FC] shadow-xs'
                            : 'text-[#57534E] dark:text-[#9CA3AF]'
                        }`}
                      >
                        {cm.label}
                      </button>
                    ))}
                  </div>
                </div>

                {compareMode && routes.length >= 2 ? (
                  <RouteCompareGrid
                    routes={routes}
                    routeMetricsList={routeMetricsList}
                    selectedRouteIndex={selectedRouteIndex}
                    fuelConfig={fuelConfig}
                    onSelectRoute={onSelectRoute}
                  />
                ) : (
                  <div className="space-y-1.5">
                    {routes.map((rt, idx) => {
                      const isSelected = idx === selectedRouteIndex;
                      const metrics = routeMetricsList[idx];
                      const durSec = metrics?.adjustedDurationSec ?? rt.defaultDurationSec;
                      const delayMin = rt.trafficDelaySec ? Math.round(rt.trafficDelaySec / 60) : 0;

                      return (
                        <button
                          key={rt.id}
                          type="button"
                          onClick={() => onSelectRoute(idx)}
                          className={`w-full text-left p-3 rounded-xl border transition-all cursor-pointer ${
                            isSelected
                              ? 'border-[#3730A3] dark:border-[#6366F1] bg-[#EEF2FF]/60 dark:bg-[#3730A3]/20'
                              : 'border-[#1C1917]/10 dark:border-[#F5F3EE]/10 hover:bg-[#FAF8F4] dark:hover:bg-[#1F2336]'
                          }`}
                        >
                          <div className="flex items-baseline justify-between gap-2">
                            <div className="flex items-baseline gap-2">
                              <span className="font-display font-mono tabular-nums text-base font-bold text-[#1C1917] dark:text-[#F5F3EE]">
                                {formatDuration(durSec)}
                              </span>
                              {delayMin > 0 ? (
                                <span className="text-xs font-mono tabular-nums font-medium text-[#DC2626] dark:text-[#F87171]">
                                  +{delayMin}m jam
                                </span>
                              ) : rt.provider === 'tomtom' ? (
                                <span className="text-xs font-medium text-[#15803D] dark:text-[#4ADE80]">
                                  Clear traffic
                                </span>
                              ) : null}
                            </div>
                            <span className="text-xs font-mono tabular-nums font-medium text-[#57534E] dark:text-[#D6D3D1]">
                              {formatDistance(rt.distanceMeters)}
                            </span>
                          </div>

                          <div className="text-xs text-[#57534E] dark:text-[#9CA3AF] truncate mt-0.5">
                            Via {rt.summary}
                          </div>

                          {/* Unboxed metadata row */}
                          <div className="flex flex-wrap items-center gap-x-1.5 text-[11px] text-[#78716C] dark:text-[#9CA3AF] mt-1">
                            {rt.pathTag && <span>{rt.pathTag}</span>}
                            {rt.hasTollRoad && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>Tolls</span>
                              </>
                            )}
                            {rt.hasSteps && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>Includes stairs</span>
                              </>
                            )}
                            {metrics && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono tabular-nums">
                                  ETA{' '}
                                  {metrics.arrivalTime.toLocaleTimeString('en-IN', {
                                    hour: '2-digit',
                                    minute: '2-digit',
                                    hour12: true,
                                  })}
                                </span>
                              </>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Subtle Contextual Learnability Hint (Route Reshape / Compare) */}
                {routes.length >= 2 && !compareMode && isHintVisible('compare_routes') ? (
                  <div className="flex items-start justify-between gap-2 px-2.5 py-2 rounded-xl bg-[#FAF8F4] dark:bg-[#1D2133] border border-[#1C1917]/6 dark:border-[#F5F3EE]/8 text-[11px] text-[#57534E] dark:text-[#A1A1AA]">
                    <span className="flex items-start gap-1.5">
                      <Lightbulb className="w-3.5 h-3.5 text-[#D97706] shrink-0 mt-0.5" />
                      <span>Tap Compare above to inspect traffic delay, tolls, and ₹ fuel cost side-by-side.</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => onDismissHint('compare_routes')}
                      aria-label="Dismiss compare tip"
                      className="text-[#78716C] hover:text-[#1C1917] dark:hover:text-white shrink-0 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ) : isHintVisible('route_reshape') ? (
                  <div className="flex items-start justify-between gap-2 px-2.5 py-2 rounded-xl bg-[#FAF8F4] dark:bg-[#1D2133] border border-[#1C1917]/6 dark:border-[#F5F3EE]/8 text-[11px] text-[#57534E] dark:text-[#A1A1AA]">
                    <span className="flex items-start gap-1.5">
                      <Lightbulb className="w-3.5 h-3.5 text-[#D97706] shrink-0 mt-0.5" />
                      <span>Tip: Drag pins or tap the route line on the map to reshape your road corridor.</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => onDismissHint('route_reshape')}
                      aria-label="Dismiss reshape tip"
                      className="text-[#78716C] hover:text-[#1C1917] dark:hover:text-white shrink-0 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ) : null}

                {/* Primary Start Navigation CTA + Save Offline / WhatsApp Share / GPX Row */}
                <div className="pt-1 space-y-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={onStartLiveGps}
                      className="flex-1 min-h-[46px] px-4 rounded-xl bg-[#3730A3] hover:bg-[#312E81] dark:bg-[#6366F1] dark:hover:bg-[#4F46E5] text-white text-sm font-semibold flex items-center justify-center gap-2 shadow-xs transition-colors cursor-pointer"
                    >
                      <Navigation className="w-4 h-4" />
                      <span>Start Live GPS</span>
                    </button>

                    <button
                      type="button"
                      onClick={onStartPreview}
                      className="min-h-[46px] px-3.5 rounded-xl border border-[#1C1917]/12 dark:border-[#F5F3EE]/12 text-[#1C1917] dark:text-[#F5F3EE] hover:bg-[#FAF8F4] dark:hover:bg-[#1F2336] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>Preview</span>
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-2 text-xs text-[#57534E] dark:text-[#9CA3AF] px-1">
                    <button
                      type="button"
                      onClick={onSaveRouteOffline}
                      className="flex items-center gap-1.5 hover:text-[#3730A3] dark:hover:text-[#818CF8] cursor-pointer"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>Save offline</span>
                    </button>
                    <button
                      type="button"
                      onClick={onShareTripLink}
                      className="flex items-center gap-1.5 hover:text-[#3730A3] dark:hover:text-[#818CF8] cursor-pointer"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      <span>Share ETA</span>
                    </button>
                    <button
                      type="button"
                      onClick={onExportGpx}
                      className="flex items-center gap-1.5 hover:text-[#3730A3] dark:hover:text-[#818CF8] cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>GPX</span>
                    </button>
                    {trafficLoading && (
                      <span className="flex items-center gap-1 text-[11px]">
                        <Loader2 className="w-3 h-3 animate-spin" />
                      </span>
                    )}
                    {!trafficLoading && routeTraffic?.configured && routeTraffic.incidents.length > 0 && (
                      <span className="font-mono tabular-nums text-[11px] text-[#D97706]">
                        {routeTraffic.incidents.length} alert{routeTraffic.incidents.length > 1 ? 's' : ''}
                      </span>
                    )}
                  </div>
                </div>

                {/* ====================================================== */}
                {/* CONTEXTUAL PROGRESSIVE DISCLOSURE ACCORDIONS           */}
                {/* ====================================================== */}
                <div className="pt-2 border-t border-[#1C1917]/8 dark:border-[#F5F3EE]/8 divide-y divide-[#1C1917]/8 dark:divide-[#F5F3EE]/8">
                  {/* 1. Stops Along Route (TomTom searchAlongRoute + EV Chargers) */}
                  <div>
                    <button
                      type="button"
                      onClick={() => toggleDrawer('stops')}
                      className="w-full py-2.5 flex items-center justify-between text-left cursor-pointer"
                    >
                      <span className="text-xs font-display font-semibold text-[#1C1917] dark:text-[#F5F3EE] flex items-center gap-2">
                        <Zap className="w-4 h-4 text-[#0D9488] dark:text-[#2DD4BF]" />
                        <span>Stops along route & EV chargers</span>
                      </span>
                      <ChevronRight
                        className={`w-4 h-4 text-[#78716C] transition-transform duration-150 ${
                          openDrawer === 'stops' ? 'rotate-90' : ''
                        }`}
                      />
                    </button>

                    {openDrawer === 'stops' && (
                      <div className="pb-3 space-y-2.5">
                        <div className="flex flex-wrap gap-1.5">
                          {ALONG_ROUTE_CHIPS.map((c) => {
                            const active = alongRouteCategory === c.id;
                            return (
                              <button
                                key={c.id}
                                type="button"
                                onClick={() => onFetchAlongRouteCategory(c.id)}
                                className={`px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                                  active
                                    ? 'bg-[#3730A3] dark:bg-[#6366F1] text-white'
                                    : 'bg-[#FAF8F4] dark:bg-[#1F2336] text-[#1C1917] dark:text-[#F5F3EE] hover:bg-[#F2EFE9]'
                                }`}
                              >
                                {c.label}
                              </button>
                            );
                          })}
                        </div>

                        {alongRouteLoading && (
                          <div className="flex items-center gap-2 text-xs text-[#57534E] dark:text-[#9CA3AF]">
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#3730A3]" />
                            <span>Finding stops with minimal detour…</span>
                          </div>
                        )}

                        {!alongRouteLoading && alongRoutePois.length > 0 && (
                          <div className="divide-y divide-[#1C1917]/6 dark:divide-[#F5F3EE]/6 max-h-48 overflow-y-auto custom-scroll">
                            {alongRoutePois.slice(0, 8).map((poi) => (
                              <div
                                key={poi.id}
                                className="py-2 flex items-center justify-between gap-2"
                              >
                                <button
                                  type="button"
                                  onClick={() => onSelectPoi(poi)}
                                  className="min-w-0 flex-1 text-left cursor-pointer"
                                >
                                  <div className="text-xs font-medium text-[#1C1917] dark:text-[#F5F3EE] truncate">
                                    {poi.name}
                                  </div>
                                  <div className="text-[11px] font-mono tabular-nums text-[#57534E] dark:text-[#9CA3AF]">
                                    {typeof poi.detourTimeSec === 'number'
                                      ? `+${Math.max(1, Math.round(poi.detourTimeSec / 60))} min detour`
                                      : poi.distanceMeters !== undefined
                                      ? `${formatDistance(poi.distanceMeters)} off route`
                                      : 'Along corridor'}
                                    {poi.tags.fuelTypes ? ` · ${poi.tags.fuelTypes}` : ''}
                                  </div>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onAddPoiAsStop(poi)}
                                  className="px-2.5 py-1 rounded-lg bg-[#EEF2FF] dark:bg-[#3730A3]/30 text-[#3730A3] dark:text-[#A5B4FC] text-[11px] font-semibold cursor-pointer shrink-0"
                                >
                                  + Stop
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* 2. Corridor Weather & Mountain Pass Alerts */}
                  <div>
                    <button
                      type="button"
                      onClick={() => toggleDrawer('weather')}
                      className="w-full py-2.5 flex items-center justify-between text-left cursor-pointer"
                    >
                      <span className="text-xs font-display font-semibold text-[#1C1917] dark:text-[#F5F3EE] flex items-center gap-2">
                        <CloudRain className="w-4 h-4 text-[#0369A1] dark:text-[#38BDF8]" />
                        <span>Corridor weather & passes</span>
                        {routeWeather.length > 0 && (
                          <span className="font-mono tabular-nums font-normal text-[#57534E] dark:text-[#9CA3AF]">
                            · {routeWeather[0].temperatureC}°C →{' '}
                            {routeWeather[routeWeather.length - 1].temperatureC}°C
                          </span>
                        )}
                      </span>
                      <ChevronRight
                        className={`w-4 h-4 text-[#78716C] transition-transform duration-150 ${
                          openDrawer === 'weather' ? 'rotate-90' : ''
                        }`}
                      />
                    </button>

                    {openDrawer === 'weather' && (
                      <div className="pb-3 space-y-2">
                        {weatherLoading ? (
                          <div className="flex items-center gap-2 text-xs text-[#57534E] dark:text-[#9CA3AF]">
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            <span>Checking live weather…</span>
                          </div>
                        ) : routeWeather.length === 0 ? (
                          <p className="text-xs text-[#57534E] dark:text-[#9CA3AF]">
                            Weather forecast unavailable for this corridor.
                          </p>
                        ) : (
                          <div className="space-y-1.5">
                            {routeWeather.map((w, i) => (
                              <div
                                key={`${w.label}_${i}`}
                                className="flex items-start justify-between gap-2 text-xs py-1"
                              >
                                <div className="min-w-0">
                                  <div className="font-medium text-[#1C1917] dark:text-[#F5F3EE] truncate">
                                    {w.label}
                                    {w.elevationM ? ` (${Math.round(w.elevationM)} m)` : ''}
                                  </div>
                                  <div className="text-[11px] text-[#57534E] dark:text-[#9CA3AF]">
                                    {w.conditionLabel} · Wind {w.windKmh} km/h
                                    {w.advisory ? ` · ${w.advisory}` : ''}
                                  </div>
                                </div>
                                <span className="font-mono tabular-nums font-semibold text-[#1C1917] dark:text-[#F5F3EE] shrink-0">
                                  {w.temperatureC}°C
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* 3. Trip Fuel/EV Cost & Speed / Hill Tuning */}
                  <div>
                    <button
                      type="button"
                      onClick={() => toggleDrawer('cost')}
                      className="w-full py-2.5 flex items-center justify-between text-left cursor-pointer"
                    >
                      <span className="text-xs font-display font-semibold text-[#1C1917] dark:text-[#F5F3EE] flex items-center gap-2">
                        <Fuel className="w-4 h-4 text-[#D97706]" />
                        <span>Fuel / EV cost & speed tuning</span>
                        {fuelEstimate && (
                          <span className="font-mono tabular-nums font-normal text-[#57534E] dark:text-[#9CA3AF]">
                            · ₹{Math.round(fuelEstimate.totalCostInr)}
                          </span>
                        )}
                      </span>
                      <ChevronRight
                        className={`w-4 h-4 text-[#78716C] transition-transform duration-150 ${
                          openDrawer === 'cost' ? 'rotate-90' : ''
                        }`}
                      />
                    </button>

                    {openDrawer === 'cost' && (
                      <div className="pb-3 space-y-3 text-xs">
                        {/* Vehicle Presets */}
                        <div className="grid grid-cols-3 gap-1">
                          {VEHICLE_PRESET_LIST.map((vp) => {
                            const active = speedConfig.vehiclePreset === vp.id;
                            return (
                              <button
                                key={vp.id}
                                type="button"
                                onClick={() => onChangeVehiclePreset(vp.id)}
                                className={`px-2 py-1.5 rounded-lg text-[11px] font-medium truncate cursor-pointer transition-colors ${
                                  active
                                    ? 'bg-[#3730A3] dark:bg-[#6366F1] text-white'
                                    : 'bg-[#FAF8F4] dark:bg-[#1F2336] text-[#57534E] dark:text-[#D6D3D1]'
                                }`}
                              >
                                {vp.label}
                              </button>
                            );
                          })}
                        </div>

                        {/* Custom Cruise Speed Slider */}
                        <div className="space-y-1">
                          <div className="flex items-center justify-between">
                            <span className="text-[#57534E] dark:text-[#9CA3AF]">
                              Custom cruise speed
                            </span>
                            <span className="font-mono tabular-nums font-semibold text-[#1C1917] dark:text-[#F5F3EE]">
                              {speedConfig.baseSpeedKmh} km/h
                            </span>
                          </div>
                          <input
                            type="range"
                            min={VEHICLE_PRESETS[speedConfig.vehiclePreset].minSpeedKmh}
                            max={VEHICLE_PRESETS[speedConfig.vehiclePreset].maxSpeedKmh}
                            value={speedConfig.baseSpeedKmh}
                            onChange={(e) =>
                              onChangeSpeedConfig({ baseSpeedKmh: Number(e.target.value) })
                            }
                            className="w-full speed-slider"
                          />
                        </div>

                        <div className="flex items-center gap-3">
                          <label className="flex items-center gap-1.5 cursor-pointer text-[#1C1917] dark:text-[#F5F3EE]">
                            <input
                              type="checkbox"
                              checked={speedConfig.hillGradeEnabled}
                              onChange={(e) =>
                                onChangeSpeedConfig({ hillGradeEnabled: e.target.checked })
                              }
                              className="accent-[#3730A3]"
                            />
                            <span>Hill climb physics</span>
                          </label>
                          <label className="flex items-center gap-1.5 cursor-pointer text-[#1C1917] dark:text-[#F5F3EE]">
                            <input
                              type="checkbox"
                              checked={speedConfig.roadZonesEnabled}
                              onChange={(e) =>
                                onChangeSpeedConfig({ roadZonesEnabled: e.target.checked })
                              }
                              className="accent-[#3730A3]"
                            />
                            <span>India road zones</span>
                          </label>
                        </div>

                        {/* Fuel / EV Calculator */}
                        <div className="pt-2 border-t border-[#1C1917]/8 dark:border-[#F5F3EE]/8 space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="font-medium text-[#1C1917] dark:text-[#F5F3EE]">
                              Fuel / EV estimator
                            </span>
                            <div className="flex items-center gap-1">
                              {(['petrol', 'diesel', 'ev'] as const).map((ft) => (
                                <button
                                  key={ft}
                                  type="button"
                                  onClick={() =>
                                    onChangeFuelConfig({
                                      fuelType: ft,
                                      pricePerUnitInr: FUEL_PRICE_DEFAULTS_INR[ft],
                                    })
                                  }
                                  className={`px-2 py-0.5 rounded text-[11px] uppercase font-medium cursor-pointer ${
                                    fuelConfig.fuelType === ft
                                      ? 'bg-[#3730A3] dark:bg-[#6366F1] text-white'
                                      : 'bg-[#FAF8F4] dark:bg-[#1F2336] text-[#57534E] dark:text-[#9CA3AF]'
                                  }`}
                                >
                                  {ft}
                                </button>
                              ))}
                            </div>
                          </div>

                          <div className="grid grid-cols-3 gap-2">
                            <label className="space-y-0.5">
                              <span className="text-[10px] text-[#78716C] dark:text-[#9CA3AF]">
                                km/{fuelConfig.fuelType === 'ev' ? 'kWh' : 'L'}
                              </span>
                              <input
                                type="number"
                                min={1}
                                max={200}
                                value={fuelConfig.mileageKmPerUnit}
                                onChange={(e) =>
                                  onChangeFuelConfig({
                                    mileageKmPerUnit: Math.max(1, Number(e.target.value) || 15),
                                  })
                                }
                                className="w-full px-2 py-1 rounded-lg bg-[#FAF8F4] dark:bg-[#1F2336] border border-[#1C1917]/10 dark:border-[#F5F3EE]/12 font-mono tabular-nums text-[#1C1917] dark:text-[#F5F3EE]"
                              />
                            </label>
                            <label className="space-y-0.5">
                              <span className="text-[10px] text-[#78716C] dark:text-[#9CA3AF]">
                                ₹/{fuelConfig.fuelType === 'ev' ? 'kWh' : 'L'}
                              </span>
                              <input
                                type="number"
                                min={1}
                                max={300}
                                value={fuelConfig.pricePerUnitInr}
                                onChange={(e) =>
                                  onChangeFuelConfig({
                                    pricePerUnitInr: Math.max(1, Number(e.target.value) || 96),
                                  })
                                }
                                className="w-full px-2 py-1 rounded-lg bg-[#FAF8F4] dark:bg-[#1F2336] border border-[#1C1917]/10 dark:border-[#F5F3EE]/12 font-mono tabular-nums text-[#1C1917] dark:text-[#F5F3EE]"
                              />
                            </label>
                            <label className="space-y-0.5">
                              <span className="text-[10px] text-[#78716C] dark:text-[#9CA3AF]">
                                Riders
                              </span>
                              <input
                                type="number"
                                min={1}
                                max={20}
                                value={fuelConfig.travelers}
                                onChange={(e) =>
                                  onChangeFuelConfig({
                                    travelers: Math.max(1, Number(e.target.value) || 1),
                                  })
                                }
                                className="w-full px-2 py-1 rounded-lg bg-[#FAF8F4] dark:bg-[#1F2336] border border-[#1C1917]/10 dark:border-[#F5F3EE]/12 font-mono tabular-nums text-[#1C1917] dark:text-[#F5F3EE]"
                              />
                            </label>
                          </div>

                          {fuelEstimate && (
                            <div className="flex items-center justify-between pt-1 font-mono tabular-nums text-[#1C1917] dark:text-[#F5F3EE]">
                              <span>
                                {fuelEstimate.unitsNeeded.toFixed(1)} {fuelEstimate.unitLabel} ·{' '}
                                <strong>₹{Math.round(fuelEstimate.totalCostInr)}</strong>
                              </span>
                              {fuelConfig.travelers > 1 && (
                                <span className="text-[#57534E] dark:text-[#9CA3AF]">
                                  ₹{Math.round(fuelEstimate.perPersonInr)}/person
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* 4. Turn-by-Turn Steps & Inline Elevation Profile */}
                  <div>
                    <button
                      type="button"
                      onClick={() => toggleDrawer('steps')}
                      className="w-full py-2.5 flex items-center justify-between text-left cursor-pointer"
                    >
                      <span className="text-xs font-display font-semibold text-[#1C1917] dark:text-[#F5F3EE] flex items-center gap-2">
                        <Route className="w-4 h-4 text-[#3730A3] dark:text-[#818CF8]" />
                        <span>Turn-by-turn & elevation</span>
                        {activeRoute && (
                          <span className="font-mono tabular-nums font-normal text-[#57534E] dark:text-[#9CA3AF]">
                            · {activeRoute.steps.length} steps
                          </span>
                        )}
                      </span>
                      <ChevronRight
                        className={`w-4 h-4 text-[#78716C] transition-transform duration-150 ${
                          openDrawer === 'steps' ? 'rotate-90' : ''
                        }`}
                      />
                    </button>

                    {openDrawer === 'steps' && activeRoute && (
                      <div className="pb-3 space-y-3">
                        {/* Inline Interactive Elevation Chart (Never blocks mobile map!) */}
                        {activeElevation && elevSvg && (
                          <div className="p-2.5 rounded-xl bg-[#FAF8F4] dark:bg-[#1F2336] space-y-1.5">
                            <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-[#57534E] dark:text-[#9CA3AF]">
                              <span className="flex items-center gap-1 font-sans font-medium text-[#1C1917] dark:text-[#F5F3EE]">
                                <Mountain className="w-3.5 h-3.5 text-[#3730A3] dark:text-[#818CF8]" />
                                Elevation profile
                              </span>
                              <span>
                                +{Math.round(activeElevation.totalAscentM)}m · max{' '}
                                {Math.round(activeElevation.maxElevationM)}m
                              </span>
                            </div>
                            <svg
                              viewBox={`0 0 ${elevSvg.w} ${elevSvg.h}`}
                              className="w-full h-[68px] overflow-visible cursor-crosshair"
                              onMouseLeave={() => onHoverElevation(null)}
                              onMouseMove={(e) => {
                                const rect = e.currentTarget.getBoundingClientRect();
                                const frac = Math.max(
                                  0,
                                  Math.min(1, (e.clientX - rect.left) / rect.width)
                                );
                                const idx = Math.round(frac * (elevSvg.pts.length - 1));
                                onHoverElevation(elevSvg.pts[idx]?.sample || null);
                              }}
                            >
                              <path
                                d={elevSvg.areaPath}
                                fill={isDark ? 'rgba(99,102,241,0.22)' : 'rgba(55,48,163,0.12)'}
                              />
                              <path
                                d={elevSvg.linePath}
                                fill="none"
                                stroke={isDark ? '#818CF8' : '#3730A3'}
                                strokeWidth="2"
                              />
                            </svg>
                          </div>
                        )}

                        {/* Click-to-Fly Steps List */}
                        <div className="divide-y divide-[#1C1917]/6 dark:divide-[#F5F3EE]/6 max-h-60 overflow-y-auto custom-scroll">
                          {activeRoute.steps.map((st, sIdx) => (
                            <button
                              key={st.id}
                              type="button"
                              onClick={() => {
                                const [lng, lat] = st.maneuver.location;
                                if (lat && lng) onFocusStep(lat, lng);
                              }}
                              className="w-full py-2 text-left flex items-start justify-between gap-2 hover:bg-[#FAF8F4] dark:hover:bg-[#1F2336] rounded-lg px-1 cursor-pointer"
                            >
                              <span className="text-xs text-[#1C1917] dark:text-[#F5F3EE] leading-snug">
                                <span className="font-mono text-[#78716C] mr-1.5">{sIdx + 1}.</span>
                                {st.instruction}
                              </span>
                              <span className="text-[11px] font-mono tabular-nums text-[#57534E] dark:text-[#9CA3AF] shrink-0">
                                {formatDistance(st.distanceMeters)}
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Empty Zero-State inside Directions: Sample Trips */}
            {!routesLoading && routes.length === 0 && !routesError && (
              <div className="pt-2 border-t border-[#1C1917]/8 dark:border-[#F5F3EE]/8 space-y-2">
                <div className="text-xs font-medium text-[#57534E] dark:text-[#9CA3AF]">
                  Popular Indian & bazaar routes
                </div>
                <div className="space-y-1.5">
                  {SAMPLE_ROUTES.map((sample) => (
                    <button
                      key={sample.id}
                      type="button"
                      onClick={() => onLoadSampleRoute(sample)}
                      className="w-full p-2.5 rounded-xl bg-[#FAF8F4] dark:bg-[#1F2336] hover:bg-[#F2EFE9] dark:hover:bg-[#262B42] text-left transition-colors cursor-pointer"
                    >
                      <div className="text-xs font-semibold text-[#1C1917] dark:text-[#F5F3EE]">
                        {sample.title}
                      </div>
                      <div className="text-[11px] text-[#57534E] dark:text-[#9CA3AF] mt-0.5">
                        {sample.subtitle}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* ============================================================ */}
        {/* VIEW 4: EMERGENCY SOS & ESSENTIALS                           */}
        {/* ============================================================ */}
        {sheetView === 'sos' && (
          <div className="-mx-4 -my-3.5">
            <EmergencySosView
              activeCategory={sosCategory}
              results={sosPois}
              loading={sosLoading}
              usingGps={sosUsingGps}
              onSelectCategory={onSelectSosCategory}
              onRefreshGps={onRefreshSosGps}
              onNavigateNow={onNavigateSosPoi}
              onSelectPoi={onSelectPoi}
            />
          </div>
        )}

        {/* ============================================================ */}
        {/* VIEW 5: MENU, HOME/WORK, OFFLINE ROUTES, PREFERENCES & TOOLS */}
        {/* ============================================================ */}
        {sheetView === 'menu' && (
          <div className="space-y-5">
            {/* Installable Mobile PWA Callout (renders when installable or on iOS Safari) */}
            <PWAInstallButton />

            {/* Appearance, Lab, Emergency SOS & Shortcuts Grid */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onToggleTheme}
                className="min-h-[44px] px-3 rounded-xl bg-[#FAF8F4] dark:bg-[#1F2336] hover:bg-[#F2EFE9] dark:hover:bg-[#262B42] text-xs font-medium text-[#1C1917] dark:text-[#F5F3EE] flex items-center gap-2 cursor-pointer"
              >
                {isDark ? (
                  <Sun className="w-4 h-4 text-[#F59E0B]" />
                ) : (
                  <Moon className="w-4 h-4 text-[#3730A3]" />
                )}
                <span>{isDark ? 'Warm Ivory' : 'Indigo Night'}</span>
              </button>

              <button
                type="button"
                onClick={onOpenSos}
                className="min-h-[44px] px-3 rounded-xl bg-[#FEF2F2] dark:bg-[#450A0A]/45 hover:bg-[#FEE2E2] dark:hover:bg-[#450A0A]/70 text-xs font-semibold text-[#991B1B] dark:text-[#FCA5A5] flex items-center gap-2 cursor-pointer"
              >
                <ShieldAlert className="w-4 h-4 text-[#DC2626] dark:text-[#F87171]" />
                <span>Emergency SOS</span>
              </button>

              <button
                type="button"
                onClick={onOpenAlgoLab}
                className="min-h-[44px] px-3 rounded-xl bg-[#EEF2FF] dark:bg-[#3730A3]/30 hover:bg-[#E0E7FF] dark:hover:bg-[#3730A3]/45 text-xs font-semibold text-[#3730A3] dark:text-[#C7D2FE] flex items-center gap-2 cursor-pointer"
              >
                <GitBranch className="w-4 h-4" />
                <span>Pathfinding Lab</span>
              </button>

              <button
                type="button"
                onClick={onOpenShortcuts}
                className="min-h-[44px] px-3 rounded-xl bg-[#FAF8F4] dark:bg-[#1F2336] hover:bg-[#F2EFE9] dark:hover:bg-[#262B42] text-xs font-medium text-[#1C1917] dark:text-[#F5F3EE] flex items-center gap-2 cursor-pointer"
              >
                <Keyboard className="w-4 h-4 text-[#57534E] dark:text-[#A5B4FC]" />
                <span>Shortcuts (?)</span>
              </button>
            </div>

            {/* Home & Work 1-Tap Commute Setup */}
            <div className="pt-3 border-t border-[#1C1917]/8 dark:border-[#F5F3EE]/8 space-y-2.5">
              <div className="text-xs font-display font-semibold text-[#1C1917] dark:text-[#F5F3EE]">
                Home &amp; Work (1-tap commute)
              </div>
              <div className="space-y-1.5">
                {(['home', 'work'] as const).map((kind) => {
                  const saved = homeWork[kind];
                  const isEditing = editingHomeWork === kind;
                  return (
                    <div
                      key={kind}
                      className="rounded-xl bg-[#FAF8F4] dark:bg-[#1F2336] border border-[#1C1917]/8 dark:border-[#F5F3EE]/10 p-2.5 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            if (saved) onRouteHomeWork(kind);
                            else {
                              setHomeWorkQuery('');
                              onSetEditingHomeWork(kind);
                            }
                          }}
                          className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                        >
                          {kind === 'home' ? (
                            <Home className="w-4 h-4 text-[#3730A3] dark:text-[#818CF8] shrink-0" />
                          ) : (
                            <Briefcase className="w-4 h-4 text-[#D97706] shrink-0" />
                          )}
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-[#1C1917] dark:text-[#F5F3EE] capitalize">
                              {kind}
                            </div>
                            <div className="text-[11px] text-[#57534E] dark:text-[#9CA3AF] truncate">
                              {saved ? saved.name : 'Not set yet'}
                            </div>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (isEditing) {
                              onSetEditingHomeWork(null);
                            } else {
                              setHomeWorkQuery(saved?.name || '');
                              onSetEditingHomeWork(kind);
                            }
                          }}
                          className="text-xs font-semibold text-[#3730A3] dark:text-[#818CF8] hover:underline shrink-0 cursor-pointer"
                        >
                          {isEditing ? 'Cancel' : saved ? 'Edit' : 'Set'}
                        </button>
                      </div>

                      {isEditing && (
                        <div className="space-y-1.5 pt-1">
                          <PlaceAutocompleteInput
                            value={homeWorkQuery}
                            placeholder={`Search your ${kind} address…`}
                            biasCenter={mapCenter}
                            onChangeText={setHomeWorkQuery}
                            onSelectPlace={(place) => {
                              onSaveHomeWorkPlace(kind, {
                                name: place.name,
                                address: place.address,
                                lat: place.lat,
                                lng: place.lng,
                              });
                              setHomeWorkQuery('');
                            }}
                          />
                          <button
                            type="button"
                            onClick={() => onSaveHomeWorkFromGps(kind)}
                            className="w-full min-h-[34px] rounded-lg bg-[#EEF2FF] dark:bg-[#3730A3]/30 text-[#3730A3] dark:text-[#C7D2FE] text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <LocateFixed className="w-3.5 h-3.5" />
                            <span>Use my current GPS location</span>
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Offline Saved Routes */}
            <div className="pt-3 border-t border-[#1C1917]/8 dark:border-[#F5F3EE]/8 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-display font-semibold text-[#1C1917] dark:text-[#F5F3EE] flex items-center gap-1.5">
                  <WifiOff className="w-3.5 h-3.5 text-[#3730A3] dark:text-[#818CF8]" />
                  <span>Offline saved routes ({offlineRoutes.length}/10)</span>
                </span>
              </div>
              {offlineRoutes.length === 0 ? (
                <p className="text-xs text-[#57534E] dark:text-[#9CA3AF]">
                  Plan any route and tap <strong>Save offline</strong> to inspect steps, map geometry, and fuel cost without mobile signal.
                </p>
              ) : (
                <div className="divide-y divide-[#1C1917]/6 dark:divide-[#F5F3EE]/6">
                  {offlineRoutes.map((pkg) => (
                    <div key={pkg.id} className="py-2 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onLoadOfflineRoute(pkg)}
                        className="min-w-0 flex-1 text-left cursor-pointer"
                      >
                        <div className="text-xs font-semibold text-[#1C1917] dark:text-[#F5F3EE] truncate">
                          {pkg.title}
                        </div>
                        <div className="text-[11px] font-mono tabular-nums text-[#57534E] dark:text-[#9CA3AF]">
                          {formatDistance(pkg.route.distanceMeters)} · {formatDuration(pkg.route.defaultDurationSec)}
                          {pkg.fuelEstimate ? ` · ₹${Math.round(pkg.fuelEstimate.totalCostInr)}` : ''}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteOfflineRoute(pkg.id)}
                        aria-label={`Delete offline route ${pkg.title}`}
                        className="p-1.5 text-[#78716C] hover:text-[#DC2626] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Navigation Preferences */}
            <div className="pt-3 border-t border-[#1C1917]/8 dark:border-[#F5F3EE]/8 space-y-2">
              <div className="text-xs font-display font-semibold text-[#1C1917] dark:text-[#F5F3EE]">
                Navigation preferences
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 py-1">
                  <span className="text-xs text-[#57534E] dark:text-[#A1A1AA] flex items-center gap-2">
                    <LocateFixed className="w-3.5 h-3.5 text-[#3730A3] dark:text-[#818CF8]" />
                    <span>Auto-use GPS as route origin</span>
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={navPrefs.autoUseCurrentLocation}
                    onClick={() =>
                      onUpdateNavPrefs({ autoUseCurrentLocation: !navPrefs.autoUseCurrentLocation })
                    }
                    className={`relative w-9 h-5 rounded-full transition-colors cursor-pointer shrink-0 ${
                      navPrefs.autoUseCurrentLocation
                        ? 'bg-[#3730A3] dark:bg-[#6366F1]'
                        : 'bg-[#D6D3D1] dark:bg-[#374151]'
                    }`}
                  >
                    <span
                      className={`block w-3.5 h-3.5 rounded-full bg-white shadow-xs transition-transform ${
                        navPrefs.autoUseCurrentLocation ? 'translate-x-[18px]' : 'translate-x-[3px]'
                      }`}
                    />
                  </button>
                </div>

                <div className="flex items-center justify-between gap-2 py-1">
                  <span className="text-xs text-[#57534E] dark:text-[#A1A1AA] flex items-center gap-2">
                    <Vibrate className="w-3.5 h-3.5 text-[#3730A3] dark:text-[#818CF8]" />
                    <span>Haptic turn alerts on mobile</span>
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={navPrefs.hapticTurnAlerts}
                    onClick={() =>
                      onUpdateNavPrefs({ hapticTurnAlerts: !navPrefs.hapticTurnAlerts })
                    }
                    className={`relative w-9 h-5 rounded-full transition-colors cursor-pointer shrink-0 ${
                      navPrefs.hapticTurnAlerts
                        ? 'bg-[#3730A3] dark:bg-[#6366F1]'
                        : 'bg-[#D6D3D1] dark:bg-[#374151]'
                    }`}
                  >
                    <span
                      className={`block w-3.5 h-3.5 rounded-full bg-white shadow-xs transition-transform ${
                        navPrefs.hapticTurnAlerts ? 'translate-x-[18px]' : 'translate-x-[3px]'
                      }`}
                    />
                  </button>
                </div>
              </div>
            </div>

            {/* Saved Places */}
            <div className="pt-3 border-t border-[#1C1917]/8 dark:border-[#F5F3EE]/8 space-y-2">
              <div className="text-xs font-display font-semibold text-[#1C1917] dark:text-[#F5F3EE]">
                Saved places
              </div>
              {savedPlaces.length === 0 ? (
                <p className="text-xs text-[#57534E] dark:text-[#9CA3AF]">
                  Tap any shop, city, or street pin on the map and press Save to keep it here.
                </p>
              ) : (
                <div className="divide-y divide-[#1C1917]/6 dark:divide-[#F5F3EE]/6">
                  {savedPlaces.map((sp) => (
                    <div key={sp.id} className="py-2 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          onOpenDirectionsFromPlace({
                            name: sp.name,
                            address: sp.address,
                            lat: sp.lat,
                            lng: sp.lng,
                          })
                        }
                        className="min-w-0 flex-1 text-left cursor-pointer"
                      >
                        <div className="text-xs font-medium text-[#1C1917] dark:text-[#F5F3EE] truncate">
                          {sp.name}
                        </div>
                        <div className="text-[11px] text-[#57534E] dark:text-[#9CA3AF] truncate">
                          {sp.address}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveSavedPlace(sp.id)}
                        aria-label={`Remove ${sp.name}`}
                        className="p-1.5 text-[#78716C] hover:text-[#DC2626] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Indian Street Markets & Bazaars Quick-Jump */}
            <div className="pt-3 border-t border-[#1C1917]/8 dark:border-[#F5F3EE]/8 space-y-2">
              <div className="text-xs font-display font-semibold text-[#1C1917] dark:text-[#F5F3EE]">
                Street-level Indian markets
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {INDIA_CITY_PRESETS.filter((c) => c.isMarket).map((mkt) => (
                  <button
                    key={mkt.id}
                    type="button"
                    onClick={() => onJumpCity(mkt)}
                    className="p-2.5 rounded-xl bg-[#FAF8F4] dark:bg-[#1F2336] hover:bg-[#F2EFE9] dark:hover:bg-[#262B42] text-left cursor-pointer transition-colors"
                  >
                    <div className="text-xs font-semibold text-[#1C1917] dark:text-[#F5F3EE] truncate flex items-center gap-1.5">
                      <Store className="w-3.5 h-3.5 text-[#D97706] shrink-0" />
                      <span className="truncate">{mkt.name}</span>
                    </div>
                    <div className="text-[11px] text-[#57534E] dark:text-[#9CA3AF] truncate mt-0.5">
                      {mkt.region}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* Featured Routes */}
            <div className="pt-3 border-t border-[#1C1917]/8 dark:border-[#F5F3EE]/8 space-y-2">
              <div className="text-xs font-display font-semibold text-[#1C1917] dark:text-[#F5F3EE]">
                Featured trips &amp; bazaar walks
              </div>
              <div className="space-y-1.5">
                {SAMPLE_ROUTES.map((sample) => (
                  <button
                    key={sample.id}
                    type="button"
                    onClick={() => onLoadSampleRoute(sample)}
                    className="w-full p-2.5 rounded-xl bg-[#FAF8F4] dark:bg-[#1F2336] hover:bg-[#F2EFE9] dark:hover:bg-[#262B42] text-left cursor-pointer transition-colors"
                  >
                    <div className="text-xs font-semibold text-[#1C1917] dark:text-[#F5F3EE]">
                      {sample.title}
                    </div>
                    <div className="text-[11px] text-[#57534E] dark:text-[#9CA3AF] mt-0.5">
                      {sample.subtitle}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* Cities Quick-Jump */}
            <div className="pt-3 border-t border-[#1C1917]/8 dark:border-[#F5F3EE]/8 space-y-2">
              <div className="text-xs font-display font-semibold text-[#1C1917] dark:text-[#F5F3EE]">
                Jump to city
              </div>
              <div className="flex flex-wrap gap-1.5">
                {INDIA_CITY_PRESETS.filter((c) => !c.isMarket).map((city) => (
                  <button
                    key={city.id}
                    type="button"
                    onClick={() => onJumpCity(city)}
                    className="px-2.5 py-1.5 rounded-lg bg-[#FAF8F4] dark:bg-[#1F2336] hover:bg-[#F2EFE9] dark:hover:bg-[#262B42] text-xs font-medium text-[#1C1917] dark:text-[#F5F3EE] cursor-pointer"
                  >
                    {city.name}
                  </button>
                ))}
              </div>
            </div>

            {/* Local-First Zero-Ad Privacy & Tips Reset */}
            <div className="pt-3 border-t border-[#1C1917]/8 dark:border-[#F5F3EE]/8 space-y-2.5">
              <div className="flex items-start gap-2 text-[11px] text-[#57534E] dark:text-[#9CA3AF]">
                <ShieldCheck className="w-4 h-4 text-[#15803D] dark:text-[#4ADE80] shrink-0 mt-0.5" />
                <span>
                  Local-first privacy: Home, Work, saved places, and offline routes stay strictly on your device with zero tracking or ads.
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                {dismissedHints.length > 0 && (
                  <button
                    type="button"
                    onClick={onResetHints}
                    className="text-[11px] font-medium text-[#3730A3] dark:text-[#818CF8] hover:underline cursor-pointer"
                  >
                    Reset helpful tips
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClearAllLocalData}
                  className="text-[11px] font-medium text-[#DC2626] dark:text-[#F87171] hover:underline cursor-pointer ml-auto"
                >
                  Clear local data
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ============================================================ */}
        {/* VIEW 5: SHORTEST-PATH ALGORITHM LAB                          */}
        {/* ============================================================ */}
        {sheetView === 'algo_lab' && (
          <AlgorithmLabPanel
            activeGraph={activeGraph}
            selectedAlgo={selectedAlgo}
            startNodeId={algoStartNodeId}
            endNodeId={algoEndNodeId}
            paintMode={algoPaintMode}
            blockedEdgeCount={algoBlockedCount}
            slowEdgeCount={algoSlowCount}
            activeResult={algoResult}
            benchmarks={algoBenchmarks}
            animPlaying={algoAnimPlaying}
            animSpeed={algoAnimSpeed}
            visibleEdges={algoVisibleEdges}
            loadingLiveGraph={loadingLiveGraph}
            liveGraphError={liveGraphError}
            onSelectGraph={onSelectGraph}
            onExtractLiveGraph={onExtractLiveGraph}
            onExtractMarketGraph={onExtractMarketGraph}
            onSelectAlgo={onSelectAlgo}
            onSetPaintMode={onSetAlgoPaintMode}
            onDropRandomRoadblock={onDropRandomRoadblock}
            onClearObstacles={onClearAlgoObstacles}
            onRandomizeNodes={onRandomizeAlgoNodes}
            onRunSingle={onRunSingleAlgo}
            onRunBenchmarkRace={onRunBenchmarkRace}
            onToggleAnimPlay={onToggleAlgoAnimPlay}
            onResetAnim={onResetAlgoAnim}
            onChangeAnimSpeed={onChangeAlgoAnimSpeed}
          />
        )}
      </div>
    </aside>
  );
};
