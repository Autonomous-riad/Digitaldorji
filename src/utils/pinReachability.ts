import { calculateHaversineDistanceKm } from './geoDistance';
import { BANGLADESH_DISTRICT_COORDS, isPointInsideBangladesh } from './bangladeshGeoResolver';

export type PinQuality = 'verified' | 'approximate' | 'needs_review';

export type PinExclusionCategory = 'river' | 'sea' | 'forest' | 'lake' | 'wetland' | 'hill';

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
  allTypes?: string[];
  locationType?: string;
  formattedAddress?: string;
  allFormattedAddresses?: string[];
  hasVerifiedStreetResult?: boolean;
  nearestGeocodeRoadPoint?: { lat: number; lng: number } | null;
  addressComponents?: Array<{
    long_name?: string;
    short_name?: string;
    types?: string[];
  }>;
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
 * Comprehensive interior exclusion polygons for unmistakable undeliverable areas across Bangladesh:
 * - Major rivers & estuaries (Karnaphuli, Halda, Sangu, Buriganga, Shitalakshya, Turag, Dhaleshwari,
 *   Padma, Jamuna/Brahmaputra, Upper & Lower Meghna, Surma, Rupsha/Passur, Teesta, Naf)
 * - Coastal Bay of Bengal offshore waters & island channels
 * - Major open-water lakes & urban water basins (Kaptai Lake, Foy's Lake, Hatirjheel)
 * - Major uninhabited hill ranges & steep urban hilltops (Sitakunda/Chandranath, Batali Hill,
 *   Foy's Lake ridge, Himchari/Teknaf hills, CHT hill tracts ridges)
 * - Deep mangrove & reserved forests (Sundarbans, Kassalong, Lawachara, Rema-Kalenga, Madhupur)
 * - Major Haor wetland basins (Tanguar Haor, Hakaluki Haor)
 *
 * Every polygon stays strictly interior to water channels, wetlands, steep hilltops, or reserves
 * so no populated city, 64 district hub, bridge approach, or urban street is falsely blocked.
 */
export const BANGLADESH_UNDELIVERABLE_ZONES: ReadonlyArray<PinExclusionZone> = [
  // =========================================================================
  // 1. CHATTOGRAM & SOUTHEAST WATERWAYS / LAKES / SEA / HILLS
  // =========================================================================
  {
    id: 'karnaphuli_river_estuary_and_city',
    category: 'river',
    nameEn: 'Karnaphuli River',
    nameBn: 'কর্ণফুলী নদী',
    polygon: [
      [22.226, 91.805],
      [22.248, 91.811],
      [22.275, 91.815],
      [22.299, 91.825],
      [22.312, 91.833],
      [22.318, 91.848],
      [22.324, 91.868],
      [22.345, 91.878],
      [22.378, 91.883],
      [22.395, 91.886],
      [22.393, 91.894],
      [22.375, 91.891],
      [22.343, 91.886],
      [22.318, 91.873],
      [22.310, 91.853],
      [22.303, 91.838],
      [22.293, 91.832],
      [22.271, 91.824],
      [22.245, 91.822],
      [22.222, 91.816],
    ],
  },
  {
    id: 'karnaphuli_river_upper_boalkhali_rangunia',
    category: 'river',
    nameEn: 'Karnaphuli River (Upper Channel)',
    nameBn: 'কর্ণফুলী নদী (উচ্চ প্রবাহ)',
    polygon: [
      [22.395, 91.892],
      [22.416, 91.930],
      [22.442, 91.985],
      [22.460, 92.045],
      [22.454, 92.048],
      [22.435, 91.988],
      [22.409, 91.933],
      [22.389, 91.896],
    ],
  },
  {
    id: 'halda_river_chattogram',
    category: 'river',
    nameEn: 'Halda River',
    nameBn: 'হালদা নদী',
    polygon: [
      [22.402, 91.884],
      [22.435, 91.877],
      [22.470, 91.869],
      [22.510, 91.858],
      [22.555, 91.848],
      [22.555, 91.853],
      [22.510, 91.863],
      [22.470, 91.874],
      [22.435, 91.882],
      [22.402, 91.890],
    ],
  },
  {
    id: 'sangu_river_chattogram_south',
    category: 'river',
    nameEn: 'Sangu River',
    nameBn: 'সাঙ্গু নদী',
    polygon: [
      [22.138, 91.835],
      [22.148, 91.885],
      [22.155, 91.945],
      [22.165, 92.025],
      [22.158, 92.027],
      [22.148, 91.947],
      [22.140, 91.887],
      [22.130, 91.838],
    ],
  },
  {
    id: 'foys_lake_chattogram',
    category: 'lake',
    nameEn: "Foy's Lake Water Basin",
    nameBn: 'ফয়েজ লেক (জলাশয়)',
    polygon: [
      [22.3698, 91.7918],
      [22.3735, 91.7945],
      [22.3752, 91.7990],
      [22.3728, 91.8012],
      [22.3688, 91.7975],
      [22.3678, 91.7932],
    ],
  },
  {
    id: 'batali_hill_interior_ctg',
    category: 'hill',
    nameEn: 'Batali Hill Reserve',
    nameBn: 'বাটালি হিল (পাহাড়ি এলাকা)',
    polygon: [
      [22.3455, 91.8125],
      [22.3472, 91.8152],
      [22.3442, 91.8172],
      [22.3426, 91.8142],
    ],
  },
  {
    id: 'foys_lake_hill_ridge_ctg',
    category: 'hill',
    nameEn: "Foy's Lake Steep Hill Ridge",
    nameBn: 'ফয়েজ লেক পাহাড়ি এলাকা',
    polygon: [
      [22.3760, 91.7940],
      [22.3820, 91.8010],
      [22.3785, 91.8060],
      [22.3735, 91.7995],
    ],
  },
  {
    id: 'sitakunda_chandranath_hills',
    category: 'hill',
    nameEn: 'Sitakunda / Chandranath Hill Range',
    nameBn: 'সীতাকুণ্ড / চন্দ্রনাথ পাহাড়ি বনাঞ্চল',
    polygon: [
      [22.66, 91.69],
      [22.66, 91.75],
      [22.52, 91.77],
      [22.50, 91.71],
    ],
  },
  {
    id: 'kaptai_lake_main_basin',
    category: 'lake',
    nameEn: 'Kaptai Lake',
    nameBn: 'কাপ্তাই হ্রদ',
    polygon: [
      [22.74, 92.19],
      [22.74, 92.28],
      [22.58, 92.29],
      [22.49, 92.25],
      [22.48, 92.19],
      [22.56, 92.18],
      [22.64, 92.19],
    ],
  },
  {
    id: 'bay_of_bengal_chattogram_coxsbazar_coast',
    category: 'sea',
    nameEn: 'Bay of Bengal Offshore Waters',
    nameBn: 'বঙ্গোপসাগর (জলসীমা)',
    polygon: [
      [22.72, 91.42],
      [22.58, 91.52],
      [22.42, 91.68],
      [22.25, 91.775],
      [22.05, 91.795],
      [21.82, 91.79],
      [21.46, 91.91],
      [21.12, 92.02],
      [20.78, 92.16],
      [20.52, 91.85],
      [21.10, 91.35],
      [21.95, 91.15],
      [22.50, 91.15],
    ],
  },
  {
    id: 'bay_of_bengal_south_west_offshore',
    category: 'sea',
    nameEn: 'Bay of Bengal Southern Waters',
    nameBn: 'বঙ্গোপসাগর (দক্ষিণ জলসীমা)',
    polygon: [
      [21.95, 90.35],
      [21.82, 90.80],
      [21.70, 91.18],
      [21.30, 91.15],
      [21.25, 89.25],
      [21.66, 89.25],
      [21.68, 89.95],
    ],
  },
  {
    id: 'himchari_teknaf_hill_reserve',
    category: 'hill',
    nameEn: 'Himchari / Teknaf Hill Reserve',
    nameBn: 'হিমছড়ি / টেকনাফ পাহাড়ি বনাঞ্চল',
    polygon: [
      [21.37, 92.04],
      [21.37, 92.12],
      [20.92, 92.24],
      [20.92, 92.16],
    ],
  },
  {
    id: 'naf_river_teknaf',
    category: 'river',
    nameEn: 'Naf River',
    nameBn: 'নাফ নদী',
    polygon: [
      [21.16, 92.205],
      [21.02, 92.248],
      [20.86, 92.308],
      [20.73, 92.340],
      [20.73, 92.362],
      [20.86, 92.326],
      [21.02, 92.268],
      [21.16, 92.225],
    ],
  },

  // =========================================================================
  // 2. DHAKA & CENTRAL RIVERS / URBAN WATER BASINS
  // =========================================================================
  {
    id: 'buriganga_river_dhaka',
    category: 'river',
    nameEn: 'Buriganga River',
    nameBn: 'বুড়িগঙ্গা নদী',
    polygon: [
      [23.758, 90.336],
      [23.732, 90.352],
      [23.713, 90.378],
      [23.704, 90.405],
      [23.694, 90.427],
      [23.671, 90.448],
      [23.666, 90.442],
      [23.688, 90.421],
      [23.699, 90.402],
      [23.708, 90.375],
      [23.727, 90.347],
      [23.754, 90.331],
    ],
  },
  {
    id: 'shitalakshya_river_narayanganj',
    category: 'river',
    nameEn: 'Shitalakshya River',
    nameBn: 'শীতলক্ষ্যা নদী',
    polygon: [
      [23.595, 90.506],
      [23.635, 90.514],
      [23.695, 90.520],
      [23.760, 90.515],
      [23.835, 90.535],
      [23.835, 90.542],
      [23.760, 90.522],
      [23.695, 90.527],
      [23.635, 90.521],
      [23.595, 90.514],
    ],
  },
  {
    id: 'turag_river_dhaka_north',
    category: 'river',
    nameEn: 'Turag River',
    nameBn: 'তুরাগ নদী',
    polygon: [
      [23.788, 90.330],
      [23.835, 90.342],
      [23.888, 90.365],
      [23.890, 90.398],
      [23.885, 90.398],
      [23.883, 90.369],
      [23.833, 90.347],
      [23.786, 90.335],
    ],
  },
  {
    id: 'dhaleshwari_river_munshiganj',
    category: 'river',
    nameEn: 'Dhaleshwari River',
    nameBn: 'ধলেশ্বরী নদী',
    polygon: [
      [23.635, 90.335],
      [23.620, 90.405],
      [23.590, 90.470],
      [23.578, 90.515],
      [23.570, 90.513],
      [23.582, 90.467],
      [23.612, 90.402],
      [23.627, 90.333],
    ],
  },
  {
    id: 'hatirjheel_lake_dhaka',
    category: 'lake',
    nameEn: 'Hatirjheel Lake',
    nameBn: 'হাতিরঝিল লেক',
    polygon: [
      [23.7538, 90.3995],
      [23.7608, 90.4095],
      [23.7652, 90.4185],
      [23.7615, 90.4202],
      [23.7568, 90.4112],
      [23.7512, 90.4018],
    ],
  },

  // =========================================================================
  // 3. PADMA, JAMUNA, MEGHNA, TEESTA, SURMA, RUPSHA MAJOR RIVERS
  // =========================================================================
  {
    id: 'padma_river_west_pabna_kushtia',
    category: 'river',
    nameEn: 'Padma River',
    nameBn: 'পদ্মা নদী',
    polygon: [
      [24.34, 88.58],
      [24.30, 88.86],
      [24.08, 89.08],
      [23.95, 89.28],
      [23.84, 89.62],
      [23.79, 89.60],
      [23.90, 89.25],
      [24.03, 89.04],
      [24.25, 88.83],
      [24.30, 88.57],
    ],
  },
  {
    id: 'padma_river_mawa_chandpur_channel',
    category: 'river',
    nameEn: 'Padma River',
    nameBn: 'পদ্মা নদী',
    polygon: [
      [23.78, 89.76],
      [23.58, 90.02],
      [23.465, 90.220],
      [23.460, 90.295],
      [23.438, 90.365],
      [23.330, 90.520],
      [23.260, 90.610],
      [23.220, 90.570],
      [23.300, 90.470],
      [23.400, 90.335],
      [23.428, 90.270],
      [23.432, 90.205],
      [23.54, 89.99],
      [23.74, 89.73],
    ],
  },
  {
    id: 'jamuna_river_upper_channel',
    category: 'river',
    nameEn: 'Jamuna / Brahmaputra River',
    nameBn: 'যমুনা / ব্রহ্মপুত্র নদী',
    polygon: [
      [25.65, 89.72],
      [25.65, 89.81],
      [25.25, 89.75],
      [24.85, 89.72],
      [24.53, 89.75],
      [24.53, 89.81],
      [24.85, 89.79],
      [25.25, 89.82],
    ],
  },
  {
    id: 'jamuna_river_central_south_channel',
    category: 'river',
    nameEn: 'Jamuna River',
    nameBn: 'যমুনা নদী',
    polygon: [
      [24.54, 89.74],
      [24.54, 89.81],
      [24.28, 89.82],
      [24.05, 89.79],
      [23.82, 89.77],
      [23.82, 89.71],
      [24.05, 89.72],
      [24.30, 89.74],
    ],
  },
  {
    id: 'upper_meghna_river_channel',
    category: 'river',
    nameEn: 'Upper Meghna River',
    nameBn: 'মেঘনা নদী',
    polygon: [
      [24.03, 90.96],
      [23.86, 90.84],
      [23.62, 90.66],
      [23.44, 90.61],
      [23.22, 90.60],
      [23.22, 90.64],
      [23.44, 90.66],
      [23.62, 90.71],
      [23.86, 90.89],
      [24.03, 91.00],
    ],
  },
  {
    id: 'lower_meghna_estuary',
    category: 'river',
    nameEn: 'Meghna River Estuary',
    nameBn: 'মেঘনা মোহনা',
    polygon: [
      [23.22, 90.56],
      [23.22, 90.64],
      [22.86, 90.74],
      [22.54, 90.84],
      [22.24, 90.92],
      [22.15, 90.72],
      [22.58, 90.68],
      [22.88, 90.62],
    ],
  },
  {
    id: 'surma_river_sylhet',
    category: 'river',
    nameEn: 'Surma River',
    nameBn: 'সুরমা নদী',
    polygon: [
      [24.888, 91.855],
      [24.889, 91.890],
      [24.892, 91.930],
      [24.889, 91.930],
      [24.886, 91.890],
      [24.885, 91.855],
    ],
  },
  {
    id: 'rupsha_passur_river_khulna',
    category: 'river',
    nameEn: 'Rupsha / Passur River',
    nameBn: 'রূপসা / পশুর নদী',
    polygon: [
      [22.802, 89.575],
      [22.740, 89.575],
      [22.620, 89.585],
      [22.490, 89.585],
      [22.490, 89.602],
      [22.620, 89.600],
      [22.740, 89.588],
      [22.802, 89.586],
    ],
  },
  {
    id: 'teesta_river_rangpur',
    category: 'river',
    nameEn: 'Teesta River',
    nameBn: 'তিস্তা নদী',
    polygon: [
      [26.18, 89.03],
      [25.96, 89.22],
      [25.79, 89.44],
      [25.63, 89.65],
      [25.60, 89.63],
      [25.76, 89.41],
      [25.93, 89.19],
      [26.15, 89.00],
    ],
  },

  // =========================================================================
  // 4. FORESTS, MANGROVES, HAOR WETLANDS & DEEP HILL RESERVES
  // =========================================================================
  {
    id: 'sundarbans_deep_mangrove',
    category: 'forest',
    nameEn: 'Sundarbans Reserve Forest',
    nameBn: 'সুন্দরবন সংরক্ষিত বনাঞ্চল',
    polygon: [
      [22.28, 89.08],
      [22.30, 89.84],
      [21.72, 89.88],
      [21.68, 89.06],
    ],
  },
  {
    id: 'lawachara_national_forest',
    category: 'forest',
    nameEn: 'Lawachara Reserve Forest',
    nameBn: 'লাউয়াছড়া সংরক্ষিত বনাঞ্চল',
    polygon: [
      [24.345, 91.765],
      [24.345, 91.815],
      [24.295, 91.815],
      [24.295, 91.765],
    ],
  },
  {
    id: 'rema_kalenga_wildlife_forest',
    category: 'forest',
    nameEn: 'Rema-Kalenga Reserve Forest',
    nameBn: 'রেমা-কালেঙ্গা সংরক্ষিত বনাঞ্চল',
    polygon: [
      [24.16, 91.59],
      [24.16, 91.66],
      [24.08, 91.66],
      [24.08, 91.59],
    ],
  },
  {
    id: 'madhupur_national_forest',
    category: 'forest',
    nameEn: 'Madhupur Reserve Forest',
    nameBn: 'মধুপুর গড় বনাঞ্চল',
    polygon: [
      [24.71, 90.06],
      [24.71, 90.14],
      [24.63, 90.14],
      [24.63, 90.06],
    ],
  },
  {
    id: 'tanguar_haor_wetland',
    category: 'wetland',
    nameEn: 'Tanguar Haor Wetland',
    nameBn: 'টাঙ্গুয়ার হাওর (জলাভূমি)',
    polygon: [
      [25.18, 91.03],
      [25.18, 91.13],
      [25.09, 91.13],
      [25.09, 91.03],
    ],
  },
  {
    id: 'hakaluki_haor_wetland',
    category: 'wetland',
    nameEn: 'Hakaluki Haor Wetland',
    nameBn: 'হাকালুকি হাওর (জলাভূমি)',
    polygon: [
      [24.71, 92.02],
      [24.71, 92.12],
      [24.59, 92.12],
      [24.59, 92.02],
    ],
  },
  {
    id: 'cht_kassalong_forest_reserve',
    category: 'forest',
    nameEn: 'Kassalong Reserve Forest (No Road Access)',
    nameBn: 'কাসালং সংরক্ষিত বনাঞ্চল (সড়ক সংযোগ নেই)',
    polygon: [
      [23.52, 92.22],
      [23.52, 92.42],
      [23.08, 92.44],
      [23.08, 92.24],
    ],
  },
  {
    id: 'cht_rangamati_barkal_hills',
    category: 'hill',
    nameEn: 'Rangamati Deep Hill Range (No Road Access)',
    nameBn: 'রাঙ্গামাটি দুর্গম পাহাড়ি এলাকা (সড়ক সংযোগ নেই)',
    polygon: [
      [22.98, 92.32],
      [22.98, 92.48],
      [22.62, 92.48],
      [22.62, 92.34],
    ],
  },
  {
    id: 'cht_khagrachhari_sajek_hills',
    category: 'hill',
    nameEn: 'Khagrachhari / Sajek Hill Reserve',
    nameBn: 'খাগড়াছড়ি / সাজেক পাহাড়ি বনাঞ্চল',
    polygon: [
      [23.48, 92.12],
      [23.48, 92.24],
      [23.22, 92.24],
      [23.22, 92.12],
    ],
  },
  {
    id: 'cht_deep_hill_reserve',
    category: 'hill',
    nameEn: 'Bandarban Remote Hill Reserve (No Road Access)',
    nameBn: 'বান্দরবান দুর্গম পাহাড়ি বনাঞ্চল (সড়ক সংযোগ নেই)',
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
 * Checks if coordinates fall inside an unmistakable water body, river, lake, wetland,
 * hill range, deep forest, or remote hill reserve.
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
        messageEn: `This pin falls inside ${zone.nameEn}, where delivery is not possible. Move the pin onto a reachable street or tap "Snap Pin to Nearest Road".`,
        messageBn: `এই পিনটি ${zone.nameBn} এলাকায় পড়েছে, যেখানে ডেলিভারি সম্ভব নয়। পিনটি কাছের রাস্তায় সরান অথবা "কাছের রাস্তায় পিন সরান" চাপুন।`,
      };
    }
  }
  return null;
}

