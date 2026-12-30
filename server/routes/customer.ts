import { Router, Response } from 'express';
import { db } from '../db';
import { requireCustomer, optionalAuth, AuthenticatedRequest, hashPassword } from '../auth';
import { phonesMatchStrict, normalizePhoneDigits as normalizeCustomerPhoneDigits, generateId } from '../lib/security';
import { handleCreateOrder } from './orders';
import { resolveDeliveryPricing, resolveEstimatedDeliveryDays } from '../../src/utils/geoDistance';
import { validateDistrictAndThana, isPointInsideBangladesh } from '../../src/utils/bangladeshGeoResolver';
import { sanitizePinQuality } from '../../src/utils/pinReachability';
import { extractClientIp } from '../lib/mapsQuota';
import { verifyPinReachabilityOnServer } from './maps';
import { executeCustomerOrderCancellation } from '../lib/orderCancellation';
import { mapReadyMadeStatusToStage } from '../../src/utils/orderStageMeta';
import { stripPublicOrderCosts, stripPublicOrderItemCosts } from '../lib/costAccounting';
import {
  findDuplicateMeasurementProfile,
  normalizeMeasurementEntries,
} from '../lib/measurementDedup';

export const customerRouter = Router();

const CUSTOMER_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const CUSTOMER_BD_MOBILE_REGEX = /^01[3-9]\d{8}$/;

function formatCustomerBdPhone(raw: string): string {
  const digits = normalizeCustomerPhoneDigits(raw);
  if (CUSTOMER_BD_MOBILE_REGEX.test(digits)) {
    return '+88' + digits;
  }
  return String(raw || '').trim();
}

function isReservedStaffEmail(email: string): boolean {
  return (
    email === 'admin@digitaldorji.com' ||
    email.startsWith('admin@') ||
    email.startsWith('master@') ||
    email.startsWith('staff@') ||
    email.endsWith('@digitaldorji.com')
  );
}

