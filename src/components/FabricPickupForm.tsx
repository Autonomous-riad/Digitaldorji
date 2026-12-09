import React, { useState, useMemo, useEffect } from 'react';
import { useTailor } from '../context/TailorContext';
import { useAuth } from '../context/AuthContext';
import { customerApi } from '../services/api';
import { 
  BANGLADESH_DIVISIONS, 
  BANGLADESH_64_DISTRICTS, 
  getThanasForDistrict, 
  getDeliveryChargeForDistrict 
} from '../data/bangladeshGeo';
import { DIGITAL_FABRICS_DATA } from '../data/fabrics';
import { 
  OXYGEN_CHATTOGRAM_ZONES, 
  validatePickupEligibility, 
  DEFAULT_SHOP_LAT,
  DEFAULT_SHOP_LNG,
  DEFAULT_SERVICE_RADIUS_KM,
  evaluateStoreFreeZone,
  findMatchingFreePickupZone,
  findMatchingConfiguredZone,
  resolveZoneDeliveryFee
} from '../utils/geoDistance';
import { FabricProduct } from '../types/tailor';
import { getFabricAvailabilityStatus } from '../utils/stockAvailability';
import { MobileBottomActionBar } from './MobileBottomActionBar';
import { StoreFreeZoneMap, StoreFreeZoneSelection } from './maps/StoreFreeZoneMap';
import { PickupAddressSchema, formatZodErrors, formatBDPhoneInput, normalizeBDPhone } from '../utils/validation';
import { toast } from 'sonner';
import { 
  Truck, 
  ArrowLeft, 
  ArrowRight, 
  Layers, 
  Scissors, 
  Check, 
  Store, 
  Home, 
  MapPin, 
  Phone, 
  User,
  Calendar,
  Clock,
  AlertTriangle,
  Search,
  X,
  Sparkles,
  Camera,
  Upload,
  Bookmark
} from 'lucide-react';
import { countFacetValues, toggleArrayValue } from '../utils/facetedFilter';

