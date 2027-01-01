import { Router, Request, Response } from 'express';
import crypto from 'crypto';
import { db, User } from '../db';
import {
  createSessionRecord,
  setAuthCookies,
  clearAuthCookies,
  revokeSession,
  revokeSessionByRefreshToken,
  revokeAllSessionsForUser,
  rotateSessionByRefreshToken,
  extractToken,
  extractRefreshToken,
  getSessionMeta,
  requireAuth,
  requireStaffOrAdmin,
  AuthenticatedRequest,
  hashPassword,
  verifyPassword,
} from '../auth';
import { phonesMatchStrict, normalizePhoneDigits, generateId } from '../lib/security';
import { sanitizeUserForClient } from '../lib/staffScope';
import { appendAuditLog } from '../lib/audit';
import {
  issueSecurityChallenge,
  verifySecurityChallenge,
  isHoneypotTriggered,
  checkFailureGuard,
  recordFailureGuard,
  clearFailureGuard,
  getClientIp,
  ChallengeScope,
} from '../lib/securityChallenge';
import {
  generateTotpSecret,
  formatTotpSecretForManualEntry,
  buildOtpAuthUri,
  verifyTotpCode,
  generateMfaRecoveryCodes,
  consumeMfaRecoveryCode,
} from '../lib/totp';

export const authRouter = Router();

const staffForgotRateMap = new Map<string, { count: number; resetAt: number }>();

// Short-lived (5 min) single-use MFA login challenge store
interface PendingMfaLogin {
  userId: string;
  role: 'admin' | 'staff';
  expiresAt: number;
  attempts: number;
}
const pendingMfaLogins = new Map<string, PendingMfaLogin>();
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of pendingMfaLogins.entries()) {
    if (now > v.expiresAt) pendingMfaLogins.delete(k);
  }
}, 60_000).unref();

const SERVER_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const SERVER_BD_MOBILE_REGEX = /^01[3-9]\d{8}$/;
const BENGALI_DIGITS = '০১২৩৪৫৬৭৮৯';

function toAsciiDigits(input: string): string {
  return String(input || '').replace(/[০-৯]/g, (ch) => String(BENGALI_DIGITS.indexOf(ch)));
}

function formatBdPhone(rawPhone: string): string {
  let formatted = toAsciiDigits(rawPhone).replace(/[\s-]/g, '').trim();
  if (!formatted) return '';
  if (!formatted.startsWith('+')) {
    if (formatted.startsWith('880')) {
      formatted = '+' + formatted;
    } else if (formatted.startsWith('01')) {
      formatted = '+88' + formatted;
    } else {
      formatted = '+880' + formatted;
    }
  }
  return formatted;
}

/**
 * Shared server-side login abuse guard (honeypot + lockout/backoff + CAPTCHA after 5 failures).
 */
function checkLoginAbuseGuard(
  req: Request,
  res: Response,
  scopeKey: string,
  accountIdentifier: string
): { allowed: boolean; keys: string[] } {
  if (isHoneypotTriggered(req.body)) {
    res.status(400).json({
      error: 'Invalid submission.',
      code: 'INVALID_SUBMISSION',
    });
    return { allowed: false, keys: [] };
  }

  const ip = getClientIp(req);
  const normId = accountIdentifier.trim().toLowerCase().slice(0, 120);
  const keys = [`login:${scopeKey}:ip:${ip}`, normId ? `login:${scopeKey}:id:${normId}` : ''].filter(Boolean);

  const guard = checkFailureGuard(keys, 5);
  if (guard.blocked) {
    res.setHeader('Retry-After', String(guard.retryAfterSeconds));
    res.status(429).json({
      error: `Too many failed sign-in attempts. Please wait ${guard.retryAfterSeconds} seconds and complete the security check.`,
      errorBn: `অনেকবার ভুল লগইন চেষ্টা করা হয়েছে। অনুগ্রহ করে ${guard.retryAfterSeconds} সেকেন্ড অপেক্ষা করে নিরাপত্তা যাচাই সম্পন্ন করুন।`,
      code: 'LOGIN_LOCKED',
      retryAfterSeconds: guard.retryAfterSeconds,
      captchaRequired: true,
      challenge: issueSecurityChallenge('login'),
    });
    return { allowed: false, keys };
  }

  if (guard.captchaRequired) {
    const verification = verifySecurityChallenge({
      scope: 'login',
      challengeToken: req.body?.challengeToken,
      captchaAnswer: req.body?.captchaAnswer,
    });
    if (!verification.ok) {
      res.status(429).json({
        error: verification.errorEn || 'Please complete the security check to continue signing in.',
        errorBn: verification.errorBn || 'লগইন চালিয়ে যেতে অনুগ্রহ করে নিরাপত্তা যাচাইটি সম্পন্ন করুন।',
        code: verification.code || 'CAPTCHA_REQUIRED',
        captchaRequired: true,
        challenge: issueSecurityChallenge('login'),
      });
      return { allowed: false, keys };
    }
  }

  return { allowed: true, keys };
}

function respondLoginFailure(
  res: Response,
  keys: string[],
  errorEn: string,
  code: string = 'INVALID_CREDENTIALS'
) {
  const rec = recordFailureGuard(keys, {
    lockoutThreshold: 5,
    baseBackoffSeconds: 15,
    maxBackoffSeconds: 300,
  });
  if (rec.captchaRequired || rec.retryAfterSeconds > 0) {
    if (rec.retryAfterSeconds > 0) {
      res.setHeader('Retry-After', String(rec.retryAfterSeconds));
    }
    return res.status(429).json({
      error: `Too many failed sign-in attempts. Please wait ${rec.retryAfterSeconds || 15} seconds and complete the security check.`,
      errorBn: `অনেকবার ভুল লগইন চেষ্টা করা হয়েছে। অনুগ্রহ করে ${rec.retryAfterSeconds || 15} সেকেন্ড অপেক্ষা করে নিরাপত্তা যাচাই সম্পন্ন করুন।`,
      code: 'LOGIN_LOCKED',
      retryAfterSeconds: rec.retryAfterSeconds || 15,
      captchaRequired: true,
      challenge: issueSecurityChallenge('login'),
    });
  }
  return res.status(401).json({
    error: errorEn,
    code,
    remainingAttempts: Math.max(0, 5 - rec.failures),
  });
}

// ==============================================================================
// Public Security Challenge Issuer (for Login, Contact, and Order Tracking)
// ==============================================================================
authRouter.get('/challenge', (req: Request, res: Response) => {
  const rawScope = String(req.query?.scope || 'login').trim().toLowerCase();
  const scope: ChallengeScope =
    rawScope === 'contact' || rawScope === 'track' ? rawScope : 'login';
  res.setHeader('Cache-Control', 'no-store');
  res.json(issueSecurityChallenge(scope));
});

