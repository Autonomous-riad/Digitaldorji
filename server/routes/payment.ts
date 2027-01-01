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
import {
  phonesMatchStrict,
  generateId,
  normalizePhoneDigits,
  signOrderTrackToken,
  verifyOrderTrackToken,
} from '../lib/security';
import {
  requirePermission,
  requireAdminOrManager,
  requireCapability,
  getStaffRoleTier
} from '../lib/permissions';
import {
  isDeliveryStaffUser,
  isWorkshopStaffUser,
  isStopAssignedToRider
} from '../lib/staffScope';
import { broadcastServerNotification } from './realtime';
import { evaluateCodEligibility } from '../../src/utils/codEligibility';
import {
  calculateDirectShopFabricAdvance,
  calculateCartShopFabricAdvance,
} from '../../src/utils/shopFabricAdvance';
import { appendAuditLog } from '../lib/audit';
import {
  resolveCanonicalOrderState,
  applyCanonicalPaymentFields,
  applyCanonicalStageFields,
  capturePaymentSnapshot,
} from '../lib/orderIntegrity';
import { canCollectCodAtStage } from '../../src/utils/orderTransitions';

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

const PAYMENT_PENDING_TTL_MS = 45 * 60 * 1000; // 45 minutes

export function getManualAdvanceConfig(settings?: any) {
  const s = settings || db.getData().settings || {};
  const bkashNumber = String(s.manualBkashNumber || process.env.MANUAL_BKASH_NUMBER || '').trim();
  const nagadNumber = String(s.manualNagadNumber || process.env.MANUAL_NAGAD_NUMBER || '').trim();
  const bkashType = String(s.manualBkashAccountType || 'Personal / Merchant').trim();
  const nagadType = String(s.manualNagadAccountType || 'Personal / Merchant').trim();
  const enabled = Boolean(bkashNumber || nagadNumber);
  return {
    enabled,
    bkashNumber,
    nagadNumber,
    bkashType,
    nagadType,
  };
}

/**
 * Auto-expires unpaid pre-redirect gateway orders past their 45-minute window,
 * restoring reserved stock cleanly and marking them Expired/Cancelled.
 */
export function expireStalePendingPayments(): number {
  const nowMs = Date.now();
  let expiredCount = 0;
  db.mutate((d) => {
    const nowIso = new Date(nowMs).toISOString();
    for (const o of d.orders || []) {
      const stage = String(o.currentStage || '').toLowerCase();
      const pStatus = String(o.paymentStatus || '').toLowerCase();
      const expiresAt = o.paymentExpiresAt ? new Date(o.paymentExpiresAt).getTime() : 0;
      if (
        (stage === 'payment_pending' || (pStatus === 'pending' && expiresAt > 0)) &&
        !isFinalizedPaymentStatus(pStatus) &&
        pStatus !== 'advance_verification_pending' &&
        pStatus !== 'cod_pending' &&
        expiresAt > 0 &&
        expiresAt <= nowMs
      ) {
        o.currentStage = 'cancelled';
        o.status = 'cancelled';
        o.paymentStatus = 'expired';
        o.balanceDue = 0;
        o.dueAmount = 0;
        restoreBespokeOrderInventory(d, o, 'Unpaid Gateway Order Expired');
        if (!o.statusHistory) o.statusHistory = [];
        o.statusHistory.push({
          stage: 'cancelled',
          timestamp: nowIso,
          noteEn: 'Unpaid online payment session expired after 45 minutes. Order auto-cancelled and inventory restored.',
          noteBn: '৪৫ মিনিটের মধ্যে অনলাইন পেমেন্ট সম্পন্ন না হওয়ায় অর্ডারটি স্বয়ংক্রিয়ভাবে বাতিল হয়েছে ও স্টক পুনরুদ্ধার করা হয়েছে।',
        });
        expiredCount++;
      }
    }

    for (const rmo of d.ready_made_orders || []) {
      const statusNorm = String(rmo.order_status || '').toLowerCase();
      const pStatus = String(rmo.payment_status || '').toLowerCase();
      const expiresAt = (rmo as any).payment_expires_at ? new Date((rmo as any).payment_expires_at).getTime() : 0;
      if (
        (statusNorm === 'payment pending' || statusNorm === 'payment_pending' || (pStatus === 'pending' && expiresAt > 0)) &&
        !isFinalizedPaymentStatus(pStatus) &&
        pStatus !== 'advance_verification_pending' &&
        rmo.payment_method !== 'cod' &&
        expiresAt > 0 &&
        expiresAt <= nowMs
      ) {
        rmo.order_status = 'Cancelled';
        rmo.payment_status = 'failed';
        rmo.balance_due = 0;
        restoreReadyMadeOrderInventory(d, rmo, 'Unpaid Gateway Order Expired');
        rmo.status_history = rmo.status_history || [];
        rmo.status_history.push({
          status: 'Cancelled',
          timestamp: nowIso,
          note: 'Unpaid online payment session expired after 45 minutes. Order auto-cancelled and stock restored.',
        });
        for (const childOrder of d.orders || []) {
          if (childOrder.parentCartOrderNumber === rmo.order_number) {
            childOrder.currentStage = 'cancelled';
            childOrder.status = 'cancelled';
            childOrder.paymentStatus = 'expired';
            childOrder.balanceDue = 0;
            restoreBespokeOrderInventory(d, childOrder, 'Parent Cart Unpaid Gateway Order Expired');
          }
        }
        expiredCount++;
      }
    }
  });
  return expiredCount;
}

/**
 * GET /api/payment/config
 * Exposes gateway availability, sandbox test helpers, and configured manual bKash/Nagad advance info.
 */
paymentRouter.get('/config', (req: Request, res: Response) => {
  const config = sslcommerz.getConfig();
  const readiness = sslcommerz.getGatewayReadiness(getAppBaseUrl(req));
  const onlineGatewayAvailable = Boolean(config.hasExternalGateway || readiness.simulatedAllowed);
  const isProd = process.env.NODE_ENV === 'production' && !config.isSandbox;
  const manualAdvance = getManualAdvanceConfig();
  res.json({
    storeId: isProd ? '[REDACTED]' : config.storeId,
    isSandbox: config.isSandbox,
    isLive: config.isLive,
    hasExternalGateway: config.hasExternalGateway,
    onlineGatewayAvailable,
    isSimulatedSandbox: Boolean(!config.hasExternalGateway && readiness.simulatedAllowed),
    manualAdvance,
    pendingPaymentTtlMinutes: Math.round(PAYMENT_PENDING_TTL_MS / 60000),
    testCredentials: isProd || !onlineGatewayAvailable ? null : SSLCOMMERZ_TEST_CREDENTIALS,
  });
});

/**
 * GET /api/payment/gateway-status
 * Read-only SSLCommerz readiness & callback URL snapshot for Admin / Manager Shop Setup.
 * Never exposes store passwords or raw live secrets.
 */
paymentRouter.get('/gateway-status', requireAdminOrManager, async (req: AuthenticatedRequest, res: Response) => {
  const appBaseUrl = getAppBaseUrl(req);
  const readiness = sslcommerz.getGatewayReadiness(appBaseUrl);
  const shouldProbe = req.query.probe === '1' || req.query.probe === 'true';
  const probe = shouldProbe ? await sslcommerz.probeGatewayConnectivity() : undefined;
  res.json({
    ...readiness,
    ...(probe ? { probe } : {}),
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
  const trackToken = String(req.body?.track_token || req.body?.trackToken || '');
  const isStaffOrAdmin = Boolean(req.user && (req.user.role === 'admin' || req.user.role === 'staff'));
  const isOwner = Boolean(req.user && order.userId && req.user.id === order.userId);
  const phoneAuthorized =
    phonesMatchStrict(req.user?.phone, orderPhone) ||
    phonesMatchStrict(suppliedPhone, orderPhone);
  const retryTokenAuthorized = verifyPaymentRetryToken(retryToken, order);
  const trackCheck = trackToken ? verifyOrderTrackToken(trackToken, order.orderNumber || order.order_number) : { valid: false };
  const trackTokenAuthorized = Boolean(trackCheck.valid);
  return isStaffOrAdmin || isOwner || phoneAuthorized || retryTokenAuthorized || trackTokenAuthorized;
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
    const codTrackToken = codPhone ? signOrderTrackToken(order.orderNumber, codPhone) : '';
    return res.json({
      status: 'COD_SELECTED',
      message: 'Cash on delivery selected. Payment status set to cod_pending.',
      orderNumber: order.orderNumber,
      orderId: order.id,
      paymentStatus: 'cod_pending',
      trackToken: codTrackToken,
      redirectUrl: `/order/${order.orderNumber}/success?method=cod${codTrackToken ? `&track_token=${encodeURIComponent(codTrackToken)}` : ''}`,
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
  const city = effectiveAddressForGateway?.district || effectiveAddressForGateway?.division || order.pickupAddress?.division || 'Chattogram';
  const postcode = effectiveAddressForGateway?.postalCode || effectiveAddressForGateway?.postcode || '4000';

  const gatewayItemCount = isReadyMadeTarget && matchedRmo
    ? Math.max(
        1,
        Array.isArray(matchedRmo.items)
          ? matchedRmo.items.reduce((sum: number, it: any) => sum + Math.max(1, Number(it?.quantity) || 1), 0)
          : 1
      )
    : Math.max(1, Number(order.quantity) || 1);

  const gatewayProductName = isReadyMadeTarget && matchedRmo
    ? (Array.isArray(matchedRmo.items) && matchedRmo.items.length > 0
        ? matchedRmo.items
            .map((it: any) => `${it.product_name_en || it.nameEn || 'Item'} x${Math.max(1, Number(it.quantity) || 1)}`)
            .join(', ')
        : 'Ready-Made Clothing Order')
    : order.garment?.nameEn
    ? `Custom ${order.garment.nameEn}${gatewayItemCount > 1 ? ` x${gatewayItemCount}` : ''}`
    : 'Bespoke Tailoring Order';

  const gatewayProductCategory = isReadyMadeTarget
    ? 'Ready-Made Apparel & Tailoring'
    : 'Bespoke Tailored Clothing';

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
      cus_postcode: postcode,
      cus_country: 'Bangladesh',
      shipping_method: 'Courier',
      ship_name: effectiveAddressForGateway?.fullName || customerName,
      ship_add1: street,
      ship_city: city,
      ship_postcode: postcode,
      ship_country: 'Bangladesh',
      num_of_item: gatewayItemCount,
      product_name: gatewayProductName,
      product_category: gatewayProductCategory,
      product_profile: 'physical-goods',
      value_a: order.orderNumber,
      value_b: order.id,
      value_c: effectiveAdvanceType,
      value_d: String(payableAmount),
    });

    const expiresAtIso = new Date(Date.now() + PAYMENT_PENDING_TTL_MS).toISOString();
    const orderTrackToken = customerPhone ? signOrderTrackToken(order.orderNumber, customerPhone) : '';

    if (initResult.status === 'SUCCESS' && initResult.GatewayPageURL) {
      // Record transaction metadata & payment_pending expiry window on order or ready-made order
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
          o.paymentExpiresAt = expiresAtIso;
          if (!isFinalizedPaymentStatus(o.paymentStatus)) {
            o.paymentStatus = 'pending';
            if (!o.prePaymentStage && o.currentStage !== 'payment_pending' && o.currentStage !== 'cancelled') {
              o.prePaymentStage = o.currentStage;
            }
            o.currentStage = 'payment_pending';
          }
        }
        const rmo = (d.ready_made_orders || []).find(item => item.id === order.id || item.order_number === order.orderNumber);
        if (rmo) {
          (rmo as any).latest_tran_id = tran_id;
          rmo.advance_option = effectiveAdvanceType;
          if (onlineAdvanceCalc.advanceRequired) {
            rmo.advance_percent = onlineAdvanceCalc.percent;
          }
          rmo.payable_amount = payableAmount;
          (rmo as any).payment_expires_at = expiresAtIso;
          if (!isFinalizedPaymentStatus(rmo.payment_status)) {
            rmo.payment_status = 'pending';
            rmo.order_status = 'Payment Pending';
          }
        }
      });

      return res.json({
        status: 'SUCCESS',
        GatewayPageURL: initResult.GatewayPageURL,
        tran_id,
        orderNumber: order.orderNumber,
        orderId: order.id,
        trackToken: orderTrackToken,
        paymentExpiresAt: expiresAtIso,
        payableAmount,
        totalAmount,
        remainingCodAmount,
        advanceType: effectiveAdvanceType,
        advancePercent: onlineAdvanceCalc.advanceRequired ? onlineAdvanceCalc.percent : undefined,
        isSimulated: initResult.isSimulated || false,
      });
    }

    // Gateway unavailable / failed to start: mark order clearly as Payment Pending (never phantom/duplicate)
    db.mutate((d) => {
      const o = d.orders.find((item) => item.id === order.id);
      if (o && !isFinalizedPaymentStatus(o.paymentStatus)) {
        o.paymentStatus = 'pending';
        o.paymentExpiresAt = expiresAtIso;
        if (!o.prePaymentStage && o.currentStage !== 'payment_pending' && o.currentStage !== 'cancelled') {
          o.prePaymentStage = o.currentStage;
        }
        o.currentStage = 'payment_pending';
      }
      const rmo = (d.ready_made_orders || []).find(
        (item) => item.id === order.id || item.order_number === order.orderNumber
      );
      if (rmo && !isFinalizedPaymentStatus(rmo.payment_status)) {
        rmo.payment_status = 'pending';
        rmo.order_status = 'Payment Pending';
        (rmo as any).payment_expires_at = expiresAtIso;
      }
    });

    const manualCfg = getManualAdvanceConfig();
    const retryToken = customerPhone ? issuePaymentRetryToken(order.orderNumber, customerPhone) : '';
    const safeErrorEn =
      initResult.failedreason ||
      'Online payment is temporarily unavailable. Please retry, use manual bKash/Nagad advance, Cash on Delivery (where eligible), or contact our helpline.';
    const safeErrorBn =
      initResult.failedreasonBn ||
      'অনলাইন পেমেন্ট এই মুহূর্তে অনুপলব্ধ। অনুগ্রহ করে আবার চেষ্টা করুন, ম্যানুয়াল বিকাশ/নগদ অগ্রিম ব্যবহার করুন, ক্যাশ অন ডেলিভারি নির্বাচন করুন অথবা আমাদের হেল্পলাইনে যোগাযোগ করুন।';

    return res.status(503).json({
      status: 'FAILED',
      code: initResult.errorCode || 'GATEWAY_UNAVAILABLE',
      error: safeErrorEn,
      errorBn: safeErrorBn,
      orderNumber: order.orderNumber,
      orderId: order.id,
      trackToken: orderTrackToken,
      retryToken,
      paymentExpiresAt: expiresAtIso,
      manualAdvance: manualCfg,
      canUseCodFallback: !onlineAdvanceCalc.advanceRequired && onlineCodCheck.allowed,
    });
  } catch (err: any) {
    console.error('Error initiating payment:', err);
    return res.status(503).json({
      status: 'FAILED',
      code: 'GATEWAY_UNAVAILABLE',
      error:
        'Online payment is temporarily unavailable. Please try again, use manual bKash/Nagad advance, Cash on Delivery (where eligible), or contact our helpline.',
      errorBn:
        'অনলাইন পেমেন্ট এই মুহূর্তে অনুপলব্ধ। অনুগ্রহ করে আবার চেষ্টা করুন, ম্যানুয়াল বিকাশ/নগদ অগ্রিম ব্যবহার করুন, ক্যাশ অন ডেলিভারি নির্বাচন করুন অথবা আমাদের হেল্পলাইনে যোগাযোগ করুন।',
    });
  }
});