/**
 * Picks the best nearby road-connected origin inside Bangladesh for Google Routes API
 * reachability verification:
 * - Within 35 km of the workshop (Chattogram): reuses the workshop origin so delivery route
 *   distance/ETA is cached with zero duplicate billing.
 * - Outside Chattogram (all other 63 districts): uses the nearest Bangladesh district hub
 *   (guaranteed drivable road network) at least 250m away from the target pin.
 */
export function pickNearestRoadProbeOrigin(
  target: { lat: number; lng: number },
  shopOrigin: { lat: number; lng: number }
): { lat: number; lng: number } {
  const distToShopKm = calculateHaversineDistanceKm(
    target.lat,
    target.lng,
    shopOrigin.lat,
    shopOrigin.lng
  );
  if (Number.isFinite(distToShopKm) && distToShopKm <= 35 && distToShopKm >= 0.05) {
    return { lat: shopOrigin.lat, lng: shopOrigin.lng };
  }

  let bestPoint: { lat: number; lng: number } | null = null;
  let bestDistKm = Infinity;

  for (const coord of Object.values(BANGLADESH_DISTRICT_COORDS)) {
    const dKm = calculateHaversineDistanceKm(target.lat, target.lng, coord.lat, coord.lng);
    if (dKm >= 0.25 && dKm < bestDistKm) {
      bestDistKm = dKm;
      bestPoint = { lat: coord.lat, lng: coord.lng };
    }
  }

  return bestPoint || { lat: shopOrigin.lat, lng: shopOrigin.lng };
}

