import {
  CityPreset,
  LiveHazardType,
  PoiCategory,
  RoadGraph,
  SampleRoutePreset,
  VehiclePreset,
  VehiclePresetId,
} from '../types/map';

export const VEHICLE_PRESETS: Record<VehiclePresetId, VehiclePreset> = {
  bike: {
    id: 'bike',
    label: 'Two-Wheeler',
    osrmProfile: 'driving',
    defaultSpeedKmh: 48,
    minSpeedKmh: 15,
    maxSpeedKmh: 110,
    uphillPenaltyFactor: 0.042,
    downhillSafeCapKmh: 42,
    defaultMileageKmPerUnit: 42,
    defaultFuelType: 'petrol',
    summary: 'Agile in city & hill curves',
  },
  car: {
    id: 'car',
    label: 'City Car',
    osrmProfile: 'driving',
    defaultSpeedKmh: 58,
    minSpeedKmh: 15,
    maxSpeedKmh: 130,
    uphillPenaltyFactor: 0.048,
    downhillSafeCapKmh: 45,
    defaultMileageKmPerUnit: 16,
    defaultFuelType: 'petrol',
    summary: 'Balanced highway & state roads',
  },
  suv: {
    id: 'suv',
    label: 'Highway SUV',
    osrmProfile: 'driving',
    defaultSpeedKmh: 72,
    minSpeedKmh: 20,
    maxSpeedKmh: 140,
    uphillPenaltyFactor: 0.04,
    downhillSafeCapKmh: 48,
    defaultMileageKmPerUnit: 13,
    defaultFuelType: 'diesel',
    summary: 'Fast expressway & mountain torque',
  },
  truck: {
    id: 'truck',
    label: 'Heavy Truck',
    osrmProfile: 'driving',
    defaultSpeedKmh: 40,
    minSpeedKmh: 10,
    maxSpeedKmh: 85,
    uphillPenaltyFactor: 0.085,
    downhillSafeCapKmh: 28,
    defaultMileageKmPerUnit: 5,
    defaultFuelType: 'diesel',
    summary: 'Heavy gradient slowdown on climbs',
  },
  cycle: {
    id: 'cycle',
    label: 'Cycle / Alley',
    osrmProfile: 'cycling',
    defaultSpeedKmh: 18,
    minSpeedKmh: 6,
    maxSpeedKmh: 40,
    uphillPenaltyFactor: 0.11,
    downhillSafeCapKmh: 34,
    defaultMileageKmPerUnit: 100,
    defaultFuelType: 'ev',
    summary: 'Narrow lanes, cycles & market cuts',
  },
  walk: {
    id: 'walk',
    label: 'Walk / Bazaar',
    osrmProfile: 'foot',
    defaultSpeedKmh: 5,
    minSpeedKmh: 2,
    maxSpeedKmh: 12,
    uphillPenaltyFactor: 0.075,
    downhillSafeCapKmh: 6,
    defaultMileageKmPerUnit: 100,
    defaultFuelType: 'ev',
    summary: 'Galis, pedestrian bazaars & steps',
  },
};

export const VEHICLE_PRESET_LIST: VehiclePreset[] = [
  VEHICLE_PRESETS.car,
  VEHICLE_PRESETS.bike,
  VEHICLE_PRESETS.suv,
  VEHICLE_PRESETS.truck,
  VEHICLE_PRESETS.cycle,
  VEHICLE_PRESETS.walk,
];

export const FUEL_PRICE_DEFAULTS_INR: Record<'petrol' | 'diesel' | 'ev', number> = {
  petrol: 96,
  diesel: 89,
  ev: 10,
};

