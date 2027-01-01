export type AdvancePaymentMode = 'percentage' | 'delivery_charge' | 'fixed';
export type AdvanceRuleDivision = 'shopFabric' | 'clothes' | 'accessories';

export const ADVANCE_RULE_DIVISIONS: readonly AdvanceRuleDivision[] = [
  'shopFabric',
  'clothes',
  'accessories',
] as const;

export const DEFAULT_SHOP_FABRIC_ADVANCE_ENABLED = true;
export const DEFAULT_SHOP_FABRIC_ADVANCE_PERCENT = 50;
export const MIN_SHOP_FABRIC_ADVANCE_PERCENT = 0;
export const MAX_SHOP_FABRIC_ADVANCE_PERCENT = 100;
export const SHOP_FABRIC_ADVANCE_PRESETS = [30, 50, 75, 100] as const;

export const DEFAULT_ADVANCE_FIXED_AMOUNT = 150;
export const MIN_ADVANCE_FIXED_AMOUNT = 0;
export const MAX_ADVANCE_FIXED_AMOUNT = 100000;
export const ADVANCE_FIXED_PRESETS = [100, 150, 200, 300, 500] as const;

export interface DivisionAdvanceRule {
  enabled: boolean;
  mode: AdvancePaymentMode;
  percent: number;
  fixedAmount: number;
}

export interface AdvancePaymentRulesConfig {
  shopFabric: DivisionAdvanceRule;
  clothes: DivisionAdvanceRule;
  accessories: DivisionAdvanceRule;
}

export const DEFAULT_ADVANCE_PAYMENT_RULES: AdvancePaymentRulesConfig = {
  shopFabric: {
    enabled: DEFAULT_SHOP_FABRIC_ADVANCE_ENABLED,
    mode: 'percentage',
    percent: DEFAULT_SHOP_FABRIC_ADVANCE_PERCENT,
    fixedAmount: 200,
  },
  clothes: {
    enabled: false,
    mode: 'delivery_charge',
    percent: 50,
    fixedAmount: DEFAULT_ADVANCE_FIXED_AMOUNT,
  },
  accessories: {
    enabled: false,
    mode: 'delivery_charge',
    percent: 50,
    fixedAmount: 100,
  },
};

export interface ShopFabricAdvanceSettingsLike {
  shopFabricAdvanceEnabled?: boolean;
  shopFabricAdvancePercent?: number;
  advancePaymentRules?: Partial<Record<AdvanceRuleDivision, Partial<DivisionAdvanceRule>>> | null;
}

export interface ResolvedShopFabricAdvanceConfig {
  enabled: boolean;
  mode: AdvancePaymentMode;
  percent: number;
  fixedAmount: number;
}

export interface DivisionAdvanceBreakdownItem {
  division: AdvanceRuleDivision;
  mode: AdvancePaymentMode;
  percent: number;
  fixedAmount: number;
  divisionSubtotal: number;
  /** Portion of delivery fee attributed to this division's advance base */
  deliveryShare?: number;
  advanceContribution: number;
  usesDeliveryCharge: boolean;
}

export interface ShopFabricAdvanceCalculation {
  advanceRequired: boolean;
  enabled: boolean;
  mode: AdvancePaymentMode | 'mixed';
  percent: number;
  fixedAmount: number;
  deliveryFee: number;
  /** Portion of delivery fee attributable to shop-fabric tailoring */
  shopDeliveryShare: number;
  deliveryChargeIncluded: boolean;
  deliveryChargeAdvanceAmount: number;
  freeDeliveryWaivedAdvance: boolean;
  advanceBaseAmount: number;
  advanceAmount: number;
  remainingCodAmount: number;
  grandTotal: number;
  isMixedCart: boolean;
  hasShopFabricTailoring: boolean;
  triggeredDivisions: AdvanceRuleDivision[];
  breakdown: DivisionAdvanceBreakdownItem[];
  canUseAdvancePlusCod: boolean;
  mustPayFullOnline: boolean;
  summaryLabelEn: string;
  summaryLabelBn: string;
  planTitleEn: string;
  planTitleBn: string;
  bannerTextEn: string;
  bannerTextBn: string;
  errorEn: string;
  errorBn: string;
}

export interface CartAdvanceItemLike {
  item_type?: string;
  department?: string;
  total_price?: number;
  unit_price?: number;
  customization_total?: number;
  quantity?: number;
  tailor_details?: {
    fabricSource?: string;
    fabric_source?: string;
    isOwnFabric?: boolean;
  } | null;
}

const BENGALI_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];

