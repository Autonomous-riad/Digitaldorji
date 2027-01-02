import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  Loader2,
  PhoneCall,
  RotateCcw,
  Banknote,
  MessageCircle,
  Send,
} from 'lucide-react';
import { paymentApi } from '../../services/api';
import { useTailor } from '../../context/TailorContext';
import { resolveShopContact } from '../../config/contactInfo';
import { formatBDT } from '../../utils/currency';
import { toast } from 'sonner';

export interface ManualAdvanceConfig {
  enabled: boolean;
  bkashNumber: string;
  nagadNumber: string;
  bkashAccountType: string;
  nagadAccountType: string;
}

export interface PendingGatewayFallbackState {
  orderId: string;
  orderNumber: string;
  orderType: 'tailoring' | 'ready_made';
  payableAmount: number;
  advanceType: 'advance' | 'full';
  customerPhone: string;
  retryToken?: string;
  trackToken?: string;
  messageEn: string;
  messageBn: string;
  canUseCodFallback: boolean;
  manualAdvance?: ManualAdvanceConfig;
  paymentExpiresAt?: string;
}

interface ManualAdvanceFallbackPanelProps {
  fallback: PendingGatewayFallbackState;
  onRetryOnline: () => Promise<void> | void;
  onSwitchToCod?: () => Promise<void> | void;
  onManualSubmitted: (result: {
    orderId: string;
    orderNumber: string;
    redirectUrl: string;
    trackToken?: string;
  }) => void;
  isBusy?: boolean;
  mode?: 'gateway_error' | 'direct_manual';
}

