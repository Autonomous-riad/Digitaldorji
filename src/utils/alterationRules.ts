import { normalizeCanonicalStage } from './orderStageMeta';
import { buildWhatsAppOrderUrl } from './orderMessageTemplates';

export const ALTERATION_WINDOW_DAYS = 7;
const ALTERATION_WINDOW_MS = ALTERATION_WINDOW_DAYS * 24 * 60 * 60 * 1000;

export type AlterationStatus =
  | 'requested'
  | 'pickup_scheduled'
  | 'picked_up'
  | 'in_alteration'
  | 'ready'
  | 'out_for_delivery'
  | 'completed'
  | 'closed';

export const ALTERATION_ACTIVE_STATUSES: AlterationStatus[] = [
  'requested',
  'pickup_scheduled',
  'picked_up',
  'in_alteration',
  'ready',
  'out_for_delivery',
];

export const ALTERATION_TERMINAL_STATUSES: AlterationStatus[] = ['completed', 'closed'];

export const ALTERATION_STAGE_META: Array<{
  key: AlterationStatus;
  labelEn: string;
  labelBn: string;
  toneClass: string;
}> = [
  { key: 'requested', labelEn: 'Requested', labelBn: 'আবেদন গৃহীত', toneClass: 'text-amber-800' },
  { key: 'pickup_scheduled', labelEn: 'Pickup Scheduled', labelBn: 'পিকআপ নির্ধারিত', toneClass: 'text-slate-800' },
  { key: 'picked_up', labelEn: 'Picked Up', labelBn: 'পোশাক সংগ্রহ সম্পন্ন', toneClass: 'text-indigo-800' },
  { key: 'in_alteration', labelEn: 'In Alteration', labelBn: 'অলটারেশন চলমান', toneClass: 'text-sky-800' },
  { key: 'ready', labelEn: 'Ready', labelBn: 'ডেলিভারির জন্য প্রস্তুত', toneClass: 'text-emerald-800' },
  { key: 'out_for_delivery', labelEn: 'Out for Delivery', labelBn: 'ডেলিভারির পথে', toneClass: 'text-orange-800' },
  { key: 'completed', labelEn: 'Completed', labelBn: 'সম্পন্ন', toneClass: 'text-emerald-700' },
  { key: 'closed', labelEn: 'Closed', labelBn: 'বন্ধ', toneClass: 'text-slate-500' },
];

export function getAlterationStageMeta(status?: string) {
  return (
    ALTERATION_STAGE_META.find((s) => s.key === status) || {
      key: 'requested' as AlterationStatus,
      labelEn: status || 'Requested',
      labelBn: status || 'আবেদন গৃহীত',
      toneClass: 'text-slate-700',
    }
  );
}

export const ALTERATION_FIT_ISSUES = [
  { key: 'chest_tight', labelEn: 'Chest / Body is tight', labelBn: 'বুক / বডি টাইট' },
  { key: 'chest_loose', labelEn: 'Chest / Body is loose', labelBn: 'বুক / বডি ঢিলা' },
  { key: 'waist_adjust', labelEn: 'Waist fitting adjustment', labelBn: 'কোমরের মাপ সমন্বয়' },
  { key: 'shoulder_adjust', labelEn: 'Shoulder adjustment', labelBn: 'কাঁধের মাপ সমন্বয়' },
  { key: 'hip_adjust', labelEn: 'Hip fitting adjustment', labelBn: 'হিপের মাপ সমন্বয়' },
  { key: 'sleeve_length', labelEn: 'Sleeve length / cuff', labelBn: 'হাতার লম্বা / কাফ' },
  { key: 'garment_length', labelEn: 'Garment length / hem', labelBn: 'পোশাকের লম্বা / হেম' },
  { key: 'collar_neck', labelEn: 'Collar / neck comfort', labelBn: 'কলার / গলার ফিটিং' },
  { key: 'trouser_fit', labelEn: 'Trouser / salwar fit', labelBn: 'প্যান্ট / পায়জামার মাপ' },
  { key: 'stitch_finish', labelEn: 'Stitching, button, or zip finish', labelBn: 'সেলাই, বোতাম বা জিপার ফিনিশিং' },
  { key: 'other', labelEn: 'Other fit adjustment', labelBn: 'অন্যান্য সমন্বয়' },
] as const;

