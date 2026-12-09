import React, { useState, useMemo } from 'react';
import { useTailor } from '../context/TailorContext';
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
  calculateHaversineDistanceKm,
  DEFAULT_SHOP_LAT,
  DEFAULT_SHOP_LNG,
  findMatchingFreePickupZone,
  findMatchingConfiguredZone,
  isFreePickupEligibleZone,
  resolveZoneDeliveryFee,
  resolveConfiguredFreePickupZones
} from '../utils/geoDistance';
import { FabricProduct } from '../types/tailor';
import { getFabricAvailabilityStatus } from '../utils/stockAvailability';
import { MobileBottomActionBar } from './MobileBottomActionBar';
import { PickupAddressSchema, formatZodErrors, formatBDPhoneInput, normalizeBDPhone } from '../utils/validation';
import { toast } from 'sonner';
import { 
  Truck, 
  ArrowLeft, 
  ArrowRight, 
  ShieldCheck, 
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
  Navigation,
  AlertTriangle,
  Search,
  X,
  Sparkles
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
    measurementMethod,
    referenceClothDetails,
    updateReferenceClothDetails,
    setActiveStep, 
    calculatePricing 
  } = useTailor();

  const [showFabricPicker, setShowFabricPicker] = useState(!selectedShopFabric);
  const [pickerSearch, setPickerSearch] = useState('');
  const [pickerMaterials, setPickerMaterials] = useState<string[]>([]);
  const [pickerColors, setPickerColors] = useState<string[]>([]);
  const [pickerRecommendedOnly, setPickerRecommendedOnly] = useState(false);
  const [pickerInStockOnly, setPickerInStockOnly] = useState(true);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [isDetectingGps, setIsDetectingGps] = useState(false);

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

  // Available thanas for current district
  const availableThanas = useMemo(() => {
    return getThanasForDistrict(currentDistrict.id);
  }, [currentDistrict]);

  const enabledFreeZones = useMemo(
    () => resolveConfiguredFreePickupZones(shopSettings?.freePickupZones).filter(isFreePickupEligibleZone),
    [shopSettings?.freePickupZones]
  );

  const isSampleRunnerActive =
    measurementMethod === 'reference_sample' &&
    referenceClothDetails.pickupMode !== 'photo_only' &&
    !referenceClothDetails.usePhotoAndDimensionsOnly;

  const isSampleDefaultDelivery =
    isSampleRunnerActive && referenceClothDetails.useAsDefaultDelivery !== false;

  const matchedSampleZone = useMemo(
    () =>
      isSampleRunnerActive
        ? findMatchingFreePickupZone(shopSettings?.freePickupZones, {
            freePickupZoneId: referenceClothDetails.samplePickupAddress?.freePickupZoneId,
            selectedPickupZoneId: referenceClothDetails.selectedPickupZoneId,
            district: referenceClothDetails.samplePickupAddress?.district,
            thana: referenceClothDetails.samplePickupAddress?.thana,
            area: referenceClothDetails.samplePickupAddress?.area,
          })
        : undefined,
    [
      shopSettings?.freePickupZones,
      isSampleRunnerActive,
      referenceClothDetails.samplePickupAddress,
      referenceClothDetails.selectedPickupZoneId,
    ]
  );

  const matchedFreeZone = useMemo(
    () =>
      findMatchingFreePickupZone(shopSettings?.freePickupZones, {
        freePickupZoneId: pickupAddress.freePickupZoneId,
        selectedPickupZoneId: isSampleDefaultDelivery ? referenceClothDetails.selectedPickupZoneId : undefined,
        oxygenZoneId: pickupAddress.oxygenZoneId,
        district: pickupAddress.district,
        thana: pickupAddress.thana,
        area: pickupAddress.area,
      }),
    [shopSettings?.freePickupZones, pickupAddress, isSampleDefaultDelivery, referenceClothDetails.selectedPickupZoneId]
  );

  const matchedConfiguredZone = useMemo(
    () =>
      findMatchingConfiguredZone(shopSettings?.freePickupZones, {
        freePickupZoneId: pickupAddress.freePickupZoneId,
        selectedPickupZoneId: isSampleDefaultDelivery ? referenceClothDetails.selectedPickupZoneId : undefined,
        oxygenZoneId: pickupAddress.oxygenZoneId,
        district: pickupAddress.district,
        thana: pickupAddress.thana,
        area: pickupAddress.area,
      }),
    [shopSettings?.freePickupZones, pickupAddress, isSampleDefaultDelivery, referenceClothDetails.selectedPickupZoneId]
  );

  const pickupEligibility = useMemo(() => {
    if (matchedFreeZone) {
      return {
        eligible: true,
        distanceKm: matchedFreeZone.approxDistanceKm ?? pickupAddress.distanceFromShopKm ?? 0.5,
        maxRadiusKm: shopSettings?.pickupServiceRadiusKm ?? 3.0,
        zoneNameEn: matchedFreeZone.nameEn,
        zoneNameBn: matchedFreeZone.nameBn,
        reasonEn: `${matchedFreeZone.nameEn} is an active Free Pickup & Delivery area (৳0).`,
        reasonBn: `${matchedFreeZone.nameBn} একটি নির্ধারিত ফ্রি পিকআপ ও ডেলিভারি এলাকা (৳০)।`,
      };
    }
    if (matchedConfiguredZone) {
      const fee = resolveZoneDeliveryFee(matchedConfiguredZone, 0);
      return {
        eligible: true,
        distanceKm: matchedConfiguredZone.approxDistanceKm ?? pickupAddress.distanceFromShopKm ?? 1.5,
        maxRadiusKm: shopSettings?.pickupServiceRadiusKm ?? 3.0,
        zoneNameEn: matchedConfiguredZone.nameEn,
        zoneNameBn: matchedConfiguredZone.nameBn,
        reasonEn: `${matchedConfiguredZone.nameEn} is a configured service zone (Delivery fee ৳${fee}).`,
        reasonBn: `${matchedConfiguredZone.nameBn} একটি নির্ধারিত সার্ভিস এলাকা (ডেলিভারি চার্জ ৳${fee})।`,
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
      shopLat: shopSettings?.shopLat ?? DEFAULT_SHOP_LAT,
      shopLng: shopSettings?.shopLng ?? DEFAULT_SHOP_LNG,
      maxRadiusKm: shopSettings?.pickupServiceRadiusKm ?? 3.0
    });
  }, [matchedFreeZone, matchedConfiguredZone, pickupAddress, shopSettings]);

  const fallbackDeliveryCharge = getDeliveryChargeForDistrict(
    currentDistrict.id,
    pickupEligibility.distanceKm,
    shopSettings?.pickupServiceRadiusKm ?? 3.0,
    {
      localPickupFee: shopSettings?.localPickupFee,
      chattogramCityDeliveryFee: shopSettings?.chattogramCityDeliveryFee,
      nationwideCourierFee: shopSettings?.nationwideCourierFee,
      standardPickupFee: shopSettings?.standardPickupFee
    }
  );
  const rawDeliveryCharge = matchedConfiguredZone
    ? resolveZoneDeliveryFee(matchedConfiguredZone, fallbackDeliveryCharge)
    : fallbackDeliveryCharge;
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

    updatePickupAddress({
      division: newDiv,
      district: firstDistrict.id,
      thana: firstThana.id,
      area: firstThana.nameEn,
      freePickupZoneId: matched?.id,
      oxygenZoneId: firstDistrict.id === 'chattogram' ? 'oxygen_mor' : undefined,
      customerLat: firstDistrict.id === 'chattogram' ? DEFAULT_SHOP_LAT : undefined,
      customerLng: firstDistrict.id === 'chattogram' ? DEFAULT_SHOP_LNG : undefined,
      distanceFromShopKm: firstDistrict.id === 'chattogram' ? 0.2 : 12.0
    });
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

    updatePickupAddress({
      district: newDistrictId,
      thana: firstThana.id,
      area: firstThana.nameEn,
      freePickupZoneId: matched?.id,
      oxygenZoneId: newDistrictId === 'chattogram' ? 'oxygen_mor' : undefined,
      customerLat: newDistrictId === 'chattogram' ? DEFAULT_SHOP_LAT : undefined,
      customerLng: newDistrictId === 'chattogram' ? DEFAULT_SHOP_LNG : undefined,
      distanceFromShopKm: newDistrictId === 'chattogram' ? 0.2 : 12.0
    });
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
    updatePickupAddress({
      thana: newThanaId,
      area: thanaObj ? thanaObj.nameEn : newThanaId,
      freePickupZoneId: matchedFree?.id,
      oxygenZoneId: matchedZone ? matchedZone.id : undefined,
      customerLat: matchedZone ? matchedZone.lat : undefined,
      customerLng: matchedZone ? matchedZone.lng : undefined,
      distanceFromShopKm: matchedZone ? matchedZone.approxDistanceKm : 12.0
    });
    if (fieldErrors.thana) {
      setFieldErrors(prev => ({ ...prev, thana: '' }));
    }
  };

  const handleZoneChange = (zoneId: string) => {
    const freeZone = enabledFreeZones.find((z) => z.id === zoneId);
    const oxygenZone = OXYGEN_CHATTOGRAM_ZONES.find(z => z.id === zoneId);
    const targetZone = freeZone || oxygenZone;
    if (!targetZone) return;

    const districtId = freeZone?.districtId || 'chattogram';
    const districtObj = BANGLADESH_64_DISTRICTS.find((d) => d.id === districtId);
    const lat = targetZone.lat;
    const lng = targetZone.lng;
    const distKm =
      typeof lat === 'number' && typeof lng === 'number'
        ? calculateHaversineDistanceKm(
            shopSettings?.shopLat ?? DEFAULT_SHOP_LAT,
            shopSettings?.shopLng ?? DEFAULT_SHOP_LNG,
            lat,
            lng
          )
        : targetZone.approxDistanceKm ?? 1.0;

    updatePickupAddress({
      division: districtObj?.divisionEn || 'Chattogram',
      district: districtId,
      thana: targetZone.thanaId,
      area: targetZone.nameEn,
      freePickupZoneId: freeZone?.id,
      oxygenZoneId: oxygenZone ? oxygenZone.id : undefined,
      ...(typeof lat === 'number' ? { customerLat: lat } : {}),
      ...(typeof lng === 'number' ? { customerLng: lng } : {}),
      distanceFromShopKm: distKm
    });

    if (freeZone && isSampleDefaultDelivery) {
      updateReferenceClothDetails({
        selectedPickupZoneId: freeZone.id,
        selectedPickupZoneName: freeZone.nameEn,
        selectedPickupZoneNameBn: freeZone.nameBn,
        samplePickupAddress: {
          fullName: referenceClothDetails.samplePickupAddress?.fullName ?? pickupAddress.fullName ?? '',
          phone: referenceClothDetails.samplePickupAddress?.phone ?? pickupAddress.phone ?? '',
          division: districtObj?.divisionEn || 'Chattogram',
          district: districtId,
          thana: targetZone.thanaId,
          area: targetZone.nameEn,
          freePickupZoneId: freeZone.id,
          streetAddress: referenceClothDetails.samplePickupAddress?.streetAddress ?? pickupAddress.streetAddress ?? '',
          apartmentFloor: referenceClothDetails.samplePickupAddress?.apartmentFloor ?? pickupAddress.apartmentFloor ?? '',
          pickupDate: referenceClothDetails.samplePickupAddress?.pickupDate || pickupAddress.pickupDate || new Date(Date.now() + 86400000).toISOString().split('T')[0],
          pickupSlot: referenceClothDetails.samplePickupAddress?.pickupSlot || pickupAddress.pickupSlot || 'morning',
          ...(typeof lat === 'number' ? { customerLat: lat } : {}),
          ...(typeof lng === 'number' ? { customerLng: lng } : {}),
          distanceFromShopKm: distKm,
        },
      });
    }
  };

  const handleToggleDefaultDeliveryMode = (makeDefault: boolean) => {
    const sAddr = referenceClothDetails.samplePickupAddress;
    if (makeDefault) {
      updateReferenceClothDetails({ useAsDefaultDelivery: true });
      if (sAddr) {
        updatePickupAddress({
          fullName: sAddr.fullName || pickupAddress.fullName,
          phone: sAddr.phone || pickupAddress.phone,
          division: sAddr.division || 'Chattogram',
          district: sAddr.district || 'chattogram',
          thana: sAddr.thana || 'oxygen_bayazid',
          area: sAddr.area || matchedSampleZone?.nameEn || '',
          freePickupZoneId: sAddr.freePickupZoneId || matchedSampleZone?.id,
          oxygenZoneId: sAddr.district === 'chattogram' ? (sAddr.freePickupZoneId || matchedSampleZone?.id) : undefined,
          streetAddress: sAddr.streetAddress || '',
          apartmentFloor: sAddr.apartmentFloor || '',
          pickupDate: sAddr.pickupDate || pickupAddress.pickupDate,
          pickupSlot: sAddr.pickupSlot || pickupAddress.pickupSlot,
          ...(typeof sAddr.customerLat === 'number' ? { customerLat: sAddr.customerLat } : {}),
          ...(typeof sAddr.customerLng === 'number' ? { customerLng: sAddr.customerLng } : {}),
          ...(typeof sAddr.distanceFromShopKm === 'number' ? { distanceFromShopKm: sAddr.distanceFromShopKm } : {}),
        });
      }
      toast.success(t('Delivery address synced to Sample Pickup location (৳0)', 'ডেলিভারি ঠিকানা স্যাম্পল পিকআপ ঠিকানায় সেট হয়েছে (৳০)'));
    } else {
      updateReferenceClothDetails({ useAsDefaultDelivery: false });
      updatePickupAddress({
        area: '',
        thana: '',
        streetAddress: '',
        apartmentFloor: '',
        freePickupZoneId: undefined,
        oxygenZoneId: undefined,
        customerLat: undefined,
        customerLng: undefined,
        distanceFromShopKm: undefined,
      });
      toast.info(t('Sample pickup remains separate. Enter your final delivery address below.', 'স্যাম্পল পিকআপ আলাদা রাখা হয়েছে। নিচে আপনার চূড়ান্ত ডেলিভারি ঠিকানা লিখুন।'));
    }
  };

  const handleDetectGpsLocation = () => {
    setIsDetectingGps(true);
    if (typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const lat = Number(pos.coords.latitude.toFixed(5));
          const lng = Number(pos.coords.longitude.toFixed(5));
          const distKm = calculateHaversineDistanceKm(
            shopSettings?.shopLat ?? DEFAULT_SHOP_LAT,
            shopSettings?.shopLng ?? DEFAULT_SHOP_LNG,
            lat,
            lng
          );
          updatePickupAddress({
            customerLat: lat,
            customerLng: lng,
            distanceFromShopKm: distKm
          });
          setIsDetectingGps(false);
          toast.success(
            t(
              `GPS Location set (${distKm.toFixed(2)} km from Oxygen Workshop)`,
              `জিপিএস অবস্থান শনাক্ত হয়েছে (অক্সিজেন শপ থেকে ${distKm.toFixed(2)} কি.মি.)`
            )
          );
        },
        () => {
          // Graceful fallback to Oxygen Mor in preview iframe when browser blocks geolocation
          const fallbackZone = OXYGEN_CHATTOGRAM_ZONES[0];
          updatePickupAddress({
            division: 'Chattogram',
            district: 'chattogram',
            thana: fallbackZone.thanaId,
            area: fallbackZone.nameEn,
            oxygenZoneId: fallbackZone.id,
            customerLat: fallbackZone.lat,
            customerLng: fallbackZone.lng,
            distanceFromShopKm: fallbackZone.approxDistanceKm
          });
          setIsDetectingGps(false);
          toast.info(
            t(
              'Set to Oxygen Mor, Chattogram (0.2 km from Atelier). You can also pick any neighborhood from the list.',
              'অক্সিজেন মোড়, চট্টগ্রাম (০.২ কি.মি.) সেট করা হয়েছে। তালিকা থেকেও এলাকা বেছে নিতে পারেন।'
            )
          );
        },
        { timeout: 5000 }
      );
    } else {
      setIsDetectingGps(false);
    }
  };

  const handlePhoneInputChange = (rawVal: string) => {
    const formatted = formatBDPhoneInput(rawVal);
    updatePickupAddress({ phone: formatted });
    if (fieldErrors.phone) {
      setFieldErrors(prev => ({ ...prev, phone: '' }));
    }
  };

  const isOwnFabric = fabricDetails.fabricSource === 'customer_provided';

  const handleSelectFabricSource = (mode: 'shop_fabric' | 'customer_provided') => {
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
      toast.error(t('Please complete required delivery address fields correctly', 'অনুগ্রহ করে আবশ্যক ডেলিভারি ঠিকানার তথ্য সঠিকভাবে পূরণ করুন'));
      return false;
    }

    if (isSampleRunnerActive) {
      if (isSampleDefaultDelivery && !matchedFreeZone) {
        toast.error(
          t(
            'Sample Pickup runner collection is strictly limited to active Free Pickup & Delivery areas. Please select a free zone below or deliver to a different address.',
            'স্যাম্পল পিকআপ রাইডার সেবা শুধুমাত্র নির্ধারিত ফ্রি পিকআপ ও ডেলিভারি এলাকায় প্রযোজ্য। অনুগ্রহ করে একটি ফ্রি এলাকা বেছে নিন অথবা আলাদা ডেলিভারি ঠিকানা ব্যবহার করুন।'
          )
        );
        return false;
      }
      if (!isSampleDefaultDelivery && !matchedSampleZone) {
        toast.error(
          t(
            'Please choose an active Free Pickup & Delivery area for Sample Pickup in Step 2 (Measurements).',
            'অনুগ্রহ করে ধাপ ২ (পরিমাপ)-এ স্যাম্পল পিকআপের জন্য একটি ফ্রি এলাকা নির্বাচন করুন।'
          )
        );
        return false;
      }
    }

    if (isOwnFabric && !pickupEligibility.eligible) {
      toast.error(t(pickupEligibility.reasonEn, pickupEligibility.reasonBn));
      return false;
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
                {t('Step 3 of 4: Fabric Source & Doorstep Address', 'ধাপ ৩/৪: কাপড় নির্বাচন ও ডেলিভারি ঠিকানা')}
              </span>
              <span className="text-xs text-[#434C5E] font-semibold">{t(activeGarment.nameEn, activeGarment.nameBn)}</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-bold text-[#1E2530] mt-1 font-serif-title">
              {t('Fabric Selection & Doorstep Pickup / Delivery', 'কাপড়ের উৎস ও ডোরস্টেপ ঠিকানা')}
            </h2>
            <p className="text-xs text-[#434C5E]">
              {t('Choose between our curated atelier fabrics or request doorstep pickup for your own fabric at home.', 'অ্যাটেলিয়ারের প্রিমিয়াম কাপড় বেছে নিন অথবা আপনার বাসায় থাকা কাপড় পিকআপের জন্য শিডিউল করুন।')}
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
            <div className="flex items-center justify-between">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#2C3A52] bg-[#FCFBF8] px-2.5 py-0.5 rounded border border-[#C5CBD4]">
                  {t('Doorstep Fabric Pickup', 'হোম কাপড় পিকআপ')}
                </span>
                <h4 className="text-sm sm:text-base font-bold text-[#1E2530] mt-1">
                  {t('Describe Your Fabric & Preferred Pickup Schedule', 'আপনার কাপড়ের বিবরণ ও পিকআপ সময় জানান')}
                </h4>
              </div>
              <span className="text-xs font-mono font-bold text-[#166534] bg-[#EDF7F0] px-2.5 py-1 rounded-lg border border-[#B8E1C6]">
                {t('Fabric Cost: ৳0', 'কাপড়ের মূল্য: ৳০')}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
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

      {/* SECTION 2: DELIVERY ADDRESS & OXYGEN, CHATTOGRAM 3KM RADIUS VALIDATION */}
      <div className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-5 sm:p-6 shadow-xs space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#DCE0E6]">
          <h3 className="text-base font-bold text-[#1E2530] flex items-center gap-2 font-serif-title">
            <MapPin className="w-5 h-5 text-[#2C3A52]" />
            <span>
              {isOwnFabric
                ? t('2. Fabric Pickup & Garment Delivery Address (পিকআপ ও ডেলিভারি ঠিকানা)', '২. কাপড় পিকআপ ও ডেলিভারি ঠিকানা')
                : isSampleRunnerActive && !isSampleDefaultDelivery
                ? t('2. Final Garment Delivery Address (পোশাক ডেলিভারির ঠিকানা)', '২. পোশাক ডেলিভারির ঠিকানা')
                : t('2. Garment Delivery Address (পোশাক ডেলিভারির ঠিকানা)', '২. পোশাক ডেলিভারির ঠিকানা')}
            </span>
          </h3>
          <span className={`text-xs font-bold px-3 py-1 rounded-lg border self-start sm:self-auto ${
            deliveryCharge === 0
              ? 'text-emerald-800 bg-emerald-50 border-emerald-200'
              : 'text-[#2C3A52] bg-[#E8ECF2] border-[#C5CBD4]'
          }`}>
            {deliveryCharge === 0
              ? `${currentDistrict.nameEn}: ${t('FREE Delivery (৳0)', 'ফ্রি ডেলিভারি (৳০)')}`
              : `${currentDistrict.nameEn}: ৳${deliveryCharge} ${t('Delivery Fee', 'ডেলিভারি চার্জ')}`}
          </span>
        </div>

        {/* Oxygen, Chattogram 3-km Service Radius & Location Selector Card */}
        <div className={`p-4 rounded-xl border space-y-3 ${
          isOwnFabric && !pickupEligibility.eligible
            ? 'bg-red-50/80 border-red-300'
            : pickupEligibility.eligible
              ? 'bg-[#EDF7F0] border-[#B8E1C6]'
              : 'bg-[#EFECE6] border-[#C5CBD4]'
        }`}>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              {isOwnFabric && !pickupEligibility.eligible ? (
                <AlertTriangle className="w-5 h-5 text-[#991B1B] shrink-0 mt-0.5" />
              ) : (
                <ShieldCheck className="w-5 h-5 text-[#166534] shrink-0 mt-0.5" />
              )}
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-bold text-[#1E2530]">
                    {t(
                      `Atelier Location: ${shopSettings?.shopArea || 'Oxygen, Chattogram'} (${shopSettings?.pickupServiceRadiusKm ?? 3.0} km Local Pickup Zone)`,
                      `শপের অবস্থান: অক্সিজেন, চট্টগ্রাম (${shopSettings?.pickupServiceRadiusKm ?? 3.0} কি.মি. লোকাল পিকআপ জোন)`
                    )}
                  </span>
                  <span className={`text-[11px] font-mono font-bold px-2 py-0.5 rounded border ${
                    pickupEligibility.eligible
                      ? 'bg-white text-[#166534] border-[#B8E1C6]'
                      : 'bg-white text-[#991B1B] border-red-300'
                  }`}>
                    {pickupEligibility.distanceKm.toFixed(2)} km {t('from Oxygen Shop', 'দূরত্ব')}
                  </span>
                </div>
                <p className="text-xs text-[#434C5E] mt-1">
                  {t(pickupEligibility.reasonEn, pickupEligibility.reasonBn)}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleDetectGpsLocation}
              disabled={isDetectingGps}
              className="px-3.5 py-2 bg-[#2C3A52] hover:bg-[#1F2A3D] text-[#FCFBF8] text-xs font-bold rounded-xl flex items-center gap-1.5 shrink-0 cursor-pointer shadow-xs"
            >
              <Navigation className="w-3.5 h-3.5" />
              <span>{isDetectingGps ? t('Locating...', 'শনাক্ত হচ্ছে...') : t('Verify GPS Distance', 'জিপিএস দূরত্ব যাচাই')}</span>
            </button>
          </div>

          {/* Sample Pickup Sync / Separate Address Banner */}
          {isSampleRunnerActive && !isSampleDefaultDelivery && (
            <div className="p-3.5 rounded-xl border border-indigo-200 bg-indigo-50/80 text-xs text-slate-900 space-y-2">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="space-y-0.5">
                  <span className="font-bold text-indigo-950 flex items-center gap-1.5">
                    <Check className="w-4 h-4 text-emerald-700 shrink-0" />
                    {t(
                      `Sample Pickup Scheduled Separately: ${matchedSampleZone ? t(matchedSampleZone.nameEn, matchedSampleZone.nameBn) : t('Free Zone', 'ফ্রি এলাকা')} (৳0 Runner Collection)`,
                      `স্যাম্পল পিকআপ আলাদা ঠিকানায়: ${matchedSampleZone ? t(matchedSampleZone.nameEn, matchedSampleZone.nameBn) : 'ফ্রি এলাকা'} (৳০ রাইডার সংগ্রহ)`
                    )}
                  </span>
                  {referenceClothDetails.samplePickupAddress && (
                    <p className="text-[11px] text-slate-700 pl-5.5">
                      {referenceClothDetails.samplePickupAddress.streetAddress}
                      {referenceClothDetails.samplePickupAddress.apartmentFloor ? `, ${referenceClothDetails.samplePickupAddress.apartmentFloor}` : ''}
                      {' · '}
                      {referenceClothDetails.samplePickupAddress.fullName} ({referenceClothDetails.samplePickupAddress.phone})
                      {' · '}
                      {referenceClothDetails.samplePickupAddress.pickupDate}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0 flex-wrap">
                  <button
                    type="button"
                    onClick={() => handleToggleDefaultDeliveryMode(true)}
                    className="px-2.5 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-[11px] font-bold cursor-pointer"
                  >
                    {t('Use Sample Address for Delivery (৳0)', 'স্যাম্পল ঠিকানা ডেলিভারিতে ব্যবহার করুন (৳০)')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveStep('measurements')}
                    className="px-2.5 py-1.5 bg-white hover:bg-slate-100 text-indigo-900 border border-indigo-200 rounded-lg text-[11px] font-bold cursor-pointer"
                  >
                    {t('Edit Sample Pickup', 'পিকআপ পরিবর্তন')}
                  </button>
                </div>
              </div>
              <p className="text-[11px] text-indigo-900/80">
                {t(
                  'Your final garment delivery location and fee below will use the separate delivery address you enter here.',
                  'নিচে আপনার চূড়ান্ত পোশাক ডেলিভারির ঠিকানা দিন—ডেলিভারি চার্জ সেই ঠিকানা অনুযায়ী নির্ধারিত হবে।'
                )}
              </p>
            </div>
          )}

          {isSampleRunnerActive && isSampleDefaultDelivery && (
            <div className={`p-3 rounded-xl border text-xs space-y-2 ${
              matchedFreeZone
                ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
                : 'bg-red-50 border-red-300 text-red-950'
            }`}>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <span className="font-bold flex items-center gap-1.5">
                  <MapPin className="w-4 h-4 shrink-0" />
                  {matchedFreeZone
                    ? t(
                        `Default Delivery Synced with Sample Pickup: ${matchedFreeZone.nameEn} (৳0 Pickup & Delivery)`,
                        `স্যাম্পল পিকআপ ও ডিফল্ট ডেলিভারি এলাকা: ${matchedFreeZone.nameBn} (৳০ পিকআপ ও ডেলিভারি)`
                      )
                    : t(
                        'Selected address is outside active Free Pickup & Delivery zones for Sample Runner Pickup.',
                        'নির্বাচিত ঠিকানা স্যাম্পল রাইডার পিকআপের ফ্রি এলাকার বাইরে।'
                      )}
                </span>
                <div className="flex items-center gap-2 shrink-0 flex-wrap">
                  <button
                    type="button"
                    onClick={() => handleToggleDefaultDeliveryMode(false)}
                    className="px-2.5 py-1.5 bg-white hover:bg-slate-100 text-slate-900 border border-emerald-300 rounded-lg text-[11px] font-bold cursor-pointer"
                  >
                    {t('Deliver to Different Address', 'আলাদা ঠিকানায় ডেলিভারি নিন')}
                  </button>
                  {!matchedFreeZone && (
                    <button
                      type="button"
                      onClick={() => updateReferenceClothDetails({ pickupMode: 'photo_only', usePhotoAndDimensionsOnly: true })}
                      className="px-2.5 py-1.5 bg-[#2C3A52] hover:bg-[#1F2A3D] text-white rounded-lg text-[11px] font-bold cursor-pointer"
                    >
                      {t('Switch Sample to Photo Only', 'স্যাম্পল শুধু ছবিতে পরিবর্তন করুন')}
                    </button>
                  )}
                </div>
              </div>

              {enabledFreeZones.length > 0 && (
                <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                  <label className="text-[11px] font-semibold shrink-0">
                    {t('Free Sample Zone:', 'ফ্রি স্যাম্পল এলাকা:')}
                  </label>
                  <select
                    value={matchedFreeZone?.id || ''}
                    onChange={(e) => handleZoneChange(e.target.value)}
                    className="flex-1 p-2 text-xs rounded-lg border border-emerald-300 bg-white text-slate-900 font-semibold cursor-pointer"
                  >
                    <option value="">{t('-- Select Free Pickup & Delivery Area --', '-- ফ্রি পিকআপ এলাকা বেছে নিন --')}</option>
                    {enabledFreeZones.map((fz) => (
                      <option key={fz.id} value={fz.id}>
                        {t(fz.nameEn, fz.nameBn)} — Free (৳0)
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          )}

          {/* Chattogram / Oxygen Neighborhood & Landmark Selector */}
          {(currentDistrict.id === 'chattogram' || isOwnFabric) && (
            <div className="pt-2 border-t border-[#C5CBD4]/60 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-bold text-[#1E2530] block mb-1">
                  {t('Select Oxygen / Chattogram Landmark (এলাকা ও দূরত্ব যাচাই)', 'অক্সিজেন / চট্টগ্রাম ল্যান্ডমার্ক নির্বাচন করুন')}
                </label>
                <select
                  value={pickupAddress.freePickupZoneId || pickupAddress.oxygenZoneId || ''}
                  onChange={(e) => handleZoneChange(e.target.value)}
                  className="w-full p-2 text-xs rounded-xl border border-[#C5CBD4] bg-[#FCFBF8] text-[#1E2530] font-semibold cursor-pointer"
                >
                  <option value="">{t('-- Select Chattogram / Oxygen Landmark --', '-- চট্টগ্রাম / অক্সিজেন ল্যান্ডমার্ক বেছে নিন --')}</option>
                  <optgroup label={t('✅ Within 3 km of Oxygen (Eligible for Own-Fabric Pickup)', '✅ অক্সিজেনের ৩ কি.মি. এর ভেতরে (পিকআপ যোগ্য)')}>
                    {OXYGEN_CHATTOGRAM_ZONES.filter(z => z.approxDistanceKm <= (shopSettings?.pickupServiceRadiusKm ?? 3.0)).map(zone => (
                      <option key={zone.id} value={zone.id}>
                        {t(zone.nameEn, zone.nameBn)} (~{zone.approxDistanceKm} km)
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label={t('⚠️ Outside 3 km Radius (Website Fabric / Ready-Made Only)', '⚠️ ৩ কি.মি. এর বাইরে (শুধু ওয়েবসাইটের কাপড় / রেডিমেড)')}>
                    {OXYGEN_CHATTOGRAM_ZONES.filter(z => z.approxDistanceKm > (shopSettings?.pickupServiceRadiusKm ?? 3.0)).map(zone => (
                      <option key={zone.id} value={zone.id}>
                        {t(zone.nameEn, zone.nameBn)} (~{zone.approxDistanceKm} km)
                      </option>
                    ))}
                  </optgroup>
                </select>
              </div>

              {isOwnFabric && !pickupEligibility.eligible && (
                <div className="flex flex-col justify-end">
                  <button
                    type="button"
                    onClick={() => handleSelectFabricSource('shop_fabric')}
                    className="w-full py-2 px-3 bg-[#2C3A52] hover:bg-[#1F2A3D] text-[#FCFBF8] rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
                  >
                    <Store className="w-3.5 h-3.5" />
                    <span>{t('Switch to Website Fabric + Tailoring (Nationwide Delivery)', 'ওয়েবসাইটের কাপড় + সেলাই বেছে নিন (সারাদেশে ডেলিভারি)')}</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
          {/* Customer Full Name */}
          <div>
            <label className="text-xs font-bold text-[#1E2530] block mb-1.5">
              {t('Full Name (আপনার নাম)', 'আপনার পুরো নাম')} <span className="text-[#991B1B]">*</span>
            </label>
            <div className="relative">
              <User className="w-4 h-4 text-[#5C6677] absolute left-3.5 top-3.5" />
              <input
                type="text"
                value={pickupAddress.fullName}
                onChange={(e) => {
                  updatePickupAddress({ fullName: e.target.value });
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
              {t('Mobile Number (মোবাইল নম্বর)', 'মোবাইল নম্বর')} <span className="text-[#991B1B]">*</span>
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
                } bg-[#FCFBF8] placeholder:text-[#5C6677] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/20 text-[#1E2530] font-mono font-bold`}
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
              value={pickupAddress.division || 'Dhaka'}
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
                if (fieldErrors.streetAddress) setFieldErrors(prev => ({ ...prev, streetAddress: '' }));
              }}
              placeholder={t('e.g. House 24, Road 5/A, Dhanmondi', 'যেমন: বাড়ি ২৪, রোড ৫/এ, ধানমন্ডি')}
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
              onChange={(e) => updatePickupAddress({ apartmentFloor: e.target.value })}
              placeholder={t('e.g. Flat 5B (5th Floor), Near Mastermind', 'যেমন: ফ্ল্যাট ৫বি, মাস্টারমাইন্ড স্কুলের পাশে')}
              className="w-full p-2.5 sm:p-3 text-xs sm:text-sm rounded-xl border border-[#C5CBD4] bg-[#FCFBF8] placeholder:text-[#5C6677] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/20 text-[#1E2530]"
            />
          </div>
        </div>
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
