import { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import { db, User } from './db';

export interface Session {
  token: string;
  refreshToken: string;
  previousRefreshToken?: string;
  familyId: string;
  userId: string;
  role: 'admin' | 'staff' | 'customer';
  createdAt: number;
  lastActivityAt: number;
  accessExpiresAt: number;
  idleTimeoutMs: number;
  absoluteExpiresAt: number;
  /** Kept in sync with absoluteExpiresAt for DB cleanup compatibility */
  expiresAt: number;
}

export const ACCESS_COOKIE_NAME = 'dd_access';
export const REFRESH_COOKIE_NAME = 'dd_refresh';

// Short-lived access token (15 minutes) rotated seamlessly via HttpOnly refresh cookie
const ACCESS_TOKEN_TTL_MS = 15 * 60 * 1000;

function getAdminIdleTimeoutMs(): number {
  const msEnv = Number(process.env.ADMIN_IDLE_TIMEOUT_MS);
  if (Number.isFinite(msEnv) && msEnv >= 1000) return msEnv;
  const minEnv = Number(process.env.ADMIN_IDLE_TIMEOUT_MINUTES);
  if (Number.isFinite(minEnv) && minEnv > 0) return Math.round(minEnv * 60 * 1000);
  return 30 * 60 * 1000; // 30 minutes default idle timeout for admin/staff
}

function getAdminAbsoluteTimeoutMs(): number {
  const msEnv = Number(process.env.ADMIN_ABSOLUTE_TIMEOUT_MS);
  if (Number.isFinite(msEnv) && msEnv >= 5000) return msEnv;
  const hoursEnv = Number(process.env.ADMIN_ABSOLUTE_TIMEOUT_HOURS);
  if (Number.isFinite(hoursEnv) && hoursEnv > 0) return Math.round(hoursEnv * 60 * 60 * 1000);
  return 8 * 60 * 60 * 1000; // 8 hours default absolute timeout for admin/staff
}

const CUSTOMER_IDLE_TIMEOUT_MS = 24 * 60 * 60 * 1000; // 24 hours
const CUSTOMER_ABSOLUTE_TIMEOUT_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const LAST_ACTIVITY_PERSIST_THROTTLE_MS = 30 * 1000; // persist activity update at most once per 30s

/**
 * Cryptographic password hashing using Node.js scrypt with per-password random 16-byte salt.
 */
export function hashPassword(plainPassword: string): string {
  if (plainPassword.startsWith('scrypt$')) return plainPassword;
  const salt = crypto.randomBytes(16).toString('hex');
  const derivedKey = crypto.scryptSync(plainPassword, salt, 64).toString('hex');
  return `scrypt$${salt}$${derivedKey}`;
}

/**
 * Verifies a password strictly against a salted scrypt hash using constant-time comparison.
 */
export function verifyPassword(plainPassword: string, storedPassword?: string): { valid: boolean; needsRehash: boolean } {
  if (!plainPassword || !storedPassword || !storedPassword.startsWith('scrypt$')) {
    return { valid: false, needsRehash: false };
  }
  const parts = storedPassword.split('$');
  if (parts.length !== 3) return { valid: false, needsRehash: false };
  const [, salt, hashHex] = parts;
  try {
    const derivedKey = crypto.scryptSync(plainPassword, salt, 64);
    const storedKey = Buffer.from(hashHex, 'hex');
    if (derivedKey.length !== storedKey.length) return { valid: false, needsRehash: false };
    const valid = crypto.timingSafeEqual(derivedKey, storedKey);
    return { valid, needsRehash: false };
  } catch {
    return { valid: false, needsRehash: false };
  }
}

// In-memory active sessions store backed by persistent JSON/MySQL database
const sessions = new Map<string, Session>();
const sessionsByRefresh = new Map<string, string>(); // refreshToken -> accessToken
const previousRefreshToFamily = new Map<string, string>(); // rotated refreshToken -> familyId (for reuse detection)

function normalizeLoadedSession(raw: any): Session | null {
  if (!raw || !raw.token || !raw.userId) return null;
  const now = Date.now();
  const role: 'admin' | 'staff' | 'customer' =
    raw.role === 'admin' || raw.role === 'staff' ? raw.role : 'customer';
  const createdAt = Number(raw.createdAt) || now;
  const absoluteExpiresAt = Number(raw.absoluteExpiresAt || raw.expiresAt) || createdAt + CUSTOMER_ABSOLUTE_TIMEOUT_MS;
  if (now > absoluteExpiresAt) return null;
  const idleTimeoutMs =
    Number(raw.idleTimeoutMs) ||
    (role === 'customer' ? CUSTOMER_IDLE_TIMEOUT_MS : getAdminIdleTimeoutMs());
  const lastActivityAt = Number(raw.lastActivityAt) || createdAt;
  const accessExpiresAt = Number(raw.accessExpiresAt) || Math.min(absoluteExpiresAt, lastActivityAt + ACCESS_TOKEN_TTL_MS);
  const refreshToken = typeof raw.refreshToken === 'string' && raw.refreshToken
    ? raw.refreshToken
    : 'db_ref_' + crypto.randomBytes(32).toString('hex');
  const familyId = typeof raw.familyId === 'string' && raw.familyId
    ? raw.familyId
    : 'fam_' + crypto.randomBytes(12).toString('hex');

  return {
    token: String(raw.token),
    refreshToken,
    previousRefreshToken: typeof raw.previousRefreshToken === 'string' ? raw.previousRefreshToken : undefined,
    familyId,
    userId: String(raw.userId),
    role,
    createdAt,
    lastActivityAt,
    accessExpiresAt,
    idleTimeoutMs,
    absoluteExpiresAt,
    expiresAt: absoluteExpiresAt,
  };
}

function indexSession(s: Session) {
  sessions.set(s.token, s);
  sessionsByRefresh.set(s.refreshToken, s.token);
  if (s.previousRefreshToken) {
    previousRefreshToFamily.set(s.previousRefreshToken, s.familyId);
  }
}

function removeSessionFromMaps(s: Session) {
  sessions.delete(s.token);
  sessionsByRefresh.delete(s.refreshToken);
  if (s.previousRefreshToken) {
    previousRefreshToFamily.delete(s.previousRefreshToken);
  }
}

function syncSessionsFromDb() {
  try {
    const data = db.getData();
    if (Array.isArray(data.sessions)) {
      for (const raw of data.sessions) {
        const s = normalizeLoadedSession(raw);
        if (s && !sessions.has(s.token)) {
          indexSession(s);
        }
      }
    }
  } catch {
    // ignore initialization error
  }
}

function saveSessionsToDb() {
  try {
    const data = db.getData();
    const now = Date.now();
    data.sessions = Array.from(sessions.values()).filter((s) => s.absoluteExpiresAt > now);
    db.save();
  } catch {
    // ignore write error
  }
}

// Hydrate active sessions from persistent DB on server boot
syncSessionsFromDb();

export function createSessionRecord(user: User): Session {
  syncSessionsFromDb();
  const now = Date.now();
  const isPrivileged = user.role === 'admin' || user.role === 'staff';
  const idleTimeoutMs = isPrivileged ? getAdminIdleTimeoutMs() : CUSTOMER_IDLE_TIMEOUT_MS;
  const absoluteTimeoutMs = isPrivileged ? getAdminAbsoluteTimeoutMs() : CUSTOMER_ABSOLUTE_TIMEOUT_MS;
  const absoluteExpiresAt = now + absoluteTimeoutMs;

  const session: Session = {
    token: 'db_sess_' + crypto.randomBytes(32).toString('hex'),
    refreshToken: 'db_ref_' + crypto.randomBytes(32).toString('hex'),
    familyId: 'fam_' + crypto.randomBytes(12).toString('hex'),
    userId: user.id,
    role: user.role,
    createdAt: now,
    lastActivityAt: now,
    accessExpiresAt: Math.min(now + ACCESS_TOKEN_TTL_MS, absoluteExpiresAt),
    idleTimeoutMs,
    absoluteExpiresAt,
    expiresAt: absoluteExpiresAt,
  };
  indexSession(session);
  saveSessionsToDb();
  return session;
}

export function createSession(user: User): string {
  return createSessionRecord(user).token;
}

export function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie;
  const out: Record<string, string> = {};
  if (!header || typeof header !== 'string') return out;
  const parts = header.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

function serializeCookie(
  name: string,
  value: string,
  options: { maxAgeSeconds: number; path?: string }
): string {
  const path = options.path || '/';
  const maxAge = Math.max(0, Math.floor(options.maxAgeSeconds));
  // HttpOnly + Secure + SameSite=None + Partitioned works safely inside HTTPS preview iframes
  // and protects tokens from JavaScript access (XSS).
  return `${name}=${encodeURIComponent(value)}; Path=${path}; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=None; Partitioned`;
}

export function setAuthCookies(_req: Request, res: Response, session: Session): void {
  const now = Date.now();
  const accessMaxAge = Math.max(1, Math.floor((session.accessExpiresAt - now) / 1000));
  const refreshMaxAge = Math.max(1, Math.floor((session.absoluteExpiresAt - now) / 1000));
  res.setHeader('Set-Cookie', [
    serializeCookie(ACCESS_COOKIE_NAME, session.token, { maxAgeSeconds: accessMaxAge, path: '/' }),
    serializeCookie(REFRESH_COOKIE_NAME, session.refreshToken, { maxAgeSeconds: refreshMaxAge, path: '/api/auth' }),
  ]);
}

export function clearAuthCookies(res: Response): void {
  res.setHeader('Set-Cookie', [
    serializeCookie(ACCESS_COOKIE_NAME, '', { maxAgeSeconds: 0, path: '/' }),
    serializeCookie(REFRESH_COOKIE_NAME, '', { maxAgeSeconds: 0, path: '/api/auth' }),
  ]);
}

export type SessionCheckResult =
  | { status: 'valid'; session: Session }
  | { status: 'access_expired'; session: Session }
  | { status: 'idle_expired' }
  | { status: 'absolute_expired' }
  | { status: 'not_found' };

export function checkSessionStatus(token: string, options?: { touch?: boolean }): SessionCheckResult {
  if (!token) return { status: 'not_found' };
  if (!sessions.has(token)) {
    syncSessionsFromDb();
  }
  const session = sessions.get(token);
  if (!session) return { status: 'not_found' };

  const now = Date.now();
  if (now > session.absoluteExpiresAt) {
    removeSessionFromMaps(session);
    saveSessionsToDb();
    return { status: 'absolute_expired' };
  }

  // Enforce dynamic admin/staff idle timeout (supports live env config overrides)
  const effectiveIdleTimeoutMs =
    session.role === 'customer' ? session.idleTimeoutMs : Math.min(session.idleTimeoutMs, getAdminIdleTimeoutMs());

  if (now - session.lastActivityAt > effectiveIdleTimeoutMs) {
    removeSessionFromMaps(session);
    saveSessionsToDb();
    return { status: 'idle_expired' };
  }

  if (now > session.accessExpiresAt) {
    return { status: 'access_expired', session };
  }

  if (options?.touch !== false) {
    const prevActivity = session.lastActivityAt;
    session.lastActivityAt = now;
    if (now - prevActivity >= LAST_ACTIVITY_PERSIST_THROTTLE_MS) {
      saveSessionsToDb();
    }
  }

  return { status: 'valid', session };
}

export function getSession(token: string): Session | null {
  const result = checkSessionStatus(token);
  return result.status === 'valid' ? result.session : null;
}

export function revokeSessionFamily(familyId: string) {
  syncSessionsFromDb();
  let removed = false;
  for (const session of Array.from(sessions.values())) {
    if (session.familyId === familyId) {
      removeSessionFromMaps(session);
      removed = true;
    }
  }
  for (const [prevRef, fam] of Array.from(previousRefreshToFamily.entries())) {
    if (fam === familyId) {
      previousRefreshToFamily.delete(prevRef);
    }
  }
  if (removed) saveSessionsToDb();
}

export function rotateSessionByRefreshToken(
  refreshToken: string
):
  | { ok: true; session: Session; user: User }
  | { ok: false; code: 'INVALID_REFRESH' | 'REFRESH_REUSE_DETECTED' | 'IDLE_TIMEOUT' | 'ABSOLUTE_TIMEOUT' | 'ACCOUNT_DEACTIVATED' } {
  if (!refreshToken) return { ok: false, code: 'INVALID_REFRESH' };
  syncSessionsFromDb();

  // Detect replay of an already-rotated refresh token -> revoke whole family!
  const reusedFamilyId = previousRefreshToFamily.get(refreshToken);
  if (reusedFamilyId) {
    revokeSessionFamily(reusedFamilyId);
    return { ok: false, code: 'REFRESH_REUSE_DETECTED' };
  }

  const currentAccessToken = sessionsByRefresh.get(refreshToken);
  if (!currentAccessToken) {
    return { ok: false, code: 'INVALID_REFRESH' };
  }
  const existing = sessions.get(currentAccessToken);
  if (!existing) {
    sessionsByRefresh.delete(refreshToken);
    return { ok: false, code: 'INVALID_REFRESH' };
  }

  const now = Date.now();
  if (now > existing.absoluteExpiresAt) {
    removeSessionFromMaps(existing);
    saveSessionsToDb();
    return { ok: false, code: 'ABSOLUTE_TIMEOUT' };
  }

  const effectiveIdleTimeoutMs =
    existing.role === 'customer' ? existing.idleTimeoutMs : Math.min(existing.idleTimeoutMs, getAdminIdleTimeoutMs());
  if (now - existing.lastActivityAt > effectiveIdleTimeoutMs) {
    removeSessionFromMaps(existing);
    saveSessionsToDb();
    return { ok: false, code: 'IDLE_TIMEOUT' };
  }

  const user = db.getData().users.find((u) => u.id === existing.userId);
  if (!user || user.active === false) {
    if (user) revokeAllSessionsForUser(user.id);
    else {
      removeSessionFromMaps(existing);
      saveSessionsToDb();
    }
    return { ok: false, code: 'ACCOUNT_DEACTIVATED' };
  }

  // Rotate BOTH access token and refresh token while preserving absoluteExpiresAt & familyId
  removeSessionFromMaps(existing);
  const rotated: Session = {
    ...existing,
    token: 'db_sess_' + crypto.randomBytes(32).toString('hex'),
    previousRefreshToken: existing.refreshToken,
    refreshToken: 'db_ref_' + crypto.randomBytes(32).toString('hex'),
    lastActivityAt: now,
    accessExpiresAt: Math.min(now + ACCESS_TOKEN_TTL_MS, existing.absoluteExpiresAt),
  };
  indexSession(rotated);
  saveSessionsToDb();

  return { ok: true, session: rotated, user };
}

/**
 * Helper for tests & admin diagnostics: allows checking idle expiry metadata for current session
 */
export function getSessionMeta(session: Session) {
  return {
    createdAt: session.createdAt,
    lastActivityAt: session.lastActivityAt,
    accessExpiresAt: session.accessExpiresAt,
    idleTimeoutMs: session.role === 'customer' ? session.idleTimeoutMs : Math.min(session.idleTimeoutMs, getAdminIdleTimeoutMs()),
    absoluteExpiresAt: session.absoluteExpiresAt,
  };
}

export function revokeSession(token: string) {
  syncSessionsFromDb();
  const s = sessions.get(token);
  if (s) {
    removeSessionFromMaps(s);
    saveSessionsToDb();
  }
}

export function revokeSessionByRefreshToken(refreshToken: string) {
  if (!refreshToken) return;
  syncSessionsFromDb();
  const accessToken = sessionsByRefresh.get(refreshToken);
  if (accessToken) {
    revokeSession(accessToken);
  }
}

export function revokeAllSessionsForUser(userId: string) {
  syncSessionsFromDb();
  let removed = false;
  for (const session of Array.from(sessions.values())) {
    if (session.userId === userId) {
      removeSessionFromMaps(session);
      removed = true;
    }
  }
  const data = db.getData();
  if (Array.isArray(data.sessions)) {
    const before = data.sessions.length;
    data.sessions = data.sessions.filter((s: Session) => s.userId !== userId);
    if (data.sessions.length !== before) {
      removed = true;
    }
  }
  if (removed) {
    saveSessionsToDb();
  }
}

export interface AuthenticatedRequest extends Request {
  user?: User;
  sessionToken?: string;
  session?: Session;
}

/**
 * Extract access token from HttpOnly cookie first, then Authorization header fallback.
 */
export function extractToken(req: Request): string | null {
  const cookies = parseCookies(req);
  if (cookies[ACCESS_COOKIE_NAME]) {
    return cookies[ACCESS_COOKIE_NAME].trim();
  }
  const authHeader = req.headers.authorization || (req.headers['x-auth-token'] as string);
  if (!authHeader) return null;
  if (authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  return authHeader.trim();
}

export function extractRefreshToken(req: Request): string | null {
  const cookies = parseCookies(req);
  return cookies[REFRESH_COOKIE_NAME] ? cookies[REFRESH_COOKIE_NAME].trim() : null;
}

const CSRF_EXEMPT_PATHS = new Set([
  '/api/payment/success',
  '/api/payment/fail',
  '/api/payment/cancel',
  '/api/payment/ipn',
]);

/**
 * CSRF protection for cookie-authenticated state-changing requests.
 * Rejects cross-origin browser requests and requires same-origin Origin/Referer or X-Requested-With.
 */
export function csrfProtectionMiddleware(req: Request, res: Response, next: NextFunction) {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return next();
  }
  const cleanPath = (req.originalUrl || req.url || '').split('?')[0];
  if (CSRF_EXEMPT_PATHS.has(cleanPath)) {
    return next();
  }

  const cookies = parseCookies(req);
  const hasAuthCookie = Boolean(cookies[ACCESS_COOKIE_NAME] || cookies[REFRESH_COOKIE_NAME]);
  if (!hasAuthCookie) {
    return next();
  }

  const expectedHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
    .split(',')[0]
    .trim()
    .toLowerCase();

  const origin = String(req.headers.origin || '').trim();
  if (origin) {
    try {
      const originHost = new URL(origin).host.toLowerCase();
      if (expectedHost && originHost !== expectedHost) {
        return res.status(403).json({
          error: 'Cross-origin request blocked.',
          code: 'CSRF_ORIGIN_MISMATCH',
        });
      }
      return next();
    } catch {
      return res.status(403).json({
        error: 'Invalid request origin.',
        code: 'CSRF_ORIGIN_INVALID',
      });
    }
  }

  const referer = String(req.headers.referer || '').trim();
  if (referer) {
    try {
      const refHost = new URL(referer).host.toLowerCase();
      if (expectedHost && refHost !== expectedHost) {
        return res.status(403).json({
          error: 'Cross-origin referer blocked.',
          code: 'CSRF_ORIGIN_MISMATCH',
        });
      }
      return next();
    } catch {
      return res.status(403).json({
        error: 'Invalid request referer.',
        code: 'CSRF_ORIGIN_INVALID',
      });
    }
  }

  // If neither Origin nor Referer is present, require the non-simple custom header
  const xrw = String(req.headers['x-requested-with'] || '').trim().toLowerCase();
  if (xrw === 'xmlhttprequest' || xrw === 'fetch') {
    return next();
  }

  return res.status(403).json({
    error: 'Missing CSRF verification header.',
    code: 'CSRF_HEADER_REQUIRED',
  });
}

/**
 * Middleware: Verify user is authenticated, within idle/absolute timeouts, and account is active
 */
export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const token = extractToken(req);
  if (!token) {
    // Check if an HttpOnly refresh cookie exists so the client knows to call /api/auth/refresh
    if (extractRefreshToken(req)) {
      return res.status(401).json({
        error: 'Access token expired. Please refresh your session.',
        code: 'ACCESS_TOKEN_EXPIRED',
      });
    }
    return res.status(401).json({ error: 'Authentication required: missing token', code: 'AUTH_REQUIRED' });
  }

  const status = checkSessionStatus(token);
  if (status.status === 'access_expired') {
    return res.status(401).json({
      error: 'Access token expired. Please refresh your session.',
      code: 'ACCESS_TOKEN_EXPIRED',
    });
  }
  if (status.status === 'idle_expired') {
    clearAuthCookies(res);
    return res.status(401).json({
      error: 'Your session expired due to inactivity. Please sign in again.',
      code: 'IDLE_TIMEOUT',
    });
  }
  if (status.status === 'absolute_expired') {
    clearAuthCookies(res);
    return res.status(401).json({
      error: 'Your session has reached its maximum duration. Please sign in again.',
      code: 'ABSOLUTE_TIMEOUT',
    });
  }
  if (status.status !== 'valid') {
    return res.status(401).json({ error: 'Authentication required: invalid or expired session', code: 'SESSION_INVALID' });
  }

  const session = status.session;
  const user = db.getData().users.find(u => u.id === session.userId);
  if (!user) {
    revokeSession(token);
    clearAuthCookies(res);
    return res.status(401).json({ error: 'User account not found', code: 'USER_NOT_FOUND' });
  }

  if (user.active === false) {
    revokeAllSessionsForUser(user.id);
    clearAuthCookies(res);
    return res.status(401).json({
      error: 'Account has been deactivated. Please contact the administrator.',
      code: 'ACCOUNT_DEACTIVATED'
    });
  }

  req.user = user;
  req.sessionToken = token;
  req.session = session;

  // Enforce mandatory password change for staff accounts before accessing operational endpoints
  if (user.role === 'staff' && user.mustChangePassword === true) {
    const cleanUrl = (req.originalUrl || req.url || '').split('?')[0];
    const allowedWhilePasswordChangeRequired =
      cleanUrl === '/api/auth/me' ||
      cleanUrl === '/api/auth/password' ||
      cleanUrl === '/api/auth/logout' ||
      cleanUrl === '/api/auth/refresh' ||
      cleanUrl === '/api/auth/verify-staff' ||
      cleanUrl.startsWith('/api/auth/mfa/');
    if (!allowedWhilePasswordChangeRequired) {
      return res.status(403).json({
        error: 'Password change required before accessing the staff portal.',
        code: 'PASSWORD_CHANGE_REQUIRED'
      });
    }
  }

  next();
}

