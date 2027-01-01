import type { FreePickupZone } from '../types/tailor';
import {
  DELIVERY_ESTIMATES,
  DELIVERY_FEE_CONFIG,
  DeliveryOrderType,
  calculateDeliveryCharge,
  isChattogramDistrict as isChattogramDistrictFromConfig,
  isDhakaDistrict as isDhakaDistrictFromConfig,
  resolveEffectiveDeliveryConfig,
} from '../config/deliveryFees';

export const DEFAULT_SHOP_LAT = 22.3918; // Oxygen Mor, Bayazid Bostami, Chattogram
export const DEFAULT_SHOP_LNG = 91.8215;
export const DEFAULT_SERVICE_RADIUS_KM = 3.0;

export interface OxygenZone {
  id: string;
  nameEn: string;
  nameBn: string;
  thanaId: string;
  lat: number;
  lng: number;
  approxDistanceKm: number;
}

export const OXYGEN_CHATTOGRAM_ZONES: OxygenZone[] = [
  // Within ~3 km of Oxygen Mor, Chattogram
  {
    id: 'oxygen_mor',
    nameEn: 'Oxygen Mor & Bayazid Bostami Center',
    nameBn: 'অক্সিজেন মোড় ও বায়েজিদ বোস্তামী কেন্দ্র',
    thanaId: 'oxygen_bayazid',
    lat: 22.3918,
    lng: 91.8215,
    approxDistanceKm: 0.2,
  },
  {
    id: 'shershah_colony',
    nameEn: 'Shershah Colony & Journalist Housing',
    nameBn: 'শেরশাহ কলোনি ও সাংবাদিক হাউজিং',
    thanaId: 'oxygen_bayazid',
    lat: 22.3882,
    lng: 91.8165,
    approxDistanceKm: 0.65,
  },
  {
    id: 'kulgaon_baluchara',
    nameEn: 'Kulgaon & Baluchara Residential Area',
    nameBn: 'কুলগাঁও ও বালুচরা আবাসিক এলাকা',
    thanaId: 'kulgaon_baluchara',
    lat: 22.4025,
    lng: 91.8240,
    approxDistanceKm: 1.22,
  },
  {
    id: 'wazedia_amin_jute',
    nameEn: 'Wazedia & Amin Jute Mills Area',
    nameBn: 'ওয়াজেদিয়া ও আমিন জুট মিলস এলাকা',
    thanaId: 'oxygen_bayazid',
    lat: 22.3865,
    lng: 91.8295,
    approxDistanceKm: 1.01,
  },
  {
    id: 'jalalabad_cantonment',
    nameEn: 'Jalalabad & Cantonment Gate',
    nameBn: 'জালালাবাদ ও ক্যান্টনমেন্ট গেট',
    thanaId: 'oxygen_bayazid',
    lat: 22.3985,
    lng: 91.8085,
    approxDistanceKm: 1.53,
  },
  {
    id: 'polytechnic_nasirabad_ind',
    nameEn: 'Chattogram Polytechnic & Nasirabad Housing',
    nameBn: 'চট্টগ্রাম পলিটেকনিক ও নাসিরাবাদ হাউজিং',
    thanaId: 'panchlaish',
    lat: 22.3762,
    lng: 91.8195,
    approxDistanceKm: 1.75,
  },
  {
    id: 'ruby_gate_2no_gate',
    nameEn: 'Ruby Gate & 2 No. Gate North',
    nameBn: 'রুবি গেট ও ২ নং গেট উত্তর',
    thanaId: 'muradpur_2nogate',
    lat: 22.3712,
    lng: 91.8235,
    approxDistanceKm: 2.30,
  },
  {
    id: 'atrar_depot_hamjarbag',
    nameEn: 'Aturar Depot & Hamjarbag',
    nameBn: 'আতুরার ডিপো ও হামজারবাগ',
    thanaId: 'muradpur_2nogate',
    lat: 22.3755,
    lng: 91.8355,
    approxDistanceKm: 2.31,
  },
  {
    id: 'chandranagar_hillview',
    nameEn: 'Chandranagar & Hillview R/A',
    nameBn: 'চন্দ্রনগর ও হিলভিউ আবাসিক এলাকা',
    thanaId: 'panchlaish',
    lat: 22.3735,
    lng: 91.8140,
    approxDistanceKm: 2.18,
  },

  // Outside 3 km radius in Chattogram (Ineligible for Customer-Owned Fabric Pickup, eligible for Website Fabric + Tailoring & Ready-Made)
  {
    id: 'muradpur_panchlaish',
    nameEn: 'Muradpur & Panchlaish R/A',
    nameBn: 'মুরাদপুর ও পাঁচলাইশ আবাসিক এলাকা',
    thanaId: 'panchlaish',
    lat: 22.3645,
    lng: 91.8325,
    approxDistanceKm: 3.24,
  },
  {
    id: 'gec_nasirabad',
    nameEn: 'GEC Circle & Nasirabad Commercial Area',
    nameBn: 'জিইসি মোড় ও নাসিরাবাদ বাণিজ্যিক এলাকা',
    thanaId: 'gec_nasirabad',
    lat: 22.3610,
    lng: 91.8225,
    approxDistanceKm: 3.43,
  },
  {
    id: 'gec_circle_khulshi',
    nameEn: 'Khulshi R/A & South Khulshi',
    nameBn: 'খুলশী আবাসিক এলাকা ও দক্ষিণ খুলশী',
    thanaId: 'khulshi',
    lat: 22.3590,
    lng: 91.8215,
    approxDistanceKm: 3.65,
  },
  {
    id: 'chawkbazar_jamalkhan',
    nameEn: 'Chawkbazar & Jamalkhan',
    nameBn: 'চকবাজার ও জামালখান',
    thanaId: 'chawkbazar_ctg',
    lat: 22.3525,
    lng: 91.8365,
    approxDistanceKm: 4.63,
  },
  {
    id: 'bahaddarhat_chandgaon',
    nameEn: 'Bahaddarhat & Chandgaon R/A',
    nameBn: 'বহদ্দারহাট ও চান্দগাঁও আবাসিক এলাকা',
    thanaId: 'chandgaon',
    lat: 22.3685,
    lng: 91.8520,
    approxDistanceKm: 4.07,
  },
  {
    id: 'agrabad_commercial',
    nameEn: 'Agrabad C/A & Double Mooring',
    nameBn: 'আগ্রাবাদ বাণিজ্যিক এলাকা ও ডবলমুরিং',
    thanaId: 'agrabad',
    lat: 22.3265,
    lng: 91.8115,
    approxDistanceKm: 7.33,
  },
  {
    id: 'kotwali_newmarket',
    nameEn: 'Kotwali & New Market',
    nameBn: 'কোতোয়ালী ও নিউ মার্কেট',
    thanaId: 'kotwali_ctg',
    lat: 22.3365,
    lng: 91.8365,
    approxDistanceKm: 6.34,
  },
  {
    id: 'halishahar_housing',
    nameEn: 'Halishahar Housing Estate',
    nameBn: 'হালিশহর হাউজিং এস্টেট',
    thanaId: 'halishahar',
    lat: 22.3295,
    lng: 91.7850,
    approxDistanceKm: 7.88,
  },
  {
    id: 'hathazari_university',
    nameEn: 'Hathazari & CU Gate Area',
    nameBn: 'হাটহাজারী ও চবি গেট এলাকা',
    thanaId: 'hathazari',
    lat: 22.4780,
    lng: 91.8120,
    approxDistanceKm: 9.63,
  },
  {
    id: 'patenga_airport',
    nameEn: 'Patenga & CEPZ Area',
    nameBn: 'পতেঙ্গা ও সিইপিজেড এলাকা',
    thanaId: 'patenga',
    lat: 22.2635,
    lng: 91.7915,
    approxDistanceKm: 14.59,
  },
  {
    id: 'sitakunda_upazila',
    nameEn: 'Sitakunda',
    nameBn: 'সীতাকুণ্ড',
    thanaId: 'sitakunda',
    lat: 22.6195,
    lng: 91.6615,
    approxDistanceKm: 30.20,
  },
  {
    id: 'patiya_upazila',
    nameEn: 'Patiya',
    nameBn: 'পটিয়া',
    thanaId: 'patiya',
    lat: 22.2950,
    lng: 91.9790,
    approxDistanceKm: 19.45,
  },
];

