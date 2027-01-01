import {
  db,
  restoreBespokeOrderInventory,
  restoreReadyMadeOrderInventory,
} from '../db';
import { phonesMatchStrict } from './security';
import { broadcastServerNotification } from '../routes/realtime';
import { evaluateCustomerCancelEligibility } from '../../src/utils/orderCancelRules';

export interface CustomerCancelResult {
  ok: boolean;
  status: number;
  code?: string;
  error?: string;
  errorBn?: string;
  order?: any;
  isReadyMade?: boolean;
  refundRequired?: boolean;
  refundAmount?: number;
}

/**
 * Cancels every linked child tailoring order, embedded child summary, and open pickup
 * belonging to a cancelled parent Ready-Made / Combined cart order, and restores fabric stock.
 */
export function cascadeCancelChildTailoringOrders(
  data: any,
  parentRmOrder: any,
  actorLabel: string,
  reasonText: string,
  nowIso: string = new Date().toISOString(),
  reasonNoteEn?: string,
  reasonNoteBn?: string
): number {
  const parentOrderNum = String(parentRmOrder?.order_number || '').trim();
  if (!parentOrderNum) return 0;

  const noteEn = reasonNoteEn || reasonText || `Cancelled with parent order #${parentOrderNum}`;
  const noteBn = reasonNoteBn || `মূল অর্ডার #${parentOrderNum}-এর সাথে বাতিল হয়েছে।`;
  let cancelledCount = 0;

  (data.orders || []).forEach((child: any) => {
    const isLinkedChild =
      child?.parentCartOrderNumber === parentOrderNum ||
      String(child?.orderNumber || '').startsWith(`${parentOrderNum}-T`);
    if (isLinkedChild && child.currentStage !== 'cancelled') {
      child.currentStage = 'cancelled';
      child.status = 'cancelled';
      child.logisticsStatus = 'cancelled';
      child.cancelledAt = nowIso;
      child.cancelledBy = actorLabel;
      child.cancelReason = reasonText || `Parent order #${parentOrderNum} cancelled`;
      child.balanceDue = 0;
      if (!Array.isArray(child.statusHistory)) child.statusHistory = [];
      child.statusHistory.push({
        stage: 'cancelled',
        timestamp: nowIso,
        changedBy: actorLabel,
        noteEn: `Cancelled with parent order #${parentOrderNum}. ${noteEn}`,
        noteBn: `মূল অর্ডার #${parentOrderNum}-এর সাথে বাতিল হয়েছে। ${noteBn}`,
      });
      restoreBespokeOrderInventory(data, child, `Cancelled Parent #${parentOrderNum}`);
      cancelledCount += 1;
    }
  });

  if (Array.isArray(parentRmOrder?.childTailoringOrders)) {
    parentRmOrder.childTailoringOrders.forEach((summary: any) => {
      if (summary) {
        summary.currentStage = 'cancelled';
        summary.status = 'cancelled';
      }
    });
  }

  if (Array.isArray(data.pickups)) {
    data.pickups.forEach((p: any) => {
      if (
        (p.orderNumber === parentOrderNum ||
          String(p.orderNumber || '').startsWith(`${parentOrderNum}-T`)) &&
        p.status !== 'completed' &&
        p.status !== 'collected'
      ) {
        p.status = 'cancelled';
      }
    });
  }

  return cancelledCount;
}

/**
 * Shared server-side customer cancellation handler for both:
 *  - Authenticated customers (POST /api/customer/orders/:id/cancel)
 *  - Verified guest lookups (POST /api/orders/track/cancel with orderId + phone)
 */
