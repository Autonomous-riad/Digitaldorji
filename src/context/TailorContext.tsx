import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef, ReactNode } from 'react';
import { 
  GarmentItem, 
  TailorOrder, 
  SavedMeasurementProfile, 
  MeasurementMethod, 
  ReferenceClothDetails,
  FabricDetails, 
  PickupAddress, 
  DeliveryAddress,
  DeliveryUrgency, 
  PaymentMethod, 
  OrderStage,
  FabricProduct,
  StitchingSpecifications,
  GarmentCustomizationGroup,
  GarmentCustomizationOption,
  FreePickupZone
} from '../types/tailor';
import { GARMENTS_DATA, DELIVERY_SPEED_OPTIONS } from '../data/garments';
import { DIGITAL_FABRICS_DATA } from '../data/fabrics';
import {
  DEFAULT_FREE_PICKUP_ZONES,
  evaluateAdminServiceArea,
  isChattogramDistrictValue,
  resolveDeliveryPricing
} from '../utils/geoDistance';
import { DELIVERY_FEE_CONFIG, setStoredCheckoutLocation } from '../config/deliveryFees';
import { CONTACT_INFO_CONFIG } from '../config/contactInfo';
import { ordersApi, adminApi, fetchWithTimeout } from '../services/api';
import {
  createMeasurementsSnapshot,
  resolveGarmentMeasurementFields,
  validateGarmentMeasurements,
} from '../utils/measurementConverter';
import { normalizeGarmentMeasurementSync } from '../utils/measurementPromptSync';
import { realtimeNotificationService } from '../services/realtimeNotifications';
import { createNotificationFromOrder } from '../utils/orderStageMeta';
import { HomepageCustomizationConfig, mergeHomepageConfig } from '../data/defaultHomepageConfig';
import { ProductLibraries } from '../types/productStudio';
import { useRouter } from './RouterContext';
import {
  AdvancePaymentRulesConfig,
  DEFAULT_ADVANCE_PAYMENT_RULES,
  resolveAdvancePaymentRules,
} from '../utils/shopFabricAdvance';

export type AppLanguage = 'en' | 'bn';
export type AppRole = 'customer' | 'tailor_master';
export type WizardStep = 'customize' | 'measurements' | 'pickup_details' | 'checkout';
export type WizardEntryOrigin =
  | 'catalog'
  | 'fabric_catalog'
  | 'cart_edit'
  | 'other';

export const WIZARD_STEP_ORDER: readonly WizardStep[] = [
  'customize',
  'measurements',
  'pickup_details',
  'checkout',
] as const;

export const STEP_TO_PATH: Partial<Record<AppStep, string>> = {
  home: '/',
  catalog: '/catalog',
  fabric_catalog: '/fabric-catalog',
  customize: '/order/style',
  measurements: '/order/fit',
  pickup_details: '/order/pickup',
  checkout: '/order/review',
  order_success: '/order/confirmed',
  track_orders: '/track-orders',
};

export function resolveStepFromPath(pathname: string): AppStep | null {
  const clean = (pathname || '/').split('?')[0].split('#')[0] || '/';
  const normalized = clean.length > 1 ? clean.replace(/\/+$/, '') : clean;
  if (normalized === '/' || normalized === '/home') return 'home';
  if (normalized === '/catalog') return 'catalog';
  if (normalized === '/fabric-catalog') return 'fabric_catalog';
  if (normalized === '/order/style' || normalized === '/customize') return 'customize';
  if (normalized === '/order/fit') return 'measurements';
  if (normalized === '/order/pickup') return 'pickup_details';
  if (normalized === '/order/review') return 'checkout';
  if (normalized === '/order/confirmed') return 'order_success';
  if (normalized === '/track-orders' || normalized === '/track') return 'track_orders';
  return null;
}

function resolveEntryOrigin(pathname: string): WizardEntryOrigin {
  const clean = (pathname || '/').split('?')[0];
  if (clean === '/fabric-catalog') return 'fabric_catalog';
  if (clean === '/catalog') return 'catalog';
  return 'other';
}

export type AppStep = 
  | 'home'
  | 'catalog'
  | 'fabric_catalog'
  | 'customize'
  | 'measurements'
  | 'pickup_details'
  | 'checkout'
  | 'order_success'
  | 'track_orders'
  | 'tailor_dashboard';

interface TailorContextType {
  lang: AppLanguage;
  setLang: (lang: AppLanguage) => void;
  t: (en: string, bn: string) => string;
  role: AppRole;
  setRole: (role: AppRole) => void;
  activeStep: AppStep;
  setActiveStep: (step: AppStep) => void;
  syncActiveStepFromRoute: (step: AppStep) => void;
  maxReachedWizardStep: number;
  lastWizardStep: WizardStep;
  wizardEntryUrl: string;
  wizardEntryOrigin: WizardEntryOrigin;
  exitWizardToEntry: () => void;
  registerStepValidator: (step: WizardStep, validator: (() => boolean) | null) => void;
  validateWizardStep: (step: WizardStep) => boolean;
  homepageConfig: HomepageCustomizationConfig;
  
  // Fabric Catalog Data & Selection
  fabrics: FabricProduct[];
  garments: GarmentItem[];
  libraries: ProductLibraries;
  shopSettings: {
    shopName?: string;
    address?: string;
    addressBn?: string;
    showroomAddress?: string;
    showroomAddressBn?: string;
    hotline?: string;
    whatsappNumber?: string;
    email?: string;
    businessHoursEn?: string;
    businessHoursBn?: string;
    shopCity?: string;
    shopArea?: string;
    shopLat: number;
    shopLng: number;
    pickupServiceRadiusKm: number;
    standardDays: number;
    expressDays?: number;
    urgentDays?: number;
    expressFee: number;
    urgentFee?: number;
    standardPickupFee: number;
    measurementFee: number;
    expressMarkupPercent: number;
    freePickupMinAmount: number;
    freeDeliveryAbove?: number | null;
    localPickupFee: number;
    chattogramCityDeliveryFee: number;
    dhakaDeliveryFee?: number;
    nationwideCourierFee: number;
    alterationEnabled?: boolean;
    alterationWindowDays?: number;
    brandLogoUrl?: string;
    socialLinks?: {
      facebook?: string;
      instagram?: string;
      youtube?: string;
      tiktok?: string;
    };
    policyPages?: Record<
      string,
      { titleEn?: string; titleBn?: string; bodyEn?: string; bodyBn?: string; updatedAt?: string }
    >;
    smsTemplateConfirmation?: string;
    smsTemplateFabricPicked?: string;
    smsTemplateInStitching?: string;
    smsTemplateReadyForDelivery?: string;
    smsTemplateOutForDelivery?: string;
    smsTemplateDelivered?: string;
    smsTemplateCancelled?: string;
    smsTemplateAlterationUpdate?: string;
    freePickupZones?: FreePickupZone[];
    codAllowedDistricts?: string[];
    disabledDistricts?: string[];
    disabledThanas?: string[];
    disabledLocalZoneIds?: string[];
    disabledAreaNoticeEn?: string;
    disabledAreaNoticeBn?: string;
    shopFabricAdvanceEnabled: boolean;
    shopFabricAdvancePercent: number;
    advancePaymentRules?: AdvancePaymentRulesConfig;
    mapsQuotaEnabled?: boolean;
    mapsDailyGlobalLimit?: number;
    mapsDailyPerUserLimit?: number;
    homepageCustomization?: HomepageCustomizationConfig;
  };
  updateShopSettingsState: (newSettings: Record<string, any>) => void;
  refreshCatalog: () => Promise<void>;
  selectedShopFabric: FabricProduct | null;
  selectShopFabric: (fabric: FabricProduct | null) => void;
  startOrderWithFabric: (fabric: FabricProduct, targetGarment?: GarmentItem) => void;
  isPickingFabricForOrder: boolean;
  fabricPickerReturnStep: AppStep;
  openFabricCatalogForOrder: (returnStep?: AppStep) => void;
  attachFabricToCurrentOrder: (fabric: FabricProduct) => void;
  cancelFabricCatalogForOrder: () => void;
  editingCartItemId: string | null;
  setEditingCartItemId: (id: string | null) => void;
  loadTailoredItemForEdit: (cartItemId: string, details: any) => boolean;
  clearActiveWizardDraft: () => void;
  
  // Active Wizard draft
  activeGarment: GarmentItem | null;
  measurementMethod: MeasurementMethod;
  measurements: Record<string, number>;
  selectedSizePreset: string;
  referenceClothDetails: ReferenceClothDetails;
  selectedCustomizations: Record<string, string>;
  fabricDetails: FabricDetails;
  stitchingSpecs: StitchingSpecifications;
  pickupAddress: PickupAddress;
  deliverySameAsPickup: boolean;
  deliveryAddress: DeliveryAddress;
  deliveryUrgency: DeliveryUrgency;
  appliedPromoCode: string;
  promoDiscount: number;
  paymentMethod: PaymentMethod;
  
  // Actions for wizard
  startOrderWithGarment: (garment: GarmentItem) => void;
  setMeasurementMethod: (method: MeasurementMethod) => void;
  updateMeasurement: (fieldId: string, val: number | undefined) => void;
  applySizePreset: (presetKey: string) => void;
  updateReferenceClothDetails: (details: Partial<ReferenceClothDetails>) => void;
  updateCustomization: (groupId: string, optionId: string) => void;
  updateOptionImage: (garmentId: string, groupId: string, optionId: string, imageUrl: string | null) => Promise<void>;
  updateGarmentCustomizationGroups: (garmentId: string, customizationGroups: GarmentCustomizationGroup[]) => Promise<void>;
  addCustomizationOption: (garmentId: string, groupId: string, option: GarmentCustomizationOption) => Promise<void>;
  removeCustomizationOption: (garmentId: string, groupId: string, optionId: string) => Promise<void>;
  updateCustomizationOption: (garmentId: string, groupId: string, optionId: string, updates: Partial<GarmentCustomizationOption>) => Promise<void>;
  addCustomizationGroup: (garmentId: string, group: GarmentCustomizationGroup) => Promise<void>;
  removeCustomizationGroup: (garmentId: string, groupId: string) => Promise<void>;
  resetGarmentCustomizationsToDefault: (garmentId: string) => Promise<void>;
  updateFabricDetails: (details: Partial<FabricDetails>) => void;
  updateStitchingSpecs: (specs: Partial<StitchingSpecifications>) => void;
  updatePickupAddress: (address: Partial<PickupAddress>) => void;
  setDeliverySameAsPickup: (same: boolean) => void;
  updateDeliveryAddress: (address: Partial<DeliveryAddress>) => void;
  setDeliveryUrgency: (urgency: DeliveryUrgency) => void;
  setPaymentMethod: (pm: PaymentMethod) => void;
  applyPromo: (code: string) => Promise<{ success: boolean; message: string }>;
  removePromo: () => void;
  
  // Cost calculations
  calculatePricing: () => {
    basePrice: number;
    customizationTotal: number;
    fabricCost: number;
    liningFee: number;
    deliverySpeedFee: number;
    doorstepPickupFee: number;
    discountAmount: number;
    grandTotal: number;
    estimatedDays: number;
  };
  
  // Order submission & tracking
  orders: TailorOrder[];
  latestCreatedOrder: TailorOrder | null;
  activeTrackingId: string | null;
  setActiveTrackingId: (id: string | null) => void;
  buildOrderObject: (overrides?: Partial<TailorOrder>) => TailorOrder;
  submitOrder: (
    overrides?: Partial<TailorOrder>,
    idempotencyKey?: string,
    options?: { skipStepAdvance?: boolean }
  ) => Promise<TailorOrder>;
  updateOrderStage: (orderId: string, stage: OrderStage, noteEn?: string, noteBn?: string) => void;
  simulateOrderProgress: (orderId: string) => void;
  
  // Profiles
  savedProfiles: SavedMeasurementProfile[];
  saveCurrentAsProfile: (profileName: string, personName: string, measurementsOverride?: Record<string, number>) => void;
  loadSavedProfile: (profile: SavedMeasurementProfile) => void;
  deleteSavedProfile: (id: string) => void;
}

const TailorContext = createContext<TailorContextType | undefined>(undefined);

const LOCAL_STORAGE_ORDERS_KEY = 'digitaldorji_orders_v2';
const LOCAL_STORAGE_PROFILES_KEY = 'digitaldorji_profiles_v2';
const LOCAL_STORAGE_LANG_KEY = 'digitaldorji_lang_v2';

