import React, { useState, useEffect, useMemo } from 'react';
import { useTailor } from '../../context/TailorContext';
import { GarmentItem } from '../../types/tailor';
import { ViewportPortal } from './ViewportPortal';
import { toBengaliNumerals } from '../../utils/currency';
import {
  Ruler,
  X,
  Info,
  Calculator,
  Shirt,
  Scissors,
  CheckCircle2,
  Sliders,
} from 'lucide-react';

export type SizeFitEase = 'slim' | 'regular' | 'comfort';

export interface SizeGuideTooltipProps {
  /** Active garment from the wizard to generate exact preset charts & field keys */
  activeGarment?: GarmentItem | null;
  /** Optional initial garment category key fallback: panjabi, shirt, suit, kameez, trouser, blouse */
  categoryKey?: string;
  /** Custom trigger button label */
  label?: string;
  /** Display variant: 'button' for standard button trigger, 'compact' for icon-only, 'card' for embedded panel */
  variant?: 'button' | 'compact' | 'card';
  /** Controlled measurement unit synced with Step 2 */
  unit?: 'inch' | 'cm';
  onUnitChange?: (unit: 'inch' | 'cm') => void;
  /** Controlled fit ease synced with Step 2 Wearing Comfort & Fit */
  fitEase?: SizeFitEase;
  onFitEaseChange?: (fit: SizeFitEase) => void;
  /** Currently selected preset key on active garment */
  selectedPresetKey?: string | null;
  /** Callback when user selects or calculates a size */
  onSelectSize?: (size: string, measurements: Record<string, number>, presetKey?: string) => void;
  className?: string;
}

interface SizeRow {
  size: string;
  presetKey?: string;
  primaryIn: number;
  chestIn: number;
  waistIn: number;
  hipIn: number;
  shoulderIn: number;
  sleeveIn: number;
  lengthIn: number;
  collarIn?: number;
  rawMeasurements?: Record<string, number>;
}

interface DynamicColumn {
  key: string;
  labelEn: string;
  labelBn: string;
}

