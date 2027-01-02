import { Router, Response } from 'express';
import crypto from 'crypto';
import { invalidateCatalogCache, paginateArray, parsePaginationParams } from '../lib/catalogCache';
import { db, restoreBespokeOrderInventory, restoreReadyMadeOrderInventory } from '../db';
import { requireAdmin, requireStaffOrAdmin, AuthenticatedRequest, hashPassword, revokeAllSessionsForUser } from '../auth';
import {
  requirePermission,
  requireAnyPermission,
  requireAdminOrManager,
  requireCapability,
  validateStaffMutation,
  buildUserPermissions,
  getStaffRoleTier,
  hasStaffCapability,
  isWorkshopStaffUser
} from '../lib/permissions';
import { isDeliveryStaffUser } from '../../src/utils/permissions';
import {
  resolveStaffLinkedIdentifiers,
  sanitizeUserForClient,
  isOrderAssignedToTailor,
  isStopAssignedToRider,
  hasAssignedRider,
  shouldRedactOrderContactForUser,
  redactOrderCustomerPii,
  redactStopPii,
  WORKSHOP_TAILOR_ALLOWED_STAGES,
  generateTemporaryPassword
} from '../lib/staffScope';
import { handleAdminLogin } from './auth';
import { broadcastServerNotification } from './realtime';
import { normalizePhoneDigits } from '../lib/security';
import { registerAdminCatalogRoutes } from './admin/catalog';
import { registerAdminMeasurementRoutes } from './admin/measurements';
import { registerAdminOperationsRoutes } from './admin/operations';
import { appendAuditLog } from '../lib/audit';
import { cascadeCancelChildTailoringOrders } from '../lib/orderCancellation';
import {
  calculateHaversineDistanceKm,
  DEFAULT_SHOP_LAT,
  DEFAULT_SHOP_LNG
} from '../../src/utils/geoDistance';
import { renderSmsTemplate } from '../lib/smsTemplates';
import { sanitizeCodAllowedDistricts } from '../../src/utils/codEligibility';
import {
  sanitizeDisabledDistricts,
  sanitizeDisabledThanas,
  sanitizeDisabledLocalZoneIds,
  sanitizeDisabledAreaNotice,
} from '../../src/utils/areaAvailability';
import {
  ADVANCE_RULE_DIVISIONS,
  resolveAdvancePaymentRules,
  sanitizeAdvanceFixedAmount,
  sanitizeAdvanceMode,
  sanitizeShopFabricAdvancePercent,
} from '../../src/utils/shopFabricAdvance';
import {
  sanitizeMapsGlobalLimit,
  sanitizeMapsPerUserLimit,
} from '../lib/mapsQuota';
import {
  getFabricUnitCostBreakdown,
  getProductUnitCostBreakdown,
  roundMoney,
} from '../lib/costAccounting';
import {
  resolveCanonicalOrderState,
  applyCanonicalStageFields,
  applyCanonicalPaymentFields,
  capturePaymentSnapshot,
  isPickupEligibleForQueue,
  reconcileOrderIntegrity,
} from '../lib/orderIntegrity';
import {
  canTransitionStage,
  canCollectCodAtStage,
} from '../../src/utils/orderTransitions';
import {
  normalizeStageKey,
  mapReadyMadeStatusToStage,
} from '../../src/utils/orderStageMeta';
import {
  computeAdminCounts,
  isPickupEligibleForAdminQueue,
} from '../lib/adminCounts';

export const adminRouter = Router();

// Unauthenticated Admin / Shop Master Login Route (POST only, rate-limited at mount)
adminRouter.post('/login', handleAdminLogin);

// GET /api/admin/counts - Single source of truth for all admin badges, tab counts & KPIs
adminRouter.get('/counts', requireStaffOrAdmin, (_req: AuthenticatedRequest, res: Response) => {
  const counts = computeAdminCounts(db.getData());
  res.json({ counts });
});

// Apply requireStaffOrAdmin to ALL protected workshop admin API endpoints
adminRouter.use(requireStaffOrAdmin);

// Pipeline stages helper
const PIPELINE_STAGES = [
  'new',
  'pickup_scheduled',
  'fabric_picked',
  'fabric_received',
  'cutting',
  'sewing',
  'quality_check',
  'ready',
  'out_for_delivery',
  'delivered',
  'cancelled',
  'returned'
];

// Helper to normalized order stage mapping
function normalizeStage(stage: string): string {
  if (!stage) return 'new';
  if (stage === 'cutting_in_progress') return 'cutting';
  if (stage === 'stitching_in_progress') return 'sewing';
  if (stage === 'quality_and_ironing') return 'quality_check';
  if (stage === 'fabric_received_at_shop') return 'fabric_received';
  if (stage === 'deliveryman_enroute_pickup') return 'pickup_scheduled';
  return stage;
}

