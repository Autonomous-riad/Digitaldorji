import React, { useEffect, useState } from 'react';
import { adminApi, clientErrorAdminApi } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useTailor } from '../../context/TailorContext';
import { toBengaliNumerals } from '../../utils/currency';
import { toast } from 'sonner';
import {
  History,
  RefreshCw,
  Search,
  UserCheck,
  Clock,
  Layers,
  AlertTriangle,
  Trash2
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
  orderNumber?: string;
  before?: Record<string, any> | string | null;
  after?: Record<string, any> | string | null;
  summary: string;
}

const CATEGORIES = [
  { id: 'all', en: 'All Activity', bn: 'সকল কার্যক্রম' },
  { id: 'order', en: 'Orders', bn: 'অর্ডার' },
  { id: 'payment', en: 'Payments', bn: 'পেমেন্ট' },
  { id: 'catalog', en: 'Catalog', bn: 'ক্যাটালগ' },
  { id: 'settings', en: 'Settings', bn: 'সেটিংস' },
  { id: 'alteration', en: 'Alterations', bn: 'অলটারেশন' },
  { id: 'inquiry', en: 'Inquiries', bn: 'গ্রাহকের বার্তা' },
  { id: 'staff', en: 'Staff', bn: 'টিম ও স্টাফ' }
];

const CATEGORY_BADGE: Record<string, string> = {
  order: 'bg-sky-50 text-sky-800 border-sky-200',
  orders: 'bg-sky-50 text-sky-800 border-sky-200',
  payment: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  payments: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  settings: 'bg-amber-50 text-amber-800 border-amber-200',
  alteration: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  alterations: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  inquiry: 'bg-purple-50 text-purple-800 border-purple-200',
  inquiries: 'bg-purple-50 text-purple-800 border-purple-200',
  staff: 'bg-rose-50 text-rose-800 border-rose-200',
  catalog: 'bg-slate-100 text-slate-800 border-slate-200',
  system: 'bg-slate-100 text-slate-700 border-slate-200'
};

function formatAuditValue(val: Record<string, any> | string | null | undefined): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'string') return val;
  const parts: string[] = [];
  for (const [k, v] of Object.entries(val)) {
    if (v === undefined || v === null || v === '') continue;
    parts.push(`${k}: ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`);
  }
  return parts.join(', ');
}

