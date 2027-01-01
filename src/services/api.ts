import { UserProfile, UserRole } from '../types/auth';
import {
  LibraryUsageSummary,
  ProductLibraries,
  ProductLibraryAttribute,
  ProductLibraryCategory,
  ProductLibraryColor,
  ProductLibraryDesignTemplate,
  ProductLibrarySize
} from '../types/productStudio';

const LEGACY_TOKEN_STORAGE_KEY = 'digitaldorji_auth_token_v2';
export const AUTH_SESSION_EXPIRED_EVENT = 'digitaldorji:session-expired';
export const ADMIN_COUNTS_CHANGED_EVENT = 'digitaldorji:admin_counts_changed';

// Immediately purge any legacy localStorage auth token so no credentials ever remain in Web Storage
try {
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.removeItem(LEGACY_TOKEN_STORAGE_KEY);
  }
} catch {
  // ignore storage access errors
}

export function notifyAdminDataChanged() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(ADMIN_COUNTS_CHANGED_EVENT));
  }
}

const AUTH_CREDENTIAL_ENDPOINTS = new Set([
  '/api/auth/login',
  '/api/auth/admin-login',
  '/api/auth/staff-login',
  '/api/auth/mfa/verify-login',
  '/api/auth/staff-setup-password',
  '/api/auth/register',
  '/api/auth/refresh',
  '/api/auth/password-reset/send',
  '/api/auth/password-reset/verify',
  '/api/auth/send-otp',
  '/api/auth/verify-otp',
  '/api/admin/login'
]);

/**
 * Auth tokens are stored exclusively in HttpOnly cookies (never in localStorage).
 * Kept as a safe no-op export for backwards compatibility.
 */
export function getStoredToken(): string | null {
  return null;
}

export function setStoredToken(_token: string | null) {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(LEGACY_TOKEN_STORAGE_KEY);
    }
  } catch {
    // ignore
  }
}

export function notifySessionExpired(reason?: string) {
  setStoredToken(null);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(AUTH_SESSION_EXPIRED_EVENT, { detail: { reason } }));
  }
}

const DEFAULT_REQUEST_TIMEOUT_MS = 15_000;

function isBanglaActive(): boolean {
  try {
    return typeof window !== 'undefined' && window.localStorage.getItem('digitaldorji_lang') === 'bn';
  } catch {
    return false;
  }
}

export function getFriendlyNetworkErrorMessage(status: number, serverMessage?: string): string {
  const bn = isBanglaActive();
  if (status === 408 || status === 504) {
    return bn
      ? 'অনুরোধটি সম্পন্ন হতে বেশি সময় লাগছে — আবার চেষ্টা করুন।'
      : 'Taking longer than usual — tap to retry.';
  }
  if (status === 502 || status === 503) {
    return bn
      ? 'সার্ভার এই মুহূর্তে ব্যস্ত আছে — একটু পরে আবার চেষ্টা করুন।'
      : 'Service is temporarily busy — please tap to retry.';
  }
  if (serverMessage && !/<!doctype|<html|gateway time-?out|sslcommerz_|env\b/i.test(serverMessage)) {
    return serverMessage;
  }
  return bn
    ? 'সংযোগে সমস্যা হয়েছে — অনুগ্রহ করে আবার চেষ্টা করুন।'
    : 'Connection issue — please tap to retry.';
}

/**
 * Drop-in fetch wrapper with AbortController timeout so no storefront/cart request hangs indefinitely.
 */
export async function fetchWithTimeout(
  input: RequestInfo | URL,
  options: RequestInit & { timeoutMs?: number } = {}
): Promise<Response> {
  const { timeoutMs = DEFAULT_REQUEST_TIMEOUT_MS, signal: externalSignal, ...fetchOptions } = options;
  const controller = new AbortController();
  let timedOut = false;
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }
  const timer =
    timeoutMs > 0
      ? setTimeout(() => {
          timedOut = true;
          controller.abort();
        }, timeoutMs)
      : null;

  try {
    const mergedHeaders = new Headers(fetchOptions.headers || {});
    const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : '';
    const isSameOriginApi = urlStr.startsWith('/api/') || urlStr.startsWith('/api?');
    if (isSameOriginApi && !mergedHeaders.has('X-Requested-With')) {
      mergedHeaders.set('X-Requested-With', 'XMLHttpRequest');
    }
    return await fetch(input, {
      ...fetchOptions,
      headers: mergedHeaders,
      credentials: fetchOptions.credentials ?? (isSameOriginApi ? 'include' : undefined),
      signal: controller.signal,
    });
  } catch (err: any) {
    if (timedOut) {
      const timeoutErr = new Error(getFriendlyNetworkErrorMessage(408)) as any;
      timeoutErr.status = 408;
      timeoutErr.code = 'REQUEST_TIMEOUT';
      timeoutErr.isRetryable = true;
      throw timeoutErr;
    }
    if (err?.name === 'AbortError') throw err;
    const netErr = new Error(getFriendlyNetworkErrorMessage(0)) as any;
    netErr.status = 0;
    netErr.code = 'NETWORK_ERROR';
    netErr.isRetryable = true;
    throw netErr;
  } finally {
    if (timer) clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}

let inFlightRefreshPromise: Promise<boolean> | null = null;

async function attemptCookieSessionRefresh(): Promise<boolean> {
  if (!inFlightRefreshPromise) {
    inFlightRefreshPromise = (async () => {
      try {
        const res = await fetchWithTimeout('/api/auth/refresh', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
          credentials: 'include',
          timeoutMs: 10_000,
        });
        return res.ok;
      } catch {
        return false;
      } finally {
        inFlightRefreshPromise = null;
      }
    })();
  }
  return inFlightRefreshPromise;
}

