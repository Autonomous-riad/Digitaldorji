/**
 * SINGLE SOURCE OF TRUTH — Delivery & Tailoring Pickup Fees
 *
 * Edit the 5 numbers in `DELIVERY_FEE_CONFIG` below to update delivery charges
 * across the ENTIRE application (Cart Drawer, Ready-Made Checkout, Tailoring
 * Pickup & Review, Product Pages, Shipping Policy, FAQ, Admin defaults, and
 * Server-side order totals) in both English and Bengali automatically.
 */

import { formatBDT } from '../utils/currency';

export type DeliveryLang = 'en' | 'bn';

export type DeliveryZoneTier =
  | 'chattogram_local'
  | 'dhaka'
  | 'outside_dhaka_chattogram';

export type DeliveryOrderType =
  | 'ready_made'
  | 'tailoring_shop_fabric'
  | 'tailoring_own_fabric'
  | 'tailoring_sample_pickup'
  | 'mixed';

export interface DeliveryFeeConfig {
  /** Chattogram District delivery charge in BDT */
  chattogramLocalFee: number;
  /** Dhaka district delivery charge in BDT */
  dhakaFee: number;
  /** Outside Dhaka & Chattogram (nationwide courier) delivery charge in BDT */
  outsideDhakaChattogramFee: number;
  /**
   * Order subtotal threshold (BDT) at or above which delivery is FREE nationwide.
   * Set to `null` to disable free delivery ("never").
   */
  freeDeliveryAbove: number | null;
  /**
   * Tailoring doorstep fabric / sample pickup fee in BDT.
   * Set to `0` for free doorstep fabric pickup.
   */
  tailoringPickupFee: number;
}

/**
 * THE ONE AUTHORITATIVE DELIVERY FEE RULE
 * Change any number here and every page, policy, FAQ, cart, and checkout updates together.
 */
export const DELIVERY_FEE_CONFIG: DeliveryFeeConfig = {
  chattogramLocalFee: 60,
  dhakaFee: 80,
  outsideDhakaChattogramFee: 130,
  freeDeliveryAbove: 3000,
  tailoringPickupFee: 0,
};

/**
 * THE ONE AUTHORITATIVE DELIVERY TIME ESTIMATES
 * Checkout, Shipping Policy, FAQ, Product Pages, Order Confirmation, and Tracking
 * all read from these constants so estimates can never drift apart.
 */
export const DHAKA_ESTIMATE = '2–3 business days';
export const DHAKA_ESTIMATE_BN = '২–৩ কর্মদিবস';

export const DELIVERY_ESTIMATES = {
  chattogramDistrict: {
    minDays: 1,
    maxDays: 2,
    labelEn: '1–2 business days',
    labelBn: '১–২ কর্মদিবস',
    compactEn: '1–2d',
    compactBn: '১–২ দিন',
    readyMade: {
      minDays: 1,
      maxDays: 2,
      labelEn: '1–2 business days',
      labelBn: '১–২ কর্মদিবস',
    },
    tailoring: {
      minDays: 4,
      maxDays: 6,
      labelEn: '4–6 business days',
      labelBn: '৪–৬ কর্মদিবস',
    },
  },
  dhaka: {
    minDays: 2,
    maxDays: 3,
    labelEn: DHAKA_ESTIMATE,
    labelBn: DHAKA_ESTIMATE_BN,
    compactEn: '2–3d',
    compactBn: '২–৩ দিন',
    readyMade: {
      minDays: 2,
      maxDays: 3,
      labelEn: DHAKA_ESTIMATE,
      labelBn: DHAKA_ESTIMATE_BN,
    },
    tailoring: {
      minDays: 5,
      maxDays: 7,
      labelEn: '5–7 business days',
      labelBn: '৫–৭ কর্মদিবস',
    },
  },
  outsideDhakaChattogram: {
    minDays: 3,
    maxDays: 5,
    labelEn: '3–5 business days',
    labelBn: '৩–৫ কর্মদিবস',
    compactEn: '3–5d',
    compactBn: '৩–৫ দিন',
    readyMade: {
      minDays: 3,
      maxDays: 5,
      labelEn: '3–5 business days',
      labelBn: '৩–৫ কর্মদিবস',
    },
    tailoring: {
      minDays: 6,
      maxDays: 8,
      labelEn: '6–8 business days',
      labelBn: '৬–৮ কর্মদিবস',
    },
  },
} as const;