export type AlterationIssueKey = (typeof ALTERATION_FIT_ISSUES)[number]['key'];

export const ALTERATION_TIME_SLOTS = [
  { key: 'morning', labelEn: 'Morning (10 AM – 1 PM)', labelBn: 'সকাল (১০টা – ১টা)' },
  { key: 'afternoon', labelEn: 'Afternoon (2 PM – 5 PM)', labelBn: 'দুপুর (২টা – ৫টা)' },
  { key: 'evening', labelEn: 'Evening (5 PM – 8 PM)', labelBn: 'সন্ধ্যা (৫টা – ৮টা)' },
] as const;

export function getAlterationIssueLabel(key: string, lang: 'en' | 'bn'): string {
  const found = ALTERATION_FIT_ISSUES.find((i) => i.key === key);
  if (!found) return key;
  return lang === 'bn' ? found.labelBn : found.labelEn;
}

export interface AlterationStatusHistoryItem {
  id: string;
  status: AlterationStatus;
  timestamp: string;
  changedBy: string;
  noteEn: string;
  noteBn: string;
}

export interface AlterationRequest {
  id: string;
  ticketNumber: string;
  orderId: string;
  orderNumber: string;
  customerId?: string | null;
  customerName: string;
  customerPhone: string;
  garmentName: string;
  garmentNameBn?: string;
  issues: AlterationIssueKey[];
  note: string;
  photoUrls: string[];
  pickupAddress: string;
  preferredPickupDate?: string;
  preferredTimeSlot?: string;
  status: AlterationStatus;
  assignedRiderId?: string | null;
  assignedRiderName?: string | null;
  scheduledPickupAt?: string | null;
  adminNote?: string;
  isFreeService: true;
  statusHistory: AlterationStatusHistoryItem[];
  createdAt: string;
  updatedAt: string;
  completedAt?: string | null;
}

export interface AlterationEligibility {
  eligible: boolean;
  reasonCode?:
    | 'SERVICE_DISABLED'
    | 'NOT_TAILORING'
    | 'NOT_DELIVERED'
    | 'WINDOW_EXPIRED'
    | 'ACTIVE_REQUEST_EXISTS'
    | 'NO_DELIVERY_DATE';
  daysRemaining: number;
  windowDays?: number;
  deliveredAt: string | null;
  expiresAt: string | null;
  activeRequest: AlterationRequest | null;
  messageEn: string;
  messageBn: string;
}

export function isCustomTailoringOrder(order: any): boolean {
  if (!order) return false;
  if (order.isReadyMade) return false;
  const orderType = String(order.orderType || '').toLowerCase();
  if (orderType === 'ready_made' || orderType === 'combined_order' || orderType === 'fabric_only') {
    return false;
  }
  const hasReadyMadePrefix =
    typeof order.orderNumber === 'string' &&
    /^rm-/i.test(order.orderNumber.trim()) &&
    !order.parentCartOrderNumber;
  if (hasReadyMadePrefix) return false;
  if (order.order_number && !order.garment && !order.garmentId && !order.orderType) {
    return false;
  }
  return true;
}

export function resolveDeliveredTimestamp(order: any): string | null {
  if (!order) return null;
  if (order.deliveredAt && !Number.isNaN(Date.parse(order.deliveredAt))) {
    return new Date(order.deliveredAt).toISOString();
  }
  if (order.delivery?.completed_at && !Number.isNaN(Date.parse(order.delivery.completed_at))) {
    return new Date(order.delivery.completed_at).toISOString();
  }
  const history = Array.isArray(order.statusHistory) ? order.statusHistory : [];
  for (let i = history.length - 1; i >= 0; i--) {
    const item = history[i];
    const st = String(item?.stage || item?.status || '').toLowerCase();
    if (st === 'delivered' && item?.timestamp && !Number.isNaN(Date.parse(item.timestamp))) {
      return new Date(item.timestamp).toISOString();
    }
  }
  if (order.updatedAt && !Number.isNaN(Date.parse(order.updatedAt))) {
    return new Date(order.updatedAt).toISOString();
  }
  return null;
}