export async function apiRequest<T = any>(
  endpoint: string,
  options: RequestInit & { timeoutMs?: number; _retriedRefresh?: boolean } = {}
): Promise<T> {
  const { _retriedRefresh, ...requestOptions } = options;
  const headers = new Headers(requestOptions.headers || {});

  if (!headers.has('Content-Type') && !(requestOptions.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  if (!headers.has('X-Requested-With')) {
    headers.set('X-Requested-With', 'XMLHttpRequest');
  }

  const response = await fetchWithTimeout(endpoint, {
    ...requestOptions,
    credentials: 'include',
    headers,
  });

  if (!response.ok) {
    let errorMessage = '';
    let errorJson: any = null;
    try {
      const contentType = response.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        errorJson = await response.json();
        const bn = isBanglaActive();
        if (bn && errorJson?.errorBn) errorMessage = errorJson.errorBn;
        else if (errorJson?.error) errorMessage = errorJson.error;
        else if (errorJson?.message) errorMessage = errorJson.message;
      }
    } catch {
      // ignore non-JSON gateway HTML bodies
    }

    const basePath = endpoint.split('?')[0];

    // Seamless rotating refresh when the short-lived HttpOnly access cookie expires
    if (
      response.status === 401 &&
      !_retriedRefresh &&
      !AUTH_CREDENTIAL_ENDPOINTS.has(basePath) &&
      errorJson?.code === 'ACCESS_TOKEN_EXPIRED'
    ) {
      const refreshed = await attemptCookieSessionRefresh();
      if (refreshed) {
        return apiRequest<T>(endpoint, { ...requestOptions, _retriedRefresh: true });
      }
    }

    // ONLY a real 401 drops the signed-in session — never 408/502/503/504/network timeouts
    if (
      response.status === 401 &&
      !AUTH_CREDENTIAL_ENDPOINTS.has(basePath) &&
      basePath !== '/api/auth/me' &&
      (errorJson?.code === 'IDLE_TIMEOUT' ||
        errorJson?.code === 'ABSOLUTE_TIMEOUT' ||
        errorJson?.code === 'ACCOUNT_DEACTIVATED' ||
        errorJson?.code === 'SESSION_INVALID' ||
        errorJson?.code === 'ACCESS_TOKEN_EXPIRED')
    ) {
      notifySessionExpired(errorJson?.code);
    }

    const friendly =
      response.status === 408 ||
      response.status === 502 ||
      response.status === 503 ||
      response.status === 504
        ? getFriendlyNetworkErrorMessage(response.status)
        : errorMessage
          ? getFriendlyNetworkErrorMessage(response.status, errorMessage)
          : `Request failed (${response.status})`;

    const err = new Error(friendly) as any;
    err.status = response.status;
    err.isRetryable = [408, 502, 503, 504].includes(response.status);
    if (errorJson && typeof errorJson === 'object') {
      err.code = errorJson.code;
      err.data = errorJson;
    }
    throw err;
  }

  const payload = await response.json();

  const method = String(requestOptions.method || 'GET').toUpperCase();
  const basePath = endpoint.split('?')[0];
  if (
    method !== 'GET' &&
    method !== 'HEAD' &&
    !AUTH_CREDENTIAL_ENDPOINTS.has(basePath) &&
    (basePath.startsWith('/api/admin/') ||
      basePath.startsWith('/api/payment/') ||
      basePath.startsWith('/api/contact') ||
      basePath.startsWith('/api/alterations') ||
      basePath.startsWith('/api/orders') ||
      basePath.startsWith('/api/ready-made/admin'))
  ) {
    notifyAdminDataChanged();
  }

  return payload;
}

export interface SecurityChallengePayload {
  challengeToken: string;
  questionEn: string;
  questionBn: string;
  expiresAt: number;
}

export interface LoginExtraPayload {
  challengeToken?: string;
  captchaAnswer?: string;
  website?: string;
}

// Authentication API
export const authApi = {
  getChallenge: (scope: 'login' | 'contact' | 'track') =>
    apiRequest<SecurityChallengePayload>(`/api/auth/challenge?scope=${encodeURIComponent(scope)}`),

  login: (identifier: string, password: string, extra?: LoginExtraPayload) =>
    apiRequest<{ user: UserProfile; message: string; session?: any }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier, password, ...(extra || {}) })
    }),

  adminLogin: (email: string, password: string, extra?: LoginExtraPayload) =>
    apiRequest<{
      user?: UserProfile;
      message?: string;
      mfaRequired?: boolean;
      mfaChallengeToken?: string;
      session?: any;
    }>('/api/auth/admin-login', {
      method: 'POST',
      body: JSON.stringify({ email, password, ...(extra || {}) })
    }),

  staffLogin: (email: string, password: string, extra?: LoginExtraPayload) =>
    apiRequest<{
      user?: UserProfile;
      message?: string;
      mfaRequired?: boolean;
      mfaChallengeToken?: string;
      session?: any;
    }>('/api/auth/staff-login', {
      method: 'POST',
      body: JSON.stringify({ email, password, ...(extra || {}) })
    }),

  verifyMfaLogin: (mfaChallengeToken: string, code: string) =>
    apiRequest<{ user: UserProfile; message: string; usedRecoveryCode?: boolean; session?: any }>(
      '/api/auth/mfa/verify-login',
      {
        method: 'POST',
        body: JSON.stringify({ mfaChallengeToken, code })
      }
    ),

  getMfaStatus: () =>
    apiRequest<{
      mfaEnabled: boolean;
      mfaEnrolledAt: string | null;
      remainingRecoveryCodes: number;
    }>('/api/auth/mfa/status'),

  startMfaSetup: () =>
    apiRequest<{
      secret: string;
      formattedSecret: string;
      otpauthUri: string;
      issuer: string;
      accountName: string;
    }>('/api/auth/mfa/setup', { method: 'POST' }),

  verifyMfaSetup: (code: string) =>
    apiRequest<{
      success: boolean;
      message: string;
      mfaEnabled: boolean;
      recoveryCodes: string[];
      user?: UserProfile;
    }>('/api/auth/mfa/verify-setup', {
      method: 'POST',
      body: JSON.stringify({ code })
    }),

  disableMfa: (currentPassword: string, code: string) =>
    apiRequest<{ success: boolean; message: string; mfaEnabled: boolean; user?: UserProfile }>(
      '/api/auth/mfa/disable',
      {
        method: 'POST',
        body: JSON.stringify({ currentPassword, code })
      }
    ),

  completeStaffPasswordSetup: (setupToken: string, newPassword: string) =>
    apiRequest<{ success: boolean; message: string; messageBn?: string }>(
      '/api/auth/staff-setup-password',
      {
        method: 'POST',
        body: JSON.stringify({ setupToken, newPassword })
      }
    ),

  refreshSession: () =>
    apiRequest<{ refreshed: boolean; user: UserProfile; session?: any }>('/api/auth/refresh', {
      method: 'POST'
    }),

  register: (payload: { name: string; email: string; password: string; phone?: string; address?: string; gender?: string }) =>
    apiRequest<{ user: UserProfile; message: string }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),

  getMe: () =>
    apiRequest<{ user: UserProfile; role: UserRole; isAdmin: boolean; isStaff: boolean; isStaffOrAdmin: boolean; session?: any }>('/api/auth/me'),

  updateProfile: (data: { name?: string; email?: string; phone?: string; address?: string; city?: string; gender?: string }) =>
    apiRequest<{ message: string; user: UserProfile; profile: UserProfile }>('/api/auth/profile', {
      method: 'PUT',
      body: JSON.stringify(data)
    }),

  changePassword: (currentPassword: string, newPassword: string) =>
    apiRequest<{ message: string; user?: UserProfile }>('/api/auth/password', {
      method: 'PUT',
      body: JSON.stringify({ currentPassword, newPassword })
    }),

  staffForgotPassword: (email: string) =>
    apiRequest<{ success: boolean; message: string; messageBn?: string }>('/api/auth/staff-forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email })
    }),

  sendPasswordResetOtp: (phone: string) =>
    apiRequest<{ success: boolean; phone?: string; devMode?: boolean; message?: string }>(
      '/api/auth/password-reset/send',
      {
        method: 'POST',
        body: JSON.stringify({ phone }),
      }
    ),

  verifyPasswordResetOtp: (phone: string, otp: string, newPassword: string) =>
    apiRequest<{ success: boolean; message: string }>('/api/auth/password-reset/verify', {
      method: 'POST',
      body: JSON.stringify({ phone, otp, newPassword }),
    }),

  deleteAccount: (payload: { password?: string; confirmText?: string }) =>
    apiRequest<{ success: boolean; message: string }>('/api/auth/account', {
      method: 'DELETE',
      body: JSON.stringify(payload),
    }),

  verifyAdmin: () =>
    apiRequest<{ authorized: boolean; user: UserProfile; role: UserRole; isAdmin: boolean; isStaff: boolean }>('/api/auth/verify-admin'),

  verifyStaff: () =>
    apiRequest<{ authorized: boolean; user: UserProfile; role: UserRole; isAdmin: boolean; isStaff: boolean }>('/api/auth/verify-staff'),

  logout: () =>
    apiRequest('/api/auth/logout', { method: 'POST' }).finally(() => {
      setStoredToken(null);
    })
};

