import {
  BANGLADESH_64_DISTRICTS,
  DistrictGeo,
  ThanaArea,
  getDistrictById,
} from '../data/bangladeshGeo';
import {
  matchBangladeshDistrictByName,
  resolveBangladeshLocationFromPin,
} from './bangladeshGeoResolver';
import {
  calculateHaversineDistanceKm,
  resolveConfiguredFreePickupZones,
} from './geoDistance';
import type { FreePickupZone } from '../types/tailor';

export type AreaAvailabilityReasonType = 'local_zone' | 'district' | 'thana' | null;

export interface AreaAvailabilitySettings {
  disabledDistricts?: string[] | null;
  disabledThanas?: string[] | null;
  disabledLocalZoneIds?: string[] | null;
  disabledAreaNoticeEn?: string | null;
  disabledAreaNoticeBn?: string | null;
  freePickupZones?: FreePickupZone[] | null;
}

export interface AreaAvailabilityInput {
  district?: string | null;
  thana?: string | null;
  area?: string | null;
  localZoneId?: string | null;
  lat?: number | null;
  lng?: number | null;
}

export interface AreaAvailabilityResult {
  allowed: boolean;
  reasonType: AreaAvailabilityReasonType;
  blockedId: string | null;
  areaLabelEn: string;
  areaLabelBn: string;
  districtId: string | null;
  thanaId: string | null;
  localZoneId: string | null;
  messageEn: string;
  messageBn: string;
}

export interface EffectiveAreaAvailabilityConfig {
  disabledDistricts: string[];
  disabledThanas: string[];
  disabledLocalZoneIds: string[];
  disabledAreaNoticeEn: string;
  disabledAreaNoticeBn: string;
}

const VALID_DISTRICT_ID_SET: ReadonlySet<string> = new Set(
  BANGLADESH_64_DISTRICTS.map((d) => d.id)
);

const VALID_THANA_KEY_SET: ReadonlySet<string> = new Set(
  BANGLADESH_64_DISTRICTS.flatMap((d) => d.thanas.map((t) => `${d.id}:${t.id}`))
);

const ALL_CANONICAL_THANA_KEYS: string[] = BANGLADESH_64_DISTRICTS.flatMap((d) =>
  d.thanas.map((t) => `${d.id}:${t.id}`)
);

export const MAX_DISABLED_AREA_NOTICE_LENGTH = 280;

export function makeThanaKey(districtId: string, thanaId: string): string {
  return `${String(districtId || '').trim().toLowerCase()}:${String(thanaId || '').trim().toLowerCase()}`;
}

export function parseThanaKey(key: string): { districtId: string; thanaId: string } | null {
  if (!key || typeof key !== 'string') return null;
  const idx = key.indexOf(':');
  if (idx <= 0 || idx === key.length - 1) return null;
  const districtId = key.slice(0, idx).trim().toLowerCase();
  const thanaId = key.slice(idx + 1).trim().toLowerCase();
  if (!districtId || !thanaId) return null;
  return { districtId, thanaId };
}

