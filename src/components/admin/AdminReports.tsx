import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { adminApi, ADMIN_COUNTS_CHANGED_EVENT } from '../../services/api';
import { useTailor } from '../../context/TailorContext';
import { useRouter } from '../../context/RouterContext';
import { useAuth } from '../../context/AuthContext';
import { hasPermission } from '../../utils/permissions';
import { AdminPayments } from './AdminPayments';
import { formatBDT, safeFormatCount } from '../../utils/currency';
import { getStageMeta, normalizeStageKey } from '../../utils/orderStageMeta';
import { toast } from 'sonner';
import { ModalShell } from '../common/ModalShell';
import {
  BarChart2,
  Download,
  PieChart as PieChartIcon,
  TrendingUp,
  TrendingDown,
  DollarSign,
  Users,
  Award,
  RefreshCw,
  Plus,
  Trash2,
  Edit3,
  Scissors,
  Layers,
  Shirt,
  Briefcase,
  Package,
  Wallet,
  CreditCard,
  Search,
  X,
  Phone,
  ShieldAlert
} from 'lucide-react';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid
} from 'recharts';

const COLORS = ['#1E293B', '#0F766E', '#B45309', '#334155', '#BE123C', '#64748B'];

const EXPENSE_CATEGORIES: Record<string, { labelEn: string; labelBn: string }> = {
  fabric_purchase: { labelEn: 'Fabric & Material Purchase', labelBn: 'কাপড় ও সুতা ক্রয়' },
  artisan_wages: { labelEn: 'Artisan & Tailor Wages', labelBn: 'কারিগর ও দর্জির মজুরি' },
  shop_rent_utility: { labelEn: 'Shop Rent & Electricity', labelBn: 'দোকান ভাড়া ও বিদ্যুৎ বিল' },
  courier_packaging: { labelEn: 'Courier & Packaging', labelBn: 'কুরিয়ার ও প্যাকেজিং খরচ' },
  marketing_other: { labelEn: 'Marketing & Other', labelBn: 'মার্কেটিং ও অন্যান্য খরচ' }
};

type TimeframeKey = 'daily' | 'weekly' | 'monthly' | 'lifetime';

const TIMEFRAME_OPTIONS: Array<{ id: TimeframeKey; labelEn: string; labelBn: string }> = [
  { id: 'daily', labelEn: 'Today', labelBn: 'আজকের' },
  { id: 'weekly', labelEn: '7 Days', labelBn: 'সাপ্তাহিক' },
  { id: 'monthly', labelEn: '30 Days', labelBn: 'মাসিক' },
  { id: 'lifetime', labelEn: 'All-Time', labelBn: 'সর্বমোট' }
];

const sanitizeTelHref = (phone: string) => {
  const cleaned = String(phone || '').replace(/[^\d+]/g, '');
  return cleaned ? `tel:${cleaned}` : '';
};

const csvCell = (val: unknown): string => {
  let str = val === null || val === undefined ? '' : String(val);
  // Neutralize spreadsheet formula triggers on untrusted string fields
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
};

