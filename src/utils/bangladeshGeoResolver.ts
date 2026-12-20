import {
  BANGLADESH_64_DISTRICTS,
  BANGLADESH_DIVISIONS,
  DistrictGeo,
  ThanaArea,
  getDistrictById,
} from '../data/bangladeshGeo';
import {
  DEFAULT_SHOP_LAT,
  DEFAULT_SHOP_LNG,
  DEFAULT_SERVICE_RADIUS_KM,
  OXYGEN_CHATTOGRAM_ZONES,
  calculateHaversineDistanceKm,
  evaluateAdminServiceArea,
  resolveConfiguredFreePickupZones,
} from './geoDistance';
import type { FreePickupZone } from '../types/tailor';

export interface AddressComponentLike {
  longText?: string;
  shortText?: string;
  long_name?: string;
  short_name?: string;
  types?: string[];
}

export interface ResolvedBangladeshLocation {
  isInsideBangladesh: boolean;
  countryCode?: string;
  divisionEn: string;
  divisionBn: string;
  districtId: string;
  districtNameEn: string;
  districtNameBn: string;
  thanaId: string;
  thanaNameEn: string;
  thanaNameBn: string;
  areaName: string;
  formattedAddress?: string;
  matchedAdminZoneId?: string;
  matchedAdminZoneNameEn?: string;
  matchedAdminZoneNameBn?: string;
  resolutionSource:
    | 'admin_zone'
    | 'places_components'
    | 'reverse_geocode'
    | 'coord_fallback'
    | 'outside_bd';
}

export interface GeoCoordTarget {
  lat: number;
  lng: number;
  zoom: number;
}

/**
 * Coarse national bounding box for fast rejection before polygon point-in-polygon check.
 * Covers all mainland Bangladesh plus coastal islands (Bhola, Hatiya, Sandwip, Kutubdia, St. Martin's).
 */
const BD_MIN_LAT = 20.54;
const BD_MAX_LAT = 26.68;
const BD_MIN_LNG = 88.0;
const BD_MAX_LNG = 92.72;

/**
 * Ordered counter-clockwise polygon [lat, lng] tracing Bangladesh's international border
 * and Bay of Bengal coastal islands. Designed to keep major cross-border Indian/Myanmar cities
 * (Kolkata, Agartala, Siliguri, Shillong, Cooch Behar, Aizawl, Sittwe) strictly outside while
 * keeping all 64 districts and coastal islands cleanly inside.
 */
const BANGLADESH_BORDER_POLYGON: ReadonlyArray<readonly [number, number]> = [
  // Far North-West (Tetulia / Panchagarh)
  [26.64, 88.34],
  [26.52, 88.55],
  [26.38, 88.78],
  [26.40, 89.03], // Patgram / Burimari
  [26.06, 89.26], // Lalmonirhat south of Cooch Behar
  [26.25, 89.70], // Bhurungamari / Kurigram
  [25.92, 89.90], // Rowmari
  [25.44, 89.85], // Jamalpur / Sherpur west
  [25.24, 90.35], // Haluaghat / Netrokona
  [25.18, 91.05], // Sunamganj north (south of Shillong)
  [25.21, 91.95], // Jaflong / Sylhet north
  [25.05, 92.46], // Kanaighat / Zakiganj
  [24.75, 92.48], // Beanibazar / Barlekha
  [24.30, 92.18], // Kulaura / Kamalganj
  [24.16, 91.42], // Madhabpur / Habiganj (north of Tripura)
  // Tripura indentation (keeps Agartala 23.8315, 91.2868 strictly outside)
  [23.98, 91.24], // Bijoynagar / Brahmanbaria east
  [23.88, 91.21], // Akhaura border
  [23.74, 91.16], // Kasba border
  [23.46, 91.26], // Cumilla east (Bibir Bazar)
  [23.18, 91.34], // Chauddagram
  [23.22, 91.46], // Parshuram / Feni north
  [23.02, 91.54], // Chhagalnaiya
  [22.97, 91.72], // Ramgarh / Khagrachhari west
  // Chittagong Hill Tracts (Khagrachhari, Rangamati, Bandarban)
  [23.35, 91.95], // Panchhari
  [23.74, 92.22], // Baghaichhari / Sajek
  [23.38, 92.45], // Barkal / Rangamati east
  [22.65, 92.55], // Juraichhari / Belaichhari
  [21.95, 92.64], // Thanchi / Bandarban east
  [21.25, 92.45], // Naikhongchhari / Myanmar border
  [20.73, 92.38], // Teknaf
  [20.56, 92.36], // St. Martin's Island
  [20.56, 92.25],
  [21.15, 91.92], // Cox's Bazar coast
  [21.75, 91.78], // Kutubdia / Banshkhali
  [22.15, 91.65], // Sandwip / Chattogram coast
  [22.02, 91.15], // Hatiya
  [21.70, 90.65], // Bhola / Char Fasson
  [21.75, 90.08], // Kuakata / Patuakhali / Barguna
  [21.65, 89.45], // Sundarbans south
  [21.68, 89.02], // Sundarbans west (Satkhira)
  // Western border with West Bengal (keeps Kolkata 22.5726, 88.3639 strictly outside)
  [22.35, 88.95], // Kaliganj / Satkhira west
  [22.72, 88.91], // Kalaroa / Satkhira
  [23.04, 88.88], // Benapole / Jashore
  [23.48, 88.62], // Chuadanga / Meherpur west
  [23.88, 88.58], // Mujibnagar / Kushtia west
  [24.28, 88.45], // Rajshahi / Godagari
  [24.66, 88.02], // Shibganj / Chapainawabganj west
  [25.08, 88.38], // Naogaon / Porsha
  [25.35, 88.82], // Joypurhat / Hili
  [25.75, 88.55], // Dinajpur west
  [25.92, 88.14], // Thakurgaon / Haripur
  [26.35, 88.22], // Panchagarh west
];

/**
 * Ray-casting point-in-polygon check for Bangladesh national boundary.
 */
