import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useTailor } from '../context/TailorContext';
import { useAuth } from '../context/AuthContext';
import { useRouter } from '../context/RouterContext';
import { OrderStage, TailorOrder } from '../types/tailor';
import {
  customerApi,
  ordersApi,
  alterationsApi,
  fetchWithTimeout,
  SecurityChallengePayload,
} from '../services/api';
import { realtimeNotificationService } from '../services/realtimeNotifications';
import { normalizeCanonicalStage, getStageMeta } from '../utils/orderStageMeta';
import { getLogisticsStatusMeta } from '../utils/googleMapsLinks';
import {
  convertBengaliDigitsToAscii,
  formatBDPhoneInput,
} from '../utils/validation';
import { SecurityChallengeBox } from './common/SecurityChallengeBox';
import { DEFAULT_SERVICE_RADIUS_KM } from '../utils/geoDistance';
import { formatDistrictThanaLabel } from '../utils/bangladeshGeoResolver';
import { formatBDT, toBengaliNumerals } from '../utils/currency';
import { Analytics } from '../utils/analytics';
import { saveRecentGuestOrder } from '../utils/guestOrders';
import { evaluateCustomerCancelEligibility } from '../utils/orderCancelRules';
import {
  AlterationRequest,
  buildAlterationWhatsAppUrl,
  evaluateAlterationEligibility,
  getAlterationIssueLabel,
  getAlterationStageMeta,
} from '../utils/alterationRules';
import { CancelOrderModal } from './common/CancelOrderModal';
import { RequestAlterationModal } from './common/RequestAlterationModal';
import { resolveShopContact } from '../config/contactInfo';
import { formatSplitReadyMadeEstimate } from '../config/deliveryFees';
import { consumePendingTrackContext } from '../utils/trackingNavigation';
import { toast } from 'sonner';
import {
  Truck,
  Scissors,
  CheckCircle2,
  Clock,
  MapPin,
  Phone,
  User,
  Package,
  Sparkles,
  ShieldCheck,
  Play,
  AlertCircle,
  Search,
  Hash,
  FlaskConical,
  Calendar,
  Shirt,
  ShoppingBag,
  Copy,
  Check,
  CreditCard,
  ChevronDown,
  ChevronUp,
  Loader2,
  RefreshCw,
  XCircle,
  X,
  MessageCircle,
  KeyRound,
} from 'lucide-react';

