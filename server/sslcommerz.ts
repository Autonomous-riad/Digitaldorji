import crypto from 'crypto';

/**
 * SSLCommerz Payment Gateway Integration Service (v4)
 * Supports Official Sandbox & Live Session Init, IPN MD5 Hash Verification,
 * Server-Side Validation (BDT & risk_level aware), Transaction Query Reconciliation,
 * Refund Execution, and Bank Refund Status Polling.
 */

export interface SSLCommerzInitParams {
  total_amount: number;
  currency?: string;
  tran_id: string;
  success_url: string;
  fail_url: string;
  cancel_url: string;
  ipn_url?: string;
  cus_name: string;
  cus_email: string;
  cus_phone: string;
  cus_add1: string;
  cus_city: string;
  cus_country?: string;
  cus_postcode?: string;
  shipping_method?: string;
  ship_name?: string;
  ship_add1?: string;
  ship_city?: string;
  ship_postcode?: string;
  ship_country?: string;
  product_name: string;
  product_category?: string;
  product_profile?: string;
  num_of_item?: number;
  multi_card_name?: string;
  value_a?: string; // Order Number
  value_b?: string; // Order ID
  value_c?: string; // Payment mode ('full' | 'advance')
  value_d?: string; // Payable amount
}

export interface SSLCommerzValidationResponse {
  status: string; // 'VALID', 'VALIDATED', 'INVALID_TRANSACTION', etc.
  tran_date?: string;
  tran_id: string;
  val_id: string;
  amount: string;
  store_amount?: string;
  currency: string;
  currency_type?: string;
  bank_tran_id?: string;
  card_type?: string;
  card_no?: string;
  card_issuer?: string;
  card_brand?: string;
  card_issuer_country?: string;
  error?: string;
  risk_level?: string; // '0' safe, '1' high-risk review required
  risk_title?: string;
  value_a?: string;
  value_b?: string;
  value_c?: string;
  value_d?: string;
  [key: string]: any;
}

export interface SSLCommerzRefundParams {
  bank_tran_id: string;
  refund_amount: number;
  refund_remarks: string;
  refe_id?: string;
}

export interface SSLCommerzGatewayReadiness {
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
}

interface SandboxPaymentSession {
  tran_id: string;
  amount: number;
  orderNumber?: string;
  orderId?: string;
  createdAt: number;
}

const SANDBOX_SESSION_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours
const GATEWAY_TIMEOUT_MS = 15_000;

function md5Hex(input: string): string {
  return crypto.createHash('md5').update(input, 'utf8').digest('hex');
}

function maskStoreId(storeId: string): string {
  const clean = storeId.trim();
  if (!clean) return '';
  if (clean.length <= 6) return `${clean.slice(0, 2)}***`;
  return `${clean.slice(0, 4)}••••${clean.slice(-3)}`;
}

async function fetchJsonWithTimeout(
  url: string,
  options: RequestInit = {},
  timeoutMs = GATEWAY_TIMEOUT_MS
): Promise<{ ok: boolean; status: number; json: any; error?: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { ...options, signal: controller.signal });
    const rawText = await response.text();
    try {
      const parsed = rawText ? JSON.parse(rawText) : {};
      return { ok: response.ok, status: response.status, json: parsed };
    } catch {
      return {
        ok: false,
        status: response.status,
        json: null,
        error: `SSLCommerz returned a non-JSON response (HTTP ${response.status}).`,
      };
    }
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      return {
        ok: false,
        status: 504,
        json: null,
        error: 'SSLCommerz gateway request timed out. Please retry shortly.',
      };
    }
    return {
      ok: false,
      status: 502,
      json: null,
      error: err?.message || 'Unable to reach SSLCommerz gateway.',
    };
  } finally {
    clearTimeout(timer);
  }
}

export class SSLCommerzService {
  private sandboxSessions = new Map<string, SandboxPaymentSession>();

  private getCredentials() {
    const storeId = (process.env.SSLCOMMERZ_STORE_ID || '').trim();
    const storePasswd = (process.env.SSLCOMMERZ_STORE_PASSWD || '').trim();
    const isLiveFlag = process.env.SSLCOMMERZ_IS_LIVE === 'true';
    const hasExternalGateway = Boolean(storeId && storePasswd);
    const isLive = isLiveFlag && hasExternalGateway;
    const baseUrl = hasExternalGateway
      ? isLive
        ? 'https://securepay.sslcommerz.com'
        : 'https://sandbox.sslcommerz.com'
      : '/sandbox/sslcommerz';

    return {
      storeId: storeId || 'digitaldorji_sandbox',
      rawStoreId: storeId,
      storePasswd,
      isLive,
      isLiveFlag,
      isSandbox: !isLive,
      hasExternalGateway,
      baseUrl,
    };
  }

