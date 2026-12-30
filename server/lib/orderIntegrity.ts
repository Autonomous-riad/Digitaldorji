import type { DatabaseSchema } from '../db';
import {
  normalizeStageKey,
  mapReadyMadeStatusToStage,
  mapStageToReadyMadeStatus,
} from '../../src/utils/orderStageMeta';
import { isTerminalStage, PICKUP_LEG_STAGES, DELIVERY_LEG_STAGES } from '../../src/utils/orderTransitions';
import { appendAuditLog } from './audit';
import { roundMoney } from './costAccounting';

export type CanonicalPaymentStatus =
  | 'pending'
  | 'cod_pending'
  | 'advance_verification_pending'
  | 'advance_paid'
  | 'paid'
  | 'cod_collected'
  | 'refunded'
  | 'failed'
  | 'cancelled';

export interface CanonicalOrderState {
  canonicalStage: string;
  readyMadeStatus: string;
  paymentStatus: CanonicalPaymentStatus;
  paymentMethod: string;
  totalAmount: number;
  paidAmount: number;
  dueAmount: number;
  refundAmount: number;
  isCancelled: boolean;
  isReturned: boolean;
  isRefunded: boolean;
  isTerminal: boolean;
  isSettled: boolean;
  isExcludedFromFinancials: boolean;
}

export interface PaymentSnapshot {
  paymentStatus: CanonicalPaymentStatus;
  paidAmount: number;
  dueAmount: number;
  paymentTrxId?: string;
  codCollectedAmount?: number;
  codCollectedAt?: string;
  codCollectedBy?: string;
  capturedAt: string;
  action: string;
}

export interface OrderIntegrityChange {
  orderId: string;
  orderNumber: string;
  recordType: 'bespoke' | 'ready_made' | 'pickup';
  reason: string;
  before: Record<string, any>;
  after: Record<string, any>;
}

export interface OrderIntegrityMigrationReport {
  ranAt: string;
  repairedOrdersCount: number;
  repairedPickupsCount: number;
  changes: OrderIntegrityChange[];
}

function isSettledStatus(status: string): boolean {
  return ['paid', 'cod_collected', 'verified', 'completed'].includes(status.toLowerCase());
}

/**
 * Single authoritative derivation of stage, paymentStatus, paidAmount, and dueAmount
 * for BOTH bespoke orders (`data.orders`) and ready-made/cart orders (`data.ready_made_orders`).
 *
 * Every admin view — Orders list, Order detail, Production, Logistics (Pickups & Delivery),
 * Payments, Dashboard, and Reports — MUST read from this function so views can never diverge.
 */