export function isPointInsideBangladesh(lat: number, lng: number): boolean {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (lat < BD_MIN_LAT || lat > BD_MAX_LAT || lng < BD_MIN_LNG || lng > BD_MAX_LNG) {
    return false;
  }

  let inside = false;
  const n = BANGLADESH_BORDER_POLYGON.length;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const [yi, xi] = BANGLADESH_BORDER_POLYGON[i];
    const [yj, xj] = BANGLADESH_BORDER_POLYGON[j];
    const intersects =
      yi > lat !== yj > lat &&
      lng < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-12) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

export const BANGLADESH_DIVISION_COORDS: Record<string, GeoCoordTarget> = {
  dhaka: { lat: 23.8103, lng: 90.4125, zoom: 10 },
  chattogram: { lat: 22.3569, lng: 91.7832, zoom: 10 },
  rajshahi: { lat: 24.3745, lng: 88.6042, zoom: 10 },
  khulna: { lat: 22.8456, lng: 89.5403, zoom: 10 },
  barishal: { lat: 22.701, lng: 90.3535, zoom: 10 },
  sylhet: { lat: 24.8949, lng: 91.8687, zoom: 10 },
  rangpur: { lat: 25.7439, lng: 89.2752, zoom: 10 },
  mymensingh: { lat: 24.7471, lng: 90.4203, zoom: 10 },
};

/**
 * Centroid coordinates for all 64 districts of Bangladesh.
 * Used for both offline coordinate-to-district fallback and Dropdown -> Map camera re-centering.
 */
export const BANGLADESH_DISTRICT_COORDS: Record<string, GeoCoordTarget> = {
  // Dhaka Division (13)
  dhaka: { lat: 23.8103, lng: 90.4125, zoom: 12 },
  gazipur: { lat: 23.9999, lng: 90.4203, zoom: 12 },
  narayanganj: { lat: 23.6238, lng: 90.5000, zoom: 12 },
  tangail: { lat: 24.2513, lng: 89.9167, zoom: 12 },
  manikganj: { lat: 23.8617, lng: 90.0003, zoom: 12 },
  munshiganj: { lat: 23.5422, lng: 90.5305, zoom: 12 },
  narsingdi: { lat: 23.9322, lng: 90.7154, zoom: 12 },
  faridpur: { lat: 23.6071, lng: 89.8429, zoom: 12 },
  gopalganj: { lat: 23.0051, lng: 89.8266, zoom: 12 },
  madaripur: { lat: 23.1641, lng: 90.1897, zoom: 12 },
  rajbari: { lat: 23.7574, lng: 89.6445, zoom: 12 },
  shariatpur: { lat: 23.2423, lng: 90.4348, zoom: 12 },
  kishoreganj: { lat: 24.4449, lng: 90.7766, zoom: 12 },

  // Chattogram Division (11)
  chattogram: { lat: 22.3569, lng: 91.8123, zoom: 12 },
  coxsbazar: { lat: 21.4272, lng: 92.0058, zoom: 12 },
  cumilla: { lat: 23.4607, lng: 91.1809, zoom: 12 },
  feni: { lat: 23.0159, lng: 91.3976, zoom: 12 },
  brahmanbaria: { lat: 23.9571, lng: 91.1119, zoom: 12 },
  noakhali: { lat: 22.8696, lng: 91.0994, zoom: 12 },
  chandpur: { lat: 23.2333, lng: 90.6713, zoom: 12 },
  lakshmipur: { lat: 22.9447, lng: 90.8282, zoom: 12 },
  bandarban: { lat: 22.1953, lng: 92.2184, zoom: 12 },
  khagrachhari: { lat: 23.1193, lng: 91.9847, zoom: 12 },
  rangamati: { lat: 22.6533, lng: 92.1789, zoom: 12 },

  // Rajshahi Division (8)
  rajshahi: { lat: 24.3745, lng: 88.6042, zoom: 12 },
  bogura: { lat: 24.8465, lng: 89.3773, zoom: 12 },
  pabna: { lat: 24.0064, lng: 89.2372, zoom: 12 },
  sirajganj: { lat: 24.4534, lng: 89.7007, zoom: 12 },
  naogaon: { lat: 24.7936, lng: 88.9318, zoom: 12 },
  natore: { lat: 24.4206, lng: 89.0003, zoom: 12 },
  chapainawabganj: { lat: 24.5965, lng: 88.2775, zoom: 12 },
  joypurhat: { lat: 25.0968, lng: 89.0227, zoom: 12 },

  // Khulna Division (10)
  khulna: { lat: 22.8456, lng: 89.5403, zoom: 12 },
  jashore: { lat: 23.1664, lng: 89.2081, zoom: 12 },
  kushtia: { lat: 23.9013, lng: 89.1205, zoom: 12 },
  satkhira: { lat: 22.7185, lng: 89.0705, zoom: 12 },
  bagerhat: { lat: 22.6516, lng: 89.7859, zoom: 12 },
  jhenaidah: { lat: 23.5448, lng: 89.1539, zoom: 12 },
  chuadanga: { lat: 23.6402, lng: 88.8418, zoom: 12 },
  magura: { lat: 23.4873, lng: 89.4199, zoom: 12 },
  meherpur: { lat: 23.7622, lng: 88.6318, zoom: 12 },
  narail: { lat: 23.1725, lng: 89.5127, zoom: 12 },

  // Barishal Division (6)
  barishal: { lat: 22.7010, lng: 90.3535, zoom: 12 },
  bhola: { lat: 22.6859, lng: 90.6482, zoom: 12 },
  patuakhali: { lat: 22.3596, lng: 90.3299, zoom: 12 },
  pirojpur: { lat: 22.5841, lng: 89.9720, zoom: 12 },
  barguna: { lat: 22.1592, lng: 90.1256, zoom: 12 },
  jhalokati: { lat: 22.6406, lng: 90.1987, zoom: 12 },

  // Sylhet Division (4)
  sylhet: { lat: 24.8949, lng: 91.8687, zoom: 12 },
  moulvibazar: { lat: 24.4829, lng: 91.7774, zoom: 12 },
  habiganj: { lat: 24.3749, lng: 91.4155, zoom: 12 },
  sunamganj: { lat: 25.0658, lng: 91.3950, zoom: 12 },

  // Rangpur Division (8)
  rangpur: { lat: 25.7439, lng: 89.2752, zoom: 12 },
  dinajpur: { lat: 25.6217, lng: 88.6355, zoom: 12 },
  kurigram: { lat: 25.8054, lng: 89.6362, zoom: 12 },
  gaibandha: { lat: 25.3288, lng: 89.5281, zoom: 12 },
  nilphamari: { lat: 25.9318, lng: 88.8561, zoom: 12 },
  panchagarh: { lat: 26.3411, lng: 88.5542, zoom: 12 },
  thakurgaon: { lat: 26.0337, lng: 88.4617, zoom: 12 },
  lalmonirhat: { lat: 25.9923, lng: 89.2847, zoom: 12 },

  // Mymensingh Division (4)
  mymensingh: { lat: 24.7471, lng: 90.4203, zoom: 12 },
  jamalpur: { lat: 24.9375, lng: 89.9378, zoom: 12 },
  netrokona: { lat: 24.8710, lng: 90.7279, zoom: 12 },
  sherpur: { lat: 25.0205, lng: 90.0153, zoom: 12 },
};

