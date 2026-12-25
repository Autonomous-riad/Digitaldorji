import React, { useEffect, useState } from 'react';
import { adminApi } from '../../services/api';
import { useTailor } from '../../context/TailorContext';
import { toBengaliNumerals } from '../../utils/currency';
import { toast } from 'sonner';
import {
  History,
  RefreshCw,
  Search,
  UserCheck,
  Clock,
  Layers
} from 'lucide-react';

interface AuditEntry {
  id: string;
  timestamp: string;
  actorId: string;
  actorName: string;
  actorRole: string;
  action: string;
  category: string;
  targetId?: string;
  targetLabel?: string;
  summary: string;
}

const CATEGORIES = [
  { id: 'all', en: 'All Activity', bn: 'সকল কার্যক্রম' },
  { id: 'orders', en: 'Orders', bn: 'অর্ডার' },
  { id: 'payments', en: 'Payments', bn: 'পেমেন্ট' },
  { id: 'settings', en: 'Settings', bn: 'সেটিংস' },
  { id: 'alterations', en: 'Alterations', bn: 'অলটারেশন' },
  { id: 'inquiries', en: 'Inquiries', bn: 'গ্রাহকের বার্তা' },
  { id: 'staff', en: 'Staff', bn: 'টিম ও স্টাফ' }
];

const CATEGORY_BADGE: Record<string, string> = {
  orders: 'bg-sky-50 text-sky-800 border-sky-200',
  payments: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  settings: 'bg-amber-50 text-amber-800 border-amber-200',
  alterations: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  inquiries: 'bg-purple-50 text-purple-800 border-purple-200',
  staff: 'bg-rose-50 text-rose-800 border-rose-200',
  catalog: 'bg-slate-100 text-slate-800 border-slate-200',
  system: 'bg-slate-100 text-slate-700 border-slate-200'
};

