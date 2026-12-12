import React, { useEffect, useMemo, useState } from 'react';
import { adminApi } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useTailor } from '../../context/TailorContext';
import { hasPermission } from '../../utils/permissions';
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
} from 'lucide-react';
import { ModalShell } from '../common/ModalShell';
import { OrderRouteMap } from '../maps/OrderRouteMap';
import {
  buildGoogleMapsNavigationUrl,
  formatRouteDuration,
  LOGISTICS_STATUS_STEPS,
  deriveLogisticsStatus,
  getLogisticsStatusMeta,
} from '../../utils/googleMapsLinks';
import type { LogisticsStatus } from '../../types/tailor';

export const AdminDelivery: React.FC<{ embedded?: boolean }> = ({ embedded = false }) => {
  const { user } = useAuth();
  const { t, shopSettings } = useTailor();
  const canEditOrders = hasPermission(user, 'orders', 'edit');

  const serviceRadiusKm =
    typeof shopSettings?.pickupServiceRadiusKm === 'number' && shopSettings.pickupServiceRadiusKm > 0
      ? shopSettings.pickupServiceRadiusKm
      : 3.0;
  const shopArea = shopSettings?.shopArea || 'Oxygen, Chattogram';

  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null);
  const [dispatchingOrder, setDispatchingOrder] = useState<any | null>(null);
  const [submittingDispatch, setSubmittingDispatch] = useState(false);
  const [deliveryMode, setDeliveryMode] = useState<'local_rider' | 'nationwide_courier'>('local_rider');
  const [riderOptions, setRiderOptions] = useState<string[]>([]);
  const [riderName, setRiderName] = useState('');
  const [courierName, setCourierName] = useState('Steadfast Courier');
  const [courierTrackingNumber, setCourierTrackingNumber] = useState('');
  const [routeModalOrder, setRouteModalOrder] = useState<any | null>(null);

  const fetchDelivery = async () => {
    setLoading(true);
    try {
      const [res, staffRes] = await Promise.all([
        adminApi.getDelivery(),
        adminApi.getStaff().catch(() => ({ staff: [] })),
      ]);
      setData(res);
      const staffNames = (staffRes.staff || [])
        .filter((s: any) => s.active !== false)
        .map((s: any) => s.name)
        .filter((n: any) => typeof n === 'string' && n.trim().length > 0);
      setRiderOptions(staffNames);
      if (staffNames.length > 0) {
        setRiderName((prev) => prev || staffNames[0]);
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
  }, []);

  const handleMarkDelivered = async (order: any) => {
    if (!canEditOrders) return;
    setUpdatingOrderId(order.id);
    try {
      await adminApi.updateOrderStage(order.id, 'delivered', 'Hand-delivered to customer doorstep');
      toast.success(
        t(
          `Order ${order.orderNumber} marked delivered.`,
          `অর্ডার ${order.orderNumber} ডেলিভার্ড হিসেবে আপডেট হয়েছে।`
        )
      );
      await fetchDelivery();
    } catch (err) {
      console.error('Failed to update delivery:', err);
      toast.error(t('Failed to mark order as delivered.', 'অর্ডার ডেলিভার্ড হিসেবে আপডেট করা যায়নি।'));
    } finally {
      setUpdatingOrderId(null);
    }
  };

  const handleManualLogisticsStatus = async (order: any, nextStatus: LogisticsStatus) => {
    if (!canEditOrders) return;
    setUpdatingOrderId(order.id);
    try {
      await adminApi.updateLogisticsStatus(order.id, {
        logisticsStatus: nextStatus,
        leg: 'delivery',
      });
      const meta = getLogisticsStatusMeta(nextStatus);
      toast.success(
        t(
          `Order ${order.orderNumber} updated to ${meta.labelEn}.`,
          `অর্ডার ${order.orderNumber} "${meta.labelBn}" হয়েছে।`
        )
      );
      await fetchDelivery();
    } catch (err) {
      console.error('Failed to update logistics status:', err);
      toast.error(t('Could not update logistics status.', 'লজিস্টিকস স্ট্যাটাস আপডেট করা যায়নি।'));
    } finally {
      setUpdatingOrderId(null);
    }
  };

  const handleConfirmDispatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dispatchingOrder || !canEditOrders) return;
    if (deliveryMode === 'local_rider' && !riderName.trim()) {
      toast.error(t('Please enter or select a rider name.', 'অনুগ্রহ করে রাইডারের নাম নির্বাচন বা টাইপ করুন।'));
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
          courierName: deliveryMode === 'nationwide_courier' ? courierName : undefined,
          courierTrackingNumber: resolvedTracking,
        }
      );
      toast.success(
        t(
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
    if (!q) return list;
    return list.filter((order: any) => {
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

  const enroute = useMemo(() => filterOrders(enrouteAll), [enrouteAll, searchQuery]);
  const ready = useMemo(() => filterOrders(readyAll), [readyAll, searchQuery]);
  const delivered = useMemo(() => filterOrders(deliveredAll), [deliveredAll, searchQuery]);

  if (loading) {
    return (
      <div className="p-8 text-center text-xs font-semibold text-purple-950/70">
        {t('Loading delivery logistics...', 'ডেলিভারি তালিকা লোড হচ্ছে...')}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {!embedded ? (
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold font-serif-title text-purple-950 flex items-center gap-2">
              <PackageCheck className="w-5 h-5 text-purple-900" />
              <span>{t('Local Rider & Nationwide Courier Dispatch', 'লোকাল রাইডার ও নেশনওয়াইড কুরিয়ার ডিসপ্যাচ')}</span>
            </h1>
            <p className="text-xs text-purple-950/70 mt-1 tabular-nums">
              {t(
                `Dispatch local ${serviceRadiusKm.toFixed(1)} km (${shopArea}) orders via Atelier riders and nationwide orders via Steadfast, Pathao, or RedX courier.`,
                `${shopArea} (${serviceRadiusKm.toFixed(1)} কি.মি.) এলাকার অর্ডার রাইডারদের মাধ্যমে এবং সারাদেশের অর্ডার কুরিয়ার ট্র্যাকিংসহ ডিসপ্যাচ করুন।`
              )}
            </p>
          </div>

          <button
            type="button"
            onClick={fetchDelivery}
            className="px-3 py-2 bg-white hover:bg-cream-100 text-purple-950 rounded-xl border border-cream-300 cursor-pointer flex items-center gap-1.5 text-xs font-semibold shadow-2xs whitespace-nowrap shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5 text-purple-950" />
            <span>{t('Refresh', 'রিফ্রেশ')}</span>
          </button>
        </div>
      ) : (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-xs text-purple-950/75 font-medium tabular-nums">
            {t(
              `Dispatch local ${serviceRadiusKm.toFixed(1)} km (${shopArea}) orders via Atelier riders and nationwide orders via Steadfast, Pathao, or RedX courier.`,
              `${shopArea} (${serviceRadiusKm.toFixed(1)} কি.মি.) এলাকার অর্ডার রাইডারদের মাধ্যমে এবং সারাদেশের অর্ডার কুরিয়ার ট্র্যাকিংসহ ডিসপ্যাচ করুন।`
            )}
          </p>
          <button
            type="button"
            onClick={fetchDelivery}
            className="px-3 py-1.5 bg-white hover:bg-cream-200 text-purple-950 rounded-xl border border-cream-300 cursor-pointer flex items-center gap-1.5 text-xs font-semibold shadow-2xs whitespace-nowrap shrink-0 self-start sm:self-auto"
          >
            <RefreshCw className="w-3.5 h-3.5 text-purple-950" />
            <span>{t('Refresh', 'রিফ্রেশ')}</span>
          </button>
        </div>
      )}

      {/* Search Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-3.5 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 shadow-2xs">
        <div className="relative flex-1 max-w-md">
          <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t(
              'Search order #, customer, phone, area, tracking #...',
              'অর্ডার #, নাম, ফোন, এলাকা বা ট্র্যাকিং নম্বর খুঁজুন...'
            )}
            className="w-full pl-8 pr-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-purple-800"
          />
        </div>
        <div className="flex items-center gap-3 text-xs text-slate-600 font-mono tabular-nums">
          <span>
            {t('Out:', 'পথে:')} <strong className="text-emerald-700">{enroute.length}</strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            {t('Ready:', 'প্রস্তুত:')} <strong className="text-purple-950">{ready.length}</strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            {t('Delivered:', 'সম্পন্ন:')} <strong className="text-slate-900">{delivered.length}</strong>
          </span>
          {searchQuery.trim() !== '' && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-sans font-semibold border border-slate-200 flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3 h-3" />
              <span>{t('Reset', 'রিসেট')}</span>
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {/* Enroute with Rider / Courier */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-2xs">
          <div className="flex items-center justify-between border-b border-slate-200 pb-3">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-emerald-600" />
              <h2 className="text-sm font-bold text-slate-950">{t('Out for Delivery', 'ডেলিভারিতে চলমান')}</h2>
            </div>
            <span className="text-xs font-mono font-bold text-emerald-700 tabular-nums">
              {enroute.length}
            </span>
          </div>

          <div className="space-y-3">
            {enroute.length === 0 ? (
              <p className="text-xs text-slate-500 text-center py-6">
                {searchQuery.trim()
                  ? t('No active dispatches match your search.', 'সার্চের সাথে কোনো ডিসপ্যাচ মেলেনি।')
                  : t('No parcels currently on the road.', 'কোনো পার্সেল বর্তমানে ডেলিভারিতে নেই।')}
              </p>
            ) : (
              enroute.map((order: any) => {
                const isBusy = updatingOrderId === order.id;
                const deliv = order.deliveryAddress || order.pickupAddress;
                return (
                  <div key={order.id} className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                    <div className="flex items-center justify-between font-mono tabular-nums">
                      <span className="text-xs font-bold text-indigo-700">{order.orderNumber}</span>
                      <span className="text-xs font-bold text-slate-950">৳{order.grandTotal}</span>
                    </div>
                    <p className="text-xs font-bold text-slate-950">
                      {deliv?.fullName || order.customerName}
                      {order.deliverySameAsPickup === false && (
                        <span className="ml-1.5 text-[10px] font-semibold text-indigo-700">· {t('Separate Delivery', 'আলাদা ডেলিভারি')}</span>
                      )}
                    </p>
                    <p className="text-[11px] text-slate-600 flex items-center gap-1.5">
                      <MapPin className="w-3 h-3 text-slate-500 shrink-0" />
                      <span className="truncate">
                        {deliv?.formattedAddress ||
                          [deliv?.streetAddress, deliv?.area, deliv?.division].filter(Boolean).join(', ')}
                      </span>
                    </p>
                    <p className="text-[11px] text-slate-600 flex items-center gap-1.5">
                      <Phone className="w-3 h-3 text-slate-500 shrink-0" />
                      <span className="font-mono tabular-nums">{deliv?.phone || order.customerPhone}</span>
                    </p>

                    {(order.deliveryRouteSummary || deliv?.routeSummary) && (
                      <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-bold text-slate-700 tabular-nums">
                        <RouteIcon className="w-3 h-3 text-[#2C3A52]" />
                        <span>
                          {(order.deliveryRouteSummary || deliv?.routeSummary).distanceKm.toFixed(1)} km · ~
                          {formatRouteDuration((order.deliveryRouteSummary || deliv?.routeSummary).durationMinutes)}
                        </span>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                      <button
                        type="button"
                        onClick={() => setRouteModalOrder(order)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-800 text-[11px] font-bold cursor-pointer"
                      >
                        <MapIcon className="w-3 h-3 text-[#2C3A52]" />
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
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#2C3A52] hover:bg-slate-900 text-white text-[11px] font-bold"
                      >
                        <Navigation className="w-3 h-3" />
                        <span>{t('Navigate', 'নেভিগেট')}</span>
                      </a>
                    </div>

                    {order.courierName && (
                      <div className="text-[11px] font-mono text-slate-700 flex items-center gap-1.5 pt-0.5">
                        <Truck className="w-3 h-3 text-indigo-700 shrink-0" />
                        <span className="truncate">
                          {order.courierName}
                          {order.courierTrackingNumber ? ` · #${order.courierTrackingNumber}` : ''}
                        </span>
                      </div>
                    )}

                    {canEditOrders && (
                      <div className="grid grid-cols-4 gap-1 pt-1">
                        {LOGISTICS_STATUS_STEPS.map((step) => {
                          const active = deriveLogisticsStatus(order) === step.value;
                          return (
                            <button
                              key={step.value}
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleManualLogisticsStatus(order, step.value)}
                              className={`px-1 py-1 rounded border text-[9px] font-bold cursor-pointer truncate disabled:opacity-50 ${
                                active
                                  ? step.activeBtnClass
                                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                              }`}
                            >
                              {step.labelEn}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    <div className="pt-2 border-t border-slate-200 flex items-center justify-between gap-2">
                      <span className="text-[11px] text-slate-600 truncate">
                        {order.deliveryMode === 'nationwide_courier' ? 'Courier:' : 'Rider:'}{' '}
                        <strong className="text-slate-950 font-semibold">
                          {order.courierName || order.assignedRider || t('Unassigned', 'নির্ধারিত নয়')}
                        </strong>
                      </span>
                      {canEditOrders && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleMarkDelivered(order)}
                          className="px-2.5 py-1.5 bg-purple-950 hover:bg-purple-900 disabled:opacity-50 text-cream-50 rounded-lg text-xs font-bold cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>{isBusy ? t('Updating...', 'আপডেট হচ্ছে...') : t('Delivered', 'ডেলিভার্ড')}</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Ready for Dispatch */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-2xs">
          <div className="flex items-center justify-between border-b border-slate-200 pb-3">
            <h2 className="text-sm font-bold text-slate-950">{t('Packaged & Ready for Dispatch', 'প্যাকেজিং প্রস্তুত')}</h2>
            <span className="text-xs font-mono font-bold text-slate-900 tabular-nums">
              {ready.length}
            </span>
          </div>

          <div className="space-y-3">
            {ready.length === 0 ? (
              <p className="text-xs text-slate-500 text-center py-6">
                {searchQuery.trim()
                  ? t('No ready orders match your search.', 'সার্চের সাথে কোনো প্রস্তুত অর্ডার মেলেনি।')
                  : t('No garments waiting in dispatch bay.', 'কোনো পোশাক ডিসপ্যাচ বে-তে নেই।')}
              </p>
            ) : (
              ready.map((order: any) => {
                const deliv = order.deliveryAddress || order.pickupAddress;
                return (
                  <div key={order.id} className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 space-y-2 text-xs">
                    <div className="flex justify-between font-mono font-bold tabular-nums">
                      <span className="text-indigo-700">{order.orderNumber}</span>
                      <span className="text-slate-950">৳{order.grandTotal}</span>
                    </div>
                    <p className="font-bold text-slate-950">
                      {deliv?.fullName || order.customerName}
                      {order.deliverySameAsPickup === false && (
                        <span className="ml-1.5 text-[10px] font-semibold text-indigo-700">· {t('Separate Delivery', 'আলাদা ডেলিভারি')}</span>
                      )}
                    </p>
                    <p className="text-slate-600 font-medium truncate">
                      {order.garment?.nameEn} · {deliv?.formattedAddress || [deliv?.area, deliv?.division].filter(Boolean).join(', ')}
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setRouteModalOrder(order)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-800 text-[11px] font-bold cursor-pointer"
                      >
                        <MapIcon className="w-3 h-3 text-[#2C3A52]" />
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
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#2C3A52] hover:bg-slate-900 text-white text-[11px] font-bold"
                      >
                        <Navigation className="w-3 h-3" />
                        <span>{t('Navigate', 'নেভিগেট')}</span>
                      </a>
                    </div>
                    {canEditOrders && (
                      <button
                        type="button"
                        onClick={() => {
                          setDispatchingOrder(order);
                          const isNationwide =
                            order.deliveryMode === 'nationwide_courier' ||
                            (deliv?.division && !String(deliv.division).toLowerCase().includes('chattogram'));
                          setDeliveryMode(isNationwide ? 'nationwide_courier' : 'local_rider');
                        }}
                        className="w-full py-2 px-3 bg-purple-950 hover:bg-purple-900 text-cream-50 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Truck className="w-3.5 h-3.5" />
                        <span>{t('Assign Rider / Courier & Dispatch', 'রাইডার / কুরিয়ার অ্যাসাইন করুন')}</span>
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Completed Deliveries */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-2xs">
          <div className="flex items-center justify-between border-b border-slate-200 pb-3">
            <h2 className="text-sm font-bold text-slate-950">{t('Completed Deliveries', 'সম্পন্ন ডেলিভারি')}</h2>
            <span className="text-xs font-mono font-bold text-slate-900 tabular-nums">
              {delivered.length}
            </span>
          </div>

          <div className="space-y-3">
            {delivered.length === 0 ? (
              <p className="text-xs text-slate-500 text-center py-6">
                {searchQuery.trim()
                  ? t('No completed deliveries match your search.', 'সার্চের সাথে কোনো সম্পন্ন ডেলিভারি মেলেনি।')
                  : t('No completed deliveries recorded yet.', 'এখনও কোনো সম্পন্ন ডেলিভারি নেই।')}
              </p>
            ) : (
              delivered.map((order: any) => (
                <div key={order.id} className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 text-xs space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-indigo-700 font-bold tabular-nums">{order.orderNumber}</span>
                    <span className="text-[11px] text-emerald-700 font-bold flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3 text-emerald-700" />
                      {t('Delivered', 'ডেলিভার্ড')}
                    </span>
                  </div>
                  <p className="text-slate-950 font-bold">{order.customerName}</p>
                  <p className="text-[11px] text-slate-600 font-medium font-mono tabular-nums">
                    {order.garment?.nameEn} · ৳{order.grandTotal}
                  </p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Dispatch Modal */}
      {dispatchingOrder && (
        <ModalShell
          onClose={() => !submittingDispatch && setDispatchingOrder(null)}
          onSubmit={handleConfirmDispatch}
          maxWidthClass="max-w-md"
          title={`${t('Dispatch Order:', 'অর্ডার ডিসপ্যাচ করুন:')} ${dispatchingOrder.orderNumber}`}
          bodyClassName="p-5 space-y-4 text-xs"
          footer={
            <div className="flex justify-end gap-2 text-xs">
              <button
                type="button"
                disabled={submittingDispatch}
                onClick={() => setDispatchingOrder(null)}
                className="px-3.5 py-2 bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 rounded-xl font-semibold cursor-pointer disabled:opacity-50"
              >
                {t('Cancel', 'বাতিল')}
              </button>
              <button
                type="submit"
                disabled={submittingDispatch}
                className="px-4 py-2 bg-purple-950 hover:bg-purple-900 disabled:opacity-50 text-cream-50 rounded-xl font-bold cursor-pointer"
              >
                {submittingDispatch ? t('Dispatching...', 'ডিসপ্যাচ হচ্ছে...') : t('Confirm Dispatch', 'ডিসপ্যাচ নিশ্চিত করুন')}
              </button>
            </div>
          }
        >
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setDeliveryMode('local_rider')}
              className={`p-2.5 rounded-xl border font-bold cursor-pointer flex items-center justify-center gap-1.5 ${
                deliveryMode === 'local_rider'
                  ? 'border-purple-900 bg-purple-50 text-purple-950'
                  : 'border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              <Bike className="w-3.5 h-3.5 shrink-0" />
              <span className="tabular-nums">{t(`Local Rider (${serviceRadiusKm.toFixed(1)}km)`, `লোকাল রাইডার (${serviceRadiusKm.toFixed(1)} কি.মি.)`)}</span>
            </button>
            <button
              type="button"
              onClick={() => setDeliveryMode('nationwide_courier')}
              className={`p-2.5 rounded-xl border font-bold cursor-pointer flex items-center justify-center gap-1.5 ${
                deliveryMode === 'nationwide_courier'
                  ? 'border-purple-900 bg-purple-50 text-purple-950'
                  : 'border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              <Truck className="w-3.5 h-3.5 shrink-0" />
              <span>{t('Nationwide Courier', 'নেশনওয়াইড কুরিয়ার')}</span>
            </button>
          </div>

          {deliveryMode === 'local_rider' ? (
            <div className="space-y-2">
              <label className="block font-semibold text-slate-700">
                {t(`Assign Local Rider (${shopArea}):`, `লোকাল রাইডার নির্ধারণ করুন (${shopArea}):`)}
              </label>
              {riderOptions.length > 0 && (
                <select
                  value={riderOptions.includes(riderName) ? riderName : ''}
                  onChange={(e) => setRiderName(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-slate-300 bg-slate-50 font-semibold"
                >
                  <option value="">{t('-- Select from Staff Roster --', '-- স্টাফ তালিকা থেকে বাছাই করুন --')}</option>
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
                className="w-full p-2.5 rounded-xl border border-slate-300 bg-slate-50 font-semibold"
              />
            </div>
          ) : (
            <div className="space-y-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  {t('Courier Partner:', 'কুরিয়ার পার্টনার:')}
                </label>
                <select
                  value={courierName}
                  onChange={(e) => setCourierName(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-slate-300 bg-slate-50 font-semibold"
                >
                  <option value="Steadfast Courier">Steadfast Courier</option>
                  <option value="Pathao Courier">Pathao Courier</option>
                  <option value="RedX Logistics">RedX Logistics</option>
                  <option value="Sundarban Courier Service">Sundarban Courier Service</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  {t('Consignment / Tracking Number:', 'কনসাইনমেন্ট / ট্র্যাকিং নম্বর:')}
                </label>
                <input
                  type="text"
                  value={courierTrackingNumber}
                  onChange={(e) => setCourierTrackingNumber(e.target.value)}
                  placeholder="e.g. SF-CTG-984120"
                  className="w-full p-2.5 rounded-xl border border-slate-300 bg-slate-50 font-mono"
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
    </div>
  );
};