// ==============================================================================
// Session Refresh with Refresh Token Rotation & Reuse Detection
// ==============================================================================
authRouter.post('/refresh', (req: Request, res: Response) => {
  const refreshToken = extractRefreshToken(req);
  if (!refreshToken) {
    clearAuthCookies(res);
    return res.status(401).json({
      error: 'Session expired. Please sign in again.',
      code: 'INVALID_REFRESH',
    });
  }

  const rotated = rotateSessionByRefreshToken(refreshToken);
  if (!rotated.ok) {
    clearAuthCookies(res);
    const failureCode = 'code' in rotated ? rotated.code : 'INVALID_REFRESH';
    const messages: Record<string, string> = {
      IDLE_TIMEOUT: 'Your session expired due to inactivity. Please sign in again.',
      ABSOLUTE_TIMEOUT: 'Your session has reached its maximum duration. Please sign in again.',
      REFRESH_REUSE_DETECTED: 'Security notice: session invalidated due to token reuse. Please sign in again.',
      ACCOUNT_DEACTIVATED: 'Account has been deactivated. Please contact the administrator.',
      INVALID_REFRESH: 'Session expired. Please sign in again.',
    };
    return res.status(401).json({
      error: messages[failureCode] || 'Session expired. Please sign in again.',
      code: failureCode,
    });
  }

  setAuthCookies(req, res, rotated.session);
  const safeUser = sanitizeUserForClient(rotated.user, db.getData());
  res.json({
    refreshed: true,
    user: safeUser,
    session: getSessionMeta(rotated.session),
  });
});

// Customer-Only Login: accepts Email OR 11-digit Bangladeshi Mobile Number + Password
// (Master/Staff accounts must use /api/auth/admin-login or /api/auth/staff-login)
authRouter.post('/login', (req: Request, res: Response) => {
  const rawIdentifier = req.body?.identifier ?? req.body?.email;
  const password = req.body?.password;

  if (!rawIdentifier || !password || typeof rawIdentifier !== 'string' || typeof password !== 'string') {
    return res.status(400).json({ error: 'Email or phone number and password are required.' });
  }

  const trimmedIdentifier = rawIdentifier.trim();
  if (!trimmedIdentifier) {
    return res.status(400).json({ error: 'Email or phone number and password are required.' });
  }

  const guard = checkLoginAbuseGuard(req, res, 'customer', trimmedIdentifier);
  if (!guard.allowed) return;

  const users = db.getData().users;
  let user: User | undefined;

  if (trimmedIdentifier.includes('@')) {
    const normalizedEmail = trimmedIdentifier.toLowerCase();
    if (!SERVER_EMAIL_REGEX.test(normalizedEmail)) {
      return res.status(400).json({ error: 'Please enter a valid email address or 11-digit mobile number.' });
    }
    user = users.find((u) => u.email.toLowerCase() === normalizedEmail);
  } else {
    const digits = normalizePhoneDigits(trimmedIdentifier);
    if (!SERVER_BD_MOBILE_REGEX.test(digits)) {
      return res.status(400).json({ error: 'Please enter a valid email address or 11-digit Bangladeshi mobile number.' });
    }
    const matchingUsers = users.filter((u) => normalizePhoneDigits(u.phone || '') === digits);
    if (matchingUsers.length === 1) {
      user = matchingUsers[0];
    } else if (matchingUsers.length > 1) {
      const customerMatches = matchingUsers.filter((u) => u.role === 'customer');
      if (customerMatches.length === 1) {
        user = customerMatches[0];
      }
    }
  }

  // Strictly block non-customer accounts from signing in via customer login without leaking role/portal details
  if (user && (user.role === 'admin' || user.role === 'staff')) {
    return respondLoginFailure(res, guard.keys, 'Invalid email/phone number or password.');
  }

  const check = user ? verifyPassword(password, user.password) : { valid: false, needsRehash: false };
  if (!user || !check.valid) {
    return respondLoginFailure(res, guard.keys, 'Invalid email/phone number or password.');
  }

  if (user.active === false) {
    return res.status(403).json({ error: 'This account has been deactivated. Please contact support.' });
  }

  clearFailureGuard(guard.keys);

  if (check.needsRehash) {
    db.mutate((data) => {
      const target = data.users.find((u) => u.id === user!.id);
      if (target) target.password = hashPassword(password);
    });
  }

  const session = createSessionRecord(user);
  setAuthCookies(req, res, session);
  const safeUser = sanitizeUserForClient(user, db.getData());

  res.json({
    message: 'Customer login successful',
    user: safeUser,
    session: getSessionMeta(session),
  });
});

// Dedicated Shop Master / Admin Login Handler (with Lockout, CAPTCHA, and TOTP MFA)
export const handleAdminLogin = (req: Request, res: Response) => {
  if (req.method !== 'POST') {
    return res.status(405).json({
      error: 'Method Not Allowed. Use POST for authentication.',
      code: 'METHOD_NOT_ALLOWED'
    });
  }

  const email = req.body?.email || req.body?.username;
  const password = req.body?.password;

  if (!email || !password) {
    return res.status(400).json({
      error: 'Email and password are required',
      code: 'MISSING_CREDENTIALS'
    });
  }

  const normalizedEmail = String(email).trim().toLowerCase();
  const guard = checkLoginAbuseGuard(req, res, 'admin', normalizedEmail);
  if (!guard.allowed) return;

  const user = db.getData().users.find(
    u => u.email.toLowerCase() === normalizedEmail
  );

  const check = user ? verifyPassword(String(password), user.password) : { valid: false, needsRehash: false };
  if (!user || !check.valid) {
    return respondLoginFailure(res, guard.keys, 'Invalid credentials');
  }

  if (user.active === false) {
    return res.status(403).json({
      error: 'This account has been deactivated. Please contact the Shop Master Administrator.',
      code: 'ACCOUNT_DEACTIVATED'
    });
  }

  if (user.role === 'staff') {
    return respondLoginFailure(res, guard.keys, 'Invalid credentials');
  }

  if (user.role !== 'admin') {
    return respondLoginFailure(res, guard.keys, 'Invalid credentials');
  }

  clearFailureGuard(guard.keys);

  if (check.needsRehash) {
    db.mutate(data => {
      const target = data.users.find(u => u.id === user.id);
      if (target) target.password = hashPassword(String(password));
    });
  }

  // Enforce TOTP Multi-Factor Authentication when enrolled
  if (user.mfaEnabled && user.mfaSecret) {
    const mfaChallengeToken = `mfa_${crypto.randomBytes(24).toString('base64url')}`;
    pendingMfaLogins.set(mfaChallengeToken, {
      userId: user.id,
      role: 'admin',
      expiresAt: Date.now() + 5 * 60 * 1000,
      attempts: 0,
    });
    return res.json({
      mfaRequired: true,
      mfaChallengeToken,
      message: 'Please enter the 6-digit verification code from your authenticator app.',
    });
  }

  const session = createSessionRecord(user);
  setAuthCookies(req, res, session);
  const safeUser = sanitizeUserForClient(user, db.getData());

  res.json({
    message: 'Shop Master authenticated successfully',
    user: safeUser,
    role: user.role,
    isAdmin: true,
    isStaff: false,
    session: getSessionMeta(session),
  });
};