export const AdminAuditLogPanel: React.FC = () => {
  const { lang, t } = useTailor();
  const isBn = lang === 'bn';
  const fmtNum = (val: number | string) => (isBn ? toBengaliNumerals(val) : String(val));

  const [logs, setLogs] = useState<AuditEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [category, setCategory] = useState('all');
  const [search, setSearch] = useState('');

  const fetchLogs = async (nextCategory = category, nextSearch = search) => {
    setLoading(true);
    try {
      const res = await adminApi.getAuditLogs({
        category: nextCategory,
        search: nextSearch,
        limit: 120
      });
      setLogs(Array.isArray(res?.logs) ? res.logs : []);
      setTotal(Number(res?.total) || 0);
    } catch (err: any) {
      toast.error(err?.message || t('Failed to load activity log', 'অ্যাক্টিভিটি লগ লোড করা যায়নি'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLogs(category, search);
  }, [category]);

  const formatTime = (iso: string) => {
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return '—';
    return dt.toLocaleString(isBn ? 'bn-BD' : 'en-GB', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  return (
    <div className="space-y-4">
      <div className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm sm:text-base font-bold text-[#0F172A] flex items-center gap-2">
              <History className="w-4 h-4 text-[#1E293B]" />
              <span>{t('Admin & Staff Activity Log', 'অ্যাডমিন ও স্টাফ অ্যাক্টিভিটি লগ')}</span>
            </h2>
            <p className="text-xs text-[#475569] mt-0.5">
              {t(
                `Chronological audit trail of order updates, payment approvals, settings changes, and staff actions (${total} records).`,
                `অর্ডার আপডেট, পেমেন্ট অনুমোদন, সেটিংস পরিবর্তন ও স্টাফ কার্যক্রমের পূর্ণাঙ্গ তালিকা (মোট ${fmtNum(total)}টি রেকর্ড)।`
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={() => fetchLogs(category, search)}
            className="self-start sm:self-auto min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#F6F4EF] hover:bg-[#EFECE6] border border-[#C5CBD4] text-xs font-semibold text-[#0F172A] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{t('Refresh', 'রিফ্রেশ')}</span>
          </button>
        </div>

        {/* Category Filter + Search */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {CATEGORIES.map((cat) => {
              const active = category === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategory(cat.id)}
                  className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                    active
                      ? 'bg-[#1E293B] text-[#FCFBF8]'
                      : 'bg-[#F6F4EF] text-[#334155] hover:bg-[#EFECE6]'
                  }`}
                >
                  {t(cat.en, cat.bn)}
                </button>
              );
            })}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              fetchLogs(category, search);
            }}
            className="relative w-full lg:w-72"
          >
            <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('Search actor, order #, action...', 'ব্যবহারকারী, অর্ডার নং বা কাজ খুঁজুন...')}
              className="w-full min-h-[38px] pl-9 pr-3 py-1.5 rounded-xl bg-[#F6F4EF] border border-[#DCE0E6] text-xs text-[#0F172A] placeholder:text-[#64748B] focus:outline-none focus:border-[#1E293B]"
            />
          </form>
        </div>

        {/* Logs List / Table */}
        {loading && logs.length === 0 ? (
          <div className="py-12 flex flex-col items-center justify-center text-[#475569]">
            <RefreshCw className="w-5 h-5 animate-spin mb-2 text-[#1E293B]" />
            <span className="text-xs">{t('Loading activity log...', 'অ্যাক্টিভিটি লগ লোড হচ্ছে...')}</span>
          </div>
        ) : logs.length === 0 ? (
          <div className="py-12 text-center space-y-2 border border-dashed border-[#DCE0E6] rounded-xl">
            <Layers className="w-6 h-6 text-[#94A3B8] mx-auto" />
            <p className="text-xs font-semibold text-[#334155]">
              {t('No activity recorded yet for this filter.', 'এই ফিল্টারে এখনো কোনো কার্যক্রম রেকর্ড হয়নি।')}
            </p>
            <p className="text-[11px] text-[#64748B]">
              {t(
                'Future settings saves, payment approvals, manual orders, and bulk actions will appear here automatically.',
                'সেটিংস সংরক্ষণ, পেমেন্ট যাচাই, ওয়াক-ইন অর্ডার ও বাল্ক আপডেট স্বয়ংক্রিয়ভাবে এখানে লিপিবদ্ধ হবে।'
              )}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto border border-[#DCE0E6] rounded-xl">
            <table className="w-full text-left text-xs lg:text-[13px]">
              <thead className="bg-[#F6F4EF] text-[#475569] border-b border-[#DCE0E6]">
                <tr>
                  <th className="py-2.5 px-3.5 font-semibold">{t('Time', 'সময়')}</th>
                  <th className="py-2.5 px-3.5 font-semibold">{t('Actor', 'ব্যবহারকারী')}</th>
                  <th className="py-2.5 px-3.5 font-semibold">{t('Category', 'বিভাগ')}</th>
                  <th className="py-2.5 px-3.5 font-semibold">{t('Summary', 'বিবরণ')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DCE0E6] bg-white">
                {logs.map((entry) => (
                  <tr key={entry.id} className="hover:bg-[#FCFBF8]">
                    <td className="py-2.5 px-3.5 whitespace-nowrap text-[#475569] font-mono text-[11.5px]">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3 text-[#94A3B8]" />
                        {formatTime(entry.timestamp)}
                      </span>
                    </td>
                    <td className="py-2.5 px-3.5 whitespace-nowrap">
                      <div className="font-semibold text-[#0F172A] inline-flex items-center gap-1">
                        <UserCheck className="w-3.5 h-3.5 text-[#475569]" />
                        <span>{entry.actorName}</span>
                      </div>
                      <div className="text-[11px] text-[#64748B] capitalize">{entry.actorRole}</div>
                    </td>
                    <td className="py-2.5 px-3.5 whitespace-nowrap">
                      <span
                        className={`inline-flex px-2 py-0.5 rounded-md border text-[11px] font-semibold capitalize ${
                          CATEGORY_BADGE[entry.category] || CATEGORY_BADGE.system
                        }`}
                      >
                        {entry.category}
                      </span>
                    </td>
                    <td className="py-2.5 px-3.5 text-[#0F172A]">
                      <div className="font-medium">{entry.summary}</div>
                      {entry.targetLabel && (
                        <div className="text-[11px] font-mono text-[#64748B] mt-0.5">
                          {entry.targetLabel} · {entry.action}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
