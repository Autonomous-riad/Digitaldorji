import React, { useEffect, useState } from 'react';
import { X, AlertTriangle, Loader2, ShieldAlert } from 'lucide-react';
import { CUSTOMER_CANCEL_REASONS } from '../../utils/orderCancelRules';
import { formatBDT } from '../../utils/currency';

interface CancelOrderModalProps {
  isOpen: boolean;
  onClose: () => void;
  orderNumber: string;
  garmentLabel?: string;
  hasPaidOnline?: boolean;
  paidAmount?: number;
  lang: 'en' | 'bn';
  onConfirmCancel: (reason: string) => Promise<void>;
}

export const CancelOrderModal: React.FC<CancelOrderModalProps> = ({
  isOpen,
  onClose,
  orderNumber,
  garmentLabel,
  hasPaidOnline,
  paidAmount,
  lang,
  onConfirmCancel,
}) => {
  const [selectedReasonId, setSelectedReasonId] = useState<string>(CUSTOMER_CANCEL_REASONS[0].id);
  const [customNote, setCustomNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, submitting, onClose]);

  if (!isOpen) return null;

  const handleConfirm = async () => {
    setError('');
    const chosen = CUSTOMER_CANCEL_REASONS.find((r) => r.id === selectedReasonId);
    const reasonText =
      selectedReasonId === 'other'
        ? customNote.trim() || 'Other reason'
        : customNote.trim()
        ? `${chosen?.labelEn || 'Cancelled by customer'} — ${customNote.trim()}`
        : chosen?.labelEn || 'Cancelled by customer';

    setSubmitting(true);
    try {
      await onConfirmCancel(reasonText);
      setCustomNote('');
      onClose();
    } catch (err: any) {
      const serverBn = err?.data?.errorBn;
      setError(
        (lang === 'bn' && serverBn) ||
          err?.message ||
          (lang === 'bn'
            ? 'অর্ডারটি বাতিল করা সম্ভব হয়নি। অনুগ্রহ করে আবার চেষ্টা করুন।'
            : 'Unable to cancel this order right now. Please try again.')
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-3 sm:p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cancel-order-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) {
          onClose();
        }
      }}
    >
      <div className="w-full max-w-md max-h-[90vh] flex flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-xl">
        <div className="flex items-start justify-between border-b border-stone-200 bg-rose-50/70 px-4 sm:px-6 py-3.5 sm:py-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-9 w-9 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-xl bg-rose-100 text-rose-700">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h3
                id="cancel-order-modal-title"
                className="text-sm sm:text-base font-bold text-slate-900"
              >
                {lang === 'bn' ? 'অর্ডার বাতিল করুন' : 'Cancel Order'}
              </h3>
              <p className="text-xs font-medium text-slate-600 tabular-nums truncate">
                #{orderNumber}
                {garmentLabel ? ` • ${garmentLabel}` : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 transition hover:bg-white hover:text-slate-800 cursor-pointer"
            aria-label={lang === 'bn' ? 'বন্ধ করুন' : 'Close'}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-3.5 sm:space-y-4 px-4 sm:px-6 py-4 sm:py-5 overflow-y-auto flex-1">
          {hasPaidOnline && (
            <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-900">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <div>
                <p className="font-semibold">
                  {lang === 'bn'
                    ? 'অনলাইন পেমেন্ট রিফান্ড তথ্য'
                    : 'Online Payment Refund Notice'}
                </p>
                <p className="mt-0.5 text-amber-800">
                  {lang === 'bn'
                    ? `আপনার পরিশোধিত অর্থ${paidAmount && paidAmount > 0 ? ` (${formatBDT(paidAmount, { useBanglaNumerals: true })})` : ''} আমাদের শপ টিম যাচাই করে ৩–৫ কর্মদিবসের মধ্যে আপনার পেমেন্ট মাধ্যমে রিফান্ড করবেন।`
                    : `Your paid amount${paidAmount && paidAmount > 0 ? ` (${formatBDT(paidAmount)})` : ''} will be reviewed and refunded to your original payment method within 3–5 business days.`}
                </p>
              </div>
            </div>
          )}

          <div>
            <label className="mb-2 block text-xs font-semibold text-slate-700">
              {lang === 'bn'
                ? 'বাতিলের কারণ নির্বাচন করুন'
                : 'Select a reason for cancellation'}
            </label>
            <div className="space-y-2">
              {CUSTOMER_CANCEL_REASONS.map((reason) => {
                const isSelected = selectedReasonId === reason.id;
                return (
                  <label
                    key={reason.id}
                    className={`flex min-h-[42px] cursor-pointer items-center gap-3 rounded-xl border px-3 py-2 text-xs sm:text-sm transition ${
                      isSelected
                        ? 'border-slate-900 bg-stone-50 font-medium text-slate-900'
                        : 'border-stone-200 text-slate-700 hover:border-stone-300'
                    }`}
                  >
                    <input
                      type="radio"
                      name="cancel_reason"
                      value={reason.id}
                      checked={isSelected}
                      onChange={() => setSelectedReasonId(reason.id)}
                      className="h-4 w-4 accent-slate-900 shrink-0"
                    />
                    <span>{lang === 'bn' ? reason.labelBn : reason.labelEn}</span>
                  </label>
                );
              })}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              {lang === 'bn'
                ? 'অতিরিক্ত নোট (ঐচ্ছিক)'
                : 'Additional note (optional)'}
            </label>
            <textarea
              rows={2}
              value={customNote}
              onChange={(e) => setCustomNote(e.target.value)}
              maxLength={200}
              placeholder={
                lang === 'bn'
                  ? 'আপনি চাইলে সংক্ষেপে বিস্তারিত লিখতে পারেন...'
                  : 'Add any brief note for our shop team...'
              }
              className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10"
            />
          </div>

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800">
              {error}
            </div>
          )}

          <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="min-h-[44px] rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-stone-50 cursor-pointer"
            >
              {lang === 'bn' ? 'অর্ডার রাখুন' : 'Keep Order'}
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              disabled={submitting}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-rose-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-rose-700 disabled:opacity-60 cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {lang === 'bn' ? 'বাতিল হচ্ছে...' : 'Cancelling...'}
                </>
              ) : (
                <>{lang === 'bn' ? 'নিশ্চিতভাবে বাতিল করুন' : 'Confirm Cancellation'}</>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
