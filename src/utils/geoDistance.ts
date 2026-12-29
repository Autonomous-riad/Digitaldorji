import type { FreePickupZone } from '../types/tailor';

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

export const DEFAULT_LOCAL_DELIVERY_FEE = 0;
export const DEFAULT_CHATTOGRAM_DISTRICT_FEE = 60;
export const DEFAULT_OUTSIDE_CHATTOGRAM_FEE = 130;

export type DeliveryPricingTier =
  | 'local_zone'
  | 'chattogram_district'
  | 'outside_chattogram';

export function isChattogramDistrictValue(district?: string | null): boolean {
  const norm = (district || '').toLowerCase().trim();
  if (!norm) return false;
  return (
    norm === 'chattogram' ||
    norm === 'chittagong' ||
    norm === 'চট্টগ্রাম' ||
    norm === 'chattogram district' ||
    norm === 'chittagong district'
  );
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
  settings?: {
    shopLat?: number | null;
    shopLng?: number | null;
    pickupServiceRadiusKm?: number | null;
    freePickupZones?: FreePickupZone[] | null;
    localPickupFee?: number | null;
    chattogramCityDeliveryFee?: number | null;
    nationwideCourierFee?: number | null;
    freePickupMinAmount?: number | null;
  } | null;
}

export interface DeliveryPricingResolution {
  tier: DeliveryPricingTier;
  isInsideLocalZone: boolean;
  isChattogramDistrict: boolean;
  fee: number;
  baseTierFee: number;
  waivedByFreeMin: boolean;
  localFee: number;
  chattogramDistrictFee: number;
  outsideChattogramFee: number;
  distanceKm: number | null;
  matchedZone?: FreePickupZone;
}

/**
 * Unified 3-tier delivery charge resolver shared by Shop Fabric Tailoring,
 * Ready-Made Garments checkout, and authoritative server-side order creation:
 *  1) Inside Admin Local Delivery Zone -> localPickupFee (default ৳0, customizable; free-min applies here only)
 *  2) Outside Local Zone, Within Chittagong District -> chattogramCityDeliveryFee (default ৳60, always charged)
 *  3) Outside Local Zone, Outside Chittagong District -> nationwideCourierFee (default ৳130, always charged)
 */
export const FREE_DELIVERY_ORDER_THRESHOLD = 3000;