export function getZoneDeliveryEstimate(
  tier: DeliveryZoneTier,
  kind: 'readyMade' | 'tailoring' = 'readyMade'
) {
  if (tier === 'dhaka') return DELIVERY_ESTIMATES.dhaka[kind];
  if (tier === 'outside_dhaka_chattogram') {
    return DELIVERY_ESTIMATES.outsideDhakaChattogram[kind];
  }
  return DELIVERY_ESTIMATES.chattogramDistrict[kind];
}

export function formatDeliveryTimelineLine(lang: DeliveryLang): string {
  if (lang === 'bn') {
    return `চট্টগ্রাম জেলা: ${DELIVERY_ESTIMATES.chattogramDistrict.readyMade.labelBn} | ঢাকা: ${DELIVERY_ESTIMATES.dhaka.readyMade.labelBn} | ঢাকা ও চট্টগ্রামের বাইরে: ${DELIVERY_ESTIMATES.outsideDhakaChattogram.readyMade.labelBn}`;
  }
  return `Chattogram District: ${DELIVERY_ESTIMATES.chattogramDistrict.readyMade.labelEn} | Dhaka: ${DELIVERY_ESTIMATES.dhaka.readyMade.labelEn} | Outside Dhaka & Chattogram: ${DELIVERY_ESTIMATES.outsideDhakaChattogram.readyMade.labelEn}`;
}

export function formatTailoringTimelineLine(lang: DeliveryLang): string {
  if (lang === 'bn') {
    return `চট্টগ্রাম জেলা: ${DELIVERY_ESTIMATES.chattogramDistrict.tailoring.labelBn} | ঢাকা: ${DELIVERY_ESTIMATES.dhaka.tailoring.labelBn} | ঢাকা ও চট্টগ্রামের বাইরে: ${DELIVERY_ESTIMATES.outsideDhakaChattogram.tailoring.labelBn}`;
  }
  return `Chattogram District: ${DELIVERY_ESTIMATES.chattogramDistrict.tailoring.labelEn} | Dhaka: ${DELIVERY_ESTIMATES.dhaka.tailoring.labelEn} | Outside Dhaka & Chattogram: ${DELIVERY_ESTIMATES.outsideDhakaChattogram.tailoring.labelEn}`;
}

export function formatProductCardEstimate(lang: DeliveryLang, compact = false): string {
  if (compact) {
    return lang === 'bn'
      ? DELIVERY_ESTIMATES.chattogramDistrict.compactBn
      : DELIVERY_ESTIMATES.chattogramDistrict.compactEn;
  }
  return lang === 'bn'
    ? DELIVERY_ESTIMATES.chattogramDistrict.readyMade.labelBn
    : DELIVERY_ESTIMATES.chattogramDistrict.readyMade.labelEn;
}

export function formatSplitReadyMadeEstimate(lang: DeliveryLang): string {
  return lang === 'bn'
    ? DELIVERY_ESTIMATES.chattogramDistrict.readyMade.labelBn
    : DELIVERY_ESTIMATES.chattogramDistrict.readyMade.labelEn;
}

export function formatProductSeedDeliveryLine(): string {
  return formatDeliveryTimelineLine('en');
}

export interface DeliveryFeeSettingsOverrides {
  chattogramCityDeliveryFee?: number | null;
  dhakaDeliveryFee?: number | null;
  nationwideCourierFee?: number | null;
  freeDeliveryAbove?: number | null;
  tailoringPickupFee?: number | null;
  localPickupFee?: number | null;
}

function isValidNonNegativeFee(val: unknown): val is number {
  return typeof val === 'number' && Number.isFinite(val) && val >= 0;
}

/**
 * Resolves the active delivery fee config, starting from `DELIVERY_FEE_CONFIG`
 * and honoring live admin settings overrides when explicitly configured.
 */