// Public & Universal Orders API (For Guest Checkout and Guest Tracking)
export const ordersApi = {
  placeOrder: (orderData: any) =>
    apiRequest<{ message: string; orderNumber: string; orderId: string; order: any; isGuest: boolean; trackToken?: string }>('/api/orders', {
      method: 'POST',
      body: JSON.stringify(orderData)
    }),

  trackOrder: (
    orderId: string,
    phone?: string,
    trackToken?: string,
    extra?: { challengeToken?: string; captchaAnswer?: string; website?: string }
  ) =>
    apiRequest<{ found: boolean; order: any; trackToken?: string }>('/api/orders/track', {
      method: 'POST',
      body: JSON.stringify({
        orderId,
        ...(phone ? { phone } : {}),
        ...(trackToken ? { trackToken } : {}),
        ...(extra || {}),
      }),
    }),

  cancelTrackedOrder: (orderId: string, phone?: string, reason?: string, trackToken?: string) =>
    apiRequest<{
      success: boolean;
      message: string;
      order: any;
      isReadyMade?: boolean;
      refundRequired?: boolean;
      refundAmount?: number;
    }>('/api/orders/track/cancel', {
      method: 'POST',
      body: JSON.stringify({
        orderId,
        ...(phone ? { phone } : {}),
        ...(trackToken ? { trackToken } : {}),
        reason,
      }),
    }),

  updateOrderStage: (orderId: string, stage: string, note?: string) =>
    apiRequest<{ message: string; order: any; notification?: any }>(`/api/admin/orders/${encodeURIComponent(orderId)}/status`, {
      method: 'PUT',
      body: JSON.stringify({ status: stage, stage, note })
    })
};

