import { normalizeStageKey } from './orderStageMeta';

export const TERMINAL_STAGES = new Set(['delivered', 'cancelled', 'returned']);

const BESPOKE_TRANSITIONS: Record<string, string[]> = {
  order_placed: ['confirmed', 'pickup_scheduled', 'fabric_received_at_shop', 'cutting_in_progress', 'cancelled'],
  confirmed: ['pickup_scheduled', 'fabric_received_at_shop', 'cutting_in_progress', 'cancelled'],
  pickup_scheduled: ['deliveryman_enroute_pickup', 'fabric_received_at_shop', 'cancelled'],
  deliveryman_enroute_pickup: ['fabric_received_at_shop', 'cancelled'],
  fabric_received_at_shop: ['cutting_in_progress', 'cancelled'],
  cutting_in_progress: ['stitching_in_progress', 'cancelled'],
  stitching_in_progress: ['quality_and_ironing', 'cancelled'],
  quality_and_ironing: ['ready', 'stitching_in_progress', 'cancelled'],
  ready: ['out_for_delivery', 'cancelled'],
  out_for_delivery: ['delivered', 'ready', 'returned', 'cancelled'],
  delivered: [],
  cancelled: [],
  returned: [],
};

const READY_MADE_TRANSITIONS: Record<string, string[]> = {
  order_placed: ['confirmed', 'quality_and_ironing', 'ready', 'cancelled'],
  confirmed: ['quality_and_ironing', 'ready', 'cancelled'],
  quality_and_ironing: ['ready', 'cancelled'],
  ready: ['out_for_delivery', 'cancelled'],
  out_for_delivery: ['delivered', 'ready', 'returned', 'cancelled'],
  delivered: [],
  cancelled: [],
  returned: [],
};

export function isTerminalStage(stage: string | undefined | null): boolean {
  const norm = normalizeStageKey(stage);
  return TERMINAL_STAGES.has(norm);
}

export function isCancelledStage(stage: string | undefined | null): boolean {
  const norm = normalizeStageKey(stage);
  return norm === 'cancelled' || norm === 'returned';
}

export function getAllowedNextStages(
  fromStage: string | undefined | null,
  isReadyMade: boolean = false
): string[] {
  const norm = normalizeStageKey(fromStage);
  if (TERMINAL_STAGES.has(norm)) return [];
  const table = isReadyMade ? READY_MADE_TRANSITIONS : BESPOKE_TRANSITIONS;
  return table[norm] ? [...table[norm]] : [];
}

export function canTransitionStage(
  fromStage: string | undefined | null,
  toStage: string | undefined | null,
  isReadyMade: boolean = false
): { allowed: boolean; reason?: string; fromCanonical: string; toCanonical: string } {
  const fromCanonical = normalizeStageKey(fromStage);
  const toCanonical = normalizeStageKey(toStage);

  if (fromCanonical === toCanonical) {
    return { allowed: true, fromCanonical, toCanonical };
  }

  if (TERMINAL_STAGES.has(fromCanonical)) {
    return {
      allowed: false,
      reason: `Order is already in terminal stage "${fromCanonical}" and cannot be changed to "${toCanonical}".`,
      fromCanonical,
      toCanonical,
    };
  }

  const allowedTargets = getAllowedNextStages(fromCanonical, isReadyMade);
  if (!allowedTargets.includes(toCanonical)) {
    return {
      allowed: false,
      reason: `Transition from "${fromCanonical}" to "${toCanonical}" is not allowed (no silent backward skips or invalid jumps).`,
      fromCanonical,
      toCanonical,
    };
  }

  return { allowed: true, fromCanonical, toCanonical };
}

/**
 * COD collection is strictly blocked before the order reaches "out_for_delivery".
 * It is also blocked for cancelled/returned/delivered terminal orders.
 */
export function canCollectCodAtStage(stage: string | undefined | null): boolean {
  const norm = normalizeStageKey(stage);
  return norm === 'out_for_delivery';
}

/**
 * Stages that belong strictly to the Pickup leg (never Delivery).
 */
export const PICKUP_LEG_STAGES = new Set([
  'order_placed',
  'confirmed',
  'pickup_scheduled',
  'deliveryman_enroute_pickup',
]);

/**
 * Stages that belong strictly to the Delivery leg (never Pickups).
 */
export const DELIVERY_LEG_STAGES = new Set([
  'ready',
  'out_for_delivery',
  'delivered',
]);
