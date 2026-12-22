import { Router, Response } from 'express';
import { db, restoreBespokeOrderInventory, restoreReadyMadeOrderInventory } from '../db';
import { requireAdmin, requireStaffOrAdmin, AuthenticatedRequest, hashPassword, revokeAllSessionsForUser } from '../auth';
import {
  requirePermission,
  requireAnyPermission,
  requireAdminOrManager,
  validateStaffMutation,
  buildUserPermissions,
  getStaffRoleTier
} from '../lib/permissions';
import { handleAdminLogin } from './auth';
import { broadcastServerNotification } from './realtime';
import { syncMeasurementPromptsToFields } from '../../src/utils/measurementPromptSync';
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
  computeFabricCostFields,
  getFabricUnitCostBreakdown,
  getProductUnitCostBreakdown,
  roundMoney,
} from '../lib/costAccounting';

export const adminRouter = Router();

// Unauthenticated Admin / Shop Master Login Route (POST only, rate-limited at mount)
adminRouter.post('/login', handleAdminLogin);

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
  } else if (s === 'quality_and_ironing' || s === 'ready' || s === 'quality_check') {
    titleEn = 'Ready for Delivery';
    titleBn = 'পোশাক তৈরি ও ডেলিভারির জন্য প্রস্তুত';
    msgEn = note || `Your bespoke ${order.garment?.nameEn || 'garment'} passed our 12-point quality check, steam pressed & packed.`;
    msgBn = note || `আপনার পোশাকের কোয়ালিটি চেক ও স্টিম আয়রন সম্পন্ন হয়েছে, ডেলিভারির জন্য প্রস্তুত।`;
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
  const st = normalizeStage(o?.currentStage || o?.status || '').toLowerCase();
  const paySt = String(o?.paymentStatus || '').toLowerCase();
  return st === 'cancelled' || st === 'returned' || paySt === 'refunded';
}

function isCancelledOrRefundedReadyMade(ro: any): boolean {
  const st = String(ro?.order_status || '').toLowerCase();
  const paySt = String(ro?.payment_status || '').toLowerCase();
  return st === 'cancelled' || st === 'returned' || paySt === 'refunded';
}

function isPaymentPendingVerification(status: any): boolean {
  const s = String(status || 'pending').toLowerCase();
  return !['paid', 'cod_collected', 'verified', 'completed', 'refunded'].includes(s);
}

// GET /api/admin/dashboard - Dashboard KPIs, Weekly Revenue Chart, Alerts & Top 5 Garments
adminRouter.get('/dashboard', requirePermission('reports', 'view'), (req: AuthenticatedRequest, res: Response) => {
  const data = db.getData();
  const orders = data.orders || [];
  const rmOrders = data.ready_made_orders || [];
  const standaloneOrders = orders.filter((o: any) => !o.parentCartOrderNumber);

  const activeStandaloneBespoke = standaloneOrders.filter((o: any) => !isCancelledOrRefundedBespoke(o));
  const activeAllBespoke = orders.filter((o: any) => !isCancelledOrRefundedBespoke(o));
  const activeRM = rmOrders.filter((ro: any) => !isCancelledOrRefundedReadyMade(ro));

  const todayStr = toDhakaDateKey(new Date());

  const todayBespoke = activeStandaloneBespoke.filter(
    (o: any) => o.createdAt && toDhakaDateKey(o.createdAt) === todayStr
  );
  const todayRM = activeRM.filter(
    (ro: any) => ro.created_at && toDhakaDateKey(ro.created_at) === todayStr
  );
  const todayNewOrdersCount = todayBespoke.length + todayRM.length;
  const todayRevenue =
    todayBespoke.reduce((sum: number, o: any) => sum + (Number(o.grandTotal ?? o.total) || 0), 0) +
    todayRM.reduce((sum: number, ro: any) => sum + (Number(ro.total) || 0), 0);

  const pendingPickupsCount = (data.pickups || []).filter((p: any) => {
    const linked = (data.orders || []).find(
      (o: any) => o.id === p.order_id || o.id === p.orderId || o.orderNumber === p.order_number || o.orderNumber === p.orderNumber
    );
    if (linked) {
      const lst = String(linked.currentStage || linked.status || '').toLowerCase();
      if (lst === 'cancelled' || lst === 'returned') return false;
    }
    return p.status === 'pending' || p.status === 'scheduled';
  }).length;

  const ordersInTailoringCount = activeAllBespoke.filter((o: any) => {
    const st = normalizeStage(o.currentStage || o.status);
    return ['fabric_received', 'cutting', 'sewing', 'quality_check'].includes(st);
  }).length;

  // Match GET /api/admin/delivery pendingDelivery queue (QC-completed ready bespoke + confirmed/processing/ready ready-made)
  const readyBespokeCount = activeAllBespoke.filter((o: any) => {
    const rawStage = String(o.currentStage || o.status || '').toLowerCase();
    return rawStage === 'ready';
  }).length;
  const readyRMCount = activeRM.filter((ro: any) => {
    const st = String(ro.order_status || '').toLowerCase();
    return st === 'confirmed' || st === 'processing' || st === 'ready';
  }).length;
  const readyForDeliveryCount = readyBespokeCount + readyRMCount;

  const totalRevenue =
    activeStandaloneBespoke.reduce((sum: number, o: any) => sum + (Number(o.grandTotal ?? o.total) || 0), 0) +
    activeRM.reduce((sum: number, ro: any) => sum + (Number(ro.total) || 0), 0);

  // Pending payment verifications across active bespoke & ready-made orders
  const pendingPaymentsCount =
    activeStandaloneBespoke.filter((o: any) => isPaymentPendingVerification(o.paymentStatus)).length +
    activeRM.filter((ro: any) => isPaymentPendingVerification(ro.payment_status)).length;

  // Low stock across both Fabrics catalog and Ready-Made product variants
  const lowStockFabricsCount = (data.fabrics_catalog || []).filter(
    (f: any) => (typeof f.stockGaz === 'number' ? f.stockGaz : 85) <= (f.lowStockThresholdGaz ?? 15)
  ).length;
  const rmVariants = typeof db.getProductVariants === 'function' ? db.getProductVariants() : (data.product_variants || []);
  const lowStockReadyMadeCount = rmVariants.filter(
    (v: any) => Number(v.stock_quantity || 0) <= Number(v.low_stock_threshold ?? 5)
  ).length;
  const totalLowStockCount = lowStockFabricsCount + lowStockReadyMadeCount;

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

  // Merge Bespoke & Ready-Made recent orders sorted newest-first
  const bespokeRecent = orders.map((o: any) => ({
    ...o,
    orderType: o.orderType || (o.fabricDetails?.fabricSource === 'shop_fabric' ? 'fabric_and_tailoring' : 'custom_own_fabric'),
    isReadyMade: false
  }));

  const rmStageMap: Record<string, string> = {
    pending: 'fabric_received_at_shop',
    confirmed: 'fabric_received_at_shop',
    processing: 'quality_and_ironing',
    shipped: 'out_for_delivery',
    delivered: 'delivered',
    cancelled: 'cancelled'
  };

  const rmRecent = rmOrders.map((ro: any) => {
    const mappedStage = rmStageMap[String(ro.order_status || '').toLowerCase()] || 'fabric_received_at_shop';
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
      grandTotal: ro.total,
      total: ro.total,
      paymentMethod: ro.payment_method,
      paymentStatus: ro.payment_status,
      currentStage: mappedStage,
      status: mappedStage
    };
  });

  const recentOrders = [...bespokeRecent, ...rmRecent]
    .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime())
    .slice(0, 5);

  res.json({
    kpis: {
      todayNewOrdersCount,
      pendingPickupsCount,
      ordersInTailoringCount,
      readyForDeliveryCount,
      todayRevenue,
      totalOrdersCount: activeStandaloneBespoke.length + activeRM.length,
      totalRevenue,
      pendingPaymentsCount,
      lowStockFabricsCount,
      lowStockReadyMadeCount,
      totalLowStockCount,
      activeStaffCount: (data.staff || []).filter((s: any) => s.active).length,
      totalCustomersCount: (data.users || []).filter((u: any) => u.role === 'customer').length
    },
    weeklyRevenue,
    topGarments,
    recentOrders,
    pendingPickups: (data.pickups || []).filter((p: any) => p.status === 'pending' || p.status === 'scheduled').slice(0, 4)
  });
});

function mapReadyMadeOrderToAdminOrder(ro: any) {
  const stMap: Record<string, string> = {
    pending: 'fabric_received_at_shop',
    confirmed: 'fabric_received_at_shop',
    processing: 'quality_and_ironing',
    ready: 'ready',
    shipped: 'out_for_delivery',
    delivered: 'delivered',
    cancelled: 'cancelled',
    returned: 'returned'
  };
  const mappedStage = stMap[String(ro.order_status || '').toLowerCase()] || 'fabric_received_at_shop';
  const paySt = String(ro.payment_status || 'pending').toLowerCase();
  const totalAmount = Number(ro.total) || 0;
  const paidAmount =
    paySt === 'paid' || paySt === 'cod_collected' || paySt === 'verified' || paySt === 'completed'
      ? totalAmount
      : paySt === 'advance_paid'
      ? Math.round(totalAmount * 0.5)
      : 0;
  const balanceDue = paySt === 'refunded' ? 0 : Math.max(0, totalAmount - paidAmount);

  const normalizedHistory = Array.isArray(ro.status_history)
    ? ro.status_history.map((h: any, idx: number) => ({
        id: h.id || `rm-his-${idx}`,
        stage: stMap[String(h.status || '').toLowerCase()] || h.stage || h.status || mappedStage,
        timestamp: h.timestamp || ro.created_at,
        changedBy: h.changedBy || h.updatedBy || 'System',
        noteEn: h.noteEn || h.note || '',
        noteBn: h.noteBn || h.note || ''
      }))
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
    grandTotal: totalAmount,
    total: totalAmount,
    paidAmount,
    balanceDue,
    paymentMethod: ro.payment_method,
    paymentStatus: ro.payment_status,
    paymentTrxId: ro.payment_trx_id || ro.latest_tran_id || '',
    currentStage: mappedStage,
    status: mappedStage,
    rawOrderStatus: ro.order_status,
    assignedTailor: '',
    assignedRider: ro.assignedRider || '',
    tailorNotes: ro.notes || '',
    proofPhotoUrl: ro.proofPhotoUrl || '',
    statusHistory: normalizedHistory,
    logisticsStatus: ro.logisticsStatus,
    logisticsStatusHistory: ro.logisticsStatusHistory || [],
    refundAmount: ro.refundAmount,
    refundReason: ro.refundReason,
    refundedAt: ro.refundedAt
  };
}