function getUserAllOrders(userId: string, userPhone?: string, userEmail?: string) {
  const normUserEmail = userEmail ? userEmail.trim().toLowerCase() : '';

  const settings = db.getData().settings;

  const bespokeOrders = db.getData().orders.filter(o => {
    const oPhone = o.customerPhone || o.pickupAddress?.phone || '';
    const oEmail = (o.customerEmail || '').trim().toLowerCase();
    return o.userId === userId ||
      phonesMatchStrict(userPhone, oPhone) ||
      (normUserEmail && oEmail && oEmail === normUserEmail);
  }).map(o => {
    const orderType = o.orderType || (o.fabricDetails?.fabricSource === 'shop_fabric' ? 'fabric_and_tailoring' : 'custom_own_fabric');
    const grandTotal = Number(o.grandTotal || o.total || 0);
    const pStatus = (o.paymentStatus || 'pending').toLowerCase();
    const paidAmount =
      typeof o.advancePaid === 'number'
        ? o.advancePaid
        : typeof o.paidAmount === 'number'
        ? o.paidAmount
        : (pStatus === 'paid' || pStatus === 'cod_collected' ? grandTotal : pStatus === 'advance_paid' || pStatus === 'partial' ? Math.round(grandTotal * 0.5) : 0);
    const dueAmount = typeof o.balanceDue === 'number' ? Math.max(0, o.balanceDue) : Math.max(0, grandTotal - paidAmount);
    const addr = o.deliverySameAsPickup === false && o.deliveryAddress ? o.deliveryAddress : o.pickupAddress;
    const pricingInfo = resolveDeliveryPricing({
      district: addr?.district || addr?.division || 'Chattogram',
      thana: addr?.thana,
      area: addr?.area,
      freePickupZoneId: addr?.freePickupZoneId,
      oxygenZoneId: addr?.oxygenZoneId,
      customerLat: addr?.customerLat,
      customerLng: addr?.customerLng,
      orderSubtotal: grandTotal,
      settings,
    });
    const deliveryEst = resolveEstimatedDeliveryDays({
      hasTailoredItems: true,
      isMixedOrder: false,
      deliveryPreference: 'combined',
      tier: pricingInfo.tier,
      stitchingDays: settings?.standardDays,
    });

    return stripPublicOrderCosts({
      ...o,
      orderType,
      orderTypeLabelEn: orderType === 'fabric_and_tailoring' ? 'Shop Fabric + Tailoring' : 'Own Fabric Tailoring',
      orderTypeLabelBn: orderType === 'fabric_and_tailoring' ? 'দোকানের কাপড় + সেলাই' : 'নিজের কাপড়ে সেলাই',
      deliveryTier: pricingInfo.tier,
      deliveryFee: Number(o.doorstepPickupFee ?? o.deliveryFee ?? 0),
      estimatedDeliveryLabelEn: deliveryEst.labelEn,
      estimatedDeliveryLabelBn: deliveryEst.labelBn,
      grandTotal,
      paidAmount,
      advancePaid: paidAmount,
      balanceDue: dueAmount,
      dueAmount,
      paymentMethod: o.paymentMethod || 'cod',
      paymentStatus: o.paymentStatus || 'pending'
    });
  });

  const productDeptMap = new Map<string, string>();
  for (const prod of db.getReadyMadeProducts()) {
    if (prod?.id && prod.department) {
      productDeptMap.set(prod.id, prod.department);
    }
  }

  const readyMadeOrders = db.getReadyMadeOrders().filter(ro => {
    const roPhone = ro.customer_phone || '';
    const roEmail = (ro.customer_email || '').trim().toLowerCase();
    return ro.customer_id === userId ||
      phonesMatchStrict(userPhone, roPhone) ||
      (normUserEmail && roEmail && roEmail === normUserEmail);
  }).map(ro => {
    const enrichedItems = (ro.items || []).map((item: any) => {
      const cleanItem = stripPublicOrderItemCosts(item);
      if (cleanItem.department) return cleanItem;
      const resolvedDept = productDeptMap.get(cleanItem.product_id);
      return resolvedDept ? { ...cleanItem, department: resolvedDept } : cleanItem;
    });

    const grandTotal = Number(ro.total || 0);
    const pStatus = (ro.payment_status || 'pending').toLowerCase();
    const paidAmount =
      typeof (ro as any).advance_paid === 'number'
        ? Number((ro as any).advance_paid)
        : typeof (ro as any).paid_amount === 'number'
        ? Number((ro as any).paid_amount)
        : (pStatus === 'paid' || pStatus === 'cod_collected' ? grandTotal : pStatus === 'advance_paid' || pStatus === 'partial' ? Math.round(grandTotal * 0.5) : 0);
    const dueAmount =
      typeof (ro as any).balance_due === 'number'
        ? Math.max(0, Number((ro as any).balance_due))
        : Math.max(0, grandTotal - paidAmount);

    const childTailoringOrders = db.getData().orders
      .filter(o => o.parentCartOrderNumber === ro.order_number)
      .map(o => ({
        id: o.id,
        orderNumber: o.orderNumber,
        orderType: o.orderType || (o.fabricDetails?.fabricSource === 'shop_fabric' ? 'fabric_and_tailoring' : 'custom_own_fabric'),
        garmentNameEn: o.garment?.nameEn || 'Custom Garment',
        garmentNameBn: o.garment?.nameBn || o.garment?.nameEn || 'কাস্টম পোশাক',
        garmentImage: o.garment?.image || '/images/garments/panjabi-kurta.jpg',
        fabricSource: (o.fabricDetails?.fabricSource === 'shop_fabric' ? 'shop_fabric' : 'customer_provided') as 'shop_fabric' | 'customer_provided',
        fabricName: o.fabricDetails?.fabricType,
        currentStage: o.currentStage || 'fabric_received_at_shop',
        estimatedDeliveryDate: o.estimatedDeliveryDate,
        grandTotal: Number(o.grandTotal || 0)
      }));

    const nonTailoredItems = enrichedItems.filter(
      (i: any) => i.item_type !== 'tailored' && !i.tailor_details
    );
    const hasRM = nonTailoredItems.length > 0;
    const hasTailored = enrichedItems.some(
      (i: any) => i.item_type === 'tailored' || Boolean(i.tailor_details)
    );
    const hasAccessories = nonTailoredItems.some((i: any) => i.department === 'accessories');
    const hasClothes = nonTailoredItems.some((i: any) => i.department !== 'accessories');
    const isAccessoriesOnly = hasAccessories && !hasClothes && !hasTailored;
    const isMixed = hasRM && hasTailored;
    const orderType = isMixed
      ? 'combined_order'
      : hasTailored
      ? (enrichedItems.some((i: any) => i.tailor_details?.fabricSource === 'customer_provided') ? 'custom_own_fabric' : 'fabric_and_tailoring')
      : 'ready_made';
    const orderTypeLabelEn = isMixed
      ? hasAccessories && !hasClothes
        ? 'Combined Order (Others + Tailoring)'
        : 'Combined Order (Ready-Made + Tailoring)'
      : orderType === 'fabric_and_tailoring'
      ? 'Shop Fabric + Tailoring'
      : orderType === 'custom_own_fabric'
      ? 'Own Fabric Tailoring'
      : isAccessoriesOnly
      ? 'Others'
      : hasAccessories && hasClothes
      ? 'Clothes & Others'
      : 'Ready-Made Clothing';
    const orderTypeLabelBn = isMixed
      ? hasAccessories && !hasClothes
        ? 'একীভূত অর্ডার (অন্যান্য + টেইলারিং)'
        : 'একীভূত অর্ডার (রেডিমেড + টেইলারিং)'
      : orderType === 'fabric_and_tailoring'
      ? 'দোকানের কাপড় + সেলাই'
      : orderType === 'custom_own_fabric'
      ? 'নিজস্ব কাপড়ে সেলাই'
      : isAccessoriesOnly
      ? 'অন্যান্য'
      : hasAccessories && hasClothes
      ? 'পোশাক ও অন্যান্য'
      : 'রেডিমেড পোশাক';

    const formatItemSummary = (i: any, useBn: boolean) => {
      const baseName = useBn ? (i.product_name_bn || i.product_name_en) : i.product_name_en;
      const sizeLabel =
        i.selected_size && !(i.department === 'accessories' && i.selected_size === 'Standard')
          ? ` (${i.selected_size})`
          : '';
      return `${baseName}${sizeLabel}`;
    };

    const pricingInfo = resolveDeliveryPricing({
      district: ro.district,
      thana: ro.thana,
      area: ro.area,
      freePickupZoneId: (ro as any).free_pickup_zone_id,
      oxygenZoneId: (ro as any).oxygen_zone_id,
      customerLat: (ro as any).customer_lat,
      customerLng: (ro as any).customer_lng,
      orderSubtotal: Number(ro.subtotal || grandTotal),
      settings,
    });
    const deliveryEst = resolveEstimatedDeliveryDays({
      hasTailoredItems: hasTailored,
      isMixedOrder: isMixed,
      deliveryPreference: ro.delivery_preference || 'combined',
      tier: pricingInfo.tier,
      stitchingDays: settings?.standardDays,
    });

    return {
      id: ro.id,
      orderNumber: ro.order_number,
      orderType,
      orderTypeLabelEn,
      orderTypeLabelBn,
      hasAccessories,
      isAccessoriesOnly,
      userId: ro.customer_id || userId,
      customerName: ro.customer_name,
      customerPhone: ro.customer_phone,
      customerEmail: ro.customer_email,
      createdAt: ro.created_at,
      garment: {
        id: enrichedItems[0]?.product_id || (isAccessoriesOnly ? 'accessories' : 'ready-made'),
        nameEn:
          enrichedItems.map((i: any) => formatItemSummary(i, false)).join(', ') ||
          (isAccessoriesOnly ? 'Other Item' : 'Ready-Made Garment'),
        nameBn:
          enrichedItems.map((i: any) => formatItemSummary(i, true)).join(', ') ||
          (isAccessoriesOnly ? 'অন্যান্য আইটেম' : 'রেডিমেড পোশাক'),
        gender: 'men',
        basePrice: grandTotal,
        image:
          enrichedItems[0]?.product_image ||
          (isAccessoriesOnly ? '/images/accessories/wallet.jpg' : '/images/ready-made/panjabi-front.jpg')
      },
      items: enrichedItems,
      deliveryPreference: ro.delivery_preference || 'combined',
      pickupSchedule: ro.pickup_schedule || null,
      childTailoringOrders,
      pickupAddress: {
        fullName: ro.customer_name,
        phone: ro.customer_phone,
        division: ro.district,
        district: ro.district,
        thana: ro.thana || '',
        area: ro.area || ro.district,
        streetAddress: ro.delivery_address
      },
      deliveryUrgency: ro.delivery_method || 'standard',
      deliveryTier: pricingInfo.tier,
      deliveryMode: (ro as any).deliveryMode || (pricingInfo.tier === 'local_zone' ? 'local_rider' : 'nationwide_courier'),
      courierName: (ro as any).courierName || (ro as any).courier_name || '',
      courierTrackingNumber: (ro as any).courierTrackingNumber || (ro as any).tracking_number || (ro as any).trackingNumber || '',
      estimatedDeliveryDate: new Date(new Date(ro.created_at).getTime() + deliveryEst.maxDays * 86400000).toISOString().split('T')[0],
      estimatedDeliveryLabelEn: deliveryEst.labelEn,
      estimatedDeliveryLabelBn: deliveryEst.labelBn,
      deliveryFee: Number(ro.delivery_fee ?? 0),
      doorstepPickupFee: Number(ro.delivery_fee ?? 0),
      discountAmount: Number(ro.discount ?? 0),
      appliedPromoCode: ro.coupon_code || undefined,
      grandTotal,
      paidAmount,
      advancePaid: paidAmount,
      balanceDue: dueAmount,
      dueAmount,
      advanceOption: (ro as any).advance_option || 'full',
      payableAmount: Number((ro as any).payable_amount ?? (dueAmount > 0 ? dueAmount : grandTotal)),
      paymentMethod: ro.payment_method,
      paymentStatus: ro.payment_status,
      currentStage: mapReadyMadeStatusToStage(ro.order_status),
      rawOrderStatus: ro.order_status,
      isReadyMade: true,
      statusHistory: ro.status_history?.map(h => ({
        stage: mapReadyMadeStatusToStage(h.status),
        timestamp: h.timestamp,
        noteEn: h.note,
        noteBn: h.note
      })) || [
        {
          stage: 'fabric_received_at_shop',
          timestamp: ro.created_at,
          noteEn: `Order confirmed (${ro.order_status})`,
          noteBn: `অর্ডার কনফার্ম হয়েছে (${ro.order_status})`
        }
      ]
    };
  });

  // Deduplicate child workshop orders if parent cart order is already in readyMadeOrders
  const rmNumbers = new Set(readyMadeOrders.map(r => r.orderNumber));
  const filteredBespoke = bespokeOrders.filter(bo => !bo.parentCartOrderNumber || !rmNumbers.has(bo.parentCartOrderNumber));

  return [...filteredBespoke, ...readyMadeOrders].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

function getUserSavedAddresses(userId: string) {
  const allAddresses = db.getData().addresses || [];
  return allAddresses.filter(a => a.customer_id === userId);
}

// GET /api/customer/dashboard
customerRouter.get('/dashboard', requireCustomer, (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const userPhone = req.user!.phone;
  const userEmail = req.user!.email;

  // Match orders by userId, phone, or email across both bespoke and ready-made
  const userOrders = getUserAllOrders(userId, userPhone, userEmail);
  const userMeasurements = db.getData().savedMeasurements.filter(m => m.userId === userId);
  const userAddresses = getUserSavedAddresses(userId);
  const userPickups = db.getData().pickups.filter(p => {
    const matchedOrder = userOrders.find(o => o.id === p.orderId || o.orderNumber === p.orderNumber);
    return !!matchedOrder;
  });

  const activeOrders = userOrders.filter(o => o.currentStage !== 'delivered' && o.currentStage !== 'cancelled');
  const deliveredOrders = userOrders.filter(o => o.currentStage === 'delivered');
  const nonCancelledOrders = userOrders.filter(o => o.currentStage !== 'cancelled');
  const totalSpent = nonCancelledOrders.reduce((sum, o) => sum + (o.grandTotal || 0), 0);
  const totalPaid = nonCancelledOrders.reduce((sum, o) => sum + (o.paidAmount || 0), 0);
  const totalDue = nonCancelledOrders.reduce((sum, o) => sum + (o.dueAmount || 0), 0);

  res.json({
    user: {
      id: req.user!.id,
      name: req.user!.name,
      email: req.user!.email,
      phone: req.user!.phone,
      address: req.user!.address,
      city: req.user!.city,
      gender: req.user!.gender
    },
    stats: {
      totalOrders: userOrders.length,
      activeOrders: activeOrders.length,
      activeOrdersCount: activeOrders.length,
      deliveredOrders: deliveredOrders.length,
      deliveredOrdersCount: deliveredOrders.length,
      savedMeasurements: userMeasurements.length,
      savedMeasurementsCount: userMeasurements.length,
      savedAddressesCount: userAddresses.length,
      scheduledPickupsCount: userPickups.filter(p => p.status === 'pending' || p.status === 'scheduled').length,
      totalSpent,
      totalPaid,
      totalDue
    },
    activeOrders,
    recentOrders: userOrders,
    savedMeasurements: userMeasurements,
    measurementProfiles: userMeasurements,
    addresses: userAddresses
  });
});

// GET /api/customer/orders
customerRouter.get('/orders', requireCustomer, (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const userPhone = req.user!.phone;
  const userEmail = req.user!.email;
  const userOrders = getUserAllOrders(userId, userPhone, userEmail);
  res.json({ orders: userOrders });
});

// POST /api/customer/orders - delegates to unified validated tailoring order handler
customerRouter.post('/orders', optionalAuth, handleCreateOrder);

// POST /api/customer/orders/:id/cancel - Customer self-service cancellation (before pickup, cutting, or dispatch)
customerRouter.post('/orders/:id/cancel', requireCustomer, (req: AuthenticatedRequest, res: Response) => {
  const result = executeCustomerOrderCancellation({
    orderIdOrNumber: req.params.id,
    customerUser: req.user,
    reason: req.body?.reason,
  });

  if (!result.ok) {
    return res.status(result.status).json({
      error: result.error,
      errorBn: result.errorBn,
      code: result.code,
    });
  }

  return res.json({
    success: true,
    message: 'Order cancelled successfully',
    order: result.order,
    isReadyMade: result.isReadyMade,
    refundRequired: result.refundRequired,
    refundAmount: result.refundAmount,
  });
});

// GET /api/customer/measurements
customerRouter.get('/measurements', requireCustomer, (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const profiles = db.getData().savedMeasurements.filter(m => m.userId === userId);
  res.json({ profiles });
});

// POST /api/customer/measurements
customerRouter.post('/measurements', requireCustomer, (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const { profileName, personName, gender, garmentId, garmentName, fitPreference, measurements } = req.body;

  if (!profileName || !measurements) {
    return res.status(400).json({ error: 'Profile name and measurement values are required' });
  }

  const sanitizedMeasurements = normalizeMeasurementEntries(measurements);
  if (Object.keys(sanitizedMeasurements).length === 0) {
    return res.status(400).json({ error: 'Please provide at least one valid measurement value' });
  }

  let savedProfile: any = null;
  let deduplicated = false;
  db.mutate(data => {
    if (!Array.isArray(data.savedMeasurements)) data.savedMeasurements = [];
    const resolvedProfileName = String(profileName).trim();
    const resolvedPersonName = String(personName || req.user!.name || 'Customer').trim();
    const resolvedGarmentId = String(garmentId || 'general');
    const resolvedGarmentName = String(garmentName || 'Bespoke Garment').trim();
    const resolvedFit = String(fitPreference || 'regular');

    const existing = findDuplicateMeasurementProfile(data.savedMeasurements, {
      userId,
      phone: req.user!.phone,
      personName: resolvedPersonName,
      profileName: resolvedProfileName,
      garmentId: resolvedGarmentId,
      garmentName: resolvedGarmentName,
      fitPreference: resolvedFit,
      measurements: sanitizedMeasurements,
    });

    if (existing) {
      existing.updatedAt = new Date().toISOString().split('T')[0];
      savedProfile = existing;
      deduplicated = true;
      return;
    }

    savedProfile = {
      id: generateId('prof'),
      userId,
      phone: req.user!.phone || '',
      profileName: resolvedProfileName,
      personName: resolvedPersonName,
      gender: gender || req.user!.gender,
      garmentId: resolvedGarmentId,
      garmentName: resolvedGarmentName,
      fitPreference: resolvedFit,
      measurements: sanitizedMeasurements,
      updatedAt: new Date().toISOString().split('T')[0]
    };

    data.savedMeasurements.unshift(savedProfile);
  });

  res.status(deduplicated ? 200 : 201).json({
    message: deduplicated
      ? 'Identical measurement profile already exists; kept existing record'
      : 'Measurement profile saved',
    profile: savedProfile,
    deduplicated
  });
});

// PUT /api/customer/measurements/:id - Update an existing measurement profile owned by customer
customerRouter.put('/measurements/:id', requireCustomer, (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const profileId = req.params.id;
  const { profileName, personName, gender, garmentName, measurements } = req.body || {};

  const cleanProfileName = typeof profileName === 'string' ? profileName.trim() : '';
  if (!cleanProfileName) {
    return res.status(400).json({
      error: 'Profile name is required.',
      errorBn: 'প্রোফাইলের নাম দেওয়া আবশ্যক।',
    });
  }

  const bounds: Record<string, { min: number; max: number; labelEn: string; labelBn: string }> = {
    chest: { min: 20, max: 70, labelEn: 'Chest', labelBn: 'বুক' },
    length: { min: 15, max: 65, labelEn: 'Length', labelBn: 'ঝুল' },
    shoulder: { min: 10, max: 30, labelEn: 'Shoulder', labelBn: 'কাঁধ' },
    sleeve: { min: 5, max: 40, labelEn: 'Sleeve', labelBn: 'হাতা' },
    waist: { min: 18, max: 70, labelEn: 'Waist', labelBn: 'কোমর' },
    neck: { min: 10, max: 26, labelEn: 'Neck', labelBn: 'কলার' },
  };

  const validatedMeasurements: Record<string, number> = {};
  const inputM = measurements && typeof measurements === 'object' ? measurements : {};
  for (const [key, rule] of Object.entries(bounds)) {
    const raw = (inputM as any)[key];
    const num = Number(raw);
    if (raw === undefined || raw === null || String(raw).trim() === '' || !Number.isFinite(num) || num <= 0) {
      return res.status(400).json({
        error: `${rule.labelEn} measurement must be a positive number (cannot be 0 or empty).`,
        errorBn: `${rule.labelBn}-এর মাপ অবশ্যই ০-এর বেশি সঠিক সংখ্যা হতে হবে।`,
      });
    }
    if (num < rule.min || num > rule.max) {
      return res.status(400).json({
        error: `${rule.labelEn} must be between ${rule.min}" and ${rule.max}".`,
        errorBn: `${rule.labelBn}-এর মাপ ${rule.min}" থেকে ${rule.max}" এর মধ্যে হতে হবে।`,
      });
    }
    validatedMeasurements[key] = Number(num.toFixed(2));
  }

  let updatedProfile: any = null;
  db.mutate(data => {
    const target = (data.savedMeasurements || []).find(
      m => m.id === profileId && m.userId === userId
    );
    if (!target) return;
    target.profileName = cleanProfileName;
    if (typeof personName === 'string' && personName.trim()) {
      target.personName = personName.trim();
    }
    if (gender === 'men' || gender === 'women') {
      target.gender = gender;
    }
    if (typeof garmentName === 'string' && garmentName.trim()) {
      target.garmentName = garmentName.trim();
    }
    target.measurements = {
      ...(target.measurements || {}),
      ...validatedMeasurements,
    };
    target.updatedAt = new Date().toISOString().split('T')[0];
    updatedProfile = target;
  });

  if (!updatedProfile) {
    return res.status(404).json({ error: 'Measurement profile not found.' });
  }

  return res.json({
    message: 'Measurement profile updated',
    profile: updatedProfile,
  });
});

// DELETE /api/customer/measurements/:id
customerRouter.delete('/measurements/:id', requireCustomer, (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const profileId = req.params.id;

  db.mutate(data => {
    data.savedMeasurements = data.savedMeasurements.filter(
      m => !(m.id === profileId && m.userId === userId)
    );
  });

  res.json({ message: 'Measurement profile removed' });
});

// GET /api/customer/addresses - Persistent Saved Addresses in Central DB
customerRouter.get('/addresses', requireCustomer, (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const addresses = getUserSavedAddresses(userId);
  res.json({ addresses });
});

// POST /api/customer/addresses - Save new pickup/delivery address
customerRouter.post('/addresses', requireCustomer, async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const { label, district, thana, area, street, landmark, is_default, lat, lng, formatted_address, pin_quality } = req.body;

  if (!street || !String(street).trim()) {
    return res.status(400).json({ error: 'Street Address is required.' });
  }

  let validatedLat: number | undefined;
  let validatedLng: number | undefined;
  if (lat !== undefined || lng !== undefined) {
    const parsedLat = typeof lat === 'number' ? lat : Number(lat);
    const parsedLng = typeof lng === 'number' ? lng : Number(lng);
    if (!Number.isFinite(parsedLat) || !Number.isFinite(parsedLng) || !isPointInsideBangladesh(parsedLat, parsedLng)) {
      return res.status(400).json({
        error: 'Saved map coordinates must be inside Bangladesh.',
        errorBn: 'সংরক্ষিত ম্যাপ অবস্থান অবশ্যই বাংলাদেশের ভেতরে হতে হবে।',
        code: 'OUTSIDE_BANGLADESH',
      });
    }
    const addrReachability = await verifyPinReachabilityOnServer(parsedLat, parsedLng, {
      ip: extractClientIp(req),
    });
    if (addrReachability.status === 'blocked') {
      return res.status(400).json({
        error: addrReachability.messageEn,
        errorBn: addrReachability.messageBn,
        code: 'UNDELIVERABLE_LOCATION',
        reasonCode: addrReachability.reasonCode,
        zoneNameEn: addrReachability.zoneNameEn,
        zoneNameBn: addrReachability.zoneNameBn,
        roadSnapDistanceMeters: addrReachability.roadSnapDistanceMeters,
        suggestedRoadPoint: addrReachability.suggestedRoadPoint || null,
      });
    }
    validatedLat = Number(parsedLat.toFixed(6));
    validatedLng = Number(parsedLng.toFixed(6));
  }

  const geoCheck = validateDistrictAndThana({
    district: district ? String(district).trim() : '',
    thana: thana ? String(thana).trim() : '',
    configuredZones: db.getData().settings?.freePickupZones,
  });
  if (!geoCheck.ok || !geoCheck.district || !geoCheck.thana) {
    return res.status(400).json({
      error: geoCheck.errorEn || 'Valid District and Thana / Upazila are required.',
      errorBn: geoCheck.errorBn || 'সঠিক জেলা এবং থানা / উপজেলা নির্বাচন আবশ্যক।',
      code: geoCheck.code || 'THANA_REQUIRED',
    });
  }

  const cleanArea = String(area || '').trim() || geoCheck.thana.nameEn;
  const cleanFormattedAddress =
    typeof formatted_address === 'string' && formatted_address.trim()
      ? formatted_address.trim().slice(0, 400)
      : undefined;

  const newAddr = {
    id: generateId('addr'),
    customer_id: userId,
    label: (label || 'Home').trim(),
    district: geoCheck.district.nameEn,
    thana: geoCheck.thana.nameEn,
    thana_id: geoCheck.thana.id,
    area: cleanArea,
    street: String(street).trim(),
    landmark: (landmark || '').trim() || null,
    is_default: Boolean(is_default),
    ...(validatedLat !== undefined && validatedLng !== undefined
      ? {
          lat: validatedLat,
          lng: validatedLng,
          ...(cleanFormattedAddress ? { formatted_address: cleanFormattedAddress } : {}),
          pin_quality: sanitizePinQuality(pin_quality),
        }
      : {}),
    created_at: new Date().toISOString()
  };

  db.mutate(data => {
    if (!data.addresses) data.addresses = [];
    if (newAddr.is_default) {
      data.addresses.forEach(a => {
        if (a.customer_id === userId) a.is_default = false;
      });
    }
    data.addresses.unshift(newAddr);
  });

  res.status(201).json({
    message: 'Address saved successfully',
    address: newAddr,
    addresses: db.getData().addresses.filter(a => a.customer_id === userId)
  });
});

