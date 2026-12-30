import React, { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useTailor } from '../../context/TailorContext';
import { useRouter } from '../../context/RouterContext';
import { adminApi, alterationsApi, ADMIN_COUNTS_CHANGED_EVENT } from '../../services/api';
import {
  canAccessStaffRoute,
  getStaffRoleTier,
  hasPermission,
  hasStaffCapability,
  isDeliveryStaffUser,
  isWorkshopStaffUser,
} from '../../utils/permissions';
import { formatBDT, toBengaliNumerals } from '../../utils/currency';
import { buildGoogleMapsNavigationUrl } from '../../utils/googleMapsLinks';
import {
  buildRiderWhatsAppUrl,
  getOrderCashDueInfo,
  isDhakaToday,
  isLocalDeliveryOrder,
  isStopAssignedToUser,
  OrderCashDueInfo,
} from '../../utils/logisticsHelpers';
import { RiderCashConfirmModal, RiderCashConfirmTarget } from './RiderCashConfirmModal';
import {
  PickupManifestBlock,
  PickupPhotoLightbox,
  PickupPhotoLightboxState,
} from './PickupManifestBlock';
import { AdminJobSlipPrint } from '../admin/AdminJobSlipPrint';
import { toast } from 'sonner';
import {
  Truck,
  PackageCheck,
  Navigation,
  Scissors,
  ShoppingBag,
  CheckCircle2,
  RefreshCw,
  ArrowRight,
  PhoneCall,
  MapPin,
  Shirt,
  ChevronRight,
  Clock,
  Banknote,
  MessageCircle,
  Printer,
} from 'lucide-react';

interface StaffMetrics {
  pendingPickups: number;
  enroutePickups: number;
  readyDeliveries: number;
  outDeliveries: number;
  deliveredCount: number;
  activeOrders: number;
  inWorkshop: number;
  pendingAlterations: number;
  todayPickupsDone: number;
  todayDeliveriesDone: number;
  todayCashToHandOver: number;
  todayCashOrdersCount: number;
}

interface RiderStop {
  key: string;
  leg: 'pickup' | 'delivery';
  id: string;
  orderNumber: string;
  customerName: string;
  phone?: string;
  address: string;
  navUrl: string;
  statusLabel: string;
  statusTone: 'amber' | 'sky';
  nextActionLabel: string;
  nextActionType: 'start_pickup' | 'complete_pickup' | 'start_delivery' | 'complete_delivery';
  isUrgent: boolean;
  isAssignedToMe: boolean;
  contactRedacted?: boolean;
  assignedRider?: string;
  cashInfo?: OrderCashDueInfo;
  subLabel?: string;
  raw: any;
}

const STAGE_LABELS: Record<string, { en: string; bn: string }> = {
  order_placed: { en: 'New Order', bn: 'নতুন অর্ডার' },
  pending: { en: 'Pending', bn: 'পেন্ডিং' },
  fabric_pickup_scheduled: { en: 'Pickup Scheduled', bn: 'পিকআপ শিডিউলড' },
  fabric_received_at_shop: { en: 'At Workshop', bn: 'ওয়ার্কশপে এসেছে' },
  fabric_received: { en: 'At Workshop', bn: 'ওয়ার্কশপে এসেছে' },
  cutting_in_progress: { en: 'Cutting', bn: 'কাটিং চলছে' },
  cutting: { en: 'Cutting', bn: 'কাটিং চলছে' },
  stitching_in_progress: { en: 'Stitching', bn: 'সেলাই চলছে' },
  sewing: { en: 'Stitching', bn: 'সেলাই চলছে' },
  quality_and_ironing: { en: 'Quality & Ironing', bn: 'মান যাচাই ও আয়রন' },
  quality_check: { en: 'Quality Check', bn: 'মান যাচাই' },
  ready_for_delivery: { en: 'Ready to Deliver', bn: 'ডেলিভারির জন্য প্রস্তুত' },
  out_for_delivery: { en: 'Out for Delivery', bn: 'ডেলিভারির পথে' },
  delivered: { en: 'Delivered', bn: 'ডেলিভারি সম্পন্ন' },
};

