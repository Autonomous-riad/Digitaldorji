import React, { useEffect, useMemo, useState } from 'react';
import { adminApi } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useTailor } from '../../context/TailorContext';
import { hasPermission } from '../../utils/permissions';
import { toBengaliNumerals } from '../../utils/currency';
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
  SlidersHorizontal,
  ChevronDown,
  ChevronUp,
  X,
  ZoomIn
} from 'lucide-react';
import { ModalShell } from '../common/ModalShell';
import { AdminActionConfirmModal } from './AdminActionConfirmModal';
import { OrderRouteMap } from '../maps/OrderRouteMap';
import {
  buildGoogleMapsNavigationUrl,
  formatRouteDuration,
} from '../../utils/googleMapsLinks';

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

export const AdminPickups: React.FC<{
  embedded?: boolean;
  onActiveCountChange?: (count: number) => void;
}> = ({ embedded = false, onActiveCountChange }) => {
  const { user } = useAuth();
  const { lang, t, shopSettings } = useTailor();
  const canEditOrders = user?.role === 'admin' || hasPermission(user, 'orders', 'edit');
  const canViewStaff = hasPermission(user, 'staff', 'view');

  const isBn = lang === 'bn';
  const fmtNum = (val: number | string) => (isBn ? toBengaliNumerals(val) : String(val));

  const [pickups, setPickups] = useState<any[]>([]);
  const [staffList, setStaffList] = useState<any[]>([]);
  const [shopLocation, setShopLocation] = useState<{ lat: number; lng: number; radiusKm: number; name?: string } | null>(null);
  const [routeModalPickup, setRouteModalPickup] = useState<any | null>(null);
  const [photoPreview, setPhotoPreview] = useState<{ src: string; title: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [pendingPickupConfirm, setPendingPickupConfirm] = useState<{
    id: string;
    orderNumber: string;
    fromStatus: 'scheduled' | 'in_transit' | 'collected';
    nextStatus: 'scheduled' | 'in_transit' | 'collected';
  } | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [kindFilter, setKindFilter] = useState<KindFilter>('all');
  const [slotFilter, setSlotFilter] = useState<SlotFilter>('all');
  const [areaFilter, setAreaFilter] = useState<string>('all');
  const [unassignedOnly, setUnassignedOnly] = useState(false);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  // Rider assignment drafts keyed by pickup ID
  const [riderDrafts, setRiderDrafts] = useState<Record<string, string>>({});
  const [customRiderModes, setCustomRiderModes] = useState<Record<string, boolean>>({});

  const fetchPickups = async () => {
    setLoading(true);
    try {
      const [pickupsRes, staffRes] = await Promise.all([
        adminApi.getPickups(),
        canViewStaff ? adminApi.getStaff().catch(() => ({ staff: [] })) : Promise.resolve({ staff: [] }),
      ]);
      const loadedPickups = pickupsRes.pickups || [];
      setPickups(loadedPickups);
      if (pickupsRes.shopLocation) setShopLocation(pickupsRes.shopLocation);

      const mergedStaff = [
        ...(pickupsRes.riders || []),
        ...((staffRes as any)?.staff || []),
      ].filter((s: any) => s && s.active !== false && s.name);
      const uniqueByName = Array.from(
        new Map(mergedStaff.map((s: any) => [String(s.name).trim(), s])).values()
      );
      setStaffList(uniqueByName);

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
  }, [canViewStaff]);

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

  useEffect(() => {
    if (!loading) {
      onActiveCountChange?.(summary.scheduled + summary.inTransit);
    }
  }, [loading, summary.scheduled, summary.inTransit, onActiveCountChange]);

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

  const activeDropdownFilterCount =
    (kindFilter !== 'all' ? 1 : 0) +
    (slotFilter !== 'all' ? 1 : 0) +
    (areaFilter !== 'all' ? 1 : 0) +
    (unassignedOnly ? 1 : 0);

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    statusFilter !== 'all' ||
    activeDropdownFilterCount > 0;

  const resetFilters = () => {
    setSearchQuery('');
    setStatusFilter('all');
    setKindFilter('all');
    setSlotFilter('all');
    setAreaFilter('all');
    setUnassignedOnly(false);
  };

  const pickupStatusLabel = (s: 'scheduled' | 'in_transit' | 'collected') =>
    s === 'collected'
      ? t('Fabric Collected / Received', 'কাপড় সংগৃহীত')
      : s === 'in_transit'
      ? t('Rider En Route (Pickup)', 'রাইডার পিকআপের পথে')
      : t('Pickup Scheduled', 'পিকআপ নির্ধারিত');

  const handleUpdateStatus = (id: string, status: 'scheduled' | 'in_transit' | 'collected') => {
    if (!canEditOrders) return;
    const pickup = pickups.find((p) => p.id === id);
    setPendingPickupConfirm({
      id,
      orderNumber: pickup?.orderNumber || id,
      fromStatus: normalizeStatusKey(pickup?.status),
      nextStatus: status,
    });
  };

  const executeUpdateStatus = async () => {
    if (!pendingPickupConfirm || !canEditOrders) return;
    const { id, nextStatus: status } = pendingPickupConfirm;
    setUpdatingId(id);
    try {
      const res: any = await adminApi.updatePickup(id, status);
      if (res?.workshopStagePreserved) {
        toast.info(
          t(
            'Pickup log updated. Order is already in workshop/delivery, so its stage was safely kept.',
            'পিকআপ লগ আপডেট হয়েছে। অর্ডার ইতোমধ্যে ওয়ার্কশপ বা ডেলিভারিতে থাকায় মূল ধাপ নিরাপদে অপরিবর্তিত রাখা হয়েছে।'
          )
        );
      } else {
        toast.success(
          status === 'collected'
            ? t('Pickup marked collected and synced to workshop.', 'পিকআপ সংগৃহীত — অর্ডার ওয়ার্কশপে পাঠানো হয়েছে।')
            : status === 'in_transit'
            ? t('Rider marked en route for pickup.', 'রাইডার রওনা হয়েছেন হিসেবে আপডেট হয়েছে।')
            : t('Pickup reverted to scheduled.', 'পিকআপ নির্ধারিত অবস্থায় ফেরানো হয়েছে।')
        );
      }
      setPendingPickupConfirm(null);
      await fetchPickups();
    } catch (err: any) {
      console.error('Failed to update pickup status:', err);
      toast.error(err?.message || t('Failed to update pickup status.', 'পিকআপ স্ট্যাটাস আপডেট করা যায়নি।'));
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
          ? t(`Assigned ${targetRider} to ${pickup.orderNumber}.`, `${pickup.orderNumber}-এ ${targetRider}-কে নির্ধারণ করা হয়েছে।`)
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
    <div className="space-y-4 sm:space-y-5">
      {!embedded ? (
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold font-serif-title text-[#0F172A] flex items-center gap-2">
              <Truck className="w-5 h-5 text-[#1E293B]" />
              <span>{t('Doorstep Fabric & Sample Pickups', 'ডোরস্টেপ কাপড় ও স্যাম্পল পিকআপ')}</span>
            </h1>
            <p className="text-xs text-[#475569] mt-1">
              {t(
                'Filter incoming Sample Garment and Own Fabric collection requests, assign local riders, and track collection status.',
                'স্যাম্পল পোশাক ও নিজস্ব কাপড় সংগ্রহের অনুরোধ ফিল্টার করুন, রাইডার নির্ধারণ করুন এবং সংগ্রহের অবস্থা ট্র্যাক করুন।'
              )}
            </p>
          </div>

          <button
            type="button"
            onClick={fetchPickups}
            className="min-h-[42px] px-3.5 py-2 bg-[#FCFBF8] hover:bg-[#EFECE6] text-[#0F172A] rounded-xl border border-[#C5CBD4] cursor-pointer flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{t('Refresh', 'রিফ্রেশ')}</span>
          </button>
        </div>
      ) : (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <p className="text-xs text-[#475569] font-medium">
            {t(
              'Assign local riders to Sample Garment and Own Fabric doorstep pickups and mark collections received.',
              'স্যাম্পল পোশাক ও নিজস্ব কাপড় পিকআপে রাইডার নির্ধারণ করুন এবং কাপড় সংগ্রহ হলে ওয়ার্কশপে পাঠান।'
            )}
          </p>
          <button
            type="button"
            onClick={fetchPickups}
            className="min-h-[42px] px-3.5 py-2 bg-[#FCFBF8] hover:bg-[#EFECE6] text-[#0F172A] rounded-xl border border-[#C5CBD4] cursor-pointer flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap shrink-0 self-start sm:self-auto transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{t('Refresh', 'রিফ্রেশ')}</span>
          </button>
        </div>
      )}

      {/* Compact Operational Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 sm:gap-3">
        <button
          type="button"
          onClick={() => { setStatusFilter('all'); setUnassignedOnly(false); }}
          className={`text-left rounded-xl border px-3.5 py-2.5 cursor-pointer transition-colors ${
            statusFilter === 'all' && !unassignedOnly
              ? 'bg-[#FCFBF8] border-[#1E293B]'
              : 'bg-[#FCFBF8] border-[#DCE0E6] hover:border-[#94A3B8]'
          }`}
        >
          <div className="text-[11px] text-[#475569] font-medium">{t('Total Requests', 'মোট পিকআপ')}</div>
          <div className="text-lg font-bold font-mono tabular-nums text-[#0F172A] mt-0.5">{fmtNum(summary.total)}</div>
        </button>

        <button
          type="button"
          onClick={() => { setStatusFilter('scheduled'); setUnassignedOnly(false); }}
          className={`text-left rounded-xl border px-3.5 py-2.5 cursor-pointer transition-colors ${
            statusFilter === 'scheduled'
              ? 'bg-[#FCFBF8] border-[#1E293B]'
              : 'bg-[#FCFBF8] border-[#DCE0E6] hover:border-[#94A3B8]'
          }`}
        >
          <div className="text-[11px] text-[#475569] font-medium">{t('Scheduled', 'নির্ধারিত')}</div>
          <div className="text-lg font-bold font-mono tabular-nums text-amber-800 mt-0.5">{fmtNum(summary.scheduled)}</div>
        </button>

        <button
          type="button"
          onClick={() => { setStatusFilter('in_transit'); setUnassignedOnly(false); }}
          className={`text-left rounded-xl border px-3.5 py-2.5 cursor-pointer transition-colors ${
            statusFilter === 'in_transit'
              ? 'bg-[#FCFBF8] border-[#1E293B]'
              : 'bg-[#FCFBF8] border-[#DCE0E6] hover:border-[#94A3B8]'
          }`}
        >
          <div className="text-[11px] text-[#475569] font-medium">{t('En Route', 'পথে')}</div>
          <div className="text-lg font-bold font-mono tabular-nums text-[#1E293B] mt-0.5">{fmtNum(summary.inTransit)}</div>
        </button>

        <button
          type="button"
          onClick={() => { setStatusFilter('collected'); setUnassignedOnly(false); }}
          className={`text-left rounded-xl border px-3.5 py-2.5 cursor-pointer transition-colors ${
            statusFilter === 'collected'
              ? 'bg-[#FCFBF8] border-[#1E293B]'
              : 'bg-[#FCFBF8] border-[#DCE0E6] hover:border-[#94A3B8]'
          }`}
        >
          <div className="text-[11px] text-[#475569] font-medium">{t('Collected', 'সংগৃহীত')}</div>
          <div className="text-lg font-bold font-mono tabular-nums text-emerald-700 mt-0.5">{fmtNum(summary.collected)}</div>
        </button>

        <button
          type="button"
          onClick={() => setUnassignedOnly((prev) => !prev)}
          className={`text-left rounded-xl border px-3.5 py-2.5 col-span-2 sm:col-span-1 cursor-pointer transition-colors ${
            unassignedOnly
              ? 'bg-rose-50 border-rose-400'
              : 'bg-[#FCFBF8] border-[#DCE0E6] hover:border-[#94A3B8]'
          }`}
        >
          <div className="text-[11px] text-[#475569] font-medium">{t('Needs Rider', 'রাইডার বাকি')}</div>
          <div className={`text-lg font-bold font-mono tabular-nums mt-0.5 ${summary.unassigned > 0 ? 'text-rose-700' : 'text-[#0F172A]'}`}>
            {fmtNum(summary.unassigned)}
          </div>
        </button>
      </div>

      {/* Search & Collapsible Operational Filters */}
      <div className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          {/* Search */}
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#475569] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('Search order #, customer, phone, area, rider...', 'অর্ডার #, নাম, ফোন, এলাকা বা রাইডার খুঁজুন...')}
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

          {/* Mobile Collapsible Filter Toggle */}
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
                  : t('Filters (Type / Slot / Area)', 'ফিল্টার (ধরন / সময় / এলাকা)')}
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

        {/* Filter Selects (Always visible on md+, collapsible on mobile) */}
        <div className={`${mobileFiltersOpen ? 'grid' : 'hidden'} md:grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs`}>
          <select
            value={kindFilter}
            onChange={(e) => setKindFilter(e.target.value as KindFilter)}
            className="min-h-[44px] px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-[#0F172A] font-semibold cursor-pointer focus:outline-none focus:border-[#1E293B]"
          >
            <option value="all">{t('All Pickup Types', 'সকল পিকআপ ধরন')}</option>
            <option value="sample_garment">{t('Sample Garment Only', 'শুধু স্যাম্পল পোশাক')}</option>
            <option value="fabric_and_sample">{t('Own Fabric + Sample', 'নিজস্ব কাপড় + স্যাম্পল')}</option>
            <option value="own_fabric">{t('Own Fabric Only', 'শুধু নিজস্ব কাপড়')}</option>
          </select>

          <select
            value={slotFilter}
            onChange={(e) => setSlotFilter(e.target.value as SlotFilter)}
            className="min-h-[44px] px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-[#0F172A] font-semibold cursor-pointer focus:outline-none focus:border-[#1E293B]"
          >
            <option value="all">{t('All Time Slots', 'সকল সময় স্লট')}</option>
            <option value="morning">{t('Morning', 'সকাল')}</option>
            <option value="afternoon">{t('Afternoon', 'দুপুর')}</option>
            <option value="evening">{t('Evening', 'সন্ধ্যা')}</option>
          </select>

          <select
            value={areaFilter}
            onChange={(e) => setAreaFilter(e.target.value)}
            className="min-h-[44px] px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-[#0F172A] font-semibold cursor-pointer focus:outline-none focus:border-[#1E293B]"
          >
            <option value="all">{t('All Pickup Areas', 'সকল পিকআপ এলাকা')}</option>
            {areaOptions.map((areaName) => (
              <option key={areaName} value={areaName}>
                {areaName}
              </option>
            ))}
          </select>
        </div>

        {/* Compact Result Summary & Reset Bar (KPI cards above serve as primary status filters) */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#DCE0E6]">
          <div className="text-[11px] text-[#475569] font-medium tabular-nums">
            <span>
              {t(
                `Showing ${filteredPickups.length} of ${pickups.length} pickups`,
                `মোট ${fmtNum(pickups.length)}টির মধ্যে ${fmtNum(filteredPickups.length)}টি পিকআপ`
              )}
            </span>
            {statusFilter !== 'all' && (
              <span className="ml-1.5 font-semibold text-[#0F172A]">
                ·{' '}
                {statusFilter === 'scheduled'
                  ? t('Scheduled', 'নির্ধারিত')
                  : statusFilter === 'in_transit'
                  ? t('En Route', 'পথে')
                  : t('Collected', 'সংগৃহীত')}
              </span>
            )}
            {unassignedOnly && (
              <span className="ml-1.5 font-semibold text-rose-700">
                · {t('Needs Rider', 'রাইডার বাকি')}
              </span>
            )}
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

      {loading ? (
        <div className="p-8 text-center text-xs font-semibold text-[#475569]">
          {t('Loading pickup requests...', 'পিকআপ তালিকা লোড হচ্ছে...')}
        </div>
      ) : pickups.length === 0 ? (
        <div className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-10 text-center space-y-2">
          <Truck className="w-8 h-8 text-[#94A3B8] mx-auto" />
          <p className="text-sm font-bold text-[#0F172A]">
            {t('No fabric or sample pickups scheduled right now', 'বর্তমানে কোনো কাপড় বা স্যাম্পল পিকআপ শিডিউল নেই')}
          </p>
          <p className="text-xs text-[#475569]">
            {t(
              'New Sample Garment and Own Fabric collection requests from customers will appear here automatically.',
              'গ্রাহকদের নতুন স্যাম্পল ও কাপড় সংগ্রহের অনুরোধ এখানে স্বয়ংক্রিয়ভাবে দেখাবে।'
            )}
          </p>
        </div>
      ) : filteredPickups.length === 0 ? (
        <div className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-8 text-center space-y-3">
          <p className="text-sm font-bold text-[#0F172A]">
            {t('No pickups match your active filters.', 'আপনার ফিল্টারের সাথে কোনো পিকআপ মেলেনি।')}
          </p>
          <button
            type="button"
            onClick={resetFilters}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-[#1E293B] text-[#FCFBF8] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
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
              <div
                key={p.id}
                className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-4 sm:p-5 space-y-3.5 flex flex-col justify-between"
              >
                <div className="space-y-3">
                  {/* Card Header */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-[11px] text-[#475569] flex-wrap">
                        <span className="font-mono font-bold text-[#1E293B]">{p.orderNumber}</span>
                        <span>·</span>
                        <span className="font-semibold text-[#334155]">{getKindLabel(p.pickupKind)}</span>
                      </div>
                      <h3 className="text-base font-bold text-[#0F172A] mt-0.5 truncate">{p.customerName}</h3>
                    </div>

                    <span
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border whitespace-nowrap shrink-0 ${
                        st === 'collected'
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : st === 'in_transit'
                          ? 'bg-[#EFECE6] text-[#0F172A] border-[#1E293B]'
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

                  {/* Contact, Address & Route */}
                  <div className="space-y-1.5 text-xs text-[#334155]">
                    <div className="flex items-center gap-2">
                      <Phone className="w-3.5 h-3.5 text-[#475569] shrink-0" />
                      <a
                        href={`tel:${p.customerPhone || p.phone || ''}`}
                        className="font-mono tabular-nums font-semibold text-[#0F172A] hover:underline"
                      >
                        {p.customerPhone || p.phone || '-'}
                      </a>
                    </div>

                    <div className="flex items-start gap-2">
                      <MapPin className="w-3.5 h-3.5 text-[#475569] shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <span>
                          <strong className="text-[#0F172A] font-semibold">
                            {p.zoneName || p.area || shopSettings?.shopArea || 'Oxygen, Chattogram'}
                          </strong>
                          {' · '}
                          {p.address}
                        </span>
                        {p.formattedAddress && p.formattedAddress !== p.address && (
                          <p className="text-[11px] text-[#475569] mt-0.5">{p.formattedAddress}</p>
                        )}
                      </div>
                    </div>

                    {(typeof p.customerLat === 'number' && typeof p.customerLng === 'number') && (
                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-emerald-800">
                        {p.pickupRouteSummary && Number.isFinite(Number(p.pickupRouteSummary.distanceKm)) ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 tabular-nums">
                            <RouteIcon className="w-3 h-3 text-emerald-700" />
                            {fmtNum(Number(p.pickupRouteSummary.distanceKm).toFixed(1))} km
                            {Number.isFinite(Number(p.pickupRouteSummary.durationMinutes))
                              ? ` · ~${formatRouteDuration(Number(p.pickupRouteSummary.durationMinutes))}`
                              : ''}
                          </span>
                        ) : typeof p.distanceFromShopKm === 'number' && Number.isFinite(p.distanceFromShopKm) ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 tabular-nums">
                            <Navigation className="w-3 h-3 text-emerald-700" />
                            {fmtNum(p.distanceFromShopKm.toFixed(2))} km
                          </span>
                        ) : null}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {(p.customerPhone || p.phone) && (
                        <a
                          href={`tel:${p.customerPhone || p.phone}`}
                          className="min-h-[44px] inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#C5CBD4] bg-[#FCFBF8] hover:bg-[#EFECE6] text-[#0F172A] text-xs font-semibold transition-colors"
                        >
                          <Phone className="w-3.5 h-3.5 text-emerald-700" />
                          <span>{t('Call', 'কল')}</span>
                        </a>
                      )}
                      {(typeof p.customerLat === 'number' || p.formattedAddress || p.address) && (
                        <>
                          <button
                            type="button"
                            onClick={() => setRouteModalPickup(p)}
                            className="min-h-[44px] inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#C5CBD4] bg-[#F6F4EF] hover:bg-[#EFECE6] text-[#0F172A] text-xs font-semibold cursor-pointer transition-colors"
                          >
                            <MapIcon className="w-3.5 h-3.5 text-[#1E293B]" />
                            <span>{t('Route Map', 'রুট ম্যাপ')}</span>
                          </button>
                          <a
                            href={buildGoogleMapsNavigationUrl({
                              lat: p.customerLat,
                              lng: p.customerLng,
                              address: p.formattedAddress || p.address,
                            })}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-h-[44px] inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] text-xs font-semibold transition-colors"
                          >
                            <Navigation className="w-3.5 h-3.5" />
                            <span>{t('Navigate', 'নেভিগেট')}</span>
                          </a>
                        </>
                      )}
                    </div>

                    <div className="flex items-center gap-2 pt-0.5">
                      <Calendar className="w-3.5 h-3.5 text-[#475569] shrink-0" />
                      <span className="tabular-nums">
                        {p.scheduledDate || p.preferredDate || t('Today', 'আজ')} ·{' '}
                        {formatSlotLabel(slotKey, p.slot || p.preferredSlot || '', t)}
                      </span>
                    </div>
                  </div>

                  {/* Sample / Fabric Note & Pictures */}
                  <div className="p-3 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6] text-xs space-y-2">
                    {(p.pickupKind === 'sample_garment' || p.pickupKind === 'fabric_and_sample') && (
                      <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#0F172A]">
                        <Tag className="w-3.5 h-3.5 text-[#1E293B] shrink-0" />
                        <span>
                          {p.sampleTagNumber
                            ? `${t('Sample Tag', 'স্যাম্পল ট্যাগ')}: ${p.sampleTagNumber}`
                            : t('Sample Pickup Item', 'স্যাম্পল পিকআপ')}
                        </span>
                      </div>
                    )}
                    <p className="text-[#1E293B] font-medium leading-snug">
                      {p.sampleGarmentDescription && p.pickupKind === 'sample_garment'
                        ? p.sampleGarmentDescription
                        : p.fabricNotes || p.notes || t('Customer providing fabric/sample', 'গ্রাহক কাপড় বা স্যাম্পল দিচ্ছেন')}
                    </p>
                    {Array.isArray(p.samplePhotos) && p.samplePhotos.length > 0 && (
                      <div className="space-y-1.5 pt-1">
                        <p className="text-[11px] font-semibold text-[#475569]">
                          {t('Sample Photos (tap to zoom)', 'স্যাম্পলের ছবি (বড় করে দেখতে ট্যাপ করুন)')} ({fmtNum(p.samplePhotos.length)})
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {p.samplePhotos.map((src: string, idx: number) => (
                            <button
                              key={`sample-${idx}`}
                              type="button"
                              onClick={() =>
                                setPhotoPreview({
                                  src,
                                  title: `${p.orderNumber} · ${t('Sample Photo', 'স্যাম্পলের ছবি')} #${fmtNum(idx + 1)}`,
                                })
                              }
                              className="group relative w-14 h-14 rounded-lg overflow-hidden border border-[#C5CBD4] bg-[#FCFBF8] cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#1E293B]"
                              aria-label={t(`Inspect sample photo ${idx + 1}`, `স্যাম্পলের ছবি ${fmtNum(idx + 1)} বড় করে দেখুন`)}
                            >
                              <img
                                src={src}
                                alt={`Sample ${idx + 1}`}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                              />
                              <span className="absolute bottom-0.5 right-0.5 w-5 h-5 rounded bg-[#0F172A]/75 text-[#FCFBF8] flex items-center justify-center">
                                <ZoomIn className="w-3 h-3" />
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                    {Array.isArray(p.fabricPhotos) && p.fabricPhotos.length > 0 && (
                      <div className="space-y-1.5 pt-1">
                        <p className="text-[11px] font-semibold text-[#475569]">
                          {t('Own Fabric Photos (tap to zoom)', 'নিজস্ব কাপড়ের ছবি (বড় করে দেখতে ট্যাপ করুন)')} ({fmtNum(p.fabricPhotos.length)})
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {p.fabricPhotos.map((src: string, idx: number) => (
                            <button
                              key={`fabric-${idx}`}
                              type="button"
                              onClick={() =>
                                setPhotoPreview({
                                  src,
                                  title: `${p.orderNumber} · ${t('Own Fabric Photo', 'নিজস্ব কাপড়ের ছবি')} #${fmtNum(idx + 1)}`,
                                })
                              }
                              className="group relative w-14 h-14 rounded-lg overflow-hidden border border-[#C5CBD4] bg-[#FCFBF8] cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#1E293B]"
                              aria-label={t(`Inspect fabric photo ${idx + 1}`, `কাপড়ের ছবি ${fmtNum(idx + 1)} বড় করে দেখুন`)}
                            >
                              <img
                                src={src}
                                alt={`Own Fabric ${idx + 1}`}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                              />
                              <span className="absolute bottom-0.5 right-0.5 w-5 h-5 rounded bg-[#0F172A]/75 text-[#FCFBF8] flex items-center justify-center">
                                <ZoomIn className="w-3 h-3" />
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Rider Assignment & Contextual Stage Controls */}
                <div className="pt-3 border-t border-[#DCE0E6] space-y-3 text-xs">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 text-[#334155] font-medium">
                        <User className="w-3.5 h-3.5 text-[#1E293B] shrink-0" />
                        <span>
                          {t('Rider:', 'রাইডার:')}{' '}
                          <strong className={currentAssigned ? 'text-[#0F172A] font-bold' : 'text-rose-700 font-bold'}>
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
                            className="min-h-[44px] flex-1 min-w-0 px-2.5 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs text-[#0F172A] font-medium cursor-pointer focus:outline-none focus:border-[#1E293B]"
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
                              className="min-h-[44px] flex-1 min-w-0 px-2.5 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs text-[#0F172A] focus:outline-none focus:border-[#1E293B]"
                            />
                            {staffRiderNames.length > 0 && (
                              <button
                                type="button"
                                onClick={() => {
                                  setCustomRiderModes((prev) => ({ ...prev, [p.id]: false }));
                                  setRiderDrafts((prev) => ({ ...prev, [p.id]: currentAssigned }));
                                }}
                                className="min-h-[44px] px-2.5 py-2 text-[11px] text-[#334155] hover:text-[#0F172A] border border-[#C5CBD4] rounded-xl cursor-pointer shrink-0 bg-[#EFECE6]"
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
                          className="min-h-[44px] px-3.5 py-2 bg-[#1E293B] hover:bg-[#0F172A] disabled:opacity-45 text-[#FCFBF8] rounded-xl text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-colors"
                        >
                          {t('Save', 'নির্ধারণ')}
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Clean Contextual Pickup Workflow Actions */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    {st === 'collected' ? (
                      <>
                        <span className="text-[11px] text-emerald-700 font-bold flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                          {p.pickupKind === 'sample_garment'
                            ? t('Sample Received at Atelier', 'স্যাম্পল কারখানায় প্রাপ্ত')
                            : t('Received at Atelier', 'কাপড় কারখানায় প্রাপ্ত')}
                        </span>
                        {canEditOrders && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleUpdateStatus(p.id, 'scheduled')}
                            className="min-h-[44px] px-3 py-2 bg-[#EFECE6] hover:bg-[#E4E1DA] border border-[#C5CBD4] text-[#0F172A] rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>{t('Reopen', 'পুনরায় খুলুন')}</span>
                          </button>
                        )}
                      </>
                    ) : canEditOrders ? (
                      <div className="flex items-center gap-2 w-full">
                        {st === 'scheduled' ? (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleUpdateStatus(p.id, 'in_transit')}
                            className="min-h-[44px] flex-1 px-3 py-2 bg-[#EFECE6] hover:bg-[#E4E1DA] text-[#0F172A] border border-[#C5CBD4] rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50"
                          >
                            <Play className="w-3.5 h-3.5" />
                            <span>{t('Start Pickup', 'পিকআপ শুরু')}</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleUpdateStatus(p.id, 'scheduled')}
                            className="min-h-[44px] px-3 py-2 bg-[#EFECE6] hover:bg-[#E4E1DA] text-[#0F172A] border border-[#C5CBD4] rounded-xl text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer transition-colors disabled:opacity-50"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>{t('Back', 'আগের ধাপে')}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleUpdateStatus(p.id, 'collected')}
                          className="min-h-[44px] flex-1 px-3.5 py-2 bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>{t('Mark Collected', 'সংগৃহীত')}</span>
                        </button>
                      </div>
                    ) : null}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Interactive Pickup Route Map Modal */}
      {routeModalPickup && (
        <ModalShell
          onClose={() => setRouteModalPickup(null)}
          maxWidthClass="max-w-2xl"
          panelClassName="bg-[#FCFBF8] border-[#DCE0E6] text-[#0F172A]"
          headerClassName="bg-[#FCFBF8] border-[#DCE0E6]"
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

      {/* Full-Size Fabric / Sample Photo Lightbox Modal */}
      {photoPreview && (
        <ModalShell
          onClose={() => setPhotoPreview(null)}
          maxWidthClass="max-w-2xl"
          panelClassName="bg-[#FCFBF8] border-[#DCE0E6] text-[#0F172A]"
          headerClassName="bg-[#FCFBF8] border-[#DCE0E6]"
          title={photoPreview.title}
          bodyClassName="p-4 flex items-center justify-center bg-[#F6F4EF]"
        >
          <img
            src={photoPreview.src}
            alt={photoPreview.title}
            referrerPolicy="no-referrer"
            className="max-h-[70vh] w-auto max-w-full rounded-xl border border-[#DCE0E6] object-contain bg-[#FCFBF8]"
          />
        </ModalShell>
      )}

      {/* Confirmation Dialog for Pickup Status Changes */}
      <AdminActionConfirmModal
        open={Boolean(pendingPickupConfirm)}
        loading={Boolean(pendingPickupConfirm && updatingId === pendingPickupConfirm.id)}
        orderNumber={pendingPickupConfirm?.orderNumber}
        title={t('Confirm Pickup Status Change', 'পিকআপ স্ট্যাটাস পরিবর্তন নিশ্চিত করুন')}
        highlightLabel={
          pendingPickupConfirm
            ? `${pickupStatusLabel(pendingPickupConfirm.fromStatus)} → ${pickupStatusLabel(pendingPickupConfirm.nextStatus)}`
            : undefined
        }
        description={t(
          'Confirming updates the pickup workflow, canonical order stage, and audit log.',
          'নিশ্চিত করলে পিকআপ স্ট্যাটাস, অর্ডারের ধাপ এবং অডিট লগ আপডেট হবে।'
        )}
        confirmLabel={t('Confirm Update', 'নিশ্চিত করুন')}
        onCancel={() => setPendingPickupConfirm(null)}
        onConfirm={executeUpdateStatus}
      />
    </div>
  );
};