export const POI_CATEGORIES: {
  id: PoiCategory;
  label: string;
  color: string;
  darkColor: string;
  shortLabel: string;
}[] = [
  {
    id: 'all_shops',
    label: 'All Shops',
    shortLabel: 'Shops',
    color: '#3730a3',
    darkColor: '#818cf8',
  },
  {
    id: 'ev_charging',
    label: 'EV Charging',
    shortLabel: 'EV Chargers',
    color: '#0d9488',
    darkColor: '#2dd4bf',
  },
  {
    id: 'fuel',
    label: 'Petrol Pumps',
    shortLabel: 'Petrol',
    color: '#d97706',
    darkColor: '#f59e0b',
  },
  {
    id: 'general_store',
    label: 'General Stores',
    shortLabel: 'Kirana',
    color: '#0f766e',
    darkColor: '#2dd4bf',
  },
  {
    id: 'restaurant',
    label: 'Restaurants',
    shortLabel: 'Food',
    color: '#c2410c',
    darkColor: '#fb923c',
  },
  {
    id: 'pharmacy',
    label: 'Pharmacies',
    shortLabel: 'Pharmacy',
    color: '#15803d',
    darkColor: '#4ade80',
  },
  {
    id: 'mall',
    label: 'Malls & Markets',
    shortLabel: 'Malls',
    color: '#6d28d9',
    darkColor: '#a78bfa',
  },
  {
    id: 'cafe',
    label: 'Cafes & Bakery',
    shortLabel: 'Cafes',
    color: '#b45309',
    darkColor: '#fbbf24',
  },
  {
    id: 'hospital',
    label: 'Hospitals',
    shortLabel: 'Hospitals',
    color: '#dc2626',
    darkColor: '#f87171',
  },
  {
    id: 'atm',
    label: 'ATMs & Banks',
    shortLabel: 'ATMs',
    color: '#0369a1',
    darkColor: '#38bdf8',
  },
  {
    id: 'hotel',
    label: 'Hotels & Stays',
    shortLabel: 'Stays',
    color: '#4338ca',
    darkColor: '#818cf8',
  },
  {
    id: 'parking',
    label: 'Parking & Transit',
    shortLabel: 'Parking',
    color: '#57534e',
    darkColor: '#a8a29e',
  },
  {
    id: 'landmark',
    label: 'Landmarks',
    shortLabel: 'Landmarks',
    color: '#15803d',
    darkColor: '#4ade80',
  },
];

export const HAZARD_META: Record<
  LiveHazardType,
  { label: string; color: string; short: string }
> = {
  jam: { label: 'Heavy Traffic Jam', color: '#dc2626', short: 'Jam' },
  closure: { label: 'Roadblock / Landslide', color: '#991b1b', short: 'Closed' },
  accident: { label: 'Accident Reported', color: '#ea580c', short: 'Accident' },
  construction: { label: 'Roadworks / Diversion', color: '#d97706', short: 'Works' },
  waterlogging: { label: 'Waterlogging', color: '#0284c7', short: 'Flooded' },
};

export const INDIA_CITY_PRESETS: CityPreset[] = [
  // Street-Level Bazaar & Market Hubs (z=17)
  {
    id: 'almora-bazaar',
    name: 'Almora Lala Bazaar',
    region: 'Uttarakhand Market',
    lat: 29.5971,
    lng: 79.6591,
    zoom: 17,
    highlight: true,
    isMarket: true,
    elevationM: 1642,
  },
  {
    id: 'chandni-chowk',
    name: 'Chandni Chowk',
    region: 'Old Delhi Market',
    lat: 28.6562,
    lng: 77.2301,
    zoom: 17,
    isMarket: true,
    elevationM: 218,
  },
  {
    id: 'sarojini-market',
    name: 'Sarojini Nagar Market',
    region: 'New Delhi Market',
    lat: 28.5774,
    lng: 77.1965,
    zoom: 17,
    isMarket: true,
    elevationM: 215,
  },
  {
    id: 'paltan-bazaar',
    name: 'Paltan Bazaar',
    region: 'Dehradun Market',
    lat: 30.3212,
    lng: 78.0403,
    zoom: 17,
    highlight: true,
    isMarket: true,
    elevationM: 642,
  },
  // Major Indian Metros
  { id: 'delhi', name: 'New Delhi', region: 'Delhi NCR', lat: 28.6139, lng: 77.209, zoom: 12, elevationM: 216 },
  { id: 'mumbai', name: 'Mumbai', region: 'Maharashtra', lat: 19.076, lng: 72.8777, zoom: 12, elevationM: 14 },
  { id: 'bengaluru', name: 'Bengaluru', region: 'Karnataka', lat: 12.9716, lng: 77.5946, zoom: 12, elevationM: 920 },
  { id: 'hyderabad', name: 'Hyderabad', region: 'Telangana', lat: 17.385, lng: 78.4867, zoom: 12, elevationM: 542 },
  { id: 'chennai', name: 'Chennai', region: 'Tamil Nadu', lat: 13.0827, lng: 80.2707, zoom: 12, elevationM: 6 },
  { id: 'kolkata', name: 'Kolkata', region: 'West Bengal', lat: 22.5726, lng: 88.3639, zoom: 12, elevationM: 9 },
  { id: 'jaipur', name: 'Jaipur', region: 'Rajasthan', lat: 26.9124, lng: 75.7873, zoom: 12, elevationM: 431 },
  { id: 'pune', name: 'Pune', region: 'Maharashtra', lat: 18.5204, lng: 73.8567, zoom: 12, elevationM: 560 },
  // Uttarakhand & Himalayan Hubs
  { id: 'almora', name: 'Almora', region: 'Uttarakhand', lat: 29.5892, lng: 79.6467, zoom: 15, highlight: true, elevationM: 1642 },
  { id: 'dehradun', name: 'Dehradun', region: 'Uttarakhand', lat: 30.3165, lng: 78.0322, zoom: 13, highlight: true, elevationM: 640 },
  { id: 'rishikesh', name: 'Rishikesh', region: 'Uttarakhand', lat: 30.1033, lng: 78.2948, zoom: 13, highlight: true, elevationM: 372 },
  { id: 'haridwar', name: 'Haridwar', region: 'Uttarakhand', lat: 29.9457, lng: 78.1642, zoom: 13, highlight: true, elevationM: 314 },
  { id: 'mussoorie', name: 'Mussoorie', region: 'Uttarakhand', lat: 30.4598, lng: 78.0644, zoom: 14, highlight: true, elevationM: 2005 },
  { id: 'nainital', name: 'Nainital', region: 'Uttarakhand', lat: 29.3919, lng: 79.4542, zoom: 13, highlight: true, elevationM: 2084 },
  { id: 'badrinath', name: 'Badrinath', region: 'Uttarakhand', lat: 30.7433, lng: 79.4938, zoom: 13, highlight: true, elevationM: 3133 },
  { id: 'haldwani', name: 'Haldwani', region: 'Uttarakhand', lat: 29.2183, lng: 79.513, zoom: 13, highlight: true, elevationM: 424 },
];

