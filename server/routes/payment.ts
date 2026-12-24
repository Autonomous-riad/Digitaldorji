import { Router, Request, Response } from 'express';
import crypto from 'crypto';
import {
  db,
  Payment,
  Notification,
  restoreBespokeOrderInventory,
  restoreReadyMadeOrderInventory,
  redeductBespokeOrderInventory,
  redeductReadyMadeOrderInventory,
  checkBespokeOrderInventoryAvailability,
  checkReadyMadeOrderInventoryAvailability,
} from '../db';
import { sslcommerz } from '../sslcommerz';
import { AuthenticatedRequest, optionalAuth } from '../auth';
import { phonesMatchStrict, generateId } from '../lib/security';
import { requirePermission, requireAdminOrManager } from '../lib/permissions';
import { broadcastServerNotification } from './realtime';
import { evaluateCodEligibility } from '../../src/utils/codEligibility';
import {
  calculateDirectShopFabricAdvance,
  calculateCartShopFabricAdvance,
} from '../../src/utils/shopFabricAdvance';

export const paymentRouter = Router();

interface PaymentRetryTokenEntry {
  orderNumber: string;
  phone: string;
  expiresAt: number;
}

const PAYMENT_RETRY_TOKEN_TTL_MS = 30 * 60 * 1000; // 30 minutes
const paymentRetryTokens = new Map<string, PaymentRetryTokenEntry>();

function issuePaymentRetryToken(orderNumber: string, phone: string): string {
  const now = Date.now();
  for (const [k, v] of paymentRetryTokens.entries()) {
    if (v.expiresAt <= now) paymentRetryTokens.delete(k);
  }
  const token = crypto.randomBytes(18).toString('base64url');
  paymentRetryTokens.set(token, {
    orderNumber: String(orderNumber || '').trim().toLowerCase(),
    phone: String(phone || '').trim(),
    expiresAt: now + PAYMENT_RETRY_TOKEN_TTL_MS,
  });
  return token;
}

function verifyPaymentRetryToken(token: string, order: any): boolean {
  if (!token || typeof token !== 'string') return false;
  const entry = paymentRetryTokens.get(token.trim());
  if (!entry) return false;
  if (entry.expiresAt <= Date.now()) {
    paymentRetryTokens.delete(token.trim());
    return false;
  }
  const orderNums = [order?.orderNumber, order?.order_number, order?.id]
    .filter(Boolean)
    .map((v: any) => String(v).trim().toLowerCase());
  const orderMatches = orderNums.includes(entry.orderNumber);
  const orderPhone = order?.customerPhone || order?.pickupAddress?.phone || order?.customer_phone || '';
  return orderMatches && phonesMatchStrict(entry.phone, orderPhone);
}

function encodeSafeRedirectSegment(raw?: string | null, fallback = 'failed'): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '');
  return encodeURIComponent(cleaned || fallback);
}

// Test Card Credentials for SSLCommerz Sandbox
export const SSLCOMMERZ_TEST_CREDENTIALS = {
  visaMastercard: {
    title: 'Visa / Mastercard (Test Success)',
    cardNumber: '4111 1111 1111 1111',
    cleanNumber: '4111111111111111',
    expiry: '12/28',
    cvv: '123',
    otp: '1234',
  },
  bkash: {
    title: 'bKash Sandbox',
    walletNumber: '01711111111',
    otp: '123456',
    pin: '12345',
  },
  nagad: {
    title: 'Nagad Sandbox',
    walletNumber: '01711111111',
    otp: '123456',
    pin: '1234',
  },
  rocket: {
    title: 'Rocket Sandbox',
    walletNumber: '01711111111',
    pin: '1234',
  },
};

/**
 * GET /api/payment/config
 * Exposes sandbox mode status & test card credentials for easy testing.
 */
paymentRouter.get('/config', (req: Request, res: Response) => {
  const config = sslcommerz.getConfig();
  const isProd = process.env.NODE_ENV === 'production' && !config.isSandbox;
  res.json({
    storeId: isProd ? '[REDACTED]' : config.storeId,
    isSandbox: config.isSandbox,
    testCredentials: isProd ? null : SSLCOMMERZ_TEST_CREDENTIALS,
  });
});

/**
 * Helper to determine base application URL for SSLCommerz callbacks.
 */
function getAppBaseUrl(req: Request): string {
  if (process.env.NEXT_PUBLIC_APP_URL && process.env.NEXT_PUBLIC_APP_URL !== 'MY_APP_URL') {
    return process.env.NEXT_PUBLIC_APP_URL.replace(/\/$/, '');
  }
  if (process.env.APP_URL && process.env.APP_URL !== 'MY_APP_URL') {
    return process.env.APP_URL.replace(/\/$/, '');
  }
  const protocol = req.headers['x-forwarded-proto'] || req.protocol || 'http';
  const host = req.headers['x-forwarded-host'] || req.get('host') || 'localhost:3000';
  return `${protocol}://${host}`;
}

function normalizeReadyMadePaymentMethod(cardType?: string | null): 'bkash' | 'nagad' | 'card' {
  const raw = String(cardType || '').toLowerCase();
  if (raw.includes('bkash')) return 'bkash';
  if (raw.includes('nagad')) return 'nagad';
  return 'card';
}

function isFinalizedPaymentStatus(status?: string | null): boolean {
  const norm = String(status || '').toLowerCase();
  return norm === 'paid' || norm === 'advance_paid' || norm === 'cod_collected';
}

function isOrderOwnershipAuthorized(req: AuthenticatedRequest, order: any, orderData?: any): boolean {
  const orderPhone = order.customerPhone || order.pickupAddress?.phone || order.customer_phone || '';
  const suppliedPhone = String(
    req.body?.phone ||
      req.body?.customerPhone ||
      req.body?.customer_phone ||
      orderData?.customerPhone ||
      orderData?.pickupAddress?.phone ||
      ''
  );
  const retryToken = String(req.body?.retry_token || req.body?.retryToken || '');
  const isStaffOrAdmin = Boolean(req.user && (req.user.role === 'admin' || req.user.role === 'staff'));
  const isOwner = Boolean(req.user && order.userId && req.user.id === order.userId);
  const phoneAuthorized =
    phonesMatchStrict(req.user?.phone, orderPhone) ||
    phonesMatchStrict(suppliedPhone, orderPhone);
  const retryTokenAuthorized = verifyPaymentRetryToken(retryToken, order);
  return isStaffOrAdmin || isOwner || phoneAuthorized || retryTokenAuthorized;
}

/**
 * POST /api/payment/initiate
 * Initiates an SSLCommerz payment session for an order.
 * Accepts order_id and optional order_data.
 */