function toBnDigits(val: number | string): string {
  return String(val).replace(/\d/g, (d) => BENGALI_DIGITS[Number(d)] ?? d);
}

function fmtTakaEn(amount: number): string {
  return `৳${Math.max(0, Math.round(amount)).toLocaleString('en-US')}`;
}

function fmtTakaBn(amount: number): string {
  return `৳${toBnDigits(Math.max(0, Math.round(amount)).toLocaleString('en-US'))}`;
}

export function getDivisionLabel(division: AdvanceRuleDivision): { en: string; bn: string } {
  switch (division) {
    case 'shopFabric':
      return { en: 'Shop-Fabric Tailoring', bn: 'শপ-ফেব্রিক সেলাই' };
    case 'clothes':
      return { en: 'Ready-Made Clothes', bn: 'রেডিমেড পোশাক' };
    case 'accessories':
      return { en: 'Others', bn: 'অন্যান্য' };
  }
}

export function sanitizeAdvanceMode(
  raw: unknown,
  fallback: AdvancePaymentMode = 'percentage'
): AdvancePaymentMode {
  if (raw === 'percentage' || raw === 'delivery_charge' || raw === 'fixed') {
    return raw;
  }
  return fallback;
}

export function sanitizeShopFabricAdvancePercent(raw: unknown): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return DEFAULT_SHOP_FABRIC_ADVANCE_PERCENT;
  return Math.min(
    MAX_SHOP_FABRIC_ADVANCE_PERCENT,
    Math.max(MIN_SHOP_FABRIC_ADVANCE_PERCENT, Math.round(num))
  );
}

export function sanitizeAdvanceFixedAmount(
  raw: unknown,
  fallback: number = DEFAULT_ADVANCE_FIXED_AMOUNT
): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(
    MAX_ADVANCE_FIXED_AMOUNT,
    Math.max(MIN_ADVANCE_FIXED_AMOUNT, Math.round(num))
  );
}

export function sanitizeDivisionAdvanceRule(
  raw: Partial<DivisionAdvanceRule> | null | undefined,
  defaults: DivisionAdvanceRule
): DivisionAdvanceRule {
  return {
    enabled: typeof raw?.enabled === 'boolean' ? raw.enabled : defaults.enabled,
    mode: sanitizeAdvanceMode(raw?.mode, defaults.mode),
    percent:
      raw?.percent !== undefined
        ? sanitizeShopFabricAdvancePercent(raw.percent)
        : defaults.percent,
    fixedAmount:
      raw?.fixedAmount !== undefined
        ? sanitizeAdvanceFixedAmount(raw.fixedAmount, defaults.fixedAmount)
        : defaults.fixedAmount,
  };
}

export function resolveAdvancePaymentRules(
  settings?: ShopFabricAdvanceSettingsLike | null
): AdvancePaymentRulesConfig {
  const legacyShopEnabled =
    typeof settings?.shopFabricAdvanceEnabled === 'boolean'
      ? settings.shopFabricAdvanceEnabled
      : DEFAULT_ADVANCE_PAYMENT_RULES.shopFabric.enabled;
  const legacyShopPercent =
    settings?.shopFabricAdvancePercent !== undefined
      ? sanitizeShopFabricAdvancePercent(settings.shopFabricAdvancePercent)
      : DEFAULT_ADVANCE_PAYMENT_RULES.shopFabric.percent;

  const rawRules = settings?.advancePaymentRules;
  const shopFabricDefaults: DivisionAdvanceRule = {
    enabled: legacyShopEnabled,
    mode: DEFAULT_ADVANCE_PAYMENT_RULES.shopFabric.mode,
    percent: legacyShopPercent,
    fixedAmount: DEFAULT_ADVANCE_PAYMENT_RULES.shopFabric.fixedAmount,
  };

  return {
    shopFabric: sanitizeDivisionAdvanceRule(rawRules?.shopFabric, shopFabricDefaults),
    clothes: sanitizeDivisionAdvanceRule(rawRules?.clothes, DEFAULT_ADVANCE_PAYMENT_RULES.clothes),
    accessories: sanitizeDivisionAdvanceRule(
      rawRules?.accessories,
      DEFAULT_ADVANCE_PAYMENT_RULES.accessories
    ),
  };
}

export function resolveShopFabricAdvanceConfig(
  settings?: ShopFabricAdvanceSettingsLike | null
): ResolvedShopFabricAdvanceConfig {
  const rules = resolveAdvancePaymentRules(settings);
  return {
    enabled: rules.shopFabric.enabled,
    mode: rules.shopFabric.mode,
    percent: rules.shopFabric.percent,
    fixedAmount: rules.shopFabric.fixedAmount,
  };
}