/**
 * Validates that a candidate snapped road coordinate is safe to suggest for 1-tap snap
 * (inside Bangladesh and outside all offline water/hill/forest exclusion zones).
 */
export function sanitizeSuggestedRoadPoint(
  candidate?: { lat: number; lng: number } | null
): { lat: number; lng: number } | null {
  if (!candidate || !Number.isFinite(candidate.lat) || !Number.isFinite(candidate.lng)) {
    return null;
  }
  if (!isPointInsideBangladesh(candidate.lat, candidate.lng)) {
    return null;
  }
  if (checkOfflinePinExclusion(candidate.lat, candidate.lng)) {
    return null;
  }
  return {
    lat: Number(candidate.lat.toFixed(6)),
    lng: Number(candidate.lng.toFixed(6)),
  };
}

const UNDELIVERABLE_GEOCODE_TYPES = new Set([
  'natural_feature',
  'body_of_water',
  'river',
  'ocean',
  'bay',
  'sea',
  'lake',
  'pond',
  'canal',
  'estuary',
  'lagoon',
  'wetland',
  'swamp',
  'marsh',
  'forest',
  'woods',
  'national_park',
  'nature_reserve',
  'wildlife_refuge',
  'hiking_area',
  'park',
  'campground',
  'rv_park',
  'glacier',
  'mountain',
  'hill',
  'peak',
  'ridge',
  'cliff',
  'valley',
  'archipelago',
  'island',
  'continent',
]);

