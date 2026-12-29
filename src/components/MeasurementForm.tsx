import React, { Suspense, useState, useMemo, useEffect, useRef } from 'react';
import { useTailor } from '../context/TailorContext';
import { lazyNamed } from '../utils/lazyWithRetry';
import { MeasurementSchemaField, SavedMeasurementProfile } from '../types/tailor';
import { ModalShell } from './common/ModalShell';
import { ViewportPortal } from './common/ViewportPortal';
import { 
  Ruler, 
  ArrowLeft, 
  ArrowRight, 
  Check, 
  Layers, 
  Plus, 
  Minus, 
  Save, 
  Shirt,
  AlertCircle,
  Eye,
  Truck,
  Scissors,
  Sparkles,
  ShoppingBag,
  ChevronDown,
  ChevronUp,
  UserCheck,
  SlidersHorizontal
} from 'lucide-react';
import { useReadyMadeCart } from '../context/ReadyMadeCartContext';
import { useRouter } from '../context/RouterContext';
import { MobileBottomActionBar } from './MobileBottomActionBar';
import { UseMyClothesReference } from './UseMyClothesReference';
import { SizeGuideTooltip } from './common/SizeGuideTooltip';
import { formatBDT, toBengaliNumerals } from '../utils/currency';

const HowToMeasureInteractiveGuide = lazyNamed(
  () => import('./measurement/HowToMeasureInteractiveGuide'),
  'HowToMeasureInteractiveGuide'
);
import {
  inchToCm,
  cmToInch,
  parseMeasurementInput,
  resolveGarmentMeasurementFields,
  getStoredMeasurementInch,
  validateMeasurementRawInput,
  validateGarmentMeasurements,
} from '../utils/measurementConverter';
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
    updateStitchingSpecs,
    selectedShopFabric,
    pickupAddress,
    deliveryUrgency,
    savedProfiles,
    saveCurrentAsProfile,
    fabricDetails,
    updateFabricDetails,
    calculatePricing,
    buildOrderObject,
    openFabricCatalogForOrder,
    editingCartItemId,
    setEditingCartItemId,
    wizardEntryOrigin,
    exitWizardToEntry,
    clearActiveWizardDraft,
    registerStepValidator,
    setActiveStep 
  } = useTailor();

  const { addTailoredGarmentToCart, setIsCartOpen } = useReadyMadeCart();
  const { navigate } = useRouter();

  const [profileNameInput, setProfileNameInput] = useState('');
  const [personNameInput, setPersonNameInput] = useState('');
  const [showSaveProfileModal, setShowSaveProfileModal] = useState(false);
  const profileNameInputRef = useRef<HTMLInputElement>(null);
  const [saveSuccessMsg, setSaveSuccessMsg] = useState(false);
  const [appliedProfileId, setAppliedProfileId] = useState<string | null>(null);
  const [showPresetFineTune, setShowPresetFineTune] = useState(false);
  const fitSilhouette: 'slim' | 'regular' | 'comfort' = stitchingSpecs.fitSilhouette || 'regular';
  const setFitSilhouette = (fit: 'slim' | 'regular' | 'comfort') => {
    updateStitchingSpecs({ fitSilhouette: fit });
  };
  const [displayUnit, setDisplayUnit] = useState<'inch' | 'cm'>('inch');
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
  const [showLiveGuidePanel, setShowLiveGuidePanel] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true
  );
  const [activeInteractiveModalField, setActiveInteractiveModalField] = useState<MeasurementSchemaField | null>(null);
  const validateStepRef = useRef<() => boolean>(() => true);
  const fieldCardRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const fieldInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const fmtNum = (val: number | string) => (lang === 'bn' ? toBengaliNumerals(val) : String(val));
  const fmtCurrency = (amount: number) => formatBDT(amount, { useBanglaNumerals: lang === 'bn' });
  const unitShort = displayUnit === 'cm' ? t('cm', 'সেমি') : t('in', 'ইঞ্চি');

  // Normalized schema fields via shared resolver
  const schemaFields: MeasurementSchemaField[] = useMemo(
    () => resolveGarmentMeasurementFields(activeGarment),
    [activeGarment]
  );

  const formatInchForUnit = (inchVal: number | undefined, unit: 'inch' | 'cm'): string => {
    if (inchVal === undefined || !Number.isFinite(inchVal)) return '';
    return unit === 'cm' ? String(inchToCm(inchVal, 1)) : String(Number(inchVal.toFixed(2)));
  };

  const buildRawInputsMap = (
    fields: MeasurementSchemaField[],
    sourceMeasurements: Record<string, number>,
    unit: 'inch' | 'cm'
  ): Record<string, string> => {
    const next: Record<string, string> = {};
    fields.forEach((field) => {
      const stored = getStoredMeasurementInch(sourceMeasurements, field);
      next[field.key] = formatInchForUnit(stored, unit);
    });
    return next;
  };

  // Controlled raw text per field: preserves exact user typing ("0", "", "-5", "999", "abc") with zero silent clamping
  const [rawInputs, setRawInputs] = useState<Record<string, string>>(() =>
    buildRawInputsMap(schemaFields, measurements, displayUnit)
  );

  // Sync rawInputs & reset stale UI state whenever active garment changes
  useEffect(() => {
    setHoveredField(null);
    setFocusedField(null);
    setLastHoveredField(null);
    setPinnedField(null);
    setIsGuidePinned(false);
    setActiveInteractiveModalField(null);
    setShowQuickCartModal(false);
    setPostAddSummary(null);
    setShowPresetFineTune(false);
    setAppliedProfileId(null);
    setRawInputs(buildRawInputsMap(schemaFields, measurements, displayUnit));
  }, [activeGarment?.id, editingCartItemId]);

  // Switch display unit without wiping out empty or non-numeric user entries
  const handleUnitChange = (nextUnit: 'inch' | 'cm') => {
    if (nextUnit === displayUnit) return;
    setRawInputs((prev) => {
      const updated: Record<string, string> = {};
      schemaFields.forEach((field) => {
        const currentRaw = prev[field.key] ?? formatInchForUnit(getStoredMeasurementInch(measurements, field), displayUnit);
        const parsed = parseMeasurementInput(currentRaw);
        if (parsed.isEmpty || !parsed.isValidNumber || parsed.value === null) {
          updated[field.key] = currentRaw;
        } else {
          const converted =
            nextUnit === 'cm'
              ? inchToCm(parsed.value, 1)
              : cmToInch(parsed.value, 2);
          updated[field.key] = String(converted);
        }
      });
      return updated;
    });
    setDisplayUnit(nextUnit);
  };

  const handleSelectSizePreset = (presetKey: string) => {
    if (!activeGarment?.sizePresets?.[presetKey]) return;
    applySizePreset(presetKey);
    setAppliedProfileId(null);
    setRawInputs(buildRawInputsMap(schemaFields, activeGarment.sizePresets[presetKey], displayUnit));
  };

  // Ensure a valid preset key is selected when viewing Standard Size mode
  useEffect(() => {
    if (measurementMethod !== 'preset_size' || !activeGarment?.sizePresets) return;
    const presetKeys = Object.keys(activeGarment.sizePresets);
    if (presetKeys.length === 0) return;
    if (!selectedSizePreset || !activeGarment.sizePresets[selectedSizePreset]) {
      const defaultIdx = Math.min(1, presetKeys.length - 1);
      handleSelectSizePreset(presetKeys[defaultIdx]);
    }
  }, [measurementMethod, activeGarment?.id]);

  useEffect(() => {
    registerStepValidator('measurements', () => validateStepRef.current());
    return () => registerStepValidator('measurements', null);
  }, [registerStepValidator]);

  // Prioritize saved profiles matching the active garment, then gender, then others
  const sortedSavedProfiles = useMemo(() => {
    if (!activeGarment || !Array.isArray(savedProfiles) || savedProfiles.length === 0) return [];
    return [...savedProfiles].sort((a, b) => {
      const aMatch = a.garmentId === activeGarment.id ? 2 : a.gender === activeGarment.gender ? 1 : 0;
      const bMatch = b.garmentId === activeGarment.id ? 2 : b.gender === activeGarment.gender ? 1 : 0;
      return bMatch - aMatch;
    });
  }, [savedProfiles, activeGarment]);

  // Active guide field resolution: pinned > hovered > focused > last hovered > first field
  const activeHoveredGuideField = useMemo(() => {
    if (isGuidePinned && pinnedField) return pinnedField;
    if (hoveredField) return hoveredField;
    if (focusedField) return focusedField;
    if (lastHoveredField) return lastHoveredField;
    return schemaFields[0] || null;
  }, [isGuidePinned, pinnedField, hoveredField, focusedField, lastHoveredField, schemaFields]);

  if (!activeGarment) {
    return (
      <div className="max-w-md mx-auto text-center py-12 px-4 bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] shadow-xs my-6">
        <div className="w-14 h-14 bg-[#EFECE6] text-[#2C3A52] rounded-2xl flex items-center justify-center mx-auto mb-4">
          <Ruler className="w-7 h-7" />
        </div>
        <h3 className="text-lg font-bold text-[#1E2530] font-serif-title mb-1">
          {t('Select Garment to Measure', 'মাপ নিতে পোশাক নির্বাচন করুন')}
        </h3>
        <p className="text-sm text-[#434C5E] mb-6">
          {t('Please choose a garment style first to enter or load bespoke measurement specifications.', 'কাস্টম সাইজ ও মাপ দেওয়ার জন্য অনুগ্রহ করে প্রথমে পোশাকের ডিজাইন নির্বাচন করুন।')}
        </p>
        <button
          onClick={() => setActiveStep('catalog')}
          className="w-full py-3 bg-[#2C3A52] hover:bg-[#1F2A3D] active:bg-[#161F2E] text-[#FCFBF8] rounded-xl text-sm font-bold transition-all shadow-xs cursor-pointer"
        >
          {t('Browse Garment Catalog', 'পোশাক ক্যাটালগ দেখুন')}
        </button>
      </div>
    );
  }

  // Helper for numeric guides/steppers only (never used to hide missing values during validation)
  const getGuideInchValue = (field: MeasurementSchemaField): number => {
    const stored = getStoredMeasurementInch(measurements, field);
    if (stored !== undefined && Number.isFinite(stored) && stored > 0) return stored;
    return field.default ?? field.min;
  };

  // Current raw text value shown in a field input (preserves empty/invalid typing exactly)
  const getRawInputText = (field: MeasurementSchemaField): string => {
    if (Object.prototype.hasOwnProperty.call(rawInputs, field.key)) {
      return rawInputs[field.key];
    }
    return formatInchForUnit(getStoredMeasurementInch(measurements, field), displayUnit);
  };

  // Helper to programmatically apply a valid inch value (from steppers, guides, presets, saved profiles)
  const setInchMeasurement = (field: MeasurementSchemaField, inchVal: number) => {
    const clean = Number(inchVal.toFixed(2));
    updateMeasurement(field.key, clean);
    if (field.key === 'shirt_length' || field.key === 'kameez_length') {
      updateMeasurement('length', clean);
    }
    setRawInputs((prev) => ({
      ...prev,
      [field.key]: formatInchForUnit(clean, displayUnit),
    }));
    setAppliedProfileId(null);
  };

  // Direct manual input handler: NEVER clamps or alters what the user typed
  const handleRawInputChange = (field: MeasurementSchemaField, nextRaw: string) => {
    setRawInputs((prev) => ({
      ...prev,
      [field.key]: nextRaw,
    }));
    setAppliedProfileId(null);

    const parsed = parseMeasurementInput(nextRaw);
    if (parsed.isEmpty || !parsed.isValidNumber || parsed.value === null) {
      // Clear stored numeric value so stale valid measurements can never slip past Continue or Review
      updateMeasurement(field.key, undefined);
      if (field.key === 'shirt_length' || field.key === 'kameez_length') {
        updateMeasurement('length', undefined);
      }
      return;
    }

    let inchVal: number;
    if (displayUnit === 'cm') {
      const minCm = inchToCm(field.min, 1);
      const maxCm = inchToCm(field.max, 1);
      const rawInch = cmToInch(parsed.value, 2);
      // Only absorb ±0.02" rounding drift when the typed CM value is already strictly inside [minCm, maxCm]
      inchVal =
        parsed.value >= minCm && parsed.value <= maxCm
          ? Math.max(field.min, Math.min(field.max, rawInch))
          : rawInch;
    } else {
      inchVal = Number(parsed.value.toFixed(2));
    }

    updateMeasurement(field.key, inchVal);
    if (field.key === 'shirt_length' || field.key === 'kameez_length') {
      updateMeasurement('length', inchVal);
    }
  };

  // Exact unit-aware increment / decrement handler (zero rounding drift in CM mode)
  const handleStepChange = (field: MeasurementSchemaField, direction: -1 | 1, mode: 'small' | 'large') => {
    const currentInch = getGuideInchValue(field);
    let nextInch: number;
    if (displayUnit === 'cm') {
      const currentCm = inchToCm(currentInch, 1);
      const deltaCm = (mode === 'large' ? 1.0 : 0.5) * direction;
      const targetCm = Number((Math.round((currentCm + deltaCm) * 2) / 2).toFixed(1));
      nextInch = cmToInch(targetCm, 2);
    } else {
      const deltaInch = (mode === 'large' ? 0.5 : (field.step || 0.25)) * direction;
      nextInch = Number((currentInch + deltaInch).toFixed(2));
    }
    const clampedInch = Math.max(field.min, Math.min(field.max, nextInch));
    setInchMeasurement(field, clampedInch);
  };

  const focusFirstInvalidField = (firstKey: string, needsExpand: boolean) => {
    const runFocus = () => {
      const cardEl = fieldCardRefs.current[firstKey];
      const inputEl = fieldInputRefs.current[firstKey];
      if (cardEl) {
        cardEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      if (inputEl) {
        inputEl.focus({ preventScroll: true });
        inputEl.select?.();
      }
    };

    if (needsExpand) {
      setTimeout(runFocus, 90);
    } else {
      requestAnimationFrame(runFocus);
    }
  };

  const handleSaveProfile = () => {
    if (!validateMeasurementsBeforeContinue()) {
      setShowSaveProfileModal(false);
      return;
    }

    if (!profileNameInput.trim() && !personNameInput.trim()) {
      profileNameInputRef.current?.focus();
      toast.error(t('Please enter a profile nickname or person name.', 'প্রোফাইলের নাম অথবা ব্যক্তির নাম লিখুন।'));
      return;
    }

    const completeSnapshot: Record<string, number> = { ...measurements };
    schemaFields.forEach((field) => {
      const stored = getStoredMeasurementInch(measurements, field);
      if (stored !== undefined && Number.isFinite(stored)) {
        completeSnapshot[field.key] = stored;
      }
    });

    saveCurrentAsProfile(
      profileNameInput.trim() || `${personNameInput.trim()}'s ${activeGarment.nameEn}`,
      personNameInput.trim() || t('Customer', 'গ্রাহক'),
      completeSnapshot
    );
    setShowSaveProfileModal(false);
    setProfileNameInput('');
    setPersonNameInput('');
    setSaveSuccessMsg(true);
    setTimeout(() => setSaveSuccessMsg(false), 3500);
  };

  const handleApplySavedProfile = (profile: SavedMeasurementProfile) => {
    const src = profile.measurements || {};
    let appliedCount = 0;
    const nextRawUpdates: Record<string, string> = {};

    schemaFields.forEach((field) => {
      let val: number | undefined = src[field.key];
      if (val === undefined) {
        if ((field.key === 'shirt_length' || field.key === 'kameez_length' || field.key === 'blouse_length') && typeof src.length === 'number') {
          val = src.length;
        } else if (field.key === 'length' && typeof src.shirt_length === 'number') {
          val = src.shirt_length;
        } else if (field.key === 'length' && typeof src.kameez_length === 'number') {
          val = src.kameez_length;
        } else if ((field.key === 'chest_loose' || field.key === 'bust') && typeof src.chest === 'number') {
          val = src.chest;
        } else if (field.key === 'chest' && typeof src.bust === 'number') {
          val = src.bust;
        } else if (field.key === 'sleeve_length' && typeof src.sleeve === 'number') {
          val = src.sleeve;
        } else if (field.key === 'sleeve' && typeof src.sleeve_length === 'number') {
          val = src.sleeve_length;
        }
      }

      if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
        const clamped = Math.max(field.min, Math.min(field.max, Number(val.toFixed(2))));
        updateMeasurement(field.key, clamped);
        if (field.key === 'shirt_length' || field.key === 'kameez_length') {
          updateMeasurement('length', clamped);
        }
        nextRawUpdates[field.key] = formatInchForUnit(clamped, displayUnit);
        appliedCount += 1;
      }
    });

    if (appliedCount === 0) {
      toast.info(
        t(
          'This saved profile has no matching dimensions for the selected garment.',
          'এই প্রোফাইলে বর্তমান পোশাকের উপযোগী মাপ পাওয়া যায়নি।'
        )
      );
      return;
    }

    setRawInputs((prev) => ({ ...prev, ...nextRawUpdates }));
    setMeasurementMethod('custom_manual');
    setAppliedProfileId(profile.id);
    toast.success(
      t(
        `Applied "${profile.profileName}" (${appliedCount} measurements loaded).`,
        `"${profile.profileName}" প্রোফাইল থেকে ${fmtNum(appliedCount)}টি মাপ যুক্ত হয়েছে।`
      )
    );
  };

  const isShopFabric = fabricDetails.fabricSource === 'shop_fabric';
  const isSampleRunnerActive =
    measurementMethod === 'reference_sample' &&
    referenceClothDetails.pickupMode !== 'photo_only' &&
    !referenceClothDetails.usePhotoAndDimensionsOnly;
  const hasPickupStep = !isShopFabric || isSampleRunnerActive;

  const validateMeasurementsBeforeContinue = (): boolean => {
    const summary = validateGarmentMeasurements({
      garment: activeGarment,
      measurementMethod,
      measurements,
      rawInputs,
      displayUnit,
    });

    if (!summary.valid) {
      const needsExpand = measurementMethod === 'preset_size' && !showPresetFineTune;
      if (needsExpand) {
        setShowPresetFineTune(true);
      }
      if (summary.firstInvalidKey) {
        focusFirstInvalidField(summary.firstInvalidKey, needsExpand);
      }
      const firstErr = summary.invalidFields[0];
      const count = summary.invalidFields.length;
      if (firstErr) {
        const baseMsg = lang === 'bn' ? firstErr.errorBn : firstErr.errorEn;
        toast.error(
          count > 1
            ? lang === 'bn'
              ? `${baseMsg} (আরও ${fmtNum(count - 1)}টি মাপ ঠিক করতে হবে)`
              : `${baseMsg} (${count - 1} more field${count - 1 > 1 ? 's' : ''} need attention)`
            : baseMsg
        );
      } else {
        toast.error(
          t(
            'Please ensure all required measurements are filled in within the allowed range before continuing.',
            'পরবর্তী ধাপে যাওয়ার আগে অনুগ্রহ করে সকল আবশ্যক মাপ সঠিক সীমার মধ্যে পূরণ করুন।'
          )
        );
      }
      return false;
    }

    return true;
  };
  validateStepRef.current = validateMeasurementsBeforeContinue;

  const handleProceedToPickup = () => {
    if (!validateMeasurementsBeforeContinue()) return;
    setActiveStep('pickup_details');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const pricing = calculatePricing();

  const handleOpenQuickCartModal = () => {
    if (!validateMeasurementsBeforeContinue()) return;
    setQuickCartNote(fabricDetails.specialInstructions || '');
    setShowQuickCartModal(true);
  };

  const handleConfirmQuickAddToCart = () => {
    if (!activeGarment) return;
    if (!validateMeasurementsBeforeContinue()) {
      setShowQuickCartModal(false);
      return;
    }
    const isShopFab = fabricDetails.fabricSource === 'shop_fabric' && Boolean(selectedShopFabric);
    if (fabricDetails.fabricSource === 'shop_fabric' && !selectedShopFabric) {
      setShowQuickCartModal(false);
      openFabricCatalogForOrder('measurements');
      return;
    }

    const finalNote = quickCartNote.trim();
    const updatedFabDetails = {
      ...fabricDetails,
      fabricSource: (isShopFab ? 'shop_fabric' : 'customer_provided') as 'shop_fabric' | 'customer_provided',
      hasFabricAtHome: !isShopFab,
      specialInstructions: finalNote,
    };

    // Persist note into wizard fabricDetails so it is never lost
    updateFabricDetails({ specialInstructions: finalNote });

    const fabricGaz = updatedFabDetails.lengthGaz || activeGarment.recommendedFabricGaz || 2.5;
    const fabricCost =
      isShopFab && selectedShopFabric
        ? Math.round(fabricGaz * selectedShopFabric.pricePerGaz)
        : 0;
    const liningFee = updatedFabDetails.needLiningAstra ? 150 : 0;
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
      fullTailorOrder: buildOrderObject({ fabricDetails: updatedFabDetails }),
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
          ? `${selectedShopFabric.nameEn} (${fabricGaz} Gaz)`
          : 'Your Own Fabric (Pickup scheduled at checkout)',
      fabricLabelBn:
        isShopFab && selectedShopFabric
          ? `${selectedShopFabric.nameBn} (${toBengaliNumerals(fabricGaz)} গজ)`
          : 'আপনার নিজস্ব কাপড় (চেকআউটে পিকআপ ঠিক করবেন)',
      totalPrice: itemTotal,
      wasUpdated,
    });
  };

  // Apply selected or recommended size directly from Interactive Size Guide and notify
  const handleApplySizeFromGuide = (
    sizeLabel: string,
    guideMeasurements: Record<string, number>,
    presetKey?: string
  ) => {
    if (presetKey && activeGarment.sizePresets?.[presetKey]) {
      handleSelectSizePreset(presetKey);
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

  const showDetailedFields = measurementMethod === 'custom_manual' || (measurementMethod === 'preset_size' && showPresetFineTune);
  const presetKeys = activeGarment.sizePresets ? Object.keys(activeGarment.sizePresets) : [];

  return (
    <div className="max-w-5xl mx-auto space-y-2 sm:space-y-2.5 pb-32 sm:pb-12">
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
              exitWizardToEntry();
              setIsCartOpen(true);
            }}
            className="text-xs font-bold text-[#2C3A52] hover:underline shrink-0 cursor-pointer"
          >
            {t('Cancel Edit', 'বাতিল')}
          </button>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-1.5 sm:gap-2 bg-[#FCFBF8] px-2.5 py-1.5 sm:px-3 sm:py-2 rounded-xl border border-[#DCE0E6] shadow-xs overflow-hidden">
        <div className="flex items-center gap-2 w-full sm:w-auto sm:flex-1 min-w-0">
          <div className="w-7 h-7 rounded-md bg-[#EFECE6] border border-[#C5CBD4] flex items-center justify-center text-[#2C3A52] shrink-0">
            <Ruler className="w-3.5 h-3.5" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-[10px] font-semibold text-[#434C5E] leading-none">
              {t('Step 2 of 4 · Fit & Sizing', 'ধাপ ২/৪ · মাপ ও সাইজ')}
            </p>
            <h2 className="text-sm sm:text-base font-bold text-[#1E2530] mt-0.5 font-serif-title whitespace-normal break-words leading-tight">
              {t('Choose Your Fit & Measurements', 'পোশাকের নিখুঁত মাপ ও সাইজ দিন')}
            </h2>
          </div>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap w-full sm:w-auto justify-between sm:justify-end shrink-0 min-w-0">
          {/* Live Unit Switcher (Inch vs CM) */}
          <div className="flex items-center bg-[#EFECE6] p-0.5 rounded-md border border-[#C5CBD4] shrink-0">
            <button
              type="button"
              onClick={() => handleUnitChange('inch')}
              className={`px-2 py-0.5 rounded text-[11px] font-bold transition-all cursor-pointer whitespace-nowrap leading-tight ${
                displayUnit === 'inch'
                  ? 'bg-[#2C3A52] text-[#FCFBF8] shadow-2xs'
                  : 'text-[#434C5E] hover:text-[#1E2530]'
              }`}
            >
              {t('Inch', 'ইঞ্চি')}
            </button>
            <button
              type="button"
              onClick={() => handleUnitChange('cm')}
              className={`px-2 py-0.5 rounded text-[11px] font-bold transition-all cursor-pointer whitespace-nowrap leading-tight ${
                displayUnit === 'cm'
                  ? 'bg-[#2C3A52] text-[#FCFBF8] shadow-2xs'
                  : 'text-[#434C5E] hover:text-[#1E2530]'
              }`}
            >
              {t('CM', 'সেমি')}
            </button>
          </div>

          <SizeGuideTooltip
            activeGarment={activeGarment}
            categoryKey={activeGarment.id}
            label={t('Size Guide & Calculator', 'সাইজ গাইড ও ক্যালকুলেটর')}
            unit={displayUnit}
            onUnitChange={handleUnitChange}
            fitEase={fitSilhouette}
            onFitEaseChange={setFitSilhouette}
            selectedPresetKey={selectedSizePreset}
            onSelectSize={handleApplySizeFromGuide}
            className="py-0.5 text-[11px]"
          />
        </div>
      </div>

      {/* Sizing Method Selection Cards - Compact Single-Row 3-Box Bar */}
      <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
        {/* Option 1: Custom Manual Tape Input */}
        <button
          type="button"
          onClick={() => setMeasurementMethod('custom_manual')}
          className={`px-2 py-1.5 sm:px-2.5 sm:py-2 rounded-lg border text-center sm:text-left transition-all relative flex flex-col items-center sm:items-stretch justify-center sm:justify-between cursor-pointer active:scale-[0.98] duration-100 ease-out min-w-0 w-full overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2C3A52]/30 ${
            measurementMethod === 'custom_manual'
              ? 'border-[#2C3A52] bg-[#E8ECF2]/70 ring-1 ring-[#2C3A52]/25 shadow-xs'
              : 'border-[#DCE0E6] bg-[#FCFBF8] hover:border-[#2C3A52]/60 hover:bg-[#F6F4EF]'
          }`}
        >
          <div className="w-full min-w-0 flex flex-col items-center sm:block">
            <div className="flex items-center justify-center sm:justify-between mb-1 w-full">
              <span className={`w-5 h-5 sm:w-6 sm:h-6 rounded-md border flex items-center justify-center shrink-0 ${
                measurementMethod === 'custom_manual'
                  ? 'bg-[#2C3A52] text-[#FCFBF8] border-[#2C3A52]'
                  : 'bg-[#EFECE6] text-[#2C3A52] border-[#C5CBD4]'
              }`}>
                <Ruler className="w-3 h-3 sm:w-3.5 sm:h-3.5 stroke-[2.25]" />
              </span>
              <div className={`w-3.5 h-3.5 rounded-full border flex items-center justify-center shrink-0 absolute top-1 right-1 sm:static ${
                measurementMethod === 'custom_manual' ? 'bg-[#2C3A52] border-[#2C3A52] text-[#FCFBF8]' : 'border-[#C5CBD4] bg-[#FCFBF8]'
              }`}>
                {measurementMethod === 'custom_manual' && <Check className="w-2.5 h-2.5" />}
              </div>
            </div>
            <h3 className="text-[11px] sm:text-xs font-bold text-[#1E2530] mb-0 sm:mb-0.5 leading-tight whitespace-normal break-words text-center sm:text-left w-full">
              <span className="sm:hidden">{t('Tape Fit', 'ফিতার মাপ')}</span>
              <span className="hidden sm:inline">{t('Manual Tape Fit', 'কাস্টম ফিতার মাপ')}</span>
            </h3>
            <p className="text-[11px] text-[#434C5E] leading-tight line-clamp-1 hidden sm:block whitespace-normal break-words">
              {t('Input exact body measurements for shoulder, chest, length, and sleeves.', 'ঝুল, বুক, হাতা ও কলারের সরাসরি পরিমাপ ফিতা দিয়ে মেপে বসান।')}
            </p>
          </div>
        </button>

        {/* Option 2: Standard Size Presets */}
        <button
          type="button"
          onClick={() => {
            setMeasurementMethod('preset_size');
            setShowPresetFineTune(false);
          }}
          className={`px-2 py-1.5 sm:px-2.5 sm:py-2 rounded-lg border text-center sm:text-left transition-all relative flex flex-col items-center sm:items-stretch justify-center sm:justify-between cursor-pointer active:scale-[0.98] duration-100 ease-out min-w-0 w-full overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2C3A52]/30 ${
            measurementMethod === 'preset_size'
              ? 'border-[#2C3A52] bg-[#E8ECF2]/70 ring-1 ring-[#2C3A52]/25 shadow-xs'
              : 'border-[#DCE0E6] bg-[#FCFBF8] hover:border-[#2C3A52]/60 hover:bg-[#F6F4EF]'
          }`}
        >
          <div className="w-full min-w-0 flex flex-col items-center sm:block">
            <div className="flex items-center justify-center sm:justify-between mb-1 w-full">
              <span className={`w-5 h-5 sm:w-6 sm:h-6 rounded-md border flex items-center justify-center shrink-0 ${
                measurementMethod === 'preset_size'
                  ? 'bg-[#2C3A52] text-[#FCFBF8] border-[#2C3A52]'
                  : 'bg-[#EFECE6] text-[#2C3A52] border-[#C5CBD4]'
              }`}>
                <Layers className="w-3 h-3 sm:w-3.5 sm:h-3.5 stroke-[2.25]" />
              </span>
              <div className={`w-3.5 h-3.5 rounded-full border flex items-center justify-center shrink-0 absolute top-1 right-1 sm:static ${
                measurementMethod === 'preset_size' ? 'bg-[#2C3A52] border-[#2C3A52] text-[#FCFBF8]' : 'border-[#C5CBD4] bg-[#FCFBF8]'
              }`}>
                {measurementMethod === 'preset_size' && <Check className="w-2.5 h-2.5" />}
              </div>
            </div>
            <h3 className="text-[11px] sm:text-xs font-bold text-[#1E2530] mb-0 sm:mb-0.5 leading-tight whitespace-normal break-words text-center sm:text-left w-full">
              <span className="sm:hidden">{t('Size S–XXL', 'রেডি সাইজ')}</span>
              <span className="hidden sm:inline">{t('Standard Size (S–XXL)', 'রেডি সাইজ প্রিসেট')}</span>
            </h3>
            <p className="text-[11px] text-[#434C5E] leading-tight line-clamp-1 hidden sm:block whitespace-normal break-words">
              {t('Pick S, M, L, XL or XXL in 1 tap and optionally fine-tune any number.', 'স্ট্যান্ডার্ড সাইজ বাছাই করুন এবং চাইলে নির্দিষ্ট মাপ পরিবর্তন করুন।')}
            </p>
          </div>
        </button>

        {/* Option 3: Sample Pickup */}
        <button
          type="button"
          onClick={() => {
            setMeasurementMethod('reference_sample');
            updateReferenceClothDetails({ pickupMode: 'runner_pickup', usePhotoAndDimensionsOnly: false });
          }}
          className={`px-2 py-1.5 sm:px-2.5 sm:py-2 rounded-lg border text-center sm:text-left transition-all relative flex flex-col items-center sm:items-stretch justify-center sm:justify-between cursor-pointer active:scale-[0.98] duration-100 ease-out min-w-0 w-full overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2C3A52]/30 ${
            measurementMethod === 'reference_sample'
              ? 'border-[#2C3A52] bg-[#E8ECF2]/70 ring-1 ring-[#2C3A52]/25 shadow-xs'
              : 'border-[#DCE0E6] bg-[#FCFBF8] hover:border-[#2C3A52]/60 hover:bg-[#F6F4EF]'
          }`}
        >
          <div className="w-full min-w-0 flex flex-col items-center sm:block">
            <div className="flex items-center justify-center sm:justify-between mb-1 w-full">
              <span className={`w-5 h-5 sm:w-6 sm:h-6 rounded-md border flex items-center justify-center shrink-0 ${
                measurementMethod === 'reference_sample'
                  ? 'bg-[#2C3A52] text-[#FCFBF8] border-[#2C3A52]'
                  : 'bg-[#EDF7F0] text-[#166534] border-[#BBDFC5]'
              }`}>
                <Truck className="w-3 h-3 sm:w-3.5 sm:h-3.5 stroke-[2.25]" />
              </span>
              <div className={`w-3.5 h-3.5 rounded-full border flex items-center justify-center shrink-0 absolute top-1 right-1 sm:static ${
                measurementMethod === 'reference_sample' ? 'bg-[#2C3A52] border-[#2C3A52] text-[#FCFBF8]' : 'border-[#C5CBD4] bg-[#FCFBF8]'
              }`}>
                {measurementMethod === 'reference_sample' && <Check className="w-2.5 h-2.5" />}
              </div>
            </div>
            <h3 className="text-[11px] sm:text-xs font-bold text-[#1E2530] mb-0 sm:mb-0.5 leading-tight whitespace-normal break-words text-center sm:text-left w-full">
              {t('Sample Pickup', 'স্যাম্পল পিকআপ')}
            </h3>
            <p className="text-[11px] text-[#434C5E] leading-tight line-clamp-1 hidden sm:block whitespace-normal break-words">
              {t(
                'Hand over a well-fitting sample garment to our rider with optional photos & fit notes.',
                'রাইডারের হাতে আপনার পছন্দের স্যাম্পল পোশাক দিন, সাথে ছবি ও ফিট নোট যুক্ত করুন।'
              )}
            </p>
          </div>
        </button>
      </div>

      {saveSuccessMsg && (
        <div className="p-3 bg-[#EDF7F0] border border-[#BBDFC5] rounded-xl text-xs text-[#14532D] font-semibold flex items-center gap-2 animate-fadeIn">
          <Check className="w-4 h-4 text-[#166534] shrink-0" />
          <span>{t('Measurements profile saved for future orders!', 'ভবিষ্যতের অর্ডারের জন্য মাপের প্রোফাইল সংরক্ষিত হয়েছে!')}</span>
        </div>
      )}

      {/* ================= METHOD DETAILS VIEW ================= */}

      {/* 1. CUSTOM MANUAL INCH/CM FIELDS & PRESET SIZES */}
      {(measurementMethod === 'custom_manual' || measurementMethod === 'preset_size') && (
        <div className="bg-[#FCFBF8] rounded-xl border border-[#DCE0E6] p-2 sm:p-3 shadow-xs space-y-2">
          {/* 1-Tap Saved Measurement Profiles Loader */}
          {sortedSavedProfiles.length > 0 && (
            <div className="p-2 bg-[#F6F4EF] rounded-lg border border-[#DCE0E6] space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] sm:text-xs font-bold text-[#1E2530] flex items-center gap-1 leading-tight">
                  <UserCheck className="w-3 h-3 text-[#2C3A52]" />
                  <span>{t('Load Saved Measurements (1-Tap):', 'সংরক্ষিত মাপ লোড করুন (১-ট্যাপ):')}</span>
                </span>
                <span className="text-[11px] text-[#5C6677] font-mono tabular-nums leading-none">
                  {fmtNum(sortedSavedProfiles.length)} {t('saved', 'টি সেভকৃত')}
                </span>
              </div>
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {sortedSavedProfiles.map((prof) => {
                  const isApplied = appliedProfileId === prof.id;
                  const isExactGarment = prof.garmentId === activeGarment.id;
                  return (
                    <button
                      key={prof.id}
                      type="button"
                      onClick={() => handleApplySavedProfile(prof)}
                      className={`px-2 py-0.5 rounded-md text-[11px] sm:text-xs leading-tight font-semibold transition-all cursor-pointer shrink-0 flex items-center gap-1 border whitespace-nowrap ${
                        isApplied
                          ? 'bg-[#2C3A52] text-[#FCFBF8] border-[#2C3A52] shadow-2xs'
                          : 'bg-[#FCFBF8] text-[#1E2530] border-[#C5CBD4] hover:bg-[#EFECE6]'
                      }`}
                    >
                      {isApplied && <Check className="w-3 h-3 shrink-0" />}
                      <span className="font-bold">{prof.profileName}</span>
                      <span className={`text-[11px] ${isApplied ? 'text-[#D6DEE8]' : 'text-[#5C6677]'}`}>
                        · {prof.personName}
                      </span>
                      {isExactGarment && !isApplied && (
                        <span className="text-[11px] font-bold text-[#2C3A52]">
                          ({t('Match', 'মিল')})
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Preset Size Selector */}
          {presetKeys.length > 0 && (
            <div className="p-2 bg-[#F6F4EF] rounded-lg border border-[#DCE0E6] space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-1">
                <div className="flex items-center gap-1">
                  <Layers className="w-3 h-3 text-[#2C3A52]" />
                  <span className="text-[11px] sm:text-xs font-bold text-[#1E2530] leading-tight">
                    {measurementMethod === 'preset_size'
                      ? t('Select Standard Size:', 'আপনার স্ট্যান্ডার্ড সাইজ বাছাই করুন:')
                      : t('Quick Starting Size:', 'দ্রুত শুরুর সাইজ (ঐচ্ছিক):')}
                  </span>
                </div>
                <span className="text-[11px] text-[#5C6677] hidden sm:inline leading-tight">
                  {t('Auto-fills proportional measurements', 'আনুপাতিক মাপ স্বয়ংক্রিয়ভাবে পূরণ হবে')}
                </span>
              </div>
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {presetKeys.map(presetKey => {
                  const isSelected = selectedSizePreset === presetKey;
                  return (
                    <button
                      key={presetKey}
                      type="button"
                      onClick={() => handleSelectSizePreset(presetKey)}
                      className={`px-2.5 py-0.5 rounded-md text-xs leading-tight font-bold transition-all cursor-pointer shrink-0 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2C3A52]/30 ${
                        isSelected
                          ? 'bg-[#2C3A52] text-[#FCFBF8] shadow-2xs border border-[#2C3A52]'
                          : 'bg-[#FCFBF8] text-[#1E2530] border border-[#C5CBD4] hover:bg-[#EFECE6]'
                      }`}
                    >
                      {presetKey}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Fit Silhouette Profile (Slim / Regular / Comfort) */}
          <div className="p-2 bg-[#F6F4EF] rounded-lg border border-[#DCE0E6] space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-1">
              <span className="text-[11px] sm:text-xs font-bold text-[#1E2530] flex items-center gap-1 leading-tight">
                <Shirt className="w-3 h-3 text-[#2C3A52]" />
                {t('Wearing Comfort & Fit:', 'ফিটিং স্বাচ্ছন্দ্য:')}
              </span>
              <span className="text-[11px] text-[#2C3A52] font-semibold leading-tight">
                {fitSilhouette === 'slim' && t('Body Contoured (-0.5" ease)', 'বডি ফিট (-০.৫" লুজ)')}
                {fitSilhouette === 'regular' && t('Standard Tailor Drape (+0" ease)', 'স্ট্যান্ডার্ড ফিট (+০" লুজ)')}
                {fitSilhouette === 'comfort' && t('Relaxed & Breezy (+1" ease)', 'আরামদায়ক ঢিলেঢালা (+১" লুজ)')}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {[
                { id: 'slim', labelEn: 'Slim Fit', labelBn: 'স্লিম ফিট', descEn: 'Sharp cut', descBn: 'বডি-ফিট কাট' },
                { id: 'regular', labelEn: 'Regular', labelBn: 'রেগুলার ফিট', descEn: 'Classic drape', descBn: 'ক্লাসিক ফিট' },
                { id: 'comfort', labelEn: 'Comfort', labelBn: 'আরামদায়ক', descEn: 'Relaxed fit', descBn: 'ঢিলেঢালা ফিট' },
              ].map((fit) => {
                const isSelected = fitSilhouette === fit.id;
                return (
                  <button
                    key={fit.id}
                    type="button"
                    onClick={() => setFitSilhouette(fit.id as 'slim' | 'regular' | 'comfort')}
                    className={`px-1.5 py-1 rounded-md border text-center transition-all cursor-pointer flex flex-col items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2C3A52]/30 ${
                      isSelected
                        ? 'bg-[#2C3A52] text-[#FCFBF8] border-[#2C3A52] shadow-2xs font-bold'
                        : 'bg-[#FCFBF8] text-[#1E2530] border-[#C5CBD4] hover:bg-[#EFECE6]'
                    }`}
                  >
                    <span className="block text-[11px] sm:text-xs font-bold leading-tight">{t(fit.labelEn, fit.labelBn)}</span>
                    <span className={`text-[10px] leading-tight hidden sm:block ${isSelected ? 'text-[#D6DEE8]' : 'text-[#5C6677]'}`}>
                      {t(fit.descEn, fit.descBn)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* PRESET SIZE COMPACT SUMMARY + FOLDABLE FINE-TUNE TOGGLE */}
          {measurementMethod === 'preset_size' && schemaFields.length > 0 && (
            <div className="p-3.5 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6] space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div>
                  <h3 className="text-sm font-bold text-[#1E2530]">
                    {t('Selected Size Summary', 'নির্বাচিত সাইজের মাপের সারসংক্ষেপ')}
                  </h3>
                  <p className="text-xs text-[#434C5E]">
                    {selectedSizePreset
                      ? t(
                          `Size ${selectedSizePreset} · ${schemaFields.length} tailor points ready`,
                          `সাইজ ${selectedSizePreset} · ${fmtNum(schemaFields.length)}টি মাপ প্রস্তুত`
                        )
                      : t('Proportional measurements applied', 'আনুপাতিক মাপ যুক্ত হয়েছে')}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setShowPresetFineTune((prev) => !prev)}
                  className="px-3 py-2 rounded-lg text-xs font-bold border border-[#C5CBD4] bg-[#FCFBF8] hover:bg-[#EFECE6] text-[#2C3A52] flex items-center gap-1.5 cursor-pointer min-h-[38px] whitespace-nowrap"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {showPresetFineTune
                      ? t('Hide Fine-Tune', 'সূক্ষ্ম পরিবর্তন লুকান')
                      : t('Fine-Tune Measurements (Optional)', 'সূক্ষ্ম মাপ পরিবর্তন করুন (ঐচ্ছিক)')}
                  </span>
                  {showPresetFineTune ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {schemaFields.map((field) => {
                  const rawText = getRawInputText(field);
                  const validation = validateMeasurementRawInput(rawText, field, displayUnit);
                  const hasText = rawText.trim().length > 0;
                  return (
                    <div
                      key={field.key}
                      className={`px-2.5 py-2 rounded-lg border flex items-center justify-between gap-1.5 text-xs ${
                        validation.valid
                          ? 'bg-[#FCFBF8] border-[#DCE0E6] text-[#1E2530]'
                          : 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
                      }`}
                    >
                      <span className="text-xs text-[#434C5E] truncate">{t(field.label_en, field.label_bn)}</span>
                      <span className="font-mono tabular-nums font-bold shrink-0">
                        {hasText
                          ? `${fmtNum(rawText)}${displayUnit === 'inch' ? '"' : ` ${unitShort}`}`
                          : t('Missing', 'নেই')}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* DETAILED MEASUREMENT INPUTS & LIVE GUIDE (Always open in Manual mode; foldable in Preset mode) */}
          {showDetailedFields && (
            <div className="space-y-3.5 pt-1">
              {/* Header Bar with Points count and Guide Toggle */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-[#1E2530]">
                    {t(
                      `Garment Measurements (${displayUnit === 'inch' ? 'Inches' : 'CM'})`,
                      `পোশাকের প্রতিটি অংশের মাপ (${displayUnit === 'inch' ? 'ইঞ্চিতে' : 'সেমিতে'})`
                    )}
                  </h3>
                  <p className="text-xs text-[#5C6677]">
                    {t('Tap Guide on any field for step-by-step measuring instructions.', 'যেকোনো মাপের পাশে থাকা "গাইড" বাটনে ট্যাপ করে চিত্রসহ মাপার নিয়ম দেখুন।')}
                  </p>
                </div>

                <div className="flex items-center gap-2.5 self-start sm:self-auto flex-wrap">
                  <button
                    type="button"
                    onClick={() => setShowLiveGuidePanel(!showLiveGuidePanel)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border flex items-center gap-1.5 transition-colors cursor-pointer min-h-[34px] ${
                      showLiveGuidePanel 
                        ? 'bg-[#2C3A52] text-[#FCFBF8] border-[#2C3A52]' 
                        : 'bg-[#EFECE6] text-[#1E2530] border-[#C5CBD4] hover:bg-[#E2DDD4]'
                    }`}
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{showLiveGuidePanel ? t('Hide Live Guide', 'লাইভ গাইড লুকান') : t('Show Live Guide', 'লাইভ গাইড দেখুন')}</span>
                  </button>

                  <span className="text-xs text-[#434C5E] font-mono tabular-nums font-semibold">
                    {fmtNum(schemaFields.length)} {t('points', 'পয়েন্ট')}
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
                      onUnitChange={handleUnitChange}
                      currentValue={getGuideInchValue(activeHoveredGuideField)}
                      onApplyValue={(valInInch) => setInchMeasurement(activeHoveredGuideField, valInInch)}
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

              {/* Interactive Measurement Input Grid */}
              {schemaFields.length === 0 ? (
                <div className="p-6 text-center rounded-xl border border-dashed border-[#C5CBD4] bg-[#F6F4EF] text-xs text-[#434C5E]">
                  {t('No manual measurement points are configured for this garment. You may continue to the next step.', 'এই পোশাকের জন্য আলাদা মাপের ঘর নির্ধারিত নেই। আপনি পরবর্তী ধাপে যেতে পারেন।')}
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-4">
                  {schemaFields.map((field) => {
                    const rawText = getRawInputText(field);
                    const parsedRaw = parseMeasurementInput(rawText);
                    const minDisplay = displayUnit === 'cm' ? inchToCm(field.min) : field.min;
                    const maxDisplay = displayUnit === 'cm' ? inchToCm(field.max) : field.max;
                    const validation = validateMeasurementRawInput(rawText, field, displayUnit);
                    const approxInch =
                      displayUnit === 'cm' && parsedRaw.isValidNumber && parsedRaw.value !== null && parsedRaw.value > 0
                        ? cmToInch(parsedRaw.value, 1)
                        : null;
                    const isGuideFocused = showLiveGuidePanel && activeHoveredGuideField?.key === field.key;
                    const errorId = `measurement-error-${field.key}`;
                    const smallStepLabelNeg =
                      displayUnit === 'cm'
                        ? t('-0.5', '-০.৫')
                        : field.step && field.step !== 0.25
                        ? `-${fmtNum(field.step)}`
                        : t('-¼"', '-¼"');
                    const smallStepLabelPos =
                      displayUnit === 'cm'
                        ? t('+0.5', '+০.৫')
                        : field.step && field.step !== 0.25
                        ? `+${fmtNum(field.step)}`
                        : t('+¼"', '+¼"');

                    return (
                      <div
                        key={field.key}
                        ref={(el) => {
                          fieldCardRefs.current[field.key] = el;
                        }}
                        onMouseEnter={() => {
                          setHoveredField(field);
                          setLastHoveredField(field);
                        }}
                        onMouseLeave={() => {
                          setHoveredField(null);
                        }}
                        onFocus={() => {
                          setFocusedField(field);
                          setLastHoveredField(field);
                        }}
                        className={`p-3.5 sm:p-4 rounded-xl border transition-all duration-150 flex flex-col justify-between gap-3 ${
                          !validation.valid
                            ? 'border-[#DC2626] bg-[#FEF2F2]/70 ring-1 ring-[#DC2626]/20'
                            : isGuideFocused
                            ? 'border-[#2C3A52] ring-1 ring-[#2C3A52]/25 bg-[#E8ECF2]/45'
                            : 'border-[#DCE0E6] bg-[#F6F4EF]/75 hover:bg-[#FCFBF8] hover:border-[#2C3A52]/50'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-start gap-2.5 min-w-0">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setActiveInteractiveModalField(field);
                              }}
                              className="p-1.5 rounded-lg border border-[#C5CBD4] bg-[#FCFBF8] hover:bg-[#EFECE6] transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2C3A52]/30"
                              title={t('Open 3-step measuring guide', 'চিত্রসহ মাপার নির্দেশিকা খুলুন')}
                              aria-label={t(`Open measuring guide for ${field.label_en}`, `${field.label_bn} মাপার গাইড খুলুন`)}
                            >
                              <img
                                src={field.image || `/diagrams/${field.diagram || (field.key.includes('shoulder') ? 'shoulder' : field.key.includes('chest') ? 'chest' : field.key.includes('waist') ? 'waist' : field.key.includes('sleeve') ? 'sleeve' : field.key.includes('neck') ? 'neck' : 'length')}.svg`}
                                alt=""
                                referrerPolicy="no-referrer"
                                className={`w-7 h-7 ${field.image ? 'object-cover rounded' : 'object-contain'}`}
                                onError={(e) => { (e.target as HTMLImageElement).src = '/diagrams/shoulder.svg'; }}
                              />
                            </button>

                            <div className="min-w-0 space-y-0.5">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <label
                                  htmlFor={`measurement-input-${field.key}`}
                                  className="text-sm font-bold text-[#1E2530] leading-snug"
                                >
                                  {t(field.label_en, field.label_bn)}
                                  {field.required !== false && (
                                    <span className="text-[#B91C1C] ml-0.5" aria-hidden="true">*</span>
                                  )}
                                </label>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setActiveInteractiveModalField(field);
                                  }}
                                  className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-md cursor-pointer transition-colors font-semibold bg-[#EFECE6] hover:bg-[#2C3A52] text-[#2C3A52] hover:text-[#FCFBF8] whitespace-nowrap"
                                >
                                  <Eye className="w-3 h-3 shrink-0" />
                                  <span>{t('Guide', 'গাইড')}</span>
                                </button>
                              </div>
                              <p className="text-xs text-[#434C5E] line-clamp-1">
                                {t(field.hint_en || '', field.hint_bn || '')}
                              </p>
                            </div>
                          </div>

                          <div className="text-right shrink-0">
                            <span className="text-xs font-mono tabular-nums text-[#434C5E] font-medium block">
                              {fmtNum(minDisplay)}–{fmtNum(maxDisplay)} {unitShort}
                            </span>
                            {displayUnit === 'cm' && approxInch !== null && (
                              <span className="text-xs text-[#5C6677] font-mono tabular-nums block mt-0.5">
                                ≈ {fmtNum(approxInch.toFixed(1))}"
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Number Control with ± and Fraction Buttons */}
                        <div className="space-y-2 pt-2.5 border-t border-[#DCE0E6]">
                          <div className="flex items-center justify-between gap-1.5 sm:gap-2">
                            <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleStepChange(field, -1, 'large')}
                                className="w-9 h-9 sm:w-10 sm:h-10 rounded-lg bg-[#FCFBF8] border border-[#C5CBD4] hover:bg-[#EFECE6] text-[#1E2530] flex items-center justify-center transition-colors active:scale-95 cursor-pointer"
                                title={displayUnit === 'cm' ? t('-1 cm', '-১ সেমি') : t('-0.5 inch', '-০.৫ ইঞ্চি')}
                                aria-label={displayUnit === 'cm' ? t(`Decrease ${field.label_en} by 1 cm`, `${field.label_bn} ১ সেমি কমান`) : t(`Decrease ${field.label_en} by 0.5 inch`, `${field.label_bn} ০.৫ ইঞ্চি কমান`)}
                              >
                                <Minus className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleStepChange(field, -1, 'small')}
                                className="w-9 h-9 sm:w-10 sm:h-10 rounded-lg bg-[#FCFBF8] border border-[#C5CBD4] hover:bg-[#EFECE6] text-[#1E2530] text-xs font-bold flex items-center justify-center transition-colors active:scale-95 cursor-pointer font-mono tabular-nums"
                                title={displayUnit === 'cm' ? t('-0.5 cm', '-০.৫ সেমি') : t(`-${field.step || 0.25} inch`, `-${fmtNum(field.step || 0.25)} ইঞ্চি`)}
                              >
                                {smallStepLabelNeg}
                              </button>
                            </div>

                            {/* Central Direct Input — preserves exact typed text without clamping */}
                            <div
                              className={`flex items-baseline justify-center gap-1 px-2 sm:px-3 py-1.5 rounded-lg border-2 flex-1 min-w-[92px] sm:min-w-[108px] max-w-[140px] transition-colors ${
                                !validation.valid
                                  ? 'bg-[#FFF5F5] border-[#DC2626] focus-within:border-[#B91C1C]'
                                  : 'bg-[#FCFBF8] border-[#2C3A52]/75 focus-within:border-[#2C3A52]'
                              }`}
                            >
                              <input
                                id={`measurement-input-${field.key}`}
                                ref={(el) => {
                                  fieldInputRefs.current[field.key] = el;
                                }}
                                type="text"
                                inputMode="decimal"
                                autoComplete="off"
                                spellCheck={false}
                                value={rawText}
                                onChange={(e) => handleRawInputChange(field, e.target.value)}
                                aria-invalid={!validation.valid}
                                aria-describedby={!validation.valid ? errorId : undefined}
                                placeholder={`${minDisplay}–${maxDisplay}`}
                                className={`w-14 sm:w-16 text-center font-bold text-base sm:text-lg bg-transparent focus:outline-none font-mono tabular-nums ${
                                  !validation.valid ? 'text-[#991B1B]' : 'text-[#1E2530]'
                                }`}
                              />
                              <span className="text-xs font-bold text-[#2C3A52] shrink-0 whitespace-nowrap">{unitShort}</span>
                            </div>

                            <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleStepChange(field, 1, 'small')}
                                className="w-9 h-9 sm:w-10 sm:h-10 rounded-lg bg-[#FCFBF8] border border-[#C5CBD4] hover:bg-[#EFECE6] text-[#1E2530] text-xs font-bold flex items-center justify-center transition-colors active:scale-95 cursor-pointer font-mono tabular-nums"
                                title={displayUnit === 'cm' ? t('+0.5 cm', '+০.৫ সেমি') : t(`+${field.step || 0.25} inch`, `+${fmtNum(field.step || 0.25)} ইঞ্চি`)}
                              >
                                {smallStepLabelPos}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleStepChange(field, 1, 'large')}
                                className="w-9 h-9 sm:w-10 sm:h-10 rounded-lg bg-[#FCFBF8] border border-[#C5CBD4] hover:bg-[#EFECE6] text-[#1E2530] flex items-center justify-center transition-colors active:scale-95 cursor-pointer"
                                title={displayUnit === 'cm' ? t('+1 cm', '+১ সেমি') : t('+0.5 inch', '+০.৫ ইঞ্চি')}
                                aria-label={displayUnit === 'cm' ? t(`Increase ${field.label_en} by 1 cm`, `${field.label_bn} ১ সেমি বাড়ান`) : t(`Increase ${field.label_en} by 0.5 inch`, `${field.label_bn} ০.৫ ইঞ্চি বাড়ান`)}
                              >
                                <Plus className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                              </button>
                            </div>
                          </div>

                          {/* Clear bilingual error directly under this measurement field */}
                          {!validation.valid && (
                            <div
                              id={errorId}
                              role="alert"
                              className="flex items-start gap-1.5 text-xs font-semibold text-[#B91C1C] bg-[#FEE2E2]/70 border border-[#FECACA] rounded-lg px-2.5 py-1.5"
                            >
                              <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                              <span className="leading-snug">
                                {lang === 'bn'
                                  ? validation.errorBn || 'নির্ধারিত সীমার বাইরে'
                                  : validation.errorEn || 'Out of range'}
                              </span>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Save Profile Button */}
          <div className="pt-3 border-t border-[#DCE0E6] flex items-center justify-between flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setShowSaveProfileModal(true)}
              className="px-4 py-2.5 bg-[#EFECE6] hover:bg-[#E2DDD4] text-[#1E2530] text-xs font-bold rounded-xl border border-[#C5CBD4] flex items-center gap-2 transition-colors cursor-pointer min-h-[40px]"
            >
              <Save className="w-3.5 h-3.5 text-[#2C3A52]" />
              <span>{t('Save these measurements as a named profile', 'এই মাপগুলো ভবিষ্যৎ ব্যবহারের জন্য প্রোফাইলে সেভ করুন')}</span>
            </button>
          </div>
        </div>
      )}

      {/* 2. REFERENCE SAMPLE CLOTHING PANEL */}
      {measurementMethod === 'reference_sample' && (
        <UseMyClothesReference />
      )}

      {/* Interactive Step-by-Step 'How to Measure' Modal (Triggered by Guide button) */}
      {activeInteractiveModalField && (
        <ViewportPortal onClose={() => setActiveInteractiveModalField(null)}>
          <div
            className="fixed inset-0 z-[60] bg-[#1E2530]/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overscroll-contain animate-fadeIn"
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
                  onUnitChange={handleUnitChange}
                  currentValue={getGuideInchValue(activeInteractiveModalField)}
                  onApplyValue={(valInInch) => setInchMeasurement(activeInteractiveModalField, valInInch)}
                  onClose={() => setActiveInteractiveModalField(null)}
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
          backdropClassName="modal-backdrop-dorji"
          panelClassName="bg-[#FCFBF8] border-[#C5CBD4] text-[#1E2530]"
          headerClassName="border-[#DCE0E6] bg-[#EFECE6]"
          footerClassName="border-[#DCE0E6] bg-[#F6F4EF]"
          closeButtonClassName="text-[#434C5E] hover:text-[#1E2530] hover:bg-[#DCE0E6]/60"
          title={<span className="font-serif-title text-[#1E2530]">{t('Save Measurement Profile', 'মাপের প্রোফাইল সেভ করুন')}</span>}
          subtitle={t('Give this profile a name so you can reuse these measurements in 1-tap next time.', 'পরের বার এক ট্যাপে ব্যবহারের জন্য এই মাপটির একটি নাম দিন।')}
          bodyClassName="p-5 sm:p-6 space-y-3 text-xs"
          footer={
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowSaveProfileModal(false)}
                className="px-4 py-2 rounded-xl text-sm font-semibold text-[#1E2530] bg-[#FCFBF8] border border-[#C5CBD4] hover:bg-[#EFECE6] cursor-pointer"
              >
                {t('Cancel', 'বাতিল')}
              </button>
              <button
                type="button"
                onClick={handleSaveProfile}
                className="px-4 py-2 rounded-xl bg-[#2C3A52] hover:bg-[#1F2A3D] text-[#FCFBF8] text-sm font-bold shadow-xs cursor-pointer"
              >
                {t('Save Profile', 'সেভ করুন')}
              </button>
            </div>
          }
        >
          <div>
            <label className="font-bold text-[#1E2530] block mb-1">
              {t('Profile Nickname (e.g. My Festive Fit, Regular Panjabi)', 'প্রোফাইলের নাম (যেমন: আমার উৎসবের মাপ, নিয়মিত পাঞ্জাবি)')}
            </label>
            <input
              ref={profileNameInputRef}
              type="text"
              value={profileNameInput}
              onChange={(e) => setProfileNameInput(e.target.value)}
              placeholder={t('My Comfort Fit Panjabi', 'আমার পছন্দের পাঞ্জাবির মাপ')}
              className="w-full p-2.5 rounded-xl border border-[#C5CBD4] bg-[#FCFBF8] text-sm text-[#1E2530] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/20 focus:border-[#2C3A52]"
            />
          </div>

          <div>
            <label className="font-bold text-[#1E2530] block mb-1">
              {t('Person Name', 'ব্যক্তির নাম')}
            </label>
            <input
              type="text"
              value={personNameInput}
              onChange={(e) => setPersonNameInput(e.target.value)}
              placeholder={t('Tanvir / Nuha / Dad / Mom', 'তানভীর / নুহা / আব্বু / আম্মু')}
              className="w-full p-2.5 rounded-xl border border-[#C5CBD4] bg-[#FCFBF8] text-sm text-[#1E2530] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/20 focus:border-[#2C3A52]"
            />
          </div>
        </ModalShell>
      )}

      {/* Navigation Buttons (Desktop) */}
      <div className="hidden md:flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-[#DCE0E6]">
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
            <span>
              {hasPickupStep
                ? t('Continue to Pickup & Delivery', 'পরবর্তী ধাপ: পিকআপ ও ঠিকানা')
                : t('Continue to Delivery Details', 'পরবর্তী ধাপ: ডেলিভারি ঠিকানা')}
            </span>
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
                className="px-4 py-2.5 rounded-xl border border-[#C5CBD4] bg-[#FCFBF8] hover:bg-[#EFECE6] text-[#1E2530] text-sm font-semibold cursor-pointer"
              >
                {t('Cancel', 'বাতিল')}
              </button>
              <button
                type="button"
                onClick={handleConfirmQuickAddToCart}
                className="flex-1 py-2.5 px-4 rounded-xl bg-[#2C3A52] hover:bg-[#1F2A3D] text-[#FCFBF8] text-sm font-bold flex items-center justify-center gap-2 cursor-pointer shadow-xs"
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
              {wizardEntryOrigin !== 'fabric_catalog' && (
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
                  <p className="text-xs text-[#434C5E] mt-1">
                    {t('Rider picks up your cloth from home at checkout.', 'চেকআউটে পিকআপ স্লট দিলে রাইডার বাসা থেকে কাপড় নেবেন।')}
                  </p>
                </button>
              )}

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
                      fabricCost: Math.round(gaz * selectedShopFabric.pricePerGaz),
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
                <p className="text-xs text-[#434C5E] mt-1">
                  {selectedShopFabric
                    ? `${lang === 'bn' ? selectedShopFabric.nameBn : selectedShopFabric.nameEn} (${fmtNum(fabricDetails.lengthGaz || activeGarment.recommendedFabricGaz)} ${t('Gaz', 'গজ')})`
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
                  alt={t(selectedShopFabric.nameEn, selectedShopFabric.nameBn)}
                  className="w-11 h-11 rounded-lg object-cover border border-[#C5CBD4] shrink-0"
                  referrerPolicy="no-referrer"
                />
                <div className="min-w-0">
                  <p className="font-bold text-[#1E2530] truncate">
                    {lang === 'bn' ? selectedShopFabric.nameBn : selectedShopFabric.nameEn}
                  </p>
                  <p className="text-xs text-[#434C5E] font-mono tabular-nums">
                    {fmtNum(fabricDetails.lengthGaz || activeGarment.recommendedFabricGaz)} {t('Gaz', 'গজ')} × {fmtCurrency(selectedShopFabric.pricePerGaz)}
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
              <span className="text-xs text-[#434C5E]">
                {t('Recommended for sheer fabrics (+৳150)', 'পাতলা কাপড়ের জন্য আরামদায়ক (+৳১৫০)')}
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
              className="w-full px-3 py-2.5 rounded-xl border border-[#C5CBD4] bg-[#FCFBF8] text-sm text-[#1E2530] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/20"
            />
          </div>

          {/* Item Cost Summary */}
          <div className="p-3 rounded-xl bg-[#EFECE6]/70 border border-[#DCE0E6] space-y-1">
            <div className="flex justify-between text-[#434C5E]">
              <span>{t('Stitching & Custom Styling', 'সেলাই ও কাস্টম ডিজাইন')}</span>
              <span className="font-mono tabular-nums font-semibold text-[#1E2530]">
                {fmtCurrency(pricing.basePrice + pricing.customizationTotal)}
              </span>
            </div>
            {fabricDetails.fabricSource === 'shop_fabric' && selectedShopFabric && (
              <div className="flex justify-between text-[#434C5E]">
                <span>{t('Store Fabric', 'স্টোরের কাপড়')}</span>
                <span className="font-mono tabular-nums font-semibold text-[#1E2530]">
                  +{fmtCurrency(Math.round((fabricDetails.lengthGaz || activeGarment.recommendedFabricGaz || 2.5) * selectedShopFabric.pricePerGaz))}
                </span>
              </div>
            )}
            {fabricDetails.needLiningAstra && (
              <div className="flex justify-between text-[#434C5E]">
                <span>{t('Cotton Lining (Astra)', 'এস্টার লাইনিং')}</span>
                <span className="font-mono tabular-nums font-semibold text-[#1E2530]">+{fmtCurrency(150)}</span>
              </div>
            )}
            <div className="flex justify-between pt-1.5 border-t border-[#C5CBD4] font-bold text-[#1E2530] text-sm">
              <span>{t('Item Total', 'আইটেম মোট')}</span>
              <span className="font-mono tabular-nums">
                {fmtCurrency(
                  pricing.basePrice +
                  pricing.customizationTotal +
                  (fabricDetails.fabricSource === 'shop_fabric' && selectedShopFabric
                    ? Math.round((fabricDetails.lengthGaz || activeGarment.recommendedFabricGaz || 2.5) * selectedShopFabric.pricePerGaz)
                    : 0) +
                  (fabricDetails.needLiningAstra ? 150 : 0)
                )}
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
                {fmtCurrency(postAddSummary.totalPrice)}
              </span>
            </div>
            <p className="text-xs text-[#434C5E]">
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
              className="w-full py-3 px-4 rounded-xl bg-[#2C3A52] hover:bg-[#1F2A3D] text-[#FCFBF8] text-sm font-bold flex items-center justify-center gap-2 cursor-pointer shadow-xs"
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
              }}
              className="w-full py-2.5 px-4 rounded-xl bg-[#EFECE6] hover:bg-[#E2DDD4] text-[#1E2530] border border-[#C5CBD4] text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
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
              className="w-full py-2.5 px-4 rounded-xl bg-[#FCFBF8] hover:bg-[#F6F4EF] text-[#1E2530] border border-[#DCE0E6] text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
            >
              <Shirt className="w-4 h-4 text-[#2C3A52]" />
              <span>{t('Browse Ready-Made Clothes', 'রেডিমেড পোশাক দেখুন')}</span>
            </button>
          </div>
        </ModalShell>
      )}
    </div>
  );
};