/**
 * Detailed coordinates for Chattogram, Dhaka, and key city thanas/upazilas
 * so pinning or dropdown selection syncs accurately down to thana level.
 */
export const BANGLADESH_THANA_COORDS: Record<string, GeoCoordTarget> = {
  // Chattogram thanas
  oxygen_bayazid: { lat: 22.3918, lng: 91.8215, zoom: 14 },
  kulgaon_baluchara: { lat: 22.4025, lng: 91.8240, zoom: 14 },
  muradpur_2nogate: { lat: 22.3690, lng: 91.8275, zoom: 14 },
  panchlaish: { lat: 22.3665, lng: 91.8270, zoom: 14 },
  gec_nasirabad: { lat: 22.3592, lng: 91.8215, zoom: 14 },
  khulshi: { lat: 22.3605, lng: 91.8055, zoom: 14 },
  chawkbazar_ctg: { lat: 22.3525, lng: 91.8365, zoom: 14 },
  kotwali_ctg: { lat: 22.3365, lng: 91.8365, zoom: 14 },
  agrabad: { lat: 22.3265, lng: 91.8115, zoom: 14 },
  halishahar: { lat: 22.3295, lng: 91.7850, zoom: 14 },
  hathazari: { lat: 22.5070, lng: 91.8070, zoom: 13 },
  sitakunda: { lat: 22.6195, lng: 91.6615, zoom: 13 },
  patiya: { lat: 22.2950, lng: 91.9790, zoom: 13 },

  // Dhaka thanas
  dhanmondi: { lat: 23.7461, lng: 90.3742, zoom: 14 },
  gulshan: { lat: 23.7925, lng: 90.4078, zoom: 14 },
  banani: { lat: 23.7937, lng: 90.4066, zoom: 14 },
  uttara: { lat: 23.8759, lng: 90.3795, zoom: 14 },
  mirpur: { lat: 23.8223, lng: 90.3654, zoom: 14 },
  mohammadpur: { lat: 23.7662, lng: 90.3589, zoom: 14 },
  bashundhara: { lat: 23.8191, lng: 90.4526, zoom: 14 },
  badda: { lat: 23.7805, lng: 90.4267, zoom: 14 },
  old_dhaka: { lat: 23.7104, lng: 90.4074, zoom: 14 },
  motijheel: { lat: 23.7330, lng: 90.4172, zoom: 14 },
  tejgaon: { lat: 23.7598, lng: 90.3917, zoom: 14 },
  khilgaon: { lat: 23.7566, lng: 90.4266, zoom: 14 },
  savar: { lat: 23.8583, lng: 90.2667, zoom: 13 },
  keraniganj: { lat: 23.6928, lng: 90.3133, zoom: 13 },
  dhamrai: { lat: 23.9089, lng: 90.2149, zoom: 13 },

  // Major city thanas
  tongie: { lat: 23.8979, lng: 90.4023, zoom: 14 },
  gazipur_sadar: { lat: 23.9999, lng: 90.4203, zoom: 13 },
  narayanganj_sadar: { lat: 23.6238, lng: 90.5000, zoom: 13 },
  fatullah: { lat: 23.6430, lng: 90.4830, zoom: 14 },
  siddhirganj: { lat: 23.6790, lng: 90.5170, zoom: 14 },
  coxs_sadar: { lat: 21.4272, lng: 92.0058, zoom: 13 },
  teknaf: { lat: 20.8624, lng: 92.2977, zoom: 13 },
  ukhiya: { lat: 21.2833, lng: 92.1000, zoom: 13 },
  cumilla_sadar: { lat: 23.4607, lng: 91.1809, zoom: 13 },
  feni_sadar: { lat: 23.0159, lng: 91.3976, zoom: 13 },
  kotwali_sylhet: { lat: 24.8949, lng: 91.8687, zoom: 14 },
  amberkhana: { lat: 24.9048, lng: 91.8687, zoom: 14 },
  upashahar_sylhet: { lat: 24.8868, lng: 91.8832, zoom: 14 },
  south_surma: { lat: 24.8740, lng: 91.8680, zoom: 14 },
  sreemangal: { lat: 24.3065, lng: 91.7296, zoom: 13 },
  boalia: { lat: 24.3745, lng: 88.6042, zoom: 14 },
  motihar: { lat: 24.3690, lng: 88.6370, zoom: 14 },
  sonadanga: { lat: 22.8156, lng: 89.5467, zoom: 14 },
  khalishpur: { lat: 22.8520, lng: 89.5440, zoom: 14 },
  barishal_sadar: { lat: 22.7010, lng: 90.3535, zoom: 13 },
  rangpur_sadar: { lat: 25.7439, lng: 89.2752, zoom: 13 },
  mymensingh_sadar: { lat: 24.7471, lng: 90.4203, zoom: 13 },
};

