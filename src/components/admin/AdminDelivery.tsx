import React, { useEffect, useMemo, useState } from 'react';
import { adminApi, paymentApi } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useTailor } from '../../context/TailorContext';
import { hasPermission } from '../../utils/permissions';
import { formatBDT, toBengaliNumerals } from '../../utils/currency';
import { toast } from 'sonner';
import {
  PackageCheck,
  Truck,
  CheckCircle2,
  Phone,
  MapPin,
  Search,
  RefreshCw,
  Bike,
  RotateCcw,
  Navigation,
  Map as MapIcon,
  Route as RouteIcon,
  CreditCard,
  Edit3,
  X,
  SlidersHorizontal,
  ChevronDown,
  ChevronUp,
  Copy,
  AlertTriangle
} from 'lucide-react';
import { ModalShell } from '../common/ModalShell';
import { AdminActionConfirmModal } from './AdminActionConfirmModal';
import { canCollectCodAtStage } from '../../utils/orderTransitions';
import { OrderRouteMap } from '../maps/OrderRouteMap';
import {
  buildGoogleMapsNavigationUrl,
  formatRouteDuration,
} from '../../utils/googleMapsLinks';

type MobileDeliveryTab = 'all' | 'ready' | 'enroute' | 'delivered';
type DeliveryModeFilter = 'all' | 'local_rider' | 'nationwide_courier';
type PaymentFilter = 'all' | 'due' | 'settled';
type OrderTypeFilter = 'all' | 'tailoring' | 'ready_made';

function isPaymentSettled(status?: string): boolean {
  const s = String(status || '').toLowerCase();
  return ['paid', 'cod_collected', 'verified', 'completed'].includes(s);
}

