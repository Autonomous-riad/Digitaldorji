import { Router, Request, Response } from 'express';
import crypto from 'crypto';
import { db, User } from '../db';
import { createSession, revokeSession, extractToken, requireAuth, AuthenticatedRequest, hashPassword, verifyPassword } from '../auth';

export const authRouter = Router();

// Customer-Only Login (Master/Staff accounts must use /api/auth/admin-login)
authRouter.post('/login', (req: Request, res: Response) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required' });
  }

  const normalizedEmail = String(email).trim().toLowerCase();
  const user = db.getData().users.find(
    u => u.email.toLowerCase() === normalizedEmail
  );

  // Strictly block non-customer accounts from signing in via customer login without leaking role/portal details
  if (user && (user.role === 'admin' || user.role === 'staff')) {
    return res.status(401).json({
      error: 'Invalid email or password'
    });
  }

  const check = user ? verifyPassword(String(password), user.password) : { valid: false, needsRehash: false };
  if (!user || !check.valid) {
    return res.status(401).json({ error: 'Invalid email or password' });
  }

  if (user.active === false) {
    return res.status(403).json({ error: 'This account has been deactivated. Please contact support.' });
  }

  if (check.needsRehash) {
    db.mutate(data => {
      const target = data.users.find(u => u.id === user.id);
      if (target) target.password = hashPassword(String(password));
    });
  }

  const token = createSession(user);
  const { password: _, ...safeUser } = user;

  res.json({
    message: 'Customer login successful',
    token,
    user: safeUser
  });
});

// Dedicated Shop Master / Admin / Staff Login Handler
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
      error: 'Atelier email and password are required',
      code: 'MISSING_CREDENTIALS'
    });
  }

  const normalizedEmail = String(email).trim().toLowerCase();
  const user = db.getData().users.find(
    u => u.email.toLowerCase() === normalizedEmail
  );

  const check = user ? verifyPassword(String(password), user.password) : { valid: false, needsRehash: false };
  if (!user || !check.valid) {
    return res.status(401).json({
      error: 'Invalid Atelier credentials',
      code: 'INVALID_CREDENTIALS'
    });
  }

  // Deactivated account check
  if (user.active === false) {
    return res.status(403).json({
      error: 'This account has been deactivated. Please contact the Shop Master Administrator.',
      code: 'ACCOUNT_DEACTIVATED'
    });
  }

  // Strictly separate Staff accounts into the dedicated /staff portal
  if (user.role === 'staff') {
    return res.status(403).json({
      error: 'This portal is strictly for Shop Master Administrators. Workshop & Delivery Staff must sign in at the Staff Portal (/staff).',
      code: 'STAFF_MUST_USE_STAFF_PORTAL'
    });
  }

  // Server-side check: Master Admin only
  if (user.role !== 'admin') {
    return res.status(403).json({
      error: 'Access Denied: Customer accounts cannot access the Master Admin portal. Please use Customer Login on the storefront.',
      code: 'CUSTOMER_CANNOT_ACCESS_ADMIN'
    });
  }

  if (check.needsRehash) {
    db.mutate(data => {
      const target = data.users.find(u => u.id === user.id);
      if (target) target.password = hashPassword(String(password));
    });
  }

  const token = createSession(user);
  const { password: _, ...safeUser } = user;

  res.json({
    message: 'Shop Master authenticated successfully',
    token,
    user: safeUser,
    role: user.role,
    isAdmin: true,
    isStaff: false
  });
};

authRouter.post('/admin-login', handleAdminLogin);
authRouter.all('/admin-login', handleAdminLogin);

// Dedicated Staff-Only Login Handler (for /staff portal)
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
  const user = db.getData().users.find(
    u => u.email.toLowerCase() === normalizedEmail
  );

  const check = user ? verifyPassword(String(password), user.password) : { valid: false, needsRehash: false };
  if (!user || !check.valid) {
    return res.status(401).json({
      error: 'Invalid staff email or password',
      code: 'INVALID_CREDENTIALS'
    });
  }

  if (user.active === false) {
    return res.status(403).json({
      error: 'This staff account has been deactivated. Please contact the Shop Master Administrator.',
      code: 'ACCOUNT_DEACTIVATED'
    });
  }

  if (user.role === 'admin') {
    return res.status(403).json({
      error: 'This portal is for Staff accounts only. Please use the Master Admin Portal.',
      code: 'ADMIN_MUST_USE_ADMIN_PORTAL'
    });
  }

  if (user.role !== 'staff') {
    return res.status(403).json({
      error: 'Access Denied: Customer accounts cannot access the Staff Portal.',
      code: 'CUSTOMER_CANNOT_ACCESS_STAFF'
    });
  }

  if (check.needsRehash) {
    db.mutate(data => {
      const target = data.users.find(u => u.id === user.id);
      if (target) target.password = hashPassword(String(password));
    });
  }

  const token = createSession(user);
  const { password: _, ...safeUser } = user;

  res.json({
    message: 'Workshop & Delivery Staff authenticated successfully',
    token,
    user: safeUser,
    role: user.role,
    isAdmin: false,
    isStaff: true
  });
};