  private pruneExpiredSessions() {
    const now = Date.now();
    for (const [key, session] of this.sandboxSessions.entries()) {
      if (now - session.createdAt > SANDBOX_SESSION_TTL_MS) {
        this.sandboxSessions.delete(key);
      }
    }
  }

  private isSimulatedSandboxAllowed(): boolean {
    if (process.env.NODE_ENV !== 'production') return true;
    return process.env.ALLOW_SANDBOX_PAYMENT_IN_PROD === 'true';
  }

  public getConfig() {
    const creds = this.getCredentials();
    return {
      storeId: creds.storeId,
      isLive: creds.isLive,
      isSandbox: creds.isSandbox,
      baseUrl: creds.baseUrl,
      hasExternalGateway: creds.hasExternalGateway,
      simulatedAllowed: !creds.hasExternalGateway && this.isSimulatedSandboxAllowed(),
    };
  }

  /**
   * Read-only gateway readiness & callback URL snapshot for Admin Shop Setup.
   * Never exposes passwords or raw live secrets.
   */
  public getGatewayReadiness(appBaseUrl: string): SSLCommerzGatewayReadiness {
    const creds = this.getCredentials();
    const cleanBase = String(appBaseUrl || '').replace(/\/$/, '');
    const mode: SSLCommerzGatewayReadiness['mode'] = creds.hasExternalGateway
      ? creds.isLive
        ? 'live'
        : 'official_sandbox'
      : 'simulated_sandbox';

    return {
      mode,
      isLive: creds.isLive,
      isSandbox: creds.isSandbox,
      hasExternalGateway: creds.hasExternalGateway,
      hasStoreId: Boolean(creds.rawStoreId),
      hasStorePasswd: Boolean(creds.storePasswd),
      isLiveFlag: creds.isLiveFlag,
      simulatedAllowed: !creds.hasExternalGateway && this.isSimulatedSandboxAllowed(),
      httpsReady: cleanBase.startsWith('https://'),
      storeIdMasked: creds.rawStoreId
        ? creds.isLive
          ? maskStoreId(creds.rawStoreId)
          : creds.rawStoreId
        : 'digitaldorji_sandbox',
      gatewayHost: creds.baseUrl,
      currency: 'BDT',
      callbackUrls: {
        ipn: `${cleanBase}/api/payment/ipn`,
        success: `${cleanBase}/api/payment/success`,
        fail: `${cleanBase}/api/payment/fail`,
        cancel: `${cleanBase}/api/payment/cancel`,
      },
    };
  }

