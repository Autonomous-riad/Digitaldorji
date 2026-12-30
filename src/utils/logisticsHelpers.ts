import { UserProfile } from '../types/auth';
import { formatBDT } from './currency';
import { buildWhatsAppHref, getWhatsAppDigits } from '../config/contactInfo';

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
  if (!item || !user) return false;
  if (typeof item.isAssignedToMe === 'boolean') return item.isAssignedToMe;

  const assignedId = String(item.assignedRiderId || item.assigned_rider_id || '').trim();
  if (assignedId && (assignedId === user.id || (user.linkedArtisanId && assignedId === user.linkedArtisanId))) {
    return true;
  }

  const assigned = String(
    item.assignedRider || item.assigned_rider || item.assignedDeliveryMan?.name || ''
  )
    .trim()
    .toLowerCase();
  if (!assigned) return false;

  const candidateNames = [user.name, user.linkedArtisanName]
    .map((n) => String(n || '').trim().toLowerCase())
    .filter(Boolean);
  return candidateNames.some(
    (candidate) => assigned === candidate || assigned.includes(candidate) || candidate.includes(assigned)
  );
}

/**
 * Formats a Bangladesh phone number for WhatsApp `wa.me` links.
 */
export function formatPhoneForWhatsApp(phone?: string | null): string {
  return getWhatsAppDigits(phone);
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

  const url = buildWhatsAppHref(params.phone, text);
  return url || null;
}

export interface DeliveryParcelLineItem {
  nameEn: string;
  nameBn: string;
  quantity: number;
  detailEn?: string;
  detailBn?: string;
}

export interface DeliveryParcelSummary {
  isReadyMade: boolean;
  categoryEn: string;
  categoryBn: string;
  items: DeliveryParcelLineItem[];
  totalPieces: number;
}

/**
 * Extracts normalized garment / Ready-Made parcel line items and total piece count
 * for rider delivery handoff verification and cash confirmation modals.
 */
export function extractDeliveryParcelSummary(order: any): DeliveryParcelSummary {
  if (!order) {
    return {
      isReadyMade: false,
      categoryEn: 'Bespoke Tailoring',
      categoryBn: 'কাস্টম টেইলারিং',
      items: [],
      totalPieces: 1,
    };
  }

  const isReadyMade = Boolean(
    order.isReadyMade ||
      String(order.orderType || '').toLowerCase() === 'ready_made' ||
      (Array.isArray(order.items) && order.items.length > 0 && order.items[0]?.product_name_en)
  );

  if (isReadyMade) {
    const rawItems: any[] = Array.isArray(order.items) ? order.items : [];
    const items: DeliveryParcelLineItem[] =
      rawItems.length > 0
        ? rawItems.map((it) => {
            const qty = Math.max(1, Number(it?.quantity) || 1);
            const variantParts = [
              it?.selected_size || it?.size,
              it?.selected_color || it?.color,
            ].filter(Boolean);
            const variantStr = variantParts.length > 0 ? variantParts.join(' · ') : undefined;
            return {
              nameEn: String(it?.product_name_en || it?.nameEn || it?.name || 'Ready-Made Item'),
              nameBn: String(it?.product_name_bn || it?.nameBn || it?.product_name_en || 'রেডিমেড পোশাক'),
              quantity: qty,
              detailEn: variantStr,
              detailBn: variantStr,
            };
          })
        : [
            {
              nameEn: String(order.garment?.nameEn || 'Ready-Made Clothing'),
              nameBn: String(order.garment?.nameBn || order.garment?.nameEn || 'রেডিমেড পোশাক'),
              quantity: Math.max(1, Number(order.totalPieces || order.quantity) || 1),
            },
          ];

    const totalPieces = items.reduce((sum, item) => sum + item.quantity, 0);
    return {
      isReadyMade: true,
      categoryEn: 'Ready-Made Order',
      categoryBn: 'রেডিমেড অর্ডার',
      items,
      totalPieces,
    };
  }

  const qty = Math.max(1, Number(order.quantity || order.garmentQuantity) || 1);
  const nameEn = String(
    order.garment?.nameEn || order.garmentName || order.garmentType || 'Custom Garment'
  );
  const nameBn = String(
    order.garment?.nameBn || order.garment?.nameEn || order.garmentName || 'কাস্টম পোশাক'
  );
  const fabricSource = String(
    order.fabricDetails?.fabricSource || order.fabricSource || ''
  ).toLowerCase();
  const isShopFabric =
    fabricSource === 'shop_fabric' ||
    String(order.orderType || '').toLowerCase() === 'fabric_and_tailoring';
  const fabricNameEn =
    order.selectedFabric?.nameEn ||
    order.fabricDetails?.fabricName ||
    (isShopFabric ? 'Shop Fabric' : fabricSource === 'own_fabric' ? 'Customer Fabric' : undefined);
  const fabricNameBn =
    order.selectedFabric?.nameBn ||
    order.selectedFabric?.nameEn ||
    order.fabricDetails?.fabricName ||
    (isShopFabric ? 'শপের কাপড়' : fabricSource === 'own_fabric' ? 'গ্রাহকের কাপড়' : undefined);

  return {
    isReadyMade: false,
    categoryEn: isShopFabric ? 'Fabric + Tailoring' : 'Bespoke Tailoring',
    categoryBn: isShopFabric ? 'কাপড় + টেইলারিং' : 'কাস্টম টেইলারিং',
    items: [
      {
        nameEn,
        nameBn,
        quantity: qty,
        detailEn: fabricNameEn,
        detailBn: fabricNameBn,
      },
    ],
    totalPieces: qty,
  };
}

