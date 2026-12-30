import type { DatabaseSchema } from '../db';
import { resolveCanonicalOrderState } from './orderIntegrity';
import { roundMoney } from './costAccounting';
import { PICKUP_LEG_STAGES } from '../../src/utils/orderTransitions';

/**
 * Shared Asia/Dhaka (UTC+6) calendar date key (YYYY-MM-DD).
 * Used uniformly across Dashboard, Reports, and Orders so "Today" boundaries never drift.
 */
export function toDhakaDateKey(dateInput?: string | Date | null): string {
  const d = dateInput instanceof Date ? dateInput : dateInput ? new Date(dateInput) : new Date();
  if (Number.isNaN(d.getTime())) return '';
  const dhakaMs = d.getTime() + 6 * 60 * 60 * 1000;
  return new Date(dhakaMs).toISOString().split('T')[0];
}

/**
 * Canonical pickup eligibility check — single source of truth used by BOTH
 * `GET /api/admin/pickups` and `computeAdminCounts` so Logistics Pickups queue
 * and every badge/KPI count agree to the exact integer.
 */
export function isPickupEligibleForAdminQueue(pickup: any, data: DatabaseSchema): boolean {
  if (!pickup) return false;
  const pStatus = String(pickup.status || '').toLowerCase();
  if (
    pStatus === 'picked_up' ||
    pStatus === 'fabric_received' ||
    pStatus === 'fabric_received_at_shop' ||
    pStatus === 'completed' ||
    pStatus === 'cancelled' ||
    pStatus === 'canceled'
  ) {
    return false;
  }

  const linkedOrder = (data.orders || []).find(
    (o: any) =>
      o.id === pickup.order_id ||
      o.orderNumber === pickup.order_number ||
      o.id === pickup.orderId ||
      o.orderNumber === pickup.orderNumber
  );

  if (!linkedOrder) {
    // Orphan standalone pickup still open
    return true;
  }

  const canonical = resolveCanonicalOrderState(linkedOrder, false);
  if (canonical.isCancelled || canonical.isReturned || canonical.isRefunded) return false;
  return PICKUP_LEG_STAGES.has(canonical.canonicalStage);
}

/**
 * Canonical Admin Count Definitions — Single Source of Truth
 *
 * Every surface (Dashboard KPIs, Sidebar & Bottom-Nav badges, Orders HubBar tabs,
 * Logistics queues, Production queues, Inquiries, and Reports) reads from this
 * structure so counts never disagree across screens.
 */
export interface CanonicalAdminCounts {
  /** Period date key (YYYY-MM-DD in Asia/Dhaka UTC+6) used for Today metrics. */
  todayDateKey: string;

  /**
   * ALL orders across standalone bespoke (`!parentCartOrderNumber`) + ready-made/cart,
   * including delivered, cancelled, returned, and refunded. Matches `/admin/orders` default list.
   */
  allOrdersCount: number;

  /**
   * Active orders all-time: standalone bespoke + ready-made excluding cancelled, returned, and refunded.
   * Matches Reports "All-Time" active orders count and Customers lifetime active orders.
   */
  activeOrdersCount: number;

  /**
   * Open in-progress orders (live queue): active orders NOT yet delivered
   * (order_placed, confirmed, pickup_scheduled, deliveryman_enroute_pickup,
   * fabric_received_at_shop, cutting_in_progress, stitching_in_progress,
   * quality_and_ironing, ready, out_for_delivery).
   * Used for the Orders sidebar/bottom-nav badge and Dashboard "Open Orders" KPI.
   */
  openOrdersCount: number;

  /** Delivered active orders all-time (excluding cancelled/returned/refunded). */
  deliveredOrdersCount: number;

  /** Cancelled or returned orders all-time. */
  cancelledOrdersCount: number;

  /** Orders with paymentStatus === 'refunded' or refundAmount > 0 all-time. */
  refundedOrdersCount: number;

  /** Active (non-cancelled/non-returned/non-refunded) orders created today (Asia/Dhaka). */
  todayNewOrdersCount: number;

  /** Total active revenue (all-time, excluding cancelled/returned/refunded). */
  totalRevenue: number;

  /** Today's active revenue (Asia/Dhaka, excluding cancelled/returned/refunded). */
  todayRevenue: number;

  /** Today's collected payments (Asia/Dhaka, active orders). */
  todayCollected: number;

  /** Active orders with unpaid/pending/partial balance (excluding cancelled/returned/refunded). */
  pendingPaymentsCount: number;

  /**
   * Pending doorstep fabric/sample pickups eligible for the Logistics Pickups queue.
   * Exact length of `GET /api/admin/pickups`.
   */
  pendingPickupsCount: number;

