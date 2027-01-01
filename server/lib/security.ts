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
  max: 20,
  message: 'অর্ডার ট্র্যাকিংয়ের সীমা অতিক্রম হয়েছে। অনুগ্রহ করে কিছুক্ষণ পর চেষ্টা করুন। (Too many order lookup attempts)',
});

export const contactRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000, // 15 mins
  max: 5,
  message: 'অনেকবার বার্তা পাঠানো হয়েছে। অনুগ্রহ করে কিছুক্ষণ পর আবার চেষ্টা করুন। (Too many contact submissions)',
});

export const couponRateLimiter = createRateLimiter({
  windowMs: 5 * 60 * 1000, // 5 mins
  max: 10,
  message: 'অনেকবার কুপন যাচাইয়ের চেষ্টা করা হয়েছে। কিছুক্ষণ পর চেষ্টা করুন। (Too many coupon verification attempts)',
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
    'trackToken',
    'trackingToken',
    'challengeToken',
    'mfaChallengeToken',
    'setupToken',
    'totpCode',
    'recoveryCode',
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
export function securityHeadersMiddleware(req: Request, res: Response, next: NextFunction) {
  // Prevent MIME type sniffing
  res.setHeader('X-Content-Type-Options', 'nosniff');
  // Clickjacking defense
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  // Referrer Policy
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  // Permissions Policy
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), payment=(), usb=(), geolocation=(self)');
  // Chrome DNS Prefetching Control
  res.setHeader('X-DNS-Prefetch-Control', 'on');
  // Chrome Cross-Origin Opener Policy (allows Google sign-in popups safely)
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  // Strict Content Security Policy: NO 'unsafe-inline' or 'unsafe-eval' in script-src
  res.setHeader(
    'Content-Security-Policy',
    [
      "default-src 'self'",
      "script-src 'self' https://apis.google.com https://accounts.google.com https://maps.googleapis.com https://maps.gstatic.com",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://maps.googleapis.com https://maps.gstatic.com",
      "font-src 'self' data: https://fonts.gstatic.com",
      "img-src 'self' data: https: blob:",
      "connect-src 'self' https: wss: data: blob:",
      "worker-src 'self' blob:",
      "frame-src 'self' https:",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self' https:",
      "frame-ancestors 'self' https://aistudio.google.com https://*.aistudio.google.com"
    ].join('; ')
  );
  // HSTS on HTTPS or production (1 year + subdomains)
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  if (process.env.NODE_ENV === 'production' || req.secure || forwardedProto === 'https') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload');
  }
  next();
}

// ==========================================
// 4. OPAQUE RANDOM & HMAC ORDER TRACKING TOKENS
// Non-derivable per-order tokens; never contain customer phone numbers
// ==========================================
const TRACK_TOKEN_SECRET =
  (process.env.ORDER_TRACK_SECRET || process.env.JWT_SECRET || '').trim() ||
  crypto.randomBytes(32).toString('hex');

/**
 * Generates a long, cryptographically random, non-derivable tracking token
 * persisted per order (192 bits of entropy, zero phone or order-ID derivation).
 */
export function generateOpaqueTrackingToken(): string {
  return `trk_${crypto.randomBytes(24).toString('base64url')}`;
}

export function isValidOpaqueTrackingTokenFormat(token?: string | null): boolean {
  const s = String(token || '').trim();
  return /^trk_[A-Za-z0-9_-]{24,64}$/.test(s);
}

export function signOrderTrackToken(
  orderNumber: string,
  _phone?: string,
  ttlSeconds: number = 60 * 60 * 24 * 14
): string {
  const normOrder = String(orderNumber || '').trim().toUpperCase();
  if (!normOrder) return '';
  const nonce = crypto.randomBytes(12).toString('base64url');
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const sig = crypto
    .createHmac('sha256', TRACK_TOKEN_SECRET)
    .update(`v2|${normOrder}|${nonce}|${exp}`)
    .digest('base64url');
  return `v2.${nonce}.${exp}.${sig}`;
}

export function verifyOrderTrackToken(
  token: string,
  expectedOrderNumber?: string,
  storedOrderToken?: string | null
): { valid: boolean; orderNumber?: string; matchedOpaque?: boolean } {
  if (!token || typeof token !== 'string') return { valid: false };
  const trimmed = token.trim();
  if (!trimmed) return { valid: false };

  // 1. Primary path: constant-time verification against the order's persisted random opaque token
  if (storedOrderToken && typeof storedOrderToken === 'string' && storedOrderToken.trim()) {
    try {
      const a = Buffer.from(trimmed);
      const b = Buffer.from(storedOrderToken.trim());
      if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
        return {
          valid: true,
          orderNumber: String(expectedOrderNumber || '').trim().toUpperCase() || undefined,
          matchedOpaque: true,
        };
      }
    } catch {
      // fall through
    }
  }

  // 2. Secondary path: short-lived HMAC v2 token (e.g. payment return redirects)
  const parts = trimmed.split('.');
  if (parts.length !== 4 || parts[0] !== 'v2') return { valid: false };
  const [, nonce, expRaw, sig] = parts;
  if (!nonce || !expRaw || !sig) return { valid: false };
  const normOrder = String(expectedOrderNumber || '').trim().toUpperCase();
  if (!normOrder) return { valid: false };
  const exp = Number(expRaw);
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) {
    return { valid: false };
  }
  try {
    const expectedSig = crypto
      .createHmac('sha256', TRACK_TOKEN_SECRET)
      .update(`v2|${normOrder}|${nonce}|${expRaw}`)
      .digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return { valid: false };
    }
    return { valid: true, orderNumber: normOrder };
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