const CATEGORY_SIZE_CHARTS: Record<string, { titleEn: string; titleBn: string; icon: React.ComponentType<{ className?: string }>; primaryMetric: 'chest' | 'waist' | 'bust'; rows: SizeRow[] }> = {
  panjabi: {
    titleEn: 'Panjabi & Kurta Size Guide',
    titleBn: 'পাঞ্জাবি ও কুর্তা সাইজ গাইড',
    icon: Shirt,
    primaryMetric: 'chest',
    rows: [
      { size: '38 (S)', presetKey: '38 (S)', primaryIn: 39, chestIn: 39, waistIn: 37, hipIn: 41, shoulderIn: 17.5, sleeveIn: 23.5, lengthIn: 39, collarIn: 15 },
      { size: '40 (M)', presetKey: '40 (M)', primaryIn: 41.5, chestIn: 41.5, waistIn: 39, hipIn: 43, shoulderIn: 18.25, sleeveIn: 24.5, lengthIn: 41, collarIn: 15.75 },
      { size: '42 (L)', presetKey: '42 (L)', primaryIn: 44, chestIn: 44, waistIn: 41, hipIn: 45, shoulderIn: 19, sleeveIn: 25.25, lengthIn: 43, collarIn: 16.5 },
      { size: '44 (XL)', presetKey: '44 (XL)', primaryIn: 46.5, chestIn: 46.5, waistIn: 43.5, hipIn: 47.5, shoulderIn: 19.75, sleeveIn: 26, lengthIn: 44.5, collarIn: 17.25 },
    ],
  },
  shirt: {
    titleEn: 'Formal & Casual Shirt Guide',
    titleBn: 'ফর্মাল ও ক্যাজুয়াল শার্ট গাইড',
    icon: Shirt,
    primaryMetric: 'chest',
    rows: [
      { size: 'S (36")', presetKey: 'S (36")', primaryIn: 37, chestIn: 37, waistIn: 33, hipIn: 37, shoulderIn: 17, sleeveIn: 23.5, lengthIn: 28.5, collarIn: 14.5 },
      { size: 'M (38")', presetKey: 'M (38")', primaryIn: 39, chestIn: 39, waistIn: 35.5, hipIn: 39, shoulderIn: 17.75, sleeveIn: 24.25, lengthIn: 29.5, collarIn: 15.25 },
      { size: 'L (40")', presetKey: 'L (40")', primaryIn: 41.5, chestIn: 41.5, waistIn: 38, hipIn: 41.5, shoulderIn: 18.5, sleeveIn: 25, lengthIn: 30.5, collarIn: 16 },
      { size: 'XL (42")', presetKey: 'XL (42")', primaryIn: 44, chestIn: 44, waistIn: 41, hipIn: 44, shoulderIn: 19.25, sleeveIn: 25.5, lengthIn: 31.5, collarIn: 16.75 },
      { size: 'XXL (44")', presetKey: 'XXL (44")', primaryIn: 46.5, chestIn: 46.5, waistIn: 44, hipIn: 46.5, shoulderIn: 20, sleeveIn: 26, lengthIn: 32, collarIn: 17.5 },
    ],
  },
  suit: {
    titleEn: 'Blazer, Suit & Tuxedo Guide',
    titleBn: 'ব্লেজার ও স্যুট সাইজ গাইড',
    icon: Scissors,
    primaryMetric: 'chest',
    rows: [
      { size: '36 Short/Reg', primaryIn: 36, chestIn: 36, waistIn: 30, hipIn: 37, shoulderIn: 17.0, sleeveIn: 24.0, lengthIn: 28.0 },
      { size: '38 Regular', primaryIn: 38, chestIn: 38, waistIn: 32, hipIn: 39, shoulderIn: 17.5, sleeveIn: 24.5, lengthIn: 29.0 },
      { size: '40 Regular', primaryIn: 40, chestIn: 40, waistIn: 34, hipIn: 41, shoulderIn: 18.0, sleeveIn: 25.0, lengthIn: 29.5 },
      { size: '42 Long', primaryIn: 42, chestIn: 42, waistIn: 36, hipIn: 43, shoulderIn: 18.5, sleeveIn: 25.5, lengthIn: 30.5 },
      { size: '44 Long', primaryIn: 44, chestIn: 44, waistIn: 38, hipIn: 45, shoulderIn: 19.0, sleeveIn: 26.0, lengthIn: 31.0 },
      { size: '46 Long', primaryIn: 46, chestIn: 46, waistIn: 40, hipIn: 47, shoulderIn: 19.5, sleeveIn: 26.5, lengthIn: 31.5 },
    ],
  },
  kameez: {
    titleEn: 'Kameez, Kurti & Salwar Suit Guide',
    titleBn: 'কামিজ ও থ্রি-পিস সাইজ গাইড',
    icon: Shirt,
    primaryMetric: 'bust',
    rows: [
      { size: '34 (XS)', presetKey: '34 (XS)', primaryIn: 34, chestIn: 34, waistIn: 30, hipIn: 36, shoulderIn: 13.5, sleeveIn: 17.0, lengthIn: 40 },
      { size: '36 (S)', presetKey: '36 (S)', primaryIn: 36, chestIn: 36, waistIn: 32, hipIn: 38, shoulderIn: 14.0, sleeveIn: 17.5, lengthIn: 41 },
      { size: '38 (M)', presetKey: '38 (M)', primaryIn: 38, chestIn: 38, waistIn: 34, hipIn: 40, shoulderIn: 14.5, sleeveIn: 18.0, lengthIn: 42 },
      { size: '40 (L)', presetKey: '40 (L)', primaryIn: 40, chestIn: 40, waistIn: 36, hipIn: 43, shoulderIn: 15.0, sleeveIn: 18.5, lengthIn: 43 },
      { size: '42 (XL)', presetKey: '42 (XL)', primaryIn: 42, chestIn: 42, waistIn: 38.5, hipIn: 45, shoulderIn: 15.5, sleeveIn: 19.0, lengthIn: 44 },
    ],
  },
  trouser: {
    titleEn: 'Pajama, Trouser & Pant Guide',
    titleBn: 'পায়জামা ও ট্রাউজার সাইজ গাইড',
    icon: Scissors,
    primaryMetric: 'waist',
    rows: [
      { size: '30" (Waist)', presetKey: '30" (Waist)', primaryIn: 30, chestIn: 30, waistIn: 30, hipIn: 36, shoulderIn: 0, sleeveIn: 0, lengthIn: 38 },
      { size: '32" (Waist)', presetKey: '32" (Waist)', primaryIn: 32, chestIn: 32, waistIn: 32, hipIn: 38, shoulderIn: 0, sleeveIn: 0, lengthIn: 39 },
      { size: '34" (Waist)', presetKey: '34" (Waist)', primaryIn: 34, chestIn: 34, waistIn: 34, hipIn: 40.5, shoulderIn: 0, sleeveIn: 0, lengthIn: 40 },
      { size: '36" (Waist)', presetKey: '36" (Waist)', primaryIn: 36, chestIn: 36, waistIn: 36, hipIn: 43, shoulderIn: 0, sleeveIn: 0, lengthIn: 41 },
      { size: '38" (Waist)', presetKey: '38" (Waist)', primaryIn: 38, chestIn: 38, waistIn: 38, hipIn: 45, shoulderIn: 0, sleeveIn: 0, lengthIn: 41.5 },
    ],
  },
  blouse: {
    titleEn: 'Saree Blouse Size Guide',
    titleBn: 'শাড়ি ব্লাউজ সাইজ গাইড',
    icon: Shirt,
    primaryMetric: 'bust',
    rows: [
      { size: '32 (Bust)', presetKey: '32 (Bust)', primaryIn: 32, chestIn: 32, waistIn: 27, hipIn: 34, shoulderIn: 12.5, sleeveIn: 9.5, lengthIn: 13.5 },
      { size: '34 (Bust)', presetKey: '34 (Bust)', primaryIn: 34, chestIn: 34, waistIn: 29, hipIn: 36, shoulderIn: 13.0, sleeveIn: 10.0, lengthIn: 14.0 },
      { size: '36 (Bust)', presetKey: '36 (Bust)', primaryIn: 36, chestIn: 36, waistIn: 31, hipIn: 38, shoulderIn: 13.5, sleeveIn: 10.5, lengthIn: 14.5 },
      { size: '38 (Bust)', presetKey: '38 (Bust)', primaryIn: 38, chestIn: 38, waistIn: 33, hipIn: 40, shoulderIn: 14.0, sleeveIn: 11.0, lengthIn: 15.0 },
      { size: '40 (Bust)', presetKey: '40 (Bust)', primaryIn: 40, chestIn: 40, waistIn: 35, hipIn: 42, shoulderIn: 14.5, sleeveIn: 11.5, lengthIn: 15.5 },
    ],
  },
};

