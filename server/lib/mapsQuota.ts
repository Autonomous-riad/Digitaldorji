import type { Request } from 'express';

export const DEFAULT_MAPS_GLOBAL_DAILY_LIMIT = 300;
export const DEFAULT_MAPS_PER_USER_DAILY_LIMIT = 7;
export const MIN_MAPS_GLOBAL_DAILY_LIMIT = 20;
export const MAX_MAPS_GLOBAL_DAILY_LIMIT = 10000;
export const MIN_MAPS_PER_USER_DAILY_LIMIT = 1;
export const MAX_MAPS_PER_USER_DAILY_LIMIT = 100;

export interface MapsQuotaSettingsLike {
  mapsQuotaEnabled?: boolean;
  mapsDailyGlobalLimit?: number;
  mapsDailyPerUserLimit?: number;
}

export interface PublicMapsQuotaStatus {
  quotaEnabled: boolean;
  globalLimitReached: boolean;
  userLimitReached: boolean;
  fallbackActive: boolean;
  remainingUserChecks: number;
  dateKeyBst: string;
  resetsAtBst: string;
}

export interface AdminMapsQuotaStats {
  dateKeyBst: string;
  resetsAtBst: string;
  quotaEnabled: boolean;
  globalCount: number;
  routeCount: number;
  geocodeCount: number;
  globalLimit: number;
  perUserLimit: number;
  remainingGlobal: number;
  percentUsed: number;
  uniqueUsersToday: number;
  globalLimitReached: boolean;
}

export interface QuotaCheckResult {
  allowed: boolean;
  reason?: 'GLOBAL_DAILY_LIMIT' | 'USER_DAILY_LIMIT';
  remainingUserChecks: number;
  resetsAtBst: string;
}

interface DailyQuotaState {
  dateKeyBst: string;
  globalCount: number;
  routeCount: number;
  geocodeCount: number;
  perUserCounts: Map<string, number>;
}

const BST_OFFSET_MS = 6 * 60 * 60 * 1000; // Asia/Dhaka is UTC+06:00 (no DST)

function getCurrentBstDateInfo(nowMs: number = Date.now()): {
  dateKeyBst: string;
  resetsAtBst: string;
} {
  const bstDate = new Date(nowMs + BST_OFFSET_MS);
  const year = bstDate.getUTCFullYear();
  const month = String(bstDate.getUTCMonth() + 1).padStart(2, '0');
  const day = String(bstDate.getUTCDate()).padStart(2, '0');
  const dateKeyBst = `${year}-${month}-${day}`;

  // Next midnight BST in ISO format (+06:00)
  const nextMidnightBst = new Date(Date.UTC(year, bstDate.getUTCMonth(), bstDate.getUTCDate() + 1));
  const nextY = nextMidnightBst.getUTCFullYear();
  const nextM = String(nextMidnightBst.getUTCMonth() + 1).padStart(2, '0');
  const nextD = String(nextMidnightBst.getUTCDate()).padStart(2, '0');
  const resetsAtBst = `${nextY}-${nextM}-${nextD}T00:00:00+06:00`;

  return { dateKeyBst, resetsAtBst };
}

let dailyState: DailyQuotaState = {
  dateKeyBst: getCurrentBstDateInfo().dateKeyBst,
  globalCount: 0,
  routeCount: 0,
  geocodeCount: 0,
  perUserCounts: new Map<string, number>(),
};

function ensureCurrentDayState(): { state: DailyQuotaState; resetsAtBst: string } {
  const { dateKeyBst, resetsAtBst } = getCurrentBstDateInfo();
  if (dailyState.dateKeyBst !== dateKeyBst) {
    dailyState = {
      dateKeyBst,
      globalCount: 0,
      routeCount: 0,
      geocodeCount: 0,
      perUserCounts: new Map<string, number>(),
    };
  }
  return { state: dailyState, resetsAtBst };
}

