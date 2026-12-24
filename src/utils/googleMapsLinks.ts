import type { LogisticsStatus, RouteMetricsSummary } from '../types/tailor';
import { mapsApi } from '../services/api';

export interface LatLngPoint {
  lat: number;
  lng: number;
}

export interface ComputedRouteResult {
  summary: RouteMetricsSummary;
  pathCoords: LatLngPoint[];
  encodedPolyline?: string;
}

// Session-only in-memory deduplication cache (never persisted to localStorage/disk per GMP ToS)
const SESSION_ROUTE_TTL_MS = 15 * 60 * 1000;
const sessionRouteCache = new Map<string, { result: ComputedRouteResult; expiresAt: number }>();
const sessionNoRouteCache = new Map<string, number>();
const inFlightRoutes = new Map<string, Promise<ComputedRouteResult | null>>();

// Once /api/maps/route reports no server key configured, skip redundant proxy hops for the session
let serverProxyDisabledForSession = false;

// When server daily quota (global or per-user) is reached, block further paid Routes/Geocode calls
let quotaExceededForSession = false;
let sessionQuotaResetsAtBst = '12:00 AM BST';

export function isMapsQuotaExceededInSession(): boolean {
  return quotaExceededForSession;
}

export function getSessionQuotaResetsAtBst(): string {
  return sessionQuotaResetsAtBst;
}

export function markMapsQuotaExceededInSession(detail?: {
  quotaReason?: string;
  resetsAtBst?: string;
}): void {
  quotaExceededForSession = true;
  if (detail?.resetsAtBst) {
    sessionQuotaResetsAtBst = detail.resetsAtBst;
  }
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(
      new CustomEvent('gmp-quota-exceeded', {
        detail: {
          quotaReason: detail?.quotaReason || 'DAILY_LIMIT_REACHED',
          resetsAtBst: sessionQuotaResetsAtBst,
        },
      })
    );
  }
}

export function resetSessionQuotaFlag(): void {
  quotaExceededForSession = false;
}

export function makeRoutePairKey(origin: LatLngPoint, destination: LatLngPoint): string {
  return `${origin.lat.toFixed(4)},${origin.lng.toFixed(4)}->${destination.lat.toFixed(4)},${destination.lng.toFixed(4)}`;
}

export function getCachedSessionRoute(origin: LatLngPoint, destination: LatLngPoint): ComputedRouteResult | null {
  const key = makeRoutePairKey(origin, destination);
  const entry = sessionRouteCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    sessionRouteCache.delete(key);
    return null;
  }
  return entry.result;
}

/**
 * Computes a single DRIVING route (TRAFFIC_UNAWARE Essentials tier) with strict
 * coordinate deduplication, optional server proxy support, and Maps JS SDK fallback.
 * Never auto-retries 429/403/400 responses.
 */
