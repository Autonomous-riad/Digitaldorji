import React, { useEffect, useMemo, useState } from 'react';
import { adminApi } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useTailor } from '../../context/TailorContext';
import { hasPermission } from '../../utils/permissions';
import { toast } from 'sonner';
import {
  Truck,
  Search,
  MapPin,
  Phone,
  Calendar,
  CheckCircle2,
  User,
  RefreshCw,
  RotateCcw,
  Play,
  Tag,
  Navigation,
  Route as RouteIcon,
  Map as MapIcon,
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

type StatusFilter = 'all' | 'scheduled' | 'in_transit' | 'collected';
type KindFilter = 'all' | 'sample_garment' | 'fabric_and_sample' | 'own_fabric';
type SlotFilter = 'all' | 'morning' | 'afternoon' | 'evening';

const normalizeStatusKey = (rawStatus?: string): 'scheduled' | 'in_transit' | 'collected' => {
  const s = (rawStatus || '').toLowerCase();
  if (s === 'collected' || s === 'completed') return 'collected';
  if (s === 'in_transit' || s === 'enroute' || s === 'en_route') return 'in_transit';
  return 'scheduled';
};

const normalizeSlotKey = (pickup: any): 'morning' | 'afternoon' | 'evening' | 'other' => {
  const raw = String(pickup.slotKey || pickup.slot || pickup.preferredSlot || pickup.timeSlot || '').toLowerCase();
  if (raw.includes('morning') || raw.includes('10') || raw.includes('সকাল')) return 'morning';
  if (raw.includes('afternoon') || raw.includes('2') || raw.includes('দুপুর') || raw.includes('বিকাল')) return 'afternoon';
  if (raw.includes('evening') || raw.includes('6') || raw.includes('সন্ধ্যা')) return 'evening';
  return 'other';
};

const formatSlotLabel = (slotKey: string, fallbackRaw: string, t: (en: string, bn: string) => string) => {
  if (slotKey === 'morning') return t('Morning (10 AM - 1 PM)', 'সকাল (১০টা - ১টা)');
  if (slotKey === 'afternoon') return t('Afternoon (2 PM - 5 PM)', 'দুপুর (২টা - ৫টা)');
  if (slotKey === 'evening') return t('Evening (6 PM - 9 PM)', 'সন্ধ্যা (৬টা - ৯টা)');
  return fallbackRaw || t('Daytime', 'দিনের বেলা');
};

export const AdminPickups: React.FC<{ embedded?: boolean }> = ({ embedded = false }) => {
  const { user } = useAuth();
  const { t, shopSettings } = useTailor();
  const canEditOrders = hasPermission(user, 'orders', 'edit');

  const [pickups, setPickups] = useState<any[]>([]);
  const [staffList, setStaffList] = useState<any[]>([]);
  const [shopLocation, setShopLocation] = useState<{ lat: number; lng: number; radiusKm: number; name?: string } | null>(null);
  const [routeModalPickup, setRouteModalPickup] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [kindFilter, setKindFilter] = useState<KindFilter>('all');
  const [slotFilter, setSlotFilter] = useState<SlotFilter>('all');
  const [areaFilter, setAreaFilter] = useState<string>('all');
  const [unassignedOnly, setUnassignedOnly] = useState(false);

  // Rider assignment drafts keyed by pickup ID
  const [riderDrafts, setRiderDrafts] = useState<Record<string, string>>({});
  const [customRiderModes, setCustomRiderModes] = useState<Record<string, boolean>>({});

  const fetchPickups = async () => {
    setLoading(true);
    try {
      const [pickupsRes, staffRes] = await Promise.all([
        adminApi.getPickups(),
        adminApi.getStaff().catch(() => ({ staff: [] })),
      ]);
      const loadedPickups = pickupsRes.pickups || [];
      setPickups(loadedPickups);
      if (pickupsRes.shopLocation) setShopLocation(pickupsRes.shopLocation);
      setStaffList((staffRes.staff || []).filter((s: any) => s.active !== false && s.name));

      const initialDrafts: Record<string, string> = {};
      for (const p of loadedPickups) {
        initialDrafts[p.id] = p.assignedRider || '';
      }
      setRiderDrafts(initialDrafts);
    } catch (err) {
      console.error('Failed to load pickups:', err);
      toast.error(t('Could not load pickup queue.', 'পিকআপ তালিকা লোড করা যায়নি।'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPickups();
  }, []);

  const staffRiderNames = useMemo(() => {
    const ridersFirst = [...staffList].sort((a, b) => {
      const aIsRider = /rider|delivery|pickup|courier/i.test(String(a.role || ''));
      const bIsRider = /rider|delivery|pickup|courier/i.test(String(b.role || ''));
      if (aIsRider !== bIsRider) return aIsRider ? -1 : 1;
      return String(a.name).localeCompare(String(b.name));
    });
    return Array.from(new Set(ridersFirst.map((s) => String(s.name).trim()).filter(Boolean)));
  }, [staffList]);

  const areaOptions = useMemo(() => {
    const set = new Set<string>();
    for (const p of pickups) {
      const a = String(p.zoneName || p.area || '').trim();
      if (a) set.add(a);
    }
    for (const z of shopSettings?.freePickupZones || []) {
      if (z?.nameEn) set.add(z.nameEn.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [pickups, shopSettings?.freePickupZones]);

  const summary = useMemo(() => {
    let scheduled = 0;
    let inTransit = 0;
    let collected = 0;
    let unassigned = 0;

    for (const p of pickups) {
      const st = normalizeStatusKey(p.status);
      if (st === 'collected') collected += 1;
      else if (st === 'in_transit') inTransit += 1;
      else scheduled += 1;

      if (!String(p.assignedRider || '').trim()) {
        unassigned += 1;
      }
    }

    return {
      total: pickups.length,
      scheduled,
      inTransit,
      collected,
      unassigned,
    };
  }, [pickups]);

  const filteredPickups = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return pickups.filter((p) => {
      const st = normalizeStatusKey(p.status);
      if (statusFilter !== 'all' && st !== statusFilter) return false;

      const kind = p.pickupKind || 'own_fabric';
      if (kindFilter !== 'all' && kind !== kindFilter) return false;

      const slotK = normalizeSlotKey(p);
      if (slotFilter !== 'all' && slotK !== slotFilter) return false;

      const pickupArea = String(p.zoneName || p.area || '').trim();
      if (areaFilter !== 'all' && pickupArea.toLowerCase() !== areaFilter.toLowerCase()) return false;

      if (unassignedOnly && String(p.assignedRider || '').trim() !== '') return false;

      if (q) {
        const haystack = [
          p.orderNumber,
          p.customerName,
          p.customerPhone,
          p.phone,
          p.address,
          p.area,
          p.zoneName,
          p.sampleTagNumber,
          p.assignedRider,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [pickups, searchQuery, statusFilter, kindFilter, slotFilter, areaFilter, unassignedOnly]);

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    statusFilter !== 'all' ||
    kindFilter !== 'all' ||
    slotFilter !== 'all' ||
    areaFilter !== 'all' ||
    unassignedOnly;

  const resetFilters = () => {
    setSearchQuery('');
    setStatusFilter('all');
    setKindFilter('all');
    setSlotFilter('all');
    setAreaFilter('all');
    setUnassignedOnly(false);
  };

  const handleUpdateStatus = async (id: string, status: string) => {
    if (!canEditOrders) return;
    setUpdatingId(id);
    try {
      await adminApi.updatePickup(id, status);
      setPickups((prev) => prev.map((p) => (p.id === id ? { ...p, status } : p)));
      toast.success(
        status === 'collected'
          ? t('Pickup marked collected and synced to order.', 'পিকআপ সংগৃহীত হিসেবে আপডেট হয়েছে।')
          : t('Rider marked en route for pickup.', 'রাইডার রওনা হয়েছে হিসেবে আপডেট হয়েছে।')
      );
    } catch (err) {
      console.error('Failed to update pickup status:', err);
      toast.error(t('Failed to update pickup status.', 'পিকআপ স্ট্যাটাস আপডেট করা যায়নি।'));
    } finally {
      setUpdatingId(null);
    }
  };

  const handleManualLogisticsStatus = async (pickup: any, nextStatus: LogisticsStatus) => {
    if (!canEditOrders) return;
    const targetOrderId = pickup.orderId || pickup.order_id || pickup.orderNumber;
    if (!targetOrderId) return;
    setUpdatingId(pickup.id);
    try {
      await adminApi.updateLogisticsStatus(targetOrderId, {
        logisticsStatus: nextStatus,
        leg: 'pickup',
      });
      const mappedPickupStatus =
        nextStatus === 'picked_up' || nextStatus === 'delivered'
          ? 'collected'
          : nextStatus === 'on_the_way'
          ? 'in_transit'
          : 'scheduled';
      setPickups((prev) =>
        prev.map((item) =>
          item.id === pickup.id
            ? { ...item, logisticsStatus: nextStatus, status: mappedPickupStatus }
            : item
        )
      );
      const meta = getLogisticsStatusMeta(nextStatus);
      toast.success(t(`Updated to ${meta.labelEn}`, `স্ট্যাটাস "${meta.labelBn}" হয়েছে`));
    } catch (err) {
      console.error('Failed to update logistics status:', err);
      toast.error(t('Failed to update status.', 'স্ট্যাটাস আপডেট করা যায়নি।'));
    } finally {
      setUpdatingId(null);
    }
  };

  const handleAssignRider = async (pickup: any) => {
    if (!canEditOrders) return;
    const targetRider = (riderDrafts[pickup.id] || '').trim();
    setUpdatingId(pickup.id);
    try {
      await adminApi.updatePickup(pickup.id, undefined, targetRider);
      setPickups((prev) =>
        prev.map((p) => (p.id === pickup.id ? { ...p, assignedRider: targetRider } : p))
      );
      setCustomRiderModes((prev) => ({ ...prev, [pickup.id]: false }));
      toast.success(
        targetRider
          ? t(`Assigned ${targetRider} to ${pickup.orderNumber}.`, `${pickup.orderNumber}-এ ${targetRider} নির্ধারিত হয়েছে।`)
          : t(`Cleared rider on ${pickup.orderNumber}.`, `${pickup.orderNumber} থেকে রাইডার সরানো হয়েছে।`)
      );
    } catch (err) {
      console.error('Failed to assign rider:', err);
      toast.error(t('Could not assign rider.', 'রাইডার নির্ধারণ করা যায়নি।'));
    } finally {
      setUpdatingId(null);
    }
  };

  const getKindLabel = (kind?: string) => {
    if (kind === 'sample_garment') return t('Sample Garment', 'স্যাম্পল পোশাক');
    if (kind === 'fabric_and_sample') return t('Own Fabric + Sample', 'নিজস্ব কাপড় + স্যাম্পল');
    return t('Own Fabric', 'নিজস্ব কাপড়');
  };

  return (
    <div className="space-y-5">
      {!embedded ? (
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold font-serif-title text-purple-950 flex items-center gap-2">
              <Truck className="w-5 h-5 text-purple-900" />
              <span>{t('Doorstep Fabric & Sample Pickups', 'ডোরস্টেপ কাপড় ও স্যাম্পল পিকআপ')}</span>
            </h1>
            <p className="text-xs text-purple-950/75 mt-1">
              {t(
                'Filter incoming Sample Garment and Own Fabric collection requests, assign local riders, and track collection status.',
                'স্যাম্পল পোশাক ও নিজস্ব কাপড় সংগ্রহের অনুরোধ ফিল্টার করুন, রাইডার নির্ধারণ করুন এবং সংগ্রহের অবস্থা ট্র্যাক করুন।'
              )}
            </p>
          </div>

          <button
            type="button"
            onClick={fetchPickups}
            className="px-3 py-2 bg-white hover:bg-cream-100 text-purple-950 rounded-xl border border-cream-300 cursor-pointer flex items-center gap-1.5 text-xs font-semibold shadow-2xs whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{t('Refresh', 'রিফ্রেশ')}</span>
          </button>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs text-purple-950/75 font-medium">
            {t(
              'Assign local riders to Sample Garment and Own Fabric doorstep pickups, filter by zone or slot, and mark collections received.',
              'স্যাম্পল পোশাক ও নিজস্ব কাপড় পিকআপে রাইডার নির্ধারণ করুন, এলাকা বা স্লট অনুযায়ী ফিল্টার করুন এবং সংগ্রহ সম্পন্ন করুন।'
            )}
          </p>
          <button
            type="button"
            onClick={fetchPickups}
            className="px-3 py-1.5 bg-white hover:bg-cream-200 text-purple-950 rounded-xl border border-cream-300 cursor-pointer flex items-center gap-1.5 text-xs font-semibold shadow-2xs whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-purple-950 ${loading ? 'animate-spin' : ''}`} />
            <span>{t('Refresh', 'রিফ্রেশ')}</span>
          </button>
        </div>
      )}

      {/* Compact Operational Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className="bg-white rounded-xl border border-slate-200 px-3.5 py-2.5">
          <div className="text-[11px] text-slate-600 font-medium">{t('Total Requests', 'মোট পিকআপ')}</div>
          <div className="text-lg font-bold font-mono tabular-nums text-slate-950 mt-0.5">{summary.total}</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 px-3.5 py-2.5">
          <div className="text-[11px] text-slate-600 font-medium">{t('Scheduled', 'নির্ধারিত')}</div>
          <div className="text-lg font-bold font-mono tabular-nums text-amber-800 mt-0.5">{summary.scheduled}</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 px-3.5 py-2.5">
          <div className="text-[11px] text-slate-600 font-medium">{t('Rider En Route', 'রাইডার পথে')}</div>
          <div className="text-lg font-bold font-mono tabular-nums text-indigo-700 mt-0.5">{summary.inTransit}</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 px-3.5 py-2.5">
          <div className="text-[11px] text-slate-600 font-medium">{t('Collected', 'সংগৃহীত')}</div>
          <div className="text-lg font-bold font-mono tabular-nums text-emerald-700 mt-0.5">{summary.collected}</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 px-3.5 py-2.5 col-span-2 sm:col-span-1">
          <div className="text-[11px] text-slate-600 font-medium">{t('Needs Rider', 'রাইডার বাকি')}</div>
          <div className={`text-lg font-bold font-mono tabular-nums mt-0.5 ${summary.unassigned > 0 ? 'text-rose-700' : 'text-slate-900'}`}>
            {summary.unassigned}
          </div>
        </div>
      </div>

      {/* Search & Operational Filters */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 shadow-xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 text-xs">
          {/* Search */}
          <div className="relative lg:col-span-4">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('Search order #, customer, phone, area, rider...', 'অর্ডার #, নাম, ফোন, এলাকা, রাইডার খুঁজুন...')}
              className="w-full pl-8 pr-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-purple-800"
            />
          </div>

          {/* Pickup Kind */}
          <select
            value={kindFilter}
            onChange={(e) => setKindFilter(e.target.value as KindFilter)}
            className="lg:col-span-3 px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 font-semibold cursor-pointer"
          >
            <option value="all">{t('All Pickup Types', 'সকল পিকআপ ধরন')}</option>
            <option value="sample_garment">{t('Sample Garment Only', 'শুধু স্যাম্পল পোশাক')}</option>
            <option value="fabric_and_sample">{t('Own Fabric + Sample', 'নিজস্ব কাপড় + স্যাম্পল')}</option>
            <option value="own_fabric">{t('Own Fabric Only', 'শুধু নিজস্ব কাপড়')}</option>
          </select>

          {/* Slot */}
          <select
            value={slotFilter}
            onChange={(e) => setSlotFilter(e.target.value as SlotFilter)}
            className="lg:col-span-2 px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 font-semibold cursor-pointer"
          >
            <option value="all">{t('All Slots', 'সকল স্লট')}</option>
            <option value="morning">{t('Morning', 'সকাল')}</option>
            <option value="afternoon">{t('Afternoon', 'দুপুর')}</option>
            <option value="evening">{t('Evening', 'সন্ধ্যা')}</option>
          </select>

          {/* Area */}
          <select
            value={areaFilter}
            onChange={(e) => setAreaFilter(e.target.value)}
            className="lg:col-span-3 px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 font-semibold cursor-pointer"
          >
            <option value="all">{t('All Pickup Areas', 'সকল পিকআপ এলাকা')}</option>
            {areaOptions.map((areaName) => (
              <option key={areaName} value={areaName}>
                {areaName}
              </option>
            ))}
          </select>
        </div>

        {/* Status Tabs + Result Count */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {(
              [
                { id: 'all', label: t('All', 'সকল'), count: summary.total },
                { id: 'scheduled', label: t('Scheduled', 'নির্ধারিত'), count: summary.scheduled },
                { id: 'in_transit', label: t('En Route', 'পথে'), count: summary.inTransit },
                { id: 'collected', label: t('Collected', 'সংগৃহীত'), count: summary.collected },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1 rounded-lg font-semibold border cursor-pointer transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                  statusFilter === tab.id
                    ? 'bg-purple-950 text-cream-50 border-purple-950'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {tab.label} ({tab.count})
              </button>
            ))}
            <button
              type="button"
              onClick={() => setUnassignedOnly((prev) => !prev)}
              className={`px-3 py-1 rounded-lg font-semibold border cursor-pointer transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                unassignedOnly
                  ? 'bg-rose-700 text-white border-rose-700'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {t('Needs Rider', 'রাইডার বাকি')} ({summary.unassigned})
            </button>
          </div>

          <div className="flex items-center gap-2 text-[11px] text-slate-600 tabular-nums">
            <span>
              {t(`Showing ${filteredPickups.length} of ${pickups.length}`, `মোট ${pickups.length}টির মধ্যে ${filteredPickups.length}টি`)}
            </span>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold border border-slate-200 flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3 h-3" />
                <span>{t('Reset', 'রিসেট')}</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {loading ? (
        <div className="p-8 text-center text-xs font-semibold text-purple-950/70">
          {t('Loading pickup requests...', 'পিকআপ তালিকা লোড হচ্ছে...')}
        </div>
      ) : pickups.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-2 shadow-xs">
          <Truck className="w-8 h-8 text-purple-900/40 mx-auto" />
          <p className="text-sm font-bold text-purple-950">
            {t('No fabric or sample pickups scheduled right now', 'বর্তমানে কোনো কাপড় বা স্যাম্পল পিকআপ শিডিউল নেই')}
          </p>
          <p className="text-xs text-purple-950/65">
            {t(
              'New Sample Garment and Own Fabric collection requests from customers will appear here automatically.',
              'গ্রাহকদের নতুন স্যাম্পল ও কাপড় সংগ্রহের অনুরোধ এখানে স্বয়ংক্রিয়ভাবে দেখাবে।'
            )}
          </p>
        </div>
      ) : filteredPickups.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-3 shadow-xs">
          <p className="text-sm font-bold text-slate-900">
            {t('No pickups match your active filters.', 'আপনার ফিল্টারের সাথে কোনো পিকআপ মেলেনি।')}
          </p>
          <button
            type="button"
            onClick={resetFilters}
            className="px-4 py-2 rounded-xl bg-purple-950 text-cream-50 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{t('Reset All Filters', 'সব ফিল্টার রিসেট করুন')}</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredPickups.map((p) => {
            const st = normalizeStatusKey(p.status);
            const slotKey = normalizeSlotKey(p);
            const isBusy = updatingId === p.id;
            const currentAssigned = String(p.assignedRider || '').trim();
            const draftRider = riderDrafts[p.id] ?? currentAssigned;
            const isCustomMode =
              customRiderModes[p.id] ||
              (draftRider !== '' && !staffRiderNames.includes(draftRider));
            const riderDirty = draftRider.trim() !== currentAssigned;

            return (
              <div key={p.id} className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-3.5 shadow-xs flex flex-col justify-between">
                <div className="space-y-3">
                  {/* Card Header */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-[11px] text-slate-600 flex-wrap">
                        <span className="font-mono font-bold text-indigo-700">{p.orderNumber}</span>
                        <span>·</span>
                        <span className="font-semibold text-purple-900">{getKindLabel(p.pickupKind)}</span>
                      </div>
                      <h3 className="text-base font-bold text-slate-950 mt-0.5 truncate">{p.customerName}</h3>
                    </div>

                    <span
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold uppercase border whitespace-nowrap shrink-0 ${
                        st === 'collected'
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : st === 'in_transit'
                          ? 'bg-indigo-50 text-indigo-800 border-indigo-200'
                          : 'bg-amber-50 text-amber-800 border-amber-200'
                      }`}
                    >
                      {st === 'collected'
                        ? t('Collected', 'সংগৃহীত')
                        : st === 'in_transit'
                        ? t('En Route', 'পথে')
                        : t('Scheduled', 'নির্ধারিত')}
                    </span>
                  </div>

                  {/* Metadata */}
                  <div className="space-y-1.5 text-xs text-slate-700">
                    <div className="flex items-center gap-2">
                      <Phone className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                      <span className="font-mono tabular-nums font-semibold text-slate-900">
                        {p.customerPhone || p.phone || '-'}
                      </span>
                    </div>
                    <div className="flex items-start gap-2">
                      <MapPin className="w-3.5 h-3.5 text-slate-500 shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <span>
                          <strong className="text-slate-900 font-semibold">{p.zoneName || p.area || shopSettings?.shopArea || 'Oxygen, Chattogram'}</strong>
                          {' · '}
                          {p.address}
                        </span>
                        {p.formattedAddress && p.formattedAddress !== p.address && (
                          <p className="text-[11px] text-slate-500 mt-0.5">{p.formattedAddress}</p>
                        )}
                      </div>
                    </div>
                    {(typeof p.customerLat === 'number' && typeof p.customerLng === 'number') && (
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
                        <span className="font-mono text-[10px] text-slate-500 tabular-nums">
                          {p.customerLat.toFixed(5)}, {p.customerLng.toFixed(5)}
                        </span>
                      </div>
                    )}
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => setRouteModalPickup(p)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800 text-[11px] font-bold cursor-pointer"
                      >
                        <MapIcon className="w-3 h-3 text-emerald-700" />
                        <span>{t('View Route Map', 'রুট ম্যাপ দেখুন')}</span>
                      </button>
                      <a
                        href={buildGoogleMapsNavigationUrl({
                          lat: p.customerLat,
                          lng: p.customerLng,
                          address: p.formattedAddress || p.address,
                        })}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold"
                      >
                        <Navigation className="w-3 h-3" />
                        <span>{t('Navigate', 'নেভিগেট')}</span>
                      </a>
                    </div>
                    <div className="flex items-center gap-2">
                      <Calendar className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                      <span className="tabular-nums">
                        {p.scheduledDate || p.preferredDate || t('Today', 'আজ')} ·{' '}
                        {formatSlotLabel(slotKey, p.slot || p.preferredSlot || '', t)}
                      </span>
                    </div>
                  </div>

                  {/* Sample / Fabric Note & Sample Pictures */}
                  <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-200 text-xs space-y-2">
                    {(p.pickupKind === 'sample_garment' || p.pickupKind === 'fabric_and_sample') && (
                      <div className="flex items-center gap-1.5 text-[11px] font-semibold text-purple-950">
                        <Tag className="w-3 h-3 text-purple-800 shrink-0" />
                        <span>
                          {p.sampleTagNumber
                            ? `${t('Sample Tag', 'স্যাম্পল ট্যাগ')}: ${p.sampleTagNumber}`
                            : t('Sample Pickup Item', 'স্যাম্পল পিকআপ')}
                        </span>
                      </div>
                    )}
                    <p className="text-slate-800 font-medium leading-snug">
                      {p.sampleGarmentDescription && p.pickupKind === 'sample_garment'
                        ? p.sampleGarmentDescription
                        : p.fabricNotes || p.notes || t('Customer providing fabric/sample', 'গ্রাহক কাপড়/স্যাম্পল দিচ্ছেন')}
                    </p>
                    {Array.isArray(p.samplePhotos) && p.samplePhotos.length > 0 && (
                      <div className="space-y-1 pt-1">
                        <p className="text-[10px] font-bold uppercase tracking-wide text-purple-900">
                          {t('Sample Photos', 'স্যাম্পলের ছবি')} ({p.samplePhotos.length})
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {p.samplePhotos.map((src: string, idx: number) => (
                            <img
                              key={`sample-${idx}`}
                              src={src}
                              alt={`Sample ${idx + 1}`}
                              className="w-12 h-12 rounded-lg object-cover border border-slate-300 bg-white"
                            />
                          ))}
                        </div>
                      </div>
                    )}
                    {Array.isArray(p.fabricPhotos) && p.fabricPhotos.length > 0 && (
                      <div className="space-y-1 pt-1">
                        <p className="text-[10px] font-bold uppercase tracking-wide text-emerald-900">
                          {t('Own Fabric Photos', 'নিজস্ব কাপড়ের ছবি')} ({p.fabricPhotos.length})
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {p.fabricPhotos.map((src: string, idx: number) => (
                            <img
                              key={`fabric-${idx}`}
                              src={src}
                              alt={`Own Fabric ${idx + 1}`}
                              className="w-12 h-12 rounded-lg object-cover border border-emerald-300 bg-white"
                            />
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Rider Assignment & Workflow Actions */}
                <div className="pt-3 border-t border-slate-200 space-y-2.5 text-xs">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 text-slate-700 font-medium">
                        <User className="w-3.5 h-3.5 text-indigo-700 shrink-0" />
                        <span>
                          {t('Rider:', 'রাইডার:')}{' '}
                          <strong className={currentAssigned ? 'text-slate-950 font-bold' : 'text-rose-700 font-bold'}>
                            {currentAssigned || t('Unassigned', 'নির্ধারিত নয়')}
                          </strong>
                        </span>
                      </span>
                    </div>

                    {canEditOrders && st !== 'collected' && (
                      <div className="flex items-center gap-1.5">
                        {!isCustomMode && staffRiderNames.length > 0 ? (
                          <select
                            value={draftRider}
                            onChange={(e) => {
                              const val = e.target.value;
                              if (val === '__custom__') {
                                setCustomRiderModes((prev) => ({ ...prev, [p.id]: true }));
                                setRiderDrafts((prev) => ({ ...prev, [p.id]: '' }));
                              } else {
                                setRiderDrafts((prev) => ({ ...prev, [p.id]: val }));
                              }
                            }}
                            disabled={isBusy}
                            className="flex-1 min-w-0 px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-xs text-slate-900 font-medium cursor-pointer"
                          >
                            <option value="">{t('Select rider...', 'রাইডার নির্বাচন করুন...')}</option>
                            {staffRiderNames.map((name) => (
                              <option key={name} value={name}>
                                {name}
                              </option>
                            ))}
                            <option value="__custom__">{t('+ Type custom rider name', '+ কাস্টম রাইডার নাম লিখুন')}</option>
                          </select>
                        ) : (
                          <div className="flex-1 flex items-center gap-1 min-w-0">
                            <input
                              type="text"
                              value={draftRider}
                              onChange={(e) => setRiderDrafts((prev) => ({ ...prev, [p.id]: e.target.value }))}
                              placeholder={t('Enter rider name', 'রাইডারের নাম লিখুন')}
                              disabled={isBusy}
                              className="flex-1 min-w-0 px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-xs text-slate-900"
                            />
                            {staffRiderNames.length > 0 && (
                              <button
                                type="button"
                                onClick={() => {
                                  setCustomRiderModes((prev) => ({ ...prev, [p.id]: false }));
                                  setRiderDrafts((prev) => ({ ...prev, [p.id]: currentAssigned }));
                                }}
                                className="px-2 py-1.5 text-[11px] text-slate-600 hover:text-slate-900 border border-slate-200 rounded-lg cursor-pointer shrink-0"
                              >
                                {t('List', 'তালিকা')}
                              </button>
                            )}
                          </div>
                        )}

                        <button
                          type="button"
                          disabled={isBusy || !riderDirty}
                          onClick={() => handleAssignRider(p)}
                          className="px-2.5 py-1.5 bg-purple-950 hover:bg-purple-900 disabled:opacity-45 text-cream-50 rounded-lg text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0"
                        >
                          {t('Assign', 'নির্ধারণ')}
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Manual 4-Step Logistics Status Bar */}
                  {canEditOrders && (
                    <div className="pt-2 border-t border-slate-100 space-y-1.5">
                      <div className="flex items-center justify-between text-[10px] font-bold uppercase text-slate-500">
                        <span>{t('Manual Logistics Status', 'লজিস্টিকস স্ট্যাটাস')}</span>
                        <span className={`px-1.5 py-0.5 rounded border ${getLogisticsStatusMeta(deriveLogisticsStatus(p)).badgeClass}`}>
                          {getLogisticsStatusMeta(deriveLogisticsStatus(p)).labelEn}
                        </span>
                      </div>
                      <div className="grid grid-cols-4 gap-1">
                        {LOGISTICS_STATUS_STEPS.map((step) => {
                          const active = deriveLogisticsStatus(p) === step.value;
                          return (
                            <button
                              key={step.value}
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleManualLogisticsStatus(p, step.value)}
                              className={`px-1.5 py-1.5 rounded-lg border text-[10px] font-bold transition-colors cursor-pointer disabled:opacity-50 truncate ${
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

                  {/* Status Actions */}
                  <div className="flex items-center justify-end gap-2 pt-1">
                    {st === 'collected' ? (
                      <span className="text-[11px] text-emerald-700 font-bold flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                        {p.pickupKind === 'sample_garment'
                          ? t('Sample Received at Atelier', 'স্যাম্পল কারখানায় প্রাপ্ত')
                          : t('Received at Atelier', 'কাপড় কারখানায় প্রাপ্ত')}
                      </span>
                    ) : canEditOrders ? (
                      <>
                        {st === 'scheduled' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleUpdateStatus(p.id, 'in_transit')}
                            className="px-3 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 rounded-xl text-xs font-semibold flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
                          >
                            <Play className="w-3 h-3" />
                            <span>{t('Start Pickup', 'পিকআপ শুরু')}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleUpdateStatus(p.id, 'collected')}
                          className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-semibold flex items-center gap-1 cursor-pointer transition-colors shadow-xs whitespace-nowrap shrink-0 disabled:opacity-50"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>{t('Mark Collected', 'সংগৃহীত')}</span>
                        </button>
                      </>
                    ) : null}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Interactive Pickup & Delivery Route Map Modal */}
      {routeModalPickup && (
        <ModalShell
          onClose={() => setRouteModalPickup(null)}
          maxWidthClass="max-w-2xl"
          title={`${t('Pickup Route:', 'পিকআপ রুট:')} ${routeModalPickup.orderNumber} · ${routeModalPickup.customerName}`}
          bodyClassName="p-4 space-y-3"
        >
          <OrderRouteMap
            workshop={{
              lat: shopLocation?.lat ?? shopSettings?.shopLat,
              lng: shopLocation?.lng ?? shopSettings?.shopLng,
              radiusKm: shopLocation?.radiusKm ?? shopSettings?.pickupServiceRadiusKm,
              name: shopLocation?.name ?? shopSettings?.shopName,
            }}
            pickup={{
              lat: routeModalPickup.customerLat,
              lng: routeModalPickup.customerLng,
              label: routeModalPickup.customerName,
              formattedAddress: routeModalPickup.formattedAddress || routeModalPickup.address,
              streetAddress: routeModalPickup.address,
              routeSummary: routeModalPickup.pickupRouteSummary,
            }}
            delivery={
              routeModalPickup.deliveryAddress
                ? {
                    lat: routeModalPickup.deliveryAddress.customerLat,
                    lng: routeModalPickup.deliveryAddress.customerLng,
                    label: routeModalPickup.deliveryAddress.fullName || routeModalPickup.customerName,
                    formattedAddress:
                      routeModalPickup.deliveryAddress.formattedAddress ||
                      [
                        routeModalPickup.deliveryAddress.streetAddress,
                        routeModalPickup.deliveryAddress.area,
                      ]
                        .filter(Boolean)
                        .join(', '),
                    streetAddress: routeModalPickup.deliveryAddress.streetAddress,
                    routeSummary: routeModalPickup.deliveryRouteSummary,
                  }
                : undefined
            }
            defaultLeg="pickup"
            heightClass="h-[300px]"
          />
        </ModalShell>
      )}
    </div>
  );
};