paymentRouter.post('/initiate', optionalAuth, async (req: AuthenticatedRequest, res: Response) => {
  const { order_id, orderId, orderNumber, order_data, advance_type } = req.body;

  const targetId = order_id || orderId;
  const targetNumber = orderNumber || order_data?.orderNumber;

  let order: any = null;
  let matchedRmo: any = null;
  let isReadyMadeTarget = false;
  const data = db.getData();

  // Find existing bespoke order
  if (targetId) {
    order = data.orders.find(o => o.id === targetId || o.orderNumber === targetId);
  }
  if (!order && targetNumber) {
    order = data.orders.find(o => o.orderNumber === targetNumber);
  }

  // Also check ready-made orders if targetId or targetNumber provided
  if (!order && (targetId || targetNumber)) {
    const rmo = (data.ready_made_orders || []).find(ro =>
      (targetId && (ro.id === targetId || ro.order_number === targetId)) ||
      (targetNumber && ro.order_number === targetNumber)
    );
    if (rmo) {
      isReadyMadeTarget = true;
      matchedRmo = rmo;
      order = {
        id: rmo.id,
        orderNumber: rmo.order_number,
        userId: rmo.customer_id,
        customerName: rmo.customer_name,
        customerPhone: rmo.customer_phone,
        customerEmail: rmo.customer_email,
        grandTotal: rmo.total,
        paymentMethod: rmo.payment_method,
        paymentStatus: rmo.payment_status,
        advanceOption: rmo.advance_option,
        currentStage: 'ready_made_confirmed',
        pickupAddress: {
          fullName: rmo.customer_name,
          phone: rmo.customer_phone,
          streetAddress: rmo.delivery_address,
          area: rmo.area || 'Dhaka',
          district: rmo.district || 'Dhaka',
          division: rmo.district || 'Dhaka',
          pickupDate: new Date().toISOString().split('T')[0],
          pickupTimeSlot: 'standard'
        }
      };
    }
  }

  if (!order) {
    return res.status(404).json({ error: 'Order not found. Please place the order before initiating payment.' });
  }

  if (isFinalizedPaymentStatus(order.paymentStatus)) {
    return res.status(409).json({
      error: 'This order has already been paid.',
      errorBn: 'এই অর্ডারের পেমেন্ট ইতিমধ্যেই সম্পন্ন হয়েছে।',
      code: 'ORDER_ALREADY_PAID'
    });
  }

  // Enforce ownership verification for both COD switching and online payment initiation
  if (!isOrderOwnershipAuthorized(req, order, order_data)) {
    return res.status(403).json({
      error: 'Verification required: please authenticate or provide the matching order phone number to initiate or update payment.',
      errorBn: 'যাচাই প্রয়োজন: পেমেন্ট শুরু বা পরিবর্তন করতে লগইন করুন অথবা অর্ডারের সঠিক মোবাইল নম্বর দিন।',
      code: 'PAYMENT_OWNERSHIP_REQUIRED'
    });
  }

  // Handle COD flow directly if requested
  if (req.body.payment_method === 'cod' || order.paymentMethod === 'cod') {

    // Enforce Admin district-level COD restriction (even when switching from failed online payment)
    const orderDeliveryDistrict =
      order.deliverySameAsPickup === false && order.deliveryAddress?.district
        ? order.deliveryAddress.district
        : order.deliveryAddress?.district || order.pickupAddress?.district || order.pickupAddress?.division;
    const codCheck = evaluateCodEligibility(orderDeliveryDistrict, data.settings?.codAllowedDistricts);
    if (!codCheck.allowed) {
      return res.status(400).json({
        error: codCheck.messageEn,
        errorBn: codCheck.messageBn,
        code: 'COD_NOT_AVAILABLE_FOR_DISTRICT',
        district: codCheck.districtNameEn,
      });
    }

    // Block switching orders with active advance rules to pure 0%-advance COD
    const codSwitchAdvanceCheck = isReadyMadeTarget && matchedRmo
      ? calculateCartShopFabricAdvance({
          items: matchedRmo.items || [],
          grandTotal: Number(matchedRmo.total || 0),
          discount: Number(matchedRmo.discount || 0),
          deliveryFee: Number(matchedRmo.delivery_fee || 0),
          settings: data.settings,
          isCodAllowedInDistrict: codCheck.allowed,
        })
      : calculateDirectShopFabricAdvance({
          isShopFabric:
            order.fabricSource === 'shop_fabric' ||
            order.fabricDetails?.fabricSource === 'shop_fabric' ||
            order.orderType === 'fabric_and_tailoring',
          grandTotal: Number(order.grandTotal || 0),
          deliveryFee: Number(order.doorstepPickupFee ?? order.pricing?.doorstepPickupFee ?? 0),
          settings: data.settings,
          isCodAllowedInDistrict: codCheck.allowed,
        });

    if (codSwitchAdvanceCheck.advanceRequired) {
      return res.status(400).json({
        error: codSwitchAdvanceCheck.errorEn,
        errorBn: codSwitchAdvanceCheck.errorBn,
        code: 'ADVANCE_PAYMENT_REQUIRED',
        advanceMode: codSwitchAdvanceCheck.mode,
        advancePercent: codSwitchAdvanceCheck.percent,
        advanceAmount: codSwitchAdvanceCheck.advanceAmount,
        remainingCodAmount: codSwitchAdvanceCheck.remainingCodAmount,
      });
    }

    let stockError: string | null = null;
    db.mutate(d => {
      if (!isReadyMadeTarget) {
        const o = d.orders.find(item => item.id === order.id);
        if (o) {
          if (o.inventoryRestocked) {
            const rededuct = redeductBespokeOrderInventory(d, o, 'Order Reactivated (Switched to COD)');
            if (!rededuct.ok) {
              stockError = rededuct.error || 'Insufficient inventory to reactivate order.';
              return;
            }
          }
          const isShopFab = o.fabricSource === 'shop_fabric' || o.fabricDetails?.fabricSource === 'shop_fabric';
          if (o.currentStage === 'cancelled' || o.status === 'cancelled') {
            o.currentStage = isShopFab ? 'fabric_received_at_shop' : 'pickup_scheduled';
            o.status = 'active';
          }
          o.paymentMethod = 'cod';
          o.paymentStatus = 'cod_pending';
          o.balanceDue = o.grandTotal;
          if (!o.statusHistory) o.statusHistory = [];
          o.statusHistory.push({
            stage: o.currentStage,
            timestamp: new Date().toISOString(),
            noteEn: `Cash on Delivery selected. ৳${o.grandTotal} to be collected upon physical delivery.`,
            noteBn: `ক্যাশ অন ডেলিভারি নির্বাচিত। ডেলিভারির সময় ৳${o.grandTotal} সংগ্রহ করা হবে।`,
          });
        }
      } else if (d.ready_made_orders) {
        const rmo = d.ready_made_orders.find(item => item.id === order.id || item.order_number === order.orderNumber);
        if (rmo) {
          if ((rmo as any).inventoryRestocked) {
            const rededuct = redeductReadyMadeOrderInventory(d, rmo, 'Order Reactivated (Switched to COD)');
            if (!rededuct.ok) {
              stockError = rededuct.error || 'Insufficient inventory to reactivate order.';
              return;
            }
          }
          rmo.payment_method = 'cod';
          rmo.payment_status = 'pending';
          rmo.order_status = 'Confirmed';
          rmo.advance_option = 'full';
          rmo.advance_paid = 0;
          rmo.balance_due = rmo.total;
          rmo.payable_amount = rmo.total;
          if (!rmo.status_history) rmo.status_history = [];
          rmo.status_history.push({
            status: 'Confirmed',
            timestamp: new Date().toISOString(),
            note: `Switched to Cash on Delivery (৳${rmo.total}).`
          });
          for (const childOrder of d.orders) {
            if (childOrder.parentCartOrderNumber === rmo.order_number) {
              const isChildShopFab = childOrder.fabricSource === 'shop_fabric' || childOrder.fabricDetails?.fabricSource === 'shop_fabric';
              if (childOrder.currentStage === 'cancelled' || childOrder.status === 'cancelled') {
                childOrder.currentStage = isChildShopFab ? 'fabric_received_at_shop' : 'pickup_scheduled';
                childOrder.status = 'active';
              }
              childOrder.paymentMethod = 'cod';
              childOrder.paymentStatus = 'cod_pending';
              childOrder.balanceDue = childOrder.grandTotal;
            }
          }
        }
      }
    });

    if (stockError) {
      return res.status(409).json({ error: stockError, code: 'INSUFFICIENT_STOCK_ON_RETRY' });
    }

    const codPhone = order.customerPhone || order.pickupAddress?.phone || '';
    return res.json({
      status: 'COD_SELECTED',
      message: 'Cash on delivery selected. Payment status set to cod_pending.',
      orderNumber: order.orderNumber,
      orderId: order.id,
      paymentStatus: 'cod_pending',
      redirectUrl: `/order/${order.orderNumber}/success?method=cod${codPhone ? `&phone=${encodeURIComponent(codPhone)}` : ''}`,
    });
  }

  // Authoritative online payable calculation (supports Shop-Fabric Advance + COD or 100% Full Online)
  const totalAmount = Number(order.grandTotal || 0);
  const onlineDeliveryDistrict =
    order.deliverySameAsPickup === false && order.deliveryAddress?.district
      ? order.deliveryAddress.district
      : order.deliveryAddress?.district || order.pickupAddress?.district || order.pickupAddress?.division;
  const onlineCodCheck = evaluateCodEligibility(onlineDeliveryDistrict, data.settings?.codAllowedDistricts);
  const onlineAdvanceCalc = isReadyMadeTarget && matchedRmo
    ? calculateCartShopFabricAdvance({
        items: matchedRmo.items || [],
        grandTotal: totalAmount,
        discount: Number(matchedRmo.discount || 0),
        deliveryFee: Number(matchedRmo.delivery_fee || 0),
        settings: data.settings,
        isCodAllowedInDistrict: onlineCodCheck.allowed,
      })
    : calculateDirectShopFabricAdvance({
        isShopFabric:
          order.fabricSource === 'shop_fabric' ||
          order.fabricDetails?.fabricSource === 'shop_fabric' ||
          order.orderType === 'fabric_and_tailoring',
        grandTotal: totalAmount,
        deliveryFee: Number(order.doorstepPickupFee ?? order.pricing?.doorstepPickupFee ?? 0),
        settings: data.settings,
        isCodAllowedInDistrict: onlineCodCheck.allowed,
      });

  const requestedAdvanceType =
    advance_type === 'advance' || (!advance_type && order.advanceOption === 'advance')
      ? 'advance'
      : 'full';

  if (requestedAdvanceType === 'advance' && onlineAdvanceCalc.advanceRequired && !onlineCodCheck.allowed) {
    return res.status(400).json({
      error: onlineCodCheck.messageEn,
      errorBn: onlineCodCheck.messageBn,
      code: 'COD_NOT_AVAILABLE_FOR_DISTRICT',
      district: onlineCodCheck.districtNameEn,
    });
  }

  const effectiveAdvanceType: 'advance' | 'full' =
    requestedAdvanceType === 'advance' && onlineAdvanceCalc.advanceRequired && onlineAdvanceCalc.canUseAdvancePlusCod
      ? 'advance'
      : 'full';

  const payableAmount =
    effectiveAdvanceType === 'advance' ? onlineAdvanceCalc.advanceAmount : totalAmount;
  const remainingCodAmount = Math.max(0, Math.round(totalAmount - payableAmount));

  // Pre-payment stock verification for previously restocked orders before opening payment gateway
  const preStockCheck = isReadyMadeTarget && matchedRmo
    ? checkReadyMadeOrderInventoryAvailability(data, matchedRmo)
    : checkBespokeOrderInventoryAvailability(data, order);
  if (!preStockCheck.ok) {
    return res.status(409).json({
      status: 'FAILED',
      error: preStockCheck.error || 'One or more items in this order are currently out of stock.',
      errorBn: preStockCheck.errorBn || 'এই অর্ডারের এক বা একাধিক পণ্যের স্টক বর্তমানে শেষ হয়ে গেছে।',
      code: 'INSUFFICIENT_STOCK_ON_RETRY',
    });
  }

  const appBaseUrl = getAppBaseUrl(req);
  const tran_id = `${order.orderNumber}-${Date.now().toString(36)}`;

  const effectiveAddressForGateway =
    order.deliverySameAsPickup === false && order.deliveryAddress
      ? order.deliveryAddress
      : order.pickupAddress;
  const customerName = order.customerName || effectiveAddressForGateway?.fullName || order.pickupAddress?.fullName || 'Valued Customer';
  const customerPhone = order.customerPhone || order.pickupAddress?.phone || '01700000000';
  const customerEmail = order.customerEmail || 'customer@digitaldorji.com';
  const street = effectiveAddressForGateway?.streetAddress || order.pickupAddress?.streetAddress || 'Customer Address';
  const city = effectiveAddressForGateway?.district || effectiveAddressForGateway?.division || order.pickupAddress?.division || 'Dhaka';

  try {
    const initResult = await sslcommerz.initSession({
      total_amount: payableAmount,
      currency: 'BDT',
      tran_id,
      success_url: `${appBaseUrl}/api/payment/success`,
      fail_url: `${appBaseUrl}/api/payment/fail`,
      cancel_url: `${appBaseUrl}/api/payment/cancel`,
      ipn_url: `${appBaseUrl}/api/payment/ipn`,
      cus_name: customerName,
      cus_phone: customerPhone,
      cus_email: customerEmail,
      cus_add1: street,
      cus_city: city,
      product_name: order.garment?.nameEn ? `Custom ${order.garment.nameEn}` : 'Bespoke Tailoring',
      product_category: 'Tailored Clothing',
      product_profile: 'general',
      value_a: order.orderNumber,
      value_b: order.id,
      value_c: effectiveAdvanceType,
      value_d: String(payableAmount),
    });

    if (initResult.status === 'SUCCESS' && initResult.GatewayPageURL) {
      // Record transaction metadata on order or ready-made order
      db.mutate(d => {
        const o = d.orders.find(item => item.id === order.id);
        if (o) {
          o.latestTranId = tran_id;
          o.advanceOption = effectiveAdvanceType;
          if (onlineAdvanceCalc.advanceRequired) {
            o.advancePercent = onlineAdvanceCalc.percent;
          }
          o.payableAmount = payableAmount;
          o.paymentMethod = 'sslcommerz';
        }
        const rmo = (d.ready_made_orders || []).find(item => item.id === order.id || item.order_number === order.orderNumber);
        if (rmo) {
          (rmo as any).latest_tran_id = tran_id;
          rmo.advance_option = effectiveAdvanceType;
          if (onlineAdvanceCalc.advanceRequired) {
            rmo.advance_percent = onlineAdvanceCalc.percent;
          }
          rmo.payable_amount = payableAmount;
        }
      });

      return res.json({
        status: 'SUCCESS',
        GatewayPageURL: initResult.GatewayPageURL,
        tran_id,
        orderNumber: order.orderNumber,
        orderId: order.id,
        payableAmount,
        totalAmount,
        remainingCodAmount,
        advanceType: effectiveAdvanceType,
        advancePercent: onlineAdvanceCalc.advanceRequired ? onlineAdvanceCalc.percent : undefined,
        isSimulated: initResult.isSimulated || false,
      });
    }

    return res.status(400).json({
      status: 'FAILED',
      error: initResult.failedreason || 'Failed to initialize SSLCommerz gateway session.',
      raw: initResult.raw,
    });
  } catch (err: any) {
    console.error('Error initiating payment:', err);
    return res.status(500).json({
      status: 'ERROR',
      error: err.message || 'Internal server error during payment initiation.',
    });
  }
});