const VERIFIED_STREET_TYPES = new Set([
  'street_address',
  'premise',
  'subpremise',
  'route',
  'intersection',
]);

const COARSE_ONLY_GEOCODE_TYPES = new Set([
  'plus_code',
  'country',
  'administrative_area_level_1',
  'administrative_area_level_2',
  'administrative_area_level_3',
  'administrative_area_level_4',
  'political',
  'locality',
  'sublocality',
  'sublocality_level_1',
  'sublocality_level_2',
  'neighborhood',
  'postal_code',
]);

// Matches river, lake, sea, wetland, forest, or hill labels in non-street geocode results
// while protecting urban residential/road names like "Lake Circus Road", "Hill View Residential Area",
// "River View Rd", and "Foy's Lake Road".
const WATER_KEYWORD_REGEX =
  /\b(river|nadi|nodi|lake|hrid|sea|ocean|bay of bengal|canal|khal|beel|haor|baor|estuary|lagoon|pond|pukur|dighi|jheel|waterbody|water body)\b|(?:নদী|হ্রদ|সাগর|বঙ্গোপসাগর|খাল|বিল|হাওর|বাঁওড়|মোহনা|পুকুর|দীঘি|ঝিল|জলাশয়)/i;

const FOREST_KEYWORD_REGEX =
  /\b(sundarbans|reserve forest|reserved forest|national park|wildlife sanctuary|mangrove|deep forest|hill reserve|eco park|eco-park|tea garden|tea estate)\b|(?:সুন্দরবন|সংরক্ষিত বন|বনাঞ্চল|অভয়ারণ্য|গহীন বন|ইকো পার্ক|চা বাগান)/i;