export function isCartItemShopFabricTailoring(item?: CartAdvanceItemLike | null): boolean {
  if (!item) return false;
  const isTailored =
    item.item_type === 'tailored' ||
    item.item_type === 'tailoring' ||
    Boolean(item.tailor_details);
  if (!isTailored) return false;
  const td = item.tailor_details;
  if (!td) return false;
  const src = td.fabricSource || td.fabric_source;
  if (src === 'customer_provided' || src === 'customer_own' || td.isOwnFabric === true) {
    return false;
  }
  return src === 'shop_fabric' || td.isOwnFabric === false;
}

export function classifyCartItemAdvanceDivision(
  item?: CartAdvanceItemLike | null
): AdvanceRuleDivision | 'own_fabric' {
  if (!item) return 'clothes';
  const isTailored =
    item.item_type === 'tailored' ||
    item.item_type === 'tailoring' ||
    Boolean(item.tailor_details);
  if (isTailored) {
    return isCartItemShopFabricTailoring(item) ? 'shopFabric' : 'own_fabric';
  }
  if (item.item_type === 'fabric') {
    return 'shopFabric';
  }
  const dept = String(item.department || '').trim().toLowerCase();
  if (dept === 'accessories' || dept === 'accessory') {
    return 'accessories';
  }
  return 'clothes';
}