/**
 * Helper to process successful verification server-side.
 */
async function processSuccessfulPayment(payload: any, res: Response) {
  const val_id = payload.val_id;
  const tran_id = payload.tran_id;
  const orderNumber = payload.value_a;
  const orderId = payload.value_b;
  const advanceType = payload.value_c;

  // CRITICAL SECURITY: Verify with SSLCommerz Validation API server-side (bound to active tran_id)
  const expectedAmt = payload.amount || payload.currency_amount || payload.value_d;
  const validation = await sslcommerz.validatePayment(val_id, expectedAmt, tran_id);

  if (!validation.isValid) {
    console.error('SSLCommerz Server-Side Validation REJECTED:', validation.error);
    const safeSegment = encodeSafeRedirectSegment(orderNumber, 'failed');
    return res.redirect(
      `/order/${safeSegment}/failed?reason=validation_rejected&val_id=${encodeURIComponent(String(val_id || ''))}`
    );
  }

  const valData = validation.data;
  const verifiedAmount = parseFloat(
    (valData.amount && valData.amount !== '0' ? valData.amount : '') ||
    payload.amount ||
    payload.currency_amount ||
    payload.value_d ||
    '0'
  );

  let matchedOrder: any = null;
  let matchedReadyMadeOrder: any = null;
  let notFound = false;
  let amountMismatch = false;
  let stockRetryError: string | null = null;
  let wasAdvancePaid = false;
  let finalBalanceDue = 0;

  db.mutate(d => {
    // 1. Find bespoke order strictly bound to the active server-initiated tran_id
    if (tran_id && typeof tran_id === 'string') {
      matchedOrder = d.orders.find(o => o.latestTranId && o.latestTranId === tran_id);

      // 2. Find ready-made order strictly bound to the active server-initiated tran_id
      if (!matchedOrder && d.ready_made_orders) {
        matchedReadyMadeOrder = d.ready_made_orders.find(
          ro => (ro as any).latest_tran_id && (ro as any).latest_tran_id === tran_id
        );
      }
    }

    if (!matchedOrder && !matchedReadyMadeOrder) {
      notFound = true;
      return;
    }

    const effectiveTrxId = valData.bank_tran_id || valData.tran_id || tran_id;
    const targetOrderId = matchedOrder ? matchedOrder.id : matchedReadyMadeOrder.id;

    // Idempotency guard: prevent duplicate payment rows & status history on callback refresh or IPN replay
    const alreadyRecorded = d.payments.some(
      p =>
        p.order_id === targetOrderId &&
        (p.status === 'paid' || p.status === 'advance_paid') &&
        ((effectiveTrxId && p.provider_txn_id === effectiveTrxId) || (val_id && p.raw_response?.val_id === val_id))
    );
    const alreadyFinalized = matchedOrder
      ? isFinalizedPaymentStatus(matchedOrder.paymentStatus)
      : isFinalizedPaymentStatus(matchedReadyMadeOrder?.payment_status);

    if (alreadyRecorded || alreadyFinalized) {
      if (matchedOrder) {
        wasAdvancePaid = matchedOrder.paymentStatus === 'advance_paid';
        finalBalanceDue = Number(matchedOrder.balanceDue || 0);
      } else if (matchedReadyMadeOrder) {
        wasAdvancePaid = matchedReadyMadeOrder.payment_status === 'advance_paid';
        finalBalanceDue = Number(matchedReadyMadeOrder.balance_due || 0);
      }
      return;
    }

    // Authoritative server-side amount verification (prevent underpayment / callback tampering)
    const expectedPayable = matchedOrder
      ? Number(matchedOrder.payableAmount || matchedOrder.grandTotal || 0)
      : Number(matchedReadyMadeOrder.payable_amount || matchedReadyMadeOrder.total || 0);
    if (!Number.isFinite(verifiedAmount) || verifiedAmount <= 0 || verifiedAmount + 1 < expectedPayable) {
      amountMismatch = true;
      return;
    }

    if (matchedOrder) {
      if (matchedOrder.inventoryRestocked) {
        const rededuct = redeductBespokeOrderInventory(d, matchedOrder, 'Online Payment Retry Succeeded');
        if (!rededuct.ok) {
          stockRetryError = rededuct.error || 'Insufficient inventory to complete order.';
          return;
        }
      }

      const orderGrandTotal = Number(matchedOrder.grandTotal || 0);
      const isPartialAdvance =
        (advanceType === 'advance' || matchedOrder.advanceOption === 'advance') &&
        verifiedAmount > 0 &&
        verifiedAmount < orderGrandTotal;
      const nextPayStatus = isPartialAdvance ? 'advance_paid' : 'paid';
      const nextBalance = isPartialAdvance ? Math.max(0, Math.round(orderGrandTotal - verifiedAmount)) : 0;

      wasAdvancePaid = isPartialAdvance;
      finalBalanceDue = nextBalance;

      matchedOrder.paymentStatus = nextPayStatus;
      matchedOrder.advancePaid = verifiedAmount;
      matchedOrder.balanceDue = nextBalance;
      matchedOrder.advanceOption = isPartialAdvance ? 'advance' : 'full';

      matchedOrder.paymentMethod = 'sslcommerz';
      matchedOrder.paymentTrxId = effectiveTrxId;
      matchedOrder.cardType = valData.card_type || payload.card_type;
      matchedOrder.cardIssuer = valData.card_issuer;

      // Reactivate order if retrying after a previous failed/cancelled attempt
      const isShopFabricOrder =
        matchedOrder.fabricSource === 'shop_fabric' || matchedOrder.fabricDetails?.fabricSource === 'shop_fabric';
      if (matchedOrder.currentStage === 'cancelled' || matchedOrder.status === 'cancelled') {
        matchedOrder.currentStage = isShopFabricOrder ? 'cutting_in_progress' : 'pickup_scheduled';
        matchedOrder.status = isShopFabricOrder ? 'cutting_in_progress' : 'active';
      } else if (
        isShopFabricOrder &&
        (matchedOrder.currentStage === 'fabric_received' || matchedOrder.currentStage === 'fabric_received_at_shop')
      ) {
        matchedOrder.currentStage = 'cutting_in_progress';
        matchedOrder.status = 'cutting_in_progress';
      }

      // Status history entry
      if (!matchedOrder.statusHistory) matchedOrder.statusHistory = [];
      matchedOrder.statusHistory.push({
        stage: matchedOrder.currentStage,
        timestamp: new Date().toISOString(),
        noteEn: isPartialAdvance
          ? `Online advance of ৳${verifiedAmount} confirmed via SSLCommerz (Remaining COD: ৳${nextBalance}, TrxID: ${matchedOrder.paymentTrxId})`
          : `Online payment of ৳${verifiedAmount} confirmed via SSLCommerz (${valData.card_type || 'Payment Gateway'}, TrxID: ${matchedOrder.paymentTrxId})`,
        noteBn: isPartialAdvance
          ? `অগ্রিম অনলাইন পেমেন্ট ৳${verifiedAmount} সফল হয়েছে (ডেলিভারিতে বাকি COD: ৳${nextBalance}, TrxID: ${matchedOrder.paymentTrxId})`
          : `পেমেন্ট সফল হয়েছে ৳${verifiedAmount} (এসএসএলকমার্জ ট্রানজেকশন: ${matchedOrder.paymentTrxId})`,
      });

      const paymentRow: Payment = {
        id: `pay-${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 6)}`,
        order_id: matchedOrder.id,
        provider: 'sslcommerz',
        provider_txn_id: effectiveTrxId,
        amount: verifiedAmount,
        status: nextPayStatus,
        raw_response: valData,
        created_at: new Date().toISOString(),
      };
      d.payments.unshift(paymentRow);

      const smsTemplate = isPartialAdvance
        ? `অগ্রিম পেমেন্ট সফল হয়েছে ৳${verifiedAmount}। ডেলিভারির সময় বাকি ৳${nextBalance} (COD)। অর্ডার নং: ${matchedOrder.orderNumber}। ডিজিটাল দর্জিতে আপনার অর্ডারটি এখন প্রস্তুত করা হচ্ছে।`
        : `পেমেন্ট সফল হয়েছে ৳${verifiedAmount}। অর্ডার নং: ${matchedOrder.orderNumber}। ডিজিটাল দর্জিতে আপনার অর্ডারটি এখন প্রস্তুত করা হচ্ছে।`;
      const notification: Notification = {
        id: `notif-${Date.now().toString(36)}`,
        order_id: matchedOrder.id,
        channel: 'sms',
        recipient: matchedOrder.customerPhone || matchedOrder.pickupAddress?.phone || '01700000000',
        template: smsTemplate,
        status: 'sent',
        sent_at: new Date().toISOString(),
      };
      d.notifications.unshift(notification);

      const relOrder = d.relational_orders?.find(ro => ro.order_number === matchedOrder.orderNumber || ro.id === matchedOrder.id);
      if (relOrder) {
        relOrder.payment_status = nextPayStatus;
        relOrder.updated_at = new Date().toISOString();
      }
    } else if (matchedReadyMadeOrder) {
      if ((matchedReadyMadeOrder as any).inventoryRestocked) {
        const rededuct = redeductReadyMadeOrderInventory(d, matchedReadyMadeOrder, 'Online Payment Retry Succeeded');
        if (!rededuct.ok) {
          stockRetryError = rededuct.error || 'Insufficient inventory to complete order.';
          return;
        }
      }

      const rmGrandTotal = Number(matchedReadyMadeOrder.total || 0);
      const isPartialAdvance =
        (advanceType === 'advance' || matchedReadyMadeOrder.advance_option === 'advance') &&
        verifiedAmount > 0 &&
        verifiedAmount < rmGrandTotal;
      const nextPayStatus = isPartialAdvance ? 'advance_paid' : 'paid';
      const nextBalance = isPartialAdvance ? Math.max(0, Math.round(rmGrandTotal - verifiedAmount)) : 0;

      wasAdvancePaid = isPartialAdvance;
      finalBalanceDue = nextBalance;

      matchedReadyMadeOrder.payment_status = nextPayStatus;
      matchedReadyMadeOrder.advance_paid = verifiedAmount;
      matchedReadyMadeOrder.balance_due = nextBalance;
      matchedReadyMadeOrder.advance_option = isPartialAdvance ? 'advance' : 'full';
      matchedReadyMadeOrder.order_status = 'Confirmed';
      const resolvedGatewayCardType =
        payload.card_type && (!valData.card_type || valData.card_type === 'SSLCommerz Sandbox Test Gateway')
          ? payload.card_type
          : valData.card_type || payload.card_type;
      matchedReadyMadeOrder.payment_method = normalizeReadyMadePaymentMethod(resolvedGatewayCardType);
      (matchedReadyMadeOrder as any).payment_gateway = resolvedGatewayCardType || 'sslcommerz';
      matchedReadyMadeOrder.payment_trx_id = effectiveTrxId;
      matchedReadyMadeOrder.updated_at = new Date().toISOString();

      if (!matchedReadyMadeOrder.status_history) matchedReadyMadeOrder.status_history = [];
      matchedReadyMadeOrder.status_history.push({
        status: 'Confirmed',
        timestamp: new Date().toISOString(),
        note: isPartialAdvance
          ? `Online advance of ৳${verifiedAmount} confirmed via SSLCommerz (Remaining COD: ৳${nextBalance}, TrxID: ${matchedReadyMadeOrder.payment_trx_id})`
          : `Online payment of ৳${verifiedAmount} confirmed via SSLCommerz (${valData.card_type || 'Payment Gateway'}, TrxID: ${matchedReadyMadeOrder.payment_trx_id})`
      });

      // Synchronize any linked child workshop tailoring orders created from a Mixed Cart
      const advancePct = Number(matchedReadyMadeOrder.advance_percent || 50);
      for (const childOrder of d.orders) {
        if (childOrder.parentCartOrderNumber === matchedReadyMadeOrder.order_number) {
          const isChildShopFab =
            childOrder.fabricSource === 'shop_fabric' || childOrder.fabricDetails?.fabricSource === 'shop_fabric';
          if (childOrder.currentStage === 'cancelled' || childOrder.status === 'cancelled') {
            childOrder.currentStage = isChildShopFab ? 'cutting_in_progress' : 'pickup_scheduled';
            childOrder.status = isChildShopFab ? 'cutting_in_progress' : 'active';
          }
          if (isPartialAdvance) {
            if (isChildShopFab) {
              const childAdv = Math.min(
                Number(childOrder.grandTotal || 0),
                Math.round((Number(childOrder.grandTotal || 0) * advancePct) / 100)
              );
              childOrder.paymentStatus = 'advance_paid';
              childOrder.paymentMethod = 'sslcommerz';
              childOrder.paymentTrxId = effectiveTrxId;
              childOrder.advanceOption = 'advance';
              childOrder.advancePaid = childAdv;
              childOrder.balanceDue = Math.max(0, Number(childOrder.grandTotal || 0) - childAdv);
            } else {
              childOrder.paymentStatus = 'cod_pending';
              childOrder.paymentMethod = 'cod';
              childOrder.advancePaid = 0;
              childOrder.balanceDue = Number(childOrder.grandTotal || 0);
            }
          } else {
            childOrder.paymentStatus = 'paid';
            childOrder.paymentMethod = 'sslcommerz';
            childOrder.paymentTrxId = effectiveTrxId;
            childOrder.advancePaid = childOrder.grandTotal;
            childOrder.balanceDue = 0;
          }
          if (!childOrder.statusHistory) childOrder.statusHistory = [];
          childOrder.statusHistory.push({
            stage: childOrder.currentStage,
            timestamp: new Date().toISOString(),
            noteEn: isPartialAdvance && isChildShopFab
              ? `Online advance confirmed via parent cart order #${matchedReadyMadeOrder.order_number} (TrxID: ${effectiveTrxId})`
              : `Online payment confirmed via parent cart order #${matchedReadyMadeOrder.order_number} (TrxID: ${effectiveTrxId})`,
            noteBn: isPartialAdvance && isChildShopFab
              ? `প্যারেন্ট কার্ট অর্ডার #${matchedReadyMadeOrder.order_number}-এর মাধ্যমে অগ্রিম পেমেন্ট নিশ্চিত হয়েছে।`
              : `প্যারেন্ট কার্ট অর্ডার #${matchedReadyMadeOrder.order_number}-এর মাধ্যমে অনলাইন পেমেন্ট নিশ্চিত হয়েছে।`
          });
        }
      }

      const paymentRow: Payment = {
        id: `pay-${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 6)}`,
        order_id: matchedReadyMadeOrder.id,
        provider: 'sslcommerz',
        provider_txn_id: effectiveTrxId,
        amount: verifiedAmount,
        status: nextPayStatus,
        raw_response: valData,
        created_at: new Date().toISOString(),
      };
      d.payments.unshift(paymentRow);

      const smsTemplate = isPartialAdvance
        ? `অগ্রিম পেমেন্ট সফল হয়েছে ৳${verifiedAmount}। ডেলিভারির সময় বাকি ৳${nextBalance} (COD)। অর্ডার নং: ${matchedReadyMadeOrder.order_number}। ডিজিটাল দর্জিতে আপনার অর্ডারটি কনফার্ম করা হয়েছে।`
        : `পেমেন্ট সফল হয়েছে ৳${verifiedAmount}। অর্ডার নং: ${matchedReadyMadeOrder.order_number}। ডিজিটাল দর্জিতে আপনার অর্ডারটি কনফার্ম করা হয়েছে।`;
      const notification: Notification = {
        id: `notif-${Date.now().toString(36)}`,
        order_id: matchedReadyMadeOrder.id,
        channel: 'sms',
        recipient: matchedReadyMadeOrder.customer_phone || '01700000000',
        template: smsTemplate,
        status: 'sent',
        sent_at: new Date().toISOString(),
      };
      d.notifications.unshift(notification);
    }
  });

  if (notFound) {
    return res.redirect(`/order/${orderNumber || 'unknown'}/failed?reason=order_not_found`);
  }

  const failedRedirectNum = matchedReadyMadeOrder?.order_number || matchedOrder?.orderNumber || orderNumber || 'failed';
  const failedRedirectPhone = matchedReadyMadeOrder?.customer_phone || matchedOrder?.customerPhone || matchedOrder?.pickupAddress?.phone || '';
  const failedRedirectDistrict = matchedReadyMadeOrder?.district ||
    (matchedOrder?.deliverySameAsPickup === false ? matchedOrder?.deliveryAddress?.district : matchedOrder?.pickupAddress?.district) || '';
  const failedExtraQuery = `${failedRedirectPhone ? `&phone=${encodeURIComponent(failedRedirectPhone)}` : ''}${failedRedirectDistrict ? `&district=${encodeURIComponent(failedRedirectDistrict)}` : ''}`;

  if (amountMismatch) {
    console.error('Payment amount mismatch rejected for order:', failedRedirectNum, 'verifiedAmount:', verifiedAmount);
    return res.redirect(`/order/${failedRedirectNum}/failed?reason=validation_rejected&error=${encodeURIComponent('Verified payment amount does not match the order payable total.')}${failedExtraQuery}`);
  }

  if (stockRetryError) {
    console.error('Payment retry aborted due to insufficient stock for order:', failedRedirectNum, stockRetryError);
    return res.redirect(`/order/${failedRedirectNum}/failed?reason=out_of_stock&error=${encodeURIComponent(stockRetryError)}${failedExtraQuery}`);
  }

  const liveOrder = matchedOrder || matchedReadyMadeOrder;
  if (liveOrder) {
    const liveStage = matchedOrder ? matchedOrder.currentStage : 'fabric_received_at_shop';
    broadcastServerNotification(
      {
        id: `notif-pay-${Date.now().toString(36)}`,
        orderId: liveOrder.id,
        orderNumber: liveOrder.orderNumber || liveOrder.order_number,
        customerPhone: liveOrder.customerPhone || liveOrder.pickupAddress?.phone || liveOrder.customer_phone,
        customerEmail: liveOrder.customerEmail || liveOrder.customer_email,
        customerName: liveOrder.customerName || liveOrder.customer_name,
        stage: liveStage,
        stageTitleEn: wasAdvancePaid ? 'Advance Payment Confirmed' : 'Payment Confirmed',
        stageTitleBn: wasAdvancePaid ? 'অগ্রিম পেমেন্ট নিশ্চিত হয়েছে' : 'পেমেন্ট নিশ্চিত হয়েছে',
        messageEn: wasAdvancePaid
          ? `Online advance of ৳${verifiedAmount} confirmed for order #${liveOrder.orderNumber || liveOrder.order_number} (COD due: ৳${finalBalanceDue}).`
          : `Online payment of ৳${verifiedAmount} confirmed for order #${liveOrder.orderNumber || liveOrder.order_number}.`,
        messageBn: wasAdvancePaid
          ? `অর্ডার #${liveOrder.orderNumber || liveOrder.order_number}-এর জন্য ৳${verifiedAmount} অগ্রিম পেমেন্ট নিশ্চিত হয়েছে (ডেলিভারিতে বাকি: ৳${finalBalanceDue})।`
          : `অর্ডার #${liveOrder.orderNumber || liveOrder.order_number}-এর জন্য ৳${verifiedAmount} পেমেন্ট নিশ্চিত হয়েছে।`,
        timestamp: new Date().toISOString(),
        read: false,
        iconType: 'ready'
      },
      liveOrder
    );
  }

  const redirectOrderNumber = matchedReadyMadeOrder?.order_number || matchedOrder?.orderNumber || orderNumber || 'success';
  const trxId = valData.bank_tran_id || valData.tran_id || tran_id || '';
  const redirectPhone = matchedReadyMadeOrder?.customer_phone || matchedOrder?.customerPhone || matchedOrder?.pickupAddress?.phone || '';
  const advanceQuery = wasAdvancePaid ? `&advance_type=advance&balance_due=${finalBalanceDue}` : '';
  return res.redirect(`/order/${redirectOrderNumber}/success?tran_id=${encodeURIComponent(trxId)}&amount=${verifiedAmount}${advanceQuery}${redirectPhone ? `&phone=${encodeURIComponent(redirectPhone)}` : ''}`);
}