export async function computeDrivingRouteOnce(
  origin: LatLngPoint,
  destination: LatLngPoint,
  routesLib?: any,
  geometryLib?: any
): Promise<ComputedRouteResult | null> {
  if (
    !Number.isFinite(origin.lat) ||
    !Number.isFinite(origin.lng) ||
    !Number.isFinite(destination.lat) ||
    !Number.isFinite(destination.lng)
  ) {
    return null;
  }

  const key = makeRoutePairKey(origin, destination);
  const cached = getCachedSessionRoute(origin, destination);
  if (cached) return cached;

  if (quotaExceededForSession) {
    return null;
  }

  const existingFlight = inFlightRoutes.get(key);
  if (existingFlight) return existingFlight;

  const task = (async (): Promise<ComputedRouteResult | null> => {
    // 1. Optional server-side Routes API proxy (when GOOGLE_MAPS_SERVER_API_KEY is configured)
    if (!serverProxyDisabledForSession) {
      try {
        const proxyRes = await mapsApi.computeServerRoute(origin, destination);
        if (proxyRes?.quotaExceeded) {
          markMapsQuotaExceededInSession({
            quotaReason: proxyRes.quotaReason,
            resetsAtBst: proxyRes.resetsAtBst,
          });
          return null;
        }
        if (proxyRes?.available && proxyRes.route) {
          let pathCoords: LatLngPoint[] = [];
          if (proxyRes.route.encodedPolyline && geometryLib?.encoding?.decodePath) {
            const decoded = geometryLib.encoding.decodePath(proxyRes.route.encodedPolyline);
            pathCoords = decoded.map((pt: any) => ({
              lat: typeof pt.lat === 'function' ? pt.lat() : pt.lat,
              lng: typeof pt.lng === 'function' ? pt.lng() : pt.lng,
            }));
          }
          const result: ComputedRouteResult = {
            summary: {
              distanceMeters: proxyRes.route.distanceMeters,
              distanceKm: proxyRes.route.distanceKm,
              durationSeconds: proxyRes.route.durationSeconds,
              durationMinutes: proxyRes.route.durationMinutes,
              calculatedAt: proxyRes.route.calculatedAt,
              travelMode: 'DRIVING',
            },
            pathCoords,
            encodedPolyline: proxyRes.route.encodedPolyline,
          };
          sessionRouteCache.set(key, { result, expiresAt: Date.now() + SESSION_ROUTE_TTL_MS });
          return result;
        }
        if (proxyRes?.available && proxyRes.noRoute) {
          sessionNoRouteCache.set(key, Date.now() + SESSION_ROUTE_TTL_MS);
          return null;
        }
        if (proxyRes?.fallbackToClientSdk) {
          serverProxyDisabledForSession = true;
        } else if (proxyRes && proxyRes.available === false && proxyRes.fallbackToClientSdk === false) {
          return null;
        }
      } catch {
        serverProxyDisabledForSession = true;
      }
    }

    if (quotaExceededForSession) {
      return null;
    }

    // 2. Official Google Maps JavaScript SDK Routes API (Route.computeRoutes)
    const activeRoutesLib = routesLib || (window as any)?.google?.maps?.routes;
    if (!activeRoutesLib?.Route?.computeRoutes) {
      return null;
    }

    try {
      const response = await activeRoutesLib.Route.computeRoutes({
        origin: { lat: origin.lat, lng: origin.lng },
        destination: { lat: destination.lat, lng: destination.lng },
        travelMode: 'DRIVING',
        routingPreference: 'TRAFFIC_UNAWARE',
        fields: ['path', 'distanceMeters', 'durationMillis', 'viewport'],
      });

      const primary = response?.routes?.[0];
      if (!primary) {
        sessionNoRouteCache.set(key, Date.now() + SESSION_ROUTE_TTL_MS);
        return null;
      }

      const distanceMeters = Math.max(0, Math.round(Number(primary.distanceMeters || 0)));
      const durationMillis = Math.max(0, Number(primary.durationMillis || 0));
      const durationSeconds = Math.max(60, Math.round(durationMillis / 1000));
      const durationMinutes = Math.max(1, Math.round(durationSeconds / 60));

      let pathCoords: LatLngPoint[] = [];
      if (Array.isArray(primary.path) && primary.path.length > 0) {
        pathCoords = primary.path
          .map((pt: any) => ({
            lat: typeof pt.lat === 'function' ? pt.lat() : Number(pt.lat),
            lng: typeof pt.lng === 'function' ? pt.lng() : Number(pt.lng),
          }))
          .filter((p: LatLngPoint) => Number.isFinite(p.lat) && Number.isFinite(p.lng));
      } else if (typeof primary.createPolylines === 'function') {
        const tempPolylines = primary.createPolylines();
        if (Array.isArray(tempPolylines) && tempPolylines[0]?.getPath) {
          const pts = tempPolylines[0].getPath().getArray();
          pathCoords = pts.map((pt: any) => ({
            lat: typeof pt.lat === 'function' ? pt.lat() : Number(pt.lat),
            lng: typeof pt.lng === 'function' ? pt.lng() : Number(pt.lng),
          }));
        }
      }

      const result: ComputedRouteResult = {
        summary: {
          distanceMeters,
          distanceKm: Number((distanceMeters / 1000).toFixed(2)),
          durationSeconds,
          durationMinutes,
          calculatedAt: new Date().toISOString(),
          travelMode: 'DRIVING',
        },
        pathCoords,
      };
      sessionRouteCache.set(key, { result, expiresAt: Date.now() + SESSION_ROUTE_TTL_MS });
      return result;
    } catch {
      // Never auto-retry on 429/403/400; return null so UI gracefully uses fallback distance
      return null;
    }
  })();

  inFlightRoutes.set(key, task);
  try {
    return await task;
  } finally {
    inFlightRoutes.delete(key);
  }
}

/**
 * Checks whether a customer map pin is reachable by driving road via Google Routes API
 * (reusing the 15-minute session route cache with zero duplicate billing) and returns
 * the snapped final road endpoint so the UI can warn or 1-tap snap off-road pins.
 */
export async function checkPinDrivingReachability(
  origin: LatLngPoint,
  destination: LatLngPoint,
  routesLib?: any,
  geometryLib?: any
): Promise<{
  checked: boolean;
  noRoute: boolean;
  snappedRoadEnd: LatLngPoint | null;
  routeResult: ComputedRouteResult | null;
}> {
  const key = makeRoutePairKey(origin, destination);
  const noRouteExpiry = sessionNoRouteCache.get(key);
  if (noRouteExpiry && Date.now() < noRouteExpiry) {
    return { checked: true, noRoute: true, snappedRoadEnd: null, routeResult: null };
  }

  const routeResult = await computeDrivingRouteOnce(origin, destination, routesLib, geometryLib);
  if (routeResult) {
    const snappedRoadEnd =
      routeResult.pathCoords.length > 0
        ? routeResult.pathCoords[routeResult.pathCoords.length - 1]
        : null;
    return { checked: true, noRoute: false, snappedRoadEnd, routeResult };
  }

  const confirmedNoRouteExpiry = sessionNoRouteCache.get(key);
  if (confirmedNoRouteExpiry && Date.now() < confirmedNoRouteExpiry) {
    return { checked: true, noRoute: true, snappedRoadEnd: null, routeResult: null };
  }

  // Routes API unavailable (no key / offline / quota) — do not falsely block customer
  return { checked: false, noRoute: false, snappedRoadEnd: null, routeResult: null };
}

