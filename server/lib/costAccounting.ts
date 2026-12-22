export interface UnitCostBreakdown {
  buying_cost: number;
  transport_cost: number;
  packaging_cost: number;
  other_cost: number;
  total_unit_cost: number;
}

export interface FabricCostSnapshot {
  fabricId: string;
  fabricNameEn?: string;
  buyingCostPerGaz: number;
  transportCostPerGaz: number;
  packagingCostPerGaz: number;
  otherCostPerGaz: number;
  totalUnitCostPerGaz: number;
  yardsUsed: number;
  totalFabricCost: number;
  lockedAt: string;
}

export function roundMoney(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

export function sanitizeCostNumber(raw: unknown, fallback = 0): number {
  if (raw === undefined || raw === null || raw === '') return roundMoney(Math.max(0, fallback));
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 0) return roundMoney(Math.max(0, fallback));
  return roundMoney(num);
}

export function parseValidatedCost(
  raw: unknown,
  label: string,
  fallback = 0
): { ok: boolean; value: number; error?: string } {
  if (raw === undefined || raw === null || raw === '') {
    return { ok: true, value: roundMoney(Math.max(0, fallback)) };
  }
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 0) {
    return { ok: false, value: 0, error: `${label} must be a non-negative number.` };
  }
  return { ok: true, value: roundMoney(num) };
}

export function sanitizeCostNotes(raw: unknown, fallback = ''): string {
  if (raw === undefined) return fallback;
  if (raw === null) return '';
  return String(raw).trim().slice(0, 300);
}

export interface ProductCostFields {
  buying_cost: number;
  transport_cost: number;
  packaging_cost: number;
  other_cost: number;
  total_unit_cost: number;
  cost_notes: string;
}

export function computeProductCostFields(
  payload: Record<string, any>,
  existing?: Record<string, any> | null
): { ok: boolean; fields?: ProductCostFields; error?: string } {
  const buying = parseValidatedCost(
    payload.buying_cost,
    'Buying / Material cost',
    existing?.buying_cost ?? 0
  );
  if (!buying.ok) return { ok: false, error: buying.error };

  const transport = parseValidatedCost(
    payload.transport_cost,
    'Transport / Sourcing cost',
    existing?.transport_cost ?? 0
  );
  if (!transport.ok) return { ok: false, error: transport.error };

  const packaging = parseValidatedCost(
    payload.packaging_cost,
    'Packaging / Handling cost',
    existing?.packaging_cost ?? 0
  );
  if (!packaging.ok) return { ok: false, error: packaging.error };

  const other = parseValidatedCost(
    payload.other_cost,
    'Other cost',
    existing?.other_cost ?? 0
  );
  if (!other.ok) return { ok: false, error: other.error };

  const total_unit_cost = roundMoney(
    buying.value + transport.value + packaging.value + other.value
  );
  const cost_notes = sanitizeCostNotes(payload.cost_notes, existing?.cost_notes ?? '');

  return {
    ok: true,
    fields: {
      buying_cost: buying.value,
      transport_cost: transport.value,
      packaging_cost: packaging.value,
      other_cost: other.value,
      total_unit_cost,
      cost_notes,
    },
  };
}

export interface FabricCostFields {
  buyingCostPerGaz: number;
  transportCostPerGaz: number;
  packagingCostPerGaz: number;
  otherCostPerGaz: number;
  totalUnitCostPerGaz: number;
  costNotes: string;
}

export function computeFabricCostFields(
  payload: Record<string, any>,
  existing?: Record<string, any> | null
): { ok: boolean; fields?: FabricCostFields; error?: string } {
  const buying = parseValidatedCost(
    payload.buyingCostPerGaz,
    'Buying / Material cost per Gaz',
    existing?.buyingCostPerGaz ?? 0
  );
  if (!buying.ok) return { ok: false, error: buying.error };

  const transport = parseValidatedCost(
    payload.transportCostPerGaz,
    'Transport / Sourcing cost per Gaz',
    existing?.transportCostPerGaz ?? 0
  );
  if (!transport.ok) return { ok: false, error: transport.error };

  const packaging = parseValidatedCost(
    payload.packagingCostPerGaz,
    'Packaging / Handling cost per Gaz',
    existing?.packagingCostPerGaz ?? 0
  );
  if (!packaging.ok) return { ok: false, error: packaging.error };

  const other = parseValidatedCost(
    payload.otherCostPerGaz,
    'Other cost per Gaz',
    existing?.otherCostPerGaz ?? 0
  );
  if (!other.ok) return { ok: false, error: other.error };

  const totalUnitCostPerGaz = roundMoney(
    buying.value + transport.value + packaging.value + other.value
  );
  const costNotes = sanitizeCostNotes(payload.costNotes, existing?.costNotes ?? '');

  return {
    ok: true,
    fields: {
      buyingCostPerGaz: buying.value,
      transportCostPerGaz: transport.value,
      packagingCostPerGaz: packaging.value,
      otherCostPerGaz: other.value,
      totalUnitCostPerGaz,
      costNotes,
    },
  };
}