/**
 * POST /api/payment/success
 * SSLCommerz Gateway redirects user here via POST after payment.
 */
paymentRouter.post('/success', async (req: Request, res: Response) => {
  try {
    await processSuccessfulPayment(req.body, res);
  } catch (err: any) {
    console.error('Payment success handler error:', err);
    res.redirect(`/order/error/failed?reason=${encodeURIComponent(err.message)}`);
  }
});

/**
 * GET /api/payment/success (Fallback)
 */
paymentRouter.get('/success', async (req: Request, res: Response) => {
  try {
    await processSuccessfulPayment(req.query, res);
  } catch (err: any) {
    console.error('Payment success handler error:', err);
    res.redirect(`/order/error/failed?reason=${encodeURIComponent(err.message)}`);
  }
});

/**
 * POST /api/payment/fail
 * SSLCommerz callback when payment fails.
 */
paymentRouter.post('/fail', (req: Request, res: Response) => {
  const { tran_id, value_a, error } = req.body;
  const orderNumber = value_a;
  let failPhone = '';
  let failDistrict = '';
  let failAdvanceType = '';

  // Require matching active tran_id and never cancel an already-paid or advance-paid order
  if (tran_id && typeof tran_id === 'string') {
    db.mutate(d => {
      const order = d.orders.find(o => o.latestTranId && o.latestTranId === tran_id);
      if (order) {
        failPhone = order.customerPhone || order.pickupAddress?.phone || '';
        failDistrict =
          order.deliverySameAsPickup === false && order.deliveryAddress?.district
            ? order.deliveryAddress.district
            : order.deliveryAddress?.district || order.pickupAddress?.district || '';
        failAdvanceType = order.advanceOption || '';
        if (isFinalizedPaymentStatus(order.paymentStatus)) {
          return;
        }
        order.paymentStatus = 'failed';
        order.currentStage = 'cancelled';
        order.status = 'cancelled';
        restoreBespokeOrderInventory(d, order, 'Online Payment Failed');
        if (!order.statusHistory) order.statusHistory = [];
        order.statusHistory.push({
          stage: 'cancelled',
          timestamp: new Date().toISOString(),
          noteEn: `Online payment attempt failed via SSLCommerz: ${error || 'Declined'}. Inventory restored.`,
          noteBn: `এসএসএলকমার্জ পেমেন্ট ব্যর্থ হয়েছে: ${error || 'প্রত্যাখ্যাত'}। স্টক পুনরুদ্ধার করা হয়েছে।`,
        });

        d.payments.unshift({
          id: `pay-${Date.now().toString(36)}`,
          order_id: order.id,
          provider: 'sslcommerz',
          provider_txn_id: tran_id,
          amount: Number(req.body.amount || order.payableAmount || order.grandTotal || 0),
          status: 'failed',
          raw_response: req.body,
          created_at: new Date().toISOString(),
        });
      } else if (d.ready_made_orders) {
        const rmo = d.ready_made_orders.find(ro => (ro as any).latest_tran_id && (ro as any).latest_tran_id === tran_id);
        if (rmo) {
          failPhone = rmo.customer_phone || '';
          failDistrict = rmo.district || '';
          failAdvanceType = rmo.advance_option || '';
          if (isFinalizedPaymentStatus(rmo.payment_status)) {
            return;
          }
          rmo.payment_status = 'failed';
          rmo.order_status = 'Cancelled';
          restoreReadyMadeOrderInventory(d, rmo, 'Online Payment Failed');
          for (const childOrder of d.orders) {
            if (childOrder.parentCartOrderNumber === rmo.order_number) {
              childOrder.paymentStatus = 'failed';
              childOrder.currentStage = 'cancelled';
              childOrder.status = 'cancelled';
              restoreBespokeOrderInventory(d, childOrder, 'Parent Cart Online Payment Failed');
              if (!childOrder.statusHistory) childOrder.statusHistory = [];
              childOrder.statusHistory.push({
                stage: 'cancelled',
                timestamp: new Date().toISOString(),
                noteEn: `Parent cart payment failed for #${rmo.order_number}. Order cancelled and inventory restored.`,
                noteBn: `প্যারেন্ট কার্ট অর্ডার #${rmo.order_number}-এর পেমেন্ট ব্যর্থ হওয়ায় অর্ডার বাতিল ও স্টক পুনরুদ্ধার করা হয়েছে।`,
              });
            }
          }
          d.payments.unshift({
            id: generateId('pay'),
            order_id: rmo.id,
            provider: 'sslcommerz',
            provider_txn_id: tran_id,
            amount: Number(req.body.amount || rmo.payable_amount || rmo.total || 0),
            status: 'failed',
            raw_response: req.body,
            created_at: new Date().toISOString(),
          });
        }
      }
    });
  }

  const redirectNumber = orderNumber || (tran_id ? String(tran_id).split('-')[0] : 'failed');
  const safeSegment = encodeSafeRedirectSegment(redirectNumber, 'failed');
  const retryToken = failPhone ? issuePaymentRetryToken(redirectNumber, failPhone) : '';
  const queryParts = [
    `reason=payment_failed`,
    `error=${encodeURIComponent(error || 'Transaction Declined')}`,
    ...(retryToken ? [`retry_token=${encodeURIComponent(retryToken)}`] : []),
    ...(failDistrict ? [`district=${encodeURIComponent(failDistrict)}`] : []),
    ...(failAdvanceType ? [`advance_type=${encodeURIComponent(failAdvanceType)}`] : []),
  ];
  res.redirect(`/order/${safeSegment}/failed?${queryParts.join('&')}`);
});