const DISTRICT_ALIAS_TO_ID: Record<string, string> = {
  chittagong: 'chattogram',
  chattogram: 'chattogram',
  'চট্টগ্রাম': 'chattogram',
  comilla: 'cumilla',
  cumilla: 'cumilla',
  'কুমিল্লা': 'cumilla',
  jessore: 'jashore',
  jashore: 'jashore',
  'যশোর': 'jashore',
  bogra: 'bogura',
  bogura: 'bogura',
  'বগুড়া': 'bogura',
  'বগুড়া': 'bogura',
  barisal: 'barishal',
  barishal: 'barishal',
  'বরিশাল': 'barishal',
  "cox's bazar": 'coxsbazar',
  'coxs bazar': 'coxsbazar',
  'cox bazar': 'coxsbazar',
  coxsbazar: 'coxsbazar',
  'কক্সবাজার': 'coxsbazar',
  'chapai nawabganj': 'chapainawabganj',
  chapainawabganj: 'chapainawabganj',
  nawabganj: 'chapainawabganj',
  'চাঁপাইনবাবগঞ্জ': 'chapainawabganj',
  brahmanbaria: 'brahmanbaria',
  'b. baria': 'brahmanbaria',
  bbaria: 'brahmanbaria',
  khagrachari: 'khagrachhari',
  khagrachhari: 'khagrachhari',
  jhalokathi: 'jhalokati',
  jhalakathi: 'jhalokati',
  jhalakati: 'jhalokati',
  jhalokati: 'jhalokati',
  maulvibazar: 'moulvibazar',
  moulvibazar: 'moulvibazar',
  netrakona: 'netrokona',
  netrokona: 'netrokona',
  narainganj: 'narayanganj',
  narayanganj: 'narayanganj',
  munsiganj: 'munshiganj',
  munshiganj: 'munshiganj',
  laxmipur: 'lakshmipur',
  lakshmipur: 'lakshmipur',
  jhenidah: 'jhenaidah',
  jhenaidah: 'jhenaidah',
  shariyatpur: 'shariatpur',
  shariatpur: 'shariatpur',
  panchagar: 'panchagarh',
  panchagarh: 'panchagarh',
  gaibanda: 'gaibandha',
  gaibandha: 'gaibandha',
};

const THANA_KEYWORD_ALIASES: Record<string, Record<string, string[]>> = {
  chattogram: {
    oxygen_bayazid: ['oxygen', 'bayazid', 'baizid', 'shershah', 'wazedia', 'jalalabad', 'cantonment'],
    kulgaon_baluchara: ['kulgaon', 'baluchara', 'baluchora'],
    muradpur_2nogate: ['muradpur', '2 no gate', '2no gate', 'ruby gate', 'aturar', 'hamjarbag', 'sholoshahar', 'bahaddarhat', 'chandgaon'],
    panchlaish: ['panchlaish', 'polytechnic', 'medical', 'chandranagar', 'hillview', 'probortok', 'prabartak'],
    gec_nasirabad: ['gec', 'nasirabad', 'mehedibag', 'wasa', 'dampara', 'lalkhan'],
    khulshi: ['khulshi', 'zakir hossain', 'pahartali', 'akbarshah', 'foys lake'],
    chawkbazar_ctg: ['chawkbazar', 'chawk bazar', 'jamalkhan', 'bakalia', 'kazi dewri', 'andarkilla'],
    kotwali_ctg: ['kotwali', 'new market', 'station road', 'khatunganj', 'chaktai', 'patharghata', 'sadarghat', 'enayet bazar'],
    agrabad: ['agrabad', 'double mooring', 'dewanhat', 'badamtoli', 'tigerpass', 'choumohoni', 'patenga', 'epz', 'cepz', 'bandar'],
    halishahar: ['halishahar', 'halishohar', 'rampur', 'noya bazar', 'kattoli'],
    hathazari: ['hathazari', 'chittagong university', 'cu gate', 'fatehabad', 'madunaghat', 'raozan', 'fatikchhari'],
    sitakunda: ['sitakunda', 'bhatiary', 'kumira', 'faujdarhat', 'mirsharai', 'sandwip'],
    patiya: ['patiya', 'karnaphuli', 'anwara', 'boalkhali', 'chandanaish', 'satkania', 'lohagara', 'banshkhali'],
  },
  dhaka: {
    dhanmondi: ['dhanmondi', 'kalabagan', 'zigatola', 'satmasjid', 'panthapath', 'new market', 'elephant road'],
    gulshan: ['gulshan', 'baridhara', 'niketan'],
    banani: ['banani', 'mohakhali', 'dohs'],
    uttara: ['uttara', 'airport', 'diabari', 'dakshinkhan', 'uttarkhan', 'turag', 'ashkona'],
    mirpur: ['mirpur', 'pallabi', 'kafrul', 'kazipara', 'shewrapara', 'agargaon', 'darus salam'],
    mohammadpur: ['mohammadpur', 'lalmatia', 'adabor', 'bosila', 'shyamoli'],
    bashundhara: ['bashundhara', 'kuril', 'khilkhet', 'nikunja', 'vatara', 'pragati'],
    badda: ['badda', 'rampura', 'merul', 'aftabnagar', 'banasree', 'hatirjheel'],
    old_dhaka: ['lalbagh', 'sadarghat', 'wari', 'sutrapur', 'kotwali', 'chawkbazar', 'gandaria', 'jatrabari', 'demra', 'old dhaka'],
    motijheel: ['motijheel', 'paltan', 'dilkusha', 'kakrail', 'shantinagar', 'segunchbagicha', 'ramna', 'shahbag'],
    tejgaon: ['tejgaon', 'farmgate', 'karwan bazar', 'kawran bazar', 'eskaton', 'moghbazar', 'nakhalpara'],
    khilgaon: ['khilgaon', 'malibagh', 'goran', 'basabo', 'mugda', 'sabujbagh', 'shahjahanpur'],
    savar: ['savar', 'ashulia', 'hemayetpur', 'jahangirnagar'],
    keraniganj: ['keraniganj', 'jinjira', 'hasnabad'],
    dhamrai: ['dhamrai'],
  },
  sylhet: {
    kotwali_sylhet: ['zindabazar', 'kotwali', 'bandarbazar', 'subidbazar', 'mirabazar'],
    amberkhana: ['amberkhana', 'shibganj', 'tilagarh', 'modina market', 'akhalia'],
    upashahar_sylhet: ['upashahar', 'shahjalal upashahar', 'mendibag'],
    south_surma: ['south surma', 'kadamtali', 'humayun rashid'],
    beanibazar: ['beanibazar'],
    golapganj: ['golapganj'],
    biswanath: ['biswanath'],
  },
};

