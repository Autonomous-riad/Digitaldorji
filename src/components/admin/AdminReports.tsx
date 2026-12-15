import React, { useEffect, useState } from 'react';
import { adminApi } from '../../services/api';
import { useTailor } from '../../context/TailorContext';
import { useRouter } from '../../context/RouterContext';
import { AdminPayments } from './AdminPayments';
import { formatBDT, toBengaliNumerals } from '../../utils/currency';
import { getStageMeta } from '../../utils/orderStageMeta';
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
  Scissors,
  Layers,
  Shirt,
  Wallet,
  CreditCard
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

const COLORS = ['#1E293B', '#0F766E', '#334155', '#B45309', '#BE123C', '#475569'];

const EXPENSE_CATEGORIES: Record<string, { labelEn: string; labelBn: string }> = {
  fabric_purchase: { labelEn: 'Fabric & Material Purchase', labelBn: 'কাপড় ও সুতা ক্রয়' },
  artisan_wages: { labelEn: 'Artisan & Tailor Wages', labelBn: 'কারিগর ও দর্জির মজুরি' },
  shop_rent_utility: { labelEn: 'Shop Rent & Electricity', labelBn: 'দোকান ভাড়া ও বিদ্যুৎ বিল' },
  courier_packaging: { labelEn: 'Courier & Packaging', labelBn: 'কুরিয়ার ও প্যাকেজিং খরচ' },
  marketing_other: { labelEn: 'Marketing & Other', labelBn: 'মার্কেটিং ও অন্যান্য খরচ' }
};

