import React, { Suspense, useEffect, useState, useRef } from 'react';
import { useTailor } from '../context/TailorContext';
import { useRouter } from '../context/RouterContext';
import { useAuth } from '../context/AuthContext';
import { paymentApi } from '../services/api';
import { lazyNamed } from '../utils/lazyWithRetry';
import { MobileBottomActionBar } from './MobileBottomActionBar';
import { ViewportPortal } from './common/ViewportPortal';
import { Analytics } from '../utils/analytics';
import { toast } from 'sonner';
import { BANGLADESH_DIVISIONS, getDistrictById } from '../data/bangladeshGeo';
import { formatBDT, toBengaliNumerals } from '../utils/currency';
import { evaluateCodEligibility } from '../utils/codEligibility';
import { evaluateAreaServiceability } from '../utils/areaAvailability';
import { AreaUnavailableBanner } from './common/AreaUnavailableBanner';
import { calculateDirectShopFabricAdvance } from '../utils/shopFabricAdvance';
import { resolveDeliveryPricing, resolveEstimatedDeliveryDays } from '../utils/geoDistance';
import {
  ManualAdvanceFallbackPanel,
  type ManualAdvanceConfig,
  type PendingGatewayFallbackState,
} from './payment/ManualAdvanceFallbackPanel';
import {
  getStoredMeasurementInch,
  resolveGarmentMeasurementFields,
  validateGarmentMeasurements,
} from '../utils/measurementConverter';
import {
  Wallet,
  Banknote,
  Truck,
  ShieldCheck,
  ArrowLeft,
  Check,
  Tag,
  Ruler,
  Package,
  Sparkles,
  Lock,
  ArrowRight,
  Receipt,
  Layers,
  UserCheck,
  AlertCircle,
  ShoppingBag,
  Plus,
  X,
  ChevronDown,
  ChevronUp,
  Camera,
  User,
} from 'lucide-react';
import { useReadyMadeCart } from '../context/ReadyMadeCartContext';

const CustomerAuthModal = lazyNamed(
  () => import('./customer/CustomerAuthModal'),
  'CustomerAuthModal'
);

const normalizePhoneDigits = (val: string) =>
  val
    .replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d)))
    .replace(/[\s\-()]/g, '');

const isValidBdPhone = (val?: string) => {
  if (!val) return false;
  const normalized = normalizePhoneDigits(val).replace(/^\+?88/, '');
  return /^01[3-9]\d{8}$/.test(normalized);
};

