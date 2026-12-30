import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { adminApi } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useTailor } from '../../context/TailorContext';
import { useRouter } from '../../context/RouterContext';
import { hasPermission } from '../../utils/permissions';
import { AdminMeasurements, CustomerQuickPrefill } from './AdminMeasurements';
import { AdminOrdersHubBar } from './AdminOrdersHubBar';
import { formatBDT, safeFormatCount } from '../../utils/currency';
import {
  formatFitLabel,
  formatGenderLabel,
  formatMeasurementKeyLabel,
  formatMeasurementsForClipboard,
} from '../../utils/measurementLabels';
import { toast } from 'sonner';
import {
  Users,
  Search,
  Phone,
  MapPin,
  Ruler,
  Award,
  RefreshCw,
  ArrowRight,
  X,
  SlidersHorizontal,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  ShoppingBag,
  Copy,
  Plus,
  Download,
} from 'lucide-react';
import { ModalShell } from '../common/ModalShell';
import { downloadCsvFile } from '../../utils/csvExport';

type CustomerFilter = 'all' | 'regular' | 'guest' | 'with_measurements' | 'with_orders';
type CustomerSort = 'recent' | 'spent' | 'orders' | 'name';

const STAGE_LABEL_BN: Record<string, string> = {
  order_placed: 'অর্ডার গৃহীত',
  pending: 'অপেক্ষমাণ',
  pickup_scheduled: 'পিকআপ নির্ধারিত',
  deliveryman_enroute_pickup: 'পিকআপ পথে',
  fabric_received_at_shop: 'কাপড় প্রাপ্ত',
  cutting_in_progress: 'কাটিং চলছে',
  stitching_in_progress: 'সেলাই চলছে',
  quality_and_ironing: 'মান যাচাই ও ইস্ত্রি',
  ready: 'ডেলিভারি প্রস্তুত',
  processing: 'প্রক্রিয়াধীন',
  out_for_delivery: 'ডেলিভারির পথে',
  shipped: 'কুরিয়ারে পাঠানো',
  delivered: 'ডেলিভার্ড',
  cancelled: 'বাতিল',
  returned: 'ফেরত',
};