export function calculateHaversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371; // Earth radius in km
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 100) / 100;
}

export interface StoreFreeZoneEvaluation {
  hasCoordinates: boolean;
  isInsideFreeZone: boolean;
  distanceKm: number | null;
  radiusKm: number;
}

export function evaluateStoreFreeZone(
  customerLat: number | undefined | null,
  customerLng: number | undefined | null,
  shopLat?: number | null,
  shopLng?: number | null,
  radiusKm?: number | null
): StoreFreeZoneEvaluation {
  const safeShopLat =
    typeof shopLat === 'number' && Number.isFinite(shopLat) ? shopLat : DEFAULT_SHOP_LAT;
  const safeShopLng =
    typeof shopLng === 'number' && Number.isFinite(shopLng) ? shopLng : DEFAULT_SHOP_LNG;
  const safeRadiusKm =
    typeof radiusKm === 'number' && Number.isFinite(radiusKm) && radiusKm > 0
      ? radiusKm
      : DEFAULT_SERVICE_RADIUS_KM;

  if (
    typeof customerLat !== 'number' ||
    typeof customerLng !== 'number' ||
    !Number.isFinite(customerLat) ||
    !Number.isFinite(customerLng)
  ) {
    return {
      hasCoordinates: false,
      isInsideFreeZone: false,
      distanceKm: null,
      radiusKm: safeRadiusKm,
    };
  }

  const distanceKm = calculateHaversineDistanceKm(safeShopLat, safeShopLng, customerLat, customerLng);
  return {
    hasCoordinates: true,
    isInsideFreeZone: distanceKm <= safeRadiusKm,
    distanceKm,
    radiusKm: safeRadiusKm,
  };
}

export interface AdminServiceAreaEvaluation extends StoreFreeZoneEvaluation {
  matchedCustomZone?: {
    id: string;
    nameEn: string;
    nameBn?: string;
    customFee?: number;
  };
}

/**
 * Evaluates whether a pinned coordinate falls inside the admin-customized service area:
 * either inside the store's main radius OR inside any admin-enabled custom pickup zone circle.
 */
export function evaluateAdminServiceArea(
  customerLat: number | undefined | null,
  customerLng: number | undefined | null,
  shopLat?: number | null,
  shopLng?: number | null,
  radiusKm?: number | null,
  configuredZones?: Array<{
    id: string;
    nameEn: string;
    nameBn?: string;
    lat?: number;
    lng?: number;
    enabled?: boolean;
    zoneRadiusKm?: number;
    customFee?: number;
  }> | null
): AdminServiceAreaEvaluation {
  const base = evaluateStoreFreeZone(customerLat, customerLng, shopLat, shopLng, radiusKm);
  if (!base.hasCoordinates || typeof customerLat !== 'number' || typeof customerLng !== 'number') {
    return base;
  }

  const enabledZones = Array.isArray(configuredZones)
    ? configuredZones.filter(
        (z) =>
          z.enabled !== false &&
          typeof z.lat === 'number' &&
          Number.isFinite(z.lat) &&
          typeof z.lng === 'number' &&
          Number.isFinite(z.lng)
      )
    : [];

  let matchedCustomZone: AdminServiceAreaEvaluation['matchedCustomZone'];
  let bestZoneDist = Infinity;

  for (const z of enabledZones) {
    const zRadius =
      typeof z.zoneRadiusKm === 'number' && Number.isFinite(z.zoneRadiusKm) && z.zoneRadiusKm > 0
        ? z.zoneRadiusKm
        : 1.0;
    const distToZone = calculateHaversineDistanceKm(z.lat!, z.lng!, customerLat, customerLng);
    if (distToZone <= zRadius && distToZone < bestZoneDist) {
      bestZoneDist = distToZone;
      matchedCustomZone = {
        id: z.id,
        nameEn: z.nameEn,
        nameBn: z.nameBn,
        customFee: z.customFee,
      };
    }
  }

  return {
    ...base,
    isInsideFreeZone: base.isInsideFreeZone || Boolean(matchedCustomZone),
    matchedCustomZone,
  };
}

