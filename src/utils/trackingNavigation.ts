/**
 * Safe order-tracking navigation & calendar delivery date helpers.
 *
 * Security & privacy guarantee:
 * - Customer phone numbers are NEVER placed in query strings (?phone=...).
 * - Intra-app tracking handoffs store temporary lookup context in sessionStorage
 *   and navigate to `/track-orders?orderId=...` (plus signed `track_token` when issued).
 */

const PENDING_TRACK_STORAGE_KEY = 'dd_pending_track_context';

export interface PendingTrackContext {
  orderId: string;
  phone?: string;
  trackToken?: string;
  createdAt: number;
}

export function buildTrackingUrl(orderId: string, trackToken?: string | null): string {
  const params = new URLSearchParams();
  const cleanOrderId = String(orderId || '').trim();
  if (cleanOrderId) {
    params.set('orderId', cleanOrderId);
  }
  const cleanToken = String(trackToken || '').trim();
  if (cleanToken) {
    params.set('track_token', cleanToken);
  }
  const qs = params.toString();
  return qs ? `/track-orders?${qs}` : '/track-orders';
}

export function storePendingTrackContext(input: {
  orderId: string;
  phone?: string | null;
  trackToken?: string | null;
}): void {
  if (typeof window === 'undefined') return;
  try {
    const cleanOrderId = String(input.orderId || '').trim();
    if (!cleanOrderId) return;
    const payload: PendingTrackContext = {
      orderId: cleanOrderId,
      phone: input.phone ? String(input.phone).trim() : undefined,
      trackToken: input.trackToken ? String(input.trackToken).trim() : undefined,
      createdAt: Date.now(),
    };
    window.sessionStorage.setItem(PENDING_TRACK_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

export function consumePendingTrackContext(orderId?: string | null): PendingTrackContext | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(PENDING_TRACK_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PendingTrackContext;
    // Expire after 30 minutes
    if (!parsed || !parsed.orderId || Date.now() - (parsed.createdAt || 0) > 30 * 60 * 1000) {
      window.sessionStorage.removeItem(PENDING_TRACK_STORAGE_KEY);
      return null;
    }
    if (orderId && parsed.orderId.toUpperCase() !== String(orderId).trim().toUpperCase()) {
      return null;
    }
    window.sessionStorage.removeItem(PENDING_TRACK_STORAGE_KEY);
    return parsed;
  } catch {
    return null;
  }
}

export function getBangladeshTodayIso(): string {
  const now = new Date();
  const bdMs = now.getTime() + 6 * 60 * 60 * 1000;
  return new Date(bdMs).toISOString().slice(0, 10);
}

/**
 * Formats an actual calendar estimated delivery date or date range
 * based on an order creation timestamp (or today) and day window.
 */
export function formatEstimatedCalendarDateRange(options: {
  baseDate?: string | Date | null;
  explicitDate?: string | null;
  minDays?: number;
  maxDays?: number;
  lang: 'en' | 'bn';
}): string {
  const { baseDate, explicitDate, minDays = 2, maxDays = 4, lang } = options;
  const locale = lang === 'bn' ? 'bn-BD' : 'en-GB';
  const fmt = new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  const fmtShort = new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
  });

  if (explicitDate) {
    const parsed = new Date(explicitDate);
    if (!Number.isNaN(parsed.getTime())) {
      return fmt.format(parsed);
    }
  }

  const origin = baseDate ? new Date(baseDate) : new Date();
  const safeOrigin = Number.isNaN(origin.getTime()) ? new Date() : origin;

  const start = new Date(safeOrigin);
  start.setDate(start.getDate() + Math.max(1, minDays));
  const end = new Date(safeOrigin);
  end.setDate(end.getDate() + Math.max(minDays, maxDays));

  if (minDays === maxDays) {
    return fmt.format(end);
  }
  return `${fmtShort.format(start)} – ${fmt.format(end)}`;
}

/**
 * Derives day window from order type / district / service tier.
 */
export function resolveDeliveryDayWindow(input: {
  division?: string | null;
  district?: string | null;
  serviceTier?: string | null;
  isReadyMadeOnly?: boolean;
}): { minDays: number; maxDays: number } {
  const div = String(input.division || '').toLowerCase();
  const dist = String(input.district || '').toLowerCase();
  const tier = String(input.serviceTier || '').toLowerCase();
  const isChattogram = dist.includes('chattogram') || dist.includes('chittagong') || (div.includes('chattogram') && !dist);
  const isDhaka = dist.includes('dhaka') || div.includes('dhaka');

  if (input.isReadyMadeOnly) {
    if (isChattogram) return { minDays: 1, maxDays: 2 };
    if (isDhaka) return { minDays: 2, maxDays: 3 };
    return { minDays: 3, maxDays: 5 };
  }

  // Tailoring / mixed orders
  if (tier === 'express') {
    if (isChattogram) return { minDays: 3, maxDays: 4 };
    if (isDhaka) return { minDays: 4, maxDays: 5 };
    return { minDays: 5, maxDays: 7 };
  }
  if (isChattogram) return { minDays: 5, maxDays: 7 };
  if (isDhaka) return { minDays: 6, maxDays: 8 };
  return { minDays: 7, maxDays: 10 };
}