export const AdminCustomers: React.FC = () => {
  const { user } = useAuth();
  const { lang, t } = useTailor();
  const { currentPath, search: routerSearch, navigate } = useRouter();
  const canEditMeasurements =
    user?.role === 'admin' ||
    hasPermission(user, 'customers', 'edit') ||
    hasPermission(user, 'orders', 'edit');
  const canCreateOrder = user?.role === 'admin' || hasPermission(user, 'orders', 'create');
  const isStaffPortal = currentPath.startsWith('/staff');

  const isBn = lang === 'bn';
  const fmtNum = (val: number | string | null | undefined) => safeFormatCount(val, isBn);
  const fmtMoney = (val: number | string | null | undefined) => formatBDT(val, { useBanglaNumerals: isBn });

  const resolveTab = (path: string, searchQuery: string): 'customers' | 'measurements' => {
    const base = path.split('?')[0];
    if (base === '/admin/measurements') return 'measurements';
    const rawQuery = searchQuery || (path.includes('?') ? '?' + path.split('?')[1] : '');
    return new URLSearchParams(rawQuery).get('tab') === 'measurements' ? 'measurements' : 'customers';
  };

  const [activeTab, setActiveTab] = useState<'customers' | 'measurements'>(() =>
    resolveTab(currentPath, routerSearch)
  );
  const [customers, setCustomers] = useState<any[]>([]);
  const [measurementCount, setMeasurementCount] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);

  // Filters & sorting
  const resolveSearchParam = (path: string, searchQuery: string) => {
    const rawQuery = searchQuery || (path.includes('?') ? '?' + path.split('?')[1] : '');
    return new URLSearchParams(rawQuery).get('search') || '';
  };
  const [search, setSearch] = useState(() => resolveSearchParam(currentPath, routerSearch));
  const [customerFilter, setCustomerFilter] = useState<CustomerFilter>('all');
  const [sortBy, setSortBy] = useState<CustomerSort>('recent');
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  useEffect(() => {
    const nextSearch = resolveSearchParam(currentPath, routerSearch);
    if (nextSearch) setSearch(nextSearch);
  }, [currentPath, routerSearch]);

  // Customer detail modal state (backed by live GET /api/admin/customers/:id)
  const [selectedCustomer, setSelectedCustomer] = useState<any | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [customerDetail, setCustomerDetail] = useState<{
    customer: any;
    orders: any[];
    measurements: any[];
    addresses: any[];
  } | null>(null);

  // Handoff to Measurement Vault tab
  const [vaultInitialSearch, setVaultInitialSearch] = useState('');
  const [addMeasurementPrefill, setAddMeasurementPrefill] = useState<CustomerQuickPrefill | null>(null);

  useEffect(() => {
    setActiveTab(resolveTab(currentPath, routerSearch));
  }, [currentPath, routerSearch]);

  const handleSelectTab = (tab: 'customers' | 'measurements', prefilterSearch?: string) => {
    setActiveTab(tab);
    if (prefilterSearch !== undefined) {
      setVaultInitialSearch(prefilterSearch);
    } else if (tab === 'measurements') {
      setVaultInitialSearch('');
    }
    const basePrefix = currentPath.startsWith('/staff') ? '/staff/customers' : '/admin/customers';
    navigate(`${basePrefix}?tab=${tab}`, { replace: true, scroll: false });
  };

  const fetchCustomers = useCallback(async () => {
    setLoading(true);
    try {
      const [custRes, measRes] = await Promise.all([
        adminApi.getCustomers(),
        adminApi.getMeasurements().catch(() => null),
      ]);
      setCustomers(custRes.customers || []);
      if (measRes) {
        setMeasurementCount((measRes.measurements || []).length + (measRes.ordersMeasurements || []).length);
      }
    } catch (err) {
      console.error('Failed to load customers:', err);
      toast.error(t('Could not load customer directory.', 'গ্রাহক তালিকা লোড করা যায়নি।'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    fetchCustomers();
  }, [fetchCustomers]);

  const handleOpenCustomerDetail = async (customer: any) => {
    setSelectedCustomer(customer);
    setCustomerDetail(null);
    setDetailLoading(true);
    try {
      const detail = await adminApi.getCustomerDetail(customer.id);
      setCustomerDetail(detail);
    } catch (err) {
      console.error('Failed to load customer detail:', err);
      toast.error(t('Could not load full customer history.', 'গ্রাহকের বিস্তারিত তথ্য লোড করা যায়নি।'));
    } finally {
      setDetailLoading(false);
    }
  };

  const handleMeasurementCountChange = useCallback((count: number) => {
    setMeasurementCount(count);
  }, []);

  const summary = useMemo(() => {
    let regular = 0;
    let withMeasurements = 0;
    let totalRevenue = 0;

    for (const c of customers) {
      if (Number(c.orderCount || 0) >= 2) regular += 1;
      if (Number(c.measurementCount || 0) > 0) withMeasurements += 1;
      totalRevenue += Number(c.totalSpent || 0);
    }

    return {
      total: customers.length,
      regular,
      withMeasurements,
      totalRevenue,
    };
  }, [customers]);

  const filteredCustomers = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = customers.filter((c) => {
      if (customerFilter === 'regular' && Number(c.orderCount || 0) < 2) return false;
      if (customerFilter === 'guest' && !c.isGuest) return false;
      if (customerFilter === 'with_measurements' && Number(c.measurementCount || 0) === 0) return false;
      if (customerFilter === 'with_orders' && Number(c.orderCount || 0) === 0) return false;

      if (!q) return true;
      return [c.name, c.email, c.phone, c.address, c.city]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q);
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'spent') return Number(b.totalSpent || 0) - Number(a.totalSpent || 0);
      if (sortBy === 'orders') return Number(b.orderCount || 0) - Number(a.orderCount || 0);
      if (sortBy === 'name') return String(a.name || '').localeCompare(String(b.name || ''));
      const tA = new Date(a.lastOrderDate || a.createdAt || 0).getTime();
      const tB = new Date(b.lastOrderDate || b.createdAt || 0).getTime();
      return tB - tA;
    });
  }, [customers, search, customerFilter, sortBy]);

  const hasActiveFilters = search.trim() !== '' || customerFilter !== 'all' || sortBy !== 'recent';
  const resetFilters = () => {
    setSearch('');
    setCustomerFilter('all');
    setSortBy('recent');
  };

  const handleExportCustomersCsv = () => {
    if (!filteredCustomers.length) {
      toast.info(t('No customers to export.', 'এক্সপোর্ট করার মতো কোনো গ্রাহক নেই।'));
      return;
    }
    const columns = [
      { header: 'Customer Name', value: (c: any) => c.name || '' },
      { header: 'Phone', value: (c: any) => c.phone || '' },
      { header: 'Email', value: (c: any) => c.email || '' },
      { header: 'City', value: (c: any) => c.city || '' },
      { header: 'Address', value: (c: any) => c.address || '' },
      { header: 'Total Orders', value: (c: any) => Number(c.orderCount || 0) },
      { header: 'Total Spent (BDT)', value: (c: any) => Number(c.totalSpent || 0) },
      { header: 'Saved Measurements', value: (c: any) => Number(c.measurementCount || 0) },
      {
        header: 'Last Order Date',
        value: (c: any) => (c.lastOrderDate ? new Date(c.lastOrderDate).toISOString().slice(0, 10) : ''),
      },
      {
        header: 'Registered At',
        value: (c: any) => (c.createdAt ? new Date(c.createdAt).toISOString().slice(0, 10) : ''),
      },
    ];
    const stamp = new Date().toISOString().slice(0, 10);
    downloadCsvFile(`digital-dorji-customers-${stamp}.csv`, filteredCustomers, columns);
    toast.success(
      t(
        `Exported ${filteredCustomers.length} customers to CSV.`,
        `${fmtNum(filteredCustomers.length)} জন গ্রাহকের তালিকা CSV হিসেবে ডাউনলোড হয়েছে।`
      )
    );
  };

  const renderAvatar = (customer: any, sizeClass = 'w-10 h-10') => {
    if (customer?.avatar) {
      return (
        <img
          src={customer.avatar}
          alt={customer.name}
          referrerPolicy="no-referrer"
          className={`${sizeClass} rounded-full object-cover border border-[#DCE0E6] shrink-0`}
        />
      );
    }
    const initial = String(customer?.name || 'C').trim().charAt(0).toUpperCase();
    return (
      <div
        className={`${sizeClass} rounded-full bg-[#1E293B] text-[#FCFBF8] flex items-center justify-center text-sm font-bold shrink-0`}
      >
        {initial}
      </div>
    );
  };

  const formatStageLabel = (stage?: string) => {
    const key = String(stage || '').toLowerCase();
    if (isBn && STAGE_LABEL_BN[key]) return STAGE_LABEL_BN[key];
    return key ? key.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()) : '-';
  };

  const handleCopyProfileMeasurements = async (profile: any, customer: any) => {
    const text = formatMeasurementsForClipboard({
      title: profile.profileName || t('Saved Measurements', 'সংরক্ষিত মাপ'),
      customerName: profile.personName || customer?.name,
      phone: profile.phone || customer?.phone,
      garmentName: profile.garmentName,
      fitPreference: profile.fitPreference,
      notes: profile.notes,
      measurements: profile.measurements || {},
      isBn,
    });
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
      }
      toast.success(t('Measurements copied to clipboard.', 'মাপের তালিকা কপি হয়েছে।'));
    } catch {
      toast.info(text);
    }
  };

  const activeCustomerObj = customerDetail?.customer || selectedCustomer;

  return (
    <div className="space-y-5 sm:space-y-6 w-full min-w-0">
      <AdminOrdersHubBar />
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 min-w-0">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold font-serif-title text-[#0F172A] flex items-center gap-2">
            <Users className="w-5 h-5 text-[#1E293B]" />
            <span>{t('Customers & Measurements', 'গ্রাহক তালিকা ও মাপের ভল্ট')}</span>
          </h1>
          <p className="text-xs text-[#475569] mt-1">
            {t(
              'Manage registered customers, bespoke & ready-made order history, and saved measurement profiles.',
              'নিবন্ধিত গ্রাহকদের তথ্য, কাস্টম ও রেডিমেড অর্ডার ইতিহাস এবং সংরক্ষিত মাপের ভল্ট পরিচালনা করুন।'
            )}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto">
          <div className="flex items-center bg-[#EFECE6] p-1 rounded-xl border border-[#DCE0E6] text-xs flex-1 sm:flex-initial gap-1">
            <button
              type="button"
              onClick={() => handleSelectTab('customers')}
              className={`flex-1 sm:flex-initial min-h-[44px] px-3.5 py-2 rounded-lg font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap tabular-nums ${
                activeTab === 'customers' ? 'bg-[#1E293B] text-[#FCFBF8]' : 'text-[#334155] hover:text-[#0F172A]'
              }`}
            >
              <Users className="w-3.5 h-3.5 shrink-0" />
              <span>{t('Customers', 'গ্রাহক')}</span>
              <span
                className={`px-1.5 py-0.5 rounded text-[11px] font-mono font-bold leading-none ${
                  activeTab === 'customers' ? 'bg-[#FCFBF8]/20 text-[#FCFBF8]' : 'bg-[#DCE0E6] text-[#334155]'
                }`}
              >
                {fmtNum(customers.length)}
              </span>
            </button>
            <button
              type="button"
              onClick={() => handleSelectTab('measurements')}
              className={`flex-1 sm:flex-initial min-h-[44px] px-3.5 py-2 rounded-lg font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap tabular-nums ${
                activeTab === 'measurements' ? 'bg-[#1E293B] text-[#FCFBF8]' : 'text-[#334155] hover:text-[#0F172A]'
              }`}
            >
              <Ruler className="w-3.5 h-3.5 shrink-0" />
              <span>{t('Measurements', 'মাপের ভল্ট')}</span>
              {measurementCount !== null && (
                <span
                  className={`px-1.5 py-0.5 rounded text-[11px] font-mono font-bold leading-none ${
                    activeTab === 'measurements' ? 'bg-[#FCFBF8]/20 text-[#FCFBF8]' : 'bg-[#DCE0E6] text-[#334155]'
                  }`}
                >
                  {fmtNum(measurementCount)}
                </span>
              )}
            </button>
          </div>

          {activeTab === 'customers' && (
            <>
              <button
                type="button"
                onClick={handleExportCustomersCsv}
                disabled={loading || filteredCustomers.length === 0}
                className="min-h-[44px] px-3.5 py-2 bg-[#FCFBF8] hover:bg-[#EFECE6] text-[#0F172A] rounded-xl border border-[#C5CBD4] cursor-pointer flex items-center gap-1.5 text-xs font-semibold shrink-0 transition-colors disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{t('Export CSV', 'CSV ডাউনলোড')}</span>
              </button>
              <button
                type="button"
                onClick={fetchCustomers}
                className="min-h-[44px] px-3.5 py-2 bg-[#FCFBF8] hover:bg-[#EFECE6] text-[#0F172A] rounded-xl border border-[#C5CBD4] cursor-pointer flex items-center gap-1.5 text-xs font-semibold shrink-0 transition-colors"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">{t('Refresh', 'রিফ্রেশ')}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {activeTab === 'measurements' ? (
        <AdminMeasurements
          embedded
          initialSearch={vaultInitialSearch}
          customers={customers}
          onCountChange={handleMeasurementCountChange}
          openAddForCustomer={addMeasurementPrefill}
          onConsumedAddTrigger={() => setAddMeasurementPrefill(null)}
          onSavedMutation={fetchCustomers}
        />
      ) : (
        <>
          {/* Clickable KPI Summary Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={() => setCustomerFilter('all')}
              className={`text-left rounded-xl border px-3.5 py-3 cursor-pointer transition-colors ${
                customerFilter === 'all'
                  ? 'bg-[#FCFBF8] border-[#1E293B]'
                  : 'bg-[#FCFBF8] border-[#DCE0E6] hover:border-[#94A3B8]'
              }`}
            >
              <span className="text-[11px] text-[#475569] font-medium block">
                {t('Total Customers', 'মোট গ্রাহক')}
              </span>
              <span className="text-lg font-bold font-mono tabular-nums text-[#0F172A] mt-0.5 block">
                {fmtNum(summary.total)}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setCustomerFilter(customerFilter === 'regular' ? 'all' : 'regular')}
              className={`text-left rounded-xl border px-3.5 py-3 cursor-pointer transition-colors ${
                customerFilter === 'regular'
                  ? 'bg-[#FCFBF8] border-[#1E293B]'
                  : 'bg-[#FCFBF8] border-[#DCE0E6] hover:border-[#94A3B8]'
              }`}
            >
              <span className="text-[11px] text-[#475569] font-medium block">
                {t('Regular (2+ Orders)', 'নিয়মিত গ্রাহক')}
              </span>
              <span className="text-lg font-bold font-mono tabular-nums text-[#0F172A] mt-0.5 block">
                {fmtNum(summary.regular)}
              </span>
            </button>

            <button
              type="button"
              onClick={() =>
                setCustomerFilter(customerFilter === 'with_measurements' ? 'all' : 'with_measurements')
              }
              className={`text-left rounded-xl border px-3.5 py-3 cursor-pointer transition-colors ${
                customerFilter === 'with_measurements'
                  ? 'bg-[#FCFBF8] border-[#1E293B]'
                  : 'bg-[#FCFBF8] border-[#DCE0E6] hover:border-[#94A3B8]'
              }`}
            >
              <span className="text-[11px] text-[#475569] font-medium block">
                {t('With Saved Sizing', 'মাপ সংরক্ষিত')}
              </span>
              <span className="text-lg font-bold font-mono tabular-nums text-emerald-700 mt-0.5 block">
                {fmtNum(summary.withMeasurements)}
              </span>
            </button>

            <div className="text-left rounded-xl border border-[#DCE0E6] bg-[#FCFBF8] px-3.5 py-3">
              <span className="text-[11px] text-[#475569] font-medium block">
                {t('Combined Order Value (All-Time Active)', 'মোট সক্রিয় অর্ডার মূল্য (সর্বমোট)')}
              </span>
              <span className="text-lg font-bold font-mono tabular-nums text-[#0F172A] mt-0.5 block truncate">
                {fmtMoney(summary.totalRevenue)}
              </span>
              <span className="text-[10px] text-[#64748B] block mt-0.5">
                {t('Excl. cancelled & refunded orders', 'বাতিল ও রিফান্ড অর্ডার ব্যতীত')}
              </span>
            </div>
          </div>

          {/* Search & Collapsible Filters / Sort */}
          <div className="bg-[#FCFBF8] p-3.5 sm:p-4 rounded-2xl border border-[#DCE0E6] space-y-3">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#475569] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={t(
                    'Search by customer name, phone, email, address...',
                    'নাম, ফোন নম্বর, ইমেইল বা ঠিকানা দিয়ে খুঁজুন...'
                  )}
                  className="w-full min-h-[44px] pl-10 pr-9 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs sm:text-sm text-[#0F172A] placeholder:text-[#64748B] focus:outline-none focus:bg-[#FCFBF8] focus:border-[#1E293B]"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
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
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>{t('Filter & Sort', 'ফিল্টার ও সাজানো')}</span>
                </span>
                {mobileFiltersOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>
            </div>

            <div className={`${mobileFiltersOpen ? 'grid' : 'hidden'} md:grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs`}>
              <select
                value={customerFilter}
                onChange={(e) => setCustomerFilter(e.target.value as CustomerFilter)}
                className="min-h-[44px] px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-[#0F172A] font-semibold cursor-pointer focus:outline-none focus:border-[#1E293B]"
              >
                <option value="all">{t('All Customers', 'সকল গ্রাহক')}</option>
                <option value="regular">{t('Regular Customers (2+ Orders)', 'নিয়মিত গ্রাহক (২+ অর্ডার)')}</option>
                <option value="guest">{t('Walk-in / Guest Customers', 'ওয়াক-ইন / গেস্ট গ্রাহক')}</option>
                <option value="with_measurements">{t('With Saved Measurements', 'মাপ সংরক্ষিত আছে')}</option>
                <option value="with_orders">{t('With Active Orders', 'অর্ডার আছে এমন গ্রাহক')}</option>
              </select>

              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as CustomerSort)}
                className="min-h-[44px] px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-[#0F172A] font-semibold cursor-pointer focus:outline-none focus:border-[#1E293B]"
              >
                <option value="recent">{t('Sort: Most Recent Order', 'সাজানো: সর্বশেষ অর্ডার')}</option>
                <option value="spent">{t('Sort: Highest Spent', 'সাজানো: সর্বোচ্চ ক্রয়')}</option>
                <option value="orders">{t('Sort: Most Orders', 'সাজানো: বেশি অর্ডার')}</option>
                <option value="name">{t('Sort: Name (A-Z)', 'সাজানো: নাম অনুযায়ী')}</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#DCE0E6]">
              <span className="text-[11px] text-[#475569] font-medium tabular-nums">
                {t(
                  `Showing ${filteredCustomers.length} of ${customers.length} customers`,
                  `মোট ${fmtNum(customers.length)}জনের মধ্যে ${fmtNum(filteredCustomers.length)}জন গ্রাহক`
                )}
              </span>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#EFECE6] hover:bg-[#E4E1DA] text-[#0F172A] text-xs font-semibold border border-[#C5CBD4] flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{t('Reset Filters', 'ফিল্টার রিসেট')}</span>
                </button>
              )}
            </div>
          </div>

          {/* Customers Cards Grid */}
          {loading ? (
            <div className="p-8 text-center text-xs font-semibold text-[#475569]">
              {t('Loading customers...', 'গ্রাহক তালিকা লোড হচ্ছে...')}
            </div>
          ) : filteredCustomers.length === 0 ? (
            <div className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-8 text-center space-y-3 text-xs text-[#475569]">
              <p className="text-sm font-bold text-[#0F172A]">
                {t('No matching customers found.', 'কোনো গ্রাহক খুঁজে পাওয়া যায়নি।')}
              </p>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[#1E293B] text-[#FCFBF8] text-xs font-semibold cursor-pointer"
                >
                  {t('Reset Filters', 'ফিল্টার রিসেট করুন')}
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredCustomers.map((customer) => (
                <div
                  key={customer.id}
                  onClick={() => handleOpenCustomerDetail(customer)}
                  className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-4 sm:p-5 space-y-3.5 hover:border-[#94A3B8] transition-colors cursor-pointer min-w-0 flex flex-col justify-between"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-3 min-w-0">
                        {renderAvatar(customer)}
                        <div className="min-w-0">
                          <h3 className="text-sm font-bold text-[#0F172A] truncate">{customer.name}</h3>
                          <span className="text-xs text-[#475569] font-mono block truncate">
                            {customer.email || (customer.isGuest ? t('Walk-in / Guest', 'ওয়াক-ইন / গেস্ট') : '—')}
                          </span>
                        </div>
                      </div>

                      {customer.isGuest ? (
                        <span className="text-[11px] font-semibold text-[#475569] shrink-0">
                          {t('Walk-in', 'ওয়াক-ইন')}
                        </span>
                      ) : customer.orderCount > 1 ? (
                        <span className="text-[11px] font-semibold text-[#1E293B] flex items-center gap-1 shrink-0">
                          <Award className="w-3 h-3 text-[#1E293B]" />
                          {t('Regular', 'নিয়মিত')}
                        </span>
                      ) : null}
                    </div>

                    <div className="space-y-1.5 text-xs">
                      <div className="flex items-center gap-2 text-[#334155]">
                        <Phone className="w-3.5 h-3.5 text-[#475569] shrink-0" />
                        <span className="font-mono text-[#0F172A] font-semibold tabular-nums">
                          {customer.phone || t('Phone not registered', 'ফোন নম্বর নেই')}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 text-[#475569]">
                        <MapPin className="w-3.5 h-3.5 text-[#475569] shrink-0" />
                        <span className="truncate">
                          {customer.address || customer.city || t('No address saved', 'ঠিকানা সংরক্ষিত নেই')}
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2 pt-3 border-t border-[#DCE0E6] text-center text-xs">
                      <div className="p-2 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6]">
                        <span className="text-[11px] text-[#475569] block">{t('Orders', 'অর্ডার')}</span>
                        <span className="text-sm font-bold text-[#0F172A] font-mono tabular-nums">
                          {fmtNum(customer.orderCount || 0)}
                        </span>
                      </div>
                      <div className="p-2 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6]">
                        <span className="text-[11px] text-[#475569] block">{t('Spent', 'মোট ক্রয়')}</span>
                        <span className="text-sm font-bold text-[#0F172A] font-mono tabular-nums">
                          {fmtMoney(customer.totalSpent || 0)}
                        </span>
                      </div>
                      <div className="p-2 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6]">
                        <span className="text-[11px] text-[#475569] block">{t('Profiles', 'মাপ')}</span>
                        <span className="text-sm font-bold text-[#0F172A] font-mono tabular-nums">
                          {fmtNum(customer.measurementCount || 0)}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Quick 1-tap Card Actions */}
                  <div className="flex items-center gap-2 pt-1" onClick={(e) => e.stopPropagation()}>
                    {customer.phone && (
                      <a
                        href={`tel:${customer.phone}`}
                        className="min-h-[44px] px-3.5 py-2 bg-[#FCFBF8] hover:bg-[#EFECE6] border border-[#C5CBD4] text-[#0F172A] rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <Phone className="w-3.5 h-3.5 text-emerald-700" />
                        <span>{t('Call', 'কল')}</span>
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => handleOpenCustomerDetail(customer)}
                      className="min-h-[44px] flex-1 px-3.5 py-2 bg-[#EFECE6] hover:bg-[#E4E1DA] border border-[#C5CBD4] text-[#0F172A] rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <span>{t('View Profile', 'প্রোফাইল দেখুন')}</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Full Live Customer Detail Modal */}
          {selectedCustomer && (
            <ModalShell
              onClose={() => setSelectedCustomer(null)}
              maxWidthClass="max-w-2xl"
              backdropClassName="bg-[#0F172A]/50 backdrop-blur-xs"
              panelClassName="bg-[#FCFBF8] border-[#DCE0E6] text-[#0F172A]"
              headerClassName="border-[#DCE0E6] bg-[#FCFBF8]"
              footerClassName="border-[#DCE0E6] bg-[#F6F4EF]"
              closeButtonClassName="text-[#475569] hover:text-[#0F172A] hover:bg-[#EFECE6]"
              icon={renderAvatar(activeCustomerObj, 'w-11 h-11')}
              title={activeCustomerObj?.name}
              subtitle={<span className="font-mono text-xs text-[#475569]">{activeCustomerObj?.email}</span>}
              bodyClassName="p-5 sm:p-6 space-y-5 max-h-[75vh] overflow-y-auto"
              footer={
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    {canCreateOrder && (
                      <button
                        type="button"
                        onClick={() => {
                          const target = activeCustomerObj;
                          setSelectedCustomer(null);
                          const params = new URLSearchParams({
                            newOrder: '1',
                            name: target?.name || '',
                            phone: target?.phone || '',
                            address: target?.address || '',
                            source: 'walk_in',
                          });
                          navigate(`${isStaffPortal ? '/staff/orders' : '/admin/orders'}?${params.toString()}`);
                        }}
                        className="min-h-[44px] px-4 py-2 bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>{t('New Order', 'নতুন অর্ডার নিন')}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        const filterKey = activeCustomerObj?.phone || activeCustomerObj?.name || '';
                        setSelectedCustomer(null);
                        handleSelectTab('measurements', filterKey);
                      }}
                      className="min-h-[44px] px-3.5 py-2 bg-[#FCFBF8] hover:bg-[#EFECE6] border border-[#C5CBD4] text-[#0F172A] rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Ruler className="w-3.5 h-3.5" />
                      <span>{t('Measurement Vault', 'মাপের ভল্ট')}</span>
                    </button>

                    {canEditMeasurements && (
                      <button
                        type="button"
                        onClick={() => {
                          const target = activeCustomerObj;
                          setSelectedCustomer(null);
                          setAddMeasurementPrefill({
                            id: target?.isGuest ? undefined : target?.id,
                            name: target?.name || '',
                            phone: target?.phone || '',
                            gender: target?.gender || 'men',
                          });
                          handleSelectTab('measurements', target?.phone || target?.name || '');
                        }}
                        className="min-h-[44px] px-3.5 py-2 bg-[#FCFBF8] hover:bg-[#EFECE6] border border-[#C5CBD4] text-[#0F172A] rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>{t('Add Sizing', 'নতুন মাপ')}</span>
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => setSelectedCustomer(null)}
                    className="min-h-[44px] px-4 py-2 bg-[#EFECE6] hover:bg-[#DCE0E6] text-[#0F172A] rounded-xl text-xs font-semibold cursor-pointer transition-colors"
                  >
                    {t('Close', 'বন্ধ করুন')}
                  </button>
                </div>
              }
            >
              {/* Contact & Address */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3.5 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6] flex items-center justify-between gap-2">
                  <div className="space-y-0.5 min-w-0">
                    <span className="text-[11px] text-[#475569] font-semibold block">
                      {t('Contact Phone', 'ফোন নম্বর')}
                    </span>
                    <p className="font-mono font-bold text-[#0F172A] text-sm tabular-nums truncate">
                      {activeCustomerObj?.phone || t('Not provided', 'দেওয়া হয়নি')}
                    </p>
                  </div>
                  {activeCustomerObj?.phone && (
                    <a
                      href={`tel:${activeCustomerObj.phone}`}
                      className="min-h-[44px] px-3.5 py-2 bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
                    >
                      <Phone className="w-3.5 h-3.5" />
                      <span>{t('Call', 'কল')}</span>
                    </a>
                  )}
                </div>

                <div className="p-3.5 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6] space-y-1">
                  <span className="text-[11px] text-[#475569] font-semibold block">
                    {t('Primary Address', 'প্রাথমিক ঠিকানা')}
                  </span>
                  <p className="font-semibold text-[#0F172A] break-words">
                    {activeCustomerObj?.address ||
                      activeCustomerObj?.city ||
                      (customerDetail?.addresses?.[0]
                        ? [
                            customerDetail.addresses[0].street || customerDetail.addresses[0].street_address,
                            customerDetail.addresses[0].area,
                            customerDetail.addresses[0].thana,
                            customerDetail.addresses[0].district,
                          ]
                            .filter(Boolean)
                            .join(', ')
                        : t('No address saved', 'ঠিকানা সংরক্ষিত নেই'))}
                  </p>
                </div>
              </div>

              {/* Combined Stats */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-center text-xs">
                <div className="p-3.5 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6]">
                  <span className="text-[11px] text-[#475569] block">{t('Total Orders', 'মোট অর্ডার')}</span>
                  <span className="text-base font-bold text-[#0F172A] font-mono tabular-nums">
                    {fmtNum(activeCustomerObj?.orderCount || 0)}
                  </span>
                  {(Number(activeCustomerObj?.bespokeOrderCount || 0) > 0 ||
                    Number(activeCustomerObj?.readyMadeOrderCount || 0) > 0) && (
                    <span className="text-[10px] text-[#475569] block mt-0.5 tabular-nums">
                      {t('Tailoring', 'সেলাই')}: {fmtNum(activeCustomerObj?.bespokeOrderCount || 0)} ·{' '}
                      {t('Ready', 'রেডিমেড')}: {fmtNum(activeCustomerObj?.readyMadeOrderCount || 0)}
                    </span>
                  )}
                </div>
                <div className="p-3.5 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6]">
                  <span className="text-[11px] text-[#475569] block">{t('Total Spent', 'মোট ক্রয়')}</span>
                  <span className="text-base font-bold text-[#0F172A] font-mono tabular-nums">
                    {fmtMoney(activeCustomerObj?.totalSpent || 0)}
                  </span>
                </div>
                <div className="p-3.5 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6] col-span-2 sm:col-span-1">
                  <span className="text-[11px] text-[#475569] block">{t('Member Since', 'যোগদানের তারিখ')}</span>
                  <span className="text-xs font-bold text-[#0F172A] font-mono">
                    {activeCustomerObj?.createdAt
                      ? new Date(activeCustomerObj.createdAt).toLocaleDateString()
                      : t('Recent', 'সাম্প্রতিক')}
                  </span>
                </div>
              </div>

              {detailLoading ? (
                <div className="p-6 text-center text-xs font-semibold text-[#475569]">
                  {t('Loading orders and saved measurements...', 'অর্ডার ইতিহাস ও সংরক্ষিত মাপ লোড হচ্ছে...')}
                </div>
              ) : (
                <>
                  {/* Saved Measurement Profiles */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-xs font-bold text-[#0F172A] flex items-center gap-1.5">
                        <Ruler className="w-4 h-4 text-[#1E293B]" />
                        <span>
                          {t('Saved Measurements', 'সংরক্ষিত মাপের প্রোফাইল')} (
                          {fmtNum(customerDetail?.measurements?.length || 0)})
                        </span>
                      </h3>
                    </div>

                    {!customerDetail?.measurements || customerDetail.measurements.length === 0 ? (
                      <div className="p-4 rounded-xl bg-[#F6F4EF] border border-[#DCE0E6] text-xs text-[#475569] text-center">
                        {t('No saved measurement profiles for this customer yet.', 'এই গ্রাহকের কোনো মাপের প্রোফাইল এখনও সংরক্ষিত নেই।')}
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {customerDetail.measurements.map((profile: any) => {
                          const entries = Object.entries(profile.measurements || {}).filter(
                            ([, v]) => v !== null && v !== undefined && v !== '' && Number(v) > 0
                          );
                          return (
                            <div
                              key={profile.id}
                              className="p-3.5 rounded-xl bg-[#F6F4EF] border border-[#DCE0E6] space-y-2.5 text-xs"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <p className="font-bold text-[#0F172A] truncate">{profile.profileName}</p>
                                  <p className="text-[11px] text-[#475569]">
                                    {formatGenderLabel(profile.gender, isBn)} · {profile.garmentName}
                                    {profile.fitPreference ? ` · ${formatFitLabel(profile.fitPreference, isBn)}` : ''}
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => handleCopyProfileMeasurements(profile, activeCustomerObj)}
                                  className="min-h-[44px] px-3 py-2 bg-[#FCFBF8] hover:bg-[#EFECE6] border border-[#C5CBD4] text-[#0F172A] rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                                >
                                  <Copy className="w-3.5 h-3.5" />
                                  <span>{t('Copy', 'কপি')}</span>
                                </button>
                              </div>
                              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                                {entries.map(([key, val]) => (
                                  <div
                                    key={key}
                                    className="p-2 bg-[#FCFBF8] rounded-lg border border-[#DCE0E6]"
                                  >
                                    <span className="text-[10px] text-[#475569] block truncate">
                                      {formatMeasurementKeyLabel(key, isBn)}
                                    </span>
                                    <span className="text-xs font-bold text-[#0F172A] font-mono tabular-nums">
                                      {fmtNum(val as number)}"
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Combined Order History (Bespoke + Ready-Made) */}
                  <div className="space-y-2.5">
                    <h3 className="text-xs font-bold text-[#0F172A] flex items-center gap-1.5">
                      <ShoppingBag className="w-4 h-4 text-[#1E293B]" />
                      <span>
                        {t('Order History', 'অর্ডার ইতিহাস')} ({fmtNum(customerDetail?.orders?.length || 0)})
                      </span>
                    </h3>

                    {!customerDetail?.orders || customerDetail.orders.length === 0 ? (
                      <div className="p-4 rounded-xl bg-[#F6F4EF] border border-[#DCE0E6] text-xs text-[#475569] text-center">
                        {t('No orders recorded for this customer yet.', 'এই গ্রাহকের এখনও কোনো অর্ডার নেই।')}
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {customerDetail.orders.map((ord: any) => (
                          <button
                            key={`${ord.isReadyMade ? 'rm' : 'bs'}-${ord.id}`}
                            type="button"
                            onClick={() => {
                              setSelectedCustomer(null);
                              navigate(
                                `${isStaffPortal ? '/staff/orders' : '/admin/orders'}?order=${encodeURIComponent(
                                  ord.orderNumber
                                )}`
                              );
                            }}
                            className="w-full text-left p-3.5 bg-[#F6F4EF] hover:bg-[#EFECE6] rounded-xl border border-[#DCE0E6] hover:border-[#94A3B8] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs transition-colors cursor-pointer"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="font-mono font-bold text-[#1E293B]">{ord.orderNumber}</span>
                                <span className="text-[11px] text-[#475569]">·</span>
                                <span className="text-[11px] font-semibold text-[#334155]">
                                  {ord.isReadyMade ? t('Ready-Made', 'রেডিমেড') : t('Tailoring', 'কাস্টম সেলাই')}
                                </span>
                                <span className="text-[11px] text-[#475569]">·</span>
                                <span className="text-[11px] font-semibold text-[#0F172A]">
                                  {formatStageLabel(ord.currentStage)}
                                </span>
                              </div>
                              <p className="text-[#334155] truncate mt-0.5">
                                {isBn ? ord.garmentNameBn || ord.garmentNameEn : ord.garmentNameEn}
                              </p>
                            </div>
                            <div className="flex sm:flex-col items-center sm:items-end justify-between gap-1 shrink-0">
                              <div className="font-mono font-bold text-[#0F172A] tabular-nums">
                                {fmtMoney(ord.grandTotal)}
                              </div>
                              <div className="text-[11px] font-semibold text-[#1E293B] inline-flex items-center gap-1">
                                <span>{t('Open', 'দেখুন')}</span>
                                <ArrowRight className="w-3 h-3" />
                              </div>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}
            </ModalShell>
          )}
        </>
      )}
    </div>
  );
};