export const SAMPLE_ROUTES: SampleRoutePreset[] = [
  {
    id: 'almora-bazaar-walk',
    title: 'Almora: Lala Bazaar → Nanda Devi',
    subtitle: 'Street-level multi-path hill bazaar lanes & steps',
    origin: { label: 'Chaughanpata, Almora', address: 'Mall Road, Almora, Uttarakhand', lat: 29.5936, lng: 79.6542 },
    destination: { label: 'Nanda Devi Temple, Almora', address: 'Lala Bazaar, Almora, Uttarakhand', lat: 29.5993, lng: 79.6615 },
    recommendedPreset: 'walk',
    routingProfileOverride: 'foot',
  },
  {
    id: 'chandni-chowk-alleys',
    title: 'Delhi: Red Fort → Fatehpuri Masjid',
    subtitle: 'Chandni Chowk multi-gali pedestrian & bazaar paths',
    origin: { label: 'Red Fort Gate, Delhi', address: 'Chandni Chowk, Old Delhi', lat: 28.6562, lng: 77.2377 },
    destination: { label: 'Fatehpuri Masjid', address: 'Chandni Chowk, Old Delhi', lat: 28.6568, lng: 77.2226 },
    recommendedPreset: 'walk',
    routingProfileOverride: 'foot',
  },
  {
    id: 'ddn-mussoorie',
    title: 'Dehradun → Mussoorie',
    subtitle: 'Classic Uttarakhand steep mountain climb (+1,365 m)',
    origin: { label: 'Clock Tower, Dehradun', address: 'Dehradun, Uttarakhand', lat: 30.3244, lng: 78.0419 },
    destination: { label: 'Mall Road, Mussoorie', address: 'Mussoorie, Uttarakhand', lat: 30.4598, lng: 78.0644 },
    recommendedPreset: 'car',
  },
  {
    id: 'rishikesh-badrinath',
    title: 'Rishikesh → Badrinath',
    subtitle: 'NH-7 Himalayan Char Dham highway via Devprayag',
    origin: { label: 'Rishikesh', address: 'Rishikesh, Uttarakhand', lat: 30.1033, lng: 78.2948 },
    destination: { label: 'Badrinath Temple', address: 'Chamoli, Uttarakhand', lat: 30.7433, lng: 79.4938 },
    stops: [
      { label: 'Devprayag Sangam', address: 'Tehri Garhwal, Uttarakhand', lat: 30.1462, lng: 78.5985 },
    ],
    recommendedPreset: 'suv',
  },
  {
    id: 'delhi-jaipur',
    title: 'New Delhi → Jaipur',
    subtitle: 'NH-48 Golden Triangle expressway run',
    origin: { label: 'India Gate, New Delhi', address: 'New Delhi, Delhi', lat: 28.6129, lng: 77.2295 },
    destination: { label: 'Hawa Mahal, Jaipur', address: 'Jaipur, Rajasthan', lat: 26.9239, lng: 75.8267 },
    recommendedPreset: 'suv',
  },
];