export function createAdminOrderNotification(order: any, stage: string, note?: string) {
  let titleEn = 'Order Status Update';
  let titleBn = 'অর্ডারের নতুন অগ্রগতি';
  let msgEn = note || `Your order status has been updated to ${stage.replace(/_/g, ' ')}.`;
  let msgBn = note || `আপনার অর্ডারের নতুন অগ্রগতি: ${stage}।`;
  let iconType = 'info';

  const s = (stage || '').toLowerCase();
  if (s === 'fabric_received_at_shop' || s === 'fabric_picked' || s === 'fabric_received') {
    titleEn = 'Fabric Picked Up & Received';
    titleBn = 'কাপড় সংগ্রহ সম্পন্ন ও কারখানায় প্রাপ্ত';
    msgEn = note || `Your fabric for ${order.garment?.nameEn || 'garment'} has been collected and safely checked into the Master Atelier.`;
    msgBn = note || `${order.garment?.nameEn || 'পোশাক'}-এর জন্য আপনার কাপড় সংগ্রহ করা হয়েছে এবং কারখানায় পৌঁছেছে।`;
    iconType = 'fabric_picked';
  } else if (s === 'stitching_in_progress' || s === 'sewing') {
    titleEn = 'Sewing in Progress';
    titleBn = 'সেলাই ও কারিগরির কাজ চলছে';
    msgEn = note || `Senior artisan has started sewing your bespoke ${order.garment?.nameEn || 'garment'}. Precision needlework in progress.`;
    msgBn = note || `আপনার পোশাকের সেলাই মেশিনের কাজ ও সূক্ষ্ম কারিগরি শুরু হয়েছে।`;
    iconType = 'sewing';
  } else if (s === 'confirmed') {
    titleEn = 'Order Confirmed';
    titleBn = 'অর্ডার নিশ্চিত হয়েছে';
    msgEn = note || `Your order ${order.orderNumber || ''} has been confirmed and queued for preparation.`;
    msgBn = note || `আপনার অর্ডার ${order.orderNumber || ''} নিশ্চিত করা হয়েছে এবং প্রস্তুতির তালিকায় যুক্ত হয়েছে।`;
    iconType = 'info';
  } else if (s === 'quality_and_ironing' || s === 'quality_check') {
    titleEn = 'Quality Check & Ironing (QC)';
    titleBn = 'মান যাচাই ও ইস্ত্রি (QC)';
    msgEn = note || `Your bespoke ${order.garment?.nameEn || 'garment'} is undergoing quality check and steam ironing.`;
    msgBn = note || `আপনার পোশাকের মান যাচাই ও স্টিম আয়রন চলছে।`;
    iconType = 'info';
  } else if (s === 'ready' || s === 'ready_for_delivery') {
    titleEn = 'Ready for Delivery';
    titleBn = 'পোশাক তৈরি ও ডেলিভারির জন্য প্রস্তুত';
    msgEn = note || `Your ${order.garment?.nameEn || 'order'} passed quality check and is ready for dispatch.`;
    msgBn = note || `আপনার অর্ডারটির মান যাচাই সম্পন্ন হয়েছে এবং ডেলিভারির জন্য প্রস্তুত।`;
    iconType = 'ready';
  } else if (s === 'cutting_in_progress' || s === 'cutting') {
    titleEn = 'Master Tailor Cutting';
    titleBn = 'মাস্টার কাটিং সম্পন্ন হচ্ছে';
    msgEn = note || `Master tailor has measured and cut fabric pieces to your bespoke sizing.`;
    msgBn = note || `মাস্টার টেইলার আপনার সঠিক মাপে কাপড় কাটিং সম্পন্ন করছেন।`;
    iconType = 'cutting';
  } else if (s === 'out_for_delivery') {
    titleEn = 'Out for Delivery';
    titleBn = 'ডেলিভারি রাইডার রওনা হয়েছেন';
    msgEn = note || `Rider is en route to deliver your bespoke garment to your doorstep.`;
    msgBn = note || `রাইডার আপনার পোশাক নিয়ে আপনার ঠিকানার উদ্দেশ্যে রওনা দিয়েছেন।`;
    iconType = 'delivery';
  } else if (s === 'delivered') {
    titleEn = 'Order Delivered Successfully';
    titleBn = 'পোশাক সফলভাবে ডেলিভারি সম্পন্ন';
    msgEn = note || `Your order has been delivered! Enjoy your 7-day free alteration guarantee.`;
    msgBn = note || `আপনার পোশাক সফলভাবে হস্তান্তর করা হয়েছে! ৭ দিনের ফ্রি অলটারেশন সুবিধা উপভোগ করুন।`;
    iconType = 'delivered';
  } else if (s === 'deliveryman_enroute_pickup') {
    titleEn = 'Rider En Route for Pickup';
    titleBn = 'রাইডার কাপড় সংগ্রহ করতে আসছেন';
    msgEn = note || `Rider is on the way to collect unstitched fabric from your home.`;
    msgBn = note || `রাইডার আপনার বাসা থেকে কাপড় সংগ্রহ করতে রওনা দিয়েছেন।`;
    iconType = 'transit';
  }

  return {
    id: `notif-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
    orderId: order.id,
    orderNumber: order.orderNumber || order.id,
    customerPhone: order.customerPhone || order.pickupAddress?.phone,
    customerEmail: order.customerEmail,
    customerName: order.customerName,
    garmentNameEn: order.garment?.nameEn,
    garmentNameBn: order.garment?.nameBn,
    stage,
    stageTitleEn: titleEn,
    stageTitleBn: titleBn,
    messageEn: msgEn,
    messageBn: msgBn,
    timestamp: new Date().toISOString(),
    read: false,
    iconType,
    riderName: order.assignedDeliveryMan?.name || order.assignedRider,
    tailorName: order.masterTailorName || order.assignedTailor
  };
}

const DHAKA_OFFSET_MS = 6 * 60 * 60 * 1000;
const DHAKA_WEEKDAYS_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DHAKA_WEEKDAYS_BN = ['রবি', 'সোম', 'মঙ্গল', 'বুধ', 'বৃহঃ', 'শুক্র', 'শনি'];

function toDhakaDateKey(input: Date | string | number): string {
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) return '';
  return new Date(d.getTime() + DHAKA_OFFSET_MS).toISOString().split('T')[0];
}

function isCancelledOrRefundedBespoke(o: any): boolean {
  return resolveCanonicalOrderState(o, false).isExcludedFromFinancials;
}

function isCancelledOrRefundedReadyMade(ro: any): boolean {
  return resolveCanonicalOrderState(ro, true).isExcludedFromFinancials;
}

function isPaymentPendingVerification(status: any): boolean {
  const s = String(status || 'pending').toLowerCase();
  return !['paid', 'cod_collected', 'verified', 'completed', 'refunded', 'cancelled'].includes(s);
}

// GET /api/admin/dashboard - Dashboard KPIs, Weekly Revenue Chart, Alerts & Top 5 Garments
adminRouter.get('/dashboard', requirePermission('reports', 'view'), (req: AuthenticatedRequest, res: Response) => {
  const data = db.getData();
  const orders = data.orders || [];
  const rmOrders = data.ready_made_orders || [];
  const canonicalCounts = computeAdminCounts(data);
  const standaloneOrders = orders.filter((o: any) => !o.parentCartOrderNumber);

  const activeStandaloneBespoke = standaloneOrders.filter((o: any) => !isCancelledOrRefundedBespoke(o));
  const activeAllBespoke = orders.filter((o: any) => !isCancelledOrRefundedBespoke(o));
  const activeRM = rmOrders.filter((ro: any) => !isCancelledOrRefundedReadyMade(ro));

  const {
    todayNewOrdersCount,
    todayRevenue,
    pendingPickupsCount,
    ordersInTailoringCount,
    readyForDeliveryCount,
    outForDeliveryCount,
    activeDeliveryCount,
    activeLogisticsCount,
    totalRevenue,
    pendingPaymentsCount,
    lowStockFabricsCount,
    lowStockReadyMadeCount,
    totalLowStockCount,
  } = canonicalCounts;

  // Generate last 7 days revenue in Bangladesh timezone (UTC+6) with bilingual day labels
  const weeklyRevenue = [];
  const nowDhakaMs = Date.now() + DHAKA_OFFSET_MS;
  for (let i = 6; i >= 0; i--) {
    const dShifted = new Date(nowDhakaMs - i * 24 * 60 * 60 * 1000);
    const dateStr = dShifted.toISOString().split('T')[0];
    const weekdayIdx = dShifted.getUTCDay();
    const dayEn = DHAKA_WEEKDAYS_EN[weekdayIdx];
    const dayBn = DHAKA_WEEKDAYS_BN[weekdayIdx];

    const dayBespoke = activeStandaloneBespoke.filter(
      (o: any) => o.createdAt && toDhakaDateKey(o.createdAt) === dateStr
    );
    const dayRM = activeRM.filter(
      (ro: any) => ro.created_at && toDhakaDateKey(ro.created_at) === dateStr
    );
    const dayRev =
      dayBespoke.reduce((sum: number, o: any) => sum + (Number(o.grandTotal ?? o.total) || 0), 0) +
      dayRM.reduce((sum: number, ro: any) => sum + (Number(ro.total) || 0), 0);
    weeklyRevenue.push({
      day: dayEn,
      dayEn,
      dayBn,
      date: dateStr,
      revenue: dayRev,
      ordersCount: dayBespoke.length + dayRM.length
    });
  }

  // Top 5 garments combining active Bespoke & Ready-Made items with bilingual names
  const garmentCounts: Record<
    string,
    { garmentName: string; garmentNameBn: string; orderType: 'bespoke' | 'ready_made'; count: number; revenue: number; image?: string }
  > = {};

  activeAllBespoke.forEach((o: any) => {
    const garmentName = o.garment?.nameEn || 'Bespoke Item';
    const garmentNameBn = o.garment?.nameBn || garmentName;
    const key = `bespoke:${(o.garment?.id || garmentName).toString().toLowerCase()}`;
    const amount = Number(o.grandTotal ?? o.total) || 0;
    if (!garmentCounts[key]) {
      garmentCounts[key] = {
        garmentName,
        garmentNameBn,
        orderType: 'bespoke',
        count: 0,
        revenue: 0,
        image: o.garment?.image
      };
    }
    garmentCounts[key].count += 1;
    garmentCounts[key].revenue += amount;
  });

  activeRM.forEach((ro: any) => {
    const items = Array.isArray(ro.items) ? ro.items : [];
    items.forEach((item: any) => {
      const garmentName = item.product_name_en || 'Ready-Made Clothing';
      const garmentNameBn = item.product_name_bn || garmentName;
      const key = `ready_made:${(item.product_id || garmentName).toString().toLowerCase()}`;
      const qty = Math.max(1, Number(item.quantity) || 1);
      const lineRev =
        Number(item.line_total) ||
        (Number(item.unit_price ?? item.price) || 0) * qty;
      if (!garmentCounts[key]) {
        garmentCounts[key] = {
          garmentName,
          garmentNameBn,
          orderType: 'ready_made',
          count: 0,
          revenue: 0,
          image: item.product_image
        };
      }
      garmentCounts[key].count += qty;
      garmentCounts[key].revenue += lineRev;
    });
  });

  const topGarments = Object.values(garmentCounts)
    .sort((a, b) => b.count - a.count || b.revenue - a.revenue)
    .slice(0, 5);

  // Merge Bespoke & Ready-Made recent orders sorted newest-first using canonical order state
  const bespokeRecent = orders.map((o: any) => {
    const st = resolveCanonicalOrderState(o, false);
    return {
      ...o,
      orderType: o.orderType || (o.fabricDetails?.fabricSource === 'shop_fabric' ? 'fabric_and_tailoring' : 'custom_own_fabric'),
      isReadyMade: false,
      grandTotal: st.totalAmount,
      total: st.totalAmount,
      paidAmount: st.paidAmount,
      advancePaid: st.paidAmount,
      balanceDue: st.dueAmount,
      paymentStatus: st.paymentStatus,
      currentStage: st.canonicalStage,
      status: st.canonicalStage,
      isCancelled: st.isCancelled,
      isTerminal: st.isTerminal,
    };
  });

  const rmRecent = rmOrders.map((ro: any) => {
    const st = resolveCanonicalOrderState(ro, true);
    return {
      id: ro.id,
      orderNumber: ro.order_number,
      orderType: 'ready_made',
      isReadyMade: true,
      customerName: ro.customer_name,
      customerPhone: ro.customer_phone,
      customerEmail: ro.customer_email,
      createdAt: ro.created_at,
      garment: {
        id: ro.items?.[0]?.product_id || 'rm-item',
        nameEn: ro.items?.map((i: any) => `${i.product_name_en} (${i.selected_size} x${i.quantity})`).join(', ') || 'Ready-Made Clothing',
        nameBn: ro.items?.map((i: any) => `${i.product_name_bn || i.product_name_en} (${i.selected_size} x${i.quantity})`).join(', ') || 'রেডিমেড পোশাক',
        image: ro.items?.[0]?.product_image || '/images/ready-made/panjabi-front.jpg'
      },
      grandTotal: st.totalAmount,
      total: st.totalAmount,
      paidAmount: st.paidAmount,
      advancePaid: st.paidAmount,
      balanceDue: st.dueAmount,
      paymentMethod: st.paymentMethod,
      paymentStatus: st.paymentStatus,
      currentStage: st.canonicalStage,
      status: st.canonicalStage,
      isCancelled: st.isCancelled,
      isTerminal: st.isTerminal,
    };
  });

  const recentOrders = [...bespokeRecent, ...rmRecent]
    .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime())
    .slice(0, 5);

  const { pendingAlterationsCount, newInquiriesCount } = canonicalCounts;

  res.json({
    counts: canonicalCounts,
    kpis: {
      todayNewOrdersCount,
      todayDateKey: canonicalCounts.todayDateKey,
      pendingPickupsCount,
      ordersInTailoringCount,
      readyForDeliveryCount,
      outForDeliveryCount,
      activeDeliveryCount,
      activeLogisticsCount,
      todayRevenue,
      todayCollected: canonicalCounts.todayCollected,
      allOrdersCount: canonicalCounts.allOrdersCount,
      activeOrdersCount: canonicalCounts.activeOrdersCount,
      openOrdersCount: canonicalCounts.openOrdersCount,
      deliveredOrdersCount: canonicalCounts.deliveredOrdersCount,
      cancelledOrdersCount: canonicalCounts.cancelledOrdersCount,
      refundedOrdersCount: canonicalCounts.refundedOrdersCount,
      totalOrdersCount: canonicalCounts.activeOrdersCount,
      ordersNavBadgeCount: canonicalCounts.ordersNavBadgeCount,
      totalRevenue,
      pendingPaymentsCount,
      pendingAlterationsCount,
      newInquiriesCount,
      totalInquiriesCount: canonicalCounts.totalInquiriesCount,
      lowStockFabricsCount,
      lowStockReadyMadeCount,
      totalLowStockCount,
      activeStaffCount: (data.staff || []).filter((s: any) => s.active).length,
      totalCustomersCount: (data.users || []).filter((u: any) => u.role === 'customer').length
    },
    weeklyRevenue,
    topGarments,
    recentOrders,
    pendingPickups: (data.pickups || [])
      .filter((p: any) => isPickupEligibleForAdminQueue(p, data))
      .slice(0, 4)
  });
});

const EXPLICIT_TIMELINE_EVENTS = new Set([
  'cod_collected',
  'payment_verified',
  'payment_reversed',
  'refund_issued',
  'staff_assigned',
  'order_note',
]);

function mapBespokeOrderToAdminOrder(o: any) {
  const canonical = resolveCanonicalOrderState(o, false);
  const resolvedType =
    o.orderType ||
    (o.fabricDetails?.fabricSource === 'shop_fabric' ? 'fabric_and_tailoring' : 'custom_own_fabric');
  return {
    ...o,
    orderType: resolvedType,
    isReadyMade: false,
    grandTotal: canonical.totalAmount,
    total: canonical.totalAmount,
    paidAmount: canonical.paidAmount,
    advancePaid: canonical.paidAmount,
    balanceDue: canonical.dueAmount,
    paymentStatus: canonical.paymentStatus,
    paymentMethod: canonical.paymentMethod,
    currentStage: canonical.canonicalStage,
    status: canonical.canonicalStage,
    isCancelled: canonical.isCancelled,
    isTerminal: canonical.isTerminal,
    isSettled: canonical.isSettled,
    canReversePayment:
      !canonical.isCancelled &&
      !canonical.isReturned &&
      !canonical.isRefunded &&
      canonical.paidAmount > 0,
  };
}

function mapReadyMadeOrderToAdminOrder(ro: any) {
  const canonical = resolveCanonicalOrderState(ro, true);

  const normalizedHistory = Array.isArray(ro.status_history)
    ? ro.status_history.map((h: any, idx: number) => {
        const rawEvt = String(h.eventType || h.stage || h.status || '').trim().toLowerCase();
        const mappedEventStage = EXPLICIT_TIMELINE_EVENTS.has(rawEvt)
          ? rawEvt
          : mapReadyMadeStatusToStage(h.stage || h.status || canonical.canonicalStage);
        return {
          id: h.id || `rm-his-${idx}`,
          stage: mappedEventStage,
          eventType: h.eventType || (EXPLICIT_TIMELINE_EVENTS.has(rawEvt) ? rawEvt : undefined),
          timestamp: h.timestamp || ro.created_at,
          changedBy: h.changedBy || h.updatedBy || 'System',
          noteEn: h.noteEn || h.note || '',
          noteBn: h.noteBn || h.note || ''
        };
      })
    : [];

  return {
    id: ro.id,
    orderNumber: ro.order_number,
    orderType: 'ready_made',
    isReadyMade: true,
    customerName: ro.customer_name,
    customerPhone: ro.customer_phone,
    customerEmail: ro.customer_email,
    createdAt: ro.created_at,
    garment: {
      id: ro.items?.[0]?.product_id || 'rm-item',
      nameEn: ro.items?.map((i: any) => `${i.product_name_en} (${i.selected_size} x${i.quantity})`).join(', ') || 'Ready-Made Clothing',
      nameBn: ro.items?.map((i: any) => `${i.product_name_bn || i.product_name_en} (${i.selected_size} x${i.quantity})`).join(', ') || 'রেডিমেড পোশাক',
      image: ro.items?.[0]?.product_image || '/images/ready-made/panjabi-front.jpg'
    },
    readyMadeItems: Array.isArray(ro.items) ? ro.items : [],
    fabricDetails: {
      fabricSource: 'ready_made_garment',
      fabricType: 'Ready-Made Finished Garment',
      colorName: ro.items?.map((i: any) => i.selected_color).filter(Boolean).join(', ') || 'Standard',
      lengthGaz: 0
    },
    pickupAddress: {
      fullName: ro.customer_name,
      phone: ro.customer_phone,
      division: ro.district || 'Bangladesh',
      area: ro.area || ro.district || 'Bangladesh',
      streetAddress: ro.delivery_address
    },
    deliveryAddress: {
      fullName: ro.customer_name,
      phone: ro.customer_phone,
      division: ro.district || 'Bangladesh',
      area: ro.area || ro.district || 'Bangladesh',
      streetAddress: ro.delivery_address
    },
    deliverySameAsPickup: true,
    deliveryMode: ro.deliveryMode || 'nationwide_courier',
    courierName: ro.courierName || '',
    courierTrackingNumber: ro.courierTrackingNumber || ro.trackingNumber || '',
    grandTotal: canonical.totalAmount,
    total: canonical.totalAmount,
    paidAmount: canonical.paidAmount,
    advancePaid: canonical.paidAmount,
    balanceDue: canonical.dueAmount,
    paymentMethod: canonical.paymentMethod,
    paymentStatus: canonical.paymentStatus,
    paymentGateway: ro.payment_gateway || '',
    latestTranId: ro.latest_tran_id || '',
    paymentTrxId: ro.payment_trx_id || ro.latest_tran_id || '',
    paymentRiskLevel: ro.paymentRiskLevel || '0',
    paymentRiskTitle: ro.paymentRiskTitle || '',
    paymentRiskReviewedAt: ro.paymentRiskReviewedAt || '',
    paymentRiskReviewedBy: ro.paymentRiskReviewedBy || '',
    currentStage: canonical.canonicalStage,
    status: canonical.canonicalStage,
    rawOrderStatus: ro.order_status,
    isCancelled: canonical.isCancelled,
    isTerminal: canonical.isTerminal,
    isSettled: canonical.isSettled,
    canReversePayment:
      !canonical.isCancelled &&
      !canonical.isReturned &&
      !canonical.isRefunded &&
      canonical.paidAmount > 0,
    assignedTailor: '',
    assignedRider: ro.assignedRider || '',
    tailorNotes: ro.notes || '',
    proofPhotoUrl: ro.proofPhotoUrl || '',
    statusHistory: normalizedHistory,
    logisticsStatus: ro.logisticsStatus,
    logisticsStatusHistory: ro.logisticsStatusHistory || [],
    codCollectedAmount: Number(ro.codCollectedAmount || 0),
    codCollectedAt: ro.codCollectedAt || '',
    codCollectedBy: ro.codCollectedBy || '',
    refundAmount: ro.refundAmount ?? ro.refundedAmount,
    refundReason: ro.refundReason,
    refundedAt: ro.refundedAt,
    refundRefId: ro.refundRefId || '',
    refundStatus: ro.refundStatus || '',
    refundStatusCheckedAt: ro.refundStatusCheckedAt || '',
    refundChannel: ro.refundChannel || ''
  };
}

// GET /api/admin/orders - Unified table list across all 3 business divisions (Custom Own Fabric, Fabric + Tailoring, Ready-Made)
adminRouter.get('/orders', requirePermission('orders', 'view'), (req: AuthenticatedRequest, res: Response) => {
  const { status, dateRange, paymentStatus, search, orderType } = req.query;
  const data = db.getData();

  const bespokeOrders = (data.orders || []).map((o: any) => mapBespokeOrderToAdminOrder(o));

  const rmOrdersMapped = (data.ready_made_orders || []).map((ro: any) => mapReadyMadeOrderToAdminOrder(ro));

  let orders = [...bespokeOrders, ...rmOrdersMapped].sort(
    (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
  );

  if (orderType && orderType !== 'all') {
    orders = orders.filter(o => o.orderType === orderType);
  }

  if (status && status !== 'all') {
    const targetStage = normalizeStage(String(status));
    orders = orders.filter(o => normalizeStage(o.currentStage || o.status) === targetStage);
  }

  if (paymentStatus && paymentStatus !== 'all') {
    const targetPay = String(paymentStatus).toLowerCase();
    orders = orders.filter(o => {
      const s = String(o.paymentStatus || 'pending').toLowerCase();
      if (targetPay === 'paid') {
        return ['paid', 'cod_collected', 'verified', 'completed'].includes(s);
      }
      if (targetPay === 'pending') {
        return !['paid', 'cod_collected', 'verified', 'completed', 'refunded'].includes(s);
      }
      return s === targetPay;
    });
  }

  if (dateRange && dateRange !== 'all') {
    const now = new Date();
    const todayStr = toDhakaDateKey(now);
    if (dateRange === 'today') {
      orders = orders.filter(o => o.createdAt && toDhakaDateKey(o.createdAt) === todayStr);
    } else if (dateRange === 'week') {
      const weekAgo = new Date(now.getTime() - 7 * 24 * 3600 * 1000);
      orders = orders.filter(o => o.createdAt && new Date(o.createdAt) >= weekAgo);
    } else if (dateRange === 'month') {
      const monthAgo = new Date(now.getTime() - 30 * 24 * 3600 * 1000);
      orders = orders.filter(o => o.createdAt && new Date(o.createdAt) >= monthAgo);
    }
  }

  const isDeliveryActor = req.user?.role === 'staff' && isDeliveryStaffUser(req.user as any);
  const isWorkshopActor = req.user?.role === 'staff' && isWorkshopStaffUser(req.user as any);
  const redactContact = shouldRedactOrderContactForUser(req.user);

  // Delivery riders querying orders list only see orders assigned to themselves
  if (isDeliveryActor) {
    orders = orders.filter(o => isStopAssignedToRider(o, req.user, data));
  }

  if (search && typeof search === 'string') {
    const q = search.trim().toLowerCase();
    orders = orders.filter(o =>
      o.orderNumber?.toLowerCase().includes(q) ||
      o.customerName?.toLowerCase().includes(q) ||
      (!redactContact && o.customerPhone?.toLowerCase().includes(q)) ||
      o.garment?.nameEn?.toLowerCase().includes(q) ||
      o.garment?.nameBn?.toLowerCase().includes(q) ||
      (Array.isArray(o.readyMadeItems) &&
        o.readyMadeItems.some(
          (item: any) =>
            item.product_name_en?.toLowerCase().includes(q) ||
            item.product_name_bn?.toLowerCase().includes(q)
        ))
    );
  }

  const scopedOrders = orders.map(o => {
    const isAssignedToMe = isDeliveryActor
      ? isStopAssignedToRider(o, req.user, data)
      : isWorkshopActor
      ? isOrderAssignedToTailor(o, req.user, data)
      : isOrderAssignedToTailor(o, req.user, data) || isStopAssignedToRider(o, req.user, data);
    const enriched = { ...o, isAssignedToMe };
    // Riders see contact only on their own stops (already filtered above); Workshop/View-Only get PII redacted unless explicitly granted
    if (redactContact && !(isDeliveryActor && isAssignedToMe)) {
      return redactOrderCustomerPii(enriched);
    }
    return enriched;
  });

  const { page, limit } = parsePaginationParams(req.query as Record<string, any>, {
    defaultLimit: 100,
    maxLimit: 100,
  });
  const pagedOrders = paginateArray(scopedOrders, page, limit);
  res.json({ orders: pagedOrders.items, meta: pagedOrders.meta });
});

// GET /api/admin/orders/:id - Order details by ID
adminRouter.get('/orders/:id', requirePermission('orders', 'view'), (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const data = db.getData();
  const isDeliveryActor = req.user?.role === 'staff' && isDeliveryStaffUser(req.user as any);
  const isWorkshopActor = req.user?.role === 'staff' && isWorkshopStaffUser(req.user as any);
  const redactContact = shouldRedactOrderContactForUser(req.user);

  const order = data.orders.find(o => o.id === id || o.orderNumber === id);

  if (!order) {
    const rmOrder = (data.ready_made_orders || []).find(ro => ro.id === id || ro.order_number === id);
    if (rmOrder) {
      const assignedToRider = isStopAssignedToRider(rmOrder, req.user, data);
      if (isDeliveryActor && !assignedToRider) {
        return res.status(403).json({
          error: 'Permission denied: You can only open details for stops assigned to you.',
          code: 'RIDER_STOP_FORBIDDEN'
        });
      }
      const mapped = mapReadyMadeOrderToAdminOrder(rmOrder);
      const deliveryRiders = data.staff.filter(s => s.role === 'Delivery Rider');
      const shouldRedactThis = redactContact && !(isDeliveryActor && assignedToRider);
      const finalOrder = shouldRedactThis
        ? redactOrderCustomerPii({ ...mapped, normalizedStage: normalizeStage(mapped.currentStage), isAssignedToMe: assignedToRider })
        : { ...mapped, normalizedStage: normalizeStage(mapped.currentStage), isAssignedToMe: assignedToRider };
      return res.json({
        order: finalOrder,
        customer: shouldRedactThis
          ? { name: rmOrder.customer_name, phone: '', email: '', contactRedacted: true }
          : {
              name: rmOrder.customer_name,
              phone: rmOrder.customer_phone,
              email: rmOrder.customer_email || 'guest@digitaldorji.com'
            },
        tailors: [],
        deliveryRiders
      });
    }
    return res.status(404).json({ error: 'Order not found' });
  }

  const assignedToRider = isStopAssignedToRider(order, req.user, data);
  const assignedToTailor = isOrderAssignedToTailor(order, req.user, data);
  if (isDeliveryActor && !assignedToRider) {
    return res.status(403).json({
      error: 'Permission denied: You can only open details for stops assigned to you.',
      code: 'RIDER_STOP_FORBIDDEN'
    });
  }

  // Find customer
  const rawCustomer = data.users.find(u => u.id === order.userId || u.phone === order.customerPhone) || {
    name: order.customerName,
    phone: order.customerPhone,
    email: order.customerEmail || 'guest@digitaldorji.com'
  };

  // Tailors & Delivery staff lists
  const tailors = data.staff.filter(s => s.role === 'Master Tailor' || s.role === 'Cutting Master' || s.role === 'Artisan Stitcher');
  const deliveryRiders = data.staff.filter(s => s.role === 'Delivery Rider');

  const mappedBespoke = mapBespokeOrderToAdminOrder(order);
  const isAssignedToMe = isDeliveryActor ? assignedToRider : isWorkshopActor ? assignedToTailor : assignedToTailor || assignedToRider;
  const shouldRedactThis = redactContact && !(isDeliveryActor && assignedToRider);
  const baseOrder = {
    ...mappedBespoke,
    normalizedStage: normalizeStage(mappedBespoke.currentStage),
    isAssignedToMe
  };
  const finalOrder = shouldRedactThis ? redactOrderCustomerPii(baseOrder) : baseOrder;
  const finalCustomer = shouldRedactThis
    ? { name: rawCustomer.name || order.customerName, phone: '', email: '', contactRedacted: true }
    : { name: rawCustomer.name, phone: rawCustomer.phone, email: rawCustomer.email };

  res.json({
    order: finalOrder,
    customer: finalCustomer,
    tailors,
    deliveryRiders
  });
});

// PUT /api/admin/orders/:id/status & /api/admin/orders/:id/stage - Update order status pipeline & trigger real-time alert
const handleStatusUpdate = (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const requestedStage = req.body.stage || req.body.status;
  const note = typeof req.body.note === 'string' ? req.body.note.trim().slice(0, 400) : undefined;

  if (!requestedStage) {
    return res.status(400).json({ error: 'Status or stage is required' });
  }

  let updatedOrder: any = null;
  let createdNotif: any = null;
  let transitionError: string | null = null;
  let forbiddenError: { error: string; code: string } | null = null;
  const actorName = req.user?.name || req.user?.email || 'Admin';
  const nowIso = new Date().toISOString();
  const isWorkshopActor = req.user?.role === 'staff' && isWorkshopStaffUser(req.user as any);
  const isDeliveryActor = req.user?.role === 'staff' && isDeliveryStaffUser(req.user as any);

  db.mutate(data => {
    const order = data.orders.find(o => o.id === id || o.orderNumber === id);
    if (order) {
      const beforeState = resolveCanonicalOrderState(order, false);
      const check = canTransitionStage(beforeState.canonicalStage, String(requestedStage), false);
      const nextCanonical = check.toCanonical || normalizeStageKey(String(requestedStage));

      if (isWorkshopActor) {
        if (!isOrderAssignedToTailor(order, req.user, data)) {
          forbiddenError = {
            error: 'Permission denied: Workshop staff can only advance stages on orders assigned to them.',
            code: 'WORKSHOP_OWN_JOBS_ONLY'
          };
          return;
        }
        if (!WORKSHOP_TAILOR_ALLOWED_STAGES.has(nextCanonical)) {
          forbiddenError = {
            error: 'Permission denied: Workshop staff can only move assigned jobs through workshop production stages.',
            code: 'WORKSHOP_STAGE_RESTRICTED'
          };
          return;
        }
      }

      if (isDeliveryActor && !isStopAssignedToRider(order, req.user, data)) {
        forbiddenError = {
          error: 'Permission denied: You can only update stages for stops assigned to you.',
          code: 'RIDER_STOP_FORBIDDEN'
        };
        return;
      }

      if (!check.allowed) {
        transitionError = check.reason || 'Stage transition is not allowed.';
        return;
      }

      if (nextCanonical === beforeState.canonicalStage) {
        updatedOrder = mapBespokeOrderToAdminOrder(order);
        return;
      }

      applyCanonicalStageFields(order, false, nextCanonical, data);
      if (nextCanonical === 'delivered') {
        order.deliveredAt = nowIso;
        order.deliveredBy = actorName;
        order.logisticsStatus = 'delivered';
      } else if (nextCanonical === 'out_for_delivery') {
        order.logisticsStatus = 'on_the_way';
      }

      if (!order.statusHistory) order.statusHistory = [];
      order.statusHistory.push({
        id: 'his-' + Date.now().toString(36),
        stage: nextCanonical,
        timestamp: nowIso,
        changedBy: actorName,
        noteEn: note || `Stage changed: ${beforeState.canonicalStage.replace(/_/g, ' ')} -> ${nextCanonical.replace(/_/g, ' ')}`,
        noteBn: note || `ধাপ পরিবর্তিত হয়েছে: ${nextCanonical}`
      });

      if (nextCanonical === 'cancelled') {
        restoreBespokeOrderInventory(data, order, note || 'Order Cancelled by Admin');
      }

      appendAuditLog(data, {
        category: 'order',
        action: nextCanonical === 'cancelled' ? 'order_cancelled' : nextCanonical === 'delivered' ? 'order_delivered' : 'order_stage_changed',
        targetId: order.id,
        targetLabel: order.orderNumber || order.id,
        orderNumber: order.orderNumber || order.id,
        summary: `Order ${order.orderNumber || order.id} stage: ${beforeState.canonicalStage} -> ${nextCanonical}${note ? ` (${note})` : ''}`,
        actorId: req.user?.id,
        actorName,
        actorRole: req.user?.role,
        before: { stage: beforeState.canonicalStage, paymentStatus: beforeState.paymentStatus, dueAmount: beforeState.dueAmount },
        after: { stage: nextCanonical, paymentStatus: resolveCanonicalOrderState(order, false).paymentStatus, dueAmount: resolveCanonicalOrderState(order, false).dueAmount },
      });

      // Do NOT send a customer "Ready for Delivery" popup when moving to internal QC (quality_and_ironing)
      if (nextCanonical !== 'quality_and_ironing') {
        createdNotif = createAdminOrderNotification(order, nextCanonical, note);
        if (!data.notifications) data.notifications = [];
        const renderedSms = renderSmsTemplate(data.settings, nextCanonical, {
          customerName: order.customerName,
          orderNumber: order.orderNumber,
          amount: order.grandTotal || order.total || 0,
        });
        data.notifications.unshift({
          id: createdNotif.id,
          order_id: order.id,
          order_number: order.orderNumber,
          channel: 'realtime_and_sms',
          recipient: order.customerPhone || 'N/A',
          template: renderedSms,
          status: 'delivered',
          sent_at: nowIso,
          notification: createdNotif
        });
      }

      updatedOrder = mapBespokeOrderToAdminOrder(order);
    } else {
      const rmOrder = (data.ready_made_orders || []).find(ro => ro.id === id || ro.order_number === id);
      if (rmOrder) {
        if (isWorkshopActor) {
          forbiddenError = {
            error: 'Permission denied: Workshop staff cannot modify ready-made order stages.',
            code: 'WORKSHOP_OWN_JOBS_ONLY'
          };
          return;
        }
        if (isDeliveryActor && !isStopAssignedToRider(rmOrder, req.user, data)) {
          forbiddenError = {
            error: 'Permission denied: You can only update stages for stops assigned to you.',
            code: 'RIDER_STOP_FORBIDDEN'
          };
          return;
        }
        const beforeState = resolveCanonicalOrderState(rmOrder, true);
        const check = canTransitionStage(beforeState.canonicalStage, String(requestedStage), true);
        if (!check.allowed) {
          transitionError = check.reason || 'Stage transition is not allowed.';
          return;
        }
        const nextCanonical = check.toCanonical;
        if (nextCanonical === beforeState.canonicalStage) {
          updatedOrder = mapReadyMadeOrderToAdminOrder(rmOrder);
          return;
        }

        applyCanonicalStageFields(rmOrder, true, nextCanonical, data);
        if (nextCanonical === 'delivered') {
          (rmOrder as any).deliveredAt = nowIso;
          (rmOrder as any).deliveredBy = actorName;
          (rmOrder as any).logisticsStatus = 'delivered';
        } else if (nextCanonical === 'out_for_delivery') {
          (rmOrder as any).logisticsStatus = 'on_the_way';
        }

        if (!Array.isArray(rmOrder.status_history)) rmOrder.status_history = [];
        rmOrder.status_history.push({
          status: rmOrder.order_status,
          stage: nextCanonical,
          timestamp: nowIso,
          changedBy: actorName,
          note: note || `Stage changed: ${beforeState.canonicalStage} -> ${nextCanonical}`
        } as any);

        if (nextCanonical === 'cancelled') {
          restoreReadyMadeOrderInventory(data, rmOrder, note || 'Order Cancelled by Admin');
          cascadeCancelChildTailoringOrders(
            data,
            rmOrder,
            actorName,
            note || `Order cancelled by ${actorName}`,
            nowIso
          );
        }

        const afterState = resolveCanonicalOrderState(rmOrder, true);
        appendAuditLog(data, {
          category: 'order',
          action: nextCanonical === 'cancelled' ? 'order_cancelled' : nextCanonical === 'delivered' ? 'order_delivered' : 'order_stage_changed',
          targetId: rmOrder.id,
          targetLabel: rmOrder.order_number,
          orderNumber: rmOrder.order_number,
          summary: `Order ${rmOrder.order_number} stage: ${beforeState.canonicalStage} -> ${nextCanonical}${note ? ` (${note})` : ''}`,
          actorId: req.user?.id,
          actorName,
          actorRole: req.user?.role,
          before: { stage: beforeState.canonicalStage, paymentStatus: beforeState.paymentStatus, dueAmount: beforeState.dueAmount },
          after: { stage: afterState.canonicalStage, paymentStatus: afterState.paymentStatus, dueAmount: afterState.dueAmount },
        });

        updatedOrder = mapReadyMadeOrderToAdminOrder(rmOrder);
        if (nextCanonical !== 'quality_and_ironing') {
          createdNotif = createAdminOrderNotification(
            updatedOrder,
            nextCanonical,
            note || `Order status updated to ${rmOrder.order_status}`
          );
        }
      }
    }
  });

  if (forbiddenError) {
    return res.status(403).json(forbiddenError);
  }

  if (transitionError) {
    return res.status(400).json({ error: transitionError, code: 'INVALID_STAGE_TRANSITION' });
  }

  if (!updatedOrder) {
    return res.status(404).json({ error: 'Order not found' });
  }

  if (createdNotif) {
    broadcastServerNotification(createdNotif, updatedOrder);
  }

  res.json({ message: 'Order status updated', order: updatedOrder, notification: createdNotif });
};

adminRouter.put('/orders/:id/status', requirePermission('orders', 'edit'), handleStatusUpdate);
adminRouter.put('/orders/:id/stage', requirePermission('orders', 'edit'), handleStatusUpdate);

// PUT /api/admin/orders/:id/assign - Assign tailor or delivery rider (Bespoke + Ready-Made)
adminRouter.put(
  '/orders/:id/assign',
  requireCapability('canAssignStaff', 'ASSIGN_STAFF_FORBIDDEN'),
  (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const { assignedTailor, assignedTailorId, assignedRider, assignedRiderId } = req.body;
  const actorName = req.user?.name || req.user?.email || 'Admin';
  const nowIso = new Date().toISOString();

  let updatedOrder: any = null;
  db.mutate(data => {
    const resolveArtisanIdByName = (nameVal: unknown): string | undefined => {
      const clean = String(nameVal || '').trim().toLowerCase();
      if (!clean) return undefined;
      const found = (data.staff || []).find((s: any) => String(s.name || '').trim().toLowerCase() === clean);
      return found?.id;
    };

    const order = data.orders.find(o => o.id === id || o.orderNumber === id);
    if (order) {
      const before = {
        assignedTailor: order.assignedTailor || '',
        assignedRider: order.assignedRider || '',
      };
      if (assignedTailor !== undefined) {
        order.assignedTailor = assignedTailor;
        order.assignedTailorId = assignedTailorId || resolveArtisanIdByName(assignedTailor) || undefined;
      }
      if (assignedRider !== undefined) {
        order.assignedRider = assignedRider;
        order.assignedRiderId = assignedRiderId || resolveArtisanIdByName(assignedRider) || undefined;
      }
      const after = {
        assignedTailor: order.assignedTailor || '',
        assignedRider: order.assignedRider || '',
      };
      if (before.assignedTailor !== after.assignedTailor || before.assignedRider !== after.assignedRider) {
        if (!Array.isArray(order.statusHistory)) order.statusHistory = [];
        order.statusHistory.push({
          id: 'his-' + Date.now().toString(36),
          stage: 'staff_assigned',
          eventType: 'staff_assigned',
          timestamp: nowIso,
          changedBy: actorName,
          noteEn: `Assignment updated — Tailor: ${after.assignedTailor || 'Unassigned'}, Rider: ${after.assignedRider || 'Unassigned'}`,
          noteBn: `কর্মী নির্ধারিত — টেইলার: ${after.assignedTailor || 'নেই'}, রাইডার: ${after.assignedRider || 'নেই'}`,
        });
        appendAuditLog(data, {
          category: 'order',
          action: 'order_staff_assigned',
          targetId: order.id,
          targetLabel: order.orderNumber || order.id,
          orderNumber: order.orderNumber || order.id,
          summary: `Assignment updated for ${order.orderNumber || order.id}`,
          actorId: req.user?.id,
          actorName,
          actorRole: req.user?.role,
          before,
          after,
        });
      }
      updatedOrder = mapBespokeOrderToAdminOrder(order);
      return;
    }

    const rmOrder = (data.ready_made_orders || []).find(ro => ro.id === id || ro.order_number === id);
    if (rmOrder) {
      const before = { assignedRider: (rmOrder as any).assignedRider || '' };
      if (assignedRider !== undefined) {
        (rmOrder as any).assignedRider = assignedRider;
        (rmOrder as any).assignedRiderId = assignedRiderId || resolveArtisanIdByName(assignedRider) || undefined;
      }
      const after = { assignedRider: (rmOrder as any).assignedRider || '' };
      if (before.assignedRider !== after.assignedRider) {
        if (!Array.isArray(rmOrder.status_history)) rmOrder.status_history = [];
        rmOrder.status_history.push({
          status: 'staff_assigned',
          stage: 'staff_assigned',
          eventType: 'staff_assigned',
          timestamp: nowIso,
          changedBy: actorName,
          note: `Delivery rider assigned: ${after.assignedRider || 'Unassigned'}`,
        } as any);
        appendAuditLog(data, {
          category: 'order',
          action: 'order_staff_assigned',
          targetId: rmOrder.id,
          targetLabel: rmOrder.order_number,
          orderNumber: rmOrder.order_number,
          summary: `Rider updated for ${rmOrder.order_number}: ${before.assignedRider || 'None'} -> ${after.assignedRider || 'None'}`,
          actorId: req.user?.id,
          actorName,
          actorRole: req.user?.role,
          before,
          after,
        });
      }
      rmOrder.updated_at = nowIso;
      updatedOrder = mapReadyMadeOrderToAdminOrder(rmOrder);
    }
  });

  if (!updatedOrder) {
    return res.status(404).json({ error: 'Order not found' });
  }

  res.json({ message: 'Staff assignment updated', order: updatedOrder });
});

// PUT /api/admin/orders/:id/notes - Add internal tailor / order notes (Bespoke + Ready-Made)
adminRouter.put('/orders/:id/notes', requirePermission('orders', 'edit'), (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const { tailorNotes, assignedTailor, assignedRider } = req.body;
  const actorName = req.user?.name || req.user?.email || 'Admin';
  const nowIso = new Date().toISOString();

  if (
    (assignedTailor !== undefined || assignedRider !== undefined) &&
    req.user?.role !== 'admin' &&
    !hasStaffCapability(req.user as any, 'canAssignStaff')
  ) {
    return res.status(403).json({
      error: 'Permission denied: You do not have permission to assign tailors or riders.',
      code: 'ASSIGN_STAFF_FORBIDDEN',
    });
  }

  const isWorkshopActor = req.user?.role === 'staff' && isWorkshopStaffUser(req.user as any);
  const isDeliveryActor = req.user?.role === 'staff' && isDeliveryStaffUser(req.user as any);

  let updatedOrder: any = null;
  let forbiddenError: { error: string; code: string } | null = null;
  db.mutate(data => {
    const order = data.orders.find(o => o.id === id || o.orderNumber === id);
    if (order) {
      if (isWorkshopActor && !isOrderAssignedToTailor(order, req.user, data)) {
        forbiddenError = {
          error: 'Permission denied: Workshop staff can only update notes on orders assigned to them.',
          code: 'WORKSHOP_OWN_JOBS_ONLY',
        };
        return;
      }
      if (isDeliveryActor && !isStopAssignedToRider(order, req.user, data)) {
        forbiddenError = {
          error: 'Permission denied: Riders can only update notes on stops assigned to them.',
          code: 'RIDER_STOP_FORBIDDEN',
        };
        return;
      }
      const before = {
        tailorNotes: order.tailorNotes || '',
        assignedTailor: order.assignedTailor || '',
        assignedRider: order.assignedRider || '',
      };
      if (tailorNotes !== undefined) order.tailorNotes = tailorNotes;
      if (assignedTailor !== undefined) {
        order.assignedTailor = assignedTailor;
        const foundTailor = (data.staff || []).find((s: any) => String(s.name || '').trim().toLowerCase() === String(assignedTailor || '').trim().toLowerCase());
        order.assignedTailorId = foundTailor?.id || undefined;
      }
      if (assignedRider !== undefined) {
        order.assignedRider = assignedRider;
        const foundRider = (data.staff || []).find((s: any) => String(s.name || '').trim().toLowerCase() === String(assignedRider || '').trim().toLowerCase());
        order.assignedRiderId = foundRider?.id || undefined;
      }
      const after = {
        tailorNotes: order.tailorNotes || '',
        assignedTailor: order.assignedTailor || '',
        assignedRider: order.assignedRider || '',
      };
      appendAuditLog(data, {
        category: 'order',
        action: 'order_note_updated',
        targetId: order.id,
        targetLabel: order.orderNumber || order.id,
        orderNumber: order.orderNumber || order.id,
        summary: `Updated workshop note/assignment on ${order.orderNumber || order.id}`,
        actorId: req.user?.id,
        actorName,
        actorRole: req.user?.role,
        before,
        after,
      });
      updatedOrder = mapBespokeOrderToAdminOrder(order);
      return;
    }

    const rmOrder = (data.ready_made_orders || []).find(ro => ro.id === id || ro.order_number === id);
    if (rmOrder) {
      if (isWorkshopActor) {
        forbiddenError = {
          error: 'Permission denied: Workshop staff cannot modify ready-made orders.',
          code: 'WORKSHOP_OWN_JOBS_ONLY',
        };
        return;
      }
      if (isDeliveryActor && !isStopAssignedToRider(rmOrder, req.user, data)) {
        forbiddenError = {
          error: 'Permission denied: Riders can only update notes on stops assigned to them.',
          code: 'RIDER_STOP_FORBIDDEN',
        };
        return;
      }
      const before = {
        notes: rmOrder.notes || '',
        assignedRider: (rmOrder as any).assignedRider || '',
      };
      if (tailorNotes !== undefined) rmOrder.notes = tailorNotes;
      if (assignedRider !== undefined) (rmOrder as any).assignedRider = assignedRider;
      rmOrder.updated_at = nowIso;
      const after = {
        notes: rmOrder.notes || '',
        assignedRider: (rmOrder as any).assignedRider || '',
      };
      appendAuditLog(data, {
        category: 'order',
        action: 'order_note_updated',
        targetId: rmOrder.id,
        targetLabel: rmOrder.order_number,
        orderNumber: rmOrder.order_number,
        summary: `Updated order note on ${rmOrder.order_number}`,
        actorId: req.user?.id,
        actorName,
        actorRole: req.user?.role,
        before,
        after,
      });
      updatedOrder = mapReadyMadeOrderToAdminOrder(rmOrder);
    }
  });

  if (forbiddenError) {
    return res.status(403).json(forbiddenError);
  }

  if (!updatedOrder) {
    return res.status(404).json({ error: 'Order not found' });
  }

  res.json({ message: 'Internal note saved', order: updatedOrder });
});

// PUT /api/admin/orders/:id/proof - Upload fabric photo / delivery proof (Bespoke + Ready-Made)
adminRouter.put('/orders/:id/proof', requirePermission('orders', 'edit'), (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const { fabricPhotoUrl, proofPhotoUrl } = req.body;

  let updatedOrder: any = null;
  db.mutate(data => {
    const order = data.orders.find(o => o.id === id || o.orderNumber === id);
    if (order) {
      if (fabricPhotoUrl) {
        if (!order.fabricDetails) order.fabricDetails = {};
        order.fabricDetails.fabricPhotoUrl = fabricPhotoUrl;
      }
      if (proofPhotoUrl !== undefined) {
        order.proofPhotoUrl = proofPhotoUrl;
      }
      updatedOrder = {
        ...order,
        orderType: order.orderType || (order.fabricDetails?.fabricSource === 'shop_fabric' ? 'fabric_and_tailoring' : 'custom_own_fabric'),
        isReadyMade: false
      };
      return;
    }

    const rmOrder = (data.ready_made_orders || []).find(ro => ro.id === id || ro.order_number === id);
    if (rmOrder) {
      if (proofPhotoUrl !== undefined) {
        (rmOrder as any).proofPhotoUrl = proofPhotoUrl;
      }
      rmOrder.updated_at = new Date().toISOString();
      updatedOrder = mapReadyMadeOrderToAdminOrder(rmOrder);
    }
  });

  if (!updatedOrder) {
    return res.status(404).json({ error: 'Order not found' });
  }

  res.json({ message: 'Proof photo updated', order: updatedOrder });
});

const matchCustomerOrder = (o: any, c: any) => {
  if (o.userId && o.userId === c.id) return true;
  if (o.customer_id && o.customer_id === c.id) return true;
  const cPhone = normalizePhoneDigits(c.phone);
  const oPhone = normalizePhoneDigits(o.customerPhone || o.customer_phone || o.pickupAddress?.phone);
  if (cPhone && oPhone && cPhone === oPhone) return true;
  if (c.email && o.customerEmail && String(o.customerEmail).toLowerCase() === String(c.email).toLowerCase()) return true;
  return false;
};

const isOrderCancelled = (o: any) => {
  const s = String(o.currentStage || o.status || o.order_status || '').toLowerCase();
  return s === 'cancelled' || s === 'returned';
};

// GET /api/admin/customers - Customer list & CRM (combines registered + guest/walk-in customers across bespoke + ready-made orders)
adminRouter.get('/customers', requirePermission('customers', 'view'), (req: AuthenticatedRequest, res: Response) => {
  const data = db.getData();
  // Exclude child bespoke records inside combined cart orders so spend & order count match Reports All-Time active orders
  const bespokeAll = (data.orders || []).filter((o: any) => !o.parentCartOrderNumber);
  const readyMadeAll = data.ready_made_orders || [];
  const savedAll = data.savedMeasurements || [];
  const addressesAll = data.addresses || [];

  const projectMeasurementSummary = (m: any) => ({
    id: m.id,
    profileName: m.profileName || m.garmentName || m.garmentType || 'Saved Profile',
    personName: m.personName || m.customerName || '',
    garmentName: m.garmentName || m.garmentType || '',
    gender: m.gender || 'men',
    fitPreference: m.fitPreference || m.fit || 'regular',
    measurements: m.measurements || {},
    notes: m.notes || '',
  });

  const registeredPhones = new Set<string>();
  const registeredUsers = (data.users || []).filter(u => u.role === 'customer');

  const registeredCustomers = registeredUsers.map(c => {
    const cPhone = normalizePhoneDigits(c.phone);
    if (cPhone) registeredPhones.add(cPhone);
    const bespokeOrders = bespokeAll.filter(o => matchCustomerOrder(o, c));
    const rmOrders = readyMadeAll.filter(ro => matchCustomerOrder(ro, c));

    const activeBespoke = bespokeOrders.filter(o => !resolveCanonicalOrderState(o, false).isExcludedFromFinancials);
    const activeRm = rmOrders.filter(ro => !resolveCanonicalOrderState(ro, true).isExcludedFromFinancials);

    const bespokeSpent = activeBespoke.reduce((sum, o) => sum + resolveCanonicalOrderState(o, false).totalAmount, 0);
    const rmSpent = activeRm.reduce((sum, ro) => sum + resolveCanonicalOrderState(ro, true).totalAmount, 0);
    const totalSpent = roundMoney(bespokeSpent + rmSpent);

    const customerMeasurements = savedAll.filter(
      m =>
        m.userId === c.id ||
        (cPhone && (normalizePhoneDigits(m.phone) === cPhone || normalizePhoneDigits((m as any).customerPhone) === cPhone))
    );
    const customerAddresses = addressesAll.filter(a => a.customer_id === c.id);
    const primarySavedAddr = customerAddresses.find(a => a.is_default) || customerAddresses[0];
    const resolvedAddress =
      c.address ||
      (primarySavedAddr
        ? [primarySavedAddr.street, primarySavedAddr.area, primarySavedAddr.thana, primarySavedAddr.district]
            .filter(Boolean)
            .join(', ')
        : '') ||
      bespokeOrders[0]?.deliveryAddress?.formattedAddress ||
      bespokeOrders[0]?.pickupAddress?.streetAddress ||
      bespokeOrders[0]?.pickupAddress?.street ||
      rmOrders[0]?.delivery_address ||
      (rmOrders[0] as any)?.shipping_address?.street ||
      '';

    const allDates = [
      ...bespokeOrders.map(o => o.createdAt || o.created_at),
      ...rmOrders.map(ro => ro.created_at),
    ]
      .filter(Boolean)
      .sort((a, b) => new Date(b).getTime() - new Date(a).getTime());

    const { password: _, ...safeCustomer } = c;
    return {
      ...safeCustomer,
      isGuest: false,
      address: resolvedAddress || safeCustomer.address || '',
      orderCount: activeBespoke.length + activeRm.length,
      bespokeOrderCount: activeBespoke.length,
      readyMadeOrderCount: activeRm.length,
      totalSpent,
      measurementCount: customerMeasurements.length,
      savedMeasurements: customerMeasurements.map(projectMeasurementSummary),
      lastOrderDate: allDates[0] || c.createdAt
    };
  });

  // Aggregate Guest & Walk-In Customers from Bespoke + Ready-Made orders not linked to a registered account
  const guestBuckets = new Map<
    string,
    {
      phoneDigits: string;
      phone: string;
      name: string;
      email: string;
      address: string;
      sourceChannel: string;
      bespokeOrders: any[];
      rmOrders: any[];
      earliestDate: string;
      latestDate: string;
    }
  >();

  const registerGuestEntry = (
    rawPhone: string,
    name: string,
    email: string,
    address: string,
    sourceChannel: string,
    createdAt: string,
    kind: 'bespoke' | 'rm',
    orderObj: any
  ) => {
    const digits = normalizePhoneDigits(rawPhone);
    if (!digits || registeredPhones.has(digits)) return;
    // Also skip if order belongs to an existing registered user ID
    if (orderObj.userId && registeredUsers.some(u => u.id === orderObj.userId)) return;
    if (orderObj.customer_id && registeredUsers.some(u => u.id === orderObj.customer_id)) return;

    let bucket = guestBuckets.get(digits);
    if (!bucket) {
      bucket = {
        phoneDigits: digits,
        phone: rawPhone || digits,
        name: name || 'Walk-in Customer',
        email: email || '',
        address: address || '',
        sourceChannel: sourceChannel || 'walk_in',
        bespokeOrders: [],
        rmOrders: [],
        earliestDate: createdAt || '',
        latestDate: createdAt || '',
      };
      guestBuckets.set(digits, bucket);
    } else {
      if (name && (!bucket.name || bucket.name === 'Walk-in Customer')) bucket.name = name;
      if (email && !bucket.email) bucket.email = email;
      if (address && !bucket.address) bucket.address = address;
      if (createdAt) {
        if (!bucket.earliestDate || new Date(createdAt).getTime() < new Date(bucket.earliestDate).getTime()) {
          bucket.earliestDate = createdAt;
        }
        if (!bucket.latestDate || new Date(createdAt).getTime() > new Date(bucket.latestDate).getTime()) {
          bucket.latestDate = createdAt;
        }
      }
    }
    if (kind === 'bespoke') bucket.bespokeOrders.push(orderObj);
    else bucket.rmOrders.push(orderObj);
  };

  for (const o of bespokeAll) {
    const rawPhone = String(o.customerPhone || o.pickupAddress?.phone || '').trim();
    const addr =
      o.deliveryAddress?.formattedAddress ||
      o.deliveryAddress?.streetAddress ||
      o.deliveryAddress?.street ||
      o.pickupAddress?.streetAddress ||
      o.pickupAddress?.street ||
      '';
    registerGuestEntry(
      rawPhone,
      String(o.customerName || '').trim(),
      String(o.customerEmail || '').trim(),
      addr,
      String(o.sourceChannel || 'guest'),
      String(o.createdAt || o.created_at || ''),
      'bespoke',
      o
    );
  }

  for (const ro of readyMadeAll as any[]) {
    const rawPhone = String(ro.customer_phone || ro.shipping_address?.phone || '').trim();
    const addr =
      ro.delivery_address ||
      ro.shipping_address?.streetAddress ||
      ro.shipping_address?.street ||
      '';
    registerGuestEntry(
      rawPhone,
      String(ro.customer_name || '').trim(),
      String(ro.customer_email || '').trim(),
      addr,
      String(ro.source_channel || 'guest'),
      String(ro.created_at || ''),
      'rm',
      ro
    );
  }

  const guestCustomers = Array.from(guestBuckets.values()).map((g) => {
    const activeBespoke = g.bespokeOrders.filter((o) => !resolveCanonicalOrderState(o, false).isExcludedFromFinancials);
    const activeRm = g.rmOrders.filter((ro) => !resolveCanonicalOrderState(ro, true).isExcludedFromFinancials);
    const bespokeSpent = activeBespoke.reduce((sum, o) => sum + resolveCanonicalOrderState(o, false).totalAmount, 0);
    const rmSpent = activeRm.reduce((sum, ro) => sum + resolveCanonicalOrderState(ro, true).totalAmount, 0);
    const guestMeasurements = savedAll.filter(
      (m) =>
        normalizePhoneDigits(m.phone) === g.phoneDigits ||
        normalizePhoneDigits((m as any).customerPhone) === g.phoneDigits
    );
    return {
      id: `guest_${g.phoneDigits}`,
      name: g.name,
      phone: g.phone,
      email: g.email || '',
      role: 'customer',
      isGuest: true,
      sourceChannel: g.sourceChannel,
      address: g.address,
      orderCount: activeBespoke.length + activeRm.length,
      bespokeOrderCount: activeBespoke.length,
      readyMadeOrderCount: activeRm.length,
      totalSpent: bespokeSpent + rmSpent,
      measurementCount: guestMeasurements.length,
      savedMeasurements: guestMeasurements.map(projectMeasurementSummary),
      lastOrderDate: g.latestDate || g.earliestDate,
      createdAt: g.earliestDate || g.latestDate,
    };
  });

  const combinedCustomers = [...registeredCustomers, ...guestCustomers];
  const { page, limit } = parsePaginationParams(req.query as Record<string, any>, {
    defaultLimit: 100,
    maxLimit: 100,
  });
  const pagedCustomers = paginateArray(combinedCustomers, page, limit);
  res.json({ customers: pagedCustomers.items, meta: pagedCustomers.meta });
});

// GET /api/admin/customers/:id - Detailed Customer Profile (registered OR guest_<digits> walk-in profile)
adminRouter.get('/customers/:id', requirePermission('customers', 'view'), (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const data = db.getData();
  const isGuestLookup = String(id).startsWith('guest_');
  const rawIdOrPhone = isGuestLookup ? String(id).slice(6) : String(id);
  const idPhone = normalizePhoneDigits(rawIdOrPhone);

  let customer: any = !isGuestLookup
    ? data.users.find(
        u => u.id === id || (idPhone && normalizePhoneDigits(u.phone) === idPhone)
      )
    : null;

  if (!customer && idPhone) {
    // Build virtual Guest/Walk-in customer profile by normalized phone digits
    const matchedBespoke = (data.orders || []).filter(
      (o: any) => normalizePhoneDigits(o.customerPhone || o.pickupAddress?.phone) === idPhone
    );
    const matchedRm = (data.ready_made_orders || []).filter(
      (ro: any) => normalizePhoneDigits(ro.customer_phone || ro.shipping_address?.phone) === idPhone
    );
    const matchedMeas = (data.savedMeasurements || []).filter(
      (m: any) =>
        normalizePhoneDigits(m.phone) === idPhone ||
        normalizePhoneDigits(m.customerPhone) === idPhone
    );
    if (matchedBespoke.length > 0 || matchedRm.length > 0 || matchedMeas.length > 0) {
      const latestBespoke = matchedBespoke[0];
      const latestRm = matchedRm[0] as any;
      const resolvedAddr =
        latestBespoke?.deliveryAddress?.formattedAddress ||
        latestBespoke?.deliveryAddress?.streetAddress ||
        latestBespoke?.deliveryAddress?.street ||
        latestBespoke?.pickupAddress?.streetAddress ||
        latestBespoke?.pickupAddress?.street ||
        latestRm?.delivery_address ||
        latestRm?.shipping_address?.street ||
        '';
      customer = {
        id: `guest_${idPhone}`,
        name:
          latestBespoke?.customerName ||
          latestRm?.customer_name ||
          matchedMeas[0]?.personName ||
          'Walk-in Customer',
        phone:
          latestBespoke?.customerPhone ||
          latestRm?.customer_phone ||
          matchedMeas[0]?.phone ||
          idPhone,
        email: latestBespoke?.customerEmail || latestRm?.customer_email || '',
        address: resolvedAddr,
        isGuest: true,
        sourceChannel: latestBespoke?.sourceChannel || latestRm?.source_channel || 'walk_in',
        createdAt:
          matchedBespoke[matchedBespoke.length - 1]?.createdAt ||
          matchedRm[matchedRm.length - 1]?.created_at ||
          matchedMeas[0]?.createdAt ||
          '',
      };
    }
  }

  if (!customer) {
    return res.status(404).json({ error: 'Customer profile not found' });
  }

  const cPhone = normalizePhoneDigits(customer.phone);
  const bespokeOrders = (data.orders || [])
    .filter(o => matchCustomerOrder(o, customer))
    .map(o => ({
      id: o.id,
      orderNumber: o.orderNumber,
      isReadyMade: false,
      garmentNameEn: o.garment?.nameEn || 'Custom Tailoring',
      garmentNameBn: o.garment?.nameBn || o.garment?.nameEn || 'কাস্টম সেলাই',
      currentStage: o.currentStage || o.status || 'order_placed',
      paymentStatus: o.paymentStatus || 'pending',
      grandTotal: Number(o.grandTotal || o.total || 0),
      createdAt: o.createdAt || o.created_at || ''
    }));

  const readyMadeOrders = (data.ready_made_orders || [])
    .filter(ro => matchCustomerOrder(ro, customer))
    .map(ro => ({
      id: ro.id,
      orderNumber: ro.order_number,
      isReadyMade: true,
      garmentNameEn:
        ro.items?.map((i: any) => `${i.product_name_en} (x${i.quantity})`).join(', ') || 'Ready-Made Clothing',
      garmentNameBn:
        ro.items?.map((i: any) => `${i.product_name_bn || i.product_name_en} (x${i.quantity})`).join(', ') ||
        'রেডিমেড পোশাক',
      currentStage: ro.order_status || 'pending',
      paymentStatus: ro.payment_status || 'pending',
      grandTotal: Number(ro.total || 0),
      createdAt: ro.created_at || ''
    }));

  const orders = [...bespokeOrders, ...readyMadeOrders].sort(
    (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
  );

  const measurements = (data.savedMeasurements || []).filter(
    m =>
      (!customer.isGuest && m.userId === customer.id) ||
      (cPhone && (normalizePhoneDigits(m.phone) === cPhone || normalizePhoneDigits((m as any).customerPhone) === cPhone))
  );
  const addresses = customer.isGuest
    ? []
    : (data.addresses || []).filter(a => a.customer_id === customer.id);

  const activeOrders = orders.filter(o => !isOrderCancelled(o));
  const totalSpent = activeOrders.reduce((sum, o) => sum + Number(o.grandTotal || 0), 0);

  const { password: _, ...safeCustomer } = customer;

  res.json({
    customer: {
      ...safeCustomer,
      isGuest: Boolean(customer.isGuest),
      orderCount: activeOrders.length,
      bespokeOrderCount: bespokeOrders.filter(o => !isOrderCancelled(o)).length,
      readyMadeOrderCount: readyMadeOrders.filter(o => !isOrderCancelled(o)).length,
      totalSpent,
      measurementCount: measurements.length
    },
    orders,
    measurements,
    addresses
  });
});

// ==========================================
// UNIFIED TEAM / ARTISAN SYNC & WORKLOAD HELPERS
// ==========================================
const matchesMemberName = (candidate: unknown, targetLower: string): boolean =>
  Boolean(targetLower) && String(candidate || '').trim().toLowerCase() === targetLower;

function computeMemberWorkload(data: any, memberName: string, memberId?: string) {
  const targetLower = String(memberName || '').trim().toLowerCase();
  const targetId = String(memberId || '').trim();

  let activeOrders = 0;
  let completedOrders = 0;
  let activeReadyMade = 0;
  let completedReadyMade = 0;
  let activePickups = 0;
  let completedPickups = 0;
  let activeAlterations = 0;
  let completedAlterations = 0;

  for (const o of data.orders || []) {
    const stage = String(o.currentStage || o.status || '').toLowerCase();
    if (stage === 'cancelled' || stage === 'returned') continue;
    const isMatched =
      matchesMemberName(o.assignedTailor, targetLower) ||
      matchesMemberName(o.masterTailorName, targetLower) ||
      matchesMemberName(o.assignedInspector, targetLower) ||
      matchesMemberName(o.assignedRider, targetLower) ||
      matchesMemberName(o.assignedDeliveryMan?.name, targetLower);
    if (!isMatched) continue;
    if (stage === 'delivered' || stage === 'completed') {
      completedOrders += 1;
    } else {
      activeOrders += 1;
    }
  }

  for (const ro of data.ready_made_orders || []) {
    const stage = String(ro.status || ro.order_status || '').toLowerCase();
    if (stage === 'cancelled' || stage === 'returned') continue;
    const isMatched = matchesMemberName(ro.assignedRider, targetLower);
    if (!isMatched) continue;
    if (stage === 'delivered' || stage === 'completed') {
      completedReadyMade += 1;
    } else {
      activeReadyMade += 1;
    }
  }

  for (const p of data.pickups || []) {
    const status = String(p.status || '').toLowerCase();
    if (status === 'cancelled') continue;
    const isMatched =
      matchesMemberName(p.assignedRider, targetLower) ||
      matchesMemberName(p.assigned_rider, targetLower) ||
      matchesMemberName(p.assignedStaff, targetLower);
    if (!isMatched) continue;
    if (status === 'collected' || status === 'completed') {
      completedPickups += 1;
    } else {
      activePickups += 1;
    }
  }

  for (const a of data.alteration_requests || []) {
    const status = String(a.status || '').toLowerCase();
    if (status === 'cancelled') continue;
    const isMatched =
      (targetId && String(a.assignedRiderId || '') === targetId) ||
      matchesMemberName(a.assignedRiderName, targetLower);
    if (!isMatched) continue;
    if (status === 'completed' || status === 'closed') {
      completedAlterations += 1;
    } else {
      activeAlterations += 1;
    }
  }

  const activeAssigned = activeOrders + activeReadyMade + activePickups + activeAlterations;
  const totalCompleted = completedOrders + completedReadyMade + completedPickups + completedAlterations;

  return {
    activeAssigned,
    ordersCompleted: totalCompleted,
    assignedOrdersCount: activeAssigned + totalCompleted,
    workloadBreakdown: {
      orders: activeOrders,
      readyMade: activeReadyMade,
      pickups: activePickups,
      alterations: activeAlterations
    }
  };
}

function validateTeamPhone(raw: unknown): { valid: boolean; cleaned: string } {
  const cleaned = String(raw ?? '').trim().slice(0, 30);
  if (!cleaned) return { valid: true, cleaned: '' };
  const digits = cleaned.replace(/\D/g, '');
  const valid = /^[+\d\s\-()]+$/.test(cleaned) && digits.length >= 7 && digits.length <= 15;
  return { valid, cleaned };
}

function cascadeMemberRename(data: any, oldName: string, newName: string, memberId?: string): number {
  const oldClean = String(oldName || '').trim();
  const newClean = String(newName || '').trim();
  if (!oldClean || !newClean || oldClean.toLowerCase() === newClean.toLowerCase()) return 0;

  const oldLower = oldClean.toLowerCase();
  let updatedCount = 0;

  for (const o of data.orders || []) {
    let touched = false;
    if (matchesMemberName(o.assignedTailor, oldLower)) {
      o.assignedTailor = newClean;
      touched = true;
    }
    if (matchesMemberName(o.masterTailorName, oldLower)) {
      o.masterTailorName = newClean;
      touched = true;
    }
    if (matchesMemberName(o.assignedInspector, oldLower)) {
      o.assignedInspector = newClean;
      touched = true;
    }
    if (matchesMemberName(o.assignedRider, oldLower)) {
      o.assignedRider = newClean;
      touched = true;
    }
    if (o.assignedDeliveryMan && matchesMemberName(o.assignedDeliveryMan.name, oldLower)) {
      o.assignedDeliveryMan.name = newClean;
      touched = true;
    }
    if (touched) updatedCount += 1;
  }

  for (const ro of data.ready_made_orders || []) {
    if (matchesMemberName(ro.assignedRider, oldLower)) {
      ro.assignedRider = newClean;
      updatedCount += 1;
    }
  }

  for (const p of data.pickups || []) {
    let touched = false;
    if (matchesMemberName(p.assignedRider, oldLower)) {
      p.assignedRider = newClean;
      touched = true;
    }
    if (matchesMemberName(p.assigned_rider, oldLower)) {
      p.assigned_rider = newClean;
      touched = true;
    }
    if (matchesMemberName(p.assignedStaff, oldLower)) {
      p.assignedStaff = newClean;
      touched = true;
    }
    if (touched) updatedCount += 1;
  }

  for (const a of data.alteration_requests || []) {
    const idMatch = Boolean(memberId && String(a.assignedRiderId || '') === String(memberId));
    if (idMatch || matchesMemberName(a.assignedRiderName, oldLower)) {
      a.assignedRiderName = newClean;
      updatedCount += 1;
    }
  }

  return updatedCount;
}

function isLinkedUserSuspended(data: any, staffMember: { name?: string; phone?: string }): boolean {
  const nameLower = String(staffMember.name || '').trim().toLowerCase();
  const phoneDigits = normalizePhoneDigits(staffMember.phone || '');
  const linked = (data.users || []).find((u: any) => {
    if (u.role !== 'admin' && u.role !== 'staff') return false;
    const sameName = Boolean(nameLower) && String(u.name || '').trim().toLowerCase() === nameLower;
    const samePhone = Boolean(phoneDigits && phoneDigits.length >= 7) && normalizePhoneDigits(u.phone || '') === phoneDigits;
    return sameName || samePhone;
  });
  return Boolean(linked && linked.active === false);
}

function syncLinkedTeamAndArtisanStatus(
  data: any,
  source: 'user' | 'staff',
  matchKeys: { names: string[]; phones: string[] },
  nextActive: boolean,
  nextName?: string
): string[] {
  const nameSet = new Set(matchKeys.names.map(n => String(n || '').trim().toLowerCase()).filter(Boolean));
  const phoneSet = new Set(
    matchKeys.phones
      .map(p => normalizePhoneDigits(p || ''))
      .filter(p => p.length >= 7)
  );
  const revokedUserIds: string[] = [];

  if (source === 'user') {
    for (const s of data.staff || []) {
      const sName = String(s.name || '').trim().toLowerCase();
      const sPhone = normalizePhoneDigits(s.phone || '');
      if ((sName && nameSet.has(sName)) || (sPhone && phoneSet.has(sPhone))) {
        s.active = nextActive;
        if (nextName) s.name = nextName;
      }
    }
  } else {
    for (const u of data.users || []) {
      if (u.role !== 'staff' || u.id === 'usr-admin-01') continue;
      const uName = String(u.name || '').trim().toLowerCase();
      const uPhone = normalizePhoneDigits(u.phone || '');
      if ((uName && nameSet.has(uName)) || (uPhone && phoneSet.has(uPhone))) {
        if (u.active !== nextActive) {
          u.active = nextActive;
          if (!nextActive) revokedUserIds.push(u.id);
        }
        if (nextName) u.name = nextName;
      }
    }
  }

  return revokedUserIds;
}

function getUnifiedActiveRiders(data: any) {
  const seen = new Set<string>();
  const riders: any[] = [];

  for (const s of data.staff || []) {
    if (s.active === false) continue;
    if (isLinkedUserSuspended(data, s)) continue;
    const roleStr = String(s.role || '');
    if (!/rider|delivery|pickup/i.test(roleStr)) continue;
    const cleanName = String(s.name || '').trim();
    if (!cleanName) continue;
    const key = cleanName.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    riders.push({
      id: s.id,
      name: cleanName,
      role: s.role || 'Delivery Rider',
      phone: String(s.phone || ''),
      active: true,
      source: 'staff'
    });
  }

  for (const u of data.users || []) {
    if (u.active === false || u.role !== 'staff') continue;
    if (!isDeliveryStaffUser(u as any)) continue;
    const cleanName = String(u.name || '').trim();
    if (!cleanName) continue;
    const key = cleanName.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    riders.push({
      id: u.id,
      name: cleanName,
      role: u.title || 'Delivery Rider',
      phone: String(u.phone || ''),
      active: true,
      source: 'user',
      userId: u.id
    });
  }

  return riders;
}

function getUnifiedActiveArtisans(data: any) {
  const seen = new Set<string>();
  const artisans: any[] = [];

  for (const s of data.staff || []) {
    if (s.active === false) continue;
    if (isLinkedUserSuspended(data, s)) continue;
    const isArtisanRole =
      s.role === 'Master Tailor' ||
      s.role === 'Cutting Master' ||
      s.role === 'Artisan Stitcher' ||
      s.role === 'Quality Inspector';
    if (!isArtisanRole) continue;
    const cleanName = String(s.name || '').trim();
    if (!cleanName) continue;
    const key = cleanName.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    artisans.push(s);
  }

  for (const u of data.users || []) {
    if (u.active === false || u.role !== 'staff') continue;
    if (isDeliveryStaffUser(u as any)) continue;
    const specialty = u.permissions?.staffSpecialty;
    if (specialty !== 'workshop') continue;
    const cleanName = String(u.name || '').trim();
    if (!cleanName) continue;
    const key = cleanName.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    artisans.push({
      id: u.id,
      name: cleanName,
      role: u.title || 'Workshop Staff',
      phone: String(u.phone || ''),
      experienceYears: 0,
      active: true,
      source: 'user'
    });
  }

  return artisans;
}

function findUnifiedRiderByName(data: any, name: string) {
  const clean = String(name || '').trim().toLowerCase();
  if (!clean) return null;
  const fromStaff = (data.staff || []).find((s: any) => String(s.name || '').trim().toLowerCase() === clean);
  if (fromStaff) return fromStaff;
  const fromUser = (data.users || []).find(
    (u: any) => (u.role === 'staff' || u.role === 'admin') && String(u.name || '').trim().toLowerCase() === clean
  );
  return fromUser || null;
}

// GET /api/admin/staff - Staff & Tailors list with real live workload stats & explicit login link status
adminRouter.get('/staff', requirePermission('staff', 'view'), (req: AuthenticatedRequest, res: Response) => {
  const data = db.getData();
  const teamUsers = (data.users || []).filter(u => u.role === 'admin' || u.role === 'staff');

  const staffList = (data.staff || []).map(s => {
    const explicitUser = teamUsers.find(u => u.linkedArtisanId === s.id);
    const staffNameLower = String(s.name || '').trim().toLowerCase();
    const staffPhoneDigits = normalizePhoneDigits(s.phone || '');

    const fallbackUser = !explicitUser
      ? teamUsers.find(u => {
          if (u.linkedArtisanId) return false;
          const sameName = staffNameLower && String(u.name || '').trim().toLowerCase() === staffNameLower;
          const samePhone = staffPhoneDigits && normalizePhoneDigits(u.phone || '') === staffPhoneDigits;
          return Boolean(sameName || samePhone);
        })
      : undefined;

    const linkedUser = explicitUser || fallbackUser;
    const workload = computeMemberWorkload(data, s.name, linkedUser?.id);

    return {
      ...s,
      assignedOrdersCount: workload.assignedOrdersCount,
      ordersCompleted: workload.ordersCompleted,
      activeAssigned: workload.activeAssigned,
      workloadBreakdown: workload.workloadBreakdown,
      isLinked: Boolean(explicitUser),
      hasLoginAccount: Boolean(linkedUser && linkedUser.active !== false),
      linkedUserId: linkedUser?.id || null,
      linkedUserName: linkedUser?.name || undefined,
      linkedUserEmail: linkedUser?.email || undefined
    };
  });

  res.json({ staff: staffList });
});

const ALLOWED_ARTISAN_ROLES = [
  'Master Tailor',
  'Cutting Master',
  'Artisan Stitcher',
  'Quality Inspector',
  'Delivery Rider'
] as const;
type AllowedArtisanRole = (typeof ALLOWED_ARTISAN_ROLES)[number];

const normalizeArtisanRole = (raw: unknown): AllowedArtisanRole => {
  const trimmed = String(raw || '').trim();
  return (ALLOWED_ARTISAN_ROLES as readonly string[]).includes(trimmed)
    ? (trimmed as AllowedArtisanRole)
    : 'Master Tailor';
};

// POST /api/admin/staff - Add staff
adminRouter.post('/staff', requirePermission('staff', 'create'), (req: AuthenticatedRequest, res: Response) => {
  const { name, role, phone, experienceYears } = req.body;
  if (!name || !role || !phone) {
    return res.status(400).json({ error: 'Name, role, and phone are required' });
  }

  const phoneCheck = validateTeamPhone(phone);
  if (!phoneCheck.valid || !phoneCheck.cleaned) {
    return res.status(400).json({ error: 'Please enter a valid phone number (7 to 15 digits, no letters).' });
  }

  const cleanName = String(name).trim().slice(0, 100);
  const cleanNameLower = cleanName.toLowerCase();
  const cleanPhoneDigits = normalizePhoneDigits(phoneCheck.cleaned);

  const existingStaff = db.getData().staff || [];
  const duplicateArtisan = existingStaff.find(s => {
    const sameName = String(s.name || '').trim().toLowerCase() === cleanNameLower;
    const samePhone =
      cleanPhoneDigits.length >= 7 &&
      normalizePhoneDigits(s.phone || '') === cleanPhoneDigits;
    return sameName || samePhone;
  });
  if (duplicateArtisan) {
    return res.status(409).json({
      error: `An artisan with the same name or phone number already exists ("${duplicateArtisan.name}").`,
      code: 'DUPLICATE_ARTISAN'
    });
  }

  const newStaff = {
    id: 'stf-' + Date.now().toString(36),
    name: cleanName,
    role: normalizeArtisanRole(role),
    phone: phoneCheck.cleaned,
    experienceYears: Math.max(0, Number(experienceYears) || 0),
    assignedOrdersCount: 0,
    active: true
  };

  db.mutate(data => {
    if (!data.staff) data.staff = [];
    data.staff.push(newStaff);
    appendAuditLog(data, {
      category: 'staff',
      action: 'artisan_created',
      targetId: newStaff.id,
      targetLabel: newStaff.name,
      summary: `Added workshop artisan "${newStaff.name}" (${newStaff.role})`,
      actorId: req.user?.id,
      actorName: req.user?.name,
      actorRole: req.user?.role,
      meta: { role: newStaff.role, phone: newStaff.phone }
    });
  });

  res.status(201).json({ message: 'Staff member added', staff: newStaff });
});

// PUT /api/admin/staff/:id - Edit staff
adminRouter.put('/staff/:id', requirePermission('staff', 'edit'), (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const { name, role, phone, active, experienceYears } = req.body;

  if (phone !== undefined) {
    const phoneCheck = validateTeamPhone(phone);
    if (!phoneCheck.valid || !phoneCheck.cleaned) {
      return res.status(400).json({ error: 'Please enter a valid phone number (7 to 15 digits, no letters).' });
    }
  }

  const currentData = db.getData();
  const currentTarget = (currentData.staff || []).find(m => m.id === id);
  if (!currentTarget) {
    return res.status(404).json({ error: 'Staff member not found' });
  }

  const nextName = name !== undefined && String(name).trim() ? String(name).trim().slice(0, 100) : currentTarget.name;
  const nextPhone = phone !== undefined ? String(phone).trim().slice(0, 30) : currentTarget.phone;
  const nextNameLower = nextName.toLowerCase();
  const nextPhoneDigits = normalizePhoneDigits(nextPhone || '');

  const duplicateArtisan = (currentData.staff || []).find(s => {
    if (s.id === id) return false;
    const sameName = String(s.name || '').trim().toLowerCase() === nextNameLower;
    const samePhone =
      nextPhoneDigits.length >= 7 &&
      normalizePhoneDigits(s.phone || '') === nextPhoneDigits;
    return sameName || samePhone;
  });
  if (duplicateArtisan) {
    return res.status(409).json({
      error: `Another artisan already uses this name or phone number ("${duplicateArtisan.name}").`,
      code: 'DUPLICATE_ARTISAN'
    });
  }

  let updatedStaff: any = null;
  let revokedUserIds: string[] = [];
  db.mutate(data => {
    const s = data.staff.find(m => m.id === id);
    if (s) {
      const prevName = s.name;
      const prevPhone = s.phone;
      const prevActive = s.active;
      if (name && String(name).trim()) s.name = nextName;
      if (role) s.role = normalizeArtisanRole(role);
      if (phone !== undefined) s.phone = nextPhone;
      if (active !== undefined) s.active = Boolean(active);
      if (experienceYears !== undefined) s.experienceYears = Math.max(0, Number(experienceYears) || 0);
      updatedStaff = s;

      const renamed = Boolean(prevName && s.name && prevName.trim().toLowerCase() !== s.name.trim().toLowerCase());
      const cascadedCount = renamed ? cascadeMemberRename(data, prevName, s.name, s.id) : 0;

      const statusChanged = active !== undefined && prevActive !== s.active;
      if (statusChanged || renamed) {
        revokedUserIds = syncLinkedTeamAndArtisanStatus(
          data,
          'staff',
          { names: [prevName, s.name], phones: [prevPhone, s.phone] },
          s.active,
          renamed ? s.name : undefined
        );
      }

      const summaryParts: string[] = [];
      if (statusChanged) {
        summaryParts.push(`Marked artisan "${s.name}" as ${s.active ? 'On Duty' : 'On Leave'}`);
      } else {
        summaryParts.push(`Updated workshop artisan "${s.name}" (${s.role})`);
      }
      if (renamed) {
        summaryParts.push(`renamed from "${prevName}" (${cascadedCount} task(s) synced)`);
      }

      appendAuditLog(data, {
        category: 'staff',
        action: statusChanged ? (s.active ? 'artisan_activated' : 'artisan_on_leave') : 'artisan_updated',
        targetId: s.id,
        targetLabel: s.name,
        summary: summaryParts.join(' · '),
        actorId: req.user?.id,
        actorName: req.user?.name,
        actorRole: req.user?.role,
        meta: { role: s.role, active: s.active, renamed, cascadedCount }
      });
    }
  });

  for (const uid of revokedUserIds) {
    revokeAllSessionsForUser(uid);
  }

  if (!updatedStaff) {
    return res.status(404).json({ error: 'Staff member not found' });
  }

  res.json({ message: 'Staff updated', staff: updatedStaff });
});

// DELETE /api/admin/staff/:id - Delete staff member (with Active Assignment Guard)
adminRouter.delete('/staff/:id', requirePermission('staff', 'delete'), (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const currentData = db.getData();
  const target = (currentData.staff || []).find(s => s.id === id);
  if (!target) {
    return res.status(404).json({ error: 'Staff member not found' });
  }

  const workload = computeMemberWorkload(currentData, target.name);
  if (workload.activeAssigned > 0) {
    return res.status(409).json({
      error: `Cannot remove "${target.name}" while ${workload.activeAssigned} active order/task(s) are assigned. Reassign those tasks or set them On Leave instead.`,
      code: 'ACTIVE_ASSIGNMENTS_EXIST',
      activeCount: workload.activeAssigned,
      breakdown: workload.workloadBreakdown
    });
  }

  db.mutate(data => {
    data.staff = (data.staff || []).filter(s => s.id !== id);
    appendAuditLog(data, {
      category: 'staff',
      action: 'artisan_deleted',
      targetId: target.id,
      targetLabel: target.name,
      summary: `Removed workshop artisan "${target.name}" (${target.role})`,
      actorId: req.user?.id,
      actorName: req.user?.name,
      actorRole: req.user?.role,
      meta: { role: target.role }
    });
  });

  res.json({ message: 'Staff member deleted' });
});

// ==========================================
// SYSTEM USERS & ACCESS MANAGEMENT ENDPOINTS
// ==========================================

// GET /api/admin/users - List team accounts only (admin & staff; excludes customers) with live workload & artisan link
adminRouter.get('/users', requirePermission('staff', 'view'), (req: AuthenticatedRequest, res: Response) => {
  const data = db.getData();
  const users = (data.users || [])
    .filter(u => u.role === 'admin' || u.role === 'staff')
    .map(u => {
      const safe = sanitizeUserForClient(u, data);
      const linked = resolveStaffLinkedIdentifiers(u, data);
      const workloadName = linked.linkedArtisanName || u.name;
      const workload = computeMemberWorkload(data, workloadName, u.id);
      return {
        ...safe,
        isLinked: Boolean(linked.linkedArtisanId),
        activeAssigned: workload.activeAssigned,
        ordersCompleted: workload.ordersCompleted,
        workloadBreakdown: workload.workloadBreakdown
      };
    });
  res.json({ users });
});

// POST /api/admin/users - Add a new user with customizable access, optional artisan link, and one-time temporary password
adminRouter.post('/users', requirePermission('staff', 'create'), (req: AuthenticatedRequest, res: Response) => {
  const { name, email, password, autoGeneratePassword, role, title, phone, permissions, active, linkedArtisanId } = req.body;
  if (!name || !email) {
    return res.status(400).json({ error: 'Name and email are required' });
  }

  // Prevent privilege escalation: non-admins cannot create admin users or grant higher permissions
  const mutationValidation = validateStaffMutation(req.user!, null, { role, permissions, active });
  if (!mutationValidation.allowed) {
    return res.status(403).json({ error: mutationValidation.error, code: 'PERMISSION_DENIED' });
  }

  const normalizedEmail = String(email).trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    return res.status(400).json({ error: 'Please provide a valid email address.' });
  }
  const phoneCheck = validateTeamPhone(phone);
  if (!phoneCheck.valid) {
    return res.status(400).json({ error: 'Please enter a valid phone number (7 to 15 digits, no letters).' });
  }

  let oneTimeSetupToken: string | undefined;
  let oneTimeSetupHash: string | null = null;
  let oneTimeSetupExpiresAt: string | null = null;
  let trimmedPassword = typeof password === 'string' ? password.trim() : '';
  if (autoGeneratePassword === true || !trimmedPassword) {
    if (autoGeneratePassword === true) {
      // Never display or return plaintext temporary passwords:
      // lock initial password to an unguessable random hash and issue a single-use setup link
      trimmedPassword = crypto.randomBytes(24).toString('base64url');
      oneTimeSetupToken = `stp_${crypto.randomBytes(24).toString('base64url')}`;
      oneTimeSetupHash = crypto.createHash('sha256').update(oneTimeSetupToken).digest('hex');
      oneTimeSetupExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    } else {
      return res.status(400).json({ error: 'Password is required (or choose one-time setup link).' });
    }
  }
  if (trimmedPassword.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters long.' });
  }

  const data = db.getData();
  if (data.users.some(u => u.email.toLowerCase() === normalizedEmail)) {
    return res.status(400).json({ error: 'A user with this email address already exists' });
  }

  let resolvedArtisanId: string | null = null;
  if (typeof linkedArtisanId === 'string' && linkedArtisanId.trim()) {
    const foundArtisan = (data.staff || []).find(s => s.id === linkedArtisanId.trim());
    if (!foundArtisan) {
      return res.status(400).json({ error: 'Selected workshop artisan/rider record was not found.' });
    }
    resolvedArtisanId = foundArtisan.id;
  }

  const newUserRole: 'admin' | 'staff' = role === 'admin' ? 'admin' : 'staff';

  // Resolve staff role tier: 'admin' | 'manager' | 'editor' | 'viewer'
  const resolvedStaffTier = newUserRole === 'admin'
    ? 'admin'
    : (permissions?.staffRole ? permissions.staffRole : 'editor');

  const validSpecialty =
    permissions?.staffSpecialty && ['manager', 'workshop', 'orders', 'delivery', 'auditor'].includes(permissions.staffSpecialty)
      ? permissions.staffSpecialty
      : undefined;

  const rawCaps = permissions?.capabilities || {};
  const resolveCap = (key: string) =>
    permissions?.[key] !== undefined
      ? Boolean(permissions[key])
      : rawCaps?.[key] !== undefined
      ? Boolean(rawCaps[key])
      : undefined;
  const finalPermissions = buildUserPermissions(resolvedStaffTier, permissions?.modules, {
    staffSpecialty: validSpecialty,
    capabilities: {
      ...(resolveCap('canViewAllLocalStops') !== undefined ? { canViewAllLocalStops: resolveCap('canViewAllLocalStops') } : {}),
      ...(resolveCap('canViewCustomerContact') !== undefined ? { canViewCustomerContact: resolveCap('canViewCustomerContact') } : {}),
      ...(resolveCap('canAssignStaff') !== undefined ? { canAssignStaff: resolveCap('canAssignStaff') } : {}),
      ...(resolveCap('canManageAlterations') !== undefined ? { canManageAlterations: resolveCap('canManageAlterations') } : {}),
      ...(resolveCap('canReversePayment') !== undefined && req.user?.role === 'admin' ? { canReversePayment: resolveCap('canReversePayment') } : {}),
    }
  });
  if (permissions?.canFollowUpOrders !== undefined) finalPermissions.canFollowUpOrders = Boolean(permissions.canFollowUpOrders);
  if (permissions?.canManageCustomizations !== undefined) finalPermissions.canManageCustomizations = Boolean(permissions.canManageCustomizations);
  if (permissions?.canManageCatalog !== undefined) finalPermissions.canManageCatalog = Boolean(permissions.canManageCatalog);
  if (permissions?.canManageStaff !== undefined && req.user?.role === 'admin') finalPermissions.canManageStaff = Boolean(permissions.canManageStaff);

  const newUser = {
    id: 'usr-' + (newUserRole === 'admin' ? 'adm-' : 'stf-') + Date.now().toString(36),
    name: String(name).trim().slice(0, 100),
    email: normalizedEmail,
    password: hashPassword(trimmedPassword),
    role: newUserRole,
    title: title ? String(title).trim().slice(0, 100) : (newUserRole === 'admin' ? 'Shop Administrator' : 'Atelier Staff'),
    phone: phone ? String(phone).trim().slice(0, 30) : '',
    address: data.settings?.address || '',
    city: data.settings?.shopCity || 'Chattogram',
    gender: 'men' as const,
    avatar: '',
    active: active !== undefined ? Boolean(active) : true,
    permissions: finalPermissions,
    linkedArtisanId: resolvedArtisanId,
    mustChangePassword: newUserRole === 'staff',
    passwordChangedAt: null,
    passwordSetupTokenHash: oneTimeSetupHash,
    passwordSetupTokenExpiresAt: oneTimeSetupExpiresAt,
    createdAt: new Date().toISOString()
  };

  db.mutate(d => {
    if (!d.users) d.users = [];
    // Keep artisan-to-staff linkage clean 1-to-1
    if (resolvedArtisanId) {
      for (const existing of d.users) {
        if (existing.linkedArtisanId === resolvedArtisanId) {
          existing.linkedArtisanId = null;
        }
      }
    }
    d.users.push(newUser);
    appendAuditLog(d, {
      category: 'staff',
      action: 'team_account_created',
      targetId: newUser.id,
      targetLabel: newUser.name,
      summary: `Created ${newUser.role === 'admin' ? 'Admin' : 'Staff'} account "${newUser.name}" (${newUser.title})`,
      actorId: req.user?.id,
      actorName: req.user?.name,
      actorRole: req.user?.role,
      meta: { email: newUser.email, role: newUser.role, specialty: finalPermissions.staffSpecialty, linkedArtisanId: resolvedArtisanId }
    });
  });

  const safeUser = sanitizeUserForClient(newUser, db.getData());
  res.status(201).json({
    message: oneTimeSetupToken
      ? 'Account created. Share the one-time password setup link securely with the staff member.'
      : 'User created successfully',
    user: safeUser,
    mustChangePassword: newUser.mustChangePassword,
    ...(oneTimeSetupToken
      ? {
          setupPath: `/staff?setupToken=${encodeURIComponent(oneTimeSetupToken)}`,
          setupExpiresAt: oneTimeSetupExpiresAt,
        }
      : {})
  });
});

// PUT /api/admin/users/:id - Update user permissions, role, title, linkedArtisanId, active status
adminRouter.put('/users/:id', requirePermission('staff', 'edit'), (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const { name, title, phone, role, active, permissions, password, linkedArtisanId } = req.body;

  const existingTarget = (db.getData().users || []).find(u => u.id === id);
  if (!existingTarget) {
    return res.status(404).json({ error: 'User not found' });
  }

  // Protect existing Admin accounts from modification by non-admin staff
  if (existingTarget.role === 'admin' && req.user?.role !== 'admin') {
    return res.status(403).json({
      error: 'Permission denied: Only a Shop Master Administrator can modify an Administrator account.',
      code: 'PERMISSION_DENIED'
    });
  }

  // Protect Primary Shop Owner from suspension, role demotion, or permission stripping
  if (id === 'usr-admin-01') {
    if (active === false) {
      return res.status(400).json({ error: 'Cannot suspend the primary Shop Owner account.' });
    }
    if (role !== undefined && role !== 'admin') {
      return res.status(400).json({ error: 'Cannot change the role of the primary Shop Owner account.' });
    }
    if (permissions !== undefined) {
      return res.status(400).json({ error: 'Cannot restrict permissions of the primary Shop Owner account.' });
    }
  }

  // Strict anti self-escalation check: prevents staff modifying their own role or permissions
  const mutationValidation = validateStaffMutation(req.user!, id, { role, permissions, active });
  if (!mutationValidation.allowed) {
    return res.status(403).json({ error: mutationValidation.error, code: 'PERMISSION_DENIED' });
  }

  if (phone !== undefined) {
    const phoneCheck = validateTeamPhone(phone);
    if (!phoneCheck.valid) {
      return res.status(400).json({ error: 'Please enter a valid phone number (7 to 15 digits, no letters).' });
    }
  }

  if (password && String(password).trim().length > 0 && String(password).trim().length < 6) {
    return res.status(400).json({ error: 'New password must be at least 6 characters long.' });
  }

  let validatedLinkedArtisanId: string | null | undefined = undefined;
  if (linkedArtisanId !== undefined) {
    const trimmed = typeof linkedArtisanId === 'string' ? linkedArtisanId.trim() : '';
    if (!trimmed) {
      validatedLinkedArtisanId = null;
    } else {
      const foundArtisan = (db.getData().staff || []).find(s => s.id === trimmed);
      if (!foundArtisan) {
        return res.status(400).json({ error: 'Selected workshop artisan/rider record was not found.' });
      }
      validatedLinkedArtisanId = foundArtisan.id;
    }
  }

  let updatedUser: any = null;
  db.mutate(data => {
    const user = (data.users || []).find(u => u.id === id);
    if (user) {
      const prevName = user.name;
      const prevPhone = user.phone;
      const prevActive = user.active !== false;
      const passwordChanged = Boolean(password && String(password).trim().length > 0);
      if (name && String(name).trim()) user.name = String(name).trim().slice(0, 100);
      if (title !== undefined) user.title = String(title).trim().slice(0, 100);
      if (phone !== undefined) user.phone = String(phone).trim().slice(0, 30);
      if (role && (role === 'admin' || role === 'staff') && id !== 'usr-admin-01') {
        if (role !== 'admin' || req.user?.role === 'admin') {
          user.role = role;
        }
      }
      if (active !== undefined && req.user?.id !== id && id !== 'usr-admin-01') {
        user.active = Boolean(active);
      }
      if (validatedLinkedArtisanId !== undefined) {
        if (validatedLinkedArtisanId) {
          for (const other of data.users || []) {
            if (other.id !== id && other.linkedArtisanId === validatedLinkedArtisanId) {
              other.linkedArtisanId = null;
            }
          }
        }
        user.linkedArtisanId = validatedLinkedArtisanId;
      }
      if (passwordChanged) {
        user.password = hashPassword(String(password).trim());
        if (user.role === 'staff') {
          user.mustChangePassword = true;
        }
      }
      if (permissions && req.user?.id !== id && id !== 'usr-admin-01') {
        const staffTier = permissions.staffRole || (user.role === 'admin' ? 'admin' : (permissions.canFollowUpOrders === false ? 'viewer' : 'editor'));
        const validSpecialty =
          permissions.staffSpecialty && ['manager', 'workshop', 'orders', 'delivery', 'auditor'].includes(permissions.staffSpecialty)
            ? permissions.staffSpecialty
            : undefined;
        const rawCaps = permissions?.capabilities || {};
        const resolveCap = (key: string) =>
          permissions?.[key] !== undefined
            ? Boolean(permissions[key])
            : rawCaps?.[key] !== undefined
            ? Boolean(rawCaps[key])
            : undefined;
        const nextPerms = buildUserPermissions(staffTier, permissions.modules, {
          staffSpecialty: validSpecialty,
          capabilities: {
            ...(resolveCap('canViewAllLocalStops') !== undefined ? { canViewAllLocalStops: resolveCap('canViewAllLocalStops') } : {}),
            ...(resolveCap('canViewCustomerContact') !== undefined ? { canViewCustomerContact: resolveCap('canViewCustomerContact') } : {}),
            ...(resolveCap('canAssignStaff') !== undefined ? { canAssignStaff: resolveCap('canAssignStaff') } : {}),
            ...(resolveCap('canManageAlterations') !== undefined ? { canManageAlterations: resolveCap('canManageAlterations') } : {}),
            ...(resolveCap('canReversePayment') !== undefined && req.user?.role === 'admin' ? { canReversePayment: resolveCap('canReversePayment') } : {}),
          }
        });
        if (permissions.canFollowUpOrders !== undefined) nextPerms.canFollowUpOrders = Boolean(permissions.canFollowUpOrders);
        if (permissions.canManageCustomizations !== undefined) nextPerms.canManageCustomizations = Boolean(permissions.canManageCustomizations);
        if (permissions.canManageCatalog !== undefined) nextPerms.canManageCatalog = Boolean(permissions.canManageCatalog);
        if (permissions.canManageStaff !== undefined && req.user?.role === 'admin') nextPerms.canManageStaff = Boolean(permissions.canManageStaff);
        user.permissions = nextPerms;
      }
      updatedUser = user;

      const renamed = Boolean(prevName && user.name && prevName.trim().toLowerCase() !== user.name.trim().toLowerCase());
      const cascadedCount = renamed ? cascadeMemberRename(data, prevName, user.name, user.id) : 0;
      const statusChanged = active !== undefined && prevActive !== (user.active !== false);

      if (statusChanged || renamed) {
        syncLinkedTeamAndArtisanStatus(
          data,
          'user',
          { names: [prevName, user.name], phones: [prevPhone, user.phone] },
          user.active !== false,
          renamed ? user.name : undefined
        );
      }

      const summaryParts: string[] = [];
      if (statusChanged) {
        summaryParts.push(user.active !== false ? `Activated team account "${user.name}"` : `Suspended team account "${user.name}"`);
      } else {
        summaryParts.push(`Updated team account "${user.name}" (${user.title || user.role})`);
      }
      if (renamed) summaryParts.push(`renamed from "${prevName}" (${cascadedCount} task(s) synced)`);
      if (passwordChanged) summaryParts.push('temporary password set (must change on login)');
      if (permissions) summaryParts.push('permissions updated');
      if (validatedLinkedArtisanId !== undefined) {
        summaryParts.push(validatedLinkedArtisanId ? 'linked to artisan record' : 'unlinked from artisan record');
      }

      appendAuditLog(data, {
        category: 'staff',
        action: statusChanged ? (user.active !== false ? 'team_account_activated' : 'team_account_suspended') : 'team_account_updated',
        targetId: user.id,
        targetLabel: user.name,
        summary: summaryParts.join(' · '),
        actorId: req.user?.id,
        actorName: req.user?.name,
        actorRole: req.user?.role,
        meta: { role: user.role, active: user.active !== false, passwordChanged, renamed, cascadedCount, linkedArtisanId: user.linkedArtisanId || null }
      });
    }
  });

  if (!updatedUser) {
    return res.status(404).json({ error: 'User not found' });
  }

  // Immediately revoke all active sessions if account was suspended or password was reset
  const shouldRevokeSessions =
    updatedUser.active === false ||
    (Boolean(password) && String(password).trim().length > 0);
  if (shouldRevokeSessions) {
    revokeAllSessionsForUser(id);
  }

  const safeUser = sanitizeUserForClient(updatedUser, db.getData());
  res.json({ message: 'User updated successfully', user: safeUser });
});

// POST /api/admin/users/:id/reset-password - Admin-only reset via one-time setup link or admin-supplied hashed password (never returns plaintext)
adminRouter.post('/users/:id/reset-password', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const { password, autoGenerate } = req.body || {};

  if (req.user?.id === id) {
    return res.status(400).json({ error: 'Use your own account profile to change your own password.' });
  }

  const targetUser = (db.getData().users || []).find(u => u.id === id);
  if (!targetUser) {
    return res.status(404).json({ error: 'User not found' });
  }

  let oneTimeSetupToken: string | undefined;
  let oneTimeSetupHash: string | null = null;
  let oneTimeSetupExpiresAt: string | null = null;
  let nextPassword = typeof password === 'string' ? password.trim() : '';

  if (autoGenerate === true || !nextPassword) {
    // Lock account with an unguessable random hash and issue a single-use setup link (never return plaintext password)
    nextPassword = crypto.randomBytes(24).toString('base64url');
    oneTimeSetupToken = `stp_${crypto.randomBytes(24).toString('base64url')}`;
    oneTimeSetupHash = crypto.createHash('sha256').update(oneTimeSetupToken).digest('hex');
    oneTimeSetupExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
  }

  if (nextPassword.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters long.' });
  }

  db.mutate(data => {
    const user = (data.users || []).find(u => u.id === id);
    if (user) {
      user.password = hashPassword(nextPassword);
      user.mustChangePassword = user.role === 'staff';
      user.passwordSetupTokenHash = oneTimeSetupHash;
      user.passwordSetupTokenExpiresAt = oneTimeSetupExpiresAt;
      appendAuditLog(data, {
        category: 'security',
        action: 'staff_password_reset_by_admin',
        targetId: user.id,
        targetLabel: user.email,
        summary: oneTimeSetupToken
          ? `One-time password setup link issued for "${user.name}" (${user.email}); active sessions revoked`
          : `Password reset by administrator for "${user.name}" (${user.email}); active sessions revoked`,
        actorId: req.user?.id,
        actorName: req.user?.name,
        actorRole: req.user?.role,
      });
    }
  });

  revokeAllSessionsForUser(id);

  return res.json({
    success: true,
    message: oneTimeSetupToken
      ? 'One-time password setup link generated and existing sessions revoked. Share the link securely with the team member.'
      : 'Password updated and existing sessions revoked. Staff will be required to change their password on next sign-in.',
    mustChangePassword: targetUser.role === 'staff',
    ...(oneTimeSetupToken
      ? {
          setupPath: `/staff?setupToken=${encodeURIComponent(oneTimeSetupToken)}`,
          setupExpiresAt: oneTimeSetupExpiresAt,
        }
      : {})
  });
});

// DELETE /api/admin/users/:id - Delete a user (with Active Assignment Guard)
adminRouter.delete('/users/:id', requirePermission('staff', 'delete'), (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;

  if (id === 'usr-admin-01' || req.user?.id === id) {
    return res.status(400).json({ error: 'Cannot delete the primary Shop Master account or your own logged-in session.' });
  }

  const currentData = db.getData();
  const targetUser = (currentData.users || []).find(u => u.id === id);
  if (!targetUser) {
    return res.status(404).json({ error: 'User not found' });
  }

  // Non-super-admins cannot delete an admin user
  if (targetUser.role === 'admin' && req.user?.role !== 'admin') {
    return res.status(403).json({ error: 'Permission denied: Cannot delete an Administrator account.' });
  }

  // Active assignment delete protection
  const workload = computeMemberWorkload(currentData, targetUser.name, targetUser.id);
  if (workload.activeAssigned > 0) {
    return res.status(409).json({
      error: `Cannot delete "${targetUser.name}" while ${workload.activeAssigned} active order/task(s) are assigned. Suspend the account or reassign active tasks first.`,
      code: 'ACTIVE_ASSIGNMENTS_EXIST',
      activeCount: workload.activeAssigned,
      breakdown: workload.workloadBreakdown
    });
  }

  let deleted = false;
  db.mutate(data => {
    const initialCount = data.users.length;
    data.users = data.users.filter(u => u.id !== id);
    deleted = data.users.length < initialCount;
    if (deleted) {
      appendAuditLog(data, {
        category: 'staff',
        action: 'team_account_deleted',
        targetId: targetUser.id,
        targetLabel: targetUser.name,
        summary: `Deleted ${targetUser.role === 'admin' ? 'Admin' : 'Staff'} account "${targetUser.name}" (${targetUser.email})`,
        actorId: req.user?.id,
        actorName: req.user?.name,
        actorRole: req.user?.role,
        meta: { email: targetUser.email, role: targetUser.role }
      });
    }
  });

  if (!deleted) {
    return res.status(404).json({ error: 'User not found' });
  }

  revokeAllSessionsForUser(id);

  res.json({ message: 'User removed successfully' });
});

// GET /api/admin/products - Garment products CRUD
adminRouter.get('/products', requirePermission('catalog', 'view'), (req: AuthenticatedRequest, res: Response) => {
  const data = db.getData();
  const garments = data.garments || [];
  res.json({ garments });
});

// POST /api/admin/products - Create product/garment
adminRouter.post('/products', requirePermission('catalog', 'create'), (req: AuthenticatedRequest, res: Response) => {
  const { name_en, name_bn, gender, base_price, fabric_yards, delivery_days, measurement_schema, image_url } = req.body;
  if (!name_en || !base_price) {
    return res.status(400).json({ error: 'Name and Base Price are required' });
  }

  const newGarment = {
    id: 'grm-' + Date.now().toString(36),
    slug: name_en.toLowerCase().replace(/[^a-z0-9]/g, '-'),
    name_en: name_en.trim(),
    name_bn: name_bn || name_en,
    gender: gender || 'men',
    base_price: Number(base_price) || 800,
    fabric_yards: Number(fabric_yards) || 2.5,
    delivery_days: Number(delivery_days) || 4,
    measurement_schema: Array.isArray(measurement_schema) ? measurement_schema : [
      { key: 'chest', labelEn: 'Chest', labelBn: 'ছাতি', defaultValue: 40 },
      { key: 'length', labelEn: 'Length', labelBn: 'দৈর্ঘ্য', defaultValue: 42 }
    ],
    image_url: image_url || '/images/garments/panjabi-kurta.jpg',
    is_active: true
  };

  db.mutate(data => {
    if (!data.garments) data.garments = [];
    data.garments.push(newGarment);
    appendAuditLog(data, {
      category: 'catalog',
      action: 'product_created',
      targetId: newGarment.id,
      targetLabel: newGarment.name_en,
      summary: `Created garment product "${newGarment.name_en}" (৳${newGarment.base_price})`,
      actorId: req.user?.id,
      actorName: req.user?.name || req.user?.email || 'Admin',
      actorRole: req.user?.role,
      before: null,
      after: { name: newGarment.name_en, base_price: newGarment.base_price, gender: newGarment.gender },
    });
  });

  res.status(201).json({ message: 'Garment added successfully', garment: newGarment });
});

// PUT /api/admin/products/:id - Update product/garment (allowlisted fields only)
adminRouter.put('/products/:id', requirePermission('catalog', 'edit'), (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const updates = req.body || {};

  let updatedGarment: any = null;
  db.mutate(data => {
    const g = (data.garments || []).find(item => item.id === id);
    if (g) {
      const before = { name: g.name_en, base_price: g.base_price, is_active: g.is_active };
      if (typeof updates.name_en === 'string' && updates.name_en.trim()) g.name_en = updates.name_en.trim();
      if (typeof updates.name_bn === 'string') g.name_bn = updates.name_bn.trim();
      if (typeof updates.slug === 'string' && updates.slug.trim()) g.slug = updates.slug.trim();
      if (updates.gender === 'men' || updates.gender === 'women') g.gender = updates.gender;
      if (updates.base_price !== undefined && Number.isFinite(Number(updates.base_price))) g.base_price = Math.max(0, Number(updates.base_price));
      if (updates.fabric_yards !== undefined && Number.isFinite(Number(updates.fabric_yards))) g.fabric_yards = Math.max(0.5, Number(updates.fabric_yards));
      if (updates.delivery_days !== undefined && Number.isFinite(Number(updates.delivery_days))) g.delivery_days = Math.max(0, Number(updates.delivery_days));
      if (Array.isArray(updates.measurement_schema)) g.measurement_schema = updates.measurement_schema;
      if (typeof updates.image_url === 'string') g.image_url = updates.image_url.trim();
      if (typeof updates.is_active === 'boolean') g.is_active = updates.is_active;
      updatedGarment = g;
      appendAuditLog(data, {
        category: 'catalog',
        action: 'product_updated',
        targetId: g.id,
        targetLabel: g.name_en,
        summary: `Updated garment product "${g.name_en}"`,
        actorId: req.user?.id,
        actorName: req.user?.name || req.user?.email || 'Admin',
        actorRole: req.user?.role,
        before,
        after: { name: g.name_en, base_price: g.base_price, is_active: g.is_active },
      });
    }
  });

  if (!updatedGarment) {
    return res.status(404).json({ error: 'Garment product not found' });
  }

  res.json({ message: 'Garment updated', garment: updatedGarment });
});

// DELETE /api/admin/products/:id - Delete product/garment
adminRouter.delete('/products/:id', requirePermission('catalog', 'delete'), (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;

  db.mutate(data => {
    const existing = (data.garments || []).find(g => g.id === id);
    data.garments = (data.garments || []).filter(g => g.id !== id);
    if (existing) {
      appendAuditLog(data, {
        category: 'catalog',
        action: 'product_deleted',
        targetId: id,
        targetLabel: existing.name_en || id,
        summary: `Deleted garment product "${existing.name_en || id}"`,
        actorId: req.user?.id,
        actorName: req.user?.name || req.user?.email || 'Admin',
        actorRole: req.user?.role,
        before: { name: existing.name_en, base_price: existing.base_price },
        after: null,
      });
    }
  });

  res.json({ message: 'Garment deleted' });
});

type ExpenseCategory =
  | 'fabric_purchase'
  | 'artisan_wages'
  | 'shop_rent_utility'
  | 'courier_packaging'
  | 'marketing_other';

const ALLOWED_EXPENSE_CATEGORIES = new Set<ExpenseCategory>([
  'fabric_purchase',
  'artisan_wages',
  'shop_rent_utility',
  'courier_packaging',
  'marketing_other'
]);

function normalizeExpenseCategory(cat: unknown): ExpenseCategory {
  const s = String(cat || '') as ExpenseCategory;
  return ALLOWED_EXPENSE_CATEGORIES.has(s) ? s : 'fabric_purchase';
}

const ALLOWED_PAYMENT_STATUSES = new Set([
  'paid',
  'advance_paid',
  'pending',
  'cod_pending',
  'cod_collected',
  'refunded'
]);

function normalizeReadyMadeStage(status: string): string {
  return mapReadyMadeStatusToStage(status);
}

function isVerifiedPaymentStatus(status: string): boolean {
  const s = String(status || '').trim().toLowerCase();
  return s === 'paid' || s === 'cod_collected' || s === 'verified' || s === 'completed';
}

function normalizePaymentMethodKey(method: string): 'bkash' | 'nagad' | 'card' | 'cod' | 'other' {
  const m = String(method || '').trim().toLowerCase();
  if (m.includes('bkash')) return 'bkash';
  if (m.includes('nagad')) return 'nagad';
  if (m.includes('card') || m.includes('visa') || m.includes('master') || m.includes('ssl')) return 'card';
  if (m.includes('cod') || m.includes('cash')) return 'cod';
  return 'other';
}

// GET /api/admin/reports - Sales, Expenses & Net Profit Analytics + Division & Method Breakdown
adminRouter.get('/reports', requirePermission('reports', 'view'), (req: AuthenticatedRequest, res: Response) => {
  const data = db.getData();
  const topLevelBespoke = (data.orders || []).filter((o: any) => !o.parentCartOrderNumber);
  const rmOrders = data.ready_made_orders || [];
  const allExpenses = [...(data.expenses || [])].sort((a: any, b: any) =>
    String(b.date || '').localeCompare(String(a.date || ''))
  );

  const rawTimeframe = String(req.query.timeframe || 'lifetime').toLowerCase();
  const timeframe: 'daily' | 'weekly' | 'monthly' | 'lifetime' =
    rawTimeframe === 'daily' || rawTimeframe === 'weekly' || rawTimeframe === 'monthly'
      ? rawTimeframe
      : 'lifetime';

  const fabricsById = new Map<string, any>(
    (data.fabrics_catalog || []).map((f: any) => [f.id, f])
  );
  const productsById = new Map<string, any>(
    (data.ready_made_products || []).map((p: any) => [p.id, p])
  );

  type DivisionKey = 'custom_own_fabric' | 'fabric_and_tailoring' | 'ready_made' | 'accessories';

  // Unified list of top-level revenue-bearing orders across all 4 divisions using canonical state
  const unifiedOrders = [
    ...topLevelBespoke.map((o: any) => {
      const div: DivisionKey =
        o.orderType === 'fabric_and_tailoring' || o.fabricDetails?.fabricSource === 'shop_fabric'
          ? 'fabric_and_tailoring'
          : 'custom_own_fabric';
      const canonical = resolveCanonicalOrderState(o, false);
      const amount = canonical.totalAmount;
      const paymentStatus = canonical.paymentStatus;
      const advancePaid = canonical.paidAmount;
      const balanceDue = canonical.dueAmount;
      const stage = canonical.canonicalStage;

      let fabricCost = 0;
      let missingCostCount = 0;
      if (div === 'fabric_and_tailoring') {
        if (typeof o.fabricCostSnapshot?.totalFabricCost === 'number' && Number.isFinite(o.fabricCostSnapshot.totalFabricCost)) {
          fabricCost = roundMoney(Math.max(0, o.fabricCostSnapshot.totalFabricCost));
        } else if (typeof o.totalItemCost === 'number' && Number.isFinite(o.totalItemCost)) {
          fabricCost = roundMoney(Math.max(0, o.totalItemCost));
        } else {
          const fabId = o.fabricDetails?.selectedShopFabricId || o.fabricDetails?.fabricId;
          const fab = fabId ? fabricsById.get(fabId) : undefined;
          const yards = Math.max(0, Number(o.fabricDetails?.lengthGaz) || 0);
          if (fab && yards > 0) {
            fabricCost = roundMoney(getFabricUnitCostBreakdown(fab).totalUnitCostPerGaz * yards);
          }
        }
        if (fabricCost <= 0) {
          missingCostCount = 1;
        }
      }

      return {
        createdAt: o.createdAt || '',
        amount,
        itemCost: fabricCost,
        fabricCost,
        clothesCost: 0,
        accessoriesCost: 0,
        missingCostCount,
        advancePaid,
        balanceDue,
        refundAmount: canonical.refundAmount,
        isCancelled: canonical.isCancelled,
        isReturned: canonical.isReturned,
        isRefunded: canonical.isRefunded,
        isExcludedFromFinancials: canonical.isExcludedFromFinancials,
        paymentStatus,
        paymentMethod: normalizePaymentMethodKey(canonical.paymentMethod),
        stage: normalizeStageKey(stage),
        division: div,
        divisionSlices: [{ key: div, revenue: amount, itemCost: fabricCost, missingCostCount }],
        itemNameEn: o.garment?.nameEn || 'Bespoke Item',
        itemNameBn: o.garment?.nameBn || o.garment?.nameEn || 'কাস্টম পোশাক',
        customerName: o.customerName || 'Customer',
        customerPhone: o.customerPhone || 'N/A'
      };
    }),
    ...rmOrders.map((ro: any) => {
      const canonical = resolveCanonicalOrderState(ro, true);
      const amount = canonical.totalAmount;
      const paymentStatus = canonical.paymentStatus;
      const advancePaid = canonical.paidAmount;
      const balanceDue = canonical.dueAmount;
      const stage = canonical.canonicalStage;

      const items = Array.isArray(ro.items) ? ro.items : [];
      let fabricCost = 0;
      let clothesCost = 0;
      let accessoriesCost = 0;
      let missingCostCount = 0;

      const divLineMap: Record<
        DivisionKey,
        { lineRevenue: number; itemCost: number; missingCostCount: number; present: boolean }
      > = {
        custom_own_fabric: { lineRevenue: 0, itemCost: 0, missingCostCount: 0, present: false },
        fabric_and_tailoring: { lineRevenue: 0, itemCost: 0, missingCostCount: 0, present: false },
        ready_made: { lineRevenue: 0, itemCost: 0, missingCostCount: 0, present: false },
        accessories: { lineRevenue: 0, itemCost: 0, missingCostCount: 0, present: false },
      };

      items.forEach((it: any) => {
        const qty = Math.max(1, Number(it.quantity) || 1);
        const lineRev = Math.max(0, Number(it.total_price) || 0);
        const isTailored = it.item_type === 'tailored' || Boolean(it.tailor_details);
        const isFabric = !isTailored && it.item_type === 'fabric';

        if (isTailored) {
          const isShopFab = it.tailor_details?.fabricSource === 'shop_fabric';
          const targetDiv: DivisionKey = isShopFab ? 'fabric_and_tailoring' : 'custom_own_fabric';
          let lineCost = 0;
          if (typeof it.line_cost_total === 'number' && Number.isFinite(it.line_cost_total)) {
            lineCost = roundMoney(Math.max(0, it.line_cost_total));
          } else if (isShopFab) {
            const fabId = it.tailor_details?.selectedShopFabricId || it.tailor_details?.fabricId;
            const fab = fabId ? fabricsById.get(fabId) : undefined;
            const yards = Math.max(0, Number(it.tailor_details?.lengthGaz) || 0);
            if (fab && yards > 0) {
              lineCost = roundMoney(getFabricUnitCostBreakdown(fab).totalUnitCostPerGaz * yards * qty);
            }
          }
          if (lineCost <= 0 && lineRev > 0) {
            missingCostCount += 1;
            divLineMap[targetDiv].missingCostCount += 1;
          }
          fabricCost = roundMoney(fabricCost + lineCost);
          divLineMap[targetDiv].present = true;
          divLineMap[targetDiv].lineRevenue += lineRev;
          divLineMap[targetDiv].itemCost = roundMoney(divLineMap[targetDiv].itemCost + lineCost);
          return;
        }

        if (isFabric) {
          let lineCost = 0;
          if (typeof it.line_cost_total === 'number' && Number.isFinite(it.line_cost_total)) {
            lineCost = roundMoney(Math.max(0, it.line_cost_total));
          } else {
            const fabId = it.fabric_details?.fabricId || it.product_id;
            const fab = fabId ? fabricsById.get(fabId) : undefined;
            const yards = Math.max(0, Number(it.fabric_details?.gaz || it.fabric_details?.yards) || 0);
            if (fab && yards > 0) {
              lineCost = roundMoney(getFabricUnitCostBreakdown(fab).totalUnitCostPerGaz * yards * qty);
            }
          }
          if (lineCost <= 0) {
            missingCostCount += 1;
            divLineMap.fabric_and_tailoring.missingCostCount += 1;
          }
          fabricCost = roundMoney(fabricCost + lineCost);
          divLineMap.fabric_and_tailoring.present = true;
          divLineMap.fabric_and_tailoring.lineRevenue += lineRev;
          divLineMap.fabric_and_tailoring.itemCost = roundMoney(divLineMap.fabric_and_tailoring.itemCost + lineCost);
          return;
        }

        // Ready-Made Clothes vs Accessories
        const prod = productsById.get(it.product_id);
        const dept: DivisionKey =
          it.department === 'accessories' || prod?.department === 'accessories'
            ? 'accessories'
            : 'ready_made';
        let lineCost = 0;
        if (typeof it.line_cost_total === 'number' && Number.isFinite(it.line_cost_total)) {
          lineCost = roundMoney(Math.max(0, it.line_cost_total));
        } else if (typeof it.unit_cost === 'number' && Number.isFinite(it.unit_cost)) {
          lineCost = roundMoney(Math.max(0, it.unit_cost) * qty);
        } else if (prod) {
          lineCost = roundMoney(getProductUnitCostBreakdown(prod).total_unit_cost * qty);
        }
        if (lineCost <= 0) {
          missingCostCount += 1;
          divLineMap[dept].missingCostCount += 1;
        }
        if (dept === 'accessories') {
          accessoriesCost = roundMoney(accessoriesCost + lineCost);
        } else {
          clothesCost = roundMoney(clothesCost + lineCost);
        }
        divLineMap[dept].present = true;
        divLineMap[dept].lineRevenue += lineRev;
        divLineMap[dept].itemCost = roundMoney(divLineMap[dept].itemCost + lineCost);
      });

      const resolvedOrderItemCost =
        items.length > 0
          ? roundMoney(fabricCost + clothesCost + accessoriesCost)
          : roundMoney(Math.max(0, Number(ro.total_item_cost) || 0));

      const presentDivs = (
        Object.entries(divLineMap) as Array<
          [DivisionKey, { lineRevenue: number; itemCost: number; missingCostCount: number; present: boolean }]
        >
      ).filter(([, meta]) => meta.present);

      let divisionSlices: Array<{ key: DivisionKey; revenue: number; itemCost: number; missingCostCount: number }> = [];
      if (presentDivs.length === 0) {
        if (resolvedOrderItemCost <= 0 && missingCostCount === 0) missingCostCount = 1;
        divisionSlices = [{ key: 'ready_made', revenue: amount, itemCost: resolvedOrderItemCost, missingCostCount }];
      } else if (presentDivs.length === 1) {
        divisionSlices = [
          {
            key: presentDivs[0][0],
            revenue: amount,
            itemCost: presentDivs[0][1].itemCost,
            missingCostCount: presentDivs[0][1].missingCostCount,
          },
        ];
      } else {
        const totalLineRev = presentDivs.reduce((s, [, m]) => s + m.lineRevenue, 0);
        let allocated = 0;
        divisionSlices = presentDivs.map(([key, meta], idx) => {
          const shareRev =
            idx === presentDivs.length - 1
              ? roundMoney(Math.max(0, amount - allocated))
              : totalLineRev > 0
              ? roundMoney((amount * meta.lineRevenue) / totalLineRev)
              : roundMoney(amount / presentDivs.length);
          allocated = roundMoney(allocated + shareRev);
          return { key, revenue: shareRev, itemCost: meta.itemCost, missingCostCount: meta.missingCostCount };
        });
      }

      // Attribute order count exclusively to the highest-revenue division slice so division counts sum to total activeOrders
      const primaryDivision: DivisionKey =
        divisionSlices.reduce(
          (best, cur) => (cur.revenue > best.revenue ? cur : best),
          divisionSlices[0] || { key: 'ready_made' as DivisionKey, revenue: 0, itemCost: 0, missingCostCount: 0 }
        ).key || 'ready_made';

      return {
        createdAt: ro.created_at || '',
        amount,
        itemCost: resolvedOrderItemCost,
        fabricCost,
        clothesCost,
        accessoriesCost,
        missingCostCount,
        advancePaid,
        balanceDue,
        refundAmount: canonical.refundAmount,
        isCancelled: canonical.isCancelled,
        isReturned: canonical.isReturned,
        isRefunded: canonical.isRefunded,
        isExcludedFromFinancials: canonical.isExcludedFromFinancials,
        paymentStatus,
        paymentMethod: normalizePaymentMethodKey(ro.payment_method || 'cod'),
        stage: normalizeStageKey(stage),
        division: primaryDivision,
        divisionSlices,
        itemNameEn: ro.items?.[0]?.product_name_en || (primaryDivision === 'accessories' ? 'Other Item' : 'Ready-Made Clothing'),
        itemNameBn: ro.items?.[0]?.product_name_bn || ro.items?.[0]?.product_name_en || (primaryDivision === 'accessories' ? 'অন্যান্য' : 'রেডিমেড পোশাক'),
        customerName: ro.customer_name || 'Customer',
        customerPhone: ro.customer_phone || 'N/A'
      };
    })
  ];

  // Keep full unified list for refunded/cancelled audit metrics, and active subset for sales revenue
  const allUnifiedOrders = unifiedOrders;
  const activeUnifiedOrders = allUnifiedOrders.filter((o) => !o.isExcludedFromFinancials);

  // Date boundaries aligned to Bangladesh Standard Time (UTC+6) to match Dashboard
  const now = new Date();
  const todayStr = toDhakaDateKey(now);
  const weekAgo = new Date(now.getTime() - 7 * 24 * 3600 * 1000);
  const monthAgo = new Date(now.getTime() - 30 * 24 * 3600 * 1000);

  const matchesTimeframe = (dateStr: string | undefined, tf: 'daily' | 'weekly' | 'monthly' | 'lifetime'): boolean => {
    if (tf === 'lifetime') return true;
    if (!dateStr) return false;
    if (tf === 'daily') {
      // Handle YYYY-MM-DD date-only strings (e.g. expenses) and full ISO timestamps consistently in Dhaka time
      if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr.trim())) {
        return dateStr.trim() === todayStr;
      }
      return toDhakaDateKey(dateStr) === todayStr;
    }
    const parsed = new Date(dateStr);
    if (Number.isNaN(parsed.getTime())) return false;
    return tf === 'weekly' ? parsed >= weekAgo : parsed >= monthAgo;
  };

  const dailyOrders = activeUnifiedOrders.filter((o) => matchesTimeframe(o.createdAt, 'daily'));
  const weeklyOrders = activeUnifiedOrders.filter((o) => matchesTimeframe(o.createdAt, 'weekly'));
  const monthlyOrders = activeUnifiedOrders.filter((o) => matchesTimeframe(o.createdAt, 'monthly'));

  const dailyRevenue = roundMoney(dailyOrders.reduce((sum, o) => sum + o.amount, 0));
  const weeklyRevenue = roundMoney(weeklyOrders.reduce((sum, o) => sum + o.amount, 0));
  const monthlyRevenue = roundMoney(monthlyOrders.reduce((sum, o) => sum + o.amount, 0));
  const totalRevenue = roundMoney(activeUnifiedOrders.reduce((sum, o) => sum + o.amount, 0));

  const dailyItemCost = roundMoney(dailyOrders.reduce((sum, o) => sum + o.itemCost, 0));
  const weeklyItemCost = roundMoney(weeklyOrders.reduce((sum, o) => sum + o.itemCost, 0));
  const monthlyItemCost = roundMoney(monthlyOrders.reduce((sum, o) => sum + o.itemCost, 0));
  const totalItemCost = roundMoney(activeUnifiedOrders.reduce((sum, o) => sum + o.itemCost, 0));

  const dailyExpenses = roundMoney(
    allExpenses
      .filter((e) => matchesTimeframe(e.date, 'daily'))
      .reduce((sum, e) => sum + (Number(e.amount) || 0), 0)
  );
  const weeklyExpenses = roundMoney(
    allExpenses
      .filter((e) => matchesTimeframe(e.date, 'weekly'))
      .reduce((sum, e) => sum + (Number(e.amount) || 0), 0)
  );
  const monthlyExpenses = roundMoney(
    allExpenses
      .filter((e) => matchesTimeframe(e.date, 'monthly'))
      .reduce((sum, e) => sum + (Number(e.amount) || 0), 0)
  );
  const totalExpenses = roundMoney(
    allExpenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0)
  );

  // Active timeframe filtered subsets
  const scopedOrders = activeUnifiedOrders.filter((o) => matchesTimeframe(o.createdAt, timeframe));
  const scopedAllOrders = allUnifiedOrders.filter((o) => matchesTimeframe(o.createdAt, timeframe));
  const scopedExpenses = allExpenses.filter((e) => matchesTimeframe(e.date, timeframe));

  // Accurate refunded & cancelled metrics from actual records (mutually exclusive so active + refunded + cancelled === all)
  const scopedRefundedOrders = scopedAllOrders.filter((o) => o.isRefunded || o.refundAmount > 0);
  const scopedCancelledOrders = scopedAllOrders.filter(
    (o) => (o.isCancelled || o.isReturned) && !(o.isRefunded || o.refundAmount > 0)
  );
  const refundedOrdersCount = scopedRefundedOrders.length;
  const refundedAmount = roundMoney(
    scopedRefundedOrders.reduce((sum, o) => sum + (o.refundAmount > 0 ? o.refundAmount : o.amount), 0)
  );
  const cancelledOrdersCount = scopedCancelledOrders.length;
  const cancelledAmount = roundMoney(scopedCancelledOrders.reduce((sum, o) => sum + o.amount, 0));

  const lifetimeRefundedOrders = allUnifiedOrders.filter((o) => o.isRefunded || o.refundAmount > 0);
  const lifetimeRefundedOrdersCount = lifetimeRefundedOrders.length;
  const lifetimeRefundedAmount = roundMoney(
    lifetimeRefundedOrders.reduce((sum, o) => sum + (o.refundAmount > 0 ? o.refundAmount : o.amount), 0)
  );
  const lifetimeCancelledOrders = allUnifiedOrders.filter(
    (o) => (o.isCancelled || o.isReturned) && !(o.isRefunded || o.refundAmount > 0)
  );
  const lifetimeCancelledOrdersCount = lifetimeCancelledOrders.length;

  const activeRevenue = roundMoney(scopedOrders.reduce((sum, o) => sum + o.amount, 0));
  const activeItemCost = roundMoney(scopedOrders.reduce((sum, o) => sum + o.itemCost, 0));
  const activeGrossProfit = roundMoney(activeRevenue - activeItemCost);
  const activeExpenses = roundMoney(scopedExpenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0));
  const activeProfit = roundMoney(activeGrossProfit - activeExpenses);
  const activeCollected = roundMoney(scopedOrders.reduce((sum, o) => sum + o.advancePaid, 0));
  const activeDue = roundMoney(scopedOrders.reduce((sum, o) => sum + o.balanceDue, 0));
  const pendingPaymentsCount = activeUnifiedOrders.filter(
    (o) => !isVerifiedPaymentStatus(o.paymentStatus) && o.paymentStatus !== 'refunded'
  ).length;

  const missingCostItemsCount = scopedOrders.reduce((s, o) => s + o.missingCostCount, 0);
  const marginAvailable = missingCostItemsCount === 0;

  const itemCostBreakdown = {
    fabricCost: roundMoney(scopedOrders.reduce((s, o) => s + o.fabricCost, 0)),
    clothesCost: roundMoney(scopedOrders.reduce((s, o) => s + o.clothesCost, 0)),
    accessoriesCost: roundMoney(scopedOrders.reduce((s, o) => s + o.accessoriesCost, 0)),
    missingCostItemsCount,
    marginAvailable,
  };

  // Revenue, COGS, and Gross Profit across all 4 Business Divisions (scoped to selected timeframe).
  // Each order increments `ordersCount` ONLY on its primary division so sum(division.ordersCount) === activeOrders.
  const divisionMeta: Array<{ key: DivisionKey; nameEn: string; nameBn: string }> = [
    { key: 'custom_own_fabric', nameEn: 'Custom Tailoring (Own Fabric)', nameBn: 'নিজের কাপড়ে সেলাই' },
    { key: 'fabric_and_tailoring', nameEn: 'Fabric Store + Tailoring', nameBn: 'দোকানের কাপড় + সেলাই' },
    { key: 'ready_made', nameEn: 'Ready-Made Clothing', nameBn: 'রেডিমেড পোশাক' },
    { key: 'accessories', nameEn: 'Others', nameBn: 'অন্যান্য' },
  ];

  const divisionBreakdown = divisionMeta.map((meta) => {
    let ordersCount = 0;
    let revenue = 0;
    let itemCost = 0;
    let divMissingCostCount = 0;
    scopedOrders.forEach((o) => {
      if (o.division === meta.key) {
        ordersCount += 1;
      }
      const slice = o.divisionSlices.find((s) => s.key === meta.key);
      if (slice) {
        revenue = roundMoney(revenue + slice.revenue);
        itemCost = roundMoney(itemCost + slice.itemCost);
        divMissingCostCount += slice.missingCostCount || 0;
      }
    });
    const divMarginAvailable = divMissingCostCount === 0 && !(revenue > 0 && itemCost <= 0);
    return {
      key: meta.key,
      nameEn: meta.nameEn,
      nameBn: meta.nameBn,
      ordersCount,
      revenue,
      itemCost,
      missingCostItemsCount: divMissingCostCount > 0 ? divMissingCostCount : revenue > 0 && itemCost <= 0 ? Math.max(1, ordersCount) : 0,
      marginAvailable: divMarginAvailable,
      grossProfit: divMarginAvailable ? roundMoney(revenue - itemCost) : null,
    };
  });

  // Payment Method Breakdown (scoped to selected timeframe)
  const methodDefs: Array<{ key: 'bkash' | 'nagad' | 'card' | 'cod'; labelEn: string; labelBn: string }> = [
    { key: 'bkash', labelEn: 'bKash', labelBn: 'বিকাশ' },
    { key: 'nagad', labelEn: 'Nagad', labelBn: 'নগদ' },
    { key: 'card', labelEn: 'Card / Bank', labelBn: 'কার্ড / ব্যাংক' },
    { key: 'cod', labelEn: 'Cash / COD', labelBn: 'ক্যাশ / সিওডি' }
  ];
  const paymentMethodBreakdown = methodDefs.map((def) => {
    const matching = scopedOrders.filter((o) => o.paymentMethod === def.key);
    return {
      key: def.key,
      labelEn: def.labelEn,
      labelBn: def.labelBn,
      ordersCount: matching.length,
      totalAmount: matching.reduce((s, o) => s + o.amount, 0),
      collectedAmount: matching.reduce((s, o) => s + o.advancePaid, 0),
      dueAmount: matching.reduce((s, o) => s + o.balanceDue, 0)
    };
  });

  // Orders by Status (Donut chart data, strictly deduplicated by canonical stage key)
  const statusCounts: Record<string, number> = {};
  scopedOrders.forEach((o) => {
    const canonicalStage = normalizeStageKey(o.stage);
    statusCounts[canonicalStage] = (statusCounts[canonicalStage] || 0) + 1;
  });

  const ordersByStatus = Object.entries(statusCounts)
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => b.value - a.value);

  // Top Garments / Products (Bar chart data with EN + BN labels, scoped to timeframe)
  const garmentRevenueMap: Record<
    string,
    { garment: string; garmentEn: string; garmentBn: string; totalRevenue: number; orderCount: number }
  > = {};
  scopedOrders.forEach((o) => {
    const key = o.itemNameEn;
    if (!garmentRevenueMap[key]) {
      garmentRevenueMap[key] = {
        garment: o.itemNameEn,
        garmentEn: o.itemNameEn,
        garmentBn: o.itemNameBn,
        totalRevenue: 0,
        orderCount: 0
      };
    }
    garmentRevenueMap[key].totalRevenue += o.amount;
    garmentRevenueMap[key].orderCount += 1;
  });

  const topGarmentsChart = Object.values(garmentRevenueMap)
    .sort((a, b) => b.totalRevenue - a.totalRevenue)
    .slice(0, 6);

  // Top Customers (scoped to timeframe)
  const customerLTVMap: Record<
    string,
    { name: string; phone: string; ordersCount: number; lifetimeValue: number }
  > = {};
  scopedOrders.forEach((o) => {
    const key = o.customerPhone !== 'N/A' ? o.customerPhone : o.customerName;
    if (!customerLTVMap[key]) {
      customerLTVMap[key] = {
        name: o.customerName,
        phone: o.customerPhone,
        ordersCount: 0,
        lifetimeValue: 0
      };
    }
    customerLTVMap[key].ordersCount += 1;
    customerLTVMap[key].lifetimeValue += o.amount;
  });

  const topCustomers = Object.values(customerLTVMap)
    .sort((a, b) => b.lifetimeValue - a.lifetimeValue)
    .slice(0, 10);

  const canonicalCounts = computeAdminCounts(data);

  res.json({
    timeframe,
    counts: canonicalCounts,
    summary: {
      dailyRevenue,
      weeklyRevenue,
      monthlyRevenue,
      totalOrders: activeUnifiedOrders.length,
      allOrdersCount: allUnifiedOrders.length,
      totalRevenue,
      dailyItemCost,
      weeklyItemCost,
      monthlyItemCost,
      totalItemCost,
      dailyExpenses,
      weeklyExpenses,
      monthlyExpenses,
      totalExpenses,
      dailyGrossProfit: roundMoney(dailyRevenue - dailyItemCost),
      weeklyGrossProfit: roundMoney(weeklyRevenue - weeklyItemCost),
      monthlyGrossProfit: roundMoney(monthlyRevenue - monthlyItemCost),
      totalGrossProfit: roundMoney(totalRevenue - totalItemCost),
      dailyProfit: roundMoney(dailyRevenue - dailyItemCost - dailyExpenses),
      weeklyProfit: roundMoney(weeklyRevenue - weeklyItemCost - weeklyExpenses),
      monthlyProfit: roundMoney(monthlyRevenue - monthlyItemCost - monthlyExpenses),
      netProfit: roundMoney(totalRevenue - totalItemCost - totalExpenses),
      activeRevenue,
      activeItemCost,
      activeGrossProfit: marginAvailable ? activeGrossProfit : null,
      activeExpenses,
      activeProfit: marginAvailable ? activeProfit : null,
      marginAvailable,
      missingCostItemsCount,
      activeOrders: scopedOrders.length,
      activeCollected,
      activeDue,
      refundedOrdersCount,
      refundedAmount,
      cancelledOrdersCount,
      cancelledAmount,
      lifetimeRefundedOrdersCount,
      lifetimeRefundedAmount,
      lifetimeCancelledOrdersCount,
      pendingPaymentsCount,
      allExpensesCount: allExpenses.length
    },
    itemCostBreakdown,
    divisionBreakdown,
    paymentMethodBreakdown,
    expenses: scopedExpenses,
    ordersByStatus,
    topGarmentsChart,
    topCustomers
  });
});

// POST /api/admin/expenses - Add new workshop/business expense
adminRouter.post('/expenses', requirePermission('reports', 'create'), (req: AuthenticatedRequest, res: Response) => {
  const { title, category, amount, date, notes } = req.body || {};
  const cleanTitle = String(title || '').trim().slice(0, 160);
  const numericAmount = Number(amount);

  if (!cleanTitle || !Number.isFinite(numericAmount) || numericAmount <= 0 || numericAmount > 100000000) {
    return res.status(400).json({ error: 'Valid expense title and positive amount are required' });
  }

  const safeCategory: ExpenseCategory = normalizeExpenseCategory(category);
  const rawDate = String(date || '').trim();
  const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate)
    ? rawDate
    : new Date().toISOString().split('T')[0];

  const newExpense = {
    id: 'exp-' + Date.now().toString(36),
    title: cleanTitle,
    category: safeCategory,
    amount: Math.round(numericAmount * 100) / 100,
    date: safeDate,
    notes: notes ? String(notes).trim().slice(0, 400) : '',
    recordedBy: req.user?.name || 'Shop Master'
  };

  db.mutate((data) => {
    if (!data.expenses) data.expenses = [];
    data.expenses.unshift(newExpense);
  });

  res.status(201).json({ message: 'Expense recorded', expense: newExpense, expenses: db.getData().expenses });
});

// PUT /api/admin/expenses/:id - Update an existing expense record
adminRouter.put('/expenses/:id', requirePermission('reports', 'edit'), (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const { title, category, amount, date, notes } = req.body || {};
  const cleanTitle = String(title || '').trim().slice(0, 160);
  const numericAmount = Number(amount);

  if (!cleanTitle || !Number.isFinite(numericAmount) || numericAmount <= 0 || numericAmount > 100000000) {
    return res.status(400).json({ error: 'Valid expense title and positive amount are required' });
  }

  const safeCategory: ExpenseCategory = normalizeExpenseCategory(category);
  const rawDate = String(date || '').trim();
  const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate)
    ? rawDate
    : new Date().toISOString().split('T')[0];

  let updatedExpense: any = null;
  db.mutate((data) => {
    if (!data.expenses) data.expenses = [];
    const target = data.expenses.find((e: any) => e.id === id);
    if (!target) return;
    target.title = cleanTitle;
    target.category = safeCategory;
    target.amount = Math.round(numericAmount * 100) / 100;
    target.date = safeDate;
    target.notes = notes !== undefined ? String(notes).trim().slice(0, 400) : target.notes || '';
    (target as any).updatedAt = new Date().toISOString();
    (target as any).updatedBy = req.user?.name || 'Shop Master';
    updatedExpense = target;
  });

  if (!updatedExpense) {
    return res.status(404).json({ error: 'Expense record not found' });
  }

  res.json({ message: 'Expense updated', expense: updatedExpense, expenses: db.getData().expenses });
});

// DELETE /api/admin/expenses/:id - Delete an expense record
adminRouter.delete('/expenses/:id', requirePermission('reports', 'delete'), (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  let removed = false;
  db.mutate((data) => {
    if (!data.expenses) data.expenses = [];
    const before = data.expenses.length;
    data.expenses = data.expenses.filter((e: any) => e.id !== id);
    removed = data.expenses.length < before;
  });
  if (!removed) {
    return res.status(404).json({ error: 'Expense record not found' });
  }
  res.json({ message: 'Expense deleted', expenses: db.getData().expenses });
});

// GET /api/admin/settings - Atelier & Shop settings + SMS Templates
adminRouter.get('/settings', requirePermission('settings', 'view'), (req: AuthenticatedRequest, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  const settings = db.getData().settings;
  res.json({ settings });
});

// PUT /api/admin/settings - Update settings (Delivery charges, Measurement fee, SMS templates, Business info)
adminRouter.put('/settings', requirePermission('settings', 'edit'), (req: AuthenticatedRequest, res: Response) => {
  const updates = req.body && typeof req.body === 'object' ? { ...req.body } : {};

  // Sanitize & bound string contact, hours, and SMS template fields
  const stringFieldMaxLengths: Record<string, number> = {
    shopName: 140,
    hotline: 60,
    whatsappNumber: 40,
    email: 120,
    address: 280,
    addressBn: 280,
    showroomAddress: 280,
    showroomAddressBn: 280,
    businessHoursEn: 120,
    businessHoursBn: 120,
    shopCity: 80,
    shopArea: 120,
    smsTemplateConfirmation: 500,
    smsTemplateFabricPicked: 500,
    smsTemplateInStitching: 500,
    smsTemplateReadyForDelivery: 500,
    smsTemplateOutForDelivery: 500,
    smsTemplateDelivered: 500,
    smsTemplateCancelled: 500,
    smsTemplateAlterationUpdate: 500,
    brandLogoUrl: 600,
    manualBkashNumber: 30,
    manualNagadNumber: 30,
    manualBkashAccountType: 40,
    manualNagadAccountType: 40,
  };

  for (const [field, maxLen] of Object.entries(stringFieldMaxLengths)) {
    if (updates[field] !== undefined) {
      if (typeof updates[field] !== 'string') {
        return res.status(400).json({ error: `Invalid value for ${field}: must be text.` });
      }
      updates[field] = updates[field].trim().slice(0, maxLen);
    }
  }

  const toAsciiDigits = (val: string) =>
    val.replace(/[০-৯]/g, (ch) => String('০১২৩৪৫৬৭৮৯'.indexOf(ch)));

  for (const mfsField of ['manualBkashNumber', 'manualNagadNumber'] as const) {
    if (updates[mfsField]) {
      updates[mfsField] = toAsciiDigits(updates[mfsField]);
      const mfsDigits = updates[mfsField].replace(/\D/g, '');
      if (!/^[+\d\s\-()]+$/.test(updates[mfsField]) || mfsDigits.length < 11 || mfsDigits.length > 14) {
        return res.status(400).json({
          error: `Invalid ${mfsField === 'manualBkashNumber' ? 'bKash' : 'Nagad'} number. Use a valid Bangladeshi mobile number (e.g. 017XXXXXXXX) or leave blank to hide.`,
        });
      }
    }
  }

  if (updates.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(updates.email)) {
    return res.status(400).json({ error: 'Invalid email address format.' });
  }

  if (updates.hotline) {
    updates.hotline = toAsciiDigits(updates.hotline);
    const hotlineDigits = updates.hotline.replace(/\D/g, '');
    if (!/^[+\d\s\-()]+$/.test(updates.hotline) || hotlineDigits.length < 7 || hotlineDigits.length > 15) {
      return res.status(400).json({
        error: 'Invalid hotline phone number. Use 7 to 15 digits without letters (e.g. +880 17XXXXXXXX or 017XXXXXXXX).',
      });
    }
  }

  if (updates.whatsappNumber) {
    updates.whatsappNumber = toAsciiDigits(updates.whatsappNumber);
    const waDigits = updates.whatsappNumber.replace(/\D/g, '');
    if (!/^[+\d\s\-()]+$/.test(updates.whatsappNumber) || waDigits.length < 7 || waDigits.length > 15) {
      return res.status(400).json({
        error: 'Invalid WhatsApp phone number. Use 7 to 15 digits without letters (e.g. +880 17XXXXXXXX or 017XXXXXXXX).',
      });
    }
  }

  const nonNegativeNumericFields = [
    'standardDays',
    'expressDays',
    'urgentDays',
    'expressFee',
    'urgentFee',
    'standardPickupFee',
    'measurementFee',
    'expressMarkupPercent',
    'freePickupMinAmount',
    'localPickupFee',
    'chattogramCityDeliveryFee',
    'dhakaDeliveryFee',
    'nationwideCourierFee'
  ];

  for (const field of nonNegativeNumericFields) {
    if (updates[field] !== undefined) {
      const parsed = updates[field] === '' || updates[field] === null ? 0 : Number(updates[field]);
      if (!Number.isFinite(parsed) || parsed < 0) {
        return res.status(400).json({ error: `Invalid value for ${field}: must be 0 or greater.` });
      }
      updates[field] = parsed;
    }
  }

  if (updates.freeDeliveryAbove !== undefined) {
    if (updates.freeDeliveryAbove === null || updates.freeDeliveryAbove === '' || Number(updates.freeDeliveryAbove) === 0) {
      updates.freeDeliveryAbove = null;
      updates.freePickupMinAmount = 0;
    } else {
      const parsedThreshold = Number(updates.freeDeliveryAbove);
      if (!Number.isFinite(parsedThreshold) || parsedThreshold < 0) {
        return res.status(400).json({ error: 'Invalid value for freeDeliveryAbove: must be 0 (never) or a positive amount.' });
      }
      updates.freeDeliveryAbove = parsedThreshold;
      updates.freePickupMinAmount = parsedThreshold;
    }
  }

  if (updates.pickupServiceRadiusKm !== undefined) {
    const r = Number(updates.pickupServiceRadiusKm);
    if (!Number.isFinite(r) || r < 0.5 || r > 50) {
      return res.status(400).json({ error: 'Invalid pickupServiceRadiusKm: must be between 0.5 and 50 km.' });
    }
    updates.pickupServiceRadiusKm = r;
  }

  if (updates.shopLat !== undefined) {
    const lat = Number(updates.shopLat);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
      return res.status(400).json({ error: 'Invalid shopLat: must be a valid latitude between -90 and 90.' });
    }
    updates.shopLat = Number(lat.toFixed(6));
  }

  if (updates.shopLng !== undefined) {
    const lng = Number(updates.shopLng);
    if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
      return res.status(400).json({ error: 'Invalid shopLng: must be a valid longitude between -180 and 180.' });
    }
    updates.shopLng = Number(lng.toFixed(6));
  }

  const existingSettings: Record<string, any> = db.getData().settings || {};

  if (updates.freePickupZones !== undefined) {
    if (!Array.isArray(updates.freePickupZones)) {
      return res.status(400).json({ error: 'freePickupZones must be an array.' });
    }
    const refLat =
      typeof updates.shopLat === 'number' && Number.isFinite(updates.shopLat)
        ? updates.shopLat
        : typeof existingSettings.shopLat === 'number'
        ? existingSettings.shopLat
        : DEFAULT_SHOP_LAT;
    const refLng =
      typeof updates.shopLng === 'number' && Number.isFinite(updates.shopLng)
        ? updates.shopLng
        : typeof existingSettings.shopLng === 'number'
        ? existingSettings.shopLng
        : DEFAULT_SHOP_LNG;

    const seenZoneNames = new Set<string>();
    const sanitizedZones: any[] = [];
    for (let index = 0; index < updates.freePickupZones.length; index++) {
      const z = updates.freePickupZones[index];
      if (!z || typeof z !== 'object') {
        return res.status(400).json({
          error: 'Each pickup zone must be a valid object.',
          code: 'INVALID_ZONE_DATA',
        });
      }
      const rawEn = String(z.nameEn || '').trim();
      const rawBn = String(z.nameBn || '').trim();
      if (!rawEn && !rawBn) {
        return res.status(400).json({
          error: 'Zone name is required.',
          code: 'INVALID_ZONE_DATA',
        });
      }
      const nameEn = (rawEn || rawBn).slice(0, 120);
      const nameBn = (rawBn || rawEn).slice(0, 120);
      const districtId = String(z.districtId || 'chattogram').trim().toLowerCase();
      const thanaId = String(z.thanaId || 'oxygen_bayazid').trim();

      const enKey = `${districtId}::en::${nameEn.toLowerCase()}`;
      const bnKey = `${districtId}::bn::${nameBn.toLowerCase()}`;
      if (seenZoneNames.has(enKey) || seenZoneNames.has(bnKey)) {
        return res.status(400).json({
          error: `Duplicate zone name "${nameEn}" in the same district.`,
          code: 'DUPLICATE_ZONE_NAME',
        });
      }
      seenZoneNames.add(enKey);
      seenZoneNames.add(bnKey);

      const hasLatInput = z.lat !== undefined && z.lat !== null && String(z.lat).trim() !== '';
      const hasLngInput = z.lng !== undefined && z.lng !== null && String(z.lng).trim() !== '';
      if (hasLatInput !== hasLngInput) {
        return res.status(400).json({
          error: `Zone "${nameEn}" must include both latitude and longitude together.`,
          code: 'INVALID_ZONE_COORDINATES',
        });
      }
      let lat: number | undefined = undefined;
      let lng: number | undefined = undefined;
      if (hasLatInput && hasLngInput) {
        const parsedLat = Number(z.lat);
        const parsedLng = Number(z.lng);
        if (
          !Number.isFinite(parsedLat) ||
          !Number.isFinite(parsedLng) ||
          parsedLat < -90 ||
          parsedLat > 90 ||
          parsedLng < -180 ||
          parsedLng > 180
        ) {
          return res.status(400).json({
            error: `Zone "${nameEn}" has invalid GPS coordinates (lat -90..90, lng -180..180).`,
            code: 'INVALID_ZONE_COORDINATES',
          });
        }
        lat = Number(parsedLat.toFixed(6));
        lng = Number(parsedLng.toFixed(6));
      }

      const cleanId = String(
        z.id || `free_zone_${index}_${nameEn.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`
      ).trim();
      const approxDistanceKm =
        typeof lat === 'number' && typeof lng === 'number'
          ? calculateHaversineDistanceKm(refLat, refLng, lat, lng)
          : typeof z.approxDistanceKm === 'number' && Number.isFinite(z.approxDistanceKm)
          ? Math.max(0, Number(z.approxDistanceKm))
          : undefined;
      const customFee =
        z.customFee !== undefined && z.customFee !== '' && z.customFee !== null && Number.isFinite(Number(z.customFee))
          ? Math.max(0, Number(z.customFee))
          : undefined;
      const zoneRadiusKm =
        z.zoneRadiusKm !== undefined && z.zoneRadiusKm !== '' && z.zoneRadiusKm !== null && Number.isFinite(Number(z.zoneRadiusKm))
          ? Math.min(25, Math.max(0.2, Number(z.zoneRadiusKm)))
          : 1.0;

      sanitizedZones.push({
        id: cleanId,
        nameEn,
        nameBn,
        districtId,
        thanaId,
        enabled: z.enabled !== false,
        ...(customFee !== undefined ? { customFee } : {}),
        zoneRadiusKm,
        ...(lat !== undefined ? { lat } : {}),
        ...(lng !== undefined ? { lng } : {}),
        ...(approxDistanceKm !== undefined ? { approxDistanceKm } : {}),
      });
    }

    const effectiveLocalFee =
      typeof updates.localPickupFee === 'number'
        ? updates.localPickupFee
        : typeof existingSettings.localPickupFee === 'number'
        ? existingSettings.localPickupFee
        : 0;
    updates.freePickupZones = sanitizedZones;
    updates.activeZones = sanitizedZones
      .filter((z: any) => z.enabled)
      .map((z: any) => {
        const distPart = typeof z.approxDistanceKm === 'number' ? ` (${z.approxDistanceKm.toFixed(1)} km)` : '';
        const zoneFee = typeof z.customFee === 'number' ? z.customFee : effectiveLocalFee;
        const feePart = zoneFee > 0 ? ` · ৳${zoneFee}` : ' · Free';
        return `${z.nameEn}${distPart}${feePart}`;
      });
  }

  if (updates.codAllowedDistricts !== undefined) {
    if (!Array.isArray(updates.codAllowedDistricts)) {
      return res.status(400).json({ error: 'codAllowedDistricts must be an array of Bangladesh district IDs.' });
    }
    updates.codAllowedDistricts = sanitizeCodAllowedDistricts(updates.codAllowedDistricts) ?? [];
  }

  const effectiveZonesForCleanup = Array.isArray(updates.freePickupZones)
    ? updates.freePickupZones
    : Array.isArray(existingSettings.freePickupZones)
    ? existingSettings.freePickupZones
    : undefined;

  if (updates.disabledDistricts !== undefined) {
    if (!Array.isArray(updates.disabledDistricts)) {
      return res.status(400).json({ error: 'disabledDistricts must be an array of Bangladesh district IDs.' });
    }
    updates.disabledDistricts = sanitizeDisabledDistricts(updates.disabledDistricts);
  }

  if (updates.disabledThanas !== undefined) {
    if (!Array.isArray(updates.disabledThanas)) {
      return res.status(400).json({ error: 'disabledThanas must be an array of canonical district:thana keys.' });
    }
    updates.disabledThanas = sanitizeDisabledThanas(updates.disabledThanas);
  }

  if (updates.disabledLocalZoneIds !== undefined) {
    if (!Array.isArray(updates.disabledLocalZoneIds)) {
      return res.status(400).json({ error: 'disabledLocalZoneIds must be an array of local zone IDs.' });
    }
    updates.disabledLocalZoneIds = sanitizeDisabledLocalZoneIds(
      updates.disabledLocalZoneIds,
      effectiveZonesForCleanup
    );
  } else if (Array.isArray(updates.freePickupZones) && Array.isArray(existingSettings.disabledLocalZoneIds)) {
    // Auto-clean stale IDs when an Admin deletes a local zone without resending disabledLocalZoneIds
    updates.disabledLocalZoneIds = sanitizeDisabledLocalZoneIds(
      existingSettings.disabledLocalZoneIds,
      updates.freePickupZones
    );
  }

  if (updates.disabledAreaNoticeEn !== undefined) {
    updates.disabledAreaNoticeEn = sanitizeDisabledAreaNotice(updates.disabledAreaNoticeEn);
  }

  if (updates.disabledAreaNoticeBn !== undefined) {
    updates.disabledAreaNoticeBn = sanitizeDisabledAreaNotice(updates.disabledAreaNoticeBn);
  }

  if (updates.shopFabricAdvanceEnabled !== undefined) {
    if (typeof updates.shopFabricAdvanceEnabled !== 'boolean') {
      return res.status(400).json({ error: 'shopFabricAdvanceEnabled must be a boolean.' });
    }
  }

  if (updates.shopFabricAdvancePercent !== undefined) {
    const rawPct = Number(updates.shopFabricAdvancePercent);
    if (!Number.isFinite(rawPct)) {
      return res.status(400).json({ error: 'shopFabricAdvancePercent must be a valid number between 0 and 100.' });
    }
    updates.shopFabricAdvancePercent = sanitizeShopFabricAdvancePercent(rawPct);
  }

  if (updates.mapsQuotaEnabled !== undefined) {
    if (typeof updates.mapsQuotaEnabled !== 'boolean') {
      return res.status(400).json({ error: 'mapsQuotaEnabled must be a boolean.' });
    }
  }

  if (updates.mapsDailyGlobalLimit !== undefined) {
    const rawGlobal = Number(updates.mapsDailyGlobalLimit);
    if (!Number.isFinite(rawGlobal) || rawGlobal < 20 || rawGlobal > 10000) {
      return res.status(400).json({ error: 'mapsDailyGlobalLimit must be a number between 20 and 10000.' });
    }
    updates.mapsDailyGlobalLimit = sanitizeMapsGlobalLimit(rawGlobal);
  }

  if (updates.mapsDailyPerUserLimit !== undefined) {
    const rawPerUser = Number(updates.mapsDailyPerUserLimit);
    if (!Number.isFinite(rawPerUser) || rawPerUser < 1 || rawPerUser > 100) {
      return res.status(400).json({ error: 'mapsDailyPerUserLimit must be a number between 1 and 100.' });
    }
    updates.mapsDailyPerUserLimit = sanitizeMapsPerUserLimit(rawPerUser);
  }

  if (updates.advancePaymentRules !== undefined) {
    if (!updates.advancePaymentRules || typeof updates.advancePaymentRules !== 'object' || Array.isArray(updates.advancePaymentRules)) {
      return res.status(400).json({ error: 'advancePaymentRules must be an object.' });
    }
    const existingRules = resolveAdvancePaymentRules(existingSettings);
    const sanitizedRules: Record<string, any> = {
      shopFabric: { ...existingRules.shopFabric },
      clothes: { ...existingRules.clothes },
      accessories: { ...existingRules.accessories },
    };
    const allowedModes = new Set(['percentage', 'delivery_charge', 'fixed']);
    for (const div of ADVANCE_RULE_DIVISIONS) {
      const incomingRule = updates.advancePaymentRules[div];
      if (incomingRule === undefined) continue;
      if (!incomingRule || typeof incomingRule !== 'object' || Array.isArray(incomingRule)) {
        return res.status(400).json({ error: `advancePaymentRules.${div} must be an object.` });
      }
      if (incomingRule.enabled !== undefined && typeof incomingRule.enabled !== 'boolean') {
        return res.status(400).json({ error: `advancePaymentRules.${div}.enabled must be a boolean.` });
      }
      if (incomingRule.mode !== undefined && !allowedModes.has(incomingRule.mode)) {
        return res.status(400).json({ error: `advancePaymentRules.${div}.mode must be percentage, delivery_charge, or fixed.` });
      }
      if (incomingRule.percent !== undefined && !Number.isFinite(Number(incomingRule.percent))) {
        return res.status(400).json({ error: `advancePaymentRules.${div}.percent must be a valid number.` });
      }
      if (incomingRule.fixedAmount !== undefined && !Number.isFinite(Number(incomingRule.fixedAmount))) {
        return res.status(400).json({ error: `advancePaymentRules.${div}.fixedAmount must be a valid number.` });
      }
      sanitizedRules[div] = {
        enabled:
          typeof incomingRule.enabled === 'boolean'
            ? incomingRule.enabled
            : sanitizedRules[div].enabled,
        mode:
          incomingRule.mode !== undefined
            ? sanitizeAdvanceMode(incomingRule.mode, sanitizedRules[div].mode)
            : sanitizedRules[div].mode,
        percent:
          incomingRule.percent !== undefined
            ? sanitizeShopFabricAdvancePercent(incomingRule.percent)
            : sanitizedRules[div].percent,
        fixedAmount:
          incomingRule.fixedAmount !== undefined
            ? sanitizeAdvanceFixedAmount(incomingRule.fixedAmount, sanitizedRules[div].fixedAmount)
            : sanitizedRules[div].fixedAmount,
      };
    }
    updates.advancePaymentRules = sanitizedRules;
    updates.shopFabricAdvanceEnabled = sanitizedRules.shopFabric.enabled;
    updates.shopFabricAdvancePercent = sanitizedRules.shopFabric.percent;
  } else if (
    updates.shopFabricAdvanceEnabled !== undefined ||
    updates.shopFabricAdvancePercent !== undefined
  ) {
    const existingRules = resolveAdvancePaymentRules(existingSettings);
    updates.advancePaymentRules = {
      ...existingRules,
      shopFabric: {
        ...existingRules.shopFabric,
        enabled:
          typeof updates.shopFabricAdvanceEnabled === 'boolean'
            ? updates.shopFabricAdvanceEnabled
            : existingRules.shopFabric.enabled,
        percent:
          typeof updates.shopFabricAdvancePercent === 'number'
            ? updates.shopFabricAdvancePercent
            : existingRules.shopFabric.percent,
      },
    };
  }

  if (updates.alterationEnabled !== undefined) {
    if (typeof updates.alterationEnabled !== 'boolean') {
      return res.status(400).json({ error: 'alterationEnabled must be a boolean.' });
    }
  }

  if (updates.alterationWindowDays !== undefined) {
    const rawWin = Number(updates.alterationWindowDays);
    if (!Number.isFinite(rawWin) || rawWin < 0 || rawWin > 30) {
      return res.status(400).json({ error: 'alterationWindowDays must be a number between 0 and 30.' });
    }
    updates.alterationWindowDays = Math.round(rawWin);
  }

  if (updates.brandLogoUrl !== undefined) {
    const cleanLogo = String(updates.brandLogoUrl || '').trim();
    if (cleanLogo) {
      const isLocalUpload =
        /^\/uploads\/[a-zA-Z0-9._/-]+$/.test(cleanLogo) && !cleanLogo.includes('..');
      let isHttpUrl = false;
      try {
        const parsed = new URL(cleanLogo);
        isHttpUrl =
          (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
          Boolean(parsed.hostname) &&
          parsed.hostname.includes('.');
      } catch {
        isHttpUrl = false;
      }
      if (!isLocalUpload && !isHttpUrl) {
        return res.status(400).json({
          error: 'Invalid brandLogoUrl. Use an uploaded image or http(s) URL.',
          code: 'INVALID_BRAND_LOGO_URL',
        });
      }
    }
    updates.brandLogoUrl = cleanLogo;
  }

  if (updates.socialLinks !== undefined) {
    if (!updates.socialLinks || typeof updates.socialLinks !== 'object' || Array.isArray(updates.socialLinks)) {
      return res.status(400).json({ error: 'socialLinks must be an object.' });
    }
    const cleanSocial: Record<string, string> = {};
    const socialLabels: Record<string, string> = {
      facebook: 'Facebook',
      instagram: 'Instagram',
      youtube: 'YouTube',
      tiktok: 'TikTok',
    };
    for (const key of ['facebook', 'instagram', 'youtube', 'tiktok']) {
      const rawVal = String(updates.socialLinks[key] || '').trim().slice(0, 300);
      if (!rawVal) {
        cleanSocial[key] = '';
        continue;
      }
      if (/\s/.test(rawVal)) {
        return res.status(400).json({
          error: `Invalid ${socialLabels[key]} URL. Remove spaces and provide a valid https:// link.`,
          code: 'INVALID_SOCIAL_URL',
          field: key,
        });
      }
      const schemeMatch = rawVal.match(/^([a-zA-Z][a-zA-Z0-9+.-]*):/);
      if (schemeMatch && !/^https?$/i.test(schemeMatch[1])) {
        return res.status(400).json({
          error: `Unsupported URL protocol for ${socialLabels[key]}. Only http:// and https:// links are allowed.`,
          code: 'INVALID_SOCIAL_URL',
          field: key,
        });
      }
      const normalizedCandidate = schemeMatch ? rawVal : `https://${rawVal}`;
      try {
        const parsed = new URL(normalizedCandidate);
        const host = parsed.hostname.toLowerCase();
        const isSafeHost =
          Boolean(host) &&
          host.includes('.') &&
          !host.startsWith('.') &&
          !host.endsWith('.') &&
          host !== 'localhost' &&
          !/^127\./.test(host);
        if ((parsed.protocol !== 'https:' && parsed.protocol !== 'http:') || !isSafeHost) {
          return res.status(400).json({
            error: `Invalid ${socialLabels[key]} URL. Please enter a valid website link (e.g. https://facebook.com/yourpage).`,
            code: 'INVALID_SOCIAL_URL',
            field: key,
          });
        }
        cleanSocial[key] = parsed.toString();
      } catch {
        return res.status(400).json({
          error: `Invalid ${socialLabels[key]} URL. Please enter a valid website link (e.g. https://facebook.com/yourpage).`,
          code: 'INVALID_SOCIAL_URL',
          field: key,
        });
      }
    }
    updates.socialLinks = cleanSocial;
  }

  if (updates.policyPages !== undefined) {
    if (!updates.policyPages || typeof updates.policyPages !== 'object' || Array.isArray(updates.policyPages)) {
      return res.status(400).json({ error: 'policyPages must be an object.' });
    }
    const existingPolicies = existingSettings.policyPages && typeof existingSettings.policyPages === 'object'
      ? { ...existingSettings.policyPages }
      : {};
    for (const pKey of ['about', 'shipping', 'refund', 'privacy', 'terms']) {
      if (Object.prototype.hasOwnProperty.call(updates.policyPages, pKey)) {
        const entry = updates.policyPages[pKey];
        if (entry === null) {
          delete existingPolicies[pKey];
        } else if (typeof entry === 'object' && !Array.isArray(entry)) {
          const titleEn = String(entry.titleEn || '').trim().slice(0, 160);
          const titleBn = String(entry.titleBn || '').trim().slice(0, 160);
          const bodyEn = String(entry.bodyEn || '').trim().slice(0, 12000);
          const bodyBn = String(entry.bodyBn || '').trim().slice(0, 12000);
          if (!titleEn && !titleBn && !bodyEn && !bodyBn) {
            delete existingPolicies[pKey];
          } else {
            existingPolicies[pKey] = {
              titleEn,
              titleBn,
              bodyEn,
              bodyBn,
              updatedAt: new Date().toISOString(),
            };
          }
        }
      }
    }
    updates.policyPages = existingPolicies;
  }

  if (updates.homepageCustomization !== undefined) {
    if (
      !updates.homepageCustomization ||
      typeof updates.homepageCustomization !== 'object' ||
      Array.isArray(updates.homepageCustomization)
    ) {
      return res.status(400).json({ error: 'homepageCustomization must be an object.' });
    }

    let serializedSize = 0;
    try {
      serializedSize = Buffer.byteLength(JSON.stringify(updates.homepageCustomization), 'utf8');
    } catch {
      return res.status(400).json({ error: 'homepageCustomization contains invalid JSON data.' });
    }
    if (serializedSize > 250 * 1024) {
      return res.status(400).json({ error: 'homepageCustomization exceeds the maximum allowed size (250KB).' });
    }

    const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
    const isSafeCustomNavUrl = (val: string): boolean => {
      if (!val) return true;
      if (val.startsWith('/') && !val.startsWith('//') && !val.includes('..')) {
        return true;
      }
      try {
        const parsed = new URL(val);
        return parsed.protocol === 'https:' || parsed.protocol === 'http:';
      } catch {
        return false;
      }
    };
    const isSafeImageAssetUrl = (val: string): boolean => {
      if (!val) return true;
      if (/^\/uploads\/[a-zA-Z0-9._/-]+$/.test(val) && !val.includes('..')) {
        return true;
      }
      try {
        const parsed = new URL(val);
        return parsed.protocol === 'https:' || parsed.protocol === 'http:';
      } catch {
        return false;
      }
    };

    let validationError: string | null = null;
    const sanitizeNode = (node: any, depth: number, keyName?: string): any => {
      if (validationError) return undefined;
      if (depth > 12) {
        validationError = 'homepageCustomization nesting depth is too deep.';
        return undefined;
      }
      if (node === null || typeof node === 'boolean' || typeof node === 'number') {
        return typeof node === 'number' && !Number.isFinite(node) ? 0 : node;
      }
      if (typeof node === 'string') {
        const trimmed = node.slice(0, 4000);
        const lowerKey = (keyName || '').toLowerCase();
        if (lowerKey === 'customurl' || lowerKey === 'buttoncustomurl') {
          const cleanUrl = trimmed.trim();
          if (!isSafeCustomNavUrl(cleanUrl)) {
            validationError = `Invalid ${keyName}: only relative paths (/...) or http(s) URLs are allowed.`;
            return undefined;
          }
          return cleanUrl;
        }
        if (lowerKey.endsWith('imageurl')) {
          const cleanImg = trimmed.trim();
          if (!isSafeImageAssetUrl(cleanImg)) {
            validationError = `Invalid ${keyName}: only uploaded images (/uploads/...) or http(s) URLs are allowed.`;
            return undefined;
          }
          return cleanImg;
        }
        return trimmed;
      }
      if (Array.isArray(node)) {
        return node.slice(0, 80).map((item) => sanitizeNode(item, depth + 1));
      }
      if (typeof node === 'object') {
        const cleanObj: Record<string, any> = {};
        for (const [k, v] of Object.entries(node)) {
          if (FORBIDDEN_KEYS.has(k)) continue;
          const sanitizedVal = sanitizeNode(v, depth + 1, k);
          if (validationError) return undefined;
          if (sanitizedVal !== undefined) {
            cleanObj[k] = sanitizedVal;
          }
        }
        return cleanObj;
      }
      return undefined;
    };

    const sanitizedHomepage = sanitizeNode(updates.homepageCustomization, 0);
    if (validationError || !sanitizedHomepage || typeof sanitizedHomepage !== 'object') {
      return res.status(400).json({ error: validationError || 'Invalid homepageCustomization payload.' });
    }
    updates.homepageCustomization = sanitizedHomepage;
  }

  let updatedSettings: any = null;
  const changedKeys = Object.keys(updates).slice(0, 10);
  const isHomepagePublish = updates.homepageCustomization !== undefined;
  db.mutate(data => {
    const beforeSnapshot: Record<string, any> = {};
    const afterSnapshot: Record<string, any> = {};
    for (const k of changedKeys) {
      if (k === 'homepageCustomization') {
        beforeSnapshot.homepagePublishedAt = (data.settings as any)?.homepagePublishedAt || null;
        afterSnapshot.homepagePublishedAt = new Date().toISOString();
      } else {
        beforeSnapshot[k] = (data.settings as any)?.[k];
        afterSnapshot[k] = updates[k];
      }
    }
    data.settings = {
      ...data.settings,
      ...updates,
      ...(isHomepagePublish ? { homepagePublishedAt: new Date().toISOString() } : {}),
    };
    updatedSettings = data.settings;
    appendAuditLog(data, {
      category: 'settings',
      action: isHomepagePublish ? 'homepage_published' : 'settings_updated',
      targetId: isHomepagePublish ? 'homepage_customization' : 'shop_settings',
      targetLabel: isHomepagePublish ? 'Homepage Design' : 'Shop Settings',
      summary: isHomepagePublish
        ? `Published homepage customization (${changedKeys.join(', ')})`
        : `Updated shop settings (${changedKeys.join(', ')})`,
      actorId: req.user?.id,
      actorName: req.user?.name || req.user?.email || 'Admin',
      actorRole: req.user?.role,
      before: beforeSnapshot,
      after: afterSnapshot,
    });
  });

  invalidateCatalogCache();
  res.setHeader('Cache-Control', 'no-store');
  res.json({ message: 'Settings saved', settings: updatedSettings });
});