authRouter.all('/admin-login', handleAdminLogin);

// Dedicated Staff-Only Login Handler (for /staff portal — with Lockout, CAPTCHA, and TOTP MFA)
export const handleStaffLogin = (req: Request, res: Response) => {
  if (req.method !== 'POST') {
    return res.status(405).json({
      error: 'Method Not Allowed. Use POST for authentication.',
      code: 'METHOD_NOT_ALLOWED'
    });
  }

  const email = req.body?.email || req.body?.username;
  const password = req.body?.password;

  if (!email || !password) {
    return res.status(400).json({
      error: 'Staff email and password are required',
      code: 'MISSING_CREDENTIALS'
    });
  }

  const normalizedEmail = String(email).trim().toLowerCase();
  const guard = checkLoginAbuseGuard(req, res, 'staff', normalizedEmail);
  if (!guard.allowed) return;

  const user = db.getData().users.find(
    u => u.email.toLowerCase() === normalizedEmail
  );

  const check = user ? verifyPassword(String(password), user.password) : { valid: false, needsRehash: false };
  if (!user || !check.valid) {
    return respondLoginFailure(res, guard.keys, 'Invalid staff email or password');
  }

  if (user.active === false) {
    return res.status(403).json({
      error: 'This staff account has been deactivated. Please contact the Shop Master Administrator.',
      code: 'ACCOUNT_DEACTIVATED'
    });
  }

  if (user.role !== 'staff') {
    return respondLoginFailure(res, guard.keys, 'Invalid staff email or password');
  }

  clearFailureGuard(guard.keys);

  if (check.needsRehash) {
    db.mutate(data => {
      const target = data.users.find(u => u.id === user.id);
      if (target) target.password = hashPassword(String(password));
    });
  }

  // Enforce TOTP Multi-Factor Authentication when enrolled
  if (user.mfaEnabled && user.mfaSecret) {
    const mfaChallengeToken = `mfa_${crypto.randomBytes(24).toString('base64url')}`;
    pendingMfaLogins.set(mfaChallengeToken, {
      userId: user.id,
      role: 'staff',
      expiresAt: Date.now() + 5 * 60 * 1000,
      attempts: 0,
    });
    return res.json({
      mfaRequired: true,
      mfaChallengeToken,
      message: 'Please enter the 6-digit verification code from your authenticator app.',
    });
  }

  const session = createSessionRecord(user);
  setAuthCookies(req, res, session);
  const safeUser = sanitizeUserForClient(user, db.getData());

  res.json({
    message: 'Workshop & Delivery Staff authenticated successfully',
    user: safeUser,
    role: user.role,
    isAdmin: false,
    isStaff: true,
    session: getSessionMeta(session),
  });
};

authRouter.all('/staff-login', handleStaffLogin);

// ==============================================================================
// TOTP MULTI-FACTOR AUTHENTICATION (MFA) FOR ADMIN & STAFF
// ==============================================================================
authRouter.post('/mfa/verify-login', (req: Request, res: Response) => {
  const mfaChallengeToken = String(req.body?.mfaChallengeToken || '').trim();
  const code = String(req.body?.code || '').trim();

  if (!mfaChallengeToken || !code) {
    return res.status(400).json({
      error: 'Verification code is required.',
      code: 'MFA_CODE_REQUIRED',
    });
  }

  const pending = pendingMfaLogins.get(mfaChallengeToken);
  if (!pending || Date.now() > pending.expiresAt) {
    pendingMfaLogins.delete(mfaChallengeToken);
    return res.status(401).json({
      error: 'Verification session expired. Please sign in again.',
      code: 'MFA_CHALLENGE_EXPIRED',
    });
  }

  if (pending.attempts >= 5) {
    pendingMfaLogins.delete(mfaChallengeToken);
    return res.status(429).json({
      error: 'Too many invalid verification codes. Please sign in again.',
      code: 'MFA_TOO_MANY_ATTEMPTS',
    });
  }

  const user = db.getData().users.find((u) => u.id === pending.userId && u.active !== false);
  if (!user || !user.mfaEnabled || !user.mfaSecret) {
    pendingMfaLogins.delete(mfaChallengeToken);
    return res.status(401).json({
      error: 'Unable to complete verification. Please sign in again.',
      code: 'MFA_INVALID_STATE',
    });
  }

  const totpResult = verifyTotpCode(user.mfaSecret, code, user.mfaLastUsedStep);
  let usedRecoveryCode = false;
  let remainingRecoveryHashes = user.mfaRecoveryCodeHashes || [];

  if (!totpResult.valid) {
    const recoveryResult = consumeMfaRecoveryCode(code, user.mfaRecoveryCodeHashes);
    if (!recoveryResult.valid) {
      pending.attempts += 1;
      return res.status(401).json({
        error: 'Invalid 6-digit authenticator code or recovery code.',
        code: 'MFA_CODE_INVALID',
        remainingAttempts: Math.max(0, 5 - pending.attempts),
      });
    }
    usedRecoveryCode = true;
    remainingRecoveryHashes = recoveryResult.remainingHashes;
  }

  pendingMfaLogins.delete(mfaChallengeToken);

  db.mutate((data) => {
    const target = data.users.find((u) => u.id === user.id);
    if (target) {
      if (totpResult.valid && typeof totpResult.matchedStep === 'number') {
        target.mfaLastUsedStep = totpResult.matchedStep;
      }
      if (usedRecoveryCode) {
        target.mfaRecoveryCodeHashes = remainingRecoveryHashes;
      }
      appendAuditLog(data, {
        category: 'security',
        action: usedRecoveryCode ? 'mfa_login_recovery_code' : 'mfa_login_verified',
        targetId: target.id,
        targetLabel: target.email,
        summary: `${target.name} completed MFA sign-in${usedRecoveryCode ? ' using a one-time recovery code' : ''}`,
        actorId: target.id,
        actorName: target.name,
        actorRole: target.role,
      });
    }
  });

  const refreshedUser = db.getData().users.find((u) => u.id === user.id) || user;
  const session = createSessionRecord(refreshedUser);
  setAuthCookies(req, res, session);
  const safeUser = sanitizeUserForClient(refreshedUser, db.getData());

  res.json({
    message: 'Multi-factor verification successful',
    user: safeUser,
    role: refreshedUser.role,
    isAdmin: refreshedUser.role === 'admin',
    isStaff: refreshedUser.role === 'staff',
    usedRecoveryCode,
    session: getSessionMeta(session),
  });
});

