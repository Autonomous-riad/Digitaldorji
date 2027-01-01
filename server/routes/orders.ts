import { Router, Request, Response } from 'express';
import { db, RelationalOrder } from '../db';
import { optionalAuth, AuthenticatedRequest } from '../auth';
import {
  phonesMatchStrict,
  normalizePhoneDigits,
  generateId,
  generateOpaqueTrackingToken,
  signOrderTrackToken,
  verifyOrderTrackToken,
  validatePickupDateNotPast,
} from '../lib/security';
import {
  issueSecurityChallenge,
  verifySecurityChallenge,
  isHoneypotTriggered,
  checkFailureGuard,
  recordFailureGuard,
  clearFailureGuard,
  getClientIp,
} from '../lib/securityChallenge';
import { resolveCanonicalOrderState } from '../lib/orderIntegrity';
import {
  evaluateStoreFreeZone,
  evaluateAdminServiceArea,
  resolveConfiguredFreePickupZones,
  findMatchingFreePickupZone,
  findMatchingConfiguredZone,
  isChattogramDistrictValue,
  resolveDeliveryPricing,
  resolveEstimatedDeliveryDays
} from '../../src/utils/geoDistance';
import {
  isPointInsideBangladesh,
  validateDistrictAndThana,
  getCoordinatesForBangladeshSelection,
} from '../../src/utils/bangladeshGeoResolver';
import { evaluateCodEligibility } from '../../src/utils/codEligibility';
import { evaluateAreaServiceability } from '../../src/utils/areaAvailability';
import { sanitizePinQuality } from '../../src/utils/pinReachability';
import { isMapsFallbackActiveForRequest, extractClientIp } from '../lib/mapsQuota';
import { verifyPinReachabilityOnServer } from './maps';
import { calculateDirectShopFabricAdvance } from '../../src/utils/shopFabricAdvance';
import { renderSmsTemplate } from '../lib/smsTemplates';
import { executeCustomerOrderCancellation } from '../lib/orderCancellation';
import { mapReadyMadeStatusToStage } from '../../src/utils/orderStageMeta';
import { buildFabricCostSnapshot, stripPublicOrderCosts } from '../lib/costAccounting';

export const ordersRouter = Router();

function sanitizeFormattedAddress(value: unknown, fallbackParts: Array<string | undefined>): string {
  if (typeof value === 'string' && value.trim().length > 0) {
    return value.trim().slice(0, 400);
  }
  return fallbackParts
    .map(p => (typeof p === 'string' ? p.trim() : ''))
    .filter(Boolean)
    .join(', ')
    .slice(0, 400);
}

function sanitizeRouteSummary(raw: any) {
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
    calculatedAt: typeof raw.calculatedAt === 'string' ? raw.calculatedAt : new Date().toISOString(),
    travelMode: 'DRIVING' as const,
  };
}

function sanitizeCoordinate(value: unknown, min: number, max: number): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
  if (value < min || value > max) return undefined;
  return Number(value.toFixed(6));
}

function normalizeServerBDPhone(raw: unknown): string {
  const bnDigits = '০১২৩৪৫৬৭৮৯';
  const ascii = String(raw || '').replace(/[০-৯]/g, (ch) => String(bnDigits.indexOf(ch)));
  let digits = ascii.replace(/\D/g, '');
  if (digits.startsWith('880') && digits.length === 13) {
    digits = digits.slice(2);
  } else if (digits.startsWith('88') && digits.length === 13) {
    digits = digits.slice(2);
  }
  return digits;
}

/**
 * POST /api/orders (and shared handler for POST /api/customer/orders)
 * Allows guest checkout OR authenticated customer order placement with full
 * pickup-radius validation, dual-address delivery fee computation, and inventory sync.
 */
