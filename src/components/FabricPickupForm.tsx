import React, { useState, useMemo, useEffect, useRef } from 'react';
import { useTailor } from '../context/TailorContext';
import { useAuth } from '../context/AuthContext';
import { customerApi } from '../services/api';
import { 
  BANGLADESH_DIVISIONS, 
  BANGLADESH_64_DISTRICTS, 
  getThanasForDistrict, 
  getDeliveryChargeForDistrict 
} from '../data/bangladeshGeo';
import { 
  OXYGEN_CHATTOGRAM_ZONES, 
  validatePickupEligibility, 
  DEFAULT_SHOP_LAT,
  DEFAULT_SHOP_LNG,
  DEFAULT_SERVICE_RADIUS_KM,
  evaluateStoreFreeZone,
  evaluateAdminServiceArea,
  resolveConfiguredFreePickupZones,
  findMatchingFreePickupZone,
  findMatchingConfiguredZone,
  resolveDeliveryPricing
} from '../utils/geoDistance';
import {
  buildDeliveryPolicyText,
  getDeliveryTierLabel,
  resolveEffectiveDeliveryConfig,
} from '../config/deliveryFees';
import { MobileBottomActionBar } from './MobileBottomActionBar';
import { StoreFreeZoneMap, StoreFreeZoneSelection, MapFocusTarget } from './maps/StoreFreeZoneMap';
import {
  getCoordinatesForBangladeshSelection,
  matchBangladeshDistrictByName,
  matchThanaInDistrict,
  resolveBangladeshLocationFromPin,
  validateDistrictAndThana,
  formatDistrictThanaLabel,
} from '../utils/bangladeshGeoResolver';
import { PickupAddressSchema, MinimalLocationSchema, formatZodErrors, formatBDPhoneInput, normalizeBDPhone } from '../utils/validation';
import { formatBDT, toBengaliNumerals } from '../utils/currency';
import {
  evaluateAreaServiceability,
  isDistrictDisabled,
  isThanaDisabled,
} from '../utils/areaAvailability';
import { AreaUnavailableBanner } from './common/AreaUnavailableBanner';
import { toast } from 'sonner';
import { 
  Truck, 
  ArrowLeft, 
  ArrowRight, 
  Layers, 
  Scissors, 
  Check, 
  CheckCircle2,
  Store, 
  Home, 
  MapPin, 
  Phone, 
  User,
  Calendar,
  Clock,
  AlertTriangle,
  X,
  Camera,
  Upload,
  Bookmark,
  ChevronDown,
  ChevronUp,
  FileText
} from 'lucide-react';

