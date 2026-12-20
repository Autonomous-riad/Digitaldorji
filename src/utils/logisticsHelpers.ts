import { UserProfile } from '../types/auth';
import { formatBDT } from './currency';

const DHAKA_OFFSET_MS = 6 * 60 * 60 * 1000;

/**
 * Returns YYYY-MM-DD in Asia/Dhaka timezone (UTC+6).
 */
export function toDhakaDateKey(input?: Date | string | number | null): string {
  if (!input) return '';
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) return '';
  return new Date(d.getTime() + DHAKA_OFFSET_MS).toISOString().split('T')[0];
}

export function isDhakaToday(input?: Date | string | number | null): boolean {
  const key = toDhakaDateKey(input);
  if (!key) return false;
  return key === toDhakaDateKey(new Date());
}

/**
 * Single source of truth for whether a delivery order belongs to the local rider queue
 * (as opposed to nationwide courier shipping).
 */
export function isLocalDeliveryOrder(order: any): boolean {
  if (!order) return false;
  const mode = String(order.deliveryMode || '').toLowerCase();
  if (mode === 'local_rider') return true;
  if (mode === 'nationwide_courier' || mode === 'courier') return false;

  const dest = order.deliveryAddress || order.pickupAddress || {};
  const areaText = `${dest.district || order.district || ''} ${dest.area || order.area || ''} ${dest.streetAddress || order.delivery_address || ''}`.toLowerCase();
  return (
    areaText.includes('chattogram') ||
    areaText.includes('chittagong') ||
    areaText.includes('oxygen') ||
    areaText.includes('baizid') ||
    areaText.includes('kulgaon') ||
    areaText.includes('nasirabad') ||
    areaText.includes('panchlaish') ||
    areaText.includes('gec')
  );
}

export interface OrderCashDueInfo {
  grandTotal: number;
  advancePaid: number;
  balanceDue: number;
  isSettled: boolean;
  needsCashCollection: boolean;
  isPartialAdvance: boolean;
}

/**
 * Computes exact remaining cash due for bespoke, shop-fabric partial-advance, and ready-made orders.
 */
export function getOrderCashDueInfo(order: any): OrderCashDueInfo {
  const grandTotal = Math.max(
    0,
    Number(order?.grandTotal ?? order?.total ?? 0) || 0
  );
  const payStatus = String(order?.paymentStatus ?? order?.payment_status ?? '').toLowerCase();
  const isRefunded = payStatus === 'refunded';
  const isSettled = ['paid', 'cod_collected', 'verified', 'completed'].includes(payStatus);

  if (isSettled || isRefunded) {
    return {
      grandTotal,
      advancePaid: isRefunded ? 0 : grandTotal,
      balanceDue: 0,
      isSettled: true,
      needsCashCollection: false,
      isPartialAdvance: false,
    };
  }

  const rawPaid = Number(
    order?.advancePaid ?? order?.advance_paid ?? order?.paidAmount ?? 0
  );
  const advancePaid = Number.isFinite(rawPaid) && rawPaid > 0
    ? Math.min(grandTotal, rawPaid)
    : 0;

  const explicitDue = order?.balanceDue ?? order?.balance_due;
  let balanceDue: number;
  if (explicitDue !== undefined && explicitDue !== null && explicitDue !== '') {
    const parsedDue = Number(explicitDue);
    balanceDue = Number.isFinite(parsedDue)
      ? Math.max(0, Math.min(grandTotal, parsedDue))
      : Math.max(0, grandTotal - advancePaid);
  } else {
    balanceDue = Math.max(0, grandTotal - advancePaid);
  }

  // Round to nearest integer BDT if within floating point noise
  balanceDue = Math.round(balanceDue * 100) / 100;

  const isPartialAdvance = advancePaid > 0 && balanceDue > 0;
  const needsCashCollection = balanceDue > 0;

  return {
    grandTotal,
    advancePaid,
    balanceDue,
    isSettled: false,
    needsCashCollection,
    isPartialAdvance,
  };
}

/**
 * Checks whether a pickup or delivery stop is assigned to the logged-in staff/rider user.
 */
export function isStopAssignedToUser(item: any, user?: UserProfile | null): boolean {
  if (!item || !user?.name) return false;
  const assigned = String(
    item.assignedRider || item.assigned_rider || item.assignedDeliveryMan?.name || ''
  )
    .trim()
    .toLowerCase();
  if (!assigned) return false;
  const userName = user.name.trim().toLowerCase();
  return assigned === userName || assigned.includes(userName) || userName.includes(assigned);
}

/**
 * Formats a Bangladesh phone number for WhatsApp `wa.me` links.
 */
export function formatPhoneForWhatsApp(phone?: string | null): string {
  const digits = String(phone || '').replace(/\D+/g, '');
  if (!digits) return '';
  if (digits.startsWith('880')) return digits;
  if (digits.startsWith('0')) return `88${digits}`;
  if (digits.length === 10) return `880${digits}`;
  return digits;
}

/**
 * Builds a 1-tap WhatsApp "On My Way" message link for delivery riders.
 */
export function buildRiderWhatsAppUrl(params: {
  phone?: string | null;
  customerName?: string;
  orderNumber?: string;
  leg: 'pickup' | 'delivery';
  balanceDue?: number;
  riderName?: string;
  shopName?: string;
  lang?: 'bn' | 'en';
}): string | null {
  const waPhone = formatPhoneForWhatsApp(params.phone);
  if (!waPhone) return null;

  const customer = params.customerName || (params.lang === 'bn' ? 'সম্মানিত গ্রাহক' : 'Valued Customer');
  const orderRef = params.orderNumber || '';
  const shop = params.shopName || 'Digital Dorji';
  const rider = params.riderName ? ` (${params.riderName})` : '';
  const due = Math.max(0, Number(params.balanceDue) || 0);

  let text = '';
  if (params.lang === 'bn') {
    if (params.leg === 'pickup') {
      text = `আসসালামু আলাইকুম ${customer}, আমি ${shop} থেকে রাইডার${rider} বলছি। আপনার অর্ডার #${orderRef}-এর কাপড়/নমুনা সংগ্রহ করার জন্য আমি আপনার ঠিকানার উদ্দেশ্যে রওনা দিয়েছি।`;
    } else {
      const dueLine =
        due > 0
          ? ` অনুগ্রহ করে বকেয়া ${formatBDT(due, { useBanglaNumerals: true })} ক্যাশ প্রস্তুত রাখবেন।`
          : '';
      text = `আসসালামু আলাইকুম ${customer}, আমি ${shop} থেকে রাইডার${rider} বলছি। আপনার অর্ডার #${orderRef} ডেলিভারি করার জন্য আমি আপনার ঠিকানার উদ্দেশ্যে রওনা দিয়েছি।${dueLine}`;
    }
  } else {
    if (params.leg === 'pickup') {
      text = `Hello ${customer}, this is your rider${rider} from ${shop}. I am on my way to your address for fabric/sample pickup (Order #${orderRef}).`;
    } else {
      const dueLine =
        due > 0 ? ` Remaining cash due on delivery: ${formatBDT(due)}.` : '';
      text = `Hello ${customer}, this is your rider${rider} from ${shop}. I am on my way to deliver your Order #${orderRef}.${dueLine}`;
    }
  }

  return `https://wa.me/${waPhone}?text=${encodeURIComponent(text)}`;
}