paymentRouter.get('/fail', (req: Request, res: Response) => {
  const { value_a, error } = req.query;
  const safeSegment = encodeSafeRedirectSegment(typeof value_a === 'string' ? value_a : '', 'failed');
  res.redirect(`/order/${safeSegment}/failed?reason=payment_failed&error=${encodeURIComponent((error as string) || 'Transaction Declined')}`);
});

/**
 * POST /api/payment/cancel
 * SSLCommerz callback when customer cancels payment.
 */
paymentRouter.post('/cancel', (req: Request, res: Response) => {
  const { tran_id, value_a } = req.body;
  const orderNumber = value_a;
  let cancelPhone = '';
  let cancelDistrict = '';
  let cancelAdvanceType = '';

  // Require matching active tran_id and never cancel an already-paid or advance-paid order
  if (tran_id && typeof tran_id === 'string') {
    db.mutate(d => {
      const order = d.orders.find(o => o.latestTranId && o.latestTranId === tran_id);
      if (order) {
        cancelPhone = order.customerPhone || order.pickupAddress?.phone || '';
        cancelDistrict =
          order.deliverySameAsPickup === false && order.deliveryAddress?.district
            ? order.deliveryAddress.district
            : order.deliveryAddress?.district || order.pickupAddress?.district || '';
        cancelAdvanceType = order.advanceOption || '';
        if (isFinalizedPaymentStatus(order.paymentStatus)) {
          return;
        }
        order.paymentStatus = 'cancelled';
        order.currentStage = 'cancelled';
        order.status = 'cancelled';
        restoreBespokeOrderInventory(d, order, 'Online Payment Cancelled by Customer');
        if (!order.statusHistory) order.statusHistory = [];
        order.statusHistory.push({
          stage: 'cancelled',
          timestamp: new Date().toISOString(),
          noteEn: 'Online payment cancelled by customer at payment gateway. Inventory restored.',
          noteBn: 'গ্রাহক দ্বারা পেমেন্ট গেটওয়েতে লেনদেন বাতিল করা হয়েছে। স্টক পুনরুদ্ধার করা হয়েছে।',
        });

        d.payments.unshift({
          id: generateId('pay'),
          order_id: order.id,
          provider: 'sslcommerz',
          provider_txn_id: tran_id,
          amount: Number(req.body.amount || order.payableAmount || order.grandTotal || 0),
          status: 'cancelled',
          raw_response: req.body,
          created_at: new Date().toISOString(),
        });
      } else if (d.ready_made_orders) {
        const rmo = d.ready_made_orders.find(ro => (ro as any).latest_tran_id && (ro as any).latest_tran_id === tran_id);
        if (rmo) {
          cancelPhone = rmo.customer_phone || '';
          cancelDistrict = rmo.district || '';
          cancelAdvanceType = rmo.advance_option || '';
          if (isFinalizedPaymentStatus(rmo.payment_status)) {
            return;
          }
          rmo.payment_status = 'cancelled';
          rmo.order_status = 'Cancelled';
          restoreReadyMadeOrderInventory(d, rmo, 'Online Payment Cancelled by Customer');
          for (const childOrder of d.orders) {
            if (childOrder.parentCartOrderNumber === rmo.order_number) {
              childOrder.paymentStatus = 'cancelled';
              childOrder.currentStage = 'cancelled';
              childOrder.status = 'cancelled';
              restoreBespokeOrderInventory(d, childOrder, 'Parent Cart Online Payment Cancelled by Customer');
              if (!childOrder.statusHistory) childOrder.statusHistory = [];
              childOrder.statusHistory.push({
                stage: 'cancelled',
                timestamp: new Date().toISOString(),
                noteEn: `Parent cart payment cancelled by customer for #${rmo.order_number}. Inventory restored.`,
                noteBn: `গ্রাহক প্যারেন্ট কার্ট অর্ডার #${rmo.order_number}-এর পেমেন্ট বাতিল করায় স্টক পুনরুদ্ধার করা হয়েছে।`,
              });
            }
          }
          d.payments.unshift({
            id: generateId('pay'),
            order_id: rmo.id,
            provider: 'sslcommerz',
            provider_txn_id: tran_id,
            amount: Number(req.body.amount || rmo.payable_amount || rmo.total || 0),
            status: 'cancelled',
            raw_response: req.body,
            created_at: new Date().toISOString(),
          });
        }
      }
    });
  }

  const redirectNumber = orderNumber || (tran_id ? String(tran_id).split('-')[0] : 'cancelled');
  const safeSegment = encodeSafeRedirectSegment(redirectNumber, 'cancelled');
  const retryToken = cancelPhone ? issuePaymentRetryToken(redirectNumber, cancelPhone) : '';
  const queryParts = [
    `reason=payment_cancelled`,
    ...(retryToken ? [`retry_token=${encodeURIComponent(retryToken)}`] : []),
    ...(cancelDistrict ? [`district=${encodeURIComponent(cancelDistrict)}`] : []),
    ...(cancelAdvanceType ? [`advance_type=${encodeURIComponent(cancelAdvanceType)}`] : []),
  ];
  res.redirect(`/order/${safeSegment}/failed?${queryParts.join('&')}`);
});