const HILL_KEYWORD_REGEX =
  /\b(hill|hills|pahar|tila|mountain|peak|ridge|cliff|valley|waterfall|jharna|jhorna)\b|(?:পাহাড়|টিলা|পর্বত|গিরি|ঝর্ণা|উপত্যকা)/i;

const URBAN_STREET_SUFFIX_REGEX =
  /\b(road|rd\.?|street|st\.?|lane|ln\.?|avenue|ave\.?|highway|hwy\.?|sarani|soroni|link road|bypass|circle|mor|more|chowmuhani|bazar|bazaar|market|housing|society|residential|r\/a|colony|sector|block|gate|bridge|ghat road|par|bank road|view|tower|plaza|complex|center|centre|hospital|clinic|school|college|university|mosque|masjid|apartments?|building|bhavan|mansion)\b|(?:রোড|সড়ক|লেন|মহাসড়ক|সরণি|বাজার|মার্কেট|আবাসিক|হাউজিং|সেক্টর|ব্লক|গেট|ভিউ|ভবন|মসজিদ|স্কুল|কলেজ|হাসপাতাল)/i;

function detectNaturalFeatureLabel(
  texts: string[]
): { category: 'water' | 'forest' | 'hill'; label: string } | null {
  for (const raw of texts) {
    const cleaned = String(raw || '').trim();
    if (!cleaned) continue;
    const segments = cleaned.split(',').map((s) => s.trim()).filter(Boolean);
    for (const seg of segments) {
      if (URBAN_STREET_SUFFIX_REGEX.test(seg)) continue;
      if (FOREST_KEYWORD_REGEX.test(seg)) {
        return { category: 'forest', label: seg };
      }
      if (WATER_KEYWORD_REGEX.test(seg)) {
        return { category: 'water', label: seg };
      }
      if (HILL_KEYWORD_REGEX.test(seg)) {
        return { category: 'hill', label: seg };
      }
    }
  }
  return null;
}

/**
 * Checks whether a Place Autocomplete selection (from the search bar) is itself
 * an undeliverable river, lake, hill, park, or forest feature so search cannot bypass blocking.
 */