export function resolveEffectiveDeliveryConfig(
  settings?: DeliveryFeeSettingsOverrides | null
): DeliveryFeeConfig {
  const chattogramLocalFee = isValidNonNegativeFee(settings?.chattogramCityDeliveryFee)
    ? settings.chattogramCityDeliveryFee
    : DELIVERY_FEE_CONFIG.chattogramLocalFee;

  const dhakaFee = isValidNonNegativeFee(settings?.dhakaDeliveryFee)
    ? settings.dhakaDeliveryFee
    : DELIVERY_FEE_CONFIG.dhakaFee;

  const outsideDhakaChattogramFee = isValidNonNegativeFee(settings?.nationwideCourierFee)
    ? settings.nationwideCourierFee
    : DELIVERY_FEE_CONFIG.outsideDhakaChattogramFee;

  let freeDeliveryAbove: number | null = DELIVERY_FEE_CONFIG.freeDeliveryAbove;
  if (settings && Object.prototype.hasOwnProperty.call(settings, 'freeDeliveryAbove')) {
    if (settings.freeDeliveryAbove === null) {
      freeDeliveryAbove = null;
    } else if (
      typeof settings.freeDeliveryAbove === 'number' &&
      Number.isFinite(settings.freeDeliveryAbove) &&
      settings.freeDeliveryAbove > 0
    ) {
      freeDeliveryAbove = settings.freeDeliveryAbove;
    }
  }

  const tailoringPickupFee = isValidNonNegativeFee(settings?.tailoringPickupFee)
    ? settings.tailoringPickupFee
    : isValidNonNegativeFee(settings?.localPickupFee)
    ? settings.localPickupFee
    : DELIVERY_FEE_CONFIG.tailoringPickupFee;

  return {
    chattogramLocalFee,
    dhakaFee,
    outsideDhakaChattogramFee,
    freeDeliveryAbove,
    tailoringPickupFee,
  };
}

export function isChattogramDistrict(district?: string | null): boolean {
  const norm = (district || '').toLowerCase().trim();
  if (!norm) return false;
  return (
    norm === 'chattogram' ||
    norm === 'chittagong' ||
    norm === 'চট্টগ্রাম' ||
    norm === 'chattogram district' ||
    norm === 'chittagong district'
  );
}

export function isDhakaDistrict(district?: string | null): boolean {
  const norm = (district || '').toLowerCase().trim();
  if (!norm) return false;
  return (
    norm === 'dhaka' ||
    norm === 'ঢাকা' ||
    norm === 'dhaka district' ||
    norm === 'dhaka metro' ||
    norm === 'dhaka city'
  );
}

export function classifyDeliveryDistrict(district?: string | null): DeliveryZoneTier {
  if (isChattogramDistrict(district)) return 'chattogram_local';
  if (isDhakaDistrict(district)) return 'dhaka';
  return 'outside_dhaka_chattogram';
}

export function orderRequiresTailoringPickup(
  orderType?: DeliveryOrderType,
  needsTailoringPickup?: boolean
): boolean {
  if (needsTailoringPickup === true) return true;
  return orderType === 'tailoring_own_fabric' || orderType === 'tailoring_sample_pickup';
}

export interface DeliveryChargeInput {
  district?: string | null;
  subtotal: number;
  orderType?: DeliveryOrderType;
  needsTailoringPickup?: boolean;
  /** True when the address is inside the workshop's configured 3km local service zone */
  isInsideLocalZone?: boolean;
  settings?: DeliveryFeeSettingsOverrides | null;
}