function normalizeGeoToken(raw?: string | null): string {
  if (!raw || typeof raw !== 'string') return '';
  return raw
    .trim()
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[&/.,'’"-]+/g, ' ')
    .replace(/\b(thana|upazila|sadar upazila|model thana|city|district|zila|zilla|r\/a|c\/a)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function resolveDistrictForAvailability(rawDistrict?: string | null): DistrictGeo | undefined {
  if (!rawDistrict || typeof rawDistrict !== 'string') return undefined;
  const trimmed = rawDistrict.trim();
  if (!trimmed) return undefined;

  const byId = getDistrictById(trimmed.toLowerCase());
  if (byId) return byId;

  return matchBangladeshDistrictByName(trimmed);
}

export function resolveThanaForDistrict(
  district: DistrictGeo | undefined,
  rawThana?: string | null,
  rawArea?: string | null
): ThanaArea | undefined {
  if (!district || !Array.isArray(district.thanas) || district.thanas.length === 0) {
    return undefined;
  }

  const candidates = [rawThana, rawArea]
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .map((v) => v.trim());

  if (candidates.length === 0) return undefined;

  for (const raw of candidates) {
    const lower = raw.toLowerCase();
    // 1. Exact ID match (including composite district:thana key)
    const compositeParsed = parseThanaKey(lower);
    const idCandidate =
      compositeParsed && compositeParsed.districtId === district.id
        ? compositeParsed.thanaId
        : lower;

    const byId = district.thanas.find((t) => t.id.toLowerCase() === idCandidate);
    if (byId) return byId;

    // 2. Exact English or Bangla name match
    const byExactName = district.thanas.find(
      (t) =>
        t.nameEn.trim().toLowerCase() === lower ||
        t.nameBn.trim() === raw
    );
    if (byExactName) return byExactName;

    // 3. Normalized full-string match
    const normRaw = normalizeGeoToken(raw);
    if (!normRaw) continue;

    const byNormalized = district.thanas.find((t) => {
      const normEn = normalizeGeoToken(t.nameEn);
      const normBn = normalizeGeoToken(t.nameBn);
      return (normEn && normEn === normRaw) || (normBn && normBn === normRaw);
    });
    if (byNormalized) return byNormalized;

    // 4. Token / slash-segment / substring match (e.g., "Uttara Sector 7" -> "Uttara (Sectors 1-18)",
    //    "Agrabad C/A" -> "Agrabad", "Bayazid Bostami" -> "Oxygen Mor & Bayazid Bostami")
    let bestMatch: { thana: ThanaArea; score: number } | null = null;
    for (const thana of district.thanas) {
      const segments = [
        ...thana.nameEn.split(/[/,&()]+/),
        ...thana.nameBn.split(/[/,&()]+/),
        thana.id.replace(/_/g, ' '),
      ]
        .map((s) => normalizeGeoToken(s))
        .filter((s) => s.length >= 3);

      for (const seg of segments) {
        if (normRaw === seg) {
          const score = 100 + seg.length;
          if (!bestMatch || score > bestMatch.score) bestMatch = { thana, score };
        } else if (normRaw.includes(seg) && seg.length >= 4) {
          const score = 60 + seg.length;
          if (!bestMatch || score > bestMatch.score) bestMatch = { thana, score };
        } else if (seg.includes(normRaw) && normRaw.length >= 4) {
          const score = 50 + normRaw.length;
          if (!bestMatch || score > bestMatch.score) bestMatch = { thana, score };
        }
      }
    }
    if (bestMatch) return bestMatch.thana;
  }

  return undefined;
}

export function sanitizeDisabledDistricts(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const matched = resolveDistrictForAvailability(item);
    if (matched && VALID_DISTRICT_ID_SET.has(matched.id)) {
      seen.add(matched.id);
    }
  }
  return BANGLADESH_64_DISTRICTS.map((d) => d.id).filter((id) => seen.has(id));
}

export function sanitizeDisabledThanas(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const parsed = parseThanaKey(item);
    if (!parsed) continue;
    const key = makeThanaKey(parsed.districtId, parsed.thanaId);
    if (VALID_THANA_KEY_SET.has(key)) {
      seen.add(key);
    }
  }
  return ALL_CANONICAL_THANA_KEYS.filter((k) => seen.has(k));
}

export function sanitizeDisabledLocalZoneIds(
  raw: unknown,
  validZones?: FreePickupZone[] | null
): string[] {
  if (!Array.isArray(raw)) return [];
  const validZoneIdSet =
    Array.isArray(validZones) && validZones.length > 0
      ? new Set(validZones.map((z) => String(z.id || '').trim()).filter(Boolean))
      : null;

  const seen = new Set<string>();
  const ordered: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const id = item.trim();
    if (!id || seen.has(id)) continue;
    if (validZoneIdSet && !validZoneIdSet.has(id)) continue;
    seen.add(id);
    ordered.push(id);
  }
  return ordered;
}

export function sanitizeDisabledAreaNotice(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().slice(0, MAX_DISABLED_AREA_NOTICE_LENGTH);
}