// Public Contact / Customer Support Inquiry API
export const contactApi = {
  submitInquiry: (payload: {
    name: string;
    phone: string;
    email?: string;
    subject: string;
    message: string;
    challengeToken?: string;
    captchaAnswer?: string;
    website?: string;
  }) =>
    apiRequest<{ success: boolean; ticketNumber: string; message: string; inquiry: any }>('/api/contact', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  list: () =>
    apiRequest<{
      inquiries: any[];
      counts: {
        total: number;
        new: number;
        in_progress: number;
        replied: number;
        resolved: number;
        closed: number;
      };
    }>('/api/contact'),
  update: (id: string, payload: { status?: string; adminNote?: string }) =>
    apiRequest<{ success: boolean; inquiry: any }>(`/api/contact/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  delete: (id: string) =>
    apiRequest<{ success: boolean; message: string }>(`/api/contact/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
};

// Optional Server-Side Google Routes & Quota API Proxy
export interface PublicMapsQuotaStatus {
  quotaEnabled: boolean;
  globalLimitReached: boolean;
  userLimitReached: boolean;
  fallbackActive: boolean;
  remainingUserChecks: number;
  dateKeyBst: string;
  resetsAtBst: string;
}

export interface AdminMapsQuotaStats {
  dateKeyBst: string;
  resetsAtBst: string;
  quotaEnabled: boolean;
  globalCount: number;
  routeCount: number;
  geocodeCount: number;
  globalLimit: number;
  perUserLimit: number;
  remainingGlobal: number;
  percentUsed: number;
  uniqueUsersToday: number;
  globalLimitReached: boolean;
}

export const mapsApi = {
  computeServerRoute: (
    origin: { lat: number; lng: number },
    destination: { lat: number; lng: number },
    mode?: 'delivery_route' | 'reachability_probe'
  ) =>
    apiRequest<{
      available: boolean;
      fallbackToClientSdk?: boolean;
      quotaExceeded?: boolean;
      quotaReason?: 'GLOBAL_DAILY_LIMIT' | 'USER_DAILY_LIMIT';
      fallbackMode?: 'free_offline';
      remainingUserChecks?: number;
      resetsAtBst?: string;
      noRoute?: boolean;
      cached?: boolean;
      route?: {
        distanceMeters: number;
        distanceKm: number;
        durationSeconds: number;
        durationMinutes: number;
        encodedPolyline: string;
        snappedRoadEnd?: { lat: number; lng: number } | null;
        calculatedAt: string;
        travelMode: 'DRIVING';
      } | null;
    }>('/api/maps/route', {
      method: 'POST',
      body: JSON.stringify({ origin, destination, ...(mode ? { mode } : {}) }),
    }),
  getQuotaStatus: () => apiRequest<PublicMapsQuotaStatus>('/api/maps/quota-status'),
  getAdminQuotaStats: () => apiRequest<AdminMapsQuotaStats>('/api/maps/admin/quota'),
  resetAdminQuota: () =>
    apiRequest<{ success: boolean; stats: AdminMapsQuotaStats }>('/api/maps/admin/quota/reset', {
      method: 'POST',
    }),
};

// Customer API
export const customerApi = {
  getDashboard: () => apiRequest('/api/customer/dashboard'),
  getOrders: () => apiRequest<{ orders: any[] }>('/api/customer/orders'),
  placeOrder: (orderData: any) =>
    apiRequest<{ message: string; order: any }>('/api/customer/orders', {
      method: 'POST',
      body: JSON.stringify(orderData)
    }),
  cancelOrder: (orderId: string, reason?: string) =>
    apiRequest<{
      success: boolean;
      message: string;
      order: any;
      isReadyMade?: boolean;
      refundRequired?: boolean;
      refundAmount?: number;
    }>(`/api/customer/orders/${encodeURIComponent(orderId)}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),
  getMeasurements: () => apiRequest<{ profiles: any[] }>('/api/customer/measurements'),
  saveMeasurement: (profile: any) =>
    apiRequest<{ message: string; profile: any }>('/api/customer/measurements', {
      method: 'POST',
      body: JSON.stringify(profile)
    }),
  updateMeasurement: (id: string, profile: any) =>
    apiRequest<{ message: string; profile: any }>(`/api/customer/measurements/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(profile)
    }),
  deleteMeasurement: (id: string) =>
    apiRequest(`/api/customer/measurements/${id}`, { method: 'DELETE' }),
  getAddresses: () => apiRequest<{ addresses: any[] }>('/api/customer/addresses'),
  addAddress: (address: {
    label: string;
    district: string;
    thana?: string;
    area: string;
    street: string;
    landmark?: string;
    is_default?: boolean;
    lat?: number;
    lng?: number;
    formatted_address?: string;
    pin_quality?: string;
  }) =>
    apiRequest<{ message: string; address: any; addresses: any[] }>('/api/customer/addresses', {
      method: 'POST',
      body: JSON.stringify(address)
    }),
  updateAddress: (
    id: string,
    address: {
      label: string;
      district: string;
      thana?: string;
      area: string;
      street: string;
      landmark?: string;
      is_default?: boolean;
      lat?: number;
      lng?: number;
      formatted_address?: string;
      pin_quality?: string;
    }
  ) =>
    apiRequest<{ message: string; address: any; addresses: any[] }>(`/api/customer/addresses/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(address)
    }),
  setDefaultAddress: (id: string) =>
    apiRequest<{ message: string; addresses: any[] }>(`/api/customer/addresses/${id}/default`, {
      method: 'PUT'
    }),
  deleteAddress: (id: string) =>
    apiRequest<{ message: string; addresses: any[] }>(`/api/customer/addresses/${id}`, {
      method: 'DELETE'
    }),
  getInquiries: () => apiRequest<{ inquiries: any[] }>('/api/customer/inquiries'),
  updateProfile: (
    data: Partial<UserProfile> & {
      password?: string;
      notificationPreferences?: {
        orderUpdatesSms?: boolean;
        orderUpdatesEmail?: boolean;
        promoOffers?: boolean;
      };
    }
  ) =>
    apiRequest<{ message: string; profile: UserProfile }>('/api/customer/profile', {
      method: 'PUT',
      body: JSON.stringify(data)
    })
};

// Admin API
export const adminApi = {
  getDashboard: () => apiRequest('/api/admin/dashboard'),
  getReports: (timeframe?: 'daily' | 'weekly' | 'monthly' | 'lifetime') =>
    apiRequest(`/api/admin/reports${timeframe ? `?timeframe=${encodeURIComponent(timeframe)}` : ''}`),
  addExpense: (data: { title: string; category: string; amount: number; date?: string; notes?: string }) =>
    apiRequest<{ message: string; expense: any; expenses: any[] }>('/api/admin/expenses', {
      method: 'POST',
      body: JSON.stringify(data)
    }),
  updateExpense: (id: string, data: { title: string; category: string; amount: number; date?: string; notes?: string }) =>
    apiRequest<{ message: string; expense: any; expenses: any[] }>(`/api/admin/expenses/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(data)
    }),
  deleteExpense: (id: string) =>
    apiRequest<{ message: string; expenses: any[] }>(`/api/admin/expenses/${encodeURIComponent(id)}`, {
      method: 'DELETE'
    }),
  getOrders: (params?: { stage?: string; status?: string; dateRange?: string; paymentStatus?: string; search?: string; orderType?: string }) => {
    const cleanParams: Record<string, string> = {};
    if (params) {
      Object.entries(params).forEach(([k, v]) => {
        if (v !== undefined && v !== null && v !== '') cleanParams[k] = String(v);
      });
    }
    const q = new URLSearchParams(cleanParams).toString();
    return apiRequest<{ orders: any[] }>(`/api/admin/orders${q ? `?${q}` : ''}`);
  },
  getOrderById: (idOrOrderNumber: string) =>
    apiRequest<{ order: any; customer?: any; tailors?: any[]; deliveryRiders?: any[] }>(
      `/api/admin/orders/${encodeURIComponent(idOrOrderNumber)}`
    ),
  updateOrderStage: (id: string, stage: string, note?: string) =>
    apiRequest(`/api/admin/orders/${id}/stage`, {
      method: 'PUT',
      body: JSON.stringify({ stage, note })
    }),
  updateOrderStatus: (id: string, stage: string, note?: string) =>
    apiRequest<{ message: string; order: any }>(`/api/admin/orders/${id}/stage`, {
      method: 'PUT',
      body: JSON.stringify({ stage, note })
    }),
  assignOrderStaff: (id: string, data: { assignedTailor?: string; assignedRider?: string }) =>
    apiRequest<{ message: string; order: any }>(`/api/admin/orders/${id}/assign`, {
      method: 'PUT',
      body: JSON.stringify(data)
    }),
  updateOrderProof: (id: string, data: { proofPhotoUrl?: string; fabricPhotoUrl?: string }) =>
    apiRequest<{ message: string; order: any }>(`/api/admin/orders/${encodeURIComponent(id)}/proof`, {
      method: 'PUT',
      body: JSON.stringify(data)
    }),
  uploadImage: (data: { dataUrl: string; filename?: string; mimeType?: string }) =>
    apiRequest<{ success: boolean; url: string; filename: string; mimeType: string; sizeBytes: number }>('/api/upload', {
      method: 'POST',
      body: JSON.stringify(data)
    }),
  updateOrderNotes: (id: string, tailorNotes?: string, assignedTailor?: string, assignedRider?: string) =>
    apiRequest(`/api/admin/orders/${id}/notes`, {
      method: 'PUT',
      body: JSON.stringify({ tailorNotes, assignedTailor, assignedRider })
    }),
  getCustomers: () => apiRequest<{ customers: any[] }>('/api/admin/customers'),
  getCustomerDetail: (id: string) =>
    apiRequest<{ customer: any; orders: any[]; measurements: any[]; addresses: any[] }>(
      `/api/admin/customers/${encodeURIComponent(id)}`
    ),
  getMeasurements: () => apiRequest<{ measurements: any[]; ordersMeasurements: any[] }>('/api/admin/measurements'),
  createMeasurement: (data: {
    userId?: string;
    phone?: string;
    personName: string;
    profileName: string;
    gender?: string;
    garmentId?: string;
    garmentName: string;
    fitPreference?: string;
    notes?: string;
    measurements: Record<string, number>;
  }) =>
    apiRequest<{ message: string; profile: any }>('/api/admin/measurements', {
      method: 'POST',
      body: JSON.stringify(data)
    }),
  updateMeasurement: (
    id: string,
    data: {
      userId?: string;
      phone?: string;
      personName?: string;
      profileName?: string;
      gender?: string;
      garmentName?: string;
      fitPreference?: string;
      notes?: string;
      measurements?: Record<string, number>;
    }
  ) =>
    apiRequest<{ message: string; profile: any }>(`/api/admin/measurements/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(data)
    }),
  deleteMeasurement: (id: string) =>
    apiRequest<{ message: string }>(`/api/admin/measurements/${encodeURIComponent(id)}`, {
      method: 'DELETE'
    }),
  getPickups: () =>
    apiRequest<{
      pickups: any[];
      riders?: any[];
      shopLocation?: { lat: number; lng: number; radiusKm: number; name?: string };
    }>('/api/admin/pickups'),
  updatePickup: (id: string, status?: string, assignedRider?: string, followUpNote?: string) =>
    apiRequest(`/api/admin/pickups/${id}/status`, {
      method: 'PUT',
      body: JSON.stringify({ status, assignedRider, followUpNote })
    }),
  getProduction: () => apiRequest('/api/admin/production'),
  assignArtisan: (
    id: string,
    payloadOrTailor:
      | string
      | { assignedTailor?: string; assignedInspector?: string; currentStage?: string; tailorNotes?: string },
    currentStage?: string,
    tailorNotes?: string
  ) => {
    const body =
      typeof payloadOrTailor === 'string'
        ? { assignedTailor: payloadOrTailor, currentStage, tailorNotes }
        : payloadOrTailor;
    return apiRequest(`/api/admin/production/${encodeURIComponent(id)}/artisan`, {
      method: 'PUT',
      body: JSON.stringify(body)
    });
  },
  getDelivery: () => apiRequest<any>('/api/admin/delivery'),
  dispatchDelivery: (
    id: string,
    currentStage?: string,
    assignedRider?: string,
    trackingNumber?: string,
    extra?: {
      deliveryMode?: 'local_rider' | 'nationwide_courier';
      courierName?: string;
      courierTrackingNumber?: string;
      followUpNote?: string;
      collectCash?: boolean;
      collectedAmount?: number;
      collectionNote?: string;
    }
  ) =>
    apiRequest(`/api/admin/delivery/${id}/dispatch`, {
      method: 'PUT',
      body: JSON.stringify({ currentStage, assignedRider, trackingNumber, ...(extra || {}) })
    }),
  updateLogisticsStatus: (
    id: string,
    payload: {
      logisticsStatus: 'assigned' | 'picked_up' | 'on_the_way' | 'delivered';
      note?: string;
      leg?: 'pickup' | 'delivery';
      assignedRider?: string;
    }
  ) =>
    apiRequest<{ message: string; order: any }>(`/api/admin/orders/${encodeURIComponent(id)}/logistics-status`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  saveOrderRouteMetrics: (
    id: string,
    payload: {
      pickupRouteSummary?: { distanceMeters: number; durationSeconds: number };
      deliveryRouteSummary?: { distanceMeters: number; durationSeconds: number };
    }
  ) =>
    apiRequest<{ message: string; order: any }>(`/api/admin/orders/${encodeURIComponent(id)}/route-metrics`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  getCounts: () => apiRequest<{ counts: any }>('/api/admin/counts'),
  getPayments: () => apiRequest<{ payments: any[] }>('/api/admin/payments'),
  verifyPayment: (
    id: string,
    status: string,
    trxId?: string,
    extra?: { paidAmount?: number; note?: string }
  ) =>
    apiRequest(`/api/admin/payments/${encodeURIComponent(id)}/verify`, {
      method: 'PUT',
      body: JSON.stringify({ status, ...(trxId !== undefined ? { trxId } : {}), ...(extra || {}) })
    }),
  getCatalog: () => apiRequest<{ garments: any[]; fabrics: any[] }>('/api/admin/catalog'),
  createGarment: (data: Record<string, any>) =>
    apiRequest<{ message: string; garment: any }>('/api/admin/catalog/garments', {
      method: 'POST',
      body: JSON.stringify(data)
    }),
  updateGarment: (id: string, data: Record<string, any>) =>
    apiRequest<{ message: string; garment: any }>(`/api/admin/catalog/garments/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data)
    }),
  deleteGarment: (id: string) =>
    apiRequest<{ message: string }>(`/api/admin/catalog/garments/${id}`, {
      method: 'DELETE'
    }),
  duplicateGarment: (id: string) =>
    apiRequest<{ message: string; garment: any }>(`/api/admin/catalog/garments/${id}/duplicate`, {
      method: 'POST'
    }),
  updateOptionImage: (garmentId: string, optionId: string, image: string | null) =>
    apiRequest<{ message: string; option: any; garment: any }>(`/api/admin/catalog/garments/${garmentId}/options/${optionId}/image`, {
      method: 'PUT',
      body: JSON.stringify({ image })
    }),
  createFabric: (data: Record<string, any>) =>
    apiRequest<{ message: string; fabric: any }>('/api/admin/catalog/fabrics', {
      method: 'POST',
      body: JSON.stringify(data)
    }),
  updateFabric: (id: string, data: Record<string, any>) =>
    apiRequest<{ message: string; fabric: any }>(`/api/admin/catalog/fabrics/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data)
    }),
  duplicateFabric: (id: string) =>
    apiRequest<{ message: string; fabric: any }>(`/api/admin/catalog/fabrics/${id}/duplicate`, {
      method: 'POST'
    }),
  deleteFabric: (id: string) =>
    apiRequest<{ message: string }>(`/api/admin/catalog/fabrics/${id}`, {
      method: 'DELETE'
    }),
  getStaff: () => apiRequest<{ staff: any[] }>('/api/admin/staff'),
  addStaff: (data: { name: string; role: string; phone: string; experienceYears: number }) =>
    apiRequest('/api/admin/staff', { method: 'POST', body: JSON.stringify(data) }),
  updateStaff: (id: string, data: { name?: string; role?: string; active?: boolean; phone?: string; experienceYears?: number }) =>
    apiRequest(`/api/admin/staff/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteStaff: (id: string) =>
    apiRequest<{ message: string }>(`/api/admin/staff/${id}`, { method: 'DELETE' }),
  getUsers: () => apiRequest<{ users: any[] }>('/api/admin/users'),
  addUser: (data: {
    name: string;
    email: string;
    password?: string;
    autoGeneratePassword?: boolean;
    role: 'admin' | 'staff' | 'customer';
    title?: string;
    phone?: string;
    linkedArtisanId?: string | null;
    permissions?: {
      canFollowUpOrders?: boolean;
      canManageCustomizations?: boolean;
      canManageCatalog?: boolean;
      canManageStaff?: boolean;
      canViewAllLocalStops?: boolean;
      canViewCustomerContact?: boolean;
      canAssignStaff?: boolean;
      canManageAlterations?: boolean;
      canReversePayment?: boolean;
      staffRole?: 'admin' | 'manager' | 'editor' | 'viewer';
      staffSpecialty?: 'manager' | 'workshop' | 'orders' | 'delivery' | 'auditor';
      modules?: any;
    };
    active?: boolean;
  }) =>
    apiRequest<{
      message: string;
      user: any;
      setupPath?: string;
      setupExpiresAt?: string;
      mustChangePassword?: boolean;
    }>('/api/admin/users', {
      method: 'POST',
      body: JSON.stringify(data)
    }),
  updateUser: (id: string, data: {
    name?: string;
    email?: string;
    password?: string;
    role?: 'admin' | 'staff' | 'customer';
    title?: string;
    phone?: string;
    active?: boolean;
    linkedArtisanId?: string | null;
    permissions?: {
      canFollowUpOrders?: boolean;
      canManageCustomizations?: boolean;
      canManageCatalog?: boolean;
      canManageStaff?: boolean;
      canViewAllLocalStops?: boolean;
      canViewCustomerContact?: boolean;
      canAssignStaff?: boolean;
      canManageAlterations?: boolean;
      canReversePayment?: boolean;
      staffRole?: 'admin' | 'manager' | 'editor' | 'viewer';
      staffSpecialty?: 'manager' | 'workshop' | 'orders' | 'delivery' | 'auditor';
      modules?: any;
    };
  }) => apiRequest<{ message: string; user: any }>(`/api/admin/users/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  resetUserPassword: (id: string, payload?: { password?: string; autoGenerate?: boolean }) =>
    apiRequest<{
      success: boolean;
      message: string;
      setupPath?: string;
      setupExpiresAt?: string;
      mustChangePassword?: boolean;
    }>(
      `/api/admin/users/${id}/reset-password`,
      { method: 'POST', body: JSON.stringify(payload || { autoGenerate: true }) }
    ),
  deleteUser: (id: string) => apiRequest<{ message: string }>(`/api/admin/users/${id}`, { method: 'DELETE' }),
  getSettings: () => apiRequest<{ settings: any }>('/api/admin/settings'),
  updateSettings: (data: any) =>
    apiRequest('/api/admin/settings', { method: 'PUT', body: JSON.stringify(data) }),
  createManualOrder: (payload: any) =>
    apiRequest<{ success: boolean; order: any; message: string }>('/api/admin/orders/manual', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  bulkUpdateOrders: (payload: {
    orderIds: string[];
    status?: string;
    assignedTailor?: string;
    assignedRider?: string;
    note?: string;
  }) =>
    apiRequest<{ success: boolean; updatedCount: number; updatedIds: string[]; message: string }>(
      '/api/admin/orders/bulk-update',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),
  getAssignees: () =>
    apiRequest<{
      assignees: Array<{
        id: string;
        name: string;
        role: string;
        phone: string;
        isDelivery: boolean;
        active: boolean;
      }>;
    }>('/api/admin/assignees'),
  getMessageTemplates: () =>
    apiRequest<{ templates: Record<string, string> }>('/api/admin/message-templates'),
  getAuditLogs: (params?: { category?: string; search?: string; limit?: number }) => {
    const query = new URLSearchParams();
    if (params?.category && params.category !== 'all') query.set('category', params.category);
    if (params?.search?.trim()) query.set('search', params.search.trim());
    if (params?.limit) query.set('limit', String(params.limit));
    const qs = query.toString();
    return apiRequest<{ logs: any[]; total: number }>(`/api/admin/audit-logs${qs ? `?${qs}` : ''}`);
  },
  getIntegrityReport: () =>
    apiRequest<{ lastReport: any; liveAudit: any }>('/api/admin/integrity/report'),
  reconcileIntegrity: () =>
    apiRequest<{ success: boolean; report: any }>('/api/admin/integrity/reconcile', {
      method: 'POST',
    }),
};

// Unified Product Studio & Shared Libraries API (Accessible by Owner & Manager)
export const productStudioApi = {
  getLibraries: () =>
    apiRequest<{ success: boolean; libraries: ProductLibraries; usage?: LibraryUsageSummary }>('/api/catalog/libraries'),
  getLibraryUsage: () =>
    apiRequest<{ success: boolean; usage: LibraryUsageSummary }>('/api/catalog/libraries/usage'),
  createCategory: (data: Partial<ProductLibraryCategory>) =>
    apiRequest<{ success: boolean; category: ProductLibraryCategory; libraries: ProductLibraries; usage?: LibraryUsageSummary }>('/api/catalog/libraries/categories', {
      method: 'POST',
      body: JSON.stringify(data)
    }),
  updateCategory: (id: string, data: Partial<ProductLibraryCategory> & { propagate?: boolean }) =>
    apiRequest<{ success: boolean; category: ProductLibraryCategory; libraries: ProductLibraries; usage?: LibraryUsageSummary }>(`/api/catalog/libraries/categories/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data)
    }),
  deleteCategory: (id: string, reassignTo?: string) =>
    apiRequest<{ success: boolean; libraries: ProductLibraries; usage?: LibraryUsageSummary }>(
      `/api/catalog/libraries/categories/${id}${reassignTo ? `?reassignTo=${encodeURIComponent(reassignTo)}` : ''}`,
      {
        method: 'DELETE',
        ...(reassignTo ? { body: JSON.stringify({ reassignTo }) } : {})
      }
    ),
  createAttribute: (data: Partial<ProductLibraryAttribute>) =>
    apiRequest<{ success: boolean; attribute: ProductLibraryAttribute; libraries: ProductLibraries; usage?: LibraryUsageSummary }>('/api/catalog/libraries/attributes', {
      method: 'POST',
      body: JSON.stringify(data)
    }),
  updateAttribute: (id: string, data: Partial<ProductLibraryAttribute> & { propagate?: boolean }) =>
    apiRequest<{ success: boolean; attribute: ProductLibraryAttribute; libraries: ProductLibraries; usage?: LibraryUsageSummary }>(`/api/catalog/libraries/attributes/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data)
    }),
  deleteAttribute: (id: string, reassignTo?: string) =>
    apiRequest<{ success: boolean; libraries: ProductLibraries; usage?: LibraryUsageSummary }>(
      `/api/catalog/libraries/attributes/${id}${reassignTo ? `?reassignTo=${encodeURIComponent(reassignTo)}` : ''}`,
      {
        method: 'DELETE',
        ...(reassignTo ? { body: JSON.stringify({ reassignTo }) } : {})
      }
    ),
  createSize: (data: Partial<ProductLibrarySize>) =>
    apiRequest<{ success: boolean; size: ProductLibrarySize; libraries: ProductLibraries; usage?: LibraryUsageSummary }>('/api/catalog/libraries/sizes', {
      method: 'POST',
      body: JSON.stringify(data)
    }),
  updateSize: (id: string, data: Partial<ProductLibrarySize>) =>
    apiRequest<{ success: boolean; size: ProductLibrarySize; libraries: ProductLibraries; usage?: LibraryUsageSummary }>(`/api/catalog/libraries/sizes/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data)
    }),
  deleteSize: (id: string) =>
    apiRequest<{ success: boolean; libraries: ProductLibraries; usage?: LibraryUsageSummary }>(`/api/catalog/libraries/sizes/${id}`, {
      method: 'DELETE'
    }),
  createColor: (data: Partial<ProductLibraryColor>) =>
    apiRequest<{ success: boolean; color: ProductLibraryColor; libraries: ProductLibraries; usage?: LibraryUsageSummary }>('/api/catalog/libraries/colors', {
      method: 'POST',
      body: JSON.stringify(data)
    }),
  updateColor: (id: string, data: Partial<ProductLibraryColor>) =>
    apiRequest<{ success: boolean; color: ProductLibraryColor; libraries: ProductLibraries; usage?: LibraryUsageSummary }>(`/api/catalog/libraries/colors/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data)
    }),
  deleteColor: (id: string) =>
    apiRequest<{ success: boolean; libraries: ProductLibraries; usage?: LibraryUsageSummary }>(`/api/catalog/libraries/colors/${id}`, {
      method: 'DELETE'
    }),
  createDesignTemplate: (data: Partial<ProductLibraryDesignTemplate>) =>
    apiRequest<{ success: boolean; design: ProductLibraryDesignTemplate; libraries: ProductLibraries; usage?: LibraryUsageSummary }>('/api/catalog/libraries/designs', {
      method: 'POST',
      body: JSON.stringify(data)
    }),
  updateDesignTemplate: (id: string, data: Partial<ProductLibraryDesignTemplate>) =>
    apiRequest<{ success: boolean; design: ProductLibraryDesignTemplate; libraries: ProductLibraries; usage?: LibraryUsageSummary }>(`/api/catalog/libraries/designs/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data)
    }),
  deleteDesignTemplate: (id: string) =>
    apiRequest<{ success: boolean; libraries: ProductLibraries; usage?: LibraryUsageSummary }>(`/api/catalog/libraries/designs/${id}`, {
      method: 'DELETE'
    }),

  // Ready-Made Products full studio CRUD
  getReadyMadeProducts: () => apiRequest<{ success: boolean; data: any[] }>('/api/ready-made/admin/products'),
  createReadyMadeProduct: (data: Record<string, any>) =>
    apiRequest<{ success: boolean; data: any }>('/api/ready-made/admin/products', {
      method: 'POST',
      body: JSON.stringify(data)
    }),
  updateReadyMadeProduct: (id: string, data: Record<string, any>) =>
    apiRequest<{ success: boolean; data: any }>(`/api/ready-made/admin/products/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data)
    }),
  duplicateReadyMadeProduct: (id: string) =>
    apiRequest<{ success: boolean; data: any }>(`/api/ready-made/admin/products/${id}/duplicate`, {
      method: 'POST'
    }),
  deleteReadyMadeProduct: (id: string) =>
    apiRequest<{ success: boolean; message: string }>(`/api/ready-made/admin/products/${id}`, {
      method: 'DELETE'
    }),

  // Promo Coupons CRUD
  createCoupon: (data: Record<string, any>) =>
    apiRequest<{ success: boolean; data: any }>('/api/ready-made/admin/coupons', {
      method: 'POST',
      body: JSON.stringify(data)
    }),
  updateCoupon: (id: string, data: Record<string, any>) =>
    apiRequest<{ success: boolean; data: any }>(`/api/ready-made/admin/coupons/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data)
    }),
  deleteCoupon: (id: string) =>
    apiRequest<{ success: boolean; message: string }>(`/api/ready-made/admin/coupons/${id}`, {
      method: 'DELETE'
    })
};

