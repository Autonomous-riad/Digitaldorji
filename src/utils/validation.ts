import { z } from 'zod';

// Bangladeshi Phone Regex: validates +8801XXXXXXXXX or 01XXXXXXXXX
export const bdPhoneRegex = /^(\+880|0)1[3-9]\d{8}$/;

const BENGALI_DIGITS = '০১২৩৪৫৬৭৮৯';

export function convertBengaliDigitsToAscii(input: string): string {
  if (!input) return '';
  return input.replace(/[০-৯]/g, (ch) => String(BENGALI_DIGITS.indexOf(ch)));
}

/**
 * Normalizes any Bangladeshi phone input into DB standard format: +880XXXXXXXXXX
 */
export function normalizeBDPhone(rawPhone: string): string {
  if (!rawPhone) return '';
  // Remove all non-digits except initial +
  const digits = convertBengaliDigitsToAscii(rawPhone).replace(/\D/g, '');
  if (digits.startsWith('880')) {
    return `+${digits.slice(0, 13)}`;
  }
  if (digits.startsWith('01')) {
    return `+880${digits.slice(1, 11)}`;
  }
  if (digits.startsWith('1')) {
    return `+880${digits.slice(0, 10)}`;
  }
  return rawPhone.trim();
}

/**
 * Formats user input dynamically into an 11-digit Bangladeshi mobile number "01XXXXXXXXX"
 */
export function formatBDPhoneInput(input: string): string {
  if (!input) return '';
  // Extract pure digits (supporting Bengali digits)
  let digits = convertBengaliDigitsToAscii(input).replace(/\D/g, '');
  if (!digits) return '';

  // If user pasted leading 880 (e.g. 8801712345678), convert to 01...
  if (digits.startsWith('880')) {
    digits = '0' + digits.substring(3);
  } else if (digits.startsWith('88') && digits.length > 11) {
    digits = digits.substring(2);
  }

  // Limit to 11 digits (standard BD mobile number length: 01XXXXXXXXX)
  return digits.slice(0, 11);
}

/**
 * Formats standard stored phone "+8801712345678" for display: "+880 1712-345678"
 */
export function formatBDPhoneDisplay(phone: string): string {
  if (!phone) return '';
  const normalized = normalizeBDPhone(phone);
  if (normalized.startsWith('+880') && normalized.length === 14) {
    const p = normalized.slice(4); // 1712345678
    return `+880 ${p.slice(0, 4)}-${p.slice(4)}`;
  }
  return phone;
}

/**
 * Date / Time formatting in DD/MM/YYYY and Bengali format
 */
const BENGALI_MONTHS = [
  'জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন',
  'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর'
];

export function formatBDDate(
  dateInput: Date | string | number | undefined | null,
  options?: { format?: 'DD/MM/YYYY' | 'bengali_words' | 'bengali_digits'; includeTime?: boolean }
): string {
  if (!dateInput) return '';
  const d = new Date(dateInput);
  if (isNaN(d.getTime())) return String(dateInput);

  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();

  if (options?.format === 'bengali_words') {
    const bnMonth = BENGALI_MONTHS[d.getMonth()];
    return `${d.getDate()} ${bnMonth} ${year}`;
  }

  const standard = `${day}/${month}/${year}`;
  return standard;
}

export const TIME_SLOTS_BD = [
  { id: 'morning', labelEn: 'Morning (10:00 AM - 01:00 PM)', labelBn: 'সকাল (১০:০০ - দুপুর ১:০০)', timeStr: '10:00 - 13:00' },
  { id: 'afternoon', labelEn: 'Afternoon (02:00 PM - 05:00 PM)', labelBn: 'দুপুর (২:০০ - বিকাল ৫:০০)', timeStr: '14:00 - 17:00' },
  { id: 'evening', labelEn: 'Evening (06:00 PM - 09:00 PM)', labelBn: 'সন্ধ্যা (৬:০০ - রাত ৯:০০)', timeStr: '18:00 - 21:00' },
];

/**
 * Pickup Address & Customer Information Validation Schema
 */
export const PickupAddressSchema = z.object({
  fullName: z
    .string()
    .min(2, { message: 'অনুগ্রহ করে আপনার পুরো নাম লিখুন (কমপক্ষে ২ অক্ষর)' }),
  phone: z
    .string()
    .refine((val) => {
      const cleaned = val.replace(/\s|-/g, '');
      return bdPhoneRegex.test(cleaned);
    }, { message: 'সঠিক বাংলাদেশি মোবাইল নম্বর দিন (যেমন: 01712345678 বা +880 1XXX-XXXXXX)' }),
  division: z
    .string()
    .min(1, { message: 'আপনার বিভাগ নির্বাচন করুন' }),
  district: z
    .string()
    .min(1, { message: 'আপনার জেলা নির্বাচন করুন' }),
  thana: z
    .string()
    .min(1, { message: 'আপনার থানা/উপজেলা নির্বাচন করুন' }),
  area: z
    .string()
    .min(1, { message: 'আপনার এলাকা নির্বাচন বা লিখুন' }),
  streetAddress: z
    .string()
    .min(3, { message: 'বিস্তারিত ঠিকানা লিখুন (রোড নং, বাড়ি নং ইত্যাদি)' }),
  apartmentFloor: z.string().optional(),
  pickupDate: z.string().min(1, { message: 'পিকআপের তারিখ নির্বাচন করুন' }),
  pickupTimeSlot: z.string().min(1, { message: 'সময়সূচী নির্বাচন করুন' }),
});

/**
 * Address validation for Stitch (সেলাই) Pickup & Delivery boxes:
 * captures contact details, canonical District & Thana (auto-filled from map pin, editable),
 * and street/landmark details.
 */