// GET /api/admin/pickups - Doorstep fabric & sample pickups (strictly mutually exclusive with Delivery)
adminRouter.get('/pickups', requirePermission('orders', 'view'), (req: AuthenticatedRequest, res: Response) => {
  const data = db.getData();
  const activePickups = (data.pickups || []).filter(p => isPickupEligibleForQueue(p, data));

  const pickups = activePickups.map(p => {
    const order = (data.orders || []).find(o => o.id === p.order_id || o.orderNumber === p.order_number || o.id === p.orderId || o.orderNumber === p.orderNumber);
    const hasSampleRunner =
      order?.measurementMethod === 'reference_sample' &&
      order?.referenceClothDetails?.pickupMode !== 'photo_only' &&
      !order?.referenceClothDetails?.usePhotoAndDimensionsOnly;
    const isShopFabric = order?.fabricDetails?.fabricSource === 'shop_fabric' || order?.orderType === 'fabric_and_tailoring';
    const sampleAddr = hasSampleRunner ? order?.referenceClothDetails?.samplePickupAddress : undefined;

    const pickupKind: 'own_fabric' | 'sample_garment' | 'fabric_and_sample' =
      p.pickupKind ||
      (hasSampleRunner
        ? isShopFabric
          ? 'sample_garment'
          : 'fabric_and_sample'
        : 'own_fabric');

    const phone =
      p.customerPhone ||
      p.phone ||
      p.customer_phone ||
      sampleAddr?.phone ||
      order?.customerPhone ||
      order?.pickupAddress?.phone ||
      '01700000000';
    const scheduledDate =
      p.scheduledDate ||
      p.preferred_date ||
      p.preferredDate ||
      sampleAddr?.pickupDate ||
      order?.pickupAddress?.pickupDate ||
      'Today';
    const slotKey =
      p.preferred_slot ||
      p.preferredSlot ||
      sampleAddr?.pickupSlot ||
      order?.pickupAddress?.pickupSlot ||
      'morning';
    const slot = p.slot || p.timeSlot || p.preferred_slot || p.preferredSlot || sampleAddr?.pickupSlot || order?.pickupAddress?.pickupSlot || 'morning';
    const fabricNotes =
      p.fabricNotes ||
      p.fabric_notes ||
      p.notes ||
      (pickupKind === 'sample_garment'
        ? order?.referenceClothDetails?.description || 'Sample item for doorstep rider collection'
        : order?.fabricNotes || order?.notes || 'Customer providing fabric');
    const address =
      p.address ||
      p.pickup_address ||
      (sampleAddr?.streetAddress
        ? `${sampleAddr.streetAddress}${sampleAddr.apartmentFloor ? `, ${sampleAddr.apartmentFloor}` : ''}`
        : order?.pickupAddress
        ? `${order.pickupAddress.streetAddress}, ${order.pickupAddress.area}`
        : 'Oxygen, Chattogram');
    const area =
      p.area ||
      order?.referenceClothDetails?.selectedPickupZoneName ||
      sampleAddr?.area ||
      order?.pickupAddress?.area ||
      'Oxygen, Chattogram';
    const isSafePickupPhoto = (src: unknown): src is string => {
      if (typeof src !== 'string') return false;
      const s = src.trim();
      if (!s) return false;
      return (
        s.startsWith('/uploads/') ||
        s.startsWith('https://') ||
        s.startsWith('http://') ||
        /^data:image\/(png|jpe?g|webp|gif);base64,/i.test(s)
      );
    };
    const dedupeSafePhotos = (list: unknown[]): string[] => {
      const seen = new Set<string>();
      const out: string[] = [];
      for (const item of list) {
        if (!isSafePickupPhoto(item)) continue;
        const clean = item.trim();
        if (!seen.has(clean)) {
          seen.add(clean);
          out.push(clean);
        }
      }
      return out;
    };

    const rawSamplePhotos = [
      ...(Array.isArray(p.samplePhotos) ? p.samplePhotos : []),
      ...(Array.isArray(order?.referenceClothDetails?.samplePhotos)
        ? order.referenceClothDetails.samplePhotos
        : []),
      ...(order?.referenceClothDetails?.samplePhotoUrl ? [order.referenceClothDetails.samplePhotoUrl] : []),
    ];
    const samplePhotos = dedupeSafePhotos(rawSamplePhotos);

    const rawFabricPhotos = [
      ...(Array.isArray(p.fabricPhotos) ? p.fabricPhotos : []),
      ...(Array.isArray(order?.fabricDetails?.fabricPhotos)
        ? order.fabricDetails.fabricPhotos
        : []),
      ...(order?.fabricDetails?.fabricPhotoUrl ? [order.fabricDetails.fabricPhotoUrl] : []),
    ];
    const fabricPhotos = dedupeSafePhotos(rawFabricPhotos);

    const garmentNameEn = String(p.garmentNameEn || order?.garment?.nameEn || '').trim();
    const garmentNameBn = String(p.garmentNameBn || order?.garment?.nameBn || garmentNameEn).trim();
    const garmentQuantity = Math.max(1, Math.round(Number(p.garmentQuantity || order?.quantity || 1) || 1));

    const rawGaz = Number(
      p.fabricLengthGaz ??
        p.lengthGaz ??
        order?.fabricDetails?.lengthGaz ??
        order?.garment?.recommendedFabricGaz ??
        0
    );
    const fabricLengthGaz =
      pickupKind === 'sample_garment'
        ? null
        : Number.isFinite(rawGaz) && rawGaz > 0
        ? Number(rawGaz.toFixed(2))
        : null;
    const fabricType =
      pickupKind === 'sample_garment'
        ? ''
        : String(p.fabricType || order?.fabricDetails?.fabricType || '').trim();
    const fabricColor =
      pickupKind === 'sample_garment'
        ? ''
        : String(p.fabricColor || p.colorName || order?.fabricDetails?.colorName || '').trim();
    const samplePieceCount =
      pickupKind === 'sample_garment' || pickupKind === 'fabric_and_sample'
        ? Math.max(1, Math.round(Number(p.samplePieceCount || order?.referenceClothDetails?.pieceCount || 1) || 1))
        : 0;

    const shopSettings: Record<string, any> = data.settings || {};
    const shopLatRef = typeof shopSettings.shopLat === 'number' && Number.isFinite(shopSettings.shopLat)
      ? shopSettings.shopLat
      : DEFAULT_SHOP_LAT;
    const shopLngRef = typeof shopSettings.shopLng === 'number' && Number.isFinite(shopSettings.shopLng)
      ? shopSettings.shopLng
      : DEFAULT_SHOP_LNG;
    const customerLat =
      typeof p.customerLat === 'number' && Number.isFinite(p.customerLat)
        ? p.customerLat
        : typeof sampleAddr?.customerLat === 'number' && Number.isFinite(sampleAddr.customerLat)
        ? sampleAddr.customerLat
        : typeof order?.pickupAddress?.customerLat === 'number' && Number.isFinite(order.pickupAddress.customerLat)
        ? order.pickupAddress.customerLat
        : undefined;
    const customerLng =
      typeof p.customerLng === 'number' && Number.isFinite(p.customerLng)
        ? p.customerLng
        : typeof sampleAddr?.customerLng === 'number' && Number.isFinite(sampleAddr.customerLng)
        ? sampleAddr.customerLng
        : typeof order?.pickupAddress?.customerLng === 'number' && Number.isFinite(order.pickupAddress.customerLng)
        ? order.pickupAddress.customerLng
        : undefined;
    const distanceFromShopKm =
      typeof customerLat === 'number' && typeof customerLng === 'number'
        ? calculateHaversineDistanceKm(shopLatRef, shopLngRef, customerLat, customerLng)
        : typeof order?.pickupAddress?.distanceFromShopKm === 'number' && Number.isFinite(order.pickupAddress.distanceFromShopKm)
        ? order.pickupAddress.distanceFromShopKm
        : undefined;

    const formattedAddress =
      p.formattedAddress ||
      sampleAddr?.formattedAddress ||
      order?.pickupAddress?.formattedAddress ||
      address;

    const derivedLogisticsStatus =
      order?.logisticsStatus ||
      p.logisticsStatus ||
      (order?.currentStage === 'delivered'
        ? 'delivered'
        : order?.currentStage === 'out_for_delivery' || p.status === 'in_transit'
        ? 'on_the_way'
        : p.status === 'collected' || p.status === 'completed'
        ? 'picked_up'
        : 'assigned');

    return {
      ...p,
      pickupKind,
      garmentNameEn,
      garmentNameBn,
      garmentQuantity,
      fabricLengthGaz,
      lengthGaz: fabricLengthGaz ?? p.lengthGaz,
      fabricType,
      fabricColor,
      colorName: fabricColor || p.colorName,
      samplePieceCount,
      securityBagCode: p.securityBagCode || '',
      sampleTagNumber: p.sampleTagNumber || order?.referenceClothDetails?.tagNumber,
      sampleGarmentDescription: order?.referenceClothDetails?.description,
      samplePhotos,
      fabricPhotos,
      zoneName: order?.referenceClothDetails?.selectedPickupZoneName || area,
      orderNumber: p.orderNumber || p.order_number || order?.orderNumber || p.order_id || p.orderId,
      customerName: p.customerName || p.customer_name || sampleAddr?.fullName || order?.customerName || 'Customer',
      customerPhone: phone,
      phone,
      address,
      formattedAddress,
      pickup_address: address,
      area,
      customerLat,
      customerLng,
      pinQuality: (p as any).pinQuality || (order as any)?.pinQuality || 'verified',
      pinWarningNote: (p as any).pinWarningNote || (order as any)?.pinWarningNote || '',
      distanceFromShopKm,
      pickupRouteSummary: p.pickupRouteSummary || sampleAddr?.routeSummary || order?.pickupRouteSummary || order?.pickupAddress?.routeSummary,
      deliveryAddress: order?.deliveryAddress,
      deliveryRouteSummary: order?.deliveryRouteSummary || order?.deliveryAddress?.routeSummary,
      logisticsStatus: derivedLogisticsStatus,
      logisticsStatusHistory: order?.logisticsStatusHistory || [],
      slot,
      slotKey,
      preferredSlot: slot,
      scheduledDate,
      preferredDate: scheduledDate,
      fabricNotes,
      notes: fabricNotes,
      assignedRider: p.assignedRider || p.assigned_rider || order?.assignedRider || order?.assignedDeliveryMan?.name || '',
      assignedRiderId: p.assignedRiderId || order?.assignedRiderId || ''
    };
  });

  const isDeliveryActor = req.user?.role === 'staff' && isDeliveryStaffUser(req.user as any);
  const canViewAllLocalStops =
    req.user?.role === 'admin' || hasStaffCapability(req.user as any, 'canViewAllLocalStops');
  const redactContactGlobal = shouldRedactOrderContactForUser(req.user);

  let scopedPickups = pickups.map((item) => {
    const isAssignedToMe = isStopAssignedToRider(item, req.user, data);
    const enriched = { ...item, isAssignedToMe };
    if (isDeliveryActor) {
      return isAssignedToMe ? enriched : redactStopPii(enriched);
    }
    if (redactContactGlobal) {
      return redactStopPii(enriched);
    }
    return enriched;
  });

  // Delivery riders without explicit canViewAllLocalStops ONLY receive their own assigned stops
  if (isDeliveryActor && !canViewAllLocalStops) {
    scopedPickups = scopedPickups.filter((item) => item.isAssignedToMe);
  }

  const shopSettings: Record<string, any> = data.settings || {};
  const riders = getUnifiedActiveRiders(data);
  res.json({
    pickups: scopedPickups,
    riders,
    canViewAllLocalStops,
    shopLocation: {
      lat: typeof shopSettings.shopLat === 'number' && Number.isFinite(shopSettings.shopLat) ? shopSettings.shopLat : DEFAULT_SHOP_LAT,
      lng: typeof shopSettings.shopLng === 'number' && Number.isFinite(shopSettings.shopLng) ? shopSettings.shopLng : DEFAULT_SHOP_LNG,
      radiusKm: typeof shopSettings.pickupServiceRadiusKm === 'number' && Number.isFinite(shopSettings.pickupServiceRadiusKm) ? shopSettings.pickupServiceRadiusKm : 3,
      name: shopSettings.shopName || 'Digital Dorji Workshop',
    }
  });
});

