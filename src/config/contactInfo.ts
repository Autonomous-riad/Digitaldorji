/**
 * SINGLE SOURCE OF TRUTH FOR DIGITAL DORJI CONTACT DETAILS
 * ========================================================
 * Edit your real business contact details here (or update them live from
 * Admin -> Settings -> Shop & Messages, which overrides these defaults).
 *
 * Every phone number, WhatsApp link, email link, address, footer, contact page,
 * policy page, order confirmation, order tracker, and SMS template reads from
 * this module so displayed text and href links can never disagree.
 */

export interface ContactInfoConfig {
  shopName: string;
  /** Plain phone number (e.g. '01712-345678' or '+880 1712-345678') */
  phone: string;
  /** WhatsApp number — leave empty or identical to phone if same */
  whatsapp: string;
  /** Public support email */
  email: string;
  /** Primary workshop / hub address (must match map hub location) */
  workshopAddressEn: string;
  workshopAddressBn: string;
  /**
   * Optional separate shop / showroom address.
   * Leave empty (or identical to workshopAddress) if workshop & shop are the same place.
   * If set differently, the UI will distinctly label "Workshop: ..." and "Shop: ..." everywhere.
   */
  showroomAddressEn: string;
  showroomAddressBn: string;
  businessHoursEn: string;
  businessHoursBn: string;
  hubCity: string;
  hubArea: string;
  hubLat: number;
  hubLng: number;
}

export const CONTACT_INFO_CONFIG: ContactInfoConfig = {
  shopName: 'Digital Dorji BD - Bespoke Tailoring & Clothing Atelier',
  phone: '+880 1700-824567',
  whatsapp: '+880 1700-824567',
  email: 'atelier@digitaldorji.com',
  workshopAddressEn: 'Oxygen Mor, Bayazid Bostami Road, Chattogram-4211, Bangladesh',
  workshopAddressBn: 'অক্সিজেন মোড়, বায়েজিদ বোস্তামী রোড, চট্টগ্রাম-৪২১১, বাংলাদেশ',
  showroomAddressEn: '',
  showroomAddressBn: '',
  businessHoursEn: 'Sat–Thu: 10:00 AM – 9:00 PM',
  businessHoursBn: 'শনি–বৃহঃ সকাল ১০টা – রাত ৯টা',
  hubCity: 'Chattogram',
  hubArea: 'Oxygen, Chattogram',
  hubLat: 22.3918,
  hubLng: 91.8215,
};

export interface CanonicalPhone {
  /** Whether a valid callable phone number was extracted */
  valid: boolean;
  /** 11-digit BD local number when applicable (e.g. '01700824567') */
  local11: string;
  /** E.164 international format for tel: links (e.g. '+8801700824567') */
  e164: string;
  /** Digits-only international format for wa.me links (e.g. '8801700824567') */
  waDigits: string;
  /** Clean plain human-readable display (e.g. '+880 1700-824567') */
  displayPlain: string;
}

const T9_KEYPAD: Record<string, string> = {
  A: '2', B: '2', C: '2',
  D: '3', E: '3', F: '3',
  G: '4', H: '4', I: '4',
  J: '5', K: '5', L: '5',
  M: '6', N: '6', O: '6',
  P: '7', Q: '7', R: '7', S: '7',
  T: '8', U: '8', V: '8',
  W: '9', X: '9', Y: '9', Z: '9',
};

function lettersToT9Digits(input: string): string {
  return input
    .toUpperCase()
    .replace(/[A-Z]/g, (ch) => T9_KEYPAD[ch] || '')
    .replace(/\D/g, '');
}

const BN_PHONE_DIGITS = '০১২৩৪৫৬৭৮৯';
function normalizeBanglaDigits(input: string): string {
  return String(input || '').replace(/[০-৯]/g, (ch) => String(BN_PHONE_DIGITS.indexOf(ch)));
}

/**
 * Normalize a single numeric candidate string (containing only digits, +, spaces, hyphens)
 * into a CanonicalPhone object. Never concatenates multiple separate phone numbers.
 */