export function resolveDeliveryPricing(input: DeliveryPricingInput): DeliveryPricingResolution {
  const settings = input.settings;
  const localFee =
    typeof settings?.localPickupFee === 'number' &&
    Number.isFinite(settings.localPickupFee) &&
    settings.localPickupFee >= 0
      ? settings.localPickupFee
      : DEFAULT_LOCAL_DELIVERY_FEE;
  const chattogramDistrictFee =
    typeof settings?.chattogramCityDeliveryFee === 'number' &&
    Number.isFinite(settings.chattogramCityDeliveryFee) &&
    settings.chattogramCityDeliveryFee >= 0
      ? settings.chattogramCityDeliveryFee
      : DEFAULT_CHATTOGRAM_DISTRICT_FEE;
  const outsideChattogramFee =
    typeof settings?.nationwideCourierFee === 'number' &&
    Number.isFinite(settings.nationwideCourierFee) &&
    settings.nationwideCourierFee >= 0
      ? settings.nationwideCourierFee
      : DEFAULT_OUTSIDE_CHATTOGRAM_FEE;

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

  let isInsideLocalZone = false;
  let matchedZone: FreePickupZone | undefined;
  let distanceKm: number | null = mapEval.distanceKm;

  if (mapEval.hasCoordinates) {
    // Priority 1: Map pin coordinates are authoritative when provided
    isInsideLocalZone = mapEval.isInsideFreeZone;
    if (mapEval.matchedCustomZone) {
      matchedZone = enabledZones.find((z) => z.id === mapEval.matchedCustomZone?.id);
    }
  } else {
    // Priority 2: Match enabled Admin local zone via dropdown/area/thana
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
    }
  }

  const isChattogramDistrict = isInsideLocalZone || isChattogramDistrictValue(input.district);
  const qualifiesForUniversalFreeDelivery =
    typeof input.orderSubtotal === 'number' &&
    Number.isFinite(input.orderSubtotal) &&
    input.orderSubtotal >= FREE_DELIVERY_ORDER_THRESHOLD;

  if (isInsideLocalZone) {
    const baseLocalFee = matchedZone
      ? resolveZoneDeliveryFee(matchedZone, localFee)
      : localFee;
    const freeMin = settings?.freePickupMinAmount;
    const qualifiesForLocalFreeMin =
      baseLocalFee > 0 &&
      typeof input.orderSubtotal === 'number' &&
      Number.isFinite(input.orderSubtotal) &&
      typeof freeMin === 'number' &&
      Number.isFinite(freeMin) &&
      freeMin >= 0 &&
      input.orderSubtotal >= freeMin;

    const waived = qualifiesForLocalFreeMin || (baseLocalFee > 0 && qualifiesForUniversalFreeDelivery);

    return {
      tier: 'local_zone',
      isInsideLocalZone: true,
      isChattogramDistrict: true,
      fee: waived ? 0 : baseLocalFee,
      baseTierFee: baseLocalFee,
      waivedByFreeMin: waived,
      localFee,
      chattogramDistrictFee,
      outsideChattogramFee,
      distanceKm,
      matchedZone,
    };
  }

  if (isChattogramDistrict) {
    return {
      tier: 'chattogram_district',
      isInsideLocalZone: false,
      isChattogramDistrict: true,
      fee: qualifiesForUniversalFreeDelivery ? 0 : chattogramDistrictFee,
      baseTierFee: chattogramDistrictFee,
      waivedByFreeMin: qualifiesForUniversalFreeDelivery && chattogramDistrictFee > 0,
      localFee,
      chattogramDistrictFee,
      outsideChattogramFee,
      distanceKm,
    };
  }

  return {
    tier: 'outside_chattogram',
    isInsideLocalZone: false,
    isChattogramDistrict: false,
    fee: qualifiesForUniversalFreeDelivery ? 0 : outsideChattogramFee,
    baseTierFee: outsideChattogramFee,
    waivedByFreeMin: qualifiesForUniversalFreeDelivery && outsideChattogramFee > 0,
    localFee,
    chattogramDistrictFee,
    outsideChattogramFee,
    distanceKm,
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
  settings?: DeliveryPricingInput['settings'];
}

export interface CartTotalsSummaryResult {
  subtotal: number;
  discount: number;
  /** Exact delivery fee when known or free; null when delivery depends on district not yet chosen */
  deliveryFee: number | null;
  isFreeDelivery: boolean;
  calculatedAtCheckout: boolean;
  freeDeliveryThreshold: number;
  remainingForFreeDelivery: number;
  /** Total including deliveryFee when known, or subtotal - discount when calculatedAtCheckout */
  total: number;
  pricing: DeliveryPricingResolution | null;
}

/**
 * Single shared calculator for Cart Drawer and Checkout totals so they never disagree.
 * - Orders >= FREE_DELIVERY_ORDER_THRESHOLD (৳3,000) unlock FREE (৳0) delivery nationwide.
 * - Below ৳3,000: if district/location is known, computes the exact tier fee via resolveDeliveryPricing;
 *   if no district/location is selected yet (and fees vary by district), returns calculatedAtCheckout: true.
 */