authRouter.get('/mfa/status', requireStaffOrAdmin, (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  res.json({
    mfaEnabled: Boolean(user.mfaEnabled && user.mfaSecret),
    mfaEnrolledAt: user.mfaEnrolledAt || null,
    remainingRecoveryCodes: Array.isArray(user.mfaRecoveryCodeHashes) ? user.mfaRecoveryCodeHashes.length : 0,
  });
});

authRouter.post('/mfa/setup', requireStaffOrAdmin, (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const secret = generateTotpSecret();
  const issuer = 'Digital Dorji';
  const accountName = req.user!.email;

  db.mutate((data) => {
    const target = data.users.find((u) => u.id === userId);
    if (target) {
      target.mfaPendingSecret = secret;
    }
  });

  res.json({
    secret,
    formattedSecret: formatTotpSecretForManualEntry(secret),
    otpauthUri: buildOtpAuthUri(secret, accountName, issuer),
    issuer,
    accountName,
  });
});

authRouter.post('/mfa/verify-setup', requireStaffOrAdmin, (req: AuthenticatedRequest, res: Response) => {
  const code = String(req.body?.code || '').trim();
  const userId = req.user!.id;
  const currentUser = db.getData().users.find((u) => u.id === userId);

  if (!currentUser || !currentUser.mfaPendingSecret) {
    return res.status(400).json({
      error: 'No pending authenticator setup found. Please start MFA setup again.',
      code: 'MFA_NO_PENDING_SETUP',
    });
  }

  const check = verifyTotpCode(currentUser.mfaPendingSecret, code);
  if (!check.valid) {
    return res.status(400).json({
      error: 'Invalid 6-digit code. Check your authenticator app time sync and try again.',
      code: 'MFA_CODE_INVALID',
    });
  }

  const { plainCodes, hashedCodes } = generateMfaRecoveryCodes();
  const nowIso = new Date().toISOString();

  db.mutate((data) => {
    const target = data.users.find((u) => u.id === userId);
    if (target && target.mfaPendingSecret) {
      target.mfaSecret = target.mfaPendingSecret;
      target.mfaPendingSecret = null;
      target.mfaEnabled = true;
      target.mfaEnrolledAt = nowIso;
      target.mfaRecoveryCodeHashes = hashedCodes;
      target.mfaLastUsedStep = check.matchedStep ?? null;
      appendAuditLog(data, {
        category: 'security',
        action: 'mfa_enrolled',
        targetId: target.id,
        targetLabel: target.email,
        summary: `${target.name} enabled TOTP two-factor authentication`,
        actorId: target.id,
        actorName: target.name,
        actorRole: target.role,
      });
    }
  });

  const updated = db.getData().users.find((u) => u.id === userId);
  res.json({
    success: true,
    message: 'Two-factor authentication is now enabled. Save your one-time recovery codes in a safe place.',
    mfaEnabled: true,
    recoveryCodes: plainCodes,
    user: updated ? sanitizeUserForClient(updated, db.getData()) : undefined,
  });
});

authRouter.post('/mfa/disable', requireStaffOrAdmin, (req: AuthenticatedRequest, res: Response) => {
  const currentPassword = String(req.body?.currentPassword || '');
  const code = String(req.body?.code || '').trim();
  const userId = req.user!.id;
  const currentUser = db.getData().users.find((u) => u.id === userId);

  if (!currentUser || !currentUser.mfaEnabled || !currentUser.mfaSecret) {
    return res.status(400).json({ error: 'Two-factor authentication is not currently enabled.' });
  }
  if (!verifyPassword(currentPassword, currentUser.password).valid) {
    return res.status(401).json({ error: 'Current password is incorrect.' });
  }

  const totpValid = verifyTotpCode(currentUser.mfaSecret, code, currentUser.mfaLastUsedStep).valid;
  const recoveryValid = totpValid
    ? false
    : consumeMfaRecoveryCode(code, currentUser.mfaRecoveryCodeHashes).valid;

  if (!totpValid && !recoveryValid) {
    return res.status(401).json({ error: 'Valid 6-digit authenticator code or recovery code is required to disable MFA.' });
  }

  db.mutate((data) => {
    const target = data.users.find((u) => u.id === userId);
    if (target) {
      target.mfaEnabled = false;
      target.mfaSecret = null;
      target.mfaPendingSecret = null;
      target.mfaEnrolledAt = null;
      target.mfaRecoveryCodeHashes = [];
      target.mfaLastUsedStep = null;
      appendAuditLog(data, {
        category: 'security',
        action: 'mfa_disabled',
        targetId: target.id,
        targetLabel: target.email,
        summary: `${target.name} disabled TOTP two-factor authentication`,
        actorId: target.id,
        actorName: target.name,
        actorRole: target.role,
      });
    }
  });

  const updated = db.getData().users.find((u) => u.id === userId);
  res.json({
    success: true,
    message: 'Two-factor authentication has been disabled.',
    mfaEnabled: false,
    user: updated ? sanitizeUserForClient(updated, db.getData()) : undefined,
  });
});

// ==============================================================================
// One-Time Staff Password Setup (replaces plaintext temporary password display)
// ==============================================================================
authRouter.post('/staff-setup-password', (req: Request, res: Response) => {
  const setupToken = String(req.body?.setupToken || '').trim();
  const newPassword = String(req.body?.newPassword || '');

  if (!setupToken || setupToken.length < 20) {
    return res.status(400).json({
      error: 'Invalid or expired password setup link. Ask your Shop Administrator for a new setup link.',
      code: 'INVALID_SETUP_TOKEN',
    });
  }
  if (newPassword.length < 8) {
    return res.status(400).json({
      error: 'New password must be at least 8 characters long.',
      code: 'WEAK_PASSWORD',
    });
  }

  const providedHash = crypto.createHash('sha256').update(setupToken).digest('hex');
  const providedBuf = Buffer.from(providedHash, 'utf8');
  const nowMs = Date.now();

  const matchedUser = db.getData().users.find((u) => {
    if (!u.passwordSetupTokenHash || !u.passwordSetupTokenExpiresAt) return false;
    if (u.active === false) return false;
    const expMs = Date.parse(u.passwordSetupTokenExpiresAt);
    if (!Number.isFinite(expMs) || nowMs > expMs) return false;
    const storedBuf = Buffer.from(u.passwordSetupTokenHash, 'utf8');
    return storedBuf.length === providedBuf.length && crypto.timingSafeEqual(storedBuf, providedBuf);
  });

  if (!matchedUser) {
    return res.status(400).json({
      error: 'This password setup link is invalid or has expired. Ask your Shop Administrator to generate a new link.',
      code: 'INVALID_SETUP_TOKEN',
    });
  }

  const nowIso = new Date().toISOString();
  db.mutate((data) => {
    const target = data.users.find((u) => u.id === matchedUser.id);
    if (target) {
      target.password = hashPassword(newPassword);
      target.mustChangePassword = false;
      target.passwordChangedAt = nowIso;
      target.passwordSetupTokenHash = null;
      target.passwordSetupTokenExpiresAt = null;
      appendAuditLog(data, {
        category: 'security',
        action: 'staff_password_setup_completed',
        targetId: target.id,
        targetLabel: target.email,
        summary: `Staff account ${target.name} completed one-time password setup`,
        actorId: target.id,
        actorName: target.name,
        actorRole: target.role,
      });
    }
  });

  revokeAllSessionsForUser(matchedUser.id);

  return res.json({
    success: true,
    message: 'Your password has been set successfully. You can now sign in with your work email and new password.',
    messageBn: 'আপনার পাসওয়ার্ড সফলভাবে সেট করা হয়েছে। এখন আপনার কর্মস্থলের ইমেইল ও নতুন পাসওয়ার্ড দিয়ে লগইন করুন।',
  });
});

