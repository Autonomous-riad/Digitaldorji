import React, { useEffect, useMemo, useState, useRef } from 'react';
import { adminApi } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useTailor } from '../../context/TailorContext';
import { hasPermission } from '../../utils/permissions';
import { ModalShell } from '../common/ModalShell';
import { ViewportPortal } from '../common/ViewportPortal';
import { OrderRouteMap } from '../maps/OrderRouteMap';
import {
  buildGoogleMapsNavigationUrl,
  formatRouteDuration,
  LOGISTICS_STATUS_STEPS,
  deriveLogisticsStatus,
  getLogisticsStatusMeta,
} from '../../utils/googleMapsLinks';
import type { LogisticsStatus } from '../../types/tailor';
import { toast } from 'sonner';
import {
  Truck,
  PackageCheck,
  Navigation,
  PhoneCall,
  MapPin,
  Clock,
  CheckCircle2,
  RefreshCw,
  Search,
  MessageSquarePlus,
  Send,
  Banknote,
  UserCheck,
  Map as MapIcon,
  Route as RouteIcon,
  X,
  ExternalLink,
} from 'lucide-react';

const QUICK_FOLLOWUP_PRESETS = [
  'Called customer — confirmed home availability',
  'Customer unreachable — will retry call in 1 hour',
  'Landmark & flat number verified over phone',
  'Customer requested evening delivery/pickup slot'
];