export function getProductUnitCostBreakdown(product?: Record<string, any> | null): UnitCostBreakdown & {
  hasConfiguredCost: boolean;
} {
  if (!product) {
    return {
      buying_cost: 0,
      transport_cost: 0,
      packaging_cost: 0,
      other_cost: 0,
      total_unit_cost: 0,
      hasConfiguredCost: false,
    };
  }
  const buying_cost = sanitizeCostNumber(product.buying_cost, 0);
  const transport_cost = sanitizeCostNumber(product.transport_cost, 0);
  const packaging_cost = sanitizeCostNumber(product.packaging_cost, 0);
  const other_cost = sanitizeCostNumber(product.other_cost, 0);
  const summed = roundMoney(buying_cost + transport_cost + packaging_cost + other_cost);
  const explicitTotal = sanitizeCostNumber(product.total_unit_cost, 0);
  const total_unit_cost = summed > 0 ? summed : explicitTotal;
  const hasConfiguredCost = total_unit_cost > 0;
  return {
    buying_cost,
    transport_cost,
    packaging_cost,
    other_cost,
    total_unit_cost,
    hasConfiguredCost,
  };
}

export function getFabricUnitCostBreakdown(fabric?: Record<string, any> | null): {
  buyingCostPerGaz: number;
  transportCostPerGaz: number;
  packagingCostPerGaz: number;
  otherCostPerGaz: number;
  totalUnitCostPerGaz: number;
  hasConfiguredCost: boolean;
} {
  if (!fabric) {
    return {
      buyingCostPerGaz: 0,
      transportCostPerGaz: 0,
      packagingCostPerGaz: 0,
      otherCostPerGaz: 0,
      totalUnitCostPerGaz: 0,
      hasConfiguredCost: false,
    };
  }
  const buyingCostPerGaz = sanitizeCostNumber(fabric.buyingCostPerGaz, 0);
  const transportCostPerGaz = sanitizeCostNumber(fabric.transportCostPerGaz, 0);
  const packagingCostPerGaz = sanitizeCostNumber(fabric.packagingCostPerGaz, 0);
  const otherCostPerGaz = sanitizeCostNumber(fabric.otherCostPerGaz, 0);
  const summed = roundMoney(
    buyingCostPerGaz + transportCostPerGaz + packagingCostPerGaz + otherCostPerGaz
  );
  const explicitTotal = sanitizeCostNumber(fabric.totalUnitCostPerGaz, 0);
  const totalUnitCostPerGaz = summed > 0 ? summed : explicitTotal;
  return {
    buyingCostPerGaz,
    transportCostPerGaz,
    packagingCostPerGaz,
    otherCostPerGaz,
    totalUnitCostPerGaz,
    hasConfiguredCost: totalUnitCostPerGaz > 0,
  };
}

export function buildFabricCostSnapshot(
  fabric: Record<string, any> | null | undefined,
  yardsUsed: number,
  lockedAt = new Date().toISOString()
): FabricCostSnapshot | undefined {
  if (!fabric) return undefined;
  const breakdown = getFabricUnitCostBreakdown(fabric);
  const safeYards = roundMoney(Math.max(0, Number(yardsUsed) || 0));
  const totalFabricCost = roundMoney(breakdown.totalUnitCostPerGaz * safeYards);
  return {
    fabricId: String(fabric.id || ''),
    fabricNameEn: fabric.nameEn ? String(fabric.nameEn) : undefined,
    buyingCostPerGaz: breakdown.buyingCostPerGaz,
    transportCostPerGaz: breakdown.transportCostPerGaz,
    packagingCostPerGaz: breakdown.packagingCostPerGaz,
    otherCostPerGaz: breakdown.otherCostPerGaz,
    totalUnitCostPerGaz: breakdown.totalUnitCostPerGaz,
    yardsUsed: safeYards,
    totalFabricCost,
    lockedAt,
  };
}

export function stripPublicFabricCosts<T extends Record<string, any>>(fabric: T): T {
  if (!fabric || typeof fabric !== 'object') return fabric;
  const {
    buyingCostPerGaz: _b,
    transportCostPerGaz: _t,
    packagingCostPerGaz: _p,
    otherCostPerGaz: _o,
    totalUnitCostPerGaz: _u,
    costNotes: _n,
    ...publicFabric
  } = fabric;
  return publicFabric as T;
}

export function stripPublicProductCosts<T extends Record<string, any>>(product: T): T {
  if (!product || typeof product !== 'object') return product;
  const {
    buying_cost: _b,
    transport_cost: _t,
    packaging_cost: _p,
    other_cost: _o,
    total_unit_cost: _u,
    cost_notes: _n,
    ...publicProduct
  } = product;
  return publicProduct as T;
}

export function stripPublicOrderItemCosts<T extends Record<string, any>>(item: T): T {
  if (!item || typeof item !== 'object') return item;
  const {
    unit_cost: _uc,
    line_cost_total: _lct,
    unit_cost_breakdown: _ucb,
    cost_locked_at: _cla,
    ...publicItem
  } = item;
  return publicItem as T;
}

export function stripPublicOrderCosts<T extends Record<string, any>>(order: T): T {
  if (!order || typeof order !== 'object') return order;
  const {
    total_item_cost: _tic,
    totalItemCost: _ticCamel,
    fabricCostSnapshot: _fcs,
    itemCostBreakdown: _icb,
    ...rest
  } = order;

  if (Array.isArray(rest.items)) {
    return {
      ...rest,
      items: rest.items.map((it: any) => stripPublicOrderItemCosts(it)),
    } as unknown as T;
  }

  return rest as unknown as T;
}