function resolveCategoryFromGarment(garmentOrId?: string | GarmentItem | null): string {
  const key = typeof garmentOrId === 'string'
    ? garmentOrId.toLowerCase()
    : `${garmentOrId?.id || ''} ${garmentOrId?.slug || ''} ${garmentOrId?.nameEn || ''}`.toLowerCase();

  if (key.includes('blouse')) return 'blouse';
  if (key.includes('pant') || key.includes('trouser') || key.includes('pajama')) return 'trouser';
  if (key.includes('shirt')) return 'shirt';
  if (key.includes('suit') || key.includes('blazer')) return 'suit';
  if (key.includes('three-piece') || key.includes('kameez') || key.includes('kurti') || key.includes('burkha') || key.includes('abaya') || key.includes('frock')) {
    return 'kameez';
  }
  if (key.includes('panjabi') || key.includes('kurta')) return 'panjabi';
  return CATEGORY_SIZE_CHARTS[key] ? key : 'panjabi';
}

export const SizeGuideTooltip: React.FC<SizeGuideTooltipProps> = ({
  activeGarment,
  categoryKey = 'panjabi',
  label,
  variant = 'button',
  unit: controlledUnit,
  onUnitChange,
  fitEase: controlledFitEase,
  onFitEaseChange,
  selectedPresetKey,
  onSelectSize,
  className = '',
}) => {
  const { t, lang } = useTailor();
  const fmtNum = (val: number | string) => (lang === 'bn' ? toBengaliNumerals(val) : String(val));

  const hasGarmentPresets = Boolean(
    activeGarment?.sizePresets && Object.keys(activeGarment.sizePresets).length > 0
  );

  const mappedCategory = useMemo(
    () => resolveCategoryFromGarment(activeGarment || categoryKey),
    [activeGarment, categoryKey]
  );

  const [isOpen, setIsOpen] = useState(false);
  const [activeCategory, setActiveCategory] = useState<string>(
    hasGarmentPresets ? 'active_garment' : mappedCategory
  );
  const [internalUnit, setInternalUnit] = useState<'inch' | 'cm'>(controlledUnit || 'inch');
  const [internalFitEase, setInternalFitEase] = useState<SizeFitEase>(controlledFitEase || 'regular');

  const unit = controlledUnit ?? internalUnit;
  const fitEase = controlledFitEase ?? internalFitEase;

  // Build exact chart data directly from activeGarment.sizePresets when available
  const activeGarmentChart = useMemo(() => {
    if (!activeGarment || !hasGarmentPresets || !activeGarment.sizePresets) return null;

    const presetEntries = Object.entries(activeGarment.sizePresets);
    const firstSpec = presetEntries[0]?.[1] || {};
    const specKeys = Object.keys(firstSpec);

    const schemaMap = new Map<string, { labelEn: string; labelBn: string }>();
    (activeGarment.measurement_schema?.fields || []).forEach((f) => {
      schemaMap.set(f.key, { labelEn: f.label_en, labelBn: f.label_bn });
    });
    (activeGarment.measurementFields || []).forEach((f) => {
      const k = f.key || f.id;
      if (!schemaMap.has(k)) {
        schemaMap.set(k, { labelEn: f.nameEn, labelBn: f.nameBn });
      }
    });

    const columns: DynamicColumn[] = specKeys.slice(0, 6).map((k) => {
      const meta = schemaMap.get(k);
      return {
        key: k,
        labelEn: meta?.labelEn || k.replace(/_/g, ' '),
        labelBn: meta?.labelBn || k,
      };
    });

    let primaryKey = 'chest';
    let primaryMetric: 'chest' | 'waist' | 'bust' = 'chest';
    if (specKeys.includes('bust')) {
      primaryKey = 'bust';
      primaryMetric = 'bust';
    } else if (specKeys.includes('chest')) {
      primaryKey = 'chest';
      primaryMetric = 'chest';
    } else if (specKeys.includes('chest_loose')) {
      primaryKey = 'chest_loose';
      primaryMetric = 'chest';
    } else if (specKeys.includes('waist')) {
      primaryKey = 'waist';
      primaryMetric = 'waist';
    } else if (specKeys.length > 0) {
      primaryKey = specKeys[0];
    }

    const rows: SizeRow[] = presetEntries.map(([presetKey, vals]) => ({
      size: presetKey,
      presetKey,
      primaryIn: vals[primaryKey] ?? 38,
      chestIn: vals.chest ?? vals.bust ?? vals.chest_loose ?? vals.waist ?? 0,
      waistIn: vals.waist ?? vals.underbust ?? 0,
      hipIn: vals.hip ?? vals.bottom_flare ?? 0,
      shoulderIn: vals.shoulder ?? 0,
      sleeveIn: vals.sleeve ?? vals.sleeve_length ?? 0,
      lengthIn:
        vals.length ??
        vals.shirt_length ??
        vals.kameez_length ??
        vals.blouse_length ??
        0,
      collarIn: vals.neck,
      rawMeasurements: { ...vals },
    }));

    return {
      titleEn: `${activeGarment.nameEn} Size Matrix`,
      titleBn: `${activeGarment.nameBn} সাইজ চার্ট`,
      primaryKey,
      primaryMetric,
      columns,
      rows,
    };
  }, [activeGarment, hasGarmentPresets]);

  const currentMetric: 'chest' | 'waist' | 'bust' = useMemo(() => {
    if (activeCategory === 'active_garment' && activeGarmentChart) {
      return activeGarmentChart.primaryMetric;
    }
    return (CATEGORY_SIZE_CHARTS[activeCategory] || CATEGORY_SIZE_CHARTS.panjabi).primaryMetric;
  }, [activeCategory, activeGarmentChart]);

  const defaultPrimaryInch = useMemo(() => {
    const activeRows =
      activeCategory === 'active_garment' && activeGarmentChart
        ? activeGarmentChart.rows
        : (CATEGORY_SIZE_CHARTS[activeCategory] || CATEGORY_SIZE_CHARTS.panjabi).rows;
    const midIdx = Math.min(1, Math.max(0, activeRows.length - 1));
    return activeRows[midIdx]?.primaryIn || 38;
  }, [activeCategory, activeGarmentChart]);

  const [userPrimaryInput, setUserPrimaryInput] = useState<string>(() =>
    unit === 'cm' ? Math.round(defaultPrimaryInch * 2.54).toString() : defaultPrimaryInch.toString()
  );

  // Sync active tab and default input cleanly when garment or modal open state changes
  useEffect(() => {
    setActiveCategory(hasGarmentPresets ? 'active_garment' : mappedCategory);
  }, [hasGarmentPresets, mappedCategory, activeGarment?.id]);

  useEffect(() => {
    if (!isOpen) return;
    setUserPrimaryInput(
      unit === 'cm' ? Math.round(defaultPrimaryInch * 2.54).toString() : defaultPrimaryInch.toString()
    );
  }, [isOpen, activeCategory, defaultPrimaryInch, unit]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

  const handleSetUnit = (nextUnit: 'inch' | 'cm') => {
    if (nextUnit === unit) return;
    const parsed = parseFloat(userPrimaryInput);
    if (!isNaN(parsed) && parsed > 0) {
      const converted = nextUnit === 'cm' ? (parsed * 2.54).toFixed(1) : (parsed / 2.54).toFixed(1);
      setUserPrimaryInput(converted.replace(/\.0$/, ''));
    }
    setInternalUnit(nextUnit);
    onUnitChange?.(nextUnit);
  };

  const handleSetFitEase = (nextFit: SizeFitEase) => {
    setInternalFitEase(nextFit);
    onFitEaseChange?.(nextFit);
  };

  const chartMeta = useMemo(() => {
    if (activeCategory === 'active_garment' && activeGarmentChart) {
      return activeGarmentChart;
    }
    return CATEGORY_SIZE_CHARTS[activeCategory] || CATEGORY_SIZE_CHARTS.panjabi;
  }, [activeCategory, activeGarmentChart]);

  const convertVal = (valIn: number): string => {
    if (!valIn) return '-';
    const raw = unit === 'cm' ? (valIn * 2.54).toFixed(1) : valIn.toString();
    return fmtNum(raw);
  };
  const unitSuffix = unit === 'inch' ? '"' : t(' cm', ' সেমি');

  // Automated Size Recommendation Calculator
  const recommendedRow = useMemo(() => {
    const valNum = parseFloat(userPrimaryInput);
    if (isNaN(valNum) || valNum <= 0 || chartMeta.rows.length === 0) return null;

    const inputInInches = unit === 'cm' ? valNum / 2.54 : valNum;

    let easeOffset = 0;
    if (fitEase === 'slim') easeOffset = -0.5;
    if (fitEase === 'comfort') easeOffset = 1.0;

    const targetValue = inputInInches + easeOffset;

    let closestRow = chartMeta.rows[0];
    let minDiff = Math.abs(chartMeta.rows[0].primaryIn - targetValue);

    for (const row of chartMeta.rows) {
      const diff = Math.abs(row.primaryIn - targetValue);
      if (diff < minDiff) {
        minDiff = diff;
        closestRow = row;
      }
    }

    return closestRow;
  }, [userPrimaryInput, unit, fitEase, chartMeta.rows]);

  const handleSelectAndClose = (row: SizeRow) => {
    const payload: Record<string, number> = row.rawMeasurements
      ? { ...row.rawMeasurements }
      : {
          chest: row.chestIn,
          bust: row.chestIn,
          waist: row.waistIn,
          hip: row.hipIn,
          shoulder: row.shoulderIn,
          sleeve: row.sleeveIn,
          sleeve_length: row.sleeveIn,
          length: row.lengthIn,
          shirt_length: row.lengthIn,
          kameez_length: row.lengthIn,
          blouse_length: row.lengthIn,
          ...(row.collarIn ? { neck: row.collarIn } : {}),
        };

    onSelectSize?.(row.size, payload, row.presetKey);
    setIsOpen(false);
  };

  const primaryInputLabel =
    currentMetric === 'waist'
      ? t(
          `Your Waist Measurement (${unit === 'inch' ? 'Inches' : 'CM'})`,
          `কোমরের মাপ (${unit === 'inch' ? 'ইঞ্চি' : 'সেমি'})`
        )
      : currentMetric === 'bust'
      ? t(
          `Your Bust / Chest Measurement (${unit === 'inch' ? 'Inches' : 'CM'})`,
          `বুকের বা বাস্টের ঘের (${unit === 'inch' ? 'ইঞ্চি' : 'সেমি'})`
        )
      : t(
          `Your Chest Measurement (${unit === 'inch' ? 'Inches' : 'CM'})`,
          `বুকের ঘের বা চেস্ট মাপ (${unit === 'inch' ? 'ইঞ্চি' : 'সেমি'})`
        );

  return (
    <>
      {/* Trigger Button Variants */}
      {variant === 'button' && (
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          className={`inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[#FCFBF8] hover:bg-[#E8ECF2] text-[#2C3A52] text-[10px] sm:text-[11px] font-bold leading-tight transition-colors cursor-pointer border border-[#C5CBD4] shadow-2xs whitespace-nowrap min-w-0 max-w-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2C3A52]/30 ${className}`}
          title={t('Interactive Size Guide & Measurement Calculator', 'ইন্টারেক্টিভ সাইজ গাইড ও মাপ ক্যালকুলেটর')}
        >
          <Sliders className="w-3 h-3 text-[#2C3A52] shrink-0" />
          <span className="truncate">{label || t('Size Guide & Calculator', 'সাইজ গাইড ও ক্যালকুলেটর')}</span>
        </button>
      )}

      {variant === 'compact' && (
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          className={`p-1.5 rounded-lg bg-[#EFECE6] hover:bg-[#E8ECF2] text-[#2C3A52] border border-[#C5CBD4] transition-colors cursor-pointer shrink-0 ${className}`}
          title={t('Size Guide', 'সাইজ গাইড')}
        >
          <Ruler className="w-4 h-4 text-[#2C3A52]" />
        </button>
      )}

      {variant === 'card' && (
        <div className={`p-4 bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] space-y-3 ${className}`}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Ruler className="w-4 h-4 text-[#2C3A52]" />
              <h4 className="text-xs font-bold text-[#1E2530]">{t('Standard Fit Assistance', 'সাইজ ও ফিটিং গাইড')}</h4>
            </div>
            <button
              type="button"
              onClick={() => setIsOpen(true)}
              className="text-xs font-bold text-[#2C3A52] hover:underline cursor-pointer whitespace-nowrap shrink-0"
            >
              {t('View Full Chart', 'সম্পূর্ণ সাইজ চার্ট')}
            </button>
          </div>
          <p className="text-xs text-[#434C5E]">
            {t('Not sure about your dimensions? Use our interactive calculator to derive exact atelier sizes.', 'আপনার মাপ সম্পর্কে নিশ্চিত নন? ক্যালকুলেটর ব্যবহার করে সঠিক মাপ জানুন।')}
          </p>
        </div>
      )}

      {/* Interactive Size Guide Modal Dialog */}
      {isOpen && (
        <ViewportPortal>
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-[#1E2530]/65 backdrop-blur-xs overscroll-contain animate-fadeIn"
            onClick={(e) => {
              if (e.target === e.currentTarget) setIsOpen(false);
            }}
            role="dialog"
            aria-modal="true"
            aria-label={t('Interactive Bespoke Size & Fit Guide', 'ইন্টারেক্টিভ সাইজ ও ফিটিং নির্দেশিকা')}
          >
            <div className="bg-[#FCFBF8] rounded-3xl max-w-3xl w-full max-h-[92dvh] flex flex-col shadow-2xl border border-[#C5CBD4] overflow-hidden my-auto animate-modalPop">
              {/* Modal Header */}
              <div className="px-5 py-4 bg-[#F6F4EF] border-b border-[#DCE0E6] flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-[#2C3A52] text-[#FCFBF8] flex items-center justify-center shadow-xs shrink-0">
                    <Ruler className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-base sm:text-lg font-bold text-[#1E2530] font-serif-title leading-tight truncate">
                      {t('Interactive Bespoke Size & Fit Guide', 'ইন্টারেক্টিভ সাইজ ও ফিটিং নির্দেশিকা')}
                    </h3>
                    <p className="text-xs text-[#434C5E] truncate">
                      {activeGarment
                        ? t(
                            `Tailored chart & smart size match for ${activeGarment.nameEn}`,
                            `${activeGarment.nameBn}-এর জন্য সঠিক মাপের চার্ট ও স্মার্ট ক্যালকুলেটর`
                          )
                        : t(
                            'Standardized anatomical body measurements & instant size calculator',
                            'সঠিক মাপ নির্ধারণে সহায়ক চার্ট ও সাইজ ক্যালকুলেটর'
                          )}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  aria-label={t('Close Size Guide', 'সাইজ গাইড বন্ধ করুন')}
                  className="p-2 text-[#434C5E] hover:text-[#1E2530] rounded-xl hover:bg-[#EFECE6] transition-colors cursor-pointer shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Modal Scrollable Body */}
              <div className="p-4 sm:p-6 overflow-y-auto space-y-5 flex-1 text-xs text-[#1E2530]">
                {/* Category Selector Tabs */}
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1.5 no-scrollbar border-b border-[#DCE0E6]">
                  {activeGarmentChart && (
                    <button
                      type="button"
                      onClick={() => setActiveCategory('active_garment')}
                      className={`px-3 py-2 rounded-xl text-xs font-bold transition-all shrink-0 flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                        activeCategory === 'active_garment'
                          ? 'bg-[#2C3A52] text-[#FCFBF8] shadow-xs'
                          : 'bg-[#EFECE6] text-[#1E2530] hover:bg-[#E8ECF2] border border-[#C5CBD4]'
                      }`}
                    >
                      <Shirt className={`w-3.5 h-3.5 ${activeCategory === 'active_garment' ? 'text-[#FCFBF8]' : 'text-[#2C3A52]'}`} />
                      <span>{activeGarment ? t(activeGarment.nameEn, activeGarment.nameBn) : t('This Garment', 'এই পোশাক')}</span>
                    </button>
                  )}

                  {Object.keys(CATEGORY_SIZE_CHARTS).map((key) => {
                    const cat = CATEGORY_SIZE_CHARTS[key];
                    const IconComp = cat.icon;
                    const isActive = activeCategory === key;

                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setActiveCategory(key)}
                        className={`px-3 py-2 rounded-xl text-xs font-bold transition-all shrink-0 flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                          isActive
                            ? 'bg-[#2C3A52] text-[#FCFBF8] shadow-xs'
                            : 'bg-[#EFECE6] text-[#1E2530] hover:bg-[#E8ECF2] border border-[#C5CBD4]'
                        }`}
                      >
                        <IconComp className={`w-3.5 h-3.5 ${isActive ? 'text-[#FCFBF8]' : 'text-[#2C3A52]'}`} />
                        <span>{t(cat.titleEn.split(' ')[0], cat.titleBn.split(' ')[0])}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Calculator Section */}
                <div className="bg-[#F6F4EF] rounded-2xl p-4 sm:p-5 border border-[#DCE0E6] space-y-4">
                  <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-[#DCE0E6] pb-3">
                    <div className="flex items-center gap-2">
                      <Calculator className="w-4 h-4 text-[#2C3A52]" />
                      <h4 className="font-bold text-sm text-[#1E2530]">{t('Smart Size Calculator', 'স্মার্ট সাইজ ক্যালকুলেটর')}</h4>
                    </div>

                    {/* Unit Switcher (Synced with Step 2) */}
                    <div className="flex items-center bg-[#FCFBF8] p-1 rounded-xl border border-[#C5CBD4]">
                      <button
                        type="button"
                        onClick={() => handleSetUnit('inch')}
                        className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                          unit === 'inch' ? 'bg-[#2C3A52] text-[#FCFBF8] shadow-2xs' : 'text-[#434C5E] hover:text-[#1E2530]'
                        }`}
                      >
                        {t('Inches (")', 'ইঞ্চি (")')}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSetUnit('cm')}
                        className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                          unit === 'cm' ? 'bg-[#2C3A52] text-[#FCFBF8] shadow-2xs' : 'text-[#434C5E] hover:text-[#1E2530]'
                        }`}
                      >
                        {t('CM (সেমি)', 'সেমি')}
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {/* Step 1: Primary Body Measurement Input */}
                    <div>
                      <label className="block text-xs font-bold text-[#1E2530] mb-1.5">
                        {primaryInputLabel}
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          inputMode="decimal"
                          value={userPrimaryInput}
                          onChange={(e) => setUserPrimaryInput(e.target.value)}
                          placeholder={unit === 'inch' ? defaultPrimaryInch.toString() : Math.round(defaultPrimaryInch * 2.54).toString()}
                          className="w-full px-3.5 py-2 rounded-xl bg-[#FCFBF8] border border-[#C5CBD4] text-sm font-bold text-[#1E2530] font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/25"
                        />
                        <span className="text-xs font-bold text-[#434C5E] font-mono shrink-0">
                          {unit === 'inch' ? t('in', 'ইঞ্চি') : t('cm', 'সেমি')}
                        </span>
                      </div>
                    </div>

                    {/* Step 2: Fit Ease Selection (Synced with Step 2 Wearing Comfort & Fit) */}
                    <div>
                      <label className="block text-xs font-bold text-[#1E2530] mb-1.5">
                        {t('Preferred Fit Silhouette', 'পছন্দের ফিটিং টাইপ')}
                      </label>
                      <div className="grid grid-cols-3 gap-1.5">
                        {(['slim', 'regular', 'comfort'] as const).map((mode) => (
                          <button
                            key={mode}
                            type="button"
                            onClick={() => handleSetFitEase(mode)}
                            className={`py-2 px-2 rounded-xl text-[11px] font-bold border transition-all cursor-pointer whitespace-nowrap ${
                              fitEase === mode
                                ? 'bg-[#2C3A52] text-[#FCFBF8] border-[#2C3A52] shadow-2xs'
                                : 'bg-[#FCFBF8] text-[#434C5E] border-[#C5CBD4] hover:border-[#2C3A52]'
                            }`}
                          >
                            {mode === 'slim' && t('Slim Fit', 'স্লিম ফিট')}
                            {mode === 'regular' && t('Regular', 'রেগুলার')}
                            {mode === 'comfort' && t('Comfort', 'আরামদায়ক')}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Recommendation Box */}
                  {recommendedRow && (
                    <div className="mt-2 p-3.5 bg-[#FCFBF8] rounded-xl border border-[#C5CBD4] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                      <div className="space-y-0.5">
                        <span className="text-[11px] font-semibold text-[#434C5E] block">
                          {t('Recommended Size Match', 'প্রস্তাবিত সাইজ')}
                        </span>
                        <div className="flex items-baseline gap-2 flex-wrap">
                          <span className="text-lg font-black text-[#1E2530] font-mono tabular-nums">
                            {recommendedRow.size}
                          </span>
                          <span className="text-xs text-[#434C5E] font-mono tabular-nums">
                            {recommendedRow.chestIn > 0
                              ? `${t('Chest:', 'চেস্ট:')} ${convertVal(recommendedRow.chestIn)}${unitSuffix}`
                              : ''}
                            {recommendedRow.chestIn > 0 && recommendedRow.waistIn > 0 ? ' · ' : ''}
                            {recommendedRow.waistIn > 0
                              ? `${t('Waist:', 'কোমর:')} ${convertVal(recommendedRow.waistIn)}${unitSuffix}`
                              : ''}
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleSelectAndClose(recommendedRow)}
                        className="px-4 py-2 bg-[#2C3A52] hover:bg-[#1F2A3D] text-[#FCFBF8] font-bold rounded-xl text-xs flex items-center gap-1.5 shadow-xs cursor-pointer shrink-0 whitespace-nowrap transition-colors"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>{t('Use This Recommended Size', 'এই সাইজ বেছে নিন')}</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* Standard Measurement Matrix Table */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <h4 className="font-bold text-xs tracking-wide text-[#1E2530]">
                      {t(chartMeta.titleEn, chartMeta.titleBn)} ({unit === 'inch' ? t('Inches', 'ইঞ্চি') : t('CM', 'সেমি')})
                    </h4>
                    <span className="text-[11px] text-[#434C5E]">
                      {t('Standard Tailored Dimensions', 'স্ট্যান্ডার্ড দর্জি মাপ')}
                    </span>
                  </div>

                  <div className="overflow-x-auto rounded-2xl border border-[#DCE0E6] shadow-2xs bg-[#FCFBF8]">
                    {activeCategory === 'active_garment' && activeGarmentChart ? (
                      <table className="w-full text-left text-xs">
                        <thead className="bg-[#EFECE6] text-[#1E2530] font-bold border-b border-[#DCE0E6] uppercase tracking-wider">
                          <tr>
                            <th className="py-2.5 px-3 whitespace-nowrap">{t('Size', 'সাইজ')}</th>
                            {activeGarmentChart.columns.map((col) => (
                              <th key={col.key} className="py-2.5 px-3 whitespace-nowrap">
                                {t(col.labelEn, col.labelBn)}
                              </th>
                            ))}
                            <th className="py-2.5 px-3 text-right whitespace-nowrap">{t('Action', 'নির্বাচন')}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#DCE0E6]">
                          {activeGarmentChart.rows.map((row) => {
                            const isCurrentPreset = Boolean(selectedPresetKey && row.presetKey === selectedPresetKey);
                            const isRecommended = recommendedRow?.size === row.size;

                            return (
                              <tr
                                key={row.size}
                                className={`transition-colors ${
                                  isCurrentPreset
                                    ? 'bg-[#E8ECF2]/80 font-bold'
                                    : isRecommended
                                    ? 'bg-[#F6F4EF] font-semibold'
                                    : 'hover:bg-[#F6F4EF]/70'
                                }`}
                              >
                                <td className="py-3 px-3 font-bold text-[#1E2530] font-mono tabular-nums whitespace-nowrap">
                                  {row.size}
                                </td>
                                {activeGarmentChart.columns.map((col) => (
                                  <td
                                    key={col.key}
                                    className="py-3 px-3 text-[#434C5E] font-mono tabular-nums whitespace-nowrap"
                                  >
                                    {convertVal(row.rawMeasurements?.[col.key] ?? 0)}
                                    {row.rawMeasurements?.[col.key] ? unitSuffix : ''}
                                  </td>
                                ))}
                                <td className="py-3 px-3 text-right whitespace-nowrap">
                                  <button
                                    type="button"
                                    onClick={() => handleSelectAndClose(row)}
                                    className={`px-3 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
                                      isCurrentPreset
                                        ? 'bg-[#2C3A52] text-[#FCFBF8]'
                                        : isRecommended
                                        ? 'bg-[#2C3A52]/90 hover:bg-[#2C3A52] text-[#FCFBF8]'
                                        : 'bg-[#EFECE6] hover:bg-[#2C3A52] hover:text-[#FCFBF8] text-[#1E2530]'
                                    }`}
                                  >
                                    {isCurrentPreset ? t('Selected', 'বাছাইকৃত') : t('Select', 'বাছাই')}
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    ) : (
                      <table className="w-full text-left text-xs">
                        <thead className="bg-[#EFECE6] text-[#1E2530] font-bold border-b border-[#DCE0E6] uppercase tracking-wider">
                          <tr>
                            <th className="py-2.5 px-3 whitespace-nowrap">{t('Size', 'সাইজ')}</th>
                            <th className="py-2.5 px-3 whitespace-nowrap">{t('Chest/Bust', 'বুক')}</th>
                            <th className="py-2.5 px-3 whitespace-nowrap">{t('Waist', 'কোমর')}</th>
                            <th className="py-2.5 px-3 whitespace-nowrap">{t('Hip', 'হিপ')}</th>
                            <th className="py-2.5 px-3 whitespace-nowrap">{t('Shoulder', 'কাঁধ')}</th>
                            <th className="py-2.5 px-3 whitespace-nowrap">{t('Sleeve', 'হাতা')}</th>
                            <th className="py-2.5 px-3 whitespace-nowrap">{t('Length', 'লম্বা')}</th>
                            <th className="py-2.5 px-3 text-right whitespace-nowrap">{t('Action', 'নির্বাচন')}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#DCE0E6]">
                          {chartMeta.rows.map((row) => {
                            const isCurrentPreset = Boolean(selectedPresetKey && row.presetKey === selectedPresetKey);
                            const isRecommended = recommendedRow?.size === row.size;

                            return (
                              <tr
                                key={row.size}
                                className={`transition-colors ${
                                  isCurrentPreset
                                    ? 'bg-[#E8ECF2]/80 font-bold'
                                    : isRecommended
                                    ? 'bg-[#F6F4EF] font-semibold'
                                    : 'hover:bg-[#F6F4EF]/70'
                                }`}
                              >
                                <td className="py-3 px-3 font-bold text-[#1E2530] font-mono tabular-nums whitespace-nowrap">
                                  {row.size}
                                </td>
                                <td className="py-3 px-3 text-[#434C5E] font-mono tabular-nums whitespace-nowrap">
                                  {convertVal(row.chestIn)}{row.chestIn ? unitSuffix : ''}
                                </td>
                                <td className="py-3 px-3 text-[#434C5E] font-mono tabular-nums whitespace-nowrap">
                                  {convertVal(row.waistIn)}{row.waistIn ? unitSuffix : ''}
                                </td>
                                <td className="py-3 px-3 text-[#434C5E] font-mono tabular-nums whitespace-nowrap">
                                  {convertVal(row.hipIn)}{row.hipIn ? unitSuffix : ''}
                                </td>
                                <td className="py-3 px-3 text-[#434C5E] font-mono tabular-nums whitespace-nowrap">
                                  {convertVal(row.shoulderIn)}{row.shoulderIn ? unitSuffix : ''}
                                </td>
                                <td className="py-3 px-3 text-[#434C5E] font-mono tabular-nums whitespace-nowrap">
                                  {convertVal(row.sleeveIn)}{row.sleeveIn ? unitSuffix : ''}
                                </td>
                                <td className="py-3 px-3 text-[#434C5E] font-mono tabular-nums whitespace-nowrap">
                                  {convertVal(row.lengthIn)}{row.lengthIn ? unitSuffix : ''}
                                </td>
                                <td className="py-3 px-3 text-right whitespace-nowrap">
                                  <button
                                    type="button"
                                    onClick={() => handleSelectAndClose(row)}
                                    className={`px-3 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
                                      isCurrentPreset
                                        ? 'bg-[#2C3A52] text-[#FCFBF8]'
                                        : isRecommended
                                        ? 'bg-[#2C3A52]/90 hover:bg-[#2C3A52] text-[#FCFBF8]'
                                        : 'bg-[#EFECE6] hover:bg-[#2C3A52] hover:text-[#FCFBF8] text-[#1E2530]'
                                    }`}
                                  >
                                    {isCurrentPreset ? t('Selected', 'বাছাইকৃত') : t('Select', 'বাছাই')}
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    )}
                  </div>
                </div>

                {/* Anatomy Measuring Tip Box */}
                <div className="bg-[#F6F4EF] rounded-2xl p-4 border border-[#DCE0E6] space-y-2">
                  <div className="flex items-center gap-1.5 font-bold text-[#1E2530]">
                    <Info className="w-4 h-4 text-[#2C3A52]" />
                    <span>{t('Anatomical Measuring Technique', 'সঠিক মাপ নেওয়ার কৌশল')}</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[#434C5E]">
                    <p>
                      • <strong>{currentMetric === 'waist' ? t('Waist:', 'কোমর:') : t('Chest/Bust:', 'বুক/চেস্ট:')}</strong>{' '}
                      {currentMetric === 'waist'
                        ? t('Measure naturally around your trouser waistband level keeping 1 finger ease.', 'যেখানে প্যান্টের বেল্ট পরেন, সেই বরাবর এক আঙুল ফাঁকা রেখে মাপ নিন।')
                        : t('Wrap tape around the fullest part of chest keeping 1 finger ease.', 'বুকের সর্বোচ্চ অংশের ওপর ফিতা রেখে এক আঙুল ফাঁকা রাখুন।')}
                    </p>
                    <p>
                      • <strong>{t('Shoulder:', 'কাঁধ/শোন্ডার:')}</strong>{' '}
                      {t('Measure from one shoulder bone corner across the back to the other.', 'এক কাঁধের হাড় থেকে অন্য কাঁধের হাড় পর্যন্ত মেপে নিন।')}
                    </p>
                  </div>
                </div>
              </div>

              {/* Modal Footer */}
              <div className="p-4 bg-[#F6F4EF] border-t border-[#DCE0E6] flex items-center justify-between gap-3 shrink-0">
                <span className="text-[11px] font-semibold text-[#434C5E]">
                  {selectedPresetKey
                    ? `${t('Active Preset:', 'বর্তমান সাইজ:')} ${selectedPresetKey}`
                    : t('Selecting any row applies dimensions immediately', 'যেকোনো সাইজ বাছাই করলে সাথে সাথে মাপ যুক্ত হবে')}
                </span>

                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  className="px-5 py-2 bg-[#2C3A52] hover:bg-[#1F2A3D] text-[#FCFBF8] rounded-xl text-xs font-bold transition-colors shadow-xs cursor-pointer whitespace-nowrap"
                >
                  {t('Close Guide', 'বন্ধ করুন')}
                </button>
              </div>
            </div>
          </div>
        </ViewportPortal>
      )}
    </>
  );
};