function canonicalizeSingleCandidate(candidate: string): CanonicalPhone | null {
  const asciiCandidate = normalizeBanglaDigits(candidate);
  const digits = asciiCandidate.replace(/\D/g, '');
  if (!digits || digits.length < 7) return null;

  // Bangladesh mobile formats:
  // 01XXXXXXXXX (11 digits) -> +8801XXXXXXXXX / 8801XXXXXXXXX
  if (/^01[3-9]\d{8}$/.test(digits)) {
    const local11 = digits;
    const body10 = local11.slice(1); // 1XXXXXXXXX
    return {
      valid: true,
      local11,
      e164: `+880${body10}`,
      waDigits: `880${body10}`,
      displayPlain: `+880 ${body10.slice(0, 4)}-${body10.slice(4)}`,
    };
  }

  // 8801XXXXXXXXX (13 digits)
  if (/^8801[3-9]\d{8}$/.test(digits)) {
    const body10 = digits.slice(3);
    const local11 = `0${body10}`;
    return {
      valid: true,
      local11,
      e164: `+880${body10}`,
      waDigits: `880${body10}`,
      displayPlain: `+880 ${body10.slice(0, 4)}-${body10.slice(4)}`,
    };
  }

  // 1XXXXXXXXX (10 digits without leading 0)
  if (/^1[3-9]\d{8}$/.test(digits)) {
    const body10 = digits;
    const local11 = `0${body10}`;
    return {
      valid: true,
      local11,
      e164: `+880${body10}`,
      waDigits: `880${body10}`,
      displayPlain: `+880 ${body10.slice(0, 4)}-${body10.slice(4)}`,
    };
  }

  // Bangladesh short/landline or generic international (7-15 digits)
  if (digits.length >= 7 && digits.length <= 15) {
    const hasPlus = asciiCandidate.trim().startsWith('+');
    const e164 = hasPlus ? `+${digits}` : digits.startsWith('880') ? `+${digits}` : `+${digits}`;
    const waDigits = digits.startsWith('0') && digits.length === 11 ? `88${digits}` : digits;
    return {
      valid: true,
      local11: digits.startsWith('0') ? digits : '',
      e164,
      waDigits,
      displayPlain: asciiCandidate.trim().replace(/\s+/g, ' '),
    };
  }

  return null;
}

/**
 * Robustly extracts a single canonical phone number from any raw string.
 * Prevents broken concatenated tel: links when input contains vanity formats
 * such as "01700-TAILOR (01700-824567)".
 */
export function extractCanonicalPhone(raw?: string | null): CanonicalPhone {
  const empty: CanonicalPhone = {
    valid: false,
    local11: '',
    e164: '',
    waDigits: '',
    displayPlain: '',
  };

  const trimmed = normalizeBanglaDigits(String(raw || '')).trim();
  if (!trimmed) return empty;

  // 1. If the string contains a parenthetical numeric number like "01700-TAILOR (01700-824567)",
  //    prefer the parenthetical numeric candidate directly so digits are never concatenated.
  const parenMatches = trimmed.match(/\(([+\d\s\-]{7,24})\)/g);
  if (parenMatches) {
    for (let i = parenMatches.length - 1; i >= 0; i--) {
      const inner = parenMatches[i].slice(1, -1).trim();
      const parsed = canonicalizeSingleCandidate(inner);
      if (parsed) return parsed;
    }
  }

  // 2. If the entire string has no letters, canonicalize directly
  if (!/[a-zA-Z]/.test(trimmed)) {
    const direct = canonicalizeSingleCandidate(trimmed);
    if (direct) return direct;
  }

  // 3. Look for standalone numeric phone segments (e.g. "+880 1700-824567" or "01700-824567")
  const numericSegments = trimmed.match(/\+?\d[\d\s\-]{6,20}\d/g) || [];
  for (let i = numericSegments.length - 1; i >= 0; i--) {
    const parsed = canonicalizeSingleCandidate(numericSegments[i]);
    if (parsed && parsed.local11) return parsed;
  }
  for (let i = numericSegments.length - 1; i >= 0; i--) {
    const parsed = canonicalizeSingleCandidate(numericSegments[i]);
    if (parsed) return parsed;
  }

  // 4. Last resort: pure vanity string without explicit digits (e.g. "01700-TAILOR")
  if (/[a-zA-Z]/.test(trimmed)) {
    const t9 = lettersToT9Digits(trimmed);
    const parsed = canonicalizeSingleCandidate(t9);
    if (parsed) return parsed;
  }

  return empty;
}

/**
 * Formats a phone number safely for UI display.
 * Only preserves a vanity label (like "01700-TAILOR") if its T9 digits match
 * the exact canonical digits of the real number; otherwise returns the plain number.
 */