  /**
   * Lightweight connectivity probe for Admin Gateway Setup verification.
   */
  public async probeGatewayConnectivity(): Promise<{
    reachable: boolean;
    mode: SSLCommerzGatewayReadiness['mode'];
    messageEn: string;
    messageBn: string;
    latencyMs?: number;
  }> {
    const creds = this.getCredentials();
    if (!creds.hasExternalGateway) {
      const allowed = this.isSimulatedSandboxAllowed();
      return {
        reachable: allowed,
        mode: 'simulated_sandbox',
        messageEn: allowed
          ? 'Local simulated sandbox is active for testing. Add SSLCOMMERZ_STORE_ID & SSLCOMMERZ_STORE_PASSWD in server environment variables to connect Official Sandbox or Live.'
          : 'SSLCommerz credentials are not configured in production.',
        messageBn: allowed
          ? 'টেস্টিংয়ের জন্য লোকাল সিমুলেটেড স্যান্ডবক্স চালু আছে। অফিশিয়াল স্যান্ডবক্স বা লাইভ চালু করতে সার্ভারে SSLCOMMERZ_STORE_ID ও SSLCOMMERZ_STORE_PASSWD যুক্ত করুন।'
          : 'প্রোডাকশনে SSLCommerz ক্রেডেনশিয়াল সেট করা হয়নি।',
      };
    }

    const started = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6_000);
    try {
      const res = await fetch(`${creds.baseUrl}/gwprocess/v4/api.php`, {
        method: 'HEAD',
        signal: controller.signal,
      });
      const latencyMs = Date.now() - started;
      const mode: SSLCommerzGatewayReadiness['mode'] = creds.isLive ? 'live' : 'official_sandbox';
      const reachable = res.status > 0 && res.status < 500;
      return {
        reachable,
        mode,
        latencyMs,
        messageEn: reachable
          ? `Connected to SSLCommerz ${creds.isLive ? 'Live' : 'Official Sandbox'} gateway (${latencyMs} ms).`
          : `SSLCommerz host responded with HTTP ${res.status}.`,
        messageBn: reachable
          ? `SSLCommerz ${creds.isLive ? 'লাইভ' : 'অফিশিয়াল স্যান্ডবক্স'} গেটওয়ের সাথে সংযোগ সফল (${latencyMs} ms)।`
          : `SSLCommerz সার্ভার থেকে অপ্রত্যাশিত উত্তর পাওয়া গেছে (HTTP ${res.status})।`,
      };
    } catch (err: any) {
      const mode: SSLCommerzGatewayReadiness['mode'] = creds.isLive ? 'live' : 'official_sandbox';
      return {
        reachable: false,
        mode,
        messageEn: err?.name === 'AbortError'
          ? 'Connection probe timed out while contacting SSLCommerz.'
          : `Could not reach SSLCommerz host: ${err?.message || 'Network error'}`,
        messageBn: 'SSLCommerz সার্ভারে সংযোগ করতে ব্যর্থ হয়েছে। নেটওয়ার্ক বা ফায়ারওয়াল যাচাই করুন।',
      };
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Verifies SSLCommerz v4 IPN MD5 signature (`verify_sign` + `verify_key` + hashed store password).
   * Enforced strictly whenever external SSLCommerz credentials are configured.
   */
  public verifyIpnHash(
    payload: Record<string, any>,
    overrideStorePasswd?: string
  ): { verified: boolean; mode: 'external' | 'simulated'; reason?: string } {
    const creds = this.getCredentials();
    const effectivePasswd =
      typeof overrideStorePasswd === 'string' && overrideStorePasswd.trim()
        ? overrideStorePasswd.trim()
        : creds.storePasswd;

    if (!creds.hasExternalGateway && !overrideStorePasswd) {
      return { verified: true, mode: 'simulated' };
    }

    const verifySign = String(payload?.verify_sign || '').trim().toLowerCase();
    const verifyKeyRaw = String(payload?.verify_key || '').trim();
    if (!verifySign || !verifyKeyRaw) {
      return {
        verified: false,
        mode: 'external',
        reason: 'Missing verify_sign or verify_key in IPN payload.',
      };
    }

    const keyList = verifyKeyRaw
      .split(',')
      .map((k) => k.trim())
      .filter(Boolean);
    if (keyList.length === 0) {
      return {
        verified: false,
        mode: 'external',
        reason: 'Empty verify_key list in IPN payload.',
      };
    }

    const pairs: Record<string, string> = {};
    for (const key of keyList) {
      if (key === 'store_passwd') continue;
      const val = payload[key];
      pairs[key] = val === undefined || val === null ? '' : String(val);
    }
    pairs.store_passwd = md5Hex(effectivePasswd);

    const sortedKeys = Object.keys(pairs).sort();
    const hashString = sortedKeys.map((k) => `${k}=${pairs[k]}`).join('&');
    const computed = md5Hex(hashString);

    try {
      const a = Buffer.from(computed, 'utf8');
      const b = Buffer.from(verifySign, 'utf8');
      const match = a.length === b.length && crypto.timingSafeEqual(a, b);
      return match
        ? { verified: true, mode: 'external' }
        : { verified: false, mode: 'external', reason: 'SSLCommerz IPN signature mismatch.' };
    } catch {
      return { verified: false, mode: 'external', reason: 'Malformed IPN signature.' };
    }
  }

  /**
   * Initializes a payment session via real SSLCommerz v4 API (when credentials are configured)
   * or via the built-in Sandbox Gateway with server-side session binding (dev/test only).
   */
  public async initSession(params: SSLCommerzInitParams): Promise<{
    status: 'SUCCESS' | 'FAILED';
    GatewayPageURL?: string;
    sessionkey?: string;
    errorCode?: string;
    failedreason?: string;
    failedreasonBn?: string;
    raw?: any;
    isSimulated?: boolean;
  }> {
    const creds = this.getCredentials();

    if (creds.hasExternalGateway) {
      const hasShippingDetails = Boolean(params.ship_add1 && params.ship_city);
      const shippingMethod =
        params.shipping_method && params.shipping_method !== 'NO'
          ? params.shipping_method
          : hasShippingDetails
          ? 'Courier'
          : 'NO';

      const formPayload: Record<string, string> = {
        store_id: creds.storeId,
        store_passwd: creds.storePasswd,
        total_amount: String(params.total_amount),
        currency: params.currency || 'BDT',
        tran_id: params.tran_id,
        success_url: params.success_url,
        fail_url: params.fail_url,
        cancel_url: params.cancel_url,
        ipn_url: params.ipn_url || params.success_url,
        shipping_method: shippingMethod,
        num_of_item: String(Math.max(1, Number(params.num_of_item) || 1)),
        product_name: String(params.product_name || 'Digital Dorji Order').slice(0, 250),
        product_category: String(params.product_category || 'Tailored Clothing').slice(0, 100),
        product_profile: params.product_profile || 'physical-goods',
        cus_name: String(params.cus_name || 'Customer').slice(0, 50),
        cus_email: String(params.cus_email || 'customer@digitaldorji.com').slice(0, 50),
        cus_add1: String(params.cus_add1 || 'Chattogram').slice(0, 50),
        cus_city: String(params.cus_city || 'Chattogram').slice(0, 50),
        cus_postcode: String(params.cus_postcode || '4000').slice(0, 20),
        cus_country: params.cus_country || 'Bangladesh',
        cus_phone: String(params.cus_phone || '01700000000').slice(0, 20),
        value_a: params.value_a || '',
        value_b: params.value_b || '',
        value_c: params.value_c || '',
        value_d: params.value_d || '',
      };

      if (shippingMethod !== 'NO') {
        formPayload.ship_name = String(params.ship_name || params.cus_name || 'Customer').slice(0, 50);
        formPayload.ship_add1 = String(params.ship_add1 || params.cus_add1 || 'Chattogram').slice(0, 50);
        formPayload.ship_city = String(params.ship_city || params.cus_city || 'Chattogram').slice(0, 50);
        formPayload.ship_postcode = String(params.ship_postcode || params.cus_postcode || '4000').slice(0, 20);
        formPayload.ship_country = params.ship_country || params.cus_country || 'Bangladesh';
      }

      if (params.multi_card_name) {
        formPayload.multi_card_name = params.multi_card_name;
      }

      const formBody = new URLSearchParams(formPayload);
      const result = await fetchJsonWithTimeout(`${creds.baseUrl}/gwprocess/v4/api.php`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: formBody.toString(),
      });

      if (!result.json) {
        console.error('[SSLCommerz] Session init network/parse error:', result.error);
        return {
          status: 'FAILED',
          errorCode: 'GATEWAY_UNAVAILABLE',
          failedreason:
            'Online payment gateway is temporarily unavailable. Please try again, use manual bKash/Nagad advance, Cash on Delivery (where eligible), or contact our helpline.',
          failedreasonBn:
            'অনলাইন পেমেন্ট গেটওয়ে এই মুহূর্তে অনুপলব্ধ। অনুগ্রহ করে আবার চেষ্টা করুন, ম্যানুয়াল বিকাশ/নগদ অগ্রিম ব্যবহার করুন, ক্যাশ অন ডেলিভারি বেছে নিন অথবা আমাদের হেল্পলাইনে যোগাযোগ করুন।',
          isSimulated: false,
        };
      }

      const json = result.json;
      if (json?.status === 'SUCCESS' && json?.GatewayPageURL) {
        return {
          status: 'SUCCESS',
          GatewayPageURL: json.GatewayPageURL,
          sessionkey: json.sessionkey,
          raw: json,
          isSimulated: false,
        };
      }
      console.error('[SSLCommerz] Session init failed:', json?.failedreason || 'Unknown gateway error');
      return {
        status: 'FAILED',
        errorCode: 'GATEWAY_UNAVAILABLE',
        failedreason:
          'Unable to start online payment right now. Please try again, choose manual bKash/Nagad advance, Cash on Delivery (where eligible), or contact our helpline.',
        failedreasonBn:
          'এই মুহূর্তে অনলাইন পেমেন্ট শুরু করা যাচ্ছে না। অনুগ্রহ করে আবার চেষ্টা করুন, ম্যানুয়াল বিকাশ/নগদ অগ্রিম বেছে নিন, ক্যাশ অন ডেলিভারি ব্যবহার করুন অথবা আমাদের হেল্পলাইনে যোগাযোগ করুন।',
        isSimulated: false,
      };
    }

    if (!this.isSimulatedSandboxAllowed()) {
      console.error('[SSLCommerz] Online payment gateway credentials are not configured in production.');
      return {
        status: 'FAILED',
        errorCode: 'GATEWAY_UNAVAILABLE',
        failedreason:
          'Online payment is temporarily unavailable. Please try again later, pay via manual bKash/Nagad advance, select Cash on Delivery (where eligible), or contact our helpline.',
        failedreasonBn:
          'অনলাইন পেমেন্ট এই মুহূর্তে অনুপলব্ধ। অনুগ্রহ করে পরে আবার চেষ্টা করুন, ম্যানুয়াল বিকাশ/নগদ অগ্রিম ব্যবহার করুন, ক্যাশ অন ডেলিভারি নির্বাচন করুন অথবা আমাদের হেল্পলাইনে যোগাযোগ করুন।',
        isSimulated: false,
      };
    }

    this.pruneExpiredSessions();
    this.sandboxSessions.set(params.tran_id, {
      tran_id: params.tran_id,
      amount: Number(params.total_amount) || 0,
      orderNumber: params.value_a,
      orderId: params.value_b,
      createdAt: Date.now(),
    });

    const simulatedUrl = `/sandbox/sslcommerz?tran_id=${encodeURIComponent(params.tran_id)}&amount=${encodeURIComponent(String(params.total_amount))}&order_number=${encodeURIComponent(params.value_a || '')}&order_id=${encodeURIComponent(params.value_b || '')}&advance_type=${encodeURIComponent(params.value_c || 'full')}&customer_name=${encodeURIComponent(params.cus_name)}`;
    return {
      status: 'SUCCESS',
      GatewayPageURL: simulatedUrl,
      sessionkey: `sand-session-${Date.now()}`,
      isSimulated: true,
    };
  }