export interface PickupValidationInput {
  division?: string;
  district?: string;
  thana?: string;
  area?: string;
  streetAddress?: string;
  customerLat?: number;
  customerLng?: number;
  zoneId?: string;
  shopLat?: number;
  shopLng?: number;
  maxRadiusKm?: number;
  configuredZones?: FreePickupZone[] | null;
}

export interface PickupValidationResult {
  eligible: boolean;
  distanceKm: number;
  maxRadiusKm: number;
  reasonEn: string;
  reasonBn: string;
  zoneNameEn?: string;
  zoneNameBn?: string;
}

export function validatePickupEligibility(
  input: PickupValidationInput
): PickupValidationResult {
  const shopLat =
    typeof input.shopLat === 'number' && !Number.isNaN(input.shopLat)
      ? input.shopLat
      : DEFAULT_SHOP_LAT;
  const shopLng =
    typeof input.shopLng === 'number' && !Number.isNaN(input.shopLng)
      ? input.shopLng
      : DEFAULT_SHOP_LNG;
  const maxRadiusKm =
    typeof input.maxRadiusKm === 'number' && input.maxRadiusKm > 0
      ? input.maxRadiusKm
      : DEFAULT_SERVICE_RADIUS_KM;

  const districtNormalized = (input.district || '').toLowerCase().trim();
  const isChattogram = districtNormalized
    ? isChattogramDistrictValue(input.district)
    : isChattogramDistrictValue(input.division);

  if (!isChattogram) {
    return {
      eligible: false,
      distanceKm: 185.0,
      maxRadiusKm,
      reasonEn: `Customer-owned fabric pickup is strictly limited to within ${maxRadiusKm} km of our Oxygen, Chattogram workshop. For outside districts, please select Website Fabric + Tailoring or Ready-Made Clothing for nationwide courier delivery.`,
      reasonBn: `নিজস্ব কাপড় পিকআপ সেবা শুধুমাত্র আমাদের অক্সিজেন, চট্টগ্রাম ওয়ার্কশপের ${maxRadiusKm} কি.মি. এরিয়ার মধ্যে সীমাবদ্ধ। অন্যান্য জেলার জন্য অনুগ্রহ করে ওয়েবসাইটের ফেব্রিক + টেইলারিং অথবা রেডিমেড পোশাক নির্বাচন করুন (সারাদেশে কুরিয়ার ডেলিভারি)।`,
    };
  }

  const enabledConfiguredZones = resolveConfiguredFreePickupZones(input.configuredZones).filter(
    (z) => z.enabled !== false
  );

  const thanaNormalized = (input.thana || '').toLowerCase().trim();
  const zoneByThana = thanaNormalized
    ? OXYGEN_CHATTOGRAM_ZONES.find(
        (z) => z.thanaId === thanaNormalized || z.id === thanaNormalized
      )
    : undefined;
  const configuredByThana = thanaNormalized
    ? enabledConfiguredZones.find(
        (z) =>
          (z.thanaId || '').toLowerCase().trim() === thanaNormalized ||
          z.id.toLowerCase().trim() === thanaNormalized
      )
    : undefined;

  const zoneIdNorm = (input.zoneId || '').trim();
  const configuredById = zoneIdNorm
    ? enabledConfiguredZones.find((z) => z.id === zoneIdNorm)
    : undefined;
  const zoneById = zoneIdNorm
    ? OXYGEN_CHATTOGRAM_ZONES.find((z) => z.id === zoneIdNorm)
    : undefined;

  // Anti-spoofing guard: if an explicit thana is provided and maps exclusively to an out-of-range zone (> maxRadiusKm),
  // do not allow stale or spoofed zoneId/coordinates to override it unless the thana has at least one eligible zone
  // (either within maxRadiusKm or explicitly enabled by Admin).
  const anyEligibleZoneInThana = thanaNormalized
    ? Boolean(configuredByThana) ||
      OXYGEN_CHATTOGRAM_ZONES.some(
        (z) =>
          (z.thanaId === thanaNormalized || z.id === thanaNormalized) &&
          calculateHaversineDistanceKm(shopLat, shopLng, z.lat, z.lng) <= maxRadiusKm
      )
    : true;

  const matchedZoneMeta = configuredById || zoneById || configuredByThana || zoneByThana;
  let lat = input.customerLat;
  let lng = input.customerLng;

  if (thanaNormalized && zoneByThana && !anyEligibleZoneInThana) {
    lat = zoneByThana.lat;
    lng = zoneByThana.lng;
  } else if (
    (typeof lat !== 'number' || Number.isNaN(lat) || typeof lng !== 'number' || Number.isNaN(lng)) &&
    matchedZoneMeta
  ) {
    if (
      typeof matchedZoneMeta.lat === 'number' &&
      !Number.isNaN(matchedZoneMeta.lat) &&
      typeof matchedZoneMeta.lng === 'number' &&
      !Number.isNaN(matchedZoneMeta.lng)
    ) {
      lat = matchedZoneMeta.lat;
      lng = matchedZoneMeta.lng;
    } else if (configuredById || configuredByThana) {
      // Admin-configured custom zone without explicit lat/lng is explicitly eligible
      const adminZone = configuredById || configuredByThana!;
      const approxDist =
        typeof adminZone.approxDistanceKm === 'number' && Number.isFinite(adminZone.approxDistanceKm)
          ? adminZone.approxDistanceKm
          : 1.0;
      return {
        eligible: true,
        distanceKm: approxDist,
        maxRadiusKm,
        zoneNameEn: adminZone.nameEn,
        zoneNameBn: adminZone.nameBn,
        reasonEn: `${adminZone.nameEn} is an active pickup & local delivery zone.`,
        reasonBn: `${adminZone.nameBn} একটি নির্ধারিত পিকআপ ও লোকাল ডেলিভারি এলাকা।`,
      };
    }
  }

  if (typeof lat === 'number' && typeof lng === 'number' && !Number.isNaN(lat) && !Number.isNaN(lng)) {
    const areaEval = evaluateAdminServiceArea(
      lat,
      lng,
      shopLat,
      shopLng,
      maxRadiusKm,
      enabledConfiguredZones
    );
    const distanceKm = areaEval.distanceKm;
    const isAdminSelectedZone =
      Boolean(configuredById) && !(thanaNormalized && zoneByThana && !anyEligibleZoneInThana);

    if (areaEval.isInsideFreeZone || isAdminSelectedZone) {
      const resolvedZoneNameEn = areaEval.matchedCustomZone?.nameEn || matchedZoneMeta?.nameEn;
      const resolvedZoneNameBn = areaEval.matchedCustomZone?.nameBn || matchedZoneMeta?.nameBn;
      return {
        eligible: true,
        distanceKm,
        maxRadiusKm,
        zoneNameEn: resolvedZoneNameEn,
        zoneNameBn: resolvedZoneNameBn,
        reasonEn: areaEval.matchedCustomZone
          ? `${areaEval.matchedCustomZone.nameEn} is an active local pickup zone (${distanceKm.toFixed(2)} km from workshop).`
          : `Address is ${distanceKm.toFixed(2)} km from Oxygen Workshop (within ${maxRadiusKm} km pickup & local delivery zone).`,
        reasonBn: areaEval.matchedCustomZone
          ? `${areaEval.matchedCustomZone.nameBn} একটি নির্ধারিত লোকাল পিকআপ এলাকা (ওয়ার্কশপ থেকে ${distanceKm.toFixed(2)} কি.মি.)।`
          : `আপনার ঠিকানা অক্সিজেন ওয়ার্কশপ থেকে ${distanceKm.toFixed(2)} কি.মি. দূরে (${maxRadiusKm} কি.মি. হোম পিকআপ ও ডেলিভারি এরিয়ার ভেতরে)।`,
      };
    }

    return {
      eligible: false,
      distanceKm,
      maxRadiusKm,
      zoneNameEn: matchedZoneMeta?.nameEn,
      zoneNameBn: matchedZoneMeta?.nameBn,
      reasonEn: `Your location is ${distanceKm.toFixed(2)} km from Oxygen, Chattogram, which exceeds our ${maxRadiusKm} km fabric pickup limit. Please choose Website Fabric + Tailoring or Ready-Made Clothing for delivery to your address.`,
      reasonBn: `আপনার অবস্থান অক্সিজেন, চট্টগ্রাম থেকে ${distanceKm.toFixed(2)} কি.মি. দূরে, যা আমাদের ${maxRadiusKm} কি.মি. কাপড় পিকআপ সীমার বাইরে। আপনার ঠিকানায় ডেলিভারির জন্য অনুগ্রহ করে ওয়েবসাইটের ফেব্রিক + টেইলারিং অথবা রেডিমেড পোশাক বেছে নিন।`,
    };
  }

  // If no coordinates and no recognized 3-km Oxygen zone or thana was provided, reject by default instead of assuming 0.5 km
  return {
    eligible: false,
    distanceKm: 8.5,
    maxRadiusKm,
    reasonEn: `Please select a verified local zone within ${maxRadiusKm} km of Oxygen, Chattogram or use GPS verification for customer-owned fabric pickup.`,
    reasonBn: `নিজস্ব কাপড় পিকআপের জন্য অনুগ্রহ করে অক্সিজেন, চট্টগ্রামের ${maxRadiusKm} কি.মি. এরিয়ার ভেতরে একটি নির্ধারিত জোন নির্বাচন করুন অথবা জিপিএস ভেরিফিকেশন ব্যবহার করুন।`,
  };
}

