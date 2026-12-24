import { Router, Request, Response } from 'express';
import { createRateLimiter } from '../lib/security';
import { db } from '../db';
import { requireAdmin, AuthenticatedRequest } from '../auth';
import { isPointInsideBangladesh } from '../../src/utils/bangladeshGeoResolver';
import { DEFAULT_SHOP_LAT, DEFAULT_SHOP_LNG } from '../../src/utils/geoDistance';
import {
  canConsumeMapsQuota,
  extractClientIp,
  getAdminMapsQuotaStats,
  getPublicMapsQuotaStatus,
  isSameOriginMapsRequest,
  recordMapsQuotaUsage,
  resetMapsQuotaToday,
} from '../lib/mapsQuota';

export const mapsRouter = Router();

const routeProxyRateLimiter = createRateLimiter({
  windowMs: 60 * 1000, // 1 minute
  max: 15,
  message: 'Too many route calculation requests. Please try again shortly.',
});

const reverseGeocodeRateLimiter = createRateLimiter({
  windowMs: 60 * 1000, // 1 minute
  max: 15,
  message: 'Too many location lookup requests. Please try again shortly.',
});

interface CachedRouteEntry {
  distanceMeters: number;
  distanceKm: number;
  durationSeconds: number;
  durationMinutes: number;
  encodedPolyline: string;
  expiresAt: number;
}

// Short-lived in-memory operational deduplication cache (15 mins, never persisted to disk)
const ROUTE_CACHE_TTL_MS = 15 * 60 * 1000;
const MAX_CACHE_ENTRIES = 500;
const routeMemoryCache = new Map<string, CachedRouteEntry>();

function isValidLatLng(lat: unknown, lng: unknown): boolean {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

function parseDurationSeconds(durationStr: unknown): number {
  if (typeof durationStr !== 'string') return 0;
  const match = durationStr.match(/^(\d+(?:\.\d+)?)s$/);
  if (!match) return 0;
  return Math.max(0, Math.round(Number(match[1])));
}

function pruneCacheIfNeeded() {
  const now = Date.now();
  for (const [key, entry] of routeMemoryCache.entries()) {
    if (now >= entry.expiresAt) {
      routeMemoryCache.delete(key);
    }
  }
  while (routeMemoryCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = routeMemoryCache.keys().next().value;
    if (!oldestKey) break;
    routeMemoryCache.delete(oldestKey);
  }
}

/**
 * GET /api/maps/quota-status
 * Public lightweight endpoint reporting whether daily fallback mode is active
 * for this visitor (never exposes global counts or admin metrics).
 */
mapsRouter.get('/quota-status', (req: Request, res: Response) => {
  const settings = db.getData().settings;
  const ip = extractClientIp(req);
  const status = getPublicMapsQuotaStatus(ip, settings);
  return res.json(status);
});

/**
 * GET /api/maps/admin/quota
 * Admin-only live daily usage meter (BST date, global count/limit, Routes vs Geocode split).
 */
mapsRouter.get('/admin/quota', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
  const settings = db.getData().settings;
  return res.json(getAdminMapsQuotaStats(settings));
});

/**
 * POST /api/maps/admin/quota/reset
 * Admin-only manual reset of today's daily counter.
 */
mapsRouter.post('/admin/quota/reset', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
  resetMapsQuotaToday();
  const settings = db.getData().settings;
  return res.json({
    success: true,
    stats: getAdminMapsQuotaStats(settings),
  });
});

/**
 * POST /api/maps/route
 * Hardened server-side Google Routes API proxy using GOOGLE_MAPS_SERVER_API_KEY.
 * - Verifies same-origin requests (blocks external scrapers)
 * - Locks origin to the configured workshop coordinates (prevents arbitrary A->B abuse)
 * - Validates destination inside Bangladesh
 * - Checks 15-min cache BEFORE consuming daily quota
 * - Enforces Admin-configured Global (default 300/day) & Per-User IP (default 7/day) caps
 */