export function executeCustomerOrderCancellation(params: {
  orderIdOrNumber: string;
  customerUser?: { id: string; name?: string; email?: string; phone?: string } | null;
  guestPhone?: string;
  verifiedByTrackToken?: boolean;
  reason?: string;
}): CustomerCancelResult {
  const cleanRef = String(params.orderIdOrNumber || '').trim();
  if (!cleanRef) {
    return {
      ok: false,
      status: 400,
      code: 'MISSING_ORDER_ID',
      error: 'Order ID or Order Number is required.',
      errorBn: 'অর্ডার আইডি বা অর্ডার নম্বর দেওয়া আবশ্যক।',
    };
  }

  const cleanLower = cleanRef.toLowerCase();
  const dataSnapshot = db.getData();

  const matchedBespoke = (dataSnapshot.orders || []).find(
    (o) =>
      String(o.id || '').toLowerCase() === cleanLower ||
      String(o.orderNumber || '').toLowerCase() === cleanLower
  );

  const matchedRm = !matchedBespoke
    ? (dataSnapshot.ready_made_orders || []).find(
        (ro) =>
          String(ro.id || '').toLowerCase() === cleanLower ||
          String(ro.order_number || '').toLowerCase() === cleanLower
      )
    : undefined;

  if (!matchedBespoke && !matchedRm) {
    return {
      ok: false,
      status: 404,
      code: 'ORDER_NOT_FOUND',
      error: 'No matching order was found.',
      errorBn: 'এই নম্বরের কোনো অর্ডার পাওয়া যায়নি।',
    };
  }

  // 1. Strict ownership verification (accept authenticated owner, signed opaque track token, OR verified guest phone)
  const isOwner = (() => {
    if (params.verifiedByTrackToken) {
      return true;
    }

    if (params.customerUser) {
      const u = params.customerUser;
      const uEmail = (u.email || '').trim().toLowerCase();
      if (matchedBespoke) {
        const oPhone = matchedBespoke.customerPhone || matchedBespoke.pickupAddress?.phone || '';
        const oEmail = (matchedBespoke.customerEmail || '').trim().toLowerCase();
        if (
          matchedBespoke.userId === u.id ||
          phonesMatchStrict(u.phone, oPhone) ||
          Boolean(uEmail && oEmail && uEmail === oEmail)
        ) {
          return true;
        }
      }
      if (matchedRm) {
        const roPhone = matchedRm.customer_phone || '';
        const roEmail = (matchedRm.customer_email || '').trim().toLowerCase();
        if (
          matchedRm.customer_id === u.id ||
          phonesMatchStrict(u.phone, roPhone) ||
          Boolean(uEmail && roEmail && uEmail === roEmail)
        ) {
          return true;
        }
      }
    }

    if (params.guestPhone) {
      if (matchedBespoke) {
        return (
          phonesMatchStrict(params.guestPhone, matchedBespoke.customerPhone) ||
          phonesMatchStrict(params.guestPhone, matchedBespoke.pickupAddress?.phone)
        );
      }
      if (matchedRm) {
        return phonesMatchStrict(params.guestPhone, matchedRm.customer_phone);
      }
    }
    return false;
  })();

  if (!isOwner) {
    return {
      ok: false,
      status: 403,
      code: 'ORDER_OWNERSHIP_FAILED',
      error: 'You do not have permission to cancel this order. Please verify your Order ID and mobile number.',
      errorBn: 'এই অর্ডারটি বাতিল করার অনুমতি নেই। অনুগ্রহ করে অর্ডার নম্বর ও মোবাইল নম্বর যাচাই করুন।',
    };
  }

  // 2. Stage eligibility verification (including child workshop orders for combined cart orders)
  const eligibilityTarget = matchedRm
    ? {
        ...matchedRm,
        isReadyMade: true,
        rawOrderStatus: matchedRm.order_status,
        childTailoringOrders: (dataSnapshot.orders || []).filter(
          (o) => o.parentCartOrderNumber === matchedRm.order_number
        ),
      }
    : matchedBespoke;

  const eligibility = evaluateCustomerCancelEligibility(eligibilityTarget);
  if (!eligibility.canCancel) {
    return {
      ok: false,
      status: 400,
      code: eligibility.reasonCode || 'CANCELLATION_NOT_ALLOWED',
      error: eligibility.messageEn,
      errorBn: eligibility.messageBn,
    };
  }

  const sanitizedReason = String(params.reason || '').trim().slice(0, 240);
  const nowIso = new Date().toISOString();
  const actorLabel = params.customerUser
    ? `Customer (${params.customerUser.name || params.customerUser.id})`
    : 'Customer (Guest)';
  const reasonNoteEn = sanitizedReason
    ? `Cancelled by customer: ${sanitizedReason}`
    : 'Cancelled by customer prior to pickup/cutting/dispatch.';
  const reasonNoteBn = sanitizedReason
    ? `গ্রাহক নিজেই অর্ডার বাতিল করেছেন: ${sanitizedReason}`
    : 'পিকআপ/কাটিং/ডেলিভারির আগে গ্রাহক নিজেই অর্ডার বাতিল করেছেন।';

  let updatedOrder: any = null;
  let refundRequired = false;
  let refundAmount = 0;

  db.mutate((data) => {
    if (matchedBespoke) {
      const target = (data.orders || []).find((o) => o.id === matchedBespoke.id);
      if (!target) return;

      const payStatus = String(target.paymentStatus || '').toLowerCase();
      const paidAmt = Number(target.advancePaid ?? target.paidAmount ?? 0) || 0;
      refundRequired =
        paidAmt > 0 ||
        payStatus === 'paid' ||
        payStatus === 'advance_paid' ||
        payStatus === 'partial_paid';
      refundAmount = paidAmt > 0 ? paidAmt : payStatus === 'paid' ? Number(target.grandTotal || 0) : 0;

      target.currentStage = 'cancelled';
      target.status = 'cancelled';
      target.cancelledAt = nowIso;
      target.cancelledBy = actorLabel;
      target.cancelReason = sanitizedReason || 'Cancelled by customer';
      target.balanceDue = 0;
      if (target.pickup && target.pickup.status !== 'completed' && target.pickup.status !== 'collected') {
        target.pickup.status = 'cancelled';
      }
      if (!Array.isArray(target.statusHistory)) target.statusHistory = [];
      target.statusHistory.push({
        stage: 'cancelled',
        timestamp: nowIso,
        noteEn: reasonNoteEn,
        noteBn: reasonNoteBn,
      });

      // Cancel matching pickup queue record if present
      if (Array.isArray(data.pickups)) {
        data.pickups.forEach((p: any) => {
          if (
            (p.orderId === target.id || p.orderNumber === target.orderNumber) &&
            p.status !== 'completed' &&
            p.status !== 'collected'
          ) {
            p.status = 'cancelled';
          }
        });
      }

      // Restore Shop-Fabric yardage stock if previously deducted
      restoreBespokeOrderInventory(data, target, `Customer Cancelled #${target.orderNumber}`);
      updatedOrder = target;
    } else if (matchedRm) {
      const target: any = (data.ready_made_orders || []).find((ro) => ro.id === matchedRm.id);
      if (!target) return;

      const payStatus = String(target.payment_status || '').toLowerCase();
      const paidAmt = Number(target.advance_paid ?? target.paid_amount ?? 0) || 0;
      refundRequired =
        paidAmt > 0 ||
        payStatus === 'paid' ||
        payStatus === 'advance_paid' ||
        payStatus === 'partial_paid';
      refundAmount = paidAmt > 0 ? paidAmt : payStatus === 'paid' ? Number(target.total || 0) : 0;

      target.order_status = 'Cancelled';
      target.updated_at = nowIso;
      target.cancelled_at = nowIso;
      target.cancelled_by = actorLabel;
      target.cancel_reason = sanitizedReason || 'Cancelled by customer';
      target.balance_due = 0;
      if (!Array.isArray(target.status_history)) target.status_history = [];
      target.status_history.push({
        status: 'Cancelled',
        timestamp: nowIso,
        note: reasonNoteEn,
      });

      // Restore ready-made variant & fabric-only stock
      restoreReadyMadeOrderInventory(data, target, `Customer Cancelled #${target.order_number}`);

      // Cancel every linked child tailoring order, embedded child summary, and open pickup
      cascadeCancelChildTailoringOrders(
        data,
        target,
        actorLabel,
        sanitizedReason || 'Parent order cancelled by customer',
        nowIso,
        reasonNoteEn,
        reasonNoteBn
      );

      updatedOrder = target;
    }
  });

  if (!updatedOrder) {
    return {
      ok: false,
      status: 500,
      code: 'CANCEL_FAILED',
      error: 'Unable to cancel the order right now. Please try again.',
      errorBn: 'এই মুহূর্তে অর্ডারটি বাতিল করা সম্ভব হয়নি। অনুগ্রহ করে আবার চেষ্টা করুন।',
    };
  }

  const orderNum = updatedOrder.orderNumber || updatedOrder.order_number || cleanRef;

  // Broadcast real-time update to customer & admin/staff portals
  try {
    broadcastServerNotification(
      {
        id: 'notif-cancel-' + Date.now().toString(36),
        type: 'order_cancelled',
        orderId: updatedOrder.id,
        orderNumber: orderNum,
        stage: 'cancelled',
        titleEn: `Order #${orderNum} Cancelled`,
        titleBn: `অর্ডার #${orderNum} বাতিল হয়েছে`,
        messageEn: reasonNoteEn,
        messageBn: reasonNoteBn,
        timestamp: nowIso,
      },
      updatedOrder
    );
  } catch {
    // Non-blocking notification broadcast
  }

  return {
    ok: true,
    status: 200,
    order: updatedOrder,
    isReadyMade: Boolean(matchedRm),
    refundRequired,
    refundAmount,
  };
}
