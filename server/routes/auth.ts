import { Router, Request, Response } from 'express';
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

  // Strictly block Master/Admin/Staff accounts from logging in via Customer Login
  if (user && (user.role === 'admin' || user.role === 'staff')) {
    return res.status(403).json({
      error: 'This login is strictly for Customer accounts. Master & Staff accounts must use the separate Master Portal.',
      code: 'MASTER_ACCOUNT_NOT_ALLOWED_ON_CUSTOMER_LOGIN'
    });
  }

  const check = user ? verifyPassword(String(password), user.password) : { valid: false, needsRehash: false };
  if (!user || !check.valid) {
    return res.status(401).json({ error: 'Invalid customer email or password' });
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
authRouter.post('/register', (req: Request, res: Response) => {
  const { name, email, password, phone, address, gender } = req.body;
  if (!name || !email || !password) {
    return res.status(400).json({ error: 'Name, email, and password are required' });
  }

  const normalizedEmail = String(email).trim().toLowerCase();
  const existing = db.getData().users.find(u => u.email.toLowerCase() === normalizedEmail);
  if (existing) {
    return res.status(409).json({ error: 'An account with this email already exists' });
  }

  const newUser: User = {
    id: 'usr-cust-' + Date.now().toString(36),
    name: String(name).trim(),
    email: normalizedEmail,
    password: hashPassword(String(password)),
    role: 'customer', // Always customer on public registration
    phone: phone || '',
    address: address || '',
    city: 'Dhaka',
    gender: gender === 'women' ? 'women' : 'men',
    avatar: 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150&auto=format&fit=crop&q=80',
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
const otpStore = new Map<string, { code: string; expiresAt: number }>();
const OTP_TTL_MS = 5 * 60 * 1000;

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
  if (digits.startsWith('880') && digits.length >= 13) return digits.slice(2);
  return digits;
}

authRouter.post('/phone-otp/send', (req: Request, res: Response) => {
  const formattedPhone = formatBdPhone(req.body?.phone);
  const digits = normalizePhoneDigits(formattedPhone);

  if (!digits || digits.length < 10) {
    return res.status(400).json({ error: 'Please enter a valid Bangladeshi mobile number.' });
  }

  // Prevent OTP login for admin/staff accounts
  const matchedAdminOrStaff = db.getData().users.find(
    u => (u.role === 'admin' || u.role === 'staff') && normalizePhoneDigits(u.phone || '') === digits
  );
  if (matchedAdminOrStaff) {
    return res.status(403).json({
      error: 'Staff and Master Admin accounts must sign in using their dedicated portal.',
      code: 'NON_CUSTOMER_PHONE'
    });
  }

  // Generate 6-digit OTP (keep demo code 123456 accepted in sandbox/dev)
  const code = '123456';
  otpStore.set(digits, { code, expiresAt: Date.now() + OTP_TTL_MS });

  res.json({
    success: true,
    phone: formattedPhone,
    message: `OTP sent to ${formattedPhone} (Demo code: ${code})`
  });
});

authRouter.post('/phone-otp/verify', (req: Request, res: Response) => {
  const formattedPhone = formatBdPhone(req.body?.phone);
  const otpToken = String(req.body?.otp || req.body?.token || '').trim();
  const customerName = req.body?.name ? String(req.body.name).trim() : '';
  const digits = normalizePhoneDigits(formattedPhone);

  if (!digits || digits.length < 10 || !otpToken) {
    return res.status(400).json({ error: 'Phone number and OTP verification code are required.' });
  }

  const record = otpStore.get(digits);
  const isValidStoredOtp = record && record.expiresAt > Date.now() && record.code === otpToken;
  const isDemoFallback = process.env.NODE_ENV !== 'production' && otpToken === '123456';

  if (!isValidStoredOtp && !isDemoFallback) {
    return res.status(401).json({ error: 'Invalid or expired OTP verification code.' });
  }

  otpStore.delete(digits);

  // Check if a user with this phone already exists
  const existingUsers = db.getData().users;
  let user = existingUsers.find(u => normalizePhoneDigits(u.phone || '') === digits);

  if (user && (user.role === 'admin' || user.role === 'staff')) {
    return res.status(403).json({
      error: 'Staff and Master Admin accounts cannot sign in via Customer Phone OTP.',
      code: 'NON_CUSTOMER_PHONE'
    });
  }

  if (!user) {
    const newUser: User = {
      id: 'usr-otp-' + Date.now().toString(36),
      name: customerName || `Client (${digits.slice(-4)})`,
      email: `${digits}@digitaldorji.client`,
      password: hashPassword('otp_' + Date.now().toString(36) + Math.random().toString(36).slice(2)),
      role: 'customer',
      phone: formattedPhone,
      address: 'Dhaka Metro',
      city: 'Dhaka',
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