mapsRouter.post('/route', routeProxyRateLimiter, async (req: Request, res: Response) => {
  if (!isSameOriginMapsRequest(req)) {
    return res.status(403).json({
      error: 'Cross-origin map route requests are not permitted.',
      code: 'CROSS_ORIGIN_BLOCKED',
    });
  }

  const { destination } = req.body || {};
  if (!destination || !isValidLatLng(destination.lat, destination.lng)) {
    return res.status(400).json({
      error: 'Valid numeric destination coordinates are required.',
      code: 'INVALID_COORDINATES',
    });
  }

  if (!isPointInsideBangladesh(destination.lat, destination.lng)) {
    return res.status(400).json({
      error: 'Route calculation is restricted to destinations inside Bangladesh.',
      code: 'OUTSIDE_BANGLADESH',
    });
  }

  const settings = db.getData().settings;
  const shopLat =
    typeof settings?.shopLat === 'number' && Number.isFinite(settings.shopLat)
      ? settings.shopLat
      : DEFAULT_SHOP_LAT;
  const shopLng =
    typeof settings?.shopLng === 'number' && Number.isFinite(settings.shopLng)
      ? settings.shopLng
      : DEFAULT_SHOP_LNG;

  // Round to 4 decimals (~11m) for safe session deduplication — cache hits never consume quota
  const cacheKey = `${shopLat.toFixed(4)},${shopLng.toFixed(4)}->${destination.lat.toFixed(4)},${destination.lng.toFixed(4)}`;
  const cached = routeMemoryCache.get(cacheKey);
  if (cached && Date.now() < cached.expiresAt) {
    return res.json({
      available: true,
      cached: true,
      route: {
        distanceMeters: cached.distanceMeters,
        distanceKm: cached.distanceKm,
        durationSeconds: cached.durationSeconds,
        durationMinutes: cached.durationMinutes,
        encodedPolyline: cached.encodedPolyline,
        calculatedAt: new Date().toISOString(),
        travelMode: 'DRIVING',
      },
    });
  }

  // Enforce daily quota before any uncached route lookup (including client SDK fallback)
  const ip = extractClientIp(req);
  const quotaCheck = canConsumeMapsQuota(ip, settings);
  if (!quotaCheck.allowed) {
    return res.status(200).json({
      available: false,
      quotaExceeded: true,
      quotaReason: quotaCheck.reason || 'GLOBAL_DAILY_LIMIT',
      fallbackMode: 'free_offline',
      fallbackToClientSdk: false,
      remainingUserChecks: 0,
      resetsAtBst: quotaCheck.resetsAtBst,
    });
  }

  const serverApiKey = (process.env.GOOGLE_MAPS_SERVER_API_KEY || '').trim();
  if (!serverApiKey) {
    // Still count uncached route attempts against daily quota so client SDK respects daily limits
    recordMapsQuotaUsage(ip, 'route', settings);
    return res.status(200).json({
      available: false,
      fallbackToClientSdk: true,
    });
  }

  recordMapsQuotaUsage(ip, 'route', settings);

  try {
    const response = await fetch('https://routes.googleapis.com/directions/v2:computeRoutes', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': serverApiKey,
        'X-Goog-FieldMask': 'routes.distanceMeters,routes.duration,routes.polyline.encodedPolyline',
      },
      body: JSON.stringify({
        origin: {
          location: {
            latLng: {
              latitude: shopLat,
              longitude: shopLng,
            },
          },
        },
        destination: {
          location: {
            latLng: {
              latitude: destination.lat,
              longitude: destination.lng,
            },
          },
        },
        travelMode: 'DRIVE',
        routingPreference: 'TRAFFIC_UNAWARE',
        computeAlternativeRoutes: false,
        languageCode: 'en-US',
        units: 'METRIC',
      }),
    });

    // Halt without auto-retry on 429 / 403 / 400 per GMP safety guardrails
    if (!response.ok) {
      return res.status(200).json({
        available: false,
        fallbackToClientSdk: response.status === 403 || response.status === 400,
        upstreamStatus: response.status,
      });
    }

    const payload = (await response.json()) as {
      routes?: Array<{
        distanceMeters?: number;
        duration?: string;
        polyline?: { encodedPolyline?: string };
      }>;
    };

    const primary = payload?.routes?.[0];
    if (!primary || typeof primary.distanceMeters !== 'number') {
      return res.status(200).json({
        available: true,
        noRoute: true,
        route: null,
      });
    }

    const distanceMeters = Math.max(0, Math.round(primary.distanceMeters));
    const distanceKm = Number((distanceMeters / 1000).toFixed(2));
    const durationSeconds = parseDurationSeconds(primary.duration);
    const durationMinutes = Math.max(1, Math.round(durationSeconds / 60));
    const encodedPolyline = primary.polyline?.encodedPolyline || '';

    pruneCacheIfNeeded();
    routeMemoryCache.set(cacheKey, {
      distanceMeters,
      distanceKm,
      durationSeconds,
      durationMinutes,
      encodedPolyline,
      expiresAt: Date.now() + ROUTE_CACHE_TTL_MS,
    });

    return res.json({
      available: true,
      cached: false,
      route: {
        distanceMeters,
        distanceKm,
        durationSeconds,
        durationMinutes,
        encodedPolyline,
        calculatedAt: new Date().toISOString(),
        travelMode: 'DRIVING',
      },
    });
  } catch {
    return res.status(200).json({
      available: false,
      fallbackToClientSdk: true,
    });
  }
});

