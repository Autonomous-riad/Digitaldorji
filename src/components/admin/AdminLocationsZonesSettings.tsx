import React, { useEffect, useMemo, useState } from 'react';
import { adminApi } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useTailor } from '../../context/TailorContext';
import { hasPermission } from '../../utils/permissions';
import { toBengaliNumerals } from '../../utils/currency';
import { NumericInput } from '../common/NumericInput';
import { ModalShell } from '../common/ModalShell';
import { FreePickupZone } from '../../types/tailor';
import { BANGLADESH_64_DISTRICTS, getDistrictById, getThanasForDistrict } from '../../data/bangladeshGeo';
import {
  DEFAULT_FREE_PICKUP_ZONES,
  DEFAULT_SHOP_LAT,
  DEFAULT_SHOP_LNG,
  calculateHaversineDistanceKm,
} from '../../utils/geoDistance';
import { StoreFreeZoneMap, StoreFreeZoneSelection, MapFocusTarget } from '../maps/StoreFreeZoneMap';
import { AdminCodDistrictsCard } from './AdminCodDistrictsCard';
import { AdminShopFabricAdvanceCard } from './AdminShopFabricAdvanceCard';
import { AdminServiceAreaControlCard } from './AdminServiceAreaControlCard';
import { AdminMapsQuotaCard } from './AdminMapsQuotaCard';
import { resolveEffectiveCodAllowedDistricts } from '../../utils/codEligibility';
import { resolveEffectiveAreaAvailabilityConfig } from '../../utils/areaAvailability';
import { resolveAdvancePaymentRules } from '../../utils/shopFabricAdvance';
import { DELIVERY_FEE_CONFIG } from '../../config/deliveryFees';
import { toast } from 'sonner';
import {
  MapPin,
  Clock,
  Save,
  CheckCircle2,
  Plus,
  Trash2,
  RotateCcw,
  Edit3,
  Check,
  Navigation,
  Compass,
  ShieldAlert,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  Ban,
  CreditCard,
  Info,
} from 'lucide-react';

const FEE_AND_DAY_FIELDS = [
  'standardDays',
  'expressDays',
  'urgentDays',
  'expressFee',
  'urgentFee',
  'expressMarkupPercent',
  'alterationWindowDays',
  'freePickupMinAmount',
  'localPickupFee',
  'chattogramCityDeliveryFee',
  'dhakaDeliveryFee',
  'nationwideCourierFee',
] as const;

type ZoneSettingsTab = 'local_zones' | 'fees' | 'availability' | 'cod';
const VALID_ZONE_SUB_TABS: readonly ZoneSettingsTab[] = ['local_zones', 'fees', 'availability', 'cod'];

function readInitialZoneSubTab(): ZoneSettingsTab {
  if (typeof window === 'undefined') return 'local_zones';
  try {
    const param = new URLSearchParams(window.location.search).get('zoneTab') as ZoneSettingsTab | null;
    if (param && VALID_ZONE_SUB_TABS.includes(param)) return param;
  } catch {
    // Ignore malformed query
  }
  return 'local_zones';
}

interface AdminLocationsZonesSettingsProps {
  onSettingsSaved?: (savedSettings: any) => void;
  onDirtyChange?: (dirty: boolean) => void;
}