paymentRouter.get('/cancel', (req: Request, res: Response) => {
  const { value_a } = req.query;
  const safeSegment = encodeSafeRedirectSegment(typeof value_a === 'string' ? value_a : '', 'cancelled');
  res.redirect(`/order/${safeSegment}/failed?reason=payment_cancelled`);
});

/**
 * POST /api/payment/ipn
 * Instant Payment Notification webhook from SSLCommerz.
 * Handles both bespoke orders and Ready-Made / mixed-cart orders (plus linked child orders).
 */
paymentRouter.post('/ipn', async (req: Request, res: Response) => {
  const { val_id, tran_id, status, value_a, value_b, value_c, amount } = req.body;
  console.log(`[SSLCommerz IPN] received for tran_id: ${tran_id}, status: ${status}, val_id: ${val_id}`);

  if (val_id && tran_id && (status === 'VALID' || status === 'VALIDATED')) {
    const validation = await sslcommerz.validatePayment(val_id, amount, tran_id);
    if (validation.isValid) {
      const valData = validation.data;
      const effectiveTrxId = valData.bank_tran_id || valData.tran_id || tran_id;
      const verifiedAmount = parseFloat(valData.amount || amount || '0') || 0;

      db.mutate(d => {
        const order = d.orders.find(o => o.latestTranId && o.latestTranId === tran_id);
        const rmo = !order
          ? (d.ready_made_orders || []).find(ro => (ro as any).latest_tran_id && (ro as any).latest_tran_id === tran_id)
          : null;

        const targetId = order ? order.id : rmo?.id;
        if (!targetId) return;

        const alreadyRecorded = d.payments.some(
          p =>
            p.order_id === targetId &&
            (p.status === 'paid' || p.status === 'advance_paid') &&
            ((effectiveTrxId && p.provider_txn_id === effectiveTrxId) || (val_id && p.raw_response?.val_id === val_id))
        );
        const alreadyFinalized = order
          ? isFinalizedPaymentStatus(order.paymentStatus)
          : isFinalizedPaymentStatus(rmo?.payment_status);
        if (alreadyRecorded || alreadyFinalized) return;

        // Authoritative amount verification for IPN
        const expectedIpnPayable = order
          ? Number(order.payableAmount || order.grandTotal || 0)
          : Number(rmo!.payable_amount || rmo!.total || 0);
        if (!Number.isFinite(verifiedAmount) || verifiedAmount <= 0 || verifiedAmount + 1 < expectedIpnPayable) {
          console.error('[SSLCommerz IPN] Amount mismatch rejected:', targetId, verifiedAmount, expectedIpnPayable);
          return;
        }

        if (order) {
          if (order.inventoryRestocked) {
            const rededuct = redeductBespokeOrderInventory(d, order, 'IPN Payment Confirmation');
            if (!rededuct.ok) {
              console.error('[SSLCommerz IPN] Stock rededuct failed for order:', order.orderNumber, rededuct.error);
              return;
            }
          }
          const isShopFab = order.fabricSource === 'shop_fabric' || order.fabricDetails?.fabricSource === 'shop_fabric';
          if (order.currentStage === 'cancelled' || order.status === 'cancelled') {
            order.currentStage = isShopFab ? 'cutting_in_progress' : 'pickup_scheduled';
            order.status = isShopFab ? 'cutting_in_progress' : 'active';
          }
          const orderGrandTotal = Number(order.grandTotal || 0);
          const isPartialAdvance =
            (value_c === 'advance' || order.advanceOption === 'advance') &&
            verifiedAmount > 0 &&
            verifiedAmount < orderGrandTotal;
          const nextPayStatus = isPartialAdvance ? 'advance_paid' : 'paid';
          const nextBalance = isPartialAdvance ? Math.max(0, Math.round(orderGrandTotal - verifiedAmount)) : 0;

          order.paymentStatus = nextPayStatus;
          order.paymentMethod = 'sslcommerz';
          order.paymentTrxId = effectiveTrxId;
          order.advancePaid = verifiedAmount || orderGrandTotal;
          order.balanceDue = nextBalance;

          d.payments.unshift({
            id: `pay-${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 6)}`,
            order_id: order.id,
            provider: 'sslcommerz',
            provider_txn_id: effectiveTrxId,
            amount: verifiedAmount || orderGrandTotal,
            status: nextPayStatus,
            raw_response: valData,
            created_at: new Date().toISOString(),
          });
          const relOrder = d.relational_orders?.find(ro => ro.order_number === order.orderNumber || ro.id === order.id);
          if (relOrder) {
            relOrder.payment_status = nextPayStatus;
            relOrder.updated_at = new Date().toISOString();
          }
        } else if (rmo) {
          if ((rmo as any).inventoryRestocked) {
            const rededuct = redeductReadyMadeOrderInventory(d, rmo, 'IPN Payment Confirmation');
            if (!rededuct.ok) {
              console.error('[SSLCommerz IPN] Stock rededuct failed for RM order:', rmo.order_number, rededuct.error);
              return;
            }
          }
          const rmGrandTotal = Number(rmo.total || 0);
          const isPartialAdvance =
            (value_c === 'advance' || rmo.advance_option === 'advance') &&
            verifiedAmount > 0 &&
            verifiedAmount < rmGrandTotal;
          const nextPayStatus = isPartialAdvance ? 'advance_paid' : 'paid';
          const nextBalance = isPartialAdvance ? Math.max(0, Math.round(rmGrandTotal - verifiedAmount)) : 0;

          rmo.payment_status = nextPayStatus;
          rmo.advance_paid = verifiedAmount || rmGrandTotal;
          rmo.balance_due = nextBalance;
          rmo.order_status = 'Confirmed';
          const resolvedIpnCardType =
            req.body?.card_type && (!valData.card_type || valData.card_type === 'SSLCommerz Sandbox Test Gateway')
              ? req.body.card_type
              : valData.card_type || req.body?.card_type;
          rmo.payment_method = normalizeReadyMadePaymentMethod(resolvedIpnCardType);
          (rmo as any).payment_gateway = resolvedIpnCardType || 'sslcommerz';
          (rmo as any).payment_trx_id = effectiveTrxId;
          rmo.updated_at = new Date().toISOString();
          rmo.status_history = rmo.status_history || [];
          rmo.status_history.push({
            status: 'Confirmed',
            timestamp: new Date().toISOString(),
            note: isPartialAdvance
              ? `Online advance of ৳${verifiedAmount} confirmed via SSLCommerz IPN (Remaining COD: ৳${nextBalance}, TrxID: ${effectiveTrxId})`
              : `Online payment confirmed via SSLCommerz IPN (TrxID: ${effectiveTrxId})`
          });

          const advancePct = Number(rmo.advance_percent || 50);
          for (const childOrder of d.orders) {
            if (childOrder.parentCartOrderNumber === rmo.order_number) {
              const isChildShopFab = childOrder.fabricSource === 'shop_fabric' || childOrder.fabricDetails?.fabricSource === 'shop_fabric';
              if (childOrder.currentStage === 'cancelled' || childOrder.status === 'cancelled') {
                childOrder.currentStage = isChildShopFab ? 'cutting_in_progress' : 'pickup_scheduled';
                childOrder.status = isChildShopFab ? 'cutting_in_progress' : 'active';
              }
              if (isPartialAdvance) {
                if (isChildShopFab) {
                  const childAdv = Math.min(
                    Number(childOrder.grandTotal || 0),
                    Math.round((Number(childOrder.grandTotal || 0) * advancePct) / 100)
                  );
                  childOrder.paymentStatus = 'advance_paid';
                  childOrder.paymentMethod = 'sslcommerz';
                  childOrder.paymentTrxId = effectiveTrxId;
                  childOrder.advanceOption = 'advance';
                  childOrder.advancePaid = childAdv;
                  childOrder.balanceDue = Math.max(0, Number(childOrder.grandTotal || 0) - childAdv);
                } else {
                  childOrder.paymentStatus = 'cod_pending';
                  childOrder.paymentMethod = 'cod';
                  childOrder.advancePaid = 0;
                  childOrder.balanceDue = Number(childOrder.grandTotal || 0);
                }
              } else {
                childOrder.paymentStatus = 'paid';
                childOrder.paymentMethod = 'sslcommerz';
                childOrder.paymentTrxId = effectiveTrxId;
                childOrder.advancePaid = childOrder.grandTotal;
                childOrder.balanceDue = 0;
              }
            }
          }

          d.payments.unshift({
            id: `pay-${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 6)}`,
            order_id: rmo.id,
            provider: 'sslcommerz',
            provider_txn_id: effectiveTrxId,
            amount: verifiedAmount || rmGrandTotal,
            status: nextPayStatus,
            raw_response: valData,
            created_at: new Date().toISOString(),
          });
        }
      });
    }
  }

  res.status(200).send('IPN_RECEIVED');
});