const DEFAULT_STITCHING_SPECS: StitchingSpecifications = {
  threadColor: 'tone_on_tone',
  threadColorLabelEn: 'Matching Tone-on-Tone',
  threadColorLabelBn: 'ম্যাচিং সুতা',
  stitchingType: 'standard_single',
  stitchingTypeLabelEn: 'Standard Single-Needle Stitching',
  stitchingTypeLabelBn: 'স্ট্যান্ডার্ড সিঙ্গেল সেলাই',
  buttonType: 'classic_resin',
  buttonTypeLabelEn: 'Classic Tailor Buttons',
  buttonTypeLabelBn: 'স্ট্যান্ডার্ড টেইলার বোতাম',
  hasMonogram: false,
  monogramText: '',
  monogramPlacement: 'left_cuff',
  monogramFont: 'classic_serif',
  monogramColor: '#1E3A8A',
  fitSilhouette: 'regular'
};

const DEFAULT_EMPTY_LIBRARIES: ProductLibraries = {
  categories: [],
  sizes: [],
  colors: [],
  design_templates: [],
  attributes: []
};

const COOKIE_LANG_KEY = 'digital_dorji_lang';

function getLangFromCookie(): AppLanguage | null {
  if (typeof document === 'undefined') return null;
  const match = document.cookie.match(new RegExp('(?:^|; )' + COOKIE_LANG_KEY + '=([^;]*)'));
  if (match && (match[1] === 'en' || match[1] === 'bn')) {
    return match[1] as AppLanguage;
  }
  return null;
}

function setLangCookie(lang: AppLanguage) {
  if (typeof document === 'undefined') return;
  document.cookie = `${COOKIE_LANG_KEY}=${lang}; path=/; max-age=31536000; SameSite=Lax`;
  document.documentElement.lang = lang;
}