export const AdminAuditLogPanel: React.FC = () => {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const { lang, t } = useTailor();
  const isBn = lang === 'bn';
  const fmtNum = (val: number | string) => (isBn ? toBengaliNumerals(val) : String(val));

  const [logs, setLogs] = useState<AuditEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [category, setCategory] = useState('all');
  const [search, setSearch] = useState('');
  const [clientErrors, setClientErrors] = useState<Array<{
    id: string;
    timestamp: string;
    surface: string;
    page: string;
    error: string;
    userRole: string;
  }>>([]);
  const [loadingErrors, setLoadingErrors] = useState(false);

  const fetchClientErrors = async () => {
    if (!isAdmin) return;
    setLoadingErrors(true);
    try {
      const res = await clientErrorAdminApi.list(50);
      setClientErrors(Array.isArray(res?.errors) ? res.errors : []);
    } catch {
      // non-blocking
    } finally {
      setLoadingErrors(false);
    }
  };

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
    if (isAdmin) {
      fetchClientErrors();
    }
  }, [category, isAdmin]);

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
                `Chronological audit trail of order updates, payment collections/reversals, catalog edits, settings changes, and staff actions (${total} records).`,
                `অর্ডার আপডেট, পেমেন্ট আদায়/রিভার্সাল, ক্যাটালগ পরিবর্তন, সেটিংস ও স্টাফ কার্যক্রমের পূর্ণাঙ্গ তালিকা (মোট ${fmtNum(total)}টি রেকর্ড)।`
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
                'Order transitions, COD collections/reversals, staff assignments, catalog edits, and settings saves will appear here automatically.',
                'অর্ডার ধাপ পরিবর্তন, সিওডি আদায়/রিভার্সাল, স্টাফ নিয়োগ, ক্যাটালগ পরিবর্তন ও সেটিংস সংরক্ষণ স্বয়ংক্রিয়ভাবে এখানে লিপিবদ্ধ হবে।'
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
                  <th className="py-2.5 px-3.5 font-semibold">{t('Summary & Changes', 'বিবরণ ও পরিবর্তন')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DCE0E6] bg-white">
                {logs.map((entry) => {
                  const beforeStr = formatAuditValue(entry.before);
                  const afterStr = formatAuditValue(entry.after);
                  return (
                    <tr key={entry.id} className="hover:bg-[#FCFBF8]">
                      <td className="py-2.5 px-3.5 whitespace-nowrap text-[#475569] font-mono text-[11.5px] align-top">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3 text-[#94A3B8]" />
                          {formatTime(entry.timestamp)}
                        </span>
                      </td>
                      <td className="py-2.5 px-3.5 whitespace-nowrap align-top">
                        <div className="font-semibold text-[#0F172A] inline-flex items-center gap-1">
                          <UserCheck className="w-3.5 h-3.5 text-[#475569]" />
                          <span>{entry.actorName}</span>
                        </div>
                        <div className="text-[11px] text-[#64748B] capitalize">{entry.actorRole}</div>
                      </td>
                      <td className="py-2.5 px-3.5 whitespace-nowrap align-top">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-md border text-[11px] font-semibold capitalize ${
                            CATEGORY_BADGE[entry.category] || CATEGORY_BADGE.system
                          }`}
                        >
                          {entry.category}
                        </span>
                      </td>
                      <td className="py-2.5 px-3.5 text-[#0F172A] align-top space-y-1">
                        <div className="font-medium">{entry.summary}</div>
                        {(entry.orderNumber || entry.targetLabel) && (
                          <div className="text-[11px] font-mono text-[#475569]">
                            {entry.orderNumber ? `${entry.orderNumber}` : entry.targetLabel} · {entry.action}
                          </div>
                        )}
                        {(beforeStr || afterStr) && (
                          <div className="text-[11px] font-mono bg-[#F6F4EF] border border-[#DCE0E6] rounded-lg px-2.5 py-1.5 text-[#334155] break-words">
                            {beforeStr && <span className="text-[#64748B]">{beforeStr}</span>}
                            {beforeStr && afterStr && <span className="mx-1.5 font-bold text-[#0F172A]">→</span>}
                            {afterStr && <span className="font-semibold text-[#0F172A]">{afterStr}</span>}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {isAdmin && (
        <div className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-4 sm:p-5 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#0F172A] flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-700" />
                <span>{t('Client Error Logs', 'ক্লায়েন্ট ত্রুটির লগ')}</span>
                <span className="text-xs font-mono text-[#64748B]">({fmtNum(clientErrors.length)})</span>
              </h3>
              <p className="text-xs text-[#475569]">
                {t('Sanitized browser rendering errors reported by error boundaries.', 'ব্রাউজারের ত্রুটি বা ক্র্যাশ সংক্রান্ত নিরাপদ লগ।')}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={fetchClientErrors}
                className="min-h-[36px] px-3 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F6F4EF] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingErrors ? 'animate-spin' : ''}`} />
                <span>{t('Refresh', 'রিফ্রেশ')}</span>
              </button>
              {clientErrors.length > 0 && (
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await clientErrorAdminApi.clear();
                      setClientErrors([]);
                    } catch {
                      toast.error(t('Could not clear logs', 'লগ মুছে ফেলা যায়নি'));
                    }
                  }}
                  className="min-h-[36px] px-3 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-800 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{t('Clear', 'মুছুন')}</span>
                </button>
              )}
            </div>
          </div>

          {clientErrors.length === 0 ? (
            <p className="text-xs text-[#64748B] py-3">
              {loadingErrors
                ? t('Loading client errors...', 'ত্রুটির লগ লোড হচ্ছে...')
                : t('No client errors recorded.', 'কোনো ক্লায়েন্ট ত্রুটি নথিভুক্ত হয়নি।')}
            </p>
          ) : (
            <div className="divide-y divide-[#E2E8F0] rounded-xl border border-[#E2E8F0] bg-white overflow-hidden">
              {clientErrors.map((item) => (
                <div key={item.id} className="p-3 text-xs space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono font-bold text-[#0F172A] break-all">
                      {item.surface} · {item.page}
                    </span>
                    <span className="text-[11px] text-[#64748B] font-mono shrink-0">
                      {item.userRole} · {formatTime(item.timestamp)}
                    </span>
                  </div>
                  <p className="text-[#334155] break-words [overflow-wrap:anywhere]">{item.error}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
