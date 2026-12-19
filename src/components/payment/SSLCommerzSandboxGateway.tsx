import React, { useMemo, useState } from 'react';
import {
  CreditCard,
  ShieldCheck,
  ArrowLeft,
  Lock,
  Smartphone,
  ChevronDown,
  ChevronUp,
  Check,
  AlertCircle,
  Loader2,
  FlaskConical,
  Globe,
} from 'lucide-react';
import { useTailor } from '../../context/TailorContext';
import { formatBDT } from '../../utils/currency';

type PaymentTab = 'mobile' | 'cards';
type MobileWallet = 'bkash' | 'nagad' | 'rocket';

function formatCardNumberInput(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 16);
  return digits.replace(/(\d{4})(?=\d)/g, '$1 ');
}

function formatExpiryInput(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}/${digits.slice(2)}`;
}

function detectCardBrand(digits: string): string {
  if (digits.startsWith('4')) return 'VISA';
  if (digits.startsWith('5') || digits.startsWith('2')) return 'MASTERCARD';
  if (digits.startsWith('3')) return 'AMEX';
  return 'CARD';
}

export const SSLCommerzSandboxGateway: React.FC = () => {
  const { lang, setLang, t } = useTailor();
  const isBn = lang === 'bn';

  // Parse query parameters
  const query = useMemo(
    () => (typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : new URLSearchParams()),
    []
  );
  const tranId = query.get('tran_id') || `TRX-${Date.now()}`;
  const rawAmount = query.get('amount') || '0';
  const numericAmount = Number(rawAmount) || 0;
  const orderNumber = query.get('order_number') || 'DB-2026-ORDER';
  const orderId = query.get('order_id') || '';
  const advanceType = query.get('advance_type') === 'advance' ? 'advance' : 'full';
  const customerName = query.get('customer_name') || (isBn ? 'সম্মানিত গ্রাহক' : 'Valued Customer');
  const phone = query.get('phone') || '';

  // Mobile Banking is default for Bangladesh mobile-first usability
  const [activeTab, setActiveTab] = useState<PaymentTab>('mobile');
  const [selectedMobile, setSelectedMobile] = useState<MobileWallet>('bkash');

  const [mobileWalletNumber, setMobileWalletNumber] = useState(
    phone.replace(/\D/g, '').slice(0, 11) || '01711111111'
  );
  const [mobilePin, setMobilePin] = useState('');

  const [cardNumber, setCardNumber] = useState('');
  const [cardExpiry, setCardExpiry] = useState('');
  const [cardCvv, setCardCvv] = useState('');
  const [cardholderName, setCardholderName] = useState(query.get('customer_name') || '');

  const [validationError, setValidationError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submittingAction, setSubmittingAction] = useState<'pay' | 'cancel' | 'fail' | null>(null);
  const [showDemoHelper, setShowDemoHelper] = useState(false);

  const formattedPayable = formatBDT(numericAmount, { useBanglaNumerals: isBn });

  const switchTab = (tab: PaymentTab) => {
    setActiveTab(tab);
    setValidationError(null);
  };

  // Collapsible demo helper autofill actions
  const handleFillBkash = () => {
    setActiveTab('mobile');
    setSelectedMobile('bkash');
    setMobileWalletNumber('01711111111');
    setMobilePin('12345');
    setValidationError(null);
  };

  const handleFillNagad = () => {
    setActiveTab('mobile');
    setSelectedMobile('nagad');
    setMobileWalletNumber('01711111111');
    setMobilePin('1234');
    setValidationError(null);
  };

  const handleFillVisa = () => {
    setActiveTab('cards');
    setCardNumber('4111 1111 1111 1111');
    setCardExpiry('12/28');
    setCardCvv('123');
    setCardholderName(query.get('customer_name') || 'Digital Dorji Customer');
    setValidationError(null);
  };

  const submitHiddenPost = (action: string, fields: Record<string, string>) => {
    const form = document.createElement('form');
    form.method = 'POST';
    form.action = action;

    Object.entries(fields).forEach(([k, v]) => {
      const input = document.createElement('input');
      input.type = 'hidden';
      input.name = k;
      input.value = v;
      form.appendChild(input);
    });

    document.body.appendChild(form);
    form.submit();
  };

  // Client-side validation before submitting to /api/payment/success
  const validateBeforeSubmit = (): string | null => {
    if (activeTab === 'mobile') {
      const cleanNumber = mobileWalletNumber.replace(/\D/g, '');
      if (!/^01[3-9]\d{8}$/.test(cleanNumber)) {
        return t(
          'Please enter a valid 11-digit Bangladeshi mobile number (e.g. 017XXXXXXXX).',
          'অনুগ্রহ করে ১১ সংখ্যার সঠিক মোবাইল নম্বর দিন (যেমন: 017XXXXXXXX)।'
        );
      }
      if (!/^\d{4,5}$/.test(mobilePin.trim())) {
        return t(
          'Please enter a valid 4 or 5-digit wallet PIN.',
          'অনুগ্রহ করে ৪ বা ৫ সংখ্যার সঠিক ওয়ালেট পিন দিন।'
        );
      }
      return null;
    }

    if (activeTab === 'cards') {
      const digits = cardNumber.replace(/\D/g, '');
      if (digits.length < 15 || digits.length > 16) {
        return t(
          'Please enter a valid 16-digit card number.',
          'অনুগ্রহ করে ১৬ সংখ্যার সঠিক কার্ড নম্বর দিন।'
        );
      }
      const expMatch = /^(\d{2})\/(\d{2})$/.exec(cardExpiry.trim());
      if (!expMatch) {
        return t(
          'Please enter card expiry in MM/YY format.',
          'কার্ডের মেয়াদ MM/YY ফরম্যাটে দিন (যেমন: 12/28)।'
        );
      }
      const month = Number(expMatch[1]);
      if (month < 1 || month > 12) {
        return t(
          'Expiry month must be between 01 and 12.',
          'কার্ডের মেয়াদের মাস ০১ থেকে ১২-এর মধ্যে হতে হবে।'
        );
      }
      if (!/^\d{3,4}$/.test(cardCvv.trim())) {
        return t(
          'Please enter a valid 3 or 4-digit CVV/CVC.',
          'অনুগ্রহ করে ৩ বা ৪ সংখ্যার সঠিক CVV কোড দিন।'
        );
      }
      if (cardholderName.trim().length < 2) {
        return t(
          'Please enter the cardholder name.',
          'অনুগ্রহ করে কার্ডধারীর নাম লিখুন।'
        );
      }
      return null;
    }

    return null;
  };

  // Submit successful payment via standard POST form submission to /api/payment/success
  const handlePaySuccess = (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    const err = validateBeforeSubmit();
    if (err) {
      setValidationError(err);
      return;
    }

    setValidationError(null);
    setIsSubmitting(true);
    setSubmittingAction('pay');

    const valId = `SANDBOX_VAL_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const bankTranId = `SSL_BANK_${Date.now()}`;

    let cardType = `${selectedMobile.toUpperCase()}-Online MFS`;
    let cardBrand = selectedMobile.toUpperCase();

    if (activeTab === 'cards') {
      const brand = detectCardBrand(cardNumber.replace(/\D/g, ''));
      cardType = `${brand}-SSLCommerz`;
      cardBrand = brand;
    }

    submitHiddenPost('/api/payment/success', {
      val_id: valId,
      tran_id: tranId,
      amount: rawAmount,
      card_type: cardType,
      card_brand: cardBrand,
      bank_tran_id: bankTranId,
      status: 'VALID',
      currency: 'BDT',
      value_a: orderNumber,
      value_b: orderId,
      value_c: advanceType,
      value_d: rawAmount,
    });
  };

  // Submit cancellation with double-submit guard
  const handleCancel = () => {
    if (isSubmitting) return;
    setIsSubmitting(true);
    setSubmittingAction('cancel');

    submitHiddenPost('/api/payment/cancel', {
      tran_id: tranId,
      value_a: orderNumber,
      value_b: orderId,
      error: 'Customer cancelled transaction on payment gateway',
    });
  };

  // Submit failure simulation (from collapsible demo helper) with double-submit guard
  const handleSimulateFail = () => {
    if (isSubmitting) return;
    setIsSubmitting(true);
    setSubmittingAction('fail');

    submitHiddenPost('/api/payment/fail', {
      tran_id: tranId,
      value_a: orderNumber,
      value_b: orderId,
      error: 'Transaction declined by issuer bank (Demo simulation)',
    });
  };

  const selectedWalletLabel =
    selectedMobile === 'bkash'
      ? t('bKash', 'বিকাশ')
      : selectedMobile === 'nagad'
      ? t('Nagad', 'নগদ')
      : t('Rocket', 'রকেট');

  return (
    <div className="min-h-screen bg-[#F4F1EA] text-[#1E2530] flex flex-col justify-between py-5 sm:py-8 px-3.5 sm:px-6 font-sans">
      <div className="max-w-xl mx-auto w-full space-y-4 sm:space-y-5">
        {/* Top Brand & Language Bar */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#2C3A52] text-[#FCFBF8] flex items-center justify-center shadow-xs shrink-0">
              <Lock className="w-4 h-4" />
            </div>
            <div>
              <h1 className="font-serif-title font-bold text-base sm:text-lg text-[#1E2530] leading-tight">
                {t('Digital Dorji Pay', 'ডিজিটাল দর্জি পেমেন্ট')}
              </h1>
              <p className="text-[11px] text-[#5A6475] font-medium">
                {t('Secured by SSLCommerz', 'এসএসএলকমার্জ দ্বারা সুরক্ষিত')}
              </p>
            </div>
          </div>

          {/* Compact Language Switcher */}
          <div
            className="inline-flex items-center rounded-lg bg-[#EFECE6] border border-[#DCE0E6] p-0.5"
            role="group"
            aria-label={t('Select language', 'ভাষা নির্বাচন করুন')}
          >
            <button
              type="button"
              onClick={() => setLang('bn')}
              className={`px-2.5 py-1.5 min-h-[34px] rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                isBn
                  ? 'bg-[#2C3A52] text-[#FCFBF8] shadow-xs'
                  : 'text-[#434C5E] hover:text-[#1E2530]'
              }`}
            >
              বাংলা
            </button>
            <button
              type="button"
              onClick={() => setLang('en')}
              className={`px-2.5 py-1.5 min-h-[34px] rounded-md text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1 ${
                !isBn
                  ? 'bg-[#2C3A52] text-[#FCFBF8] shadow-xs'
                  : 'text-[#434C5E] hover:text-[#1E2530]'
              }`}
            >
              <Globe className="w-3 h-3" />
              <span>EN</span>
            </button>
          </div>
        </div>

        {/* Order & Payable Summary Card */}
        <div className="bg-[#FCFBF8] border border-[#DCE0E6] rounded-2xl p-4 sm:p-5 shadow-xs">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0 space-y-1">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-[#5A6475] block">
                {t('Order Reference', 'অর্ডার নম্বর')}
              </span>
              <p className="font-mono tabular-nums font-bold text-sm sm:text-base text-[#1E2530] truncate">
                {orderNumber}
              </p>
              <p className="text-xs text-[#434C5E] truncate">{customerName}</p>
            </div>

            <div className="text-right shrink-0">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-[#5A6475] block">
                {advanceType === 'advance'
                  ? t('Advance Payable Now', 'এখন পরিশোধযোগ্য অগ্রিম')
                  : t('Total Payable', 'মোট পরিশোধযোগ্য')}
              </span>
              <span className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-[#2C3A52] block mt-0.5">
                {formattedPayable}
              </span>
            </div>
          </div>
        </div>

        {/* Main Payment Gateway Card */}
        <div className="bg-[#FCFBF8] border border-[#DCE0E6] rounded-2xl overflow-hidden shadow-sm">
          {/* Mobile-First 2-Tab Payment Method Switcher */}
          <div
            className="grid grid-cols-2 border-b border-[#DCE0E6] bg-[#F6F4EF]"
            role="tablist"
            aria-label={t('Payment methods', 'পেমেন্ট মাধ্যম')}
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'mobile'}
              onClick={() => switchTab('mobile')}
              className={`min-h-[52px] px-3 py-3 text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 border-b-2 transition-all cursor-pointer ${
                activeTab === 'mobile'
                  ? 'border-[#2C3A52] text-[#2C3A52] bg-[#FCFBF8]'
                  : 'border-transparent text-[#5A6475] hover:text-[#1E2530]'
              }`}
            >
              <Smartphone className="w-4 h-4 shrink-0" />
              <span className="truncate">{t('Mobile Banking', 'মোবাইল ব্যাংকিং')}</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'cards'}
              onClick={() => switchTab('cards')}
              className={`min-h-[52px] px-3 py-3 text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 border-b-2 transition-all cursor-pointer ${
                activeTab === 'cards'
                  ? 'border-[#2C3A52] text-[#2C3A52] bg-[#FCFBF8]'
                  : 'border-transparent text-[#5A6475] hover:text-[#1E2530]'
              }`}
            >
              <CreditCard className="w-4 h-4 shrink-0" />
              <span className="truncate">{t('Cards', 'কার্ড পেমেন্ট')}</span>
            </button>
          </div>

          {/* Payment Form */}
          <form onSubmit={handlePaySuccess} noValidate className="p-4 sm:p-6 space-y-5">
            {/* Inline Validation Alert */}
            {validationError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs sm:text-sm"
              >
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <span>{validationError}</span>
              </div>
            )}

            {/* TAB 1: MOBILE BANKING (DEFAULT) */}
            {activeTab === 'mobile' && (
              <div className="space-y-4">
                <div>
                  <span className="block text-xs font-semibold text-[#434C5E] mb-2">
                    {t('Select Mobile Wallet', 'মোবাইল ওয়ালেট বেছে নিন')}
                  </span>
                  <div className="grid grid-cols-3 gap-2.5">
                    {(
                      [
                        { id: 'bkash', en: 'bKash', bn: 'বিকাশ' },
                        { id: 'nagad', en: 'Nagad', bn: 'নগদ' },
                        { id: 'rocket', en: 'Rocket', bn: 'রকেট' },
                      ] as const
                    ).map((wallet) => {
                      const active = selectedMobile === wallet.id;
                      return (
                        <button
                          key={wallet.id}
                          type="button"
                          onClick={() => {
                            setSelectedMobile(wallet.id);
                            setValidationError(null);
                          }}
                          className={`min-h-[48px] px-2.5 py-2.5 rounded-xl border text-center font-semibold text-xs sm:text-sm cursor-pointer transition-all flex items-center justify-center gap-1.5 ${
                            active
                              ? 'border-[#2C3A52] bg-[#EFECE6] text-[#1E2530] ring-1 ring-[#2C3A52]'
                              : 'border-[#DCE0E6] bg-[#FCFBF8] text-[#434C5E] hover:border-[#C5CBD4] hover:bg-[#F6F4EF]'
                          }`}
                        >
                          {active && <Check className="w-3.5 h-3.5 text-[#2C3A52] shrink-0" />}
                          <span>{isBn ? wallet.bn : wallet.en}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="wallet-number"
                    className="block text-xs font-semibold text-[#434C5E] mb-1.5"
                  >
                    {isBn
                      ? `${selectedWalletLabel} অ্যাকাউন্ট নম্বর`
                      : `${selectedWalletLabel} Wallet Number`}
                  </label>
                  <input
                    id="wallet-number"
                    type="tel"
                    inputMode="numeric"
                    maxLength={11}
                    value={mobileWalletNumber}
                    onChange={(e) => {
                      setMobileWalletNumber(e.target.value.replace(/\D/g, '').slice(0, 11));
                      if (validationError) setValidationError(null);
                    }}
                    placeholder="017XXXXXXXX"
                    className="w-full min-h-[46px] px-3.5 py-2.5 bg-[#FCFBF8] border border-[#C5CBD4] rounded-xl font-mono tabular-nums text-sm text-[#1E2530] placeholder:text-[#8A94A6] focus:outline-none focus:border-[#2C3A52] focus:ring-2 focus:ring-[#2C3A52]/15"
                    autoComplete="tel"
                  />
                </div>

                <div>
                  <label
                    htmlFor="wallet-pin"
                    className="block text-xs font-semibold text-[#434C5E] mb-1.5"
                  >
                    {isBn
                      ? `${selectedWalletLabel} পিন (৪–৫ সংখ্যা)`
                      : `${selectedWalletLabel} PIN (4–5 digits)`}
                  </label>
                  <input
                    id="wallet-pin"
                    type="password"
                    inputMode="numeric"
                    maxLength={5}
                    value={mobilePin}
                    onChange={(e) => {
                      setMobilePin(e.target.value.replace(/\D/g, '').slice(0, 5));
                      if (validationError) setValidationError(null);
                    }}
                    placeholder="•••••"
                    className="w-full min-h-[46px] px-3.5 py-2.5 bg-[#FCFBF8] border border-[#C5CBD4] rounded-xl font-mono tabular-nums text-sm text-[#1E2530] placeholder:text-[#8A94A6] focus:outline-none focus:border-[#2C3A52] focus:ring-2 focus:ring-[#2C3A52]/15"
                    autoComplete="off"
                  />
                </div>
              </div>
            )}

            {/* TAB 2: DEBIT / CREDIT CARDS */}
            {activeTab === 'cards' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between text-xs text-[#5A6475]">
                  <span>{t('Visa, Mastercard & Amex accepted', 'ভিসা, মাস্টারকার্ড ও অ্যামেক্স গ্রহণযোগ্য')}</span>
                  <span className="text-emerald-700 font-medium flex items-center gap-1 shrink-0">
                    <Lock className="w-3 h-3" />
                    <span>{t('256-Bit SSL', '২৫৬-বিট SSL')}</span>
                  </span>
                </div>

                <div>
                  <label
                    htmlFor="card-number"
                    className="block text-xs font-semibold text-[#434C5E] mb-1.5"
                  >
                    {t('Card Number', 'কার্ড নম্বর')}
                  </label>
                  <input
                    id="card-number"
                    type="text"
                    inputMode="numeric"
                    value={cardNumber}
                    onChange={(e) => {
                      setCardNumber(formatCardNumberInput(e.target.value));
                      if (validationError) setValidationError(null);
                    }}
                    placeholder="4111 1111 1111 1111"
                    className="w-full min-h-[46px] px-3.5 py-2.5 bg-[#FCFBF8] border border-[#C5CBD4] rounded-xl font-mono tabular-nums text-sm text-[#1E2530] placeholder:text-[#8A94A6] focus:outline-none focus:border-[#2C3A52] focus:ring-2 focus:ring-[#2C3A52]/15"
                    autoComplete="cc-number"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="card-expiry"
                      className="block text-xs font-semibold text-[#434C5E] mb-1.5"
                    >
                      {t('Expiry (MM/YY)', 'মেয়াদ (MM/YY)')}
                    </label>
                    <input
                      id="card-expiry"
                      type="text"
                      inputMode="numeric"
                      maxLength={5}
                      value={cardExpiry}
                      onChange={(e) => {
                        setCardExpiry(formatExpiryInput(e.target.value));
                        if (validationError) setValidationError(null);
                      }}
                      placeholder="12/28"
                      className="w-full min-h-[46px] px-3.5 py-2.5 bg-[#FCFBF8] border border-[#C5CBD4] rounded-xl font-mono tabular-nums text-sm text-[#1E2530] placeholder:text-[#8A94A6] focus:outline-none focus:border-[#2C3A52] focus:ring-2 focus:ring-[#2C3A52]/15"
                      autoComplete="cc-exp"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="card-cvv"
                      className="block text-xs font-semibold text-[#434C5E] mb-1.5"
                    >
                      {t('CVV / CVC', 'সিভিভি (CVV)')}
                    </label>
                    <input
                      id="card-cvv"
                      type="password"
                      inputMode="numeric"
                      maxLength={4}
                      value={cardCvv}
                      onChange={(e) => {
                        setCardCvv(e.target.value.replace(/\D/g, '').slice(0, 4));
                        if (validationError) setValidationError(null);
                      }}
                      placeholder="123"
                      className="w-full min-h-[46px] px-3.5 py-2.5 bg-[#FCFBF8] border border-[#C5CBD4] rounded-xl font-mono tabular-nums text-sm text-[#1E2530] placeholder:text-[#8A94A6] focus:outline-none focus:border-[#2C3A52] focus:ring-2 focus:ring-[#2C3A52]/15"
                      autoComplete="cc-csc"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="cardholder-name"
                    className="block text-xs font-semibold text-[#434C5E] mb-1.5"
                  >
                    {t('Cardholder Name', 'কার্ডধারীর নাম')}
                  </label>
                  <input
                    id="cardholder-name"
                    type="text"
                    value={cardholderName}
                    onChange={(e) => {
                      setCardholderName(e.target.value);
                      if (validationError) setValidationError(null);
                    }}
                    placeholder={t('Full name on card', 'কার্ডে থাকা পূর্ণ নাম')}
                    className="w-full min-h-[46px] px-3.5 py-2.5 bg-[#FCFBF8] border border-[#C5CBD4] rounded-xl text-sm text-[#1E2530] placeholder:text-[#8A94A6] focus:outline-none focus:border-[#2C3A52] focus:ring-2 focus:ring-[#2C3A52]/15"
                    autoComplete="cc-name"
                  />
                </div>
              </div>
            )}

            {/* Primary & Cancel Action Buttons */}
            <div className="pt-4 border-t border-[#DCE0E6] space-y-2.5">
              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full min-h-[48px] px-4 py-3 bg-[#2C3A52] hover:bg-[#1E2530] active:bg-[#161C24] text-[#FCFBF8] font-semibold rounded-xl text-sm transition-all shadow-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {submittingAction === 'pay' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <ShieldCheck className="w-4 h-4" />
                )}
                <span className="tabular-nums">
                  {submittingAction === 'pay'
                    ? t('Verifying payment...', 'পেমেন্ট যাচাই করা হচ্ছে...')
                    : isBn
                    ? `নিরাপদ পেমেন্ট সম্পন্ন করুন — ${formattedPayable}`
                    : `Confirm & Pay ${formattedPayable}`}
                </span>
              </button>

              <button
                type="button"
                disabled={isSubmitting}
                onClick={handleCancel}
                className="w-full min-h-[44px] px-4 py-2.5 bg-[#F6F4EF] hover:bg-[#EFECE6] border border-[#DCE0E6] text-[#434C5E] hover:text-[#1E2530] font-medium rounded-xl text-xs sm:text-sm transition-colors flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {submittingAction === 'cancel' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <ArrowLeft className="w-3.5 h-3.5" />
                )}
                <span>
                  {submittingAction === 'cancel'
                    ? t('Cancelling transaction...', 'লেনদেন বাতিল করা হচ্ছে...')
                    : t('Cancel and return to store', 'বাতিল করে শপে ফিরে যান')}
                </span>
              </button>
            </div>
          </form>
        </div>

        {/* Collapsible Demo / Sandbox Helper (Closed by Default) */}
        <div className="bg-[#FCFBF8] border border-[#DCE0E6] rounded-2xl overflow-hidden">
          <button
            type="button"
            onClick={() => setShowDemoHelper((prev) => !prev)}
            aria-expanded={showDemoHelper}
            className="w-full min-h-[44px] px-4 py-2.5 flex items-center justify-between text-xs font-semibold text-[#434C5E] hover:bg-[#F6F4EF] transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-2">
              <FlaskConical className="w-3.5 h-3.5 text-[#2C3A52]" />
              <span>{t('Demo / Test Helper', 'ডেমো / টেস্ট হেল্পার')}</span>
            </span>
            {showDemoHelper ? (
              <ChevronUp className="w-4 h-4 text-[#5A6475]" />
            ) : (
              <ChevronDown className="w-4 h-4 text-[#5A6475]" />
            )}
          </button>

          {showDemoHelper && (
            <div className="px-4 pb-4 pt-2 border-t border-[#DCE0E6] bg-[#F6F4EF] space-y-3">
              <p className="text-[11px] text-[#5A6475] leading-relaxed">
                {t(
                  'Sandbox test session — no real money will be charged. Use quick-fill below or test a declined payment.',
                  'এটি একটি ডেমো স্যান্ডবক্স সেশন — আসল কোনো টাকা কাটা হবে না। দ্রুত পরীক্ষার জন্য নিচের অটোফিল বা ডিক্লাইন অপশন ব্যবহার করুন।'
                )}
              </p>

              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={handleFillBkash}
                  className="min-h-[40px] px-2.5 py-2 bg-[#FCFBF8] hover:bg-[#EFECE6] border border-[#C5CBD4] rounded-lg text-xs font-semibold text-[#1E2530] cursor-pointer disabled:opacity-50"
                >
                  {t('Autofill bKash', 'বিকাশ অটোফিল')}
                </button>
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={handleFillNagad}
                  className="min-h-[40px] px-2.5 py-2 bg-[#FCFBF8] hover:bg-[#EFECE6] border border-[#C5CBD4] rounded-lg text-xs font-semibold text-[#1E2530] cursor-pointer disabled:opacity-50"
                >
                  {t('Autofill Nagad', 'নগদ অটোফিল')}
                </button>
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={handleFillVisa}
                  className="min-h-[40px] px-2.5 py-2 bg-[#FCFBF8] hover:bg-[#EFECE6] border border-[#C5CBD4] rounded-lg text-xs font-semibold text-[#1E2530] cursor-pointer disabled:opacity-50"
                >
                  {t('Autofill Visa', 'ভিসা অটোফিল')}
                </button>
              </div>

              <div className="pt-1 flex items-center justify-between gap-2 text-[11px]">
                <span className="text-[#5A6475] font-mono truncate">
                  {t('Trx:', 'ট্রানজেকশন:')} {tranId}
                </span>
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={handleSimulateFail}
                  className="px-3 py-1.5 min-h-[36px] rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 font-semibold transition-colors cursor-pointer shrink-0 disabled:opacity-50"
                >
                  {submittingAction === 'fail'
                    ? t('Simulating...', 'প্রক্রিয়াকরণ...')
                    : t('Simulate Bank Decline', 'ব্যাংক ডিক্লাইন টেস্ট')}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Minimal Security Footer */}
      <footer className="max-w-xl mx-auto w-full pt-6 text-center text-[11px] text-[#5A6475]">
        <p className="inline-flex items-center justify-center gap-1.5">
          <Lock className="w-3 h-3 text-[#2C3A52]" />
          <span>
            {t(
              'Verified SSLCommerz Payment Gateway • PCI-DSS Protected',
              'এসএসএলকমার্জ ভেরিফায়েড পেমেন্ট গেটওয়ে • পিসিআই-ডিএসএস সুরক্ষিত'
            )}
          </span>
        </p>
      </footer>
    </div>
  );
};