function buildCopyForCalculation(params: {
  advanceRequired: boolean;
  mode: AdvancePaymentMode | 'mixed';
  percent: number;
  fixedAmount: number;
  advanceAmount: number;
  remainingCodAmount: number;
  deliveryChargeIncluded: boolean;
  deliveryChargeAdvanceAmount: number;
  triggeredDivisions: AdvanceRuleDivision[];
  breakdown: DivisionAdvanceBreakdownItem[];
  isMixedCart: boolean;
  isDirectShopFabric: boolean;
}) {
  const {
    advanceRequired,
    mode,
    percent,
    fixedAmount,
    advanceAmount,
    remainingCodAmount,
    deliveryChargeIncluded,
    deliveryChargeAdvanceAmount,
    triggeredDivisions,
    breakdown,
    isMixedCart,
    isDirectShopFabric,
  } = params;

  if (!advanceRequired) {
    return {
      summaryLabelEn: 'No Advance',
      summaryLabelBn: 'অগ্রিম প্রয়োজন নেই',
      planTitleEn: 'Cash on Delivery',
      planTitleBn: 'ক্যাশ অন ডেলিভারি',
      bannerTextEn: '',
      bannerTextBn: '',
      errorEn: '',
      errorBn: '',
    };
  }

  const divNamesEn = triggeredDivisions.map((d) => getDivisionLabel(d).en).join(' & ');
  const divNamesBn = triggeredDivisions.map((d) => getDivisionLabel(d).bn).join(' ও ');

  if (mode === 'delivery_charge') {
    const summaryLabelEn = 'Delivery Charge';
    const summaryLabelBn = 'ডেলিভারি চার্জ';
    const planTitleEn = 'Pay Delivery Charge Advance + COD';
    const planTitleBn = 'ডেলিভারি চার্জ অগ্রিম + বাকি COD';
    const bannerTextEn = `Advance Payment Rule (${divNamesEn}): Pay the delivery charge (${fmtTakaEn(advanceAmount)}) online now to confirm your order, and pay the remaining ${fmtTakaEn(remainingCodAmount)} on delivery.`;
    const bannerTextBn = `অগ্রিম পেমেন্ট নিয়ম (${divNamesBn}): অর্ডার নিশ্চিত করতে ডেলিভারি চার্জ (${fmtTakaBn(advanceAmount)}) এখন অনলাইনে পরিশোধ করুন এবং বাকি ${fmtTakaBn(remainingCodAmount)} ডেলিভারির সময় দিন।`;
    const errorEn = `${divNamesEn} orders require the delivery charge (${fmtTakaEn(advanceAmount)}) as an online advance payment. Pure Cash on Delivery is not available.`;
    const errorBn = `${divNamesBn} অর্ডারে ডেলিভারি চার্জ (${fmtTakaBn(advanceAmount)}) অগ্রিম অনলাইন পেমেন্ট বাধ্যতামূলক। সম্পূর্ণ ক্যাশ অন ডেলিভারি প্রযোজ্য নয়।`;
    return {
      summaryLabelEn,
      summaryLabelBn,
      planTitleEn,
      planTitleBn,
      bannerTextEn,
      bannerTextBn,
      errorEn,
      errorBn,
    };
  }

  if (mode === 'fixed') {
    const summaryLabelEn = `${fmtTakaEn(advanceAmount)} Fixed`;
    const summaryLabelBn = `${fmtTakaBn(advanceAmount)} ফিক্সড`;
    const planTitleEn = `Pay ${fmtTakaEn(advanceAmount)} Advance + COD`;
    const planTitleBn = `${fmtTakaBn(advanceAmount)} অগ্রিম + বাকি COD`;
    const bannerTextEn = `Advance Payment Rule (${divNamesEn}): A fixed upfront online payment of ${fmtTakaEn(advanceAmount)} is required before processing; pay the remaining ${fmtTakaEn(remainingCodAmount)} on delivery.`;
    const bannerTextBn = `অগ্রিম পেমেন্ট নিয়ম (${divNamesBn}): অর্ডার প্রসেস করার আগে নির্দিষ্ট ${fmtTakaBn(advanceAmount)} অগ্রিম অনলাইন পেমেন্ট প্রয়োজন; বাকি ${fmtTakaBn(remainingCodAmount)} ডেলিভারির সময় দিন।`;
    const errorEn = `${divNamesEn} orders require a fixed ${fmtTakaEn(advanceAmount)} online advance payment. Pure Cash on Delivery is not available.`;
    const errorBn = `${divNamesBn} অর্ডারে নির্দিষ্ট ${fmtTakaBn(advanceAmount)} অগ্রিম অনলাইন পেমেন্ট বাধ্যতামূলক। সম্পূর্ণ ক্যাশ অন ডেলিভারি প্রযোজ্য নয়।`;
    return {
      summaryLabelEn,
      summaryLabelBn,
      planTitleEn,
      planTitleBn,
      bannerTextEn,
      bannerTextBn,
      errorEn,
      errorBn,
    };
  }

  if (mode === 'percentage') {
    const summaryLabelEn = `${percent}%`;
    const summaryLabelBn = `${toBnDigits(percent)}%`;
    const planTitleEn = `Pay ${percent}% Advance + COD`;
    const planTitleBn = `${toBnDigits(percent)}% অগ্রিম + বাকি COD`;

    if (isDirectShopFabric || (triggeredDivisions.length === 1 && triggeredDivisions[0] === 'shopFabric')) {
      const bannerTextEn = isMixedCart
        ? `Shop-Fabric Advance Rule: ${percent}% advance (${fmtTakaEn(advanceAmount)}) applies to your Shop-Fabric item(s). Remaining balance (${fmtTakaEn(remainingCodAmount)}) stays Cash on Delivery.`
        : `Shop-Fabric Advance Rule: ${percent}% upfront online payment (${fmtTakaEn(advanceAmount)}) is required before cutting your cloth.`;
      const bannerTextBn = isMixedCart
        ? `দোকানের ফেব্রিক অগ্রিম নিয়ম: ${toBnDigits(percent)}% অগ্রিম (${fmtTakaBn(advanceAmount)}) শপ-ফেব্রিক আইটেমে প্রযোজ্য। বাকি ${fmtTakaBn(remainingCodAmount)} ক্যাশ অন ডেলিভারি থাকবে।`
        : `দোকানের ফেব্রিক অগ্রিম নিয়ম: কাপড় কাটার আগে ${toBnDigits(percent)}% অগ্রিম অনলাইন পেমেন্ট (${fmtTakaBn(advanceAmount)}) প্রয়োজন।`;
      const errorEn = `Shop-fabric tailoring orders require a ${percent}% online advance payment (${fmtTakaEn(advanceAmount)}) before cutting. Please pay the advance or 100% online.`;
      const errorBn = `দোকানের ফেব্রিক দিয়ে সেলাই অর্ডারে কাটিং শুরু করার আগে ${toBnDigits(percent)}% (${fmtTakaBn(advanceAmount)}) অগ্রিম অনলাইন পেমেন্ট বাধ্যতামূলক।`;
      return {
        summaryLabelEn,
        summaryLabelBn,
        planTitleEn,
        planTitleBn,
        bannerTextEn,
        bannerTextBn,
        errorEn,
        errorBn,
      };
    }

    const bannerTextEn = isMixedCart
      ? `Advance Payment Rule (${divNamesEn}): ${percent}% upfront advance (${fmtTakaEn(advanceAmount)}) applies to qualifying items; pay the remaining ${fmtTakaEn(remainingCodAmount)} on delivery.`
      : `Advance Payment Rule (${divNamesEn}): ${percent}% upfront online advance (${fmtTakaEn(advanceAmount)}) is required to confirm your order.`;
    const bannerTextBn = isMixedCart
      ? `অগ্রিম পেমেন্ট নিয়ম (${divNamesBn}): নির্ধারিত আইটেমের জন্য ${toBnDigits(percent)}% অগ্রিম (${fmtTakaBn(advanceAmount)}) অনলাইনে পরিশোধ করুন; বাকি ${fmtTakaBn(remainingCodAmount)} ডেলিভারির সময় দিন।`
      : `অগ্রিম পেমেন্ট নিয়ম (${divNamesBn}): অর্ডার নিশ্চিত করতে ${toBnDigits(percent)}% অগ্রিম অনলাইন পেমেন্ট (${fmtTakaBn(advanceAmount)}) প্রয়োজন।`;
    const errorEn = `${divNamesEn} orders require a ${percent}% online advance payment (${fmtTakaEn(advanceAmount)}). Pure Cash on Delivery is not available.`;
    const errorBn = `${divNamesBn} অর্ডারে ${toBnDigits(percent)}% (${fmtTakaBn(advanceAmount)}) অগ্রিম অনলাইন পেমেন্ট বাধ্যতামূলক। সম্পূর্ণ ক্যাশ অন ডেলিভারি প্রযোজ্য নয়।`;
    return {
      summaryLabelEn,
      summaryLabelBn,
      planTitleEn,
      planTitleBn,
      bannerTextEn,
      bannerTextBn,
      errorEn,
      errorBn,
    };
  }

  // Mixed modes across multiple divisions in one cart
  const partsEn: string[] = [];
  const partsBn: string[] = [];
  for (const b of breakdown) {
    const lbl = getDivisionLabel(b.division);
    if (b.mode === 'percentage' && b.advanceContribution > 0) {
      partsEn.push(`${lbl.en} (${b.percent}%: ${fmtTakaEn(b.advanceContribution)})`);
      partsBn.push(`${lbl.bn} (${toBnDigits(b.percent)}%: ${fmtTakaBn(b.advanceContribution)})`);
    } else if (b.mode === 'fixed' && b.advanceContribution > 0) {
      partsEn.push(`${lbl.en} (${fmtTakaEn(b.advanceContribution)} fixed)`);
      partsBn.push(`${lbl.bn} (${fmtTakaBn(b.advanceContribution)} ফিক্সড)`);
    }
  }
  if (deliveryChargeIncluded && deliveryChargeAdvanceAmount > 0) {
    partsEn.push(`Delivery Charge (${fmtTakaEn(deliveryChargeAdvanceAmount)})`);
    partsBn.push(`ডেলিভারি চার্জ (${fmtTakaBn(deliveryChargeAdvanceAmount)})`);
  }

  const summaryLabelEn = `${fmtTakaEn(advanceAmount)} Advance`;
  const summaryLabelBn = `${fmtTakaBn(advanceAmount)} অগ্রিম`;
  const planTitleEn = 'Pay Required Advance Online + COD';
  const planTitleBn = 'নির্ধারিত অগ্রিম অনলাইন + বাকি COD';
  const bannerTextEn = `Combined Advance Rule: ${partsEn.join(' + ')} = ${fmtTakaEn(advanceAmount)} online now (delivery fee is charged at most once). Remaining ${fmtTakaEn(remainingCodAmount)} stays Cash on Delivery.`;
  const bannerTextBn = `সমন্বিত অগ্রিম নিয়ম: ${partsBn.join(' + ')} = ${fmtTakaBn(advanceAmount)} এখন অনলাইনে (ডেলিভারি চার্জ সর্বোচ্চ একবার যোগ হয়)। বাকি ${fmtTakaBn(remainingCodAmount)} ক্যাশ অন ডেলিভারি থাকবে।`;
  const errorEn = `This order requires an online advance payment of ${fmtTakaEn(advanceAmount)} (${partsEn.join(' + ')}). Pure Cash on Delivery is not available.`;
  const errorBn = `এই অর্ডারে ${fmtTakaBn(advanceAmount)} অগ্রিম অনলাইন পেমেন্ট বাধ্যতামূলক (${partsBn.join(' + ')})। সম্পূর্ণ ক্যাশ অন ডেলিভারি প্রযোজ্য নয়।`;

  return {
    summaryLabelEn,
    summaryLabelBn,
    planTitleEn,
    planTitleBn,
    bannerTextEn,
    bannerTextBn,
    errorEn,
    errorBn,
  };
}