// PUT /api/admin/pickups/:id/status - Update pickup status / rider & trigger alert
adminRouter.put('/pickups/:id/status', requirePermission('orders', 'edit'), (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const { status, assignedRider, followUpNote } = req.body;

  let updatedPickup: any = null;
  let updatedOrder: any = null;
  let createdNotif: any = null;
  let workshopStagePreserved = false;
  let transitionError: string | null = null;
  let forbiddenError: { error: string; code: string } | null = null;
  const actorName = req.user?.name || req.user?.email || 'Delivery Staff';
  const nowIso = new Date().toISOString();
  const isDeliveryActor = req.user?.role === 'staff' && isDeliveryStaffUser(req.user as any);
  const isWorkshopActor = req.user?.role === 'staff' && isWorkshopStaffUser(req.user as any);
  const canAssign = req.user?.role === 'admin' || hasStaffCapability(req.user as any, 'canAssignStaff');

  if (isWorkshopActor) {
    return res.status(403).json({
      error: 'Permission denied: Workshop staff cannot update doorstep pickup runs.',
      code: 'WORKSHOP_LOGISTICS_FORBIDDEN'
    });
  }

  const ADVANCED_ORDER_STAGES = new Set([
    'fabric_received_at_shop',
    'cutting_in_progress',
    'stitching_in_progress',
    'quality_and_ironing',
    'ready',
    'out_for_delivery',
    'delivered',
  ]);

  db.mutate(data => {
    if (!data.pickups) data.pickups = [];
    const pickup: any = data.pickups.find(
      p => p.id === id || p.order_id === id || p.orderId === id || p.orderNumber === id || p.order_number === id
    );
    if (!pickup) return;

    const order: any = data.orders.find(
      o =>
        o.id === pickup.order_id ||
        o.id === pickup.orderId ||
        o.orderNumber === pickup.order_number ||
        o.orderNumber === pickup.orderNumber
    );

    const effectiveStop = {
      assignedRider: pickup.assignedRider || pickup.assigned_rider || order?.assignedRider || order?.assignedDeliveryMan?.name || '',
      assignedRiderId: pickup.assignedRiderId || order?.assignedRiderId || ''
    };
    const isMine = isStopAssignedToRider(effectiveStop, req.user, data);

    if (isDeliveryActor) {
      if (!isMine) {
        forbiddenError = {
          error: 'Permission denied: You can only start or update pickup stops assigned to you.',
          code: 'RIDER_STOP_FORBIDDEN'
        };
        return;
      }
      if (assignedRider !== undefined && String(assignedRider).trim().toLowerCase() !== String(effectiveStop.assignedRider || '').trim().toLowerCase()) {
        forbiddenError = {
          error: 'Permission denied: Delivery riders cannot reassign stops.',
          code: 'ASSIGN_STAFF_FORBIDDEN'
        };
        return;
      }
    } else if (assignedRider !== undefined && !canAssign) {
      forbiddenError = {
        error: 'Permission denied: You do not have permission to assign delivery riders.',
        code: 'ASSIGN_STAFF_FORBIDDEN'
      };
      return;
    }

    if (order) {
      const orderState = resolveCanonicalOrderState(order, false);
      if (orderState.isTerminal && status) {
        transitionError = `Order ${order.orderNumber || order.id} is already "${orderState.canonicalStage}" and cannot be modified.`;
        return;
      }
    }

    const beforePickup = {
      status: pickup.status || 'scheduled',
      assignedRider: pickup.assignedRider || pickup.assigned_rider || '',
      orderStage: order ? resolveCanonicalOrderState(order, false).canonicalStage : undefined,
    };

    if (status) pickup.status = status;
    if (assignedRider !== undefined && canAssign) {
      pickup.assignedRider = assignedRider;
      pickup.assigned_rider = assignedRider;
    }
    if (followUpNote && String(followUpNote).trim()) {
      if (!Array.isArray(pickup.followUpLogs)) pickup.followUpLogs = [];
      pickup.followUpLogs.unshift({
        id: 'fup-' + Date.now().toString(36),
        note: String(followUpNote).trim(),
        by: actorName,
        timestamp: nowIso
      });
      pickup.lastFollowUpNote = String(followUpNote).trim();
      pickup.lastFollowUpAt = nowIso;
    }
    updatedPickup = pickup;

    if (order) {
      const currentCanonical = resolveCanonicalOrderState(order, false).canonicalStage;
      const isOrderAdvanced = ADVANCED_ORDER_STAGES.has(currentCanonical);

      if (status === 'completed' || status === 'collected') {
        pickup.logisticsStatus = 'picked_up';
        pickup.collectedAt = nowIso;
        pickup.collectedBy = actorName;
        if (isOrderAdvanced) {
          workshopStagePreserved = true;
        } else {
          applyCanonicalStageFields(order, false, 'fabric_received_at_shop', data);
          order.logisticsStatus = 'picked_up';
        }
      } else if (status === 'in_transit') {
        pickup.logisticsStatus = 'on_the_way';
        if (isOrderAdvanced) {
          workshopStagePreserved = true;
        } else {
          applyCanonicalStageFields(order, false, 'deliveryman_enroute_pickup', data);
          order.logisticsStatus = 'on_the_way';
        }
      } else if (status === 'assigned' || status === 'scheduled') {
        pickup.logisticsStatus = 'assigned';
        if (isOrderAdvanced) {
          workshopStagePreserved = true;
        } else {
          if (status === 'scheduled' && currentCanonical === 'order_placed') {
            applyCanonicalStageFields(order, false, 'pickup_scheduled', data);
          }
          order.logisticsStatus = 'assigned';
        }
      }
      if (assignedRider !== undefined) {
        order.assignedRider = assignedRider;
        const matchedStaff = findUnifiedRiderByName(data, assignedRider);
        order.assignedDeliveryMan = {
          ...(order.assignedDeliveryMan || {
            phone: matchedStaff?.phone || data.settings?.hotline || '',
            vehicleNumber: data.settings?.shopCity || 'Chattogram'
          }),
          name: assignedRider,
          ...(matchedStaff?.phone ? { phone: matchedStaff.phone } : {})
        };
      }
      if (followUpNote && String(followUpNote).trim()) {
        if (!Array.isArray(order.followUpLogs)) order.followUpLogs = [];
        order.followUpLogs.unshift({
          id: 'fup-' + Date.now().toString(36),
          type: 'pickup',
          note: String(followUpNote).trim(),
          by: actorName,
          timestamp: nowIso
        });
      }

      const nextCanonical = resolveCanonicalOrderState(order, false).canonicalStage;
      if (status && !workshopStagePreserved && nextCanonical !== currentCanonical) {
        if (!Array.isArray(order.statusHistory)) order.statusHistory = [];
        order.statusHistory.push({
          id: 'his-' + Date.now().toString(36),
          stage: nextCanonical,
          timestamp: nowIso,
          changedBy: actorName,
          noteEn: followUpNote || `Pickup updated: ${status}`,
          noteBn: followUpNote || `পিকআপ আপডেট: ${status}`,
        });
        createdNotif = createAdminOrderNotification(order, nextCanonical, followUpNote);
      }
      updatedOrder = mapBespokeOrderToAdminOrder(order);
    }

    const afterPickup = {
      status: pickup.status || 'scheduled',
      assignedRider: pickup.assignedRider || pickup.assigned_rider || '',
      orderStage: order ? resolveCanonicalOrderState(order, false).canonicalStage : undefined,
    };
    const ordNum = pickup.orderNumber || pickup.order_number || order?.orderNumber || id;
    appendAuditLog(data, {
      category: 'order',
      action: status ? 'pickup_status_updated' : assignedRider !== undefined ? 'order_staff_assigned' : 'order_note_updated',
      targetId: order?.id || pickup.id,
      targetLabel: String(ordNum),
      orderNumber: String(ordNum),
      summary: `Pickup update for ${ordNum}: status ${beforePickup.status} -> ${afterPickup.status}`,
      actorId: req.user?.id,
      actorName,
      actorRole: req.user?.role,
      before: beforePickup,
      after: afterPickup,
    });
  });

  if (forbiddenError) {
    return res.status(403).json(forbiddenError);
  }

  if (transitionError) {
    return res.status(400).json({ error: transitionError, code: 'INVALID_STAGE_TRANSITION' });
  }

  if (!updatedPickup) {
    return res.status(404).json({ error: 'Pickup record not found' });
  }

  if (createdNotif && updatedOrder) {
    broadcastServerNotification(createdNotif, updatedOrder);
  }

  res.json({
    message: workshopStagePreserved
      ? 'Pickup status updated (order workshop/delivery stage preserved)'
      : 'Pickup updated',
    pickup: updatedPickup,
    order: updatedOrder,
    workshopStagePreserved
  });
});

