import React, { useEffect, useMemo, useState } from 'react';
import { adminApi, paymentApi, ADMIN_COUNTS_CHANGED_EVENT } from '../../services/api';
import { useTailor } from '../../context/TailorContext';
import { useAuth } from '../../context/AuthContext';
import { useRouter } from '../../context/RouterContext';
import { canCollectCodAtStage } from '../../utils/orderTransitions';
import { hasPermission } from '../../utils/permissions';
import { formatBDT, safeFormatCount } from '../../utils/currency';
import { ModalShell } from '../common/ModalShell';
import { AdminActionConfirmModal } from './AdminActionConfirmModal';
import { toast } from 'sonner';
import {
  CreditCard,
  CheckCircle2,
  Clock,
  AlertCircle,
  Search,
  RefreshCw,
  Phone,
  Copy,
  Check,
  Edit3,
  RotateCcw,
  X,
  ExternalLink,
  ShieldAlert
} from 'lucide-react';

interface PaymentItem {
  id: string;
  orderId: string;
  orderNumber: string;
  orderType: 'bespoke' | 'ready_made';
  orderStage?: string;
  isCancelled?: boolean;
  customerName: string;
  customerPhone: string;
  amount: number;
  advancePaid: number;
  balanceDue: number;
  payableAmount?: number;
  refundAmount: number;
  isRefunded?: boolean;
  method: string;
  status: string;
  trxId: string;
  paymentNote?: string;
  paymentVerifiedBy?: string;
  createdAt?: string;
}

const isVerifiedStatus = (status: string) => {
  const s = String(status || '').toLowerCase();
  return s === 'paid' || s === 'cod_collected' || s === 'verified' || s === 'completed';
};

const normalizeMethodBucket = (method: string): 'bkash' | 'nagad' | 'card' | 'cod' | 'other' => {
  const m = String(method || '').toLowerCase();
  if (m.includes('bkash')) return 'bkash';
  if (m.includes('nagad')) return 'nagad';
  if (m.includes('card') || m.includes('visa') || m.includes('master') || m.includes('ssl')) return 'card';
  if (m.includes('cod') || m.includes('cash')) return 'cod';
  return 'other';
};

const sanitizeTelHref = (phone: string) => {
  const cleaned = String(phone || '').replace(/[^\d+]/g, '');
  return cleaned ? `tel:${cleaned}` : '';
};