  /**
   * Bespoke tailoring workshop queue: non-cancelled/non-returned/non-refunded bespoke orders
   * in `fabric_received_at_shop`, `cutting_in_progress`, `stitching_in_progress`, or `quality_and_ironing`.
   * Exact sum of `cuttingQueue + stitchingQueue + qcQueue` in `GET /api/admin/production`.
   */
  ordersInTailoringCount: number;

  /** Active standalone + ready-made orders currently in `ready` stage (awaiting rider/courier dispatch). */
  readyForDeliveryCount: number;

  /** Active standalone + ready-made orders currently in `out_for_delivery` stage (in transit). */
  outForDeliveryCount: number;

  /**
   * Active Delivery queue count (`readyForDeliveryCount + outForDeliveryCount`).
   * Matches Logistics "Delivery" tab count and Dashboard "Delivery Queue" KPI.
   */
  activeDeliveryCount: number;

  /**
   * Combined Logistics queue count (`pendingPickupsCount + activeDeliveryCount`).
   * Matches HubBar "Logistics" tab badge = Pickups + Delivery.
   */
  activeLogisticsCount: number;

  /** Open alteration requests (status not completed/cancelled/rejected). */
  pendingAlterationsCount: number;

  /** Unread / strictly 'new' contact inquiries (matches Inquiries "New" tab). */
  newInquiriesCount: number;

  /** Open contact inquiries ('new' or 'in_progress'). */
  openInquiriesCount?: number;

  /** Total contact inquiries (all statuses). */
  totalInquiriesCount: number;

  /** Low-stock fabrics (`inStock && stockGaz <= lowStockThreshold`). */
  lowStockFabricsCount: number;

  /** Low-stock published ready-made products (`available_stock <= threshold`). */
  lowStockReadyMadeCount: number;

  /** Combined low-stock count (`lowStockFabricsCount + lowStockReadyMadeCount`). */
  totalLowStockCount: number;

  /**
   * Total operational action items for the primary Orders navigation badge:
   * equals `openOrdersCount` so the Orders nav badge strictly reflects open orders in progress.
   */
  ordersNavBadgeCount: number;

  /** Explicit documentation of each metric's scope for transparency / tooltips. */
  definitions: Record<string, string>;
}

const WORKSHOP_STAGES = new Set([
  'fabric_received_at_shop',
  'cutting_in_progress',
  'stitching_in_progress',
  'quality_and_ironing',
]);