// GET /api/admin/production - Workshop Cutting, Stitching, QC Queues
adminRouter.get('/production', requirePermission('orders', 'view'), (req: AuthenticatedRequest, res: Response) => {
  const data = db.getData();
  const orders = (data.orders || [])
    .map(o => mapBespokeOrderToAdminOrder(o))
    .filter(o => !o.isCancelled && o.currentStage !== 'returned' && o.paymentStatus !== 'refunded');

  const cuttingQueue = orders.filter(o => {
    const s = o.currentStage;
    return s === 'fabric_received_at_shop' || s === 'cutting_in_progress';
  });

  const stitchingQueue = orders.filter(o => o.currentStage === 'stitching_in_progress');
  const qcQueue = orders.filter(o => o.currentStage === 'quality_and_ironing');
  const readyCount = orders.filter(o => o.currentStage === 'ready').length;

  const artisans = getUnifiedActiveArtisans(data);

  // Build real-time workload breakdown per artisan across active workshop queues
  const workloadMap: Record<
    string,
    {
      id: string;
      name: string;
      role: string;
      phone: string;
      cutting: number;
      stitching: number;
      qc: number;
      total: number;
      totalActive: number;
      overloaded: boolean;
    }
  > = {};
  for (const a of artisans) {
    workloadMap[a.name] = {
      id: a.id || `artisan_${a.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
      name: a.name,
      role: a.role || 'Tailor',
      phone: a.phone || '',
      cutting: 0,
      stitching: 0,
      qc: 0,
      total: 0,
      totalActive: 0,
      overloaded: false,
    };
  }
  const bumpWorkload = (name: string | undefined, bucket: 'cutting' | 'stitching' | 'qc') => {
    const clean = String(name || '').trim();
    if (!clean) return;
    if (!workloadMap[clean]) {
      workloadMap[clean] = {
        id: `artisan_${clean.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
        name: clean,
        role: 'Tailor',
        phone: '',
        cutting: 0,
        stitching: 0,
        qc: 0,
        total: 0,
        totalActive: 0,
        overloaded: false,
      };
    }
    workloadMap[clean][bucket] += 1;
    workloadMap[clean].total += 1;
    workloadMap[clean].totalActive = workloadMap[clean].total;
    workloadMap[clean].overloaded = workloadMap[clean].total >= 5;
  };
  cuttingQueue.forEach((o: any) => bumpWorkload(o.assignedTailor || o.masterTailorName, 'cutting'));
  stitchingQueue.forEach((o: any) => bumpWorkload(o.assignedTailor || o.masterTailorName, 'stitching'));
  qcQueue.forEach((o: any) => bumpWorkload(o.assignedInspector || o.assignedTailor || o.masterTailorName, 'qc'));

  const artisanWorkload = Object.values(workloadMap).sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));

  const redactContact = shouldRedactOrderContactForUser(req.user);
  const sanitizeProductionOrder = (o: any) => {
    const tagged = { ...o, isAssignedToMe: isOrderAssignedToTailor(o, req.user, data) };
    return redactContact ? redactOrderCustomerPii(tagged) : tagged;
  };

  res.json({
    counts: computeAdminCounts(data),
    cuttingQueue: cuttingQueue.map(sanitizeProductionOrder),
    stitchingQueue: stitchingQueue.map(sanitizeProductionOrder),
    qcQueue: qcQueue.map(sanitizeProductionOrder),
    readyCount,
    artisans,
    artisanWorkload
  });
});

