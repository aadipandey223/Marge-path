import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const USER_AGENT = 'MargPathOpenNav/2.0 (+https://openstreetmap.org)';

// Bounded in-memory TTL cache to respect public OSM/OSRM/Nominatim/TomTom rate limits
interface CacheEntry {
  expiresAt: number;
  data: unknown;
}
const apiCache = new Map<string, CacheEntry>();
const MAX_CACHE_ENTRIES = 600;

function cacheGet<T>(key: string): T | null {
  const entry = apiCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    apiCache.delete(key);
    return null;
  }
  return entry.data as T;
}

function cacheSet(key: string, data: unknown, ttlMs: number): void {
  if (apiCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = apiCache.keys().next().value;
    if (oldestKey) apiCache.delete(oldestKey);
  }
  apiCache.set(key, { expiresAt: Date.now() + ttlMs, data });
}

function isValidLat(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= -90 && v <= 90;
}

function isValidLng(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= -180 && v <= 180;
}

function parseCoord(raw: unknown): number | null {
  const n = typeof raw === 'number' ? raw : Number(raw);
  return Number.isFinite(n) ? n : null;
}

function sanitizeText(raw: unknown, maxLen = 120): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\u0000-\u001F\u007F<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

function sanitizeUrl(url?: string): string | undefined {
  if (!url || typeof url !== 'string') return undefined;
  const trimmed = url.trim();
  try {
    const u = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
    if (u.protocol === 'http:' || u.protocol === 'https:') {
      return u.toString();
    }
  } catch {
    return undefined;
  }
  return undefined;
}

async function fetchJsonWithTimeout(
  url: string,
  options: RequestInit = {},
  timeoutMs = 9000
): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'application/json',
        ...(options.headers || {}),
      },
    });
    if (!res.ok) {
      throw new Error(`Upstream HTTP ${res.status}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

const OVERPASS_MIRRORS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];

async function queryOverpassFast(ql: string, timeoutMs = 2600): Promise<any> {
  try {
    return await Promise.any(
      OVERPASS_MIRRORS.map(async (endpoint) => {
        const data = await fetchJsonWithTimeout(
          endpoint,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
            },
            body: `data=${encodeURIComponent(ql)}`,
          },
          timeoutMs
        );
        if (data && typeof data === 'object' && Array.isArray((data as any).elements)) {
          return data;
        }
        throw new Error('Invalid Overpass payload');
      })
    );
  } catch {
    return null;
  }
}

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

// ============================================================================
// REAL-TIME SSE CROWD ROAD-HAZARD HUB (ZERO FAKE DATA — ONLY REAL USER REPORTS)
// ============================================================================
type LiveHazardType = 'jam' | 'closure' | 'accident' | 'construction' | 'waterlogging';
const VALID_HAZARD_TYPES = new Set<LiveHazardType>([
  'jam',
  'closure',
  'accident',
  'construction',
  'waterlogging',
]);

interface LiveHazardRecord {
  id: string;
  type: LiveHazardType;
  lat: number;
  lng: number;
  note: string;
  confirmations: number;
  createdAt: number;
  expiresAt: number;
}

const liveHazards = new Map<string, LiveHazardRecord>();
const sseClients = new Set<express.Response>();
const hazardWriteRate = new Map<string, number[]>();
const HAZARD_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours

function pruneExpiredHazards(): LiveHazardRecord[] {
  const now = Date.now();
  for (const [id, rec] of liveHazards.entries()) {
    if (rec.expiresAt <= now) {
      liveHazards.delete(id);
    }
  }
  return Array.from(liveHazards.values()).sort((a, b) => b.createdAt - a.createdAt);
}

function broadcastSseEvent(event: string, data: unknown): void {
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const client of sseClients) {
    try {
      client.write(payload);
    } catch {
      sseClients.delete(client);
    }
  }
}

function checkHazardRateLimit(ip: string): boolean {
  const now = Date.now();
  const windowMs = 10 * 60 * 1000;
  const recent = (hazardWriteRate.get(ip) || []).filter((ts) => now - ts < windowMs);
  if (recent.length >= 15) return false;
  recent.push(now);
  hazardWriteRate.set(ip, recent);
  return true;
}

// ============================================================================
// EXPANDED STREET-LEVEL COMMERCE & POI DISCOVERY ENGINE
// ============================================================================
const VALID_POI_CATEGORIES = new Set([
  'all_shops',
  'ev_charging',
  'general_store',
  'mall',
  'pharmacy',
  'fuel',
  'restaurant',
  'cafe',
  'hospital',
  'police',
  'atm',
  'hotel',
  'parking',
  'landmark',
]);

const NOMINATIM_CATEGORY_QUERIES: Record<string, string[]> = {
  all_shops: ['shop', 'store', 'market', 'bazaar'],
  ev_charging: ['charging station', 'ev charging', 'electric vehicle charging'],
  general_store: ['general store', 'supermarket', 'grocery', 'kirana'],
  mall: ['shopping mall', 'mall', 'market', 'department store'],
  pharmacy: ['pharmacy', 'medical store', 'chemist'],
  fuel: ['fuel', 'petrol pump'],
  restaurant: ['restaurant', 'dhaba', 'food'],
  cafe: ['cafe', 'bakery', 'sweet shop'],
  hospital: ['hospital', 'clinic'],
  police: ['police station', 'police'],
  atm: ['atm', 'bank'],
  hotel: ['hotel', 'resort', 'guest house'],
  parking: ['parking', 'metro station', 'bus stand'],
  landmark: ['temple', 'monument', 'attraction'],
};

const PHOTON_CATEGORY_TERMS: Record<string, { q: string; allowedValues?: Set<string> }> = {
  all_shops: { q: 'shop' },
  ev_charging: { q: 'ev charging station', allowedValues: new Set(['charging_station', 'fuel']) },
  general_store: {
    q: 'general store',
    allowedValues: new Set(['convenience', 'general', 'supermarket', 'greengrocer', 'department_store', 'variety_store']),
  },
  mall: {
    q: 'mall',
    allowedValues: new Set(['mall', 'department_store', 'marketplace', 'shopping_centre', 'supermarket']),
  },
  pharmacy: { q: 'pharmacy', allowedValues: new Set(['pharmacy', 'chemist', 'clinic', 'doctors']) },
  fuel: { q: 'petrol pump', allowedValues: new Set(['fuel', 'charging_station']) },
  restaurant: { q: 'restaurant', allowedValues: new Set(['restaurant', 'cafe', 'fast_food', 'food_court']) },
  cafe: { q: 'bakery', allowedValues: new Set(['cafe', 'bakery', 'confectionery', 'fast_food', 'tea', 'pastry']) },
  hospital: { q: 'hospital', allowedValues: new Set(['hospital', 'clinic', 'pharmacy', 'doctors']) },
  police: { q: 'police station', allowedValues: new Set(['police']) },
  atm: { q: 'atm', allowedValues: new Set(['atm', 'bank']) },
  hotel: { q: 'hotel', allowedValues: new Set(['hotel', 'guest_house', 'resort', 'hostel', 'motel']) },
  parking: { q: 'parking', allowedValues: new Set(['parking', 'station', 'subway_entrance', 'bus_station', 'halt']) },
  landmark: { q: 'temple' },
};

const TOMTOM_CATEGORY_CONFIG: Record<string, { query: string; categorySet?: string }> = {
  all_shops: { query: 'shop', categorySet: '9361,7332,7373' },
  ev_charging: { query: 'electric vehicle charging station', categorySet: '7309' },
  general_store: { query: 'grocery store', categorySet: '7332,9361023' },
  mall: { query: 'shopping mall', categorySet: '7373' },
  pharmacy: { query: 'pharmacy', categorySet: '7326' },
  fuel: { query: 'petrol station', categorySet: '7311' },
  restaurant: { query: 'restaurant', categorySet: '7315' },
  cafe: { query: 'cafe bakery', categorySet: '9376,9361002' },
  hospital: { query: 'hospital', categorySet: '7321' },
  police: { query: 'police station', categorySet: '7322' },
  atm: { query: 'atm bank', categorySet: '7397,7328' },
  hotel: { query: 'hotel', categorySet: '7314' },
  parking: { query: 'parking', categorySet: '7313' },
  landmark: { query: 'tourist attraction temple', categorySet: '7376,7339' },
};

function formatTomTomOpeningHours(oh: any): { text?: string; openNow?: boolean } {
  if (!oh || !Array.isArray(oh.timeRanges) || oh.timeRanges.length === 0) return {};
  try {
    const now = new Date();
    const istOffsetMs = 5.5 * 60 * 60 * 1000;
    const nowIst = new Date(now.getTime() + istOffsetMs);
    const todayStr = nowIst.toISOString().slice(0, 10);
    const curMinutes = nowIst.getUTCHours() * 60 + nowIst.getUTCMinutes();

    for (const tr of oh.timeRanges) {
      const st = tr.startTime;
      const en = tr.endTime;
      if (!st || !en) continue;
      if (st.date === todayStr || en.date === todayStr) {
        const sMin = (Number(st.hour) || 0) * 60 + (Number(st.minute) || 0);
        let eMin = (Number(en.hour) || 0) * 60 + (Number(en.minute) || 0);
        if (en.date !== st.date) eMin += 24 * 60;
        if (sMin === 0 && eMin >= 23 * 60 + 55) {
          return { text: 'Open 24 hours', openNow: true };
        }
        const pad = (n: number) => String(n).padStart(2, '0');
        const openStr = `${pad(st.hour)}:${pad(st.minute)}`;
        const closeStr = `${pad(en.hour)}:${pad(en.minute)}`;
        const isOpen = curMinutes >= sMin && curMinutes <= eMin;
        return {
          text: isOpen ? `Open · Closes ${closeStr}` : `Opens ${openStr} – ${closeStr}`,
          openNow: isOpen,
        };
      }
    }
  } catch {
    // ignore parsing error
  }
  return {};
}

async function searchPoisViaTomTom(
  category: string,
  bbox: { south: number; west: number; north: number; east: number },
  refLat: number,
  refLng: number,
  customQuery?: string
): Promise<any[]> {
  const tomtomKey = (process.env.TOMTOM_API_KEY || '').trim();
  if (!tomtomKey) return [];

  try {
    const cfg = TOMTOM_CATEGORY_CONFIG[category] || { query: category };
    const q = customQuery || cfg.query;
    const isCategoryBrowse = !customQuery && Boolean(cfg.categorySet);
    const baseEndpoint = isCategoryBrowse
      ? `https://api.tomtom.com/search/2/categorySearch/${encodeURIComponent(q)}.json`
      : `https://api.tomtom.com/search/2/poiSearch/${encodeURIComponent(q)}.json`;

    const url = new URL(baseEndpoint);
    url.searchParams.set('key', tomtomKey);
    url.searchParams.set('lat', refLat.toFixed(5));
    url.searchParams.set('lon', refLng.toFixed(5));
    url.searchParams.set('topLeft', `${bbox.north.toFixed(5)},${bbox.west.toFixed(5)}`);
    url.searchParams.set('btmRight', `${bbox.south.toFixed(5)},${bbox.east.toFixed(5)}`);
    url.searchParams.set('limit', '30');
    url.searchParams.set('language', 'en-GB');
    url.searchParams.set('openingHours', 'nextSevenDays');
    if (isCategoryBrowse && cfg.categorySet) {
      url.searchParams.set('categorySet', cfg.categorySet);
    }

    const data: any = await fetchJsonWithTimeout(url.toString(), {}, 6000);
    if (!data || !Array.isArray(data.results)) return [];

    return data.results
      .map((item: any, idx: number) => {
        const pos = item.position;
        if (!pos || !isValidLat(Number(pos.lat)) || !isValidLng(Number(pos.lon))) return null;
        const poi = item.poi || {};
        const addr = item.address || {};
        const oh = formatTomTomOpeningHours(poi.openingHours);
        const name = poi.name || addr.freeformAddress || q;
        const subCategory = poi.categories?.[0] || item.entityType || undefined;
        const evId = item.dataSources?.chargingAvailability?.id || undefined;
        const evConnectors = Array.isArray(item.chargingPark?.connectors)
          ? item.chargingPark.connectors
              .map((c: any) => `${c.connectorType || 'EV'}${c.ratedPowerKW ? ` ${c.ratedPowerKW}kW` : ''}`)
              .slice(0, 3)
              .join(', ')
          : undefined;

        return {
          id: `tt_${item.id || idx}`,
          osmId: String(item.id || idx),
          name: sanitizeText(name, 90),
          category,
          subCategory: subCategory ? sanitizeText(subCategory, 45) : undefined,
          lat: Number(pos.lat),
          lng: Number(pos.lon),
          distanceMeters: Math.round(
            typeof item.dist === 'number' ? item.dist : haversineM(refLat, refLng, Number(pos.lat), Number(pos.lon))
          ),
          chargingAvailabilityId: evId,
          tags: {
            address: addr.freeformAddress ? sanitizeText(addr.freeformAddress, 150) : undefined,
            brand: poi.brands?.[0]?.name ? sanitizeText(poi.brands[0].name, 60) : undefined,
            phone: poi.phone ? sanitizeText(poi.phone, 36) : undefined,
            website: sanitizeUrl(poi.url),
            openingHours: oh.text,
            openNow: oh.openNow,
            fuelTypes: evConnectors || undefined,
            shopType: subCategory ? sanitizeText(subCategory, 45) : undefined,
          },
        };
      })
      .filter(Boolean);
  } catch {
    return [];
  }
}