/**
 * Builds a $0 Google Maps turn-by-turn driving navigation URL.
 * Omitting origin launches navigation directly from the driver's phone in Google Maps.
 * Supplying origin previews the exact Workshop -> Target driving route.
 */
export function buildGoogleMapsNavigationUrl(
  destination: { lat?: number; lng?: number; address?: string },
  origin?: { lat?: number; lng?: number }
): string {
  const params = new URLSearchParams({ api: '1', travelmode: 'driving' });

  if (
    origin &&
    typeof origin.lat === 'number' &&
    typeof origin.lng === 'number' &&
    Number.isFinite(origin.lat) &&
    Number.isFinite(origin.lng)
  ) {
    params.set('origin', `${origin.lat},${origin.lng}`);
  }

  if (
    typeof destination.lat === 'number' &&
    typeof destination.lng === 'number' &&
    Number.isFinite(destination.lat) &&
    Number.isFinite(destination.lng)
  ) {
    params.set('destination', `${destination.lat},${destination.lng}`);
  } else if (destination.address && destination.address.trim()) {
    params.set('destination', destination.address.trim());
  } else {
    return 'https://www.google.com/maps';
  }

  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

export function buildGoogleMapsPinUrl(lat?: number, lng?: number, address?: string): string {
  if (typeof lat === 'number' && typeof lng === 'number' && Number.isFinite(lat) && Number.isFinite(lng)) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${lat},${lng}`)}`;
  }
  if (address && address.trim()) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address.trim())}`;
  }
  return 'https://www.google.com/maps';
}

export function formatRouteDuration(minutes?: number, isBn = false): string {
  if (typeof minutes !== 'number' || !Number.isFinite(minutes) || minutes <= 0) {
    return isBn ? '—' : '—';
  }
  const rounded = Math.max(1, Math.round(minutes));
  if (rounded < 60) {
    return isBn ? `${rounded} মিনিট` : `${rounded} min`;
  }
  const hrs = Math.floor(rounded / 60);
  const rem = rounded % 60;
  if (isBn) {
    return rem > 0 ? `${hrs} ঘন্টা ${rem} মি.` : `${hrs} ঘন্টা`;
  }
  return rem > 0 ? `${hrs} hr ${rem} min` : `${hrs} hr`;
}

export const LOGISTICS_STATUS_STEPS: Array<{
  value: LogisticsStatus;
  labelEn: string;
  labelBn: string;
  badgeClass: string;
  activeBtnClass: string;
}> = [
  {
    value: 'assigned',
    labelEn: 'Assigned',
    labelBn: 'নির্ধারিত',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-300',
    activeBtnClass: 'bg-slate-800 text-white border-slate-800',
  },
  {
    value: 'picked_up',
    labelEn: 'Picked Up',
    labelBn: 'সংগ্রহ সম্পন্ন',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-300',
    activeBtnClass: 'bg-amber-600 text-white border-amber-600',
  },
  {
    value: 'on_the_way',
    labelEn: 'On the Way',
    labelBn: 'পথে রয়েছে',
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-300',
    activeBtnClass: 'bg-sky-600 text-white border-sky-600',
  },
  {
    value: 'delivered',
    labelEn: 'Delivered',
    labelBn: 'ডেলিভারি সম্পন্ন',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-300',
    activeBtnClass: 'bg-emerald-600 text-white border-emerald-600',
  },
];

export function deriveLogisticsStatus(orderOrPickup: any): LogisticsStatus {
  const explicit = orderOrPickup?.logisticsStatus;
  if (explicit === 'assigned' || explicit === 'picked_up' || explicit === 'on_the_way' || explicit === 'delivered') {
    return explicit;
  }
  const stage = String(orderOrPickup?.currentStage || orderOrPickup?.status || '').toLowerCase();
  if (stage === 'delivered') return 'delivered';
  if (stage === 'out_for_delivery' || stage === 'deliveryman_enroute_pickup' || stage === 'in_transit' || stage === 'shipped') {
    return 'on_the_way';
  }
  if (
    stage === 'collected' ||
    stage === 'completed' ||
    stage === 'fabric_received_at_shop' ||
    stage === 'cutting_in_progress' ||
    stage === 'stitching_in_progress' ||
    stage === 'quality_and_ironing'
  ) {
    return 'picked_up';
  }
  return 'assigned';
}

export function getLogisticsStatusMeta(status: LogisticsStatus) {
  return LOGISTICS_STATUS_STEPS.find(s => s.value === status) || LOGISTICS_STATUS_STEPS[0];
}
