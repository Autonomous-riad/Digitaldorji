import React, { useEffect, useMemo, useState, useRef, useCallback } from 'react';
import { adminApi, ADMIN_COUNTS_CHANGED_EVENT } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useTailor } from '../../context/TailorContext';
import { useRouter } from '../../context/RouterContext';
import { hasPermission, hasStaffCapability, isDeliveryStaffUser } from '../../utils/permissions';
import { formatBDT, toBengaliNumerals } from '../../utils/currency';
import { ModalShell } from '../common/ModalShell';
import { AdminActionConfirmModal } from '../admin/AdminActionConfirmModal';
import { ViewportPortal } from '../common/ViewportPortal';
import { ErrorBoundary } from '../common/ErrorBoundary';
import { OrderRouteMap } from '../maps/OrderRouteMap';
import {
  buildGoogleMapsNavigationUrl,
  formatRouteDuration,
} from '../../utils/googleMapsLinks';
import {
  buildRiderWhatsAppUrl,
  extractDeliveryParcelSummary,
  getOrderCashDueInfo,
  isLocalDeliveryOrder,
  isStopAssignedToUser,
} from '../../utils/logisticsHelpers';
import { RiderCashConfirmModal, RiderCashConfirmTarget } from './RiderCashConfirmModal';
import {
  PickupManifestBlock,
  PickupPhotoLightbox,
  PickupPhotoLightboxState,
} from './PickupManifestBlock';
import { toast } from 'sonner';
import {
  Truck,
  Package,
  PackageCheck,
  Navigation,
  PhoneCall,
  MapPin,
  Clock,
  CheckCircle2,
  RefreshCw,
  Search,
  MessageSquarePlus,
  MessageCircle,
  Send,
  Banknote,
  UserCheck,
  Map as MapIcon,
  Route as RouteIcon,
  X,
} from 'lucide-react';

const PICKUP_FOLLOWUP_PRESETS = [
  {
    en: 'Called customer — confirmed home pickup time',
    bn: 'গ্রাহককে কল করা হয়েছে — বাসা থেকে পিকআপের সময় নিশ্চিত হয়েছে',
  },
  {
    en: 'Fabric & sample ready at gate / reception',
    bn: 'গেট বা রিসেপশনে কাপড় ও নমুনা প্রস্তুত আছে',
  },
  {
    en: 'Landmark & flat number verified over phone',
    bn: 'ফোনে বাসার ল্যান্ডমার্ক ও ফ্ল্যাট নম্বর নিশ্চিত করা হয়েছে',
  },
  {
    en: 'Customer unreachable — will retry call in 1 hour',
    bn: 'গ্রাহকের ফোন পাওয়া যায়নি — ১ ঘণ্টা পর আবার কল করা হবে',
  },
  {
    en: 'Customer requested evening pickup slot',
    bn: 'গ্রাহক বিকেলের স্লটে পিকআপ করতে অনুরোধ করেছেন',
  },
];

const DELIVERY_FOLLOWUP_PRESETS = [
  {
    en: 'Called customer — available for doorstep delivery',
    bn: 'গ্রাহককে কল করা হয়েছে — বাসায় ডেলিভারি নিতে প্রস্তুত',
  },
  {
    en: 'Customer requested exact cash change',
    bn: 'গ্রাহক ভাঙতি টাকা সাথে রাখতে বলেছেন',
  },
  {
    en: 'Parcel handed to family member / reception',
    bn: 'পরিবারের সদস্য বা রিসেপশনে পার্সেল দেওয়া হয়েছে',
  },
  {
    en: 'Customer unreachable — will retry call in 1 hour',
    bn: 'গ্রাহকের ফোন পাওয়া যায়নি — ১ ঘণ্টা পর আবার কল করা হবে',
  },
  {
    en: 'Customer requested evening delivery slot',
    bn: 'গ্রাহক বিকেলের স্লটে ডেলিভারি নিতে অনুরোধ করেছেন',
  },
];

