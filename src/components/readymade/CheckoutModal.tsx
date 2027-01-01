import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import {
  X,
  MapPin,
  Phone,
  User,
  CreditCard,
  Truck,
  AlertCircle,
  ShieldCheck,
  Lock,
  ArrowRight,
  Sparkles,
  Calendar,
  Clock,
  Package,
  Scissors,
  BookmarkCheck,
  ChevronDown,
  ChevronUp,
  Tag,
  Check,
  Pencil
} from 'lucide-react';
import { useReadyMadeCart } from '../../context/ReadyMadeCartContext';
import { useTailor } from '../../context/TailorContext';
import { useAuth } from '../../context/AuthContext';
import { DeliveryPreference, ReadyMadeOrder } from '../../types/readyMade';
import { OrderSuccessModal } from './OrderSuccessModal';
import {
  OXYGEN_CHATTOGRAM_ZONES,
  DEFAULT_SHOP_LAT,
  DEFAULT_SHOP_LNG,
  DEFAULT_SERVICE_RADIUS_KM,
  validatePickupEligibility,
  resolveConfiguredFreePickupZones,
  resolveDeliveryPricing,
  calculateCartTotalsSummary,
  evaluateAdminServiceArea,
  resolveMixedDeliverySplitPolicy,
  resolveEstimatedDeliveryDays
} from '../../utils/geoDistance';
import { BANGLADESH_64_DISTRICTS, DistrictGeo } from '../../data/bangladeshGeo';
import { StoreFreeZoneMap, StoreFreeZoneSelection, MapFocusTarget } from '../maps/StoreFreeZoneMap';
import {
  getCoordinatesForBangladeshSelection,
  resolveBangladeshLocationFromPin,
  validateDistrictAndThana,
  formatDistrictThanaLabel,
} from '../../utils/bangladeshGeoResolver';
import { useRouter } from '../../context/RouterContext';
import { paymentApi, fetchWithTimeout } from '../../services/api';
import {
  ManualAdvanceFallbackPanel,
  type ManualAdvanceConfig,
  type PendingGatewayFallbackState,
} from '../payment/ManualAdvanceFallbackPanel';
import { ViewportPortal } from '../common/ViewportPortal';
import { formatBDT, toBengaliNumerals } from '../../utils/currency';
import { evaluateCodEligibility } from '../../utils/codEligibility';
import {
  evaluateAreaServiceability,
  isDistrictDisabled,
  isThanaDisabled,
  isLocalZoneDisabled,
} from '../../utils/areaAvailability';
import { AreaUnavailableBanner } from '../common/AreaUnavailableBanner';
import { calculateCartShopFabricAdvance } from '../../utils/shopFabricAdvance';
import {
  getDeliveryTierLabel,
  getStoredDeliveryDistrict,
  setStoredDeliveryDistrict,
  getStoredCheckoutLocation,
  setStoredCheckoutLocation,
  formatSplitReadyMadeEstimate,
} from '../../config/deliveryFees';

const PRIORITY_DISTRICTS = ['Chattogram', 'Dhaka', 'Gazipur', 'Narayanganj', 'Sylhet', "Cox's Bazar", 'Cumilla'];
const ORDERED_BD_DISTRICTS: DistrictGeo[] = [
  ...PRIORITY_DISTRICTS
    .map((name) => BANGLADESH_64_DISTRICTS.find((d) => d.nameEn.toLowerCase() === name.toLowerCase()))
    .filter((d): d is DistrictGeo => Boolean(d)),
  ...BANGLADESH_64_DISTRICTS.filter(
    (d) => !PRIORITY_DISTRICTS.some((p) => p.toLowerCase() === d.nameEn.toLowerCase())
  ),
];

const normalizeBdPhone = (raw: string): string =>
  String(raw || '')
    .replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d)))
    .replace(/[\s\-()]/g, '')
    .trim();

const findDistrictGeo = (nameOrId?: string | null): DistrictGeo | undefined => {
  if (!nameOrId) return undefined;
  const q = nameOrId.trim().toLowerCase();
  if (q === 'chittagong' || q === 'চট্টগ্রাম') {
    return BANGLADESH_64_DISTRICTS.find((d) => d.id === 'chattogram');
  }
  if (q === 'comilla' || q === 'কুমিল্লা') {
    return BANGLADESH_64_DISTRICTS.find((d) => d.id === 'cumilla');
  }
  return BANGLADESH_64_DISTRICTS.find(
    (d) => d.id.toLowerCase() === q || d.nameEn.toLowerCase() === q || d.nameBn === nameOrId.trim()
  );
};

interface StitchingAddressLike {
  fullName?: string;
  phone?: string;
  division?: string;
  district?: string;
  thana?: string;
  area?: string;
  streetAddress?: string;
  apartmentFloor?: string;
  landmark?: string;
  pickupDate?: string;
  pickupSlot?: 'morning' | 'afternoon' | 'evening' | string;
  oxygenZoneId?: string;
  freePickupZoneId?: string;
  customerLat?: number;
  customerLng?: number;
  formattedAddress?: string;
  routeSummary?: StoreFreeZoneSelection['routeSummary'];
}

const isValidBdPhoneStr = (raw?: string): boolean =>
  /^(?:\+?88)?(01[3-9]\d{8})$/.test(normalizeBdPhone(raw || ''));

const hasUserEnteredStitchingAddress = (addr?: StitchingAddressLike | null): boolean => {
  if (!addr) return false;
  const hasText = Boolean(
    addr.fullName?.trim() ||
      addr.phone?.trim() ||
      addr.streetAddress?.trim() ||
      addr.formattedAddress?.trim()
  );
  const hasPin =
    typeof addr.customerLat === 'number' &&
    Number.isFinite(addr.customerLat) &&
    typeof addr.customerLng === 'number' &&
    Number.isFinite(addr.customerLng);
  return hasText || hasPin;
};

const buildDetailedStreet = (addr?: StitchingAddressLike | null): string => {
  if (!addr) return '';
  const baseStreet = (addr.streetAddress || '').trim();
  const extraParts = [addr.apartmentFloor?.trim(), addr.landmark?.trim()].filter((p): p is string =>
    Boolean(p && (!baseStreet || !baseStreet.toLowerCase().includes(p.toLowerCase())))
  );
  if (baseStreet) {
    return [baseStreet, ...extraParts].join(', ');
  }
  return (addr.formattedAddress || '').trim();
};

interface SavedAddressItem {
  id: string;
  label: string;
  district: string;
  thana?: string | null;
  area: string;
  street: string;
  landmark?: string | null;
  is_default?: boolean;
  lat?: number;
  lng?: number;
  formatted_address?: string;
  pin_quality?: 'verified' | 'approximate' | 'needs_review';
}

const getTomorrowDateStr = () => {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return d.toISOString().split('T')[0];
};

const getTodayDateStr = () => new Date().toISOString().split('T')[0];

