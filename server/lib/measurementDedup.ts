import { normalizePhoneDigits } from './security';

export interface MeasurementCandidate {
  userId?: string;
  phone?: string;
  personName?: string;
  profileName?: string;
  garmentId?: string;
  garmentName?: string;
  fitPreference?: string;
  measurements?: Record<string, any>;
}

/**
 * Normalizes a measurement dictionary to positive finite numbers rounded to 2 decimal places
 * with trimmed keys, sorted canonically.
 */
export function normalizeMeasurementEntries(raw: any): Record<string, number> {
  if (!raw || typeof raw !== 'object') return {};
  const keys = Object.keys(raw)
    .map((k) => k.trim())
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b));
  const result: Record<string, number> = {};
  for (const key of keys) {
    const val = raw[key];
    if (val === null || val === undefined || val === '') continue;
    const num = Number(val);
    if (Number.isFinite(num) && num > 0) {
      result[key] = Number(num.toFixed(2));
    }
  }
  return result;
}

/**
 * Builds a deterministic signature string for a measurement record.
 */
export function buildMeasurementSignature(raw: any): string {
  const normalized = normalizeMeasurementEntries(raw);
  const pairs = Object.keys(normalized)
    .sort((a, b) => a.localeCompare(b))
    .map((k) => `${k.toLowerCase()}=${normalized[k]}`);
  return pairs.join('|');
}

function normText(v?: string): string {
  return String(v || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function sameCustomerIdentity(existing: any, candidate: MeasurementCandidate): boolean {
  const aUser = String(existing?.userId || '').trim();
  const bUser = String(candidate.userId || '').trim();
  if (aUser && bUser) {
    return aUser === bUser;
  }

  const aPhone = normalizePhoneDigits(existing?.phone || existing?.customerPhone || '');
  const bPhone = normalizePhoneDigits(candidate.phone || '');
  if (aPhone && bPhone) {
    return aPhone === bPhone;
  }

  // Only fall back to personName when neither userId nor phone could disambiguate
  if (!aUser && !bUser && !aPhone && !bPhone) {
    const aName = normText(existing?.personName);
    const bName = normText(candidate.personName);
    return Boolean(aName && bName && aName === bName);
  }

  return false;
}

function sameGarment(existing: any, candidate: MeasurementCandidate): boolean {
  const aId = normText(existing?.garmentId);
  const bId = normText(candidate.garmentId);
  if (aId && bId && aId !== 'general' && bId !== 'general') {
    return aId === bId;
  }
  const aName = normText(existing?.garmentName);
  const bName = normText(candidate.garmentName);
  if (aName && bName) {
    return aName === bName;
  }
  return aId === bId;
}

/**
 * Finds an existing saved measurement profile that is functionally identical to the candidate
 * (same customer, garment, profile name, fit preference, and exact measurement values).
 */
export function findDuplicateMeasurementProfile<T extends Record<string, any>>(
  existingProfiles: T[],
  candidate: MeasurementCandidate
): T | undefined {
  const candidateSig = buildMeasurementSignature(candidate.measurements);
  if (!candidateSig) return undefined;

  const candidateProfileName = normText(candidate.profileName);
  const candidateFit = normText(candidate.fitPreference || 'regular');

  return (existingProfiles || []).find((existing) => {
    if (!sameCustomerIdentity(existing, candidate)) return false;
    if (!sameGarment(existing, candidate)) return false;
    if (normText(existing?.profileName) !== candidateProfileName) return false;
    if (normText(existing?.fitPreference || 'regular') !== candidateFit) return false;
    return buildMeasurementSignature(existing?.measurements) === candidateSig;
  });
}