interface FinalizePaymentResult {
  matchedOrder: any | null;
  matchedReadyMadeOrder: any | null;
  notFound: boolean;
  alreadyFinalized: boolean;
  amountMismatch: boolean;
  stockRetryError: string | null;
  wasAdvancePaid: boolean;
  finalBalanceDue: number;
  verifiedAmount: number;
  effectiveTrxId: string;
  isHighRisk: boolean;
  riskTitle: string;
}

/**
 * Unified, idempotent server-side finalizer for validated SSLCommerz payments.
 * Shared by /success return redirect, /ipn background webhook, and Admin /reconcile.
 */
function finalizeValidatedOrderPayment(params: {
  tran_id: string;
  val_id?: string;
  valData: Record<string, any>;
  rawPayload?: Record<string, any>;
  advanceType?: string;
  sourceLabel: 'redirect' | 'ipn' | 'reconcile';
}): FinalizePaymentResult {
  const { tran_id, val_id, valData, rawPayload = {}, advanceType, sourceLabel } = params;
  const verifiedAmount = parseFloat(
    (valData.amount && valData.amount !== '0' ? String(valData.amount) : '') ||
      String(rawPayload.amount || rawPayload.currency_amount || rawPayload.value_d || '0')
  );
  const effectiveTrxId = valData.bank_tran_id || valData.tran_id || tran_id;
  const riskLevel = String(valData.risk_level ?? rawPayload.risk_level ?? '0').trim();
  const isHighRisk = riskLevel === '1';
  const riskTitle = String(
    valData.risk_title || rawPayload.risk_title || (isHighRisk ? 'SSLCommerz Flagged High-Risk Transaction' : '')
  ).trim();

  let matchedOrder: any = null;
  let matchedReadyMadeOrder: any = null;
  let notFound = false;
  let alreadyFinalized = false;
  let amountMismatch = false;
  let stockRetryError: string | null = null;
  let wasAdvancePaid = false;
  let finalBalanceDue = 0;

  db.mutate(d => {
    if (tran_id && typeof tran_id === 'string') {
      matchedOrder = d.orders.find(o => o.latestTranId && o.latestTranId === tran_id);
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

    const targetOrderId = matchedOrder ? matchedOrder.id : matchedReadyMadeOrder.id;

    // Idempotency guard: prevent duplicate payment rows & status history on callback refresh or IPN replay
    const alreadyRecorded = d.payments.some(
      p =>
        p.order_id === targetOrderId &&
        (p.status === 'paid' || p.status === 'advance_paid') &&
        ((effectiveTrxId && p.provider_txn_id === effectiveTrxId) || (val_id && p.raw_response?.val_id === val_id))
    );
    const orderSettled = matchedOrder
      ? isFinalizedPaymentStatus(matchedOrder.paymentStatus)
      : isFinalizedPaymentStatus(matchedReadyMadeOrder?.payment_status);

    if (alreadyRecorded || orderSettled) {
      alreadyFinalized = true;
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

    const sourceTagEn =
      sourceLabel === 'ipn'
        ? 'SSLCommerz IPN'
        : sourceLabel === 'reconcile'
        ? 'SSLCommerz Admin Re-Verify'
        : 'SSLCommerz';
    const riskNoteEn = isHighRisk ? ` [HIGH RISK REVIEW REQUIRED: ${riskTitle}]` : '';
    const riskNoteBn = isHighRisk ? ` [ঝুঁকিপূর্ণ লেনদেন — অ্যাডমিন যাচাই প্রয়োজন]` : '';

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
      matchedOrder.cardType = valData.card_type || rawPayload.card_type;
      matchedOrder.cardIssuer = valData.card_issuer;
      matchedOrder.paymentRiskLevel = isHighRisk ? '1' : '0';
      if (isHighRisk) {
        matchedOrder.paymentRiskTitle = riskTitle;
      }

      // Reactivate order if completing from payment_pending or retrying after a failed/cancelled attempt
      const isShopFabricOrder =
        matchedOrder.fabricSource === 'shop_fabric' || matchedOrder.fabricDetails?.fabricSource === 'shop_fabric';
      delete matchedOrder.paymentExpiresAt;
      if (
        matchedOrder.currentStage === 'payment_pending' ||
        matchedOrder.status === 'payment_pending' ||
        matchedOrder.currentStage === 'cancelled' ||
        matchedOrder.status === 'cancelled'
      ) {
        const restoredStage =
          matchedOrder.prePaymentStage && matchedOrder.prePaymentStage !== 'payment_pending' && matchedOrder.prePaymentStage !== 'cancelled'
            ? matchedOrder.prePaymentStage
            : isShopFabricOrder
            ? 'cutting_in_progress'
            : 'pickup_scheduled';
        matchedOrder.currentStage = restoredStage;
        matchedOrder.status = isShopFabricOrder ? 'cutting_in_progress' : 'active';
      } else if (
        isShopFabricOrder &&
        (matchedOrder.currentStage === 'fabric_received' || matchedOrder.currentStage === 'fabric_received_at_shop')
      ) {
        matchedOrder.currentStage = 'cutting_in_progress';
        matchedOrder.status = 'cutting_in_progress';
      }

      if (!matchedOrder.statusHistory) matchedOrder.statusHistory = [];
      matchedOrder.statusHistory.push({
        stage: matchedOrder.currentStage,
        timestamp: new Date().toISOString(),
        noteEn: isPartialAdvance
          ? `Online advance of ৳${verifiedAmount} confirmed via ${sourceTagEn} (Remaining COD: ৳${nextBalance}, TrxID: ${effectiveTrxId})${riskNoteEn}`
          : `Online payment of ৳${verifiedAmount} confirmed via ${sourceTagEn} (${valData.card_type || 'Payment Gateway'}, TrxID: ${effectiveTrxId})${riskNoteEn}`,
        noteBn: isPartialAdvance
          ? `অগ্রিম অনলাইন পেমেন্ট ৳${verifiedAmount} সফল হয়েছে (ডেলিভারিতে বাকি COD: ৳${nextBalance}, TrxID: ${effectiveTrxId})${riskNoteBn}`
          : `পেমেন্ট সফল হয়েছে ৳${verifiedAmount} (এসএসএলকমার্জ ট্রানজেকশন: ${effectiveTrxId})${riskNoteBn}`,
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
      delete (matchedReadyMadeOrder as any).paymentExpiresAt;
      const resolvedGatewayCardType =
        rawPayload.card_type && (!valData.card_type || valData.card_type === 'SSLCommerz Sandbox Test Gateway')
          ? rawPayload.card_type
          : valData.card_type || rawPayload.card_type;
      matchedReadyMadeOrder.payment_method = normalizeReadyMadePaymentMethod(resolvedGatewayCardType);
      (matchedReadyMadeOrder as any).payment_gateway = resolvedGatewayCardType || 'sslcommerz';
      matchedReadyMadeOrder.payment_trx_id = effectiveTrxId;
      (matchedReadyMadeOrder as any).paymentRiskLevel = isHighRisk ? '1' : '0';
      if (isHighRisk) {
        (matchedReadyMadeOrder as any).paymentRiskTitle = riskTitle;
      }
      matchedReadyMadeOrder.updated_at = new Date().toISOString();

      if (!matchedReadyMadeOrder.status_history) matchedReadyMadeOrder.status_history = [];
      matchedReadyMadeOrder.status_history.push({
        status: 'Confirmed',
        timestamp: new Date().toISOString(),
        note: isPartialAdvance
          ? `Online advance of ৳${verifiedAmount} confirmed via ${sourceTagEn} (Remaining COD: ৳${nextBalance}, TrxID: ${effectiveTrxId})${riskNoteEn}`
          : `Online payment of ৳${verifiedAmount} confirmed via ${sourceTagEn} (${valData.card_type || 'Payment Gateway'}, TrxID: ${effectiveTrxId})${riskNoteEn}`
      });

      // Synchronize any linked child workshop tailoring orders created from a Mixed Cart
      const rawAdvancePct = matchedReadyMadeOrder.advance_percent;
      const advancePct =
        rawAdvancePct !== undefined &&
        rawAdvancePct !== null &&
        Number.isFinite(Number(rawAdvancePct))
          ? Math.max(0, Math.min(100, Number(rawAdvancePct)))
          : 50;
      for (const childOrder of d.orders) {
        if (childOrder.parentCartOrderNumber === matchedReadyMadeOrder.order_number) {
          const isChildShopFab =
            childOrder.fabricSource === 'shop_fabric' || childOrder.fabricDetails?.fabricSource === 'shop_fabric';
          delete childOrder.paymentExpiresAt;
          if (
            childOrder.currentStage === 'payment_pending' ||
            childOrder.status === 'payment_pending' ||
            childOrder.currentStage === 'cancelled' ||
            childOrder.status === 'cancelled'
          ) {
            childOrder.currentStage = isChildShopFab ? 'cutting_in_progress' : 'pickup_scheduled';
            childOrder.status = isChildShopFab ? 'cutting_in_progress' : 'active';
          }
          if (isHighRisk) {
            childOrder.paymentRiskLevel = '1';
            childOrder.paymentRiskTitle = riskTitle;
          }
          if (isPartialAdvance) {
            const childAdv = isChildShopFab
              ? Math.min(
                  Number(childOrder.grandTotal || 0),
                  Math.round((Number(childOrder.grandTotal || 0) * advancePct) / 100)
                )
              : 0;
            if (isChildShopFab && childAdv > 0) {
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
              ? `Online advance confirmed via parent cart order #${matchedReadyMadeOrder.order_number} (TrxID: ${effectiveTrxId})${riskNoteEn}`
              : `Online payment confirmed via parent cart order #${matchedReadyMadeOrder.order_number} (TrxID: ${effectiveTrxId})${riskNoteEn}`,
            noteBn: isPartialAdvance && isChildShopFab
              ? `প্যারেন্ট কার্ট অর্ডার #${matchedReadyMadeOrder.order_number}-এর মাধ্যমে অগ্রিম পেমেন্ট নিশ্চিত হয়েছে।${riskNoteBn}`
              : `প্যারেন্ট কার্ট অর্ডার #${matchedReadyMadeOrder.order_number}-এর মাধ্যমে অনলাইন পেমেন্ট নিশ্চিত হয়েছে।${riskNoteBn}`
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

  if (!notFound && !alreadyFinalized && !amountMismatch && !stockRetryError) {
    const liveOrder = matchedOrder || matchedReadyMadeOrder;
    if (liveOrder) {
      const liveStage = matchedOrder ? matchedOrder.currentStage : 'fabric_received_at_shop';
      const orderNum = liveOrder.orderNumber || liveOrder.order_number;
      broadcastServerNotification(
        {
          id: `notif-pay-${Date.now().toString(36)}`,
          orderId: liveOrder.id,
          orderNumber: orderNum,
          customerPhone: liveOrder.customerPhone || liveOrder.pickupAddress?.phone || liveOrder.customer_phone,
          customerEmail: liveOrder.customerEmail || liveOrder.customer_email,
          customerName: liveOrder.customerName || liveOrder.customer_name,
          stage: liveStage,
          stageTitleEn: isHighRisk
            ? 'Payment Flagged for Risk Review'
            : wasAdvancePaid
            ? 'Advance Payment Confirmed'
            : 'Payment Confirmed',
          stageTitleBn: isHighRisk
            ? 'ঝুঁকিপূর্ণ পেমেন্ট যাচাই প্রয়োজন'
            : wasAdvancePaid
            ? 'অগ্রিম পেমেন্ট নিশ্চিত হয়েছে'
            : 'পেমেন্ট নিশ্চিত হয়েছে',
          messageEn: isHighRisk
            ? `SSLCommerz flagged order #${orderNum} (৳${verifiedAmount}) as high risk (${riskTitle}). Please review before dispatch.`
            : wasAdvancePaid
            ? `Online advance of ৳${verifiedAmount} confirmed for order #${orderNum} (COD due: ৳${finalBalanceDue}).`
            : `Online payment of ৳${verifiedAmount} confirmed for order #${orderNum}.`,
          messageBn: isHighRisk
            ? `অর্ডার #${orderNum}-এর ৳${verifiedAmount} পেমেন্টটি ঝুঁকিপূর্ণ হিসেবে চিহ্নিত হয়েছে। ডেলিভারির আগে যাচাই করুন।`
            : wasAdvancePaid
            ? `অর্ডার #${orderNum}-এর জন্য ৳${verifiedAmount} অগ্রিম পেমেন্ট নিশ্চিত হয়েছে (ডেলিভারিতে বাকি: ৳${finalBalanceDue})।`
            : `অর্ডার #${orderNum}-এর জন্য ৳${verifiedAmount} পেমেন্ট নিশ্চিত হয়েছে।`,
          timestamp: new Date().toISOString(),
          read: false,
          iconType: 'ready'
        },
        liveOrder
      );
    }
  }

  return {
    matchedOrder,
    matchedReadyMadeOrder,
    notFound,
    alreadyFinalized,
    amountMismatch,
    stockRetryError,
    wasAdvancePaid,
    finalBalanceDue,
    verifiedAmount,
    effectiveTrxId,
    isHighRisk,
    riskTitle,
  };
}

/**
 * Helper to process successful verification server-side on browser redirect.
 */
async function processSuccessfulPayment(payload: any, res: Response) {
  const val_id = payload.val_id;
  const tran_id = payload.tran_id;
  const orderNumber = payload.value_a;
  const advanceType = payload.value_c;

  // CRITICAL SECURITY: Verify with SSLCommerz Validation API server-side (bound to active tran_id & BDT currency)
  const expectedAmt = payload.amount || payload.currency_amount || payload.value_d;
  const validation = await sslcommerz.validatePayment(val_id, expectedAmt, tran_id, 'BDT');

  if (!validation.isValid) {
    console.error('SSLCommerz Server-Side Validation REJECTED:', validation.error);
    const safeSegment = encodeSafeRedirectSegment(orderNumber, 'failed');
    return res.redirect(
      `/order/${safeSegment}/failed?reason=validation_rejected&val_id=${encodeURIComponent(String(val_id || ''))}`
    );
  }

  const outcome = finalizeValidatedOrderPayment({
    tran_id,
    val_id,
    valData: validation.data,
    rawPayload: payload,
    advanceType,
    sourceLabel: 'redirect',
  });

  if (outcome.notFound) {
    const safeSegment = encodeSafeRedirectSegment(orderNumber, 'unknown');
    return res.redirect(`/order/${safeSegment}/failed?reason=order_not_found`);
  }

  const failedRedirectNum =
    outcome.matchedReadyMadeOrder?.order_number || outcome.matchedOrder?.orderNumber || orderNumber || 'failed';
  const safeFailedSegment = encodeSafeRedirectSegment(failedRedirectNum, 'failed');
  const failedRedirectPhone =
    outcome.matchedReadyMadeOrder?.customer_phone ||
    outcome.matchedOrder?.customerPhone ||
    outcome.matchedOrder?.pickupAddress?.phone ||
    '';
  const failedRedirectDistrict =
    outcome.matchedReadyMadeOrder?.district ||
    (outcome.matchedOrder?.deliverySameAsPickup === false
      ? outcome.matchedOrder?.deliveryAddress?.district
      : outcome.matchedOrder?.pickupAddress?.district) ||
    '';
  const failedTrackToken = failedRedirectPhone
    ? signOrderTrackToken(failedRedirectNum, failedRedirectPhone)
    : '';
  const failedRetryToken = failedRedirectPhone
    ? issuePaymentRetryToken(failedRedirectNum, failedRedirectPhone)
    : '';
  const failedExtraQuery = `${failedTrackToken ? `&track_token=${encodeURIComponent(failedTrackToken)}` : ''}${failedRetryToken ? `&retry_token=${encodeURIComponent(failedRetryToken)}` : ''}${failedRedirectDistrict ? `&district=${encodeURIComponent(failedRedirectDistrict)}` : ''}`;

  if (outcome.amountMismatch) {
    console.error('Payment amount mismatch rejected for order:', failedRedirectNum, 'verifiedAmount:', outcome.verifiedAmount);
    return res.redirect(
      `/order/${safeFailedSegment}/failed?reason=validation_rejected&error=${encodeURIComponent('Verified payment amount does not match the order payable total.')}${failedExtraQuery}`
    );
  }

  if (outcome.stockRetryError) {
    console.error('Payment retry aborted due to insufficient stock for order:', failedRedirectNum, outcome.stockRetryError);
    return res.redirect(
      `/order/${safeFailedSegment}/failed?reason=out_of_stock&error=${encodeURIComponent(outcome.stockRetryError)}${failedExtraQuery}`
    );
  }

  const redirectOrderNumber =
    outcome.matchedReadyMadeOrder?.order_number || outcome.matchedOrder?.orderNumber || orderNumber || 'success';
  const safeSuccessSegment = encodeSafeRedirectSegment(redirectOrderNumber, 'success');
  const redirectPhone =
    outcome.matchedReadyMadeOrder?.customer_phone ||
    outcome.matchedOrder?.customerPhone ||
    outcome.matchedOrder?.pickupAddress?.phone ||
    '';
  const successTrackToken = redirectPhone
    ? signOrderTrackToken(redirectOrderNumber, redirectPhone)
    : '';
  const advanceQuery = outcome.wasAdvancePaid ? `&advance_type=advance&balance_due=${outcome.finalBalanceDue}` : '';
  return res.redirect(
    `/order/${safeSuccessSegment}/success?tran_id=${encodeURIComponent(outcome.effectiveTrxId)}&amount=${outcome.verifiedAmount}${advanceQuery}${successTrackToken ? `&track_token=${encodeURIComponent(successTrackToken)}` : ''}`
  );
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
  const trackToken = failPhone ? signOrderTrackToken(redirectNumber, failPhone) : '';
  const queryParts = [
    `reason=payment_failed`,
    `error=${encodeURIComponent(error || 'Transaction Declined')}`,
    ...(retryToken ? [`retry_token=${encodeURIComponent(retryToken)}`] : []),
    ...(trackToken ? [`track_token=${encodeURIComponent(trackToken)}`] : []),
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
  const trackToken = cancelPhone ? signOrderTrackToken(redirectNumber, cancelPhone) : '';
  const queryParts = [
    `reason=payment_cancelled`,
    ...(retryToken ? [`retry_token=${encodeURIComponent(retryToken)}`] : []),
    ...(trackToken ? [`track_token=${encodeURIComponent(trackToken)}`] : []),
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
 * Verifies official MD5 verify_sign hash (when external credentials are configured),
 * validates via SSLCommerz Validation API (BDT currency + amount), and finalizes idempotently.
 */
paymentRouter.post('/ipn', async (req: Request, res: Response) => {
  const { val_id, tran_id, status, value_c, amount } = req.body || {};

  // Verify SSLCommerz MD5 signature before performing external API calls or DB writes
  const sigCheck = sslcommerz.verifyIpnHash(req.body || {});
  if (!sigCheck.verified) {
    console.error('[SSLCommerz IPN] Rejected invalid signature:', sigCheck.reason);
    return res.status(400).send('IPN_INVALID_SIGNATURE');
  }

  if (val_id && tran_id && (status === 'VALID' || status === 'VALIDATED')) {
    const validation = await sslcommerz.validatePayment(val_id, amount, tran_id, 'BDT');
    if (validation.isValid) {
      finalizeValidatedOrderPayment({
        tran_id,
        val_id,
        valData: validation.data,
        rawPayload: req.body || {},
        advanceType: value_c,
        sourceLabel: 'ipn',
      });
    } else {
      console.error('[SSLCommerz IPN] Server validation rejected:', validation.error);
    }
  }

  res.status(200).send('IPN_RECEIVED');
});

/**
 * POST /api/payment/reconcile/:orderId
 * Admin/Manager-only reconciliation using SSLCommerz Transaction Query API (by tran_id).
 * Safely recovers missed payments when customer closed browser or IPN was delayed.
 */
paymentRouter.post('/reconcile/:orderId', requireAdminOrManager, async (req: AuthenticatedRequest, res: Response) => {
  const { orderId } = req.params;
  const data = db.getData();
  const order = data.orders.find(o => o.id === orderId || o.orderNumber === orderId);
  const rmOrder = !order
    ? (data.ready_made_orders || []).find(ro => ro.id === orderId || ro.order_number === orderId)
    : null;

  if (!order && !rmOrder) {
    return res.status(404).json({ error: 'Order not found.' });
  }

  const alreadySettled = order
    ? isFinalizedPaymentStatus(order.paymentStatus)
    : isFinalizedPaymentStatus(rmOrder!.payment_status);

  if (alreadySettled) {
    return res.json({
      status: 'already_paid',
      message: 'Order payment is already confirmed.',
      messageBn: 'এই অর্ডারের পেমেন্ট ইতিমধ্যেই নিশ্চিত করা আছে।',
      order: order || rmOrder,
    });
  }

  const tranId = order ? order.latestTranId : (rmOrder as any)?.latest_tran_id;
  if (!tranId) {
    return res.status(400).json({
      error: 'No SSLCommerz transaction ID exists for this order yet.',
      errorBn: 'এই অর্ডারের কোনো SSLCommerz ট্রানজেকশন আইডি পাওয়া যায়নি।',
      code: 'NO_TRAN_ID',
    });
  }

  const queryRes = await sslcommerz.queryByTransactionId(tranId);
  if (!queryRes.ok) {
    return res.status(502).json({
      status: 'error',
      error: queryRes.error || 'Could not contact SSLCommerz for verification.',
      gatewayStatus: queryRes.gatewayStatus,
    });
  }

  if (!queryRes.isPaid || !queryRes.data) {
    return res.json({
      status: 'not_paid',
      found: queryRes.found,
      gatewayStatus: queryRes.gatewayStatus,
      tranId,
      message: `SSLCommerz reports transaction status as "${queryRes.gatewayStatus}". Payment has not settled yet.`,
      messageBn: `SSLCommerz-এ এই লেনদেনের বর্তমান অবস্থা "${queryRes.gatewayStatus}"। পেমেন্ট এখনো সম্পন্ন হয়নি।`,
    });
  }

  const outcome = finalizeValidatedOrderPayment({
    tran_id: tranId,
    val_id: queryRes.data.val_id,
    valData: queryRes.data,
    rawPayload: queryRes.data,
    advanceType: order ? order.advanceOption : rmOrder?.advance_option,
    sourceLabel: 'reconcile',
  });

  if (outcome.amountMismatch) {
    return res.status(400).json({
      status: 'amount_mismatch',
      error: 'Gateway confirmed amount is lower than expected order payable amount.',
      errorBn: 'গেটওয়েতে প্রাপ্ত টাকার পরিমাণ অর্ডারের প্রদেয় মূল্যের চেয়ে কম।',
    });
  }

  if (outcome.stockRetryError) {
    return res.status(409).json({
      status: 'out_of_stock',
      error: outcome.stockRetryError,
    });
  }

  const fresh = db.getData();
  const updatedOrder = order
    ? fresh.orders.find(o => o.id === order.id)
    : (fresh.ready_made_orders || []).find(ro => ro.id === rmOrder!.id);

  return res.json({
    status: outcome.alreadyFinalized ? 'already_paid' : 'reconciled',
    gatewayStatus: queryRes.gatewayStatus,
    amount: outcome.verifiedAmount,
    tranId: outcome.effectiveTrxId,
    riskFlagged: outcome.isHighRisk,
    riskTitle: outcome.riskTitle,
    message: outcome.isHighRisk
      ? `Payment of ৳${outcome.verifiedAmount} reconciled from SSLCommerz, but flagged for high-risk review.`
      : `Payment of ৳${outcome.verifiedAmount} verified and reconciled from SSLCommerz.`,
    messageBn: outcome.isHighRisk
      ? `৳${outcome.verifiedAmount} পেমেন্ট SSLCommerz থেকে পাওয়া গেছে, তবে ঝুঁকিপূর্ণ হিসেবে চিহ্নিত হয়েছে।`
      : `SSLCommerz থেকে ৳${outcome.verifiedAmount} পেমেন্ট যাচাই ও আপডেট সম্পন্ন হয়েছে।`,
    order: updatedOrder,
  });
});

/**
 * POST /api/payment/risk-review/:orderId
 * Admin/Manager approval to clear a high-risk payment review flag (risk_level === '1').
 */
paymentRouter.post('/risk-review/:orderId', requireAdminOrManager, (req: AuthenticatedRequest, res: Response) => {
  const { orderId } = req.params;
  const note = String(req.body?.note || '').trim();
  const reviewerName = req.user?.name || 'Admin';
  const nowIso = new Date().toISOString();
  let updatedOrder: any = null;

  db.mutate(d => {
    const order: any = d.orders.find(o => o.id === orderId || o.orderNumber === orderId);
    if (order) {
      order.paymentRiskReviewedAt = nowIso;
      order.paymentRiskReviewedBy = reviewerName;
      if (!order.statusHistory) order.statusHistory = [];
      order.statusHistory.push({
        stage: order.currentStage,
        timestamp: nowIso,
        changedBy: reviewerName,
        noteEn: `High-risk SSLCommerz payment reviewed and approved by ${reviewerName}.${note ? ` Note: ${note}` : ''}`,
        noteBn: `ঝুঁকিপূর্ণ SSLCommerz পেমেন্ট ${reviewerName} দ্বারা যাচাই ও অনুমোদিত হয়েছে।`,
      });
      updatedOrder = order;
      return;
    }

    const rmo: any = (d.ready_made_orders || []).find(ro => ro.id === orderId || ro.order_number === orderId);
    if (rmo) {
      rmo.paymentRiskReviewedAt = nowIso;
      rmo.paymentRiskReviewedBy = reviewerName;
      rmo.updated_at = nowIso;
      rmo.status_history = rmo.status_history || [];
      rmo.status_history.push({
        status: rmo.order_status,
        timestamp: nowIso,
        note: `High-risk SSLCommerz payment reviewed and approved by ${reviewerName}.${note ? ` Note: ${note}` : ''}`,
      });
      for (const childOrder of d.orders) {
        if (childOrder.parentCartOrderNumber === rmo.order_number) {
          childOrder.paymentRiskReviewedAt = nowIso;
          childOrder.paymentRiskReviewedBy = reviewerName;
        }
      }
      updatedOrder = rmo;
    }
  });

  if (!updatedOrder) {
    return res.status(404).json({ error: 'Order not found.' });
  }

  return res.json({
    success: true,
    reviewedAt: nowIso,
    reviewedBy: reviewerName,
    order: updatedOrder,
  });
});

/**
 * POST /api/payment/refund
 * Admin/Manager-only unified refund execution.
 * Enforces paid-amount cap, blocks double refunds, executes real SSLCommerz Refund API
 * for gateway-paid orders, and supports offline/COD manual refunds cleanly.
 */
paymentRouter.post('/refund', requireAdminOrManager, async (req: AuthenticatedRequest, res: Response) => {
  const { orderId, amount, refundAmount: refundAmountAlias, reason } = req.body || {};

  if (!orderId) {
    return res.status(400).json({ error: 'Order ID is required to process refund.' });
  }

  const data = db.getData();
  const order: any = data.orders.find(o => o.id === orderId || o.orderNumber === orderId);
  const rmOrder: any = !order
    ? (data.ready_made_orders || []).find(ro => ro.id === orderId || ro.order_number === orderId)
    : null;

  if (!order && !rmOrder) {
    return res.status(404).json({ error: 'Order not found.' });
  }

  const canonicalBefore = resolveCanonicalOrderState(order || rmOrder, Boolean(rmOrder));
  const currentPayStatus = canonicalBefore.paymentStatus;
  if (currentPayStatus === 'refunded') {
    return res.status(409).json({
      success: false,
      error: 'This order has already been refunded.',
      errorBn: 'এই অর্ডারের রিফান্ড ইতিমধ্যেই সম্পন্ন হয়েছে।',
      code: 'ALREADY_REFUNDED',
    });
  }

  const targetId = order ? order.id : rmOrder.id;
  const targetOrderNumber = order ? order.orderNumber : rmOrder.order_number;
  const targetPhone = order
    ? order.customerPhone || order.pickupAddress?.phone || '01700000000'
    : rmOrder.customer_phone || '01700000000';

  const payment = data.payments.find(
    p => p.order_id === targetId && p.provider === 'sslcommerz' && (p.status === 'paid' || p.status === 'advance_paid')
  );
  const maxRefundable = Math.max(canonicalBefore.paidAmount, Number(payment?.amount || 0));

  if (maxRefundable <= 0) {
    return res.status(400).json({
      success: false,
      error: 'Cannot refund an unpaid order with zero collected amount.',
      errorBn: 'অপরিশোধিত অর্ডারে রিফান্ড করা যাবে না।',
      code: 'NO_PAID_AMOUNT',
    });
  }

  // Require an explicit positive numeric refund amount AND a non-empty reason
  const rawAmountInput =
    amount !== undefined && amount !== null && String(amount).trim() !== ''
      ? Number(amount)
      : refundAmountAlias !== undefined && refundAmountAlias !== null && String(refundAmountAlias).trim() !== ''
      ? Number(refundAmountAlias)
      : NaN;
  const refundAmount = Number.isFinite(rawAmountInput) ? Math.round(rawAmountInput * 100) / 100 : NaN;

  if (!Number.isFinite(refundAmount) || refundAmount <= 0) {
    return res.status(400).json({
      success: false,
      error: 'A valid positive refund amount is required.',
      errorBn: 'সঠিক এবং শূন্যের চেয়ে বেশি রিফান্ডের পরিমাণ আবশ্যক।',
      code: 'REFUND_AMOUNT_REQUIRED',
    });
  }

  if (refundAmount > maxRefundable + 0.01) {
    return res.status(400).json({
      success: false,
      error: `Refund amount (৳${refundAmount}) cannot exceed the verified paid amount (৳${maxRefundable}).`,
      errorBn: `রিফান্ডের পরিমাণ (৳${refundAmount}) পরিশোধিত টাকার (৳${maxRefundable}) চেয়ে বেশি হতে পারবে না।`,
      code: 'REFUND_EXCEEDS_PAID',
      maxRefundable,
    });
  }

  const cleanReason = typeof reason === 'string' ? reason.trim() : '';
  if (cleanReason.length < 3) {
    return res.status(400).json({
      success: false,
      error: 'A clear refund reason (at least 3 characters) is required.',
      errorBn: 'রিফান্ডের সুস্পষ্ট কারণ (কমপক্ষে ৩ অক্ষর) উল্লেখ করা আবশ্যক।',
      code: 'REFUND_REASON_REQUIRED',
    });
  }

  const paymentMethodNorm = canonicalBefore.paymentMethod;
  const rawBankTranId = String(
    payment?.raw_response?.bank_tran_id ||
      payment?.provider_txn_id ||
      (order ? order.paymentTrxId : rmOrder?.payment_trx_id) ||
      ''
  ).trim();

  const isOnlineGatewayPayment = Boolean(
    payment ||
      (['sslcommerz', 'bkash', 'nagad', 'rocket', 'card'].includes(paymentMethodNorm) &&
        rawBankTranId &&
        !rawBankTranId.startsWith('COD-') &&
        !rawBankTranId.startsWith('PAID-'))
  );

  const gatewayConfig = sslcommerz.getConfig();
  if (isOnlineGatewayPayment && gatewayConfig.hasExternalGateway && (!rawBankTranId || rawBankTranId.startsWith('TEST-TRX-'))) {
    return res.status(400).json({
      success: false,
      error: 'Missing valid SSLCommerz bank transaction ID (bank_tran_id) for gateway refund.',
      errorBn: 'SSLCommerz রিফান্ডের জন্য সঠিক ব্যাংক ট্রানজেকশন আইডি (bank_tran_id) পাওয়া যায়নি।',
      code: 'MISSING_BANK_TRAN_ID',
    });
  }

  const actorName = req.user?.name || req.user?.email || 'Admin';
  const nowIso = new Date().toISOString();

  try {
    let refundChannel: 'sslcommerz' | 'manual_offline' = 'manual_offline';
    let refundRefId: string | undefined;
    let refundStatus: 'initiated' | 'refunded' = 'refunded';
    let refundRaw: any = { manualOffline: true, processedBy: actorName };

    if (isOnlineGatewayPayment) {
      const refundResult = await sslcommerz.refund({
        bank_tran_id: rawBankTranId,
        refund_amount: refundAmount,
        refund_remarks: cleanReason,
      });

      if (!refundResult.success) {
        return res.status(400).json({
          success: false,
          error: refundResult.errorReason || 'SSLCommerz refund request declined.',
          errorBn: 'SSLCommerz রিফান্ড অনুরোধ প্রত্যাখ্যান করেছে।',
          raw: refundResult.raw,
        });
      }

      refundChannel = 'sslcommerz';
      refundRefId = refundResult.refund_ref_id;
      refundStatus = refundResult.refundStatus === 'refunded' ? 'refunded' : 'initiated';
      refundRaw = refundResult;
    }

    let updatedOrder: any = null;

    db.mutate(d => {
      if (order) {
        const o: any = d.orders.find(item => item.id === order.id);
        if (o) {
          capturePaymentSnapshot(o, false, 'payment_refunded');
          applyCanonicalStageFields(o, false, 'cancelled', d);
          applyCanonicalPaymentFields(
            o,
            false,
            {
              paymentStatus: 'refunded',
              paidAmount: 0,
              dueAmount: 0,
            },
            d
          );
          o.refundAmount = refundAmount;
          o.refundedAmount = refundAmount;
          o.refundReason = cleanReason;
          o.refundedAt = nowIso;
          o.refundRefId = refundRefId || '';
          o.refundStatus = refundStatus;
          o.refundChannel = refundChannel;
          restoreBespokeOrderInventory(d, o, cleanReason);
          if (!o.statusHistory) o.statusHistory = [];
          o.statusHistory.push({
            stage: 'refund_issued',
            eventType: 'refund_issued',
            timestamp: nowIso,
            changedBy: actorName,
            noteEn:
              refundChannel === 'sslcommerz'
                ? `Refund of ৳${refundAmount} initiated via SSLCommerz (Ref ID: ${refundRefId || 'N/A'}) by ${actorName}. Reason: ${cleanReason}`
                : `Offline/manual refund of ৳${refundAmount} recorded by ${actorName}. Reason: ${cleanReason}`,
            noteBn:
              refundChannel === 'sslcommerz'
                ? `${actorName} কর্তৃক SSLCommerz-এর মাধ্যমে ৳${refundAmount} রিফান্ড শুরু হয়েছে (Ref: ${refundRefId || 'N/A'})। কারণ: ${cleanReason}`
                : `${actorName} কর্তৃক ৳${refundAmount} অফলাইন রিফান্ড সম্পন্ন হয়েছে। কারণ: ${cleanReason}`,
          });
          updatedOrder = o;
        }
      } else if (rmOrder) {
        const ro: any = (d.ready_made_orders || []).find(item => item.id === rmOrder.id);
        if (ro) {
          capturePaymentSnapshot(ro, true, 'payment_refunded');
          applyCanonicalStageFields(ro, true, 'cancelled', d);
          applyCanonicalPaymentFields(
            ro,
            true,
            {
              paymentStatus: 'refunded',
              paidAmount: 0,
              dueAmount: 0,
            },
            d
          );
          ro.refundAmount = refundAmount;
          ro.refundedAmount = refundAmount;
          ro.refundReason = cleanReason;
          ro.refundedAt = nowIso;
          ro.refundRefId = refundRefId || '';
          ro.refundStatus = refundStatus;
          ro.refundChannel = refundChannel;
          restoreReadyMadeOrderInventory(d, ro, cleanReason);
          ro.status_history = ro.status_history || [];
          ro.status_history.push({
            status: 'refund_issued',
            stage: 'refund_issued',
            eventType: 'refund_issued',
            changedBy: actorName,
            timestamp: nowIso,
            note:
              refundChannel === 'sslcommerz'
                ? `Refund of ৳${refundAmount} initiated via SSLCommerz (Ref ID: ${refundRefId || 'N/A'}) by ${actorName}. Reason: ${cleanReason}`
                : `Offline/manual refund of ৳${refundAmount} recorded by ${actorName}. Reason: ${cleanReason}`,
          });
          ro.updated_at = nowIso;

          // Sync linked child tailoring orders created from a mixed cart
          for (const childOrder of d.orders) {
            if (childOrder.parentCartOrderNumber === ro.order_number) {
              applyCanonicalStageFields(childOrder, false, 'cancelled', d);
              applyCanonicalPaymentFields(
                childOrder,
                false,
                { paymentStatus: 'refunded', paidAmount: 0, dueAmount: 0 },
                d
              );
              childOrder.refundAmount = childOrder.advancePaid || childOrder.grandTotal;
              childOrder.refundedAt = nowIso;
              childOrder.refundRefId = refundRefId || '';
              childOrder.refundStatus = refundStatus;
              childOrder.refundChannel = refundChannel;
              restoreBespokeOrderInventory(d, childOrder, `Parent Cart #${ro.order_number} Refunded`);
              if (!childOrder.statusHistory) childOrder.statusHistory = [];
              childOrder.statusHistory.push({
                stage: 'refund_issued',
                eventType: 'refund_issued',
                timestamp: nowIso,
                changedBy: actorName,
                noteEn: `Parent cart order #${ro.order_number} refunded (${refundChannel === 'sslcommerz' ? 'SSLCommerz' : 'Manual'}) by ${actorName}. Reason: ${cleanReason}`,
                noteBn: `প্যারেন্ট কার্ট অর্ডার #${ro.order_number} রিফান্ড হওয়ায় সংযুক্ত টেইলারিং অর্ডারটি রিফান্ডেড হিসেবে চিহ্নিত হয়েছে।`,
              });
            }
          }
          updatedOrder = ro;
        }
      }

      // Update payment table status
      for (const p of d.payments) {
        const pOrderId = p.order_id || (p as any).orderId;
        if (pOrderId === targetId && p.status !== 'refunded' && p.status !== 'reversed') {
          p.status = 'refunded';
          p.raw_response = { ...p.raw_response, refund: refundRaw };
        }
      }

      appendAuditLog(d, {
        category: 'payment',
        action: 'payment_refunded',
        targetId,
        targetLabel: targetOrderNumber,
        orderNumber: targetOrderNumber,
        summary: `Refunded ৳${refundAmount} for ${targetOrderNumber} (${refundChannel}). Reason: ${cleanReason}`,
        actorId: req.user?.id,
        actorName,
        actorRole: req.user?.role,
        before: {
          stage: canonicalBefore.canonicalStage,
          paymentStatus: canonicalBefore.paymentStatus,
          paidAmount: canonicalBefore.paidAmount,
          dueAmount: canonicalBefore.dueAmount,
        },
        after: {
          stage: 'cancelled',
          paymentStatus: 'refunded',
          paidAmount: 0,
          dueAmount: 0,
          refundAmount,
          reason: cleanReason,
        },
      });

      const smsTemplate = `আপনার অর্ডারের রিফান্ড ৳${refundAmount} প্রসেস করা হয়েছে। অর্ডার নং: ${targetOrderNumber}। ধন্যবাদ, ডিজিটাল দর্জি।`;
      d.notifications.unshift({
        id: `notif-${Date.now().toString(36)}`,
        order_id: targetId,
        channel: 'sms',
        recipient: targetPhone,
        template: smsTemplate,
        status: 'sent',
        sent_at: nowIso,
      });
    });

    return res.json({
      success: true,
      message:
        refundChannel === 'sslcommerz'
          ? `SSLCommerz refund of ৳${refundAmount} initiated successfully.`
          : `Manual refund of ৳${refundAmount} recorded successfully.`,
      messageBn:
        refundChannel === 'sslcommerz'
          ? `SSLCommerz-এর মাধ্যমে ৳${refundAmount} রিফান্ড সফলভাবে শুরু হয়েছে।`
          : `৳${refundAmount} অফলাইন রিফান্ড সফলভাবে সংরক্ষণ হয়েছে।`,
      refundChannel,
      refundRefId,
      refundStatus,
      refundAmount,
      orderId: targetId,
      orderNumber: targetOrderNumber,
      order: updatedOrder,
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
 * GET /api/payment/refund-status/:orderId
 * Admin/Manager polling of live SSLCommerz bank refund settlement status via refund_ref_id.
 */
paymentRouter.get('/refund-status/:orderId', requireAdminOrManager, async (req: AuthenticatedRequest, res: Response) => {
  const { orderId } = req.params;
  const data = db.getData();
  const order: any = data.orders.find(o => o.id === orderId || o.orderNumber === orderId);
  const rmOrder: any = !order
    ? (data.ready_made_orders || []).find(ro => ro.id === orderId || ro.order_number === orderId)
    : null;

  if (!order && !rmOrder) {
    return res.status(404).json({ error: 'Order not found.' });
  }

  const targetId = order ? order.id : rmOrder.id;
  const payment = data.payments.find(p => p.order_id === targetId && p.provider === 'sslcommerz');
  const refundRefId = String(
    (order ? order.refundRefId : rmOrder.refundRefId) ||
      payment?.raw_response?.refund?.refund_ref_id ||
      ''
  ).trim();

  if (!refundRefId) {
    return res.status(400).json({
      ok: false,
      error: 'No SSLCommerz refund reference ID found for this order.',
      errorBn: 'এই অর্ডারের জন্য কোনো SSLCommerz রিফান্ড রেফারেন্স আইডি পাওয়া যায়নি।',
    });
  }

  const statusRes = await sslcommerz.queryRefundStatus(refundRefId);
  const checkedAt = new Date().toISOString();

  if (statusRes.ok) {
    db.mutate(d => {
      if (order) {
        const o: any = d.orders.find(item => item.id === order.id);
        if (o) {
          o.refundStatus = statusRes.status;
          o.refundStatusCheckedAt = checkedAt;
        }
      } else if (rmOrder) {
        const ro: any = (d.ready_made_orders || []).find(item => item.id === rmOrder.id);
        if (ro) {
          ro.refundStatus = statusRes.status;
          ro.refundStatusCheckedAt = checkedAt;
          ro.updated_at = checkedAt;
        }
      }
    });
  }

  return res.json({
    ok: statusRes.ok,
    refundRefId: statusRes.refund_ref_id || refundRefId,
    status: statusRes.status,
    initiatedOn: statusRes.initiated_on,
    refundedOn: statusRes.refunded_on,
    checkedAt,
    errorReason: statusRes.errorReason,
  });
});

/**
 * PUT /api/payment/cod-collected/:orderId
 * Cash-on-Delivery collection marking by Admin or Delivery Rider upon delivery.
 * Strictly blocked on cancelled/returned orders and before the order is Out for Delivery.
 */
paymentRouter.put('/cod-collected/:orderId', requirePermission('orders', 'edit'), (req: AuthenticatedRequest, res: Response) => {
  const { orderId } = req.params;
  const { amountCollected, notes } = req.body || {};
  const actorName = req.user?.name || req.user?.email || 'Staff';
  const nowIso = new Date().toISOString();

  let updatedOrder: any = null;
  let alreadyCollected = false;
  let rejection: { status: number; error: string; errorBn: string; code: string } | null = null;

  db.mutate(d => {
    const bespokeOrder: any = d.orders.find(o => o.id === orderId || o.orderNumber === orderId);
    const rmOrder: any = !bespokeOrder
      ? (d.ready_made_orders || []).find(ro => ro.id === orderId || ro.order_number === orderId)
      : null;

    if (!bespokeOrder && !rmOrder) return;

    const isRm = Boolean(rmOrder);
    const target: any = bespokeOrder || rmOrder;
    const orderNumber = isRm ? target.order_number : target.orderNumber;
    const state = resolveCanonicalOrderState(target, isRm);

    // Role-scope enforcement for COD collection:
    // Workshop tailors cannot collect COD; delivery riders can ONLY collect on stops assigned to themselves.
    if (req.user?.role === 'staff') {
      if (isWorkshopStaffUser(req.user)) {
        rejection = {
          status: 403,
          code: 'WORKSHOP_COD_FORBIDDEN',
          error: 'Workshop staff cannot record COD payment collections.',
          errorBn: 'ওয়ার্কশপ স্টাফ COD পেমেন্ট সংগ্রহ রেকর্ড করতে পারবেন না।',
        };
        return;
      }
      if (isDeliveryStaffUser(req.user) && !isStopAssignedToRider(target, req.user, d)) {
        rejection = {
          status: 403,
          code: 'RIDER_STOP_FORBIDDEN',
          error: 'You can only collect COD on stops assigned to you.',
          errorBn: 'আপনি শুধুমাত্র আপনার অ্যাসাইন করা স্টপের COD সংগ্রহ করতে পারবেন।',
        };
        return;
      }
    }

    if (state.isCancelled || state.isReturned || state.isRefunded) {
      rejection = {
        status: 400,
        code: 'ORDER_CANCELLED',
        error: 'Cannot collect COD on a cancelled, returned, or refunded order.',
        errorBn: 'বাতিল, রিটার্ন বা রিফান্ড হওয়া অর্ডারে COD সংগ্রহ করা যাবে না।',
      };
      return;
    }

    if (state.isSettled && state.dueAmount <= 0) {
      alreadyCollected = true;
      updatedOrder = target;
      return;
    }

    if (!canCollectCodAtStage(state.canonicalStage)) {
      rejection = {
        status: 400,
        code: 'COD_ONLY_AT_OUT_FOR_DELIVERY',
        error: `COD can only be collected once the order is Out for Delivery (current stage: ${state.canonicalStage}).`,
        errorBn: 'অর্ডার "ডেলিভারির জন্য বের হয়েছে" (Out for Delivery) ধাপে না পৌঁছানো পর্যন্ত COD সংগ্রহ করা যাবে না।',
      };
      return;
    }

    const amount = Number(amountCollected || state.dueAmount || state.totalAmount || 0);
    const finalPaid = state.totalAmount;

    capturePaymentSnapshot(target, isRm, 'cod_collected');
    applyCanonicalPaymentFields(
      target,
      isRm,
      {
        paymentStatus: 'cod_collected',
        paidAmount: finalPaid,
        dueAmount: 0,
        codCollectedAmount: amount,
        codCollectedAt: nowIso,
        codCollectedBy: actorName,
      },
      d
    );

    if (!isRm) {
      target.collectedAmount = Number(target.collectedAmount || 0) + amount;
      if (!target.statusHistory) target.statusHistory = [];
      target.statusHistory.push({
        stage: 'cod_collected',
        eventType: 'cod_collected',
        timestamp: nowIso,
        changedBy: actorName,
        noteEn: `COD collected (৳${amount}) by ${actorName}.${notes ? ` ${notes}` : ''}`,
        noteBn: `${actorName} কর্তৃক ক্যাশ অন ডেলিভারি (৳${amount}) সংগৃহীত হয়েছে।`,
      });
    } else {
      target.status_history = target.status_history || [];
      target.status_history.push({
        status: 'cod_collected',
        stage: 'cod_collected',
        eventType: 'cod_collected',
        changedBy: actorName,
        timestamp: nowIso,
        note: `COD collected (৳${amount}) by ${actorName}.${notes ? ` ${notes}` : ''}`,
      });
      target.updated_at = nowIso;

      for (const childOrder of d.orders) {
        if (childOrder.parentCartOrderNumber === target.order_number) {
          if (!childOrder.statusHistory) childOrder.statusHistory = [];
          childOrder.statusHistory.push({
            stage: 'cod_collected',
            eventType: 'cod_collected',
            timestamp: nowIso,
            changedBy: actorName,
            noteEn: `Remaining COD collected via parent order #${target.order_number} by ${actorName}.`,
            noteBn: `${actorName} কর্তৃক প্যারেন্ট অর্ডার #${target.order_number}-এর মাধ্যমে বাকি COD সংগৃহীত হয়েছে।`,
          });
        }
      }
    }

    const txnId = `COD-${orderNumber}-${Date.now().toString(36)}`;
    d.payments.unshift({
      id: `pay-${Date.now().toString(36)}`,
      order_id: target.id,
      orderId: target.id,
      orderNumber,
      provider: 'cash_on_delivery',
      method: 'cod',
      provider_txn_id: txnId,
      trxId: txnId,
      amount,
      status: 'cod_collected',
      raw_response: { collectedBy: actorName, notes },
      created_at: nowIso,
    } as any);

    appendAuditLog(d, {
      category: 'payment',
      action: 'cod_collected',
      targetId: target.id,
      targetLabel: orderNumber,
      orderNumber,
      summary: `Collected COD ৳${amount} for ${orderNumber}`,
      actorId: req.user?.id,
      actorName,
      actorRole: req.user?.role,
      before: {
        paymentStatus: state.paymentStatus,
        paidAmount: state.paidAmount,
        dueAmount: state.dueAmount,
      },
      after: {
        paymentStatus: 'cod_collected',
        paidAmount: finalPaid,
        dueAmount: 0,
      },
    });

    const recipientPhone = isRm
      ? target.customer_phone || '01700000000'
      : target.customerPhone || target.pickupAddress?.phone || '01700000000';
    const smsTemplate = `আপনার অর্ডারের ক্যাশ অন ডেলিভারি পেমেন্ট ৳${amount} সংগৃহীত হয়েছে। অর্ডার নং: ${orderNumber}। ডিজিটাল দর্জি ব্যবহার করার জন্য ধন্যবাদ!`;
    d.notifications.unshift({
      id: `notif-${Date.now().toString(36)}`,
      order_id: target.id,
      channel: 'sms',
      recipient: recipientPhone,
      template: smsTemplate,
      status: 'sent',
      sent_at: nowIso,
    });

    updatedOrder = target;
  });

  if (rejection) {
    return res.status(rejection.status).json({
      success: false,
      error: rejection.error,
      errorBn: rejection.errorBn,
      code: rejection.code,
    });
  }

  if (!updatedOrder) {
    return res.status(404).json({ error: 'Order not found.' });
  }

  const finalState = resolveCanonicalOrderState(updatedOrder, Boolean(updatedOrder.order_number));
  res.json({
    success: true,
    message: alreadyCollected
      ? 'COD payment was already recorded as collected.'
      : 'COD payment recorded as collected.',
    alreadyCollected,
    paymentStatus: finalState.paymentStatus,
    paidAmount: finalState.paidAmount,
    dueAmount: finalState.dueAmount,
    order: updatedOrder,
  });
});

/**
 * POST /api/payment/reverse/:orderId
 * Reverses a recorded payment or COD collection, restoring paymentStatus, paidAmount,
 * dueAmount, payment ledger rows, and totals across every admin view.
 */
paymentRouter.post(
  '/reverse/:orderId',
  requireCapability('canReversePayment', 'REVERSE_PAYMENT_FORBIDDEN'),
  (req: AuthenticatedRequest, res: Response) => {
  const { orderId } = req.params;
  const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 300) : '';
  const actorName = req.user?.name || req.user?.email || 'Admin';
  const nowIso = new Date().toISOString();

  let updatedOrder: any = null;
  let restoredState: ReturnType<typeof resolveCanonicalOrderState> | null = null;
  let rejection: { status: number; error: string; errorBn: string; code: string } | null = null;

  db.mutate(d => {
    const bespokeOrder: any = d.orders.find(o => o.id === orderId || o.orderNumber === orderId);
    const rmOrder: any = !bespokeOrder
      ? (d.ready_made_orders || []).find(ro => ro.id === orderId || ro.order_number === orderId)
      : null;

    if (!bespokeOrder && !rmOrder) return;

    const isRm = Boolean(rmOrder);
    const target: any = bespokeOrder || rmOrder;
    const orderNumber = isRm ? target.order_number : target.orderNumber;
    const state = resolveCanonicalOrderState(target, isRm);

    if (state.isCancelled || state.isReturned || state.isRefunded) {
      rejection = {
        status: 400,
        code: 'ORDER_CANCELLED_OR_REFUNDED',
        error: 'Cannot reverse payment on a cancelled, returned, or refunded order.',
        errorBn: 'বাতিল, রিটার্ন বা রিফান্ড হওয়া অর্ডারের পেমেন্ট রিভার্স করা যাবে না।',
      };
      return;
    }

    if (state.paidAmount <= 0 && !state.isSettled) {
      rejection = {
        status: 400,
        code: 'NOTHING_TO_REVERSE',
        error: 'This order has no collected payment to reverse.',
        errorBn: 'এই অর্ডারে রিভার্স করার মতো কোনো সংগৃহীত পেমেন্ট নেই।',
      };
      return;
    }

    const snap = target.lastPaymentSnapshot;
    const hasValidSnap =
      snap &&
      typeof snap.paidAmount === 'number' &&
      snap.paidAmount < state.paidAmount;

    const nextPaymentStatus = hasValidSnap
      ? snap.paymentStatus
      : state.paymentMethod === 'cod'
      ? 'cod_pending'
      : 'pending';
    const nextPaid = hasValidSnap ? Math.max(0, Math.min(state.totalAmount, snap.paidAmount)) : 0;
    const nextDue = Math.max(0, state.totalAmount - nextPaid);

    applyCanonicalPaymentFields(
      target,
      isRm,
      {
        paymentStatus: nextPaymentStatus,
        paidAmount: nextPaid,
        dueAmount: nextDue,
        clearCodMeta: true,
      },
      d
    );
    delete target.lastPaymentSnapshot;
    if (!isRm) {
      target.collectedAmount = nextPaid;
    }

    // Mark matching collected/verified payment rows in ledger as reversed
    for (const p of d.payments as any[]) {
      const pOrderId = p.order_id || p.orderId;
      const pOrderNum = p.order_number || p.orderNumber;
      const matches = pOrderId === target.id || (orderNumber && pOrderNum === orderNumber);
      if (!matches) continue;
      const pStatus = String(p.status || '').toLowerCase();
      if (['cod_collected', 'collected', 'paid', 'verified', 'completed'].includes(pStatus)) {
        p.status = 'reversed';
        p.reversedAt = nowIso;
        p.reversedBy = actorName;
        p.reverseReason = reason || 'Payment collection reversed by admin';
      }
    }

    const reversedAmount = Math.max(0, state.paidAmount - nextPaid);
    if (!isRm) {
      if (!target.statusHistory) target.statusHistory = [];
      target.statusHistory.push({
        stage: 'payment_reversed',
        eventType: 'payment_reversed',
        timestamp: nowIso,
        changedBy: actorName,
        noteEn: `Payment collection of ৳${reversedAmount} reversed by ${actorName}.${reason ? ` Reason: ${reason}` : ''}`,
        noteBn: `${actorName} কর্তৃক ৳${reversedAmount} পেমেন্ট সংগ্রহ বাতিল (রিভার্স) করা হয়েছে।${reason ? ` কারণ: ${reason}` : ''}`,
      });
    } else {
      target.status_history = target.status_history || [];
      target.status_history.push({
        status: 'payment_reversed',
        stage: 'payment_reversed',
        eventType: 'payment_reversed',
        changedBy: actorName,
        timestamp: nowIso,
        note: `Payment collection of ৳${reversedAmount} reversed by ${actorName}.${reason ? ` Reason: ${reason}` : ''}`,
      });
      target.updated_at = nowIso;

      for (const childOrder of d.orders) {
        if (childOrder.parentCartOrderNumber === target.order_number) {
          if (!childOrder.statusHistory) childOrder.statusHistory = [];
          childOrder.statusHistory.push({
            stage: 'payment_reversed',
            eventType: 'payment_reversed',
            timestamp: nowIso,
            changedBy: actorName,
            noteEn: `Payment reversed via parent order #${target.order_number} by ${actorName}.`,
            noteBn: `${actorName} কর্তৃক প্যারেন্ট অর্ডার #${target.order_number}-এর পেমেন্ট রিভার্স করা হয়েছে।`,
          });
        }
      }
    }

    const afterState = resolveCanonicalOrderState(target, isRm);
    appendAuditLog(d, {
      category: 'payment',
      action: 'payment_reversed',
      targetId: target.id,
      targetLabel: orderNumber,
      orderNumber,
      summary: `Reversed ৳${reversedAmount} collection on ${orderNumber}${reason ? ` (${reason})` : ''}`,
      actorId: req.user?.id,
      actorName,
      actorRole: req.user?.role,
      before: {
        paymentStatus: state.paymentStatus,
        paidAmount: state.paidAmount,
        dueAmount: state.dueAmount,
      },
      after: {
        paymentStatus: afterState.paymentStatus,
        paidAmount: afterState.paidAmount,
        dueAmount: afterState.dueAmount,
        ...(reason ? { reason } : {}),
      },
    });

    updatedOrder = target;
    restoredState = afterState;
  });

  if (rejection) {
    return res.status(rejection.status).json({
      success: false,
      error: rejection.error,
      errorBn: rejection.errorBn,
      code: rejection.code,
    });
  }

  if (!updatedOrder || !restoredState) {
    return res.status(404).json({ error: 'Order not found.' });
  }

  return res.json({
    success: true,
    message: 'Payment collection reversed successfully.',
    messageBn: 'পেমেন্ট সংগ্রহ সফলভাবে রিভার্স করা হয়েছে।',
    paymentStatus: restoredState.paymentStatus,
    paidAmount: restoredState.paidAmount,
    dueAmount: restoredState.dueAmount,
    order: updatedOrder,
  });
});

// ============================================================================
// MANUAL bKash / Nagad ADVANCE PAYMENT SUBMISSION & ADMIN VERIFICATION QUEUE
// ============================================================================

/**
 * POST /api/payment/manual-advance
 * Customer submits TrxID + sender mobile number after sending manual bKash/Nagad advance.
 * Marks the order as "advance_verification_pending" so Admin can verify or reject.
 */
paymentRouter.post('/manual-advance', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
  const {
    order_id,
    orderId,
    orderNumber,
    order_number,
    provider,
    senderNumber,
    sender_number,
    senderPhone,
    sender_phone,
    trxId,
    trx_id,
    amount,
    amountPaid,
    amount_paid,
    advance_type,
    advanceType,
  } = req.body || {};

  const targetId = String(order_id || orderId || orderNumber || order_number || '').trim();
  const normProvider = String(provider || '').trim().toLowerCase();
  const cleanSender = normalizePhoneDigits(senderNumber || sender_number || senderPhone || sender_phone);
  const cleanTrxId = String(trxId || trx_id || '').trim().toUpperCase();

  if (!targetId) {
    return res.status(400).json({
      success: false,
      code: 'ORDER_REQUIRED',
      error: 'Order ID or Order Number is required.',
      errorBn: 'অর্ডার নম্বর প্রয়োজন।',
    });
  }

  if (normProvider !== 'bkash' && normProvider !== 'nagad') {
    return res.status(400).json({
      success: false,
      code: 'INVALID_PROVIDER',
      error: 'Please select bKash or Nagad for manual advance payment.',
      errorBn: 'ম্যানুয়াল অগ্রিম পেমেন্টের জন্য বিকাশ বা নগদ নির্বাচন করুন।',
    });
  }

  const manualCfg = getManualAdvanceConfig();
  const targetMerchantNumber = normProvider === 'bkash' ? manualCfg.bkashNumber : manualCfg.nagadNumber;
  if (!targetMerchantNumber) {
    return res.status(400).json({
      success: false,
      code: 'MANUAL_NUMBER_NOT_CONFIGURED',
      error: `Manual ${normProvider === 'bkash' ? 'bKash' : 'Nagad'} advance is not enabled right now.`,
      errorBn: `ম্যানুয়াল ${normProvider === 'bkash' ? 'বিকাশ' : 'নগদ'} অগ্রিম পেমেন্ট বর্তমানে চালু নেই।`,
    });
  }

  if (!/^01[3-9]\d{8}$/.test(cleanSender)) {
    return res.status(400).json({
      success: false,
      code: 'INVALID_SENDER_PHONE',
      error: 'Please enter a valid 11-digit Bangladeshi sender mobile number (e.g., 017XXXXXXXX).',
      errorBn: 'অনুগ্রহ করে ১১ ডিজিটের সঠিক প্রেরক মোবাইল নম্বর লিখুন (যেমন: ০১৭XXXXXXXX)।',
    });
  }

  if (!/^[A-Z0-9-]{6,32}$/.test(cleanTrxId)) {
    return res.status(400).json({
      success: false,
      code: 'INVALID_TRX_ID',
      error: 'Please enter a valid Transaction ID (TrxID, 6–32 letters/numbers).',
      errorBn: 'অনুগ্রহ করে সঠিক ট্রানজেকশন আইডি (TrxID, ৬–৩২ অক্ষর/সংখ্যা) লিখুন।',
    });
  }

  const data = db.getData();
  let bespokeOrder = data.orders.find(
    (o) => o.id === targetId || o.orderNumber.toLowerCase() === targetId.toLowerCase()
  );
  let rmOrder = !bespokeOrder
    ? (data.ready_made_orders || []).find(
        (r) => r.id === targetId || r.order_number.toLowerCase() === targetId.toLowerCase()
      )
    : undefined;

  const targetOrder = bespokeOrder || rmOrder;
  if (!targetOrder) {
    return res.status(404).json({
      success: false,
      code: 'ORDER_NOT_FOUND',
      error: 'Order not found.',
      errorBn: 'অর্ডারটি খুঁজে পাওয়া যায়নি।',
    });
  }

  if (!isOrderOwnershipAuthorized(req, targetOrder)) {
    return res.status(403).json({
      success: false,
      code: 'UNAUTHORIZED',
      error: 'You are not authorized to submit payment proof for this order.',
      errorBn: 'এই অর্ডারের পেমেন্ট তথ্য জমা দেওয়ার অনুমতি আপনার নেই।',
    });
  }

  const isRm = Boolean(rmOrder);
  const currentPayStatus = String(
    isRm ? rmOrder!.payment_status : bespokeOrder!.paymentStatus || ''
  ).toLowerCase();
  if (isFinalizedPaymentStatus(currentPayStatus)) {
    return res.status(409).json({
      success: false,
      code: 'ALREADY_PAID',
      error: 'This order payment is already verified.',
      errorBn: 'এই অর্ডারের পেমেন্ট ইতিমধ্যেই যাচাই হয়ে গেছে।',
    });
  }

  const grandTotal = Number(isRm ? rmOrder!.total : bespokeOrder!.grandTotal || 0);
  const requestedAdv = String(advance_type || advanceType || (isRm ? rmOrder!.advance_option : bespokeOrder!.advanceOption) || 'advance');
  const expectedPayable = Number(
    (isRm ? rmOrder!.payable_amount : bespokeOrder!.payableAmount) ||
      (requestedAdv === 'advance' ? Math.round(grandTotal * 0.5) : grandTotal)
  );
  const rawSubmittedAmt = Number(amount ?? amountPaid ?? amount_paid);
  const submittedAmount =
    Number.isFinite(rawSubmittedAmt) && rawSubmittedAmt > 0
      ? Math.min(grandTotal, Math.round(rawSubmittedAmt))
      : expectedPayable;
  const nowIso = new Date().toISOString();
  const orderNumberVal = isRm ? rmOrder!.order_number : bespokeOrder!.orderNumber;
  const customerPhoneVal =
    (isRm ? rmOrder!.customer_phone : bespokeOrder!.customerPhone || bespokeOrder!.pickupAddress?.phone) || '';
  const resolvedAdvanceOption: 'advance' | 'full' = submittedAmount < grandTotal ? 'advance' : 'full';

  const proof = {
    provider: normProvider as 'bkash' | 'nagad',
    senderNumber: cleanSender,
    senderPhone: cleanSender,
    trxId: cleanTrxId,
    amount: submittedAmount,
    amountDeclared: submittedAmount,
    expectedAmount: expectedPayable,
    targetMerchantNumber,
    receiverNumber: targetMerchantNumber,
    advanceOption: resolvedAdvanceOption,
    advanceType: resolvedAdvanceOption,
    submittedAt: nowIso,
    status: 'pending_verification' as const,
  };

  let updatedOrder: any = null;
  db.mutate((d) => {
    if (isRm) {
      const target = (d.ready_made_orders || []).find((r) => r.id === rmOrder!.id);
      if (!target) return;
      target.payment_method = normProvider;
      target.payment_status = 'advance_verification_pending';
      (target as any).payment_trx_id = cleanTrxId;
      (target as any).manual_payment_proof = proof;
      target.payable_amount = submittedAmount;
      target.advance_option = proof.advanceOption;
      if (String(target.order_status || '').toLowerCase() === 'payment pending') {
        target.order_status = 'Pending';
      }
      target.status_history = target.status_history || [];
      target.status_history.push({
        status: target.order_status || 'Pending',
        timestamp: nowIso,
        note: `Manual ${normProvider.toUpperCase()} advance submitted (৳${submittedAmount}, TrxID: ${cleanTrxId}, From: ${cleanSender}). Awaiting admin verification.`,
      });
      target.updated_at = nowIso;

      for (const child of d.orders || []) {
        if (child.parentCartOrderNumber === target.order_number) {
          child.paymentMethod = normProvider;
          child.paymentStatus = 'advance_verification_pending';
          child.paymentTrxId = cleanTrxId;
          (child as any).manualPaymentProof = proof;
          if (child.currentStage === 'payment_pending') {
            child.currentStage =
              child.prePaymentStage ||
              (child.fabricSource === 'shop_fabric' ? 'fabric_received_at_shop' : 'pickup_scheduled');
          }
        }
      }

      d.payments.unshift({
        id: generateId('pay'),
        order_id: target.id,
        provider: normProvider,
        provider_txn_id: cleanTrxId,
        amount: submittedAmount,
        status: 'pending_verification',
        raw_response: proof,
        created_at: nowIso,
      });
      updatedOrder = target;
    } else {
      const target = d.orders.find((o) => o.id === bespokeOrder!.id);
      if (!target) return;
      target.paymentMethod = normProvider;
      target.paymentStatus = 'advance_verification_pending';
      target.paymentTrxId = cleanTrxId;
      (target as any).manualPaymentProof = proof;
      target.payableAmount = submittedAmount;
      target.advanceOption = proof.advanceOption;
      if (target.currentStage === 'payment_pending' || target.currentStage === 'cancelled') {
        target.currentStage =
          target.prePaymentStage ||
          (target.fabricSource === 'shop_fabric' ? 'fabric_received_at_shop' : 'pickup_scheduled');
        target.status = 'active';
      }
      target.statusHistory = target.statusHistory || [];
      target.statusHistory.push({
        stage: target.currentStage,
        timestamp: nowIso,
        noteEn: `Manual ${normProvider.toUpperCase()} advance submitted (৳${submittedAmount}, TrxID: ${cleanTrxId}, Sender: ${cleanSender}). Advance verification pending.`,
        noteBn: `ম্যানুয়াল ${normProvider === 'bkash' ? 'বিকাশ' : 'নগদ'} অগ্রিম জমা হয়েছে (৳${submittedAmount}, TrxID: ${cleanTrxId})। অ্যাডমিন যাচাই অপেক্ষমাণ।`,
      });
      d.payments.unshift({
        id: generateId('pay'),
        order_id: target.id,
        provider: normProvider,
        provider_txn_id: cleanTrxId,
        amount: submittedAmount,
        status: 'pending_verification',
        raw_response: proof,
        created_at: nowIso,
      });
      updatedOrder = target;
    }
  });

  broadcastServerNotification(
    {
      id: generateId('notif'),
      orderId: targetOrder.id,
      orderNumber: orderNumberVal,
      targetRole: 'admin',
      titleEn: `Manual ${normProvider === 'bkash' ? 'bKash' : 'Nagad'} Advance Submitted`,
      titleBn: `ম্যানুয়াল ${normProvider === 'bkash' ? 'বিকাশ' : 'নগদ'} অগ্রিম জমা`,
      messageEn: `Order #${orderNumberVal}: ৳${submittedAmount} via ${normProvider.toUpperCase()} (TrxID: ${cleanTrxId}, From: ${cleanSender}). Verify in Admin Payments.`,
      messageBn: `অর্ডার #${orderNumberVal}: ৳${submittedAmount} (${normProvider === 'bkash' ? 'বিকাশ' : 'নগদ'}, TrxID: ${cleanTrxId})। অ্যাডমিন পেমেন্টস থেকে যাচাই করুন।`,
      timestamp: nowIso,
      read: false,
      iconType: 'info',
    },
    updatedOrder
  );

  const trackToken = customerPhoneVal ? signOrderTrackToken(orderNumberVal, customerPhoneVal) : '';
  const redirectUrl = `/order/${encodeURIComponent(orderNumberVal)}/success?payment=manual_pending${
    trackToken ? `&track_token=${encodeURIComponent(trackToken)}` : ''
  }`;
  return res.json({
    success: true,
    orderId: targetOrder.id,
    orderNumber: orderNumberVal,
    orderType: isRm ? 'ready_made' : 'tailoring',
    paymentStatus: 'advance_verification_pending',
    expectedAmount: expectedPayable,
    proof,
    trackToken,
    redirectUrl,
    message: 'Advance payment proof submitted. Our team will verify your TrxID shortly.',
    messageBn: 'আপনার অগ্রিম পেমেন্টের তথ্য জমা হয়েছে। আমাদের টিম দ্রুত TrxID যাচাই করে নিশ্চিত করবে।',
  });
});

/**
 * GET /api/payment/manual-advance/queue
 * Admin/Manager queue of orders awaiting manual bKash/Nagad advance verification.
 */
paymentRouter.get('/manual-advance/queue', requireAdminOrManager, (_req: AuthenticatedRequest, res: Response) => {
  const data = db.getData();
  const items: any[] = [];

  for (const o of data.orders || []) {
    if (o.parentCartOrderNumber) continue;
    if (String(o.paymentStatus || '').toLowerCase() === 'advance_verification_pending') {
      const rawProof = (o as any).manualPaymentProof || {};
      const expectedAmt = Number(rawProof.expectedAmount || o.payableAmount || o.grandTotal || 0);
      const normalizedProof = {
        provider: rawProof.provider || o.paymentMethod || 'bkash',
        receiverNumber: rawProof.receiverNumber || rawProof.targetMerchantNumber || '',
        senderPhone: rawProof.senderPhone || rawProof.senderNumber || '',
        senderNumber: rawProof.senderNumber || rawProof.senderPhone || '',
        trxId: rawProof.trxId || o.paymentTrxId || '',
        amountDeclared: Number(rawProof.amountDeclared || rawProof.amount || o.payableAmount || 0),
        expectedAmount: expectedAmt,
        advanceType: rawProof.advanceType || rawProof.advanceOption || o.advanceOption || 'advance',
        submittedAt: rawProof.submittedAt || o.createdAt,
        status: rawProof.status || 'pending_verification',
        verifiedAt: rawProof.verifiedAt,
        verifiedBy: rawProof.verifiedBy,
        rejectedAt: rawProof.rejectedAt,
        rejectedBy: rawProof.rejectedBy,
        rejectionReason: rawProof.rejectionReason,
      };
      items.push({
        id: o.id,
        orderId: o.id,
        orderNumber: o.orderNumber,
        orderType: 'tailoring',
        isReadyMade: false,
        customerName: o.customerName || o.pickupAddress?.fullName || 'Customer',
        customerPhone: o.customerPhone || o.pickupAddress?.phone || '',
        grandTotal: Number(o.grandTotal || 0),
        expectedAmount: expectedAmt,
        advanceType: normalizedProof.advanceType,
        paymentStatus: o.paymentStatus,
        stage: o.currentStage,
        currentStage: o.currentStage,
        manualPaymentProof: normalizedProof,
        proof: normalizedProof,
        createdAt: o.createdAt,
      });
    }
  }

  for (const rmo of data.ready_made_orders || []) {
    if (String(rmo.payment_status || '').toLowerCase() === 'advance_verification_pending') {
      const rawProof = (rmo as any).manual_payment_proof || {};
      const expectedAmt = Number(rawProof.expectedAmount || rmo.payable_amount || rmo.total || 0);
      const normalizedProof = {
        provider: rawProof.provider || rmo.payment_method || 'bkash',
        receiverNumber: rawProof.receiverNumber || rawProof.targetMerchantNumber || '',
        senderPhone: rawProof.senderPhone || rawProof.senderNumber || '',
        senderNumber: rawProof.senderNumber || rawProof.senderPhone || '',
        trxId: rawProof.trxId || (rmo as any).payment_trx_id || '',
        amountDeclared: Number(rawProof.amountDeclared || rawProof.amount || rmo.payable_amount || 0),
        expectedAmount: expectedAmt,
        advanceType: rawProof.advanceType || rawProof.advanceOption || rmo.advance_option || 'advance',
        submittedAt: rawProof.submittedAt || rmo.created_at,
        status: rawProof.status || 'pending_verification',
        verifiedAt: rawProof.verifiedAt,
        verifiedBy: rawProof.verifiedBy,
        rejectedAt: rawProof.rejectedAt,
        rejectedBy: rawProof.rejectedBy,
        rejectionReason: rawProof.rejectionReason,
      };
      items.push({
        id: rmo.id,
        orderId: rmo.id,
        orderNumber: rmo.order_number,
        orderType: 'ready_made',
        isReadyMade: true,
        customerName: rmo.customer_name || 'Customer',
        customerPhone: rmo.customer_phone || '',
        grandTotal: Number(rmo.total || 0),
        expectedAmount: expectedAmt,
        advanceType: normalizedProof.advanceType,
        paymentStatus: rmo.payment_status,
        stage: rmo.order_status,
        currentStage: rmo.order_status,
        manualPaymentProof: normalizedProof,
        proof: normalizedProof,
        createdAt: rmo.created_at,
      });
    }
  }

  items.sort((a, b) => new Date(b.proof?.submittedAt || b.createdAt || 0).getTime() - new Date(a.proof?.submittedAt || a.createdAt || 0).getTime());
  return res.json({ success: true, queue: items, count: items.length, pendingCount: items.length });
});

/**
 * POST /api/payment/manual-advance/:orderId/verify
 * Admin/Manager approves a pending manual bKash/Nagad advance payment.
 * Updates canonical payment state + writes audit log.
 */
paymentRouter.post('/manual-advance/:orderId/verify', requireAdminOrManager, (req: AuthenticatedRequest, res: Response) => {
  const { orderId } = req.params;
  const note = String(req.body?.note || '').trim();
  const actorName = req.user?.name || req.user?.email || 'Admin';
  const nowIso = new Date().toISOString();

  let rejection: { status: number; error: string; code: string } | null = null;
  let updatedOrder: any = null;
  let nextState: any = null;
  let orderNumber = '';
  let verifiedAmount = 0;

  db.mutate((d) => {
    let target: any = d.orders.find((o) => o.id === orderId || o.orderNumber === orderId);
    let isRm = false;
    if (!target && d.ready_made_orders) {
      target = d.ready_made_orders.find((r) => r.id === orderId || r.order_number === orderId);
      isRm = Boolean(target);
    }
    if (!target) {
      rejection = { status: 404, error: 'Order not found.', code: 'ORDER_NOT_FOUND' };
      return;
    }

    const beforeState = resolveCanonicalOrderState(target, isRm);
    orderNumber = isRm ? target.order_number : target.orderNumber;
    const rawStatus = String(isRm ? target.payment_status : target.paymentStatus || '').toLowerCase();
    if (isFinalizedPaymentStatus(rawStatus)) {
      updatedOrder = target;
      nextState = beforeState;
      return;
    }
    if (rawStatus !== 'advance_verification_pending') {
      rejection = {
        status: 400,
        error: 'This order is not awaiting manual advance verification.',
        code: 'NOT_PENDING_VERIFICATION',
      };
      return;
    }

    const proof = isRm ? target.manual_payment_proof : target.manualPaymentProof;
    const grandTotal = Number(isRm ? target.total : target.grandTotal || 0);
    verifiedAmount = Math.min(
      grandTotal,
      Math.max(1, Number(req.body?.verifiedAmount || proof?.amount || (isRm ? target.payable_amount : target.payableAmount) || grandTotal))
    );
    const dueAmount = Math.max(0, Math.round(grandTotal - verifiedAmount));
    const finalPaymentStatus = dueAmount > 0 ? 'advance_paid' : 'paid';

    const resolvedMethod = proof?.provider || (isRm ? target.payment_method : target.paymentMethod) || 'bkash';
    if (isRm) target.payment_method = resolvedMethod;
    else target.paymentMethod = resolvedMethod;

    applyCanonicalPaymentFields(target, isRm, {
      paymentStatus: finalPaymentStatus,
      paidAmount: verifiedAmount,
      dueAmount,
      trxId: proof?.trxId || (isRm ? target.payment_trx_id : target.paymentTrxId),
    });

    if (proof) {
      proof.status = 'verified';
      proof.verifiedBy = actorName;
      proof.verifiedAt = nowIso;
      if (note) proof.adminNote = note;
    }

    if (isRm) {
      if (String(target.order_status || '').toLowerCase() === 'pending' || String(target.order_status || '').toLowerCase() === 'payment pending') {
        target.order_status = 'Confirmed';
      }
      target.status_history = target.status_history || [];
      target.status_history.push({
        status: target.order_status,
        timestamp: nowIso,
        note: `Manual ${String(proof?.provider || 'mobile').toUpperCase()} advance of ৳${verifiedAmount} verified by ${actorName} (TrxID: ${proof?.trxId || 'N/A'}).${dueAmount > 0 ? ` Remaining COD: ৳${dueAmount}.` : ' Paid in full.'}`,
      });
      target.updated_at = nowIso;
      for (const child of d.orders || []) {
        if (child.parentCartOrderNumber === target.order_number) {
          child.paymentMethod = proof?.provider || target.payment_method;
          applyCanonicalPaymentFields(child, false, {
            paymentStatus: finalPaymentStatus,
            paidAmount: Math.min(Number(child.grandTotal || 0), verifiedAmount),
            dueAmount: Math.max(0, Number(child.grandTotal || 0) - verifiedAmount),
            trxId: proof?.trxId,
          });
        }
      }
    } else {
      if (target.currentStage === 'payment_pending') {
        applyCanonicalStageFields(
          target,
          false,
          target.prePaymentStage || (target.fabricSource === 'shop_fabric' ? 'fabric_received_at_shop' : 'pickup_scheduled')
        );
      }
      target.statusHistory = target.statusHistory || [];
      target.statusHistory.push({
        stage: target.currentStage,
        timestamp: nowIso,
        noteEn: `Manual ${String(proof?.provider || 'mobile').toUpperCase()} advance of ৳${verifiedAmount} verified by ${actorName} (TrxID: ${proof?.trxId || 'N/A'}).${dueAmount > 0 ? ` Balance due on delivery: ৳${dueAmount}.` : ' Paid in full.'}`,
        noteBn: `${actorName} কর্তৃক ম্যানুয়াল অগ্রিম ৳${verifiedAmount} যাচাই হয়েছে (TrxID: ${proof?.trxId || 'N/A'})।`,
      });
    }

    const matchingPay = d.payments.find(
      (p) => p.order_id === target.id && p.provider_txn_id === (proof?.trxId || '')
    );
    if (matchingPay) {
      matchingPay.status = 'completed';
    }

    const afterState = resolveCanonicalOrderState(target, isRm);
    appendAuditLog(d, {
      category: 'payment',
      action: 'manual_advance_verified',
      targetId: target.id,
      targetLabel: orderNumber,
      orderNumber,
      summary: `Verified manual ${String(proof?.provider || 'mobile').toUpperCase()} advance of ৳${verifiedAmount} (TrxID: ${proof?.trxId || 'N/A'}) on ${orderNumber}`,
      actorId: req.user?.id,
      actorName,
      actorRole: req.user?.role,
      before: {
        paymentStatus: beforeState.paymentStatus,
        paidAmount: beforeState.paidAmount,
        dueAmount: beforeState.dueAmount,
      },
      after: {
        paymentStatus: afterState.paymentStatus,
        paidAmount: afterState.paidAmount,
        dueAmount: afterState.dueAmount,
        trxId: proof?.trxId,
        provider: proof?.provider,
      },
    });

    updatedOrder = target;
    nextState = afterState;
  });

  if (rejection) {
    return res.status((rejection as any).status).json({ success: false, ...(rejection as any) });
  }

  if (updatedOrder) {
    broadcastServerNotification(
      {
        id: generateId('notif'),
        orderId: updatedOrder.id,
        orderNumber,
        targetRole: 'customer',
        titleEn: 'Advance Payment Verified',
        titleBn: 'অগ্রিম পেমেন্ট যাচাই সম্পন্ন',
        messageEn: `Your advance payment of ৳${verifiedAmount} for order #${orderNumber} has been verified. Production is now confirmed.`,
        messageBn: `অর্ডার #${orderNumber}-এর জন্য আপনার ৳${verifiedAmount} অগ্রিম পেমেন্ট যাচাই সম্পন্ন হয়েছে।`,
        timestamp: nowIso,
        read: false,
        iconType: 'ready',
      },
      updatedOrder
    );
  }

  return res.json({
    success: true,
    message: 'Manual advance payment verified.',
    messageBn: 'ম্যানুয়াল অগ্রিম পেমেন্ট যাচাই হয়েছে।',
    paymentStatus: nextState?.paymentStatus,
    paidAmount: nextState?.paidAmount,
    dueAmount: nextState?.dueAmount,
    order: updatedOrder,
  });
});

/**
 * POST /api/payment/manual-advance/:orderId/reject
 * Admin/Manager rejects an unverified manual bKash/Nagad advance proof.
 * Writes audit log and notifies customer.
 */
paymentRouter.post('/manual-advance/:orderId/reject', requireAdminOrManager, (req: AuthenticatedRequest, res: Response) => {
  const { orderId } = req.params;
  const reason = String(req.body?.reason || 'Transaction ID could not be matched').trim();
  const actorName = req.user?.name || req.user?.email || 'Admin';
  const nowIso = new Date().toISOString();

  let rejection: { status: number; error: string; code: string } | null = null;
  let updatedOrder: any = null;
  let nextState: any = null;
  let orderNumber = '';

  db.mutate((d) => {
    let target: any = d.orders.find((o) => o.id === orderId || o.orderNumber === orderId);
    let isRm = false;
    if (!target && d.ready_made_orders) {
      target = d.ready_made_orders.find((r) => r.id === orderId || r.order_number === orderId);
      isRm = Boolean(target);
    }
    if (!target) {
      rejection = { status: 404, error: 'Order not found.', code: 'ORDER_NOT_FOUND' };
      return;
    }

    const beforeState = resolveCanonicalOrderState(target, isRm);
    orderNumber = isRm ? target.order_number : target.orderNumber;
    const proof = isRm ? target.manual_payment_proof : target.manualPaymentProof;
    const grandTotal = Number(isRm ? target.total : target.grandTotal || 0);

    applyCanonicalPaymentFields(target, isRm, {
      paymentStatus: 'failed',
      paidAmount: 0,
      dueAmount: grandTotal,
    });

    if (proof) {
      proof.status = 'rejected';
      proof.rejectedBy = actorName;
      proof.rejectedAt = nowIso;
      proof.rejectionReason = reason;
    }

    if (isRm) {
      target.order_status = 'Payment Pending';
      target.status_history = target.status_history || [];
      target.status_history.push({
        status: 'Payment Pending',
        timestamp: nowIso,
        note: `Manual advance rejected by ${actorName}: ${reason}.`,
      });
      target.updated_at = nowIso;
      for (const child of d.orders || []) {
        if (child.parentCartOrderNumber === target.order_number) {
          applyCanonicalPaymentFields(child, false, {
            paymentStatus: 'failed',
            paidAmount: 0,
            dueAmount: Number(child.grandTotal || 0),
          });
        }
      }
    } else {
      target.currentStage = 'payment_pending';
      target.statusHistory = target.statusHistory || [];
      target.statusHistory.push({
        stage: 'payment_pending',
        timestamp: nowIso,
        noteEn: `Manual advance proof rejected by ${actorName}: ${reason}. Please resubmit a valid TrxID or pay online.`,
        noteBn: `ম্যানুয়াল অগ্রিম পেমেন্ট যাচাই ব্যর্থ হয়েছে (${reason})। অনুগ্রহ করে সঠিক TrxID আবার জমা দিন।`,
      });
    }

    const matchingPay = d.payments.find(
      (p) => p.order_id === target.id && p.provider_txn_id === (proof?.trxId || '')
    );
    if (matchingPay) {
      matchingPay.status = 'failed';
    }

    const afterState = resolveCanonicalOrderState(target, isRm);
    appendAuditLog(d, {
      category: 'payment',
      action: 'manual_advance_rejected',
      targetId: target.id,
      targetLabel: orderNumber,
      orderNumber,
      summary: `Rejected manual advance on ${orderNumber}: ${reason}`,
      actorId: req.user?.id,
      actorName,
      actorRole: req.user?.role,
      before: {
        paymentStatus: beforeState.paymentStatus,
        paidAmount: beforeState.paidAmount,
        dueAmount: beforeState.dueAmount,
      },
      after: {
        paymentStatus: afterState.paymentStatus,
        paidAmount: afterState.paidAmount,
        dueAmount: afterState.dueAmount,
        reason,
      },
    });

    updatedOrder = target;
    nextState = afterState;
  });

  if (rejection) {
    return res.status((rejection as any).status).json({ success: false, ...(rejection as any) });
  }

  if (updatedOrder) {
    broadcastServerNotification(
      {
        id: generateId('notif'),
        orderId: updatedOrder.id,
        orderNumber,
        targetRole: 'customer',
        titleEn: 'Advance Payment Needs Attention',
        titleBn: 'অগ্রিম পেমেন্ট পুনরায় যাচাই প্রয়োজন',
        messageEn: `Your manual advance for order #${orderNumber} could not be verified (${reason}). Please contact us or resubmit TrxID.`,
        messageBn: `অর্ডার #${orderNumber}-এর ম্যানুয়াল অগ্রিম যাচাই করা যায়নি (${reason})। অনুগ্রহ করে যোগাযোগ করুন বা সঠিক TrxID দিন।`,
        timestamp: nowIso,
        read: false,
        iconType: 'alert',
      },
      updatedOrder
    );
  }

  return res.json({
    success: true,
    message: 'Manual advance payment rejected.',
    messageBn: 'ম্যানুয়াল অগ্রিম পেমেন্ট বাতিল/প্রত্যাখ্যান করা হয়েছে।',
    paymentStatus: nextState?.paymentStatus,
    paidAmount: nextState?.paidAmount,
    dueAmount: nextState?.dueAmount,
    order: updatedOrder,
  });
});