// PUT /api/admin/production/:id/artisan - Assign artisan/inspector, update tailor notes, and/or transition stage
adminRouter.put('/production/:id/artisan', requirePermission('orders', 'edit'), (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const { assignedTailor, assignedInspector, currentStage, tailorNotes } = req.body;

  const isWorkshopActor = req.user?.role === 'staff' && isWorkshopStaffUser(req.user as any);
  const isDeliveryActor = req.user?.role === 'staff' && isDeliveryStaffUser(req.user as any);
  const canAssign = req.user?.role === 'admin' || hasStaffCapability(req.user as any, 'canAssignStaff');

  if (isDeliveryActor) {
    return res.status(403).json({
      error: 'Permission denied: Delivery staff cannot modify workshop production orders.',
      code: 'RIDER_PRODUCTION_FORBIDDEN'
    });
  }

  if ((assignedTailor !== undefined || assignedInspector !== undefined) && !canAssign) {
    return res.status(403).json({
      error: 'Permission denied: You do not have permission to assign workshop tailors or inspectors.',
      code: 'ASSIGN_STAFF_FORBIDDEN'
    });
  }

  let updatedOrder: any = null;
  let createdNotif: any = null;
  let transitionError: string | null = null;
  let forbiddenError: { error: string; code: string } | null = null;
  const actorName = req.user?.name || req.user?.email || 'Admin';
  const nowIso = new Date().toISOString();

  const stageLabelBnMap: Record<string, string> = {
    fabric_received_at_shop: 'কাপড় ওয়ার্কশপে প্রাপ্ত',
    cutting_in_progress: 'কাটিং চলছে',
    stitching_in_progress: 'সেলাই লাইনে',
    quality_and_ironing: 'মান যাচাই ও ইস্ত্রি (QC)',
    ready: 'ডেলিভারির জন্য প্রস্তুত',
    out_for_delivery: 'ডেলিভারির পথে'
  };

  db.mutate(data => {
    const order = data.orders.find(o => o.id === id || o.orderNumber === id);
    if (!order) return;

    if (isWorkshopActor && !isOrderAssignedToTailor(order, req.user, data)) {
      forbiddenError = {
        error: 'Permission denied: Workshop staff can only update production stages on orders assigned to them.',
        code: 'WORKSHOP_OWN_JOBS_ONLY'
      };
      return;
    }

    const beforeState = resolveCanonicalOrderState(order, false);
    const beforeSnap = {
      stage: beforeState.canonicalStage,
      assignedTailor: order.assignedTailor || '',
      assignedInspector: order.assignedInspector || '',
      tailorNotes: order.tailorNotes || '',
    };

    if (currentStage) {
      const check = canTransitionStage(beforeState.canonicalStage, String(currentStage), false);
      if (!check.allowed) {
        transitionError = check.reason || 'Stage transition is not allowed.';
        return;
      }
      if (isWorkshopActor && !WORKSHOP_TAILOR_ALLOWED_STAGES.has(check.toCanonical)) {
        forbiddenError = {
          error: 'Permission denied: Workshop staff can only advance jobs through workshop production stages.',
          code: 'WORKSHOP_STAGE_RESTRICTED'
        };
        return;
      }
    }

    if (assignedTailor !== undefined && canAssign) {
      order.assignedTailor = String(assignedTailor);
      const foundArtisan = (data.staff || []).find(
        (s: any) => String(s.name || '').trim().toLowerCase() === String(assignedTailor || '').trim().toLowerCase()
      );
      order.assignedTailorId = foundArtisan?.id || undefined;
    }
    if (assignedInspector !== undefined && canAssign) order.assignedInspector = String(assignedInspector);
    if (tailorNotes !== undefined) order.tailorNotes = String(tailorNotes);

    if (currentStage) {
      const nextCanonical = normalizeStageKey(String(currentStage));
      if (nextCanonical !== beforeState.canonicalStage) {
        applyCanonicalStageFields(order, false, nextCanonical, data);
        if (!order.statusHistory) order.statusHistory = [];
        const stageBn = stageLabelBnMap[nextCanonical] || nextCanonical;
        order.statusHistory.push({
          id: 'his-' + Date.now().toString(36),
          stage: nextCanonical,
          timestamp: nowIso,
          changedBy: actorName,
          noteEn: tailorNotes || `Updated stage to ${nextCanonical.replace(/_/g, ' ')}`,
          noteBn: `ধাপ আপডেট: ${stageBn}`
        });

        // Do NOT broadcast a customer "Ready for Delivery" popup when moving to internal QC
        if (nextCanonical !== 'quality_and_ironing') {
          createdNotif = createAdminOrderNotification(order, nextCanonical, tailorNotes);
          if (!data.notifications) data.notifications = [];
          const renderedStageSms = renderSmsTemplate(data.settings, nextCanonical, {
            customerName: order.customerName,
            orderNumber: order.orderNumber,
            amount: order.grandTotal || order.total || 0,
          });
          data.notifications.unshift({
            id: createdNotif.id,
            order_id: order.id,
            order_number: order.orderNumber,
            channel: 'realtime_and_sms',
            recipient: order.customerPhone || 'N/A',
            template: renderedStageSms,
            status: 'delivered',
            sent_at: nowIso,
            notification: createdNotif
          });
        }
      }
    }

    const afterState = resolveCanonicalOrderState(order, false);
    const afterSnap = {
      stage: afterState.canonicalStage,
      assignedTailor: order.assignedTailor || '',
      assignedInspector: order.assignedInspector || '',
      tailorNotes: order.tailorNotes || '',
    };

    appendAuditLog(data, {
      category: 'order',
      action:
        beforeSnap.stage !== afterSnap.stage
          ? 'order_stage_changed'
          : beforeSnap.assignedTailor !== afterSnap.assignedTailor || beforeSnap.assignedInspector !== afterSnap.assignedInspector
          ? 'order_staff_assigned'
          : 'order_note_updated',
      targetId: order.id,
      targetLabel: order.orderNumber || order.id,
      orderNumber: order.orderNumber || order.id,
      summary:
        beforeSnap.stage !== afterSnap.stage
          ? `Production stage for ${order.orderNumber || order.id}: ${beforeSnap.stage} -> ${afterSnap.stage}`
          : `Updated workshop assignment/notes for ${order.orderNumber || order.id}`,
      actorId: req.user?.id,
      actorName,
      actorRole: req.user?.role,
      before: beforeSnap,
      after: afterSnap,
    });

    updatedOrder = mapBespokeOrderToAdminOrder(order);
  });

  if (forbiddenError) {
    return res.status(403).json(forbiddenError);
  }

  if (transitionError) {
    return res.status(400).json({ error: transitionError, code: 'INVALID_STAGE_TRANSITION' });
  }

  if (!updatedOrder) {
    return res.status(404).json({ error: 'Order not found' });
  }

  if (createdNotif) {
    broadcastServerNotification(createdNotif, updatedOrder);
  }

  res.json({ message: 'Artisan assignment and production stage updated', order: updatedOrder });
});