export const DEFAULT_LOCAL_DELIVERY_FEE = DELIVERY_FEE_CONFIG.tailoringPickupFee;
export const DEFAULT_CHATTOGRAM_DISTRICT_FEE = DELIVERY_FEE_CONFIG.chattogramLocalFee;
export const DEFAULT_DHAKA_DELIVERY_FEE = DELIVERY_FEE_CONFIG.dhakaFee;
export const DEFAULT_OUTSIDE_CHATTOGRAM_FEE = DELIVERY_FEE_CONFIG.outsideDhakaChattogramFee;

export type DeliveryPricingTier =
  | 'local_zone'
  | 'chattogram_district'
  | 'dhaka_district'
  | 'outside_chattogram';

export function isChattogramDistrictValue(district?: string | null): boolean {
  return isChattogramDistrictFromConfig(district);
}

export function isDhakaDistrictValue(district?: string | null): boolean {
  return isDhakaDistrictFromConfig(district);
}

export const DEFAULT_FREE_PICKUP_ZONES: FreePickupZone[] = OXYGEN_CHATTOGRAM_ZONES.filter(
  (z) => z.approxDistanceKm <= DEFAULT_SERVICE_RADIUS_KM
).map((z) => ({
  id: z.id,
  nameEn: z.nameEn,
  nameBn: z.nameBn,
  districtId: 'chattogram',
  thanaId: z.thanaId,
  enabled: true,
  lat: z.lat,
  lng: z.lng,
  approxDistanceKm: z.approxDistanceKm,
  zoneRadiusKm: 1.0,
}));

export function resolveConfiguredFreePickupZones(
  configured?: FreePickupZone[] | null
): FreePickupZone[] {
  return Array.isArray(configured) ? configured : DEFAULT_FREE_PICKUP_ZONES;
}

export function isFreePickupEligibleZone(zone: FreePickupZone): boolean {
  return zone.enabled !== false && (zone.customFee === undefined || Number(zone.customFee) === 0);
}

export function resolveZoneDeliveryFee(
  zone: FreePickupZone | undefined,
  fallbackFee: number
): number {
  if (!zone) return fallbackFee;
  if (typeof zone.customFee === 'number' && Number.isFinite(zone.customFee) && zone.customFee >= 0) {
    return zone.customFee;
  }
  return fallbackFee;
}