  /**
   * Server-side Validation of payment.
   * Uses SSLCommerz Validation API when configured; enforces BDT currency, tran_id binding,
   * payable amount, and surfaces risk_level / risk_title for high-risk review.
   */
  public async validatePayment(
    val_id: string,
    expectedAmount?: string | number,
    tran_id?: string,
    expectedCurrency: string = 'BDT'
  ): Promise<{
    isValid: boolean;
    data: SSLCommerzValidationResponse;
    error?: string;
  }> {
    if (!val_id || val_id.length < 4) {
      return {
        isValid: false,
        data: { status: 'MISSING_VAL_ID', tran_id: '', val_id: '', amount: '0', currency: 'BDT' },
        error: 'Validation ID (val_id) is required for verification.',
      };
    }

    const creds = this.getCredentials();

    if (creds.hasExternalGateway) {
      const validateUrl =
        `${creds.baseUrl}/validator/api/validationserverAPI.php` +
        `?val_id=${encodeURIComponent(val_id)}` +
        `&store_id=${encodeURIComponent(creds.storeId)}` +
        `&store_passwd=${encodeURIComponent(creds.storePasswd)}` +
        `&format=json`;
      const result = await fetchJsonWithTimeout(validateUrl);
      if (!result.json) {
        return {
          isValid: false,
          data: { status: 'GATEWAY_ERROR', tran_id: tran_id || '', val_id, amount: '0', currency: 'BDT' },
          error: result.error || 'Failed to validate payment with SSLCommerz.',
        };
      }

      const data: any = result.json;
      const statusOk = data?.status === 'VALID' || data?.status === 'VALIDATED';
      const tranMatches = !tran_id || !data?.tran_id || data.tran_id === tran_id;
      const resolvedCurrency = String(data?.currency_type || data?.currency || '').trim().toUpperCase();
      const currencyOk = !resolvedCurrency || resolvedCurrency === expectedCurrency.toUpperCase();
      const gatewayAmount = Number(data?.currency_amount ?? data?.amount);
      const parsedExpected =
        expectedAmount !== undefined && expectedAmount !== '' ? Number(expectedAmount) : NaN;
      const amountOk =
        !Number.isFinite(parsedExpected) ||
        parsedExpected <= 0 ||
        (Number.isFinite(gatewayAmount) && gatewayAmount + 1 >= parsedExpected);

      if (!statusOk || !tranMatches || !currencyOk || !amountOk) {
        return {
          isValid: false,
          data: {
            status: data?.status || 'INVALID_TRANSACTION',
            tran_id: data?.tran_id || tran_id || '',
            val_id,
            amount: String(data?.amount || '0'),
            currency: resolvedCurrency || 'BDT',
            risk_level: data?.risk_level !== undefined ? String(data.risk_level) : '0',
            risk_title: data?.risk_title || '',
          },
          error: !tranMatches
            ? 'Transaction ID mismatch during SSLCommerz validation.'
            : !currencyOk
            ? `Unexpected transaction currency (${resolvedCurrency}). Expected ${expectedCurrency}.`
            : !amountOk
            ? 'Validated payment amount is less than expected order amount.'
            : 'SSLCommerz rejected transaction.',
        };
      }
      return {
        isValid: true,
        data: {
          ...data,
          status: data.status,
          tran_id: data.tran_id || tran_id || '',
          val_id: data.val_id || val_id,
          amount: String(data.currency_amount ?? data.amount ?? '0'),
          currency: resolvedCurrency || 'BDT',
          risk_level: data?.risk_level !== undefined ? String(data.risk_level) : '0',
          risk_title: data?.risk_title || '',
        },
      };
    }

    if (!this.isSimulatedSandboxAllowed()) {
      return {
        isValid: false,
        data: { status: 'GATEWAY_UNCONFIGURED', tran_id: tran_id || '', val_id, amount: '0', currency: 'BDT' },
        error: 'Simulated sandbox payment validation is disabled in production.',
      };
    }

    this.pruneExpiredSessions();
    if (!tran_id || typeof tran_id !== 'string') {
      return {
        isValid: false,
        data: { status: 'MISSING_TRAN_ID', tran_id: '', val_id, amount: '0', currency: 'BDT' },
        error: 'Active transaction ID (tran_id) is required for payment verification.',
      };
    }

    const session = this.sandboxSessions.get(tran_id);
    if (!session) {
      return {
        isValid: false,
        data: { status: 'INVALID_SESSION', tran_id, val_id, amount: '0', currency: 'BDT' },
        error: 'Payment session not found or expired. Please initiate a new payment.',
      };
    }

    const parsedExpected = expectedAmount !== undefined && expectedAmount !== '' ? Number(expectedAmount) : session.amount;
    if (!Number.isFinite(parsedExpected) || parsedExpected <= 0 || parsedExpected + 1 < session.amount) {
      return {
        isValid: false,
        data: {
          status: 'AMOUNT_MISMATCH',
          tran_id,
          val_id,
          amount: String(Number.isFinite(parsedExpected) ? parsedExpected : 0),
          currency: 'BDT',
        },
        error: 'Payment amount does not match the initiated payment session.',
      };
    }

    // Consume one-time sandbox session upon successful validation
    this.sandboxSessions.delete(tran_id);

    const isSimulatedHighRisk = val_id.toUpperCase().includes('RISK');

    return {
      isValid: true,
      data: {
        status: 'VALID',
        tran_id,
        val_id,
        amount: String(session.amount),
        currency: 'BDT',
        bank_tran_id: `BANK-${Date.now()}`,
        card_type: 'SSLCommerz Sandbox Test Gateway',
        risk_level: isSimulatedHighRisk ? '1' : '0',
        risk_title: isSimulatedHighRisk ? 'High Risk Transaction (Simulated Review)' : 'Safe Test Transaction',
        tran_date: new Date().toISOString(),
      },
    };
  }