export function computeAdminCounts(data: DatabaseSchema): CanonicalAdminCounts {
  const todayDateKey = toDhakaDateKey(new Date());

  const allBespokeRaw = data.orders || [];
  const standaloneBespoke = allBespokeRaw.filter((o: any) => !o.parentCartOrderNumber);
  const rmOrders = data.ready_made_orders || [];

  const unifiedOrders = [
    ...standaloneBespoke.map((o: any) => ({
      isReadyMade: false,
      createdAt: o.createdAt || '',
      canonical: resolveCanonicalOrderState(o, false),
    })),
    ...rmOrders.map((ro: any) => ({
      isReadyMade: true,
      createdAt: ro.created_at || '',
      canonical: resolveCanonicalOrderState(ro, true),
    })),
  ];

  const allOrdersCount = unifiedOrders.length;

  const activeOrders = unifiedOrders.filter((u) => !u.canonical.isExcludedFromFinancials);
  const activeOrdersCount = activeOrders.length;

  const deliveredOrdersCount = activeOrders.filter((u) => u.canonical.canonicalStage === 'delivered').length;
  const openOrdersCount = activeOrders.filter((u) => u.canonical.canonicalStage !== 'delivered').length;

  const refundedOrdersCount = unifiedOrders.filter(
    (u) => u.canonical.isRefunded || u.canonical.refundAmount > 0
  ).length;
  const cancelledOrdersCount = unifiedOrders.filter(
    (u) =>
      (u.canonical.isCancelled || u.canonical.isReturned) &&
      !(u.canonical.isRefunded || u.canonical.refundAmount > 0)
  ).length;

  const todayActiveOrders = activeOrders.filter((u) => toDhakaDateKey(u.createdAt) === todayDateKey);
  const todayNewOrdersCount = todayActiveOrders.length;
  const todayRevenue = roundMoney(todayActiveOrders.reduce((s, u) => s + u.canonical.totalAmount, 0));
  const todayCollected = roundMoney(todayActiveOrders.reduce((s, u) => s + u.canonical.paidAmount, 0));

  const totalRevenue = roundMoney(activeOrders.reduce((s, u) => s + u.canonical.totalAmount, 0));
  const pendingPaymentsCount = activeOrders.filter((u) => !u.canonical.isSettled).length;

  // Pickups queue — identical predicate to GET /api/admin/pickups
  const pendingPickupsCount = (data.pickups || []).filter((p: any) =>
    isPickupEligibleForAdminQueue(p, data)
  ).length;

  // Workshop / Production queue — standalone bespoke only so totals align cleanly with Open Orders & All Orders
  const ordersInTailoringCount = standaloneBespoke.filter((o: any) => {
    const c = resolveCanonicalOrderState(o, false);
    if (c.isCancelled || c.isReturned || c.isRefunded) return false;
    return WORKSHOP_STAGES.has(c.canonicalStage);
  }).length;

  // Delivery queue — standalone bespoke + ready-made (matching GET /api/admin/delivery)
  const readyForDeliveryCount = activeOrders.filter(
    (u) => u.canonical.canonicalStage === 'ready'
  ).length;
  const outForDeliveryCount = activeOrders.filter(
    (u) => u.canonical.canonicalStage === 'out_for_delivery'
  ).length;
  const activeDeliveryCount = readyForDeliveryCount + outForDeliveryCount;
  const activeLogisticsCount = pendingPickupsCount + activeDeliveryCount;

  // Alterations
  const pendingAlterationsCount = (data.alteration_requests || []).filter(
    (a: any) => !['completed', 'closed', 'cancelled', 'rejected'].includes(String(a.status || '').toLowerCase())
  ).length;

  // Inquiries (stored in data.contactInquiries)
  const allInquiries = (data as any).contactInquiries || [];
  const totalInquiriesCount = allInquiries.length;
  const newInquiriesCount = allInquiries.filter((i: any) => {
    return String(i.status || 'new').toLowerCase() === 'new';
  }).length;
  const openInquiriesCount = allInquiries.filter((i: any) => {
    const st = String(i.status || 'new').toLowerCase();
    return st === 'new' || st === 'in_progress';
  }).length;

  // Low stock
  const lowStockFabricsCount = (data.fabrics_catalog || []).filter((f: any) => {
    const stock = typeof f.stockGaz === 'number' ? f.stockGaz : 85;
    const threshold =
      typeof f.lowStockThresholdGaz === 'number'
        ? f.lowStockThresholdGaz
        : typeof f.lowStockThreshold === 'number'
        ? f.lowStockThreshold
        : 15;
    return f.inStock !== false && stock <= threshold;
  }).length;

  const variantsByProduct = new Map<string, any[]>();
  (data.product_variants || []).forEach((v: any) => {
    const list = variantsByProduct.get(v.product_id);
    if (list) list.push(v);
    else variantsByProduct.set(v.product_id, [v]);
  });

  const lowStockReadyMadeCount = (data.ready_made_products || []).filter((p: any) => {
    if (p.status !== 'published') return false;
    const variants = (variantsByProduct.get(p.id) || []).filter((v: any) => v.active !== false);
    const totalAvail = variants.reduce(
      (sum: number, v: any) => sum + Math.max(0, (v.stock_quantity || 0) - (v.reserved_quantity || 0)),
      0
    );
    const threshold = variants.reduce((max: number, v: any) => Math.max(max, v.low_stock_threshold ?? 5), 5);
    return totalAvail <= threshold;
  }).length;

  const totalLowStockCount = lowStockFabricsCount + lowStockReadyMadeCount;

  return {
    todayDateKey,
    allOrdersCount,
    activeOrdersCount,
    openOrdersCount,
    deliveredOrdersCount,
    cancelledOrdersCount,
    refundedOrdersCount,
    todayNewOrdersCount,
    totalRevenue,
    todayRevenue,
    todayCollected,
    pendingPaymentsCount,
    pendingPickupsCount,
    ordersInTailoringCount,
    readyForDeliveryCount,
    outForDeliveryCount,
    activeDeliveryCount,
    activeLogisticsCount,
    pendingAlterationsCount,
    newInquiriesCount,
    openInquiriesCount,
    totalInquiriesCount,
    lowStockFabricsCount,
    lowStockReadyMadeCount,
    totalLowStockCount,
    ordersNavBadgeCount: openOrdersCount,
    definitions: {
      allOrdersCount: 'All standalone bespoke + ready-made orders (all-time, including delivered/cancelled/refunded)',
      activeOrdersCount: 'Active orders (all-time, excluding cancelled/returned/refunded)',
      openOrdersCount: 'Open active orders currently in progress (excluding delivered/cancelled/returned/refunded)',
      todayNewOrdersCount: 'Active orders created today (Asia/Dhaka UTC+6)',
      ordersInTailoringCount: 'Bespoke orders in Cutting, Stitching, or QC workshop queues',
      pendingPickupsCount: 'Open fabric/sample pickups awaiting rider collection',
      activeDeliveryCount: 'Active orders Ready for Delivery + Out for Delivery',
      activeLogisticsCount: 'Pending Pickups + Active Delivery queue (Ready + Out for Delivery)',
    },
  };
}