export const AdminReports: React.FC = () => {
  const { lang, t } = useTailor();
  const { currentPath, search: routeSearch } = useRouter();
  const isBn = lang === 'bn';
  const fmtNum = (val: number | string) => (isBn ? toBengaliNumerals(val) : String(val));
  const fmtMoney = (val: number | string | null | undefined) => formatBDT(val, { useBanglaNumerals: isBn });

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
  const [error, setError] = useState('');
  const [timeframe, setTimeframe] = useState<'daily' | 'weekly' | 'monthly' | 'lifetime'>('monthly');

  useEffect(() => {
    setActiveFinanceTab(resolveTab(currentPath, routeSearch));
  }, [currentPath, routeSearch]);

  const [showExpenseModal, setShowExpenseModal] = useState(false);
  const [savingExpense, setSavingExpense] = useState(false);
  const [expenseForm, setExpenseForm] = useState({
    title: '',
    category: 'fabric_purchase',
    amount: '',
    date: new Date().toISOString().split('T')[0],
    notes: ''
  });

  const fetchReports = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await adminApi.getReports();
      setData(res);
    } catch (err: any) {
      setError(err.message || t('Failed to fetch reports data', 'রিপোর্টের তথ্য লোড করা যায়নি'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchReports();
  }, []);

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!expenseForm.title || !expenseForm.amount || Number(expenseForm.amount) <= 0) {
      toast.error(t('Please enter expense title and valid amount', 'খরচের বিবরণ এবং সঠিক টাকার পরিমাণ দিন'));
      return;
    }
    setSavingExpense(true);
    try {
      await adminApi.addExpense({
        title: expenseForm.title,
        category: expenseForm.category,
        amount: Number(expenseForm.amount),
        date: expenseForm.date,
        notes: expenseForm.notes
      });
      setShowExpenseModal(false);
      setExpenseForm({
        title: '',
        category: 'fabric_purchase',
        amount: '',
        date: new Date().toISOString().split('T')[0],
        notes: ''
      });
      toast.success(t('Expense recorded and Net Profit updated', 'খরচ যুক্ত হয়েছে এবং লাভের হিসাব আপডেট হয়েছে'));
      fetchReports();
    } catch (err: any) {
      toast.error(err.message || t('Failed to add expense', 'খরচ সংরক্ষণ করা যায়নি'));
    } finally {
      setSavingExpense(false);
    }
  };

  const handleDeleteExpense = async (id: string) => {
    try {
      await adminApi.deleteExpense(id);
      toast.success(t('Expense record removed', 'খরচের হিসাব মুছে ফেলা হয়েছে'));
      fetchReports();
    } catch (err: any) {
      toast.error(err.message || t('Failed to delete expense', 'খরচ মুছে ফেলা যায়নি'));
    }
  };

  const handleExportCSV = () => {
    if (!data) return;
    const summary = data.summary || {};

    const summaryRows = [
      ['Digital Dorji - Sales, Expenses & Profit Report'],
      ['Generated At', new Date().toLocaleString()],
      ['Total Sales Revenue (BDT)', summary.totalRevenue || 0],
      ['Total Expenses (BDT)', summary.totalExpenses || 0],
      ['Net Profit (BDT)', summary.netProfit || 0],
      ['Monthly Sales (BDT)', summary.monthlyRevenue || 0],
      ['Monthly Expenses (BDT)', summary.monthlyExpenses || 0],
      ['Monthly Net Profit (BDT)', summary.monthlyProfit || 0],
      ['Total Orders', summary.totalOrders || 0],
      [''],
      ['3 Business Divisions Revenue Breakdown'],
      ['Division', 'Orders Count', 'Revenue (BDT)']
    ];

    (data.divisionBreakdown || []).forEach((d: any) => {
      summaryRows.push([d.nameEn, d.ordersCount, d.revenue]);
    });

    summaryRows.push(['']);
    summaryRows.push(['Workshop Expense Ledger']);
    summaryRows.push(['Date', 'Title', 'Category', 'Amount (BDT)', 'Recorded By']);
    (data.expenses || []).forEach((ex: any) => {
      summaryRows.push([ex.date, ex.title, ex.category, ex.amount, ex.recordedBy || 'Admin']);
    });

    summaryRows.push(['']);
    summaryRows.push(['Top Customers (LTV)']);
    summaryRows.push(['Customer Name', 'Phone Number', 'Orders Count', 'Lifetime Value (BDT)']);

    (data.topCustomers || []).forEach((c: any) => {
      summaryRows.push([c.name, c.phone, c.ordersCount, c.lifetimeValue]);
    });

    const csvContent = 'data:text/csv;charset=utf-8,' + summaryRows.map((e) => e.join(',')).join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `digital_dorji_finance_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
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

  if (error) {
    return (
      <div className="p-4 bg-rose-50 border border-rose-200 rounded-2xl text-xs sm:text-sm text-rose-800 flex items-center justify-between gap-3 font-medium">
        <span>{error}</span>
        <button
          type="button"
          onClick={fetchReports}
          className="min-h-[40px] px-4 py-2 bg-rose-700 text-white font-semibold rounded-xl cursor-pointer shrink-0"
        >
          {t('Retry', 'পুনরায় চেষ্টা করুন')}
        </button>
      </div>
    );
  }

  const summary = data?.summary || {};
  const divisionBreakdown = data?.divisionBreakdown || [];
  const expenses = data?.expenses || [];
  const ordersByStatus = data?.ordersByStatus || [];
  const topGarmentsChart = data?.topGarmentsChart || [];
  const topCustomers = data?.topCustomers || [];

  const activeSales =
    timeframe === 'daily'
      ? summary.dailyRevenue || 0
      : timeframe === 'weekly'
      ? summary.weeklyRevenue || 0
      : timeframe === 'monthly'
      ? summary.monthlyRevenue || 0
      : summary.totalRevenue || 0;

  const activeExpenses =
    timeframe === 'daily'
      ? summary.dailyExpenses || 0
      : timeframe === 'weekly'
      ? summary.weeklyExpenses || 0
      : timeframe === 'monthly'
      ? summary.monthlyExpenses || 0
      : summary.totalExpenses || 0;

  const activeProfit = activeSales - activeExpenses;

  return (
    <div className="space-y-5 sm:space-y-6 w-full min-w-0">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold font-serif-title text-[#0F172A] flex items-center gap-2">
            <BarChart2 className="w-5 h-5 text-[#1E293B]" />
            <span>{t('Finance & Reports', 'ফিন্যান্স, রিপোর্ট ও পেমেন্ট যাচাই')}</span>
          </h1>
          <p className="text-xs text-[#475569] mt-1">
            {t(
              'Track sales, workshop expenses, net profit, and verify customer payments.',
              'মোট বিক্রি, খরচ, নিট লাভ এবং বিকাশ/নগদ/সিওডি পেমেন্ট যাচাই এক জায়গা থেকে পরিচালনা করুন।'
            )}
          </p>
        </div>

        <div className="flex items-center bg-[#EFECE6] p-1 rounded-xl border border-[#DCE0E6] text-xs shrink-0 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => setActiveFinanceTab('reports')}
            className={`flex-1 sm:flex-initial min-h-[40px] px-3.5 py-1.5 rounded-lg font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
              activeFinanceTab === 'reports' ? 'bg-[#1E293B] text-[#FCFBF8]' : 'text-[#334155] hover:text-[#0F172A]'
            }`}
          >
            <BarChart2 className="w-3.5 h-3.5" />
            <span>{t('Sales & Profit', 'বিক্রি, খরচ ও লাভ')}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveFinanceTab('payments')}
            className={`flex-1 sm:flex-initial min-h-[40px] px-3.5 py-1.5 rounded-lg font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
              activeFinanceTab === 'payments' ? 'bg-[#1E293B] text-[#FCFBF8]' : 'text-[#334155] hover:text-[#0F172A]'
            }`}
          >
            <CreditCard className="w-3.5 h-3.5" />
            <span>{t('Payments', 'পেমেন্ট যাচাই')}</span>
          </button>
        </div>
      </div>

      {activeFinanceTab === 'payments' ? (
        <AdminPayments embedded />
      ) : (
        <>
          {/* Timeframe & Actions Bar */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <div className="flex items-center bg-[#FCFBF8] rounded-xl p-1 border border-[#DCE0E6] text-xs overflow-x-auto no-scrollbar">
              {[
                { id: 'daily', labelEn: 'Daily', labelBn: 'আজকের' },
                { id: 'weekly', labelEn: 'Weekly', labelBn: 'সাপ্তাহিক' },
                { id: 'monthly', labelEn: 'Monthly', labelBn: 'মাসিক' },
                { id: 'lifetime', labelEn: 'All-Time', labelBn: 'সর্বমোট' },
              ].map((tf) => (
                <button
                  key={tf.id}
                  type="button"
                  onClick={() => setTimeframe(tf.id as any)}
                  className={`flex-1 sm:flex-initial min-h-[38px] px-3.5 py-1.5 rounded-lg font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                    timeframe === tf.id ? 'bg-[#1E293B] text-[#FCFBF8]' : 'text-[#334155] hover:text-[#0F172A]'
                  }`}
                >
                  {t(tf.labelEn, tf.labelBn)}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowExpenseModal(true)}
                className="flex-1 sm:flex-initial min-h-[42px] px-4 py-2 bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] font-semibold text-xs rounded-xl flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>{t('Add Expense', 'নতুন খরচ যোগ করুন')}</span>
              </button>

              <button
                type="button"
                onClick={handleExportCSV}
                className="min-h-[42px] px-4 py-2 bg-[#FCFBF8] hover:bg-[#EFECE6] text-[#0F172A] font-semibold text-xs rounded-xl border border-[#C5CBD4] flex items-center justify-center gap-1.5 cursor-pointer transition-colors shrink-0"
              >
                <Download className="w-4 h-4 text-[#334155]" />
                <span>{t('Export CSV', 'সিএসভি')}</span>
              </button>
            </div>
          </div>

          {/* Primary Financial Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="p-4 sm:p-5 bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6]">
              <div className="flex items-center justify-between text-[#475569] text-xs font-semibold">
                <span>{t('Total Sales (Revenue)', 'মোট বিক্রি (আয়)')}</span>
                <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
                  <TrendingUp className="w-4 h-4" />
                </div>
              </div>
              <div className="mt-3">
                <span className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-[#0F172A]">
                  {fmtMoney(activeSales)}
                </span>
                <span className="block text-xs text-emerald-700 font-semibold mt-1">
                  {t('All-time', 'সর্বমোট')}: {fmtMoney(summary.totalRevenue || 0)} ({fmtNum(summary.totalOrders || 0)}{' '}
                  {t('orders', 'টি অর্ডার')})
                </span>
              </div>
            </div>

            <div className="p-4 sm:p-5 bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6]">
              <div className="flex items-center justify-between text-[#475569] text-xs font-semibold">
                <span>{t('Shop & Workshop Expenses', 'মোট খরচ')}</span>
                <div className="w-8 h-8 rounded-xl bg-rose-50 text-rose-700 flex items-center justify-center">
                  <TrendingDown className="w-4 h-4" />
                </div>
              </div>
              <div className="mt-3">
                <span className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-rose-700">
                  {fmtMoney(activeExpenses)}
                </span>
                <span className="block text-xs text-[#475569] font-medium mt-1">
                  {t('All-time', 'সর্বমোট')}: {fmtMoney(summary.totalExpenses || 0)} ({fmtNum(expenses.length)}{' '}
                  {t('entries', 'টি ভাউচার')})
                </span>
              </div>
            </div>

            <div className="p-4 sm:p-5 bg-[#1E293B] text-[#FCFBF8] rounded-2xl border border-[#334155]">
              <div className="flex items-center justify-between text-[#CBD5E1] text-xs font-semibold">
                <span>{t('Net Profit', 'নিট লাভ (বিক্রি - খরচ)')}</span>
                <div className="w-8 h-8 rounded-xl bg-[#FCFBF8] text-[#0F172A] flex items-center justify-center">
                  <Wallet className="w-4 h-4" />
                </div>
              </div>
              <div className="mt-3">
                <span
                  className={`text-2xl sm:text-3xl font-bold font-mono tabular-nums ${
                    activeProfit >= 0 ? 'text-emerald-300' : 'text-rose-300'
                  }`}
                >
                  {activeProfit >= 0 ? '+' : ''}
                  {fmtMoney(activeProfit)}
                </span>
                <span className="block text-xs text-[#CBD5E1] font-medium mt-1">
                  {t('Lifetime Net Profit', 'সর্বমোট নিট লাভ')}: {fmtMoney(summary.netProfit || 0)}
                </span>
              </div>
            </div>
          </div>

          {/* 3 Business Divisions Breakdown */}
          <div className="bg-[#FCFBF8] p-4 sm:p-5 rounded-2xl border border-[#DCE0E6] space-y-4">
            <h2 className="text-sm font-bold text-[#0F172A] flex items-center gap-2">
              <DollarSign className="w-4 h-4 text-[#334155]" />
              <span>{t('Sales by Business Division', '৩টি ব্যবসায়িক বিভাগ অনুযায়ী বিক্রি')}</span>
            </h2>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
              {divisionBreakdown.map((div: any) => {
                const DivIcon =
                  div.key === 'custom_own_fabric' ? Scissors : div.key === 'fabric_and_tailoring' ? Layers : Shirt;
                return (
                  <div
                    key={div.key}
                    className="p-4 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6] flex items-center justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="w-7 h-7 rounded-lg bg-[#1E293B] text-[#FCFBF8] flex items-center justify-center shrink-0">
                          <DivIcon className="w-3.5 h-3.5" />
                        </span>
                        <span className="text-xs font-bold text-[#0F172A] truncate">
                          {t(div.nameEn, div.nameBn)}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#475569] pl-9">
                        {fmtNum(div.ordersCount)} {t('orders', 'টি অর্ডার')}
                      </p>
                    </div>
                    <span className="text-base font-bold font-mono tabular-nums text-[#0F172A] shrink-0">
                      {fmtMoney(div.revenue || 0)}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Workshop Expense Ledger */}
          <div className="bg-[#FCFBF8] p-4 sm:p-5 rounded-2xl border border-[#DCE0E6] space-y-4">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div>
                <h2 className="text-sm font-bold text-[#0F172A] flex items-center gap-2">
                  <TrendingDown className="w-4 h-4 text-rose-700" />
                  <span>{t('Expense Ledger', 'খরচের খাতা')}</span>
                </h2>
                <p className="text-xs text-[#475569]">
                  {t('Fabric purchases, tailor wages, courier charges, and rent.', 'কাপড় কেনা, কারিগর মজুরি, কুরিয়ার ও দোকান ভাড়ার হিসাব।')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowExpenseModal(true)}
                className="min-h-[40px] px-3.5 py-1.5 bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t('Record Expense', 'নতুন খরচ')}</span>
              </button>
            </div>

            {expenses.length === 0 ? (
              <p className="text-xs text-[#475569] text-center py-6">
                {t('No expenses recorded yet.', 'এখনো কোনো খরচ যোগ করা হয়নি।')}
              </p>
            ) : (
              <>
                {/* Mobile Expense Cards */}
                <div className="sm:hidden space-y-2.5">
                  {expenses.map((ex: any) => {
                    const cat = EXPENSE_CATEGORIES[ex.category] || { labelEn: ex.category, labelBn: ex.category };
                    return (
                      <div key={ex.id} className="p-3.5 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6] space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <span className="text-sm font-bold text-[#0F172A] block">{ex.title}</span>
                            <span className="text-xs text-[#475569] block">
                              {t(cat.labelEn, cat.labelBn)} · <span className="font-mono">{ex.date}</span>
                            </span>
                          </div>
                          <span className="text-sm font-mono tabular-nums font-bold text-rose-700 shrink-0">
                            -{fmtMoney(ex.amount)}
                          </span>
                        </div>
                        {ex.notes && <p className="text-xs text-[#475569]">{ex.notes}</p>}
                        <div className="flex justify-end pt-1">
                          <button
                            type="button"
                            onClick={() => handleDeleteExpense(ex.id)}
                            className="min-h-[36px] px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-50 rounded-lg inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>{t('Delete', 'মুছুন')}</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Desktop Expense Table */}
                <div className="hidden sm:block overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="text-xs text-[#475569] font-semibold border-b border-[#DCE0E6] bg-[#F6F4EF]">
                      <tr>
                        <th className="p-3">{t('Date', 'তারিখ')}</th>
                        <th className="p-3">{t('Description', 'খরচের বিবরণ')}</th>
                        <th className="p-3">{t('Category', 'খাত')}</th>
                        <th className="p-3 text-right">{t('Amount', 'টাকার পরিমাণ')}</th>
                        <th className="p-3 text-right">{t('Action', 'অ্যাকশন')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#DCE0E6] text-[#0F172A]">
                      {expenses.map((ex: any) => {
                        const cat = EXPENSE_CATEGORIES[ex.category] || { labelEn: ex.category, labelBn: ex.category };
                        return (
                          <tr key={ex.id} className="hover:bg-[#F6F4EF]">
                            <td className="p-3 font-mono text-[#475569] whitespace-nowrap">{ex.date}</td>
                            <td className="p-3">
                              <span className="font-semibold text-[#0F172A] block">{ex.title}</span>
                              {ex.notes && <span className="text-[11px] text-[#475569]">{ex.notes}</span>}
                            </td>
                            <td className="p-3 text-[#334155] font-medium">{t(cat.labelEn, cat.labelBn)}</td>
                            <td className="p-3 text-right font-mono tabular-nums font-bold text-rose-700 whitespace-nowrap">
                              -{fmtMoney(ex.amount)}
                            </td>
                            <td className="p-3 text-right">
                              <button
                                type="button"
                                onClick={() => handleDeleteExpense(ex.id)}
                                className="p-2 text-rose-700 hover:bg-rose-50 rounded-lg cursor-pointer inline-flex items-center"
                                title={t('Delete expense', 'খরচ মুছুন')}
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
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

          {/* Charts Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 sm:gap-6">
            <div className="bg-[#FCFBF8] p-4 sm:p-5 rounded-2xl border border-[#DCE0E6] space-y-4 min-w-0">
              <h2 className="text-sm font-bold text-[#0F172A] flex items-center gap-2">
                <PieChartIcon className="w-4 h-4 text-[#334155]" />
                <span>{t('Orders by Stage', 'ধাপ অনুযায়ী অর্ডার অনুপাত')}</span>
              </h2>

              <div className="h-64 w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                  <PieChart>
                    <Pie
                      data={ordersByStatus}
                      cx="50%"
                      cy="50%"
                      outerRadius={80}
                      dataKey="value"
                      label={({ name, percent }) => {
                        const meta = getStageMeta(name);
                        const labelText = isBn ? meta.stageTitleBn : meta.stageTitleEn;
                        return `${labelText} (${fmtNum((percent * 100).toFixed(0))}%)`;
                      }}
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
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="bg-[#FCFBF8] p-4 sm:p-5 rounded-2xl border border-[#DCE0E6] space-y-4 min-w-0">
              <h2 className="text-sm font-bold text-[#0F172A] flex items-center gap-2">
                <Award className="w-4 h-4 text-[#334155]" />
                <span>{t('Top Garments Revenue', 'পোশাকভিত্তিক আয়')}</span>
              </h2>

              <div className="h-64 w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                  <BarChart data={topGarmentsChart} margin={{ top: 10, right: 10, left: -16, bottom: 20 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#DCE0E6" />
                    <XAxis dataKey="garment" stroke="#475569" fontSize={10} angle={-15} textAnchor="end" />
                    <YAxis stroke="#475569" fontSize={11} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#FCFBF8',
                        borderColor: '#DCE0E6',
                        borderRadius: '12px',
                        color: '#0F172A',
                        fontSize: '12px'
                      }}
                      formatter={(val: any) => [fmtMoney(Number(val)), t('Revenue', 'মোট আয়')]}
                    />
                    <Bar dataKey="totalRevenue" fill="#1E293B" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Top Customers */}
          <div className="bg-[#FCFBF8] p-4 sm:p-5 rounded-2xl border border-[#DCE0E6] space-y-4">
            <h2 className="text-sm font-bold text-[#0F172A] flex items-center gap-2">
              <Users className="w-4 h-4 text-[#334155]" />
              <span>{t('Top Customers', 'সর্বোচ্চ অর্ডারের গ্রাহক তালিকা')}</span>
            </h2>

            {/* Mobile Customer Cards */}
            <div className="sm:hidden space-y-2.5">
              {topCustomers.map((customer: any, idx: number) => (
                <div
                  key={idx}
                  className="p-3.5 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6] flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-6 h-6 rounded-lg bg-[#1E293B] text-[#FCFBF8] text-xs font-mono font-bold flex items-center justify-center shrink-0">
                      {fmtNum(idx + 1)}
                    </span>
                    <div className="min-w-0">
                      <span className="text-sm font-bold text-[#0F172A] block truncate">{customer.name}</span>
                      <span className="text-xs text-[#475569] font-mono block">{customer.phone}</span>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="text-sm font-mono tabular-nums font-bold text-emerald-700 block">
                      {fmtMoney(customer.lifetimeValue || 0)}
                    </span>
                    <span className="text-[11px] text-[#475569]">
                      {fmtNum(customer.ordersCount)} {t('orders', 'টি অর্ডার')}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Customer Table */}
            <div className="hidden sm:block overflow-x-auto">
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
                  {topCustomers.map((customer: any, idx: number) => (
                    <tr key={idx} className="hover:bg-[#F6F4EF]">
                      <td className="p-3 font-mono font-bold text-[#1E293B]">#{fmtNum(idx + 1)}</td>
                      <td className="p-3 font-semibold text-[#0F172A]">{customer.name}</td>
                      <td className="p-3 font-mono text-[#475569]">{customer.phone}</td>
                      <td className="p-3 text-center font-mono tabular-nums font-semibold text-[#0F172A]">
                        {fmtNum(customer.ordersCount)}
                      </td>
                      <td className="p-3 text-right font-mono tabular-nums font-bold text-emerald-700">
                        {fmtMoney(customer.lifetimeValue || 0)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Add Expense Modal */}
          {showExpenseModal && (
            <ModalShell
              onClose={() => setShowExpenseModal(false)}
              onSubmit={handleAddExpense}
              maxWidthClass="max-w-lg"
              panelClassName="bg-[#FCFBF8] border-[#DCE0E6] text-[#0F172A]"
              headerClassName="border-[#DCE0E6] bg-[#FCFBF8]"
              footerClassName="border-[#DCE0E6] bg-[#F6F4EF]"
              closeButtonClassName="text-[#475569] hover:text-[#0F172A] hover:bg-[#EFECE6]"
              title={<span className="font-serif-title">{t('Record Expense', 'নতুন খরচের হিসাব যোগ করুন')}</span>}
              bodyClassName="p-5 sm:p-6 space-y-3.5 text-xs"
              footer={
                <div className="flex items-center justify-end gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => setShowExpenseModal(false)}
                    className="min-h-[40px] px-4 py-2 rounded-xl border border-[#C5CBD4] bg-[#FCFBF8] hover:bg-[#EFECE6] text-[#0F172A] font-semibold cursor-pointer"
                  >
                    {t('Cancel', 'বাতিল')}
                  </button>
                  <button
                    type="submit"
                    disabled={savingExpense}
                    className="min-h-[40px] px-5 py-2 rounded-xl bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] font-semibold cursor-pointer disabled:opacity-50"
                  >
                    {savingExpense ? t('Saving...', 'সংরক্ষণ হচ্ছে...') : t('Save Expense', 'খরচ সংরক্ষণ করুন')}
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