export function findMatchingConfiguredZone(
  configured: FreePickupZone[] | null | undefined,
  criteria: {
    freePickupZoneId?: string | null;
    selectedPickupZoneId?: string | null;
    oxygenZoneId?: string | null;
    district?: string | null;
    thana?: string | null;
    area?: string | null;
  },
  options?: { freeOnly?: boolean }
): FreePickupZone | undefined {
  if (
    criteria.freePickupZoneId === '__outside_local__' ||
    criteria.oxygenZoneId === '__outside_local__'
  ) {
    return undefined;
  }

  const allEnabled = resolveConfiguredFreePickupZones(configured).filter((z) => z.enabled !== false);
  const zones = options?.freeOnly ? allEnabled.filter(isFreePickupEligibleZone) : allEnabled;
  if (zones.length === 0) return undefined;

  const rawDistNorm = (criteria.district || '').trim().toLowerCase();
  const distNorm =
    rawDistNorm === 'chittagong' || rawDistNorm === 'চট্টগ্রাম' ? 'chattogram' : rawDistNorm;
  const districtMatches = (z: FreePickupZone) =>
    !distNorm || z.districtId.toLowerCase() === distNorm;

  const candidateIds = [
    criteria.freePickupZoneId,
    criteria.selectedPickupZoneId,
    criteria.oxygenZoneId,
  ]
    .map((v) => (v || '').trim())
    .filter(Boolean);

  for (const id of candidateIds) {
    const byId = zones.find((z) => z.id === id && districtMatches(z));
    if (byId) return byId;
  }

  // Fallback exact area name match within same district
  const areaNorm = (criteria.area || '').trim().toLowerCase();
  if (areaNorm) {
    const byName = zones.find(
      (z) =>
        districtMatches(z) &&
        (z.nameEn.toLowerCase() === areaNorm || z.nameBn === criteria.area)
    );
    if (byName) return byName;
  }

  // Fallback thana match within same district when customer selected a local-zone thana
  const thanaNorm = (criteria.thana || '').trim().toLowerCase();
  if (thanaNorm && candidateIds.length === 0) {
    const byThana = zones.find(
      (z) => districtMatches(z) && (z.thanaId || '').toLowerCase() === thanaNorm
    );
    if (byThana) return byThana;
  }

  return undefined;
}

export function findMatchingFreePickupZone(
  configured: FreePickupZone[] | null | undefined,
  criteria: {
    freePickupZoneId?: string | null;
    selectedPickupZoneId?: string | null;
    oxygenZoneId?: string | null;
    district?: string | null;
    thana?: string | null;
    area?: string | null;
  }
): FreePickupZone | undefined {
  return findMatchingConfiguredZone(configured, criteria, { freeOnly: true });
}

export interface DeliveryPricingInput {
  district?: string | null;
  thana?: string | null;
  area?: string | null;
  freePickupZoneId?: string | null;
  selectedPickupZoneId?: string | null;
  oxygenZoneId?: string | null;
  customerLat?: number | null;
  customerLng?: number | null;
  orderSubtotal?: number;
  orderType?: DeliveryOrderType;
  needsTailoringPickup?: boolean;
  settings?: {
    shopLat?: number | null;
    shopLng?: number | null;
    pickupServiceRadiusKm?: number | null;
    freePickupZones?: FreePickupZone[] | null;
    localPickupFee?: number | null;
    tailoringPickupFee?: number | null;
    chattogramCityDeliveryFee?: number | null;
    dhakaDeliveryFee?: number | null;
    nationwideCourierFee?: number | null;
    freeDeliveryAbove?: number | null;
    freePickupMinAmount?: number | null;
  } | null;
}

export interface DeliveryPricingResolution {
  tier: DeliveryPricingTier;
  isInsideLocalZone: boolean;
  isChattogramDistrict: boolean;
  isDhakaDistrict: boolean;
  fee: number;
  deliveryFeeOnly: number;
  pickupFee: number;
  baseTierFee: number;
  waivedByFreeMin: boolean;
  localFee: number;
  chattogramDistrictFee: number;
  dhakaFee: number;
  outsideChattogramFee: number;
  freeDeliveryAbove: number | null;
  distanceKm: number | null;
  matchedZone?: FreePickupZone;
}

/**
 * Authoritative universal free delivery threshold sourced from src/config/deliveryFees.ts.
 * Returns 0 when freeDeliveryAbove is disabled (null).
 */
export const FREE_DELIVERY_ORDER_THRESHOLD = DELIVERY_FEE_CONFIG.freeDeliveryAbove ?? 0;

/**
 * Unified delivery charge resolver shared by Cart Drawer, Ready-Made Checkout,
 * Shop-Fabric / Own-Fabric Tailoring, and server-side order creation.
 * Delegates fee computation strictly to `calculateDeliveryCharge` in `src/config/deliveryFees.ts`.
 */
export function resolveDeliveryPricing(input: DeliveryPricingInput): DeliveryPricingResolution {
  const settings = input.settings;
  const enabledZones = resolveConfiguredFreePickupZones(settings?.freePickupZones).filter(
    (z) => z.enabled !== false
  );

  const mapEval = evaluateAdminServiceArea(
    input.customerLat,
    input.customerLng,
    settings?.shopLat,
    settings?.shopLng,
    settings?.pickupServiceRadiusKm,
    enabledZones
  );

  const isExplicitlyOutsideLocal =
    input.freePickupZoneId === '__outside_local__' ||
    input.oxygenZoneId === '__outside_local__' ||
    (Boolean(input.district && input.district.trim()) &&
      !isChattogramDistrictValue(input.district));

  let isInsideLocalZone = false;
  let matchedZone: FreePickupZone | undefined;
  let distanceKm: number | null = mapEval.distanceKm;

  if (mapEval.hasCoordinates) {
    isInsideLocalZone = mapEval.isInsideFreeZone;
    if (mapEval.matchedCustomZone) {
      matchedZone = enabledZones.find((z) => z.id === mapEval.matchedCustomZone?.id);
    }
  } else {
    matchedZone = findMatchingConfiguredZone(settings?.freePickupZones, {
      freePickupZoneId: input.freePickupZoneId,
      selectedPickupZoneId: input.selectedPickupZoneId,
      oxygenZoneId: input.oxygenZoneId,
      district: input.district,
      thana: input.thana,
      area: input.area,
    });
    if (matchedZone) {
      isInsideLocalZone = true;
      if (typeof matchedZone.approxDistanceKm === 'number') {
        distanceKm = matchedZone.approxDistanceKm;
      }
    } else if (
      input.orderType === 'tailoring_own_fabric' &&
      !isExplicitlyOutsideLocal
    ) {
      // Own-fabric tailoring is only offered inside the 3km local service zone,
      // so in-radius delivery is FREE by default without requiring an extra tick.
      isInsideLocalZone = true;
    }
  }

  // If the customer matched a local Chattogram zone without passing district explicitly, treat as Chattogram
  const effectiveDistrict =
    input.district && input.district.trim()
      ? input.district
      : isInsideLocalZone
      ? 'Chattogram'
      : input.district;

  const calc = calculateDeliveryCharge({
    district: effectiveDistrict,
    subtotal: input.orderSubtotal ?? 0,
    orderType: input.orderType,
    needsTailoringPickup: input.needsTailoringPickup,
    isInsideLocalZone,
    settings,
  });

  const tier: DeliveryPricingTier = calc.isChattogramLocal
    ? isInsideLocalZone
      ? 'local_zone'
      : 'chattogram_district'
    : calc.isDhaka
    ? 'dhaka_district'
    : 'outside_chattogram';

  return {
    tier,
    isInsideLocalZone,
    isChattogramDistrict: calc.isChattogramLocal,
    isDhakaDistrict: calc.isDhaka,
    fee: calc.totalFee,
    deliveryFeeOnly: calc.deliveryFee,
    pickupFee: calc.pickupFee,
    baseTierFee: calc.baseDeliveryFee,
    waivedByFreeMin: calc.waivedByFreeThreshold,
    localFee: calc.config.tailoringPickupFee,
    chattogramDistrictFee: calc.config.chattogramLocalFee,
    dhakaFee: calc.config.dhakaFee,
    outsideChattogramFee: calc.config.outsideDhakaChattogramFee,
    freeDeliveryAbove: calc.freeDeliveryAbove,
    distanceKm,
    matchedZone,
  };
}