async function searchAlongRouteViaTomTom(
  category: string,
  routePts: { lat: number; lng: number }[],
  customQuery?: string
): Promise<any[]> {
  const tomtomKey = (process.env.TOMTOM_API_KEY || '').trim();
  if (!tomtomKey || routePts.length < 2) return [];

  try {
    const cfg = TOMTOM_CATEGORY_CONFIG[category] || { query: category };
    const q = customQuery || cfg.query;
    const step = Math.max(1, Math.floor(routePts.length / 80));
    const sampled = routePts.filter((_, i) => i % step === 0 || i === routePts.length - 1).slice(0, 90);

    const url = new URL(
      `https://api.tomtom.com/search/2/searchAlongRoute/${encodeURIComponent(q)}.json`
    );
    url.searchParams.set('key', tomtomKey);
    url.searchParams.set('maxDetourTime', '900');
    url.searchParams.set('limit', '20');
    url.searchParams.set('language', 'en-GB');
    url.searchParams.set('openingHours', 'nextSevenDays');
    if (!customQuery && cfg.categorySet) {
      url.searchParams.set('categorySet', cfg.categorySet);
    }

    const data: any = await fetchJsonWithTimeout(
      url.toString(),
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          route: {
            points: sampled.map((p) => ({ lat: p.lat, lon: p.lng })),
          },
        }),
      },
      6500
    );

    if (!data || !Array.isArray(data.results)) return [];
    return data.results
      .map((item: any, idx: number) => {
        const pos = item.position;
        if (!pos || !isValidLat(Number(pos.lat)) || !isValidLng(Number(pos.lon))) return null;
        const poi = item.poi || {};
        const addr = item.address || {};
        const oh = formatTomTomOpeningHours(poi.openingHours);
        const subCategory = poi.categories?.[0] || undefined;
        const evId = item.dataSources?.chargingAvailability?.id || undefined;
        const evConnectors = Array.isArray(item.chargingPark?.connectors)
          ? item.chargingPark.connectors
              .map((c: any) => `${c.connectorType || 'EV'}${c.ratedPowerKW ? ` ${c.ratedPowerKW}kW` : ''}`)
              .slice(0, 3)
              .join(', ')
          : undefined;

        return {
          id: `tt_ar_${item.id || idx}`,
          osmId: String(item.id || idx),
          name: sanitizeText(poi.name || addr.freeformAddress || q, 90),
          category,
          subCategory: subCategory ? sanitizeText(subCategory, 45) : undefined,
          lat: Number(pos.lat),
          lng: Number(pos.lon),
          distanceMeters: Math.round(Number(item.detourOffset) || Number(item.dist) || 0),
          detourTimeSec: typeof item.detourTime === 'number' ? Math.max(0, Math.round(item.detourTime)) : undefined,
          chargingAvailabilityId: evId,
          tags: {
            address: addr.freeformAddress ? sanitizeText(addr.freeformAddress, 150) : undefined,
            brand: poi.brands?.[0]?.name ? sanitizeText(poi.brands[0].name, 60) : undefined,
            phone: poi.phone ? sanitizeText(poi.phone, 36) : undefined,
            website: sanitizeUrl(poi.url),
            openingHours: oh.text,
            openNow: oh.openNow,
            fuelTypes: evConnectors || undefined,
            shopType: subCategory ? sanitizeText(subCategory, 45) : undefined,
          },
        };
      })
      .filter(Boolean);
  } catch {
    return [];
  }
}

function inferShopSubCategory(tags: Record<string, string>, fallback?: string): string | undefined {
  if (tags.shop && tags.shop !== 'yes') return tags.shop.replace(/_/g, ' ');
  if (tags.amenity && tags.amenity !== 'yes') return tags.amenity.replace(/_/g, ' ');
  if (tags.tourism) return tags.tourism.replace(/_/g, ' ');
  return fallback;
}

function buildMicroOverpassPoiQuery(
  category: string,
  bbox: { south: number; west: number; north: number; east: number },
  customQuery?: string
): string | null {
  const b = `${bbox.south.toFixed(5)},${bbox.west.toFixed(5)},${bbox.north.toFixed(5)},${bbox.east.toFixed(5)}`;
  if (customQuery) {
    // Only use safe alphanumeric characters in Overpass regex
    const safeRe = customQuery.replace(/[^a-zA-Z0-9\s-]/g, '').trim();
    if (safeRe.length < 2) return null;
    return `[out:json][timeout:4];(nwr["name"~"${safeRe}",i](${b});nwr["shop"~"${safeRe}",i](${b}););out center 55;`;
  }
  switch (category) {
    case 'all_shops':
      return `[out:json][timeout:4];(nwr["shop"](${b});nwr["amenity"="marketplace"](${b}););out center 75;`;
    case 'general_store':
      return `[out:json][timeout:4];(nwr["shop"~"^(convenience|general|supermarket|grocery|greengrocer|department_store|variety_store)$"](${b}););out center 60;`;
    case 'mall':
      return `[out:json][timeout:4];(nwr["shop"~"^(mall|department_store|supermarket)$"](${b});nwr["amenity"="marketplace"](${b}););out center 45;`;
    case 'pharmacy':
      return `[out:json][timeout:4];(nwr["amenity"="pharmacy"](${b});nwr["shop"="chemist"](${b}););out center 45;`;
    case 'hospital':
      return `[out:json][timeout:4];(nwr["amenity"~"^(hospital|clinic)$"](${b}););out center 45;`;
    case 'police':
      return `[out:json][timeout:4];(nwr["amenity"="police"](${b}););out center 35;`;
    case 'cafe':
      return `[out:json][timeout:4];(nwr["amenity"~"^(cafe|fast_food|ice_cream)$"](${b});nwr["shop"~"^(bakery|confectionery|pastry|tea)$"](${b}););out center 55;`;
    case 'restaurant':
      return `[out:json][timeout:4];(nwr["amenity"~"^(restaurant|fast_food|food_court|cafe)$"](${b}););out center 55;`;
    case 'parking':
      return `[out:json][timeout:4];(nwr["amenity"~"^(parking|bus_station)$"](${b});nwr["railway"~"^(station|subway_entrance)$"](${b}););out center 45;`;
    default:
      return null;
  }
}

async function searchPoisViaOverpassMicro(
  category: string,
  bbox: { south: number; west: number; north: number; east: number },
  refLat: number,
  refLng: number,
  customQuery?: string
): Promise<any[]> {
  // Enforce tight micro-bbox (<= 0.018 deg ~ 2 km) so Overpass executes cleanly in < 2s
  if (bbox.north - bbox.south > 0.018 || bbox.east - bbox.west > 0.018) {
    return [];
  }
  const ql = buildMicroOverpassPoiQuery(category, bbox, customQuery);
  if (!ql) return [];

  const data = await queryOverpassFast(ql, 2600);
  if (!data || !Array.isArray(data.elements)) return [];

  const out: any[] = [];
  for (const el of data.elements) {
    const elLat = el.type === 'node' ? el.lat : el.center?.lat;
    const elLng = el.type === 'node' ? el.lon : el.center?.lon;
    if (!isValidLat(elLat) || !isValidLng(elLng)) continue;

    const tags = el.tags || {};
    const subCat = inferShopSubCategory(tags, category);
    const rawName = tags.name || tags['name:en'] || tags.brand || (subCat ? `${subCat} shop` : null);
    if (!rawName) continue;

    const addrParts = [
      tags['addr:housenumber'],
      tags['addr:street'],
      tags['addr:suburb'] || tags['addr:locality'],
      tags['addr:city'],
    ].filter(Boolean);

    out.push({
      id: `ovp_${el.type}_${el.id}`,
      osmId: String(el.id),
      name: String(rawName),
      category,
      subCategory: subCat,
      lat: Number(elLat),
      lng: Number(elLng),
      distanceMeters: Math.round(haversineM(refLat, refLng, elLat, elLng)),
      tags: {
        address: addrParts.join(', ') || undefined,
        brand: tags.brand || tags.operator || undefined,
        cuisine: tags.cuisine ? String(tags.cuisine).replace(/;/g, ', ').replace(/_/g, ' ') : undefined,
        openingHours: tags.opening_hours || undefined,
        phone: tags.phone || tags['contact:phone'] || undefined,
        website: sanitizeUrl(tags.website || tags['contact:website']),
        elevation: tags.ele ? `${tags.ele} m` : undefined,
        shopType: tags.shop ? String(tags.shop).replace(/_/g, ' ') : undefined,
      },
    });
  }
  return out;
}

async function searchPoisViaNominatim(
  category: string,
  bbox: { south: number; west: number; north: number; east: number },
  refLat: number,
  refLng: number,
  limit = 25,
  customQuery?: string
): Promise<any[]> {
  const queries = customQuery
    ? [customQuery]
    : NOMINATIM_CATEGORY_QUERIES[category] || [category];
  const collected: any[] = [];
  const seen = new Set<string>();

  for (const term of queries) {
    try {
      const url = new URL('https://nominatim.openstreetmap.org/search');
      url.searchParams.set('q', term);
      url.searchParams.set('format', 'jsonv2');
      url.searchParams.set('bounded', '1');
      url.searchParams.set('countrycodes', 'in');
      url.searchParams.set('extratags', '1');
      url.searchParams.set('addressdetails', '1');
      url.searchParams.set('limit', String(limit));
      url.searchParams.set(
        'viewbox',
        `${bbox.west.toFixed(4)},${bbox.north.toFixed(4)},${bbox.east.toFixed(4)},${bbox.south.toFixed(4)}`
      );

      const data: any = await fetchJsonWithTimeout(url.toString(), {}, 6500);
      if (!Array.isArray(data)) continue;

      for (const item of data) {
        const elLat = Number(item.lat);
        const elLng = Number(item.lon);
        if (!isValidLat(elLat) || !isValidLng(elLng)) continue;

        const name = item.name || item.display_name?.split(',')[0] || term;
        const key = `${String(name).toLowerCase()}_${elLat.toFixed(4)}_${elLng.toFixed(4)}`;
        if (seen.has(key)) continue;
        seen.add(key);

        const ext = item.extratags || {};
        const fuelKeys = Object.keys(ext)
          .filter((k) => k.startsWith('fuel:') && ext[k] === 'yes')
          .map((k) => k.replace('fuel:', '').replace(/_/g, ' ').toUpperCase());

        collected.push({
          id: `nom_${item.osm_type || 'n'}_${item.osm_id || item.place_id}`,
          osmId: String(item.osm_id || item.place_id),
          name: String(name),
          category,
          subCategory: (item.type || item.category || undefined)?.replace(/_/g, ' '),
          lat: elLat,
          lng: elLng,
          distanceMeters: Math.round(haversineM(refLat, refLng, elLat, elLng)),
          tags: {
            address: item.display_name || undefined,
            brand: ext.brand || ext.operator || undefined,
            cuisine: ext.cuisine ? String(ext.cuisine).replace(/;/g, ', ').replace(/_/g, ' ') : undefined,
            openingHours: ext.opening_hours || undefined,
            fuelTypes: fuelKeys.length > 0 ? fuelKeys.join(', ') : undefined,
            phone: ext.phone || ext['contact:phone'] || undefined,
            website: sanitizeUrl(ext.website || ext['contact:website']),
            elevation: ext.ele ? `${ext.ele} m` : undefined,
            shopType: item.category === 'shop' ? String(item.type || '').replace(/_/g, ' ') : undefined,
          },
        });
      }

      if (collected.length >= 20) break;
    } catch {
      // Try next term
    }
  }

  return collected;
}

async function searchPoisViaPhoton(
  category: string,
  bbox: { south: number; west: number; north: number; east: number },
  refLat: number,
  refLng: number,
  customQuery?: string
): Promise<any[]> {
  const cfg = customQuery
    ? { q: customQuery }
    : PHOTON_CATEGORY_TERMS[category] || { q: category };
  try {
    const url = new URL('https://photon.komoot.io/api/');
    url.searchParams.set('q', cfg.q);
    url.searchParams.set('lang', 'en');
    url.searchParams.set('limit', '25');
    url.searchParams.set('lat', refLat.toFixed(4));
    url.searchParams.set('lon', refLng.toFixed(4));
    url.searchParams.set(
      'bbox',
      `${bbox.west.toFixed(4)},${bbox.south.toFixed(4)},${bbox.east.toFixed(4)},${bbox.north.toFixed(4)}`
    );
    const data: any = await fetchJsonWithTimeout(url.toString(), {}, 6000);
    if (!data || !Array.isArray(data.features)) return [];

    const seen = new Set<string>();
    return data.features
      .map((f: any, idx: number) => {
        const p = f.properties || {};
        const coords = f.geometry?.coordinates;
        if (!Array.isArray(coords) || coords.length < 2) return null;
        if (!customQuery && cfg.allowedValues && p.osm_value && !cfg.allowedValues.has(p.osm_value)) {
          const nm = String(p.name || '').toLowerCase();
          if (!nm.includes(cfg.q.split(' ')[0])) return null;
        }
        const elLat = Number(coords[1]);
        const elLng = Number(coords[0]);
        if (!isValidLat(elLat) || !isValidLng(elLng)) return null;
        const name = p.name || p.street || cfg.q;
        const key = `${String(name).toLowerCase()}_${elLat.toFixed(4)}_${elLng.toFixed(4)}`;
        if (seen.has(key)) return null;
        seen.add(key);

        const addrParts = [p.street, p.locality, p.district, p.city, p.state].filter(Boolean);
        return {
          id: `ph_${p.osm_id || idx}_${elLat.toFixed(4)}`,
          osmId: String(p.osm_id || idx),
          name: String(name),
          category,
          subCategory: (p.osm_value || p.osm_key || undefined)?.replace(/_/g, ' '),
          lat: elLat,
          lng: elLng,
          distanceMeters: Math.round(haversineM(refLat, refLng, elLat, elLng)),
          tags: {
            address: addrParts.join(', ') || undefined,
            shopType: p.osm_key === 'shop' ? String(p.osm_value || '').replace(/_/g, ' ') : undefined,
          },
        };
      })
      .filter(Boolean);
  } catch {
    return [];
  }
}

function deduplicatePois(items: any[]): any[] {
  const unique: any[] = [];
  for (const poi of items) {
    const nm = String(poi.name || '').trim().toLowerCase();
    const dup = unique.some(
      (u) =>
        (String(u.name || '').trim().toLowerCase() === nm &&
          haversineM(u.lat, u.lng, poi.lat, poi.lng) < 45) ||
        haversineM(u.lat, u.lng, poi.lat, poi.lng) < 16
    );
    if (!dup) unique.push(poi);
  }
  return unique;
}