export interface DeliveryChargeResult {
  tier: DeliveryZoneTier;
  isChattogramLocal: boolean;
  isDhaka: boolean;
  isOutsideDhakaChattogram: boolean;
  /** Base tier delivery fee before free-delivery threshold */
  baseDeliveryFee: number;
  /** Delivery charge after free-delivery threshold / local own-fabric waiver */
  deliveryFee: number;
  /** Tailoring doorstep pickup fee (0 unless order requires doorstep fabric/sample pickup) */
  pickupFee: number;
  /** Total shipping + pickup fee charged to the customer */
  totalFee: number;
  /** True when deliveryFee === 0 */
  isFreeDelivery: boolean;
  /** True when freeDeliveryAbove waived a non-zero baseDeliveryFee */
  waivedByFreeThreshold: boolean;
  /** True when own-fabric tailoring inside the 3km local zone waived both pickup & delivery */
  waivedByLocalOwnFabric: boolean;
  /** Active free-delivery threshold, or null if disabled ("never") */
  freeDeliveryAbove: number | null;
  /** Remaining BDT required to unlock free delivery, or null if threshold is disabled */
  remainingForFreeDelivery: number | null;
  /** Effective config used */
  config: DeliveryFeeConfig;
}

/**
 * Shared authoritative delivery charge calculator.
 * Computes delivery & tailoring pickup charges strictly from district + subtotal + orderType + local zone.
 * Policy rule: Own-fabric tailoring inside the 3km local zone gets FREE pickup AND FREE delivery (৳0).
 */
export function calculateDeliveryCharge(input: DeliveryChargeInput): DeliveryChargeResult {
  const config = resolveEffectiveDeliveryConfig(input.settings);
  const safeSubtotal = Math.max(0, Number(input.subtotal) || 0);
  const tier = classifyDeliveryDistrict(input.district);

  const baseDeliveryFee =
    tier === 'chattogram_local'
      ? config.chattogramLocalFee
      : tier === 'dhaka'
      ? config.dhakaFee
      : config.outsideDhakaChattogramFee;

  const isLocalOwnFabricFree =
    input.orderType === 'tailoring_own_fabric' &&
    input.isInsideLocalZone !== false &&
    (Boolean(input.isInsideLocalZone) || !input.district || isChattogramDistrict(input.district));

  const qualifiesForFreeDelivery =
    config.freeDeliveryAbove !== null && safeSubtotal >= config.freeDeliveryAbove;

  const deliveryFee = isLocalOwnFabricFree || qualifiesForFreeDelivery ? 0 : baseDeliveryFee;
  const pickupFee = isLocalOwnFabricFree
    ? 0
    : orderRequiresTailoringPickup(input.orderType, input.needsTailoringPickup)
    ? config.tailoringPickupFee
    : 0;
  const totalFee = deliveryFee + pickupFee;

  const remainingForFreeDelivery =
    config.freeDeliveryAbove === null
      ? null
      : Math.max(0, config.freeDeliveryAbove - safeSubtotal);

  return {
    tier,
    isChattogramLocal: tier === 'chattogram_local',
    isDhaka: tier === 'dhaka',
    isOutsideDhakaChattogram: tier === 'outside_dhaka_chattogram',
    baseDeliveryFee,
    deliveryFee,
    pickupFee,
    totalFee,
    isFreeDelivery: deliveryFee === 0,
    waivedByFreeThreshold: !isLocalOwnFabricFree && baseDeliveryFee > 0 && deliveryFee === 0,
    waivedByLocalOwnFabric: isLocalOwnFabricFree,
    freeDeliveryAbove: config.freeDeliveryAbove,
    remainingForFreeDelivery,
    config,
  };
}

/**
 * Formats a Taka fee in English or Bengali (e.g. "৳60" / "৳৬০", or "Free (৳0)" / "ফ্রি (৳০)").
 */
export function formatDeliveryMoney(amount: number, lang: DeliveryLang): string {
  return formatBDT(amount, { useBanglaNumerals: lang === 'bn' });
}

export function formatFeeWithFreeLabel(amount: number, lang: DeliveryLang): string {
  if (amount <= 0) {
    return lang === 'bn' ? 'ফ্রি (৳০)' : 'Free (৳0)';
  }
  return formatDeliveryMoney(amount, lang);
}

export function formatFeeCompact(amount: number, lang: DeliveryLang): string {
  if (amount <= 0) {
    return lang === 'bn' ? 'ফ্রি' : 'Free';
  }
  return formatDeliveryMoney(amount, lang);
}

