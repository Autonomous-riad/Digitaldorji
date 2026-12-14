import React from 'react';
import { useTailor, WizardStep } from '../context/TailorContext';
import { useReadyMadeCart } from '../context/ReadyMadeCartContext';
import { ArrowLeft, Scissors, Ruler, Truck, CheckCircle2, Home, Check } from 'lucide-react';
import { formatBDT, toBengaliNumerals } from '../utils/currency';

export const MobileOrderStepBar: React.FC = () => {
  const {
    lang,
    activeStep,
    setActiveStep,
    activeGarment,
    fabricDetails,
    measurementMethod,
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
    }
    setActiveStep(targetStep);
  };

  return (
    <div className="sticky top-14 sm:top-16 z-30 bg-[#FCFBF8]/95 backdrop-blur-md border border-[#DCE0E6] shadow-xs mb-3 sm:mb-4 rounded-xl sm:rounded-2xl overflow-hidden transition-all">
      {/* MOBILE: Slim single-row compact step bar (~44px total height) */}
      <div className="sm:hidden flex items-center justify-between gap-1.5 px-2 py-1.5">
        <button
          type="button"
          onClick={handleBackClick}
          aria-label={t('Previous step', 'আগের ধাপ')}
          className="min-w-[34px] min-h-[34px] flex items-center justify-center rounded-lg bg-[#EFECE6] hover:bg-[#E8ECF2] text-[#1E2530] border border-[#C5CBD4] shrink-0 cursor-pointer active:scale-95 transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2C3A52]/30"
        >
          <ArrowLeft className="w-4 h-4" />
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
                className={`min-h-[34px] rounded-lg text-xs font-semibold transition-all flex items-center justify-center gap-1 min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2C3A52]/30 ${
                  isActive
                    ? 'bg-[#2C3A52] text-[#FCFBF8] px-2.5 shadow-2xs max-w-full overflow-hidden'
                    : isUnlocked
                    ? 'bg-[#E8ECF2] text-[#1E2530] border border-[#C5CBD4] w-[34px] cursor-pointer hover:bg-[#DCE0E6] shrink-0'
                    : 'bg-[#F6F4EF] text-[#6E7787] border border-[#DCE0E6] w-[30px] cursor-not-allowed shrink-0'
                }`}
              >
                <span className="font-mono tabular-nums font-bold text-[11px] leading-none flex items-center justify-center shrink-0">
                  {isCompleted ? <Check className="w-3 h-3" /> : fmtNum(step.num)}
                </span>
                {isActive && (
                  <span className="text-[11px] font-bold leading-tight whitespace-normal break-words text-left max-w-[110px]">
                    {t(step.shortEn, step.shortBn)}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Compact Garment Thumbnail & Step Counter */}
        <div className="flex items-center gap-1.5 shrink-0 pl-0.5">
          <img
            src={activeGarment.image}
            alt={activeGarment.nameEn}
            className="w-7 h-7 rounded-lg object-cover border border-[#C5CBD4]"
            referrerPolicy="no-referrer"
          />
          <span className="text-[11px] font-mono tabular-nums font-bold text-[#2C3A52]">
            {fmtNum(currentIdx + 1)}/{fmtNum(4)}
          </span>
        </div>
      </div>

      {/* DESKTOP / TABLET: Clean balanced single-row bar with garment context + unlocked step jumping */}
      <div className="hidden sm:flex items-center justify-between gap-3 px-4 py-2.5">
        <div className="flex items-center gap-3 min-w-0 shrink-0">
          <button
            type="button"
            onClick={handleBackClick}
            className="min-h-[36px] flex items-center gap-1.5 text-xs font-bold text-[#1E2530] hover:text-[#2C3A52] active:scale-95 transition-all cursor-pointer py-1.5 px-3 rounded-lg bg-[#EFECE6] hover:bg-[#E8ECF2] shrink-0 border border-[#C5CBD4] whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2C3A52]/30"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{t('Back', 'পেছনে')}</span>
          </button>

          <div className="hidden lg:flex items-center gap-2 min-w-0">
            <img
              src={activeGarment.image}
              alt={activeGarment.nameEn}
              className="w-7 h-7 rounded-lg object-cover border border-[#C5CBD4] shrink-0"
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
          className="grid grid-cols-4 gap-2 flex-1 min-w-0 max-w-2xl"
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
                className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg text-xs font-semibold transition-all min-h-[36px] min-w-0 w-full overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2C3A52]/30 ${
                  isActive
                    ? 'bg-[#2C3A52] text-[#FCFBF8] shadow-2xs border border-[#243044]'
                    : isUnlocked
                    ? 'bg-[#E8ECF2] text-[#1E2530] border border-[#C5CBD4] cursor-pointer hover:bg-[#DCE0E6]'
                    : 'text-[#6E7787] cursor-not-allowed bg-[#F6F4EF] border border-[#DCE0E6]'
                }`}
              >
                <span
                  className={`w-4 h-4 rounded-full flex items-center justify-center text-[10px] font-mono tabular-nums font-bold shrink-0 ${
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

        <span className="text-xs font-mono tabular-nums font-bold text-[#2C3A52] shrink-0">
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