/**
 * POST /api/payment/refund
 * Admin-only refund execution via SSLCommerz Refund API.
 */
paymentRouter.post('/refund', requireAdminOrManager, async (req: AuthenticatedRequest, res: Response) => {
  const { orderId, amount, reason } = req.body;

  if (!orderId) {
    return res.status(400).json({ error: 'Order ID is required to process refund.' });
  }

  const data = db.getData();
  const order = data.orders.find(o => o.id === orderId || o.orderNumber === orderId);
  const rmOrder = !order
    ? (data.ready_made_orders || []).find(ro => ro.id === orderId || ro.order_number === orderId)
    : null;

  if (!order && !rmOrder) {
    return res.status(404).json({ error: 'Order not found.' });
  }

  const targetId = order ? order.id : rmOrder!.id;
  const targetOrderNumber = order ? order.orderNumber : rmOrder!.order_number;
  const targetPhone = order
    ? (order.customerPhone || order.pickupAddress?.phone || '01700000000')
    : (rmOrder!.customer_phone || '01700000000');

  const refundAmount = Number(
    amount || (order ? (order.advancePaid || order.grandTotal) : rmOrder!.total)
  );
  if (refundAmount <= 0) {
    return res.status(400).json({ error: 'Refund amount must be greater than zero.' });
  }

  // Find SSLCommerz payment record
  const payment = data.payments.find(p => p.order_id === targetId && p.provider === 'sslcommerz' && p.status !== 'refunded');
  const bankTranId = payment?.provider_txn_id || (order ? order.paymentTrxId : (rmOrder as any)?.payment_trx_id);

  try {
    const refundResult = await sslcommerz.refund({
      bank_tran_id: bankTranId || `TEST-TRX-${targetOrderNumber}`,
      refund_amount: refundAmount,
      refund_remarks: reason || 'Customer requested refund / order cancelled by master tailor',
    });

    if (refundResult.success) {
      db.mutate(d => {
        if (order) {
          const o = d.orders.find(item => item.id === order.id);
          if (o) {
            o.paymentStatus = 'refunded';
            o.refundedAmount = refundAmount;
            o.currentStage = 'cancelled';
            o.status = 'cancelled';
            restoreBespokeOrderInventory(d, o, reason || 'Order Refunded via SSLCommerz');
            if (!o.statusHistory) o.statusHistory = [];
            o.statusHistory.push({
              stage: o.currentStage,
              timestamp: new Date().toISOString(),
              noteEn: `Refund of ৳${refundAmount} successfully processed via SSLCommerz (Ref ID: ${refundResult.refund_ref_id || 'N/A'}). Reason: ${reason || 'Customer request'}`,
              noteBn: `এসএসএলকমার্জের মাধ্যমে ৳${refundAmount} রিফান্ড সফলভাবে সম্পন্ন হয়েছে। কারণ: ${reason || 'গ্রাহকের অনুরোধ'}`,
            });
          }
        } else if (rmOrder) {
          const ro = (d.ready_made_orders || []).find(item => item.id === rmOrder.id);
          if (ro) {
            ro.payment_status = 'refunded';
            ro.order_status = 'Cancelled';
            restoreReadyMadeOrderInventory(d, ro, reason || 'Ready-Made Order Refunded via SSLCommerz');
            ro.status_history = ro.status_history || [];
            ro.status_history.push({
              status: 'Cancelled',
              timestamp: new Date().toISOString(),
              note: `Refund of ৳${refundAmount} processed via SSLCommerz (Ref ID: ${refundResult.refund_ref_id || 'N/A'}). Reason: ${reason || 'Customer request'}`,
            });
            ro.updated_at = new Date().toISOString();

            // Sync linked child tailoring orders created from a mixed cart
            for (const childOrder of d.orders) {
              if (childOrder.parentCartOrderNumber === ro.order_number) {
                childOrder.paymentStatus = 'refunded';
                childOrder.currentStage = 'cancelled';
                childOrder.status = 'cancelled';
                childOrder.inventoryRestocked = true;
                if (!childOrder.statusHistory) childOrder.statusHistory = [];
                childOrder.statusHistory.push({
                  stage: 'cancelled',
                  timestamp: new Date().toISOString(),
                  noteEn: `Parent cart order #${ro.order_number} refunded via SSLCommerz. Child tailoring order marked refunded.`,
                  noteBn: `প্যারেন্ট কার্ট অর্ডার #${ro.order_number} রিফান্ড হওয়ায় সংযুক্ত টেইলারিং অর্ডারটি রিফান্ডেড হিসেবে চিহ্নিত হয়েছে।`,
                });
              }
            }
          }
        }

        // Update payment table status
        const pay = d.payments.find(p => p.order_id === targetId);
        if (pay) {
          pay.status = 'refunded';
          pay.raw_response = { ...pay.raw_response, refund: refundResult };
        }

        // Trigger SMS notification
        const smsTemplate = `আপনার অর্ডারের রিফান্ড ৳${refundAmount} সফলভাবে প্রসেস করা হয়েছে। অর্ডার নং: ${targetOrderNumber}। ধন্যবাদ, ডিজিটাল দর্জি।`;
        d.notifications.unshift({
          id: `notif-${Date.now().toString(36)}`,
          order_id: targetId,
          channel: 'sms',
          recipient: targetPhone,
          template: smsTemplate,
          status: 'sent',
          sent_at: new Date().toISOString(),
        });
      });

      return res.json({
        success: true,
        message: `Refund of ৳${refundAmount} processed successfully.`,
        refundRefId: refundResult.refund_ref_id,
        orderId: targetId,
        orderNumber: targetOrderNumber,
      });
    }

    return res.status(400).json({
      success: false,
      error: refundResult.errorReason || 'SSLCommerz refund request declined.',
      raw: refundResult.raw,
    });
  } catch (err: any) {
    console.error('Error in refund handler:', err);
    return res.status(500).json({
      success: false,
      error: err.message || 'Internal server error processing refund.',
    });
  }
});