function cleanAdminSuffix(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/\b(district|zila|zilla|division|sadar upazila|upazila|thana|municipality|city corporation|metropolitan|bangladesh)\b/g, ' ')
    .replace(/[.,/()-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function matchBangladeshDistrictByName(raw?: string | null): DistrictGeo | undefined {
  if (!raw || !raw.trim()) return undefined;
  const trimmed = raw.trim();
  const lower = trimmed.toLowerCase();
  const cleaned = cleanAdminSuffix(trimmed);

  // Direct alias match
  if (DISTRICT_ALIAS_TO_ID[lower]) {
    return getDistrictById(DISTRICT_ALIAS_TO_ID[lower]);
  }
  if (DISTRICT_ALIAS_TO_ID[cleaned]) {
    return getDistrictById(DISTRICT_ALIAS_TO_ID[cleaned]);
  }

  // Exact match against 64 districts
  const direct = BANGLADESH_64_DISTRICTS.find(
    (d) =>
      d.id === lower ||
      d.id === cleaned ||
      d.nameEn.toLowerCase() === lower ||
      d.nameEn.toLowerCase() === cleaned ||
      d.nameBn === trimmed
  );
  if (direct) return direct;

  // Token / substring match (prefer longer names first so "Cox's Bazar" beats short tokens)
  const sorted = [...BANGLADESH_64_DISTRICTS].sort((a, b) => b.nameEn.length - a.nameEn.length);
  for (const [alias, distId] of Object.entries(DISTRICT_ALIAS_TO_ID)) {
    if (alias.length >= 4 && (lower.includes(alias) || cleaned.includes(alias))) {
      const found = getDistrictById(distId);
      if (found) return found;
    }
  }
  for (const dist of sorted) {
    const distLower = dist.nameEn.toLowerCase();
    if (cleaned.includes(distLower) || trimmed.includes(dist.nameBn)) {
      return dist;
    }
  }
  return undefined;
}

export function matchThanaInDistrict(
  district: DistrictGeo,
  texts: Array<string | undefined | null>,
  coords?: { lat: number; lng: number }
): ThanaArea {
  const combined = texts
    .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
    .map((t) => t.toLowerCase())
    .join(' | ');

  if (combined) {
    // 1. Keyword aliases for major districts
    const aliasMap = THANA_KEYWORD_ALIASES[district.id];
    if (aliasMap) {
      for (const [thanaId, keywords] of Object.entries(aliasMap)) {
        if (keywords.some((kw) => combined.includes(kw))) {
          const found = district.thanas.find((th) => th.id === thanaId);
          if (found) return found;
        }
      }
    }

    // 2. Direct name / token match against district.thanas
    for (const thana of district.thanas) {
      const cleanedParts = thana.nameEn
        .toLowerCase()
        .replace(/\(.*?\)/g, ' ')
        .split(/[/,&-]+/)
        .map((p) => p.replace(/\bsadar\b/g, '').trim())
        .filter((p) => p.length >= 3);

      if (
        combined.includes(thana.nameEn.toLowerCase()) ||
        (thana.nameBn && texts.some((tx) => tx && tx.includes(thana.nameBn))) ||
        cleanedParts.some((part) => combined.includes(part))
      ) {
        return thana;
      }
    }
  }

  // 3. Nearest known thana centroid inside this district if coordinates are supplied
  if (coords && Number.isFinite(coords.lat) && Number.isFinite(coords.lng)) {
    let bestThana: ThanaArea | undefined;
    let bestDist = Infinity;
    for (const thana of district.thanas) {
      const coord = BANGLADESH_THANA_COORDS[thana.id];
      if (!coord) continue;
      const dist = calculateHaversineDistanceKm(coords.lat, coords.lng, coord.lat, coord.lng);
      if (dist < bestDist) {
        bestDist = dist;
        bestThana = thana;
      }
    }
    if (bestThana && bestDist <= 35) {
      return bestThana;
    }
  }

  return district.thanas[0] || { id: '', nameEn: district.nameEn, nameBn: district.nameBn };
}

export function findNearestBangladeshDistrict(lat: number, lng: number): DistrictGeo {
  let nearestId = 'chattogram';
  let minKm = Infinity;
  for (const [distId, coord] of Object.entries(BANGLADESH_DISTRICT_COORDS)) {
    const km = calculateHaversineDistanceKm(lat, lng, coord.lat, coord.lng);
    if (km < minKm) {
      minKm = km;
      nearestId = distId;
    }
  }
  return getDistrictById(nearestId) || BANGLADESH_64_DISTRICTS[0];
}

export function extractFromAddressComponents(components?: AddressComponentLike[] | null): {
  countryCode?: string;
  adminLevel1?: string;
  adminLevel2?: string;
  adminLevel3?: string;
  locality?: string;
  sublocality?: string;
  neighborhood?: string;
} {
  if (!Array.isArray(components) || components.length === 0) return {};
  const getLong = (c: AddressComponentLike) => (c.longText || c.long_name || '').trim();
  const getShort = (c: AddressComponentLike) => (c.shortText || c.short_name || '').trim();
  const hasType = (c: AddressComponentLike, t: string) =>
    Array.isArray(c.types) && c.types.includes(t);

  let countryCode: string | undefined;
  let adminLevel1: string | undefined;
  let adminLevel2: string | undefined;
  let adminLevel3: string | undefined;
  let locality: string | undefined;
  let sublocality: string | undefined;
  let neighborhood: string | undefined;

  for (const comp of components) {
    if (hasType(comp, 'country')) {
      countryCode = (getShort(comp) || getLong(comp)).toUpperCase();
    } else if (hasType(comp, 'administrative_area_level_1') && !adminLevel1) {
      adminLevel1 = getLong(comp);
    } else if (hasType(comp, 'administrative_area_level_2') && !adminLevel2) {
      adminLevel2 = getLong(comp);
    } else if (hasType(comp, 'administrative_area_level_3') && !adminLevel3) {
      adminLevel3 = getLong(comp);
    } else if (hasType(comp, 'locality') && !locality) {
      locality = getLong(comp);
    } else if (
      (hasType(comp, 'sublocality_level_1') || hasType(comp, 'sublocality')) &&
      !sublocality
    ) {
      sublocality = getLong(comp);
    } else if (hasType(comp, 'neighborhood') && !neighborhood) {
      neighborhood = getLong(comp);
    }
  }

  return {
    countryCode,
    adminLevel1,
    adminLevel2,
    adminLevel3,
    locality,
    sublocality,
    neighborhood,
  };
}

export interface ResolvePinParams {
  lat: number;
  lng: number;
  countryCode?: string;
  addressComponents?: AddressComponentLike[];
  formattedAddress?: string;
  displayName?: string;
  reverseGeocodeData?: {
    countryCode?: string;
    division?: string;
    district?: string;
    thana?: string;
    locality?: string;
    formattedAddress?: string;
  } | null;
  shopLat?: number | null;
  shopLng?: number | null;
  radiusKm?: number | null;
  configuredZones?: FreePickupZone[] | null;
}

/**
 * Authoritative multi-layer Bangladesh location resolver for a pinned coordinate:
 * 1) Strict Bangladesh check (explicit countryCode === 'BD' or Bangladesh border polygon)
 * 2) Admin local delivery zone priority match
 * 3) Places API (New) addressComponents or server reverse-geocode extraction
 * 4) Deterministic 64-district + thana centroid fallback
 */
export function resolveBangladeshLocationFromPin(
  params: ResolvePinParams
): ResolvedBangladeshLocation {
  const { lat, lng } = params;
  const extracted = extractFromAddressComponents(params.addressComponents);
  const explicitCountry = (
    params.countryCode ||
    params.reverseGeocodeData?.countryCode ||
    extracted.countryCode ||
    ''
  )
    .trim()
    .toUpperCase();

  // Strict Bangladesh check: reject if explicit non-BD country OR outside BD polygon without explicit BD confirmation
  const isInsideBD =
    explicitCountry !== ''
      ? explicitCountry === 'BD' || explicitCountry === 'BANGLADESH'
      : isPointInsideBangladesh(lat, lng);

  if (!isInsideBD) {
    return {
      isInsideBangladesh: false,
      countryCode: explicitCountry || undefined,
      divisionEn: '',
      divisionBn: '',
      districtId: '',
      districtNameEn: '',
      districtNameBn: '',
      thanaId: '',
      thanaNameEn: '',
      thanaNameBn: '',
      areaName: '',
      formattedAddress:
        params.formattedAddress || params.reverseGeocodeData?.formattedAddress || undefined,
      resolutionSource: 'outside_bd',
    };
  }

  const enabledZones = resolveConfiguredFreePickupZones(params.configuredZones).filter(
    (z) => z.enabled !== false
  );
  const adminEval = evaluateAdminServiceArea(
    lat,
    lng,
    params.shopLat ?? DEFAULT_SHOP_LAT,
    params.shopLng ?? DEFAULT_SHOP_LNG,
    params.radiusKm ?? DEFAULT_SERVICE_RADIUS_KM,
    enabledZones
  );

  const matchedZoneObj = adminEval.matchedCustomZone
    ? enabledZones.find((z) => z.id === adminEval.matchedCustomZone?.id)
    : undefined;

  const candidateFormatted =
    params.formattedAddress || params.reverseGeocodeData?.formattedAddress || undefined;

  // Candidate text strings for thana/area matching
  const areaCandidates = [
    params.reverseGeocodeData?.thana,
    params.reverseGeocodeData?.locality,
    extracted.sublocality,
    extracted.neighborhood,
    extracted.adminLevel3,
    extracted.locality,
    params.displayName,
    candidateFormatted,
  ];

  // Layer 1: Admin local service zone match (always Chattogram local workshop area)
  if (adminEval.isInsideFreeZone) {
    const ctgDistrict = getDistrictById('chattogram') || BANGLADESH_64_DISTRICTS[0];
    const zoneThana =
      (matchedZoneObj?.thanaId
        ? ctgDistrict.thanas.find((t) => t.id === matchedZoneObj.thanaId)
        : undefined) ||
      matchThanaInDistrict(ctgDistrict, areaCandidates, { lat, lng });

    const areaName =
      matchedZoneObj?.nameEn ||
      params.displayName ||
      params.reverseGeocodeData?.locality ||
      extracted.sublocality ||
      zoneThana.nameEn;

    return {
      isInsideBangladesh: true,
      countryCode: 'BD',
      divisionEn: ctgDistrict.divisionEn,
      divisionBn: ctgDistrict.divisionBn,
      districtId: ctgDistrict.id,
      districtNameEn: ctgDistrict.nameEn,
      districtNameBn: ctgDistrict.nameBn,
      thanaId: zoneThana.id,
      thanaNameEn: zoneThana.nameEn,
      thanaNameBn: zoneThana.nameBn,
      areaName,
      formattedAddress: candidateFormatted || matchedZoneObj?.nameEn,
      matchedAdminZoneId: matchedZoneObj?.id,
      matchedAdminZoneNameEn: matchedZoneObj?.nameEn,
      matchedAdminZoneNameBn: matchedZoneObj?.nameBn,
      resolutionSource: 'admin_zone',
    };
  }

  // Layer 2: Resolve District from Places addressComponents or Server Reverse Geocode
  let matchedDistrict: DistrictGeo | undefined;
  let resolutionSource: ResolvedBangladeshLocation['resolutionSource'] = 'coord_fallback';

  // Priority order: adminLevel2 (District in BD) -> reverseGeocode.district -> locality -> formattedAddress -> adminLevel1
  const placesDistrictCandidates = [
    extracted.adminLevel2,
    extracted.locality,
    extracted.adminLevel3,
    params.formattedAddress,
    params.displayName,
  ];
  for (const cand of placesDistrictCandidates) {
    const found = matchBangladeshDistrictByName(cand);
    if (found) {
      matchedDistrict = found;
      resolutionSource = 'places_components';
      break;
    }
  }

  if (!matchedDistrict && params.reverseGeocodeData) {
    const revCandidates = [
      params.reverseGeocodeData.district,
      params.reverseGeocodeData.locality,
      params.reverseGeocodeData.thana,
      params.reverseGeocodeData.formattedAddress,
      params.reverseGeocodeData.division,
    ];
    for (const cand of revCandidates) {
      const found = matchBangladeshDistrictByName(cand);
      if (found) {
        matchedDistrict = found;
        resolutionSource = 'reverse_geocode';
        break;
      }
    }
  }

  // Sanity check: if text matched a district far away (> 140 km, e.g., a road named "Dhaka Trunk Road" in Chattogram),
  // prefer the nearest coordinate district!
  const coordDistrict = findNearestBangladeshDistrict(lat, lng);
  if (matchedDistrict) {
    const distCoord = BANGLADESH_DISTRICT_COORDS[matchedDistrict.id];
    if (distCoord) {
      const kmFromMatched = calculateHaversineDistanceKm(lat, lng, distCoord.lat, distCoord.lng);
      const nearestCoord = BANGLADESH_DISTRICT_COORDS[coordDistrict.id];
      const kmFromNearest = nearestCoord
        ? calculateHaversineDistanceKm(lat, lng, nearestCoord.lat, nearestCoord.lng)
        : kmFromMatched;
      if (kmFromMatched > 120 && kmFromNearest + 40 < kmFromMatched) {
        matchedDistrict = coordDistrict;
        resolutionSource = 'coord_fallback';
      }
    }
  } else {
    matchedDistrict = coordDistrict;
    resolutionSource = 'coord_fallback';
  }

  const matchedThana = matchThanaInDistrict(matchedDistrict, areaCandidates, { lat, lng });

  const cleanArea =
    params.reverseGeocodeData?.locality ||
    extracted.sublocality ||
    extracted.neighborhood ||
    params.displayName ||
    matchedThana.nameEn;

  return {
    isInsideBangladesh: true,
    countryCode: 'BD',
    divisionEn: matchedDistrict.divisionEn,
    divisionBn: matchedDistrict.divisionBn,
    districtId: matchedDistrict.id,
    districtNameEn: matchedDistrict.nameEn,
    districtNameBn: matchedDistrict.nameBn,
    thanaId: matchedThana.id,
    thanaNameEn: matchedThana.nameEn,
    thanaNameBn: matchedThana.nameBn,
    areaName: cleanArea,
    formattedAddress: candidateFormatted,
    resolutionSource,
  };
}

/**
 * Computes the map camera target { lat, lng, zoom } when a customer manually selects
 * a Division, District, Thana, or Admin Local Zone from dropdowns (Two-Way Sync).
 */
export function getCoordinatesForBangladeshSelection(params: {
  division?: string | null;
  district?: string | null;
  thana?: string | null;
  freePickupZoneId?: string | null;
  configuredZones?: FreePickupZone[] | null;
}): GeoCoordTarget | null {
  // 1. Specific Admin local zone coordinate takes highest precision
  if (params.freePickupZoneId && params.freePickupZoneId !== '__outside_local__') {
    const zones = resolveConfiguredFreePickupZones(params.configuredZones);
    const zone = zones.find((z) => z.id === params.freePickupZoneId);
    if (
      zone &&
      typeof zone.lat === 'number' &&
      Number.isFinite(zone.lat) &&
      typeof zone.lng === 'number' &&
      Number.isFinite(zone.lng)
    ) {
      return { lat: zone.lat, lng: zone.lng, zoom: 15 };
    }
  }

  // 2. Specific Thana centroid
  const thanaNorm = (params.thana || '').trim().toLowerCase();
  if (thanaNorm && BANGLADESH_THANA_COORDS[thanaNorm]) {
    return BANGLADESH_THANA_COORDS[thanaNorm];
  }

  // Check OXYGEN_CHATTOGRAM_ZONES by thanaId
  if (thanaNorm) {
    const oxyZone = OXYGEN_CHATTOGRAM_ZONES.find(
      (z) => z.thanaId === thanaNorm || z.id === thanaNorm
    );
    if (oxyZone) {
      return { lat: oxyZone.lat, lng: oxyZone.lng, zoom: 14 };
    }
  }

  // 3. District centroid (accepts id, English name, or alias)
  const districtObj =
    (params.district ? getDistrictById(params.district) : undefined) ||
    matchBangladeshDistrictByName(params.district);
  if (districtObj && BANGLADESH_DISTRICT_COORDS[districtObj.id]) {
    return BANGLADESH_DISTRICT_COORDS[districtObj.id];
  }

  // 4. Division centroid
  const divNorm = (params.division || '').trim().toLowerCase();
  const divObj = BANGLADESH_DIVISIONS.find(
    (d) => d.id === divNorm || d.nameEn.toLowerCase() === divNorm || d.nameBn === params.division
  );
  if (divObj && BANGLADESH_DIVISION_COORDS[divObj.id]) {
    return BANGLADESH_DIVISION_COORDS[divObj.id];
  }

  return null;
}

export interface DistrictThanaValidationResult {
  ok: boolean;
  code?: 'DISTRICT_REQUIRED' | 'INVALID_DISTRICT' | 'THANA_REQUIRED' | 'INVALID_THANA_FOR_DISTRICT';
  errorEn?: string;
  errorBn?: string;
  district?: DistrictGeo;
  thana?: ThanaArea;
}

function normalizeLookupToken(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[_-]+/g, ' ')
    .replace(/[().,/]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Strictly validates that a provided (district, thana) pair exists in Bangladesh's built-in
 * 64-district catalog and that the selected thana belongs to the selected district.
 * Accepts canonical IDs, English names, Bangla names, and (for Chattogram local zones)
 * configured local zone IDs resolved to their parent canonical thanaId.
 */
export function validateDistrictAndThana(params: {
  district?: string | null;
  thana?: string | null;
  localZoneId?: string | null;
  configuredZones?: FreePickupZone[] | null;
}): DistrictThanaValidationResult {
  const rawDistrict = String(params.district || '').trim();
  if (!rawDistrict) {
    return {
      ok: false,
      code: 'DISTRICT_REQUIRED',
      errorEn: 'Please select your District.',
      errorBn: 'অনুগ্রহ করে আপনার জেলা নির্বাচন করুন।',
    };
  }

  const matchedDistrict =
    getDistrictById(rawDistrict.toLowerCase()) || matchBangladeshDistrictByName(rawDistrict);
  if (!matchedDistrict) {
    return {
      ok: false,
      code: 'INVALID_DISTRICT',
      errorEn: 'Please select a valid District from Bangladesh.',
      errorBn: 'অনুগ্রহ করে বাংলাদেশের একটি সঠিক জেলা নির্বাচন করুন।',
    };
  }

  const rawThana = String(params.thana || '').trim();
  const rawThanaLower = rawThana.toLowerCase();
  const isMissingThana = !rawThana || rawThanaLower === '__other__' || rawThanaLower === 'other';

  const zones = resolveConfiguredFreePickupZones(params.configuredZones);
  const findZoneThana = (zoneIdCandidate?: string | null): ThanaArea | undefined => {
    const zClean = String(zoneIdCandidate || '').trim().toLowerCase();
    if (!zClean || zClean === '__outside_local__') return undefined;
    const zone = zones.find(
      (z) =>
        z.id.toLowerCase() === zClean ||
        z.nameEn.toLowerCase() === zClean ||
        z.nameBn === String(zoneIdCandidate || '').trim()
    );
    if (!zone) return undefined;
    if (zone.districtId && zone.districtId.toLowerCase() !== matchedDistrict.id) return undefined;
    if (zone.thanaId) {
      return matchedDistrict.thanas.find((t) => t.id === zone.thanaId);
    }
    return undefined;
  };

  if (isMissingThana) {
    // Allow resolving canonical thana from an explicit Chattogram local zone ID when selected
    const zoneThana = findZoneThana(params.localZoneId);
    if (zoneThana) {
      return { ok: true, district: matchedDistrict, thana: zoneThana };
    }
    return {
      ok: false,
      code: 'THANA_REQUIRED',
      errorEn: `Please select your Thana / Upazila in ${matchedDistrict.nameEn}.`,
      errorBn: `অনুগ্রহ করে ${matchedDistrict.nameBn} জেলার আপনার থানা / উপজেলা নির্বাচন করুন।`,
      district: matchedDistrict,
    };
  }

  // 1. Direct match by canonical ID, English name, or Bangla name inside the selected district
  const rawNorm = normalizeLookupToken(rawThana);
  let matchedThana: ThanaArea | undefined = matchedDistrict.thanas.find((th) => {
    const idLower = th.id.toLowerCase();
    const enLower = th.nameEn.toLowerCase();
    return (
      idLower === rawThanaLower ||
      enLower === rawThanaLower ||
      th.nameBn === rawThana ||
      normalizeLookupToken(th.id) === rawNorm ||
      normalizeLookupToken(th.nameEn) === rawNorm
    );
  });

  // 2. Match slash/comma-separated sub-names in built-in thanas (EN & BN, e.g. "Double Mooring" or "পাঁচলাইশ")
  if (!matchedThana && rawThana.length >= 2) {
    matchedThana = matchedDistrict.thanas.find((th) => {
      const enParts = th.nameEn
        .toLowerCase()
        .replace(/\(.*?\)/g, ' ')
        .split(/[/,&-]+/)
        .map((p) => p.trim())
        .filter((p) => p.length >= 3);
      if (rawNorm.length >= 3 && enParts.some((p) => p === rawNorm)) {
        return true;
      }
      const bnParts = th.nameBn
        .replace(/\(.*?\)/g, ' ')
        .split(/(?:[/,&-]+|\s+ও\s+)/)
        .map((p) => p.trim())
        .filter((p) => p.length >= 2);
      return bnParts.some((p) => p === rawThana);
    });
  }

  // 3. Check exact keyword aliases for major districts (e.g., "double_mooring" -> "agrabad")
  if (!matchedThana && rawNorm.length >= 3) {
    const aliasMap = THANA_KEYWORD_ALIASES[matchedDistrict.id];
    if (aliasMap) {
      for (const [thanaId, keywords] of Object.entries(aliasMap)) {
        if (keywords.some((kw) => normalizeLookupToken(kw) === rawNorm)) {
          const found = matchedDistrict.thanas.find((th) => th.id === thanaId);
          if (found) {
            matchedThana = found;
            break;
          }
        }
      }
    }
  }

  // 4. Fallback: if rawThana itself is an Admin local zone ID/name in this district (e.g. "oxygen_mor"), map to its parent thana
  if (!matchedThana) {
    matchedThana = findZoneThana(rawThana);
  }

  if (!matchedThana) {
    return {
      ok: false,
      code: 'INVALID_THANA_FOR_DISTRICT',
      errorEn: `Please select a valid Thana / Upazila from the ${matchedDistrict.nameEn} list.`,
      errorBn: `অনুগ্রহ করে ${matchedDistrict.nameBn} জেলার তালিকা থেকে একটি সঠিক থানা / উপজেলা নির্বাচন করুন।`,
      district: matchedDistrict,
    };
  }

  return {
    ok: true,
    district: matchedDistrict,
    thana: matchedThana,
  };
}

/**
 * Formats canonical or raw (district, thana) values into localized human-readable labels.
 */
export function formatDistrictThanaLabel(
  district?: string | null,
  thana?: string | null,
  lang: 'en' | 'bn' = 'en',
  configuredZones?: FreePickupZone[] | null
): { districtLabel: string; thanaLabel: string; combined: string } {
  const res = validateDistrictAndThana({ district, thana, configuredZones });
  const distObj = res.district;
  const thanaObj = res.thana;

  const districtLabel = distObj
    ? lang === 'bn'
      ? distObj.nameBn
      : distObj.nameEn
    : String(district || '').trim();

  const thanaLabel = thanaObj
    ? lang === 'bn'
      ? thanaObj.nameBn
      : thanaObj.nameEn
    : String(thana || '').trim() && String(thana || '').trim() !== '__other__'
    ? String(thana || '').trim()
    : '';

  const combined = [thanaLabel, districtLabel].filter(Boolean).join(', ');
  return { districtLabel, thanaLabel, combined };
}