// GET /api/admin/delivery - Out for delivery and ready orders (single canonical source of truth)
adminRouter.get('/delivery', requirePermission('orders', 'view'), (req: AuthenticatedRequest, res: Response) => {
  const data = db.getData();
  const bespokeOrders = (data.orders || [])
    .filter((o: any) => !o.parentCartOrderNumber)
    .map(o => mapBespokeOrderToAdminOrder(o))
    .filter(o => !o.isCancelled && o.currentStage !== 'returned' && o.paymentStatus !== 'refunded');

  const rmOrdersMapped = (data.ready_made_orders || []).map((ro: any) => {
    const canonical = resolveCanonicalOrderState(ro, true);
    const isCtg = (ro.district || '').toLowerCase().includes('chattogram') || (ro.district || '').toLowerCase().includes('chittagong');
    const rmLat =
      typeof (ro as any).customerLat === 'number' && Number.isFinite((ro as any).customerLat)
        ? (ro as any).customerLat
        : typeof (ro as any).customer_lat === 'number' && Number.isFinite((ro as any).customer_lat)
        ? (ro as any).customer_lat
        : undefined;
    const rmLng =
      typeof (ro as any).customerLng === 'number' && Number.isFinite((ro as any).customerLng)
        ? (ro as any).customerLng
        : typeof (ro as any).customer_lng === 'number' && Number.isFinite((ro as any).customer_lng)
        ? (ro as any).customer_lng
        : undefined;
    const rmFormattedAddress =
      (ro as any).formattedAddress ||
      (ro as any).formatted_address ||
      [ro.delivery_address, ro.area, ro.district].filter(Boolean).join(', ');
    const rmAddressObj = {
      fullName: ro.customer_name,
      phone: ro.customer_phone,
      division: ro.district || 'Bangladesh',
      district: ro.district || 'Bangladesh',
      area: ro.area || ro.district || 'Nationwide',
      streetAddress: ro.delivery_address,
      formattedAddress: rmFormattedAddress,
      ...(rmLat !== undefined ? { customerLat: rmLat } : {}),
      ...(rmLng !== undefined ? { customerLng: rmLng } : {}),
      ...((ro as any).deliveryRouteSummary ? { routeSummary: (ro as any).deliveryRouteSummary } : {}),
    };

    return {
      id: ro.id,
      orderNumber: ro.order_number,
      orderType: 'ready_made',
      isReadyMade: true,
      customerName: ro.customer_name,
      customerPhone: ro.customer_phone,
      createdAt: ro.created_at,
      updatedAt: ro.updated_at,
      deliveredAt: (ro as any).deliveredAt || (canonical.canonicalStage === 'delivered' ? ro.updated_at : undefined),
      deliveredBy: (ro as any).deliveredBy || '',
      codCollectedAmount: Number((ro as any).codCollectedAmount || 0),
      codCollectedAt: (ro as any).codCollectedAt || '',
      codCollectedBy: (ro as any).codCollectedBy || '',
      garment: {
        id: ro.items?.[0]?.product_id || 'rm-item',
        nameEn: ro.items?.map((i: any) => `${i.product_name_en} (x${i.quantity})`).join(', ') || 'Ready-Made Clothing',
        nameBn: ro.items?.map((i: any) => `${i.product_name_bn} (x${i.quantity})`).join(', ') || 'রেডিমেড পোশাক'
      },
      items: Array.isArray(ro.items) ? ro.items : [],
      totalPieces: Array.isArray(ro.items) && ro.items.length > 0
        ? ro.items.reduce((sum: number, i: any) => sum + Math.max(1, Number(i?.quantity) || 1), 0)
        : 1,
      pickupAddress: rmAddressObj,
      deliveryAddress: rmAddressObj,
      ...(rmLat !== undefined ? { customerLat: rmLat } : {}),
      ...(rmLng !== undefined ? { customerLng: rmLng } : {}),
      pinQuality: (ro as any).pinQuality || 'verified',
      pinWarningNote: (ro as any).pinWarningNote || '',
      deliveryRouteSummary: (ro as any).deliveryRouteSummary,
      deliveryMode: ro.deliveryMode || (isCtg ? 'local_rider' : 'nationwide_courier'),
      courierName: ro.courierName || '',
      courierTrackingNumber: ro.courierTrackingNumber || ro.trackingNumber || '',
      trackingNumber: ro.trackingNumber || ro.courierTrackingNumber || '',
      assignedRider: ro.assignedRider || '',
      grandTotal: canonical.totalAmount,
      total: canonical.totalAmount,
      paidAmount: canonical.paidAmount,
      advancePaid: canonical.paidAmount,
      balanceDue: canonical.dueAmount,
      paymentMethod: canonical.paymentMethod,
      paymentStatus: canonical.paymentStatus,
      isCancelled: canonical.isCancelled,
      isTerminal: canonical.isTerminal,
      isSettled: canonical.isSettled,
      canReversePayment:
        !canonical.isCancelled &&
        !canonical.isReturned &&
        !canonical.isRefunded &&
        canonical.paidAmount > 0,
      followUpLogs: ro.followUpLogs || [],
      lastFollowUpNote: ro.lastFollowUpNote || '',
      logisticsStatus: ro.logisticsStatus,
      currentStage: canonical.canonicalStage,
      status: canonical.canonicalStage
    };
  }).filter(o => !o.isCancelled && o.currentStage !== 'returned' && o.paymentStatus !== 'refunded');

  const allOrders = [...bespokeOrders, ...rmOrdersMapped];

  const pendingDelivery = allOrders.filter(o => o.currentStage === 'ready');
  const outForDelivery = allOrders.filter(o => o.currentStage === 'out_for_delivery');
  const deliveredToday = allOrders.filter(o => o.currentStage === 'delivered');

  const riders = getUnifiedActiveRiders(data);
  const shopSettings: Record<string, any> = data.settings || {};

  // Build real-time rider workload across eligible pickups, active deliveries, and open alterations
  const riderWorkloadMap: Record<
    string,
    {
      id: string;
      name: string;
      role: string;
      phone: string;
      pickups: number;
      deliveries: number;
      alterations: number;
      total: number;
      totalActive: number;
      overloaded: boolean;
    }
  > = {};
  for (const r of riders) {
    riderWorkloadMap[r.name] = {
      id: r.id || `rider_${r.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
      name: r.name,
      role: r.role || 'Delivery Rider',
      phone: r.phone || '',
      pickups: 0,
      deliveries: 0,
      alterations: 0,
      total: 0,
      totalActive: 0,
      overloaded: false,
    };
  }
  const bumpRider = (name: string | undefined, bucket: 'pickups' | 'deliveries' | 'alterations') => {
    const clean = String(name || '').trim();
    if (!clean) return;
    if (!riderWorkloadMap[clean]) {
      riderWorkloadMap[clean] = {
        id: `rider_${clean.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
        name: clean,
        role: 'Delivery Rider',
        phone: '',
        pickups: 0,
        deliveries: 0,
        alterations: 0,
        total: 0,
        totalActive: 0,
        overloaded: false,
      };
    }
    riderWorkloadMap[clean][bucket] += 1;
    riderWorkloadMap[clean].total += 1;
    riderWorkloadMap[clean].totalActive = riderWorkloadMap[clean].total;
    riderWorkloadMap[clean].overloaded = riderWorkloadMap[clean].total >= 5;
  };
  (data.pickups || [])
    .filter((p: any) => isPickupEligibleForAdminQueue(p, data))
    .forEach((p: any) => bumpRider(p.assignedRider || p.assignedStaff, 'pickups'));
  [...pendingDelivery, ...outForDelivery].forEach((o: any) =>
    bumpRider(o.assignedRider || o.assignedDeliveryMan?.name, 'deliveries')
  );
  (data.alteration_requests || [])
    .filter((a: any) => a.status && !['completed', 'closed', 'cancelled', 'rejected'].includes(String(a.status).toLowerCase()))
    .forEach((a: any) => bumpRider(a.assignedRiderName, 'alterations'));

  const riderWorkload = Object.values(riderWorkloadMap).sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));

  const isDeliveryActor = req.user?.role === 'staff' && isDeliveryStaffUser(req.user as any);
  const canViewAllLocalStops =
    req.user?.role === 'admin' || hasStaffCapability(req.user as any, 'canViewAllLocalStops');
  const redactContactGlobal = shouldRedactOrderContactForUser(req.user);

  const scopeDeliveryList = (list: any[]) => {
    const mapped = list.map((o) => {
      const isAssignedToMe = isStopAssignedToRider(o, req.user, data);
      const enriched = { ...o, isAssignedToMe };
      if (isDeliveryActor) {
        return isAssignedToMe ? enriched : redactOrderCustomerPii(enriched);
      }
      if (redactContactGlobal) {
        return redactOrderCustomerPii(enriched);
      }
      return enriched;
    });
    if (isDeliveryActor && !canViewAllLocalStops) {
      return mapped.filter((o) => o.isAssignedToMe);
    }
    return mapped;
  };

  const scopedPending = scopeDeliveryList(pendingDelivery);
  const scopedOut = scopeDeliveryList(outForDelivery);
  const scopedDelivered = scopeDeliveryList(deliveredToday);

  res.json({
    counts: computeAdminCounts(data),
    canViewAllLocalStops,
    enrouteDelivery: scopedOut,
    readyForDelivery: scopedPending,
    deliveredOrders: scopedDelivered,
    pendingDelivery: scopedPending,
    outForDelivery: scopedOut,
    deliveredToday: scopedDelivered,
    riders,
    riderWorkload,
    shopLocation: {
      lat: typeof shopSettings.shopLat === 'number' && Number.isFinite(shopSettings.shopLat) ? shopSettings.shopLat : DEFAULT_SHOP_LAT,
      lng: typeof shopSettings.shopLng === 'number' && Number.isFinite(shopSettings.shopLng) ? shopSettings.shopLng : DEFAULT_SHOP_LNG,
      radiusKm: typeof shopSettings.pickupServiceRadiusKm === 'number' && Number.isFinite(shopSettings.pickupServiceRadiusKm) ? shopSettings.pickupServiceRadiusKm : 3,
      name: shopSettings.shopName || 'Digital Dorji Workshop',
    }
  });
});

// PUT /api/admin/delivery/:id/dispatch - Dispatch delivery rider or nationwide courier (canonical state, transition guards, COD stage check & audit log)
adminRouter.put('/delivery/:id/dispatch', requirePermission('orders', 'edit'), (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const {
    currentStage,
    assignedRider,
    trackingNumber,
    deliveryMode,
    courierName,
    courierTrackingNumber,
    followUpNote,
    collectCash,
    collectedAmount,
    collectionNote,
  } = req.body || {};

  let updatedOrder: any = null;
  let createdNotif: any = null;
  let validationError: { status: number; error: string; code: string } | null = null;
  const nowIso = new Date().toISOString();
  const actorName = req.user?.name || req.user?.email || 'Delivery Staff';
  const isDeliveryActor = req.user?.role === 'staff' && isDeliveryStaffUser(req.user as any);
  const isWorkshopActor = req.user?.role === 'staff' && isWorkshopStaffUser(req.user as any);
  const canAssign = req.user?.role === 'admin' || hasStaffCapability(req.user as any, 'canAssignStaff');

  if (isWorkshopActor) {
    return res.status(403).json({
      error: 'Permission denied: Workshop staff cannot dispatch or complete deliveries.',
      code: 'WORKSHOP_LOGISTICS_FORBIDDEN',
    });
  }

  db.mutate(data => {
    const order: any = data.orders.find(o => o.id === id || o.orderNumber === id);
    if (order) {
      if (isDeliveryActor && !isStopAssignedToRider(order, req.user, data)) {
        validationError = {
          status: 403,
          error: 'Permission denied: You can only start delivery or collect COD on stops assigned to you.',
          code: 'RIDER_STOP_FORBIDDEN',
        };
        return;
      }
      if (
        assignedRider !== undefined &&
        !canAssign &&
        String(assignedRider || '').trim().toLowerCase() !== String(order.assignedRider || '').trim().toLowerCase()
      ) {
        validationError = {
          status: 403,
          error: 'Permission denied: You do not have permission to assign or change delivery riders.',
          code: 'ASSIGN_STAFF_FORBIDDEN',
        };
        return;
      }
      const beforeState = resolveCanonicalOrderState(order, false);
      const beforeSnap = {
        stage: beforeState.canonicalStage,
        assignedRider: order.assignedRider || '',
        paymentStatus: beforeState.paymentStatus,
        paidAmount: beforeState.paidAmount,
        dueAmount: beforeState.dueAmount,
      };

      if (currentStage) {
        const check = canTransitionStage(beforeState.canonicalStage, String(currentStage), false);
        if (!check.allowed) {
          validationError = { status: 400, error: check.reason || 'Stage transition is not allowed.', code: 'INVALID_STAGE_TRANSITION' };
          return;
        }
      }

      if (collectCash === true && !canCollectCodAtStage(beforeState.canonicalStage)) {
        validationError = {
          status: 400,
          error: 'COD collection is only allowed once the order is Out for Delivery.',
          code: 'COD_ONLY_AT_OUT_FOR_DELIVERY',
        };
        return;
      }

      if (assignedRider !== undefined && canAssign) order.assignedRider = assignedRider;
      if (deliveryMode) order.deliveryMode = deliveryMode;
      if (courierName !== undefined) order.courierName = courierName;
      const resolvedTracking = courierTrackingNumber !== undefined ? courierTrackingNumber : trackingNumber;
      if (resolvedTracking !== undefined) {
        order.trackingNumber = resolvedTracking;
        order.courierTrackingNumber = resolvedTracking;
      }
      if (followUpNote && String(followUpNote).trim()) {
        if (!Array.isArray(order.followUpLogs)) order.followUpLogs = [];
        order.followUpLogs.unshift({
          id: 'fup-' + Date.now().toString(36),
          type: 'delivery',
          note: String(followUpNote).trim(),
          by: actorName,
          timestamp: nowIso
        });
        order.lastFollowUpNote = String(followUpNote).trim();
        order.lastFollowUpAt = nowIso;
      }

      let cashSuffixEn = '';
      let cashSuffixBn = '';
      if (currentStage) {
        const nextCanonical = normalizeStageKey(String(currentStage));
        if (nextCanonical === 'delivered' && collectCash === true) {
          const amountToRecord =
            collectedAmount !== undefined && collectedAmount !== null && collectedAmount !== '' && Number(collectedAmount) > 0
              ? roundMoney(Number(collectedAmount))
              : beforeState.dueAmount;

          capturePaymentSnapshot(order, false, 'cod_collected');
          applyCanonicalPaymentFields(
            order,
            false,
            {
              paymentStatus: 'cod_collected',
              paidAmount: beforeState.totalAmount,
              dueAmount: 0,
              codCollectedAmount: amountToRecord,
              codCollectedAt: nowIso,
              codCollectedBy: actorName,
            },
            data
          );
          if (collectionNote && String(collectionNote).trim()) {
            order.paymentNote = String(collectionNote).trim().slice(0, 240);
          }
          if (!Array.isArray(data.payments)) data.payments = [];
          data.payments.unshift({
            id: `pay-cod-${Date.now()}`,
            order_id: order.id,
            orderId: order.id,
            orderNumber: order.orderNumber,
            provider: 'cod',
            method: 'cod',
            provider_txn_id: `COD-${Date.now()}`,
            trxId: `COD-${Date.now()}`,
            amount: amountToRecord,
            status: 'cod_collected',
            raw_response: { collectedBy: actorName, note: collectionNote || '' },
            created_at: nowIso,
            date: nowIso,
          } as any);

          if (!Array.isArray(order.statusHistory)) order.statusHistory = [];
          order.statusHistory.push({
            id: 'his-cod-' + Date.now().toString(36),
            stage: 'cod_collected',
            eventType: 'cod_collected',
            timestamp: nowIso,
            changedBy: actorName,
            noteEn: `COD collected: ৳${amountToRecord} by ${actorName}${collectionNote ? ` (${collectionNote})` : ''}`,
            noteBn: `সিওডি আদায়: ৳${amountToRecord} (${actorName})${collectionNote ? ` (${collectionNote})` : ''}`,
          });

          cashSuffixEn = ` · Cash collected: ৳${amountToRecord} by ${actorName}`;
          cashSuffixBn = ` · ক্যাশ সংগ্রহ: ৳${amountToRecord} (${actorName})`;
        }

        applyCanonicalStageFields(order, false, nextCanonical, data);
        if (nextCanonical === 'out_for_delivery') {
          order.logisticsStatus = 'on_the_way';
        } else if (nextCanonical === 'delivered') {
          order.logisticsStatus = 'delivered';
          order.deliveredAt = nowIso;
          order.deliveredBy = actorName;
        }

        if (!order.statusHistory) order.statusHistory = [];
        const dispatchNote =
          followUpNote && String(followUpNote).trim()
            ? String(followUpNote).trim()
            : order.deliveryMode === 'nationwide_courier' && order.courierName
            ? `Dispatched via ${order.courierName} Courier${order.courierTrackingNumber ? ` (Tracking: ${order.courierTrackingNumber})` : ''}`
            : `Delivery updated: ${nextCanonical.replace(/_/g, ' ')}`;
        order.statusHistory.push({
          id: 'his-' + Date.now().toString(36),
          stage: nextCanonical,
          timestamp: nowIso,
          changedBy: actorName,
          noteEn: `${dispatchNote}${cashSuffixEn}`,
          noteBn: `ডেলিভারি আপডেট: ${dispatchNote}${cashSuffixBn}`
        });

        createdNotif = createAdminOrderNotification(order, nextCanonical, `${dispatchNote}${cashSuffixEn}`);
      }

      const afterState = resolveCanonicalOrderState(order, false);
      const afterSnap = {
        stage: afterState.canonicalStage,
        assignedRider: order.assignedRider || '',
        paymentStatus: afterState.paymentStatus,
        paidAmount: afterState.paidAmount,
        dueAmount: afterState.dueAmount,
      };

      appendAuditLog(data, {
        category: collectCash ? 'payment' : 'order',
        action:
          afterSnap.stage === 'delivered'
            ? 'order_delivered'
            : afterSnap.stage === 'out_for_delivery'
            ? 'order_dispatched'
            : beforeSnap.assignedRider !== afterSnap.assignedRider
            ? 'order_staff_assigned'
            : 'order_note_updated',
        targetId: order.id,
        targetLabel: order.orderNumber || order.id,
        orderNumber: order.orderNumber || order.id,
        summary: `Delivery action on ${order.orderNumber || order.id}: ${beforeSnap.stage} -> ${afterSnap.stage}${cashSuffixEn}`,
        actorId: req.user?.id,
        actorName,
        actorRole: req.user?.role,
        before: beforeSnap,
        after: afterSnap,
      });

      updatedOrder = mapBespokeOrderToAdminOrder(order);
      return;
    }

    // Also support dispatching Ready-Made & Cart orders
    const rmOrder: any = (data.ready_made_orders || []).find(ro => ro.id === id || ro.order_number === id);
    if (rmOrder) {
      if (isDeliveryActor && !isStopAssignedToRider(rmOrder, req.user, data)) {
        validationError = {
          status: 403,
          error: 'Permission denied: You can only start delivery or collect COD on stops assigned to you.',
          code: 'RIDER_STOP_FORBIDDEN',
        };
        return;
      }
      if (
        assignedRider !== undefined &&
        !canAssign &&
        String(assignedRider || '').trim().toLowerCase() !== String(rmOrder.assignedRider || '').trim().toLowerCase()
      ) {
        validationError = {
          status: 403,
          error: 'Permission denied: You do not have permission to assign or change delivery riders.',
          code: 'ASSIGN_STAFF_FORBIDDEN',
        };
        return;
      }
      const beforeState = resolveCanonicalOrderState(rmOrder, true);
      const beforeSnap = {
        stage: beforeState.canonicalStage,
        assignedRider: rmOrder.assignedRider || '',
        paymentStatus: beforeState.paymentStatus,
        paidAmount: beforeState.paidAmount,
        dueAmount: beforeState.dueAmount,
      };

      if (currentStage) {
        const check = canTransitionStage(beforeState.canonicalStage, String(currentStage), true);
        if (!check.allowed) {
          validationError = { status: 400, error: check.reason || 'Stage transition is not allowed.', code: 'INVALID_STAGE_TRANSITION' };
          return;
        }
      }

      if (collectCash === true && !canCollectCodAtStage(beforeState.canonicalStage)) {
        validationError = {
          status: 400,
          error: 'COD collection is only allowed once the order is Out for Delivery.',
          code: 'COD_ONLY_AT_OUT_FOR_DELIVERY',
        };
        return;
      }

      if (assignedRider !== undefined && canAssign) rmOrder.assignedRider = assignedRider;
      if (deliveryMode) rmOrder.deliveryMode = deliveryMode;
      if (courierName !== undefined) rmOrder.courierName = courierName;
      const resolvedTracking = courierTrackingNumber !== undefined ? courierTrackingNumber : trackingNumber;
      if (resolvedTracking !== undefined) {
        rmOrder.trackingNumber = resolvedTracking;
        rmOrder.courierTrackingNumber = resolvedTracking;
      }
      if (followUpNote && String(followUpNote).trim()) {
        if (!Array.isArray(rmOrder.followUpLogs)) rmOrder.followUpLogs = [];
        rmOrder.followUpLogs.unshift({
          id: 'fup-' + Date.now().toString(36),
          type: 'delivery',
          note: String(followUpNote).trim(),
          by: actorName,
          timestamp: nowIso
        });
        rmOrder.lastFollowUpNote = String(followUpNote).trim();
        rmOrder.lastFollowUpAt = nowIso;
      }

      let cashSuffix = '';
      if (currentStage) {
        const nextCanonical = normalizeStageKey(String(currentStage));
        if (nextCanonical === 'delivered' && collectCash === true) {
          const amountToRecord =
            collectedAmount !== undefined && collectedAmount !== null && collectedAmount !== '' && Number(collectedAmount) > 0
              ? roundMoney(Number(collectedAmount))
              : beforeState.dueAmount;

          capturePaymentSnapshot(rmOrder, true, 'cod_collected');
          applyCanonicalPaymentFields(
            rmOrder,
            true,
            {
              paymentStatus: 'cod_collected',
              paidAmount: beforeState.totalAmount,
              dueAmount: 0,
              codCollectedAmount: amountToRecord,
              codCollectedAt: nowIso,
              codCollectedBy: actorName,
            },
            data
          );
          rmOrder.cod_collected = true;
          if (collectionNote && String(collectionNote).trim()) {
            rmOrder.payment_note = String(collectionNote).trim().slice(0, 240);
          }
          if (!Array.isArray(data.payments)) data.payments = [];
          data.payments.unshift({
            id: `pay-cod-${Date.now()}`,
            order_id: rmOrder.id,
            orderId: rmOrder.id,
            orderNumber: rmOrder.order_number,
            provider: 'cod',
            method: 'cod',
            provider_txn_id: `COD-${Date.now()}`,
            trxId: `COD-${Date.now()}`,
            amount: amountToRecord,
            status: 'cod_collected',
            raw_response: { collectedBy: actorName, note: collectionNote || '' },
            created_at: nowIso,
            date: nowIso,
          } as any);

          if (!Array.isArray(rmOrder.status_history)) rmOrder.status_history = [];
          rmOrder.status_history.push({
            status: 'cod_collected',
            stage: 'cod_collected',
            eventType: 'cod_collected',
            timestamp: nowIso,
            changedBy: actorName,
            note: `COD collected: ৳${amountToRecord} by ${actorName}${collectionNote ? ` (${collectionNote})` : ''}`
          });

          cashSuffix = ` · Cash collected: ৳${amountToRecord} by ${actorName}`;
        }

        applyCanonicalStageFields(rmOrder, true, nextCanonical, data);
        if (nextCanonical === 'out_for_delivery') {
          rmOrder.logisticsStatus = 'on_the_way';
        } else if (nextCanonical === 'delivered') {
          rmOrder.logisticsStatus = 'delivered';
          rmOrder.deliveredAt = nowIso;
          rmOrder.deliveredBy = actorName;
        }

        const dispatchNote =
          followUpNote && String(followUpNote).trim()
            ? String(followUpNote).trim()
            : rmOrder.deliveryMode === 'nationwide_courier' && rmOrder.courierName
            ? `Dispatched via ${rmOrder.courierName} Courier${rmOrder.courierTrackingNumber ? ` (Tracking: ${rmOrder.courierTrackingNumber})` : ''}`
            : `Delivery updated to ${rmOrder.order_status}`;
        if (!rmOrder.status_history) rmOrder.status_history = [];
        rmOrder.status_history.push({
          status: rmOrder.order_status,
          stage: nextCanonical,
          timestamp: nowIso,
          changedBy: actorName,
          note: `${dispatchNote}${cashSuffix}`
        });
        createdNotif = createAdminOrderNotification(mapReadyMadeOrderToAdminOrder(rmOrder), nextCanonical, `${dispatchNote}${cashSuffix}`);
      }

      const afterState = resolveCanonicalOrderState(rmOrder, true);
      const afterSnap = {
        stage: afterState.canonicalStage,
        assignedRider: rmOrder.assignedRider || '',
        paymentStatus: afterState.paymentStatus,
        paidAmount: afterState.paidAmount,
        dueAmount: afterState.dueAmount,
      };
      appendAuditLog(data, {
        category: collectCash ? 'payment' : 'order',
        action:
          afterSnap.stage === 'delivered'
            ? 'order_delivered'
            : afterSnap.stage === 'out_for_delivery'
            ? 'order_dispatched'
            : beforeSnap.assignedRider !== afterSnap.assignedRider
            ? 'order_staff_assigned'
            : 'order_note_updated',
        targetId: rmOrder.id,
        targetLabel: rmOrder.order_number,
        orderNumber: rmOrder.order_number,
        summary: `Delivery action on ${rmOrder.order_number}: ${beforeSnap.stage} -> ${afterSnap.stage}${cashSuffix}`,
        actorId: req.user?.id,
        actorName,
        actorRole: req.user?.role,
        before: beforeSnap,
        after: afterSnap,
      });

      updatedOrder = mapReadyMadeOrderToAdminOrder(rmOrder);
    }
  });

  if (validationError) {
    return res.status(validationError.status).json({ error: validationError.error, code: validationError.code });
  }

  if (!updatedOrder) {
    return res.status(404).json({ error: 'Order not found' });
  }

  if (createdNotif) {
    broadcastServerNotification(createdNotif, updatedOrder);
  }

  res.json({ message: 'Delivery dispatched and customer notified', order: updatedOrder });
});