/**
 * Direct Custom Tailoring checkout (Step 4) advance payment calculation.
 * Uses the `shopFabric` division rule (Delivery Charge, Percentage, or Fixed Amount).
 */
export function calculateDirectShopFabricAdvance(params: {
  isShopFabric: boolean;
  grandTotal: number;
  deliveryFee?: number;
  settings?: ShopFabricAdvanceSettingsLike | null;
  isCodAllowedInDistrict: boolean;
}): ShopFabricAdvanceCalculation {
  const { isShopFabric, settings, isCodAllowedInDistrict } = params;
  const grandTotal = Math.max(0, Math.round(Number(params.grandTotal) || 0));
  const deliveryFee = Math.max(0, Math.round(Number(params.deliveryFee) || 0));
  const rules = resolveAdvancePaymentRules(settings);
  const rule = rules.shopFabric;

  let advanceBaseAmount = 0;
  let advanceAmount = 0;
  let deliveryChargeIncluded = false;
  let deliveryChargeAdvanceAmount = 0;
  let freeDeliveryWaivedAdvance = false;

  if (rule.enabled && isShopFabric && grandTotal > 0) {
    if (rule.mode === 'delivery_charge') {
      if (deliveryFee > 0) {
        deliveryChargeIncluded = true;
        deliveryChargeAdvanceAmount = Math.min(grandTotal, deliveryFee);
        advanceBaseAmount = deliveryFee;
        advanceAmount = deliveryChargeAdvanceAmount;
      } else {
        freeDeliveryWaivedAdvance = true;
      }
    } else if (rule.mode === 'fixed') {
      advanceBaseAmount = grandTotal;
      advanceAmount = Math.min(grandTotal, rule.fixedAmount);
    } else {
      advanceBaseAmount = grandTotal;
      advanceAmount = Math.min(grandTotal, Math.round((advanceBaseAmount * rule.percent) / 100));
    }
  }

  const advanceRequired = advanceAmount > 0;
  const remainingCodAmount = Math.max(0, grandTotal - advanceAmount);
  const canUseAdvancePlusCod =
    advanceRequired && remainingCodAmount > 0 && isCodAllowedInDistrict;
  const mustPayFullOnline =
    !isCodAllowedInDistrict || (advanceRequired && remainingCodAmount === 0);

  const triggeredDivisions: AdvanceRuleDivision[] = advanceRequired ? ['shopFabric'] : [];
  const breakdown: DivisionAdvanceBreakdownItem[] = advanceRequired
    ? [
        {
          division: 'shopFabric',
          mode: rule.mode,
          percent: rule.percent,
          fixedAmount: rule.fixedAmount,
          divisionSubtotal: grandTotal,
          deliveryShare: deliveryFee,
          advanceContribution: rule.mode === 'delivery_charge' ? 0 : advanceAmount,
          usesDeliveryCharge: rule.mode === 'delivery_charge',
        },
      ]
    : [];

  const copy = buildCopyForCalculation({
    advanceRequired,
    mode: rule.mode,
    percent: rule.percent,
    fixedAmount: rule.fixedAmount,
    advanceAmount,
    remainingCodAmount,
    deliveryChargeIncluded,
    deliveryChargeAdvanceAmount,
    triggeredDivisions,
    breakdown,
    isMixedCart: false,
    isDirectShopFabric: true,
  });

  return {
    advanceRequired,
    enabled: rule.enabled,
    mode: rule.mode,
    percent: rule.percent,
    fixedAmount: rule.fixedAmount,
    deliveryFee,
    shopDeliveryShare: isShopFabric ? deliveryFee : 0,
    deliveryChargeIncluded,
    deliveryChargeAdvanceAmount,
    freeDeliveryWaivedAdvance,
    advanceBaseAmount,
    advanceAmount,
    remainingCodAmount,
    grandTotal,
    isMixedCart: false,
    hasShopFabricTailoring: isShopFabric,
    triggeredDivisions,
    breakdown,
    canUseAdvancePlusCod,
    mustPayFullOnline,
    ...copy,
  };
}

