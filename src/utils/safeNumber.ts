/**
 * Safe numeric and coordinate formatting guards to prevent runtime TypeErrors
 * (e.g. calling .toFixed on null/undefined/NaN) across maps, reports, and cards.
 */
export function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

export function safeNumber(value: unknown, fallback = 0): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

export function safeFixed(value: unknown, digits = 1, fallback = '0'): string {
  const n = safeNumber(value, Number.NaN);
  if (!Number.isFinite(n)) return fallback;
  return n.toFixed(digits);
}

export function hasValidCoords(lat: unknown, lng: unknown): lat is number {
  const la = safeNumber(lat, Number.NaN);
  const ln = safeNumber(lng, Number.NaN);
  return Number.isFinite(la) && Number.isFinite(ln) && Math.abs(la) <= 90 && Math.abs(ln) <= 180;
}