export function resolveCanonicalOrderState(
  rawOrder: any,
  isReadyMade: boolean = false
): CanonicalOrderState {
  const canonicalStage = isReadyMade
    ? mapReadyMadeStatusToStage(rawOrder?.order_status ?? rawOrder?.currentStage ?? rawOrder?.status)
    : normalizeStageKey(rawOrder?.currentStage ?? rawOrder?.status ?? 'order_placed');

  const readyMadeStatus = mapStageToReadyMadeStatus(canonicalStage);
  const isCancelled = canonicalStage === 'cancelled';
  const isReturned = canonicalStage === 'returned';
  const isTerminal = isTerminalStage(canonicalStage);

  const totalAmount = roundMoney(
    Math.max(0, Number(rawOrder?.grandTotal ?? rawOrder?.total ?? 0) || 0)
  );
  const paymentMethod = String(
    rawOrder?.paymentMethod ?? rawOrder?.payment_method ?? 'cod'
  ).toLowerCase();

  const rawPayStatus = String(
    rawOrder?.paymentStatus ??
      rawOrder?.payment_status ??
      (paymentMethod === 'cod' ? 'cod_pending' : 'pending')
  ).toLowerCase();

  // Prefer explicit paidAmount / advancePaid / advance_paid (finite numeric)
  const rawPaidCandidate =
    rawOrder?.paidAmount !== undefined && rawOrder?.paidAmount !== null
      ? Number(rawOrder.paidAmount)
      : rawOrder?.advancePaid !== undefined && rawOrder?.advancePaid !== null
      ? Number(rawOrder.advancePaid)
      : rawOrder?.advance_paid !== undefined && rawOrder?.advance_paid !== null
      ? Number(rawOrder.advance_paid)
      : 0;
  const clampedRawPaid = Number.isFinite(rawPaidCandidate)
    ? roundMoney(Math.max(0, Math.min(totalAmount, rawPaidCandidate)))
    : 0;

  const refundCandidate = Number(rawOrder?.refundAmount ?? rawOrder?.refund_amount ?? 0);
  const refundAmount = Number.isFinite(refundCandidate)
    ? roundMoney(Math.max(0, refundCandidate))
    : 0;

  let paymentStatus: CanonicalPaymentStatus =
    paymentMethod === 'cod' ? 'cod_pending' : 'pending';
  let paidAmount = 0;
  let dueAmount = totalAmount;
  let isSettled = false;
  let isRefunded = false;

  if (rawPayStatus === 'refunded') {
    paymentStatus = 'refunded';
    paidAmount = 0;
    dueAmount = 0;
    isSettled = false;
    isRefunded = true;
  } else if (isCancelled || isReturned) {
    // Keep track of any money previously paid so admin knows whether a refund is still needed,
    // while setting dueAmount = 0 and marking excluded from active revenue/payment totals.
    paidAmount = isSettledStatus(rawPayStatus)
      ? totalAmount
      : clampedRawPaid;
    dueAmount = 0;
    isSettled = false;
    if (paidAmount > 0) {
      paymentStatus =
        rawPayStatus === 'cod_collected'
          ? 'cod_collected'
          : paidAmount >= totalAmount && totalAmount > 0
          ? 'paid'
          : 'advance_paid';
    } else {
      paymentStatus = 'cancelled';
    }
  } else if (isSettledStatus(rawPayStatus)) {
    paymentStatus =
      rawPayStatus === 'cod_collected' ||
      (paymentMethod === 'cod' && Boolean(rawOrder?.codCollectedAt))
        ? 'cod_collected'
        : 'paid';
    paidAmount = totalAmount;
    dueAmount = 0;
    isSettled = true;
  } else if (rawPayStatus === 'advance_paid') {
    if (clampedRawPaid >= totalAmount && totalAmount > 0) {
      paymentStatus = paymentMethod === 'cod' ? 'cod_collected' : 'paid';
      paidAmount = totalAmount;
      dueAmount = 0;
      isSettled = true;
    } else if (clampedRawPaid > 0) {
      paymentStatus = 'advance_paid';
      paidAmount = clampedRawPaid;
      dueAmount = roundMoney(Math.max(0, totalAmount - paidAmount));
      isSettled = false;
    } else {
      paymentStatus = paymentMethod === 'cod' ? 'cod_pending' : 'pending';
      paidAmount = 0;
      dueAmount = totalAmount;
      isSettled = false;
    }
  } else if (rawPayStatus === 'advance_verification_pending') {
    paymentStatus = 'advance_verification_pending';
    paidAmount = 0;
    dueAmount = totalAmount;
    isSettled = false;
  } else {
    // pending / cod_pending / failed / cancelled-payment-on-active-order
    if (clampedRawPaid >= totalAmount && totalAmount > 0) {
      paymentStatus = paymentMethod === 'cod' ? 'cod_collected' : 'paid';
      paidAmount = totalAmount;
      dueAmount = 0;
      isSettled = true;
    } else if (clampedRawPaid > 0) {
      paymentStatus = 'advance_paid';
      paidAmount = clampedRawPaid;
      dueAmount = roundMoney(Math.max(0, totalAmount - paidAmount));
      isSettled = false;
    } else {
      paymentStatus =
        rawPayStatus === 'failed'
          ? 'failed'
          : paymentMethod === 'cod'
          ? 'cod_pending'
          : 'pending';
      paidAmount = 0;
      dueAmount = totalAmount;
      isSettled = false;
    }
  }

  const isExcludedFromFinancials = isCancelled || isReturned || isRefunded;

  return {
    canonicalStage,
    readyMadeStatus,
    paymentStatus,
    paymentMethod,
    totalAmount,
    paidAmount,
    dueAmount,
    refundAmount,
    isCancelled,
    isReturned,
    isRefunded,
    isTerminal,
    isSettled,
    isExcludedFromFinancials,
  };
}