export function isAlterationActive(status?: string): boolean {
  return ALTERATION_ACTIVE_STATUSES.includes(status as AlterationStatus);
}

/**
 * Shared frontend + backend eligibility engine for free alteration requests.
 * Strictly custom tailoring orders only, delivered, within configured days (default 7), no open duplicate ticket.
 */
export function evaluateAlterationEligibility(
  order: any,
  existingRequests: AlterationRequest[] = [],
  nowMs: number = Date.now(),
  options?: { windowDays?: number; enabled?: boolean }
): AlterationEligibility {
  const windowDays =
    typeof options?.windowDays === 'number' && Number.isFinite(options.windowDays)
      ? Math.max(0, Math.min(30, Math.round(options.windowDays)))
      : ALTERATION_WINDOW_DAYS;
  const serviceEnabled = options?.enabled !== false && windowDays > 0;

  if (!serviceEnabled) {
    return {
      eligible: false,
      reasonCode: 'SERVICE_DISABLED',
      daysRemaining: 0,
      windowDays,
      deliveredAt: null,
      expiresAt: null,
      activeRequest: null,
      messageEn: 'Online free alteration requests are currently paused. Please contact our shop hotline.',
      messageBn: 'অনলাইন ফ্রি অলটারেশন আবেদন সাময়িকভাবে বন্ধ রয়েছে। অনুগ্রহ করে দোকানের হটলাইনে যোগাযোগ করুন।',
    };
  }

  if (!isCustomTailoringOrder(order)) {
    return {
      eligible: false,
      reasonCode: 'NOT_TAILORING',
      daysRemaining: 0,
      windowDays,
      deliveredAt: null,
      expiresAt: null,
      activeRequest: null,
      messageEn: `${windowDays}-day free alteration applies to custom tailoring orders only.`,
      messageBn: `${windowDays} দিনের ফ্রি অলটারেশন শুধুমাত্র কাস্টম সেলাই অর্ডারের জন্য প্রযোজ্য।`,
    };
  }

  const rawStage = String(order.rawOrderStatus || order.currentStage || order.status || '').toLowerCase();
  const canonical = normalizeCanonicalStage(order.currentStage || order.status || rawStage);
  if (canonical !== 'delivered' && rawStage !== 'delivered') {
    return {
      eligible: false,
      reasonCode: 'NOT_DELIVERED',
      daysRemaining: 0,
      windowDays,
      deliveredAt: null,
      expiresAt: null,
      activeRequest: null,
      messageEn: 'Free alteration becomes available after your garment is delivered.',
      messageBn: 'পোশাক ডেলিভারি হওয়ার পর ফ্রি অলটারেশনের আবেদন করা যাবে।',
    };
  }

  const activeRequest =
    existingRequests.find(
      (r) =>
        (r.orderId === order.id || r.orderNumber === order.orderNumber) &&
        isAlterationActive(r.status)
    ) || null;

  const deliveredAt = resolveDeliveredTimestamp(order);
  const deliveredMs = deliveredAt ? Date.parse(deliveredAt) : NaN;
  if (!deliveredAt || Number.isNaN(deliveredMs)) {
    return {
      eligible: false,
      reasonCode: 'NO_DELIVERY_DATE',
      daysRemaining: 0,
      windowDays,
      deliveredAt: null,
      expiresAt: null,
      activeRequest,
      messageEn: 'Please message us on WhatsApp to request an alteration for this order.',
      messageBn: 'এই অর্ডারের অলটারেশনের জন্য অনুগ্রহ করে হোয়াটসঅ্যাপে যোগাযোগ করুন।',
    };
  }

  const effectiveWindowMs = windowDays * 24 * 60 * 60 * 1000;
  const expiresMs = deliveredMs + effectiveWindowMs;
  const expiresAt = new Date(expiresMs).toISOString();
  const remainingMs = expiresMs - nowMs;

  if (activeRequest) {
    return {
      eligible: false,
      reasonCode: 'ACTIVE_REQUEST_EXISTS',
      daysRemaining: Math.max(0, Math.ceil(remainingMs / (24 * 60 * 60 * 1000))),
      windowDays,
      deliveredAt,
      expiresAt,
      activeRequest,
      messageEn: `An alteration request (${activeRequest.ticketNumber}) is already in progress for this order.`,
      messageBn: `এই অর্ডারের জন্য একটি অলটারেশন আবেদন (${activeRequest.ticketNumber}) ইতিমধ্যেই চলমান রয়েছে।`,
    };
  }

  if (remainingMs <= 0) {
    return {
      eligible: false,
      reasonCode: 'WINDOW_EXPIRED',
      daysRemaining: 0,
      windowDays,
      deliveredAt,
      expiresAt,
      activeRequest: null,
      messageEn: `The ${windowDays}-day free alteration window for this order has ended. You can still message us on WhatsApp for paid fitting support.`,
      messageBn: `এই অর্ডারের ${windowDays} দিনের ফ্রি অলটারেশনের সময়সীমা শেষ হয়ে গেছে। ফিটিং সহায়তার জন্য হোয়াটসঅ্যাপে যোগাযোগ করতে পারেন।`,
    };
  }

  const daysRemaining = Math.max(1, Math.ceil(remainingMs / (24 * 60 * 60 * 1000)));
  return {
    eligible: true,
    daysRemaining,
    windowDays,
    deliveredAt,
    expiresAt,
    activeRequest: null,
    messageEn: `Free alteration available · ${daysRemaining} ${daysRemaining === 1 ? 'day' : 'days'} left`,
    messageBn: `ফ্রি অলটারেশন চালু · ${daysRemaining} দিন বাকি`,
  };
}