export const FabricPickupForm: React.FC = () => {
  const { 
    t, 
    activeGarment, 
    fabrics,
    shopSettings,
    fabricDetails, 
    updateFabricDetails, 
    selectedShopFabric,
    selectShopFabric,
    pickupAddress, 
    updatePickupAddress, 
    deliverySameAsPickup,
    setDeliverySameAsPickup,
    deliveryAddress,
    updateDeliveryAddress,
    measurementMethod,
    referenceClothDetails,
    updateReferenceClothDetails,
    setActiveStep, 
    calculatePricing 
  } = useTailor();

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
  const [showFabricPicker, setShowFabricPicker] = useState(!selectedShopFabric);
  const [pickerSearch, setPickerSearch] = useState('');
  const [pickerMaterials, setPickerMaterials] = useState<string[]>([]);
  const [pickerColors, setPickerColors] = useState<string[]>([]);
  const [pickerRecommendedOnly, setPickerRecommendedOnly] = useState(false);
  const [pickerInStockOnly, setPickerInStockOnly] = useState(true);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [showOwnFabricPinError, setShowOwnFabricPinError] = useState(false);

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

  const catalogFabrics = fabrics && fabrics.length > 0 ? fabrics : DIGITAL_FABRICS_DATA;

  if (!activeGarment) {
    return (
      <div className="text-center py-12 bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] max-w-lg mx-auto">
        <p className="text-sm text-[#434C5E]">{t('Please select a garment first.', 'অনুগ্রহ করে প্রথমে একটি পোশাক বেছে নিন।')}</p>
        <button
          onClick={() => setActiveStep('catalog')}
          className="mt-4 px-5 py-2.5 bg-[#2C3A52] hover:bg-[#1F2A3D] text-[#FCFBF8] rounded-xl text-xs font-bold cursor-pointer transition-colors"
        >
          {t('Back to Catalog', 'ক্যাটালগে ফিরে যান')}
        </button>
      </div>
    );
  }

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

  const isOwnFabric = fabricDetails.fabricSource === 'customer_provided';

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

  const pickupMapEval = useMemo(
    () =>
      evaluateStoreFreeZone(
        pickupAddress.customerLat,
        pickupAddress.customerLng,
        shopLat,
        shopLng,
        storeRadiusKm
      ),
    [pickupAddress.customerLat, pickupAddress.customerLng, shopLat, shopLng, storeRadiusKm]
  );

  const separateDeliveryMapEval = useMemo(
    () =>
      evaluateStoreFreeZone(
        deliveryAddress.customerLat,
        deliveryAddress.customerLng,
        shopLat,
        shopLng,
        storeRadiusKm
      ),
    [deliveryAddress.customerLat, deliveryAddress.customerLng, shopLat, shopLng, storeRadiusKm]
  );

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
          reasonBn: `পিন করা অবস্থান আমাদের স্টোর থেকে ${pickupMapEval.distanceKm.toFixed(2)} কি.মি. দূরে — ${pickupMapEval.radiusKm.toFixed(1)} কি.মি. পিকআপ জোনের ভেতরে।`,
        };
      }
      return {
        eligible: false,
        distanceKm: pickupMapEval.distanceKm,
        maxRadiusKm: pickupMapEval.radiusKm,
        zoneNameEn: pickupAddress.area,
        zoneNameBn: pickupAddress.area,
        reasonEn: `Pinned pickup location is ${pickupMapEval.distanceKm.toFixed(2)} km from our store, outside the ${pickupMapEval.radiusKm.toFixed(1)} km pickup circle. Choose Website Fabric + Tailoring for courier delivery.`,
        reasonBn: `পিন করা পিকআপ অবস্থান আমাদের স্টোর থেকে ${pickupMapEval.distanceKm.toFixed(2)} কি.মি. দূরে, যা ${pickupMapEval.radiusKm.toFixed(1)} কি.মি. পিকআপ জোনের বাইরে। কুরিয়ার ডেলিভারির জন্য ওয়েবসাইটের কাপড় + সেলাই বেছে নিন।`,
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
      zoneId: pickupAddress.oxygenZoneId,
      shopLat,
      shopLng,
      maxRadiusKm: storeRadiusKm,
    });
  }, [pickupMapEval, matchedFreeZone, pickupAddress, shopLat, shopLng, storeRadiusKm]);

  const fallbackDeliveryCharge = getDeliveryChargeForDistrict(
    effectiveDeliveryDistrict.id,
    effectiveDeliveryMapEval.distanceKm ?? effectiveDeliveryAddr.distanceFromShopKm,
    storeRadiusKm,
    {
      localPickupFee: shopSettings?.localPickupFee,
      chattogramCityDeliveryFee: shopSettings?.chattogramCityDeliveryFee,
      nationwideCourierFee: shopSettings?.nationwideCourierFee,
      standardPickupFee: shopSettings?.standardPickupFee
    }
  );
  const configuredLocalFee = Math.max(0, shopSettings?.localPickupFee ?? 60);
  const localOrFallbackFee = effectiveDeliveryMapEval.isInsideFreeZone
    ? configuredLocalFee
    : fallbackDeliveryCharge;
  const rawDeliveryCharge = shopSettings?.standardPickupFee === 0
    ? 0
    : matchedConfiguredZone
    ? resolveZoneDeliveryFee(matchedConfiguredZone, localOrFallbackFee)
    : localOrFallbackFee;
  const currentPricing = calculatePricing();
  const deliveryCharge = currentPricing?.doorstepPickupFee ?? rawDeliveryCharge;

  // Faceted in-flow fabric picker computations
  const pickerMaterialFacets = useMemo(() => {
    const counts = countFacetValues(catalogFabrics, (f) => [(f.materialCategory || '').toLowerCase()]);
    return Array.from(counts.entries())
      .map(([key, count]) => ({
        key,
        label: key.replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
        count,
      }))
      .sort((a, b) => b.count - a.count);
  }, [catalogFabrics]);

  const pickerColorFacets = useMemo(() => {
    const seen = new Map<string, string>();
    catalogFabrics.forEach((f) => {
      if (f.colorHex && !seen.has(f.colorHex)) {
        seen.set(f.colorHex, f.colorName || f.colorHex);
      }
    });
    return Array.from(seen.entries()).map(([hex, name]) => ({ hex, name }));
  }, [catalogFabrics]);

  const filteredPickerFabrics = useMemo(() => {
    const q = pickerSearch.trim().toLowerCase();
    return catalogFabrics
      .filter((fab) => {
        const availGaz = fab.stockGaz !== undefined ? fab.stockGaz : 85;
        const inStock = fab.inStock !== false && availGaz > 0;
        if (pickerInStockOnly && !inStock) return false;
        if (pickerRecommendedOnly && !fab.suitableGarmentIds.includes(activeGarment.id)) return false;
        if (
          pickerMaterials.length > 0 &&
          !pickerMaterials.includes((fab.materialCategory || '').toLowerCase())
        ) {
          return false;
        }
        if (pickerColors.length > 0 && !pickerColors.includes(fab.colorHex)) return false;
        if (q) {
          const hit =
            (fab.nameEn || '').toLowerCase().includes(q) ||
            (fab.nameBn || '').toLowerCase().includes(q) ||
            (fab.colorName || '').toLowerCase().includes(q) ||
            (fab.materialComposition || '').toLowerCase().includes(q) ||
            (fab.pattern || '').toLowerCase().includes(q);
          if (!hit) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const aSuit = a.suitableGarmentIds.includes(activeGarment.id) ? 1 : 0;
        const bSuit = b.suitableGarmentIds.includes(activeGarment.id) ? 1 : 0;
        if (bSuit !== aSuit) return bSuit - aSuit;
        return (b.featured ? 1 : 0) - (a.featured ? 1 : 0);
      });
  }, [
    catalogFabrics,
    activeGarment.id,
    pickerSearch,
    pickerMaterials,
    pickerColors,
    pickerRecommendedOnly,
    pickerInStockOnly,
  ]);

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
        pickupDate: merged.pickupDate || new Date(Date.now() + 86400000).toISOString().split('T')[0],
        pickupSlot: merged.pickupSlot || 'morning',
        customerLat: merged.customerLat,
        customerLng: merged.customerLng,
        distanceFromShopKm: merged.distanceFromShopKm,
      },
    });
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
    },
    target: 'pickup' | 'delivery'
  ) => {
    const rawDistrict = (addr.district || 'chattogram').trim().toLowerCase();
    const matchedDistrict =
      BANGLADESH_64_DISTRICTS.find(
        (d) =>
          d.id.toLowerCase() === rawDistrict ||
          d.nameEn.toLowerCase() === rawDistrict ||
          rawDistrict.includes(d.nameEn.toLowerCase())
      ) || BANGLADESH_64_DISTRICTS.find((d) => d.id === 'chattogram') || BANGLADESH_64_DISTRICTS[0];

    const thanas = getThanasForDistrict(matchedDistrict.id);
    const rawThana = (addr.thana || '').trim().toLowerCase();
    const matchedThana =
      thanas.find(
        (th) =>
          th.id.toLowerCase() === rawThana ||
          th.nameEn.toLowerCase() === rawThana ||
          (rawThana && th.nameEn.toLowerCase().includes(rawThana))
      ) || thanas[0];

    const rawArea = (addr.area || '').trim();
    const matchedOxygen =
      matchedDistrict.id === 'chattogram'
        ? OXYGEN_CHATTOGRAM_ZONES.find((z) => {
            const haystack = `${rawArea} ${addr.street || ''} ${rawThana}`.toLowerCase();
            return (
              z.nameEn.toLowerCase().includes(rawArea.toLowerCase()) ||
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
    const patch: Partial<typeof pickupAddress> = {
      fullName: currentTarget.fullName?.trim() ? currentTarget.fullName : user?.name || currentTarget.fullName,
      phone: currentTarget.phone?.trim()
        ? currentTarget.phone
        : user?.phone
        ? normalizeBDPhone(user.phone)
        : currentTarget.phone,
      division: matchedDistrict.divisionEn,
      district: matchedDistrict.id,
      thana: matchedThana?.id || addr.thana || '',
      area: rawArea || matchedThana?.nameEn || '',
      streetAddress: addr.street || '',
      apartmentFloor: addr.landmark || '',
      oxygenZoneId: matchedOxygen?.id,
      freePickupZoneId: matchedFree?.id,
    };

    if (target === 'pickup') {
      updatePickupAddress(patch);
      syncSamplePickupAddress(patch);
      setShowOwnFabricPinError(false);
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
    } else {
      updateDeliveryAddress(patch);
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
    }
  };

  const handleDivisionChange = (newDiv: string) => {
    const districtsInDiv = BANGLADESH_64_DISTRICTS.filter(d => d.divisionEn.toLowerCase() === newDiv.toLowerCase());
    const firstDistrict = districtsInDiv[0] || BANGLADESH_64_DISTRICTS[0];
    const thanas = getThanasForDistrict(firstDistrict.id);
    const firstThana = thanas[0] || { id: '', nameEn: '', nameBn: '' };
    const matched = findMatchingFreePickupZone(shopSettings?.freePickupZones, {
      oxygenZoneId: firstDistrict.id === 'chattogram' ? 'oxygen_mor' : undefined,
      district: firstDistrict.id,
      thana: firstThana.id,
      area: firstThana.nameEn,
    });

    const patch = {
      division: newDiv,
      district: firstDistrict.id,
      thana: firstThana.id,
      area: firstThana.nameEn,
      freePickupZoneId: matched?.id,
      oxygenZoneId: firstDistrict.id === 'chattogram' ? 'oxygen_mor' : undefined,
      customerLat: firstDistrict.id === 'chattogram' ? DEFAULT_SHOP_LAT : undefined,
      customerLng: firstDistrict.id === 'chattogram' ? DEFAULT_SHOP_LNG : undefined,
      distanceFromShopKm: firstDistrict.id === 'chattogram' ? 0.2 : 12.0,
    };
    updatePickupAddress(patch);
    syncSamplePickupAddress(patch);
    if (fieldErrors.division || fieldErrors.district || fieldErrors.thana) {
      setFieldErrors(prev => ({ ...prev, division: '', district: '', thana: '' }));
    }
  };

  const handleDistrictChange = (newDistrictId: string) => {
    const thanas = getThanasForDistrict(newDistrictId);
    const firstThana = thanas[0] || { id: '', nameEn: '', nameBn: '' };
    const matched = findMatchingFreePickupZone(shopSettings?.freePickupZones, {
      oxygenZoneId: newDistrictId === 'chattogram' ? 'oxygen_mor' : undefined,
      district: newDistrictId,
      thana: firstThana.id,
      area: firstThana.nameEn,
    });

    const patch = {
      district: newDistrictId,
      thana: firstThana.id,
      area: firstThana.nameEn,
      freePickupZoneId: matched?.id,
      oxygenZoneId: newDistrictId === 'chattogram' ? 'oxygen_mor' : undefined,
      customerLat: newDistrictId === 'chattogram' ? DEFAULT_SHOP_LAT : undefined,
      customerLng: newDistrictId === 'chattogram' ? DEFAULT_SHOP_LNG : undefined,
      distanceFromShopKm: newDistrictId === 'chattogram' ? 0.2 : 12.0,
    };
    updatePickupAddress(patch);
    syncSamplePickupAddress(patch);
    if (fieldErrors.district || fieldErrors.thana) {
      setFieldErrors(prev => ({ ...prev, district: '', thana: '' }));
    }
  };

  const handleThanaChange = (newThanaId: string) => {
    const thanaObj = availableThanas.find(t => t.id === newThanaId);
    const matchedZone = OXYGEN_CHATTOGRAM_ZONES.find(z => z.thanaId === newThanaId);
    const matchedFree = findMatchingFreePickupZone(shopSettings?.freePickupZones, {
      oxygenZoneId: matchedZone?.id,
      district: currentDistrict.id,
      thana: newThanaId,
      area: thanaObj ? thanaObj.nameEn : newThanaId,
    });
    const patch = {
      thana: newThanaId,
      area: thanaObj ? thanaObj.nameEn : newThanaId,
      freePickupZoneId: matchedFree?.id,
      oxygenZoneId: matchedZone ? matchedZone.id : undefined,
      customerLat: matchedZone ? matchedZone.lat : undefined,
      customerLng: matchedZone ? matchedZone.lng : undefined,
      distanceFromShopKm: matchedZone ? matchedZone.approxDistanceKm : 12.0,
    };
    updatePickupAddress(patch);
    syncSamplePickupAddress(patch);
    if (fieldErrors.thana) {
      setFieldErrors(prev => ({ ...prev, thana: '' }));
    }
  };

  const handleToggleSameAsPickup = (checked: boolean) => {
    setDeliverySameAsPickup(checked);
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
        t(
          'Separate delivery enabled — enter delivery details and pin anywhere in Bangladesh.',
          'আলাদা ডেলিভারি অপশন চালু হয়েছে — বাংলাদেশের যেকোনো ঠিকানা ও ম্যাপ পিন দিন।'
        )
      );
    }
  };

  const handlePickupMapSelect = (sel: StoreFreeZoneSelection) => {
    setShowOwnFabricPinError(false);
    // Keep customer-entered street/area/district fields separate from GPS & pin coordinates.
    // Only prefill streetAddress or area when chosen via Places Autocomplete and the field is currently blank.
    const nextStreet =
      sel.source === 'place_autocomplete' && !pickupAddress.streetAddress?.trim() && sel.formattedAddress
        ? sel.formattedAddress
        : pickupAddress.streetAddress;
    const nextArea =
      sel.source === 'place_autocomplete' && !pickupAddress.area?.trim() && sel.displayName
        ? sel.displayName
        : pickupAddress.area;

    const patch = {
      customerLat: sel.lat,
      customerLng: sel.lng,
      distanceFromShopKm: sel.distanceKm,
      area: nextArea,
      streetAddress: nextStreet,
      freePickupZoneId: undefined,
      oxygenZoneId: undefined,
    };
    updatePickupAddress(patch);
    syncSamplePickupAddress(patch);
  };

  const handleDeliveryOnlyMapSelect = (sel: StoreFreeZoneSelection) => {
    const nextStreet =
      sel.source === 'place_autocomplete' && !deliveryAddress.streetAddress?.trim() && sel.formattedAddress
        ? sel.formattedAddress
        : deliveryAddress.streetAddress;
    const nextArea =
      sel.source === 'place_autocomplete' && !deliveryAddress.area?.trim() && sel.displayName
        ? sel.displayName
        : deliveryAddress.area;

    updateDeliveryAddress({
      customerLat: sel.lat,
      customerLng: sel.lng,
      distanceFromShopKm: sel.distanceKm,
      area: nextArea,
      streetAddress: nextStreet,
      freePickupZoneId: undefined,
      oxygenZoneId: undefined,
    });
  };

  const handleDeliveryDivisionChange = (newDiv: string) => {
    const districtsInDiv = BANGLADESH_64_DISTRICTS.filter(d => d.divisionEn.toLowerCase() === newDiv.toLowerCase());
    const firstDistrict = districtsInDiv[0] || BANGLADESH_64_DISTRICTS[0];
    const thanas = getThanasForDistrict(firstDistrict.id);
    const firstThana = thanas[0] || { id: '', nameEn: '', nameBn: '' };
    const matched = findMatchingFreePickupZone(shopSettings?.freePickupZones, {
      oxygenZoneId: firstDistrict.id === 'chattogram' ? 'oxygen_mor' : undefined,
      district: firstDistrict.id,
      thana: firstThana.id,
      area: firstThana.nameEn,
    });

    updateDeliveryAddress({
      division: newDiv,
      district: firstDistrict.id,
      thana: firstThana.id,
      area: firstThana.nameEn,
      freePickupZoneId: matched?.id,
      oxygenZoneId: firstDistrict.id === 'chattogram' ? 'oxygen_mor' : undefined,
      customerLat: firstDistrict.id === 'chattogram' ? DEFAULT_SHOP_LAT : undefined,
      customerLng: firstDistrict.id === 'chattogram' ? DEFAULT_SHOP_LNG : undefined,
      distanceFromShopKm: firstDistrict.id === 'chattogram' ? 0.2 : 12.0,
    });
    setFieldErrors(prev => ({ ...prev, delivery_division: '', delivery_district: '', delivery_thana: '' }));
  };

  const handleDeliveryDistrictChange = (newDistrictId: string) => {
    const thanas = getThanasForDistrict(newDistrictId);
    const firstThana = thanas[0] || { id: '', nameEn: '', nameBn: '' };
    const matched = findMatchingFreePickupZone(shopSettings?.freePickupZones, {
      oxygenZoneId: newDistrictId === 'chattogram' ? 'oxygen_mor' : undefined,
      district: newDistrictId,
      thana: firstThana.id,
      area: firstThana.nameEn,
    });

    updateDeliveryAddress({
      district: newDistrictId,
      thana: firstThana.id,
      area: firstThana.nameEn,
      freePickupZoneId: matched?.id,
      oxygenZoneId: newDistrictId === 'chattogram' ? 'oxygen_mor' : undefined,
      customerLat: newDistrictId === 'chattogram' ? DEFAULT_SHOP_LAT : undefined,
      customerLng: newDistrictId === 'chattogram' ? DEFAULT_SHOP_LNG : undefined,
      distanceFromShopKm: newDistrictId === 'chattogram' ? 0.2 : 12.0,
    });
    setFieldErrors(prev => ({ ...prev, delivery_district: '', delivery_thana: '' }));
  };

  const handleDeliveryThanaChange = (newThanaId: string) => {
    const thanaObj = deliveryAvailableThanas.find(th => th.id === newThanaId);
    const matchedZone = OXYGEN_CHATTOGRAM_ZONES.find(z => z.thanaId === newThanaId);
    const matchedFree = findMatchingFreePickupZone(shopSettings?.freePickupZones, {
      oxygenZoneId: matchedZone?.id,
      district: deliveryCurrentDistrict.id,
      thana: newThanaId,
      area: thanaObj ? thanaObj.nameEn : newThanaId,
    });
    updateDeliveryAddress({
      thana: newThanaId,
      area: thanaObj ? thanaObj.nameEn : newThanaId,
      freePickupZoneId: matchedFree?.id,
      oxygenZoneId: matchedZone ? matchedZone.id : undefined,
      customerLat: matchedZone ? matchedZone.lat : undefined,
      customerLng: matchedZone ? matchedZone.lng : undefined,
      distanceFromShopKm: matchedZone ? matchedZone.approxDistanceKm : 12.0,
    });
    if (fieldErrors.delivery_thana) {
      setFieldErrors(prev => ({ ...prev, delivery_thana: '' }));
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

  const handleSelectFabricSource = (mode: 'shop_fabric' | 'customer_provided', notifySwitch = false) => {
    setShowOwnFabricPinError(false);
    if (mode === 'customer_provided') {
      updateFabricDetails({
        fabricSource: 'customer_provided',
        hasFabricAtHome: true,
        fabricType: fabricDetails.fabricType || 'Cotton / Linen',
        colorName: fabricDetails.colorName || 'As Provided',
        lengthGaz: fabricDetails.lengthGaz || activeGarment.recommendedFabricGaz
      });
    } else {
      const defaultFab = selectedShopFabric || catalogFabrics.find(f => f.inStock !== false && (f.stockGaz === undefined || f.stockGaz > 0) && f.suitableGarmentIds.includes(activeGarment.id)) || catalogFabrics[0];
      if (!selectedShopFabric && defaultFab) {
        selectShopFabric(defaultFab);
      }
      updateFabricDetails({
        fabricSource: 'shop_fabric',
        hasFabricAtHome: false,
        fabricType: defaultFab?.nameEn || fabricDetails.fabricType,
        colorName: defaultFab?.colorName || fabricDetails.colorName,
        selectedShopFabricId: defaultFab?.id,
        selectedShopFabric: defaultFab
      });
      if (notifySwitch) {
        setShowFabricPicker(true);
        toast.success(
          t(
            'Switched to Website Fabric + Tailoring — nationwide delivery is now available.',
            'ওয়েবসাইটের কাপড় + সেলাইয়ে পরিবর্তন করা হয়েছে — সারাদেশে ডেলিভারি চালু হয়েছে।'
          )
        );
      }
    }
  };

  const validateAndProceed = () => {
    setFieldErrors({});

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
      pickupDate: pickupAddress.pickupDate || new Date().toISOString().split('T')[0],
      pickupTimeSlot: pickupAddress.pickupSlot || 'morning',
    };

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
            `স্যাম্পল পিকআপ শুধুমাত্র আমাদের স্টোরের ${storeRadiusKm.toFixed(1)} কি.মি. ফ্রি জোনের ভেতরে প্রযোজ্য। ম্যাপে সবুজ বৃত্তের ভেতরে আপনার পিকআপ লোকেশন পিন করুন।`
          )
        );
        document.getElementById('pickup-delivery-location-section')?.scrollIntoView({
          behavior: 'smooth',
          block: 'center',
        });
        return false;
      }
    }

    if (isOwnFabric) {
      const ownFabricZoneOk = pickupMapEval.hasCoordinates
        ? pickupMapEval.isInsideFreeZone
        : Boolean(matchedFreeZone);

      if (!ownFabricZoneOk || !pickupEligibility.eligible) {
        setShowOwnFabricPinError(true);
        toast.error(
          pickupMapEval.hasCoordinates && !pickupMapEval.isInsideFreeZone
            ? t(
                `Out of Pickup Zone: Your pickup pin is ${pickupMapEval.distanceKm?.toFixed(2)} km away (limit: ${storeRadiusKm.toFixed(1)} km). Move your pin inside the green circle or switch to Website Fabric + Tailoring.`,
                `পিকআপ জোনের বাইরে: আপনার পিকআপ পিন স্টোর থেকে ${pickupMapEval.distanceKm?.toFixed(2)} কি.মি. দূরে (সীমা: ${storeRadiusKm.toFixed(1)} কি.মি.)। সবুজ বৃত্তের ভেতরে পিন করুন অথবা ওয়েবসাইটের কাপড় + সেলাই বেছে নিন।`
              )
            : t(
                `Please pin your fabric pickup location inside the green ${storeRadiusKm.toFixed(1)} km circle on Google Maps, or switch to Website Fabric + Tailoring.`,
                `অনুগ্রহ করে গুগল ম্যাপের সবুজ ${storeRadiusKm.toFixed(1)} কি.মি. বৃত্তের ভেতরে আপনার পিকআপ লোকেশন পিন করুন অথবা ওয়েবসাইটের কাপড় + সেলাই বেছে নিন।`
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

    // Validate separate delivery address when the customer unticked "Same as Pickup"
    if (isSeparateDelivery) {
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
        pickupDate: pickupAddress.pickupDate || new Date().toISOString().split('T')[0],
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
      toast.error(t('Please select an Atelier fabric from the catalog or switch to "I Have My Own Fabric"', 'ক্যাটালগ থেকে কাপড় নির্বাচন করুন অথবা "নিজস্ব কাপড়" অপশন বেছে নিন'));
      setShowFabricPicker(true);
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

    updatePickupAddress({ distanceFromShopKm: pickupEligibility.distanceKm });
    if (isSeparateDelivery && typeof separateDeliveryMapEval.distanceKm === 'number') {
      updateDeliveryAddress({ distanceFromShopKm: separateDeliveryMapEval.distanceKm });
    }
    setActiveStep('checkout');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return true;
  };

  const pricing = calculatePricing();

  const handleSwitchToShopFabric = (fabric: FabricProduct) => {
    selectShopFabric(fabric);
    updateFabricDetails({
      fabricSource: 'shop_fabric',
      hasFabricAtHome: false,
      fabricType: fabric.nameEn,
      colorName: fabric.colorName,
      selectedShopFabricId: fabric.id,
      selectedShopFabric: fabric
    });
    setShowFabricPicker(false);
    toast.success(t(`Selected ${fabric.nameEn}`, `${fabric.nameEn} নির্বাচন করা হয়েছে`));
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6 pb-32 sm:pb-12">
      {/* Step Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-[#FCFBF8] p-5 sm:p-6 rounded-2xl border border-[#DCE0E6] shadow-xs">
        <div className="flex items-center gap-3 sm:gap-4">
          <div className="w-12 h-12 rounded-xl bg-[#EFECE6] border border-[#C5CBD4] flex items-center justify-center text-[#2C3A52] shrink-0">
            <Store className="w-6 h-6 text-[#2C3A52]" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-bold text-[#2C3A52] bg-[#E8ECF2] px-2.5 py-0.5 rounded-full border border-[#C5CBD4]">
                {isOwnFabric || isSampleRunnerActive
                  ? t('Step 3 of 4: Fabric, Pickup & Delivery', 'ধাপ ৩/৪: কাপড়, পিকআপ ও ডেলিভারি')
                  : t('Step 3 of 4: Fabric & Delivery Address', 'ধাপ ৩/৪: কাপড় ও ডেলিভারি ঠিকানা')}
              </span>
              <span className="text-xs text-[#434C5E] font-semibold">{t(activeGarment.nameEn, activeGarment.nameBn)}</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-bold text-[#1E2530] mt-1 font-serif-title">
              {isOwnFabric
                ? t('Own Fabric Details & Unified Pickup / Delivery', 'নিজস্ব কাপড়ের তথ্য ও পিকআপ / ডেলিভারি ঠিকানা')
                : t('Fabric Selection & Doorstep Delivery', 'কাপড়ের উৎস ও ডেলিভারি ঠিকানা')}
            </h2>
            <p className="text-xs text-[#434C5E]">
              {isOwnFabric
                ? t('Share your unstitched fabric details and pin one location on Google Maps for both fabric pickup and finished garment delivery.', 'আপনার কাপড়ের তথ্য দিন এবং গুগল ম্যাপে পিকআপ ও ডেলিভারির জন্য একটি ঠিকানা পিন করুন।')
                : t('Choose between our curated atelier fabrics or request doorstep pickup for your own fabric at home.', 'অ্যাটেলিয়ারের প্রিমিয়াম কাপড় বেছে নিন অথবা আপনার বাসায় থাকা কাপড় পিকআপের জন্য শিডিউল করুন।')}
            </p>
          </div>
        </div>

        {/* Total Badge */}
        <div className="bg-[#EFECE6] p-3 sm:p-4 rounded-xl border border-[#C5CBD4] text-right w-full sm:w-auto">
          <span className="text-xs text-[#434C5E] font-medium block">{t('Current Order Total', 'বর্তমান সর্বমোট')}</span>
          <span className="text-2xl font-black text-[#1E2530] font-mono">৳{pricing.grandTotal}</span>
        </div>
      </div>

      {/* SECTION 1: FABRIC SOURCE SELECTOR (ATELIER FABRIC vs OWN FABRIC AT HOME) */}
      <div className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-5 sm:p-6 shadow-xs space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#DCE0E6]">
          <h3 className="text-base font-bold text-[#1E2530] flex items-center gap-2 font-serif-title">
            <Layers className="w-5 h-5 text-[#2C3A52]" />
            <span>{t('1. How Would You Like to Provide Fabric?', '১. কাপড়ের উৎস নির্বাচন করুন')}</span>
          </h3>
          <span className="text-xs bg-[#EFECE6] text-[#1E2530] font-bold px-3 py-1 rounded-lg border border-[#C5CBD4] self-start sm:self-auto">
            {t('Recommended Length: ', 'প্রয়োজনীয় কাপড়: ')} {activeGarment.recommendedFabricGaz} {t('Gaz (গজ)', 'গজ')}
          </span>
        </div>

        {/* 2-Tab Mode Switcher */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => handleSelectFabricSource('shop_fabric')}
            className={`p-4 rounded-xl border text-left transition-all cursor-pointer flex items-start gap-3 ${
              !isOwnFabric
                ? 'border-[#2C3A52] bg-[#E8ECF2]/70 ring-2 ring-[#2C3A52]/15 shadow-xs'
                : 'border-[#DCE0E6] bg-[#F6F4EF]/60 hover:bg-[#EFECE6]/70 text-[#434C5E]'
            }`}
          >
            <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
              !isOwnFabric ? 'bg-[#2C3A52] text-[#FCFBF8] border-[#2C3A52]' : 'bg-[#FCFBF8] text-[#434C5E] border-[#C5CBD4]'
            }`}>
              <Store className="w-5 h-5" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs sm:text-sm font-bold text-[#1E2530]">
                  {t('Use Atelier Catalog Fabric', 'অ্যাটেলিয়ারের কাপড় ব্যবহার করুন')}
                </span>
                {!isOwnFabric && <Check className="w-4 h-4 text-[#2C3A52] shrink-0" />}
              </div>
              <p className="text-[11px] text-[#434C5E] mt-1 leading-relaxed">
                {t('Direct cutting in our workshop from 100% authentic Egyptian cotton, linen, or silk.', 'আমাদের স্টোরের প্রিমিয়াম কাপড় দিয়ে সরাসরি কাটিং ও সেলাই — কোনো পিকআপ ঝামেলা নেই।')}
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => handleSelectFabricSource('customer_provided')}
            className={`p-4 rounded-xl border text-left transition-all cursor-pointer flex items-start gap-3 ${
              isOwnFabric
                ? 'border-[#2C3A52] bg-[#E8ECF2]/70 ring-2 ring-[#2C3A52]/15 shadow-xs'
                : 'border-[#DCE0E6] bg-[#F6F4EF]/60 hover:bg-[#EFECE6]/70 text-[#434C5E]'
            }`}
          >
            <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
              isOwnFabric ? 'bg-[#2C3A52] text-[#FCFBF8] border-[#2C3A52]' : 'bg-[#FCFBF8] text-[#434C5E] border-[#C5CBD4]'
            }`}>
              <Home className="w-5 h-5" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs sm:text-sm font-bold text-[#1E2530]">
                  {t('I Have My Own Fabric at Home', 'আমার নিজের কাপড় বাসায় আছে')}
                </span>
                {isOwnFabric && <Check className="w-4 h-4 text-[#2C3A52] shrink-0" />}
              </div>
              <p className="text-[11px] text-[#434C5E] mt-1 leading-relaxed">
                {t('Pay for stitching only. Our rider will collect your fabric from your doorstep.', 'শুধুমাত্র সেলাই মজুরি প্রযোজ্য। আমাদের রাইডার আপনার বাসা থেকে কাপড় সংগ্রহ করবে।')}
              </p>
            </div>
          </button>
        </div>

        {/* MODE A: SHOP-PROVIDED FABRIC SELECTION CARD */}
        {!isOwnFabric ? (
          <div className="p-4 sm:p-5 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6] space-y-4">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#2C3A52] bg-[#FCFBF8] px-2.5 py-0.5 rounded border border-[#C5CBD4]">
                  {t('Catalog Fabric', 'ক্যাটালগ কাপড়')}
                </span>
                <h4 className="text-base font-bold text-[#1E2530] mt-1">
                  {selectedShopFabric ? t(selectedShopFabric.nameEn, selectedShopFabric.nameBn) : t('Select a Fabric from Catalog Below', 'নিচের ক্যাটালগ থেকে কাপড় বেছে নিন')}
                </h4>
              </div>

              <button
                type="button"
                onClick={() => setShowFabricPicker(!showFabricPicker)}
                className="px-4 py-2 bg-[#2C3A52] hover:bg-[#1F2A3D] text-[#FCFBF8] text-xs font-bold rounded-xl flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs"
              >
                <Scissors className="w-3.5 h-3.5" />
                <span>{showFabricPicker ? t('Hide Fabric Picker', 'হাইড করুন') : t('Browse / Change Fabric', 'কাপড় পরিবর্তন / ব্রাউজ')}</span>
              </button>
            </div>

            {selectedShopFabric && (
              <div className="bg-[#FCFBF8] p-4 rounded-xl border border-[#DCE0E6] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <img
                    src={selectedShopFabric.image}
                    alt={selectedShopFabric.nameEn}
                    loading="lazy"
                    className="w-16 h-16 rounded-xl object-cover border border-[#DCE0E6] shrink-0"
                    referrerPolicy="no-referrer"
                  />
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="w-3 h-3 rounded-full border border-[#9BA3B0]" style={{ backgroundColor: selectedShopFabric.colorHex }} />
                      <span className="font-bold text-xs text-[#1E2530]">{selectedShopFabric.colorName}</span>
                      <span className="text-[10px] bg-[#EFECE6] px-2 py-0.5 rounded text-[#434C5E] border border-[#DCE0E6]">{selectedShopFabric.pattern}</span>
                    </div>
                    <p className="text-xs text-[#434C5E] mt-1">
                      {selectedShopFabric.materialComposition} • {selectedShopFabric.weightGsm} GSM ({selectedShopFabric.yarnCount})
                    </p>
                  </div>
                </div>

                <div className="text-right sm:border-l sm:border-[#DCE0E6] sm:pl-4">
                  <span className="text-[11px] text-[#434C5E] block">{activeGarment.recommendedFabricGaz} {t('Gaz × ৳', 'গজ × ৳')}{selectedShopFabric.pricePerGaz}</span>
                  <span className="text-lg font-black text-[#1E2530] font-mono">
                    ৳{Math.round(activeGarment.recommendedFabricGaz * selectedShopFabric.pricePerGaz)}
                  </span>
                </div>
              </div>
            )}

            {/* In-place Faceted Fabric Picker Grid */}
            {showFabricPicker && (
              <div className="pt-3 border-t border-[#DCE0E6] space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <h5 className="text-xs font-bold text-[#1E2530]">
                    {t('Choose a fabric matching your garment style:', 'আপনার পছন্দের কাপড়টি নির্বাচন করুন:')}{' '}
                    <span className="font-mono text-[#434C5E]">
                      ({filteredPickerFabrics.length}/{catalogFabrics.length})
                    </span>
                  </h5>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPickerRecommendedOnly((prev) => !prev)}
                      aria-pressed={pickerRecommendedOnly}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors flex items-center gap-1 cursor-pointer ${
                        pickerRecommendedOnly
                          ? 'bg-[#2C3A52] text-[#FCFBF8] border-[#2C3A52]'
                          : 'bg-[#FCFBF8] text-[#1E2530] border-[#C5CBD4] hover:bg-[#EFECE6]'
                      }`}
                    >
                      <Sparkles className="w-3 h-3" />
                      <span>{t('Recommended Only', 'সেরা মানানসই')}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setPickerInStockOnly((prev) => !prev)}
                      aria-pressed={pickerInStockOnly}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors flex items-center gap-1 cursor-pointer ${
                        pickerInStockOnly
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                          : 'bg-[#FCFBF8] text-[#1E2530] border-[#C5CBD4] hover:bg-[#EFECE6]'
                      }`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${pickerInStockOnly ? 'bg-emerald-600' : 'bg-[#9BA3B0]'}`} />
                      <span>{t('In Stock', 'স্টকে আছে')}</span>
                    </button>
                  </div>
                </div>

                {/* Search + Dynamic Material & Color Facets */}
                <div className="space-y-2 bg-[#FCFBF8] p-2.5 rounded-xl border border-[#DCE0E6]">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[#5C6677] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={pickerSearch}
                      onChange={(e) => setPickerSearch(e.target.value)}
                      placeholder={t('Search fabric name, color, pattern...', 'কাপড়, রঙ বা প্যাটার্ন খুঁজুন...')}
                      className="w-full h-8 pl-8 pr-7 text-xs rounded-lg border border-[#C5CBD4] bg-[#F6F4EF]/60 text-[#1E2530] focus:bg-[#FCFBF8] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/20"
                    />
                    {pickerSearch && (
                      <button
                        type="button"
                        onClick={() => setPickerSearch('')}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-[#5C6677] hover:text-[#1E2530] cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>

                  {/* Dynamic Material Chips */}
                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar text-[11px]">
                    <button
                      type="button"
                      onClick={() => setPickerMaterials([])}
                      className={`px-2.5 py-1 rounded-full font-semibold shrink-0 cursor-pointer transition-colors ${
                        pickerMaterials.length === 0
                          ? 'bg-[#2C3A52] text-[#FCFBF8]'
                          : 'bg-[#EFECE6] text-[#1E2530] border border-[#DCE0E6] hover:bg-[#E8ECF2]'
                      }`}
                    >
                      {t('All Materials', 'সব কাপড়')}
                    </button>
                    {pickerMaterialFacets.map((mf) => {
                      const active = pickerMaterials.includes(mf.key);
                      return (
                        <button
                          key={mf.key}
                          type="button"
                          onClick={() => setPickerMaterials((prev) => toggleArrayValue(prev, mf.key))}
                          className={`px-2.5 py-1 rounded-full font-semibold shrink-0 cursor-pointer transition-colors flex items-center gap-1 ${
                            active
                              ? 'bg-[#2C3A52] text-[#FCFBF8]'
                              : 'bg-[#EFECE6] text-[#1E2530] border border-[#DCE0E6] hover:bg-[#E8ECF2]'
                          }`}
                        >
                          {active && <Check className="w-2.5 h-2.5" />}
                          <span>{mf.label}</span>
                          <span className="opacity-75">({mf.count})</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Dynamic Color Swatches */}
                  {pickerColorFacets.length > 0 && (
                    <div className="flex items-center gap-1.5 flex-wrap pt-1 border-t border-[#DCE0E6]/70">
                      <span className="text-[10px] font-bold uppercase text-[#5C6677]">
                        {t('Colors:', 'রঙ:')}
                      </span>
                      {pickerColorFacets.map((c) => {
                        const active = pickerColors.includes(c.hex);
                        return (
                          <button
                            key={c.hex}
                            type="button"
                            title={c.name}
                            onClick={() => setPickerColors((prev) => toggleArrayValue(prev, c.hex))}
                            className={`w-5 h-5 rounded-full border cursor-pointer transition-transform ${
                              active
                                ? 'scale-125 ring-2 ring-[#2C3A52] ring-offset-1 border-[#2C3A52]'
                                : 'border-[#9BA3B0] hover:scale-110'
                            }`}
                            style={{ backgroundColor: c.hex }}
                          />
                        );
                      })}
                      {(pickerMaterials.length > 0 || pickerColors.length > 0 || pickerRecommendedOnly || pickerSearch) && (
                        <button
                          type="button"
                          onClick={() => {
                            setPickerMaterials([]);
                            setPickerColors([]);
                            setPickerRecommendedOnly(false);
                            setPickerSearch('');
                          }}
                          className="ml-auto text-[11px] font-bold text-rose-700 hover:underline cursor-pointer"
                        >
                          {t('Reset', 'রিসেট')}
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {filteredPickerFabrics.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 max-h-72 overflow-y-auto p-1">
                    {filteredPickerFabrics.map((fab) => {
                      const isCurrent = selectedShopFabric?.id === fab.id;
                      const isSuitable = fab.suitableGarmentIds.includes(activeGarment.id);
                      const fabricStatus = getFabricAvailabilityStatus(fab.inStock, fab.stockGaz);
                      const outOfStock = fabricStatus.tier === 'out_of_stock';

                      return (
                        <button
                          key={fab.id}
                          type="button"
                          disabled={outOfStock}
                          onClick={() => handleSwitchToShopFabric(fab)}
                          className={`p-3 rounded-xl border text-left flex items-start gap-2.5 transition-all cursor-pointer disabled:opacity-50 ${
                            isCurrent
                              ? 'border-[#2C3A52] bg-[#FCFBF8] ring-2 ring-[#2C3A52]/20 shadow-xs'
                              : 'border-[#DCE0E6] bg-[#FCFBF8] hover:border-[#9BA3B0]'
                          }`}
                        >
                          <img
                            src={fab.image}
                            alt={fab.nameEn}
                            loading="lazy"
                            className="w-12 h-12 rounded-lg object-cover border border-[#DCE0E6] shrink-0"
                            referrerPolicy="no-referrer"
                          />
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-1">
                              <h6 className="font-bold text-xs text-[#1E2530] truncate">{t(fab.nameEn, fab.nameBn)}</h6>
                              {isSuitable && (
                                <span className="text-[9px] text-[#2C3A52] font-bold bg-[#E8ECF2] px-1.5 py-0.2 rounded shrink-0">
                                  ★
                                </span>
                              )}
                            </div>
                            <span className="text-[10px] text-[#434C5E] block truncate">{fab.colorName} • {fab.materialCategory}</span>
                            <div className="flex items-center justify-between mt-1">
                              <span className="text-xs font-black text-[#1E2530] font-mono">৳{fab.pricePerGaz}/Gaz</span>
                              <span className={`text-[10px] font-bold whitespace-nowrap ${fabricStatus.textClass}`}>
                                {t(fabricStatus.compactEn, fabricStatus.compactBn)}
                              </span>
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="text-center py-6 bg-[#FCFBF8] rounded-xl border border-[#DCE0E6] space-y-1.5">
                    <p className="text-xs font-semibold text-[#434C5E]">
                      {t('No fabrics matched these filters.', 'এই ফিল্টারে কোনো কাপড় পাওয়া যায়নি।')}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setPickerMaterials([]);
                        setPickerColors([]);
                        setPickerRecommendedOnly(false);
                        setPickerInStockOnly(false);
                        setPickerSearch('');
                      }}
                      className="text-xs font-bold text-[#2C3A52] underline cursor-pointer"
                    >
                      {t('Show all fabrics', 'সব কাপড় দেখুন')}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          /* MODE B: CUSTOMER'S OWN FABRIC AT HOME */
          <div className="p-4 sm:p-5 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6] space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <span className="text-[11px] font-bold text-[#2C3A52]">
                  {t('Doorstep Fabric Pickup · Manual Tape, Standard Size & Sample', 'হোম কাপড় পিকআপ · সব সাইজ অপশনের জন্য')}
                </span>
                <h4 className="text-sm sm:text-base font-bold text-[#1E2530] mt-0.5">
                  {t('Describe Your Fabric & Preferred Pickup Schedule', 'আপনার কাপড়ের বিবরণ ও পিকআপ সময় জানান')}
                </h4>
              </div>
              <span className="text-xs font-mono font-bold text-[#166534] tabular-nums self-start sm:self-auto">
                {t('Fabric Cost: ৳0', 'কাপড়ের মূল্য: ৳০')}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="text-xs font-bold text-[#1E2530] block mb-1">
                  {t('Fabric Material Type', 'কাপড়ের ধরন')}
                </label>
                <input
                  type="text"
                  value={fabricDetails.fabricType}
                  onChange={(e) => updateFabricDetails({ fabricType: e.target.value })}
                  placeholder={t('e.g. Cotton, Linen, Silk', 'যেমন: সুতি, লিনেন, সিল্ক')}
                  className="w-full p-2.5 text-xs rounded-xl border border-[#C5CBD4] bg-[#FCFBF8] text-[#1E2530] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/20"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-[#1E2530] block mb-1">
                  {t('Fabric Color / Pattern', 'কাপড়ের রং / ডিজাইন')}
                </label>
                <input
                  type="text"
                  value={fabricDetails.colorName}
                  onChange={(e) => updateFabricDetails({ colorName: e.target.value })}
                  placeholder={t('e.g. Navy Blue, White Check', 'যেমন: নেভি ব্লু, সাদা চেক')}
                  className="w-full p-2.5 text-xs rounded-xl border border-[#C5CBD4] bg-[#FCFBF8] text-[#1E2530] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/20"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-[#1E2530] block mb-1">
                  {t('Preferred Pickup Date', 'পিকআপের তারিখ')}
                </label>
                <div className="relative">
                  <Calendar className="w-3.5 h-3.5 text-[#5C6677] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="date"
                    min={new Date().toISOString().split('T')[0]}
                    value={pickupAddress.pickupDate || new Date(Date.now() + 86400000).toISOString().split('T')[0]}
                    onChange={(e) => updatePickupAddress({ pickupDate: e.target.value })}
                    className="w-full pl-8 pr-2.5 py-2.5 text-xs rounded-xl border border-[#C5CBD4] bg-[#FCFBF8] text-[#1E2530] font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/20"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-[#1E2530] block mb-1">
                  {t('Preferred Pickup Slot', 'পিকআপের সময়')}
                </label>
                <select
                  value={pickupAddress.pickupSlot || 'morning'}
                  onChange={(e) => updatePickupAddress({ pickupSlot: e.target.value as any })}
                  className="w-full p-2.5 text-xs rounded-xl border border-[#C5CBD4] bg-[#FCFBF8] text-[#1E2530] font-semibold focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/20 cursor-pointer"
                >
                  <option value="morning">{t('Morning (10 AM – 1 PM)', 'সকাল (১০টা – ১টা)')}</option>
                  <option value="afternoon">{t('Afternoon (2 PM – 5 PM)', 'দুপুর (২টা – ৫টা)')}</option>
                  <option value="evening">{t('Evening (5 PM – 8 PM)', 'সন্ধ্যা (৫টা – ৮টা)')}</option>
                </select>
              </div>
            </div>

            {/* Optional Own-Fabric Photo Upload for Pickup Rider */}
            <div className="pt-3 border-t border-[#DCE0E6] space-y-2.5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                <span className="text-xs font-bold text-[#1E2530] flex items-center gap-1.5">
                  <Camera className="w-3.5 h-3.5 text-[#2C3A52] shrink-0" />
                  <span>
                    {t('Upload Photos of Your Fabric (Optional)', 'আপনার কাপড়ের ছবি আপলোড করুন (ঐচ্ছিক)')}
                  </span>
                </span>
                <span className="text-[11px] text-[#5C6677] tabular-nums">
                  {ownFabricPhotos.length > 0
                    ? t(`${ownFabricPhotos.length}/4 photo(s) attached for pickup rider`, `পিকআপ রাইডারের জন্য ${ownFabricPhotos.length}/৪টি ছবি যুক্ত`)
                    : t('Helps our pickup rider identify your unstitched cloth', 'পিকআপ রাইডার সহজে আপনার কাপড় চিনে নিতে পারবেন')}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {ownFabricPhotos.length < 4 && (
                  <label className="relative inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-dashed border-[#9BA3B0] hover:border-[#2C3A52] bg-[#FCFBF8] hover:bg-[#EFECE6]/70 text-xs font-semibold text-[#1E2530] cursor-pointer transition-colors">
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
                    className="relative w-16 h-16 rounded-xl overflow-hidden border border-[#C5CBD4] bg-white shrink-0 group"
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
                      className="absolute top-1 right-1 w-5 h-5 rounded-full bg-slate-900/80 hover:bg-red-700 text-white flex items-center justify-center cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Special Instructions for Master Tailor */}
        <div>
          <label className="text-xs font-bold text-[#1E2530] block mb-1.5">
            {t('Special Tailoring Instructions & Master Tailor Notes (বিশেষ নির্দেশনা)', 'টেইলার মাস্টারের জন্য বিশেষ নির্দেশনা')}
          </label>
          <textarea
            rows={2}
            value={fabricDetails.specialInstructions || ''}
            onChange={(e) => updateFabricDetails({ specialInstructions: e.target.value })}
            placeholder={t(
              'e.g., Keep side slit 14 inches, use matching piping, double stitch on seams, match pocket welt...',
              'যেমন: সাইড চেরা ১৪ ইঞ্চি রাখবেন, পাইপিং ম্যাচিং করবেন, হাতার মুখে নিখুঁত ফিনিশিং দিবেন...'
            )}
            className="w-full p-2.5 sm:p-3 text-xs sm:text-sm rounded-xl border border-[#C5CBD4] bg-[#FCFBF8] placeholder:text-[#5C6677] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/20 text-[#1E2530]"
          />
        </div>
      </div>

      {/* SECTION 2: UNIFIED PICKUP & DELIVERY ADDRESS + SAME-AS-PICKUP TICK MARK */}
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
            {needsPickup && (
              <p className="text-xs text-[#434C5E] mt-1">
                {t(
                  `Pin your pickup spot inside the green ${storeRadiusKm.toFixed(1)} km circle below. Keep the tick mark checked to auto-fill delivery with the same details, or untick to deliver anywhere in Bangladesh.`,
                  `নিচে সবুজ ${storeRadiusKm.toFixed(1)} কি.মি. বৃত্তের ভেতরে পিকআপ অবস্থান পিন করুন। একই ঠিকানায় ডেলিভারি নিতে টিক চিহ্ন চালু রাখুন, অথবা বাংলাদেশের যেকোনো ঠিকানায় ডেলিভারি নিতে টিক চিহ্ন সরান।`
                )}
              </p>
            )}
          </div>
          <span className={`text-xs font-bold font-mono tabular-nums self-start sm:self-auto shrink-0 ${
            deliveryCharge === 0 ? 'text-emerald-800' : 'text-[#2C3A52]'
          }`}>
            {deliveryCharge === 0
              ? `${effectiveDeliveryDistrict.nameEn} · ${t('FREE Delivery (৳0)', 'ফ্রি ডেলিভারি (৳০)')}`
              : `${effectiveDeliveryDistrict.nameEn} · ৳${deliveryCharge} ${t('Delivery Fee', 'ডেলিভারি চার্জ')}`}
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
                <p className="text-[11px] text-[#5C6677] tabular-nums">
                  {isOwnFabric && isSampleRunnerActive
                    ? t(`Own Fabric + Sample Pickup · Within ${storeRadiusKm.toFixed(1)} km green zone`, `নিজস্ব কাপড় + স্যাম্পল পিকআপ · ${storeRadiusKm.toFixed(1)} কি.মি. সবুজ জোন`)
                    : isSampleRunnerActive
                    ? t(`Sample Garment Pickup (৳0) · Within ${storeRadiusKm.toFixed(1)} km green zone`, `স্যাম্পল পোশাক পিকআপ (৳০) · ${storeRadiusKm.toFixed(1)} কি.মি. সবুজ জোন`)
                    : t(`Own Fabric Doorstep Pickup · Within ${storeRadiusKm.toFixed(1)} km green zone`, `নিজস্ব কাপড় হোম পিকআপ · ${storeRadiusKm.toFixed(1)} কি.মি. সবুজ জোন`)}
                </p>
              </div>
              {isSampleRunnerActive && (
                <button
                  type="button"
                  onClick={() => setActiveStep('measurements')}
                  className="text-xs font-semibold text-[#2C3A52] hover:underline cursor-pointer self-start sm:self-auto whitespace-nowrap"
                >
                  {t('Edit Sample Details in Step 1', 'ধাপ ১-এ স্যাম্পল তথ্য পরিবর্তন')}
                </button>
              )}
            </div>
          )}

          {/* Live Google Maps Picker for Part A (Pickup when needsPickup; Delivery otherwise) */}
          <StoreFreeZoneMap
            mode="customer"
            shopLat={shopLat}
            shopLng={shopLng}
            shopName={shopSettings?.shopName || 'Digital Dorji Workshop'}
            radiusKm={storeRadiusKm}
            selectedLat={pickupAddress.customerLat}
            selectedLng={pickupAddress.customerLng}
            onSelectLocation={handlePickupMapSelect}
            t={t}
            legendCircleLabelEn={`Local Rider Zone (${storeRadiusKm.toFixed(1)} km)`}
            legendCircleLabelBn={`লোকাল রাইডার জোন (${storeRadiusKm.toFixed(1)} কি.মি.)`}
            emptyHintEn={
              needsPickup
                ? `Pin your doorstep pickup location inside the green ${storeRadiusKm.toFixed(1)} km circle around our store.`
                : configuredLocalFee === 0
                ? `Locations inside the green ${storeRadiusKm.toFixed(1)} km circle qualify for ৳0 Free Local Delivery.`
                : `Locations inside the green ${storeRadiusKm.toFixed(1)} km circle qualify for Local Rider Delivery (৳${configuredLocalFee}).`
            }
            emptyHintBn={
              needsPickup
                ? `আমাদের স্টোরের চারপাশে সবুজ ${storeRadiusKm.toFixed(1)} কি.মি. বৃত্তের ভেতরে আপনার পিকআপ অবস্থান পিন করুন।`
                : configuredLocalFee === 0
                ? `আমাদের স্টোরের চারপাশে সবুজ ${storeRadiusKm.toFixed(1)} কি.মি. বৃত্তের ভেতরে ৳০ ফ্রি লোকাল ডেলিভারি পাওয়া যায়।`
                : `আমাদের স্টোরের চারপাশে সবুজ ${storeRadiusKm.toFixed(1)} কি.মি. বৃত্তের ভেতরে লোকাল রাইডার ডেলিভারি (৳${configuredLocalFee}) পাওয়া যায়।`
            }
            inZoneLabelEn={
              needsPickup
                ? 'Inside Pickup Service Zone'
                : deliveryCharge === 0
                ? 'Inside Local Free Delivery Zone'
                : 'Inside Local Rider Delivery Zone'
            }
            inZoneLabelBn={
              needsPickup
                ? 'পিকআপ সার্ভিস জোনের ভেতরে'
                : deliveryCharge === 0
                ? 'লোকাল ফ্রি ডেলিভারি জোনের ভেতরে'
                : 'লোকাল রাইডার ডেলিভারি জোনের ভেতরে'
            }
            inZoneFeeLabelEn={
              needsPickup
                ? isSampleRunnerActive && !isOwnFabric
                  ? 'Pickup ৳0 FREE'
                  : 'Pickup Eligible'
                : deliveryCharge === 0
                ? '৳0 FREE'
                : `Local Delivery ৳${deliveryCharge}`
            }
            inZoneFeeLabelBn={
              needsPickup
                ? isSampleRunnerActive && !isOwnFabric
                  ? 'পিকআপ ৳০ ফ্রি'
                  : 'পিকআপ প্রযোজ্য'
                : deliveryCharge === 0
                ? '৳০ ফ্রি'
                : `লোকাল ডেলিভারি ৳${deliveryCharge}`
            }
            outOfZoneMessageEn={
              isOwnFabric
                ? `Own-fabric doorstep pickup is limited to within ${storeRadiusKm.toFixed(1)} km of our store. Move your pickup pin inside the green circle or switch to Website Fabric + Tailoring.`
                : isSampleRunnerActive
                ? `Sample Pickup is limited to within ${storeRadiusKm.toFixed(1)} km of our store. Move your pickup pin inside the green circle.`
                : `This pin is outside our ${storeRadiusKm.toFixed(1)} km local rider zone. Standard city/courier delivery fee (৳${deliveryCharge}) applies.`
            }
            outOfZoneMessageBn={
              isOwnFabric
                ? `নিজস্ব কাপড় পিকআপ শুধুমাত্র স্টোরের ${storeRadiusKm.toFixed(1)} কি.মি. এর মধ্যে সীমাবদ্ধ। সবুজ বৃত্তের ভেতরে পিন করুন অথবা ওয়েবসাইটের কাপড় + সেলাই বেছে নিন।`
                : isSampleRunnerActive
                ? `স্যাম্পল পিকআপ শুধুমাত্র স্টোরের ${storeRadiusKm.toFixed(1)} কি.মি. এর মধ্যে সীমাবদ্ধ। সবুজ বৃত্তের ভেতরে পিন করুন।`
                : `এই অবস্থানটি আমাদের ${storeRadiusKm.toFixed(1)} কি.মি. লোকাল রাইডার জোনের বাইরে। স্ট্যান্ডার্ড ডেলিভারি চার্জ (৳${deliveryCharge}) প্রযোজ্য হবে।`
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
                        `অনুগ্রহ করে উপরের গুগল ম্যাপে সবুজ ${storeRadiusKm.toFixed(1)} কি.মি. বৃত্তের ভেতরে আপনার পিকআপ অবস্থান পিন করুন${isOwnFabric ? ', অথবা সারাদেশে কুরিয়ার ডেলিভারির জন্য ওয়েবসাইটের কাপড় + সেলাই বেছে নিন' : ''}।`
                      )
                    : t(pickupEligibility.reasonEn, pickupEligibility.reasonBn)}
                </span>
              </div>
              {isOwnFabric && (
                <button
                  type="button"
                  onClick={() => handleSelectFabricSource('shop_fabric', true)}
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

          {/* Part A Contact & Address Inputs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
            {/* Customer Full Name */}
            <div>
              <label className="text-xs font-bold text-[#1E2530] block mb-1.5">
                {needsPickup ? t('Pickup Contact Name', 'পিকআপ যোগাযোগকারীর নাম') : t('Full Name (আপনার নাম)', 'আপনার পুরো নাম')} <span className="text-[#991B1B]">*</span>
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-[#5C6677] absolute left-3.5 top-3.5" />
                <input
                  type="text"
                  value={pickupAddress.fullName}
                  onChange={(e) => {
                    updatePickupAddress({ fullName: e.target.value });
                    syncSamplePickupAddress({ fullName: e.target.value });
                    if (fieldErrors.fullName) setFieldErrors(prev => ({ ...prev, fullName: '' }));
                  }}
                  placeholder={t('e.g. Tanvir Ahmed', 'যেমন: তানভীর আহমেদ')}
                  className={`w-full pl-10 pr-3.5 py-2.5 sm:py-3 text-xs sm:text-sm rounded-xl border ${
                    fieldErrors.fullName ? 'border-red-500 ring-1 ring-red-500/20' : 'border-[#C5CBD4]'
                  } bg-[#FCFBF8] placeholder:text-[#5C6677] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/20 text-[#1E2530] font-medium`}
                />
              </div>
              {fieldErrors.fullName && (
                <p className="text-[11px] text-[#991B1B] mt-1">{fieldErrors.fullName}</p>
              )}
            </div>

            {/* Phone Number */}
            <div>
              <label className="text-xs font-bold text-[#1E2530] block mb-1.5">
                {needsPickup ? t('Pickup Mobile Number', 'পিকআপ মোবাইল নম্বর') : t('Mobile Number (মোবাইল নম্বর)', 'মোবাইল নম্বর')} <span className="text-[#991B1B]">*</span>
              </label>
              <div className="relative">
                <Phone className="w-4 h-4 text-[#5C6677] absolute left-3.5 top-3.5" />
                <input
                  type="tel"
                  inputMode="numeric"
                  value={pickupAddress.phone.replace(/\D/g, '').replace(/^880/, '0').slice(0, 11)}
                  onChange={(e) => handlePhoneInputChange(e.target.value)}
                  placeholder="01712345678"
                  maxLength={14}
                  className={`w-full pl-10 pr-3.5 py-2.5 sm:py-3 text-xs sm:text-sm rounded-xl border ${
                    fieldErrors.phone ? 'border-red-500 ring-1 ring-red-500/20' : 'border-[#C5CBD4]'
                  } bg-[#FCFBF8] placeholder:text-[#5C6677] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/20 text-[#1E2530] font-mono tabular-nums font-bold`}
                />
              </div>
              {fieldErrors.phone ? (
                <p className="text-[11px] text-[#991B1B] mt-1">{fieldErrors.phone}</p>
              ) : (
                <p className="text-[10px] text-[#5C6677] mt-1">
                  {t('SMS updates will be sent to this number', 'এই নম্বরে অর্ডারের আপডেট পাঠানো হবে')}
                </p>
              )}
            </div>

            {/* Division Selector */}
            <div>
              <label className="text-xs font-bold text-[#1E2530] block mb-1.5">
                {t('Division (বিভাগ)', 'বিভাগ')} <span className="text-[#991B1B]">*</span>
              </label>
              <select
                value={pickupAddress.division || 'Chattogram'}
                onChange={(e) => handleDivisionChange(e.target.value)}
                className="w-full p-2.5 sm:p-3 text-xs sm:text-sm rounded-xl border border-[#C5CBD4] bg-[#FCFBF8] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/20 font-semibold cursor-pointer text-[#1E2530]"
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
                {t('District (জেলা)', 'জেলা')} <span className="text-[#991B1B]">*</span>
              </label>
              <select
                value={pickupAddress.district || currentDistrict.id}
                onChange={(e) => handleDistrictChange(e.target.value)}
                className="w-full p-2.5 sm:p-3 text-xs sm:text-sm rounded-xl border border-[#C5CBD4] bg-[#FCFBF8] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/20 font-semibold cursor-pointer text-[#1E2530]"
              >
                {availableDistricts.map(dist => (
                  <option key={dist.id} value={dist.id}>
                    {t(dist.nameEn, dist.nameBn)}
                  </option>
                ))}
              </select>
            </div>

            {/* Thana Selector */}
            <div>
              <label className="text-xs font-bold text-[#1E2530] block mb-1.5">
                {t('Thana / Upazila (থানা/উপজেলা)', 'থানা/উপজেলা')} <span className="text-[#991B1B]">*</span>
              </label>
              <select
                value={pickupAddress.thana || ''}
                onChange={(e) => handleThanaChange(e.target.value)}
                className="w-full p-2.5 sm:p-3 text-xs sm:text-sm rounded-xl border border-[#C5CBD4] bg-[#FCFBF8] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/20 font-semibold cursor-pointer text-[#1E2530]"
              >
                <option value="">{t('-- Select Thana / Upazila --', '-- থানা/উপজেলা বেছে নিন --')}</option>
                {availableThanas.map(tOption => (
                  <option key={tOption.id} value={tOption.id}>
                    {t(tOption.nameEn, tOption.nameBn)}
                  </option>
                ))}
              </select>
              {fieldErrors.thana && (
                <p className="text-[11px] text-[#991B1B] mt-1">{fieldErrors.thana}</p>
              )}
            </div>

            {/* Street & House Address */}
            <div>
              <label className="text-xs font-bold text-[#1E2530] block mb-1.5">
                {t('House #, Road #, Sector / Block (রাস্তা ও বাড়ির ঠিকানা)', 'রাস্তা ও বাড়ির ঠিকানা')} <span className="text-[#991B1B]">*</span>
              </label>
              <input
                type="text"
                value={pickupAddress.streetAddress}
                onChange={(e) => {
                  updatePickupAddress({ streetAddress: e.target.value });
                  syncSamplePickupAddress({ streetAddress: e.target.value });
                  if (fieldErrors.streetAddress) setFieldErrors(prev => ({ ...prev, streetAddress: '' }));
                }}
                placeholder={t('e.g. House 24, Road 5/A, Oxygen', 'যেমন: বাড়ি ২৪, রোড ৫/এ, অক্সিজেন')}
                className={`w-full p-2.5 sm:p-3 text-xs sm:text-sm rounded-xl border ${
                  fieldErrors.streetAddress ? 'border-red-500 ring-1 ring-red-500/20' : 'border-[#C5CBD4]'
                } bg-[#FCFBF8] placeholder:text-[#5C6677] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/20 text-[#1E2530]`}
              />
              {fieldErrors.streetAddress && (
                <p className="text-[11px] text-[#991B1B] mt-1">{fieldErrors.streetAddress}</p>
              )}
            </div>

            {/* Apartment / Flat / Landmark */}
            <div className="sm:col-span-2">
              <label className="text-xs font-bold text-[#1E2530] block mb-1.5">
                {t('Apartment / Flat & Nearby Landmark (ফ্ল্যাট ও ল্যান্ডমার্ক)', 'ফ্ল্যাট নম্বর ও পরিচিত স্থান')}
              </label>
              <input
                type="text"
                value={pickupAddress.apartmentFloor}
                onChange={(e) => {
                  updatePickupAddress({ apartmentFloor: e.target.value });
                  syncSamplePickupAddress({ apartmentFloor: e.target.value });
                }}
                placeholder={t('e.g. Flat 5B (5th Floor), Near Bayazid Link Road', 'যেমন: ফ্ল্যাট ৫বি, বায়েজিদ লিংক রোডের পাশে')}
                className="w-full p-2.5 sm:p-3 text-xs sm:text-sm rounded-xl border border-[#C5CBD4] bg-[#FCFBF8] placeholder:text-[#5C6677] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/20 text-[#1E2530]"
              />
            </div>
          </div>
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
                <span className="text-[11px] text-[#5C6677] block mt-0.5">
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
              /* COMPACT SYNCED DELIVERY PREVIEW CARD */
              <div className="p-4 rounded-xl bg-[#F6F4EF] border border-[#DCE0E6] space-y-2.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 pb-2 border-b border-[#DCE0E6]">
                  <span className="text-xs font-bold text-[#1E2530] flex items-center gap-1.5">
                    <Check className="w-4 h-4 text-emerald-700 shrink-0" />
                    <span>{t('B. Auto-Filled Garment Delivery Details', 'খ. অটো-ফিল্ড পোশাক ডেলিভারি তথ্য')}</span>
                  </span>
                  <span className="text-[11px] font-semibold text-emerald-800 tabular-nums">
                    {t('Synced with Pickup', 'পিকআপের সাথে যুক্ত')} ·{' '}
                    {deliveryCharge === 0
                      ? t('৳0 FREE', '৳০ ফ্রি')
                      : `${t('Delivery Fee', 'ডেলিভারি চার্জ')} ৳${deliveryCharge}`}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="space-y-0.5">
                    <span className="text-[11px] text-[#5C6677] block">{t('Recipient & Phone', 'প্রাপক ও মোবাইল')}</span>
                    <p className="font-semibold text-[#1E2530]">
                      {pickupAddress.fullName?.trim() || t('Will auto-fill from Pickup name above', 'উপরের পিকআপ নাম থেকে অটো-ফিল হবে')}
                    </p>
                    <p className="text-[11px] font-mono tabular-nums text-[#434C5E]">
                      {pickupAddress.phone?.trim() || '—'}
                    </p>
                  </div>

                  <div className="space-y-0.5">
                    <span className="text-[11px] text-[#5C6677] block">{t('Delivery Address', 'ডেলিভারি ঠিকানা')}</span>
                    <p className="font-semibold text-[#1E2530]">
                      {pickupAddress.streetAddress?.trim()
                        ? `${pickupAddress.streetAddress}${pickupAddress.apartmentFloor ? `, ${pickupAddress.apartmentFloor}` : ''}`
                        : t('Will auto-fill from Pickup street address above', 'উপরের পিকআপ ঠিকানা থেকে অটো-ফিল হবে')}
                    </p>
                    <p className="text-[11px] text-[#434C5E]">
                      {(availableThanas.find(th => th.id === pickupAddress.thana)?.nameEn || pickupAddress.area || '')}
                      {(availableThanas.find(th => th.id === pickupAddress.thana)?.nameEn || pickupAddress.area) ? ', ' : ''}
                      {currentDistrict.nameEn}, {pickupAddress.division || 'Chattogram'}
                    </p>
                  </div>
                </div>

                {typeof pickupAddress.customerLat === 'number' && typeof pickupAddress.customerLng === 'number' && (
                  <p className="text-[11px] font-mono tabular-nums text-[#434C5E] pt-1 border-t border-[#DCE0E6]/70">
                    {t('Map Pin:', 'ম্যাপ পিন:')} {pickupAddress.customerLat.toFixed(5)}, {pickupAddress.customerLng.toFixed(5)}
                    {typeof pickupMapEval.distanceKm === 'number' ? ` · ${pickupMapEval.distanceKm.toFixed(2)} km` : ''}
                  </p>
                )}
              </div>
            ) : (
              /* PART B: SEPARATE GARMENT DELIVERY LOCATION & DETAILS (ANYWHERE IN BANGLADESH) */
              <div id="separate-delivery-section" className="space-y-4 pt-1">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="space-y-0.5">
                    <h4 className="text-sm font-bold text-[#1E2530]">
                      {t('B. Separate Garment Delivery Location & Details', 'খ. আলাদা পোশাক ডেলিভারির অবস্থান ও তথ্য')}
                    </h4>
                    <p className="text-[11px] text-[#5C6677] tabular-nums">
                      {t('Available anywhere in Bangladesh', 'বাংলাদেশের যেকোনো স্থানে ডেলিভারি')} ·{' '}
                      {separateDeliveryMapEval.isInsideFreeZone
                        ? t(`Local Rider (${storeRadiusKm.toFixed(1)} km)`, `লোকাল রাইডার (${storeRadiusKm.toFixed(1)} কি.মি.)`)
                        : deliveryCurrentDistrict.id === 'chattogram'
                        ? t('Chattogram City Delivery', 'চট্টগ্রাম সিটি ডেলিভারি')
                        : t('Nationwide Courier', 'নেশনওয়াইড কুরিয়ার')}{' '}
                      · {deliveryCharge === 0 ? t('৳0 FREE', '৳০ ফ্রি') : `৳${deliveryCharge}`}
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

                {/* Independent Google Map for Delivery (Nationwide Allowed) */}
                <StoreFreeZoneMap
                  mode="customer"
                  shopLat={shopLat}
                  shopLng={shopLng}
                  shopName={shopSettings?.shopName || 'Digital Dorji Workshop'}
                  radiusKm={storeRadiusKm}
                  selectedLat={deliveryAddress.customerLat}
                  selectedLng={deliveryAddress.customerLng}
                  onSelectLocation={handleDeliveryOnlyMapSelect}
                  t={t}
                  legendCircleLabelEn={`Local Rider Rate (${storeRadiusKm.toFixed(1)} km)`}
                  legendCircleLabelBn={`লোকাল রাইডার রেট (${storeRadiusKm.toFixed(1)} কি.মি.)`}
                  emptyHintEn={`Pin any delivery address in Bangladesh. Inside the green ${storeRadiusKm.toFixed(1)} km circle uses Local Rider rate (৳${configuredLocalFee}); outside uses automatic city or nationwide courier rates.`}
                  emptyHintBn={`বাংলাদেশের যেকোনো ডেলিভারি ঠিকানা পিন করুন। সবুজ ${storeRadiusKm.toFixed(1)} কি.মি. বৃত্তের ভেতরে লোকাল রাইডার রেট (৳${configuredLocalFee}) এবং বাইরে স্বয়ংক্রিয় কুরিয়ার চার্জ প্রযোজ্য হবে।`}
                  inZoneLabelEn={deliveryCharge === 0 ? 'Inside Local Free Delivery Zone' : 'Inside Local Rider Delivery Zone'}
                  inZoneLabelBn={deliveryCharge === 0 ? 'লোকাল ফ্রি ডেলিভারি জোনের ভেতরে' : 'লোকাল রাইডার ডেলিভারি জোনের ভেতরে'}
                  inZoneFeeLabelEn={deliveryCharge === 0 ? '৳0 FREE' : `Local Delivery ৳${deliveryCharge}`}
                  inZoneFeeLabelBn={deliveryCharge === 0 ? '৳০ ফ্রি' : `লোকাল ডেলিভারি ৳${deliveryCharge}`}
                  outOfZoneMessageEn={`Outside our ${storeRadiusKm.toFixed(1)} km local rider circle — eligible for city/nationwide courier delivery (Delivery Fee: ৳${deliveryCharge}).`}
                  outOfZoneMessageBn={`আমাদের ${storeRadiusKm.toFixed(1)} কি.মি. লোকাল রাইডার বৃত্তের বাইরে — সিটি বা নেশনওয়াইড কুরিয়ারে ডেলিভারি হবে (ডেলিভারি চার্জ: ৳${deliveryCharge})।`}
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

                {/* Separate Delivery Contact & Address Inputs */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                  {/* Delivery Full Name */}
                  <div>
                    <label className="text-xs font-bold text-[#1E2530] block mb-1.5">
                      {t('Delivery Recipient Name', 'ডেলিভারি প্রাপকের নাম')} <span className="text-[#991B1B]">*</span>
                    </label>
                    <div className="relative">
                      <User className="w-4 h-4 text-[#5C6677] absolute left-3.5 top-3.5" />
                      <input
                        type="text"
                        value={deliveryAddress.fullName}
                        onChange={(e) => {
                          updateDeliveryAddress({ fullName: e.target.value });
                          if (fieldErrors.delivery_fullName) setFieldErrors(prev => ({ ...prev, delivery_fullName: '' }));
                        }}
                        placeholder={t('e.g. Tanvir Ahmed (Office)', 'যেমন: তানভীর আহমেদ (অফিস)')}
                        className={`w-full pl-10 pr-3.5 py-2.5 sm:py-3 text-xs sm:text-sm rounded-xl border ${
                          fieldErrors.delivery_fullName ? 'border-red-500 ring-1 ring-red-500/20' : 'border-[#C5CBD4]'
                        } bg-[#FCFBF8] placeholder:text-[#5C6677] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/20 text-[#1E2530] font-medium`}
                      />
                    </div>
                    {fieldErrors.delivery_fullName && (
                      <p className="text-[11px] text-[#991B1B] mt-1">{fieldErrors.delivery_fullName}</p>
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
                        value={deliveryAddress.phone.replace(/\D/g, '').replace(/^880/, '0').slice(0, 11)}
                        onChange={(e) => handleDeliveryPhoneInputChange(e.target.value)}
                        placeholder="01712345678"
                        maxLength={14}
                        className={`w-full pl-10 pr-3.5 py-2.5 sm:py-3 text-xs sm:text-sm rounded-xl border ${
                          fieldErrors.delivery_phone ? 'border-red-500 ring-1 ring-red-500/20' : 'border-[#C5CBD4]'
                        } bg-[#FCFBF8] placeholder:text-[#5C6677] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/20 text-[#1E2530] font-mono tabular-nums font-bold`}
                      />
                    </div>
                    {fieldErrors.delivery_phone && (
                      <p className="text-[11px] text-[#991B1B] mt-1">{fieldErrors.delivery_phone}</p>
                    )}
                  </div>

                  {/* Delivery Division */}
                  <div>
                    <label className="text-xs font-bold text-[#1E2530] block mb-1.5">
                      {t('Delivery Division (বিভাগ)', 'ডেলিভারি বিভাগ')} <span className="text-[#991B1B]">*</span>
                    </label>
                    <select
                      value={deliveryAddress.division || 'Chattogram'}
                      onChange={(e) => handleDeliveryDivisionChange(e.target.value)}
                      className="w-full p-2.5 sm:p-3 text-xs sm:text-sm rounded-xl border border-[#C5CBD4] bg-[#FCFBF8] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/20 font-semibold cursor-pointer text-[#1E2530]"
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
                      {t('Delivery District (জেলা)', 'ডেলিভারি জেলা')} <span className="text-[#991B1B]">*</span>
                    </label>
                    <select
                      value={deliveryAddress.district || deliveryCurrentDistrict.id}
                      onChange={(e) => handleDeliveryDistrictChange(e.target.value)}
                      className="w-full p-2.5 sm:p-3 text-xs sm:text-sm rounded-xl border border-[#C5CBD4] bg-[#FCFBF8] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/20 font-semibold cursor-pointer text-[#1E2530]"
                    >
                      {deliveryAvailableDistricts.map(dist => (
                        <option key={dist.id} value={dist.id}>
                          {t(dist.nameEn, dist.nameBn)}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Delivery Thana */}
                  <div>
                    <label className="text-xs font-bold text-[#1E2530] block mb-1.5">
                      {t('Delivery Thana / Upazila', 'ডেলিভারি থানা/উপজেলা')} <span className="text-[#991B1B]">*</span>
                    </label>
                    <select
                      value={deliveryAddress.thana || ''}
                      onChange={(e) => handleDeliveryThanaChange(e.target.value)}
                      className="w-full p-2.5 sm:p-3 text-xs sm:text-sm rounded-xl border border-[#C5CBD4] bg-[#FCFBF8] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/20 font-semibold cursor-pointer text-[#1E2530]"
                    >
                      <option value="">{t('-- Select Thana / Upazila --', '-- থানা/উপজেলা বেছে নিন --')}</option>
                      {deliveryAvailableThanas.map(tOption => (
                        <option key={tOption.id} value={tOption.id}>
                          {t(tOption.nameEn, tOption.nameBn)}
                        </option>
                      ))}
                    </select>
                    {fieldErrors.delivery_thana && (
                      <p className="text-[11px] text-[#991B1B] mt-1">{fieldErrors.delivery_thana}</p>
                    )}
                  </div>

                  {/* Delivery Street & House Address */}
                  <div>
                    <label className="text-xs font-bold text-[#1E2530] block mb-1.5">
                      {t('Delivery House #, Road #, Sector / Block', 'ডেলিভারি রাস্তা ও বাড়ির ঠিকানা')} <span className="text-[#991B1B]">*</span>
                    </label>
                    <input
                      type="text"
                      value={deliveryAddress.streetAddress}
                      onChange={(e) => {
                        updateDeliveryAddress({ streetAddress: e.target.value });
                        if (fieldErrors.delivery_streetAddress) setFieldErrors(prev => ({ ...prev, delivery_streetAddress: '' }));
                      }}
                      placeholder={t('e.g. House 12, Road 7, Dhanmondi', 'যেমন: বাড়ি ১২, রোড ৭, ধানমন্ডি')}
                      className={`w-full p-2.5 sm:p-3 text-xs sm:text-sm rounded-xl border ${
                        fieldErrors.delivery_streetAddress ? 'border-red-500 ring-1 ring-red-500/20' : 'border-[#C5CBD4]'
                      } bg-[#FCFBF8] placeholder:text-[#5C6677] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/20 text-[#1E2530]`}
                    />
                    {fieldErrors.delivery_streetAddress && (
                      <p className="text-[11px] text-[#991B1B] mt-1">{fieldErrors.delivery_streetAddress}</p>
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
                      className="w-full p-2.5 sm:p-3 text-xs sm:text-sm rounded-xl border border-[#C5CBD4] bg-[#FCFBF8] placeholder:text-[#5C6677] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/20 text-[#1E2530]"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Navigation Footer */}
      <div className="flex items-center justify-between pt-4">
        <button
          onClick={() => {
            setActiveStep('customize');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          className="px-5 py-3 rounded-xl border border-[#C5CBD4] bg-[#FCFBF8] hover:bg-[#EFECE6] text-[#1E2530] text-xs sm:text-sm font-bold flex items-center gap-2 transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{t('Back to Customize Style', 'স্টাইলিংয়ে ফিরে যান')}</span>
        </button>

        <button
          onClick={validateAndProceed}
          className="px-7 py-3.5 bg-[#2C3A52] hover:bg-[#1F2A3D] text-[#FCFBF8] rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 transition-all shadow-xs cursor-pointer"
        >
          <span>{t('Proceed to Review & Checkout', 'রিভিউ ও পেমেন্টে যান')}</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>

      <MobileBottomActionBar
        step="pickup_details"
        onNext={validateAndProceed}
      />
    </div>
  );
};
