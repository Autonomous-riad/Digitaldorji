import React, { useEffect, useMemo, useState } from 'react';
import { adminApi } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useRouter } from '../../context/RouterContext';
import { useTailor } from '../../context/TailorContext';
import { canAccessRoute } from '../../utils/permissions';
import { formatBDT, toBengaliNumerals } from '../../utils/currency';
import { getStageMeta } from '../../utils/orderStageMeta';
import {
  TrendingUp,
  ShoppingBag,
  Truck,
  Scissors,
  CheckCircle2,
  CreditCard,
  AlertTriangle,
  ArrowUpRight,
  Package,
  RefreshCw,
  BarChart2,
  Award,
  ChevronRight
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid
} from 'recharts';

const WEEKDAY_BN_FALLBACK: Record<string, string> = {
  Sun: 'রবি',
  Mon: 'সোম',
  Tue: 'মঙ্গল',
  Wed: 'বুধ',
  Thu: 'বৃহঃ',
  Fri: 'শুক্র',
  Sat: 'শনি'
};

export const AdminDashboard: React.FC = () => {
  const { user } = useAuth();
  const { navigate } = useRouter();
  const { lang, t, shopSettings } = useTailor();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const isBn = lang === 'bn';
  const fmtNum = (val: number | string) => (isBn ? toBengaliNumerals(val) : String(val));
  const fmtMoney = (val: number | string | null | undefined) => formatBDT(val, { useBanglaNumerals: isBn });
  const radiusKm = shopSettings?.pickupServiceRadiusKm || 3;

  const canOrders = canAccessRoute(user, '/admin/orders');
  const canLogistics = canAccessRoute(user, '/admin/logistics');
  const canProduction = canAccessRoute(user, '/admin/production');
  const canReports = canAccessRoute(user, '/admin/reports');
  const canPayments = canAccessRoute(user, '/admin/payments') || canReports;
  const canProducts = canAccessRoute(user, '/admin/products');
  const paymentTargetPath = canReports ? '/admin/reports?tab=payments' : '/admin/payments';

  const fetchDashboard = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await adminApi.getDashboard();
      setData(res);
    } catch (err: any) {
      setError(
        err.message ||
          t('Failed to load dashboard data from server.', 'সার্ভার থেকে ড্যাশবোর্ডের তথ্য লোড করা যায়নি।')
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDashboard();
  }, []);

  const kpis = data?.kpis || {};
  const recentOrders = Array.isArray(data?.recentOrders) ? data.recentOrders : [];
  const weeklyRevenueRaw = Array.isArray(data?.weeklyRevenue) ? data.weeklyRevenue : [];
  const topGarments = Array.isArray(data?.topGarments) ? data.topGarments : [];

  const weeklyChartData = useMemo(
    () =>
      weeklyRevenueRaw.map((row: any) => ({
        ...row,
        dayLabel: isBn
          ? row.dayBn || WEEKDAY_BN_FALLBACK[row.dayEn || row.day] || row.day
          : row.dayEn || row.day
      })),
    [weeklyRevenueRaw, isBn]
  );

  const formatYAxisTick = (value: number) => {
    const n = Number(value) || 0;
    if (n >= 100000) {
      const lakh = (n / 100000).toFixed(n % 100000 === 0 ? 0 : 1);
      return isBn ? `৳${toBengaliNumerals(lakh)}লা` : `৳${lakh}L`;
    }
    if (n >= 1000) {
      const k = (n / 1000).toFixed(n % 1000 === 0 ? 0 : 1);
      return isBn ? `৳${toBengaliNumerals(k)}হা` : `৳${k}k`;
    }
    return isBn ? `৳${toBengaliNumerals(n)}` : `৳${n}`;
  };

  const getOrderTypeLabel = (order: any) => {
    if (order?.isReadyMade || order?.orderType === 'ready_made') {
      return t('Ready-Made', 'রেডিমেড');
    }
    if (order?.orderType === 'fabric_and_tailoring') {
      return t('Fabric + Tailoring', 'কাপড় + সেলাই');
    }
    return t('Custom Tailoring', 'সেলাই অর্ডার');
  };

  const openOrderDetail = (order: any) => {
    if (!canOrders) return;
    const queryKey = encodeURIComponent(order.orderNumber || order.id || '');
    navigate(queryKey ? `/admin/orders?order=${queryKey}` : '/admin/orders');
  };

  if (loading) {
    return (
      <div className="p-8 flex flex-col items-center justify-center text-[#475569] min-h-[380px]">
        <RefreshCw className="w-7 h-7 animate-spin text-[#1E293B] mb-3" />
        <span className="text-sm font-medium">{t('Loading dashboard...', 'ড্যাশবোর্ড তথ্য লোড হচ্ছে...')}</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-4 bg-rose-50 border border-rose-200 rounded-2xl text-xs sm:text-sm text-rose-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 font-medium">
        <span>{error}</span>
        <button
          type="button"
          onClick={fetchDashboard}
          className="min-h-[44px] px-4 py-2 bg-rose-700 hover:bg-rose-800 text-white rounded-xl text-xs font-semibold cursor-pointer shrink-0"
        >
          {t('Retry', 'পুনরায় চেষ্টা করুন')}
        </button>
      </div>
    );
  }

  const pendingPaymentsCount = Number(kpis.pendingPaymentsCount) || 0;
  const lowStockFabricsCount = Number(kpis.lowStockFabricsCount) || 0;
  const lowStockReadyMadeCount = Number(kpis.lowStockReadyMadeCount) || 0;
  const totalLowStockCount =
    Number(kpis.totalLowStockCount) || lowStockFabricsCount + lowStockReadyMadeCount;

  const urgentAlerts = [
    ...(pendingPaymentsCount > 0 && canPayments
      ? [
          {
            key: 'pending-payments',
            icon: CreditCard,
            iconTone: 'bg-[#FEF3C7] text-[#B45309]',
            title: t('Pending Payment Verification', 'অপেক্ষমাণ পেমেন্ট যাচাই'),
            detail: t(
              `${pendingPaymentsCount} payment${pendingPaymentsCount > 1 ? 's' : ''} awaiting confirmation`,
              `${fmtNum(pendingPaymentsCount)}টি পেমেন্ট যাচাইয়ের অপেক্ষায়`
            ),
            countLabel: fmtNum(pendingPaymentsCount),
            onClick: () => navigate(paymentTargetPath)
          }
        ]
      : []),
    ...(totalLowStockCount > 0 && canProducts
      ? [
          {
            key: 'low-stock',
            icon: AlertTriangle,
            iconTone: 'bg-rose-50 text-rose-700',
            title: t('Low Stock Alert', 'কম স্টক সতর্কতা'),
            detail: t(
              `Fabrics: ${lowStockFabricsCount} · Ready-Made: ${lowStockReadyMadeCount}`,
              `কাপড়: ${fmtNum(lowStockFabricsCount)}টি · রেডিমেড: ${fmtNum(lowStockReadyMadeCount)}টি`
            ),
            countLabel: fmtNum(totalLowStockCount),
            onClick: () => navigate('/admin/products?tab=inventory')
          }
        ]
      : [])
  ];

  const kpiCards = [
    {
      key: 'today-orders',
      title: t("Today's New Orders", 'আজকের নতুন অর্ডার'),
      value: fmtNum(kpis.todayNewOrdersCount || 0),
      subtitle: `${fmtNum(kpis.totalOrdersCount || 0)} ${t('active orders', 'টি সক্রিয় অর্ডার')}`,
      icon: ShoppingBag,
      iconBg: 'bg-[#E8ECF2] text-[#1E293B]',
      subtitleColor: 'text-[#475569]',
      canNavigate: canOrders,
      onClick: () => navigate('/admin/orders?date=today')
    },
    {
      key: 'pending-pickups',
      title: t('Pending Pickups', 'অপেক্ষমাণ পিকআপ'),
      value: fmtNum(kpis.pendingPickupsCount || 0),
      subtitle: t('Doorstep collection', 'কাপড় সংগ্রহ বাকি'),
      icon: Truck,
      iconBg: 'bg-[#FEF3C7] text-[#B45309]',
      subtitleColor: 'text-[#92400E]',
      canNavigate: canLogistics,
      onClick: () => navigate('/admin/logistics?tab=pickups')
    },
    {
      key: 'in-tailoring',
      title: t('In Tailoring', 'সেলাই কারখানায়'),
      value: fmtNum(kpis.ordersInTailoringCount || 0),
      subtitle: t('Cutting & Stitching', 'কাটিং ও সেলাই চলছে'),
      icon: Scissors,
      iconBg: 'bg-[#E8ECF2] text-[#1E293B]',
      subtitleColor: 'text-[#334155]',
      canNavigate: canProduction,
      onClick: () => navigate('/admin/production')
    },
    {
      key: 'ready-delivery',
      title: t('Ready to Deliver', 'ডেলিভারি প্রস্তুত'),
      value: fmtNum(kpis.readyForDeliveryCount || 0),
      subtitle: t('Tailored & Ready-Made', 'সেলাই ও রেডিমেড প্রস্তুত'),
      icon: CheckCircle2,
      iconBg: 'bg-emerald-50 text-emerald-700',
      subtitleColor: 'text-emerald-700',
      canNavigate: canLogistics,
      onClick: () => navigate('/admin/logistics?tab=delivery')
    },
    {
      key: 'today-revenue',
      title: t("Today's Revenue", 'আজকের আয়'),
      value: fmtMoney(kpis.todayRevenue || 0),
      subtitle: `${fmtMoney(kpis.totalRevenue || 0)} ${t('total', 'সর্বমোট')}`,
      icon: TrendingUp,
      iconBg: 'bg-emerald-50 text-emerald-700',
      subtitleColor: 'text-emerald-700',
      spanClass: 'col-span-2 sm:col-span-1',
      canNavigate: canReports,
      onClick: () => navigate('/admin/reports')
    }
  ];

  const quickShortcuts = [
    {
      key: 'pickups',
      label: t(`${radiusKm}km Pickups`, `${fmtNum(radiusKm)} কি.মি. পিকআপ`),
      sub:
        (Number(kpis.pendingPickupsCount) || 0) > 0
          ? t(`${kpis.pendingPickupsCount} waiting`, `${fmtNum(kpis.pendingPickupsCount)}টি বাকি`)
          : t('Schedule & riders', 'রাইডার ও সংগ্রহ'),
      icon: Truck,
      allowed: canLogistics,
      onClick: () => navigate('/admin/logistics?tab=pickups')
    },
    {
      key: 'workshop',
      label: t('Workshop Floor', 'সেলাই ওয়ার্কশপ'),
      sub:
        (Number(kpis.ordersInTailoringCount) || 0) > 0
          ? t(`${kpis.ordersInTailoringCount} active`, `${fmtNum(kpis.ordersInTailoringCount)}টি চলমান`)
          : t('Cutting & sewing', 'কাটিং ও সেলাই'),
      icon: Scissors,
      allowed: canProduction,
      onClick: () => navigate('/admin/production')
    },
    {
      key: 'delivery',
      label: t('Delivery Queue', 'ডেলিভারি তালিকা'),
      sub:
        (Number(kpis.readyForDeliveryCount) || 0) > 0
          ? t(`${kpis.readyForDeliveryCount} ready`, `${fmtNum(kpis.readyForDeliveryCount)}টি প্রস্তুত`)
          : t('Dispatch & courier', 'রাইডার ও কুরিয়ার'),
      icon: Package,
      allowed: canLogistics,
      onClick: () => navigate('/admin/logistics?tab=delivery')
    },
    {
      key: 'payments',
      label: t('Payment Verification', 'পেমেন্ট যাচাই'),
      sub:
        pendingPaymentsCount > 0
          ? t(`${pendingPaymentsCount} pending`, `${fmtNum(pendingPaymentsCount)}টি অপেক্ষমাণ`)
          : t('bKash, Nagad & COD', 'বিকাশ, নগদ ও সিওডি'),
      icon: CreditCard,
      allowed: canPayments,
      onClick: () => navigate(paymentTargetPath)
    }
  ].filter((item) => item.allowed);

  return (
    <div className="space-y-5 sm:space-y-6 w-full min-w-0">
      {/* Top Overview Banner */}
      <div className="bg-[#1E293B] p-4 sm:p-6 rounded-2xl border border-[#334155] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-[#FCFBF8] min-w-0">
        <div className="min-w-0">
          <h1 className="text-lg sm:text-2xl font-bold font-serif-title text-[#FCFBF8]">
            {t('Owner Dashboard', 'ডিজিটাল দর্জি মালিক ড্যাশবোর্ড')}
          </h1>
          <p className="text-xs sm:text-sm text-[#CBD5E1] mt-1">
            {t(
              'Track new orders, fabric pickups, tailoring workshop stages, and daily revenue.',
              'নতুন অর্ডার, কাপড় পিকআপ, সেলাই কারখানার অগ্রগতি ও দৈনিক আয়ের সম্পূর্ণ হিসাব।'
            )}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto">
          {canOrders && (
            <button
              type="button"
              onClick={() => navigate('/admin/orders')}
              className="flex-1 sm:flex-initial min-h-[44px] px-4 py-2 bg-[#FCFBF8] text-[#0F172A] hover:bg-[#EFECE6] text-xs sm:text-sm font-semibold rounded-xl flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
            >
              <ShoppingBag className="w-4 h-4 shrink-0" />
              <span>{t('Manage Orders', 'সকল অর্ডার')}</span>
            </button>
          )}
          <button
            type="button"
            onClick={fetchDashboard}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center bg-[#263449] hover:bg-[#334155] text-[#FCFBF8] rounded-xl border border-[#475569] cursor-pointer transition-colors shrink-0"
            title={t('Refresh', 'রিফ্রেশ')}
            aria-label={t('Refresh dashboard', 'ড্যাশবোর্ড রিফ্রেশ করুন')}
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Conditional Urgent Alerts Bar (Only Pending Payments & Low Stock when > 0) */}
      {urgentAlerts.length > 0 && (
        <div
          className={`grid grid-cols-1 ${urgentAlerts.length > 1 ? 'md:grid-cols-2' : ''} gap-3`}
        >
          {urgentAlerts.map((alert) => {
            const Icon = alert.icon;
            return (
              <button
                key={alert.key}
                type="button"
                onClick={alert.onClick}
                className="group w-full min-h-[64px] p-3.5 sm:p-4 bg-[#FCFBF8] hover:bg-[#F6F4EF] rounded-2xl border border-[#C5CBD4] hover:border-[#1E293B] transition-colors cursor-pointer flex items-center justify-between gap-3 text-left min-w-0"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${alert.iconTone}`}
                  >
                    <Icon className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs sm:text-sm font-bold text-[#0F172A] truncate">
                      {alert.title}
                    </div>
                    <div className="text-[11px] sm:text-xs text-[#475569] truncate mt-0.5">
                      {alert.detail}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-mono tabular-nums text-sm sm:text-base font-bold text-[#0F172A] bg-[#EFECE6] px-2.5 py-1 rounded-lg border border-[#DCE0E6]">
                    {alert.countLabel}
                  </span>
                  <ChevronRight className="w-4 h-4 text-[#64748B] group-hover:text-[#0F172A] transition-colors" />
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Clickable 5 KPI Cards Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-3 sm:gap-4">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          const cardContent = (
            <>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-[#475569] font-semibold truncate">{card.title}</span>
                <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${card.iconBg}`}>
                  <Icon className="w-4 h-4" />
                </div>
              </div>
              <div className="mt-3 flex items-end justify-between gap-2">
                <div className="min-w-0">
                  <span className="text-xl sm:text-2xl font-bold text-[#0F172A] font-mono tabular-nums block truncate">
                    {card.value}
                  </span>
                  <span className={`block text-[11px] font-semibold mt-0.5 truncate ${card.subtitleColor}`}>
                    {card.subtitle}
                  </span>
                </div>
                {card.canNavigate && (
                  <ArrowUpRight className="w-4 h-4 text-[#64748B] group-hover:text-[#0F172A] transition-colors shrink-0 mb-0.5" />
                )}
              </div>
            </>
          );

          if (!card.canNavigate) {
            return (
              <div
                key={card.key}
                className={`text-left p-3.5 sm:p-4 bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] min-w-0 ${card.spanClass || ''}`}
              >
                {cardContent}
              </div>
            );
          }

          return (
            <button
              key={card.key}
              type="button"
              onClick={card.onClick}
              className={`group text-left p-3.5 sm:p-4 bg-[#FCFBF8] hover:bg-[#F6F4EF] rounded-2xl border border-[#DCE0E6] hover:border-[#94A3B8] transition-colors cursor-pointer min-w-0 ${card.spanClass || ''}`}
            >
              {cardContent}
            </button>
          );
        })}
      </div>

      {/* Weekly Revenue Chart & Top 5 Garments Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 sm:gap-6">
        <div className="lg:col-span-2 bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-4 sm:p-5 min-w-0">
          <div className="flex flex-wrap items-center justify-between mb-4 gap-2">
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-[#0F172A] flex items-center gap-2">
                <BarChart2 className="w-4 h-4 text-[#334155] shrink-0" />
                <span className="truncate">{t('Last 7 Days Revenue', 'গত ৭ দিনের আয়ের ধারা')}</span>
              </h2>
              <p className="text-xs text-[#475569]">
                {t('Active tailored & ready-made orders (BDT)', 'সক্রিয় সেলাই ও রেডিমেড অর্ডারের দৈনিক আয়')}
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums font-bold text-[#0F172A] bg-[#EFECE6] px-3 py-1.5 rounded-xl border border-[#DCE0E6] shrink-0">
              {t('Total', 'মোট')}: {fmtMoney(kpis.totalRevenue || 0)}
            </span>
          </div>

          <div className="h-60 sm:h-64 w-full pt-2 min-w-0">
            <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={220}>
              <AreaChart data={weeklyChartData} margin={{ top: 10, right: 10, left: -8, bottom: 0 }}>
                <defs>
                  <linearGradient id="revenueGradientSlate" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#1E293B" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#1E293B" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#DCE0E6" />
                <XAxis dataKey="dayLabel" stroke="#475569" fontSize={11} tickLine={false} />
                <YAxis
                  stroke="#475569"
                  fontSize={11}
                  tickLine={false}
                  tickFormatter={formatYAxisTick}
                  width={54}
                />
                <Tooltip
                  content={({ active, payload }) => {
                    if (!active || !payload || !payload.length) return null;
                    const row = payload[0]?.payload;
                    if (!row) return null;
                    const count = Number(row.ordersCount) || 0;
                    return (
                      <div className="bg-[#1E293B] border border-[#334155] rounded-xl px-3.5 py-2.5 text-[#FCFBF8] shadow-sm text-xs space-y-1">
                        <div className="font-semibold text-[#CBD5E1]">
                          {row.dayLabel} · {fmtNum(row.date || '')}
                        </div>
                        <div className="font-mono tabular-nums text-sm font-bold text-[#FCFBF8]">
                          {fmtMoney(row.revenue || 0)}
                        </div>
                        <div className="text-[11px] text-[#CBD5E1]">
                          {t(
                            `${count} order${count === 1 ? '' : 's'}`,
                            `${fmtNum(count)}টি অর্ডার`
                          )}
                        </div>
                      </div>
                    );
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="revenue"
                  stroke="#1E293B"
                  strokeWidth={2.5}
                  fillOpacity={1}
                  fill="url(#revenueGradientSlate)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Top 5 Garments Widget (Merged Tailoring + Ready-Made with Bangla Names) */}
        <div className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-4 sm:p-5 min-w-0">
          <div className="flex items-center justify-between mb-4 gap-2">
            <h2 className="text-sm sm:text-base font-bold text-[#0F172A] flex items-center gap-2 min-w-0">
              <Award className="w-4 h-4 text-[#334155] shrink-0" />
              <span className="truncate">{t('Top 5 Garments', 'সর্বোচ্চ অর্ডারকৃত ৫ পোশাক')}</span>
            </h2>
            {canProducts && (
              <button
                type="button"
                onClick={() => navigate('/admin/products')}
                className="min-h-[36px] px-1 text-xs text-[#1E293B] hover:underline font-semibold cursor-pointer shrink-0"
              >
                {t('Studio', 'স্টুডিও')}
              </button>
            )}
          </div>

          <div className="space-y-2.5">
            {topGarments.length === 0 ? (
              <p className="text-xs text-[#475569] py-8 text-center">
                {t('No garments booked yet.', 'এখনো কোনো পোশাক বুক হয়নি।')}
              </p>
            ) : (
              topGarments.map((item: any, idx: number) => {
                const displayName = isBn
                  ? item.garmentNameBn || item.garmentName
                  : item.garmentName || item.garmentNameBn;
                const typeText =
                  item.orderType === 'ready_made'
                    ? t('Ready-Made', 'রেডিমেড')
                    : t('Tailoring', 'সেলাই');
                return (
                  <div
                    key={`${item.orderType || 'g'}-${idx}`}
                    className="flex items-center justify-between p-3 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6] gap-2 min-w-0"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-6 h-6 rounded-lg bg-[#1E293B] text-[#FCFBF8] font-mono tabular-nums text-xs font-bold flex items-center justify-center shrink-0">
                        {fmtNum(idx + 1)}
                      </span>
                      <div className="min-w-0">
                        <h3 className="text-xs font-bold text-[#0F172A] truncate">{displayName}</h3>
                        <span className="text-[11px] text-[#475569] block truncate">
                          {fmtNum(item.count)} {t('orders', 'টি অর্ডার')} · {typeText}
                        </span>
                      </div>
                    </div>
                    <span className="text-xs font-mono tabular-nums font-bold text-[#0F172A] shrink-0">
                      {fmtMoney(item.revenue || 0)}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Recent Orders (Merged Bespoke + Ready-Made) & Quick Shortcuts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 sm:gap-6">
        <div
          className={`${quickShortcuts.length > 0 ? 'lg:col-span-2' : 'lg:col-span-3'} bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-4 sm:p-5 min-w-0`}
        >
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm sm:text-base font-bold text-[#0F172A] flex items-center gap-2">
              <ShoppingBag className="w-4 h-4 text-[#334155] shrink-0" />
              <span>{t('Recent Orders', 'সাম্প্রতিক অর্ডারসমূহ')}</span>
            </h2>
            {canOrders && (
              <button
                type="button"
                onClick={() => navigate('/admin/orders')}
                className="min-h-[36px] px-1 text-xs text-[#1E293B] hover:underline font-semibold cursor-pointer shrink-0"
              >
                {t('View All', 'সব দেখুন')}
              </button>
            )}
          </div>

          {recentOrders.length === 0 ? (
            <p className="text-xs text-[#475569] py-8 text-center">
              {t('No recent orders found.', 'সাম্প্রতিক কোনো অর্ডার পাওয়া যায়নি।')}
            </p>
          ) : (
            <>
              {/* Mobile Card List (Zero Horizontal Scroll) */}
              <div className="sm:hidden space-y-2.5">
                {recentOrders.map((order: any) => {
                  const stageMeta = getStageMeta(order.currentStage || order.status || 'pickup_scheduled');
                  const garmentLabel = isBn
                    ? order.garment?.nameBn || order.garment?.nameEn || 'কাস্টম পোশাক'
                    : order.garment?.nameEn || 'Custom Garment';
                  const typeLabel = getOrderTypeLabel(order);

                  const inner = (
                    <>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-bold text-[#1E293B] truncate">
                          {order.orderNumber}
                        </span>
                        <span className="font-mono tabular-nums text-sm font-bold text-[#0F172A] shrink-0">
                          {fmtMoney(order.grandTotal || order.total || 0)}
                        </span>
                      </div>
                      <div className="text-sm font-semibold text-[#0F172A] truncate">{garmentLabel}</div>
                      <div className="flex items-center justify-between gap-2 text-xs text-[#475569]">
                        <span className="truncate">
                          {order.customerName} · {order.customerPhone}
                        </span>
                        {canOrders && <ChevronRight className="w-4 h-4 text-[#64748B] shrink-0" />}
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-[#334155] pt-0.5">
                        <span className="truncate">{t(stageMeta.stageTitleEn, stageMeta.stageTitleBn)}</span>
                        <span className="text-[#64748B] shrink-0">{typeLabel}</span>
                      </div>
                    </>
                  );

                  if (!canOrders) {
                    return (
                      <div
                        key={order.id}
                        className="w-full text-left p-3.5 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6] space-y-1.5"
                      >
                        {inner}
                      </div>
                    );
                  }

                  return (
                    <button
                      key={order.id}
                      type="button"
                      onClick={() => openOrderDetail(order)}
                      className="w-full text-left p-3.5 bg-[#F6F4EF] hover:bg-[#EFECE6] rounded-xl border border-[#DCE0E6] transition-colors cursor-pointer space-y-1.5"
                    >
                      {inner}
                    </button>
                  );
                })}
              </div>

              {/* Desktop Data Table */}
              <div className="hidden sm:block overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="text-xs text-[#475569] border-b border-[#DCE0E6] bg-[#F6F4EF]">
                    <tr>
                      <th className="py-2.5 px-3 font-semibold">{t('Order #', 'অর্ডার নং')}</th>
                      <th className="py-2.5 px-3 font-semibold">{t('Customer', 'গ্রাহক')}</th>
                      <th className="py-2.5 px-3 font-semibold">{t('Garment', 'পোশাক')}</th>
                      <th className="py-2.5 px-3 font-semibold">{t('Stage', 'ধাপ')}</th>
                      <th className="py-2.5 px-3 font-semibold text-right">{t('Amount', 'টাকা')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#DCE0E6] text-[#0F172A]">
                    {recentOrders.map((order: any) => {
                      const stageMeta = getStageMeta(order.currentStage || order.status || 'pickup_scheduled');
                      const garmentLabel = isBn
                        ? order.garment?.nameBn || order.garment?.nameEn || 'কাস্টম পোশাক'
                        : order.garment?.nameEn || 'Custom Garment';
                      const typeLabel = getOrderTypeLabel(order);

                      return (
                        <tr
                          key={order.id}
                          onClick={canOrders ? () => openOrderDetail(order) : undefined}
                          className={canOrders ? 'hover:bg-[#F6F4EF] transition-colors cursor-pointer' : ''}
                        >
                          <td className="py-3 px-3 whitespace-nowrap">
                            <div className="font-mono font-bold text-[#1E293B]">{order.orderNumber}</div>
                            <div className="text-[11px] text-[#64748B]">{typeLabel}</div>
                          </td>
                          <td className="py-3 px-3">
                            <div className="font-semibold text-[#0F172A] truncate max-w-[140px]">
                              {order.customerName}
                            </div>
                            <div className="text-[11px] text-[#475569] font-mono truncate max-w-[140px]">
                              {order.customerPhone}
                            </div>
                          </td>
                          <td className="py-3 px-3">
                            <div className="truncate max-w-[170px] text-[#0F172A] font-medium">{garmentLabel}</div>
                          </td>
                          <td className="py-3 px-3">
                            <span className="text-xs font-semibold text-[#334155] whitespace-nowrap">
                              {t(stageMeta.stageTitleEn, stageMeta.stageTitleBn)}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums font-bold text-[#0F172A] whitespace-nowrap">
                            {fmtMoney(order.grandTotal || order.total || 0)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>

        {/* Quick Shortcuts (4 Daily Operations: Pickups, Workshop, Delivery, Payment Verification) */}
        {quickShortcuts.length > 0 && (
          <div className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-4 sm:p-5 space-y-4 min-w-0">
            <h3 className="text-sm font-bold text-[#0F172A]">
              {t('Quick Actions', 'দ্রুত নেভিগেশন')}
            </h3>
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              {quickShortcuts.map((shortcut) => {
                const Icon = shortcut.icon;
                return (
                  <button
                    key={shortcut.key}
                    type="button"
                    onClick={shortcut.onClick}
                    className="min-h-[80px] p-3.5 bg-[#F6F4EF] hover:bg-[#EFECE6] text-[#0F172A] rounded-xl border border-[#DCE0E6] hover:border-[#94A3B8] text-left flex flex-col justify-between gap-2 cursor-pointer transition-colors min-w-0"
                  >
                    <Icon className="w-4 h-4 text-[#1E293B] shrink-0" />
                    <div className="min-w-0">
                      <span className="font-semibold block truncate">{shortcut.label}</span>
                      <span className="text-[11px] text-[#475569] block truncate mt-0.5">
                        {shortcut.sub}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
