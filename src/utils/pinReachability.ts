import { calculateHaversineDistanceKm } from './geoDistance';

export type PinQuality = 'verified' | 'approximate' | 'needs_review';

export type PinExclusionCategory = 'river' | 'sea' | 'forest' | 'lake' | 'hill';

export interface PinExclusionZone {
  id: string;
  category: PinExclusionCategory;
  nameEn: string;
  nameBn: string;
  polygon: ReadonlyArray<readonly [number, number]>;
}

export interface ReverseGeocodeSignal {
  available?: boolean;
  zeroResults?: boolean;
  upstreamStatus?: string;
  countryCode?: string;
  primaryTypes?: string[];
  locationType?: string;
  formattedAddress?: string;
}

export interface PinReachabilityAssessment {
  status: 'valid' | 'soft_warning' | 'blocked';
  pinQuality: PinQuality;
  reasonCode?:
    | 'EXCLUSION_ZONE_WATER'
    | 'EXCLUSION_ZONE_FOREST'
    | 'EXCLUSION_ZONE_HILL'
    | 'GEOCODE_NATURAL_FEATURE'
    | 'GEOCODE_ZERO_RESULTS'
    | 'NO_DRIVABLE_ROUTE'
    | 'FAR_FROM_ROAD'
    | 'APPROXIMATE_ADDRESS';
  zoneNameEn?: string;
  zoneNameBn?: string;
  roadSnapDistanceMeters?: number;
  suggestedRoadPoint?: { lat: number; lng: number } | null;
  messageEn: string;
  messageBn: string;
}

/**
 * Conservative interior exclusion polygons for unmistakable undeliverable areas in Bangladesh
 * (open river channels, Bay of Bengal waters, Kaptai Lake interior, deep Sundarbans mangrove,
 * and uninhabited steep hill reserve interiors).
 *
 * All coordinates are strictly interior to water/reserve bodies so no populated cities,
 * 64 district/thana headquarters, or urban riverbanks are falsely blocked.
 */
export const BANGLADESH_UNDELIVERABLE_ZONES: ReadonlyArray<PinExclusionZone> = [
  {
    id: 'karnaphuli_river_channel',
    category: 'river',
    nameEn: 'Karnaphuli River',
    nameBn: 'কর্ণফুলী নদী',
    polygon: [
      [22.238, 91.812],
      [22.275, 91.816],
      [22.309, 91.832],
      [22.317, 91.849],
      [22.323, 91.868],
      [22.318, 91.871],
      [22.311, 91.852],
      [22.303, 91.836],
      [22.271, 91.824],
      [22.235, 91.820],
    ],
  },
  {
    id: 'bay_of_bengal_chattogram_coast',
    category: 'sea',
    nameEn: 'Bay of Bengal Offshore Waters',
    nameBn: 'বঙ্গোপসাগর (জলসীমা)',
    polygon: [
      [22.52, 91.42],
      [22.42, 91.68],
      [22.24, 91.77],
      [21.85, 91.79],
      [21.40, 91.93],
      [20.90, 92.10],
      [20.65, 91.85],
      [21.25, 91.45],
      [21.95, 91.25],
    ],
  },
  {
    id: 'padma_river_mawa_channel',
    category: 'river',
    nameEn: 'Padma River',
    nameBn: 'পদ্মা নদী',
    polygon: [
      [23.462, 90.220],
      [23.460, 90.295],
      [23.438, 90.340],
      [23.405, 90.335],
      [23.428, 90.270],
      [23.432, 90.215],
    ],
  },
  {
    id: 'jamuna_river_central_channel',
    category: 'river',
    nameEn: 'Jamuna River',
    nameBn: 'যমুনা নদী',
    polygon: [
      [24.52, 89.74],
      [24.52, 89.81],
      [24.28, 89.82],
      [24.12, 89.79],
      [24.12, 89.73],
      [24.30, 89.75],
    ],
  },
  {
    id: 'lower_meghna_estuary',
    category: 'river',
    nameEn: 'Meghna River Estuary',
    nameBn: 'মেঘনা মোহনা',
    polygon: [
      [23.16, 90.56],
      [23.16, 90.63],
      [22.86, 90.74],
      [22.54, 90.82],
      [22.24, 90.88],
      [22.22, 90.75],
      [22.58, 90.70],
      [22.88, 90.63],
    ],
  },
  {
    id: 'kaptai_lake_open_water',
    category: 'lake',
    nameEn: 'Kaptai Lake',
    nameBn: 'কাপ্তাই হ্রদ',
    polygon: [
      [22.71, 92.20],
      [22.71, 92.27],
      [22.58, 92.28],
      [22.52, 92.24],
      [22.55, 92.19],
      [22.64, 92.20],
    ],
  },
  {
    id: 'sundarbans_deep_mangrove',
    category: 'forest',
    nameEn: 'Sundarbans Reserve Forest',
    nameBn: 'সুন্দরবন সংরক্ষিত বনাঞ্চল',
    polygon: [
      [22.24, 89.10],
      [22.26, 89.82],
      [21.72, 89.88],
      [21.70, 89.08],
    ],
  },
  {
    id: 'cht_deep_hill_reserve',
    category: 'hill',
    nameEn: 'Remote Hill Reserve (No Road Access)',
    nameBn: 'দুর্গম পাহাড়ি বনাঞ্চল (সড়ক সংযোগ নেই)',
    polygon: [
      [22.02, 92.42],
      [22.02, 92.58],
      [21.62, 92.56],
      [21.62, 92.40],
    ],
  },
];