export interface CartTotalsSummaryInput {
  itemsSubtotal: number;
  discount?: number;
  extraSplitFee?: number;
  district?: string | null;
  thana?: string | null;
  area?: string | null;
  freePickupZoneId?: string | null;
  oxygenZoneId?: string | null;
  customerLat?: number | null;
  customerLng?: number | null;
  orderType?: DeliveryOrderType;
  needsTailoringPickup?: boolean;
  isInsideLocalZone?: boolean;
  settings?: DeliveryPricingInput['settings'];
}

export interface CartTotalsSummaryResult {
  subtotal: number;
  discount: number;
  /** Exact delivery + pickup fee when known or free; null when delivery depends on district not yet chosen */
  deliveryFee: number | null;
  pickupFee: number;
  isFreeDelivery: boolean;
  calculatedAtCheckout: boolean;
  /** Active free-delivery threshold, or null when free delivery threshold is disabled */
  freeDeliveryThreshold: number | null;
  /** Remaining BDT to unlock free delivery (0 when unlocked, null when threshold disabled) */
  remainingForFreeDelivery: number | null;
  /** Total including deliveryFee when known, or subtotal - discount when calculatedAtCheckout */
  total: number;
  pricing: DeliveryPricingResolution | null;
}

/**
 * Single shared calculator for Cart Drawer and Checkout totals so they never disagree.
 * Uses the exact rule from `src/config/deliveryFees.ts`.
 */