const ALLOWED_LOGISTICS_STATUSES = ['assigned', 'picked_up', 'on_the_way', 'delivered'] as const;
type AllowedLogisticsStatus = (typeof ALLOWED_LOGISTICS_STATUSES)[number];

const LOGISTICS_STATUS_LABELS: Record<AllowedLogisticsStatus, { en: string; bn: string }> = {
  assigned: { en: 'Assigned', bn: 'রাইডার নির্ধারিত' },
  picked_up: { en: 'Picked Up', bn: 'সংগ্রহ সম্পন্ন' },
  on_the_way: { en: 'On the Way', bn: 'পথে রয়েছে' },
  delivered: { en: 'Delivered', bn: 'ডেলিভারি সম্পন্ন' },
};

// PUT /api/admin/orders/:id/logistics-status - Manual logistics status updates (Assigned, Picked Up, On the Way, Delivered)
adminRouter.put('/orders/:id/logistics-status', requirePermission('orders', 'edit'), (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const { logisticsStatus, note, leg, assignedRider } = req.body || {};

  if (!ALLOWED_LOGISTICS_STATUSES.includes(logisticsStatus)) {
    return res.status(400).json({
      error: 'Invalid logisticsStatus. Allowed values: assigned, picked_up, on_the_way, delivered.',
      code: 'INVALID_LOGISTICS_STATUS',
    });
  }

  const resolvedStatus = logisticsStatus as AllowedLogisticsStatus;
  const resolvedLeg: 'pickup' | 'delivery' = leg === 'pickup' ? 'pickup' : 'delivery';
  const cleanNote = typeof note === 'string' && note.trim() ? note.trim().slice(0, 300) : undefined;
  const actorName = req.user?.name || 'Logistics Staff';
  const nowIso = new Date().toISOString();

  let updatedOrder: any = null;
  let createdNotif: any = null;
  let transitionError: string | null = null;
  let forbiddenError: { error: string; code: string } | null = null;
  const isDeliveryActor = req.user?.role === 'staff' && isDeliveryStaffUser(req.user as any);
  const isWorkshopActor = req.user?.role === 'staff' && isWorkshopStaffUser(req.user as any);
  const canAssign = req.user?.role === 'admin' || hasStaffCapability(req.user as any, 'canAssignStaff');

  if (isWorkshopActor) {
    return res.status(403).json({
      error: 'Permission denied: Workshop staff cannot update logistics transit statuses.',
      code: 'WORKSHOP_LOGISTICS_FORBIDDEN',
    });
  }

  db.mutate(data => {
    const order: any = (data.orders || []).find(o => o.id === id || o.orderNumber === id);
    if (order) {
      if (isDeliveryActor && !isStopAssignedToRider(order, req.user, data)) {
        forbiddenError = {
          error: 'Permission denied: You can only update logistics status on stops assigned to you.',
          code: 'RIDER_STOP_FORBIDDEN',
        };
        return;
      }
      if (
        typeof assignedRider === 'string' &&
        assignedRider.trim() &&
        !canAssign &&
        assignedRider.trim().toLowerCase() !== String(order.assignedRider || '').trim().toLowerCase()
      ) {
        forbiddenError = {
          error: 'Permission denied: You do not have permission to assign delivery riders.',
          code: 'ASSIGN_STAFF_FORBIDDEN',
        };
        return;
      }
      const beforeState = resolveCanonicalOrderState(order, false);
      if (beforeState.isTerminal) {
        transitionError = `Order ${order.orderNumber || order.id} is already "${beforeState.canonicalStage}" and cannot be modified.`;
        return;
      }

      const linkedPickup: any = (data.pickups || []).find(
        p => p.orderId === order.id || p.order_id === order.id || p.orderNumber === order.orderNumber || p.order_number === order.orderNumber
      );

      let nextStage: string | undefined;
      if (resolvedStatus === 'picked_up') {
        if (beforeState.canonicalStage === 'pickup_scheduled' || beforeState.canonicalStage === 'deliveryman_enroute_pickup') {
          nextStage = 'fabric_received_at_shop';
        }
      } else if (resolvedStatus === 'on_the_way') {
        if (resolvedLeg === 'pickup') {
          if (['order_placed', 'pickup_scheduled', 'deliveryman_enroute_pickup'].includes(beforeState.canonicalStage)) {
            nextStage = 'deliveryman_enroute_pickup';
          }
        } else {
          nextStage = 'out_for_delivery';
        }
      } else if (resolvedStatus === 'delivered') {
        nextStage = 'delivered';
      }

      if (nextStage) {
        const check = canTransitionStage(beforeState.canonicalStage, nextStage, false);
        if (!check.allowed) {
          transitionError = check.reason || 'Stage transition is not allowed.';
          return;
        }
      }

      const beforeSnap = {
        stage: beforeState.canonicalStage,
        logisticsStatus: order.logisticsStatus || '',
        assignedRider: order.assignedRider || '',
      };

      order.logisticsStatus = resolvedStatus;
      if (!Array.isArray(order.logisticsStatusHistory)) order.logisticsStatusHistory = [];
      order.logisticsStatusHistory.unshift({
        status: resolvedStatus,
        timestamp: nowIso,
        updatedBy: actorName,
        note: cleanNote,
        leg: resolvedLeg,
      });

      if (typeof assignedRider === 'string' && assignedRider.trim()) {
        order.assignedRider = assignedRider.trim();
        const matchedStaff = findUnifiedRiderByName(data, assignedRider.trim());
        order.assignedDeliveryMan = {
          ...(order.assignedDeliveryMan || {
            phone: matchedStaff?.phone || data.settings?.hotline || '',
            vehicleNumber: data.settings?.shopCity || 'Chattogram'
          }),
          name: assignedRider.trim(),
          ...(matchedStaff?.phone ? { phone: matchedStaff.phone } : {}),
        };
      }

      if (resolvedStatus === 'assigned' && linkedPickup && (linkedPickup.status === 'scheduled' || !linkedPickup.status)) {
        linkedPickup.status = 'assigned';
        linkedPickup.logisticsStatus = 'assigned';
      } else if (resolvedStatus === 'picked_up' && linkedPickup) {
        linkedPickup.status = 'completed';
        linkedPickup.logisticsStatus = 'picked_up';
      } else if (resolvedStatus === 'on_the_way' && resolvedLeg === 'pickup' && linkedPickup) {
        linkedPickup.status = 'in_transit';
        linkedPickup.logisticsStatus = 'on_the_way';
      } else if (resolvedStatus === 'delivered' && linkedPickup) {
        linkedPickup.status = 'completed';
        linkedPickup.logisticsStatus = 'delivered';
      }

      if (linkedPickup && typeof assignedRider === 'string' && assignedRider.trim()) {
        linkedPickup.assignedRider = assignedRider.trim();
        linkedPickup.assigned_rider = assignedRider.trim();
      }

      if (nextStage) {
        applyCanonicalStageFields(order, false, nextStage, data);
        if (nextStage === 'delivered') {
          order.deliveredAt = nowIso;
          order.deliveredBy = actorName;
        }
      }

      if (!Array.isArray(order.statusHistory)) order.statusHistory = [];
      const statusLabel = LOGISTICS_STATUS_LABELS[resolvedStatus];
      order.statusHistory.push({
        id: 'his-' + Date.now().toString(36),
        stage: order.currentStage,
        timestamp: nowIso,
        changedBy: actorName,
        noteEn: cleanNote || `Logistics status updated to ${statusLabel.en} by ${actorName}.`,
        noteBn: cleanNote || `${actorName} লজিস্টিকস স্ট্যাটাস "${statusLabel.bn}" হিসেবে আপডেট করেছেন।`,
      });

      const afterSnap = {
        stage: resolveCanonicalOrderState(order, false).canonicalStage,
        logisticsStatus: order.logisticsStatus || '',
        assignedRider: order.assignedRider || '',
      };
      appendAuditLog(data, {
        category: 'order',
        action: afterSnap.stage === 'delivered' ? 'order_delivered' : afterSnap.stage === 'out_for_delivery' ? 'order_dispatched' : 'order_stage_changed',
        targetId: order.id,
        targetLabel: order.orderNumber || order.id,
        orderNumber: order.orderNumber || order.id,
        summary: `Logistics status for ${order.orderNumber || order.id}: ${statusLabel.en}`,
        actorId: req.user?.id,
        actorName,
        actorRole: req.user?.role,
        before: beforeSnap,
        after: afterSnap,
      });

      if (nextStage) {
        createdNotif = createAdminOrderNotification(order, nextStage, cleanNote || `Logistics status: ${statusLabel.en}`);
      }

      updatedOrder = mapBespokeOrderToAdminOrder(order);
      return;
    }

    // Also support manual logistics status updates on Ready-Made orders
    const rmOrder: any = (data.ready_made_orders || []).find(ro => ro.id === id || ro.order_number === id);
    if (rmOrder) {
      if (isDeliveryActor && !isStopAssignedToRider(rmOrder, req.user, data)) {
        forbiddenError = {
          error: 'Permission denied: You can only update logistics status on stops assigned to you.',
          code: 'RIDER_STOP_FORBIDDEN',
        };
        return;
      }
      if (
        typeof assignedRider === 'string' &&
        assignedRider.trim() &&
        !canAssign &&
        assignedRider.trim().toLowerCase() !== String(rmOrder.assignedRider || '').trim().toLowerCase()
      ) {
        forbiddenError = {
          error: 'Permission denied: You do not have permission to assign delivery riders.',
          code: 'ASSIGN_STAFF_FORBIDDEN',
        };
        return;
      }
      const beforeState = resolveCanonicalOrderState(rmOrder, true);
      if (beforeState.isTerminal) {
        transitionError = `Order ${rmOrder.order_number} is already "${beforeState.canonicalStage}" and cannot be modified.`;
        return;
      }

      let nextStage: string | undefined;
      if (resolvedStatus === 'on_the_way') nextStage = 'out_for_delivery';
      else if (resolvedStatus === 'delivered') nextStage = 'delivered';

      if (nextStage) {
        const check = canTransitionStage(beforeState.canonicalStage, nextStage, true);
        if (!check.allowed) {
          transitionError = check.reason || 'Stage transition is not allowed.';
          return;
        }
      }

      const beforeSnap = {
        stage: beforeState.canonicalStage,
        logisticsStatus: rmOrder.logisticsStatus || '',
        assignedRider: rmOrder.assignedRider || '',
      };

      rmOrder.logisticsStatus = resolvedStatus;
      if (!Array.isArray(rmOrder.logisticsStatusHistory)) rmOrder.logisticsStatusHistory = [];
      rmOrder.logisticsStatusHistory.unshift({
        status: resolvedStatus,
        timestamp: nowIso,
        updatedBy: actorName,
        note: cleanNote,
        leg: 'delivery',
      });
      if (typeof assignedRider === 'string' && assignedRider.trim()) {
        rmOrder.assignedRider = assignedRider.trim();
      }
      if (nextStage) {
        applyCanonicalStageFields(rmOrder, true, nextStage, data);
        if (nextStage === 'delivered') {
          rmOrder.deliveredAt = nowIso;
          rmOrder.deliveredBy = actorName;
        }
      }
      rmOrder.updated_at = nowIso;
      if (!Array.isArray(rmOrder.status_history)) rmOrder.status_history = [];
      rmOrder.status_history.push({
        status: rmOrder.order_status,
        stage: nextStage || beforeState.canonicalStage,
        timestamp: nowIso,
        changedBy: actorName,
        note: cleanNote || `Logistics status updated to ${LOGISTICS_STATUS_LABELS[resolvedStatus].en}`,
      });

      const afterSnap = {
        stage: resolveCanonicalOrderState(rmOrder, true).canonicalStage,
        logisticsStatus: rmOrder.logisticsStatus || '',
        assignedRider: rmOrder.assignedRider || '',
      };
      appendAuditLog(data, {
        category: 'order',
        action: afterSnap.stage === 'delivered' ? 'order_delivered' : afterSnap.stage === 'out_for_delivery' ? 'order_dispatched' : 'order_stage_changed',
        targetId: rmOrder.id,
        targetLabel: rmOrder.order_number,
        orderNumber: rmOrder.order_number,
        summary: `Logistics status for ${rmOrder.order_number}: ${LOGISTICS_STATUS_LABELS[resolvedStatus].en}`,
        actorId: req.user?.id,
        actorName,
        actorRole: req.user?.role,
        before: beforeSnap,
        after: afterSnap,
      });

      const mappedRmForNotif = mapReadyMadeOrderToAdminOrder(rmOrder);
      if (nextStage) {
        createdNotif = createAdminOrderNotification(
          mappedRmForNotif,
          nextStage,
          cleanNote || `Logistics status: ${LOGISTICS_STATUS_LABELS[resolvedStatus].en}`
        );
      }
      updatedOrder = mappedRmForNotif;
    }
  });

  if (forbiddenError) {
    return res.status(403).json(forbiddenError);
  }

  if (transitionError) {
    return res.status(400).json({ error: transitionError, code: 'INVALID_STAGE_TRANSITION' });
  }

  if (!updatedOrder) {
    return res.status(404).json({ error: 'Order not found' });
  }

  if (createdNotif) {
    broadcastServerNotification(createdNotif, updatedOrder);
  }

  res.json({
    message: `Logistics status updated to ${LOGISTICS_STATUS_LABELS[resolvedStatus].en}`,
    order: updatedOrder,
  });
});

// PUT /api/admin/orders/:id/route-metrics - Persist operational route distance/ETA summary on an order (Bespoke + Ready-Made)
adminRouter.put('/orders/:id/route-metrics', requirePermission('orders', 'edit'), (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const { pickupRouteSummary, deliveryRouteSummary } = req.body || {};

  const normalizeMetric = (raw: any) => {
    if (!raw || typeof raw !== 'object') return undefined;
    const distanceMeters = Number(raw.distanceMeters);
    const durationSeconds = Number(raw.durationSeconds);
    if (!Number.isFinite(distanceMeters) || distanceMeters < 0 || !Number.isFinite(durationSeconds) || durationSeconds < 0) {
      return undefined;
    }
    return {
      distanceMeters: Math.round(distanceMeters),
      distanceKm: Number((distanceMeters / 1000).toFixed(2)),
      durationSeconds: Math.round(durationSeconds),
      durationMinutes: Math.max(1, Math.round(durationSeconds / 60)),
      calculatedAt: new Date().toISOString(),
      travelMode: 'DRIVING' as const,
    };
  };

  const validPickup = normalizeMetric(pickupRouteSummary);
  const validDelivery = normalizeMetric(deliveryRouteSummary);
  if (!validPickup && !validDelivery) {
    return res.status(400).json({ error: 'Valid numeric route summary is required.' });
  }

  let updatedOrder: any = null;
  db.mutate(data => {
    const order: any = (data.orders || []).find(o => o.id === id || o.orderNumber === id);
    if (order) {
      if (validPickup) {
        order.pickupRouteSummary = validPickup;
        if (order.pickupAddress) order.pickupAddress.routeSummary = validPickup;
        const linkedPickup: any = (data.pickups || []).find(
          p => p.orderId === order.id || p.order_id === order.id || p.orderNumber === order.orderNumber
        );
        if (linkedPickup) linkedPickup.pickupRouteSummary = validPickup;
      }
      if (validDelivery) {
        order.deliveryRouteSummary = validDelivery;
        if (order.deliveryAddress) order.deliveryAddress.routeSummary = validDelivery;
      }
      updatedOrder = order;
      return;
    }

    const rmOrder: any = (data.ready_made_orders || []).find(ro => ro.id === id || ro.order_number === id);
    if (rmOrder) {
      if (validPickup) rmOrder.pickupRouteSummary = validPickup;
      if (validDelivery) rmOrder.deliveryRouteSummary = validDelivery;
      rmOrder.updated_at = new Date().toISOString();
      updatedOrder = rmOrder;
    }
  });

  if (!updatedOrder) {
    return res.status(404).json({ error: 'Order not found' });
  }

  res.json({ message: 'Order route metrics updated', order: updatedOrder });
});

// GET /api/admin/payments - Payment reconciliation (single canonical source of truth, excluding cancelled from active totals)
adminRouter.get(
  '/payments',
  requireAnyPermission(['reports', 'orders'], 'view'),
  (req: AuthenticatedRequest, res: Response) => {
    const data = db.getData();
    const bespokeOrders = (data.orders || []).filter((o: any) => !o.parentCartOrderNumber);
    const rmOrders = data.ready_made_orders || [];

    const payments = [
      ...bespokeOrders.map((o: any) => {
        const canonical = resolveCanonicalOrderState(o, false);
        const trxId = String(o.paymentTrxId || o.transactionId || '').trim();
        return {
          id: 'pay-' + o.id,
          orderId: o.id,
          orderNumber: o.orderNumber,
          orderType: 'bespoke',
          orderStage: canonical.canonicalStage,
          isCancelled: canonical.isCancelled || canonical.isReturned,
          isTerminal: canonical.isTerminal,
          isExcludedFromFinancials: canonical.isExcludedFromFinancials,
          canReversePayment:
            !canonical.isCancelled &&
            !canonical.isReturned &&
            !canonical.isRefunded &&
            canonical.paidAmount > 0,
          customerName: o.customerName || 'Customer',
          customerPhone: o.customerPhone || '',
          amount: canonical.totalAmount,
          payableAmount:
            typeof o.payableAmount === 'number' && o.payableAmount > 0 && o.payableAmount < canonical.totalAmount && canonical.paidAmount === 0
              ? o.payableAmount
              : canonical.dueAmount,
          paidAmount: canonical.paidAmount,
          advancePaid: canonical.paidAmount,
          balanceDue: canonical.dueAmount,
          refundAmount: canonical.refundAmount,
          isRefunded: canonical.isRefunded,
          paymentMethod: canonical.paymentMethod,
          paymentStatus: canonical.paymentStatus,
          transactionId: trxId,
          method: canonical.paymentMethod,
          status: canonical.paymentStatus,
          trxId,
          paymentNote: o.paymentNote || '',
          paymentVerifiedBy: o.paymentVerifiedBy || '',
          createdAt: o.createdAt || ''
        };
      }),
      ...rmOrders.map((ro: any) => {
        const canonical = resolveCanonicalOrderState(ro, true);
        const trxId = String(ro.payment_trx_id || ro.paymentTrxId || '').trim();
        return {
          id: 'pay-rm-' + ro.id,
          orderId: ro.id,
          orderNumber: ro.order_number,
          orderType: 'ready_made',
          orderStage: canonical.canonicalStage,
          isCancelled: canonical.isCancelled || canonical.isReturned,
          isTerminal: canonical.isTerminal,
          isExcludedFromFinancials: canonical.isExcludedFromFinancials,
          canReversePayment:
            !canonical.isCancelled &&
            !canonical.isReturned &&
            !canonical.isRefunded &&
            canonical.paidAmount > 0,
          customerName: ro.customer_name || 'Customer',
          customerPhone: ro.customer_phone || '',
          amount: canonical.totalAmount,
          payableAmount:
            typeof ro.payable_amount === 'number' && ro.payable_amount > 0 && ro.payable_amount < canonical.totalAmount && canonical.paidAmount === 0
              ? ro.payable_amount
              : canonical.dueAmount,
          paidAmount: canonical.paidAmount,
          advancePaid: canonical.paidAmount,
          balanceDue: canonical.dueAmount,
          refundAmount: canonical.refundAmount,
          isRefunded: canonical.isRefunded,
          paymentMethod: canonical.paymentMethod,
          paymentStatus: canonical.paymentStatus,
          transactionId: trxId,
          method: canonical.paymentMethod,
          status: canonical.paymentStatus,
          trxId,
          paymentNote: (ro as any).payment_note || '',
          paymentVerifiedBy: (ro as any).payment_verified_by || '',
          createdAt: ro.created_at || ''
        };
      })
    ].sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());

    const { page, limit } = parsePaginationParams(req.query as Record<string, any>, {
      defaultLimit: 100,
      maxLimit: 100,
    });
    const pagedPayments = paginateArray(payments, page, limit);
    res.json({ payments: pagedPayments.items, meta: pagedPayments.meta });
  }
);

// PUT /api/admin/payments/:id/verify - Verify, partially record, or edit TrxID (Admin & Manager only)
adminRouter.put(
  '/payments/:id/verify',
  requireAdminOrManager,
  (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    const { status, trxId, paidAmount, note } = req.body || {};
    const nextStatus = String(status || 'paid').trim().toLowerCase();

    if (!ALLOWED_PAYMENT_STATUSES.has(nextStatus)) {
      return res.status(400).json({ error: 'Invalid payment status' });
    }
    if (nextStatus === 'refunded') {
      return res.status(400).json({
        error: 'Refunds must be submitted with an explicit amount and reason via the Refund action.',
        code: 'USE_REFUND_ENDPOINT',
      });
    }

    const hasTrxUpdate = trxId !== undefined;
    const cleanTrxId = hasTrxUpdate ? String(trxId || '').trim().slice(0, 80) : undefined;
    const hasPaidAmount = paidAmount !== undefined && paidAmount !== null && paidAmount !== '';
    const numericPaid = hasPaidAmount ? Number(paidAmount) : undefined;
    if (hasPaidAmount && (!Number.isFinite(numericPaid) || (numericPaid as number) < 0)) {
      return res.status(400).json({ error: 'Paid amount must be a non-negative number' });
    }
    const cleanNote = note !== undefined ? String(note || '').trim().slice(0, 240) : undefined;
    const verifiedBy = req.user?.name || req.user?.email || 'Admin';
    const nowIso = new Date().toISOString();

    let updatedOrder: any = null;
    let validationError: { status: number; error: string; code: string } | null = null;

    db.mutate((data) => {
      const order = (data.orders || []).find(
        (o: any) => 'pay-' + o.id === id || o.id === id || o.orderNumber === id
      );
      if (order) {
        const beforeState = resolveCanonicalOrderState(order, false);
        if (beforeState.isCancelled || beforeState.isReturned) {
          validationError = { status: 400, error: 'Payment actions are disabled on cancelled or returned orders.', code: 'ORDER_CANCELLED' };
          return;
        }
        if (
          (nextStatus === 'cod_collected' || nextStatus === 'paid') &&
          !canCollectCodAtStage(beforeState.canonicalStage)
        ) {
          validationError = {
            status: 400,
            error: 'Manual payment collection (Mark Paid / Collect COD) is only allowed once the order is Out for Delivery.',
            code: 'PAYMENT_ONLY_AT_OUT_FOR_DELIVERY',
          };
          return;
        }

        capturePaymentSnapshot(order, false, nextStatus === 'cod_collected' ? 'cod_collected' : 'payment_verified');
        const total = beforeState.totalAmount;
        let nextPaid = beforeState.paidAmount;
        let nextDue = beforeState.dueAmount;
        let canonicalNextStatus: any = nextStatus;

        if (nextStatus === 'paid' || nextStatus === 'cod_collected') {
          nextPaid = total;
          nextDue = 0;
        } else {
          nextPaid = hasPaidAmount
            ? Math.min(total, Math.max(0, roundMoney(numericPaid as number)))
            : Math.min(total, Math.max(0, beforeState.paidAmount));
          nextDue = roundMoney(Math.max(0, total - nextPaid));
          if (nextPaid >= total && total > 0) {
            canonicalNextStatus = 'paid';
            nextDue = 0;
          } else if (nextPaid > 0) {
            canonicalNextStatus = 'advance_paid';
          }
        }

        applyCanonicalPaymentFields(
          order,
          false,
          {
            paymentStatus: canonicalNextStatus,
            paidAmount: nextPaid,
            dueAmount: nextDue,
            ...(hasTrxUpdate ? { trxId: cleanTrxId } : {}),
            ...(canonicalNextStatus === 'cod_collected'
              ? { codCollectedAmount: roundMoney(Math.max(0, nextPaid - beforeState.paidAmount)) || total, codCollectedAt: nowIso, codCollectedBy: verifiedBy }
              : {}),
          },
          data
        );
        if (hasTrxUpdate) order.transactionId = cleanTrxId;
        if (cleanNote !== undefined) (order as any).paymentNote = cleanNote;
        (order as any).paymentVerifiedBy = verifiedBy;
        (order as any).paymentUpdatedAt = nowIso;

        if (!Array.isArray(order.statusHistory)) order.statusHistory = [];
        const evtStage = canonicalNextStatus === 'cod_collected' ? 'cod_collected' : 'payment_verified';
        order.statusHistory.push({
          id: 'his-pay-' + Date.now().toString(36),
          stage: evtStage,
          eventType: evtStage,
          timestamp: nowIso,
          changedBy: verifiedBy,
          noteEn: `Payment updated to ${canonicalNextStatus} (Paid ৳${nextPaid}, Due ৳${nextDue}) by ${verifiedBy}${cleanTrxId ? ` · TrxID: ${cleanTrxId}` : ''}${cleanNote ? ` — ${cleanNote}` : ''}`,
          noteBn: `পেমেন্ট আপডেট: ${canonicalNextStatus} (পরিশোধিত ৳${nextPaid}, বাকি ৳${nextDue}) — ${verifiedBy}`,
        });

        appendAuditLog(data, {
          category: 'payment',
          action: evtStage,
          targetId: order.id,
          targetLabel: order.orderNumber || order.id,
          orderNumber: order.orderNumber || order.id,
          summary: `Payment for ${order.orderNumber || order.id}: ${beforeState.paymentStatus} (Paid ৳${beforeState.paidAmount}) -> ${canonicalNextStatus} (Paid ৳${nextPaid})`,
          actorId: req.user?.id,
          actorName: verifiedBy,
          actorRole: req.user?.role,
          before: { paymentStatus: beforeState.paymentStatus, paidAmount: beforeState.paidAmount, dueAmount: beforeState.dueAmount },
          after: { paymentStatus: canonicalNextStatus, paidAmount: nextPaid, dueAmount: nextDue, ...(cleanTrxId ? { trxId: cleanTrxId } : {}) },
        });

        updatedOrder = mapBespokeOrderToAdminOrder(order);
        return;
      }

      const rmOrder = (data.ready_made_orders || []).find(
        (ro: any) => 'pay-rm-' + ro.id === id || ro.id === id || ro.order_number === id
      );
      if (rmOrder) {
        const beforeState = resolveCanonicalOrderState(rmOrder, true);
        if (beforeState.isCancelled || beforeState.isReturned) {
          validationError = { status: 400, error: 'Payment actions are disabled on cancelled or returned orders.', code: 'ORDER_CANCELLED' };
          return;
        }
        if (
          (nextStatus === 'cod_collected' || nextStatus === 'paid') &&
          !canCollectCodAtStage(beforeState.canonicalStage)
        ) {
          validationError = {
            status: 400,
            error: 'Manual payment collection (Mark Paid / Collect COD) is only allowed once the order is Out for Delivery.',
            code: 'PAYMENT_ONLY_AT_OUT_FOR_DELIVERY',
          };
          return;
        }

        capturePaymentSnapshot(rmOrder, true, nextStatus === 'cod_collected' ? 'cod_collected' : 'payment_verified');
        const total = beforeState.totalAmount;
        let nextPaid = beforeState.paidAmount;
        let nextDue = beforeState.dueAmount;
        let canonicalNextStatus: any = nextStatus;

        if (nextStatus === 'paid' || nextStatus === 'cod_collected') {
          nextPaid = total;
          nextDue = 0;
        } else {
          nextPaid = hasPaidAmount
            ? Math.min(total, Math.max(0, roundMoney(numericPaid as number)))
            : Math.min(total, Math.max(0, beforeState.paidAmount));
          nextDue = roundMoney(Math.max(0, total - nextPaid));
          if (nextPaid >= total && total > 0) {
            canonicalNextStatus = 'paid';
            nextDue = 0;
          } else if (nextPaid > 0) {
            canonicalNextStatus = 'advance_paid';
          }
        }

        applyCanonicalPaymentFields(
          rmOrder,
          true,
          {
            paymentStatus: canonicalNextStatus,
            paidAmount: nextPaid,
            dueAmount: nextDue,
            ...(hasTrxUpdate ? { trxId: cleanTrxId } : {}),
            ...(canonicalNextStatus === 'cod_collected'
              ? { codCollectedAmount: roundMoney(Math.max(0, nextPaid - beforeState.paidAmount)) || total, codCollectedAt: nowIso, codCollectedBy: verifiedBy }
              : {}),
          },
          data
        );
        if (cleanNote !== undefined) (rmOrder as any).payment_note = cleanNote;
        (rmOrder as any).payment_verified_by = verifiedBy;

        if ((canonicalNextStatus === 'paid' || canonicalNextStatus === 'advance_paid') && beforeState.canonicalStage === 'order_placed') {
          applyCanonicalStageFields(rmOrder, true, 'confirmed', data);
        }

        const evtStage = canonicalNextStatus === 'cod_collected' ? 'cod_collected' : 'payment_verified';
        rmOrder.status_history = rmOrder.status_history || [];
        rmOrder.status_history.push({
          status: evtStage,
          stage: evtStage,
          eventType: evtStage,
          timestamp: nowIso,
          changedBy: verifiedBy,
          note: `Payment marked as ${canonicalNextStatus} (Paid ৳${nextPaid}, Due ৳${nextDue}) by ${verifiedBy}${cleanTrxId ? ` (TrxID: ${cleanTrxId})` : ''}${cleanNote ? ` — ${cleanNote}` : ''}`
        } as any);
        rmOrder.updated_at = nowIso;

        appendAuditLog(data, {
          category: 'payment',
          action: evtStage,
          targetId: rmOrder.id,
          targetLabel: rmOrder.order_number,
          orderNumber: rmOrder.order_number,
          summary: `Payment for ${rmOrder.order_number}: ${beforeState.paymentStatus} (Paid ৳${beforeState.paidAmount}) -> ${canonicalNextStatus} (Paid ৳${nextPaid})`,
          actorId: req.user?.id,
          actorName: verifiedBy,
          actorRole: req.user?.role,
          before: { paymentStatus: beforeState.paymentStatus, paidAmount: beforeState.paidAmount, dueAmount: beforeState.dueAmount },
          after: { paymentStatus: canonicalNextStatus, paidAmount: nextPaid, dueAmount: nextDue, ...(cleanTrxId ? { trxId: cleanTrxId } : {}) },
        });

        updatedOrder = mapReadyMadeOrderToAdminOrder(rmOrder);
      }
    });

    if (validationError) {
      return res.status(validationError.status).json({ error: validationError.error, code: validationError.code });
    }

    if (!updatedOrder) {
      return res.status(404).json({ error: 'Order payment record not found' });
    }

    res.json({ message: 'Payment status updated', order: updatedOrder });
  }
);

// GET /api/admin/integrity/report - View latest order/payment reconciliation migration report
adminRouter.get('/integrity/report', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
  const data = db.getData() as any;
  res.json({
    report: data.lastIntegrityMigration || {
      ranAt: new Date().toISOString(),
      repairedOrdersCount: 0,
      repairedPickupsCount: 0,
      changes: [],
    },
  });
});

// POST /api/admin/integrity/reconcile - Run idempotent order/payment reconciliation migration on demand
adminRouter.post('/integrity/reconcile', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
  let report: any = null;
  db.mutate((data) => {
    report = reconcileOrderIntegrity(data);
  });
  res.json({ success: true, report });
});

// Mount extracted modular sub-routes for Catalog, Measurements & Operations
registerAdminCatalogRoutes(adminRouter);
registerAdminMeasurementRoutes(adminRouter);
registerAdminOperationsRoutes(adminRouter);

