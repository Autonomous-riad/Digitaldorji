import React, { useState } from 'react';
import { useRouter } from '../../context/RouterContext';
import { useTailor } from '../../context/TailorContext';
import { paymentApi } from '../../services/api';
import { evaluateCodEligibility } from '../../utils/codEligibility';
import { toast } from 'sonner';
import {
  AlertCircle,
  RotateCcw,
  Banknote,
  ArrowLeft,
  Loader2,
  ShoppingBag,
} from 'lucide-react';

interface OrderPaymentFailedProps {
  orderNumber: string;
}

export const OrderPaymentFailed: React.FC<OrderPaymentFailedProps> = ({ orderNumber }) => {
  const { navigate } = useRouter();
  const { lang, t, setActiveStep, pickupAddress, deliverySameAsPickup, deliveryAddress, shopSettings } = useTailor();
  const isBn = lang === 'bn';

  const query = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : new URLSearchParams();
  const reason = query.get('reason') || 'payment_declined';
  const rawErrorMsg = query.get('error') || '';
  const retryToken = query.get('retry_token') || '';
  const trackToken = query.get('track_token') || '';
  const orderPhone = pickupAddress?.phone || '';
  const queryDistrict = query.get('district') || '';

  const [isSwitchingCod, setIsSwitchingCod] = useState(false);
  const [isRetrying, setIsRetrying] = useState(false);
  const [codBlockedReason, setCodBlockedReason] = useState<string | null>(null);
  const [stockBlockedReason, setStockBlockedReason] = useState<string | null>(
    reason === 'out_of_stock' ? rawErrorMsg || 'out_of_stock' : null
  );

  const effectiveDistrict =
    queryDistrict ||
    (deliverySameAsPickup ? pickupAddress?.district : deliveryAddress?.district || pickupAddress?.district);
  const localCodEligibility = evaluateCodEligibility(effectiveDistrict, shopSettings?.codAllowedDistricts);
  const isCodGloballyDisabled = localCodEligibility.enabledCount === 0;
  const isCodDisabledOnPage =
    Boolean(stockBlockedReason) ||
    Boolean(codBlockedReason) ||
    isCodGloballyDisabled ||
    (!localCodEligibility.allowed && Boolean(effectiveDistrict));
  const codDisabledMessage =
    stockBlockedReason
      ? t(
          'One or more items in this order are currently out of stock.',
          'এই অর্ডারের এক বা একাধিক পণ্যের স্টক বর্তমানে শেষ হয়ে গেছে।'
        )
      : codBlockedReason || t(localCodEligibility.messageEn, localCodEligibility.messageBn);

  const isBusy = isSwitchingCod || isRetrying;
  const isCancelled = reason === 'payment_cancelled';

  const getLocalizedErrorMessage = (): string => {
    if (isCancelled) {
      return t(
        'Your order details are safe. You can retry paying online or switch to Cash on Delivery.',
        'আপনার অর্ডারের তথ্য নিরাপদ রয়েছে। আপনি চাইলে পুনরায় অনলাইনে পেমেন্ট করতে পারেন অথবা ক্যাশ অন ডেলিভারি বেছে নিতে পারেন।'
      );
    }

    if (reason === 'out_of_stock') {
      return t(
        'One or more items in this order ran out of stock before payment could be confirmed. Please check our catalog for available options.',
        'পেমেন্ট নিশ্চিত হওয়ার আগেই এই অর্ডারের এক বা একাধিক পণ্যের স্টক শেষ হয়ে গেছে। অনুগ্রহ করে ক্যাটালগ থেকে উপলব্ধ পণ্য দেখুন।'
      );
    }

    if (reason === 'validation_rejected') {
      return t(
        'We could not verify the payment confirmation with the gateway. No amount was confirmed.',
        'পেমেন্ট গেটওয়ে থেকে লেনদেন যাচাই সম্পন্ন করা যায়নি। অনুগ্রহ করে পুনরায় চেষ্টা করুন অথবা ক্যাশ অন ডেলিভারি নিন।'
      );
    }

    if (reason === 'order_not_found') {
      return t(
        'We could not locate this order reference. Please return to checkout and try again.',
        'এই অর্ডার নম্বরটি খুঁজে পাওয়া যায়নি। অনুগ্রহ করে চেকআউট পেজে ফিরে গিয়ে পুনরায় চেষ্টা করুন।'
      );
    }

    if (rawErrorMsg && !isBn && !/SSLCOMMERZ|ENV|STORE_ID|PASSWD|DATABASE|STACK|ECONN/i.test(rawErrorMsg)) {
      return rawErrorMsg;
    }

    return t(
      'Your bank or mobile wallet declined the transaction. No funds were debited.',
      'ব্যাংক বা মোবাইল ওয়ালেট থেকে লেনদেনটি প্রত্যাখ্যাত হয়েছে। আপনার অ্যাকাউন্ট থেকে কোনো টাকা কাটা হয়নি।'
    );
  };

  // Switch order to Cash on Delivery
  const handleSwitchToCod = async () => {
    if (isBusy || isCodDisabledOnPage) return;
    setIsSwitchingCod(true);
    try {
      const res = await paymentApi.initiatePayment({
        orderNumber,
        payment_method: 'cod',
        phone: orderPhone || undefined,
        retry_token: retryToken || undefined,
        ...(trackToken ? { track_token: trackToken } : {}),
      } as any);
      if (res.redirectUrl) {
        navigate(res.redirectUrl);
      } else {
        navigate(`/order/${orderNumber}/success?method=cod${trackToken ? `&track_token=${encodeURIComponent(trackToken)}` : ''}`);
      }
    } catch (err: any) {
      if (!err?.status || err.status >= 500) {
        console.error('Failed to switch to COD:', err);
      }
      const errCode = err?.code || err?.data?.code;
      const errMsg =
        (isBn ? err?.data?.errorBn : err?.data?.error) ||
        err?.message ||
        t(
          'Could not switch to Cash on Delivery. Please return to checkout.',
          'ক্যাশ অন ডেলিভারিতে পরিবর্তন করা যায়নি। অনুগ্রহ করে চেকআউটে ফিরে যান।'
        );
      if (
        errCode === 'INSUFFICIENT_STOCK_ON_RETRY' ||
        /insufficient stock|out of stock/i.test(String(errMsg))
      ) {
        setStockBlockedReason(errMsg);
      } else if (
        errCode === 'COD_NOT_AVAILABLE_FOR_DISTRICT' ||
        errCode === 'ADVANCE_PAYMENT_REQUIRED' ||
        /cash on delivery is not available|advance payment/i.test(String(errMsg))
      ) {
        setCodBlockedReason(errMsg);
      }
      toast.error(errMsg);
    } finally {
      setIsSwitchingCod(false);
    }
  };

  // Retry online payment with SSLCommerz (preserving the order's advance vs full choice)
  const handleRetryPayment = async () => {
    if (isBusy || stockBlockedReason) return;
    setIsRetrying(true);
    try {
      const requestedRetryType = query.get('advance_type') === 'advance' ? 'advance' : undefined;
      const res = await paymentApi.initiatePayment({
        orderNumber,
        phone: orderPhone || undefined,
        retry_token: retryToken || undefined,
        ...(requestedRetryType ? { advance_type: requestedRetryType } : {}),
      });

      if (res.GatewayPageURL) {
        window.location.href = res.GatewayPageURL;
      } else {
        toast.error(
          t(
            'Could not launch payment gateway. Please try Cash on Delivery.',
            'পেমেন্ট গেটওয়ে চালু করা যায়নি। ক্যাশ অন ডেলিভারি চেষ্টা করুন।'
          )
        );
      }
    } catch (err: any) {
      const errCode = err?.code || err?.data?.code;
      const errMsg =
        (isBn ? err?.data?.errorBn : err?.data?.error) ||
        err?.message ||
        t('Error initializing payment gateway.', 'পেমেন্ট গেটওয়ে চালু করতে ত্রুটি হয়েছে।');
      if (errCode === 'INSUFFICIENT_STOCK_ON_RETRY') {
        setStockBlockedReason(errMsg);
      }
      toast.error(errMsg);
    } finally {
      setIsRetrying(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto space-y-5 py-6 px-3.5 sm:px-4 pb-24 text-[#1E2530]">
      <div className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-5 sm:p-7 text-center space-y-5 shadow-xs">
        <div className="w-14 h-14 bg-red-50 text-red-700 border border-red-200 rounded-2xl flex items-center justify-center mx-auto">
          <AlertCircle className="w-8 h-8" />
        </div>

        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-red-700">
            {isCancelled ? t('Payment Cancelled', 'পেমেন্ট বাতিল হয়েছে') : t('Payment Unsuccessful', 'পেমেন্ট সম্পন্ন হয়নি')}
          </p>

          <h1 className="text-2xl sm:text-3xl font-bold font-serif-title text-[#1E2530]">
            {isCancelled
              ? t('Transaction Cancelled', 'আপনি লেনদেনটি বাতিল করেছেন')
              : t('Payment Could Not Be Completed', 'পেমেন্ট প্রক্রিয়াকরণ করা সম্ভব হয়নি')}
          </h1>

          <p className="text-xs sm:text-sm text-[#434C5E] max-w-md mx-auto leading-relaxed">
            {getLocalizedErrorMessage()}
          </p>
        </div>

        <div className="px-4 py-2.5 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6] text-xs inline-flex items-center gap-2">
          <span className="text-[#5A6475] font-medium">{t('Order Reference:', 'অর্ডার রেফারেন্স:')}</span>
          <strong className="font-mono tabular-nums text-[#2C3A52]">{orderNumber}</strong>
        </div>

        {/* Recovery Options Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-left pt-4 border-t border-[#DCE0E6]">
          {/* Retry Online Payment */}
          <div className="p-4 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6] space-y-3 flex flex-col justify-between">
            <div className="space-y-1">
              <span className="text-xs sm:text-sm font-bold text-[#1E2530] flex items-center gap-1.5">
                <RotateCcw className="w-4 h-4 text-[#2C3A52] shrink-0" />
                {t('Retry Online Payment', 'পুনরায় অনলাইনে চেষ্টা করুন')}
              </span>
              <p className="text-xs text-[#5A6475] leading-relaxed">
                {t(
                  'Try again with bKash, Nagad, Rocket, or Visa/Mastercard.',
                  'বিকাশ, নগদ, রকেট অথবা ভিসা/মাস্টারকার্ড দিয়ে পুনরায় পেমেন্ট করুন।'
                )}
              </p>
            </div>
            <button
              type="button"
              disabled={isBusy || Boolean(stockBlockedReason)}
              onClick={handleRetryPayment}
              className="w-full min-h-[46px] px-4 py-2.5 bg-[#2C3A52] hover:bg-[#1E2530] text-[#FCFBF8] font-semibold rounded-xl text-xs sm:text-sm flex items-center justify-center gap-1.5 cursor-pointer shadow-xs transition-colors disabled:opacity-55 disabled:cursor-not-allowed"
            >
              {isRetrying ? <Loader2 className="w-4 h-4 animate-spin" /> : <RotateCcw className="w-4 h-4" />}
              <span>
                {stockBlockedReason
                  ? t('Out of Stock', 'স্টক শেষ')
                  : t('Retry Payment', 'পুনরায় পেমেন্ট করুন')}
              </span>
            </button>
          </div>

          {/* Switch to COD */}
          <div
            className={`p-4 rounded-xl border space-y-3 flex flex-col justify-between ${
              isCodDisabledOnPage
                ? 'bg-[#F6F4EF] border-[#DCE0E6] opacity-75'
                : 'bg-[#EFECE6]/70 border-[#C5CBD4]'
            }`}
          >
            <div className="space-y-1">
              <span className="text-xs sm:text-sm font-bold text-[#1E2530] flex items-center gap-1.5">
                <Banknote className="w-4 h-4 text-[#2C3A52] shrink-0" />
                {t('Switch to Cash on Delivery', 'ক্যাশ অন ডেলিভারি নিন')}
              </span>
              <p className={`text-xs leading-relaxed ${isCodDisabledOnPage ? 'text-[#7A4704] font-medium' : 'text-[#5A6475]'}`}>
                {isCodDisabledOnPage
                  ? codDisabledMessage
                  : t(
                      'Confirm your order now and pay cash when your order is delivered.',
                      'এখনই অর্ডারটি কনফার্ম করুন এবং পোশাক হাতে পাওয়ার পর নগদ পরিশোধ করুন।'
                    )}
              </p>
            </div>
            <button
              type="button"
              disabled={isBusy || isCodDisabledOnPage}
              onClick={handleSwitchToCod}
              className="w-full min-h-[46px] px-4 py-2.5 bg-[#FCFBF8] hover:bg-[#F6F4EF] border border-[#2C3A52] text-[#2C3A52] font-semibold rounded-xl text-xs sm:text-sm flex items-center justify-center gap-1.5 cursor-pointer transition-colors disabled:opacity-55 disabled:cursor-not-allowed"
            >
              {isSwitchingCod ? <Loader2 className="w-4 h-4 animate-spin" /> : <Banknote className="w-4 h-4" />}
              <span>
                {isCodDisabledOnPage
                  ? codBlockedReason
                    ? t('Pure COD Unavailable', 'সম্পূর্ণ COD প্রযোজ্য নয়')
                    : t('COD Unavailable for District', 'এই জেলায় COD বন্ধ রয়েছে')
                  : t('Confirm with COD', 'ক্যাশ অন ডেলিভারি কনফার্ম করুন')}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Navigation Links */}
      <div className="flex flex-wrap items-center justify-center gap-4 text-xs sm:text-sm">
        <button
          type="button"
          onClick={() => {
            setActiveStep('checkout');
            navigate('/order/review');
          }}
          className="min-h-[44px] px-3 text-[#2C3A52] hover:text-[#1E2530] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{t('Return to Checkout Review', 'অর্ডার রিভিউতে ফিরে যান')}</span>
        </button>

        <span className="text-[#C5CBD4]" aria-hidden="true">•</span>

        <button
          type="button"
          onClick={() => {
            setActiveStep('catalog');
            navigate('/catalog');
          }}
          className="min-h-[44px] px-3 text-[#5A6475] hover:text-[#1E2530] font-medium inline-flex items-center gap-1.5 cursor-pointer"
        >
          <ShoppingBag className="w-4 h-4" />
          <span>{t('Browse Catalog', 'ক্যাটালগে যান')}</span>
        </button>
      </div>
    </div>
  );
};