function formatHistoryDateTime(timestamp: string, lang: 'en' | 'bn'): string {
  const date = new Date(timestamp);
  if (isNaN(date.getTime())) return '';
  try {
    return date.toLocaleString(lang === 'bn' ? 'bn-BD' : 'en-GB', {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
}

function formatShortDate(dateInput: string | undefined, lang: 'en' | 'bn'): string {
  if (!dateInput) return '';
  const date = new Date(dateInput);
  if (isNaN(date.getTime())) return dateInput;
  try {
    return date.toLocaleDateString(lang === 'bn' ? 'bn-BD' : 'en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return dateInput;
  }
}

export const OrderTracker: React.FC = () => {
  const {
    lang,
    t,
    orders,
    role,
    shopSettings,
    activeTrackingId,
    setActiveTrackingId,
    simulateOrderProgress,
    updateOrderStage,
    setActiveStep,
  } = useTailor();

  const { user, isAdmin } = useAuth();
  const { search } = useRouter();
  const isStaffOrAdmin =
    isAdmin ||
    user?.role === 'admin' ||
    user?.role === 'staff' ||
    (role as string) === 'admin' ||
    role === 'tailor_master';

  const formatPrice = useCallback(
    (amount: number) => formatBDT(amount, { useBanglaNumerals: lang === 'bn' }),
    [lang]
  );
  const fmtNum = useCallback(
    (val: number | string) => (lang === 'bn' ? toBengaliNumerals(val) : String(val)),
    [lang]
  );

  // Guest / Manual Order Lookup State
  const [searchOrderId, setSearchOrderId] = useState('');
  const [searchToken, setSearchToken] = useState('');
  const [searchPhone, setSearchPhone] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [captchaRequired, setCaptchaRequired] = useState(false);
  const [challenge, setChallenge] = useState<SecurityChallengePayload | null>(null);
  const [captchaAnswer, setCaptchaAnswer] = useState('');
  const [retryAfterSeconds, setRetryAfterSeconds] = useState(0);
  const [isSearching, setIsSearching] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchedOrder, setSearchedOrder] = useState<TailorOrder | null>(null);
  const [hasSearched, setHasSearched] = useState(false);
  const [isSearchExpanded, setIsSearchExpanded] = useState(true);

  // Logged-in customer orders (Tailoring + Ready-Made + Combined)
  const [customerOrders, setCustomerOrders] = useState<TailorOrder[]>([]);

  // Utility interaction states
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [isRetryingPayment, setIsRetryingPayment] = useState(false);
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [alterationModalOpen, setAlterationModalOpen] = useState(false);
  const [orderAlterations, setOrderAlterations] = useState<AlterationRequest[]>([]);
  const [activeTrackToken, setActiveTrackToken] = useState<string>('');

  // Mobile compact timeline & collapsible section states
  const [expandedStages, setExpandedStages] = useState<Record<string, boolean>>({});
  const [mobileSections, setMobileSections] = useState<{
    items: boolean;
    payment: boolean;
    delivery: boolean;
  }>({
    items: false,
    payment: false,
    delivery: false,
  });

  const resolveTrackErrorMessage = useCallback(
    (err: any, fallbackEn: string, fallbackBn: string): string => {
      if (lang === 'bn' && err?.data?.errorBn) {
        return err.data.errorBn;
      }
      const code = String(err?.code || err?.data?.code || '').toUpperCase();
      if (code === 'ORDER_TRACK_FAILED' || code === 'ORDER_NOT_FOUND' || code === 'PHONE_MISMATCH') {
        return t(
          'We could not find an order matching those details. Please check your tracking token and Order ID from your confirmation receipt.',
          'এই তথ্যের সাথে কোনো অর্ডার পাওয়া যায়নি। অনুগ্রহ করে আপনার রসিদের ট্র্যাকিং টোকেন ও অর্ডার আইডি যাচাই করুন।'
        );
      }
      if (code === 'MISSING_TRACK_FIELDS') {
        return t(
          'Please enter your tracking token (or sign in to view your orders).',
          'অনুগ্রহ করে আপনার ট্র্যাকিং টোকেন লিখুন (অথবা অর্ডার দেখতে লগইন করুন)।'
        );
      }
      return err?.message || t(fallbackEn, fallbackBn);
    },
    [lang, t]
  );

  const handleCopyText = async (value: string, key: string, labelEn: string, labelBn: string) => {
    if (!value) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
      }
      setCopiedKey(key);
      toast.success(t(`${labelEn} copied`, `${labelBn} কপি হয়েছে`));
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 2000);
    } catch {
      toast.error(t('Could not copy automatically', 'স্বয়ংক্রিয়ভাবে কপি করা যায়নি'));
    }
  };

  // Fetch logged-in customer's complete order history (Tailoring + Ready-Made + Combined)
  useEffect(() => {
    if (!user) {
      setCustomerOrders([]);
      return;
    }
    let active = true;
    customerApi
      .getOrders()
      .then((res) => {
        if (!active) return;
        const list = Array.isArray(res?.orders) ? (res.orders as TailorOrder[]) : [];
        setCustomerOrders(list);
      })
      .catch(() => {
        if (active) setCustomerOrders([]);
      });
    return () => {
      active = false;
    };
  }, [user?.id]);

  // Combined deduplicated list of user's available orders (newest first)
  const availableOrders = useMemo(() => {
    const map = new Map<string, TailorOrder>();
    for (const ord of customerOrders) {
      const key = (ord.orderNumber || ord.id || '').toLowerCase();
      if (key) map.set(key, ord);
    }
    for (const ord of orders) {
      const key = (ord.orderNumber || ord.id || '').toLowerCase();
      if (key && !map.has(key)) {
        map.set(key, ord);
      }
    }
    return Array.from(map.values()).sort(
      (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
    );
  }, [customerOrders, orders]);

  // Auto-fill and auto-track from safe URL token or sessionStorage handoff (never keeping ?phone= in URL)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(search || window.location.search);
    const orderIdParam = (params.get('orderId') || params.get('orderNumber') || '').trim();
    const trackTokenParam = (params.get('track_token') || params.get('token') || '').trim();
    const legacyPhoneParam = (params.get('phone') || '').trim();

    // Immediately strip any legacy ?phone= query param from the address bar for customer privacy
    if (legacyPhoneParam) {
      params.delete('phone');
      const cleanedQs = params.toString();
      window.history.replaceState(
        null,
        '',
        `${window.location.pathname}${cleanedQs ? `?${cleanedQs}` : ''}`
      );
    }

    if (!orderIdParam && !trackTokenParam) return;

    const sessionCtx = orderIdParam ? consumePendingTrackContext(orderIdParam) : null;
    const resolvedToken = trackTokenParam || sessionCtx?.trackToken || '';
    const resolvedPhone = legacyPhoneParam || sessionCtx?.phone || '';

    let cancelled = false;
    setSearchError(null);
    if (orderIdParam) setSearchOrderId(orderIdParam);
    if (resolvedToken) {
      setActiveTrackToken(resolvedToken);
      setSearchToken(resolvedToken);
    }

    if (resolvedToken || user) {
      if (resolvedPhone) {
        setSearchPhone(formatBDPhoneInput(resolvedPhone) || resolvedPhone);
      }
      setIsSearching(true);
      ordersApi
        .trackOrder(orderIdParam, resolvedPhone || undefined, resolvedToken || undefined)
        .then((res) => {
          if (cancelled) return;
          if (res?.order) {
            setSearchedOrder(res.order);
            if (res.order.trackToken) {
              setActiveTrackToken(res.order.trackToken);
              setSearchToken(res.order.trackToken);
            }
            setIsSearchExpanded(false);
            const knownPhone =
              resolvedPhone ||
              res.order.customerPhone ||
              res.order.pickupAddress?.phone ||
              '';
            if (!user && knownPhone) {
              saveRecentGuestOrder({
                orderNumber: res.order.orderNumber || orderIdParam,
                phone: knownPhone,
                trackToken: res.order.trackToken || resolvedToken || undefined,
                garmentSummary: res.order.garment?.nameEn,
                total: Number(res.order.grandTotal ?? res.order.total ?? 0) || undefined,
              });
            }
            if (knownPhone) {
              realtimeNotificationService.setTrackedOrder(
                res.order.orderNumber || orderIdParam,
                knownPhone
              );
            }
          }
        })
        .catch((err: any) => {
          if (cancelled) return;
          setSearchError(
            resolveTrackErrorMessage(
              err,
              'We could not find an order matching those details. Please check your tracking token and Order ID.',
              'এই তথ্যের সাথে কোনো অর্ডার পাওয়া যায়নি। অনুগ্রহ করে আপনার ট্র্যাকিং টোকেন ও অর্ডার আইডি যাচাই করুন।'
            )
          );
          setIsSearchExpanded(true);
        })
        .finally(() => {
          if (!cancelled) setIsSearching(false);
        });
    } else {
      setHasSearched(false);
      setSearchedOrder(null);
    }

    return () => {
      cancelled = true;
    };
  }, [search, user, resolveTrackErrorMessage]);

  // Resolve the active order to display
  const currentOrder: TailorOrder | null = useMemo(() => {
    if (searchedOrder) return searchedOrder;
    if (!hasSearched && typeof window !== 'undefined') {
      const params = new URLSearchParams(search || window.location.search);
      const urlOrderId = (params.get('orderId') || params.get('orderNumber') || '').trim().toLowerCase();
      if (urlOrderId) {
        const byUrl = availableOrders.find(
          (o) =>
            (o.orderNumber || '').toLowerCase() === urlOrderId ||
            (o.id || '').toLowerCase() === urlOrderId
        );
        if (byUrl) return byUrl;
      }
    }
    if (!hasSearched && activeTrackingId) {
      const byActive = availableOrders.find(
        (o) => o.id === activeTrackingId || o.orderNumber === activeTrackingId
      );
      if (byActive) return byActive;
    }
    // Logged-in customer convenience: auto-open their most recent order when visiting directly
    if (!hasSearched && user && availableOrders.length > 0) {
      return availableOrders[0];
    }
    return null;
  }, [searchedOrder, hasSearched, activeTrackingId, availableOrders, user, search]);

  // Auto-collapse search form & reset mobile accordion states when switching orders
  useEffect(() => {
    if (currentOrder) {
      setIsSearchExpanded(false);
      setExpandedStages({});
      setMobileSections({ items: false, payment: false, delivery: false });
      const phone = currentOrder.customerPhone || currentOrder.pickupAddress?.phone || user?.phone;
      if (currentOrder.orderNumber && phone) {
        realtimeNotificationService.setTrackedOrder(currentOrder.orderNumber, phone);
      }
    } else {
      setIsSearchExpanded(true);
    }
  }, [currentOrder?.id, currentOrder?.orderNumber, user?.phone]);

  // Listen to scoped SSE order update events live
  useEffect(() => {
    const handleLiveOrderUpdate = (e: Event) => {
      const customEvent = e as CustomEvent;
      const detail = customEvent.detail;
      if (!detail || !currentOrder) return;

      const isMatch =
        currentOrder.id === detail.orderId || currentOrder.orderNumber === detail.orderNumber;

      if (isMatch) {
        const canonicalNext = normalizeCanonicalStage(
          detail.stage || detail.order?.currentStage
        ) as OrderStage;
        const updatedRecord: TailorOrder = detail.order
          ? { ...currentOrder, ...detail.order, currentStage: canonicalNext }
          : {
              ...currentOrder,
              currentStage: canonicalNext,
              statusHistory: [
                ...(currentOrder.statusHistory || []),
                {
                  stage: canonicalNext,
                  timestamp: new Date().toISOString(),
                  noteEn: detail.notification?.messageEn || `Status updated to ${canonicalNext}`,
                  noteBn: detail.notification?.messageBn || 'স্ট্যাটাস আপডেট হয়েছে',
                },
              ],
            };
        setSearchedOrder(updatedRecord);
        setCustomerOrders((prev) =>
          prev.map((o) =>
            o.id === updatedRecord.id || o.orderNumber === updatedRecord.orderNumber
              ? updatedRecord
              : o
          )
        );
        toast.success(
          detail.notification?.stageTitleEn
            ? t(
                `Live Update: ${detail.notification.stageTitleEn}`,
                `লাইভ আপডেট: ${detail.notification.stageTitleBn || detail.notification.stageTitleEn}`
              )
            : t('Order status updated!', 'অর্ডার স্ট্যাটাস আপডেট হয়েছে!')
        );
      }
    };

    window.addEventListener('digitaldorji:order_updated', handleLiveOrderUpdate);
    return () => window.removeEventListener('digitaldorji:order_updated', handleLiveOrderUpdate);
  }, [currentOrder, t]);

  const handleTrackSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setSearchError(null);
    setHasSearched(true);

    const cleanOrderNumber = searchOrderId.trim();
    const cleanToken = searchToken.trim();
    const cleanPhone = convertBengaliDigitsToAscii(searchPhone).replace(/\D/g, '');

    if (!cleanToken && !cleanOrderNumber) {
      const msg = t(
        'Please enter your tracking token from your confirmation receipt.',
        'অনুগ্রহ করে আপনার রসিদের ট্র্যাকিং টোকেন লিখুন।'
      );
      setSearchError(msg);
      toast.error(msg);
      return;
    }

    setIsSearching(true);

    try {
      const res = await ordersApi.trackOrder(
        cleanOrderNumber,
        cleanPhone || undefined,
        cleanToken || undefined,
        {
          website: honeypot || undefined,
          challengeToken: captchaRequired && challenge ? challenge.challengeToken : undefined,
          captchaAnswer: captchaRequired ? captchaAnswer.trim() : undefined,
        }
      );
      if (res && res.order) {
        setSearchedOrder(res.order);
        if (res.order.trackToken) {
          setActiveTrackToken(res.order.trackToken);
          setSearchToken(res.order.trackToken);
        }
        setCaptchaRequired(false);
        setChallenge(null);
        setCaptchaAnswer('');
        setRetryAfterSeconds(0);
        setIsSearchExpanded(false);
        const resolvedPhone =
          cleanPhone || res.order.customerPhone || res.order.pickupAddress?.phone || '';
        if (!user && resolvedPhone) {
          saveRecentGuestOrder({
            orderNumber: res.order.orderNumber || cleanOrderNumber,
            phone: resolvedPhone,
            trackToken: res.order.trackToken || cleanToken || undefined,
            garmentSummary: res.order.garment?.nameEn,
            total: Number(res.order.grandTotal ?? res.order.total ?? 0) || undefined,
          });
        }
        if (resolvedPhone) {
          realtimeNotificationService.setTrackedOrder(
            res.order.orderNumber || cleanOrderNumber,
            resolvedPhone
          );
        }
        Analytics.trackOrderSearch(res.order.orderNumber || cleanOrderNumber);
        toast.success(t('Order found!', 'অর্ডার পাওয়া গেছে!'));
      } else {
        const notFoundMsg = t(
          'We could not find an order matching those details. Please check your tracking token and Order ID.',
          'এই তথ্যের সাথে কোনো অর্ডার পাওয়া যায়নি। অনুগ্রহ করে আপনার ট্র্যাকিং টোকেন ও অর্ডার আইডি যাচাই করুন।'
        );
        setSearchError(notFoundMsg);
        setSearchedOrder(null);
        toast.error(notFoundMsg);
      }
    } catch (err: any) {
      const errData = err?.data || {};
      if (errData.captchaRequired) {
        setCaptchaRequired(true);
        if (errData.challenge) {
          setChallenge(errData.challenge);
          setCaptchaAnswer('');
        }
      }
      if (Number(errData.retryAfterSeconds) > 0) {
        setRetryAfterSeconds(Number(errData.retryAfterSeconds));
      }
      const errMsg = resolveTrackErrorMessage(
        err,
        'We could not find an order matching those details. Please check your tracking token and Order ID.',
        'এই তথ্যের সাথে কোনো অর্ডার পাওয়া যায়নি। অনুগ্রহ করে আপনার ট্র্যাকিং টোকেন ও অর্ডার আইডি যাচাই করুন।'
      );
      setSearchError(errMsg);
      setSearchedOrder(null);
      toast.error(errMsg);
    } finally {
      setIsSearching(false);
    }
  };

  const handleRefreshOrder = async () => {
    if (!currentOrder || isRefreshing) return;
    const phone =
      currentOrder.customerPhone || currentOrder.pickupAddress?.phone || searchPhone || user?.phone || '';
    const token = activeTrackToken || (currentOrder as any).trackToken || '';
    if ((!phone && !token) || !currentOrder.orderNumber) return;

    setIsRefreshing(true);
    try {
      const res = await ordersApi.trackOrder(
        currentOrder.orderNumber,
        phone || undefined,
        token || undefined
      );
      if (res?.order) {
        setSearchedOrder(res.order);
        if (res.order.trackToken) setActiveTrackToken(res.order.trackToken);
        setCustomerOrders((prev) =>
          prev.map((o) =>
            o.orderNumber === res.order.orderNumber ? res.order : o
          )
        );
        toast.success(t('Tracking status refreshed', 'ট্র্যাকিং স্ট্যাটাস রিফ্রেশ হয়েছে'));
      }
    } catch {
      toast.error(t('Could not refresh right now', 'এই মুহূর্তে রিফ্রেশ করা যায়নি'));
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleRetryOnlinePayment = async () => {
    if (!currentOrder || isRetryingPayment) return;
    const phone =
      currentOrder.customerPhone ||
      currentOrder.pickupAddress?.phone ||
      convertBengaliDigitsToAscii(searchPhone).replace(/\D/g, '') ||
      user?.phone ||
      '';

    setIsRetryingPayment(true);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };

      const methodStr = String(currentOrder.paymentMethod || 'bkash').toLowerCase();
      const onlineMethod =
        methodStr === 'nagad' || methodStr === 'card' || methodStr === 'bkash' || methodStr === 'sslcommerz'
          ? methodStr
          : 'bkash';

      const res = await fetchWithTimeout('/api/payment/initiate', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          order_id: currentOrder.id,
          orderNumber: currentOrder.orderNumber,
          payment_method: onlineMethod,
          advance_type: currentOrder.advanceOption === 'advance' ? 'advance' : 'full',
          phone,
        }),
        timeoutMs: 15000,
      });
      const data = await res.json();
      if (res.ok && data.status === 'SUCCESS' && data.GatewayPageURL) {
        window.location.href = data.GatewayPageURL;
        return;
      }
      toast.error(
        data?.errorBn && lang === 'bn'
          ? data.errorBn
          : data?.error ||
              t(
                'Could not start payment session. Please contact shop helpline.',
                'পেমেন্ট শুরু করা যায়নি। অনুগ্রহ করে শপ হেল্পলাইনে যোগাযোগ করুন।'
              )
      );
    } catch {
      toast.error(
        t(
          'Network error while connecting to payment gateway.',
          'পেমেন্ট গেটওয়েতে সংযোগে সমস্যা হয়েছে। আবার চেষ্টা করুন।'
        )
      );
    } finally {
      setIsRetryingPayment(false);
    }
  };

  const isDemoOrder = !!(
    currentOrder?.isDemo ||
    currentOrder?.isFictionalDemo ||
    (currentOrder?.orderNumber && currentOrder.orderNumber.startsWith('DEMO-'))
  );
  const canSimulate = isDemoOrder || isStaffOrAdmin;

  const resolvedOrderType =
    currentOrder?.orderType ||
    ((currentOrder as any)?.isReadyMade
      ? 'ready_made'
      : currentOrder?.fabricDetails?.fabricSource === 'shop_fabric'
      ? 'fabric_and_tailoring'
      : 'custom_own_fabric');

  const needsSampleRunnerPickup =
    currentOrder?.measurementMethod === 'reference_sample' &&
    currentOrder?.referenceClothDetails?.pickupMode !== 'photo_only' &&
    !currentOrder?.referenceClothDetails?.usePhotoAndDimensionsOnly;

  const combinedHasOwnFabricOrSamplePickup =
    resolvedOrderType === 'combined_order' &&
    (Boolean(currentOrder?.pickupSchedule) ||
      (Array.isArray(currentOrder?.items) &&
        currentOrder.items.some((i: any) => {
          const td = i.tailor_details;
          if (!td) return false;
          const isOwn =
            td.fabricSource === 'customer_provided' ||
            td.fabricSource === 'customer_own' ||
            td.fabric_source === 'customer_provided';
          const isSample =
            td.measurementMethod === 'reference_sample' &&
            td.referenceClothDetails?.pickupMode !== 'photo_only' &&
            !td.referenceClothDetails?.usePhotoAndDimensionsOnly;
          return Boolean(isOwn || isSample);
        })) ||
      (Array.isArray(currentOrder?.childTailoringOrders) &&
        currentOrder.childTailoringOrders.some(
          (c) => c.fabricSource === 'customer_provided' || c.orderType === 'custom_own_fabric'
        )));

  const hasPickupStages =
    resolvedOrderType === 'custom_own_fabric' ||
    (resolvedOrderType === 'fabric_and_tailoring' && needsSampleRunnerPickup) ||
    combinedHasOwnFabricOrSamplePickup;

  const isSampleOnlyPickup =
    resolvedOrderType === 'fabric_and_tailoring' && needsSampleRunnerPickup;

  const configuredRadiusKm =
    typeof shopSettings?.pickupServiceRadiusKm === 'number' && shopSettings.pickupServiceRadiusKm > 0
      ? shopSettings.pickupServiceRadiusKm
      : DEFAULT_SERVICE_RADIUS_KM;

  const nonTailoredOrderItems = useMemo(
    () =>
      Array.isArray(currentOrder?.items)
        ? currentOrder.items.filter((i: any) => i.item_type !== 'tailored' && !i.tailor_details)
        : [],
    [currentOrder?.items]
  );
  const hasAccessoriesItems =
    Boolean((currentOrder as any)?.hasAccessories) ||
    nonTailoredOrderItems.some((i: any) => i.department === 'accessories');
  const hasClothesItems = nonTailoredOrderItems.some((i: any) => i.department !== 'accessories');
  const isAccessoriesOnlyOrder =
    resolvedOrderType === 'ready_made' &&
    (Boolean((currentOrder as any)?.isAccessoriesOnly) ||
      (hasAccessoriesItems && !hasClothesItems));

  const allStagesMeta: {
    stage: OrderStage;
    labelEn: string;
    labelBn: string;
    descEn: string;
    descBn: string;
    icon: any;
  }[] = [
    {
      stage: 'pickup_scheduled',
      labelEn: isSampleOnlyPickup
        ? `Sample Garment Pickup Scheduled (${configuredRadiusKm.toFixed(1)} km Local Zone)`
        : `Fabric Pickup Scheduled (${configuredRadiusKm.toFixed(1)} km Local Zone)`,
      labelBn: isSampleOnlyPickup
        ? `মাপের পোশাক পিকআপ নির্ধারিত (${fmtNum(configuredRadiusKm.toFixed(1))} কি.মি. লোকাল জোন)`
        : `কাপড় পিকআপ নির্ধারিত (${fmtNum(configuredRadiusKm.toFixed(1))} কি.মি. লোকাল জোন)`,
      descEn: isSampleOnlyPickup
        ? 'Local rider scheduled to collect your sample garment from your doorstep'
        : 'Local rider scheduled to collect your fabric from your doorstep',
      descBn: isSampleOnlyPickup
        ? 'আপনার বাসা থেকে মাপের পোশাক সংগ্রহের জন্য রাইডার নির্ধারিত হয়েছে'
        : 'আপনার বাসা থেকে কাপড় সংগ্রহের জন্য রাইডার নির্ধারিত হয়েছে',
      icon: Clock,
    },
    {
      stage: 'deliveryman_enroute_pickup',
      labelEn: isSampleOnlyPickup
        ? 'Rider En Route to Collect Sample'
        : 'Rider En Route to Collect Fabric',
      labelBn: isSampleOnlyPickup
        ? 'রাইডার মাপের পোশাক আনতে আসছে'
        : 'রাইডার কাপড় আনতে আসছে',
      descEn: 'Delivery rider is heading to your doorstep with a tagged security bag',
      descBn: 'রাইডার সিকিউরিটি ব্যাগ নিয়ে আপনার ঠিকানার উদ্দেশ্যে রওনা দিয়েছেন',
      icon: Truck,
    },
    {
      stage: 'fabric_received_at_shop',
      labelEn:
        resolvedOrderType === 'ready_made'
          ? 'Order Confirmed & Stock Reserved'
          : resolvedOrderType === 'combined_order'
          ? combinedHasOwnFabricOrSamplePickup
            ? 'Fabric Picked Up & Order Confirmed'
            : 'Order Confirmed & Fabric Allocated'
          : isSampleOnlyPickup
          ? 'Sample Garment Received at Workshop'
          : 'Fabric Received at Workshop',
      labelBn:
        resolvedOrderType === 'ready_made'
          ? 'অর্ডার নিশ্চিত ও স্টক সংরক্ষিত'
          : resolvedOrderType === 'combined_order'
          ? combinedHasOwnFabricOrSamplePickup
            ? 'কাপড় সংগ্রহ ও অর্ডার নিশ্চিত'
            : 'অর্ডার নিশ্চিত ও কাপড় বরাদ্দ'
          : isSampleOnlyPickup
          ? 'মাপের পোশাক কারখানায় পৌঁছেছে'
          : 'কাপড় কারখানায় পৌঁছেছে',
      descEn:
        resolvedOrderType === 'ready_made'
          ? 'Order verified, stock reserved, and queued for preparation'
          : resolvedOrderType === 'combined_order'
          ? 'Ready-made stock reserved and custom tailoring received at workshop'
          : 'Received, inspected, and tagged with your order number at our workshop',
      descBn:
        resolvedOrderType === 'ready_made'
          ? 'অর্ডার যাচাই করে স্টক সংরক্ষণ ও প্রস্তুতি শুরু করা হয়েছে'
          : resolvedOrderType === 'combined_order'
          ? 'রেডিমেড স্টক সংরক্ষিত হয়েছে এবং টেইলারিং অংশ কারখানায় প্রক্রিয়াধীন'
          : 'যাচাই করে আমাদের কারখানায় আপনার অর্ডার ট্যাগ লাগানো হয়েছে',
      icon: Package,
    },
    {
      stage: 'cutting_in_progress',
      labelEn:
        resolvedOrderType === 'fabric_and_tailoring'
          ? 'Website Fabric Allocated & Master Cutting'
          : 'Master Tailor Pattern Cutting',
      labelBn:
        resolvedOrderType === 'fabric_and_tailoring'
          ? 'ওয়েবসাইটের কাপড় বরাদ্দ ও মাস্টার কাটিং'
          : 'মাস্টার টেইলার প্যাটার্ন কাটিং চলছে',
      descEn:
        resolvedOrderType === 'fabric_and_tailoring'
          ? 'Selected fabric cut to exact yardage and pattern marked by Master Tailor'
          : 'Master tailor marked your custom measurements and cut the fabric',
      descBn:
        resolvedOrderType === 'fabric_and_tailoring'
          ? 'আপনার বাছাইকৃত কাপড় সঠিক গজে কেটে মাস্টার কাটিং চলছে'
          : 'মাস্টার টেইলার আপনার নিখুঁত মাপে কাপড় কাটিং সম্পন্ন করছেন',
      icon: Scissors,
    },
    {
      stage: 'stitching_in_progress',
      labelEn: 'Artisan Stitching & Finishing',
      labelBn: 'সেলাই ও কারুকার্য চলছে',
      descEn: 'Senior artisan sewing body seams, sleeves, collar, and custom details',
      descBn: 'কারিগর কলার, হাতা, বডি ও কাস্টম নকশা নিখুঁতভাবে সেলাই করছেন',
      icon: Sparkles,
    },
    {
      stage: 'quality_and_ironing',
      labelEn:
        resolvedOrderType === 'ready_made' || resolvedOrderType === 'combined_order'
          ? 'Quality Inspection & Protective Packaging'
          : 'Quality Check & Steam Press',
      labelBn:
        resolvedOrderType === 'ready_made' || resolvedOrderType === 'combined_order'
          ? 'কোয়ালিটি চেক ও নিরাপদ প্যাকিং'
          : 'কোয়ালিটি চেক ও স্টিম আয়রন',
      descEn:
        isAccessoriesOnlyOrder
          ? 'Final quality inspection and protective delivery packaging complete'
          : resolvedOrderType === 'ready_made' || resolvedOrderType === 'combined_order'
          ? 'Final item inspection and protective delivery packaging complete'
          : 'Measurement check, thread finishing, steam press, and protective packing',
      descBn:
        resolvedOrderType === 'ready_made' || resolvedOrderType === 'combined_order'
          ? 'চূড়ান্ত মান যাচাই এবং ডেলিভারি প্যাকিং সম্পন্ন হয়েছে'
          : 'মাপ যাচাই, সুতা ফিনিশিং, স্টিম আয়রন ও প্যাকিং সম্পন্ন হয়েছে',
      icon: CheckCircle2,
    },
    {
      stage: 'out_for_delivery',
      labelEn:
        currentOrder?.deliveryMode === 'nationwide_courier'
          ? 'Dispatched via Nationwide Courier'
          : 'Out for Delivery',
      labelBn:
        currentOrder?.deliveryMode === 'nationwide_courier'
          ? 'নেশনওয়াইড কুরিয়ারে পাঠানো হয়েছে'
          : 'ডেলিভারির জন্য বের হয়েছে',
      descEn: currentOrder?.courierName
        ? `Dispatched via ${currentOrder.courierName}${
            currentOrder.courierTrackingNumber
              ? ` · Tracking: ${currentOrder.courierTrackingNumber}`
              : ''
          }`
        : 'Delivery rider or courier is on the way to your delivery address',
      descBn: currentOrder?.courierName
        ? `${currentOrder.courierName} কুরিয়ারে পাঠানো হয়েছে${
            currentOrder.courierTrackingNumber
              ? ` · ট্র্যাকিং: ${currentOrder.courierTrackingNumber}`
              : ''
          }`
        : 'ডেলিভারি রাইডার বা কুরিয়ার আপনার ঠিকানার উদ্দেশ্যে রওনা দিয়েছেন',
      icon: Truck,
    },
    {
      stage: 'delivered',
      labelEn: 'Delivered',
      labelBn: 'ডেলিভারি সম্পন্ন',
      descEn:
        resolvedOrderType === 'ready_made'
          ? 'Order delivered to your doorstep. Thank you for shopping with us.'
          : 'Order delivered to your doorstep. 7-day free alteration guarantee is active.',
      descBn:
        isAccessoriesOnlyOrder
          ? 'অন্যান্য পণ্যের অর্ডার সফলভাবে হস্তান্তর সম্পন্ন হয়েছে। আমাদের সাথে কেনাকাটার জন্য ধন্যবাদ।'
          : resolvedOrderType === 'ready_made'
          ? 'অর্ডারটি সফলভাবে হস্তান্তর সম্পন্ন হয়েছে। আমাদের সাথে কেনাকাটার জন্য ধন্যবাদ।'
          : 'পোশাক সফলভাবে হস্তান্তর সম্পন্ন হয়েছে। ৭ দিনের ফ্রি অলটারেশন নিশ্চয়তা চালু রয়েছে।',
      icon: ShieldCheck,
    },
  ];

  const stagesMeta =
    resolvedOrderType === 'ready_made'
      ? allStagesMeta.filter((s) =>
          ['fabric_received_at_shop', 'quality_and_ironing', 'out_for_delivery', 'delivered'].includes(
            s.stage
          )
        )
      : (resolvedOrderType === 'fabric_and_tailoring' || resolvedOrderType === 'combined_order') &&
        !hasPickupStages
      ? allStagesMeta.filter((s) =>
          [
            'fabric_received_at_shop',
            'cutting_in_progress',
            'stitching_in_progress',
            'quality_and_ironing',
            'out_for_delivery',
            'delivered',
          ].includes(s.stage)
        )
      : allStagesMeta;

  const stageKeys = stagesMeta.map((s) => s.stage);
  const normalizedCurrentStage = currentOrder
    ? normalizeCanonicalStage(currentOrder.currentStage)
    : null;
  const isCancelledOrder = normalizedCurrentStage === 'cancelled';
  const rawPaymentStatusLower = String(currentOrder?.paymentStatus || 'pending').toLowerCase();
  const rawPaymentMethodLower = String(currentOrder?.paymentMethod || 'cod').toLowerCase();
  const isOrderAdvanceVerificationPending =
    !isCancelledOrder && rawPaymentStatusLower === 'advance_verification_pending';
  const isPaymentPendingOrder =
    !isCancelledOrder &&
    rawPaymentMethodLower !== 'cod' &&
    (rawPaymentStatusLower === 'pending' ||
      rawPaymentStatusLower === 'payment_pending' ||
      rawPaymentStatusLower === 'unpaid' ||
      rawPaymentStatusLower === 'failed' ||
      isOrderAdvanceVerificationPending) &&
    (!normalizedCurrentStage || normalizedCurrentStage === 'order_placed');

  // For combined orders, merge child workshop pickup/production progress into the main timeline
  // when parent is still at initial confirmed/received state so the customer sees live tailoring progress.
  const effectiveDisplayStage: OrderStage | null = (() => {
    if (!currentOrder || isCancelledOrder || isPaymentPendingOrder) return null;
    if (
      resolvedOrderType === 'combined_order' &&
      Array.isArray(currentOrder.childTailoringOrders) &&
      currentOrder.childTailoringOrders.length > 0 &&
      (!normalizedCurrentStage ||
        normalizedCurrentStage === 'order_placed' ||
        normalizedCurrentStage === 'fabric_received_at_shop')
    ) {
      const childStages = currentOrder.childTailoringOrders
        .map((c) => normalizeCanonicalStage(c.currentStage))
        .filter((st) => st !== 'cancelled');
      const childIndices = childStages
        .map((st) => stageKeys.indexOf(st as OrderStage))
        .filter((idx) => idx >= 0);
      if (childIndices.length > 0) {
        // Pick the earliest active child stage so we never prematurely claim completion before pickup/production
        const mergedIdx = Math.min(...childIndices);
        return stageKeys[mergedIdx];
      }
    }
    return normalizedCurrentStage as OrderStage;
  })();

  const rawStageIndex =
    !currentOrder || isCancelledOrder || isPaymentPendingOrder || !effectiveDisplayStage
      ? -1
      : stageKeys.indexOf(effectiveDisplayStage);
  const currentStageIndex =
    rawStageIndex >= 0
      ? rawStageIndex
      : isCancelledOrder || isPaymentPendingOrder || normalizedCurrentStage === 'order_placed'
      ? -1
      : -1;
  const progressPercent =
    isCancelledOrder || isPaymentPendingOrder || currentStageIndex < 0
      ? 0
      : Math.round(((currentStageIndex + 1) / Math.max(1, stageKeys.length)) * 100);

  const activeStageMeta =
    currentStageIndex >= 0 ? stagesMeta[currentStageIndex] : null;

  const handleSimulateStage = (targetStage?: OrderStage) => {
    if (!currentOrder || !canSimulate) return;

    if (isDemoOrder) {
      const nextStage =
        targetStage ||
        (currentStageIndex < stageKeys.length - 1
          ? stageKeys[currentStageIndex + 1]
          : currentOrder.currentStage);
      setSearchedOrder((prev) =>
        prev
          ? {
              ...prev,
              currentStage: nextStage,
              statusHistory: [
                ...(prev.statusHistory || []),
                {
                  stage: nextStage,
                  timestamp: new Date().toISOString(),
                  noteEn: `[Demo] Advanced to ${nextStage.replace(/_/g, ' ')}`,
                  noteBn: `[ডেমো] ${nextStage} ধাপে অগ্রসর হয়েছে`,
                },
              ],
            }
          : null
      );
      toast.success(t(`Stage simulated: ${nextStage.replace(/_/g, ' ')}`, 'ডেমো ধাপ আপডেট হয়েছে'));
      return;
    }

    if (isStaffOrAdmin) {
      if (targetStage) {
        updateOrderStage(currentOrder.id, targetStage);
      } else {
        simulateOrderProgress(currentOrder.id);
      }
    }
  };

  // Payment & Balance derivations (truthful for cancelled, unpaid, verification-pending, partial, paid & refunded)
  const paymentInfo = useMemo(() => {
    if (!currentOrder) return null;
    const grandTotal = Number(currentOrder.grandTotal || 0);
    const deliveryFee = Number(currentOrder.deliveryFee ?? currentOrder.doorstepPickupFee ?? 0);
    const discountAmount = Number(currentOrder.discountAmount ?? 0);
    const pStatus = String(currentOrder.paymentStatus || 'pending').toLowerCase();
    const pMethod = String(currentOrder.paymentMethod || 'cod').toLowerCase();
    const isCod = pMethod === 'cod';

    const paidAmount =
      typeof currentOrder.paidAmount === 'number'
        ? Math.max(0, currentOrder.paidAmount)
        : typeof currentOrder.advancePaid === 'number'
        ? Math.max(0, currentOrder.advancePaid)
        : pStatus === 'paid' || pStatus === 'cod_collected'
        ? grandTotal
        : pStatus === 'advance_paid' || pStatus === 'partial'
        ? Math.round(grandTotal * 0.5)
        : 0;

    const balanceDue = isCancelledOrder
      ? 0
      : typeof currentOrder.balanceDue === 'number'
      ? Math.max(0, currentOrder.balanceDue)
      : typeof currentOrder.dueAmount === 'number'
      ? Math.max(0, currentOrder.dueAmount)
      : Math.max(0, grandTotal - paidAmount);

    const isActuallyPaid =
      !isCancelledOrder &&
      (pStatus === 'paid' || pStatus === 'cod_collected') &&
      paidAmount > 0 &&
      balanceDue === 0;

    const isAdvanceVerificationPending =
      !isCancelledOrder && pStatus === 'advance_verification_pending';

    const isPartiallyPaid =
      !isCancelledOrder &&
      (pStatus === 'advance_paid' || pStatus === 'partial' || (paidAmount > 0 && balanceDue > 0));

    const canRetryOnline =
      !isCancelledOrder &&
      !isCod &&
      !isAdvanceVerificationPending &&
      (pStatus === 'pending' || pStatus === 'payment_pending' || pStatus === 'failed' || pStatus === 'unpaid') &&
      balanceDue > 0;

    const statusLabel =
      pStatus === 'refunded'
        ? { en: 'Refunded', bn: 'রিফান্ড সম্পন্ন', tone: 'text-[#434C5E]' }
        : isCancelledOrder
        ? paidAmount > 0
          ? { en: 'Refund Pending (Cancelled)', bn: 'রিফান্ড প্রক্রিয়াধীন (বাতিল)', tone: 'text-[#92400E]' }
          : { en: 'Unpaid', bn: 'অপরিশোধিত', tone: 'text-[#991B1B]' }
        : isActuallyPaid
        ? { en: 'Paid', bn: 'পরিশোধিত', tone: 'text-[#166534]' }
        : isAdvanceVerificationPending
        ? { en: 'Advance Verification Pending', bn: 'অগ্রিম যাচাই বাকি', tone: 'text-[#92400E]' }
        : isPartiallyPaid
        ? { en: 'Partially Paid · Remaining COD', bn: 'আংশিক পরিশোধিত · বাকি COD', tone: 'text-[#2C3A52]' }
        : isCod || pStatus === 'pay_on_delivery' || pStatus === 'cod_pending'
        ? { en: 'Unpaid (Cash on Delivery)', bn: 'অপরিশোধিত (ক্যাশ অন ডেলিভারি)', tone: 'text-[#2C3A52]' }
        : pStatus === 'failed'
        ? { en: 'Payment Failed', bn: 'পেমেন্ট ব্যর্থ হয়েছে', tone: 'text-[#991B1B]' }
        : pStatus === 'unpaid'
        ? { en: 'Unpaid', bn: 'অপরিশোধিত', tone: 'text-[#991B1B]' }
        : { en: 'Payment Pending', bn: 'পেমেন্ট বাকি আছে', tone: 'text-[#92400E]' };

    const shortBadgeLabel =
      pStatus === 'refunded'
        ? { en: 'Refunded', bn: 'রিফান্ড সম্পন্ন', tone: 'text-[#434C5E]' }
        : isCancelledOrder
        ? paidAmount > 0
          ? { en: 'Refund Pending', bn: 'রিফান্ড বাকি', tone: 'text-[#92400E]' }
          : { en: 'Unpaid', bn: 'অপরিশোধিত', tone: 'text-[#991B1B]' }
        : isActuallyPaid
        ? { en: 'Paid', bn: 'পরিশোধিত', tone: 'text-[#166534]' }
        : isAdvanceVerificationPending
        ? { en: 'Verification Pending', bn: 'যাচাই বাকি', tone: 'text-[#92400E]' }
        : isPartiallyPaid
        ? { en: 'Partially Paid', bn: 'আংশিক পরিশোধিত', tone: 'text-[#2C3A52]' }
        : pStatus === 'failed'
        ? { en: 'Payment Failed', bn: 'পেমেন্ট ব্যর্থ', tone: 'text-[#991B1B]' }
        : { en: 'Unpaid', bn: 'অপরিশোধিত', tone: 'text-[#2C3A52]' };

    const methodLabel =
      pMethod === 'manual_mfs'
        ? t('Manual bKash / Nagad', 'ম্যানুয়াল বিকাশ / নগদ')
        : pMethod === 'bkash'
        ? 'bKash'
        : pMethod === 'nagad'
        ? 'Nagad'
        : pMethod === 'card'
        ? t('Card', 'কার্ড')
        : pMethod === 'sslcommerz'
        ? 'SSLCommerz'
        : t('Cash on Delivery', 'ক্যাশ অন ডেলিভারি');

    const explicitPayableNow =
      isCancelledOrder || isActuallyPaid
        ? 0
        : Number(currentOrder.payableAmount ?? (balanceDue > 0 ? balanceDue : grandTotal));
    const hasSplitAdvancePlan =
      !isCancelledOrder &&
      !isActuallyPaid &&
      !isCod &&
      paidAmount === 0 &&
      explicitPayableNow > 0 &&
      explicitPayableNow < grandTotal;
    const advancePayableNow = hasSplitAdvancePlan ? explicitPayableNow : 0;
    const codDueOnDelivery = hasSplitAdvancePlan
      ? Math.max(0, grandTotal - explicitPayableNow)
      : balanceDue;

    return {
      grandTotal,
      deliveryFee,
      discountAmount,
      paidAmount,
      balanceDue,
      isActuallyPaid,
      isAdvanceVerificationPending,
      isPartiallyPaid,
      canRetryOnline,
      statusLabel,
      shortBadgeLabel,
      methodLabel,
      manualPaymentProof: (currentOrder as any).manualPaymentProof || null,
      payableNow: explicitPayableNow,
      hasSplitAdvancePlan,
      advancePayableNow,
      codDueOnDelivery,
    };
  }, [currentOrder, isCancelledOrder, t]);

  const orderTypeLabel = currentOrder?.orderTypeLabelEn
    ? t(
        currentOrder.orderTypeLabelEn,
        currentOrder.orderTypeLabelBn || currentOrder.orderTypeLabelEn
      )
    : resolvedOrderType === 'combined_order'
    ? hasAccessoriesItems && !hasClothesItems
      ? t('Combined Order (Others + Tailoring)', 'একীভূত অর্ডার (অন্যান্য + টেইলারিং)')
      : t('Combined Order', 'একীভূত অর্ডার')
    : resolvedOrderType === 'ready_made'
    ? isAccessoriesOnlyOrder
      ? t('Others', 'অন্যান্য')
      : hasAccessoriesItems && hasClothesItems
      ? t('Clothes & Others', 'পোশাক ও অন্যান্য')
      : t('Ready-Made', 'রেডিমেড পোশাক')
    : resolvedOrderType === 'fabric_and_tailoring'
    ? t('Website Fabric + Tailoring', 'ওয়েবসাইট কাপড় + সেলাই')
    : t('Own Fabric Tailoring', 'নিজস্ব কাপড়ে সেলাই');

  const estimatedDeliveryDisplay = currentOrder
    ? currentOrder.estimatedDeliveryLabelEn
      ? t(
          currentOrder.estimatedDeliveryLabelEn,
          currentOrder.estimatedDeliveryLabelBn || currentOrder.estimatedDeliveryLabelEn
        )
      : formatShortDate(currentOrder.estimatedDeliveryDate, lang)
    : '';

  const shopContact = resolveShopContact(shopSettings, lang);
  const shopHelplineNumber = shopContact.phoneDisplay;
  const shopHelplineHref = shopContact.phoneTelHref;
  const shopWhatsappLink = currentOrder
    ? shopContact.buildWhatsappLink(
        `Hello, I need help with my order #${currentOrder.orderNumber}.`
      )
    : '';

  const cancelEligibility = useMemo(
    () => (currentOrder ? evaluateCustomerCancelEligibility(currentOrder) : null),
    [currentOrder]
  );
  const canCustomerCancel = Boolean(
    currentOrder && !isDemoOrder && !isStaffOrAdmin && cancelEligibility?.canCancel
  );

  // Load alteration tickets for the currently viewed custom tailoring order
  useEffect(() => {
    let active = true;
    const orderNum = currentOrder?.orderNumber;
    if (!orderNum || isDemoOrder) {
      setOrderAlterations([]);
      return;
    }
    const phoneForLookup =
      searchPhone ||
      currentOrder.customerPhone ||
      currentOrder.pickupAddress?.phone ||
      user?.phone ||
      '';
    alterationsApi
      .getByOrder(orderNum, phoneForLookup)
      .then((res) => {
        if (active && Array.isArray(res?.requests)) {
          setOrderAlterations(res.requests);
        }
      })
      .catch(() => {
        if (active) setOrderAlterations([]);
      });
    return () => {
      active = false;
    };
  }, [currentOrder?.orderNumber, currentOrder?.currentStage, searchPhone, user?.phone, isDemoOrder]);

  const alterationEligibility = useMemo(
    () => (currentOrder ? evaluateAlterationEligibility(currentOrder, orderAlterations) : null),
    [currentOrder, orderAlterations]
  );
  const canRequestAlteration = Boolean(
    currentOrder && !isDemoOrder && !isStaffOrAdmin && alterationEligibility?.eligible
  );

  const handleConfirmOrderCancel = async (reason: string) => {
    if (!currentOrder) return;
    const phoneForCancel =
      searchPhone ||
      currentOrder.customerPhone ||
      currentOrder.pickupAddress?.phone ||
      user?.phone ||
      '';

    const isCustomerOwnAccountOrder =
      user?.role === 'customer' &&
      customerOrders.some(
        (o) =>
          (o.id && o.id === currentOrder.id) ||
          (o.orderNumber && o.orderNumber === currentOrder.orderNumber)
      );

    const trackTokenForCancel = activeTrackToken || (currentOrder as any).trackToken || '';

    const res = isCustomerOwnAccountOrder
      ? await customerApi.cancelOrder(currentOrder.id || currentOrder.orderNumber, reason)
      : await ordersApi.cancelTrackedOrder(
          currentOrder.orderNumber,
          phoneForCancel,
          reason,
          trackTokenForCancel || undefined
        );

    const updatedCancelled: TailorOrder = {
      ...currentOrder,
      currentStage: 'cancelled' as any,
      paymentStatus:
        (paymentInfo?.paidAmount || 0) > 0
          ? currentOrder.paymentStatus
          : ('unpaid' as any),
      statusHistory: [
        ...(currentOrder.statusHistory || []),
        {
          stage: 'cancelled' as any,
          timestamp: new Date().toISOString(),
          noteEn: reason ? `Cancelled by customer: ${reason}` : 'Cancelled by customer',
          noteBn: reason ? `গ্রাহক নিজেই অর্ডার বাতিল করেছেন: ${reason}` : 'গ্রাহক নিজেই অর্ডার বাতিল করেছেন',
        },
      ],
    };
    (updatedCancelled as any).rawOrderStatus = 'Cancelled';
    (updatedCancelled as any).balanceDue = 0;
    (updatedCancelled as any).dueAmount = 0;

    setSearchedOrder(updatedCancelled);
    setCustomerOrders((prev) =>
      prev.map((o) =>
        o.id === updatedCancelled.id || o.orderNumber === updatedCancelled.orderNumber
          ? updatedCancelled
          : o
      )
    );

    toast.success(
      res.refundRequired
        ? t(
            'Order cancelled. Our team will process your prepaid refund within 3–7 business days.',
            'অর্ডার বাতিল হয়েছে। ৩–৭ কর্মদিবসের মধ্যে আপনার অগ্রিম পেমেন্ট রিফান্ড করা হবে।'
          )
        : t('Order cancelled successfully.', 'অর্ডার সফলভাবে বাতিল করা হয়েছে।')
    );
  };

  // Helper to get latest normalized statusHistory entry for a stage
  const getLatestStageHistory = (stage: OrderStage) => {
    const history = currentOrder?.statusHistory || [];
    for (let i = history.length - 1; i >= 0; i--) {
      if (normalizeCanonicalStage(history[i].stage) === stage) {
        return history[i];
      }
    }
    return null;
  };

  const shouldRenderLookupCard = !currentOrder || isSearchExpanded;

  const activeAddressPreview = useMemo(() => {
    if (!currentOrder) return '';
    if (currentOrder.courierName) {
      return currentOrder.courierName;
    }
    const addr = currentOrder.deliveryAddress || currentOrder.pickupAddress;
    if (!addr) return '';
    const geo = formatDistrictThanaLabel(addr.district || addr.division, addr.thana, lang);
    return [geo.thanaLabel || addr.thana, geo.districtLabel || addr.district || addr.division]
      .filter(Boolean)
      .join(', ');
  }, [currentOrder, lang]);

  const toggleMobileSection = (key: 'items' | 'payment' | 'delivery') => {
    setMobileSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const toggleStageDetail = (stageKey: string) => {
    setExpandedStages((prev) => ({ ...prev, [stageKey]: !prev[stageKey] }));
  };

  const quickSummaryStatusText = isCancelledOrder
    ? t('Cancelled', 'বাতিল')
    : isOrderAdvanceVerificationPending
    ? t('Advance Verification Pending', 'অগ্রিম যাচাই বাকি')
    : isPaymentPendingOrder
    ? t('Payment Pending', 'পেমেন্ট বাকি')
    : activeStageMeta
    ? t(activeStageMeta.labelEn, activeStageMeta.labelBn)
    : normalizedCurrentStage === 'order_placed'
    ? t('Order Placed', 'অর্ডার গৃহীত')
    : t('Confirmed', 'নিশ্চিত');

  const quickSummaryPaymentText = paymentInfo
    ? isCancelledOrder || paymentInfo.isActuallyPaid || paymentInfo.isAdvanceVerificationPending
      ? t(paymentInfo.shortBadgeLabel.en, paymentInfo.shortBadgeLabel.bn)
      : paymentInfo.balanceDue > 0
      ? formatPrice(paymentInfo.hasSplitAdvancePlan ? paymentInfo.advancePayableNow : paymentInfo.canRetryOnline ? paymentInfo.payableNow : paymentInfo.balanceDue)
      : t(paymentInfo.shortBadgeLabel.en, paymentInfo.shortBadgeLabel.bn)
    : '';

  const quickSummaryPaymentLabel = paymentInfo
    ? isCancelledOrder || paymentInfo.isActuallyPaid || paymentInfo.isAdvanceVerificationPending
      ? t('Payment', 'পেমেন্ট')
      : paymentInfo.hasSplitAdvancePlan
      ? t('Advance Payable Now', 'এখন প্রদেয় অগ্রিম')
      : paymentInfo.canRetryOnline
      ? t('Payable Now', 'এখন প্রদেয়')
      : paymentInfo.balanceDue > 0
      ? t('COD Due on Delivery', 'ডেলিভারিতে বাকি (COD)')
      : t('Payment', 'পেমেন্ট')
    : t('Payment', 'পেমেন্ট');

  return (
    <div className="max-w-5xl mx-auto space-y-3.5 sm:space-y-5 pb-12 text-[#1E2530]">
      {/* Section 1: Collapsible Order Lookup Form (hidden when an order is active to remove duplicate top bar) */}
      {shouldRenderLookupCard && (
        <div className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] shadow-xs overflow-hidden">
          <div className="p-4 sm:p-6 lg:p-7 space-y-3.5 sm:space-y-4 lg:space-y-5">
              <div className="flex items-start justify-between gap-3 pb-2.5 sm:pb-3 lg:pb-4 border-b border-[#DCE0E6]">
                <div className="min-w-0">
                  <p className="text-xs lg:text-sm font-medium text-[#434C5E]">
                    {t('Live Order Tracking · No login required', 'লাইভ অর্ডার ট্র্যাকিং · লগইন ছাড়াই দেখুন')}
                  </p>
                  <h1 className="text-xl sm:text-2xl lg:text-3xl font-bold text-[#1E2530] mt-0.5 lg:mt-1 font-serif-title">
                    {t('Track Your Order', 'আপনার অর্ডার ট্র্যাক করুন')}
                  </h1>
                </div>
                {currentOrder && (
                  <button
                    type="button"
                    onClick={() => setIsSearchExpanded(false)}
                    aria-expanded={true}
                    className="min-h-[40px] sm:min-h-[36px] lg:min-h-[38px] px-3 lg:px-3.5 py-1.5 rounded-xl border border-[#DCE0E6] bg-[#F6F4EF] hover:bg-[#EFECE6] text-xs lg:text-sm font-semibold text-[#434C5E] flex items-center gap-1 cursor-pointer shrink-0 whitespace-nowrap"
                  >
                    <span>{t('Hide', 'লুকান')}</span>
                    <ChevronUp className="w-4 h-4" />
                  </button>
                )}
              </div>

              <form onSubmit={handleTrackSubmit} className="space-y-3">
                {/* Off-screen honeypot */}
                <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden opacity-0 pointer-events-none">
                  <input
                    type="text"
                    name="website"
                    tabIndex={-1}
                    autoComplete="off"
                    value={honeypot}
                    onChange={(e) => setHoneypot(e.target.value)}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 sm:gap-3 lg:gap-4">
                  <div className="sm:col-span-5">
                    <label
                      htmlFor="track-order-token"
                      className="block text-xs lg:text-sm font-semibold text-[#1E2530] mb-1 lg:mb-1.5"
                    >
                      {t('Private Tracking Token', 'গোপন ট্র্যাকিং টোকেন')}
                    </label>
                    <div className="relative">
                      <KeyRound className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="track-order-token"
                        type="text"
                        autoComplete="off"
                        value={searchToken}
                        onChange={(e) => setSearchToken(e.target.value)}
                        placeholder={t('Paste tracking token from receipt', 'রসিদের ট্র্যাকিং টোকেন দিন')}
                        className="w-full min-h-[44px] lg:min-h-[46px] pl-9 pr-9 text-sm lg:text-[15px] font-mono font-medium rounded-xl border border-[#C5CBD4] bg-white text-[#1E2530] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/25 focus:border-[#2C3A52]"
                      />
                      {searchToken && (
                        <button
                          type="button"
                          onClick={() => setSearchToken('')}
                          aria-label={t('Clear tracking token', 'টোকেন মুছুন')}
                          className="absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-lg flex items-center justify-center text-[#64748B] hover:bg-[#F6F4EF] hover:text-[#1E2530] cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="sm:col-span-4">
                    <label
                      htmlFor="track-order-id"
                      className="block text-xs lg:text-sm font-semibold text-[#1E2530] mb-1 lg:mb-1.5"
                    >
                      {t('Order ID (Optional with Token)', 'অর্ডার আইডি (টোকেন থাকলে ঐচ্ছিক)')}
                    </label>
                    <div className="relative">
                      <Hash className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="track-order-id"
                        type="text"
                        autoCapitalize="characters"
                        autoComplete="off"
                        value={searchOrderId}
                        onChange={(e) => setSearchOrderId(e.target.value)}
                        placeholder={t('Enter Order ID', 'অর্ডার আইডি লিখুন')}
                        className="w-full min-h-[44px] lg:min-h-[46px] pl-9 pr-9 text-sm lg:text-[15px] font-mono font-medium rounded-xl border border-[#C5CBD4] bg-white text-[#1E2530] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/25 focus:border-[#2C3A52]"
                      />
                      {searchOrderId && (
                        <button
                          type="button"
                          onClick={() => setSearchOrderId('')}
                          aria-label={t('Clear Order ID', 'অর্ডার নম্বর মুছুন')}
                          className="absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-lg flex items-center justify-center text-[#64748B] hover:bg-[#F6F4EF] hover:text-[#1E2530] cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="sm:col-span-3 flex items-end">
                    <button
                      type="submit"
                      disabled={isSearching}
                      className="w-full min-h-[44px] lg:min-h-[46px] px-4 py-2.5 rounded-xl bg-[#2C3A52] hover:bg-[#1F2A3D] active:bg-[#162030] text-[#FCFBF8] text-sm lg:text-[15px] font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
                    >
                      {isSearching ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Search className="w-4 h-4" />
                      )}
                      <span>{isSearching ? t('Checking...', 'যাচাই হচ্ছে...') : t('Track Order', 'ট্র্যাক করুন')}</span>
                    </button>
                  </div>
                </div>

                {captchaRequired && (
                  <SecurityChallengeBox
                    scope="track"
                    language={lang}
                    challenge={challenge}
                    onChallengeChange={setChallenge}
                    answer={captchaAnswer}
                    onAnswerChange={setCaptchaAnswer}
                    retryAfterSeconds={retryAfterSeconds}
                  />
                )}
              </form>

              {searchError && (
                <div
                  role="alert"
                  className="p-3 bg-red-50 border border-red-200 rounded-xl flex items-start gap-2 text-xs text-[#991B1B]"
                >
                  <AlertCircle className="w-4 h-4 text-[#991B1B] shrink-0 mt-0.5" />
                  <span>{searchError}</span>
                </div>
              )}
            </div>
        </div>
      )}

      {currentOrder && (
        <>
          {/* Section 2: Compact Active Order Status Header Card + 1-Row Quick Summary Strip */}
          <div className="bg-[#FCFBF8] p-3.5 sm:p-5 lg:p-6 rounded-2xl border border-[#DCE0E6] shadow-xs space-y-3 sm:space-y-4 lg:space-y-5">
            {isDemoOrder && (
              <div className="p-2.5 lg:p-3 rounded-xl bg-[#F6F4EF] border border-[#C5CBD4] flex items-center gap-2 text-xs lg:text-sm text-[#2C3A52]">
                <FlaskConical className="w-4 h-4 shrink-0" />
                <span>
                  {t(
                    'Demo Sandbox Order — stage simulations here never modify real customer orders.',
                    'ডেমো স্যান্ডবক্স অর্ডার — এখানে ধাপ টেস্ট করলে কোনো আসল গ্রাহক অর্ডার পরিবর্তিত হয় না।'
                  )}
                </span>
              </div>
            )}

            {/* Top Kicker + Merged "Track Another" Toggle */}
            <div className="flex items-start justify-between gap-2">
              <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs lg:text-sm text-[#434C5E] min-w-0 pt-1">
                <span className="font-semibold text-[#2C3A52]">{orderTypeLabel}</span>
                <span aria-hidden="true">·</span>
                <span>
                  {currentOrder.deliveryMode === 'nationwide_courier'
                    ? t('Nationwide Courier', 'নেশনওয়াইড কুরিয়ার')
                    : t('Local Delivery', 'লোকাল ডেলিভারি')}
                </span>
                {currentOrder.logisticsStatus && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-medium text-[#1E2530]">
                      {t(
                        getLogisticsStatusMeta(currentOrder.logisticsStatus).labelEn,
                        getLogisticsStatusMeta(currentOrder.logisticsStatus).labelBn
                      )}
                    </span>
                  </>
                )}
              </div>

              <button
                type="button"
                onClick={() => setIsSearchExpanded((prev) => !prev)}
                aria-expanded={isSearchExpanded}
                className="min-h-[34px] lg:min-h-[38px] px-2.5 lg:px-3.5 py-1 rounded-lg border border-[#C5CBD4] bg-[#F6F4EF] hover:bg-[#EFECE6] text-[#1E2530] text-xs lg:text-sm font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 whitespace-nowrap"
              >
                <Search className="w-3.5 h-3.5 text-[#2C3A52]" />
                <span>
                  {isSearchExpanded
                    ? t('Close Search', 'খোঁজা বন্ধ')
                    : t('Track Another', 'অন্য অর্ডার')}
                </span>
              </button>
            </div>

            {/* Order ID Row + Actions */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="min-w-0 space-y-0.5 lg:space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-xl sm:text-2xl lg:text-3xl font-bold text-[#1E2530] font-mono tabular-nums tracking-tight">
                    {currentOrder.orderNumber}
                  </h2>
                  <button
                    type="button"
                    onClick={() =>
                      handleCopyText(
                        currentOrder.orderNumber,
                        'order-num',
                        'Order ID',
                        'অর্ডার নম্বর'
                      )
                    }
                    className="min-h-[32px] lg:min-h-[34px] px-2 lg:px-2.5 py-1 rounded-lg border border-[#DCE0E6] bg-[#F6F4EF] hover:bg-[#EFECE6] text-[#2C3A52] text-xs lg:text-[13.5px] font-semibold flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
                    aria-label={t('Copy Order ID', 'অর্ডার নম্বর কপি করুন')}
                  >
                    {copiedKey === 'order-num' ? (
                      <Check className="w-3 h-3 text-[#166534]" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                    <span>{copiedKey === 'order-num' ? t('Copied', 'কপি হয়েছে') : t('Copy', 'কপি')}</span>
                  </button>
                </div>

                <p className="text-xs lg:text-[15px] text-[#434C5E] line-clamp-2 sm:line-clamp-none break-words">
                  {t(
                    currentOrder.garment?.nameEn || 'Order',
                    currentOrder.garment?.nameBn || currentOrder.garment?.nameEn || 'অর্ডার'
                  )}
                  {(currentOrder.customerName || currentOrder.pickupAddress?.fullName) && (
                    <>
                      {' · '}
                      <span className="font-semibold text-[#1E2530]">
                        {currentOrder.customerName || currentOrder.pickupAddress?.fullName}
                      </span>
                    </>
                  )}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {canRequestAlteration && (
                  <button
                    type="button"
                    onClick={() => setAlterationModalOpen(true)}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Scissors className="w-3.5 h-3.5" />
                    <span>{t('Request Alteration', 'অলটারেশন আবেদন')}</span>
                  </button>
                )}
                {canCustomerCancel && (
                  <button
                    type="button"
                    onClick={() => setCancelModalOpen(true)}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    <span>{t('Cancel Order', 'অর্ডার বাতিল')}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleRefreshOrder}
                  disabled={isRefreshing}
                  className="min-h-[38px] px-3 py-1.5 rounded-xl border border-[#C5CBD4] bg-[#FCFBF8] hover:bg-[#F6F4EF] text-[#2C3A52] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
                  <span>{t('Refresh', 'রিফ্রেশ')}</span>
                </button>
              </div>
            </div>

            {/* 7-Day Free Alteration Status Panel (Delivered Custom Tailoring Orders) */}
            {currentOrder &&
              !isDemoOrder &&
              alterationEligibility &&
              alterationEligibility.reasonCode !== 'NOT_TAILORING' &&
              alterationEligibility.reasonCode !== 'NOT_DELIVERED' && (() => {
                const latestAlt = orderAlterations[0];
                const shopWa = shopContact.whatsappDisplay;
                const altWaUrl = buildAlterationWhatsAppUrl(shopWa, {
                  orderNumber: currentOrder.orderNumber,
                  garmentName: t(
                    currentOrder.garment?.nameEn || 'Custom Garment',
                    currentOrder.garment?.nameBn || currentOrder.garment?.nameEn || 'কাস্টম পোশাক'
                  ),
                  issues: latestAlt?.issues,
                  lang,
                  isExpired: alterationEligibility.reasonCode === 'WINDOW_EXPIRED',
                });

                return (
                  <div className="pt-2.5 border-t border-[#DCE0E6] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                    {latestAlt ? (
                      <div className="space-y-0.5 text-[#334155]">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="font-bold text-[#0F172A] tabular-nums">
                            {latestAlt.ticketNumber}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className={`font-semibold ${getAlterationStageMeta(latestAlt.status).toneClass}`}>
                            {t(
                              getAlterationStageMeta(latestAlt.status).labelEn,
                              getAlterationStageMeta(latestAlt.status).labelBn
                            )}
                          </span>
                          {latestAlt.assignedRiderName && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>
                                {t(`Rider: ${latestAlt.assignedRiderName}`, `রাইডার: ${latestAlt.assignedRiderName}`)}
                              </span>
                            </>
                          )}
                        </div>
                        {latestAlt.issues?.length > 0 && (
                          <p className="text-[11px] text-[#475569]">
                            {latestAlt.issues.map((k) => getAlterationIssueLabel(k, lang)).join(' · ')}
                          </p>
                        )}
                      </div>
                    ) : (
                      <span className={alterationEligibility.eligible ? 'font-medium text-[#0F172A]' : 'text-[#64748B]'}>
                        {t(alterationEligibility.messageEn, alterationEligibility.messageBn)}
                      </span>
                    )}

                    <div className="flex items-center gap-3 shrink-0">
                      {altWaUrl && (
                        <a
                          href={altWaUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 hover:underline whitespace-nowrap"
                        >
                          <span>{t('WhatsApp Tailor', 'হোয়াটসঅ্যাপে যোগাযোগ')}</span>
                        </a>
                      )}
                    </div>
                  </div>
                );
              })()}

            {/* 1-Row Quick Summary Strip (Current Status · Est. Delivery · Balance/Paid) */}
            <div className="grid grid-cols-3 gap-2 lg:gap-3 pt-2.5 lg:pt-3.5 border-t border-[#DCE0E6]">
              <div className="rounded-xl bg-[#F6F4EF] border border-[#DCE0E6]/80 px-2.5 py-2 lg:px-4 lg:py-3 min-w-0">
                <p className="text-xs lg:text-[13.5px] font-medium text-[#5C6677] truncate">
                  {t('Current Status', 'বর্তমান ধাপ')}
                </p>
                <p
                  className={`text-xs lg:text-[15.5px] font-bold truncate mt-0.5 lg:mt-1 ${
                    isCancelledOrder ? 'text-[#991B1B]' : 'text-[#1E2530]'
                  }`}
                >
                  {quickSummaryStatusText}
                </p>
              </div>

              <div className="rounded-xl bg-[#F6F4EF] border border-[#DCE0E6]/80 px-2.5 py-2 lg:px-4 lg:py-3 min-w-0">
                <p className="text-xs lg:text-[13.5px] font-medium text-[#5C6677] truncate">
                  {t('Est. Delivery', 'সম্ভাব্য ডেলিভারি')}
                </p>
                <p className="text-xs lg:text-[15.5px] font-bold text-[#2C3A52] truncate mt-0.5 lg:mt-1 tabular-nums">
                  {isCancelledOrder
                    ? t('N/A', 'প্রযোজ্য নয়')
                    : estimatedDeliveryDisplay || t('Scheduled', 'নির্ধারিত')}
                </p>
              </div>

              <div className="rounded-xl bg-[#F6F4EF] border border-[#DCE0E6]/80 px-2.5 py-2 lg:px-4 lg:py-3 min-w-0">
                <p className="text-xs lg:text-[13.5px] font-medium text-[#5C6677] truncate">
                  {quickSummaryPaymentLabel}
                </p>
                <p
                  className={`text-xs lg:text-[15.5px] font-bold font-mono truncate mt-0.5 lg:mt-1 tabular-nums ${
                    paymentInfo?.isActuallyPaid
                      ? 'text-[#166534]'
                      : isCancelledOrder || paymentInfo?.isAdvanceVerificationPending
                      ? paymentInfo?.shortBadgeLabel.tone || 'text-[#991B1B]'
                      : 'text-[#2C3A52]'
                  }`}
                >
                  {quickSummaryPaymentText || '—'}
                </p>
              </div>
            </div>

            {/* Slim Progress Bar */}
            {!isCancelledOrder && (
              <div className="space-y-1 lg:space-y-1.5">
                <div className="h-1.5 lg:h-2 w-full rounded-full bg-[#EFECE6] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#2C3A52] transition-all duration-300"
                    style={{ width: `${progressPercent}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-xs lg:text-[14px] text-[#434C5E] tabular-nums">
                  <span>
                    {isPaymentPendingOrder
                      ? t('Awaiting payment confirmation', 'পেমেন্ট নিশ্চিতকরণের অপেক্ষায়')
                      : currentStageIndex < 0
                      ? t('Order received — awaiting confirmation', 'অর্ডার গৃহীত হয়েছে — নিশ্চিতকরণের অপেক্ষায়')
                      : t(
                          `Step ${currentStageIndex + 1} of ${stageKeys.length}`,
                          `ধাপ ${fmtNum(currentStageIndex + 1)} / ${fmtNum(stageKeys.length)}`
                        )}
                  </span>
                  <span className="font-semibold text-[#2C3A52]">
                    {fmtNum(progressPercent)}%
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Main 2-Column Responsive Layout */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5 sm:gap-5 lg:gap-6 items-start">
            {/* Left 2 Columns: Timeline first on mobile readability + Collapsible Order Items */}
            <div className="lg:col-span-2 space-y-3.5 sm:space-y-5 lg:space-y-6">
              {/* Order Progress Timeline Card (Compact tap-to-expand stages on mobile) */}
              <div className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-3.5 sm:p-5 lg:p-6 shadow-xs space-y-3.5 sm:space-y-4 lg:space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 lg:pb-3.5 border-b border-[#DCE0E6]">
                  <h3 className="text-base lg:text-lg font-bold text-[#1E2530] flex items-center gap-2">
                    <Truck className="w-4 h-4 lg:w-5 lg:h-5 text-[#2C3A52]" />
                    <span>
                      {resolvedOrderType === 'ready_made'
                        ? t('Delivery Timeline', 'ডেলিভারি অগ্রগতির ধাপ')
                        : t('Order Progress Timeline', 'অর্ডার ও ওয়ার্কশপ অগ্রগতি')}
                    </span>
                  </h3>

                  {canSimulate && !isCancelledOrder && currentStageIndex < stageKeys.length - 1 && (
                    <button
                      type="button"
                      id="simulate-next-stage-button"
                      onClick={() => handleSimulateStage()}
                      className="min-h-[36px] lg:min-h-[38px] px-3 lg:px-3.5 py-1.5 rounded-xl bg-[#F6F4EF] hover:bg-[#EFECE6] text-[#2C3A52] text-xs lg:text-sm font-bold flex items-center gap-1.5 transition-colors border border-[#C5CBD4] cursor-pointer whitespace-nowrap"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>{t('Advance Stage', 'পরবর্তী ধাপ')}</span>
                    </button>
                  )}
                </div>

                {isPaymentPendingOrder && (
                  <div className="p-3.5 rounded-xl bg-[#FFF8EB] border border-[#EBC685] text-[#7A4704] flex items-start gap-2.5 text-xs">
                    <AlertCircle className="w-5 h-5 text-[#9A5B06] shrink-0 mt-0.5" />
                    <div className="space-y-0.5">
                      <p className="font-bold text-sm">
                        {isOrderAdvanceVerificationPending
                          ? t('Advance Verification Pending', 'অগ্রিম পেমেন্ট যাচাই চলছে')
                          : t('Payment Pending', 'পেমেন্ট বাকি আছে')}
                      </p>
                      <p className="leading-relaxed">
                        {isOrderAdvanceVerificationPending
                          ? t(
                              'Your mobile payment reference has been submitted. Production and fabric pickup will start as soon as our team verifies it.',
                              'আপনার মোবাইল পেমেন্টের তথ্য জমা হয়েছে। আমাদের টিম যাচাই করার সাথে সাথে কাপড় সংগ্রহ ও প্রস্তুতির কাজ শুরু হবে।'
                            )
                          : t(
                              'Nothing has been picked up or sent to production yet. Please complete your advance payment to confirm this order.',
                              'এখনও কোনো কাপড় সংগ্রহ বা কারখানার কাজ শুরু হয়নি। অর্ডারটি নিশ্চিত করতে অনুগ্রহ করে অগ্রিম পেমেন্ট সম্পন্ন করুন।'
                            )}
                      </p>
                    </div>
                  </div>
                )}

                {isCancelledOrder && (
                  <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-[#991B1B] flex items-start gap-2.5 text-xs">
                    <AlertCircle className="w-5 h-5 text-[#991B1B] shrink-0 mt-0.5" />
                    <div className="space-y-0.5">
                      <p className="font-bold text-sm">
                        {t('Order Cancelled', 'অর্ডার বাতিল করা হয়েছে')}
                      </p>
                      <p className="leading-relaxed">
                        {t(
                          'This order has been cancelled and is no longer active. Please contact our shop helpline if you need assistance.',
                          'এই অর্ডারটি বাতিল করা হয়েছে এবং এটি আর সক্রিয় নেই। কোনো সহায়তার জন্য আমাদের শপ হেল্পলাইনে যোগাযোগ করুন।'
                        )}
                      </p>
                    </div>
                  </div>
                )}

                {/* Authorized Staff / Demo Stage Controls */}
                {canSimulate && !isCancelledOrder && (
                  <div className="bg-[#F6F4EF] rounded-xl p-3 border border-[#DCE0E6] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5">
                    <div>
                      <p className="text-xs font-bold text-[#1E2530]">
                        {isDemoOrder
                          ? t('Demo Simulation Controls', 'ডেমো সিমুলেশন কন্ট্রোল')
                          : t('Staff Stage Controls', 'স্টাফ স্টেজ কন্ট্রোল')}
                      </p>
                      <p className="text-xs text-[#434C5E]">
                        {isDemoOrder
                          ? t('Test stages safely without altering real orders', 'আসল অর্ডার পরিবর্তন না করে ধাপ টেস্ট করুন')
                          : t('Quick milestone updates for authorized staff', 'অনুমোদিত স্টাফদের দ্রুত স্ট্যাটাস আপডেট')}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        id="simulate-fabric-picked-button"
                        onClick={() => handleSimulateStage('fabric_received_at_shop')}
                        className="min-h-[34px] px-2.5 py-1 text-xs font-semibold rounded-lg bg-[#FCFBF8] hover:bg-[#EFECE6] text-[#1E2530] border border-[#C5CBD4] cursor-pointer whitespace-nowrap"
                      >
                        {t('Received', 'গৃহীত')}
                      </button>
                      <button
                        type="button"
                        id="simulate-sewing-button"
                        onClick={() => handleSimulateStage('stitching_in_progress')}
                        className="min-h-[34px] px-2.5 py-1 text-xs font-semibold rounded-lg bg-[#FCFBF8] hover:bg-[#EFECE6] text-[#1E2530] border border-[#C5CBD4] cursor-pointer whitespace-nowrap"
                      >
                        {t('Stitching', 'সেলাই চলছে')}
                      </button>
                      <button
                        type="button"
                        id="simulate-ready-button"
                        onClick={() => handleSimulateStage('quality_and_ironing')}
                        className="min-h-[34px] px-2.5 py-1 text-xs font-semibold rounded-lg bg-[#FCFBF8] hover:bg-[#EFECE6] text-[#1E2530] border border-[#C5CBD4] cursor-pointer whitespace-nowrap"
                      >
                        {t('Ready', 'প্রস্তুত')}
                      </button>
                    </div>
                  </div>
                )}

                {/* Vertical Milestone List: Cancelled orders show actual recorded history ending in Cancelled (never active upcoming steps) */}
                {isCancelledOrder ? (
                  <ol className="relative pl-7 sm:pl-9 space-y-2.5 sm:space-y-3.5 before:absolute before:left-[11px] sm:before:left-[15px] before:top-3 before:bottom-3 before:w-px before:bg-red-200">
                    {(() => {
                      const history = Array.isArray(currentOrder.statusHistory)
                        ? currentOrder.statusHistory
                        : [];
                      const hasCancelEntry = history.some(
                        (h) => normalizeCanonicalStage(h.stage) === 'cancelled'
                      );
                      const timelineEntries = hasCancelEntry
                        ? history
                        : [
                            ...history,
                            {
                              stage: 'cancelled' as OrderStage,
                              timestamp:
                                (currentOrder as any).cancelledAt ||
                                currentOrder.updatedAt ||
                                currentOrder.createdAt,
                              noteEn: 'Order cancelled',
                              noteBn: 'অর্ডার বাতিল করা হয়েছে',
                            },
                          ];

                      return timelineEntries.map((entry, idx) => {
                        const norm = normalizeCanonicalStage(entry.stage);
                        const isCancelStep = norm === 'cancelled';
                        const meta = getStageMeta(norm);
                        return (
                          <li key={`${entry.stage}-${idx}`} className="relative">
                            <span
                              className={`absolute -left-7 sm:-left-9 top-1.5 w-6 h-6 sm:w-8 sm:h-8 rounded-full flex items-center justify-center border ${
                                isCancelStep
                                  ? 'bg-[#991B1B] border-[#991B1B] text-white ring-4 ring-red-100'
                                  : 'bg-[#F6F4EF] border-[#C5CBD4] text-[#434C5E]'
                              }`}
                            >
                              {isCancelStep ? (
                                <XCircle className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                              ) : (
                                <Check className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                              )}
                            </span>
                            <div
                              className={`rounded-xl border px-3 py-2.5 sm:px-3.5 sm:py-3 ${
                                isCancelStep
                                  ? 'bg-red-50/70 border-red-200'
                                  : 'bg-white border-[#DCE0E6]'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <h4
                                  className={`text-sm font-bold ${
                                    isCancelStep ? 'text-[#991B1B]' : 'text-[#1E2530]'
                                  }`}
                                >
                                  {isCancelStep
                                    ? t('Order Cancelled', 'অর্ডার বাতিল')
                                    : t(meta.stageTitleEn, meta.stageTitleBn)}
                                </h4>
                                <span
                                  className={`text-xs font-semibold ${
                                    isCancelStep ? 'text-[#991B1B]' : 'text-[#5C6677]'
                                  }`}
                                >
                                  {isCancelStep ? t('Cancelled', 'বাতিল') : t('Recorded', 'সম্পন্ন')}
                                </span>
                              </div>
                              {(entry.noteEn || entry.noteBn) && (
                                <p className="text-xs text-[#434C5E] mt-1">
                                  {t(entry.noteEn || '', entry.noteBn || entry.noteEn || '')}
                                </p>
                              )}
                              {entry.timestamp && (
                                <p className="text-[11px] font-mono tabular-nums text-[#5C6677] mt-1">
                                  {formatHistoryDateTime(entry.timestamp, lang)}
                                </p>
                              )}
                            </div>
                          </li>
                        );
                      });
                    })()}
                  </ol>
                ) : (
                  <ol className="relative pl-7 sm:pl-9 space-y-2.5 sm:space-y-3.5 before:absolute before:left-[11px] sm:before:left-[15px] before:top-3 before:bottom-3 before:w-px before:bg-[#C5CBD4]">
                    {stagesMeta.map((meta, idx) => {
                      const isPassed = idx < currentStageIndex;
                      const isCurrent = idx === currentStageIndex;
                      const StageIcon = meta.icon;
                      const latestHistory = getLatestStageHistory(meta.stage);
                      const isMobileExpanded = isCurrent || Boolean(expandedStages[meta.stage]);

                      return (
                        <li key={meta.stage} className="relative">
                          {/* Step Node */}
                          <span
                            className={`absolute -left-7 sm:-left-9 top-1.5 w-6 h-6 sm:w-8 sm:h-8 rounded-full flex items-center justify-center border transition-colors ${
                              isPassed
                                ? 'bg-[#166534] border-[#166534] text-white'
                                : isCurrent
                                ? 'bg-[#2C3A52] border-[#2C3A52] text-[#FCFBF8] ring-4 ring-[#2C3A52]/15'
                                : 'bg-[#F6F4EF] border-[#C5CBD4] text-[#64748B]'
                            }`}
                          >
                            {isPassed ? (
                              <Check className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                            ) : (
                              <StageIcon className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                            )}
                          </span>

                          {/* Step Body */}
                          <div
                            className={`rounded-xl border transition-colors ${
                              isCurrent
                                ? 'bg-[#F6F4EF] border-[#2C3A52]/35 px-3 py-2.5 sm:px-3.5 sm:py-3 lg:px-4 lg:py-3.5'
                                : isPassed
                                ? 'bg-white border-[#DCE0E6] px-3 py-2 sm:px-3.5 sm:py-3 lg:px-4 lg:py-3.5'
                                : 'bg-transparent border-transparent px-2.5 py-1.5 sm:px-3.5 sm:py-2.5 lg:px-4 lg:py-3 opacity-70'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                if (!isCurrent) toggleStageDetail(meta.stage);
                              }}
                              aria-expanded={isMobileExpanded}
                              className={`w-full flex items-center justify-between gap-2 text-left ${
                                !isCurrent ? 'cursor-pointer sm:cursor-default' : 'cursor-default'
                              }`}
                            >
                              <h4
                                className={`text-sm lg:text-[15.5px] font-bold leading-snug ${
                                  isCurrent || isPassed ? 'text-[#1E2530]' : 'text-[#5C6677]'
                                }`}
                              >
                                {t(meta.labelEn, meta.labelBn)}
                              </h4>
                              <span className="flex items-center gap-1 shrink-0">
                                <span
                                  className={`text-xs lg:text-[13.5px] font-semibold whitespace-nowrap ${
                                    isCurrent
                                      ? 'text-[#2C3A52]'
                                      : isPassed
                                      ? 'text-[#166534]'
                                      : 'text-[#64748B]'
                                  }`}
                                >
                                  {isCurrent
                                    ? t('In Progress', 'চলমান')
                                    : isPassed
                                    ? t('Done', 'সম্পন্ন')
                                    : t('Upcoming', 'পরবর্তী')}
                                </span>
                                {!isCurrent && (
                                  <ChevronDown
                                    className={`w-3.5 h-3.5 text-[#64748B] sm:hidden transition-transform ${
                                      isMobileExpanded ? 'rotate-180' : ''
                                    }`}
                                  />
                                )}
                              </span>
                            </button>

                            <div className={isMobileExpanded ? 'block' : 'hidden sm:block'}>
                              <p className="text-xs lg:text-[14.5px] text-[#434C5E] mt-1 lg:mt-1.5 leading-relaxed">
                                {t(meta.descEn, meta.descBn)}
                              </p>

                              {latestHistory && (
                                <div className="mt-2 pt-2 border-t border-[#DCE0E6]/80 flex flex-wrap items-center justify-between gap-2 text-xs lg:text-[13.5px] text-[#434C5E]">
                                  <span className="min-w-0 break-words">
                                    {t(
                                      latestHistory.noteEn || '',
                                      latestHistory.noteBn || latestHistory.noteEn || ''
                                    )}
                                  </span>
                                  <span className="font-mono tabular-nums text-xs lg:text-[13px] text-[#5C6677] shrink-0 whitespace-nowrap">
                                    {formatHistoryDateTime(latestHistory.timestamp, lang)}
                                  </span>
                                </div>
                              )}
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                )}
              </div>

              {/* Order Items Card (Collapsible on mobile, expanded on lg desktop) */}
              {Array.isArray(currentOrder.items) && currentOrder.items.length > 0 && (
                <div className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] shadow-xs overflow-hidden">
                  <button
                    type="button"
                    onClick={() => toggleMobileSection('items')}
                    aria-expanded={mobileSections.items}
                    className="w-full px-3.5 py-3 sm:px-5 sm:py-4 lg:px-6 lg:py-4 flex items-center justify-between gap-2 text-left cursor-pointer lg:cursor-default"
                  >
                    <h3 className="text-base lg:text-lg font-bold text-[#1E2530] flex items-center gap-2 min-w-0">
                      {isAccessoriesOnlyOrder ? (
                        <ShoppingBag className="w-4 h-4 lg:w-5 lg:h-5 text-[#2C3A52] shrink-0" />
                      ) : (
                        <Package className="w-4 h-4 lg:w-5 lg:h-5 text-[#2C3A52] shrink-0" />
                      )}
                      <span className="truncate">
                        {resolvedOrderType === 'combined_order'
                          ? t('Order Items & Live Progress', 'অর্ডারের আইটেম ও লাইভ অগ্রগতি')
                          : t('Order Items', 'অর্ডারের আইটেম')}
                      </span>
                    </h3>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-xs lg:text-[14px] font-semibold text-[#434C5E] tabular-nums">
                        {t(
                          `${currentOrder.items.length} ${currentOrder.items.length === 1 ? 'item' : 'items'}`,
                          `${fmtNum(currentOrder.items.length)}টি আইটেম`
                        )}
                      </span>
                      <ChevronDown
                        className={`w-4 h-4 text-[#434C5E] lg:hidden transition-transform ${
                          mobileSections.items ? 'rotate-180' : ''
                        }`}
                      />
                    </div>
                  </button>

                  <div
                    className={`${
                      mobileSections.items ? 'block' : 'hidden'
                    } lg:block px-3.5 pb-3.5 sm:px-5 sm:pb-5 lg:px-6 lg:pb-6 pt-3 lg:pt-4 border-t border-[#DCE0E6] space-y-3.5`}
                  >
                    {resolvedOrderType === 'combined_order' && (
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-[#2C3A52]">
                          {currentOrder.deliveryPreference === 'split'
                            ? hasAccessoriesItems && !hasClothesItems
                              ? t('Others Delivered First', 'অন্যান্য আগে ডেলিভারি')
                              : t('Ready-Made Delivered First', 'রেডিমেড আগে ডেলিভারি')
                            : t('Delivered Together', 'একসাথে ডেলিভারি')}
                        </span>
                      </div>
                    )}

                    {resolvedOrderType === 'combined_order' && currentOrder.deliveryPreference === 'split' && (
                      <p className="text-xs text-[#434C5E] bg-[#F6F4EF] border border-[#DCE0E6] rounded-xl px-3 py-2 leading-relaxed">
                        {hasAccessoriesItems && !hasClothesItems
                          ? t(
                              `Your other items ship first (${formatSplitReadyMadeEstimate('en')}). Your custom tailored items will be delivered as soon as workshop stitching finishes.`,
                              `আপনার অন্যান্য পণ্য আগে (${formatSplitReadyMadeEstimate('bn')}) ডেলিভারি হবে এবং সেলাই করা পোশাক ওয়ার্কশপের কাজ শেষ হলে পাঠানো হবে।`
                            )
                          : t(
                              `Your ready items ship first (${formatSplitReadyMadeEstimate('en')}). Your custom tailored items will be delivered as soon as workshop stitching finishes.`,
                              `আপনার রেডিমেড আইটেম আগে (${formatSplitReadyMadeEstimate('bn')}) ডেলিভারি হবে এবং সেলাই করা পোশাক ওয়ার্কশপের কাজ শেষ হলে পাঠানো হবে।`
                            )}
                      </p>
                    )}

                    {currentOrder.pickupSchedule && (
                      <div className="px-3 py-2 rounded-xl bg-[#F6F4EF] border border-[#DCE0E6] text-xs text-[#1E2530] flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5 text-[#2C3A52]" />
                          <span>{t('Pickup Scheduled', 'পিকআপ নির্ধারিত')}</span>
                        </span>
                        <span className="text-[#434C5E] tabular-nums">
                          {currentOrder.pickupSchedule.pickupDate} · {currentOrder.pickupSchedule.pickupSlot}
                          {currentOrder.pickupSchedule.pickupArea
                            ? ` · ${currentOrder.pickupSchedule.pickupArea}`
                            : ''}
                        </span>
                      </div>
                    )}

                    <div className="divide-y divide-[#EFECE6]">
                      {currentOrder.items.map((item: any, idx: number) => {
                        const isTailored = item.item_type === 'tailored' || Boolean(item.tailor_details);
                        const isAccessory = !isTailored && item.department === 'accessories';
                        const isOwnFab =
                          isTailored && item.tailor_details?.fabricSource === 'customer_provided';
                        const matchedChild = isTailored
                          ? (currentOrder.childTailoringOrders || []).find(
                              (c) =>
                                c.orderNumber === `${currentOrder.orderNumber}-T${idx + 1}` ||
                                c.garmentNameEn === item.product_name_en
                            )
                          : null;
                        const childStageMeta = matchedChild
                          ? getStageMeta(matchedChild.currentStage)
                          : null;
                        const displaySize =
                          item.selected_size && !(isAccessory && item.selected_size === 'Standard')
                            ? item.selected_size
                            : '';

                        return (
                          <div
                            key={item.id || idx}
                            className="py-2.5 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                          >
                            <div className="flex items-start gap-3 min-w-0">
                              {item.product_image ? (
                                <img
                                  src={item.product_image}
                                  alt={item.product_name_en}
                                  className="w-11 h-12 sm:w-12 sm:h-14 rounded-lg object-cover border border-[#DCE0E6] shrink-0 bg-[#EFECE6]"
                                  referrerPolicy="no-referrer"
                                />
                              ) : (
                                <div className="w-11 h-12 sm:w-12 sm:h-14 rounded-lg border border-[#DCE0E6] bg-[#F6F4EF] flex items-center justify-center shrink-0">
                                  {isTailored ? (
                                    <Scissors className="w-4 h-4 text-[#2C3A52]" />
                                  ) : isAccessory ? (
                                    <ShoppingBag className="w-4 h-4 text-[#2C3A52]" />
                                  ) : (
                                    <Shirt className="w-4 h-4 text-[#2C3A52]" />
                                  )}
                                </div>
                              )}
                              <div className="min-w-0">
                                <p className="text-xs font-semibold text-[#2C3A52]">
                                  {isTailored
                                    ? isOwnFab
                                      ? t('Own Fabric Stitching', 'নিজস্ব কাপড়ে সেলাই')
                                      : t('Store Fabric Stitching', 'স্টোর কাপড়ে সেলাই')
                                    : isAccessory
                                    ? t('Others', 'অন্যান্য')
                                    : t('Ready-Made', 'রেডিমেড পোশাক')}
                                </p>
                                <p className="text-sm font-bold text-[#1E2530] truncate">
                                  {t(item.product_name_en, item.product_name_bn || item.product_name_en)}
                                </p>
                                <p className="text-xs text-[#434C5E] tabular-nums">
                                  {[
                                    displaySize,
                                    item.selected_color,
                                    `${t('Qty', 'পরিমাণ')} ${fmtNum(item.quantity || 1)}`,
                                    formatPrice(Number(item.total_price || 0)),
                                  ]
                                    .filter(Boolean)
                                    .join(' · ')}
                                </p>
                              </div>
                            </div>

                            <div className="sm:text-right shrink-0 pl-14 sm:pl-0">
                              {isCancelledOrder ? (
                                <div className="space-y-0.5">
                                  <p className="text-xs font-bold text-[#991B1B]">
                                    {t('Cancelled', 'বাতিল')}
                                  </p>
                                  {matchedChild?.orderNumber && (
                                    <p className="text-xs font-mono text-[#434C5E]">
                                      {matchedChild.orderNumber}
                                    </p>
                                  )}
                                </div>
                              ) : isPaymentPendingOrder ? (
                                <p className="text-xs font-semibold text-[#92400E]">
                                  {isOrderAdvanceVerificationPending
                                    ? t('Verification Pending', 'যাচাই বাকি')
                                    : t('Payment Pending', 'পেমেন্ট বাকি')}
                                </p>
                              ) : isTailored && childStageMeta ? (
                                <div className="space-y-0.5">
                                  <p className="text-xs font-bold text-[#2C3A52]">
                                    {t(childStageMeta.stageTitleEn, childStageMeta.stageTitleBn)}
                                  </p>
                                  {matchedChild?.orderNumber && (
                                    <p className="text-xs font-mono text-[#434C5E]">
                                      {matchedChild.orderNumber}
                                    </p>
                                  )}
                                </div>
                              ) : (
                                <p className="text-xs font-semibold text-[#434C5E]">
                                  {activeStageMeta
                                    ? t(activeStageMeta.labelEn, activeStageMeta.labelBn)
                                    : t(
                                        getStageMeta(currentOrder.currentStage).stageTitleEn,
                                        getStageMeta(currentOrder.currentStage).stageTitleBn
                                      )}
                                </p>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Right Column: Collapsible Payment & Balance + Collapsible Delivery Details + Clean 2-Button Helpline */}
            <div className="space-y-3.5 sm:space-y-5 lg:space-y-6">
              {/* Payment & Balance Summary Card (Collapsible on mobile; Pay Now always visible) */}
              {paymentInfo && (
                <div className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] shadow-xs overflow-hidden text-xs lg:text-[14.5px]">
                  <button
                    type="button"
                    onClick={() => toggleMobileSection('payment')}
                    aria-expanded={mobileSections.payment}
                    className="w-full px-3.5 py-3 sm:px-5 sm:py-4 lg:px-6 lg:py-4 flex items-center justify-between gap-2 text-left cursor-pointer lg:cursor-default"
                  >
                    <h3 className="text-base lg:text-lg font-bold text-[#1E2530] flex items-center gap-2 min-w-0">
                      <CreditCard className="w-4 h-4 lg:w-5 lg:h-5 text-[#2C3A52] shrink-0" />
                      <span className="truncate">{t('Payment & Balance', 'পেমেন্ট ও বকেয়া হিসাব')}</span>
                    </h3>
                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`text-xs lg:text-[14px] font-bold font-mono tabular-nums ${
                          paymentInfo.isActuallyPaid
                            ? 'text-[#166534]'
                            : isCancelledOrder || paymentInfo.isAdvanceVerificationPending
                            ? paymentInfo.shortBadgeLabel.tone
                            : 'text-[#2C3A52]'
                        }`}
                      >
                        {isCancelledOrder || paymentInfo.isActuallyPaid || paymentInfo.isAdvanceVerificationPending
                          ? t(paymentInfo.shortBadgeLabel.en, paymentInfo.shortBadgeLabel.bn)
                          : paymentInfo.balanceDue > 0
                          ? `${t('Due', 'বকেয়া')} ${formatPrice(
                              paymentInfo.canRetryOnline
                                ? paymentInfo.payableNow
                                : paymentInfo.balanceDue
                            )}`
                          : t(paymentInfo.shortBadgeLabel.en, paymentInfo.shortBadgeLabel.bn)}
                      </span>
                      <ChevronDown
                        className={`w-4 h-4 text-[#434C5E] lg:hidden transition-transform ${
                          mobileSections.payment ? 'rotate-180' : ''
                        }`}
                      />
                    </div>
                  </button>

                  <div
                    className={`${
                      mobileSections.payment ? 'block' : 'hidden'
                    } lg:block px-3.5 pb-3.5 sm:px-5 sm:pb-5 lg:px-6 lg:pb-6 pt-3 lg:pt-4 border-t border-[#DCE0E6] space-y-3 lg:space-y-3.5`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className={`text-xs lg:text-[14px] font-bold ${paymentInfo.statusLabel.tone}`}>
                        {t(paymentInfo.statusLabel.en, paymentInfo.statusLabel.bn)}
                      </p>
                      <span className="text-xs lg:text-[14px] font-semibold text-[#434C5E]">
                        {paymentInfo.methodLabel}
                      </span>
                    </div>

                    {paymentInfo.manualPaymentProof && (
                      <div className="p-2.5 rounded-xl bg-amber-50/70 border border-amber-200 text-xs space-y-0.5 text-[#1E2530]">
                        <p className="font-semibold">
                          {t('Submitted Mobile Payment Proof:', 'জমাকৃত মোবাইল পেমেন্ট তথ্য:')}
                        </p>
                        <p className="font-mono text-[11px] text-[#434C5E]">
                          {String(paymentInfo.manualPaymentProof.provider || '').toUpperCase()} · TrxID: {paymentInfo.manualPaymentProof.trxId} · {paymentInfo.manualPaymentProof.senderPhone}
                        </p>
                      </div>
                    )}

                    <div className="space-y-1.5 tabular-nums">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[#434C5E]">{t('Total', 'সর্বমোট মূল্য')}</span>
                        <span className="font-mono font-bold text-[#1E2530]">
                          {formatPrice(paymentInfo.grandTotal)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[#434C5E]">{t('Delivery Charge', 'ডেলিভারি চার্জ')}</span>
                        <span
                          className={`font-mono font-semibold ${
                            paymentInfo.deliveryFee === 0 ? 'text-[#166534]' : 'text-[#1E2530]'
                          }`}
                        >
                          {paymentInfo.deliveryFee === 0
                            ? t('FREE (৳0)', 'ফ্রি (৳০)')
                            : formatPrice(paymentInfo.deliveryFee)}
                        </span>
                      </div>
                      {paymentInfo.discountAmount > 0 && (
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[#434C5E]">
                            {t('Discount', 'ডিসকাউন্ট')}
                            {currentOrder.appliedPromoCode ? ` (${currentOrder.appliedPromoCode})` : ''}
                          </span>
                          <span className="font-mono font-semibold text-[#166534]">
                            -{formatPrice(paymentInfo.discountAmount)}
                          </span>
                        </div>
                      )}
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[#434C5E]">{t('Paid Amount', 'পরিশোধিত টাকা')}</span>
                        <span
                          className={`font-mono font-semibold ${
                            paymentInfo.paidAmount > 0 ? 'text-[#166534]' : 'text-[#434C5E]'
                          }`}
                        >
                          {formatPrice(paymentInfo.paidAmount)}
                        </span>
                      </div>
                      {paymentInfo.hasSplitAdvancePlan ? (
                        <div className="pt-2 border-t border-[#DCE0E6] space-y-1.5 text-sm">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-[#92400E]">
                              {t('Advance Payable Now', 'এখন প্রদেয় অগ্রিম')}
                            </span>
                            <span className="font-mono font-bold text-[#92400E]">
                              {formatPrice(paymentInfo.advancePayableNow)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-semibold text-[#434C5E]">
                              {t('COD Due on Delivery', 'ডেলিভারিতে বাকি (COD)')}
                            </span>
                            <span className="font-mono font-semibold text-[#1E2530]">
                              {formatPrice(paymentInfo.codDueOnDelivery)}
                            </span>
                          </div>
                        </div>
                      ) : (
                        <div className="pt-2 border-t border-[#DCE0E6] flex items-center justify-between gap-2 text-sm">
                          <span className="font-bold text-[#1E2530]">
                            {isCancelledOrder || paymentInfo.balanceDue === 0
                              ? t('COD Due on Delivery', 'ডেলিভারিতে বাকি (COD)')
                              : paymentInfo.canRetryOnline
                              ? t('Advance Payable Now', 'এখন প্রদেয় অগ্রিম')
                              : t('COD Due on Delivery', 'ডেলিভারিতে বাকি (COD)')}
                          </span>
                          <span className="font-mono font-bold text-[#2C3A52]">
                            {formatPrice(
                              isCancelledOrder
                                ? 0
                                : paymentInfo.canRetryOnline
                                ? paymentInfo.payableNow
                                : paymentInfo.balanceDue
                            )}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  {paymentInfo.canRetryOnline && (
                    <div className="px-3.5 pb-3.5 sm:px-5 sm:pb-5 pt-0">
                      <button
                        type="button"
                        onClick={handleRetryOnlinePayment}
                        disabled={isRetryingPayment}
                        className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#2C3A52] hover:bg-[#1F2A3D] text-[#FCFBF8] text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
                      >
                        {isRetryingPayment ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <CreditCard className="w-4 h-4" />
                        )}
                        <span>
                          {isRetryingPayment
                            ? t('Connecting...', 'সংযোগ হচ্ছে...')
                            : t(
                                `Pay Now (${formatPrice(paymentInfo.payableNow)})`,
                                `এখনই পেমেন্ট করুন (${formatPrice(paymentInfo.payableNow)})`
                              )}
                        </span>
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Delivery, Courier & Address Details Card (Collapsible on mobile) */}
              <div className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] shadow-xs overflow-hidden text-xs lg:text-[14.5px]">
                <button
                  type="button"
                  onClick={() => toggleMobileSection('delivery')}
                  aria-expanded={mobileSections.delivery}
                  className="w-full px-3.5 py-3 sm:px-5 sm:py-4 lg:px-6 lg:py-4 flex items-center justify-between gap-2 text-left cursor-pointer lg:cursor-default"
                >
                  <h3 className="text-base lg:text-lg font-bold text-[#1E2530] flex items-center gap-2 min-w-0">
                    <MapPin className="w-4 h-4 lg:w-5 lg:h-5 text-[#2C3A52] shrink-0" />
                    <span className="truncate">
                      {t('Delivery & Address', 'ডেলিভারি ও ঠিকানার বিবরণ')}
                    </span>
                  </h3>
                  <div className="flex items-center gap-2 shrink-0 max-w-[45%]">
                    {activeAddressPreview && (
                      <span className="text-xs font-medium text-[#434C5E] truncate lg:hidden">
                        {activeAddressPreview}
                      </span>
                    )}
                    <ChevronDown
                      className={`w-4 h-4 text-[#434C5E] shrink-0 lg:hidden transition-transform ${
                        mobileSections.delivery ? 'rotate-180' : ''
                      }`}
                    />
                  </div>
                </button>

                <div
                  className={`${
                    mobileSections.delivery ? 'block' : 'hidden'
                  } lg:block px-3.5 pb-3.5 sm:px-5 sm:pb-5 lg:px-6 lg:pb-6 pt-3 lg:pt-4 border-t border-[#DCE0E6] space-y-3 lg:space-y-3.5`}
                >
                  {currentOrder.fabricDetails && (
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-[#434C5E] shrink-0">{t('Fabric:', 'কাপড়:')}</span>
                      <span className="font-semibold text-[#1E2530] text-right break-words">
                        {fmtNum(currentOrder.fabricDetails.lengthGaz || 0)} {t('Gaz', 'গজ')}
                        {currentOrder.fabricDetails.fabricType
                          ? ` · ${currentOrder.fabricDetails.fabricType}`
                          : ''}
                      </span>
                    </div>
                  )}

                  {currentOrder.deliverySameAsPickup === false && currentOrder.deliveryAddress ? (
                    <div className="space-y-2.5">
                      <div className="space-y-0.5">
                        <span className="text-xs font-semibold text-[#434C5E] block">
                          {t('Pickup Address', 'পিকআপ ঠিকানা')}
                        </span>
                        <p className="font-medium text-[#1E2530] leading-relaxed">
                          {(() => {
                            const pickupGeo = formatDistrictThanaLabel(
                              currentOrder.pickupAddress?.district || currentOrder.pickupAddress?.division,
                              currentOrder.pickupAddress?.thana,
                              lang
                            );
                            const areaVal = currentOrder.pickupAddress?.area;
                            return [
                              currentOrder.pickupAddress?.streetAddress,
                              areaVal && areaVal.toLowerCase() !== (pickupGeo.thanaLabel || '').toLowerCase()
                                ? areaVal
                                : '',
                              pickupGeo.thanaLabel || currentOrder.pickupAddress?.thana,
                              pickupGeo.districtLabel ||
                                currentOrder.pickupAddress?.district ||
                                currentOrder.pickupAddress?.division,
                            ]
                              .filter(Boolean)
                              .join(', ');
                          })()}
                        </p>
                      </div>
                      <div className="space-y-0.5 pt-2 border-t border-[#EFECE6]">
                        <span className="text-xs font-semibold text-[#434C5E] block">
                          {t('Delivery Address', 'ডেলিভারি ঠিকানা')}
                        </span>
                        <p className="font-bold text-[#1E2530]">
                          {currentOrder.deliveryAddress.fullName}
                          {currentOrder.deliveryAddress.phone
                            ? ` · ${currentOrder.deliveryAddress.phone}`
                            : ''}
                        </p>
                        <p className="text-[#434C5E] leading-relaxed">
                          {(() => {
                            const delGeo = formatDistrictThanaLabel(
                              currentOrder.deliveryAddress.district || currentOrder.deliveryAddress.division,
                              currentOrder.deliveryAddress.thana,
                              lang
                            );
                            const areaVal = currentOrder.deliveryAddress.area;
                            return [
                              currentOrder.deliveryAddress.streetAddress,
                              areaVal && areaVal.toLowerCase() !== (delGeo.thanaLabel || '').toLowerCase()
                                ? areaVal
                                : '',
                              delGeo.thanaLabel || currentOrder.deliveryAddress.thana,
                              delGeo.districtLabel ||
                                currentOrder.deliveryAddress.district ||
                                currentOrder.deliveryAddress.division,
                            ]
                              .filter(Boolean)
                              .join(', ');
                          })()}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-0.5">
                      <span className="text-xs font-semibold text-[#434C5E] block">
                        {hasPickupStages
                          ? t('Pickup & Delivery Address', 'পিকআপ ও ডেলিভারি ঠিকানা')
                          : t('Delivery Address', 'ডেলিভারি ঠিকানা')}
                      </span>
                      <p className="font-medium text-[#1E2530] leading-relaxed">
                        {(() => {
                          const addr = currentOrder.deliveryAddress || currentOrder.pickupAddress;
                          const geo = formatDistrictThanaLabel(
                            addr?.district || addr?.division,
                            addr?.thana,
                            lang
                          );
                          const areaVal = addr?.area;
                          return [
                            addr?.streetAddress,
                            areaVal && areaVal.toLowerCase() !== (geo.thanaLabel || '').toLowerCase()
                              ? areaVal
                              : '',
                            geo.thanaLabel || addr?.thana,
                            geo.districtLabel || addr?.district || addr?.division,
                          ]
                            .filter(Boolean)
                            .join(', ');
                        })()}
                      </p>
                    </div>
                  )}

                  {currentOrder.courierName && (
                    <div className="pt-2.5 border-t border-[#DCE0E6] space-y-1">
                      <span className="text-xs font-semibold text-[#434C5E] block">
                        {t('Courier Dispatch', 'কুরিয়ার তথ্য')}
                      </span>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-[#1E2530] break-all">
                          {currentOrder.courierName}
                          {currentOrder.courierTrackingNumber
                            ? ` · ${currentOrder.courierTrackingNumber}`
                            : ''}
                        </span>
                        {currentOrder.courierTrackingNumber && (
                          <button
                            type="button"
                            onClick={() =>
                              handleCopyText(
                                currentOrder.courierTrackingNumber || '',
                                'courier-track',
                                'Tracking number',
                                'ট্র্যাকিং নম্বর'
                              )
                            }
                            className="min-h-[32px] px-2 py-1 rounded-lg border border-[#DCE0E6] bg-[#F6F4EF] hover:bg-[#EFECE6] text-[#2C3A52] text-xs font-semibold flex items-center gap-1 cursor-pointer shrink-0 whitespace-nowrap"
                          >
                            {copiedKey === 'courier-track' ? (
                              <Check className="w-3 h-3 text-[#166534]" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                            <span>{t('Copy', 'কপি')}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {(currentOrder.tailorNotes || (currentOrder as any).notes) && (
                    <div className="pt-2.5 border-t border-[#DCE0E6] space-y-1">
                      <span className="text-xs font-semibold text-[#434C5E] block">
                        {t('Order Note / Instructions', 'অর্ডার নোট / নির্দেশনা')}
                      </span>
                      <p className="text-[#1E2530] whitespace-pre-line leading-relaxed">
                        {String(currentOrder.tailorNotes || (currentOrder as any).notes).trim()}
                      </p>
                    </div>
                  )}

                  {/* Read-only assigned rider info when assigned */}
                  {currentOrder.assignedDeliveryMan?.name && (
                    <div className="pt-2.5 border-t border-[#DCE0E6] flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-full bg-[#EFECE6] border border-[#C5CBD4] text-[#2C3A52] font-bold flex items-center justify-center shrink-0">
                        <User className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs text-[#434C5E]">
                          {t('Assigned Delivery Rider', 'নির্ধারিত ডেলিভারি রাইডার')}
                        </p>
                        <p className="text-xs font-bold text-[#1E2530] truncate">
                          {currentOrder.assignedDeliveryMan.name}
                          {currentOrder.assignedDeliveryMan.vehicleNumber
                            ? ` · ${currentOrder.assignedDeliveryMan.vehicleNumber}`
                            : ''}
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Shop Helpline Support Card (Clean 2-button mobile layout + inline copy icon) */}
              <div className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-3.5 sm:p-5 lg:p-6 shadow-xs space-y-2.5 sm:space-y-3 lg:space-y-3.5 text-xs lg:text-[14.5px]">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-[#1E2530] font-bold text-base lg:text-lg">
                    <Phone className="w-4 h-4 lg:w-5 lg:h-5 text-[#2C3A52]" />
                    <span>{t('Shop Helpline', 'শপ হেল্পলাইন')}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono tabular-nums text-xs lg:text-[14px] font-semibold text-[#2C3A52]">
                      {shopHelplineNumber}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        handleCopyText(
                          shopHelplineNumber,
                          'helpline',
                          'Helpline number',
                          'হেল্পলাইন নম্বর'
                        )
                      }
                      className="w-7 h-7 rounded-lg border border-[#DCE0E6] bg-[#F6F4EF] hover:bg-[#EFECE6] text-[#2C3A52] flex items-center justify-center transition-colors cursor-pointer shrink-0"
                      aria-label={t('Copy helpline number', 'হেল্পলাইন নম্বর কপি করুন')}
                    >
                      {copiedKey === 'helpline' ? (
                        <Check className="w-3.5 h-3.5 text-[#166534]" />
                      ) : (
                        <Copy className="w-3.5 h-3.5 text-[#434C5E]" />
                      )}
                    </button>
                  </div>
                </div>

                <p className="text-[#434C5E] leading-relaxed">
                  {resolvedOrderType === 'ready_made'
                    ? t(
                        'Need help with delivery timing or address updates? Reach out to our shop helpline with your Order ID.',
                        'ডেলিভারি সময় বা ঠিকানা সংক্রান্ত যেকোনো সহায়তার জন্য আপনার অর্ডার নম্বরসহ আমাদের শপ হেল্পলাইনে যোগাযোগ করুন।'
                      )
                    : t(
                        'Need help with delivery timing, address updates, or alterations? Call our shop helpline with your Order ID.',
                        'ডেলিভারি সময়, ঠিকানা বা অলটারেশন সংক্রান্ত যেকোনো সহায়তার জন্য আপনার অর্ডার নম্বরসহ আমাদের শপ হেল্পলাইনে যোগাযোগ করুন।'
                      )}
                </p>

                {currentOrder &&
                  !isDemoOrder &&
                  !isCancelledOrder &&
                  normalizedCurrentStage !== 'delivered' &&
                  cancelEligibility &&
                  !cancelEligibility.canCancel && (
                    <div className="p-2.5 lg:p-3.5 rounded-xl bg-[#F6F4EF] border border-[#DCE0E6] text-xs lg:text-[14px] text-[#434C5E] leading-relaxed">
                      <p className="font-semibold text-[#1E2530] mb-0.5">
                        {t('Need to change or cancel?', 'পরিবর্তন বা বাতিল করতে চান?')}
                      </p>
                      <p>{t(cancelEligibility.messageEn, cancelEligibility.messageBn)}</p>
                    </div>
                  )}

                <div
                  className={`grid gap-2 lg:gap-2.5 pt-0.5 ${
                    shopWhatsappLink ? 'grid-cols-2' : 'grid-cols-1'
                  }`}
                >
                  <a
                    href={shopHelplineHref}
                    className="min-h-[42px] lg:min-h-[44px] px-3.5 py-2 rounded-xl bg-[#2C3A52] hover:bg-[#1F2A3D] text-[#FCFBF8] text-sm lg:text-[15px] font-bold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    <Phone className="w-3.5 h-3.5 lg:w-4 lg:h-4 shrink-0" />
                    <span>{t('Call Helpline', 'কল করুন')}</span>
                  </a>
                  {shopWhatsappLink && (
                    <a
                      href={shopWhatsappLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[42px] lg:min-h-[44px] px-3.5 py-2 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-sm lg:text-[15px] font-bold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      <MessageCircle className="w-3.5 h-3.5 lg:w-4 lg:h-4 shrink-0" />
                      <span>WhatsApp</span>
                    </a>
                  )}
                </div>
              </div>

              {/* 7-Day Free Alteration Guarantee (Tailored & Mixed Orders ONLY) */}
              {resolvedOrderType !== 'ready_made' && (
                <div className="bg-[#F6F4EF] rounded-2xl border border-[#DCE0E6] p-3.5 sm:p-5 lg:p-6 space-y-2 lg:space-y-2.5 text-xs lg:text-[14.5px]">
                  <div className="flex items-center gap-2 text-[#1E2530] font-bold text-base lg:text-lg">
                    <ShieldCheck className="w-4 h-4 lg:w-5 lg:h-5 text-[#2C3A52]" />
                    <span>{t('7-Day Free Alteration Guarantee', '৭ দিনের ফ্রি অলটারেশন নিশ্চয়তা')}</span>
                  </div>
                  <p className="text-[#434C5E] leading-relaxed">
                    {t(
                      'Try on your tailored garment after delivery. If any fit adjustment is needed within 7 days, contact our helpline for complimentary alteration.',
                      'পোশাক হাতে পাওয়ার পর ট্রায়াল দিন। ৭ দিনের মধ্যে মাপ সামান্য ঢিলা বা টাইট করার প্রয়োজন হলে আমাদের হেল্পলাইনে যোগাযোগ করলে ফ্রিতে অলটার করে দেওয়া হবে।'
                    )}
                  </p>
                  {currentOrder.masterTailorName && (
                    <div className="pt-2 border-t border-[#DCE0E6] flex items-center justify-between text-[#434C5E]">
                      <span>{t('Master Tailor:', 'প্রধান কারিগর:')}</span>
                      <strong className="text-[#1E2530]">{currentOrder.masterTailorName}</strong>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {currentOrder && (
        <CancelOrderModal
          isOpen={cancelModalOpen}
          onClose={() => setCancelModalOpen(false)}
          orderNumber={currentOrder.orderNumber}
          garmentLabel={t(
            currentOrder.garment?.nameEn || 'Order',
            currentOrder.garment?.nameBn || currentOrder.garment?.nameEn || 'অর্ডার'
          )}
          hasPaidOnline={cancelEligibility?.hasPaidOnline}
          paidAmount={paymentInfo?.paidAmount}
          lang={lang}
          onConfirmCancel={handleConfirmOrderCancel}
        />
      )}

      {currentOrder && (
        <RequestAlterationModal
          isOpen={alterationModalOpen}
          onClose={() => setAlterationModalOpen(false)}
          order={currentOrder}
          lang={lang}
          isAuthenticatedCustomer={Boolean(user && user.role === 'customer')}
          guestPhone={
            searchPhone ||
            currentOrder.customerPhone ||
            currentOrder.pickupAddress?.phone ||
            ''
          }
          shopWhatsappPhone={shopContact.whatsappDisplay}
          daysRemaining={alterationEligibility?.daysRemaining}
          onSubmitted={(created) => {
            setOrderAlterations((prev) => [created, ...prev]);
            toast.success(
              t(
                `Alteration request ${created.ticketNumber} submitted!`,
                `অলটারেশন আবেদন ${created.ticketNumber} সফলভাবে জমা হয়েছে!`
              )
            );
          }}
        />
      )}
    </div>
  );
};