export function calculateCartTotalsSummary(
  input: CartTotalsSummaryInput
): CartTotalsSummaryResult {
  const safeSubtotal = Math.max(0, Number(input.itemsSubtotal) || 0);
  const safeDiscount = Math.max(0, Math.min(safeSubtotal, Number(input.discount) || 0));
  const safeSplitExtra = Math.max(0, Number(input.extraSplitFee) || 0);
  const remainingForFreeDelivery = Math.max(0, FREE_DELIVERY_ORDER_THRESHOLD - safeSubtotal);

  const hasExplicitLocation = Boolean(
    (input.district && input.district.trim()) ||
      (typeof input.customerLat === 'number' &&
        Number.isFinite(input.customerLat) &&
        typeof input.customerLng === 'number' &&
        Number.isFinite(input.customerLng)) ||
      (input.freePickupZoneId && input.freePickupZoneId !== '__outside_local__') ||
      (input.oxygenZoneId && input.oxygenZoneId !== '__outside_local__')
  );

  // Universal free delivery at ৳3,000+ applies regardless of district (no extra split fee when not requested)
  if (safeSubtotal >= FREE_DELIVERY_ORDER_THRESHOLD) {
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
          settings: input.settings,
        })
      : null;

    const fee = safeSplitExtra;
    return {
      subtotal: safeSubtotal,
      discount: safeDiscount,
      deliveryFee: fee,
      isFreeDelivery: fee === 0,
      calculatedAtCheckout: false,
      freeDeliveryThreshold: FREE_DELIVERY_ORDER_THRESHOLD,
      remainingForFreeDelivery: 0,
      total: Math.max(0, safeSubtotal - safeDiscount + fee),
      pricing,
    };
  }

  // Below ৳3,000 and location is known -> exact tier pricing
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
      settings: input.settings,
    });
    const fee = pricing.fee + safeSplitExtra;
    return {
      subtotal: safeSubtotal,
      discount: safeDiscount,
      deliveryFee: fee,
      isFreeDelivery: fee === 0,
      calculatedAtCheckout: false,
      freeDeliveryThreshold: FREE_DELIVERY_ORDER_THRESHOLD,
      remainingForFreeDelivery,
      total: Math.max(0, safeSubtotal - safeDiscount + fee),
      pricing,
    };
  }

  // Below ৳3,000 and no district/location chosen yet:
  // Check if all configured delivery fees happen to be identical (e.g., all ৳0); otherwise it truly depends on district.
  const settings = input.settings;
  const localFee =
    typeof settings?.localPickupFee === 'number' && Number.isFinite(settings.localPickupFee) && settings.localPickupFee >= 0
      ? settings.localPickupFee
      : DEFAULT_LOCAL_DELIVERY_FEE;
  const ctgFee =
    typeof settings?.chattogramCityDeliveryFee === 'number' && Number.isFinite(settings.chattogramCityDeliveryFee) && settings.chattogramCityDeliveryFee >= 0
      ? settings.chattogramCityDeliveryFee
      : DEFAULT_CHATTOGRAM_DISTRICT_FEE;
  const outFee =
    typeof settings?.nationwideCourierFee === 'number' && Number.isFinite(settings.nationwideCourierFee) && settings.nationwideCourierFee >= 0
      ? settings.nationwideCourierFee
      : DEFAULT_OUTSIDE_CHATTOGRAM_FEE;

  if (localFee === ctgFee && ctgFee === outFee) {
    const fee = localFee + safeSplitExtra;
    return {
      subtotal: safeSubtotal,
      discount: safeDiscount,
      deliveryFee: fee,
      isFreeDelivery: fee === 0,
      calculatedAtCheckout: false,
      freeDeliveryThreshold: FREE_DELIVERY_ORDER_THRESHOLD,
      remainingForFreeDelivery,
      total: Math.max(0, safeSubtotal - safeDiscount + fee),
      pricing: null,
    };
  }

  return {
    subtotal: safeSubtotal,
    discount: safeDiscount,
    deliveryFee: null,
    isFreeDelivery: false,
    calculatedAtCheckout: true,
    freeDeliveryThreshold: FREE_DELIVERY_ORDER_THRESHOLD,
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
}

export interface MixedDeliverySplitPolicyResult {
  canSplitReadyMadeFirst: boolean;
  effectivePreference: 'combined' | 'split';
  extraSplitFee: number;
}

