export const DEFAULT_SHOP_FABRIC_ADVANCE_ENABLED = true;
export const DEFAULT_SHOP_FABRIC_ADVANCE_PERCENT = 50;
export const MIN_SHOP_FABRIC_ADVANCE_PERCENT = 10;
export const MAX_SHOP_FABRIC_ADVANCE_PERCENT = 100;
export const SHOP_FABRIC_ADVANCE_PRESETS = [30, 50, 75, 100] as const;

export interface ShopFabricAdvanceSettingsLike {
  shopFabricAdvanceEnabled?: boolean;
  shopFabricAdvancePercent?: number;
}

export interface ResolvedShopFabricAdvanceConfig {
  enabled: boolean;
  percent: number;
}

export interface ShopFabricAdvanceCalculation {
  advanceRequired: boolean;
  enabled: boolean;
  percent: number;
  advanceBaseAmount: number;
  advanceAmount: number;
  remainingCodAmount: number;
  grandTotal: number;
  isMixedCart: boolean;
  hasShopFabricTailoring: boolean;
  canUseAdvancePlusCod: boolean;
  mustPayFullOnline: boolean;
}

export interface CartAdvanceItemLike {
  item_type?: string;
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

export function sanitizeShopFabricAdvancePercent(raw: unknown): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return DEFAULT_SHOP_FABRIC_ADVANCE_PERCENT;
  return Math.min(
    MAX_SHOP_FABRIC_ADVANCE_PERCENT,
    Math.max(MIN_SHOP_FABRIC_ADVANCE_PERCENT, Math.round(num))
  );
}

export function resolveShopFabricAdvanceConfig(
  settings?: ShopFabricAdvanceSettingsLike | null
): ResolvedShopFabricAdvanceConfig {
  const enabled =
    typeof settings?.shopFabricAdvanceEnabled === 'boolean'
      ? settings.shopFabricAdvanceEnabled
      : DEFAULT_SHOP_FABRIC_ADVANCE_ENABLED;
  const percent = sanitizeShopFabricAdvancePercent(settings?.shopFabricAdvancePercent);
  return { enabled, percent };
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

/**
 * Direct Custom Tailoring checkout (Step 4) advance payment calculation.
 * When active for a Shop-Fabric tailoring order, advance is calculated from the full grandTotal (including delivery).
 */
export function calculateDirectShopFabricAdvance(params: {
  isShopFabric: boolean;
  grandTotal: number;
  settings?: ShopFabricAdvanceSettingsLike | null;
  isCodAllowedInDistrict: boolean;
}): ShopFabricAdvanceCalculation {
  const { isShopFabric, settings, isCodAllowedInDistrict } = params;
  const grandTotal = Math.max(0, Math.round(Number(params.grandTotal) || 0));
  const { enabled, percent } = resolveShopFabricAdvanceConfig(settings);

  const advanceRequired = enabled && isShopFabric && grandTotal > 0;
  const advanceBaseAmount = advanceRequired ? grandTotal : 0;
  const advanceAmount = advanceRequired
    ? Math.min(grandTotal, Math.round((advanceBaseAmount * percent) / 100))
    : 0;
  const remainingCodAmount = Math.max(0, grandTotal - advanceAmount);

  const canUseAdvancePlusCod =
    advanceRequired && remainingCodAmount > 0 && isCodAllowedInDistrict;
  const mustPayFullOnline =
    !isCodAllowedInDistrict || (advanceRequired && remainingCodAmount === 0);

  return {
    advanceRequired,
    enabled,
    percent,
    advanceBaseAmount,
    advanceAmount,
    remainingCodAmount,
    grandTotal,
    isMixedCart: false,
    hasShopFabricTailoring: isShopFabric,
    canUseAdvancePlusCod,
    mustPayFullOnline,
  };
}

/**
 * Unified / Mixed Cart checkout advance payment calculation.
 * - Pure Shop-Fabric tailoring cart: advance % applies to the full order total (including delivery).
 * - Mixed cart (Shop-Fabric tailoring + Ready-Made / Own-Fabric): advance % applies ONLY to the Shop-Fabric
 *   tailored items (after proportional coupon discount), while Ready-Made items stay COD when allowed.
 */
export function calculateCartShopFabricAdvance(params: {
  items: CartAdvanceItemLike[];
  grandTotal: number;
  discount?: number;
  settings?: ShopFabricAdvanceSettingsLike | null;
  isCodAllowedInDistrict: boolean;
}): ShopFabricAdvanceCalculation {
  const { items, settings, isCodAllowedInDistrict } = params;
  const grandTotal = Math.max(0, Math.round(Number(params.grandTotal) || 0));
  const discount = Math.max(0, Math.round(Number(params.discount) || 0));
  const { enabled, percent } = resolveShopFabricAdvanceConfig(settings);

  let shopFabricItemsGross = 0;
  let allItemsGross = 0;
  let hasShopFabricTailoring = false;
  let hasOtherItems = false;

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
      shopFabricItemsGross += lineTotal;
    } else {
      hasOtherItems = true;
    }
  }

  const isMixedCart = hasShopFabricTailoring && hasOtherItems;
  const advanceRequired = enabled && hasShopFabricTailoring && grandTotal > 0;

  let advanceBaseAmount = 0;
  if (advanceRequired) {
    if (!isMixedCart) {
      // Pure shop-fabric tailoring cart -> full grandTotal including delivery
      advanceBaseAmount = grandTotal;
    } else {
      // Mixed cart -> advance applies only to Shop-Fabric tailored items (net of proportional discount)
      const proportionalDiscount =
        allItemsGross > 0 ? Math.round((discount * shopFabricItemsGross) / allItemsGross) : 0;
      advanceBaseAmount = Math.max(0, Math.round(shopFabricItemsGross - proportionalDiscount));
    }
  }

  const advanceAmount = advanceRequired
    ? Math.min(grandTotal, Math.round((advanceBaseAmount * percent) / 100))
    : 0;
  const remainingCodAmount = Math.max(0, grandTotal - advanceAmount);

  const canUseAdvancePlusCod =
    advanceRequired && remainingCodAmount > 0 && isCodAllowedInDistrict;
  const mustPayFullOnline =
    !isCodAllowedInDistrict || (advanceRequired && remainingCodAmount === 0);

  return {
    advanceRequired,
    enabled,
    percent,
    advanceBaseAmount,
    advanceAmount,
    remainingCodAmount,
    grandTotal,
    isMixedCart,
    hasShopFabricTailoring,
    canUseAdvancePlusCod,
    mustPayFullOnline,
  };
}