export const AdminDelivery: React.FC<{
  embedded?: boolean;
  onActiveCountChange?: (count: number) => void;
}> = ({ embedded = false, onActiveCountChange }) => {
  const { user } = useAuth();
  const { lang, t, shopSettings } = useTailor();
  const canEditOrders = user?.role === 'admin' || hasPermission(user, 'orders', 'edit');
  const canViewStaff = hasPermission(user, 'staff', 'view');

  const isBn = lang === 'bn';
  const fmtNum = (val: number | string) => (isBn ? toBengaliNumerals(val) : String(val));
  const fmtMoney = (val: number | string | null | undefined) => formatBDT(val, { useBanglaNumerals: isBn });

  const serviceRadiusKm =
    typeof shopSettings?.pickupServiceRadiusKm === 'number' && shopSettings.pickupServiceRadiusKm > 0
      ? shopSettings.pickupServiceRadiusKm
      : 3.0;
  const shopArea = shopSettings?.shopArea || 'Oxygen, Chattogram';

  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [modeFilter, setModeFilter] = useState<DeliveryModeFilter>('all');
  const [paymentFilter, setPaymentFilter] = useState<PaymentFilter>('all');
  const [orderTypeFilter, setOrderTypeFilter] = useState<OrderTypeFilter>('all');
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [mobileTab, setMobileTab] = useState<MobileDeliveryTab>('all');
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null);
  const [dispatchingOrder, setDispatchingOrder] = useState<any | null>(null);
  const [dispatchModalMode, setDispatchModalMode] = useState<'dispatch' | 'reassign'>('dispatch');
  const [submittingDispatch, setSubmittingDispatch] = useState(false);
  const [deliveryMode, setDeliveryMode] = useState<'local_rider' | 'nationwide_courier'>('local_rider');
  const [riderOptions, setRiderOptions] = useState<string[]>([]);
  const [riderName, setRiderName] = useState('');
  const [courierName, setCourierName] = useState('Steadfast Courier');
  const [courierTrackingNumber, setCourierTrackingNumber] = useState('');
  const [routeModalOrder, setRouteModalOrder] = useState<any | null>(null);
  const [codPromptOrder, setCodPromptOrder] = useState<{ order: any; due: number } | null>(null);
  const [confirmAction, setConfirmAction] = useState<{
    type: 'collect_cod' | 'reverse_payment' | 'mark_delivered' | 'revert_ready';
    order: any;
    amount?: number;
  } | null>(null);

  const fetchDelivery = async () => {
    setLoading(true);
    try {
      const [res, staffRes] = await Promise.all([
        adminApi.getDelivery(),
        canViewStaff ? adminApi.getStaff().catch(() => ({ staff: [] })) : Promise.resolve({ staff: [] }),
      ]);
      setData(res);

      const mergedRiders = [
        ...(res?.riders || []),
        ...((staffRes as any)?.staff || []),
      ]
        .filter((s: any) => s && s.active !== false && s.name)
        .sort((a: any, b: any) => {
          const aRider = /rider|delivery|pickup|courier/i.test(String(a.role || '')) ? 0 : 1;
          const bRider = /rider|delivery|pickup|courier/i.test(String(b.role || '')) ? 0 : 1;
          return aRider - bRider;
        })
        .map((s: any) => String(s.name).trim());

      const uniqueNames = Array.from(new Set(mergedRiders));
      setRiderOptions(uniqueNames);
      if (uniqueNames.length > 0) {
        setRiderName((prev) => prev || uniqueNames[0]);
      }
    } catch (err) {
      console.error('Failed to load delivery data:', err);
      toast.error(t('Could not load delivery queue.', 'ডেলিভারি তালিকা লোড করা যায়নি।'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDelivery();
  }, [canViewStaff]);

  const getPaymentAmounts = (order: any) => {
    const total = Number(order?.grandTotal ?? order?.total) || 0;
    const paySt = String(order?.paymentStatus || 'pending').toLowerCase();
    if (paySt === 'refunded') {
      return { total, paid: 0, due: 0, settled: true, refunded: true };
    }
    if (isPaymentSettled(paySt)) {
      return { total, paid: total, due: 0, settled: true, refunded: false };
    }
    const paid = Number(order?.paidAmount ?? order?.advancePaid ?? 0) || 0;
    const due = order?.balanceDue !== undefined ? Math.max(0, Number(order.balanceDue) || 0) : Math.max(0, total - paid);
    return { total, paid, due, settled: due <= 0, refunded: false };
  };

  const getGarmentName = (order: any) =>
    isBn
      ? order?.garment?.nameBn || order?.garment?.nameEn || 'পোশাক'
      : order?.garment?.nameEn || 'Garment';

  const openDispatchModal = (order: any, mode: 'dispatch' | 'reassign') => {
    const deliv = order.deliveryAddress || order.pickupAddress;
    const isNationwide =
      order.deliveryMode === 'nationwide_courier' ||
      (deliv?.division &&
        !String(deliv.division).toLowerCase().includes('chattogram') &&
        !String(deliv.division).toLowerCase().includes('chittagong'));

    setDispatchingOrder(order);
    setDispatchModalMode(mode);
    setDeliveryMode(isNationwide ? 'nationwide_courier' : 'local_rider');
    setRiderName(order.assignedRider || riderOptions[0] || '');
    setCourierName(order.courierName || 'Steadfast Courier');
    setCourierTrackingNumber(order.courierTrackingNumber || order.trackingNumber || '');
  };

  const executeMarkDelivered = async (order: any, collectCodFirst = false, dueAmount = 0) => {
    if (!canEditOrders) return;
    setUpdatingOrderId(order.id);
    try {
      if (collectCodFirst && dueAmount > 0) {
        await paymentApi.markCodCollected(order.id, {
          amountCollected: dueAmount,
          notes: 'Collected upon delivery confirmation',
        });
      }
      await adminApi.dispatchDelivery(order.id, 'delivered', order.assignedRider, order.courierTrackingNumber, {
        deliveryMode: order.deliveryMode,
        courierName: order.courierName,
        courierTrackingNumber: order.courierTrackingNumber,
        followUpNote: collectCodFirst
          ? `Collected COD ৳${dueAmount} & delivered to customer`
          : 'Hand-delivered to customer doorstep',
      });
      toast.success(
        collectCodFirst
          ? t(
              `Collected ${formatBDT(dueAmount)} COD & marked ${order.orderNumber} delivered.`,
              `${order.orderNumber}-এর ${formatBDT(dueAmount, { useBanglaNumerals: true })} সিওডি আদায়সহ ডেলিভারি সম্পন্ন হয়েছে।`
            )
          : t(
              `Order ${order.orderNumber} marked delivered.`,
              `অর্ডার ${order.orderNumber} ডেলিভার্ড হিসেবে সম্পন্ন হয়েছে।`
            )
      );
      setCodPromptOrder(null);
      await fetchDelivery();
    } catch (err: any) {
      console.error('Failed to update delivery:', err);
      toast.error(err?.message || t('Failed to mark order as delivered.', 'অর্ডার ডেলিভার্ড হিসেবে আপডেট করা যায়নি।'));
    } finally {
      setUpdatingOrderId(null);
    }
  };

  const handleMarkDelivered = (order: any) => {
    if (!canEditOrders) return;
    const pay = getPaymentAmounts(order);
    if (pay.due > 0) {
      setCodPromptOrder({ order, due: pay.due });
      return;
    }
    setConfirmAction({ type: 'mark_delivered', order });
  };

  const handleCopyTracking = async (tracking: string) => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(tracking);
      }
      toast.success(t(`Copied tracking # ${tracking}`, `ট্র্যাকিং নম্বর কপি হয়েছে: ${tracking}`));
    } catch {
      toast.info(tracking);
    }
  };

  const executeRevertToReady = async (order: any) => {
    if (!canEditOrders) return;
    setUpdatingOrderId(order.id);
    try {
      await adminApi.dispatchDelivery(order.id, 'ready', order.assignedRider, order.courierTrackingNumber, {
        deliveryMode: order.deliveryMode,
        courierName: order.courierName,
        courierTrackingNumber: order.courierTrackingNumber,
        followUpNote: 'Returned to ready dispatch bay',
      });
      toast.success(
        t(
          `Order ${order.orderNumber} returned to Ready queue.`,
          `অর্ডার ${order.orderNumber} পুনরায় প্রস্তুত তালিকায় ফেরানো হয়েছে।`
        )
      );
      setConfirmAction(null);
      await fetchDelivery();
    } catch (err: any) {
      console.error('Failed to revert dispatch:', err);
      toast.error(err?.message || t('Could not revert dispatch status.', 'ডিসপ্যাচ অবস্থা ফেরানো যায়নি।'));
    } finally {
      setUpdatingOrderId(null);
    }
  };

  const executeMarkCodCollected = async (order: any, dueAmount: number) => {
    if (!canEditOrders) return;
    setUpdatingOrderId(order.id);
    try {
      await paymentApi.markCodCollected(order.id, {
        amountCollected: dueAmount,
        notes: 'Collected via Delivery & Dispatch portal',
      });
      toast.success(
        t(
          `Collected ${formatBDT(dueAmount)} COD for ${order.orderNumber}.`,
          `${order.orderNumber}-এর ${formatBDT(dueAmount, { useBanglaNumerals: true })} সিওডি আদায় হয়েছে।`
        )
      );
      setConfirmAction(null);
      await fetchDelivery();
    } catch (err: any) {
      console.error('Failed to mark COD collected:', err);
      toast.error(err?.message || t('Could not record COD payment.', 'সিওডি পেমেন্ট সংরক্ষণ করা যায়নি।'));
    } finally {
      setUpdatingOrderId(null);
    }
  };

  const executeReversePayment = async (order: any, reason?: string) => {
    if (!canEditOrders) return;
    setUpdatingOrderId(order.id);
    try {
      const res = await paymentApi.reversePayment(order.id, reason);
      toast.success(
        t(
          res?.message || `Reversed payment collection for ${order.orderNumber}.`,
          res?.messageBn || `${order.orderNumber}-এর পেমেন্ট আদায় রিভার্স করা হয়েছে।`
        )
      );
      setConfirmAction(null);
      await fetchDelivery();
    } catch (err: any) {
      console.error('Failed to reverse payment:', err);
      toast.error(err?.message || t('Could not reverse payment collection.', 'পেমেন্ট আদায় রিভার্স করা যায়নি।'));
    } finally {
      setUpdatingOrderId(null);
    }
  };

  const handleConfirmDispatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dispatchingOrder || !canEditOrders) return;
    if (deliveryMode === 'local_rider' && !riderName.trim()) {
      toast.error(t('Please enter or select a rider name.', 'অনুগ্রহ করে রাইডারের নাম নির্বাচন বা লিখুন।'));
      return;
    }

    setSubmittingDispatch(true);
    try {
      const resolvedTracking =
        deliveryMode === 'nationwide_courier'
          ? courierTrackingNumber.trim() || `BD-${Date.now().toString().slice(-6)}`
          : undefined;

      await adminApi.dispatchDelivery(
        dispatchingOrder.id,
        'out_for_delivery',
        deliveryMode === 'local_rider' ? riderName.trim() : courierName,
        resolvedTracking,
        {
          deliveryMode,
          courierName: deliveryMode === 'nationwide_courier' ? courierName : '',
          courierTrackingNumber: resolvedTracking || '',
          followUpNote:
            dispatchModalMode === 'reassign'
              ? `Updated dispatch to ${deliveryMode === 'local_rider' ? riderName.trim() : courierName}`
              : undefined,
        }
      );

      toast.success(
        dispatchModalMode === 'reassign'
          ? t(`Updated rider/courier for ${dispatchingOrder.orderNumber}.`, `${dispatchingOrder.orderNumber}-এর রাইডার/কুরিয়ার বদলানো হয়েছে।`)
          : t(
              `Dispatched ${dispatchingOrder.orderNumber} via ${
                deliveryMode === 'local_rider' ? riderName.trim() : courierName
              }.`,
              `${dispatchingOrder.orderNumber} সফলভাবে ডিসপ্যাচ হয়েছে।`
            )
      );
      setDispatchingOrder(null);
      setCourierTrackingNumber('');
      await fetchDelivery();
    } catch (err) {
      console.error('Failed to dispatch order:', err);
      toast.error(t('Failed to dispatch order. Please try again.', 'অর্ডার ডিসপ্যাচ করা যায়নি। আবার চেষ্টা করুন।'));
    } finally {
      setSubmittingDispatch(false);
    }
  };

  const filterOrders = (list: any[]) => {
    const q = searchQuery.trim().toLowerCase();
    return list.filter((order: any) => {
      const resolvedMode =
        order.deliveryMode === 'nationwide_courier' ? 'nationwide_courier' : 'local_rider';
      if (modeFilter !== 'all' && resolvedMode !== modeFilter) return false;

      if (orderTypeFilter === 'ready_made' && !order.isReadyMade) return false;
      if (orderTypeFilter === 'tailoring' && order.isReadyMade) return false;

      if (paymentFilter !== 'all') {
        const pay = getPaymentAmounts(order);
        if (paymentFilter === 'due' && pay.due <= 0) return false;
        if (paymentFilter === 'settled' && pay.due > 0) return false;
      }

      if (!q) return true;
      const deliv = order.deliveryAddress || order.pickupAddress;
      const haystack = [
        order.orderNumber,
        order.customerName,
        order.customerPhone,
        deliv?.fullName,
        deliv?.phone,
        deliv?.area,
        deliv?.division,
        deliv?.streetAddress,
        order.pickupAddress?.area,
        order.pickupAddress?.streetAddress,
        order.courierName,
        order.courierTrackingNumber,
        order.assignedRider,
        order.garment?.nameEn,
        order.garment?.nameBn,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  };

  const enrouteAll = data?.enrouteDelivery || data?.outForDelivery || [];
  const readyAll = data?.readyForDelivery || data?.pendingDelivery || [];
  const deliveredAll = data?.deliveredOrders || data?.deliveredToday || [];

  useEffect(() => {
    if (data) {
      onActiveCountChange?.(readyAll.length + enrouteAll.length);
    }
  }, [data, readyAll.length, enrouteAll.length, onActiveCountChange]);

  const activeDropdownFilterCount =
    (modeFilter !== 'all' ? 1 : 0) +
    (paymentFilter !== 'all' ? 1 : 0) +
    (orderTypeFilter !== 'all' ? 1 : 0);

  const hasActiveFilters = searchQuery.trim() !== '' || activeDropdownFilterCount > 0;

  const resetFilters = () => {
    setSearchQuery('');
    setModeFilter('all');
    setPaymentFilter('all');
    setOrderTypeFilter('all');
  };

  const enroute = useMemo(
    () => filterOrders(enrouteAll),
    [enrouteAll, searchQuery, modeFilter, paymentFilter, orderTypeFilter]
  );
  const ready = useMemo(
    () => filterOrders(readyAll),
    [readyAll, searchQuery, modeFilter, paymentFilter, orderTypeFilter]
  );
  const delivered = useMemo(
    () => filterOrders(deliveredAll),
    [deliveredAll, searchQuery, modeFilter, paymentFilter, orderTypeFilter]
  );

  if (loading && !data) {
    return (
      <div className="p-8 text-center text-xs font-semibold text-[#475569]">
        {t('Loading delivery logistics...', 'ডেলিভারি তালিকা লোড হচ্ছে...')}
      </div>
    );
  }

  const showReady = mobileTab === 'all' || mobileTab === 'ready';
  const showEnroute = mobileTab === 'all' || mobileTab === 'enroute';
  const showDelivered = mobileTab === 'all' || mobileTab === 'delivered';

  const renderPaymentBar = (order: any, allowCodCollect = false) => {
    const pay = getPaymentAmounts(order);
    const isBusy = updatingOrderId === order.id;
    const stageAllowsCod = allowCodCollect && canCollectCodAtStage(order.currentStage || order.status);

    return (
      <div className="p-2.5 bg-[#FCFBF8] rounded-xl border border-[#DCE0E6] flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="space-y-0.5">
          <div className="font-mono tabular-nums font-bold text-[#0F172A]">
            {t('Total', 'মোট')}: {fmtMoney(pay.total)}
          </div>
          {pay.refunded ? (
            <div className="text-[11px] font-semibold text-[#475569]">{t('Refunded', 'রিফান্ড সম্পন্ন')}</div>
          ) : pay.due > 0 ? (
            <div className="text-[11px] font-semibold text-amber-800 font-mono tabular-nums">
              {t('Due (COD)', 'বকেয়া (COD)')}: {fmtMoney(pay.due)}
              {pay.paid > 0 ? ` (${t('Paid', 'জমা')}: ${fmtMoney(pay.paid)})` : ''}
            </div>
          ) : (
            <div className="text-[11px] font-semibold text-emerald-700">
              {t('Paid in full', 'সম্পূর্ণ পরিশোধিত')}
            </div>
          )}
        </div>

        {pay.due > 0 && canEditOrders && stageAllowsCod && (
          <button
            type="button"
            disabled={isBusy}
            onClick={() => setConfirmAction({ type: 'collect_cod', order, amount: pay.due })}
            className="min-h-[44px] px-3 py-2 bg-[#EFECE6] hover:bg-[#E4E1DA] border border-[#C5CBD4] text-[#0F172A] rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors shrink-0"
          >
            <CreditCard className="w-3.5 h-3.5 text-emerald-700" />
            <span>{t('Collect COD', 'সিওডি আদায়')}</span>
          </button>
        )}

        {!pay.refunded && pay.paid > 0 && canEditOrders && (
          <button
            type="button"
            disabled={isBusy}
            onClick={() => setConfirmAction({ type: 'reverse_payment', order, amount: pay.paid })}
            className="min-h-[40px] px-2.5 py-1.5 bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 rounded-xl text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 transition-colors shrink-0"
          >
            <RotateCcw className="w-3 h-3" />
            <span>{t('Reverse collection', 'আদায় রিভার্স')}</span>
          </button>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      {!embedded ? (
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold font-serif-title text-[#0F172A] flex items-center gap-2">
              <PackageCheck className="w-5 h-5 text-[#1E293B]" />
              <span>{t('Local Rider & Nationwide Courier Dispatch', 'লোকাল রাইডার ও নেশনওয়াইড কুরিয়ার ডিসপ্যাচ')}</span>
            </h1>
            <p className="text-xs text-[#475569] mt-1 tabular-nums">
              {t(
                `Dispatch local ${serviceRadiusKm.toFixed(1)} km (${shopArea}) orders via riders and nationwide orders via courier.`,
                `${shopArea} (${fmtNum(serviceRadiusKm.toFixed(1))} কি.মি.) এলাকার অর্ডার রাইডারদের মাধ্যমে এবং সারাদেশের অর্ডার কুরিয়ারে ডিসপ্যাচ করুন।`
              )}
            </p>
          </div>

          <button
            type="button"
            onClick={fetchDelivery}
            className="min-h-[42px] px-3.5 py-2 bg-[#FCFBF8] hover:bg-[#EFECE6] text-[#0F172A] rounded-xl border border-[#C5CBD4] cursor-pointer flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{t('Refresh', 'রিফ্রেশ')}</span>
          </button>
        </div>
      ) : (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <p className="text-xs text-[#475569] font-medium tabular-nums">
            {t(
              `Dispatch local ${serviceRadiusKm.toFixed(1)} km (${shopArea}) orders via Atelier riders and nationwide orders via courier.`,
              `${shopArea} (${fmtNum(serviceRadiusKm.toFixed(1))} কি.মি.) এলাকার অর্ডার রাইডারদের মাধ্যমে এবং সারাদেশের অর্ডার কুরিয়ার ট্র্যাকিংসহ ডিসপ্যাচ করুন।`
            )}
          </p>
          <button
            type="button"
            onClick={fetchDelivery}
            className="min-h-[42px] px-3.5 py-2 bg-[#FCFBF8] hover:bg-[#EFECE6] text-[#0F172A] rounded-xl border border-[#C5CBD4] cursor-pointer flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap shrink-0 self-start sm:self-auto transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{t('Refresh', 'রিফ্রেশ')}</span>
          </button>
        </div>
      )}

      {/* Search, Smart Collapsible Filters & Counters Bar */}
      <div className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#475569] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t(
                'Search order #, customer, phone, area, rider, tracking #...',
                'অর্ডার #, নাম, ফোন, এলাকা, রাইডার বা ট্র্যাকিং নম্বর খুঁজুন...'
              )}
              className="w-full min-h-[44px] pl-10 pr-9 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs sm:text-sm text-[#0F172A] focus:outline-none focus:border-[#1E293B]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label={t('Clear search', 'সার্চ মুছুন')}
                className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center rounded-lg text-[#475569] hover:bg-[#EFECE6] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setMobileFiltersOpen((prev) => !prev)}
            className="md:hidden min-h-[44px] px-3.5 py-2 bg-[#EFECE6] border border-[#C5CBD4] text-[#0F172A] rounded-xl text-xs font-semibold flex items-center justify-between gap-2 cursor-pointer"
          >
            <span className="flex items-center gap-1.5">
              <SlidersHorizontal className="w-3.5 h-3.5 text-[#1E293B]" />
              <span>
                {mobileFiltersOpen
                  ? t('Hide Filters', 'ফিল্টার লুকান')
                  : t('Filters (Mode / COD / Type)', 'ফিল্টার (মাধ্যম / বকেয়া / ধরন)')}
              </span>
              {activeDropdownFilterCount > 0 && (
                <span className="px-1.5 py-0.5 bg-[#1E293B] text-[#FCFBF8] rounded text-[11px] font-mono">
                  {fmtNum(activeDropdownFilterCount)}
                </span>
              )}
            </span>
            {mobileFiltersOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
        </div>

        <div className={`${mobileFiltersOpen ? 'grid' : 'hidden'} md:grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs`}>
          <select
            value={modeFilter}
            onChange={(e) => setModeFilter(e.target.value as DeliveryModeFilter)}
            className="min-h-[44px] px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-[#0F172A] font-semibold cursor-pointer focus:outline-none focus:border-[#1E293B]"
          >
            <option value="all">{t('All Dispatch Modes', 'সব ডেলিভারি মাধ্যম')}</option>
            <option value="local_rider">{t('Local Rider Only', 'শুধু লোকাল রাইডার')}</option>
            <option value="nationwide_courier">{t('Nationwide Courier Only', 'শুধু কুরিয়ার')}</option>
          </select>

          <select
            value={paymentFilter}
            onChange={(e) => setPaymentFilter(e.target.value as PaymentFilter)}
            className="min-h-[44px] px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-[#0F172A] font-semibold cursor-pointer focus:outline-none focus:border-[#1E293B]"
          >
            <option value="all">{t('All Payment Statuses', 'সব পেমেন্ট অবস্থা')}</option>
            <option value="due">{t('COD Due Only', 'শুধু বকেয়া (COD)')}</option>
            <option value="settled">{t('Paid / Settled Only', 'শুধু পরিশোধিত')}</option>
          </select>

          <select
            value={orderTypeFilter}
            onChange={(e) => setOrderTypeFilter(e.target.value as OrderTypeFilter)}
            className="min-h-[44px] px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-[#0F172A] font-semibold cursor-pointer focus:outline-none focus:border-[#1E293B]"
          >
            <option value="all">{t('All Order Types', 'সব ধরনের অর্ডার')}</option>
            <option value="tailoring">{t('Custom Tailoring', 'কাস্টম সেলাই')}</option>
            <option value="ready_made">{t('Ready-Made Store', 'রেডিমেড পোশাক')}</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#DCE0E6]">
          <div className="flex flex-wrap items-center gap-3 text-xs text-[#475569] font-mono tabular-nums">
            <span>
              {t('Ready:', 'প্রস্তুত:')} <strong className="text-[#0F172A]">{fmtNum(ready.length)}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {t('Out:', 'পথে:')} <strong className="text-emerald-700">{fmtNum(enroute.length)}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {t('Delivered:', 'সম্পন্ন:')} <strong className="text-[#0F172A]">{fmtNum(delivered.length)}</strong>
            </span>
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#EFECE6] hover:bg-[#E4E1DA] text-[#0F172A] text-xs font-semibold border border-[#C5CBD4] flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{t('Reset Filters', 'ফিল্টার রিসেট')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Mobile Stage Tabs (< lg) */}
      <div className="lg:hidden flex items-center gap-1.5 overflow-x-auto no-scrollbar bg-[#FCFBF8] p-1.5 rounded-2xl border border-[#DCE0E6] text-xs">
        {[
          {
            id: 'all',
            label: `${t('All', 'সব')} (${fmtNum(ready.length + enroute.length + delivered.length)})`
          },
          { id: 'ready', label: `${t('Ready', 'প্রস্তুত')} (${fmtNum(ready.length)})` },
          { id: 'enroute', label: `${t('En Route', 'পথে')} (${fmtNum(enroute.length)})` },
          { id: 'delivered', label: `${t('Delivered', 'সম্পন্ন')} (${fmtNum(delivered.length)})` },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setMobileTab(tab.id as MobileDeliveryTab)}
            className={`min-h-[44px] px-3.5 py-2 rounded-xl font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              mobileTab === tab.id ? 'bg-[#1E293B] text-[#FCFBF8]' : 'text-[#334155] hover:bg-[#EFECE6]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* 3 Delivery Columns (Workflow Order: Ready -> Out for Delivery -> Completed) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-5">
        {/* Column 1: Ready for Dispatch */}
        <div
          className={`${showReady ? 'block' : 'hidden lg:block'} bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-4 sm:p-5 space-y-4`}
        >
          <div className="flex items-center justify-between border-b border-[#DCE0E6] pb-3">
            <h2 className="text-sm font-bold text-[#0F172A]">{t('1. Ready for Dispatch', '১. ডেলিভারি প্রস্তুত')}</h2>
            <span className="px-2.5 py-0.5 rounded-lg text-xs font-mono font-bold bg-[#EFECE6] text-[#0F172A] border border-[#DCE0E6] tabular-nums">
              {fmtNum(ready.length)}
            </span>
          </div>

          <div className="space-y-3">
            {ready.length === 0 ? (
              <p className="text-xs text-[#475569] text-center py-6">
                {searchQuery.trim()
                  ? t('No ready orders match your search.', 'সার্চের সাথে কোনো প্রস্তুত অর্ডার মেলেনি।')
                  : t('No garments waiting in dispatch bay.', 'কোনো পোশাক ডেলিভারি প্রস্তুত তালিকায় নেই।')}
              </p>
            ) : (
              ready.map((order: any) => {
                const deliv = order.deliveryAddress || order.pickupAddress;
                const phone = deliv?.phone || order.customerPhone;
                return (
                  <div key={order.id} className="p-3.5 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6] space-y-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2 font-mono font-bold tabular-nums">
                      <span className="text-[#1E293B]">{order.orderNumber}</span>
                      <span className="text-[11px] font-sans font-semibold text-[#475569]">
                        {order.isReadyMade ? t('Ready-Made', 'রেডিমেড') : t('Tailoring', 'কাস্টম সেলাই')}
                      </span>
                    </div>

                    <div>
                      <p className="text-sm font-bold text-[#0F172A]">
                        {deliv?.fullName || order.customerName}
                        {order.deliverySameAsPickup === false && (
                          <span className="ml-1.5 text-[11px] font-semibold text-[#334155]">
                            · {t('Separate Delivery', 'আলাদা ঠিকানা')}
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-[#475569] font-medium mt-0.5 truncate">
                        {getGarmentName(order)}
                      </p>
                    </div>

                    <p className="text-[11px] text-[#334155] flex items-start gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-[#475569] shrink-0 mt-0.5" />
                      <span>
                        {deliv?.formattedAddress ||
                          [deliv?.streetAddress, deliv?.area, deliv?.division].filter(Boolean).join(', ')}
                      </span>
                    </p>

                    {phone && (
                      <div className="flex items-center gap-1.5 text-[11px]">
                        <Phone className="w-3.5 h-3.5 text-[#475569] shrink-0" />
                        <a href={`tel:${phone}`} className="font-mono font-semibold text-[#0F172A] hover:underline tabular-nums">
                          {phone}
                        </a>
                      </div>
                    )}

                    {renderPaymentBar(order, false)}

                    <div className="flex flex-wrap items-center gap-2">
                      {phone && (
                        <a
                          href={`tel:${phone}`}
                          className="min-h-[44px] inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#C5CBD4] bg-[#FCFBF8] hover:bg-[#EFECE6] text-[#0F172A] text-xs font-semibold transition-colors"
                        >
                          <Phone className="w-3.5 h-3.5 text-emerald-700" />
                          <span>{t('Call', 'কল')}</span>
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => setRouteModalOrder(order)}
                        className="min-h-[44px] inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#C5CBD4] bg-[#FCFBF8] hover:bg-[#EFECE6] text-[#0F172A] text-xs font-semibold cursor-pointer transition-colors"
                      >
                        <MapIcon className="w-3.5 h-3.5 text-[#1E293B]" />
                        <span>{t('Route Map', 'রুট ম্যাপ')}</span>
                      </button>
                      <a
                        href={buildGoogleMapsNavigationUrl({
                          lat: deliv?.customerLat,
                          lng: deliv?.customerLng,
                          address: deliv?.formattedAddress || [deliv?.streetAddress, deliv?.area, deliv?.division].filter(Boolean).join(', '),
                        })}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[44px] inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#EFECE6] hover:bg-[#E4E1DA] border border-[#C5CBD4] text-[#0F172A] text-xs font-semibold transition-colors"
                      >
                        <Navigation className="w-3.5 h-3.5" />
                        <span>{t('Navigate', 'নেভিগেট')}</span>
                      </a>
                    </div>

                    {canEditOrders && (
                      <button
                        type="button"
                        onClick={() => openDispatchModal(order, 'dispatch')}
                        className="w-full min-h-[44px] py-2 px-3 bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <Truck className="w-3.5 h-3.5" />
                        <span>{t('Assign Rider / Courier & Dispatch', 'রাইডার / কুরিয়ার ডিসপ্যাচ')}</span>
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Column 2: Out for Delivery */}
        <div
          className={`${showEnroute ? 'block' : 'hidden lg:block'} bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-4 sm:p-5 space-y-4`}
        >
          <div className="flex items-center justify-between border-b border-[#DCE0E6] pb-3">
            <h2 className="text-sm font-bold text-[#0F172A]">{t('2. Out for Delivery', '২. ডেলিভারিতে চলমান')}</h2>
            <span className="px-2.5 py-0.5 rounded-lg text-xs font-mono font-bold bg-emerald-50 text-emerald-800 border border-emerald-200 tabular-nums">
              {fmtNum(enroute.length)}
            </span>
          </div>

          <div className="space-y-3">
            {enroute.length === 0 ? (
              <p className="text-xs text-[#475569] text-center py-6">
                {searchQuery.trim()
                  ? t('No active dispatches match your search.', 'সার্চের সাথে কোনো ডিসপ্যাচ মেলেনি।')
                  : t('No parcels currently on the road.', 'কোনো পার্সেল বর্তমানে ডেলিভারিতে নেই।')}
              </p>
            ) : (
              enroute.map((order: any) => {
                const isBusy = updatingOrderId === order.id;
                const deliv = order.deliveryAddress || order.pickupAddress;
                const phone = deliv?.phone || order.customerPhone;
                return (
                  <div key={order.id} className="p-3.5 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6] space-y-2.5 text-xs">
                    <div className="flex items-center justify-between font-mono tabular-nums">
                      <span className="text-xs font-bold text-[#1E293B]">{order.orderNumber}</span>
                      <span className="text-[11px] font-sans font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md">
                        {t('On the Way', 'পথে আছে')}
                      </span>
                    </div>

                    <div>
                      <p className="text-sm font-bold text-[#0F172A]">
                        {deliv?.fullName || order.customerName}
                        {order.deliverySameAsPickup === false && (
                          <span className="ml-1.5 text-[11px] font-semibold text-[#334155]">
                            · {t('Separate Delivery', 'আলাদা ঠিকানা')}
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-[#475569] font-medium mt-0.5 truncate">
                        {getGarmentName(order)}
                      </p>
                    </div>

                    <p className="text-[11px] text-[#334155] flex items-start gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-[#475569] shrink-0 mt-0.5" />
                      <span>
                        {deliv?.formattedAddress ||
                          [deliv?.streetAddress, deliv?.area, deliv?.division].filter(Boolean).join(', ')}
                      </span>
                    </p>

                    {phone && (
                      <div className="flex items-center gap-1.5 text-[11px]">
                        <Phone className="w-3.5 h-3.5 text-[#475569] shrink-0" />
                        <a href={`tel:${phone}`} className="font-mono font-semibold text-[#0F172A] hover:underline tabular-nums">
                          {phone}
                        </a>
                      </div>
                    )}

                    {(() => {
                      const rs = order.deliveryRouteSummary || deliv?.routeSummary;
                      if (!rs || !Number.isFinite(Number(rs.distanceKm))) return null;
                      return (
                        <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#FCFBF8] border border-[#DCE0E6] text-[11px] font-semibold text-[#334155] tabular-nums">
                          <RouteIcon className="w-3 h-3 text-[#1E293B]" />
                          <span>
                            {fmtNum(Number(rs.distanceKm).toFixed(1))} km
                            {Number.isFinite(Number(rs.durationMinutes))
                              ? ` · ~${formatRouteDuration(Number(rs.durationMinutes))}`
                              : ''}
                          </span>
                        </div>
                      );
                    })()}

                    {renderPaymentBar(order, true)}

                    <div className="flex flex-wrap items-center gap-2">
                      {phone && (
                        <a
                          href={`tel:${phone}`}
                          className="min-h-[44px] inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#C5CBD4] bg-[#FCFBF8] hover:bg-[#EFECE6] text-[#0F172A] text-xs font-semibold transition-colors"
                        >
                          <Phone className="w-3.5 h-3.5 text-emerald-700" />
                          <span>{t('Call', 'কল')}</span>
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => setRouteModalOrder(order)}
                        className="min-h-[44px] inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#C5CBD4] bg-[#FCFBF8] hover:bg-[#EFECE6] text-[#0F172A] text-xs font-semibold cursor-pointer transition-colors"
                      >
                        <MapIcon className="w-3.5 h-3.5 text-[#1E293B]" />
                        <span>{t('Route Map', 'রুট ম্যাপ')}</span>
                      </button>
                      <a
                        href={buildGoogleMapsNavigationUrl({
                          lat: deliv?.customerLat,
                          lng: deliv?.customerLng,
                          address: deliv?.formattedAddress || [deliv?.streetAddress, deliv?.area, deliv?.division].filter(Boolean).join(', '),
                        })}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[44px] inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#EFECE6] hover:bg-[#E4E1DA] border border-[#C5CBD4] text-[#0F172A] text-xs font-semibold transition-colors"
                      >
                        <Navigation className="w-3.5 h-3.5" />
                        <span>{t('Navigate', 'নেভিগেট')}</span>
                      </a>
                    </div>

                    <div className="pt-2 border-t border-[#DCE0E6] space-y-2.5">
                      <div className="flex items-center justify-between gap-2 text-[11px] text-[#334155]">
                        <div className="min-w-0 flex flex-wrap items-center gap-1">
                          <span className="truncate">
                            {order.deliveryMode === 'nationwide_courier'
                              ? t('Courier:', 'কুরিয়ার:')
                              : t('Rider:', 'রাইডার:')}{' '}
                            <strong className="text-[#0F172A] font-bold">
                              {order.courierName || order.assignedRider || t('Unassigned', 'নির্ধারিত নয়')}
                            </strong>
                          </span>
                          {order.courierTrackingNumber ? (
                            <button
                              type="button"
                              onClick={() => handleCopyTracking(order.courierTrackingNumber)}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#FCFBF8] hover:bg-[#EFECE6] border border-[#DCE0E6] font-mono text-[#0F172A] cursor-pointer"
                              title={t('Copy tracking number', 'ট্র্যাকিং নম্বর কপি করুন')}
                            >
                              <span>#{order.courierTrackingNumber}</span>
                              <Copy className="w-3 h-3 text-[#475569]" />
                            </button>
                          ) : null}
                        </div>

                        {canEditOrders && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => openDispatchModal(order, 'reassign')}
                            className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#FCFBF8] hover:bg-[#EFECE6] border border-[#C5CBD4] text-[#0F172A] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0 transition-colors"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>{t('Change', 'বদলান')}</span>
                          </button>
                        )}
                      </div>

                      {canEditOrders && (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setConfirmAction({ type: 'revert_ready', order })}
                            className="min-h-[44px] px-3 py-2 bg-[#EFECE6] hover:bg-[#E4E1DA] border border-[#C5CBD4] text-[#0F172A] rounded-xl text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50 shrink-0 transition-colors"
                            title={t('Return to ready queue', 'প্রস্তুত তালিকায় ফেরান')}
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>{t('Back', 'প্রস্তুতে ফেরত')}</span>
                          </button>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleMarkDelivered(order)}
                            className="min-h-[44px] flex-1 px-3 py-2 bg-[#1E293B] hover:bg-[#0F172A] disabled:opacity-50 text-[#FCFBF8] rounded-xl text-xs font-semibold cursor-pointer flex items-center justify-center gap-1.5 transition-colors"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>{isBusy ? t('Updating...', 'আপডেট হচ্ছে...') : t('Mark Delivered', 'ডেলিভার্ড ✓')}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Column 3: Completed Deliveries */}
        <div
          className={`${showDelivered ? 'block' : 'hidden lg:block'} bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-4 sm:p-5 space-y-4`}
        >
          <div className="flex items-center justify-between border-b border-[#DCE0E6] pb-3">
            <h2 className="text-sm font-bold text-[#0F172A]">{t('3. Completed Deliveries', '৩. সম্পন্ন ডেলিভারি')}</h2>
            <span className="px-2.5 py-0.5 rounded-lg text-xs font-mono font-bold bg-[#EFECE6] text-[#0F172A] border border-[#DCE0E6] tabular-nums">
              {fmtNum(delivered.length)}
            </span>
          </div>

          <div className="space-y-3">
            {delivered.length === 0 ? (
              <p className="text-xs text-[#475569] text-center py-6">
                {searchQuery.trim()
                  ? t('No completed deliveries match your search.', 'সার্চের সাথে কোনো সম্পন্ন ডেলিভারি মেলেনি।')
                  : t('No completed deliveries recorded yet.', 'এখনও কোনো সম্পন্ন ডেলিভারি নেই।')}
              </p>
            ) : (
              delivered.map((order: any) => {
                const pay = getPaymentAmounts(order);
                const phone = (order.deliveryAddress || order.pickupAddress)?.phone || order.customerPhone;
                const isBusy = updatingOrderId === order.id;

                return (
                  <div key={order.id} className="p-3.5 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6] text-xs space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[#1E293B] font-bold tabular-nums">{order.orderNumber}</span>
                      <span className="text-[11px] text-emerald-700 font-bold flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                        {t('Delivered', 'ডেলিভার্ড')}
                      </span>
                    </div>

                    <div>
                      <p className="text-[#0F172A] font-bold text-sm">{order.customerName}</p>
                      <p className="text-[11px] text-[#475569] font-medium truncate">{getGarmentName(order)}</p>
                    </div>

                    {phone && (
                      <div className="flex items-center gap-1.5 text-[11px]">
                        <Phone className="w-3 h-3 text-[#475569]" />
                        <a href={`tel:${phone}`} className="font-mono font-semibold text-[#0F172A] hover:underline tabular-nums">
                          {phone}
                        </a>
                      </div>
                    )}

                    {(order.courierName || order.assignedRider || order.courierTrackingNumber) && (
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#334155]">
                        <span>
                          {order.deliveryMode === 'nationwide_courier'
                            ? t('Courier:', 'কুরিয়ার:')
                            : t('Rider:', 'রাইডার:')}{' '}
                          <strong className="text-[#0F172A] font-semibold">
                            {order.courierName || order.assignedRider || '-'}
                          </strong>
                        </span>
                        {order.courierTrackingNumber && (
                          <button
                            type="button"
                            onClick={() => handleCopyTracking(order.courierTrackingNumber)}
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#FCFBF8] hover:bg-[#EFECE6] border border-[#DCE0E6] font-mono text-[#0F172A] cursor-pointer"
                            title={t('Copy tracking number', 'ট্র্যাকিং নম্বর কপি করুন')}
                          >
                            <span>#{order.courierTrackingNumber}</span>
                            <Copy className="w-3 h-3 text-[#475569]" />
                          </button>
                        )}
                      </div>
                    )}

                    <div className="pt-2 border-t border-[#DCE0E6] space-y-2">
                      <div className="flex items-center justify-between gap-2 font-mono tabular-nums">
                        <span className="font-bold text-[#0F172A]">{fmtMoney(pay.total)}</span>
                        <span className={`text-[11px] font-sans font-semibold ${pay.due > 0 ? 'text-amber-800' : 'text-emerald-700'}`}>
                          {pay.due > 0
                            ? `${t('Due', 'বকেয়া')}: ${fmtMoney(pay.due)}`
                            : t('Settled', 'পরিশোধিত')}
                        </span>
                      </div>

                      {canEditOrders && !pay.refunded && pay.paid > 0 && (
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setConfirmAction({ type: 'reverse_payment', order, amount: pay.paid })}
                            className="min-h-[40px] flex-1 px-3 py-2 bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>{t('Reverse collection', 'আদায় রিভার্স')}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Dispatch / Reassign Rider Modal */}
      {dispatchingOrder && (
        <ModalShell
          onClose={() => !submittingDispatch && setDispatchingOrder(null)}
          onSubmit={handleConfirmDispatch}
          maxWidthClass="max-w-md"
          panelClassName="bg-[#FCFBF8] border-[#DCE0E6] text-[#0F172A]"
          headerClassName="bg-[#FCFBF8] border-[#DCE0E6]"
          footerClassName="bg-[#F6F4EF] border-[#DCE0E6]"
          title={`${
            dispatchModalMode === 'reassign'
              ? t('Update Rider / Courier:', 'রাইডার / কুরিয়ার বদল:')
              : t('Dispatch Order:', 'অর্ডার ডিসপ্যাচ:')
          } ${dispatchingOrder.orderNumber}`}
          bodyClassName="p-5 space-y-4 text-xs"
          footer={
            <div className="flex justify-end gap-2 text-xs">
              <button
                type="button"
                disabled={submittingDispatch}
                onClick={() => setDispatchingOrder(null)}
                className="min-h-[42px] px-4 py-2 bg-[#FCFBF8] hover:bg-[#EFECE6] border border-[#C5CBD4] text-[#0F172A] rounded-xl font-semibold cursor-pointer disabled:opacity-50"
              >
                {t('Cancel', 'বাতিল')}
              </button>
              <button
                type="submit"
                disabled={submittingDispatch}
                className="min-h-[42px] px-4 py-2 bg-[#1E293B] hover:bg-[#0F172A] disabled:opacity-50 text-[#FCFBF8] rounded-xl font-bold cursor-pointer"
              >
                {submittingDispatch
                  ? t('Saving...', 'সংরক্ষণ হচ্ছে...')
                  : dispatchModalMode === 'reassign'
                  ? t('Save Changes', 'পরিবর্তন সংরক্ষণ')
                  : t('Confirm Dispatch', 'ডিসপ্যাচ নিশ্চিত করুন')}
              </button>
            </div>
          }
        >
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setDeliveryMode('local_rider')}
              className={`min-h-[44px] p-2.5 rounded-xl border font-bold cursor-pointer flex items-center justify-center gap-1.5 transition-colors ${
                deliveryMode === 'local_rider'
                  ? 'border-[#1E293B] bg-[#EFECE6] text-[#0F172A]'
                  : 'border-[#DCE0E6] bg-[#FCFBF8] text-[#475569] hover:bg-[#F6F4EF]'
              }`}
            >
              <Bike className="w-3.5 h-3.5 shrink-0" />
              <span className="tabular-nums">
                {t(`Local Rider (${serviceRadiusKm.toFixed(1)}km)`, `লোকাল রাইডার (${fmtNum(serviceRadiusKm.toFixed(1))} কি.মি.)`)}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setDeliveryMode('nationwide_courier')}
              className={`min-h-[44px] p-2.5 rounded-xl border font-bold cursor-pointer flex items-center justify-center gap-1.5 transition-colors ${
                deliveryMode === 'nationwide_courier'
                  ? 'border-[#1E293B] bg-[#EFECE6] text-[#0F172A]'
                  : 'border-[#DCE0E6] bg-[#FCFBF8] text-[#475569] hover:bg-[#F6F4EF]'
              }`}
            >
              <Truck className="w-3.5 h-3.5 shrink-0" />
              <span>{t('Nationwide Courier', 'নেশনওয়াইড কুরিয়ার')}</span>
            </button>
          </div>

          {deliveryMode === 'local_rider' ? (
            <div className="space-y-2.5">
              <label className="block font-semibold text-[#334155]">
                {t(`Assign Local Rider (${shopArea}):`, `লোকাল রাইডার নির্ধারণ করুন (${shopArea}):`)}
              </label>
              {riderOptions.length > 0 && (
                <select
                  value={riderOptions.includes(riderName) ? riderName : ''}
                  onChange={(e) => setRiderName(e.target.value)}
                  className="w-full min-h-[44px] p-2.5 rounded-xl border border-[#C5CBD4] bg-[#F6F4EF] font-semibold text-[#0F172A]"
                >
                  <option value="">{t('-- Select from Rider Roster --', '-- রাইডার তালিকা থেকে বাছাই করুন --')}</option>
                  {riderOptions.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              )}
              <input
                type="text"
                required
                value={riderName}
                onChange={(e) => setRiderName(e.target.value)}
                placeholder={t('Enter assigned rider name', 'রাইডারের নাম লিখুন')}
                className="w-full min-h-[44px] p-2.5 rounded-xl border border-[#C5CBD4] bg-[#F6F4EF] font-semibold text-[#0F172A]"
              />
            </div>
          ) : (
            <div className="space-y-3">
              <div>
                <label className="block font-semibold text-[#334155] mb-1">
                  {t('Courier Partner:', 'কুরিয়ার পার্টনার:')}
                </label>
                <select
                  value={courierName}
                  onChange={(e) => setCourierName(e.target.value)}
                  className="w-full min-h-[44px] p-2.5 rounded-xl border border-[#C5CBD4] bg-[#F6F4EF] font-semibold text-[#0F172A]"
                >
                  <option value="Steadfast Courier">Steadfast Courier</option>
                  <option value="Pathao Courier">Pathao Courier</option>
                  <option value="RedX Logistics">RedX Logistics</option>
                  <option value="Sundarban Courier Service">Sundarban Courier Service</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-[#334155] mb-1">
                  {t('Consignment / Tracking Number:', 'কনসাইনমেন্ট / ট্র্যাকিং নম্বর:')}
                </label>
                <input
                  type="text"
                  value={courierTrackingNumber}
                  onChange={(e) => setCourierTrackingNumber(e.target.value)}
                  placeholder="e.g. SF-CTG-984120"
                  className="w-full min-h-[44px] p-2.5 rounded-xl border border-[#C5CBD4] bg-[#F6F4EF] font-mono text-[#0F172A]"
                />
              </div>
            </div>
          )}
        </ModalShell>
      )}

      {/* Interactive Delivery Route Map Modal */}
      {routeModalOrder && (
        <ModalShell
          onClose={() => setRouteModalOrder(null)}
          maxWidthClass="max-w-2xl"
          panelClassName="bg-[#FCFBF8] border-[#DCE0E6] text-[#0F172A]"
          headerClassName="bg-[#FCFBF8] border-[#DCE0E6]"
          title={`${t('Delivery Route:', 'ডেলিভারি রুট:')} ${routeModalOrder.orderNumber} · ${routeModalOrder.customerName}`}
          bodyClassName="p-4 space-y-3"
        >
          {(() => {
            const pickupSrc = routeModalOrder.pickupAddress;
            const deliverySrc = routeModalOrder.deliveryAddress || routeModalOrder.pickupAddress;
            return (
              <OrderRouteMap
                workshop={{
                  lat: data?.shopLocation?.lat ?? shopSettings?.shopLat,
                  lng: data?.shopLocation?.lng ?? shopSettings?.shopLng,
                  radiusKm: data?.shopLocation?.radiusKm ?? shopSettings?.pickupServiceRadiusKm,
                  name: data?.shopLocation?.name ?? shopSettings?.shopName,
                }}
                pickup={
                  pickupSrc
                    ? {
                        lat: pickupSrc.customerLat,
                        lng: pickupSrc.customerLng,
                        label: pickupSrc.fullName || routeModalOrder.customerName,
                        formattedAddress:
                          pickupSrc.formattedAddress ||
                          [pickupSrc.streetAddress, pickupSrc.area, pickupSrc.division].filter(Boolean).join(', '),
                        streetAddress: pickupSrc.streetAddress,
                        routeSummary: routeModalOrder.pickupRouteSummary || pickupSrc.routeSummary,
                      }
                    : undefined
                }
                delivery={
                  deliverySrc
                    ? {
                        lat: deliverySrc.customerLat,
                        lng: deliverySrc.customerLng,
                        label: deliverySrc.fullName || routeModalOrder.customerName,
                        formattedAddress:
                          deliverySrc.formattedAddress ||
                          [deliverySrc.streetAddress, deliverySrc.area, deliverySrc.division].filter(Boolean).join(', '),
                        streetAddress: deliverySrc.streetAddress,
                        routeSummary: routeModalOrder.deliveryRouteSummary || deliverySrc.routeSummary,
                      }
                    : undefined
                }
                defaultLeg="delivery"
                heightClass="h-[300px]"
              />
            );
          })()}
        </ModalShell>
      )}

      {/* Unpaid COD Delivery Guard Confirmation Modal */}
      {codPromptOrder && (
        <ModalShell
          onClose={() => updatingOrderId === null && setCodPromptOrder(null)}
          maxWidthClass="max-w-md"
          panelClassName="bg-[#FCFBF8] border-[#DCE0E6] text-[#0F172A]"
          headerClassName="bg-[#FCFBF8] border-[#DCE0E6]"
          footerClassName="bg-[#F6F4EF] border-[#DCE0E6]"
          title={t('Unpaid COD Balance Detected', 'বকেয়া সিওডি (COD) টাকা বাকি আছে')}
          bodyClassName="p-5 space-y-3 text-xs"
          footer={
            <div className="flex flex-col sm:flex-row justify-end gap-2 text-xs">
              <button
                type="button"
                disabled={updatingOrderId !== null}
                onClick={() => setCodPromptOrder(null)}
                className="min-h-[44px] px-4 py-2 bg-[#FCFBF8] hover:bg-[#EFECE6] border border-[#C5CBD4] text-[#0F172A] rounded-xl font-semibold cursor-pointer disabled:opacity-50"
              >
                {t('Cancel', 'বাতিল')}
              </button>
              <button
                type="button"
                disabled={updatingOrderId !== null}
                onClick={() => executeMarkDelivered(codPromptOrder.order, false, 0)}
                className="min-h-[44px] px-4 py-2 bg-[#EFECE6] hover:bg-[#E4E1DA] border border-[#C5CBD4] text-[#0F172A] rounded-xl font-semibold cursor-pointer disabled:opacity-50"
              >
                {t('Deliver with Due', 'বকেয়া রেখেই ডেলিভার্ড')}
              </button>
              <button
                type="button"
                disabled={updatingOrderId !== null}
                onClick={() => executeMarkDelivered(codPromptOrder.order, true, codPromptOrder.due)}
                className="min-h-[44px] px-4 py-2 bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] rounded-xl font-bold cursor-pointer disabled:opacity-50 inline-flex items-center justify-center gap-1.5"
              >
                <CreditCard className="w-3.5 h-3.5" />
                <span>
                  {t(
                    `Collect ${formatBDT(codPromptOrder.due)} & Deliver`,
                    `${fmtMoney(codPromptOrder.due)} আদায় ও ডেলিভার্ড`
                  )}
                </span>
              </button>
            </div>
          }
        >
          <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 flex items-start gap-2.5 text-amber-950">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-bold text-sm">
                {codPromptOrder.order.orderNumber} · {codPromptOrder.order.customerName}
              </p>
              <p className="leading-relaxed">
                {t(
                  `This order still has ${formatBDT(codPromptOrder.due)} due on delivery. Did the rider or courier collect the cash?`,
                  `এই অর্ডারে এখনও ${fmtMoney(codPromptOrder.due)} বকেয়া রয়েছে। রাইডার বা কুরিয়ার কি নগদ টাকা সংগ্রহ করেছেন?`
                )}
              </p>
            </div>
          </div>
        </ModalShell>
      )}

      {/* Shared Confirmation Dialog for Collect COD, Reverse Collection, Mark Delivered & Revert */}
      <AdminActionConfirmModal
        open={Boolean(confirmAction)}
        loading={Boolean(confirmAction && updatingOrderId === confirmAction.order.id)}
        orderNumber={confirmAction?.order?.orderNumber}
        tone={
          confirmAction?.type === 'reverse_payment'
            ? 'warning'
            : 'primary'
        }
        title={
          confirmAction?.type === 'collect_cod'
            ? t('Confirm COD Collection', 'সিওডি আদায় নিশ্চিত করুন')
            : confirmAction?.type === 'reverse_payment'
            ? t('Reverse Payment Collection', 'পেমেন্ট আদায় রিভার্স করুন')
            : confirmAction?.type === 'mark_delivered'
            ? t('Confirm Delivery Completion', 'ডেলিভারি সম্পন্ন নিশ্চিত করুন')
            : t('Return Order to Ready Queue', 'অর্ডার প্রস্তুত তালিকায় ফেরান')
        }
        highlightLabel={
          confirmAction?.type === 'collect_cod'
            ? `${t('Collect COD Amount', 'আদায়কৃত সিওডি')}: ${fmtMoney(confirmAction.amount || 0)}`
            : confirmAction?.type === 'reverse_payment'
            ? `${t('Reverse Collected Amount', 'রিভার্সের পরিমাণ')}: ${fmtMoney(confirmAction.amount || 0)}`
            : confirmAction?.type === 'mark_delivered'
            ? t('Out for Delivery → Delivered', 'ডেলিভারির পথে → ডেলিভারি সম্পন্ন')
            : t('Out for Delivery → Ready for Delivery', 'ডেলিভারির পথে → ডেলিভারি প্রস্তুত')
        }
        description={
          confirmAction?.type === 'collect_cod'
            ? t(
                'Confirming marks this order paid in full across Orders, Logistics, Payments, Dashboard, and Reports.',
                'নিশ্চিত করলে অর্ডার, লজিস্টিকস, পেমেন্ট, ড্যাশবোর্ড ও রিপোর্টে এই অর্ডারটি পরিশোধিত হিসেবে আপডেট হবে।'
              )
            : confirmAction?.type === 'reverse_payment'
            ? t(
                'Reversing restores the prior unpaid/COD status and updates paid/due totals across all views.',
                'রিভার্স করলে পূর্বের বকেয়া অবস্থা ও সকল হিসাব পুনরায় আগের অবস্থায় ফিরে যাবে।'
              )
            : confirmAction?.type === 'mark_delivered'
            ? t(
                'Delivered is a final stage and cannot be silently moved backwards.',
                'ডেলিভারি সম্পন্ন হলে অর্ডারটি চূড়ান্ত ধাপে চলে যাবে।'
              )
            : t(
                'This returns the parcel to the Ready for Dispatch bay.',
                'অর্ডারটি পুনরায় ডেলিভারি প্রস্তুত তালিকায় ফিরে যাবে।'
              )
        }
        showOptionalReason={confirmAction?.type === 'reverse_payment'}
        confirmLabel={
          confirmAction?.type === 'collect_cod'
            ? t('Confirm COD Collected', 'সিওডি আদায় নিশ্চিত করুন')
            : confirmAction?.type === 'reverse_payment'
            ? t('Confirm Reversal', 'রিভার্স নিশ্চিত করুন')
            : confirmAction?.type === 'mark_delivered'
            ? t('Confirm Delivered', 'ডেলিভারি নিশ্চিত করুন')
            : t('Confirm Return', 'ফেরত নিশ্চিত করুন')
        }
        onCancel={() => setConfirmAction(null)}
        onConfirm={async (reason) => {
          if (!confirmAction) return;
          if (confirmAction.type === 'collect_cod') {
            await executeMarkCodCollected(confirmAction.order, confirmAction.amount || 0);
          } else if (confirmAction.type === 'reverse_payment') {
            await executeReversePayment(confirmAction.order, reason);
          } else if (confirmAction.type === 'mark_delivered') {
            await executeMarkDelivered(confirmAction.order, false, 0);
            setConfirmAction(null);
          } else if (confirmAction.type === 'revert_ready') {
            await executeRevertToReady(confirmAction.order);
          }
        }}
      />
    </div>
  );
};