/**
 * Unified / Mixed Cart checkout advance payment calculation across:
 * - Shop-Fabric Tailoring (and cut shop fabric)
 * - Ready-Made Clothes
 * - Accessories
 *
 * Rules:
 * - Each division's rule is evaluated independently when enabled.
 * - `delivery_charge` mode adds the order's delivery fee AT MOST ONCE even if multiple divisions use it.
 * - If active rule(s) rely only on `delivery_charge` and delivery is FREE (৳0), full COD (৳0 advance) is allowed.
 * - Total advance is always clamped to [0, grandTotal].
 */
export function calculateCartShopFabricAdvance(params: {
  items: CartAdvanceItemLike[];
  grandTotal: number;
  discount?: number;
  deliveryFee?: number;
  /** Optional explicit per-division delivery share (e.g., split-delivery parcel fee) */
  divisionDeliveryShare?: Partial<Record<AdvanceRuleDivision, number>>;
  settings?: ShopFabricAdvanceSettingsLike | null;
  isCodAllowedInDistrict: boolean;
}): ShopFabricAdvanceCalculation {
  const { items, settings, isCodAllowedInDistrict } = params;
  const grandTotal = Math.max(0, Math.round(Number(params.grandTotal) || 0));
  const discount = Math.max(0, Math.round(Number(params.discount) || 0));
  const rules = resolveAdvancePaymentRules(settings);

  const grossByDivision: Record<AdvanceRuleDivision, number> = {
    shopFabric: 0,
    clothes: 0,
    accessories: 0,
  };
  const presentMap: Record<AdvanceRuleDivision, boolean> = {
    shopFabric: false,
    clothes: false,
    accessories: false,
  };
  let hasShopFabricTailoring = false;
  let hasOwnFabricTailoring = false;
  let allItemsGross = 0;

  for (const item of items || []) {
    const qty = Math.max(1, Number(item.quantity) || 1);
    const lineTotal =
      typeof item.total_price === 'number' && Number.isFinite(item.total_price)
        ? Math.max(0, item.total_price)
        : Math.max(
            0,
            ((Number(item.unit_price) || 0) + (Number(item.customization_total) || 0)) * qty
          );

    allItemsGross += lineTotal;
    if (isCartItemShopFabricTailoring(item)) {
      hasShopFabricTailoring = true;
    }

    const div = classifyCartItemAdvanceDivision(item);
    if (div === 'own_fabric') {
      hasOwnFabricTailoring = true;
    } else {
      presentMap[div] = true;
      grossByDivision[div] += lineTotal;
    }
  }

  const inferredDeliveryFee = Math.max(
    0,
    Math.round(grandTotal - Math.max(0, allItemsGross - discount))
  );
  const deliveryFee =
    params.deliveryFee !== undefined && Number.isFinite(Number(params.deliveryFee))
      ? Math.max(0, Math.round(Number(params.deliveryFee)))
      : inferredDeliveryFee;

  const presentDivisions = ADVANCE_RULE_DIVISIONS.filter((d) => presentMap[d]);
  const totalPresentGroups = presentDivisions.length + (hasOwnFabricTailoring ? 1 : 0);
  const isMixedCart = totalPresentGroups > 1;

  const resolveDivisionDeliveryShare = (div: AdvanceRuleDivision): number => {
    const explicit = params.divisionDeliveryShare?.[div];
    if (typeof explicit === 'number' && Number.isFinite(explicit)) {
      return Math.max(0, Math.round(explicit));
    }
    if (!isMixedCart) {
      return deliveryFee;
    }
    if (deliveryFee <= 0 || allItemsGross <= 0) {
      return 0;
    }
    return Math.round((deliveryFee * grossByDivision[div]) / allItemsGross);
  };

  const shopDeliveryShare = presentMap.shopFabric
    ? resolveDivisionDeliveryShare('shopFabric')
    : 0;

  const enabledPresentDivisions = presentDivisions.filter((d) => rules[d].enabled);

  let rawItemAdvance = 0;
  let advanceBaseAmount = 0;
  let deliveryChargeRequested = false;
  const breakdown: DivisionAdvanceBreakdownItem[] = [];
  const activeModes = new Set<AdvancePaymentMode>();
  const triggeredDivisions: AdvanceRuleDivision[] = [];

  if (grandTotal > 0) {
    for (const div of enabledPresentDivisions) {
      const rule = rules[div];
      const divGross = grossByDivision[div];
      const propDiscount =
        allItemsGross > 0 ? Math.round((discount * divGross) / allItemsGross) : 0;
      const divNetSubtotal = Math.max(0, Math.round(divGross - propDiscount));
      const divDeliveryShare = resolveDivisionDeliveryShare(div);

      if (rule.mode === 'delivery_charge') {
        deliveryChargeRequested = true;
        if (deliveryFee > 0) {
          activeModes.add('delivery_charge');
          triggeredDivisions.push(div);
          breakdown.push({
            division: div,
            mode: 'delivery_charge',
            percent: rule.percent,
            fixedAmount: rule.fixedAmount,
            divisionSubtotal: divNetSubtotal,
            deliveryShare: divDeliveryShare,
            advanceContribution: 0,
            usesDeliveryCharge: true,
          });
        }
      } else if (rule.mode === 'fixed') {
        const contrib = Math.min(grandTotal, rule.fixedAmount);
        if (contrib > 0) {
          rawItemAdvance += contrib;
          advanceBaseAmount += divNetSubtotal + divDeliveryShare;
          activeModes.add('fixed');
          triggeredDivisions.push(div);
          breakdown.push({
            division: div,
            mode: 'fixed',
            percent: rule.percent,
            fixedAmount: rule.fixedAmount,
            divisionSubtotal: divNetSubtotal,
            deliveryShare: divDeliveryShare,
            advanceContribution: contrib,
            usesDeliveryCharge: false,
          });
        }
      } else {
        // Unified percentage base rule across BOTH pure shop-fabric AND mixed carts:
        // configured % of (that division's post-discount items + its delivery share).
        // Ready-made / accessory items are NEVER included in the shop-fabric advance base.
        const base = Math.min(grandTotal, divNetSubtotal + divDeliveryShare);
        const contrib = Math.min(grandTotal, Math.round((base * rule.percent) / 100));
        if (contrib > 0) {
          rawItemAdvance += contrib;
          advanceBaseAmount += base;
          activeModes.add('percentage');
          triggeredDivisions.push(div);
          breakdown.push({
            division: div,
            mode: 'percentage',
            percent: rule.percent,
            fixedAmount: rule.fixedAmount,
            divisionSubtotal: base,
            deliveryShare: divDeliveryShare,
            advanceContribution: contrib,
            usesDeliveryCharge: false,
          });
        }
      }
    }
  }

  const deliveryChargeIncluded = deliveryChargeRequested && deliveryFee > 0 && grandTotal > 0;
  const deliveryChargeAdvanceAmount = deliveryChargeIncluded
    ? Math.min(grandTotal, deliveryFee)
    : 0;
  if (deliveryChargeIncluded && advanceBaseAmount === 0) {
    advanceBaseAmount = deliveryFee;
  }

  const advanceAmount =
    grandTotal > 0 ? Math.min(grandTotal, rawItemAdvance + deliveryChargeAdvanceAmount) : 0;
  const freeDeliveryWaivedAdvance =
    deliveryChargeRequested && rawItemAdvance === 0 && deliveryChargeAdvanceAmount === 0 && grandTotal > 0;

  const advanceRequired = advanceAmount > 0;
  const remainingCodAmount = Math.max(0, grandTotal - advanceAmount);
  const canUseAdvancePlusCod =
    advanceRequired && remainingCodAmount > 0 && isCodAllowedInDistrict;
  const mustPayFullOnline =
    !isCodAllowedInDistrict || (advanceRequired && remainingCodAmount === 0);

  let effectiveMode: AdvancePaymentMode | 'mixed' = 'percentage';
  if (activeModes.size === 1) {
    effectiveMode = Array.from(activeModes)[0];
  } else if (activeModes.size > 1) {
    effectiveMode = 'mixed';
  } else if (enabledPresentDivisions.length > 0) {
    effectiveMode = rules[enabledPresentDivisions[0]].mode;
  } else {
    effectiveMode = rules.shopFabric.mode;
  }

  // If multiple divisions use percentage mode with different percentages, treat display mode as 'mixed'
  if (effectiveMode === 'percentage' && breakdown.length > 1) {
    const distinctPercents = new Set(breakdown.map((b) => b.percent));
    if (distinctPercents.size > 1) {
      effectiveMode = 'mixed';
    }
  }

  const primaryRule =
    triggeredDivisions.length > 0
      ? rules[triggeredDivisions[0]]
      : enabledPresentDivisions.length > 0
      ? rules[enabledPresentDivisions[0]]
      : rules.shopFabric;

  const copy = buildCopyForCalculation({
    advanceRequired,
    mode: effectiveMode,
    percent: primaryRule.percent,
    fixedAmount: primaryRule.fixedAmount,
    advanceAmount,
    remainingCodAmount,
    deliveryChargeIncluded,
    deliveryChargeAdvanceAmount,
    triggeredDivisions,
    breakdown,
    isMixedCart,
    isDirectShopFabric: false,
  });

  return {
    advanceRequired,
    enabled: enabledPresentDivisions.length > 0,
    mode: effectiveMode,
    percent: primaryRule.percent,
    fixedAmount: primaryRule.fixedAmount,
    deliveryFee,
    shopDeliveryShare,
    deliveryChargeIncluded,
    deliveryChargeAdvanceAmount,
    freeDeliveryWaivedAdvance,
    advanceBaseAmount,
    advanceAmount,
    remainingCodAmount,
    grandTotal,
    isMixedCart,
    hasShopFabricTailoring,
    triggeredDivisions,
    breakdown,
    canUseAdvancePlusCod,
    mustPayFullOnline,
    ...copy,
  };
}