  /**
   * Queries SSLCommerz Transaction Query API by Merchant Transaction ID (tran_id)
   * for Admin payment reconciliation when browser redirects drop or IPNs are delayed.
   */
  public async queryByTransactionId(tran_id: string): Promise<{
    ok: boolean;
    found: boolean;
    isPaid: boolean;
    gatewayStatus: string;
    data?: SSLCommerzValidationResponse;
    error?: string;
  }> {
    const cleanTranId = String(tran_id || '').trim();
    if (!cleanTranId) {
      return {
        ok: false,
        found: false,
        isPaid: false,
        gatewayStatus: 'MISSING_TRAN_ID',
        error: 'Transaction ID (tran_id) is required.',
      };
    }

    const creds = this.getCredentials();

    if (creds.hasExternalGateway) {
      const queryUrl =
        `${creds.baseUrl}/validator/api/merchantTransIDvalidationAPI.php` +
        `?tran_id=${encodeURIComponent(cleanTranId)}` +
        `&store_id=${encodeURIComponent(creds.storeId)}` +
        `&store_passwd=${encodeURIComponent(creds.storePasswd)}` +
        `&format=json`;
      const result = await fetchJsonWithTimeout(queryUrl);
      if (!result.json) {
        return {
          ok: false,
          found: false,
          isPaid: false,
          gatewayStatus: 'GATEWAY_ERROR',
          error: result.error || 'Could not query SSLCommerz transaction status.',
        };
      }

      const json = result.json;
      const elements: any[] = Array.isArray(json?.element) ? json.element : [];
      const paidEntry =
        elements.find((e) => e?.status === 'VALID' || e?.status === 'VALIDATED') ||
        (json?.status === 'VALID' || json?.status === 'VALIDATED' ? json : null);
      const bestEntry = paidEntry || elements[0] || (json?.tran_id ? json : null);

      if (!bestEntry) {
        return {
          ok: true,
          found: false,
          isPaid: false,
          gatewayStatus: String(json?.APIConnect || json?.status || 'NOT_FOUND'),
        };
      }

      const entryStatus = String(bestEntry.status || 'UNKNOWN').toUpperCase();
      const resolvedCurrency = String(bestEntry.currency_type || bestEntry.currency || 'BDT').toUpperCase();
      const isPaid = (entryStatus === 'VALID' || entryStatus === 'VALIDATED') && resolvedCurrency === 'BDT';

      return {
        ok: true,
        found: true,
        isPaid,
        gatewayStatus: entryStatus,
        data: {
          ...bestEntry,
          status: entryStatus,
          tran_id: bestEntry.tran_id || cleanTranId,
          val_id: bestEntry.val_id || '',
          amount: String(bestEntry.currency_amount ?? bestEntry.amount ?? '0'),
          currency: resolvedCurrency,
          risk_level: bestEntry.risk_level !== undefined ? String(bestEntry.risk_level) : '0',
          risk_title: bestEntry.risk_title || '',
        },
      };
    }

    if (!this.isSimulatedSandboxAllowed()) {
      return {
        ok: false,
        found: false,
        isPaid: false,
        gatewayStatus: 'GATEWAY_UNCONFIGURED',
        error: 'SSLCommerz credentials are not configured in production.',
      };
    }

    this.pruneExpiredSessions();
    const session = this.sandboxSessions.get(cleanTranId);
    if (session) {
      return {
        ok: true,
        found: true,
        isPaid: false,
        gatewayStatus: 'PENDING_PAYMENT',
        data: {
          status: 'PENDING_PAYMENT',
          tran_id: cleanTranId,
          val_id: '',
          amount: String(session.amount),
          currency: 'BDT',
        },
      };
    }

    return {
      ok: true,
      found: false,
      isPaid: false,
      gatewayStatus: 'NOT_FOUND',
    };
  }