export const ManualAdvanceFallbackPanel: React.FC<ManualAdvanceFallbackPanelProps> = ({
  fallback,
  onRetryOnline,
  onSwitchToCod,
  onManualSubmitted,
  isBusy = false,
  mode = 'gateway_error',
}) => {
  const { lang, t, shopSettings } = useTailor();
  const isBn = lang === 'bn';
  const contact = resolveShopContact(shopSettings, isBn ? 'bn' : 'en');

  const manualCfg = fallback.manualAdvance;
  const hasBkash = Boolean(manualCfg?.bkashNumber);
  const hasNagad = Boolean(manualCfg?.nagadNumber);
  const hasManualOption = Boolean(manualCfg?.enabled && (hasBkash || hasNagad));

  const [provider, setProvider] = useState<'bkash' | 'nagad'>(hasBkash ? 'bkash' : 'nagad');
  const [trxId, setTrxId] = useState('');
  const [senderPhone, setSenderPhone] = useState(fallback.customerPhone || '');
  const [submittingManual, setSubmittingManual] = useState(false);
  const [manualError, setManualError] = useState<string | null>(null);
  const [copiedNum, setCopiedNum] = useState(false);

  const activeNumber = provider === 'bkash' ? manualCfg?.bkashNumber || '' : manualCfg?.nagadNumber || '';
  const activeAccountType =
    provider === 'bkash'
      ? manualCfg?.bkashAccountType || 'Personal'
      : manualCfg?.nagadAccountType || 'Personal';

  const handleCopyNumber = async () => {
    if (!activeNumber) return;
    try {
      await navigator.clipboard.writeText(activeNumber);
      setCopiedNum(true);
      toast.success(t('Number copied!', 'নম্বর কপি করা হয়েছে!'));
      setTimeout(() => setCopiedNum(false), 2000);
    } catch {
      toast.info(activeNumber);
    }
  };

  const handleSubmitManualProof = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingManual || isBusy) return;
    setManualError(null);

    const cleanTrx = trxId.trim().toUpperCase();
    if (cleanTrx.length < 6) {
      setManualError(
        t(
          'Please enter a valid Transaction ID (TrxID) — at least 6 characters.',
          'অনুগ্রহ করে সঠিক ট্রানজেকশন আইডি (TrxID) লিখুন (কমপক্ষে ৬ অক্ষর)।'
        )
      );
      return;
    }

    const digits = senderPhone.replace(/\D/g, '');
    const normalizedSender = digits.startsWith('8801') && digits.length === 13 ? digits.slice(2) : digits;
    if (!/^01[3-9]\d{8}$/.test(normalizedSender)) {
      setManualError(
        t(
          'Please enter the 11-digit Bangladeshi bKash/Nagad number you sent from.',
          'যে ১১ ডিজিটের বিকাশ/নগদ নম্বর থেকে টাকা পাঠিয়েছেন তা লিখুন।'
        )
      );
      return;
    }

    setSubmittingManual(true);
    try {
      const res = await paymentApi.submitManualAdvance({
        orderId: fallback.orderId,
        orderType: fallback.orderType,
        provider,
        trxId: cleanTrx,
        senderPhone: normalizedSender,
        amountPaid: fallback.payableAmount,
        advanceType: fallback.advanceType,
        customerPhone: fallback.customerPhone,
        retryToken: fallback.retryToken,
        trackToken: fallback.trackToken,
      });

      toast.success(isBn ? res.messageBn : res.message);
      onManualSubmitted({
        orderId: res.orderId,
        orderNumber: res.orderNumber,
        redirectUrl: res.redirectUrl,
        trackToken: res.trackToken,
      });
    } catch (err: any) {
      const msg =
        (isBn ? err?.data?.errorBn : err?.data?.error) ||
        err?.message ||
        t(
          'Could not submit your TrxID right now. Please try again.',
          'এই মুহূর্তে আপনার TrxID জমা দেওয়া যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।'
        );
      setManualError(msg);
      toast.error(msg);
    } finally {
      setSubmittingManual(false);
    }
  };

  return (
    <div
      role="alert"
      className="rounded-xl border border-amber-300 bg-[#FFFDF7] p-4 space-y-4 text-left shadow-xs"
    >
      {mode === 'gateway_error' && (
        <div className="flex items-start gap-2.5">
          <AlertCircle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
          <div className="space-y-1 min-w-0 flex-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-bold text-[#1E2530]">
                {t('Online Payment Temporarily Unavailable', 'অনলাইন পেমেন্ট এই মুহূর্তে চালু নেই')}
              </p>
              <span className="text-xs font-mono tabular-nums font-semibold text-[#2C3A52] bg-[#EFECE6] px-2 py-0.5 rounded">
                #{fallback.orderNumber} · {t('Payment Pending', 'পেমেন্ট বাকি')}
              </span>
            </div>
            <p className="text-xs sm:text-sm text-[#434C5E] leading-relaxed">
              {isBn ? fallback.messageBn : fallback.messageEn}
            </p>
            <p className="text-[11px] text-[#5A6475]">
              {t(
                'Your order has been saved as Payment Pending — retrying below reuses this same order without creating duplicates.',
                'আপনার অর্ডারটি "পেমেন্ট বাকি" হিসেবে সংরক্ষিত আছে — নিচে পুনরায় চেষ্টা করলে নতুন ডুপ্লিকেট অর্ডার তৈরি হবে না।'
              )}
            </p>
          </div>
        </div>
      )}

      {/* Action Row: Retry Online + COD fallback (when eligible) */}
      <div className="flex flex-wrap gap-2">
        {mode === 'gateway_error' && (
          <button
            type="button"
            disabled={isBusy || submittingManual}
            onClick={onRetryOnline}
            className="min-h-[42px] px-3.5 py-2 rounded-lg bg-[#2C3A52] hover:bg-[#1E2530] text-[#FCFBF8] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-55 transition-colors"
          >
            {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RotateCcw className="w-3.5 h-3.5" />}
            <span>{t('Retry Online Payment', 'পুনরায় অনলাইন চেষ্টা করুন')}</span>
          </button>
        )}

        {fallback.canUseCodFallback && onSwitchToCod && (
          <button
            type="button"
            disabled={isBusy || submittingManual}
            onClick={onSwitchToCod}
            className="min-h-[42px] px-3.5 py-2 rounded-lg border border-[#2C3A52] bg-white hover:bg-[#F6F4EF] text-[#2C3A52] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-55 transition-colors"
          >
            <Banknote className="w-3.5 h-3.5" />
            <span>{t('Switch to Cash on Delivery', 'ক্যাশ অন ডেলিভারি নিন')}</span>
          </button>
        )}

        <a
          href={contact.phoneTelHref}
          className="min-h-[42px] px-3 py-2 rounded-lg border border-[#C5CBD4] bg-white hover:bg-[#F6F4EF] text-[#1E2530] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
        >
          <PhoneCall className="w-3.5 h-3.5 text-[#2C3A52]" />
          <span className="tabular-nums">{t('Call', 'কল করুন')}: {contact.phoneDisplay}</span>
        </a>

        <a
          href={`${contact.whatsappHref}?text=${encodeURIComponent(
            `Assalamu Alaikum, I need help completing payment for Digital Dorji Order #${fallback.orderNumber} (Payable ৳${fallback.payableAmount}).`
          )}`}
          target="_blank"
          rel="noopener noreferrer"
          className="min-h-[42px] px-3 py-2 rounded-lg border border-emerald-700/30 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
        >
          <MessageCircle className="w-3.5 h-3.5" />
          <span>{t('WhatsApp Support', 'হোয়াটসঅ্যাপ সহায়তা')}</span>
        </a>
      </div>

      {/* Manual bKash / Nagad Advance Section (shown ONLY when admin configured numbers) */}
      {hasManualOption && (
        <form
          onSubmit={handleSubmitManualProof}
          className="pt-3 border-t border-amber-200/80 space-y-3"
        >
          <div className="space-y-0.5">
            <h4 className="text-xs sm:text-sm font-bold text-[#1E2530]">
              {t(
                'Pay Manually via bKash / Nagad & Submit TrxID',
                'বিকাশ / নগদে সরাসরি টাকা পাঠিয়ে TrxID জমা দিন'
              )}
            </h4>
            <p className="text-xs text-[#434C5E]">
              {t(
                `Send ${formatBDT(fallback.payableAmount)} to our official number below, then enter your TrxID and sender mobile number.`,
                `নিচের অফিসিয়াল নম্বরে ${formatBDT(fallback.payableAmount, { useBanglaNumerals: true })} পাঠিয়ে আপনার TrxID এবং যে নম্বর থেকে পাঠিয়েছেন তা লিখুন।`
              )}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {hasBkash && (
              <button
                type="button"
                onClick={() => setProvider('bkash')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold border cursor-pointer transition-colors ${
                  provider === 'bkash'
                    ? 'bg-[#E2136E] text-white border-[#E2136E]'
                    : 'bg-white text-[#1E2530] border-[#C5CBD4] hover:bg-[#F6F4EF]'
                }`}
              >
                bKash ({manualCfg?.bkashAccountType || 'Personal'})
              </button>
            )}
            {hasNagad && (
              <button
                type="button"
                onClick={() => setProvider('nagad')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold border cursor-pointer transition-colors ${
                  provider === 'nagad'
                    ? 'bg-[#F16522] text-white border-[#F16522]'
                    : 'bg-white text-[#1E2530] border-[#C5CBD4] hover:bg-[#F6F4EF]'
                }`}
              >
                Nagad ({manualCfg?.nagadAccountType || 'Personal'})
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#F6F4EF] border border-[#DCE0E6] px-3 py-2.5">
            <div>
              <p className="text-[11px] text-[#5A6475] font-medium">
                {provider === 'bkash' ? 'bKash' : 'Nagad'} ({activeAccountType}) ·{' '}
                {t('Amount to send:', 'পাঠানোর পরিমাণ:')}{' '}
                <strong className="text-[#1E2530] tabular-nums">৳{fallback.payableAmount.toLocaleString()}</strong>
              </p>
              <p className="text-base font-mono font-bold text-[#1E2530] tabular-nums tracking-wide">
                {activeNumber}
              </p>
            </div>
            <button
              type="button"
              onClick={handleCopyNumber}
              className="px-2.5 py-1.5 rounded-md border border-[#C5CBD4] bg-white hover:bg-[#EFECE6] text-xs font-semibold text-[#1E2530] inline-flex items-center gap-1 cursor-pointer"
            >
              {copiedNum ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedNum ? t('Copied', 'কপি হয়েছে') : t('Copy Number', 'নম্বর কপি করুন')}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-bold text-[#2C3A52] mb-1">
                {t('Transaction ID (TrxID) *', 'ট্রানজেকশন আইডি (TrxID) *')}
              </label>
              <input
                type="text"
                value={trxId}
                onChange={(e) => {
                  setTrxId(e.target.value);
                  if (manualError) setManualError(null);
                }}
                placeholder={t('e.g. BKA9X2M7Q4', 'যেমন: BKA9X2M7Q4')}
                className="w-full px-3 py-2 rounded-lg border border-[#C5CBD4] bg-white text-sm font-mono uppercase focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/25"
                required
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#2C3A52] mb-1">
                {t('Sender Mobile Number *', 'প্রেরকের মোবাইল নম্বর *')}
              </label>
              <input
                type="tel"
                value={senderPhone}
                onChange={(e) => {
                  setSenderPhone(e.target.value);
                  if (manualError) setManualError(null);
                }}
                placeholder="01XXXXXXXXX"
                className="w-full px-3 py-2 rounded-lg border border-[#C5CBD4] bg-white text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/25"
                required
              />
            </div>
          </div>

          {manualError && (
            <p className="text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {manualError}
            </p>
          )}

          <button
            type="submit"
            disabled={submittingManual || isBusy}
            className="w-full sm:w-auto min-h-[44px] px-4 py-2.5 rounded-lg bg-[#1E2530] hover:bg-[#2C3A52] text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-55 transition-colors"
          >
            {submittingManual ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            <span>
              {t(
                'Submit Payment Proof for Verification',
                'যাচাইয়ের জন্য পেমেন্ট তথ্য জমা দিন'
              )}
            </span>
          </button>
        </form>
      )}
    </div>
  );
};