/**
 * Authoritative mixed-order (Ready-Made + Tailoring) split delivery policy:
 * - Allowed ONLY inside Admin Local Delivery Zone OR Chattogram City/District.
 * - Outside Chattogram District -> always forced to 'combined' (no split option shown or accepted).
 * - Inside Admin Local Zone -> no extra split delivery fee (0 extra).
 * - Outside Admin Local Zone within Chattogram District -> designated Chattogram District fee applies for the extra first dispatch.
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

  const extraSplitFee =
    effectivePreference === 'split' && !input.isInsideLocalZone && input.isChattogramDistrict
      ? districtFee
      : 0;

  return {
    canSplitReadyMadeFirst,
    effectivePreference,
    extraSplitFee,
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

function toBnDigits(value: number): string {
  const map = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
  return String(value).replace(/\d/g, (d) => map[Number(d)] ?? d);
}

/**
 * Unified delivery timeline estimator across Checkout, Order Confirmation, and Tracking:
 * - Pure Ready-Made / Fabric-only: 1–2 Days (Local / Chattogram) or 3–5 Days (Nationwide).
 * - Stitching orders:
 *   - If mixed order in Local Zone / Chattogram District AND customer selected Ready-Made First ('split'):
 *     displays ONLY Ready-Made delivery days (1–2 Days).
 *   - Otherwise calculates from stitching standardDays (+ courier transit outside Local Zone):
 *     - Local Zone: standardDays (e.g., 4 Days)
 *     - Chattogram District (outside local zone): standardDays–(standardDays + 1) (e.g., 4–5 Days)
 *     - Outside Chattogram (Nationwide courier): (standardDays + 1)–(standardDays + 3) (e.g., 5–7 Days)
 */
export function resolveEstimatedDeliveryDays(
  input: EstimatedDeliveryDaysInput
): EstimatedDeliveryDaysResult {
  const stitchingDays =
    typeof input.stitchingDays === 'number' &&
    Number.isFinite(input.stitchingDays) &&
    input.stitchingDays >= 1
      ? Math.round(input.stitchingDays)
      : 4;

  // Pure Ready-Made or Fabric-only orders
  if (!input.hasTailoredItems) {
    if (input.tier === 'outside_chattogram') {
      return {
        minDays: 3,
        maxDays: 5,
        labelEn: '3–5 Days',
        labelBn: '৩–৫ দিন',
        isReadyMadeFirst: false,
      };
    }
    return {
      minDays: 1,
      maxDays: 2,
      labelEn: '1–2 Days',
      labelBn: '১–২ দিন',
      isReadyMadeFirst: false,
    };
  }

  // Mixed order inside Local Zone or Chattogram District with Ready-Made First checked
  if (
    input.isMixedOrder &&
    input.deliveryPreference === 'split' &&
    (input.tier === 'local_zone' || input.tier === 'chattogram_district')
  ) {
    return {
      minDays: 1,
      maxDays: 2,
      labelEn: '1–2 Days',
      labelBn: '১–২ দিন',
      isReadyMadeFirst: true,
    };
  }

  // Stitching ready days (+ courier transit outside Local Zone)
  if (input.tier === 'local_zone') {
    return {
      minDays: stitchingDays,
      maxDays: stitchingDays,
      labelEn: `${stitchingDays} ${stitchingDays === 1 ? 'Day' : 'Days'}`,
      labelBn: `${toBnDigits(stitchingDays)} দিন`,
      isReadyMadeFirst: false,
    };
  }

  if (input.tier === 'chattogram_district') {
    const maxDays = stitchingDays + 1;
    return {
      minDays: stitchingDays,
      maxDays,
      labelEn: `${stitchingDays}–${maxDays} Days`,
      labelBn: `${toBnDigits(stitchingDays)}–${toBnDigits(maxDays)} দিন`,
      isReadyMadeFirst: false,
    };
  }

  const minDays = stitchingDays + 1;
  const maxDays = stitchingDays + 3;
  return {
    minDays,
    maxDays,
    labelEn: `${minDays}–${maxDays} Days`,
    labelBn: `${toBnDigits(minDays)}–${toBnDigits(maxDays)} দিন`,
    isReadyMadeFirst: false,
  };
}