  /**
   * Initiates a refund via SSLCommerz Refund API (when configured) or Sandbox mode (Admin-only).
   */
  public async refund(params: SSLCommerzRefundParams): Promise<{
    success: boolean;
    refund_ref_id?: string;
    refundStatus?: 'initiated' | 'processing' | 'refunded' | 'failed';
    trans_id?: string;
    errorReason?: string;
    raw?: any;
  }> {
    const creds = this.getCredentials();
    const bankTranId = String(params.bank_tran_id || '').trim();
    const refundAmount = Number(params.refund_amount);

    if (!Number.isFinite(refundAmount) || refundAmount <= 0) {
      return {
        success: false,
        refundStatus: 'failed',
        errorReason: 'Refund amount must be greater than zero.',
      };
    }

    if (creds.hasExternalGateway) {
      if (!bankTranId || bankTranId.startsWith('TEST-TRX-')) {
        return {
          success: false,
          refundStatus: 'failed',
          errorReason: 'Valid SSLCommerz bank_tran_id is required to execute a gateway refund.',
        };
      }

      const refundUrl =
        `${creds.baseUrl}/validator/api/merchantTransIDvalidationAPI.php` +
        `?refund_amount=${encodeURIComponent(String(refundAmount))}` +
        `&refund_remarks=${encodeURIComponent(params.refund_remarks || 'Order refunded by merchant')}` +
        `&bank_tran_id=${encodeURIComponent(bankTranId)}` +
        `&store_id=${encodeURIComponent(creds.storeId)}` +
        `&store_passwd=${encodeURIComponent(creds.storePasswd)}` +
        (params.refe_id ? `&refe_id=${encodeURIComponent(params.refe_id)}` : '') +
        `&v=1&format=json`;

      const result = await fetchJsonWithTimeout(refundUrl);
      if (!result.json) {
        return {
          success: false,
          refundStatus: 'failed',
          errorReason: result.error || 'SSLCommerz refund request failed.',
        };
      }

      const json = result.json;
      const statusNorm = String(json?.status || '').trim().toLowerCase();
      const ok = statusNorm === 'success' && Boolean(json?.refund_ref_id);
      return {
        success: ok,
        refund_ref_id: json?.refund_ref_id,
        refundStatus: ok ? 'initiated' : 'failed',
        trans_id: json?.trans_id || bankTranId,
        errorReason: ok
          ? undefined
          : json?.errorReason || json?.failedreason || 'SSLCommerz declined the refund request.',
        raw: json,
      };
    }

    if (!this.isSimulatedSandboxAllowed()) {
      return {
        success: false,
        refundStatus: 'failed',
        errorReason: 'SSLCommerz credentials are not configured in production.',
      };
    }

    return {
      success: true,
      refund_ref_id: `REF-SANDBOX-${Date.now()}`,
      refundStatus: 'initiated',
      trans_id: bankTranId || `SANDBOX-${Date.now()}`,
      raw: { note: 'Sandbox simulated refund initiated' },
    };
  }