export function calculateCartTotalsSummary(
  input: CartTotalsSummaryInput
): CartTotalsSummaryResult {
  const config = resolveEffectiveDeliveryConfig(input.settings);
  const safeSubtotal = Math.max(0, Number(input.itemsSubtotal) || 0);
  const safeDiscount = Math.max(0, Math.min(safeSubtotal, Number(input.discount) || 0));
  const safeSplitExtra = Math.max(0, Number(input.extraSplitFee) || 0);
  const freeThreshold = config.freeDeliveryAbove;
  const remainingForFreeDelivery =
    freeThreshold === null ? null : Math.max(0, freeThreshold - safeSubtotal);

  // Own-fabric tailoring inside the 3km local zone is FREE by default on every surface
  // (Cart Drawer, Wizard, Checkout, Tracking) without requiring any checkbox tick.
  const isExplicitlyOutsideOwnFabric =
    input.isInsideLocalZone === false ||
    input.freePickupZoneId === '__outside_local__' ||
    input.oxygenZoneId === '__outside_local__' ||
    (Boolean(input.district && input.district.trim()) &&
      !isChattogramDistrictValue(input.district));

  if (input.orderType === 'tailoring_own_fabric' && !isExplicitlyOutsideOwnFabric) {
    const pricing = resolveDeliveryPricing({
      district: input.district || 'Chattogram',
      thana: input.thana,
      area: input.area,
      freePickupZoneId: input.freePickupZoneId,
      oxygenZoneId: input.oxygenZoneId,
      customerLat: input.customerLat,
      customerLng: input.customerLng,
      orderSubtotal: safeSubtotal,
      orderType: 'tailoring_own_fabric',
      needsTailoringPickup: input.needsTailoringPickup,
      settings: input.settings,
    });
    const fee = pricing.fee + safeSplitExtra;
    return {
      subtotal: safeSubtotal,
      discount: safeDiscount,
      deliveryFee: fee,
      pickupFee: pricing.pickupFee,
      isFreeDelivery: fee === 0,
      calculatedAtCheckout: false,
      freeDeliveryThreshold: freeThreshold,
      remainingForFreeDelivery: fee === 0 ? 0 : remainingForFreeDelivery,
      total: Math.max(0, safeSubtotal - safeDiscount + fee),
      pricing,
    };
  }

  const hasExplicitLocation = Boolean(
    (input.district && input.district.trim()) ||
      (typeof input.customerLat === 'number' &&
        Number.isFinite(input.customerLat) &&
        typeof input.customerLng === 'number' &&
        Number.isFinite(input.customerLng)) ||
      (input.freePickupZoneId && input.freePickupZoneId !== '__outside_local__') ||
      (input.oxygenZoneId && input.oxygenZoneId !== '__outside_local__')
  );

  // Universal free delivery when threshold is configured and met (applies to BOTH combined and split!)
  if (freeThreshold !== null && safeSubtotal >= freeThreshold) {
    const pricing = hasExplicitLocation
      ? resolveDeliveryPricing({
          district: input.district,
          thana: input.thana,
          area: input.area,
          freePickupZoneId: input.freePickupZoneId,
          oxygenZoneId: input.oxygenZoneId,
          customerLat: input.customerLat,
          customerLng: input.customerLng,
          orderSubtotal: safeSubtotal,
          orderType: input.orderType,
          needsTailoringPickup: input.needsTailoringPickup,
          settings: input.settings,
        })
      : null;

    const pickupCalc = calculateDeliveryCharge({
      district: input.district || 'Chattogram',
      subtotal: safeSubtotal,
      orderType: input.orderType,
      needsTailoringPickup: input.needsTailoringPickup,
      settings: input.settings,
    });

    const fee = pickupCalc.pickupFee;
    return {
      subtotal: safeSubtotal,
      discount: safeDiscount,
      deliveryFee: fee,
      pickupFee: pickupCalc.pickupFee,
      isFreeDelivery: fee === 0,
      calculatedAtCheckout: false,
      freeDeliveryThreshold: freeThreshold,
      remainingForFreeDelivery: 0,
      total: Math.max(0, safeSubtotal - safeDiscount + fee),
      pricing,
    };
  }

  // Below threshold (or no threshold) and district/location is known -> exact tier pricing
  if (hasExplicitLocation) {
    const pricing = resolveDeliveryPricing({
      district: input.district,
      thana: input.thana,
      area: input.area,
      freePickupZoneId: input.freePickupZoneId,
      oxygenZoneId: input.oxygenZoneId,
      customerLat: input.customerLat,
      customerLng: input.customerLng,
      orderSubtotal: safeSubtotal,
      orderType: input.orderType,
      needsTailoringPickup: input.needsTailoringPickup,
      settings: input.settings,
    });
    const fee = pricing.fee + safeSplitExtra;
    return {
      subtotal: safeSubtotal,
      discount: safeDiscount,
      deliveryFee: fee,
      pickupFee: pricing.pickupFee,
      isFreeDelivery: fee === 0,
      calculatedAtCheckout: false,
      freeDeliveryThreshold: freeThreshold,
      remainingForFreeDelivery,
      total: Math.max(0, safeSubtotal - safeDiscount + fee),
      pricing,
    };
  }

  // No district chosen yet: if all 3 district tiers happen to be identical, show the exact fee; otherwise "Calculated at checkout"
  const pickupCalc = calculateDeliveryCharge({
    district: 'Chattogram',
    subtotal: safeSubtotal,
    orderType: input.orderType,
    needsTailoringPickup: input.needsTailoringPickup,
    settings: input.settings,
  });

  if (
    config.chattogramLocalFee === config.dhakaFee &&
    config.dhakaFee === config.outsideDhakaChattogramFee
  ) {
    const fee = config.chattogramLocalFee + pickupCalc.pickupFee + safeSplitExtra;
    return {
      subtotal: safeSubtotal,
      discount: safeDiscount,
      deliveryFee: fee,
      pickupFee: pickupCalc.pickupFee,
      isFreeDelivery: fee === 0,
      calculatedAtCheckout: false,
      freeDeliveryThreshold: freeThreshold,
      remainingForFreeDelivery,
      total: Math.max(0, safeSubtotal - safeDiscount + fee),
      pricing: null,
    };
  }

  return {
    subtotal: safeSubtotal,
    discount: safeDiscount,
    deliveryFee: null,
    pickupFee: pickupCalc.pickupFee,
    isFreeDelivery: false,
    calculatedAtCheckout: true,
    freeDeliveryThreshold: freeThreshold,
    remainingForFreeDelivery,
    total: Math.max(0, safeSubtotal - safeDiscount),
    pricing: null,
  };
}

export interface MixedDeliverySplitPolicyInput {
  isMixedOrder: boolean;
  isInsideLocalZone: boolean;
  isChattogramDistrict: boolean;
  requestedPreference?: 'combined' | 'split';
  chattogramDistrictFee?: number;
  /** Order subtotal (items + customization, before coupon discount) for free-delivery threshold */
  orderSubtotal?: number;
  /** Active free-delivery threshold (defaults to DELIVERY_FEE_CONFIG.freeDeliveryAbove = 3000; pass null if disabled) */
  freeDeliveryAbove?: number | null;
  /** Base delivery fee for the selected zone (defaults to chattogramDistrictFee when in Chattogram) */
  baseZoneFee?: number;
  /** True when the tailoring parcel contains own-fabric tailoring */
  hasOwnFabricTailoring?: boolean;
  /** True when the tailoring parcel contains shop-fabric tailoring */
  hasShopFabricTailoring?: boolean;
}

export interface MixedDeliverySplitPolicyResult {
  canSplitReadyMadeFirst: boolean;
  effectivePreference: 'combined' | 'split';
  /** True when subtotal >= freeDeliveryAbove -> BOTH combined and split delivery are FREE (৳0) */
  freeByThreshold: boolean;
  /** Delivery charge for the ready-made / accessories parcel when split */
  readyMadeParcelFee: number;
  /** Delivery charge for the custom tailoring parcel when split (৳0 if freeByThreshold OR in-radius own-fabric only) */
  tailoringParcelFee: number;
  /** True when the tailoring parcel is FREE because it is own-fabric tailoring inside the 3km local zone */
  tailoringParcelIsOwnFabricFree: boolean;
  /** Total delivery charge if Combined Delivery is chosen */
  combinedDeliveryFee: number;
  /** Total delivery charge if Split Delivery is chosen */
  splitDeliveryFee: number;
  /** Difference between Split and Combined delivery fees (for UI comparison before choosing) */
  splitDeltaFee: number;
  /** Additional fee over combinedDeliveryFee for the currently selected effectivePreference */
  extraSplitFee: number;
  /** Authoritative total delivery fee for the currently selected effectivePreference */
  effectiveDeliveryFee: number;
}

/**
 * Authoritative mixed-order (Ready-Made + Tailoring) split delivery policy:
 * - Split allowed inside Chattogram District (including the 3km local zone).
 * - Outside Chattogram District -> always 'combined' (UI shows a clear combined-delivery explanation).
 * - Rule (a): If subtotal >= freeDeliveryAbove (৳3,000), BOTH combined AND split delivery are FREE (৳0).
 * - Rule (b): An in-radius own-fabric tailoring parcel is ALWAYS FREE (৳0), whether combined or split.
 * - Rule (c): Below threshold, split charges each parcel by its zone fee (৳0 for in-radius own-fabric parcel).
 */
