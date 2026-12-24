/**
 * SSLCommerz Payment Gateway Integration Service
 * Supports SSLCommerz v4 Session Initialization, Server-Side Validation, and Refund APIs.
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
  product_name: string;
  product_category?: string;
  product_profile?: string;
  shipping_method?: string;
  num_of_item?: number;
  value_a?: string; // Order Number
  value_b?: string; // Order ID
  value_c?: string; // Payment mode (full)
  value_d?: string; // Custom note or balance
}

export interface SSLCommerzValidationResponse {
  status: string; // 'VALID', 'VALIDATED', 'INVALID_TRANSACTION', etc.
  tran_date?: string;
  tran_id: string;
  val_id: string;
  amount: string;
  store_amount?: string;
  currency: string;
  bank_tran_id?: string;
  card_type?: string;
  card_no?: string;
  card_issuer?: string;
  card_brand?: string;
  card_issuer_country?: string;
  error?: string;
  risk_level?: string;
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

interface SandboxPaymentSession {
  tran_id: string;
  amount: number;
  orderNumber?: string;
  orderId?: string;
  createdAt: number;
}

const SANDBOX_SESSION_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours

export class SSLCommerzService {
  private sandboxSessions = new Map<string, SandboxPaymentSession>();

  private getCredentials() {
    const storeId = (process.env.SSLCOMMERZ_STORE_ID || '').trim();
    const storePasswd = (process.env.SSLCOMMERZ_STORE_PASSWD || '').trim();
    const isLive = process.env.SSLCOMMERZ_IS_LIVE === 'true' && Boolean(storeId && storePasswd);
    const hasExternalGateway = Boolean(storeId && storePasswd);
    const baseUrl = hasExternalGateway
      ? isLive
        ? 'https://securepay.sslcommerz.com'
        : 'https://sandbox.sslcommerz.com'
      : '/sandbox/sslcommerz';

    return {
      storeId: storeId || 'digitaldorji_sandbox',
      storePasswd,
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
      isSandbox: creds.isSandbox,
      baseUrl: creds.baseUrl,
      hasExternalGateway: creds.hasExternalGateway,
      simulatedAllowed: !creds.hasExternalGateway && this.isSimulatedSandboxAllowed(),
    };
  }

  /**
   * Initializes a payment session via real SSLCommerz v4 API (when credentials are configured)
   * or via the built-in Sandbox Gateway with server-side session binding (dev/test only).
   */
  public async initSession(params: SSLCommerzInitParams): Promise<{
    status: 'SUCCESS' | 'FAILED';
    GatewayPageURL?: string;
    sessionkey?: string;
    failedreason?: string;
    raw?: any;
    isSimulated?: boolean;
  }> {
    const creds = this.getCredentials();

    if (creds.hasExternalGateway) {
      const formBody = new URLSearchParams({
        store_id: creds.storeId,
        store_passwd: creds.storePasswd,
        total_amount: String(params.total_amount),
        currency: params.currency || 'BDT',
        tran_id: params.tran_id,
        success_url: params.success_url,
        fail_url: params.fail_url,
        cancel_url: params.cancel_url,
        ipn_url: params.ipn_url || params.success_url,
        shipping_method: params.shipping_method || 'NO',
        num_of_item: String(params.num_of_item || 1),
        product_name: params.product_name,
        product_category: params.product_category || 'Tailored Clothing',
        product_profile: params.product_profile || 'general',
        cus_name: params.cus_name,
        cus_email: params.cus_email,
        cus_add1: params.cus_add1,
        cus_city: params.cus_city,
        cus_country: params.cus_country || 'Bangladesh',
        cus_phone: params.cus_phone,
        value_a: params.value_a || '',
        value_b: params.value_b || '',
        value_c: params.value_c || '',
        value_d: params.value_d || '',
      });

      const response = await fetch(`${creds.baseUrl}/gwprocess/v4/api.php`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: formBody.toString(),
      });
      const json: any = await response.json();
      if (json?.status === 'SUCCESS' && json?.GatewayPageURL) {
        return {
          status: 'SUCCESS',
          GatewayPageURL: json.GatewayPageURL,
          sessionkey: json.sessionkey,
          raw: json,
          isSimulated: false,
        };
      }
      return {
        status: 'FAILED',
        failedreason: json?.failedreason || 'SSLCommerz session initialization failed.',
        raw: json,
        isSimulated: false,
      };
    }

    if (!this.isSimulatedSandboxAllowed()) {
      return {
        status: 'FAILED',
        failedreason:
          'Online payment gateway (SSLCommerz) is not configured in production. Please configure SSLCOMMERZ_STORE_ID and SSLCOMMERZ_STORE_PASSWD.',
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

    const simulatedUrl = `/sandbox/sslcommerz?tran_id=${encodeURIComponent(params.tran_id)}&amount=${encodeURIComponent(String(params.total_amount))}&order_number=${encodeURIComponent(params.value_a || '')}&order_id=${encodeURIComponent(params.value_b || '')}&advance_type=${encodeURIComponent(params.value_c || 'full')}&customer_name=${encodeURIComponent(params.cus_name)}&phone=${encodeURIComponent(params.cus_phone)}`;
    return {
      status: 'SUCCESS',
      GatewayPageURL: simulatedUrl,
      sessionkey: `sand-session-${Date.now()}`,
      isSimulated: true,
    };
  }

  /**
   * Server-side Validation of payment.
   * Uses SSLCommerz Validation API when configured; in sandbox mode requires an active
   * server-initiated session matching tran_id and payable amount.
   */
  public async validatePayment(
    val_id: string,
    expectedAmount?: string | number,
    tran_id?: string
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
      const response = await fetch(validateUrl);
      const data: any = await response.json();
      const statusOk = data?.status === 'VALID' || data?.status === 'VALIDATED';
      const tranMatches = !tran_id || !data?.tran_id || data.tran_id === tran_id;
      const gatewayAmount = Number(data?.amount);
      const parsedExpected =
        expectedAmount !== undefined && expectedAmount !== '' ? Number(expectedAmount) : NaN;
      const amountOk =
        !Number.isFinite(parsedExpected) ||
        parsedExpected <= 0 ||
        (Number.isFinite(gatewayAmount) && gatewayAmount + 1 >= parsedExpected);

      if (!statusOk || !tranMatches || !amountOk) {
        return {
          isValid: false,
          data: {
            status: data?.status || 'INVALID_TRANSACTION',
            tran_id: data?.tran_id || tran_id || '',
            val_id,
            amount: String(data?.amount || '0'),
            currency: data?.currency || 'BDT',
          },
          error: !tranMatches
            ? 'Transaction ID mismatch during SSLCommerz validation.'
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
          amount: String(data.amount || '0'),
          currency: data.currency || 'BDT',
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
        risk_level: '0',
        risk_title: 'Safe Test Transaction',
        tran_date: new Date().toISOString(),
      },
    };
  }

  /**
   * Initiates a refund via SSLCommerz Refund API (when configured) or Sandbox mode (Admin-only).
   */
  public async refund(params: SSLCommerzRefundParams): Promise<{
    success: boolean;
    refund_ref_id?: string;
    trans_id?: string;
    errorReason?: string;
    raw?: any;
  }> {
    const creds = this.getCredentials();

    if (creds.hasExternalGateway) {
      const refundUrl =
        `${creds.baseUrl}/validator/api/merchantTransIDvalidationAPI.php` +
        `?refund_amount=${encodeURIComponent(String(params.refund_amount))}` +
        `&refund_remarks=${encodeURIComponent(params.refund_remarks)}` +
        `&bank_tran_id=${encodeURIComponent(params.bank_tran_id)}` +
        `&store_id=${encodeURIComponent(creds.storeId)}` +
        `&store_passwd=${encodeURIComponent(creds.storePasswd)}` +
        `&v=1&format=json`;
      const response = await fetch(refundUrl);
      const json: any = await response.json();
      const ok = json?.status === 'success' || json?.APIConnect === 'DONE';
      return {
        success: ok && Boolean(json?.refund_ref_id),
        refund_ref_id: json?.refund_ref_id,
        trans_id: json?.trans_id || params.bank_tran_id,
        errorReason: ok ? undefined : json?.errorReason || 'SSLCommerz refund failed.',
        raw: json,
      };
    }

    if (!this.isSimulatedSandboxAllowed()) {
      return {
        success: false,
        errorReason: 'SSLCommerz credentials are not configured in production.',
      };
    }

    return {
      success: true,
      refund_ref_id: `REF-SANDBOX-${Date.now()}`,
      trans_id: params.bank_tran_id,
      raw: { note: 'Sandbox simulated refund success' },
    };
  }
}

export const sslcommerz = new SSLCommerzService();