// Upload API
export const uploadApi = {
  uploadImage: async (file: File | string, filename?: string) => {
    let dataUrl = '';
    if (typeof file === 'string') {
      dataUrl = file;
    } else {
      dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as string);
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
    }
    return apiRequest<{ success: boolean; url: string; filename: string }>('/api/upload', {
      method: 'POST',
      body: JSON.stringify({ dataUrl, filename: filename || (typeof file !== 'string' ? file.name : 'upload.webp') })
    });
  }
};

// SSLCommerz Payment API
export interface SSLCommerzGatewayStatusResponse {
  mode: 'live' | 'official_sandbox' | 'simulated_sandbox';
  isLive: boolean;
  isSandbox: boolean;
  hasExternalGateway: boolean;
  hasStoreId: boolean;
  hasStorePasswd: boolean;
  isLiveFlag: boolean;
  simulatedAllowed: boolean;
  httpsReady: boolean;
  storeIdMasked: string;
  gatewayHost: string;
  currency: 'BDT';
  callbackUrls: {
    ipn: string;
    success: string;
    fail: string;
    cancel: string;
  };
  probe?: {
    reachable: boolean;
    mode: 'live' | 'official_sandbox' | 'simulated_sandbox';
    messageEn: string;
    messageBn: string;
    latencyMs?: number;
  };
}

