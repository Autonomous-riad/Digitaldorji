export interface RecentGuestOrder {
  orderNumber: string;
  phone: string;
  trackToken?: string;
  garmentSummary?: string;
  total?: number;
  savedAt: string;
}

const STORAGE_KEY = 'digitaldorji_recent_guest_orders_v1';
const MAX_RECENT_ORDERS = 5;

export function getRecentGuestOrders(): RecentGuestOrder[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item) =>
          item &&
          typeof item.orderNumber === 'string' &&
          item.orderNumber.trim().length > 0 &&
          typeof item.phone === 'string' &&
          item.phone.trim().length > 0
      )
      .slice(0, MAX_RECENT_ORDERS);
  } catch {
    return [];
  }
}

export function saveRecentGuestOrder(entry: {
  orderNumber: string;
  phone: string;
  trackToken?: string;
  garmentSummary?: string;
  total?: number;
}): RecentGuestOrder[] {
  if (typeof window === 'undefined') return [];
  const cleanOrderNumber = String(entry.orderNumber || '').trim();
  const cleanPhone = String(entry.phone || '').trim();
  if (!cleanOrderNumber || !cleanPhone) return getRecentGuestOrders();

  const existing = getRecentGuestOrders().filter(
    (o) => o.orderNumber.toLowerCase() !== cleanOrderNumber.toLowerCase()
  );
  const next: RecentGuestOrder[] = [
    {
      orderNumber: cleanOrderNumber,
      phone: cleanPhone,
      trackToken: entry.trackToken ? String(entry.trackToken).trim() : undefined,
      garmentSummary: entry.garmentSummary ? String(entry.garmentSummary).slice(0, 80) : undefined,
      total: typeof entry.total === 'number' && Number.isFinite(entry.total) ? entry.total : undefined,
      savedAt: new Date().toISOString(),
    },
    ...existing,
  ].slice(0, MAX_RECENT_ORDERS);

  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  return next;
}

export function removeRecentGuestOrder(orderNumber: string): RecentGuestOrder[] {
  if (typeof window === 'undefined') return [];
  const clean = String(orderNumber || '').trim().toLowerCase();
  const next = getRecentGuestOrders().filter((o) => o.orderNumber.toLowerCase() !== clean);
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function clearRecentGuestOrders(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}