export const AdminPayments: React.FC<{ embedded?: boolean; onPaymentUpdated?: () => void }> = ({
  embedded = false,
  onPaymentUpdated
}) => {
  const { lang, t } = useTailor();
  const { user } = useAuth();
  const { navigate } = useRouter();

  const canVerifyPayment =
    user?.role === 'admin' ||
    hasPermission(user, 'reports', 'edit') ||
    hasPermission(user, 'orders', 'edit');
  const canOpenOrders = user?.role === 'admin' || hasPermission(user, 'orders', 'view');

  const isBn = lang === 'bn';
  const fmtNum = (val: number | string | null | undefined) => safeFormatCount(val, isBn);
  const fmtMoney = (val: number | string | null | undefined) =>
    formatBDT(val, { useBanglaNumerals: isBn });

  const [payments, setPayments] = useState<PaymentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'pending' | 'partial' | 'paid' | 'refunded' | 'cancelled'
  >('all');
  const [methodFilter, setMethodFilter] = useState<'all' | 'bkash' | 'nagad' | 'card' | 'cod'>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | 'bespoke' | 'ready_made'>('all');
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  // Verify / Edit / Partial modal state
  const [editingPayment, setEditingPayment] = useState<PaymentItem | null>(null);
  const [modalStatus, setModalStatus] = useState<string>('paid');
  const [modalPaidAmount, setModalPaidAmount] = useState<string>('');
  const [modalTrxId, setModalTrxId] = useState<string>('');
  const [modalNote, setModalNote] = useState<string>('');
  const [savingModal, setSavingModal] = useState(false);

  // Dedicated Refund modal state (requires amount + reason)
  const [refundTarget, setRefundTarget] = useState<PaymentItem | null>(null);
  const [refundAmountInput, setRefundAmountInput] = useState<string>('');
  const [refundReasonInput, setRefundReasonInput] = useState<string>('');
  const [submittingRefund, setSubmittingRefund] = useState(false);

  // Confirmation modal state for Approve, Reverse, and Manage Save
  const [confirmAction, setConfirmAction] = useState<{
    type: 'approve_full' | 'reverse_payment' | 'save_manage';
    item: PaymentItem;
    amount?: number;
    nextStatus?: string;
  } | null>(null);

  // Manual bKash / Nagad Advance Verification Queue
  const [manualQueue, setManualQueue] = useState<any[]>([]);
  const [manualQueueActionTarget, setManualQueueActionTarget] = useState<{
    mode: 'verify' | 'reject';
    entry: any;
  } | null>(null);
  const [manualRejectReason, setManualRejectReason] = useState('');
  const [processingManualQueue, setProcessingManualQueue] = useState(false);

  const normalizePayment = (p: any): PaymentItem => {
    const amount = Math.max(0, Number(p.amount) || 0);
    const status = String(p.paymentStatus || p.status || 'pending').toLowerCase();
    const isCancelled = Boolean(p.isCancelled);
    const verified = isVerifiedStatus(status);
    const refunded = status === 'refunded';
    const rawAdv = Number(p.advancePaid);
    const advancePaid = refunded
      ? 0
      : verified
      ? amount
      : Number.isFinite(rawAdv) && rawAdv > 0
      ? Math.min(amount, rawAdv)
      : 0;
    const balanceDue =
      refunded || isCancelled || verified ? 0 : Math.max(0, amount - advancePaid);

    const refundRaw = Number(p.refundAmount ?? p.refund_amount ?? 0);
    const refundAmount = Number.isFinite(refundRaw) && refundRaw > 0 ? refundRaw : 0;

    return {
      id: p.id || `pay-${p.orderId}`,
      orderId: p.orderId,
      orderNumber: p.orderNumber || '',
      orderType: p.orderType === 'ready_made' ? 'ready_made' : 'bespoke',
      orderStage: p.orderStage,
      isCancelled,
      isRefunded: Boolean(p.isRefunded || refunded || refundAmount > 0),
      customerName: p.customerName || t('Customer', 'গ্রাহক'),
      customerPhone: p.customerPhone || '',
      amount,
      advancePaid,
      balanceDue,
      refundAmount,
      method: p.paymentMethod || p.method || 'cod',
      status,
      trxId: String(p.transactionId || p.trxId || '').trim(),
      paymentNote: p.paymentNote || '',
      paymentVerifiedBy: p.paymentVerifiedBy || '',
      createdAt: p.createdAt || ''
    };
  };

  const getMethodLabel = (method: string) => {
    const bucket = normalizeMethodBucket(method);
    if (bucket === 'bkash') return t('bKash', 'বিকাশ');
    if (bucket === 'nagad') return t('Nagad', 'নগদ');
    if (bucket === 'card') return t('Card', 'কার্ড');
    if (bucket === 'cod') return t('COD / Cash', 'সিওডি / ক্যাশ');
    return method || t('Other', 'অন্যান্য');
  };

  const getStatusLabel = (item: PaymentItem) => {
    if (item.isCancelled) return t('Order Cancelled', 'অর্ডার বাতিল');
    const s = String(item.status || 'pending').toLowerCase();
    if (isVerifiedStatus(s)) return t('Verified', 'অনুমোদিত');
    if (s === 'refunded') return t('Refunded', 'রিফান্ড');
    if (s === 'advance_verification_pending') return t('Advance Verification Pending', 'অগ্রিম যাচাই বাকি');
    if (item.advancePaid > 0 && item.balanceDue > 0) return t('Partial / Advance', 'আংশিক / অগ্রিম');
    if (s === 'cod_pending') return t('COD Due', 'সিওডি বকেয়া');
    return t('Pending', 'অপেক্ষমাণ');
  };

  const getStatusTone = (item: PaymentItem) => {
    if (item.isCancelled) return 'text-[#64748B]';
    const s = String(item.status || 'pending').toLowerCase();
    if (isVerifiedStatus(s)) return 'text-emerald-700';
    if (s === 'refunded') return 'text-rose-700';
    return 'text-[#B45309]';
  };

  const formatDateShort = (iso?: string) => {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleDateString(isBn ? 'bn-BD' : 'en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric'
    });
  };

  const fetchPayments = async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const [res, queueRes] = await Promise.all([
        adminApi.getPayments(),
        paymentApi.getManualAdvanceQueue().catch(() => ({ queue: [], count: 0, pendingCount: 0 })),
      ]);
      setPayments((res.payments || []).map(normalizePayment));
      setManualQueue(queueRes.queue || []);
    } catch (err: any) {
      setErrorMsg(err.message || t('Failed to load payments', 'পেমেন্ট তালিকা লোড করা যায়নি'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPayments();
    let timer: ReturnType<typeof setTimeout> | null = null;
    const scheduleRefresh = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => fetchPayments(), 250);
    };
    window.addEventListener(ADMIN_COUNTS_CHANGED_EVENT, scheduleRefresh);
    window.addEventListener('digitaldorji:order_updated', scheduleRefresh);
    return () => {
      if (timer) clearTimeout(timer);
      window.removeEventListener(ADMIN_COUNTS_CHANGED_EVENT, scheduleRefresh);
      window.removeEventListener('digitaldorji:order_updated', scheduleRefresh);
    };
  }, []);

  const executeQuickApprove = async (payment: PaymentItem) => {
    if (!canVerifyPayment) {
      toast.error(
        t('You do not have permission to verify payments.', 'পেমেন্ট অনুমোদন করার অনুমতি আপনার নেই।')
      );
      return;
    }
    setVerifyingId(payment.orderId);
    try {
      await adminApi.verifyPayment(payment.id || payment.orderId, 'paid', payment.trxId || undefined, {
        paidAmount: payment.amount
      });
      toast.success(
        t(
          `Payment verified for ${payment.orderNumber}`,
          `${payment.orderNumber}-এর সম্পূর্ণ পেমেন্ট অনুমোদিত হয়েছে`
        )
      );
      setConfirmAction(null);
      await fetchPayments();
      onPaymentUpdated?.();
    } catch (err: any) {
      toast.error(err.message || t('Failed to verify payment', 'পেমেন্ট অনুমোদন করা যায়নি'));
    } finally {
      setVerifyingId(null);
    }
  };

  const executeReversePayment = async (payment: PaymentItem, reason?: string) => {
    if (!canVerifyPayment) return;
    setVerifyingId(payment.orderId);
    try {
      const res = await paymentApi.reversePayment(payment.orderId, reason);
      toast.success(
        t(
          res?.message || `Reversed collection for ${payment.orderNumber}`,
          res?.messageBn || `${payment.orderNumber}-এর পেমেন্ট আদায় রিভার্স করা হয়েছে`
        )
      );
      setConfirmAction(null);
      await fetchPayments();
      onPaymentUpdated?.();
    } catch (err: any) {
      toast.error(err.message || t('Failed to reverse payment collection', 'পেমেন্ট রিভার্স করা যায়নি'));
    } finally {
      setVerifyingId(null);
    }
  };

  const openManageModal = (item: PaymentItem) => {
    setEditingPayment(item);
    const normalized = String(item.status || 'pending').toLowerCase();
    if (normalized === 'paid' || normalized === 'cod_collected' || normalized === 'cod_pending') {
      setModalStatus(normalized === 'cod_collected' ? 'paid' : normalized);
    } else {
      setModalStatus('paid');
    }
    setModalPaidAmount(String(item.advancePaid || 0));
    setModalTrxId(item.trxId || '');
    setModalNote(item.paymentNote || '');
  };

  const openRefundModal = (item: PaymentItem) => {
    setRefundTarget(item);
    setRefundAmountInput(String(item.advancePaid || ''));
    setRefundReasonInput('');
  };

  const handleModalStatusChange = (next: string) => {
    setModalStatus(next);
    if (!editingPayment) return;
    if (next === 'paid' || next === 'cod_collected') {
      setModalPaidAmount(String(editingPayment.amount));
    }
  };

  const handleSavePaymentModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPayment || !canVerifyPayment) return;
    const paidNum =
      modalStatus === 'paid' || modalStatus === 'cod_collected'
        ? editingPayment.amount
        : Math.max(0, Math.min(editingPayment.amount, Number(modalPaidAmount) || 0));
    setConfirmAction({
      type: 'save_manage',
      item: editingPayment,
      amount: paidNum,
      nextStatus: modalStatus,
    });
  };

  const executeSavePaymentModal = async () => {
    if (!editingPayment || !canVerifyPayment) return;
    const paidNum =
      modalStatus === 'paid' || modalStatus === 'cod_collected'
        ? editingPayment.amount
        : Math.max(0, Math.min(editingPayment.amount, Number(modalPaidAmount) || 0));

    setSavingModal(true);
    try {
      await adminApi.verifyPayment(
        editingPayment.id || editingPayment.orderId,
        modalStatus,
        modalTrxId.trim(),
        {
          paidAmount: paidNum,
          note: modalNote.trim()
        }
      );
      toast.success(
        t(
          `Payment updated for ${editingPayment.orderNumber}`,
          `${editingPayment.orderNumber}-এর পেমেন্ট তথ্য আপডেট হয়েছে`
        )
      );
      setConfirmAction(null);
      setEditingPayment(null);
      await fetchPayments();
      onPaymentUpdated?.();
    } catch (err: any) {
      toast.error(err.message || t('Failed to update payment', 'পেমেন্ট আপডেট করা যায়নি'));
    } finally {
      setSavingModal(false);
    }
  };

  const handleConfirmRefund = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refundTarget || !canVerifyPayment) return;
    const amountNum = Number(refundAmountInput);
    const cleanReason = refundReasonInput.trim();
    if (!Number.isFinite(amountNum) || amountNum <= 0 || amountNum > refundTarget.advancePaid + 0.01) {
      toast.error(
        t(
          `Refund amount must be between ৳1 and ${fmtMoney(refundTarget.advancePaid)}.`,
          `রিফান্ডের পরিমাণ ৳১ থেকে ${fmtMoney(refundTarget.advancePaid)}-এর মধ্যে হতে হবে।`
        )
      );
      return;
    }
    if (cleanReason.length < 3) {
      toast.error(
        t('Please enter a refund reason (at least 3 characters).', 'অনুগ্রহ করে কমপক্ষে ৩ অক্ষরের রিফান্ডের কারণ লিখুন।')
      );
      return;
    }
    setSubmittingRefund(true);
    try {
      const res = await paymentApi.refund({
        orderId: refundTarget.orderId,
        amount: amountNum,
        reason: cleanReason,
      });
      toast.success(
        t(
          res?.message || `Refunded ${fmtMoney(amountNum)} for ${refundTarget.orderNumber}`,
          res?.messageBn || `${refundTarget.orderNumber}-এর রিফান্ড সম্পন্ন হয়েছে`
        )
      );
      setRefundTarget(null);
      setRefundAmountInput('');
      setRefundReasonInput('');
      await fetchPayments();
      onPaymentUpdated?.();
    } catch (err: any) {
      toast.error(err?.message || t('Failed to issue refund', 'রিফান্ড সম্পন্ন করা যায়নি'));
    } finally {
      setSubmittingRefund(false);
    }
  };

  const handleCopyTrx = async (id: string, trxId: string) => {
    if (!trxId) return;
    try {
      await navigator.clipboard.writeText(trxId);
      setCopiedId(id);
      toast.success(t('TrxID copied', 'ট্রানজেকশন আইডি কপি হয়েছে'));
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      toast.error(t('Could not copy TrxID', 'কপি করা যায়নি'));
    }
  };

  // Summary metrics (excluding cancelled orders from active collected/due totals)
  const metrics = useMemo(() => {
    const active = payments.filter((p) => !p.isCancelled);
    const totalCollected = active
      .filter((p) => p.status !== 'refunded')
      .reduce((sum, p) => sum + p.advancePaid, 0);
    const totalDue = active
      .filter((p) => !isVerifiedStatus(p.status) && p.status !== 'refunded')
      .reduce((sum, p) => sum + p.balanceDue, 0);
    const pendingCount = active.filter(
      (p) => !isVerifiedStatus(p.status) && p.status !== 'refunded'
    ).length;
    const partialCount = active.filter(
      (p) => !isVerifiedStatus(p.status) && p.status !== 'refunded' && p.advancePaid > 0 && p.balanceDue > 0
    ).length;
    const refundedRecords = payments.filter((p) => p.status === 'refunded' || p.refundAmount > 0);
    const cancelledOnlyRecords = payments.filter(
      (p) => p.isCancelled && p.status !== 'refunded' && !(p.refundAmount > 0)
    );
    const refundedAmount = refundedRecords.reduce(
      (sum, p) => sum + (p.refundAmount > 0 ? p.refundAmount : p.amount),
      0
    );

    return {
      totalCollected,
      totalDue,
      pendingCount,
      partialCount,
      refundedCount: refundedRecords.length,
      cancelledCount: cancelledOnlyRecords.length,
      refundedOrCancelledCount: refundedRecords.length + cancelledOnlyRecords.length,
      refundedAmount
    };
  }, [payments]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return payments.filter((p) => {
      if (statusFilter === 'pending') {
        if (p.isCancelled || isVerifiedStatus(p.status) || p.status === 'refunded') return false;
      } else if (statusFilter === 'partial') {
        if (p.isCancelled || isVerifiedStatus(p.status) || p.status === 'refunded' || p.advancePaid <= 0) {
          return false;
        }
      } else if (statusFilter === 'paid') {
        if (p.isCancelled || !isVerifiedStatus(p.status)) return false;
      } else if (statusFilter === 'refunded') {
        if (p.status !== 'refunded') return false;
      } else if (statusFilter === 'cancelled') {
        if (!p.isCancelled) return false;
      }

      if (methodFilter !== 'all' && normalizeMethodBucket(p.method) !== methodFilter) {
        return false;
      }
      if (typeFilter !== 'all' && p.orderType !== typeFilter) {
        return false;
      }

      if (!q) return true;
      return (
        p.orderNumber.toLowerCase().includes(q) ||
        p.customerName.toLowerCase().includes(q) ||
        p.customerPhone.toLowerCase().includes(q) ||
        p.trxId.toLowerCase().includes(q) ||
        p.method.toLowerCase().includes(q)
      );
    });
  }, [payments, search, statusFilter, methodFilter, typeFilter]);

  const hasActiveFilters =
    Boolean(search.trim()) || statusFilter !== 'all' || methodFilter !== 'all' || typeFilter !== 'all';

  const resetFilters = () => {
    setSearch('');
    setStatusFilter('all');
    setMethodFilter('all');
    setTypeFilter('all');
  };

  const previewModalDue = editingPayment
    ? modalStatus === 'paid' || modalStatus === 'cod_collected' || modalStatus === 'refunded'
      ? 0
      : Math.max(0, editingPayment.amount - Math.max(0, Math.min(editingPayment.amount, Number(modalPaidAmount) || 0)))
    : 0;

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
                'Audit bKash, Nagad, card, and cash-on-delivery payments, advance amounts, and dues.',
                'বিকাশ, নগদ, কার্ড ও ক্যাশ অন ডেলিভারি লেনদেন, অগ্রিম ও বকেয়া যাচাই করুন।'
              )}
            </p>
          </div>

          <button
            type="button"
            onClick={fetchPayments}
            className="min-h-[44px] px-4 py-2 bg-[#FCFBF8] hover:bg-[#EFECE6] text-[#0F172A] rounded-xl border border-[#C5CBD4] cursor-pointer flex items-center gap-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{t('Refresh', 'রিফ্রেশ')}</span>
          </button>
        </div>
      ) : (
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <p className="text-xs text-[#475569] font-medium">
            {t(
              'Verify mobile banking & COD payments, track advance vs balance due, and manage refunds.',
              'বিকাশ, নগদ, কার্ড ও সিওডি পেমেন্ট অনুমোদন, অগ্রিম-বকেয়া এবং রিফান্ড পরিচালনা করুন।'
            )}
          </p>
          <button
            type="button"
            onClick={fetchPayments}
            className="min-h-[40px] px-3.5 py-1.5 bg-[#FCFBF8] hover:bg-[#EFECE6] text-[#0F172A] rounded-xl border border-[#C5CBD4] cursor-pointer flex items-center gap-1.5 text-xs font-semibold shrink-0 transition-colors whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{t('Refresh', 'রিফ্রেশ')}</span>
          </button>
        </div>
      )}

      {!canVerifyPayment && (
        <div className="p-3.5 bg-[#F6F4EF] border border-[#DCE0E6] rounded-xl text-xs text-[#334155] flex items-center gap-2.5">
          <ShieldAlert className="w-4 h-4 text-[#475569] shrink-0" />
          <span>
            {t(
              'Read-only mode: you can view payment records, but only authorized roles can approve or edit payments.',
              'রিড-অনলি মোড: আপনি পেমেন্ট তালিকা দেখতে পারবেন, তবে অনুমোদন বা পরিবর্তনের অনুমতি আপনার নেই।'
            )}
          </span>
        </div>
      )}

      {errorMsg && (
        <div className="p-3.5 rounded-xl border bg-rose-50 border-rose-200 text-rose-800 text-xs font-semibold flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={fetchPayments}
            className="min-h-[36px] px-3 py-1 bg-rose-700 text-white rounded-lg text-xs font-semibold cursor-pointer shrink-0"
          >
            {t('Retry', 'আবার চেষ্টা করুন')}
          </button>
        </div>
      )}

      {/* Manual bKash / Nagad Advance Verification Queue */}
      {manualQueue.filter((q) => q.manualPaymentProof?.status === 'pending_verification').length > 0 && (
        <section className="rounded-2xl border border-amber-300 bg-[#FFFDF7] p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div>
              <h3 className="text-sm font-bold text-[#1E293B]">
                {t('Manual bKash / Nagad Advance Verification Queue', 'ম্যানুয়াল বিকাশ / নগদ অগ্রিম যাচাই তালিকা')}
              </h3>
              <p className="text-xs text-[#475569]">
                {t(
                  'Verify received TrxID in your bKash/Nagad statement before approving. Every verification or rejection is written to the audit log.',
                  'অনুমোদনের আগে আপনার বিকাশ/নগদ স্টেটমেন্টে TrxID মিলিয়ে নিন। প্রতিটি যাচাই বা বাতিল অডিট লগে সংরক্ষিত হয়।'
                )}
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums font-bold text-amber-800">
              {fmtNum(manualQueue.filter((q) => q.manualPaymentProof?.status === 'pending_verification').length)}{' '}
              {t('awaiting review', 'টি যাচাই বাকি')}
            </span>
          </div>

          <div className="space-y-2.5">
            {manualQueue
              .filter((q) => q.manualPaymentProof?.status === 'pending_verification')
              .map((entry) => (
                <div
                  key={entry.orderId}
                  className="rounded-xl border border-[#DCE0E6] bg-white p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold text-[#0F172A]">#{entry.orderNumber}</span>
                      <span className="font-semibold uppercase text-[#2C3A52]">
                        {entry.manualPaymentProof?.provider}
                      </span>
                      <span className="font-mono tabular-nums font-bold text-emerald-700">
                        {fmtMoney(entry.expectedAmount)}
                      </span>
                      <span className="text-[#475569]">
                        ({entry.advanceType === 'advance' ? t('Advance', 'অগ্রিম') : t('Full', 'সম্পূর্ণ')})
                      </span>
                    </div>
                    <p className="text-[#334155]">
                      <strong>TrxID:</strong>{' '}
                      <span className="font-mono font-bold text-[#0F172A]">{entry.manualPaymentProof?.trxId}</span>
                      {' · '}
                      <strong>{t('Sender:', 'প্রেরক:')}</strong>{' '}
                      <span className="font-mono tabular-nums">{entry.manualPaymentProof?.senderPhone}</span>
                      {' · '}
                      <span>{entry.customerName}</span>
                    </p>
                  </div>

                  {canVerifyPayment && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setManualQueueActionTarget({ mode: 'verify', entry })}
                        className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer"
                      >
                        {t('Verify & Confirm', 'যাচাই ও নিশ্চিত করুন')}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setManualRejectReason('');
                          setManualQueueActionTarget({ mode: 'reject', entry });
                        }}
                        className="min-h-[38px] px-3 py-1.5 rounded-lg border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-800 text-xs font-bold cursor-pointer"
                      >
                        {t('Reject', 'প্রত্যাখ্যান')}
                      </button>
                    </div>
                  )}
                </div>
              ))}
          </div>
        </section>
      )}

      {/* Manual Advance Verify / Reject Confirmation Modal */}
      {manualQueueActionTarget && (
        <ModalShell
          onClose={() => !processingManualQueue && setManualQueueActionTarget(null)}
          title={
            manualQueueActionTarget.mode === 'verify'
              ? t('Confirm Manual Advance Verification', 'অগ্রিম পেমেন্ট যাচাই নিশ্চিত করুন')
              : t('Reject Manual Payment Proof', 'পেমেন্ট তথ্য প্রত্যাখ্যান করুন')
          }
          maxWidthClass="max-w-md"
        >
          <div className="space-y-4 text-sm text-[#334155]">
            <div className="rounded-xl bg-[#F6F4EF] border border-[#DCE0E6] p-3 text-xs space-y-1">
              <p>
                <strong>{t('Order:', 'অর্ডার:')}</strong>{' '}
                <span className="font-mono font-bold">#{manualQueueActionTarget.entry.orderNumber}</span>
              </p>
              <p>
                <strong>{t('Amount:', 'পরিমাণ:')}</strong>{' '}
                <span className="font-mono font-bold tabular-nums">
                  {fmtMoney(manualQueueActionTarget.entry.expectedAmount)}
                </span>
              </p>
              <p>
                <strong>TrxID:</strong>{' '}
                <span className="font-mono font-bold">{manualQueueActionTarget.entry.manualPaymentProof?.trxId}</span>
              </p>
            </div>

            {manualQueueActionTarget.mode === 'reject' && (
              <div>
                <label className="block text-xs font-bold text-[#1E293B] mb-1">
                  {t('Rejection Reason *', 'প্রত্যাখ্যানের কারণ *')}
                </label>
                <textarea
                  rows={2}
                  value={manualRejectReason}
                  onChange={(e) => setManualRejectReason(e.target.value)}
                  placeholder={t('e.g. TrxID not found in bKash statement', 'যেমন: বিকাশ স্টেটমেন্টে TrxID পাওয়া যায়নি')}
                  className="w-full px-3 py-2 rounded-xl border border-[#CBD5E1] text-xs"
                />
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={processingManualQueue}
                onClick={() => setManualQueueActionTarget(null)}
                className="min-h-[40px] px-4 rounded-xl border border-[#CBD5E1] text-xs font-semibold cursor-pointer"
              >
                {t('Cancel', 'বাতিল')}
              </button>
              <button
                type="button"
                disabled={processingManualQueue}
                onClick={async () => {
                  const target = manualQueueActionTarget;
                  if (target.mode === 'reject' && manualRejectReason.trim().length < 3) {
                    toast.error(t('Please enter a brief rejection reason.', 'প্রত্যাখ্যানের কারণ লিখুন।'));
                    return;
                  }
                  setProcessingManualQueue(true);
                  try {
                    if (target.mode === 'verify') {
                      const res = await paymentApi.verifyManualAdvance(target.entry.orderId);
                      toast.success(isBn ? res.messageBn : res.message);
                    } else {
                      const res = await paymentApi.rejectManualAdvance(target.entry.orderId, manualRejectReason.trim());
                      toast.success(isBn ? res.messageBn : res.message);
                    }
                    setManualQueueActionTarget(null);
                    await fetchPayments();
                    onPaymentUpdated?.();
                    window.dispatchEvent(new Event(ADMIN_COUNTS_CHANGED_EVENT));
                  } catch (err: any) {
                    toast.error(err?.message || t('Action failed.', 'কাজটি সম্পন্ন করা যায়নি।'));
                  } finally {
                    setProcessingManualQueue(false);
                  }
                }}
                className={`min-h-[40px] px-4 rounded-xl text-white text-xs font-bold cursor-pointer disabled:opacity-55 ${
                  manualQueueActionTarget.mode === 'verify'
                    ? 'bg-emerald-700 hover:bg-emerald-800'
                    : 'bg-rose-700 hover:bg-rose-800'
                }`}
              >
                {processingManualQueue
                  ? t('Processing...', 'অপেক্ষা করুন...')
                  : manualQueueActionTarget.mode === 'verify'
                  ? t('Confirm Verification', 'যাচাই নিশ্চিত করুন')
                  : t('Confirm Rejection', 'প্রত্যাখ্যান নিশ্চিত করুন')}
              </button>
            </div>
          </div>
        </ModalShell>
      )}

      {/* 3 Clickable Financial Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <button
          type="button"
          onClick={() => setStatusFilter(statusFilter === 'paid' ? 'all' : 'paid')}
          className={`text-left p-4 sm:p-5 bg-[#FCFBF8] rounded-2xl border transition-colors cursor-pointer flex items-center justify-between gap-3 ${
            statusFilter === 'paid' ? 'border-[#1E293B] ring-1 ring-[#1E293B]/20' : 'border-[#DCE0E6] hover:border-[#94A3B8]'
          }`}
        >
          <div className="min-w-0">
            <span className="text-xs text-[#475569] font-semibold block">
              {t('Collected (Paid + Advance)', 'মোট আদায় (পরিশোধ + অগ্রিম)')}
            </span>
            {loading && payments.length === 0 ? (
              <span className="mt-2 block h-7 w-28 rounded-lg bg-[#E2E8F0] animate-pulse" aria-hidden="true" />
            ) : (
              <span className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-emerald-700 block mt-1">
                {fmtMoney(metrics.totalCollected)}
              </span>
            )}
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-5 h-5" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter(statusFilter === 'pending' ? 'all' : 'pending')}
          className={`text-left p-4 sm:p-5 bg-[#FCFBF8] rounded-2xl border transition-colors cursor-pointer flex items-center justify-between gap-3 ${
            statusFilter === 'pending' ? 'border-[#1E293B] ring-1 ring-[#1E293B]/20' : 'border-[#DCE0E6] hover:border-[#94A3B8]'
          }`}
        >
          <div className="min-w-0">
            <span className="text-xs text-[#475569] font-semibold block">
              {t('Balance Due / Pending', 'বকেয়া / অপেক্ষমাণ')}
            </span>
            {loading && payments.length === 0 ? (
              <>
                <span className="mt-2 block h-7 w-28 rounded-lg bg-[#E2E8F0] animate-pulse" aria-hidden="true" />
                <span className="mt-1.5 block h-3.5 w-20 rounded bg-[#E2E8F0]/80 animate-pulse" aria-hidden="true" />
              </>
            ) : (
              <>
                <span className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-[#B45309] block mt-1">
                  {fmtMoney(metrics.totalDue)}
                </span>
                <span className="text-[11px] text-[#475569] block mt-0.5">
                  {fmtNum(metrics.pendingCount)} {t('pending', 'টি অপেক্ষমাণ')}
                  {metrics.partialCount > 0 && (
                    <> · {fmtNum(metrics.partialCount)} {t('partial', 'টি আংশিক')}</>
                  )}
                </span>
              </>
            )}
          </div>
          <div className="w-10 h-10 rounded-xl bg-[#FEF3C7] border border-[#FDE68A] text-[#B45309] flex items-center justify-center shrink-0">
            <Clock className="w-5 h-5" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter(statusFilter === 'refunded' ? 'all' : 'refunded')}
          className={`text-left p-4 sm:p-5 bg-[#FCFBF8] rounded-2xl border transition-colors cursor-pointer flex items-center justify-between gap-3 ${
            statusFilter === 'refunded' ? 'border-[#1E293B] ring-1 ring-[#1E293B]/20' : 'border-[#DCE0E6] hover:border-[#94A3B8]'
          }`}
        >
          <div className="min-w-0">
            <span className="text-xs text-[#475569] font-semibold block">
              {t('Refunded / Cancelled', 'রিফান্ড ও বাতিল')}
            </span>
            {loading && payments.length === 0 ? (
              <>
                <span className="mt-2 block h-7 w-24 rounded-lg bg-[#E2E8F0] animate-pulse" aria-hidden="true" />
                <span className="mt-1.5 block h-3.5 w-28 rounded bg-[#E2E8F0]/80 animate-pulse" aria-hidden="true" />
              </>
            ) : (
              <>
                <span className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-[#0F172A] block mt-1">
                  {fmtMoney(metrics.refundedAmount)}
                </span>
                <span className="text-[11px] text-[#475569] block mt-0.5">
                  {fmtNum(metrics.refundedCount)} {t('refunded', 'টি রিফান্ড')} · {fmtNum(metrics.cancelledCount)}{' '}
                  {t('cancelled', 'টি বাতিল')}
                </span>
              </>
            )}
          </div>
          <div className="w-10 h-10 rounded-xl bg-[#F6F4EF] border border-[#DCE0E6] text-[#475569] flex items-center justify-center shrink-0">
            <RotateCcw className="w-5 h-5" />
          </div>
        </button>
      </div>

      {/* Search + Multi-Filter Bar + Mobile Cards / Desktop Table */}
      <div className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] overflow-hidden">
        <div className="p-3.5 sm:p-4 border-b border-[#DCE0E6] space-y-3">
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#475569] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t(
                  'Search by TrxID, order #, customer name or phone...',
                  'ট্রানজেকশন আইডি, অর্ডার নং, গ্রাহকের নাম বা ফোন দিয়ে খুঁজুন...'
                )}
                className="w-full min-h-[44px] pl-10 pr-10 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs sm:text-sm text-[#0F172A] placeholder:text-[#64748B] focus:outline-none focus:bg-[#FCFBF8] focus:border-[#1E293B]"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label={t('Clear search', 'সার্চ মুছুন')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] flex items-center justify-center text-[#475569] hover:text-[#0F172A] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <select
                aria-label={t('Filter by payment method', 'পেমেন্ট মাধ্যম ফিল্টার')}
                value={methodFilter}
                onChange={(e) => setMethodFilter(e.target.value as any)}
                className="flex-1 sm:flex-initial min-h-[44px] px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs font-semibold text-[#0F172A] focus:outline-none focus:border-[#1E293B]"
              >
                <option value="all">{t('All Methods', 'সব মাধ্যম')}</option>
                <option value="bkash">{t('bKash', 'বিকাশ')}</option>
                <option value="nagad">{t('Nagad', 'নগদ')}</option>
                <option value="card">{t('Card', 'কার্ড')}</option>
                <option value="cod">{t('COD / Cash', 'সিওডি / ক্যাশ')}</option>
              </select>

              <select
                aria-label={t('Filter by order type', 'অর্ডারের ধরন ফিল্টার')}
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value as any)}
                className="flex-1 sm:flex-initial min-h-[44px] px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs font-semibold text-[#0F172A] focus:outline-none focus:border-[#1E293B]"
              >
                <option value="all">{t('All Types', 'সব ধরন')}</option>
                <option value="bespoke">{t('Custom Tailoring', 'কাস্টম সেলাই')}</option>
                <option value="ready_made">{t('Ready-Made', 'রেডিমেড')}</option>
              </select>
            </div>
          </div>

          {/* Status Segmented Filter */}
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1 bg-[#F6F4EF] p-1 rounded-xl border border-[#DCE0E6] overflow-x-auto max-w-full">
              {[
                { id: 'all', labelEn: 'All', labelBn: 'সব' },
                { id: 'pending', labelEn: 'Pending', labelBn: 'অপেক্ষমাণ' },
                { id: 'partial', labelEn: 'Advance/Partial', labelBn: 'আংশিক/অগ্রিম' },
                { id: 'paid', labelEn: 'Verified', labelBn: 'অনুমোদিত' },
                { id: 'refunded', labelEn: 'Refunded', labelBn: 'রিফান্ড' },
                { id: 'cancelled', labelEn: 'Cancelled', labelBn: 'বাতিল' }
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id as any)}
                  className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                    statusFilter === tab.id
                      ? 'bg-[#1E293B] text-[#FCFBF8]'
                      : 'text-[#334155] hover:text-[#0F172A]'
                  }`}
                >
                  {t(tab.labelEn, tab.labelBn)}
                </button>
              ))}
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="min-h-[36px] px-3 py-1 text-xs font-semibold text-[#334155] hover:text-[#0F172A] underline underline-offset-2 cursor-pointer whitespace-nowrap"
              >
                {t('Reset Filters', 'ফিল্টার রিসেট')}
              </button>
            )}
          </div>
        </div>

        {/* Mobile Cards (< md) */}
        <div className="md:hidden divide-y divide-[#DCE0E6]">
          {filtered.map((item) => {
            const verified = isVerifiedStatus(item.status);
            const refunded = item.status === 'refunded';
            const telHref = sanitizeTelHref(item.customerPhone);

            return (
              <div key={item.id} className="p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-xs">
                      {canOpenOrders ? (
                        <button
                          type="button"
                          onClick={() =>
                            navigate(`/admin/orders?search=${encodeURIComponent(item.orderNumber)}`)
                          }
                          className="font-mono font-bold text-[#1E293B] hover:underline inline-flex items-center gap-1 cursor-pointer"
                        >
                          <span>{item.orderNumber}</span>
                          <ExternalLink className="w-3 h-3 text-[#64748B]" />
                        </button>
                      ) : (
                        <span className="font-mono font-bold text-[#1E293B]">{item.orderNumber}</span>
                      )}
                      <span className="text-[#94A3B8]">·</span>
                      <span className="text-[#475569]">
                        {item.orderType === 'ready_made'
                          ? t('Ready-Made', 'রেডিমেড')
                          : t('Custom', 'কাস্টম')}
                      </span>
                    </div>
                    <span className="text-sm font-bold text-[#0F172A] block truncate mt-0.5">
                      {item.customerName}
                    </span>
                    <div className="text-xs text-[#475569] flex items-center gap-1.5 flex-wrap">
                      <span className="font-mono">{item.customerPhone || '—'}</span>
                      {item.createdAt && (
                        <>
                          <span className="text-[#94A3B8]">·</span>
                          <span>{formatDateShort(item.createdAt)}</span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <span className="text-base font-bold font-mono tabular-nums text-[#0F172A] block">
                      {fmtMoney(item.amount)}
                    </span>
                    <span className={`text-xs font-semibold block mt-0.5 ${getStatusTone(item)}`}>
                      {getStatusLabel(item)}
                    </span>
                  </div>
                </div>

                {/* Advance vs Due strip (matching 3-number labels across Tracking/Account/Admin) */}
                {!item.isCancelled && !refunded && (() => {
                  const hasSplitAdvance =
                    item.advancePaid === 0 &&
                    normalizeMethodBucket(item.method) !== 'cod' &&
                    typeof item.payableAmount === 'number' &&
                    item.payableAmount > 0 &&
                    item.payableAmount < item.amount;
                  return hasSplitAdvance ? (
                    <div className="space-y-1 px-3 py-2 bg-amber-50 border border-amber-200 rounded-xl text-xs">
                      <div className="flex items-center justify-between gap-2 font-bold text-amber-950">
                        <span>{t('Advance Payable Now', 'এখন প্রদেয় অগ্রিম')}</span>
                        <span className="font-mono tabular-nums">{fmtMoney(item.payableAmount!)}</span>
                      </div>
                      <div className="flex items-center justify-between gap-2 font-semibold text-amber-900">
                        <span>{t('COD Due on Delivery', 'ডেলিভারিতে বাকি (COD)')}</span>
                        <span className="font-mono tabular-nums">
                          {fmtMoney(Math.max(0, item.amount - item.payableAmount!))}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-3 px-3 py-2 bg-[#F6F4EF] rounded-xl text-xs">
                      <div>
                        <span className="text-[#475569]">{t('Paid', 'আদায়')}: </span>
                        <span className="font-mono tabular-nums font-bold text-emerald-700">
                          {fmtMoney(item.advancePaid)}
                        </span>
                      </div>
                      <div>
                        <span className="text-[#475569]">{t('COD Due on Delivery', 'ডেলিভারিতে বাকি (COD)')}: </span>
                        <span
                          className={`font-mono tabular-nums font-bold ${
                            item.balanceDue > 0 ? 'text-[#B45309]' : 'text-[#475569]'
                          }`}
                        >
                          {fmtMoney(item.balanceDue)}
                        </span>
                      </div>
                    </div>
                  );
                })()}

                {/* Method & TrxID row */}
                <div className="flex items-center justify-between gap-2 text-xs text-[#334155]">
                  <div className="min-w-0 truncate">
                    <span className="font-semibold text-[#0F172A]">{getMethodLabel(item.method)}</span>
                    <span className="text-[#94A3B8] mx-1.5">·</span>
                    <span className="font-mono text-[#475569]">
                      {item.trxId || t('No TrxID', 'TrxID দেওয়া হয়নি')}
                    </span>
                  </div>
                  {item.trxId && (
                    <button
                      type="button"
                      onClick={() => handleCopyTrx(item.id, item.trxId)}
                      className="min-h-[36px] px-2.5 py-1 bg-[#F6F4EF] hover:bg-[#EFECE6] text-[#1E293B] rounded-lg border border-[#DCE0E6] inline-flex items-center gap-1 font-semibold cursor-pointer shrink-0"
                    >
                      {copiedId === item.id ? (
                        <Check className="w-3.5 h-3.5 text-emerald-700" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{t('Copy', 'কপি')}</span>
                    </button>
                  )}
                </div>

                {item.paymentNote && (
                  <p className="text-xs text-[#475569]">{item.paymentNote}</p>
                )}

                {/* Action buttons (>= 44px on mobile) */}
                <div className="flex items-center gap-2 pt-1">
                  {telHref && (
                    <a
                      href={telHref}
                      className="min-h-[44px] px-3 py-2 bg-[#F6F4EF] hover:bg-[#EFECE6] text-[#0F172A] rounded-xl border border-[#DCE0E6] text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0"
                    >
                      <Phone className="w-3.5 h-3.5" />
                      <span>{t('Call', 'কল')}</span>
                    </a>
                  )}

                  {canVerifyPayment && !item.isCancelled && !refunded && (
                    <>
                      {!verified &&
                        (canCollectCodAtStage(item.orderStage) ? (
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmAction({ type: 'approve_full', item, amount: item.amount })
                            }
                            disabled={verifyingId === item.orderId}
                            className="flex-1 min-h-[44px] px-3.5 py-2 bg-[#1E293B] hover:bg-[#0F172A] disabled:opacity-50 text-[#FCFBF8] rounded-xl text-xs font-semibold cursor-pointer transition-colors"
                          >
                            {verifyingId === item.orderId
                              ? t('Approving...', 'যাচাই হচ্ছে...')
                              : t('Mark Paid', 'পরিশোধিত')}
                          </button>
                        ) : (
                          <span className="flex-1 min-h-[44px] px-3 py-2 bg-[#EFECE6] text-[#64748B] border border-[#DCE0E6] rounded-xl text-[11px] font-medium inline-flex items-center justify-center text-center">
                            {t('Unlocks at Out for Delivery', 'ডেলিভারির পথে গেলে চালু হবে')}
                          </span>
                        ))}
                      {item.advancePaid > 0 && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmAction({
                                type: 'reverse_payment',
                                item,
                                amount: item.advancePaid,
                              })
                            }
                            disabled={verifyingId === item.orderId}
                            className="min-h-[44px] px-3 py-2 bg-amber-50 hover:bg-amber-100 text-amber-900 rounded-xl border border-amber-200 text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer shrink-0 disabled:opacity-50"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>{t('Reverse', 'রিভার্স')}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openRefundModal(item)}
                            className="min-h-[44px] px-3 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded-xl border border-rose-200 text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer shrink-0"
                          >
                            <span>{t('Refund', 'রিফান্ড')}</span>
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => openManageModal(item)}
                        className="min-h-[44px] px-3.5 py-2 bg-[#FCFBF8] hover:bg-[#EFECE6] text-[#0F172A] rounded-xl border border-[#C5CBD4] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>{t('Edit', 'এডিট')}</span>
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}

          {!loading && filtered.length === 0 && (
            <div className="p-8 text-center space-y-2">
              <p className="text-xs text-[#475569]">
                {t('No matching payment records found.', 'কোনো পেমেন্ট রেকর্ড পাওয়া যায়নি।')}
              </p>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="min-h-[40px] px-4 py-2 bg-[#F6F4EF] hover:bg-[#EFECE6] text-[#0F172A] rounded-xl border border-[#C5CBD4] text-xs font-semibold cursor-pointer"
                >
                  {t('Clear Filters', 'ফিল্টার মুছুন')}
                </button>
              )}
            </div>
          )}
        </div>

        {/* Desktop Table (>= md) */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="text-xs text-[#475569] font-semibold border-b border-[#DCE0E6] bg-[#F6F4EF]">
              <tr>
                <th className="p-3.5">{t('Order & Date', 'অর্ডার ও তারিখ')}</th>
                <th className="p-3.5">{t('Customer', 'গ্রাহক')}</th>
                <th className="p-3.5">{t('Method & TrxID', 'মাধ্যম ও ট্রানজেকশন')}</th>
                <th className="p-3.5 text-right">{t('Total / Paid / Due', 'মোট / আদায় / বকেয়া')}</th>
                <th className="p-3.5">{t('Status', 'অবস্থা')}</th>
                <th className="p-3.5 text-right">{t('Action', 'অ্যাকশন')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DCE0E6] text-[#0F172A]">
              {filtered.map((item) => {
                const verified = isVerifiedStatus(item.status);
                const refunded = item.status === 'refunded';
                const telHref = sanitizeTelHref(item.customerPhone);

                return (
                  <tr key={item.id} className="hover:bg-[#F6F4EF] transition-colors">
                    <td className="p-3.5">
                      {canOpenOrders ? (
                        <button
                          type="button"
                          onClick={() =>
                            navigate(`/admin/orders?search=${encodeURIComponent(item.orderNumber)}`)
                          }
                          className="font-mono font-bold text-[#1E293B] hover:underline inline-flex items-center gap-1 cursor-pointer"
                        >
                          <span>{item.orderNumber}</span>
                          <ExternalLink className="w-3 h-3 text-[#64748B]" />
                        </button>
                      ) : (
                        <div className="font-mono font-bold text-[#1E293B]">{item.orderNumber}</div>
                      )}
                      <div className="text-[11px] text-[#475569] mt-0.5">
                        {item.orderType === 'ready_made'
                          ? t('Ready-Made', 'রেডিমেড')
                          : t('Custom', 'কাস্টম')}
                        {item.createdAt && ` · ${formatDateShort(item.createdAt)}`}
                      </div>
                    </td>
                    <td className="p-3.5">
                      <div className="font-semibold text-[#0F172A]">{item.customerName}</div>
                      <div className="text-[11px] text-[#475569] font-mono flex items-center gap-2 mt-0.5">
                        <span>{item.customerPhone || '—'}</span>
                        {telHref && (
                          <a
                            href={telHref}
                            className="text-[#1E293B] hover:underline font-sans font-semibold inline-flex items-center gap-0.5"
                          >
                            <Phone className="w-3 h-3" />
                            <span>{t('Call', 'কল')}</span>
                          </a>
                        )}
                      </div>
                    </td>
                    <td className="p-3.5">
                      <span className="font-semibold text-[#0F172A]">{getMethodLabel(item.method)}</span>
                      <div className="text-[11px] font-mono text-[#475569] mt-0.5 flex items-center gap-1.5">
                        <span className="truncate max-w-[160px]">
                          {item.trxId || t('Not provided', 'দেওয়া হয়নি')}
                        </span>
                        {item.trxId && (
                          <button
                            type="button"
                            onClick={() => handleCopyTrx(item.id, item.trxId)}
                            title={t('Copy TrxID', 'TrxID কপি করুন')}
                            className="p-1 text-[#475569] hover:text-[#0F172A] cursor-pointer"
                          >
                            {copiedId === item.id ? (
                              <Check className="w-3.5 h-3.5 text-emerald-700" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        )}
                      </div>
                    </td>
                    <td className="p-3.5 text-right font-mono tabular-nums">
                      <div className="font-bold text-[#0F172A]">{fmtMoney(item.amount)}</div>
                      {!item.isCancelled && !refunded && (() => {
                        const hasSplitAdvance =
                          item.advancePaid === 0 &&
                          normalizeMethodBucket(item.method) !== 'cod' &&
                          typeof item.payableAmount === 'number' &&
                          item.payableAmount > 0 &&
                          item.payableAmount < item.amount;
                        return hasSplitAdvance ? (
                          <div className="text-[11px] mt-0.5 space-y-0.5 font-sans">
                            <div className="text-amber-900 font-bold">
                              {t('Advance Payable Now', 'এখন প্রদেয় অগ্রিম')}: <span className="font-mono">{fmtMoney(item.payableAmount!)}</span>
                            </div>
                            <div className="text-[#475569] font-semibold">
                              {t('COD Due on Delivery', 'ডেলিভারিতে বাকি (COD)')}: <span className="font-mono">{fmtMoney(Math.max(0, item.amount - item.payableAmount!))}</span>
                            </div>
                          </div>
                        ) : (
                          <div className="text-[11px] mt-0.5">
                            <span className="text-emerald-700 font-semibold">
                              {t('Paid', 'আদায়')}: {fmtMoney(item.advancePaid)}
                            </span>
                            {item.balanceDue > 0 && (
                              <span className="text-[#B45309] font-semibold">
                                {' '}· {t('COD Due', 'বাকি COD')}: {fmtMoney(item.balanceDue)}
                              </span>
                            )}
                          </div>
                        );
                      })()}
                    </td>
                    <td className="p-3.5">
                      <span className={`font-semibold ${getStatusTone(item)}`}>
                        {getStatusLabel(item)}
                      </span>
                      {item.paymentNote && (
                        <div className="text-[11px] text-[#475569] truncate max-w-[150px] mt-0.5">
                          {item.paymentNote}
                        </div>
                      )}
                    </td>
                    <td className="p-3.5 text-right">
                      {canVerifyPayment && !item.isCancelled && !refunded ? (
                        <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                          {!verified &&
                            (canCollectCodAtStage(item.orderStage) ? (
                              <button
                                type="button"
                                onClick={() =>
                                  setConfirmAction({ type: 'approve_full', item, amount: item.amount })
                                }
                                disabled={verifyingId === item.orderId}
                                className="min-h-[36px] px-3 py-1.5 bg-[#1E293B] hover:bg-[#0F172A] disabled:opacity-50 text-[#FCFBF8] rounded-xl text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap"
                              >
                                {verifyingId === item.orderId
                                  ? t('Approving...', 'যাচাই হচ্ছে...')
                                  : t('Mark Paid', 'পরিশোধিত')}
                              </button>
                            ) : (
                              <span className="min-h-[36px] px-2.5 py-1.5 bg-[#EFECE6] text-[#64748B] border border-[#DCE0E6] rounded-xl text-[11px] font-medium inline-flex items-center whitespace-nowrap">
                                {t('Pre-delivery', 'ডেলিভারি-পূর্ব')}
                              </span>
                            ))}
                          {item.advancePaid > 0 && (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  setConfirmAction({
                                    type: 'reverse_payment',
                                    item,
                                    amount: item.advancePaid,
                                  })
                                }
                                disabled={verifyingId === item.orderId}
                                className="min-h-[36px] px-2.5 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-900 rounded-xl border border-amber-200 text-xs font-semibold cursor-pointer inline-flex items-center gap-1 whitespace-nowrap disabled:opacity-50"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                <span>{t('Reverse collection', 'আদায় রিভার্স')}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => openRefundModal(item)}
                                className="min-h-[36px] px-2.5 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded-xl border border-rose-200 text-xs font-semibold cursor-pointer whitespace-nowrap"
                              >
                                {t('Refund', 'রিফান্ড')}
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => openManageModal(item)}
                            className="min-h-[36px] px-3 py-1.5 bg-[#FCFBF8] hover:bg-[#EFECE6] text-[#0F172A] rounded-xl border border-[#C5CBD4] text-xs font-semibold cursor-pointer inline-flex items-center gap-1 whitespace-nowrap"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>{t('Manage', 'এডিট')}</span>
                          </button>
                        </div>
                      ) : (
                        <span className="text-xs text-[#64748B]">—</span>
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

      {/* Payment Verification / Advance / TrxID / Refund Modal */}
      {editingPayment && (
        <ModalShell
          onClose={() => setEditingPayment(null)}
          onSubmit={handleSavePaymentModal}
          maxWidthClass="max-w-lg"
          panelClassName="bg-[#FCFBF8] border-[#DCE0E6] text-[#0F172A]"
          headerClassName="border-[#DCE0E6] bg-[#FCFBF8]"
          footerClassName="border-[#DCE0E6] bg-[#F6F4EF]"
          closeButtonClassName="text-[#475569] hover:text-[#0F172A] hover:bg-[#EFECE6]"
          title={
            <span className="font-serif-title">
              {t('Manage Payment', 'পেমেন্ট যাচাই ও হালনাগাদ')} · {editingPayment.orderNumber}
            </span>
          }
          bodyClassName="p-5 sm:p-6 space-y-4 text-xs"
          footer={
            <div className="flex items-center justify-end gap-2 text-xs">
              <button
                type="button"
                onClick={() => setEditingPayment(null)}
                className="min-h-[42px] px-4 py-2 rounded-xl border border-[#C5CBD4] bg-[#FCFBF8] hover:bg-[#EFECE6] text-[#0F172A] font-semibold cursor-pointer"
              >
                {t('Cancel', 'বাতিল')}
              </button>
              <button
                type="submit"
                disabled={savingModal}
                className="min-h-[42px] px-5 py-2 rounded-xl bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] font-semibold cursor-pointer disabled:opacity-50"
              >
                {savingModal
                  ? t('Saving...', 'সংরক্ষণ হচ্ছে...')
                  : t('Save Payment Status', 'পেমেন্ট সংরক্ষণ করুন')}
              </button>
            </div>
          }
        >
          <div className="p-3.5 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6] flex items-center justify-between gap-3">
            <div>
              <div className="font-bold text-sm text-[#0F172A]">{editingPayment.customerName}</div>
              <div className="text-[#475569] mt-0.5">
                {getMethodLabel(editingPayment.method)} · <span className="font-mono">{editingPayment.customerPhone}</span>
              </div>
            </div>
            <div className="text-right font-mono tabular-nums">
              <div className="text-[11px] text-[#475569]">{t('Order Total', 'মোট বিল')}</div>
              <div className="text-base font-bold text-[#0F172A]">{fmtMoney(editingPayment.amount)}</div>
            </div>
          </div>

          <div>
            <label className="block font-semibold text-[#0F172A] mb-1">
              {t('Payment Status', 'পেমেন্টের অবস্থা')}
            </label>
            <select
              value={modalStatus}
              onChange={(e) => handleModalStatusChange(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#C5CBD4] bg-[#F6F4EF] text-[#0F172A] font-semibold"
            >
              <option value="paid">{t('Verified / Fully Paid', 'অনুমোদিত (সম্পূর্ণ পরিশোধ)')}</option>
              <option value="pending">{t('Pending / Partial Advance', 'অপেক্ষমাণ / আংশিক অগ্রিম')}</option>
              <option value="cod_pending">{t('COD Pending', 'সিওডি বকেয়া')}</option>
            </select>
          </div>

          {(modalStatus === 'pending' || modalStatus === 'cod_pending') && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-[#0F172A] mb-1">
                  {t('Advance / Paid Amount (BDT)', 'অগ্রিম / আদায়কৃত টাকা (৳)')}
                </label>
                <input
                  type="number"
                  min="0"
                  max={editingPayment.amount}
                  value={modalPaidAmount}
                  onChange={(e) => setModalPaidAmount(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#C5CBD4] bg-[#F6F4EF] text-[#0F172A] font-mono"
                />
              </div>
              <div className="p-3 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6] flex flex-col justify-center">
                <span className="text-[11px] text-[#475569]">{t('Remaining Balance Due', 'অবশিষ্ট বকেয়া')}</span>
                <span className="text-base font-mono tabular-nums font-bold text-[#B45309] mt-0.5">
                  {fmtMoney(previewModalDue)}
                </span>
              </div>
            </div>
          )}

          <div>
            <label className="block font-semibold text-[#0F172A] mb-1">
              {t('Transaction ID (bKash / Nagad / Bank)', 'ট্রানজেকশন আইডি (বিকাশ / নগদ / ব্যাংক)')}
            </label>
            <input
              type="text"
              placeholder={t('e.g., BKH8921X4A', 'যেমন: BKH8921X4A')}
              value={modalTrxId}
              onChange={(e) => setModalTrxId(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#C5CBD4] bg-[#F6F4EF] text-[#0F172A] font-mono focus:outline-none focus:bg-[#FCFBF8] focus:border-[#1E293B]"
            />
          </div>

          <div>
            <label className="block font-semibold text-[#0F172A] mb-1">
              {t('Verification / Refund Note (Optional)', 'যাচাই বা রিফান্ড নোট (ঐচ্ছিক)')}
            </label>
            <input
              type="text"
              placeholder={t('e.g., Confirmed via bKash SMS', 'যেমন: বিকাশ এসএমএস দেখে নিশ্চিত করা হয়েছে')}
              value={modalNote}
              onChange={(e) => setModalNote(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#C5CBD4] bg-[#F6F4EF] text-[#0F172A] focus:outline-none focus:bg-[#FCFBF8] focus:border-[#1E293B]"
            />
          </div>
        </ModalShell>
      )}

      {/* Dedicated Refund Modal (Amount + Reason Required) */}
      {refundTarget && (
        <ModalShell
          onClose={() => !submittingRefund && setRefundTarget(null)}
          onSubmit={handleConfirmRefund}
          maxWidthClass="max-w-md"
          panelClassName="bg-[#FCFBF8] border-[#DCE0E6] text-[#0F172A]"
          headerClassName="border-[#DCE0E6] bg-[#FCFBF8]"
          footerClassName="border-[#DCE0E6] bg-[#F6F4EF]"
          title={
            <span className="text-rose-700 font-serif-title">
              {t(`Issue Refund · ${refundTarget.orderNumber}`, `রিফান্ড · ${refundTarget.orderNumber}`)}
            </span>
          }
          bodyClassName="p-5 space-y-4 text-xs"
          footer={
            <div className="flex items-center justify-end gap-2 text-xs">
              <button
                type="button"
                disabled={submittingRefund}
                onClick={() => setRefundTarget(null)}
                className="min-h-[42px] px-4 py-2 rounded-xl border border-[#C5CBD4] bg-[#FCFBF8] hover:bg-[#EFECE6] text-[#0F172A] font-semibold cursor-pointer disabled:opacity-50"
              >
                {t('Cancel', 'বাতিল')}
              </button>
              <button
                type="submit"
                disabled={
                  submittingRefund ||
                  !(Number(refundAmountInput) > 0) ||
                  refundReasonInput.trim().length < 3
                }
                className="min-h-[42px] px-4 py-2 rounded-xl bg-rose-700 hover:bg-rose-800 text-white font-bold cursor-pointer disabled:opacity-50"
              >
                {submittingRefund
                  ? t('Processing...', 'প্রক্রিয়াকরণ হচ্ছে...')
                  : t('Confirm Refund', 'রিফান্ড নিশ্চিত করুন')}
              </button>
            </div>
          }
        >
          <div className="p-3 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6] flex items-center justify-between">
            <span className="font-semibold text-[#334155]">
              {t('Paid / Max Refundable', 'পরিশোধিত (সর্বোচ্চ রিফান্ড)')}
            </span>
            <span className="font-mono tabular-nums font-bold text-emerald-700">
              {fmtMoney(refundTarget.advancePaid)}
            </span>
          </div>
          <div>
            <label className="block font-semibold text-[#0F172A] mb-1">
              {t('Refund Amount (BDT) *', 'রিফান্ডের পরিমাণ (টাকা) *')}
            </label>
            <input
              type="number"
              required
              min={1}
              max={refundTarget.advancePaid}
              value={refundAmountInput}
              onChange={(e) => setRefundAmountInput(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#C5CBD4] bg-[#F6F4EF] font-mono font-bold text-[#0F172A]"
            />
          </div>
          <div>
            <label className="block font-semibold text-[#0F172A] mb-1">
              {t('Reason for Refund *', 'রিফান্ডের কারণ *')}
            </label>
            <textarea
              required
              rows={3}
              value={refundReasonInput}
              onChange={(e) => setRefundReasonInput(e.target.value)}
              placeholder={t(
                'Enter required reason (at least 3 characters)...',
                'রিফান্ডের কারণ লিখুন (কমপক্ষে ৩ অক্ষর)...'
              )}
              className="w-full p-2.5 rounded-xl border border-[#C5CBD4] bg-[#F6F4EF] text-[#0F172A]"
            />
          </div>
        </ModalShell>
      )}

      {/* Confirmation Modal for Mark Paid, Reverse Collection, and Manage Save */}
      <AdminActionConfirmModal
        open={Boolean(confirmAction)}
        loading={
          savingModal ||
          Boolean(confirmAction && verifyingId === confirmAction.item.orderId)
        }
        orderNumber={confirmAction?.item?.orderNumber}
        tone={confirmAction?.type === 'reverse_payment' ? 'warning' : 'primary'}
        title={
          confirmAction?.type === 'approve_full'
            ? t('Confirm Mark Payment as Paid', 'পেমেন্ট পরিশোধিত নিশ্চিত করুন')
            : confirmAction?.type === 'reverse_payment'
            ? t('Reverse Payment Collection', 'পেমেন্ট আদায় রিভার্স করুন')
            : t('Confirm Payment Update', 'পেমেন্ট পরিবর্তন নিশ্চিত করুন')
        }
        highlightLabel={
          confirmAction?.type === 'approve_full'
            ? `${t('Mark Paid in Full', 'সম্পূর্ণ পরিশোধিত')}: ${fmtMoney(confirmAction.amount || 0)}`
            : confirmAction?.type === 'reverse_payment'
            ? `${t('Reverse Collected Amount', 'রিভার্সের পরিমাণ')}: ${fmtMoney(confirmAction.amount || 0)}`
            : `${t('Update Status', 'নতুন স্ট্যাটাস')}: ${confirmAction?.nextStatus || ''} (${t('Paid', 'আদায়')}: ${fmtMoney(confirmAction?.amount || 0)})`
        }
        description={
          confirmAction?.type === 'reverse_payment'
            ? t(
                'Restores prior payment status and recalculates paid/due totals across Orders, Logistics, Payments, Dashboard, and Reports.',
                'পূর্বের পেমেন্ট অবস্থা এবং সকল ড্যাশবোর্ড ও রিপোর্টের হিসাব আগের অবস্থায় ফিরিয়ে আনবে।'
              )
            : t(
                'This updates the single canonical payment record across Orders, Logistics, Payments, Dashboard, and Reports.',
                'এটি অর্ডার, লজিস্টিকস, পেমেন্ট, ড্যাশবোর্ড ও রিপোর্টের একক পেমেন্ট রেকর্ড আপডেট করবে।'
              )
        }
        showOptionalReason={confirmAction?.type === 'reverse_payment'}
        confirmLabel={
          confirmAction?.type === 'reverse_payment'
            ? t('Confirm Reversal', 'রিভার্স নিশ্চিত করুন')
            : t('Confirm Payment Update', 'নিশ্চিত করুন')
        }
        onCancel={() => setConfirmAction(null)}
        onConfirm={async (reason) => {
          if (!confirmAction) return;
          if (confirmAction.type === 'approve_full') {
            await executeQuickApprove(confirmAction.item);
          } else if (confirmAction.type === 'reverse_payment') {
            await executeReversePayment(confirmAction.item, reason);
          } else if (confirmAction.type === 'save_manage') {
            await executeSavePaymentModal();
          }
        }}
      />
    </div>
  );
};