  /**
   * Polls SSLCommerz Bank Refund Status using the stored refund_ref_id.
   */
  public async queryRefundStatus(refund_ref_id: string): Promise<{
    ok: boolean;
    status: 'refunded' | 'processing' | 'cancelled' | 'initiated' | 'unknown';
    refund_ref_id: string;
    bank_tran_id?: string;
    trans_id?: string;
    initiated_on?: string;
    refunded_on?: string;
    errorReason?: string;
    raw?: any;
  }> {
    const cleanRef = String(refund_ref_id || '').trim();
    if (!cleanRef) {
      return {
        ok: false,
        status: 'unknown',
        refund_ref_id: '',
        errorReason: 'Refund reference ID is required.',
      };
    }

    const creds = this.getCredentials();

    if (creds.hasExternalGateway) {
      const url =
        `${creds.baseUrl}/validator/api/merchantTransIDvalidationAPI.php` +
        `?refund_ref_id=${encodeURIComponent(cleanRef)}` +
        `&store_id=${encodeURIComponent(creds.storeId)}` +
        `&store_passwd=${encodeURIComponent(creds.storePasswd)}` +
        `&format=json`;
      const result = await fetchJsonWithTimeout(url);
      if (!result.json) {
        return {
          ok: false,
          status: 'unknown',
          refund_ref_id: cleanRef,
          errorReason: result.error || 'Could not query SSLCommerz refund status.',
        };
      }

      const json = result.json;
      const rawStatus = String(json?.status || '').trim().toLowerCase();
      const normalizedStatus: 'refunded' | 'processing' | 'cancelled' | 'initiated' | 'unknown' =
        rawStatus === 'refunded'
          ? 'refunded'
          : rawStatus === 'processing'
          ? 'processing'
          : rawStatus === 'cancelled'
          ? 'cancelled'
          : rawStatus === 'initiated'
          ? 'initiated'
          : 'unknown';

      return {
        ok: normalizedStatus !== 'unknown',
        status: normalizedStatus,
        refund_ref_id: json?.refund_ref_id || cleanRef,
        bank_tran_id: json?.bank_tran_id,
        trans_id: json?.trans_id,
        initiated_on: json?.initiated_on,
        refunded_on: json?.refunded_on,
        errorReason: normalizedStatus === 'unknown' ? json?.errorReason || 'Refund reference not found.' : undefined,
        raw: json,
      };
    }

    if (!this.isSimulatedSandboxAllowed()) {
      return {
        ok: false,
        status: 'unknown',
        refund_ref_id: cleanRef,
        errorReason: 'SSLCommerz credentials are not configured in production.',
      };
    }

    const nowIso = new Date().toISOString();
    return {
      ok: true,
      status: 'refunded',
      refund_ref_id: cleanRef,
      initiated_on: nowIso,
      refunded_on: nowIso,
      raw: { note: 'Sandbox simulated refund settled' },
    };
  }
}

export const sslcommerz = new SSLCommerzService();
