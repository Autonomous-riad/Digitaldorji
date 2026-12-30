import { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';

// ==========================================
// 0. COLLISION-FREE UNIQUE ID GENERATOR
// ==========================================
export function generateId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}`;
}

// ==========================================
// 1. IN-MEMORY TOKEN-BUCKET RATE LIMITER
// Protects login, OTP, and order placement
// ==========================================
interface RateLimitRecord {
  count: number;
  resetTime: number;
}

const rateLimitStore = new Map<string, RateLimitRecord>();

// Clean up stale rate limits periodically
setInterval(() => {
  const now = Date.now();
  for (const [key, record] of rateLimitStore.entries()) {
    if (now > record.resetTime) {
      rateLimitStore.delete(key);
    }
  }
}, 60000);

export function createRateLimiter(options: {
  windowMs: number; // e.g. 60000 (1 min)
  max: number;      // max requests per window
  message?: string;
}) {
  const { windowMs, max, message } = options;

  return (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip || req.socket.remoteAddress || '127.0.0.1';
    const routeKey = `${req.baseUrl || ''}${req.path || ''}` || 'root';
    const key = `${routeKey}:${ip}`;
    const now = Date.now();

    const record = rateLimitStore.get(key);

    if (!record || now > record.resetTime) {
      rateLimitStore.set(key, {
        count: 1,
        resetTime: now + windowMs,
      });
      return next();
    }

    if (record.count >= max) {
      const retryAfter = Math.ceil((record.resetTime - now) / 1000);
      res.setHeader('Retry-After', retryAfter);
      return res.status(429).json({
        error: message || 'Too many requests. Please slow down and try again.',
        code: 'RATE_LIMIT_EXCEEDED',
        retryAfterSeconds: retryAfter,
      });
    }

    record.count++;
    next();
  };
}

/**
 * Normalize Bangladeshi & international phone numbers to canonical digits.
 * +8801712345678 / 8801712345678 / 1712345678 / ০১৭১২৩৪৫৬৭৮ -> 01712345678
 */
const BN_DIGITS = '০১২৩৪৫৬৭৮৯';

export function normalizePhoneDigits(phone?: string | null): string {
  const ascii = String(phone || '').replace(/[০-৯]/g, (ch) => String(BN_DIGITS.indexOf(ch)));
  const digits = ascii.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('880') && digits.length >= 13) {
    return digits.slice(2, 13);
  }
  if (digits.startsWith('1') && digits.length === 10) {
    return '0' + digits;
  }
  return digits;
}

/**
 * Strict phone equality requiring at least 10 normalized digits.
 * Prevents single-digit or short-suffix privacy bypasses.
 */
export function phonesMatchStrict(a?: string | null, b?: string | null): boolean {
  const na = normalizePhoneDigits(a);
  const nb = normalizePhoneDigits(b);
  if (na.length < 10 || nb.length < 10) return false;
  return na === nb;
}

// Pre-configured rate limiters
export const loginRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000, // 15 mins
  max: 15,
  message: 'খুব বেশি লগইন চেষ্টা করা হয়েছে। অনুগ্রহ করে ১৫ মিনিট পর আবার চেষ্টা করুন। (Too many login attempts)',
});

export const otpRateLimiter = createRateLimiter({
  windowMs: 5 * 60 * 1000, // 5 mins
  max: 5,
  message: 'ওটিপি পাঠানোর সর্বোচ্চ সীমা অতিক্রম হয়েছে। কিছুক্ষণ পর চেষ্টা করুন। (Too many OTP requests)',
});

export const orderPlacementRateLimiter = createRateLimiter({
  windowMs: 5 * 60 * 1000, // 5 mins
  max: 20,
  message: 'অর্ডার তৈরির সীমা অতিক্রম হয়েছে। কিছুক্ষণ অপেক্ষা করুন। (Too many order placement requests)',
});

export const registerRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000, // 15 mins
  max: 15,
  message: 'খুব বেশি রেজিস্ট্রেশন চেষ্টা করা হয়েছে। অনুগ্রহ করে কিছুক্ষণ পর আবার চেষ্টা করুন। (Too many registration attempts)',
});

export const orderTrackRateLimiter = createRateLimiter({
  windowMs: 5 * 60 * 1000, // 5 mins
  max: 30,
  message: 'অর্ডার ট্র্যাকিংয়ের সীমা অতিক্রম হয়েছে। অনুগ্রহ করে কিছুক্ষণ পর চেষ্টা করুন। (Too many order lookup attempts)',
});

export const restoreRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000, // 15 mins
  max: 10,
  message: 'অনেকবার রিস্টোর চেষ্টা করা হয়েছে। অনুগ্রহ করে ১৫ মিনিট পর আবার চেষ্টা করুন। (Too many restore attempts)',
});

// ==========================================
// 2. INPUT SANITIZATION
// Strips dangerous HTML/script payloads without corrupting legitimate text (e.g. phone=, zone=, one=)
// ==========================================
const INLINE_DOM_EVENT_ATTR_REGEX =
  /(^|[\s"'/])on(?:abort|blur|change|click|contextmenu|dblclick|drag|drop|error|focus|input|keydown|keypress|keyup|load|mousedown|mouseenter|mouseleave|mousemove|mouseout|mouseover|mouseup|pointerdown|pointerup|reset|resize|scroll|select|submit|touchstart|touchend|unload)\s*=/gi;

const PAYMENT_WEBHOOK_PATHS = new Set([
  '/api/payment/success',
  '/api/payment/fail',
  '/api/payment/cancel',
  '/api/payment/ipn',
  '/api/schema/restore',
  '/api/schema/restore/preview',
]);

export function sanitizeString(input: string): string {
  if (typeof input !== 'string') return input;
  return input
    .replace(/[<>]/g, '') // Strip angle brackets
    .replace(/javascript:/gi, '')
    .replace(INLINE_DOM_EVENT_ATTR_REGEX, '$1')
    .trim();
}

export function sanitizeObject<T>(obj: T): T {
  if (!obj || typeof obj !== 'object') {
    return (typeof obj === 'string' ? sanitizeString(obj) : obj) as T;
  }

  if (Array.isArray(obj)) {
    return obj.map(item => sanitizeObject(item)) as unknown as T;
  }

  const PRESERVED_KEYS = new Set([
    'password',
    'confirmPassword',
    'newPassword',
    'currentPassword',
    'token',
    'avatar',
    'image',
    'dataUrl',
    'imageData',
    'svg',
    'fabricPhotoUrl',
    'fabricPhotos',
    'samplePhotoUrl',
    'samplePhotos',
    'proofPhotoUrl',
    'primary_image',
    'raw_response'
  ]);

  const sanitized: any = {};
  for (const [key, value] of Object.entries(obj)) {
    if (PRESERVED_KEYS.has(key)) {
      sanitized[key] = value;
    } else if (typeof value === 'string') {
      sanitized[key] = sanitizeString(value);
    } else if (typeof value === 'object' && value !== null) {
      sanitized[key] = sanitizeObject(value);
    } else {
      sanitized[key] = value;
    }
  }
  return sanitized as T;
}

export function sanitizationMiddleware(req: Request, _res: Response, next: NextFunction) {
  // Never mutate raw payment gateway callback or signed backup restore payloads
  const fullPath = `${req.baseUrl || ''}${req.path || ''}`;
  if (PAYMENT_WEBHOOK_PATHS.has(req.path) || PAYMENT_WEBHOOK_PATHS.has(fullPath)) {
    return next();
  }
  if (req.body && typeof req.body === 'object') {
    req.body = sanitizeObject(req.body);
  }
  if (req.query && typeof req.query === 'object') {
    req.query = sanitizeObject(req.query);
  }
  next();
}

// ==========================================
// 3. SECURITY HEADERS MIDDLEWARE
// ==========================================
export function securityHeadersMiddleware(_req: Request, res: Response, next: NextFunction) {
  // Prevent MIME type sniffing
  res.setHeader('X-Content-Type-Options', 'nosniff');
  // Clickjacking defense
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  // Referrer Policy
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  // Chrome DNS Prefetching Control
  res.setHeader('X-DNS-Prefetch-Control', 'on');
  // Chrome Cross-Origin Opener Policy (allows Google sign-in popups safely)
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  // Content Security Policy (permits Google Sign-In, Google Fonts, and Google Maps JS / Places API)
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval' https://apis.google.com https://accounts.google.com https://maps.googleapis.com https://maps.gstatic.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://maps.googleapis.com https://maps.gstatic.com; font-src 'self' data: https://fonts.gstatic.com; img-src 'self' data: https: blob:; connect-src 'self' https: wss: data: blob:; worker-src 'self' blob:; frame-src 'self' https:;"
  );
  // HSTS in production
  if (process.env.NODE_ENV === 'production') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload');
  }
  next();
}

// ==========================================
// 4. HMAC-SIGNED ORDER TRACKING TOKENS
// Replaces raw phone numbers in tracking & redirect URLs
// ==========================================
const TRACK_TOKEN_SECRET =
  process.env.ORDER_TRACK_SECRET ||
  process.env.JWT_SECRET ||
  'digital_dorji_track_token_hmac_v1_secret_2026';

export function signOrderTrackToken(
  orderNumber: string,
  phone: string,
  ttlSeconds: number = 60 * 60 * 24 * 14
): string {
  const normOrder = String(orderNumber || '').trim().toUpperCase();
  const normPhone = normalizePhoneDigits(phone);
  if (!normOrder || normPhone.length < 10) return '';
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const payload = Buffer.from(
    JSON.stringify({ o: normOrder, p: normPhone, e: exp }),
    'utf8'
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', TRACK_TOKEN_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyOrderTrackToken(
  token: string,
  expectedOrderNumber?: string,
  expectedPhone?: string
): { valid: boolean; orderNumber?: string; phone?: string } {
  if (!token || typeof token !== 'string') return { valid: false };
  const parts = token.trim().split('.');
  if (parts.length !== 2) return { valid: false };
  const [payload, sig] = parts;
  if (!payload || !sig) return { valid: false };
  try {
    const expectedSig = crypto
      .createHmac('sha256', TRACK_TOKEN_SECRET)
      .update(payload)
      .digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return { valid: false };
    }
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!parsed || typeof parsed !== 'object') return { valid: false };
    if (typeof parsed.e !== 'number' || parsed.e < Math.floor(Date.now() / 1000)) {
      return { valid: false };
    }
    const orderNum = String(parsed.o || '').trim().toUpperCase();
    const phone = normalizePhoneDigits(parsed.p);
    if (!orderNum || phone.length < 10) return { valid: false };
    if (expectedOrderNumber && orderNum !== String(expectedOrderNumber).trim().toUpperCase()) {
      return { valid: false };
    }
    if (expectedPhone && !phonesMatchStrict(phone, expectedPhone)) {
      return { valid: false };
    }
    return { valid: true, orderNumber: orderNum, phone };
  } catch {
    return { valid: false };
  }
}

// ==========================================
// 5. PICKUP DATE VALIDATION (BANGLADESH TIMEZONE)
// ==========================================
export function getBangladeshTodayIso(): string {
  // Asia/Dhaka is UTC+6 year-round (no DST)
  const nowUtcMs = Date.now();
  const dhakaMs = nowUtcMs + 6 * 60 * 60 * 1000;
  const d = new Date(dhakaMs);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function validatePickupDateNotPast(rawDate?: string | null): {
  valid: boolean;
  todayIso: string;
  errorEn?: string;
  errorBn?: string;
} {
  const todayIso = getBangladeshTodayIso();
  const str = String(rawDate || '').trim();
  if (!str) return { valid: true, todayIso };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    return {
      valid: false,
      todayIso,
      errorEn: 'Please choose a valid pickup date.',
      errorBn: 'অনুগ্রহ করে একটি সঠিক পিকআপের তারিখ নির্বাচন করুন।',
    };
  }
  if (str < todayIso) {
    return {
      valid: false,
      todayIso,
      errorEn: `Pickup date (${str}) cannot be in the past. Please choose today (${todayIso}) or a future date.`,
      errorBn: `অতীতের তারিখ (${str}) পিকআপের জন্য নির্বাচন করা যাবে না। অনুগ্রহ করে আজ (${todayIso}) বা পরবর্তী কোনো তারিখ বেছে নিন।`,
    };
  }
  return { valid: true, todayIso };
}