export const TailorProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  // Default language is Bangla (bn) as requested with cookie persistence
  const [lang, setLangState] = useState<AppLanguage>(() => {
    try {
      const cookieLang = getLangFromCookie();
      if (cookieLang) return cookieLang;
      const saved = localStorage.getItem(LOCAL_STORAGE_LANG_KEY);
      if (saved === 'en' || saved === 'bn') {
        return saved;
      }
    } catch (e) {
      console.error(e);
    }
    return 'bn';
  });

  const setLang = useCallback((newLang: AppLanguage) => {
    setLangState(newLang);
    try {
      localStorage.setItem(LOCAL_STORAGE_LANG_KEY, newLang);
      setLangCookie(newLang);
    } catch (e) {
      console.error(e);
    }
  }, []);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.lang = lang;
    document.documentElement.classList.toggle('lang-bn', lang === 'bn');
  }, [lang]);
  const { currentPath, search, previousUrl, canGoBack, navigate, goBack, getCatalogUrl } = useRouter();
  const [role, setRole] = useState<AppRole>('customer');
  const [activeStep, setActiveStepRaw] = useState<AppStep>(() => {
    if (typeof window !== 'undefined') {
      return resolveStepFromPath(window.location.pathname) || 'home';
    }
    return 'home';
  });
  const [fabricPickerState, setFabricPickerState] = useState<{
    active: boolean;
    returnStep: AppStep;
    previousSource: 'shop_fabric' | 'customer_provided';
  }>(() => {
    if (typeof window !== 'undefined' && window.location.pathname === '/fabric-catalog') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('mode') === 'picker') {
        const ret = params.get('returnStep') as AppStep | null;
        const validRet: AppStep =
          ret && ['customize', 'measurements', 'pickup_details', 'checkout'].includes(ret)
            ? ret
            : 'pickup_details';
        return {
          active: true,
          returnStep: validRet,
          previousSource: 'customer_provided',
        };
      }
    }
    return {
      active: false,
      returnStep: 'pickup_details',
      previousSource: 'customer_provided',
    };
  });
  const [editingCartItemId, setEditingCartItemId] = useState<string | null>(null);

  // Helper to safely restore persisted draft state from sessionStorage
  const SESSION_DRAFT_KEY = 'digitaldorji_wizard_draft_v1';
  const loadDraftFromSession = () => {
    try {
      const raw = sessionStorage.getItem(SESSION_DRAFT_KEY);
      if (raw) return JSON.parse(raw);
    } catch {}
    return null;
  };

  // Read draft once on initial mount instead of JSON.parsing sessionStorage on every render
  const [initialDraft] = useState<Record<string, any> | null>(() => loadDraftFromSession());

  const [wizardEntryUrl, setWizardEntryUrl] = useState<string>(
    () =>
      typeof initialDraft?.wizardEntryUrl === 'string' && initialDraft.wizardEntryUrl.startsWith('/')
        ? initialDraft.wizardEntryUrl
        : '/catalog'
  );
  const [wizardEntryOrigin, setWizardEntryOrigin] = useState<WizardEntryOrigin>(
    () =>
      initialDraft?.wizardEntryOrigin &&
      ['catalog', 'fabric_catalog', 'cart_edit', 'other'].includes(
        initialDraft.wizardEntryOrigin
      )
        ? initialDraft.wizardEntryOrigin
        : 'catalog'
  );

  const [maxReachedWizardStep, setMaxReachedWizardStep] = useState<number>(() =>
    typeof initialDraft?.maxReachedWizardStep === 'number' && initialDraft.maxReachedWizardStep >= 0
      ? Math.min(WIZARD_STEP_ORDER.length - 1, initialDraft.maxReachedWizardStep)
      : 0
  );
  const [lastWizardStep, setLastWizardStep] = useState<WizardStep>(() =>
    initialDraft?.lastWizardStep && WIZARD_STEP_ORDER.includes(initialDraft.lastWizardStep)
      ? initialDraft.lastWizardStep
      : 'measurements'
  );

  // Keep mid-order fabric picker state synced with URL changes (including Browser Back/Forward)
  useEffect(() => {
    if (currentPath === '/fabric-catalog') {
      const params = new URLSearchParams(search);
      if (params.get('mode') === 'picker') {
        const ret = params.get('returnStep') as AppStep | null;
        const validRet: AppStep =
          ret && ['customize', 'measurements', 'pickup_details', 'checkout'].includes(ret)
            ? ret
            : 'pickup_details';
        setFabricPickerState((prev) =>
          prev.active && prev.returnStep === validRet
            ? prev
            : { ...prev, active: true, returnStep: validRet }
        );
      } else {
        setFabricPickerState((prev) => (prev.active ? { ...prev, active: false } : prev));
      }
    } else {
      setFabricPickerState((prev) => (prev.active ? { ...prev, active: false } : prev));
    }
  }, [currentPath, search]);

  const recordWizardProgress = useCallback((step: AppStep) => {
    const wizardIdx = WIZARD_STEP_ORDER.indexOf(step as WizardStep);
    if (wizardIdx >= 0) {
      setLastWizardStep(step as WizardStep);
      setMaxReachedWizardStep((prev) => (wizardIdx > prev ? wizardIdx : prev));
    }
  }, []);

  const syncActiveStepFromRoute = useCallback(
    (step: AppStep) => {
      setActiveStepRaw(step);
      recordWizardProgress(step);
      if (step !== 'fabric_catalog') {
        setFabricPickerState((prev) => (prev.active ? { ...prev, active: false } : prev));
      }
    },
    [recordWizardProgress]
  );

  const setActiveStep = useCallback(
    (step: AppStep) => {
      setActiveStepRaw(step);
      recordWizardProgress(step);
      if (step !== 'fabric_catalog') {
        setFabricPickerState((prev) => (prev.active ? { ...prev, active: false } : prev));
      }

      if (step === 'catalog') {
        navigate(getCatalogUrl('/catalog'));
      } else if (step === 'fabric_catalog') {
        navigate(getCatalogUrl('/fabric-catalog'));
      } else {
        const mappedPath = STEP_TO_PATH[step];
        if (mappedPath) {
          navigate(mappedPath);
        }
      }
    },
    [recordWizardProgress, navigate, getCatalogUrl]
  );

  const stepValidatorsRef = useRef<Partial<Record<WizardStep, () => boolean>>>({});

  const registerStepValidator = useCallback(
    (step: WizardStep, validator: (() => boolean) | null) => {
      if (validator) {
        stepValidatorsRef.current[step] = validator;
      } else {
        delete stepValidatorsRef.current[step];
      }
    },
    []
  );

  const validateWizardStep = useCallback((step: WizardStep): boolean => {
    const fn = stepValidatorsRef.current[step];
    return fn ? fn() : true;
  }, []);

  const exitWizardToEntry = useCallback(() => {
    const targetUrl = wizardEntryUrl || getCatalogUrl('/catalog');
    if (canGoBack && previousUrl === targetUrl) {
      goBack(targetUrl);
    } else {
      navigate(targetUrl);
    }
  }, [wizardEntryUrl, getCatalogUrl, canGoBack, previousUrl, goBack, navigate]);
  
  // Fabrics data & active selection (Dynamically synchronized with the database)
  const [fabrics, setFabrics] = useState<FabricProduct[]>(DIGITAL_FABRICS_DATA);
  // Helper to hydrate garment catalog (server-persisted customizationGroups & measurementSchema always take precedence)
  const applyCustomOptionImages = (garmentList: GarmentItem[]): GarmentItem[] => {
    try {
      const raw = localStorage.getItem('dorji_custom_option_images');
      const cache = raw ? JSON.parse(raw) : {};

      return garmentList.map(rawG => {
        const g = normalizeGarmentMeasurementSync(rawG);
        const baseGroups = g.customizationGroups || [];
        return {
          ...g,
          customizationGroups: baseGroups.map((grp: GarmentCustomizationGroup) => ({
            ...grp,
            options: (grp.options || []).map((opt: GarmentCustomizationOption) => {
              const customImg = opt.image || cache[`${g.id}_${opt.id}`] || cache[opt.id];
              return customImg ? { ...opt, image: customImg } : opt;
            })
          }))
        };
      });
    } catch {
      return garmentList.map(g => normalizeGarmentMeasurementSync(g));
    }
  };

  const [garments, setGarments] = useState<GarmentItem[]>(() => applyCustomOptionImages(GARMENTS_DATA));
  const [libraries, setLibraries] = useState<ProductLibraries>(DEFAULT_EMPTY_LIBRARIES);
  const [selectedShopFabric, setSelectedShopFabric] = useState<FabricProduct | null>(
    () => initialDraft?.selectedShopFabric ?? null
  );

  // Catalog & Active item
  const [activeGarment, setActiveGarment] = useState<GarmentItem | null>(
    () => initialDraft?.activeGarment ?? null
  );

  const [shopSettings, setShopSettings] = useState<{
    shopName?: string;
    address?: string;
    addressBn?: string;
    showroomAddress?: string;
    showroomAddressBn?: string;
    hotline?: string;
    whatsappNumber?: string;
    email?: string;
    businessHoursEn?: string;
    businessHoursBn?: string;
    shopCity?: string;
    shopArea?: string;
    shopLat: number;
    shopLng: number;
    pickupServiceRadiusKm: number;
    standardDays: number;
    expressDays?: number;
    urgentDays?: number;
    expressFee: number;
    urgentFee?: number;
    standardPickupFee: number;
    measurementFee: number;
    expressMarkupPercent: number;
    freePickupMinAmount: number;
    freeDeliveryAbove?: number | null;
    localPickupFee: number;
    chattogramCityDeliveryFee: number;
    dhakaDeliveryFee?: number;
    nationwideCourierFee: number;
    alterationEnabled?: boolean;
    alterationWindowDays?: number;
    brandLogoUrl?: string;
    socialLinks?: {
      facebook?: string;
      instagram?: string;
      youtube?: string;
      tiktok?: string;
    };
    policyPages?: Record<
      string,
      { titleEn?: string; titleBn?: string; bodyEn?: string; bodyBn?: string; updatedAt?: string }
    >;
    smsTemplateConfirmation?: string;
    smsTemplateFabricPicked?: string;
    smsTemplateInStitching?: string;
    smsTemplateReadyForDelivery?: string;
    smsTemplateOutForDelivery?: string;
    smsTemplateDelivered?: string;
    smsTemplateCancelled?: string;
    smsTemplateAlterationUpdate?: string;
    freePickupZones?: FreePickupZone[];
    codAllowedDistricts?: string[];
    disabledDistricts?: string[];
    disabledThanas?: string[];
    disabledLocalZoneIds?: string[];
    disabledAreaNoticeEn?: string;
    disabledAreaNoticeBn?: string;
    shopFabricAdvanceEnabled: boolean;
    shopFabricAdvancePercent: number;
    advancePaymentRules?: AdvancePaymentRulesConfig;
    mapsQuotaEnabled?: boolean;
    mapsDailyGlobalLimit?: number;
    mapsDailyPerUserLimit?: number;
    homepageCustomization?: HomepageCustomizationConfig;
  }>({
    shopName: CONTACT_INFO_CONFIG.shopName,
    address: CONTACT_INFO_CONFIG.workshopAddressEn,
    addressBn: CONTACT_INFO_CONFIG.workshopAddressBn,
    showroomAddress: CONTACT_INFO_CONFIG.showroomAddressEn,
    showroomAddressBn: CONTACT_INFO_CONFIG.showroomAddressBn,
    hotline: CONTACT_INFO_CONFIG.phone,
    whatsappNumber: CONTACT_INFO_CONFIG.whatsapp,
    email: CONTACT_INFO_CONFIG.email,
    businessHoursEn: CONTACT_INFO_CONFIG.businessHoursEn,
    businessHoursBn: CONTACT_INFO_CONFIG.businessHoursBn,
    shopCity: CONTACT_INFO_CONFIG.hubCity,
    shopArea: CONTACT_INFO_CONFIG.hubArea,
    shopLat: CONTACT_INFO_CONFIG.hubLat,
    shopLng: CONTACT_INFO_CONFIG.hubLng,
    pickupServiceRadiusKm: 3.0,
    standardDays: 4,
    expressDays: 2,
    urgentDays: 1,
    expressFee: 250,
    urgentFee: 500,
    standardPickupFee: DELIVERY_FEE_CONFIG.chattogramLocalFee,
    measurementFee: 150,
    expressMarkupPercent: 30,
    freePickupMinAmount: DELIVERY_FEE_CONFIG.freeDeliveryAbove ?? 0,
    freeDeliveryAbove: DELIVERY_FEE_CONFIG.freeDeliveryAbove,
    localPickupFee: DELIVERY_FEE_CONFIG.tailoringPickupFee,
    chattogramCityDeliveryFee: DELIVERY_FEE_CONFIG.chattogramLocalFee,
    dhakaDeliveryFee: DELIVERY_FEE_CONFIG.dhakaFee,
    nationwideCourierFee: DELIVERY_FEE_CONFIG.outsideDhakaChattogramFee,
    alterationEnabled: true,
    alterationWindowDays: 7,
    brandLogoUrl: '',
    socialLinks: { facebook: '', instagram: '', youtube: '', tiktok: '' },
    policyPages: {},
    freePickupZones: DEFAULT_FREE_PICKUP_ZONES,
    disabledDistricts: [],
    disabledThanas: [],
    disabledLocalZoneIds: [],
    disabledAreaNoticeEn: '',
    disabledAreaNoticeBn: '',
    shopFabricAdvanceEnabled: true,
    shopFabricAdvancePercent: 50,
    advancePaymentRules: {
      shopFabric: { ...DEFAULT_ADVANCE_PAYMENT_RULES.shopFabric },
      clothes: { ...DEFAULT_ADVANCE_PAYMENT_RULES.clothes },
      accessories: { ...DEFAULT_ADVANCE_PAYMENT_RULES.accessories },
    },
    mapsQuotaEnabled: true,
    mapsDailyGlobalLimit: 300,
    mapsDailyPerUserLimit: 7,
  });

  const homepageConfig = useMemo<HomepageCustomizationConfig>(
    () => mergeHomepageConfig(shopSettings?.homepageCustomization),
    [shopSettings?.homepageCustomization]
  );

  const updateShopSettingsState = (newSettings: Record<string, any>) => {
    setShopSettings(prev => ({
      ...prev,
      ...newSettings,
      shopLat: typeof newSettings.shopLat === 'number' ? newSettings.shopLat : prev.shopLat,
      shopLng: typeof newSettings.shopLng === 'number' ? newSettings.shopLng : prev.shopLng,
      pickupServiceRadiusKm: typeof newSettings.pickupServiceRadiusKm === 'number' ? newSettings.pickupServiceRadiusKm : prev.pickupServiceRadiusKm,
      standardDays: typeof newSettings.standardDays === 'number' ? newSettings.standardDays : prev.standardDays,
      expressDays: typeof newSettings.expressDays === 'number' ? newSettings.expressDays : prev.expressDays,
      urgentDays: typeof newSettings.urgentDays === 'number' ? newSettings.urgentDays : prev.urgentDays,
      expressFee: typeof newSettings.expressFee === 'number' ? newSettings.expressFee : prev.expressFee,
      urgentFee: typeof newSettings.urgentFee === 'number' ? newSettings.urgentFee : prev.urgentFee,
      standardPickupFee: typeof newSettings.standardPickupFee === 'number' ? newSettings.standardPickupFee : prev.standardPickupFee,
      measurementFee: typeof newSettings.measurementFee === 'number' ? newSettings.measurementFee : prev.measurementFee,
      expressMarkupPercent: typeof newSettings.expressMarkupPercent === 'number' ? newSettings.expressMarkupPercent : prev.expressMarkupPercent,
      freePickupMinAmount: typeof newSettings.freePickupMinAmount === 'number' ? newSettings.freePickupMinAmount : prev.freePickupMinAmount,
      freeDeliveryAbove: newSettings.freeDeliveryAbove === null || typeof newSettings.freeDeliveryAbove === 'number' ? newSettings.freeDeliveryAbove : prev.freeDeliveryAbove,
      localPickupFee: typeof newSettings.localPickupFee === 'number' ? newSettings.localPickupFee : prev.localPickupFee,
      chattogramCityDeliveryFee: typeof newSettings.chattogramCityDeliveryFee === 'number' ? newSettings.chattogramCityDeliveryFee : prev.chattogramCityDeliveryFee,
      dhakaDeliveryFee: typeof newSettings.dhakaDeliveryFee === 'number' ? newSettings.dhakaDeliveryFee : prev.dhakaDeliveryFee,
      nationwideCourierFee: typeof newSettings.nationwideCourierFee === 'number' ? newSettings.nationwideCourierFee : prev.nationwideCourierFee,
      alterationEnabled: typeof newSettings.alterationEnabled === 'boolean' ? newSettings.alterationEnabled : prev.alterationEnabled,
      alterationWindowDays: typeof newSettings.alterationWindowDays === 'number' ? newSettings.alterationWindowDays : prev.alterationWindowDays,
      brandLogoUrl: typeof newSettings.brandLogoUrl === 'string' ? newSettings.brandLogoUrl : prev.brandLogoUrl,
      socialLinks: newSettings.socialLinks && typeof newSettings.socialLinks === 'object' ? newSettings.socialLinks : prev.socialLinks,
      policyPages: newSettings.policyPages && typeof newSettings.policyPages === 'object' ? newSettings.policyPages : prev.policyPages,
      freePickupZones: Array.isArray(newSettings.freePickupZones) ? newSettings.freePickupZones : prev.freePickupZones,
      codAllowedDistricts: Array.isArray(newSettings.codAllowedDistricts) ? newSettings.codAllowedDistricts : prev.codAllowedDistricts,
      disabledDistricts: Array.isArray(newSettings.disabledDistricts) ? newSettings.disabledDistricts : prev.disabledDistricts,
      disabledThanas: Array.isArray(newSettings.disabledThanas) ? newSettings.disabledThanas : prev.disabledThanas,
      disabledLocalZoneIds: Array.isArray(newSettings.disabledLocalZoneIds) ? newSettings.disabledLocalZoneIds : prev.disabledLocalZoneIds,
      disabledAreaNoticeEn: typeof newSettings.disabledAreaNoticeEn === 'string' ? newSettings.disabledAreaNoticeEn : prev.disabledAreaNoticeEn,
      disabledAreaNoticeBn: typeof newSettings.disabledAreaNoticeBn === 'string' ? newSettings.disabledAreaNoticeBn : prev.disabledAreaNoticeBn,
      shopFabricAdvanceEnabled: typeof newSettings.shopFabricAdvanceEnabled === 'boolean' ? newSettings.shopFabricAdvanceEnabled : prev.shopFabricAdvanceEnabled,
      shopFabricAdvancePercent: typeof newSettings.shopFabricAdvancePercent === 'number' ? newSettings.shopFabricAdvancePercent : prev.shopFabricAdvancePercent,
      advancePaymentRules: newSettings.advancePaymentRules
        ? resolveAdvancePaymentRules({ ...prev, ...newSettings })
        : prev.advancePaymentRules,
      mapsQuotaEnabled: typeof newSettings.mapsQuotaEnabled === 'boolean' ? newSettings.mapsQuotaEnabled : prev.mapsQuotaEnabled,
      mapsDailyGlobalLimit: typeof newSettings.mapsDailyGlobalLimit === 'number' ? newSettings.mapsDailyGlobalLimit : prev.mapsDailyGlobalLimit,
      mapsDailyPerUserLimit: typeof newSettings.mapsDailyPerUserLimit === 'number' ? newSettings.mapsDailyPerUserLimit : prev.mapsDailyPerUserLimit,
    }));
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem('digitaldorji_settings_sync_v1', String(Date.now()));
      }
    } catch {
      // ignore storage errors
    }
  };

  const lastCatalogFetchRef = useRef<number>(0);
  const inFlightRefreshRef = useRef<Promise<void> | null>(null);

  // Unified dynamic database fetch (callable immediately after Product Studio saves)
  const refreshCatalog = useCallback(async () => {
    if (inFlightRefreshRef.current) {
      return inFlightRefreshRef.current;
    }
    const run = (async () => {
      try {
        const [gRes, fRes, sRes, lRes] = await Promise.all([
          fetchWithTimeout('/api/catalog/garments', { timeoutMs: 12000 }),
          fetchWithTimeout('/api/catalog/fabrics', { timeoutMs: 12000 }),
          fetchWithTimeout('/api/catalog/settings', { cache: 'no-cache', timeoutMs: 12000 }),
          fetchWithTimeout('/api/catalog/libraries', { timeoutMs: 12000 })
        ]);
        if (gRes.ok) {
          const gData = await gRes.json();
          if (Array.isArray(gData.garments)) {
            const enriched = applyCustomOptionImages(gData.garments);
            setGarments(enriched);
            setActiveGarment(prev => {
              if (prev) {
                const refreshed = enriched.find((x: any) => x.id === prev.id);
                return refreshed || prev;
              }
              return null;
            });
          }
        }
        if (fRes.ok) {
          const fData = await fRes.json();
          if (Array.isArray(fData.fabrics)) {
            setFabrics(fData.fabrics);
          }
        }
        if (sRes.ok) {
          const sData = await sRes.json();
          if (sData.settings) {
            setShopSettings(prev => ({
              ...prev,
              ...sData.settings,
              shopLat: typeof sData.settings.shopLat === 'number' ? sData.settings.shopLat : prev.shopLat,
              shopLng: typeof sData.settings.shopLng === 'number' ? sData.settings.shopLng : prev.shopLng,
              pickupServiceRadiusKm: typeof sData.settings.pickupServiceRadiusKm === 'number' ? sData.settings.pickupServiceRadiusKm : prev.pickupServiceRadiusKm,
              standardDays: typeof sData.settings.standardDays === 'number' ? sData.settings.standardDays : prev.standardDays,
              expressDays: typeof sData.settings.expressDays === 'number' ? sData.settings.expressDays : prev.expressDays,
              urgentDays: typeof sData.settings.urgentDays === 'number' ? sData.settings.urgentDays : prev.urgentDays,
              expressFee: typeof sData.settings.expressFee === 'number' ? sData.settings.expressFee : prev.expressFee,
              urgentFee: typeof sData.settings.urgentFee === 'number' ? sData.settings.urgentFee : prev.urgentFee,
              standardPickupFee: typeof sData.settings.standardPickupFee === 'number' ? sData.settings.standardPickupFee : prev.standardPickupFee,
              measurementFee: typeof sData.settings.measurementFee === 'number' ? sData.settings.measurementFee : prev.measurementFee,
              expressMarkupPercent: typeof sData.settings.expressMarkupPercent === 'number' ? sData.settings.expressMarkupPercent : prev.expressMarkupPercent,
              freePickupMinAmount: typeof sData.settings.freePickupMinAmount === 'number' ? sData.settings.freePickupMinAmount : prev.freePickupMinAmount,
              freeDeliveryAbove: sData.settings.freeDeliveryAbove === null || typeof sData.settings.freeDeliveryAbove === 'number' ? sData.settings.freeDeliveryAbove : prev.freeDeliveryAbove,
              localPickupFee: typeof sData.settings.localPickupFee === 'number' ? sData.settings.localPickupFee : prev.localPickupFee,
              chattogramCityDeliveryFee: typeof sData.settings.chattogramCityDeliveryFee === 'number' ? sData.settings.chattogramCityDeliveryFee : prev.chattogramCityDeliveryFee,
              dhakaDeliveryFee: typeof sData.settings.dhakaDeliveryFee === 'number' ? sData.settings.dhakaDeliveryFee : prev.dhakaDeliveryFee,
              nationwideCourierFee: typeof sData.settings.nationwideCourierFee === 'number' ? sData.settings.nationwideCourierFee : prev.nationwideCourierFee,
              alterationEnabled: typeof sData.settings.alterationEnabled === 'boolean' ? sData.settings.alterationEnabled : prev.alterationEnabled,
              alterationWindowDays: typeof sData.settings.alterationWindowDays === 'number' ? sData.settings.alterationWindowDays : prev.alterationWindowDays,
              brandLogoUrl: typeof sData.settings.brandLogoUrl === 'string' ? sData.settings.brandLogoUrl : prev.brandLogoUrl,
              socialLinks: sData.settings.socialLinks && typeof sData.settings.socialLinks === 'object' ? sData.settings.socialLinks : prev.socialLinks,
              policyPages: sData.settings.policyPages && typeof sData.settings.policyPages === 'object' ? sData.settings.policyPages : prev.policyPages,
              freePickupZones: Array.isArray(sData.settings.freePickupZones) ? sData.settings.freePickupZones : prev.freePickupZones,
              codAllowedDistricts: Array.isArray(sData.settings.codAllowedDistricts) ? sData.settings.codAllowedDistricts : prev.codAllowedDistricts,
              disabledDistricts: Array.isArray(sData.settings.disabledDistricts) ? sData.settings.disabledDistricts : prev.disabledDistricts,
              disabledThanas: Array.isArray(sData.settings.disabledThanas) ? sData.settings.disabledThanas : prev.disabledThanas,
              disabledLocalZoneIds: Array.isArray(sData.settings.disabledLocalZoneIds) ? sData.settings.disabledLocalZoneIds : prev.disabledLocalZoneIds,
              disabledAreaNoticeEn: typeof sData.settings.disabledAreaNoticeEn === 'string' ? sData.settings.disabledAreaNoticeEn : prev.disabledAreaNoticeEn,
              disabledAreaNoticeBn: typeof sData.settings.disabledAreaNoticeBn === 'string' ? sData.settings.disabledAreaNoticeBn : prev.disabledAreaNoticeBn,
              shopFabricAdvanceEnabled: typeof sData.settings.shopFabricAdvanceEnabled === 'boolean' ? sData.settings.shopFabricAdvanceEnabled : prev.shopFabricAdvanceEnabled,
              shopFabricAdvancePercent: typeof sData.settings.shopFabricAdvancePercent === 'number' ? sData.settings.shopFabricAdvancePercent : prev.shopFabricAdvancePercent,
              advancePaymentRules: resolveAdvancePaymentRules({ ...prev, ...sData.settings }),
              mapsQuotaEnabled: typeof sData.settings.mapsQuotaEnabled === 'boolean' ? sData.settings.mapsQuotaEnabled : prev.mapsQuotaEnabled,
              mapsDailyGlobalLimit: typeof sData.settings.mapsDailyGlobalLimit === 'number' ? sData.settings.mapsDailyGlobalLimit : prev.mapsDailyGlobalLimit,
              mapsDailyPerUserLimit: typeof sData.settings.mapsDailyPerUserLimit === 'number' ? sData.settings.mapsDailyPerUserLimit : prev.mapsDailyPerUserLimit,
            }));
          }
        }
        if (lRes.ok) {
          const lData = await lRes.json();
          if (lData.libraries) {
            setLibraries({
              categories: Array.isArray(lData.libraries.categories) ? lData.libraries.categories : [],
              sizes: Array.isArray(lData.libraries.sizes) ? lData.libraries.sizes : [],
              colors: Array.isArray(lData.libraries.colors) ? lData.libraries.colors : [],
              design_templates: Array.isArray(lData.libraries.design_templates) ? lData.libraries.design_templates : [],
              attributes: Array.isArray(lData.libraries.attributes) ? lData.libraries.attributes : []
            });
          }
        }
        lastCatalogFetchRef.current = Date.now();
      } catch (err) {
        console.warn('Database offline or fallback triggered. Standard local catalogs in use:', err);
      } finally {
        inFlightRefreshRef.current = null;
      }
    })();

    inFlightRefreshRef.current = run;
    return run;
  }, []);

  // Fetch once on initial mount instead of re-fetching all 4 endpoints on every activeStep navigation
  useEffect(() => {
    refreshCatalog();
  }, [refreshCatalog]);

  // Immediately refresh settings if updated in another open browser tab (e.g. Admin Control)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onStorage = (e: StorageEvent) => {
      if (e.key === 'digitaldorji_settings_sync_v1') {
        refreshCatalog();
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [refreshCatalog]);

  // Refresh in background only if catalog data is older than 60s when entering catalog views
  useEffect(() => {
    if (
      (activeStep === 'catalog' || activeStep === 'fabric_catalog') &&
      lastCatalogFetchRef.current > 0 &&
      Date.now() - lastCatalogFetchRef.current > 60_000
    ) {
      refreshCatalog();
    }
  }, [activeStep, refreshCatalog]);
  const [measurementMethod, setMeasurementMethodState] = useState<MeasurementMethod>(() => {
    const saved = initialDraft?.measurementMethod as string | undefined;
    if (!saved || saved === 'use_my_clothes') return 'custom_manual';
    return saved as MeasurementMethod;
  });
  const setMeasurementMethod = useCallback((method: MeasurementMethod) => {
    setMeasurementMethodState(prev => {
      if (prev !== method && (prev === 'reference_sample' || method === 'reference_sample')) {
        setMaxReachedWizardStep(maxPrev => Math.min(maxPrev, 2));
      }
      return method;
    });
  }, []);
  const [measurements, setMeasurements] = useState<Record<string, number>>(
    () => initialDraft?.measurements ?? {}
  );
  const [selectedSizePreset, setSelectedSizePreset] = useState<string>(
    () => initialDraft?.selectedSizePreset ?? 'M (38")'
  );
  const [referenceClothDetails, setReferenceClothDetails] = useState<ReferenceClothDetails>(
    () => initialDraft?.referenceClothDetails ?? {
      itemType: 'Sample Reference Clothing',
      description: '',
      pickupMode: 'runner_pickup',
      pickupAddressNote: '',
      adjustmentNotes: '',
      fitPreference: 'exact_sample',
      samplePhotoUrl: '',
      tagNumber: `REF-${Math.floor(1000 + Math.random() * 9000)}`,
      useAsDefaultDelivery: true,
      samplePickupAddress: {
        fullName: '',
        phone: '',
        division: 'Chattogram',
        district: 'chattogram',
        thana: '',
        area: '',
        streetAddress: '',
        apartmentFloor: '',
        pickupDate: new Date(Date.now() + 86400000).toISOString().split('T')[0],
        pickupSlot: 'morning',
      }
    }
  );

  const updateReferenceClothDetails = (details: Partial<ReferenceClothDetails>) => {
    setReferenceClothDetails(prev => ({ ...prev, ...details }));
  };
  const [selectedCustomizations, setSelectedCustomizations] = useState<Record<string, string>>(
    () => initialDraft?.selectedCustomizations ?? {}
  );
  const [stitchingSpecs, setStitchingSpecs] = useState<StitchingSpecifications>(
    () => initialDraft?.stitchingSpecs ?? DEFAULT_STITCHING_SPECS
  );
  
  // Fabric details: default to customer-provided own fabric (0 fabric cost until shop fabric is chosen)
  const [fabricDetails, setFabricDetails] = useState<FabricDetails>(
    () => initialDraft?.fabricDetails ?? {
      fabricSource: 'customer_provided',
      hasFabricAtHome: true,
      fabricType: 'Cotton / Linen',
      colorName: 'As Provided',
      lengthGaz: 2.5,
      needLiningAstra: false,
      specialInstructions: '',
      selectedShopFabricId: undefined,
      selectedShopFabric: undefined,
      fabricCost: 0
    }
  );

  const toDeliveryAddress = (src: PickupAddress): DeliveryAddress => ({
    fullName: src.fullName || '',
    phone: src.phone || '',
    division: src.division || 'Chattogram',
    district: src.district || 'chattogram',
    thana: src.thana || '',
    area: src.area || '',
    streetAddress: src.streetAddress || '',
    apartmentFloor: src.apartmentFloor || '',
    landmark: src.landmark || '',
    oxygenZoneId: src.oxygenZoneId,
    freePickupZoneId: src.freePickupZoneId,
    customerLat: src.customerLat,
    customerLng: src.customerLng,
    distanceFromShopKm: src.distanceFromShopKm,
    formattedAddress: src.formattedAddress,
    routeSummary: src.routeSummary,
  });

  // Pickup Address in Bangladesh with division, district, thana (fresh orders require explicit map pin)
  const [pickupAddress, setPickupAddress] = useState<PickupAddress>(
    () => initialDraft?.pickupAddress ?? {
      fullName: '',
      phone: '',
      division: 'Chattogram',
      district: 'chattogram',
      thana: '',
      area: '',
      streetAddress: '',
      apartmentFloor: '',
      landmark: '',
      pickupDate: new Date(Date.now() + 86400000).toISOString().split('T')[0], // Tomorrow
      pickupSlot: 'morning',
      oxygenZoneId: undefined,
      customerLat: undefined,
      customerLng: undefined,
      distanceFromShopKm: undefined
    }
  );

  // Own-fabric in-radius delivery defaults to the same pickup address (FREE ৳0 without requiring any tick).
  const [deliverySameAsPickup, setDeliverySameAsPickupState] = useState<boolean>(
    () => {
      if (typeof initialDraft?.deliverySameAsPickup === 'boolean') {
        return initialDraft.deliverySameAsPickup;
      }
      const initialSource = initialDraft?.fabricDetails?.fabricSource ?? 'customer_provided';
      if (initialSource === 'customer_provided') {
        return true;
      }
      return initialDraft?.referenceClothDetails?.useAsDefaultDelivery !== false;
    }
  );
  const deliverySameAsPickupRef = useRef<boolean>(deliverySameAsPickup);
  deliverySameAsPickupRef.current = deliverySameAsPickup;

  const [deliveryAddress, setDeliveryAddress] = useState<DeliveryAddress>(() => {
    if (initialDraft?.deliveryAddress) {
      return initialDraft.deliveryAddress;
    }
    const base = initialDraft?.pickupAddress ?? {
      fullName: '',
      phone: '',
      division: 'Chattogram',
      district: 'chattogram',
      thana: '',
      area: '',
      streetAddress: '',
      apartmentFloor: '',
      landmark: '',
      pickupDate: new Date(Date.now() + 86400000).toISOString().split('T')[0],
      pickupSlot: 'morning' as const,
      oxygenZoneId: undefined,
      customerLat: undefined,
      customerLng: undefined,
      distanceFromShopKm: undefined,
    };
    return toDeliveryAddress(base);
  });

  const [deliveryUrgency, setDeliveryUrgency] = useState<DeliveryUrgency>(
    () => initialDraft?.deliveryUrgency ?? 'standard'
  );
  const [appliedPromoCode, setAppliedPromoCode] = useState<string>('');
  const [promoDiscount, setPromoDiscount] = useState<number>(0);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(
    () => initialDraft?.paymentMethod ?? 'cod'
  );

  // Debounce wizard draft serialization in sessionStorage so typing/sliders stay 60fps
  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        sessionStorage.setItem(
          SESSION_DRAFT_KEY,
          JSON.stringify({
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
            maxReachedWizardStep,
            lastWizardStep,
            wizardEntryUrl,
            wizardEntryOrigin
          })
        );
      } catch {}
    }, 250);
    return () => clearTimeout(timer);
  }, [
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
    maxReachedWizardStep,
    lastWizardStep,
    wizardEntryUrl,
    wizardEntryOrigin
  ]);

  // Persist wizard address/district/pin into shared checkout storage so Cart & Checkout inherit edits seamlessly
  useEffect(() => {
    const activeAddr = deliverySameAsPickup ? pickupAddress : deliveryAddress;
    const hasMeaningfulAddress = Boolean(
      activeAddr?.streetAddress?.trim() ||
        activeAddr?.thana?.trim() ||
        activeAddr?.area?.trim() ||
        activeAddr?.oxygenZoneId ||
        (typeof activeAddr?.customerLat === 'number' && typeof activeAddr?.customerLng === 'number')
    );
    if (!hasMeaningfulAddress) return;
    setStoredCheckoutLocation({
      district: activeAddr.district || 'Chattogram',
      thana: activeAddr.thana || '',
      area: activeAddr.area || '',
      streetAddress: activeAddr.streetAddress || '',
      oxygenZoneId: activeAddr.oxygenZoneId || activeAddr.freePickupZoneId || '',
      customerLat: typeof activeAddr.customerLat === 'number' ? activeAddr.customerLat : null,
      customerLng: typeof activeAddr.customerLng === 'number' ? activeAddr.customerLng : null,
      locationSource: 'wizard',
    });
  }, [pickupAddress, deliveryAddress, deliverySameAsPickup]);
  
  // Orders & Saved Profiles
  // Privacy & Demo Isolation: Fresh guest sessions start with clean state (no prefilled profiles or orders)
  const [orders, setOrders] = useState<TailorOrder[]>(() => {
    try {
      const saved = localStorage.getItem(LOCAL_STORAGE_ORDERS_KEY);
      if (saved) {
        return JSON.parse(saved);
      }
    } catch (e) {
      console.error(e);
    }
    return [];
  });

  const [latestCreatedOrder, setLatestCreatedOrder] = useState<TailorOrder | null>(null);
  const [activeTrackingId, setActiveTrackingId] = useState<string | null>(null);

  const [savedProfiles, setSavedProfiles] = useState<SavedMeasurementProfile[]>(() => {
    try {
      const saved = localStorage.getItem(LOCAL_STORAGE_PROFILES_KEY);
      if (saved) {
        return JSON.parse(saved);
      }
    } catch (e) {
      console.error(e);
    }
    return [];
  });

  // Sync with local storage
  useEffect(() => {
    try {
      localStorage.setItem(LOCAL_STORAGE_ORDERS_KEY, JSON.stringify(orders));
    } catch (e) {
      console.error(e);
    }
  }, [orders]);

  useEffect(() => {
    try {
      localStorage.setItem(LOCAL_STORAGE_PROFILES_KEY, JSON.stringify(savedProfiles));
    } catch (e) {
      console.error(e);
    }
  }, [savedProfiles]);

  // Helper for multi-language translation
  const t = useCallback((en: string, bn: string): string => {
    return lang === 'bn' ? bn : en;
  }, [lang]);

  const selectShopFabric = (fabric: FabricProduct | null) => {
    setSelectedShopFabric(fabric);
    if (fabric) {
      setFabricDetails(prev => ({
        ...prev,
        fabricSource: 'shop_fabric',
        selectedShopFabricId: fabric.id,
        selectedShopFabric: fabric,
        fabricType: fabric.nameEn,
        colorName: fabric.colorName,
        fabricCost: activeGarment ? activeGarment.recommendedFabricGaz * fabric.pricePerGaz : fabric.pricePerGaz * 2.5
      }));
    } else {
      setFabricDetails(prev => ({
        ...prev,
        fabricSource: 'shop_fabric',
        selectedShopFabricId: undefined,
        selectedShopFabric: undefined,
        fabricCost: 0
      }));
    }
  };

  const startOrderWithFabric = (fabric: FabricProduct, targetGarment?: GarmentItem) => {
    const garmentPool = garments.length > 0 ? garments : GARMENTS_DATA;
    const rawGarment = targetGarment || (
      fabric.suitableGarmentIds.length > 0
        ? garmentPool.find(g => g.id === fabric.suitableGarmentIds[0]) || garmentPool[0]
        : garmentPool[0]
    );
    const enriched = applyCustomOptionImages([rawGarment])[0] || rawGarment;

    setActiveGarment(enriched);
    setSelectedShopFabric(fabric);

    // Init customizations
    const initialCustoms: Record<string, string> = {};
    enriched.customizationGroups.forEach(g => {
      initialCustoms[g.id] = g.defaultOptionId;
    });
    setSelectedCustomizations(initialCustoms);
    setStitchingSpecs(DEFAULT_STITCHING_SPECS);

    // Init measurements based on first preset or default values
    const firstPresetKey = Object.keys(enriched.sizePresets || {})[0];
    if (firstPresetKey && enriched.sizePresets[firstPresetKey]) {
      setSelectedSizePreset(firstPresetKey);
      setMeasurements({ ...enriched.sizePresets[firstPresetKey] });
    } else {
      const defaultMeas: Record<string, number> = {};
      const activeFields = Array.isArray(enriched.measurement_schema?.fields)
        ? enriched.measurement_schema.fields
        : enriched.measurementFields || [];
      activeFields.forEach((f: any) => {
        const key = f.key || f.id;
        if (key) defaultMeas[key] = f.default ?? f.defaultInch ?? 18;
      });
      setMeasurements(defaultMeas);
    }

    const opacityLower = (fabric.opacity || '').toLowerCase();
    const matchedOpacityAttr = (libraries.attributes || []).find(
      (a) =>
        a.group === 'fabric_opacity' &&
        (a.key.toLowerCase() === opacityLower || a.name_en.toLowerCase() === opacityLower)
    );
    const needLiningAstra = matchedOpacityAttr
      ? Boolean(matchedOpacityAttr.recommends_lining)
      : opacityLower.includes('lining recommended') || opacityLower === 'sheer';

    setFabricDetails({
      fabricSource: 'shop_fabric',
      hasFabricAtHome: false,
      fabricType: fabric.nameEn,
      colorName: fabric.colorName,
      lengthGaz: enriched.recommendedFabricGaz,
      needLiningAstra,
      selectedShopFabricId: fabric.id,
      selectedShopFabric: fabric,
      fabricCost: Math.round(enriched.recommendedFabricGaz * fabric.pricePerGaz),
      specialInstructions: ''
    });

    if (typeof window !== 'undefined') {
      const currentPath = window.location.pathname || '';
      const liveEntry = currentPath === '/fabric-catalog'
        ? `${currentPath}${window.location.search || ''}`
        : '/fabric-catalog';
      setWizardEntryUrl(liveEntry);
    } else {
      setWizardEntryUrl('/fabric-catalog');
    }
    setWizardEntryOrigin('fabric_catalog');

    setEditingCartItemId(null);
    setFabricPickerState((prev) => (prev.active ? { ...prev, active: false } : prev));
    setMaxReachedWizardStep(0);
    setLastWizardStep('customize');
    setActiveStepRaw('customize');
    navigate('/order/style');
  };

  const loadTailoredItemForEdit = (cartItemId: string, details: any): boolean => {
    if (!details?.garmentId) return false;
    const garmentPool = garments.length > 0 ? garments : GARMENTS_DATA;
    const rawGarment = garmentPool.find((g) => g.id === details.garmentId) || GARMENTS_DATA.find((g) => g.id === details.garmentId);
    if (!rawGarment) return false;

    const enriched = applyCustomOptionImages([rawGarment])[0] || rawGarment;
    setActiveGarment(enriched);

    const matchedFabricId = details.selectedShopFabricId || details.fabricId;
    const matchedFabric =
      details.fabricSource === 'shop_fabric' && matchedFabricId
        ? fabrics.find((f) => f.id === matchedFabricId) || DIGITAL_FABRICS_DATA.find((f) => f.id === matchedFabricId) || null
        : null;
    setSelectedShopFabric(matchedFabric);

    if (details.measurementMethod) {
      setMeasurementMethod(details.measurementMethod as MeasurementMethod);
    }
    if (details.measurements && typeof details.measurements === 'object') {
      setMeasurements({ ...details.measurements });
    }
    if (details.selectedSizePreset || details.sizePreset) {
      setSelectedSizePreset(details.selectedSizePreset || details.sizePreset);
    }
    if (details.referenceClothDetails && typeof details.referenceClothDetails === 'object') {
      setReferenceClothDetails((prev) => ({ ...prev, ...details.referenceClothDetails }));
    }
    if (details.selectedCustomizations && typeof details.selectedCustomizations === 'object') {
      setSelectedCustomizations({ ...details.selectedCustomizations });
    }
    if (details.stitchingSpecs && typeof details.stitchingSpecs === 'object') {
      setStitchingSpecs((prev) => ({ ...prev, ...details.stitchingSpecs }));
    }

    const isShopFab = details.fabricSource === 'shop_fabric' && Boolean(matchedFabric);
    const lengthGaz = Number(details.lengthGaz) || enriched.recommendedFabricGaz || 2.5;
    setFabricDetails({
      fabricSource: isShopFab ? 'shop_fabric' : 'customer_provided',
      hasFabricAtHome: !isShopFab,
      fabricType: details.fabricType || (matchedFabric ? matchedFabric.nameEn : 'Customer Provided Fabric'),
      colorName: details.colorName || (matchedFabric ? matchedFabric.colorName : ''),
      lengthGaz,
      needLiningAstra: Boolean(details.needLiningAstra || (details.liningFee && details.liningFee > 0)),
      selectedShopFabricId: isShopFab ? matchedFabric?.id : undefined,
      selectedShopFabric: isShopFab ? matchedFabric || undefined : undefined,
      fabricCost: isShopFab && matchedFabric ? Math.round(lengthGaz * matchedFabric.pricePerGaz) : 0,
      specialInstructions: details.specialInstructions || '',
    });

    if (typeof window !== 'undefined' && !window.location.pathname.startsWith('/order')) {
      const liveEntry = `${window.location.pathname || '/'}${window.location.search || ''}`;
      setWizardEntryUrl(liveEntry);
      setWizardEntryOrigin('cart_edit');
    } else {
      setWizardEntryOrigin('cart_edit');
    }

    setEditingCartItemId(cartItemId);
    setFabricPickerState((prev) => (prev.active ? { ...prev, active: false } : prev));
    setMaxReachedWizardStep(2);
    setLastWizardStep('customize');
    setActiveStepRaw('customize');
    navigate('/order/style');
    return true;
  };

  const clearActiveWizardDraft = () => {
    setEditingCartItemId(null);
    setActiveGarment(null);
    setSelectedShopFabric(null);
    setStitchingSpecs(DEFAULT_STITCHING_SPECS);
    setMaxReachedWizardStep(0);
    setLastWizardStep('customize');
    setWizardEntryUrl('/catalog');
    setWizardEntryOrigin('catalog');
    try {
      sessionStorage.removeItem(SESSION_DRAFT_KEY);
    } catch {}
  };

  const openFabricCatalogForOrder = (returnStep: AppStep = 'pickup_details') => {
    setFabricPickerState({
      active: true,
      returnStep,
      previousSource: fabricDetails.fabricSource,
    });
    setActiveStepRaw('fabric_catalog');
    navigate(`/fabric-catalog?mode=picker&returnStep=${encodeURIComponent(returnStep)}`);
  };

  const attachFabricToCurrentOrder = (fabric: FabricProduct) => {
    const reqGaz = activeGarment?.recommendedFabricGaz || fabricDetails.lengthGaz || 2.5;
    const opacityLower = (fabric.opacity || '').toLowerCase();
    const matchedOpacityAttr = (libraries.attributes || []).find(
      (a) =>
        a.group === 'fabric_opacity' &&
        (a.key.toLowerCase() === opacityLower || a.name_en.toLowerCase() === opacityLower)
    );
    const needLiningAstra = matchedOpacityAttr
      ? Boolean(matchedOpacityAttr.recommends_lining)
      : opacityLower.includes('lining recommended') || opacityLower === 'sheer';

    setSelectedShopFabric(fabric);
    setFabricDetails((prev) => ({
      ...prev,
      fabricSource: 'shop_fabric',
      hasFabricAtHome: false,
      fabricType: fabric.nameEn,
      colorName: fabric.colorName,
      lengthGaz: reqGaz,
      needLiningAstra,
      selectedShopFabricId: fabric.id,
      selectedShopFabric: fabric,
      fabricCost: Math.round(reqGaz * fabric.pricePerGaz),
    }));

    const targetStep = fabricPickerState.returnStep || 'pickup_details';
    const targetPath = STEP_TO_PATH[targetStep] || '/order/pickup';
    setFabricPickerState((prev) => ({ ...prev, active: false }));
    setActiveStepRaw(targetStep);
    if (canGoBack && previousUrl === targetPath) {
      goBack(targetPath);
    } else {
      navigate(targetPath, { replace: true });
    }
  };

  const cancelFabricCatalogForOrder = () => {
    const targetStep = fabricPickerState.returnStep || 'pickup_details';
    const targetPath = STEP_TO_PATH[targetStep] || '/order/pickup';
    const shouldRevertToOwn =
      fabricPickerState.previousSource === 'customer_provided' || !selectedShopFabric;

    if (shouldRevertToOwn) {
      setFabricDetails((prev) => ({
        ...prev,
        fabricSource: 'customer_provided',
        hasFabricAtHome: true,
        fabricCost: 0,
      }));
    }

    setFabricPickerState((prev) => ({ ...prev, active: false }));
    setActiveStepRaw(targetStep);
    if (canGoBack && previousUrl === targetPath) {
      goBack(targetPath);
    } else {
      navigate(targetPath, { replace: true });
    }
  };

  // Start order with garment
  const startOrderWithGarment = (garment: GarmentItem) => {
    setEditingCartItemId(null);
    const enriched = applyCustomOptionImages([garment])[0] || garment;
    setActiveGarment(enriched);
    
    // Init default customizations
    const initialCustoms: Record<string, string> = {};
    enriched.customizationGroups.forEach(g => {
      initialCustoms[g.id] = g.defaultOptionId;
    });
    setSelectedCustomizations(initialCustoms);
    setStitchingSpecs(DEFAULT_STITCHING_SPECS);

    // Init measurements based on first preset or default values
    const firstPresetKey = Object.keys(enriched.sizePresets || {})[0];
    if (firstPresetKey && enriched.sizePresets[firstPresetKey]) {
      setSelectedSizePreset(firstPresetKey);
      setMeasurements({ ...enriched.sizePresets[firstPresetKey] });
    } else {
      const defaultMeas: Record<string, number> = {};
      const activeFields = Array.isArray(enriched.measurement_schema?.fields)
        ? enriched.measurement_schema.fields
        : enriched.measurementFields || [];
      activeFields.forEach((f: any) => {
        const key = f.key || f.id;
        if (key) defaultMeas[key] = f.default ?? f.defaultInch ?? 18;
      });
      setMeasurements(defaultMeas);
    }

    setSelectedShopFabric(null);
    setFabricDetails(prev => ({
      ...prev,
      fabricSource: 'customer_provided',
      hasFabricAtHome: true,
      fabricType: prev.fabricSource === 'customer_provided' && prev.fabricType ? prev.fabricType : 'Cotton / Linen',
      colorName: prev.fabricSource === 'customer_provided' && prev.colorName ? prev.colorName : 'As Provided',
      lengthGaz: enriched.recommendedFabricGaz,
      selectedShopFabricId: undefined,
      selectedShopFabric: undefined,
      fabricCost: 0
    }));

    if (typeof window !== 'undefined' && !window.location.pathname.startsWith('/order')) {
      const liveEntry = `${window.location.pathname || '/catalog'}${window.location.search || ''}`;
      const resolved = resolveEntryOrigin(window.location.pathname);
      setWizardEntryUrl(liveEntry);
      setWizardEntryOrigin(resolved === 'fabric_catalog' ? 'catalog' : resolved);
    } else if (wizardEntryOrigin === 'fabric_catalog') {
      setWizardEntryOrigin('catalog');
    }

    setMaxReachedWizardStep(0);
    setLastWizardStep('customize');
    setActiveStepRaw('customize');
    navigate('/order/style');
  };

  const updateMeasurement = (fieldId: string, val: number | undefined) => {
    setMeasurements((prev) => {
      if (val === undefined || !Number.isFinite(val)) {
        if (!(fieldId in prev)) return prev;
        const next = { ...prev };
        delete next[fieldId];
        return next;
      }
      return {
        ...prev,
        [fieldId]: Number(val.toFixed(2)),
      };
    });
  };

  const applySizePreset = (presetKey: string) => {
    if (!activeGarment || !activeGarment.sizePresets[presetKey]) return;
    setSelectedSizePreset(presetKey);
    setMeasurements({ ...activeGarment.sizePresets[presetKey] });
  };

  const updateCustomization = (groupId: string, optionId: string) => {
    setSelectedCustomizations(prev => ({
      ...prev,
      [groupId]: optionId
    }));
  };

  const updateOptionImage = async (garmentId: string, groupId: string, optionId: string, imageUrl: string | null) => {
    const cleanUrl = imageUrl && typeof imageUrl === 'string' && imageUrl.trim() ? imageUrl.trim() : null;

    // 1. Update localStorage cache so customization picture persists instantly
    try {
      const raw = localStorage.getItem('dorji_custom_option_images');
      const cache = raw ? JSON.parse(raw) : {};
      if (cleanUrl) {
        cache[`${garmentId}_${optionId}`] = cleanUrl;
        cache[optionId] = cleanUrl;
      } else {
        delete cache[`${garmentId}_${optionId}`];
        delete cache[optionId];
      }
      localStorage.setItem('dorji_custom_option_images', JSON.stringify(cache));
    } catch (e) {
      console.warn('localStorage error for option image:', e);
    }

    // 2. Update garments state immediately
    setGarments(prevGarments =>
      prevGarments.map(g => {
        if (g.id !== garmentId) return g;
        return {
          ...g,
          customizationGroups: (g.customizationGroups || []).map(grp => {
            if (grp.id !== groupId) return grp;
            return {
              ...grp,
              options: (grp.options || []).map(opt => {
                if (opt.id !== optionId) return opt;
                return { ...opt, image: cleanUrl || undefined };
              })
            };
          })
        };
      })
    );

    // 3. Update activeGarment if currently active
    setActiveGarment(prev => {
      if (!prev || prev.id !== garmentId) return prev;
      return {
        ...prev,
        customizationGroups: (prev.customizationGroups || []).map(grp => {
          if (grp.id !== groupId) return grp;
          return {
            ...grp,
            options: (grp.options || []).map(opt => {
              if (opt.id !== optionId) return opt;
              return { ...opt, image: cleanUrl || undefined };
            })
          };
        })
      };
    });

    // 4. Send API update to server
    try {
      await adminApi.updateOptionImage(garmentId, optionId, cleanUrl);
    } catch (err) {
      console.warn('Server updateOptionImage fallback:', err);
    }
  };

  const updateGarmentCustomizationGroups = async (garmentId: string, customizationGroups: GarmentCustomizationGroup[]) => {
    // 1. Save to localStorage
    try {
      const raw = localStorage.getItem('dorji_custom_garments_groups');
      const map = raw ? JSON.parse(raw) : {};
      map[garmentId] = customizationGroups;
      localStorage.setItem('dorji_custom_garments_groups', JSON.stringify(map));
    } catch (e) {
      console.warn('localStorage error for customization groups:', e);
    }

    // 2. Update garments state
    setGarments(prev => prev.map(g => {
      if (g.id !== garmentId) return g;
      return { ...g, customizationGroups };
    }));

    // 3. Update activeGarment if currently active
    setActiveGarment(prev => {
      if (!prev || prev.id !== garmentId) return prev;
      return { ...prev, customizationGroups };
    });

    // 4. Update server
    try {
      await adminApi.updateGarment(garmentId, { customizationGroups });
    } catch (err) {
      console.warn('Server updateGarment fallback:', err);
    }
  };

  const addCustomizationOption = async (garmentId: string, groupId: string, option: GarmentCustomizationOption) => {
    const target = garments.find(g => g.id === garmentId) || (activeGarment?.id === garmentId ? activeGarment : null) || GARMENTS_DATA.find(g => g.id === garmentId);
    if (!target) return;
    const currentGroups = target.customizationGroups || [];
    const updatedGroups = currentGroups.map(grp => {
      if (grp.id !== groupId) return grp;
      const safeId = option.id || `opt_${Date.now()}`;
      const safeOption = { ...option, id: safeId };
      return {
        ...grp,
        options: [...(grp.options || []).filter(o => o.id !== safeId), safeOption]
      };
    });
    await updateGarmentCustomizationGroups(garmentId, updatedGroups);
  };

  const removeCustomizationOption = async (garmentId: string, groupId: string, optionId: string) => {
    const target = garments.find(g => g.id === garmentId) || (activeGarment?.id === garmentId ? activeGarment : null) || GARMENTS_DATA.find(g => g.id === garmentId);
    if (!target) return;
    const currentGroups = target.customizationGroups || [];
    const updatedGroups = currentGroups.map(grp => {
      if (grp.id !== groupId) return grp;
      const remainingOptions = (grp.options || []).filter(o => o.id !== optionId);
      const defaultOptionId = grp.defaultOptionId === optionId 
        ? (remainingOptions[0]?.id || '') 
        : grp.defaultOptionId;
      return {
        ...grp,
        options: remainingOptions,
        defaultOptionId
      };
    });
    await updateGarmentCustomizationGroups(garmentId, updatedGroups);
  };

  const updateCustomizationOption = async (garmentId: string, groupId: string, optionId: string, updates: Partial<GarmentCustomizationOption>) => {
    const target = garments.find(g => g.id === garmentId) || (activeGarment?.id === garmentId ? activeGarment : null) || GARMENTS_DATA.find(g => g.id === garmentId);
    if (!target) return;
    const currentGroups = target.customizationGroups || [];
    const updatedGroups = currentGroups.map(grp => {
      if (grp.id !== groupId) return grp;
      return {
        ...grp,
        options: (grp.options || []).map(o => o.id === optionId ? { ...o, ...updates } : o)
      };
    });
    await updateGarmentCustomizationGroups(garmentId, updatedGroups);
  };

  const addCustomizationGroup = async (garmentId: string, group: GarmentCustomizationGroup) => {
    const target = garments.find(g => g.id === garmentId) || (activeGarment?.id === garmentId ? activeGarment : null) || GARMENTS_DATA.find(g => g.id === garmentId);
    if (!target) return;
    const currentGroups = target.customizationGroups || [];
    const safeGroupId = group.id || `group_${Date.now()}`;
    const safeGroup = { ...group, id: safeGroupId };
    const updatedGroups = [...currentGroups.filter(g => g.id !== safeGroupId), safeGroup];
    await updateGarmentCustomizationGroups(garmentId, updatedGroups);
  };

  const removeCustomizationGroup = async (garmentId: string, groupId: string) => {
    const target = garments.find(g => g.id === garmentId) || (activeGarment?.id === garmentId ? activeGarment : null) || GARMENTS_DATA.find(g => g.id === garmentId);
    if (!target) return;
    const currentGroups = target.customizationGroups || [];
    const updatedGroups = currentGroups.filter(g => g.id !== groupId);
    await updateGarmentCustomizationGroups(garmentId, updatedGroups);
  };

  const resetGarmentCustomizationsToDefault = async (garmentId: string) => {
    const original = GARMENTS_DATA.find(g => g.id === garmentId);
    if (!original) return;
    try {
      const raw = localStorage.getItem('dorji_custom_garments_groups');
      if (raw) {
        const map = JSON.parse(raw);
        delete map[garmentId];
        localStorage.setItem('dorji_custom_garments_groups', JSON.stringify(map));
      }
    } catch {}
    await updateGarmentCustomizationGroups(garmentId, original.customizationGroups || []);
  };

  const updateStitchingSpecs = (specs: Partial<StitchingSpecifications>) => {
    setStitchingSpecs(prev => ({ ...prev, ...specs }));
  };

  const updateFabricDetails = (details: Partial<FabricDetails>) => {
    setFabricDetails(prev => {
      if (details.fabricSource && details.fabricSource !== prev.fabricSource) {
        setMaxReachedWizardStep(maxPrev => Math.min(maxPrev, 2));
      }
      const updated = { ...prev, ...details };
      if (updated.fabricSource === 'shop_fabric' && updated.selectedShopFabric) {
        updated.fabricCost = Math.round((updated.lengthGaz || 2.5) * updated.selectedShopFabric.pricePerGaz);
      }
      return updated;
    });
  };

  const updatePickupAddress = (address: Partial<PickupAddress>) => {
    setPickupAddress(prev => {
      const next = { ...prev, ...address };
      if (deliverySameAsPickupRef.current) {
        setDeliveryAddress(toDeliveryAddress(next));
      }
      return next;
    });
  };

  const setDeliverySameAsPickup = (same: boolean) => {
    deliverySameAsPickupRef.current = same;
    setDeliverySameAsPickupState(same);
    setReferenceClothDetails(prev =>
      prev.useAsDefaultDelivery === same ? prev : { ...prev, useAsDefaultDelivery: same }
    );
    if (same) {
      setPickupAddress(currentPickup => {
        setDeliveryAddress(toDeliveryAddress(currentPickup));
        return currentPickup;
      });
    }
  };

  const updateDeliveryAddress = (address: Partial<DeliveryAddress>) => {
    setDeliveryAddress(prev => ({ ...prev, ...address }));
  };

  const applyPromo = async (code: string): Promise<{ success: boolean; message: string }> => {
    const clean = code.trim().toUpperCase();
    if (!clean) {
      return {
        success: false,
        message: t('Please enter a coupon code.', 'অনুগ্রহ করে একটি কুপন কোড লিখুন।')
      };
    }

    const currentPricing = calculatePricing();
    const orderSubtotal =
      currentPricing.basePrice +
      currentPricing.customizationTotal +
      currentPricing.fabricCost +
      currentPricing.liningFee;

    try {
      const res = await fetch('/api/ready-made/coupons/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: clean, subtotal: orderSubtotal })
      });
      const data = await res.json();
      if (!res.ok || !data.success || !data.data) {
        return {
          success: false,
          message:
            (lang === 'bn' ? data.messageBn : data.message) ||
            data.message ||
            t('Invalid or expired coupon code.', 'ভুল বা মেয়াদোত্তীর্ণ কুপন কোড।')
        };
      }

      const discountAmount = Math.max(0, Number(data.data.discount_amount) || 0);
      setAppliedPromoCode(data.data.code || clean);
      setPromoDiscount(discountAmount);
      return {
        success: true,
        message: t(
          `Coupon "${data.data.code || clean}" applied: ৳${discountAmount} Discount!`,
          `কুপন "${data.data.code || clean}" যুক্ত হয়েছে: ৳${discountAmount} ছাড়!`
        )
      };
    } catch {
      return {
        success: false,
        message: t('Could not verify coupon right now. Please try again.', 'এই মুহূর্তে কুপন যাচাই করা যায়নি। আবার চেষ্টা করুন।')
      };
    }
  };

  const removePromo = () => {
    setAppliedPromoCode('');
    setPromoDiscount(0);
  };

  // Pricing calculation
  const calculatePricing = () => {
    if (!activeGarment) {
      return {
        basePrice: 0,
        customizationTotal: 0,
        fabricCost: 0,
        liningFee: 0,
        deliverySpeedFee: 0,
        doorstepPickupFee: 60,
        discountAmount: 0,
        grandTotal: 0,
        estimatedDays: 4,
      };
    }

    let customizationTotal = 0;
    activeGarment.customizationGroups.forEach(group => {
      const selectedOptId = selectedCustomizations[group.id];
      const opt = group.options.find(o => o.id === selectedOptId);
      if (opt) {
        customizationTotal += opt.priceDelta;
      }
    });

    // Monogram add-on
    if (stitchingSpecs.hasMonogram && stitchingSpecs.monogramText?.trim()) {
      customizationTotal += 80;
    }

    // Fabric cost if shop-provided fabric
    const fabricCost = fabricDetails.fabricSource === 'shop_fabric' && fabricDetails.selectedShopFabric
      ? Math.round(fabricDetails.lengthGaz * fabricDetails.selectedShopFabric.pricePerGaz)
      : 0;

    const liningFee = fabricDetails.needLiningAstra ? 150 : 0;

    const speedOpt = DELIVERY_SPEED_OPTIONS.find(s => s.id === deliveryUrgency);
    const expressFlat = Math.max(
      0,
      typeof shopSettings.expressFee === 'number' && Number.isFinite(shopSettings.expressFee)
        ? shopSettings.expressFee
        : 0
    );
    const urgentFlat = Math.max(
      0,
      typeof shopSettings.urgentFee === 'number' && Number.isFinite(shopSettings.urgentFee)
        ? shopSettings.urgentFee
        : expressFlat * 2
    );
    const expressMarkup = Math.round(
      activeGarment.basePrice * (Math.max(0, shopSettings.expressMarkupPercent ?? 0) / 100)
    );
    const deliverySpeedFee = deliveryUrgency === 'urgent'
      ? urgentFlat + expressMarkup
      : deliveryUrgency === 'express'
      ? expressFlat + expressMarkup
      : 0;
    const estimatedDays = deliveryUrgency === 'urgent'
      ? Math.max(
          0,
          typeof shopSettings.urgentDays === 'number' && Number.isFinite(shopSettings.urgentDays)
            ? shopSettings.urgentDays
            : (speedOpt?.days ?? 1)
        )
      : deliveryUrgency === 'express'
      ? Math.max(
          0,
          typeof shopSettings.expressDays === 'number' && Number.isFinite(shopSettings.expressDays)
            ? shopSettings.expressDays
            : (speedOpt?.days ?? 2)
        )
      : Math.max(0, shopSettings.standardDays ?? 4);

    const isSampleRunnerActive =
      measurementMethod === 'reference_sample' &&
      referenceClothDetails.pickupMode !== 'photo_only' &&
      !referenceClothDetails.usePhotoAndDimensionsOnly;
    const isOwnFabricOrder = fabricDetails.fabricSource === 'customer_provided';
    const needsPickup = isOwnFabricOrder || isSampleRunnerActive;
    const effectiveDelivery = needsPickup && !deliverySameAsPickup ? deliveryAddress : pickupAddress;

    const subtotalBeforePickup = activeGarment.basePrice + customizationTotal + fabricCost + liningFee;
    const isSampleDefaultDelivery = isSampleRunnerActive && deliverySameAsPickup;

    const deliveryResolution = resolveDeliveryPricing({
      district: effectiveDelivery.district,
      thana: effectiveDelivery.thana,
      area: effectiveDelivery.area,
      freePickupZoneId: effectiveDelivery.freePickupZoneId,
      selectedPickupZoneId: isSampleDefaultDelivery
        ? referenceClothDetails.selectedPickupZoneId
        : undefined,
      oxygenZoneId: effectiveDelivery.oxygenZoneId,
      customerLat: effectiveDelivery.customerLat,
      customerLng: effectiveDelivery.customerLng,
      orderSubtotal: subtotalBeforePickup,
      orderType: isOwnFabricOrder
        ? 'tailoring_own_fabric'
        : isSampleRunnerActive
        ? 'tailoring_sample_pickup'
        : 'tailoring_shop_fabric',
      needsTailoringPickup: needsPickup,
      settings: shopSettings,
    });
    const doorstepPickupFee = deliveryResolution.fee;

    const subTotal = subtotalBeforePickup + deliverySpeedFee + doorstepPickupFee;
    const discountAmount = Math.min(Math.max(0, subtotalBeforePickup), Math.max(0, promoDiscount));
    const grandTotal = Math.max(0, subTotal - discountAmount);

    return {
      basePrice: activeGarment.basePrice,
      customizationTotal,
      fabricCost,
      liningFee,
      deliverySpeedFee,
      doorstepPickupFee,
      discountAmount,
      grandTotal,
      estimatedDays,
    };
  };

  // Helper to build pristine order object
  const buildOrderObject = (overrides?: Partial<TailorOrder>): TailorOrder => {
    if (!activeGarment) throw new Error("No active garment selected");

    const pricing = calculatePricing();
    const orderNumber = overrides?.orderNumber || `DB-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
    const newOrderId = overrides?.id || `ord-${Date.now()}`;
    const estimatedDelivery = new Date(Date.now() + pricing.estimatedDays * 86400000).toISOString();

    const orderFabricDetails: FabricDetails = {
      ...fabricDetails,
      stitchingSpecs: { ...stitchingSpecs },
      fabricCost: pricing.fabricCost,
      ...(overrides?.fabricDetails || {})
    };

    const isCod = (overrides?.paymentMethod || paymentMethod) === 'cod';
    const isSampleRunnerActive =
      measurementMethod === 'reference_sample' &&
      referenceClothDetails.pickupMode !== 'photo_only' &&
      !referenceClothDetails.usePhotoAndDimensionsOnly;
    const needsPickup = fabricDetails.fabricSource === 'customer_provided' || isSampleRunnerActive;
    const effectiveSameAsPickup = needsPickup ? deliverySameAsPickup : true;
    const resolvedDeliveryAddr: DeliveryAddress = effectiveSameAsPickup
      ? toDeliveryAddress({ ...pickupAddress, ...(overrides?.pickupAddress || {}) })
      : { ...deliveryAddress, ...(overrides?.deliveryAddress || {}) };
    const delivEval = evaluateAdminServiceArea(
      resolvedDeliveryAddr.customerLat,
      resolvedDeliveryAddr.customerLng,
      shopSettings.shopLat,
      shopSettings.shopLng,
      shopSettings.pickupServiceRadiusKm,
      shopSettings.freePickupZones
    );
    const isDelivChattogram = resolvedDeliveryAddr.district
      ? isChattogramDistrictValue(resolvedDeliveryAddr.district)
      : isChattogramDistrictValue(resolvedDeliveryAddr.division);
    const resolvedDeliveryMode: 'local_rider' | 'nationwide_courier' =
      delivEval.isInsideFreeZone || isDelivChattogram ? 'local_rider' : 'nationwide_courier';

    const orderObj: TailorOrder = {
      id: newOrderId,
      orderNumber,
      orderType: fabricDetails.fabricSource === 'shop_fabric' ? 'fabric_and_tailoring' : 'custom_own_fabric',
      distanceFromShopKm: pickupAddress.distanceFromShopKm,
      deliveryMode: overrides?.deliveryMode || resolvedDeliveryMode,
      createdAt: new Date().toISOString(),
      garment: activeGarment,
      gender: activeGarment.gender,
      measurementMethod,
      measurements: { ...measurements },
      measurements_snapshot: createMeasurementsSnapshot({
        garmentId: activeGarment.id,
        garmentNameEn: activeGarment.nameEn,
        garmentNameBn: activeGarment.nameBn,
        measurementsInInch: { ...measurements },
        fields: resolveGarmentMeasurementFields(activeGarment),
        method: measurementMethod,
        specialNotes: fabricDetails.specialInstructions
      }),
      selectedSizePreset,
      referenceClothDetails:
        measurementMethod === 'reference_sample'
          ? { ...referenceClothDetails, useAsDefaultDelivery: effectiveSameAsPickup }
          : undefined,
      selectedCustomizations: { ...selectedCustomizations },
      fabricDetails: orderFabricDetails,
      pickupAddress: { ...pickupAddress, ...(overrides?.pickupAddress || {}) },
      deliverySameAsPickup: effectiveSameAsPickup,
      deliveryAddress: resolvedDeliveryAddr,
      deliveryUrgency,
      estimatedDeliveryDate: estimatedDelivery,
      
      basePrice: pricing.basePrice,
      customizationTotal: pricing.customizationTotal,
      fabricCost: pricing.fabricCost,
      liningFee: pricing.liningFee,
      deliverySpeedFee: pricing.deliverySpeedFee,
      doorstepPickupFee: pricing.doorstepPickupFee,
      discountAmount: pricing.discountAmount,
      appliedPromoCode,
      grandTotal: pricing.grandTotal,
      
      paymentMethod: overrides?.paymentMethod || paymentMethod,
      paymentStatus: overrides?.paymentStatus || (isCod ? 'cod_pending' : 'pending'),
      paymentTrxId: overrides?.paymentTrxId,
      advanceOption: overrides?.advanceOption,
      advancePercent: overrides?.advancePercent,
      advancePaid: overrides?.advancePaid,
      balanceDue: overrides?.balanceDue !== undefined ? overrides.balanceDue : (isCod ? pricing.grandTotal : 0),
      payableAmount: overrides?.payableAmount || pricing.grandTotal,
      
      currentStage: fabricDetails.fabricSource === 'shop_fabric' ? 'cutting_in_progress' : 'pickup_scheduled',
      statusHistory: [
        {
          stage: fabricDetails.fabricSource === 'shop_fabric' ? 'cutting_in_progress' : 'pickup_scheduled',
          timestamp: new Date().toISOString(),
          noteEn: isCod 
            ? `Order created with Cash on Delivery (৳${pricing.grandTotal}). Pickup scheduled at ${pickupAddress.area}.`
            : fabricDetails.fabricSource === 'shop_fabric'
            ? `Shop-provided fabric (${fabricDetails.selectedShopFabric?.nameEn}) assigned to Cutting Master table.`
            : `Doorstep pickup scheduled at ${pickupAddress.area}, ${pickupAddress.division}`,
          noteBn: isCod
            ? `ক্যাশ অন ডেলিভারি (৳${pricing.grandTotal}) সহ অর্ডার চূড়ান্ত হয়েছে। পিকআপ শিডিউল করা হয়েছে।`
            : fabricDetails.fabricSource === 'shop_fabric'
            ? `টেইলার শপের বাছাইকৃত কাপড় (${fabricDetails.selectedShopFabric?.nameBn}) মাস্টার কাটিং টেবিলে পাঠানো হয়েছে।`
            : `${pickupAddress.area}, ${pickupAddress.division}-এ কাপড়ের পিকআপ নির্ধারিত হয়েছে।`,
        }
      ],
      assignedDeliveryMan: {
        name: 'Md. Kamrul Hasan',
        phone: '01712-889900',
        vehicleNumber: 'DHAKA METRO-HA-5921',
      },
      masterTailorName: 'Ustad Jalal Master',
      tailorNotes: fabricDetails.specialInstructions || (
        stitchingSpecs.hasMonogram ? `Monogram '${stitchingSpecs.monogramText}' requested on ${stitchingSpecs.monogramPlacement}` : 'Standard precision tailoring requested.'
      ),
      ...overrides
    };

    return orderObj;
  };

  // Submit Order
  const submitOrder = async (
    overrides?: Partial<TailorOrder>,
    idempotencyKey?: string,
    options?: { skipStepAdvance?: boolean }
  ): Promise<TailorOrder> => {
    const targetGarment = overrides?.garment || activeGarment;
    const targetMethod = overrides?.measurementMethod || measurementMethod;
    const targetMeasurements = overrides?.measurements || measurements;
    const measValidation = validateGarmentMeasurements({
      garment: targetGarment,
      measurementMethod: targetMethod,
      measurements: targetMeasurements,
    });
    if (!measValidation.valid) {
      const firstErr = measValidation.invalidFields[0];
      const msg = firstErr
        ? lang === 'bn'
          ? firstErr.errorBn
          : firstErr.errorEn
        : t(
            'Please enter valid measurements within the allowed range before submitting your order.',
            'অর্ডার নিশ্চিত করার আগে অনুগ্রহ করে সঠিক সীমার মধ্যে সকল মাপ দিন।'
          );
      throw new Error(msg);
    }

    const key = idempotencyKey || `idemp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const newOrder = buildOrderObject({
      ...overrides,
      idempotencyKey: key
    });

    // Sync order to backend server database so guest & admin tracking both work seamlessly
    const res = await ordersApi.placeOrder({ ...newOrder, idempotencyKey: key });
    
    const finalOrder = (res && res.order) ? res.order : {
      ...newOrder,
      orderNumber: res?.orderNumber || newOrder.orderNumber
    };

    setOrders(prev => {
      const idx = prev.findIndex(o => o.id === finalOrder.id || o.orderNumber === finalOrder.orderNumber);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = finalOrder;
        return copy;
      }
      return [finalOrder, ...prev];
    });

    setLatestCreatedOrder(finalOrder);
    setActiveTrackingId(finalOrder.id || finalOrder.orderNumber);
    if (!options?.skipStepAdvance) {
      clearActiveWizardDraft();
      setActiveStepRaw('order_success');
    }

    return finalOrder;
  };

  const updateOrderStage = (orderId: string, stage: OrderStage, noteEn?: string, noteBn?: string) => {
    let updatedOrderObj: TailorOrder | null = null;

    setOrders(prev => prev.map(order => {
      if (order.id !== orderId) return order;
      
      const newHistory = [
        ...order.statusHistory,
        {
          stage,
          timestamp: new Date().toISOString(),
          noteEn: noteEn || `Order moved to ${stage.replace(/_/g, ' ')}`,
          noteBn: noteBn || `অর্ডার স্ট্যাটাস আপডেট হয়েছে`
        }
      ];

      const modified: TailorOrder = {
        ...order,
        currentStage: stage,
        statusHistory: newHistory,
      };
      updatedOrderObj = modified;
      return modified;
    }));

    // Broadcast real-time notification to all connected clients & trigger toast chime
    if (updatedOrderObj) {
      const notif = createNotificationFromOrder(updatedOrderObj, stage, noteEn);
      realtimeNotificationService.broadcast(notif, updatedOrderObj).catch(err => {
        console.warn('Realtime notification broadcast error:', err);
      });
    }

    // Sync to backend orders database ONLY if authorized admin/staff and not an isolated demo order
    const isDemoOrder = updatedOrderObj?.isDemo || updatedOrderObj?.isFictionalDemo || (updatedOrderObj?.orderNumber && updatedOrderObj.orderNumber.startsWith('DEMO-'));
    if (!isDemoOrder && (role as string === 'admin' || role === 'tailor_master')) {
      ordersApi.updateOrderStage(orderId, stage, noteEn).catch(err => {
        console.warn('Backend updateOrderStage error:', err);
      });
    }
  };

  const stageProgression: OrderStage[] = [
    'pickup_scheduled',
    'deliveryman_enroute_pickup',
    'fabric_received_at_shop',
    'cutting_in_progress',
    'stitching_in_progress',
    'quality_and_ironing',
    'out_for_delivery',
    'delivered'
  ];

  const simulateOrderProgress = (orderId: string) => {
    const targetOrder = orders.find(o => o.id === orderId);
    if (!targetOrder) return;
    
    // Strict isolation: "Simulate Next Stage" is restricted to isolated demo or authorized staff view.
    // It must NEVER alter a real customer order.
    const isDemo = targetOrder.isDemo || targetOrder.isFictionalDemo || (targetOrder.orderNumber && targetOrder.orderNumber.startsWith('DEMO-'));
    const isStaff = (role as string === 'admin' || role === 'tailor_master');
    if (!isDemo && !isStaff) {
      console.warn('Simulate Next Stage is restricted to isolated demo orders or authorized staff view.');
      return;
    }

    const currentIndex = stageProgression.indexOf(targetOrder.currentStage);
    if (currentIndex < stageProgression.length - 1) {
      const nextStage = stageProgression[currentIndex + 1];
      const stageNotes: Record<OrderStage, { en: string; bn: string }> = {
        pickup_scheduled: { en: 'Pickup scheduled at customer home', bn: 'কাস্টমারের বাসা থেকে পিকআপ নির্ধারণ করা হয়েছে' },
        deliveryman_enroute_pickup: { en: 'Rider is en route to collect customer fabric with security bag', bn: 'রাইডার সিকিউরিটি ব্যাগ নিয়ে কাপড় সংগ্রহ করতে রওনা হয়েছেন' },
        fabric_received_at_shop: { en: 'Fabric received at tailor workshop & cataloged with tag', bn: 'কাপড় টেইলার কারখানায় পৌঁছেছে এবং ট্যাগ লাগানো হয়েছে' },
        cutting_in_progress: { en: 'Master tailor marked chalk lines & precision cutting done', bn: 'মাস্টার টেইলার কাটিং সম্পন্ন করেছেন' },
        stitching_in_progress: { en: 'Garment is on the sewing machine & hand finishing underway', bn: 'সেলাই মেশিনে পোশাক প্রস্তুত হচ্ছে' },
        quality_and_ironing: { en: 'Passed quality check, steam pressed & packed in suit cover', bn: 'কোয়ালিটি চেক ও স্টিম আয়রন সম্পন্ন হয়েছে' },
        out_for_delivery: { en: 'Delivery rider is on the way to your doorstep with ready clothes', bn: 'পোশাক নিয়ে ডেলিভারিম্যান আপনার ঠিকানার উদ্দেশ্যে রওনা দিয়েছেন' },
        delivered: { en: 'Order successfully delivered to customer! 7-day free alteration guarantee active.', bn: 'পোশাক সফলভাবে ডেলিভারি করা হয়েছে! ৭ দিনের ফ্রি অলটারেশন গ্যারান্টি চালু আছে।' },
      };
      
      updateOrderStage(orderId, nextStage, stageNotes[nextStage].en, stageNotes[nextStage].bn);
    }
  };

  // Profile management
  const saveCurrentAsProfile = (
    profileName: string,
    personName: string,
    measurementsOverride?: Record<string, number>
  ) => {
    if (!activeGarment) return;

    const newProf: SavedMeasurementProfile = {
      id: `prof-${Date.now()}`,
      profileName,
      personName,
      gender: activeGarment.gender,
      garmentId: activeGarment.id,
      garmentName: activeGarment.nameEn,
      measurements: { ...(measurementsOverride ?? measurements) },
      updatedAt: new Date().toISOString().split('T')[0],
    };

    setSavedProfiles(prev => [newProf, ...prev]);
  };

  const loadSavedProfile = (profile: SavedMeasurementProfile) => {
    const pool = garments.length > 0 ? garments : GARMENTS_DATA;
    const matchedGarment = pool.find(g => g.id === profile.garmentId) || activeGarment;
    if (matchedGarment) {
      setActiveGarment(matchedGarment);
    }
    setMeasurements({ ...profile.measurements });
    setMeasurementMethod('custom_manual');
  };

  const deleteSavedProfile = (id: string) => {
    setSavedProfiles(prev => prev.filter(p => p.id !== id));
  };

  const contextValue = useMemo(
    () => ({
      lang,
      setLang,
      t,
      role,
      setRole,
      activeStep,
      setActiveStep,
      syncActiveStepFromRoute,
      maxReachedWizardStep,
      lastWizardStep,
      wizardEntryUrl,
      wizardEntryOrigin,
      exitWizardToEntry,
      registerStepValidator,
      validateWizardStep,
      homepageConfig,

      fabrics,
      garments,
      libraries,
      shopSettings,
      updateShopSettingsState,
      refreshCatalog,
      selectedShopFabric,
      selectShopFabric,
      startOrderWithFabric,
      isPickingFabricForOrder: fabricPickerState.active,
      fabricPickerReturnStep: fabricPickerState.returnStep,
      openFabricCatalogForOrder,
      attachFabricToCurrentOrder,
      cancelFabricCatalogForOrder,
      editingCartItemId,
      setEditingCartItemId,
      loadTailoredItemForEdit,
      clearActiveWizardDraft,

      activeGarment,
      measurementMethod,
      measurements,
      selectedSizePreset,
      referenceClothDetails,
      selectedCustomizations,
      stitchingSpecs,
      fabricDetails,
      pickupAddress,
      deliveryUrgency,
      appliedPromoCode,
      promoDiscount,
      paymentMethod,

      startOrderWithGarment,
      setMeasurementMethod,
      updateMeasurement,
      applySizePreset,
      updateReferenceClothDetails,
      updateCustomization,
      updateOptionImage,
      updateGarmentCustomizationGroups,
      addCustomizationOption,
      removeCustomizationOption,
      updateCustomizationOption,
      addCustomizationGroup,
      removeCustomizationGroup,
      resetGarmentCustomizationsToDefault,
      updateStitchingSpecs,
      updateFabricDetails,
      updatePickupAddress,
      deliverySameAsPickup,
      setDeliverySameAsPickup,
      deliveryAddress,
      updateDeliveryAddress,
      setDeliveryUrgency,
      setPaymentMethod,
      applyPromo,
      removePromo,
      calculatePricing,

      orders,
      latestCreatedOrder,
      activeTrackingId,
      setActiveTrackingId,
      buildOrderObject,
      submitOrder,
      updateOrderStage,
      simulateOrderProgress,

      savedProfiles,
      saveCurrentAsProfile,
      loadSavedProfile,
      deleteSavedProfile
    }),
    [
      lang,
      setLang,
      t,
      role,
      activeStep,
      setActiveStep,
      syncActiveStepFromRoute,
      maxReachedWizardStep,
      lastWizardStep,
      wizardEntryUrl,
      wizardEntryOrigin,
      exitWizardToEntry,
      registerStepValidator,
      validateWizardStep,
      homepageConfig,
      fabricPickerState,
      editingCartItemId,
      fabrics,
      garments,
      libraries,
      shopSettings,
      refreshCatalog,
      selectedShopFabric,
      activeGarment,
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
      appliedPromoCode,
      promoDiscount,
      paymentMethod,
      orders,
      latestCreatedOrder,
      activeTrackingId,
      savedProfiles
    ]
  );

  return (
    <TailorContext.Provider value={contextValue}>
      {children}
    </TailorContext.Provider>
  );
};

export const useTailor = () => {
  const context = useContext(TailorContext);
  if (!context) {
    throw new Error('useTailor must be used within a TailorProvider');
  }
  return context;
};