/**
 * Middleware: Verify user role is either Admin or Staff/Tailor Master
 */
export function requireStaffOrAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  requireAuth(req, res, () => {
    if (!req.user || (req.user.role !== 'admin' && req.user.role !== 'staff')) {
      return res.status(403).json({
        error: 'Access denied: Atelier Shop Master or Workshop Staff authorization required.',
        code: 'SHOP_ACCESS_REQUIRED'
      });
    }
    next();
  });
}

/**
 * Middleware: Verify strictly Admin role (e.g. for staff management and shop settings)
 */
export function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  requireAuth(req, res, () => {
    if (!req.user || req.user.role !== 'admin') {
      return res.status(403).json({
        error: 'Access denied: Shop Master Administrator privileges required. Workshop staff cannot modify this resource.',
        code: 'ADMIN_ONLY'
      });
    }
    next();
  });
}

/**
 * Middleware: Require Customer role
 */
export function requireCustomer(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  requireAuth(req, res, () => {
    if (!req.user || req.user.role !== 'customer') {
      return res.status(403).json({
        error: 'Access denied: Customer account required.',
        code: 'CUSTOMER_ACCESS_REQUIRED'
      });
    }
    next();
  });
}

/**
 * Middleware: Optional authentication
 * If a valid token is provided, populates req.user. If not, proceeds as guest without error.
 */
export function optionalAuth(req: AuthenticatedRequest, _res: Response, next: NextFunction) {
  const token = extractToken(req);
  if (!token) {
    return next();
  }

  const session = getSession(token);
  if (session) {
    const user = db.getData().users.find(u => u.id === session.userId);
    if (user && user.active !== false) {
      req.user = user;
      req.sessionToken = token;
      req.session = session;
    }
  }
  next();
}