export function isUndeliverablePlaceSelection(params: {
  lat: number;
  lng: number;
  placeTypes?: string[];
  formattedAddress?: string;
  displayName?: string;
}): PinReachabilityAssessment | null {
  const offline = checkOfflinePinExclusion(params.lat, params.lng);
  if (offline) return offline;

  const types = Array.isArray(params.placeTypes)
    ? params.placeTypes.map((t) => String(t).toLowerCase())
    : [];
  const hasVerifiedStreet = types.some((t) => VERIFIED_STREET_TYPES.has(t));
  const hasUndeliverableType = types.some((t) => UNDELIVERABLE_GEOCODE_TYPES.has(t));

  if (hasUndeliverableType && !hasVerifiedStreet) {
    const label = params.displayName || params.formattedAddress || 'this natural area';
    return {
      status: 'blocked',
      pinQuality: 'needs_review',
      reasonCode: 'GEOCODE_NATURAL_FEATURE',
      zoneNameEn: label,
      zoneNameBn: label,
      messageEn: `"${label}" is a river, lake, hill, park, or natural reserve where delivery is not possible. Please search or pin a nearby street or building.`,
      messageBn: `"${label}" একটি নদী, হ্রদ, পাহাড় বা সংরক্ষিত এলাকা, যেখানে ডেলিভারি সম্ভব নয়। অনুগ্রহ করে কাছের রাস্তা বা বাড়ির ঠিকানা খুঁজুন।`,
    };
  }

  if (!hasVerifiedStreet) {
    const detected = detectNaturalFeatureLabel([
      params.displayName || '',
      params.formattedAddress || '',
    ]);
    if (detected) {
      const label = params.displayName || detected.label;
      return {
        status: 'blocked',
        pinQuality: 'needs_review',
        reasonCode: 'GEOCODE_NATURAL_FEATURE',
        zoneNameEn: label,
        zoneNameBn: label,
        messageEn: `"${label}" appears to be an unreachable ${detected.category} area. Please select a nearby reachable road or building.`,
        messageBn: `"${label}" এলাকাটি ডেলিভারি অযোগ্য (নদী/পাহাড়/বনাঞ্চল)। অনুগ্রহ করে কাছের রাস্তা বা বাড়ির ঠিকানা নির্বাচন করুন।`,
      };
    }
  }

  return null;
}

/**
 * Layer 2 (Google Geocoding Multi-Result Signal Analysis):
 * Inspects top reverse-geocode results to catch rivers, lakes, seas, wetlands, hills, and forests
 * (both by Google place types and English/Bangla labels), while protecting legitimate urban streets.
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
        'No road or deliverable address was found at this exact spot (it may be water, open land, forest, or a hill). Move the pin to the nearest road.',
      messageBn:
        'এই পিনে কোনো রাস্তা বা ডেলিভারিযোগ্য ঠিকানা পাওয়া যায়নি (নদী, জলাশয়, বন বা পাহাড় হতে পারে)। অনুগ্রহ করে পিনটি কাছের রাস্তায় সরান।',
    };
  }

  const primaryTypes = Array.isArray(signal.primaryTypes)
    ? signal.primaryTypes.map((t) => String(t).toLowerCase())
    : [];
  const allTypes =
    Array.isArray(signal.allTypes) && signal.allTypes.length > 0
      ? signal.allTypes.map((t) => String(t).toLowerCase())
      : primaryTypes;
  const locationType = String(signal.locationType || '').toUpperCase();

  const hasVerifiedStreetType =
    Boolean(signal.hasVerifiedStreetResult) ||
    (primaryTypes.some((t) => VERIFIED_STREET_TYPES.has(t)) &&
      (locationType === 'ROOFTOP' ||
        locationType === 'RANGE_INTERPOLATED' ||
        (locationType === 'GEOMETRIC_CENTER' && primaryTypes.includes('route'))));

  const primaryHasNaturalType = primaryTypes.some((t) => UNDELIVERABLE_GEOCODE_TYPES.has(t));
  const secondaryHasNaturalType = allTypes.some((t) => UNDELIVERABLE_GEOCODE_TYPES.has(t));

  // Hard block if primary result is a natural water/hill/forest/park feature
  if (primaryHasNaturalType && !hasVerifiedStreetType) {
    return {
      status: 'blocked',
      pinQuality: 'needs_review',
      reasonCode: 'GEOCODE_NATURAL_FEATURE',
      messageEn:
        'This pin falls on a river, water body, hill, forest, or natural reserve. Please move the pin onto a reachable street or building.',
      messageBn:
        'পিনটি নদী, জলাশয়, পাহাড়, বন বা প্রাকৃতিক এলাকায় পড়েছে। অনুগ্রহ করে পিনটি কাছের রাস্তা বা বাসার ওপর বসান।',
    };
  }

  const isCoarseOnly =
    primaryTypes.length > 0 && primaryTypes.every((t) => COARSE_ONLY_GEOCODE_TYPES.has(t));

  if ((isCoarseOnly || locationType === 'APPROXIMATE') && secondaryHasNaturalType && !hasVerifiedStreetType) {
    return {
      status: 'blocked',
      pinQuality: 'needs_review',
      reasonCode: 'GEOCODE_NATURAL_FEATURE',
      messageEn:
        'This pin falls inside a river, water body, hill, forest, or natural area. Please move the pin to a reachable street.',
      messageBn:
        'পিনটি নদী, জলাশয়, পাহাড়, বন বা প্রাকৃতিক এলাকায় পড়েছে। অনুগ্রহ করে পিনটি কাছের রাস্তায় সরান।',
    };
  }

  // Inspect formatted addresses & natural_feature/park components for water/hill/forest labels
  if (!hasVerifiedStreetType) {
    const candidateLabels: string[] = [];
    if (signal.formattedAddress) candidateLabels.push(signal.formattedAddress);
    if (Array.isArray(signal.allFormattedAddresses)) {
      candidateLabels.push(...signal.allFormattedAddresses);
    }
    if (Array.isArray(signal.addressComponents)) {
      for (const comp of signal.addressComponents) {
        const cTypes = Array.isArray(comp.types)
          ? comp.types.map((t) => String(t).toLowerCase())
          : [];
        if (
          cTypes.some(
            (t) =>
              UNDELIVERABLE_GEOCODE_TYPES.has(t) ||
              t === 'park' ||
              t === 'establishment' ||
              t === 'point_of_interest'
          )
        ) {
          if (comp.long_name) candidateLabels.push(comp.long_name);
        }
      }
    }

    const detected = detectNaturalFeatureLabel(candidateLabels);
    if (detected) {
      const catEn =
        detected.category === 'forest'
          ? 'forest/reserve'
          : detected.category === 'hill'
          ? 'hill/ridge'
          : 'water/river';
      const catBn =
        detected.category === 'forest'
          ? 'বনাঞ্চল/সংরক্ষিত এলাকা'
          : detected.category === 'hill'
          ? 'পাহাড়ি এলাকা'
          : 'নদী/জলাশয়';
      return {
        status: 'blocked',
        pinQuality: 'needs_review',
        reasonCode: 'GEOCODE_NATURAL_FEATURE',
        zoneNameEn: detected.label,
        zoneNameBn: detected.label,
        messageEn: `This pin appears to be inside ${detected.label} (${catEn}), where delivery is not possible. Move the pin onto a reachable road.`,
        messageBn: `এই পিনটি ${detected.label} (${catBn}) এর ভেতরে পড়েছে, যেখানে ডেলিভারি সম্ভব নয়। পিনটি কাছের রাস্তায় সরান।`,
      };
    }
  }

  if (hasVerifiedStreetType) {
    return {
      status: 'valid',
      pinQuality: 'verified',
      messageEn: 'Verified street or building address.',
      messageBn: 'যাচাইকৃত রাস্তা বা বাড়ির ঠিকানা।',
    };
  }

  if (locationType === 'APPROXIMATE' || isCoarseOnly) {
    return {
      status: 'soft_warning',
      pinQuality: 'approximate',
      reasonCode: 'APPROXIMATE_ADDRESS',
      messageEn:
        'No verified street or building address was detected at this pin. Checking for a drivable road within 100m.',
      messageBn:
        'এই পিনে স্পষ্ট কোনো রাস্তা বা বাড়ির ঠিকানা শনাক্ত হয়নি। ১০০ মিটারের মধ্যে মূল রাস্তা যাচাই করা হচ্ছে।',
    };
  }

  return null;
}

/**
 * Strict 100m off-road hard-block threshold across Bangladesh.
 * Homes within 100m of a drivable road pass; rivers, ponds, hills, forests & >100m off-road pins are blocked.
 */