/**
 * Writes the canonical stage back to ALL mirrored fields of the order record,
 * and synchronizes linked pickups so an order never appears in Pickups and Delivery at once.
 */
export function applyCanonicalStageFields(
  record: any,
  isReadyMade: boolean,
  nextStage: string,
  data?: DatabaseSchema
): string {
  const canonical = normalizeStageKey(nextStage);
  if (isReadyMade) {
    record.order_status = mapStageToReadyMadeStatus(canonical);
    record.currentStage = canonical;
    record.status = canonical;
    record.updated_at = new Date().toISOString();
  } else {
    record.currentStage = canonical;
    record.status = canonical;
    record.updatedAt = new Date().toISOString();
  }

  // If moving to cancelled/returned, zero out due balance cleanly while keeping paidAmount accurate
  if (canonical === 'cancelled' || canonical === 'returned') {
    const resolved = resolveCanonicalOrderState(record, isReadyMade);
    applyCanonicalPaymentFields(record, isReadyMade, {
      paymentStatus: resolved.paymentStatus,
      paidAmount: resolved.paidAmount,
      dueAmount: 0,
    });
  }

  // Keep linked pickup records synchronized so completed/delivery/cancelled orders leave Pickups
  if (data && Array.isArray(data.pickups)) {
    const orderId = record.id;
    const orderNumber = record.orderNumber || record.order_number;
    for (const p of data.pickups) {
      const matches =
        (orderId && (p.orderId === orderId || p.order_id === orderId)) ||
        (orderNumber && (p.orderNumber === orderNumber || p.order_number === orderNumber));
      if (!matches) continue;
      if (canonical === 'cancelled' || canonical === 'returned') {
        p.status = 'cancelled';
      } else if (!PICKUP_LEG_STAGES.has(canonical)) {
        p.status = 'completed';
      } else if (canonical === 'deliveryman_enroute_pickup') {
        p.status = 'in_transit';
      } else if (canonical === 'pickup_scheduled') {
        p.status = 'scheduled';
      }
    }
  }

  return canonical;
}

/**
 * Writes canonical payment state back to ALL mirrored fields of the order record
 * and syncs child tailoring orders when modifying a parent ready-made/cart order.
 */