// ============================================================================
// STREET-LEVEL MULTI-PATH & PROFILE-AWARE ROUTING HELPERS
// ============================================================================
function mapOsrmRoute(r: any, idx: number, safeProfile: string) {
  const coordinates: [number, number][] = (r.geometry?.coordinates || []).map(
    (pt: [number, number]) => [pt[1], pt[0]]
  );
  const steps: any[] = [];
  const legDistancesM: number[] = [];
  let cumulativeDist = 0;
  let hasSteps = false;

  for (const leg of r.legs || []) {
    legDistancesM.push(leg.distance || 0);
    for (const st of leg.steps || []) {
      const stepGeom: [number, number][] = (st.geometry?.coordinates || []).map(
        (pt: [number, number]) => [pt[1], pt[0]]
      );
      const roadName = st.name || '';
      const modeStr = String(st.mode || '');
      if (
        modeStr === 'pushing bike' ||
        /steps|stairs|stairway|ghat|pedestrian/i.test(roadName)
      ) {
        hasSteps = true;
      }
      steps.push({
        id: `step_${idx}_${steps.length}`,
        roadName,
        ref: st.ref || undefined,
        mode: modeStr || undefined,
        distanceMeters: st.distance || 0,
        defaultDurationSec: st.duration || 0,
        maneuver: {
          type: st.maneuver?.type || 'continue',
          modifier: st.maneuver?.modifier || undefined,
          location: st.maneuver?.location || [0, 0],
          exit: st.maneuver?.exit || undefined,
        },
        geometry: stepGeom,
        cumulativeDistanceM: cumulativeDist,
      });
      cumulativeDist += st.distance || 0;
    }
  }

  const legSummaries = (r.legs || []).map((l: any) => l.summary).filter(Boolean);
  const namedRoads = Array.from(
    new Set(steps.map((s) => s.roadName).filter((n) => n && n.length > 2))
  ).slice(0, 3);
  const summary =
    legSummaries.length > 0
      ? legSummaries.join(' · ')
      : namedRoads.length > 0
      ? namedRoads.join(' → ')
      : `Path ${idx + 1}`;

  let pathTag = 'Main Road';
  if (safeProfile === 'foot') {
    pathTag = hasSteps ? 'Bazaar Steps / Footpath' : 'Pedestrian / Market Lane';
  } else if (safeProfile === 'cycling') {
    pathTag = 'Narrow Lane / Alley';
  } else if (idx > 0) {
    pathTag = 'Alternate Corridor';
  }

  return {
    id: `route_${safeProfile}_${idx}_${Math.round(r.distance)}_${coordinates.length}`,
    index: idx,
    summary,
    pathTag,
    hasSteps,
    profile: safeProfile,
    distanceMeters: r.distance || 0,
    defaultDurationSec: r.duration || 0,
    coordinates,
    steps,
    legDistancesM,
  };
}

async function fetchOsrmSingle(
  coords: { lat: number; lng: number }[],
  safeProfile: string,
  wantAlternatives: boolean
): Promise<any | null> {
  const coordStr = coords.map((c) => `${c.lng.toFixed(5)},${c.lat.toFixed(5)}`).join(';');
  const fossgisService =
    safeProfile === 'cycling'
      ? 'routed-bike'
      : safeProfile === 'foot'
      ? 'routed-foot'
      : 'routed-car';

  const queryParams = `overview=full&geometries=geojson&steps=true&alternatives=${
    wantAlternatives ? '3' : 'false'
  }`;

  // Prioritize FOSSGIS for foot & cycling because router.project-osrm.org only runs a car profile!
  const candidateUrls =
    safeProfile === 'driving'
      ? [
          `https://router.project-osrm.org/route/v1/driving/${coordStr}?${queryParams}`,
          `https://routing.openstreetmap.de/routed-car/route/v1/driving/${coordStr}?${queryParams}`,
        ]
      : [
          `https://routing.openstreetmap.de/${fossgisService}/route/v1/driving/${coordStr}?${queryParams}`,
          `https://router.project-osrm.org/route/v1/${safeProfile}/${coordStr}?${queryParams}`,
        ];

  for (const url of candidateUrls) {
    try {
      const data: any = await fetchJsonWithTimeout(url, {}, 9500);
      if (data && data.code === 'Ok' && Array.isArray(data.routes) && data.routes.length > 0) {
        return data;
      }
    } catch {
      // Try next mirror
    }
  }
  return null;
}

function mapTomTomManeuver(maneuver: string): { type: string; modifier?: string } {
  const m = String(maneuver || '').toUpperCase();
  if (m === 'DEPART') return { type: 'depart' };
  if (m === 'ARRIVE' || m === 'ARRIVE_LEFT' || m === 'ARRIVE_RIGHT') return { type: 'arrive' };
  if (m.includes('ROUNDABOUT')) return { type: 'roundabout' };
  if (m === 'TURN_LEFT') return { type: 'turn', modifier: 'left' };
  if (m === 'TURN_RIGHT') return { type: 'turn', modifier: 'right' };
  if (m === 'SHARP_LEFT') return { type: 'turn', modifier: 'sharp left' };
  if (m === 'SHARP_RIGHT') return { type: 'turn', modifier: 'sharp right' };
  if (m === 'BEAR_LEFT' || m === 'KEEP_LEFT' || m === 'TAKE_EXIT_LEFT') return { type: 'turn', modifier: 'slight left' };
  if (m === 'BEAR_RIGHT' || m === 'KEEP_RIGHT' || m === 'TAKE_EXIT_RIGHT') return { type: 'turn', modifier: 'slight right' };
  if (m === 'MAKE_UTURN') return { type: 'turn', modifier: 'uturn' };
  if (m.includes('MERGE')) return { type: 'merge' };
  if (m.includes('EXIT') || m.includes('RAMP')) return { type: 'off ramp', modifier: m.includes('LEFT') ? 'left' : 'right' };
  return { type: 'continue', modifier: 'straight' };
}

async function fetchTomTomRoutes(
  coords: { lat: number; lng: number }[],
  safeProfile: string,
  options: {
    routeType: 'fastest' | 'eco' | 'shortest';
    avoidTolls: boolean;
    avoidMotorways: boolean;
    avoidUnpaved: boolean;
    departAt?: string;
  }
): Promise<any[] | null> {
  const tomtomKey = (process.env.TOMTOM_API_KEY || '').trim();
  if (!tomtomKey) return null;

  try {
    const locStr = coords.map((c) => `${c.lat.toFixed(5)},${c.lng.toFixed(5)}`).join(':');
    const url = new URL(`https://api.tomtom.com/routing/1/calculateRoute/${locStr}/json`);
    url.searchParams.set('key', tomtomKey);
    url.searchParams.set('traffic', 'true');
    url.searchParams.set('routeType', options.routeType);
    url.searchParams.set(
      'travelMode',
      safeProfile === 'foot' ? 'pedestrian' : safeProfile === 'cycling' ? 'bicycle' : 'car'
    );
    url.searchParams.set('instructionsType', 'text');
    url.searchParams.set('language', 'en-GB');
    url.searchParams.set('computeTravelTimeFor', 'all');
    if (coords.length === 2) {
      url.searchParams.set('maxAlternatives', '2');
    }
    url.searchParams.append('sectionType', 'traffic');
    url.searchParams.append('sectionType', 'tollRoad');
    url.searchParams.append('sectionType', 'motorway');
    url.searchParams.append('sectionType', 'unpaved');
    if (options.avoidTolls) url.searchParams.append('avoid', 'tollRoads');
    if (options.avoidMotorways) url.searchParams.append('avoid', 'motorways');
    if (options.avoidUnpaved) url.searchParams.append('avoid', 'unpavedRoads');
    if (options.departAt && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(options.departAt)) {
      url.searchParams.set('departAt', options.departAt);
    }

    const data: any = await fetchJsonWithTimeout(url.toString(), {}, 9500);
    if (!data || !Array.isArray(data.routes) || data.routes.length === 0) return null;

    return data.routes.map((r: any, idx: number) => {
      const coordinates: [number, number][] = [];
      const legDistancesM: number[] = [];
      for (const leg of r.legs || []) {
        legDistancesM.push(Number(leg.summary?.lengthInMeters) || 0);
        for (const pt of leg.points || []) {
          if (isValidLat(Number(pt.latitude)) && isValidLng(Number(pt.longitude))) {
            coordinates.push([Number(pt.latitude), Number(pt.longitude)]);
          }
        }
      }

      const rawInstructions = Array.isArray(r.guidance?.instructions) ? r.guidance.instructions : [];
      const steps: any[] = rawInstructions.map((inst: any, sIdx: number) => {
        const nextInst = rawInstructions[sIdx + 1];
        const offsetM = Number(inst.routeOffsetInMeters) || 0;
        const nextOffsetM = nextInst
          ? Number(nextInst.routeOffsetInMeters) || offsetM
          : Number(r.summary?.lengthInMeters) || offsetM;
        const distM = Math.max(0, nextOffsetM - offsetM);
        const timeS = Number(inst.travelTimeInSeconds) || 0;
        const nextTimeS = nextInst
          ? Number(nextInst.travelTimeInSeconds) || timeS
          : Number(r.summary?.travelTimeInSeconds) || timeS;
        const durS = Math.max(0, nextTimeS - timeS);
        const ptLat = Number(inst.point?.latitude) || coordinates[0]?.[0] || 0;
        const ptLng = Number(inst.point?.longitude) || coordinates[0]?.[1] || 0;
        const mappedManeuver = mapTomTomManeuver(inst.maneuver);
        const roadName = sanitizeText(inst.street || inst.roadNumbers?.[0] || '', 80);

        return {
          id: `tt_step_${idx}_${sIdx}`,
          instruction: sanitizeText(inst.message || '', 160),
          roadName,
          ref: inst.roadNumbers?.[0] ? sanitizeText(inst.roadNumbers[0], 24) : undefined,
          mode: safeProfile,
          distanceMeters: distM,
          defaultDurationSec: durS,
          maneuver: {
            type: mappedManeuver.type,
            modifier: mappedManeuver.modifier,
            location: [ptLng, ptLat],
            exit: typeof inst.roundaboutExitNumber === 'number' ? inst.roundaboutExitNumber : undefined,
          },
          geometry: [[ptLat, ptLng]],
          cumulativeDistanceM: offsetM,
        };
      });

      const sections = Array.isArray(r.sections) ? r.sections : [];
      const hasTollRoad = sections.some((s: any) => s.sectionType === 'TOLL_ROAD');
      const hasUnpaved = sections.some((s: any) => s.sectionType === 'UNPAVED');

      // Convert TomTom TRAFFIC sections into exact polyline traffic segments
      const trafficIntervals: { startIdx: number; endIdx: number; level: 'moderate' | 'heavy' | 'severe' }[] = [];
      for (const s of sections) {
        if (s.sectionType === 'TRAFFIC' && typeof s.startPointIndex === 'number' && typeof s.endPointIndex === 'number') {
          const mag = Number(s.magnitudeOfDelay) || 1;
          const level = mag >= 3 ? 'severe' : mag === 2 ? 'heavy' : 'moderate';
          trafficIntervals.push({
            startIdx: Math.max(0, s.startPointIndex),
            endIdx: Math.min(coordinates.length - 1, s.endPointIndex),
            level,
          });
        }
      }
      trafficIntervals.sort((a, b) => a.startIdx - b.startIdx);

      const liveTrafficSegments: any[] = [];
      let cursor = 0;
      for (const iv of trafficIntervals) {
        if (iv.startIdx > cursor) {
          liveTrafficSegments.push({
            startIdx: cursor,
            endIdx: iv.startIdx,
            currentSpeedKmh: 0,
            freeFlowSpeedKmh: 0,
            congestionLevel: 'free',
          });
        }
        liveTrafficSegments.push({
          startIdx: iv.startIdx,
          endIdx: iv.endIdx,
          currentSpeedKmh: 0,
          freeFlowSpeedKmh: 0,
          congestionLevel: iv.level,
        });
        cursor = Math.max(cursor, iv.endIdx);
      }
      if (coordinates.length > 1 && cursor < coordinates.length - 1) {
        liveTrafficSegments.push({
          startIdx: cursor,
          endIdx: coordinates.length - 1,
          currentSpeedKmh: 0,
          freeFlowSpeedKmh: 0,
          congestionLevel: 'free',
        });
      }

      const namedRoads = Array.from(
        new Set(steps.map((s) => s.roadName).filter((n) => n && n.length > 2))
      ).slice(0, 2);
      const summary = namedRoads.length > 0 ? namedRoads.join(' · ') : `Route ${idx + 1}`;
      const pathTag =
        idx === 0
          ? options.routeType === 'eco'
            ? 'Eco Traffic Route'
            : options.routeType === 'shortest'
            ? 'Shortest Route'
            : 'Fastest Live Traffic'
          : 'Alternate Corridor';

      const sum = r.summary || {};
      const distanceMeters = Number(sum.lengthInMeters) || 0;
      const liveDurationSec = Number(sum.travelTimeInSeconds) || 0;
      const noTrafficDurationSec = Number(sum.noTrafficTravelTimeInSeconds) || liveDurationSec;
      const trafficDelaySec =
        typeof sum.trafficDelayInSeconds === 'number'
          ? Math.max(0, Math.round(sum.trafficDelayInSeconds))
          : Math.max(0, Math.round(liveDurationSec - noTrafficDurationSec));

      return {
        id: `tt_route_${safeProfile}_${idx}_${Math.round(distanceMeters)}_${coordinates.length}`,
        index: idx,
        summary,
        pathTag,
        hasSteps: false,
        hasTollRoad,
        hasUnpaved,
        routeType: options.routeType,
        provider: 'tomtom',
        trafficDelaySec,
        noTrafficDurationSec,
        liveTrafficSegments,
        profile: safeProfile,
        distanceMeters,
        defaultDurationSec: liveDurationSec,
        coordinates,
        steps,
        legDistancesM,
      };
    });
  } catch {
    return null;
  }
}

function routesLookDistinct(a: { distanceMeters: number; coordinates: [number, number][] }, b: { distanceMeters: number; coordinates: [number, number][] }): boolean {
  if (a.coordinates.length < 3 || b.coordinates.length < 3) return false;
  const aMid = a.coordinates[Math.floor(a.coordinates.length / 2)];
  const bMid = b.coordinates[Math.floor(b.coordinates.length / 2)];
  const midGap = haversineM(aMid[0], aMid[1], bMid[0], bMid[1]);
  const aQ1 = a.coordinates[Math.floor(a.coordinates.length / 3)];
  const bQ1 = b.coordinates[Math.floor(b.coordinates.length / 3)];
  const q1Gap = haversineM(aQ1[0], aQ1[1], bQ1[0], bQ1[1]);
  const distDiff = Math.abs(a.distanceMeters - b.distanceMeters);
  return midGap > 38 || q1Gap > 38 || distDiff > 90;
}

async function fetchOsrmRoadPolyline(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
  profile: 'driving' | 'foot' = 'driving'
): Promise<[number, number][]> {
  const coordStr = `${a.lng.toFixed(5)},${a.lat.toFixed(5)};${b.lng.toFixed(5)},${b.lat.toFixed(5)}`;
  const urls =
    profile === 'foot'
      ? [
          `https://routing.openstreetmap.de/routed-foot/route/v1/driving/${coordStr}?overview=full&geometries=geojson`,
          `https://routing.openstreetmap.de/routed-bike/route/v1/driving/${coordStr}?overview=full&geometries=geojson`,
        ]
      : [
          `https://router.project-osrm.org/route/v1/driving/${coordStr}?overview=full&geometries=geojson`,
          `https://routing.openstreetmap.de/routed-car/route/v1/driving/${coordStr}?overview=full&geometries=geojson`,
        ];
  for (const url of urls) {
    try {
      const data: any = await fetchJsonWithTimeout(url, {}, 5500);
      const coords = data?.routes?.[0]?.geometry?.coordinates;
      if (Array.isArray(coords) && coords.length >= 2) {
        return coords.map((pt: [number, number]) => [pt[1], pt[0]]);
      }
    } catch {
      // try next mirror
    }
  }
  return [];
}