export const MinimalLocationSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, { message: 'অনুগ্রহ করে নাম লিখুন (কমপক্ষে ২ অক্ষর)' }),
  phone: z
    .string()
    .refine((val) => {
      const cleaned = val.replace(/\s|-/g, '');
      return bdPhoneRegex.test(cleaned);
    }, { message: 'সঠিক ১১ ডিজিটের বাংলাদেশি মোবাইল নম্বর দিন (যেমন: 01712345678)' }),
  district: z
    .string()
    .trim()
    .min(1, { message: 'অনুগ্রহ করে জেলা নির্বাচন করুন' }),
  thana: z
    .string()
    .trim()
    .min(1, { message: 'অনুগ্রহ করে থানা/উপজেলা নির্বাচন করুন' }),
  streetAddress: z
    .string()
    .trim()
    .min(3, { message: 'বাড়ি/রোড/এলাকার ঠিকানা লিখুন (কমপক্ষে ৩ অক্ষর)' }),
  apartmentFloor: z.string().optional(),
});

/**
 * Customer Login Schema
 */
export const LoginValidationSchema = z.object({
  identifier: z
    .string()
    .trim()
    .min(1, { message: 'ইমেইল বা মোবাইল নম্বর দিন' })
    .refine(
      (val) => {
        if (val.includes('@')) {
          return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(val.toLowerCase());
        }
        const digits = convertBengaliDigitsToAscii(val).replace(/\D/g, '');
        const normalized =
          digits.startsWith('880') && digits.length >= 13
            ? digits.slice(2, 13)
            : digits.startsWith('1') && digits.length === 10
            ? '0' + digits
            : digits;
        return /^01[3-9]\d{8}$/.test(normalized);
      },
      { message: 'সঠিক ইমেইল বা ১১ ডিজিটের মোবাইল নম্বর দিন' }
    ),
  password: z
    .string()
    .min(1, { message: 'পাসওয়ার্ড দিন' }),
});

/**
 * Customer Registration Schema
 */
export const RegisterValidationSchema = z.object({
  name: z
    .string()
    .min(2, { message: 'আপনার পুরো নাম দিন' }),
  email: z
    .string()
    .min(1, { message: 'ইমেইল ঠিকানা দিন' })
    .email({ message: 'সঠিক ইমেইল ফরম্যাট প্রদান করুন' }),
  password: z
    .string()
    .min(6, { message: 'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে' }),
  phone: z
    .string()
    .regex(bdPhoneRegex, { message: 'সঠিক ১১ ডিজিটের বাংলাদেশি ফোন নম্বর দিন' }),
  gender: z.enum(['men', 'women']),
  address: z.string().optional(),
});

/**
 * Order Tracking Schema (supports both English and Bangla messages)
 */
export function createTrackOrderValidationSchema(lang: 'en' | 'bn' = 'bn') {
  return z.object({
    orderNumber: z
      .string()
      .trim()
      .min(3, {
        message:
          lang === 'bn'
            ? 'অর্ডার নম্বর লিখুন (যেমন: DB-2026-1234 বা RM-...)'
            : 'Enter your Order ID (e.g. DB-2026-1234 or RM-...)',
      }),
    phone: z
      .string()
      .transform((val) => {
        const ascii = convertBengaliDigitsToAscii(val).replace(/[\s\-()]/g, '').trim();
        if (/^8801[3-9]\d{8}$/.test(ascii)) return `+${ascii}`;
        if (/^1[3-9]\d{8}$/.test(ascii)) return `0${ascii}`;
        return ascii;
      })
      .refine((val) => bdPhoneRegex.test(val), {
        message:
          lang === 'bn'
            ? 'অর্ডারের সাথে যুক্ত ১১ ডিজিটের মোবাইল নম্বর দিন (যেমন: 017XXXXXXXX)'
            : 'Enter the 11-digit mobile number used for this order (e.g. 017XXXXXXXX)',
      }),
  });
}

export const TrackOrderValidationSchema = createTrackOrderValidationSchema('bn');

/**
 * Helper to extract field errors cleanly
 */
export function formatZodErrors<T>(error: z.ZodError<T>): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const issue of error.issues) {
    const path = issue.path.join('.');
    if (!errors[path]) {
      errors[path] = issue.message;
    }
  }
  return errors;
}

const DISALLOWED_POST_LOGIN_PREFIXES = [
  '/login',
  '/signup',
  '/admin',
  '/staff',
  '/autonomous',
  '/sandbox',
  '/payment/sandbox',
];

function isSafeCustomerRedirectTarget(candidate: string | null | undefined): candidate is string {
  if (!candidate || typeof candidate !== 'string') return false;
  const trimmed = candidate.trim();
  // Must be a strictly relative single-slash internal path (no protocol, no //, no backslash)
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.includes('://') || trimmed.includes('\\')) {
    return false;
  }
  const pathname = trimmed.split('?')[0].split('#')[0].toLowerCase();
  if (DISALLOWED_POST_LOGIN_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))) {
    return false;
  }
  return true;
}

/**
 * Resolves a safe internal storefront path to return the customer to after sign-in/sign-up.
 * Prefers a validated `?redirect=` query param, then a validated previous internal URL, else `/account`.
 */
export function resolveSafeAuthRedirect(
  search: string,
  previousUrl: string | null,
  fallback: string = '/account'
): string {
  try {
    const params = new URLSearchParams(search || '');
    const fromQuery = params.get('redirect');
    if (isSafeCustomerRedirectTarget(fromQuery)) {
      return fromQuery.trim();
    }
  } catch {
    // ignore malformed query string
  }

  if (isSafeCustomerRedirectTarget(previousUrl)) {
    return previousUrl.trim();
  }

  return fallback;
}