// GET /api/admin/orders - Unified table list across all 3 business divisions (Custom Own Fabric, Fabric + Tailoring, Ready-Made)
adminRouter.get('/orders', requirePermission('orders', 'view'), (req: AuthenticatedRequest, res: Response) => {
  const { status, dateRange, paymentStatus, search, orderType } = req.query;
  const data = db.getData();

  const bespokeOrders = (data.orders || []).map((o: any) => {
    const resolvedType = o.orderType || (o.fabricDetails?.fabricSource === 'shop_fabric' ? 'fabric_and_tailoring' : 'custom_own_fabric');
    return {
      ...o,
      orderType: resolvedType,
      isReadyMade: false
    };
  });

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

  if (search && typeof search === 'string') {
    const q = search.trim().toLowerCase();
    orders = orders.filter(o =>
      o.orderNumber?.toLowerCase().includes(q) ||
      o.customerName?.toLowerCase().includes(q) ||
      o.customerPhone?.toLowerCase().includes(q) ||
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

  res.json({ orders });
});

// GET /api/admin/orders/:id - Order details by ID
adminRouter.get('/orders/:id', requirePermission('orders', 'view'), (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const data = db.getData();
  const order = data.orders.find(o => o.id === id || o.orderNumber === id);

  if (!order) {
    const rmOrder = (data.ready_made_orders || []).find(ro => ro.id === id || ro.order_number === id);
    if (rmOrder) {
      const mapped = mapReadyMadeOrderToAdminOrder(rmOrder);
      const deliveryRiders = data.staff.filter(s => s.role === 'Delivery Rider');
      return res.json({
        order: { ...mapped, normalizedStage: normalizeStage(mapped.currentStage) },
        customer: {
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

  // Find customer
  const customer = data.users.find(u => u.id === order.userId || u.phone === order.customerPhone) || {
    name: order.customerName,
    phone: order.customerPhone,
    email: order.customerEmail || 'guest@digitaldorji.com'
  };

  // Tailors & Delivery staff lists
  const tailors = data.staff.filter(s => s.role === 'Master Tailor' || s.role === 'Cutting Master' || s.role === 'Artisan Stitcher');
  const deliveryRiders = data.staff.filter(s => s.role === 'Delivery Rider');

  res.json({
    order: {
      ...order,
      normalizedStage: normalizeStage(order.currentStage || order.status)
    },
    customer,
    tailors,
    deliveryRiders
  });
});

// PUT /api/admin/orders/:id/status & /api/admin/orders/:id/stage - Update order status pipeline & trigger real-time alert
const handleStatusUpdate = (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const status = req.body.stage || req.body.status;
  const note = req.body.note;

  if (!status) {
    return res.status(400).json({ error: 'Status or stage is required' });
  }

  let updatedOrder: any = null;
  let createdNotif: any = null;

  db.mutate(data => {
    const order = data.orders.find(o => o.id === id || o.orderNumber === id);
    if (order) {
      order.currentStage = status;
      order.status = status;

      if (!order.statusHistory) order.statusHistory = [];

      const historyItem = {
        id: 'his-' + Date.now().toString(36),
        stage: status,
        timestamp: new Date().toISOString(),
        changedBy: req.user?.name || 'Admin',
        noteEn: note || `Status updated to ${status.replace(/_/g, ' ')}`,
        noteBn: note || `অর্ডার স্ট্যাটাস পরিবর্তিত হয়েছে: ${status}`
      };

      order.statusHistory.push(historyItem);

      if (status === 'cancelled') {
        restoreBespokeOrderInventory(data, order, note || 'Order Cancelled by Admin');
      }

      // Create rich notification object
      createdNotif = createAdminOrderNotification(order, status, note);

      // Save notification in database with rendered SMS template from Shop Settings
      if (!data.notifications) data.notifications = [];
      const renderedSms = renderSmsTemplate(data.settings, status, {
        customerName: order.customerName,
        orderNumber: order.orderNumber,
        amount: order.grandTotal || order.total || 0,
      });
      data.notifications.push({
        id: createdNotif.id,
        order_id: order.id,
        order_number: order.orderNumber,
        channel: 'realtime_and_sms',
        recipient: order.customerPhone || 'N/A',
        template: renderedSms,
        status: 'delivered',
        sent_at: new Date().toISOString(),
        notification: createdNotif
      });

      updatedOrder = {
        ...order,
        orderType: order.orderType || (order.fabricDetails?.fabricSource === 'shop_fabric' ? 'fabric_and_tailoring' : 'custom_own_fabric'),
        isReadyMade: false
      };
    } else {
      // Support updating Ready-Made order stage directly from unified AdminOrders view
      const rmOrder = (data.ready_made_orders || []).find(ro => ro.id === id || ro.order_number === id);
      if (rmOrder) {
        const rmStatusMap: Record<string, string> = {
          new: 'pending',
          confirmed: 'confirmed',
          fabric_received: 'confirmed',
          fabric_received_at_shop: 'confirmed',
          processing: 'processing',
          quality_check: 'processing',
          quality_and_ironing: 'processing',
          ready: 'ready',
          out_for_delivery: 'shipped',
          shipped: 'shipped',
          delivered: 'delivered',
          cancelled: 'cancelled',
          returned: 'returned'
        };
        const nextRmStatus = rmStatusMap[String(status).toLowerCase()] || status;
        rmOrder.order_status = nextRmStatus as any;
        rmOrder.updated_at = new Date().toISOString();
        if (!Array.isArray(rmOrder.status_history)) rmOrder.status_history = [];
        rmOrder.status_history.push({
          status: nextRmStatus,
          timestamp: new Date().toISOString(),
          changedBy: req.user?.name || 'Admin',
          note: note || `Status updated to ${nextRmStatus}`
        } as any);
        if (nextRmStatus === 'cancelled') {
          restoreReadyMadeOrderInventory(data, rmOrder, note || 'Order Cancelled by Admin');
        }
        updatedOrder = mapReadyMadeOrderToAdminOrder(rmOrder);
        createdNotif = createAdminOrderNotification(
          updatedOrder,
          updatedOrder.currentStage || status,
          note || `Order status updated to ${nextRmStatus}`
        );
      }
    }
  });

  if (!updatedOrder) {
    return res.status(404).json({ error: 'Order not found' });
  }

  // Broadcast real-time event to all connected customers & trackers
  if (createdNotif) {
    broadcastServerNotification(createdNotif, updatedOrder);
  }

  res.json({ message: 'Order status updated and real-time alert broadcasted', order: updatedOrder, notification: createdNotif });
};

adminRouter.put('/orders/:id/status', requirePermission('orders', 'edit'), handleStatusUpdate);
adminRouter.put('/orders/:id/stage', requirePermission('orders', 'edit'), handleStatusUpdate);

// PUT /api/admin/orders/:id/assign - Assign tailor or delivery rider (Bespoke + Ready-Made)
adminRouter.put('/orders/:id/assign', requirePermission('orders', 'edit'), (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const { assignedTailor, assignedRider } = req.body;

  let updatedOrder: any = null;
  db.mutate(data => {
    const order = data.orders.find(o => o.id === id || o.orderNumber === id);
    if (order) {
      if (assignedTailor !== undefined) order.assignedTailor = assignedTailor;
      if (assignedRider !== undefined) order.assignedRider = assignedRider;
      updatedOrder = {
        ...order,
        orderType: order.orderType || (order.fabricDetails?.fabricSource === 'shop_fabric' ? 'fabric_and_tailoring' : 'custom_own_fabric'),
        isReadyMade: false
      };
      return;
    }

    const rmOrder = (data.ready_made_orders || []).find(ro => ro.id === id || ro.order_number === id);
    if (rmOrder) {
      if (assignedRider !== undefined) {
        (rmOrder as any).assignedRider = assignedRider;
      }
      rmOrder.updated_at = new Date().toISOString();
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

  let updatedOrder: any = null;
  db.mutate(data => {
    const order = data.orders.find(o => o.id === id || o.orderNumber === id);
    if (order) {
      if (tailorNotes !== undefined) order.tailorNotes = tailorNotes;
      if (assignedTailor !== undefined) order.assignedTailor = assignedTailor;
      if (assignedRider !== undefined) order.assignedRider = assignedRider;
      updatedOrder = {
        ...order,
        orderType: order.orderType || (order.fabricDetails?.fabricSource === 'shop_fabric' ? 'fabric_and_tailoring' : 'custom_own_fabric'),
        isReadyMade: false
      };
      return;
    }

    const rmOrder = (data.ready_made_orders || []).find(ro => ro.id === id || ro.order_number === id);
    if (rmOrder) {
      if (tailorNotes !== undefined) rmOrder.notes = tailorNotes;
      if (assignedRider !== undefined) (rmOrder as any).assignedRider = assignedRider;
      rmOrder.updated_at = new Date().toISOString();
      updatedOrder = mapReadyMadeOrderToAdminOrder(rmOrder);
    }
  });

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

// POST /api/admin/orders/:id/refund - Trigger refund & cancellation (Admin & Manager only)
adminRouter.post('/orders/:id/refund', requireAdminOrManager, (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const { refundAmount, reason } = req.body;

  let updatedOrder: any = null;
  db.mutate(data => {
    const order = data.orders.find(o => o.id === id || o.orderNumber === id);
    if (order) {
      order.paymentStatus = 'refunded';
      order.balanceDue = 0;
      order.currentStage = 'cancelled';
      order.status = 'cancelled';
      order.refundAmount = Number(refundAmount) || order.grandTotal || order.total || 0;
      order.refundReason = reason || 'Customer requested cancellation/refund';
      order.refundedAt = new Date().toISOString();
      restoreBespokeOrderInventory(data, order, order.refundReason);

      if (!order.statusHistory) order.statusHistory = [];
      order.statusHistory.push({
        id: 'his-' + Date.now().toString(36),
        stage: 'cancelled',
        timestamp: new Date().toISOString(),
        changedBy: req.user?.name || 'Admin',
        noteEn: `Refund issued: ৳${order.refundAmount}. Reason: ${order.refundReason}`,
        noteBn: `রিফান্ড প্রদান করা হয়েছে: ৳${order.refundAmount}। কারণ: ${order.refundReason}`
      });

      updatedOrder = {
        ...order,
        orderType: order.orderType || (order.fabricDetails?.fabricSource === 'shop_fabric' ? 'fabric_and_tailoring' : 'custom_own_fabric'),
        isReadyMade: false
      };
      return;
    }

    const rmOrder = (data.ready_made_orders || []).find(ro => ro.id === id || ro.order_number === id);
    if (rmOrder) {
      const amount = Number(refundAmount) || Number(rmOrder.total) || 0;
      const reasonText = reason || 'Customer requested cancellation/refund';
      rmOrder.payment_status = 'refunded';
      rmOrder.order_status = 'cancelled' as any;
      (rmOrder as any).refundAmount = amount;
      (rmOrder as any).refundReason = reasonText;
      (rmOrder as any).refundedAt = new Date().toISOString();
      rmOrder.updated_at = new Date().toISOString();
      restoreReadyMadeOrderInventory(data, rmOrder, reasonText);

      if (!Array.isArray(rmOrder.status_history)) rmOrder.status_history = [];
      rmOrder.status_history.push({
        status: 'cancelled',
        timestamp: new Date().toISOString(),
        changedBy: req.user?.name || 'Admin',
        note: `Refund issued: ৳${amount}. Reason: ${reasonText}`
      } as any);

      updatedOrder = mapReadyMadeOrderToAdminOrder(rmOrder);
    }
  });

  if (!updatedOrder) {
    return res.status(404).json({ error: 'Order not found' });
  }

  res.json({ message: 'Refund triggered successfully', order: updatedOrder });
});

const normalizePhoneDigits = (p?: string | null) => String(p || '').replace(/\D+/g, '').slice(-11);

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

// GET /api/admin/customers - Customer list & CRM (combines bespoke tailoring + ready-made orders)
adminRouter.get('/customers', requirePermission('customers', 'view'), (req: AuthenticatedRequest, res: Response) => {
  const data = db.getData();
  const bespokeAll = data.orders || [];
  const readyMadeAll = data.ready_made_orders || [];
  const savedAll = data.savedMeasurements || [];
  const addressesAll = data.addresses || [];

  const customers = data.users.filter(u => u.role === 'customer').map(c => {
    const cPhone = normalizePhoneDigits(c.phone);
    const bespokeOrders = bespokeAll.filter(o => matchCustomerOrder(o, c));
    const rmOrders = readyMadeAll.filter(ro => matchCustomerOrder(ro, c));

    const activeBespoke = bespokeOrders.filter(o => !isOrderCancelled(o));
    const activeRm = rmOrders.filter(ro => !isOrderCancelled(ro));

    const bespokeSpent = activeBespoke.reduce((sum, o) => sum + Number(o.grandTotal || o.total || 0), 0);
    const rmSpent = activeRm.reduce((sum, ro) => sum + Number(ro.total || 0), 0);
    const totalSpent = bespokeSpent + rmSpent;

    const customerMeasurements = savedAll.filter(
      m => m.userId === c.id || (cPhone && normalizePhoneDigits(m.phone) === cPhone)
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
      rmOrders[0]?.delivery_address ||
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
      address: resolvedAddress || safeCustomer.address || '',
      orderCount: activeBespoke.length + activeRm.length,
      bespokeOrderCount: activeBespoke.length,
      readyMadeOrderCount: activeRm.length,
      totalSpent,
      measurementCount: customerMeasurements.length,
      lastOrderDate: allDates[0] || c.createdAt
    };
  });

  res.json({ customers });
});

// GET /api/admin/customers/:id - Detailed Customer Profile (bespoke + ready-made orders, measurements & addresses)
adminRouter.get('/customers/:id', requirePermission('customers', 'view'), (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const data = db.getData();
  const idPhone = normalizePhoneDigits(id);
  const customer = data.users.find(
    u => u.id === id || (idPhone && normalizePhoneDigits(u.phone) === idPhone)
  );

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
    m => m.userId === customer.id || (cPhone && normalizePhoneDigits(m.phone) === cPhone)
  );
  const addresses = (data.addresses || []).filter(a => a.customer_id === customer.id);

  const activeOrders = orders.filter(o => !isOrderCancelled(o));
  const totalSpent = activeOrders.reduce((sum, o) => sum + Number(o.grandTotal || 0), 0);

  const { password: _, ...safeCustomer } = customer;

  res.json({
    customer: {
      ...safeCustomer,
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

// GET /api/admin/staff - Staff & Tailors list with live performance stats
adminRouter.get('/staff', requirePermission('staff', 'view'), (req: AuthenticatedRequest, res: Response) => {
  const data = db.getData();
  const staffList = (data.staff || []).map(s => {
    const assignedOrders = (data.orders || []).filter(o => {
      const stage = String(o.currentStage || o.status || '').toLowerCase();
      if (stage === 'cancelled' || stage === 'returned') return false;
      return o.assignedTailor === s.name || o.assignedRider === s.name;
    });
    const completedOrders = assignedOrders.filter(o => o.currentStage === 'delivered' || o.currentStage === 'quality_and_ironing');
    const activeAssigned = Math.max(0, assignedOrders.length - completedOrders.length);
    const onTimeRate = completedOrders.length > 0 ? 96 : 100;

    return {
      ...s,
      assignedOrdersCount: assignedOrders.length,
      ordersCompleted: completedOrders.length,
      activeAssigned,
      onTimeRate
    };
  });

  res.json({ staff: staffList });
});

// POST /api/admin/staff - Add staff
adminRouter.post('/staff', requirePermission('staff', 'create'), (req: AuthenticatedRequest, res: Response) => {
  const { name, role, phone, experienceYears } = req.body;
  if (!name || !role || !phone) {
    return res.status(400).json({ error: 'Name, role, and phone are required' });
  }

  const newStaff = {
    id: 'stf-' + Date.now().toString(36),
    name: name.trim(),
    role,
    phone: phone.trim(),
    experienceYears: Number(experienceYears) || 1,
    assignedOrdersCount: 0,
    active: true
  };

  db.mutate(data => {
    if (!data.staff) data.staff = [];
    data.staff.push(newStaff);
  });

  res.status(201).json({ message: 'Staff member added', staff: newStaff });
});

// PUT /api/admin/staff/:id - Edit staff
adminRouter.put('/staff/:id', requirePermission('staff', 'edit'), (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const { name, role, phone, active, experienceYears } = req.body;

  let updatedStaff: any = null;
  db.mutate(data => {
    const s = data.staff.find(m => m.id === id);
    if (s) {
      if (name) s.name = name.trim();
      if (role) s.role = role;
      if (phone) s.phone = phone.trim();
      if (active !== undefined) s.active = active;
      if (experienceYears !== undefined) s.experienceYears = Number(experienceYears);
      updatedStaff = s;
    }
  });

  if (!updatedStaff) {
    return res.status(404).json({ error: 'Staff member not found' });
  }

  res.json({ message: 'Staff updated', staff: updatedStaff });
});

// DELETE /api/admin/staff/:id - Delete staff member
adminRouter.delete('/staff/:id', requirePermission('staff', 'delete'), (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;

  db.mutate(data => {
    data.staff = data.staff.filter(s => s.id !== id);
  });

  res.json({ message: 'Staff member deleted' });
});

// ==========================================
// SYSTEM USERS & ACCESS MANAGEMENT ENDPOINTS
// ==========================================

// GET /api/admin/users - List team accounts only (admin & staff; excludes customers)
adminRouter.get('/users', requirePermission('staff', 'view'), (req: AuthenticatedRequest, res: Response) => {
  const data = db.getData();
  const users = (data.users || [])
    .filter(u => u.role === 'admin' || u.role === 'staff')
    .map(u => {
      const { password: _, ...safe } = u;
      return safe;
    });
  res.json({ users });
});

// POST /api/admin/users - Add a new user with customizable access
adminRouter.post('/users', requirePermission('staff', 'create'), (req: AuthenticatedRequest, res: Response) => {
  const { name, email, password, role, title, phone, permissions, active } = req.body;
  if (!name || !email || !password) {
    return res.status(400).json({ error: 'Name, email, and password are required' });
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
  const trimmedPassword = String(password).trim();
  if (trimmedPassword.length < 4) {
    return res.status(400).json({ error: 'Password must be at least 4 characters long.' });
  }

  const data = db.getData();
  if (data.users.some(u => u.email.toLowerCase() === normalizedEmail)) {
    return res.status(400).json({ error: 'A user with this email address already exists' });
  }

  const newUserRole: 'admin' | 'staff' = role === 'admin' ? 'admin' : 'staff';

  // Resolve staff role tier: 'admin' | 'manager' | 'editor' | 'viewer'
  const resolvedStaffTier = newUserRole === 'admin'
    ? 'admin'
    : (permissions?.staffRole ? permissions.staffRole : 'editor');

  const finalPermissions = buildUserPermissions(resolvedStaffTier, permissions?.modules);
  if (permissions?.staffSpecialty && ['manager', 'workshop', 'orders', 'delivery', 'auditor'].includes(permissions.staffSpecialty)) {
    finalPermissions.staffSpecialty = permissions.staffSpecialty;
  }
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
    createdAt: new Date().toISOString()
  };

  db.mutate(d => {
    if (!d.users) d.users = [];
    d.users.push(newUser);
  });

  const { password: _, ...safeUser } = newUser;
  res.status(201).json({ message: 'User created successfully', user: safeUser });
});

// PUT /api/admin/users/:id - Update user permissions, role, title, active status
adminRouter.put('/users/:id', requirePermission('staff', 'edit'), (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const { name, title, phone, role, active, permissions, password } = req.body;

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

  if (password && String(password).trim().length > 0 && String(password).trim().length < 4) {
    return res.status(400).json({ error: 'New password must be at least 4 characters long.' });
  }

  let updatedUser: any = null;
  db.mutate(data => {
    const user = (data.users || []).find(u => u.id === id);
    if (user) {
      if (name) user.name = String(name).trim().slice(0, 100);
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
      if (password && String(password).trim().length > 0) {
        user.password = hashPassword(String(password).trim());
      }
      if (permissions && req.user?.id !== id && id !== 'usr-admin-01') {
        const staffTier = permissions.staffRole || (user.role === 'admin' ? 'admin' : (permissions.canFollowUpOrders === false ? 'viewer' : 'editor'));
        const nextPerms = buildUserPermissions(staffTier, permissions.modules);
        if (permissions.staffSpecialty && ['manager', 'workshop', 'orders', 'delivery', 'auditor'].includes(permissions.staffSpecialty)) {
          nextPerms.staffSpecialty = permissions.staffSpecialty;
        }
        if (permissions.canFollowUpOrders !== undefined) nextPerms.canFollowUpOrders = Boolean(permissions.canFollowUpOrders);
        if (permissions.canManageCustomizations !== undefined) nextPerms.canManageCustomizations = Boolean(permissions.canManageCustomizations);
        if (permissions.canManageCatalog !== undefined) nextPerms.canManageCatalog = Boolean(permissions.canManageCatalog);
        if (permissions.canManageStaff !== undefined && req.user?.role === 'admin') nextPerms.canManageStaff = Boolean(permissions.canManageStaff);
        user.permissions = nextPerms;
      }
      updatedUser = user;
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

  const { password: _, ...safeUser } = updatedUser;
  res.json({ message: 'User updated successfully', user: safeUser });
});

// DELETE /api/admin/users/:id - Delete a user
adminRouter.delete('/users/:id', requirePermission('staff', 'delete'), (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;

  if (id === 'usr-admin-01' || req.user?.id === id) {
    return res.status(400).json({ error: 'Cannot delete the primary Shop Master account or your own logged-in session.' });
  }

  // Non-super-admins cannot delete an admin user
  const targetUser = db.getData().users.find(u => u.id === id);
  if (targetUser && targetUser.role === 'admin' && req.user?.role !== 'admin') {
    return res.status(403).json({ error: 'Permission denied: Cannot delete an Administrator account.' });
  }

  let deleted = false;
  db.mutate(data => {
    const initialCount = data.users.length;
    data.users = data.users.filter(u => u.id !== id);
    deleted = data.users.length < initialCount;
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
    data.garments = (data.garments || []).filter(g => g.id !== id);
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
  'pending',
  'cod_pending',
  'cod_collected',
  'refunded'
]);

function normalizeReadyMadeStage(status: string): string {
  const s = String(status || '').trim().toLowerCase();
  if (s === 'delivered' || s === 'completed') return 'delivered';
  if (s === 'shipped' || s === 'out_for_delivery' || s === 'out for delivery' || s === 'dispatched') return 'out_for_delivery';
  if (s === 'cancelled' || s === 'canceled') return 'cancelled';
  if (s === 'returned' || s === 'refunded') return 'returned';
  if (s === 'confirmed' || s === 'processing' || s === 'packed') return 'ready';
  return 'new';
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

  // Unified list of top-level revenue-bearing orders across all 4 divisions (excluding cancelled/returned/refunded)
  const unifiedOrders = [
    ...topLevelBespoke.map((o: any) => {
      const div: DivisionKey =
        o.orderType === 'fabric_and_tailoring' || o.fabricDetails?.fabricSource === 'shop_fabric'
          ? 'fabric_and_tailoring'
          : 'custom_own_fabric';
      const amount = Math.max(0, Number(o.grandTotal ?? o.total ?? 0) || 0);
      const paymentStatus = String(o.paymentStatus || 'pending').toLowerCase();
      const verified = isVerifiedPaymentStatus(paymentStatus);
      const rawAdvance = Number(o.advancePaid);
      const advancePaid = verified
        ? amount
        : Number.isFinite(rawAdvance) && rawAdvance > 0
        ? Math.min(amount, rawAdvance)
        : 0;
      const balanceDue = verified ? 0 : Math.max(0, amount - advancePaid);
      const stage = normalizeStage(o.currentStage || o.status);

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
        paymentStatus,
        paymentMethod: normalizePaymentMethodKey(o.paymentMethod || 'cod'),
        stage,
        division: div,
        divisionSlices: [{ key: div, revenue: amount, itemCost: fabricCost }],
        itemNameEn: o.garment?.nameEn || 'Bespoke Item',
        itemNameBn: o.garment?.nameBn || o.garment?.nameEn || 'কাস্টম পোশাক',
        customerName: o.customerName || 'Customer',
        customerPhone: o.customerPhone || 'N/A'
      };
    }),
    ...rmOrders.map((ro: any) => {
      const amount = Math.max(0, Number(ro.total ?? 0) || 0);
      const paymentStatus = String(ro.payment_status || 'pending').toLowerCase();
      const verified = isVerifiedPaymentStatus(paymentStatus);
      const rawAdvance = Number((ro as any).advance_paid);
      const advancePaid = verified
        ? amount
        : Number.isFinite(rawAdvance) && rawAdvance > 0
        ? Math.min(amount, rawAdvance)
        : 0;
      const balanceDue = verified ? 0 : Math.max(0, amount - advancePaid);
      const stage = normalizeReadyMadeStage(ro.order_status);

      const items = Array.isArray(ro.items) ? ro.items : [];
      let fabricCost = 0;
      let clothesCost = 0;
      let accessoriesCost = 0;
      let missingCostCount = 0;

      const divLineMap: Record<DivisionKey, { lineRevenue: number; itemCost: number; present: boolean }> = {
        custom_own_fabric: { lineRevenue: 0, itemCost: 0, present: false },
        fabric_and_tailoring: { lineRevenue: 0, itemCost: 0, present: false },
        ready_made: { lineRevenue: 0, itemCost: 0, present: false },
        accessories: { lineRevenue: 0, itemCost: 0, present: false },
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
          if (isShopFab && lineCost <= 0) missingCostCount += 1;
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
          if (lineCost <= 0) missingCostCount += 1;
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
        if (lineCost <= 0) missingCostCount += 1;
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

      const presentDivs = (Object.entries(divLineMap) as Array<[DivisionKey, { lineRevenue: number; itemCost: number; present: boolean }]>)
        .filter(([, meta]) => meta.present);

      let divisionSlices: Array<{ key: DivisionKey; revenue: number; itemCost: number }> = [];
      if (presentDivs.length === 0) {
        divisionSlices = [{ key: 'ready_made', revenue: amount, itemCost: resolvedOrderItemCost }];
      } else if (presentDivs.length === 1) {
        divisionSlices = [{ key: presentDivs[0][0], revenue: amount, itemCost: presentDivs[0][1].itemCost }];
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
          return { key, revenue: shareRev, itemCost: meta.itemCost };
        });
      }

      const primaryDivision: DivisionKey = divisionSlices[0]?.key || 'ready_made';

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
        paymentStatus,
        paymentMethod: normalizePaymentMethodKey(ro.payment_method || 'cod'),
        stage,
        division: primaryDivision,
        divisionSlices,
        itemNameEn: ro.items?.[0]?.product_name_en || (primaryDivision === 'accessories' ? 'Accessories Item' : 'Ready-Made Clothing'),
        itemNameBn: ro.items?.[0]?.product_name_bn || ro.items?.[0]?.product_name_en || (primaryDivision === 'accessories' ? 'অ্যাক্সেসরিজ' : 'রেডিমেড পোশাক'),
        customerName: ro.customer_name || 'Customer',
        customerPhone: ro.customer_phone || 'N/A'
      };
    })
  ].filter(
    (o) => o.stage !== 'cancelled' && o.stage !== 'returned' && o.paymentStatus !== 'refunded'
  );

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

  const dailyOrders = unifiedOrders.filter((o) => matchesTimeframe(o.createdAt, 'daily'));
  const weeklyOrders = unifiedOrders.filter((o) => matchesTimeframe(o.createdAt, 'weekly'));
  const monthlyOrders = unifiedOrders.filter((o) => matchesTimeframe(o.createdAt, 'monthly'));

  const dailyRevenue = roundMoney(dailyOrders.reduce((sum, o) => sum + o.amount, 0));
  const weeklyRevenue = roundMoney(weeklyOrders.reduce((sum, o) => sum + o.amount, 0));
  const monthlyRevenue = roundMoney(monthlyOrders.reduce((sum, o) => sum + o.amount, 0));
  const totalRevenue = roundMoney(unifiedOrders.reduce((sum, o) => sum + o.amount, 0));

  const dailyItemCost = roundMoney(dailyOrders.reduce((sum, o) => sum + o.itemCost, 0));
  const weeklyItemCost = roundMoney(weeklyOrders.reduce((sum, o) => sum + o.itemCost, 0));
  const monthlyItemCost = roundMoney(monthlyOrders.reduce((sum, o) => sum + o.itemCost, 0));
  const totalItemCost = roundMoney(unifiedOrders.reduce((sum, o) => sum + o.itemCost, 0));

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
  const scopedOrders = unifiedOrders.filter((o) => matchesTimeframe(o.createdAt, timeframe));
  const scopedExpenses = allExpenses.filter((e) => matchesTimeframe(e.date, timeframe));

  const activeRevenue = roundMoney(scopedOrders.reduce((sum, o) => sum + o.amount, 0));
  const activeItemCost = roundMoney(scopedOrders.reduce((sum, o) => sum + o.itemCost, 0));
  const activeGrossProfit = roundMoney(activeRevenue - activeItemCost);
  const activeExpenses = roundMoney(scopedExpenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0));
  const activeProfit = roundMoney(activeGrossProfit - activeExpenses);
  const activeCollected = roundMoney(scopedOrders.reduce((sum, o) => sum + o.advancePaid, 0));
  const activeDue = roundMoney(scopedOrders.reduce((sum, o) => sum + o.balanceDue, 0));
  const pendingPaymentsCount = unifiedOrders.filter(
    (o) => !isVerifiedPaymentStatus(o.paymentStatus) && o.paymentStatus !== 'refunded'
  ).length;

  const itemCostBreakdown = {
    fabricCost: roundMoney(scopedOrders.reduce((s, o) => s + o.fabricCost, 0)),
    clothesCost: roundMoney(scopedOrders.reduce((s, o) => s + o.clothesCost, 0)),
    accessoriesCost: roundMoney(scopedOrders.reduce((s, o) => s + o.accessoriesCost, 0)),
    missingCostItemsCount: scopedOrders.reduce((s, o) => s + o.missingCostCount, 0),
  };

  // Revenue, COGS, and Gross Profit across all 4 Business Divisions (scoped to selected timeframe)
  const divisionMeta: Array<{ key: DivisionKey; nameEn: string; nameBn: string }> = [
    { key: 'custom_own_fabric', nameEn: 'Custom Tailoring (Own Fabric)', nameBn: 'নিজের কাপড়ে সেলাই' },
    { key: 'fabric_and_tailoring', nameEn: 'Fabric Store + Tailoring', nameBn: 'দোকানের কাপড় + সেলাই' },
    { key: 'ready_made', nameEn: 'Ready-Made Clothing', nameBn: 'রেডিমেড পোশাক' },
    { key: 'accessories', nameEn: 'Accessories', nameBn: 'অ্যাক্সেসরিজ' },
  ];

  const divisionBreakdown = divisionMeta.map((meta) => {
    let ordersCount = 0;
    let revenue = 0;
    let itemCost = 0;
    scopedOrders.forEach((o) => {
      const slice = o.divisionSlices.find((s) => s.key === meta.key);
      if (slice) {
        ordersCount += 1;
        revenue = roundMoney(revenue + slice.revenue);
        itemCost = roundMoney(itemCost + slice.itemCost);
      }
    });
    return {
      key: meta.key,
      nameEn: meta.nameEn,
      nameBn: meta.nameBn,
      ordersCount,
      revenue,
      itemCost,
      grossProfit: roundMoney(revenue - itemCost),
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

  // Orders by Status (Donut chart data, scoped to timeframe)
  const statusCounts: Record<string, number> = {};
  scopedOrders.forEach((o) => {
    statusCounts[o.stage] = (statusCounts[o.stage] || 0) + 1;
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

  res.json({
    timeframe,
    summary: {
      dailyRevenue,
      weeklyRevenue,
      monthlyRevenue,
      totalOrders: unifiedOrders.length,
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
      activeGrossProfit,
      activeExpenses,
      activeProfit,
      activeOrders: scopedOrders.length,
      activeCollected,
      activeDue,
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
    businessHoursEn: 120,
    businessHoursBn: 120,
    shopCity: 80,
    shopArea: 120,
    smsTemplateConfirmation: 500,
    smsTemplateFabricPicked: 500,
    smsTemplateInStitching: 500,
    smsTemplateOutForDelivery: 500,
  };

  for (const [field, maxLen] of Object.entries(stringFieldMaxLengths)) {
    if (updates[field] !== undefined) {
      if (typeof updates[field] !== 'string') {
        return res.status(400).json({ error: `Invalid value for ${field}: must be text.` });
      }
      updates[field] = updates[field].trim().slice(0, maxLen);
    }
  }

  if (updates.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(updates.email)) {
    return res.status(400).json({ error: 'Invalid email address format.' });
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

    const sanitizedZones = updates.freePickupZones
      .filter((z: any) => z && typeof z === 'object' && String(z.nameEn || '').trim())
      .map((z: any, index: number) => {
        const nameEn = String(z.nameEn).trim();
        const nameBn = String(z.nameBn || nameEn).trim();
        const cleanId = String(z.id || `free_zone_${index}_${nameEn.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`).trim();
        const districtId = String(z.districtId || 'chattogram').trim();
        const thanaId = String(z.thanaId || 'oxygen_bayazid').trim();
        const lat = typeof z.lat === 'number' && Number.isFinite(z.lat) ? z.lat : undefined;
        const lng = typeof z.lng === 'number' && Number.isFinite(z.lng) ? z.lng : undefined;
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

        return {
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
        };
      });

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
      return res.status(400).json({ error: 'shopFabricAdvancePercent must be a valid number between 10 and 100.' });
    }
    updates.shopFabricAdvancePercent = sanitizeShopFabricAdvancePercent(rawPct);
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

  let updatedSettings: any = null;
  db.mutate(data => {
    data.settings = {
      ...data.settings,
      ...updates
    };
    updatedSettings = data.settings;
  });

  res.json({ message: 'Settings saved', settings: updatedSettings });
});

// GET /api/admin/pickups - Doorstep fabric & sample pickups
adminRouter.get('/pickups', requirePermission('orders', 'view'), (req: AuthenticatedRequest, res: Response) => {
  const data = db.getData();
  const activePickups = (data.pickups || []).filter(p => {
    const order = (data.orders || []).find(
      o => o.id === p.order_id || o.orderNumber === p.order_number || o.id === p.orderId || o.orderNumber === p.orderNumber
    );
    if (!order) return true;
    const st = String(order.currentStage || order.status || '').toLowerCase();
    return st !== 'cancelled' && st !== 'returned';
  });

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
    const samplePhotos =
      Array.isArray(order?.referenceClothDetails?.samplePhotos) &&
      order.referenceClothDetails.samplePhotos.length > 0
        ? order.referenceClothDetails.samplePhotos
        : order?.referenceClothDetails?.samplePhotoUrl
        ? [order.referenceClothDetails.samplePhotoUrl]
        : [];
    const fabricPhotos =
      Array.isArray(p.fabricPhotos) && p.fabricPhotos.length > 0
        ? p.fabricPhotos
        : Array.isArray(order?.fabricDetails?.fabricPhotos) && order.fabricDetails.fabricPhotos.length > 0
        ? order.fabricDetails.fabricPhotos
        : order?.fabricDetails?.fabricPhotoUrl
        ? [order.fabricDetails.fabricPhotoUrl]
        : [];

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
      assignedRider: p.assignedRider || p.assigned_rider || order?.assignedRider || order?.assignedDeliveryMan?.name || ''
    };
  });

  const shopSettings: Record<string, any> = data.settings || {};
  const riders = (data.staff || []).filter(s => s.active !== false && s.role === 'Delivery Rider');
  res.json({
    pickups,
    riders,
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

  const ADVANCED_ORDER_STAGES = new Set([
    'cutting_in_progress',
    'cutting',
    'stitching_in_progress',
    'sewing',
    'quality_and_ironing',
    'quality_check',
    'ready',
    'out_for_delivery',
    'delivered',
  ]);

  db.mutate(data => {
    if (!data.pickups) data.pickups = [];
    const pickup: any = data.pickups.find(
      p => p.id === id || p.order_id === id || p.orderId === id || p.orderNumber === id || p.order_number === id
    );
    if (pickup) {
      if (status) pickup.status = status;
      if (assignedRider !== undefined) {
        pickup.assignedRider = assignedRider;
        pickup.assigned_rider = assignedRider;
      }
      if (followUpNote && String(followUpNote).trim()) {
        if (!Array.isArray(pickup.followUpLogs)) pickup.followUpLogs = [];
        pickup.followUpLogs.unshift({
          id: 'fup-' + Date.now().toString(36),
          note: String(followUpNote).trim(),
          by: req.user?.name || 'Delivery Staff',
          timestamp: new Date().toISOString()
        });
        pickup.lastFollowUpNote = String(followUpNote).trim();
        pickup.lastFollowUpAt = new Date().toISOString();
      }
      updatedPickup = pickup;

      // Also update linked order stage (never pull an order backward once workshop/delivery has started)
      const order: any = data.orders.find(
        o =>
          o.id === pickup.order_id ||
          o.id === pickup.orderId ||
          o.orderNumber === pickup.order_number ||
          o.orderNumber === pickup.orderNumber
      );
      if (order) {
        const currentOrderStage = String(order.currentStage || order.status || '').toLowerCase();
        const isOrderAdvanced = ADVANCED_ORDER_STAGES.has(currentOrderStage);

        if (status === 'completed' || status === 'collected') {
          pickup.logisticsStatus = 'picked_up';
          pickup.collectedAt = new Date().toISOString();
          pickup.collectedBy = req.user?.name || assignedRider || pickup.assignedRider || 'Delivery Rider';
          if (isOrderAdvanced) {
            workshopStagePreserved = true;
          } else {
            order.currentStage = 'fabric_received_at_shop';
            order.status = 'fabric_received_at_shop';
            order.logisticsStatus = 'picked_up';
          }
        } else if (status === 'in_transit') {
          pickup.logisticsStatus = 'on_the_way';
          if (isOrderAdvanced) {
            workshopStagePreserved = true;
          } else {
            order.currentStage = 'deliveryman_enroute_pickup';
            order.status = 'deliveryman_enroute_pickup';
            order.logisticsStatus = 'on_the_way';
          }
        } else if (status === 'assigned' || status === 'scheduled') {
          pickup.logisticsStatus = 'assigned';
          if (isOrderAdvanced) {
            workshopStagePreserved = true;
          } else {
            if (status === 'scheduled') {
              order.currentStage = 'pickup_scheduled';
              order.status = 'pickup_scheduled';
            }
            order.logisticsStatus = 'assigned';
          }
        }
        if (assignedRider !== undefined) {
          order.assignedRider = assignedRider;
          order.assignedDeliveryMan = {
            ...(order.assignedDeliveryMan || { phone: '01799-112233', vehicleNumber: 'CHATTOGRAM METRO' }),
            name: assignedRider
          };
        }
        if (followUpNote && String(followUpNote).trim()) {
          if (!Array.isArray(order.followUpLogs)) order.followUpLogs = [];
          order.followUpLogs.unshift({
            id: 'fup-' + Date.now().toString(36),
            type: 'pickup',
            note: String(followUpNote).trim(),
            by: req.user?.name || 'Delivery Staff',
            timestamp: new Date().toISOString()
          });
        }

        if (status && !workshopStagePreserved) {
          createdNotif = createAdminOrderNotification(order, order.currentStage, followUpNote);
        }
        updatedOrder = order;
      }
    }
  });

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
    .filter(o => {
      const s = String(o.currentStage || o.status || '').toLowerCase();
      return s !== 'cancelled' && s !== 'returned';
    })
    .map(o => ({
      ...o,
      orderType:
        o.orderType ||
        (o.fabricDetails?.fabricSource === 'shop_fabric' ? 'fabric_and_tailoring' : 'custom_own_fabric')
    }));

  const cuttingQueue = orders.filter(o => {
    const s = String(o.currentStage || o.status || '').toLowerCase();
    return s === 'fabric_received_at_shop' || s === 'cutting_in_progress' || s === 'fabric_received' || s === 'cutting';
  });

  const stitchingQueue = orders.filter(o => {
    const s = String(o.currentStage || o.status || '').toLowerCase();
    return s === 'stitching_in_progress' || s === 'sewing';
  });

  const qcQueue = orders.filter(o => {
    const s = String(o.currentStage || o.status || '').toLowerCase();
    return s === 'quality_and_ironing' || s === 'quality_check';
  });

  const readyCount = orders.filter(o => {
    const s = String(o.currentStage || o.status || '').toLowerCase();
    return s === 'ready';
  }).length;

  const artisans = (data.staff || []).filter(s =>
    s.role === 'Master Tailor' ||
    s.role === 'Cutting Master' ||
    s.role === 'Artisan Stitcher' ||
    s.role === 'Quality Inspector'
  );

  res.json({
    cuttingQueue,
    stitchingQueue,
    qcQueue,
    readyCount,
    artisans
  });
});

// PUT /api/admin/production/:id/artisan - Assign artisan/inspector, update tailor notes, and/or transition stage
adminRouter.put('/production/:id/artisan', requirePermission('orders', 'edit'), (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const { assignedTailor, assignedInspector, currentStage, tailorNotes } = req.body;

  let updatedOrder: any = null;
  let createdNotif: any = null;

  const stageLabelBnMap: Record<string, string> = {
    fabric_received_at_shop: 'কাপড় ওয়ার্কশপে প্রাপ্ত',
    cutting_in_progress: 'কাটিং চলছে',
    stitching_in_progress: 'সেলাই লাইনে',
    quality_and_ironing: 'মান যাচাই ও ইস্ত্রি',
    ready: 'ডেলিভারির জন্য প্রস্তুত',
    out_for_delivery: 'ডেলিভারির পথে'
  };

  db.mutate(data => {
    const order = data.orders.find(o => o.id === id || o.orderNumber === id);
    if (order) {
      if (assignedTailor !== undefined) order.assignedTailor = String(assignedTailor);
      if (assignedInspector !== undefined) order.assignedInspector = String(assignedInspector);
      if (tailorNotes !== undefined) order.tailorNotes = String(tailorNotes);
      if (currentStage) {
        order.currentStage = currentStage;
        order.status = currentStage;
        if (!order.statusHistory) order.statusHistory = [];
        const stageBn = stageLabelBnMap[currentStage] || currentStage;
        order.statusHistory.push({
          id: 'his-' + Date.now().toString(36),
          stage: currentStage,
          timestamp: new Date().toISOString(),
          changedBy: req.user?.name || 'Admin',
          noteEn: tailorNotes || `Updated stage to ${currentStage.replace(/_/g, ' ')}`,
          noteBn: `ধাপ আপডেট: ${stageBn}`
        });

        createdNotif = createAdminOrderNotification(order, currentStage, tailorNotes);
        if (!data.notifications) data.notifications = [];
        const renderedStageSms = renderSmsTemplate(data.settings, String(currentStage), {
          customerName: order.customerName,
          orderNumber: order.orderNumber,
          amount: order.grandTotal || order.total || 0,
        });
        data.notifications.push({
          id: createdNotif.id,
          order_id: order.id,
          order_number: order.orderNumber,
          channel: 'realtime_and_sms',
          recipient: order.customerPhone || 'N/A',
          template: renderedStageSms,
          status: 'delivered',
          sent_at: new Date().toISOString(),
          notification: createdNotif
        });
      }
      updatedOrder = {
        ...order,
        orderType:
          order.orderType ||
          (order.fabricDetails?.fabricSource === 'shop_fabric' ? 'fabric_and_tailoring' : 'custom_own_fabric')
      };
    }
  });

  if (!updatedOrder) {
    return res.status(404).json({ error: 'Order not found' });
  }

  if (createdNotif) {
    broadcastServerNotification(createdNotif, updatedOrder);
  }

  res.json({ message: 'Artisan assignment and production stage updated', order: updatedOrder });
});

// GET /api/admin/delivery - Out for delivery and ready orders (including Ready-Made & Cart orders)
adminRouter.get('/delivery', requirePermission('orders', 'view'), (req: AuthenticatedRequest, res: Response) => {
  const data = db.getData();
  const bespokeOrders = (data.orders || []).filter(o => {
    const s = String(o.currentStage || o.status || '').toLowerCase();
    return s !== 'cancelled' && s !== 'returned';
  });
  const rmOrdersMapped = (data.ready_made_orders || []).map((ro: any) => {
    const rawRmStatus = String(ro.order_status || '').toLowerCase();
    const mappedStage =
      rawRmStatus === 'delivered'
        ? 'delivered'
        : rawRmStatus === 'shipped'
        ? 'out_for_delivery'
        : rawRmStatus === 'cancelled' || rawRmStatus === 'returned'
        ? rawRmStatus
        : rawRmStatus === 'pending'
        ? 'pending'
        : 'ready';
    const isCtg = (ro.district || '').toLowerCase().includes('chattogram') || (ro.district || '').toLowerCase().includes('chittagong');
    const rmPaid = ['paid', 'cod_collected', 'verified', 'completed'].includes(String(ro.payment_status || '').toLowerCase());
    const rmTotal = Number(ro.total || 0);
    const rmPaidAmt = rmPaid
      ? rmTotal
      : Number((ro as any).advance_paid ?? (ro as any).advancePaid ?? (ro as any).paidAmount ?? 0);
    const rmDueAmt = rmPaid
      ? 0
      : (ro as any).balance_due !== undefined && (ro as any).balance_due !== null
      ? Math.max(0, Number((ro as any).balance_due) || 0)
      : Math.max(0, rmTotal - rmPaidAmt);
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
      deliveredAt: (ro as any).deliveredAt || (rawRmStatus === 'delivered' ? ro.updated_at : undefined),
      deliveredBy: (ro as any).deliveredBy || '',
      codCollectedAmount: Number((ro as any).codCollectedAmount || 0),
      codCollectedAt: (ro as any).codCollectedAt || '',
      codCollectedBy: (ro as any).codCollectedBy || '',
      garment: {
        id: ro.items?.[0]?.product_id || 'rm-item',
        nameEn: ro.items?.map((i: any) => `${i.product_name_en} (x${i.quantity})`).join(', ') || 'Ready-Made Clothing',
        nameBn: ro.items?.map((i: any) => `${i.product_name_bn} (x${i.quantity})`).join(', ') || 'রেডিমেড পোশাক'
      },
      pickupAddress: rmAddressObj,
      deliveryAddress: rmAddressObj,
      ...(rmLat !== undefined ? { customerLat: rmLat } : {}),
      ...(rmLng !== undefined ? { customerLng: rmLng } : {}),
      deliveryRouteSummary: (ro as any).deliveryRouteSummary,
      deliveryMode: ro.deliveryMode || (isCtg ? 'local_rider' : 'nationwide_courier'),
      courierName: ro.courierName || '',
      courierTrackingNumber: ro.courierTrackingNumber || ro.trackingNumber || '',
      trackingNumber: ro.trackingNumber || ro.courierTrackingNumber || '',
      assignedRider: ro.assignedRider || '',
      grandTotal: rmTotal,
      paidAmount: rmPaidAmt,
      advancePaid: rmPaidAmt,
      balanceDue: rmDueAmt,
      paymentMethod: ro.payment_method,
      paymentStatus: ro.payment_status,
      followUpLogs: ro.followUpLogs || [],
      lastFollowUpNote: ro.lastFollowUpNote || '',
      logisticsStatus: ro.logisticsStatus,
      currentStage: mappedStage,
      status: mappedStage
    };
  });

  const allOrders = [...bespokeOrders, ...rmOrdersMapped];

  const pendingDelivery = allOrders.filter(o => {
    const s = String(o.currentStage || o.status || '').toLowerCase();
    return s === 'ready';
  });

  const outForDelivery = allOrders.filter(o => {
    const s = String(o.currentStage || o.status || '').toLowerCase();
    return s === 'out_for_delivery';
  });

  const deliveredToday = allOrders.filter(o => {
    const s = String(o.currentStage || o.status || '').toLowerCase();
    return s === 'delivered';
  });

  const riders = (data.staff || []).filter(s => s.active !== false && s.role === 'Delivery Rider');
  const shopSettings: Record<string, any> = data.settings || {};

  res.json({
    enrouteDelivery: outForDelivery,
    readyForDelivery: pendingDelivery,
    deliveredOrders: deliveredToday,
    pendingDelivery,
    outForDelivery,
    deliveredToday,
    riders,
    shopLocation: {
      lat: typeof shopSettings.shopLat === 'number' && Number.isFinite(shopSettings.shopLat) ? shopSettings.shopLat : DEFAULT_SHOP_LAT,
      lng: typeof shopSettings.shopLng === 'number' && Number.isFinite(shopSettings.shopLng) ? shopSettings.shopLng : DEFAULT_SHOP_LNG,
      radiusKm: typeof shopSettings.pickupServiceRadiusKm === 'number' && Number.isFinite(shopSettings.pickupServiceRadiusKm) ? shopSettings.pickupServiceRadiusKm : 3,
      name: shopSettings.shopName || 'Digital Dorji Workshop',
    }
  });
});

// PUT /api/admin/delivery/:id/dispatch - Dispatch delivery rider or nationwide courier (supports both bespoke and ready-made orders + rider cash collection confirmation)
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
  const nowIso = new Date().toISOString();
  const actorName = req.user?.name || 'Delivery Staff';

  db.mutate(data => {
    const order: any = data.orders.find(o => o.id === id || o.orderNumber === id);
    if (order) {
      if (assignedRider !== undefined) order.assignedRider = assignedRider;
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
      if (currentStage) {
        order.currentStage = currentStage;
        order.status = currentStage;
        if (currentStage === 'out_for_delivery') {
          order.logisticsStatus = 'on_the_way';
        } else if (currentStage === 'delivered') {
          order.logisticsStatus = 'delivered';
          order.deliveredAt = nowIso;
          order.deliveredBy = actorName;
        }

        let cashSuffixEn = '';
        let cashSuffixBn = '';
        if (currentStage === 'delivered' && collectCash === true) {
          const totalAmt = Math.max(0, Number(order.grandTotal ?? order.total ?? 0) || 0);
          const alreadyPaid = Math.max(0, Number(order.advancePaid ?? order.paidAmount ?? 0) || 0);
          const computedDue =
            order.balanceDue !== undefined && order.balanceDue !== null
              ? Math.max(0, Number(order.balanceDue) || 0)
              : Math.max(0, totalAmt - alreadyPaid);
          const parsedCollected =
            collectedAmount !== undefined && collectedAmount !== null && collectedAmount !== ''
              ? Math.max(0, Number(collectedAmount) || 0)
              : computedDue;
          const amountToRecord = parsedCollected > 0 ? parsedCollected : computedDue;

          order.paymentStatus = 'cod_collected';
          order.advancePaid = totalAmt;
          order.paidAmount = totalAmt;
          order.balanceDue = 0;
          order.codCollectedAmount = amountToRecord;
          order.codCollectedAt = nowIso;
          order.codCollectedBy = actorName;
          if (collectionNote && String(collectionNote).trim()) {
            order.paymentNote = String(collectionNote).trim().slice(0, 240);
          }
          cashSuffixEn = ` · Cash collected: ৳${amountToRecord} by ${actorName}`;
          cashSuffixBn = ` · ক্যাশ সংগ্রহ: ৳${amountToRecord} (${actorName})`;
        }

        if (!order.statusHistory) order.statusHistory = [];
        const dispatchNote =
          followUpNote && String(followUpNote).trim()
            ? String(followUpNote).trim()
            : order.deliveryMode === 'nationwide_courier' && order.courierName
            ? `Dispatched via ${order.courierName} Courier${order.courierTrackingNumber ? ` (Tracking: ${order.courierTrackingNumber})` : ''}`
            : `Delivery updated: ${currentStage.replace(/_/g, ' ')}`;
        order.statusHistory.push({
          id: 'his-' + Date.now().toString(36),
          stage: currentStage,
          timestamp: nowIso,
          changedBy: actorName,
          noteEn: `${dispatchNote}${cashSuffixEn}`,
          noteBn: `ডেলিভারি আপডেট: ${dispatchNote}${cashSuffixBn}`
        });

        createdNotif = createAdminOrderNotification(order, currentStage, `${dispatchNote}${cashSuffixEn}`);
      }
      updatedOrder = order;
      return;
    }

    // Also support dispatching Ready-Made & Cart orders
    const rmOrder: any = (data.ready_made_orders || []).find(ro => ro.id === id || ro.order_number === id);
    if (rmOrder) {
      if (assignedRider !== undefined) rmOrder.assignedRider = assignedRider;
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
      if (currentStage) {
        const mappedRmStatus =
          currentStage === 'delivered'
            ? 'delivered'
            : currentStage === 'out_for_delivery'
            ? 'shipped'
            : currentStage === 'cancelled'
            ? 'cancelled'
            : currentStage === 'ready'
            ? 'ready'
            : 'processing';
        rmOrder.order_status = mappedRmStatus;
        rmOrder.updated_at = nowIso;
        if (currentStage === 'out_for_delivery') {
          rmOrder.logisticsStatus = 'on_the_way';
        } else if (currentStage === 'delivered') {
          rmOrder.logisticsStatus = 'delivered';
          rmOrder.deliveredAt = nowIso;
          rmOrder.deliveredBy = actorName;
        }

        let cashSuffix = '';
        if (currentStage === 'delivered' && collectCash === true) {
          const totalAmt = Math.max(0, Number(rmOrder.total || 0) || 0);
          const alreadyPaid = Math.max(0, Number(rmOrder.advance_paid ?? rmOrder.advancePaid ?? 0) || 0);
          const computedDue =
            rmOrder.balance_due !== undefined && rmOrder.balance_due !== null
              ? Math.max(0, Number(rmOrder.balance_due) || 0)
              : Math.max(0, totalAmt - alreadyPaid);
          const parsedCollected =
            collectedAmount !== undefined && collectedAmount !== null && collectedAmount !== ''
              ? Math.max(0, Number(collectedAmount) || 0)
              : computedDue;
          const amountToRecord = parsedCollected > 0 ? parsedCollected : computedDue;

          rmOrder.payment_status = 'paid';
          rmOrder.advance_paid = totalAmt;
          rmOrder.balance_due = 0;
          rmOrder.cod_collected = true;
          rmOrder.codCollectedAmount = amountToRecord;
          rmOrder.codCollectedAt = nowIso;
          rmOrder.codCollectedBy = actorName;
          if (collectionNote && String(collectionNote).trim()) {
            rmOrder.payment_note = String(collectionNote).trim().slice(0, 240);
          }
          cashSuffix = ` · Cash collected: ৳${amountToRecord} by ${actorName}`;
        }

        const dispatchNote =
          followUpNote && String(followUpNote).trim()
            ? String(followUpNote).trim()
            : rmOrder.deliveryMode === 'nationwide_courier' && rmOrder.courierName
            ? `Dispatched via ${rmOrder.courierName} Courier${rmOrder.courierTrackingNumber ? ` (Tracking: ${rmOrder.courierTrackingNumber})` : ''}`
            : `Delivery updated to ${mappedRmStatus}`;
        if (!rmOrder.status_history) rmOrder.status_history = [];
        rmOrder.status_history.push({
          status: mappedRmStatus,
          timestamp: nowIso,
          note: `${dispatchNote}${cashSuffix}`
        });
        createdNotif = createAdminOrderNotification(mapReadyMadeOrderToAdminOrder(rmOrder), currentStage, `${dispatchNote}${cashSuffix}`);
      }
      updatedOrder = rmOrder;
    }
  });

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

  db.mutate(data => {
    const order: any = (data.orders || []).find(o => o.id === id || o.orderNumber === id);
    if (order) {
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
        order.assignedDeliveryMan = {
          ...(order.assignedDeliveryMan || { phone: '01799-112233', vehicleNumber: 'CHATTOGRAM METRO' }),
          name: assignedRider.trim(),
        };
      }

      // Synchronize linked pickup record if one exists
      const linkedPickup: any = (data.pickups || []).find(
        p => p.orderId === order.id || p.order_id === order.id || p.orderNumber === order.orderNumber || p.order_number === order.orderNumber
      );

      let nextStage: string | undefined;
      if (resolvedStatus === 'assigned') {
        if (linkedPickup && (linkedPickup.status === 'scheduled' || !linkedPickup.status)) {
          linkedPickup.status = 'assigned';
          linkedPickup.logisticsStatus = 'assigned';
        }
      } else if (resolvedStatus === 'picked_up') {
        if (linkedPickup) {
          linkedPickup.status = 'collected';
          linkedPickup.logisticsStatus = 'picked_up';
        }
        if (
          order.currentStage === 'pickup_scheduled' ||
          order.currentStage === 'deliveryman_enroute_pickup'
        ) {
          nextStage = 'fabric_received_at_shop';
        }
      } else if (resolvedStatus === 'on_the_way') {
        if (resolvedLeg === 'pickup') {
          if (
            order.currentStage === 'new' ||
            order.currentStage === 'pickup_scheduled' ||
            order.currentStage === 'deliveryman_enroute_pickup'
          ) {
            nextStage = 'deliveryman_enroute_pickup';
          }
          if (linkedPickup) {
            linkedPickup.status = 'in_transit';
            linkedPickup.logisticsStatus = 'on_the_way';
          }
        } else {
          nextStage = 'out_for_delivery';
        }
      } else if (resolvedStatus === 'delivered') {
        nextStage = 'delivered';
        if (linkedPickup && linkedPickup.status !== 'collected' && linkedPickup.status !== 'completed') {
          linkedPickup.status = 'completed';
        }
        if (linkedPickup) {
          linkedPickup.logisticsStatus = 'delivered';
        }
      }

      if (linkedPickup && typeof assignedRider === 'string' && assignedRider.trim()) {
        linkedPickup.assignedRider = assignedRider.trim();
        linkedPickup.assigned_rider = assignedRider.trim();
      }

      if (nextStage) {
        order.currentStage = nextStage;
        order.status = nextStage;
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

      if (nextStage) {
        createdNotif = createAdminOrderNotification(order, nextStage, cleanNote || `Logistics status: ${statusLabel.en}`);
      }

      updatedOrder = order;
      return;
    }

    // Also support manual logistics status updates on Ready-Made orders
    const rmOrder: any = (data.ready_made_orders || []).find(ro => ro.id === id || ro.order_number === id);
    if (rmOrder) {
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
      if (resolvedStatus === 'on_the_way') {
        rmOrder.order_status = 'shipped';
      } else if (resolvedStatus === 'delivered') {
        rmOrder.order_status = 'delivered';
      }
      rmOrder.updated_at = nowIso;
      if (!Array.isArray(rmOrder.status_history)) rmOrder.status_history = [];
      rmOrder.status_history.push({
        status: rmOrder.order_status,
        timestamp: nowIso,
        note: cleanNote || `Logistics status updated to ${LOGISTICS_STATUS_LABELS[resolvedStatus].en}`,
      });
      const mappedRmForNotif = mapReadyMadeOrderToAdminOrder(rmOrder);
      const rmStageForNotif =
        resolvedStatus === 'delivered'
          ? 'delivered'
          : resolvedStatus === 'on_the_way'
          ? 'out_for_delivery'
          : mappedRmForNotif.currentStage;
      createdNotif = createAdminOrderNotification(
        mappedRmForNotif,
        rmStageForNotif,
        cleanNote || `Logistics status: ${LOGISTICS_STATUS_LABELS[resolvedStatus].en}`
      );
      updatedOrder = rmOrder;
    }
  });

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

// GET /api/admin/payments - Payment reconciliation (Bespoke + Ready-Made orders)
adminRouter.get(
  '/payments',
  requireAnyPermission(['reports', 'orders'], 'view'),
  (req: AuthenticatedRequest, res: Response) => {
    const data = db.getData();
    const bespokeOrders = (data.orders || []).filter((o: any) => !o.parentCartOrderNumber);
    const rmOrders = data.ready_made_orders || [];

    const payments = [
      ...bespokeOrders.map((o: any) => {
        const method = o.paymentMethod || 'cod';
        const status = o.paymentStatus || 'pending';
        const trxId = String(o.paymentTrxId || o.transactionId || '').trim();
        const amount = Math.max(0, Number(o.grandTotal ?? o.total ?? 0) || 0);
        const stage = normalizeStage(o.currentStage || o.status);
        const isCancelled = stage === 'cancelled' || stage === 'returned';
        const verified = isVerifiedPaymentStatus(status);
        const refunded = String(status).toLowerCase() === 'refunded';
        const rawAdvance = Number(o.advancePaid);
        const advancePaid = refunded
          ? 0
          : verified
          ? amount
          : Number.isFinite(rawAdvance) && rawAdvance > 0
          ? Math.min(amount, rawAdvance)
          : 0;
        const balanceDue = refunded || isCancelled || verified ? 0 : Math.max(0, amount - advancePaid);

        return {
          id: 'pay-' + o.id,
          orderId: o.id,
          orderNumber: o.orderNumber,
          orderType: 'bespoke',
          orderStage: stage,
          isCancelled,
          customerName: o.customerName || 'Customer',
          customerPhone: o.customerPhone || '',
          amount,
          advancePaid,
          balanceDue,
          paymentMethod: method,
          paymentStatus: status,
          transactionId: trxId,
          method,
          status,
          trxId,
          paymentNote: o.paymentNote || '',
          paymentVerifiedBy: o.paymentVerifiedBy || '',
          createdAt: o.createdAt || ''
        };
      }),
      ...rmOrders.map((ro: any) => {
        const method = ro.payment_method || 'cod';
        const status = ro.payment_status || 'pending';
        const trxId = String(ro.payment_trx_id || '').trim();
        const amount = Math.max(0, Number(ro.total ?? 0) || 0);
        const stage = normalizeReadyMadeStage(ro.order_status);
        const isCancelled = stage === 'cancelled' || stage === 'returned';
        const verified = isVerifiedPaymentStatus(status);
        const refunded = String(status).toLowerCase() === 'refunded';
        const rawAdvance = Number((ro as any).advance_paid);
        const advancePaid = refunded
          ? 0
          : verified
          ? amount
          : Number.isFinite(rawAdvance) && rawAdvance > 0
          ? Math.min(amount, rawAdvance)
          : 0;
        const balanceDue = refunded || isCancelled || verified ? 0 : Math.max(0, amount - advancePaid);

        return {
          id: 'pay-rm-' + ro.id,
          orderId: ro.id,
          orderNumber: ro.order_number,
          orderType: 'ready_made',
          orderStage: stage,
          isCancelled,
          customerName: ro.customer_name || 'Customer',
          customerPhone: ro.customer_phone || '',
          amount,
          advancePaid,
          balanceDue,
          paymentMethod: method,
          paymentStatus: status,
          transactionId: trxId,
          method,
          status,
          trxId,
          paymentNote: (ro as any).payment_note || '',
          paymentVerifiedBy: (ro as any).payment_verified_by || '',
          createdAt: ro.created_at || ''
        };
      })
    ].sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());

    res.json({ payments });
  }
);

// PUT /api/admin/payments/:id/verify - Verify, partially record, edit TrxID, or refund payment (Admin & Manager only)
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

    const hasTrxUpdate = trxId !== undefined;
    const cleanTrxId = hasTrxUpdate ? String(trxId || '').trim().slice(0, 80) : undefined;
    const hasPaidAmount = paidAmount !== undefined && paidAmount !== null && paidAmount !== '';
    const numericPaid = hasPaidAmount ? Number(paidAmount) : undefined;
    if (hasPaidAmount && (!Number.isFinite(numericPaid) || (numericPaid as number) < 0)) {
      return res.status(400).json({ error: 'Paid amount must be a non-negative number' });
    }
    const cleanNote = note !== undefined ? String(note || '').trim().slice(0, 240) : undefined;
    const verifiedBy = req.user?.name || 'Admin';
    const nowIso = new Date().toISOString();

    let updatedOrder: any = null;
    db.mutate((data) => {
      const order = (data.orders || []).find(
        (o: any) => 'pay-' + o.id === id || o.id === id || o.orderNumber === id
      );
      if (order) {
        const total = Math.max(0, Number(order.grandTotal ?? order.total ?? 0) || 0);
        order.paymentStatus = nextStatus;

        if (nextStatus === 'paid' || nextStatus === 'cod_collected') {
          order.advancePaid = total;
          order.balanceDue = 0;
        } else if (nextStatus === 'refunded') {
          order.advancePaid = 0;
          order.balanceDue = 0;
        } else {
          const clampedAdvance = hasPaidAmount
            ? Math.min(total, Math.max(0, Math.round((numericPaid as number) * 100) / 100))
            : Math.min(total, Math.max(0, Number(order.advancePaid) || 0));
          order.advancePaid = clampedAdvance;
          order.balanceDue = Math.max(0, total - clampedAdvance);
        }

        if (hasTrxUpdate) {
          order.paymentTrxId = cleanTrxId;
          order.transactionId = cleanTrxId;
        }
        if (cleanNote !== undefined) {
          (order as any).paymentNote = cleanNote;
        }
        (order as any).paymentVerifiedBy = verifiedBy;
        (order as any).paymentUpdatedAt = nowIso;
        updatedOrder = order;
        return;
      }

      const rmOrder = (data.ready_made_orders || []).find(
        (ro: any) => 'pay-rm-' + ro.id === id || ro.id === id || ro.order_number === id
      );
      if (rmOrder) {
        const total = Math.max(0, Number(rmOrder.total ?? 0) || 0);
        const rmPaymentStatus: 'pending' | 'paid' | 'failed' | 'refunded' =
          nextStatus === 'paid' || nextStatus === 'cod_collected'
            ? 'paid'
            : nextStatus === 'refunded'
            ? 'refunded'
            : 'pending';
        rmOrder.payment_status = rmPaymentStatus;

        if (nextStatus === 'paid' || nextStatus === 'cod_collected') {
          (rmOrder as any).advance_paid = total;
          (rmOrder as any).balance_due = 0;
        } else if (nextStatus === 'refunded') {
          (rmOrder as any).advance_paid = 0;
          (rmOrder as any).balance_due = 0;
        } else {
          const clampedAdvance = hasPaidAmount
            ? Math.min(total, Math.max(0, Math.round((numericPaid as number) * 100) / 100))
            : Math.min(total, Math.max(0, Number((rmOrder as any).advance_paid) || 0));
          (rmOrder as any).advance_paid = clampedAdvance;
          (rmOrder as any).balance_due = Math.max(0, total - clampedAdvance);
        }

        if (hasTrxUpdate) {
          (rmOrder as any).payment_trx_id = cleanTrxId;
        }
        if (cleanNote !== undefined) {
          (rmOrder as any).payment_note = cleanNote;
        }
        (rmOrder as any).payment_verified_by = verifiedBy;
        if (nextStatus === 'paid' && String(rmOrder.order_status || '').toLowerCase() === 'payment pending') {
          rmOrder.order_status = 'Confirmed';
        }
        rmOrder.status_history = rmOrder.status_history || [];
        rmOrder.status_history.push({
          status: rmOrder.order_status,
          timestamp: nowIso,
          note: `Payment marked as ${nextStatus} by ${verifiedBy}${cleanTrxId ? ` (TrxID: ${cleanTrxId})` : ''}${cleanNote ? ` — ${cleanNote}` : ''}`
        });
        rmOrder.updated_at = nowIso;
        updatedOrder = rmOrder;
      }
    });

    if (!updatedOrder) {
      return res.status(404).json({ error: 'Order payment record not found' });
    }

    res.json({ message: 'Payment status updated', order: updatedOrder });
  }
);

// GET /api/admin/catalog - Dynamic Garments & Fabrics catalog
adminRouter.get('/catalog', requirePermission('catalog', 'view'), (req: AuthenticatedRequest, res: Response) => {
  res.json({
    garments: db.getGarmentsCatalog(),
    fabrics: db.getFabricsCatalog()
  });
});

// POST /api/admin/catalog/garments - Create new bespoke garment style
adminRouter.post('/catalog/garments', requirePermission('catalog', 'create'), (req: AuthenticatedRequest, res: Response) => {
  const {
    nameEn,
    nameBn,
    descriptionEn,
    descriptionBn,
    categoryEn,
    categoryBn,
    gender,
    basePrice,
    recommendedFabricGaz,
    standardDays,
    expressDays,
    expressPriceExtra,
    image,
    galleryImages,
    availableSizes,
    availableColors,
    popular,
    active,
    measurementSchema,
    measurementFields,
    customizationGroups,
    tags
  } = req.body;

  if (!nameEn || !String(nameEn).trim()) {
    return res.status(400).json({ error: 'Garment English name is required' });
  }

  const priceNum = Number(basePrice);
  const gazNum = Number(recommendedFabricGaz ?? 2.5);
  const daysNum = Number(standardDays ?? 5);

  if (isNaN(priceNum) || priceNum < 0) {
    return res.status(400).json({ error: 'Base price must be a positive number' });
  }
  if (isNaN(gazNum) || gazNum < 0) {
    return res.status(400).json({ error: 'Recommended fabric gaz must be a positive number' });
  }
  if (isNaN(daysNum) || daysNum < 1) {
    return res.status(400).json({ error: 'Standard days must be at least 1' });
  }

  const cleanNameEn = String(nameEn).trim();
  const defaultPrompts = ['Chest / বুকে', 'Waist / কোমর', 'Length / দৈর্ঘ্য', 'Shoulder / কাঁধ', 'Sleeve / হাতা'];
  const promptsToSync = Array.isArray(measurementSchema)
    ? measurementSchema.map((s: any) => String(s || '').trim()).filter(Boolean)
    : defaultPrompts;
  const syncedMeasurements = syncMeasurementPromptsToFields(
    promptsToSync,
    Array.isArray(measurementFields) ? measurementFields : undefined,
    req.body?.measurement_schema
  );

  const newGarment = {
    id: `g_${Date.now().toString(36)}`,
    nameEn: cleanNameEn,
    nameBn: nameBn && String(nameBn).trim() ? String(nameBn).trim() : cleanNameEn,
    descriptionEn: descriptionEn ? String(descriptionEn).trim() : '',
    descriptionBn: descriptionBn ? String(descriptionBn).trim() : '',
    categoryEn: categoryEn || 'Traditional',
    categoryBn: categoryBn || categoryEn || 'ঐতিহ্যবাহী',
    gender: gender === 'women' ? 'women' : gender === 'kids' ? 'kids' : 'men',
    basePrice: priceNum,
    recommendedFabricGaz: gazNum,
    standardDays: daysNum,
    expressDays: Number(expressDays) || Math.max(2, daysNum - 2),
    expressPriceExtra: Number(expressPriceExtra) || 500,
    image: image && String(image).trim() ? String(image).trim() : '/images/garments/panjabi-kurta.jpg',
    galleryImages: Array.isArray(galleryImages) ? galleryImages.filter((u: any) => typeof u === 'string' && u.trim()) : [],
    availableSizes: Array.isArray(availableSizes) ? availableSizes : [],
    availableColors: Array.isArray(availableColors) ? availableColors : [],
    popular: popular !== false,
    active: active !== false,
    measurementSchema: syncedMeasurements.measurementSchema,
    measurementFields: syncedMeasurements.measurementFields,
    measurement_schema: syncedMeasurements.measurement_schema,
    customizationGroups: Array.isArray(customizationGroups) ? customizationGroups : [],
    tags: Array.isArray(tags) ? tags : []
  };

  db.mutate(data => {
    if (!Array.isArray(data.garments_catalog)) data.garments_catalog = [];
    data.garments_catalog.unshift(newGarment);
  });

  res.status(201).json({ message: 'Garment style created successfully', garment: newGarment });
});

// PUT /api/admin/catalog/garments/:id - Update dynamic garment catalog item
adminRouter.put('/catalog/garments/:id', requirePermission('catalog', 'edit'), (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const {
    nameEn,
    nameBn,
    descriptionEn,
    descriptionBn,
    categoryEn,
    categoryBn,
    gender,
    basePrice,
    standardDays,
    expressDays,
    expressPriceExtra,
    recommendedFabricGaz,
    popular,
    active,
    image,
    galleryImages,
    availableSizes,
    availableColors,
    customizationGroups,
    measurementSchema,
    measurementFields,
    tags
  } = req.body;

  if (basePrice !== undefined && (isNaN(Number(basePrice)) || Number(basePrice) < 0)) {
    return res.status(400).json({ error: 'Base price must be a positive number' });
  }
  if (standardDays !== undefined && (isNaN(Number(standardDays)) || Number(standardDays) < 1)) {
    return res.status(400).json({ error: 'Standard days must be at least 1' });
  }
  if (recommendedFabricGaz !== undefined && (isNaN(Number(recommendedFabricGaz)) || Number(recommendedFabricGaz) < 0)) {
    return res.status(400).json({ error: 'Recommended fabric gaz must be a positive number' });
  }

  let updatedGarment: any = null;
  db.mutate(data => {
    const list = data.garments_catalog || [];
    const item = list.find(g => g.id === id);
    if (item) {
      if (nameEn !== undefined && String(nameEn).trim()) item.nameEn = String(nameEn).trim();
      if (nameBn !== undefined && String(nameBn).trim()) item.nameBn = String(nameBn).trim();
      if (descriptionEn !== undefined) item.descriptionEn = String(descriptionEn).trim();
      if (descriptionBn !== undefined) item.descriptionBn = String(descriptionBn).trim();
      if (categoryEn !== undefined && String(categoryEn).trim()) item.categoryEn = String(categoryEn).trim();
      if (categoryBn !== undefined && String(categoryBn).trim()) item.categoryBn = String(categoryBn).trim();
      if (gender !== undefined) item.gender = gender === 'women' ? 'women' : gender === 'kids' ? 'kids' : 'men';
      if (basePrice !== undefined) item.basePrice = Number(basePrice);
      if (standardDays !== undefined) item.standardDays = Number(standardDays);
      if (expressDays !== undefined) item.expressDays = Math.max(1, Number(expressDays));
      if (expressPriceExtra !== undefined) item.expressPriceExtra = Math.max(0, Number(expressPriceExtra));
      if (recommendedFabricGaz !== undefined) item.recommendedFabricGaz = Number(recommendedFabricGaz);
      if (popular !== undefined) item.popular = Boolean(popular);
      if (active !== undefined) item.active = Boolean(active);
      if (image !== undefined && typeof image === 'string' && image.trim()) item.image = image.trim();
      if (galleryImages !== undefined && Array.isArray(galleryImages)) {
        item.galleryImages = galleryImages.filter((u: any) => typeof u === 'string' && u.trim());
      }
      if (availableSizes !== undefined && Array.isArray(availableSizes)) item.availableSizes = availableSizes;
      if (availableColors !== undefined && Array.isArray(availableColors)) item.availableColors = availableColors;
      if (customizationGroups !== undefined && Array.isArray(customizationGroups)) item.customizationGroups = customizationGroups;
      if (Array.isArray(measurementSchema)) {
        const synced = syncMeasurementPromptsToFields(
          measurementSchema,
          Array.isArray(measurementFields) ? measurementFields : item.measurementFields,
          req.body?.measurement_schema ?? item.measurement_schema
        );
        item.measurementSchema = synced.measurementSchema;
        item.measurementFields = synced.measurementFields;
        item.measurement_schema = synced.measurement_schema;
      } else {
        if (measurementFields !== undefined && Array.isArray(measurementFields)) item.measurementFields = measurementFields;
        if (req.body?.measurement_schema !== undefined && req.body.measurement_schema) {
          item.measurement_schema = req.body.measurement_schema;
        }
      }
      if (tags !== undefined && Array.isArray(tags)) item.tags = tags;
      updatedGarment = item;
    }
  });

  if (!updatedGarment) {
    return res.status(404).json({ error: 'Garment style not found' });
  }

  res.json({ message: 'Garment updated successfully', garment: updatedGarment });
});

// DELETE /api/admin/catalog/garments/:id - Remove bespoke garment style
adminRouter.delete('/catalog/garments/:id', requirePermission('catalog', 'delete'), (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  let removed = false;
  db.mutate(data => {
    const before = (data.garments_catalog || []).length;
    data.garments_catalog = (data.garments_catalog || []).filter((g: any) => g.id !== id);
    removed = data.garments_catalog.length < before;
  });
  if (!removed) {
    return res.status(404).json({ error: 'Garment style not found' });
  }
  res.json({ message: 'Garment style removed from catalog' });
});

// POST /api/admin/catalog/garments/:id/duplicate - Clone bespoke garment style
adminRouter.post('/catalog/garments/:id/duplicate', requirePermission('catalog', 'create'), (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  let cloned: any = null;
  db.mutate(data => {
    const list = data.garments_catalog || [];
    const source = list.find((g: any) => g.id === id);
    if (!source) return;
    cloned = {
      ...JSON.parse(JSON.stringify(source)),
      id: `g_${Date.now().toString(36)}`,
      nameEn: `${source.nameEn} (Copy)`,
      nameBn: `${source.nameBn || source.nameEn} (কপি)`,
      active: false
    };
    list.unshift(cloned);
  });
  if (!cloned) {
    return res.status(404).json({ error: 'Garment style not found' });
  }
  res.status(201).json({ message: 'Garment duplicated successfully', garment: cloned });
});

// PUT /api/admin/catalog/garments/:garmentId/options/:optionId/image - Update customization option picture
adminRouter.put('/catalog/garments/:garmentId/options/:optionId/image', requirePermission('catalog', 'edit'), (req: AuthenticatedRequest, res: Response) => {
  const { garmentId, optionId } = req.params;
  const { image } = req.body;

  let found = false;
  let updatedOption: any = null;
  let updatedGarment: any = null;

  db.mutate(data => {
    const list = data.garments_catalog || [];
    const garment = list.find(g => g.id === garmentId);
    if (garment && garment.customizationGroups) {
      for (const group of garment.customizationGroups) {
        const opt = group.options.find((o: any) => o.id === optionId);
        if (opt) {
          opt.image = image && typeof image === 'string' && image.trim() ? image.trim() : null;
          updatedOption = opt;
          updatedGarment = garment;
          found = true;
          break;
        }
      }
    }
  });

  if (!found) {
    return res.status(404).json({ error: 'Garment or customization option not found' });
  }

  broadcastServerNotification({
    type: 'catalog_updated',
    titleEn: 'Style Option Picture Updated',
    titleBn: 'কাস্টমাইজেশন অপশনের ছবি আপডেট',
    messageEn: `Picture for ${updatedOption.labelEn || optionId} updated by admin`,
    messageBn: `অ্যাডমিন দ্বারা ${updatedOption.labelBn || optionId}-এর ছবি পরিবর্তন করা হয়েছে`,
    data: { garmentId, optionId, image: updatedOption.image }
  });

  res.json({
    message: 'Customization option picture updated successfully',
    option: updatedOption,
    garment: updatedGarment
  });
});

// POST /api/admin/catalog/fabrics - Create new fabric in catalog
adminRouter.post('/catalog/fabrics', requirePermission('catalog', 'create'), (req: AuthenticatedRequest, res: Response) => {
  const payload = req.body || {};
  if (!payload.nameEn || payload.pricePerGaz === undefined) {
    return res.status(400).json({ error: 'Fabric English name and pricePerGaz are required' });
  }
  const parsedPrice = Number(payload.pricePerGaz);
  if (isNaN(parsedPrice) || parsedPrice < 0) {
    return res.status(400).json({ error: 'Price per gaz must be a non-negative number' });
  }
  const pricePerGaz = parsedPrice;
  const parsedStock = payload.stockGaz !== undefined ? Number(payload.stockGaz) : 60;
  if (isNaN(parsedStock) || parsedStock < 0) {
    return res.status(400).json({ error: 'Stock Gaz must be a non-negative number' });
  }
  const stockGaz = Number(parsedStock.toFixed(2));
  if (stockGaz <= 0 && payload.inStock === true) {
    return res.status(400).json({ error: 'Cannot mark a fabric In Stock when yardage is 0 Gaz. Restock yardage first.' });
  }
  const lowStockThresholdGaz = payload.lowStockThresholdGaz !== undefined ? Math.max(0, Number(payload.lowStockThresholdGaz)) : 15;
  const id = payload.id || `fab-${Date.now().toString(36)}`;
  const sku = payload.sku || `FAB-${Math.floor(100 + Math.random() * 900)}`;
  const normalizedGender =
    payload.gender === 'women' || payload.gender === 'kids' ? payload.gender : 'men';

  const fabricCostValidation = computeFabricCostFields(payload);
  if (!fabricCostValidation.ok) {
    return res.status(400).json({ error: fabricCostValidation.error });
  }

  const newFabric = {
    id,
    sku,
    nameEn: String(payload.nameEn).trim(),
    nameBn: String(payload.nameBn || payload.nameEn).trim(),
    gender: normalizedGender,
    materialComposition: payload.materialComposition || '100% Premium Woven Fabric',
    materialCategory: payload.materialCategory || 'cotton',
    pattern: payload.pattern || 'Solid',
    patternBn: payload.patternBn || 'এক রঙা সলিড',
    colorName: payload.colorName || 'Classic White',
    colorNameBn: payload.colorNameBn || payload.colorName || 'ক্লাসিক সাদা',
    colorHex: payload.colorHex || '#E2E8F0',
    pricePerGaz,
    pricePerMeter: Math.round(pricePerGaz * 1.0936),
    ...fabricCostValidation.fields,
    weightGsm: Number(payload.weightGsm) || 140,
    yarnCount: payload.yarnCount || '60s Compact Yarn',
    season: payload.season || 'All-Season',
    seasonBn: payload.seasonBn || 'সব ঋতুর উপযোগী',
    opacity: payload.opacity || 'Opaque (No lining needed)',
    tactileRating: Number(payload.tactileRating) || 4.8,
    drapeRating: Number(payload.drapeRating) || 4.5,
    image: payload.image || '/images/fabrics/giza-egyptian-cotton.jpg',
    swatchImage: payload.swatchImage || payload.image || '/images/fabrics/giza-egyptian-cotton.jpg',
    descriptionEn: payload.descriptionEn || 'Premium bespoke fabric curated by Digital Dorji Atelier.',
    descriptionBn: payload.descriptionBn || 'ডিজিটাল দর্জি ওয়ার্কশপের প্রিমিয়াম মানের কাপড়।',
    washCareEn: payload.washCareEn || 'Gentle machine wash cool, warm steam iron.',
    washCareBn: payload.washCareBn || 'হালকা ঠান্ডা পানিতে ধৌত করুন এবং স্টিম আয়রন করুন।',
    suitableGarmentIds: Array.isArray(payload.suitableGarmentIds)
      ? payload.suitableGarmentIds
      : ['men-formal-shirt', 'men-panjabi-kurta', 'women-three-piece'],
    stockGaz,
    lowStockThresholdGaz,
    inStock: stockGaz > 0 && payload.inStock !== false,
    featured: Boolean(payload.featured),
    tags: Array.isArray(payload.tags) ? payload.tags : ['Bespoke Fabric', 'Atelier Selection']
  };

  db.mutate(data => {
    if (!data.fabrics_catalog) data.fabrics_catalog = [];
    data.fabrics_catalog.unshift(newFabric);
  });

  res.status(201).json({ message: 'Fabric added to catalog', fabric: newFabric });
});

// PUT /api/admin/catalog/fabrics/:id - Update dynamic fabric catalog item & yardage stock
adminRouter.put('/catalog/fabrics/:id', requirePermission('catalog', 'edit'), (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const payload = req.body || {};
  const {
    pricePerGaz,
    stockGaz,
    lowStockThresholdGaz,
    inStock,
    featured,
    image,
    swatchImage,
    nameEn,
    nameBn,
    gender,
    sku,
    materialComposition,
    colorName,
    colorNameBn,
    colorHex,
    materialCategory,
    pattern,
    patternBn,
    weightGsm,
    yarnCount,
    season,
    seasonBn,
    opacity,
    descriptionEn,
    descriptionBn,
    washCareEn,
    washCareBn,
    suitableGarmentIds,
    tags
  } = payload;

  if (gender !== undefined && gender !== 'men' && gender !== 'women' && gender !== 'kids') {
    return res.status(400).json({ error: 'Invalid fabric audience. Must be men, women, or kids' });
  }

  if (pricePerGaz !== undefined && (isNaN(Number(pricePerGaz)) || Number(pricePerGaz) < 0)) {
    return res.status(400).json({ error: 'Price per gaz must be a positive number' });
  }
  if (stockGaz !== undefined && (isNaN(Number(stockGaz)) || Number(stockGaz) < 0)) {
    return res.status(400).json({ error: 'Stock Gaz must be a non-negative number' });
  }

  const existingFabricForCost = (db.getFabricsCatalog() || []).find((f: any) => f.id === id);
  const fabricCostValidation = computeFabricCostFields(payload, existingFabricForCost);
  if (!fabricCostValidation.ok) {
    return res.status(400).json({ error: fabricCostValidation.error });
  }

  let updatedFabric: any = null;
  let zeroStockError = false;
  db.mutate(data => {
    const list = data.fabrics_catalog || [];
    const item = list.find(f => f.id === id);
    if (item) {
      const effectiveGaz = stockGaz !== undefined
        ? Number(Number(stockGaz).toFixed(2))
        : (typeof item.stockGaz === 'number' ? item.stockGaz : 0);
      if (inStock === true && effectiveGaz <= 0) {
        zeroStockError = true;
        return;
      }
      if (pricePerGaz !== undefined) {
        item.pricePerGaz = Number(pricePerGaz);
        item.pricePerMeter = Math.round(Number(pricePerGaz) * 1.0936);
      }
      if (stockGaz !== undefined) {
        const prevGaz = typeof item.stockGaz === 'number' ? item.stockGaz : 0;
        const nextGaz = effectiveGaz;
        item.stockGaz = nextGaz;
        if (nextGaz === 0) {
          item.inStock = false;
        } else if (inStock === undefined && prevGaz === 0 && nextGaz > 0) {
          item.inStock = true;
        }
        if (nextGaz !== prevGaz) {
          if (!data.inventory_transactions) data.inventory_transactions = [];
          data.inventory_transactions.unshift({
            id: `inv-fab-adj-${Date.now()}`,
            variant_id: item.id,
            product_id: item.id,
            sku: item.sku || item.id,
            product_name: `${item.nameEn} (Gaz)`,
            transaction_type: nextGaz > prevGaz ? 'restock' : 'manual_adjustment',
            quantity_change: Number((nextGaz - prevGaz).toFixed(2)),
            previous_stock: prevGaz,
            new_stock: nextGaz,
            reason: 'Product Studio Fabric Stock Update',
            created_at: new Date().toISOString()
          });
        }
      }
      if (lowStockThresholdGaz !== undefined) item.lowStockThresholdGaz = Math.max(0, Number(lowStockThresholdGaz));
      if (inStock !== undefined) {
        item.inStock = effectiveGaz > 0 && Boolean(inStock);
      }
      if (featured !== undefined) item.featured = Boolean(featured);
      if (image !== undefined && typeof image === 'string' && image.trim()) {
        item.image = image.trim();
        if (!swatchImage) item.swatchImage = item.swatchImage || image.trim();
      }
      if (swatchImage !== undefined && typeof swatchImage === 'string' && swatchImage.trim()) {
        item.swatchImage = swatchImage.trim();
      }
      if (sku !== undefined && typeof sku === 'string' && sku.trim()) item.sku = sku.trim();
      if (nameEn !== undefined && typeof nameEn === 'string' && nameEn.trim()) item.nameEn = nameEn.trim();
      if (nameBn !== undefined && typeof nameBn === 'string') item.nameBn = nameBn.trim();
      if (gender === 'men' || gender === 'women' || gender === 'kids') item.gender = gender;
      if (materialComposition !== undefined && typeof materialComposition === 'string') item.materialComposition = materialComposition.trim();
      if (colorName !== undefined && typeof colorName === 'string') item.colorName = colorName.trim();
      if (colorNameBn !== undefined && typeof colorNameBn === 'string') item.colorNameBn = colorNameBn.trim();
      if (colorHex !== undefined && typeof colorHex === 'string' && colorHex.trim()) item.colorHex = colorHex.trim();
      if (materialCategory !== undefined && typeof materialCategory === 'string') item.materialCategory = materialCategory.trim();
      if (pattern !== undefined && typeof pattern === 'string') item.pattern = pattern.trim();
      if (patternBn !== undefined && typeof patternBn === 'string') item.patternBn = patternBn.trim();
      if (weightGsm !== undefined && !isNaN(Number(weightGsm))) item.weightGsm = Math.max(0, Number(weightGsm));
      if (yarnCount !== undefined && typeof yarnCount === 'string') item.yarnCount = yarnCount.trim();
      if (season !== undefined && typeof season === 'string') item.season = season.trim();
      if (seasonBn !== undefined && typeof seasonBn === 'string') item.seasonBn = seasonBn.trim();
      if (opacity !== undefined && typeof opacity === 'string') item.opacity = opacity.trim();
      if (descriptionEn !== undefined && typeof descriptionEn === 'string') item.descriptionEn = descriptionEn.trim();
      if (descriptionBn !== undefined && typeof descriptionBn === 'string') item.descriptionBn = descriptionBn.trim();
      if (washCareEn !== undefined && typeof washCareEn === 'string') item.washCareEn = washCareEn.trim();
      if (washCareBn !== undefined && typeof washCareBn === 'string') item.washCareBn = washCareBn.trim();
      if (Array.isArray(suitableGarmentIds)) item.suitableGarmentIds = suitableGarmentIds;
      if (Array.isArray(tags)) item.tags = tags;
      Object.assign(item, fabricCostValidation.fields);
      updatedFabric = item;
    }
  });

  if (zeroStockError) {
    return res.status(400).json({ error: 'Cannot mark a fabric In Stock when yardage is 0 Gaz. Restock yardage first.' });
  }
  if (!updatedFabric) {
    return res.status(404).json({ error: 'Fabric not found' });
  }

  res.json({ message: 'Fabric updated successfully', fabric: updatedFabric });
});

// POST /api/admin/catalog/fabrics/:id/duplicate - Clone fabric
adminRouter.post('/catalog/fabrics/:id/duplicate', requirePermission('catalog', 'create'), (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  let cloned: any = null;
  db.mutate(data => {
    const list = data.fabrics_catalog || [];
    const source = list.find((f: any) => f.id === id);
    if (!source) return;
    cloned = {
      ...JSON.parse(JSON.stringify(source)),
      id: `fab-${Date.now().toString(36)}`,
      sku: `${source.sku || 'FAB'}-CPY`,
      nameEn: `${source.nameEn} (Copy)`,
      nameBn: `${source.nameBn || source.nameEn} (কপি)`,
      featured: false
    };
    list.unshift(cloned);
  });
  if (!cloned) {
    return res.status(404).json({ error: 'Fabric not found' });
  }
  res.status(201).json({ message: 'Fabric duplicated successfully', fabric: cloned });
});

// DELETE /api/admin/catalog/fabrics/:id - Remove fabric from catalog
adminRouter.delete('/catalog/fabrics/:id', requirePermission('catalog', 'delete'), (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  let removed = false;
  db.mutate(data => {
    const before = (data.fabrics_catalog || []).length;
    data.fabrics_catalog = (data.fabrics_catalog || []).filter((f: any) => f.id !== id);
    removed = data.fabrics_catalog.length < before;
  });
  if (!removed) {
    return res.status(404).json({ error: 'Fabric not found' });
  }
  res.json({ message: 'Fabric removed from catalog' });
});

const hasValidMeasurementEntries = (m: any): boolean => {
  if (!m || typeof m !== 'object') return false;
  return Object.values(m).some(
    (v) => v !== null && v !== undefined && v !== '' && Number(v) > 0
  );
};

// GET /api/admin/measurements - Customer saved measurements & order-attached tailoring specs
adminRouter.get('/measurements', requireAnyPermission(['customers', 'orders'], 'view'), (req: AuthenticatedRequest, res: Response) => {
  const data = db.getData();
  const usersById = new Map((data.users || []).map(u => [u.id, u]));

  const measurements = (data.savedMeasurements || []).map((m: any) => {
    const linkedUser = m.userId ? usersById.get(m.userId) : undefined;
    return {
      ...m,
      phone: m.phone || linkedUser?.phone || '',
      customerPhone: m.phone || linkedUser?.phone || '',
      personName: m.personName || linkedUser?.name || 'Customer',
    };
  });

  const ordersMeasurements = (data.orders || [])
    .filter(o => hasValidMeasurementEntries(o.measurements))
    .map(o => ({
      orderId: o.id,
      orderNumber: o.orderNumber,
      userId: o.userId || '',
      customerName: o.customerName || o.pickupAddress?.fullName || 'Customer',
      customerPhone: o.customerPhone || o.pickupAddress?.phone || '',
      garment: o.garment?.nameEn || 'Custom Garment',
      garmentBn: o.garment?.nameBn || o.garment?.nameEn || 'কাস্টম পোশাক',
      gender: o.gender || o.garment?.gender || 'men',
      fitPreference: o.fitPreference || '',
      measurementMethod: o.measurementMethod || 'manual',
      createdAt: o.createdAt || '',
      measurements: o.measurements
    }));

  res.json({
    measurements,
    ordersMeasurements
  });
});

// POST /api/admin/measurements - Admin/Tailor creates a saved measurement profile
adminRouter.post('/measurements', requireAnyPermission(['customers', 'orders'], 'edit'), (req: AuthenticatedRequest, res: Response) => {
  const {
    userId,
    phone,
    personName,
    profileName,
    gender,
    garmentId,
    garmentName,
    fitPreference,
    notes,
    measurements
  } = req.body || {};

  if (!String(profileName || '').trim()) {
    return res.status(400).json({ error: 'Profile name is required.' });
  }
  if (!hasValidMeasurementEntries(measurements)) {
    return res.status(400).json({ error: 'Please provide at least one valid measurement value.' });
  }

  const sanitizedMeasurements: Record<string, number> = {};
  for (const [k, v] of Object.entries(measurements || {})) {
    const num = Number(v);
    if (k.trim() && Number.isFinite(num) && num > 0) {
      sanitizedMeasurements[k.trim()] = Number(num.toFixed(2));
    }
  }

  let createdProfile: any = null;
  db.mutate(data => {
    if (!Array.isArray(data.savedMeasurements)) data.savedMeasurements = [];
    const cleanPhone = String(phone || '').trim();
    const targetPhoneDigits = normalizePhoneDigits(cleanPhone);
    const matchedUser =
      (userId ? (data.users || []).find(u => u.id === userId) : undefined) ||
      (targetPhoneDigits
        ? (data.users || []).find(u => u.role === 'customer' && normalizePhoneDigits(u.phone) === targetPhoneDigits)
        : undefined);

    createdProfile = {
      id: 'prof-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 5),
      userId: matchedUser?.id || userId || '',
      phone: cleanPhone || matchedUser?.phone || '',
      profileName: String(profileName).trim(),
      personName: String(personName || matchedUser?.name || 'Customer').trim(),
      gender: String(gender || matchedUser?.gender || 'men'),
      garmentId: String(garmentId || 'general'),
      garmentName: String(garmentName || 'Bespoke Garment').trim(),
      fitPreference: String(fitPreference || 'regular'),
      notes: String(notes || '').trim(),
      measurements: sanitizedMeasurements,
      updatedBy: req.user?.name || 'Tailor Staff',
      updatedAt: new Date().toISOString().split('T')[0]
    };

    data.savedMeasurements.unshift(createdProfile);
  });

  res.status(201).json({
    message: 'Measurement profile saved to vault.',
    profile: createdProfile
  });
});

// PUT /api/admin/measurements/:id - Admin/Tailor updates a saved measurement profile
adminRouter.put('/measurements/:id', requireAnyPermission(['customers', 'orders'], 'edit'), (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const {
    userId,
    phone,
    personName,
    profileName,
    gender,
    garmentName,
    fitPreference,
    notes,
    measurements
  } = req.body || {};

  let updatedProfile: any = null;
  db.mutate(data => {
    const existing = (data.savedMeasurements || []).find((m: any) => m.id === id);
    if (!existing) return;

    if (profileName !== undefined && String(profileName).trim()) {
      existing.profileName = String(profileName).trim();
    }
    if (personName !== undefined && String(personName).trim()) {
      existing.personName = String(personName).trim();
    }
    if (phone !== undefined) existing.phone = String(phone).trim();
    if (userId !== undefined) existing.userId = String(userId).trim();
    if (gender !== undefined) existing.gender = String(gender);
    if (garmentName !== undefined && String(garmentName).trim()) {
      existing.garmentName = String(garmentName).trim();
    }
    if (fitPreference !== undefined) existing.fitPreference = String(fitPreference);
    if (notes !== undefined) existing.notes = String(notes).trim();

    if (measurements && typeof measurements === 'object') {
      const sanitized: Record<string, number> = {};
      for (const [k, v] of Object.entries(measurements)) {
        const num = Number(v);
        if (k.trim() && Number.isFinite(num) && num > 0) {
          sanitized[k.trim()] = Number(num.toFixed(2));
        }
      }
      if (Object.keys(sanitized).length > 0) {
        existing.measurements = sanitized;
      }
    }

    existing.updatedBy = req.user?.name || 'Tailor Staff';
    existing.updatedAt = new Date().toISOString().split('T')[0];
    updatedProfile = existing;
  });

  if (!updatedProfile) {
    return res.status(404).json({ error: 'Measurement profile not found.' });
  }

  res.json({
    message: 'Measurement profile updated.',
    profile: updatedProfile
  });
});

// DELETE /api/admin/measurements/:id - Admin/Tailor deletes a saved measurement profile
adminRouter.delete('/measurements/:id', requireAnyPermission(['customers', 'orders'], 'edit'), (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  let removed = false;
  db.mutate(data => {
    const before = (data.savedMeasurements || []).length;
    data.savedMeasurements = (data.savedMeasurements || []).filter((m: any) => m.id !== id);
    removed = data.savedMeasurements.length < before;
  });

  if (!removed) {
    return res.status(404).json({ error: 'Measurement profile not found.' });
  }

  res.json({ message: 'Measurement profile removed.' });
});