function isPointInPolygon(
  lat: number,
  lng: number,
  polygon: ReadonlyArray<readonly [number, number]>
): boolean {
  let inside = false;
  const n = polygon.length;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const [yi, xi] = polygon[i];
    const [yj, xj] = polygon[j];
    const intersects =
      yi > lat !== yj > lat &&
      lng < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-12) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

/**
 * Layer 1 (Instant, Zero-Cost, Works Offline & Server-Side):
 * Checks if coordinates fall inside an unmistakable water body, deep forest, or remote hill reserve.
 */
export function checkOfflinePinExclusion(lat: number, lng: number): PinReachabilityAssessment | null {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;

  for (const zone of BANGLADESH_UNDELIVERABLE_ZONES) {
    if (isPointInPolygon(lat, lng, zone.polygon)) {
      const reasonCode =
        zone.category === 'forest'
          ? 'EXCLUSION_ZONE_FOREST'
          : zone.category === 'hill'
          ? 'EXCLUSION_ZONE_HILL'
          : 'EXCLUSION_ZONE_WATER';

      return {
        status: 'blocked',
        pinQuality: 'needs_review',
        reasonCode,
        zoneNameEn: zone.nameEn,
        zoneNameBn: zone.nameBn,
        messageEn: `This pin falls inside ${zone.nameEn}, where doorstep delivery is not possible. Please move the pin to a reachable street or residential address.`,
        messageBn: `এই পিনটি ${zone.nameBn} এলাকায় পড়েছে, যেখানে ডেলিভারি সম্ভব নয়। অনুগ্রহ করে পিনটি কাছের রাস্তা বা বাসার ঠিকানায় সরান।`,
      };
    }
  }
  return null;
}

const UNDELIVERABLE_GEOCODE_TYPES = new Set([
  'natural_feature',
  'body_of_water',
  'river',
  'ocean',
  'bay',
  'sea',
  'lake',
  'glacier',
  'mountain',
  'peak',
  'archipelago',
  'continent',
]);

const DELIVERABLE_GEOCODE_TYPES = new Set([
  'street_address',
  'premise',
  'subpremise',
  'route',
  'intersection',
  'establishment',
  'point_of_interest',
  'neighborhood',
  'sublocality',
  'sublocality_level_1',
  'sublocality_level_2',
  'sublocality_level_3',
]);

const COARSE_ONLY_GEOCODE_TYPES = new Set([
  'plus_code',
  'country',
  'administrative_area_level_1',
  'administrative_area_level_2',
  'administrative_area_level_3',
  'political',
]);

/**
 * Layer 2 (Google Geocoding Signal Analysis):
 * Distinguishes water/natural features & zero-results (hard block) from coarse/approximate rural pins (soft warning).
 */