interface CachedReverseGeocodeEntry {
  countryCode?: string;
  division?: string;
  district?: string;
  thana?: string;
  locality?: string;
  formattedAddress?: string;
  primaryTypes?: string[];
  locationType?: string;
  zeroResults?: boolean;
  addressComponents?: Array<{
    long_name?: string;
    short_name?: string;
    types?: string[];
  }>;
  expiresAt: number;
}

// Short-lived in-memory operational deduplication cache (15 mins, never persisted to disk)
const REVERSE_GEOCODE_CACHE_TTL_MS = 15 * 60 * 1000;
const reverseGeocodeMemoryCache = new Map<string, CachedReverseGeocodeEntry>();

function pruneReverseGeocodeCacheIfNeeded() {
  const now = Date.now();
  for (const [key, entry] of reverseGeocodeMemoryCache.entries()) {
    if (now >= entry.expiresAt) {
      reverseGeocodeMemoryCache.delete(key);
    }
  }
  while (reverseGeocodeMemoryCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = reverseGeocodeMemoryCache.keys().next().value;
    if (!oldestKey) break;
    reverseGeocodeMemoryCache.delete(oldestKey);
  }
}

/**
 * POST /api/maps/reverse-geocode
 * Hardened server-side Google Geocoding REST API proxy using GOOGLE_MAPS_SERVER_API_KEY
 * via X-Goog-Api-Key header (never in URL query logs), same-origin check, BD bounds check,
 * 15-min cache-before-quota deduplication, and BST daily quota enforcement.
 */