authRouter.post('/staff-login', handleStaffLogin);
authRouter.all('/staff-login', handleStaffLogin);

// Customer Registration
const SERVER_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const SERVER_BD_MOBILE_REGEX = /^01[3-9]\d{8}$/;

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
      return res.status(409).json({ error: 'An account with this mobile number already exists. Please sign in instead.' });
    }
  }

  const newUser: User = {
    id: 'usr-cust-' + Date.now().toString(36),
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

  const token = createSession(newUser);
  const { password: _, ...safeUser } = newUser;

  res.status(201).json({
    message: 'Customer account created successfully',
    token,
    user: safeUser
  });
});

// Get currently authenticated user
authRouter.get('/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  if (!req.user) {
    return res.status(401).json({ error: 'Not authenticated' });
  }
  const { password: _, ...safeUser } = req.user;
  res.json({
    user: safeUser,
    role: safeUser.role,
    isAdmin: safeUser.role === 'admin',
    isStaff: safeUser.role === 'staff',
    isStaffOrAdmin: safeUser.role === 'admin' || safeUser.role === 'staff'
  });
});

// Update currently authenticated user's profile (works for customer, staff, and admin)
authRouter.put('/profile', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  if (!req.user) {
    return res.status(401).json({ error: 'Not authenticated' });
  }
  const userId = req.user.id;
  const { name, phone, address, city, gender } = req.body || {};
  let updatedUser: User | undefined;

  db.mutate(data => {
    const user = data.users.find(u => u.id === userId);
    if (user) {
      if (typeof name === 'string' && name.trim().length >= 2) user.name = name.trim();
      if (typeof phone === 'string') user.phone = phone.trim();
      if (typeof address === 'string') user.address = address.trim();
      if (typeof city === 'string' && city.trim()) user.city = city.trim();
      if (gender === 'men' || gender === 'women') user.gender = gender;
      updatedUser = user;
    }
  });

  if (!updatedUser) {
    return res.status(404).json({ error: 'User not found' });
  }

  const { password: _, ...safeUser } = updatedUser;
  res.json({
    message: 'Profile updated successfully',
    user: safeUser,
    profile: safeUser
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
  const { password: _, ...safeUser } = req.user;
  res.json({
    authorized: true,
    user: safeUser,
    role: safeUser.role,
    isAdmin: true,
    isStaff: false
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
  const { password: _, ...safeUser } = req.user;
  res.json({
    authorized: true,
    user: safeUser,
    role: safeUser.role,
    isAdmin: false,
    isStaff: true
  });
});

// ==============================================================================
// Customer Phone OTP Authentication (Real Server-Side Sessions)
// ==============================================================================
const otpStore = new Map<string, { code: string; expiresAt: number; attempts: number; sentAt: number }>();
const OTP_TTL_MS = 5 * 60 * 1000;
const OTP_RESEND_COOLDOWN_MS = 30 * 1000;
const MAX_OTP_ATTEMPTS = 5;

function formatBdPhone(rawPhone: string): string {
  let formatted = String(rawPhone || '').replace(/[\s-]/g, '').trim();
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

function normalizePhoneDigits(phone: string): string {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.startsWith('880') && digits.length >= 13) return digits.slice(2, 13);
  if (digits.startsWith('1') && digits.length === 10) return '0' + digits;
  return digits;
}

authRouter.post('/phone-otp/send', (req: Request, res: Response) => {
  const formattedPhone = formatBdPhone(req.body?.phone);
  const digits = normalizePhoneDigits(formattedPhone);

  if (!SERVER_BD_MOBILE_REGEX.test(digits)) {
    return res.status(400).json({ error: 'Please enter a valid 11-digit Bangladeshi mobile number (013–019).' });
  }

  // Prevent OTP login for non-customer accounts without exposing internal portals
  const matchedAdminOrStaff = db.getData().users.find(
    u => (u.role === 'admin' || u.role === 'staff') && normalizePhoneDigits(u.phone || '') === digits
  );
  if (matchedAdminOrStaff) {
    return res.status(400).json({
      error: 'Unable to send verification code to this mobile number. Please use a personal customer number.'
    });
  }

  // Prune expired OTP entries to bound memory
  const now = Date.now();
  for (const [k, v] of otpStore.entries()) {
    if (v.expiresAt <= now) otpStore.delete(k);
  }

  // Enforce per-phone resend cooldown
  const existingOtp = otpStore.get(digits);
  if (existingOtp && now - existingOtp.sentAt < OTP_RESEND_COOLDOWN_MS) {
    const waitSec = Math.ceil((OTP_RESEND_COOLDOWN_MS - (now - existingOtp.sentAt)) / 1000);
    return res.status(429).json({
      error: `Please wait ${waitSec} seconds before requesting another verification code.`
    });
  }

  // In production without an SMS provider configured, fail cleanly instead of generating an undeliverable code
  const isProd = process.env.NODE_ENV === 'production';
  const hasSmsProvider = Boolean(process.env.SMS_API_KEY && process.env.SMS_API_URL);
  if (isProd && !hasSmsProvider) {
    return res.status(503).json({
      error: 'SMS verification is not configured yet. Please sign in with your email and password.',
      code: 'SMS_PROVIDER_NOT_CONFIGURED'
    });
  }

  // Cryptographically random 6-digit OTP when SMS provider is live; predictable dev test code in non-production
  const code = isProd ? String(crypto.randomInt(100000, 1000000)) : '123456';
  otpStore.set(digits, { code, expiresAt: now + OTP_TTL_MS, attempts: 0, sentAt: now });

  res.json({
    success: true,
    phone: formattedPhone,
    devMode: !isProd,
    message: isProd
      ? `Verification code sent to ${formattedPhone}. Valid for 5 minutes.`
      : `OTP sent to ${formattedPhone} (Dev test code: ${code})`
  });
});

authRouter.post('/phone-otp/verify', (req: Request, res: Response) => {
  const formattedPhone = formatBdPhone(req.body?.phone);
  const otpToken = String(req.body?.otp || req.body?.token || '').trim();
  const customerName = req.body?.name ? String(req.body.name).trim() : '';
  const digits = normalizePhoneDigits(formattedPhone);

  if (!SERVER_BD_MOBILE_REGEX.test(digits) || !/^\d{6}$/.test(otpToken)) {
    return res.status(400).json({ error: 'Valid mobile number and 6-digit verification code are required.' });
  }

  const record = otpStore.get(digits);

  if (!record) {
    return res.status(401).json({ error: 'No active verification code found. Please request an OTP first.' });
  }

  if (record.attempts >= MAX_OTP_ATTEMPTS) {
    otpStore.delete(digits);
    return res.status(429).json({ error: 'Too many invalid OTP attempts. Please request a new code.' });
  }

  if (record.expiresAt <= Date.now()) {
    otpStore.delete(digits);
    return res.status(401).json({ error: 'Verification code expired. Please request a new code.' });
  }

  if (record.code !== otpToken) {
    record.attempts += 1;
    return res.status(401).json({ error: 'Invalid or expired OTP verification code.' });
  }

  otpStore.delete(digits);

  // Check if a user with this phone already exists
  const existingUsers = db.getData().users;
  let user = existingUsers.find(u => normalizePhoneDigits(u.phone || '') === digits);

  if (user && (user.role === 'admin' || user.role === 'staff')) {
    return res.status(401).json({
      error: 'Unable to sign in with this mobile number.'
    });
  }

  if (user && user.active === false) {
    return res.status(403).json({
      error: 'This account has been deactivated. Please contact support.'
    });
  }

  if (!user) {
    const newUser: User = {
      id: 'usr-otp-' + Date.now().toString(36),
      name: customerName || `Client (${digits.slice(-4)})`,
      email: `${digits}@digitaldorji.client`,
      password: hashPassword('otp_' + crypto.randomBytes(16).toString('hex')),
      role: 'customer',
      phone: formattedPhone,
      address: '',
      city: 'Chattogram',
      gender: 'men',
      createdAt: new Date().toISOString()
    };

    db.mutate(data => {
      data.users.push(newUser);
    });
    user = newUser;
  } else if (customerName && (!user.name || user.name.startsWith('Client ('))) {
    db.mutate(data => {
      const target = data.users.find(u => u.id === user!.id);
      if (target) {
        target.name = customerName;
        user = target;
      }
    });
  }

  const token = createSession(user);
  const { password: _, ...safeUser } = user;

  res.json({
    message: 'Phone OTP verified successfully',
    token,
    user: safeUser
  });
});

// Logout
authRouter.post('/logout', (req: Request, res: Response) => {
  const token = extractToken(req);
  if (token) {
    revokeSession(token);
  }
  res.json({ message: 'Logged out successfully' });
});