export const paymentApi = {
  getGatewayStatus: (probe = false) =>
    apiRequest<SSLCommerzGatewayStatusResponse>(
      `/api/payment/gateway-status${probe ? '?probe=1' : ''}`
    ),

  initiatePayment: (payload: {
    order_id?: string;
    orderId?: string;
    orderNumber?: string;
    advance_type?: 'full' | 'advance';
    payment_method?: string;
    phone?: string;
    retry_token?: string;
    order_data?: any;
  }) =>
    apiRequest<{
      status: string;
      GatewayPageURL?: string;
      redirectUrl?: string;
      tran_id?: string;
      orderNumber?: string;
      orderId?: string;
      payableAmount?: number;
      totalAmount?: number;
      advanceType?: string;
      trackToken?: string;
      retryToken?: string;
      paymentExpiresAt?: string;
      errorCode?: string;
      error?: string;
      errorBn?: string;
      canUseCodFallback?: boolean;
      manualAdvance?: {
        enabled: boolean;
        bkashNumber: string;
        nagadNumber: string;
        bkashAccountType: string;
        nagadAccountType: string;
      };
    }>('/api/payment/initiate', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),

  getConfig: () =>
    apiRequest<{
      advancePercent: number;
      isLiveGateway: boolean;
      onlineGatewayAvailable: boolean;
      isSimulatedSandbox: boolean;
      pendingPaymentTtlMinutes: number;
      manualAdvance: {
        enabled: boolean;
        bkashNumber: string;
        nagadNumber: string;
        bkashAccountType: string;
        nagadAccountType: string;
      };
    }>('/api/payment/config'),

  submitManualAdvance: (payload: {
    orderId: string;
    orderType?: 'tailoring' | 'ready_made';
    provider: 'bkash' | 'nagad';
    trxId: string;
    senderPhone: string;
    amountPaid?: number;
    advanceType?: 'advance' | 'full';
    customerPhone?: string;
    retryToken?: string;
    trackToken?: string;
  }) =>
    apiRequest<{
      success: boolean;
      orderId: string;
      orderNumber: string;
      orderType: 'tailoring' | 'ready_made';
      paymentStatus: string;
      expectedAmount: number;
      trackToken?: string;
      redirectUrl: string;
      message: string;
      messageBn: string;
    }>('/api/payment/manual-advance', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getManualAdvanceQueue: () =>
    apiRequest<{
      count: number;
      pendingCount: number;
      queue: Array<{
        orderId: string;
        orderNumber: string;
        orderType: 'tailoring' | 'ready_made';
        customerName: string;
        customerPhone: string;
        grandTotal: number;
        expectedAmount: number;
        advanceType: 'advance' | 'full';
        paymentStatus: string;
        stage: string;
        createdAt: string;
        manualPaymentProof: {
          provider: 'bkash' | 'nagad';
          receiverNumber: string;
          senderPhone: string;
          trxId: string;
          amountDeclared: number;
          expectedAmount: number;
          advanceType: 'advance' | 'full';
          submittedAt: string;
          status: 'pending_verification' | 'verified' | 'rejected';
          verifiedAt?: string;
          verifiedBy?: string;
          rejectedAt?: string;
          rejectedBy?: string;
          rejectionReason?: string;
        };
      }>;
    }>('/api/payment/manual-advance/queue'),

  verifyManualAdvance: (orderId: string, note?: string) =>
    apiRequest<{
      success: boolean;
      orderId: string;
      orderNumber: string;
      paymentStatus: string;
      verifiedAmount: number;
      balanceDue: number;
      message: string;
      messageBn: string;
    }>(`/api/payment/manual-advance/${encodeURIComponent(orderId)}/verify`, {
      method: 'POST',
      body: JSON.stringify({ note: note || '' }),
    }),

  rejectManualAdvance: (orderId: string, reason: string) =>
    apiRequest<{
      success: boolean;
      orderId: string;
      orderNumber: string;
      paymentStatus: string;
      reason: string;
      message: string;
      messageBn: string;
    }>(`/api/payment/manual-advance/${encodeURIComponent(orderId)}/reject`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),

  reconcileOrder: (orderId: string) =>
    apiRequest<{
      status: 'reconciled' | 'already_paid' | 'not_paid' | 'amount_mismatch' | 'out_of_stock' | 'error';
      gatewayStatus?: string;
      amount?: number;
      tranId?: string;
      riskFlagged?: boolean;
      riskTitle?: string;
      message?: string;
      messageBn?: string;
      order?: any;
    }>(`/api/payment/reconcile/${encodeURIComponent(orderId)}`, {
      method: 'POST',
    }),

  clearRiskFlag: (orderId: string, note?: string) =>
    apiRequest<{
      success: boolean;
      reviewedAt: string;
      reviewedBy: string;
      order: any;
    }>(`/api/payment/risk-review/${encodeURIComponent(orderId)}`, {
      method: 'POST',
      body: JSON.stringify({ note: note || '' }),
    }),

  refund: (payload: { orderId: string; amount?: number; reason?: string }) =>
    apiRequest<{
      success: boolean;
      message: string;
      messageBn?: string;
      refundChannel?: 'sslcommerz' | 'manual_offline';
      refundRefId?: string;
      refundStatus?: string;
      refundAmount?: number;
      orderId?: string;
      orderNumber?: string;
      order?: any;
    }>('/api/payment/refund', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),

  checkRefundStatus: (orderId: string) =>
    apiRequest<{
      ok: boolean;
      refundRefId: string;
      status: 'refunded' | 'processing' | 'cancelled' | 'initiated' | 'unknown';
      initiatedOn?: string;
      refundedOn?: string;
      checkedAt: string;
      errorReason?: string;
    }>(`/api/payment/refund-status/${encodeURIComponent(orderId)}`),

  markCodCollected: (orderId: string, payload?: { amountCollected?: number; notes?: string }) =>
    apiRequest<{ message: string; order: any }>(`/api/payment/cod-collected/${encodeURIComponent(orderId)}`, {
      method: 'PUT',
      body: JSON.stringify(payload || {})
    }),

  reversePayment: (orderId: string, reason?: string) =>
    apiRequest<{ success: boolean; message: string; messageBn?: string; order: any }>(
      `/api/payment/reverse/${encodeURIComponent(orderId)}`,
      {
        method: 'POST',
        body: JSON.stringify({ reason: reason || '' }),
      }
    ),
};

export interface BackupBusinessSummary {
  tailoringOrders: number;
  readyMadeOrders: number;
  totalOrders: number;
  totalCustomers: number;
  garmentsCount: number;
  fabricsCount: number;
  readyMadeProductsCount: number;
  totalCatalogItems: number;
  paymentsCount: number;
  expensesCount: number;
  alterationsCount: number;
  staffCount: number;
  teamAccountsCount: number;
  auditLogsCount: number;
  totalOperationsRecords: number;
  totalRecords: number;
  collectionsCount: number;
  estimatedSizeBytes: number;
}

export interface SafetySnapshotMeta {
  id: string;
  trigger: 'manual' | 'pre_restore';
  createdAt: string;
  createdBy: string;
  note: string;
  sizeBytes: number;
  summary: BackupBusinessSummary;
}

export interface SchemaOverviewResponse {
  database: string;
  version: string;
  total_tables: number;
  tables: any[];
  summary?: BackupBusinessSummary;
  storage?: {
    mode: string;
    configured?: boolean;
    connected?: boolean;
    database?: string | null;
    host?: string | null;
    error?: string | null;
  };
  lastBackupAt?: string | null;
  lastBackupBy?: string | null;
  daysSinceLastBackup?: number | null;
  backupOverdue?: boolean;
  reminderDays?: number;
  snapshotsCount?: number;
  maxSnapshots?: number;
}

export interface RestorePreviewResponse {
  success: boolean;
  sourceType: 'file' | 'snapshot';
  snapshotId?: string;
  formatVersion?: number;
  exportedAt?: string;
  exportedBy?: string;
  checksumVerified?: boolean;
  incomingSummary: BackupBusinessSummary;
  currentSummary: BackupBusinessSummary;
}

export interface RestoreExecuteResponse {
  success: boolean;
  message: string;
  preRestoreSnapshot: SafetySnapshotMeta;
  summary: BackupBusinessSummary;
  snapshots: SafetySnapshotMeta[];
}

// Shop Data Backup & Secure Restore API
export const schemaApi = {
  getOverview: () => apiRequest<SchemaOverviewResponse>('/api/schema'),
  getCustomers: () => apiRequest<{ count: number; data: any[] }>('/api/schema/customers'),
  getOrders: (relational: boolean = true) =>
    apiRequest<{ count: number; data: any[] }>(`/api/schema/orders${relational ? '?relational=true' : ''}`),
  getPayments: (orderId?: string) =>
    apiRequest<{ count: number; data: any[] }>(`/api/schema/payments${orderId ? `?order_id=${orderId}` : ''}`),
  getNotifications: (orderId?: string) =>
    apiRequest<{ count: number; data: any[] }>(`/api/schema/notifications${orderId ? `?order_id=${orderId}` : ''}`),
  getSnapshots: () =>
    apiRequest<{ success: boolean; maxSnapshots: number; snapshots: SafetySnapshotMeta[] }>('/api/schema/snapshots'),
  createSnapshot: (note?: string) =>
    apiRequest<{ success: boolean; snapshot: SafetySnapshotMeta; snapshots: SafetySnapshotMeta[] }>(
      '/api/schema/snapshots',
      {
        method: 'POST',
        body: JSON.stringify({ note }),
      }
    ),
  deleteSnapshot: (id: string) =>
    apiRequest<{ success: boolean; snapshots: SafetySnapshotMeta[] }>(
      `/api/schema/snapshots/${encodeURIComponent(id)}`,
      { method: 'DELETE' }
    ),
  previewRestore: (payload: { backup?: unknown; snapshotId?: string }) =>
    apiRequest<RestorePreviewResponse>('/api/schema/restore/preview', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  executeRestore: (payload: { password: string; backup?: unknown; snapshotId?: string }) =>
    apiRequest<RestoreExecuteResponse>('/api/schema/restore', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};

// 7-Day Free Alteration Workflow API
export const alterationsApi = {
  submitRequest: (payload: {
    orderId?: string;
    orderNumber?: string;
    phone?: string;
    issues: string[];
    note?: string;
    photoUrls?: string[];
    pickupAddress?: string;
    preferredPickupDate?: string;
    preferredTimeSlot?: string;
  }) =>
    apiRequest<{ success: boolean; message: string; request: any }>('/api/alterations/request', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getMyRequests: () =>
    apiRequest<{ success: boolean; requests: any[] }>('/api/alterations/my'),

  getByOrder: (orderNumber: string, phone?: string) => {
    const params = new URLSearchParams({ orderNumber });
    if (phone) params.set('phone', phone);
    return apiRequest<{ success: boolean; requests: any[] }>(`/api/alterations/by-order?${params.toString()}`);
  },

  adminList: (params?: { status?: string; search?: string }) => {
    const qs = new URLSearchParams();
    if (params?.status) qs.set('status', params.status);
    if (params?.search) qs.set('search', params.search);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiRequest<{
      success: boolean;
      requests: any[];
      counts: Record<string, number>;
      riders: Array<{ id: string; name: string; phone: string; title: string; isDelivery: boolean }>;
    }>(`/api/alterations/admin${suffix}`);
  },

  adminUpdate: (
    id: string,
    payload: {
      status?: string;
      assignedRiderId?: string | null;
      assignedRiderName?: string | null;
      scheduledPickupAt?: string | null;
      adminNote?: string;
    }
  ) =>
    apiRequest<{ success: boolean; message: string; request: any }>(`/api/alterations/admin/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
};

export function reportClientError(payload: {
  surface: string;
  page: string;
  error: string;
}): void {
  try {
    void fetchWithTimeout(
      '/api/logs/client-error',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        timeoutMs: 5000,
      }
    ).catch(() => {
      // Never throw from error reporter
    });
  } catch {
    // Ignore
  }
}

export const clientErrorAdminApi = {
  list: (limit = 50) =>
    apiRequest<{
      success: boolean;
      total: number;
      errors: Array<{
        id: string;
        timestamp: string;
        surface: string;
        page: string;
        error: string;
        userRole: string;
      }>;
    }>(`/api/admin/client-errors?limit=${encodeURIComponent(String(limit))}`),
  clear: () =>
    apiRequest<{ success: boolean; total: number }>('/api/admin/client-errors', {
      method: 'DELETE',
    }),
};