// PUT /api/customer/addresses/:id - Update an existing saved address (including optional map pin)
customerRouter.put('/addresses/:id', requireCustomer, async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const addrId = req.params.id;
  const { label, district, thana, area, street, landmark, is_default, lat, lng, formatted_address, pin_quality } = req.body || {};

  if (!street || !String(street).trim()) {
    return res.status(400).json({ error: 'Street Address is required.' });
  }

  const existing = (db.getData().addresses || []).find(
    a => a.id === addrId && a.customer_id === userId
  );
  if (!existing) {
    return res.status(404).json({ error: 'Saved address not found.' });
  }

  let validatedLat: number | undefined;
  let validatedLng: number | undefined;
  if (lat !== undefined || lng !== undefined) {
    const parsedLat = typeof lat === 'number' ? lat : Number(lat);
    const parsedLng = typeof lng === 'number' ? lng : Number(lng);
    if (!Number.isFinite(parsedLat) || !Number.isFinite(parsedLng) || !isPointInsideBangladesh(parsedLat, parsedLng)) {
      return res.status(400).json({
        error: 'Saved map coordinates must be inside Bangladesh.',
        errorBn: 'সংরক্ষিত ম্যাপ অবস্থান অবশ্যই বাংলাদেশের ভেতরে হতে হবে।',
        code: 'OUTSIDE_BANGLADESH',
      });
    }
    const addrReachability = await verifyPinReachabilityOnServer(parsedLat, parsedLng, {
      ip: extractClientIp(req),
    });
    if (addrReachability.status === 'blocked') {
      return res.status(400).json({
        error: addrReachability.messageEn,
        errorBn: addrReachability.messageBn,
        code: 'UNDELIVERABLE_LOCATION',
        reasonCode: addrReachability.reasonCode,
        zoneNameEn: addrReachability.zoneNameEn,
        zoneNameBn: addrReachability.zoneNameBn,
      });
    }
    validatedLat = Number(parsedLat.toFixed(6));
    validatedLng = Number(parsedLng.toFixed(6));
  }

  const geoCheck = validateDistrictAndThana({
    district: district ? String(district).trim() : '',
    thana: thana ? String(thana).trim() : '',
    configuredZones: db.getData().settings?.freePickupZones,
  });
  if (!geoCheck.ok || !geoCheck.district || !geoCheck.thana) {
    return res.status(400).json({
      error: geoCheck.errorEn || 'Valid District and Thana / Upazila are required.',
      errorBn: geoCheck.errorBn || 'সঠিক জেলা এবং থানা / উপজেলা নির্বাচন আবশ্যক।',
      code: geoCheck.code || 'THANA_REQUIRED',
    });
  }

  const cleanArea = String(area || '').trim() || geoCheck.thana.nameEn;
  const cleanFormattedAddress =
    typeof formatted_address === 'string' && formatted_address.trim()
      ? formatted_address.trim().slice(0, 400)
      : undefined;

  let updatedAddr: any = null;
  db.mutate(data => {
    if (!data.addresses) data.addresses = [];
    const target = data.addresses.find(a => a.id === addrId && a.customer_id === userId);
    if (!target) return;
    if (Boolean(is_default)) {
      data.addresses.forEach(a => {
        if (a.customer_id === userId) a.is_default = false;
      });
      target.is_default = true;
    }
    target.label = (label || target.label || 'Home').trim();
    target.district = geoCheck.district!.nameEn;
    target.thana = geoCheck.thana!.nameEn;
    (target as any).thana_id = geoCheck.thana!.id;
    target.area = cleanArea;
    target.street = String(street).trim();
    target.landmark = (landmark || '').trim() || null;
    if (validatedLat !== undefined && validatedLng !== undefined) {
      target.lat = validatedLat;
      target.lng = validatedLng;
      if (cleanFormattedAddress) target.formatted_address = cleanFormattedAddress;
      target.pin_quality = sanitizePinQuality(pin_quality);
    }
    (target as any).updated_at = new Date().toISOString();
    updatedAddr = target;
  });

  return res.json({
    message: 'Address updated successfully',
    address: updatedAddr,
    addresses: db.getData().addresses.filter(a => a.customer_id === userId),
  });
});

