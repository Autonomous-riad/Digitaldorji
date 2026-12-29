import React from 'react';
import { useTailor, WizardStep } from '../context/TailorContext';
import { useReadyMadeCart } from '../context/ReadyMadeCartContext';
import { ArrowLeft, Scissors, Ruler, Truck, CheckCircle2, Home, Check } from 'lucide-react';
import { formatBDT, toBengaliNumerals } from '../utils/currency';
import { validateGarmentMeasurements } from '../utils/measurementConverter';
import { toast } from 'sonner';

export const MobileOrderStepBar: React.FC = () => {
  const {
    lang,
    activeStep,
    setActiveStep,
    activeGarment,
    fabricDetails,
    measurementMethod,
    measurements,
    referenceClothDetails,
    maxReachedWizardStep,
    wizardEntryOrigin,
    editingCartItemId,
    setEditingCartItemId,
    exitWizardToEntry,
    validateWizardStep,
    t,
  } = useTailor();
  const { setIsCartOpen } = useReadyMadeCart();

  const isOrderingStep = ['customize', 'measurements', 'pickup_details', 'checkout'].includes(activeStep);

  if (!isOrderingStep || !activeGarment) {
    return null;
  }

  const isShopFabric = fabricDetails.fabricSource === 'shop_fabric';
  const isSampleRunnerActive =
    measurementMethod === 'reference_sample' &&
    referenceClothDetails.pickupMode !== 'photo_only' &&
    !referenceClothDetails.usePhotoAndDimensionsOnly;
  const hasPickupStep = !isShopFabric || isSampleRunnerActive;
  const fmtNum = (n: number | string) => (lang === 'bn' ? toBengaliNumerals(n) : String(n));
  const steps: { id: WizardStep; shortEn: string; shortBn: string; labelEn: string; labelBn: string; num: number; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'customize', shortEn: 'Style', shortBn: 'স্টাইল', labelEn: 'Style', labelBn: 'স্টাইল', num: 1, icon: Scissors },
    { id: 'measurements', shortEn: 'Fit', shortBn: 'মাপ', labelEn: 'Fit / Size', labelBn: 'মাপ ও সাইজ', num: 2, icon: Ruler },
    {
      id: 'pickup_details',
      shortEn: hasPickupStep ? 'Pickup' : 'Delivery',
      shortBn: hasPickupStep ? 'পিকআপ' : 'ডেলিভারি',
      labelEn: hasPickupStep ? 'Pickup & Delivery' : 'Fabric & Delivery',
      labelBn: hasPickupStep ? 'পিকআপ ও ডেলিভারি' : 'কাপড় ও ডেলিভারি',
      num: 3,
      icon: hasPickupStep ? Truck : Home,
    },
    { id: 'checkout', shortEn: 'Review', shortBn: 'রিভিউ', labelEn: 'Review', labelBn: 'রিভিউ', num: 4, icon: CheckCircle2 },
  ];

  const currentIdx = steps.findIndex((s) => s.id === activeStep);
  const maxUnlockedIdx = Math.max(currentIdx, maxReachedWizardStep);
  const progressPercent = ((currentIdx + 1) / steps.length) * 100;

  const handleBackClick = () => {
    if (activeStep === 'customize') {
      const shouldReopenCart = Boolean(editingCartItemId) || wizardEntryOrigin === 'cart_edit';
      if (editingCartItemId) {
        setEditingCartItemId(null);
      }
      exitWizardToEntry();
      if (shouldReopenCart) {
        setIsCartOpen(true);
      }
      return;
    }
    if (activeStep === 'measurements') {
      setActiveStep('customize');
    } else if (activeStep === 'pickup_details') {
      setActiveStep('measurements');
    } else if (activeStep === 'checkout') {
      setActiveStep('pickup_details');
    } else {
      exitWizardToEntry();
    }
  };

  const handleStepJump = (targetStep: WizardStep, targetIdx: number) => {
    if (targetStep === activeStep) return;
    if (targetIdx > currentIdx) {
      const currentWizard = activeStep as WizardStep;
      if (!validateWizardStep(currentWizard)) {
        return;
      }
      // Prevent skipping past Fit/Measurements (idx 1) from Step 1 when measurements are invalid
      if (targetIdx > 1 && currentWizard !== 'measurements') {
        const measCheck = validateGarmentMeasurements({
          garment: activeGarment,
          measurementMethod,
          measurements,
        });
        if (!measCheck.valid) {
          const firstErr = measCheck.invalidFields[0];
          toast.error(
            firstErr
              ? lang === 'bn'
                ? firstErr.errorBn
                : firstErr.errorEn
              : t(
                  'Please complete valid measurements before continuing.',
                  'পরবর্তী ধাপে যাওয়ার আগে সঠিক মাপ দিন।'
                )
          );
          setActiveStep('measurements');
          return;
        }
      }
    }
    setActiveStep(targetStep);
  };

  return (
    <div className="sticky top-14 sm:top-16 z-30 bg-[#FCFBF8]/95 backdrop-blur-md border border-[#DCE0E6] shadow-xs mb-2 sm:mb-2.5 rounded-lg sm:rounded-xl overflow-hidden transition-all">
      {/* MOBILE: Ultra-slim single-row compact step bar */}
      <div className="sm:hidden flex items-center justify-between gap-1 px-1.5 py-1">
        <button
          type="button"
          onClick={handleBackClick}
          aria-label={t('Previous step', 'আগের ধাপ')}
          className="w-6 h-6 flex items-center justify-center rounded-md bg-[#EFECE6] hover:bg-[#E8ECF2] text-[#1E2530] border border-[#C5CBD4] shrink-0 cursor-pointer active:scale-95 transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2C3A52]/30"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
        </button>

        {/* Single-row step jump buttons: active step shows label inline, visited steps stay unlocked */}
        <nav
          aria-label={t('Order steps', 'অর্ডার ধাপসমূহ')}
          className="flex items-center gap-1 flex-1 justify-center min-w-0"
        >
          {steps.map((step, idx) => {
            const isActive = step.id === activeStep;
            const isCompleted = idx < currentIdx;
            const isUnlocked = idx <= maxUnlockedIdx;

            return (
              <button
                key={step.id}
                type="button"
                disabled={!isUnlocked}
                onClick={() => {
                  if (isUnlocked) handleStepJump(step.id, idx);
                }}
                aria-current={isActive ? 'step' : undefined}
                aria-label={`${step.num}. ${t(step.labelEn, step.labelBn)}`}
                className={`h-6 rounded-md text-[11px] font-semibold leading-none transition-all flex items-center justify-center gap-1 min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2C3A52]/30 ${
                  isActive
                    ? 'bg-[#2C3A52] text-[#FCFBF8] px-2 shadow-2xs max-w-full overflow-hidden'
                    : isUnlocked
                    ? 'bg-[#E8ECF2] text-[#1E2530] border border-[#C5CBD4] w-6 cursor-pointer hover:bg-[#DCE0E6] shrink-0'
                    : 'bg-[#F6F4EF] text-[#6E7787] border border-[#DCE0E6] w-6 cursor-not-allowed shrink-0'
                }`}
              >
                <span className="font-mono tabular-nums font-bold text-[11px] leading-none flex items-center justify-center shrink-0">
                  {isCompleted ? <Check className="w-2.5 h-2.5" /> : fmtNum(step.num)}
                </span>
                {isActive && (
                  <span className="text-[11px] font-bold leading-none whitespace-nowrap truncate max-w-[110px]">
                    {t(step.shortEn, step.shortBn)}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Compact Garment Thumbnail & Step Counter */}
        <div className="flex items-center gap-1 shrink-0 pl-0.5">
          <img
            src={activeGarment.image}
            alt={activeGarment.nameEn}
            className="w-5 h-5 rounded-md object-cover border border-[#C5CBD4]"
            referrerPolicy="no-referrer"
          />
          <span className="text-[11px] font-mono tabular-nums font-bold leading-none text-[#2C3A52]">
            {fmtNum(currentIdx + 1)}/{fmtNum(4)}
          </span>
        </div>
      </div>

      {/* DESKTOP / TABLET: Slim single-row bar with garment context + unlocked step jumping */}
      <div className="hidden sm:flex items-center justify-between gap-2 px-3 py-1">
        <div className="flex items-center gap-2 min-w-0 shrink-0">
          <button
            type="button"
            onClick={handleBackClick}
            className="flex items-center gap-1 text-xs font-bold leading-tight text-[#1E2530] hover:text-[#2C3A52] active:scale-95 transition-all cursor-pointer py-0.5 px-2 rounded-md bg-[#EFECE6] hover:bg-[#E8ECF2] shrink-0 border border-[#C5CBD4] whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2C3A52]/30"
          >
            <ArrowLeft className="w-3 h-3" />
            <span>{t('Back', 'পেছনে')}</span>
          </button>

          <div className="hidden lg:flex items-center gap-1.5 min-w-0">
            <img
              src={activeGarment.image}
              alt={activeGarment.nameEn}
              className="w-6 h-6 rounded-md object-cover border border-[#C5CBD4] shrink-0"
              referrerPolicy="no-referrer"
            />
            <div className="flex items-center gap-1.5 text-xs text-[#1E2530] min-w-0">
              <span className="font-bold truncate max-w-[160px]">
                {t(activeGarment.nameEn, activeGarment.nameBn)}
              </span>
              <span aria-hidden="true" className="text-[#9BA3B0]">·</span>
              <span className="font-mono tabular-nums font-semibold text-[#2C3A52] shrink-0">
                {formatBDT(activeGarment.basePrice, { useBanglaNumerals: lang === 'bn' })}
              </span>
            </div>
          </div>
        </div>

        <nav
          aria-label={t('Order steps', 'অর্ডার ধাপসমূহ')}
          className="grid grid-cols-4 gap-1.5 flex-1 min-w-0 max-w-2xl"
        >
          {steps.map((step, idx) => {
            const isActive = step.id === activeStep;
            const isCompleted = idx < currentIdx;
            const isUnlocked = idx <= maxUnlockedIdx;

            return (
              <button
                key={step.id}
                type="button"
                onClick={() => {
                  if (isUnlocked) handleStepJump(step.id, idx);
                }}
                disabled={!isUnlocked}
                aria-current={isActive ? 'step' : undefined}
                className={`flex items-center justify-center gap-1 py-0.5 px-1.5 rounded-md text-xs font-semibold leading-tight transition-all min-w-0 w-full overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2C3A52]/30 ${
                  isActive
                    ? 'bg-[#2C3A52] text-[#FCFBF8] shadow-2xs border border-[#243044]'
                    : isUnlocked
                    ? 'bg-[#E8ECF2] text-[#1E2530] border border-[#C5CBD4] cursor-pointer hover:bg-[#DCE0E6]'
                    : 'text-[#6E7787] cursor-not-allowed bg-[#F6F4EF] border border-[#DCE0E6]'
                }`}
              >
                <span
                  className={`w-3.5 h-3.5 rounded-full flex items-center justify-center text-[10px] font-mono tabular-nums font-bold leading-none shrink-0 ${
                    isActive
                      ? 'bg-[#FCFBF8] text-[#2C3A52]'
                      : isCompleted
                      ? 'bg-[#2C3A52] text-[#FCFBF8]'
                      : isUnlocked
                      ? 'bg-[#FCFBF8] text-[#1E2530] border border-[#C5CBD4]'
                      : 'bg-[#DCE0E6] text-[#434C5E]'
                  }`}
                >
                  {isCompleted ? '✓' : fmtNum(step.num)}
                </span>
                <span className="min-w-0 whitespace-normal break-words leading-tight text-left">
                  {t(step.labelEn, step.labelBn)}
                </span>
              </button>
            );
          })}
        </nav>

        <span className="text-xs font-mono tabular-nums font-bold leading-none text-[#2C3A52] shrink-0">
          {fmtNum(currentIdx + 1)}/{fmtNum(4)}
        </span>
      </div>

      {/* Slim Bottom Progress Hairline */}
      <div className="w-full h-0.5 bg-[#E8ECF2]">
        <div
          className="h-full bg-[#2C3A52] transition-all duration-300 ease-out"
          style={{ width: `${progressPercent}%` }}
        />
      </div>
    </div>
  );
};
