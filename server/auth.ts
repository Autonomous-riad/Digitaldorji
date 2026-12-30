import { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import { db, User } from './db';

export interface Session {
  token: string;
  userId: string;
  role: 'admin' | 'staff' | 'customer';
  createdAt: number;
  expiresAt: number;
}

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

// In-memory active sessions store backed by persistent JSON database
const sessions = new Map<string, Session>();

// 7 days expiration in milliseconds
const SESSION_TTL = 7 * 24 * 60 * 60 * 1000;

function syncSessionsFromDb() {
  try {
    const data = db.getData();
    if (Array.isArray(data.sessions)) {
      const now = Date.now();
      for (const s of data.sessions) {
        if (s && s.token && s.expiresAt > now && !sessions.has(s.token)) {
          sessions.set(s.token, s);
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
    data.sessions = Array.from(sessions.values()).filter((s) => s.expiresAt > now);
    db.save();
  } catch {
    // ignore write error
  }
}

// Hydrate active sessions from persistent DB on server boot
syncSessionsFromDb();

export function createSession(user: User): string {
  syncSessionsFromDb();
  const token = 'db_sess_' + crypto.randomBytes(32).toString('hex');
  const session: Session = {
    token,
    userId: user.id,
    role: user.role,
    createdAt: Date.now(),
    expiresAt: Date.now() + SESSION_TTL
  };
  sessions.set(token, session);
  saveSessionsToDb();
  return token;
}

export function getSession(token: string): Session | null {
  if (!token) return null;
  if (!sessions.has(token)) {
    syncSessionsFromDb();
  }
  const session = sessions.get(token);
  if (!session) return null;
  if (Date.now() > session.expiresAt) {
    sessions.delete(token);
    saveSessionsToDb();
    return null;
  }
  return session;
}

export function revokeSession(token: string) {
  syncSessionsFromDb();
  sessions.delete(token);
  saveSessionsToDb();
}

export function revokeAllSessionsForUser(userId: string) {
  syncSessionsFromDb();
  let removed = false;
  for (const [token, session] of sessions.entries()) {
    if (session.userId === userId) {
      sessions.delete(token);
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
}

// Extract bearer token from Authorization header or custom header
export function extractToken(req: Request): string | null {
  const authHeader = req.headers.authorization || (req.headers['x-auth-token'] as string);
  if (!authHeader) return null;
  if (authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  return authHeader.trim();
}

/**
 * Middleware: Verify user is authenticated and account is active
 */
export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const token = extractToken(req);
  if (!token) {
    return res.status(401).json({ error: 'Authentication required: missing token' });
  }

  const session = getSession(token);
  if (!session) {
    return res.status(401).json({ error: 'Authentication required: invalid or expired session' });
  }

  const user = db.getData().users.find(u => u.id === session.userId);
  if (!user) {
    revokeSession(token);
    return res.status(401).json({ error: 'User account not found' });
  }

  if (user.active === false) {
    revokeAllSessionsForUser(user.id);
    return res.status(401).json({
      error: 'Account has been deactivated. Please contact the administrator.',
      code: 'ACCOUNT_DEACTIVATED'
    });
  }

  req.user = user;
  req.sessionToken = token;

  // Enforce mandatory password change for staff accounts before accessing operational endpoints
  if (user.role === 'staff' && user.mustChangePassword === true) {
    const cleanUrl = (req.originalUrl || req.url || '').split('?')[0];
    const allowedWhilePasswordChangeRequired =
      cleanUrl === '/api/auth/me' ||
      cleanUrl === '/api/auth/password' ||
      cleanUrl === '/api/auth/logout' ||
      cleanUrl === '/api/auth/verify-staff';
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
 * Customers attempting to access Workshop/Admin endpoints will receive 403 Forbidden.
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
 * Staff or Customers attempting access receive 403 Forbidden.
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
    }
  }
  next();
}
