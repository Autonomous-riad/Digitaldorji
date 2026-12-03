export type StockStatusTier = 'in_stock' | 'limited_stock' | 'out_of_stock';

export const FABRIC_LOW_STOCK_THRESHOLD_GAZ = 15;
export const READY_MADE_LOW_STOCK_THRESHOLD = 5;

export interface QualitativeStockDisplay {
  tier: StockStatusTier;
  labelEn: string;
  labelBn: string;
  compactEn: string;
  compactBn: string;
  textClass: string;
}

export function getFabricAvailabilityStatus(
  inStock?: boolean,
  stockGaz?: number
): QualitativeStockDisplay {
  const effectiveGaz = stockGaz !== undefined ? Number(stockGaz) : 85;
  if (inStock === false || effectiveGaz <= 0) {
    return {
      tier: 'out_of_stock',
      labelEn: 'Out of Stock',
      labelBn: 'স্টক শেষ',
      compactEn: 'Out',
      compactBn: 'শেষ',
      textClass: 'text-red-700',
    };
  }
  if (effectiveGaz <= FABRIC_LOW_STOCK_THRESHOLD_GAZ) {
    return {
      tier: 'limited_stock',
      labelEn: 'Limited Stock',
      labelBn: 'সীমিত স্টক',
      compactEn: 'Limited',
      compactBn: 'সীমিত',
      textClass: 'text-amber-700',
    };
  }
  return {
    tier: 'in_stock',
    labelEn: 'In Stock',
    labelBn: 'স্টকে আছে',
    compactEn: 'In Stock',
    compactBn: 'স্টকে আছে',
    textClass: 'text-emerald-800',
  };
}

export function getReadyMadeAvailabilityStatus(
  stockQuantity?: number,
  threshold: number = READY_MADE_LOW_STOCK_THRESHOLD
): QualitativeStockDisplay {
  const qty = Number(stockQuantity ?? 0);
  if (qty <= 0) {
    return {
      tier: 'out_of_stock',
      labelEn: 'Sold Out',
      labelBn: 'স্টক শেষ',
      compactEn: 'Sold Out',
      compactBn: 'শেষ',
      textClass: 'text-rose-600',
    };
  }
  if (qty <= threshold) {
    return {
      tier: 'limited_stock',
      labelEn: 'Limited Stock',
      labelBn: 'সীমিত স্টক',
      compactEn: 'Limited',
      compactBn: 'সীমিত',
      textClass: 'text-amber-700',
    };
  }
  return {
    tier: 'in_stock',
    labelEn: 'In Stock',
    labelBn: 'স্টকে আছে',
    compactEn: 'In Stock',
    compactBn: 'স্টকে আছে',
    textClass: 'text-emerald-700',
  };
}
