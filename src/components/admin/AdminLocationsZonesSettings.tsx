import React, { useEffect, useMemo, useState } from 'react';
import { adminApi } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useTailor } from '../../context/TailorContext';
import { hasPermission } from '../../utils/permissions';
import { NumericInput } from '../common/NumericInput';
import { FreePickupZone } from '../../types/tailor';
import { BANGLADESH_64_DISTRICTS, getDistrictById, getThanasForDistrict } from '../../data/bangladeshGeo';
import {
  DEFAULT_FREE_PICKUP_ZONES,
  DEFAULT_SHOP_LAT,
  DEFAULT_SHOP_LNG,
  calculateHaversineDistanceKm,
} from '../../utils/geoDistance';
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
} from 'lucide-react';

const FEE_AND_DAY_FIELDS = [
  'standardDays',
  'expressFee',
  'standardPickupFee',
  'measurementFee',
  'expressMarkupPercent',
  'freePickupMinAmount',
  'localPickupFee',
  'chattogramCityDeliveryFee',
  'nationwideCourierFee',
] as const;

export const AdminLocationsZonesSettings: React.FC = () => {
  const { user } = useAuth();
  const { t, updateShopSettingsState } = useTailor();
  const canEdit = hasPermission(user, 'settings', 'edit');

  const [settings, setSettings] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);

  // Interactive coverage preview selection & inline editor state
  const [selectedZoneId, setSelectedZoneId] = useState<string | null>(null);
  const [editingZoneId, setEditingZoneId] = useState<string | null>(null);

  // Add new zone form state
  const [newZoneNameEn, setNewZoneNameEn] = useState('');
  const [newZoneNameBn, setNewZoneNameBn] = useState('');
  const [newZoneDistrictId, setNewZoneDistrictId] = useState('chattogram');
  const [newZoneThanaId, setNewZoneThanaId] = useState('oxygen_bayazid');
  const [newZoneCustomFee, setNewZoneCustomFee] = useState<number>(0);
  const [newZoneRadiusKm, setNewZoneRadiusKm] = useState<number>(1.0);
  const [newZoneLat, setNewZoneLat] = useState<string>('');
  const [newZoneLng, setNewZoneLng] = useState<string>('');
  const [zoneError, setZoneError] = useState('');

  const fetchSettings = async () => {
    setLoading(true);
    try {
      const res = await adminApi.getSettings();
      const loaded = res.settings || {};
      if (!Array.isArray(loaded.freePickupZones)) {
        loaded.freePickupZones = DEFAULT_FREE_PICKUP_ZONES;
      }
      setSettings(loaded);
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
    for (const key of FEE_AND_DAY_FIELDS) {
      if (next[key] === '' || next[key] === null || next[key] === undefined) {
        next[key] = 0;
      } else {
        const parsed = Number(next[key]);
        next[key] = Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
      }
    }
    if (next.pickupServiceRadiusKm === '' || next.pickupServiceRadiusKm === null || next.pickupServiceRadiusKm === undefined) {
      next.pickupServiceRadiusKm = 0.5;
    } else {
      const r = Number(next.pickupServiceRadiusKm);
      next.pickupServiceRadiusKm = Number.isFinite(r) ? Math.min(50, Math.max(0.5, r)) : 3.0;
    }
    if (Array.isArray(next.freePickupZones)) {
      next.freePickupZones = next.freePickupZones.map((z: FreePickupZone) => {
        const feeVal =
          z.customFee === undefined || z.customFee === null || Number.isNaN(Number(z.customFee))
            ? 0
            : Math.max(0, Number(z.customFee));
        const radVal =
          z.zoneRadiusKm === undefined || z.zoneRadiusKm === null || Number.isNaN(Number(z.zoneRadiusKm))
            ? 1.0
            : Math.min(25, Math.max(0.2, Number(z.zoneRadiusKm)));
        const distVal =
          typeof z.lat === 'number' && typeof z.lng === 'number'
            ? calculateHaversineDistanceKm(shopLat, shopLng, z.lat, z.lng)
            : z.approxDistanceKm;
        return {
          ...z,
          customFee: feeVal,
          zoneRadiusKm: radVal,
          ...(typeof distVal === 'number' ? { approxDistanceKm: distVal } : {}),
        };
      });
    }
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

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;
    const normalized = normalizeSettingsBeforeSave(settings);
    setSaving(true);
    setSavedSuccess(false);
    try {
      const res = await adminApi.updateSettings(normalized);
      const saved = res?.settings || normalized;
      setSettings(saved);
      updateShopSettingsState(saved);
      setSavedSuccess(true);
      toast.success(t('Locations, zones & delivery fees saved live.', 'লোকেশন, জোন ও ডেলিভারি চার্জ সংরক্ষিত হয়েছে।'));
      setTimeout(() => setSavedSuccess(false), 4000);
    } catch (err) {
      console.error('Failed to save location & fee settings:', err);
      toast.error(t('Failed to save location settings.', 'লোকেশন সেটিংস সংরক্ষণ করা যায়নি।'));
    } finally {
      setSaving(false);
    }
  };

  const handleToggleZone = (zoneId: string) => {
    if (!canEdit) return;
    const nextZones = currentFreeZones.map((z) =>
      z.id === zoneId ? { ...z, enabled: !z.enabled } : z
    );
    setSettings((prev: any) => ({ ...prev, freePickupZones: nextZones }));
  };

  const handleRemoveZone = (zoneId: string) => {
    if (!canEdit) return;
    const nextZones = currentFreeZones.filter((z) => z.id !== zoneId);
    setSettings((prev: any) => ({ ...prev, freePickupZones: nextZones }));
    if (selectedZoneId === zoneId) setSelectedZoneId(nextZones[0]?.id || null);
    if (editingZoneId === zoneId) setEditingZoneId(null);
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
    setSettings((prev: any) => ({ ...prev, freePickupZones: DEFAULT_FREE_PICKUP_ZONES }));
    setSelectedZoneId(DEFAULT_FREE_PICKUP_ZONES[0]?.id || null);
  };

  const handleDistrictChangeForNewZone = (districtId: string) => {
    setNewZoneDistrictId(districtId);
    const thanas = getThanasForDistrict(districtId);
    setNewZoneThanaId(thanas[0]?.id || '');
  };

  const handleAddZone = () => {
    if (!canEdit) return;
    const cleanEn = newZoneNameEn.trim();
    if (!cleanEn) {
      setZoneError(t('Please enter an area name in English.', 'অনুগ্রহ করে এলাকার নাম ইংরেজিতে লিখুন।'));
      return;
    }
    const cleanBn = newZoneNameBn.trim() || cleanEn;
    const parsedLat = newZoneLat.trim() !== '' && Number.isFinite(Number(newZoneLat)) ? Number(newZoneLat) : undefined;
    const parsedLng = newZoneLng.trim() !== '' && Number.isFinite(Number(newZoneLng)) ? Number(newZoneLng) : undefined;
    const computedDist =
      parsedLat !== undefined && parsedLng !== undefined
        ? calculateHaversineDistanceKm(shopLat, shopLng, parsedLat, parsedLng)
        : undefined;

    const slug = cleanEn.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
    const id = `custom_${slug || Date.now()}_${Date.now().toString(36).slice(-4)}`;
    const nextZone: FreePickupZone = {
      id,
      nameEn: cleanEn,
      nameBn: cleanBn,
      districtId: newZoneDistrictId,
      thanaId: newZoneThanaId,
      enabled: true,
      customFee: Math.max(0, Number(newZoneCustomFee) || 0),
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
    setNewZoneCustomFee(0);
    setNewZoneRadiusKm(1.0);
    setNewZoneLat('');
    setNewZoneLng('');
    setZoneError('');
  };

  // Interactive SVG coverage projection around Workshop Hub (shopLat, shopLng)
  const coveragePlot = useMemo(() => {
    const center = 180;
    const maxDrawPx = 152;
    const distances = currentFreeZones.map((z) =>
      typeof z.lat === 'number' && typeof z.lng === 'number'
        ? calculateHaversineDistanceKm(shopLat, shopLng, z.lat, z.lng)
        : typeof z.approxDistanceKm === 'number'
        ? z.approxDistanceKm
        : 1.5
    );
    const maxScaleKm = Math.max(serviceRadiusKm * 1.35, ...distances, 4.0);

    const nodes = currentFreeZones.map((zone, idx) => {
      let dxKm = 0;
      let dyKm = 0;
      let distKm = typeof zone.approxDistanceKm === 'number' ? zone.approxDistanceKm : 1.5;

      if (typeof zone.lat === 'number' && typeof zone.lng === 'number') {
        distKm = calculateHaversineDistanceKm(shopLat, shopLng, zone.lat, zone.lng);
        const kmPerDegLat = 111.32;
        const kmPerDegLng = 111.32 * Math.cos((shopLat * Math.PI) / 180);
        dxKm = (zone.lng - shopLng) * kmPerDegLng;
        dyKm = -(zone.lat - shopLat) * kmPerDegLat; // SVG Y goes down, North is up
      } else {
        const angle = ((idx * 137.5) % 360) * (Math.PI / 180);
        dxKm = Math.cos(angle) * distKm;
        dyKm = Math.sin(angle) * distKm;
      }

      const rawMag = Math.hypot(dxKm, dyKm) || 0.01;
      const scaledDist = (Math.min(maxScaleKm, distKm) / maxScaleKm) * maxDrawPx;
      const px = center + (dxKm / rawMag) * scaledDist;
      const py = center + (dyKm / rawMag) * scaledDist;
      const radiusPx = Math.max(10, Math.min(48, ((zone.zoneRadiusKm ?? 1.0) / maxScaleKm) * maxDrawPx));

      return {
        zone,
        px,
        py,
        distKm,
        radiusPx,
        withinRadius: distKm <= serviceRadiusKm,
        isFree: zone.enabled !== false && (zone.customFee === undefined || Number(zone.customFee) === 0),
      };
    });

    const serviceRingPx = Math.min(maxDrawPx, (serviceRadiusKm / maxScaleKm) * maxDrawPx);
    const oneKmRingPx = (1.0 / maxScaleKm) * maxDrawPx;

    return { center, maxDrawPx, maxScaleKm, serviceRingPx, oneKmRingPx, nodes };
  }, [currentFreeZones, shopLat, shopLng, serviceRadiusKm]);

  const selectedNode =
    coveragePlot.nodes.find((n) => n.zone.id === selectedZoneId) || coveragePlot.nodes[0] || null;

  if (loading || !settings) {
    return (
      <div className="p-8 text-center text-xs font-semibold text-purple-950/70">
        {t('Loading location & fee configuration...', 'লোকেশন ও চার্জ কনফিগারেশন লোড হচ্ছে...')}
      </div>
    );
  }

  return (
    <form onSubmit={handleSave} className="space-y-6">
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

      {/* Interactive Coverage Preview + Zone Manager */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-5 shadow-2xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200">
          <div>
            <h2 className="text-sm sm:text-base font-bold text-slate-950 flex items-center gap-2">
              <Compass className="w-4 h-4 text-indigo-700" />
              <span>{t('Service Radius & Pickup Zone Coverage', 'সার্ভিস রেডিয়াস ও পিকআপ জোন কভারেজ')}</span>
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              {t(
                'Click any zone marker on the radar to inspect distance, or edit zones inline with custom fees (৳0 = Free Sample Pickup & Delivery) and coverage radii.',
                'রাডারে যেকোনো জোনে ক্লিক করে দূরত্ব দেখুন অথবা প্রতিটি জোনের কাস্টম চার্জ (৳০ = ফ্রি) ও রেডিয়াস এডিট করুন।'
              )}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            {savedSuccess && (
              <span className="text-xs font-bold text-emerald-700 flex items-center gap-1">
                <CheckCircle2 className="w-4 h-4" />
                <span>{t('Saved Live', 'সংরক্ষিত')}</span>
              </span>
            )}
            {canEdit && (
              <button
                type="button"
                onClick={handleRestoreDefaultZones}
                className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold border border-slate-200 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{t('Restore Oxygen Defaults', 'অক্সিজেন ডিফল্ট')}</span>
              </button>
            )}
          </div>
        </div>

        {/* 2-Column Split: Coverage SVG Radar + Zone Inspector & Summary */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Interactive SVG Radar */}
          <div className="lg:col-span-5 flex flex-col items-center bg-slate-50 rounded-xl border border-slate-200 p-4 space-y-3">
            <div className="w-full flex items-center justify-between text-[11px] text-slate-600 font-mono tabular-nums">
              <span>{settings.shopArea || 'Oxygen, Chattogram'}</span>
              <span>
                {shopLat.toFixed(4)}, {shopLng.toFixed(4)}
              </span>
            </div>

            <svg
              viewBox="0 0 360 360"
              className="w-full max-w-[320px] aspect-square select-none"
              role="img"
              aria-label="Workshop pickup and delivery zone radius coverage map"
            >
              {/* Outer backdrop circle */}
              <circle
                cx={coveragePlot.center}
                cy={coveragePlot.center}
                r={coveragePlot.maxDrawPx}
                fill="#FFFFFF"
                stroke="#E2E8F0"
                strokeWidth="1"
              />
              {/* 1 km inner reference ring */}
              {coveragePlot.oneKmRingPx < coveragePlot.serviceRingPx - 14 && (
                <circle
                  cx={coveragePlot.center}
                  cy={coveragePlot.center}
                  r={coveragePlot.oneKmRingPx}
                  fill="none"
                  stroke="#CBD5E1"
                  strokeDasharray="3 3"
                  strokeWidth="1"
                />
              )}
              {/* Active local service radius boundary */}
              <circle
                cx={coveragePlot.center}
                cy={coveragePlot.center}
                r={coveragePlot.serviceRingPx}
                fill="#ECFDF5"
                fillOpacity="0.45"
                stroke="#059669"
                strokeDasharray="5 4"
                strokeWidth="1.5"
              />
              {/* Crosshairs */}
              <line
                x1={coveragePlot.center}
                y1={24}
                x2={coveragePlot.center}
                y2={336}
                stroke="#E2E8F0"
                strokeWidth="1"
              />
              <line
                x1={24}
                y1={coveragePlot.center}
                x2={336}
                y2={coveragePlot.center}
                stroke="#E2E8F0"
                strokeWidth="1"
              />
              {/* Cardinal markers */}
              <text x={coveragePlot.center} y={17} textAnchor="middle" fontSize="10" fill="#64748B" fontWeight="600">
                N
              </text>
              <text x={coveragePlot.center} y={352} textAnchor="middle" fontSize="10" fill="#64748B" fontWeight="600">
                S
              </text>
              <text x={346} y={coveragePlot.center + 3} textAnchor="middle" fontSize="10" fill="#64748B" fontWeight="600">
                E
              </text>
              <text x={14} y={coveragePlot.center + 3} textAnchor="middle" fontSize="10" fill="#64748B" fontWeight="600">
                W
              </text>
              {/* Service Radius label */}
              <text
                x={coveragePlot.center}
                y={Math.max(36, coveragePlot.center - coveragePlot.serviceRingPx + 14)}
                textAnchor="middle"
                fontSize="10"
                fill="#047857"
                fontWeight="700"
              >
                {serviceRadiusKm.toFixed(1)} km limit
              </text>

              {/* Selected Zone Coverage Circle */}
              {selectedNode && (
                <circle
                  cx={selectedNode.px}
                  cy={selectedNode.py}
                  r={selectedNode.radiusPx}
                  fill={selectedNode.isFree ? '#10B981' : '#6366F1'}
                  fillOpacity="0.14"
                  stroke={selectedNode.isFree ? '#059669' : '#4F46E5'}
                  strokeWidth="1.25"
                  strokeDasharray="3 2"
                />
              )}

              {/* Workshop Center Hub */}
              <circle cx={coveragePlot.center} cy={coveragePlot.center} r={7} fill="#0F172A" stroke="#FFFFFF" strokeWidth="2" />

              {/* Zone Nodes */}
              {coveragePlot.nodes.map(({ zone, px, py, isFree }) => {
                const isSelected = selectedNode?.zone.id === zone.id;
                const fillColor =
                  zone.enabled === false
                    ? '#94A3B8'
                    : isFree
                    ? '#16A34A'
                    : '#4F46E5';
                return (
                  <g
                    key={zone.id}
                    className="cursor-pointer"
                    onClick={() => setSelectedZoneId(zone.id)}
                  >
                    <circle
                      cx={px}
                      cy={py}
                      r={isSelected ? 8 : 5.5}
                      fill={fillColor}
                      stroke={isSelected ? '#0F172A' : '#FFFFFF'}
                      strokeWidth={isSelected ? 2 : 1.5}
                    />
                    {isSelected && (
                      <text
                        x={px}
                        y={py < 50 ? py + 18 : py - 11}
                        textAnchor="middle"
                        fontSize="10"
                        fontWeight="700"
                        fill="#0F172A"
                      >
                        {zone.nameEn.split('&')[0].trim().slice(0, 22)}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>

            {/* Unboxed legend */}
            <div className="w-full flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[11px] text-slate-600 pt-1 border-t border-slate-200">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-slate-900 inline-block" />
                {t('Atelier Hub', 'ওয়ার্কশপ')}
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-600 inline-block" />
                {t('Free Zone (৳0)', 'ফ্রি জোন (৳০)')}
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-indigo-600 inline-block" />
                {t('Custom Fee Zone', 'কাস্টম চার্জ জোন')}
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-slate-400 inline-block" />
                {t('Paused', 'বন্ধ')}
              </span>
            </div>
          </div>

          {/* Selected Zone Inspector + Zone Summary Stats */}
          <div className="lg:col-span-7 space-y-4">
            <div className="grid grid-cols-3 gap-3 text-xs">
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                <span className="text-slate-600 block text-[11px]">{t('Active Free Zones (৳0)', 'সক্রিয় ফ্রি জোন (৳০)')}</span>
                <span className="text-lg font-bold text-emerald-700 font-mono tabular-nums mt-0.5 block">
                  {currentFreeZones.filter((z) => z.enabled !== false && (!z.customFee || z.customFee === 0)).length}
                </span>
              </div>
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                <span className="text-slate-600 block text-[11px]">{t('Custom-Fee Zones', 'কাস্টম ফি জোন')}</span>
                <span className="text-lg font-bold text-indigo-700 font-mono tabular-nums mt-0.5 block">
                  {currentFreeZones.filter((z) => z.enabled !== false && Number(z.customFee) > 0).length}
                </span>
              </div>
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                <span className="text-slate-600 block text-[11px]">{t('Local Service Limit', 'সার্ভিস রেডিয়াস')}</span>
                <span className="text-lg font-bold text-slate-900 font-mono tabular-nums mt-0.5 block">
                  {serviceRadiusKm.toFixed(1)} km
                </span>
              </div>
            </div>

            {selectedNode ? (
              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs text-slate-500">
                      {t('Selected Zone Preview', 'নির্বাচিত জোনের তথ্য')} ·{' '}
                      {selectedNode.zone.enabled === false
                        ? t('Paused', 'বন্ধ')
                        : selectedNode.isFree
                        ? t('Eligible for ৳0 Sample Pickup & Free Delivery', 'ফ্রি স্যাম্পল পিকআপ ও ডেলিভারি যোগ্য')
                        : t(`Custom Delivery Fee ৳${selectedNode.zone.customFee}`, `কাস্টম ডেলিভারি চার্জ ৳${selectedNode.zone.customFee}`)}
                    </div>
                    <h3 className="text-sm font-bold text-slate-950 mt-0.5">
                      {selectedNode.zone.nameEn}
                    </h3>
                    <p className="text-xs text-slate-600">{selectedNode.zone.nameBn}</p>
                  </div>

                  {canEdit && (
                    <button
                      type="button"
                      onClick={() =>
                        setEditingZoneId(editingZoneId === selectedNode.zone.id ? null : selectedNode.zone.id)
                      }
                      className="px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-900 border border-slate-300 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer shrink-0"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>{editingZoneId === selectedNode.zone.id ? t('Close Editor', 'এডিটর বন্ধ') : t('Edit Zone', 'এডিট করুন')}</span>
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-700 font-mono tabular-nums pt-1 border-t border-slate-200">
                  <span>
                    {t('Distance:', 'দূরত্ব:')} {selectedNode.distKm.toFixed(2)} km (
                    {selectedNode.withinRadius ? t('Inside radius', 'সীমার ভেতরে') : t('Outside radius', 'সীমার বাইরে')})
                  </span>
                  <span>
                    {t('Coverage Radius:', 'জোন রেডিয়াস:')} {(selectedNode.zone.zoneRadiusKm ?? 1.0).toFixed(1)} km
                  </span>
                  <span>
                    {t('Delivery Fee:', 'ডেলিভারি চার্জ:')}{' '}
                    {selectedNode.zone.customFee && Number(selectedNode.zone.customFee) > 0
                      ? `৳${selectedNode.zone.customFee}`
                      : '৳0 Free'}
                  </span>
                </div>
              </div>
            ) : (
              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 text-xs text-slate-600">
                {t('Add a zone below to preview service coverage.', 'কভারেজ প্রিভিউ দেখতে নিচে একটি জোন যোগ করুন।')}
              </div>
            )}
          </div>
        </div>

        {/* Zones List with Inline Editor */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {currentFreeZones.map((zone) => {
            const distObj = getDistrictById(zone.districtId);
            const thanaObj = getThanasForDistrict(zone.districtId).find((th) => th.id === zone.thanaId);
            const isEditing = editingZoneId === zone.id;
            const isSelected = selectedZoneId === zone.id;
            const zoneFee = Number(zone.customFee ?? 0);

            return (
              <div
                key={zone.id}
                onClick={() => setSelectedZoneId(zone.id)}
                className={`p-3.5 rounded-xl border transition-colors space-y-3 ${
                  isSelected
                    ? 'border-indigo-500 bg-indigo-50/30'
                    : zone.enabled !== false
                    ? 'border-slate-200 bg-white hover:border-slate-300'
                    : 'border-slate-200 bg-slate-50 opacity-75'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold text-slate-950 truncate">{zone.nameEn}</div>
                    <div className="text-[11px] text-slate-600 truncate mt-0.5 font-mono tabular-nums">
                      {zone.nameBn} · {distObj?.nameEn || zone.districtId}
                      {thanaObj ? `, ${thanaObj.nameEn}` : ''}
                      {typeof zone.approxDistanceKm === 'number' ? ` · ${zone.approxDistanceKm.toFixed(1)} km` : ''}
                      {` · ${zoneFee === 0 ? '৳0 Free' : `৳${zoneFee}`}`}
                      {` · r=${(zone.zoneRadiusKm ?? 1.0).toFixed(1)}km`}
                    </div>
                  </div>

                  {canEdit && (
                    <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => setEditingZoneId(isEditing ? null : zone.id)}
                        className={`px-2 py-1.5 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                          isEditing
                            ? 'bg-indigo-700 text-white border-indigo-700'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {isEditing ? t('Done', 'সম্পন্ন') : t('Edit', 'এডিট')}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleZone(zone.id)}
                        className={`px-2 py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer ${
                          zone.enabled !== false
                            ? 'bg-emerald-700 text-white border-emerald-700 hover:bg-emerald-800'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                        }`}
                      >
                        {zone.enabled !== false ? t('Active', 'চালু') : t('Paused', 'বন্ধ')}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveZone(zone.id)}
                        className="p-1.5 rounded-lg text-rose-700 hover:bg-rose-50 border border-transparent hover:border-rose-200 cursor-pointer"
                        title={t('Remove location', 'এলাকা মুছুন')}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                {/* Inline Zone Editor */}
                {isEditing && canEdit && (
                  <div
                    className="pt-3 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div>
                      <label className="text-[11px] font-semibold text-slate-700 block mb-1">
                        {t('Area Name (English)', 'এলাকার নাম (ইংরেজি)')}
                      </label>
                      <input
                        type="text"
                        value={zone.nameEn}
                        onChange={(e) => handleUpdateZoneField(zone.id, { nameEn: e.target.value })}
                        className="w-full p-2 bg-white border border-slate-300 rounded-lg text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-semibold text-slate-700 block mb-1">
                        {t('Area Name (Bengali)', 'এলাকার নাম (বাংলা)')}
                      </label>
                      <input
                        type="text"
                        value={zone.nameBn}
                        onChange={(e) => handleUpdateZoneField(zone.id, { nameBn: e.target.value })}
                        className="w-full p-2 bg-white border border-slate-300 rounded-lg text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-semibold text-slate-700 block mb-1">
                        {t('District', 'জেলা')}
                      </label>
                      <select
                        value={zone.districtId}
                        onChange={(e) => {
                          const nextDist = e.target.value;
                          const nextThana = getThanasForDistrict(nextDist)[0]?.id || '';
                          handleUpdateZoneField(zone.id, { districtId: nextDist, thanaId: nextThana });
                        }}
                        className="w-full p-2 bg-white border border-slate-300 rounded-lg text-slate-900 cursor-pointer"
                      >
                        {BANGLADESH_64_DISTRICTS.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.nameEn}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="text-[11px] font-semibold text-slate-700 block mb-1">
                        {t('Thana / Upazila', 'থানা / উপজেলা')}
                      </label>
                      <select
                        value={zone.thanaId}
                        onChange={(e) => handleUpdateZoneField(zone.id, { thanaId: e.target.value })}
                        className="w-full p-2 bg-white border border-slate-300 rounded-lg text-slate-900 cursor-pointer"
                      >
                        {getThanasForDistrict(zone.districtId).map((th) => (
                          <option key={th.id} value={th.id}>
                            {th.nameEn}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="text-[11px] font-semibold text-slate-700 block mb-1">
                        {t('Custom Fee (৳0 = Free)', 'কাস্টম চার্জ (৳০ = ফ্রি)')}
                      </label>
                      <NumericInput
                        min={0}
                        step={1}
                        fallbackOnBlur={0}
                        value={zone.customFee ?? 0}
                        onValueChange={(val) => handleUpdateZoneField(zone.id, { customFee: Math.max(0, val) })}
                        className="w-full p-2 bg-white border border-slate-300 rounded-lg text-slate-900 font-mono tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-semibold text-slate-700 block mb-1">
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
                        className="w-full p-2 bg-white border border-slate-300 rounded-lg text-slate-900 font-mono tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-semibold text-slate-700 block mb-1">
                        {t('Latitude (optional)', 'অক্ষাংশ (ঐচ্ছিক)')}
                      </label>
                      <NumericInput
                        allowNegative
                        step={0.0001}
                        fallbackOnBlur={shopLat}
                        value={zone.lat ?? shopLat}
                        onValueChange={(val) => handleUpdateZoneField(zone.id, { lat: val })}
                        className="w-full p-2 bg-white border border-slate-300 rounded-lg text-slate-900 font-mono tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-semibold text-slate-700 block mb-1">
                        {t('Longitude (optional)', 'দ্রাঘিমাংশ (ঐচ্ছিক)')}
                      </label>
                      <NumericInput
                        allowNegative
                        step={0.0001}
                        fallbackOnBlur={shopLng}
                        value={zone.lng ?? shopLng}
                        onValueChange={(val) => handleUpdateZoneField(zone.id, { lng: val })}
                        className="w-full p-2 bg-white border border-slate-300 rounded-lg text-slate-900 font-mono tabular-nums"
                      />
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Add New Zone Creator */}
        {canEdit && (
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
            <h3 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
              <Plus className="w-3.5 h-3.5 text-indigo-700" />
              <span>{t('Add New Pickup / Delivery Zone', 'নতুন পিকআপ ও ডেলিভারি এলাকা যোগ করুন')}</span>
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
              <input
                type="text"
                value={newZoneNameEn}
                onChange={(e) => {
                  setNewZoneNameEn(e.target.value);
                  if (zoneError) setZoneError('');
                }}
                placeholder={t('Area Name (English, e.g. GEC Circle)', 'এলাকার নাম (ইংরেজি)')}
                className="p-2.5 bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
              <input
                type="text"
                value={newZoneNameBn}
                onChange={(e) => setNewZoneNameBn(e.target.value)}
                placeholder={t('Area Name (Bengali, optional)', 'বাংলা নাম (ঐচ্ছিক)')}
                className="p-2.5 bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
              <select
                value={newZoneDistrictId}
                onChange={(e) => handleDistrictChangeForNewZone(e.target.value)}
                className="p-2.5 bg-white border border-slate-300 rounded-xl text-slate-900 font-semibold cursor-pointer"
              >
                {BANGLADESH_64_DISTRICTS.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.nameEn} ({d.divisionEn})
                  </option>
                ))}
              </select>
              <select
                value={newZoneThanaId}
                onChange={(e) => setNewZoneThanaId(e.target.value)}
                className="p-2.5 bg-white border border-slate-300 rounded-xl text-slate-900 font-semibold cursor-pointer"
              >
                {getThanasForDistrict(newZoneDistrictId).map((th) => (
                  <option key={th.id} value={th.id}>
                    {th.nameEn}
                  </option>
                ))}
              </select>
              <div>
                <label className="text-[10px] font-semibold text-slate-600 block mb-0.5">
                  {t('Zone Fee (৳0 = Free)', 'জোন ফি (৳০ = ফ্রি)')}
                </label>
                <NumericInput
                  min={0}
                  step={1}
                  fallbackOnBlur={0}
                  value={newZoneCustomFee}
                  onValueChange={(val) => setNewZoneCustomFee(Math.max(0, val))}
                  className="w-full p-2 bg-white border border-slate-300 rounded-xl text-slate-900 font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="text-[10px] font-semibold text-slate-600 block mb-0.5">
                  {t('Coverage Radius (km)', 'জোন রেডিয়াস (কি.মি.)')}
                </label>
                <NumericInput
                  min={0.2}
                  max={25}
                  step={0.1}
                  fallbackOnBlur={1.0}
                  value={newZoneRadiusKm}
                  onValueChange={(val) => setNewZoneRadiusKm(Math.min(25, Math.max(0.2, val)))}
                  className="w-full p-2 bg-white border border-slate-300 rounded-xl text-slate-900 font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="text-[10px] font-semibold text-slate-600 block mb-0.5">
                  {t('Latitude (optional)', 'অক্ষাংশ (ঐচ্ছিক)')}
                </label>
                <input
                  type="text"
                  value={newZoneLat}
                  onChange={(e) => setNewZoneLat(e.target.value)}
                  placeholder={String(shopLat)}
                  className="w-full p-2 bg-white border border-slate-300 rounded-xl text-slate-900 font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="text-[10px] font-semibold text-slate-600 block mb-0.5">
                  {t('Longitude (optional)', 'দ্রাঘিমাংশ (ঐচ্ছিক)')}
                </label>
                <input
                  type="text"
                  value={newZoneLng}
                  onChange={(e) => setNewZoneLng(e.target.value)}
                  placeholder={String(shopLng)}
                  className="w-full p-2 bg-white border border-slate-300 rounded-xl text-slate-900 font-mono tabular-nums"
                />
              </div>
            </div>
            {zoneError && <p className="text-xs font-semibold text-rose-700">{zoneError}</p>}
            <div className="flex items-center justify-between gap-2 pt-1">
              <span className="text-[11px] text-slate-600">
                {t(
                  'Zones with ৳0 fee automatically qualify for Free Sample Garment Pickup & Delivery.',
                  '৳০ ফ্রি সেট করা এলাকাগুলো স্বয়ংক্রিয়ভাবে ফ্রি স্যাম্পল পিকআপ ও ডেলিভারি সুবিধা পাবে।'
                )}
              </span>
              <button
                type="button"
                onClick={handleAddZone}
                className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-2xs shrink-0 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t('Add Zone', 'জোন যোগ করুন')}</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Turnaround Times, Delivery Fees & Geo-Coordinates */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Turnaround & General Pickup/Delivery Fees */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-2xs">
          <h2 className="text-sm font-bold text-slate-950 flex items-center gap-2">
            <Clock className="w-4 h-4 text-indigo-700" />
            <span>{t('Delivery Turnaround Times & Fees', 'ডেলিভারি সময় ও চার্জ')}</span>
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="block text-slate-900 font-semibold">Standard Turnaround (Days)</label>
                {isZeroSetting(settings.standardDays ?? 4) && (
                  <span className="text-[11px] font-mono font-bold text-emerald-700">Same-Day (0d)</span>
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
                className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-600 disabled:opacity-60"
              />
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="block text-slate-900 font-semibold">Express Surcharge (৳)</label>
                {isZeroSetting(settings.expressFee ?? 250) && (
                  <span className="text-[11px] font-mono font-bold text-emerald-700">Free (৳0)</span>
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
                className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-600 disabled:opacity-60"
              />
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="block text-slate-900 font-semibold">Standard Doorstep Fee (৳)</label>
                {isZeroSetting(settings.standardPickupFee ?? 80) && (
                  <span className="text-[11px] font-mono font-bold text-emerald-700">Free (৳0)</span>
                )}
              </div>
              <input
                type="number"
                min={0}
                step={1}
                disabled={!canEdit}
                value={settings.standardPickupFee === '' ? '' : (settings.standardPickupFee ?? 80)}
                onChange={(e) => handleNumericDraftChange('standardPickupFee', e.target.value)}
                onBlur={() => handleNumericBlur('standardPickupFee')}
                className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-600 disabled:opacity-60"
              />
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="block text-slate-900 font-semibold">Technician Measurement Fee (৳)</label>
                {isZeroSetting(settings.measurementFee ?? 150) && (
                  <span className="text-[11px] font-mono font-bold text-emerald-700">Free (৳0)</span>
                )}
              </div>
              <input
                type="number"
                min={0}
                step={1}
                disabled={!canEdit}
                value={settings.measurementFee === '' ? '' : (settings.measurementFee ?? 150)}
                onChange={(e) => handleNumericDraftChange('measurementFee', e.target.value)}
                onBlur={() => handleNumericBlur('measurementFee')}
                className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-600 disabled:opacity-60"
              />
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="block text-slate-900 font-semibold">Express Markup (%)</label>
                {isZeroSetting(settings.expressMarkupPercent ?? 30) && (
                  <span className="text-[11px] font-mono font-bold text-emerald-700">Free (0%)</span>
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
                className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-600 disabled:opacity-60"
              />
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="block text-slate-900 font-semibold">Free Delivery Min Order (৳)</label>
                {isZeroSetting(settings.freePickupMinAmount ?? 1500) && (
                  <span className="text-[11px] font-mono font-bold text-emerald-700">Free All Orders</span>
                )}
              </div>
              <input
                type="number"
                min={0}
                step={1}
                disabled={!canEdit}
                value={settings.freePickupMinAmount === '' ? '' : (settings.freePickupMinAmount ?? 1500)}
                onChange={(e) => handleNumericDraftChange('freePickupMinAmount', e.target.value)}
                onBlur={() => handleNumericBlur('freePickupMinAmount')}
                className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-600 disabled:opacity-60"
              />
            </div>
          </div>
        </div>

        {/* Oxygen Geo-Coordinates & 3-Tier Delivery Rates */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-2xs">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-950 flex items-center gap-2">
              <Navigation className="w-4 h-4 text-indigo-700" />
              <span>{t('Workshop Geo-Hub & 3-Tier Rates', 'ওয়ার্কশপ জিপিএস ও ৩-স্তরের ডেলিভারি চার্জ')}</span>
            </h2>
            <span className="text-xs font-mono font-bold text-emerald-700 tabular-nums">
              {serviceRadiusKm} km limit
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block text-slate-900 font-semibold mb-1">Workshop Hub Area</label>
              <input
                type="text"
                disabled={!canEdit}
                value={settings.shopArea || 'Oxygen, Chattogram'}
                onChange={(e) => setSettings({ ...settings, shopArea: e.target.value })}
                className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600 disabled:opacity-60"
              />
            </div>

            <div>
              <label className="block text-slate-900 font-semibold mb-1">Own-Fabric Radius (km)</label>
              <NumericInput
                step="0.1"
                min={0.5}
                max={25}
                disabled={!canEdit}
                fallbackOnBlur={3.0}
                value={settings.pickupServiceRadiusKm ?? 3.0}
                onValueChange={(val) => setSettings({ ...settings, pickupServiceRadiusKm: val })}
                className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 font-mono tabular-nums font-bold focus:outline-none focus:ring-2 focus:ring-indigo-600 disabled:opacity-60"
              />
            </div>

            <div>
              <label className="block text-slate-900 font-semibold mb-1">Shop Latitude</label>
              <NumericInput
                allowNegative
                step="0.0001"
                disabled={!canEdit}
                fallbackOnBlur={DEFAULT_SHOP_LAT}
                value={settings.shopLat ?? DEFAULT_SHOP_LAT}
                onValueChange={(val) => setSettings({ ...settings, shopLat: val })}
                className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-600 disabled:opacity-60"
              />
            </div>

            <div>
              <label className="block text-slate-900 font-semibold mb-1">Shop Longitude</label>
              <NumericInput
                allowNegative
                step="0.0001"
                disabled={!canEdit}
                fallbackOnBlur={DEFAULT_SHOP_LNG}
                value={settings.shopLng ?? DEFAULT_SHOP_LNG}
                onValueChange={(val) => setSettings({ ...settings, shopLng: val })}
                className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-600 disabled:opacity-60"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100 text-xs">
            <div>
              <label className="block text-slate-900 font-semibold mb-1">Local ({serviceRadiusKm}km) Fee (৳)</label>
              <input
                type="number"
                min={0}
                step={1}
                disabled={!canEdit}
                value={settings.localPickupFee === '' ? '' : (settings.localPickupFee ?? 60)}
                onChange={(e) => handleNumericDraftChange('localPickupFee', e.target.value)}
                onBlur={() => handleNumericBlur('localPickupFee')}
                className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-600 disabled:opacity-60"
              />
            </div>

            <div>
              <label className="block text-slate-900 font-semibold mb-1">Chattogram City Fee (৳)</label>
              <input
                type="number"
                min={0}
                step={1}
                disabled={!canEdit}
                value={settings.chattogramCityDeliveryFee === '' ? '' : (settings.chattogramCityDeliveryFee ?? 80)}
                onChange={(e) => handleNumericDraftChange('chattogramCityDeliveryFee', e.target.value)}
                onBlur={() => handleNumericBlur('chattogramCityDeliveryFee')}
                className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-600 disabled:opacity-60"
              />
            </div>

            <div>
              <label className="block text-slate-900 font-semibold mb-1">Nationwide Courier (৳)</label>
              <input
                type="number"
                min={0}
                step={1}
                disabled={!canEdit}
                value={settings.nationwideCourierFee === '' ? '' : (settings.nationwideCourierFee ?? 120)}
                onChange={(e) => handleNumericDraftChange('nationwideCourierFee', e.target.value)}
                onBlur={() => handleNumericBlur('nationwideCourierFee')}
                className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-600 disabled:opacity-60"
              />
            </div>
          </div>
        </div>
      </div>

      {canEdit && (
        <div className="flex items-center justify-end gap-3">
          <button
            type="submit"
            disabled={saving}
            className="px-6 py-2.5 bg-purple-950 hover:bg-purple-900 text-cream-50 rounded-xl text-xs font-bold flex items-center gap-2 cursor-pointer shadow-xs whitespace-nowrap"
          >
            {saving ? <Check className="w-4 h-4 animate-pulse" /> : <Save className="w-4 h-4" />}
            <span>{saving ? t('Saving...', 'সংরক্ষণ হচ্ছে...') : t('Save Locations & Delivery Rules', 'লোকেশন ও ডেলিভারি নিয়ম সংরক্ষণ করুন')}</span>
          </button>
        </div>
      )}
    </form>
  );
};