// PUT /api/customer/addresses/:id/default - Mark address as default
customerRouter.put('/addresses/:id/default', requireCustomer, (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const addrId = req.params.id;

  db.mutate(data => {
    if (!data.addresses) data.addresses = [];
    data.addresses.forEach(a => {
      if (a.customer_id === userId) {
        a.is_default = a.id === addrId;
      }
    });
  });

  res.json({
    message: 'Default address updated',
    addresses: db.getData().addresses.filter(a => a.customer_id === userId)
  });
});

// DELETE /api/customer/addresses/:id - Remove saved address
customerRouter.delete('/addresses/:id', requireCustomer, (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const addrId = req.params.id;

  db.mutate(data => {
    if (!data.addresses) data.addresses = [];
    data.addresses = data.addresses.filter(a => !(a.id === addrId && a.customer_id === userId));
  });

  res.json({
    message: 'Address removed',
    addresses: db.getData().addresses.filter(a => a.customer_id === userId)
  });
});

// GET /api/customer/profile
customerRouter.get('/profile', requireCustomer, (req: AuthenticatedRequest, res: Response) => {
  const { password: _, ...safeUser } = req.user!;
  res.json({ profile: safeUser });
});

// GET /api/customer/inquiries - Inquiries submitted by the signed-in customer
customerRouter.get('/inquiries', requireCustomer, (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const uEmail = (user.email || '').trim().toLowerCase();
  const uPhoneDigits = normalizeCustomerPhoneDigits(user.phone || '');
  const list = (db.getData().contactInquiries || [])
    .filter((inq: any) => {
      if (inq.userId && inq.userId === user.id) return true;
      if (uEmail && inq.email && String(inq.email).trim().toLowerCase() === uEmail) return true;
      if (uPhoneDigits && inq.phone && normalizeCustomerPhoneDigits(String(inq.phone)) === uPhoneDigits) return true;
      return false;
    })
    .map((inq: any) => ({
      id: inq.id,
      ticketNumber: inq.ticketNumber || inq.id,
      subject: inq.subject || '',
      message: inq.message || '',
      status: inq.status || 'new',
      adminReply: inq.adminReply || inq.reply || undefined,
      createdAt: inq.createdAt,
      updatedAt: inq.updatedAt,
    }));
  return res.json({ inquiries: list });
});