mapsRouter.post(
  '/reverse-geocode',
  reverseGeocodeRateLimiter,
  async (req: Request, res: Response) => {
    if (!isSameOriginMapsRequest(req)) {
      return res.status(403).json({
        error: 'Cross-origin geocode requests are not permitted.',
        code: 'CROSS_ORIGIN_BLOCKED',
      });
    }

    const { lat, lng } = req.body || {};

    if (!isValidLatLng(lat, lng)) {
      return res.status(400).json({
        error: 'Valid numeric lat and lng coordinates are required.',
        code: 'INVALID_COORDINATES',
      });
    }

    if (!isPointInsideBangladesh(Number(lat), Number(lng))) {
      return res.status(400).json({
        error: 'Reverse geocoding is restricted to coordinates inside Bangladesh.',
        code: 'OUTSIDE_BANGLADESH',
      });
    }

    // Round to 4 decimals (~11m) for short-lived session deduplication — cache hits never consume quota
    const cacheKey = `${Number(lat).toFixed(4)},${Number(lng).toFixed(4)}`;
    const cached = reverseGeocodeMemoryCache.get(cacheKey);
    if (cached && Date.now() < cached.expiresAt) {
      return res.json({
        available: true,
        cached: true,
        zeroResults: Boolean(cached.zeroResults),
        geocode: {
          countryCode: cached.countryCode,
          division: cached.division,
          district: cached.district,
          thana: cached.thana,
          locality: cached.locality,
          formattedAddress: cached.formattedAddress,
          primaryTypes: cached.primaryTypes || [],
          locationType: cached.locationType,
          zeroResults: Boolean(cached.zeroResults),
          addressComponents: cached.addressComponents,
        },
      });
    }

    const settings = db.getData().settings;
    const ip = extractClientIp(req);
    const quotaCheck = canConsumeMapsQuota(ip, settings);
    if (!quotaCheck.allowed) {
      return res.status(200).json({
        available: false,
        quotaExceeded: true,
        quotaReason: quotaCheck.reason || 'GLOBAL_DAILY_LIMIT',
        fallbackMode: 'free_offline',
        remainingUserChecks: 0,
        resetsAtBst: quotaCheck.resetsAtBst,
      });
    }

    const serverApiKey = (process.env.GOOGLE_MAPS_SERVER_API_KEY || '').trim();
    if (!serverApiKey) {
      return res.status(200).json({
        available: false,
        reason: 'SERVER_KEY_MISSING',
      });
    }

    recordMapsQuotaUsage(ip, 'geocode', settings);

    try {
      const url = new URL('https://maps.googleapis.com/maps/api/geocode/json');
      url.searchParams.set('latlng', `${Number(lat).toFixed(6)},${Number(lng).toFixed(6)}`);
      url.searchParams.set('language', 'en');

      const response = await fetch(url.toString(), {
        method: 'GET',
        headers: {
          'X-Goog-Api-Key': serverApiKey,
        },
      });
      // Halt without auto-retry on 429 / 403 / 400 per GMP safety guardrails
      if (!response.ok) {
        return res.status(200).json({
          available: false,
          upstreamStatus: response.status,
        });
      }

      const payload = (await response.json()) as {
        status?: string;
        results?: Array<{
          formatted_address?: string;
          types?: string[];
          geometry?: {
            location_type?: string;
          };
          address_components?: Array<{
            long_name?: string;
            short_name?: string;
            types?: string[];
          }>;
        }>;
      };

      if (payload.status === 'ZERO_RESULTS') {
        pruneReverseGeocodeCacheIfNeeded();
        reverseGeocodeMemoryCache.set(cacheKey, {
          primaryTypes: [],
          locationType: 'APPROXIMATE',
          zeroResults: true,
          expiresAt: Date.now() + REVERSE_GEOCODE_CACHE_TTL_MS,
        });
        return res.status(200).json({
          available: true,
          zeroResults: true,
          upstreamStatus: 'ZERO_RESULTS',
          geocode: {
            zeroResults: true,
            upstreamStatus: 'ZERO_RESULTS',
            primaryTypes: [],
            locationType: 'APPROXIMATE',
          },
        });
      }

      if (payload.status !== 'OK' || !Array.isArray(payload.results) || payload.results.length === 0) {
        return res.status(200).json({
          available: false,
          upstreamStatus: payload.status || 'ZERO_RESULTS',
        });
      }

      // Merge components across top results to capture country + admin_level_1/2/3 + sublocality reliably
      let countryCode: string | undefined;
      let division: string | undefined;
      let district: string | undefined;
      let thana: string | undefined;
      let locality: string | undefined;
      const mergedComponents: Array<{ long_name?: string; short_name?: string; types?: string[] }> = [];

      for (const result of payload.results.slice(0, 4)) {
        const comps = Array.isArray(result.address_components) ? result.address_components : [];
        for (const c of comps) {
          const types = Array.isArray(c.types) ? c.types : [];
          if (mergedComponents.length < 24) {
            mergedComponents.push(c);
          }
          if (!countryCode && types.includes('country')) {
            countryCode = (c.short_name || c.long_name || '').toUpperCase();
          }
          if (!division && types.includes('administrative_area_level_1')) {
            division = c.long_name;
          }
          if (!district && types.includes('administrative_area_level_2')) {
            district = c.long_name;
          }
          if (!thana && types.includes('administrative_area_level_3')) {
            thana = c.long_name;
          }
          if (
            !locality &&
            (types.includes('sublocality_level_1') ||
              types.includes('sublocality') ||
              types.includes('neighborhood') ||
              types.includes('locality'))
          ) {
            locality = c.long_name;
          }
        }
      }

      const topResult = payload.results[0];
      const formattedAddress = topResult?.formatted_address || undefined;
      const primaryTypes = Array.isArray(topResult?.types) ? topResult.types.slice(0, 8) : [];
      const locationType = topResult?.geometry?.location_type || undefined;

      pruneReverseGeocodeCacheIfNeeded();
      reverseGeocodeMemoryCache.set(cacheKey, {
        countryCode,
        division,
        district,
        thana,
        locality,
        formattedAddress,
        primaryTypes,
        locationType,
        zeroResults: false,
        addressComponents: mergedComponents,
        expiresAt: Date.now() + REVERSE_GEOCODE_CACHE_TTL_MS,
      });

      return res.json({
        available: true,
        cached: false,
        zeroResults: false,
        geocode: {
          countryCode,
          division,
          district,
          thana,
          locality,
          formattedAddress,
          primaryTypes,
          locationType,
          zeroResults: false,
          addressComponents: mergedComponents,
        },
      });
    } catch {
      return res.status(200).json({
        available: false,
      });
    }
  }
);