export function sanitizeMapsGlobalLimit(value: unknown): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return DEFAULT_MAPS_GLOBAL_DAILY_LIMIT;
  return Math.max(
    MIN_MAPS_GLOBAL_DAILY_LIMIT,
    Math.min(MAX_MAPS_GLOBAL_DAILY_LIMIT, Math.round(num))
  );
}

export function sanitizeMapsPerUserLimit(value: unknown): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return DEFAULT_MAPS_PER_USER_DAILY_LIMIT;
  return Math.max(
    MIN_MAPS_PER_USER_DAILY_LIMIT,
    Math.min(MAX_MAPS_PER_USER_DAILY_LIMIT, Math.round(num))
  );
}

function resolveQuotaConfig(settings?: MapsQuotaSettingsLike): {
  quotaEnabled: boolean;
  globalLimit: number;
  perUserLimit: number;
} {
  const quotaEnabled = settings?.mapsQuotaEnabled !== false;
  const globalLimit = sanitizeMapsGlobalLimit(
    settings?.mapsDailyGlobalLimit ?? DEFAULT_MAPS_GLOBAL_DAILY_LIMIT
  );
  const perUserLimit = sanitizeMapsPerUserLimit(
    settings?.mapsDailyPerUserLimit ?? DEFAULT_MAPS_PER_USER_DAILY_LIMIT
  );
  return { quotaEnabled, globalLimit, perUserLimit };
}

export function extractClientIp(req: Request): string {
  const raw =
    (typeof req.ip === 'string' && req.ip.trim()) ||
    (typeof req.socket?.remoteAddress === 'string' && req.socket.remoteAddress.trim()) ||
    'unknown';
  const normalized = raw.replace(/^::ffff:/, '').trim();
  return normalized || 'unknown';
}

function extractHostname(urlOrHost: string | undefined): string {
  if (!urlOrHost) return '';
  const trimmed = urlOrHost.trim().toLowerCase();
  if (!trimmed) return '';
  try {
    if (trimmed.includes('://')) {
      return new URL(trimmed).host.toLowerCase();
    }
    return trimmed.split(',')[0].trim().toLowerCase();
  } catch {
    return '';
  }
}

export function isSameOriginMapsRequest(req: Request): boolean {
  const originHeader = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
  const refererHeader = typeof req.headers.referer === 'string' ? req.headers.referer.trim() : '';

  // Direct same-server or non-browser requests without Origin/Referer
  if (!originHeader && !refererHeader) {
    return true;
  }

  const allowedHosts = new Set<string>();
  const hostHeader = extractHostname(typeof req.headers.host === 'string' ? req.headers.host : '');
  const forwardedHost = extractHostname(
    typeof req.headers['x-forwarded-host'] === 'string' ? req.headers['x-forwarded-host'] : ''
  );
  const appUrlHost = extractHostname(process.env.APP_URL);

  if (hostHeader) allowedHosts.add(hostHeader);
  if (forwardedHost) allowedHosts.add(forwardedHost);
  if (appUrlHost) allowedHosts.add(appUrlHost);

  const checkHost = (candidateHeader: string): boolean => {
    const candidateHost = extractHostname(candidateHeader);
    if (!candidateHost) return false;
    if (allowedHosts.has(candidateHost)) return true;
    // Allow matching hostname without port when behind localhost/proxy port mapping
    const candidateName = candidateHost.split(':')[0];
    for (const allowed of allowedHosts) {
      if (allowed.split(':')[0] === candidateName) {
        return true;
      }
    }
    return false;
  };

  if (originHeader) {
    return checkHost(originHeader);
  }
  return checkHost(refererHeader);
}