/**
 * PUT /api/payment/cod-collected/:orderId
 * Cash-on-Delivery collection marking by Admin or Delivery Rider upon delivery.
 */
paymentRouter.put('/cod-collected/:orderId', requirePermission('orders', 'edit'), (req: AuthenticatedRequest, res: Response) => {
  const { orderId } = req.params;
  const { amountCollected, notes } = req.body;

  let updatedOrder: any = null;
  let alreadyCollected = false;

  db.mutate(d => {
    const order: any = d.orders.find(o => o.id === orderId || o.orderNumber === orderId);
    if (order) {
      const normalizedStatus = String(order.paymentStatus || '').toLowerCase();
      const existingDue = Number(order.balanceDue ?? 0);
      if (
        ['paid', 'cod_collected', 'verified', 'completed'].includes(normalizedStatus) &&
        existingDue <= 0
      ) {
        alreadyCollected = true;
        updatedOrder = order;
        return;
      }

      const grandTotal = Number(order.grandTotal || order.totalPrice || 0);
      const existingPaid = Number(order.paidAmount ?? order.advancePaid ?? order.collectedAmount ?? 0);
      const computedDue =
        order.balanceDue !== undefined && order.balanceDue !== null
          ? Math.max(0, Number(order.balanceDue))
          : Math.max(0, grandTotal - existingPaid);
      const amount = Number(amountCollected || computedDue || grandTotal || 0);

      order.paymentStatus = 'cod_collected';
      order.balanceDue = 0;
      order.collectedAmount = Number(order.collectedAmount || 0) + amount;
      order.paidAmount = Math.max(grandTotal, existingPaid + amount);

      if (!order.statusHistory) order.statusHistory = [];
      order.statusHistory.push({
        stage: order.currentStage,
        timestamp: new Date().toISOString(),
        noteEn: `Cash on Delivery collected (৳${amount}) by courier/atelier. ${notes || ''}`,
        noteBn: `ক্যাশ অন ডেলিভারি (৳${amount}) সংগৃহীত হয়েছে।`,
      });

      // Insert cash payment row
      d.payments.unshift({
        id: `pay-${Date.now().toString(36)}`,
        order_id: order.id,
        provider: 'cash_on_delivery',
        provider_txn_id: `COD-${order.orderNumber}-${Date.now().toString(36)}`,
        amount,
        status: 'collected',
        raw_response: { collectedBy: req.user?.name || 'Staff', notes },
        created_at: new Date().toISOString(),
      });

      // Trigger SMS notification
      const smsTemplate = `আপনার অর্ডারের ক্যাশ অন ডেলিভারি পেমেন্ট ৳${amount} সংগৃহীত হয়েছে। অর্ডার নং: ${order.orderNumber}। ডিজিটাল দর্জি ব্যবহার করার জন্য ধন্যবাদ!`;
      d.notifications.unshift({
        id: `notif-${Date.now().toString(36)}`,
        order_id: order.id,
        channel: 'sms',
        recipient: order.customerPhone || order.pickupAddress?.phone || '01700000000',
        template: smsTemplate,
        status: 'sent',
        sent_at: new Date().toISOString(),
      });

      updatedOrder = order;
      return;
    }

    const rmOrder: any = (d.ready_made_orders || []).find(ro => ro.id === orderId || ro.order_number === orderId);
    if (rmOrder) {
      const normalizedRmPay = String(rmOrder.payment_status || '').toLowerCase();
      const existingRmDue = Number(rmOrder.balance_due ?? rmOrder.balanceDue ?? 0);
      if (['paid', 'cod_collected', 'verified', 'completed'].includes(normalizedRmPay) && existingRmDue <= 0) {
        alreadyCollected = true;
        updatedOrder = rmOrder;
        return;
      }

      const rmTotal = Number(rmOrder.total || 0);
      const existingRmPaid = Number(rmOrder.advance_paid ?? rmOrder.paidAmount ?? rmOrder.advancePaid ?? 0);
      const computedRmDue =
        rmOrder.balance_due !== undefined && rmOrder.balance_due !== null
          ? Math.max(0, Number(rmOrder.balance_due))
          : Math.max(0, rmTotal - existingRmPaid);
      const amount = Number(amountCollected || computedRmDue || rmTotal || 0);
      const finalRmPaid = Math.max(rmTotal, existingRmPaid + amount);

      rmOrder.payment_status = 'paid';
      rmOrder.advance_paid = finalRmPaid;
      rmOrder.balance_due = 0;
      rmOrder.paidAmount = finalRmPaid;
      rmOrder.balanceDue = 0;
      rmOrder.status_history = rmOrder.status_history || [];
      rmOrder.status_history.push({
        status: rmOrder.order_status,
        timestamp: new Date().toISOString(),
        note: `Cash on Delivery collected (৳${amount}) by ${req.user?.name || 'Staff'}. ${notes || ''}`
      });
      rmOrder.updated_at = new Date().toISOString();

      // Synchronize linked child workshop tailoring orders created from a mixed cart
      for (const childOrder of d.orders) {
        if (childOrder.parentCartOrderNumber === rmOrder.order_number) {
          const childTotal = Number(childOrder.grandTotal || 0);
          childOrder.paymentStatus = 'cod_collected';
          childOrder.balanceDue = 0;
          childOrder.paidAmount = childTotal;
          childOrder.collectedAmount = childTotal;
          if (!childOrder.statusHistory) childOrder.statusHistory = [];
          childOrder.statusHistory.push({
            stage: childOrder.currentStage,
            timestamp: new Date().toISOString(),
            noteEn: `Remaining Cash on Delivery collected via parent order #${rmOrder.order_number}.`,
            noteBn: `প্যারেন্ট অর্ডার #${rmOrder.order_number}-এর মাধ্যমে বাকি ক্যাশ অন ডেলিভারি সংগৃহীত হয়েছে।`,
          });
        }
      }

      d.payments.unshift({
        id: `pay-${Date.now().toString(36)}`,
        order_id: rmOrder.id,
        provider: 'cash_on_delivery',
        provider_txn_id: `COD-${rmOrder.order_number}-${Date.now().toString(36)}`,
        amount,
        status: 'collected',
        raw_response: { collectedBy: req.user?.name || 'Staff', notes },
        created_at: new Date().toISOString(),
      });

      updatedOrder = rmOrder;
    }
  });

  if (!updatedOrder) {
    return res.status(404).json({ error: 'Order not found.' });
  }

  res.json({
    message: alreadyCollected
      ? 'COD payment was already recorded as collected.'
      : 'COD payment recorded as collected.',
    alreadyCollected,
    order: updatedOrder,
  });
});