export function evaluateReverseGeocodeReachability(
  signal?: ReverseGeocodeSignal | null
): PinReachabilityAssessment | null {
  if (!signal) return null;

  if (signal.zeroResults || signal.upstreamStatus === 'ZERO_RESULTS') {
    return {
      status: 'blocked',
      pinQuality: 'needs_review',
      reasonCode: 'GEOCODE_ZERO_RESULTS',
      messageEn:
        'No road or deliverable address was found at this exact spot (it may be water, open land, or an unmapped hill). Please move the pin to the nearest road or landmark.',
      messageBn:
        'এই পিনে কোনো রাস্তা বা ডেলিভারিযোগ্য ঠিকানা পাওয়া যায়নি (নদী, খালি জায়গা বা দুর্গম পাহাড় হতে পারে)। অনুগ্রহ করে পিনটি কাছের রাস্তা বা পরিচিত জায়গায় সরান।',
    };
  }

  const primaryTypes = Array.isArray(signal.primaryTypes)
    ? signal.primaryTypes.map((t) => String(t).toLowerCase())
    : [];
  const locationType = String(signal.locationType || '').toUpperCase();

  const hasDeliverableType = primaryTypes.some((t) => DELIVERABLE_GEOCODE_TYPES.has(t));
  const hasNaturalUndeliverableType = primaryTypes.some((t) => UNDELIVERABLE_GEOCODE_TYPES.has(t));

  if (hasNaturalUndeliverableType && !hasDeliverableType) {
    return {
      status: 'blocked',
      pinQuality: 'needs_review',
      reasonCode: 'GEOCODE_NATURAL_FEATURE',
      messageEn:
        'This pin appears to be on a river, water body, hill, or natural area. Please move the pin onto a reachable street or building.',
      messageBn:
        'পিনটি নদী, জলাশয়, পাহাড় বা প্রাকৃতিক এলাকায় পড়েছে বলে মনে হচ্ছে। অনুগ্রহ করে পিনটি কাছের রাস্তা বা বাসার ওপর বসান।',
    };
  }

  if (hasDeliverableType && (locationType === 'ROOFTOP' || locationType === 'RANGE_INTERPOLATED' || locationType === 'GEOMETRIC_CENTER')) {
    return {
      status: 'valid',
      pinQuality: 'verified',
      messageEn: 'Verified street or landmark pin.',
      messageBn: 'যাচাইকৃত রাস্তা বা ঠিকানার পিন।',
    };
  }

  const isCoarseOnly =
    primaryTypes.length > 0 && primaryTypes.every((t) => COARSE_ONLY_GEOCODE_TYPES.has(t));

  if (locationType === 'APPROXIMATE' || isCoarseOnly) {
    return {
      status: 'soft_warning',
      pinQuality: 'approximate',
      reasonCode: 'APPROXIMATE_ADDRESS',
      messageEn:
        'No exact street or building was detected at this pin. For smooth delivery, move the pin to the nearest main road — or confirm if your rider should call you.',
      messageBn:
        'এই পিনে স্পষ্ট কোনো রাস্তা বা বাড়ির ঠিকানা শনাক্ত হয়নি। দ্রুত ডেলিভারির জন্য পিনটি কাছের মূল রাস্তায় সরান — অথবা রাইডার কল করে নিশ্চিত করবে জেনে চালিয়ে যান।',
    };
  }

  return null;
}

export const ROAD_SOFT_WARNING_METERS = 350;
export const ROAD_HARD_BLOCK_METERS = 1200;

/**
 * Layer 3 (Google Routes API Drivable Road Snap Check):
 * Uses the snapped final point of a computed driving route to measure how far off-road the pin sits.
 */