function getLocalDateISO(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export const FabricPickupForm: React.FC = () => {
  const { 
    lang,
    t, 
    activeGarment, 
    shopSettings,
    fabricDetails, 
    updateFabricDetails, 
    selectedShopFabric,
    openFabricCatalogForOrder,
    pickupAddress, 
    updatePickupAddress, 
    deliverySameAsPickup,
    setDeliverySameAsPickup,
    deliveryAddress,
    updateDeliveryAddress,
    measurementMethod,
    referenceClothDetails,
    updateReferenceClothDetails,
    registerStepValidator,
    wizardEntryOrigin,
    setActiveStep, 
    calculatePricing 
  } = useTailor();

  const fmtMoney = (amount: number) => formatBDT(amount, { useBanglaNumerals: lang === 'bn' });
  const fmtNum = (val: string | number) => (lang === 'bn' ? toBengaliNumerals(val) : String(val));
  const todayISO = getLocalDateISO(0);
  const tomorrowISO = getLocalDateISO(1);
  const dayAfterISO = getLocalDateISO(2);

  const { user } = useAuth();
  const [savedAddresses, setSavedAddresses] = useState<Array<{
    id: string;
    label: string;
    district?: string;
    thana?: string;
    area?: string;
    street?: string;
    landmark?: string;
    is_default?: boolean;
  }>>([]);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [showOwnFabricPinError, setShowOwnFabricPinError] = useState(false);
  const [showDeliveryPinError, setShowDeliveryPinError] = useState(false);
  const [pickupMapFocusTarget, setPickupMapFocusTarget] = useState<MapFocusTarget | null>(null);
  const [deliveryMapFocusTarget, setDeliveryMapFocusTarget] = useState<MapFocusTarget | null>(null);
  const [pickupLocationSource, setPickupLocationSource] = useState<'none' | 'pin' | 'manual'>(() => {
    if (
      typeof pickupAddress.customerLat === 'number' &&
      Number.isFinite(pickupAddress.customerLat) &&
      typeof pickupAddress.customerLng === 'number' &&
      Number.isFinite(pickupAddress.customerLng)
    ) {
      return 'pin';
    }
    return pickupAddress.thana?.trim() ? 'manual' : 'none';
  });
  const [deliveryLocationSource, setDeliveryLocationSource] = useState<'none' | 'pin' | 'manual'>(() => {
    if (
      typeof deliveryAddress.customerLat === 'number' &&
      Number.isFinite(deliveryAddress.customerLat) &&
      typeof deliveryAddress.customerLng === 'number' &&
      Number.isFinite(deliveryAddress.customerLng)
    ) {
      return 'pin';
    }
    return deliveryAddress.thana?.trim() ? 'manual' : 'none';
  });

  const authUserId = user?.id || '';
  const authUserRole = user?.role || '';

  useEffect(() => {
    if (!authUserId || authUserRole !== 'customer') {
      setSavedAddresses([]);
      return;
    }
    let cancelled = false;
    customerApi
      .getAddresses()
      .then((res) => {
        if (!cancelled && Array.isArray(res?.addresses)) {
          setSavedAddresses(res.addresses);
        }
      })
      .catch(() => {
        if (!cancelled) setSavedAddresses([]);
      });
    return () => {
      cancelled = true;
    };
  }, [authUserId, authUserRole]);

  const validateStepRef = useRef<() => boolean>(() => true);
  useEffect(() => {
    registerStepValidator('pickup_details', () => validateStepRef.current());
    return () => registerStepValidator('pickup_details', null);
  }, [registerStepValidator]);

  // Filter districts by selected division
  const availableDistricts = useMemo(() => {
    const div = (pickupAddress.division || 'Chattogram').toLowerCase();
    const filtered = BANGLADESH_64_DISTRICTS.filter(d => d.divisionEn.toLowerCase() === div);
    return filtered.length > 0 ? filtered : BANGLADESH_64_DISTRICTS.filter(d => d.divisionEn === 'Chattogram');
  }, [pickupAddress.division]);

  // Current district object
  const currentDistrict = useMemo(() => {
    return BANGLADESH_64_DISTRICTS.find(d => d.id === pickupAddress.district) || availableDistricts[0] || BANGLADESH_64_DISTRICTS[0];
  }, [pickupAddress.district, availableDistricts]);

  // Available thanas for current pickup district
  const availableThanas = useMemo(() => {
    return getThanasForDistrict(currentDistrict.id);
  }, [currentDistrict]);

  // Separate Delivery geo selectors (used when deliverySameAsPickup is unchecked)
  const deliveryAvailableDistricts = useMemo(() => {
    const div = (deliveryAddress.division || 'Chattogram').toLowerCase();
    const filtered = BANGLADESH_64_DISTRICTS.filter(d => d.divisionEn.toLowerCase() === div);
    return filtered.length > 0 ? filtered : BANGLADESH_64_DISTRICTS.filter(d => d.divisionEn === 'Chattogram');
  }, [deliveryAddress.division]);

  const deliveryCurrentDistrict = useMemo(() => {
    return BANGLADESH_64_DISTRICTS.find(d => d.id === deliveryAddress.district) || deliveryAvailableDistricts[0] || BANGLADESH_64_DISTRICTS[0];
  }, [deliveryAddress.district, deliveryAvailableDistricts]);

  const deliveryAvailableThanas = useMemo(() => {
    return getThanasForDistrict(deliveryCurrentDistrict.id);
  }, [deliveryCurrentDistrict]);

  const isStartedFromFabrics = wizardEntryOrigin === 'fabric_catalog';
  const isOwnFabric = !isStartedFromFabrics && fabricDetails.fabricSource === 'customer_provided';

  const isSampleRunnerActive =
    measurementMethod === 'reference_sample' &&
    referenceClothDetails.pickupMode !== 'photo_only' &&
    !referenceClothDetails.usePhotoAndDimensionsOnly;

  const needsPickup = isOwnFabric || isSampleRunnerActive;
  const isSeparateDelivery = needsPickup && !deliverySameAsPickup;
  const isSampleDefaultDelivery = isSampleRunnerActive && deliverySameAsPickup;

  const matchedFreeZone = useMemo(
    () =>
      findMatchingFreePickupZone(shopSettings?.freePickupZones, {
        freePickupZoneId: pickupAddress.freePickupZoneId,
        selectedPickupZoneId: isSampleRunnerActive ? referenceClothDetails.selectedPickupZoneId : undefined,
        oxygenZoneId: pickupAddress.oxygenZoneId,
        district: pickupAddress.district,
        thana: pickupAddress.thana,
        area: pickupAddress.area,
      }),
    [shopSettings?.freePickupZones, pickupAddress, isSampleRunnerActive, referenceClothDetails.selectedPickupZoneId]
  );

  const effectiveDeliveryAddr = isSeparateDelivery ? deliveryAddress : pickupAddress;

  const pickupAreaAvailability = useMemo(
    () =>
      evaluateAreaServiceability(
        {
          district: pickupAddress.district || currentDistrict.id,
          thana: pickupAddress.thana,
          area: pickupAddress.area,
          localZoneId: pickupAddress.freePickupZoneId || pickupAddress.oxygenZoneId,
          lat: pickupAddress.customerLat,
          lng: pickupAddress.customerLng,
        },
        shopSettings
      ),
    [pickupAddress, currentDistrict.id, shopSettings]
  );

  const deliveryAreaAvailability = useMemo(
    () =>
      isSeparateDelivery
        ? evaluateAreaServiceability(
            {
              district: deliveryAddress.district || deliveryCurrentDistrict.id,
              thana: deliveryAddress.thana,
              area: deliveryAddress.area,
              localZoneId: deliveryAddress.freePickupZoneId || deliveryAddress.oxygenZoneId,
              lat: deliveryAddress.customerLat,
              lng: deliveryAddress.customerLng,
            },
            shopSettings
          )
        : pickupAreaAvailability,
    [isSeparateDelivery, deliveryAddress, deliveryCurrentDistrict.id, shopSettings, pickupAreaAvailability]
  );

  const isFormAreaBlocked = !pickupAreaAvailability.allowed || !deliveryAreaAvailability.allowed;
  const blockedFormAreaResult = !pickupAreaAvailability.allowed
    ? pickupAreaAvailability
    : deliveryAreaAvailability;

  const matchedConfiguredZone = useMemo(
    () =>
      findMatchingConfiguredZone(shopSettings?.freePickupZones, {
        freePickupZoneId: effectiveDeliveryAddr.freePickupZoneId,
        selectedPickupZoneId: isSampleDefaultDelivery ? referenceClothDetails.selectedPickupZoneId : undefined,
        oxygenZoneId: effectiveDeliveryAddr.oxygenZoneId,
        district: effectiveDeliveryAddr.district,
        thana: effectiveDeliveryAddr.thana,
        area: effectiveDeliveryAddr.area,
      }),
    [shopSettings?.freePickupZones, effectiveDeliveryAddr, isSampleDefaultDelivery, referenceClothDetails.selectedPickupZoneId]
  );

  const shopLat =
    typeof shopSettings?.shopLat === 'number' && Number.isFinite(shopSettings.shopLat)
      ? shopSettings.shopLat
      : DEFAULT_SHOP_LAT;
  const shopLng =
    typeof shopSettings?.shopLng === 'number' && Number.isFinite(shopSettings.shopLng)
      ? shopSettings.shopLng
      : DEFAULT_SHOP_LNG;
  const storeRadiusKm =
    typeof shopSettings?.pickupServiceRadiusKm === 'number' && shopSettings.pickupServiceRadiusKm > 0
      ? shopSettings.pickupServiceRadiusKm
      : DEFAULT_SERVICE_RADIUS_KM;

  const enabledAdminZones = useMemo(
    () =>
      resolveConfiguredFreePickupZones(shopSettings?.freePickupZones).filter(
        (z) => z.enabled !== false
      ),
    [shopSettings?.freePickupZones]
  );

  const pickupMapEval = useMemo(
    () =>
      evaluateAdminServiceArea(
        pickupAddress.customerLat,
        pickupAddress.customerLng,
        shopLat,
        shopLng,
        storeRadiusKm,
        enabledAdminZones
      ),
    [pickupAddress.customerLat, pickupAddress.customerLng, shopLat, shopLng, storeRadiusKm, enabledAdminZones]
  );

  const separateDeliveryMapEval = useMemo(
    () =>
      evaluateAdminServiceArea(
        deliveryAddress.customerLat,
        deliveryAddress.customerLng,
        shopLat,
        shopLng,
        storeRadiusKm,
        enabledAdminZones
      ),
    [deliveryAddress.customerLat, deliveryAddress.customerLng, shopLat, shopLng, storeRadiusKm, enabledAdminZones]
  );

  const [pickupDetailsUnlockedBySaved, setPickupDetailsUnlockedBySaved] = useState(false);
  const [pickupFormUnlocked, setPickupFormUnlocked] = useState(
    () => Boolean(pickupAddress.fullName?.trim() || pickupAddress.streetAddress?.trim())
  );
  const [isPhotoSectionOpen, setIsPhotoSectionOpen] = useState(
    () => Boolean((fabricDetails.fabricPhotos && fabricDetails.fabricPhotos.length > 0) || fabricDetails.fabricPhotoUrl)
  );
  const [isNotesSectionOpen, setIsNotesSectionOpen] = useState(
    () => Boolean(fabricDetails.specialInstructions?.trim())
  );
  const partADetailsRef = useRef<HTMLDivElement | null>(null);
  const partANameInputRef = useRef<HTMLInputElement | null>(null);
  const partAStreetInputRef = useRef<HTMLInputElement | null>(null);
  const partBDetailsRef = useRef<HTMLDivElement | null>(null);
  const partBNameInputRef = useRef<HTMLInputElement | null>(null);
  const partBStreetInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (pickupMapEval.hasCoordinates && pickupMapEval.isInsideFreeZone) {
      setPickupFormUnlocked(true);
    }
  }, [pickupMapEval.hasCoordinates, pickupMapEval.isInsideFreeZone]);

  // Direct address entry for nationwide delivery (no pickup needed);
  // for pickup orders, once unlocked via map pin, saved address, or Oxygen zone, never vanish on dropdown edits.
  const showPartADetails = needsPickup
    ? (pickupMapEval.hasCoordinates && pickupMapEval.isInsideFreeZone) ||
      Boolean(matchedFreeZone) ||
      pickupDetailsUnlockedBySaved ||
      pickupFormUnlocked
    : true;

  // Separate delivery anywhere in Bangladesh is always directly editable (map pin is optional)
  const showPartBDetails = true;

  const focusRevealedDetails = (
    sectionEl: HTMLDivElement | null,
    nameEl: HTMLInputElement | null,
    streetEl: HTMLInputElement | null,
    hasName: boolean
  ) => {
    window.setTimeout(() => {
      sectionEl?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      const targetInput = hasName ? streetEl : nameEl;
      targetInput?.focus({ preventScroll: true });
    }, 100);
  };

  const effectiveDeliveryMapEval = isSeparateDelivery ? separateDeliveryMapEval : pickupMapEval;
  const effectiveDeliveryDistrict = isSeparateDelivery ? deliveryCurrentDistrict : currentDistrict;

  const pickupEligibility = useMemo(() => {
    if (pickupMapEval.hasCoordinates && typeof pickupMapEval.distanceKm === 'number') {
      if (pickupMapEval.isInsideFreeZone) {
        return {
          eligible: true,
          distanceKm: pickupMapEval.distanceKm,
          maxRadiusKm: pickupMapEval.radiusKm,
          zoneNameEn: pickupAddress.area || 'Store Free Zone',
          zoneNameBn: pickupAddress.area || 'স্টোর ফ্রি জোন',
          reasonEn: `Pinned location is ${pickupMapEval.distanceKm.toFixed(2)} km from our store — inside the ${pickupMapEval.radiusKm.toFixed(1)} km Pickup circle.`,
          reasonBn: `পিন করা অবস্থান আমাদের স্টোর থেকে ${toBengaliNumerals(pickupMapEval.distanceKm.toFixed(2))} কি.মি. দূরে — ${toBengaliNumerals(pickupMapEval.radiusKm.toFixed(1))} কি.মি. পিকআপ জোনের ভেতরে।`,
        };
      }
      return {
        eligible: false,
        distanceKm: pickupMapEval.distanceKm,
        maxRadiusKm: pickupMapEval.radiusKm,
        zoneNameEn: pickupAddress.area,
        zoneNameBn: pickupAddress.area,
        reasonEn: `Pinned pickup location is ${pickupMapEval.distanceKm.toFixed(2)} km from our store, outside the ${pickupMapEval.radiusKm.toFixed(1)} km pickup circle. Choose Website Fabric + Tailoring for courier delivery.`,
        reasonBn: `পিন করা পিকআপ অবস্থান আমাদের স্টোর থেকে ${toBengaliNumerals(pickupMapEval.distanceKm.toFixed(2))} কি.মি. দূরে, যা ${toBengaliNumerals(pickupMapEval.radiusKm.toFixed(1))} কি.মি. পিকআপ জোনের বাইরে। কুরিয়ার ডেলিভারির জন্য ওয়েবসাইটের কাপড় + সেলাই বেছে নিন।`,
      };
    }
    if (matchedFreeZone) {
      return {
        eligible: true,
        distanceKm: matchedFreeZone.approxDistanceKm ?? pickupAddress.distanceFromShopKm ?? 0.5,
        maxRadiusKm: storeRadiusKm,
        zoneNameEn: matchedFreeZone.nameEn,
        zoneNameBn: matchedFreeZone.nameBn,
        reasonEn: `${matchedFreeZone.nameEn} is an active Pickup area.`,
        reasonBn: `${matchedFreeZone.nameBn} একটি নির্ধারিত পিকআপ এলাকা।`,
      };
    }
    return validatePickupEligibility({
      division: pickupAddress.division,
      district: pickupAddress.district,
      thana: pickupAddress.thana,
      area: pickupAddress.area,
      streetAddress: pickupAddress.streetAddress,
      customerLat: pickupAddress.customerLat,
      customerLng: pickupAddress.customerLng,
      zoneId: pickupAddress.freePickupZoneId || pickupAddress.oxygenZoneId,
      shopLat,
      shopLng,
      maxRadiusKm: storeRadiusKm,
      configuredZones: enabledAdminZones,
    });
  }, [pickupMapEval, matchedFreeZone, pickupAddress, shopLat, shopLng, storeRadiusKm, enabledAdminZones]);

  const currentPricing = calculatePricing();
  const tailorOrderType = isOwnFabric
    ? 'tailoring_own_fabric'
    : isSampleRunnerActive
    ? 'tailoring_sample_pickup'
    : 'tailoring_shop_fabric';
  const deliveryPricing = useMemo(
    () =>
      resolveDeliveryPricing({
        district: effectiveDeliveryAddr.district || effectiveDeliveryDistrict.id,
        thana: effectiveDeliveryAddr.thana,
        area: effectiveDeliveryAddr.area,
        freePickupZoneId: effectiveDeliveryAddr.freePickupZoneId,
        selectedPickupZoneId: isSampleDefaultDelivery
          ? referenceClothDetails.selectedPickupZoneId
          : undefined,
        oxygenZoneId: effectiveDeliveryAddr.oxygenZoneId,
        customerLat: effectiveDeliveryAddr.customerLat,
        customerLng: effectiveDeliveryAddr.customerLng,
        orderSubtotal:
          currentPricing.basePrice +
          currentPricing.customizationTotal +
          currentPricing.fabricCost +
          currentPricing.liningFee,
        orderType: tailorOrderType,
        needsTailoringPickup: needsPickup,
        settings: shopSettings,
      }),
    [
      effectiveDeliveryAddr,
      effectiveDeliveryDistrict.id,
      isSampleDefaultDelivery,
      referenceClothDetails.selectedPickupZoneId,
      currentPricing.basePrice,
      currentPricing.customizationTotal,
      currentPricing.fabricCost,
      currentPricing.liningFee,
      tailorOrderType,
      needsPickup,
      shopSettings,
    ]
  );
  const deliveryPolicySummaryText = useMemo(
    () =>
      buildDeliveryPolicyText(lang, resolveEffectiveDeliveryConfig(shopSettings), {
        radiusKm: storeRadiusKm,
      }),
    [lang, shopSettings, storeRadiusKm]
  );
  const configuredLocalFee = deliveryPricing.localFee;
  const deliveryCharge = currentPricing?.doorstepPickupFee ?? deliveryPricing.fee;

  const syncSamplePickupAddress = (patch: Partial<typeof pickupAddress>) => {
    if (!isSampleRunnerActive) return;
    const merged = { ...pickupAddress, ...patch };
    updateReferenceClothDetails({
      selectedPickupZoneId: merged.freePickupZoneId,
      samplePickupAddress: {
        fullName: merged.fullName || '',
        phone: merged.phone || '',
        division: merged.division || 'Chattogram',
        district: merged.district || 'chattogram',
        thana: merged.thana || '',
        area: merged.area || '',
        freePickupZoneId: merged.freePickupZoneId,
        streetAddress: merged.streetAddress || '',
        apartmentFloor: merged.apartmentFloor || '',
        pickupDate: merged.pickupDate || tomorrowISO,
        pickupSlot: merged.pickupSlot || 'morning',
        customerLat: merged.customerLat,
        customerLng: merged.customerLng,
        distanceFromShopKm: merged.distanceFromShopKm,
      },
    });
  };

  const handlePickupDateChange = (newDate: string) => {
    updatePickupAddress({ pickupDate: newDate });
    syncSamplePickupAddress({ pickupDate: newDate });
    if (newDate && newDate < todayISO) {
      setFieldErrors((prev) => ({
        ...prev,
        pickupDate: t(
          'Pickup date cannot be in the past. Please choose today or a future date.',
          'অতীতের তারিখ নির্বাচন করা যাবে না। অনুগ্রহ করে আজ বা পরবর্তী কোনো তারিখ বেছে নিন।'
        ),
      }));
    } else if (fieldErrors.pickupDate) {
      setFieldErrors((prev) => ({ ...prev, pickupDate: '' }));
    }
  };

  const handlePickupSlotChange = (newSlot: 'morning' | 'afternoon' | 'evening') => {
    updatePickupAddress({ pickupSlot: newSlot });
    syncSamplePickupAddress({ pickupSlot: newSlot });
  };

  const applySavedAddress = (
    addr: {
      id: string;
      label: string;
      district?: string;
      thana?: string;
      area?: string;
      street?: string;
      landmark?: string;
      lat?: number;
      lng?: number;
      formatted_address?: string;
      pin_quality?: 'verified' | 'approximate' | 'needs_review';
    },
    target: 'pickup' | 'delivery'
  ) => {
    const matchedDistrict =
      matchBangladeshDistrictByName(addr.district) ||
      BANGLADESH_64_DISTRICTS.find((d) => d.id === 'chattogram') ||
      BANGLADESH_64_DISTRICTS[0];

    const thanas = getThanasForDistrict(matchedDistrict.id);
    const rawThana = (addr.thana || '').trim().toLowerCase();
    const matchedThana =
      matchThanaInDistrict(matchedDistrict, [addr.thana || '', addr.area || ''].filter(Boolean)) ||
      thanas[0];

    const rawArea = (addr.area || '').trim();
    const matchedOxygen =
      matchedDistrict.id === 'chattogram'
        ? OXYGEN_CHATTOGRAM_ZONES.find((z) => {
            const haystack = `${rawArea} ${addr.street || ''} ${rawThana}`.toLowerCase();
            return (
              (rawArea.length > 0 && z.nameEn.toLowerCase().includes(rawArea.toLowerCase())) ||
              (rawArea.length >= 3 && haystack.includes(z.nameEn.split(' ')[0].toLowerCase()))
            );
          })
        : undefined;

    const matchedFree = findMatchingFreePickupZone(shopSettings?.freePickupZones, {
      oxygenZoneId: matchedOxygen?.id,
      district: matchedDistrict.id,
      thana: matchedThana?.id || addr.thana || '',
      area: rawArea || matchedThana?.nameEn || '',
    });

    const currentTarget = target === 'pickup' ? pickupAddress : deliveryAddress;
    const savedDistance =
      matchedFree?.approxDistanceKm ??
      matchedOxygen?.approxDistanceKm ??
      (matchedDistrict.id === 'chattogram' ? 8.0 : 180.0);

    const fallbackGeoCoords = getCoordinatesForBangladeshSelection({
      division: matchedDistrict.divisionEn,
      district: matchedDistrict.id,
      thana: matchedThana?.id,
      freePickupZoneId: matchedFree?.id,
      configuredZones: enabledAdminZones,
    });
    const hasSavedCoords =
      typeof addr.lat === 'number' &&
      Number.isFinite(addr.lat) &&
      typeof addr.lng === 'number' &&
      Number.isFinite(addr.lng);
    const resolvedSavedLat = hasSavedCoords ? (addr.lat as number) : undefined;
    const resolvedSavedLng = hasSavedCoords ? (addr.lng as number) : undefined;
    const focusLat = resolvedSavedLat ?? matchedFree?.lat ?? matchedOxygen?.lat ?? fallbackGeoCoords?.lat;
    const focusLng = resolvedSavedLng ?? matchedFree?.lng ?? matchedOxygen?.lng ?? fallbackGeoCoords?.lng;
    const savedPlaceLabel =
      hasSavedCoords
        ? addr.formatted_address || [rawArea || matchedThana?.nameEn, matchedDistrict.nameEn].filter(Boolean).join(', ')
        : undefined;
    const resolvedSavedThana = matchedThana?.id || addr.thana || '';

    const patch: Partial<typeof pickupAddress> = {
      fullName: currentTarget.fullName?.trim() ? currentTarget.fullName : user?.name || currentTarget.fullName,
      phone: currentTarget.phone?.trim()
        ? currentTarget.phone
        : user?.phone
        ? normalizeBDPhone(user.phone)
        : currentTarget.phone,
      division: matchedDistrict.divisionEn,
      district: matchedDistrict.id,
      thana: resolvedSavedThana,
      area: rawArea || matchedThana?.nameEn || '',
      streetAddress: addr.street || '',
      apartmentFloor: addr.landmark || '',
      oxygenZoneId: matchedOxygen?.id,
      freePickupZoneId: matchedFree?.id,
      customerLat: resolvedSavedLat,
      customerLng: resolvedSavedLng,
      distanceFromShopKm: savedDistance,
      formattedAddress: savedPlaceLabel,
      pinQuality: hasSavedCoords ? addr.pin_quality || 'verified' : undefined,
      pinWarningNote: undefined,
      mapFallbackAccepted: false,
      routeSummary: undefined,
    };

    if (target === 'pickup') {
      updatePickupAddress(patch);
      syncSamplePickupAddress(patch);
      setPickupLocationSource(hasSavedCoords ? 'pin' : resolvedSavedThana ? 'manual' : 'none');
      setPickupDetailsUnlockedBySaved(true);
      setPickupFormUnlocked(true);
      setShowOwnFabricPinError(false);
      if (typeof focusLat === 'number' && typeof focusLng === 'number') {
        setPickupMapFocusTarget((prev) => ({
          lat: focusLat,
          lng: focusLng,
          zoom: 15,
          seq: (prev?.seq || 0) + 1,
        }));
      }
      setFieldErrors((prev) => ({
        ...prev,
        fullName: '',
        phone: '',
        division: '',
        district: '',
        thana: '',
        area: '',
        streetAddress: '',
      }));
      toast.success(
        t(`Filled from saved "${addr.label}" address.`, `সংরক্ষিত "${addr.label}" ঠিকানা যুক্ত হয়েছে।`)
      );
      window.setTimeout(() => {
        partADetailsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }, 140);
    } else {
      updateDeliveryAddress(patch);
      setDeliveryLocationSource(hasSavedCoords ? 'pin' : resolvedSavedThana ? 'manual' : 'none');
      setShowDeliveryPinError(false);
      if (typeof focusLat === 'number' && typeof focusLng === 'number') {
        setDeliveryMapFocusTarget((prev) => ({
          lat: focusLat,
          lng: focusLng,
          zoom: 15,
          seq: (prev?.seq || 0) + 1,
        }));
      }
      setFieldErrors((prev) => ({
        ...prev,
        delivery_fullName: '',
        delivery_phone: '',
        delivery_division: '',
        delivery_district: '',
        delivery_thana: '',
        delivery_area: '',
        delivery_streetAddress: '',
      }));
      toast.success(
        t(`Delivery filled from saved "${addr.label}" address.`, `ডেলিভারিতে সংরক্ষিত "${addr.label}" ঠিকানা যুক্ত হয়েছে।`)
      );
      window.setTimeout(() => {
        partBDetailsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }, 140);
    }
  };

  const focusPickupMapOnSelection = (params: {
    division?: string;
    district?: string;
    thana?: string;
    freePickupZoneId?: string;
  }) => {
    const coords = getCoordinatesForBangladeshSelection({
      ...params,
      configuredZones: enabledAdminZones,
    });
    if (coords) {
      setPickupMapFocusTarget((prev) => ({
        lat: coords.lat,
        lng: coords.lng,
        zoom: coords.zoom,
        seq: (prev?.seq || 0) + 1,
      }));
    }
  };

  const focusDeliveryMapOnSelection = (params: {
    division?: string;
    district?: string;
    thana?: string;
    freePickupZoneId?: string;
  }) => {
    const coords = getCoordinatesForBangladeshSelection({
      ...params,
      configuredZones: enabledAdminZones,
    });
    if (coords) {
      setDeliveryMapFocusTarget((prev) => ({
        lat: coords.lat,
        lng: coords.lng,
        zoom: coords.zoom,
        seq: (prev?.seq || 0) + 1,
      }));
    }
  };

  const handleDivisionChange = (newDiv: string) => {
    const districtsInDiv = BANGLADESH_64_DISTRICTS.filter(
      (d) => d.divisionEn.toLowerCase() === newDiv.toLowerCase()
    );
    const firstDistrict = districtsInDiv[0] || BANGLADESH_64_DISTRICTS[0];

    const patch: Partial<typeof pickupAddress> = {
      division: newDiv,
      district: firstDistrict.id,
      thana: '',
      area: '',
      freePickupZoneId: undefined,
      oxygenZoneId: undefined,
      customerLat: undefined,
      customerLng: undefined,
      formattedAddress: undefined,
      pinQuality: undefined,
      pinWarningNote: undefined,
      mapFallbackAccepted: false,
      routeSummary: undefined,
      distanceFromShopKm: undefined,
    };
    updatePickupAddress(patch);
    syncSamplePickupAddress(patch);
    setPickupLocationSource('none');
    setShowOwnFabricPinError(false);
    focusPickupMapOnSelection({
      division: newDiv,
      district: firstDistrict.id,
    });
    if (fieldErrors.division || fieldErrors.district || fieldErrors.thana) {
      setFieldErrors((prev) => ({ ...prev, division: '', district: '', thana: '' }));
    }
  };

  const handleDistrictChange = (newDistrictId: string) => {
    const patch: Partial<typeof pickupAddress> = {
      district: newDistrictId,
      thana: '',
      area: '',
      freePickupZoneId: undefined,
      oxygenZoneId: undefined,
      customerLat: undefined,
      customerLng: undefined,
      formattedAddress: undefined,
      pinQuality: undefined,
      pinWarningNote: undefined,
      mapFallbackAccepted: false,
      routeSummary: undefined,
      distanceFromShopKm: undefined,
    };
    updatePickupAddress(patch);
    syncSamplePickupAddress(patch);
    setPickupLocationSource('none');
    setShowOwnFabricPinError(false);
    focusPickupMapOnSelection({
      division: pickupAddress.division,
      district: newDistrictId,
    });
    if (fieldErrors.district || fieldErrors.thana) {
      setFieldErrors((prev) => ({ ...prev, district: '', thana: '' }));
    }
  };

  const handleThanaChange = (newThanaId: string) => {
    if (!newThanaId) {
      const emptyPatch: Partial<typeof pickupAddress> = {
        thana: '',
        area: '',
        freePickupZoneId: undefined,
        oxygenZoneId: undefined,
        customerLat: undefined,
        customerLng: undefined,
        formattedAddress: undefined,
        pinQuality: undefined,
        pinWarningNote: undefined,
        mapFallbackAccepted: false,
        routeSummary: undefined,
        distanceFromShopKm: undefined,
      };
      updatePickupAddress(emptyPatch);
      syncSamplePickupAddress(emptyPatch);
      setPickupLocationSource('none');
      return;
    }

    const thanaObj = availableThanas.find((th) => th.id === newThanaId);
    const matched = findMatchingConfiguredZone(shopSettings?.freePickupZones, {
      district: currentDistrict.id,
      thana: newThanaId,
      area: thanaObj ? thanaObj.nameEn : newThanaId,
    });

    const nextZoneId =
      matched?.id ?? (currentDistrict.id === 'chattogram' ? '__outside_local__' : undefined);

    const patch: Partial<typeof pickupAddress> = {
      thana: newThanaId,
      area: thanaObj ? thanaObj.nameEn : newThanaId,
      freePickupZoneId: nextZoneId,
      oxygenZoneId: matched?.id,
      customerLat: undefined,
      customerLng: undefined,
      formattedAddress: undefined,
      pinQuality: undefined,
      pinWarningNote: undefined,
      mapFallbackAccepted: false,
      routeSummary: undefined,
      distanceFromShopKm:
        matched?.approxDistanceKm ?? (currentDistrict.id === 'chattogram' ? 8.0 : 180.0),
    };
    updatePickupAddress(patch);
    syncSamplePickupAddress(patch);
    setPickupLocationSource('manual');
    setShowOwnFabricPinError(false);
    focusPickupMapOnSelection({
      division: currentDistrict.divisionEn,
      district: currentDistrict.id,
      thana: newThanaId,
      freePickupZoneId: matched?.id,
    });
    if (fieldErrors.thana) {
      setFieldErrors((prev) => ({ ...prev, thana: '' }));
    }
  };

  // Stitch-Only (Own Fabric) editable District & Thana handlers — changing District always clears pin & thana
  const handleStitchPickupDistrictChange = (newDistrictId: string) => {
    const distObj =
      BANGLADESH_64_DISTRICTS.find((d) => d.id === newDistrictId) || BANGLADESH_64_DISTRICTS[0];
    const patch: Partial<typeof pickupAddress> = {
      division: distObj.divisionEn,
      district: distObj.id,
      thana: '',
      area: '',
      freePickupZoneId: undefined,
      oxygenZoneId: undefined,
      customerLat: undefined,
      customerLng: undefined,
      formattedAddress: undefined,
      pinQuality: undefined,
      pinWarningNote: undefined,
      mapFallbackAccepted: false,
      routeSummary: undefined,
      distanceFromShopKm: undefined,
    };
    updatePickupAddress(patch);
    syncSamplePickupAddress(patch);
    setPickupLocationSource('none');
    setShowOwnFabricPinError(false);
    focusPickupMapOnSelection({
      division: distObj.divisionEn,
      district: distObj.id,
    });
    setFieldErrors((prev) => ({ ...prev, district: '', thana: '' }));
  };

  const handleStitchPickupThanaChange = (newThanaId: string) => {
    const distObj =
      BANGLADESH_64_DISTRICTS.find((d) => d.id === (pickupAddress.district || currentDistrict.id)) ||
      currentDistrict;
    if (!newThanaId) {
      const emptyPatch: Partial<typeof pickupAddress> = {
        division: distObj.divisionEn,
        district: distObj.id,
        thana: '',
        area: '',
        freePickupZoneId: undefined,
        oxygenZoneId: undefined,
        customerLat: undefined,
        customerLng: undefined,
        formattedAddress: undefined,
        pinQuality: undefined,
        pinWarningNote: undefined,
        mapFallbackAccepted: false,
        routeSummary: undefined,
        distanceFromShopKm: undefined,
      };
      updatePickupAddress(emptyPatch);
      syncSamplePickupAddress(emptyPatch);
      setPickupLocationSource('none');
      return;
    }

    const thanaObj = getThanasForDistrict(distObj.id).find((th) => th.id === newThanaId);
    const matched = findMatchingConfiguredZone(shopSettings?.freePickupZones, {
      district: distObj.id,
      thana: newThanaId,
      area: thanaObj ? thanaObj.nameEn : newThanaId,
    });
    const nextZoneId =
      matched?.id ?? (distObj.id === 'chattogram' ? '__outside_local__' : undefined);
    const patch: Partial<typeof pickupAddress> = {
      division: distObj.divisionEn,
      district: distObj.id,
      thana: newThanaId,
      area: thanaObj ? thanaObj.nameEn : newThanaId,
      freePickupZoneId: nextZoneId,
      oxygenZoneId: matched?.id,
      customerLat: undefined,
      customerLng: undefined,
      formattedAddress: undefined,
      pinQuality: undefined,
      pinWarningNote: undefined,
      mapFallbackAccepted: false,
      routeSummary: undefined,
      distanceFromShopKm:
        matched?.approxDistanceKm ?? (distObj.id === 'chattogram' ? 8.0 : 180.0),
    };
    updatePickupAddress(patch);
    syncSamplePickupAddress(patch);
    setPickupLocationSource('manual');
    setShowOwnFabricPinError(false);
    focusPickupMapOnSelection({
      division: distObj.divisionEn,
      district: distObj.id,
      thana: newThanaId,
      freePickupZoneId: matched?.id,
    });
    setFieldErrors((prev) => ({ ...prev, thana: '' }));
  };

  const handleStitchDeliveryDistrictChange = (newDistrictId: string) => {
    const distObj =
      BANGLADESH_64_DISTRICTS.find((d) => d.id === newDistrictId) || BANGLADESH_64_DISTRICTS[0];
    updateDeliveryAddress({
      division: distObj.divisionEn,
      district: distObj.id,
      thana: '',
      area: '',
      freePickupZoneId: undefined,
      oxygenZoneId: undefined,
      customerLat: undefined,
      customerLng: undefined,
      formattedAddress: undefined,
      pinQuality: undefined,
      pinWarningNote: undefined,
      mapFallbackAccepted: false,
      routeSummary: undefined,
      distanceFromShopKm: undefined,
    });
    setDeliveryLocationSource('none');
    setShowDeliveryPinError(false);
    focusDeliveryMapOnSelection({
      division: distObj.divisionEn,
      district: distObj.id,
    });
    setFieldErrors((prev) => ({ ...prev, delivery_district: '', delivery_thana: '' }));
  };

  const handleStitchDeliveryThanaChange = (newThanaId: string) => {
    const distObj =
      BANGLADESH_64_DISTRICTS.find((d) => d.id === (deliveryAddress.district || deliveryCurrentDistrict.id)) ||
      deliveryCurrentDistrict;
    if (!newThanaId) {
      updateDeliveryAddress({
        division: distObj.divisionEn,
        district: distObj.id,
        thana: '',
        area: '',
        freePickupZoneId: undefined,
        oxygenZoneId: undefined,
        customerLat: undefined,
        customerLng: undefined,
        formattedAddress: undefined,
        pinQuality: undefined,
        pinWarningNote: undefined,
        mapFallbackAccepted: false,
        routeSummary: undefined,
        distanceFromShopKm: undefined,
      });
      setDeliveryLocationSource('none');
      return;
    }

    const thanaObj = getThanasForDistrict(distObj.id).find((th) => th.id === newThanaId);
    const matched = findMatchingConfiguredZone(shopSettings?.freePickupZones, {
      district: distObj.id,
      thana: newThanaId,
      area: thanaObj ? thanaObj.nameEn : newThanaId,
    });
    const nextZoneId =
      matched?.id ?? (distObj.id === 'chattogram' ? '__outside_local__' : undefined);
    updateDeliveryAddress({
      division: distObj.divisionEn,
      district: distObj.id,
      thana: newThanaId,
      area: thanaObj ? thanaObj.nameEn : newThanaId,
      freePickupZoneId: nextZoneId,
      oxygenZoneId: matched?.id,
      customerLat: undefined,
      customerLng: undefined,
      formattedAddress: undefined,
      pinQuality: undefined,
      pinWarningNote: undefined,
      mapFallbackAccepted: false,
      routeSummary: undefined,
      distanceFromShopKm:
        matched?.approxDistanceKm ?? (distObj.id === 'chattogram' ? 8.0 : 180.0),
    });
    setDeliveryLocationSource('manual');
    setShowDeliveryPinError(false);
    focusDeliveryMapOnSelection({
      division: distObj.divisionEn,
      district: distObj.id,
      thana: newThanaId,
      freePickupZoneId: matched?.id,
    });
    setFieldErrors((prev) => ({ ...prev, delivery_thana: '' }));
  };

  const handleToggleSameAsPickup = (checked: boolean) => {
    setDeliverySameAsPickup(checked);
    setShowDeliveryPinError(false);
    if (checked) {
      setFieldErrors(prev => {
        const next = { ...prev };
        Object.keys(next).forEach(k => {
          if (k.startsWith('delivery_')) delete next[k];
        });
        return next;
      });
      toast.success(
        t(
          'Delivery location & details auto-filled from Pickup.',
          'পিকআপের ঠিকানা ও তথ্য ডেলিভারিতে অটো-ফিল হয়েছে।'
        )
      );
    } else {
      toast.info(
        isOwnFabric
          ? t(
              `Separate delivery open — pin your delivery spot inside our ${storeRadiusKm.toFixed(1)} km service area and enter details below.`,
              `আলাদা ডেলিভারি বক্স খোলা হয়েছে — আমাদের ${toBengaliNumerals(storeRadiusKm.toFixed(1))} কি.মি. সার্ভিস এরিয়ার ভেতরে পিন করে তথ্য দিন।`
            )
          : t(
              'Separate delivery enabled — enter delivery details and pin anywhere in Bangladesh.',
              'আলাদা ডেলিভারি অপশন চালু হয়েছে — বাংলাদেশের যেকোনো ঠিকানা ও ম্যাপ পিন দিন।'
            )
      );
    }
  };

  const handlePickupMapSelect = (sel: StoreFreeZoneSelection) => {
    const resolvedBD =
      sel.resolvedBangladeshLocation ||
      resolveBangladeshLocationFromPin({
        lat: sel.lat,
        lng: sel.lng,
        formattedAddress: sel.formattedAddress,
        displayName: sel.displayName,
        shopLat,
        shopLng,
        radiusKm: storeRadiusKm,
        configuredZones: enabledAdminZones,
      });

    if (!resolvedBD.isInsideBangladesh) {
      toast.error(
        t(
          'Delivery is only available within Bangladesh. Please pin a location inside Bangladesh.',
          'ডেলিভারি শুধুমাত্র বাংলাদেশের ভেতরে প্রযোজ্য। অনুগ্রহ করে বাংলাদেশের ভেতরের একটি অবস্থান পিন করুন।'
        )
      );
      return;
    }

    setShowOwnFabricPinError(false);
    const adminEval = evaluateAdminServiceArea(
      sel.lat,
      sel.lng,
      shopLat,
      shopLng,
      storeRadiusKm,
      enabledAdminZones
    );
    const matchedZoneObj = adminEval.matchedCustomZone
      ? enabledAdminZones.find((z) => z.id === adminEval.matchedCustomZone?.id)
      : undefined;

    // Only prefill streetAddress when chosen via Places Autocomplete and the field is currently blank.
    const nextStreet =
      sel.source === 'place_autocomplete' && !pickupAddress.streetAddress?.trim() && sel.formattedAddress
        ? sel.formattedAddress
        : pickupAddress.streetAddress;
    const derivedArea =
      resolvedBD.areaName ||
      sel.displayName ||
      matchedZoneObj?.nameEn ||
      pickupAddress.area ||
      shopSettings?.shopArea ||
      'Oxygen, Chattogram';
    const nextFormatted =
      sel.formattedAddress ||
      sel.displayName ||
      matchedZoneObj?.nameEn ||
      (sel.routeSummary ? pickupAddress.formattedAddress : undefined);

    const syncedDivision = resolvedBD.divisionEn || pickupAddress.division || 'Chattogram';
    const syncedDistrict = resolvedBD.districtId || pickupAddress.district || 'chattogram';
    const syncedThana = resolvedBD.thanaId || pickupAddress.thana || '';
    const syncedFreePickupZoneId = adminEval.isInsideFreeZone
      ? matchedZoneObj?.id
      : syncedDistrict === 'chattogram'
      ? '__outside_local__'
      : undefined;

    const patch = {
      customerLat: sel.lat,
      customerLng: sel.lng,
      distanceFromShopKm: sel.distanceKm,
      formattedAddress: nextFormatted,
      pinQuality: sel.pinQuality || 'verified',
      pinWarningNote: sel.pinWarningNote,
      mapFallbackAccepted: Boolean(sel.isFallbackMode),
      routeSummary:
        sel.routeSummary ??
        (sel.lat === pickupAddress.customerLat && sel.lng === pickupAddress.customerLng
          ? pickupAddress.routeSummary
          : undefined),
      division: syncedDivision,
      district: syncedDistrict,
      thana: syncedThana,
      area: derivedArea,
      streetAddress: nextStreet,
      freePickupZoneId: syncedFreePickupZoneId,
      oxygenZoneId: adminEval.isInsideFreeZone ? matchedZoneObj?.id : undefined,
    };
    updatePickupAddress(patch);
    syncSamplePickupAddress(patch);
    setPickupLocationSource('pin');

    if (fieldErrors.division || fieldErrors.district || fieldErrors.thana) {
      setFieldErrors((prev) => ({ ...prev, division: '', district: '', thana: '' }));
    }

    // Only auto-focus when the customer actively confirmed the pin (not on async routeSummary enrichment)
    if (!sel.routeSummary && (!needsPickup || sel.isInsideFreeZone)) {
      focusRevealedDetails(
        partADetailsRef.current,
        partANameInputRef.current,
        partAStreetInputRef.current,
        Boolean(pickupAddress.fullName?.trim())
      );
    }
  };

  const handleDeliveryOnlyMapSelect = (sel: StoreFreeZoneSelection) => {
    const resolvedBD =
      sel.resolvedBangladeshLocation ||
      resolveBangladeshLocationFromPin({
        lat: sel.lat,
        lng: sel.lng,
        formattedAddress: sel.formattedAddress,
        displayName: sel.displayName,
        shopLat,
        shopLng,
        radiusKm: storeRadiusKm,
        configuredZones: enabledAdminZones,
      });

    if (!resolvedBD.isInsideBangladesh) {
      toast.error(
        t(
          'Delivery is only available within Bangladesh. Please pin a location inside Bangladesh.',
          'ডেলিভারি শুধুমাত্র বাংলাদেশের ভেতরে প্রযোজ্য। অনুগ্রহ করে বাংলাদেশের ভেতরের একটি অবস্থান পিন করুন।'
        )
      );
      return;
    }

    setShowDeliveryPinError(false);
    const adminEval = evaluateAdminServiceArea(
      sel.lat,
      sel.lng,
      shopLat,
      shopLng,
      storeRadiusKm,
      enabledAdminZones
    );
    const matchedZoneObj = adminEval.matchedCustomZone
      ? enabledAdminZones.find((z) => z.id === adminEval.matchedCustomZone?.id)
      : undefined;

    const nextStreet =
      sel.source === 'place_autocomplete' && !deliveryAddress.streetAddress?.trim() && sel.formattedAddress
        ? sel.formattedAddress
        : deliveryAddress.streetAddress;
    const derivedArea =
      resolvedBD.areaName ||
      sel.displayName ||
      matchedZoneObj?.nameEn ||
      deliveryAddress.area ||
      shopSettings?.shopArea ||
      'Oxygen, Chattogram';
    const nextFormatted =
      sel.formattedAddress ||
      sel.displayName ||
      matchedZoneObj?.nameEn ||
      (sel.routeSummary ? deliveryAddress.formattedAddress : undefined);

    const syncedDivision = resolvedBD.divisionEn || deliveryAddress.division || 'Chattogram';
    const syncedDistrict = resolvedBD.districtId || deliveryAddress.district || 'chattogram';
    const syncedThana = resolvedBD.thanaId || deliveryAddress.thana || '';
    const syncedFreePickupZoneId = adminEval.isInsideFreeZone
      ? matchedZoneObj?.id
      : syncedDistrict === 'chattogram'
      ? '__outside_local__'
      : undefined;

    updateDeliveryAddress({
      customerLat: sel.lat,
      customerLng: sel.lng,
      distanceFromShopKm: sel.distanceKm,
      formattedAddress: nextFormatted,
      pinQuality: sel.pinQuality || 'verified',
      pinWarningNote: sel.pinWarningNote,
      mapFallbackAccepted: Boolean(sel.isFallbackMode),
      routeSummary:
        sel.routeSummary ??
        (sel.lat === deliveryAddress.customerLat && sel.lng === deliveryAddress.customerLng
          ? deliveryAddress.routeSummary
          : undefined),
      division: syncedDivision,
      district: syncedDistrict,
      thana: syncedThana,
      area: derivedArea,
      streetAddress: nextStreet,
      freePickupZoneId: syncedFreePickupZoneId,
      oxygenZoneId: adminEval.isInsideFreeZone ? matchedZoneObj?.id : undefined,
    });
    setDeliveryLocationSource('pin');

    if (fieldErrors.delivery_division || fieldErrors.delivery_district || fieldErrors.delivery_thana) {
      setFieldErrors((prev) => ({
        ...prev,
        delivery_division: '',
        delivery_district: '',
        delivery_thana: '',
      }));
    }

    if (!sel.routeSummary && (!isOwnFabric || sel.isInsideFreeZone)) {
      focusRevealedDetails(
        partBDetailsRef.current,
        partBNameInputRef.current,
        partBStreetInputRef.current,
        Boolean(deliveryAddress.fullName?.trim())
      );
    }
  };

  const handleDeliveryDivisionChange = (newDiv: string) => {
    const districtsInDiv = BANGLADESH_64_DISTRICTS.filter(
      (d) => d.divisionEn.toLowerCase() === newDiv.toLowerCase()
    );
    const firstDistrict = districtsInDiv[0] || BANGLADESH_64_DISTRICTS[0];

    updateDeliveryAddress({
      division: newDiv,
      district: firstDistrict.id,
      thana: '',
      area: '',
      freePickupZoneId: undefined,
      oxygenZoneId: undefined,
      customerLat: undefined,
      customerLng: undefined,
      formattedAddress: undefined,
      pinQuality: undefined,
      pinWarningNote: undefined,
      mapFallbackAccepted: false,
      routeSummary: undefined,
      distanceFromShopKm: undefined,
    });
    setDeliveryLocationSource('none');
    setShowDeliveryPinError(false);
    focusDeliveryMapOnSelection({
      division: newDiv,
      district: firstDistrict.id,
    });
    setFieldErrors((prev) => ({
      ...prev,
      delivery_division: '',
      delivery_district: '',
      delivery_thana: '',
    }));
  };

  const handleDeliveryDistrictChange = (newDistrictId: string) => {
    updateDeliveryAddress({
      district: newDistrictId,
      thana: '',
      area: '',
      freePickupZoneId: undefined,
      oxygenZoneId: undefined,
      customerLat: undefined,
      customerLng: undefined,
      formattedAddress: undefined,
      pinQuality: undefined,
      pinWarningNote: undefined,
      mapFallbackAccepted: false,
      routeSummary: undefined,
      distanceFromShopKm: undefined,
    });
    setDeliveryLocationSource('none');
    setShowDeliveryPinError(false);
    focusDeliveryMapOnSelection({
      division: deliveryAddress.division,
      district: newDistrictId,
    });
    setFieldErrors((prev) => ({ ...prev, delivery_district: '', delivery_thana: '' }));
  };

  const handleDeliveryThanaChange = (newThanaId: string) => {
    if (!newThanaId) {
      updateDeliveryAddress({
        thana: '',
        area: '',
        freePickupZoneId: undefined,
        oxygenZoneId: undefined,
        customerLat: undefined,
        customerLng: undefined,
        formattedAddress: undefined,
        pinQuality: undefined,
        pinWarningNote: undefined,
        mapFallbackAccepted: false,
        routeSummary: undefined,
        distanceFromShopKm: undefined,
      });
      setDeliveryLocationSource('none');
      return;
    }

    const thanaObj = deliveryAvailableThanas.find((th) => th.id === newThanaId);
    const matched = findMatchingConfiguredZone(shopSettings?.freePickupZones, {
      district: deliveryCurrentDistrict.id,
      thana: newThanaId,
      area: thanaObj ? thanaObj.nameEn : newThanaId,
    });

    const nextZoneId =
      matched?.id ?? (deliveryCurrentDistrict.id === 'chattogram' ? '__outside_local__' : undefined);

    updateDeliveryAddress({
      thana: newThanaId,
      area: thanaObj ? thanaObj.nameEn : newThanaId,
      freePickupZoneId: nextZoneId,
      oxygenZoneId: matched?.id,
      customerLat: undefined,
      customerLng: undefined,
      formattedAddress: undefined,
      pinQuality: undefined,
      pinWarningNote: undefined,
      mapFallbackAccepted: false,
      routeSummary: undefined,
      distanceFromShopKm:
        matched?.approxDistanceKm ?? (deliveryCurrentDistrict.id === 'chattogram' ? 8.0 : 180.0),
    });
    setDeliveryLocationSource('manual');
    setShowDeliveryPinError(false);
    focusDeliveryMapOnSelection({
      division: deliveryCurrentDistrict.divisionEn,
      district: deliveryCurrentDistrict.id,
      thana: newThanaId,
      freePickupZoneId: matched?.id,
    });
    if (fieldErrors.delivery_thana) {
      setFieldErrors((prev) => ({ ...prev, delivery_thana: '' }));
    }
  };

  const handlePhoneInputChange = (rawVal: string) => {
    const formatted = formatBDPhoneInput(rawVal);
    updatePickupAddress({ phone: formatted });
    syncSamplePickupAddress({ phone: formatted });
    if (fieldErrors.phone) {
      setFieldErrors(prev => ({ ...prev, phone: '' }));
    }
  };

  const handleDeliveryPhoneInputChange = (rawVal: string) => {
    const formatted = formatBDPhoneInput(rawVal);
    updateDeliveryAddress({ phone: formatted });
    if (fieldErrors.delivery_phone) {
      setFieldErrors(prev => ({ ...prev, delivery_phone: '' }));
    }
  };

  const ownFabricPhotos: string[] = useMemo(() => {
    if (Array.isArray(fabricDetails.fabricPhotos) && fabricDetails.fabricPhotos.length > 0) {
      return fabricDetails.fabricPhotos;
    }
    if (fabricDetails.fabricPhotoUrl) {
      return [fabricDetails.fabricPhotoUrl];
    }
    return [];
  }, [fabricDetails.fabricPhotos, fabricDetails.fabricPhotoUrl]);

  if (!activeGarment) {
    return (
      <div className="text-center py-12 bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] max-w-lg mx-auto">
        <p className="text-sm text-[#434C5E]">{t('Please select a garment first.', 'অনুগ্রহ করে প্রথমে একটি পোশাক বেছে নিন।')}</p>
        <button
          onClick={() => setActiveStep('catalog')}
          className="mt-4 px-5 py-2.5 bg-[#2C3A52] hover:bg-[#1F2A3D] text-[#FCFBF8] rounded-xl text-sm font-bold cursor-pointer transition-colors"
        >
          {t('Back to Catalog', 'ক্যাটালগে ফিরে যান')}
        </button>
      </div>
    );
  }

  const handleOwnFabricPhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    const remainingSlots = Math.max(0, 4 - ownFabricPhotos.length);
    if (remainingSlots === 0) {
      toast.error(t('You can attach up to 4 fabric photos.', 'সর্বোচ্চ ৪টি কাপড়ের ছবি আপলোড করা যাবে।'));
      e.target.value = '';
      return;
    }

    const toProcess = files.slice(0, remainingSlots).filter((file) => {
      if (!file.type.startsWith('image/')) {
        toast.error(t('Please upload image files only (JPG, PNG, WebP).', 'অনুগ্রহ করে শুধুমাত্র ছবি ফাইল আপলোড করুন।'));
        return false;
      }
      if (file.size > 5 * 1024 * 1024) {
        toast.error(t('Each photo must be under 5 MB.', 'প্রতিটি ছবি ৫ মেগাবাইটের কম হতে হবে।'));
        return false;
      }
      return true;
    });

    if (toProcess.length === 0) {
      e.target.value = '';
      return;
    }

    Promise.all(
      toProcess.map(
        (file) =>
          new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
            reader.onerror = () => reject(new Error('Read failed'));
            reader.readAsDataURL(file);
          })
      )
    )
      .then((results) => {
        const valid = results.filter(Boolean);
        if (valid.length === 0) return;
        const updated = [...ownFabricPhotos, ...valid].slice(0, 4);
        updateFabricDetails({
          fabricPhotos: updated,
          fabricPhotoUrl: updated[0] || '',
        });
        toast.success(
          t(`${valid.length} fabric photo(s) attached for your pickup rider.`, `পিকআপ রাইডারের জন্য ${valid.length}টি কাপড়ের ছবি যুক্ত হয়েছে।`)
        );
      })
      .catch(() => {
        toast.error(t('Could not read the selected image.', 'ছবিটি লোড করা যায়নি।'));
      });

    e.target.value = '';
  };

  const handleRemoveOwnFabricPhoto = (idxToRemove: number) => {
    const updated = ownFabricPhotos.filter((_, idx) => idx !== idxToRemove);
    updateFabricDetails({
      fabricPhotos: updated,
      fabricPhotoUrl: updated[0] || '',
    });
  };

  const handleSelectFabricSource = (mode: 'shop_fabric' | 'customer_provided') => {
    setShowOwnFabricPinError(false);
    setShowDeliveryPinError(false);
    if (mode === 'customer_provided') {
      if (isStartedFromFabrics) return;
      // When switching into Stitch / সেলাই, ensure the middle "Same as Pickup" box starts unselected so Delivery box is open
      if (fabricDetails.fabricSource !== 'customer_provided') {
        setDeliverySameAsPickup(false);
      }
      updateFabricDetails({
        fabricSource: 'customer_provided',
        hasFabricAtHome: true,
        fabricType: fabricDetails.fabricType || 'Cotton / Linen',
        colorName: fabricDetails.colorName || 'As Provided',
        lengthGaz: fabricDetails.lengthGaz || activeGarment.recommendedFabricGaz
      });
    } else {
      // Open the full Fabric Catalog in order-aware picker mode so the customer chooses their cloth
      // while preserving their selected garment, sizes/measurements, and design customizations.
      openFabricCatalogForOrder('pickup_details');
    }
  };

  const validatePickupStep = (): boolean => {
    setFieldErrors({});

    if (!pickupAreaAvailability.allowed) {
      toast.error(t(pickupAreaAvailability.messageEn, pickupAreaAvailability.messageBn));
      document
        .getElementById(isOwnFabric ? 'stitch-pickup-box' : 'pickup-delivery-location-section')
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return false;
    }

    if (isSeparateDelivery && !deliveryAreaAvailability.allowed) {
      toast.error(t(deliveryAreaAvailability.messageEn, deliveryAreaAvailability.messageBn));
      document.getElementById('separate-delivery-section')?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
      return false;
    }

    const hasPlacedPickupPin = pickupMapEval.hasCoordinates;
    const hasExplicitManualPickupArea = Boolean(pickupAddress.thana?.trim()) && !hasPlacedPickupPin;
    const hasPlacedDeliveryPin = separateDeliveryMapEval.hasCoordinates;
    const hasExplicitManualDeliveryArea = Boolean(deliveryAddress.thana?.trim()) && !hasPlacedDeliveryPin;

    // =========================================================================
    // BRANCH A: STITCH / সেলাই (OWN FABRIC) — Map Pin OR Explicit Local Area + 4 Minimal Fields
    // =========================================================================
    if (isOwnFabric) {
      // 1. Require a real map pin OR an explicitly selected Thana/Area inside the local pickup area
      if (!hasPlacedPickupPin && !hasExplicitManualPickupArea) {
        setShowOwnFabricPinError(true);
        const msg = t(
          'Please drop a pin on the map or select your Thana / Area before continuing.',
          'এগিয়ে যাওয়ার আগে অনুগ্রহ করে ম্যাপে পিন দিন অথবা আপনার থানা / এলাকা নির্বাচন করুন।'
        );
        setFieldErrors((prev) => ({ ...prev, thana: msg }));
        toast.error(msg);
        document.getElementById('stitch-pickup-box')?.scrollIntoView({
          behavior: 'smooth',
          block: 'start',
        });
        return false;
      }

      if (hasPlacedPickupPin && !pickupMapEval.isInsideFreeZone) {
        setShowOwnFabricPinError(true);
        toast.error(
          t(
            `Out of Pickup Area: Your pickup pin is ${pickupMapEval.distanceKm?.toFixed(2)} km away (limit: ${storeRadiusKm.toFixed(1)} km). Move your pin inside the green service area or switch to Website Fabric + Tailoring.`,
            `পিকআপ এরিয়ার বাইরে: আপনার পিকআপ পিন স্টোর থেকে ${toBengaliNumerals(pickupMapEval.distanceKm?.toFixed(2) || '0')} কি.মি. দূরে (সীমা: ${toBengaliNumerals(storeRadiusKm.toFixed(1))} কি.মি.)। সবুজ এরিয়ার ভেতরে পিন করুন অথবা ওয়েবসাইটের কাপড় + সেলাই বেছে নিন।`
          )
        );
        document.getElementById('stitch-pickup-box')?.scrollIntoView({
          behavior: 'smooth',
          block: 'start',
        });
        return false;
      }

      if (hasExplicitManualPickupArea && !matchedFreeZone && !pickupEligibility.eligible) {
        setShowOwnFabricPinError(true);
        const msg = t(
          `Own-fabric pickup is available within our ${storeRadiusKm.toFixed(1)} km local pickup area. Select an eligible local area, drop a pin inside the green circle, or switch to Website Fabric + Tailoring.`,
          `নিজস্ব কাপড় পিকআপ শুধুমাত্র আমাদের ${toBengaliNumerals(storeRadiusKm.toFixed(1))} কি.মি. লোকাল পিকআপ এরিয়ার ভেতরে প্রযোজ্য। অনুগ্রহ করে লোকাল এলাকা বেছে নিন, সবুজ বৃত্তের ভেতরে পিন করুন, অথবা ওয়েবসাইটের কাপড় + সেলাই বেছে নিন।`
        );
        setFieldErrors((prev) => ({ ...prev, thana: msg }));
        toast.error(msg);
        document.getElementById('stitch-pickup-box')?.scrollIntoView({
          behavior: 'smooth',
          block: 'start',
        });
        return false;
      }

      // 2. Validate Pickup fields including required built-in District & Thana
      const normalizedPickupPhone = normalizeBDPhone(pickupAddress.phone);
      const pickupGeoVal = validateDistrictAndThana({
        district: pickupAddress.district || currentDistrict.id,
        thana: pickupAddress.thana || '',
        configuredZones: shopSettings?.freePickupZones,
      });
      const pickupMinResult = MinimalLocationSchema.safeParse({
        fullName: pickupAddress.fullName || '',
        phone: normalizedPickupPhone,
        district: pickupGeoVal.ok ? pickupGeoVal.district!.id : '',
        thana: pickupGeoVal.ok ? pickupGeoVal.thana!.id : '',
        streetAddress: pickupAddress.streetAddress || '',
        apartmentFloor: pickupAddress.apartmentFloor || '',
      });
      if (!pickupMinResult.success || !pickupGeoVal.ok || !pickupGeoVal.district || !pickupGeoVal.thana) {
        const errors = pickupMinResult.success ? {} : formatZodErrors(pickupMinResult.error);
        if (!pickupGeoVal.ok) {
          if (pickupGeoVal.code === 'DISTRICT_REQUIRED' || pickupGeoVal.code === 'INVALID_DISTRICT') {
            errors.district = t(pickupGeoVal.errorEn || 'Please select your District.', pickupGeoVal.errorBn || 'অনুগ্রহ করে জেলা নির্বাচন করুন।');
          } else {
            errors.thana = t(pickupGeoVal.errorEn || 'Please select your Thana / Area.', pickupGeoVal.errorBn || 'অনুগ্রহ করে থানা / এলাকা নির্বাচন করুন।');
          }
        }
        setFieldErrors(errors);
        toast.error(
          t(
            'Please fill in required Pickup contact name, mobile number, district, thana, and house/road address.',
            'অনুগ্রহ করে আবশ্যক পিকআপ নাম, মোবাইল নম্বর, জেলা, থানা এবং বাড়ি/রোডের ঠিকানা পূরণ করুন।'
          )
        );
        document.getElementById('stitch-pickup-box')?.scrollIntoView({
          behavior: 'smooth',
          block: 'center',
        });
        return false;
      }
      setShowOwnFabricPinError(false);

      // Persist canonical Division, District & Thana for downstream Admin/Rider records
      updatePickupAddress({
        division: pickupGeoVal.district.divisionEn,
        district: pickupGeoVal.district.id,
        thana: pickupGeoVal.thana.id,
        area:
          pickupAddress.area ||
          pickupGeoVal.thana.nameEn ||
          pickupMapEval.matchedCustomZone?.nameEn ||
          shopSettings?.shopArea ||
          'Oxygen, Chattogram',
        distanceFromShopKm: hasPlacedPickupPin
          ? pickupMapEval.distanceKm ?? undefined
          : matchedFreeZone?.approxDistanceKm ?? pickupAddress.distanceFromShopKm,
      });

      // 3. If Delivery is separate (middle Same-as-Pickup box NOT checked):
      //    Require Delivery map pin OR explicitly selected Thana/Area + Contact, District, Thana & Street
      if (!deliverySameAsPickup) {
        if (!hasPlacedDeliveryPin && !hasExplicitManualDeliveryArea) {
          setShowDeliveryPinError(true);
          const msg = t(
            'Please drop a delivery pin on the map or select your Delivery Thana / Area, or tick "Same as Pickup".',
            'অনুগ্রহ করে ম্যাপে ডেলিভারি পিন দিন অথবা ডেলিভারি থানা / এলাকা নির্বাচন করুন, কিংবা "পিকআপের মতোই একই" টিক দিন।'
          );
          setFieldErrors((prev) => ({ ...prev, delivery_thana: msg }));
          toast.error(msg);
          document.getElementById('separate-delivery-section')?.scrollIntoView({
            behavior: 'smooth',
            block: 'start',
          });
          return false;
        }

        if (hasPlacedDeliveryPin && !separateDeliveryMapEval.isInsideFreeZone) {
          setShowDeliveryPinError(true);
          toast.error(
            t(
              `Out of Delivery Area: Your delivery pin is ${separateDeliveryMapEval.distanceKm?.toFixed(2)} km away (limit: ${storeRadiusKm.toFixed(1)} km). Move your delivery pin inside the green service area or tick "Same as Pickup".`,
              `ডেলিভারি এরিয়ার বাইরে: আপনার ডেলিভারি পিন স্টোর থেকে ${toBengaliNumerals(separateDeliveryMapEval.distanceKm?.toFixed(2) || '0')} কি.মি. দূরে (সীমা: ${toBengaliNumerals(storeRadiusKm.toFixed(1))} কি.মি.)। সবুজ এরিয়ার ভেতরে পিন করুন অথবা "পিকআপের মতোই একই" নির্বাচন করুন।`
            )
          );
          document.getElementById('separate-delivery-section')?.scrollIntoView({
            behavior: 'smooth',
            block: 'start',
          });
          return false;
        }

        const matchedDeliveryFreeZone = findMatchingFreePickupZone(shopSettings?.freePickupZones, {
          freePickupZoneId: deliveryAddress.freePickupZoneId,
          oxygenZoneId: deliveryAddress.oxygenZoneId,
          district: deliveryAddress.district,
          thana: deliveryAddress.thana,
          area: deliveryAddress.area,
        });
        if (hasExplicitManualDeliveryArea && !matchedDeliveryFreeZone) {
          setShowDeliveryPinError(true);
          const msg = t(
            `Stitch-only doorstep delivery is available within our ${storeRadiusKm.toFixed(1)} km local service area. Select an eligible local area, drop a pin inside the green circle, or tick "Same as Pickup".`,
            `শুধু সেলাই অর্ডারের রাইডার ডেলিভারি আমাদের ${toBengaliNumerals(storeRadiusKm.toFixed(1))} কি.মি. লোকাল সার্ভিস এরিয়ার ভেতরে সীমাবদ্ধ। অনুগ্রহ করে লোকাল এলাকা বেছে নিন, সবুজ বৃত্তের ভেতরে পিন করুন, অথবা "পিকআপের মতোই একই" টিক দিন।`
          );
          setFieldErrors((prev) => ({ ...prev, delivery_thana: msg }));
          toast.error(msg);
          document.getElementById('separate-delivery-section')?.scrollIntoView({
            behavior: 'smooth',
            block: 'start',
          });
          return false;
        }

        const normalizedDelivPhone = normalizeBDPhone(deliveryAddress.phone);
        const delivGeoVal = validateDistrictAndThana({
          district: deliveryAddress.district || deliveryCurrentDistrict.id,
          thana: deliveryAddress.thana || '',
          configuredZones: shopSettings?.freePickupZones,
        });
        const delivMinResult = MinimalLocationSchema.safeParse({
          fullName: deliveryAddress.fullName || '',
          phone: normalizedDelivPhone,
          district: delivGeoVal.ok ? delivGeoVal.district!.id : '',
          thana: delivGeoVal.ok ? delivGeoVal.thana!.id : '',
          streetAddress: deliveryAddress.streetAddress || '',
          apartmentFloor: deliveryAddress.apartmentFloor || '',
        });
        if (!delivMinResult.success || !delivGeoVal.ok || !delivGeoVal.district || !delivGeoVal.thana) {
          const rawErrors = delivMinResult.success ? {} : formatZodErrors(delivMinResult.error);
          const prefixed: Record<string, string> = {};
          Object.entries(rawErrors).forEach(([k, v]) => {
            prefixed[`delivery_${k}`] = v;
          });
          if (!delivGeoVal.ok) {
            if (delivGeoVal.code === 'DISTRICT_REQUIRED' || delivGeoVal.code === 'INVALID_DISTRICT') {
              prefixed.delivery_district = t(delivGeoVal.errorEn || 'Please select Delivery District.', delivGeoVal.errorBn || 'অনুগ্রহ করে ডেলিভারি জেলা নির্বাচন করুন।');
            } else {
              prefixed.delivery_thana = t(delivGeoVal.errorEn || 'Please select Delivery Thana / Area.', delivGeoVal.errorBn || 'অনুগ্রহ করে ডেলিভারি থানা / এলাকা নির্বাচন করুন।');
            }
          }
          setFieldErrors(prefixed);
          toast.error(
            t(
              'Please fill in required Delivery recipient name, mobile number, district, thana, and house/road address.',
              'অনুগ্রহ করে আবশ্যক ডেলিভারি প্রাপকের নাম, মোবাইল নম্বর, জেলা, থানা এবং বাড়ি/রোডের ঠিকানা পূরণ করুন।'
            )
          );
          document.getElementById('separate-delivery-section')?.scrollIntoView({
            behavior: 'smooth',
            block: 'center',
          });
          return false;
        }
        setShowDeliveryPinError(false);

        updateDeliveryAddress({
          division: delivGeoVal.district.divisionEn,
          district: delivGeoVal.district.id,
          thana: delivGeoVal.thana.id,
          area:
            deliveryAddress.area ||
            delivGeoVal.thana.nameEn ||
            separateDeliveryMapEval.matchedCustomZone?.nameEn ||
            shopSettings?.shopArea ||
            'Oxygen, Chattogram',
          distanceFromShopKm: hasPlacedDeliveryPin
            ? separateDeliveryMapEval.distanceKm ?? undefined
            : matchedDeliveryFreeZone?.approxDistanceKm ?? deliveryAddress.distanceFromShopKm,
        });
      } else {
        setShowDeliveryPinError(false);
      }

      return true;
    }

    // =========================================================================
    // BRANCH B: WEBSITE FABRIC + TAILORING (Map Pin OR Explicit Manual Area)
    // =========================================================================
    if (needsPickup && !showPartADetails) {
      setShowOwnFabricPinError(true);
      toast.error(
        t(
          `Please pin your pickup location inside the green ${storeRadiusKm.toFixed(1)} km circle on the map first, then enter your address details.`,
          `অনুগ্রহ করে প্রথমে ম্যাপে সবুজ ${toBengaliNumerals(storeRadiusKm.toFixed(1))} কি.মি. বৃত্তের ভেতরে পিকআপ অবস্থান পিন করুন, তারপর ঠিকানার বিবরণ দিন।`
        )
      );
      document.getElementById('pickup-delivery-location-section')?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
      return false;
    }

    if (!isSeparateDelivery && !hasPlacedPickupPin && !hasExplicitManualPickupArea) {
      setShowOwnFabricPinError(true);
      const msg = t(
        'Please drop a pin on the map or select your Thana / Area before continuing.',
        'এগিয়ে যাওয়ার আগে অনুগ্রহ করে ম্যাপে পিন দিন অথবা আপনার থানা / এলাকা নির্বাচন করুন।'
      );
      setFieldErrors((prev) => ({ ...prev, thana: msg }));
      toast.error(msg);
      document.getElementById('pickup-delivery-location-section')?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
      return false;
    }

    const normalizedPhone = normalizeBDPhone(pickupAddress.phone);

    const validationData = {
      fullName: pickupAddress.fullName || '',
      phone: normalizedPhone,
      division: pickupAddress.division || 'Chattogram',
      district: pickupAddress.district || currentDistrict.id,
      thana: pickupAddress.thana || '',
      area: pickupAddress.area || pickupAddress.streetAddress || '',
      streetAddress: pickupAddress.streetAddress || '',
      apartmentFloor: pickupAddress.apartmentFloor || '',
      pickupDate: pickupAddress.pickupDate || tomorrowISO,
      pickupTimeSlot: pickupAddress.pickupSlot || 'morning',
    };

    if (needsPickup && validationData.pickupDate < todayISO) {
      const pastDateErr = t(
        'Pickup date cannot be in the past. Please choose today or a future date.',
        'অতীতের তারিখ নির্বাচন করা যাবে না। অনুগ্রহ করে আজ বা পরবর্তী কোনো তারিখ বেছে নিন।'
      );
      setFieldErrors((prev) => ({ ...prev, pickupDate: pastDateErr }));
      toast.error(pastDateErr);
      document.getElementById('pickup-delivery-location-section')?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
      return false;
    }

    const parseResult = PickupAddressSchema.safeParse(validationData);
    if (!parseResult.success) {
      const errors = formatZodErrors(parseResult.error);
      setFieldErrors(errors);
      toast.error(
        needsPickup
          ? t('Please complete required pickup address & contact fields correctly', 'অনুগ্রহ করে আবশ্যক পিকআপ ঠিকানা ও যোগাযোগের তথ্য সঠিকভাবে পূরণ করুন')
          : t('Please complete required delivery address fields correctly', 'অনুগ্রহ করে আবশ্যক ডেলিভারি ঠিকানার তথ্য সঠিকভাবে পূরণ করুন')
      );
      document.getElementById('pickup-delivery-location-section')?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
      return false;
    }

    if (isSampleRunnerActive) {
      const samplePinOk = pickupMapEval.hasCoordinates
        ? pickupMapEval.isInsideFreeZone
        : Boolean(matchedFreeZone);

      if (!samplePinOk) {
        setShowOwnFabricPinError(true);
        toast.error(
          t(
            `Sample Pickup is strictly limited to within ${storeRadiusKm.toFixed(1)} km of our store free zone. Pin your Pickup location inside the green circle on the map.`,
            `স্যাম্পল পিকআপ শুধুমাত্র আমাদের স্টোরের ${toBengaliNumerals(storeRadiusKm.toFixed(1))} কি.মি. ফ্রি জোনের ভেতরে প্রযোজ্য। ম্যাপে সবুজ বৃত্তের ভেতরে আপনার পিকআপ লোকেশন পিন করুন।`
          )
        );
        document.getElementById('pickup-delivery-location-section')?.scrollIntoView({
          behavior: 'smooth',
          block: 'center',
        });
        return false;
      }
    }

    setShowOwnFabricPinError(false);

    // Validate separate delivery address & pin/manual area when unticked "Same as Pickup"
    if (isSeparateDelivery) {
      if (!hasPlacedDeliveryPin && !hasExplicitManualDeliveryArea) {
        setShowDeliveryPinError(true);
        const msg = t(
          'Please drop a delivery pin on the map or select your Delivery Thana / Area before continuing.',
          'এগিয়ে যাওয়ার আগে অনুগ্রহ করে ম্যাপে আলাদা ডেলিভারি পিন দিন অথবা ডেলিভারি থানা / এলাকা নির্বাচন করুন।'
        );
        setFieldErrors((prev) => ({ ...prev, delivery_thana: msg }));
        toast.error(msg);
        document.getElementById('separate-delivery-section')?.scrollIntoView({
          behavior: 'smooth',
          block: 'start',
        });
        return false;
      }
      setShowDeliveryPinError(false);

      const normalizedDelivPhone = normalizeBDPhone(deliveryAddress.phone);
      const delivValidation = PickupAddressSchema.safeParse({
        fullName: deliveryAddress.fullName || '',
        phone: normalizedDelivPhone,
        division: deliveryAddress.division || 'Chattogram',
        district: deliveryAddress.district || deliveryCurrentDistrict.id,
        thana: deliveryAddress.thana || '',
        area: deliveryAddress.area || deliveryAddress.streetAddress || '',
        streetAddress: deliveryAddress.streetAddress || '',
        apartmentFloor: deliveryAddress.apartmentFloor || '',
        pickupDate: pickupAddress.pickupDate || tomorrowISO,
        pickupTimeSlot: pickupAddress.pickupSlot || 'morning',
      });

      if (!delivValidation.success) {
        const rawErrors = formatZodErrors(delivValidation.error);
        const prefixed: Record<string, string> = {};
        Object.entries(rawErrors).forEach(([k, v]) => {
          prefixed[`delivery_${k}`] = v;
        });
        setFieldErrors(prefixed);
        toast.error(
          t(
            'Please complete the required separate Delivery address & recipient details below.',
            'অনুগ্রহ করে নিচে আলাদা ডেলিভারির আবশ্যক ঠিকানা ও প্রাপকের তথ্য পূরণ করুন।'
          )
        );
        document.getElementById('separate-delivery-section')?.scrollIntoView({
          behavior: 'smooth',
          block: 'start',
        });
        return false;
      }
    }

    if (fabricDetails.fabricSource === 'shop_fabric' && !selectedShopFabric) {
      toast.error(
        t(
          'Please select an Atelier fabric from the catalog or switch to "I Have My Own Fabric".',
          'ক্যাটালগ থেকে কাপড় নির্বাচন করুন অথবা "নিজস্ব কাপড়" অপশন বেছে নিন।'
        )
      );
      openFabricCatalogForOrder('pickup_details');
      return false;
    }

    if (fabricDetails.fabricSource === 'shop_fabric' && selectedShopFabric) {
      const neededGaz = Number(fabricDetails.lengthGaz || activeGarment.recommendedFabricGaz || 2.5);
      const availGaz = selectedShopFabric.stockGaz !== undefined ? Number(selectedShopFabric.stockGaz) : 85;
      if (availGaz < neededGaz || selectedShopFabric.inStock === false) {
        toast.error(
          t(
            `This fabric does not have enough yardage available for ${activeGarment.nameEn}. Please choose another fabric.`,
            `${selectedShopFabric.nameBn} কাপড়ে এই পোশাকের জন্য পর্যাপ্ত পরিমাণ স্টকে নেই। অনুগ্রহ করে অন্য কাপড় বেছে নিন।`
          )
        );
        return false;
      }
    }

    if (needsPickup || pickupMapEval.hasCoordinates) {
      updatePickupAddress({ distanceFromShopKm: pickupEligibility.distanceKm });
    }
    if (isSeparateDelivery && typeof separateDeliveryMapEval.distanceKm === 'number') {
      updateDeliveryAddress({ distanceFromShopKm: separateDeliveryMapEval.distanceKm });
    }
    return true;
  };
  validateStepRef.current = validatePickupStep;

  const validateAndProceed = () => {
    if (!validatePickupStep()) return false;
    setActiveStep('checkout');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return true;
  };

  return (
    <div className="max-w-5xl mx-auto space-y-2 sm:space-y-2.5 pb-32 sm:pb-12">
      {/* Step Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-1.5 sm:gap-2 bg-[#FCFBF8] px-2.5 py-1.5 sm:px-3 sm:py-1.5 rounded-lg border border-[#DCE0E6] shadow-xs overflow-hidden">
        <div className="flex items-center gap-2 w-full sm:w-auto sm:flex-1 min-w-0">
          <div className="w-7 h-7 rounded-md bg-[#EFECE6] border border-[#C5CBD4] flex items-center justify-center text-[#2C3A52] shrink-0">
            <Store className="w-3.5 h-3.5 text-[#2C3A52]" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap min-w-0">
              <span className="text-[11px] font-bold text-[#2C3A52] bg-[#E8ECF2] px-1.5 py-0.5 rounded border border-[#C5CBD4] whitespace-normal break-words leading-none max-w-full">
                {isOwnFabric || isSampleRunnerActive
                  ? t('Step 3 of 4: Fabric, Pickup & Delivery', 'ধাপ ৩/৪: কাপড়, পিকআপ ও ডেলিভারি')
                  : t('Step 3 of 4: Fabric & Delivery Address', 'ধাপ ৩/৪: কাপড় ও ডেলিভারি ঠিকানা')}
              </span>
              <span className="text-[11px] text-[#434C5E] font-semibold whitespace-normal break-words leading-tight min-w-0">
                {t(activeGarment.nameEn, activeGarment.nameBn)}
              </span>
            </div>
            <h2 className="text-sm sm:text-base font-bold text-[#1E2530] mt-0.5 font-serif-title whitespace-normal break-words leading-tight">
              {isOwnFabric
                ? t('Own Fabric Details & Unified Pickup / Delivery', 'নিজস্ব কাপড়ের তথ্য ও পিকআপ / ডেলিভারি ঠিকানা')
                : t('Fabric Selection & Doorstep Delivery', 'কাপড়ের উৎস ও ডেলিভারি ঠিকানা')}
            </h2>
          </div>
        </div>
      </div>

      {/* SECTION 1: FABRIC SOURCE SELECTOR (hidden when customer already started from Fabrics catalog) */}
      <div
        className={
          isStartedFromFabrics
            ? ''
            : 'bg-[#FCFBF8] rounded-xl border border-[#DCE0E6] p-2.5 sm:p-3 shadow-xs space-y-2 overflow-hidden'
        }
      >
        {!isStartedFromFabrics && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-1.5 pb-1.5 border-b border-[#DCE0E6]">
              <h3 className="text-xs sm:text-sm font-bold text-[#1E2530] flex items-center gap-1.5 font-serif-title min-w-0 flex-1 whitespace-normal break-words leading-tight">
                <Layers className="w-3.5 h-3.5 text-[#2C3A52] shrink-0" />
                <span>{t('1. How Would You Like to Provide Fabric?', '১. কাপড়ের উৎস নির্বাচন করুন')}</span>
              </h3>
              <span className="text-[11px] bg-[#EFECE6] text-[#1E2530] font-bold px-2 py-0.5 rounded border border-[#C5CBD4] whitespace-normal break-words leading-none max-w-full">
                {t('Recommended:', 'প্রয়োজনীয় কাপড়:')} {fmtNum(activeGarment.recommendedFabricGaz)} {t('Gaz', 'গজ')}
              </span>
            </div>

            {/* 2-Tab Mode Switcher */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={() => handleSelectFabricSource('customer_provided')}
                className={`px-2.5 py-1.5 sm:px-3 sm:py-2 rounded-lg border text-left transition-all cursor-pointer flex items-center gap-2 min-w-0 w-full overflow-hidden ${
                  isOwnFabric
                    ? 'border-[#2C3A52] bg-[#E8ECF2]/70 ring-1 ring-[#2C3A52]/20 shadow-xs'
                    : 'border-[#DCE0E6] bg-[#F6F4EF]/60 hover:bg-[#EFECE6]/70 text-[#434C5E]'
                }`}
              >
                <div className={`w-7 h-7 rounded-md flex items-center justify-center shrink-0 border ${
                  isOwnFabric ? 'bg-[#2C3A52] text-[#FCFBF8] border-[#2C3A52]' : 'bg-[#FCFBF8] text-[#434C5E] border-[#C5CBD4]'
                }`}>
                  <Home className="w-3.5 h-3.5" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-1.5 min-w-0">
                    <span className="text-xs font-bold text-[#1E2530] whitespace-normal break-words leading-tight">
                      {t('I Have My Own Fabric at Home', 'আমার নিজের কাপড় বাসায় আছে')}
                    </span>
                    {isOwnFabric && <Check className="w-3.5 h-3.5 text-[#2C3A52] shrink-0" />}
                  </div>
                  <p className="text-[11px] text-[#434C5E] mt-0.5 leading-tight whitespace-normal break-words line-clamp-1 sm:line-clamp-2">
                    {t('Pay for stitching only. Our rider will collect your fabric from your doorstep.', 'শুধুমাত্র সেলাই মজুরি প্রযোজ্য। আমাদের রাইডার আপনার বাসা থেকে কাপড় সংগ্রহ করবে।')}
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => handleSelectFabricSource('shop_fabric')}
                className={`px-2.5 py-1.5 sm:px-3 sm:py-2 rounded-lg border text-left transition-all cursor-pointer flex items-center gap-2 min-w-0 w-full overflow-hidden ${
                  !isOwnFabric
                    ? 'border-[#2C3A52] bg-[#E8ECF2]/70 ring-1 ring-[#2C3A52]/20 shadow-xs'
                    : 'border-[#DCE0E6] bg-[#F6F4EF]/60 hover:bg-[#EFECE6]/70 text-[#434C5E]'
                }`}
              >
                <div className={`w-7 h-7 rounded-md flex items-center justify-center shrink-0 border ${
                  !isOwnFabric ? 'bg-[#2C3A52] text-[#FCFBF8] border-[#2C3A52]' : 'bg-[#FCFBF8] text-[#434C5E] border-[#C5CBD4]'
                }`}>
                  <Store className="w-3.5 h-3.5" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-1.5 min-w-0">
                    <span className="text-xs font-bold text-[#1E2530] whitespace-normal break-words leading-tight">
                      {t('Use Atelier Catalog Fabric', 'অ্যাটেলিয়ারের কাপড় ব্যবহার করুন')}
                    </span>
                    {!isOwnFabric && <Check className="w-3.5 h-3.5 text-[#2C3A52] shrink-0" />}
                  </div>
                  <p className="text-[11px] text-[#434C5E] mt-0.5 leading-tight whitespace-normal break-words line-clamp-1 sm:line-clamp-2">
                    {t('Direct cutting in our workshop from 100% authentic Egyptian cotton, linen, or silk.', 'আমাদের স্টোরের প্রিমিয়াম কাপড় দিয়ে সরাসরি কাটিং ও সেলাই — কোনো পিকআপ ঝামেলা নেই।')}
                  </p>
                </div>
              </button>
            </div>
          </>
        )}

        {/* MODE A: SHOP-PROVIDED FABRIC SUMMARY CARD */}
        {!isOwnFabric ? (
          <div
            className={`p-2.5 sm:p-3 rounded-lg border border-[#DCE0E6] space-y-2 overflow-hidden ${
              isStartedFromFabrics ? 'bg-[#FCFBF8] shadow-xs' : 'bg-[#F6F4EF]'
            }`}
          >
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
              <div className="w-full sm:w-auto sm:flex-1 min-w-0">
                <span className="text-[11px] font-semibold text-[#2C3A52] block whitespace-normal break-words leading-tight">
                  {t('Selected Atelier Catalog Fabric', 'বাছাইকৃত অ্যাটেলিয়ার কাপড়')}
                </span>
                <h4 className="text-sm font-bold text-[#1E2530] mt-0.5 font-serif-title whitespace-normal break-words leading-tight">
                  {selectedShopFabric
                    ? t(selectedShopFabric.nameEn, selectedShopFabric.nameBn)
                    : t('No Fabric Selected Yet', 'এখনো কোনো কাপড় নির্বাচন করা হয়নি')}
                </h4>
              </div>

              <button
                type="button"
                onClick={() => openFabricCatalogForOrder('pickup_details')}
                className="px-3 py-1 bg-[#2C3A52] hover:bg-[#1F2A3D] text-[#FCFBF8] text-xs font-bold rounded-lg flex items-center justify-center gap-1.5 transition-colors cursor-pointer shadow-xs shrink-0 max-w-full whitespace-normal text-center leading-tight"
              >
                <Scissors className="w-3 h-3 shrink-0" />
                <span>
                  {selectedShopFabric
                    ? t('Change Fabric in Catalog', 'ক্যাটালগ থেকে কাপড় পরিবর্তন')
                    : t('Open Fabric Catalog', 'ফ্যাব্রিক ক্যাটালগ খুলুন')}
                </span>
              </button>
            </div>

            {selectedShopFabric && (() => {
              const effectiveGaz = fabricDetails.lengthGaz || activeGarment.recommendedFabricGaz;
              const fabricSubtotal = Math.round(effectiveGaz * selectedShopFabric.pricePerGaz);
              const stitchingSubtotal =
                currentPricing.basePrice + currentPricing.customizationTotal + currentPricing.liningFee;
              const hasStitchingExtras =
                currentPricing.customizationTotal > 0 || currentPricing.liningFee > 0;
              const combinedGarmentTotal = fabricSubtotal + stitchingSubtotal;

              return (
                <div className="bg-[#FCFBF8] p-2 sm:p-2.5 rounded-lg border border-[#DCE0E6] flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2 sm:gap-3 overflow-hidden">
                  <div className="flex items-center gap-2.5 w-full sm:w-auto flex-1 min-w-0">
                    <img
                      src={selectedShopFabric.image}
                      alt={selectedShopFabric.nameEn}
                      loading="lazy"
                      className="w-11 h-11 sm:w-12 sm:h-12 rounded-lg object-cover border border-[#DCE0E6] shrink-0"
                      referrerPolicy="no-referrer"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 text-xs text-[#434C5E] flex-wrap min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-full border border-[#9BA3B0] shrink-0"
                          style={{ backgroundColor: selectedShopFabric.colorHex }}
                        />
                        <span className="font-bold text-[#1E2530] truncate">{selectedShopFabric.colorName}</span>
                        <span aria-hidden="true">·</span>
                        <span className="truncate">{selectedShopFabric.pattern}</span>
                      </div>
                      <p className="text-[11px] text-[#434C5E] mt-0.5 line-clamp-1">
                        {selectedShopFabric.materialComposition} · {selectedShopFabric.weightGsm} GSM ({selectedShopFabric.yarnCount})
                      </p>
                    </div>
                  </div>

                  <div className="w-full sm:w-auto sm:min-w-[220px] shrink-0 pt-1.5 sm:pt-0 border-t sm:border-t-0 sm:border-l border-[#DCE0E6] sm:pl-3 flex flex-col justify-center gap-0.5">
                    <div className="flex items-center justify-between gap-2 text-[11px] leading-tight text-[#434C5E]">
                      <span className="whitespace-nowrap">
                        {t('Fabric', 'কাপড়')}{' '}
                        <span className="font-mono tabular-nums text-[#5C6677]">
                          ({fmtNum(effectiveGaz)} {t('Gaz', 'গজ')} × {fmtMoney(selectedShopFabric.pricePerGaz)})
                        </span>
                      </span>
                      <span className="font-mono tabular-nums font-semibold text-[#1E2530] whitespace-nowrap">
                        {fmtMoney(fabricSubtotal)}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-[11px] leading-tight text-[#434C5E]">
                      <span className="whitespace-nowrap">
                        {hasStitchingExtras
                          ? t('Stitching & Extras', 'সেলাই ও অতিরিক্ত')
                          : t('Stitching', 'সেলাই')}
                      </span>
                      <span className="font-mono tabular-nums font-semibold text-[#1E2530] whitespace-nowrap">
                        {fmtMoney(stitchingSubtotal)}
                      </span>
                    </div>

                    <div className="flex items-baseline justify-between gap-2 mt-0.5 pt-0.5 border-t border-[#E6E3DC] leading-none">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[#2C3A52] whitespace-nowrap">
                        {t('Total', 'মোট')}
                      </span>
                      <span className="text-sm sm:text-base font-black text-[#1E2530] font-mono tabular-nums whitespace-nowrap leading-none">
                        {fmtMoney(combinedGarmentTotal)}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* Sample Garment Pickup Date & Time Slot when Store Fabric + Sample Runner is active */}
            {isSampleRunnerActive && (
              <div className="bg-[#FCFBF8] p-2 sm:p-2.5 rounded-lg border border-[#DCE0E6] space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span className="text-xs font-bold text-[#1E2530] flex items-center gap-1.5 leading-tight">
                    <Clock className="w-3.5 h-3.5 text-[#2C3A52] shrink-0" />
                    <span>{t('Sample Garment Pickup Schedule', 'স্যাম্পল পোশাক পিকআপের সময়সূচি')}</span>
                  </span>
                  <span className="text-[11px] font-semibold text-emerald-800 leading-tight">
                    {t('Free Rider Collection', 'ফ্রি রাইডার কালেকশন')}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <div className="flex items-center justify-between gap-1.5 mb-0.5">
                      <label className="text-[11px] font-bold text-[#1E2530] leading-tight">
                        {t('Preferred Pickup Date', 'পিকআপের তারিখ')}
                      </label>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handlePickupDateChange(tomorrowISO)}
                          className={`px-1.5 py-0 text-[11px] font-semibold rounded border transition-colors cursor-pointer leading-tight ${
                            (pickupAddress.pickupDate || tomorrowISO) === tomorrowISO
                              ? 'bg-[#2C3A52] text-[#FCFBF8] border-[#2C3A52]'
                              : 'bg-[#F6F4EF] text-[#1E2530] border-[#C5CBD4] hover:border-[#2C3A52]'
                          }`}
                        >
                          {t('Tomorrow', 'আগামীকাল')}
                        </button>
                        <button
                          type="button"
                          onClick={() => handlePickupDateChange(dayAfterISO)}
                          className={`px-1.5 py-0 text-[11px] font-semibold rounded border transition-colors cursor-pointer leading-tight ${
                            pickupAddress.pickupDate === dayAfterISO
                              ? 'bg-[#2C3A52] text-[#FCFBF8] border-[#2C3A52]'
                              : 'bg-[#F6F4EF] text-[#1E2530] border-[#C5CBD4] hover:border-[#2C3A52]'
                          }`}
                        >
                          {t('Day After', 'পরশু')}
                        </button>
                      </div>
                    </div>
                    <div className="relative">
                      <Calendar className="w-3 h-3 text-[#5C6677] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="date"
                        min={todayISO}
                        value={pickupAddress.pickupDate || tomorrowISO}
                        onChange={(e) => handlePickupDateChange(e.target.value)}
                        className={`w-full pl-7 pr-2 py-1 text-xs rounded-lg border bg-[#FCFBF8] text-[#1E2530] font-mono tabular-nums leading-tight focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/20 ${
                          fieldErrors.pickupDate ? 'border-red-500 ring-1 ring-red-500/20' : 'border-[#C5CBD4]'
                        }`}
                      />
                    </div>
                    {fieldErrors.pickupDate && (
                      <p className="text-[11px] font-medium text-[#991B1B] mt-1">{fieldErrors.pickupDate}</p>
                    )}
                  </div>

                  <div>
                    <label className="text-[11px] font-bold text-[#1E2530] block mb-0.5 leading-tight">
                      {t('Preferred Pickup Slot', 'পিকআপের সময়')}
                    </label>
                    <select
                      value={pickupAddress.pickupSlot || 'morning'}
                      onChange={(e) => handlePickupSlotChange(e.target.value as 'morning' | 'afternoon' | 'evening')}
                      className="w-full px-2.5 py-1 text-xs rounded-lg border border-[#C5CBD4] bg-[#FCFBF8] text-[#1E2530] font-semibold leading-tight focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/20 cursor-pointer"
                    >
                      <option value="morning">{t('Morning (10 AM – 1 PM)', 'সকাল (১০টা – ১টা)')}</option>
                      <option value="afternoon">{t('Afternoon (2 PM – 5 PM)', 'দুপুর (২টা – ৫টা)')}</option>
                      <option value="evening">{t('Evening (5 PM – 8 PM)', 'সন্ধ্যা (৫টা – ৮টা)')}</option>
                    </select>
                  </div>
                </div>
              </div>
            )}
          </div>
        ) : (
          /* MODE B: CUSTOMER'S OWN FABRIC AT HOME */
          <div className="p-2.5 sm:p-3 bg-[#F6F4EF] rounded-lg border border-[#DCE0E6] space-y-2">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
              <div>
                <span className="text-[11px] font-bold text-[#2C3A52] block leading-tight">
                  {t('Doorstep Fabric Pickup · Manual Tape, Standard Size & Sample', 'হোম কাপড় পিকআপ · সব সাইজ অপশনের জন্য')}
                </span>
                <h4 className="text-xs sm:text-sm font-bold text-[#1E2530] mt-0.5 leading-tight">
                  {t('Describe Your Fabric & Preferred Pickup Schedule', 'আপনার কাপড়ের বিবরণ ও পিকআপ সময় জানান')}
                </h4>
              </div>
              <span className="text-[11px] font-mono font-bold text-[#166534] tabular-nums self-start sm:self-auto leading-tight">
                {t('Fabric Cost: ৳0', 'কাপড়ের মূল্য: ৳০')}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
              <div>
                <label className="text-[11px] font-bold text-[#1E2530] block mb-0.5 leading-tight">
                  {t('Fabric Material Type', 'কাপড়ের ধরন')}
                </label>
                <input
                  type="text"
                  value={fabricDetails.fabricType}
                  onChange={(e) => updateFabricDetails({ fabricType: e.target.value })}
                  placeholder={t('e.g. Cotton, Linen, Silk', 'যেমন: সুতি, লিনেন, সিল্ক')}
                  className="w-full px-2.5 py-1 text-xs rounded-lg border border-[#C5CBD4] bg-[#FCFBF8] text-[#1E2530] leading-tight focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/20"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-[#1E2530] block mb-0.5 leading-tight">
                  {t('Fabric Color / Pattern', 'কাপড়ের রং / ডিজাইন')}
                </label>
                <input
                  type="text"
                  value={fabricDetails.colorName}
                  onChange={(e) => updateFabricDetails({ colorName: e.target.value })}
                  placeholder={t('e.g. Navy Blue, White Check', 'যেমন: নেভি ব্লু, সাদা চেক')}
                  className="w-full px-2.5 py-1 text-xs rounded-lg border border-[#C5CBD4] bg-[#FCFBF8] text-[#1E2530] leading-tight focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/20"
                />
              </div>

              <div>
                <div className="flex items-center justify-between gap-1 mb-0.5">
                  <label className="text-[11px] font-bold text-[#1E2530] leading-tight">
                    {t('Preferred Pickup Date', 'পিকআপের তারিখ')}
                  </label>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handlePickupDateChange(tomorrowISO)}
                      className={`px-1.5 py-0 text-[11px] font-semibold rounded border transition-colors cursor-pointer leading-tight ${
                        (pickupAddress.pickupDate || tomorrowISO) === tomorrowISO
                          ? 'bg-[#2C3A52] text-[#FCFBF8] border-[#2C3A52]'
                          : 'bg-[#FCFBF8] text-[#1E2530] border-[#C5CBD4] hover:border-[#2C3A52]'
                      }`}
                    >
                      {t('Tomorrow', 'আগামীকাল')}
                    </button>
                    <button
                      type="button"
                      onClick={() => handlePickupDateChange(dayAfterISO)}
                      className={`px-1.5 py-0 text-[11px] font-semibold rounded border transition-colors cursor-pointer leading-tight ${
                        pickupAddress.pickupDate === dayAfterISO
                          ? 'bg-[#2C3A52] text-[#FCFBF8] border-[#2C3A52]'
                          : 'bg-[#FCFBF8] text-[#1E2530] border-[#C5CBD4] hover:border-[#2C3A52]'
                      }`}
                    >
                      {t('Day After', 'পরশু')}
                    </button>
                  </div>
                </div>
                <div className="relative">
                  <Calendar className="w-3 h-3 text-[#5C6677] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="date"
                    min={todayISO}
                    value={pickupAddress.pickupDate || tomorrowISO}
                    onChange={(e) => handlePickupDateChange(e.target.value)}
                    className={`w-full pl-7 pr-2 py-1 text-xs rounded-lg border bg-[#FCFBF8] text-[#1E2530] font-mono tabular-nums leading-tight focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/20 ${
                      fieldErrors.pickupDate ? 'border-red-500 ring-1 ring-red-500/20' : 'border-[#C5CBD4]'
                    }`}
                  />
                </div>
                {fieldErrors.pickupDate && (
                  <p className="text-[11px] font-medium text-[#991B1B] mt-1">{fieldErrors.pickupDate}</p>
                )}
              </div>

              <div>
                <label className="text-[11px] font-bold text-[#1E2530] block mb-0.5 leading-tight">
                  {t('Preferred Pickup Slot', 'পিকআপের সময়')}
                </label>
                <select
                  value={pickupAddress.pickupSlot || 'morning'}
                  onChange={(e) => handlePickupSlotChange(e.target.value as 'morning' | 'afternoon' | 'evening')}
                  className="w-full px-2.5 py-1 text-xs rounded-lg border border-[#C5CBD4] bg-[#FCFBF8] text-[#1E2530] font-semibold leading-tight focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/20 cursor-pointer"
                >
                  <option value="morning">{t('Morning (10 AM – 1 PM)', 'সকাল (১০টা – ১টা)')}</option>
                  <option value="afternoon">{t('Afternoon (2 PM – 5 PM)', 'দুপুর (২টা – ৫টা)')}</option>
                  <option value="evening">{t('Evening (5 PM – 8 PM)', 'সন্ধ্যা (৫টা – ৮টা)')}</option>
                </select>
              </div>
            </div>

            {/* Collapsible Optional Own-Fabric Photo Upload for Pickup Rider */}
            <div className="pt-1.5 border-t border-[#DCE0E6]">
              <button
                type="button"
                onClick={() => setIsPhotoSectionOpen((prev) => !prev)}
                aria-expanded={isPhotoSectionOpen}
                className="w-full flex items-center justify-between gap-2 text-left py-0 cursor-pointer group"
              >
                <span className="text-[11px] sm:text-xs font-bold text-[#1E2530] flex items-center gap-1.5 min-w-0 leading-tight">
                  <Camera className="w-3.5 h-3.5 text-[#2C3A52] shrink-0" />
                  <span className="truncate">
                    {t('Fabric Photos for Rider (Optional)', 'কাপড়ের ছবি আপলোড (ঐচ্ছিক)')}
                  </span>
                </span>
                <span className="flex items-center gap-1 text-[11px] sm:text-xs font-semibold text-[#5C6677] shrink-0 tabular-nums leading-tight">
                  <span>
                    {ownFabricPhotos.length > 0
                      ? t(`${ownFabricPhotos.length}/4 added`, `${fmtNum(ownFabricPhotos.length)}/৪টি যুক্ত`)
                      : t('Add', 'যোগ করুন')}
                  </span>
                  {isPhotoSectionOpen ? (
                    <ChevronUp className="w-3.5 h-3.5 text-[#2C3A52]" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5 text-[#2C3A52]" />
                  )}
                </span>
              </button>

              {isPhotoSectionOpen && (
                <div className="mt-1.5 space-y-1.5 animate-fadeIn">
                  <p className="text-[11px] text-[#5C6677] leading-tight">
                    {t('Helps our pickup rider identify your unstitched cloth (up to 4 photos).', 'পিকআপ রাইডার সহজে আপনার কাপড় চিনে নিতে পারবেন (সর্বোচ্চ ৪টি ছবি)।')}
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    {ownFabricPhotos.length < 4 && (
                      <label className="relative inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-dashed border-[#9BA3B0] hover:border-[#2C3A52] bg-[#FCFBF8] hover:bg-[#EFECE6]/70 text-xs font-semibold text-[#1E2530] cursor-pointer transition-colors leading-tight">
                        <Upload className="w-3.5 h-3.5 text-[#2C3A52] shrink-0" />
                        <span>{t('Add Fabric Photo', 'কাপড়ের ছবি যোগ করুন')}</span>
                        <input
                          type="file"
                          accept="image/*"
                          multiple
                          onChange={handleOwnFabricPhotoUpload}
                          className="sr-only"
                        />
                      </label>
                    )}

                    {ownFabricPhotos.map((src, idx) => (
                      <div
                        key={idx}
                        className="relative w-14 h-14 rounded-lg overflow-hidden border border-[#C5CBD4] bg-white shrink-0 group"
                      >
                        <img
                          src={src}
                          alt={`Own fabric ${idx + 1}`}
                          className="w-full h-full object-cover"
                        />
                        <button
                          type="button"
                          onClick={() => handleRemoveOwnFabricPhoto(idx)}
                          aria-label={t('Remove fabric photo', 'ছবি মুছুন')}
                          className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-slate-900/80 hover:bg-red-700 text-white flex items-center justify-center cursor-pointer"
                        >
                          <X className="w-2.5 h-2.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Collapsible Special Instructions for Master Tailor */}
        <div className="rounded-lg border border-[#DCE0E6] bg-[#F6F4EF]/60 px-2.5 py-1.5">
          <button
            type="button"
            onClick={() => setIsNotesSectionOpen((prev) => !prev)}
            aria-expanded={isNotesSectionOpen}
            className="w-full flex items-center justify-between gap-2 text-left cursor-pointer"
          >
            <span className="text-[11px] sm:text-xs font-bold text-[#1E2530] flex items-center gap-1.5 min-w-0 leading-tight">
              <FileText className="w-3.5 h-3.5 text-[#2C3A52] shrink-0" />
              <span className="truncate">
                {t('Special Tailoring Notes (Optional)', 'টেইলারের জন্য বিশেষ নির্দেশনা (ঐচ্ছিক)')}
              </span>
            </span>
            <span className="flex items-center gap-1 text-[11px] sm:text-xs font-semibold text-[#5C6677] shrink-0 leading-tight">
              <span>
                {fabricDetails.specialInstructions?.trim()
                  ? t('Added', 'যুক্ত আছে')
                  : t('Add note', 'নির্দেশনা লিখুন')}
              </span>
              {isNotesSectionOpen ? (
                <ChevronUp className="w-3.5 h-3.5 text-[#2C3A52]" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5 text-[#2C3A52]" />
              )}
            </span>
          </button>

          {isNotesSectionOpen && (
            <div className="mt-1.5 animate-fadeIn">
              <textarea
                rows={2}
                value={fabricDetails.specialInstructions || ''}
                onChange={(e) => updateFabricDetails({ specialInstructions: e.target.value })}
                placeholder={t(
                  'e.g., Keep side slit 14 inches, use matching piping, double stitch on seams...',
                  'যেমন: সাইড চেরা ১৪ ইঞ্চি রাখবেন, পাইপিং ম্যাচিং করবেন, হাতার মুখে নিখুঁত ফিনিশিং দিবেন...'
                )}
                className="w-full p-2 text-xs rounded-lg border border-[#C5CBD4] bg-[#FCFBF8] placeholder:text-[#5C6677] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/20 text-[#1E2530]"
              />
            </div>
          )}
        </div>
      </div>

      {/* SECTION 2: PICKUP & DELIVERY LOCATION */}
      {isOwnFabric ? (
        /* =======================================================================
         * STITCH / সেলাই ONLY:
         * 1) Pickup Box (Mandatory Admin-Zone Map Pin + 4 Minimal Address Fields)
         * 2) Middle Box ("Same as Pickup" Option — Unselected by Default)
         * 3) Similar Delivery Box (Mandatory Admin-Zone Map Pin + 4 Minimal Fields;
         *    Auto-Folds when Middle Box is selected)
         * ======================================================================= */
        <div id="pickup-delivery-location-section" className="space-y-4">
          {/* BOX 1: PICKUP LOCATION & MINIMUM ADDRESS DETAILS */}
          <div
            id="stitch-pickup-box"
            className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-5 sm:p-6 shadow-xs space-y-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#DCE0E6]">
              <div>
                <h3 className="text-base font-bold text-[#1E2530] flex items-center gap-2 font-serif-title">
                  <MapPin className="w-5 h-5 text-[#2C3A52] shrink-0" />
                  <span>{t('2A. Pickup Location & Details', '২ক. পিকআপ অবস্থান ও ঠিকানা')}</span>
                </h3>
                <p className="text-xs text-[#5C6677] mt-1 tabular-nums">
                  {t(
                    `Drop a pin inside our ${storeRadiusKm.toFixed(1)} km pickup area so we can send the nearest master tailor or rider to you · Required`,
                    `আপনার কাছের মাস্টার দর্জি বা রাইডার পাঠাতে ${toBengaliNumerals(storeRadiusKm.toFixed(1))} কি.মি. পিকআপ এরিয়ার ভেতরে পিন দিন · আবশ্যক`
                  )}
                </p>
              </div>
              <div className="flex items-center gap-2 text-xs font-mono font-bold tabular-nums self-start sm:self-auto shrink-0">
                {pickupMapEval.hasCoordinates && pickupMapEval.isInsideFreeZone ? (
                  <span className="text-emerald-800">
                    {t('Pinned', 'পিন যুক্ত')} · {fmtNum((pickupMapEval.distanceKm ?? 0).toFixed(2))} km
                  </span>
                ) : pickupAddress.thana?.trim() ? (
                  <span className="text-[#2C3A52]">
                    {t('Area selected manually', 'এলাকা ম্যানুয়ালি নির্বাচিত')}
                  </span>
                ) : (
                  <span className="text-[#2C3A52]">
                    {t('Pin or Area Required', 'পিন বা এলাকা আবশ্যক')} · {fmtNum(storeRadiusKm.toFixed(1))} km
                  </span>
                )}
                {isSampleRunnerActive && (
                  <>
                    <span className="text-[#C5CBD4]" aria-hidden="true">·</span>
                    <button
                      type="button"
                      onClick={() => setActiveStep('measurements')}
                      className="font-sans text-xs font-semibold text-[#2C3A52] hover:underline cursor-pointer whitespace-nowrap"
                    >
                      {t('Edit Sample', 'স্যাম্পল পরিবর্তন')}
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Live Admin-Zone Map for Pickup (Mandatory Pin) */}
            <StoreFreeZoneMap
              mode="customer"
              shopLat={shopLat}
              shopLng={shopLng}
              shopName={shopSettings?.shopName || 'Digital Dorji Workshop'}
              radiusKm={storeRadiusKm}
              zones={enabledAdminZones}
              focusTarget={pickupMapFocusTarget}
              blockOutOfZoneConfirm={true}
              required={false}
              hasError={showOwnFabricPinError && !pickupMapEval.hasCoordinates && !pickupAddress.thana?.trim()}
              selectedLat={pickupAddress.customerLat}
              selectedLng={pickupAddress.customerLng}
              selectedFormattedAddress={pickupAddress.formattedAddress}
              selectedRouteSummary={pickupAddress.routeSummary}
              onSelectLocation={handlePickupMapSelect}
              t={t}
              locationTitleEn="Pickup Location Pin (Required)"
              locationTitleBn="পিকআপ লোকেশন পিন (আবশ্যক)"
              pinTooltipEn="Rider will collect your cloth here"
              pinTooltipBn="রাইডার এখান থেকে আপনার কাপড় সংগ্রহ করবেন"
              confirmButtonLabelEn="Confirm Pickup Pin"
              confirmButtonLabelBn="পিকআপ পিন নিশ্চিত করুন"
              legendCircleLabelEn={`Pickup Service Area (${storeRadiusKm.toFixed(1)} km)`}
              legendCircleLabelBn={`পিকআপ সার্ভিস এরিয়া (${toBengaliNumerals(storeRadiusKm.toFixed(1))} কি.মি.)`}
              emptyHintEn={`Tap the map or use GPS to pin your pickup spot inside our ${storeRadiusKm.toFixed(1)} km service area.`}
              emptyHintBn={`আমাদের ${toBengaliNumerals(storeRadiusKm.toFixed(1))} কি.মি. সার্ভিস এরিয়ার ভেতরে পিন করতে ম্যাপে ট্যাপ করুন বা জিপিএস ব্যবহার করুন।`}
              inZoneLabelEn="Inside Local Pickup Area"
              inZoneLabelBn="পিকআপ সার্ভিস এরিয়ার ভেতরে"
              inZoneFeeLabelEn={
                configuredLocalFee === 0
                  ? 'Pickup ৳0 FREE'
                  : `Local Rider ৳${configuredLocalFee}`
              }
              inZoneFeeLabelBn={
                configuredLocalFee === 0
                  ? 'পিকআপ ৳০ ফ্রি'
                  : `লোকাল রাইডার ${formatBDT(configuredLocalFee, { useBanglaNumerals: true })}`
              }
              outOfZoneMessageEn={`Cloth pickup is available only inside our ${storeRadiusKm.toFixed(1)} km service area. Move your pin inside the green circle or switch to Website Fabric + Tailoring.`}
              outOfZoneMessageBn={`নিজস্ব কাপড় পিকআপ শুধুমাত্র আমাদের ${toBengaliNumerals(storeRadiusKm.toFixed(1))} কি.মি. সার্ভিস এরিয়ার ভেতরে প্রযোজ্য। সবুজ বৃত্তের ভেতরে পিন করুন অথবা ওয়েবসাইটের কাপড় + সেলাই বেছে নিন।`}
            />

            {/* Missing or Out-of-Zone Pickup Alert */}
            {((pickupMapEval.hasCoordinates && !pickupMapEval.isInsideFreeZone) ||
              (showOwnFabricPinError && (!pickupMapEval.hasCoordinates || !pickupMapEval.isInsideFreeZone))) && (
              <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2 text-xs text-red-900">
                  <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                  <span>
                    {!pickupMapEval.hasCoordinates
                      ? t(
                          `Please pin your pickup location inside the green ${storeRadiusKm.toFixed(1)} km service area on the map above, or switch to Website Fabric + Tailoring for nationwide delivery.`,
                          `অনুগ্রহ করে উপরের ম্যাপে সবুজ ${toBengaliNumerals(storeRadiusKm.toFixed(1))} কি.মি. সার্ভিস এরিয়ার ভেতরে আপনার পিকআপ অবস্থান পিন করুন, অথবা সারাদেশে ডেলিভারির জন্য ওয়েবসাইটের কাপড় + সেলাই বেছে নিন।`
                        )
                      : t(
                          `Your pickup pin is ${pickupMapEval.distanceKm?.toFixed(2)} km away, outside our ${storeRadiusKm.toFixed(1)} km pickup area. Move the pin inside the green area or switch to Website Fabric + Tailoring.`,
                          `আপনার পিকআপ পিন স্টোর থেকে ${toBengaliNumerals(pickupMapEval.distanceKm?.toFixed(2) || '0')} কি.মি. দূরে, যা আমাদের ${toBengaliNumerals(storeRadiusKm.toFixed(1))} কি.মি. পিকআপ সীমার বাইরে। সবুজ এরিয়ার ভেতরে পিন করুন অথবা ওয়েবসাইটের কাপড় + সেলাই বেছে নিন।`
                        )}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => handleSelectFabricSource('shop_fabric')}
                  className="min-h-[40px] py-2 px-3.5 bg-[#2C3A52] hover:bg-[#1F2A3D] text-[#FCFBF8] rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer shadow-xs whitespace-nowrap shrink-0"
                >
                  <Store className="w-3.5 h-3.5" />
                  <span>{t('Switch to Website Fabric', 'ওয়েবসাইটের কাপড় বেছে নিন')}</span>
                </button>
              </div>
            )}

            {/* Quick-Fill from Saved Addresses (Signed-in Customers) */}
            {savedAddresses.length > 0 && (
              <div className="p-3 rounded-xl bg-[#F6F4EF] border border-[#DCE0E6] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#1E2530] shrink-0">
                  <Bookmark className="w-3.5 h-3.5 text-[#2C3A52]" />
                  <span>{t('Quick-Fill Saved Pickup:', 'সংরক্ষিত ঠিকানা থেকে পূরণ:')}</span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {savedAddresses.map((addr) => (
                    <button
                      key={`stitch-pick-${addr.id}`}
                      type="button"
                      onClick={() => applySavedAddress(addr, 'pickup')}
                      className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#FCFBF8] hover:bg-[#2C3A52] text-[#2C3A52] hover:text-[#FCFBF8] border border-[#C5CBD4] hover:border-[#2C3A52] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                    >
                      {addr.label}
                      {addr.area ? ` · ${addr.area}` : ''}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Minimum 4 Pickup Address Fields */}
            <div ref={partADetailsRef} className="pt-3 border-t border-[#DCE0E6] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#1E2530] flex items-center gap-1.5">
                  <Home className="w-3.5 h-3.5 text-[#2C3A52]" />
                  <span>{t('Minimum Pickup Address Details', 'ন্যূনতম পিকআপ ঠিকানা ও যোগাযোগ')}</span>
                </span>
                {pickupAddress.formattedAddress && (
                  <span className="text-xs text-[#5C6677] truncate max-w-[220px]">
                    {pickupAddress.formattedAddress}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                {/* 1. Pickup Contact Name */}
                <div>
                  <label className="text-xs font-bold text-[#1E2530] block mb-1.5">
                    {t('Pickup Contact Name', 'পিকআপ যোগাযোগকারীর নাম')} <span className="text-[#991B1B]">*</span>
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-[#5C6677] absolute left-3.5 top-3.5" />
                    <input
                      ref={partANameInputRef}
                      type="text"
                      autoComplete="name"
                      value={pickupAddress.fullName}
                      onChange={(e) => {
                        updatePickupAddress({ fullName: e.target.value });
                        syncSamplePickupAddress({ fullName: e.target.value });
                        if (fieldErrors.fullName) setFieldErrors(prev => ({ ...prev, fullName: '' }));
                      }}
                      placeholder={t('e.g. Tanvir Ahmed', 'যেমন: তানভীর আহমেদ')}
                      className={`w-full min-h-[44px] pl-10 pr-3.5 py-2.5 text-sm rounded-xl border ${
                        fieldErrors.fullName ? 'border-red-500 ring-1 ring-red-500/20' : 'border-[#C5CBD4]'
                      } bg-[#FCFBF8] placeholder:text-[#5C6677] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/20 text-[#1E2530] font-medium`}
                    />
                  </div>
                  {fieldErrors.fullName && (
                    <p className="text-xs text-[#991B1B] mt-1">{fieldErrors.fullName}</p>
                  )}
                </div>

                {/* 2. Pickup Mobile Number */}
                <div>
                  <label className="text-xs font-bold text-[#1E2530] block mb-1.5">
                    {t('Pickup Mobile Number', 'পিকআপ মোবাইল নম্বর')} <span className="text-[#991B1B]">*</span>
                  </label>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-[#5C6677] absolute left-3.5 top-3.5" />
                    <input
                      type="tel"
                      inputMode="numeric"
                      autoComplete="tel"
                      value={pickupAddress.phone.replace(/\D/g, '').replace(/^880/, '0').slice(0, 11)}
                      onChange={(e) => handlePhoneInputChange(e.target.value)}
                      placeholder="01712345678"
                      maxLength={14}
                      className={`w-full min-h-[44px] pl-10 pr-3.5 py-2.5 text-sm rounded-xl border ${
                        fieldErrors.phone ? 'border-red-500 ring-1 ring-red-500/20' : 'border-[#C5CBD4]'
                      } bg-[#FCFBF8] placeholder:text-[#5C6677] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/20 text-[#1E2530] font-mono tabular-nums font-bold`}
                    />
                  </div>
                  {fieldErrors.phone && (
                    <p className="text-xs text-[#991B1B] mt-1">{fieldErrors.phone}</p>
                  )}
                </div>

                {/* 3. Pickup District (Auto-filled from map pin, editable) */}
                <div>
                  <label className="text-xs font-bold text-[#1E2530] block mb-1.5">
                    {t('District', 'জেলা')} <span className="text-[#991B1B]">*</span>
                  </label>
                  <select
                    value={pickupAddress.district || currentDistrict.id}
                    onChange={(e) => handleStitchPickupDistrictChange(e.target.value)}
                    className={`w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl border ${
                      fieldErrors.district ? 'border-red-500 ring-1 ring-red-500/20' : 'border-[#C5CBD4]'
                    } bg-[#FCFBF8] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/20 text-[#1E2530] font-medium`}
                  >
                    {BANGLADESH_64_DISTRICTS.map((dist) => {
                      const distBlocked = isDistrictDisabled(dist.id, shopSettings);
                      return (
                        <option key={dist.id} value={dist.id}>
                          {lang === 'bn' ? dist.nameBn : dist.nameEn}
                          {distBlocked ? (lang === 'bn' ? ' (সার্ভিস বন্ধ)' : ' (Unavailable)') : ''}
                        </option>
                      );
                    })}
                  </select>
                  {fieldErrors.district && (
                    <p className="text-xs text-[#991B1B] mt-1">{fieldErrors.district}</p>
                  )}
                </div>

                {/* 4. Pickup Thana / Area */}
                <div>
                  <label className="text-xs font-bold text-[#1E2530] block mb-1.5">
                    {t('Thana / Area', 'থানা / এলাকা')} <span className="text-[#991B1B]">*</span>
                  </label>
                  <select
                    value={pickupAddress.thana || ''}
                    onChange={(e) => handleStitchPickupThanaChange(e.target.value)}
                    className={`w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl border ${
                      fieldErrors.thana || (showOwnFabricPinError && !pickupMapEval.hasCoordinates && !pickupAddress.thana?.trim())
                        ? 'border-red-500 ring-1 ring-red-500/20'
                        : 'border-[#C5CBD4]'
                    } bg-[#FCFBF8] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/20 text-[#1E2530] font-medium`}
                  >
                    <option value="">
                      {t('Select Thana / Area…', 'থানা / এলাকা নির্বাচন করুন…')}
                    </option>
                    {getThanasForDistrict(pickupAddress.district || currentDistrict.id).map((tOption) => {
                      const thBlocked = isThanaDisabled(
                        pickupAddress.district || currentDistrict.id,
                        tOption.id,
                        shopSettings
                      );
                      return (
                        <option key={tOption.id} value={tOption.id}>
                          {lang === 'bn' ? tOption.nameBn : tOption.nameEn}
                          {thBlocked ? (lang === 'bn' ? ' (সার্ভিস বন্ধ)' : ' (Unavailable)') : ''}
                        </option>
                      );
                    })}
                  </select>
                  {pickupMapEval.hasCoordinates && pickupLocationSource === 'pin' ? (
                    <p className="text-xs text-[#166534] font-medium mt-1">
                      {t(
                        'Auto-filled from map pin · You can adjust if needed',
                        'ম্যাপ পিন থেকে স্বয়ংক্রিয়ভাবে পূরণ হয়েছে · প্রয়োজনে পরিবর্তন করতে পারবেন'
                      )}
                    </p>
                  ) : pickupAddress.thana?.trim() ? (
                    <p className="text-xs text-[#2C3A52] font-medium mt-1">
                      {t('Area selected manually.', 'এলাকা ম্যানুয়ালি নির্বাচিত হয়েছে।')}
                    </p>
                  ) : (
                    <p className="text-xs text-[#5C6677] mt-1">
                      {t(
                        'Drop a pin on the map above OR select your Thana / Area to continue.',
                        'এগিয়ে যেতে উপরে ম্যাপে পিন দিন অথবা আপনার থানা / এলাকা নির্বাচন করুন।'
                      )}
                    </p>
                  )}
                  {fieldErrors.thana && (
                    <p className="text-xs text-[#991B1B] mt-1">{fieldErrors.thana}</p>
                  )}
                </div>

                {/* 5. House / Road / Area */}
                <div>
                  <label className="text-xs font-bold text-[#1E2530] block mb-1.5">
                    {t('House #, Road #, Area', 'বাড়ি নং, রোড নং, এলাকা')} <span className="text-[#991B1B]">*</span>
                  </label>
                  <input
                    ref={partAStreetInputRef}
                    type="text"
                    value={pickupAddress.streetAddress}
                    onChange={(e) => {
                      updatePickupAddress({ streetAddress: e.target.value });
                      syncSamplePickupAddress({ streetAddress: e.target.value });
                      if (fieldErrors.streetAddress) setFieldErrors(prev => ({ ...prev, streetAddress: '' }));
                    }}
                    placeholder={t('e.g. House 24, Road 5/A, Oxygen', 'যেমন: বাড়ি ২৪, রোড ৫/এ, অক্সিজেন')}
                    className={`w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl border ${
                      fieldErrors.streetAddress ? 'border-red-500 ring-1 ring-red-500/20' : 'border-[#C5CBD4]'
                    } bg-[#FCFBF8] placeholder:text-[#5C6677] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/20 text-[#1E2530]`}
                  />
                  {fieldErrors.streetAddress && (
                    <p className="text-xs text-[#991B1B] mt-1">{fieldErrors.streetAddress}</p>
                  )}
                </div>

                {/* 4. Flat / Floor & Nearby Landmark (Optional) */}
                <div>
                  <label className="text-xs font-bold text-[#1E2530] block mb-1.5">
                    {t('Flat / Floor & Nearby Landmark', 'ফ্ল্যাট / তলা ও পরিচিত স্থান')}{' '}
                    <span className="font-normal text-[#5C6677]">({t('Optional', 'ঐচ্ছিক')})</span>
                  </label>
                  <input
                    type="text"
                    value={pickupAddress.apartmentFloor}
                    onChange={(e) => {
                      updatePickupAddress({ apartmentFloor: e.target.value });
                      syncSamplePickupAddress({ apartmentFloor: e.target.value });
                    }}
                    placeholder={t('e.g. Flat 5B, Near Bayazid Gate', 'যেমন: ফ্ল্যাট ৫বি, বায়েজিদ গেটের পাশে')}
                    className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl border border-[#C5CBD4] bg-[#FCFBF8] placeholder:text-[#5C6677] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/20 text-[#1E2530]"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* MIDDLE BOX: DELIVERY LOCATION SAME AS PICKUP OPTION (UNSELECTED BY DEFAULT) */}
          <label
            id="same-as-pickup-toggle-box"
            htmlFor="delivery-same-as-pickup-checkbox"
            className={`flex items-start gap-3.5 p-4 sm:p-5 rounded-2xl border cursor-pointer transition-colors min-h-[56px] shadow-xs ${
              deliverySameAsPickup
                ? 'bg-[#F6F4EF] border-[#2C3A52]'
                : 'bg-[#FCFBF8] border-[#C5CBD4] hover:border-[#2C3A52]/70'
            }`}
          >
            <input
              id="delivery-same-as-pickup-checkbox"
              type="checkbox"
              checked={deliverySameAsPickup}
              onChange={(e) => handleToggleSameAsPickup(e.target.checked)}
              className="mt-0.5 h-5 w-5 rounded border-[#9BA3B0] text-[#2C3A52] focus:ring-2 focus:ring-[#2C3A52] cursor-pointer shrink-0 accent-[#2C3A52]"
            />
            <div className="flex-1 min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-bold text-[#1E2530]">
                  {t('Delivery location is same as Pickup', 'ডেলিভারি অবস্থান পিকআপের মতোই একই')}
                </span>
                <span className="text-xs font-mono font-bold text-[#2C3A52] tabular-nums">
                  {deliveryCharge === 0
                    ? t('Delivery ৳0 FREE', 'ডেলিভারি ৳০ ফ্রি')
                    : `${t('Delivery', 'ডেলিভারি')} ${fmtMoney(deliveryCharge)}`}
                </span>
              </div>
              <span className="text-xs text-[#5C6677] block mt-0.5">
                {deliverySameAsPickup
                  ? t(
                      'Selected — your Pickup pin and address are synced for Delivery, and the Delivery box below is folded.',
                      'নির্বাচিত — আপনার পিকআপ পিন ও ঠিকানা ডেলিভারিতে যুক্ত হয়েছে এবং নিচের ডেলিভারি বক্সটি ভাঁজ হয়ে গেছে।'
                    )
                  : t(
                      'Tick this box to deliver the stitched garment back to the same Pickup location — the Delivery details box below will fold automatically.',
                      'সেলাই শেষে পোশাকটি একই পিকআপ ঠিকানায় ডেলিভারি নিতে এখানে টিক দিন — নিচের ডেলিভারি বক্সটি স্বয়ংক্রিয়ভাবে ভাঁজ হয়ে যাবে।'
                    )}
              </span>
            </div>
          </label>

          {/* BOX 2: MATCHING DELIVERY LOCATION & MINIMUM ADDRESS DETAILS (AUTO-FOLDS WHEN SAME-AS-PICKUP IS SELECTED) */}
          <div
            id="separate-delivery-section"
            className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] shadow-xs overflow-hidden transition-all duration-200"
          >
            {deliverySameAsPickup ? (
              /* FOLDED DELIVERY SUMMARY STRIP */
              <div className="p-4 sm:px-6 sm:py-4 bg-emerald-50/55 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start sm:items-center gap-2.5 min-w-0">
                  <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5 sm:mt-0" />
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-emerald-950">
                      {t('2B. Delivery Location & Details (Same as Pickup)', '২খ. ডেলিভারি অবস্থান ও ঠিকানা (পিকআপের মতোই একই)')}
                    </p>
                    <p className="text-xs text-emerald-900/85 truncate mt-0.5 tabular-nums">
                      {[
                        pickupAddress.fullName?.trim(),
                        pickupAddress.streetAddress?.trim() || pickupAddress.formattedAddress,
                        formatDistrictThanaLabel(
                          pickupAddress.district || currentDistrict.id,
                          pickupAddress.thana,
                          lang,
                          shopSettings?.freePickupZones
                        ).combined,
                        deliveryCharge === 0 ? t('FREE (৳0)', 'ফ্রি (৳০)') : fmtMoney(deliveryCharge),
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleToggleSameAsPickup(false)}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#FCFBF8] hover:bg-[#2C3A52] text-[#2C3A52] hover:text-[#FCFBF8] border border-emerald-300 hover:border-[#2C3A52] text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto"
                >
                  <span>{t('Use Different Delivery', 'আলাদা ডেলিভারি দিন')}</span>
                  <ChevronDown className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              /* OPEN DELIVERY BOX (MATCHING BOX 1 DESIGN & MANDATORY ADMIN-ZONE PIN) */
              <div className="p-5 sm:p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#DCE0E6]">
                  <div>
                    <h3 className="text-base font-bold text-[#1E2530] flex items-center gap-2 font-serif-title">
                      <Truck className="w-5 h-5 text-[#2C3A52] shrink-0" />
                      <span>{t('2B. Delivery Location & Details', '২খ. ডেলিভারি অবস্থান ও ঠিকানা')}</span>
                    </h3>
                    <p className="text-xs text-[#5C6677] mt-1 tabular-nums">
                      {t(
                        `Drop a pin inside our ${storeRadiusKm.toFixed(1)} km delivery area so we can deliver right to your door · Required`,
                        `সরাসরি আপনার দরজায় ডেলিভারি পৌঁছে দিতে ${toBengaliNumerals(storeRadiusKm.toFixed(1))} কি.মি. ডেলিভারি এরিয়ার ভেতরে পিন দিন · আবশ্যক`
                      )}
                    </p>
                  </div>

                  <div className="flex items-center gap-3 self-start sm:self-auto shrink-0">
                    {separateDeliveryMapEval.hasCoordinates && separateDeliveryMapEval.isInsideFreeZone ? (
                      <span className="text-xs font-mono font-bold text-emerald-800 tabular-nums">
                        {t('Pinned', 'পিন যুক্ত')} · {fmtNum((separateDeliveryMapEval.distanceKm ?? 0).toFixed(2))} km
                      </span>
                    ) : deliveryAddress.thana?.trim() ? (
                      <span className="text-xs font-mono font-bold text-[#2C3A52] tabular-nums">
                        {t('Area selected manually', 'এলাকা ম্যানুয়ালি নির্বাচিত')}
                      </span>
                    ) : (
                      <span className="text-xs font-mono font-bold text-[#2C3A52] tabular-nums">
                        {t('Pin or Area Required', 'পিন বা এলাকা আবশ্যক')}
                      </span>
                    )}
                    <span className="text-[#C5CBD4]" aria-hidden="true">·</span>
                    <button
                      type="button"
                      onClick={() => {
                        updateDeliveryAddress({
                          fullName: pickupAddress.fullName,
                          phone: pickupAddress.phone,
                        });
                        setFieldErrors(prev => ({ ...prev, delivery_fullName: '', delivery_phone: '' }));
                        toast.success(t('Copied name & mobile from Pickup.', 'পিকআপ থেকে নাম ও মোবাইল নম্বর কপি হয়েছে।'));
                      }}
                      className="text-xs font-semibold text-[#2C3A52] hover:underline cursor-pointer whitespace-nowrap"
                    >
                      {t('Copy Pickup Name & Phone', 'পিকআপের নাম ও নম্বর কপি')}
                    </button>
                  </div>
                </div>

                {/* Live Admin-Zone Map for Delivery (Open by Default & Mandatory Pin Inside Admin Zone) */}
                <StoreFreeZoneMap
                  mode="customer"
                  shopLat={shopLat}
                  shopLng={shopLng}
                  shopName={shopSettings?.shopName || 'Digital Dorji Workshop'}
                  radiusKm={storeRadiusKm}
                  zones={enabledAdminZones}
                  focusTarget={deliveryMapFocusTarget}
                  blockOutOfZoneConfirm={true}
                  required={false}
                  hasError={showDeliveryPinError && !separateDeliveryMapEval.hasCoordinates && !deliveryAddress.thana?.trim()}
                  selectedLat={deliveryAddress.customerLat}
                  selectedLng={deliveryAddress.customerLng}
                  selectedFormattedAddress={deliveryAddress.formattedAddress}
                  selectedRouteSummary={deliveryAddress.routeSummary}
                  onSelectLocation={handleDeliveryOnlyMapSelect}
                  t={t}
                  locationTitleEn="Delivery Location Pin (Required)"
                  locationTitleBn="ডেলিভারি লোকেশন পিন (আবশ্যক)"
                  pinTooltipEn="Rider will deliver your stitched garment here"
                  pinTooltipBn="রাইডার এখানে আপনার তৈরি পোশাক ডেলিভারি করবেন"
                  confirmButtonLabelEn="Confirm Delivery Pin"
                  confirmButtonLabelBn="ডেলিভারি পিন নিশ্চিত করুন"
                  legendCircleLabelEn={`Delivery Service Area (${storeRadiusKm.toFixed(1)} km)`}
                  legendCircleLabelBn={`ডেলিভারি সার্ভিস এরিয়া (${toBengaliNumerals(storeRadiusKm.toFixed(1))} কি.মি.)`}
                  emptyHintEn={`Tap the map or use GPS to pin your delivery spot inside our ${storeRadiusKm.toFixed(1)} km service area.`}
                  emptyHintBn={`আমাদের ${toBengaliNumerals(storeRadiusKm.toFixed(1))} কি.মি. সার্ভিস এরিয়ার ভেতরে ডেলিভারি পিন করতে ম্যাপে ট্যাপ করুন বা জিপিএস ব্যবহার করুন।`}
                  inZoneLabelEn="Inside Local Delivery Area"
                  inZoneLabelBn="ডেলিভারি সার্ভিস এরিয়ার ভেতরে"
                  inZoneFeeLabelEn={
                    deliveryCharge === 0
                      ? '৳0 FREE'
                      : `Local Delivery ৳${deliveryCharge}`
                  }
                  inZoneFeeLabelBn={
                    deliveryCharge === 0
                      ? '৳০ ফ্রি'
                      : `লোকাল ডেলিভারি ${formatBDT(deliveryCharge, { useBanglaNumerals: true })}`
                  }
                  outOfZoneMessageEn={`Stitch-only doorstep delivery is available within our ${storeRadiusKm.toFixed(1)} km local service area. Move your pin inside the green circle or tick "Same as Pickup" above.`}
                  outOfZoneMessageBn={`শুধু সেলাই অর্ডারের রাইডার ডেলিভারি আমাদের ${toBengaliNumerals(storeRadiusKm.toFixed(1))} কি.মি. সার্ভিস এরিয়ার ভেতরে সীমাবদ্ধ। সবুজ বৃত্তের ভেতরে পিন করুন অথবা উপরে "পিকআপের মতোই একই" টিক দিন।`}
                />

                {/* Missing or Out-of-Zone Delivery Alert */}
                {((separateDeliveryMapEval.hasCoordinates && !separateDeliveryMapEval.isInsideFreeZone) ||
                  (showDeliveryPinError && (!separateDeliveryMapEval.hasCoordinates || !separateDeliveryMapEval.isInsideFreeZone))) && (
                  <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 flex items-start gap-2 text-xs text-red-900">
                    <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                    <span>
                      {!separateDeliveryMapEval.hasCoordinates
                        ? t(
                            `Please pin your delivery location inside the green ${storeRadiusKm.toFixed(1)} km service area on the map above, or tick "Delivery location is same as Pickup".`,
                            `অনুগ্রহ করে উপরের ম্যাপে সবুজ ${toBengaliNumerals(storeRadiusKm.toFixed(1))} কি.মি. সার্ভিস এরিয়ার ভেতরে ডেলিভারি অবস্থান পিন করুন, অথবা "ডেলিভারি অবস্থান পিকআপের মতোই একই" টিক দিন।`
                          )
                        : t(
                            `Your delivery pin is ${separateDeliveryMapEval.distanceKm?.toFixed(2)} km away, outside our ${storeRadiusKm.toFixed(1)} km service area. Move the pin inside the green area.`,
                            `আপনার ডেলিভারি পিন স্টোর থেকে ${toBengaliNumerals(separateDeliveryMapEval.distanceKm?.toFixed(2) || '0')} কি.মি. দূরে, যা আমাদের ${toBengaliNumerals(storeRadiusKm.toFixed(1))} কি.মি. সার্ভিস এরিয়ার বাইরে। সবুজ এরিয়ার ভেতরে পিন করুন।`
                          )}
                    </span>
                  </div>
                )}

                {/* Quick-Fill from Saved Addresses (Signed-in Customers) */}
                {savedAddresses.length > 0 && (
                  <div className="p-3 rounded-xl bg-[#F6F4EF] border border-[#DCE0E6] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#1E2530] shrink-0">
                      <Bookmark className="w-3.5 h-3.5 text-[#2C3A52]" />
                      <span>{t('Quick-Fill Saved Delivery:', 'সংরক্ষিত ডেলিভারি ঠিকানা:')}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {savedAddresses.map((addr) => (
                        <button
                          key={`stitch-del-${addr.id}`}
                          type="button"
                          onClick={() => applySavedAddress(addr, 'delivery')}
                          className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#FCFBF8] hover:bg-[#2C3A52] text-[#2C3A52] hover:text-[#FCFBF8] border border-[#C5CBD4] hover:border-[#2C3A52] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                        >
                          {addr.label}
                          {addr.area ? ` · ${addr.area}` : ''}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Minimum 4 Delivery Address Fields */}
                <div ref={partBDetailsRef} className="pt-3 border-t border-[#DCE0E6] space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#1E2530] flex items-center gap-1.5">
                      <Home className="w-3.5 h-3.5 text-[#2C3A52]" />
                      <span>{t('Minimum Delivery Address Details', 'ন্যূনতম ডেলিভারি ঠিকানা ও প্রাপক')}</span>
                    </span>
                    {deliveryAddress.formattedAddress && (
                      <span className="text-xs text-[#5C6677] truncate max-w-[220px]">
                        {deliveryAddress.formattedAddress}
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                    {/* 1. Delivery Recipient Name */}
                    <div>
                      <label className="text-xs font-bold text-[#1E2530] block mb-1.5">
                        {t('Delivery Recipient Name', 'ডেলিভারি প্রাপকের নাম')} <span className="text-[#991B1B]">*</span>
                      </label>
                      <div className="relative">
                        <User className="w-4 h-4 text-[#5C6677] absolute left-3.5 top-3.5" />
                        <input
                          ref={partBNameInputRef}
                          type="text"
                          autoComplete="name"
                          value={deliveryAddress.fullName}
                          onChange={(e) => {
                            updateDeliveryAddress({ fullName: e.target.value });
                            if (fieldErrors.delivery_fullName) setFieldErrors(prev => ({ ...prev, delivery_fullName: '' }));
                          }}
                          placeholder={t('e.g. Tanvir Ahmed (Office)', 'যেমন: তানভীর আহমেদ (অফিস)')}
                          className={`w-full min-h-[44px] pl-10 pr-3.5 py-2.5 text-sm rounded-xl border ${
                            fieldErrors.delivery_fullName ? 'border-red-500 ring-1 ring-red-500/20' : 'border-[#C5CBD4]'
                          } bg-[#FCFBF8] placeholder:text-[#5C6677] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/20 text-[#1E2530] font-medium`}
                        />
                      </div>
                      {fieldErrors.delivery_fullName && (
                        <p className="text-xs text-[#991B1B] mt-1">{fieldErrors.delivery_fullName}</p>
                      )}
                    </div>

                    {/* 2. Delivery Mobile Number */}
                    <div>
                      <label className="text-xs font-bold text-[#1E2530] block mb-1.5">
                        {t('Delivery Mobile Number', 'ডেলিভারি মোবাইল নম্বর')} <span className="text-[#991B1B]">*</span>
                      </label>
                      <div className="relative">
                        <Phone className="w-4 h-4 text-[#5C6677] absolute left-3.5 top-3.5" />
                        <input
                          type="tel"
                          inputMode="numeric"
                          autoComplete="tel"
                          value={deliveryAddress.phone.replace(/\D/g, '').replace(/^880/, '0').slice(0, 11)}
                          onChange={(e) => handleDeliveryPhoneInputChange(e.target.value)}
                          placeholder="01712345678"
                          maxLength={14}
                          className={`w-full min-h-[44px] pl-10 pr-3.5 py-2.5 text-sm rounded-xl border ${
                            fieldErrors.delivery_phone ? 'border-red-500 ring-1 ring-red-500/20' : 'border-[#C5CBD4]'
                          } bg-[#FCFBF8] placeholder:text-[#5C6677] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/20 text-[#1E2530] font-mono tabular-nums font-bold`}
                        />
                      </div>
                      {fieldErrors.delivery_phone && (
                        <p className="text-xs text-[#991B1B] mt-1">{fieldErrors.delivery_phone}</p>
                      )}
                    </div>

                    {/* 3. Delivery District (Auto-filled from map pin, editable) */}
                    <div>
                      <label className="text-xs font-bold text-[#1E2530] block mb-1.5">
                        {t('Delivery District', 'ডেলিভারি জেলা')} <span className="text-[#991B1B]">*</span>
                      </label>
                      <select
                        value={deliveryAddress.district || deliveryCurrentDistrict.id}
                        onChange={(e) => handleStitchDeliveryDistrictChange(e.target.value)}
                        className={`w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl border ${
                          fieldErrors.delivery_district ? 'border-red-500 ring-1 ring-red-500/20' : 'border-[#C5CBD4]'
                        } bg-[#FCFBF8] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/20 text-[#1E2530] font-medium`}
                      >
                        {BANGLADESH_64_DISTRICTS.map((dist) => {
                          const distBlocked = isDistrictDisabled(dist.id, shopSettings);
                          return (
                            <option key={dist.id} value={dist.id}>
                              {lang === 'bn' ? dist.nameBn : dist.nameEn}
                              {distBlocked ? (lang === 'bn' ? ' (সার্ভিস বন্ধ)' : ' (Unavailable)') : ''}
                            </option>
                          );
                        })}
                      </select>
                      {fieldErrors.delivery_district && (
                        <p className="text-xs text-[#991B1B] mt-1">{fieldErrors.delivery_district}</p>
                      )}
                    </div>

                    {/* 4. Delivery Thana / Area */}
                    <div>
                      <label className="text-xs font-bold text-[#1E2530] block mb-1.5">
                        {t('Delivery Thana / Area', 'ডেলিভারি থানা / এলাকা')} <span className="text-[#991B1B]">*</span>
                      </label>
                      <select
                        value={deliveryAddress.thana || ''}
                        onChange={(e) => handleStitchDeliveryThanaChange(e.target.value)}
                        className={`w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl border ${
                          fieldErrors.delivery_thana || (showDeliveryPinError && !separateDeliveryMapEval.hasCoordinates && !deliveryAddress.thana?.trim())
                            ? 'border-red-500 ring-1 ring-red-500/20'
                            : 'border-[#C5CBD4]'
                        } bg-[#FCFBF8] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/20 text-[#1E2530] font-medium`}
                      >
                        <option value="">
                          {t('Select Thana / Area…', 'থানা / এলাকা নির্বাচন করুন…')}
                        </option>
                        {getThanasForDistrict(deliveryAddress.district || deliveryCurrentDistrict.id).map((tOption) => {
                          const thBlocked = isThanaDisabled(
                            deliveryAddress.district || deliveryCurrentDistrict.id,
                            tOption.id,
                            shopSettings
                          );
                          return (
                            <option key={tOption.id} value={tOption.id}>
                              {lang === 'bn' ? tOption.nameBn : tOption.nameEn}
                              {thBlocked ? (lang === 'bn' ? ' (সার্ভিস বন্ধ)' : ' (Unavailable)') : ''}
                            </option>
                          );
                        })}
                      </select>
                      {separateDeliveryMapEval.hasCoordinates && deliveryLocationSource === 'pin' ? (
                        <p className="text-xs text-[#166534] font-medium mt-1">
                          {t(
                            'Auto-filled from map pin · You can adjust if needed',
                            'ম্যাপ পিন থেকে স্বয়ংক্রিয়ভাবে পূরণ হয়েছে · প্রয়োজনে পরিবর্তন করতে পারবেন'
                          )}
                        </p>
                      ) : deliveryAddress.thana?.trim() ? (
                        <p className="text-xs text-[#2C3A52] font-medium mt-1">
                          {t('Area selected manually.', 'এলাকা ম্যানুয়ালি নির্বাচিত হয়েছে।')}
                        </p>
                      ) : (
                        <p className="text-xs text-[#5C6677] mt-1">
                          {t(
                            'Drop a pin on the map above OR select your Thana / Area to continue.',
                            'এগিয়ে যেতে উপরে ম্যাপে পিন দিন অথবা আপনার থানা / এলাকা নির্বাচন করুন।'
                          )}
                        </p>
                      )}
                      {fieldErrors.delivery_thana && (
                        <p className="text-xs text-[#991B1B] mt-1">{fieldErrors.delivery_thana}</p>
                      )}
                    </div>

                    {/* 5. Delivery House / Road / Area */}
                    <div>
                      <label className="text-xs font-bold text-[#1E2530] block mb-1.5">
                        {t('Delivery House #, Road #, Area', 'ডেলিভারি বাড়ি নং, রোড নং, এলাকা')} <span className="text-[#991B1B]">*</span>
                      </label>
                      <input
                        ref={partBStreetInputRef}
                        type="text"
                        value={deliveryAddress.streetAddress}
                        onChange={(e) => {
                          updateDeliveryAddress({ streetAddress: e.target.value });
                          if (fieldErrors.delivery_streetAddress) setFieldErrors(prev => ({ ...prev, delivery_streetAddress: '' }));
                        }}
                        placeholder={t('e.g. House 12, Road 3, Oxygen Mor', 'যেমন: বাড়ি ১২, রোড ৩, অক্সিজেন মোড়')}
                        className={`w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl border ${
                          fieldErrors.delivery_streetAddress ? 'border-red-500 ring-1 ring-red-500/20' : 'border-[#C5CBD4]'
                        } bg-[#FCFBF8] placeholder:text-[#5C6677] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/20 text-[#1E2530]`}
                      />
                      {fieldErrors.delivery_streetAddress && (
                        <p className="text-xs text-[#991B1B] mt-1">{fieldErrors.delivery_streetAddress}</p>
                      )}
                    </div>

                    {/* 4. Delivery Flat / Floor & Nearby Landmark (Optional) */}
                    <div>
                      <label className="text-xs font-bold text-[#1E2530] block mb-1.5">
                        {t('Delivery Flat / Floor & Landmark', 'ডেলিভারি ফ্ল্যাট / তলা ও পরিচিত স্থান')}{' '}
                        <span className="font-normal text-[#5C6677]">({t('Optional', 'ঐচ্ছিক')})</span>
                      </label>
                      <input
                        type="text"
                        value={deliveryAddress.apartmentFloor}
                        onChange={(e) => updateDeliveryAddress({ apartmentFloor: e.target.value })}
                        placeholder={t('e.g. Level 4, Reception Desk', 'যেমন: ৪র্থ তলা, রিসেপশন ডেস্ক')}
                        className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl border border-[#C5CBD4] bg-[#FCFBF8] placeholder:text-[#5C6677] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/20 text-[#1E2530]"
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      ) : (
      /* SECTION 2 (WEBSITE FABRIC + TAILORING): UNCHANGED NATIONWIDE DELIVERY FLOW */
      <div
        id="pickup-delivery-location-section"
        className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-5 sm:p-6 shadow-xs space-y-6"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#DCE0E6]">
          <div>
            <h3 className="text-base font-bold text-[#1E2530] flex items-center gap-2 font-serif-title">
              <MapPin className="w-5 h-5 text-[#2C3A52]" />
              <span>
                {needsPickup
                  ? t('2. Pickup & Delivery Location', '২. পিকআপ ও ডেলিভারি অবস্থান')
                  : t('2. Garment Delivery Address', '২. পোশাক ডেলিভারির ঠিকানা')}
              </span>
            </h3>
            {needsPickup ? (
              <p className="text-xs text-[#434C5E] mt-1">
                {t(
                  `Drop a pin inside the green ${storeRadiusKm.toFixed(1)} km circle so we can send the nearest master tailor or rider to you, then enter your doorstep address.`,
                  `আপনার কাছের মাস্টার দর্জি বা রাইডার পাঠাতে ম্যাপে সবুজ ${toBengaliNumerals(storeRadiusKm.toFixed(1))} কি.মি. বৃত্তের ভেতরে পিন দিন, তারপর ঠিকানা লিখুন।`
                )}
              </p>
            ) : (
              <p className="text-xs text-[#5C6677] mt-1 font-mono tabular-nums">
                {deliveryPolicySummaryText.compactSummary}
              </p>
            )}
          </div>
          <span className={`text-xs font-bold font-mono tabular-nums self-start sm:self-auto shrink-0 ${
            deliveryCharge === 0 ? 'text-emerald-800' : 'text-[#2C3A52]'
          }`}>
            {(() => {
              const tierLabel = deliveryPricing.isChattogramDistrict
                ? getDeliveryTierLabel('chattogram_local', lang)
                : deliveryPricing.isDhakaDistrict
                ? getDeliveryTierLabel('dhaka', lang)
                : `${t(effectiveDeliveryDistrict.nameEn, effectiveDeliveryDistrict.nameBn)} (${getDeliveryTierLabel('outside_dhaka_chattogram', lang)})`;
              return deliveryCharge === 0
                ? `${tierLabel} · ${t('FREE (৳0)', 'ফ্রি (৳০)')}`
                : `${tierLabel} · ${fmtMoney(deliveryCharge)}`;
            })()}
          </span>
        </div>

        {/* PART A: PICKUP LOCATION & DETAILS (or Single Delivery Address when no pickup is needed) */}
        <div className="space-y-4">
          {needsPickup && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="space-y-0.5">
                <h4 className="text-sm font-bold text-[#1E2530]">
                  {t('A. Pickup Location & Contact Details', 'ক. পিকআপ অবস্থান ও যোগাযোগের তথ্য')}
                </h4>
                <p className="text-xs text-[#5C6677] tabular-nums">
                  {isOwnFabric && isSampleRunnerActive
                    ? t(`Own Fabric + Sample Pickup · Within ${storeRadiusKm.toFixed(1)} km green zone`, `নিজস্ব কাপড় + স্যাম্পল পিকআপ · ${toBengaliNumerals(storeRadiusKm.toFixed(1))} কি.মি. সবুজ জোন`)
                    : isSampleRunnerActive
                    ? t(`Sample Garment Pickup (৳0) · Within ${storeRadiusKm.toFixed(1)} km green zone`, `স্যাম্পল পোশাক পিকআপ (৳০) · ${toBengaliNumerals(storeRadiusKm.toFixed(1))} কি.মি. সবুজ জোন`)
                    : t(`Own Fabric Doorstep Pickup · Within ${storeRadiusKm.toFixed(1)} km green zone`, `নিজস্ব কাপড় হোম পিকআপ · ${toBengaliNumerals(storeRadiusKm.toFixed(1))} কি.মি. সবুজ জোন`)}
                </p>
              </div>
              {isSampleRunnerActive && (
                <button
                  type="button"
                  onClick={() => setActiveStep('measurements')}
                  className="text-xs font-semibold text-[#2C3A52] hover:underline cursor-pointer self-start sm:self-auto whitespace-nowrap"
                >
                  {t('Edit Sample Details in Step 2', 'ধাপ ২-এ স্যাম্পল তথ্য পরিবর্তন')}
                </button>
              )}
            </div>
          )}

          {/* Always-Visible Clean Inline Map Preview (Required Pin) */}
          <StoreFreeZoneMap
            mode="customer"
            shopLat={shopLat}
            shopLng={shopLng}
            shopName={shopSettings?.shopName || 'Digital Dorji Workshop'}
            radiusKm={storeRadiusKm}
            zones={enabledAdminZones}
            focusTarget={pickupMapFocusTarget}
            blockOutOfZoneConfirm={needsPickup}
            required={true}
            hasError={showOwnFabricPinError && !pickupMapEval.hasCoordinates}
            selectedLat={pickupAddress.customerLat}
            selectedLng={pickupAddress.customerLng}
            selectedFormattedAddress={pickupAddress.formattedAddress}
            selectedRouteSummary={pickupAddress.routeSummary}
            onSelectLocation={handlePickupMapSelect}
            t={t}
            locationTitleEn={
              needsPickup
                ? 'Pin pickup location · Required'
                : 'Pin delivery location · Required'
            }
            locationTitleBn={
              needsPickup
                ? 'পিকআপ অবস্থান পিন করুন · আবশ্যক'
                : 'ডেলিভারি অবস্থান পিন করুন · আবশ্যক'
            }
            pinTooltipEn={needsPickup ? 'Your pickup spot is here' : 'Your order will be delivered here'}
            pinTooltipBn={needsPickup ? 'আপনার পিকআপ অবস্থান এখানে' : 'আপনার অর্ডারটি এখানে ডেলিভারি হবে'}
            confirmButtonLabelEn={
              needsPickup
                ? 'Confirm Pickup Pin'
                : 'Confirm Delivery Pin'
            }
            confirmButtonLabelBn={
              needsPickup
                ? 'পিকআপ পিন নিশ্চিত করুন'
                : 'ডেলিভারি পিন নিশ্চিত করুন'
            }
            inZoneLabelEn={needsPickup ? 'Pickup Zone' : 'Local Zone'}
            inZoneLabelBn={needsPickup ? 'পিকআপ জোন' : 'লোকাল জোন'}
            inZoneFeeLabelEn={
              needsPickup
                ? isSampleRunnerActive && !isOwnFabric
                  ? 'FREE'
                  : 'Eligible'
                : deliveryCharge === 0
                ? 'FREE (৳0)'
                : `৳${deliveryCharge}`
            }
            inZoneFeeLabelBn={
              needsPickup
                ? isSampleRunnerActive && !isOwnFabric
                  ? 'ফ্রি'
                  : 'প্রযোজ্য'
                : deliveryCharge === 0
                ? 'ফ্রি (৳০)'
                : formatBDT(deliveryCharge, { useBanglaNumerals: true })
            }
            outOfZoneConfirmedLabelEn={
              `${[pickupAddress.area, effectiveDeliveryDistrict.nameEn].filter(Boolean).join(', ')} · ৳${deliveryCharge}`
            }
            outOfZoneConfirmedLabelBn={
              `${[pickupAddress.area, effectiveDeliveryDistrict.nameBn].filter(Boolean).join(', ')} · ${formatBDT(deliveryCharge, { useBanglaNumerals: true })}`
            }
            outOfZoneMessageEn={
              isOwnFabric
                ? `Own-fabric pickup is limited to within ${storeRadiusKm.toFixed(1)} km of our store.`
                : isSampleRunnerActive
                ? `Sample pickup is limited to within ${storeRadiusKm.toFixed(1)} km of our store.`
                : `Delivery fee: ৳${deliveryCharge}`
            }
            outOfZoneMessageBn={
              isOwnFabric
                ? `নিজস্ব কাপড় পিকআপ স্টোরের ${toBengaliNumerals(storeRadiusKm.toFixed(1))} কি.মি. এর মধ্যে সীমাবদ্ধ।`
                : isSampleRunnerActive
                ? `স্যাম্পল পিকআপ স্টোরের ${toBengaliNumerals(storeRadiusKm.toFixed(1))} কি.মি. এর মধ্যে সীমাবদ্ধ।`
                : `ডেলিভারি চার্জ: ${formatBDT(deliveryCharge, { useBanglaNumerals: true })}`
            }
          />

          {/* Out-of-zone alert for Own Fabric or Sample Pickup */}
          {needsPickup && ((pickupMapEval.hasCoordinates && !pickupMapEval.isInsideFreeZone) || (isOwnFabric && !pickupEligibility.eligible) || (showOwnFabricPinError && !pickupMapEval.hasCoordinates && !matchedFreeZone)) && (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2 text-xs text-red-900">
                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <span>
                  {!pickupMapEval.hasCoordinates && !matchedFreeZone
                    ? t(
                        `Please pin your pickup location inside the green ${storeRadiusKm.toFixed(1)} km circle on Google Maps above${isOwnFabric ? ', or switch to Website Fabric + Tailoring for nationwide courier delivery' : ''}.`,
                        `অনুগ্রহ করে উপরের গুগল ম্যাপে সবুজ ${toBengaliNumerals(storeRadiusKm.toFixed(1))} কি.মি. বৃত্তের ভেতরে আপনার পিকআপ অবস্থান পিন করুন${isOwnFabric ? ', অথবা সারাদেশে কুরিয়ার ডেলিভারির জন্য ওয়েবসাইটের কাপড় + সেলাই বেছে নিন' : ''}।`
                      )
                    : t(pickupEligibility.reasonEn, pickupEligibility.reasonBn)}
                </span>
              </div>
              {isOwnFabric && (
                <button
                  type="button"
                  onClick={() => handleSelectFabricSource('shop_fabric')}
                  className="py-2 px-3.5 bg-[#2C3A52] hover:bg-[#1F2A3D] text-[#FCFBF8] rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer shadow-xs whitespace-nowrap shrink-0"
                >
                  <Store className="w-3.5 h-3.5" />
                  <span>{t('Switch to Website Fabric + Tailoring', 'ওয়েবসাইটের কাপড় + সেলাই বেছে নিন')}</span>
                </button>
              )}
            </div>
          )}

          {/* One-click Saved Address Quick-Fill (Signed-in Customers) */}
          {savedAddresses.length > 0 && (
            <div className="p-3 rounded-xl bg-[#F4F1EA] border border-[#DCE0E6] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#1E2530] shrink-0">
                <Bookmark className="w-3.5 h-3.5 text-[#2C3A52]" />
                <span>{t('Fill from Saved Address:', 'সংরক্ষিত ঠিকানা থেকে পূরণ করুন:')}</span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {savedAddresses.map((addr) => (
                  <button
                    key={addr.id}
                    type="button"
                    onClick={() => applySavedAddress(addr, 'pickup')}
                    className="min-h-[34px] px-3 py-1.5 rounded-lg bg-[#FCFBF8] hover:bg-[#2C3A52] text-[#2C3A52] hover:text-[#FCFBF8] border border-[#C5CBD4] hover:border-[#2C3A52] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2C3A52]/40"
                    title={[addr.street, addr.area, addr.district].filter(Boolean).join(', ')}
                  >
                    {addr.label}
                    {addr.area ? ` · ${addr.area}` : ''}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Part A Contact & Address Inputs — Revealed after confirming location on map */}
          {showPartADetails ? (
            <div
              ref={partADetailsRef}
              className="pt-3 border-t border-[#DCE0E6] space-y-3.5 animate-fadeIn"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#1E2530] flex items-center gap-1.5">
                  <Home className="w-3.5 h-3.5 text-[#2C3A52]" />
                  <span>
                    {needsPickup
                      ? t('Enter Pickup Contact & Address Details', 'পিকআপ যোগাযোগ ও বাসার বিস্তারিত ঠিকানা লিখুন')
                      : t('Enter Delivery Contact & Address Details', 'ডেলিভারি যোগাযোগ ও বাসার বিস্তারিত ঠিকানা লিখুন')}
                  </span>
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                {/* Customer Full Name */}
                <div>
                  <label className="text-xs font-bold text-[#1E2530] block mb-1.5">
                    {needsPickup ? t('Pickup Contact Name', 'পিকআপ যোগাযোগকারীর নাম') : t('Full Name', 'আপনার পুরো নাম')} <span className="text-[#991B1B]">*</span>
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-[#5C6677] absolute left-3.5 top-3.5" />
                    <input
                      ref={partANameInputRef}
                      type="text"
                      autoComplete="name"
                      value={pickupAddress.fullName}
                      onChange={(e) => {
                        updatePickupAddress({ fullName: e.target.value });
                        syncSamplePickupAddress({ fullName: e.target.value });
                        if (fieldErrors.fullName) setFieldErrors(prev => ({ ...prev, fullName: '' }));
                      }}
                      placeholder={t('e.g. Tanvir Ahmed', 'যেমন: তানভীর আহমেদ')}
                      className={`w-full pl-10 pr-3.5 py-2.5 sm:py-3 text-sm rounded-xl border ${
                        fieldErrors.fullName ? 'border-red-500 ring-1 ring-red-500/20' : 'border-[#C5CBD4]'
                      } bg-[#FCFBF8] placeholder:text-[#5C6677] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/20 text-[#1E2530] font-medium`}
                    />
                  </div>
                  {fieldErrors.fullName && (
                    <p className="text-xs text-[#991B1B] mt-1">{fieldErrors.fullName}</p>
                  )}
                </div>

                {/* Phone Number */}
                <div>
                  <label className="text-xs font-bold text-[#1E2530] block mb-1.5">
                    {needsPickup ? t('Pickup Mobile Number', 'পিকআপ মোবাইল নম্বর') : t('Mobile Number', 'মোবাইল নম্বর')} <span className="text-[#991B1B]">*</span>
                  </label>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-[#5C6677] absolute left-3.5 top-3.5" />
                    <input
                      type="tel"
                      inputMode="numeric"
                      autoComplete="tel"
                      value={pickupAddress.phone.replace(/\D/g, '').replace(/^880/, '0').slice(0, 11)}
                      onChange={(e) => handlePhoneInputChange(e.target.value)}
                      placeholder="01712345678"
                      maxLength={14}
                      className={`w-full pl-10 pr-3.5 py-2.5 sm:py-3 text-sm rounded-xl border ${
                        fieldErrors.phone ? 'border-red-500 ring-1 ring-red-500/20' : 'border-[#C5CBD4]'
                      } bg-[#FCFBF8] placeholder:text-[#5C6677] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/20 text-[#1E2530] font-mono tabular-nums font-bold`}
                    />
                  </div>
                  {fieldErrors.phone ? (
                    <p className="text-xs text-[#991B1B] mt-1">{fieldErrors.phone}</p>
                  ) : (
                    <p className="text-xs text-[#5C6677] mt-1">
                      {t('SMS updates will be sent to this number', 'এই নম্বরে অর্ডারের আপডেট পাঠানো হবে')}
                    </p>
                  )}
                </div>

                {/* Division Selector */}
                <div>
                  <label className="text-xs font-bold text-[#1E2530] block mb-1.5">
                    {t('Division', 'বিভাগ')} <span className="text-[#991B1B]">*</span>
                  </label>
                  <select
                    value={pickupAddress.division || 'Chattogram'}
                    onChange={(e) => handleDivisionChange(e.target.value)}
                    className="w-full p-2.5 sm:p-3 text-sm rounded-xl border border-[#C5CBD4] bg-[#FCFBF8] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/20 font-semibold cursor-pointer text-[#1E2530]"
                  >
                    {BANGLADESH_DIVISIONS.map(div => (
                      <option key={div.id} value={div.nameEn}>
                        {t(div.nameEn, div.nameBn)}
                      </option>
                    ))}
                  </select>
                </div>

                {/* District Selector */}
                <div>
                  <label className="text-xs font-bold text-[#1E2530] block mb-1.5">
                    {t('District', 'জেলা')} <span className="text-[#991B1B]">*</span>
                  </label>
                  <select
                    value={pickupAddress.district || currentDistrict.id}
                    onChange={(e) => handleDistrictChange(e.target.value)}
                    className="w-full p-2.5 sm:p-3 text-sm rounded-xl border border-[#C5CBD4] bg-[#FCFBF8] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/20 font-semibold cursor-pointer text-[#1E2530]"
                  >
                    {availableDistricts.map(dist => {
                      const distBlocked = isDistrictDisabled(dist.id, shopSettings);
                      return (
                        <option key={dist.id} value={dist.id}>
                          {t(dist.nameEn, dist.nameBn)}
                          {distBlocked ? (lang === 'bn' ? ' (সার্ভিস বন্ধ)' : ' (Unavailable)') : ''}
                        </option>
                      );
                    })}
                  </select>
                </div>

                {/* Thana Selector */}
                <div>
                  <label className="text-xs font-bold text-[#1E2530] block mb-1.5">
                    {t('Thana / Area', 'থানা / এলাকা')} <span className="text-[#991B1B]">*</span>
                  </label>
                  <select
                    value={pickupAddress.thana || ''}
                    onChange={(e) => handleThanaChange(e.target.value)}
                    className={`w-full p-2.5 sm:p-3 text-sm rounded-xl border ${
                      fieldErrors.thana || (showOwnFabricPinError && !pickupMapEval.hasCoordinates && !pickupAddress.thana?.trim())
                        ? 'border-red-500 ring-1 ring-red-500/20'
                        : 'border-[#C5CBD4]'
                    } bg-[#FCFBF8] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/20 font-semibold cursor-pointer text-[#1E2530]`}
                  >
                    <option value="">{t('Select Thana / Area…', 'থানা / এলাকা নির্বাচন করুন…')}</option>
                    {availableThanas.map(tOption => {
                      const thBlocked = isThanaDisabled(currentDistrict.id, tOption.id, shopSettings);
                      return (
                        <option key={tOption.id} value={tOption.id}>
                          {t(tOption.nameEn, tOption.nameBn)}
                          {thBlocked ? (lang === 'bn' ? ' (সার্ভিস বন্ধ)' : ' (Unavailable)') : ''}
                        </option>
                      );
                    })}
                  </select>
                  {pickupMapEval.hasCoordinates && pickupLocationSource === 'pin' ? (
                    <p className="text-xs text-[#166534] font-medium mt-1">
                      {t(
                        'Auto-filled from map pin · You can adjust if needed',
                        'ম্যাপ পিন থেকে স্বয়ংক্রিয়ভাবে পূরণ হয়েছে · প্রয়োজনে পরিবর্তন করতে পারবেন'
                      )}
                    </p>
                  ) : pickupAddress.thana?.trim() ? (
                    <p className="text-xs text-[#2C3A52] font-medium mt-1">
                      {t('Area selected manually.', 'এলাকা ম্যানুয়ালি নির্বাচিত হয়েছে।')}
                    </p>
                  ) : (
                    <p className="text-xs text-[#5C6677] mt-1">
                      {t(
                        'Drop a pin on the map above OR select your Thana / Area to continue.',
                        'এগিয়ে যেতে উপরে ম্যাপে পিন দিন অথবা আপনার থানা / এলাকা নির্বাচন করুন।'
                      )}
                    </p>
                  )}
                  {fieldErrors.thana && (
                    <p className="text-xs text-[#991B1B] mt-1">{fieldErrors.thana}</p>
                  )}
                </div>

                {!pickupAreaAvailability.allowed && (
                  <div className="sm:col-span-2">
                    <AreaUnavailableBanner
                      result={pickupAreaAvailability}
                      lang={lang}
                      contextLabelEn={needsPickup ? 'Pickup Area' : 'Delivery Area'}
                      contextLabelBn={needsPickup ? 'পিকআপ এলাকা' : 'ডেলিভারি এলাকা'}
                    />
                  </div>
                )}

                {/* Street & House Address */}
                <div>
                  <label className="text-xs font-bold text-[#1E2530] block mb-1.5">
                    {t('House #, Road #, Sector / Block', 'রাস্তা ও বাড়ির ঠিকানা')} <span className="text-[#991B1B]">*</span>
                  </label>
                  <input
                    ref={partAStreetInputRef}
                    type="text"
                    value={pickupAddress.streetAddress}
                    onChange={(e) => {
                      updatePickupAddress({ streetAddress: e.target.value });
                      syncSamplePickupAddress({ streetAddress: e.target.value });
                      if (fieldErrors.streetAddress) setFieldErrors(prev => ({ ...prev, streetAddress: '' }));
                    }}
                    placeholder={t('e.g. House 24, Road 5/A, Oxygen', 'যেমন: বাড়ি ২৪, রোড ৫/এ, অক্সিজেন')}
                    className={`w-full p-2.5 sm:p-3 text-sm rounded-xl border ${
                      fieldErrors.streetAddress ? 'border-red-500 ring-1 ring-red-500/20' : 'border-[#C5CBD4]'
                    } bg-[#FCFBF8] placeholder:text-[#5C6677] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/20 text-[#1E2530]`}
                  />
                  {fieldErrors.streetAddress && (
                    <p className="text-xs text-[#991B1B] mt-1">{fieldErrors.streetAddress}</p>
                  )}
                </div>

                {/* Apartment / Flat / Landmark */}
                <div className="sm:col-span-2">
                  <label className="text-xs font-bold text-[#1E2530] block mb-1.5">
                    {t('Apartment / Flat & Nearby Landmark', 'ফ্ল্যাট নম্বর ও পরিচিত স্থান')}
                  </label>
                  <input
                    type="text"
                    value={pickupAddress.apartmentFloor}
                    onChange={(e) => {
                      updatePickupAddress({ apartmentFloor: e.target.value });
                      syncSamplePickupAddress({ apartmentFloor: e.target.value });
                    }}
                    placeholder={t('e.g. Flat 5B (5th Floor), Near Bayazid Link Road', 'যেমন: ফ্ল্যাট ৫বি, বায়েজিদ লিংক রোডের পাশে')}
                    className="w-full p-2.5 sm:p-3 text-sm rounded-xl border border-[#C5CBD4] bg-[#FCFBF8] placeholder:text-[#5C6677] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/20 text-[#1E2530]"
                  />
                </div>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-[#C5CBD4] bg-[#F6F4EF]/70 px-3.5 py-2.5 text-xs text-[#434C5E] flex items-center gap-2">
              <MapPin className="w-3.5 h-3.5 text-[#2C3A52] shrink-0" />
              <span>
                {needsPickup && pickupMapEval.hasCoordinates && !pickupMapEval.isInsideFreeZone
                  ? t(
                      'Move your pin inside the green pickup circle above to enter pickup address details.',
                      'পিকআপ ঠিকানার বিবরণ দিতে উপরের সবুজ বৃত্তের ভেতরে আপনার পিনটি বসান।'
                    )
                  : needsPickup
                  ? t(
                      'Pin your location on the map above first — pickup contact and house fields will open right here.',
                      'প্রথমে উপরের ম্যাপে আপনার অবস্থান পিন করুন — পিকআপ যোগাযোগ ও বাসার ঠিকানার ঘর এখানে খুলে যাবে।'
                    )
                  : t(
                      'Pin your location on the map above first — delivery contact and house fields will open right here.',
                      'প্রথমে উপরের ম্যাপে আপনার অবস্থান পিন করুন — ডেলিভারি যোগাযোগ ও বাসার ঠিকানার ঘর এখানে খুলে যাবে।'
                    )}
              </span>
            </div>
          )}
        </div>

        {/* SAME-AS-PICKUP TICK MARK + COMPACT SYNCED PREVIEW OR SEPARATE DELIVERY FORM */}
        {needsPickup && (
          <div className="pt-5 border-t border-[#DCE0E6] space-y-4">
            {/* Accessible Tick-Mark Option */}
            <label
              htmlFor="delivery-same-as-pickup-checkbox"
              className={`flex items-start gap-3 p-3.5 sm:p-4 rounded-xl border cursor-pointer transition-colors min-h-[48px] ${
                deliverySameAsPickup
                  ? 'bg-[#F6F4EF] border-[#2C3A52]'
                  : 'bg-[#FCFBF8] border-[#C5CBD4] hover:border-[#2C3A52]/60'
              }`}
            >
              <input
                id="delivery-same-as-pickup-checkbox"
                type="checkbox"
                checked={deliverySameAsPickup}
                onChange={(e) => handleToggleSameAsPickup(e.target.checked)}
                className="mt-0.5 h-5 w-5 rounded border-[#9BA3B0] text-[#2C3A52] focus:ring-2 focus:ring-[#2C3A52] cursor-pointer shrink-0 accent-[#2C3A52]"
              />
              <div className="flex-1 min-w-0">
                <span className="text-xs sm:text-sm font-bold text-[#1E2530] block">
                  {t(
                    'Delivery location & details are the same as Pickup',
                    'পিকআপ ও ডেলিভারির অবস্থান এবং তথ্য একই'
                  )}
                </span>
                <span className="text-xs text-[#5C6677] block mt-0.5">
                  {deliverySameAsPickup
                    ? t(
                        'Auto-filled and synced live as you edit Pickup details above. Untick to deliver to a separate location anywhere in Bangladesh.',
                        'উপরে পিকআপ তথ্য দিলে ডেলিভারির তথ্য স্বয়ংক্রিয়ভাবে পূরণ ও আপডেট হবে। আলাদা ঠিকানায় ডেলিভারি নিতে টিক চিহ্নটি সরান।'
                      )
                    : t(
                        'Unticked — enter a separate delivery location and recipient below (anywhere in Bangladesh).',
                        'টিক সরানো হয়েছে — নিচে বাংলাদেশের যেকোনো আলাদা ডেলিভারি ঠিকানা ও প্রাপকের তথ্য দিন।'
                      )}
                </span>
              </div>
            </label>

            {deliverySameAsPickup ? (
              /* SINGLE-ROW COMPACT CONFIRMATION STRIP (No redundant address duplication on mobile) */
              <div className="px-3.5 py-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-emerald-900 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span>
                    {t('Finished garment will be delivered to your Pickup address', 'তৈরি পোশাক আপনার পিকআপ ঠিকানাতেই ডেলিভারি করা হবে')}
                  </span>
                </span>
                <span className="font-mono font-bold text-emerald-800 tabular-nums shrink-0">
                  {t(currentDistrict.nameEn, currentDistrict.nameBn)} ·{' '}
                  {deliveryCharge === 0
                    ? t('FREE (৳0)', 'ফ্রি (৳০)')
                    : `${t('Fee', 'চার্জ')} ${fmtMoney(deliveryCharge)}`}
                </span>
              </div>
            ) : (
              /* PART B: SEPARATE GARMENT DELIVERY LOCATION & DETAILS (ANYWHERE IN BANGLADESH) */
              <div id="separate-delivery-section" className="space-y-4 pt-1">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="space-y-0.5">
                    <h4 className="text-sm font-bold text-[#1E2530]">
                      {t('B. Separate Garment Delivery Location & Details', 'খ. আলাদা পোশাক ডেলিভারির অবস্থান ও তথ্য')}
                    </h4>
                    <p className="text-xs text-[#5C6677] tabular-nums">
                      {t('Available anywhere in Bangladesh', 'বাংলাদেশের যেকোনো স্থানে ডেলিভারি')} ·{' '}
                      {separateDeliveryMapEval.isInsideFreeZone
                        ? t(`Local Rider (${storeRadiusKm.toFixed(1)} km)`, `লোকাল রাইডার (${toBengaliNumerals(storeRadiusKm.toFixed(1))} কি.মি.)`)
                        : deliveryCurrentDistrict.id === 'chattogram'
                        ? t('Chattogram City Delivery', 'চট্টগ্রাম সিটি ডেলিভারি')
                        : t('Nationwide Courier', 'নেশনওয়াইড কুরিয়ার')}{' '}
                      · {deliveryCharge === 0 ? t('৳0 FREE', '৳০ ফ্রি') : fmtMoney(deliveryCharge)}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      updateDeliveryAddress({
                        fullName: pickupAddress.fullName,
                        phone: pickupAddress.phone,
                      });
                      setFieldErrors(prev => ({ ...prev, delivery_fullName: '', delivery_phone: '' }));
                      toast.success(t('Copied name & phone from Pickup.', 'পিকআপ থেকে নাম ও ফোন নম্বর কপি হয়েছে।'));
                    }}
                    className="text-xs font-semibold text-[#2C3A52] hover:underline cursor-pointer self-start sm:self-auto whitespace-nowrap"
                  >
                    {t('Copy Pickup Name & Phone', 'পিকআপের নাম ও নম্বর কপি করুন')}
                  </button>
                </div>

                {/* Optional Map Pin Toggle Bar for Separate Delivery */}
                {/* Always-Visible Clean Map Preview for Separate Delivery (Required Pin, Nationwide Allowed) */}
                <StoreFreeZoneMap
                  mode="customer"
                  shopLat={shopLat}
                  shopLng={shopLng}
                  shopName={shopSettings?.shopName || 'Digital Dorji Workshop'}
                  radiusKm={storeRadiusKm}
                  zones={enabledAdminZones}
                  focusTarget={deliveryMapFocusTarget}
                  blockOutOfZoneConfirm={false}
                  required={true}
                  hasError={showDeliveryPinError && !separateDeliveryMapEval.hasCoordinates}
                  selectedLat={deliveryAddress.customerLat}
                  selectedLng={deliveryAddress.customerLng}
                  selectedFormattedAddress={deliveryAddress.formattedAddress}
                  selectedRouteSummary={deliveryAddress.routeSummary}
                  onSelectLocation={handleDeliveryOnlyMapSelect}
                  t={t}
                  locationTitleEn="Pin delivery location · Required"
                  locationTitleBn="ডেলিভারি অবস্থান পিন করুন · আবশ্যক"
                  pinTooltipEn="Your order will be delivered here"
                  pinTooltipBn="আপনার অর্ডারটি এখানে ডেলিভারি হবে"
                  confirmButtonLabelEn="Confirm Delivery Pin"
                  confirmButtonLabelBn="ডেলিভারি পিন নিশ্চিত করুন"
                  inZoneLabelEn="Local Zone"
                  inZoneLabelBn="লোকাল জোন"
                  inZoneFeeLabelEn={deliveryCharge === 0 ? 'FREE (৳0)' : `৳${deliveryCharge}`}
                  inZoneFeeLabelBn={
                    deliveryCharge === 0
                      ? 'ফ্রি (৳০)'
                      : formatBDT(deliveryCharge, { useBanglaNumerals: true })
                  }
                  outOfZoneConfirmedLabelEn={
                    `${[deliveryAddress.area, deliveryCurrentDistrict.nameEn].filter(Boolean).join(', ')} · ৳${deliveryCharge}`
                  }
                  outOfZoneConfirmedLabelBn={
                    `${[deliveryAddress.area, deliveryCurrentDistrict.nameBn].filter(Boolean).join(', ')} · ${formatBDT(deliveryCharge, { useBanglaNumerals: true })}`
                  }
                />

                {/* One-click Saved Address Quick-Fill for Separate Delivery */}
                {savedAddresses.length > 0 && (
                  <div className="p-3 rounded-xl bg-[#F4F1EA] border border-[#DCE0E6] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#1E2530] shrink-0">
                      <Bookmark className="w-3.5 h-3.5 text-[#2C3A52]" />
                      <span>{t('Fill Delivery from Saved:', 'সংরক্ষিত ঠিকানা থেকে ডেলিভারি:')}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {savedAddresses.map((addr) => (
                        <button
                          key={`del-${addr.id}`}
                          type="button"
                          onClick={() => applySavedAddress(addr, 'delivery')}
                          className="min-h-[34px] px-3 py-1.5 rounded-lg bg-[#FCFBF8] hover:bg-[#2C3A52] text-[#2C3A52] hover:text-[#FCFBF8] border border-[#C5CBD4] hover:border-[#2C3A52] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2C3A52]/40"
                          title={[addr.street, addr.area, addr.district].filter(Boolean).join(', ')}
                        >
                          {addr.label}
                          {addr.area ? ` · ${addr.area}` : ''}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Separate Delivery Contact & Address Inputs — Directly open for nationwide entry */}
                {showPartBDetails && (
                  <div
                    ref={partBDetailsRef}
                    className="pt-3 border-t border-[#DCE0E6] space-y-3.5 animate-fadeIn"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                      <h5 className="text-xs sm:text-sm font-bold text-[#1E2530] flex items-center gap-2">
                        <Home className="w-4 h-4 text-[#2C3A52]" />
                        <span>
                          {t('Separate Delivery Recipient & House Details', 'আলাদা ডেলিভারি প্রাপক ও বাসার বিবরণ')}
                        </span>
                      </h5>
                      {deliveryAddress.area && (
                        <span className="text-xs font-semibold text-[#5C6677] truncate max-w-[240px]">
                          {t('Selected area:', 'নির্বাচিত এলাকা:')}{' '}
                          <strong className="text-[#1E2530]">{deliveryAddress.area}</strong>
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                      {/* Delivery Full Name */}
                      <div>
                        <label className="text-xs font-bold text-[#1E2530] block mb-1.5">
                          {t('Delivery Recipient Name', 'ডেলিভারি প্রাপকের নাম')} <span className="text-[#991B1B]">*</span>
                        </label>
                        <div className="relative">
                          <User className="w-4 h-4 text-[#5C6677] absolute left-3.5 top-3.5" />
                          <input
                            ref={partBNameInputRef}
                            type="text"
                            autoComplete="name"
                            value={deliveryAddress.fullName}
                            onChange={(e) => {
                              updateDeliveryAddress({ fullName: e.target.value });
                              if (fieldErrors.delivery_fullName) setFieldErrors(prev => ({ ...prev, delivery_fullName: '' }));
                            }}
                            placeholder={t('e.g. Tanvir Ahmed (Office)', 'যেমন: তানভীর আহমেদ (অফিস)')}
                            className={`w-full pl-10 pr-3.5 py-2.5 sm:py-3 text-sm rounded-xl border ${
                              fieldErrors.delivery_fullName ? 'border-red-500 ring-1 ring-red-500/20' : 'border-[#C5CBD4]'
                            } bg-[#FCFBF8] placeholder:text-[#5C6677] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/20 text-[#1E2530] font-medium`}
                          />
                        </div>
                        {fieldErrors.delivery_fullName && (
                          <p className="text-xs text-[#991B1B] mt-1">{fieldErrors.delivery_fullName}</p>
                        )}
                      </div>

                      {/* Delivery Phone Number */}
                      <div>
                        <label className="text-xs font-bold text-[#1E2530] block mb-1.5">
                          {t('Delivery Mobile Number', 'ডেলিভারি মোবাইল নম্বর')} <span className="text-[#991B1B]">*</span>
                        </label>
                        <div className="relative">
                          <Phone className="w-4 h-4 text-[#5C6677] absolute left-3.5 top-3.5" />
                          <input
                            type="tel"
                            inputMode="numeric"
                            autoComplete="tel"
                            value={deliveryAddress.phone.replace(/\D/g, '').replace(/^880/, '0').slice(0, 11)}
                            onChange={(e) => handleDeliveryPhoneInputChange(e.target.value)}
                            placeholder="01712345678"
                            maxLength={14}
                            className={`w-full pl-10 pr-3.5 py-2.5 sm:py-3 text-sm rounded-xl border ${
                              fieldErrors.delivery_phone ? 'border-red-500 ring-1 ring-red-500/20' : 'border-[#C5CBD4]'
                            } bg-[#FCFBF8] placeholder:text-[#5C6677] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/20 text-[#1E2530] font-mono tabular-nums font-bold`}
                          />
                        </div>
                        {fieldErrors.delivery_phone && (
                          <p className="text-xs text-[#991B1B] mt-1">{fieldErrors.delivery_phone}</p>
                        )}
                      </div>

                      {/* Delivery Division */}
                      <div>
                        <label className="text-xs font-bold text-[#1E2530] block mb-1.5">
                          {t('Delivery Division', 'ডেলিভারি বিভাগ')} <span className="text-[#991B1B]">*</span>
                        </label>
                        <select
                          value={deliveryAddress.division || 'Chattogram'}
                          onChange={(e) => handleDeliveryDivisionChange(e.target.value)}
                          className="w-full p-2.5 sm:p-3 text-sm rounded-xl border border-[#C5CBD4] bg-[#FCFBF8] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/20 font-semibold cursor-pointer text-[#1E2530]"
                        >
                          {BANGLADESH_DIVISIONS.map(div => (
                            <option key={div.id} value={div.nameEn}>
                              {t(div.nameEn, div.nameBn)}
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* Delivery District */}
                      <div>
                        <label className="text-xs font-bold text-[#1E2530] block mb-1.5">
                          {t('Delivery District', 'ডেলিভারি জেলা')} <span className="text-[#991B1B]">*</span>
                        </label>
                        <select
                          value={deliveryAddress.district || deliveryCurrentDistrict.id}
                          onChange={(e) => handleDeliveryDistrictChange(e.target.value)}
                          className="w-full p-2.5 sm:p-3 text-sm rounded-xl border border-[#C5CBD4] bg-[#FCFBF8] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/20 font-semibold cursor-pointer text-[#1E2530]"
                        >
                          {deliveryAvailableDistricts.map(dist => {
                            const distBlocked = isDistrictDisabled(dist.id, shopSettings);
                            return (
                              <option key={dist.id} value={dist.id}>
                                {t(dist.nameEn, dist.nameBn)}
                                {distBlocked ? (lang === 'bn' ? ' (সার্ভিস বন্ধ)' : ' (Unavailable)') : ''}
                              </option>
                            );
                          })}
                        </select>
                      </div>

                      {/* Delivery Thana */}
                      <div>
                        <label className="text-xs font-bold text-[#1E2530] block mb-1.5">
                          {t('Delivery Thana / Area', 'ডেলিভারি থানা / এলাকা')} <span className="text-[#991B1B]">*</span>
                        </label>
                        <select
                          value={deliveryAddress.thana || ''}
                          onChange={(e) => handleDeliveryThanaChange(e.target.value)}
                          className={`w-full p-2.5 sm:p-3 text-sm rounded-xl border ${
                            fieldErrors.delivery_thana || (showDeliveryPinError && !separateDeliveryMapEval.hasCoordinates && !deliveryAddress.thana?.trim())
                              ? 'border-red-500 ring-1 ring-red-500/20'
                              : 'border-[#C5CBD4]'
                          } bg-[#FCFBF8] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/20 font-semibold cursor-pointer text-[#1E2530]`}
                        >
                          <option value="">{t('Select Thana / Area…', 'থানা / এলাকা নির্বাচন করুন…')}</option>
                          {deliveryAvailableThanas.map(tOption => {
                            const thBlocked = isThanaDisabled(deliveryCurrentDistrict.id, tOption.id, shopSettings);
                            return (
                              <option key={tOption.id} value={tOption.id}>
                                {t(tOption.nameEn, tOption.nameBn)}
                                {thBlocked ? (lang === 'bn' ? ' (সার্ভিস বন্ধ)' : ' (Unavailable)') : ''}
                              </option>
                            );
                          })}
                        </select>
                        {separateDeliveryMapEval.hasCoordinates && deliveryLocationSource === 'pin' ? (
                          <p className="text-xs text-[#166534] font-medium mt-1">
                            {t(
                              'Auto-filled from map pin · You can adjust if needed',
                              'ম্যাপ পিন থেকে স্বয়ংক্রিয়ভাবে পূরণ হয়েছে · প্রয়োজনে পরিবর্তন করতে পারবেন'
                            )}
                          </p>
                        ) : deliveryAddress.thana?.trim() ? (
                          <p className="text-xs text-[#2C3A52] font-medium mt-1">
                            {t('Area selected manually.', 'এলাকা ম্যানুয়ালি নির্বাচিত হয়েছে।')}
                          </p>
                        ) : (
                          <p className="text-xs text-[#5C6677] mt-1">
                            {t(
                              'Drop a pin on the map above OR select your Thana / Area to continue.',
                              'এগিয়ে যেতে উপরে ম্যাপে পিন দিন অথবা আপনার থানা / এলাকা নির্বাচন করুন।'
                            )}
                          </p>
                        )}
                        {fieldErrors.delivery_thana && (
                          <p className="text-xs text-[#991B1B] mt-1">{fieldErrors.delivery_thana}</p>
                        )}
                      </div>

                      {!deliveryAreaAvailability.allowed && (
                        <div className="sm:col-span-2">
                          <AreaUnavailableBanner
                            result={deliveryAreaAvailability}
                            lang={lang}
                            contextLabelEn="Separate Delivery Area"
                            contextLabelBn="আলাদা ডেলিভারি এলাকা"
                          />
                        </div>
                      )}

                      {/* Delivery Street & House Address */}
                      <div>
                        <label className="text-xs font-bold text-[#1E2530] block mb-1.5">
                          {t('Delivery House #, Road #, Sector / Block', 'ডেলিভারি রাস্তা ও বাড়ির ঠিকানা')} <span className="text-[#991B1B]">*</span>
                        </label>
                        <input
                          ref={partBStreetInputRef}
                          type="text"
                          value={deliveryAddress.streetAddress}
                          onChange={(e) => {
                            updateDeliveryAddress({ streetAddress: e.target.value });
                            if (fieldErrors.delivery_streetAddress) setFieldErrors(prev => ({ ...prev, delivery_streetAddress: '' }));
                          }}
                          placeholder={t('e.g. House 12, Road 7, Dhanmondi', 'যেমন: বাড়ি ১২, রোড ৭, ধানমন্ডি')}
                          className={`w-full p-2.5 sm:p-3 text-sm rounded-xl border ${
                            fieldErrors.delivery_streetAddress ? 'border-red-500 ring-1 ring-red-500/20' : 'border-[#C5CBD4]'
                          } bg-[#FCFBF8] placeholder:text-[#5C6677] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/20 text-[#1E2530]`}
                        />
                        {fieldErrors.delivery_streetAddress && (
                          <p className="text-xs text-[#991B1B] mt-1">{fieldErrors.delivery_streetAddress}</p>
                        )}
                      </div>

                      {/* Delivery Apartment / Flat / Landmark */}
                      <div className="sm:col-span-2">
                        <label className="text-xs font-bold text-[#1E2530] block mb-1.5">
                          {t('Delivery Apartment / Flat & Nearby Landmark', 'ডেলিভারি ফ্ল্যাট নম্বর ও পরিচিত স্থান')}
                        </label>
                        <input
                          type="text"
                          value={deliveryAddress.apartmentFloor}
                          onChange={(e) => updateDeliveryAddress({ apartmentFloor: e.target.value })}
                          placeholder={t('e.g. Level 4, Reception Desk, Near City Centre', 'যেমন: ৪র্থ তলা, রিসেপশন ডেস্ক, সিটি সেন্টারের পাশে')}
                          className="w-full p-2.5 sm:p-3 text-sm rounded-xl border border-[#C5CBD4] bg-[#FCFBF8] placeholder:text-[#5C6677] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/20 text-[#1E2530]"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
      )}

      {isFormAreaBlocked && (
        <AreaUnavailableBanner
          result={blockedFormAreaResult}
          lang={lang}
        />
      )}

      {/* Navigation Footer (Desktop) */}
      <div className="hidden md:flex items-center justify-between pt-4">
        <button
          onClick={() => {
            setActiveStep('measurements');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          className="px-5 py-3 rounded-xl border border-[#C5CBD4] bg-[#FCFBF8] hover:bg-[#EFECE6] text-[#1E2530] text-sm font-bold flex items-center gap-2 transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{t('Back to Fit & Size', 'মাপ ও সাইজে ফিরে যান')}</span>
        </button>

        <button
          onClick={validateAndProceed}
          disabled={isFormAreaBlocked}
          className="px-7 py-3.5 bg-[#2C3A52] hover:bg-[#1F2A3D] disabled:opacity-50 disabled:cursor-not-allowed text-[#FCFBF8] rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 transition-all shadow-xs cursor-pointer"
        >
          <span>
            {isFormAreaBlocked
              ? t('Service Unavailable in Selected Area', 'নির্বাচিত এলাকায় সার্ভিস বন্ধ রয়েছে')
              : t('Proceed to Review & Checkout', 'রিভিউ ও পেমেন্টে যান')}
          </span>
          {!isFormAreaBlocked && <ArrowRight className="w-4 h-4" />}
        </button>
      </div>

      <MobileBottomActionBar
        step="pickup_details"
        onNext={validateAndProceed}
      />
    </div>
  );
};