export const StaffDashboard: React.FC = () => {
  const { user } = useAuth();
  const { lang, t, shopSettings } = useTailor();
  const { navigate } = useRouter();

  const isBn = lang === 'bn';
  const fmtNum = (val: number) => (isBn ? toBengaliNumerals(val) : String(val));

  const isDeliveryStaff = isDeliveryStaffUser(user);
  const isWorkshopStaff = isWorkshopStaffUser(user);
  const roleTier = getStaffRoleTier(user);
  const canViewOrders = hasPermission(user, 'orders', 'view');
  const canEditOrders = hasPermission(user, 'orders', 'edit');
  const canViewAllLocalStops = hasStaffCapability(user, 'canViewAllLocalStops');
  const canProduction = !isDeliveryStaff && canAccessStaffRoute(user, '/staff/production');
  const canLogistics = canAccessStaffRoute(user, '/staff/local-logistics');
  const canProducts = !isDeliveryStaff && canAccessStaffRoute(user, '/staff/products');
  const canAlterations = canAccessStaffRoute(user, '/staff/alterations');

  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [photoLightbox, setPhotoLightbox] = useState<PickupPhotoLightboxState | null>(null);
  const [stopScope, setStopScope] = useState<'all' | 'mine'>('mine');
  const [orderScope, setOrderScope] = useState<'mine' | 'all'>(() =>
    isWorkshopStaffUser(user) ? 'mine' : 'all'
  );
  const [orderScopeInitialized, setOrderScopeInitialized] = useState(false);
  const [jobSlipOrder, setJobSlipOrder] = useState<any | null>(null);
  const [cashConfirmTarget, setCashConfirmTarget] = useState<RiderCashConfirmTarget | null>(null);
  const [confirmingCash, setConfirmingCash] = useState(false);
  const [metrics, setMetrics] = useState<StaffMetrics>({
    pendingPickups: 0,
    enroutePickups: 0,
    readyDeliveries: 0,
    outDeliveries: 0,
    deliveredCount: 0,
    activeOrders: 0,
    inWorkshop: 0,
    pendingAlterations: 0,
    todayPickupsDone: 0,
    todayDeliveriesDone: 0,
    todayCashToHandOver: 0,
    todayCashOrdersCount: 0,
  });
  const [riderStops, setRiderStops] = useState<RiderStop[]>([]);
  const [activeOrdersAll, setActiveOrdersAll] = useState<any[]>([]);

  const loadWorkbench = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      if (!canViewOrders && !canLogistics) {
        if (!silent) setLoading(false);
        return;
      }

      const [pickupsRes, deliveryRes, ordersRes, alterationsRes] = await Promise.all([
        canLogistics ? adminApi.getPickups().catch(() => ({ pickups: [] })) : Promise.resolve({ pickups: [] }),
        canLogistics ? adminApi.getDelivery().catch(() => ({})) : Promise.resolve({}),
        !isDeliveryStaff && canViewOrders
          ? adminApi.getOrders().catch(() => ({ orders: [] }))
          : Promise.resolve({ orders: [] }),
        !isDeliveryStaff && canAlterations
          ? alterationsApi.adminList().catch(() => ({ requests: [] }))
          : Promise.resolve({ requests: [] }),
      ]);

      const pickups = pickupsRes.pickups || [];
      const pendingPickupsList = pickups.filter(
        (p: any) => p.status === 'pending' || p.status === 'scheduled'
      );
      const enroutePickupsList = pickups.filter((p: any) => p.status === 'in_transit');
      const completedPickupsList = pickups.filter(
        (p: any) => p.status === 'completed' || p.status === 'collected'
      );

      const deliveryData: any = deliveryRes || {};
      const readyList: any[] = deliveryData.readyForDelivery || deliveryData.pendingDelivery || [];
      const enrouteList: any[] = deliveryData.enrouteDelivery || deliveryData.outForDelivery || [];
      const deliveredList: any[] = deliveryData.deliveredOrders || deliveryData.deliveredToday || [];

      const activeReady = isDeliveryStaff ? readyList.filter(isLocalDeliveryOrder) : readyList;
      const activeOut = isDeliveryStaff ? enrouteList.filter(isLocalDeliveryOrder) : enrouteList;
      const localDelivered = isDeliveryStaff ? deliveredList.filter(isLocalDeliveryOrder) : deliveredList;

      // Compute Today's Shift & Cash Handover summary for the logged-in rider
      const actorCandidates = [user?.name, user?.linkedArtisanName]
        .map((n) => String(n || '').trim().toLowerCase())
        .filter(Boolean);
      const matchesActor = (actor?: string, fallbackItem?: any) => {
        const cleanActor = String(actor || '').trim().toLowerCase();
        if (cleanActor && actorCandidates.length > 0) {
          return actorCandidates.some(
            (cand) => cleanActor === cand || cleanActor.includes(cand) || cand.includes(cleanActor)
          );
        }
        return fallbackItem ? isStopAssignedToUser(fallbackItem, user) : false;
      };

      const todayPickupsDone = completedPickupsList.filter(
        (p: any) => isDhakaToday(p.collectedAt) && matchesActor(p.collectedBy, p)
      ).length;

      const todayDeliveriesDone = localDelivered.filter(
        (o: any) => isDhakaToday(o.deliveredAt || o.updatedAt) && matchesActor(o.deliveredBy, o)
      ).length;

      const todayCashOrders = localDelivered.filter((o: any) => {
        const amt = Number(o.codCollectedAmount || 0);
        if (amt <= 0) return false;
        if (!isDhakaToday(o.codCollectedAt || o.deliveredAt)) return false;
        return matchesActor(o.codCollectedBy || o.deliveredBy, o);
      });
      const todayCashToHandOver = todayCashOrders.reduce(
        (sum: number, o: any) => sum + Math.max(0, Number(o.codCollectedAmount || 0)),
        0
      );

      const allOrders = ordersRes.orders || [];
      const activeOrdersList = allOrders.filter((o: any) => {
        const st = o.currentStage || o.status || '';
        return st !== 'delivered' && st !== 'cancelled';
      });
      const inWorkshop = allOrders.filter((o: any) => {
        const st = o.currentStage || o.status || '';
        return [
          'fabric_received_at_shop',
          'fabric_received',
          'cutting_in_progress',
          'cutting',
          'stitching_in_progress',
          'sewing',
          'quality_and_ironing',
          'quality_check',
        ].includes(st);
      }).length;

      const pendingAlterations = (alterationsRes?.requests || []).filter(
        (r: any) => r.status !== 'completed' && r.status !== 'closed'
      ).length;

      setMetrics({
        pendingPickups: pendingPickupsList.length,
        enroutePickups: enroutePickupsList.length,
        readyDeliveries: activeReady.length,
        outDeliveries: activeOut.length,
        deliveredCount: localDelivered.length,
        activeOrders: activeOrdersList.length,
        inWorkshop,
        pendingAlterations,
        todayPickupsDone,
        todayDeliveriesDone,
        todayCashToHandOver,
        todayCashOrdersCount: todayCashOrders.length,
      });

      // Build actionable rider stops for Delivery Staff Home
      if (isDeliveryStaff) {
        const stops: RiderStop[] = [];

        for (const p of [...enroutePickupsList, ...pendingPickupsList]) {
          const isEnRoute = p.status === 'in_transit';
          const assignedToMe = isStopAssignedToUser(p, user);
          const contactRedacted = Boolean(p.contactRedacted || !assignedToMe);
          const address = contactRedacted
            ? p.area || p.district || 'Chattogram'
            : p.formattedAddress || p.address || p.area || 'Chattogram';
          stops.push({
            key: `pickup-${p.id}`,
            leg: 'pickup',
            id: p.id,
            orderNumber: p.orderNumber || p.order_number || p.id,
            customerName: p.customerName || t('Customer', 'গ্রাহক'),
            phone: contactRedacted ? undefined : (p.customerPhone || p.phone),
            address,
            navUrl: contactRedacted
              ? ''
              : buildGoogleMapsNavigationUrl({
                  lat: p.customerLat,
                  lng: p.customerLng,
                  address,
                }),
            statusLabel: isEnRoute ? t('En Route', 'পথে আছে') : t('Pending Pickup', 'পিকআপ বাকি'),
            statusTone: isEnRoute ? 'sky' : 'amber',
            nextActionLabel: isEnRoute
              ? t('Mark Collected', 'সংগ্রহ সম্পন্ন')
              : t('Start Pickup', 'পিকআপ শুরু'),
            nextActionType: isEnRoute ? 'complete_pickup' : 'start_pickup',
            isUrgent: isEnRoute,
            isAssignedToMe: assignedToMe,
            contactRedacted,
            assignedRider: p.assignedRider || p.assigned_rider || '',
            subLabel: [p.scheduledDate, p.slot].filter(Boolean).join(' · ') || undefined,
            raw: p,
          });
        }

        for (const o of [...activeOut, ...activeReady]) {
          const isOut = (o.currentStage || o.status) === 'out_for_delivery';
          const assignedToMe = isStopAssignedToUser(o, user);
          const contactRedacted = Boolean(o.contactRedacted || !assignedToMe);
          const dest = o.deliveryAddress || o.pickupAddress;
          const address = contactRedacted
            ? [dest?.area, dest?.district].filter(Boolean).join(', ') || 'Chattogram'
            : dest?.formattedAddress ||
              [dest?.streetAddress, dest?.area, dest?.district].filter(Boolean).join(', ') ||
              'Chattogram';
          const cashInfo = getOrderCashDueInfo(o);

          stops.push({
            key: `delivery-${o.id}`,
            leg: 'delivery',
            id: o.id,
            orderNumber: o.orderNumber || o.id,
            customerName: dest?.fullName || o.customerName || t('Customer', 'গ্রাহক'),
            phone: contactRedacted ? undefined : (dest?.phone || o.customerPhone || o.pickupAddress?.phone),
            address,
            navUrl: contactRedacted
              ? ''
              : buildGoogleMapsNavigationUrl({
                  lat: dest?.customerLat,
                  lng: dest?.customerLng,
                  address,
                }),
            statusLabel: isOut ? t('Out for Delivery', 'ডেলিভারির পথে') : t('Ready to Deliver', 'প্রস্তুত'),
            statusTone: isOut ? 'sky' : 'amber',
            nextActionLabel: isOut
              ? cashInfo.needsCashCollection
                ? t('Collect & Deliver', 'ক্যাশ ও ডেলিভারি')
                : t('Mark Delivered', 'ডেলিভারি সম্পন্ন')
              : t('Start Delivery', 'ডেলিভারি শুরু'),
            nextActionType: isOut ? 'complete_delivery' : 'start_delivery',
            isUrgent: isOut,
            isAssignedToMe: assignedToMe,
            contactRedacted,
            assignedRider: o.assignedRider || '',
            cashInfo,
            subLabel: o.garment?.nameEn || undefined,
            raw: o,
          });
        }

        // En-route stops first, then assigned-to-me, then pending/ready
        stops.sort(
          (a, b) =>
            Number(b.isUrgent) - Number(a.isUrgent) ||
            Number(b.isAssignedToMe) - Number(a.isAssignedToMe)
        );
        setRiderStops(stops);
      } else {
        setActiveOrdersAll(activeOrdersList);
      }
    } catch (err) {
      console.error('Failed to load staff workbench:', err);
    } finally {
      if (!silent) setLoading(false);
    }
  }, [canViewOrders, canLogistics, canAlterations, isDeliveryStaff, t, user]);

  useEffect(() => {
    loadWorkbench(false);
  }, [loadWorkbench]);

  // Live auto-refresh when new orders, pickups, deliveries, or alterations arrive
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const handleOrderUpdated = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        loadWorkbench(true);
      }, 250);
    };
    window.addEventListener('digitaldorji:order_updated', handleOrderUpdated);
    window.addEventListener(ADMIN_COUNTS_CHANGED_EVENT, handleOrderUpdated);
    return () => {
      if (timer) clearTimeout(timer);
      window.removeEventListener('digitaldorji:order_updated', handleOrderUpdated);
      window.removeEventListener(ADMIN_COUNTS_CHANGED_EVENT, handleOrderUpdated);
    };
  }, [loadWorkbench]);

  // Default workshop tailors to "My Assigned Jobs" once their initial orders load
  useEffect(() => {
    if (orderScopeInitialized || loading || isDeliveryStaff || roleTier === 'manager') return;
    if (isWorkshopStaff) {
      setOrderScope('mine');
      setOrderScopeInitialized(true);
      return;
    }
    const candidateNames = [user?.name, user?.linkedArtisanName]
      .map((n) => String(n || '').trim().toLowerCase())
      .filter(Boolean);
    const hasAssigned = activeOrdersAll.some((o: any) => {
      if (o.isAssignedToMe === true) return true;
      const assigned = String(o.assignedTailor || o.masterTailorName || '').trim().toLowerCase();
      return (
        assigned.length > 0 &&
        candidateNames.some((cand) => assigned === cand || assigned.includes(cand) || cand.includes(assigned))
      );
    });
    if (hasAssigned) {
      setOrderScope('mine');
    }
    setOrderScopeInitialized(true);
  }, [activeOrdersAll, isDeliveryStaff, isWorkshopStaff, loading, orderScopeInitialized, roleTier, user?.name, user?.linkedArtisanName]);

  const handleStopNextStep = async (stop: RiderStop) => {
    if (!canEditOrders) {
      toast.error(t('You have view-only access.', 'আপনার শুধু দেখার অনুমতি রয়েছে।'));
      return;
    }
    if (isDeliveryStaff && !stop.isAssignedToMe) {
      toast.error(t('You can only update stops assigned to you.', 'আপনি শুধু আপনার নামে নির্ধারিত স্টপ আপডেট করতে পারবেন।'));
      return;
    }

    // If marking delivered on an order with remaining balance due, prompt cash collection confirmation first
    if (stop.nextActionType === 'complete_delivery' && stop.cashInfo?.needsCashCollection) {
      setCashConfirmTarget({
        id: stop.id,
        orderNumber: stop.orderNumber,
        customerName: stop.customerName,
        cashInfo: stop.cashInfo,
        rawOrder: stop.raw,
      });
      return;
    }

    setBusyKey(stop.key);
    try {
      const riderName = stop.raw.assignedRider || stop.raw.assigned_rider || user?.name || 'Delivery Staff';
      if (stop.nextActionType === 'start_pickup') {
        await adminApi.updatePickup(stop.id, 'in_transit', riderName);
        toast.success(t('Started pickup route.', 'পিকআপ শুরু হয়েছে।'));
      } else if (stop.nextActionType === 'complete_pickup') {
        await adminApi.updatePickup(stop.id, 'completed', riderName);
        toast.success(t('Fabric collected!', 'কাপড় সংগ্রহ সম্পন্ন হয়েছে!'));
      } else if (stop.nextActionType === 'start_delivery') {
        await adminApi.dispatchDelivery(stop.id, 'out_for_delivery', riderName, stop.raw.trackingNumber, {
          deliveryMode: 'local_rider',
        });
        toast.success(t('Out for doorstep delivery.', 'ডেলিভারি শুরু হয়েছে।'));
      } else {
        await adminApi.dispatchDelivery(stop.id, 'delivered', riderName, stop.raw.trackingNumber, {
          deliveryMode: 'local_rider',
        });
        toast.success(t('Marked as delivered!', 'ডেলিভারি সম্পন্ন হয়েছে!'));
      }
      await loadWorkbench(true);
    } catch (err: any) {
      toast.error(err?.message || t('Could not update status.', 'স্ট্যাটাস আপডেট করা যায়নি।'));
    } finally {
      setBusyKey(null);
    }
  };

  const handleConfirmCashDelivery = async (note: string) => {
    if (!cashConfirmTarget) return;
    setConfirmingCash(true);
    try {
      const raw = cashConfirmTarget.rawOrder;
      const riderName = raw?.assignedRider || user?.name || 'Delivery Staff';
      await adminApi.dispatchDelivery(
        cashConfirmTarget.id,
        'delivered',
        riderName,
        raw?.trackingNumber,
        {
          deliveryMode: 'local_rider',
          collectCash: true,
          collectedAmount: cashConfirmTarget.cashInfo.balanceDue,
          collectionNote: note || undefined,
          followUpNote: note || undefined,
        }
      );
      toast.success(
        t(
          `Cash (${formatBDT(cashConfirmTarget.cashInfo.balanceDue)}) recorded & order delivered!`,
          `ক্যাশ (${formatBDT(cashConfirmTarget.cashInfo.balanceDue, { useBanglaNumerals: true })}) সংগ্রহ ও ডেলিভারি সম্পন্ন হয়েছে!`
        )
      );
      setCashConfirmTarget(null);
      await loadWorkbench(true);
    } catch (err: any) {
      toast.error(err?.message || t('Could not complete cash delivery.', 'ডেলিভারি ও ক্যাশ সংগ্রহ সম্পন্ন করা যায়নি।'));
    } finally {
      setConfirmingCash(false);
    }
  };

  // Catalog-only staff fallback (no orders/logistics access)
  if (!canViewOrders && !canLogistics) {
    return (
      <div className="space-y-5">
        <div className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-6 space-y-3">
          <h1 className="text-xl sm:text-2xl font-bold text-[#0F172A] font-serif-title">
            {t(`Hello, ${user?.name || 'Staff'}`, `স্বাগতম, ${user?.name || 'স্টাফ'}`)}
          </h1>
          <p className="text-xs sm:text-sm text-[#475569]">
            {t(
              'Your account is set up for product and catalog management.',
              'আপনার অ্যাকাউন্টটি পণ্য ও ক্যাটালগ পরিচালনার জন্য নির্ধারিত।'
            )}
          </p>
          {canProducts && (
            <button
              type="button"
              onClick={() => navigate('/staff/products')}
              className="min-h-[44px] px-5 py-2.5 bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] rounded-xl text-xs font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors"
            >
              <Shirt className="w-4 h-4" />
              <span>{t('Open Shop Products', 'পণ্য ও স্টক খুলুন')}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    );
  }

  // =========================================================================
  // VIEW A: DELIVERY & PICKUP RIDER HOME (Mobile-First Field Stops)
  // =========================================================================
  if (isDeliveryStaff) {
    const totalPendingPickups = metrics.pendingPickups + metrics.enroutePickups;
    const totalActiveDeliveries = metrics.readyDeliveries + metrics.outDeliveries;
    const myStops = riderStops.filter((s) => s.isAssignedToMe);
    const effectiveStopScope: 'mine' | 'all' = canViewAllLocalStops ? stopScope : 'mine';
    const visibleStops = (effectiveStopScope === 'mine' ? myStops : riderStops).slice(0, 8);

    return (
      <div className="space-y-5 sm:space-y-6">
        {/* Compact Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl sm:text-2xl lg:text-[26px] font-bold text-[#0F172A] font-serif-title tracking-tight">
              {t(`Today's Stops — ${user?.name || 'Rider'}`, `আজকের স্টপ — ${user?.name || 'রাইডার'}`)}
            </h1>
            <p className="text-xs lg:text-[13.5px] text-[#475569] mt-0.5">
              {t(
                'Call or WhatsApp the customer, open Google Maps, and tap once when done.',
                'গ্রাহককে কল বা হোয়াটসঅ্যাপ করুন, ম্যাপস চালু করুন এবং কাজ শেষে এক ট্যাপে সম্পন্ন করুন।'
              )}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => navigate('/staff/local-logistics')}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
            >
              <Truck className="w-4 h-4" />
              <span>{t('All Pickups & Deliveries', 'সব পিকআপ ও ডেলিভারি')}</span>
            </button>
            <button
              type="button"
              onClick={() => loadWorkbench(false)}
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl bg-[#FCFBF8] hover:bg-[#EFECE6] border border-[#DCE0E6] text-[#334155] cursor-pointer transition-colors"
              aria-label={t('Refresh', 'রিফ্রেশ')}
              title={t('Refresh', 'রিফ্রেশ')}
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Today's Shift & Cash Handover Summary Card */}
        <section className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-4 sm:p-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#0F172A]">
                <Banknote className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>{t("Today's Cash Handover", 'আজকের ক্যাশ হ্যান্ডওভার')}</span>
              </div>
              <p className="text-[11px] text-[#475569]">
                {t(
                  'Cash you collected today to deposit at the shop counter at shift end.',
                  'শিফট শেষে দোকানের কাউন্টারে জমা দেওয়ার জন্য আপনার আজকের সংগৃহীত ক্যাশ।'
                )}
              </p>
            </div>
            <div className="flex items-baseline gap-2 sm:text-right shrink-0">
              <span className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-emerald-800">
                {loading
                  ? '—'
                  : formatBDT(metrics.todayCashToHandOver, { useBanglaNumerals: isBn })}
              </span>
              {!loading && metrics.todayCashOrdersCount > 0 && (
                <span className="text-[11px] font-semibold text-[#475569]">
                  ({fmtNum(metrics.todayCashOrdersCount)} {t('COD', 'টি অর্ডার')})
                </span>
              )}
            </div>
          </div>

          <div className="mt-3.5 pt-3 border-t border-[#E5E2DC] grid grid-cols-2 gap-3 text-xs">
            <div className="flex items-center justify-between bg-[#F6F4EF] rounded-xl px-3 py-2 border border-[#DCE0E6]">
              <span className="text-[#475569] font-medium">{t('Pickups Done Today', 'আজ পিকআপ সম্পন্ন')}</span>
              <span className="font-mono tabular-nums font-bold text-[#0F172A]">
                {loading ? '—' : fmtNum(metrics.todayPickupsDone)}
              </span>
            </div>
            <div className="flex items-center justify-between bg-[#F6F4EF] rounded-xl px-3 py-2 border border-[#DCE0E6]">
              <span className="text-[#475569] font-medium">{t('Deliveries Done Today', 'আজ ডেলিভারি সম্পন্ন')}</span>
              <span className="font-mono tabular-nums font-bold text-[#0F172A]">
                {loading ? '—' : fmtNum(metrics.todayDeliveriesDone)}
              </span>
            </div>
          </div>
        </section>

        {/* 3 Clean Counter Cards */}
        <div className="grid grid-cols-3 gap-2.5 sm:gap-4 lg:gap-5">
          <button
            type="button"
            onClick={() => navigate('/staff/local-logistics?tab=pickups')}
            className="text-left bg-[#FCFBF8] hover:border-[#1E293B] rounded-2xl border border-[#DCE0E6] p-3.5 sm:p-4 lg:p-5 transition-colors cursor-pointer"
          >
            <span className="text-[11px] sm:text-xs lg:text-[13px] font-semibold text-[#475569] block truncate">
              {t('Pickups Waiting', 'বাকি পিকআপ')}
            </span>
            <span className="text-xl sm:text-2xl lg:text-[26px] font-bold font-mono tabular-nums text-[#0F172A] mt-1.5 block">
              {loading ? '—' : fmtNum(totalPendingPickups)}
            </span>
          </button>

          <button
            type="button"
            onClick={() => navigate('/staff/local-logistics?tab=deliveries')}
            className="text-left bg-[#FCFBF8] hover:border-[#1E293B] rounded-2xl border border-[#DCE0E6] p-3.5 sm:p-4 lg:p-5 transition-colors cursor-pointer"
          >
            <span className="text-[11px] sm:text-xs lg:text-[13px] font-semibold text-[#475569] block truncate">
              {t('To Deliver', 'ডেলিভারি বাকি')}
            </span>
            <span className="text-xl sm:text-2xl lg:text-[26px] font-bold font-mono tabular-nums text-[#0F172A] mt-1.5 block">
              {loading ? '—' : fmtNum(totalActiveDeliveries)}
            </span>
          </button>

          <button
            type="button"
            onClick={() => navigate('/staff/local-logistics?tab=deliveries')}
            className="text-left bg-[#FCFBF8] hover:border-[#1E293B] rounded-2xl border border-[#DCE0E6] p-3.5 sm:p-4 lg:p-5 transition-colors cursor-pointer"
          >
            <span className="text-[11px] sm:text-xs lg:text-[13px] font-semibold text-[#475569] block truncate">
              {t('Local Delivered', 'সম্পন্ন ডেলিভারি')}
            </span>
            <span className="text-xl sm:text-2xl lg:text-[26px] font-bold font-mono tabular-nums text-emerald-700 mt-1.5 block">
              {loading ? '—' : fmtNum(metrics.deliveredCount)}
            </span>
          </button>
        </div>

        {/* Today's Priority Stops (1-Tap Call / WhatsApp / Navigate / Next Step) */}
        <section className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] overflow-hidden">
          <div className="px-4 sm:px-5 py-3.5 border-b border-[#DCE0E6] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm sm:text-base font-bold text-[#0F172A]">
                {t('Next Stops on Your Route', 'আপনার পরবর্তী কাজগুলো')}
              </h2>
              <button
                type="button"
                onClick={() => navigate('/staff/local-logistics')}
                className="sm:hidden text-xs font-semibold text-[#1E293B] hover:underline inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <span>{t('View All', 'সব দেখুন')}</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="flex items-center justify-between sm:justify-end gap-2">
              <div className="inline-flex items-center bg-[#EFECE6] p-1 rounded-xl border border-[#DCE0E6] text-xs">
                <button
                  type="button"
                  onClick={() => setStopScope('mine')}
                  className={`min-h-[34px] px-3 py-1 rounded-lg font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                    effectiveStopScope === 'mine'
                      ? 'bg-[#1E293B] text-[#FCFBF8]'
                      : 'text-[#334155] hover:text-[#0F172A]'
                  }`}
                >
                  {t('My Stops', 'আমার কাজ')} ({fmtNum(myStops.length)})
                </button>
                {canViewAllLocalStops && (
                  <button
                    type="button"
                    onClick={() => setStopScope('all')}
                    className={`min-h-[34px] px-3 py-1 rounded-lg font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                      effectiveStopScope === 'all'
                        ? 'bg-[#1E293B] text-[#FCFBF8]'
                        : 'text-[#334155] hover:text-[#0F172A]'
                    }`}
                  >
                    {t('All Local', 'সব লোকাল')} ({fmtNum(riderStops.length)})
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => navigate('/staff/local-logistics')}
                className="hidden sm:inline-flex text-xs font-semibold text-[#1E293B] hover:underline items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <span>{t('View All', 'সব দেখুন')}</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {loading ? (
            <div className="p-8 text-center text-xs text-[#475569]">
              {t('Loading your stops...', 'তালিকা লোড হচ্ছে...')}
            </div>
          ) : visibleStops.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <CheckCircle2 className="w-8 h-8 text-emerald-700 mx-auto" />
              <p className="text-sm font-bold text-[#0F172A]">
                {effectiveStopScope === 'mine' && canViewAllLocalStops && riderStops.length > 0
                  ? t('No stops assigned specifically to you right now', 'এই মুহূর্তে আপনার নামে কোনো স্টপ নির্ধারিত নেই')
                  : t('No stops assigned to you right now', 'এই মুহূর্তে আপনার নামে কোনো স্টপ নির্ধারিত নেই')}
              </p>
              <p className="text-xs text-[#475569]">
                {effectiveStopScope === 'mine' && canViewAllLocalStops && riderStops.length > 0
                  ? t(
                      'Switch to "All Local" to view local stops (customer contact stays hidden until assigned).',
                      'অন্য লোকাল কাজ দেখতে "সব লোকাল" ট্যাবে ট্যাপ করুন (অ্যাসাইন না হওয়া পর্যন্ত গ্রাহকের তথ্য গোপন থাকবে)।'
                    )
                  : t(
                      'Assigned fabric pickups and doorstep deliveries will appear here automatically.',
                      'আপনার নামে পিকআপ বা হোম ডেলিভারি অ্যাসাইন হলে এখানে দেখা যাবে।'
                    )}
              </p>
              {effectiveStopScope === 'mine' && canViewAllLocalStops && riderStops.length > 0 && (
                <button
                  type="button"
                  onClick={() => setStopScope('all')}
                  className="mt-1 min-h-[40px] px-4 py-2 rounded-xl bg-[#EFECE6] hover:bg-[#DCE0E6] text-[#0F172A] text-xs font-semibold cursor-pointer transition-colors"
                >
                  {t(`Show All Local Stops (${fmtNum(riderStops.length)})`, `সব লোকাল কাজ দেখুন (${fmtNum(riderStops.length)})`)}
                </button>
              )}
            </div>
          ) : (
            <div className="divide-y divide-[#DCE0E6]">
              {visibleStops.map((stop) => {
                const cashDue = stop.cashInfo?.needsCashCollection ? stop.cashInfo.balanceDue : 0;
                const waUrl = buildRiderWhatsAppUrl({
                  phone: stop.phone,
                  customerName: stop.customerName,
                  orderNumber: stop.orderNumber,
                  leg: stop.leg,
                  balanceDue: cashDue,
                  riderName: user?.name,
                  shopName: shopSettings?.shopName,
                  lang,
                });

                return (
                  <div key={stop.key} className="p-4 sm:p-5 space-y-3">
                    <div className="space-y-1">
                      {/* Clean unboxed metadata row */}
                      <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5 text-xs">
                        <span className="font-bold text-[#0F172A]">
                          {stop.leg === 'pickup' ? t('Pickup', 'পিকআপ') : t('Delivery', 'ডেলিভারি')}
                        </span>
                        <span className="text-[#94A3B8]" aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums font-semibold text-[#334155]">
                          {stop.orderNumber}
                        </span>
                        <span className="text-[#94A3B8]" aria-hidden="true">·</span>
                        <span
                          className={`font-semibold ${
                            stop.statusTone === 'sky' ? 'text-sky-700' : 'text-amber-800'
                          }`}
                        >
                          {stop.statusLabel}
                        </span>
                        {stop.leg === 'delivery' && cashDue > 0 && (
                          <>
                            <span className="text-[#94A3B8]" aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums font-bold text-amber-800">
                              {stop.cashInfo?.isPartialAdvance
                                ? t('Collect Due', 'বাকি ক্যাশ')
                                : t('Collect', 'ক্যাশ')}{' '}
                              {formatBDT(cashDue, { useBanglaNumerals: isBn })}
                            </span>
                          </>
                        )}
                        {stop.leg === 'delivery' && stop.cashInfo?.isSettled && (
                          <>
                            <span className="text-[#94A3B8]" aria-hidden="true">·</span>
                            <span className="font-semibold text-emerald-700">
                              {t('Prepaid', 'পরিশোধিত')}
                            </span>
                          </>
                        )}
                      </div>

                      <div className="text-sm font-bold text-[#0F172A]">
                        {stop.customerName}
                        {stop.subLabel && (
                          <span className="font-normal text-xs text-[#475569]"> · {stop.subLabel}</span>
                        )}
                      </div>

                      <p className="text-xs text-[#475569] flex items-start gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-[#334155] shrink-0 mt-0.5" />
                        <span>{stop.address}</span>
                      </p>
                    </div>

                    {stop.leg === 'pickup' && (
                      <PickupManifestBlock
                        pickup={stop.raw}
                        compact
                        onOpenPhoto={setPhotoLightbox}
                      />
                    )}

                    {/* Clean Thumb-Friendly Actions: Call, WhatsApp, Navigate, Next Step (Own Assigned Stops Only) */}
                    {stop.isAssignedToMe && !stop.contactRedacted ? (
                      <div className="grid grid-cols-3 sm:flex sm:flex-wrap items-center gap-2">
                        {stop.phone && (
                          <a
                            href={`tel:${stop.phone}`}
                            className="min-h-[44px] px-3 py-2 rounded-xl bg-[#F6F4EF] hover:bg-[#EFECE6] text-[#0F172A] border border-[#C5CBD4] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                          >
                            <PhoneCall className="w-3.5 h-3.5 shrink-0" />
                            <span>{t('Call', 'কল')}</span>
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

                        {stop.navUrl && (
                          <a
                            href={stop.navUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-h-[44px] px-3 py-2 rounded-xl bg-[#F6F4EF] hover:bg-[#EFECE6] text-[#0F172A] border border-[#C5CBD4] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                          >
                            <Navigation className="w-3.5 h-3.5 shrink-0" />
                            <span>{t('Maps', 'ম্যাপস')}</span>
                          </a>
                        )}

                        {canEditOrders && (
                          <button
                            type="button"
                            disabled={busyKey === stop.key}
                            onClick={() => handleStopNextStep(stop)}
                            className="col-span-3 sm:col-span-1 sm:ml-auto min-h-[44px] px-4 py-2 rounded-xl bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors whitespace-nowrap"
                          >
                            <CheckCircle2 className="w-4 h-4 shrink-0" />
                            <span>{stop.nextActionLabel}</span>
                          </button>
                        )}
                      </div>
                    ) : (
                      <div className="px-3 py-2 rounded-xl bg-[#F6F4EF] border border-[#DCE0E6] text-[11px] font-medium text-[#475569]">
                        {stop.assignedRider
                          ? t(
                              `Assigned to ${stop.assignedRider} — contact & actions restricted.`,
                              `${stop.assignedRider}-কে নির্ধারিত — গ্রাহকের তথ্য ও অ্যাকশন সীমিত।`
                            )
                          : t(
                              'Unassigned stop — contact & actions unlock once assigned to you.',
                              'এখনও নির্ধারিত নয় — আপনার নামে অ্যাসাইন হলে গ্রাহকের তথ্য দেখা যাবে।'
                            )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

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
      </div>
    );
  }

  // =========================================================================
  // VIEW B: WORKSHOP STAFF & MANAGER HOME (Today's Tasks + 4 Stats + Orders)
  // =========================================================================
  const todoItems = [
    {
      id: 'pickups',
      count: metrics.pendingPickups + metrics.enroutePickups,
      title: t('Fabric pickups waiting', 'কাপড় পিকআপ বাকি আছে'),
      sub: t('Coordinate local fabric collection', 'লোকাল কাপড় সংগ্রহ সমন্বয় করুন'),
      icon: Truck,
      path: '/staff/local-logistics?tab=pickups',
      visible: canLogistics,
    },
    {
      id: 'workshop',
      count: metrics.inWorkshop,
      title: t('Orders in tailoring workshop', 'ওয়ার্কশপে সেলাই চলমান'),
      sub: t('Update cutting, stitching & quality check', 'কাটিং, সেলাই ও মান যাচাই আপডেট করুন'),
      icon: Scissors,
      path: '/staff/production',
      visible: canAccessStaffRoute(user, '/staff/production'),
    },
    {
      id: 'deliveries',
      count: metrics.readyDeliveries + metrics.outDeliveries,
      title: t('Orders ready or out for delivery', 'ডেলিভারির জন্য প্রস্তুত বা পথে'),
      sub: t('Dispatch ready items or confirm delivery', 'প্রস্তুত পোশাক ডিসপ্যাচ বা ডেলিভারি নিশ্চিত করুন'),
      icon: PackageCheck,
      path: '/staff/local-logistics?tab=deliveries',
      visible: canLogistics,
    },
    {
      id: 'alterations',
      count: metrics.pendingAlterations,
      title: t('Free alteration requests pending', 'ফ্রি অলটারেশন আবেদন বাকি আছে'),
      sub: t('Review fit issues, assign pickup, or mark ready', 'ফিট সমস্যা দেখুন, রাইডার দিন বা প্রস্তুত করুন'),
      icon: Scissors,
      path: '/staff/alterations',
      visible: canAlterations,
    },
  ].filter((item) => item.visible && item.count > 0);

  const myNameCandidates = [user?.name, user?.linkedArtisanName]
    .map((n) => String(n || '').trim().toLowerCase())
    .filter(Boolean);
  const myAssignedJobs = activeOrdersAll.filter((o: any) => {
    if (o.isAssignedToMe === true) return true;
    if (user?.linkedArtisanId && o.assignedTailorId === user.linkedArtisanId) return true;
    if (myNameCandidates.length === 0) return false;
    const assigned = String(o.assignedTailor || o.masterTailorName || '').trim().toLowerCase();
    return (
      assigned.length > 0 &&
      myNameCandidates.some((cand) => assigned === cand || assigned.includes(cand) || cand.includes(assigned))
    );
  });
  const visibleOrders =
    orderScope === 'mine' ? myAssignedJobs.slice(0, 12) : activeOrdersAll.slice(0, 8);

  const primaryStaffAction =
    roleTier === 'manager' && canProducts
      ? { label: t('Shop Products', 'পণ্য ও স্টক'), path: '/staff/products', icon: Shirt }
      : { label: t('Open Orders', 'অর্ডার খুলুন'), path: '/staff/orders', icon: ShoppingBag };
  const PrimaryIcon = primaryStaffAction.icon;

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Compact Welcome Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl lg:text-[26px] font-bold text-[#0F172A] font-serif-title tracking-tight">
            {t(`Today's Work — ${user?.name || 'Staff'}`, `আজকের কাজ — ${user?.name || 'স্টাফ'}`)}
          </h1>
          <p className="text-xs lg:text-[13.5px] text-[#475569] mt-0.5">
            {roleTier === 'manager'
              ? t(
                  'Keep track of daily orders, workshop progress, and product stock.',
                  'দৈনন্দিন অর্ডার, ওয়ার্কশপের অগ্রগতি এবং পণ্যের স্টক পরিচালনা করুন।'
                )
              : t(
                  'Focus on your pending workshop orders, pickups, and customer handoffs.',
                  'বাকি ওয়ার্কশপ অর্ডার, পিকআপ ও ডেলিভারি কাজগুলো সহজে সম্পন্ন করুন।'
                )}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => navigate(primaryStaffAction.path)}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
          >
            <PrimaryIcon className="w-4 h-4" />
            <span>{primaryStaffAction.label}</span>
          </button>
          <button
            type="button"
            onClick={() => loadWorkbench(false)}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl bg-[#FCFBF8] hover:bg-[#EFECE6] border border-[#DCE0E6] text-[#334155] cursor-pointer transition-colors"
            aria-label={t('Refresh', 'রিফ্রেশ')}
            title={t('Refresh', 'রিফ্রেশ')}
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Primary Focal Anchor: Today's Tasks Checklist */}
      <section className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 border-b border-[#DCE0E6] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-[#1E293B]" />
            <h2 className="text-sm sm:text-base font-bold text-[#0F172A]">
              {t("Today's Tasks", 'আজকের করণীয়')}
            </h2>
          </div>
          {!loading && todoItems.length > 0 && (
            <span className="text-xs font-mono tabular-nums font-semibold text-[#475569]">
              {fmtNum(todoItems.length)} {t('active', 'টি কাজ')}
            </span>
          )}
        </div>

        {loading ? (
          <div className="p-6 text-center text-xs text-[#475569]">
            {t('Checking today’s tasks...', 'আজকের কাজ দেখা হচ্ছে...')}
          </div>
        ) : todoItems.length === 0 ? (
          <div className="p-6 sm:p-7 text-center space-y-1.5">
            <CheckCircle2 className="w-7 h-7 text-emerald-700 mx-auto" />
            <p className="text-sm font-bold text-[#0F172A]">
              {t('All caught up for now', 'এই মুহূর্তে কোনো জরুরি কাজ বাকি নেই')}
            </p>
            <p className="text-xs text-[#475569]">
              {t(
                'New orders, pickups, and workshop updates will appear here automatically.',
                'নতুন অর্ডার, পিকআপ বা ওয়ার্কশপের কাজ এলে এখানে দেখা যাবে।'
              )}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#DCE0E6]">
            {todoItems.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigate(item.path)}
                  className="w-full min-h-[60px] px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[#F6F4EF] transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-[#EFECE6] text-[#1E293B] flex items-center justify-center shrink-0">
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs sm:text-sm font-bold text-[#0F172A] truncate">
                        {item.title}
                      </div>
                      <div className="text-[11px] text-[#475569] truncate">{item.sub}</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-mono tabular-nums text-sm font-bold text-[#0F172A]">
                      {fmtNum(item.count)}
                    </span>
                    <ChevronRight className="w-4 h-4 text-[#64748B]" />
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Permission-Aware Operational Stats (Zero dead-end clicks & zero owner finance exposed) */}
      {(() => {
        const visibleStats = [
          {
            label: t('Active Orders', 'চলমান অর্ডার'),
            value: metrics.activeOrders,
            path: '/staff/orders',
            icon: ShoppingBag,
            visible: canViewOrders,
          },
          {
            label: t('In Workshop', 'ওয়ার্কশপে আছে'),
            value: metrics.inWorkshop,
            path: '/staff/production',
            icon: Scissors,
            visible: canProduction,
          },
          {
            label: t('Pending Pickups', 'বাকি পিকআপ'),
            value: metrics.pendingPickups + metrics.enroutePickups,
            path: '/staff/local-logistics?tab=pickups',
            icon: Truck,
            visible: canLogistics,
          },
          {
            label: t('Ready & Out', 'ডেলিভারি বাকি'),
            value: metrics.readyDeliveries + metrics.outDeliveries,
            path: '/staff/local-logistics?tab=deliveries',
            icon: PackageCheck,
            visible: canLogistics,
          },
        ].filter((stat) => stat.visible);

        if (visibleStats.length === 0) return null;

        return (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 lg:gap-5">
            {visibleStats.map((stat) => {
              const Icon = stat.icon;
              return (
                <button
                  key={stat.label}
                  type="button"
                  onClick={() => navigate(stat.path)}
                  className="text-left bg-[#FCFBF8] hover:border-[#1E293B] rounded-2xl border border-[#DCE0E6] p-4 lg:p-5 transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs lg:text-[13px] font-semibold text-[#475569] truncate">{stat.label}</span>
                    <Icon className="w-4 h-4 lg:w-[18px] lg:h-[18px] text-[#475569] shrink-0" />
                  </div>
                  <div className="mt-2.5 lg:mt-3 text-2xl lg:text-[26px] font-bold font-mono tabular-nums text-[#0F172A]">
                    {loading ? '—' : fmtNum(stat.value)}
                  </div>
                </button>
              );
            })}
          </div>
        );
      })()}

      {/* Active Orders & My Assigned Jobs List */}
      {canViewOrders && (
        <section className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] overflow-hidden">
          <div className="px-4 sm:px-5 py-3.5 border-b border-[#DCE0E6] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm sm:text-base font-bold text-[#0F172A]">
                {orderScope === 'mine'
                  ? t('My Assigned Jobs', 'আমার নির্ধারিত কাজসমূহ')
                  : t('Active Orders', 'চলমান অর্ডারসমূহ')}
              </h2>
              <button
                type="button"
                onClick={() => navigate('/staff/orders')}
                className="sm:hidden text-xs font-semibold text-[#1E293B] hover:underline inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <span>{t('All Orders', 'সব অর্ডার')}</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="flex items-center justify-between sm:justify-end gap-2">
              <div className="inline-flex items-center bg-[#EFECE6] p-1 rounded-xl border border-[#DCE0E6] text-xs">
                <button
                  type="button"
                  onClick={() => setOrderScope('mine')}
                  className={`min-h-[34px] px-3 py-1 rounded-lg font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                    orderScope === 'mine'
                      ? 'bg-[#1E293B] text-[#FCFBF8]'
                      : 'text-[#334155] hover:text-[#0F172A]'
                  }`}
                >
                  {t('My Assigned Jobs', 'আমার কাজ')} ({fmtNum(myAssignedJobs.length)})
                </button>
                <button
                  type="button"
                  onClick={() => setOrderScope('all')}
                  className={`min-h-[34px] px-3 py-1 rounded-lg font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                    orderScope === 'all'
                      ? 'bg-[#1E293B] text-[#FCFBF8]'
                      : 'text-[#334155] hover:text-[#0F172A]'
                  }`}
                >
                  {t('All Active', 'সব চলমান')} ({fmtNum(activeOrdersAll.length)})
                </button>
              </div>

              <button
                type="button"
                onClick={() => navigate('/staff/orders')}
                className="hidden sm:inline-flex text-xs font-semibold text-[#1E293B] hover:underline items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <span>{t('All Orders', 'সব অর্ডার')}</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {loading ? (
            <div className="p-6 text-center text-xs text-[#475569]">
              {t('Loading active orders...', 'অর্ডার লোড হচ্ছে...')}
            </div>
          ) : visibleOrders.length === 0 ? (
            <div className="p-6 text-center space-y-2">
              <p className="text-xs font-semibold text-[#0F172A]">
                {orderScope === 'mine' && activeOrdersAll.length > 0
                  ? t('No tailoring orders are assigned directly to your name right now.', 'এই মুহূর্তে আপনার নামে কোনো সেলাই অর্ডার নির্ধারিত নেই।')
                  : t('No active orders in progress right now.', 'এই মুহূর্তে কোনো চলমান অর্ডার নেই।')}
              </p>
              {orderScope === 'mine' && activeOrdersAll.length > 0 && (
                <button
                  type="button"
                  onClick={() => setOrderScope('all')}
                  className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[#EFECE6] hover:bg-[#DCE0E6] text-[#0F172A] text-xs font-semibold cursor-pointer transition-colors"
                >
                  {t(`View All Active (${fmtNum(activeOrdersAll.length)})`, `সব চলমান অর্ডার দেখুন (${fmtNum(activeOrdersAll.length)})`)}
                </button>
              )}
            </div>
          ) : (
            <>
              {/* Mobile & Tablet List */}
              <div className="lg:hidden divide-y divide-[#DCE0E6]">
                {visibleOrders.map((order) => {
                  const orderNum = order.orderNumber || order.id;
                  const stageKey = order.currentStage || order.status || 'pending';
                  const stageLabel = STAGE_LABELS[stageKey]
                    ? t(STAGE_LABELS[stageKey].en, STAGE_LABELS[stageKey].bn)
                    : stageKey.replace(/_/g, ' ');
                  const garmentTitle = order.garment?.nameEn || t('Order', 'অর্ডার');
                  const isBespoke = !order.isReadyMade && order.orderType !== 'ready_made';

                  return (
                    <div
                      key={order.id}
                      onClick={() => navigate(`/staff/orders?order=${encodeURIComponent(orderNum)}`)}
                      className="w-full min-h-[58px] px-4 sm:px-5 py-3 flex items-center justify-between gap-3 text-left hover:bg-[#F6F4EF] transition-colors cursor-pointer"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 text-xs">
                          <span className="font-mono tabular-nums font-bold text-[#0F172A]">
                            {orderNum}
                          </span>
                          <span className="text-[#94A3B8]" aria-hidden="true">·</span>
                          <span className="text-[#334155] font-medium truncate">{stageLabel}</span>
                        </div>
                        <div className="text-xs text-[#475569] mt-0.5 truncate">
                          {order.customerName || t('Customer', 'গ্রাহক')} · {garmentTitle}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {isBespoke && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setJobSlipOrder(order);
                            }}
                            className="min-h-[36px] px-2.5 py-1.5 rounded-lg bg-[#F6F4EF] hover:bg-[#EFECE6] border border-[#C5CBD4] text-[#0F172A] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                            title={t('Print Tailor Job Slip', 'দর্জি জব স্লিপ প্রিন্ট করুন')}
                          >
                            <Printer className="w-3.5 h-3.5 shrink-0" />
                            <span>{t('Job Slip', 'জব স্লিপ')}</span>
                          </button>
                        )}
                        <ChevronRight className="w-4 h-4 text-[#64748B]" />
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop Structured Table (>=1024px) */}
              <div className="hidden lg:block overflow-x-auto">
                <table className="w-full text-left text-[13.5px]">
                  <thead className="text-xs text-[#475569] border-b border-[#DCE0E6] bg-[#F6F4EF]">
                    <tr>
                      <th className="py-3 px-5 font-semibold">{t('Order #', 'অর্ডার নং')}</th>
                      <th className="py-3 px-4 font-semibold">{t('Customer', 'গ্রাহক')}</th>
                      <th className="py-3 px-4 font-semibold">{t('Item', 'পোশাক')}</th>
                      <th className="py-3 px-4 font-semibold">{t('Stage', 'অবস্থা')}</th>
                      <th className="py-3 px-5 font-semibold text-right">{t('Actions', 'পদক্ষেপ')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#DCE0E6] text-[#0F172A]">
                    {visibleOrders.map((order) => {
                      const orderNum = order.orderNumber || order.id;
                      const stageKey = order.currentStage || order.status || 'pending';
                      const stageLabel = STAGE_LABELS[stageKey]
                        ? t(STAGE_LABELS[stageKey].en, STAGE_LABELS[stageKey].bn)
                        : stageKey.replace(/_/g, ' ');
                      const garmentTitle = order.garment?.nameEn || t('Order', 'অর্ডার');
                      const isBespoke = !order.isReadyMade && order.orderType !== 'ready_made';

                      return (
                        <tr
                          key={order.id}
                          onClick={() => navigate(`/staff/orders?order=${encodeURIComponent(orderNum)}`)}
                          className="hover:bg-[#F6F4EF] transition-colors cursor-pointer"
                        >
                          <td className="py-3 px-5 font-mono tabular-nums font-bold text-[#1E293B] whitespace-nowrap">
                            {orderNum}
                          </td>
                          <td className="py-3 px-4 font-semibold text-[#0F172A] truncate max-w-[220px]">
                            {order.customerName || t('Customer', 'গ্রাহক')}
                          </td>
                          <td className="py-3 px-4 text-[#334155] truncate max-w-[260px]">
                            {garmentTitle}
                          </td>
                          <td className="py-3 px-4 font-medium text-[#334155] whitespace-nowrap">
                            {stageLabel}
                          </td>
                          <td className="py-3 px-5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-2">
                              {isBespoke && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setJobSlipOrder(order);
                                  }}
                                  className="min-h-[32px] px-2.5 py-1 rounded-lg bg-[#F6F4EF] hover:bg-[#EFECE6] border border-[#C5CBD4] text-[#0F172A] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                                  title={t('Print Price-Free Tailor Job Slip', 'মূল্যবিহীন দর্জি জব স্লিপ প্রিন্ট করুন')}
                                >
                                  <Printer className="w-3.5 h-3.5 shrink-0" />
                                  <span>{t('Job Slip', 'জব স্লিপ')}</span>
                                </button>
                              )}
                              <ChevronRight className="w-4 h-4 text-[#64748B] inline-block" />
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>
      )}

      {jobSlipOrder && (
        <AdminJobSlipPrint
          order={jobSlipOrder}
          onClose={() => setJobSlipOrder(null)}
        />
      )}
    </div>
  );
};