export const StaffLocalLogistics: React.FC = () => {
  const { user } = useAuth();
  const { t, shopSettings } = useTailor();
  const canEditOrders = hasPermission(user, 'orders', 'edit');

  const [activeTab, setActiveTab] = useState<'pickups' | 'deliveries'>('pickups');
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [pickupFilter, setPickupFilter] = useState<'all' | 'pending' | 'in_transit' | 'completed'>('all');
  const [deliveryFilter, setDeliveryFilter] = useState<'all' | 'ready' | 'out_for_delivery' | 'delivered'>('all');
  const [localOnly, setLocalOnly] = useState(true);

  const [pickups, setPickups] = useState<any[]>([]);
  const [deliveries, setDeliveries] = useState<any[]>([]);
  const [shopLocation, setShopLocation] = useState<{ lat: number; lng: number; radiusKm: number; name?: string } | null>(null);
  const [activeRouteStop, setActiveRouteStop] = useState<{ leg: 'pickup' | 'delivery'; item: any } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Follow-up Note Modal State
  const [noteTarget, setNoteTarget] = useState<{
    type: 'pickup' | 'delivery';
    id: string;
    orderNumber: string;
    customerName: string;
  } | null>(null);
  const [noteText, setNoteText] = useState('');
  const [savingNote, setSavingNote] = useState(false);
  const noteTextRef = useRef<HTMLTextAreaElement>(null);

  const fetchLogistics = async () => {
    setLoading(true);
    try {
      const [pickupsRes, deliveryRes] = await Promise.all([
        adminApi.getPickups().catch(() => ({ pickups: [] })),
        adminApi.getDelivery().catch(() => ({}))
      ]);

      const loadedPickups = pickupsRes.pickups || [];
      setPickups(loadedPickups);
      if ((pickupsRes as any)?.shopLocation) {
        setShopLocation((pickupsRes as any).shopLocation);
      }

      const d: any = deliveryRes || {};
      if (d.shopLocation) {
        setShopLocation(d.shopLocation);
      }
      const ready = d.readyForDelivery || d.pendingDelivery || [];
      const enroute = d.enrouteDelivery || d.outForDelivery || [];
      const done = d.deliveredOrders || d.deliveredToday || [];

      // Deduplicate by id while preserving status grouping
      const seen = new Set<string>();
      const merged: any[] = [];
      for (const item of [...enroute, ...ready, ...done]) {
        const key = String(item.id || item.orderNumber);
        if (!seen.has(key)) {
          seen.add(key);
          merged.push(item);
        }
      }
      setDeliveries(merged);

      // Keep open drawer synchronized with freshly loaded record
      setActiveRouteStop((prev) => {
        if (!prev) return null;
        if (prev.leg === 'pickup') {
          const updated = loadedPickups.find((p: any) => p.id === prev.item.id);
          return updated ? { leg: 'pickup', item: updated } : prev;
        }
        const updated = merged.find((o: any) => o.id === prev.item.id);
        return updated ? { leg: 'delivery', item: updated } : prev;
      });
    } catch (err) {
      console.error('Failed to fetch local logistics:', err);
      toast.error(t('Could not load local logistics queue', 'লোকাল লজিস্টিকস লোড করা যায়নি'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLogistics();
  }, []);

  const isLocalDeliveryOrder = (o: any) => {
    if (o.deliveryMode === 'local_rider') return true;
    const dest = o.deliveryAddress || o.pickupAddress;
    const areaText = `${dest?.district || ''} ${dest?.area || ''} ${dest?.streetAddress || ''}`.toLowerCase();
    return (
      !o.deliveryMode ||
      areaText.includes('chattogram') ||
      areaText.includes('chittagong') ||
      areaText.includes('oxygen') ||
      areaText.includes('baizid') ||
      areaText.includes('kulgaon')
    );
  };

  const filteredPickups = useMemo(() => {
    const q = search.trim().toLowerCase();
    return pickups.filter((p) => {
      const status = p.status || 'pending';
      if (pickupFilter === 'pending' && status !== 'pending' && status !== 'scheduled') return false;
      if (pickupFilter === 'in_transit' && status !== 'in_transit') return false;
      if (pickupFilter === 'completed' && status !== 'completed' && status !== 'collected') return false;

      if (!q) return true;
      return (
        String(p.orderNumber || p.order_number || '').toLowerCase().includes(q) ||
        String(p.customerName || '').toLowerCase().includes(q) ||
        String(p.customerPhone || '').toLowerCase().includes(q) ||
        String(p.address || p.area || '').toLowerCase().includes(q)
      );
    });
  }, [pickups, pickupFilter, search]);

  const filteredDeliveries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return deliveries.filter((o) => {
      if (localOnly && !isLocalDeliveryOrder(o)) return false;

      const stage = o.currentStage || o.status || 'ready';
      const normalized =
        stage === 'delivered'
          ? 'delivered'
          : stage === 'out_for_delivery'
          ? 'out_for_delivery'
          : 'ready';

      if (deliveryFilter !== 'all' && normalized !== deliveryFilter) return false;

      if (!q) return true;
      const dest = o.deliveryAddress || o.pickupAddress;
      return (
        String(o.orderNumber || o.id || '').toLowerCase().includes(q) ||
        String(dest?.fullName || o.customerName || '').toLowerCase().includes(q) ||
        String(dest?.phone || o.customerPhone || o.pickupAddress?.phone || '').toLowerCase().includes(q) ||
        String(dest?.streetAddress || dest?.area || '').toLowerCase().includes(q)
      );
    });
  }, [deliveries, localOnly, deliveryFilter, search]);

  const handlePickupStatus = async (pickup: any, nextStatus: 'in_transit' | 'completed') => {
    if (!canEditOrders) {
      toast.error(t('View-only access: cannot update pickup status', 'আপনার আপডেট করার অনুমতি নেই'));
      return;
    }
    setBusyId(pickup.id);
    try {
      await adminApi.updatePickup(
        pickup.id,
        nextStatus,
        pickup.assigned_rider || user?.name || 'Local Delivery Staff'
      );
      toast.success(
        nextStatus === 'in_transit'
          ? t('Marked en route for local fabric pickup', 'কাপড় পিকআপের পথে হিসেবে মার্ক করা হয়েছে')
          : t('Fabric collected and checked into atelier', 'কাপড় সংগ্রহ সম্পন্ন হয়েছে')
      );
      await fetchLogistics();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to update pickup');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeliveryStatus = async (order: any, nextStage: 'out_for_delivery' | 'delivered') => {
    if (!canEditOrders) {
      toast.error(t('View-only access: cannot update delivery status', 'আপনার আপডেট করার অনুমতি নেই'));
      return;
    }
    setBusyId(order.id);
    try {
      await adminApi.dispatchDelivery(
        order.id,
        nextStage,
        order.assignedRider || user?.name || 'Local Delivery Staff',
        order.trackingNumber || undefined,
        { deliveryMode: 'local_rider' }
      );
      toast.success(
        nextStage === 'out_for_delivery'
          ? t('Order dispatched for local doorstep delivery', 'লোকাল ডেলিভারির জন্য ডিসপ্যাচ করা হয়েছে')
          : t('Order marked as hand-delivered!', 'অর্ডার সফলভাবে ডেলিভারি সম্পন্ন হয়েছে!')
      );
      await fetchLogistics();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to update delivery');
    } finally {
      setBusyId(null);
    }
  };

  const handleManualLogisticsStatus = async (
    item: any,
    leg: 'pickup' | 'delivery',
    nextStatus: LogisticsStatus
  ) => {
    if (!canEditOrders) {
      toast.error(t('View-only access: cannot update order status', 'আপনার আপডেট করার অনুমতি নেই'));
      return;
    }
    const targetOrderId = leg === 'pickup' ? (item.orderId || item.order_id || item.orderNumber) : (item.id || item.orderNumber);
    if (!targetOrderId) return;

    setBusyId(item.id);
    try {
      await adminApi.updateLogisticsStatus(targetOrderId, {
        logisticsStatus: nextStatus,
        leg,
        assignedRider: item.assignedRider || item.assigned_rider || user?.name || 'Local Delivery Staff',
      });
      const meta = getLogisticsStatusMeta(nextStatus);
      toast.success(
        t(`Status updated to ${meta.labelEn}`, `অর্ডার স্ট্যাটাস "${meta.labelBn}" হয়েছে`)
      );
      await fetchLogistics();
    } catch (err: any) {
      toast.error(err?.message || t('Failed to update logistics status', 'স্ট্যাটাস আপডেট করা যায়নি'));
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveFollowUpNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteTarget) return;
    if (!noteText.trim()) {
      noteTextRef.current?.focus();
      toast.error(t('Please write or tap a follow-up note before saving.', 'সংরক্ষণ করার আগে একটি ফলো-আপ নোট লিখুন বা নির্বাচন করুন।'));
      return;
    }
    setSavingNote(true);
    try {
      if (noteTarget.type === 'pickup') {
        await adminApi.updatePickup(noteTarget.id, undefined, user?.name, noteText.trim());
      } else {
        await adminApi.dispatchDelivery(noteTarget.id, undefined, user?.name, undefined, {
          followUpNote: noteText.trim()
        });
      }
      toast.success(t('Follow-up note logged', 'ফলো-আপ নোট সংরক্ষিত হয়েছে'));
      setNoteTarget(null);
      setNoteText('');
      await fetchLogistics();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to save follow-up note');
    } finally {
      setSavingNote(false);
    }
  };

  const pendingPickupCount = pickups.filter(
    (p) => p.status !== 'completed' && p.status !== 'collected'
  ).length;
  const activeLocalDeliveryCount = deliveries.filter(
    (o) => (!localOnly || isLocalDeliveryOrder(o)) && (o.currentStage || o.status) !== 'delivered'
  ).length;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-2xs">
        <div>
          <div className="flex items-center gap-2">
            <Navigation className="w-5 h-5 text-[#115E59]" />
            <h1 className="text-xl font-bold text-slate-950 font-serif-title">
              {t('Local Pickup & Delivery Follow-Up', 'লোকাল পিকআপ ও ডেলিভারি ফলো-আপ')}
            </h1>
          </div>
          <p className="text-xs text-slate-600 mt-1">
            {t(
              'Oxygen 3km local fabric collection & doorstep delivery coordination desk. Call customers, log follow-ups, and confirm handoffs.',
              'অক্সিজেন ৩ কি.মি. লোকাল কাপড় সংগ্রহ ও হোম ডেলিভারি ফলো-আপ ডেস্ক। কাস্টমারকে কল করুন, নোট রাখুন ও স্ট্যাটাস আপডেট করুন।'
            )}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200 text-xs">
            <button
              type="button"
              onClick={() => setActiveTab('pickups')}
              className={`px-3 py-1.5 rounded-lg font-bold flex items-center gap-1.5 cursor-pointer transition-all ${
                activeTab === 'pickups'
                  ? 'bg-[#115E59] text-white shadow-2xs'
                  : 'text-slate-700 hover:text-slate-950'
              }`}
            >
              <Truck className="w-3.5 h-3.5" />
              <span>{t('Local Pickups', 'লোকাল পিকআপ')}</span>
              <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-black/15 font-mono">
                {pendingPickupCount}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('deliveries')}
              className={`px-3 py-1.5 rounded-lg font-bold flex items-center gap-1.5 cursor-pointer transition-all ${
                activeTab === 'deliveries'
                  ? 'bg-[#115E59] text-white shadow-2xs'
                  : 'text-slate-700 hover:text-slate-950'
              }`}
            >
              <PackageCheck className="w-3.5 h-3.5" />
              <span>{t('Local Deliveries', 'লোকাল ডেলিভারি')}</span>
              <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-black/15 font-mono">
                {activeLocalDeliveryCount}
              </span>
            </button>
          </div>

          <button
            type="button"
            onClick={fetchLogistics}
            className="p-2 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 cursor-pointer"
            title={t('Refresh queue', 'রিফ্রেশ')}
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Search & Status Filters */}
      <div className="bg-white rounded-2xl border border-slate-200 p-3.5 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 shadow-2xs">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t(
              'Search by order #, customer name, phone, or local area...',
              'অর্ডার নম্বর, কাস্টমারের নাম, ফোন বা এলাকা দিয়ে খুঁজুন...'
            )}
            className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#115E59]"
          />
        </div>

        {activeTab === 'pickups' ? (
          <div className="flex items-center gap-1.5 flex-wrap">
            {(
              [
                ['all', t('All', 'সব')],
                ['pending', t('Pending', 'পেন্ডিং')],
                ['in_transit', t('En Route', 'পথে আছে')],
                ['completed', t('Collected', 'সংগৃহীত')]
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setPickupFilter(val)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer border transition-colors ${
                  pickupFilter === val
                    ? 'bg-[#115E59] text-white border-[#115E59]'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        ) : (
          <div className="flex items-center gap-2 flex-wrap">
            <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-teal-50 border border-teal-200 text-xs font-semibold text-teal-900 cursor-pointer">
              <input
                type="checkbox"
                checked={localOnly}
                onChange={(e) => setLocalOnly(e.target.checked)}
                className="accent-[#115E59]"
              />
              <span>{t('Local Zone Only', 'শুধু লোকাল জোন')}</span>
            </label>

            {(
              [
                ['all', t('All', 'সব')],
                ['ready', t('Ready', 'প্রস্তুত')],
                ['out_for_delivery', t('Out Now', 'পথে আছে')],
                ['delivered', t('Delivered', 'ডেলিভারড')]
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setDeliveryFilter(val)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer border transition-colors ${
                  deliveryFilter === val
                    ? 'bg-[#115E59] text-white border-[#115E59]'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* TAB 1: LOCAL FABRIC PICKUPS */}
      {activeTab === 'pickups' && (
        <div className="space-y-3">
          {filteredPickups.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-xs text-slate-500">
              {t('No local fabric pickups match your filter.', 'আপনার ফিল্টার অনুযায়ী কোনো কাপড় পিকআপ পাওয়া যায়নি।')}
            </div>
          ) : (
            filteredPickups.map((p) => {
              const status = p.status || 'pending';
              const isCompleted = status === 'completed' || status === 'collected';
              const isEnRoute = status === 'in_transit';
              const logs: any[] = Array.isArray(p.followUpLogs) ? p.followUpLogs : [];

              return (
                <div
                  key={p.id}
                  className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-2xs space-y-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-xs font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-900">
                          {p.orderNumber || p.order_number || p.id}
                        </span>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase border ${
                            isCompleted
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : isEnRoute
                              ? 'bg-sky-50 text-sky-800 border-sky-200'
                              : 'bg-amber-50 text-amber-900 border-amber-200'
                          }`}
                        >
                          {isCompleted
                            ? t('Collected', 'সংগৃহীত')
                            : isEnRoute
                            ? t('Rider En Route', 'রাইডার পথে')
                            : t('Pending Pickup', 'পিকআপ বাকি')}
                        </span>
                        <span className="text-[11px] text-slate-500 inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {p.scheduledDate || 'Today'} • {p.slot || 'Morning'}
                        </span>
                      </div>

                      <h3 className="text-sm font-bold text-slate-950">{p.customerName}</h3>
                      <div className="text-xs text-slate-600 flex items-start gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-[#115E59] shrink-0 mt-0.5" />
                        <div className="min-w-0">
                          <span>{p.address || p.area}</span>
                          {p.formattedAddress && p.formattedAddress !== p.address && (
                            <p className="text-[11px] text-slate-500 mt-0.5">{p.formattedAddress}</p>
                          )}
                        </div>
                      </div>
                      {(p.pickupRouteSummary || typeof p.distanceFromShopKm === 'number') && (
                        <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-emerald-800">
                          {p.pickupRouteSummary ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 tabular-nums">
                              <RouteIcon className="w-3 h-3 text-emerald-700" />
                              {p.pickupRouteSummary.distanceKm.toFixed(1)} km · ~{formatRouteDuration(p.pickupRouteSummary.durationMinutes)}
                            </span>
                          ) : typeof p.distanceFromShopKm === 'number' ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 tabular-nums">
                              <Navigation className="w-3 h-3 text-emerald-700" />
                              {p.distanceFromShopKm.toFixed(2)} km
                            </span>
                          ) : null}
                        </div>
                      )}
                      {p.fabricNotes && (
                        <p className="text-[11px] text-slate-500 bg-slate-50 px-2.5 py-1.5 rounded-lg border border-slate-100">
                          <strong className="text-slate-700">{t('Fabric Note:', 'কাপড়ের নোট:')}</strong>{' '}
                          {p.fabricNotes}
                        </p>
                      )}
                    </div>

                    {/* Action Controls */}
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setActiveRouteStop({ leg: 'pickup', item: p })}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-900 border border-slate-200 text-xs font-bold cursor-pointer"
                      >
                        <MapIcon className="w-3.5 h-3.5 text-[#115E59]" />
                        <span>{t('View Route', 'রুট দেখুন')}</span>
                      </button>

                      <a
                        href={buildGoogleMapsNavigationUrl({
                          lat: p.customerLat,
                          lng: p.customerLng,
                          address: p.formattedAddress || p.address || p.area,
                        })}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                      >
                        <Navigation className="w-3.5 h-3.5" />
                        <span>{t('Navigate', 'নেভিগেট')}</span>
                      </a>

                      {p.customerPhone && (
                        <a
                          href={`tel:${p.customerPhone}`}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-teal-50 hover:bg-teal-100 text-teal-900 border border-teal-200 text-xs font-bold"
                        >
                          <PhoneCall className="w-3.5 h-3.5" />
                          <span>{p.customerPhone}</span>
                        </a>
                      )}

                      {canEditOrders && (
                        <button
                          type="button"
                          onClick={() => {
                            setNoteTarget({
                              type: 'pickup',
                              id: p.id,
                              orderNumber: p.orderNumber || p.order_number || p.id,
                              customerName: p.customerName
                            });
                            setNoteText('');
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-800 border border-slate-200 text-xs font-semibold cursor-pointer"
                        >
                          <MessageSquarePlus className="w-3.5 h-3.5 text-[#115E59]" />
                          <span>{t('Log Follow-up', 'ফলো-আপ নোট')}</span>
                        </button>
                      )}

                      {canEditOrders && !isEnRoute && !isCompleted && (
                        <button
                          type="button"
                          disabled={busyId === p.id}
                          onClick={() => handlePickupStatus(p, 'in_transit')}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                        >
                          <Truck className="w-3.5 h-3.5" />
                          <span>{t('Start Pickup', 'পিকআপ শুরু')}</span>
                        </button>
                      )}

                      {canEditOrders && !isCompleted && (
                        <button
                          type="button"
                          disabled={busyId === p.id}
                          onClick={() => handlePickupStatus(p, 'completed')}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#115E59] hover:bg-[#0F4C48] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>{t('Mark Collected', 'সংগ্রহ সম্পন্ন')}</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Manual 4-Step Logistics Status Bar */}
                  {canEditOrders && (
                    <div className="pt-2.5 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                        {t('Manual Logistics Status:', 'লজিস্টিকস স্ট্যাটাস:')}
                      </span>
                      <div className="grid grid-cols-4 gap-1.5 w-full sm:w-auto">
                        {LOGISTICS_STATUS_STEPS.map((step) => {
                          const active = deriveLogisticsStatus(p) === step.value;
                          return (
                            <button
                              key={step.value}
                              type="button"
                              disabled={busyId === p.id}
                              onClick={() => handleManualLogisticsStatus(p, 'pickup', step.value)}
                              className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap ${
                                active
                                  ? step.activeBtnClass
                                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                              }`}
                            >
                              {step.labelEn}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Follow-up History Strip */}
                  {logs.length > 0 && (
                    <div className="pt-2.5 border-t border-slate-100 space-y-1">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        {t('Latest Follow-up Notes', 'সর্বশেষ ফলো-আপ নোট')}
                      </div>
                      {logs.slice(0, 2).map((log: any) => (
                        <div
                          key={log.id}
                          className="text-[11px] text-slate-700 flex items-center justify-between gap-2 bg-teal-50/50 px-2.5 py-1.5 rounded-lg border border-teal-100"
                        >
                          <span>
                            <strong className="text-teal-900">{log.by}:</strong> {log.note}
                          </span>
                          <span className="text-[10px] text-slate-400 shrink-0 font-mono">
                            {new Date(log.timestamp).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit'
                            })}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* TAB 2: LOCAL DOORSTEP DELIVERIES */}
      {activeTab === 'deliveries' && (
        <div className="space-y-3">
          {filteredDeliveries.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-xs text-slate-500">
              {t('No deliveries match your current filter.', 'আপনার ফিল্টার অনুযায়ী কোনো ডেলিভারি অর্ডার পাওয়া যায়নি।')}
            </div>
          ) : (
            filteredDeliveries.map((o) => {
              const stage = o.currentStage || o.status || 'ready';
              const isDelivered = stage === 'delivered';
              const isOut = stage === 'out_for_delivery';
              const deliveryDest = o.deliveryAddress || o.pickupAddress;
              const hasSeparateDelivery =
                o.deliverySameAsPickup === false && Boolean(o.deliveryAddress);
              const recipientName = deliveryDest?.fullName || o.customerName;
              const phone = deliveryDest?.phone || o.customerPhone || o.pickupAddress?.phone;
              const isCOD =
                o.paymentMethod === 'cod' ||
                o.paymentStatus === 'cod_pending' ||
                o.paymentStatus === 'pay_on_delivery';
              const logs: any[] = Array.isArray(o.followUpLogs) ? o.followUpLogs : [];

              return (
                <div
                  key={o.id}
                  className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-2xs space-y-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-xs font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-900">
                          {o.orderNumber || o.id}
                        </span>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase border ${
                            isDelivered
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : isOut
                              ? 'bg-sky-50 text-sky-800 border-sky-200'
                              : 'bg-teal-50 text-teal-900 border-teal-200'
                          }`}
                        >
                          {isDelivered
                            ? t('Delivered', 'ডেলিভারড')
                            : isOut
                            ? t('Out for Delivery', 'ডেলিভারির পথে')
                            : t('Ready for Dispatch', 'ডিসপ্যাচের জন্য প্রস্তুত')}
                        </span>
                        {o.isReadyMade && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-indigo-50 text-indigo-800 border border-indigo-200">
                            {t('Ready-Made', 'রেডিমেড')}
                          </span>
                        )}
                        {hasSeparateDelivery && (
                          <span className="text-[11px] font-semibold text-[#115E59]">
                            · {t('Separate Delivery', 'আলাদা ডেলিভারি')}
                          </span>
                        )}
                        {isCOD && !isDelivered && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-900 border border-amber-200">
                            <Banknote className="w-3 h-3" />
                            {t(`COD Collect ৳${o.grandTotal || 0}`, `ক্যাশ সংগ্রহ ৳${o.grandTotal || 0}`)}
                          </span>
                        )}
                      </div>

                      <h3 className="text-sm font-bold text-slate-950">
                        {recipientName}{' '}
                        <span className="font-normal text-slate-500">
                          — {o.garment?.nameEn || t('Order Item', 'পোশাক')}
                        </span>
                      </h3>
                      <div className="text-xs text-slate-600 flex items-start gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-[#115E59] shrink-0 mt-0.5" />
                        <div className="min-w-0">
                          <span>
                            {[
                              deliveryDest?.streetAddress,
                              deliveryDest?.area,
                              deliveryDest?.district
                            ]
                              .filter(Boolean)
                              .join(', ') || 'Chattogram'}
                          </span>
                          {deliveryDest?.formattedAddress &&
                            deliveryDest.formattedAddress !== deliveryDest.streetAddress && (
                              <p className="text-[11px] text-slate-500 mt-0.5">
                                {deliveryDest.formattedAddress}
                              </p>
                            )}
                        </div>
                      </div>
                      {(o.deliveryRouteSummary || deliveryDest?.routeSummary) && (
                        <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-slate-700">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 border border-slate-200 tabular-nums">
                            <RouteIcon className="w-3 h-3 text-[#2C3A52]" />
                            {(o.deliveryRouteSummary || deliveryDest.routeSummary).distanceKm.toFixed(1)} km · ~
                            {formatRouteDuration((o.deliveryRouteSummary || deliveryDest.routeSummary).durationMinutes)}
                          </span>
                        </div>
                      )}
                      {o.assignedRider && (
                        <p className="text-[11px] text-slate-500 inline-flex items-center gap-1">
                          <UserCheck className="w-3 h-3 text-teal-700" />
                          <span>
                            {t('Assigned Rider:', 'রাইডার:')} <strong>{o.assignedRider}</strong>
                          </span>
                        </p>
                      )}
                    </div>

                    {/* Action Controls */}
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setActiveRouteStop({ leg: 'delivery', item: o })}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-900 border border-slate-200 text-xs font-bold cursor-pointer"
                      >
                        <MapIcon className="w-3.5 h-3.5 text-[#2C3A52]" />
                        <span>{t('View Route', 'রুট দেখুন')}</span>
                      </button>

                      <a
                        href={buildGoogleMapsNavigationUrl({
                          lat: deliveryDest?.customerLat,
                          lng: deliveryDest?.customerLng,
                          address:
                            deliveryDest?.formattedAddress ||
                            [deliveryDest?.streetAddress, deliveryDest?.area, deliveryDest?.district]
                              .filter(Boolean)
                              .join(', '),
                        })}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#2C3A52] hover:bg-slate-900 text-white text-xs font-bold"
                      >
                        <Navigation className="w-3.5 h-3.5" />
                        <span>{t('Navigate', 'নেভিগেট')}</span>
                      </a>

                      {phone && (
                        <a
                          href={`tel:${phone}`}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-teal-50 hover:bg-teal-100 text-teal-900 border border-teal-200 text-xs font-bold"
                        >
                          <PhoneCall className="w-3.5 h-3.5" />
                          <span>{phone}</span>
                        </a>
                      )}

                      {canEditOrders && (
                        <button
                          type="button"
                          onClick={() => {
                            setNoteTarget({
                              type: 'delivery',
                              id: o.id,
                              orderNumber: o.orderNumber || o.id,
                              customerName: o.customerName
                            });
                            setNoteText('');
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-800 border border-slate-200 text-xs font-semibold cursor-pointer"
                        >
                          <MessageSquarePlus className="w-3.5 h-3.5 text-[#115E59]" />
                          <span>{t('Log Follow-up', 'ফলো-আপ নোট')}</span>
                        </button>
                      )}

                      {canEditOrders && !isOut && !isDelivered && (
                        <button
                          type="button"
                          disabled={busyId === o.id}
                          onClick={() => handleDeliveryStatus(o, 'out_for_delivery')}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                        >
                          <Navigation className="w-3.5 h-3.5" />
                          <span>{t('Dispatch Local', 'ডিসপ্যাচ করুন')}</span>
                        </button>
                      )}

                      {canEditOrders && !isDelivered && (
                        <button
                          type="button"
                          disabled={busyId === o.id}
                          onClick={() => handleDeliveryStatus(o, 'delivered')}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#115E59] hover:bg-[#0F4C48] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>{t('Mark Hand-Delivered', 'ডেলিভারি সম্পন্ন')}</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Manual 4-Step Logistics Status Bar */}
                  {canEditOrders && (
                    <div className="pt-2.5 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                        {t('Manual Logistics Status:', 'লজিস্টিকস স্ট্যাটাস:')}
                      </span>
                      <div className="grid grid-cols-4 gap-1.5 w-full sm:w-auto">
                        {LOGISTICS_STATUS_STEPS.map((step) => {
                          const active = deriveLogisticsStatus(o) === step.value;
                          return (
                            <button
                              key={step.value}
                              type="button"
                              disabled={busyId === o.id}
                              onClick={() => handleManualLogisticsStatus(o, 'delivery', step.value)}
                              className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap ${
                                active
                                  ? step.activeBtnClass
                                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                              }`}
                            >
                              {step.labelEn}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Follow-up History Strip */}
                  {logs.length > 0 && (
                    <div className="pt-2.5 border-t border-slate-100 space-y-1">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        {t('Latest Delivery Follow-ups', 'সর্বশেষ ডেলিভারি ফলো-আপ')}
                      </div>
                      {logs.slice(0, 2).map((log: any) => (
                        <div
                          key={log.id}
                          className="text-[11px] text-slate-700 flex items-center justify-between gap-2 bg-teal-50/50 px-2.5 py-1.5 rounded-lg border border-teal-100"
                        >
                          <span>
                            <strong className="text-teal-900">{log.by}:</strong> {log.note}
                          </span>
                          <span className="text-[10px] text-slate-400 shrink-0 font-mono">
                            {new Date(log.timestamp).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit'
                            })}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Follow-up Note Modal */}
      {noteTarget && (
        <ModalShell
          onClose={() => setNoteTarget(null)}
          onSubmit={handleSaveFollowUpNote}
          maxWidthClass="max-w-md"
          title={t('Log Local Follow-up Note', 'লোকাল ফলো-আপ নোট যুক্ত করুন')}
          subtitle={`${noteTarget.orderNumber} • ${noteTarget.customerName}`}
          icon={
            <div className="w-8 h-8 rounded-lg bg-teal-50 border border-teal-200 text-[#115E59] flex items-center justify-center">
              <MessageSquarePlus className="w-4 h-4" />
            </div>
          }
          bodyClassName="p-5 space-y-4"
          footer={
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setNoteTarget(null)}
                className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
              >
                {t('Cancel', 'বাতিল')}
              </button>
              <button
                type="submit"
                disabled={savingNote}
                className="px-4 py-2 rounded-xl bg-[#115E59] hover:bg-[#0F4C48] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{t('Save Follow-up', 'সংরক্ষণ করুন')}</span>
              </button>
            </div>
          }
        >
          <div className="space-y-1.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
              {t('Quick Tap Presets', 'দ্রুত নোট নির্বাচন')}
            </span>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_FOLLOWUP_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setNoteText(preset)}
                  className="text-[11px] px-2.5 py-1 rounded-lg bg-slate-50 hover:bg-teal-50 text-slate-700 hover:text-teal-900 border border-slate-200 hover:border-teal-200 cursor-pointer text-left"
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          <textarea
            ref={noteTextRef}
            rows={3}
            value={noteText}
            onChange={(e) => setNoteText(e.target.value)}
            placeholder={t(
              'Write customer call outcome, landmark details, or rescheduled time...',
              'কাস্টমারের সাথে কথা বলার ফলাফল বা ঠিকানার নোট লিখুন...'
            )}
            className="w-full p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#115E59]"
          />
        </ModalShell>
      )}

      {/* Driver Slide-Over Route & Navigation Drawer */}
      {activeRouteStop && (() => {
        const { leg, item } = activeRouteStop;
        const isPickupStop = leg === 'pickup';
        const workshopInfo = {
          lat: shopLocation?.lat ?? shopSettings?.shopLat,
          lng: shopLocation?.lng ?? shopSettings?.shopLng,
          radiusKm: shopLocation?.radiusKm ?? shopSettings?.pickupServiceRadiusKm,
          name: shopLocation?.name ?? shopSettings?.shopName,
        };
        const deliveryDest = isPickupStop
          ? item.deliveryAddress
          : item.deliveryAddress || item.pickupAddress;
        const pickupStop = isPickupStop
          ? {
              lat: item.customerLat,
              lng: item.customerLng,
              label: item.customerName,
              formattedAddress: item.formattedAddress || item.address || item.area,
              streetAddress: item.address || item.area,
              routeSummary: item.pickupRouteSummary,
            }
          : item.pickupAddress
          ? {
              lat: item.pickupAddress.customerLat,
              lng: item.pickupAddress.customerLng,
              label: item.pickupAddress.fullName || item.customerName,
              formattedAddress:
                item.pickupAddress.formattedAddress ||
                [item.pickupAddress.streetAddress, item.pickupAddress.area].filter(Boolean).join(', '),
              streetAddress: item.pickupAddress.streetAddress,
              routeSummary: item.pickupRouteSummary || item.pickupAddress.routeSummary,
            }
          : undefined;

        const deliveryStop = deliveryDest
          ? {
              lat: deliveryDest.customerLat,
              lng: deliveryDest.customerLng,
              label: deliveryDest.fullName || item.customerName,
              formattedAddress:
                deliveryDest.formattedAddress ||
                [deliveryDest.streetAddress, deliveryDest.area, deliveryDest.district].filter(Boolean).join(', '),
              streetAddress: deliveryDest.streetAddress,
              routeSummary: item.deliveryRouteSummary || deliveryDest.routeSummary,
            }
          : undefined;

        const activeTarget = isPickupStop ? pickupStop : deliveryStop;
        const directNavUrl = buildGoogleMapsNavigationUrl({
          lat: activeTarget?.lat,
          lng: activeTarget?.lng,
          address: activeTarget?.formattedAddress || activeTarget?.streetAddress,
        });
        const workshopRouteUrl = buildGoogleMapsNavigationUrl(
          {
            lat: activeTarget?.lat,
            lng: activeTarget?.lng,
            address: activeTarget?.formattedAddress || activeTarget?.streetAddress,
          },
          workshopInfo.lat && workshopInfo.lng
            ? { lat: workshopInfo.lat, lng: workshopInfo.lng }
            : undefined
        );
        const stopPhone = isPickupStop
          ? item.customerPhone || item.phone
          : deliveryDest?.phone || item.customerPhone || item.pickupAddress?.phone;
        const stopOrderNumber = item.orderNumber || item.order_number || item.id;
        const stopOrderId = isPickupStop ? item.orderId || item.order_id || item.orderNumber : item.id;
        const currentLogistics = deriveLogisticsStatus(item);
        const currentMeta = getLogisticsStatusMeta(currentLogistics);

        return (
          <ViewportPortal>
            <div
              className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[1px] flex justify-end"
              onClick={() => setActiveRouteStop(null)}
            >
              <div
                className="w-full max-w-lg h-full bg-white shadow-2xl border-l border-slate-200 flex flex-col overflow-hidden"
                onClick={(e) => e.stopPropagation()}
              >
                {/* Drawer Header */}
                <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-start justify-between gap-3 shrink-0">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                          isPickupStop
                            ? 'bg-emerald-600 text-white'
                            : 'bg-[#2C3A52] text-white'
                        }`}
                      >
                        {isPickupStop ? t('Pickup Stop', 'পিকআপ স্টপ') : t('Delivery Stop', 'ডেলিভারি স্টপ')}
                      </span>
                      <span className="font-mono text-xs font-bold text-slate-800">{stopOrderNumber}</span>
                      <span className={`px-2 py-0.5 rounded border text-[10px] font-bold ${currentMeta.badgeClass}`}>
                        {currentMeta.labelEn}
                      </span>
                    </div>
                    <h2 className="text-base font-bold text-slate-950 mt-1 truncate">
                      {deliveryDest?.fullName && !isPickupStop ? deliveryDest.fullName : item.customerName}
                    </h2>
                  </div>

                  <button
                    type="button"
                    onClick={() => setActiveRouteStop(null)}
                    aria-label="Close route drawer"
                    className="p-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-600 cursor-pointer shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Drawer Body */}
                <div className="flex-1 overflow-y-auto p-5 space-y-4">
                  <OrderRouteMap
                    workshop={workshopInfo}
                    pickup={pickupStop}
                    delivery={deliveryStop}
                    defaultLeg={leg}
                    heightClass="h-[260px]"
                    onRoutesComputed={(res) => {
                      if (!stopOrderId) return;
                      const payload: {
                        pickupRouteSummary?: { distanceMeters: number; durationSeconds: number };
                        deliveryRouteSummary?: { distanceMeters: number; durationSeconds: number };
                      } = {};
                      if (res.pickupRoute) {
                        payload.pickupRouteSummary = {
                          distanceMeters: res.pickupRoute.distanceMeters,
                          durationSeconds: res.pickupRoute.durationSeconds,
                        };
                      }
                      if (res.deliveryRoute) {
                        payload.deliveryRouteSummary = {
                          distanceMeters: res.deliveryRoute.distanceMeters,
                          durationSeconds: res.deliveryRoute.durationSeconds,
                        };
                      }
                      if (payload.pickupRouteSummary || payload.deliveryRouteSummary) {
                        adminApi.saveOrderRouteMetrics(stopOrderId, payload).catch(() => {});
                      }
                    }}
                  />

                  {/* Address & Contact Summary */}
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2.5 text-xs">
                    <div className="flex items-start gap-2">
                      <MapPin className="w-4 h-4 text-[#115E59] shrink-0 mt-0.5" />
                      <div className="min-w-0 space-y-0.5">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                          {isPickupStop ? t('Pickup Address', 'পিকআপ ঠিকানা') : t('Delivery Address', 'ডেলিভারি ঠিকানা')}
                        </p>
                        <p className="font-bold text-slate-900 break-words">
                          {activeTarget?.streetAddress || activeTarget?.formattedAddress || 'Chattogram'}
                        </p>
                        {activeTarget?.formattedAddress &&
                          activeTarget.formattedAddress !== activeTarget.streetAddress && (
                            <p className="text-[11px] text-slate-600 break-words">
                              {activeTarget.formattedAddress}
                            </p>
                          )}
                      </div>
                    </div>

                    {isPickupStop && item.fabricNotes && (
                      <p className="text-[11px] text-slate-700 bg-white px-3 py-2 rounded-lg border border-slate-200">
                        <strong>{t('Fabric / Sample Note:', 'নোট:')}</strong> {item.fabricNotes}
                      </p>
                    )}

                    {stopPhone && (
                      <a
                        href={`tel:${stopPhone}`}
                        className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-teal-50 hover:bg-teal-100 text-teal-900 border border-teal-200 font-bold text-xs transition-colors"
                      >
                        <PhoneCall className="w-4 h-4" />
                        <span>
                          {t('Call Customer:', 'কাস্টমারকে কল করুন:')} {stopPhone}
                        </span>
                      </a>
                    )}
                  </div>

                  {/* Direct Google Maps Turn-by-Turn Navigation CTA */}
                  <div className="space-y-2">
                    <a
                      href={directNavUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`w-full min-h-[46px] inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-white font-bold text-sm shadow-xs transition-colors ${
                        isPickupStop
                          ? 'bg-emerald-600 hover:bg-emerald-700'
                          : 'bg-[#2C3A52] hover:bg-slate-900'
                      }`}
                    >
                      <Navigation className="w-4 h-4" />
                      <span>{t('Open in Google Maps Navigation', 'গুগল ম্যাপস নেভিগেশন চালু করুন')}</span>
                    </a>

                    <a
                      href={workshopRouteUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs transition-colors"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>{t('Preview Full Route from Workshop', 'ওয়ার্কশপ থেকে সম্পূর্ণ রুট দেখুন')}</span>
                    </a>
                  </div>

                  {/* Manual 4-Step Order Status Progression */}
                  {canEditOrders && (
                    <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-700">
                          {t('Update Order Status Manually', 'ম্যানুয়াল অর্ডার স্ট্যাটাস আপডেট')}
                        </span>
                        <span className={`px-2 py-0.5 rounded border text-[10px] font-bold ${currentMeta.badgeClass}`}>
                          {currentMeta.labelEn}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        {LOGISTICS_STATUS_STEPS.map((step) => {
                          const active = currentLogistics === step.value;
                          return (
                            <button
                              key={step.value}
                              type="button"
                              disabled={busyId === item.id}
                              onClick={() => handleManualLogisticsStatus(item, leg, step.value)}
                              className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-bold transition-colors cursor-pointer disabled:opacity-50 ${
                                active
                                  ? step.activeBtnClass
                                  : 'bg-slate-50 text-slate-800 border-slate-200 hover:bg-slate-100'
                              }`}
                            >
                              {step.labelEn}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </ViewportPortal>
        );
      })()}
    </div>
  );
};