export function applyCanonicalPaymentFields(
  record: any,
  isReadyMade: boolean,
  update: {
    paymentStatus: CanonicalPaymentStatus;
    paidAmount: number;
    dueAmount: number;
    trxId?: string;
    codCollectedAmount?: number;
    codCollectedAt?: string;
    codCollectedBy?: string;
    clearCodMeta?: boolean;
  },
  data?: DatabaseSchema
): void {
  const paid = roundMoney(Math.max(0, Number(update.paidAmount) || 0));
  const due = roundMoney(Math.max(0, Number(update.dueAmount) || 0));

  if (isReadyMade) {
    // ReadyMadeOrder uses both snake_case and camelCase mirrors
    const rmPayStatus =
      update.paymentStatus === 'cod_collected'
        ? 'cod_collected'
        : update.paymentStatus === 'cod_pending'
        ? 'cod_pending'
        : update.paymentStatus;
    record.payment_status = rmPayStatus;
    record.paymentStatus = update.paymentStatus;
    record.advance_paid = paid;
    record.advancePaid = paid;
    record.paidAmount = paid;
    record.balance_due = due;
    record.balanceDue = due;
    if (update.trxId !== undefined) {
      record.payment_trx_id = update.trxId;
      record.paymentTrxId = update.trxId;
    }
  } else {
    record.paymentStatus = update.paymentStatus;
    record.paidAmount = paid;
    record.advancePaid = paid;
    record.balanceDue = due;
    if (update.trxId !== undefined) {
      record.paymentTrxId = update.trxId;
    }
  }

  if (update.clearCodMeta) {
    delete record.codCollectedAmount;
    delete record.codCollectedAt;
    delete record.codCollectedBy;
  } else {
    if (update.codCollectedAmount !== undefined) record.codCollectedAmount = update.codCollectedAmount;
    if (update.codCollectedAt !== undefined) record.codCollectedAt = update.codCollectedAt;
    if (update.codCollectedBy !== undefined) record.codCollectedBy = update.codCollectedBy;
  }

  // Sync linked child tailoring orders if this is a combined parent cart order
  if (isReadyMade && data && Array.isArray(data.orders) && record.order_number) {
    for (const child of data.orders) {
      if (child.parentCartOrderNumber !== record.order_number) continue;
      const childTotal = roundMoney(Math.max(0, Number(child.grandTotal || 0)));
      if (update.paymentStatus === 'paid' || update.paymentStatus === 'cod_collected') {
        child.paymentStatus = update.paymentStatus;
        child.paidAmount = childTotal;
        child.advancePaid = childTotal;
        child.balanceDue = 0;
        if (update.codCollectedAt) child.codCollectedAt = update.codCollectedAt;
        if (update.codCollectedBy) child.codCollectedBy = update.codCollectedBy;
      } else if (update.paymentStatus === 'refunded') {
        child.paymentStatus = 'refunded';
        child.paidAmount = 0;
        child.advancePaid = 0;
        child.balanceDue = 0;
      } else if (
        update.paymentStatus === 'pending' ||
        update.paymentStatus === 'cod_pending' ||
        update.paymentStatus === 'failed'
      ) {
        child.paymentStatus = update.paymentStatus;
        child.paidAmount = 0;
        child.advancePaid = 0;
        child.balanceDue = childTotal;
        if (update.clearCodMeta) {
          delete child.codCollectedAmount;
          delete child.codCollectedAt;
          delete child.codCollectedBy;
        }
      } else if (update.paymentStatus === 'advance_paid') {
        const parentTotal = Math.max(1, Number(record.total || 1));
        const ratio = Math.min(1, Math.max(0, paid / parentTotal));
        const childPaid = roundMoney(childTotal * ratio);
        child.paymentStatus = 'advance_paid';
        child.paidAmount = childPaid;
        child.advancePaid = childPaid;
        child.balanceDue = roundMoney(Math.max(0, childTotal - childPaid));
      }
    }
  }
}

/**
 * Captures the pre-mutation payment snapshot on an order so "Reverse collection"
 * can faithfully restore the exact previous paymentStatus, paidAmount, and dueAmount.
 */
export function capturePaymentSnapshot(
  record: any,
  isReadyMade: boolean,
  action: string
): PaymentSnapshot {
  const state = resolveCanonicalOrderState(record, isReadyMade);
  const snapshot: PaymentSnapshot = {
    paymentStatus: state.paymentStatus,
    paidAmount: state.paidAmount,
    dueAmount: state.dueAmount,
    paymentTrxId: record.paymentTrxId || record.payment_trx_id || undefined,
    codCollectedAmount: record.codCollectedAmount,
    codCollectedAt: record.codCollectedAt,
    codCollectedBy: record.codCollectedBy,
    capturedAt: new Date().toISOString(),
    action,
  };
  record.lastPaymentSnapshot = snapshot;
  return snapshot;
}