export const AdminLocationsZonesSettings: React.FC<AdminLocationsZonesSettingsProps> = ({
  onSettingsSaved,
  onDirtyChange,
}) => {
  const { user } = useAuth();
  const { lang, t, updateShopSettingsState } = useTailor();
  const canEdit = hasPermission(user, 'settings', 'edit');

  const isBn = lang === 'bn';
  const fmtNum = (val: number | string) => (isBn ? toBengaliNumerals(val) : String(val));

  const [settings, setSettings] = useState<any>(null);
  const [savedSnapshot, setSavedSnapshot] = useState<string>('');
  const [savedSettingsObj, setSavedSettingsObj] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);

  // Unified 4-tab switcher (URL-synced) & collapsible forms
  const [activeSubTab, setActiveSubTab] = useState<ZoneSettingsTab>(() => readInitialZoneSubTab());
  const [addZoneOpen, setAddZoneOpen] = useState(false);
  const [pendingDeleteZone, setPendingDeleteZone] = useState<FreePickupZone | null>(null);
  const [confirmRestoreDefaults, setConfirmRestoreDefaults] = useState(false);
  const [manualCoordsOpen, setManualCoordsOpen] = useState(false);
  const [addressSyncedFromMap, setAddressSyncedFromMap] = useState(false);

  const handleSwitchSubTab = (tab: ZoneSettingsTab) => {
    setActiveSubTab(tab);
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('zoneTab', tab);
      window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
    } catch {
      // Ignore history errors in restricted frames
    }
  };

  // Interactive coverage preview selection & inline editor state
  const [selectedZoneId, setSelectedZoneId] = useState<string | null>(null);
  const [editingZoneId, setEditingZoneId] = useState<string | null>(null);
  const [mapFocusTarget, setMapFocusTarget] = useState<MapFocusTarget | null>(null);

  // Add new zone form state
  const [newZoneNameEn, setNewZoneNameEn] = useState('');
  const [newZoneNameBn, setNewZoneNameBn] = useState('');
  const [newZoneDistrictId, setNewZoneDistrictId] = useState('chattogram');
  const [newZoneThanaId, setNewZoneThanaId] = useState('oxygen_bayazid');
  const [newZoneCustomFee, setNewZoneCustomFee] = useState<string>('');
  const [newZoneRadiusKm, setNewZoneRadiusKm] = useState<number>(1.0);
  const [newZoneLat, setNewZoneLat] = useState<string>('');
  const [newZoneLng, setNewZoneLng] = useState<string>('');
  const [zoneError, setZoneError] = useState('');

  const buildSnapshotKey = (raw: any): string => {
    if (!raw) return '';
    try {
      return JSON.stringify({
        shopArea: raw.shopArea ?? '',
        address: raw.address ?? '',
        shopLat: raw.shopLat ?? DEFAULT_SHOP_LAT,
        shopLng: raw.shopLng ?? DEFAULT_SHOP_LNG,
        pickupServiceRadiusKm: raw.pickupServiceRadiusKm ?? 3.0,
        freePickupZones: Array.isArray(raw.freePickupZones) ? raw.freePickupZones : [],
        standardDays: raw.standardDays ?? 4,
        expressDays: raw.expressDays ?? 2,
        urgentDays: raw.urgentDays ?? 1,
        expressFee: raw.expressFee ?? 250,
        urgentFee: raw.urgentFee ?? 500,
        expressMarkupPercent: raw.expressMarkupPercent ?? 30,
        alterationEnabled: raw.alterationEnabled !== false,
        alterationWindowDays: raw.alterationWindowDays ?? 7,
        freeDeliveryAbove:
          raw.freeDeliveryAbove === undefined
            ? DELIVERY_FEE_CONFIG.freeDeliveryAbove
            : raw.freeDeliveryAbove,
        localPickupFee: raw.localPickupFee ?? DELIVERY_FEE_CONFIG.tailoringPickupFee,
        chattogramCityDeliveryFee: raw.chattogramCityDeliveryFee ?? DELIVERY_FEE_CONFIG.chattogramLocalFee,
        dhakaDeliveryFee: raw.dhakaDeliveryFee ?? DELIVERY_FEE_CONFIG.dhakaFee,
        nationwideCourierFee: raw.nationwideCourierFee ?? DELIVERY_FEE_CONFIG.outsideDhakaChattogramFee,
        codAllowedDistricts: resolveEffectiveCodAllowedDistricts(raw.codAllowedDistricts),
        ...(() => {
          const areaCfg = resolveEffectiveAreaAvailabilityConfig(raw);
          return {
            disabledDistricts: areaCfg.disabledDistricts,
            disabledThanas: areaCfg.disabledThanas,
            disabledLocalZoneIds: areaCfg.disabledLocalZoneIds,
            disabledAreaNoticeEn: areaCfg.disabledAreaNoticeEn,
            disabledAreaNoticeBn: areaCfg.disabledAreaNoticeBn,
          };
        })(),
        ...(() => {
          const advRules = resolveAdvancePaymentRules(raw);
          return {
            shopFabricAdvanceEnabled: advRules.shopFabric.enabled,
            shopFabricAdvancePercent: advRules.shopFabric.percent,
            advancePaymentRules: advRules,
          };
        })(),
        mapsQuotaEnabled: raw.mapsQuotaEnabled !== false,
        mapsDailyGlobalLimit:
          typeof raw.mapsDailyGlobalLimit === 'number' && Number.isFinite(raw.mapsDailyGlobalLimit)
            ? raw.mapsDailyGlobalLimit
            : 300,
        mapsDailyPerUserLimit:
          typeof raw.mapsDailyPerUserLimit === 'number' && Number.isFinite(raw.mapsDailyPerUserLimit)
            ? raw.mapsDailyPerUserLimit
            : 7,
      });
    } catch {
      return '';
    }
  };

  const fetchSettings = async () => {
    setLoading(true);
    try {
      const res = await adminApi.getSettings();
      const loaded = res.settings || {};
      if (!Array.isArray(loaded.freePickupZones)) {
        loaded.freePickupZones = DEFAULT_FREE_PICKUP_ZONES;
      }
      setSettings(loaded);
      setSavedSettingsObj(loaded);
      setSavedSnapshot(buildSnapshotKey(loaded));
      updateShopSettingsState(loaded);
      if (loaded.freePickupZones.length > 0 && !selectedZoneId) {
        setSelectedZoneId(loaded.freePickupZones[0].id);
      }
    } catch (err) {
      console.error('Failed to load locations & delivery settings:', err);
      toast.error(t('Could not load location settings.', 'লোকেশন সেটিংস লোড করা যায়নি।'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSettings();
  }, []);

  const hasUnsavedChanges = useMemo(() => {
    if (!settings || !savedSnapshot) return false;
    return buildSnapshotKey(settings) !== savedSnapshot;
  }, [settings, savedSnapshot]);

  useEffect(() => {
    onDirtyChange?.(hasUnsavedChanges);
  }, [hasUnsavedChanges, onDirtyChange]);

  useEffect(() => {
    return () => {
      onDirtyChange?.(false);
    };
  }, [onDirtyChange]);

  const shopLat =
    typeof settings?.shopLat === 'number' && Number.isFinite(settings.shopLat)
      ? settings.shopLat
      : DEFAULT_SHOP_LAT;
  const shopLng =
    typeof settings?.shopLng === 'number' && Number.isFinite(settings.shopLng)
      ? settings.shopLng
      : DEFAULT_SHOP_LNG;
  const serviceRadiusKm =
    typeof settings?.pickupServiceRadiusKm === 'number' && settings.pickupServiceRadiusKm > 0
      ? settings.pickupServiceRadiusKm
      : 3.0;

  const currentFreeZones: FreePickupZone[] = Array.isArray(settings?.freePickupZones)
    ? settings.freePickupZones
    : DEFAULT_FREE_PICKUP_ZONES;

  const normalizeSettingsBeforeSave = (raw: any) => {
    const next = { ...raw };
    const nextShopLat =
      typeof next.shopLat === 'number' && Number.isFinite(next.shopLat)
        ? Number(next.shopLat.toFixed(6))
        : DEFAULT_SHOP_LAT;
    const nextShopLng =
      typeof next.shopLng === 'number' && Number.isFinite(next.shopLng)
        ? Number(next.shopLng.toFixed(6))
        : DEFAULT_SHOP_LNG;
    next.shopLat = nextShopLat;
    next.shopLng = nextShopLng;

    for (const key of FEE_AND_DAY_FIELDS) {
      if (next[key] === '' || next[key] === null || next[key] === undefined) {
        next[key] = 0;
      } else {
        const parsed = Number(next[key]);
        next[key] = Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
      }
    }
    next.alterationEnabled = next.alterationEnabled !== false;
    next.alterationWindowDays = Math.min(30, Math.max(0, Math.round(Number(next.alterationWindowDays ?? 7))));
    if (next.pickupServiceRadiusKm === '' || next.pickupServiceRadiusKm === null || next.pickupServiceRadiusKm === undefined) {
      next.pickupServiceRadiusKm = 0.5;
    } else {
      const r = Number(next.pickupServiceRadiusKm);
      next.pickupServiceRadiusKm = Number.isFinite(r) ? Math.min(25, Math.max(0.5, r)) : 3.0;
    }
    if (Array.isArray(next.freePickupZones)) {
      next.freePickupZones = next.freePickupZones.map((z: FreePickupZone) => {
        const hasCustomFee =
          z.customFee !== undefined &&
          z.customFee !== null &&
          (z.customFee as unknown) !== '' &&
          Number.isFinite(Number(z.customFee));
        const feeVal = hasCustomFee ? Math.max(0, Number(z.customFee)) : undefined;
        const radVal =
          z.zoneRadiusKm === undefined || z.zoneRadiusKm === null || Number.isNaN(Number(z.zoneRadiusKm))
            ? 1.0
            : Math.min(25, Math.max(0.2, Number(z.zoneRadiusKm)));
        const distVal =
          typeof z.lat === 'number' && typeof z.lng === 'number'
            ? calculateHaversineDistanceKm(nextShopLat, nextShopLng, z.lat, z.lng)
            : z.approxDistanceKm;
        const cleanedZone: FreePickupZone = {
          ...z,
          zoneRadiusKm: radVal,
          ...(typeof distVal === 'number' ? { approxDistanceKm: distVal } : {}),
        };
        if (feeVal !== undefined) {
          cleanedZone.customFee = feeVal;
        } else {
          delete cleanedZone.customFee;
        }
        return cleanedZone;
      });
    }
    next.codAllowedDistricts = resolveEffectiveCodAllowedDistricts(next.codAllowedDistricts);
    const resolvedAreaCfg = resolveEffectiveAreaAvailabilityConfig(next);
    next.disabledDistricts = resolvedAreaCfg.disabledDistricts;
    next.disabledThanas = resolvedAreaCfg.disabledThanas;
    next.disabledLocalZoneIds = resolvedAreaCfg.disabledLocalZoneIds;
    next.disabledAreaNoticeEn = resolvedAreaCfg.disabledAreaNoticeEn;
    next.disabledAreaNoticeBn = resolvedAreaCfg.disabledAreaNoticeBn;
    const resolvedAdvRules = resolveAdvancePaymentRules(next);
    next.advancePaymentRules = resolvedAdvRules;
    next.shopFabricAdvanceEnabled = resolvedAdvRules.shopFabric.enabled;
    next.shopFabricAdvancePercent = resolvedAdvRules.shopFabric.percent;
    next.mapsQuotaEnabled = next.mapsQuotaEnabled !== false;
    const rawGlobalQuota = Number(next.mapsDailyGlobalLimit);
    next.mapsDailyGlobalLimit = Number.isFinite(rawGlobalQuota)
      ? Math.max(20, Math.min(10000, Math.round(rawGlobalQuota)))
      : 300;
    const rawPerUserQuota = Number(next.mapsDailyPerUserLimit);
    next.mapsDailyPerUserLimit = Number.isFinite(rawPerUserQuota)
      ? Math.max(1, Math.min(100, Math.round(rawPerUserQuota)))
      : 7;
    return next;
  };

  const handleNumericDraftChange = (field: string, rawValue: string) => {
    if (!canEdit) return;
    if (rawValue === '') {
      setSettings((prev: any) => ({ ...prev, [field]: '' }));
      return;
    }
    const parsed = Number(rawValue);
    if (!Number.isFinite(parsed)) return;
    setSettings((prev: any) => ({ ...prev, [field]: Math.max(0, parsed) }));
  };

  const handleNumericBlur = (field: string) => {
    if (!canEdit) return;
    setSettings((prev: any) => {
      const val = prev?.[field];
      if (val === '' || val === null || val === undefined || !Number.isFinite(Number(val))) {
        return { ...prev, [field]: 0 };
      }
      return { ...prev, [field]: Math.max(0, Number(val)) };
    });
  };

  const isZeroSetting = (val: unknown) => val !== '' && val !== null && val !== undefined && Number(val) === 0;

  const buildScopedSavePayload = (raw: any) => {
    const normalized = normalizeSettingsBeforeSave(raw);
    return {
      shopArea: normalized.shopArea,
      ...(addressSyncedFromMap && typeof normalized.address === 'string' && normalized.address.trim()
        ? { address: normalized.address.trim() }
        : {}),
      shopLat: normalized.shopLat,
      shopLng: normalized.shopLng,
      pickupServiceRadiusKm: normalized.pickupServiceRadiusKm,
      freePickupZones: normalized.freePickupZones,
      standardDays: normalized.standardDays,
      expressDays: normalized.expressDays,
      urgentDays: normalized.urgentDays,
      expressFee: normalized.expressFee,
      urgentFee: normalized.urgentFee,
      expressMarkupPercent: normalized.expressMarkupPercent,
      alterationEnabled: normalized.alterationEnabled,
      alterationWindowDays: normalized.alterationWindowDays,
      freeDeliveryAbove:
        normalized.freeDeliveryAbove === null ||
        normalized.freeDeliveryAbove === '' ||
        Number(normalized.freeDeliveryAbove) === 0
          ? null
          : Math.max(0, Number(normalized.freeDeliveryAbove)),
      freePickupMinAmount:
        normalized.freeDeliveryAbove === null ||
        normalized.freeDeliveryAbove === '' ||
        Number(normalized.freeDeliveryAbove) === 0
          ? 0
          : Math.max(0, Number(normalized.freeDeliveryAbove)),
      localPickupFee: normalized.localPickupFee,
      chattogramCityDeliveryFee: normalized.chattogramCityDeliveryFee,
      dhakaDeliveryFee: normalized.dhakaDeliveryFee,
      nationwideCourierFee: normalized.nationwideCourierFee,
      codAllowedDistricts: normalized.codAllowedDistricts,
      disabledDistricts: normalized.disabledDistricts,
      disabledThanas: normalized.disabledThanas,
      disabledLocalZoneIds: normalized.disabledLocalZoneIds,
      disabledAreaNoticeEn: normalized.disabledAreaNoticeEn,
      disabledAreaNoticeBn: normalized.disabledAreaNoticeBn,
      shopFabricAdvanceEnabled: normalized.shopFabricAdvanceEnabled,
      shopFabricAdvancePercent: normalized.shopFabricAdvancePercent,
      advancePaymentRules: normalized.advancePaymentRules,
      mapsQuotaEnabled: normalized.mapsQuotaEnabled,
      mapsDailyGlobalLimit: normalized.mapsDailyGlobalLimit,
      mapsDailyPerUserLimit: normalized.mapsDailyPerUserLimit,
    };
  };

  const validateZonesList = (zones: FreePickupZone[]): string | null => {
    const seen = new Set<string>();
    for (const z of zones) {
      const en = String(z.nameEn || '').trim();
      const bn = String(z.nameBn || '').trim();
      if (!en && !bn) {
        return t('Every zone must have a name.', 'প্রতিটি জোনের একটি নাম থাকা আবশ্যক।');
      }
      const distKey = String(z.districtId || 'chattogram').trim().toLowerCase();
      const enKey = `${distKey}::en::${(en || bn).toLowerCase()}`;
      const bnKey = `${distKey}::bn::${(bn || en).toLowerCase()}`;
      if (seen.has(enKey) || seen.has(bnKey)) {
        return t(
          `Duplicate zone name "${en || bn}" found in the same district.`,
          `একই জেলায় "${bn || en}" নামের জোন একাধিকবার রয়েছে।`
        );
      }
      seen.add(enKey);
      seen.add(bnKey);

      const hasLat = z.lat !== undefined && z.lat !== null && String(z.lat).trim() !== '';
      const hasLng = z.lng !== undefined && z.lng !== null && String(z.lng).trim() !== '';
      if (hasLat !== hasLng) {
        return t(
          `Zone "${en || bn}" needs both latitude and longitude together.`,
          `"${bn || en}" জোনে অক্ষাংশ ও দ্রাঘিমাংশ একসাথে দিতে হবে।`
        );
      }
      if (hasLat && hasLng) {
        const latNum = Number(z.lat);
        const lngNum = Number(z.lng);
        if (
          !Number.isFinite(latNum) ||
          !Number.isFinite(lngNum) ||
          latNum < -90 ||
          latNum > 90 ||
          lngNum < -180 ||
          lngNum > 180
        ) {
          return t(
            `Zone "${en || bn}" has invalid GPS coordinates.`,
            `"${bn || en}" জোনের অক্ষাংশ বা দ্রাঘিমাংশ সঠিক সীমায় নেই।`
          );
        }
      }
    }
    return null;
  };

  const handleSave = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!canEdit) return;
    const scopedPayload = buildScopedSavePayload(settings);
    const zoneValidationError = validateZonesList(scopedPayload.freePickupZones || []);
    if (zoneValidationError) {
      toast.error(zoneValidationError);
      return;
    }
    setSaving(true);
    setSavedSuccess(false);
    try {
      const res = await adminApi.updateSettings(scopedPayload);
      const saved = res?.settings || { ...settings, ...scopedPayload };
      setSettings(saved);
      setSavedSettingsObj(saved);
      setSavedSnapshot(buildSnapshotKey(saved));
      setAddressSyncedFromMap(false);
      updateShopSettingsState(saved);
      onSettingsSaved?.(saved);
      setSavedSuccess(true);
      toast.success(t('Locations, zones & delivery fees saved live.', 'লোকেশন, জোন ও ডেলিভারি চার্জ সংরক্ষিত হয়েছে।'));
      setTimeout(() => setSavedSuccess(false), 4000);
    } catch (err: any) {
      console.error('Failed to save location & fee settings:', err);
      toast.error(err?.message || t('Failed to save location settings.', 'লোকেশন সেটিংস সংরক্ষণ করা যায়নি।'));
    } finally {
      setSaving(false);
    }
  };

  const handleDiscardChanges = () => {
    if (!savedSettingsObj) return;
    setSettings(savedSettingsObj);
    setEditingZoneId(null);
    setConfirmRestoreDefaults(false);
    setAddressSyncedFromMap(false);
    toast.info(t('Unsaved changes discarded.', 'অসংরক্ষিত পরিবর্তন বাতিল করা হয়েছে।'));
  };

  const handleToggleZone = (zoneId: string) => {
    if (!canEdit) return;
    const nextZones = currentFreeZones.map((z) =>
      z.id === zoneId ? { ...z, enabled: !z.enabled } : z
    );
    setSettings((prev: any) => ({ ...prev, freePickupZones: nextZones }));
  };

  const handleConfirmRemoveZone = () => {
    if (!canEdit || !pendingDeleteZone) return;
    const zoneId = pendingDeleteZone.id;
    const nextZones = currentFreeZones.filter((z) => z.id !== zoneId);
    setSettings((prev: any) => ({
      ...prev,
      freePickupZones: nextZones,
      disabledLocalZoneIds: Array.isArray(prev?.disabledLocalZoneIds)
        ? prev.disabledLocalZoneIds.filter((id: string) => id !== zoneId)
        : [],
    }));
    if (selectedZoneId === zoneId) setSelectedZoneId(nextZones[0]?.id || null);
    if (editingZoneId === zoneId) setEditingZoneId(null);
    setPendingDeleteZone(null);
    toast.info(
      t(
        'Zone removed from draft. Click Save to apply live.',
        'জোন তালিকা থেকে সরানো হয়েছে — কার্যকর করতে সংরক্ষণ করুন।'
      )
    );
  };

  const handleUpdateZoneField = (zoneId: string, patch: Partial<FreePickupZone>) => {
    if (!canEdit) return;
    const nextZones = currentFreeZones.map((z) => {
      if (z.id !== zoneId) return z;
      const updated = { ...z, ...patch };
      if (typeof updated.lat === 'number' && typeof updated.lng === 'number' && patch.approxDistanceKm === undefined) {
        updated.approxDistanceKm = calculateHaversineDistanceKm(shopLat, shopLng, updated.lat, updated.lng);
      }
      return updated;
    });
    setSettings((prev: any) => ({ ...prev, freePickupZones: nextZones }));
  };

  const handleRestoreDefaultZones = () => {
    if (!canEdit) return;
    setZoneError('');
    setEditingZoneId(null);
    setConfirmRestoreDefaults(false);
    setSettings((prev: any) => ({ ...prev, freePickupZones: DEFAULT_FREE_PICKUP_ZONES }));
    setSelectedZoneId(DEFAULT_FREE_PICKUP_ZONES[0]?.id || null);
    toast.info(
      t(
        'Oxygen defaults loaded. Click Save to apply live.',
        'অক্সিজেন ডিফল্ট জোন লোড হয়েছে — কার্যকর করতে সংরক্ষণ করুন।'
      )
    );
  };

  const handleDistrictChangeForNewZone = (districtId: string) => {
    setNewZoneDistrictId(districtId);
    const thanas = getThanasForDistrict(districtId);
    setNewZoneThanaId(thanas[0]?.id || '');
  };

  const handleAddZone = () => {
    if (!canEdit) return;
    const cleanEn = newZoneNameEn.trim();
    const cleanBn = newZoneNameBn.trim();
    if (!cleanEn && !cleanBn) {
      setZoneError(t('Please enter an area name.', 'অনুগ্রহ করে এলাকার নাম লিখুন।'));
      return;
    }
    const finalEn = cleanEn || cleanBn;
    const finalBn = cleanBn || cleanEn;

    // Duplicate name check within the same district
    const duplicate = currentFreeZones.some((z) => {
      if ((z.districtId || 'chattogram').toLowerCase() !== newZoneDistrictId.toLowerCase()) {
        return false;
      }
      return (
        String(z.nameEn || '').trim().toLowerCase() === finalEn.toLowerCase() ||
        String(z.nameBn || '').trim().toLowerCase() === finalBn.toLowerCase()
      );
    });
    if (duplicate) {
      setZoneError(
        t(
          `"${finalEn}" already exists in this district.`,
          `এই জেলায় "${finalBn}" জোনটি ইতিমধ্যেই যুক্ত আছে।`
        )
      );
      return;
    }

    // Strict paired & range-checked coordinates
    const hasLatText = newZoneLat.trim() !== '';
    const hasLngText = newZoneLng.trim() !== '';
    if (hasLatText !== hasLngText) {
      setZoneError(
        t(
          'Please enter both Latitude and Longitude, or leave both blank.',
          'অক্ষাংশ ও দ্রাঘিমাংশ একসাথে দিন অথবা দুটোই খালি রাখুন।'
        )
      );
      return;
    }

    let parsedLat: number | undefined = undefined;
    let parsedLng: number | undefined = undefined;
    if (hasLatText && hasLngText) {
      const latNum = Number(newZoneLat.trim());
      const lngNum = Number(newZoneLng.trim());
      if (
        !Number.isFinite(latNum) ||
        !Number.isFinite(lngNum) ||
        latNum < -90 ||
        latNum > 90 ||
        lngNum < -180 ||
        lngNum > 180
      ) {
        setZoneError(
          t(
            'Enter valid coordinates (Latitude -90 to 90, Longitude -180 to 180).',
            'সঠিক অক্ষাংশ (-৯০ থেকে ৯০) ও দ্রাঘিমাংশ (-১৮০ থেকে ১৮০) দিন।'
          )
        );
        return;
      }
      parsedLat = Number(latNum.toFixed(6));
      parsedLng = Number(lngNum.toFixed(6));
    }

    const computedDist =
      parsedLat !== undefined && parsedLng !== undefined
        ? calculateHaversineDistanceKm(shopLat, shopLng, parsedLat, parsedLng)
        : undefined;

    const slug = finalEn.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
    const id = `custom_${slug || Date.now()}_${Date.now().toString(36).slice(-4)}`;
    const parsedCustomFee =
      newZoneCustomFee.trim() !== '' && Number.isFinite(Number(newZoneCustomFee))
        ? Math.max(0, Number(newZoneCustomFee))
        : undefined;
    const nextZone: FreePickupZone = {
      id,
      nameEn: finalEn,
      nameBn: finalBn,
      districtId: newZoneDistrictId,
      thanaId: newZoneThanaId,
      enabled: true,
      ...(parsedCustomFee !== undefined ? { customFee: parsedCustomFee } : {}),
      zoneRadiusKm: Math.min(25, Math.max(0.2, Number(newZoneRadiusKm) || 1.0)),
      ...(parsedLat !== undefined ? { lat: parsedLat } : {}),
      ...(parsedLng !== undefined ? { lng: parsedLng } : {}),
      ...(computedDist !== undefined ? { approxDistanceKm: computedDist } : {}),
    };

    setSettings((prev: any) => ({
      ...prev,
      freePickupZones: [...currentFreeZones, nextZone],
    }));
    setSelectedZoneId(id);
    setNewZoneNameEn('');
    setNewZoneNameBn('');
    setNewZoneCustomFee('');
    setNewZoneRadiusKm(1.0);
    setNewZoneLat('');
    setNewZoneLng('');
    setZoneError('');
    setAddZoneOpen(false);
    toast.success(
      t(
        `Added "${finalEn}" to draft. Save changes to publish.`,
        `"${finalBn}" তালিকায় যোগ হয়েছে — কার্যকর করতে সংরক্ষণ করুন।`
      )
    );
  };

  const handleAdminMapStoreMove = (sel: StoreFreeZoneSelection) => {
    if (!canEdit) return;
    if (sel.source === 'place_autocomplete' && sel.formattedAddress) {
      setAddressSyncedFromMap(true);
    }
    setSettings((prev: any) => {
      if (!prev) return prev;
      return {
        ...prev,
        shopLat: sel.lat,
        shopLng: sel.lng,
        ...(sel.source === 'place_autocomplete' && sel.displayName ? { shopArea: sel.displayName } : {}),
        ...(sel.source === 'place_autocomplete' && sel.formattedAddress ? { address: sel.formattedAddress } : {}),
      };
    });
  };

  const handleSelectZone = (zoneId: string, panToZone = false) => {
    setSelectedZoneId(zoneId);
    if (!panToZone) return;
    const zone = currentFreeZones.find((z) => z.id === zoneId);
    if (zone && typeof zone.lat === 'number' && Number.isFinite(zone.lat) && typeof zone.lng === 'number' && Number.isFinite(zone.lng)) {
      setMapFocusTarget((prev) => ({
        lat: zone.lat as number,
        lng: zone.lng as number,
        zoom: 14,
        seq: (prev?.seq || 0) + 1,
      }));
    }
  };

  const effectiveLocalDeliveryFee = Math.max(0, Number(settings?.localPickupFee) || 0);

  const getZoneEffectiveFee = (zone: FreePickupZone) => {
    const hasCustom =
      zone.customFee !== undefined &&
      zone.customFee !== null &&
      String(zone.customFee) !== '' &&
      Number.isFinite(Number(zone.customFee));
    const fee = hasCustom ? Math.max(0, Number(zone.customFee)) : effectiveLocalDeliveryFee;
    return { fee, hasCustom };
  };

  const selectedNode = useMemo(() => {
    const zone = currentFreeZones.find((z) => z.id === selectedZoneId) || currentFreeZones[0];
    if (!zone) return null;
    const distKm =
      typeof zone.lat === 'number' && typeof zone.lng === 'number'
        ? calculateHaversineDistanceKm(shopLat, shopLng, zone.lat, zone.lng)
        : typeof zone.approxDistanceKm === 'number'
        ? zone.approxDistanceKm
        : 1.5;
    const { fee: effectiveFee, hasCustom } = getZoneEffectiveFee(zone);
    return {
      zone,
      distKm,
      withinRadius: distKm <= serviceRadiusKm,
      effectiveFee,
      hasCustom,
      isFree: zone.enabled !== false && effectiveFee === 0,
    };
  }, [currentFreeZones, selectedZoneId, shopLat, shopLng, serviceRadiusKm, effectiveLocalDeliveryFee]);

  if (loading || !settings) {
    return (
      <div className="p-8 text-center text-xs font-semibold text-[#475569]">
        {t('Loading location & fee configuration...', 'লোকেশন ও চার্জ কনফিগারেশন লোড হচ্ছে...')}
      </div>
    );
  }

  const showLocalZones = activeSubTab === 'local_zones';
  const showFees = activeSubTab === 'fees';
  const showAvailability = activeSubTab === 'availability';
  const showCod = activeSubTab === 'cod';

  const freeZoneCount = currentFreeZones.filter(
    (z) => z.enabled !== false && getZoneEffectiveFee(z).fee === 0
  ).length;
  const customFeeZoneCount = currentFreeZones.filter(
    (z) => z.enabled !== false && getZoneEffectiveFee(z).hasCustom
  ).length;
  const codEnabledDistrictCount = resolveEffectiveCodAllowedDistricts(settings?.codAllowedDistricts).length;
  const effectiveAreaCfg = resolveEffectiveAreaAvailabilityConfig(settings);
  const disabledAreasTotalCount =
    effectiveAreaCfg.disabledDistricts.length +
    effectiveAreaCfg.disabledThanas.length +
    effectiveAreaCfg.disabledLocalZoneIds.length;

  const subTabMeta: Record<ZoneSettingsTab, { hintEn: string; hintBn: string }> = {
    local_zones: {
      hintEn: 'Set your workshop GPS pin, free sample pickup radius, and local areas eligible for Local Delivery rates.',
      hintBn: 'আপনার ওয়ার্কশপের পিন, ফ্রি স্যাম্পল পিকআপ সীমা এবং লোকাল ডেলিভারি জোন এখান থেকে নির্ধারণ করুন।',
    },
    fees: {
      hintEn: 'Control 3-tier delivery charges (applied to both Tailoring and Ready-Made) plus custom stitching turnaround and Express/Urgent fees.',
      hintBn: '৩-স্তরের ডেলিভারি চার্জ (সেলাই ও রেডিমেড উভয়ের জন্য) এবং কাস্টম সেলাইয়ের সময় ও এক্সপ্রেস/আর্জেন্ট চার্জ নির্ধারণ করুন।',
    },
    availability: {
      hintEn: 'Turn off any of the 64 districts, specific thanas, or local zones to completely block checkout and map pinning there.',
      hintBn: '৬৪ জেলা, নির্দিষ্ট থানা বা লোকাল জোন বন্ধ করলে সেসব এলাকায় কোনো অর্ডার বা ম্যাপ পিন করা যাবে না।',
    },
    cod: {
      hintEn: 'Choose advance payment rules for orders and decide which districts allow Cash on Delivery (COD).',
      hintBn: 'অর্ডারের অগ্রিম পেমেন্টের নিয়ম এবং কোন কোন জেলায় ক্যাশ অন ডেলিভারি (COD) চালু থাকবে তা নির্ধারণ করুন।',
    },
  };

  return (
    <div className="space-y-5 pb-4">
      {!canEdit && (
        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0" />
          <span>
            {t(
              'View-only access: You can inspect pickup zones and delivery rates, but Settings Edit permission is required to save changes.',
              'শুধুমাত্র দেখার অনুমতি: আপনি জোন ও ডেলিভারি চার্জ দেখতে পারবেন, তবে পরিবর্তনের জন্য সেটিংস এডিট অনুমতি প্রয়োজন।'
            )}
          </span>
        </div>
      )}

      {/* Clean Mobile-First 4-Tab Sub-Navigation (Zero-pill, URL-synced) */}
      <div className="bg-[#FCFBF8] p-2 rounded-2xl border border-[#DCE0E6] space-y-2.5">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-1.5">
          {[
            {
              id: 'local_zones' as const,
              icon: Compass,
              label: t('Local Zones & Map', 'লোকাল জোন ও ম্যাপ'),
              meta: t(`${currentFreeZones.length} zones`, `${fmtNum(currentFreeZones.length)}টি জোন`),
              metaTone: 'neutral' as const,
            },
            {
              id: 'fees' as const,
              icon: Clock,
              label: t('Delivery Fees & Times', 'চার্জ ও সময়'),
              meta: `৳${fmtNum(settings.localPickupFee ?? 0)} · ৳${fmtNum(settings.chattogramCityDeliveryFee ?? 60)} · ৳${fmtNum(settings.nationwideCourierFee ?? 130)}`,
              metaTone: 'neutral' as const,
            },
            {
              id: 'availability' as const,
              icon: Ban,
              label: t('Blocked Areas', 'বন্ধ এলাকা'),
              meta:
                disabledAreasTotalCount > 0
                  ? `${fmtNum(disabledAreasTotalCount)} ${t('blocked', 'টি বন্ধ')}`
                  : t('All open', 'সব চালু'),
              metaTone: disabledAreasTotalCount > 0 ? ('danger' as const) : ('success' as const),
            },
            {
              id: 'cod' as const,
              icon: CreditCard,
              label: t('Advance & COD', 'অগ্রিম ও COD'),
              meta: t(`${codEnabledDistrictCount}/64 COD`, `${fmtNum(codEnabledDistrictCount)}/${fmtNum(64)} চালু`),
              metaTone: 'neutral' as const,
            },
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeSubTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleSwitchSubTab(tab.id)}
                className={`min-h-[54px] px-3 py-2 rounded-xl flex flex-col justify-center gap-0.5 cursor-pointer transition-colors text-left ${
                  isActive
                    ? 'bg-[#1E293B] text-[#FCFBF8]'
                    : 'bg-[#F6F4EF] text-[#334155] hover:bg-[#EFECE6] hover:text-[#0F172A]'
                }`}
              >
                <span className="flex items-center gap-1.5 text-xs font-bold min-w-0">
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{tab.label}</span>
                </span>
                <span
                  className={`text-[11px] font-mono tabular-nums truncate pl-5 ${
                    isActive
                      ? 'text-[#CBD5E1]'
                      : tab.metaTone === 'danger'
                      ? 'text-rose-700 font-semibold'
                      : tab.metaTone === 'success'
                      ? 'text-emerald-700 font-semibold'
                      : 'text-[#64748B]'
                  }`}
                >
                  {tab.meta}
                </span>
              </button>
            );
          })}
        </div>

        {/* Plain-Language Helper Banner for Active Sub-Tab */}
        <div className="px-3 py-2 rounded-xl bg-[#F6F4EF] border border-[#E5E2DC] flex items-start gap-2 text-xs text-[#475569]">
          <Info className="w-4 h-4 text-[#1E293B] shrink-0 mt-0.5" />
          <span>{t(subTabMeta[activeSubTab].hintEn, subTabMeta[activeSubTab].hintBn)}</span>
        </div>
      </div>

      {/* Sub-Tab 1: Interactive Coverage Map & Radius */}
      {showLocalZones && (
      <div className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-4 sm:p-5 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#DCE0E6]">
          <div>
            <h2 className="text-sm sm:text-base font-bold text-[#0F172A] flex items-center gap-2">
              <Compass className="w-4 h-4 text-[#1E293B]" />
              <span>{t('Service Radius & Pickup Zone Coverage', 'সার্ভিস রেডিয়াস ও পিকআপ জোন কভারেজ')}</span>
            </h2>
            <p className="text-xs text-[#475569] mt-0.5">
              {t(
                'Search or drag the store pin, adjust the green service radius, or click any saved zone marker on Google Maps to inspect distance and custom fees.',
                'গুগল ম্যাপে স্টোরের পিন সরান, সবুজ সার্ভিস রেডিয়াস নির্ধারণ করুন অথবা যেকোনো জোন পিনে ট্যাপ করে দূরত্ব ও চার্জ দেখুন।'
              )}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            {savedSuccess && (
              <span className="text-xs font-bold text-emerald-700 flex items-center gap-1">
                <CheckCircle2 className="w-4 h-4" />
                <span>{t('Saved Live', 'সংরক্ষিত হয়েছে')}</span>
              </span>
            )}
            {canEdit && !confirmRestoreDefaults && (
              <button
                type="button"
                onClick={() => setConfirmRestoreDefaults(true)}
                className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#EFECE6] hover:bg-[#E4E1DA] text-[#0F172A] text-xs font-semibold border border-[#C5CBD4] flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{t('Restore Oxygen Defaults', 'অক্সিজেন ডিফল্ট')}</span>
              </button>
            )}
          </div>
        </div>

        {canEdit && confirmRestoreDefaults && (
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
            <div className="flex items-start gap-2 text-amber-950 font-semibold">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <span>
                {t(
                  'Replace your current local zones list with the default Oxygen zones? You can still Discard before saving.',
                  'বর্তমান লোকাল জোন তালিকা বদলে অক্সিজেনের ডিফল্ট জোন বসাবেন? সংরক্ষণের আগে বাতিল করার সুযোগ থাকবে।'
                )}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleRestoreDefaultZones}
                className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] text-xs font-semibold cursor-pointer"
              >
                {t('Yes, Load Defaults', 'হ্যাঁ, ডিফল্ট লোড করুন')}
              </button>
              <button
                type="button"
                onClick={() => setConfirmRestoreDefaults(false)}
                className="min-h-[44px] px-3.5 py-2 rounded-xl bg-white hover:bg-[#EFECE6] border border-[#C5CBD4] text-[#334155] text-xs font-semibold cursor-pointer"
              >
                {t('Cancel', 'বাতিল')}
              </button>
            </div>
          </div>
        )}

        {/* 2-Column Split: Live Google Maps Store & Radius Editor + Radius Slider & Zone Inspector */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-7 space-y-3">
            <StoreFreeZoneMap
              mode="admin"
              shopLat={shopLat}
              shopLng={shopLng}
              shopName={settings.shopName || 'Digital Dorji Workshop'}
              radiusKm={serviceRadiusKm}
              zones={currentFreeZones}
              selectedZoneId={selectedZoneId}
              onSelectZone={(id) => handleSelectZone(id, false)}
              focusTarget={mapFocusTarget}
              onSelectLocation={handleAdminMapStoreMove}
              t={t}
              heightClassName="h-[340px] sm:h-[420px]"
            />
          </div>

          <div className="lg:col-span-5 space-y-4">
            {/* Live Adjustable Service Radius Card */}
            <div className="p-4 bg-emerald-50/70 rounded-xl border border-emerald-200 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="text-xs font-bold text-emerald-950 block">
                    {t('Store Service & Free Sample Pickup Radius', 'স্টোর সার্ভিস ও ফ্রি স্যাম্পল পিকআপ রেডিয়াস')}
                  </span>
                  <span className="text-[11px] text-emerald-900/80 block mt-0.5 leading-relaxed">
                    {t(
                      'Sample Pickup is ৳0 Free inside this green circle (outside is blocked). Standard delivery inside this radius uses your Local Delivery Fee.',
                      'এই সবুজ বৃত্তের ভেতরে স্যাম্পল পিকআপ সম্পূর্ণ ফ্রি (৳০) এবং বাইরে বন্ধ থাকবে। সাধারণ ডেলিভারির জন্য লোকাল ডেলিভারি চার্জ প্রযোজ্য হবে।'
                    )}
                  </span>
                </div>
                <span className="text-base font-bold text-emerald-800 font-mono tabular-nums bg-[#FCFBF8] border border-emerald-200 px-2.5 py-1 rounded-lg shrink-0">
                  {fmtNum(serviceRadiusKm.toFixed(1))} {t('km', 'কি.মি.')}
                </span>
              </div>

              <div className="space-y-2">
                <input
                  type="range"
                  min={0.5}
                  max={25}
                  step={0.1}
                  disabled={!canEdit}
                  value={Math.min(25, Math.max(0.5, serviceRadiusKm))}
                  onChange={(e) =>
                    setSettings((prev: any) => ({
                      ...prev,
                      pickupServiceRadiusKm: parseFloat(e.target.value) || 3.0,
                    }))
                  }
                  aria-label={t('Adjust Store Service Radius in km', 'স্টোর সার্ভিস রেডিয়াস নির্ধারণ করুন')}
                  className="w-full accent-emerald-700 cursor-pointer disabled:opacity-50"
                />
                <div className="flex items-center justify-between text-[10px] font-mono text-emerald-900/70 tabular-nums">
                  <span>{fmtNum('0.5')} {t('km', 'কি.মি.')}</span>
                  <span>{fmtNum(5)} {t('km', 'কি.মি.')}</span>
                  <span>{fmtNum(12)} {t('km', 'কি.মি.')}</span>
                  <span>{fmtNum(25)} {t('km', 'কি.মি.')}</span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-emerald-200/70 text-xs">
                <div>
                  <label className="text-[11px] font-semibold text-[#334155] block mb-1">
                    {t('Exact Radius (km)', 'সঠিক রেডিয়াস (কি.মি.)')}
                  </label>
                  <NumericInput
                    disabled={!canEdit}
                    step={0.1}
                    min={0.5}
                    max={25}
                    fallbackOnBlur={3.0}
                    value={serviceRadiusKm}
                    onValueChange={(val) =>
                      setSettings((prev: any) => ({
                        ...prev,
                        pickupServiceRadiusKm: Math.min(25, Math.max(0.5, val || 0.5)),
                      }))
                    }
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-emerald-300 bg-[#FCFBF8] text-xs font-mono font-bold text-[#0F172A] tabular-nums"
                  />
                </div>
                <div className="flex flex-col justify-end">
                  <div className="flex items-center justify-between gap-1 mb-1">
                    <span className="text-[11px] font-semibold text-emerald-950/80">
                      {t('Store Pin Coordinates', 'স্টোর পিন কো-অর্ডিনেট')}
                    </span>
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => setManualCoordsOpen((v) => !v)}
                        className="text-[11px] font-semibold text-emerald-900 underline cursor-pointer"
                      >
                        {manualCoordsOpen ? t('Hide', 'লুকান') : t('Edit', 'এডিট')}
                      </button>
                    )}
                  </div>
                  <span className="min-h-[44px] flex items-center px-3 py-2 rounded-xl bg-[#FCFBF8] border border-emerald-200 text-[11px] font-mono text-[#334155] tabular-nums truncate">
                    {shopLat.toFixed(4)}, {shopLng.toFixed(4)}
                  </span>
                </div>
              </div>

              {canEdit && manualCoordsOpen && (
                <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-emerald-200/70 text-xs">
                  <div>
                    <label className="text-[11px] font-semibold text-[#334155] block mb-1">
                      {t('Shop Latitude', 'দোকানের অক্ষাংশ')}
                    </label>
                    <NumericInput
                      allowNegative
                      step="0.0001"
                      fallbackOnBlur={DEFAULT_SHOP_LAT}
                      value={settings.shopLat ?? DEFAULT_SHOP_LAT}
                      onValueChange={(val) => setSettings({ ...settings, shopLat: val })}
                      className="w-full min-h-[44px] px-3 py-2 bg-[#FCFBF8] border border-emerald-300 rounded-xl text-sm sm:text-xs text-[#0F172A] font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-[#334155] block mb-1">
                      {t('Shop Longitude', 'দোকানের দ্রাঘিমাংশ')}
                    </label>
                    <NumericInput
                      allowNegative
                      step="0.0001"
                      fallbackOnBlur={DEFAULT_SHOP_LNG}
                      value={settings.shopLng ?? DEFAULT_SHOP_LNG}
                      onValueChange={(val) => setSettings({ ...settings, shopLng: val })}
                      className="w-full min-h-[44px] px-3 py-2 bg-[#FCFBF8] border border-emerald-300 rounded-xl text-sm sm:text-xs text-[#0F172A] font-mono tabular-nums"
                    />
                  </div>
                </div>
              )}

              {addressSyncedFromMap && settings.address && (
                <p className="text-[11px] text-emerald-900 bg-[#FCFBF8] border border-emerald-200 rounded-lg px-2.5 py-1.5 leading-relaxed">
                  {t('Synced address from map pin:', 'ম্যাপ পিন থেকে সিঙ্ক করা ঠিকানা:')} {settings.address}
                </p>
              )}
            </div>

            {/* Summary KPI Strip */}
            <div className="grid grid-cols-3 gap-2.5 text-xs">
              <div className="p-3 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6]">
                <span className="text-[#475569] block text-[11px] font-medium">{t('Free Zones', 'ফ্রি জোন')}</span>
                <span className="text-lg font-bold text-emerald-700 font-mono tabular-nums mt-0.5 block">
                  {fmtNum(freeZoneCount)}
                </span>
              </div>
              <div className="p-3 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6]">
                <span className="text-[#475569] block text-[11px] font-medium">{t('Custom Fee', 'কাস্টম ফি')}</span>
                <span className="text-lg font-bold text-[#0F172A] font-mono tabular-nums mt-0.5 block">
                  {fmtNum(customFeeZoneCount)}
                </span>
              </div>
              <div className="p-3 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6]">
                <span className="text-[#475569] block text-[11px] font-medium">{t('Free Circle', 'ফ্রি সীমা')}</span>
                <span className="text-lg font-bold text-[#0F172A] font-mono tabular-nums mt-0.5 block">
                  {fmtNum(serviceRadiusKm.toFixed(1))} {t('km', 'কি.মি.')}
                </span>
              </div>
            </div>

            {selectedNode ? (
              <div className="p-4 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6] space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[11px] text-[#475569] font-medium">
                      {t('Selected Zone', 'নির্বাচিত জোন')} ·{' '}
                      {selectedNode.zone.enabled === false
                        ? t('Paused', 'বন্ধ')
                        : selectedNode.effectiveFee === 0
                        ? t('৳0 Free Pickup & Delivery', '৳০ ফ্রি পিকআপ ও ডেলিভারি')
                        : selectedNode.hasCustom
                        ? t(
                            `Custom Fee ৳${selectedNode.effectiveFee}`,
                            `কাস্টম চার্জ ৳${fmtNum(selectedNode.effectiveFee)}`
                          )
                        : t(
                            `Local Tier ৳${selectedNode.effectiveFee}`,
                            `লোকাল ফি ৳${fmtNum(selectedNode.effectiveFee)}`
                          )}
                    </div>
                    <h3 className="text-sm font-bold text-[#0F172A] mt-0.5 truncate">
                      {isBn ? selectedNode.zone.nameBn || selectedNode.zone.nameEn : selectedNode.zone.nameEn}
                    </h3>
                    <p className="text-xs text-[#475569] truncate">
                      {isBn ? selectedNode.zone.nameEn : selectedNode.zone.nameBn}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {typeof selectedNode.zone.lat === 'number' && typeof selectedNode.zone.lng === 'number' && (
                      <button
                        type="button"
                        onClick={() => handleSelectZone(selectedNode.zone.id, true)}
                        className="min-h-[44px] px-3 py-2 bg-[#FCFBF8] hover:bg-[#EFECE6] text-[#0F172A] border border-[#C5CBD4] rounded-xl text-xs font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <MapPin className="w-3.5 h-3.5" />
                        <span>{t('Locate', 'ম্যাপে')}</span>
                      </button>
                    )}
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingZoneId(editingZoneId === selectedNode.zone.id ? null : selectedNode.zone.id);
                          handleSwitchSubTab('local_zones');
                        }}
                        className="min-h-[44px] px-3 py-2 bg-[#FCFBF8] hover:bg-[#EFECE6] text-[#0F172A] border border-[#C5CBD4] rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>{editingZoneId === selectedNode.zone.id ? t('Close', 'বন্ধ') : t('Edit', 'এডিট')}</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#334155] font-mono tabular-nums pt-2 border-t border-[#DCE0E6]">
                  <span>
                    {t('Distance:', 'দূরত্ব:')} {fmtNum(selectedNode.distKm.toFixed(2))} {t('km', 'কি.মি.')} (
                    {selectedNode.withinRadius ? t('Inside radius', 'সীমার ভেতরে') : t('Outside radius', 'সীমার বাইরে')})
                  </span>
                  <span>
                    {t('Radius:', 'রেডিয়াস:')} {fmtNum((selectedNode.zone.zoneRadiusKm ?? 1.0).toFixed(1))} {t('km', 'কি.মি.')}
                  </span>
                  <span>
                    {t('Fee:', 'চার্জ:')}{' '}
                    {selectedNode.effectiveFee === 0
                      ? t('৳0 Free', '৳০ ফ্রি')
                      : selectedNode.hasCustom
                      ? `৳${fmtNum(selectedNode.effectiveFee)} (${t('Custom', 'কাস্টম')})`
                      : `৳${fmtNum(selectedNode.effectiveFee)} (${t('Local', 'লোকাল')})`}
                  </span>
                </div>
              </div>
            ) : (
              <div className="p-4 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6] text-xs text-[#475569]">
                {t('Add a zone below to preview service coverage.', 'কভারেজ প্রিভিউ দেখতে একটি জোন যোগ করুন।')}
              </div>
            )}
          </div>
        </div>
      </div>
      )}

      {/* Sub-Tab 1 (Part 2): Pickup & Delivery Zones List + Collapsible Add Zone Form */}
      {showLocalZones && (
      <div className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#DCE0E6]">
          <div>
            <h2 className="text-sm sm:text-base font-bold text-[#0F172A] flex items-center gap-2">
              <MapPin className="w-4 h-4 text-[#1E293B]" />
              <span>
                {t('Configured Pickup & Delivery Zones', 'নির্ধারিত পিকআপ ও ডেলিভারি জোনসমূহ')} (
                {fmtNum(currentFreeZones.length)})
              </span>
            </h2>
            <p className="text-xs text-[#475569] mt-0.5">
              {t(
                'Enable, pause, or adjust custom fees for each local zone.',
                'প্রতিটি এলাকার জোন চালু বা বন্ধ করুন এবং প্রয়োজন অনুযায়ী কাস্টম চার্জ সেট করুন।'
              )}
            </p>
          </div>

          {canEdit && (
            <button
              type="button"
              onClick={() => setAddZoneOpen((prev) => !prev)}
              className="min-h-[44px] px-4 py-2 bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>{t('Add New Zone', 'নতুন জোন যোগ করুন')}</span>
              {addZoneOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
          )}
        </div>

        {/* Collapsible Add New Zone Creator */}
        {canEdit && addZoneOpen && (
          <div className="p-4 rounded-xl bg-[#F6F4EF] border border-[#C5CBD4] space-y-3">
            <h3 className="text-xs font-bold text-[#0F172A] flex items-center gap-1.5">
              <Plus className="w-3.5 h-3.5 text-[#1E293B]" />
              <span>{t('New Pickup / Delivery Zone Details', 'নতুন পিকআপ ও ডেলিভারি জোনের তথ্য')}</span>
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
              <div>
                <label className="text-[11px] font-semibold text-[#334155] block mb-1">
                  {t('Area Name (English)', 'এলাকার নাম (ইংরেজি)')}
                </label>
                <input
                  type="text"
                  value={newZoneNameEn}
                  onChange={(e) => {
                    setNewZoneNameEn(e.target.value);
                    if (zoneError) setZoneError('');
                  }}
                  placeholder={t('e.g. GEC Circle', 'যেমন: GEC Circle')}
                  className="w-full min-h-[44px] px-3 py-2 bg-[#FCFBF8] border border-[#C5CBD4] rounded-xl text-[#0F172A] focus:outline-none focus:border-[#1E293B]"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-[#334155] block mb-1">
                  {t('Area Name (Bengali)', 'এলাকার নাম (বাংলা)')}
                </label>
                <input
                  type="text"
                  value={newZoneNameBn}
                  onChange={(e) => {
                    setNewZoneNameBn(e.target.value);
                    if (zoneError) setZoneError('');
                  }}
                  placeholder={t('e.g. জিইসি মোড়', 'যেমন: জিইসি মোড়')}
                  className="w-full min-h-[44px] px-3 py-2 bg-[#FCFBF8] border border-[#C5CBD4] rounded-xl text-[#0F172A] focus:outline-none focus:border-[#1E293B]"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-[#334155] block mb-1">
                  {t('District', 'জেলা')}
                </label>
                <select
                  value={newZoneDistrictId}
                  onChange={(e) => handleDistrictChangeForNewZone(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 bg-[#FCFBF8] border border-[#C5CBD4] rounded-xl text-[#0F172A] font-semibold cursor-pointer focus:outline-none focus:border-[#1E293B]"
                >
                  {BANGLADESH_64_DISTRICTS.map((d) => (
                    <option key={d.id} value={d.id}>
                      {isBn ? d.nameBn || d.nameEn : `${d.nameEn} (${d.divisionEn})`}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[11px] font-semibold text-[#334155] block mb-1">
                  {t('Thana / Upazila', 'থানা / উপজেলা')}
                </label>
                <select
                  value={newZoneThanaId}
                  onChange={(e) => setNewZoneThanaId(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 bg-[#FCFBF8] border border-[#C5CBD4] rounded-xl text-[#0F172A] font-semibold cursor-pointer focus:outline-none focus:border-[#1E293B]"
                >
                  {getThanasForDistrict(newZoneDistrictId).map((th) => (
                    <option key={th.id} value={th.id}>
                      {isBn ? th.nameBn || th.nameEn : th.nameEn}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[11px] font-semibold text-[#334155] block mb-1">
                  {t('Zone Fee Override (blank = Local Tier)', 'জোন ফি ওভাররাইড (খালি = লোকাল ফি)')}
                </label>
                <input
                  type="number"
                  min={0}
                  step={1}
                  value={newZoneCustomFee}
                  onChange={(e) => setNewZoneCustomFee(e.target.value)}
                  placeholder={t(
                    `Default (৳${settings?.localPickupFee ?? 0})`,
                    `ডিফল্ট (৳${fmtNum(settings?.localPickupFee ?? 0)})`
                  )}
                  className="w-full min-h-[44px] px-3 py-2 bg-[#FCFBF8] border border-[#C5CBD4] rounded-xl text-[#0F172A] font-mono tabular-nums focus:outline-none focus:border-[#1E293B]"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-[#334155] block mb-1">
                  {t('Coverage Radius (km)', 'জোন রেডিয়াস (কি.মি.)')}
                </label>
                <NumericInput
                  min={0.2}
                  max={25}
                  step={0.1}
                  fallbackOnBlur={1.0}
                  value={newZoneRadiusKm}
                  onValueChange={(val) => setNewZoneRadiusKm(Math.min(25, Math.max(0.2, val)))}
                  className="w-full min-h-[44px] px-3 py-2 bg-[#FCFBF8] border border-[#C5CBD4] rounded-xl text-[#0F172A] font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-[#334155] block mb-1">
                  {t('Latitude (optional)', 'অক্ষাংশ (ঐচ্ছিক)')}
                </label>
                <input
                  type="text"
                  value={newZoneLat}
                  onChange={(e) => setNewZoneLat(e.target.value)}
                  placeholder={String(shopLat)}
                  className="w-full min-h-[44px] px-3 py-2 bg-[#FCFBF8] border border-[#C5CBD4] rounded-xl text-[#0F172A] font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-[#334155] block mb-1">
                  {t('Longitude (optional)', 'দ্রাঘিমাংশ (ঐচ্ছিক)')}
                </label>
                <input
                  type="text"
                  value={newZoneLng}
                  onChange={(e) => setNewZoneLng(e.target.value)}
                  placeholder={String(shopLng)}
                  className="w-full min-h-[44px] px-3 py-2 bg-[#FCFBF8] border border-[#C5CBD4] rounded-xl text-[#0F172A] font-mono tabular-nums"
                />
              </div>
            </div>
            {zoneError && <p className="text-xs font-semibold text-rose-700">{zoneError}</p>}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-1">
              <span className="text-[11px] text-[#475569]">
                {t(
                  'Zones with ৳0 fee automatically qualify for Free Sample Garment Pickup & Delivery.',
                  '৳০ ফ্রি সেট করা এলাকাগুলো স্বয়ংক্রিয়ভাবে ফ্রি স্যাম্পল পিকআপ ও ডেলিভারি সুবিধা পাবে।'
                )}
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setAddZoneOpen(false);
                    setZoneError('');
                  }}
                  className="min-h-[44px] px-4 py-2 bg-[#FCFBF8] hover:bg-[#EFECE6] border border-[#C5CBD4] text-[#0F172A] rounded-xl text-xs font-semibold cursor-pointer"
                >
                  {t('Cancel', 'বাতিল')}
                </button>
                <button
                  type="button"
                  onClick={handleAddZone}
                  className="min-h-[44px] px-4 py-2 bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{t('Add Zone', 'জোন যোগ করুন')}</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Zones List with Inline Editor */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {currentFreeZones.map((zone) => {
            const distObj = getDistrictById(zone.districtId);
            const thanaObj = getThanasForDistrict(zone.districtId).find((th) => th.id === zone.thanaId);
            const isEditing = editingZoneId === zone.id;
            const isSelected = selectedZoneId === zone.id;
            const { fee: zoneFee, hasCustom } = getZoneEffectiveFee(zone);

            return (
              <div
                key={zone.id}
                onClick={() => handleSelectZone(zone.id, true)}
                className={`p-3.5 sm:p-4 rounded-xl border transition-colors space-y-3 cursor-pointer ${
                  isSelected
                    ? 'border-[#1E293B] bg-[#F6F4EF]'
                    : zone.enabled !== false
                    ? 'border-[#DCE0E6] bg-[#FCFBF8] hover:border-[#94A3B8]'
                    : 'border-[#DCE0E6] bg-[#EFECE6]/70 opacity-80'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5">
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-bold text-[#0F172A] truncate">
                      {isBn ? zone.nameBn || zone.nameEn : zone.nameEn}
                    </div>
                    <div className="text-[11px] text-[#475569] mt-0.5 font-mono tabular-nums leading-relaxed">
                      {isBn ? zone.nameEn : zone.nameBn} ·{' '}
                      {isBn ? distObj?.nameBn || distObj?.nameEn || zone.districtId : distObj?.nameEn || zone.districtId}
                      {thanaObj ? `, ${isBn ? thanaObj.nameBn || thanaObj.nameEn : thanaObj.nameEn}` : ''}
                      {typeof zone.approxDistanceKm === 'number'
                        ? ` · ${fmtNum(zone.approxDistanceKm.toFixed(1))} ${t('km', 'কি.মি.')}`
                        : ''}
                      {` · ${
                        zoneFee === 0
                          ? t('৳0 Free', '৳০ ফ্রি')
                          : hasCustom
                          ? t(`Custom ৳${zoneFee}`, `কাস্টম ৳${fmtNum(zoneFee)}`)
                          : t(`Local ৳${zoneFee}`, `লোকাল ৳${fmtNum(zoneFee)}`)
                      }`}
                    </div>
                  </div>

                  {canEdit && (
                    <div className="flex items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => setEditingZoneId(isEditing ? null : zone.id)}
                        className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold border cursor-pointer transition-colors ${
                          isEditing
                            ? 'bg-[#1E293B] text-[#FCFBF8] border-[#1E293B]'
                            : 'bg-[#FCFBF8] text-[#0F172A] border-[#C5CBD4] hover:bg-[#EFECE6]'
                        }`}
                      >
                        {isEditing ? t('Done', 'সম্পন্ন') : t('Edit', 'এডিট')}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleZone(zone.id)}
                        className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-bold border cursor-pointer transition-colors ${
                          zone.enabled !== false
                            ? 'bg-emerald-700 text-white border-emerald-700 hover:bg-emerald-800'
                            : 'bg-[#FCFBF8] text-[#475569] border-[#C5CBD4] hover:bg-[#EFECE6]'
                        }`}
                      >
                        {zone.enabled !== false ? t('Active', 'চালু') : t('Paused', 'বন্ধ')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingDeleteZone(zone)}
                        className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-rose-700 bg-[#FCFBF8] hover:bg-rose-50 border border-[#DCE0E6] hover:border-rose-200 cursor-pointer transition-colors"
                        aria-label={t('Remove location', 'এলাকা মুছুন')}
                        title={t('Remove location', 'এলাকা মুছুন')}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>

                {/* Inline Zone Editor */}
                {isEditing && canEdit && (
                  <div
                    className="pt-3 border-t border-[#DCE0E6] grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div>
                      <label className="text-[11px] font-semibold text-[#334155] block mb-1">
                        {t('Area Name (English)', 'এলাকার নাম (ইংরেজি)')}
                      </label>
                      <input
                        type="text"
                        value={zone.nameEn}
                        onChange={(e) => handleUpdateZoneField(zone.id, { nameEn: e.target.value })}
                        className="w-full min-h-[44px] px-3 py-2 bg-[#FCFBF8] border border-[#C5CBD4] rounded-xl text-[#0F172A]"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-semibold text-[#334155] block mb-1">
                        {t('Area Name (Bengali)', 'এলাকার নাম (বাংলা)')}
                      </label>
                      <input
                        type="text"
                        value={zone.nameBn}
                        onChange={(e) => handleUpdateZoneField(zone.id, { nameBn: e.target.value })}
                        className="w-full min-h-[44px] px-3 py-2 bg-[#FCFBF8] border border-[#C5CBD4] rounded-xl text-[#0F172A]"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-semibold text-[#334155] block mb-1">
                        {t('District', 'জেলা')}
                      </label>
                      <select
                        value={zone.districtId}
                        onChange={(e) => {
                          const nextDist = e.target.value;
                          const nextThana = getThanasForDistrict(nextDist)[0]?.id || '';
                          handleUpdateZoneField(zone.id, { districtId: nextDist, thanaId: nextThana });
                        }}
                        className="w-full min-h-[44px] px-3 py-2 bg-[#FCFBF8] border border-[#C5CBD4] rounded-xl text-[#0F172A] cursor-pointer"
                      >
                        {BANGLADESH_64_DISTRICTS.map((d) => (
                          <option key={d.id} value={d.id}>
                            {isBn ? d.nameBn || d.nameEn : d.nameEn}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="text-[11px] font-semibold text-[#334155] block mb-1">
                        {t('Thana / Upazila', 'থানা / উপজেলা')}
                      </label>
                      <select
                        value={zone.thanaId}
                        onChange={(e) => handleUpdateZoneField(zone.id, { thanaId: e.target.value })}
                        className="w-full min-h-[44px] px-3 py-2 bg-[#FCFBF8] border border-[#C5CBD4] rounded-xl text-[#0F172A] cursor-pointer"
                      >
                        {getThanasForDistrict(zone.districtId).map((th) => (
                          <option key={th.id} value={th.id}>
                            {isBn ? th.nameBn || th.nameEn : th.nameEn}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="text-[11px] font-semibold text-[#334155] block mb-1">
                        {t('Zone Fee Override (blank = Local Tier)', 'জোন ফি ওভাররাইড (খালি = লোকাল ফি)')}
                      </label>
                      <input
                        type="number"
                        min={0}
                        step={1}
                        value={zone.customFee === undefined || zone.customFee === null ? '' : zone.customFee}
                        onChange={(e) => {
                          const raw = e.target.value;
                          if (raw === '') {
                            handleUpdateZoneField(zone.id, { customFee: undefined });
                            return;
                          }
                          const parsed = Number(raw);
                          if (Number.isFinite(parsed)) {
                            handleUpdateZoneField(zone.id, { customFee: Math.max(0, parsed) });
                          }
                        }}
                        placeholder={t(
                          `Default (৳${settings?.localPickupFee ?? 0})`,
                          `ডিফল্ট (৳${fmtNum(settings?.localPickupFee ?? 0)})`
                        )}
                        className="w-full min-h-[44px] px-3 py-2 bg-[#FCFBF8] border border-[#C5CBD4] rounded-xl text-[#0F172A] font-mono tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-semibold text-[#334155] block mb-1">
                        {t('Zone Radius (km)', 'জোন রেডিয়াস (কি.মি.)')}
                      </label>
                      <NumericInput
                        min={0.2}
                        max={25}
                        step={0.1}
                        fallbackOnBlur={1.0}
                        value={zone.zoneRadiusKm ?? 1.0}
                        onValueChange={(val) =>
                          handleUpdateZoneField(zone.id, { zoneRadiusKm: Math.min(25, Math.max(0.2, val)) })
                        }
                        className="w-full min-h-[44px] px-3 py-2 bg-[#FCFBF8] border border-[#C5CBD4] rounded-xl text-[#0F172A] font-mono tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-semibold text-[#334155] block mb-1">
                        {t('Latitude (optional)', 'অক্ষাংশ (ঐচ্ছিক)')}
                      </label>
                      <NumericInput
                        allowNegative
                        step={0.0001}
                        fallbackOnBlur={shopLat}
                        value={zone.lat ?? shopLat}
                        onValueChange={(val) => handleUpdateZoneField(zone.id, { lat: val })}
                        className="w-full min-h-[44px] px-3 py-2 bg-[#FCFBF8] border border-[#C5CBD4] rounded-xl text-[#0F172A] font-mono tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-semibold text-[#334155] block mb-1">
                        {t('Longitude (optional)', 'দ্রাঘিমাংশ (ঐচ্ছিক)')}
                      </label>
                      <NumericInput
                        allowNegative
                        step={0.0001}
                        fallbackOnBlur={shopLng}
                        value={zone.lng ?? shopLng}
                        onValueChange={(val) => handleUpdateZoneField(zone.id, { lng: val })}
                        className="w-full min-h-[44px] px-3 py-2 bg-[#FCFBF8] border border-[#C5CBD4] rounded-xl text-[#0F172A] font-mono tabular-nums"
                      />
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
      )}

      {showLocalZones && (
        <AdminMapsQuotaCard
          enabled={settings.mapsQuotaEnabled !== false}
          dailyGlobalLimit={
            typeof settings.mapsDailyGlobalLimit === 'number' && Number.isFinite(settings.mapsDailyGlobalLimit)
              ? settings.mapsDailyGlobalLimit
              : 300
          }
          dailyPerUserLimit={
            typeof settings.mapsDailyPerUserLimit === 'number' && Number.isFinite(settings.mapsDailyPerUserLimit)
              ? settings.mapsDailyPerUserLimit
              : 7
          }
          canEdit={canEdit}
          onChange={(patch) => setSettings((prev: any) => ({ ...prev, ...patch }))}
        />
      )}

      {/* Sub-Tab 2: Delivery Fees, Turnaround Times & Workshop Geo-Coordinates */}
      {showFees && (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* 3-Tier Delivery Rates & Workshop Coordinates (Primary Checkout Fees) */}
        <div className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-[#0F172A] flex items-center gap-2">
              <Navigation className="w-4 h-4 text-[#1E293B]" />
              <span>{t('3-Tier Delivery Rates & Shop Hub', '৩-স্তরের ডেলিভারি চার্জ ও ওয়ার্কশপ হাব')}</span>
            </h2>
            <span className="text-xs font-mono font-bold text-emerald-700 tabular-nums">
              {fmtNum(serviceRadiusKm.toFixed(1))} {t('km local', 'কি.মি. লোকাল')}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block text-[#0F172A] font-semibold mb-1">
                {t('Chattogram (Local) (৳)', 'চট্টগ্রাম (লোকাল) (৳)')}
              </label>
              <input
                type="number"
                min={0}
                step={1}
                disabled={!canEdit}
                value={
                  settings.chattogramCityDeliveryFee === ''
                    ? ''
                    : (settings.chattogramCityDeliveryFee ?? DELIVERY_FEE_CONFIG.chattogramLocalFee)
                }
                onChange={(e) => handleNumericDraftChange('chattogramCityDeliveryFee', e.target.value)}
                onBlur={() => handleNumericBlur('chattogramCityDeliveryFee')}
                className="w-full min-h-[44px] px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-[#0F172A] font-mono tabular-nums focus:outline-none focus:border-[#1E293B] disabled:opacity-60"
              />
            </div>

            <div>
              <label className="block text-[#0F172A] font-semibold mb-1">
                {t('Dhaka (৳)', 'ঢাকা (৳)')}
              </label>
              <input
                type="number"
                min={0}
                step={1}
                disabled={!canEdit}
                value={
                  settings.dhakaDeliveryFee === ''
                    ? ''
                    : (settings.dhakaDeliveryFee ?? DELIVERY_FEE_CONFIG.dhakaFee)
                }
                onChange={(e) => handleNumericDraftChange('dhakaDeliveryFee', e.target.value)}
                onBlur={() => handleNumericBlur('dhakaDeliveryFee')}
                className="w-full min-h-[44px] px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-[#0F172A] font-mono tabular-nums focus:outline-none focus:border-[#1E293B] disabled:opacity-60"
              />
            </div>

            <div>
              <label className="block text-[#0F172A] font-semibold mb-1">
                {t('Outside Dhaka & Chattogram (৳)', 'ঢাকা ও চট্টগ্রামের বাইরে (৳)')}
              </label>
              <input
                type="number"
                min={0}
                step={1}
                disabled={!canEdit}
                value={
                  settings.nationwideCourierFee === ''
                    ? ''
                    : (settings.nationwideCourierFee ?? DELIVERY_FEE_CONFIG.outsideDhakaChattogramFee)
                }
                onChange={(e) => handleNumericDraftChange('nationwideCourierFee', e.target.value)}
                onBlur={() => handleNumericBlur('nationwideCourierFee')}
                className="w-full min-h-[44px] px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-[#0F172A] font-mono tabular-nums focus:outline-none focus:border-[#1E293B] disabled:opacity-60"
              />
            </div>

            <div>
              <div className="flex items-center justify-between gap-1 mb-1">
                <label className="block text-[#0F172A] font-semibold">
                  {t('Tailoring Pickup Fee (৳)', 'টেইলারিং কাপড় পিকআপ ফি (৳)')}
                </label>
                {isZeroSetting(settings.localPickupFee ?? DELIVERY_FEE_CONFIG.tailoringPickupFee) && (
                  <span className="text-[11px] font-mono font-bold text-emerald-700">{t('Free', 'ফ্রি')}</span>
                )}
              </div>
              <input
                type="number"
                min={0}
                step={1}
                disabled={!canEdit}
                value={
                  settings.localPickupFee === ''
                    ? ''
                    : (settings.localPickupFee ?? DELIVERY_FEE_CONFIG.tailoringPickupFee)
                }
                onChange={(e) => handleNumericDraftChange('localPickupFee', e.target.value)}
                onBlur={() => handleNumericBlur('localPickupFee')}
                className="w-full min-h-[44px] px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-[#0F172A] font-mono tabular-nums focus:outline-none focus:border-[#1E293B] disabled:opacity-60"
              />
            </div>
          </div>

          <div className="p-3 rounded-xl bg-[#F6F4EF] border border-[#E5E2DC] space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <label className="block text-[#0F172A] font-semibold">
                {t('Free Delivery Above (৳) — 0 = Never', 'ফ্রি ডেলিভারির ন্যূনতম অর্ডার (৳) — ০ = বন্ধ')}
              </label>
              {(settings.freeDeliveryAbove === null || Number(settings.freeDeliveryAbove) === 0) && (
                <span className="text-[11px] font-mono font-bold text-[#475569]">
                  {t('Disabled (Never)', 'বন্ধ')}
                </span>
              )}
            </div>
            <input
              type="number"
              min={0}
              step={1}
              disabled={!canEdit}
              value={
                settings.freeDeliveryAbove === ''
                  ? ''
                  : settings.freeDeliveryAbove === null
                  ? 0
                  : (settings.freeDeliveryAbove ?? DELIVERY_FEE_CONFIG.freeDeliveryAbove ?? 0)
              }
              onChange={(e) => {
                if (!canEdit) return;
                const raw = e.target.value;
                if (raw === '') {
                  setSettings((prev: any) => ({ ...prev, freeDeliveryAbove: '' }));
                  return;
                }
                const parsed = Number(raw);
                if (!Number.isFinite(parsed)) return;
                setSettings((prev: any) => ({
                  ...prev,
                  freeDeliveryAbove: parsed <= 0 ? null : Math.round(parsed),
                }));
              }}
              onBlur={() => {
                if (!canEdit) return;
                setSettings((prev: any) => {
                  const val = prev?.freeDeliveryAbove;
                  if (val === '' || val === null || val === undefined || Number(val) <= 0) {
                    return { ...prev, freeDeliveryAbove: null };
                  }
                  return { ...prev, freeDeliveryAbove: Math.round(Number(val)) };
                });
              }}
              className="w-full min-h-[44px] px-3 py-2 bg-[#FCFBF8] border border-[#C5CBD4] rounded-xl text-[#0F172A] font-mono tabular-nums focus:outline-none focus:border-[#1E293B] disabled:opacity-60"
            />
            <p className="text-[11px] text-[#475569] leading-relaxed">
              {t(
                'One rule across Cart, Checkout, Product Pages, Shipping Policy, and FAQ. Orders at or above this subtotal get FREE (৳0) delivery nationwide. Enter 0 to disable free delivery.',
                'কার্ট, চেকআউট, প্রোডাক্ট পেজ, শিপিং পলিসি এবং FAQ—সব জায়গায় একই নিয়ম প্রযোজ্য। এই পরিমাণের বা তার বেশি অর্ডারে সারাদেশে ফ্রি (৳০) ডেলিভারি পাবেন; ০ দিলে ফ্রি ডেলিভারি বন্ধ থাকবে।'
              )}
            </p>
          </div>

          <div className="space-y-3 pt-3 border-t border-[#DCE0E6] text-xs">
            <div>
              <label className="block text-[#0F172A] font-semibold mb-1">
                {t('Workshop Hub Area Label', 'ওয়ার্কশপ হাব এলাকার নাম')}
              </label>
              <input
                type="text"
                disabled={!canEdit}
                value={settings.shopArea || 'Oxygen, Chattogram'}
                onChange={(e) => setSettings({ ...settings, shopArea: e.target.value })}
                className="w-full min-h-[44px] px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-sm sm:text-xs text-[#0F172A] focus:outline-none focus:border-[#1E293B] disabled:opacity-60"
              />
            </div>

            <div className="p-3 rounded-xl bg-[#F6F4EF] border border-[#E5E2DC] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="min-w-0">
                <span className="text-[11px] font-semibold text-[#334155] block">
                  {t('Synced Store Map Pin', 'সিঙ্ককৃত স্টোর ম্যাপ পিন')}
                </span>
                <span className="text-xs font-mono text-[#0F172A] tabular-nums">
                  {shopLat.toFixed(4)}, {shopLng.toFixed(4)}
                </span>
              </div>
              <button
                type="button"
                onClick={() => handleSwitchSubTab('local_zones')}
                className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#FCFBF8] hover:bg-[#EFECE6] border border-[#C5CBD4] text-xs font-semibold text-[#0F172A] inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                <MapPin className="w-3.5 h-3.5" />
                <span>{t('Adjust Pin on Map', 'ম্যাপে পিন বদলান')}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Custom Tailoring Turnaround & Express Urgency */}
        <div className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-4 sm:p-5 space-y-4">
          <div>
            <h2 className="text-sm font-bold text-[#0F172A] flex items-center gap-2">
              <Clock className="w-4 h-4 text-[#1E293B]" />
              <span>{t('Custom Tailoring Turnaround & Express', 'কাস্টম সেলাই সময় ও এক্সপ্রেস চার্জ')}</span>
            </h2>
            <p className="text-[11px] text-[#475569] mt-0.5">
              {t(
                'Controls estimated stitching delivery days and optional rush surcharges for custom tailoring orders.',
                'কাস্টম সেলাইয়ের সাধারণ ডেলিভারি সময় এবং জরুরি (Express / Urgent) অর্ডারের অতিরিক্ত চার্জ নির্ধারণ করে।'
              )}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div>
              <div className="flex items-center justify-between gap-1 mb-1">
                <label className="block text-[#0F172A] font-semibold">
                  {t('Standard Days', 'সাধারণ সময় (দিন)')}
                </label>
                {isZeroSetting(settings.standardDays ?? 4) && (
                  <span className="text-[10.5px] font-mono font-bold text-emerald-700">
                    {t('0d', '০ দিন')}
                  </span>
                )}
              </div>
              <input
                type="number"
                min={0}
                step={1}
                disabled={!canEdit}
                value={settings.standardDays === '' ? '' : (settings.standardDays ?? 4)}
                onChange={(e) => handleNumericDraftChange('standardDays', e.target.value)}
                onBlur={() => handleNumericBlur('standardDays')}
                className="w-full min-h-[44px] px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-[#0F172A] font-mono tabular-nums focus:outline-none focus:border-[#1E293B] disabled:opacity-60"
              />
            </div>

            <div>
              <label className="block text-[#0F172A] font-semibold mb-1">
                {t('Express Days', 'এক্সপ্রেস সময় (দিন)')}
              </label>
              <input
                type="number"
                min={0}
                step={1}
                disabled={!canEdit}
                value={settings.expressDays === '' ? '' : (settings.expressDays ?? 2)}
                onChange={(e) => handleNumericDraftChange('expressDays', e.target.value)}
                onBlur={() => handleNumericBlur('expressDays')}
                className="w-full min-h-[44px] px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-[#0F172A] font-mono tabular-nums focus:outline-none focus:border-[#1E293B] disabled:opacity-60"
              />
            </div>

            <div>
              <label className="block text-[#0F172A] font-semibold mb-1">
                {t('Urgent Days', 'আর্জেন্ট সময় (দিন)')}
              </label>
              <input
                type="number"
                min={0}
                step={1}
                disabled={!canEdit}
                value={settings.urgentDays === '' ? '' : (settings.urgentDays ?? 1)}
                onChange={(e) => handleNumericDraftChange('urgentDays', e.target.value)}
                onBlur={() => handleNumericBlur('urgentDays')}
                className="w-full min-h-[44px] px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-[#0F172A] font-mono tabular-nums focus:outline-none focus:border-[#1E293B] disabled:opacity-60"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="block text-[#0F172A] font-semibold">
                  {t('Express Flat Fee (৳)', 'এক্সপ্রেস ফিক্সড চার্জ (৳)')}
                </label>
                {isZeroSetting(settings.expressFee ?? 250) && (
                  <span className="text-[11px] font-mono font-bold text-emerald-700">
                    {t('Free', 'ফ্রি')}
                  </span>
                )}
              </div>
              <input
                type="number"
                min={0}
                step={1}
                disabled={!canEdit}
                value={settings.expressFee === '' ? '' : (settings.expressFee ?? 250)}
                onChange={(e) => handleNumericDraftChange('expressFee', e.target.value)}
                onBlur={() => handleNumericBlur('expressFee')}
                className="w-full min-h-[44px] px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-sm sm:text-xs text-[#0F172A] font-mono tabular-nums focus:outline-none focus:border-[#1E293B] disabled:opacity-60"
              />
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="block text-[#0F172A] font-semibold">
                  {t('Urgent Flat Fee (৳)', 'আর্জেন্ট ফিক্সড চার্জ (৳)')}
                </label>
                {isZeroSetting(settings.urgentFee ?? 500) && (
                  <span className="text-[11px] font-mono font-bold text-emerald-700">
                    {t('Free', 'ফ্রি')}
                  </span>
                )}
              </div>
              <input
                type="number"
                min={0}
                step={1}
                disabled={!canEdit}
                value={settings.urgentFee === '' ? '' : (settings.urgentFee ?? 500)}
                onChange={(e) => handleNumericDraftChange('urgentFee', e.target.value)}
                onBlur={() => handleNumericBlur('urgentFee')}
                className="w-full min-h-[44px] px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-sm sm:text-xs text-[#0F172A] font-mono tabular-nums focus:outline-none focus:border-[#1E293B] disabled:opacity-60"
              />
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="block text-[#0F172A] font-semibold">
                  {t('Express Markup (%)', 'এক্সপ্রেস শতকরা হার (%)')}
                </label>
                {isZeroSetting(settings.expressMarkupPercent ?? 30) && (
                  <span className="text-[11px] font-mono font-bold text-emerald-700">
                    {t('0%', '০%')}
                  </span>
                )}
              </div>
              <input
                type="number"
                min={0}
                step={1}
                disabled={!canEdit}
                value={settings.expressMarkupPercent === '' ? '' : (settings.expressMarkupPercent ?? 30)}
                onChange={(e) => handleNumericDraftChange('expressMarkupPercent', e.target.value)}
                onBlur={() => handleNumericBlur('expressMarkupPercent')}
                className="w-full min-h-[44px] px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-sm sm:text-xs text-[#0F172A] font-mono tabular-nums focus:outline-none focus:border-[#1E293B] disabled:opacity-60"
              />
            </div>
          </div>

          {/* Free Alteration Guarantee Window Control */}
          <div className="p-3.5 rounded-xl bg-[#F6F4EF] border border-[#DCE0E6] space-y-2.5 text-xs">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="font-bold text-[#0F172A]">
                  {t('Free Alteration Guarantee Policy', 'ফ্রি অলটারেশন গ্যারান্টি সময়সীমা')}
                </div>
                <p className="text-[11px] text-[#475569] mt-0.5">
                  {t(
                    'Allow customers to request free fitting adjustments within this many days after delivery.',
                    'ডেলিভারির পর কত দিনের মধ্যে গ্রাহকরা বিনামূল্যে ফিট অলটারেশন আবেদন করতে পারবেন।'
                  )}
                </p>
              </div>
              <label className="inline-flex items-center gap-2 shrink-0 min-h-[44px] px-2 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!canEdit}
                  checked={settings.alterationEnabled !== false}
                  onChange={(e) =>
                    setSettings((prev: any) => ({ ...prev, alterationEnabled: e.target.checked }))
                  }
                  className="w-4 h-4 accent-[#1E293B] rounded cursor-pointer"
                />
                <span className="font-semibold text-[#0F172A]">
                  {settings.alterationEnabled !== false ? t('Enabled', 'চালু') : t('Paused', 'বন্ধ')}
                </span>
              </label>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <label className="text-[#334155] font-semibold whitespace-nowrap">
                {t('Guarantee Window (0–30 Days):', 'সময়সীমা (০–৩০ দিন):')}
              </label>
              <input
                type="number"
                min={0}
                max={30}
                step={1}
                disabled={!canEdit || settings.alterationEnabled === false}
                value={settings.alterationWindowDays === '' ? '' : (settings.alterationWindowDays ?? 7)}
                onChange={(e) => handleNumericDraftChange('alterationWindowDays', e.target.value)}
                onBlur={() => handleNumericBlur('alterationWindowDays')}
                className="w-24 min-h-[44px] px-3 py-2 bg-[#FCFBF8] border border-[#C5CBD4] rounded-xl text-sm sm:text-xs text-[#0F172A] font-mono tabular-nums focus:outline-none focus:border-[#1E293B] disabled:opacity-60"
              />
              <span className="text-[11px] text-[#64748B]">
                {t('days after delivery', 'দিন (ডেলিভারির পর)')}
              </span>
            </div>
          </div>

          {/* Live Express & Urgent Formula Helper (100% synced with checkout & server, honoring ৳0) */}
          {(() => {
            const previewExpressFlat =
              settings.expressFee !== '' && settings.expressFee !== undefined && Number.isFinite(Number(settings.expressFee))
                ? Math.max(0, Number(settings.expressFee))
                : 0;
            const previewUrgentFlat =
              settings.urgentFee !== '' && settings.urgentFee !== undefined && Number.isFinite(Number(settings.urgentFee))
                ? Math.max(0, Number(settings.urgentFee))
                : previewExpressFlat * 2;
            const previewMarkup = Math.round(
              1000 * ((Math.max(0, Number(settings.expressMarkupPercent) || 0)) / 100)
            );
            return (
              <div className="p-3.5 rounded-xl bg-[#F6F4EF] border border-[#DCE0E6] space-y-1.5 text-xs">
                <div className="font-bold text-[#0F172A]">
                  {t('How Express & Urgent fees calculate on a ৳1,000 garment:', '৳১,০০০ সেলাই পোশাকে এক্সপ্রেস ও আর্জেন্ট চার্জ যেমন হবে:')}
                </div>
                <div className="flex items-center justify-between text-[#334155] font-mono tabular-nums">
                  <span>{t(`Express (${settings.expressDays ?? 2}d · Flat + %)`, `এক্সপ্রেস (${fmtNum(settings.expressDays ?? 2)} দিন · ফিক্সড + %)`)}</span>
                  <span className="font-bold text-[#0F172A]">
                    +৳{fmtNum(previewExpressFlat + previewMarkup)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[#334155] font-mono tabular-nums">
                  <span>{t(`Urgent (${settings.urgentDays ?? 1}d · Urgent Flat + %)`, `আর্জেন্ট (${fmtNum(settings.urgentDays ?? 1)} দিন · আর্জেন্ট ফিক্সড + %)`)}</span>
                  <span className="font-bold text-[#0F172A]">
                    +৳{fmtNum(previewUrgentFlat + previewMarkup)}
                  </span>
                </div>
              </div>
            );
          })()}
        </div>
      </div>
      )}

      {/* Sub-Tab 3: Service Area Availability (Disable / Enable Districts, Thanas & Local Zones) */}
      {showAvailability && (
      <div>
        <AdminServiceAreaControlCard
          disabledDistricts={settings.disabledDistricts}
          disabledThanas={settings.disabledThanas}
          disabledLocalZoneIds={settings.disabledLocalZoneIds}
          disabledAreaNoticeEn={settings.disabledAreaNoticeEn}
          disabledAreaNoticeBn={settings.disabledAreaNoticeBn}
          freePickupZones={currentFreeZones}
          canEdit={canEdit}
          isBn={isBn}
          t={t}
          onChange={(patch) =>
            setSettings((prev: any) => ({
              ...prev,
              ...patch,
            }))
          }
        />
      </div>
      )}

      {/* Sub-Tab 4: Shop-Fabric Advance Payment & District-wise Cash on Delivery (COD) Control */}
      {showCod && (
      <div className="space-y-5">
        <AdminShopFabricAdvanceCard
          enabled={settings.shopFabricAdvanceEnabled}
          percent={settings.shopFabricAdvancePercent}
          advancePaymentRules={settings.advancePaymentRules}
          deliveryFees={{
            localPickupFee: Number(settings.localPickupFee ?? DELIVERY_FEE_CONFIG.tailoringPickupFee),
            chattogramCityDeliveryFee: Number(settings.chattogramCityDeliveryFee ?? DELIVERY_FEE_CONFIG.chattogramLocalFee),
            dhakaDeliveryFee: Number(settings.dhakaDeliveryFee ?? DELIVERY_FEE_CONFIG.dhakaFee),
            nationwideCourierFee: Number(settings.nationwideCourierFee ?? DELIVERY_FEE_CONFIG.outsideDhakaChattogramFee),
            freeDeliveryAbove:
              settings.freeDeliveryAbove === undefined
                ? DELIVERY_FEE_CONFIG.freeDeliveryAbove
                : settings.freeDeliveryAbove,
          }}
          canEdit={canEdit}
          isBn={isBn}
          t={t}
          onChange={({
            shopFabricAdvanceEnabled,
            shopFabricAdvancePercent,
            advancePaymentRules,
          }) =>
            setSettings((prev: any) => ({
              ...prev,
              shopFabricAdvanceEnabled,
              shopFabricAdvancePercent,
              advancePaymentRules,
            }))
          }
        />

        <AdminCodDistrictsCard
          codAllowedDistricts={settings.codAllowedDistricts}
          canEdit={canEdit}
          isBn={isBn}
          t={t}
          onChange={(nextAllowedDistrictIds) =>
            setSettings((prev: any) => ({
              ...prev,
              codAllowedDistricts: nextAllowedDistrictIds,
            }))
          }
        />
      </div>
      )}

      {/* Sticky Save Bar when Unsaved Changes Exist, or Clean Footer Save Button */}
      {canEdit && (
        <div
          className={`rounded-2xl border p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
            hasUnsavedChanges
              ? 'sticky bottom-3 z-20 bg-[#FCFBF8] border-[#1E293B] shadow-md'
              : 'bg-[#FCFBF8] border-[#DCE0E6]'
          }`}
        >
          <div className="text-xs flex items-center gap-2">
            {hasUnsavedChanges ? (
              <>
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                <span className="font-semibold text-[#0F172A]">
                  {t(
                    'You have unsaved changes to zones, delivery fees, or COD districts.',
                    'জোন, ডেলিভারি চার্জ বা COD জেলায় অসংরক্ষিত পরিবর্তন রয়েছে।'
                  )}
                </span>
              </>
            ) : savedSuccess ? (
              <>
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                <span className="font-semibold text-emerald-800">
                  {t('All location, fee & COD rules are saved live.', 'সব জোন, ডেলিভারি চার্জ ও COD নিয়ম সংরক্ষিত আছে।')}
                </span>
              </>
            ) : (
              <span className="text-[#475569]">
                {t(
                  'Changes to zones, radius, fees, or COD districts take effect live once saved.',
                  'জোন, রেডিয়াস, চার্জ বা COD জেলা পরিবর্তন করলে নিচের বাটনে সংরক্ষণ করুন।'
                )}
              </span>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 shrink-0">
            {hasUnsavedChanges && (
              <button
                type="button"
                disabled={saving}
                onClick={handleDiscardChanges}
                className="min-h-[44px] px-4 py-2 bg-[#EFECE6] hover:bg-[#E4E1DA] border border-[#C5CBD4] text-[#0F172A] rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50 transition-colors"
              >
                {t('Discard', 'বাতিল')}
              </button>
            )}
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSave()}
              className="min-h-[44px] px-5 py-2 bg-[#1E293B] hover:bg-[#0F172A] disabled:opacity-50 text-[#FCFBF8] rounded-xl text-xs font-bold flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap transition-colors"
            >
              {saving ? <Check className="w-4 h-4 animate-pulse" /> : <Save className="w-4 h-4" />}
              <span>
                {saving
                  ? t('Saving...', 'সংরক্ষণ হচ্ছে...')
                  : t('Save Locations & Fees', 'লোকেশন ও চার্জ সংরক্ষণ করুন')}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Delete Zone Confirmation Modal */}
      {pendingDeleteZone && (
        <ModalShell
          onClose={() => setPendingDeleteZone(null)}
          maxWidthClass="max-w-sm"
          panelClassName="bg-[#FCFBF8] border-[#DCE0E6] text-[#0F172A]"
          headerClassName="bg-[#FCFBF8] border-[#DCE0E6]"
          footerClassName="bg-[#F6F4EF] border-[#DCE0E6]"
          title={t('Remove Pickup Zone?', 'পিকআপ জোন মুছে ফেলবেন?')}
          bodyClassName="p-5 text-xs text-[#334155] space-y-2"
          footer={
            <div className="flex justify-end gap-2 text-xs">
              <button
                type="button"
                onClick={() => setPendingDeleteZone(null)}
                className="min-h-[44px] px-4 py-2 bg-[#FCFBF8] hover:bg-[#EFECE6] border border-[#C5CBD4] text-[#0F172A] rounded-xl font-semibold cursor-pointer"
              >
                {t('Cancel', 'বাতিল')}
              </button>
              <button
                type="button"
                onClick={handleConfirmRemoveZone}
                className="min-h-[44px] px-4 py-2 bg-rose-700 hover:bg-rose-800 text-white rounded-xl font-bold cursor-pointer"
              >
                {t('Remove Zone', 'মুছে ফেলুন')}
              </button>
            </div>
          }
        >
          <p className="leading-relaxed">
            {t(
              `Are you sure you want to remove "${pendingDeleteZone.nameEn}" from your configured pickup zones?`,
              `আপনি কি "${pendingDeleteZone.nameBn || pendingDeleteZone.nameEn}" জোনটি তালিকা থেকে মুছে ফেলতে চান?`
            )}
          </p>
        </ModalShell>
      )}
    </div>
  );
};