// Customer Registration

function isReservedStaffOrAdminEmail(normalizedEmail: string): boolean {
  return (
    normalizedEmail === 'admin@digitaldorji.com' ||
    normalizedEmail.startsWith('admin@') ||
    normalizedEmail.startsWith('master@') ||
    normalizedEmail.startsWith('staff@') ||
    normalizedEmail.endsWith('@digitaldorji.com')
  );
}

authRouter.post('/register', (req: Request, res: Response) => {
  if (isHoneypotTriggered(req.body)) {
    return res.status(400).json({ error: 'Invalid submission.' });
  }

  const { name, email, password, phone, address, gender } = req.body;
  const trimmedName = String(name || '').trim();
  const normalizedEmail = String(email || '').trim().toLowerCase();
  const rawPassword = String(password || '');

  if (trimmedName.length < 2) {
    return res.status(400).json({ error: 'Please enter your full name (at least 2 characters).' });
  }
  if (!normalizedEmail || !SERVER_EMAIL_REGEX.test(normalizedEmail)) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }
  if (isReservedStaffOrAdminEmail(normalizedEmail)) {
    return res.status(400).json({ error: 'Please use a personal customer email address.' });
  }
  if (rawPassword.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters long.' });
  }

  let formattedPhone = '';
  let phoneDigits = '';
  if (phone && String(phone).trim()) {
    formattedPhone = formatBdPhone(String(phone));
    phoneDigits = normalizePhoneDigits(formattedPhone);
    if (!SERVER_BD_MOBILE_REGEX.test(phoneDigits)) {
      return res.status(400).json({ error: 'Please enter a valid 11-digit Bangladeshi mobile number (013–019).' });
    }
  }

  const allUsers = db.getData().users;
  const existingEmail = allUsers.find(u => u.email.toLowerCase() === normalizedEmail);
  if (existingEmail) {
    return res.status(409).json({ error: 'An account with this email already exists.' });
  }
  if (phoneDigits) {
    const existingPhone = allUsers.find(u => normalizePhoneDigits(u.phone || '') === phoneDigits);
    if (existingPhone) {
      return res.status(409).json({ error: 'An account with this mobile number already exists. Please log in instead.' });
    }
  }

  const newUser: User = {
    id: generateId('usr-cust'),
    name: trimmedName,
    email: normalizedEmail,
    password: hashPassword(rawPassword),
    role: 'customer', // Always customer on public registration
    phone: formattedPhone,
    address: String(address || '').trim(),
    city: 'Chattogram',
    gender: gender === 'women' ? 'women' : 'men',
    avatar: '',
    createdAt: new Date().toISOString()
  };

  db.mutate(data => {
    data.users.push(newUser);
  });

  const session = createSessionRecord(newUser);
  setAuthCookies(req, res, session);
  const safeUser = sanitizeUserForClient(newUser, db.getData());

  res.status(201).json({
    message: 'Customer account created successfully',
    user: safeUser,
    session: getSessionMeta(session),
  });
});

// Get currently authenticated user
authRouter.get('/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  if (!req.user) {
    return res.status(401).json({ error: 'Not authenticated' });
  }
  const safeUser = sanitizeUserForClient(req.user, db.getData());
  res.json({
    user: safeUser,
    role: safeUser.role,
    isAdmin: safeUser.role === 'admin',
    isStaff: safeUser.role === 'staff',
    isStaffOrAdmin: safeUser.role === 'admin' || safeUser.role === 'staff',
    session: req.session ? getSessionMeta(req.session) : undefined,
  });
});

// Update currently authenticated user's profile (works for customer, staff, and admin)
authRouter.put('/profile', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  if (!req.user) {
    return res.status(401).json({ error: 'Not authenticated' });
  }
  const userId = req.user.id;
  const { name, email, phone, address, city, gender } = req.body || {};
  const allUsers = db.getData().users;

  let validatedEmail: string | undefined;
  if (typeof email === 'string' && req.user.role === 'customer') {
    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail || !SERVER_EMAIL_REGEX.test(normalizedEmail)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    if (isReservedStaffOrAdminEmail(normalizedEmail)) {
      return res.status(400).json({ error: 'Please use a personal customer email address.' });
    }
    const existingEmail = allUsers.find(
      (u) => u.id !== userId && u.email.toLowerCase() === normalizedEmail
    );
    if (existingEmail) {
      return res.status(409).json({ error: 'This email address is already registered to another account.' });
    }
    validatedEmail = normalizedEmail;
  }

  let formattedPhone: string | undefined;
  if (typeof phone === 'string') {
    const trimmedPhone = phone.trim();
    if (trimmedPhone) {
      const normalized = formatBdPhone(trimmedPhone);
      const digits = normalizePhoneDigits(normalized);
      if (!SERVER_BD_MOBILE_REGEX.test(digits)) {
        return res.status(400).json({
          error: 'Please enter a valid 11-digit Bangladeshi mobile number (013–019).',
        });
      }
      if (req.user.role === 'customer') {
        const duplicatePhone = allUsers.find(
          (u) => u.id !== userId && normalizePhoneDigits(u.phone || '') === digits
        );
        if (duplicatePhone) {
          return res.status(409).json({
            error: 'This mobile number is already linked to another account.',
          });
        }
      }
      formattedPhone = normalized;
    } else {
      formattedPhone = '';
    }
  }

  let updatedUser: User | undefined;

  db.mutate(data => {
    const user = data.users.find(u => u.id === userId);
    if (user) {
      const prevName = user.name;
      const prevPhone = user.phone;
      if (typeof name === 'string' && name.trim().length >= 2) user.name = name.trim();
      if (validatedEmail !== undefined) user.email = validatedEmail;
      if (formattedPhone !== undefined) user.phone = formattedPhone;
      if (typeof address === 'string') user.address = address.trim();
      if (typeof city === 'string' && city.trim()) user.city = city.trim();
      if (gender === 'men' || gender === 'women') user.gender = gender;

      // Keep matching workshop/rider directory record phone in sync for staff accounts
      if (user.role === 'staff' && formattedPhone !== undefined && Array.isArray(data.staff)) {
        const matchedStaff = data.staff.find(
          (s) =>
            (s.name && prevName && s.name.trim().toLowerCase() === prevName.trim().toLowerCase()) ||
            (prevPhone && s.phone && normalizePhoneDigits(s.phone) === normalizePhoneDigits(prevPhone))
        );
        if (matchedStaff) {
          matchedStaff.phone = formattedPhone;
          if (typeof name === 'string' && name.trim().length >= 2) {
            matchedStaff.name = name.trim();
          }
        }
      }
      updatedUser = user;
    }
  });

  if (!updatedUser) {
    return res.status(404).json({ error: 'User not found' });
  }

  const safeUser = sanitizeUserForClient(updatedUser, db.getData());
  res.json({
    message: 'Profile updated successfully',
    user: safeUser,
    profile: safeUser
  });
});