export function resolveMixedDeliverySplitPolicy(
  input: MixedDeliverySplitPolicyInput
): MixedDeliverySplitPolicyResult {
  const canSplitReadyMadeFirst = Boolean(
    input.isMixedOrder && (input.isInsideLocalZone || input.isChattogramDistrict)
  );
  const effectivePreference: 'combined' | 'split' =
    canSplitReadyMadeFirst && input.requestedPreference === 'split' ? 'split' : 'combined';

  const districtFee =
    typeof input.chattogramDistrictFee === 'number' &&
    Number.isFinite(input.chattogramDistrictFee) &&
    input.chattogramDistrictFee >= 0
      ? input.chattogramDistrictFee
      : DEFAULT_CHATTOGRAM_DISTRICT_FEE;

  const zoneFee =
    typeof input.baseZoneFee === 'number' &&
    Number.isFinite(input.baseZoneFee) &&
    input.baseZoneFee >= 0
      ? input.baseZoneFee
      : districtFee;

  const threshold =
    input.freeDeliveryAbove === undefined
      ? DELIVERY_FEE_CONFIG.freeDeliveryAbove
      : input.freeDeliveryAbove;
  const safeSubtotal =
    typeof input.orderSubtotal === 'number' && Number.isFinite(input.orderSubtotal)
      ? Math.max(0, input.orderSubtotal)
      : 0;
  const freeByThreshold = threshold !== null && safeSubtotal >= threshold;

  const isPureOwnFabricTailoring =
    Boolean(input.hasOwnFabricTailoring) && !Boolean(input.hasShopFabricTailoring);
  const tailoringParcelIsOwnFabricFree =
    !freeByThreshold && Boolean(input.isInsideLocalZone) && isPureOwnFabricTailoring;

  if (!input.isMixedOrder) {
    const combinedDeliveryFee = freeByThreshold ? 0 : zoneFee;
    return {
      canSplitReadyMadeFirst: false,
      effectivePreference: 'combined',
      freeByThreshold,
      readyMadeParcelFee: combinedDeliveryFee,
      tailoringParcelFee: 0,
      tailoringParcelIsOwnFabricFree: false,
      combinedDeliveryFee,
      splitDeliveryFee: combinedDeliveryFee,
      splitDeltaFee: 0,
      extraSplitFee: 0,
      effectiveDeliveryFee: combinedDeliveryFee,
    };
  }

  const combinedDeliveryFee = freeByThreshold ? 0 : zoneFee;

  if (!canSplitReadyMadeFirst) {
    return {
      canSplitReadyMadeFirst: false,
      effectivePreference: 'combined',
      freeByThreshold,
      readyMadeParcelFee: combinedDeliveryFee,
      tailoringParcelFee: 0,
      tailoringParcelIsOwnFabricFree: false,
      combinedDeliveryFee,
      splitDeliveryFee: combinedDeliveryFee,
      splitDeltaFee: 0,
      extraSplitFee: 0,
      effectiveDeliveryFee: combinedDeliveryFee,
    };
  }

  const readyMadeParcelFee = freeByThreshold ? 0 : districtFee;
  const tailoringParcelFee =
    freeByThreshold || tailoringParcelIsOwnFabricFree ? 0 : districtFee;
  const splitDeliveryFee = readyMadeParcelFee + tailoringParcelFee;
  const splitDeltaFee = Math.max(0, splitDeliveryFee - combinedDeliveryFee);
  const extraSplitFee = effectivePreference === 'split' ? splitDeltaFee : 0;
  const effectiveDeliveryFee =
    effectivePreference === 'split' ? splitDeliveryFee : combinedDeliveryFee;

  return {
    canSplitReadyMadeFirst,
    effectivePreference,
    freeByThreshold,
    readyMadeParcelFee,
    tailoringParcelFee,
    tailoringParcelIsOwnFabricFree,
    combinedDeliveryFee,
    splitDeliveryFee,
    splitDeltaFee,
    extraSplitFee,
    effectiveDeliveryFee,
  };
}

export interface EstimatedDeliveryDaysInput {
  hasTailoredItems: boolean;
  isMixedOrder: boolean;
  deliveryPreference?: 'combined' | 'split';
  tier: DeliveryPricingTier;
  stitchingDays?: number;
}

export interface EstimatedDeliveryDaysResult {
  minDays: number;
  maxDays: number;
  labelEn: string;
  labelBn: string;
  isReadyMadeFirst: boolean;
}

/**
 * Unified delivery timeline estimator across Checkout, Order Confirmation, Tracking,
 * Shipping Policy, FAQ, and Product Pages — strictly driven by `DELIVERY_ESTIMATES`
 * in `src/config/deliveryFees.ts`.
 */
export function resolveEstimatedDeliveryDays(
  input: EstimatedDeliveryDaysInput
): EstimatedDeliveryDaysResult {
  const zoneKey =
    input.tier === 'dhaka_district'
      ? 'dhaka'
      : input.tier === 'outside_chattogram'
      ? 'outsideDhakaChattogram'
      : 'chattogramDistrict';

  // Pure Ready-Made or Fabric-only orders
  if (!input.hasTailoredItems) {
    const est = DELIVERY_ESTIMATES[zoneKey].readyMade;
    return {
      minDays: est.minDays,
      maxDays: est.maxDays,
      labelEn: est.labelEn,
      labelBn: est.labelBn,
      isReadyMadeFirst: false,
    };
  }

  // Mixed order inside Chattogram District with Ready-Made First ('split')
  if (
    input.isMixedOrder &&
    input.deliveryPreference === 'split' &&
    (input.tier === 'local_zone' || input.tier === 'chattogram_district')
  ) {
    const est = DELIVERY_ESTIMATES.chattogramDistrict.readyMade;
    return {
      minDays: est.minDays,
      maxDays: est.maxDays,
      labelEn: est.labelEn,
      labelBn: est.labelBn,
      isReadyMadeFirst: true,
    };
  }

  // Custom tailoring or combined mixed order — read strictly from DELIVERY_ESTIMATES[zoneKey].tailoring
  const est = DELIVERY_ESTIMATES[zoneKey].tailoring;
  return {
    minDays: est.minDays,
    maxDays: est.maxDays,
    labelEn: est.labelEn,
    labelBn: est.labelBn,
    isReadyMadeFirst: false,
  };
}


