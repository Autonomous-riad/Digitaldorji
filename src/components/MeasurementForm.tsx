import React, { Suspense, useState, useMemo, useEffect, useRef } from 'react';
import { useTailor } from '../context/TailorContext';
import { lazyNamed } from '../utils/lazyWithRetry';
import { MeasurementMethod, MeasurementSchemaField } from '../types/tailor';
import { syncMeasurementPromptsToFields } from '../utils/measurementPromptSync';
import { ModalShell } from './common/ModalShell';
import { NumericInput } from './common/NumericInput';
import { ViewportPortal } from './common/ViewportPortal';
import { 
  Ruler, 
  ArrowLeft, 
  ArrowRight, 
  Check, 
  Info, 
  BookmarkCheck, 
  Layers, 
  HelpCircle, 
  Plus, 
  Minus, 
  Save, 
  Shirt,
  AlertCircle,
  Eye,
  X,
  Truck,
  Scissors,
  Tag,
  PackageCheck,
  Sparkles,
  MapPin,
  ShoppingBag
} from 'lucide-react';
import { useReadyMadeCart } from '../context/ReadyMadeCartContext';
import { useRouter } from '../context/RouterContext';
import { MobileBottomActionBar } from './MobileBottomActionBar';
import { UseMyClothesReference } from './UseMyClothesReference';
import { SizeGuideTooltip } from './common/SizeGuideTooltip';

const MeasurementGuideModal = lazyNamed(
  () => import('./MeasurementGuideModal'),
  'MeasurementGuideModal'
);
const HowToMeasureInteractiveGuide = lazyNamed(
  () => import('./measurement/HowToMeasureInteractiveGuide'),
  'HowToMeasureInteractiveGuide'
);
import { 
  inchToCm, 
  cmToInch, 
  formatMeasurementWithUnit, 
  validateMeasurementValue 
} from '../utils/measurementConverter';
import { evaluateStoreFreeZone, findMatchingFreePickupZone } from '../utils/geoDistance';
import { normalizeBDPhone, bdPhoneRegex } from '../utils/validation';
import { toast } from 'sonner';