// Change currently authenticated user's password (verifies current password first)
authRouter.put('/password', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  if (!req.user) {
    return res.status(401).json({ error: 'Not authenticated' });
  }
  const { currentPassword, newPassword } = req.body || {};
  const rawCurrent = String(currentPassword || '');
  const rawNew = String(newPassword || '');

  if (!rawCurrent) {
    return res.status(400).json({ error: 'Please enter your current password.' });
  }
  if (rawNew.length < 6) {
    return res.status(400).json({ error: 'New password must be at least 6 characters long.' });
  }
  if (rawCurrent === rawNew) {
    return res.status(400).json({ error: 'New password must be different from your current password.' });
  }

  const userRecord = db.getData().users.find((u) => u.id === req.user!.id);
  if (!userRecord) {
    return res.status(404).json({ error: 'User account not found' });
  }

  const verified = verifyPassword(rawCurrent, userRecord.password);
  if (!verified.valid) {
    return res.status(400).json({ error: 'Current password is incorrect.' });
  }

  let updatedUser: User | undefined;
  const nowIso = new Date().toISOString();
  db.mutate((data) => {
    const target = data.users.find((u) => u.id === req.user!.id);
    if (target) {
      target.password = hashPassword(rawNew);
      target.mustChangePassword = false;
      target.passwordChangedAt = nowIso;
      target.passwordSetupTokenHash = null;
      target.passwordSetupTokenExpiresAt = null;
      updatedUser = target;
      appendAuditLog(data, {
        category: 'security',
        action: 'password_changed',
        targetId: target.id,
        targetLabel: target.email,
        summary: `User ${target.name} updated their password`,
        actorId: target.id,
        actorName: target.name,
        actorRole: target.role,
      });
    }
  });

  const safeUser = updatedUser ? sanitizeUserForClient(updatedUser, db.getData()) : undefined;
  res.json({ message: 'Password updated successfully', user: safeUser });
});

// Staff Forgot Password Request (never reveals whether the email exists)
authRouter.post('/staff-forgot-password', (req: Request, res: Response) => {
  const ip = String(req.ip || req.socket?.remoteAddress || 'unknown');
  const now = Date.now();
  const bucket = staffForgotRateMap.get(ip);
  if (bucket && now < bucket.resetAt) {
    if (bucket.count >= 10) {
      return res.status(429).json({
        error: 'Too many password reset requests. Please wait a few minutes before trying again.',
        code: 'RATE_LIMITED',
      });
    }
    bucket.count += 1;
  } else {
    staffForgotRateMap.set(ip, { count: 1, resetAt: now + 15 * 60 * 1000 });
  }

  const rawEmail = String(req.body?.email || '').trim().toLowerCase();
  if (!rawEmail || !SERVER_EMAIL_REGEX.test(rawEmail)) {
    return res.status(400).json({
      error: 'Please enter a valid work email address.',
      code: 'INVALID_EMAIL',
    });
  }

  // Match active staff account silently; NEVER disclose match result in HTTP response
  const matchedStaff = db
    .getData()
    .users.find((u) => u.role === 'staff' && u.active !== false && u.email.toLowerCase() === rawEmail);

  if (matchedStaff) {
    db.mutate((data) => {
      const nowIso = new Date().toISOString();
      appendAuditLog(data, {
        category: 'security',
        action: 'staff_password_reset_requested',
        targetId: matchedStaff.id,
        targetLabel: matchedStaff.email,
        summary: `Staff member ${matchedStaff.name} (${matchedStaff.email}) requested a password reset from the Staff Portal`,
        actorName: matchedStaff.name,
        actorRole: 'staff',
      });
      if (!Array.isArray(data.notifications)) data.notifications = [];
      data.notifications.unshift({
        id: `notif-${Date.now().toString(36)}`,
        order_id: 'STAFF-SECURITY',
        channel: 'system',
        recipient: 'Shop Admin',
        template: `Password reset requested by staff member ${matchedStaff.name} (${matchedStaff.email}). Reset their password in Admin → Team & Artisans.`,
        status: 'sent',
        sent_at: nowIso,
      });
    });
  }

  return res.status(200).json({
    success: true,
    message:
      'If an active staff account is registered with that email, a password reset request has been sent to the Shop Administrator.',
    messageBn:
      'এই ইমেইলে কোনো সক্রিয় স্টাফ অ্যাকাউন্ট থাকলে পাসওয়ার্ড রিসেটের অনুরোধ শপ অ্যাডমিনের কাছে পাঠানো হয়েছে।',
  });
});

// Verify Master Admin Session strictly on the server side
authRouter.get('/verify-admin', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  if (!req.user || req.user.role !== 'admin' || req.user.active === false) {
    return res.status(403).json({
      authorized: false,
      error: 'Not authorized: Requires active Master Administrator privileges'
    });
  }
  const safeUser = sanitizeUserForClient(req.user, db.getData());
  res.json({
    authorized: true,
    user: safeUser,
    role: safeUser.role,
    isAdmin: true,
    isStaff: false,
    session: req.session ? getSessionMeta(req.session) : undefined,
  });
});

