import React, { useEffect, useState } from 'react';
import { adminApi } from '../../services/api';
import { useTailor } from '../../context/TailorContext';
import { useAuth } from '../../context/AuthContext';
import { hasPermission } from '../../utils/permissions';
import { formatBDT } from '../../utils/currency';
import { CreditCard, CheckCircle2, Clock, AlertCircle, Search, RefreshCw } from 'lucide-react';

export const AdminPayments: React.FC<{ embedded?: boolean }> = ({ embedded = false }) => {
  const { lang, t } = useTailor();
  const { user } = useAuth();
  const canVerifyPayment =
    user?.role === 'admin' ||
    hasPermission(user, 'reports', 'edit') ||
    hasPermission(user, 'orders', 'edit');

  const isBn = lang === 'bn';
  const fmtMoney = (val: number | string | null | undefined) => formatBDT(val, { useBanglaNumerals: isBn });

  const [payments, setPayments] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const normalizePayment = (p: any) => ({
    ...p,
    method: p.paymentMethod || p.method || 'cod',
    status: p.paymentStatus || p.status || 'pending',
    trxId: p.transactionId || p.trxId || 'N/A',
    amount: Number(p.amount) || 0,
  });

  const isVerifiedStatus = (status: string) => {
    const s = String(status || '').toLowerCase();
    return s === 'paid' || s === 'cod_collected' || s === 'verified' || s === 'completed';
  };

  const getStatusLabel = (status: string) => {
    const s = String(status || 'pending').toLowerCase();
    if (isVerifiedStatus(s)) return t('Verified', 'অনুমোদিত');
    if (s === 'refunded') return t('Refunded', 'রিফান্ড');
    if (s === 'cod_pending') return t('COD Pending', 'সিওডি বকেয়া');
    return t('Pending', 'অপেক্ষমাণ');
  };

  const fetchPayments = async () => {
    setLoading(true);
    try {
      const res = await adminApi.getPayments();
      setPayments((res.payments || []).map(normalizePayment));
    } catch (err: any) {
      console.error('Failed to load payments:', err);
      setNotice({
        type: 'error',
        message: err.message || t('Failed to load payments', 'পেমেন্ট তালিকা লোড করা যায়নি')
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPayments();
  }, []);

  const handleVerify = async (payment: any) => {
    if (!canVerifyPayment) {
      setNotice({
        type: 'error',
        message: t('You do not have permission to verify payments.', 'পেমেন্ট অনুমোদন করার অনুমতি আপনার নেই।')
      });
      return;
    }
    const targetId = payment.id || payment.orderId;
    setVerifyingId(payment.orderId);
    setNotice(null);
    try {
      await adminApi.verifyPayment(targetId, 'paid', payment.trxId);
      setPayments((prev) =>
        prev.map((p) =>
          p.orderId === payment.orderId ? { ...p, status: 'paid', paymentStatus: 'paid' } : p
        )
      );
      setNotice({
        type: 'success',
        message: t(
          `Payment verified for ${payment.orderNumber}`,
          `${payment.orderNumber}-এর পেমেন্ট সফলভাবে অনুমোদিত হয়েছে`
        )
      });
    } catch (err: any) {
      console.error('Failed to verify payment:', err);
      setNotice({
        type: 'error',
        message: err.message || t('Failed to verify payment', 'পেমেন্ট অনুমোদন করা যায়নি')
      });
    } finally {
      setVerifyingId(null);
    }
  };

  const filtered = payments.filter((p) => {
    const q = search.toLowerCase();
    return (
      p.orderNumber?.toLowerCase().includes(q) ||
      p.customerName?.toLowerCase().includes(q) ||
      p.customerPhone?.toLowerCase().includes(q) ||
      p.trxId?.toLowerCase().includes(q) ||
      p.method?.toLowerCase().includes(q)
    );
  });

  const totalCollected = payments
    .filter((p) => isVerifiedStatus(p.status))
    .reduce((sum, p) => sum + (p.amount || 0), 0);
  const totalPending = payments
    .filter((p) => !isVerifiedStatus(p.status) && String(p.status || '').toLowerCase() !== 'refunded')
    .reduce((sum, p) => sum + (p.amount || 0), 0);

  return (
    <div className="space-y-5">
      {!embedded ? (
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold font-serif-title text-[#0F172A] flex items-center gap-2">
              <CreditCard className="w-5 h-5 text-[#1E293B]" />
              <span>{t('Payments & Verification', 'পেমেন্ট ও লেনদেন যাচাই')}</span>
            </h1>
            <p className="text-xs text-[#475569] mt-1">
              {t(
                'Audit mobile banking, card, and cash-on-delivery payments and verify transactions.',
                'বিকাশ, নগদ, কার্ড ও ক্যাশ অন ডেলিভারি লেনদেন যাচাই ও অনুমোদন করুন।'
              )}
            </p>
          </div>

          <button
            type="button"
            onClick={fetchPayments}
            className="min-h-[42px] px-3.5 py-2 bg-[#FCFBF8] hover:bg-[#EFECE6] text-[#0F172A] rounded-xl border border-[#C5CBD4] cursor-pointer flex items-center gap-1.5 text-xs font-semibold transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{t('Refresh', 'রিফ্রেশ')}</span>
          </button>
        </div>
      ) : (
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <p className="text-xs text-[#475569] font-medium">
            {t(
              'Audit mobile banking, card, and cash-on-delivery payments and verify transactions.',
              'বিকাশ, নগদ, কার্ড ও ক্যাশ অন ডেলিভারি লেনদেন যাচাই ও অনুমোদন করুন।'
            )}
          </p>
          <button
            type="button"
            onClick={fetchPayments}
            className="min-h-[40px] px-3.5 py-1.5 bg-[#FCFBF8] hover:bg-[#EFECE6] text-[#0F172A] rounded-xl border border-[#C5CBD4] cursor-pointer flex items-center gap-1.5 text-xs font-semibold shrink-0 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{t('Refresh', 'রিফ্রেশ')}</span>
          </button>
        </div>
      )}

      {notice && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
            notice.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {notice.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{notice.message}</span>
        </div>
      )}

      {/* Financial Overview Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="p-4 sm:p-5 bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] flex items-center justify-between">
          <div>
            <span className="text-xs text-[#475569] font-semibold">
              {t('Verified Collections', 'অনুমোদিত আদায়')}
            </span>
            <span className="text-2xl font-bold font-mono tabular-nums text-emerald-700 block mt-1">
              {fmtMoney(totalCollected)}
            </span>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-5 h-5" />
          </div>
        </div>

        <div className="p-4 sm:p-5 bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] flex items-center justify-between">
          <div>
            <span className="text-xs text-[#475569] font-semibold">
              {t('Pending Verification / COD', 'অপেক্ষমাণ / সিওডি')}
            </span>
            <span className="text-2xl font-bold font-mono tabular-nums text-[#92400E] block mt-1">
              {fmtMoney(totalPending)}
            </span>
          </div>
          <div className="w-10 h-10 rounded-xl bg-[#FEF3C7] border border-[#FDE68A] text-[#B45309] flex items-center justify-center shrink-0">
            <Clock className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Payments Search + Mobile Cards / Desktop Table */}
      <div className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] overflow-hidden">
        <div className="p-3.5 sm:p-4 border-b border-[#DCE0E6]">
          <div className="relative">
            <Search className="w-4 h-4 text-[#475569] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t(
                'Search by TrxID, order #, customer, method...',
                'ট্রানজেকশন আইডি, অর্ডার নং, গ্রাহক বা মাধ্যম দিয়ে খুঁজুন...'
              )}
              className="w-full min-h-[44px] pl-10 pr-4 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs sm:text-sm text-[#0F172A] placeholder:text-[#64748B] focus:outline-none focus:bg-[#FCFBF8] focus:border-[#1E293B]"
            />
          </div>
        </div>

        {/* Mobile Cards (< sm) */}
        <div className="sm:hidden divide-y divide-[#DCE0E6]">
          {filtered.map((item) => {
            const verified = isVerifiedStatus(item.status);
            const refunded = String(item.status || '').toLowerCase() === 'refunded';
            return (
              <div key={item.id || item.orderId} className="p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <span className="font-mono text-xs font-bold text-[#1E293B] block">{item.orderNumber}</span>
                    <span className="text-sm font-bold text-[#0F172A] block truncate">{item.customerName}</span>
                    <span className="text-xs text-[#475569] font-mono">{item.customerPhone}</span>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="text-base font-bold font-mono tabular-nums text-[#0F172A] block">
                      {fmtMoney(item.amount)}
                    </span>
                    <span
                      className={`inline-block mt-1 px-2 py-0.5 rounded-lg text-[11px] font-semibold border ${
                        verified
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : refunded
                          ? 'bg-rose-50 text-rose-800 border-rose-200'
                          : 'bg-[#FEF3C7] text-[#92400E] border-[#FDE68A]'
                      }`}
                    >
                      {getStatusLabel(item.status)}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#DCE0E6]/70 text-xs">
                  <div className="min-w-0">
                    <span className="font-bold uppercase text-[#0F172A]">{item.method}</span>
                    <span className="text-[#94A3B8] mx-1.5">·</span>
                    <span className="font-mono text-[#475569] truncate">{item.trxId}</span>
                  </div>

                  {!verified && !refunded ? (
                    canVerifyPayment ? (
                      <button
                        type="button"
                        onClick={() => handleVerify(item)}
                        disabled={verifyingId === item.orderId}
                        className="min-h-[40px] px-3.5 py-2 bg-[#1E293B] hover:bg-[#0F172A] disabled:opacity-50 text-[#FCFBF8] rounded-xl text-xs font-semibold cursor-pointer shrink-0 transition-colors"
                      >
                        {verifyingId === item.orderId
                          ? t('Approving...', 'যাচাই হচ্ছে...')
                          : t('Approve', 'অনুমোদন')}
                      </button>
                    ) : (
                      <span className="text-xs text-[#475569]">{t('Pending', 'অপেক্ষমাণ')}</span>
                    )
                  ) : refunded ? (
                    <span className="text-xs text-rose-700 font-semibold">{t('Refunded', 'রিফান্ড')}</span>
                  ) : (
                    <span className="text-xs text-emerald-700 font-semibold">{t('Verified', 'অনুমোদিত')}</span>
                  )}
                </div>
              </div>
            );
          })}
          {!loading && filtered.length === 0 && (
            <div className="p-8 text-center text-xs text-[#475569]">
              {t('No matching payment records found.', 'কোনো পেমেন্ট রেকর্ড পাওয়া যায়নি।')}
            </div>
          )}
        </div>

        {/* Desktop Table (>= sm) */}
        <div className="hidden sm:block overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="text-xs text-[#475569] font-semibold border-b border-[#DCE0E6] bg-[#F6F4EF]">
              <tr>
                <th className="p-3.5">{t('Order', 'অর্ডার')}</th>
                <th className="p-3.5">{t('Customer', 'গ্রাহক')}</th>
                <th className="p-3.5">{t('Method & TrxID', 'মাধ্যম ও ট্রানজেকশন')}</th>
                <th className="p-3.5">{t('Amount', 'টাকা')}</th>
                <th className="p-3.5">{t('Status', 'অবস্থা')}</th>
                <th className="p-3.5 text-right">{t('Action', 'অ্যাকশন')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DCE0E6] text-[#0F172A]">
              {filtered.map((item) => {
                const verified = isVerifiedStatus(item.status);
                const refunded = String(item.status || '').toLowerCase() === 'refunded';
                return (
                  <tr key={item.id || item.orderId} className="hover:bg-[#F6F4EF] transition-colors">
                    <td className="p-3.5 font-mono font-bold text-[#1E293B]">
                      <div>{item.orderNumber}</div>
                      {item.orderType === 'ready_made' && (
                        <span className="text-[11px] font-sans font-medium text-[#475569]">
                          {t('Ready-Made', 'রেডিমেড')}
                        </span>
                      )}
                    </td>
                    <td className="p-3.5">
                      <div className="font-semibold text-[#0F172A]">{item.customerName}</div>
                      <div className="text-[11px] text-[#475569] font-mono">{item.customerPhone}</div>
                    </td>
                    <td className="p-3.5">
                      <span className="font-bold uppercase text-[#0F172A]">{item.method}</span>
                      <div className="text-[11px] font-mono text-[#475569] mt-0.5">{item.trxId}</div>
                    </td>
                    <td className="p-3.5 font-mono tabular-nums font-bold text-[#0F172A]">
                      {fmtMoney(item.amount)}
                    </td>
                    <td className="p-3.5">
                      <span
                        className={`px-2 py-0.5 rounded-lg text-[11px] font-semibold border ${
                          verified
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : refunded
                            ? 'bg-rose-50 text-rose-800 border-rose-200'
                            : 'bg-[#FEF3C7] text-[#92400E] border-[#FDE68A]'
                        }`}
                      >
                        {getStatusLabel(item.status)}
                      </span>
                    </td>
                    <td className="p-3.5 text-right">
                      {!verified && !refunded ? (
                        canVerifyPayment ? (
                          <button
                            type="button"
                            onClick={() => handleVerify(item)}
                            disabled={verifyingId === item.orderId}
                            className="min-h-[36px] px-3 py-1.5 bg-[#1E293B] hover:bg-[#0F172A] disabled:opacity-50 text-[#FCFBF8] rounded-xl text-xs font-semibold cursor-pointer transition-colors"
                          >
                            {verifyingId === item.orderId
                              ? t('Approving...', 'যাচাই হচ্ছে...')
                              : t('Approve Payment', 'অনুমোদন করুন')}
                          </button>
                        ) : (
                          <span className="text-xs text-[#475569]">{t('Pending', 'অপেক্ষমাণ')}</span>
                        )
                      ) : refunded ? (
                        <span className="text-xs text-rose-700 font-semibold">{t('Refunded', 'রিফান্ড')}</span>
                      ) : (
                        <span className="text-xs text-emerald-700 font-semibold">{t('Verified', 'অনুমোদিত')}</span>
                      )}
                    </td>
                  </tr>
                );
              })}
              {!loading && filtered.length === 0 && (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-[#475569]">
                    {t('No matching payment records found.', 'কোনো পেমেন্ট রেকর্ড পাওয়া যায়নি।')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
