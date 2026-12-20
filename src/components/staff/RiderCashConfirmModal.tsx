import React, { useState, useEffect } from 'react';
import { Banknote, CheckCircle2, X, Loader2 } from 'lucide-react';
import { useTailor } from '../../context/TailorContext';
import { formatBDT } from '../../utils/currency';
import { OrderCashDueInfo } from '../../utils/logisticsHelpers';
import { ViewportPortal } from '../common/ViewportPortal';

export interface RiderCashConfirmTarget {
  id: string;
  orderNumber: string;
  customerName: string;
  cashInfo: OrderCashDueInfo;
  rawOrder: any;
}

interface RiderCashConfirmModalProps {
  target: RiderCashConfirmTarget | null;
  submitting: boolean;
  onClose: () => void;
  onConfirm: (note: string) => Promise<void> | void;
}

export const RiderCashConfirmModal: React.FC<RiderCashConfirmModalProps> = ({
  target,
  submitting,
  onClose,
  onConfirm,
}) => {
  const { lang, t } = useTailor();
  const isBn = lang === 'bn';
  const [note, setNote] = useState('');

  useEffect(() => {
    if (target) setNote('');
  }, [target?.id]);

  if (!target) return null;

  const { cashInfo } = target;
  const fmtMoney = (val: number) => formatBDT(val, { useBanglaNumerals: isBn });

  return (
    <ViewportPortal onClose={() => { if (!submitting) onClose(); }}>
      <div
        className="fixed inset-0 z-[70] bg-[#0F172A]/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
        onClick={() => { if (!submitting) onClose(); }}
      >
        <div
          className="w-full sm:max-w-md bg-[#FCFBF8] rounded-t-3xl sm:rounded-2xl border border-[#DCE0E6] shadow-2xl overflow-hidden"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="px-5 py-4 bg-[#F6F4EF] border-b border-[#DCE0E6] flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-800">
                <Banknote className="w-4 h-4 shrink-0" />
                <span>{t('Confirm Cash Collection', 'ক্যাশ সংগ্রহ নিশ্চিত করুন')}</span>
              </div>
              <h2 className="text-base font-bold text-[#0F172A] mt-1 truncate">
                {target.customerName}{' '}
                <span className="font-mono text-xs font-semibold text-[#475569]">
                  #{target.orderNumber}
                </span>
              </h2>
            </div>
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              aria-label={t('Close', 'বন্ধ করুন')}
              className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl bg-[#FCFBF8] hover:bg-[#EFECE6] border border-[#DCE0E6] text-[#334155] cursor-pointer shrink-0 disabled:opacity-50"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Body */}
          <div className="p-5 space-y-4">
            <div className="rounded-2xl border border-[#DCE0E6] bg-[#F6F4EF] p-4 space-y-2 text-xs">
              <div className="flex items-center justify-between text-[#475569]">
                <span>{t('Order Total', 'অর্ডারের মোট মূল্য')}</span>
                <span className="font-mono tabular-nums font-semibold text-[#0F172A]">
                  {fmtMoney(cashInfo.grandTotal)}
                </span>
              </div>

              {cashInfo.advancePaid > 0 && (
                <div className="flex items-center justify-between text-emerald-700">
                  <span>{t('Already Paid Online (Advance)', 'অগ্রিম পরিশোধিত (অনলাইন)')}</span>
                  <span className="font-mono tabular-nums font-semibold">
                    −{fmtMoney(cashInfo.advancePaid)}
                  </span>
                </div>
              )}

              <div className="pt-2.5 border-t border-[#DCE0E6] flex items-center justify-between">
                <span className="text-sm font-bold text-[#0F172A]">
                  {t('Cash to Collect Now', 'এখন ক্যাশ সংগ্রহ করুন')}
                </span>
                <span className="text-xl font-bold font-mono tabular-nums text-amber-900">
                  {fmtMoney(cashInfo.balanceDue)}
                </span>
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="rider-cash-note"
                className="block text-xs font-semibold text-[#334155]"
              >
                {t('Optional Delivery Note', 'ঐচ্ছিক ডেলিভারি নোট')}
              </label>
              <input
                id="rider-cash-note"
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                disabled={submitting}
                placeholder={t('e.g., Received cash at doorstep', 'যেমন: বাসায় ক্যাশ বুঝে পেয়েছি')}
                className="w-full min-h-[42px] px-3.5 py-2 bg-[#FCFBF8] border border-[#C5CBD4] rounded-xl text-xs text-[#0F172A] focus:outline-none focus:border-[#1E293B]"
              />
            </div>

            <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center gap-2 pt-1">
              <button
                type="button"
                disabled={submitting}
                onClick={onClose}
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#EFECE6] hover:bg-[#DCE0E6] text-[#0F172A] text-xs font-semibold cursor-pointer disabled:opacity-50 transition-colors"
              >
                {t('Cancel', 'বাতিল')}
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => onConfirm(note.trim())}
                className="flex-1 min-h-[48px] px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-[#FCFBF8] text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 transition-colors"
              >
                {submitting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-4 h-4" />
                )}
                <span>
                  {t(
                    `Cash Collected (${fmtMoney(cashInfo.balanceDue)}) & Delivered`,
                    `ক্যাশ (${fmtMoney(cashInfo.balanceDue)}) পেয়েছি ও ডেলিভারি সম্পন্ন`
                  )}
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </ViewportPortal>
  );
};
