import { BANGLADESH_64_DISTRICTS, DistrictGeo, getDistrictById } from '../data/bangladeshGeo';
import { matchBangladeshDistrictByName } from './bangladeshGeoResolver';

export const ALL_BANGLADESH_DISTRICT_IDS: string[] = BANGLADESH_64_DISTRICTS.map((d) => d.id);

export const VALID_BANGLADESH_DISTRICT_ID_SET: ReadonlySet<string> = new Set(
  ALL_BANGLADESH_DISTRICT_IDS
);

export const COD_PRESET_CHATTOGRAM_ONLY: string[] = ['chattogram'];
export const COD_PRESET_MAJOR_CITIES: string[] = ['chattogram', 'dhaka', 'sylhet'];
export const COD_PRESET_DIVISIONAL_CITIES: string[] = [
  'chattogram',
  'dhaka',
  'sylhet',
  'rajshahi',
  'khulna',
  'barishal',
  'rangpur',
  'mymensingh',
];

export interface CodEligibilityResult {
  allowed: boolean;
  districtId: string | null;
  districtNameEn: string;
  districtNameBn: string;
  enabledCount: number;
  totalCount: number;
  messageEn: string;
  messageBn: string;
}

/**
 * Resolve any district identifier (canonical ID, English name, Bangla name, or legacy spelling
 * like "Chittagong", "Comilla", "Jessore", "Bogra", "Barisal") to a canonical DistrictGeo record.
 */
export function resolveDistrictGeoForCod(rawDistrict?: string | null): DistrictGeo | undefined {
  if (!rawDistrict || typeof rawDistrict !== 'string') return undefined;
  const trimmed = rawDistrict.trim();
  if (!trimmed) return undefined;

  const exactId = getDistrictById(trimmed.toLowerCase());
  if (exactId) return exactId;

  return matchBangladeshDistrictByName(trimmed);
}

/**
 * Sanitize an admin-supplied codAllowedDistricts array into unique canonical Bangladesh district IDs.
 * Returns undefined if input is undefined/null (meaning default all 64 districts enabled).
 * Returns [] if input is an empty array (meaning COD intentionally disabled in all 64 districts).
 */
export function sanitizeCodAllowedDistricts(raw: unknown): string[] | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (!Array.isArray(raw)) return undefined;

  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const matched = resolveDistrictGeoForCod(item);
    if (matched && VALID_BANGLADESH_DISTRICT_ID_SET.has(matched.id)) {
      seen.add(matched.id);
    }
  }

  // Return in canonical catalog order for deterministic snapshots & diffs
  return ALL_BANGLADESH_DISTRICT_IDS.filter((id) => seen.has(id));
}

/**
 * Resolve the effective list of district IDs where COD is enabled.
 * Backward-compatible: when codAllowedDistricts is undefined/null, all 64 districts are enabled.
 */
export function resolveEffectiveCodAllowedDistricts(
  codAllowedDistricts?: string[] | null
): string[] {
  if (codAllowedDistricts === undefined || codAllowedDistricts === null) {
    return [...ALL_BANGLADESH_DISTRICT_IDS];
  }
  const sanitized = sanitizeCodAllowedDistricts(codAllowedDistricts);
  return sanitized ?? [...ALL_BANGLADESH_DISTRICT_IDS];
}

/**
 * Evaluate whether Cash on Delivery (COD) is permitted for the given delivery district
 * under the current Admin shop settings.
 */
export function evaluateCodEligibility(
  rawDistrict: string | undefined | null,
  codAllowedDistricts?: string[] | null
): CodEligibilityResult {
  const effectiveIds = resolveEffectiveCodAllowedDistricts(codAllowedDistricts);
  const effectiveSet = new Set(effectiveIds);
  const totalCount = ALL_BANGLADESH_DISTRICT_IDS.length;
  const enabledCount = effectiveSet.size;

  const matched = resolveDistrictGeoForCod(rawDistrict);
  const fallbackRaw = typeof rawDistrict === 'string' ? rawDistrict.trim() : '';
  const districtNameEn = matched?.nameEn || fallbackRaw || 'Selected District';
  const districtNameBn = matched?.nameBn || matched?.nameEn || fallbackRaw || 'নির্বাচিত জেলা';

  // If Admin disabled COD across all 64 districts
  if (enabledCount === 0) {
    return {
      allowed: false,
      districtId: matched?.id ?? null,
      districtNameEn,
      districtNameBn,
      enabledCount,
      totalCount,
      messageEn:
        'Cash on Delivery is currently disabled. Please complete your order using online payment.',
      messageBn:
        'বর্তমানে ক্যাশ অন ডেলিভারি (COD) বন্ধ রয়েছে। অর্ডার সম্পন্ন করতে অনুগ্রহ করে অনলাইন পেমেন্ট ব্যবহার করুন।',
    };
  }

  // No district chosen yet -> allow COD unless all districts were disabled above
  if (!fallbackRaw) {
    return {
      allowed: true,
      districtId: null,
      districtNameEn,
      districtNameBn,
      enabledCount,
      totalCount,
      messageEn: 'Cash on Delivery is available.',
      messageBn: 'ক্যাশ অন ডেলিভারি চালু রয়েছে।',
    };
  }

  // Matched one of the 64 Bangladesh districts
  if (matched) {
    const allowed = effectiveSet.has(matched.id);
    if (allowed) {
      return {
        allowed: true,
        districtId: matched.id,
        districtNameEn: matched.nameEn,
        districtNameBn: matched.nameBn,
        enabledCount,
        totalCount,
        messageEn: `Cash on Delivery is available in ${matched.nameEn}.`,
        messageBn: `${matched.nameBn} জেলায় ক্যাশ অন ডেলিভারি চালু রয়েছে।`,
      };
    }

    return {
      allowed: false,
      districtId: matched.id,
      districtNameEn: matched.nameEn,
      districtNameBn: matched.nameBn,
      enabledCount,
      totalCount,
      messageEn: `Cash on Delivery is not available for ${matched.nameEn}. Please pay online (bKash, Nagad, or Card) to complete your order.`,
      messageBn: `${matched.nameBn} জেলায় বর্তমানে ক্যাশ অন ডেলিভারি বন্ধ রয়েছে। অর্ডার সম্পন্ন করতে অনুগ্রহ করে অনলাইন পেমেন্ট (বিকাশ, নগদ বা কার্ড) ব্যবহার করুন।`,
    };
  }

  // Unrecognized district string: allow only when all 64 districts are enabled, else fail-closed
  const allEnabled = enabledCount === totalCount;
  return {
    allowed: allEnabled,
    districtId: null,
    districtNameEn,
    districtNameBn,
    enabledCount,
    totalCount,
    messageEn: allEnabled
      ? 'Cash on Delivery is available.'
      : `Cash on Delivery is not available for ${districtNameEn}. Please pay online to complete your order.`,
    messageBn: allEnabled
      ? 'ক্যাশ অন ডেলিভারি চালু রয়েছে।'
      : `${districtNameBn} এলাকায় ক্যাশ অন ডেলিভারি পাওয়া যাবে না। অনুগ্রহ করে অনলাইন পেমেন্ট ব্যবহার করুন।`,
  };
}