export const ROAD_HARD_BLOCK_METERS = 100;
export const ROAD_SOFT_WARNING_METERS = 100;

/**
 * Layer 3 (Google Routes API Nationwide Drivable-Road Snap Check):
 * Measures how far off-road the pin sits from the snapped driving route endpoint.
 * Hard-blocks any pin with no drivable route OR > 100m from the nearest road.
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
        'No drivable road reaches this pinned location (it may be inside a river, lake, hill, forest, or inaccessible terrain). Please move the pin onto a road our rider or courier can reach.',
      messageBn:
        'এই পিনে গাড়ি বা বাইক যাওয়ার কোনো রাস্তা পাওয়া যায়নি (নদী, হ্রদ, পাহাড়, বন বা দুর্গম এলাকা হতে পারে)। অনুগ্রহ করে রাইডার বা কুরিয়ার পৌঁছাতে পারে এমন রাস্তায় পিন বসান।',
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
  const safeSuggested = sanitizeSuggestedRoadPoint(snapped);

  if (distMeters > ROAD_HARD_BLOCK_METERS) {
    const distLabelEn = distMeters >= 1000 ? `${(distMeters / 1000).toFixed(2)} km` : `${distMeters}m`;
    const distLabelBn = distMeters >= 1000 ? `${(distMeters / 1000).toFixed(2)} কি.মি.` : `${distMeters} মিটার`;
    return {
      status: 'blocked',
      pinQuality: 'needs_review',
      reasonCode: 'FAR_FROM_ROAD',
      roadSnapDistanceMeters: distMeters,
      suggestedRoadPoint: safeSuggested,
      messageEn: safeSuggested
        ? `This pin is ${distLabelEn} away from the nearest drivable road (max ${ROAD_HARD_BLOCK_METERS}m allowed). Tap "Snap Pin to Nearest Road" or move the pin onto a reachable street.`
        : `This pin is ${distLabelEn} away from the nearest drivable road (max ${ROAD_HARD_BLOCK_METERS}m allowed). Please move the pin onto a reachable street.`,
      messageBn: safeSuggested
        ? `এই পিনটি সবচেয়ে কাছের মূল রাস্তা থেকে প্রায় ${distLabelBn} দূরে (সর্বোচ্চ ${ROAD_HARD_BLOCK_METERS} মিটার অনুমোদিত)। "কাছের রাস্তায় পিন সরান" চাপুন অথবা রাস্তার ওপর পিন বসান।`
        : `এই পিনটি সবচেয়ে কাছের মূল রাস্তা থেকে প্রায় ${distLabelBn} দূরে (সর্বোচ্চ ${ROAD_HARD_BLOCK_METERS} মিটার অনুমোদিত)। অনুগ্রহ করে পিনটি কাছের রাস্তার ওপর বসান।`,
    };
  }

  return {
    status: 'valid',
    pinQuality: 'verified',
    roadSnapDistanceMeters: distMeters,
    suggestedRoadPoint: safeSuggested,
    messageEn: 'Reachable by road.',
    messageBn: 'সড়কপথে পৌঁছানো সম্ভব।',
  };
}

/**
 * Combines offline polygon, multi-result reverse-geocode, and nationwide <=100m drivable-road
 * reachability checks into a single deterministic verdict.
 *
 * Fail-Closed Policy:
 * - Water, river, lake, wetland, hill, forest, no-route, and >100m off-road pins ALWAYS block.
 * - When `requireVerifiedRoad` is true (standard interactive map mode), a pin MUST be backed by
 *   EITHER a confirmed <=100m drivable road OR a verified street/building geocode result; otherwise
 *   it is blocked rather than silently accepted.
 * - Whenever a safe nearby drivable road exists (from Routes or Geocoder), `suggestedRoadPoint`
 *   is attached for 1-tap snap recovery.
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
  requireVerifiedRoad?: boolean;
  allowFallbackOnApiUnavailable?: boolean;
}): PinReachabilityAssessment {
  const roadResult = evaluateRoadReachability({ lat: params.lat, lng: params.lng }, params.routeCheck);
  const safeRoadPoint = sanitizeSuggestedRoadPoint(
    roadResult?.suggestedRoadPoint ||
      params.routeCheck?.snappedRoadEnd ||
      params.reverseGeocode?.nearestGeocodeRoadPoint ||
      null
  );

  // Layer 1: Offline water/river/lake/sea/wetland/hill/forest exclusion
  const offlineBlock = checkOfflinePinExclusion(params.lat, params.lng);
  if (offlineBlock) {
    return {
      ...offlineBlock,
      roadSnapDistanceMeters: roadResult?.roadSnapDistanceMeters,
      suggestedRoadPoint: safeRoadPoint,
    };
  }

  // Layer 2 & 3: Multi-result reverse-geocode + <=100m drivable-road verification
  const geoResult = evaluateReverseGeocodeReachability(params.reverseGeocode);

  if (roadResult?.status === 'blocked') {
    return {
      ...roadResult,
      suggestedRoadPoint: safeRoadPoint,
    };
  }

  if (geoResult?.status === 'blocked') {
    return {
      ...geoResult,
      roadSnapDistanceMeters: roadResult?.roadSnapDistanceMeters,
      suggestedRoadPoint: safeRoadPoint,
    };
  }

  // If geocode returned only an approximate / plus_code result:
  if (geoResult?.status === 'soft_warning') {
    // Only approve if Routes API explicitly verified a real drivable road within <=100m
    if (roadResult?.status === 'valid') {
      return {
        status: 'valid',
        pinQuality: 'verified',
        roadSnapDistanceMeters: roadResult.roadSnapDistanceMeters,
        suggestedRoadPoint: safeRoadPoint,
        messageEn: 'Verified reachable by drivable road.',
        messageBn: 'সড়কপথে ডেলিভারিযোগ্য অবস্থান যাচাইকৃত।',
      };
    }
    if (!params.allowFallbackOnApiUnavailable) {
      return {
        status: 'blocked',
        pinQuality: 'needs_review',
        reasonCode: 'APPROXIMATE_ADDRESS',
        suggestedRoadPoint: safeRoadPoint,
        messageEn: safeRoadPoint
          ? 'No verified street or drivable road within 100m was found here (it may be a river, hill, pond, or off-road area). Tap "Snap Pin to Nearest Road" or move the pin onto a named road.'
          : 'No verified street or drivable road within 100m was found here (it may be a river, hill, pond, or off-road area). Please move the pin directly onto a named road or building.',
        messageBn: safeRoadPoint
          ? 'এখানে ১০০ মিটারের মধ্যে কোনো যাচাইকৃত রাস্তা পাওয়া যায়নি (নদী, পাহাড়, পুকুর বা দুর্গম এলাকা হতে পারে)। "কাছের রাস্তায় পিন সরান" চাপুন অথবা পিনটি সরাসরি রাস্তার ওপর বসান।'
          : 'এখানে ১০০ মিটারের মধ্যে কোনো যাচাইকৃত রাস্তা পাওয়া যায়নি (নদী, পাহাড়, পুকুর বা দুর্গম এলাকা হতে পারে)। অনুগ্রহ করে পিনটি সরাসরি পরিচিত রাস্তা বা বাড়ির ওপর বসান।',
      };
    }
  }

  // Fail-Closed check when interactive map requires verified road/street proof
  if (params.requireVerifiedRoad && !params.allowFallbackOnApiUnavailable) {
    const hasRoadProof = roadResult?.status === 'valid';
    const hasStreetProof =
      geoResult?.status === 'valid' && Boolean(params.reverseGeocode?.hasVerifiedStreetResult);

    if (!hasRoadProof && !hasStreetProof) {
      return {
        status: 'blocked',
        pinQuality: 'needs_review',
        reasonCode: 'APPROXIMATE_ADDRESS',
        suggestedRoadPoint: safeRoadPoint,
        messageEn: safeRoadPoint
          ? 'Could not verify a reachable road within 100m of this spot. Tap "Snap Pin to Nearest Road" or place the pin directly on a mapped street.'
          : 'Could not verify a reachable road within 100m of this spot. Please search your address or place the pin directly on a mapped street.',
        messageBn: safeRoadPoint
          ? 'এই অবস্থানের ১০০ মিটারের মধ্যে পৌঁছানো যায় এমন রাস্তা নিশ্চিত করা যায়নি। "কাছের রাস্তায় পিন সরান" চাপুন অথবা ম্যাপের রাস্তায় পিন বসান।'
          : 'এই অবস্থানের ১০০ মিটারের মধ্যে পৌঁছানো যায় এমন রাস্তা নিশ্চিত করা যায়নি। অনুগ্রহ করে ঠিকানা সার্চ করুন অথবা ম্যাপের রাস্তায় পিন বসান।',
      };
    }
  }

  return {
    status: 'valid',
    pinQuality: 'verified',
    roadSnapDistanceMeters: roadResult?.roadSnapDistanceMeters,
    suggestedRoadPoint: safeRoadPoint,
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
