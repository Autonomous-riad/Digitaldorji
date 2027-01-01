import crypto from 'crypto';
import { Request } from 'express';

// Ephemeral per-process fallback if env secret is unset (never hardcoded literal)
const CHALLENGE_HMAC_SECRET =
  process.env.SECURITY_CHALLENGE_SECRET ||
  process.env.JWT_SECRET ||
  crypto.randomBytes(32).toString('hex');

export type ChallengeScope = 'login' | 'track' | 'contact';

export interface IssuedChallenge {
  challengeToken: string;
  questionEn: string;
  questionBn: string;
  issuedAt: number;
  expiresAt: number;
  scope: ChallengeScope;
}

const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
function toBn(n: number): string {
  return String(n).replace(/\d/g, (d) => BN_DIGITS[Number(d)] ?? d);
}

// Single-use nonce replay store (auto-pruned)
const consumedNonces = new Map<string, number>();
setInterval(() => {
  const now = Date.now();
  for (const [nonce, exp] of consumedNonces.entries()) {
    if (now > exp) consumedNonces.delete(nonce);
  }
}, 60_000).unref();

export function issueSecurityChallenge(scope: ChallengeScope): IssuedChallenge {
  const a = 2 + crypto.randomInt(0, 12); // 2..13
  const b = 1 + crypto.randomInt(0, 9);  // 1..9
  const answer = a + b;
  const now = Date.now();
  const exp = now + 10 * 60 * 1000; // 10 minutes
  const nonce = crypto.randomBytes(12).toString('base64url');
  const payload = `${scope}|${answer}|${now}|${exp}|${nonce}`;
  const sig = crypto
    .createHmac('sha256', CHALLENGE_HMAC_SECRET)
    .update(payload)
    .digest('base64url');
  const encodedPayload = Buffer.from(payload, 'utf8').toString('base64url');
  const challengeToken = `chk1.${encodedPayload}.${sig}`;

  return {
    challengeToken,
    questionEn: `Security check: What is ${a} + ${b}?`,
    questionBn: `নিরাপত্তা যাচাই: ${toBn(a)} + ${toBn(b)} = কত?`,
    issuedAt: now,
    expiresAt: exp,
    scope,
  };
}

export function verifySecurityChallenge(params: {
  scope: ChallengeScope;
  challengeToken?: unknown;
  captchaAnswer?: unknown;
  minElapsedMs?: number;
}): { ok: boolean; code?: string; errorEn?: string; errorBn?: string } {
  const token = String(params.challengeToken || '').trim();
  const rawAnswer = String(params.captchaAnswer ?? '')
    .replace(/[০-৯]/g, (ch) => String(BN_DIGITS.indexOf(ch)))
    .trim();

  if (!token || !rawAnswer) {
    return {
      ok: false,
      code: 'CAPTCHA_REQUIRED',
      errorEn: 'Please complete the security verification check.',
      errorBn: 'অনুগ্রহ করে নিরাপত্তা যাচাইটি সম্পন্ন করুন।',
    };
  }

  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 'chk1') {
    return {
      ok: false,
      code: 'CAPTCHA_INVALID',
      errorEn: 'Security verification expired or invalid. Please try the new check.',
      errorBn: 'নিরাপত্তা যাচাই মেয়াদোত্তীর্ণ বা অকার্যকর। অনুগ্রহ করে নতুন যাচাই চেষ্টা করুন।',
    };
  }

  const [, encodedPayload, providedSig] = parts;
  let payload = '';
  try {
    payload = Buffer.from(encodedPayload, 'base64url').toString('utf8');
  } catch {
    return {
      ok: false,
      code: 'CAPTCHA_INVALID',
      errorEn: 'Security verification invalid. Please refresh and try again.',
      errorBn: 'নিরাপত্তা যাচাই সঠিক নয়। অনুগ্রহ করে আবার চেষ্টা করুন।',
    };
  }

  const expectedSig = crypto
    .createHmac('sha256', CHALLENGE_HMAC_SECRET)
    .update(payload)
    .digest('base64url');
  const aBuf = Buffer.from(providedSig, 'utf8');
  const bBuf = Buffer.from(expectedSig, 'utf8');
  if (aBuf.length !== bBuf.length || !crypto.timingSafeEqual(aBuf, bBuf)) {
    return {
      ok: false,
      code: 'CAPTCHA_INVALID',
      errorEn: 'Security verification invalid. Please try again.',
      errorBn: 'নিরাপত্তা যাচাই সঠিক নয়। অনুগ্রহ করে আবার চেষ্টা করুন।',
    };
  }

  const [scope, expectedAnswer, iatStr, expStr, nonce] = payload.split('|');
  const iat = Number(iatStr);
  const exp = Number(expStr);
  const now = Date.now();

  if (scope !== params.scope || !Number.isFinite(exp) || now > exp || !nonce) {
    return {
      ok: false,
      code: 'CAPTCHA_EXPIRED',
      errorEn: 'Security verification expired. Please solve the new check.',
      errorBn: 'নিরাপত্তা যাচাইয়ের মেয়াদ শেষ হয়েছে। অনুগ্রহ করে নতুন যাচাই সমাধান করুন।',
    };
  }

  if (consumedNonces.has(nonce)) {
    return {
      ok: false,
      code: 'CAPTCHA_REPLAYED',
      errorEn: 'Security verification was already used. Please solve the new check.',
      errorBn: 'এই নিরাপত্তা যাচাইটি ইতিমধ্যে ব্যবহৃত হয়েছে। নতুন যাচাই সমাধান করুন।',
    };
  }

  const minElapsedMs = params.minElapsedMs ?? 0;
  if (minElapsedMs > 0 && Number.isFinite(iat) && now - iat < minElapsedMs) {
    return {
      ok: false,
      code: 'SUBMISSION_TOO_FAST',
      errorEn: 'Submission was too fast. Please wait a moment and try again.',
      errorBn: 'খুব দ্রুত সাবমিট করা হয়েছে। অনুগ্রহ করে একটু অপেক্ষা করে আবার চেষ্টা করুন।',
    };
  }

  if (rawAnswer !== expectedAnswer) {
    return {
      ok: false,
      code: 'CAPTCHA_WRONG',
      errorEn: 'Incorrect security check answer. Please try again.',
      errorBn: 'নিরাপত্তা যাচাইয়ের উত্তর সঠিক নয়। অনুগ্রহ করে আবার চেষ্টা করুন।',
    };
  }

  consumedNonces.set(nonce, exp);
  return { ok: true };
}