/**
 * Determines whether a pickup record should appear in the active Logistics Pickups view.
 * Guarantees mutual exclusion: an order in Logistics Delivery (`ready`, `out_for_delivery`, `delivered`)
 * or cancelled/returned will NEVER appear in Logistics Pickups.
 */
export function isPickupEligibleForQueue(pickup: any, data: DatabaseSchema): boolean {
  const pickupStatus = String(pickup?.status || '').toLowerCase();
  if (pickupStatus === 'cancelled') return false;

  const orderId = pickup?.orderId || pickup?.order_id;
  const orderNumber = pickup?.orderNumber || pickup?.order_number;

  const linkedBespoke = (data.orders || []).find(
    (o: any) =>
      (orderId && o.id === orderId) || (orderNumber && o.orderNumber === orderNumber)
  );
  if (linkedBespoke) {
    const state = resolveCanonicalOrderState(linkedBespoke, false);
    if (state.isCancelled || state.isReturned) return false;
    if (DELIVERY_LEG_STAGES.has(state.canonicalStage)) return false;
    // Also exclude if already received at workshop and moving through tailoring
    if (!PICKUP_LEG_STAGES.has(state.canonicalStage)) return false;
    return true;
  }

  const linkedRm = (data.ready_made_orders || []).find(
    (ro: any) =>
      (orderId && ro.id === orderId) || (orderNumber && ro.order_number === orderNumber)
  );
  if (linkedRm) {
    const state = resolveCanonicalOrderState(linkedRm, true);
    if (state.isCancelled || state.isReturned) return false;
    if (DELIVERY_LEG_STAGES.has(state.canonicalStage)) return false;
    if (!PICKUP_LEG_STAGES.has(state.canonicalStage)) return false;
    return true;
  }

  // Standalone pickup record without linked order
  return pickupStatus !== 'completed' && pickupStatus !== 'collected';
}

/**
 * Idempotent one-time & on-load integrity reconciliation migration.
 * Repairs duplicated/divergent payment & stage fields across `orders`, `ready_made_orders`,
 * `payments`, and `pickups` so every admin view reads the exact same source of truth.
 */