async function buildOsrmLiveRoadGraph(
  centerLat: number,
  centerLng: number,
  includeFootways = false
) {
  const dLat = includeFootways ? 0.006 : 0.022;
  const dLng = includeFootways ? 0.007 : 0.025;
  const profile = includeFootways ? 'foot' : 'driving';

  const pairs: [{ lat: number; lng: number }, { lat: number; lng: number }][] = [
    [{ lat: centerLat - dLat, lng: centerLng - dLng }, { lat: centerLat + dLat, lng: centerLng + dLng }],
    [{ lat: centerLat + dLat, lng: centerLng - dLng }, { lat: centerLat - dLat, lng: centerLng + dLng }],
    [{ lat: centerLat, lng: centerLng - dLng }, { lat: centerLat, lng: centerLng + dLng }],
    [{ lat: centerLat - dLat, lng: centerLng }, { lat: centerLat + dLat, lng: centerLng }],
    [{ lat: centerLat - dLat * 0.6, lng: centerLng - dLng }, { lat: centerLat - dLat * 0.6, lng: centerLng + dLng }],
    [{ lat: centerLat + dLat * 0.6, lng: centerLng - dLng }, { lat: centerLat + dLat * 0.6, lng: centerLng + dLng }],
    [{ lat: centerLat - dLat, lng: centerLng - dLng * 0.6 }, { lat: centerLat + dLat, lng: centerLng - dLng * 0.6 }],
    [{ lat: centerLat - dLat, lng: centerLng + dLng * 0.6 }, { lat: centerLat + dLat, lng: centerLng + dLng * 0.6 }],
  ];

  const polylines = await Promise.all(pairs.map(([a, b]) => fetchOsrmRoadPolyline(a, b, profile)));

  const nodes: Record<string, { id: string; lat: number; lng: number }> = {};
  const adjacency: Record<string, { to: string; weightM: number }[]> = {};
  const qScale = includeFootways ? 5500 : 2200;
  const quantize = (lat: number, lng: number) =>
    `${Math.round(lat * qScale)}_${Math.round(lng * qScale)}`;

  for (const line of polylines) {
    if (line.length < 2) continue;
    let prevId: string | null = null;
    for (let i = 0; i < line.length; i++) {
      const [lat, lng] = line[i];
      const qid = quantize(lat, lng);
      if (!nodes[qid]) {
        nodes[qid] = { id: qid, lat, lng };
        adjacency[qid] = [];
      }
      if (prevId && prevId !== qid) {
        const a = nodes[prevId];
        const b = nodes[qid];
        const dist = Math.max(5, Math.round(haversineM(a.lat, a.lng, b.lat, b.lng)));
        if (!adjacency[prevId].some((e) => e.to === qid)) {
          adjacency[prevId].push({ to: qid, weightM: dist });
        }
        if (!adjacency[qid].some((e) => e.to === prevId)) {
          adjacency[qid].push({ to: prevId, weightM: dist });
        }
      }
      prevId = qid;
    }
  }

  const visited = new Set<string>();
  let largestComp: string[] = [];
  for (const id of Object.keys(nodes)) {
    if (visited.has(id)) continue;
    const comp: string[] = [];
    const queue = [id];
    visited.add(id);
    while (queue.length > 0) {
      const cur = queue.shift()!;
      comp.push(cur);
      for (const edge of adjacency[cur] || []) {
        if (!visited.has(edge.to)) {
          visited.add(edge.to);
          queue.push(edge.to);
        }
      }
    }
    if (comp.length > largestComp.length) largestComp = comp;
  }

  if (largestComp.length < 10) return null;

  const compSet = new Set(largestComp);
  const finalNodes: Record<string, { id: string; lat: number; lng: number }> = {};
  const finalAdj: Record<string, { to: string; weightM: number }[]> = {};
  let swId = largestComp[0];
  let neId = largestComp[0];
  let minScore = Infinity;
  let maxScore = -Infinity;

  for (const id of largestComp) {
    const n = nodes[id];
    finalNodes[id] = n;
    finalAdj[id] = (adjacency[id] || []).filter((e) => compSet.has(e.to));
    const sc = n.lat + n.lng;
    if (sc < minScore) {
      minScore = sc;
      swId = id;
    }
    if (sc > maxScore) {
      maxScore = sc;
      neId = id;
    }
  }

  return {
    id: `osrm_live_${includeFootways ? 'bazaar_' : ''}${centerLat.toFixed(3)}_${centerLng.toFixed(3)}`,
    name: `${includeFootways ? 'Live Bazaar Streets' : 'Live Roads'} (${largestComp.length} junctions)`,
    description: `Real ${includeFootways ? 'pedestrian & market' : 'street'} network extracted around ${centerLat.toFixed(3)}°N, ${centerLng.toFixed(3)}°E`,
    nodes: finalNodes,
    adjacency: finalAdj,
    defaultStartId: swId,
    defaultEndId: neId,
    center: { lat: centerLat, lng: centerLng },
    zoom: includeFootways ? 16 : 13,
  };
}