// Verify Staff Session on the server side
authRouter.get('/verify-staff', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  if (!req.user || req.user.role !== 'staff' || req.user.active === false) {
    return res.status(403).json({
      authorized: false,
      error: 'Not authorized: Requires active Staff account privileges'
    });
  }
  const safeUser = sanitizeUserForClient(req.user, db.getData());
  res.json({
    authorized: true,
    user: safeUser,
    role: safeUser.role,
    isAdmin: false,
    isStaff: true,
    session: req.session ? getSessionMeta(req.session) : undefined,
  });
});

// ==============================================================================
// SMS OTP Helpers (Used for Customer Password Reset)
// ==============================================================================
const OTP_TTL_MS = 5 * 60 * 1000;
const OTP_RESEND_COOLDOWN_MS = 30 * 1000;
const MAX_OTP_ATTEMPTS = 5;

async function dispatchProductionSmsOtp(
  phone: string,
  message: string
): Promise<{ ok: boolean; error?: string }> {
  const apiUrl = (process.env.SMS_API_URL || '').trim();
  const apiKey = (process.env.SMS_API_KEY || '').trim();
  if (!apiUrl || !apiKey) {
    return { ok: false, error: 'SMS provider is not configured.' };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(apiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
        'X-API-Key': apiKey,
      },
      body: JSON.stringify({
        to: phone,
        phone,
        message,
        sender: (process.env.SMS_SENDER_ID || 'DigitalDorji').trim(),
      }),
      signal: controller.signal,
    });
    if (!response.ok) {
      return { ok: false, error: `SMS gateway responded with HTTP ${response.status}` };
    }
    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'SMS gateway request failed' };
  } finally {
    clearTimeout(timeout);
  }
}

// ==============================================================================
// Customer Password Reset via Phone OTP (Strictly Customer Accounts Only)
// ==============================================================================
const passwordResetOtpStore = new Map<
  string,
  { code: string; expiresAt: number; attempts: number; sentAt: number; userId: string }
>();

authRouter.post('/password-reset/send', async (req: Request, res: Response) => {
  const formattedPhone = formatBdPhone(req.body?.phone);
  const digits = normalizePhoneDigits(formattedPhone);

  if (!SERVER_BD_MOBILE_REGEX.test(digits)) {
    return res.status(400).json({
      error: 'Please enter a valid 11-digit Bangladeshi mobile number (013–019).',
    });
  }

  const matchedUser = db
    .getData()
    .users.find((u) => normalizePhoneDigits(u.phone || '') === digits);

  if (!matchedUser || matchedUser.role !== 'customer' || matchedUser.active === false) {
    return res.status(404).json({
      error: 'No active customer account was found with this mobile number.',
      code: 'CUSTOMER_ACCOUNT_NOT_FOUND',
    });
  }

  const now = Date.now();
  for (const [k, v] of passwordResetOtpStore.entries()) {
    if (v.expiresAt <= now) passwordResetOtpStore.delete(k);
  }

  const existing = passwordResetOtpStore.get(digits);
  if (existing && now - existing.sentAt < OTP_RESEND_COOLDOWN_MS) {
    const waitSec = Math.ceil((OTP_RESEND_COOLDOWN_MS - (now - existing.sentAt)) / 1000);
    return res.status(429).json({
      error: `Please wait ${waitSec} seconds before requesting another reset code.`,
    });
  }

  const isProd = process.env.NODE_ENV === 'production';
  const isTestOtpMode =
    !isProd && (process.env.NODE_ENV === 'test' || process.env.ALLOW_DEV_TEST_OTP === 'true');
  const hasSmsProvider = Boolean(process.env.SMS_API_KEY && process.env.SMS_API_URL);
  if (isProd && !hasSmsProvider) {
    return res.status(503).json({
      error: 'SMS password reset is not configured yet. Please contact shop support for assistance.',
      code: 'SMS_PROVIDER_NOT_CONFIGURED',
    });
  }

  const code = isTestOtpMode ? '123456' : String(crypto.randomInt(100000, 1000000));
  if (hasSmsProvider) {
    const smsResult = await dispatchProductionSmsOtp(
      formattedPhone,
      `Your Digital Dorji password reset code is ${code}. Valid for 5 minutes.`
    );
    if (!smsResult.ok) {
      console.error('SMS password-reset delivery failed:', smsResult.error);
      return res.status(502).json({
        error: 'Unable to send password reset SMS right now. Please try again shortly.',
        code: 'SMS_DELIVERY_FAILED',
      });
    }
  } else if (!isTestOtpMode) {
    console.info(`[DEV PASSWORD RESET] OTP for ${formattedPhone}: ${code}`);
  }

  passwordResetOtpStore.set(digits, {
    code,
    expiresAt: now + OTP_TTL_MS,
    attempts: 0,
    sentAt: now,
    userId: matchedUser.id,
  });

  res.json({
    success: true,
    phone: formattedPhone,
    devMode: isTestOtpMode,
    message: isTestOtpMode
      ? `Reset code sent to ${formattedPhone} (Test mode active)`
      : `Password reset code sent to ${formattedPhone}. Valid for 5 minutes.`,
  });
});

authRouter.post('/password-reset/verify', (req: Request, res: Response) => {
  const formattedPhone = formatBdPhone(req.body?.phone);
  const digits = normalizePhoneDigits(formattedPhone);
  const otpToken = String(req.body?.otp || req.body?.token || '').trim();
  const newPassword = String(req.body?.newPassword || '');

  if (!SERVER_BD_MOBILE_REGEX.test(digits) || !/^\d{6}$/.test(otpToken)) {
    return res.status(400).json({
      error: 'Valid mobile number and 6-digit verification code are required.',
    });
  }
  if (newPassword.length < 6) {
    return res.status(400).json({
      error: 'New password must be at least 6 characters long.',
    });
  }

  const record = passwordResetOtpStore.get(digits);
  if (!record) {
    return res.status(401).json({
      error: 'No active password reset code found. Please request a new code.',
    });
  }
  if (record.attempts >= MAX_OTP_ATTEMPTS) {
    passwordResetOtpStore.delete(digits);
    return res.status(429).json({
      error: 'Too many invalid attempts. Please request a new reset code.',
    });
  }
  if (record.expiresAt <= Date.now()) {
    passwordResetOtpStore.delete(digits);
    return res.status(401).json({
      error: 'Verification code expired. Please request a new reset code.',
    });
  }
  if (record.code !== otpToken) {
    record.attempts += 1;
    return res.status(401).json({
      error: 'Invalid verification code. Please check the 6-digit code and try again.',
    });
  }

  passwordResetOtpStore.delete(digits);

  let updatedUserId: string | null = null;
  db.mutate((data) => {
    const target = data.users.find(
      (u) => u.id === record.userId && u.role === 'customer' && u.active !== false
    );
    if (target) {
      target.password = hashPassword(newPassword);
      updatedUserId = target.id;
    }
  });

  if (!updatedUserId) {
    return res.status(404).json({
      error: 'Customer account not found.',
    });
  }

  revokeAllSessionsForUser(updatedUserId);

  res.json({
    success: true,
    message: 'Password has been reset successfully. You can now log in with your new password.',
  });
});