export function evaluateRoadReachability(
  pinnedPoint: { lat: number; lng: number },
  routeCheck?: {
    checked: boolean;
    noRoute?: boolean;
    snappedRoadEnd?: { lat: number; lng: number } | null;
  } | null
): PinReachabilityAssessment | null {
  if (!routeCheck || !routeCheck.checked) return null;

  if (routeCheck.noRoute) {
    return {
      status: 'blocked',
      pinQuality: 'needs_review',
      reasonCode: 'NO_DRIVABLE_ROUTE',
      suggestedRoadPoint: null,
      messageEn:
        'No drivable road reaches this pinned location (it may be inside a river, lake, or inaccessible hill). Please move the pin to a road our rider or courier can reach.',
      messageBn:
        'এই পিনে গাড়ি বা বাইক যাওয়ার কোনো রাস্তা পাওয়া যায়নি (নদী, হ্রদ বা দুর্গম পাহাড় হতে পারে)। অনুগ্রহ করে রাইডার বা কুরিয়ার পৌঁছাতে পারে এমন রাস্তায় পিন বসান।',
    };
  }

  const snapped = routeCheck.snappedRoadEnd;
  if (!snapped || !Number.isFinite(snapped.lat) || !Number.isFinite(snapped.lng)) {
    return null;
  }

  const distKm = calculateHaversineDistanceKm(
    pinnedPoint.lat,
    pinnedPoint.lng,
    snapped.lat,
    snapped.lng
  );
  const distMeters = Math.round(distKm * 1000);

  if (distMeters > ROAD_HARD_BLOCK_METERS) {
    const kmLabel = (distMeters / 1000).toFixed(1);
    return {
      status: 'blocked',
      pinQuality: 'needs_review',
      reasonCode: 'FAR_FROM_ROAD',
      roadSnapDistanceMeters: distMeters,
      suggestedRoadPoint: {
        lat: Number(snapped.lat.toFixed(6)),
        lng: Number(snapped.lng.toFixed(6)),
      },
      messageEn: `This pin is ${kmLabel} km away from the nearest drivable road. Tap "Snap to Nearest Road" or move the pin onto a reachable street.`,
      messageBn: `এই পিনটি সবচেয়ে কাছের মূল রাস্তা থেকে প্রায় ${kmLabel} কি.মি. দূরে (নদী বা দুর্গম এলাকা হতে পারে)। "কাছের রাস্তায় পিন সরান" চাপুন অথবা রাস্তার ওপর পিন বসান।`,
    };
  }

  if (distMeters > ROAD_SOFT_WARNING_METERS) {
    return {
      status: 'soft_warning',
      pinQuality: 'needs_review',
      reasonCode: 'FAR_FROM_ROAD',
      roadSnapDistanceMeters: distMeters,
      suggestedRoadPoint: {
        lat: Number(snapped.lat.toFixed(6)),
        lng: Number(snapped.lng.toFixed(6)),
      },
      messageEn: `This pin is about ${distMeters}m away from the nearest mapped road. You can snap it to the nearest road or confirm as-is (rider will call you).`,
      messageBn: `এই পিনটি কাছের ম্যাপকৃত রাস্তা থেকে প্রায় ${distMeters} মিটার দূরে। চাইলে কাছের রাস্তায় সরিয়ে নিতে পারেন, অথবা এভাবেই নিশ্চিত করুন (ডেলিভারির আগে রাইডার কল করবে)।`,
    };
  }

  return {
    status: 'valid',
    pinQuality: 'verified',
    roadSnapDistanceMeters: distMeters,
    suggestedRoadPoint: {
      lat: Number(snapped.lat.toFixed(6)),
      lng: Number(snapped.lng.toFixed(6)),
    },
    messageEn: 'Reachable by road.',
    messageBn: 'সড়কপথে পৌঁছানো সম্ভব।',
  };
}

/**
 * Combines offline polygon, reverse-geocode, and drivable-road reachability checks
 * into a single deterministic verdict (hard block > soft warning > verified).
 */
export function combinePinReachability(params: {
  lat: number;
  lng: number;
  reverseGeocode?: ReverseGeocodeSignal | null;
  routeCheck?: {
    checked: boolean;
    noRoute?: boolean;
    snappedRoadEnd?: { lat: number; lng: number } | null;
  } | null;
}): PinReachabilityAssessment {
  const offlineBlock = checkOfflinePinExclusion(params.lat, params.lng);
  if (offlineBlock) return offlineBlock;

  const geoResult = evaluateReverseGeocodeReachability(params.reverseGeocode);
  const roadResult = evaluateRoadReachability({ lat: params.lat, lng: params.lng }, params.routeCheck);

  if (roadResult?.status === 'blocked') return roadResult;
  if (geoResult?.status === 'blocked') {
    // Attach suggestedRoadPoint if road check found one nearby so user can 1-tap snap out of water/park
    return {
      ...geoResult,
      suggestedRoadPoint: roadResult?.suggestedRoadPoint || null,
    };
  }

  if (roadResult?.status === 'soft_warning') return roadResult;
  if (geoResult?.status === 'soft_warning') {
    // If road check explicitly verified pin is <=350m from a real drivable road, keep roadSnapDistanceMeters
    if (roadResult?.status === 'valid') {
      return {
        ...geoResult,
        roadSnapDistanceMeters: roadResult.roadSnapDistanceMeters,
        suggestedRoadPoint: roadResult.suggestedRoadPoint,
      };
    }
    return geoResult;
  }

  return {
    status: 'valid',
    pinQuality: 'verified',
    roadSnapDistanceMeters: roadResult?.roadSnapDistanceMeters,
    suggestedRoadPoint: roadResult?.suggestedRoadPoint || null,
    messageEn: 'Verified deliverable location.',
    messageBn: 'যাচাইকৃত ডেলিভারি অবস্থান।',
  };
}

export function sanitizePinQuality(raw?: unknown): PinQuality {
  if (raw === 'approximate' || raw === 'needs_review' || raw === 'verified') {
    return raw;
  }
  return 'verified';
}