export function reconcileOrderIntegrity(data: DatabaseSchema): OrderIntegrityMigrationReport {
  const changes: OrderIntegrityChange[] = [];
  const payments = Array.isArray(data.payments) ? data.payments : [];

  const findVerifiedPaymentSum = (orderId: string, orderNumber: string): {
    verifiedSum: number;
    hasCodCollected: boolean;
    latestTrxId?: string;
    latestAt?: string;
  } => {
    let sum = 0;
    let hasCodCollected = false;
    let latestTrxId: string | undefined;
    let latestAt: string | undefined;

    for (const p of payments) {
      const pAny = p as any;
      const pOrderId = pAny.orderId || p.order_id;
      const pOrderNum = pAny.orderNumber || pAny.order_number;
      const matches =
        (orderId && pOrderId === orderId) || (orderNumber && pOrderNum === orderNumber);
      if (!matches) continue;

      const pStatus = String(p.status || '').toLowerCase();
      if (['verified', 'paid', 'cod_collected', 'completed'].includes(pStatus)) {
        const amt = Number(p.amount || 0);
        if (Number.isFinite(amt) && amt > 0) {
          sum += amt;
        }
        if (pStatus === 'cod_collected' || String(pAny.method || pAny.payment_method || '').toLowerCase() === 'cod') {
          hasCodCollected = true;
        }
        if (pAny.trxId || pAny.transaction_id || pAny.tran_id) {
          latestTrxId = pAny.trxId || pAny.transaction_id || pAny.tran_id;
        }
        if (pAny.date || p.created_at) latestAt = pAny.date || p.created_at;
      }
    }
    return {
      verifiedSum: roundMoney(sum),
      hasCodCollected,
      latestTrxId,
      latestAt,
    };
  };

  // 1. Reconcile Ready-Made / Cart orders (`data.ready_made_orders`)
  for (const ro of data.ready_made_orders || []) {
    const roAny = ro as any;
    const total = roundMoney(Math.max(0, Number(ro.total || 0)));
    const before = {
      order_status: ro.order_status,
      currentStage: roAny.currentStage,
      payment_status: ro.payment_status,
      paymentStatus: roAny.paymentStatus,
      advance_paid: ro.advance_paid,
      paidAmount: roAny.paidAmount,
      balance_due: ro.balance_due,
      balanceDue: roAny.balanceDue,
    };

    const resolved = resolveCanonicalOrderState(roAny, true);
    let targetPayStatus = resolved.paymentStatus;
    let targetPaid = resolved.paidAmount;
    let targetDue = resolved.dueAmount;
    let reasonParts: string[] = [];

    // Detect if the latest payment event on this order is a reversal (e.g. cod_paid -> cod_pending)
    const rmHistory: any[] = Array.isArray(roAny.status_history)
      ? roAny.status_history
      : Array.isArray(roAny.statusHistory)
      ? roAny.statusHistory
      : [];
    const paymentEvents = rmHistory.filter((h: any) => {
      const txt = `${h?.eventType || ''} ${h?.stage || ''} ${h?.status || ''} ${h?.note || ''} ${h?.noteEn || ''}`.toLowerCase();
      return /cod_paid|cod_collected|cod_pending|payment_reversed|reversed|reversal|mark.*paid|payment_verified/.test(txt);
    });
    const latestPayEvt = paymentEvents.length > 0 ? paymentEvents[paymentEvents.length - 1] : null;
    const latestPayTxt = latestPayEvt
      ? `${latestPayEvt.eventType || ''} ${latestPayEvt.stage || ''} ${latestPayEvt.status || ''} ${latestPayEvt.note || ''} ${latestPayEvt.noteEn || ''}`.toLowerCase()
      : '';
    const latestEventIsReversal =
      Boolean(latestPayEvt) &&
      (/payment_reversed|revers|cod_paid\s*->\s*cod_pending|cod_collected\s*->\s*cod_pending|undid|undo/.test(latestPayTxt) ||
        latestPayEvt.eventType === 'payment_reversed');

    if (!resolved.isCancelled && !resolved.isReturned && !resolved.isRefunded) {
      if (latestEventIsReversal) {
        if (targetPaid > 0 || ['paid', 'cod_collected', 'cod_paid'].includes(targetPayStatus)) {
          targetPayStatus = String(ro.payment_method || 'cod').toLowerCase() === 'cod' ? 'cod_pending' : 'pending';
          targetPaid = 0;
          targetDue = total;
          reasonParts.push('reconciled back to unpaid after latest payment reversal event');
        }
        // Mark any stale non-reversed payment ledger entries for this order as reversed
        for (const p of payments) {
          const pAny = p as any;
          const pOrderId = pAny.orderId || p.order_id;
          const pOrderNum = pAny.orderNumber || pAny.order_number;
          if ((ro.id && pOrderId === ro.id) || (ro.order_number && pOrderNum === ro.order_number)) {
            const pStatus = String(p.status || '').toLowerCase();
            if (['verified', 'paid', 'cod_collected', 'completed'].includes(pStatus)) {
              p.status = 'reversed';
              pAny.reversedAt = new Date().toISOString();
              pAny.reversalNote = 'Voided during integrity reconciliation to match reversed order timeline.';
            }
          }
        }
      } else {
        // Reconcile against verified non-reversed payment ledger entries if order says unpaid
        const ledger = findVerifiedPaymentSum(ro.id, ro.order_number);
        if (ledger.verifiedSum > targetPaid) {
          const cappedPaid = roundMoney(Math.min(total, ledger.verifiedSum));
          targetPaid = cappedPaid;
          targetDue = roundMoney(Math.max(0, total - cappedPaid));
          targetPayStatus =
            cappedPaid >= total && total > 0
              ? ledger.hasCodCollected
                ? 'cod_collected'
                : 'paid'
              : 'advance_paid';
          reasonParts.push('synced paid/due from verified payment ledger');
        }
      }
    }

    const expectedRmStatus = mapStageToReadyMadeStatus(resolved.canonicalStage);
    if (
      ro.order_status !== expectedRmStatus ||
      roAny.currentStage !== resolved.canonicalStage ||
      roAny.status !== resolved.canonicalStage
    ) {
      reasonParts.push(`aligned stage (${ro.order_status || roAny.currentStage || 'unset'} -> ${resolved.canonicalStage})`);
    }

    if (
      ro.payment_status !== targetPayStatus ||
      roAny.paymentStatus !== targetPayStatus ||
      Number(ro.advance_paid ?? -1) !== targetPaid ||
      Number(roAny.paidAmount ?? -1) !== targetPaid ||
      Number(ro.balance_due ?? -1) !== targetDue ||
      Number(roAny.balanceDue ?? -1) !== targetDue
    ) {
      reasonParts.push(
        `aligned payment fields (status=${targetPayStatus}, paid=${targetPaid}, due=${targetDue})`
      );
    }

    if (reasonParts.length > 0) {
      applyCanonicalStageFields(roAny, true, resolved.canonicalStage);
      applyCanonicalPaymentFields(
        roAny,
        true,
        {
          paymentStatus: targetPayStatus,
          paidAmount: targetPaid,
          dueAmount: targetDue,
        },
        data
      );

      changes.push({
        orderId: ro.id,
        orderNumber: ro.order_number,
        recordType: 'ready_made',
        reason: reasonParts.join('; '),
        before,
        after: {
          order_status: ro.order_status,
          currentStage: roAny.currentStage,
          payment_status: ro.payment_status,
          paymentStatus: roAny.paymentStatus,
          advance_paid: ro.advance_paid,
          paidAmount: roAny.paidAmount,
          balance_due: ro.balance_due,
          balanceDue: roAny.balanceDue,
        },
      });
    }
  }

  // 2. Reconcile Bespoke Tailoring orders (`data.orders`)
  for (const o of data.orders || []) {
    const total = roundMoney(Math.max(0, Number(o.grandTotal ?? o.total ?? 0)));
    const before = {
      currentStage: o.currentStage,
      status: o.status,
      paymentStatus: o.paymentStatus,
      paidAmount: o.paidAmount,
      advancePaid: o.advancePaid,
      balanceDue: o.balanceDue,
    };

    const resolved = resolveCanonicalOrderState(o, false);
    let targetPayStatus = resolved.paymentStatus;
    let targetPaid = resolved.paidAmount;
    let targetDue = resolved.dueAmount;
    const reasonParts: string[] = [];

    if (!resolved.isCancelled && !resolved.isReturned && !resolved.isRefunded) {
      const ledger = findVerifiedPaymentSum(o.id, o.orderNumber);
      if (ledger.verifiedSum > targetPaid) {
        const cappedPaid = roundMoney(Math.min(total, ledger.verifiedSum));
        targetPaid = cappedPaid;
        targetDue = roundMoney(Math.max(0, total - cappedPaid));
        targetPayStatus =
          cappedPaid >= total && total > 0
            ? ledger.hasCodCollected
              ? 'cod_collected'
              : 'paid'
            : 'advance_paid';
        reasonParts.push('synced paid/due from verified payment ledger');
      }
    }

    if (o.currentStage !== resolved.canonicalStage || o.status !== resolved.canonicalStage) {
      reasonParts.push(`aligned stage (${o.currentStage || o.status || 'unset'} -> ${resolved.canonicalStage})`);
    }

    if (
      o.paymentStatus !== targetPayStatus ||
      Number(o.paidAmount ?? -1) !== targetPaid ||
      Number(o.advancePaid ?? -1) !== targetPaid ||
      Number(o.balanceDue ?? -1) !== targetDue
    ) {
      reasonParts.push(
        `aligned payment fields (status=${targetPayStatus}, paid=${targetPaid}, due=${targetDue})`
      );
    }

    if (reasonParts.length > 0) {
      applyCanonicalStageFields(o, false, resolved.canonicalStage);
      applyCanonicalPaymentFields(
        o,
        false,
        {
          paymentStatus: targetPayStatus,
          paidAmount: targetPaid,
          dueAmount: targetDue,
        },
        data
      );

      changes.push({
        orderId: o.id,
        orderNumber: o.orderNumber || o.id,
        recordType: 'bespoke',
        reason: reasonParts.join('; '),
        before,
        after: {
          currentStage: o.currentStage,
          status: o.status,
          paymentStatus: o.paymentStatus,
          paidAmount: o.paidAmount,
          advancePaid: o.advancePaid,
          balanceDue: o.balanceDue,
        },
      });
    }
  }

  // 3. Reconcile Pickups so no order in delivery / workshop / cancelled remains active in Pickups
  let repairedPickupsCount = 0;
  for (const p of data.pickups || []) {
    const orderId = p.orderId || p.order_id;
    const orderNumber = p.orderNumber || p.order_number;
    const linked =
      (data.orders || []).find(
        (o: any) =>
          (orderId && o.id === orderId) || (orderNumber && o.orderNumber === orderNumber)
      ) ||
      (data.ready_made_orders || []).find(
        (ro: any) =>
          (orderId && ro.id === orderId) || (orderNumber && ro.order_number === orderNumber)
      );
    if (!linked) continue;
    const isRm = !('garment' in linked) && 'order_number' in linked;
    const state = resolveCanonicalOrderState(linked, isRm);
    const prevStatus = String(p.status || '').toLowerCase();

    if ((state.isCancelled || state.isReturned) && prevStatus !== 'cancelled') {
      p.status = 'cancelled';
      repairedPickupsCount++;
      changes.push({
        orderId: linked.id,
        orderNumber: orderNumber || linked.id,
        recordType: 'pickup',
        reason: 'marked pickup cancelled for cancelled/returned order',
        before: { pickupStatus: prevStatus, orderStage: state.canonicalStage },
        after: { pickupStatus: 'cancelled', orderStage: state.canonicalStage },
      });
    } else if (
      !PICKUP_LEG_STAGES.has(state.canonicalStage) &&
      !state.isCancelled &&
      !state.isReturned &&
      prevStatus !== 'completed' &&
      prevStatus !== 'collected'
    ) {
      p.status = 'completed';
      repairedPickupsCount++;
      changes.push({
        orderId: linked.id,
        orderNumber: orderNumber || linked.id,
        recordType: 'pickup',
        reason: `closed pickup because order is already at "${state.canonicalStage}"`,
        before: { pickupStatus: prevStatus, orderStage: state.canonicalStage },
        after: { pickupStatus: 'completed', orderStage: state.canonicalStage },
      });
    }
  }

  const repairedOrdersCount = changes.filter((c) => c.recordType !== 'pickup').length;
  const report: OrderIntegrityMigrationReport = {
    ranAt: new Date().toISOString(),
    repairedOrdersCount,
    repairedPickupsCount,
    changes,
  };

  if (changes.length > 0) {
    (data as any).lastIntegrityMigration = report;
    appendAuditLog(data, {
      category: 'order',
      action: 'order_integrity_reconciled',
      targetId: 'integrity_migration',
      targetLabel: `${repairedOrdersCount} orders, ${repairedPickupsCount} pickups`,
      summary: `Reconciled ${repairedOrdersCount} order(s) and ${repairedPickupsCount} pickup(s) to single canonical source of truth.`,
      actorId: 'system',
      actorName: 'System Migration',
      actorRole: 'admin',
      before: { inconsistentRecords: changes.length },
      after: { repairedOrdersCount, repairedPickupsCount },
      meta: { sampleOrders: changes.slice(0, 10).map((c) => c.orderNumber) },
    });
  }

  return report;
}