export const CheckoutModal: React.FC = () => {
  const {
    cart,
    cartCount,
    isCheckoutOpen,
    setIsCheckoutOpen,
    clearCart,
    subtotal,
    customizationSubtotal,
    appliedCoupon,
    couponDiscount,
    couponError,
    applyCoupon,
    removeCoupon,
    clearCouponError,
    getDeliveryFee,
    hasReadyMadeItems,
    hasTailoredItems,
    hasOwnFabricOrSampleInCart
  } = useReadyMadeCart();

  const {
    t,
    lang,
    shopSettings,
    pickupAddress: tailorPickupAddress,
    deliveryAddress: tailorDeliveryAddress,
    deliverySameAsPickup: tailorDeliverySameAsPickup,
  } = useTailor();
  const { user } = useAuth();

  // Contact & Delivery Address State
  const enabledAdminZones = useMemo(
    () =>
      resolveConfiguredFreePickupZones(shopSettings?.freePickupZones).filter(
        (z) => z.enabled !== false
      ),
    [shopSettings?.freePickupZones]
  );
  const pickupZonesList = useMemo(
    () => (enabledAdminZones.length > 0 ? enabledAdminZones : OXYGEN_CHATTOGRAM_ZONES),
    [enabledAdminZones]
  );

  const [customerName, setCustomerName] = useState(user?.name || '');
  const [customerPhone, setCustomerPhone] = useState(user?.phone || '');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [district, setDistrict] = useState(() => {
    const stored = getStoredDeliveryDistrict();
    return findDistrictGeo(stored)?.nameEn || 'Chattogram';
  });
  const [thana, setThana] = useState('');
  const [area, setArea] = useState('');
  const [oxygenZoneId, setOxygenZoneId] = useState('');
  const [deliveryLocationSource, setDeliveryLocationSource] = useState<'none' | 'map_pin' | 'manual'>('none');
  const [deliveryLat, setDeliveryLat] = useState<number | undefined>(undefined);
  const [deliveryLng, setDeliveryLng] = useState<number | undefined>(undefined);
  const [deliveryFormattedAddress, setDeliveryFormattedAddress] = useState<string | undefined>(undefined);
  const [deliveryRouteSummary, setDeliveryRouteSummary] = useState<StoreFreeZoneSelection['routeSummary']>(undefined);
  const [deliveryPinQuality, setDeliveryPinQuality] = useState<StoreFreeZoneSelection['pinQuality']>('verified');
  const [deliveryPinWarningNote, setDeliveryPinWarningNote] = useState<string | undefined>(undefined);
  const [deliveryMapFallbackAccepted, setDeliveryMapFallbackAccepted] = useState(false);
  const [deliveryMapFocusTarget, setDeliveryMapFocusTarget] = useState<MapFocusTarget | null>(null);
  const [showDeliveryPinError, setShowDeliveryPinError] = useState(false);

  // Mixed Order Delivery Coordination State
  const [deliveryPreference, setDeliveryPreference] = useState<DeliveryPreference>('combined');

  // Smart Own-Fabric / Sample Pickup State
  const [pickupDate, setPickupDate] = useState<string>(getTomorrowDateStr);
  const [pickupSlot, setPickupSlot] = useState<'morning' | 'afternoon' | 'evening'>('morning');
  const [differentPickupAddress, setDifferentPickupAddress] = useState(false);
  const [pickupZoneId, setPickupZoneId] = useState(pickupZonesList[0]?.id || 'oxygen_mor');
  const [pickupThana, setPickupThana] = useState(pickupZonesList[0]?.thanaId || 'oxygen_bayazid');
  const [pickupArea, setPickupArea] = useState(pickupZonesList[0]?.nameEn || 'Oxygen Mor & Bayazid Bostami Center');
  const [pickupAddress, setPickupAddress] = useState('');

  // Saved Addresses State (for logged-in users)
  const [savedAddresses, setSavedAddresses] = useState<SavedAddressItem[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState<string | null>(null);

  // Payment, Collapsible Coupon & Notes
  const [paymentMethod, setPaymentMethod] = useState<'cod' | 'bkash' | 'nagad' | 'card'>('cod');
  const [paymentPlan, setPaymentPlan] = useState<'advance_cod' | 'full_online'>('advance_cod');
  const [isCouponOpen, setIsCouponOpen] = useState(false);
  const [couponCodeInput, setCouponCodeInput] = useState('');
  const [isApplyingCoupon, setIsApplyingCoupon] = useState(false);
  const [notes, setNotes] = useState('');

  // Stitching Auto-Fill & Summary Card State
  const [prefilledFromStitching, setPrefilledFromStitching] = useState(false);
  const [isContactDeliveryCollapsed, setIsContactDeliveryCollapsed] = useState(false);
  const hasInitializedOpenRef = useRef(false);
  const stitchingPrefilledRef = useRef(false);

  // Submission State & Focus Refs
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [pickupDateError, setPickupDateError] = useState<string | null>(null);
  const [completedOrder, setCompletedOrder] = useState<ReadyMadeOrder | null>(null);
  const [paymentConfig, setPaymentConfig] = useState<{
    onlineGatewayAvailable: boolean;
    manualAdvance: ManualAdvanceConfig;
  } | null>(null);
  const [preferManualAdvance, setPreferManualAdvance] = useState(false);
  const [gatewayFallback, setGatewayFallback] = useState<PendingGatewayFallbackState | null>(null);
  const pendingReadyMadeOrderRef = useRef<any>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const phoneInputRef = useRef<HTMLInputElement>(null);
  const thanaSelectRef = useRef<HTMLSelectElement>(null);
  const addressInputRef = useRef<HTMLTextAreaElement>(null);
  const deliveryMapSectionRef = useRef<HTMLDivElement>(null);

  const { navigate } = useRouter();

  useEffect(() => {
    if (!isCheckoutOpen) return;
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
  }, [isCheckoutOpen]);

  const selectedDistrictGeo = useMemo(
    () => findDistrictGeo(district) || BANGLADESH_64_DISTRICTS[0],
    [district]
  );
  const chattogramAllThanas = useMemo(() => {
    const ctg = findDistrictGeo('chattogram');
    return ctg?.thanas || [];
  }, []);
  const chattogramOutsideThanas = useMemo(
    () => chattogramAllThanas.filter((th) => th.id !== 'oxygen_bayazid'),
    [chattogramAllThanas]
  );

  const isMixedOrder = hasReadyMadeItems && hasTailoredItems;
  const hasAccessoryItems = useMemo(
    () => cart.some((item) => item.item_type !== 'tailored' && !item.tailor_details && item.department === 'accessories'),
    [cart]
  );
  const hasClothesItems = useMemo(
    () => cart.some((item) => item.item_type !== 'tailored' && !item.tailor_details && item.department !== 'accessories'),
    [cart]
  );
  const readyItemsLabelEn =
    hasAccessoryItems && hasClothesItems
      ? 'ready-made & others'
      : hasAccessoryItems
      ? 'others'
      : 'ready-made garments';
  const readyItemsLabelBn =
    hasAccessoryItems && hasClothesItems
      ? 'রেডিমেড ও অন্যান্য'
      : hasAccessoryItems
      ? 'অন্যান্য'
      : 'রেডিমেড পোশাক';

  const codEligibility = useMemo(
    () => evaluateCodEligibility(district, shopSettings?.codAllowedDistricts),
    [district, shopSettings?.codAllowedDistricts]
  );
  const isCodAllowed = codEligibility.allowed;

  const applySavedAddress = useCallback((addr: SavedAddressItem) => {
    setSelectedAddressId(addr.id);
    setDeliveryRouteSummary(undefined);
    const matchedGeo = findDistrictGeo(addr.district);
    const matchedDistrict = matchedGeo?.nameEn || 'Chattogram';
    setDistrict(matchedDistrict);
    setStoredDeliveryDistrict(matchedDistrict);
    const streetFull = [addr.street, addr.landmark].filter(Boolean).join(', ');
    setDeliveryAddress(streetFull);

    let nextZoneId = '';
    let nextThanaId = '';
    let resolvedAreaText = addr.area || '';
    const areaLower = (addr.area || '').trim().toLowerCase();
    const thanaLower = (addr.thana || '').trim().toLowerCase();

    if (matchedDistrict === 'Chattogram') {
      const matchedZone = enabledAdminZones.find(
        (z) =>
          (areaLower && z.nameEn.toLowerCase().includes(areaLower)) ||
          (areaLower && areaLower.includes(z.nameEn.toLowerCase().split(',')[0])) ||
          (thanaLower && (z.id.toLowerCase() === thanaLower || z.thanaId.toLowerCase() === thanaLower))
      );
      if (matchedZone) {
        nextZoneId = matchedZone.id;
        nextThanaId = matchedZone.thanaId || 'oxygen_bayazid';
        resolvedAreaText = matchedZone.nameEn;
        setOxygenZoneId(matchedZone.id);
        setThana(nextThanaId);
        setArea(matchedZone.nameEn);
      } else {
        nextZoneId = '__outside_local__';
        setOxygenZoneId('__outside_local__');
        const geoMatch = validateDistrictAndThana({
          district: 'Chattogram',
          thana: addr.thana || addr.area,
          configuredZones: enabledAdminZones,
        });
        if (geoMatch.ok && geoMatch.thana) {
          nextThanaId = geoMatch.thana.id;
          resolvedAreaText = geoMatch.thana.nameEn;
          setThana(nextThanaId);
          setArea(geoMatch.thana.nameEn);
        } else {
          nextThanaId = '';
          resolvedAreaText = '';
          setThana('');
          setArea('');
        }
      }
    } else {
      setOxygenZoneId('');
      const geoMatch = validateDistrictAndThana({
        district: matchedDistrict,
        thana: addr.thana || addr.area,
      });
      if (geoMatch.ok && geoMatch.thana) {
        nextThanaId = geoMatch.thana.id;
        resolvedAreaText = geoMatch.thana.nameEn;
        setThana(nextThanaId);
        setArea(geoMatch.thana.nameEn);
      } else {
        nextThanaId = '';
        resolvedAreaText = '';
        setThana('');
        setArea('');
      }
    }

    const hasSavedCoords =
      typeof addr.lat === 'number' &&
      Number.isFinite(addr.lat) &&
      typeof addr.lng === 'number' &&
      Number.isFinite(addr.lng);

    if (hasSavedCoords) {
      setDeliveryLat(addr.lat as number);
      setDeliveryLng(addr.lng as number);
      setDeliveryFormattedAddress(
        addr.formatted_address ||
          [resolvedAreaText, matchedDistrict].filter(Boolean).join(', ') ||
          matchedDistrict
      );
      setDeliveryPinQuality(addr.pin_quality || 'verified');
      setDeliveryPinWarningNote(undefined);
      setDeliveryMapFallbackAccepted(false);
      setShowDeliveryPinError(false);
      setDeliveryLocationSource('map_pin');
      setDeliveryMapFocusTarget((prev) => ({
        lat: addr.lat as number,
        lng: addr.lng as number,
        zoom: 16,
        seq: (prev?.seq || 0) + 1,
      }));
    } else {
      setDeliveryLat(undefined);
      setDeliveryLng(undefined);
      setDeliveryFormattedAddress(undefined);
      setDeliveryPinWarningNote(undefined);
      setDeliveryMapFallbackAccepted(false);
      setShowDeliveryPinError(false);
      setDeliveryLocationSource(nextThanaId ? 'manual' : 'none');
      const targetCoords = getCoordinatesForBangladeshSelection({
        district: matchedDistrict,
        thana: nextThanaId || undefined,
        freePickupZoneId: nextZoneId && nextZoneId !== '__outside_local__' ? nextZoneId : undefined,
        configuredZones: enabledAdminZones,
      });
      if (targetCoords) {
        setDeliveryMapFocusTarget((prev) => ({
          lat: targetCoords.lat,
          lng: targetCoords.lng,
          zoom: targetCoords.zoom,
          seq: (prev?.seq || 0) + 1,
        }));
      }
    }
  }, [enabledAdminZones]);

  // Auto-fill customer contact, delivery address, map pin & pickup info from Fabric Stitching (runs once per open cycle)
  useEffect(() => {
    if (!isCheckoutOpen) {
      hasInitializedOpenRef.current = false;
      stitchingPrefilledRef.current = false;
      return;
    }
    if (hasInitializedOpenRef.current) return;
    hasInitializedOpenRef.current = true;

    let primaryDeliverySrc: StitchingAddressLike | undefined;
    let separatePickupSrc: StitchingAddressLike | undefined;
    let scheduleSrc: StitchingAddressLike | undefined;

    // Priority 1: Most recently added tailored item in cart with user-entered delivery/pickup details
    for (const item of cart) {
      const td = item.tailor_details;
      if (!td) continue;
      const orderSnap = td.fullTailorOrder;
      const snapPickup: StitchingAddressLike | undefined = orderSnap?.pickupAddress || td.pickupAddress;
      const snapDelivery: StitchingAddressLike | undefined = orderSnap?.deliveryAddress;
      const snapSameAsPickup =
        typeof orderSnap?.deliverySameAsPickup === 'boolean' ? orderSnap.deliverySameAsPickup : true;

      if (!snapSameAsPickup && hasUserEnteredStitchingAddress(snapDelivery)) {
        primaryDeliverySrc = snapDelivery;
        separatePickupSrc = hasUserEnteredStitchingAddress(snapPickup) ? snapPickup : undefined;
        scheduleSrc = snapPickup;
        break;
      }
      if (hasUserEnteredStitchingAddress(snapPickup)) {
        primaryDeliverySrc = snapPickup;
        separatePickupSrc = undefined;
        scheduleSrc = snapPickup;
        break;
      }
    }

    // Priority 2: Live Fabric Stitching form context (if user entered address during this session)
    if (!primaryDeliverySrc) {
      if (!tailorDeliverySameAsPickup && hasUserEnteredStitchingAddress(tailorDeliveryAddress)) {
        primaryDeliverySrc = tailorDeliveryAddress;
        separatePickupSrc = hasUserEnteredStitchingAddress(tailorPickupAddress)
          ? tailorPickupAddress
          : undefined;
        scheduleSrc = hasUserEnteredStitchingAddress(tailorPickupAddress) ? tailorPickupAddress : undefined;
      } else if (hasUserEnteredStitchingAddress(tailorPickupAddress)) {
        primaryDeliverySrc = tailorPickupAddress;
        separatePickupSrc = undefined;
        scheduleSrc = tailorPickupAddress;
      }
    }

    if (!primaryDeliverySrc) {
      stitchingPrefilledRef.current = false;
      setPrefilledFromStitching(false);
      setIsContactDeliveryCollapsed(false);
      return;
    }

    stitchingPrefilledRef.current = true;
    setSelectedAddressId(null);

    const resolvedName =
      primaryDeliverySrc.fullName?.trim() ||
      scheduleSrc?.fullName?.trim() ||
      user?.name?.trim() ||
      '';
    const resolvedPhone =
      primaryDeliverySrc.phone?.trim() ||
      scheduleSrc?.phone?.trim() ||
      user?.phone?.trim() ||
      '';
    const resolvedStreet = buildDetailedStreet(primaryDeliverySrc);

    if (resolvedName) setCustomerName(resolvedName);
    if (resolvedPhone) setCustomerPhone(resolvedPhone);
    if (resolvedStreet) setDeliveryAddress(resolvedStreet);

    // Resolve District, Local Zone / Thana, and Area
    const matchedGeo = findDistrictGeo(primaryDeliverySrc.district);
    const matchedDistrict = matchedGeo?.nameEn || 'Chattogram';
    setDistrict(matchedDistrict);

    const rawZoneId = (primaryDeliverySrc.freePickupZoneId || primaryDeliverySrc.oxygenZoneId || '').trim();
    const rawThana = (primaryDeliverySrc.thana || '').trim();
    const rawArea = (primaryDeliverySrc.area || '').trim();
    const rawThanaLower = rawThana.toLowerCase();
    const rawAreaLower = rawArea.toLowerCase();

    let resolvedZoneId = '';
    let resolvedThanaId = '';
    let resolvedArea = '';

    if (matchedDistrict === 'Chattogram') {
      const matchedZone =
        rawZoneId && rawZoneId !== '__outside_local__'
          ? enabledAdminZones.find((z) => z.id === rawZoneId)
          : rawZoneId !== '__outside_local__'
          ? enabledAdminZones.find(
              (z) =>
                (rawThanaLower && z.id.toLowerCase() === rawThanaLower) ||
                (rawAreaLower &&
                  (z.nameEn.toLowerCase().includes(rawAreaLower) ||
                    rawAreaLower.includes(z.nameEn.toLowerCase().split(',')[0])))
            )
          : undefined;

      if (matchedZone) {
        resolvedZoneId = matchedZone.id;
        resolvedThanaId = matchedZone.thanaId || 'oxygen_bayazid';
        resolvedArea = matchedZone.nameEn;
      } else {
        resolvedZoneId = '__outside_local__';
        const geoMatch = validateDistrictAndThana({
          district: 'Chattogram',
          thana: rawThana || rawArea,
          configuredZones: enabledAdminZones,
        });
        if (geoMatch.ok && geoMatch.thana) {
          resolvedThanaId = geoMatch.thana.id;
          resolvedArea = geoMatch.thana.nameEn;
        } else {
          resolvedZoneId = '';
          resolvedThanaId = '';
          resolvedArea = '';
        }
      }
      setOxygenZoneId(resolvedZoneId);
      setThana(resolvedThanaId);
      setArea(resolvedArea);
    } else {
      setOxygenZoneId('');
      const geoMatch = validateDistrictAndThana({
        district: matchedDistrict,
        thana: rawThana || rawArea,
      });
      if (geoMatch.ok && geoMatch.thana) {
        resolvedThanaId = geoMatch.thana.id;
        resolvedArea = geoMatch.thana.nameEn;
      } else {
        resolvedThanaId = '';
        resolvedArea = '';
      }
      setThana(resolvedThanaId);
      setArea(resolvedArea);
    }

    // Sync Map Pin if pinned during Fabric Stitching
    const hasLatLng =
      typeof primaryDeliverySrc.customerLat === 'number' &&
      Number.isFinite(primaryDeliverySrc.customerLat) &&
      typeof primaryDeliverySrc.customerLng === 'number' &&
      Number.isFinite(primaryDeliverySrc.customerLng);

    if (hasLatLng) {
      const pinLat = primaryDeliverySrc.customerLat!;
      const pinLng = primaryDeliverySrc.customerLng!;
      setDeliveryLat(pinLat);
      setDeliveryLng(pinLng);
      setDeliveryFormattedAddress(primaryDeliverySrc.formattedAddress);
      setDeliveryRouteSummary(primaryDeliverySrc.routeSummary);
      setDeliveryLocationSource('map_pin');
      setDeliveryMapFocusTarget((prev) => ({
        lat: pinLat,
        lng: pinLng,
        zoom: 16,
        seq: (prev?.seq || 0) + 1,
      }));

      // Keep Chattogram local zone synced when a pinned coordinate falls inside the Admin service zone
      if (matchedDistrict === 'Chattogram' && (!resolvedZoneId || resolvedZoneId === '__outside_local__')) {
        const sLat =
          typeof shopSettings?.shopLat === 'number' && Number.isFinite(shopSettings.shopLat)
            ? shopSettings.shopLat
            : DEFAULT_SHOP_LAT;
        const sLng =
          typeof shopSettings?.shopLng === 'number' && Number.isFinite(shopSettings.shopLng)
            ? shopSettings.shopLng
            : DEFAULT_SHOP_LNG;
        const sRadius =
          typeof shopSettings?.pickupServiceRadiusKm === 'number' && shopSettings.pickupServiceRadiusKm > 0
            ? shopSettings.pickupServiceRadiusKm
            : DEFAULT_SERVICE_RADIUS_KM;
        const adminEval = evaluateAdminServiceArea(
          pinLat,
          pinLng,
          sLat,
          sLng,
          sRadius,
          enabledAdminZones
        );
        if (adminEval.isInsideFreeZone) {
          const pinZone = adminEval.matchedCustomZone || enabledAdminZones[0];
          if (pinZone) {
            const fullPinZone = enabledAdminZones.find((z) => z.id === pinZone.id);
            resolvedZoneId = pinZone.id;
            resolvedThanaId = fullPinZone?.thanaId || 'oxygen_bayazid';
            resolvedArea = pinZone.nameEn;
            setOxygenZoneId(pinZone.id);
            setThana(resolvedThanaId);
            setArea(pinZone.nameEn);
          }
        }
      }
    } else {
      setDeliveryLat(undefined);
      setDeliveryLng(undefined);
      setDeliveryFormattedAddress(undefined);
      setDeliveryRouteSummary(undefined);
      setDeliveryLocationSource(resolvedThanaId ? 'manual' : 'none');
      const targetCoords = getCoordinatesForBangladeshSelection({
        district: matchedDistrict,
        thana: resolvedThanaId || undefined,
        freePickupZoneId:
          resolvedZoneId && resolvedZoneId !== '__outside_local__' ? resolvedZoneId : undefined,
        configuredZones: enabledAdminZones,
      });
      if (targetCoords) {
        setDeliveryMapFocusTarget((prev) => ({
          lat: targetCoords.lat,
          lng: targetCoords.lng,
          zoom: targetCoords.zoom,
          seq: (prev?.seq || 0) + 1,
        }));
      }
    }

    // Sync Pickup Date, Slot, and Separate Pickup Address (for own fabric / sample)
    const todayStr = getTodayDateStr();
    if (scheduleSrc?.pickupDate && scheduleSrc.pickupDate >= todayStr) {
      setPickupDate(scheduleSrc.pickupDate);
    }
    if (
      scheduleSrc?.pickupSlot === 'morning' ||
      scheduleSrc?.pickupSlot === 'afternoon' ||
      scheduleSrc?.pickupSlot === 'evening'
    ) {
      setPickupSlot(scheduleSrc.pickupSlot);
    }

    if (separatePickupSrc && hasUserEnteredStitchingAddress(separatePickupSrc)) {
      setDifferentPickupAddress(true);
      const sepZoneId = (separatePickupSrc.freePickupZoneId || separatePickupSrc.oxygenZoneId || '').trim();
      const sepAreaLower = (separatePickupSrc.area || '').trim().toLowerCase();
      const matchedPickupZone =
        pickupZonesList.find((z) => z.id === sepZoneId) ||
        pickupZonesList.find(
          (z) =>
            sepAreaLower &&
            (z.nameEn.toLowerCase().includes(sepAreaLower) ||
              sepAreaLower.includes(z.nameEn.toLowerCase().split(',')[0]))
        ) ||
        pickupZonesList[0];
      if (matchedPickupZone) {
        setPickupZoneId(matchedPickupZone.id);
        setPickupArea(matchedPickupZone.nameEn);
      }
      const sepPickupGeo = validateDistrictAndThana({
        district: 'Chattogram',
        thana: separatePickupSrc.thana,
        localZoneId: matchedPickupZone?.id,
        configuredZones: enabledAdminZones,
      });
      setPickupThana(
        sepPickupGeo.ok && sepPickupGeo.thana
          ? sepPickupGeo.thana.id
          : matchedPickupZone?.thanaId || 'oxygen_bayazid'
      );
      const sepStreet = buildDetailedStreet(separatePickupSrc);
      if (sepStreet) {
        setPickupAddress(sepStreet);
      }
    } else {
      setDifferentPickupAddress(false);
    }

    const prefillGeoValid = validateDistrictAndThana({
      district: matchedDistrict,
      thana: resolvedThanaId,
      localZoneId:
        matchedDistrict === 'Chattogram' && resolvedZoneId && resolvedZoneId !== '__outside_local__'
          ? resolvedZoneId
          : undefined,
      configuredZones: enabledAdminZones,
    }).ok;

    const isComplete = Boolean(
      resolvedName.length > 0 &&
        isValidBdPhoneStr(resolvedPhone) &&
        prefillGeoValid &&
        resolvedArea.trim().length > 0 &&
        resolvedStreet.length >= 6 &&
        hasLatLng
    );
    setPrefilledFromStitching(true);
    setIsContactDeliveryCollapsed(isComplete);
  }, [
    isCheckoutOpen,
    cart,
    tailorPickupAddress,
    tailorDeliveryAddress,
    tailorDeliverySameAsPickup,
    user,
    shopSettings,
    enabledAdminZones,
    chattogramOutsideThanas,
    pickupZonesList,
  ]);

  // Sync user profile ONCE per signed-in user so clearing a prefilled name/phone stays cleared
  const profilePrefilledUserRef = useRef<string | null>(null);
  useEffect(() => {
    if (!user?.id) {
      profilePrefilledUserRef.current = null;
      return;
    }
    if (profilePrefilledUserRef.current === user.id) return;
    profilePrefilledUserRef.current = user.id;
    setCustomerName((prev) => prev || user.name || '');
    setCustomerPhone((prev) => prev || user.phone || '');
  }, [user?.id, user?.name, user?.phone]);

  // Sync district / thana / address / pin selected in Cart Drawer or Wizard when opening Checkout
  useEffect(() => {
    if (!isCheckoutOpen) return;
    if (stitchingPrefilledRef.current) return;
    const storedLoc = getStoredCheckoutLocation();
    const storedDistrictRaw = getStoredDeliveryDistrict() || storedLoc?.district || '';
    const matched = findDistrictGeo(storedDistrictRaw)?.nameEn;
    if (!matched) return;

    const districtDiffers = matched !== district;
    if (districtDiffers) {
      setDistrict(matched);
      setSelectedAddressId('');
      const sameAsStoredLoc =
        storedLoc?.district &&
        findDistrictGeo(storedLoc.district)?.nameEn === matched;
      setThana(sameAsStoredLoc ? storedLoc?.thana || '' : '');
      setArea(sameAsStoredLoc ? storedLoc?.area || '' : '');
      setOxygenZoneId(
        sameAsStoredLoc && matched === 'Chattogram'
          ? storedLoc?.oxygenZoneId || ''
          : ''
      );
      setDeliveryLat(
        sameAsStoredLoc && typeof storedLoc?.customerLat === 'number'
          ? storedLoc.customerLat
          : undefined
      );
      setDeliveryLng(
        sameAsStoredLoc && typeof storedLoc?.customerLng === 'number'
          ? storedLoc.customerLng
          : undefined
      );
      if (sameAsStoredLoc && storedLoc?.streetAddress && !deliveryAddress) {
        setDeliveryAddress(storedLoc.streetAddress);
      }
      setDeliveryLocationSource('manual');
    } else if (storedLoc && deliveryLocationSource === 'none') {
      const sameAsStoredLoc =
        storedLoc.district &&
        findDistrictGeo(storedLoc.district)?.nameEn === matched;
      if (sameAsStoredLoc) {
        if (storedLoc.thana && !thana) setThana(storedLoc.thana);
        if (storedLoc.area && !area) setArea(storedLoc.area);
        if (storedLoc.streetAddress && !deliveryAddress) {
          setDeliveryAddress(storedLoc.streetAddress);
        }
        if (matched === 'Chattogram' && storedLoc.oxygenZoneId && !oxygenZoneId) {
          setOxygenZoneId(storedLoc.oxygenZoneId);
        }
        if (
          typeof storedLoc.customerLat === 'number' &&
          typeof storedLoc.customerLng === 'number' &&
          deliveryLat === undefined
        ) {
          setDeliveryLat(storedLoc.customerLat);
          setDeliveryLng(storedLoc.customerLng);
        }
      }
    }
  }, [isCheckoutOpen]);

  // Persist Checkout location edits back to shared storage so closing Checkout & returning to Cart/Wizard keeps them
  useEffect(() => {
    if (!isCheckoutOpen) return;
    if (!district) return;
    const hasCustomInput =
      deliveryLocationSource !== 'none' ||
      Boolean(thana.trim() || area.trim() || deliveryAddress.trim() || oxygenZoneId) ||
      typeof deliveryLat === 'number';
    if (!hasCustomInput) return;
    setStoredCheckoutLocation({
      district,
      thana: thana.trim(),
      area: area.trim(),
      streetAddress: deliveryAddress.trim(),
      oxygenZoneId: district === 'Chattogram' ? oxygenZoneId : '',
      customerLat: typeof deliveryLat === 'number' ? deliveryLat : null,
      customerLng: typeof deliveryLng === 'number' ? deliveryLng : null,
      locationSource: deliveryLocationSource === 'none' ? 'manual_district' : (deliveryLocationSource as any),
    });
  }, [
    isCheckoutOpen,
    district,
    thana,
    area,
    deliveryAddress,
    oxygenZoneId,
    deliveryLat,
    deliveryLng,
    deliveryLocationSource,
  ]);

  // Fetch saved addresses when modal opens for logged-in user
  // (Stitching address OR an explicit Cart Drawer district choice takes priority over saved default address)
  useEffect(() => {
    if (!isCheckoutOpen || !user) return;
    let active = true;
    fetchWithTimeout('/api/customer/addresses', {
      timeoutMs: 12000,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data || !Array.isArray(data.addresses)) return;
        setSavedAddresses(data.addresses);
        if (!stitchingPrefilledRef.current && !deliveryAddress && data.addresses.length > 0) {
          const defaultAddr =
            data.addresses.find((a: SavedAddressItem) => a.is_default) || data.addresses[0];
          const explicitStoredDistrict = findDistrictGeo(getStoredDeliveryDistrict())?.nameEn;
          const defaultAddrDistrict = findDistrictGeo(defaultAddr?.district || '')?.nameEn;
          const hasDifferentCartDistrict =
            Boolean(explicitStoredDistrict) &&
            Boolean(defaultAddrDistrict) &&
            explicitStoredDistrict !== defaultAddrDistrict;
          if (defaultAddr && !hasDifferentCartDistrict) {
            applySavedAddress(defaultAddr);
          }
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isCheckoutOpen, user, applySavedAddress, deliveryAddress]);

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

  // Unified 3-tier delivery pricing synced with Admin local zones, Thana & optional Map Pin
  const effectiveThanaPayload = thana.trim() || undefined;
  const deliveryLocationDetails = {
    thana: effectiveThanaPayload,
    area: area.trim(),
    freePickupZoneId: district === 'Chattogram' ? oxygenZoneId : undefined,
    oxygenZoneId: district === 'Chattogram' ? oxygenZoneId : undefined,
    customerLat: deliveryLat,
    customerLng: deliveryLng,
  };
  const checkoutOrderType = isMixedOrder
    ? 'mixed'
    : hasOwnFabricOrSampleInCart
    ? 'tailoring_own_fabric'
    : hasTailoredItems
    ? 'tailoring_shop_fabric'
    : 'ready_made';

  const deliveryPricing = resolveDeliveryPricing({
    district,
    thana: effectiveThanaPayload,
    area: area.trim(),
    freePickupZoneId: district === 'Chattogram' ? oxygenZoneId : undefined,
    oxygenZoneId: district === 'Chattogram' ? oxygenZoneId : undefined,
    customerLat: deliveryLat,
    customerLng: deliveryLng,
    orderSubtotal: subtotal + customizationSubtotal,
    orderType: checkoutOrderType,
    needsTailoringPickup: hasOwnFabricOrSampleInCart,
    settings: shopSettings,
  });

  const hasOwnFabricTailoringInCart = cart.some(
    (i) =>
      (i.item_type === 'tailored' || Boolean(i.tailor_details)) &&
      i.tailor_details?.fabricSource === 'customer_provided'
  );
  const hasShopFabricTailoringInCart = cart.some(
    (i) =>
      (i.item_type === 'tailored' || Boolean(i.tailor_details)) &&
      i.tailor_details?.fabricSource !== 'customer_provided'
  );

  const splitPolicy = resolveMixedDeliverySplitPolicy({
    isMixedOrder,
    isInsideLocalZone: deliveryPricing.isInsideLocalZone,
    isChattogramDistrict: deliveryPricing.isChattogramDistrict,
    requestedPreference: deliveryPreference,
    chattogramDistrictFee: deliveryPricing.chattogramDistrictFee,
    orderSubtotal: subtotal + customizationSubtotal,
    freeDeliveryAbove: deliveryPricing.freeDeliveryAbove,
    baseZoneFee: deliveryPricing.baseTierFee,
    hasOwnFabricTailoring: hasOwnFabricTailoringInCart,
    hasShopFabricTailoring: hasShopFabricTailoringInCart,
  });

  // Auto-reset split preference whenever the order/location is ineligible (e.g., Outside Chattogram District)
  useEffect(() => {
    if (!splitPolicy.canSplitReadyMadeFirst && deliveryPreference === 'split') {
      setDeliveryPreference('combined');
    }
  }, [splitPolicy.canSplitReadyMadeFirst, deliveryPreference]);

  // Evaluate Admin disabled service areas for delivery & (when applicable) separate pickup
  const deliveryAreaAvailability = useMemo(
    () =>
      evaluateAreaServiceability(
        {
          district,
          thana: effectiveThanaPayload || thana,
          area: area.trim(),
          localZoneId:
            district === 'Chattogram' && oxygenZoneId && oxygenZoneId !== '__outside_local__'
              ? oxygenZoneId
              : undefined,
          lat: deliveryLat,
          lng: deliveryLng,
        },
        shopSettings
      ),
    [district, effectiveThanaPayload, thana, area, oxygenZoneId, deliveryLat, deliveryLng, shopSettings]
  );

  const pickupAreaAvailability = useMemo(
    () =>
      hasOwnFabricOrSampleInCart
        ? evaluateAreaServiceability(
            {
              district: differentPickupAddress ? 'Chattogram' : district,
              thana: differentPickupAddress ? pickupThana : effectiveThanaPayload || thana,
              area: differentPickupAddress ? pickupArea.trim() : area.trim(),
              localZoneId: differentPickupAddress
                ? pickupZoneId
                : district === 'Chattogram' && oxygenZoneId && oxygenZoneId !== '__outside_local__'
                ? oxygenZoneId
                : undefined,
              lat: differentPickupAddress ? undefined : deliveryLat,
              lng: differentPickupAddress ? undefined : deliveryLng,
            },
            shopSettings
          )
        : deliveryAreaAvailability,
    [
      hasOwnFabricOrSampleInCart,
      differentPickupAddress,
      district,
      pickupThana,
      effectiveThanaPayload,
      thana,
      pickupArea,
      area,
      pickupZoneId,
      oxygenZoneId,
      deliveryLat,
      deliveryLng,
      shopSettings,
      deliveryAreaAvailability,
    ]
  );

  const isCheckoutAreaBlocked =
    !deliveryAreaAvailability.allowed ||
    (hasOwnFabricOrSampleInCart && !pickupAreaAvailability.allowed);
  const blockedCheckoutAreaResult = !deliveryAreaAvailability.allowed
    ? deliveryAreaAvailability
    : pickupAreaAvailability;

  // Auto-expand delivery section if a prefilled/saved address is currently disabled
  useEffect(() => {
    if (isCheckoutAreaBlocked && isContactDeliveryCollapsed) {
      setIsContactDeliveryCollapsed(false);
    }
  }, [isCheckoutAreaBlocked, isContactDeliveryCollapsed]);

  const deliveryEstimate = resolveEstimatedDeliveryDays({
    hasTailoredItems,
    isMixedOrder,
    deliveryPreference: 'combined',
    tier: deliveryPricing.tier,
    stitchingDays: shopSettings?.standardDays,
  });

  // Delivery zone check for own-fabric/sample pickup eligibility
  const deliveryZoneCheck = validatePickupEligibility({
    district,
    thana: effectiveThanaPayload,
    area,
    streetAddress: deliveryAddress,
    customerLat: deliveryLat,
    customerLng: deliveryLng,
    zoneId: district === 'Chattogram' && oxygenZoneId !== '__outside_local__' ? oxygenZoneId : undefined,
    shopLat,
    shopLng,
    maxRadiusKm: storeRadiusKm,
    configuredZones: enabledAdminZones,
  });

  // Active pickup zone check (uses separate pickup address when enabled)
  const pickupCheck = differentPickupAddress
    ? validatePickupEligibility({
        district: 'Chattogram',
        thana: pickupThana,
        area: pickupArea,
        streetAddress: pickupAddress,
        zoneId: pickupZoneId,
        shopLat,
        shopLng,
        maxRadiusKm: storeRadiusKm,
        configuredZones: enabledAdminZones,
      })
    : {
        ...deliveryZoneCheck,
        eligible: deliveryPricing.isInsideLocalZone || deliveryZoneCheck.eligible,
      };

  const checkoutTotalsSummary = calculateCartTotalsSummary({
    itemsSubtotal: subtotal + customizationSubtotal,
    discount: couponDiscount,
    extraSplitFee: splitPolicy.extraSplitFee,
    district,
    thana: effectiveThanaPayload,
    area: area.trim(),
    freePickupZoneId: district === 'Chattogram' ? oxygenZoneId : undefined,
    oxygenZoneId: district === 'Chattogram' ? oxygenZoneId : undefined,
    customerLat: deliveryLat,
    customerLng: deliveryLng,
    orderType: checkoutOrderType,
    needsTailoringPickup: hasOwnFabricOrSampleInCart,
    settings: shopSettings,
  });
  const standardDeliveryFee = isMixedOrder
    ? splitPolicy.combinedDeliveryFee
    : checkoutTotalsSummary.pricing?.fee ??
      (checkoutTotalsSummary.isFreeDelivery ? 0 : deliveryPricing.fee);
  const deliveryFee = isMixedOrder
    ? splitPolicy.effectiveDeliveryFee + deliveryPricing.pickupFee
    : checkoutTotalsSummary.deliveryFee ?? deliveryPricing.fee;
  const grandTotal = Math.max(0, subtotal + customizationSubtotal - couponDiscount + deliveryFee);
  const divisionDeliveryShare =
    isMixedOrder && splitPolicy.effectivePreference === 'split'
      ? {
          shopFabric: hasShopFabricTailoringInCart ? splitPolicy.tailoringParcelFee : 0,
          clothes: splitPolicy.readyMadeParcelFee,
          accessories: splitPolicy.readyMadeParcelFee,
        }
      : undefined;
  const advanceCalc = calculateCartShopFabricAdvance({
    items: cart,
    grandTotal,
    discount: couponDiscount,
    deliveryFee,
    divisionDeliveryShare,
    settings: shopSettings,
    isCodAllowedInDistrict: isCodAllowed,
  });

  // Auto-switch from COD to online payment whenever district disallows COD or any division advance rule is active
  useEffect(() => {
    if (!isCheckoutOpen || completedOrder) return;
    if ((!isCodAllowed || advanceCalc.advanceRequired) && paymentMethod === 'cod') {
      setPaymentMethod('bkash');
    }
  }, [isCheckoutOpen, completedOrder, isCodAllowed, advanceCalc.advanceRequired, paymentMethod]);

  // Force 100% online plan when COD is disabled in the selected district or advance covers 100% of grandTotal
  useEffect(() => {
    if (!isCheckoutOpen || completedOrder) return;
    if (
      advanceCalc.advanceRequired &&
      !advanceCalc.canUseAdvancePlusCod &&
      paymentPlan !== 'full_online'
    ) {
      setPaymentPlan('full_online');
    }
  }, [isCheckoutOpen, completedOrder, advanceCalc.advanceRequired, advanceCalc.canUseAdvancePlusCod, paymentPlan]);

  if (!isCheckoutOpen && !completedOrder) return null;

  if (completedOrder) {
    return (
      <OrderSuccessModal
        order={completedOrder}
        onClose={() => {
          setCompletedOrder(null);
          setIsCheckoutOpen(false);
        }}
      />
    );
  }
  const effectiveAdvanceOption: 'advance' | 'full' = advanceCalc.advanceRequired
    ? advanceCalc.canUseAdvancePlusCod && paymentPlan === 'advance_cod'
      ? 'advance'
      : 'full'
    : 'full';
  const effectiveOnlineMethod: 'bkash' | 'nagad' | 'card' =
    paymentMethod === 'cod' ? 'bkash' : paymentMethod;
  const payableOnlineNow =
    advanceCalc.advanceRequired && effectiveAdvanceOption === 'advance'
      ? advanceCalc.advanceAmount
      : grandTotal;
  const dueOnDeliveryCod =
    advanceCalc.advanceRequired && effectiveAdvanceOption === 'advance'
      ? advanceCalc.remainingCodAmount
      : !advanceCalc.advanceRequired && paymentMethod === 'cod'
      ? grandTotal
      : 0;
  const formatPrice = (amount: number) => formatBDT(amount, { useBanglaNumerals: lang === 'bn' });
  const fmtNum = (val: number | string) => (lang === 'bn' ? toBengaliNumerals(val) : String(val));

  const focusDeliveryMapOnSelection = (params: {
    district?: string;
    thana?: string;
    freePickupZoneId?: string;
  }) => {
    const targetCoords = getCoordinatesForBangladeshSelection({
      ...params,
      configuredZones: enabledAdminZones,
    });
    if (targetCoords) {
      setDeliveryMapFocusTarget((prev) => ({
        lat: targetCoords.lat,
        lng: targetCoords.lng,
        zoom: targetCoords.zoom,
        seq: (prev?.seq || 0) + 1,
      }));
    }
  };

  const handleDeliveryMapSelect = (sel: StoreFreeZoneSelection) => {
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
      showFormError(
        t(
          'Delivery is only available within Bangladesh. Please pin a location inside Bangladesh.',
          'ডেলিভারি শুধুমাত্র বাংলাদেশের ভেতরে প্রযোজ্য। অনুগ্রহ করে বাংলাদেশের ভেতরের একটি অবস্থান পিন করুন।'
        )
      );
      return;
    }

    setErrorMessage(null);
    setShowDeliveryPinError(false);
    setSelectedAddressId(null);
    setDeliveryLat(sel.lat);
    setDeliveryLng(sel.lng);
    setDeliveryFormattedAddress(sel.formattedAddress || sel.displayName || undefined);
    setDeliveryRouteSummary(sel.routeSummary);
    setDeliveryPinQuality(sel.pinQuality || 'verified');
    setDeliveryPinWarningNote(sel.pinWarningNote);
    setDeliveryMapFallbackAccepted(Boolean(sel.isFallbackMode));
    setDeliveryLocationSource(sel.isFallbackMode ? 'manual' : 'map_pin');

    const adminEval = evaluateAdminServiceArea(
      sel.lat,
      sel.lng,
      shopLat,
      shopLng,
      storeRadiusKm,
      enabledAdminZones
    );

    const matchedGeo = findDistrictGeo(resolvedBD.districtId || resolvedBD.districtNameEn);
    const matchedBdDistrictName = matchedGeo?.nameEn || resolvedBD.districtNameEn || 'Chattogram';

    if (adminEval.isInsideFreeZone) {
      setDistrict('Chattogram');
      setStoredDeliveryDistrict('Chattogram');
      if (adminEval.matchedCustomZone) {
        const matchedFullZone = enabledAdminZones.find((z) => z.id === adminEval.matchedCustomZone?.id);
        setOxygenZoneId(adminEval.matchedCustomZone.id);
        setThana(matchedFullZone?.thanaId || 'oxygen_bayazid');
        setArea(adminEval.matchedCustomZone.nameEn);
      } else {
        const fallbackZone = enabledAdminZones[0];
        setOxygenZoneId(fallbackZone?.id || 'oxygen_mor');
        setThana(fallbackZone?.thanaId || 'oxygen_bayazid');
        setArea(fallbackZone?.nameEn || resolvedBD.areaName || resolvedBD.thanaNameEn || 'Oxygen Mor');
      }
    } else if (resolvedBD.districtId === 'chattogram') {
      setDistrict('Chattogram');
      setStoredDeliveryDistrict('Chattogram');
      setOxygenZoneId('__outside_local__');
      const matchedCtgThana =
        chattogramOutsideThanas.find(
          (th) =>
            th.id === resolvedBD.thanaId ||
            (resolvedBD.thanaNameEn && th.nameEn.toLowerCase().includes(resolvedBD.thanaNameEn.toLowerCase()))
        ) || chattogramOutsideThanas[0];
      setThana(matchedCtgThana?.id || 'oxygen_bayazid');
      setArea(matchedCtgThana?.nameEn || '');
    } else {
      setDistrict(matchedBdDistrictName);
      setStoredDeliveryDistrict(matchedBdDistrictName);
      setOxygenZoneId('');
      const matchedThana =
        (matchedGeo?.thanas || []).find(
          (th) =>
            th.id === resolvedBD.thanaId ||
            (resolvedBD.thanaNameEn && th.nameEn.toLowerCase().includes(resolvedBD.thanaNameEn.toLowerCase()))
        ) || matchedGeo?.thanas?.[0];
      setThana(matchedThana?.id || '');
      setArea(matchedThana?.nameEn || '');
    }

    if (sel.source === 'place_autocomplete' && sel.formattedAddress && !deliveryAddress.trim()) {
      setDeliveryAddress(sel.formattedAddress);
    }
  };

  const showFormError = (msg: string, focusEl?: HTMLElement | null) => {
    setErrorMessage(msg);
    formRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    if (focusEl) {
      window.setTimeout(() => focusEl.focus(), 180);
    }
  };

  const handleApplyCheckoutCoupon = async () => {
    const trimmed = couponCodeInput.trim();
    if (!trimmed || isApplyingCoupon) return;
    setIsApplyingCoupon(true);
    const ok = await applyCoupon(trimmed);
    setIsApplyingCoupon(false);
    if (ok) {
      setCouponCodeInput('');
    }
  };

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!customerName.trim()) {
      setIsContactDeliveryCollapsed(false);
      showFormError(
        t('Please enter your full name', 'দয়া করে আপনার পূর্ণ নাম লিখুন'),
        nameInputRef.current
      );
      return;
    }

    const normalizedPhone = normalizeBdPhone(customerPhone);
    const bdPhoneMatch = normalizedPhone.match(/^(?:\+?88)?(01[3-9]\d{8})$/);
    if (!bdPhoneMatch) {
      setIsContactDeliveryCollapsed(false);
      showFormError(
        t(
          'Please enter a valid 11-digit Bangladeshi mobile number (e.g. 01712345678)',
          'দয়া করে একটি সঠিক ১১ ডিজিটের বাংলাদেশি মোবাইল নম্বর দিন (যেমন ০১৭১২৩৪৫৬৭৮)'
        ),
        phoneInputRef.current
      );
      return;
    }
    const cleanPhone = bdPhoneMatch[1];

    const deliveryGeoCheck = validateDistrictAndThana({
      district,
      thana,
      localZoneId:
        district === 'Chattogram' && oxygenZoneId && oxygenZoneId !== '__outside_local__'
          ? oxygenZoneId
          : undefined,
      configuredZones: enabledAdminZones,
    });

    const hasValidDeliveryPin =
      deliveryLocationSource === 'map_pin' &&
      typeof deliveryLat === 'number' &&
      Number.isFinite(deliveryLat) &&
      typeof deliveryLng === 'number' &&
      Number.isFinite(deliveryLng);
    const hasExplicitManualArea =
      deliveryLocationSource === 'manual' &&
      deliveryGeoCheck.ok &&
      Boolean(deliveryGeoCheck.district && deliveryGeoCheck.thana);

    if (!hasValidDeliveryPin && !hasExplicitManualArea && !deliveryMapFallbackAccepted) {
      setIsContactDeliveryCollapsed(false);
      setShowDeliveryPinError(true);
      showFormError(
        t(
          'Please drop a pin on the map or select your Thana / Area before confirming your order.',
          'অর্ডার নিশ্চিত করার আগে অনুগ্রহ করে ম্যাপে পিন দিন অথবা আপনার থানা / এলাকা নির্বাচন করুন।'
        ),
        thanaSelectRef.current
      );
      window.setTimeout(() => {
        deliveryMapSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 120);
      return;
    }

    if (!deliveryGeoCheck.ok || !deliveryGeoCheck.district || !deliveryGeoCheck.thana) {
      setIsContactDeliveryCollapsed(false);
      setShowDeliveryPinError(true);
      showFormError(
        t(
          deliveryGeoCheck.errorEn || 'Please select your District and Thana / Upazila from the list.',
          deliveryGeoCheck.errorBn || 'অনুগ্রহ করে তালিকা থেকে আপনার জেলা ও থানা / উপজেলা নির্বাচন করুন।'
        ),
        thanaSelectRef.current
      );
      return;
    }

    if (!deliveryAddress.trim() || deliveryAddress.trim().length < 6) {
      setIsContactDeliveryCollapsed(false);
      showFormError(
        t('Please enter a detailed delivery address', 'দয়া করে বিস্তারিত ডেলিভারি ঠিকানা দিন'),
        addressInputRef.current
      );
      return;
    }

    if (isCheckoutAreaBlocked) {
      setIsContactDeliveryCollapsed(false);
      showFormError(t(blockedCheckoutAreaResult.messageEn, blockedCheckoutAreaResult.messageBn));
      window.setTimeout(() => {
        deliveryMapSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 120);
      return;
    }

    let pickupGeoCheck: ReturnType<typeof validateDistrictAndThana> | null = null;
    if (hasOwnFabricOrSampleInCart) {
      if (!pickupDate) {
        const msg = t('Please select a pickup date for your fabric/sample', 'কাপড় বা স্যাম্পল পিকআপের তারিখ নির্বাচন করুন');
        setPickupDateError(msg);
        showFormError(msg);
        return;
      }
      if (pickupDate < getTodayDateStr()) {
        const msg = t(
          'Pickup date cannot be in the past. Please choose today or a future date.',
          'পিকআপের তারিখ অতীতের হতে পারবে না। অনুগ্রহ করে আজ বা পরবর্তী কোনো তারিখ নির্বাচন করুন।'
        );
        setPickupDateError(msg);
        showFormError(msg);
        return;
      }
      setPickupDateError(null);
      if (differentPickupAddress) {
        pickupGeoCheck = validateDistrictAndThana({
          district: 'Chattogram',
          thana: pickupThana,
          localZoneId: pickupZoneId,
          configuredZones: enabledAdminZones,
        });
        if (!pickupGeoCheck.ok || !pickupGeoCheck.thana) {
          showFormError(
            t(
              pickupGeoCheck.errorEn || 'Please select your Pickup District and Thana / Upazila.',
              pickupGeoCheck.errorBn || 'অনুগ্রহ করে পিকআপ জেলা ও থানা / উপজেলা নির্বাচন করুন।'
            )
          );
          return;
        }
        if (!pickupAddress.trim() || pickupAddress.trim().length < 6) {
          showFormError(t('Please enter the detailed pickup address', 'দয়া করে পিকআপের বিস্তারিত ঠিকানা দিন'));
          return;
        }
      }
      if (!pickupCheck.eligible) {
        showFormError(t(pickupCheck.reasonEn, pickupCheck.reasonBn));
        return;
      }
    }

    if (cart.length === 0) {
      showFormError(t('Your cart is empty', 'আপনার কার্ট খালি রয়েছে'));
      return;
    }

    if (!advanceCalc.advanceRequired && paymentMethod === 'cod' && !isCodAllowed) {
      setPaymentMethod('bkash');
      showFormError(t(codEligibility.messageEn, codEligibility.messageBn));
      return;
    }

    if (isSubmitting) return;
    setIsSubmitting(true);

    try {
      const submitPaymentMethod = advanceCalc.advanceRequired ? effectiveOnlineMethod : paymentMethod;
      const idempotencyKey = `rm_idemp_${cleanPhone}_${cart.map(i => `${i.variant_id}x${i.quantity}`).join('_')}_${Math.floor(Date.now() / 15000)}`;
      const resolvedAreaLabel = area.trim() || deliveryGeoCheck.thana.nameEn;
      const payload = {
        idempotency_key: idempotencyKey,
        customer_name: customerName.trim(),
        customer_phone: cleanPhone,
        customer_email: user?.email?.trim() || '',
        delivery_address: deliveryAddress.trim(),
        district: deliveryGeoCheck.district.nameEn,
        thana: deliveryGeoCheck.thana.id,
        area: resolvedAreaLabel,
        oxygen_zone_id: deliveryGeoCheck.district.id === 'chattogram' ? oxygenZoneId : undefined,
        free_pickup_zone_id:
          deliveryGeoCheck.district.id === 'chattogram' && oxygenZoneId !== '__outside_local__'
            ? oxygenZoneId
            : undefined,
        customer_lat: hasValidDeliveryPin ? deliveryLat : undefined,
        customer_lng: hasValidDeliveryPin ? deliveryLng : undefined,
        pin_quality: hasValidDeliveryPin ? deliveryPinQuality : undefined,
        pin_warning_note: hasValidDeliveryPin ? deliveryPinWarningNote : undefined,
        location_selection_mode: hasValidDeliveryPin ? 'map_pin' : 'manual',
        ...(deliveryMapFallbackAccepted ? { map_fallback_accepted: true } : {}),
        delivery_method: 'standard',
        delivery_preference: splitPolicy.effectivePreference,
        pickup_schedule: hasOwnFabricOrSampleInCart
          ? {
              pickupDate,
              pickupSlot,
              differentPickupAddress,
              pickupDistrict: differentPickupAddress ? 'Chattogram' : deliveryGeoCheck.district.nameEn,
              pickupThana: differentPickupAddress
                ? pickupGeoCheck?.thana?.id || pickupThana
                : deliveryGeoCheck.thana.id,
              pickupArea: differentPickupAddress ? pickupArea.trim() : resolvedAreaLabel,
              pickupZoneId: differentPickupAddress
                ? pickupZoneId
                : deliveryGeoCheck.district.id === 'chattogram'
                ? oxygenZoneId
                : undefined,
              pickupAddress: differentPickupAddress ? pickupAddress.trim() : deliveryAddress.trim()
            }
          : null,
        payment_method: submitPaymentMethod,
        advance_option: advanceCalc.advanceRequired ? effectiveAdvanceOption : 'full',
        items: cart.map((item) => ({
          product_id: item.product_id,
          variant_id: item.variant_id,
          sku: item.sku,
          category: item.category,
          item_type: item.item_type,
          fabric_details: item.fabric_details,
          tailor_details: item.tailor_details,
          product_name_en: item.product_name_en,
          product_name_bn: item.product_name_bn,
          product_image: item.product_image,
          selected_size: item.selected_size,
          selected_color: item.selected_color,
          selected_options: item.selected_options,
          quantity: item.quantity,
          unit_price: item.unit_price,
          customization_total: item.customization_total,
          total_price: item.total_price
        })),
        coupon_code: appliedCoupon ? appliedCoupon.code : null,
        notes: notes.trim()
      };

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'Idempotency-Key': idempotencyKey
      };

      let createdRmOrder = pendingReadyMadeOrderRef.current;

      if (!createdRmOrder) {
        const res = await fetchWithTimeout('/api/ready-made/orders', {
          method: 'POST',
          headers,
          body: JSON.stringify(payload),
          timeoutMs: 15000,
        });

        const data = await res.json();

        if (!res.ok || !data.success) {
          throw new Error(
            (lang === 'bn' ? data.messageBn : data.message) ||
              data.message ||
              t('Failed to place order', 'অর্ডার সম্পন্ন করতে সমস্যা হয়েছে')
          );
        }

        createdRmOrder = { ...data.data, trackToken: data.trackToken || data.data?.trackToken };
        if (submitPaymentMethod !== 'cod') {
          pendingReadyMadeOrderRef.current = createdRmOrder;
        }
      }

      // Online Payment via SSLCommerz or Manual bKash/Nagad Advance
      if (submitPaymentMethod !== 'cod') {
        const activeAdvanceType: 'advance' | 'full' = advanceCalc.advanceRequired ? effectiveAdvanceOption : 'full';
        const expectedPayableNow = activeAdvanceType === 'advance' ? payableOnlineNow : grandTotal;

        if (preferManualAdvance && paymentConfig?.manualAdvance?.enabled) {
          clearCart();
          setGatewayFallback({
            orderId: createdRmOrder.id,
            orderNumber: createdRmOrder.order_number,
            orderType: 'ready_made',
            payableAmount: expectedPayableNow,
            advanceType: activeAdvanceType,
            customerPhone: cleanPhone,
            trackToken: createdRmOrder.trackToken,
            messageEn: `Order ${createdRmOrder.order_number} is created and awaiting payment. Send your advance to our official bKash/Nagad number below and submit your TrxID (your cart has been cleared so this order will not be duplicated).`,
            messageBn: `আপনার অর্ডার ${createdRmOrder.order_number} তৈরি হয়েছে এবং পেমেন্ট বাকি রয়েছে। ডুপ্লিকেট অর্ডার এড়াতে কার্ট খালি করা হয়েছে — নিচের অফিসিয়াল বিকাশ/নগদ নম্বরে অগ্রিম পাঠিয়ে TrxID জমা দিন।`,
            canUseCodFallback: !advanceCalc.advanceRequired && isCodAllowed,
            manualAdvance: paymentConfig.manualAdvance,
          });
          return;
        }

        const initRes = await fetchWithTimeout('/api/payment/initiate', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            order_id: createdRmOrder.id,
            orderNumber: createdRmOrder.order_number,
            payment_method: submitPaymentMethod,
            advance_type: activeAdvanceType,
            phone: cleanPhone
          }),
          timeoutMs: 15000,
        });

        const initData = await initRes.json();

        if (initRes.ok && initData.status === 'SUCCESS' && initData.GatewayPageURL) {
          pendingReadyMadeOrderRef.current = null;
          setGatewayFallback(null);
          clearCart();
          window.location.href = initData.GatewayPageURL;
          return;
        }

        clearCart();
        setGatewayFallback({
          orderId: initData.orderId || createdRmOrder.id,
          orderNumber: initData.orderNumber || createdRmOrder.order_number,
          orderType: 'ready_made',
          payableAmount: Number(initData.payableAmount || expectedPayableNow),
          advanceType: activeAdvanceType,
          customerPhone: cleanPhone,
          retryToken: initData.retryToken,
          trackToken: initData.trackToken || createdRmOrder.trackToken,
          messageEn:
            initData.error ||
            `Order ${createdRmOrder.order_number} is already saved as Payment Pending (cart cleared to avoid duplicate orders). You can retry payment, submit manual bKash/Nagad TrxID, or contact support.`,
          messageBn:
            initData.errorBn ||
            `আপনার অর্ডার ${createdRmOrder.order_number} পেমেন্ট বাকি হিসেবে সংরক্ষিত আছে (ডুপ্লিকেট এড়াতে কার্ট খালি করা হয়েছে)। অনুগ্রহ করে পুনরায় পেমেন্ট চেষ্টা করুন অথবা যোগাযোগ করুন।`,
          canUseCodFallback: Boolean(initData.canUseCodFallback && !advanceCalc.advanceRequired && isCodAllowed),
          manualAdvance: initData.manualAdvance || paymentConfig?.manualAdvance,
          paymentExpiresAt: initData.paymentExpiresAt,
        });
        return;
      }

      // Cash on Delivery flow
      pendingReadyMadeOrderRef.current = null;
      setGatewayFallback(null);
      clearCart();
      setCompletedOrder(createdRmOrder);
    } catch (err: any) {
      showFormError(
        err.message ||
          t(
            'Something went wrong. Please check your details and retry.',
            'কিছু একটা সমস্যা হয়েছে। অনুগ্রহ করে তথ্যগুলো যাচাই করে আবার চেষ্টা করুন।'
          )
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleFallbackSwitchToCod = async () => {
    if (!gatewayFallback || isSubmitting) return;
    setIsSubmitting(true);
    try {
      const res = await paymentApi.initiatePayment({
        order_id: gatewayFallback.orderId,
        orderNumber: gatewayFallback.orderNumber,
        payment_method: 'cod',
        phone: gatewayFallback.customerPhone || undefined,
        retry_token: gatewayFallback.retryToken || undefined,
      });
      pendingReadyMadeOrderRef.current = null;
      setGatewayFallback(null);
      clearCart();
      setIsCheckoutOpen(false);
      if (res.redirectUrl) {
        navigate(res.redirectUrl);
      } else {
        navigate(`/order/${gatewayFallback.orderNumber}/success?method=cod`);
      }
    } catch (err: any) {
      showFormError(
        (lang === 'bn' ? err?.data?.errorBn : err?.data?.error) ||
          t('Could not switch to Cash on Delivery.', 'ক্যাশ অন ডেলিভারিতে পরিবর্তন করা যায়নি।')
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const chattogramSelectValue =
    oxygenZoneId && oxygenZoneId !== '__outside_local__' && enabledAdminZones.some((z) => z.id === oxygenZoneId)
      ? `zone:${oxygenZoneId}`
      : thana && chattogramOutsideThanas.some((th) => th.id === thana)
      ? `thana:${thana}`
      : '';

  const nonCtgSelectValue =
    thana && selectedDistrictGeo.thanas.some((th) => th.id === thana) ? thana : '';

  const displayDistrictLabel = lang === 'bn' ? selectedDistrictGeo.nameBn : selectedDistrictGeo.nameEn;

  const displayAreaThanaLabel = (() => {
    if (district === 'Chattogram' && oxygenZoneId && oxygenZoneId !== '__outside_local__') {
      const zObj = enabledAdminZones.find((z) => z.id === oxygenZoneId);
      if (zObj) return t(zObj.nameEn, zObj.nameBn);
    }
    if (thana) {
      const thObj = selectedDistrictGeo.thanas.find((th) => th.id === thana);
      if (thObj) return lang === 'bn' ? thObj.nameBn : thObj.nameEn;
    }
    return area.trim();
  })();

  const isDeliveryDistrictThanaValid = validateDistrictAndThana({
    district,
    thana,
    localZoneId:
      district === 'Chattogram' && oxygenZoneId && oxygenZoneId !== '__outside_local__'
        ? oxygenZoneId
        : undefined,
    configuredZones: enabledAdminZones,
  }).ok;

  const hasPlacedMapPin = Boolean(
    deliveryLocationSource === 'map_pin' &&
      typeof deliveryLat === 'number' &&
      Number.isFinite(deliveryLat) &&
      typeof deliveryLng === 'number' &&
      Number.isFinite(deliveryLng)
  );

  const hasExplicitManualArea = Boolean(
    deliveryLocationSource === 'manual' && isDeliveryDistrictThanaValid
  );

  const canCollapseContactDelivery = Boolean(
    customerName.trim() &&
      isValidBdPhoneStr(customerPhone) &&
      isDeliveryDistrictThanaValid &&
      deliveryAddress.trim().length >= 6 &&
      (hasPlacedMapPin || hasExplicitManualArea)
  );

  return (
    <ViewportPortal onClose={() => setIsCheckoutOpen(false)}>
      <div
        className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center p-0 sm:p-4 modal-backdrop-dorji overscroll-contain animate-fadeIn"
        onClick={(e) => {
          if (e.target === e.currentTarget) setIsCheckoutOpen(false);
        }}
      >
        <div
          className="bg-[#FCFBF8] text-[#1E2530] rounded-none sm:rounded-2xl max-w-2xl w-full h-[100dvh] sm:h-auto sm:max-h-[90dvh] flex flex-col shadow-2xl sm:border border-[#C5CBD4] overflow-hidden animate-modalPop"
          role="dialog"
          aria-modal="true"
        >
          {/* Compact Top Header (<= 56px on mobile) */}
          <div className="px-4 py-3 sm:px-5 sm:py-4 border-b border-[#DCE0E6] flex items-center justify-between bg-[#EFECE6] shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-[#2C3A52] text-[#FCFBF8] flex items-center justify-center shadow-xs shrink-0">
                <Lock className="w-4 h-4 sm:w-5 sm:h-5" />
              </div>
              <div className="min-w-0">
                <h2 className="text-base sm:text-lg font-bold text-[#1E2530] leading-tight truncate">
                  {isMixedOrder
                    ? t('Unified Order Checkout', 'একীভূত অর্ডার চেকআউট')
                    : t('Secure Checkout', 'নিরাপদ চেকআউট')}
                </h2>
                <p className="text-xs text-[#434C5E] font-medium tabular-nums truncate">
                  {fmtNum(cartCount)} {cartCount === 1 ? t('item', 'টি আইটেম') : t('items', 'টি আইটেম')} ·{' '}
                  {splitPolicy.extraSplitFee > 0
                    ? t('Ready-made first selected', 'রেডিমেড আগে ডেলিভারি নির্বাচিত')
                    : t('Single delivery charge', 'একক ডেলিভারি চার্জ')}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setIsCheckoutOpen(false)}
              className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center text-[#434C5E] hover:text-[#1E2530] rounded-xl hover:bg-[#DCE0E6]/60 transition-colors cursor-pointer shrink-0"
              aria-label={t('Close checkout', 'চেকআউট বন্ধ করুন')}
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Scrollable Modal Body */}
          <form
            id="unified-checkout-form"
            ref={formRef}
            onSubmit={handleSubmitOrder}
            noValidate
            className="flex-1 overflow-y-auto px-4 py-4 sm:p-6 space-y-5"
          >
            {/* Compact Item Preview Strip (scrolls with form for max mobile viewport space) */}
            <div className="bg-[#F6F4EF] px-3 py-2.5 rounded-xl border border-[#DCE0E6] overflow-x-auto flex items-center gap-2.5">
              <span className="text-xs font-bold text-[#434C5E] shrink-0">
                {t('Items:', 'আইটেম:')}
              </span>
              <div className="flex items-center gap-2">
                {cart.map((item, idx) => {
                  const isTailored = item.item_type === 'tailored' || !!item.tailor_details;
                  const isOwnFabric = isTailored && item.tailor_details?.fabricSource === 'customer_provided';
                  return (
                    <div
                      key={`${item.id}-${idx}`}
                      className="flex items-center gap-2 bg-[#FCFBF8] px-2.5 py-1.5 rounded-lg border border-[#DCE0E6] text-xs shrink-0"
                    >
                      <img
                        src={item.product_image}
                        alt={item.product_name_en}
                        className="w-7 h-7 rounded-md object-cover border border-[#DCE0E6] shrink-0"
                        referrerPolicy="no-referrer"
                      />
                      <div className="max-w-[140px] sm:max-w-[170px] truncate">
                        <p className="font-bold text-[#1E2530] truncate text-xs leading-tight">
                          {lang === 'bn' ? item.product_name_bn || item.product_name_en : item.product_name_en}
                        </p>
                        <p className="text-xs text-[#434C5E] truncate tabular-nums">
                          {isTailored
                            ? isOwnFabric
                              ? t('Own Fabric', 'নিজস্ব কাপড়')
                              : t('Store Fabric', 'স্টোর কাপড়')
                            : `${item.selected_size || ''}${item.selected_color ? ` · ${item.selected_color}` : ''}`}
                          <span className="font-bold text-[#1E2530] ml-1">×{fmtNum(item.quantity)}</span>
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Error Alert */}
            {errorMessage && (
              <div
                role="alert"
                className="bg-red-50 border border-red-200 p-3.5 rounded-xl text-xs text-[#991B1B] flex items-start gap-2"
              >
                <AlertCircle className="w-4 h-4 text-[#991B1B] shrink-0 mt-0.5" />
                <span>{errorMessage}</span>
              </div>
            )}

            {/* Section 1 & 2: Compact Summary Card when auto-filled from Fabric Stitching, or Full Editable Form */}
            {isContactDeliveryCollapsed ? (
              <div className="rounded-xl border border-[#C5CBD4] bg-[#F6F4EF] p-3.5 sm:p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[#166534] flex items-center gap-1.5">
                      <Check className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {prefilledFromStitching
                          ? t('Delivery Details · Auto-filled from Fabric Stitching', 'ডেলিভারি তথ্য · ফ্যাব্রিক স্টিচিং থেকে সংযুক্ত')
                          : t('Customer & Delivery Details', 'ক্রেতা ও ডেলিভারি তথ্য')}
                      </span>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsContactDeliveryCollapsed(false)}
                    className="min-h-[44px] sm:min-h-[38px] px-3 py-1.5 rounded-lg bg-[#FCFBF8] hover:bg-[#EFECE6] text-[#2C3A52] border border-[#C5CBD4] text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>{t('Edit', 'পরিবর্তন করুন')}</span>
                  </button>
                </div>

                <div className="space-y-1 text-sm">
                  <p className="text-[#1E2530] flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="font-bold">{customerName.trim()}</span>
                    <span className="text-[#94A3B8]" aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums font-semibold text-[#2C3A52]">
                      {customerPhone.trim()}
                    </span>
                  </p>
                  <p className="text-[#434C5E] leading-relaxed">{deliveryAddress.trim()}</p>
                  <p className="text-[#1E2530] font-medium">
                    {[displayAreaThanaLabel, displayDistrictLabel].filter(Boolean).join(', ')}
                  </p>
                </div>

                <div className="pt-2 border-t border-[#DCE0E6] flex flex-wrap items-center justify-between gap-2 text-xs text-[#434C5E] tabular-nums">
                  <span>
                    {hasTailoredItems
                      ? t('Stitched Items Delivery', 'সেলাই পোশাক ডেলিভারি')
                      : t('Estimated Delivery', 'সম্ভাব্য ডেলিভারি')}{' '}
                    · {t(deliveryEstimate.labelEn, deliveryEstimate.labelBn)}
                    {hasPlacedMapPin ? (
                      <span className="text-[#166534] font-semibold">
                        {' · '}
                        {t('Map Pin Attached', 'ম্যাপ পিন সংযুক্ত')}
                      </span>
                    ) : hasExplicitManualArea ? (
                      <span className="text-[#2C3A52] font-semibold">
                        {' · '}
                        {t('Area Selected Manually', 'ম্যানুয়ালি নির্বাচিত এলাকা')}
                      </span>
                    ) : null}
                  </span>
                  <span
                    className={`font-mono font-bold ${
                      deliveryFee === 0 ? 'text-[#166534]' : 'text-[#2C3A52]'
                    }`}
                  >
                    {deliveryFee === 0
                      ? t('Delivery: FREE (৳0)', 'ডেলিভারি: ফ্রি (৳০)')
                      : `${t('Delivery:', 'ডেলিভারি:')} ${formatPrice(deliveryFee)}`}
                  </span>
                </div>
              </div>
            ) : (
              <>
                {prefilledFromStitching && (
                  <div className="rounded-xl border border-[#DCE0E6] bg-[#F6F4EF] px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
                    <span className="text-[#2C3A52] font-medium flex items-center gap-1.5 min-w-0">
                      <Check className="w-3.5 h-3.5 text-[#166534] shrink-0" />
                      <span className="truncate">
                        {t(
                          'Pre-filled from your Fabric Stitching details',
                          'ফ্যাব্রিক স্টিচিংয়ের তথ্য থেকে অটো-ফিল করা হয়েছে'
                        )}
                      </span>
                    </span>
                    {canCollapseContactDelivery && (
                      <button
                        type="button"
                        onClick={() => setIsContactDeliveryCollapsed(true)}
                        className="text-xs font-bold text-[#2C3A52] hover:text-[#1E2530] underline underline-offset-2 cursor-pointer shrink-0"
                      >
                        {t('Done', 'সংক্ষিপ্ত দেখুন')}
                      </button>
                    )}
                  </div>
                )}

                {/* Section 1: Customer Contact (Name & Phone only — fast Bangladesh checkout) */}
                <div className="space-y-3">
                  <h3 className="text-sm font-bold text-[#1E2530] tracking-wide flex items-center gap-1.5">
                    <User className="w-3.5 h-3.5 text-[#2C3A52]" />
                    <span>{t('1. Customer Contact', '১. ক্রেতার যোগাযোগের তথ্য')}</span>
                  </h3>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#1E2530] mb-1">
                    {t('Full Name *', 'পূর্ণ নাম *')}
                  </label>
                  <input
                    ref={nameInputRef}
                    type="text"
                    autoComplete="name"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder={t('e.g. Tanvir Ahmed', 'যেমন: তানভীর আহমেদ')}
                    className="w-full min-h-[44px] px-3.5 text-sm rounded-xl border border-[#C5CBD4] bg-white text-[#1E2530] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/25"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#1E2530] mb-1">
                    {t('Mobile Phone Number *', 'মোবাইল নম্বর *')}
                  </label>
                  <div className="relative">
                    <Phone className="w-3.5 h-3.5 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      ref={phoneInputRef}
                      type="tel"
                      inputMode="tel"
                      autoComplete="tel"
                      value={customerPhone}
                      onChange={(e) => {
                        const nextVal = e.target.value;
                        setCustomerPhone(nextVal);
                        if (errorMessage && isValidBdPhoneStr(nextVal)) {
                          setErrorMessage(null);
                        }
                      }}
                      placeholder={t('01XXXXXXXXX', '০১XXXXXXXXX')}
                      className="w-full min-h-[44px] pl-9 pr-3.5 text-sm rounded-xl border border-[#C5CBD4] bg-white text-[#1E2530] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/25 font-mono tabular-nums"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Section 2: Delivery Address */}
            <div className="space-y-3 pt-4 border-t border-[#DCE0E6]">
              <div className="flex items-start sm:items-center justify-between gap-2 flex-wrap">
                <div>
                  <h3 className="text-sm font-bold text-[#1E2530] tracking-wide flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-[#2C3A52]" />
                    <span>{t('2. Delivery Address', '২. ডেলিভারি ঠিকানা')}</span>
                  </h3>
                  <p className="text-xs text-[#5C6677] mt-0.5 tabular-nums">
                    {hasTailoredItems
                      ? t('Stitched Items Delivery', 'সেলাই পোশাক ডেলিভারি')
                      : t('Estimated Delivery', 'সম্ভাব্য ডেলিভারি')}{' '}
                    · {t(deliveryEstimate.labelEn, deliveryEstimate.labelBn)}
                    {deliveryPricing.isChattogramDistrict
                      ? ` (${getDeliveryTierLabel('chattogram_local', lang)})`
                      : deliveryPricing.isDhakaDistrict
                      ? ` (${getDeliveryTierLabel('dhaka', lang)})`
                      : ` (${getDeliveryTierLabel('outside_dhaka_chattogram', lang)})`}
                  </p>
                </div>
                <span
                  className={`text-xs font-mono font-bold tabular-nums shrink-0 ${
                    deliveryFee === 0 ? 'text-[#166534]' : 'text-[#2C3A52]'
                  }`}
                >
                  {(() => {
                    const tierLabel = deliveryPricing.isChattogramDistrict
                      ? getDeliveryTierLabel('chattogram_local', lang)
                      : deliveryPricing.isDhakaDistrict
                      ? getDeliveryTierLabel('dhaka', lang)
                      : displayDistrictLabel;
                    return deliveryFee === 0
                      ? `${tierLabel} · ${t('FREE (৳0)', 'ফ্রি (৳০)')}`
                      : `${tierLabel} · ${formatPrice(deliveryFee)}`;
                  })()}
                </span>
              </div>

              {/* Always-visible Mandatory Delivery Map Pin */}
              <div ref={deliveryMapSectionRef}>
                <StoreFreeZoneMap
                  mode="customer"
                  shopLat={shopLat}
                  shopLng={shopLng}
                  shopName={shopSettings?.shopName || 'Digital Dorji Workshop'}
                  radiusKm={storeRadiusKm}
                  zones={enabledAdminZones}
                  focusTarget={deliveryMapFocusTarget}
                  selectedLat={deliveryLat}
                  selectedLng={deliveryLng}
                  selectedFormattedAddress={deliveryFormattedAddress}
                  selectedRouteSummary={deliveryRouteSummary}
                  onSelectLocation={handleDeliveryMapSelect}
                  t={t}
                  required={false}
                  hasError={
                    showDeliveryPinError && !hasPlacedMapPin && !hasExplicitManualArea
                  }
                  blockOutOfZoneConfirm={false}
                  locationTitleEn="Drop a pin on the map (or select Thana / Area below)"
                  locationTitleBn="ম্যাপে পিন দিন (অথবা নিচে থানা / এলাকা নির্বাচন করুন)"
                  errorLabelEn="Drop a pin on the map or select your Thana / Area below"
                  errorLabelBn="ম্যাপে পিন দিন অথবা নিচে আপনার থানা / এলাকা নির্বাচন করুন"
                  pinTooltipEn="Your order will be delivered here"
                  pinTooltipBn="আপনার অর্ডারটি এখানে ডেলিভারি হবে"
                  confirmButtonLabelEn="Confirm Delivery Pin"
                  confirmButtonLabelBn="ডেলিভারি পিন নিশ্চিত করুন"
                  legendCircleLabelEn={`Local Service Zone (${storeRadiusKm.toFixed(1)} km)`}
                  legendCircleLabelBn={`লোকাল সার্ভিস জোন (${fmtNum(storeRadiusKm.toFixed(1))} কি.মি.)`}
                  inZoneLabelEn={
                    standardDeliveryFee === 0
                      ? 'Inside Local Free Delivery Zone'
                      : 'Inside Local Service Zone'
                  }
                  inZoneLabelBn={
                    standardDeliveryFee === 0
                      ? 'লোকাল ফ্রি ডেলিভারি জোনের ভেতরে'
                      : 'লোকাল সার্ভিস জোনের ভেতরে'
                  }
                  inZoneFeeLabelEn={
                    standardDeliveryFee === 0 ? '৳0 FREE' : `Chattogram ${formatPrice(standardDeliveryFee)}`
                  }
                  inZoneFeeLabelBn={
                    standardDeliveryFee === 0 ? '৳০ ফ্রি' : `চট্টগ্রাম ${formatPrice(standardDeliveryFee)}`
                  }
                  outOfZoneConfirmedLabelEn={`${[displayAreaThanaLabel, displayDistrictLabel].filter(Boolean).join(', ')} · ${standardDeliveryFee === 0 ? 'FREE (৳0)' : formatPrice(standardDeliveryFee)}`}
                  outOfZoneConfirmedLabelBn={`${[displayAreaThanaLabel, displayDistrictLabel].filter(Boolean).join(', ')} · ${standardDeliveryFee === 0 ? 'ফ্রি (৳০)' : formatPrice(standardDeliveryFee)}`}
                  outOfZoneMessageEn={`${[displayAreaThanaLabel, displayDistrictLabel].filter(Boolean).join(', ')} · Delivery fee ${standardDeliveryFee === 0 ? 'FREE (৳0)' : formatPrice(standardDeliveryFee)}`}
                  outOfZoneMessageBn={`${[displayAreaThanaLabel, displayDistrictLabel].filter(Boolean).join(', ')} · ডেলিভারি চার্জ ${standardDeliveryFee === 0 ? 'ফ্রি (৳০)' : formatPrice(standardDeliveryFee)}`}
                />
              </div>

              {/* 1-Click Saved Addresses */}
              {savedAddresses.length > 0 && (
                <div className="space-y-1.5">
                  <span className="text-xs font-medium text-[#434C5E] flex items-center gap-1">
                    <BookmarkCheck className="w-3.5 h-3.5 text-[#2C3A52]" />
                    {t('Quick fill saved address:', 'সংরক্ষিত ঠিকানা বেছে নিন:')}
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {savedAddresses.map((addr) => {
                      const active = selectedAddressId === addr.id;
                      const savedAvail = evaluateAreaServiceability(
                        {
                          district: addr.district,
                          thana: addr.thana,
                          area: addr.area,
                        },
                        shopSettings
                      );
                      return (
                        <button
                          type="button"
                          key={addr.id}
                          onClick={() => applySavedAddress(addr)}
                          className={`px-3 py-2 rounded-xl border text-left text-xs transition-all cursor-pointer ${
                            !savedAvail.allowed
                              ? active
                                ? 'border-red-400 bg-red-50 text-red-950 font-bold'
                                : 'border-red-200 bg-red-50/50 text-red-900 hover:border-red-300'
                              : active
                              ? 'border-[#2C3A52] bg-[#EFECE6] text-[#1E2530] font-bold'
                              : 'border-[#DCE0E6] bg-white text-[#434C5E] hover:border-[#2C3A52]/50'
                          }`}
                        >
                          <span className="flex items-center gap-1.5 font-bold text-[#1E2530]">
                            <span>{addr.label}</span>
                            {!savedAvail.allowed && (
                              <span className="px-1.5 py-0.5 rounded bg-red-100 text-red-800 text-xs font-bold leading-none">
                                {t('Unavailable', 'সার্ভিস বন্ধ')}
                              </span>
                            )}
                          </span>
                          <span className="block text-xs text-[#434C5E] truncate max-w-[180px]">
                            {(() => {
                              const geoFmt = formatDistrictThanaLabel(
                                addr.district,
                                addr.thana,
                                lang,
                                enabledAdminZones
                              );
                              return geoFmt.combined || [addr.area, addr.district].filter(Boolean).join(', ');
                            })()}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#1E2530] mb-1">
                    {t('District (64 Districts) *', 'জেলা (৬৪ জেলা) *')}
                  </label>
                  <select
                    required
                    value={district}
                    onChange={(e) => {
                      const nextDist = e.target.value;
                      setSelectedAddressId(null);
                      setDistrict(nextDist);
                      setStoredDeliveryDistrict(nextDist);
                      // Changing District clears any previous map pin and Thana/Area selection
                      setDeliveryLat(undefined);
                      setDeliveryLng(undefined);
                      setDeliveryFormattedAddress(undefined);
                      setDeliveryRouteSummary(undefined);
                      setDeliveryPinWarningNote(undefined);
                      setDeliveryMapFallbackAccepted(false);
                      setShowDeliveryPinError(false);
                      setOxygenZoneId('');
                      setThana('');
                      setArea('');
                      setDeliveryLocationSource('none');
                      focusDeliveryMapOnSelection({
                        district: nextDist,
                      });
                    }}
                    className="w-full min-h-[44px] px-3 text-sm rounded-xl border border-[#C5CBD4] bg-white text-[#1E2530] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/25"
                  >
                    {ORDERED_BD_DISTRICTS.map((d) => {
                      const distBlocked = isDistrictDisabled(d.id, shopSettings);
                      return (
                        <option key={d.id} value={d.nameEn}>
                          {lang === 'bn' ? d.nameBn : d.nameEn}
                          {distBlocked ? (lang === 'bn' ? ' (সার্ভিস বন্ধ)' : ' (Unavailable)') : ''}
                        </option>
                      );
                    })}
                  </select>
                </div>

                {district === 'Chattogram' ? (
                  <div>
                    <label className="block text-xs font-semibold text-[#1E2530] mb-1">
                      {t('Thana / Area (Chattogram) *', 'থানা / এলাকা (চট্টগ্রাম) *')}
                    </label>
                    <select
                      ref={thanaSelectRef}
                      required
                      value={chattogramSelectValue}
                      onChange={(e) => {
                        const val = e.target.value;
                        setSelectedAddressId(null);
                        setDeliveryLat(undefined);
                        setDeliveryLng(undefined);
                        setDeliveryFormattedAddress(undefined);
                        setDeliveryRouteSummary(undefined);
                        setDeliveryPinWarningNote(undefined);
                        setDeliveryMapFallbackAccepted(false);
                        if (!val) {
                          setOxygenZoneId('');
                          setThana('');
                          setArea('');
                          setDeliveryLocationSource('none');
                          return;
                        }
                        setShowDeliveryPinError(false);
                        setErrorMessage(null);
                        if (val.startsWith('zone:')) {
                          const zId = val.slice(5);
                          const zObj = enabledAdminZones.find((z) => z.id === zId);
                          setOxygenZoneId(zId);
                          setThana(zObj?.thanaId || 'oxygen_bayazid');
                          setArea(zObj?.nameEn || '');
                          setDeliveryLocationSource('manual');
                          focusDeliveryMapOnSelection({
                            district: 'Chattogram',
                            freePickupZoneId: zId,
                          });
                        } else if (val.startsWith('thana:')) {
                          const thId = val.slice(6);
                          setOxygenZoneId('__outside_local__');
                          setThana(thId);
                          const thObj = chattogramOutsideThanas.find((th) => th.id === thId);
                          setArea(thObj?.nameEn || '');
                          setDeliveryLocationSource('manual');
                          focusDeliveryMapOnSelection({
                            district: 'Chattogram',
                            thana: thId,
                          });
                        }
                      }}
                      className={`w-full min-h-[44px] px-3 text-sm rounded-xl border bg-white text-[#1E2530] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/25 ${
                        showDeliveryPinError && !hasPlacedMapPin && !hasExplicitManualArea
                          ? 'border-red-500 ring-1 ring-red-500/20'
                          : 'border-[#C5CBD4]'
                      }`}
                    >
                      <option value="">{t('Select Thana / Area', 'থানা / এলাকা নির্বাচন করুন')}</option>
                      {enabledAdminZones.length > 0 && (
                        <optgroup label={t('Inside Local Service Zone', 'লোকাল সার্ভিস জোনের ভেতরে')}>
                          {enabledAdminZones.map((z) => {
                            const zoneBlocked =
                              isLocalZoneDisabled(z.id, shopSettings) ||
                              isDistrictDisabled('chattogram', shopSettings);
                            return (
                              <option key={z.id} value={`zone:${z.id}`}>
                                {t(z.nameEn, z.nameBn)}
                                {zoneBlocked ? (lang === 'bn' ? ' (সার্ভিস বন্ধ)' : ' (Unavailable)') : ''}
                              </option>
                            );
                          })}
                        </optgroup>
                      )}
                      <optgroup
                        label={t(
                          `Chattogram District Thanas (${formatPrice(deliveryPricing.chattogramDistrictFee)})`,
                          `চট্টগ্রাম জেলার অন্যান্য থানা (${formatPrice(deliveryPricing.chattogramDistrictFee)})`
                        )}
                      >
                        {chattogramOutsideThanas.map((th) => {
                          const thBlocked = isThanaDisabled('chattogram', th.id, shopSettings);
                          return (
                            <option key={th.id} value={`thana:${th.id}`}>
                              {lang === 'bn' ? th.nameBn : th.nameEn}
                              {thBlocked ? (lang === 'bn' ? ' (সার্ভিস বন্ধ)' : ' (Unavailable)') : ''}
                            </option>
                          );
                        })}
                      </optgroup>
                    </select>
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-semibold text-[#1E2530] mb-1">
                      {t('Thana / Upazila *', 'থানা / উপজেলা *')}
                    </label>
                    <select
                      ref={thanaSelectRef}
                      required
                      value={nonCtgSelectValue}
                      onChange={(e) => {
                        const val = e.target.value;
                        setSelectedAddressId(null);
                        setDeliveryLat(undefined);
                        setDeliveryLng(undefined);
                        setDeliveryFormattedAddress(undefined);
                        setDeliveryRouteSummary(undefined);
                        setDeliveryPinWarningNote(undefined);
                        setDeliveryMapFallbackAccepted(false);
                        if (!val) {
                          setThana('');
                          setArea('');
                          setDeliveryLocationSource('none');
                          return;
                        }
                        setShowDeliveryPinError(false);
                        setErrorMessage(null);
                        const thObj = selectedDistrictGeo.thanas.find((th) => th.id === val);
                        setThana(val);
                        setArea(thObj?.nameEn || '');
                        setDeliveryLocationSource('manual');
                        focusDeliveryMapOnSelection({ district, thana: val });
                      }}
                      className={`w-full min-h-[44px] px-3 text-sm rounded-xl border bg-white text-[#1E2530] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/25 ${
                        showDeliveryPinError && !hasPlacedMapPin && !hasExplicitManualArea
                          ? 'border-red-500 ring-1 ring-red-500/20'
                          : 'border-[#C5CBD4]'
                      }`}
                    >
                      <option value="">{t('Select Thana / Upazila', 'থানা / উপজেলা নির্বাচন করুন')}</option>
                      {selectedDistrictGeo.thanas.map((th) => {
                        const thBlocked = isThanaDisabled(selectedDistrictGeo.id, th.id, shopSettings);
                        return (
                          <option key={th.id} value={th.id}>
                            {lang === 'bn' ? th.nameBn : th.nameEn}
                            {thBlocked ? (lang === 'bn' ? ' (সার্ভিস বন্ধ)' : ' (Unavailable)') : ''}
                          </option>
                        );
                      })}
                    </select>
                  </div>
                )}
              </div>

              {hasPlacedMapPin ? (
                <p className="text-xs text-[#166534] font-medium -mt-1">
                  {t(
                    'Auto-filled from map pin · You can adjust District & Thana if needed.',
                    'ম্যাপ পিন থেকে স্বয়ংক্রিয়ভাবে পূরণ হয়েছে · প্রয়োজনে জেলা ও থানা পরিবর্তন করতে পারবেন।'
                  )}
                </p>
              ) : hasExplicitManualArea ? (
                <p className="text-xs text-[#2C3A52] font-medium -mt-1">
                  {t(
                    `Area selected manually: ${[displayAreaThanaLabel, displayDistrictLabel].filter(Boolean).join(', ')}`,
                    `ম্যানুয়ালি নির্বাচিত এলাকা: ${[displayAreaThanaLabel, displayDistrictLabel].filter(Boolean).join(', ')}`
                  )}
                </p>
              ) : showDeliveryPinError ? (
                <p role="alert" className="text-xs text-[#991B1B] font-semibold -mt-1">
                  {t(
                    'Please drop a pin on the map or select your Thana / Area before confirming your order.',
                    'অর্ডার নিশ্চিত করার আগে অনুগ্রহ করে ম্যাপে পিন দিন অথবা আপনার থানা / এলাকা নির্বাচন করুন।'
                  )}
                </p>
              ) : (
                <p className="text-xs text-[#5C6677] -mt-1">
                  {t(
                    'Drop a pin on the map above OR select your Thana / Area to continue.',
                    'এগিয়ে যেতে উপরে ম্যাপে পিন দিন অথবা আপনার থানা / এলাকা নির্বাচন করুন।'
                  )}
                </p>
              )}

              {!deliveryAreaAvailability.allowed && (
                <AreaUnavailableBanner
                  result={deliveryAreaAvailability}
                  lang={lang}
                  contextLabelEn="Delivery Area"
                  contextLabelBn="ডেলিভারি এলাকা"
                />
              )}

              <div>
                <label className="block text-xs font-semibold text-[#1E2530] mb-1">
                  {t('House / Road / Detailed Address *', 'বাড়ি / রোড / বিস্তারিত ঠিকানা *')}
                </label>
                <textarea
                  ref={addressInputRef}
                  autoComplete="street-address"
                  rows={2}
                  value={deliveryAddress}
                  onChange={(e) => {
                    setSelectedAddressId(null);
                    setDeliveryAddress(e.target.value);
                  }}
                  placeholder={t('House #, Road #, Flat/Apartment, Landmark', 'বাড়ি নং, রোড নং, ফ্ল্যাট, পরিচিত এলাকা')}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#C5CBD4] bg-white text-[#1E2530] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/25 resize-none"
                />
              </div>
            </div>
              </>
            )}

            {/* Section 2B: Smart Own-Fabric / Sample Pickup Schedule (Conditional) */}
            {hasOwnFabricOrSampleInCart && (
              <div className="space-y-3 pt-4 border-t border-[#DCE0E6]">
                <h3 className="text-sm font-bold text-[#1E2530] tracking-wide flex items-center gap-1.5">
                  <Scissors className="w-3.5 h-3.5 text-[#2C3A52]" />
                  <span>{t('Own Fabric / Sample Home Pickup', 'নিজস্ব কাপড় / স্যাম্পল হোম পিকআপ')}</span>
                </h3>

                <div
                  className={`p-3 rounded-xl border text-xs ${
                    pickupCheck.eligible
                      ? 'bg-[#EDF7F0] border-[#B8E1C6] text-[#166534]'
                      : 'bg-red-50 border-red-200 text-[#991B1B]'
                  }`}
                >
                  <p className="font-bold">
                    {t(
                      `Home Pickup Zone (${shopSettings?.pickupServiceRadiusKm ?? 3.0} km around Oxygen, Chattogram)`,
                      `হোম পিকআপ জোন (অক্সিজেন, চট্টগ্রামের ${shopSettings?.pickupServiceRadiusKm ?? 3.0} কি.মি. এলাকা)`
                    )}
                  </p>
                  <p className="mt-0.5">{t(pickupCheck.reasonEn, pickupCheck.reasonBn)}</p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#1E2530] mb-1 flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5 text-[#2C3A52]" />
                      <span>{t('Pickup Date *', 'পিকআপের তারিখ *')}</span>
                    </label>
                    <input
                      type="date"
                      required
                      min={getTodayDateStr()}
                      value={pickupDate}
                      onChange={(e) => {
                        const val = e.target.value;
                        setPickupDate(val);
                        if (val && val < getTodayDateStr()) {
                          setPickupDateError(
                            t(
                              'Pickup date cannot be in the past. Please choose today or a future date.',
                              'পিকআপের তারিখ অতীতের হতে পারবে না। অনুগ্রহ করে আজ বা পরবর্তী কোনো তারিখ নির্বাচন করুন।'
                            )
                          );
                        } else {
                          setPickupDateError(null);
                          if (errorMessage && /pickup date|পিকআপের তারিখ/i.test(errorMessage)) {
                            setErrorMessage(null);
                          }
                        }
                      }}
                      className={`w-full h-10 px-3 text-xs rounded-xl border bg-white text-[#1E2530] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/25 ${
                        pickupDateError ? 'border-red-500' : 'border-[#C5CBD4]'
                      }`}
                    />
                    {pickupDateError && (
                      <p role="alert" className="text-[11px] font-semibold text-[#991B1B] mt-1">
                        {pickupDateError}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#1E2530] mb-1 flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5 text-[#2C3A52]" />
                      <span>{t('Pickup Time Slot *', 'পিকআপের সময় *')}</span>
                    </label>
                    <select
                      value={pickupSlot}
                      onChange={(e) => setPickupSlot(e.target.value as 'morning' | 'afternoon' | 'evening')}
                      className="w-full h-10 px-3 text-xs rounded-xl border border-[#C5CBD4] bg-white text-[#1E2530] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/25"
                    >
                      <option value="morning">{t('Morning (10:00 AM – 1:00 PM)', 'সকাল (১০:০০ – দুপুর ১:০০)')}</option>
                      <option value="afternoon">{t('Afternoon (2:00 PM – 5:00 PM)', 'দুপুর (২:০০ – বিকাল ৫:০০)')}</option>
                      <option value="evening">{t('Evening (6:00 PM – 9:00 PM)', 'সন্ধ্যা (৬:০০ – রাত ৯:০০)')}</option>
                    </select>
                  </div>
                </div>

                <label className="flex items-center gap-2.5 text-xs font-semibold text-[#1E2530] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={differentPickupAddress}
                    onChange={(e) => setDifferentPickupAddress(e.target.checked)}
                    className="w-4 h-4 rounded border-[#C5CBD4] accent-[#2C3A52]"
                  />
                  <span>
                    {t(
                      'Pickup address is different from my delivery address',
                      'পিকআপের ঠিকানা ডেলিভারি ঠিকানা থেকে আলাদা'
                    )}
                  </span>
                </label>

                {differentPickupAddress && (
                  <div className="p-3.5 rounded-xl bg-[#F6F4EF] border border-[#DCE0E6] space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-[#1E2530] mb-1">
                          {t('Pickup District *', 'পিকআপ জেলা *')}
                        </label>
                        <select
                          value="Chattogram"
                          disabled
                          className="w-full min-h-[44px] px-3 text-sm rounded-xl border border-[#C5CBD4] bg-[#EFECE6] text-[#1E2530] cursor-not-allowed"
                        >
                          <option value="Chattogram">{t('Chattogram', 'চট্টগ্রাম')}</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#1E2530] mb-1">
                          {t('Pickup Thana / Upazila *', 'পিকআপ থানা / উপজেলা *')}
                        </label>
                        <select
                          required
                          value={pickupThana}
                          onChange={(e) => setPickupThana(e.target.value)}
                          className="w-full min-h-[44px] px-3 text-sm rounded-xl border border-[#C5CBD4] bg-white text-[#1E2530] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/25"
                        >
                          {!pickupThana && (
                            <option value="">{t('Select Thana / Upazila', 'থানা / উপজেলা নির্বাচন করুন')}</option>
                          )}
                          {chattogramAllThanas.map((th) => (
                            <option key={th.id} value={th.id}>
                              {lang === 'bn' ? th.nameBn : th.nameEn}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#1E2530] mb-1">
                        {t('Pickup Zone (Oxygen, Chattogram) *', 'পিকআপ জোন (অক্সিজেন, চট্টগ্রাম) *')}
                      </label>
                      <select
                        value={pickupZoneId}
                        onChange={(e) => {
                          const zId = e.target.value;
                          setPickupZoneId(zId);
                          const zObj = pickupZonesList.find((z) => z.id === zId);
                          if (zObj) {
                            setPickupArea(zObj.nameEn);
                            if (zObj.thanaId) setPickupThana(zObj.thanaId);
                          }
                        }}
                        className="w-full min-h-[44px] px-3 text-sm rounded-xl border border-[#C5CBD4] bg-white text-[#1E2530] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/25"
                      >
                        {pickupZonesList.map((z) => (
                          <option key={z.id} value={z.id}>
                            {t(z.nameEn, z.nameBn)}
                            {typeof z.approxDistanceKm === 'number' ? ` (~${fmtNum(z.approxDistanceKm)} km)` : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#1E2530] mb-1">
                        {t('Pickup Street / House Address *', 'পিকআপের বাড়ি / রোডের ঠিকানা *')}
                      </label>
                      <input
                        type="text"
                        value={pickupAddress}
                        onChange={(e) => setPickupAddress(e.target.value)}
                        placeholder={t('House #, Road #, Floor, Landmark', 'বাড়ি নং, রোড নং, তলা, পরিচিত স্থান')}
                        className="w-full min-h-[44px] px-3.5 text-sm rounded-xl border border-[#C5CBD4] bg-white text-[#1E2530] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/25"
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Section 2C: Split vs Combined Delivery (Separate labelled parcel lines & Combined-vs-Split total comparison BEFORE choosing) */}
            {isMixedOrder && splitPolicy.canSplitReadyMadeFirst && (() => {
              const itemsNetBeforeDelivery = Math.max(0, subtotal + customizationSubtotal - couponDiscount);
              const combinedTotalCompare = itemsNetBeforeDelivery + splitPolicy.combinedDeliveryFee + deliveryPricing.pickupFee;
              const splitTotalCompare = itemsNetBeforeDelivery + splitPolicy.splitDeliveryFee + deliveryPricing.pickupFee;
              const splitFirstEta = formatSplitReadyMadeEstimate(lang);
              const tailoringParcelTitleEn = hasOwnFabricTailoringInCart && !hasShopFabricTailoringInCart
                ? 'Own-Fabric Tailoring Parcel'
                : 'Custom Tailoring Parcel';
              const tailoringParcelTitleBn = hasOwnFabricTailoringInCart && !hasShopFabricTailoringInCart
                ? 'নিজস্ব কাপড়ের টেইলারিং পার্সেল'
                : 'কাস্টম টেইলারিং পার্সেল';
              return (
                <div className="pt-4 border-t border-[#DCE0E6] space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-xs font-bold text-[#1E2530] flex items-center gap-1.5">
                      <Package className="w-3.5 h-3.5 text-[#2C3A52]" />
                      <span>{t('Delivery Option for Mixed Order', 'মিক্সড অর্ডারের ডেলিভারি পদ্ধতি')}</span>
                    </h4>
                    {splitPolicy.freeByThreshold && (
                      <span className="text-[11px] font-bold text-[#166534] bg-[#EDF7F0] border border-[#B8E1C6] px-2 py-0.5 rounded-md">
                        {t('Both options FREE (৳0)', 'উভয় অপশনই ফ্রি (৳০)')}
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {/* Option A: Combined Delivery */}
                    <button
                      type="button"
                      onClick={() => setDeliveryPreference('combined')}
                      className={`p-3 rounded-xl border text-left transition-all cursor-pointer space-y-1.5 ${
                        deliveryPreference === 'combined'
                          ? 'border-[#2C3A52] bg-[#EFECE6]/75 ring-1 ring-[#2C3A52]'
                          : 'border-[#DCE0E6] bg-white hover:border-[#2C3A52]/50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#1E2530]">
                          {t('Combined Delivery (1 Parcel)', 'একসাথে ডেলিভারি (১টি পার্সেল)')}
                        </span>
                        <span
                          className={`text-xs font-mono tabular-nums font-bold ${
                            splitPolicy.combinedDeliveryFee === 0 ? 'text-[#166534]' : 'text-[#1E2530]'
                          }`}
                        >
                          {splitPolicy.combinedDeliveryFee === 0
                            ? t('FREE (৳0)', 'ফ্রি (৳০)')
                            : formatPrice(splitPolicy.combinedDeliveryFee)}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#434C5E] leading-snug">
                        {t(
                          `All items arrive together once tailoring finishes (${deliveryEstimate.labelEn}).`,
                          `সেলাই সম্পন্ন হলে সব পণ্য একসাথে পৌঁছাবে (${deliveryEstimate.labelBn})।`
                        )}
                      </p>
                      <div className="pt-1.5 border-t border-[#DCE0E6] flex items-center justify-between text-xs font-bold text-[#1E2530] tabular-nums">
                        <span>{t('Order Total:', 'মোট বিল:')}</span>
                        <span className="font-mono">{formatPrice(combinedTotalCompare)}</span>
                      </div>
                    </button>

                    {/* Option B: Split Delivery with separate labelled parcel lines */}
                    <button
                      type="button"
                      onClick={() => setDeliveryPreference('split')}
                      className={`p-3 rounded-xl border text-left transition-all cursor-pointer space-y-1.5 ${
                        deliveryPreference === 'split'
                          ? 'border-[#2C3A52] bg-[#EFECE6]/75 ring-1 ring-[#2C3A52]'
                          : 'border-[#DCE0E6] bg-white hover:border-[#2C3A52]/50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#1E2530]">
                          {t('Split Delivery (2 Parcels)', 'আলাদা ডেলিভারি (২টি পার্সেল)')}
                        </span>
                        <span
                          className={`text-xs font-mono tabular-nums font-bold ${
                            splitPolicy.splitDeliveryFee === 0 ? 'text-[#166534]' : 'text-[#2C3A52]'
                          }`}
                        >
                          {splitPolicy.splitDeliveryFee === 0
                            ? t('FREE (৳0)', 'ফ্রি (৳০)')
                            : formatPrice(splitPolicy.splitDeliveryFee)}
                        </span>
                      </div>
                      <div className="space-y-1 text-[11px] text-[#434C5E] tabular-nums">
                        <div className="flex items-center justify-between gap-2">
                          <span>
                            {t(
                              `Parcel 1 · Ready-Made (${splitFirstEta})`,
                              `পার্সেল ১ · রেডিমেড (${splitFirstEta})`
                            )}
                          </span>
                          <span
                            className={`font-mono font-semibold ${
                              splitPolicy.readyMadeParcelFee === 0 ? 'text-[#166534]' : 'text-[#1E2530]'
                            }`}
                          >
                            {splitPolicy.readyMadeParcelFee === 0
                              ? t('FREE (৳0)', 'ফ্রি (৳০)')
                              : formatPrice(splitPolicy.readyMadeParcelFee)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span>
                            {t(
                              `Parcel 2 · ${tailoringParcelTitleEn}${splitPolicy.tailoringParcelIsOwnFabricFree ? ' (In-radius free)' : ''}`,
                              `পার্সেল ২ · ${tailoringParcelTitleBn}${splitPolicy.tailoringParcelIsOwnFabricFree ? ' (লোকাল জোন ফ্রি)' : ''}`
                            )}
                          </span>
                          <span
                            className={`font-mono font-semibold ${
                              splitPolicy.tailoringParcelFee === 0 ? 'text-[#166534]' : 'text-[#1E2530]'
                            }`}
                          >
                            {splitPolicy.tailoringParcelFee === 0
                              ? t('FREE (৳0)', 'ফ্রি (৳০)')
                              : formatPrice(splitPolicy.tailoringParcelFee)}
                          </span>
                        </div>
                      </div>
                      <div className="pt-1.5 border-t border-[#DCE0E6] flex items-center justify-between text-xs font-bold text-[#1E2530] tabular-nums">
                        <span>{t('Order Total:', 'মোট বিল:')}</span>
                        <span className="font-mono">{formatPrice(splitTotalCompare)}</span>
                      </div>
                    </button>
                  </div>
                </div>
              );
            })()}

            {/* Mixed order outside Chattogram District: explain combined delivery clearly instead of silently hiding split */}
            {isMixedOrder && !splitPolicy.canSplitReadyMadeFirst && (
              <div className="pt-4 border-t border-[#DCE0E6]">
                <div className="p-3 rounded-xl bg-[#F6F4EF] border border-[#DCE0E6] text-xs text-[#434C5E] flex items-start gap-2 leading-snug">
                  <Package className="w-4 h-4 text-[#2C3A52] shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold text-[#1E2530]">
                      {t('Combined Delivery for Nationwide Mixed Orders', 'ঢাকা ও সারাদেশের মিক্সড অর্ডারে একসাথে (কম্বাইন্ড) ডেলিভারি')}
                    </p>
                    <p className="mt-0.5">
                      {t(
                        `Split delivery is available inside Chattogram District only. Your items for ${displayDistrictLabel} will ship together in one combined parcel once tailoring finishes (${deliveryEstimate.labelEn}).`,
                        `আলাদা (স্প্লিট) ডেলিভারি শুধুমাত্র চট্টগ্রাম জেলার জন্য প্রযোজ্য। ${displayDistrictLabel}-এর এই মিক্সড অর্ডারের সব পণ্য সেলাই সম্পন্ন হলে একটি কম্বাইন্ড পার্সেলে একসাথে পাঠানো হবে (${deliveryEstimate.labelBn})।`
                      )}
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* Section 3: Payment Method (Shop-Fabric Advance or COD/Online) */}
            <div className="space-y-3 pt-4 border-t border-[#DCE0E6]">
              <h3 className="text-sm font-bold text-[#1E2530] tracking-wide flex items-center gap-1.5">
                <CreditCard className="w-3.5 h-3.5 text-[#2C3A52]" />
                <span>{t('3. Payment Method', '৩. পেমেন্ট পদ্ধতি')}</span>
              </h3>

              {advanceCalc.advanceRequired ? (
                <div className="space-y-3">
                  {/* Explanation Banner */}
                  <div className="bg-[#F6F4EF] p-3 rounded-xl border border-[#C5CBD4] text-xs text-[#1E2530] flex items-start gap-2">
                    <ShieldCheck className="w-4 h-4 text-[#2C3A52] shrink-0 mt-0.5" />
                    <p className="leading-relaxed">
                      {t(advanceCalc.bannerTextEn, advanceCalc.bannerTextBn)}
                    </p>
                  </div>

                  {/* Plan Selector: Advance + COD vs 100% Online */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      disabled={!advanceCalc.canUseAdvancePlusCod}
                      aria-disabled={!advanceCalc.canUseAdvancePlusCod}
                      onClick={() => {
                        if (!advanceCalc.canUseAdvancePlusCod) return;
                        setPaymentPlan('advance_cod');
                        if (paymentMethod === 'cod') setPaymentMethod('bkash');
                      }}
                      className={`p-3 rounded-xl border text-left transition-all ${
                        !advanceCalc.canUseAdvancePlusCod
                          ? 'border-[#DCE0E6] bg-[#F6F4EF] opacity-60 cursor-not-allowed'
                          : effectiveAdvanceOption === 'advance'
                          ? 'border-[#2C3A52] bg-[#EFECE6]/80 ring-1 ring-[#2C3A52] cursor-pointer'
                          : 'border-[#DCE0E6] bg-white hover:border-[#2C3A52]/50 cursor-pointer'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#1E2530]">
                          {t(advanceCalc.planTitleEn, advanceCalc.planTitleBn)}
                        </span>
                        <span className="text-xs font-mono tabular-nums font-bold text-[#166534] shrink-0">
                          {formatPrice(advanceCalc.advanceAmount)}
                        </span>
                      </div>
                      <p className="text-xs text-[#434C5E] mt-1 font-mono tabular-nums leading-snug">
                        {advanceCalc.canUseAdvancePlusCod
                          ? t(
                              `Online now: ${formatPrice(advanceCalc.advanceAmount)} · Due on delivery: ${formatPrice(advanceCalc.remainingCodAmount)}`,
                              `এখন অনলাইনে: ${formatPrice(advanceCalc.advanceAmount)} · ডেলিভারিতে বাকি: ${formatPrice(advanceCalc.remainingCodAmount)}`
                            )
                          : !isCodAllowed
                          ? t('COD is disabled in this district', 'এই জেলায় ক্যাশ অন ডেলিভারি বন্ধ')
                          : t('100% online payment required', '১০০% অনলাইন পেমেন্ট প্রযোজ্য')}
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setPaymentPlan('full_online');
                        if (paymentMethod === 'cod') setPaymentMethod('bkash');
                      }}
                      className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                        effectiveAdvanceOption === 'full'
                          ? 'border-[#2C3A52] bg-[#EFECE6]/80 ring-1 ring-[#2C3A52]'
                          : 'border-[#DCE0E6] bg-white hover:border-[#2C3A52]/50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold text-[#1E2530]">
                          {t('Pay 100% Online', '১০০% সম্পূর্ণ অনলাইন')}
                        </span>
                        <span className="text-sm font-mono tabular-nums font-bold text-[#1E2530] shrink-0">
                          {formatPrice(grandTotal)}
                        </span>
                      </div>
                      <p className="text-xs text-[#434C5E] mt-1 leading-snug">
                        {t(
                          'Pay the full bill now — nothing to pay on delivery.',
                          'সম্পূর্ণ বিল এখনই পরিশোধ করুন — ডেলিভারিতে কোনো বাকি থাকবে না।'
                        )}
                      </p>
                    </button>
                  </div>

                  {/* Online Payment Channel Selector */}
                  <div className="space-y-1.5">
                    <span className="text-xs font-semibold text-[#434C5E]">
                      {t('Choose Online Payment Channel:', 'অনলাইন পেমেন্ট মাধ্যম বেছে নিন:')}
                    </span>
                    <div className="grid grid-cols-3 gap-2">
                      {[
                        {
                          id: 'bkash' as const,
                          label: 'bKash',
                          sub: effectiveAdvanceOption === 'advance' ? t('Advance Online', 'অনলাইন অগ্রিম') : t('100% Online', '১০০% অনলাইন'),
                        },
                        {
                          id: 'nagad' as const,
                          label: 'Nagad',
                          sub: effectiveAdvanceOption === 'advance' ? t('Advance Online', 'অনলাইন অগ্রিম') : t('100% Online', '১০০% অনলাইন'),
                        },
                        {
                          id: 'card' as const,
                          label: t('Debit / Credit', 'কার্ড পেমেন্ট'),
                          sub: 'Visa · Master',
                        },
                      ].map((m) => (
                        <button
                          type="button"
                          key={m.id}
                          onClick={() => setPaymentMethod(m.id)}
                          className={`min-h-[54px] p-2.5 rounded-xl border text-center transition-all cursor-pointer ${
                            effectiveOnlineMethod === m.id
                              ? 'border-[#2C3A52] bg-[#EFECE6] ring-1 ring-[#2C3A52] text-[#1E2530]'
                              : 'border-[#DCE0E6] bg-white text-[#434C5E] hover:border-[#2C3A52]/50'
                          }`}
                        >
                          <p className="text-sm font-bold leading-tight text-[#1E2530]">{m.label}</p>
                          <span className="text-xs block mt-1 text-[#434C5E]">{m.sub}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {!isCodAllowed && (
                    <div
                      role="status"
                      className="bg-[#FFF8EB] p-3 rounded-xl border border-[#EBC685] text-xs text-[#7A4704] flex items-start gap-2"
                    >
                      <AlertCircle className="w-4 h-4 text-[#9A5B06] shrink-0 mt-0.5" />
                      <span className="leading-snug">
                        {t(codEligibility.messageEn, codEligibility.messageBn)}
                      </span>
                    </div>
                  )}
                </div>
              ) : (
                <>
                  {advanceCalc.freeDeliveryWaivedAdvance && isCodAllowed && (
                    <div className="bg-[#EDF7F0] p-2.5 rounded-xl border border-[#B8E1C6] text-xs text-[#166534] flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4 text-[#166534] shrink-0" />
                      <span className="leading-snug">
                        {t(
                          'Free delivery unlocked (৳0) — no advance payment needed. Full Cash on Delivery is available.',
                          'ফ্রি ডেলিভারি (৳০) পাওয়ায় কোনো অগ্রিম লাগছে না — সম্পূর্ণ ক্যাশ অন ডেলিভারি চালু রয়েছে।'
                        )}
                      </span>
                    </div>
                  )}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {[
                      {
                        id: 'cod' as const,
                        label: t('Cash on Delivery', 'ক্যাশ অন ডেলিভারি'),
                        sub: isCodAllowed ? t('Pay on delivery', 'হাতে পেয়ে পরিশোধ') : t('Unavailable', 'বন্ধ রয়েছে'),
                        disabled: !isCodAllowed,
                      },
                      { id: 'bkash' as const, label: 'bKash', sub: t('100% Online', '১০০% অনলাইন'), disabled: false },
                      { id: 'nagad' as const, label: 'Nagad', sub: t('100% Online', '১০০% অনলাইন'), disabled: false },
                      { id: 'card' as const, label: t('Debit / Credit', 'কার্ড পেমেন্ট'), sub: 'Visa · Master', disabled: false }
                    ].map((m) => (
                      <button
                        type="button"
                        key={m.id}
                        disabled={m.disabled}
                        aria-disabled={m.disabled}
                        onClick={() => {
                          if (m.disabled) return;
                          setPaymentMethod(m.id);
                        }}
                        className={`min-h-[56px] p-3 rounded-xl border text-center transition-all ${
                          m.disabled
                            ? 'border-[#DCE0E6] bg-[#F6F4EF] text-[#94A3B8] opacity-60 cursor-not-allowed'
                            : paymentMethod === m.id
                            ? 'border-[#2C3A52] bg-[#EFECE6] ring-1 ring-[#2C3A52] text-[#1E2530] cursor-pointer'
                            : 'border-[#DCE0E6] bg-white text-[#434C5E] hover:border-[#2C3A52]/50 cursor-pointer'
                        }`}
                      >
                        <p className={`text-sm font-bold leading-tight ${m.disabled ? 'text-[#64748B]' : 'text-[#1E2530]'}`}>
                          {m.label}
                        </p>
                        <span className={`text-xs block mt-1 ${m.disabled ? 'text-[#9A5B06] font-semibold' : 'text-[#434C5E]'}`}>
                          {m.sub}
                        </span>
                      </button>
                    ))}
                  </div>

                  {!isCodAllowed && (
                    <div
                      role="status"
                      className="bg-[#FFF8EB] p-3 rounded-xl border border-[#EBC685] text-xs text-[#7A4704] flex items-start gap-2"
                    >
                      <AlertCircle className="w-4 h-4 text-[#9A5B06] shrink-0 mt-0.5" />
                      <span className="leading-snug">
                        {t(codEligibility.messageEn, codEligibility.messageBn)}
                      </span>
                    </div>
                  )}

                  {paymentMethod !== 'cod' && (
                    <div className="bg-[#F6F4EF] p-3 rounded-xl border border-[#DCE0E6] text-xs text-[#2C3A52] flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4 text-[#2C3A52] shrink-0" />
                      <span>
                        {t(
                          'You will be securely redirected to complete 100% online payment for this order.',
                          'এই অর্ডারের ১০০% অনলাইন পেমেন্ট সম্পন্ন করতে আপনাকে নিরাপদ পেমেন্ট গেটওয়েতে নিয়ে যাওয়া হবে।'
                        )}
                      </span>
                    </div>
                  )}
                </>
              )}

              {/* Direct Manual bKash / Nagad Advance Option (hidden until configured in Admin Settings) */}
              {paymentConfig?.manualAdvance?.enabled && (advanceCalc.advanceRequired || paymentMethod !== 'cod') && (
                <label className="flex items-start gap-2.5 p-3 rounded-xl border border-[#DCE0E6] bg-[#F6F4EF] cursor-pointer select-none">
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
                    <span className="text-[11px] text-[#434C5E]">
                      {t(
                        'Send your advance directly to our official bKash/Nagad number and enter your TrxID — we verify and confirm your order.',
                        'আমাদের অফিসিয়াল বিকাশ/নগদ নম্বরে অগ্রিম পাঠিয়ে TrxID দিন — আমাদের টিম যাচাই করে অর্ডার নিশ্চিত করবে।'
                      )}
                    </span>
                  </div>
                </label>
              )}

              {/* Gateway Unavailable / Manual Advance Fallback Panel */}
              {gatewayFallback && (
                <ManualAdvanceFallbackPanel
                  fallback={gatewayFallback}
                  mode={preferManualAdvance ? 'direct_manual' : 'gateway_error'}
                  isBusy={isSubmitting}
                  onRetryOnline={() => {
                    setPreferManualAdvance(false);
                    formRef.current?.requestSubmit();
                  }}
                  onSwitchToCod={gatewayFallback.canUseCodFallback ? handleFallbackSwitchToCod : undefined}
                  onManualSubmitted={(res) => {
                    pendingReadyMadeOrderRef.current = null;
                    setGatewayFallback(null);
                    clearCart();
                    setIsCheckoutOpen(false);
                    navigate(res.redirectUrl);
                  }}
                />
              )}
            </div>

            {/* Section 4: Collapsible Coupon Code & Optional Order Notes */}
            <div className="space-y-3 pt-4 border-t border-[#DCE0E6]">
              {/* Collapsible Promo / Coupon Code (works seamlessly for Buy Now & Cart) */}
              <div className="rounded-xl border border-[#DCE0E6] bg-[#F6F4EF] overflow-hidden">
                {appliedCoupon ? (
                  <div className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <Check className="w-4 h-4 text-[#166534] shrink-0" />
                      <div className="min-w-0">
                        <span className="font-mono font-bold text-[#166534]">{appliedCoupon.code}</span>
                        <span className="text-[#434C5E] ml-1.5 font-mono tabular-nums">
                          {couponDiscount > 0
                            ? `(-${formatPrice(couponDiscount)})`
                            : t('Minimum subtotal not met', 'ন্যূনতম সাবটোটাল পূরণ হয়নি')}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeCoupon()}
                      className="min-h-[34px] px-2.5 text-xs font-semibold text-[#991B1B] hover:bg-red-50 rounded-lg transition-colors cursor-pointer shrink-0"
                    >
                      {t('Remove', 'সরান')}
                    </button>
                  </div>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => setIsCouponOpen((prev) => !prev)}
                      aria-expanded={isCouponOpen}
                      className="w-full min-h-[44px] px-3.5 py-2 flex items-center justify-between text-xs font-semibold text-[#1E2530] hover:bg-[#EFECE6]/70 transition-colors cursor-pointer"
                    >
                      <span className="flex items-center gap-2">
                        <Tag className="w-3.5 h-3.5 text-[#2C3A52]" />
                        <span>{t('Have a promo / coupon code?', 'কুপন বা প্রোমো কোড আছে?')}</span>
                      </span>
                      {isCouponOpen ? (
                        <ChevronUp className="w-4 h-4 text-[#434C5E]" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-[#434C5E]" />
                      )}
                    </button>

                    {isCouponOpen && (
                      <div className="px-3.5 pb-3.5 pt-1 space-y-2 border-t border-[#DCE0E6]">
                        <div className="flex gap-2 min-w-0">
                          <input
                            type="text"
                            value={couponCodeInput}
                            onChange={(e) => {
                              const nextVal = e.target.value.toUpperCase();
                              setCouponCodeInput(nextVal);
                              if (!nextVal.trim()) {
                                clearCouponError();
                              }
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleApplyCheckoutCoupon();
                              }
                            }}
                            placeholder={t('Enter promo code', 'প্রোমো কোড লিখুন')}
                            className="flex-1 min-w-0 min-h-[42px] px-3 text-sm font-mono uppercase rounded-xl border border-[#C5CBD4] bg-white text-[#1E2530] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/25"
                          />
                          <button
                            type="button"
                            disabled={isApplyingCoupon || !couponCodeInput.trim()}
                            onClick={handleApplyCheckoutCoupon}
                            className="min-h-[42px] px-4 rounded-xl bg-[#2C3A52] hover:bg-[#1F2A3D] disabled:opacity-50 text-[#FCFBF8] text-sm font-bold transition-colors cursor-pointer shrink-0"
                          >
                            {isApplyingCoupon ? t('Checking...', 'যাচাই...') : t('Apply', 'প্রয়োগ')}
                          </button>
                        </div>
                        {couponError && (
                          <p className="text-xs text-[#991B1B] font-medium min-w-0 max-w-full break-words [overflow-wrap:anywhere]">
                            {couponError}
                          </p>
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#1E2530] mb-1">
                  {t('Special Order Notes (Optional)', 'বিশেষ কোনো নির্দেশিকা (ঐচ্ছিক)')}
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={t('e.g. Call before pickup/delivery, gift wrap requested', 'যেমন: ডেলিভারির আগে কল করবেন')}
                  className="w-full min-h-[44px] px-3.5 text-sm rounded-xl border border-[#C5CBD4] bg-white text-[#1E2530] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/25"
                />
              </div>
            </div>

            {/* Section 5: Order Review Breakdown */}
            <div className="bg-[#F6F4EF] p-4 rounded-xl border border-[#DCE0E6] space-y-2 text-xs tabular-nums">
              <div className="flex justify-between text-[#434C5E]">
                <span>
                  {t('Items Subtotal', 'পণ্যের মূল্য')} ({fmtNum(cartCount)}{' '}
                  {cartCount === 1 ? t('item', 'টি') : t('items', 'টি')})
                </span>
                <span className="font-mono font-semibold text-[#1E2530]">{formatPrice(subtotal)}</span>
              </div>

              {customizationSubtotal > 0 && (
                <div className="flex justify-between text-[#2C3A52]">
                  <span className="flex items-center gap-1">
                    <Sparkles className="w-3 h-3" />
                    <span>{t('Customization Upgrades', 'কাস্টমাইজেশন চার্জ')}</span>
                  </span>
                  <span className="font-mono font-semibold">+{formatPrice(customizationSubtotal)}</span>
                </div>
              )}

              {isMixedOrder && splitPolicy.effectivePreference === 'split' ? (
                <div className="space-y-1 text-[#434C5E]">
                  <div className="flex justify-between">
                    <span className="flex items-center gap-1">
                      <Truck className="w-3.5 h-3.5 text-[#2C3A52]" />
                      <span>
                        {t('Delivery · Ready-Made Parcel', 'ডেলিভারি · রেডিমেড পার্সেল')} ({displayDistrictLabel})
                      </span>
                    </span>
                    <span className={`font-mono font-semibold ${splitPolicy.readyMadeParcelFee === 0 ? 'text-[#166534]' : 'text-[#1E2530]'}`}>
                      {splitPolicy.readyMadeParcelFee === 0 ? t('FREE (৳0)', 'ফ্রি (৳০)') : formatPrice(splitPolicy.readyMadeParcelFee)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="flex items-center gap-1">
                      <Scissors className="w-3.5 h-3.5 text-[#2C3A52]" />
                      <span>
                        {hasOwnFabricTailoringInCart && !hasShopFabricTailoringInCart
                          ? t('Delivery · Own-Fabric Tailoring Parcel', 'ডেলিভারি · নিজস্ব কাপড়ের টেইলারিং পার্সেল')
                          : t('Delivery · Custom Tailoring Parcel', 'ডেলিভারি · কাস্টম টেইলারিং পার্সেল')}
                      </span>
                    </span>
                    <span className={`font-mono font-semibold ${splitPolicy.tailoringParcelFee === 0 ? 'text-[#166534]' : 'text-[#1E2530]'}`}>
                      {splitPolicy.tailoringParcelFee === 0 ? t('FREE (৳0)', 'ফ্রি (৳০)') : formatPrice(splitPolicy.tailoringParcelFee)}
                    </span>
                  </div>
                </div>
              ) : (
                <div className="flex justify-between text-[#434C5E]">
                  <span className="flex items-center gap-1">
                    <Truck className="w-3.5 h-3.5 text-[#2C3A52]" />
                    <span>
                      {t('Delivery Charge', 'ডেলিভারি চার্জ')} ({displayDistrictLabel})
                    </span>
                  </span>
                  <span className={`font-mono font-semibold ${deliveryFee === 0 ? 'text-[#166534]' : 'text-[#1E2530]'}`}>
                    {deliveryFee === 0 ? t('FREE (৳0)', 'ফ্রি (৳০)') : formatPrice(deliveryFee)}
                  </span>
                </div>
              )}

              {couponDiscount > 0 && (
                <div className="flex justify-between text-[#166534] font-semibold">
                  <span>
                    {t('Coupon Discount', 'কুপন ছাড়')} ({appliedCoupon?.code})
                  </span>
                  <span className="font-mono">-{formatPrice(couponDiscount)}</span>
                </div>
              )}

              <div className="flex justify-between text-base font-extrabold text-[#1E2530] pt-2.5 border-t border-[#DCE0E6]">
                <span>{t('Grand Total Payable', 'সর্বমোট প্রদেয়')}</span>
                <span className="font-mono text-lg sm:text-xl">{formatPrice(grandTotal)}</span>
              </div>

              {advanceCalc.advanceRequired && effectiveAdvanceOption === 'advance' && (
                <div className="mt-2 p-2.5 rounded-xl bg-[#EDF7F0] border border-[#B8E1C6] space-y-1 text-xs">
                  <div className="flex justify-between font-bold text-[#166534]">
                    <span>
                      {t(
                        `Advance payable now (${advanceCalc.summaryLabelEn})`,
                        `এখন প্রদেয় অগ্রিম (${advanceCalc.summaryLabelBn})`
                      )}
                    </span>
                    <span className="font-mono tabular-nums">{formatPrice(payableOnlineNow)}</span>
                  </div>
                  <div className="flex justify-between font-semibold text-[#1E2530]">
                    <span>{t('COD due on delivery', 'ডেলিভারিতে বাকি (COD)')}</span>
                    <span className="font-mono tabular-nums">{formatPrice(dueOnDeliveryCod)}</span>
                  </div>
                  <div className="flex justify-between font-bold text-[#1E2530] pt-1 border-t border-[#B8E1C6]">
                    <span>{t('Total', 'মোট বিল')}</span>
                    <span className="font-mono tabular-nums">{formatPrice(payableOnlineNow + dueOnDeliveryCod)}</span>
                  </div>
                </div>
              )}
            </div>
          </form>

          {/* Sticky Bottom Checkout CTA Bar (always in natural mobile thumb zone) */}
          <div className="shrink-0 border-t border-[#DCE0E6] bg-[#FCFBF8]/95 backdrop-blur-md px-4 py-3 sm:px-6 sm:py-3.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] space-y-2 shadow-[0_-4px_16px_rgba(30,37,48,0.06)]">
            <div className="flex items-center justify-between gap-2 text-xs tabular-nums">
              {advanceCalc.advanceRequired && effectiveAdvanceOption === 'advance' ? (
                <>
                  <span className="text-[#434C5E] truncate">
                    {t('Online Advance:', 'এখন অগ্রিম:')}{' '}
                    <strong className="font-mono text-[#166534]">{formatPrice(payableOnlineNow)}</strong>
                  </span>
                  <span className="text-[#434C5E] shrink-0">
                    {t('COD Due:', 'বাকি COD:')}{' '}
                    <strong className="font-mono text-[#1E2530]">{formatPrice(dueOnDeliveryCod)}</strong>
                  </span>
                </>
              ) : (
                <>
                  <span className="text-[#434C5E] font-medium">
                    {!advanceCalc.advanceRequired && paymentMethod === 'cod'
                      ? t('Payable on Delivery (COD)', 'ডেলিভারিতে পরিশোধযোগ্য (COD)')
                      : t('Total Payable Online', 'অনলাইনে মোট প্রদেয়')}
                  </span>
                  <span className="font-mono font-extrabold text-sm sm:text-base text-[#1E2530]">
                    {formatPrice(grandTotal)}
                  </span>
                </>
              )}
            </div>

            {isCheckoutAreaBlocked && (
              <AreaUnavailableBanner
                result={blockedCheckoutAreaResult}
                lang={lang}
                compact={true}
              />
            )}

            <button
              type="submit"
              form="unified-checkout-form"
              disabled={isSubmitting || cart.length === 0 || isCheckoutAreaBlocked}
              className="w-full min-h-[48px] py-3 px-4 bg-[#2C3A52] hover:bg-[#1F2A3D] active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed text-[#FCFBF8] rounded-xl text-sm font-bold shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer tabular-nums"
            >
              {isSubmitting ? (
                <span>{t('Confirming Order & Reserving Stock...', 'অর্ডার কনফার্ম হচ্ছে...')}</span>
              ) : isCheckoutAreaBlocked ? (
                <span>{t('Service Unavailable in Selected Area', 'নির্বাচিত এলাকায় সার্ভিস বন্ধ রয়েছে')}</span>
              ) : (
                <>
                  <span>
                    {!advanceCalc.advanceRequired && paymentMethod === 'cod'
                      ? `${t('Confirm & Place Order', 'অর্ডার নিশ্চিত করুন')} · ${formatPrice(grandTotal)}`
                      : advanceCalc.advanceRequired && effectiveAdvanceOption === 'advance'
                      ? `${t(`Pay Advance Online (${advanceCalc.summaryLabelEn})`, `অগ্রিম অনলাইন পেমেন্ট (${advanceCalc.summaryLabelBn})`)} · ${formatPrice(payableOnlineNow)}`
                      : `${t('Proceed to 100% Online Payment', '১০০% অনলাইন পেমেন্টে যান')} · ${formatPrice(grandTotal)}`}
                  </span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </ViewportPortal>
  );
};
