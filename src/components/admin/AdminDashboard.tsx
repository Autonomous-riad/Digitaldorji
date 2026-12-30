import React, { useEffect, useState } from 'react';
import { adminApi, ADMIN_COUNTS_CHANGED_EVENT } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useRouter } from '../../context/RouterContext';
import { useTailor } from '../../context/TailorContext';
import { canAccessRoute } from '../../utils/permissions';
import { formatBDT, safeFormatCount } from '../../utils/currency';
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
  ChevronRight,
  MessageSquare
} from 'lucide-react';

export const AdminDashboard: React.FC = () => {
  const { user } = useAuth();
  const { navigate } = useRouter();
  const { lang, t, shopSettings } = useTailor();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const isBn = lang === 'bn';
  const fmtNum = (val: number | string | null | undefined) => safeFormatCount(val, isBn);
  const fmtMoney = (val: number | string | null | undefined) =>
    formatBDT(val, { useBanglaNumerals: isBn });

  const canOrders = canAccessRoute(user, '/admin/orders');
  const canAlterations = canAccessRoute(user, '/admin/alterations');
  const canInquiries = canAccessRoute(user, '/admin/inquiries');
  const canLogistics = canAccessRoute(user, '/admin/logistics');
  const canProduction = canAccessRoute(user, '/admin/production');
  const canReports = canAccessRoute(user, '/admin/reports');
  const canPayments = canAccessRoute(user, '/admin/payments') || canReports;
  const canProducts = canAccessRoute(user, '/admin/products');
  const paymentTargetPath = canReports ? '/admin/reports?tab=payments' : '/admin/payments';

  const fetchDashboard = async (silent = false) => {
    if (!silent) setLoading(true);
    setError('');
    try {
      const res = await adminApi.getDashboard();
      setData(res);
    } catch (err: any) {
      if (!silent) {
        setError(
          err.message ||
            t(
              'Failed to load dashboard data from server.',
              'সার্ভার থেকে ড্যাশবোর্ডের তথ্য লোড করা যায়নি।'
            )
        );
      }
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    fetchDashboard(false);
    let timer: ReturnType<typeof setTimeout> | null = null;
    const handleLiveUpdate = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => fetchDashboard(true), 200);
    };
    window.addEventListener(ADMIN_COUNTS_CHANGED_EVENT, handleLiveUpdate);
    window.addEventListener('digitaldorji:order_updated', handleLiveUpdate);
    return () => {
      if (timer) clearTimeout(timer);
      window.removeEventListener(ADMIN_COUNTS_CHANGED_EVENT, handleLiveUpdate);
      window.removeEventListener('digitaldorji:order_updated', handleLiveUpdate);
    };
  }, []);

  const kpis = data?.kpis || {};
  const recentOrders = Array.isArray(data?.recentOrders) ? data.recentOrders : [];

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

  if (loading && !data) {
    return (
      <div className="p-8 flex flex-col items-center justify-center text-[#475569] min-h-[360px]">
        <RefreshCw className="w-7 h-7 animate-spin text-[#1E293B] mb-3" />
        <span className="text-sm font-medium">
          {t('Loading today’s overview...', 'আজকের কাজের তালিকা লোড হচ্ছে...')}
        </span>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="p-4 bg-rose-50 border border-rose-200 rounded-2xl text-xs sm:text-sm text-rose-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 font-medium">
        <span>{error}</span>
        <button
          type="button"
          onClick={() => fetchDashboard(false)}
          className="min-h-[44px] px-4 py-2 bg-rose-700 hover:bg-rose-800 text-white rounded-xl text-xs font-semibold cursor-pointer shrink-0"
        >
          {t('Retry', 'পুনরায় চেষ্টা করুন')}
        </button>
      </div>
    );
  }

  const pendingPaymentsCount = Number(kpis.pendingPaymentsCount) || 0;
  const pendingPickupsCount = Number(kpis.pendingPickupsCount) || 0;
  const inTailoringCount = Number(kpis.ordersInTailoringCount) || 0;
  const readyDeliveryCount = Number(kpis.readyForDeliveryCount) || 0;
  const outForDeliveryCount = Number(kpis.outForDeliveryCount) || 0;
  const activeDeliveryCount =
    kpis.activeDeliveryCount !== undefined
      ? Number(kpis.activeDeliveryCount) || 0
      : readyDeliveryCount + outForDeliveryCount;
  const openOrdersCount =
    kpis.openOrdersCount !== undefined
      ? Number(kpis.openOrdersCount) || 0
      : pendingPickupsCount + inTailoringCount + activeDeliveryCount;
  const activeOrdersCount = Number(kpis.activeOrdersCount ?? kpis.totalOrdersCount) || 0;
  const allOrdersCount = Number(kpis.allOrdersCount ?? activeOrdersCount) || 0;
  const pendingAlterationsCount = Number(kpis.pendingAlterationsCount) || 0;
  const newInquiriesCount = Number(kpis.newInquiriesCount) || 0;
  const lowStockFabricsCount = Number(kpis.lowStockFabricsCount) || 0;
  const lowStockReadyMadeCount = Number(kpis.lowStockReadyMadeCount) || 0;
  const totalLowStockCount =
    Number(kpis.totalLowStockCount) || lowStockFabricsCount + lowStockReadyMadeCount;

  // Actionable Today's To-Do checklist (only items with actual work waiting)
  const todoItems = [
    ...(pendingPaymentsCount > 0 && canPayments
      ? [
          {
            key: 'payments',
            icon: CreditCard,
            iconClass: 'bg-[#FEF3C7] text-[#B45309]',
            title: t('Verify customer payments', 'গ্রাহকের পেমেন্ট যাচাই করুন'),
            subtitle: t(
              `${pendingPaymentsCount} payment${pendingPaymentsCount > 1 ? 's' : ''} waiting for confirmation`,
              `${fmtNum(pendingPaymentsCount)}টি পেমেন্ট অনুমোদনের অপেক্ষায়`
            ),
            count: pendingPaymentsCount,
            onClick: () => navigate(paymentTargetPath)
          }
        ]
      : []),
    ...(pendingPickupsCount > 0 && canLogistics
      ? [
          {
            key: 'pickups',
            icon: Truck,
            iconClass: 'bg-[#FEF3C7] text-[#B45309]',
            title: t('Collect customer fabrics', 'গ্রাহকের কাপড় পিকআপ করুন'),
            subtitle: t(
              `${pendingPickupsCount} pickup${pendingPickupsCount > 1 ? 's' : ''} waiting for rider collection`,
              `${fmtNum(pendingPickupsCount)}টি পিকআপ সংগ্রহ বাকি আছে`
            ),
            count: pendingPickupsCount,
            onClick: () => navigate('/admin/logistics?tab=pickups')
          }
        ]
      : []),
    ...(inTailoringCount > 0 && canProduction
      ? [
          {
            key: 'workshop',
            icon: Scissors,
            iconClass: 'bg-[#EFECE6] text-[#1E293B]',
            title: t('Check sewing workshop progress', 'সেলাই ওয়ার্কশপের কাজ দেখুন'),
            subtitle: t(
              `${inTailoringCount} garment${inTailoringCount > 1 ? 's' : ''} in cutting, stitching, or QC`,
              `${fmtNum(inTailoringCount)}টি পোশাক কাটিং, সেলাই বা মান যাচাইয়ে আছে`
            ),
            count: inTailoringCount,
            onClick: () => navigate('/admin/production')
          }
        ]
      : []),
    ...(activeDeliveryCount > 0 && canLogistics
      ? [
          {
            key: 'delivery',
            icon: Package,
            iconClass: 'bg-emerald-50 text-emerald-700',
            title: t('Manage active deliveries', 'চলমান ডেলিভারি পরিচালনা করুন'),
            subtitle: t(
              `${readyDeliveryCount} ready · ${outForDeliveryCount} out for delivery (${activeDeliveryCount} total)`,
              `${fmtNum(readyDeliveryCount)}টি প্রস্তুত · ${fmtNum(outForDeliveryCount)}টি পথে (মোট ${fmtNum(activeDeliveryCount)}টি)`
            ),
            count: activeDeliveryCount,
            onClick: () => navigate('/admin/logistics?tab=delivery')
          }
        ]
      : []),
    ...(pendingAlterationsCount > 0 && canAlterations
      ? [
          {
            key: 'alterations',
            icon: Scissors,
            iconClass: 'bg-indigo-50 text-indigo-700',
            title: t('Review alteration requests', 'অলটারেশন অনুরোধ দেখুন'),
            subtitle: t(
              `${pendingAlterationsCount} active alteration request${pendingAlterationsCount > 1 ? 's' : ''} need attention`,
              `${fmtNum(pendingAlterationsCount)}টি সক্রিয় অলটারেশন অনুরোধ অপেক্ষায় আছে`
            ),
            count: pendingAlterationsCount,
            onClick: () => navigate('/admin/alterations')
          }
        ]
      : []),
    ...(newInquiriesCount > 0 && canInquiries
      ? [
          {
            key: 'inquiries',
            icon: MessageSquare,
            iconClass: 'bg-sky-50 text-sky-700',
            title: t('Reply to new customer inquiries', 'গ্রাহকের নতুন বার্তার উত্তর দিন'),
            subtitle: t(
              `${newInquiriesCount} unread contact form message${newInquiriesCount > 1 ? 's' : ''}`,
              `${fmtNum(newInquiriesCount)}টি নতুন যোগাযোগ বার্তা পড়া হয়নি`
            ),
            count: newInquiriesCount,
            onClick: () => navigate('/admin/inquiries')
          }
        ]
      : []),
    ...(totalLowStockCount > 0 && canProducts
      ? [
          {
            key: 'low-stock',
            icon: AlertTriangle,
            iconClass: 'bg-rose-50 text-rose-700',
            title: t('Restock low inventory items', 'কম স্টক পণ্য ও কাপড় দেখুন'),
            subtitle: t(
              `Fabrics: ${lowStockFabricsCount} · Ready-Made: ${lowStockReadyMadeCount}`,
              `কাপড়: ${fmtNum(lowStockFabricsCount)}টি · রেডিমেড: ${fmtNum(lowStockReadyMadeCount)}টি`
            ),
            count: totalLowStockCount,
            onClick: () => navigate('/admin/products?tab=inventory')
          }
        ]
      : [])
  ];

  // 4 Clean Everyday Stat Cards (explicitly period-labelled)
  const statCards = [
    {
      key: 'today-orders',
      title: t("Today's Orders (Today)", 'আজকের অর্ডার (আজ)'),
      value: fmtNum(kpis.todayNewOrdersCount || 0),
      subtitle: t(
        `All-time: ${fmtNum(activeOrdersCount)} active · ${fmtNum(allOrdersCount)} total`,
        `সর্বমোট: ${fmtNum(activeOrdersCount)}টি সক্রিয় · ${fmtNum(allOrdersCount)}টি মোট`
      ),
      icon: ShoppingBag,
      iconBg: 'bg-[#EFECE6] text-[#1E293B]',
      canNavigate: canOrders,
      onClick: () => navigate('/admin/orders?date=today')
    },
    {
      key: 'in-progress',
      title: t('Open Orders (Live Queue)', 'চলমান অর্ডার (লাইভ)'),
      value: fmtNum(openOrdersCount),
      subtitle: t(
        `${fmtNum(pendingPickupsCount)} pickup · ${fmtNum(inTailoringCount)} workshop · ${fmtNum(activeDeliveryCount)} delivery`,
        `${fmtNum(pendingPickupsCount)} পিকআপ · ${fmtNum(inTailoringCount)} ওয়ার্কশপ · ${fmtNum(activeDeliveryCount)} ডেলিভারি`
      ),
      icon: Scissors,
      iconBg: 'bg-[#EFECE6] text-[#1E293B]',
      canNavigate: canOrders,
      onClick: () => navigate('/admin/orders')
    },
    {
      key: 'today-sales',
      title: t("Today's Sales (Today)", 'আজকের বিক্রি (আজ)'),
      value: fmtMoney(kpis.todayRevenue || 0),
      subtitle: `${t('All-time active', 'সর্বমোট সক্রিয়')}: ${fmtMoney(kpis.totalRevenue || 0)}`,
      icon: TrendingUp,
      iconBg: 'bg-emerald-50 text-emerald-700',
      canNavigate: canReports,
      onClick: () => navigate('/admin/reports')
    },
    {
      key: 'pending-payments',
      title: t('Pending Payments (All-Time Active)', 'অপেক্ষমাণ পেমেন্ট (সক্রিয়)'),
      value: fmtNum(pendingPaymentsCount),
      subtitle:
        pendingPaymentsCount > 0
          ? t('Tap to verify now', 'যাচাই করতে ট্যাপ করুন')
          : t('All payments verified', 'সব পেমেন্ট অনুমোদিত'),
      icon: CreditCard,
      iconBg:
        pendingPaymentsCount > 0
          ? 'bg-[#FEF3C7] text-[#B45309]'
          : 'bg-emerald-50 text-emerald-700',
      canNavigate: canPayments,
      onClick: () => navigate(paymentTargetPath)
    }
  ];

  const todayFormatted = new Date().toLocaleDateString(isBn ? 'bn-BD' : 'en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long'
  });

  return (
    <div className="space-y-6 w-full min-w-0">
      {/* Compact Welcome Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl lg:text-[26px] font-bold font-serif-title text-[#0F172A] truncate tracking-tight">
            {t(
              `Hello, ${user?.name || 'Owner'}`,
              `স্বাগতম, ${user?.name || 'মালিক'}`
            )}
          </h1>
          <p className="text-xs sm:text-sm lg:text-[14px] text-[#475569] mt-0.5">
            {shopSettings?.shopName || t('Digital Dorji', 'ডিজিটাল দর্জি')} · {todayFormatted}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {canOrders && (
            <button
              type="button"
              onClick={() => navigate('/admin/orders')}
              className="flex-1 sm:flex-initial min-h-[44px] px-4 py-2 bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] text-xs sm:text-sm font-semibold rounded-xl flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
            >
              <ShoppingBag className="w-4 h-4 shrink-0" />
              <span>{t('Open Orders', 'সকল অর্ডার')}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => fetchDashboard(false)}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center bg-[#FCFBF8] hover:bg-[#EFECE6] text-[#0F172A] rounded-xl border border-[#C5CBD4] cursor-pointer transition-colors shrink-0"
            title={t('Refresh', 'রিফ্রেশ')}
            aria-label={t('Refresh dashboard', 'ড্যাশবোর্ড রিফ্রেশ করুন')}
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Primary Focal Anchor: Today's To-Do Checklist */}
      <section className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 border-b border-[#DCE0E6] flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm sm:text-base font-bold text-[#0F172A]">
              {t("Today's To-Do", 'আজকের করণীয়')}
            </h2>
            <p className="text-xs text-[#475569]">
              {todoItems.length > 0
                ? t(
                    'Tap any task below to jump straight in and finish it.',
                    'যেকোনো কাজে ট্যাপ করে সরাসরি সেটি সম্পন্ন করুন।'
                  )
                : t(
                    'No urgent tasks are waiting right now.',
                    'এই মুহূর্তে কোনো জরুরি কাজ বাকি নেই।'
                  )}
            </p>
          </div>
          {todoItems.length > 0 && (
            <span className="text-xs font-mono tabular-nums font-bold text-[#0F172A] shrink-0">
              {fmtNum(todoItems.length)} {t('tasks', 'টি কাজ')}
            </span>
          )}
        </div>

        {todoItems.length === 0 ? (
          <div className="p-6 sm:p-7 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-5 h-5" />
              </div>
              <div>
                <div className="text-sm font-bold text-[#0F172A]">
                  {t('All caught up for today', 'আজকের সব জরুরি কাজ সম্পন্ন')}
                </div>
                <div className="text-xs text-[#475569] mt-0.5">
                  {t(
                    'New orders, pickups, and payments will appear here automatically.',
                    'নতুন অর্ডার, পিকআপ বা পেমেন্ট এলে এখানে স্বয়ংক্রিয়ভাবে দেখাবে।'
                  )}
                </div>
              </div>
            </div>
            {canReports && (
              <button
                type="button"
                onClick={() => navigate('/admin/reports')}
                className="min-h-[42px] px-4 py-2 bg-[#F6F4EF] hover:bg-[#EFECE6] text-[#0F172A] rounded-xl border border-[#C5CBD4] text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
              >
                {t('View Accounts & Profit', 'বিক্রি ও লাভ দেখুন')}
              </button>
            )}
          </div>
        ) : (
          <div className="divide-y divide-[#DCE0E6]">
            {todoItems.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={item.onClick}
                  className="group w-full min-h-[64px] px-4 sm:px-5 py-3.5 hover:bg-[#F6F4EF] transition-colors cursor-pointer flex items-center justify-between gap-3 text-left"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${item.iconClass}`}
                    >
                      <Icon className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#0F172A] truncate">
                        {item.title}
                      </div>
                      <div className="text-xs text-[#475569] truncate mt-0.5">{item.subtitle}</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-mono tabular-nums text-sm font-bold text-[#0F172A]">
                      {fmtNum(item.count)}
                    </span>
                    <ChevronRight className="w-4 h-4 text-[#64748B] group-hover:text-[#0F172A] transition-colors" />
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* 4 Clean Summary Stat Cards */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 lg:gap-5">
        {statCards.map((card) => {
          const Icon = card.icon;
          const inner = (
            <>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs lg:text-[13px] text-[#475569] font-semibold truncate">{card.title}</span>
                <div
                  className={`w-8 h-8 lg:w-9 lg:h-9 rounded-xl flex items-center justify-center shrink-0 ${card.iconBg}`}
                >
                  <Icon className="w-4 h-4 lg:w-[18px] lg:h-[18px]" />
                </div>
              </div>
              <div className="mt-3 lg:mt-3.5 flex items-end justify-between gap-2">
                <div className="min-w-0">
                  <span className="text-xl sm:text-2xl lg:text-[26px] font-bold text-[#0F172A] font-mono tabular-nums block truncate leading-tight">
                    {card.value}
                  </span>
                  <span className="block text-[11px] lg:text-[12.5px] text-[#475569] font-medium mt-0.5 lg:mt-1 truncate">
                    {card.subtitle}
                  </span>
                </div>
                {card.canNavigate && (
                  <ArrowUpRight className="w-4 h-4 text-[#64748B] group-hover:text-[#0F172A] shrink-0 mb-0.5" />
                )}
              </div>
            </>
          );

          if (!card.canNavigate) {
            return (
              <div
                key={card.key}
                className="text-left p-4 lg:p-5 bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] min-w-0"
              >
                {inner}
              </div>
            );
          }

          return (
            <button
              key={card.key}
              type="button"
              onClick={card.onClick}
              className="group text-left p-4 lg:p-5 bg-[#FCFBF8] hover:bg-[#F6F4EF] rounded-2xl border border-[#DCE0E6] hover:border-[#94A3B8] transition-colors cursor-pointer min-w-0"
            >
              {inner}
            </button>
          );
        })}
      </section>

      {/* Recent Orders (Clean List on Mobile, Clean Table on Desktop) */}
      <section className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 border-b border-[#DCE0E6] flex items-center justify-between gap-2">
          <h2 className="text-sm sm:text-base font-bold text-[#0F172A]">
            {t('Recent Orders', 'সাম্প্রতিক অর্ডারসমূহ')}
          </h2>
          <div className="flex items-center gap-3 text-xs font-semibold">
            {canReports && (
              <button
                type="button"
                onClick={() => navigate('/admin/reports')}
                className="text-[#475569] hover:text-[#0F172A] cursor-pointer whitespace-nowrap"
              >
                {t('Sales Charts', 'বিক্রির চার্ট')}
              </button>
            )}
            {canOrders && (
              <button
                type="button"
                onClick={() => navigate('/admin/orders')}
                className="text-[#1E293B] hover:underline cursor-pointer whitespace-nowrap"
              >
                {t('View All', 'সব দেখুন')}
              </button>
            )}
          </div>
        </div>

        {recentOrders.length === 0 ? (
          <p className="text-xs text-[#475569] py-10 text-center">
            {t('No recent orders found.', 'সাম্প্রতিক কোনো অর্ডার পাওয়া যায়নি।')}
          </p>
        ) : (
          <>
            {/* Mobile List */}
            <div className="sm:hidden divide-y divide-[#DCE0E6]">
              {recentOrders.map((order: any) => {
                const stageMeta = getStageMeta(order.currentStage || order.status || 'pickup_scheduled');
                const garmentLabel = isBn
                  ? order.garment?.nameBn || order.garment?.nameEn || 'কাস্টম পোশাক'
                  : order.garment?.nameEn || 'Custom Garment';
                const typeLabel = getOrderTypeLabel(order);

                return (
                  <button
                    key={order.id}
                    type="button"
                    disabled={!canOrders}
                    onClick={() => openOrderDetail(order)}
                    className="w-full text-left px-4 py-3.5 hover:bg-[#F6F4EF] transition-colors cursor-pointer disabled:cursor-default space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold text-[#1E293B] truncate">
                        {order.orderNumber}
                      </span>
                      <span className="font-mono tabular-nums text-sm font-bold text-[#0F172A] shrink-0">
                        {fmtMoney(order.grandTotal || order.total || 0)}
                      </span>
                    </div>
                    <div className="text-sm font-semibold text-[#0F172A] truncate">
                      {garmentLabel}
                    </div>
                    <div className="flex items-center justify-between gap-2 text-xs text-[#475569]">
                      <span className="truncate">
                        {order.customerName} · {t(stageMeta.stageTitleEn, stageMeta.stageTitleBn)} · {typeLabel}
                      </span>
                      {canOrders && <ChevronRight className="w-4 h-4 text-[#64748B] shrink-0" />}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Desktop Table */}
            <div className="hidden sm:block overflow-x-auto">
              <table className="w-full text-left text-xs lg:text-[13.5px]">
                <thead className="text-xs text-[#475569] border-b border-[#DCE0E6] bg-[#F6F4EF]">
                  <tr>
                    <th className="py-3 px-4 font-semibold">{t('Order #', 'অর্ডার নং')}</th>
                    <th className="py-3 px-4 font-semibold">{t('Customer', 'গ্রাহক')}</th>
                    <th className="py-3 px-4 font-semibold">{t('Item', 'পোশাক')}</th>
                    <th className="py-3 px-4 font-semibold">{t('Stage', 'অবস্থা')}</th>
                    <th className="py-3 px-4 font-semibold text-right">{t('Amount', 'টাকা')}</th>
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
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="font-mono font-bold text-[#1E293B]">{order.orderNumber}</div>
                          <div className="text-[11px] lg:text-[12px] text-[#64748B]">{typeLabel}</div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-[#0F172A] truncate max-w-[160px] lg:max-w-[240px]">
                            {order.customerName}
                          </div>
                          <div className="text-[11px] lg:text-[12px] text-[#475569] font-mono truncate max-w-[160px] lg:max-w-[240px]">
                            {order.customerPhone}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="truncate max-w-[180px] lg:max-w-[280px] text-[#0F172A] font-medium">
                            {garmentLabel}
                          </div>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span className="text-xs lg:text-[13px] font-semibold text-[#334155]">
                            {t(stageMeta.stageTitleEn, stageMeta.stageTitleBn)}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-[#0F172A] whitespace-nowrap">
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
      </section>
    </div>
  );
};