export const StaffLocalLogistics: React.FC = () => {
  const { user } = useAuth();
  const { lang, t, shopSettings } = useTailor();
  const { currentPath, search: routeSearch, navigate } = useRouter();
  const canEditOrders = hasPermission(user, 'orders', 'edit');
  const isDeliveryStaff = isDeliveryStaffUser(user);
  const canViewAllLocalStops = hasStaffCapability(user, 'canViewAllLocalStops');

  const isBn = lang === 'bn';
  const fmtNum = (val: number) => (isBn ? toBengaliNumerals(val) : String(val));

  const resolveInitialTab = useCallback((path: string, qs: string): 'pickups' | 'deliveries' => {
    const base = path.split('?')[0];
    if (base === '/staff/delivery') return 'deliveries';
    if (base === '/staff/pickups') return 'pickups';
    const rawQuery = qs || (path.includes('?') ? '?' + path.split('?')[1] : '');
    const tabParam = new URLSearchParams(rawQuery).get('tab');
    if (tabParam === 'deliveries' || tabParam === 'delivery') return 'deliveries';
    return 'pickups';
  }, []);

  const [activeTab, setActiveTab] = useState<'pickups' | 'deliveries'>(() =>
    resolveInitialTab(currentPath, routeSearch)
  );

  useEffect(() => {
    setActiveTab(resolveInitialTab(currentPath, routeSearch));
  }, [currentPath, routeSearch, resolveInitialTab]);

  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [pickupFilter, setPickupFilter] = useState<'all' | 'pending' | 'in_transit' | 'completed'>('all');
  const [deliveryFilter, setDeliveryFilter] = useState<'all' | 'ready' | 'out_for_delivery' | 'delivered'>('all');
  const [localOnly, setLocalOnly] = useState(true);
  const [myStopsOnly, setMyStopsOnly] = useState<boolean>(() => isDeliveryStaffUser(user));
  const effectiveMyStopsOnly = isDeliveryStaff && !canViewAllLocalStops ? true : myStopsOnly;

  const [pickups, setPickups] = useState<any[]>([]);
  const [deliveries, setDeliveries] = useState<any[]>([]);
  const [shopLocation, setShopLocation] = useState<{ lat: number; lng: number; radiusKm: number; name?: string } | null>(null);
  const [activeRouteStop, setActiveRouteStop] = useState<{ leg: 'pickup' | 'delivery'; item: any } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [cashConfirmTarget, setCashConfirmTarget] = useState<RiderCashConfirmTarget | null>(null);
  const [confirmingCash, setConfirmingCash] = useState(false);
  const [photoLightbox, setPhotoLightbox] = useState<PickupPhotoLightboxState | null>(null);
  const [stepConfirm, setStepConfirm] = useState<{
    leg: 'pickup' | 'delivery';
    item: any;
    orderNumber: string;
    fromLabel: string;
    toLabel: string;
    nextPickupStatus?: 'scheduled' | 'in_transit' | 'completed';
    nextDeliveryStage?: 'ready' | 'out_for_delivery' | 'delivered';
  } | null>(null);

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

  const handleSwitchTab = (tab: 'pickups' | 'deliveries') => {
    setActiveTab(tab);
    navigate(`/staff/local-logistics?tab=${tab}`);
  };

  const fetchLogistics = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [pickupsRes, deliveryRes] = await Promise.all([
        adminApi.getPickups().catch(() => ({ pickups: [] })),
        adminApi.getDelivery().catch(() => ({})),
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
      if (!silent) {
        toast.error(t('Could not load pickups and deliveries.', 'পিকআপ ও ডেলিভারি তালিকা লোড করা যায়নি।'));
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    fetchLogistics(false);
  }, [fetchLogistics]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const handleOrderUpdated = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        fetchLogistics(true);
      }, 250);
    };
    window.addEventListener('digitaldorji:order_updated', handleOrderUpdated);
    window.addEventListener(ADMIN_COUNTS_CHANGED_EVENT, handleOrderUpdated);
    return () => {
      if (timer) clearTimeout(timer);
      window.removeEventListener('digitaldorji:order_updated', handleOrderUpdated);
      window.removeEventListener(ADMIN_COUNTS_CHANGED_EVENT, handleOrderUpdated);
    };
  }, [fetchLogistics]);

  const filteredPickups = useMemo(() => {
    const q = search.trim().toLowerCase();
    return pickups.filter((p) => {
      if (effectiveMyStopsOnly && !isStopAssignedToUser(p, user)) return false;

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
  }, [pickups, pickupFilter, effectiveMyStopsOnly, search, user]);

  const filteredDeliveries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return deliveries.filter((o) => {
      if (localOnly && !isLocalDeliveryOrder(o)) return false;
      if (effectiveMyStopsOnly && !isStopAssignedToUser(o, user)) return false;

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
  }, [deliveries, localOnly, effectiveMyStopsOnly, deliveryFilter, search, user]);

  const pickupStepLabel = (s?: string) =>
    s === 'completed' || s === 'collected'
      ? t('Collected', 'সংগৃহীত')
      : s === 'in_transit'
      ? t('En Route (Pickup)', 'পিকআপের পথে')
      : t('Pending Pickup', 'পিকআপ বাকি');

  const deliveryStepLabel = (s?: string) =>
    s === 'delivered'
      ? t('Delivered', 'ডেলিভারি সম্পন্ন')
      : s === 'out_for_delivery'
      ? t('Out for Delivery', 'ডেলিভারির পথে')
      : t('Ready for Delivery', 'ডেলিভারির জন্য প্রস্তুত');

  const handlePickupStatus = (pickup: any, nextStatus: 'scheduled' | 'in_transit' | 'completed') => {
    if (!canEditOrders) {
      toast.error(t('View-only access: cannot update pickup status.', 'আপনার আপডেট করার অনুমতি নেই।'));
      return;
    }
    if (isDeliveryStaff && !isStopAssignedToUser(pickup, user)) {
      toast.error(t('You can only update pickups assigned to you.', 'আপনি শুধু আপনার নামে নির্ধারিত পিকআপ আপডেট করতে পারবেন।'));
      return;
    }
    setStepConfirm({
      leg: 'pickup',
      item: pickup,
      orderNumber: pickup.orderNumber || pickup.order_number || pickup.id,
      fromLabel: pickupStepLabel(pickup.status),
      toLabel: pickupStepLabel(nextStatus),
      nextPickupStatus: nextStatus,
    });
  };

  const executePickupStatus = async (pickup: any, nextStatus: 'scheduled' | 'in_transit' | 'completed') => {
    setBusyId(pickup.id);
    try {
      await adminApi.updatePickup(
        pickup.id,
        nextStatus,
        pickup.assignedRider || pickup.assigned_rider || user?.name || 'Local Delivery Staff'
      );
      toast.success(
        nextStatus === 'in_transit'
          ? t('Marked en route for fabric pickup.', 'কাপড় পিকআপের পথে হিসেবে চিহ্নিত হয়েছে।')
          : nextStatus === 'completed'
          ? t('Fabric collected and checked in!', 'কাপড় সংগ্রহ সম্পন্ন হয়েছে!')
          : t('Pickup set back to pending.', 'পিকআপ পেন্ডিং অবস্থায় নেওয়া হয়েছে।')
      );
      setStepConfirm(null);
      await fetchLogistics(true);
    } catch (err: any) {
      toast.error(err?.message || t('Failed to update pickup.', 'পিকআপ আপডেট করা যায়নি।'));
    } finally {
      setBusyId(null);
    }
  };

  const handleDeliveryStatus = (order: any, nextStage: 'ready' | 'out_for_delivery' | 'delivered') => {
    if (!canEditOrders) {
      toast.error(t('View-only access: cannot update delivery status.', 'আপনার আপডেট করার অনুমতি নেই।'));
      return;
    }
    if (isDeliveryStaff && !isStopAssignedToUser(order, user)) {
      toast.error(t('You can only update deliveries assigned to you.', 'আপনি শুধু আপনার নামে নির্ধারিত ডেলিভারি আপডেট করতে পারবেন।'));
      return;
    }

    // Prompt cash-collection confirmation when marking delivered on an order with unpaid balance
    if (nextStage === 'delivered') {
      const cashInfo = getOrderCashDueInfo(order);
      if (cashInfo.needsCashCollection) {
        const dest = order.deliveryAddress || order.pickupAddress;
        setCashConfirmTarget({
          id: order.id,
          orderNumber: order.orderNumber || order.id,
          customerName: dest?.fullName || order.customerName || t('Customer', 'গ্রাহক'),
          cashInfo,
          rawOrder: order,
        });
        return;
      }
    }

    setStepConfirm({
      leg: 'delivery',
      item: order,
      orderNumber: order.orderNumber || order.id,
      fromLabel: deliveryStepLabel(order.currentStage || order.status),
      toLabel: deliveryStepLabel(nextStage),
      nextDeliveryStage: nextStage,
    });
  };

  const executeDeliveryStatus = async (order: any, nextStage: 'ready' | 'out_for_delivery' | 'delivered') => {
    setBusyId(order.id);
    try {
      await adminApi.dispatchDelivery(
        order.id,
        nextStage,
        order.assignedRider || user?.name || 'Local Delivery Staff',
        order.trackingNumber || undefined,
        { deliveryMode: order.deliveryMode || 'local_rider' }
      );
      toast.success(
        nextStage === 'out_for_delivery'
          ? t('Started doorstep delivery.', 'ডেলিভারির জন্য বের হয়েছে।')
          : nextStage === 'delivered'
          ? t('Order marked as delivered!', 'অর্ডার সফলভাবে ডেলিভারি সম্পন্ন হয়েছে!')
          : t('Order returned to ready queue.', 'অর্ডার প্রস্তুত তালিকায় নেওয়া হয়েছে।')
      );
      setStepConfirm(null);
      await fetchLogistics(true);
    } catch (err: any) {
      toast.error(err?.message || t('Failed to update delivery.', 'ডেলিভারি আপডেট করা যায়নি।'));
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmCashDelivery = async (note: string) => {
    if (!cashConfirmTarget) return;
    setConfirmingCash(true);
    try {
      const order = cashConfirmTarget.rawOrder;
      await adminApi.dispatchDelivery(
        cashConfirmTarget.id,
        'delivered',
        order?.assignedRider || user?.name || 'Local Delivery Staff',
        order?.trackingNumber || undefined,
        {
          deliveryMode: order?.deliveryMode || 'local_rider',
          collectCash: true,
          collectedAmount: cashConfirmTarget.cashInfo.balanceDue,
          collectionNote: note || undefined,
          followUpNote: note || undefined,
        }
      );
      toast.success(
        t(
          `Cash (${formatBDT(cashConfirmTarget.cashInfo.balanceDue)}) collected & delivered!`,
          `ক্যাশ (${formatBDT(cashConfirmTarget.cashInfo.balanceDue, { useBanglaNumerals: true })}) সংগ্রহ ও ডেলিভারি সম্পন্ন!`
        )
      );
      setCashConfirmTarget(null);
      await fetchLogistics(true);
    } catch (err: any) {
      toast.error(err?.message || t('Could not complete cash delivery.', 'ডেলিভারি ও ক্যাশ সংগ্রহ সম্পন্ন করা যায়নি।'));
    } finally {
      setConfirmingCash(false);
    }
  };

  const handleSaveFollowUpNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteTarget) return;
    if (!noteText.trim()) {
      noteTextRef.current?.focus();
      toast.error(
        t('Please write or tap a follow-up note before saving.', 'সংরক্ষণ করার আগে একটি ফলো-আপ নোট লিখুন বা নির্বাচন করুন।')
      );
      return;
    }
    setSavingNote(true);
    try {
      // Pass undefined for assignedRider so saving a note never silently reassigns the stop
      if (noteTarget.type === 'pickup') {
        await adminApi.updatePickup(noteTarget.id, undefined, undefined, noteText.trim());
      } else {
        await adminApi.dispatchDelivery(noteTarget.id, undefined, undefined, undefined, {
          followUpNote: noteText.trim(),
        });
      }
      toast.success(t('Follow-up note saved.', 'ফলো-আপ নোট সংরক্ষিত হয়েছে।'));
      setNoteTarget(null);
      setNoteText('');
      await fetchLogistics(true);
    } catch (err: any) {
      toast.error(err?.message || t('Failed to save follow-up note.', 'নোট সংরক্ষণ করা যায়নি।'));
    } finally {
      setSavingNote(false);
    }
  };

  const liveRadiusKm = shopLocation?.radiusKm ?? shopSettings?.pickupServiceRadiusKm ?? 3;
  const radiusDisplay = fmtNum(liveRadiusKm);

  const scopedPickups = useMemo(
    () => pickups.filter((p) => !effectiveMyStopsOnly || isStopAssignedToUser(p, user)),
    [pickups, effectiveMyStopsOnly, user]
  );
  const scopedDeliveries = useMemo(
    () =>
      deliveries.filter(
        (o) =>
          (!localOnly || isLocalDeliveryOrder(o)) &&
          (!effectiveMyStopsOnly || isStopAssignedToUser(o, user))
      ),
    [deliveries, localOnly, effectiveMyStopsOnly, user]
  );

  const pendingPickupCount = scopedPickups.filter(
    (p) => p.status !== 'completed' && p.status !== 'collected'
  ).length;
  const totalScopedDeliveryCount = scopedDeliveries.length;
  const deliveredScopedCount = scopedDeliveries.filter(
    (o) => (o.currentStage || o.status) === 'delivered'
  ).length;

  return (
    <div className="space-y-5">
      {/* Header & Main 2-Tab Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl lg:text-[26px] font-bold text-[#0F172A] font-serif-title tracking-tight">
            {t('Pickups & Delivery', 'পিকআপ ও ডেলিভারি')}
          </h1>
          <p className="text-xs lg:text-[13.5px] text-[#475569] mt-0.5">
            {t(
              `Local fabric pickups (${radiusDisplay} km zone) and doorstep deliveries. Call, navigate, and tap one step when done.`,
              `${radiusDisplay} কি.মি. এলাকার কাপড় পিকআপ ও হোম ডেলিভারি। কল করুন, ম্যাপ দেখুন ও এক ট্যাপে সম্পন্ন করুন।`
            )}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="flex-1 sm:flex-initial flex items-center bg-[#EFECE6] p-1 rounded-2xl lg:rounded-xl border border-[#DCE0E6] text-xs lg:text-[13.5px]">
            <button
              type="button"
              onClick={() => handleSwitchTab('pickups')}
              className={`flex-1 sm:flex-initial min-h-[42px] lg:min-h-[36px] px-3.5 lg:px-4 py-2 lg:py-1.5 rounded-xl lg:rounded-lg font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                activeTab === 'pickups'
                  ? 'bg-[#1E293B] text-[#FCFBF8]'
                  : 'text-[#334155] hover:text-[#0F172A]'
              }`}
            >
              <Truck className="w-4 h-4 shrink-0" />
              <span>{t('Pickups', 'পিকআপ')}</span>
              <span className="font-mono tabular-nums text-[11px] lg:text-[12px] opacity-85">
                ({fmtNum(pendingPickupCount)})
              </span>
            </button>
            <button
              type="button"
              onClick={() => handleSwitchTab('deliveries')}
              className={`flex-1 sm:flex-initial min-h-[42px] lg:min-h-[36px] px-3.5 lg:px-4 py-2 lg:py-1.5 rounded-xl lg:rounded-lg font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                activeTab === 'deliveries'
                  ? 'bg-[#1E293B] text-[#FCFBF8]'
                  : 'text-[#334155] hover:text-[#0F172A]'
              }`}
            >
              <PackageCheck className="w-4 h-4 shrink-0" />
              <span>{t('Deliveries', 'ডেলিভারি')}</span>
              <span className="font-mono tabular-nums text-[11px] lg:text-[12px] opacity-85">
                ({fmtNum(totalScopedDeliveryCount)})
              </span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => fetchLogistics(false)}
            className="min-w-[44px] min-h-[44px] lg:min-w-[38px] lg:min-h-[38px] flex items-center justify-center rounded-xl bg-[#FCFBF8] hover:bg-[#EFECE6] border border-[#DCE0E6] text-[#334155] cursor-pointer transition-colors shrink-0"
            title={t('Refresh', 'রিফ্রেশ')}
            aria-label={t('Refresh', 'রিফ্রেশ')}
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Search & Status Filter Bar */}
      <div className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-3.5 lg:p-3 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        <div className="relative flex-1 min-w-0 lg:max-w-md">
          <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t(
              'Search order #, customer name, phone, or area...',
              'অর্ডার নম্বর, গ্রাহকের নাম, ফোন বা এলাকা খুঁজুন...'
            )}
            className="w-full min-h-[42px] lg:min-h-[38px] pl-9 pr-3 py-2 lg:py-1.5 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs lg:text-[13.5px] text-[#0F172A] placeholder:text-[#64748B] focus:outline-none focus:bg-[#FCFBF8] focus:border-[#1E293B]"
          />
        </div>

        {activeTab === 'pickups' ? (
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {(!isDeliveryStaff || canViewAllLocalStops) && (
              <label className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#F6F4EF] border border-[#DCE0E6] text-xs font-semibold text-[#0F172A] cursor-pointer whitespace-nowrap shrink-0">
                <input
                  type="checkbox"
                  checked={effectiveMyStopsOnly}
                  onChange={(e) => setMyStopsOnly(e.target.checked)}
                  className="accent-[#1E293B]"
                />
                <span>{t('My Stops', 'আমার কাজ')}</span>
              </label>
            )}

            {(
              [
                ['all', t('All', 'সব')],
                ['pending', t('Pending', 'বাকি')],
                ['in_transit', t('En Route', 'পথে')],
                ['completed', t('Collected', 'সংগৃহীত')],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setPickupFilter(val)}
                className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer border transition-colors whitespace-nowrap shrink-0 ${
                  pickupFilter === val
                    ? 'bg-[#1E293B] text-[#FCFBF8] border-[#1E293B]'
                    : 'bg-[#F6F4EF] text-[#334155] border-[#DCE0E6] hover:bg-[#EFECE6]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        ) : (
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {(!isDeliveryStaff || canViewAllLocalStops) && (
              <label className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#F6F4EF] border border-[#DCE0E6] text-xs font-semibold text-[#0F172A] cursor-pointer whitespace-nowrap shrink-0">
                <input
                  type="checkbox"
                  checked={effectiveMyStopsOnly}
                  onChange={(e) => setMyStopsOnly(e.target.checked)}
                  className="accent-[#1E293B]"
                />
                <span>{t('My Stops', 'আমার কাজ')}</span>
              </label>
            )}

            <label className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#F6F4EF] border border-[#DCE0E6] text-xs font-semibold text-[#0F172A] cursor-pointer whitespace-nowrap shrink-0">
              <input
                type="checkbox"
                checked={localOnly}
                onChange={(e) => setLocalOnly(e.target.checked)}
                className="accent-[#1E293B]"
              />
              <span>{t('Local Only', 'শুধু লোকাল')}</span>
            </label>

            {(
              [
                ['all', `${t('All', 'সব')} (${fmtNum(totalScopedDeliveryCount)})`],
                ['ready', t('Ready', 'প্রস্তুত')],
                ['out_for_delivery', t('Out Now', 'পথে')],
                ['delivered', `${t('Delivered', 'সম্পন্ন')} (${fmtNum(deliveredScopedCount)})`],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setDeliveryFilter(val)}
                className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer border transition-colors whitespace-nowrap shrink-0 ${
                  deliveryFilter === val
                    ? 'bg-[#1E293B] text-[#FCFBF8] border-[#1E293B]'
                    : 'bg-[#F6F4EF] text-[#334155] border-[#DCE0E6] hover:bg-[#EFECE6]'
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
          {loading ? (
            <div className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-10 text-center text-xs text-[#475569]">
              {t('Loading pickups...', 'পিকআপ লোড হচ্ছে...')}
            </div>
          ) : filteredPickups.length === 0 ? (
            <div className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-10 text-center space-y-1.5">
              <CheckCircle2 className="w-7 h-7 text-emerald-700 mx-auto" />
              <p className="text-sm font-bold text-[#0F172A]">
                {t('No pickups match this view', 'এই তালিকায় কোনো পিকআপ নেই')}
              </p>
              <p className="text-xs text-[#475569]">
                {t('Try switching the filter or check Deliveries.', 'অন্য ফিল্টার দেখুন অথবা ডেলিভারি ট্যাব খুলুন।')}
              </p>
            </div>
          ) : (
            filteredPickups.map((p) => {
              const status = p.status || 'pending';
              const isCompleted = status === 'completed' || status === 'collected';
              const isEnRoute = status === 'in_transit';
              const logs: any[] = Array.isArray(p.followUpLogs) ? p.followUpLogs : [];
              const navUrl = buildGoogleMapsNavigationUrl({
                lat: p.customerLat,
                lng: p.customerLng,
                address: p.formattedAddress || p.address || p.area,
              });

              return (
                <article
                  key={p.id}
                  className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-4 sm:p-5 space-y-3.5"
                >
                  {/* Clean Unboxed Header & Address */}
                  <div className="space-y-1.5">
                    <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5 text-xs">
                      <span className="font-mono tabular-nums font-bold text-[#0F172A]">
                        {p.orderNumber || p.order_number || p.id}
                      </span>
                      <span className="text-[#94A3B8]" aria-hidden="true">·</span>
                      <span
                        className={`font-semibold ${
                          isCompleted
                            ? 'text-emerald-700'
                            : isEnRoute
                            ? 'text-sky-700'
                            : 'text-amber-800'
                        }`}
                      >
                        {isCompleted
                          ? t('Collected', 'সংগৃহীত')
                          : isEnRoute
                          ? t('Rider En Route', 'রাইডার পথে')
                          : t('Pending Pickup', 'পিকআপ বাকি')}
                      </span>
                      {(p.pinQuality === 'needs_review' || p.pinQuality === 'approximate') && (
                        <>
                          <span className="text-[#94A3B8]" aria-hidden="true">·</span>
                          <span className="font-semibold text-amber-800">
                            {t('Verify Pin (Call First)', 'পিন যাচাই করুন (কল করুন)')}
                          </span>
                        </>
                      )}
                      <span className="text-[#94A3B8]" aria-hidden="true">·</span>
                      <span className="text-[#475569] inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        <span>{p.scheduledDate || t('Today', 'আজ')} · {p.slot || t('Morning', 'সকাল')}</span>
                      </span>
                      {p.pickupRouteSummary && Number.isFinite(Number(p.pickupRouteSummary.distanceKm)) ? (
                        <>
                          <span className="text-[#94A3B8]" aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums text-[#334155] inline-flex items-center gap-1">
                            <RouteIcon className="w-3 h-3" />
                            {Number(p.pickupRouteSummary.distanceKm).toFixed(1)} km
                            {Number.isFinite(Number(p.pickupRouteSummary.durationMinutes))
                              ? ` (~${formatRouteDuration(Number(p.pickupRouteSummary.durationMinutes))})`
                              : ''}
                          </span>
                        </>
                      ) : Number.isFinite(Number(p.distanceFromShopKm)) && p.distanceFromShopKm !== null ? (
                        <>
                          <span className="text-[#94A3B8]" aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums text-[#334155]">
                            {Number(p.distanceFromShopKm).toFixed(1)} km
                          </span>
                        </>
                      ) : null}
                    </div>

                    <h2 className="text-sm sm:text-base font-bold text-[#0F172A]">{p.customerName}</h2>

                    <div className="text-xs text-[#475569] flex items-start gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-[#334155] shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <span className="text-[#334155]">{p.address || p.area}</span>
                        {p.formattedAddress && p.formattedAddress !== p.address && (
                          <p className="text-[11px] text-[#64748B] mt-0.5">{p.formattedAddress}</p>
                        )}
                      </div>
                    </div>

                    <PickupManifestBlock
                      pickup={p}
                      onOpenPhoto={setPhotoLightbox}
                    />
                  </div>

                  {/* Primary Action Row: Call, WhatsApp, Navigate, Single Next Step */}
                  {(() => {
                    const ownedOrManager = !isDeliveryStaff || isStopAssignedToUser(p, user);
                    const hidePii = Boolean(p.contactRedacted || !ownedOrManager);
                    const waUrl = hidePii
                      ? null
                      : buildRiderWhatsAppUrl({
                          phone: p.customerPhone,
                          customerName: p.customerName,
                          orderNumber: p.orderNumber || p.order_number || p.id,
                          leg: 'pickup',
                          riderName: user?.name,
                          shopName: shopSettings?.shopName,
                          lang,
                        });
                    if (hidePii) {
                      return (
                        <div className="px-3 py-2 rounded-xl bg-[#F6F4EF] border border-[#DCE0E6] text-[11px] font-medium text-[#475569]">
                          {p.assignedRider || p.assigned_rider
                            ? t(
                                `Assigned to ${p.assignedRider || p.assigned_rider} — customer contact & actions restricted.`,
                                `${p.assignedRider || p.assigned_rider}-কে নির্ধারিত — গ্রাহকের তথ্য ও অ্যাকশন সীমিত।`
                              )
                            : t(
                                'Unassigned pickup — customer contact & actions unlock once assigned to you.',
                                'এখনও নির্ধারিত নয় — আপনার নামে অ্যাসাইন হলে গ্রাহকের তথ্য ও অ্যাকশন চালু হবে।'
                              )}
                        </div>
                      );
                    }
                    return (
                      <div className="grid grid-cols-3 sm:flex sm:flex-wrap items-center gap-2">
                        {p.customerPhone && (
                          <a
                            href={`tel:${p.customerPhone}`}
                            className="min-h-[44px] px-3 py-2 rounded-xl bg-[#F6F4EF] hover:bg-[#EFECE6] text-[#0F172A] border border-[#C5CBD4] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                          >
                            <PhoneCall className="w-3.5 h-3.5 shrink-0" />
                            <span className="font-mono tabular-nums truncate">{p.customerPhone}</span>
                          </a>
                        )}

                        {waUrl && (
                          <a
                            href={waUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-h-[44px] px-3 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                            title={t('Send "On My Way" WhatsApp message', 'হোয়াটসঅ্যাপে "পথে আছি" মেসেজ পাঠান')}
                          >
                            <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                            <span>{t('WhatsApp', 'হোয়াটসঅ্যাপ')}</span>
                          </a>
                        )}

                        <a
                          href={navUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[44px] px-3 py-2 rounded-xl bg-[#F6F4EF] hover:bg-[#EFECE6] text-[#0F172A] border border-[#C5CBD4] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                        >
                          <Navigation className="w-3.5 h-3.5 shrink-0" />
                          <span>{t('Maps', 'ম্যাপস')}</span>
                        </a>

                        {canEditOrders && !isCompleted && (
                          <button
                            type="button"
                            disabled={busyId === p.id}
                            onClick={() => handlePickupStatus(p, isEnRoute ? 'completed' : 'in_transit')}
                            className="col-span-3 sm:col-span-1 sm:ml-auto min-h-[44px] px-4 py-2 rounded-xl bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors whitespace-nowrap"
                          >
                            {isEnRoute ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <Truck className="w-4 h-4 shrink-0" />}
                            <span>
                              {isEnRoute
                                ? t('Mark Collected', 'সংগ্রহ সম্পন্ন')
                                : t('Start Pickup', 'পিকআপ শুরু')}
                            </span>
                          </button>
                        )}
                      </div>
                    );
                  })()}

                  {/* Secondary Utility Bar: Route & Status Drawer + Add Note */}
                  {(!isDeliveryStaff || isStopAssignedToUser(p, user)) && !p.contactRedacted && (
                    <div className="pt-2.5 border-t border-[#E5E2DC] flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setActiveRouteStop({ leg: 'pickup', item: p })}
                          className="min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold text-[#334155] hover:text-[#0F172A] hover:bg-[#EFECE6] inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
                        >
                          <MapIcon className="w-3.5 h-3.5" />
                          <span>{t('Route Map & Status', 'রুট ও স্ট্যাটাস')}</span>
                        </button>

                        {canEditOrders && (
                          <button
                            type="button"
                            onClick={() => {
                              setNoteTarget({
                                type: 'pickup',
                                id: p.id,
                                orderNumber: p.orderNumber || p.order_number || p.id,
                                customerName: p.customerName,
                              });
                              setNoteText('');
                            }}
                            className="min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold text-[#334155] hover:text-[#0F172A] hover:bg-[#EFECE6] inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
                          >
                            <MessageSquarePlus className="w-3.5 h-3.5" />
                            <span>{t('Add Note', 'নোট লিখুন')}</span>
                          </button>
                        )}
                      </div>

                      {logs.length > 0 && (
                        <div className="text-[11px] text-[#475569] truncate max-w-full sm:max-w-[55%]">
                          <strong className="text-[#0F172A]">{logs[0].by}:</strong> {logs[0].note}
                        </div>
                      )}
                    </div>
                  )}
                </article>
              );
            })
          )}
        </div>
      )}

      {/* TAB 2: LOCAL DOORSTEP DELIVERIES */}
      {activeTab === 'deliveries' && (
        <div className="space-y-3">
          {loading ? (
            <div className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-10 text-center text-xs text-[#475569]">
              {t('Loading deliveries...', 'ডেলিভারি লোড হচ্ছে...')}
            </div>
          ) : filteredDeliveries.length === 0 ? (
            <div className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-10 text-center space-y-1.5">
              <CheckCircle2 className="w-7 h-7 text-emerald-700 mx-auto" />
              <p className="text-sm font-bold text-[#0F172A]">
                {t('No deliveries match this view', 'এই তালিকায় কোনো ডেলিভারি নেই')}
              </p>
              <p className="text-xs text-[#475569]">
                {t('Try unchecking Local Only or switching the filter.', 'অন্য ফিল্টার ব্যবহার করে দেখুন।')}
              </p>
            </div>
          ) : (
            filteredDeliveries.map((o) => {
              const stage = o.currentStage || o.status || 'ready';
              const isDelivered = stage === 'delivered';
              const isOut = stage === 'out_for_delivery';
              const deliveryDest = o.deliveryAddress || o.pickupAddress;
              const recipientName = deliveryDest?.fullName || o.customerName;
              const phone = deliveryDest?.phone || o.customerPhone || o.pickupAddress?.phone;
              const cashInfo = getOrderCashDueInfo(o);
              const logs: any[] = Array.isArray(o.followUpLogs) ? o.followUpLogs : [];
              const fullAddress =
                [deliveryDest?.streetAddress, deliveryDest?.area, deliveryDest?.district]
                  .filter(Boolean)
                  .join(', ') || 'Chattogram';
              const navUrl = buildGoogleMapsNavigationUrl({
                lat: deliveryDest?.customerLat,
                lng: deliveryDest?.customerLng,
                address: deliveryDest?.formattedAddress || fullAddress,
              });
              const waUrl = buildRiderWhatsAppUrl({
                phone,
                customerName: recipientName,
                orderNumber: o.orderNumber || o.id,
                leg: 'delivery',
                balanceDue: cashInfo.needsCashCollection ? cashInfo.balanceDue : 0,
                riderName: user?.name,
                shopName: shopSettings?.shopName,
                lang,
              });
              const routeSummary = o.deliveryRouteSummary || deliveryDest?.routeSummary;

              return (
                <article
                  key={o.id}
                  className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-4 sm:p-5 space-y-3.5"
                >
                  {/* Clean Unboxed Header & Address */}
                  <div className="space-y-1.5">
                    <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5 text-xs">
                      <span className="font-mono tabular-nums font-bold text-[#0F172A]">
                        {o.orderNumber || o.id}
                      </span>
                      <span className="text-[#94A3B8]" aria-hidden="true">·</span>
                      <span
                        className={`font-semibold ${
                          isDelivered
                            ? 'text-emerald-700'
                            : isOut
                            ? 'text-sky-700'
                            : 'text-amber-800'
                        }`}
                      >
                        {isDelivered
                          ? t('Delivered', 'ডেলিভারি সম্পন্ন')
                          : isOut
                          ? t('Out for Delivery', 'ডেলিভারির পথে')
                          : t('Ready to Deliver', 'ডেলিভারির জন্য প্রস্তুত')}
                      </span>
                      {o.isReadyMade && (
                        <>
                          <span className="text-[#94A3B8]" aria-hidden="true">·</span>
                          <span className="text-[#475569] font-medium">{t('Ready-Made', 'রেডিমেড')}</span>
                        </>
                      )}
                      {(o.pinQuality === 'needs_review' || o.pinQuality === 'approximate') && (
                        <>
                          <span className="text-[#94A3B8]" aria-hidden="true">·</span>
                          <span className="font-semibold text-amber-800">
                            {t('Verify Pin (Call First)', 'পিন যাচাই করুন (কল করুন)')}
                          </span>
                        </>
                      )}
                      {cashInfo.needsCashCollection && !isDelivered && (
                        <>
                          <span className="text-[#94A3B8]" aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 font-mono tabular-nums font-bold text-amber-800">
                            <Banknote className="w-3.5 h-3.5" />
                            <span>
                              {cashInfo.isPartialAdvance
                                ? t('Collect Due', 'বাকি ক্যাশ')
                                : t('Collect', 'ক্যাশ')}{' '}
                              {formatBDT(cashInfo.balanceDue, { useBanglaNumerals: isBn })}
                            </span>
                          </span>
                        </>
                      )}
                      {cashInfo.isSettled && !isDelivered && (
                        <>
                          <span className="text-[#94A3B8]" aria-hidden="true">·</span>
                          <span className="font-semibold text-emerald-700">
                            {t('Prepaid', 'পরিশোধিত')}
                          </span>
                        </>
                      )}
                      {isDelivered && Number(o.codCollectedAmount || 0) > 0 && (
                        <>
                          <span className="text-[#94A3B8]" aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 font-mono tabular-nums font-semibold text-emerald-700">
                            <Banknote className="w-3.5 h-3.5" />
                            <span>
                              {t('Collected', 'ক্যাশ প্রাপ্ত')}{' '}
                              {formatBDT(Number(o.codCollectedAmount), { useBanglaNumerals: isBn })}
                            </span>
                          </span>
                        </>
                      )}
                      {routeSummary && Number.isFinite(Number(routeSummary.distanceKm)) && (
                        <>
                          <span className="text-[#94A3B8]" aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums text-[#334155]">
                            {Number(routeSummary.distanceKm).toFixed(1)} km
                            {Number.isFinite(Number(routeSummary.durationMinutes))
                              ? ` (~${formatRouteDuration(Number(routeSummary.durationMinutes))})`
                              : ''}
                          </span>
                        </>
                      )}
                    </div>

                    <h2 className="text-sm sm:text-base font-bold text-[#0F172A]">
                      {recipientName}
                      <span className="font-normal text-xs text-[#475569]">
                        {' '}· {o.garment?.nameEn || t('Order Item', 'পোশাক')}
                      </span>
                    </h2>

                    <div className="text-xs text-[#475569] flex items-start gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-[#334155] shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <span className="text-[#334155]">{fullAddress}</span>
                        {deliveryDest?.formattedAddress &&
                          deliveryDest.formattedAddress !== deliveryDest.streetAddress && (
                            <p className="text-[11px] text-[#64748B] mt-0.5">
                              {deliveryDest.formattedAddress}
                            </p>
                          )}
                      </div>
                    </div>

                    {cashInfo.isPartialAdvance && !isDelivered && (
                      <p className="text-[11px] text-[#475569]">
                        {t(
                          `Advance paid: ${formatBDT(cashInfo.advancePaid)} of ${formatBDT(cashInfo.grandTotal)} · Collect remaining ${formatBDT(cashInfo.balanceDue)}`,
                          `অগ্রিম পরিশোধিত: ${formatBDT(cashInfo.advancePaid, { useBanglaNumerals: true })} / ${formatBDT(cashInfo.grandTotal, { useBanglaNumerals: true })} · বাকি ${formatBDT(cashInfo.balanceDue, { useBanglaNumerals: true })} সংগ্রহ করুন`
                        )}
                      </p>
                    )}

                    {o.assignedRider && (
                      <p className="text-[11px] text-[#475569] inline-flex items-center gap-1">
                        <UserCheck className="w-3 h-3 text-[#334155]" />
                        <span>
                          {t('Rider:', 'রাইডার:')} <strong className="text-[#0F172A]">{o.assignedRider}</strong>
                        </span>
                      </p>
                    )}
                  </div>

                  {/* Primary Action Row: Call, WhatsApp, Navigate, Single Next Step */}
                  {(!isDeliveryStaff || isStopAssignedToUser(o, user)) && !o.contactRedacted ? (
                    <>
                      <div className="grid grid-cols-3 sm:flex sm:flex-wrap items-center gap-2">
                        {phone && (
                          <a
                            href={`tel:${phone}`}
                            className="min-h-[44px] px-3 py-2 rounded-xl bg-[#F6F4EF] hover:bg-[#EFECE6] text-[#0F172A] border border-[#C5CBD4] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                          >
                            <PhoneCall className="w-3.5 h-3.5 shrink-0" />
                            <span className="font-mono tabular-nums truncate">{phone}</span>
                          </a>
                        )}

                        {waUrl && (
                          <a
                            href={waUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-h-[44px] px-3 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                            title={t('Send "On My Way" WhatsApp message', 'হোয়াটসঅ্যাপে "পথে আছি" মেসেজ পাঠান')}
                          >
                            <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                            <span>{t('WhatsApp', 'হোয়াটসঅ্যাপ')}</span>
                          </a>
                        )}

                        <a
                          href={navUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[44px] px-3 py-2 rounded-xl bg-[#F6F4EF] hover:bg-[#EFECE6] text-[#0F172A] border border-[#C5CBD4] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                        >
                          <Navigation className="w-3.5 h-3.5 shrink-0" />
                          <span>{t('Maps', 'ম্যাপস')}</span>
                        </a>

                        {canEditOrders && !isDelivered && (
                          <button
                            type="button"
                            disabled={busyId === o.id}
                            onClick={() =>
                              handleDeliveryStatus(o, isOut ? 'delivered' : 'out_for_delivery')
                            }
                            className="col-span-3 sm:col-span-1 sm:ml-auto min-h-[44px] px-4 py-2 rounded-xl bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors whitespace-nowrap"
                          >
                            {isOut ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <Navigation className="w-4 h-4 shrink-0" />}
                            <span>
                              {isOut
                                ? cashInfo.needsCashCollection
                                  ? t('Collect & Deliver', 'ক্যাশ ও ডেলিভারি')
                                  : t('Mark Delivered', 'ডেলিভারি সম্পন্ন')
                                : t('Start Delivery', 'ডেলিভারি শুরু')}
                            </span>
                          </button>
                        )}
                      </div>

                      {/* Secondary Utility Bar: Route & Status Drawer + Add Note */}
                      <div className="pt-2.5 border-t border-[#E5E2DC] flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setActiveRouteStop({ leg: 'delivery', item: o })}
                            className="min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold text-[#334155] hover:text-[#0F172A] hover:bg-[#EFECE6] inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
                          >
                            <MapIcon className="w-3.5 h-3.5" />
                            <span>{t('Route Map & Status', 'রুট ও স্ট্যাটাস')}</span>
                          </button>

                          {canEditOrders && (
                            <button
                              type="button"
                              onClick={() => {
                                setNoteTarget({
                                  type: 'delivery',
                                  id: o.id,
                                  orderNumber: o.orderNumber || o.id,
                                  customerName: recipientName,
                                });
                                setNoteText('');
                              }}
                              className="min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold text-[#334155] hover:text-[#0F172A] hover:bg-[#EFECE6] inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
                            >
                              <MessageSquarePlus className="w-3.5 h-3.5" />
                              <span>{t('Add Note', 'নোট লিখুন')}</span>
                            </button>
                          )}
                        </div>

                        {logs.length > 0 && (
                          <div className="text-[11px] text-[#475569] truncate max-w-full sm:max-w-[55%]">
                            <strong className="text-[#0F172A]">{logs[0].by}:</strong> {logs[0].note}
                          </div>
                        )}
                      </div>
                    </>
                  ) : (
                    <div className="px-3 py-2 rounded-xl bg-[#F6F4EF] border border-[#DCE0E6] text-[11px] font-medium text-[#475569]">
                      {o.assignedRider
                        ? t(
                            `Assigned to ${o.assignedRider} — customer contact & actions restricted.`,
                            `${o.assignedRider}-কে নির্ধারিত — গ্রাহকের তথ্য ও অ্যাকশন সীমিত।`
                          )
                        : t(
                            'Unassigned delivery — customer contact & actions unlock once assigned to you.',
                            'এখনও নির্ধারিত নয় — আপনার নামে অ্যাসাইন হলে গ্রাহকের তথ্য ও অ্যাকশন চালু হবে।'
                          )}
                    </div>
                  )}
                </article>
              );
            })
          )}
        </div>
      )}

      {/* Bilingual Leg-Specific Follow-up Note Modal */}
      {noteTarget && (() => {
        const isPickupNote = noteTarget.type === 'pickup';
        const presets = isPickupNote ? PICKUP_FOLLOWUP_PRESETS : DELIVERY_FOLLOWUP_PRESETS;
        return (
          <ModalShell
            onClose={() => setNoteTarget(null)}
            onSubmit={handleSaveFollowUpNote}
            maxWidthClass="max-w-md"
            title={
              isPickupNote
                ? t('Pickup Follow-up Note', 'পিকআপ ফলো-আপ নোট')
                : t('Delivery Follow-up Note', 'ডেলিভারি ফলো-আপ নোট')
            }
            subtitle={`${noteTarget.orderNumber} · ${noteTarget.customerName}`}
            icon={
              <div className="w-8 h-8 rounded-lg bg-[#EFECE6] border border-[#DCE0E6] text-[#1E293B] flex items-center justify-center">
                <MessageSquarePlus className="w-4 h-4" />
              </div>
            }
            bodyClassName="p-5 space-y-4"
            footer={
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setNoteTarget(null)}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[#EFECE6] hover:bg-[#E2DFD7] text-[#334155] text-xs font-semibold cursor-pointer transition-colors"
                >
                  {t('Cancel', 'বাতিল')}
                </button>
                <button
                  type="submit"
                  disabled={savingNote}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{t('Save Note', 'সংরক্ষণ করুন')}</span>
                </button>
              </div>
            }
          >
            <div className="space-y-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#475569]">
                {isPickupNote
                  ? t('Quick Pickup Notes', 'দ্রুত পিকআপ নোট')
                  : t('Quick Delivery Notes', 'দ্রুত ডেলিভারি নোট')}
              </span>
              <div className="flex flex-wrap gap-1.5">
                {presets.map((preset) => {
                  const label = t(preset.en, preset.bn);
                  const selected = noteText.trim() === label;
                  return (
                    <button
                      key={preset.en}
                      type="button"
                      onClick={() => setNoteText(label)}
                      className={`min-h-[40px] text-xs px-3 py-2 rounded-xl border cursor-pointer text-left transition-colors ${
                        selected
                          ? 'bg-[#EFECE6] border-[#1E293B] text-[#0F172A] font-semibold'
                          : 'bg-[#F6F4EF] hover:bg-[#EFECE6] text-[#0F172A] border-[#DCE0E6]'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>

            <textarea
              ref={noteTextRef}
              rows={3}
              value={noteText}
              onChange={(e) => setNoteText(e.target.value)}
              placeholder={
                isPickupNote
                  ? t(
                      'Write pickup call outcome, fabric readiness, or rescheduled time...',
                      'পিকআপ কলের ফলাফল, কাপড় প্রস্তুতি বা পরিবর্তিত সময় লিখুন...'
                    )
                  : t(
                      'Write delivery call outcome, doorstep handoff, or cash note...',
                      'ডেলিভারি কলের ফলাফল, পার্সেল হস্তান্তর বা ক্যাশ সংক্রান্ত নোট লিখুন...'
                    )
              }
              className="w-full p-3 rounded-xl bg-[#F6F4EF] border border-[#C5CBD4] text-xs text-[#0F172A] focus:outline-none focus:bg-[#FCFBF8] focus:border-[#1E293B]"
            />
          </ModalShell>
        );
      })()}

      {/* Driver Slide-Over Route & Status Stop Drawer (Active Leg Only, Zero Duplication) */}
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
          : null;

        const deliveryStop = !isPickupStop && deliveryDest
          ? {
              lat: deliveryDest.customerLat ?? item.customerLat,
              lng: deliveryDest.customerLng ?? item.customerLng,
              label: deliveryDest.fullName || item.customerName,
              formattedAddress:
                deliveryDest.formattedAddress ||
                [deliveryDest.streetAddress, deliveryDest.area, deliveryDest.district].filter(Boolean).join(', '),
              streetAddress: deliveryDest.streetAddress,
              routeSummary: item.deliveryRouteSummary || deliveryDest.routeSummary,
            }
          : null;

        const stopPhone = isPickupStop
          ? item.customerPhone || item.phone
          : deliveryDest?.phone || item.customerPhone || item.pickupAddress?.phone;
        const stopOrderNumber = item.orderNumber || item.order_number || item.id;
        const stopCashInfo = !isPickupStop ? getOrderCashDueInfo(item) : null;
        const deliveryParcel = !isPickupStop ? extractDeliveryParcelSummary(item) : null;
        const stopWaUrl = buildRiderWhatsAppUrl({
          phone: stopPhone,
          customerName: deliveryDest?.fullName && !isPickupStop ? deliveryDest.fullName : item.customerName,
          orderNumber: stopOrderNumber,
          leg,
          balanceDue: stopCashInfo?.needsCashCollection ? stopCashInfo.balanceDue : 0,
          riderName: user?.name,
          shopName: shopSettings?.shopName,
          lang,
        });

        const currentPickupStatus =
          item.status === 'completed' || item.status === 'collected'
            ? 'completed'
            : item.status === 'in_transit'
            ? 'in_transit'
            : 'scheduled';

        const rawDelivStage = item.currentStage || item.status || 'ready';
        const currentDeliveryStatus: 'ready' | 'out_for_delivery' | 'delivered' =
          rawDelivStage === 'delivered'
            ? 'delivered'
            : rawDelivStage === 'out_for_delivery'
            ? 'out_for_delivery'
            : 'ready';

        const currentStatusLabel = isPickupStop
          ? currentPickupStatus === 'completed'
            ? t('Collected', 'সংগৃহীত')
            : currentPickupStatus === 'in_transit'
            ? t('En Route', 'পথে আছে')
            : t('Pending Pickup', 'পিকআপ বাকি')
          : currentDeliveryStatus === 'delivered'
          ? t('Delivered', 'ডেলিভারি সম্পন্ন')
          : currentDeliveryStatus === 'out_for_delivery'
          ? t('Out for Delivery', 'ডেলিভারির পথে')
          : t('Ready to Deliver', 'প্রস্তুত');

        return (
          <ViewportPortal onClose={() => setActiveRouteStop(null)}>
            <div
              className="fixed inset-0 z-[60] bg-[#0F172A]/45 backdrop-blur-xs flex justify-end"
              onClick={() => setActiveRouteStop(null)}
            >
              <div
                className="w-full max-w-lg h-full bg-[#FCFBF8] shadow-2xl border-l border-[#DCE0E6] flex flex-col overflow-hidden"
                onClick={(e) => e.stopPropagation()}
              >
                {/* Drawer Header */}
                <div className="px-5 py-4 border-b border-[#DCE0E6] bg-[#F6F4EF] flex items-start justify-between gap-3 shrink-0">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap text-xs">
                      <span
                        className={`font-bold ${
                          isPickupStop ? 'text-blue-700' : 'text-emerald-700'
                        }`}
                      >
                        {isPickupStop ? t('Pickup Stop', 'পিকআপ স্টপ') : t('Delivery Stop', 'ডেলিভারি স্টপ')}
                      </span>
                      <span className="text-[#94A3B8]" aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums font-bold text-[#334155]">
                        #{stopOrderNumber}
                      </span>
                      <span className="text-[#94A3B8]" aria-hidden="true">·</span>
                      <span className="font-semibold text-[#1E293B]">
                        {currentStatusLabel}
                      </span>
                    </div>
                    <h2 className="text-base font-bold text-[#0F172A] mt-1 truncate">
                      {deliveryDest?.fullName && !isPickupStop ? deliveryDest.fullName : item.customerName}
                    </h2>
                  </div>

                  <button
                    type="button"
                    onClick={() => setActiveRouteStop(null)}
                    aria-label={t('Close route drawer', 'বন্ধ করুন')}
                    className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl bg-[#FCFBF8] hover:bg-[#EFECE6] border border-[#DCE0E6] text-[#334155] cursor-pointer shrink-0 transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Drawer Body */}
                <div className="flex-1 overflow-y-auto p-5 space-y-4">
                  {/* 1. Single Active-Leg Route, Address & 2 Google Maps Links (Wrapped in ErrorBoundary for null-coordinate walk-ins) */}
                  <ErrorBoundary
                    fallbackTitle={t('Location not available', 'অবস্থান পাওয়া যায়নি')}
                    fallbackMessage={t(
                      'Route map coordinates are not available for this order.',
                      'এই অর্ডারের জন্য রুট ম্যাপের অবস্থান পাওয়া যায়নি।'
                    )}
                  >
                    <OrderRouteMap
                      workshop={workshopInfo}
                      pickup={pickupStop}
                      delivery={deliveryStop}
                      defaultLeg={leg}
                      singleLegOnly={true}
                      isBn={isBn}
                    />
                  </ErrorBoundary>

                  {/* 2. Direct Customer Contact Actions */}
                  {(stopPhone || stopWaUrl) && (
                    <div className="grid grid-cols-2 gap-2">
                      {stopPhone && (
                        <a
                          href={`tel:${stopPhone}`}
                          className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-[#F6F4EF] hover:bg-[#EFECE6] text-[#0F172A] border border-[#C5CBD4] font-semibold text-xs transition-colors"
                        >
                          <PhoneCall className="w-4 h-4 shrink-0" />
                          <span className="font-mono tabular-nums truncate">{stopPhone}</span>
                        </a>
                      )}
                      {stopWaUrl && (
                        <a
                          href={stopWaUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 font-semibold text-xs transition-colors"
                        >
                          <MessageCircle className="w-4 h-4 shrink-0" />
                          <span>{t('WhatsApp', 'হোয়াটসঅ্যাপ')}</span>
                        </a>
                      )}
                    </div>
                  )}

                  {/* 3. Leg-Specific Stop Manifest */}
                  {isPickupStop ? (
                    <PickupManifestBlock
                      pickup={item}
                      onOpenPhoto={setPhotoLightbox}
                    />
                  ) : (
                    deliveryParcel && (
                      <div className="rounded-2xl border border-[#DCE0E6] bg-[#F6F4EF] p-4 space-y-3 text-xs">
                        {/* Parcel Header */}
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 font-bold text-[#0F172A]">
                            <Package className="w-4 h-4 text-[#1E293B] shrink-0" />
                            <span>{t('Parcel & Payment', 'পার্সেল ও পেমেন্ট')}</span>
                          </div>
                          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#475569]">
                            <span>{t(deliveryParcel.categoryEn, deliveryParcel.categoryBn)}</span>
                            <span className="text-[#94A3B8]" aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums font-bold text-[#0F172A]">
                              {fmtNum(deliveryParcel.totalPieces)} {t(deliveryParcel.totalPieces === 1 ? 'pc' : 'pcs', 'পিস')}
                            </span>
                          </div>
                        </div>

                        {/* Item Lines */}
                        {deliveryParcel.items.length > 0 && (
                          <div className="rounded-xl border border-[#DCE0E6] bg-[#FCFBF8] divide-y divide-[#EFECE6]">
                            {deliveryParcel.items.map((line, idx) => (
                              <div
                                key={`${line.nameEn}-${idx}`}
                                className="px-3 py-2.5 flex items-start justify-between gap-3"
                              >
                                <div className="min-w-0">
                                  <p className="font-semibold text-[#0F172A] break-words">
                                    {t(line.nameEn, line.nameBn)}
                                  </p>
                                  {(line.detailEn || line.detailBn) && (
                                    <p className="text-[11px] text-[#475569] mt-0.5 break-words">
                                      {t(line.detailEn || '', line.detailBn || line.detailEn || '')}
                                    </p>
                                  )}
                                </div>
                                <span className="font-mono tabular-nums font-bold text-[#1E293B] shrink-0">
                                  ×{fmtNum(line.quantity)}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}

                        {/* Payment Status Guidance */}
                        {stopCashInfo && (
                          currentDeliveryStatus === 'delivered' ? (
                            <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50/80 px-3 py-2.5 text-emerald-900">
                              <span className="font-semibold inline-flex items-center gap-1.5">
                                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                                <span>{t('Delivered & Settled', 'ডেলিভারি ও পেমেন্ট সম্পন্ন')}</span>
                              </span>
                              {Number(item.codCollectedAmount || 0) > 0 && (
                                <span className="font-mono tabular-nums font-bold">
                                  {formatBDT(Number(item.codCollectedAmount), { useBanglaNumerals: isBn })}
                                </span>
                              )}
                            </div>
                          ) : stopCashInfo.needsCashCollection ? (
                            <div className="rounded-xl border border-amber-200 bg-[#FEFCE8] p-3 space-y-1.5 text-amber-950">
                              <div className="flex items-center justify-between text-[11px] text-amber-900/80">
                                <span>{t('Order Total', 'মোট মূল্য')}</span>
                                <span className="font-mono tabular-nums font-semibold">
                                  {formatBDT(stopCashInfo.grandTotal, { useBanglaNumerals: isBn })}
                                </span>
                              </div>
                              {stopCashInfo.advancePaid > 0 && (
                                <div className="flex items-center justify-between text-[11px] text-emerald-800">
                                  <span>{t('Advance Paid Online', 'অনলাইন অগ্রিম')}</span>
                                  <span className="font-mono tabular-nums font-semibold">
                                    −{formatBDT(stopCashInfo.advancePaid, { useBanglaNumerals: isBn })}
                                  </span>
                                </div>
                              )}
                              <div className="pt-1.5 border-t border-amber-200/80 flex items-center justify-between">
                                <span className="font-bold inline-flex items-center gap-1.5">
                                  <Banknote className="w-4 h-4 text-amber-700 shrink-0" />
                                  <span>{t('Collect Cash at Doorstep', 'ডেলিভারিতে ক্যাশ সংগ্রহ করুন')}</span>
                                </span>
                                <span className="font-mono tabular-nums font-bold text-sm text-amber-900">
                                  {formatBDT(stopCashInfo.balanceDue, { useBanglaNumerals: isBn })}
                                </span>
                              </div>
                            </div>
                          ) : (
                            <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50/80 px-3 py-2.5 text-emerald-900">
                              <span className="font-semibold inline-flex items-center gap-1.5">
                                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                                <span>{t('Prepaid — Do Not Collect Cash', 'অগ্রিম পরিশোধিত — ক্যাশ নেবেন না')}</span>
                              </span>
                              <span className="font-mono tabular-nums font-bold text-emerald-800">
                                {formatBDT(0, { useBanglaNumerals: isBn })}
                              </span>
                            </div>
                          )
                        )}
                      </div>
                    )
                  )}

                  {/* 4. Simplified 3-Step Stop Status Controls */}
                  {canEditOrders && (
                    <div className="rounded-2xl border border-[#DCE0E6] bg-[#FCFBF8] p-4 space-y-2.5">
                      <span className="block text-xs font-bold text-[#0F172A]">
                        {isPickupStop
                          ? t('Update Pickup Step', 'পিকআপের ধাপ আপডেট করুন')
                          : t('Update Delivery Step', 'ডেলিভারির ধাপ আপডেট করুন')}
                      </span>

                      {isPickupStop ? (
                        <div className="grid grid-cols-3 gap-2">
                          {(
                            [
                              { value: 'scheduled', en: 'Pending', bn: 'বাকি' },
                              { value: 'in_transit', en: 'En Route', bn: 'পথে আছি' },
                              { value: 'completed', en: 'Collected', bn: 'সংগৃহীত' },
                            ] as const
                          ).map((step) => {
                            const active = currentPickupStatus === step.value;
                            return (
                              <button
                                key={step.value}
                                type="button"
                                disabled={busyId === item.id || active}
                                onClick={() => handlePickupStatus(item, step.value)}
                                className={`min-h-[44px] px-2.5 py-2 rounded-xl border text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60 ${
                                  active
                                    ? 'bg-[#1E293B] text-[#FCFBF8] border-[#1E293B]'
                                    : 'bg-[#F6F4EF] text-[#0F172A] border-[#DCE0E6] hover:bg-[#EFECE6]'
                                }`}
                              >
                                {t(step.en, step.bn)}
                              </button>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="grid grid-cols-3 gap-2">
                          {(
                            [
                              { value: 'ready', en: 'Ready', bn: 'প্রস্তুত' },
                              { value: 'out_for_delivery', en: 'Out Now', bn: 'পথে আছি' },
                              { value: 'delivered', en: 'Delivered', bn: 'সম্পন্ন' },
                            ] as const
                          ).map((step) => {
                            const active = currentDeliveryStatus === step.value;
                            const isTerminalDelivered = currentDeliveryStatus === 'delivered';
                            const illegalFromReady =
                              currentDeliveryStatus === 'ready' && step.value === 'delivered';
                            return (
                              <button
                                key={step.value}
                                type="button"
                                disabled={
                                  busyId === item.id ||
                                  active ||
                                  isTerminalDelivered ||
                                  illegalFromReady
                                }
                                onClick={() => handleDeliveryStatus(item, step.value)}
                                className={`min-h-[44px] px-2.5 py-2 rounded-xl border text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60 ${
                                  active
                                    ? 'bg-[#1E293B] text-[#FCFBF8] border-[#1E293B]'
                                    : 'bg-[#F6F4EF] text-[#0F172A] border-[#DCE0E6] hover:bg-[#EFECE6]'
                                }`}
                              >
                                {t(step.en, step.bn)}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </ViewportPortal>
        );
      })()}

      <RiderCashConfirmModal
        target={cashConfirmTarget}
        submitting={confirmingCash}
        onClose={() => setCashConfirmTarget(null)}
        onConfirm={handleConfirmCashDelivery}
      />

      <PickupPhotoLightbox
        state={photoLightbox}
        onClose={() => setPhotoLightbox(null)}
        onChangeIndex={(nextIndex) =>
          setPhotoLightbox((prev) => (prev ? { ...prev, index: nextIndex } : null))
        }
      />

      <AdminActionConfirmModal
        open={Boolean(stepConfirm)}
        loading={Boolean(stepConfirm && busyId === stepConfirm.item.id)}
        orderNumber={stepConfirm?.orderNumber}
        title={
          stepConfirm?.leg === 'pickup'
            ? t('Confirm Pickup Status Change', 'পিকআপ স্ট্যাটাস পরিবর্তন নিশ্চিত করুন')
            : t('Confirm Delivery Status Change', 'ডেলিভারি স্ট্যাটাস পরিবর্তন নিশ্চিত করুন')
        }
        highlightLabel={
          stepConfirm ? `${stepConfirm.fromLabel} → ${stepConfirm.toLabel}` : undefined
        }
        confirmLabel={t('Confirm Update', 'নিশ্চিত করুন')}
        onCancel={() => setStepConfirm(null)}
        onConfirm={async () => {
          if (!stepConfirm) return;
          if (stepConfirm.leg === 'pickup' && stepConfirm.nextPickupStatus) {
            await executePickupStatus(stepConfirm.item, stepConfirm.nextPickupStatus);
          } else if (stepConfirm.leg === 'delivery' && stepConfirm.nextDeliveryStage) {
            await executeDeliveryStatus(stepConfirm.item, stepConfirm.nextDeliveryStage);
          }
        }}
      />
    </div>
  );
};