// ==============================================================================
// Safe Customer Account Deletion (Blocks if active orders exist; anonymizes closed history)
// ==============================================================================
authRouter.delete('/account', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  if (!req.user) {
    return res.status(401).json({ error: 'Not authenticated' });
  }
  if (req.user.role !== 'customer') {
    return res.status(403).json({
      error: 'Staff and Shop Administrator accounts cannot be self-deleted. Please contact the Shop Owner.',
      code: 'NON_CUSTOMER_DELETE_FORBIDDEN',
    });
  }

  const userId = req.user.id;
  const userRecord = db.getData().users.find((u) => u.id === userId && u.role === 'customer');
  if (!userRecord) {
    return res.status(404).json({ error: 'Customer account not found.' });
  }

  const rawPassword = String(req.body?.password || '');
  const rawConfirmText = String(req.body?.confirmText || '').trim().toUpperCase();
  const isOtpOnlyAccount =
    userRecord.id.startsWith('usr-otp-') &&
    userRecord.email.toLowerCase().endsWith('@digitaldorji.client');

  const passwordValid = rawPassword ? verifyPassword(rawPassword, userRecord.password).valid : false;
  const otpTextValid = isOtpOnlyAccount && rawConfirmText === 'DELETE';

  if (!passwordValid && !otpTextValid) {
    return res.status(400).json({
      error: isOtpOnlyAccount
        ? 'Please type DELETE to confirm permanent account deletion.'
        : 'Current password is incorrect. Please enter your password to delete your account.',
      code: 'INVALID_CONFIRMATION',
    });
  }

  const userPhone = userRecord.phone || '';
  const normEmail = (userRecord.email || '').trim().toLowerCase();
  const useEmailMatch = Boolean(normEmail && !normEmail.endsWith('@digitaldorji.client'));

  const snapshot = db.getData();
  const activeOrders: Array<{ orderNumber: string; stage: string }> = [];

  const isClosedStage = (stageVal: unknown) => {
    const s = String(stageVal || '').trim().toLowerCase();
    return s === 'delivered' || s === 'cancelled' || s === 'returned';
  };

  for (const o of snapshot.orders || []) {
    const oPhone = o.customerPhone || o.pickupAddress?.phone || '';
    const oEmail = (o.customerEmail || '').trim().toLowerCase();
    const matchesUser =
      o.userId === userId ||
      phonesMatchStrict(userPhone, oPhone) ||
      (useEmailMatch && oEmail === normEmail);
    if (matchesUser && !isClosedStage(o.currentStage || o.status)) {
      activeOrders.push({
        orderNumber: o.orderNumber || o.id,
        stage: String(o.currentStage || o.status || 'in_progress'),
      });
    }
  }

  for (const ro of snapshot.ready_made_orders || []) {
    const roPhone = ro.customer_phone || '';
    const roEmail = (ro.customer_email || '').trim().toLowerCase();
    const matchesUser =
      ro.customer_id === userId ||
      phonesMatchStrict(userPhone, roPhone) ||
      (useEmailMatch && roEmail === normEmail);
    if (matchesUser && !isClosedStage(ro.order_status)) {
      activeOrders.push({
        orderNumber: ro.order_number || ro.id,
        stage: String(ro.order_status || 'Pending'),
      });
    }
  }

  if (activeOrders.length > 0) {
    const orderList = activeOrders.map((a) => a.orderNumber).join(', ');
    return res.status(409).json({
      error: `Your account cannot be deleted while you have active orders (${orderList}). Please cancel eligible orders or wait until delivery is completed.`,
      code: 'ACTIVE_ORDERS_EXIST',
      activeOrders,
    });
  }

  db.mutate((data) => {
    data.users = (data.users || []).filter((u) => u.id !== userId);
    data.addresses = (data.addresses || []).filter((a) => a.customer_id !== userId);
    data.savedMeasurements = (data.savedMeasurements || []).filter((m) => m.userId !== userId);

    (data.orders || []).forEach((o) => {
      const oPhone = o.customerPhone || o.pickupAddress?.phone || '';
      const oEmail = (o.customerEmail || '').trim().toLowerCase();
      const matchesUser =
        o.userId === userId ||
        phonesMatchStrict(userPhone, oPhone) ||
        (useEmailMatch && oEmail === normEmail);
      if (matchesUser) {
        o.userId = undefined;
        o.customerName = 'Deleted Customer';
        o.customerPhone = '';
        o.customerEmail = '';
        if (o.pickupAddress) {
          o.pickupAddress.fullName = 'Deleted Customer';
          o.pickupAddress.phone = '';
          o.pickupAddress.streetAddress = 'Removed';
          o.pickupAddress.apartmentFloor = '';
          o.pickupAddress.landmark = '';
          o.pickupAddress.formattedAddress = o.pickupAddress.district || 'Removed';
        }
        if (o.deliveryAddress) {
          o.deliveryAddress.fullName = 'Deleted Customer';
          o.deliveryAddress.phone = '';
          o.deliveryAddress.streetAddress = 'Removed';
          o.deliveryAddress.apartmentFloor = '';
          o.deliveryAddress.landmark = '';
          o.deliveryAddress.formattedAddress = o.deliveryAddress.district || 'Removed';
        }
      }
    });

    (data.ready_made_orders || []).forEach((ro) => {
      const roPhone = ro.customer_phone || '';
      const roEmail = (ro.customer_email || '').trim().toLowerCase();
      const matchesUser =
        ro.customer_id === userId ||
        phonesMatchStrict(userPhone, roPhone) ||
        (useEmailMatch && roEmail === normEmail);
      if (matchesUser) {
        ro.customer_id = null;
        ro.customer_name = 'Deleted Customer';
        ro.customer_phone = '';
        ro.customer_email = '';
        ro.delivery_address = 'Removed';
      }
    });
  });

  revokeAllSessionsForUser(userId);
  clearAuthCookies(res);

  return res.json({
    success: true,
    message: 'Your account has been permanently deleted and closed order records have been anonymized.',
  });
});

// Logout
authRouter.post('/logout', (req: Request, res: Response) => {
  const token = extractToken(req);
  if (token) {
    revokeSession(token);
  }
  const refreshToken = extractRefreshToken(req);
  if (refreshToken) {
    revokeSessionByRefreshToken(refreshToken);
  }
  clearAuthCookies(res);
  res.json({ message: 'Logged out successfully' });
});