export function resolveEffectiveAreaAvailabilityConfig(
  settings?: AreaAvailabilitySettings | null
): EffectiveAreaAvailabilityConfig {
  const configuredZones = Array.isArray(settings?.freePickupZones)
    ? settings?.freePickupZones
    : undefined;
  return {
    disabledDistricts: sanitizeDisabledDistricts(settings?.disabledDistricts),
    disabledThanas: sanitizeDisabledThanas(settings?.disabledThanas),
    disabledLocalZoneIds: sanitizeDisabledLocalZoneIds(
      settings?.disabledLocalZoneIds,
      configuredZones
    ),
    disabledAreaNoticeEn: sanitizeDisabledAreaNotice(settings?.disabledAreaNoticeEn),
    disabledAreaNoticeBn: sanitizeDisabledAreaNotice(settings?.disabledAreaNoticeBn),
  };
}

function buildBlockedMessages(
  areaLabelEn: string,
  areaLabelBn: string,
  customEn: string,
  customBn: string
): { messageEn: string; messageBn: string } {
  const messageEn = customEn
    ? `${areaLabelEn}: ${customEn}`
    : `Service and product orders are currently unavailable in ${areaLabelEn}. Please select another serviceable area.`;
  const messageBn = customBn
    ? `${areaLabelBn}: ${customBn}`
    : `${areaLabelBn} এলাকায় বর্তমানে আমাদের সার্ভিস ও প্রোডাক্ট অর্ডার বন্ধ রয়েছে। অনুগ্রহ করে অন্য একটি চালু এলাকা নির্বাচন করুন।`;
  return { messageEn, messageBn };
}

export function isDistrictDisabled(
  districtId: string | undefined | null,
  settings?: AreaAvailabilitySettings | null
): boolean {
  if (!districtId) return false;
  const cfg = resolveEffectiveAreaAvailabilityConfig(settings);
  if (cfg.disabledDistricts.length === 0) return false;
  const resolved = resolveDistrictForAvailability(districtId);
  if (!resolved) return false;
  return cfg.disabledDistricts.includes(resolved.id);
}

export function isThanaDisabled(
  districtId: string | undefined | null,
  thanaId: string | undefined | null,
  settings?: AreaAvailabilitySettings | null
): boolean {
  if (!districtId || !thanaId) return false;
  const cfg = resolveEffectiveAreaAvailabilityConfig(settings);
  const resolvedDistrict = resolveDistrictForAvailability(districtId);
  if (!resolvedDistrict) return false;
  if (cfg.disabledDistricts.includes(resolvedDistrict.id)) return true;
  const resolvedThana = resolveThanaForDistrict(resolvedDistrict, thanaId);
  if (!resolvedThana) return false;
  return cfg.disabledThanas.includes(makeThanaKey(resolvedDistrict.id, resolvedThana.id));
}

export function isLocalZoneDisabled(
  localZoneId: string | undefined | null,
  settings?: AreaAvailabilitySettings | null
): boolean {
  if (!localZoneId) return false;
  const cfg = resolveEffectiveAreaAvailabilityConfig(settings);
  return cfg.disabledLocalZoneIds.includes(localZoneId.trim());
}

/**
 * Evaluate whether a customer location (Local Zone, District, Thana, or GPS Pin)
 * is currently serviceable under Admin shop settings.
 *
 * Evaluation precedence:
 * 1. Disabled Local Zone (explicit localZoneId, zone name match, or GPS pin inside disabled zone radius)
 * 2. Disabled District (canonical ID, English/Bangla name, legacy spelling, or GPS pin fallback)
 * 3. Disabled Thana / Upazila (canonical district:thana key or English/Bangla name match)
 */