export function getDeliveryTierLabel(tier: DeliveryZoneTier, lang: DeliveryLang): string {
  if (tier === 'chattogram_local') {
    return lang === 'bn' ? 'চট্টগ্রাম জেলা' : 'Chattogram District';
  }
  if (tier === 'dhaka') {
    return lang === 'bn' ? 'ঢাকা' : 'Dhaka';
  }
  return lang === 'bn' ? 'ঢাকা ও চট্টগ্রামের বাইরে' : 'Outside Dhaka & Chattogram';
}

export const PREFERRED_DELIVERY_DISTRICT_KEY = 'digital_dorji_preferred_delivery_district';
export const SHARED_CHECKOUT_LOCATION_KEY = 'digital_dorji_shared_checkout_location_v1';

export interface SharedCheckoutLocation {
  district?: string;
  thana?: string;
  area?: string;
  streetAddress?: string;
  oxygenZoneId?: string;
  customerLat?: number | null;
  customerLng?: number | null;
  locationSource?: 'none' | 'saved_address' | 'manual_district' | 'map_pin' | 'local_zone' | 'wizard';
  updatedAt?: number;
}

export function getStoredCheckoutLocation(): SharedCheckoutLocation | null {
  try {
    if (typeof window === 'undefined') return null;
    const raw = window.localStorage.getItem(SHARED_CHECKOUT_LOCATION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed as SharedCheckoutLocation;
  } catch {
    return null;
  }
}

export function setStoredCheckoutLocation(patch: Partial<SharedCheckoutLocation>): void {
  try {
    if (typeof window === 'undefined') return;
    const prev = getStoredCheckoutLocation() || {};
    const next: SharedCheckoutLocation = {
      ...prev,
      ...patch,
      updatedAt: Date.now(),
    };
    window.localStorage.setItem(SHARED_CHECKOUT_LOCATION_KEY, JSON.stringify(next));
    if (typeof patch.district === 'string') {
      const trimmed = patch.district.trim();
      if (trimmed) {
        window.localStorage.setItem(PREFERRED_DELIVERY_DISTRICT_KEY, trimmed);
      } else {
        window.localStorage.removeItem(PREFERRED_DELIVERY_DISTRICT_KEY);
      }
    }
  } catch {
    // ignore storage errors
  }
}

export function getStoredDeliveryDistrict(): string {
  try {
    if (typeof window === 'undefined') return '';
    const direct = (window.localStorage.getItem(PREFERRED_DELIVERY_DISTRICT_KEY) || '').trim();
    if (direct) return direct;
    const shared = getStoredCheckoutLocation();
    return (shared?.district || '').trim();
  } catch {
    return '';
  }
}

export function setStoredDeliveryDistrict(district: string): void {
  try {
    if (typeof window === 'undefined') return;
    const trimmed = district.trim();
    const prev = getStoredCheckoutLocation() || {};
    const districtChanged =
      trimmed &&
      prev.district &&
      prev.district.trim().toLowerCase() !== trimmed.toLowerCase();

    if (trimmed) {
      window.localStorage.setItem(PREFERRED_DELIVERY_DISTRICT_KEY, trimmed);
      const next: SharedCheckoutLocation = {
        ...prev,
        district: trimmed,
        ...(districtChanged
          ? {
              thana: '',
              area: '',
              oxygenZoneId: isChattogramDistrict(trimmed) ? prev.oxygenZoneId || '' : '',
              customerLat: null,
              customerLng: null,
            }
          : {}),
        locationSource: 'manual_district',
        updatedAt: Date.now(),
      };
      window.localStorage.setItem(SHARED_CHECKOUT_LOCATION_KEY, JSON.stringify(next));
    } else {
      window.localStorage.removeItem(PREFERRED_DELIVERY_DISTRICT_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

/**
 * Generates a compact one-line fee summary for product cards/pages directly from config.
 */
export function formatDeliveryFeeCompactLine(
  lang: DeliveryLang,
  config: DeliveryFeeConfig
): string {
  const ctg = formatFeeCompact(config.chattogramLocalFee, lang);
  const dhaka = formatFeeCompact(config.dhakaFee, lang);
  const outside = formatFeeCompact(config.outsideDhakaChattogramFee, lang);

  if (lang === 'bn') {
    const base = `চট্টগ্রাম ${ctg} · ঢাকা ${dhaka} · বাইরে ${outside}`;
    return config.freeDeliveryAbove !== null
      ? `${base} · ${formatDeliveryMoney(config.freeDeliveryAbove, 'bn')}+ অর্ডারে ফ্রি`
      : base;
  }

  const base = `Chattogram ${ctg} · Dhaka ${dhaka} · Outside ${outside}`;
  return config.freeDeliveryAbove !== null
    ? `${base} · Free above ${formatDeliveryMoney(config.freeDeliveryAbove, 'en')}`
    : base;
}

/**
 * Generates a district-range delivery preview string directly from config for when
 * the customer has not yet chosen a delivery district in the Cart Drawer.
 */
export function formatDeliveryFeeRangePreview(
  lang: DeliveryLang,
  config: DeliveryFeeConfig
): string {
  const fees = [config.chattogramLocalFee, config.dhakaFee, config.outsideDhakaChattogramFee];
  const minFee = Math.min(...fees);
  const maxFee = Math.max(...fees);
  const rangeStr =
    minFee === maxFee
      ? formatFeeCompact(minFee, lang)
      : `${formatDeliveryMoney(minFee, lang)}–${formatDeliveryMoney(maxFee, lang)}`;

  if (lang === 'bn') {
    const base = `জেলা অনুযায়ী ডেলিভারি ${rangeStr}`;
    return config.freeDeliveryAbove !== null
      ? `${base} · ${formatDeliveryMoney(config.freeDeliveryAbove, 'bn')}+ অর্ডারে ফ্রি`
      : base;
  }

  const base = `Delivery ${rangeStr} by district`;
  return config.freeDeliveryAbove !== null
    ? `${base} · Free on ${formatDeliveryMoney(config.freeDeliveryAbove, 'en')}+`
    : base;
}

export interface DeliveryPolicyTextBundle {
  chattogramTitle: string;
  chattogramDesc: string;
  dhakaTitle: string;
  dhakaDesc: string;
  outsideTitle: string;
  outsideDesc: string;
  readyMadeTimelineSentence: string;
  tailoringTimelineSentence: string;
  freeDeliveryLabel: string;
  freeDeliveryDesc: string;
  tailoringPickupLabel: string;
  tailoringPickupDesc: string;
  compactSummary: string;
  faqAnswer: string;
}

/**
 * Generates bilingual policy, product-tab, and FAQ copy directly from the active config
 * so displayed words can never disagree with what checkout actually charges.
 */
export function buildDeliveryPolicyText(
  lang: DeliveryLang,
  config: DeliveryFeeConfig,
  options?: { radiusKm?: number; zoneListEn?: string; zoneListBn?: string }
): DeliveryPolicyTextBundle {
  const radiusKm = options?.radiusKm ?? 3;
  const ctgFeeStr = formatFeeWithFreeLabel(config.chattogramLocalFee, lang);
  const dhakaFeeStr = formatFeeWithFreeLabel(config.dhakaFee, lang);
  const outsideFeeStr = formatFeeWithFreeLabel(config.outsideDhakaChattogramFee, lang);
  const freeThresholdStr =
    config.freeDeliveryAbove !== null
      ? formatDeliveryMoney(config.freeDeliveryAbove, lang)
      : null;

  if (lang === 'bn') {
    const radiusBn = formatBDT(radiusKm, { useBanglaNumerals: true, showSymbol: false });
    const freeDeliveryLabel = freeThresholdStr
      ? `${freeThresholdStr} বা তার বেশি অর্ডারে ফ্রি ডেলিভারি`
      : 'সব অর্ডারে নির্ধারিত ডেলিভারি চার্জ প্রযোজ্য';
    const freeDeliveryDesc = freeThresholdStr
      ? `সারাদেশে যেকোনো জেলায় ${freeThresholdStr} বা তার বেশি অর্ডারে কম্বাইন্ড ও স্প্লিট উভয় ডেলিভারি চার্জই সম্পূর্ণ ফ্রি (৳০)।`
      : 'সকল অর্ডারে এলাকা অনুযায়ী নির্ধারিত ডেলিভারি চার্জ প্রযোজ্য।';
    const tailoringPickupLabel = `নিজস্ব কাপড়ে লোকাল ${radiusBn} কি.মি. জোন · ফ্রি (৳০)`;
    const tailoringPickupDesc = `আমাদের লোকাল ${radiusBn} কি.মি. এলাকায় নিজস্ব কাপড়ে কাস্টম সেলাই অর্ডারে কাপড় পিকআপ ও তৈরি পোশাক ডেলিভারি—উভয়ই সম্পূর্ণ ফ্রি (৳০)।`;

    const faqAnswer = freeThresholdStr
      ? `ডেলিভারি চার্জ: চট্টগ্রাম জেলা ${ctgFeeStr}, ঢাকা ${dhakaFeeStr}, এবং ঢাকা ও চট্টগ্রামের বাইরে ${outsideFeeStr}। ${freeThresholdStr} বা তার বেশি অর্ডারে সারাদেশে কম্বাইন্ড ও স্প্লিট উভয় ডেলিভারিই ফ্রি (৳০)। লোকাল ${radiusBn} কি.মি. এলাকায় নিজস্ব কাপড়ে টেইলারিং পার্সেল সবসময় ফ্রি (৳০)।`
      : `ডেলিভারি চার্জ: চট্টগ্রাম জেলা ${ctgFeeStr}, ঢাকা ${dhakaFeeStr}, এবং ঢাকা ও চট্টগ্রামের বাইরে ${outsideFeeStr}। লোকাল ${radiusBn} কি.মি. এলাকায় নিজস্ব কাপড়ে টেইলারিং অর্ডারে পিকআপ ও ডেলিভারি উভয়ই ফ্রি (৳০)।`;

    return {
      chattogramTitle: `চট্টগ্রাম জেলা · ${ctgFeeStr}`,
      chattogramDesc: `চট্টগ্রাম জেলা জুড়ে দ্রুত হোম ডেলিভারি (রেডিমেড: ${DELIVERY_ESTIMATES.chattogramDistrict.readyMade.labelBn} · টেইলারিং: ${DELIVERY_ESTIMATES.chattogramDistrict.tailoring.labelBn})।`,
      dhakaTitle: `ঢাকা · ${dhakaFeeStr}`,
      dhakaDesc: `ঢাকা জেলা ও মহানগর জুড়ে নির্ভরযোগ্য হোম ডেলিভারি (রেডিমেড: ${DELIVERY_ESTIMATES.dhaka.readyMade.labelBn} · টেইলারিং: ${DELIVERY_ESTIMATES.dhaka.tailoring.labelBn})।`,
      outsideTitle: `ঢাকা ও চট্টগ্রামের বাইরে · ${outsideFeeStr}`,
      outsideDesc: `বাংলাদেশের বাকি সব জেলায় কুরিয়ারের মাধ্যমে নিরাপদ হোম ডেলিভারি (রেডিমেড: ${DELIVERY_ESTIMATES.outsideDhakaChattogram.readyMade.labelBn} · টেইলারিং: ${DELIVERY_ESTIMATES.outsideDhakaChattogram.tailoring.labelBn})।`,
      readyMadeTimelineSentence: `চট্টগ্রাম জেলায় ${DELIVERY_ESTIMATES.chattogramDistrict.readyMade.labelBn}, ঢাকায় ${DELIVERY_ESTIMATES.dhaka.readyMade.labelBn} এবং ঢাকা ও চট্টগ্রামের বাইরে ${DELIVERY_ESTIMATES.outsideDhakaChattogram.readyMade.labelBn} সময়ের মধ্যে ডেলিভারি করা হয়।`,
      tailoringTimelineSentence: `কাস্টম টেইলারিং (সেলাই ও ডেলিভারি): চট্টগ্রাম জেলায় ${DELIVERY_ESTIMATES.chattogramDistrict.tailoring.labelBn}, ঢাকায় ${DELIVERY_ESTIMATES.dhaka.tailoring.labelBn} এবং ঢাকা ও চট্টগ্রামের বাইরে ${DELIVERY_ESTIMATES.outsideDhakaChattogram.tailoring.labelBn}।`,
      freeDeliveryLabel,
      freeDeliveryDesc,
      tailoringPickupLabel,
      tailoringPickupDesc,
      compactSummary: formatDeliveryFeeCompactLine('bn', config),
      faqAnswer,
    };
  }

  const freeDeliveryLabel = freeThresholdStr
    ? `Free Delivery on Orders ${freeThresholdStr}+`
    : 'Standard Delivery Charges Apply';
  const freeDeliveryDesc = freeThresholdStr
    ? `Orders of ${freeThresholdStr} or more automatically qualify for FREE (৳0) delivery nationwide — for both combined and split delivery.`
    : 'Standard district-based delivery rates apply to all orders.';
  const tailoringPickupLabel = `Own-Fabric ${radiusKm}km Local Zone · FREE (৳0)`;
  const tailoringPickupDesc = `For own-fabric custom tailoring orders inside our ${radiusKm}km local service zone, both doorstep fabric pickup and finished garment delivery are FREE (৳0).`;

  const faqAnswer = freeThresholdStr
    ? `Delivery charges are ${ctgFeeStr} in Chattogram District, ${dhakaFeeStr} in Dhaka, and ${outsideFeeStr} outside Dhaka & Chattogram. Orders of ${freeThresholdStr} or more get FREE (৳0) delivery nationwide for both combined and split delivery. For own-fabric tailoring inside our ${radiusKm}km local zone, both pickup and delivery are always FREE (৳0).`
    : `Delivery charges are ${ctgFeeStr} in Chattogram District, ${dhakaFeeStr} in Dhaka, and ${outsideFeeStr} outside Dhaka & Chattogram. For own-fabric tailoring inside our ${radiusKm}km local zone, both pickup and delivery are FREE (৳0).`;

  return {
    chattogramTitle: `Chattogram District · ${ctgFeeStr}`,
    chattogramDesc: `Fast doorstep delivery across Chattogram District (Ready-Made: ${DELIVERY_ESTIMATES.chattogramDistrict.readyMade.labelEn} · Tailoring: ${DELIVERY_ESTIMATES.chattogramDistrict.tailoring.labelEn}).`,
    dhakaTitle: `Dhaka · ${dhakaFeeStr}`,
    dhakaDesc: `Reliable doorstep delivery across Dhaka city & district (Ready-Made: ${DELIVERY_ESTIMATES.dhaka.readyMade.labelEn} · Tailoring: ${DELIVERY_ESTIMATES.dhaka.tailoring.labelEn}).`,
    outsideTitle: `Outside Dhaka & Chattogram · ${outsideFeeStr}`,
    outsideDesc: `Nationwide courier home delivery across all remaining districts of Bangladesh (Ready-Made: ${DELIVERY_ESTIMATES.outsideDhakaChattogram.readyMade.labelEn} · Tailoring: ${DELIVERY_ESTIMATES.outsideDhakaChattogram.tailoring.labelEn}).`,
    readyMadeTimelineSentence: `Chattogram District: ${DELIVERY_ESTIMATES.chattogramDistrict.readyMade.labelEn}, Dhaka: ${DELIVERY_ESTIMATES.dhaka.readyMade.labelEn}, Outside Dhaka & Chattogram: ${DELIVERY_ESTIMATES.outsideDhakaChattogram.readyMade.labelEn}.`,
    tailoringTimelineSentence: `Custom tailoring (stitching & delivery): Chattogram District ${DELIVERY_ESTIMATES.chattogramDistrict.tailoring.labelEn}, Dhaka ${DELIVERY_ESTIMATES.dhaka.tailoring.labelEn}, Outside Dhaka & Chattogram ${DELIVERY_ESTIMATES.outsideDhakaChattogram.tailoring.labelEn}.`,
    freeDeliveryLabel,
    freeDeliveryDesc,
    tailoringPickupLabel,
    tailoringPickupDesc,
    compactSummary: formatDeliveryFeeCompactLine('en', config),
    faqAnswer,
  };
}