// ============================================================================
// WMO WEATHER CODE DECODER (OPEN-METEO REAL WEATHER)
// ============================================================================
function decodeWmoWeather(
  code: number,
  windKmh: number,
  precipMm: number,
  elevationM?: number
): { conditionLabel: string; severity: 'nominal' | 'caution' | 'warning'; advisory?: string } {
  const highAlt = typeof elevationM === 'number' && elevationM >= 1200;
  let conditionLabel = 'Clear sky';
  let severity: 'nominal' | 'caution' | 'warning' = 'nominal';
  let advisory: string | undefined;

  if (code === 0) conditionLabel = 'Clear';
  else if (code <= 3) conditionLabel = code === 1 ? 'Mostly clear' : code === 2 ? 'Partly cloudy' : 'Overcast';
  else if (code === 45 || code === 48) {
    conditionLabel = 'Fog / Low visibility';
    severity = highAlt ? 'warning' : 'caution';
    advisory = highAlt ? `Mountain fog at ${Math.round(elevationM!)} m — low visibility on bends` : 'Foggy road visibility';
  } else if (code >= 51 && code <= 57) {
    conditionLabel = 'Drizzle';
    severity = highAlt ? 'caution' : 'nominal';
    if (highAlt) advisory = 'Damp hill road — watch for slippery hairpins';
  } else if (code >= 61 && code <= 67) {
    conditionLabel = code >= 65 ? 'Heavy rain' : 'Rain';
    severity = code >= 65 || highAlt ? 'warning' : 'caution';
    advisory = highAlt
      ? `Rain at ${Math.round(elevationM!)} m — landslide & wet-grade caution`
      : 'Wet roads — maintain safe braking distance';
  } else if (code >= 71 && code <= 77) {
    conditionLabel = 'Snowfall';
    severity = 'warning';
    advisory = 'Snow on pass — check chains & mountain pass clearance';
  } else if (code >= 80 && code <= 82) {
    conditionLabel = code === 82 ? 'Heavy showers' : 'Rain showers';
    severity = code === 82 || highAlt ? 'warning' : 'caution';
    advisory = highAlt ? 'Mountain rain showers — slippery slopes' : 'Intermittent rain showers';
  } else if (code >= 85 && code <= 86) {
    conditionLabel = 'Snow showers';
    severity = 'warning';
    advisory = 'Snow showers — high-altitude pass hazard';
  } else if (code >= 95) {
    conditionLabel = 'Thunderstorm';
    severity = 'warning';
    advisory = 'Active thunderstorm along corridor — consider delaying pass crossing';
  }

  if (windKmh >= 40 && severity === 'nominal') {
    severity = 'caution';
    advisory = `Strong crosswinds (${Math.round(windKmh)} km/h)`;
  } else if (precipMm >= 4 && severity === 'nominal') {
    severity = 'caution';
    advisory = `Active rainfall (${precipMm.toFixed(1)} mm/h)`;
  }

  return { conditionLabel, severity, advisory };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '150kb' }));

  // In-memory LRU tile buffer cache for instant repeat tile delivery (< 2ms)
  const tileBufferCache = new Map<string, { buf: Buffer; contentType: string; expiresAt: number }>();
  const MAX_TILE_CACHE = 450;

  function getCachedTile(key: string) {
    const entry = tileBufferCache.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      tileBufferCache.delete(key);
      return null;
    }
    // Refresh LRU order
    tileBufferCache.delete(key);
    tileBufferCache.set(key, entry);
    return entry;
  }

  function setCachedTile(key: string, buf: Buffer, contentType: string, ttlMs: number) {
    if (tileBufferCache.size >= MAX_TILE_CACHE) {
      const oldest = tileBufferCache.keys().next().value;
      if (oldest) tileBufferCache.delete(oldest);
    }
    tileBufferCache.set(key, { buf, contentType, expiresAt: Date.now() + ttlMs });
  }

  // 0. Server-side Map Tile Proxy (daylight, terrain, satellite, night, live traffic flow)
  app.get('/api/tiles/:style/:z/:x/:y.png', async (req, res) => {
    try {
      const style = String(req.params.style || '');
      const allowedStyles = new Set(['daylight', 'terrain', 'satellite', 'night', 'traffic']);
      if (!allowedStyles.has(style)) {
        return res.status(400).end();
      }

      const z = Number.parseInt(req.params.z, 10);
      const x = Number.parseInt(req.params.x, 10);
      const y = Number.parseInt(req.params.y, 10);
      const maxIndex = 2 ** z;
      if (
        !Number.isInteger(z) ||
        z < 0 ||
        z > 19 ||
        !Number.isInteger(x) ||
        x < 0 ||
        x >= maxIndex ||
        !Number.isInteger(y) ||
        y < 0 ||
        y >= maxIndex
      ) {
        return res.status(400).end();
      }

      const tileCacheKey = `${style}:${z}:${x}:${y}`;
      const cachedTile = getCachedTile(tileCacheKey);
      if (cachedTile) {
        res.setHeader('Content-Type', cachedTile.contentType);
        res.setHeader(
          'Cache-Control',
          style === 'traffic'
            ? 'public, max-age=45'
            : 'public, max-age=86400, stale-while-revalidate=604800'
        );
        return res.status(200).send(cachedTile.buf);
      }

      // Live TomTom Traffic Flow tiles (strictly real — never faked when key is absent)
      if (style === 'traffic') {
        const tomtomKey = (process.env.TOMTOM_API_KEY || '').trim();
        if (!tomtomKey) {
          return res.status(204).end();
        }
        const ttUrl = `https://api.tomtom.com/traffic/map/4/tile/flow/relative0/${z}/${x}/${y}.png?key=${encodeURIComponent(
          tomtomKey
        )}&thickness=6`;
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 5500);
        try {
          const upstream = await fetch(ttUrl, {
            signal: controller.signal,
            headers: { 'User-Agent': USER_AGENT, Accept: 'image/png' },
          });
          if (upstream.ok) {
            const buf = Buffer.from(await upstream.arrayBuffer());
            const ct = upstream.headers.get('content-type') || 'image/png';
            setCachedTile(tileCacheKey, buf, ct, 45 * 1000);
            res.setHeader('Content-Type', ct);
            res.setHeader('Cache-Control', 'public, max-age=45');
            return res.status(200).send(buf);
          }
          return res.status(204).end();
        } catch {
          return res.status(204).end();
        } finally {
          clearTimeout(timer);
        }
      }

      const cartoKey = (process.env.CARTO_API_KEY || '').trim();
      const keyQuery = cartoKey ? `?key=${encodeURIComponent(cartoKey)}` : '';
      const sub3 = ['a', 'b', 'c'][(x + y) % 3];
      const sub4 = ['a', 'b', 'c', 'd'][(x + y) % 4];

      const candidates: string[] = [];
      if (style === 'daylight') {
        candidates.push(
          `https://${sub4}.basemaps.cartocdn.com/rastertiles/voyager/${z}/${x}/${y}.png${keyQuery}`,
          `https://tile.openstreetmap.org/${z}/${x}/${y}.png`
        );
      } else if (style === 'night') {
        candidates.push(
          `https://${sub4}.basemaps.cartocdn.com/dark_all/${z}/${x}/${y}.png${keyQuery}`,
          `https://tile.openstreetmap.org/${z}/${x}/${y}.png`
        );
      } else if (style === 'satellite') {
        // Esri World Imagery uses {z}/{y}/{x} ordering
        candidates.push(
          `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`,
          `https://tile.openstreetmap.org/${z}/${x}/${y}.png`
        );
      } else {
        // terrain
        if (z <= 17) {
          candidates.push(`https://${sub3}.tile.opentopomap.org/${z}/${x}/${y}.png`);
        }
        candidates.push(
          `https://${sub4}.basemaps.cartocdn.com/rastertiles/voyager/${z}/${x}/${y}.png${keyQuery}`,
          `https://tile.openstreetmap.org/${z}/${x}/${y}.png`
        );
      }

      for (const upstreamUrl of candidates) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 6000);
        try {
          const upstream = await fetch(upstreamUrl, {
            signal: controller.signal,
            headers: {
              'User-Agent': USER_AGENT,
              Accept: 'image/png,image/jpeg,image/*;q=0.8',
            },
          });
          if (upstream.ok) {
            const buf = Buffer.from(await upstream.arrayBuffer());
            const ct = upstream.headers.get('content-type') || 'image/png';
            setCachedTile(tileCacheKey, buf, ct, 15 * 60 * 1000);
            res.setHeader('Content-Type', ct);
            res.setHeader('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800');
            return res.status(200).send(buf);
          }
        } catch {
          // Try next fallback tile provider
        } finally {
          clearTimeout(timer);
        }
      }

      return res.status(502).end();
    } catch {
      return res.status(500).end();
    }
  });

  // 0b. Live Traffic Status & Real-Time TomTom Route Flow + Incidents
  app.get('/api/traffic/status', (_req, res) => {
    const configured = Boolean((process.env.TOMTOM_API_KEY || '').trim());
    return res.json({
      configured,
      provider: configured ? 'tomtom' : 'unconfigured',
    });
  });

  app.post('/api/traffic/route', async (req, res) => {
    try {
      const tomtomKey = (process.env.TOMTOM_API_KEY || '').trim();
      if (!tomtomKey) {
        return res.json({
          configured: false,
          provider: 'unconfigured',
          totalDelaySeconds: 0,
          averageCongestionRatio: 1,
          segments: [],
          incidents: [],
          fetchedAt: Date.now(),
        });
      }

      const { points } = req.body || {};
      if (!Array.isArray(points) || points.length < 2 || points.length > 80) {
        return res.status(400).json({ error: 'Provide 2 to 80 route coordinates' });
      }
      const validPts: { lat: number; lng: number }[] = [];
      for (const p of points) {
        const lat = parseCoord(p?.lat);
        const lng = parseCoord(p?.lng);
        if (lat === null || lng === null || !isValidLat(lat) || !isValidLng(lng)) {
          return res.status(400).json({ error: 'Invalid route traffic coordinates' });
        }
        validPts.push({ lat, lng });
      }

      const cacheKey = `traffic:${validPts[0].lat.toFixed(3)}:${validPts[0].lng.toFixed(3)}:${validPts[validPts.length - 1].lat.toFixed(3)}:${validPts[validPts.length - 1].lng.toFixed(3)}`;
      const cached = cacheGet<any>(cacheKey);
      if (cached) return res.json(cached);

      // Sample up to 5 evenly spaced real corridor checkpoints to stay well inside free 2,500 req/day
      const sampleCount = Math.min(5, validPts.length);
      const sampleIndices: number[] = [];
      for (let i = 0; i < sampleCount; i++) {
        sampleIndices.push(Math.round((i * (validPts.length - 1)) / Math.max(1, sampleCount - 1)));
      }

      let minLat = Infinity;
      let maxLat = -Infinity;
      let minLng = Infinity;
      let maxLng = -Infinity;
      for (const p of validPts) {
        if (p.lat < minLat) minLat = p.lat;
        if (p.lat > maxLat) maxLat = p.lat;
        if (p.lng < minLng) minLng = p.lng;
        if (p.lng > maxLng) maxLng = p.lng;
      }

      const flowPromises = sampleIndices.map(async (ptIdx) => {
        const pt = validPts[ptIdx];
        try {
          const url = `https://api.tomtom.com/traffic/services/4/flowSegmentData/relative0/10/json?point=${pt.lat.toFixed(
            5
          )},${pt.lng.toFixed(5)}&unit=KMPH&key=${encodeURIComponent(tomtomKey)}`;
          const data: any = await fetchJsonWithTimeout(url, {}, 5500);
          const fsd = data?.flowSegmentData;
          if (!fsd) return null;
          const currentSpeedKmh = Number(fsd.currentSpeed) || 0;
          const freeFlowSpeedKmh = Number(fsd.freeFlowSpeed) || currentSpeedKmh || 40;
          const ratio = freeFlowSpeedKmh > 0 ? Math.min(1, currentSpeedKmh / freeFlowSpeedKmh) : 1;
          let congestionLevel: 'free' | 'moderate' | 'heavy' | 'severe' = 'free';
          if (fsd.roadClosure || ratio < 0.35) congestionLevel = 'severe';
          else if (ratio < 0.6) congestionLevel = 'heavy';
          else if (ratio < 0.82) congestionLevel = 'moderate';
          return {
            ptIdx,
            currentSpeedKmh: Math.round(currentSpeedKmh),
            freeFlowSpeedKmh: Math.round(freeFlowSpeedKmh),
            ratio,
            congestionLevel,
            delaySec: Math.max(0, (Number(fsd.currentTravelTime) || 0) - (Number(fsd.freeFlowTravelTime) || 0)),
          };
        } catch {
          return null;
        }
      });

      // Incidents within route bbox (only if bbox is reasonably bounded <= 4 deg)
      const incidentPromise = (async () => {
        if (maxLat - minLat > 4.5 || maxLng - minLng > 4.5) return [];
        try {
          const bboxStr = `${(minLng - 0.03).toFixed(4)},${(minLat - 0.03).toFixed(4)},${(maxLng + 0.03).toFixed(4)},${(maxLat + 0.03).toFixed(4)}`;
          const fields = encodeURIComponent('{incidents{type,geometry{type,coordinates},properties{id,iconCategory,magnitudeOfDelay,events{description},from,to,delay}}}');
          const url = `https://api.tomtom.com/traffic/services/5/incidentDetails?bbox=${bboxStr}&fields=${fields}&language=en-GB&key=${encodeURIComponent(
            tomtomKey
          )}`;
          const data: any = await fetchJsonWithTimeout(url, {}, 6000);
          const raw = Array.isArray(data?.incidents) ? data.incidents : [];
          return raw
            .slice(0, 20)
            .map((inc: any, i: number) => {
              const geom = inc.geometry;
              let coord: [number, number] | null = null;
              if (geom?.type === 'Point' && Array.isArray(geom.coordinates)) {
                coord = [geom.coordinates[1], geom.coordinates[0]];
              } else if (geom?.type === 'LineString' && Array.isArray(geom.coordinates?.[0])) {
                coord = [geom.coordinates[0][1], geom.coordinates[0][0]];
              }
              if (!coord || !isValidLat(coord[0]) || !isValidLng(coord[1])) return null;
              const props = inc.properties || {};
              const desc = props.events?.[0]?.description || 'Traffic incident';
              const roadName = [props.from, props.to].filter(Boolean).join(' → ') || 'Active corridor';
              const mag = Number(props.magnitudeOfDelay) || 1;
              return {
                id: String(props.id || `tt_inc_${i}`),
                lat: coord[0],
                lng: coord[1],
                category: String(props.iconCategory ?? 'incident'),
                severity: mag >= 3 ? 'severe' : mag === 2 ? 'moderate' : 'minor',
                roadName: sanitizeText(roadName, 90),
                description: sanitizeText(desc, 120),
                delaySeconds: Number(props.delay) || 0,
              };
            })
            .filter(Boolean);
        } catch {
          return [];
        }
      })();

      const [flowResults, incidents] = await Promise.all([
        Promise.all(flowPromises),
        incidentPromise,
      ]);

      const validFlows = flowResults.filter((f): f is NonNullable<typeof f> => f !== null);
      const segments = validFlows.map((f, idx) => {
        const nextIdx =
          idx < validFlows.length - 1 ? validFlows[idx + 1].ptIdx : validPts.length - 1;
        return {
          startIdx: f.ptIdx,
          endIdx: Math.max(f.ptIdx + 1, nextIdx),
          currentSpeedKmh: f.currentSpeedKmh,
          freeFlowSpeedKmh: f.freeFlowSpeedKmh,
          congestionLevel: f.congestionLevel,
        };
      });

      const avgRatio =
        validFlows.length > 0
          ? validFlows.reduce((acc, f) => acc + f.ratio, 0) / validFlows.length
          : 1;
      const totalDelaySeconds =
        validFlows.reduce((acc, f) => acc + f.delaySec, 0) +
        incidents.reduce((acc: number, inc: any) => acc + (inc.delaySeconds || 0), 0);

      const payload = {
        configured: true,
        provider: 'tomtom',
        totalDelaySeconds: Math.round(totalDelaySeconds),
        averageCongestionRatio: Number(avgRatio.toFixed(2)),
        segments,
        incidents,
        fetchedAt: Date.now(),
      };
      cacheSet(cacheKey, payload, 90 * 1000);
      return res.json(payload);
    } catch {
      return res.status(502).json({ error: 'Live traffic check temporarily unavailable' });
    }
  });

  // 0b-2. Live Viewport TomTom Traffic Incidents (v5)
  app.post('/api/traffic/incidents', async (req, res) => {
    try {
      const tomtomKey = (process.env.TOMTOM_API_KEY || '').trim();
      if (!tomtomKey) {
        return res.json({ configured: false, incidents: [] });
      }
      const { bounds } = req.body || {};
      const s = parseCoord(bounds?.south);
      const w = parseCoord(bounds?.west);
      const n = parseCoord(bounds?.north);
      const e = parseCoord(bounds?.east);
      if (s === null || w === null || n === null || e === null || !isValidLat(s) || !isValidLat(n) || !isValidLng(w) || !isValidLng(e) || n <= s || e <= w) {
        return res.status(400).json({ error: 'Invalid incident bounds' });
      }
      // Keep bbox reasonably sized (<= 2.5 deg)
      if (n - s > 2.5 || e - w > 2.5) {
        return res.json({ configured: true, incidents: [] });
      }
      const cacheKey = `vp_inc:${s.toFixed(2)}:${w.toFixed(2)}:${n.toFixed(2)}:${e.toFixed(2)}`;
      const cached = cacheGet<any>(cacheKey);
      if (cached) return res.json(cached);

      const bboxStr = `${w.toFixed(4)},${s.toFixed(4)},${e.toFixed(4)},${n.toFixed(4)}`;
      const fields = encodeURIComponent('{incidents{type,geometry{type,coordinates},properties{id,iconCategory,magnitudeOfDelay,events{description},from,to,delay}}}');
      const url = `https://api.tomtom.com/traffic/services/5/incidentDetails?bbox=${bboxStr}&fields=${fields}&language=en-GB&key=${encodeURIComponent(tomtomKey)}`;
      const data: any = await fetchJsonWithTimeout(url, {}, 6000);
      const raw = Array.isArray(data?.incidents) ? data.incidents : [];
      const incidents = raw
        .slice(0, 35)
        .map((inc: any, i: number) => {
          const geom = inc.geometry;
          let coord: [number, number] | null = null;
          if (geom?.type === 'Point' && Array.isArray(geom.coordinates)) {
            coord = [geom.coordinates[1], geom.coordinates[0]];
          } else if (geom?.type === 'LineString' && Array.isArray(geom.coordinates?.[0])) {
            coord = [geom.coordinates[0][1], geom.coordinates[0][0]];
          }
          if (!coord || !isValidLat(coord[0]) || !isValidLng(coord[1])) return null;
          const props = inc.properties || {};
          const desc = props.events?.[0]?.description || 'Live traffic incident';
          const roadName = [props.from, props.to].filter(Boolean).join(' → ') || 'Active road';
          const mag = Number(props.magnitudeOfDelay) || 1;
          return {
            id: String(props.id || `tt_vp_inc_${i}`),
            lat: coord[0],
            lng: coord[1],
            category: String(props.iconCategory ?? 'incident'),
            severity: mag >= 3 ? 'severe' : mag === 2 ? 'moderate' : 'minor',
            roadName: sanitizeText(roadName, 90),
            description: sanitizeText(desc, 120),
            delaySeconds: Number(props.delay) || 0,
          };
        })
        .filter(Boolean);

      const payload = { configured: true, incidents };
      cacheSet(cacheKey, payload, 90 * 1000);
      return res.json(payload);
    } catch {
      return res.json({ configured: true, incidents: [] });
    }
  });

  // 0b-3. TomTom Traffic-Aware Reachable Range (15 / 30 / 60 min Isochrone)
  app.post('/api/tomtom/reachable-range', async (req, res) => {
    try {
      const tomtomKey = (process.env.TOMTOM_API_KEY || '').trim();
      if (!tomtomKey) {
        return res.status(503).json({ error: 'TomTom API key is not configured on the server.' });
      }
      const { lat, lng, timeBudgetMinutes, travelMode } = req.body || {};
      const pLat = parseCoord(lat);
      const pLng = parseCoord(lng);
      if (pLat === null || pLng === null || !isValidLat(pLat) || !isValidLng(pLng)) {
        return res.status(400).json({ error: 'Invalid origin coordinates' });
      }
      const mins = [15, 30, 60].includes(Number(timeBudgetMinutes)) ? Number(timeBudgetMinutes) : 15;
      const allowedModes = new Set(['car', 'bicycle', 'pedestrian']);
      const mode = allowedModes.has(travelMode) ? travelMode : 'car';

      const cacheKey = `iso:${pLat.toFixed(3)}:${pLng.toFixed(3)}:${mins}:${mode}`;
      const cached = cacheGet<any>(cacheKey);
      if (cached) return res.json(cached);

      const url = new URL(
        `https://api.tomtom.com/routing/1/calculateReachableRange/${pLat.toFixed(5)},${pLng.toFixed(5)}/json`
      );
      url.searchParams.set('key', tomtomKey);
      url.searchParams.set('timeBudgetInSec', String(mins * 60));
      url.searchParams.set('travelMode', mode);
      url.searchParams.set('traffic', 'true');

      const data: any = await fetchJsonWithTimeout(url.toString(), {}, 8500);
      const boundary = data?.reachableRange?.boundary;
      if (!Array.isArray(boundary) || boundary.length < 3) {
        return res.status(502).json({ error: 'Reachable area could not be calculated here.' });
      }

      const polygon: [number, number][] = boundary
        .map((pt: any) => [Number(pt.latitude), Number(pt.longitude)] as [number, number])
        .filter(([la, ln]) => isValidLat(la) && isValidLng(ln));

      const payload = {
        center: { lat: pLat, lng: pLng },
        timeBudgetMinutes: mins,
        travelMode: mode,
        polygon,
      };
      cacheSet(cacheKey, payload, 5 * 60 * 1000);
      return res.json(payload);
    } catch {
      return res.status(502).json({ error: 'Reachable area service temporarily unavailable.' });
    }
  });

  // 0b-4. TomTom Live EV Charging Stations Availability (v2)
  app.get('/api/tomtom/ev-availability', async (req, res) => {
    try {
      const tomtomKey = (process.env.TOMTOM_API_KEY || '').trim();
      const id = sanitizeText(req.query.id, 120);
      if (!tomtomKey || !id) {
        return res.status(400).json({ error: 'Missing EV station identifier' });
      }
      const cacheKey = `ev_avail:${id}`;
      const cached = cacheGet<any>(cacheKey);
      if (cached) return res.json(cached);

      const url = `https://api.tomtom.com/search/2/chargingAvailability.json?chargingAvailability=${encodeURIComponent(
        id
      )}&key=${encodeURIComponent(tomtomKey)}`;
      const data: any = await fetchJsonWithTimeout(url, {}, 6000);
      const rawConnectors = Array.isArray(data?.connectors) ? data.connectors : [];

      let totalAvailable = 0;
      let totalPlugs = 0;
      const connectors = rawConnectors.map((c: any) => {
        const cur = c.availability?.current || {};
        const available = Number(cur.available) || 0;
        const occupied = Number(cur.occupied) || 0;
        const outOfService = Number(cur.outOfService) || 0;
        const total = Number(c.total) || available + occupied + outOfService;
        totalAvailable += available;
        totalPlugs += total;
        const powerKw = Array.isArray(c.availability?.perPowerLevel)
          ? Number(c.availability.perPowerLevel[0]?.powerKW) || undefined
          : undefined;
        return {
          type: sanitizeText(String(c.type || 'EV Plug').replace(/IEC62196|Type/gi, (m) => m), 40),
          powerKw,
          available,
          occupied,
          outOfService,
          total,
        };
      });

      const payload = {
        chargingAvailabilityId: id,
        connectors,
        totalAvailable,
        totalPlugs,
        fetchedAt: Date.now(),
      };
      cacheSet(cacheKey, payload, 45 * 1000);
      return res.json(payload);
    } catch {
      return res.status(502).json({ error: 'Live EV availability unavailable' });
    }
  });

  // 0b-5. TomTom Live GPS Road-Snap & Speed Limit Context
  app.post('/api/tomtom/road-context', async (req, res) => {
    try {
      const tomtomKey = (process.env.TOMTOM_API_KEY || '').trim();
      const lat = parseCoord(req.body?.lat);
      const lng = parseCoord(req.body?.lng);
      if (lat === null || lng === null || !isValidLat(lat) || !isValidLng(lng)) {
        return res.status(400).json({ error: 'Invalid coordinates' });
      }
      if (!tomtomKey) {
        return res.json({
          snappedLat: lat,
          snappedLng: lng,
          roadName: '',
          speedLimitKmh: null,
          currentTrafficSpeedKmh: null,
          congestionLevel: 'free',
        });
      }

      // ~50m grid cache to protect API quota while driving smoothly
      const cacheKey = `roadctx:${lat.toFixed(4)}:${lng.toFixed(4)}`;
      const cached = cacheGet<any>(cacheKey);
      if (cached) return res.json(cached);

      const flowUrl = `https://api.tomtom.com/traffic/services/4/flowSegmentData/relative0/10/json?point=${lat.toFixed(
        5
      )},${lng.toFixed(5)}&unit=KMPH&key=${encodeURIComponent(tomtomKey)}`;
      const revUrl = `https://api.tomtom.com/search/2/reverseGeocode/${lat.toFixed(5)},${lng.toFixed(
        5
      )}.json?returnSpeedLimit=true&language=en-GB&key=${encodeURIComponent(tomtomKey)}`;

      const [flowRes, revRes] = await Promise.allSettled([
        fetchJsonWithTimeout(flowUrl, {}, 4500),
        fetchJsonWithTimeout(revUrl, {}, 4500),
      ]);

      let snappedLat = lat;
      let snappedLng = lng;
      let currentTrafficSpeedKmh: number | null = null;
      let freeFlowSpeedKmh: number | null = null;
      let congestionLevel: 'free' | 'moderate' | 'heavy' | 'severe' = 'free';

      if (flowRes.status === 'fulfilled') {
        const fsd = (flowRes.value as any)?.flowSegmentData;
        if (fsd) {
          currentTrafficSpeedKmh = Number(fsd.currentSpeed) || null;
          freeFlowSpeedKmh = Number(fsd.freeFlowSpeed) || null;
          const ratio =
            currentTrafficSpeedKmh && freeFlowSpeedKmh ? currentTrafficSpeedKmh / freeFlowSpeedKmh : 1;
          if (fsd.roadClosure || ratio < 0.35) congestionLevel = 'severe';
          else if (ratio < 0.6) congestionLevel = 'heavy';
          else if (ratio < 0.82) congestionLevel = 'moderate';

          // Snap to nearest point on TomTom flow road polyline
          const coordsArr = fsd.coordinates?.coordinate;
          if (Array.isArray(coordsArr) && coordsArr.length > 0) {
            let bestDist = Infinity;
            for (const c of coordsArr) {
              const cLat = Number(c.latitude);
              const cLng = Number(c.longitude);
              if (!isValidLat(cLat) || !isValidLng(cLng)) continue;
              const d = haversineM(lat, lng, cLat, cLng);
              if (d < bestDist) {
                bestDist = d;
                snappedLat = cLat;
                snappedLng = cLng;
              }
            }
          }
        }
      }

      let roadName = '';
      let speedLimitKmh: number | null = null;
      if (revRes.status === 'fulfilled') {
        const addrObj = (revRes.value as any)?.addresses?.[0]?.address;
        if (addrObj) {
          roadName = sanitizeText(addrObj.streetName || addrObj.routeNumbers?.[0] || addrObj.municipalitySubdivision || '', 80);
          if (addrObj.speedLimit) {
            const parsed = Number.parseFloat(String(addrObj.speedLimit));
            if (Number.isFinite(parsed) && parsed >= 10 && parsed <= 160) {
              speedLimitKmh = Math.round(parsed);
            }
          }
        }
      }

      // If posted speed limit wasn't tagged on this street, fall back to TomTom's measured free-flow speed
      if (speedLimitKmh === null && freeFlowSpeedKmh && freeFlowSpeedKmh >= 15) {
        speedLimitKmh = Math.round(freeFlowSpeedKmh / 5) * 5;
      }

      const payload = {
        snappedLat,
        snappedLng,
        roadName,
        speedLimitKmh,
        currentTrafficSpeedKmh: currentTrafficSpeedKmh ? Math.round(currentTrafficSpeedKmh) : null,
        congestionLevel,
      };
      cacheSet(cacheKey, payload, 20 * 1000);
      return res.json(payload);
    } catch {
      return res.status(502).json({ error: 'Road context temporarily unavailable' });
    }
  });

  // 0c. Keyless Real-Time SSE Crowd Road-Hazard Endpoints
  app.get('/api/live/hazards', (_req, res) => {
    return res.json({ hazards: pruneExpiredHazards() });
  });

  app.get('/api/live/stream', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    sseClients.add(res);
    res.write(`event: snapshot\ndata: ${JSON.stringify({ hazards: pruneExpiredHazards() })}\n\n`);

    const keepAlive = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(keepAlive);
        sseClients.delete(res);
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(keepAlive);
      sseClients.delete(res);
    });
  });

  app.post('/api/live/hazards', (req, res) => {
    const ip = req.ip || 'local';
    if (!checkHazardRateLimit(ip)) {
      return res.status(429).json({ error: 'Too many hazard reports. Please wait a few minutes.' });
    }
    const { type, lat, lng, note } = req.body || {};
    if (!VALID_HAZARD_TYPES.has(type)) {
      return res.status(400).json({ error: 'Invalid hazard type' });
    }
    const parsedLat = parseCoord(lat);
    const parsedLng = parseCoord(lng);
    if (parsedLat === null || parsedLng === null || !isValidLat(parsedLat) || !isValidLng(parsedLng)) {
      return res.status(400).json({ error: 'Invalid coordinates' });
    }
    const cleanNote = sanitizeText(note, 120);
    const now = Date.now();
    const record: LiveHazardRecord = {
      id: `hz_${now}_${Math.random().toString(36).slice(2, 7)}`,
      type,
      lat: Number(parsedLat.toFixed(6)),
      lng: Number(parsedLng.toFixed(6)),
      note: cleanNote,
      confirmations: 1,
      createdAt: now,
      expiresAt: now + HAZARD_TTL_MS,
    };

    if (liveHazards.size >= 150) {
      pruneExpiredHazards();
      if (liveHazards.size >= 150) {
        const oldest = liveHazards.keys().next().value;
        if (oldest) liveHazards.delete(oldest);
      }
    }

    liveHazards.set(record.id, record);
    broadcastSseEvent('hazard_added', record);
    return res.status(201).json({ hazard: record });
  });

  app.post('/api/live/hazards/:id/vote', (req, res) => {
    const id = String(req.params.id || '');
    const action = req.body?.action;
    const record = liveHazards.get(id);
    if (!record) return res.status(404).json({ error: 'Hazard not found' });

    if (action === 'clear') {
      liveHazards.delete(id);
      broadcastSseEvent('hazard_removed', { id });
      return res.json({ removed: true, id });
    }
    if (action === 'confirm') {
      record.confirmations = Math.min(999, record.confirmations + 1);
      record.expiresAt = Date.now() + HAZARD_TTL_MS;
      broadcastSseEvent('hazard_updated', record);
      return res.json({ hazard: record });
    }
    return res.status(400).json({ error: 'Invalid action' });
  });

  // 1. Forward Geocoding (TomTom Fuzzy Search v2 Primary -> Photon + Nominatim Fallback)
  app.get('/api/geocode', async (req, res) => {
    try {
      const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 160) : '';
      if (q.length < 2) {
        return res.json({ results: [] });
      }
      const lat = parseCoord(req.query.lat);
      const lon = parseCoord(req.query.lon);
      const biasLat = lat !== null && isValidLat(lat) ? lat : 23.5;
      const biasLon = lon !== null && isValidLng(lon) ? lon : 78.9;

      const cacheKey = `geo3:${q.toLowerCase()}:${biasLat.toFixed(1)}:${biasLon.toFixed(1)}`;
      const cached = cacheGet<any>(cacheKey);
      if (cached) return res.json(cached);

      let results: any[] = [];
      const tomtomKey = (process.env.TOMTOM_API_KEY || '').trim();

      // Primary: TomTom Fuzzy Search v2 (typo-tolerant, rich India POIs, hours, phone, EV IDs)
      if (tomtomKey) {
        try {
          const ttUrl = new URL(`https://api.tomtom.com/search/2/search/${encodeURIComponent(q)}.json`);
          ttUrl.searchParams.set('key', tomtomKey);
          ttUrl.searchParams.set('countrySet', 'IN');
          ttUrl.searchParams.set('limit', '8');
          ttUrl.searchParams.set('language', 'en-GB');
          ttUrl.searchParams.set('lat', biasLat.toFixed(4));
          ttUrl.searchParams.set('lon', biasLon.toFixed(4));
          ttUrl.searchParams.set('openingHours', 'nextSevenDays');
          ttUrl.searchParams.set('typeahead', 'true');

          const data: any = await fetchJsonWithTimeout(ttUrl.toString(), {}, 5000);
          if (data && Array.isArray(data.results) && data.results.length > 0) {
            results = data.results
              .map((item: any, idx: number) => {
                const pos = item.position;
                if (!pos || !isValidLat(Number(pos.lat)) || !isValidLng(Number(pos.lon))) return null;
                const poi = item.poi || {};
                const addr = item.address || {};
                const oh = formatTomTomOpeningHours(poi.openingHours);
                const name =
                  poi.name ||
                  addr.municipalitySubdivision ||
                  addr.streetName ||
                  addr.municipality ||
                  addr.freeformAddress ||
                  q;
                return {
                  id: `tt_geo_${item.id || idx}`,
                  name: sanitizeText(name, 90),
                  address: sanitizeText(addr.freeformAddress || 'India', 150),
                  category: sanitizeText(poi.categories?.[0] || item.entityType || item.type || '', 45) || undefined,
                  state: addr.countrySubdivision ? sanitizeText(addr.countrySubdivision, 50) : undefined,
                  lat: Number(pos.lat),
                  lng: Number(pos.lon),
                  phone: poi.phone ? sanitizeText(poi.phone, 36) : undefined,
                  website: sanitizeUrl(poi.url),
                  openingHours: oh.text,
                  openNow: oh.openNow,
                  brand: poi.brands?.[0]?.name ? sanitizeText(poi.brands[0].name, 60) : undefined,
                  distanceMeters: typeof item.dist === 'number' ? Math.round(item.dist) : undefined,
                  chargingAvailabilityId: item.dataSources?.chargingAvailability?.id || undefined,
                  source: 'tomtom',
                };
              })
              .filter(Boolean);
          }
        } catch {
          // Fall back to Photon/Nominatim below
        }
      }

      if (results.length === 0) {
        const photonUrl = new URL('https://photon.komoot.io/api/');
        photonUrl.searchParams.set('q', q);
        photonUrl.searchParams.set('limit', '8');
        photonUrl.searchParams.set('lang', 'en');
        photonUrl.searchParams.set('lat', biasLat.toFixed(4));
        photonUrl.searchParams.set('lon', biasLon.toFixed(4));
        photonUrl.searchParams.set('bbox', '68.0,6.5,97.5,37.2');

        try {
          const data: any = await fetchJsonWithTimeout(photonUrl.toString(), {}, 6000);
          if (data && Array.isArray(data.features)) {
            results = data.features
              .map((f: any, idx: number) => {
                const p = f.properties || {};
                const coords = f.geometry?.coordinates;
                if (!Array.isArray(coords) || coords.length < 2) return null;
                const name = p.name || p.street || p.city || p.district || q;
                const parts = [p.street, p.locality, p.district, p.city, p.state, p.country].filter(
                  (v, i, arr) => v && v !== name && arr.indexOf(v) === i
                );
                return {
                  id: `ph_${p.osm_id || idx}_${coords[0].toFixed(4)}`,
                  name: String(name),
                  address: parts.join(', ') || 'India',
                  category: p.osm_value || p.type || undefined,
                  state: p.state || undefined,
                  lat: Number(coords[1]),
                  lng: Number(coords[0]),
                  source: 'photon',
                };
              })
              .filter(Boolean);
          }
        } catch {
          // Fallback to Nominatim below
        }
      }

      if (results.length === 0) {
        try {
          const nomUrl = new URL('https://nominatim.openstreetmap.org/search');
          nomUrl.searchParams.set('q', q);
          nomUrl.searchParams.set('format', 'jsonv2');
          nomUrl.searchParams.set('countrycodes', 'in');
          nomUrl.searchParams.set('limit', '8');
          nomUrl.searchParams.set('addressdetails', '1');
          const data: any = await fetchJsonWithTimeout(nomUrl.toString(), {}, 6500);
          if (Array.isArray(data)) {
            results = data.map((item: any, idx: number) => ({
              id: `nom_${item.place_id || idx}`,
              name: item.name || item.display_name?.split(',')[0] || q,
              address: item.display_name || 'India',
              category: item.type || item.category || undefined,
              state: item.address?.state || undefined,
              lat: Number(item.lat),
              lng: Number(item.lon),
              source: 'nominatim',
            }));
          }
        } catch {
          // Return empty gracefully
        }
      }

      const payload = { results };
      if (results.length > 0) cacheSet(cacheKey, payload, 5 * 60 * 1000);
      return res.json(payload);
    } catch {
      return res.status(500).json({ error: 'Geocoding service temporarily unavailable', results: [] });
    }
  });

  // 2. Reverse Geocoding (TomTom v2 with Speed Limit -> Photon -> Nominatim)
  app.get('/api/reverse', async (req, res) => {
    try {
      const lat = parseCoord(req.query.lat);
      const lng = parseCoord(req.query.lng);
      if (lat === null || lng === null || !isValidLat(lat) || !isValidLng(lng)) {
        return res.status(400).json({ error: 'Invalid coordinates' });
      }
      const cacheKey = `rev3:${lat.toFixed(4)}:${lng.toFixed(4)}`;
      const cached = cacheGet<any>(cacheKey);
      if (cached) return res.json(cached);

      let result: any = null;
      const tomtomKey = (process.env.TOMTOM_API_KEY || '').trim();

      if (tomtomKey) {
        try {
          const ttUrl = `https://api.tomtom.com/search/2/reverseGeocode/${lat.toFixed(6)},${lng.toFixed(
            6
          )}.json?returnSpeedLimit=true&language=en-GB&key=${encodeURIComponent(tomtomKey)}`;
          const data: any = await fetchJsonWithTimeout(ttUrl, {}, 4500);
          const addr = data?.addresses?.[0]?.address;
          if (addr) {
            const name =
              addr.streetNameAndNumber ||
              addr.streetName ||
              addr.municipalitySubdivision ||
              addr.municipality ||
              `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
            let speedLimitKmh: number | undefined;
            if (addr.speedLimit) {
              const sp = Number.parseFloat(String(addr.speedLimit));
              if (Number.isFinite(sp) && sp >= 10 && sp <= 160) speedLimitKmh = Math.round(sp);
            }
            result = {
              name: sanitizeText(name, 90),
              address: sanitizeText(addr.freeformAddress || `${lat.toFixed(5)}, ${lng.toFixed(5)}`, 150),
              lat,
              lng,
              speedLimitKmh,
            };
          }
        } catch {
          // Fall back to Photon/Nominatim
        }
      }

      if (!result) {
        try {
          const photonUrl = `https://photon.komoot.io/reverse?lat=${lat.toFixed(6)}&lon=${lng.toFixed(6)}&lang=en`;
          const data: any = await fetchJsonWithTimeout(photonUrl, {}, 5000);
          const f = data?.features?.[0];
          if (f?.properties) {
            const p = f.properties;
            const name =
              p.name || p.street || p.locality || p.city || p.district || `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
            const parts = [p.street, p.locality, p.city, p.district, p.state, p.country].filter(
              (v, i, arr) => v && v !== name && arr.indexOf(v) === i
            );
            result = {
              name: String(name),
              address: parts.join(', ') || `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
              lat,
              lng,
            };
          }
        } catch {
          // Fallback to Nominatim
        }
      }

      if (!result) {
        try {
          const nomUrl = `https://nominatim.openstreetmap.org/reverse?lat=${lat.toFixed(6)}&lon=${lng.toFixed(6)}&format=jsonv2`;
          const data: any = await fetchJsonWithTimeout(nomUrl, {}, 6000);
          if (data?.display_name) {
            result = {
              name: data.name || data.display_name.split(',')[0],
              address: data.display_name,
              lat,
              lng,
            };
          }
        } catch {
          // Coordinate fallback
        }
      }

      if (!result) {
        result = {
          name: 'Pinned Location',
          address: `${lat.toFixed(5)}° N, ${lng.toFixed(5)}° E`,
          lat,
          lng,
        };
      }

      cacheSet(cacheKey, result, 10 * 60 * 1000);
      return res.json(result);
    } catch {
      return res.status(500).json({ error: 'Reverse geocoding failed' });
    }
  });

  // 3. Hybrid Routing: TomTom Live Traffic / Eco / Avoid Tolls + FOSSGIS Bazaar Multi-Path Galis
  app.post('/api/route', async (req, res) => {
    try {
      const {
        waypoints,
        profile,
        diversePaths,
        routeType,
        avoidTolls,
        avoidMotorways,
        avoidUnpaved,
        departAt,
      } = req.body || {};

      if (!Array.isArray(waypoints) || waypoints.length < 2 || waypoints.length > 12) {
        return res.status(400).json({ error: 'Provide between 2 and 12 valid waypoints' });
      }
      const allowedProfiles = new Set(['driving', 'cycling', 'foot']);
      const safeProfile = allowedProfiles.has(profile) ? profile : 'driving';
      const safeRouteType: 'fastest' | 'eco' | 'shortest' =
        routeType === 'eco' || routeType === 'shortest' ? routeType : 'fastest';

      const coords: { lat: number; lng: number }[] = [];
      for (const wp of waypoints) {
        const lat = parseCoord(wp?.lat);
        const lng = parseCoord(wp?.lng);
        if (lat === null || lng === null || !isValidLat(lat) || !isValidLng(lng)) {
          return res.status(400).json({ error: 'Invalid waypoint coordinates' });
        }
        coords.push({ lat, lng });
      }

      const straightDistM =
        coords.length === 2 ? haversineM(coords[0].lat, coords[0].lng, coords[1].lat, coords[1].lng) : 999999;
      const shouldProbeDiverse =
        coords.length === 2 &&
        straightDistM >= 150 &&
        (Boolean(diversePaths) || (straightDistM <= 7500 && safeProfile !== 'driving') || straightDistM <= 4500);

      const coordStr = coords.map((c) => `${c.lng.toFixed(5)},${c.lat.toFixed(5)}`).join(';');
      const prefKey = `${safeRouteType}:${avoidTolls ? 1 : 0}:${avoidMotorways ? 1 : 0}:${avoidUnpaved ? 1 : 0}:${departAt ? String(departAt).slice(0, 16) : 'now'}`;
      const cacheKey = `route3:${safeProfile}:${prefKey}:${shouldProbeDiverse ? 'div' : 'std'}:${coordStr}`;
      const cached = cacheGet<any>(cacheKey);
      if (cached) return res.json(cached);

      const tomtomKey = (process.env.TOMTOM_API_KEY || '').trim();
      const useTomTomPrimary =
        Boolean(tomtomKey) &&
        (safeProfile === 'driving' || (safeProfile === 'cycling' && straightDistM > 2500)) &&
        !diversePaths;

      if (useTomTomPrimary) {
        const ttRoutes = await fetchTomTomRoutes(coords, safeProfile, {
          routeType: safeRouteType,
          avoidTolls: Boolean(avoidTolls),
          avoidMotorways: Boolean(avoidMotorways),
          avoidUnpaved: Boolean(avoidUnpaved),
          departAt: typeof departAt === 'string' ? departAt : undefined,
        });
        if (ttRoutes && ttRoutes.length > 0) {
          const payload = { routes: ttRoutes };
          cacheSet(cacheKey, payload, 2 * 60 * 1000);
          return res.json(payload);
        }
      }

      const osrmData = await fetchOsrmSingle(coords, safeProfile, coords.length === 2);
      if (!osrmData) {
        return res.status(502).json({
          error: 'Routing engine could not find a connected road or street path between these points.',
        });
      }

      const routes = osrmData.routes
        .slice(0, 3)
        .map((r: any, idx: number) => ({
          ...mapOsrmRoute(r, idx, safeProfile),
          provider: safeProfile === 'driving' ? 'osrm' : 'fossgis',
        }));

      // Street-level Bazaar / Gali Multi-Path Discovery on real OSM street networks
      if (shouldProbeDiverse && routes.length < 3) {
        const a = coords[0];
        const b = coords[1];
        const midLat = (a.lat + b.lat) / 2;
        const midLng = (a.lng + b.lng) / 2;
        const dLat = b.lat - a.lat;
        const dLng = b.lng - a.lng;
        const norm = Math.hypot(dLat, dLng) || 0.001;
        const offsetDeg = Math.max(0.0011, Math.min(0.0036, norm * 0.28));
        const perpLat = (-dLng / norm) * offsetDeg;
        const perpLng = (dLat / norm) * offsetDeg;

        const probes = [
          [a, { lat: midLat + perpLat, lng: midLng + perpLng }, b],
          [a, { lat: midLat - perpLat, lng: midLng - perpLng }, b],
        ];

        const probeResults = await Promise.all(
          probes.map((probeCoords) => fetchOsrmSingle(probeCoords, safeProfile, false))
        );

        for (const pr of probeResults) {
          const rawRoute = pr?.routes?.[0];
          if (!rawRoute) continue;
          if (rawRoute.distance > routes[0].distanceMeters * 1.65) continue;
          const mapped: any = {
            ...mapOsrmRoute(rawRoute, routes.length, safeProfile),
            provider: safeProfile === 'driving' ? 'osrm' : 'fossgis',
          };
          mapped.pathTag =
            safeProfile === 'foot'
              ? mapped.hasSteps
                ? 'Alternate Steps / Gali'
                : 'Alternate Market Lane'
              : safeProfile === 'cycling'
              ? 'Alternate Alley Cut-Through'
              : 'Alternate Street Corridor';

          const isDistinct = routes.every((existing: any) => routesLookDistinct(existing, mapped));
          if (isDistinct) {
            routes.push(mapped);
            if (routes.length >= 4) break;
          }
        }

        routes.sort((r1: any, r2: any) => r1.distanceMeters - r2.distanceMeters);
        routes.forEach((r: any, i: number) => {
          r.index = i;
        });
      }

      const payload = { routes };
      cacheSet(cacheKey, payload, 4 * 60 * 1000);
      return res.json(payload);
    } catch {
      return res.status(500).json({ error: 'Route calculation failed' });
    }
  });

  // 3b. Multi-Stop TSP Trip Optimizer (OSRM /trip/v1/)
  app.post('/api/optimize-trip', async (req, res) => {
    try {
      const { waypoints, profile } = req.body || {};
      if (!Array.isArray(waypoints) || waypoints.length < 3 || waypoints.length > 12) {
        return res.status(400).json({ error: 'Provide 3 to 12 valid waypoints to optimize' });
      }
      const allowedProfiles = new Set(['driving', 'cycling', 'foot']);
      const safeProfile = allowedProfiles.has(profile) ? profile : 'driving';

      const coords: { lat: number; lng: number }[] = [];
      for (const wp of waypoints) {
        const lat = parseCoord(wp?.lat);
        const lng = parseCoord(wp?.lng);
        if (lat === null || lng === null || !isValidLat(lat) || !isValidLng(lng)) {
          return res.status(400).json({ error: 'Invalid waypoint coordinates' });
        }
        coords.push({ lat, lng });
      }

      const coordStr = coords.map((c) => `${c.lng.toFixed(5)},${c.lat.toFixed(5)}`).join(';');
      const fossgisService =
        safeProfile === 'cycling'
          ? 'routed-bike'
          : safeProfile === 'foot'
          ? 'routed-foot'
          : 'routed-car';

      const urls = [
        `https://router.project-osrm.org/trip/v1/${safeProfile}/${coordStr}?source=first&destination=last&roundtrip=false`,
        `https://routing.openstreetmap.de/${fossgisService}/trip/v1/driving/${coordStr}?source=first&destination=last&roundtrip=false`,
      ];

      for (const url of urls) {
        try {
          const data: any = await fetchJsonWithTimeout(url, {}, 8500);
          if (data && data.code === 'Ok' && Array.isArray(data.waypoints)) {
            const indexed = data.waypoints.map((w: any, origIdx: number) => ({
              origIdx,
              tripIdx: Number(w.waypoint_index),
            }));
            indexed.sort((a: any, b: any) => a.tripIdx - b.tripIdx);
            const order = indexed.map((item: any) => item.origIdx);
            return res.json({
              order,
              distanceMeters: data.trips?.[0]?.distance || 0,
              source: 'osrm',
            });
          }
        } catch {
          // try fallback
        }
      }

      return res.status(502).json({ error: 'Trip optimizer busy' });
    } catch {
      return res.status(500).json({ error: 'Trip optimization failed' });
    }
  });

  // 4. Copernicus 90m DEM Elevation Sampling (Open-Meteo Elevation API)
  app.post('/api/elevation', async (req, res) => {
    try {
      const { points } = req.body || {};
      if (!Array.isArray(points) || points.length < 2 || points.length > 100) {
        return res.status(400).json({ error: 'Provide 2 to 100 coordinate points' });
      }

      const lats: string[] = [];
      const lngs: string[] = [];
      for (const pt of points) {
        const lat = parseCoord(pt?.lat);
        const lng = parseCoord(pt?.lng);
        if (lat === null || lng === null || !isValidLat(lat) || !isValidLng(lng)) {
          return res.status(400).json({ error: 'Invalid elevation coordinate' });
        }
        lats.push(lat.toFixed(4));
        lngs.push(lng.toFixed(4));
      }

      const cacheKey = `elev:${lats[0]}:${lngs[0]}:${lats[lats.length - 1]}:${lngs[lngs.length - 1]}:${points.length}`;
      const cached = cacheGet<any>(cacheKey);
      if (cached) return res.json(cached);

      const url = `https://api.open-meteo.com/v1/elevation?latitude=${lats.join(',')}&longitude=${lngs.join(',')}`;
      const data: any = await fetchJsonWithTimeout(url, {}, 9000);
      if (!data || !Array.isArray(data.elevation)) {
        return res.status(502).json({ error: 'Elevation service returned invalid data' });
      }

      const payload = { elevations: data.elevation.map((e: number) => Number(e) || 0) };
      cacheSet(cacheKey, payload, 15 * 60 * 1000);
      return res.json(payload);
    } catch {
      return res.status(502).json({ error: 'Elevation data temporarily unavailable' });
    }
  });

  // 4b. Multi-Point Real-Time Route Weather & Mountain Pass Alerts (Open-Meteo Forecast API)
  app.post('/api/weather', async (req, res) => {
    try {
      const { points } = req.body || {};
      if (!Array.isArray(points) || points.length < 1 || points.length > 5) {
        return res.status(400).json({ error: 'Provide 1 to 5 weather coordinates' });
      }

      const cleanPts: {
        role: 'origin' | 'pass' | 'destination';
        label: string;
        lat: number;
        lng: number;
        elevationM?: number;
      }[] = [];

      for (const p of points) {
        const lat = parseCoord(p?.lat);
        const lng = parseCoord(p?.lng);
        if (lat === null || lng === null || !isValidLat(lat) || !isValidLng(lng)) {
          return res.status(400).json({ error: 'Invalid weather coordinate' });
        }
        const role =
          p?.role === 'origin' || p?.role === 'pass' || p?.role === 'destination'
            ? p.role
            : 'pass';
        cleanPts.push({
          role,
          label: sanitizeText(p?.label || role, 60) || role,
          lat,
          lng,
          elevationM: typeof p?.elevationM === 'number' && Number.isFinite(p.elevationM) ? p.elevationM : undefined,
        });
      }

      const lats = cleanPts.map((p) => p.lat.toFixed(3)).join(',');
      const lngs = cleanPts.map((p) => p.lng.toFixed(3)).join(',');
      const cacheKey = `wx:${lats}:${lngs}`;
      const cached = cacheGet<any>(cacheKey);
      if (cached) {
        // Re-apply labels/elevations from current request
        const relabeled = cached.points.map((pt: any, i: number) => ({
          ...pt,
          role: cleanPts[i]?.role || pt.role,
          label: cleanPts[i]?.label || pt.label,
          elevationM: cleanPts[i]?.elevationM ?? pt.elevationM,
        }));
        return res.json({ points: relabeled });
      }

      const url = `https://api.open-meteo.com/v1/forecast?latitude=${lats}&longitude=${lngs}&current=temperature_2m,weather_code,precipitation,wind_speed_10m&timezone=Asia%2FKolkata`;
      const data: any = await fetchJsonWithTimeout(url, {}, 7500);
      const list = Array.isArray(data) ? data : [data];

      const weatherPoints = cleanPts.map((pt, idx) => {
        const entry = list[idx] || list[0] || {};
        const cur = entry.current || {};
        const tempC = Number(cur.temperature_2m);
        const windKmh = Number(cur.wind_speed_10m) || 0;
        const precipMm = Number(cur.precipitation) || 0;
        const weatherCode = Number(cur.weather_code) || 0;
        const elevM = pt.elevationM ?? (typeof entry.elevation === 'number' ? Math.round(entry.elevation) : undefined);
        const decoded = decodeWmoWeather(weatherCode, windKmh, precipMm, elevM);

        return {
          role: pt.role,
          label: pt.label,
          lat: pt.lat,
          lng: pt.lng,
          elevationM: elevM,
          temperatureC: Number.isFinite(tempC) ? Math.round(tempC) : 0,
          windKmh: Math.round(windKmh),
          precipitationMm: Number(precipMm.toFixed(1)),
          weatherCode,
          conditionLabel: decoded.conditionLabel,
          severity: decoded.severity,
          advisory: decoded.advisory,
        };
      });

      const payload = { points: weatherPoints };
      cacheSet(cacheKey, payload, 10 * 60 * 1000);
      return res.json(payload);
    } catch {
      return res.status(502).json({ error: 'Weather service temporarily unavailable', points: [] });
    }
  });

  // 5. High-Recall Street-Level Shops, General Stores, Malls & Nearby POIs
  app.post('/api/pois', async (req, res) => {
    try {
      const { category, scope, bounds, routeSamples, center, customQuery } = req.body || {};
      const cleanCustom = sanitizeText(customQuery, 60);
      const safeCategory = VALID_POI_CATEGORIES.has(category) ? category : 'all_shops';

      if (!VALID_POI_CATEGORIES.has(category) && cleanCustom.length < 2) {
        return res.status(400).json({ error: 'Unsupported POI category' });
      }

      const refLat = parseCoord(center?.lat) ?? 28.6139;
      const refLng = parseCoord(center?.lng) ?? 77.209;

      if (scope === 'route' && Array.isArray(routeSamples) && routeSamples.length >= 2) {
        const pts: { lat: number; lng: number }[] = [];
        for (const p of routeSamples) {
          const lat = parseCoord(p?.lat);
          const lng = parseCoord(p?.lng);
          if (lat !== null && lng !== null && isValidLat(lat) && isValidLng(lng)) {
            pts.push({ lat, lng });
          }
        }
        if (pts.length < 2) {
          return res.status(400).json({ error: 'Invalid route sample coordinates' });
        }

        const cacheKey = `pois2:route:${safeCategory}:${cleanCustom.toLowerCase()}:${pts[0].lat.toFixed(2)}:${pts[pts.length - 1].lat.toFixed(2)}:${pts.length}`;
        const cached = cacheGet<any>(cacheKey);
        if (cached) return res.json(cached);

        let minLat = Infinity;
        let maxLat = -Infinity;
        let minLng = Infinity;
        let maxLng = -Infinity;
        for (const p of pts) {
          if (p.lat < minLat) minLat = p.lat;
          if (p.lat > maxLat) maxLat = p.lat;
          if (p.lng < minLng) minLng = p.lng;
          if (p.lng > maxLng) maxLng = p.lng;
        }

        const pad = Math.min(0.06, Math.max(0.006, (maxLat - minLat) * 0.25));
        const routeBbox = {
          south: Math.max(-89, minLat - pad),
          north: Math.min(89, maxLat + pad),
          west: Math.max(-179, minLng - pad),
          east: Math.min(179, maxLng + pad),
        };

        const midPt = pts[Math.floor(pts.length / 2)];
        const [ttAlongResults, ovpResults, nomResults] = await Promise.all([
          searchAlongRouteViaTomTom(safeCategory, pts, cleanCustom || undefined),
          searchPoisViaOverpassMicro(safeCategory, routeBbox, midPt.lat, midPt.lng, cleanCustom || undefined),
          searchPoisViaNominatim(safeCategory, routeBbox, midPt.lat, midPt.lng, 20, cleanCustom || undefined),
        ]);

        const merged = deduplicatePois([...ttAlongResults, ...ovpResults, ...nomResults])
          .map((poi) => {
            if (typeof poi.detourTimeSec === 'number') return poi;
            let minDist = Infinity;
            for (const p of pts) {
              const d = haversineM(p.lat, p.lng, poi.lat, poi.lng);
              if (d < minDist) minDist = d;
            }
            return { ...poi, distanceMeters: Math.round(minDist) };
          })
          .sort((a, b) => (a.detourTimeSec ?? 99999) - (b.detourTimeSec ?? 99999) || (a.distanceMeters ?? 0) - (b.distanceMeters ?? 0))
          .slice(0, 45);

        const payload = { pois: merged };
        if (merged.length > 0) cacheSet(cacheKey, payload, 5 * 60 * 1000);
        return res.json(payload);
      }

      // Viewport area search (TomTom POI Search v2 + street-block Overpass micro-burst + Nominatim/Photon fallback)
      const south = parseCoord(bounds?.south);
      const west = parseCoord(bounds?.west);
      const north = parseCoord(bounds?.north);
      const east = parseCoord(bounds?.east);

      let s = south ?? refLat - 0.12;
      let n = north ?? refLat + 0.12;
      let w = west ?? refLng - 0.12;
      let e = east ?? refLng + 0.12;

      if (!isValidLat(s) || !isValidLat(n) || !isValidLng(w) || !isValidLng(e) || n <= s || e <= w) {
        s = refLat - 0.12;
        n = refLat + 0.12;
        w = refLng - 0.12;
        e = refLng + 0.12;
      }

      const maxSpan = 2.5;
      if (n - s > maxSpan) {
        const midLat = (n + s) / 2;
        s = midLat - maxSpan / 2;
        n = midLat + maxSpan / 2;
      }
      if (e - w > maxSpan) {
        const midLng = (e + w) / 2;
        w = midLng - maxSpan / 2;
        e = midLng + maxSpan / 2;
      }

      const bbox = { south: s, west: w, north: n, east: e };
      const cacheKey = `pois3:vp:${safeCategory}:${cleanCustom.toLowerCase()}:${s.toFixed(3)}:${w.toFixed(3)}:${n.toFixed(3)}:${e.toFixed(3)}`;
      const cached = cacheGet<any>(cacheKey);
      if (cached) return res.json(cached);

      const [ttResults, ovpResults, nomResults, phResults] = await Promise.all([
        searchPoisViaTomTom(safeCategory, bbox, refLat, refLng, cleanCustom || undefined),
        searchPoisViaOverpassMicro(safeCategory, bbox, refLat, refLng, cleanCustom || undefined),
        searchPoisViaNominatim(safeCategory, bbox, refLat, refLng, 22, cleanCustom || undefined),
        searchPoisViaPhoton(safeCategory, bbox, refLat, refLng, cleanCustom || undefined),
      ]);

      const pois = deduplicatePois([...ttResults, ...ovpResults, ...nomResults, ...phResults])
        .sort((a, b) => (a.distanceMeters ?? 0) - (b.distanceMeters ?? 0))
        .slice(0, 65);

      const payload = { pois };
      if (pois.length > 0) cacheSet(cacheKey, payload, 5 * 60 * 1000);
      return res.json(payload);
    } catch {
      return res.status(502).json({
        error: 'Could not load nearby places right now. Please try again in a moment.',
        pois: [],
      });
    }
  });

  // 6. Live Road & Bazaar Street Graph Extractor for Algorithm Lab
  app.post('/api/road-graph', async (req, res) => {
    try {
      const { centerLat, centerLng, includeFootways } = req.body || {};
      const lat = parseCoord(centerLat);
      const lng = parseCoord(centerLng);
      if (lat === null || lng === null || !isValidLat(lat) || !isValidLng(lng)) {
        return res.status(400).json({ error: 'Invalid center coordinates' });
      }
      const bazaarMode = Boolean(includeFootways);

      const cacheKey = `graph2:${bazaarMode ? 'bz' : 'rd'}:${lat.toFixed(3)}:${lng.toFixed(3)}`;
      const cached = cacheGet<any>(cacheKey);
      if (cached) return res.json(cached);

      const deltaLat = bazaarMode ? 0.0055 : 0.015;
      const deltaLng = bazaarMode ? 0.0065 : 0.017;
      const s = lat - deltaLat;
      const n = lat + deltaLat;
      const w = lng - deltaLng;
      const e = lng + deltaLng;

      const highwayRegex = bazaarMode
        ? '^(primary|secondary|tertiary|residential|living_street|pedestrian|footway|service|steps|unclassified|path)$'
        : '^(motorway|trunk|primary|secondary|tertiary|residential)$';

      const ql = `
        [out:json][timeout:6];
        (
          way["highway"~"${highwayRegex}"](${s.toFixed(5)},${w.toFixed(5)},${n.toFixed(5)},${e.toFixed(5)});
        );
        (._;>;);
        out body;
      `;

      const overpassData = await queryOverpassFast(ql, 4500);
      if (overpassData && Array.isArray(overpassData.elements) && overpassData.elements.length > 25) {
        const rawNodes = new Map<string, { id: string; lat: number; lng: number }>();
        const ways: { nodes: string[]; name?: string }[] = [];

        for (const el of overpassData.elements) {
          if (el.type === 'node' && isValidLat(el.lat) && isValidLng(el.lon)) {
            rawNodes.set(String(el.id), { id: String(el.id), lat: el.lat, lng: el.lon });
          } else if (el.type === 'way' && Array.isArray(el.nodes) && el.nodes.length >= 2) {
            ways.push({ nodes: el.nodes.map(String), name: el.tags?.name || el.tags?.ref });
          }
        }

        const adjacency: Record<string, { to: string; weightM: number; roadName?: string }[]> = {};
        const usedNodes: Record<string, { id: string; lat: number; lng: number }> = {};

        for (const way of ways) {
          const step = way.nodes.length > 16 ? 2 : 1;
          const pts: string[] = [];
          for (let i = 0; i < way.nodes.length; i += step) pts.push(way.nodes[i]);
          if (pts[pts.length - 1] !== way.nodes[way.nodes.length - 1]) {
            pts.push(way.nodes[way.nodes.length - 1]);
          }
          for (let i = 0; i < pts.length - 1; i++) {
            const a = rawNodes.get(pts[i]);
            const b = rawNodes.get(pts[i + 1]);
            if (!a || !b || a.id === b.id) continue;
            const dist = Math.max(1, Math.round(haversineM(a.lat, a.lng, b.lat, b.lng)));
            usedNodes[a.id] = a;
            usedNodes[b.id] = b;
            if (!adjacency[a.id]) adjacency[a.id] = [];
            if (!adjacency[b.id]) adjacency[b.id] = [];
            if (!adjacency[a.id].some((x) => x.to === b.id)) {
              adjacency[a.id].push({ to: b.id, weightM: dist, roadName: way.name });
            }
            if (!adjacency[b.id].some((x) => x.to === a.id)) {
              adjacency[b.id].push({ to: a.id, weightM: dist, roadName: way.name });
            }
          }
        }

        const visited = new Set<string>();
        let largestComp: string[] = [];
        for (const id of Object.keys(usedNodes)) {
          if (visited.has(id)) continue;
          const comp: string[] = [];
          const queue = [id];
          visited.add(id);
          while (queue.length > 0) {
            const cur = queue.shift()!;
            comp.push(cur);
            for (const edge of adjacency[cur] || []) {
              if (!visited.has(edge.to)) {
                visited.add(edge.to);
                queue.push(edge.to);
              }
            }
          }
          if (comp.length > largestComp.length) largestComp = comp;
        }

        if (largestComp.length >= 15) {
          const compSet = new Set(largestComp);
          const finalNodes: Record<string, { id: string; lat: number; lng: number }> = {};
          const finalAdj: Record<string, { to: string; weightM: number; roadName?: string }[]> = {};
          let swId = largestComp[0];
          let neId = largestComp[0];
          let minScore = Infinity;
          let maxScore = -Infinity;

          for (const id of largestComp) {
            const node = usedNodes[id];
            finalNodes[id] = node;
            finalAdj[id] = (adjacency[id] || []).filter((edge) => compSet.has(edge.to));
            const score = node.lat + node.lng;
            if (score < minScore) {
              minScore = score;
              swId = id;
            }
            if (score > maxScore) {
              maxScore = score;
              neId = id;
            }
          }

          const graph = {
            id: `osm_${bazaarMode ? 'bazaar_' : ''}${lat.toFixed(3)}_${lng.toFixed(3)}`,
            name: `${bazaarMode ? 'Live OSM Bazaar Alleys' : 'Live OSM Roads'} (${largestComp.length} nodes)`,
            description: `Real OpenStreetMap ${bazaarMode ? 'alleys, lanes & steps' : 'street network'} around ${lat.toFixed(3)}°N, ${lng.toFixed(3)}°E`,
            nodes: finalNodes,
            adjacency: finalAdj,
            defaultStartId: swId,
            defaultEndId: neId,
            center: { lat, lng },
            zoom: bazaarMode ? 16 : 14,
          };
          cacheSet(cacheKey, { graph }, 10 * 60 * 1000);
          return res.json({ graph });
        }
      }

      const osrmGraph = await buildOsrmLiveRoadGraph(lat, lng, bazaarMode);
      if (osrmGraph) {
        cacheSet(cacheKey, { graph: osrmGraph }, 10 * 60 * 1000);
        return res.json({ graph: osrmGraph });
      }

      return res.status(404).json({
        error: 'Too few connected streets at this location. Pan to a town or market and try again.',
      });
    } catch {
      return res.status(502).json({
        error: 'Could not extract live road graph right now. Please try again shortly.',
      });
    }
  });

  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`MargPath server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