export const AdminReports: React.FC = () => {
  const { lang, t } = useTailor();
  const { user } = useAuth();
  const { currentPath, search: routeSearch, navigate } = useRouter();
  const isBn = lang === 'bn';
  const fmtNum = (val: number | string | null | undefined) => safeFormatCount(val, isBn);
  const fmtMoney = (val: number | string | null | undefined) =>
    formatBDT(val, { useBanglaNumerals: isBn });

  const canCreateExpense = user?.role === 'admin' || hasPermission(user, 'reports', 'create');
  const canEditExpense = user?.role === 'admin' || hasPermission(user, 'reports', 'edit');
  const canDeleteExpense = user?.role === 'admin' || hasPermission(user, 'reports', 'delete');
  const isReadOnlyReports = !canCreateExpense && !canEditExpense && !canDeleteExpense;

  const resolveTab = (path: string, queryStr: string): 'reports' | 'payments' => {
    const base = path.split('?')[0];
    if (base === '/admin/payments') return 'payments';
    return new URLSearchParams(queryStr || '').get('tab') === 'payments' ? 'payments' : 'reports';
  };

  const [activeFinanceTab, setActiveFinanceTab] = useState<'reports' | 'payments'>(() =>
    resolveTab(currentPath, routeSearch)
  );
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [timeframe, setTimeframe] = useState<TimeframeKey>('monthly');

  // Expense filters, modal & inline delete confirm
  const [expenseSearch, setExpenseSearch] = useState('');
  const [expenseCategoryFilter, setExpenseCategoryFilter] = useState<string>('all');
  const [showExpenseModal, setShowExpenseModal] = useState(false);
  const [editingExpenseId, setEditingExpenseId] = useState<string | null>(null);
  const [savingExpense, setSavingExpense] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingExpenseId, setDeletingExpenseId] = useState<string | null>(null);
  const [expenseForm, setExpenseForm] = useState({
    title: '',
    category: 'fabric_purchase',
    amount: '',
    date: new Date().toISOString().split('T')[0],
    notes: ''
  });

  useEffect(() => {
    setActiveFinanceTab(resolveTab(currentPath, routeSearch));
  }, [currentPath, routeSearch]);

  const switchFinanceTab = (tab: 'reports' | 'payments') => {
    setActiveFinanceTab(tab);
    navigate(tab === 'payments' ? '/admin/reports?tab=payments' : '/admin/reports?tab=reports');
  };

  const fetchReports = useCallback(
    async (tf: TimeframeKey = timeframe, silent = false) => {
      if (silent) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError('');
      try {
        const res = await adminApi.getReports(tf);
        setData(res);
      } catch (err: any) {
        setError(err.message || t('Failed to fetch reports data', 'রিপোর্টের তথ্য লোড করা যায়নি'));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [timeframe, t]
  );

  useEffect(() => {
    fetchReports(timeframe, Boolean(data));
  }, [timeframe]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const scheduleRefresh = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => fetchReports(timeframe, true), 250);
    };
    window.addEventListener(ADMIN_COUNTS_CHANGED_EVENT, scheduleRefresh);
    window.addEventListener('digitaldorji:order_updated', scheduleRefresh);
    return () => {
      if (timer) clearTimeout(timer);
      window.removeEventListener(ADMIN_COUNTS_CHANGED_EVENT, scheduleRefresh);
      window.removeEventListener('digitaldorji:order_updated', scheduleRefresh);
    };
  }, [timeframe, fetchReports]);

  const openCreateExpenseModal = () => {
    setEditingExpenseId(null);
    setExpenseForm({
      title: '',
      category: 'fabric_purchase',
      amount: '',
      date: new Date().toISOString().split('T')[0],
      notes: ''
    });
    setShowExpenseModal(true);
  };

  const openEditExpenseModal = (ex: any) => {
    setEditingExpenseId(ex.id);
    setExpenseForm({
      title: ex.title || '',
      category: EXPENSE_CATEGORIES[ex.category] ? ex.category : 'fabric_purchase',
      amount: String(ex.amount ?? ''),
      date: ex.date || new Date().toISOString().split('T')[0],
      notes: ex.notes || ''
    });
    setShowExpenseModal(true);
  };

  const handleSaveExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = Number(expenseForm.amount);
    if (!expenseForm.title.trim() || !Number.isFinite(numericAmount) || numericAmount <= 0) {
      toast.error(
        t('Please enter expense title and valid amount', 'খরচের বিবরণ এবং সঠিক টাকার পরিমাণ দিন')
      );
      return;
    }

    setSavingExpense(true);
    try {
      const payload = {
        title: expenseForm.title.trim(),
        category: expenseForm.category,
        amount: numericAmount,
        date: expenseForm.date,
        notes: expenseForm.notes.trim()
      };
      if (editingExpenseId) {
        await adminApi.updateExpense(editingExpenseId, payload);
        toast.success(t('Expense updated successfully', 'খরচের তথ্য সফলভাবে আপডেট হয়েছে'));
      } else {
        await adminApi.addExpense(payload);
        toast.success(
          t('Expense recorded and Net Profit updated', 'খরচ যুক্ত হয়েছে এবং লাভের হিসাব আপডেট হয়েছে')
        );
      }
      setShowExpenseModal(false);
      setEditingExpenseId(null);
      await fetchReports(timeframe, true);
    } catch (err: any) {
      toast.error(err.message || t('Failed to save expense', 'খরচ সংরক্ষণ করা যায়নি'));
    } finally {
      setSavingExpense(false);
    }
  };

  const handleDeleteExpense = async (id: string) => {
    setDeletingExpenseId(id);
    try {
      await adminApi.deleteExpense(id);
      setConfirmDeleteId(null);
      toast.success(t('Expense record removed', 'খরচের হিসাব মুছে ফেলা হয়েছে'));
      await fetchReports(timeframe, true);
    } catch (err: any) {
      toast.error(err.message || t('Failed to delete expense', 'খরচ মুছে ফেলা যায়নি'));
    } finally {
      setDeletingExpenseId(null);
    }
  };

  const summary = data?.summary || {};
  const itemCostBreakdown = data?.itemCostBreakdown || {
    fabricCost: 0,
    clothesCost: 0,
    accessoriesCost: 0,
    missingCostItemsCount: 0,
    marginAvailable: true
  };
  const divisionBreakdown = data?.divisionBreakdown || [];
  const paymentMethodBreakdown = data?.paymentMethodBreakdown || [];
  const expenses = data?.expenses || [];
  // Deduplicate ordersByStatus by canonical stage key so no stage label can ever appear twice
  const ordersByStatus = useMemo(() => {
    const raw = Array.isArray(data?.ordersByStatus) ? data.ordersByStatus : [];
    const grouped: Record<string, number> = {};
    for (const item of raw) {
      const key = normalizeStageKey(item?.name);
      grouped[key] = (grouped[key] || 0) + (Number(item?.value) || 0);
    }
    return Object.entries(grouped)
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);
  }, [data?.ordersByStatus]);
  const topGarmentsChart = data?.topGarmentsChart || [];
  const topCustomers = data?.topCustomers || [];

  const filteredExpenses = useMemo(() => {
    const q = expenseSearch.trim().toLowerCase();
    return expenses.filter((ex: any) => {
      if (expenseCategoryFilter !== 'all' && ex.category !== expenseCategoryFilter) return false;
      if (!q) return true;
      const cat = EXPENSE_CATEGORIES[ex.category];
      return (
        String(ex.title || '').toLowerCase().includes(q) ||
        String(ex.notes || '').toLowerCase().includes(q) ||
        String(ex.date || '').toLowerCase().includes(q) ||
        (cat && (cat.labelEn.toLowerCase().includes(q) || cat.labelBn.toLowerCase().includes(q)))
      );
    });
  }, [expenses, expenseSearch, expenseCategoryFilter]);

  const activeTimeframeMeta =
    TIMEFRAME_OPTIONS.find((item) => item.id === timeframe) || TIMEFRAME_OPTIONS[2];

  const activeSales = Number(summary.activeRevenue ?? 0) || 0;
  const activeItemCost = Number(summary.activeItemCost ?? 0) || 0;
  const missingCostItemsCount = Number(
    summary.missingCostItemsCount ?? itemCostBreakdown.missingCostItemsCount ?? 0
  ) || 0;
  const marginAvailable =
    summary.marginAvailable !== undefined
      ? Boolean(summary.marginAvailable)
      : missingCostItemsCount === 0;
  const activeGrossProfit =
    marginAvailable && summary.activeGrossProfit !== null && summary.activeGrossProfit !== undefined
      ? Number(summary.activeGrossProfit)
      : activeSales - activeItemCost;
  const activeExpenses = Number(summary.activeExpenses ?? 0) || 0;
  const activeProfit =
    marginAvailable && summary.activeProfit !== null && summary.activeProfit !== undefined
      ? Number(summary.activeProfit)
      : activeGrossProfit - activeExpenses;
  const netMarginPct =
    marginAvailable && activeSales > 0 ? Math.round((activeProfit / activeSales) * 1000) / 10 : 0;
  const activeOrdersCount = Number(summary.activeOrders ?? 0) || 0;
  const activeCollected = Number(summary.activeCollected ?? 0) || 0;
  const activeDue = Number(summary.activeDue ?? 0) || 0;
  const refundedOrdersCount = Number(summary.refundedOrdersCount ?? 0) || 0;
  const refundedAmount = Number(summary.refundedAmount ?? 0) || 0;
  const cancelledOrdersCount = Number(summary.cancelledOrdersCount ?? 0) || 0;
  const cancelledAmount = Number(summary.cancelledAmount ?? 0) || 0;
  const pendingPaymentsCount = Number(summary.pendingPaymentsCount ?? 0) || 0;

  const totalStageCount = useMemo(
    () => ordersByStatus.reduce((sum: number, item: any) => sum + (Number(item.value) || 0), 0),
    [ordersByStatus]
  );

  const chartGarments = useMemo(
    () =>
      topGarmentsChart.map((item: any) => {
        const fullName = isBn
          ? item.garmentBn || item.garment || item.garmentEn
          : item.garmentEn || item.garment;
        const shortName = fullName.length > 14 ? `${fullName.slice(0, 13)}…` : fullName;
        return {
          ...item,
          displayName: fullName,
          shortName
        };
      }),
    [topGarmentsChart, isBn]
  );

  const handleExportCSV = () => {
    if (!data) return;
    const tfLabel = t(activeTimeframeMeta.labelEn, activeTimeframeMeta.labelBn);

    const rows: unknown[][] = [
      [t('Digital Dorji — Finance & Profit Report', 'ডিজিটাল দর্জি — বিক্রি, খরচ ও লাভের রিপোর্ট')],
      [t('Timeframe', 'সময়সীমা'), tfLabel],
      [t('Generated At', 'তৈরির সময়'), new Date().toLocaleString(isBn ? 'bn-BD' : 'en-GB')],
      [],
      [t('Financial Summary (BDT)', 'আর্থিক সারসংক্ষেপ (টাকা)')],
      [t('Active Sales Revenue', 'নির্বাচিত সময়ের বিক্রি'), activeSales],
      [t('Item Buying & Landed Cost (COGS)', 'পণ্য ও কাপড়ের ক্রয়খরচ (COGS)'), activeItemCost],
      [t('  - Fabrics COGS', '  - কাপড়ের ক্রয়খরচ'), itemCostBreakdown.fabricCost || 0],
      [t('  - Ready-Made Clothes COGS', '  - রেডিমেড পোশাকের ক্রয়খরচ'), itemCostBreakdown.clothesCost || 0],
      [t('  - Others COGS', '  - অন্যান্য পণ্যের ক্রয়খরচ'), itemCostBreakdown.accessoriesCost || 0],
      [t('Gross Profit (Sales - Item Cost)', 'গ্রস লাভ (বিক্রি - ক্রয়খরচ)'), activeGrossProfit],
      [t('Workshop Expenses', 'ওয়ার্কশপ ও অন্যান্য খরচ'), activeExpenses],
      [t('Net Profit / Loss', 'নিট লাভ / লোকসান'), activeProfit],
      [t('Collected (Paid + Advance)', 'আদায়কৃত টাকা'), activeCollected],
      [t('Balance Due', 'বকেয়া টাকা'), activeDue],
      [t('Orders Count', 'অর্ডার সংখ্যা'), activeOrdersCount],
      [t('All-Time Total Sales', 'সর্বমোট বিক্রি'), summary.totalRevenue || 0],
      [t('All-Time Item Cost (COGS)', 'সর্বমোট ক্রয়খরচ'), summary.totalItemCost || 0],
      [t('All-Time Net Profit / Loss', 'সর্বমোট নিট লাভ / লোকসান'), summary.netProfit || 0],
      [],
      [t('4 Business Divisions Profit & Loss', '৪টি ব্যবসায়িক বিভাগ অনুযায়ী লাভ-ক্ষতি')],
      [
        t('Division', 'বিভাগ'),
        t('Orders', 'অর্ডার'),
        t('Revenue (BDT)', 'আয় (টাকা)'),
        t('Item Cost (BDT)', 'ক্রয়খরচ (টাকা)'),
        t('Gross Profit (BDT)', 'গ্রস লাভ (টাকা)')
      ],
      ...divisionBreakdown.map((d: any) => [
        t(d.nameEn, d.nameBn),
        d.ordersCount,
        d.revenue,
        d.itemCost || 0,
        d.grossProfit ?? (d.revenue || 0) - (d.itemCost || 0)
      ]),
      [],
      [t('Payment Method Breakdown', 'পেমেন্ট মাধ্যম অনুযায়ী হিসাব')],
      [
        t('Method', 'মাধ্যম'),
        t('Orders', 'অর্ডার'),
        t('Total (BDT)', 'মোট (টাকা)'),
        t('Collected (BDT)', 'আদায় (টাকা)'),
        t('Due (BDT)', 'বকেয়া (টাকা)')
      ],
      ...paymentMethodBreakdown.map((m: any) => [
        t(m.labelEn, m.labelBn),
        m.ordersCount,
        m.totalAmount,
        m.collectedAmount,
        m.dueAmount
      ]),
      [],
      [t('Expense Ledger', 'খরচের খাতা')],
      [
        t('Date', 'তারিখ'),
        t('Description', 'বিবরণ'),
        t('Category', 'খাত'),
        t('Amount (BDT)', 'টাকা'),
        t('Notes', 'নোট'),
        t('Recorded By', 'এন্ট্রিকারী')
      ],
      ...filteredExpenses.map((ex: any) => {
        const cat = EXPENSE_CATEGORIES[ex.category];
        return [
          ex.date,
          ex.title,
          cat ? t(cat.labelEn, cat.labelBn) : ex.category,
          ex.amount,
          ex.notes || '',
          ex.recordedBy || 'Admin'
        ];
      }),
      [],
      [t('Top Customers', 'শীর্ষ গ্রাহক তালিকা')],
      [t('Customer Name', 'গ্রাহকের নাম'), t('Phone', 'ফোন'), t('Orders', 'অর্ডার'), t('Total Spent (BDT)', 'মোট ক্রয় (টাকা)')],
      ...topCustomers.map((c: any) => [c.name, c.phone, c.ordersCount, c.lifetimeValue])
    ];

    const csvBody = '\uFEFF' + rows.map((row) => row.map(csvCell).join(',')).join('\r\n');
    const blob = new Blob([csvBody], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `digital_dorji_finance_${timeframe}_${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast.success(t('CSV report downloaded (Excel-ready)', 'এক্সেল-উপযোগী সিএসভি রিপোর্ট ডাউনলোড হয়েছে'));
  };

  if (loading && !data) {
    return (
      <div className="p-8 flex flex-col items-center justify-center text-[#475569] min-h-[380px]">
        <RefreshCw className="w-7 h-7 animate-spin text-[#1E293B] mb-3" />
        <span className="text-sm font-medium">
          {t('Loading financial reports...', 'বিক্রি, খরচ ও লাভের হিসাব লোড হচ্ছে...')}
        </span>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="p-4 bg-rose-50 border border-rose-200 rounded-2xl text-xs sm:text-sm text-rose-800 flex items-center justify-between gap-3 font-medium">
        <span>{error}</span>
        <button
          type="button"
          onClick={() => fetchReports(timeframe, false)}
          className="min-h-[40px] px-4 py-2 bg-rose-700 text-white font-semibold rounded-xl cursor-pointer shrink-0"
        >
          {t('Retry', 'পুনরায় চেষ্টা করুন')}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-5 sm:space-y-6 w-full min-w-0">
      {/* Page Header & Tab Switcher */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold font-serif-title text-[#0F172A] flex items-center gap-2">
            <BarChart2 className="w-5 h-5 text-[#1E293B]" />
            <span>{t('Finance & Reports', 'ফিন্যান্স, রিপোর্ট ও পেমেন্ট যাচাই')}</span>
          </h1>
          <p className="text-xs text-[#475569] mt-1">
            {t(
              'Track sales, workshop expenses, net profit, and verify customer payments.',
              'সময় অনুযায়ী বিক্রি, খরচ, নিট লাভ এবং বিকাশ/নগদ/সিওডি পেমেন্ট যাচাই পরিচালনা করুন।'
            )}
          </p>
        </div>

        <div className="flex items-center bg-[#EFECE6] p-1 rounded-xl border border-[#DCE0E6] text-xs shrink-0 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => switchFinanceTab('reports')}
            className={`flex-1 sm:flex-initial min-h-[42px] px-3.5 py-1.5 rounded-lg font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
              activeFinanceTab === 'reports'
                ? 'bg-[#1E293B] text-[#FCFBF8]'
                : 'text-[#334155] hover:text-[#0F172A]'
            }`}
          >
            <BarChart2 className="w-3.5 h-3.5 shrink-0" />
            <span>{t('Sales & Profit', 'বিক্রি, খরচ ও লাভ')}</span>
          </button>
          <button
            type="button"
            onClick={() => switchFinanceTab('payments')}
            className={`flex-1 sm:flex-initial min-h-[42px] px-3.5 py-1.5 rounded-lg font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
              activeFinanceTab === 'payments'
                ? 'bg-[#1E293B] text-[#FCFBF8]'
                : 'text-[#334155] hover:text-[#0F172A]'
            }`}
          >
            <CreditCard className="w-3.5 h-3.5 shrink-0" />
            <span>{t('Payments', 'পেমেন্ট যাচাই')}</span>
            {pendingPaymentsCount > 0 && (
              <span
                className={`ml-0.5 px-1.5 py-0.5 rounded-md text-[11px] font-mono tabular-nums font-bold ${
                  activeFinanceTab === 'payments'
                    ? 'bg-[#FCFBF8]/20 text-[#FCFBF8]'
                    : 'bg-[#FEF3C7] text-[#92400E]'
                }`}
              >
                {fmtNum(pendingPaymentsCount)}
              </span>
            )}
          </button>
        </div>
      </div>

      {activeFinanceTab === 'payments' ? (
        <AdminPayments embedded onPaymentUpdated={() => fetchReports(timeframe, true)} />
      ) : (
        <>
          {isReadOnlyReports && (
            <div className="p-3.5 bg-[#FCFBF8] border border-[#DCE0E6] rounded-xl text-xs text-[#334155] flex items-center gap-2.5">
              <ShieldAlert className="w-4 h-4 text-[#475569] shrink-0" />
              <span>
                {t(
                  'Read-only view: you can review financial reports and download CSV, but adding or modifying expenses is restricted.',
                  'রিড-অনলি ভিউ: আপনি ফিন্যান্স রিপোর্ট দেখতে ও সিএসভি ডাউনলোড করতে পারবেন, তবে খরচ যোগ বা পরিবর্তন করার অনুমতি নেই।'
                )}
              </span>
            </div>
          )}

          {/* Timeframe & Actions Bar */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <div className="flex items-center bg-[#FCFBF8] rounded-xl p-1 border border-[#DCE0E6] text-xs overflow-x-auto no-scrollbar">
              {TIMEFRAME_OPTIONS.map((tf) => (
                <button
                  key={tf.id}
                  type="button"
                  onClick={() => setTimeframe(tf.id)}
                  className={`flex-1 sm:flex-initial min-h-[40px] px-3.5 py-1.5 rounded-lg font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                    timeframe === tf.id
                      ? 'bg-[#1E293B] text-[#FCFBF8]'
                      : 'text-[#334155] hover:text-[#0F172A]'
                  }`}
                >
                  {t(tf.labelEn, tf.labelBn)}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              {canCreateExpense && (
                <button
                  type="button"
                  onClick={openCreateExpenseModal}
                  className="flex-1 sm:flex-initial min-h-[44px] px-4 py-2 bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] font-semibold text-xs rounded-xl flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  <span>{t('Add Expense', 'নতুন খরচ যোগ')}</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleExportCSV}
                className="min-h-[44px] px-4 py-2 bg-[#FCFBF8] hover:bg-[#EFECE6] text-[#0F172A] font-semibold text-xs rounded-xl border border-[#C5CBD4] flex items-center justify-center gap-1.5 cursor-pointer transition-colors shrink-0 whitespace-nowrap"
              >
                <Download className="w-4 h-4 text-[#334155]" />
                <span>{t('Export CSV', 'এক্সেল সিএসভি')}</span>
              </button>

              <button
                type="button"
                onClick={() => fetchReports(timeframe, true)}
                aria-label={t('Refresh reports', 'রিপোর্ট রিফ্রেশ করুন')}
                className="min-h-[44px] min-w-[44px] px-3 py-2 bg-[#FCFBF8] hover:bg-[#EFECE6] text-[#0F172A] rounded-xl border border-[#C5CBD4] flex items-center justify-center cursor-pointer transition-colors shrink-0"
              >
                <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          {/* Primary Financial P&L KPI Cards (Mobile-First 1 -> 2 -> 4 Grid) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5 sm:gap-4">
            {/* 1. Sales Revenue */}
            <div className="p-4 sm:p-5 bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] min-w-0">
              <div className="flex items-center justify-between gap-2 text-[#475569] text-xs font-semibold">
                <span className="truncate">
                  {t('Active Sales Revenue', 'সক্রিয় বিক্রি')} ({t(activeTimeframeMeta.labelEn, activeTimeframeMeta.labelBn)})
                </span>
                <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                  <TrendingUp className="w-4 h-4" />
                </div>
              </div>
              <div className="mt-2.5">
                <span className="text-2xl font-bold font-mono tabular-nums text-[#0F172A] block truncate">
                  {fmtMoney(activeSales)}
                </span>
                <div className="text-[11px] text-[#475569] font-medium mt-1.5 flex items-center gap-x-1.5 gap-y-0.5 flex-wrap">
                  <span className="text-emerald-700 font-semibold font-mono tabular-nums">
                    {t('Paid', 'আদায়')}: {fmtMoney(activeCollected)}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className={`font-mono tabular-nums ${activeDue > 0 ? 'text-[#B45309] font-semibold' : ''}`}>
                    {t('Due', 'বকেয়া')}: {fmtMoney(activeDue)}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {fmtNum(activeOrdersCount)} {t('active orders', 'টি সক্রিয় অর্ডার')}
                  </span>
                </div>
                <div className="text-[11px] text-[#64748B] mt-1 flex items-center gap-x-1.5 gap-y-0.5 flex-wrap">
                  <span>
                    {t('Excl. cancelled/refunded', 'বাতিল ও রিফান্ড ব্যতীত')}
                  </span>
                  {(refundedOrdersCount > 0 || cancelledOrdersCount > 0) && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-rose-700 font-medium font-mono tabular-nums">
                        {t('Refunded', 'রিফান্ড')}: {fmtNum(refundedOrdersCount)} ({fmtMoney(refundedAmount)})
                        {cancelledOrdersCount > 0 && (
                          <> · {t('Cancelled', 'বাতিল')}: {fmtNum(cancelledOrdersCount)} ({fmtMoney(cancelledAmount)})</>
                        )}
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* 2. Item Cost (COGS) */}
            <div className="p-4 sm:p-5 bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] min-w-0">
              <div className="flex items-center justify-between gap-2 text-[#475569] text-xs font-semibold">
                <span className="truncate">
                  {t('Item Cost (COGS)', 'পণ্যের ক্রয়খরচ')} ({t(activeTimeframeMeta.labelEn, activeTimeframeMeta.labelBn)})
                </span>
                <div className="w-8 h-8 rounded-xl bg-amber-50 text-amber-800 flex items-center justify-center shrink-0">
                  <Package className="w-4 h-4" />
                </div>
              </div>
              <div className="mt-2.5">
                {!marginAvailable && activeItemCost === 0 ? (
                  <span className="text-lg sm:text-xl font-bold text-amber-800 block">
                    {t('Cost data unavailable', 'ক্রয়খরচের তথ্য নেই')}
                  </span>
                ) : (
                  <span className="text-2xl font-bold font-mono tabular-nums text-amber-900 block truncate">
                    {fmtMoney(activeItemCost)}
                    {!marginAvailable && (
                      <span className="text-xs font-sans font-semibold text-amber-700 ml-1.5">
                        ({t('incomplete', 'অসম্পূর্ণ')})
                      </span>
                    )}
                  </span>
                )}
                {activeItemCost > 0 && (
                  <div className="text-[11px] text-[#475569] font-medium mt-1.5 flex items-center gap-x-1.5 gap-y-0.5 flex-wrap font-mono tabular-nums">
                    <span>{t('Fab', 'কাপড়')}: {fmtMoney(itemCostBreakdown.fabricCost || 0)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{t('Clothes', 'পোশাক')}: {fmtMoney(itemCostBreakdown.clothesCost || 0)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{t('Others', 'অন্যান্য')}: {fmtMoney(itemCostBreakdown.accessoriesCost || 0)}</span>
                  </div>
                )}
                {missingCostItemsCount > 0 && (
                  <button
                    type="button"
                    onClick={() => navigate('/admin/products?tab=fabrics')}
                    className="mt-1.5 text-[11px] font-semibold text-amber-800 hover:underline cursor-pointer block text-left"
                  >
                    {fmtNum(missingCostItemsCount)}{' '}
                    {t('sold item(s) missing cost — Set costs', 'টি বিক্রিত পণ্যের ক্রয়খরচ সেট নেই — সেট করুন')}
                  </button>
                )}
              </div>
            </div>

            {/* 3. Workshop Expenses */}
            <div className="p-4 sm:p-5 bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] min-w-0">
              <div className="flex items-center justify-between gap-2 text-[#475569] text-xs font-semibold">
                <span className="truncate">
                  {t('Workshop Expenses', 'ওয়ার্কশপ খরচ')} ({t(activeTimeframeMeta.labelEn, activeTimeframeMeta.labelBn)})
                </span>
                <div className="w-8 h-8 rounded-xl bg-rose-50 text-rose-700 flex items-center justify-center shrink-0">
                  <TrendingDown className="w-4 h-4" />
                </div>
              </div>
              <div className="mt-2.5">
                <span className="text-2xl font-bold font-mono tabular-nums text-rose-700 block truncate">
                  {fmtMoney(activeExpenses)}
                </span>
                <div className="text-[11px] text-[#475569] font-medium mt-1.5 flex items-center gap-x-1.5 gap-y-0.5 flex-wrap">
                  <span>
                    {fmtNum(expenses.length)} {t('vouchers', 'টি ভাউচার')}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {t('All-time', 'সর্বমোট')}: {fmtMoney(summary.totalExpenses || 0)}
                  </span>
                </div>
              </div>
            </div>

            {/* 4. Net Profit / Loss */}
            <div className="p-4 sm:p-5 bg-[#1E293B] text-[#FCFBF8] rounded-2xl border border-[#334155] min-w-0">
              <div className="flex items-center justify-between gap-2 text-[#CBD5E1] text-xs font-semibold">
                <span className="truncate">
                  {!marginAvailable
                    ? t('Net Profit & Margin', 'নিট লাভ ও মার্জিন')
                    : activeProfit >= 0
                    ? t('Net Profit', 'নিট লাভ')
                    : t('Net Loss', 'নিট লোকসান')}{' '}
                  ({t(activeTimeframeMeta.labelEn, activeTimeframeMeta.labelBn)})
                </span>
                <div className="w-8 h-8 rounded-xl bg-[#FCFBF8] text-[#0F172A] flex items-center justify-center shrink-0">
                  <Wallet className="w-4 h-4" />
                </div>
              </div>
              <div className="mt-2.5">
                {!marginAvailable ? (
                  <>
                    <span className="text-lg sm:text-xl font-bold text-amber-300 block">
                      {t('Margin unavailable', 'মার্জিন অপ্রাপ্য')}
                    </span>
                    <div className="text-[11px] text-[#CBD5E1] font-medium mt-1.5 leading-relaxed">
                      {t(
                        `${fmtNum(missingCostItemsCount)} sold item(s) have no cost price set. Set unit/fabric costs to compute gross profit and net margin.`,
                        `${fmtNum(missingCostItemsCount)}টি বিক্রিত পণ্যের ক্রয়খরচ সেট নেই। লাভ ও মার্জিন দেখতে ক্রয়খরচ সেট করুন।`
                      )}
                    </div>
                  </>
                ) : (
                  <>
                    <span
                      className={`text-2xl font-bold font-mono tabular-nums block truncate ${
                        activeProfit >= 0 ? 'text-emerald-300' : 'text-rose-300'
                      }`}
                    >
                      {activeProfit >= 0 ? '+' : '−'}
                      {fmtMoney(Math.abs(activeProfit))}
                    </span>
                    <div className="text-[11px] text-[#CBD5E1] font-medium mt-1.5 space-y-0.5 font-mono tabular-nums">
                      <div className="flex items-center justify-between gap-2">
                        <span>{t('Gross Profit', 'গ্রস লাভ')}:</span>
                        <span className="font-semibold text-[#FCFBF8]">
                          {activeGrossProfit >= 0 ? '+' : '−'}
                          {fmtMoney(Math.abs(activeGrossProfit))}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span>{t('Margin', 'মার্জিন')}:</span>
                        <span className={activeProfit >= 0 ? 'text-emerald-300 font-semibold' : 'text-rose-300 font-semibold'}>
                          {netMarginPct >= 0 ? '+' : '−'}
                          {fmtNum(Math.abs(netMarginPct))}%
                        </span>
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* 4 Business Divisions P&L + Payment Method Breakdown */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="bg-[#FCFBF8] p-4 sm:p-5 rounded-2xl border border-[#DCE0E6] space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-[#0F172A] flex items-center gap-2">
                  <DollarSign className="w-4 h-4 text-[#334155]" />
                  <span>{t('Profit & Loss by Business Division', '৪টি বিভাগ অনুযায়ী আয়, খরচ ও লাভ')}</span>
                </h2>
                <span className="text-[11px] text-[#475569] font-medium shrink-0">
                  {t(activeTimeframeMeta.labelEn, activeTimeframeMeta.labelBn)}
                </span>
              </div>

              <div className="divide-y divide-[#DCE0E6] border-t border-[#DCE0E6]">
                {divisionBreakdown.map((div: any) => {
                  const DivIcon =
                    div.key === 'custom_own_fabric'
                      ? Scissors
                      : div.key === 'fabric_and_tailoring'
                      ? Layers
                      : div.key === 'accessories'
                      ? Briefcase
                      : Shirt;
                  const divRev = Number(div.revenue) || 0;
                  const divCost = Number(div.itemCost) || 0;
                  const divMissingCost = Number(div.missingCostItemsCount) || 0;
                  const divMarginAvailable =
                    div.marginAvailable !== undefined ? Boolean(div.marginAvailable) : divMissingCost === 0;
                  const divGross =
                    divMarginAvailable && div.grossProfit !== null && div.grossProfit !== undefined
                      ? Number(div.grossProfit)
                      : divRev - divCost;
                  const divMargin = divMarginAvailable && divRev > 0 ? Math.round((divGross / divRev) * 100) : 0;
                  const sharePct = activeSales > 0 ? Math.round((divRev / activeSales) * 100) : 0;

                  return (
                    <div key={div.key} className="py-3 space-y-1.5">
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-8 h-8 rounded-xl bg-[#F6F4EF] border border-[#DCE0E6] text-[#1E293B] flex items-center justify-center shrink-0">
                            <DivIcon className="w-4 h-4" />
                          </span>
                          <div className="min-w-0">
                            <span className="text-xs sm:text-sm font-bold text-[#0F172A] block truncate">
                              {t(div.nameEn, div.nameBn)}
                            </span>
                            <span className="text-[11px] text-[#475569] block">
                              {fmtNum(div.ordersCount)} {t('orders', 'টি অর্ডার')} · {fmtNum(sharePct)}%
                            </span>
                          </div>
                        </div>
                        <span className="text-sm sm:text-base font-bold font-mono tabular-nums text-[#0F172A] shrink-0">
                          {fmtMoney(divRev)}
                        </span>
                      </div>
                      <div className="pl-10 flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums flex-wrap">
                        {!divMarginAvailable ? (
                          <>
                            <span className="text-amber-800 font-sans font-medium">
                              {fmtNum(divMissingCost)} {t('item(s) missing cost', 'টি পণ্যের ক্রয়খরচ নেই')}
                            </span>
                            <span className="text-[#64748B] font-sans font-semibold">
                              {t('Margin unavailable', 'মার্জিন অপ্রাপ্য')}
                            </span>
                          </>
                        ) : (
                          <>
                            <span className="text-[#475569]">
                              {t('Item Cost', 'ক্রয়খরচ')}: <strong className="text-[#334155]">{fmtMoney(divCost)}</strong>
                            </span>
                            <span className={`font-semibold ${divGross >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                              {divGross >= 0 ? t('Gross Profit', 'গ্রস লাভ') : t('Loss', 'লোকসান')}{' '}
                              {divGross >= 0 ? '+' : '−'}
                              {fmtMoney(Math.abs(divGross))} ({fmtNum(divMargin)}%)
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="bg-[#FCFBF8] p-4 sm:p-5 rounded-2xl border border-[#DCE0E6] space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-[#0F172A] flex items-center gap-2">
                  <CreditCard className="w-4 h-4 text-[#334155]" />
                  <span>{t('Collections by Payment Method', 'পেমেন্ট মাধ্যম অনুযায়ী হিসাব')}</span>
                </h2>
                <button
                  type="button"
                  onClick={() => switchFinanceTab('payments')}
                  className="text-xs font-semibold text-[#1E293B] hover:underline cursor-pointer whitespace-nowrap"
                >
                  {t('Verify Payments', 'পেমেন্ট যাচাই')}
                </button>
              </div>

              <div className="divide-y divide-[#DCE0E6] border-t border-[#DCE0E6]">
                {paymentMethodBreakdown.map((m: any) => (
                  <div key={m.key} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <span className="text-xs sm:text-sm font-bold text-[#0F172A] block">
                        {t(m.labelEn, m.labelBn)}
                      </span>
                      <span className="text-[11px] text-[#475569] block">
                        {fmtNum(m.ordersCount)} {t('orders', 'টি অর্ডার')}
                        {m.dueAmount > 0 && (
                          <>
                            {' '}·{' '}
                            <span className="text-[#B45309] font-semibold">
                              {t('Due', 'বকেয়া')}: {fmtMoney(m.dueAmount)}
                            </span>
                          </>
                        )}
                      </span>
                    </div>
                    <div className="text-right font-mono tabular-nums shrink-0">
                      <span className="text-sm sm:text-base font-bold text-[#0F172A] block">
                        {fmtMoney(m.totalAmount || 0)}
                      </span>
                      <span className="text-[11px] text-emerald-700 font-semibold block">
                        {t('Paid', 'আদায়')}: {fmtMoney(m.collectedAmount || 0)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Workshop Expense Ledger */}
          <div className="bg-[#FCFBF8] p-4 sm:p-5 rounded-2xl border border-[#DCE0E6] space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-[#0F172A] flex items-center gap-2">
                  <TrendingDown className="w-4 h-4 text-rose-700" />
                  <span>
                    {t('Expense Ledger', 'খরচের খাতা')} ({fmtNum(filteredExpenses.length)})
                  </span>
                </h2>
                <p className="text-xs text-[#475569] mt-0.5">
                  {t(
                    'Tailor wages, shop rent, utilities, and general overheads for the selected timeframe.',
                    'নির্বাচিত সময়ের কারিগর মজুরি, দোকান ভাড়া, বিদ্যুৎ ও সাধারণ খরচের খাতা।'
                  )}
                </p>
                <p className="text-[11px] text-[#475569] bg-[#F6F4EF] border border-[#DCE0E6] rounded-lg px-2.5 py-1.5 mt-2">
                  {t(
                    'Note: Per-item buying, transport & packaging costs for Fabrics, Clothes, and Others are deducted automatically above via Shop Products. Avoid logging the same item purchase twice here.',
                    'নোট: কাপড়, রেডিমেড পোশাক ও অন্যান্য পণ্যের ক্রয় ও আনুষঙ্গিক খরচ উপরে স্বয়ংক্রিয়ভাবে বাদ দেওয়া হয়। দ্বৈত হিসাব এড়াতে একই পণ্যের ক্রয়খরচ এখানে আবার লিখবেন না।'
                  )}
                </p>
              </div>
              {canCreateExpense && (
                <button
                  type="button"
                  onClick={openCreateExpenseModal}
                  className="min-h-[42px] px-3.5 py-2 bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{t('Record Expense', 'নতুন খরচ')}</span>
                </button>
              )}
            </div>

            {/* Expense Search & Category Filter */}
            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#475569] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={expenseSearch}
                  onChange={(e) => setExpenseSearch(e.target.value)}
                  placeholder={t(
                    'Search expense title, note, or date...',
                    'খরচের বিবরণ, নোট বা তারিখ দিয়ে খুঁজুন...'
                  )}
                  className="w-full min-h-[44px] pl-10 pr-10 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs sm:text-sm text-[#0F172A] placeholder:text-[#64748B] focus:outline-none focus:bg-[#FCFBF8] focus:border-[#1E293B]"
                />
                {expenseSearch && (
                  <button
                    type="button"
                    onClick={() => setExpenseSearch('')}
                    aria-label={t('Clear expense search', 'খরচ সার্চ মুছুন')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] flex items-center justify-center text-[#475569] hover:text-[#0F172A] cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              <select
                aria-label={t('Filter expenses by category', 'খরচের খাত ফিল্টার')}
                value={expenseCategoryFilter}
                onChange={(e) => setExpenseCategoryFilter(e.target.value)}
                className="min-h-[44px] px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs font-semibold text-[#0F172A] focus:outline-none focus:border-[#1E293B]"
              >
                <option value="all">{t('All Categories', 'সব খাত')}</option>
                {Object.entries(EXPENSE_CATEGORIES).map(([k, v]) => (
                  <option key={k} value={k}>
                    {t(v.labelEn, v.labelBn)}
                  </option>
                ))}
              </select>
            </div>

            {filteredExpenses.length === 0 ? (
              <div className="py-8 text-center space-y-2 border-t border-[#DCE0E6]">
                <p className="text-xs text-[#475569]">
                  {expenses.length === 0
                    ? t('No expenses recorded in this timeframe.', 'এই সময়সীমায় কোনো খরচ রেকর্ড করা হয়নি।')
                    : t('No expenses match your filter.', 'আপনার ফিল্টার অনুযায়ী কোনো খরচ পাওয়া যায়নি।')}
                </p>
                {(expenseSearch || expenseCategoryFilter !== 'all') && (
                  <button
                    type="button"
                    onClick={() => {
                      setExpenseSearch('');
                      setExpenseCategoryFilter('all');
                    }}
                    className="min-h-[38px] px-3.5 py-1.5 bg-[#F6F4EF] hover:bg-[#EFECE6] text-[#0F172A] border border-[#C5CBD4] rounded-xl text-xs font-semibold cursor-pointer"
                  >
                    {t('Reset Filter', 'ফিল্টার মুছুন')}
                  </button>
                )}
              </div>
            ) : (
              <>
                {/* Mobile Expense List (< sm) */}
                <div className="sm:hidden divide-y divide-[#DCE0E6] border-t border-[#DCE0E6]">
                  {filteredExpenses.map((ex: any) => {
                    const cat = EXPENSE_CATEGORIES[ex.category] || {
                      labelEn: ex.category,
                      labelBn: ex.category
                    };
                    const confirming = confirmDeleteId === ex.id;

                    return (
                      <div key={ex.id} className="py-3.5 space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <span className="text-sm font-bold text-[#0F172A] block">{ex.title}</span>
                            <span className="text-xs text-[#475569] block mt-0.5">
                              {t(cat.labelEn, cat.labelBn)} · <span className="font-mono">{ex.date}</span>
                            </span>
                          </div>
                          <span className="text-sm font-mono tabular-nums font-bold text-rose-700 shrink-0">
                            -{fmtMoney(ex.amount)}
                          </span>
                        </div>

                        {ex.notes && <p className="text-xs text-[#475569]">{ex.notes}</p>}

                        {(canEditExpense || canDeleteExpense) && (
                          <div className="flex items-center justify-end gap-2 pt-1">
                            {confirming ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="min-h-[40px] px-3 py-1.5 rounded-xl border border-[#C5CBD4] bg-[#FCFBF8] text-xs font-semibold text-[#0F172A] cursor-pointer"
                                >
                                  {t('Cancel', 'বাতিল')}
                                </button>
                                <button
                                  type="button"
                                  disabled={deletingExpenseId === ex.id}
                                  onClick={() => handleDeleteExpense(ex.id)}
                                  className="min-h-[40px] px-3 py-1.5 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                                >
                                  {deletingExpenseId === ex.id
                                    ? t('Deleting...', 'মুছে ফেলা হচ্ছে...')
                                    : t('Confirm Delete', 'নিশ্চিত মুছুন')}
                                </button>
                              </>
                            ) : (
                              <>
                                {canEditExpense && (
                                  <button
                                    type="button"
                                    onClick={() => openEditExpenseModal(ex)}
                                    className="min-h-[40px] px-3 py-1.5 text-xs font-semibold text-[#1E293B] bg-[#F6F4EF] hover:bg-[#EFECE6] border border-[#DCE0E6] rounded-xl inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <Edit3 className="w-3.5 h-3.5" />
                                    <span>{t('Edit', 'এডিট')}</span>
                                  </button>
                                )}
                                {canDeleteExpense && (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(ex.id)}
                                    className="min-h-[40px] px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 rounded-xl inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                    <span>{t('Delete', 'মুছুন')}</span>
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Desktop Expense Table (>= sm) */}
                <div className="hidden sm:block overflow-x-auto border-t border-[#DCE0E6]">
                  <table className="w-full text-left text-xs">
                    <thead className="text-xs text-[#475569] font-semibold border-b border-[#DCE0E6] bg-[#F6F4EF]">
                      <tr>
                        <th className="p-3">{t('Date', 'তারিখ')}</th>
                        <th className="p-3">{t('Description', 'খরচের বিবরণ')}</th>
                        <th className="p-3">{t('Category', 'খাত')}</th>
                        <th className="p-3 text-right">{t('Amount', 'টাকার পরিমাণ')}</th>
                        {(canEditExpense || canDeleteExpense) && (
                          <th className="p-3 text-right">{t('Action', 'অ্যাকশন')}</th>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#DCE0E6] text-[#0F172A]">
                      {filteredExpenses.map((ex: any) => {
                        const cat = EXPENSE_CATEGORIES[ex.category] || {
                          labelEn: ex.category,
                          labelBn: ex.category
                        };
                        const confirming = confirmDeleteId === ex.id;

                        return (
                          <tr key={ex.id} className="hover:bg-[#F6F4EF]">
                            <td className="p-3 font-mono text-[#475569] whitespace-nowrap">{ex.date}</td>
                            <td className="p-3">
                              <span className="font-semibold text-[#0F172A] block">{ex.title}</span>
                              {ex.notes && <span className="text-[11px] text-[#475569]">{ex.notes}</span>}
                            </td>
                            <td className="p-3 text-[#334155] font-medium">
                              {t(cat.labelEn, cat.labelBn)}
                            </td>
                            <td className="p-3 text-right font-mono tabular-nums font-bold text-rose-700 whitespace-nowrap">
                              -{fmtMoney(ex.amount)}
                            </td>
                            {(canEditExpense || canDeleteExpense) && (
                              <td className="p-3 text-right whitespace-nowrap">
                                {confirming ? (
                                  <div className="inline-flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteId(null)}
                                      className="px-2.5 py-1 rounded-lg border border-[#C5CBD4] bg-[#FCFBF8] text-xs font-semibold text-[#0F172A] cursor-pointer"
                                    >
                                      {t('Cancel', 'বাতিল')}
                                    </button>
                                    <button
                                      type="button"
                                      disabled={deletingExpenseId === ex.id}
                                      onClick={() => handleDeleteExpense(ex.id)}
                                      className="px-2.5 py-1 rounded-lg bg-rose-700 hover:bg-rose-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                                    >
                                      {t('Confirm', 'নিশ্চিত')}
                                    </button>
                                  </div>
                                ) : (
                                  <div className="inline-flex items-center gap-1">
                                    {canEditExpense && (
                                      <button
                                        type="button"
                                        onClick={() => openEditExpenseModal(ex)}
                                        className="p-2 text-[#1E293B] hover:bg-[#EFECE6] rounded-lg cursor-pointer inline-flex items-center"
                                        title={t('Edit expense', 'খরচ এডিট করুন')}
                                      >
                                        <Edit3 className="w-4 h-4" />
                                      </button>
                                    )}
                                    {canDeleteExpense && (
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteId(ex.id)}
                                        className="p-2 text-rose-700 hover:bg-rose-50 rounded-lg cursor-pointer inline-flex items-center"
                                        title={t('Delete expense', 'খরচ মুছুন')}
                                      >
                                        <Trash2 className="w-4 h-4" />
                                      </button>
                                    )}
                                  </div>
                                )}
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>

          {/* Mobile-Friendly Charts Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 sm:gap-6">
            {/* Donut Chart + Clean Structured Legend (zero clipped mobile labels) */}
            <div className="bg-[#FCFBF8] p-4 sm:p-5 rounded-2xl border border-[#DCE0E6] space-y-4 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-[#0F172A] flex items-center gap-2">
                  <PieChartIcon className="w-4 h-4 text-[#334155]" />
                  <span>{t('Orders by Stage', 'ধাপ অনুযায়ী অর্ডার অনুপাত')}</span>
                </h2>
                <span className="text-xs font-mono tabular-nums text-[#475569]">
                  {fmtNum(totalStageCount)} {t('total', 'টি মোট')}
                </span>
              </div>

              {ordersByStatus.length === 0 ? (
                <div className="h-56 flex items-center justify-center text-xs text-[#475569]">
                  {t('No orders recorded in this timeframe.', 'এই সময়সীমায় কোনো অর্ডার পাওয়া যায়নি।')}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
                  <div className="h-52 w-full min-w-0 relative">
                    <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                      <PieChart>
                        <Pie
                          data={ordersByStatus}
                          cx="50%"
                          cy="50%"
                          innerRadius={52}
                          outerRadius={78}
                          paddingAngle={2}
                          dataKey="value"
                        >
                          {ordersByStatus.map((_: any, index: number) => (
                            <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                          ))}
                        </Pie>
                        <Tooltip
                          contentStyle={{
                            backgroundColor: '#FCFBF8',
                            borderColor: '#DCE0E6',
                            borderRadius: '12px',
                            color: '#0F172A',
                            fontSize: '12px'
                          }}
                          formatter={(val: any, name: any) => {
                            const meta = getStageMeta(String(name));
                            return [
                              `${fmtNum(val)} ${t('orders', 'টি অর্ডার')}`,
                              isBn ? meta.stageTitleBn : meta.stageTitleEn
                            ];
                          }}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                      <span className="text-xl font-bold font-mono tabular-nums text-[#0F172A]">
                        {fmtNum(totalStageCount)}
                      </span>
                      <span className="text-[11px] text-[#475569]">{t('Orders', 'অর্ডার')}</span>
                    </div>
                  </div>

                  <div className="space-y-2 text-xs">
                    {ordersByStatus.map((item: any, idx: number) => {
                      const meta = getStageMeta(item.name);
                      const pct = totalStageCount > 0 ? Math.round((item.value / totalStageCount) * 100) : 0;
                      return (
                        <div key={item.name} className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-2.5 h-2.5 rounded-xs shrink-0"
                              style={{ backgroundColor: COLORS[idx % COLORS.length] }}
                            />
                            <span className="text-[#0F172A] font-medium truncate">
                              {isBn ? meta.stageTitleBn : meta.stageTitleEn}
                            </span>
                          </div>
                          <span className="font-mono tabular-nums text-[#475569] shrink-0">
                            {fmtNum(item.value)} ({fmtNum(pct)}%)
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Top Garments Bar Chart (with Bangla labels + formatted ticks) */}
            <div className="bg-[#FCFBF8] p-4 sm:p-5 rounded-2xl border border-[#DCE0E6] space-y-4 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-[#0F172A] flex items-center gap-2">
                  <Award className="w-4 h-4 text-[#334155]" />
                  <span>{t('Top Garments Revenue', 'পোশাকভিত্তিক আয়')}</span>
                </h2>
                <span className="text-[11px] text-[#475569]">
                  {t(activeTimeframeMeta.labelEn, activeTimeframeMeta.labelBn)}
                </span>
              </div>

              {chartGarments.length === 0 ? (
                <div className="h-56 flex items-center justify-center text-xs text-[#475569]">
                  {t('No garment sales in this timeframe.', 'এই সময়সীমায় পোশাকভিত্তিক বিক্রির তথ্য নেই।')}
                </div>
              ) : (
                <div className="h-60 w-full min-w-0">
                  <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                    <BarChart
                      data={chartGarments}
                      margin={{ top: 10, right: 10, left: -8, bottom: 24 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#DCE0E6" />
                      <XAxis
                        dataKey="shortName"
                        stroke="#475569"
                        fontSize={10}
                        interval={0}
                        angle={-15}
                        textAnchor="end"
                      />
                      <YAxis
                        stroke="#475569"
                        fontSize={10}
                        tickFormatter={(v) => `৳${fmtNum(v >= 1000 ? `${Math.round(v / 1000)}k` : v)}`}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#FCFBF8',
                          borderColor: '#DCE0E6',
                          borderRadius: '12px',
                          color: '#0F172A',
                          fontSize: '12px'
                        }}
                        labelFormatter={(_label, payload) =>
                          payload?.[0]?.payload?.displayName || _label
                        }
                        formatter={(val: any) => [fmtMoney(Number(val)), t('Revenue', 'মোট আয়')]}
                      />
                      <Bar dataKey="totalRevenue" fill="#1E293B" radius={[6, 6, 0, 0]} maxBarSize={44} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </div>

          {/* Top Customers */}
          <div className="bg-[#FCFBF8] p-4 sm:p-5 rounded-2xl border border-[#DCE0E6] space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-[#0F172A] flex items-center gap-2">
                <Users className="w-4 h-4 text-[#334155]" />
                <span>{t('Top Customers', 'সর্বোচ্চ অর্ডারের গ্রাহক তালিকা')}</span>
              </h2>
              <span className="text-[11px] text-[#475569]">
                {t(activeTimeframeMeta.labelEn, activeTimeframeMeta.labelBn)}
              </span>
            </div>

            {topCustomers.length === 0 ? (
              <p className="text-xs text-[#475569] text-center py-6 border-t border-[#DCE0E6]">
                {t('No customer purchases recorded in this timeframe.', 'এই সময়সীমায় কোনো গ্রাহকের অর্ডার নেই।')}
              </p>
            ) : (
              <>
                {/* Mobile Customer List */}
                <div className="sm:hidden divide-y divide-[#DCE0E6] border-t border-[#DCE0E6]">
                  {topCustomers.map((customer: any, idx: number) => {
                    const telHref = sanitizeTelHref(customer.phone);
                    return (
                      <div key={idx} className="py-3 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-7 h-7 rounded-lg bg-[#1E293B] text-[#FCFBF8] text-xs font-mono font-bold flex items-center justify-center shrink-0">
                            {fmtNum(idx + 1)}
                          </span>
                          <div className="min-w-0">
                            <span className="text-sm font-bold text-[#0F172A] block truncate">
                              {customer.name}
                            </span>
                            <span className="text-xs text-[#475569] font-mono block">
                              {customer.phone} · {fmtNum(customer.ordersCount)} {t('orders', 'টি')}
                            </span>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-sm font-mono tabular-nums font-bold text-emerald-700">
                            {fmtMoney(customer.lifetimeValue || 0)}
                          </span>
                          {telHref && (
                            <a
                              href={telHref}
                              aria-label={t('Call customer', 'গ্রাহককে কল করুন')}
                              className="min-w-[40px] min-h-[40px] rounded-xl bg-[#F6F4EF] border border-[#DCE0E6] text-[#1E293B] flex items-center justify-center"
                            >
                              <Phone className="w-4 h-4" />
                            </a>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Desktop Customer Table */}
                <div className="hidden sm:block overflow-x-auto border-t border-[#DCE0E6]">
                  <table className="w-full text-left text-xs">
                    <thead className="text-xs text-[#475569] font-semibold border-b border-[#DCE0E6] bg-[#F6F4EF]">
                      <tr>
                        <th className="p-3">{t('Rank', 'ক্রম')}</th>
                        <th className="p-3">{t('Customer Name', 'গ্রাহকের নাম')}</th>
                        <th className="p-3">{t('Phone', 'ফোন')}</th>
                        <th className="p-3 text-center">{t('Orders', 'অর্ডার')}</th>
                        <th className="p-3 text-right">{t('Total Spent', 'মোট ক্রয়')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#DCE0E6] text-[#0F172A]">
                      {topCustomers.map((customer: any, idx: number) => {
                        const telHref = sanitizeTelHref(customer.phone);
                        return (
                          <tr key={idx} className="hover:bg-[#F6F4EF]">
                            <td className="p-3 font-mono font-bold text-[#1E293B]">#{fmtNum(idx + 1)}</td>
                            <td className="p-3 font-semibold text-[#0F172A]">{customer.name}</td>
                            <td className="p-3 font-mono text-[#475569]">
                              <div className="flex items-center gap-2">
                                <span>{customer.phone}</span>
                                {telHref && (
                                  <a
                                    href={telHref}
                                    className="font-sans text-[11px] font-semibold text-[#1E293B] hover:underline inline-flex items-center gap-0.5"
                                  >
                                    <Phone className="w-3 h-3" />
                                    <span>{t('Call', 'কল')}</span>
                                  </a>
                                )}
                              </div>
                            </td>
                            <td className="p-3 text-center font-mono tabular-nums font-semibold text-[#0F172A]">
                              {fmtNum(customer.ordersCount)}
                            </td>
                            <td className="p-3 text-right font-mono tabular-nums font-bold text-emerald-700">
                              {fmtMoney(customer.lifetimeValue || 0)}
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

          {/* Add / Edit Expense Modal */}
          {showExpenseModal && (
            <ModalShell
              onClose={() => {
                setShowExpenseModal(false);
                setEditingExpenseId(null);
              }}
              onSubmit={handleSaveExpense}
              maxWidthClass="max-w-lg"
              panelClassName="bg-[#FCFBF8] border-[#DCE0E6] text-[#0F172A]"
              headerClassName="border-[#DCE0E6] bg-[#FCFBF8]"
              footerClassName="border-[#DCE0E6] bg-[#F6F4EF]"
              closeButtonClassName="text-[#475569] hover:text-[#0F172A] hover:bg-[#EFECE6]"
              title={
                <span className="font-serif-title">
                  {editingExpenseId
                    ? t('Edit Expense', 'খরচের হিসাব এডিট করুন')
                    : t('Record Expense', 'নতুন খরচের হিসাব যোগ করুন')}
                </span>
              }
              bodyClassName="p-5 sm:p-6 space-y-3.5 text-xs"
              footer={
                <div className="flex items-center justify-end gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setShowExpenseModal(false);
                      setEditingExpenseId(null);
                    }}
                    className="min-h-[42px] px-4 py-2 rounded-xl border border-[#C5CBD4] bg-[#FCFBF8] hover:bg-[#EFECE6] text-[#0F172A] font-semibold cursor-pointer"
                  >
                    {t('Cancel', 'বাতিল')}
                  </button>
                  <button
                    type="submit"
                    disabled={savingExpense}
                    className="min-h-[42px] px-5 py-2 rounded-xl bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] font-semibold cursor-pointer disabled:opacity-50"
                  >
                    {savingExpense
                      ? t('Saving...', 'সংরক্ষণ হচ্ছে...')
                      : editingExpenseId
                      ? t('Update Expense', 'আপডেট সংরক্ষণ করুন')
                      : t('Save Expense', 'খরচ সংরক্ষণ করুন')}
                  </button>
                </div>
              }
            >
              <div>
                <label className="block font-semibold text-[#0F172A] mb-1">
                  {t('Expense Title *', 'খরচের বিবরণ *')}
                </label>
                <input
                  type="text"
                  required
                  maxLength={160}
                  placeholder={t('e.g., 30 Gaz Cotton Fabric Purchase', 'যেমন: ৩০ গজ কটন কাপড় ক্রয়')}
                  value={expenseForm.title}
                  onChange={(e) => setExpenseForm({ ...expenseForm, title: e.target.value })}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#C5CBD4] bg-[#F6F4EF] text-[#0F172A] focus:outline-none focus:bg-[#FCFBF8] focus:border-[#1E293B]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-[#0F172A] mb-1">
                    {t('Category', 'খরচের খাত')}
                  </label>
                  <select
                    value={expenseForm.category}
                    onChange={(e) => setExpenseForm({ ...expenseForm, category: e.target.value })}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#C5CBD4] bg-[#F6F4EF] text-[#0F172A]"
                  >
                    {Object.entries(EXPENSE_CATEGORIES).map(([k, v]) => (
                      <option key={k} value={k}>
                        {t(v.labelEn, v.labelBn)}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-[#0F172A] mb-1">
                    {t('Amount (BDT) *', 'টাকার পরিমাণ (৳) *')}
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="any"
                    required
                    placeholder="2500"
                    value={expenseForm.amount}
                    onChange={(e) => setExpenseForm({ ...expenseForm, amount: e.target.value })}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#C5CBD4] bg-[#F6F4EF] text-[#0F172A] font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-[#0F172A] mb-1">
                    {t('Date', 'তারিখ')}
                  </label>
                  <input
                    type="date"
                    required
                    value={expenseForm.date}
                    onChange={(e) => setExpenseForm({ ...expenseForm, date: e.target.value })}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#C5CBD4] bg-[#F6F4EF] text-[#0F172A]"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-[#0F172A] mb-1">
                    {t('Notes (Optional)', 'নোট বা ভাউচার নম্বর')}
                  </label>
                  <input
                    type="text"
                    maxLength={400}
                    value={expenseForm.notes}
                    onChange={(e) => setExpenseForm({ ...expenseForm, notes: e.target.value })}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#C5CBD4] bg-[#F6F4EF] text-[#0F172A]"
                  />
                </div>
              </div>
            </ModalShell>
          )}
        </>
      )}
    </div>
  );
};