export function formatSafeDisplayPhone(raw?: string | null): string {
  const trimmed = String(raw || '').trim();
  const canonical = extractCanonicalPhone(trimmed);
  if (!canonical.valid) return '';

  // If no letters exist, return clean plain formatted number
  if (!/[a-zA-Z]/.test(trimmed)) {
    return canonical.displayPlain;
  }

  // Extract vanity portion (before any parentheses) and verify exact T9 digit match
  const vanityPart = trimmed.split('(')[0].trim();
  const vanityDigits = lettersToT9Digits(vanityPart);
  const realCompare = canonical.local11 || canonical.waDigits;

  const exactMatch =
    Boolean(vanityDigits) &&
    (vanityDigits === realCompare ||
      (realCompare.startsWith('0') && vanityDigits === `88${realCompare}`) ||
      (vanityDigits.startsWith('880') && `0${vanityDigits.slice(3)}` === realCompare));

  if (exactMatch) {
    return `${vanityPart} (${canonical.displayPlain})`;
  }

  // Mismatched vanity string -> display plain real number only
  return canonical.displayPlain;
}

/**
 * Programmatically derives a valid tel: href (e.g. 'tel:+8801700824567').
 */
export function buildTelHref(raw?: string | null): string {
  const canonical = extractCanonicalPhone(raw);
  return canonical.valid && canonical.e164 ? `tel:${canonical.e164}` : '';
}

/**
 * Programmatically derives WhatsApp international digits (e.g. '8801700824567').
 */
export function getWhatsAppDigits(raw?: string | null): string {
  const canonical = extractCanonicalPhone(raw);
  return canonical.valid ? canonical.waDigits : '';
}

/**
 * Programmatically derives a https://wa.me/8801XXXXXXXXX link (with optional prefilled text).
 */
export function buildWhatsAppHref(raw?: string | null, message?: string): string {
  const waDigits = getWhatsAppDigits(raw);
  if (!waDigits) return '';
  const cleanMsg = String(message || '').trim();
  return cleanMsg
    ? `https://wa.me/${waDigits}?text=${encodeURIComponent(cleanMsg)}`
    : `https://wa.me/${waDigits}`;
}

/**
 * Programmatically derives a mailto: href from an email address.
 */
export function buildMailtoHref(email?: string | null): string {
  const clean = String(email || '').trim();
  if (!clean || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) return '';
  return `mailto:${clean}`;
}

export interface AddressDisplayEntry {
  kind: 'single' | 'workshop' | 'showroom';
  labelEn: string;
  labelBn: string;
  value: string;
}

export interface ResolvedShopContact {
  shopName: string;
  phoneDisplay: string;
  phoneTelHref: string;
  phoneCanonical: CanonicalPhone;
  whatsappDisplay: string;
  whatsappDigits: string;
  whatsappHref: string;
  buildWhatsappLink: (message?: string) => string;
  isSamePhoneAndWhatsapp: boolean;
  email: string;
  mailtoHref: string;
  workshopAddressEn: string;
  workshopAddressBn: string;
  showroomAddressEn: string;
  showroomAddressBn: string;
  hasSeparateShowroom: boolean;
  addressEntries: AddressDisplayEntry[];
  inlineAddressEn: string;
  inlineAddressBn: string;
  hoursEn: string;
  hoursBn: string;
}

function normalizeAddressCompare(addr: string): string {
  return addr
    .toLowerCase()
    .replace(/[\s,.\-_/|]+/g, ' ')
    .trim();
}

export interface ShopSettingsContactLike {
  shopName?: string | null;
  hotline?: string | null;
  whatsappNumber?: string | null;
  email?: string | null;
  address?: string | null;
  addressBn?: string | null;
  showroomAddress?: string | null;
  showroomAddressBn?: string | null;
  businessHoursEn?: string | null;
  businessHoursBn?: string | null;
}

/**
 * Resolves live Admin shopSettings merged with CONTACT_INFO_CONFIG into
 * one consistent, link-safe contact object for every UI surface and template.
 */
