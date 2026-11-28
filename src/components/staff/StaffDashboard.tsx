import React, { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useTailor } from '../../context/TailorContext';
import { useRouter } from '../../context/RouterContext';
import { adminApi } from '../../services/api';
import { hasPermission, isDeliveryStaffUser } from '../../utils/permissions';
import {
  Truck,
  PackageCheck,
  Navigation,
  Scissors,
  ShoppingBag,
  CheckCircle2,
  Clock,
  RefreshCw,
  ArrowRight,
  PhoneCall,
  MapPin,
  Shirt,
  Ruler,
  Users
} from 'lucide-react';

interface StaffMetrics {
  pendingPickups: number;
  enroutePickups: number;
  readyForLocalDelivery: number;
  outForLocalDelivery: number;
  deliveredCount: number;
  totalOrders: number;
  inProduction: number;
}

export const StaffDashboard: React.FC = () => {
  const { user } = useAuth();
  const { t } = useTailor();
  const { navigate } = useRouter();

  const isDeliveryStaff = isDeliveryStaffUser(user);
  const canViewOrders = hasPermission(user, 'orders', 'view');
  const canViewCatalog = hasPermission(user, 'catalog', 'view');
  const canViewReadyMade = hasPermission(user, 'readyMade', 'view');
  const canViewCustomers = hasPermission(user, 'customers', 'view');

  const [loading, setLoading] = useState(true);
  const [metrics, setMetrics] = useState<StaffMetrics>({
    pendingPickups: 0,
    enroutePickups: 0,
    readyForLocalDelivery: 0,
    outForLocalDelivery: 0,
    deliveredCount: 0,
    totalOrders: 0,
    inProduction: 0
  });
  const [urgentPickups, setUrgentPickups] = useState<any[]>([]);
  const [urgentDeliveries, setUrgentDeliveries] = useState<any[]>([]);

  const loadWorkbench = async () => {
    setLoading(true);
    try {
      if (!canViewOrders) {
        setLoading(false);
        return;
      }

      const [pickupsRes, deliveryRes, ordersRes] = await Promise.all([
        adminApi.getPickups().catch(() => ({ pickups: [] })),
        adminApi.getDelivery().catch(() => ({})),
        !isDeliveryStaff
          ? adminApi.getOrders().catch(() => ({ orders: [] }))
          : Promise.resolve({ orders: [] })
      ]);

      const pickups = pickupsRes.pickups || [];
      const pendingPickupsList = pickups.filter(
        (p: any) => p.status === 'pending' || p.status === 'scheduled'
      );
      const enroutePickupsList = pickups.filter((p: any) => p.status === 'in_transit');

      const deliveryData: any = deliveryRes || {};
      const readyList: any[] = deliveryData.readyForDelivery || deliveryData.pendingDelivery || [];
      const enrouteList: any[] = deliveryData.enrouteDelivery || deliveryData.outForDelivery || [];
      const deliveredList: any[] = deliveryData.deliveredOrders || deliveryData.deliveredToday || [];

      const localReady = readyList.filter(
        (o) => (o.deliveryMode || 'local_rider') === 'local_rider'
      );
      const localEnroute = enrouteList.filter(
        (o) => (o.deliveryMode || 'local_rider') === 'local_rider'
      );

      const allOrders = ordersRes.orders || [];
      const inProduction = allOrders.filter((o: any) => {
        const st = o.currentStage || o.status || '';
        return [
          'fabric_received_at_shop',
          'fabric_received',
          'cutting_in_progress',
          'cutting',
          'stitching_in_progress',
          'sewing',
          'quality_and_ironing',
          'quality_check'
        ].includes(st);
      }).length;

      setMetrics({
        pendingPickups: pendingPickupsList.length,
        enroutePickups: enroutePickupsList.length,
        readyForLocalDelivery: isDeliveryStaff ? localReady.length : readyList.length,
        outForLocalDelivery: isDeliveryStaff ? localEnroute.length : enrouteList.length,
        deliveredCount: deliveredList.length,
        totalOrders: allOrders.length,
        inProduction
      });

      setUrgentPickups([...pendingPickupsList, ...enroutePickupsList].slice(0, 4));
      setUrgentDeliveries(
        [...(isDeliveryStaff ? localEnroute : enrouteList), ...(isDeliveryStaff ? localReady : readyList)].slice(0, 4)
      );
    } catch (err) {
      console.error('Failed to load staff workbench:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadWorkbench();
  }, [canViewOrders, isDeliveryStaff]);

  const metricCards = isDeliveryStaff
    ? [
        {
          label: t('Pending 3km Pickups', 'পেন্ডিং ৩ কি.মি. পিকআপ'),
          value: metrics.pendingPickups,
          sub: t(`${metrics.enroutePickups} en route now`, `${metrics.enroutePickups}টি পথে আছে`),
          icon: Truck,
          accent: 'text-amber-700 bg-amber-50 border-amber-200',
          onClick: () => navigate('/staff/local-logistics')
        },
        {
          label: t('Ready for Local Dispatch', 'লোকাল ডিসপ্যাচের জন্য প্রস্তুত'),
          value: metrics.readyForLocalDelivery,
          sub: t('Oxygen 3km & Chattogram', 'অক্সিজেন ৩ কি.মি. ও চট্টগ্রাম'),
          icon: PackageCheck,
          accent: 'text-teal-700 bg-teal-50 border-teal-200',
          onClick: () => navigate('/staff/local-logistics')
        },
        {
          label: t('Out for Local Delivery', 'ডেলিভারির পথে'),
          value: metrics.outForLocalDelivery,
          sub: t('Active doorstep drop-offs', 'চলমান হোম ডেলিভারি'),
          icon: Navigation,
          accent: 'text-sky-700 bg-sky-50 border-sky-200',
          onClick: () => navigate('/staff/local-logistics')
        },
        {
          label: t('Completed Deliveries', 'সম্পন্ন ডেলিভারি'),
          value: metrics.deliveredCount,
          sub: t('Hand-delivered orders', 'সফলভাবে হস্তান্তরিত'),
          icon: CheckCircle2,
          accent: 'text-emerald-700 bg-emerald-50 border-emerald-200',
          onClick: () => navigate('/staff/delivery')
        }
      ]
    : [
        {
          label: t('Active Orders', 'মোট অর্ডার'),
          value: metrics.totalOrders,
          sub: t('Follow-up & status tracking', 'অর্ডার ফলো-আপ ও ট্র্যাকিং'),
          icon: ShoppingBag,
          accent: 'text-teal-700 bg-teal-50 border-teal-200',
          onClick: () => navigate('/staff/orders')
        },
        {
          label: t('In Tailoring Queue', 'সেলাই ও কাটিং চলছে'),
          value: metrics.inProduction,
          sub: t('Cutting, sewing & QC', 'কাটিং, সেলাই ও কোয়ালিটি চেক'),
          icon: Scissors,
          accent: 'text-indigo-700 bg-indigo-50 border-indigo-200',
          onClick: () => navigate('/staff/production')
        },
        {
          label: t('Pending Pickups', 'পেন্ডিং কাপড় পিকআপ'),
          value: metrics.pendingPickups,
          sub: t(`${metrics.enroutePickups} en route`, `${metrics.enroutePickups}টি পথে আছে`),
          icon: Truck,
          accent: 'text-amber-700 bg-amber-50 border-amber-200',
          onClick: () => navigate('/staff/local-logistics')
        },
        {
          label: t('Ready / Out for Delivery', 'ডেলিভারির জন্য প্রস্তুত'),
          value: metrics.readyForLocalDelivery + metrics.outForLocalDelivery,
          sub: t(`${metrics.deliveredCount} delivered`, `${metrics.deliveredCount}টি ডেলিভারড`),
          icon: PackageCheck,
          accent: 'text-emerald-700 bg-emerald-50 border-emerald-200',
          onClick: () => navigate('/staff/delivery')
        }
      ];

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-2xs">
        <div>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#115E59]">
            {isDeliveryStaff ? <Navigation className="w-3.5 h-3.5" /> : <Clock className="w-3.5 h-3.5" />}
            {isDeliveryStaff
              ? t('Local Delivery & Pickup Workbench', 'লোকাল ডেলিভারি ও পিকআপ ওয়ার্কবেঞ্চ')
              : t('Workshop Operations Workbench', 'ওয়ার্কশপ অপারেশন ওয়ার্কবেঞ্চ')}
          </span>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-950 font-serif-title mt-1">
            {t(`Welcome back, ${user?.name || 'Staff'}`, `স্বাগতম, ${user?.name || 'স্টাফ'}`)}
          </h1>
          <p className="text-xs text-slate-600 mt-1">
            {isDeliveryStaff
              ? t(
                  'Follow up 3km local fabric pickups, call customers to confirm slots, and mark doorstep deliveries complete.',
                  '৩ কি.মি. লোকাল কাপড় পিকআপ ফলো-আপ করুন, কাস্টমারদের কল করুন এবং হোম ডেলিভারি সম্পন্ন করুন।'
                )
              : t(
                  'Manage your assigned daily workshop tasks, customer follow-ups, and production handoffs.',
                  'আপনার নির্ধারিত দৈনন্দিন ওয়ার্কশপ কাজ, অর্ডার ফলো-আপ এবং প্রোডাকশন পরিচালনা করুন।'
                )}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {canViewOrders && (
            <button
              type="button"
              onClick={() => navigate('/staff/local-logistics')}
              className="px-4 py-2.5 rounded-xl bg-[#115E59] hover:bg-[#0F4C48] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
            >
              <Navigation className="w-3.5 h-3.5" />
              <span>{t('Open Local Pickup & Delivery', 'লোকাল পিকআপ ও ডেলিভারি খুলুন')}</span>
            </button>
          )}
          <button
            type="button"
            onClick={loadWorkbench}
            className="p-2.5 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 cursor-pointer"
            title={t('Refresh', 'রিফ্রেশ')}
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Operational KPI Cards (No owner profit/revenue exposed) */}
      {canViewOrders && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {metricCards.map((card) => {
            const Icon = card.icon;
            return (
              <button
                key={card.label}
                type="button"
                onClick={card.onClick}
                className="text-left bg-white rounded-2xl border border-slate-200 p-4 hover:border-teal-300 hover:shadow-sm transition-all cursor-pointer group"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    {card.label}
                  </span>
                  <div className={`w-9 h-9 rounded-xl border flex items-center justify-center ${card.accent}`}>
                    <Icon className="w-4 h-4" />
                  </div>
                </div>
                <div className="mt-3 flex items-baseline justify-between">
                  <span className="text-2xl font-bold font-mono text-slate-950">
                    {loading ? '—' : card.value}
                  </span>
                  <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-[#115E59] group-hover:translate-x-0.5 transition-all" />
                </div>
                <p className="text-[11px] text-slate-500 mt-1">{card.sub}</p>
              </button>
            );
          })}
        </div>
      )}

      {/* Priority Local Follow-Up Queues */}
      {canViewOrders && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Pending Local Pickups */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Truck className="w-4 h-4 text-amber-700" />
                <h2 className="text-sm font-bold text-slate-950">
                  {t('Priority Local Fabric Pickups', 'জরুরি লোকাল কাপড় পিকআপ')}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => navigate('/staff/local-logistics')}
                className="text-xs font-bold text-[#115E59] hover:underline cursor-pointer"
              >
                {t('Manage All', 'সব দেখুন')} →
              </button>
            </div>

            {urgentPickups.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500 bg-slate-50 rounded-xl border border-dashed border-slate-200">
                {t('No pending fabric pickups right now.', 'এই মুহূর্তে কোনো পেন্ডিং কাপড় পিকআপ নেই।')}
              </div>
            ) : (
              <div className="space-y-2.5">
                {urgentPickups.map((p) => (
                  <div
                    key={p.id}
                    className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-xs font-bold text-slate-900">
                          {p.orderNumber || p.order_number || p.id}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                            p.status === 'in_transit'
                              ? 'bg-sky-100 text-sky-900'
                              : 'bg-amber-100 text-amber-900'
                          }`}
                        >
                          {p.status === 'in_transit' ? t('En Route', 'পথে আছে') : t('Pending', 'পেন্ডিং')}
                        </span>
                      </div>
                      <p className="text-xs font-semibold text-slate-800 mt-1 truncate">
                        {p.customerName}
                      </p>
                      <p className="text-[11px] text-slate-500 flex items-center gap-1 mt-0.5 truncate">
                        <MapPin className="w-3 h-3 shrink-0" />
                        <span className="truncate">{p.address || p.area}</span>
                      </p>
                    </div>
                    {p.customerPhone && (
                      <a
                        href={`tel:${p.customerPhone}`}
                        className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 hover:border-teal-300 text-xs font-semibold text-teal-900"
                      >
                        <PhoneCall className="w-3 h-3" />
                        <span>{t('Call', 'কল')}</span>
                      </a>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Local Doorstep Deliveries */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <PackageCheck className="w-4 h-4 text-[#115E59]" />
                <h2 className="text-sm font-bold text-slate-950">
                  {t('Active Local Deliveries', 'চলমান লোকাল ডেলিভারি')}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => navigate('/staff/local-logistics')}
                className="text-xs font-bold text-[#115E59] hover:underline cursor-pointer"
              >
                {t('Manage All', 'সব দেখুন')} →
              </button>
            </div>

            {urgentDeliveries.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500 bg-slate-50 rounded-xl border border-dashed border-slate-200">
                {t('No deliveries awaiting local dispatch.', 'ডেলিভারির জন্য কোনো অর্ডার বাকি নেই।')}
              </div>
            ) : (
              <div className="space-y-2.5">
                {urgentDeliveries.map((o) => {
                  const phone = o.customerPhone || o.pickupAddress?.phone;
                  const area = o.pickupAddress?.area || o.pickupAddress?.district || 'Chattogram';
                  const isOut = (o.currentStage || o.status) === 'out_for_delivery';
                  return (
                    <div
                      key={o.id}
                      className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-start justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono text-xs font-bold text-slate-900">
                            {o.orderNumber || o.id}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                              isOut
                                ? 'bg-sky-100 text-sky-900'
                                : 'bg-teal-100 text-teal-900'
                            }`}
                          >
                            {isOut ? t('Out for Delivery', 'পথে আছে') : t('Ready', 'প্রস্তুত')}
                          </span>
                        </div>
                        <p className="text-xs font-semibold text-slate-800 mt-1 truncate">
                          {o.customerName} • {o.garment?.nameEn || 'Garment'}
                        </p>
                        <p className="text-[11px] text-slate-500 flex items-center gap-1 mt-0.5 truncate">
                          <MapPin className="w-3 h-3 shrink-0" />
                          <span className="truncate">{o.pickupAddress?.streetAddress || area}</span>
                        </p>
                      </div>
                      {phone && (
                        <a
                          href={`tel:${phone}`}
                          className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 hover:border-teal-300 text-xs font-semibold text-teal-900"
                        >
                          <PhoneCall className="w-3 h-3" />
                          <span>{t('Call', 'কল')}</span>
                        </a>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Quick Module Shortcuts for Non-Delivery Staff */}
      {!isDeliveryStaff && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">
            {t('Quick Staff Modules', 'দ্রুত স্টাফ মডিউল')}
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {canViewOrders && (
              <button
                type="button"
                onClick={() => navigate('/staff/production')}
                className="p-3 rounded-xl border border-slate-200 hover:border-teal-300 bg-slate-50/70 hover:bg-teal-50/40 text-left cursor-pointer transition-colors"
              >
                <Scissors className="w-4 h-4 text-[#115E59] mb-1.5" />
                <div className="text-xs font-bold text-slate-900">{t('Tailoring Queue', 'দর্জিদের কাজ')}</div>
              </button>
            )}
            {canViewReadyMade && (
              <button
                type="button"
                onClick={() => navigate('/staff/ready-made')}
                className="p-3 rounded-xl border border-slate-200 hover:border-teal-300 bg-slate-50/70 hover:bg-teal-50/40 text-left cursor-pointer transition-colors"
              >
                <Shirt className="w-4 h-4 text-[#115E59] mb-1.5" />
                <div className="text-xs font-bold text-slate-900">{t('Ready-Made Stock', 'রেডিমেড স্টক')}</div>
              </button>
            )}
            {canViewCatalog && (
              <button
                type="button"
                onClick={() => navigate('/staff/catalog')}
                className="p-3 rounded-xl border border-slate-200 hover:border-teal-300 bg-slate-50/70 hover:bg-teal-50/40 text-left cursor-pointer transition-colors"
              >
                <Ruler className="w-4 h-4 text-[#115E59] mb-1.5" />
                <div className="text-xs font-bold text-slate-900">{t('Designs & Fabrics', 'ডিজাইন ও কাপড়')}</div>
              </button>
            )}
            {canViewCustomers && (
              <button
                type="button"
                onClick={() => navigate('/staff/customers')}
                className="p-3 rounded-xl border border-slate-200 hover:border-teal-300 bg-slate-50/70 hover:bg-teal-50/40 text-left cursor-pointer transition-colors"
              >
                <Users className="w-4 h-4 text-[#115E59] mb-1.5" />
                <div className="text-xs font-bold text-slate-900">{t('Customers', 'কাস্টমার তালিকা')}</div>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