export function canConsumeMapsQuota(
  ip: string,
  settings?: MapsQuotaSettingsLike
): QuotaCheckResult {
  const { state, resetsAtBst } = ensureCurrentDayState();
  const { quotaEnabled, globalLimit, perUserLimit } = resolveQuotaConfig(settings);
  const userUsed = state.perUserCounts.get(ip) || 0;
  const remainingUserChecks = Math.max(0, perUserLimit - userUsed);

  if (!quotaEnabled) {
    return {
      allowed: true,
      remainingUserChecks,
      resetsAtBst,
    };
  }

  if (state.globalCount >= globalLimit) {
    return {
      allowed: false,
      reason: 'GLOBAL_DAILY_LIMIT',
      remainingUserChecks: 0,
      resetsAtBst,
    };
  }

  if (userUsed >= perUserLimit) {
    return {
      allowed: false,
      reason: 'USER_DAILY_LIMIT',
      remainingUserChecks: 0,
      resetsAtBst,
    };
  }

  return {
    allowed: true,
    remainingUserChecks,
    resetsAtBst,
  };
}

export function recordMapsQuotaUsage(
  ip: string,
  kind: 'route' | 'geocode',
  _settings?: MapsQuotaSettingsLike
): void {
  const { state } = ensureCurrentDayState();
  state.globalCount += 1;
  if (kind === 'route') {
    state.routeCount += 1;
  } else {
    state.geocodeCount += 1;
  }
  const prevUser = state.perUserCounts.get(ip) || 0;
  state.perUserCounts.set(ip, prevUser + 1);

  // Prevent unbounded IP map growth under high-traffic bot attacks
  if (state.perUserCounts.size > 10000) {
    const oldestIp = state.perUserCounts.keys().next().value;
    if (oldestIp) {
      state.perUserCounts.delete(oldestIp);
    }
  }
}

export function getPublicMapsQuotaStatus(
  ip: string,
  settings?: MapsQuotaSettingsLike
): PublicMapsQuotaStatus {
  const { state, resetsAtBst } = ensureCurrentDayState();
  const { quotaEnabled, globalLimit, perUserLimit } = resolveQuotaConfig(settings);
  const userUsed = state.perUserCounts.get(ip) || 0;
  const globalLimitReached = quotaEnabled && state.globalCount >= globalLimit;
  const userLimitReached = quotaEnabled && userUsed >= perUserLimit;
  const fallbackActive = quotaEnabled && (globalLimitReached || userLimitReached);
  const remainingUserChecks = globalLimitReached ? 0 : Math.max(0, perUserLimit - userUsed);

  return {
    quotaEnabled,
    globalLimitReached,
    userLimitReached,
    fallbackActive,
    remainingUserChecks,
    dateKeyBst: state.dateKeyBst,
    resetsAtBst,
  };
}

export function getAdminMapsQuotaStats(
  settings?: MapsQuotaSettingsLike
): AdminMapsQuotaStats {
  const { state, resetsAtBst } = ensureCurrentDayState();
  const { quotaEnabled, globalLimit, perUserLimit } = resolveQuotaConfig(settings);
  const remainingGlobal = Math.max(0, globalLimit - state.globalCount);
  const percentUsed = Math.min(100, Math.round((state.globalCount / Math.max(1, globalLimit)) * 100));
  const globalLimitReached = quotaEnabled && state.globalCount >= globalLimit;

  return {
    dateKeyBst: state.dateKeyBst,
    resetsAtBst,
    quotaEnabled,
    globalCount: state.globalCount,
    routeCount: state.routeCount,
    geocodeCount: state.geocodeCount,
    globalLimit,
    perUserLimit,
    remainingGlobal,
    percentUsed,
    uniqueUsersToday: state.perUserCounts.size,
    globalLimitReached,
  };
}

export function resetMapsQuotaToday(): void {
  const { dateKeyBst } = getCurrentBstDateInfo();
  dailyState = {
    dateKeyBst,
    globalCount: 0,
    routeCount: 0,
    geocodeCount: 0,
    perUserCounts: new Map<string, number>(),
  };
}

export function isMapsFallbackActiveForRequest(
  req: Request,
  settings?: MapsQuotaSettingsLike
): boolean {
  const ip = extractClientIp(req);
  const status = getPublicMapsQuotaStatus(ip, settings);
  return status.fallbackActive;
}