export const MeasurementForm: React.FC = () => {
  const { 
    t,
    lang,
    activeGarment, 
    measurementMethod, 
    setMeasurementMethod,
    measurements, 
    updateMeasurement, 
    selectedSizePreset, 
    applySizePreset,
    referenceClothDetails,
    updateReferenceClothDetails,
    selectedCustomizations,
    stitchingSpecs,
    selectedShopFabric,
    shopSettings,
    pickupAddress,
    deliveryUrgency,
    savedProfiles,
    saveCurrentAsProfile,
    loadSavedProfile,
    fabricDetails,
    updateFabricDetails,
    calculatePricing,
    buildOrderObject,
    openFabricCatalogForOrder,
    editingCartItemId,
    setEditingCartItemId,
    clearActiveWizardDraft,
    setActiveStep 
  } = useTailor();

  const { addTailoredGarmentToCart, setIsCartOpen } = useReadyMadeCart();
  const { navigate } = useRouter();

  const [isGuideOpen, setIsGuideOpen] = useState(false);
  const [profileNameInput, setProfileNameInput] = useState('');
  const [personNameInput, setPersonNameInput] = useState('');
  const [showSaveProfileModal, setShowSaveProfileModal] = useState(false);
  const profileNameInputRef = useRef<HTMLInputElement>(null);
  const [saveSuccessMsg, setSaveSuccessMsg] = useState(false);
  const [fitSilhouette, setFitSilhouette] = useState<'slim' | 'regular' | 'comfort'>('regular');
  const [displayUnit, setDisplayUnit] = useState<'inch' | 'cm'>('inch');
  const [activeDiagramPreview, setActiveDiagramPreview] = useState<{ field: MeasurementSchemaField; diagramSrc: string } | null>(null);
  const [sampleValidationCount, setSampleValidationCount] = useState(0);
  const [showQuickCartModal, setShowQuickCartModal] = useState(false);
  const [quickCartNote, setQuickCartNote] = useState('');
  const [postAddSummary, setPostAddSummary] = useState<{
    garmentNameEn: string;
    garmentNameBn: string;
    fabricLabelEn: string;
    fabricLabelBn: string;
    totalPrice: number;
    wasUpdated: boolean;
  } | null>(null);

  // Interactive 'How to Measure' guide states triggered on hover & focus
  const [hoveredField, setHoveredField] = useState<MeasurementSchemaField | null>(null);
  const [focusedField, setFocusedField] = useState<MeasurementSchemaField | null>(null);
  const [lastHoveredField, setLastHoveredField] = useState<MeasurementSchemaField | null>(null);
  const [pinnedField, setPinnedField] = useState<MeasurementSchemaField | null>(null);
  const [isGuidePinned, setIsGuidePinned] = useState<boolean>(false);
  const [showLiveGuidePanel, setShowLiveGuidePanel] = useState<boolean>(true);
  const [showFloatingCompanion, setShowFloatingCompanion] = useState<boolean>(true);
  const [activeInteractiveModalField, setActiveInteractiveModalField] = useState<MeasurementSchemaField | null>(null);

  useEffect(() => {
    if (!activeInteractiveModalField && !activeDiagramPreview) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActiveInteractiveModalField(null);
        setActiveDiagramPreview(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeInteractiveModalField, activeDiagramPreview]);

  // Normalized schema fields: use synced measurement_schema.fields or measurementFields (or raw measurementSchema prompts)
  const schemaFields: MeasurementSchemaField[] = useMemo(() => {
    if (!activeGarment) return [];
    const anyGarment = activeGarment as any;
    if (Array.isArray(activeGarment.measurement_schema?.fields)) {
      return activeGarment.measurement_schema.fields;
    }
    if (Array.isArray(anyGarment.measurementSchema)) {
      return syncMeasurementPromptsToFields(
        anyGarment.measurementSchema,
        activeGarment.measurementFields
      ).measurement_schema.fields;
    }
    // Fallback adapter for legacy measurementFields
    return (activeGarment.measurementFields || []).map((f) => ({
      key: f.key || f.id,
      label_en: f.nameEn,
      label_bn: f.nameBn,
      required: f.required !== false,
      min: f.minInch,
      max: f.maxInch,
      default: f.defaultInch,
      diagram: f.diagram || (f.id.includes('shoulder') ? 'shoulder' : f.id.includes('chest') || f.id.includes('bust') ? 'chest' : f.id.includes('waist') ? 'waist' : f.id.includes('sleeve') ? 'sleeve' : f.id.includes('neck') ? 'neck' : f.id.includes('length') ? 'length' : 'shoulder'),
      image: f.image,
      step: f.step,
      hint_en: f.hintEn || f.description,
      hint_bn: f.hintBn
    }));
  }, [activeGarment]);

  // Active guide field resolution: pinned > hovered > focused > last hovered > first field
  const activeHoveredGuideField = useMemo(() => {
    if (isGuidePinned && pinnedField) return pinnedField;
    if (hoveredField) return hoveredField;
    if (focusedField) return focusedField;
    if (lastHoveredField) return lastHoveredField;
    return schemaFields[0] || null;
  }, [isGuidePinned, pinnedField, hoveredField, focusedField, lastHoveredField, schemaFields]);

  const selectedSampleFreeZone = useMemo(
    () =>
      findMatchingFreePickupZone(shopSettings?.freePickupZones, {
        selectedPickupZoneId: referenceClothDetails.selectedPickupZoneId,
        freePickupZoneId: referenceClothDetails.samplePickupAddress?.freePickupZoneId,
      }),
    [
      shopSettings?.freePickupZones,
      referenceClothDetails.selectedPickupZoneId,
      referenceClothDetails.samplePickupAddress?.freePickupZoneId,
    ]
  );

  const sampleMapEval = useMemo(
    () =>
      evaluateStoreFreeZone(
        referenceClothDetails.samplePickupAddress?.customerLat,
        referenceClothDetails.samplePickupAddress?.customerLng,
        shopSettings?.shopLat,
        shopSettings?.shopLng,
        shopSettings?.pickupServiceRadiusKm
      ),
    [
      referenceClothDetails.samplePickupAddress?.customerLat,
      referenceClothDetails.samplePickupAddress?.customerLng,
      shopSettings?.shopLat,
      shopSettings?.shopLng,
      shopSettings?.pickupServiceRadiusKm,
    ]
  );

  const ownFabricMapEval = useMemo(
    () =>
      evaluateStoreFreeZone(
        pickupAddress.customerLat,
        pickupAddress.customerLng,
        shopSettings?.shopLat,
        shopSettings?.shopLng,
        shopSettings?.pickupServiceRadiusKm
      ),
    [
      pickupAddress.customerLat,
      pickupAddress.customerLng,
      shopSettings?.shopLat,
      shopSettings?.shopLng,
      shopSettings?.pickupServiceRadiusKm,
    ]
  );

  if (!activeGarment) {
    return (
      <div className="max-w-md mx-auto text-center py-12 px-4 bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] shadow-xs my-6">
        <div className="w-14 h-14 bg-[#EFECE6] text-[#2C3A52] rounded-2xl flex items-center justify-center mx-auto mb-4">
          <Ruler className="w-7 h-7" />
        </div>
        <h3 className="text-lg font-bold text-[#1E2530] font-serif-title mb-1">
          {t('Select Garment to Measure', 'মাপ নিতে পোশাক নির্বাচন করুন')}
        </h3>
        <p className="text-xs text-[#434C5E] mb-6">
          {t('Please choose a garment style first to enter or load bespoke measurement specifications.', 'কাস্টম সাইজ ও মাপ দেওয়ার জন্য অনুগ্রহ করে প্রথমে পোশাকের ডিজাইন নির্বাচন করুন।')}
        </p>
        <button
          onClick={() => setActiveStep('catalog')}
          className="w-full py-3 bg-[#2C3A52] hover:bg-[#1F2A3D] active:bg-[#161F2E] text-[#FCFBF8] rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer"
        >
          {t('Browse Garment Catalog', 'পোশাক ক্যাটালগ দেখুন')}
        </button>
      </div>
    );
  }

  const handleSaveProfile = () => {
    if (!profileNameInput.trim() && !personNameInput.trim()) {
      profileNameInputRef.current?.focus();
      toast.error(t('Please enter a profile nickname or person name.', 'প্রোফাইলের নাম অথবা ব্যক্তির নাম লিখুন।'));
      return;
    }
    saveCurrentAsProfile(profileNameInput.trim() || `${personNameInput.trim()}'s ${activeGarment.nameEn}`, personNameInput.trim() || 'Customer');
    setShowSaveProfileModal(false);
    setSaveSuccessMsg(true);
    setTimeout(() => setSaveSuccessMsg(false), 3500);
  };

  const isOwnFabric = fabricDetails.fabricSource === 'customer_provided';

  const validateMeasurementsBeforeContinue = (requireSamplePickupAddress: boolean = true): boolean => {
    if (measurementMethod === 'custom_manual' || measurementMethod === 'preset_size') {
      const invalidFields = schemaFields.filter(f => f.required !== false && !validateMeasurementValue(getInchValue(f), f).valid);
      if (invalidFields.length > 0) {
        toast.error(t('Please ensure all required measurements are within valid range before continuing.', 'অনুগ্রহ করে পরবর্তী ধাপে যাওয়ার আগে সকল আবশ্যক মাপ সঠিক সীমার মধ্যে পূরণ করুন।'));
        return false;
      }
    }
    if (measurementMethod === 'reference_sample' && requireSamplePickupAddress) {
      if (sampleMapEval.hasCoordinates && !sampleMapEval.isInsideFreeZone) {
        setSampleValidationCount((c) => c + 1);
        toast.error(
          t(
            `Out of Pickup Zone: your pin is ${sampleMapEval.distanceKm?.toFixed(2)} km away (limit: ${sampleMapEval.radiusKm.toFixed(1)} km from our store). Move the pin inside the green circle or choose Manual / Standard Size.`,
            `পিকআপ জোনের বাইরে: আপনার অবস্থান স্টোর থেকে ${sampleMapEval.distanceKm?.toFixed(2)} কি.মি. দূরে (সীমা: ${sampleMapEval.radiusKm.toFixed(1)} কি.মি.)। সবুজ বৃত্তের ভেতরে পিন করুন অথবা ম্যানুয়াল/রেডি সাইজ মাপ বেছে নিন।`
          )
        );
        const el = document.getElementById('sample-pickup-zone-selector');
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return false;
      }

      const isLocationInsideFreeZone = sampleMapEval.isInsideFreeZone || Boolean(selectedSampleFreeZone);

      const useDefaultDeliv = referenceClothDetails.useAsDefaultDelivery !== false;
      const sampleFullName =
        referenceClothDetails.samplePickupAddress?.fullName ??
        (useDefaultDeliv ? pickupAddress.fullName : '');
      const samplePhone =
        referenceClothDetails.samplePickupAddress?.phone ??
        (useDefaultDeliv ? pickupAddress.phone : '');
      const sampleStreet =
        referenceClothDetails.samplePickupAddress?.streetAddress ??
        (useDefaultDeliv ? pickupAddress.streetAddress : '');
      const sampleDate =
        referenceClothDetails.samplePickupAddress?.pickupDate || pickupAddress.pickupDate;
      const cleanPhone = normalizeBDPhone(samplePhone || '').replace(/\s|-/g, '');
      const detailsInvalid =
        !isLocationInsideFreeZone ||
        (sampleFullName || '').trim().length < 2 ||
        !bdPhoneRegex.test(cleanPhone) ||
        (sampleStreet || '').trim().length < 3 ||
        !sampleDate;

      if (detailsInvalid) {
        setSampleValidationCount((c) => c + 1);
        toast.error(
          t(
            'Please pin your exact location inside the green free zone on Google Maps and complete your name, valid phone, house/road address, and pickup date.',
            'অনুগ্রহ করে গুগল ম্যাপের সবুজ ফ্রি জোনে আপনার অবস্থান পিন করুন এবং নাম, সঠিক মোবাইল নম্বর, বাড়ি/রোডের ঠিকানা ও তারিখ পূরণ করুন।'
          )
        );
        const el = document.getElementById('sample-pickup-zone-selector');
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return false;
      }
    }
    return true;
  };

  const handleProceedToPickup = () => {
    if (!validateMeasurementsBeforeContinue(true)) return;
    setActiveStep('pickup_details');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const pricing = calculatePricing();

  const handleOpenQuickCartModal = () => {
    // Validate manual/preset measurement ranges before adding to cart (sample pickup address is collected once at unified checkout)
    if (!validateMeasurementsBeforeContinue(false)) return;
    setQuickCartNote(fabricDetails.specialInstructions || '');
    setShowQuickCartModal(true);
  };

  const handleConfirmQuickAddToCart = () => {
    if (!activeGarment) return;
    const isShopFab = fabricDetails.fabricSource === 'shop_fabric' && Boolean(selectedShopFabric);
    if (fabricDetails.fabricSource === 'shop_fabric' && !selectedShopFabric) {
      setShowQuickCartModal(false);
      openFabricCatalogForOrder('measurements');
      return;
    }

    const updatedFabDetails = {
      ...fabricDetails,
      fabricSource: (isShopFab ? 'shop_fabric' : 'customer_provided') as 'shop_fabric' | 'customer_provided',
      hasFabricAtHome: !isShopFab,
      specialInstructions: quickCartNote.trim() || fabricDetails.specialInstructions || '',
    };

    const fabricCost =
      isShopFab && selectedShopFabric
        ? (updatedFabDetails.lengthGaz || activeGarment.recommendedFabricGaz || 2.5) * selectedShopFabric.pricePerGaz
        : 0;
    const liningFee = updatedFabDetails.needLiningAstra ? 180 : 0;
    const itemTotal = pricing.basePrice + pricing.customizationTotal + fabricCost + liningFee;

    const wasUpdated = Boolean(editingCartItemId);
    const res = addTailoredGarmentToCart({
      garment: activeGarment,
      fabricDetails: updatedFabDetails,
      shopFabric: isShopFab ? selectedShopFabric : null,
      measurements,
      measurementMethod,
      selectedSizePreset,
      referenceClothDetails,
      selectedCustomizations,
      stitchingSpecs,
      pickupAddress,
      deliveryUrgency,
      pricing: {
        basePrice: pricing.basePrice,
        customizationTotal: pricing.customizationTotal,
        fabricCost,
        liningFee,
        grandTotal: itemTotal,
      },
      fullTailorOrder: buildOrderObject(),
      replaceCartItemId: editingCartItemId,
      openDrawer: false,
    });

    if (!res.success) {
      toast.error(res.message || t('Could not add item to cart.', 'কার্টে যোগ করা যায়নি।'));
      return;
    }

    setShowQuickCartModal(false);
    setEditingCartItemId(null);
    toast.success(
      wasUpdated
        ? t(`Updated "${activeGarment.nameEn}" in your cart.`, `কার্টে "${activeGarment.nameBn}" আপডেট হয়েছে।`)
        : t(`Added "${activeGarment.nameEn}" to your cart.`, `"${activeGarment.nameBn}" কার্টে যোগ করা হয়েছে।`)
    );
    setPostAddSummary({
      garmentNameEn: activeGarment.nameEn,
      garmentNameBn: activeGarment.nameBn,
      fabricLabelEn:
        isShopFab && selectedShopFabric
          ? `${selectedShopFabric.nameEn} (${updatedFabDetails.lengthGaz || activeGarment.recommendedFabricGaz} Gaz)`
          : 'Your Own Fabric (Pickup scheduled at checkout)',
      fabricLabelBn:
        isShopFab && selectedShopFabric
          ? `${selectedShopFabric.nameBn} (${updatedFabDetails.lengthGaz || activeGarment.recommendedFabricGaz} গজ)`
          : 'আপনার নিজস্ব কাপড় (চেকআউটে পিকআপ ঠিক করবেন)',
      totalPrice: itemTotal,
      wasUpdated,
    });
  };

  const matchingProfiles = savedProfiles.filter(p => p.garmentId === activeGarment.id);

  // Helper to get raw inch value from measurements state (supporting both key or id)
  const getInchValue = (field: MeasurementSchemaField): number => {
    if (measurements[field.key] !== undefined) return measurements[field.key];
    // Check legacy aliases if key has length/shirt_length etc.
    if (field.key === 'shirt_length' && measurements['length'] !== undefined) return measurements['length'];
    if (field.key === 'length' && measurements['shirt_length'] !== undefined) return measurements['shirt_length'];
    return field.default ?? field.min;
  };

  // Helper to set raw inch value directly
  const setInchMeasurement = (field: MeasurementSchemaField, inchVal: number) => {
    updateMeasurement(field.key, inchVal);
    if (field.key === 'shirt_length') updateMeasurement('length', inchVal);
    if (field.key === 'kameez_length') updateMeasurement('length', inchVal);
  };

  // Helper to handle value change based on current display unit
  const handleValueChange = (field: MeasurementSchemaField, rawValue: number) => {
    if (isNaN(rawValue)) return;
    const inchVal = displayUnit === 'cm' ? cmToInch(rawValue) : rawValue;
    setInchMeasurement(field, inchVal);
  };

  // Increment / decrement handlers (deltaInch is already in inches)
  const handleStepChange = (field: MeasurementSchemaField, deltaInch: number) => {
    const currentInch = getInchValue(field);
    const newInch = Math.max(field.min, Math.min(field.max, parseFloat((currentInch + deltaInch).toFixed(2))));
    setInchMeasurement(field, newInch);
  };

  // Apply selected or recommended size directly from Interactive Size Guide and notify
  const handleApplySizeFromGuide = (
    sizeLabel: string,
    guideMeasurements: Record<string, number>,
    presetKey?: string
  ) => {
    if (presetKey && activeGarment.sizePresets?.[presetKey]) {
      applySizePreset(presetKey);
    } else {
      schemaFields.forEach((field) => {
        const direct = guideMeasurements[field.key];
        if (typeof direct === 'number' && direct > 0) {
          setInchMeasurement(field, direct);
          return;
        }
        if (field.key === 'chest_loose' && typeof guideMeasurements.chest === 'number') {
          setInchMeasurement(field, guideMeasurements.chest);
        } else if (field.key === 'salwar_length' && typeof guideMeasurements.length === 'number') {
          setInchMeasurement(field, guideMeasurements.length);
        } else if (field.key === 'blouse_length' && typeof guideMeasurements.length === 'number') {
          setInchMeasurement(field, guideMeasurements.length);
        }
      });
    }
    toast.success(
      t(
        `Applied ${sizeLabel} measurements to your ${activeGarment.nameEn}.`,
        `${activeGarment.nameBn}-এর জন্য ${sizeLabel} সাইজের মাপ যুক্ত করা হয়েছে।`
      )
    );
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6 sm:space-y-8 pb-32 sm:pb-12">
      {editingCartItemId && (
        <div className="bg-[#EFECE6] border border-[#C5CBD4] rounded-xl px-4 py-2.5 flex items-center justify-between gap-3 text-xs text-[#1E2530]">
          <span className="font-semibold">
            {t(
              'Editing an item from your cart — adjust measurements or style and save back to cart.',
              'আপনি কার্টের একটি সেলাই আইটেম সম্পাদনা করছেন — পরিবর্তন শেষে কার্ট আপডেট করুন।'
            )}
          </span>
          <button
            type="button"
            onClick={() => {
              setEditingCartItemId(null);
              setIsCartOpen(true);
            }}
            className="text-xs font-bold text-[#2C3A52] hover:underline shrink-0 cursor-pointer"
          >
            {t('Cancel Edit', 'বাতিল')}
          </button>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-[#FCFBF8] p-5 sm:p-6 rounded-2xl border border-[#DCE0E6] shadow-xs">
        <div className="flex items-center gap-3 sm:gap-4">
          <div className="w-12 h-12 rounded-xl bg-[#EFECE6] border border-[#C5CBD4] flex items-center justify-center text-[#2C3A52] shrink-0">
            <Ruler className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-bold text-[#2C3A52] bg-[#E8ECF2] px-2.5 py-0.5 rounded-full border border-[#C5CBD4]">
                {t('Step 2 of 4: Precision Sizing & Measurements', 'ধাপ ২/৪: মাপ ও সাইজ নির্ধারণ')}
              </span>
              <span className="text-xs text-[#434C5E] font-medium">
                {t(activeGarment.nameEn, activeGarment.nameBn)} ·{' '}
                <span className="font-mono tabular-nums font-bold text-[#1E2530]">
                  ৳{(pricing.basePrice + pricing.customizationTotal).toLocaleString()}
                </span>
              </span>
            </div>
            <h2 className="text-xl sm:text-2xl font-bold text-[#1E2530] mt-1 font-serif-title">
              {t('Choose Your Fit & Measurements', 'পোশাকের নিখুঁত মাপ ও সাইজ দিন')}
            </h2>
            <p className="text-xs text-[#434C5E]">
              {t('Choose manual tape measurements, standard size presets, or scheduling a sample pickup with photos.', 'ম্যানুয়াল ফিতার মাপ, স্ট্যান্ডার্ড সাইজ প্রিসেট বা ছবিসহ স্যাম্পল পিকআপ বেছে নিন।')}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-stretch sm:self-auto justify-end">
          {/* Live Unit Switcher (Inch vs CM) */}
          <div className="flex items-center bg-stone-100 p-1 rounded-xl border border-stone-200">
            <button
              type="button"
              onClick={() => setDisplayUnit('inch')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                displayUnit === 'inch'
                  ? 'bg-amber-900 text-white shadow-xs font-bold'
                  : 'text-stone-700 hover:text-stone-900'
              }`}
            >
              {t('Inch (ইঞ্চি)', 'ইঞ্চি')}
            </button>
            <button
              type="button"
              onClick={() => setDisplayUnit('cm')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                displayUnit === 'cm'
                  ? 'bg-amber-900 text-white shadow-xs font-bold'
                  : 'text-stone-700 hover:text-stone-900'
              }`}
            >
              {t('CM (সেমি)', 'সেমি')}
            </button>
          </div>

          <button
            onClick={() => setIsGuideOpen(true)}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-semibold border border-amber-200 transition-colors cursor-pointer"
          >
            <HelpCircle className="w-4 h-4 text-amber-700" />
            <span className="hidden sm:inline">{t('How to Measure', 'মাপ নেওয়ার গাইড')}</span>
            <span className="sm:hidden">{t('Guide', 'গাইড')}</span>
          </button>
        </div>
      </div>

      {/* Sizing Method Selection Cards - 3-Option Responsive Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-4">
        {/* Option 1: Custom Manual Tape Input */}
        <button
          onClick={() => setMeasurementMethod('custom_manual')}
          className={`p-3 sm:p-4 rounded-xl border text-left transition-all relative flex flex-col justify-between cursor-pointer active:scale-[0.98] transition-transform duration-100 ease-out ${
            measurementMethod === 'custom_manual'
              ? 'border-purple-950 bg-cream-100 ring-2 ring-purple-950/20 shadow-xs'
              : 'border-cream-300 bg-cream-50 hover:border-purple-800'
          }`}
        >
          <div>
            <div className="flex items-center justify-between mb-1.5 sm:mb-2">
              <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-cream-200 text-[#0F172A] border border-cream-300 flex items-center justify-center font-bold text-xs">
                <Ruler className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#0F172A] stroke-[2.25]" />
              </span>
              <div className={`w-4 h-4 rounded-full border flex items-center justify-center ${
                measurementMethod === 'custom_manual' ? 'bg-purple-950 border-purple-950 text-cream-50' : 'border-cream-300'
              }`}>
                {measurementMethod === 'custom_manual' && <Check className="w-3 h-3 animate-checkmarkPop" />}
              </div>
            </div>
            <h3 className="text-xs sm:text-sm font-bold text-purple-950 mb-0.5 sm:mb-1 leading-snug">
              {t('Manual Tape Fit', 'কাস্টম ফিতার মাপ')}
            </h3>
            <p className="text-[11px] sm:text-xs text-purple-950/70 leading-relaxed line-clamp-2 hidden sm:block">
              {t('Input exact body measurements for shoulder, chest, length, sleeves with fine steps.', 'ঝুল, বুক, হাতা, কলারের সরাসরি পরিমাপ ফিতা দিয়ে মেপে বসান।')}
            </p>
          </div>
          {isOwnFabric ? (
            <span
              className={`text-[10px] sm:text-[11px] font-bold mt-2 sm:mt-3 pt-1.5 sm:pt-2 border-t border-cream-300 flex items-center gap-1 truncate tabular-nums ${
                ownFabricMapEval.hasCoordinates && !ownFabricMapEval.isInsideFreeZone
                  ? 'text-red-700'
                  : 'text-emerald-800'
              }`}
            >
              <MapPin
                className={`w-3 h-3 shrink-0 ${
                  ownFabricMapEval.hasCoordinates && !ownFabricMapEval.isInsideFreeZone
                    ? 'text-red-600'
                    : 'text-emerald-700'
                }`}
              />
              <span className="truncate">
                {ownFabricMapEval.hasCoordinates
                  ? ownFabricMapEval.isInsideFreeZone
                    ? t(
                        `Pickup & Delivery Pinned · ${ownFabricMapEval.distanceKm?.toFixed(2)} km`,
                        `পিকআপ ও ডেলিভারি পিন করা · ${ownFabricMapEval.distanceKm?.toFixed(2)} কি.মি.`
                      )
                    : t(
                        `Out of Pickup Zone · ${ownFabricMapEval.distanceKm?.toFixed(2)} km`,
                        `পিকআপ জোনের বাইরে · ${ownFabricMapEval.distanceKm?.toFixed(2)} কি.মি.`
                      )
                  : t(
                      `Step 3 Pickup & Delivery · ${ownFabricMapEval.radiusKm.toFixed(1)} km zone`,
                      `ধাপ ৩ পিকআপ ও ডেলিভারি · ${ownFabricMapEval.radiusKm.toFixed(1)} কি.মি.`
                    )}
              </span>
            </span>
          ) : (
            <span className="text-[10px] sm:text-[11px] font-bold text-purple-950 mt-2 sm:mt-3 pt-1.5 sm:pt-2 border-t border-cream-300 block truncate">
              {t('Recommended Fit', 'সবচেয়ে নিখুঁত মাপ')}
            </span>
          )}
        </button>

        {/* Option 2: Standard Size Presets */}
        <button
          onClick={() => setMeasurementMethod('preset_size')}
          className={`p-3 sm:p-4 rounded-xl border text-left transition-all relative flex flex-col justify-between cursor-pointer active:scale-[0.98] transition-transform duration-100 ease-out ${
            measurementMethod === 'preset_size'
              ? 'border-purple-950 bg-cream-100 ring-2 ring-purple-950/20 shadow-xs'
              : 'border-cream-300 bg-cream-50 hover:border-purple-800'
          }`}
        >
          <div>
            <div className="flex items-center justify-between mb-1.5 sm:mb-2">
              <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-cream-200 text-[#0F172A] border border-cream-300 flex items-center justify-center font-bold text-xs">
                <Layers className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#0F172A] stroke-[2.25]" />
              </span>
              <div className={`w-4 h-4 rounded-full border flex items-center justify-center ${
                measurementMethod === 'preset_size' ? 'bg-purple-950 border-purple-950 text-cream-50' : 'border-cream-300'
              }`}>
                {measurementMethod === 'preset_size' && <Check className="w-3 h-3 animate-checkmarkPop" />}
              </div>
            </div>
            <h3 className="text-xs sm:text-sm font-bold text-purple-950 mb-0.5 sm:mb-1 leading-snug">
              {t('Standard Size (S–XXL)', 'রেডি সাইজ প্রিসেট')}
            </h3>
            <p className="text-[11px] sm:text-xs text-purple-950/70 leading-relaxed line-clamp-2 hidden sm:block">
              {t('Pick standard S, M, L, XL or XXL and fine-tune individual numbers.', 'স্ট্যান্ডার্ড সাইজ বেছে নিন এবং চাইলে নির্দিষ্ট মাপ বদলান।')}
            </p>
          </div>
          {isOwnFabric ? (
            <span
              className={`text-[10px] sm:text-[11px] font-bold mt-2 sm:mt-3 pt-1.5 sm:pt-2 border-t border-cream-300 flex items-center gap-1 truncate tabular-nums ${
                ownFabricMapEval.hasCoordinates && !ownFabricMapEval.isInsideFreeZone
                  ? 'text-red-700'
                  : 'text-emerald-800'
              }`}
            >
              <MapPin
                className={`w-3 h-3 shrink-0 ${
                  ownFabricMapEval.hasCoordinates && !ownFabricMapEval.isInsideFreeZone
                    ? 'text-red-600'
                    : 'text-emerald-700'
                }`}
              />
              <span className="truncate">
                {ownFabricMapEval.hasCoordinates
                  ? ownFabricMapEval.isInsideFreeZone
                    ? t(
                        `Pickup & Delivery Pinned · ${ownFabricMapEval.distanceKm?.toFixed(2)} km`,
                        `পিকআপ ও ডেলিভারি পিন করা · ${ownFabricMapEval.distanceKm?.toFixed(2)} কি.মি.`
                      )
                    : t(
                        `Out of Pickup Zone · ${ownFabricMapEval.distanceKm?.toFixed(2)} km`,
                        `পিকআপ জোনের বাইরে · ${ownFabricMapEval.distanceKm?.toFixed(2)} কি.মি.`
                      )
                  : t(
                      `Step 3 Pickup & Delivery · ${ownFabricMapEval.radiusKm.toFixed(1)} km zone`,
                      `ধাপ ৩ পিকআপ ও ডেলিভারি · ${ownFabricMapEval.radiusKm.toFixed(1)} কি.মি.`
                    )}
              </span>
            </span>
          ) : (
            <span className="text-[10px] sm:text-[11px] font-bold text-purple-950 mt-2 sm:mt-3 pt-1.5 sm:pt-2 border-t border-cream-300 block truncate">
              {t('Quick 1-Click Setup', 'সহজ ও দ্রুত নির্বাচন')}
            </span>
          )}
        </button>

        {/* Option 3: Sample Pickup */}
        <button
          onClick={() => {
            setMeasurementMethod('reference_sample');
            updateReferenceClothDetails({ pickupMode: 'runner_pickup', usePhotoAndDimensionsOnly: false });
          }}
          className={`p-3 sm:p-4 rounded-xl border text-left transition-all relative flex flex-col justify-between cursor-pointer active:scale-[0.98] transition-transform duration-100 ease-out ${
            measurementMethod === 'reference_sample'
              ? 'border-purple-950 bg-cream-100 ring-2 ring-purple-950/20 shadow-xs'
              : 'border-cream-300 bg-cream-50 hover:border-purple-800'
          }`}
        >
          <div>
            <div className="flex items-center justify-between mb-1.5 sm:mb-2">
              <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-emerald-100 text-emerald-800 flex items-center justify-center font-bold text-xs">
                <Truck className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-800" />
              </span>
              <div className={`w-4 h-4 rounded-full border flex items-center justify-center ${
                measurementMethod === 'reference_sample' ? 'bg-purple-950 border-purple-950 text-cream-50' : 'border-cream-300'
              }`}>
                {measurementMethod === 'reference_sample' && <Check className="w-3 h-3 animate-checkmarkPop" />}
              </div>
            </div>
            <h3 className="text-xs sm:text-sm font-bold text-purple-950 mb-0.5 sm:mb-1 leading-snug">
              {t('Sample Pickup', 'স্যাম্পল পিকআপ')}
            </h3>
            <p className="text-[11px] sm:text-xs text-purple-950/70 leading-relaxed line-clamp-2 hidden sm:block">
              {isOwnFabric
                ? t(
                    'Upload sample pictures and pin your pickup location here—auto-fills Step 3 fabric pickup & delivery.',
                    'স্যাম্পলের ছবি দিন ও এখানে লোকেশন পিন করুন—ধাপ ৩ কাপড় পিকআপ ও ডেলিভারিতে স্বয়ংক্রিয়ভাবে যুক্ত হবে।'
                  )
                : t(
                    'Upload pictures of your sample for the pickup person and pin your location inside the free zone.',
                    'রাইডারকে দেওয়ার জন্য স্যাম্পলের ছবি আপলোড করুন এবং ফ্রি জোনের ভেতরে আপনার অবস্থান পিন করুন।'
                  )}
            </p>
          </div>
          <span
            className={`text-[10px] sm:text-[11px] font-bold mt-2 sm:mt-3 pt-1.5 sm:pt-2 border-t border-cream-300 flex items-center gap-1 truncate tabular-nums ${
              sampleMapEval.hasCoordinates && !sampleMapEval.isInsideFreeZone
                ? 'text-red-700'
                : 'text-emerald-800'
            }`}
          >
            <MapPin
              className={`w-3 h-3 shrink-0 ${
                sampleMapEval.hasCoordinates && !sampleMapEval.isInsideFreeZone
                  ? 'text-red-600'
                  : 'text-emerald-700'
              }`}
            />
            <span className="truncate">
              {sampleMapEval.hasCoordinates
                ? sampleMapEval.isInsideFreeZone
                  ? t(
                      `Inside Free Zone · ${sampleMapEval.distanceKm?.toFixed(2)} km (৳0)`,
                      `ফ্রি জোনে · ${sampleMapEval.distanceKm?.toFixed(2)} কি.মি. (৳০)`
                    )
                  : t(
                      `Out of Pickup Zone · ${sampleMapEval.distanceKm?.toFixed(2)} km`,
                      `জোনের বাইরে · ${sampleMapEval.distanceKm?.toFixed(2)} কি.মি.`
                    )
                : selectedSampleFreeZone
                ? t(
                    `Free Zone: ${selectedSampleFreeZone.nameEn} (৳0)`,
                    `ফ্রি এলাকা: ${selectedSampleFreeZone.nameBn} (৳০)`
                  )
                : t(
                    `Free within ${sampleMapEval.radiusKm.toFixed(1)} km · Auto-fills Step 3`,
                    `স্টোরের ${sampleMapEval.radiusKm.toFixed(1)} কি.মি. ফ্রি · ধাপ ৩-এ যুক্ত`
                  )}
            </span>
          </span>
        </button>
      </div>

      {/* Profile quick load bar if matching profiles exist */}
      {matchingProfiles.length > 0 && (
        <div className="bg-orange-50/40 p-3.5 sm:p-4 rounded-xl border border-orange-200/80 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5 sm:gap-3">
          <div className="flex items-center gap-2 text-xs text-purple-900">
            <BookmarkCheck className="w-4 h-4 text-orange-600 shrink-0" />
            <span className="font-bold">{t('Saved Profiles available for this garment:', 'এই পোশাকের জন্য সেভ করা প্রোফাইল আছে:')}</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {matchingProfiles.map(p => (
              <button
                key={p.id}
                onClick={() => loadSavedProfile(p)}
                className="px-3 py-1.5 bg-white hover:bg-orange-50 text-purple-900 hover:text-orange-900 text-xs font-semibold rounded-lg border border-orange-200 shadow-xs transition-colors cursor-pointer"
              >
                ⚡ {p.profileName} ({p.personName})
              </button>
            ))}
          </div>
        </div>
      )}

      {saveSuccessMsg && (
        <div className="p-3 bg-orange-50 border border-orange-200 rounded-xl text-xs text-orange-900 font-semibold flex items-center gap-2 animate-fadeIn">
          <Check className="w-4 h-4 text-orange-600" />
          {t('Measurements profile successfully saved for future orders!', 'ভবিষ্যতের অর্ডারের জন্য মাপের প্রোফাইল সেভ হয়েছে!')}
        </div>
      )}

      {/* ================= METHOD DETAILS VIEW ================= */}

      {/* 1. CUSTOM MANUAL INCH/CM FIELDS & PRESET SIZES */}
      {(measurementMethod === 'custom_manual' || measurementMethod === 'preset_size') && (
        <div className="bg-white rounded-2xl border border-stone-200 p-3.5 sm:p-6 shadow-xs space-y-5 sm:space-y-6">
          {/* Preset size quick toggle row with Interactive Size Guide */}
          {activeGarment.sizePresets && Object.keys(activeGarment.sizePresets).length > 0 && (
            <div className="p-3.5 sm:p-4 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6] space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-[#1E2530] flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-[#2C3A52]" />
                    {t('Quick Base Size Preset:', 'স্ট্যান্ডার্ড রেডি সাইজ:')}
                  </span>
                  <span className="text-[11px] text-[#5C6677] hidden sm:inline">
                    · {t('Auto-fills all', 'সব মাপ পূরণ হবে')}
                  </span>
                </div>
                <SizeGuideTooltip
                  activeGarment={activeGarment}
                  categoryKey={activeGarment.id}
                  label={t('Size Guide & Calculator', 'সাইজ গাইড ও ক্যালকুলেটর')}
                  unit={displayUnit}
                  onUnitChange={setDisplayUnit}
                  fitEase={fitSilhouette}
                  onFitEaseChange={setFitSilhouette}
                  selectedPresetKey={selectedSizePreset}
                  onSelectSize={handleApplySizeFromGuide}
                />
              </div>
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
                {Object.keys(activeGarment.sizePresets).map(presetKey => {
                  const isSelected = selectedSizePreset === presetKey;
                  return (
                    <button
                      key={presetKey}
                      type="button"
                      onClick={() => applySizePreset(presetKey)}
                      className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer shrink-0 min-h-[38px] ${
                        isSelected
                          ? 'bg-amber-900 text-white shadow-xs ring-2 ring-amber-700/30'
                          : 'bg-white text-stone-800 border border-stone-200 hover:bg-amber-50 hover:border-amber-300'
                      }`}
                    >
                      {presetKey}
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] text-stone-600">
                {t(
                  'Selecting any size pre-fills proportional tailor specs. You can still fine-tune individual numbers below.',
                  'যেকোনো সাইজে ক্লিক করলে আনুপাতিক মাপ চলে আসবে। এরপর নিচে প্রয়োজন অনুযায়ী বাড়াতে বা কমাতে পারেন।'
                )}
              </p>
            </div>
          )}

          {/* Fit Silhouette Profile (Slim / Regular / Comfort) */}
          <div className="p-3.5 sm:p-4 bg-stone-50/70 rounded-xl border border-stone-200 space-y-2.5">
            <div className="flex flex-col xs:flex-row xs:items-center justify-between gap-1">
              <span className="text-xs font-bold text-stone-900 flex items-center gap-1.5">
                <Shirt className="w-3.5 h-3.5 text-amber-800" />
                {t('Wearing Comfort & Fit:', 'ফিটিং স্বাচ্ছন্দ্য:')}
              </span>
              <span className="text-[11px] text-amber-900 font-semibold">
                {fitSilhouette === 'slim' && t('Body Contoured (-0.5" ease)', 'বডি ফিট (-০.৫" লুজ)')}
                {fitSilhouette === 'regular' && t('Standard Tailor Drape (+0" ease)', 'স্ট্যান্ডার্ড ফিট (+০" লুজ)')}
                {fitSilhouette === 'comfort' && t('Relaxed & Breezy (+1" ease)', 'আরামদায়ক ঢিলেঢালা (+১" লুজ)')}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'slim', labelEn: 'Slim Fit', labelBn: 'স্লিম ফিট', desc: 'Sharp cut' },
                { id: 'regular', labelEn: 'Regular', labelBn: 'রেগুলার ফিট', desc: 'Classic drape' },
                { id: 'comfort', labelEn: 'Comfort', labelBn: 'লুজ / কমফোর্ট', desc: 'Relaxed fit' },
              ].map((fit) => (
                <button
                  key={fit.id}
                  type="button"
                  onClick={() => setFitSilhouette(fit.id as any)}
                  className={`p-2 sm:p-2.5 rounded-xl border text-center transition-all cursor-pointer min-h-[44px] flex flex-col items-center justify-center ${
                    fitSilhouette === fit.id
                      ? 'bg-amber-900 text-white border-amber-900 shadow-xs font-bold'
                      : 'bg-white text-stone-800 border-stone-200 hover:bg-stone-100/60'
                  }`}
                >
                  <span className="block text-xs font-bold leading-tight">{t(fit.labelEn, fit.labelBn)}</span>
                  <span className={`text-[10px] hidden sm:block mt-0.5 ${fitSilhouette === fit.id ? 'text-cream-100' : 'text-stone-600'}`}>
                    {fit.desc}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Header Bar with Points count and Guide Toggle */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-sm sm:text-base font-bold text-stone-900 flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-800"></span>
                {t(`Garment Measurement Specifications (${displayUnit.toUpperCase()})`, `পোশাকের প্রতিটি অংশের সুনির্দিষ্ট মাপ (${displayUnit === 'inch' ? 'ইঞ্চিতে' : 'সেমিতে'})`)}
              </h3>
              <p className="text-[11px] text-stone-500 mt-0.5">
                {t('Tap or hover any field below to view step-by-step visual measuring guidance.', 'যেকোনো মাপের বক্সে ট্যাপ বা মাউস ধরুন চিত্রসহ মাপার নিয়ম দেখার জন্য।')}
              </p>
            </div>

            <div className="flex items-center gap-2 self-start sm:self-auto flex-wrap">
              {(!activeGarment.sizePresets || Object.keys(activeGarment.sizePresets).length === 0) && (
                <SizeGuideTooltip
                  activeGarment={activeGarment}
                  categoryKey={activeGarment.id}
                  label={t('Size Guide & Calculator', 'সাইজ গাইড ও ক্যালকুলেটর')}
                  unit={displayUnit}
                  onUnitChange={setDisplayUnit}
                  fitEase={fitSilhouette}
                  onFitEaseChange={setFitSilhouette}
                  selectedPresetKey={selectedSizePreset}
                  onSelectSize={handleApplySizeFromGuide}
                />
              )}
              <button
                type="button"
                onClick={() => setShowLiveGuidePanel(!showLiveGuidePanel)}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold border flex items-center gap-1.5 transition-colors cursor-pointer ${
                  showLiveGuidePanel 
                    ? 'bg-purple-950 text-cream-50 border-purple-950 shadow-xs' 
                    : 'bg-cream-100 text-purple-950 border-cream-300 hover:bg-cream-200'
                }`}
                title={t('Toggle live hover measurement guide', 'লাইভ ইন্টারেক্টিভ গাইড চালু বা বন্ধ করুন')}
              >
                <Sparkles className={`w-3.5 h-3.5 ${showLiveGuidePanel ? 'text-amber-300' : 'text-amber-700'}`} />
                <span>{showLiveGuidePanel ? t('Live Guide Active', 'লাইভ গাইড চালু') : t('Show Live Guide', 'লাইভ গাইড দেখুন')}</span>
              </button>

              <span className="text-xs text-amber-900 font-semibold bg-amber-50 px-2.5 py-1 rounded-lg border border-amber-200">
                {schemaFields.length} {t('Points', 'পয়েন্ট')}
              </span>
            </div>
          </div>

          {/* Interactive 'How to Measure' Live Guide Triggered by Hover / Focus */}
          {showLiveGuidePanel && activeHoveredGuideField && (
            <div className="animate-fadeIn">
              <Suspense
                fallback={
                  <div className="h-44 w-full rounded-2xl bg-[#EFECE6]/70 border border-[#DCE0E6]" aria-hidden="true" />
                }
              >
                <HowToMeasureInteractiveGuide
                  field={activeHoveredGuideField}
                  garment={activeGarment}
                  displayUnit={displayUnit}
                  currentValue={getInchValue(activeHoveredGuideField)}
                  onApplyValue={(val) => handleValueChange(activeHoveredGuideField, val)}
                  isPinned={isGuidePinned}
                  onTogglePin={() => {
                    if (isGuidePinned) {
                      setIsGuidePinned(false);
                      setPinnedField(null);
                    } else {
                      setIsGuidePinned(true);
                      setPinnedField(activeHoveredGuideField);
                    }
                  }}
                  onClose={() => setShowLiveGuidePanel(false)}
                  variant="docked"
                />
              </Suspense>
            </div>
          )}

          {/* Interactive Measurement Input Grid with Hover Triggers */}
          {schemaFields.length === 0 ? (
            <div className="p-6 text-center rounded-xl border border-dashed border-stone-300 bg-stone-50 text-xs text-stone-600">
              {t('No manual measurement points are configured for this garment. You may continue to style options.', 'এই পোশাকের জন্য আলাদা মাপের ঘর নির্ধারিত নেই। আপনি পরবর্তী ধাপে যেতে পারেন।')}
            </div>
          ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-6">
            {schemaFields.map((field) => {
              const inchVal = getInchValue(field);
              const displayVal = displayUnit === 'cm' ? inchToCm(inchVal) : inchVal;
              const minDisplay = displayUnit === 'cm' ? inchToCm(field.min) : field.min;
              const maxDisplay = displayUnit === 'cm' ? inchToCm(field.max) : field.max;
              const validation = validateMeasurementValue(inchVal, field);
              const isHoveredOrActive = activeHoveredGuideField?.key === field.key;

              return (
                <div 
                  key={field.key}
                  onMouseEnter={() => {
                    setHoveredField(field);
                    setLastHoveredField(field);
                    if (!showLiveGuidePanel) setShowLiveGuidePanel(true);
                  }}
                  onMouseLeave={() => {
                    setHoveredField(null);
                  }}
                  onFocus={() => {
                    setFocusedField(field);
                    setLastHoveredField(field);
                    if (!showLiveGuidePanel) setShowLiveGuidePanel(true);
                  }}
                  className={`p-3.5 sm:p-4 rounded-xl border transition-all duration-200 flex flex-col justify-between gap-3 shadow-xs cursor-pointer ${
                    isHoveredOrActive
                      ? 'border-purple-900 ring-2 ring-purple-900/30 bg-purple-50/40 shadow-md'
                      : validation.valid
                        ? 'border-stone-200 bg-stone-50/50 hover:bg-white hover:border-amber-400'
                        : 'border-rose-300 bg-rose-50/40'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setActiveInteractiveModalField(field);
                        }}
                        className={`relative p-1 rounded-lg border transition-all cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 ${
                          isHoveredOrActive 
                            ? 'bg-amber-100/90 border-amber-400 shadow-xs ring-2 ring-amber-400/30' 
                            : 'bg-cream-100 border-cream-300 hover:bg-cream-200'
                        }`}
                        title={t('Click to open 3-step interactive diagram guide', 'অ্যানিমেটেড নির্দেশিকা দেখতে ক্লিক করুন')}
                      >
                        <img 
                          src={field.image || `/diagrams/${field.diagram || (field.key.includes('shoulder') ? 'shoulder' : field.key.includes('chest') ? 'chest' : field.key.includes('waist') ? 'waist' : field.key.includes('sleeve') ? 'sleeve' : field.key.includes('neck') ? 'neck' : 'length')}.svg`} 
                          alt="" 
                          className={`w-7 h-7 ${field.image ? 'object-cover rounded' : 'object-contain'}`} 
                          onError={(e) => { (e.target as HTMLImageElement).src = '/diagrams/shoulder.svg'; }}
                        />
                        {isHoveredOrActive && (
                          <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-emerald-500 animate-ping" />
                        )}
                      </button>

                      <div className="space-y-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <h4 className="text-sm sm:text-[15px] font-bold text-[#18202C]">
                            {t(field.label_en, field.label_bn)}
                          </h4>
                          {field.required !== false ? (
                            <span className="text-[11px] font-semibold text-rose-700 bg-rose-50 px-1.5 py-0.2 rounded border border-rose-200">
                              {t('Required *', 'আবশ্যক *')}
                            </span>
                          ) : (
                            <span className="text-[11px] font-medium text-[#364050] bg-stone-100 px-1.5 py-0.2 rounded">
                              {t('Optional', 'ঐচ্ছিক')}
                            </span>
                          )}

                          {isHoveredOrActive && (
                            <span className="text-[11px] font-bold text-amber-900 bg-amber-100/90 px-1.5 py-0.2 rounded border border-amber-300 flex items-center gap-1">
                              <Sparkles className="w-2.5 h-2.5 text-amber-700" />
                              {t('Live Guide', 'গাইড চালু')}
                            </span>
                          )}

                          {/* Interactive Step-by-Step Guide Modal Trigger Button */}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setActiveInteractiveModalField(field);
                            }}
                            className={`inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded cursor-pointer transition-colors font-medium shadow-2xs ${
                              isHoveredOrActive
                                ? 'bg-purple-950 text-cream-50 hover:bg-purple-900'
                                : 'text-amber-800 hover:text-amber-950 bg-amber-100/70 hover:bg-amber-200/80'
                            }`}
                            title={t('Open step-by-step interactive measurement guide', 'স্টেপ-বাই-স্টেপ মাপার নির্দেশিকা খুলুন')}
                          >
                            <Eye className="w-3 h-3" />
                            <span>{t('Guide', 'গাইড')}</span>
                          </button>
                        </div>
                        <p className="text-xs text-[#364050] line-clamp-1">
                          {t(field.hint_en || '', field.hint_bn || '')}
                        </p>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <span className="text-xs font-mono text-[#364050] bg-stone-100 px-2 py-0.5 rounded border border-stone-200 inline-block">
                        {minDisplay} - {maxDisplay} {displayUnit}
                      </span>
                      {displayUnit === 'cm' && (
                        <div className="text-[11px] text-[#4B5565] mt-0.5 font-mono">
                          ≈ {inchVal.toFixed(1)}" in
                        </div>
                      )}
                    </div>
                  </div>

                  {!validation.valid && (
                    <div className="flex items-center gap-1 text-xs font-semibold text-rose-700">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>{t(validation.errorEn || 'Out of range', validation.errorBn || 'নির্ধারিত সীমার বাইরে')}</span>
                    </div>
                  )}

                  {/* Number Control with ± and Fraction Buttons */}
                  <div className="flex items-center justify-between gap-1 sm:gap-2 pt-2 border-t border-stone-200">
                    <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleStepChange(field, displayUnit === 'cm' ? -0.4 : -0.5)}
                        className="w-8 h-8 sm:w-10 sm:h-10 rounded-lg sm:rounded-xl bg-white border border-stone-300 hover:bg-amber-50 text-stone-800 flex items-center justify-center transition-colors active:scale-95 shadow-xs cursor-pointer"
                        title={displayUnit === 'cm' ? '-1 cm' : '-0.5 inch'}
                      >
                        <Minus className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleStepChange(field, displayUnit === 'cm' ? -0.2 : -(field.step || 0.25))}
                        className="w-8 h-8 sm:w-10 sm:h-10 rounded-lg sm:rounded-xl bg-white border border-stone-300 hover:bg-amber-50 text-stone-800 text-xs font-bold flex items-center justify-center transition-colors active:scale-95 shadow-xs cursor-pointer"
                        title={displayUnit === 'cm' ? '-0.5 cm' : `-${field.step || 0.25} inch`}
                      >
                        {displayUnit === 'cm' ? '-.5' : field.step && field.step !== 0.25 ? `-${field.step}` : '-¼"'}
                      </button>
                    </div>

                    {/* Central Display / Direct Input */}
                    <div className="flex items-baseline justify-center gap-0.5 sm:gap-1 bg-white px-2 sm:px-3 py-1 sm:py-1.5 rounded-lg sm:rounded-xl border-2 border-amber-600 shadow-xs min-w-[75px] sm:min-w-[95px]">
                      <NumericInput
                        inputMode="decimal"
                        step={displayUnit === 'cm' ? '0.5' : String(field.step || 0.25)}
                        min={Number(minDisplay)}
                        max={Number(maxDisplay)}
                        value={displayVal}
                        fallbackOnBlur={Number(displayVal)}
                        commitEmptyAs={undefined}
                        onValueChange={(val) => handleValueChange(field, val)}
                        className="w-12 sm:w-16 text-center font-bold text-base sm:text-lg text-[#18202C] bg-transparent focus:outline-none font-mono"
                      />
                      <span className="text-xs font-bold text-amber-800">{displayUnit}</span>
                    </div>

                    <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleStepChange(field, displayUnit === 'cm' ? 0.2 : (field.step || 0.25))}
                        className="w-8 h-8 sm:w-10 sm:h-10 rounded-lg sm:rounded-xl bg-white border border-stone-300 hover:bg-amber-50 text-stone-800 text-xs font-bold flex items-center justify-center transition-colors active:scale-95 shadow-xs cursor-pointer"
                        title={displayUnit === 'cm' ? '+0.5 cm' : `+${field.step || 0.25} inch`}
                      >
                        {displayUnit === 'cm' ? '+.5' : field.step && field.step !== 0.25 ? `+${field.step}` : '+¼"'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleStepChange(field, displayUnit === 'cm' ? 0.4 : 0.5)}
                        className="w-8 h-8 sm:w-10 sm:h-10 rounded-lg sm:rounded-xl bg-white border border-stone-300 hover:bg-amber-50 text-stone-800 flex items-center justify-center transition-colors active:scale-95 shadow-xs cursor-pointer"
                        title={displayUnit === 'cm' ? '+1 cm' : '+0.5 inch'}
                      >
                        <Plus className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          )}

          {/* Save Profile Button */}
          <div className="pt-4 border-t border-stone-200 flex items-center justify-between">
            <button
              onClick={() => setShowSaveProfileModal(true)}
              className="px-4 py-2 bg-amber-50 hover:bg-amber-100 text-amber-950 text-xs font-bold rounded-xl border border-amber-200 flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Save className="w-3.5 h-3.5 text-amber-700" />
              {t('Save these measurements as a named profile', 'এই মাপগুলো ভবিষ্যৎ ব্যবহারের জন্য প্রোফাইলে সেভ করুন')}
            </button>
          </div>
        </div>
      )}

      {/* 2. REFERENCE SAMPLE CLOTHING PANEL */}
      {measurementMethod === 'reference_sample' && (
        <UseMyClothesReference
          onProceed={handleProceedToPickup}
          validationAttempt={sampleValidationCount}
        />
      )}

      {/* Sticky Floating 'How to Measure' Live Companion (Always within reach when scrolling) */}
      {showFloatingCompanion && activeHoveredGuideField && (measurementMethod === 'custom_manual' || measurementMethod === 'preset_size') && (
        <ViewportPortal lockScroll={false}>
          <aside 
            aria-label="Interactive measurement guide floating assistant"
            className="fixed bottom-20 right-3 sm:right-6 z-40 max-w-xs sm:max-w-sm bg-purple-950/95 backdrop-blur-md text-cream-50 p-2.5 sm:p-3 rounded-2xl border border-amber-400/40 shadow-xl flex items-center justify-between gap-2.5 sm:gap-3 animate-stepFadeIn"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => setActiveInteractiveModalField(activeHoveredGuideField)}
                className="relative w-10 h-10 rounded-xl bg-purple-900 border border-purple-700/80 p-1 shrink-0 flex items-center justify-center cursor-pointer hover:border-amber-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 transition-colors"
                title={t('Open full 3-step interactive guide', 'সম্পূর্ণ ৩ ধাপের নির্দেশিকা খুলুন')}
              >
                <img
                  src={activeHoveredGuideField.image || `/diagrams/${activeHoveredGuideField.diagram || (activeHoveredGuideField.key.includes('shoulder') ? 'shoulder' : activeHoveredGuideField.key.includes('chest') ? 'chest' : activeHoveredGuideField.key.includes('waist') ? 'waist' : activeHoveredGuideField.key.includes('sleeve') ? 'sleeve' : activeHoveredGuideField.key.includes('neck') ? 'neck' : 'length')}.svg`}
                  alt=""
                  className={`w-full h-full filter drop-shadow-xs ${activeHoveredGuideField.image ? 'object-cover rounded-lg' : 'object-contain'}`}
                  onError={(e) => { (e.target as HTMLImageElement).src = '/diagrams/shoulder.svg'; }}
                />
                <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-amber-400 animate-ping" />
              </button>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] font-bold text-amber-300 uppercase tracking-wider flex items-center gap-1">
                    <Sparkles className="w-2.5 h-2.5" />
                    {isGuidePinned ? 'পিন করা গাইড' : 'লাইভ গাইড'}
                  </span>
                  <span className="text-[10px] font-mono text-purple-200">
                    {displayUnit === 'cm' ? `${inchToCm(getInchValue(activeHoveredGuideField)).toFixed(1)} cm` : `${getInchValue(activeHoveredGuideField)}" in`}
                  </span>
                </div>
                <h5 className="text-xs font-bold text-white truncate leading-tight mt-0.5">
                  {t(activeHoveredGuideField.label_en, activeHoveredGuideField.label_bn)}
                </h5>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setActiveInteractiveModalField(activeHoveredGuideField)}
                className="px-2.5 py-1.5 bg-cream-50 hover:bg-white text-[#0F172A] border border-cream-300 text-xs font-bold rounded-xl flex items-center gap-1 transition-colors cursor-pointer shadow-xs"
                title={t('Open full 3-step interactive guide', 'সম্পূর্ণ ৩ ধাপের নির্দেশিকা খুলুন')}
              >
                <Eye className="w-3.5 h-3.5 text-[#0F172A]" />
                <span className="hidden xs:inline">{t('Guide', 'গাইড')}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowFloatingCompanion(false)}
                className="p-1 text-cream-200 hover:text-white rounded-lg hover:bg-white/10 transition-colors cursor-pointer"
                aria-label="Dismiss floating assistant"
                title={t('Hide floating guide', 'হাইড করুন')}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </aside>
        </ViewportPortal>
      )}

      {/* Interactive Step-by-Step 'How to Measure' Modal (Triggered by Guide button or Preview) */}
      {activeInteractiveModalField && (
        <ViewportPortal>
          <div
            className="fixed inset-0 z-50 bg-stone-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overscroll-contain animate-fadeIn"
            onClick={(e) => { if (e.target === e.currentTarget) setActiveInteractiveModalField(null); }}
            role="dialog"
            aria-modal="true"
          >
            <div className="max-w-xl w-full flex flex-col rounded-2xl shadow-2xl animate-modalPop">
              <Suspense
                fallback={
                  <div className="h-64 w-full rounded-2xl bg-[#FCFBF8] border border-[#DCE0E6]" aria-hidden="true" />
                }
              >
                <HowToMeasureInteractiveGuide
                  field={activeInteractiveModalField}
                  garment={activeGarment}
                  displayUnit={displayUnit}
                  currentValue={getInchValue(activeInteractiveModalField)}
                  onApplyValue={(val) => handleValueChange(activeInteractiveModalField, val)}
                  onClose={() => setActiveInteractiveModalField(null)}
                  variant="modal"
                />
              </Suspense>
            </div>
          </div>
        </ViewportPortal>
      )}

      {/* Fallback Legacy Diagram Preview if triggered via other legacy components */}
      {activeDiagramPreview && !activeInteractiveModalField && (
        <ViewportPortal>
          <div
            className="fixed inset-0 z-50 bg-stone-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overscroll-contain animate-fadeIn"
            onClick={(e) => { if (e.target === e.currentTarget) setActiveDiagramPreview(null); }}
            role="dialog"
            aria-modal="true"
          >
            <div className="max-w-xl w-full flex flex-col rounded-2xl shadow-2xl animate-modalPop">
              <Suspense
                fallback={
                  <div className="h-64 w-full rounded-2xl bg-[#FCFBF8] border border-[#DCE0E6]" aria-hidden="true" />
                }
              >
                <HowToMeasureInteractiveGuide
                  field={activeDiagramPreview.field}
                  garment={activeGarment}
                  displayUnit={displayUnit}
                  currentValue={getInchValue(activeDiagramPreview.field)}
                  onApplyValue={(val) => handleValueChange(activeDiagramPreview.field, val)}
                  onClose={() => setActiveDiagramPreview(null)}
                  variant="modal"
                />
              </Suspense>
            </div>
          </div>
        </ViewportPortal>
      )}

      {/* Save Profile Modal */}
      {showSaveProfileModal && (
        <ModalShell
          onClose={() => setShowSaveProfileModal(false)}
          maxWidthClass="max-w-md"
          backdropClassName="bg-stone-900/60 backdrop-blur-xs"
          panelClassName="bg-white border-stone-200 text-stone-900"
          headerClassName="border-stone-200 bg-white"
          footerClassName="border-stone-200 bg-stone-50"
          title={<span className="font-serif-title">{t('Save Measurement Profile', 'মাপের প্রোফাইল সেভ করুন')}</span>}
          subtitle={t('Give this profile a name so you can reuse these measurements in 1-click next time.', 'পরের বার এক ক্লিকে ব্যবহারের জন্য এই মাপটির একটি নাম দিন।')}
          bodyClassName="p-5 sm:p-6 space-y-3 text-xs"
          footer={
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowSaveProfileModal(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-stone-700 bg-white border border-stone-200 hover:bg-stone-100 cursor-pointer"
              >
                {t('Cancel', 'বাতিল')}
              </button>
              <button
                type="button"
                onClick={handleSaveProfile}
                className="px-4 py-2 rounded-xl bg-amber-900 hover:bg-amber-950 text-white text-xs font-bold shadow-xs cursor-pointer"
              >
                {t('Save Profile', 'সেভ করুন')}
              </button>
            </div>
          }
        >
          <div>
            <label className="font-bold text-stone-800 block mb-1">
              {t('Profile Nickname (e.g. My Festive Fit, Regular Panjabi/Kameez)', 'প্রোফাইলের নাম (যেমন: আমার উৎসবের মাপ, নিয়মিত পাঞ্জাবি/থ্রি-পিস)')}
            </label>
            <input
              ref={profileNameInputRef}
              type="text"
              value={profileNameInput}
              onChange={(e) => setProfileNameInput(e.target.value)}
              placeholder={t('My Comfort Fit Panjabi', 'আমার পছন্দের পাঞ্জাবির মাপ')}
              className="w-full p-2.5 rounded-xl border border-stone-300 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-700"
            />
          </div>

          <div>
            <label className="font-bold text-stone-800 block mb-1">
              {t('Person Name (ব্যক্তির নাম)', 'ব্যক্তির নাম')}
            </label>
            <input
              type="text"
              value={personNameInput}
              onChange={(e) => setPersonNameInput(e.target.value)}
              placeholder={t('Tanvir / Nuha / Abbu / Ammu', 'তানভীর / নুহা / আব্বু / আম্মু')}
              className="w-full p-2.5 rounded-xl border border-stone-300 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-700"
            />
          </div>
        </ModalShell>
      )}

      {/* Navigation Buttons (Desktop) */}
      <div className="hidden sm:flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-[#DCE0E6]">
        <button
          type="button"
          onClick={() => {
            setActiveStep('customize');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          className="px-4 py-3 rounded-xl border border-[#C5CBD4] bg-[#FCFBF8] hover:bg-[#EFECE6] text-[#1E2530] text-sm font-semibold flex items-center gap-2 transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          {t('Back to Style Options', 'স্টাইল অপশনে ফিরুন')}
        </button>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={handleOpenQuickCartModal}
            className="px-4 py-3 rounded-xl border border-[#C5CBD4] bg-[#EFECE6] hover:bg-[#E2DDD4] text-[#1E2530] text-sm font-bold flex items-center gap-2 transition-colors cursor-pointer shadow-2xs"
          >
            <ShoppingBag className="w-4 h-4 text-[#2C3A52]" />
            <span>
              {editingCartItemId
                ? t('Update Cart Item', 'কার্ট আপডেট করুন')
                : t('Add to Cart', 'কার্টে যোগ করুন')}
            </span>
          </button>

          <button
            type="button"
            onClick={handleProceedToPickup}
            className="px-6 py-3 rounded-xl bg-[#2C3A52] hover:bg-[#1F2A3D] text-[#FCFBF8] text-sm font-bold flex items-center gap-2 transition-all shadow-xs cursor-pointer"
          >
            <span>{t('Continue to Fabric & Pickup Details', 'পরবর্তী ধাপ: কাপড় ও পিকআপ')}</span>
            <ArrowRight className="w-4 h-4 text-[#FCFBF8]" />
          </button>
        </div>
      </div>

      {/* Sticky Bottom Action Bar for Mobile */}
      <MobileBottomActionBar
        step="measurements"
        onNext={handleProceedToPickup}
        onAddToCart={handleOpenQuickCartModal}
        addToCartLabel={editingCartItemId ? t('Save', 'সেভ') : t('Cart', 'কার্ট')}
      />

      {/* Quick Add-to-Cart Fabric Confirmation Modal (Step 2) */}
      {showQuickCartModal && (
        <ModalShell
          onClose={() => setShowQuickCartModal(false)}
          maxWidthClass="max-w-lg"
          backdropClassName="modal-backdrop-dorji"
          panelClassName="bg-[#FCFBF8] border-[#C5CBD4] text-[#1E2530]"
          headerClassName="border-[#DCE0E6] bg-[#EFECE6]"
          footerClassName="border-[#DCE0E6] bg-[#F6F4EF]"
          closeButtonClassName="text-[#434C5E] hover:text-[#1E2530] hover:bg-[#DCE0E6]/60"
          icon={
            <div className="w-9 h-9 rounded-xl bg-[#2C3A52] text-[#FCFBF8] flex items-center justify-center">
              <ShoppingBag className="w-4 h-4" />
            </div>
          }
          title={
            <span className="font-serif-title text-[#1E2530]">
              {editingCartItemId
                ? t('Update Tailoring Item in Cart', 'কার্টের সেলাই আইটেম আপডেট করুন')
                : t('Add Tailoring Item to Cart', 'সেলাই আইটেম কার্টে যোগ করুন')}
            </span>
          }
          subtitle={t(
            'Confirm fabric source now — address and pickup schedule will be collected once at checkout.',
            'কাপড়ের ধরন নিশ্চিত করুন — ঠিকানা ও পিকআপের সময় চেকআউটে একবারেই দিতে পারবেন।'
          )}
          bodyClassName="p-4 sm:p-5 space-y-4 text-xs"
          footer={
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setShowQuickCartModal(false)}
                className="px-4 py-2.5 rounded-xl border border-[#C5CBD4] bg-[#FCFBF8] hover:bg-[#EFECE6] text-[#1E2530] text-xs font-semibold cursor-pointer"
              >
                {t('Cancel', 'বাতিল')}
              </button>
              <button
                type="button"
                onClick={handleConfirmQuickAddToCart}
                className="flex-1 py-2.5 px-4 rounded-xl bg-[#2C3A52] hover:bg-[#1F2A3D] text-[#FCFBF8] text-xs sm:text-sm font-bold flex items-center justify-center gap-2 cursor-pointer shadow-xs"
              >
                <ShoppingBag className="w-4 h-4" />
                <span>
                  {fabricDetails.fabricSource === 'shop_fabric' && !selectedShopFabric
                    ? t('Choose Store Fabric First', 'স্টোরের কাপড় বেছে নিন')
                    : editingCartItemId
                    ? t('Save Changes to Cart', 'কার্টে সেভ করুন')
                    : t('Add to Cart', 'কার্টে যোগ করুন')}
                </span>
              </button>
            </div>
          }
        >
          {/* Fabric Source Selector */}
          <div className="space-y-2">
            <label className="block font-bold text-[#1E2530]">
              {t('Select Fabric Option', 'কাপড়ের উৎস নির্বাচন করুন')}
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() =>
                  updateFabricDetails({
                    fabricSource: 'customer_provided',
                    hasFabricAtHome: true,
                    fabricCost: 0,
                  })
                }
                className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                  fabricDetails.fabricSource !== 'shop_fabric'
                    ? 'border-[#2C3A52] bg-[#E8ECF2]/60 ring-1 ring-[#2C3A52]/25'
                    : 'border-[#DCE0E6] bg-[#FCFBF8] hover:bg-[#F6F4EF]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-[#1E2530] flex items-center gap-1.5">
                    <Scissors className="w-3.5 h-3.5 text-[#2C3A52]" />
                    {t('Use Own Fabric', 'নিজস্ব কাপড়')}
                  </span>
                  {fabricDetails.fabricSource !== 'shop_fabric' && (
                    <Check className="w-4 h-4 text-[#2C3A52] shrink-0" />
                  )}
                </div>
                <p className="text-[11px] text-[#434C5E] mt-1">
                  {t('Rider picks up your cloth from home at checkout.', 'চেকআউটে পিকআপ স্লট দিলে রাইডার বাসা থেকে কাপড় নেবেন।')}
                </p>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (selectedShopFabric) {
                    const gaz = fabricDetails.lengthGaz || activeGarment.recommendedFabricGaz || 2.5;
                    updateFabricDetails({
                      fabricSource: 'shop_fabric',
                      hasFabricAtHome: false,
                      selectedShopFabricId: selectedShopFabric.id,
                      selectedShopFabric,
                      fabricCost: gaz * selectedShopFabric.pricePerGaz,
                    });
                  } else {
                    setShowQuickCartModal(false);
                    openFabricCatalogForOrder('measurements');
                  }
                }}
                className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                  fabricDetails.fabricSource === 'shop_fabric'
                    ? 'border-[#2C3A52] bg-[#E8ECF2]/60 ring-1 ring-[#2C3A52]/25'
                    : 'border-[#DCE0E6] bg-[#FCFBF8] hover:bg-[#F6F4EF]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-[#1E2530] flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-[#2C3A52]" />
                    {t('Store Catalog Fabric', 'স্টোরের কাপড়')}
                  </span>
                  {fabricDetails.fabricSource === 'shop_fabric' && (
                    <Check className="w-4 h-4 text-[#2C3A52] shrink-0" />
                  )}
                </div>
                <p className="text-[11px] text-[#434C5E] mt-1">
                  {selectedShopFabric
                    ? `${lang === 'bn' ? selectedShopFabric.nameBn : selectedShopFabric.nameEn} (${fabricDetails.lengthGaz || activeGarment.recommendedFabricGaz} ${t('Gaz', 'গজ')})`
                    : t('Pick cloth from our catalog and return here.', 'ক্যাটালগ থেকে কাপড় বেছে আবার এখানে ফিরুন।')}
                </p>
              </button>
            </div>
          </div>

          {fabricDetails.fabricSource === 'shop_fabric' && selectedShopFabric && (
            <div className="p-3 rounded-xl bg-[#F6F4EF] border border-[#DCE0E6] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <img
                  src={selectedShopFabric.image}
                  alt={selectedShopFabric.nameEn}
                  className="w-11 h-11 rounded-lg object-cover border border-[#C5CBD4] shrink-0"
                  referrerPolicy="no-referrer"
                />
                <div className="min-w-0">
                  <p className="font-bold text-[#1E2530] truncate">
                    {lang === 'bn' ? selectedShopFabric.nameBn : selectedShopFabric.nameEn}
                  </p>
                  <p className="text-[11px] text-[#434C5E] font-mono tabular-nums">
                    {fabricDetails.lengthGaz || activeGarment.recommendedFabricGaz} {t('Gaz', 'গজ')} × ৳{selectedShopFabric.pricePerGaz}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowQuickCartModal(false);
                  openFabricCatalogForOrder('measurements');
                }}
                className="text-xs font-bold text-[#2C3A52] hover:underline shrink-0 cursor-pointer"
              >
                {t('Change', 'পরিবর্তন')}
              </button>
            </div>
          )}

          {/* Optional Lining Toggle */}
          <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#F6F4EF] border border-[#DCE0E6] cursor-pointer">
            <div>
              <span className="font-bold text-[#1E2530] block">
                {t('Add Soft Cotton Lining (Astra)', 'ভিতরে সুতি এস্টার/লাইনিং যোগ করুন')}
              </span>
              <span className="text-[11px] text-[#434C5E]">
                {t('Recommended for sheer fabrics (+৳180)', 'পাতলা কাপড়ের জন্য আরামদায়ক (+৳১৮০)')}
              </span>
            </div>
            <input
              type="checkbox"
              checked={Boolean(fabricDetails.needLiningAstra)}
              onChange={(e) => updateFabricDetails({ needLiningAstra: e.target.checked })}
              className="w-4 h-4 accent-[#2C3A52] cursor-pointer"
            />
          </label>

          {/* Optional Short Note */}
          <div>
            <label className="block font-bold text-[#1E2530] mb-1">
              {t('Tailoring Note (Optional)', 'দর্জির জন্য নোট (ঐচ্ছিক)')}
            </label>
            <input
              type="text"
              value={quickCartNote}
              onChange={(e) => setQuickCartNote(e.target.value)}
              placeholder={t('e.g. Keep sleeves slightly loose, matching buttons', 'যেমন: হাতা একটু ঢিলা রাখবেন')}
              className="w-full px-3 py-2 rounded-xl border border-[#C5CBD4] bg-[#FCFBF8] text-xs text-[#1E2530] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/20"
            />
          </div>

          {/* Item Cost Summary */}
          <div className="p-3 rounded-xl bg-[#EFECE6]/70 border border-[#DCE0E6] space-y-1">
            <div className="flex justify-between text-[#434C5E]">
              <span>{t('Stitching & Custom Styling', 'সেলাই ও কাস্টম ডিজাইন')}</span>
              <span className="font-mono tabular-nums font-semibold text-[#1E2530]">
                ৳{(pricing.basePrice + pricing.customizationTotal).toLocaleString()}
              </span>
            </div>
            {fabricDetails.fabricSource === 'shop_fabric' && selectedShopFabric && (
              <div className="flex justify-between text-[#434C5E]">
                <span>{t('Store Fabric', 'স্টোরের কাপড়')}</span>
                <span className="font-mono tabular-nums font-semibold text-[#1E2530]">
                  +৳{((fabricDetails.lengthGaz || activeGarment.recommendedFabricGaz || 2.5) * selectedShopFabric.pricePerGaz).toLocaleString()}
                </span>
              </div>
            )}
            {fabricDetails.needLiningAstra && (
              <div className="flex justify-between text-[#434C5E]">
                <span>{t('Cotton Lining (Astra)', 'এস্টার লাইনিং')}</span>
                <span className="font-mono tabular-nums font-semibold text-[#1E2530]">+৳180</span>
              </div>
            )}
            <div className="flex justify-between pt-1.5 border-t border-[#C5CBD4] font-bold text-[#1E2530] text-sm">
              <span>{t('Item Total', 'আইটেম মোট')}</span>
              <span className="font-mono tabular-nums">
                ৳{(
                  pricing.basePrice +
                  pricing.customizationTotal +
                  (fabricDetails.fabricSource === 'shop_fabric' && selectedShopFabric
                    ? (fabricDetails.lengthGaz || activeGarment.recommendedFabricGaz || 2.5) * selectedShopFabric.pricePerGaz
                    : 0) +
                  (fabricDetails.needLiningAstra ? 180 : 0)
                ).toLocaleString()}
              </span>
            </div>
          </div>
        </ModalShell>
      )}

      {/* Post Add to Cart Choice Modal (Step 2) */}
      {postAddSummary && (
        <ModalShell
          onClose={() => setPostAddSummary(null)}
          maxWidthClass="max-w-md"
          backdropClassName="modal-backdrop-dorji"
          panelClassName="bg-[#FCFBF8] border-[#C5CBD4] text-[#1E2530]"
          headerClassName="border-[#DCE0E6] bg-[#EDF7F0]"
          closeButtonClassName="text-[#434C5E] hover:text-[#1E2530] hover:bg-[#DCE0E6]/60"
          icon={
            <div className="w-9 h-9 rounded-full bg-[#166534] text-[#FCFBF8] flex items-center justify-center">
              <Check className="w-5 h-5" />
            </div>
          }
          title={
            <span className="font-serif-title text-[#1E2530]">
              {postAddSummary.wasUpdated
                ? t('Cart Item Updated!', 'কার্ট আইটেম আপডেট হয়েছে!')
                : t('Added to Shopping Cart!', 'কার্টে সফলভাবে যুক্ত হয়েছে!')}
            </span>
          }
          bodyClassName="p-5 space-y-4 text-xs"
        >
          <div className="p-3.5 rounded-xl bg-[#F6F4EF] border border-[#DCE0E6] space-y-1">
            <div className="flex items-center justify-between gap-2 font-bold text-[#1E2530] text-sm">
              <span>{t(postAddSummary.garmentNameEn, postAddSummary.garmentNameBn)}</span>
              <span className="font-mono tabular-nums text-[#2C3A52]">
                ৳{postAddSummary.totalPrice.toLocaleString()}
              </span>
            </div>
            <p className="text-[11px] text-[#434C5E]">
              {t(postAddSummary.fabricLabelEn, postAddSummary.fabricLabelBn)}
            </p>
          </div>

          <div className="space-y-2">
            <button
              type="button"
              onClick={() => {
                setPostAddSummary(null);
                clearActiveWizardDraft();
                setIsCartOpen(true);
              }}
              className="w-full py-3 px-4 rounded-xl bg-[#2C3A52] hover:bg-[#1F2A3D] text-[#FCFBF8] text-xs sm:text-sm font-bold flex items-center justify-center gap-2 cursor-pointer shadow-xs"
            >
              <ShoppingBag className="w-4 h-4" />
              <span>{t('View Cart & Checkout All Items', 'কার্ট দেখুন ও একসাথে অর্ডার করুন')}</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => {
                setPostAddSummary(null);
                clearActiveWizardDraft();
                setActiveStep('catalog');
                navigate('/catalog');
              }}
              className="w-full py-2.5 px-4 rounded-xl bg-[#EFECE6] hover:bg-[#E2DDD4] text-[#1E2530] border border-[#C5CBD4] text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4 text-[#2C3A52]" />
              <span>{t('Tailor Another Garment', 'আরও একটি পোশাক সেলাই করুন')}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setPostAddSummary(null);
                clearActiveWizardDraft();
                navigate('/ready-made');
              }}
              className="w-full py-2.5 px-4 rounded-xl bg-[#FCFBF8] hover:bg-[#F6F4EF] text-[#1E2530] border border-[#DCE0E6] text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
            >
              <Shirt className="w-4 h-4 text-[#2C3A52]" />
              <span>{t('Browse Ready-Made Clothes', 'রেডিমেড পোশাক দেখুন')}</span>
            </button>
          </div>
        </ModalShell>
      )}

      {isGuideOpen && (
        <Suspense fallback={null}>
          <MeasurementGuideModal
            isOpen={isGuideOpen}
            onClose={() => setIsGuideOpen(false)}
            garmentNameEn={activeGarment.nameEn}
            garmentNameBn={activeGarment.nameBn}
          />
        </Suspense>
      )}
    </div>
  );
};