export function resolveShopContact(
  shopSettings?: ShopSettingsContactLike | null,
  lang: 'en' | 'bn' = 'en'
): ResolvedShopContact {
  const shopName = String(shopSettings?.shopName || '').trim() || CONTACT_INFO_CONFIG.shopName;

  const rawPhone =
    String(shopSettings?.hotline || '').trim() ||
    String(shopSettings?.whatsappNumber || '').trim() ||
    CONTACT_INFO_CONFIG.phone;

  const rawWhatsapp =
    String(shopSettings?.whatsappNumber || '').trim() ||
    rawPhone ||
    CONTACT_INFO_CONFIG.whatsapp ||
    CONTACT_INFO_CONFIG.phone;

  const phoneCanonical = extractCanonicalPhone(rawPhone);
  const waCanonical = extractCanonicalPhone(rawWhatsapp);

  // Fallback to CONTACT_INFO_CONFIG if stored setting is unparseable
  const safePhoneCanonical = phoneCanonical.valid
    ? phoneCanonical
    : extractCanonicalPhone(CONTACT_INFO_CONFIG.phone);
  const safeWaCanonical = waCanonical.valid
    ? waCanonical
    : safePhoneCanonical;

  const phoneDisplay =
    (phoneCanonical.valid ? formatSafeDisplayPhone(rawPhone) : '') ||
    safePhoneCanonical.displayPlain;
  const whatsappDisplay =
    (waCanonical.valid ? formatSafeDisplayPhone(rawWhatsapp) : '') ||
    safeWaCanonical.displayPlain;

  const phoneTelHref = safePhoneCanonical.e164 ? `tel:${safePhoneCanonical.e164}` : '';
  const whatsappDigits = safeWaCanonical.waDigits;
  const whatsappHref = whatsappDigits ? `https://wa.me/${whatsappDigits}` : '';
  const isSamePhoneAndWhatsapp =
    Boolean(safePhoneCanonical.waDigits) &&
    safePhoneCanonical.waDigits === safeWaCanonical.waDigits;

  const rawEmail = String(shopSettings?.email || '').trim();
  const email = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)
    ? rawEmail
    : CONTACT_INFO_CONFIG.email;
  const mailtoHref = buildMailtoHref(email);

  const rawWorkshopEn = String(shopSettings?.address || '').trim();
  const workshopAddressEn = rawWorkshopEn || CONTACT_INFO_CONFIG.workshopAddressEn;
  const isDefaultWorkshopEn =
    normalizeAddressCompare(workshopAddressEn) ===
    normalizeAddressCompare(CONTACT_INFO_CONFIG.workshopAddressEn);
  const rawWorkshopBn = String(shopSettings?.addressBn || '').trim();
  const workshopAddressBn =
    rawWorkshopBn ||
    (isDefaultWorkshopEn ? CONTACT_INFO_CONFIG.workshopAddressBn : workshopAddressEn);

  const rawShowroomEn =
    String(shopSettings?.showroomAddress || '').trim() ||
    CONTACT_INFO_CONFIG.showroomAddressEn.trim();
  const rawShowroomBn =
    String(shopSettings?.showroomAddressBn || '').trim() ||
    CONTACT_INFO_CONFIG.showroomAddressBn.trim();

  const hasSeparateShowroom =
    Boolean(rawShowroomEn) &&
    normalizeAddressCompare(rawShowroomEn) !== normalizeAddressCompare(workshopAddressEn);

  const showroomAddressEn = hasSeparateShowroom ? rawShowroomEn : '';
  const showroomAddressBn = hasSeparateShowroom
    ? rawShowroomBn || rawShowroomEn
    : '';

  const activeWorkshop = lang === 'bn' ? workshopAddressBn : workshopAddressEn;
  const activeShowroom = lang === 'bn' ? showroomAddressBn : showroomAddressEn;

  const addressEntries: AddressDisplayEntry[] = hasSeparateShowroom
    ? [
        {
          kind: 'workshop',
          labelEn: 'Workshop',
          labelBn: 'কারখানা',
          value: activeWorkshop,
        },
        {
          kind: 'showroom',
          labelEn: 'Shop',
          labelBn: 'শপ / শোরুম',
          value: activeShowroom,
        },
      ]
    : [
        {
          kind: 'single',
          labelEn: 'Workshop & Shop',
          labelBn: 'কারখানা ও শপ',
          value: activeWorkshop,
        },
      ];

  const inlineAddressEn = hasSeparateShowroom
    ? `Workshop: ${workshopAddressEn} | Shop: ${showroomAddressEn}`
    : workshopAddressEn;
  const inlineAddressBn = hasSeparateShowroom
    ? `কারখানা: ${workshopAddressBn} | শপ: ${showroomAddressBn}`
    : workshopAddressBn;

  const hoursEn =
    String(shopSettings?.businessHoursEn || '').trim() ||
    CONTACT_INFO_CONFIG.businessHoursEn;
  const hoursBn =
    String(shopSettings?.businessHoursBn || '').trim() ||
    CONTACT_INFO_CONFIG.businessHoursBn;

  return {
    shopName,
    phoneDisplay,
    phoneTelHref,
    phoneCanonical: safePhoneCanonical,
    whatsappDisplay,
    whatsappDigits,
    whatsappHref,
    buildWhatsappLink: (message?: string) => buildWhatsAppHref(safeWaCanonical.e164, message),
    isSamePhoneAndWhatsapp,
    email,
    mailtoHref,
    workshopAddressEn,
    workshopAddressBn,
    showroomAddressEn,
    showroomAddressBn,
    hasSeparateShowroom,
    addressEntries,
    inlineAddressEn,
    inlineAddressBn,
    hoursEn,
    hoursBn,
  };
}
