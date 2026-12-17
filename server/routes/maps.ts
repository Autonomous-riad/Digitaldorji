import { Router, Request, Response } from 'express';
import { createRateLimiter } from '../lib/security';

export const mapsRouter = Router();

const routeProxyRateLimiter = createRateLimiter({
  windowMs: 60 * 1000, // 1 minute
  max: 60,
  message: 'Too many route calculation requests. Please try again shortly.',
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
 * POST /api/maps/route
 * Optional server-side Google Routes API proxy using GOOGLE_MAPS_SERVER_API_KEY.
 * Uses minimal FieldMask + TRAFFIC_UNAWARE (Essentials SKU) to minimize billing.
 * When no dedicated server key is configured, responds cleanly so the client SDK
 * uses Google Maps JS Route.computeRoutes() without CORS or referrer mismatch.
 */
mapsRouter.post('/route', routeProxyRateLimiter, async (req: Request, res: Response) => {
  const { origin, destination } = req.body || {};

  if (
    !origin ||
    !destination ||
    !isValidLatLng(origin.lat, origin.lng) ||
    !isValidLatLng(destination.lat, destination.lng)
  ) {
    return res.status(400).json({
      error: 'Valid numeric origin and destination coordinates are required.',
      code: 'INVALID_COORDINATES',
    });
  }

  const serverApiKey = (process.env.GOOGLE_MAPS_SERVER_API_KEY || '').trim();
  if (!serverApiKey) {
    return res.status(200).json({
      available: false,
      fallbackToClientSdk: true,
    });
  }

  // Round to 4 decimals (~11m) for safe session deduplication
  const cacheKey = `${origin.lat.toFixed(4)},${origin.lng.toFixed(4)}->${destination.lat.toFixed(4)},${destination.lng.toFixed(4)}`;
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
              latitude: origin.lat,
              longitude: origin.lng,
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
        available: false,
        fallbackToClientSdk: true,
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

const reverseGeocodeRateLimiter = createRateLimiter({
  windowMs: 60 * 1000, // 1 minute
  max: 60,
  message: 'Too many location lookup requests. Please try again shortly.',
});

interface CachedReverseGeocodeEntry {
  countryCode?: string;
  division?: string;
  district?: string;
  thana?: string;
  locality?: string;
  formattedAddress?: string;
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
 * Server-side Google Geocoding REST API proxy using GOOGLE_MAPS_SERVER_API_KEY.
 * Never exposed to client CORS or legacy JS google.maps.Geocoder.
 * When no dedicated server key is configured, returns { available: false } so the
 * client uses its deterministic Bangladesh polygon & 64-district/thana centroid resolver.
 */
mapsRouter.post(
  '/reverse-geocode',
  reverseGeocodeRateLimiter,
  async (req: Request, res: Response) => {
    const { lat, lng } = req.body || {};

    if (!isValidLatLng(lat, lng)) {
      return res.status(400).json({
        error: 'Valid numeric lat and lng coordinates are required.',
        code: 'INVALID_COORDINATES',
      });
    }

    const serverApiKey = (process.env.GOOGLE_MAPS_SERVER_API_KEY || '').trim();
    if (!serverApiKey) {
      return res.status(200).json({
        available: false,
      });
    }

    // Round to 4 decimals (~11m) for short-lived session deduplication
    const cacheKey = `${Number(lat).toFixed(4)},${Number(lng).toFixed(4)}`;
    const cached = reverseGeocodeMemoryCache.get(cacheKey);
    if (cached && Date.now() < cached.expiresAt) {
      return res.json({
        available: true,
        cached: true,
        geocode: {
          countryCode: cached.countryCode,
          division: cached.division,
          district: cached.district,
          thana: cached.thana,
          locality: cached.locality,
          formattedAddress: cached.formattedAddress,
          addressComponents: cached.addressComponents,
        },
      });
    }

    try {
      const url = new URL('https://maps.googleapis.com/maps/api/geocode/json');
      url.searchParams.set('latlng', `${Number(lat).toFixed(6)},${Number(lng).toFixed(6)}`);
      url.searchParams.set('language', 'en');
      url.searchParams.set('key', serverApiKey);

      const response = await fetch(url.toString(), { method: 'GET' });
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
          address_components?: Array<{
            long_name?: string;
            short_name?: string;
            types?: string[];
          }>;
        }>;
      };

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

      const formattedAddress = payload.results[0]?.formatted_address || undefined;

      pruneReverseGeocodeCacheIfNeeded();
      reverseGeocodeMemoryCache.set(cacheKey, {
        countryCode,
        division,
        district,
        thana,
        locality,
        formattedAddress,
        addressComponents: mergedComponents,
        expiresAt: Date.now() + REVERSE_GEOCODE_CACHE_TTL_MS,
      });

      return res.json({
        available: true,
        cached: false,
        geocode: {
          countryCode,
          division,
          district,
          thana,
          locality,
          formattedAddress,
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