export function buildAlterationWhatsAppUrl(
  shopWhatsappPhone: string | null | undefined,
  params: {
    orderNumber: string;
    garmentName?: string;
    issues?: string[];
    note?: string;
    lang?: 'en' | 'bn';
    isExpired?: boolean;
  }
): string | null {
  const isBn = params.lang === 'bn';
  const issueLabels = (params.issues || []).map((k) => getAlterationIssueLabel(k, isBn ? 'bn' : 'en'));
  const lines = isBn
    ? [
        params.isExpired
          ? `আসসালামু আলাইকুম, আমার ডেলিভারিকৃত অর্ডার #${params.orderNumber}-এর অলটারেশন সম্পর্কে জানতে চাই।`
          : `আসসালামু আলাইকুম, আমার অর্ডার #${params.orderNumber}-এর জন্য ৭ দিনের ফ্রি অলটারেশন অনুরোধ করছি।`,
        params.garmentName ? `পোশাক: ${params.garmentName}` : '',
        issueLabels.length > 0 ? `সমস্যা: ${issueLabels.join(', ')}` : '',
        params.note?.trim() ? `নোট: ${params.note.trim()}` : '',
      ]
    : [
        params.isExpired
          ? `Hello Digital Dorji, I would like to ask about an alteration for delivered order #${params.orderNumber}.`
          : `Hello Digital Dorji, I would like to request a 7-day free alteration for order #${params.orderNumber}.`,
        params.garmentName ? `Garment: ${params.garmentName}` : '',
        issueLabels.length > 0 ? `Fit Issues: ${issueLabels.join(', ')}` : '',
        params.note?.trim() ? `Note: ${params.note.trim()}` : '',
      ];
  return buildWhatsAppOrderUrl(shopWhatsappPhone, lines.filter(Boolean).join('\n'));
}