/**
 * Checks invisible honeypot fields commonly filled by automated bots.
 */
export function isHoneypotTriggered(body: any): boolean {
  if (!body || typeof body !== 'object') return false;
  const candidates = [body.website, body.company_url, body.hp_field, body.fax_number];
  return candidates.some((val) => typeof val === 'string' && val.trim().length > 0);
}

// ============================================================
// PROGRESSIVE FAILURE TRACKER (Lockout / Backoff / CAPTCHA)
// Used for Login (admin/staff/customer) & Order Tracking
// ============================================================
interface FailureState {
  failures: number;
  firstFailureAt: number;
  lastFailureAt: number;
  lockedUntil: number;
}

const failureStore = new Map<string, FailureState>();
const FAILURE_WINDOW_MS = 15 * 60 * 1000; // 15 minutes

setInterval(() => {
  const now = Date.now();
  for (const [k, st] of failureStore.entries()) {
    if (now - st.lastFailureAt > FAILURE_WINDOW_MS && now > st.lockedUntil) {
      failureStore.delete(k);
    }
  }
}, 60_000).unref();

export function getClientIp(req: Request): string {
  const raw = req.ip || req.socket.remoteAddress || '127.0.0.1';
  return String(raw).slice(0, 64);
}

export function checkFailureGuard(
  keys: string[],
  captchaThreshold: number = 5
): {
  blocked: boolean;
  captchaRequired: boolean;
  retryAfterSeconds: number;
  maxFailures: number;
} {
  const now = Date.now();
  let maxFailures = 0;
  let maxLockedUntil = 0;

  for (const key of keys) {
    if (!key) continue;
    const st = failureStore.get(key);
    if (!st) continue;
    if (now - st.lastFailureAt > FAILURE_WINDOW_MS && now > st.lockedUntil) {
      failureStore.delete(key);
      continue;
    }
    if (st.failures > maxFailures) maxFailures = st.failures;
    if (st.lockedUntil > maxLockedUntil) maxLockedUntil = st.lockedUntil;
  }

  const retryAfterSeconds = maxLockedUntil > now ? Math.ceil((maxLockedUntil - now) / 1000) : 0;
  return {
    blocked: retryAfterSeconds > 0,
    captchaRequired: maxFailures >= captchaThreshold,
    retryAfterSeconds,
    maxFailures,
  };
}

export function recordFailureGuard(
  keys: string[],
  options?: { lockoutThreshold?: number; baseBackoffSeconds?: number; maxBackoffSeconds?: number }
): { failures: number; lockedUntil: number; retryAfterSeconds: number; captchaRequired: boolean } {
  const now = Date.now();
  const lockoutThreshold = options?.lockoutThreshold ?? 5;
  const baseBackoff = options?.baseBackoffSeconds ?? 15;
  const maxBackoff = options?.maxBackoffSeconds ?? 300;

  let highestFailures = 0;
  let highestLockedUntil = 0;

  for (const key of keys) {
    if (!key) continue;
    const prev = failureStore.get(key);
    const activePrev = prev && now - prev.lastFailureAt <= FAILURE_WINDOW_MS ? prev : null;
    const nextFailures = (activePrev ? activePrev.failures : 0) + 1;

    let nextLockedUntil = activePrev ? activePrev.lockedUntil : 0;
    if (nextFailures >= lockoutThreshold) {
      const exponent = Math.min(5, nextFailures - lockoutThreshold);
      const backoffSec = Math.min(maxBackoff, baseBackoff * Math.pow(2, exponent));
      nextLockedUntil = Math.max(nextLockedUntil, now + backoffSec * 1000);
    }

    failureStore.set(key, {
      failures: nextFailures,
      firstFailureAt: activePrev ? activePrev.firstFailureAt : now,
      lastFailureAt: now,
      lockedUntil: nextLockedUntil,
    });

    if (nextFailures > highestFailures) highestFailures = nextFailures;
    if (nextLockedUntil > highestLockedUntil) highestLockedUntil = nextLockedUntil;
  }

  return {
    failures: highestFailures,
    lockedUntil: highestLockedUntil,
    retryAfterSeconds: highestLockedUntil > now ? Math.ceil((highestLockedUntil - now) / 1000) : 0,
    captchaRequired: highestFailures >= lockoutThreshold,
  };
}

export function clearFailureGuard(keys: string[]) {
  for (const key of keys) {
    if (key) failureStore.delete(key);
  }
}