export async function handleCreateOrder(req: AuthenticatedRequest, res: Response) {
  const orderData = req.body;

  if (!orderData) {
    return res.status(400).json({ error: 'Order payload is required' });
  }

  // Validate required customer contact info
  const fullName = String(orderData.pickupAddress?.fullName || orderData.customerName || '').trim();
  const rawPhone = orderData.pickupAddress?.phone || orderData.customerPhone;
  const phone = normalizeServerBDPhone(rawPhone);
  const rawDistrictInput = String(orderData.pickupAddress?.district || '').trim();
  const rawThanaInput = String(orderData.pickupAddress?.thana || '').trim();
  const streetAddress = orderData.pickupAddress?.streetAddress;

  if (!fullName || !rawPhone) {
    return res.status(400).json({
      error: 'Customer name and phone number are required for order placement.'
    });
  }

  if (!/^01[3-9]\d{8}$/.test(phone)) {
    return res.status(400).json({
      error: 'Please enter a valid 11-digit Bangladeshi mobile number (01XXXXXXXXX).',
      errorBn: 'অনুগ্রহ করে সঠিক ১১ সংখ্যার বাংলাদেশি মোবাইল নম্বর দিন (01XXXXXXXXX)।',
      code: 'INVALID_PHONE',
    });
  }

  if (!streetAddress) {
    return res.status(400).json({
      error: 'Complete street address is required for delivery/pickup.'
    });
  }

  if (!orderData.garment) {
    return res.status(400).json({
      error: 'Garment specifications are required.'
    });
  }

  const isShopFabric = orderData.fabricDetails?.fabricSource === 'shop_fabric';
  const orderType = isShopFabric ? 'fabric_and_tailoring' : 'custom_own_fabric';
  const settings = db.getData().settings;

  // Strictly validate primary address District & Thana against Bangladesh's 64-district catalog
  const primaryGeoCheck = validateDistrictAndThana({
    district: rawDistrictInput,
    thana: rawThanaInput,
    localZoneId:
      orderData.pickupAddress?.freePickupZoneId ||
      orderData.pickupAddress?.oxygenZoneId ||
      undefined,
    configuredZones: settings.freePickupZones,
  });
  if (!primaryGeoCheck.ok || !primaryGeoCheck.district || !primaryGeoCheck.thana) {
    return res.status(400).json({
      error: primaryGeoCheck.errorEn || 'Valid District and Thana / Upazila are required.',
      errorBn: primaryGeoCheck.errorBn || 'সঠিক জেলা এবং থানা / উপজেলা নির্বাচন আবশ্যক।',
      code: primaryGeoCheck.code || 'THANA_REQUIRED',
    });
  }

  const division = orderData.pickupAddress?.division || primaryGeoCheck.district.divisionEn;
  const district = primaryGeoCheck.district.id;
  const thana = primaryGeoCheck.thana.id;
  const area = orderData.pickupAddress?.area || primaryGeoCheck.thana.nameEn || streetAddress || '';

  const isSampleRunnerPickup =
    orderData.measurementMethod === 'reference_sample' &&
    orderData.referenceClothDetails?.pickupMode !== 'photo_only' &&
    !orderData.referenceClothDetails?.usePhotoAndDimensionsOnly;

  const isSampleDefaultDelivery =
    isSampleRunnerPickup &&
    orderData.deliverySameAsPickup !== false &&
    orderData.referenceClothDetails?.useAsDefaultDelivery !== false;

  const needsPickup = !isShopFabric || isSampleRunnerPickup;
  const deliverySameAsPickup =
    needsPickup && orderData.deliverySameAsPickup === false ? false : true;

  const samplePickupAddr = orderData.referenceClothDetails?.samplePickupAddress;
  const effectiveDeliveryInput =
    !deliverySameAsPickup && orderData.deliveryAddress
      ? orderData.deliveryAddress
      : orderData.pickupAddress;

  // Validate separate delivery address District & Thana when delivery differs from pickup
  let separateDeliveryGeo: { districtId: string; divisionEn: string; thanaId: string; thanaNameEn: string } | null = null;
  if (!deliverySameAsPickup && orderData.deliveryAddress) {
    const delivGeoCheck = validateDistrictAndThana({
      district: String(orderData.deliveryAddress.district || '').trim(),
      thana: String(orderData.deliveryAddress.thana || '').trim(),
      localZoneId:
        orderData.deliveryAddress.freePickupZoneId ||
        orderData.deliveryAddress.oxygenZoneId ||
        undefined,
      configuredZones: settings.freePickupZones,
    });
    if (!delivGeoCheck.ok || !delivGeoCheck.district || !delivGeoCheck.thana) {
      return res.status(400).json({
        error: delivGeoCheck.errorEn || 'Valid Delivery District and Thana / Upazila are required.',
        errorBn: delivGeoCheck.errorBn || 'সঠিক ডেলিভারি জেলা এবং থানা / উপজেলা নির্বাচন আবশ্যক।',
        code: delivGeoCheck.code || 'THANA_REQUIRED',
      });
    }
    separateDeliveryGeo = {
      districtId: delivGeoCheck.district.id,
      divisionEn: delivGeoCheck.district.divisionEn,
      thanaId: delivGeoCheck.thana.id,
      thanaNameEn: delivGeoCheck.thana.nameEn,
    };
  }

  const matchedConfiguredDeliveryZone = findMatchingConfiguredZone(settings.freePickupZones, {
    freePickupZoneId: effectiveDeliveryInput?.freePickupZoneId,
    selectedPickupZoneId: isSampleDefaultDelivery ? orderData.referenceClothDetails?.selectedPickupZoneId : undefined,
    oxygenZoneId: effectiveDeliveryInput?.oxygenZoneId,
    district: effectiveDeliveryInput?.district,
    thana: effectiveDeliveryInput?.thana || thana,
    area: effectiveDeliveryInput?.area || area,
  });

  const matchedConfiguredPickupZone = findMatchingConfiguredZone(settings.freePickupZones, {
    freePickupZoneId: orderData.pickupAddress?.freePickupZoneId,
    selectedPickupZoneId: isSampleRunnerPickup ? orderData.referenceClothDetails?.selectedPickupZoneId : undefined,
    oxygenZoneId: orderData.pickupAddress?.oxygenZoneId,
    district: orderData.pickupAddress?.district,
    thana,
    area,
  });

  const matchedSamplePickupFreeZone = isSampleRunnerPickup
    ? findMatchingFreePickupZone(settings.freePickupZones, {
        freePickupZoneId:
          samplePickupAddr?.freePickupZoneId || orderData.pickupAddress?.freePickupZoneId,
        selectedPickupZoneId: orderData.referenceClothDetails?.selectedPickupZoneId,
        oxygenZoneId: orderData.pickupAddress?.oxygenZoneId,
        district: samplePickupAddr?.district || orderData.pickupAddress?.district,
        thana: samplePickupAddr?.thana || thana,
        area: samplePickupAddr?.area || area,
      })
    : undefined;

  const samplePinLat =
    typeof samplePickupAddr?.customerLat === 'number'
      ? samplePickupAddr.customerLat
      : orderData.pickupAddress?.customerLat;
  const samplePinLng =
    typeof samplePickupAddr?.customerLng === 'number'
      ? samplePickupAddr.customerLng
      : orderData.pickupAddress?.customerLng;

  const enabledAdminZones = resolveConfiguredFreePickupZones(settings.freePickupZones).filter(
    (z) => z.enabled !== false
  );

  // Server-verified daily map quota fallback: only allow missing map pins when daily quota fallback is genuinely active
  const mapFallbackRequested = Boolean(
    orderData.mapFallbackAccepted ||
      orderData.map_fallback_accepted ||
      orderData.pickupAddress?.mapFallbackAccepted ||
      orderData.deliveryAddress?.mapFallbackAccepted
  );
  const mapFallbackVerified = Boolean(
    mapFallbackRequested && isMapsFallbackActiveForRequest(req, settings)
  );
  let fallbackUsedForOrder = false;

  const suppliedPickupLat = sanitizeCoordinate(orderData.pickupAddress?.customerLat, -90, 90);
  const suppliedPickupLng = sanitizeCoordinate(orderData.pickupAddress?.customerLng, -180, 180);
  let rawPickupLat = suppliedPickupLat;
  let rawPickupLng = suppliedPickupLng;

  if ((rawPickupLat === undefined || rawPickupLng === undefined) && mapFallbackVerified) {
    const derivedPickupCoords =
      typeof matchedConfiguredPickupZone?.lat === 'number' &&
      typeof matchedConfiguredPickupZone?.lng === 'number'
        ? { lat: matchedConfiguredPickupZone.lat, lng: matchedConfiguredPickupZone.lng }
        : getCoordinatesForBangladeshSelection({
            division,
            district,
            thana,
            freePickupZoneId: matchedConfiguredPickupZone?.id,
            configuredZones: settings.freePickupZones,
          }) || {
            lat: typeof settings.shopLat === 'number' ? settings.shopLat : 22.3918,
            lng: typeof settings.shopLng === 'number' ? settings.shopLng : 91.8215,
          };
    rawPickupLat = Number(derivedPickupCoords.lat.toFixed(6));
    rawPickupLng = Number(derivedPickupCoords.lng.toFixed(6));
    fallbackUsedForOrder = true;
  }

  const suppliedDeliveryLat = sanitizeCoordinate(effectiveDeliveryInput?.customerLat, -90, 90);
  const suppliedDeliveryLng = sanitizeCoordinate(effectiveDeliveryInput?.customerLng, -180, 180);
  let rawDeliveryLat = deliverySameAsPickup ? rawPickupLat : suppliedDeliveryLat;
  let rawDeliveryLng = deliverySameAsPickup ? rawPickupLng : suppliedDeliveryLng;

  if ((rawDeliveryLat === undefined || rawDeliveryLng === undefined) && mapFallbackVerified) {
    const derivedDeliveryCoords =
      typeof matchedConfiguredDeliveryZone?.lat === 'number' &&
      typeof matchedConfiguredDeliveryZone?.lng === 'number'
        ? { lat: matchedConfiguredDeliveryZone.lat, lng: matchedConfiguredDeliveryZone.lng }
        : getCoordinatesForBangladeshSelection({
            division: separateDeliveryGeo?.divisionEn || effectiveDeliveryInput?.division || division,
            district: separateDeliveryGeo?.districtId || effectiveDeliveryInput?.district || district,
            thana: separateDeliveryGeo?.thanaId || effectiveDeliveryInput?.thana || thana,
            freePickupZoneId: matchedConfiguredDeliveryZone?.id,
            configuredZones: settings.freePickupZones,
          }) || {
            lat: typeof settings.shopLat === 'number' ? settings.shopLat : 22.3918,
            lng: typeof settings.shopLng === 'number' ? settings.shopLng : 91.8215,
          };
    rawDeliveryLat = Number(derivedDeliveryCoords.lat.toFixed(6));
    rawDeliveryLng = Number(derivedDeliveryCoords.lng.toFixed(6));
    fallbackUsedForOrder = true;
  }

  const effectiveSampleLat =
    typeof samplePinLat === 'number' ? samplePinLat : rawPickupLat;
  const effectiveSampleLng =
    typeof samplePinLng === 'number' ? samplePinLng : rawPickupLng;

  const sampleMapEval = evaluateAdminServiceArea(
    effectiveSampleLat,
    effectiveSampleLng,
    settings.shopLat,
    settings.shopLng,
    settings.pickupServiceRadiusKm,
    enabledAdminZones
  );

  const pickupMapEval = evaluateAdminServiceArea(
    rawPickupLat,
    rawPickupLng,
    settings.shopLat,
    settings.shopLng,
    settings.pickupServiceRadiusKm,
    enabledAdminZones
  );

  const deliveryMapEval = evaluateAdminServiceArea(
    rawDeliveryLat,
    rawDeliveryLng,
    settings.shopLat,
    settings.shopLng,
    settings.pickupServiceRadiusKm,
    enabledAdminZones
  );

  // Strict Bangladesh-only service guard for any supplied map pin coordinates
  if (
    rawPickupLat !== undefined &&
    rawPickupLng !== undefined &&
    !isPointInsideBangladesh(rawPickupLat, rawPickupLng)
  ) {
    return res.status(400).json({
      error: 'Delivery is only available within Bangladesh. Please pin a location inside Bangladesh.',
      errorBn: 'ডেলিভারি শুধুমাত্র বাংলাদেশের ভেতরে প্রযোজ্য। অনুগ্রহ করে বাংলাদেশের ভেতরের একটি অবস্থান পিন করুন।',
      code: 'OUTSIDE_BANGLADESH',
    });
  }
  const clientIp = extractClientIp(req);
  if (rawPickupLat !== undefined && rawPickupLng !== undefined) {
    const pickupReachability = await verifyPinReachabilityOnServer(rawPickupLat, rawPickupLng, {
      ip: clientIp,
    });
    if (pickupReachability.status === 'blocked') {
      return res.status(400).json({
        error: pickupReachability.messageEn,
        errorBn: pickupReachability.messageBn,
        code: 'UNDELIVERABLE_LOCATION',
        reasonCode: pickupReachability.reasonCode,
        zoneNameEn: pickupReachability.zoneNameEn,
        zoneNameBn: pickupReachability.zoneNameBn,
        roadSnapDistanceMeters: pickupReachability.roadSnapDistanceMeters,
        suggestedRoadPoint: pickupReachability.suggestedRoadPoint || null,
      });
    }
  }

  if (
    rawDeliveryLat !== undefined &&
    rawDeliveryLng !== undefined &&
    !isPointInsideBangladesh(rawDeliveryLat, rawDeliveryLng)
  ) {
    return res.status(400).json({
      error: 'Delivery is only available within Bangladesh. Please pin a location inside Bangladesh.',
      errorBn: 'ডেলিভারি শুধুমাত্র বাংলাদেশের ভেতরে প্রযোজ্য। অনুগ্রহ করে বাংলাদেশের ভেতরের একটি অবস্থান পিন করুন।',
      code: 'OUTSIDE_BANGLADESH',
    });
  }
  if (rawDeliveryLat !== undefined && rawDeliveryLng !== undefined) {
    const deliveryReachability = await verifyPinReachabilityOnServer(rawDeliveryLat, rawDeliveryLng, {
      ip: clientIp,
    });
    if (deliveryReachability.status === 'blocked') {
      return res.status(400).json({
        error: deliveryReachability.messageEn,
        errorBn: deliveryReachability.messageBn,
        code: 'UNDELIVERABLE_LOCATION',
        reasonCode: deliveryReachability.reasonCode,
        zoneNameEn: deliveryReachability.zoneNameEn,
        zoneNameBn: deliveryReachability.zoneNameBn,
        roadSnapDistanceMeters: deliveryReachability.roadSnapDistanceMeters,
        suggestedRoadPoint: deliveryReachability.suggestedRoadPoint || null,
      });
    }
  }

  // Enforce Admin disabled service areas (Districts, Thanas/Upazilas, Local Zones)
  const pickupAvailability = evaluateAreaServiceability(
    {
      district: orderData.pickupAddress?.district,
      thana: orderData.pickupAddress?.thana,
      area: orderData.pickupAddress?.area,
      localZoneId: orderData.pickupAddress?.freePickupZoneId || orderData.pickupAddress?.oxygenZoneId,
      lat: rawPickupLat,
      lng: rawPickupLng,
    },
    settings
  );
  if (!pickupAvailability.allowed) {
    return res.status(400).json({
      error: pickupAvailability.messageEn,
      errorBn: pickupAvailability.messageBn,
      code: 'AREA_SERVICE_DISABLED',
      reasonType: pickupAvailability.reasonType,
      blockedAreaEn: pickupAvailability.areaLabelEn,
      blockedAreaBn: pickupAvailability.areaLabelBn,
    });
  }

  const deliveryAvailability = evaluateAreaServiceability(
    {
      district: effectiveDeliveryInput?.district,
      thana: effectiveDeliveryInput?.thana,
      area: effectiveDeliveryInput?.area,
      localZoneId: effectiveDeliveryInput?.freePickupZoneId || effectiveDeliveryInput?.oxygenZoneId,
      lat: rawDeliveryLat,
      lng: rawDeliveryLng,
    },
    settings
  );
  if (!deliveryAvailability.allowed) {
    return res.status(400).json({
      error: deliveryAvailability.messageEn,
      errorBn: deliveryAvailability.messageBn,
      code: 'AREA_SERVICE_DISABLED',
      reasonType: deliveryAvailability.reasonType,
      blockedAreaEn: deliveryAvailability.areaLabelEn,
      blockedAreaBn: deliveryAvailability.areaLabelBn,
    });
  }

  if (isSampleRunnerPickup) {
    const sampleAddr = orderData.referenceClothDetails?.samplePickupAddress;
    const rawSampleLat = sanitizeCoordinate(sampleAddr?.customerLat, -90, 90);
    const rawSampleLng = sanitizeCoordinate(sampleAddr?.customerLng, -180, 180);
    const sampleAvailability = evaluateAreaServiceability(
      {
        district: sampleAddr?.district || orderData.pickupAddress?.district,
        thana: sampleAddr?.thana || orderData.pickupAddress?.thana,
        area: sampleAddr?.area || orderData.pickupAddress?.area,
        localZoneId:
          sampleAddr?.freePickupZoneId ||
          orderData.referenceClothDetails?.selectedPickupZoneId ||
          orderData.pickupAddress?.freePickupZoneId,
        lat: rawSampleLat,
        lng: rawSampleLng,
      },
      settings
    );
    if (!sampleAvailability.allowed) {
      return res.status(400).json({
        error: sampleAvailability.messageEn,
        errorBn: sampleAvailability.messageBn,
        code: 'AREA_SERVICE_DISABLED',
        reasonType: sampleAvailability.reasonType,
        blockedAreaEn: sampleAvailability.areaLabelEn,
        blockedAreaBn: sampleAvailability.areaLabelBn,
      });
    }
  }

  // Enforce Admin district-level Cash on Delivery (COD) availability
  const requestedPaymentMethod = String(orderData.paymentMethod || 'cod').toLowerCase();
  if (requestedPaymentMethod === 'cod') {
    const effectiveDeliveryDistrict =
      effectiveDeliveryInput?.district ||
      orderData.deliveryAddress?.district ||
      orderData.pickupAddress?.district;
    const codCheck = evaluateCodEligibility(effectiveDeliveryDistrict, settings.codAllowedDistricts);
    if (!codCheck.allowed) {
      return res.status(400).json({
        error: codCheck.messageEn,
        errorBn: codCheck.messageBn,
        code: 'COD_NOT_AVAILABLE_FOR_DISTRICT',
        district: codCheck.districtNameEn,
      });
    }
  }

  const samplePickupBlocked =
    isSampleRunnerPickup &&
    (sampleMapEval.hasCoordinates
      ? !sampleMapEval.isInsideFreeZone
      : !matchedSamplePickupFreeZone);

  if (samplePickupBlocked) {
    return res.status(400).json({
      error: `Sample pickup is strictly limited to within ${sampleMapEval.radiusKm.toFixed(1)} km of our store free zone. Please pin an address inside the green free circle or switch to manual measurements.`,
      errorBn: `স্যাম্পল পিকআপ শুধুমাত্র আমাদের স্টোরের ${sampleMapEval.radiusKm.toFixed(1)} কি.মি. ফ্রি জোনের ভেতরে প্রযোজ্য। অনুগ্রহ করে সবুজ বৃত্তের ভেতরে অবস্থান পিন করুন অথবা ম্যানুয়াল মাপ বেছে নিন।`,
      code: 'FREE_ZONE_REQUIRED_FOR_SAMPLE_PICKUP',
      distanceKm: sampleMapEval.distanceKm,
      maxRadiusKm: sampleMapEval.radiusKm,
    });
  }

  // Enforce Admin-Customized Service Area strictly on Stitch-only (custom_own_fabric) orders:
  // 1) Mandatory Pickup pin inside admin service area
  // 2) If deliverySameAsPickup === false, mandatory Delivery pin inside admin service area
  let calculatedDistanceKm: number | undefined =
    pickupMapEval.distanceKm ??
    matchedConfiguredPickupZone?.approxDistanceKm ??
    orderData.pickupAddress?.distanceFromShopKm;

  if (orderType === 'custom_own_fabric') {
    if (!pickupMapEval.hasCoordinates) {
      return res.status(400).json({
        error: `Please pin your pickup location inside our ${pickupMapEval.radiusKm.toFixed(1)} km admin service area on the map.`,
        errorBn: `অনুগ্রহ করে ম্যাপে আমাদের ${pickupMapEval.radiusKm.toFixed(1)} কি.মি. সার্ভিস এরিয়ার ভেতরে আপনার পিকআপ অবস্থান পিন করুন।`,
        code: 'PICKUP_PIN_REQUIRED',
        maxRadiusKm: pickupMapEval.radiusKm,
      });
    }
    if (!pickupMapEval.isInsideFreeZone) {
      return res.status(400).json({
        error: `Your pinned pickup location is ${pickupMapEval.distanceKm?.toFixed(2)} km from our store, which exceeds our ${pickupMapEval.radiusKm.toFixed(1)} km pickup radius. Please choose Website Fabric + Tailoring for courier delivery.`,
        errorBn: `আপনার পিন করা পিকআপ অবস্থান আমাদের স্টোর থেকে ${pickupMapEval.distanceKm?.toFixed(2)} কি.মি. দূরে, যা আমাদের ${pickupMapEval.radiusKm.toFixed(1)} কি.মি. পিকআপ সীমার বাইরে। কুরিয়ার ডেলিভারির জন্য ওয়েবসাইটের ফেব্রিক + টেইলারিং বেছে নিন।`,
        code: 'OUTSIDE_SERVICE_RADIUS',
        distanceKm: pickupMapEval.distanceKm,
        maxRadiusKm: pickupMapEval.radiusKm,
      });
    }

    if (!deliverySameAsPickup) {
      if (!deliveryMapEval.hasCoordinates) {
        return res.status(400).json({
          error: `Please pin your delivery location inside our ${deliveryMapEval.radiusKm.toFixed(1)} km admin service area on the map, or select "Same as Pickup".`,
          errorBn: `অনুগ্রহ করে ম্যাপে আমাদের ${deliveryMapEval.radiusKm.toFixed(1)} কি.মি. সার্ভিস এরিয়ার ভেতরে ডেলিভারি অবস্থান পিন করুন অথবা "পিকআপের মতোই একই" নির্বাচন করুন।`,
          code: 'DELIVERY_PIN_REQUIRED',
          maxRadiusKm: deliveryMapEval.radiusKm,
        });
      }
      if (!deliveryMapEval.isInsideFreeZone) {
        return res.status(400).json({
          error: `Your pinned delivery location is ${deliveryMapEval.distanceKm?.toFixed(2)} km from our store, outside our ${deliveryMapEval.radiusKm.toFixed(1)} km admin service area.`,
          errorBn: `আপনার পিন করা ডেলিভারি অবস্থান আমাদের স্টোর থেকে ${deliveryMapEval.distanceKm?.toFixed(2)} কি.মি. দূরে, যা আমাদের ${deliveryMapEval.radiusKm.toFixed(1)} কি.মি. সার্ভিস এরিয়ার বাইরে।`,
          code: 'DELIVERY_OUTSIDE_SERVICE_RADIUS',
          distanceKm: deliveryMapEval.distanceKm,
          maxRadiusKm: deliveryMapEval.radiusKm,
        });
      }
    }
  } else if (!deliveryMapEval.hasCoordinates) {
    return res.status(400).json({
      error: 'Please pin your delivery location on the map before placing your order.',
      errorBn: 'অর্ডার করার আগে অনুগ্রহ করে ম্যাপে আপনার ডেলিভারি অবস্থান পিন করুন।',
      code: 'DELIVERY_PIN_REQUIRED',
    });
  }

  // Validate fabric yardage inventory when ordering Website Fabric + Tailoring
  const selectedFabricId =
    orderData.fabricDetails?.selectedShopFabricId ||
    orderData.fabricDetails?.selectedShopFabric?.id;
  const requiredGaz = Number(orderData.fabricDetails?.lengthGaz) || Number(orderData.garment?.recommendedFabricGaz) || 2.5;

  if (isShopFabric && selectedFabricId) {
    const catalogFabric = db.getFabricsCatalog().find((f: any) => f.id === selectedFabricId);
    if (catalogFabric) {
      const availableGaz = typeof catalogFabric.stockGaz === 'number' ? catalogFabric.stockGaz : 85;
      if (!catalogFabric.inStock || availableGaz < requiredGaz) {
        return res.status(400).json({
          error: `Insufficient fabric yardage available for "${catalogFabric.nameEn}". Please choose another fabric or adjust your order.`,
          code: 'INSUFFICIENT_FABRIC_STOCK'
        });
      }
    }
  }

  // Generate guaranteed unique Order ID & Order Number strictly server-side
  const existingOrders = db.getData().orders || [];
  const currentYear = new Date().getFullYear();
  let orderNumber = '';
  for (let attempt = 0; attempt < 20; attempt++) {
    const suffix = Math.floor(100000 + Math.random() * 900000);
    const candidate = `DB-${currentYear}-${suffix}`;
    if (!existingOrders.some((o: any) => o.orderNumber === candidate)) {
      orderNumber = candidate;
      break;
    }
  }
  if (!orderNumber) {
    orderNumber = `DB-${currentYear}-${Date.now().toString(36).toUpperCase()}`;
  }
  const orderId = `ord-${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 8)}`;

  // Determine user ID (authenticated user, or guest identifier)
  const userId = req.user ? req.user.id : `guest-${Date.now().toString(36)}`;
  const isGuest = !req.user;

  // Calculate estimated delivery honoring admin standardDays (including 0)
  const standardDaysVal = typeof settings.standardDays === 'number' ? settings.standardDays : 4;
  const estimatedDays = orderData.deliveryUrgency === 'urgent'
    ? (typeof settings.urgentDays === 'number' ? settings.urgentDays : 1)
    : orderData.deliveryUrgency === 'express'
    ? (typeof settings.expressDays === 'number' ? settings.expressDays : 2)
    : standardDaysVal;
  const estimatedDeliveryDate = orderData.estimatedDeliveryDate || 
    new Date(Date.now() + Math.max(0, estimatedDays) * 86400000).toISOString();

  // Check idempotency to prevent duplicate orders from rapid double-clicks
  const idempotencyKey = orderData.idempotencyKey || (req.headers['idempotency-key'] as string);
  if (idempotencyKey) {
    const existingWithKey = db.getData().orders.find((o: any) => o.idempotencyKey === idempotencyKey);
    if (existingWithKey) {
      return res.status(200).json({
        message: 'Order already created (idempotent)',
        orderNumber: existingWithKey.orderNumber,
        orderId: existingWithKey.id,
        order: existingWithKey,
        isGuest: existingWithKey.isGuest
      });
    }
  }

  const delivDistrict = effectiveDeliveryInput?.district || district;
  const delivDivision = effectiveDeliveryInput?.division || division;
  const isDeliveryChattogram = isChattogramDistrictValue(delivDistrict);

  const pickupFormattedAddress = sanitizeFormattedAddress(orderData.pickupAddress?.formattedAddress, [
    streetAddress,
    orderData.pickupAddress?.apartmentFloor,
    area,
    thana,
    orderData.pickupAddress?.district || division,
  ]);
  const pickupRouteSummary = sanitizeRouteSummary(
    orderData.pickupRouteSummary || orderData.pickupAddress?.routeSummary
  );

  const normalizedPickupAddress = (() => {
    const rawSlot = orderData.pickupAddress?.pickupSlot || orderData.pickupAddress?.pickupTimeSlot || 'morning';
    const normalizedSlot = rawSlot === 'morning_10_1' || rawSlot === 'morning'
      ? 'morning'
      : rawSlot === 'evening'
      ? 'evening'
      : 'afternoon';
    const rawPickupDate = orderData.pickupAddress?.pickupDate;
    if (needsPickup && rawPickupDate) {
      const dateCheck = validatePickupDateNotPast(rawPickupDate);
      if (!dateCheck.valid) {
        return { __pastDateError: dateCheck } as any;
      }
    }
    return {
      fullName,
      phone,
      division,
      district,
      thana,
      area,
      streetAddress,
      apartmentFloor: orderData.pickupAddress?.apartmentFloor || '',
      landmark: orderData.pickupAddress?.landmark || '',
      pickupDate: rawPickupDate || new Date(Date.now() + 86400000).toISOString().split('T')[0],
      pickupSlot: normalizedSlot,
      pickupTimeSlot: normalizedSlot,
      oxygenZoneId: orderData.pickupAddress?.oxygenZoneId,
      freePickupZoneId: matchedConfiguredPickupZone?.id || orderData.pickupAddress?.freePickupZoneId,
      customerLat: rawPickupLat,
      customerLng: rawPickupLng,
      formattedAddress: pickupFormattedAddress,
      distanceFromShopKm: calculatedDistanceKm,
      routeSummary: pickupRouteSummary,
    };
  })();

  if ((normalizedPickupAddress as any).__pastDateError) {
    const err = (normalizedPickupAddress as any).__pastDateError;
    return res.status(400).json({
      error: err.errorEn,
      errorBn: err.errorBn,
      code: 'PAST_PICKUP_DATE',
    });
  }

  const separateDeliveryFormattedAddress = sanitizeFormattedAddress(effectiveDeliveryInput?.formattedAddress, [
    effectiveDeliveryInput?.streetAddress,
    effectiveDeliveryInput?.apartmentFloor,
    effectiveDeliveryInput?.area,
    effectiveDeliveryInput?.thana,
    delivDistrict,
  ]);
  const separateDeliveryRouteSummary = sanitizeRouteSummary(
    orderData.deliveryRouteSummary || effectiveDeliveryInput?.routeSummary
  );

  const normalizedDeliveryAddress = deliverySameAsPickup
    ? {
        fullName: normalizedPickupAddress.fullName,
        phone: normalizedPickupAddress.phone,
        division: normalizedPickupAddress.division,
        district: normalizedPickupAddress.district,
        thana: normalizedPickupAddress.thana,
        area: normalizedPickupAddress.area,
        streetAddress: normalizedPickupAddress.streetAddress,
        apartmentFloor: normalizedPickupAddress.apartmentFloor,
        landmark: normalizedPickupAddress.landmark,
        oxygenZoneId: normalizedPickupAddress.oxygenZoneId,
        freePickupZoneId: normalizedPickupAddress.freePickupZoneId,
        customerLat: normalizedPickupAddress.customerLat,
        customerLng: normalizedPickupAddress.customerLng,
        formattedAddress: normalizedPickupAddress.formattedAddress,
        distanceFromShopKm: normalizedPickupAddress.distanceFromShopKm,
        routeSummary: normalizedPickupAddress.routeSummary,
      }
    : {
        fullName: effectiveDeliveryInput?.fullName || fullName,
        phone: effectiveDeliveryInput?.phone
          ? normalizeServerBDPhone(effectiveDeliveryInput.phone) || phone
          : phone,
        division: separateDeliveryGeo?.divisionEn || delivDivision,
        district: separateDeliveryGeo?.districtId || delivDistrict,
        thana: separateDeliveryGeo?.thanaId || effectiveDeliveryInput?.thana || '',
        area: effectiveDeliveryInput?.area || separateDeliveryGeo?.thanaNameEn || effectiveDeliveryInput?.streetAddress || '',
        streetAddress: effectiveDeliveryInput?.streetAddress || '',
        apartmentFloor: effectiveDeliveryInput?.apartmentFloor || '',
        landmark: effectiveDeliveryInput?.landmark || '',
        oxygenZoneId: effectiveDeliveryInput?.oxygenZoneId,
        freePickupZoneId: matchedConfiguredDeliveryZone?.id || effectiveDeliveryInput?.freePickupZoneId,
        customerLat: rawDeliveryLat,
        customerLng: rawDeliveryLng,
        formattedAddress: separateDeliveryFormattedAddress,
        distanceFromShopKm: deliveryMapEval.distanceKm ?? effectiveDeliveryInput?.distanceFromShopKm,
        routeSummary: separateDeliveryRouteSummary,
      };

  // Authoritative server-side pricing & coupon recalculation (never trust client totals, basePrice, or paymentStatus)
  const catalogGarment = db.getGarmentsCatalog().find((g: any) => g.id === orderData.garment?.id);
  if (!catalogGarment) {
    return res.status(400).json({
      error: 'Selected garment was not found in our catalog. Please refresh and choose a valid garment.',
      errorBn: 'নির্বাচিত পোশাকটি আমাদের ক্যাটালগে পাওয়া যায়নি। অনুগ্রহ করে রিফ্রেশ করে আবার চেষ্টা করুন।',
      code: 'GARMENT_NOT_FOUND',
    });
  }
  const catalogFabric = isShopFabric && selectedFabricId
    ? db.getFabricsCatalog().find((f: any) => f.id === selectedFabricId)
    : undefined;

  const resolvedBasePrice = Math.max(0, Number(catalogGarment.basePrice) || 0);

  let resolvedCustomizationTotal = 0;
  const selectedCustoms = orderData.selectedCustomizations && typeof orderData.selectedCustomizations === 'object'
    ? orderData.selectedCustomizations
    : {};
  if (catalogGarment && Array.isArray(catalogGarment.customizationGroups)) {
    for (const grp of catalogGarment.customizationGroups) {
      const chosenOptId = selectedCustoms[grp.id];
      if (chosenOptId) {
        const matchedOpt = (grp.options || []).find((o: any) => o.id === chosenOptId);
        if (matchedOpt) {
          resolvedCustomizationTotal += Number(matchedOpt.priceDelta) || 0;
        }
      }
    }
  }
  const monoSpecs = orderData.stitchingSpecs || orderData.fabricDetails?.stitchingSpecs;
  const hasMonogram = Boolean(monoSpecs?.hasMonogram && String(monoSpecs?.monogramText || '').trim());
  if (hasMonogram) {
    resolvedCustomizationTotal += 80;
  }

  const resolvedFabricCost = isShopFabric && catalogFabric
    ? Math.round(requiredGaz * Math.max(0, Number(catalogFabric.pricePerGaz) || 0))
    : 0;

  const resolvedLiningFee = Boolean(orderData.fabricDetails?.needLiningAstra) ? 150 : 0;

  const urgency = orderData.deliveryUrgency === 'urgent'
    ? 'urgent'
    : orderData.deliveryUrgency === 'express'
    ? 'express'
    : 'standard';
  const expressFlat = Math.max(
    0,
    typeof settings.expressFee === 'number' && Number.isFinite(settings.expressFee)
      ? settings.expressFee
      : 0
  );
  const urgentFlat = Math.max(
    0,
    typeof settings.urgentFee === 'number' && Number.isFinite(settings.urgentFee)
      ? settings.urgentFee
      : expressFlat * 2
  );
  const expressMarkup = Math.round(resolvedBasePrice * (Math.max(0, Number(settings.expressMarkupPercent) || 0) / 100));
  const resolvedDeliverySpeedFee = urgency === 'urgent'
    ? urgentFlat + expressMarkup
    : urgency === 'express'
    ? expressFlat + expressMarkup
    : 0;

  const subtotalBeforePickup = Math.max(
    0,
    resolvedBasePrice + resolvedCustomizationTotal + resolvedFabricCost + resolvedLiningFee
  );

  const resolvedDeliveryPricing = resolveDeliveryPricing({
    district: delivDistrict,
    thana: effectiveDeliveryInput?.thana || (deliverySameAsPickup ? thana : undefined),
    area: effectiveDeliveryInput?.area || (deliverySameAsPickup ? area : undefined),
    freePickupZoneId: effectiveDeliveryInput?.freePickupZoneId,
    selectedPickupZoneId: isSampleDefaultDelivery
      ? orderData.referenceClothDetails?.selectedPickupZoneId
      : undefined,
    oxygenZoneId: effectiveDeliveryInput?.oxygenZoneId,
    customerLat: rawDeliveryLat,
    customerLng: rawDeliveryLng,
    orderSubtotal: subtotalBeforePickup,
    orderType: !isShopFabric
      ? 'tailoring_own_fabric'
      : isSampleRunnerPickup
      ? 'tailoring_sample_pickup'
      : 'tailoring_shop_fabric',
    needsTailoringPickup: needsPickup,
    settings,
  });

  const resolvedDoorstepPickupFee = resolvedDeliveryPricing.fee;

  let resolvedDiscountAmount = 0;
  let resolvedPromoCode: string | undefined = undefined;
  const rawPromo = typeof orderData.appliedPromoCode === 'string' ? orderData.appliedPromoCode.trim().toUpperCase() : '';
  if (rawPromo) {
    const matchedCoupon = db.getCoupons().find(c => c.code.toUpperCase() === rawPromo && c.active);
    const notExpired = !matchedCoupon?.expires_at || new Date(matchedCoupon.expires_at).getTime() >= Date.now();
    const underLimit = !matchedCoupon?.usage_limit || (matchedCoupon.used_count || 0) < matchedCoupon.usage_limit;
    if (matchedCoupon && notExpired && underLimit && subtotalBeforePickup >= (matchedCoupon.min_order_amount || 0)) {
      resolvedPromoCode = matchedCoupon.code;
      if (matchedCoupon.discount_type === 'percentage') {
        resolvedDiscountAmount = Math.round((subtotalBeforePickup * matchedCoupon.discount_value) / 100);
        if (matchedCoupon.max_discount && resolvedDiscountAmount > matchedCoupon.max_discount) {
          resolvedDiscountAmount = matchedCoupon.max_discount;
        }
      } else {
        resolvedDiscountAmount = matchedCoupon.discount_value;
      }
      resolvedDiscountAmount = Math.max(0, Math.min(subtotalBeforePickup, resolvedDiscountAmount));
    }
  }

  const resolvedGrandTotal = Math.max(
    0,
    subtotalBeforePickup + resolvedDeliverySpeedFee + resolvedDoorstepPickupFee - resolvedDiscountAmount
  );

  const allowedPaymentMethods = new Set(['cod', 'pay_after_pickup', 'sslcommerz', 'bkash', 'nagad', 'rocket', 'card', 'manual_mfs']);
  const resolvedPaymentMethod = allowedPaymentMethods.has(orderData.paymentMethod) ? orderData.paymentMethod : 'cod';

  // Authoritative Advance Payment Enforcement (Delivery Charge, Percentage, or Fixed Amount)
  const delivCodEligibility = evaluateCodEligibility(delivDistrict, settings.codAllowedDistricts);
  const advanceCalc = calculateDirectShopFabricAdvance({
    isShopFabric,
    grandTotal: resolvedGrandTotal,
    deliveryFee: resolvedDoorstepPickupFee,
    settings,
    isCodAllowedInDistrict: delivCodEligibility.allowed,
  });

  if (advanceCalc.advanceRequired && (resolvedPaymentMethod === 'cod' || resolvedPaymentMethod === 'pay_after_pickup')) {
    return res.status(400).json({
      error: advanceCalc.errorEn,
      errorBn: advanceCalc.errorBn,
      code: 'ADVANCE_PAYMENT_REQUIRED',
      advanceMode: advanceCalc.mode,
      advancePercent: advanceCalc.percent,
      advanceAmount: advanceCalc.advanceAmount,
      remainingCodAmount: advanceCalc.remainingCodAmount,
    });
  }

  const requestedAdvanceOption = orderData.advanceOption === 'advance' ? 'advance' : 'full';
  if (advanceCalc.advanceRequired && requestedAdvanceOption === 'advance' && !delivCodEligibility.allowed) {
    return res.status(400).json({
      error: delivCodEligibility.messageEn,
      errorBn: delivCodEligibility.messageBn,
      code: 'COD_NOT_AVAILABLE_FOR_DISTRICT',
      district: delivCodEligibility.districtNameEn,
    });
  }

  const resolvedAdvanceOption: 'advance' | 'full' =
    advanceCalc.advanceRequired && requestedAdvanceOption === 'advance' && advanceCalc.canUseAdvancePlusCod
      ? 'advance'
      : 'full';
  const resolvedPayableAmount =
    advanceCalc.advanceRequired && resolvedAdvanceOption === 'advance'
      ? advanceCalc.advanceAmount
      : resolvedGrandTotal;

  const resolvedPaymentStatus =
    resolvedPaymentMethod === 'cod' || resolvedPaymentMethod === 'pay_after_pickup'
      ? 'pay_on_delivery'
      : 'pending';

  // Lock authoritative shop-fabric landed cost snapshot at order creation time
  const orderCreatedIso = new Date().toISOString();
  const lockedFabricCostSnapshot =
    isShopFabric && catalogFabric
      ? buildFabricCostSnapshot(catalogFabric, requiredGaz, orderCreatedIso)
      : undefined;

  // Create unified order record with a long random non-derivable tracking token
  const persistedTrackingToken = generateOpaqueTrackingToken();
  const newOrder = {
    id: orderId,
    orderNumber,
    trackingToken: persistedTrackingToken,
    orderType,
    userId,
    isGuest,
    customerName: fullName,
    customerPhone: phone,
    customerEmail: req.user?.email || orderData.customerEmail || '',
    createdAt: orderCreatedIso,
    garment: orderData.garment,
    gender: orderData.gender || orderData.garment.gender || 'women',
    measurementMethod: orderData.measurementMethod || 'custom_manual',
    measurements: orderData.measurements || {},
    selectedSizePreset: orderData.selectedSizePreset,
    referenceClothDetails:
      orderData.measurementMethod === 'reference_sample' && orderData.referenceClothDetails
        ? orderData.referenceClothDetails
        : undefined,
    selectedCustomizations: selectedCustoms,
    fabricDetails: orderData.fabricDetails
      ? {
          ...orderData.fabricDetails,
          ...(monoSpecs ? { stitchingSpecs: monoSpecs } : {}),
        }
      : {
          fabricSource: 'customer_provided',
          hasFabricAtHome: true,
          fabricType: 'Cotton',
          colorName: 'Standard',
          lengthGaz: 3.5,
          ...(monoSpecs ? { stitchingSpecs: monoSpecs } : {}),
        },
    pickupAddress: normalizedPickupAddress,
    deliverySameAsPickup,
    deliveryAddress: normalizedDeliveryAddress,
    distanceFromShopKm: calculatedDistanceKm,
    deliveryMode: deliveryMapEval.isInsideFreeZone || isDeliveryChattogram ? 'local_rider' : 'nationwide_courier',
    deliveryUrgency: urgency,
    estimatedDeliveryDate,

    // Server-verified pricing
    basePrice: resolvedBasePrice,
    customizationTotal: resolvedCustomizationTotal,
    fabricCost: resolvedFabricCost,
    liningFee: resolvedLiningFee,
    deliverySpeedFee: resolvedDeliverySpeedFee,
    doorstepPickupFee: resolvedDoorstepPickupFee,
    discountAmount: resolvedDiscountAmount,
    appliedPromoCode: resolvedPromoCode,
    grandTotal: resolvedGrandTotal,
    ...(lockedFabricCostSnapshot
      ? {
          fabricCostSnapshot: lockedFabricCostSnapshot,
          totalItemCost: lockedFabricCostSnapshot.totalFabricCost,
        }
      : { totalItemCost: 0 }),

    // Payment details (online orders always start pending until gateway validation)
    paymentMethod: resolvedPaymentMethod,
    paymentStatus: resolvedPaymentStatus,
    advanceOption: resolvedAdvanceOption,
    ...(advanceCalc.advanceRequired ? { advancePercent: advanceCalc.percent } : {}),
    payableAmount: resolvedPayableAmount,
    advancePaid: 0,
    balanceDue: resolvedGrandTotal,
    paymentTrxId: undefined,

    // Workshop & manual logistics status
    currentStage: isShopFabric ? 'fabric_received_at_shop' : 'pickup_scheduled',
    logisticsStatus: 'assigned' as const,
    logisticsStatusHistory: [
      {
        status: 'assigned' as const,
        timestamp: new Date().toISOString(),
        updatedBy: 'System',
        note: isShopFabric
          ? 'Order scheduled for delivery dispatch upon tailoring completion.'
          : 'Pickup assigned to local logistics team.',
      },
    ],
    pickupRouteSummary: normalizedPickupAddress.routeSummary,
    deliveryRouteSummary: normalizedDeliveryAddress.routeSummary,
    pinQuality: fallbackUsedForOrder
      ? 'needs_review'
      : sanitizePinQuality(
          orderData.pinQuality ||
            effectiveDeliveryInput?.pinQuality ||
            orderData.pickupAddress?.pinQuality
        ),
    ...(fallbackUsedForOrder
      ? {
          pinWarningNote:
            'Daily map limit fallback — confirm exact delivery spot by phone before dispatch.',
          mapFallbackUsed: true,
        }
      : typeof (orderData.pinWarningNote || effectiveDeliveryInput?.pinWarningNote) === 'string' &&
        String(orderData.pinWarningNote || effectiveDeliveryInput?.pinWarningNote).trim()
      ? {
          pinWarningNote: String(
            orderData.pinWarningNote || effectiveDeliveryInput?.pinWarningNote
          )
            .trim()
            .slice(0, 300),
        }
      : {}),
    statusHistory: orderData.statusHistory || [
      {
        stage: isShopFabric ? 'fabric_received_at_shop' : 'pickup_scheduled',
        timestamp: new Date().toISOString(),
        noteEn: isShopFabric
          ? `Website fabric (${requiredGaz} Gaz) allocated from inventory & queued for Oxygen Master Cutting.`
          : `Doorstep fabric pickup scheduled at ${area}, ${division} (${calculatedDistanceKm ? `${calculatedDistanceKm} km from workshop` : `Within ${settings.pickupServiceRadiusKm ?? 3} km local service zone`}).`,
        noteBn: isShopFabric
          ? `ওয়েবসাইটের ফেব্রিক (${requiredGaz} গজ) স্টক থেকে বরাদ্দ করা হয়েছে এবং কাটিংয়ের জন্য প্রস্তুত রয়েছে।`
          : `${area}, ${division}-এ বাসার ঠিকানা থেকে কাপড় সংগ্রহের শিডিউল সম্পন্ন।`
      }
    ],
    assignedDeliveryMan: orderData.assignedDeliveryMan || {
      name: 'Rashedul Karim',
      phone: '01799-112233',
      vehicleNumber: 'CHATTOGRAM METRO-HA-4821'
    },
    masterTailorName: orderData.masterTailorName || 'Ustad Moinul Islam',
    tailorNotes: orderData.tailorNotes || (orderData.fabricDetails?.specialInstructions || 'Standard precision tailoring.'),
    idempotencyKey: idempotencyKey || undefined
  };

  const useSamplePickupSource = isSampleRunnerPickup && samplePickupAddr && (!isSampleDefaultDelivery || isShopFabric);
  const pickupContactName = (useSamplePickupSource ? samplePickupAddr.fullName : undefined) || fullName;
  const pickupContactPhone = (useSamplePickupSource ? samplePickupAddr.phone : undefined) || phone;
  const pickupDivision = (useSamplePickupSource ? samplePickupAddr.division : undefined) || division;
  const pickupArea =
    (useSamplePickupSource
      ? matchedSamplePickupFreeZone?.nameEn || samplePickupAddr.area
      : undefined) || area;
  const pickupStreet = (useSamplePickupSource ? samplePickupAddr.streetAddress : undefined) || streetAddress;
  const pickupFlat = (useSamplePickupSource ? samplePickupAddr.apartmentFloor : undefined) || orderData.pickupAddress?.apartmentFloor || '';
  const pickupDateVal = (useSamplePickupSource ? samplePickupAddr.pickupDate : undefined) || newOrder.pickupAddress.pickupDate;
  const slotKey = (useSamplePickupSource ? samplePickupAddr.pickupSlot : undefined) || newOrder.pickupAddress.pickupSlot;
  const timeSlotMap: Record<string, { timeSlot: string; slotLabel: string }> = {
    morning: { timeSlot: '10:00 AM - 01:00 PM', slotLabel: 'Morning (10 AM - 1 PM)' },
    afternoon: { timeSlot: '02:00 PM - 05:00 PM', slotLabel: 'Afternoon (2 PM - 5 PM)' },
    evening: { timeSlot: '06:00 PM - 09:00 PM', slotLabel: 'Evening (6 PM - 9 PM)' }
  };
  const resolvedSlot = timeSlotMap[slotKey] || timeSlotMap.morning;

  const pickupKind: 'own_fabric' | 'sample_garment' | 'fabric_and_sample' =
    isSampleRunnerPickup
      ? isShopFabric
        ? 'sample_garment'
        : 'fabric_and_sample'
      : 'own_fabric';

  const pickupDescription =
    pickupKind === 'sample_garment'
      ? `Sample Garment (${orderData.referenceClothDetails?.tagNumber || 'REF'}): ${orderData.referenceClothDetails?.description || 'Clone fit sample'}`
      : pickupKind === 'fabric_and_sample'
      ? `Fabric + Sample (${orderData.referenceClothDetails?.tagNumber || 'REF'}): ${newOrder.fabricDetails.fabricType || 'Own Fabric'}`
      : newOrder.fabricDetails.specialInstructions || `${newOrder.fabricDetails.fabricType || 'Fabric'} (${newOrder.fabricDetails.colorName || 'Default'})`;

  // Create pickup logistics record
  const newPickup = {
    id: `pic-${Date.now().toString(36)}`,
    orderId: newOrder.id,
    order_id: newOrder.id,
    orderNumber: newOrder.orderNumber,
    order_number: newOrder.orderNumber,
    pickupKind,
    sampleTagNumber: orderData.referenceClothDetails?.tagNumber,
    customerName: pickupContactName,
    customer_name: pickupContactName,
    customerPhone: pickupContactPhone,
    phone: pickupContactPhone,
    division: pickupDivision,
    area: pickupArea,
    zoneName: matchedSamplePickupFreeZone?.nameEn || pickupArea,
    distanceFromShopKm: useSamplePickupSource
      ? (matchedSamplePickupFreeZone?.approxDistanceKm ?? samplePickupAddr?.distanceFromShopKm ?? calculatedDistanceKm)
      : calculatedDistanceKm,
    customerLat: useSamplePickupSource
      ? (sanitizeCoordinate(samplePickupAddr?.customerLat, -90, 90) ?? newOrder.pickupAddress.customerLat)
      : newOrder.pickupAddress.customerLat,
    customerLng: useSamplePickupSource
      ? (sanitizeCoordinate(samplePickupAddr?.customerLng, -180, 180) ?? newOrder.pickupAddress.customerLng)
      : newOrder.pickupAddress.customerLng,
    formattedAddress: useSamplePickupSource
      ? sanitizeFormattedAddress(samplePickupAddr?.formattedAddress, [pickupStreet, pickupFlat, pickupArea, pickupDivision])
      : newOrder.pickupAddress.formattedAddress,
    pickupRouteSummary: useSamplePickupSource
      ? sanitizeRouteSummary(samplePickupAddr?.routeSummary) ?? newOrder.pickupRouteSummary
      : newOrder.pickupRouteSummary,
    address: `${pickupStreet}${pickupFlat ? `, ${pickupFlat}` : ''}`,
    pickup_address: `${pickupStreet}${pickupFlat ? `, ${pickupFlat}` : ''}`,
    scheduledDate: pickupDateVal,
    preferred_date: pickupDateVal,
    timeSlot: resolvedSlot.timeSlot,
    slot: resolvedSlot.slotLabel,
    preferred_slot: slotKey,
    status: 'scheduled',
    logisticsStatus: 'assigned',
    assignedRider: 'Rashedul Karim',
    garmentNameEn: newOrder.garment?.nameEn || '',
    garmentNameBn: newOrder.garment?.nameBn || newOrder.garment?.nameEn || '',
    garmentQuantity: Math.max(1, Math.round(Number(orderData.quantity) || 1)),
    fabricType: newOrder.fabricDetails.fabricType,
    colorName: newOrder.fabricDetails.colorName,
    lengthGaz: newOrder.fabricDetails.lengthGaz || 3.5,
    fabricPhotos: Array.isArray(newOrder.fabricDetails.fabricPhotos) && newOrder.fabricDetails.fabricPhotos.length > 0
      ? newOrder.fabricDetails.fabricPhotos
      : newOrder.fabricDetails.fabricPhotoUrl
      ? [newOrder.fabricDetails.fabricPhotoUrl]
      : [],
    samplePhotos: Array.isArray(orderData.referenceClothDetails?.samplePhotos) && orderData.referenceClothDetails.samplePhotos.length > 0
      ? orderData.referenceClothDetails.samplePhotos
      : orderData.referenceClothDetails?.samplePhotoUrl
      ? [orderData.referenceClothDetails.samplePhotoUrl]
      : [],
    sampleGarmentProvided: newOrder.measurementMethod === 'reference_sample',
    securityBagCode: `BAG-CTG-${Math.floor(100 + Math.random() * 900)}`,
    fabricNotes: pickupDescription,
    notes: pickupDescription
  };

  // Atomic database save (never overwrite an existing order record)
  db.mutate(data => {
    data.orders.unshift(newOrder);

    // Deduct fabric yardage stock when customer selected website fabric
    if (isShopFabric && selectedFabricId && Array.isArray(data.fabrics_catalog)) {
      const fab = data.fabrics_catalog.find((f: any) => f.id === selectedFabricId);
      if (fab) {
        const prevGaz = typeof fab.stockGaz === 'number' ? fab.stockGaz : 85;
        const nextGaz = Math.max(0, Number((prevGaz - requiredGaz).toFixed(2)));
        fab.stockGaz = nextGaz;
        fab.inStock = nextGaz > 0;
        if (!data.inventory_transactions) data.inventory_transactions = [];
        data.inventory_transactions.unshift({
          id: `inv-fab-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          variant_id: fab.id,
          product_id: fab.id,
          sku: fab.sku || fab.id,
          product_name: `${fab.nameEn} (Gaz)`,
          transaction_type: 'order_placed',
          quantity_change: -requiredGaz,
          previous_stock: prevGaz,
          new_stock: nextGaz,
          reason: `Tailoring Order ${newOrder.orderNumber} (${requiredGaz} Gaz)`,
          created_at: new Date().toISOString()
        });
      }
    }

    // Increment coupon usage count if an Admin Coupon was applied
    if (resolvedPromoCode && Array.isArray(data.coupons)) {
      const usedCoupon = data.coupons.find(c => c.code.toUpperCase() === resolvedPromoCode.toUpperCase());
      if (usedCoupon) {
        usedCoupon.used_count = (usedCoupon.used_count || 0) + 1;
      }
    }

    // Create pickup record for customer own-fabric OR Sample Runner Pickup
    if (
      newOrder.fabricDetails.fabricSource === 'customer_own' ||
      newOrder.fabricDetails.fabricSource === 'customer_provided' ||
      isSampleRunnerPickup
    ) {
      const existingPicIdx = data.pickups.findIndex(p => p.orderId === newOrder.id);
      if (existingPicIdx >= 0) {
        data.pickups[existingPicIdx] = newPickup;
      } else {
        data.pickups.unshift(newPickup);
      }
    }

    // Push SMS notification for order placement using configured Shop Settings template
    if (!data.notifications) data.notifications = [];
    const confirmationSms = renderSmsTemplate(data.settings, 'order_placed', {
      customerName: newOrder.customerName,
      orderNumber: newOrder.orderNumber,
      amount: newOrder.grandTotal,
    });
    data.notifications.unshift({
      id: generateId('ntf'),
      order_id: newOrder.id,
      channel: 'sms',
      recipient: newOrder.customerPhone,
      template: confirmationSms,
      status: 'sent',
      sent_at: new Date().toISOString()
    });

    // Also sync 12-table relational_orders
    if (data.relational_orders) {
      const relRow: RelationalOrder = {
        id: newOrder.id,
        order_number: newOrder.orderNumber,
        customer_id: isGuest ? null : userId,
        guest_phone: isGuest ? phone : null,
        status: newOrder.currentStage,
        payment_status: newOrder.paymentStatus,
        payment_method: newOrder.paymentMethod,
        subtotal: newOrder.basePrice,
        delivery_charge: newOrder.doorstepPickupFee + newOrder.deliverySpeedFee,
        total: newOrder.grandTotal,
        pickup_address_id: null,
        delivery_address_id: null,
        pickup_date: newOrder.pickupAddress.pickupDate,
        pickup_time_slot: newOrder.pickupAddress.pickupTimeSlot,
        expected_delivery_date: newOrder.estimatedDeliveryDate,
        special_instructions: newOrder.tailorNotes,
        created_at: newOrder.createdAt,
        updated_at: newOrder.createdAt
      };
      const relIdx = data.relational_orders.findIndex(r => r.id === newOrder.id || r.order_number === newOrder.orderNumber);
      if (relIdx >= 0) {
        data.relational_orders[relIdx] = relRow;
      } else {
        data.relational_orders.unshift(relRow);
      }
    }
  });

  const trackToken = newOrder.trackingToken;
  res.status(201).json({
    message: 'Tailoring order placed successfully',
    orderNumber: newOrder.orderNumber,
    orderId: newOrder.id,
    trackToken,
    order: { ...stripPublicOrderCosts(newOrder), trackToken },
    isGuest
  });
}

ordersRouter.post('/', optionalAuth, handleCreateOrder);

/**
 * GET or POST /api/orders/track
 * Hardened Order Tracking:
 * - Requires a long random opaque tracking token (or authenticated order owner/admin/staff)
 * - Sequential Order ID + phone alone is NOT sufficient to enumerate orders
 * - Rate-limits failed lookups per IP + phone + order with progressive delay/CAPTCHA after 5 failures
 * - Returns ONE identical generic error for wrong ID, wrong phone, or wrong/missing token
 */
const GENERIC_TRACK_FAILURE_PAYLOAD = {
  error: 'We could not verify this order. Please check your Order ID and tracking token from your confirmation receipt.',
  errorBn: 'প্রদত্ত তথ্যের সাথে কোনো অর্ডার মেলানো যায়নি। অনুগ্রহ করে অর্ডার নম্বর এবং ট্র্যাকিং টোকেন যাচাই করুন।',
  code: 'ORDER_TRACK_FAILED',
};

function respondTrackFailure(res: Response, guardKeys: string[]) {
  const rec = recordFailureGuard(guardKeys, {
    lockoutThreshold: 5,
    baseBackoffSeconds: 15,
    maxBackoffSeconds: 300,
  });
  if (rec.captchaRequired || rec.retryAfterSeconds > 0) {
    if (rec.retryAfterSeconds > 0) {
      res.setHeader('Retry-After', String(rec.retryAfterSeconds));
    }
    return res.status(429).json({
      error: `Too many failed order lookup attempts. Please wait ${rec.retryAfterSeconds || 15} seconds and complete the security check.`,
      errorBn: `অনেকবার ভুল অর্ডার অনুসন্ধান করা হয়েছে। অনুগ্রহ করে ${rec.retryAfterSeconds || 15} সেকেন্ড অপেক্ষা করে নিরাপত্তা যাচাই সম্পন্ন করুন।`,
      code: 'TRACK_RATE_LIMITED',
      retryAfterSeconds: rec.retryAfterSeconds || 15,
      captchaRequired: true,
      challenge: issueSecurityChallenge('track'),
    });
  }
  return res.status(404).json(GENERIC_TRACK_FAILURE_PAYLOAD);
}

function handleTrackOrder(req: AuthenticatedRequest, res: Response) {
  if (isHoneypotTriggered(req.body)) {
    return res.status(400).json({ error: 'Invalid submission.', code: 'INVALID_SUBMISSION' });
  }

  const orderIdQuery = String(req.body?.orderId || req.body?.orderNumber || req.query.orderId || req.query.orderNumber || '').trim();
  const phoneQuery = String(req.body?.phone || req.body?.customerPhone || req.query.phone || req.query.customerPhone || '').trim();
  const trackTokenQuery = String(
    req.body?.trackToken ||
      req.body?.track_token ||
      req.body?.token ||
      req.query.trackToken ||
      req.query.track_token ||
      req.query.token ||
      ''
  ).trim();

  if (!orderIdQuery && !trackTokenQuery) {
    return res.status(400).json({
      error: 'Please enter your tracking token or Order ID to look up an order.',
      errorBn: 'অর্ডার ট্র্যাক করতে অনুগ্রহ করে ট্র্যাকিং টোকেন অথবা অর্ডার নম্বর দিন।',
      code: 'MISSING_TRACK_FIELDS',
    });
  }

  const ip = getClientIp(req);
  const normPhone = normalizePhoneDigits(phoneQuery);
  const cleanOrderId = orderIdQuery.toLowerCase();
  const guardKeys = [
    `track:ip:${ip}`,
    normPhone ? `track:ip_phone:${ip}:${normPhone}` : '',
    cleanOrderId ? `track:ip_order:${ip}:${cleanOrderId}` : '',
  ].filter(Boolean);

  // Enforce progressive delay + CAPTCHA after ~5 failures
  const guard = checkFailureGuard(guardKeys, 5);
  if (guard.blocked) {
    res.setHeader('Retry-After', String(guard.retryAfterSeconds));
    return res.status(429).json({
      error: `Too many failed order lookup attempts. Please wait ${guard.retryAfterSeconds} seconds and complete the security check.`,
      errorBn: `অনেকবার ভুল অর্ডার অনুসন্ধান করা হয়েছে। অনুগ্রহ করে ${guard.retryAfterSeconds} সেকেন্ড অপেক্ষা করে নিরাপত্তা যাচাই সম্পন্ন করুন।`,
      code: 'TRACK_RATE_LIMITED',
      retryAfterSeconds: guard.retryAfterSeconds,
      captchaRequired: true,
      challenge: issueSecurityChallenge('track'),
    });
  }

  if (guard.captchaRequired) {
    const captchaCheck = verifySecurityChallenge({
      scope: 'track',
      challengeToken: req.body?.challengeToken || req.query.challengeToken,
      captchaAnswer: req.body?.captchaAnswer || req.query.captchaAnswer,
    });
    if (!captchaCheck.ok) {
      return res.status(429).json({
        error: captchaCheck.errorEn || 'Please complete the security check to continue.',
        errorBn: captchaCheck.errorBn || 'চালিয়ে যেতে অনুগ্রহ করে নিরাপত্তা যাচাইটি সম্পন্ন করুন।',
        code: captchaCheck.code || 'CAPTCHA_REQUIRED',
        captchaRequired: true,
        challenge: issueSecurityChallenge('track'),
      });
    }
  }

  const orders = db.getData().orders;
  const readyMadeOrders = db.getReadyMadeOrders();

  // Locate order either by exact Order ID/number OR directly by persisted opaque tracking token
  let exactRM = cleanOrderId
    ? readyMadeOrders.find(ro => {
        const num = (ro.order_number || '').toLowerCase();
        const id = (ro.id || '').toLowerCase();
        return num === cleanOrderId || id === cleanOrderId;
      })
    : undefined;

  let matchedOrder: any = exactRM
    ? null
    : cleanOrderId
      ? orders.find(o => {
          const num = (o.orderNumber || '').toLowerCase();
          const id = (o.id || '').toLowerCase();
          return num === cleanOrderId || id === cleanOrderId;
        })
      : undefined;

  // Support opaque token-only lookup (without requiring sequential Order ID)
  if (!exactRM && !matchedOrder && trackTokenQuery) {
    exactRM = readyMadeOrders.find(
      (ro) => (ro as any).tracking_token && verifyOrderTrackToken(trackTokenQuery, ro.order_number, (ro as any).tracking_token).valid
    );
    if (!exactRM) {
      matchedOrder = orders.find(
        (o) => o.trackingToken && verifyOrderTrackToken(trackTokenQuery, o.orderNumber, o.trackingToken).valid
      );
    }
  }

  // Determine authorization for matched ready-made or bespoke order
  const isStaffOrAdmin = Boolean(req.user && (req.user.role === 'admin' || req.user.role === 'staff'));

  if (!matchedOrder && exactRM) {
    const matchedRM = exactRM;
    const storedRmToken = (matchedRM as any).tracking_token as string | undefined;
    const tokenAuthorized = trackTokenQuery
      ? verifyOrderTrackToken(trackTokenQuery, matchedRM.order_number, storedRmToken).valid
      : false;
    const ownerAuthorized = Boolean(
      req.user &&
        (isStaffOrAdmin ||
          (matchedRM.customer_id && req.user.id === matchedRM.customer_id) ||
          (req.user.phone && phonesMatchStrict(req.user.phone, matchedRM.customer_phone)))
    );
    // If phone was ALSO supplied alongside a valid token, ensure phone doesn't contradict the order
    const optionalPhoneConsistent =
      !phoneQuery || phonesMatchStrict(phoneQuery, matchedRM.customer_phone);

    if ((!tokenAuthorized && !ownerAuthorized) || !optionalPhoneConsistent) {
      return respondTrackFailure(res, guardKeys);
    }

      const productDeptMap = new Map<string, string>();
      for (const prod of db.getReadyMadeProducts()) {
        if (prod?.id && prod.department) {
          productDeptMap.set(prod.id, prod.department);
        }
      }

      const enrichedItems = (matchedRM.items || []).map((item: any) => {
        if (item.department) return item;
        const resolvedDept = productDeptMap.get(item.product_id);
        return resolvedDept ? { ...item, department: resolvedDept } : item;
      });

      const parentRMCanonical = resolveCanonicalOrderState(matchedRM, true);
      const childWorkshopOrders = orders
        .filter(
          (o) =>
            o.parentCartOrderNumber === matchedRM.order_number ||
            String(o.orderNumber || '').startsWith(`${matchedRM.order_number}-T`)
        )
        .map((o) => ({
          id: o.id,
          orderNumber: o.orderNumber,
          orderType: o.orderType || (o.fabricDetails?.fabricSource === 'shop_fabric' ? 'fabric_and_tailoring' : 'custom_own_fabric'),
          garmentNameEn: o.garment?.nameEn || 'Custom Garment',
          garmentNameBn: o.garment?.nameBn || o.garment?.nameEn || 'কাস্টম পোশাক',
          garmentImage: o.garment?.image || '/images/garments/panjabi-kurta.jpg',
          fabricSource: (o.fabricDetails?.fabricSource === 'shop_fabric' ? 'shop_fabric' : 'customer_provided') as 'shop_fabric' | 'customer_provided',
          fabricName: o.fabricDetails?.fabricType,
          currentStage: parentRMCanonical.isCancelled ? 'cancelled' : (o.currentStage || 'fabric_received_at_shop'),
          estimatedDeliveryDate: o.estimatedDeliveryDate,
          grandTotal: Number(o.grandTotal || 0),
        }));

      const nonTailoredItems = enrichedItems.filter(
        (i: any) => i.item_type !== 'tailored' && !i.tailor_details
      );
      const hasRMItems = nonTailoredItems.length > 0;
      const hasTailorItems = enrichedItems.some(
        (i: any) => i.item_type === 'tailored' || Boolean(i.tailor_details)
      );
      const hasAccessories = nonTailoredItems.some((i: any) => i.department === 'accessories');
      const hasClothes = nonTailoredItems.some((i: any) => i.department !== 'accessories');
      const isAccessoriesOnly = hasAccessories && !hasClothes && !hasTailorItems;

      const resolvedOrderType = hasRMItems && hasTailorItems
        ? 'combined_order'
        : hasTailorItems
        ? (enrichedItems.some((i: any) => i.tailor_details?.fabricSource === 'customer_provided') ? 'custom_own_fabric' : 'fabric_and_tailoring')
        : 'ready_made';

      const orderTypeLabelEn =
        resolvedOrderType === 'combined_order'
          ? hasAccessories && !hasClothes
            ? 'Combined Order (Others + Tailoring)'
            : 'Combined Order (Ready-Made + Tailoring)'
          : resolvedOrderType === 'fabric_and_tailoring'
          ? 'Shop Fabric + Tailoring'
          : resolvedOrderType === 'custom_own_fabric'
          ? 'Own Fabric Tailoring'
          : isAccessoriesOnly
          ? 'Others'
          : hasAccessories && hasClothes
          ? 'Clothes & Others'
          : 'Ready-Made Clothing';

      const orderTypeLabelBn =
        resolvedOrderType === 'combined_order'
          ? hasAccessories && !hasClothes
            ? 'একীভূত অর্ডার (অন্যান্য + টেইলারিং)'
            : 'একীভূত অর্ডার (রেডিমেড + টেইলারিং)'
          : resolvedOrderType === 'fabric_and_tailoring'
          ? 'দোকানের কাপড় + সেলাই'
          : resolvedOrderType === 'custom_own_fabric'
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

      const settings = db.getData().settings;
      const pricingInfo = resolveDeliveryPricing({
        district: matchedRM.district,
        thana: matchedRM.thana,
        area: matchedRM.area,
        freePickupZoneId: (matchedRM as any).free_pickup_zone_id,
        oxygenZoneId: (matchedRM as any).oxygen_zone_id,
        customerLat: (matchedRM as any).customer_lat,
        customerLng: (matchedRM as any).customer_lng,
        orderSubtotal: Number(matchedRM.subtotal || matchedRM.total || 0),
        settings,
      });
      const deliveryEst = resolveEstimatedDeliveryDays({
        hasTailoredItems: hasTailorItems,
        isMixedOrder: hasRMItems && hasTailorItems,
        deliveryPreference: matchedRM.delivery_preference || 'combined',
        tier: pricingInfo.tier,
        stitchingDays: settings?.standardDays,
      });

      const canonicalRM = resolveCanonicalOrderState(matchedRM, true);
      const grandTotal = canonicalRM.totalAmount;
      const rawPaid = canonicalRM.paidAmount;
      const rawDue = canonicalRM.dueAmount;
      const resolvedTrackPayStatus =
        canonicalRM.isCancelled && rawPaid === 0 && !canonicalRM.isRefunded
          ? 'unpaid'
          : canonicalRM.paymentStatus;

      matchedOrder = {
        id: matchedRM.id,
        orderNumber: matchedRM.order_number,
        orderType: resolvedOrderType,
        orderTypeLabelEn,
        orderTypeLabelBn,
        hasAccessories,
        isAccessoriesOnly,
        customerName: matchedRM.customer_name,
        customerPhone: matchedRM.customer_phone,
        customerEmail: matchedRM.customer_email,
        createdAt: matchedRM.created_at,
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
        deliveryPreference: matchedRM.delivery_preference || 'combined',
        pickupSchedule: matchedRM.pickup_schedule || null,
        childTailoringOrders: childWorkshopOrders,
        pickupAddress: {
          fullName: matchedRM.customer_name,
          phone: matchedRM.customer_phone,
          division: matchedRM.district,
          district: matchedRM.district,
          thana: matchedRM.thana || '',
          area: matchedRM.area || matchedRM.district,
          streetAddress: matchedRM.delivery_address
        },
        deliveryUrgency: matchedRM.delivery_method || 'standard',
        deliveryTier: pricingInfo.tier,
        deliveryMode: (matchedRM as any).deliveryMode || (pricingInfo.tier === 'local_zone' ? 'local_rider' : 'nationwide_courier'),
        courierName: (matchedRM as any).courierName || (matchedRM as any).courier_name || '',
        courierTrackingNumber: (matchedRM as any).courierTrackingNumber || (matchedRM as any).tracking_number || (matchedRM as any).trackingNumber || '',
        estimatedDeliveryDate: new Date(new Date(matchedRM.created_at).getTime() + deliveryEst.maxDays * 86400000).toISOString(),
        estimatedDeliveryLabelEn: deliveryEst.labelEn,
        estimatedDeliveryLabelBn: deliveryEst.labelBn,
        deliveryFee: Number(matchedRM.delivery_fee ?? 0),
        doorstepPickupFee: Number(matchedRM.delivery_fee ?? 0),
        discountAmount: Number(matchedRM.discount ?? 0),
        appliedPromoCode: matchedRM.coupon_code || undefined,
        notes: matchedRM.notes || '',
        grandTotal,
        paidAmount: rawPaid,
        advancePaid: rawPaid,
        balanceDue: rawDue,
        dueAmount: rawDue,
        refundAmount: canonicalRM.refundAmount,
        isCancelled: canonicalRM.isCancelled,
        isRefunded: canonicalRM.isRefunded,
        advanceOption: (matchedRM as any).advance_option || 'full',
        payableAmount: Number((matchedRM as any).payable_amount ?? (rawDue > 0 ? rawDue : grandTotal)),
        paymentMethod: matchedRM.payment_method,
        paymentStatus: resolvedTrackPayStatus,
        manualPaymentProof: (matchedRM as any).manualPaymentProof || undefined,
        paymentExpiresAt: (matchedRM as any).paymentExpiresAt || undefined,
        currentStage:
          String(matchedRM.order_status || '').toLowerCase() === 'payment pending'
            ? 'payment_pending'
            : mapReadyMadeStatusToStage(matchedRM.order_status),
        rawOrderStatus: matchedRM.order_status,
        isReadyMade: true,
        statusHistory: matchedRM.status_history?.map(h => ({
          stage: mapReadyMadeStatusToStage(h.status),
          timestamp: h.timestamp,
          noteEn: h.note,
          noteBn: h.note
        })) || [
          {
            stage: 'fabric_received_at_shop',
            timestamp: matchedRM.created_at,
            noteEn: `Order confirmed (${matchedRM.order_status})`,
            noteBn: `অর্ডার কনফার্ম হয়েছে (${matchedRM.order_status})`
          }
        ]
      };
      matchedOrder.trackingToken = (matchedRM as any).tracking_token;
    }

  if (!matchedOrder) {
    return respondTrackFailure(res, guardKeys);
  }

  if (!matchedOrder.orderType) {
    matchedOrder.orderType = matchedOrder.isReadyMade
      ? 'ready_made'
      : matchedOrder.fabricDetails?.fabricSource === 'shop_fabric'
      ? 'fabric_and_tailoring'
      : 'custom_own_fabric';
  }

  // Verify bespoke order authorization (opaque tracking token OR authenticated owner/admin/staff)
  if (!matchedOrder.isReadyMade) {
    const targetPhoneForAuth = matchedOrder.customerPhone || matchedOrder.pickupAddress?.phone || '';
    const storedBespokeToken = matchedOrder.trackingToken as string | undefined;
    const tokenMatches = trackTokenQuery
      ? verifyOrderTrackToken(trackTokenQuery, matchedOrder.orderNumber, storedBespokeToken).valid
      : false;
    const ownerMatches = Boolean(
      req.user &&
        (isStaffOrAdmin ||
          (matchedOrder.userId && req.user.id === matchedOrder.userId) ||
          (req.user.phone && phonesMatchStrict(req.user.phone, targetPhoneForAuth)))
    );
    const optionalPhoneConsistent =
      !phoneQuery ||
      phonesMatchStrict(phoneQuery, matchedOrder.customerPhone) ||
      phonesMatchStrict(phoneQuery, matchedOrder.pickupAddress?.phone);

    if ((!tokenMatches && !ownerMatches) || !optionalPhoneConsistent) {
      return respondTrackFailure(res, guardKeys);
    }
  }

  // Clear progressive failure counters on verified lookup
  clearFailureGuard(guardKeys);

  // Enrich bespoke tailoring orders with canonical payment balance & estimated delivery labels
  if (!matchedOrder.isReadyMade) {
    const settings = db.getData().settings;
    const addr = matchedOrder.deliverySameAsPickup === false && matchedOrder.deliveryAddress
      ? matchedOrder.deliveryAddress
      : matchedOrder.pickupAddress;
    const pricingInfo = resolveDeliveryPricing({
      district: addr?.district || addr?.division || 'Chattogram',
      thana: addr?.thana,
      area: addr?.area,
      freePickupZoneId: addr?.freePickupZoneId,
      oxygenZoneId: addr?.oxygenZoneId,
      customerLat: addr?.customerLat,
      customerLng: addr?.customerLng,
      orderSubtotal: Number(matchedOrder.grandTotal || 0),
      settings,
    });
    const deliveryEst = resolveEstimatedDeliveryDays({
      hasTailoredItems: true,
      isMixedOrder: false,
      deliveryPreference: 'combined',
      tier: pricingInfo.tier,
      stitchingDays: settings?.standardDays,
    });
    const canonicalBespoke = resolveCanonicalOrderState(matchedOrder, false);
    const paidAmt = canonicalBespoke.paidAmount;
    const dueAmt = canonicalBespoke.dueAmount;
    const resolvedTrackPayStatus =
      canonicalBespoke.isCancelled && paidAmt === 0 && !canonicalBespoke.isRefunded
        ? 'unpaid'
        : canonicalBespoke.paymentStatus;

    matchedOrder = {
      ...matchedOrder,
      deliveryTier: pricingInfo.tier,
      deliveryFee: Number(matchedOrder.doorstepPickupFee ?? matchedOrder.deliveryFee ?? 0),
      paidAmount: paidAmt,
      advancePaid: paidAmt,
      balanceDue: dueAmt,
      dueAmount: dueAmt,
      refundAmount: canonicalBespoke.refundAmount,
      isCancelled: canonicalBespoke.isCancelled,
      isRefunded: canonicalBespoke.isRefunded,
      paymentStatus: resolvedTrackPayStatus,
      notes: matchedOrder.tailorNotes || matchedOrder.fabricDetails?.specialInstructions || matchedOrder.notes || '',
      estimatedDeliveryLabelEn: matchedOrder.estimatedDeliveryLabelEn || deliveryEst.labelEn,
      estimatedDeliveryLabelBn: matchedOrder.estimatedDeliveryLabelBn || deliveryEst.labelBn,
    };
  }

  const persistedToken = matchedOrder.trackingToken || signOrderTrackToken(matchedOrder.orderNumber);

  // Return tracked order details with current stage, milestone history, and concierge info
  res.json({
    found: true,
    trackToken: persistedToken,
    order: stripPublicOrderCosts(matchedOrder)
  });
}

ordersRouter.get('/track', optionalAuth, handleTrackOrder);
ordersRouter.post('/track', optionalAuth, handleTrackOrder);

/**
 * POST /api/orders/track/cancel
 * Guest & Customer self-service order cancellation verified by opaque trackToken or authenticated account.
 */
ordersRouter.post('/track/cancel', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
  const orderIdQuery = String(req.body?.orderId || req.body?.orderNumber || '').trim();
  let phoneQuery = String(req.body?.phone || req.body?.customerPhone || '').trim();
  const trackTokenQuery = String(req.body?.trackToken || req.body?.track_token || '').trim();
  const reason = req.body?.reason;

  let verifiedByTrackToken = false;
  if (trackTokenQuery && orderIdQuery) {
    const cleanId = orderIdQuery.toLowerCase();
    const foundRM = db.getReadyMadeOrders().find(
      ro => (ro.order_number || '').toLowerCase() === cleanId || (ro.id || '').toLowerCase() === cleanId
    );
    const foundBespoke = !foundRM
      ? db.getData().orders.find(
          o => (o.orderNumber || '').toLowerCase() === cleanId || (o.id || '').toLowerCase() === cleanId
        )
      : null;
    const candidatePhone = foundRM?.customer_phone || foundBespoke?.customerPhone || foundBespoke?.pickupAddress?.phone || '';
    const candidateNum = foundRM?.order_number || foundBespoke?.orderNumber || orderIdQuery;
    const storedTok = (foundRM as any)?.tracking_token || foundBespoke?.trackingToken;
    if (verifyOrderTrackToken(trackTokenQuery, candidateNum, storedTok).valid) {
      verifiedByTrackToken = true;
      if (candidatePhone) phoneQuery = candidatePhone;
    }
  }

  if (!orderIdQuery || (!verifiedByTrackToken && !req.user)) {
    return res.status(400).json({
      error: 'A valid tracking token or signed-in account is required to cancel this order.',
      code: 'MISSING_VERIFICATION',
    });
  }

  const result = executeCustomerOrderCancellation({
    orderIdOrNumber: orderIdQuery,
    customerUser: req.user?.role === 'customer' ? req.user : null,
    guestPhone: phoneQuery || undefined,
    verifiedByTrackToken,
    reason,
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

// GET /api/orders/:orderNumber
// Strictly protected: Requires authentication (admin/staff or order owner) or opaque track_token verification for guests.
ordersRouter.get('/:orderNumber', optionalAuth, (req: AuthenticatedRequest, res: Response, next) => {
  const { orderNumber } = req.params;
  if (!orderNumber || orderNumber === 'track') return next();

  const cleanNum = orderNumber.trim().toLowerCase();
  const order = db.getData().orders.find(o => 
    (o.orderNumber && o.orderNumber.toLowerCase() === cleanNum) ||
    (o.id && o.id.toLowerCase() === cleanNum)
  );

  const rmOrder = !order ? db.getReadyMadeOrders().find(ro =>
    ro.order_number.toLowerCase() === cleanNum ||
    ro.id.toLowerCase() === cleanNum
  ) : null;

  const targetOrder = order || rmOrder;

  if (!targetOrder) {
    return res.status(404).json(GENERIC_TRACK_FAILURE_PAYLOAD);
  }

  // 1. Isolated fictional demo orders are accessible for interactive simulation
  if (targetOrder.isDemo || targetOrder.isFictionalDemo || (targetOrder.orderNumber && targetOrder.orderNumber.startsWith('DEMO-'))) {
    return res.json({ success: true, order: stripPublicOrderCosts(targetOrder), isDemo: true, isReadyMade: !!rmOrder });
  }

  // 2. Authorized Admin or Staff can view any order
  if (req.user && (req.user.role === 'admin' || req.user.role === 'staff')) {
    return res.json({ success: true, order: targetOrder, isReadyMade: !!rmOrder });
  }

  // 3. Authenticated customer who owns this order
  const orderUserId = targetOrder.userId || targetOrder.customer_id;
  if (req.user && orderUserId && req.user.id === orderUserId) {
    return res.json({ success: true, order: stripPublicOrderCosts(targetOrder), isReadyMade: !!rmOrder });
  }

  // 4. Authenticated customer whose registered phone matches
  const targetPhone = targetOrder.customerPhone || targetOrder.pickupAddress?.phone || targetOrder.customer_phone || '';
  const targetOrderNum = targetOrder.orderNumber || targetOrder.order_number || orderNumber;
  if (req.user && req.user.phone && phonesMatchStrict(req.user.phone, targetPhone)) {
    return res.json({ success: true, order: stripPublicOrderCosts(targetOrder), isReadyMade: !!rmOrder });
  }

  // 5. Opaque per-order tracking token (or signed payment-return token)
  const storedOrderToken = targetOrder.trackingToken || (targetOrder as any).tracking_token;
  const providedTrackToken = String(req.query.track_token || req.query.trackToken || req.headers['x-track-token'] || '');
  if (providedTrackToken && verifyOrderTrackToken(providedTrackToken, targetOrderNum, storedOrderToken).valid) {
    return res.json({ success: true, order: stripPublicOrderCosts(targetOrder), isReadyMade: !!rmOrder });
  }

  // Privacy protection: Unauthenticated guest without valid opaque tracking token is blocked
  return res.status(404).json(GENERIC_TRACK_FAILURE_PAYLOAD);
});
