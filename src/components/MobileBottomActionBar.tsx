import React from 'react';
import { useTailor } from '../context/TailorContext';
import { ArrowRight, Lock, ShoppingBag } from 'lucide-react';
import { ViewportPortal } from './common/ViewportPortal';
import { formatBDT, toBengaliNumerals } from '../utils/currency';

interface MobileBottomActionBarProps {
  step: 'customize' | 'measurements' | 'pickup_details' | 'checkout';
  onNext?: () => void;
  onAddToCart?: () => void;
  addToCartLabel?: string;
  isProcessing?: boolean;
  overrideAmount?: number;
  overrideSummaryLabel?: string;
  primaryCtaLabel?: string;
}

export const MobileBottomActionBar: React.FC<MobileBottomActionBarProps> = ({
  step,
  onNext,
  onAddToCart,
  addToCartLabel,
  isProcessing = false,
  overrideAmount,
  overrideSummaryLabel,
  primaryCtaLabel,
}) => {
  const {
    lang,
    t,
    activeGarment,
    fabricDetails,
    measurementMethod,
    referenceClothDetails,
    calculatePricing,
    setActiveStep,
    submitOrder,
  } = useTailor();

  if (!activeGarment) return null;

  const pricing = calculatePricing();
  const isShopFabric = fabricDetails.fabricSource === 'shop_fabric';
  const isSampleRunnerActive =
    measurementMethod === 'reference_sample' &&
    referenceClothDetails.pickupMode !== 'photo_only' &&
    !referenceClothDetails.usePhotoAndDimensionsOnly;
  const hasPickupStep = !isShopFabric || isSampleRunnerActive;
  const displayAmount =
    typeof overrideAmount === 'number'
      ? overrideAmount
      : step === 'customize' || step === 'measurements'
      ? Math.max(0, pricing.basePrice + pricing.customizationTotal + pricing.fabricCost + pricing.liningFee)
      : pricing.grandTotal;
  const formattedAmount = formatBDT(displayAmount, { useBanglaNumerals: lang === 'bn' });
  const formattedDays = lang === 'bn' ? toBengaliNumerals(pricing.estimatedDays) : String(pricing.estimatedDays);

  const handleNextClick = () => {
    if (onNext) {
      onNext();
      return;
    }

    if (step === 'customize') {
      setActiveStep('measurements');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (step === 'measurements') {
      setActiveStep('pickup_details');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (step === 'pickup_details') {
      setActiveStep('checkout');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (step === 'checkout') {
      import('canvas-confetti')
        .then(({ default: confetti }) => {
          confetti({
            particleCount: 90,
            spread: 80,
            origin: { y: 0.6 },
          });
        })
        .catch(() => {});
      submitOrder();
    }
  };

  return (
    <ViewportPortal lockScroll={false}>
      <div className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#FCFBF8]/96 backdrop-blur-md border-t border-[#DCE0E6] px-3 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] shadow-[0_-4px_16px_rgba(30,37,48,0.06)]">
        <div className="flex items-center justify-between gap-2 max-w-md mx-auto">
          {/* Left Side: Summary / Price */}
          <div className="flex flex-col min-w-0 shrink-0 pr-0.5">
            <span className="text-[10.5px] text-[#434C5E] uppercase tracking-wider font-bold truncate max-w-[125px] min-[410px]:max-w-[155px]">
              {overrideSummaryLabel
                ? overrideSummaryLabel
                : step === 'checkout' || step === 'pickup_details'
                ? t('Total', 'মোট বিল')
                : t('Garment & Style', 'পোশাক ও স্টাইল')}
            </span>
            <div className="flex items-baseline gap-1.5 mt-0.5">
              <span className="text-base min-[380px]:text-lg font-black text-[#1E2530] font-mono tabular-nums leading-none whitespace-nowrap">
                {formattedAmount}
              </span>
              <span className="text-[10.5px] text-[#2C3A52] font-semibold font-mono tabular-nums whitespace-nowrap">
                · {formattedDays}{t('d', ' দিন')}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 flex-1 justify-end min-w-0">
            {/* Optional Add to Cart button on Step 2, Step 4, or Step 1 when editing */}
            {(step === 'customize' || step === 'measurements' || step === 'checkout') && onAddToCart && (
              <button
                type="button"
                disabled={isProcessing}
                onClick={onAddToCart}
                className="w-11 h-11 px-0 min-[410px]:w-auto min-[410px]:px-3 bg-[#EFECE6] hover:bg-[#E2DDD4] text-[#1E2530] rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer shrink-0 border border-[#C5CBD4] whitespace-nowrap disabled:opacity-50"
                title={addToCartLabel || t('Add to Cart', 'কার্টে যোগ করুন')}
                aria-label={addToCartLabel || t('Add to Cart', 'কার্টে যোগ করুন')}
              >
                <ShoppingBag className="w-4 h-4 text-[#2C3A52] shrink-0" />
                <span className="hidden min-[410px]:inline">{addToCartLabel || t('Cart', 'কার্ট')}</span>
              </button>
            )}

            {/* Right Side: Big Primary Action Button */}
            <button
              type="button"
              disabled={isProcessing}
              onClick={handleNextClick}
              className="flex-1 min-w-0 max-w-[205px] h-11 px-3 bg-[#2C3A52] hover:bg-[#1F2A3D] active:bg-[#161F2E] text-[#FCFBF8] rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all shadow-xs active:scale-[0.98] duration-100 ease-out cursor-pointer disabled:opacity-50 border border-[#243044] whitespace-nowrap"
            >
              {step === 'customize' && (
                <>
                  <span className="truncate">{t('Fit & Size', 'মাপ ও সাইজ')}</span>
                  <ArrowRight className="w-4 h-4 text-white shrink-0" />
                </>
              )}
              {step === 'measurements' && (
                <>
                  <span className="truncate">
                    {hasPickupStep
                      ? t('Pickup & Delivery', 'পিকআপ ও ঠিকানা')
                      : t('Delivery Details', 'ডেলিভারি ঠিকানা')}
                  </span>
                  <ArrowRight className="w-4 h-4 text-white shrink-0" />
                </>
              )}
              {step === 'pickup_details' && (
                <>
                  <span className="truncate">{t('Review & Pay', 'অর্ডার রিভিউ')}</span>
                  <ArrowRight className="w-4 h-4 text-white shrink-0" />
                </>
              )}
              {step === 'checkout' && (
                <>
                  <Lock className="w-3.5 h-3.5 text-white shrink-0" />
                  <span className="truncate">
                    {isProcessing
                      ? t('Placing...', 'অর্ডার হচ্ছে...')
                      : primaryCtaLabel || t('Place Order', 'অর্ডার করুন')}
                  </span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </ViewportPortal>
  );
};