export const CheckoutReview: React.FC = () => {
  const {
    t,
    lang,
    activeGarment,
    selectedShopFabric,
    measurementMethod,
    measurements,
    selectedSizePreset,
    referenceClothDetails,
    selectedCustomizations,
    stitchingSpecs,
    fabricDetails,
    pickupAddress,
    deliverySameAsPickup,
    deliveryAddress,
    deliveryUrgency,
    paymentMethod,
    setPaymentMethod,
    appliedPromoCode,
    applyPromo,
    removePromo,
    calculatePricing,
    buildOrderObject,
    submitOrder,
    editingCartItemId,
    setEditingCartItemId,
    clearActiveWizardDraft,
    setActiveStep,
    shopSettings,
  } = useTailor();

  const { addTailoredGarmentToCart, setIsCartOpen, cartCount } = useReadyMadeCart();
  const { navigate } = useRouter();
  const { user, isLoggedInCustomer } = useAuth();
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [showPostAddModal, setShowPostAddModal] = useState(false);
  const [postAddUpdated, setPostAddUpdated] = useState(false);
  const [showAllMeasurements, setShowAllMeasurements] = useState(false);

  const [promoInput, setPromoInput] = useState('');
  const promoInputRef = useRef<HTMLInputElement>(null);
  const [promoFeedback, setPromoFeedback] = useState<{ success: boolean; message: string } | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [paymentConfig, setPaymentConfig] = useState<{
    onlineGatewayAvailable: boolean;
    manualAdvance: ManualAdvanceConfig;
  } | null>(null);
  const [gatewayFallback, setGatewayFallback] = useState<PendingGatewayFallbackState | null>(null);
  const [preferManualAdvance, setPreferManualAdvance] = useState(false);
  const pendingOrderRef = useRef<any>(null);

  useEffect(() => {
    let active = true;
    paymentApi
      .getConfig()
      .then((cfg) => {
        if (!active) return;
        setPaymentConfig({
          onlineGatewayAvailable: cfg.onlineGatewayAvailable,
          manualAdvance: cfg.manualAdvance,
        });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const isPhotoOnlySample =
    measurementMethod === 'reference_sample' &&
    (referenceClothDetails.pickupMode === 'photo_only' || Boolean(referenceClothDetails.usePhotoAndDimensionsOnly));
  const isSampleRunnerActive =
    measurementMethod === 'reference_sample' && !isPhotoOnlySample;
  const needsPickup = fabricDetails.fabricSource === 'customer_provided' || isSampleRunnerActive;
  const isSeparateDelivery = needsPickup && !deliverySameAsPickup;
  const effectiveDelivery = isSeparateDelivery ? deliveryAddress : pickupAddress;

  const isShopFabricOrder = fabricDetails.fabricSource === 'shop_fabric';
  const codEligibility = evaluateCodEligibility(
    effectiveDelivery?.district,
    shopSettings?.codAllowedDistricts
  );
  const isCodAllowed = codEligibility.allowed;

  const pickupAreaAvailability = evaluateAreaServiceability(
    {
      district: pickupAddress?.district,
      thana: pickupAddress?.thana,
      area: pickupAddress?.area,
      localZoneId: pickupAddress?.freePickupZoneId || pickupAddress?.oxygenZoneId,
      lat: pickupAddress?.customerLat,
      lng: pickupAddress?.customerLng,
    },
    shopSettings
  );
  const deliveryAreaAvailability = isSeparateDelivery
    ? evaluateAreaServiceability(
        {
          district: effectiveDelivery?.district,
          thana: effectiveDelivery?.thana,
          area: effectiveDelivery?.area,
          localZoneId: effectiveDelivery?.freePickupZoneId || effectiveDelivery?.oxygenZoneId,
          lat: effectiveDelivery?.customerLat,
          lng: effectiveDelivery?.customerLng,
        },
        shopSettings
      )
    : pickupAreaAvailability;
  const isReviewAreaBlocked =
    !pickupAreaAvailability.allowed || !deliveryAreaAvailability.allowed;
  const blockedReviewAreaResult = !pickupAreaAvailability.allowed
    ? pickupAreaAvailability
    : deliveryAreaAvailability;

  const livePricing = activeGarment ? calculatePricing() : null;
  const reviewDeliveryTier = resolveDeliveryPricing({
    district: effectiveDelivery?.district,
    thana: effectiveDelivery?.thana,
    area: effectiveDelivery?.area,
    freePickupZoneId: effectiveDelivery?.freePickupZoneId,
    oxygenZoneId: effectiveDelivery?.oxygenZoneId,
    customerLat: effectiveDelivery?.customerLat,
    customerLng: effectiveDelivery?.customerLng,
    orderSubtotal:
      (livePricing?.basePrice ?? 0) +
      (livePricing?.customizationTotal ?? 0) +
      (livePricing?.fabricCost ?? 0) +
      (livePricing?.liningFee ?? 0),
    orderType: isShopFabricOrder ? 'tailoring_shop_fabric' : 'tailoring_own_fabric',
    needsTailoringPickup: needsPickup,
    settings: shopSettings,
  }).tier;
  const standardDeliveryEst = resolveEstimatedDeliveryDays({
    hasTailoredItems: true,
    isMixedOrder: false,
    tier: reviewDeliveryTier,
    stitchingDays: shopSettings?.standardDays,
  });
  const deliveryEstimateLabel =
    deliveryUrgency === 'standard'
      ? lang === 'bn'
        ? standardDeliveryEst.labelBn
        : standardDeliveryEst.labelEn
      : (livePricing?.estimatedDays ?? 0) === 0
      ? t('Same-Day Delivery', 'একই দিনে ডেলিভারি')
      : t(
          `${livePricing?.estimatedDays ?? 0} Days Delivery`,
          `${toBengaliNumerals(livePricing?.estimatedDays ?? 0)} দিনে ডেলিভারি`
        );
  const advanceCalc = calculateDirectShopFabricAdvance({
    isShopFabric: isShopFabricOrder,
    grandTotal: livePricing?.grandTotal ?? 0,
    deliveryFee: livePricing?.doorstepPickupFee ?? 0,
    settings: shopSettings,
    isCodAllowedInDistrict: isCodAllowed,
  });

  const [advanceChoice, setAdvanceChoice] = useState<'advance' | 'full'>('advance');

  useEffect(() => {
    if ((!isCodAllowed || advanceCalc.advanceRequired) && paymentMethod === 'cod') {
      setPaymentMethod('sslcommerz');
    }
  }, [isCodAllowed, advanceCalc.advanceRequired, paymentMethod, setPaymentMethod]);

  useEffect(() => {
    if (advanceCalc.advanceRequired && !advanceCalc.canUseAdvancePlusCod && advanceChoice !== 'full') {
      setAdvanceChoice('full');
    }
  }, [advanceCalc.advanceRequired, advanceCalc.canUseAdvancePlusCod, advanceChoice]);

  if (!activeGarment) {
    if (gatewayFallback) {
      return (
        <div className="max-w-xl mx-auto py-8 px-4 space-y-4">
          <div className="bg-[#FCFBF8] rounded-xl border border-[#DCE0E6] p-4 space-y-1">
            <p className="text-sm font-bold text-[#1E2530]">
              {t('Order Saved — Payment Pending', 'অর্ডার সংরক্ষিত হয়েছে — পেমেন্ট বাকি')}
            </p>
            <p className="text-xs font-mono text-[#434C5E]">
              {t('Order Code:', 'অর্ডার কোড:')} <strong>{gatewayFallback.orderNumber}</strong>
            </p>
          </div>
          <ManualAdvanceFallbackPanel
            fallback={gatewayFallback}
            mode={preferManualAdvance ? 'direct_manual' : 'gateway_error'}
            isBusy={isProcessing}
            onRetryOnline={() => {
              setPreferManualAdvance(false);
              handlePlaceOrder();
            }}
            onSwitchToCod={
              gatewayFallback.canUseCodFallback
                ? () => {
                    void handleFallbackSwitchToCod();
                  }
                : undefined
            }
            onManualSubmitted={(res) => {
              pendingOrderRef.current = null;
              setGatewayFallback(null);
              clearActiveWizardDraft();
              navigate(res.redirectUrl, { replace: true });
            }}
          />
        </div>
      );
    }
    return (
      <div className="text-center py-12 bg-[#FCFBF8] rounded-xl border border-[#DCE0E6] p-6 max-w-md mx-auto">
        <p className="text-sm text-[#434C5E]">{t('Please select a garment first.', 'অনুগ্রহ করে প্রথমে একটি পোশাক বেছে নিন।')}</p>
        <button
          type="button"
          onClick={() => setActiveStep('catalog')}
          className="mt-4 px-4 py-2.5 bg-[#2C3A52] hover:bg-[#1F2A3D] text-[#FCFBF8] rounded-xl text-sm font-bold cursor-pointer transition-colors"
        >
          {t('Back to Catalog', 'ক্যাটালগে ফিরে যান')}
        </button>
      </div>
    );
  }

  const fmtNum = (val: number | string) =>
    lang === 'bn' ? toBengaliNumerals(String(val)) : String(val);

  const fmtMoney = (amount: number) =>
    formatBDT(amount, { useBanglaNumerals: lang === 'bn' });

  const getMonogramPlacementLabel = (placement?: string) => {
    switch (placement) {
      case 'left_cuff':
        return t('Left Cuff', 'বাম কফ');
      case 'chest_pocket':
        return t('Chest Pocket', 'বুক পকেট');
      case 'collar_inner':
        return t('Inner Collar', 'কলারের ভেতরে');
      case 'collar_back':
        return t('Back Collar', 'কলারের পেছনে');
      case 'waistband':
        return t('Waistband', 'কোমরের বেল্ট');
      case 'shirt_tail':
        return t('Shirt Tail', 'শার্টের নিচের প্রান্ত');
      case 'kameez_slit':
        return t('Kameez Slit', 'কামিজের ফাড়া');
      default:
        return placement ? placement.replace(/_/g, ' ') : t('Left Cuff', 'বাম কফ');
    }
  };

  const getPickupSlotLabel = (slot?: string) => {
    switch (slot) {
      case 'morning':
        return t('Morning (10 AM–1 PM)', 'সকাল ১০টা–১টা');
      case 'afternoon':
        return t('Afternoon (2–5 PM)', 'দুপুর ২টা–৫টা');
      case 'evening':
        return t('Evening (5–8 PM)', 'সন্ধ্যা ৫টা–৮টা');
      default:
        return t('Morning (10 AM–1 PM)', 'সকাল ১০টা–১টা');
    }
  };

  const getFitPreferenceLabel = (pref?: string) => {
    switch (pref) {
      case 'exact_sample':
        return t('Exact Sample Fit', 'হুবহু স্যাম্পলের মতো ফিট');
      case 'slightly_slimmer':
        return t('Slightly Slimmer', 'স্যাম্পলের চেয়ে কিছুটা চাপা/স্লিম');
      case 'slightly_looser':
        return t('Slightly Looser', 'স্যাম্পলের চেয়ে কিছুটা ঢিলা/আরামদায়ক');
      case 'custom_adjustments':
        return t('Custom Adjustments', 'কাস্টম পরিবর্তনসহ');
      default:
        return null;
    }
  };

  const getDivisionLabel = (divValue?: string) => {
    if (!divValue) return '';
    const found = BANGLADESH_DIVISIONS.find(
      (d) => d.id.toLowerCase() === divValue.toLowerCase() || d.nameEn.toLowerCase() === divValue.toLowerCase()
    );
    return found ? (lang === 'bn' ? found.nameBn : found.nameEn) : divValue;
  };

  const pricing = livePricing || calculatePricing();

  const districtObj = getDistrictById(pickupAddress.district);
  const thanaObj = districtObj?.thanas.find((tOpt) => tOpt.id === pickupAddress.thana);
  const districtName = districtObj ? (lang === 'bn' ? districtObj.nameBn : districtObj.nameEn) : pickupAddress.district;
  const thanaName = thanaObj ? (lang === 'bn' ? thanaObj.nameBn : thanaObj.nameEn) : pickupAddress.thana;
  const divisionName = getDivisionLabel(pickupAddress.division);

  const delivDistrictObj = getDistrictById(effectiveDelivery.district);
  const delivThanaObj = delivDistrictObj?.thanas.find((tOpt) => tOpt.id === effectiveDelivery.thana);
  const delivDistrictName = delivDistrictObj
    ? lang === 'bn'
      ? delivDistrictObj.nameBn
      : delivDistrictObj.nameEn
    : effectiveDelivery.district;
  const delivThanaName = delivThanaObj
    ? lang === 'bn'
      ? delivThanaObj.nameBn
      : delivThanaObj.nameEn
    : effectiveDelivery.thana;
  const delivDivisionName = getDivisionLabel(effectiveDelivery.division);

  // Pre-submission address & contact validation
  const missingAddressFields: string[] = [];
  if (!pickupAddress.fullName?.trim()) {
    missingAddressFields.push(t('Full name', 'পূর্ণ নাম'));
  }
  if (!isValidBdPhone(pickupAddress.phone)) {
    missingAddressFields.push(t('Valid 11-digit mobile number', 'সঠিক ১১-অঙ্কের মোবাইল নম্বর'));
  }
  if (!pickupAddress.streetAddress?.trim()) {
    missingAddressFields.push(t('Street / house address', 'বাড়ি ও রাস্তার পূর্ণ ঠিকানা'));
  }
  if (isSeparateDelivery) {
    if (!deliveryAddress.fullName?.trim()) {
      missingAddressFields.push(t('Delivery recipient name', 'ডেলিভারি প্রাপকের নাম'));
    }
    if (!isValidBdPhone(deliveryAddress.phone)) {
      missingAddressFields.push(t('Valid delivery mobile number', 'ডেলিভারির সঠিক মোবাইল নম্বর'));
    }
    if (!deliveryAddress.streetAddress?.trim()) {
      missingAddressFields.push(t('Delivery street address', 'ডেলিভারির পূর্ণ ঠিকানা'));
    }
  }
  const hasAddressIssues = missingAddressFields.length > 0;

  const isOnlinePayment = advanceCalc.advanceRequired || paymentMethod !== 'cod';
  const effectiveAdvanceOption: 'advance' | 'full' = advanceCalc.advanceRequired
    ? advanceCalc.canUseAdvancePlusCod
      ? advanceChoice
      : 'full'
    : 'full';
  const payableNow =
    advanceCalc.advanceRequired && effectiveAdvanceOption === 'advance'
      ? advanceCalc.advanceAmount
      : pricing.grandTotal;
  const remainingOnDelivery =
    advanceCalc.advanceRequired && effectiveAdvanceOption === 'advance'
      ? advanceCalc.remainingCodAmount
      : !isOnlinePayment
      ? pricing.grandTotal
      : 0;

  const estimatedDeliveryDateStr = new Date(
    Date.now() + Math.max(0, pricing.estimatedDays) * 86400000
  ).toLocaleDateString(lang === 'bn' ? 'bn-BD' : 'en-GB', {
    day: 'numeric',
    month: 'short',
  });

  const schemaFields = resolveGarmentMeasurementFields(activeGarment);
  const measurementValidation = validateGarmentMeasurements({
    garment: activeGarment,
    measurementMethod,
    measurements,
  });
  const hasMeasurementIssues = !measurementValidation.valid;

  const samplePhotosList =
    referenceClothDetails.samplePhotos && referenceClothDetails.samplePhotos.length > 0
      ? referenceClothDetails.samplePhotos
      : referenceClothDetails.samplePhotoUrl
      ? [referenceClothDetails.samplePhotoUrl]
      : [];
  const sampleFitPrefLabel = getFitPreferenceLabel(referenceClothDetails.fitPreference);

  const notifyMeasurementValidationFailure = () => {
    const firstErr = measurementValidation.invalidFields[0];
    const count = measurementValidation.invalidFields.length;
    if (firstErr) {
      const baseMsg = lang === 'bn' ? firstErr.errorBn : firstErr.errorEn;
      toast.error(
        count > 1
          ? lang === 'bn'
            ? `ধাপ ২-এ মাপ ঠিক করুন: ${baseMsg} (আরও ${fmtNum(count - 1)}টি ত্রুটি)`
            : `Please fix measurements in Step 2: ${baseMsg} (${count - 1} more)`
          : lang === 'bn'
          ? `ধাপ ২-এ মাপ ঠিক করুন: ${baseMsg}`
          : `Please fix measurements in Step 2: ${baseMsg}`
      );
    } else {
      toast.error(
        t(
          'Please fix your measurements in Step 2 before submitting this order.',
          'অর্ডার কনফার্ম করার আগে ধাপ ২-এ গিয়ে মাপগুলো ঠিক করুন।'
        )
      );
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleAddToCart = () => {
    if (!activeGarment) return;
    if (hasMeasurementIssues) {
      notifyMeasurementValidationFailure();
      return;
    }
    const wasUpdated = Boolean(editingCartItemId);
    const res = addTailoredGarmentToCart({
      garment: activeGarment,
      fabricDetails,
      shopFabric: selectedShopFabric,
      measurements,
      measurementMethod,
      selectedSizePreset,
      referenceClothDetails,
      selectedCustomizations,
      stitchingSpecs,
      pickupAddress,
      deliveryUrgency,
      pricing,
      fullTailorOrder: buildOrderObject(),
      replaceCartItemId: editingCartItemId,
      openDrawer: false,
    });

    if (!res.success) {
      toast.error(res.message || t('Could not add item to cart.', 'কার্টে যোগ করা যায়নি।'));
      return;
    }

    setEditingCartItemId(null);
    setPostAddUpdated(wasUpdated);
    toast.success(
      wasUpdated
        ? lang === 'bn'
          ? `"${activeGarment.nameBn}" কার্টে আপডেট করা হয়েছে!`
          : `"${activeGarment.nameEn}" updated in cart!`
        : lang === 'bn'
        ? `"${activeGarment.nameBn}" কার্টে সফলভাবে যোগ করা হয়েছে!`
        : `"${activeGarment.nameEn}" added to cart!`
    );
    setShowPostAddModal(true);
  };

  const handleApplyPromo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!promoInput.trim()) {
      promoInputRef.current?.focus();
      toast.error(t('Please enter a coupon code first.', 'অনুগ্রহ করে প্রথমে একটি কুপন কোড লিখুন।'));
      return;
    }
    const res = await applyPromo(promoInput);
    setPromoFeedback(res);
    if (res.success) {
      setPromoInput('');
      toast.success(res.message);
    } else {
      toast.error(res.message);
    }
    setTimeout(() => setPromoFeedback(null), 4000);
  };

  const handleRemovePromo = () => {
    removePromo();
    setPromoInput('');
    setPromoFeedback(null);
    toast.info(t('Coupon code removed.', 'কুপন কোড সরানো হয়েছে।'));
  };

  const handleJumpToStep = (step: 'customize' | 'measurements' | 'pickup_details') => {
    setActiveStep(step);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handlePlaceOrder = async () => {
    if (isProcessing) return;

    if (hasMeasurementIssues) {
      notifyMeasurementValidationFailure();
      return;
    }

    if (hasAddressIssues) {
      toast.error(
        lang === 'bn'
          ? `অর্ডার নিশ্চিত করতে ধাপ ৩-এ এই তথ্যগুলো দিন: ${missingAddressFields.join(', ')}`
          : `Please complete in Step 3 before placing order: ${missingAddressFields.join(', ')}`
      );
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    if (isReviewAreaBlocked) {
      toast.error(t(blockedReviewAreaResult.messageEn, blockedReviewAreaResult.messageBn));
      return;
    }

    if (advanceCalc.advanceRequired && paymentMethod === 'cod') {
      setPaymentMethod('sslcommerz');
    } else if (paymentMethod === 'cod' && !isCodAllowed) {
      setPaymentMethod('sslcommerz');
      toast.error(t(codEligibility.messageEn, codEligibility.messageBn));
      return;
    }

    setIsProcessing(true);

    try {
      const idempotencyKey = `idemp_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;

      // 1. Cash on Delivery flow (only when Shop-Fabric advance is NOT required)
      if (!advanceCalc.advanceRequired && paymentMethod === 'cod') {
        const order = await submitOrder(
          {
            paymentMethod: 'cod',
            paymentStatus: 'cod_pending',
            balanceDue: pricing.grandTotal,
            advancePaid: 0,
          },
          idempotencyKey
        );

        Analytics.orderPlaced(order.orderNumber, pricing.grandTotal, activeGarment?.nameEn || 'Garment', 'cod');

        if (typeof window === 'undefined' || !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
          import('canvas-confetti')
            .then(({ default: confetti }) => {
              confetti({
                particleCount: 90,
                spread: 80,
                origin: { y: 0.6 },
              });
            })
            .catch(() => {});
        }

        toast.success(t('Order placed successfully!', 'অর্ডার সফলভাবে সম্পন্ন হয়েছে!'));
        navigate(`/order/${order.orderNumber}/success?method=cod`, { replace: true });
        return;
      }

      // 2. Online Payment or Manual bKash/Nagad Advance flow — reuse existing pending order on retry so no duplicates are created
      let createdOrder = pendingOrderRef.current;
      if (!createdOrder) {
        createdOrder = await submitOrder(
          {
            paymentMethod:
              preferManualAdvance
                ? 'manual_mfs'
                : paymentMethod === 'bkash' || paymentMethod === 'nagad' || paymentMethod === 'rocket'
                ? paymentMethod
                : 'sslcommerz',
            paymentStatus: 'pending',
            advanceOption: effectiveAdvanceOption,
            advancePercent: advanceCalc.advanceRequired ? advanceCalc.percent : undefined,
            payableAmount: payableNow,
            advancePaid: 0,
            balanceDue: pricing.grandTotal,
          },
          idempotencyKey,
          { skipStepAdvance: true }
        );
        pendingOrderRef.current = createdOrder;
      }

      const orderPhone = createdOrder.customerPhone || pickupAddress.phone || '';

      // If customer explicitly chose Manual bKash/Nagad Advance (when configured by admin), open TrxID submission directly
      if (preferManualAdvance && paymentConfig?.manualAdvance?.enabled) {
        setGatewayFallback({
          orderId: createdOrder.id,
          orderNumber: createdOrder.orderNumber,
          orderType: 'tailoring',
          payableAmount: payableNow,
          advanceType: effectiveAdvanceOption,
          customerPhone: orderPhone,
          trackToken: createdOrder.trackToken,
          messageEn: 'Complete your advance payment via bKash or Nagad below and submit your TrxID.',
          messageBn: 'নিচের বিকাশ বা নগদ নম্বরে অগ্রিম টাকা পাঠিয়ে আপনার TrxID জমা দিন।',
          canUseCodFallback: !advanceCalc.advanceRequired && isCodAllowed,
          manualAdvance: paymentConfig.manualAdvance,
        });
        return;
      }

      const initResponse = await paymentApi.initiatePayment({
        order_id: createdOrder.id,
        orderNumber: createdOrder.orderNumber,
        order_data: createdOrder,
        advance_type: effectiveAdvanceOption,
        phone: orderPhone || undefined,
      });

      if (initResponse.status === 'SUCCESS' && initResponse.GatewayPageURL) {
        Analytics.orderPlaced(
          createdOrder.orderNumber,
          pricing.grandTotal,
          activeGarment?.nameEn || 'Garment',
          paymentMethod
        );
        setGatewayFallback(null);
        toast.info(t('Redirecting to online payment gateway...', 'অনলাইন পেমেন্ট গেটওয়েতে নেওয়া হচ্ছে...'));
        window.location.href = initResponse.GatewayPageURL;
      } else {
        setGatewayFallback({
          orderId: createdOrder.id,
          orderNumber: createdOrder.orderNumber,
          orderType: 'tailoring',
          payableAmount: Number(initResponse.payableAmount || payableNow),
          advanceType: effectiveAdvanceOption,
          customerPhone: orderPhone,
          retryToken: initResponse.retryToken,
          trackToken: initResponse.trackToken || createdOrder.trackToken,
          messageEn:
            initResponse.error ||
            'Online payment is temporarily unavailable. You can retry, submit manual bKash/Nagad TrxID, or contact our helpline.',
          messageBn:
            initResponse.errorBn ||
            'অনলাইন পেমেন্ট এই মুহূর্তে চালু নেই। আপনি পুনরায় চেষ্টা করতে পারেন অথবা আমাদের হেল্পলাইনে যোগাযোগ করতে পারেন।',
          canUseCodFallback: Boolean(initResponse.canUseCodFallback && !advanceCalc.advanceRequired && isCodAllowed),
          manualAdvance: initResponse.manualAdvance || paymentConfig?.manualAdvance,
          paymentExpiresAt: initResponse.paymentExpiresAt,
        });
      }
    } catch (err: any) {
      const errData = err?.data || {};
      const errCode = errData.errorCode || errData.code || err?.code;
      const existingPending = pendingOrderRef.current;

      if (errCode === 'GATEWAY_UNAVAILABLE' || existingPending) {
        const orderId = errData.orderId || existingPending?.id || '';
        const orderNum = errData.orderNumber || existingPending?.orderNumber || '';
        if (orderId && orderNum) {
          setGatewayFallback({
            orderId,
            orderNumber: orderNum,
            orderType: 'tailoring',
            payableAmount: Number(errData.payableAmount || payableNow),
            advanceType: effectiveAdvanceOption,
            customerPhone: existingPending?.customerPhone || pickupAddress.phone || '',
            retryToken: errData.retryToken,
            trackToken: errData.trackToken || existingPending?.trackToken,
            messageEn:
              errData.error ||
              'Online payment is temporarily unavailable. Your order is saved as Payment Pending — you can retry or contact support.',
            messageBn:
              errData.errorBn ||
              'অনলাইন পেমেন্ট এই মুহূর্তে চালু নেই। আপনার অর্ডারটি পেমেন্ট বাকি হিসেবে সংরক্ষিত আছে — অনুগ্রহ করে পুনরায় চেষ্টা করুন অথবা যোগাযোগ করুন।',
            canUseCodFallback: Boolean(errData.canUseCodFallback && !advanceCalc.advanceRequired && isCodAllowed),
            manualAdvance: errData.manualAdvance || paymentConfig?.manualAdvance,
            paymentExpiresAt: errData.paymentExpiresAt,
          });
          return;
        }
      }

      const safeMsg =
        (lang === 'bn' ? errData.errorBn : errData.error) ||
        t(
          'Online payment could not be started right now. Please try again or contact our support team.',
          'এই মুহূর্তে অনলাইন পেমেন্ট শুরু করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন অথবা আমাদের সাপোর্টে যোগাযোগ করুন।'
        );
      toast.error(safeMsg);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleFallbackSwitchToCod = async () => {
    if (!gatewayFallback || isProcessing) return;
    setIsProcessing(true);
    try {
      const res = await paymentApi.initiatePayment({
        order_id: gatewayFallback.orderId,
        orderNumber: gatewayFallback.orderNumber,
        payment_method: 'cod',
        phone: gatewayFallback.customerPhone || undefined,
        retry_token: gatewayFallback.retryToken || undefined,
      });
      pendingOrderRef.current = null;
      setGatewayFallback(null);
      if (res.redirectUrl) {
        navigate(res.redirectUrl, { replace: true });
      } else {
        navigate(`/order/${gatewayFallback.orderNumber}/success?method=cod`, { replace: true });
      }
    } catch (err: any) {
      const msg =
        (lang === 'bn' ? err?.data?.errorBn : err?.data?.error) ||
        t('Could not switch to Cash on Delivery.', 'ক্যাশ অন ডেলিভারিতে পরিবর্তন করা যায়নি।');
      toast.error(msg);
    } finally {
      setIsProcessing(false);
    }
  };

  const mobileSummaryLabel =
    advanceCalc.advanceRequired && effectiveAdvanceOption === 'advance'
      ? t(`Advance (${advanceCalc.summaryLabelEn})`, `অগ্রিম (${advanceCalc.summaryLabelBn})`)
      : isOnlinePayment
      ? t('Pay Online', 'অনলাইন পেমেন্ট')
      : t('Cash on Delivery', 'ক্যাশ অন ডেলিভারি');

  const mobilePrimaryCtaLabel =
    advanceCalc.advanceRequired && effectiveAdvanceOption === 'advance'
      ? t(`Pay ${fmtMoney(payableNow)} Advance`, `${fmtMoney(payableNow)} অগ্রিম দিন`)
      : isOnlinePayment
      ? t(`Pay ${fmtMoney(payableNow)}`, `পেমেন্ট করুন`)
      : t('Confirm Order', 'অর্ডার কনফার্ম');

  return (
    <div className="max-w-5xl mx-auto space-y-2 sm:space-y-2.5 pb-32 md:pb-12">
      {/* Header */}
      <div className="bg-[#FCFBF8] px-2.5 py-1.5 sm:px-3.5 sm:py-2 rounded-lg border border-[#DCE0E6] shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-1.5 overflow-hidden">
        <div className="w-full sm:w-auto sm:flex-1 min-w-0">
          <div className="flex items-center gap-1.5 flex-wrap min-w-0">
            <span className="text-[11px] font-bold text-[#2C3A52] bg-[#EFECE6] px-1.5 py-0.5 rounded border border-[#C5CBD4] whitespace-normal break-words leading-none max-w-full">
              {t('Step 4 of 4: Review & Payment', 'ধাপ ৪/৪: রিভিউ ও পেমেন্ট')}
            </span>
            <span className="text-[11px] text-[#5C6677] hidden md:inline whitespace-normal break-words leading-tight">
              · {t('Confirm details, measurements & payment', 'পোশাক, মাপ ও পেমেন্ট যাচাই করুন')}
            </span>
          </div>
          <h2 className="text-sm sm:text-base font-bold text-[#1E2530] mt-0.5 font-serif-title whitespace-normal break-words leading-tight">
            {t('Review Your Bespoke Order', 'আপনার অর্ডারের পূর্ণ বিবরণ')}
          </h2>
        </div>

        <div className="hidden sm:flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => handleJumpToStep('pickup_details')}
            className="px-2.5 py-1 rounded-md border border-[#C5CBD4] bg-[#FCFBF8] hover:bg-[#EFECE6] text-[#1E2530] text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap leading-tight"
          >
            <ArrowLeft className="w-3 h-3 text-[#2C3A52]" />
            <span>{t('Back to Address', 'ঠিকানায় ফিরুন')}</span>
          </button>
          <div className="bg-[#F6F4EF] border border-[#DCE0E6] px-2 py-1 rounded-md flex items-center gap-1 text-[11px] font-semibold text-[#1E2530] whitespace-nowrap leading-tight">
            <ShieldCheck className="w-3.5 h-3.5 text-[#2C3A52] shrink-0" />
            <span>{t('7-Day Free Alteration', '৭ দিনের ফ্রি অলটারেশন')}</span>
          </div>
        </div>
      </div>

      {/* Invalid / Incomplete Measurement Validation Banner */}
      {hasMeasurementIssues && (
        <div
          role="alert"
          className="bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-2.5 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 shadow-xs"
        >
          <div className="flex items-start gap-2 min-w-0">
            <AlertCircle className="w-4 h-4 text-[#B91C1C] shrink-0 mt-0.5" />
            <div className="text-[11px] sm:text-xs min-w-0 leading-snug">
              <p className="font-bold text-[#991B1B]">
                {t(
                  'Measurements need correction before confirming order',
                  'অর্ডার কনফার্ম করার আগে মাপগুলো ঠিক করা প্রয়োজন'
                )}
              </p>
              <ul className="text-[#B91C1C] mt-1 space-y-0.5 list-disc list-inside">
                {measurementValidation.invalidFields.slice(0, 4).map((item) => (
                  <li key={item.field.key} className="font-medium">
                    {lang === 'bn' ? item.errorBn : item.errorEn}
                  </li>
                ))}
                {measurementValidation.invalidFields.length > 4 && (
                  <li className="font-semibold">
                    {t(
                      `And ${measurementValidation.invalidFields.length - 4} more measurement field(s)`,
                      `এবং আরও ${fmtNum(measurementValidation.invalidFields.length - 4)}টি মাপে ত্রুটি রয়েছে`
                    )}
                  </li>
                )}
              </ul>
            </div>
          </div>
          <button
            type="button"
            onClick={() => handleJumpToStep('measurements')}
            className="px-2.5 py-1.5 bg-[#B91C1C] hover:bg-[#991B1B] text-white rounded-md text-xs font-bold flex items-center justify-center gap-1 shrink-0 cursor-pointer transition-colors whitespace-nowrap leading-tight"
          >
            <span>{t('Fix Measurements in Step 2', 'ধাপ ২-এ মাপ ঠিক করুন')}</span>
            <ArrowRight className="w-3 h-3" />
          </button>
        </div>
      )}

      {/* Incomplete Address Validation Warning Banner */}
      {hasAddressIssues && (
        <div
          role="alert"
          className="bg-[#FFF8EB] border border-[#EBC685] rounded-lg px-2.5 py-1.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 shadow-xs"
        >
          <div className="flex items-start gap-2 min-w-0">
            <AlertCircle className="w-3.5 h-3.5 text-[#9A5B06] shrink-0 mt-0.5" />
            <div className="text-[11px] sm:text-xs min-w-0 leading-tight">
              <p className="font-bold text-[#7A4704]">
                {t('Address & contact details incomplete', 'ঠিকানা ও যোগাযোগের তথ্য অসম্পূর্ণ')}
              </p>
              <p className="text-[#8A530B] mt-0.5 leading-tight">
                {t('Required before placing order: ', 'অর্ডার কনফার্ম করার আগে প্রয়োজন: ')}
                <span className="font-semibold">{missingAddressFields.join(', ')}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => handleJumpToStep('pickup_details')}
            className="px-2.5 py-1 bg-[#2C3A52] hover:bg-[#1F2A3D] text-[#FCFBF8] rounded-md text-xs font-bold flex items-center justify-center gap-1 shrink-0 cursor-pointer transition-colors whitespace-nowrap leading-tight"
          >
            <span>{t('Complete in Step 3', 'ধাপ ৩-এ ঠিকানা দিন')}</span>
            <ArrowRight className="w-3 h-3" />
          </button>
        </div>
      )}

      {/* Guest Checkout (Compact 1-Line on Mobile) vs Logged-in Customer Status */}
      {isLoggedInCustomer ? (
        <div className="bg-[#EDF7F0] border border-[#B8E1C6] rounded-lg px-2.5 py-1 sm:px-3 sm:py-1.5 flex items-center justify-between gap-2 text-xs shadow-xs overflow-hidden">
          <div className="flex items-center gap-2 flex-1 min-w-0">
            <div className="w-6 h-6 rounded-md bg-[#166534] text-white flex items-center justify-center shrink-0">
              <UserCheck className="w-3 h-3" />
            </div>
            <div className="flex-1 min-w-0 leading-tight">
              <span className="font-bold text-[#1E2530] block truncate text-xs">
                {t('Ordering as: ', 'গ্রাহক: ')}
                {user?.name}
              </span>
              <span className="text-[11px] text-[#166534] font-medium hidden sm:block truncate">
                {user?.phone || user?.email} · {t('Auto-synced to your account & saved sizes.', 'স্বয়ংক্রিয়ভাবে আপনার অ্যাকাউন্টে যুক্ত হবে।')}
              </span>
            </div>
          </div>
        </div>
      ) : (
        <div className="bg-[#F6F4EF] border border-[#DCE0E6] rounded-lg px-2.5 py-1 sm:px-3 sm:py-1.5 flex items-center justify-between gap-2 text-xs shadow-xs">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <div className="w-6 h-6 rounded-md bg-[#EFECE6] border border-[#C5CBD4] text-[#2C3A52] flex items-center justify-center shrink-0">
              <User className="w-3 h-3" />
            </div>
            <div className="min-w-0 flex-1 leading-tight">
              <p className="font-bold text-[#1E2530] text-xs truncate">
                {t('Guest Order · No account needed', 'গেস্ট অর্ডার — লগইন ছাড়াই অর্ডার করুন')}
              </p>
              <p className="hidden sm:block text-[11px] text-[#5C6677] truncate">
                {t(
                  'Track anytime using your Order ID & phone number, or log in to save measurements.',
                  'অর্ডার আইডি ও ফোন নম্বর দিয়েই ট্র্যাক করতে পারবেন, অথবা মাপ সেভ করতে লগইন করুন।'
                )}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setAuthModalOpen(true)}
            className="px-2.5 py-1 bg-[#FCFBF8] hover:bg-[#EFECE6] border border-[#C5CBD4] text-[#2C3A52] rounded-md font-bold text-[11px] sm:text-xs transition-colors cursor-pointer shrink-0 whitespace-nowrap leading-tight"
          >
            <span className="sm:hidden">{t('Log in', 'লগইন')}</span>
            <span className="hidden sm:inline">{t('Log in / Save Sizes', 'লগইন বা মাপ সেভ')}</span>
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-2 sm:gap-2.5 lg:gap-3">
        {/* Left 2 Cols: Compact Summary Cards + Payment Method */}
        <div className="lg:col-span-2 space-y-2">
          {/* 1. Garment & Customization Summary */}
          <div className="bg-[#FCFBF8] rounded-lg border border-[#DCE0E6] p-2.5 sm:p-3 shadow-xs space-y-1.5">
            <div className="flex items-center justify-between pb-1.5 border-b border-[#EFECE6]">
              <h3 className="text-xs sm:text-sm font-bold text-[#1E2530] flex items-center gap-1.5 font-serif-title leading-tight">
                <Receipt className="w-3.5 h-3.5 text-[#2C3A52] shrink-0" />
                <span>{t('Garment & Styling', 'পোশাক ও স্টাইল বিবরণ')}</span>
              </h3>
              <button
                type="button"
                onClick={() => handleJumpToStep('customize')}
                className="text-[11px] text-[#2C3A52] hover:text-[#1E2530] underline underline-offset-2 font-bold cursor-pointer py-0 px-1 leading-tight"
              >
                {t('Edit', 'পরিবর্তন')}
              </button>
            </div>

            <div className="flex items-start gap-2.5">
              <div className="relative shrink-0">
                <img
                  src={activeGarment.image}
                  alt={t(activeGarment.nameEn, activeGarment.nameBn)}
                  loading="lazy"
                  className="w-14 h-14 sm:w-16 sm:h-16 rounded-lg object-cover border border-[#DCE0E6] bg-[#F6F4EF]"
                  referrerPolicy="no-referrer"
                />
              </div>
              <div className="space-y-0.5 flex-1 min-w-0">
                <div className="flex items-start justify-between gap-2 min-w-0">
                  <h4 className="font-bold text-[#1E2530] text-xs sm:text-sm font-serif-title min-w-0 break-words leading-tight">
                    {t(activeGarment.nameEn, activeGarment.nameBn)}
                  </h4>
                  <span className="font-black text-[#1E2530] text-xs sm:text-sm font-mono tabular-nums shrink-0 whitespace-nowrap leading-tight">
                    {fmtMoney(activeGarment.basePrice)}
                  </span>
                </div>
                <p className="text-[11px] text-[#5C6677] font-medium leading-tight">
                  {t(activeGarment.categoryEn, activeGarment.categoryBn)}
                </p>

                {/* Selected Customizations chips */}
                <div className="pt-1 flex flex-wrap gap-1">
                  {activeGarment.customizationGroups.map((g) => {
                    const optId = selectedCustomizations[g.id] || g.defaultOptionId;
                    const opt = g.options.find((o) => o.id === optId);
                    if (!opt) return null;
                    return (
                      <span
                        key={g.id}
                        className="text-[11px] bg-[#F6F4EF] text-[#1E2530] px-1.5 py-0.5 rounded border border-[#DCE0E6] leading-tight"
                      >
                        <strong className="font-semibold text-[#434C5E]">{t(g.titleEn, g.titleBn)}:</strong>{' '}
                        {t(opt.labelEn, opt.labelBn)}
                        {opt.priceDelta !== 0 && (
                          <span
                            className={`ml-1 font-mono tabular-nums font-bold ${
                              opt.priceDelta < 0 ? 'text-[#166534]' : 'text-[#2C3A52]'
                            }`}
                          >
                            ({opt.priceDelta < 0 ? `-${fmtMoney(Math.abs(opt.priceDelta))}` : `+${fmtMoney(opt.priceDelta)}`})
                          </span>
                        )}
                      </span>
                    );
                  })}
                  {stitchingSpecs.hasMonogram && stitchingSpecs.monogramText?.trim() && (
                    <span className="text-[11px] bg-[#EFECE6] text-[#1E2530] px-1.5 py-0.5 rounded border border-[#C5CBD4] font-semibold leading-tight">
                      <strong>{t('Monogram', 'মনোগ্রাম')}:</strong> "{stitchingSpecs.monogramText.trim()}" (
                      {getMonogramPlacementLabel(stitchingSpecs.monogramPlacement)})
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* 2. Fabric Details Summary */}
          <div className="bg-[#FCFBF8] rounded-lg border border-[#DCE0E6] p-2.5 sm:p-3 shadow-xs space-y-1.5">
            <div className="flex items-center justify-between pb-1.5 border-b border-[#EFECE6]">
              <h3 className="text-xs sm:text-sm font-bold text-[#1E2530] flex items-center gap-1.5 font-serif-title leading-tight">
                <Layers className="w-3.5 h-3.5 text-[#2C3A52] shrink-0" />
                <span>{t('Fabric Details', 'কাপড়ের বিবরণ')}</span>
              </h3>
              <button
                type="button"
                onClick={() => handleJumpToStep('pickup_details')}
                className="text-[11px] text-[#2C3A52] hover:text-[#1E2530] underline underline-offset-2 font-bold cursor-pointer py-0 px-1 leading-tight"
              >
                {t('Edit', 'পরিবর্তন')}
              </button>
            </div>

            {fabricDetails.fabricSource === 'shop_fabric' && fabricDetails.selectedShopFabric ? (
              <div className="p-2 sm:p-2.5 bg-[#F6F4EF] rounded-lg border border-[#DCE0E6] flex items-start gap-2.5">
                <img
                  src={fabricDetails.selectedShopFabric.image}
                  alt={t(
                    fabricDetails.selectedShopFabric.nameEn,
                    fabricDetails.selectedShopFabric.nameBn || fabricDetails.selectedShopFabric.nameEn
                  )}
                  loading="lazy"
                  className="w-11 h-11 sm:w-12 sm:h-12 rounded-lg object-cover border border-[#DCE0E6] shrink-0 bg-white"
                  referrerPolicy="no-referrer"
                />
                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-2 min-w-0">
                    <span className="text-xs font-bold text-[#1E2530] min-w-0 break-words leading-tight">
                      {t(
                        fabricDetails.selectedShopFabric.nameEn,
                        fabricDetails.selectedShopFabric.nameBn || fabricDetails.selectedShopFabric.nameEn
                      )}
                    </span>
                    <span className="text-xs font-black text-[#1E2530] font-mono tabular-nums shrink-0 whitespace-nowrap leading-tight">
                      {fmtMoney(pricing.fabricCost)}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#434C5E] mt-0.5 tabular-nums leading-tight">
                    {t(
                      fabricDetails.selectedShopFabric.colorName,
                      fabricDetails.selectedShopFabric.colorNameBn || fabricDetails.selectedShopFabric.colorName
                    )}{' '}
                    · {fmtNum(fabricDetails.lengthGaz || activeGarment.recommendedFabricGaz)} {t('Gaz', 'গজ')} ·{' '}
                    {fmtMoney(fabricDetails.selectedShopFabric.pricePerGaz)}/{t('Gaz', 'গজ')}
                  </p>
                  <span className="inline-flex items-center gap-1 mt-1 text-[11px] text-[#166534] font-semibold bg-[#EDF7F0] px-1.5 py-0.5 rounded border border-[#B8E1C6] leading-tight">
                    <Check className="w-2.5 h-2.5 shrink-0" />
                    <span>{t('Ready in atelier — Direct cutting', 'আতেলিয়ারে প্রস্তুত — সরাসরি কাটিং হবে')}</span>
                  </span>
                </div>
              </div>
            ) : (
              <div className="p-2 sm:p-2.5 bg-[#F6F4EF] rounded-lg border border-[#DCE0E6] flex items-center gap-2.5">
                <div className="w-7 h-7 rounded-md bg-[#EFECE6] border border-[#C5CBD4] flex items-center justify-center shrink-0">
                  <Package className="w-3.5 h-3.5 text-[#2C3A52]" />
                </div>
                <div className="text-xs space-y-0.5 min-w-0 flex-1 leading-tight">
                  <span className="font-bold text-[#1E2530] block">
                    {t('Customer Own Fabric (Home Pickup)', 'আপনার নিজস্ব কাপড় (বাসা থেকে পিকআপ হবে)')}
                  </span>
                  <p className="text-[11px] text-[#434C5E]">
                    {[
                      fabricDetails.fabricType,
                      fabricDetails.colorName,
                      fabricDetails.lengthGaz ? `${fmtNum(fabricDetails.lengthGaz)} ${t('Gaz', 'গজ')}` : '',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                  {fabricDetails.specialInstructions && (
                    <p className="text-[11px] text-[#5C6677] italic break-words">
                      "{fabricDetails.specialInstructions}"
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* 3. Measurements Summary Card (Foldable details on mobile) */}
          <div className="bg-[#FCFBF8] rounded-lg border border-[#DCE0E6] p-2.5 sm:p-3 shadow-xs space-y-1.5">
            <div className="flex items-center justify-between pb-1.5 border-b border-[#EFECE6]">
              <h3 className="text-xs sm:text-sm font-bold text-[#1E2530] flex items-center gap-1.5 font-serif-title leading-tight">
                <Ruler className="w-3.5 h-3.5 text-[#2C3A52] shrink-0" />
                <span>{t('Measurements & Fit', 'পরিমাপ ও ফিট বিবরণ')}</span>
              </h3>
              <button
                type="button"
                onClick={() => handleJumpToStep('measurements')}
                className="text-[11px] text-[#2C3A52] hover:text-[#1E2530] underline underline-offset-2 font-bold cursor-pointer py-0 px-1 leading-tight"
              >
                {t('Edit', 'পরিবর্তন')}
              </button>
            </div>

            {measurementMethod === 'reference_sample' ? (
              <div className="p-2 sm:p-2.5 bg-[#F6F4EF] rounded-lg border border-[#DCE0E6] text-xs space-y-1.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="font-bold text-[#1E2530] flex items-center gap-1.5">
                    {isPhotoOnlySample ? (
                      <Camera className="w-4 h-4 text-[#2C3A52] shrink-0" />
                    ) : (
                      <Truck className="w-4 h-4 text-[#2C3A52] shrink-0" />
                    )}
                    <span>
                      {isPhotoOnlySample
                        ? t('Sample Photo & Notes Reference', 'স্যাম্পল ছবি ও ফিট নোট')
                        : t('Sample Garment Pickup', 'স্যাম্পল পোশাক পিকআপ')}
                    </span>
                  </span>
                  {referenceClothDetails.tagNumber && (
                    <span className="font-mono text-xs font-bold text-[#2C3A52] bg-[#EFECE6] px-2 py-0.5 rounded border border-[#C5CBD4]">
                      {referenceClothDetails.tagNumber}
                    </span>
                  )}
                </div>

                <div className="text-[#434C5E] space-y-2 pt-2 border-t border-[#DCE0E6]">
                  <p>
                    <strong className="text-[#1E2530]">{t('Method:', 'পদ্ধতি:')}</strong>{' '}
                    {isPhotoOnlySample
                      ? t(
                          'Photo & dimensions only — no doorstep pickup needed',
                          'ছবি ও মাপ অনুযায়ী তৈরি — হোম পিকআপ প্রয়োজন নেই'
                        )
                      : referenceClothDetails.pickupMode === 'customer_dropoff'
                      ? t('Customer drop-off at tailor studio', 'দোকানে নিজে স্যাম্পল জমা দেবেন')
                      : referenceClothDetails.pickupMode === 'courier'
                      ? t('Send sample via courier', 'কুরিয়ারে স্যাম্পল পাঠাবেন')
                      : t('Doorstep runner pickup from home', 'বাসা থেকে রাইডার স্যাম্পল সংগ্রহ করবে')}
                  </p>

                  {sampleFitPrefLabel && (
                    <p>
                      <strong className="text-[#1E2530]">{t('Fit Preference:', 'ফিটিং পছন্দ:')}</strong>{' '}
                      <span className="font-semibold text-[#2C3A52]">{sampleFitPrefLabel}</span>
                    </p>
                  )}

                  {referenceClothDetails.brandOrSizeTag && (
                    <p>
                      <strong className="text-[#1E2530]">{t('Sample Tag / Brand:', 'স্যাম্পলের ট্যাগ/সাইজ:')}</strong>{' '}
                      {referenceClothDetails.brandOrSizeTag}
                    </p>
                  )}

                  {(referenceClothDetails.adjustmentNotes || referenceClothDetails.description) && (
                    <div className="p-2.5 bg-[#FCFBF8] rounded-lg border border-[#DCE0E6] text-xs text-[#1E2530]">
                      <span className="font-bold text-[#2C3A52] block mb-0.5">
                        {t('Fit & Adjustment Notes:', 'ফিট ও পরিবর্তনের নোট:')}
                      </span>
                      <p className="text-[#434C5E] leading-relaxed whitespace-pre-line">
                        {[referenceClothDetails.adjustmentNotes, referenceClothDetails.description]
                          .filter((s) => Boolean(s && s.trim()))
                          .join(' · ')}
                      </p>
                    </div>
                  )}

                  {samplePhotosList.length > 0 && (
                    <div className="space-y-1.5">
                      <span className="text-xs font-bold text-[#1E2530] block">
                        {t('Uploaded Sample Photos:', 'আপলোডকৃত স্যাম্পল ছবি:')}
                      </span>
                      <div className="flex flex-wrap gap-2">
                        {samplePhotosList.map((src, idx) => (
                          <img
                            key={idx}
                            src={src}
                            alt={t(`Sample ${idx + 1}`, `স্যাম্পল ${fmtNum(idx + 1)}`)}
                            className="w-14 h-14 sm:w-16 sm:h-16 rounded-lg object-cover border border-[#C5CBD4] bg-white"
                          />
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Only show Runner Pickup Location box when runner pickup is actually active */}
                  {isSampleRunnerActive && (
                    <div className="p-2.5 bg-[#FCFBF8] rounded-lg border border-[#DCE0E6] text-xs space-y-1 text-[#1E2530]">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span>
                          <strong>{t('Sample Pickup Area:', 'স্যাম্পল পিকআপ এলাকা:')}</strong>{' '}
                          <span className="text-[#2C3A52] font-bold">
                            {referenceClothDetails.selectedPickupZoneName
                              ? t(
                                  referenceClothDetails.selectedPickupZoneName,
                                  referenceClothDetails.selectedPickupZoneNameBn ||
                                    referenceClothDetails.selectedPickupZoneName
                                )
                              : referenceClothDetails.samplePickupAddress?.area ||
                                thanaName ||
                                t('Selected Address', 'নির্বাচিত ঠিকানা')}
                          </span>
                        </span>
                        <span
                          className={`font-mono tabular-nums font-bold ${
                            pricing.doorstepPickupFee === 0 ? 'text-[#166534]' : 'text-[#1E2530]'
                          }`}
                        >
                          {pricing.doorstepPickupFee === 0
                            ? t('Free (৳0)', 'ফ্রি (৳০)')
                            : fmtMoney(pricing.doorstepPickupFee)}
                        </span>
                      </div>

                      {referenceClothDetails.samplePickupAddress && (
                        <>
                          {referenceClothDetails.samplePickupAddress.streetAddress && (
                            <p className="text-[#434C5E]">
                              {referenceClothDetails.samplePickupAddress.streetAddress}
                              {referenceClothDetails.samplePickupAddress.apartmentFloor
                                ? `, ${referenceClothDetails.samplePickupAddress.apartmentFloor}`
                                : ''}
                            </p>
                          )}
                          <p className="text-[#434C5E]">
                            {referenceClothDetails.samplePickupAddress.fullName}
                            {referenceClothDetails.samplePickupAddress.phone
                              ? ` (${referenceClothDetails.samplePickupAddress.phone})`
                              : ''}
                            {referenceClothDetails.samplePickupAddress.pickupDate
                              ? ` · ${referenceClothDetails.samplePickupAddress.pickupDate}`
                              : ''}
                            {referenceClothDetails.samplePickupAddress.pickupSlot
                              ? ` · ${getPickupSlotLabel(referenceClothDetails.samplePickupAddress.pickupSlot)}`
                              : ''}
                          </p>
                        </>
                      )}

                      <p className="text-xs font-semibold text-[#166534] pt-0.5">
                        {referenceClothDetails.useAsDefaultDelivery === false
                          ? t('Separate final delivery address selected below', 'নিচে আলাদা চূড়ান্ত ডেলিভারি ঠিকানা দেওয়া হয়েছে')
                          : t('Same address set for sample pickup & final delivery', 'স্যাম্পল পিকআপ ও চূড়ান্ত ডেলিভারির জন্য একই ঠিকানা সেট করা')}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            ) : measurementMethod === 'custom_manual' || measurementMethod === 'preset_size' ? (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between flex-wrap gap-1.5 text-xs">
                  <div className="flex items-center gap-1 flex-wrap">
                    <span className="font-bold text-[#1E2530] bg-[#EFECE6] px-2 py-0.5 rounded border border-[#C5CBD4] text-[11px] leading-tight">
                      {measurementMethod === 'preset_size'
                        ? t(`Ready Size: ${selectedSizePreset}`, `রেডি সাইজ: ${selectedSizePreset}`)
                        : t('Custom Tape Measurements', 'কাস্টম ফিতার মাপ')}
                    </span>
                    {stitchingSpecs.fitSilhouette && (
                      <span className="font-bold text-[#2C3A52] bg-[#F6F4EF] px-2 py-0.5 rounded border border-[#DCE0E6] text-[11px] leading-tight">
                        {stitchingSpecs.fitSilhouette === 'slim'
                          ? t('Slim Fit', 'স্লিম ফিট')
                          : stitchingSpecs.fitSilhouette === 'comfort'
                          ? t('Comfort Fit', 'লুজ / কমফোর্ট ফিট')
                          : t('Regular Fit', 'রেগুলার ফিট')}
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] text-[#5C6677] leading-tight">{t('Dimensions in inches', 'সব মাপ ইঞ্চিতে')}</span>
                </div>

                {/* Mobile Foldable Toggle for Detailed Measurements */}
                {schemaFields.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowAllMeasurements((prev) => !prev)}
                    aria-expanded={showAllMeasurements || hasMeasurementIssues}
                    className="sm:hidden w-full px-2.5 py-1 bg-[#F6F4EF] hover:bg-[#EFECE6] rounded-md border border-[#DCE0E6] text-[11px] font-bold text-[#2C3A52] flex items-center justify-between transition-colors cursor-pointer leading-tight"
                  >
                    <span>
                      {showAllMeasurements || hasMeasurementIssues
                        ? t('Hide detailed measurements', 'বিস্তারিত মাপ লুকান')
                        : t(
                            `View detailed measurements (${schemaFields.length})`,
                            `বিস্তারিত মাপ দেখুন (${fmtNum(schemaFields.length)}টি মাপ)`
                          )}
                    </span>
                    {showAllMeasurements || hasMeasurementIssues ? (
                      <ChevronUp className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                    )}
                  </button>
                )}

                <div
                  className={`grid-cols-2 sm:grid-cols-4 gap-1.5 text-xs ${
                    showAllMeasurements || hasMeasurementIssues ? 'grid' : 'hidden sm:grid'
                  }`}
                >
                  {schemaFields.map((f) => {
                    const storedVal = getStoredMeasurementInch(measurements, f);
                    const fieldErr = measurementValidation.errors[f.key];
                    const isInvalid = Boolean(fieldErr && !fieldErr.valid);
                    return (
                      <div
                        key={f.key}
                        className={`px-2 py-1 rounded-md border ${
                          isInvalid
                            ? 'bg-[#FEF2F2] border-[#FECACA]'
                            : 'bg-[#F6F4EF] border-[#DCE0E6]'
                        }`}
                      >
                        <span
                          className={`block text-[11px] truncate leading-tight ${
                            isInvalid ? 'text-[#991B1B] font-semibold' : 'text-[#5C6677]'
                          }`}
                        >
                          {t(f.label_en, f.label_bn)}
                        </span>
                        <span
                          className={`font-bold text-xs font-mono tabular-nums leading-tight ${
                            isInvalid ? 'text-[#B91C1C]' : 'text-[#1E2530]'
                          }`}
                        >
                          {storedVal !== undefined && Number.isFinite(storedVal)
                            ? `${fmtNum(storedVal)}"`
                            : t('Missing', 'নেই')}
                        </span>
                        {isInvalid && (
                          <span className="block text-[10px] text-[#B91C1C] font-medium leading-tight mt-0.5">
                            {lang === 'bn' ? fieldErr.errorBn : fieldErr.errorEn}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="p-2 bg-[#F6F4EF] rounded-lg border border-[#DCE0E6] text-xs text-[#1E2530] flex items-center gap-2 leading-tight">
                <Check className="w-3.5 h-3.5 text-[#2C3A52] shrink-0" />
                <span>
                  {t(
                    'Master tailor will visit your doorstep to take accurate measurements.',
                    'দর্জি মাস্টার আপনার বাসায় এসে সঠিক মাপ নিয়ে যাবেন।'
                  )}
                </span>
              </div>
            )}
          </div>

          {/* 4. Pickup & Delivery Location Card */}
          <div className="bg-[#FCFBF8] rounded-lg border border-[#DCE0E6] p-2.5 sm:p-3 shadow-xs space-y-1.5">
            <div className="flex items-center justify-between pb-1.5 border-b border-[#EFECE6]">
              <h3 className="text-xs sm:text-sm font-bold text-[#1E2530] flex items-center gap-1.5 font-serif-title min-w-0 leading-tight">
                <Truck className="w-3.5 h-3.5 text-[#2C3A52] shrink-0" />
                <span className="truncate">
                  {isSeparateDelivery
                    ? t('Pickup & Separate Delivery', 'পিকআপ ও আলাদা ডেলিভারি ঠিকানা')
                    : needsPickup
                    ? t('Pickup & Delivery Address', 'পিকআপ ও ডেলিভারি ঠিকানা')
                    : t('Delivery Address & Schedule', 'ডেলিভারি ঠিকানা ও সময়সূচি')}
                </span>
              </h3>
              <button
                type="button"
                onClick={() => handleJumpToStep('pickup_details')}
                className="text-[11px] text-[#2C3A52] hover:text-[#1E2530] underline underline-offset-2 font-bold cursor-pointer py-0 px-1 shrink-0 leading-tight"
              >
                {t('Edit', 'পরিবর্তন')}
              </button>
            </div>

            {isSeparateDelivery ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px] sm:text-xs leading-tight">
                {/* Pickup Address Block */}
                <div className="p-2 bg-[#F6F4EF] rounded-lg border border-[#DCE0E6] space-y-0.5">
                  <div className="flex items-center justify-between gap-2 pb-0.5 border-b border-[#DCE0E6]">
                    <span className="text-[11px] font-bold text-[#1E2530]">
                      {t('Pickup Location', 'পিকআপ ঠিকানা')}
                    </span>
                    <span className="text-[11px] font-semibold text-[#166534]">
                      {t('Local Rider', 'লোকাল রাইডার')}
                    </span>
                  </div>
                  <p className="font-bold text-[#1E2530]">
                    {pickupAddress.fullName || t('Name missing', 'নাম দেওয়া হয়নি')}{' '}
                    {pickupAddress.phone && (
                      <span className="font-mono font-normal text-[#434C5E]">({pickupAddress.phone})</span>
                    )}
                  </p>
                  <p className="text-[#434C5E]">
                    {pickupAddress.streetAddress || t('Street address missing', 'ঠিকানা দেওয়া হয়নি')}
                    {pickupAddress.apartmentFloor ? `, ${pickupAddress.apartmentFloor}` : ''}
                  </p>
                  <p className="text-[#5C6677]">
                    {[thanaName, districtName, divisionName].filter(Boolean).join(', ')}
                  </p>
                  {pickupAddress.pickupDate && (
                    <p className="text-[11px] text-[#2C3A52] font-semibold pt-0.5 tabular-nums">
                      {t('Pickup:', 'পিকআপ:')} {pickupAddress.pickupDate} · {getPickupSlotLabel(pickupAddress.pickupSlot)}
                    </p>
                  )}
                </div>

                {/* Separate Delivery Address Block */}
                <div className="p-2 bg-[#F6F4EF] rounded-lg border border-[#DCE0E6] space-y-0.5">
                  <div className="flex items-center justify-between gap-2 pb-0.5 border-b border-[#DCE0E6]">
                    <span className="text-[11px] font-bold text-[#1E2530]">
                      {t('Final Delivery', 'চূড়ান্ত ডেলিভারি ঠিকানা')}
                    </span>
                    <span
                      className={`text-[11px] font-bold font-mono tabular-nums ${
                        pricing.doorstepPickupFee === 0 ? 'text-[#166534]' : 'text-[#1E2530]'
                      }`}
                    >
                      {pricing.doorstepPickupFee === 0
                        ? t('FREE (৳0)', 'ফ্রি (৳০)')
                        : fmtMoney(pricing.doorstepPickupFee)}
                    </span>
                  </div>
                  <p className="font-bold text-[#1E2530]">
                    {effectiveDelivery.fullName || t('Name missing', 'নাম দেওয়া হয়নি')}{' '}
                    {effectiveDelivery.phone && (
                      <span className="font-mono font-normal text-[#434C5E]">({effectiveDelivery.phone})</span>
                    )}
                  </p>
                  <p className="text-[#434C5E]">
                    {effectiveDelivery.streetAddress || t('Street address missing', 'ঠিকানা দেওয়া হয়নি')}
                    {effectiveDelivery.apartmentFloor ? `, ${effectiveDelivery.apartmentFloor}` : ''}
                  </p>
                  <p className="text-[#5C6677]">
                    {[delivThanaName, delivDistrictName, delivDivisionName].filter(Boolean).join(', ')}
                  </p>
                  <p className="text-[11px] text-[#2C3A52] font-semibold pt-0.5 tabular-nums">
                    {deliveryEstimateLabel} · {estimatedDeliveryDateStr}
                  </p>
                </div>
              </div>
            ) : (
              <div className="p-2 sm:p-2.5 bg-[#F6F4EF] rounded-lg border border-[#DCE0E6] text-[11px] sm:text-xs space-y-0.5 leading-tight">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <p className="font-bold text-[#1E2530]">
                    {effectiveDelivery.fullName || t('Name missing', 'নাম দেওয়া হয়নি')}{' '}
                    {effectiveDelivery.phone && (
                      <span className="font-mono font-normal text-[#434C5E]">({effectiveDelivery.phone})</span>
                    )}
                  </p>
                  <span
                    className={`text-[11px] font-bold font-mono tabular-nums ${
                      pricing.doorstepPickupFee === 0 ? 'text-[#166534]' : 'text-[#1E2530]'
                    }`}
                  >
                    {pricing.doorstepPickupFee === 0
                      ? t('Delivery: Free (৳0)', 'ডেলিভারি: ফ্রি (৳০)')
                      : `${t('Delivery:', 'ডেলিভারি চার্জ:')} ${fmtMoney(pricing.doorstepPickupFee)}`}
                  </span>
                </div>
                <p className="text-[#434C5E]">
                  {effectiveDelivery.streetAddress || t('Street address missing', 'ঠিকানা দেওয়া হয়নি')}
                  {effectiveDelivery.apartmentFloor ? `, ${effectiveDelivery.apartmentFloor}` : ''}
                </p>
                <p className="text-[#5C6677]">
                  {[delivThanaName, delivDistrictName, delivDivisionName].filter(Boolean).join(', ')}
                </p>
                {needsPickup && (
                  <p className="text-[11px] text-[#166534] font-semibold pt-0.5">
                    {t(
                      'Same address: Rider picks up from & delivers back here',
                      'একই ঠিকানা: রাইডার এখান থেকে পিকআপ ও এখানেই ডেলিভারি দেবেন'
                    )}
                    {pickupAddress.pickupDate ? ` · ${pickupAddress.pickupDate}` : ''}
                    {pickupAddress.pickupSlot ? ` (${getPickupSlotLabel(pickupAddress.pickupSlot)})` : ''}
                  </p>
                )}
                <div className="pt-1 mt-1 border-t border-[#DCE0E6] text-[11px] text-[#1E2530] font-semibold flex items-center justify-between tabular-nums">
                  <span>{t('Est. Delivery:', 'সম্ভাব্য ডেলিভারি:')} {deliveryEstimateLabel}</span>
                  <span className="text-[#2C3A52] font-bold">{estimatedDeliveryDateStr}</span>
                </div>
              </div>
            )}
          </div>

          {/* 5. Payment Method Selector */}
          <div className="bg-[#FCFBF8] rounded-lg border border-[#DCE0E6] p-2.5 sm:p-3 shadow-xs space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-1.5 pb-1.5 border-b border-[#EFECE6]">
              <h3 className="text-xs sm:text-sm font-bold text-[#1E2530] flex items-center gap-1.5 font-serif-title min-w-0 leading-tight">
                <Wallet className="w-3.5 h-3.5 text-[#2C3A52] shrink-0" />
                <span>{t('Select Payment Method', 'পেমেন্ট মাধ্যম নির্বাচন')}</span>
              </h3>
              <span className="text-[11px] font-bold text-[#166534] bg-[#EDF7F0] px-1.5 py-0.5 rounded border border-[#B8E1C6] flex items-center gap-1 shrink-0 whitespace-nowrap leading-none">
                <ShieldCheck className="w-3 h-3 text-[#166534] shrink-0" />
                <span>{t('Secured Checkout', 'নিরাপদ পেমেন্ট')}</span>
              </span>
            </div>

            {advanceCalc.advanceRequired ? (
              <div className="space-y-1.5">
                {/* Shop-Fabric Advance Rule Notice */}
                <div className="px-2.5 py-1.5 rounded-lg bg-[#F6F4EF] border border-[#C5CBD4] text-[11px] text-[#1E2530] flex items-start gap-2">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#2C3A52] shrink-0 mt-0.5" />
                  <p className="leading-tight">
                    {t(advanceCalc.bannerTextEn, advanceCalc.bannerTextBn)}
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-1.5">
                  {/* Option 1: Advance Online + Remaining Cash on Delivery */}
                  <button
                    type="button"
                    disabled={!advanceCalc.canUseAdvancePlusCod}
                    aria-disabled={!advanceCalc.canUseAdvancePlusCod}
                    onClick={() => {
                      if (!advanceCalc.canUseAdvancePlusCod) return;
                      setPaymentMethod('sslcommerz');
                      setAdvanceChoice('advance');
                    }}
                    className={`px-2.5 py-1.5 sm:px-3 sm:py-2 rounded-lg border text-left transition-all ${
                      !advanceCalc.canUseAdvancePlusCod
                        ? 'border-[#DCE0E6] bg-[#F6F4EF] opacity-65 cursor-not-allowed'
                        : effectiveAdvanceOption === 'advance'
                        ? 'border-[#2C3A52] bg-[#F6F4EF] ring-1 ring-[#2C3A52]/20 cursor-pointer active:scale-[0.99]'
                        : 'border-[#DCE0E6] bg-[#FCFBF8] hover:bg-[#F6F4EF] cursor-pointer active:scale-[0.99]'
                    }`}
                  >
                    <div className="flex items-start gap-2">
                      <div className="w-7 h-7 rounded-md bg-[#2C3A52] text-[#FCFBF8] flex items-center justify-center shrink-0 font-black text-[11px] font-mono tabular-nums shadow-xs">
                        {advanceCalc.mode === 'percentage' ? `${fmtNum(advanceCalc.percent)}%` : '৳'}
                      </div>
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
                          <div className="flex flex-wrap items-center gap-1 min-w-0">
                            <h4 className="text-xs font-bold text-[#1E2530] leading-tight">
                              {t(advanceCalc.planTitleEn, advanceCalc.planTitleBn)}
                            </h4>
                            {advanceCalc.canUseAdvancePlusCod && (
                              <span className="px-1.5 py-0 bg-[#2C3A52] text-[#FCFBF8] rounded text-[10px] font-bold shrink-0 whitespace-nowrap leading-tight">
                                {t('Recommended', 'প্রস্তাবিত')}
                              </span>
                            )}
                          </div>
                          {advanceCalc.canUseAdvancePlusCod ? (
                            <span className="text-[11px] font-mono tabular-nums font-bold text-[#166534] shrink-0 whitespace-nowrap leading-tight">
                              {fmtMoney(advanceCalc.advanceAmount)} {t('Now', 'এখন')}
                            </span>
                          ) : (
                            <span className="text-[11px] font-bold text-[#9A5B06] shrink-0 whitespace-nowrap leading-tight">
                              {!isCodAllowed
                                ? t('COD off in this district', 'এই জেলায় COD বন্ধ')
                                : t('100% online required', '১০০% অনলাইন প্রযোজ্য')}
                            </span>
                          )}
                        </div>

                        {advanceCalc.canUseAdvancePlusCod ? (
                          <>
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#434C5E] font-mono tabular-nums leading-tight">
                              <span>
                                <strong className="text-[#166534]">{t('Online Now:', 'এখন অনলাইনে:')}</strong>{' '}
                                {fmtMoney(advanceCalc.advanceAmount)}
                              </span>
                              <span>·</span>
                              <span>
                                <strong className="text-[#1E2530]">{t('Due on Delivery (COD):', 'ডেলিভারিতে বাকি (COD):')}</strong>{' '}
                                {fmtMoney(advanceCalc.remainingCodAmount)}
                              </span>
                            </div>
                            <div className="flex items-center gap-1 flex-wrap text-[10px] sm:text-[11px] font-semibold text-[#434C5E]">
                              <span className="px-1.5 py-0 bg-[#FCFBF8] rounded border border-[#DCE0E6]">{t('bKash', 'বিকাশ')}</span>
                              <span className="px-1.5 py-0 bg-[#FCFBF8] rounded border border-[#DCE0E6]">{t('Nagad', 'নগদ')}</span>
                              <span className="px-1.5 py-0 bg-[#FCFBF8] rounded border border-[#DCE0E6]">{t('Rocket', 'রকেট')}</span>
                              <span className="px-1.5 py-0 bg-[#FCFBF8] rounded border border-[#DCE0E6]">{t('Visa / Master', 'ভিসা / মাস্টার')}</span>
                            </div>
                          </>
                        ) : (
                          <p className="text-[11px] text-[#7A4704] leading-tight">
                            {!isCodAllowed
                              ? t(codEligibility.messageEn, codEligibility.messageBn)
                              : t(
                                  '100% upfront payment is configured for shop-fabric orders. Please pay the full amount online below.',
                                  'দোকানের ফেব্রিক অর্ডারে ১০০% অগ্রিম চালু রয়েছে। অনুগ্রহ করে নিচে সম্পূর্ণ বিল অনলাইনে পরিশোধ করুন।'
                                )}
                          </p>
                        )}
                      </div>
                    </div>
                  </button>

                  {/* Option 2: 100% Full Online Payment */}
                  <button
                    type="button"
                    onClick={() => {
                      setPaymentMethod('sslcommerz');
                      setAdvanceChoice('full');
                    }}
                    className={`px-2.5 py-1.5 sm:px-3 sm:py-2 rounded-lg border text-left transition-all cursor-pointer active:scale-[0.99] ${
                      effectiveAdvanceOption === 'full'
                        ? 'border-[#2C3A52] bg-[#F6F4EF] ring-1 ring-[#2C3A52]/20'
                        : 'border-[#DCE0E6] bg-[#FCFBF8] hover:bg-[#F6F4EF]'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <div className="w-7 h-7 rounded-md bg-[#EFECE6] border border-[#C5CBD4] text-[#2C3A52] flex items-center justify-center shrink-0 font-black text-[11px]">
                        SSL
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
                          <h4 className="text-xs font-bold text-[#1E2530] leading-tight">
                            {t('Pay 100% Online (Full Payment)', '১০০% সম্পূর্ণ অনলাইন পেমেন্ট')}
                          </h4>
                          <span className="text-[11px] font-mono tabular-nums font-bold text-[#1E2530] shrink-0 whitespace-nowrap leading-tight">
                            {fmtMoney(pricing.grandTotal)} · {t('0% Fee', '০% চার্জ')}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#434C5E] mt-0.5 leading-tight">
                          {t(
                            'Pay the full amount securely now via bKash, Nagad, Rocket or Card — nothing left to pay at delivery.',
                            'বিকাশ, নগদ, রকেট বা কার্ডে সম্পূর্ণ বিল এখনই পরিশোধ করুন — ডেলিভারির সময় আর কোনো টাকা দিতে হবে না।'
                          )}
                        </p>
                      </div>
                    </div>
                  </button>
                </div>

                {!isCodAllowed && (
                  <div
                    role="status"
                    className="p-2 rounded-lg bg-[#FFF8EB] border border-[#EBC685] text-[11px] text-[#7A4704] flex items-start gap-1.5"
                  >
                    <AlertCircle className="w-3.5 h-3.5 text-[#9A5B06] shrink-0 mt-0.5" />
                    <span className="leading-tight">
                      {t(codEligibility.messageEn, codEligibility.messageBn)}
                    </span>
                  </div>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-1.5">
                {/* SSLCommerz Online Payment */}
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => setPaymentMethod('sslcommerz')}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setPaymentMethod('sslcommerz');
                    }
                  }}
                  className={`px-2.5 py-1.5 sm:px-3 sm:py-2 rounded-lg border text-left transition-all cursor-pointer active:scale-[0.99] ${
                    isOnlinePayment
                      ? 'border-[#2C3A52] bg-[#F6F4EF] ring-1 ring-[#2C3A52]/20'
                      : 'border-[#DCE0E6] bg-[#FCFBF8] hover:bg-[#F6F4EF]'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-md bg-[#2C3A52] text-[#FCFBF8] flex items-center justify-center shrink-0 font-black text-[11px] shadow-xs">
                      SSL
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
                        <div className="flex flex-wrap items-center gap-1 min-w-0">
                          <h4 className="text-xs font-bold text-[#1E2530] leading-tight">
                            {t('SSLCommerz Online Payment', 'এসএসএলকমার্জ অনলাইন পেমেন্ট')}
                          </h4>
                          <span className="px-1.5 py-0 bg-[#2C3A52] text-[#FCFBF8] rounded text-[10px] font-bold shrink-0 whitespace-nowrap leading-tight">
                            {t('Recommended', 'প্রস্তাবিত')}
                          </span>
                        </div>
                        <span className="text-[11px] font-mono font-bold text-[#166534] shrink-0 whitespace-nowrap leading-tight">
                          {t('0% Fee', '০% চার্জ')}
                        </span>
                      </div>

                      {/* Compact partner labels */}
                      <div className="flex items-center gap-1 mt-1 flex-wrap text-[10px] sm:text-[11px] font-semibold text-[#434C5E]">
                        <span className="px-1.5 py-0 bg-[#FCFBF8] rounded border border-[#DCE0E6]">{t('bKash', 'বিকাশ')}</span>
                        <span className="px-1.5 py-0 bg-[#FCFBF8] rounded border border-[#DCE0E6]">{t('Nagad', 'নগদ')}</span>
                        <span className="px-1.5 py-0 bg-[#FCFBF8] rounded border border-[#DCE0E6]">{t('Rocket', 'রকেট')}</span>
                        <span className="px-1.5 py-0 bg-[#FCFBF8] rounded border border-[#DCE0E6]">{t('Visa / Master', 'ভিসা / মাস্টার')}</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Cash on Delivery (COD) */}
                <button
                  type="button"
                  disabled={!isCodAllowed}
                  aria-disabled={!isCodAllowed}
                  onClick={() => {
                    if (!isCodAllowed) return;
                    setPaymentMethod('cod');
                  }}
                  className={`px-2.5 py-1.5 sm:px-3 sm:py-2 rounded-lg border text-left transition-all flex items-center gap-2 ${
                    !isCodAllowed
                      ? 'border-[#DCE0E6] bg-[#F6F4EF] opacity-65 cursor-not-allowed'
                      : paymentMethod === 'cod'
                      ? 'border-[#2C3A52] bg-[#F6F4EF] ring-1 ring-[#2C3A52]/20 cursor-pointer active:scale-[0.99]'
                      : 'border-[#DCE0E6] bg-[#FCFBF8] hover:bg-[#F6F4EF] cursor-pointer active:scale-[0.99]'
                  }`}
                >
                  <div
                    className={`w-7 h-7 rounded-md border flex items-center justify-center shrink-0 ${
                      !isCodAllowed
                        ? 'bg-[#EFECE6] border-[#DCE0E6] text-[#64748B]'
                        : 'bg-[#EFECE6] border-[#C5CBD4] text-[#2C3A52]'
                    }`}
                  >
                    <Banknote className={`w-3.5 h-3.5 ${!isCodAllowed ? 'text-[#64748B]' : 'text-[#2C3A52]'}`} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-0.5 sm:gap-2">
                      <h4
                        className={`text-xs font-bold leading-tight ${
                          !isCodAllowed ? 'text-[#5C6677]' : 'text-[#1E2530]'
                        }`}
                      >
                        {t('Cash on Delivery (COD)', 'ক্যাশ অন ডেলিভারি (হাতে পেয়ে পেমেন্ট)')}
                      </h4>
                      {!isCodAllowed ? (
                        <span className="text-[11px] font-bold text-[#9A5B06] shrink-0 whitespace-nowrap leading-tight">
                          {t('Not available in this district', 'এই জেলায় বন্ধ রয়েছে')}
                        </span>
                      ) : (
                        <span className="text-[11px] font-mono tabular-nums font-bold text-[#1E2530] shrink-0 whitespace-nowrap leading-tight">
                          {fmtMoney(pricing.grandTotal)} · {t('On Delivery', 'ডেলিভারিতে')}
                        </span>
                      )}
                    </div>
                    {!isCodAllowed && (
                      <p className="text-[11px] text-[#7A4704] mt-0.5 leading-tight">
                        {t(codEligibility.messageEn, codEligibility.messageBn)}
                      </p>
                    )}
                  </div>
                </button>

                {!isCodAllowed && (
                  <div
                    role="status"
                    className="p-2 rounded-lg bg-[#FFF8EB] border border-[#EBC685] text-[11px] text-[#7A4704] flex items-start gap-1.5"
                  >
                    <AlertCircle className="w-3.5 h-3.5 text-[#9A5B06] shrink-0 mt-0.5" />
                    <span className="leading-tight">
                      {t(codEligibility.messageEn, codEligibility.messageBn)}
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* Direct Manual bKash/Nagad Advance Toggle (visible ONLY when Admin configures numbers) */}
            {paymentConfig?.manualAdvance?.enabled && (advanceCalc.advanceRequired || paymentMethod !== 'cod') && (
              <div className="mt-2.5 pt-2.5 border-t border-[#DCE0E6]">
                <label className="flex items-start gap-2.5 p-2.5 rounded-lg border border-[#DCE0E6] bg-[#F6F4EF] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={preferManualAdvance}
                    onChange={(e) => setPreferManualAdvance(e.target.checked)}
                    className="w-4 h-4 mt-0.5 rounded border-[#C5CBD4] accent-[#2C3A52]"
                  />
                  <div className="text-xs leading-snug">
                    <span className="font-bold text-[#1E2530] block">
                      {t(
                        'Pay manually via bKash / Nagad Send Money (Enter TrxID)',
                        'বিকাশ / নগদ নম্বরে সরাসরি টাকা পাঠিয়ে TrxID জমা দিন'
                      )}
                    </span>
                    <span className="text-[11px] text-[#5C6677]">
                      {t(
                        'Send advance directly to our official bKash/Nagad number and enter your TrxID — our team verifies and confirms your order promptly.',
                        'আমাদের অফিসিয়াল বিকাশ/নগদ নম্বরে অগ্রিম পাঠিয়ে TrxID দিন — আমাদের টিম দ্রুত যাচাই করে অর্ডার নিশ্চিত করবে।'
                      )}
                    </span>
                  </div>
                </label>
              </div>
            )}

            {/* Friendly Gateway Unavailable / Manual bKash-Nagad Advance Fallback Panel */}
            {gatewayFallback && (
              <div className="mt-3">
                <ManualAdvanceFallbackPanel
                  fallback={gatewayFallback}
                  mode={preferManualAdvance ? 'direct_manual' : 'gateway_error'}
                  isBusy={isProcessing}
                  onRetryOnline={() => {
                    setPreferManualAdvance(false);
                    handlePlaceOrder();
                  }}
                  onSwitchToCod={gatewayFallback.canUseCodFallback ? handleFallbackSwitchToCod : undefined}
                  onManualSubmitted={(res) => {
                    pendingOrderRef.current = null;
                    setGatewayFallback(null);
                    navigate(res.redirectUrl, { replace: true });
                  }}
                />
              </div>
            )}
          </div>
        </div>

        {/* Right Col: Price Breakdown, Coupon & Desktop CTA */}
        <div className="space-y-2.5">
          <div className="bg-[#FCFBF8] rounded-lg border border-[#DCE0E6] p-2.5 sm:p-3 shadow-xs space-y-2 lg:sticky lg:top-20">
            <h3 className="text-xs sm:text-sm font-bold text-[#1E2530] pb-1.5 border-b border-[#DCE0E6] font-serif-title flex items-center justify-between leading-tight">
              <span>{t('Pricing Breakdown', 'বিলের বিবরণ')}</span>
              <Sparkles className="w-3.5 h-3.5 text-[#2C3A52] shrink-0" />
            </h3>

            <div className="space-y-1 text-xs leading-tight">
              <div className="flex items-center justify-between gap-2 text-[#434C5E]">
                <span className="min-w-0">{t('Base Stitching Fee', 'বেস সেলাই চার্জ')}:</span>
                <span className="font-bold text-[#1E2530] font-mono tabular-nums shrink-0 whitespace-nowrap">
                  {fmtMoney(pricing.basePrice)}
                </span>
              </div>

              {pricing.customizationTotal !== 0 && (
                <div
                  className={`flex items-center justify-between gap-2 ${
                    pricing.customizationTotal < 0 ? 'text-[#166534] font-semibold' : 'text-[#434C5E]'
                  }`}
                >
                  <span className="min-w-0">
                    {pricing.customizationTotal < 0
                      ? t('Style Adjustment', 'স্টাইল ছাড় / সমন্বয়')
                      : t('Custom Styling & Monogram', 'স্টাইলিং ও মনোগ্রাম')}
                    :
                  </span>
                  <span
                    className={`font-bold font-mono tabular-nums shrink-0 whitespace-nowrap ${
                      pricing.customizationTotal < 0 ? 'text-[#166534]' : 'text-[#1E2530]'
                    }`}
                  >
                    {pricing.customizationTotal < 0
                      ? `- ${fmtMoney(Math.abs(pricing.customizationTotal))}`
                      : `+ ${fmtMoney(pricing.customizationTotal)}`}
                  </span>
                </div>
              )}

              {pricing.fabricCost > 0 && (
                <div className="flex items-center justify-between gap-2 text-[#1E2530] font-semibold bg-[#EFECE6] px-2 py-1 rounded-md border border-[#DCE0E6]">
                  <span className="min-w-0">{t('Shop Provided Fabric', 'দোকানের কাপড়ের মূল্য')}:</span>
                  <span className="font-bold font-mono tabular-nums text-[#1E2530] shrink-0 whitespace-nowrap">
                    + {fmtMoney(pricing.fabricCost)}
                  </span>
                </div>
              )}

              {pricing.liningFee > 0 && (
                <div className="flex items-center justify-between gap-2 text-[#434C5E]">
                  <span className="min-w-0">{t('Inner Lining (Astra)', 'ভিতরের আস্তর (এস্টার)')}:</span>
                  <span className="font-bold text-[#1E2530] font-mono tabular-nums shrink-0 whitespace-nowrap">
                    + {fmtMoney(pricing.liningFee)}
                  </span>
                </div>
              )}

              {pricing.deliverySpeedFee > 0 && (
                <div className="flex items-center justify-between gap-2 text-[#434C5E]">
                  <span className="min-w-0">{t('Express Delivery Fee', 'দ্রুত ডেলিভারি চার্জ')}:</span>
                  <span className="font-bold text-[#1E2530] font-mono tabular-nums shrink-0 whitespace-nowrap">
                    + {fmtMoney(pricing.deliverySpeedFee)}
                  </span>
                </div>
              )}

              <div className="flex items-center justify-between gap-2 text-[#434C5E]">
                <span className="min-w-0">{t('Pickup & Delivery', 'পিকআপ ও ডেলিভারি চার্জ')}:</span>
                <span className="font-bold text-[#1E2530] font-mono tabular-nums shrink-0 whitespace-nowrap">
                  {pricing.doorstepPickupFee === 0 ? (
                    <span className="text-[#166534] font-bold">{t('FREE', 'ফ্রি')}</span>
                  ) : (
                    fmtMoney(pricing.doorstepPickupFee)
                  )}
                </span>
              </div>

              {pricing.discountAmount > 0 && (
                <div className="flex items-center justify-between gap-2 text-[#166534] font-bold bg-[#EDF7F0] px-2 py-1 rounded-md border border-[#B8E1C6]">
                  <span className="min-w-0 truncate">
                    {t('Promo Discount', 'প্রোমো ছাড়')}
                    {appliedPromoCode ? ` (${appliedPromoCode})` : ''}:
                  </span>
                  <span className="font-mono tabular-nums shrink-0 whitespace-nowrap">
                    - {fmtMoney(pricing.discountAmount)}
                  </span>
                </div>
              )}

              {/* Total Order Value */}
              <div className="pt-2 border-t border-[#DCE0E6] flex items-baseline justify-between gap-2">
                <div className="min-w-0">
                  <span className="text-xs font-bold text-[#1E2530] block leading-tight">
                    {t('Total Order Value', 'সর্বমোট বিল')}
                  </span>
                  <span className="text-[11px] text-[#5C6677] leading-tight">
                    {t('Est. delivery:', 'সম্ভাব্য ডেলিভারি:')} {deliveryEstimateLabel}
                  </span>
                </div>
                <span className="text-lg sm:text-xl font-black text-[#1E2530] font-mono tabular-nums shrink-0 whitespace-nowrap leading-none">
                  {fmtMoney(pricing.grandTotal)}
                </span>
              </div>

              {/* Advance Payment Split Summary */}
              {advanceCalc.advanceRequired && effectiveAdvanceOption === 'advance' && (
                <div className="mt-1.5 p-2 rounded-lg bg-[#EDF7F0] border border-[#B8E1C6] space-y-1 text-[11px]">
                  <div className="flex items-center justify-between gap-2 text-[#166534] font-bold">
                    <span>
                      {t(
                        `Advance payable now (${advanceCalc.summaryLabelEn})`,
                        `এখন প্রদেয় অগ্রিম (${advanceCalc.summaryLabelBn})`
                      )}
                    </span>
                    <span className="font-mono tabular-nums shrink-0">{fmtMoney(payableNow)}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[#1E2530] font-semibold">
                    <span>{t('COD due on delivery', 'ডেলিভারিতে বাকি (COD)')}</span>
                    <span className="font-mono tabular-nums shrink-0">{fmtMoney(remainingOnDelivery)}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#B8E1C6] text-[#1E2530] font-bold">
                    <span>{t('Total', 'মোট বিল')}</span>
                    <span className="font-mono tabular-nums shrink-0">{fmtMoney(payableNow + remainingOnDelivery)}</span>
                  </div>
                </div>
              )}
            </div>

            {/* Coupon Code Section with Active Chip + Remove */}
            <div className="pt-2 border-t border-[#DCE0E6] space-y-1.5">
              <div className="text-[11px] sm:text-xs font-bold text-[#1E2530] flex items-center gap-1 leading-tight">
                <Tag className="w-3 h-3 text-[#2C3A52]" />
                <span>{t('Coupon Code', 'কুপন কোড')}</span>
              </div>

              {appliedPromoCode ? (
                <div className="flex items-center justify-between gap-1.5 px-2 py-1 rounded-md bg-[#EDF7F0] border border-[#B8E1C6] text-xs">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <Check className="w-3 h-3 text-[#166534] shrink-0" />
                    <span className="font-mono font-bold text-[#166534] truncate">{appliedPromoCode}</span>
                    <span className="text-[#166534] font-semibold font-mono tabular-nums whitespace-nowrap">
                      (-{fmtMoney(pricing.discountAmount)})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleRemovePromo}
                    className="px-1.5 py-0.5 rounded bg-[#FCFBF8] hover:bg-red-50 text-[#434C5E] hover:text-red-700 border border-[#C5CBD4] text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors shrink-0 leading-tight"
                    aria-label={t('Remove coupon', 'কুপন সরান')}
                  >
                    <X className="w-3 h-3" />
                    <span>{t('Remove', 'সরান')}</span>
                  </button>
                </div>
              ) : (
                <form onSubmit={handleApplyPromo} className="flex gap-1.5">
                  <input
                    ref={promoInputRef}
                    type="text"
                    value={promoInput}
                    onChange={(e) => setPromoInput(e.target.value)}
                    placeholder={t('Enter promo code', 'প্রোমো কোড লিখুন')}
                    className="flex-1 min-w-0 px-2.5 py-1 text-xs uppercase rounded-md border border-[#C5CBD4] bg-[#FCFBF8] placeholder:text-[#5C6677] text-[#1E2530] leading-tight focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/20"
                  />
                  <button
                    type="submit"
                    className="px-2.5 py-1 bg-[#EFECE6] hover:bg-[#E2DDD4] text-[#1E2530] border border-[#C5CBD4] rounded-md text-xs font-bold transition-colors cursor-pointer shrink-0 whitespace-nowrap leading-tight"
                  >
                    {t('Apply', 'প্রয়োগ করুন')}
                  </button>
                </form>
              )}

              {promoFeedback && (
                <p className={`text-[11px] font-semibold leading-tight ${promoFeedback.success ? 'text-[#166534]' : 'text-red-700'}`}>
                  {promoFeedback.message}
                </p>
              )}
            </div>

            {/* Desktop Action Buttons (Hidden on Mobile because MobileBottomActionBar carries both Cart & Place Order) */}
            <div className="hidden md:block space-y-1.5 pt-1">
              <button
                type="button"
                onClick={handleAddToCart}
                className="w-full py-1.5 px-3 rounded-lg bg-[#EFECE6] hover:bg-[#E2DDD4] text-[#1E2530] border border-[#C5CBD4] font-bold text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer shadow-2xs leading-tight"
              >
                <ShoppingBag className="w-3.5 h-3.5 text-[#2C3A52] shrink-0" />
                <span className="truncate">
                  {editingCartItemId
                    ? t('Update Cart Item', 'কার্ট আইটেম আপডেট করুন')
                    : fabricDetails.fabricSource === 'shop_fabric'
                    ? t('Add to Cart & Shop More', 'কার্টে যোগ করুন ও আরও শপিং করুন')
                    : t('Add Tailoring to Cart & Shop More', 'নিজস্ব কাপড়ের সেলাই কার্টে রাখুন')}
                </span>
                <Plus className="w-3.5 h-3.5 text-[#2C3A52] shrink-0" />
              </button>

              {isReviewAreaBlocked && (
                <AreaUnavailableBanner
                  result={blockedReviewAreaResult}
                  lang={lang}
                  compact={true}
                />
              )}

              <button
                type="button"
                disabled={isProcessing || isReviewAreaBlocked}
                onClick={handlePlaceOrder}
                className="w-full py-2 px-3 rounded-lg bg-[#2C3A52] hover:bg-[#1F2A3D] text-[#FCFBF8] font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-all shadow-sm cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed leading-tight"
              >
                <Lock className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {isProcessing
                    ? t('Processing Order...', 'অর্ডার প্রক্রিয়া চলছে...')
                    : isReviewAreaBlocked
                    ? t('Service Unavailable in Selected Area', 'নির্বাচিত এলাকায় সার্ভিস বন্ধ রয়েছে')
                    : !advanceCalc.advanceRequired && paymentMethod === 'cod'
                    ? fabricDetails.fabricSource === 'shop_fabric'
                      ? t('Confirm Order (Cash on Delivery)', 'অর্ডার কনফার্ম করুন (ক্যাশ অন ডেলিভারি)')
                      : t('Confirm Order (Home Fabric Pickup)', 'অর্ডার কনফার্ম করুন (কাপড় পিকআপ)')
                    : advanceCalc.advanceRequired && effectiveAdvanceOption === 'advance'
                    ? t(
                        `Pay Advance (${fmtMoney(payableNow)})`,
                        `অগ্রিম পরিশোধ করুন (${fmtMoney(payableNow)})`
                      )
                    : t(
                        `Pay Online (${fmtMoney(payableNow)})`,
                        `অনলাইনে পরিশোধ করুন (${fmtMoney(payableNow)})`
                      )}
                </span>
                {!isProcessing && !isReviewAreaBlocked && (
                  <ArrowRight className="w-3.5 h-3.5 text-[#FCFBF8] shrink-0" />
                )}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Sticky Bottom Action Bar for Mobile */}
      <MobileBottomActionBar
        step="checkout"
        onNext={handlePlaceOrder}
        onAddToCart={handleAddToCart}
        addToCartLabel={editingCartItemId ? t('Save', 'সেভ') : t('Cart', 'কার্ট')}
        isProcessing={isProcessing}
        overrideAmount={payableNow}
        overrideSummaryLabel={mobileSummaryLabel}
        primaryCtaLabel={mobilePrimaryCtaLabel}
      />

      {/* Post Add to Cart Choice Modal */}
      {showPostAddModal && (
        <ViewportPortal onClose={() => setShowPostAddModal(false)}>
          <div
            className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-4 modal-backdrop-dorji overscroll-contain animate-fadeIn"
            onClick={(e) => {
              if (e.target === e.currentTarget) setShowPostAddModal(false);
            }}
            role="dialog"
            aria-modal="true"
          >
            <div className="bg-[#FCFBF8] rounded-2xl max-w-md w-full max-h-[90dvh] overflow-y-auto p-5 sm:p-6 shadow-2xl border border-[#C5CBD4] text-center space-y-4 animate-modalPop">
              <div className="w-14 h-14 rounded-full bg-[#EDF7F0] text-[#166534] border border-[#B8E1C6] flex items-center justify-center mx-auto shadow-inner">
                <Check className="w-7 h-7" />
              </div>

              <div>
                <h3 className="text-lg font-bold text-[#1E2530] font-serif-title">
                  {postAddUpdated
                    ? t('Cart Item Updated!', 'কার্ট আইটেম আপডেট হয়েছে!')
                    : t('Added to Shopping Cart!', 'কার্টে সফলভাবে যুক্ত হয়েছে!')}
                </h3>
                <p className="text-sm text-[#434C5E] mt-1">
                  {t(
                    `Your custom tailored ${activeGarment.nameEn} is saved in your cart (${cartCount} total items) so you can combine it with ready-made clothes or more tailoring pieces.`,
                    `আপনার কাস্টমাইজড ${activeGarment.nameBn} কার্টে সংরক্ষিত হয়েছে (মোট ${fmtNum(cartCount)}টি আইটেম) — এখন রেডিমেড বা আরও সেলাই পোশাক একসাথে অর্ডার করতে পারবেন।`
                  )}
                </p>
              </div>

              <div className="p-3 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6] text-left text-xs space-y-1">
                <div className="flex justify-between gap-2 font-bold text-[#1E2530] text-sm">
                  <span className="truncate">{t(activeGarment.nameEn, activeGarment.nameBn)}</span>
                  <span className="font-mono tabular-nums text-[#2C3A52] shrink-0">
                    {fmtMoney(pricing.basePrice + pricing.customizationTotal + pricing.fabricCost + pricing.liningFee)}
                  </span>
                </div>
                <p className="text-[#434C5E] text-xs">
                  {fabricDetails.fabricSource === 'shop_fabric' && selectedShopFabric
                    ? `${t('Fabric:', 'কাপড়:')} ${t(
                        selectedShopFabric.nameEn,
                        selectedShopFabric.nameBn || selectedShopFabric.nameEn
                      )} (${fmtNum(fabricDetails.lengthGaz)} ${t('Gaz', 'গজ')})`
                    : t(
                        'Fabric: Customer Own Fabric (Pickup scheduled at checkout)',
                        'কাপড়: আপনার নিজস্ব কাপড় (চেকআউটে পিকআপ ঠিক করবেন)'
                      )}
                </p>
              </div>

              <div className="space-y-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowPostAddModal(false);
                    clearActiveWizardDraft();
                    setIsCartOpen(true);
                  }}
                  className="w-full py-3 bg-[#2C3A52] hover:bg-[#1F2A3D] text-[#FCFBF8] rounded-xl text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-sm"
                >
                  <ShoppingBag className="w-4 h-4" />
                  <span>{t('View Cart & Checkout All Items', 'কার্ট দেখুন ও সব আইটেম একসাথে অর্ডার করুন')}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowPostAddModal(false);
                    clearActiveWizardDraft();
                    setActiveStep('catalog');
                  }}
                  className="w-full py-2.5 bg-[#EFECE6] hover:bg-[#E2DDD4] text-[#1E2530] border border-[#C5CBD4] rounded-xl text-sm font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>{t('Tailor Another Garment', 'অন্য আরেকটি পোশাক সেলাই করুন')}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowPostAddModal(false);
                    clearActiveWizardDraft();
                    navigate('/ready-made');
                  }}
                  className="w-full py-2.5 bg-[#FCFBF8] hover:bg-[#F6F4EF] text-[#1E2530] border border-[#DCE0E6] rounded-xl text-sm font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Package className="w-4 h-4 text-[#2C3A52]" />
                  <span>{t('Browse Ready-Made Clothes', 'রেডিমেড পোশাক দেখুন')}</span>
                </button>
              </div>
            </div>
          </div>
        </ViewportPortal>
      )}

      {/* Optional Customer Auth Modal */}
      {authModalOpen && (
        <Suspense fallback={null}>
          <CustomerAuthModal
            isOpen={authModalOpen}
            onClose={() => setAuthModalOpen(false)}
            defaultMode="login"
          />
        </Suspense>
      )}
    </div>
  );
};