export function evaluateAreaServiceability(
  input: AreaAvailabilityInput,
  settings?: AreaAvailabilitySettings | null
): AreaAvailabilityResult {
  const cfg = resolveEffectiveAreaAvailabilityConfig(settings);
  const hasAnyRestriction =
    cfg.disabledLocalZoneIds.length > 0 ||
    cfg.disabledDistricts.length > 0 ||
    cfg.disabledThanas.length > 0;

  const hasValidCoords =
    typeof input.lat === 'number' &&
    typeof input.lng === 'number' &&
    Number.isFinite(input.lat) &&
    Number.isFinite(input.lng);

  // Fast path: nothing is disabled
  if (!hasAnyRestriction) {
    return {
      allowed: true,
      reasonType: null,
      blockedId: null,
      areaLabelEn: '',
      areaLabelBn: '',
      districtId: null,
      thanaId: null,
      localZoneId: input.localZoneId?.trim() || null,
      messageEn: 'Service is available in this area.',
      messageBn: 'এই এলাকায় সার্ভিস চালু রয়েছে।',
    };
  }

  const zones: FreePickupZone[] = resolveConfiguredFreePickupZones(
    Array.isArray(settings?.freePickupZones) ? settings?.freePickupZones : undefined
  );
  const disabledLocalZoneSet = new Set(cfg.disabledLocalZoneIds);
  const disabledDistrictSet = new Set(cfg.disabledDistricts);
  const disabledThanaSet = new Set(cfg.disabledThanas);

  // 1. Check Disabled Local Zones (by explicit zone ID, name match, or GPS radius)
  if (disabledLocalZoneSet.size > 0) {
    const rawZoneId = typeof input.localZoneId === 'string' ? input.localZoneId.trim() : '';
    if (rawZoneId && disabledLocalZoneSet.has(rawZoneId)) {
      const matchedZone = zones.find((z) => z.id === rawZoneId);
      const areaLabelEn = matchedZone?.nameEn || rawZoneId;
      const areaLabelBn = matchedZone?.nameBn || areaLabelEn;
      const { messageEn, messageBn } = buildBlockedMessages(
        areaLabelEn,
        areaLabelBn,
        cfg.disabledAreaNoticeEn,
        cfg.disabledAreaNoticeBn
      );
      return {
        allowed: false,
        reasonType: 'local_zone',
        blockedId: rawZoneId,
        areaLabelEn,
        areaLabelBn,
        districtId: matchedZone?.districtId || null,
        thanaId: matchedZone?.thanaId || null,
        localZoneId: rawZoneId,
        messageEn,
        messageBn,
      };
    }

    // Check GPS coordinates against any disabled local zone circle
    if (hasValidCoords) {
      let matchedDisabledZone: { zone: FreePickupZone; distKm: number } | null = null;
      for (const zone of zones) {
        if (!disabledLocalZoneSet.has(zone.id)) continue;
        if (
          typeof zone.lat !== 'number' ||
          typeof zone.lng !== 'number' ||
          !Number.isFinite(zone.lat) ||
          !Number.isFinite(zone.lng)
        ) {
          continue;
        }
        const radiusKm =
          typeof zone.zoneRadiusKm === 'number' && Number.isFinite(zone.zoneRadiusKm) && zone.zoneRadiusKm > 0
            ? zone.zoneRadiusKm
            : 1.0;
        const distKm = calculateHaversineDistanceKm(zone.lat, zone.lng, input.lat!, input.lng!);
        if (distKm <= radiusKm) {
          if (!matchedDisabledZone || distKm < matchedDisabledZone.distKm) {
            matchedDisabledZone = { zone, distKm };
          }
        }
      }
      if (matchedDisabledZone) {
        const zone = matchedDisabledZone.zone;
        const areaLabelEn = zone.nameEn;
        const areaLabelBn = zone.nameBn || zone.nameEn;
        const { messageEn, messageBn } = buildBlockedMessages(
          areaLabelEn,
          areaLabelBn,
          cfg.disabledAreaNoticeEn,
          cfg.disabledAreaNoticeBn
        );
        return {
          allowed: false,
          reasonType: 'local_zone',
          blockedId: zone.id,
          areaLabelEn,
          areaLabelBn,
          districtId: zone.districtId || null,
          thanaId: zone.thanaId || null,
          localZoneId: zone.id,
          messageEn,
          messageBn,
        };
      }
    }

    // Check exact local zone name match against input.area or input.thana
    const areaLower = typeof input.area === 'string' ? input.area.trim().toLowerCase() : '';
    const thanaLower = typeof input.thana === 'string' ? input.thana.trim().toLowerCase() : '';
    if (areaLower || thanaLower) {
      const matchedZoneByName = zones.find((z) => {
        if (!disabledLocalZoneSet.has(z.id)) return false;
        const zEn = z.nameEn.trim().toLowerCase();
        const zBn = (z.nameBn || '').trim().toLowerCase();
        return (
          (areaLower && (areaLower === zEn || (zBn && areaLower === zBn))) ||
          (thanaLower && (thanaLower === zEn || (zBn && thanaLower === zBn)))
        );
      });
      if (matchedZoneByName) {
        const areaLabelEn = matchedZoneByName.nameEn;
        const areaLabelBn = matchedZoneByName.nameBn || matchedZoneByName.nameEn;
        const { messageEn, messageBn } = buildBlockedMessages(
          areaLabelEn,
          areaLabelBn,
          cfg.disabledAreaNoticeEn,
          cfg.disabledAreaNoticeBn
        );
        return {
          allowed: false,
          reasonType: 'local_zone',
          blockedId: matchedZoneByName.id,
          areaLabelEn,
          areaLabelBn,
          districtId: matchedZoneByName.districtId || null,
          thanaId: matchedZoneByName.thanaId || null,
          localZoneId: matchedZoneByName.id,
          messageEn,
          messageBn,
        };
      }
    }
  }

  // Resolve district & thana (using explicit input first, with GPS coordinate fallback if omitted)
  let resolvedDistrict = resolveDistrictForAvailability(input.district);
  let resolvedThana = resolveThanaForDistrict(resolvedDistrict, input.thana, input.area);

  if ((!resolvedDistrict || (!resolvedThana && !input.thana && !input.area)) && hasValidCoords) {
    const pinResolved = resolveBangladeshLocationFromPin({
      lat: input.lat!,
      lng: input.lng!,
      configuredZones: zones,
    });
    if (pinResolved.isInsideBangladesh) {
      if (!resolvedDistrict && pinResolved.districtId) {
        resolvedDistrict = getDistrictById(pinResolved.districtId);
      }
      if (!resolvedThana && resolvedDistrict && pinResolved.thanaId) {
        resolvedThana = resolveThanaForDistrict(resolvedDistrict, pinResolved.thanaId);
      }
    }
  }

  // 2. Check Disabled District
  if (resolvedDistrict && disabledDistrictSet.has(resolvedDistrict.id)) {
    const areaLabelEn = `${resolvedDistrict.nameEn} District`;
    const areaLabelBn = `${resolvedDistrict.nameBn} জেলা`;
    const { messageEn, messageBn } = buildBlockedMessages(
      areaLabelEn,
      areaLabelBn,
      cfg.disabledAreaNoticeEn,
      cfg.disabledAreaNoticeBn
    );
    return {
      allowed: false,
      reasonType: 'district',
      blockedId: resolvedDistrict.id,
      areaLabelEn,
      areaLabelBn,
      districtId: resolvedDistrict.id,
      thanaId: resolvedThana?.id || null,
      localZoneId: input.localZoneId?.trim() || null,
      messageEn,
      messageBn,
    };
  }

  // 3. Check Disabled Thana / Upazila inside an active District
  if (resolvedDistrict && resolvedThana && disabledThanaSet.size > 0) {
    const thanaKey = makeThanaKey(resolvedDistrict.id, resolvedThana.id);
    if (disabledThanaSet.has(thanaKey)) {
      const areaLabelEn = `${resolvedThana.nameEn}, ${resolvedDistrict.nameEn}`;
      const areaLabelBn = `${resolvedThana.nameBn}, ${resolvedDistrict.nameBn}`;
      const { messageEn, messageBn } = buildBlockedMessages(
        areaLabelEn,
        areaLabelBn,
        cfg.disabledAreaNoticeEn,
        cfg.disabledAreaNoticeBn
      );
      return {
        allowed: false,
        reasonType: 'thana',
        blockedId: thanaKey,
        areaLabelEn,
        areaLabelBn,
        districtId: resolvedDistrict.id,
        thanaId: resolvedThana.id,
        localZoneId: input.localZoneId?.trim() || null,
        messageEn,
        messageBn,
      };
    }
  }

  return {
    allowed: true,
    reasonType: null,
    blockedId: null,
    areaLabelEn: resolvedThana?.nameEn || resolvedDistrict?.nameEn || '',
    areaLabelBn: resolvedThana?.nameBn || resolvedDistrict?.nameBn || '',
    districtId: resolvedDistrict?.id || null,
    thanaId: resolvedThana?.id || null,
    localZoneId: input.localZoneId?.trim() || null,
    messageEn: 'Service is available in this area.',
    messageBn: 'এই এলাকায় সার্ভিস চালু রয়েছে।',
  };
}