function haversineM(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function buildRealisticCityGrid(
  id: string,
  name: string,
  description: string,
  centerLat: number,
  centerLng: number,
  rows: number,
  cols: number,
  latStep: number,
  lngStep: number,
  seed: number,
  zoom: number,
  landmarks: Record<string, string>
): RoadGraph {
  const nodes: RoadGraph['nodes'] = {};
  const adjacency: RoadGraph['adjacency'] = {};

  let s = seed;
  const rand = () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const nodeId = `n_${r}_${c}`;
      const jitterLat = (rand() - 0.5) * latStep * 0.34;
      const jitterLng = (rand() - 0.5) * lngStep * 0.34;
      const lat = centerLat + (r - (rows - 1) / 2) * latStep + jitterLat;
      const lng = centerLng + (c - (cols - 1) / 2) * lngStep + jitterLng;
      nodes[nodeId] = {
        id: nodeId,
        lat: Number(lat.toFixed(6)),
        lng: Number(lng.toFixed(6)),
        label: landmarks[nodeId],
      };
      adjacency[nodeId] = [];
    }
  }

  const addUndirected = (a: string, b: string, weightScale = 1) => {
    if (!nodes[a] || !nodes[b]) return;
    if (adjacency[a].some((e) => e.to === b)) return;
    const dist = Math.round(haversineM(nodes[a].lat, nodes[a].lng, nodes[b].lat, nodes[b].lng) * weightScale);
    adjacency[a].push({ to: b, weightM: dist });
    adjacency[b].push({ to: a, weightM: dist });
  };

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cur = `n_${r}_${c}`;
      if (c + 1 < cols && (r === 0 || r === rows - 1 || r === Math.floor(rows / 2) || rand() > 0.14)) {
        addUndirected(cur, `n_${r}_${c + 1}`);
      }
      if (r + 1 < rows && (c === 0 || c === cols - 1 || c === Math.floor(cols / 2) || rand() > 0.14)) {
        addUndirected(cur, `n_${r + 1}_${c}`);
      }
      if (r + 1 < rows && c + 1 < cols && rand() > 0.72) {
        addUndirected(cur, `n_${r + 1}_${c + 1}`, 0.96);
      }
      if (r + 1 < rows && c - 1 >= 0 && rand() > 0.78) {
        addUndirected(cur, `n_${r + 1}_${c - 1}`, 0.98);
      }
    }
  }

  return {
    id,
    name,
    description,
    nodes,
    adjacency,
    defaultStartId: `n_1_1`,
    defaultEndId: `n_${rows - 2}_${cols - 2}`,
    center: { lat: centerLat, lng: centerLng },
    zoom,
  };
}

export const BUILTIN_ROAD_GRAPHS: RoadGraph[] = [
  buildRealisticCityGrid(
    'dehradun-valley',
    'Dehradun–Rajpur Valley (Offline Sandbox)',
    '196-node practice grid for instant offline roadblock testing',
    30.325,
    78.045,
    14,
    14,
    0.0065,
    0.0075,
    202607,
    13,
    {
      n_1_1: 'ISBT Dehradun',
      n_6_6: 'Clock Tower',
      n_12_12: 'Rajpur Road Foothills',
      n_12_2: 'FRI Campus',
      n_2_12: 'Haridwar Bypass',
    }
  ),
  buildRealisticCityGrid(
    'central-delhi',
    'Central Delhi Grid (Offline Sandbox)',
    '225-node practice grid for instant road-closure rerouting',
    28.622,
    77.218,
    15,
    15,
    0.0055,
    0.0065,
    99123,
    13,
    {
      n_1_1: 'Dhaula Kuan',
      n_7_7: 'Connaught Place',
      n_13_13: 'Civil Lines',
      n_2_12: 'India Gate',
      n_12_2: 'Karol Bagh',
    }
  ),
];

export const MAP_TILE_LAYERS = {
  daylight: {
    id: 'daylight' as const,
    label: 'Daylight',
    url: '/api/tiles/daylight/{z}/{x}/{y}.png',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; CARTO',
    maxZoom: 19,
  },
  terrain: {
    id: 'terrain' as const,
    label: 'Terrain',
    url: '/api/tiles/terrain/{z}/{x}/{y}.png',
    attribution: '&copy; OpenStreetMap contributors, SRTM | Style: &copy; OpenTopoMap',
    maxZoom: 17,
  },
  satellite: {
    id: 'satellite' as const,
    label: 'Satellite',
    url: '/api/tiles/satellite/{z}/{x}/{y}.png',
    attribution: 'Imagery &copy; Esri, Maxar, Earthstar Geographics',
    maxZoom: 19,
  },
  night: {
    id: 'night' as const,
    label: 'Night',
    url: '/api/tiles/night/{z}/{x}/{y}.png',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; CARTO',
    maxZoom: 19,
  },
};