// PUT /api/customer/profile
customerRouter.put('/profile', requireCustomer, (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const { name, email, phone, address, city, gender, password, notificationPreferences } = req.body || {};

  const allUsers = db.getData().users;
  let validatedEmail: string | undefined;
  if (typeof email === 'string') {
    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail || !CUSTOMER_EMAIL_REGEX.test(normalizedEmail)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    if (isReservedStaffEmail(normalizedEmail)) {
      return res.status(400).json({ error: 'Please use a personal customer email address.' });
    }
    const duplicateEmail = allUsers.find(
      (u) => u.id !== userId && u.email.toLowerCase() === normalizedEmail
    );
    if (duplicateEmail) {
      return res.status(409).json({ error: 'This email address is already registered to another account.' });
    }
    validatedEmail = normalizedEmail;
  }

  let validatedPhone: string | undefined;
  if (typeof phone === 'string') {
    const trimmedPhone = phone.trim();
    if (trimmedPhone) {
      const digits = normalizeCustomerPhoneDigits(trimmedPhone);
      if (!CUSTOMER_BD_MOBILE_REGEX.test(digits)) {
        return res.status(400).json({
          error: 'Please enter a valid 11-digit Bangladeshi mobile number (013–019).',
        });
      }
      const duplicatePhone = allUsers.find(
        (u) => u.id !== userId && normalizeCustomerPhoneDigits(u.phone || '') === digits
      );
      if (duplicatePhone) {
        return res.status(409).json({
          error: 'This mobile number is already linked to another account.',
        });
      }
      validatedPhone = formatCustomerBdPhone(trimmedPhone);
    } else {
      validatedPhone = '';
    }
  }

  if (typeof name === 'string' && name.trim().length > 0 && name.trim().length < 2) {
    return res.status(400).json({ error: 'Full name must be at least 2 characters long.' });
  }

  let updatedUser: any;

  db.mutate(data => {
    const user = data.users.find(u => u.id === userId);
    if (user) {
      if (typeof name === 'string' && name.trim().length >= 2) user.name = name.trim();
      if (validatedEmail !== undefined) user.email = validatedEmail;
      if (validatedPhone !== undefined) user.phone = validatedPhone;
      if (address !== undefined) user.address = String(address).trim();
      if (typeof city === 'string' && city.trim()) user.city = city.trim();
      if (gender === 'men' || gender === 'women') user.gender = gender;
      if (notificationPreferences && typeof notificationPreferences === 'object') {
        (user as any).notificationPreferences = {
          orderUpdatesSms: notificationPreferences.orderUpdatesSms !== false,
          orderUpdatesEmail: notificationPreferences.orderUpdatesEmail !== false,
          promoOffers: Boolean(notificationPreferences.promoOffers),
        };
      }
      if (password && String(password).length >= 6) user.password = hashPassword(String(password));
      updatedUser = user;
    }
  });

  if (!updatedUser) {
    return res.status(404).json({ error: 'User not found' });
  }

  const { password: _, ...safeUser } = updatedUser;
  res.json({
    message: 'Profile updated successfully',
    profile: safeUser
  });
});
