import { GarmentItem } from '../types/tailor';
import { GARMENTS_DATA } from '../data/garments';
import { toBengaliNumerals } from './currency';
import { isSafePickupPhotoUrl, PickupPhotoItem } from '../components/staff/PickupManifestBlock';

export interface ResolvedDesignOption {
  groupId: string;
  optionId: string;
  groupLabel: string;
  optionLabel: string;
  optionLabelEn: string;
  customImage?: string;
}

export interface ResolvedStitchingSpecItem {
  key: string;
  label: string;
  value: string;
}

export interface ResolvedMonogramSummary {
  text: string;
  placementLabel?: string;
  fontLabel?: string;
  color?: string;
}

export interface ResolvedOrderDesignSummary {
  isSampleMeasurement: boolean;
  designOptions: ResolvedDesignOption[];
  stitchingSpecItems: ResolvedStitchingSpecItem[];
  monogram: ResolvedMonogramSummary | null;
  specialInstructions: string;
  ownFabricPhotos: PickupPhotoItem[];
  samplePhotos: PickupPhotoItem[];
}

const FIT_LABELS: Record<string, { en: string; bn: string }> = {
  slim: { en: 'Slim Fit', bn: 'স্লিম ফিট' },
  regular: { en: 'Regular Fit', bn: 'রেগুলার ফিট' },
  comfort: { en: 'Comfort Fit', bn: 'কমফোর্ট ফিট' },
};

const MONOGRAM_PLACEMENTS: Record<string, { en: string; bn: string }> = {
  left_cuff: { en: 'Left Cuff', bn: 'বাম কাফ' },
  chest_pocket: { en: 'Chest Pocket', bn: 'বুকের পকেট' },
  waistband: { en: 'Waistband', bn: 'কোমরের ব্যান্ড' },
  collar_back: { en: 'Collar Back', bn: 'কলারের পেছনে' },
  collar_inner: { en: 'Inner Collar', bn: 'কলারের ভেতরে' },
  shirt_tail: { en: 'Shirt Tail', bn: 'শার্টের নিচে' },
  kameez_slit: { en: 'Kameez Slit', bn: 'কামিজের ফাড়া' },
};

const MONOGRAM_FONTS: Record<string, { en: string; bn: string }> = {
  classic_serif: { en: 'Classic Serif', bn: 'ক্লাসিক সেরিফ' },
  modern_sans: { en: 'Modern Sans', bn: 'মডার্ন স্যান্স' },
  modern_script: { en: 'Modern Script', bn: 'মডার্ন স্ক্রিপ্ট' },
  script_cursive: { en: 'Script Cursive', bn: 'স্ক্রিপ্ট কার্সিভ' },
  bold_block: { en: 'Bold Block', bn: 'বোল্ড ব্লক' },
  block_bold: { en: 'Bold Block', bn: 'বোল্ড ব্লক' },
};

const STITCHING_TYPE_LABELS: Record<string, { en: string; bn: string }> = {
  standard_single: { en: 'Standard Single Stitch', bn: 'স্ট্যান্ডার্ড সিঙ্গেল সেলাই' },
  double_heavy_duty: { en: 'Double Heavy-Duty Stitch', bn: 'ডাবল মজবুত সেলাই' },
  amf_pick_stitch: { en: 'AMF Hand Pick-Stitch', bn: 'এএমএফ হ্যান্ড পিক-স্টিচ' },
  french_seam: { en: 'French Seam Finish', bn: 'ফ্রেঞ্চ সিম ফিনিশ' },
};

const BUTTON_TYPE_LABELS: Record<string, { en: string; bn: string }> = {
  classic_resin: { en: 'Classic Resin', bn: 'ক্লাসিক রেজিন' },
  matching_resin: { en: 'Matching Resin', bn: 'ম্যাচিং রেজিন' },
  mother_of_pearl: { en: 'Mother of Pearl', bn: 'মাদার অব পার্ল' },
  horn_finish: { en: 'Horn Finish', bn: 'হর্ন ফিনিশ' },
  antique_brass: { en: 'Antique Brass', bn: 'অ্যান্টিক ব্রাস' },
  natural_coconut_wood: { en: 'Natural Wood', bn: 'ন্যাচারাল উড' },
  fabric_potli: { en: 'Fabric Potli', bn: 'কাপড়ের পোটলি' },
};

function humanizeIdentifier(raw: string): string {
  return String(raw || '')
    .trim()
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function collectSafeUniquePhotos(
  candidates: unknown[],
  category: 'fabric' | 'sample',
  isBn: boolean
): PickupPhotoItem[] {
  const seen = new Set<string>();
  const urls: string[] = [];
  for (const raw of candidates) {
    if (!isSafePickupPhotoUrl(raw)) continue;
    const clean = raw.trim();
    if (seen.has(clean)) continue;
    seen.add(clean);
    urls.push(clean);
  }
  const baseLabel =
    category === 'fabric'
      ? isBn
        ? 'গ্রাহকের নিজস্ব কাপড়ের ছবি'
        : 'Own Fabric Photo'
      : isBn
      ? 'স্যাম্পল পোশাকের ছবি'
      : 'Sample Garment Photo';

  return urls.map((src, idx) => ({
    src,
    category,
    label:
      urls.length > 1
        ? `${baseLabel} ${isBn ? toBengaliNumerals(String(idx + 1)) : idx + 1}`
        : baseLabel,
  }));
}

export function resolveOrderCustomDesign(
  order: any,
  garmentCatalog: GarmentItem[] = [],
  lang: 'en' | 'bn' = 'en'
): ResolvedOrderDesignSummary {
  const isBn = lang === 'bn';

  // Strictly true ONLY when the customer explicitly chose the reference sample method
  const isSampleMeasurement = order?.measurementMethod === 'reference_sample';

  // Find customization groups from the order's embedded garment, live catalog, or bundled defaults
  const garmentId = order?.garment?.id;
  const catalogGarment =
    (garmentId ? garmentCatalog.find((g) => g.id === garmentId) : undefined) ||
    (garmentId ? GARMENTS_DATA.find((g) => g.id === garmentId) : undefined);

  const customizationGroups =
    Array.isArray(order?.garment?.customizationGroups) && order.garment.customizationGroups.length > 0
      ? order.garment.customizationGroups
      : catalogGarment?.customizationGroups || [];

  // Build quick option lookup across both current garment and full catalog as fallback
  const findGroupAndOption = (groupKey: string, optionId: string) => {
    let matchedGroup = customizationGroups.find((g: any) => g.id === groupKey);
    let matchedOption = matchedGroup?.options?.find((o: any) => o.id === optionId);

    if (!matchedOption) {
      for (const g of customizationGroups) {
        const opt = g.options?.find((o: any) => o.id === optionId);
        if (opt) {
          matchedGroup = matchedGroup || g;
          matchedOption = opt;
          break;
        }
      }
    }

    if (!matchedOption) {
      const searchPool = garmentCatalog.length > 0 ? garmentCatalog : GARMENTS_DATA;
      for (const garment of searchPool) {
        for (const g of garment.customizationGroups || []) {
          const opt = g.options?.find((o: any) => o.id === optionId);
          if (opt) {
            matchedGroup = matchedGroup || (g.id === groupKey ? g : undefined);
            matchedOption = opt;
            break;
          }
        }
        if (matchedOption) break;
      }
    }

    return { matchedGroup, matchedOption };
  };

  const designOptions: ResolvedDesignOption[] = [];
  const seenKeys = new Set<string>();

  const pushOption = (entry: ResolvedDesignOption) => {
    const dedupeKey = `${entry.groupId.toLowerCase()}::${entry.optionId.toLowerCase()}`;
    if (seenKeys.has(dedupeKey)) return;
    seenKeys.add(dedupeKey);
    designOptions.push(entry);
  };

  // 1. Primary source: bespoke order.selectedCustomizations ({ [groupId]: optionId })
  const selectedMap =
    order?.selectedCustomizations && typeof order.selectedCustomizations === 'object'
      ? order.selectedCustomizations
      : null;

  if (selectedMap && !Array.isArray(selectedMap)) {
    // Follow garment group order first so parts appear in logical tailoring sequence
    const orderedKeys: string[] = [];
    for (const grp of customizationGroups) {
      if (grp?.id && Object.prototype.hasOwnProperty.call(selectedMap, grp.id)) {
        orderedKeys.push(grp.id);
      }
    }
    for (const key of Object.keys(selectedMap)) {
      if (!orderedKeys.includes(key)) orderedKeys.push(key);
    }

    for (const groupId of orderedKeys) {
      const rawVal = selectedMap[groupId];
      if (rawVal === null || rawVal === undefined || rawVal === '') continue;

      if (typeof rawVal === 'object') {
        const obj: any = rawVal;
        const optId = String(obj.id || obj.optionId || obj.value || groupId);
        const { matchedGroup, matchedOption } = findGroupAndOption(groupId, optId);
        const groupLabel = isBn
          ? matchedGroup?.titleBn || matchedGroup?.nameBn || obj.groupNameBn || matchedGroup?.titleEn || matchedGroup?.nameEn || obj.groupNameEn || humanizeIdentifier(groupId)
          : matchedGroup?.titleEn || matchedGroup?.nameEn || obj.groupNameEn || humanizeIdentifier(groupId);
        const optionLabelEn =
          matchedOption?.labelEn || obj.labelEn || obj.nameEn || obj.label || humanizeIdentifier(optId);
        const optionLabel = isBn
          ? matchedOption?.labelBn || obj.labelBn || obj.nameBn || optionLabelEn
          : optionLabelEn;
        pushOption({
          groupId,
          optionId: optId,
          groupLabel: String(groupLabel),
          optionLabel: String(optionLabel),
          optionLabelEn: String(optionLabelEn),
          customImage: matchedOption?.image || obj.image,
        });
      } else {
        const optId = String(rawVal).trim();
        if (!optId) continue;
        const { matchedGroup, matchedOption } = findGroupAndOption(groupId, optId);
        const groupLabel = isBn
          ? matchedGroup?.titleBn || matchedGroup?.nameBn || matchedGroup?.titleEn || matchedGroup?.nameEn || humanizeIdentifier(groupId)
          : matchedGroup?.titleEn || matchedGroup?.nameEn || humanizeIdentifier(groupId);
        const optionLabelEn = matchedOption?.labelEn || humanizeIdentifier(optId);
        const optionLabel = isBn ? matchedOption?.labelBn || optionLabelEn : optionLabelEn;
        pushOption({
          groupId,
          optionId: optId,
          groupLabel: String(groupLabel),
          optionLabel: String(optionLabel),
          optionLabelEn: String(optionLabelEn),
          customImage: matchedOption?.image,
        });
      }
    }
  }

  // 2. Fallback / legacy sources: order.customizations | order.selectedOptions | order.styleSelections
  const legacyRaw = order?.customizations || order?.selectedOptions || order?.styleSelections;
  if (Array.isArray(legacyRaw)) {
    legacyRaw.forEach((item: any, idx: number) => {
      if (!item) return;
      const groupId = String(item.groupId || item.group_id || `part_${idx}`);
      const optionId = String(item.optionId || item.option_id || item.value || `opt_${idx}`);
      const { matchedGroup, matchedOption } = findGroupAndOption(groupId, optionId);
      const groupLabel = isBn
        ? item.groupNameBn || matchedGroup?.titleBn || matchedGroup?.nameBn || item.groupNameEn || item.label || humanizeIdentifier(groupId)
        : item.groupNameEn || matchedGroup?.titleEn || matchedGroup?.nameEn || item.label || humanizeIdentifier(groupId);
      const optionLabelEn =
        item.optionNameEn || matchedOption?.labelEn || item.value || humanizeIdentifier(optionId);
      const optionLabel = isBn
        ? item.optionNameBn || matchedOption?.labelBn || optionLabelEn
        : optionLabelEn;
      if (groupLabel && optionLabel) {
        pushOption({
          groupId,
          optionId,
          groupLabel: String(groupLabel),
          optionLabel: String(optionLabel),
          optionLabelEn: String(optionLabelEn),
          customImage: matchedOption?.image || item.image,
        });
      }
    });
  } else if (legacyRaw && typeof legacyRaw === 'object') {
    Object.entries(legacyRaw).forEach(([k, v]) => {
      if (v === null || v === undefined || v === '') return;
      const optId = typeof v === 'object' ? String((v as any).id || (v as any).value || k) : String(v);
      const { matchedGroup, matchedOption } = findGroupAndOption(k, optId);
      const groupLabel = isBn
        ? matchedGroup?.titleBn || matchedGroup?.nameBn || matchedGroup?.titleEn || matchedGroup?.nameEn || humanizeIdentifier(k)
        : matchedGroup?.titleEn || matchedGroup?.nameEn || humanizeIdentifier(k);
      const rawObjVal =
        typeof v === 'object'
          ? isBn
            ? (v as any).nameBn || (v as any).labelBn || (v as any).nameEn || (v as any).label || (v as any).value
            : (v as any).nameEn || (v as any).labelEn || (v as any).label || (v as any).value
          : null;
      const optionLabelEn = matchedOption?.labelEn || (typeof v === 'object' ? (v as any).nameEn || (v as any).labelEn || humanizeIdentifier(optId) : humanizeIdentifier(optId));
      const optionLabel = rawObjVal
        ? String(rawObjVal)
        : isBn
        ? matchedOption?.labelBn || optionLabelEn
        : optionLabelEn;
      pushOption({
        groupId: k,
        optionId: optId,
        groupLabel: String(groupLabel),
        optionLabel: String(optionLabel),
        optionLabelEn: String(optionLabelEn),
        customImage: matchedOption?.image || (typeof v === 'object' ? (v as any).image : undefined),
      });
    });
  }

  // 3. Stitching & finishing specs
  const specs = order?.fabricDetails?.stitchingSpecs || order?.stitchingSpecs || null;
  const stitchingSpecItems: ResolvedStitchingSpecItem[] = [];

  if (specs?.fitSilhouette) {
    const fitKey = String(specs.fitSilhouette).toLowerCase();
    const fitMeta = FIT_LABELS[fitKey];
    stitchingSpecItems.push({
      key: 'fit',
      label: isBn ? 'ফিটিং স্টাইল' : 'Fit Silhouette',
      value: fitMeta ? (isBn ? fitMeta.bn : fitMeta.en) : humanizeIdentifier(fitKey),
    });
  }

  if (order?.selectedSizePreset) {
    stitchingSpecItems.push({
      key: 'sizePreset',
      label: isBn ? 'স্ট্যান্ডার্ড সাইজ' : 'Size Preset',
      value: String(order.selectedSizePreset).toUpperCase(),
    });
  }

  if (order?.fabricDetails?.needLiningAstra) {
    const liningExtra = order.fabricDetails.liningType
      ? ` (${String(order.fabricDetails.liningType)})`
      : '';
    stitchingSpecItems.push({
      key: 'lining',
      label: isBn ? 'আস্তর (লাইনিং)' : 'Lining / Astra',
      value: `${isBn ? 'হ্যাঁ (আস্তর যুক্ত)' : 'Yes (Astra Included)'}${liningExtra}`,
    });
  }

  if (specs?.buttonTypeLabelEn || specs?.buttonTypeLabelBn || specs?.buttonType) {
    const btnKey = String(specs.buttonType || '').toLowerCase();
    const btnMeta = BUTTON_TYPE_LABELS[btnKey];
    const value = isBn
      ? specs.buttonTypeLabelBn || btnMeta?.bn || specs.buttonTypeLabelEn || humanizeIdentifier(btnKey)
      : specs.buttonTypeLabelEn || btnMeta?.en || humanizeIdentifier(btnKey);
    if (value) {
      stitchingSpecItems.push({
        key: 'button',
        label: isBn ? 'বোতাম' : 'Button Style',
        value: String(value),
      });
    }
  }

  if (specs?.threadColorLabelEn || specs?.threadColorLabelBn || specs?.threadColor) {
    const value = isBn
      ? specs.threadColorLabelBn || specs.threadColorLabelEn || humanizeIdentifier(specs.threadColor)
      : specs.threadColorLabelEn || humanizeIdentifier(specs.threadColor);
    if (value) {
      stitchingSpecItems.push({
        key: 'thread',
        label: isBn ? 'সুতার রঙ' : 'Thread Color',
        value: String(value),
      });
    }
  }

  if (specs?.stitchingTypeLabelEn || specs?.stitchingTypeLabelBn || specs?.stitchingType) {
    const stKey = String(specs.stitchingType || '').toLowerCase();
    const stMeta = STITCHING_TYPE_LABELS[stKey];
    const value = isBn
      ? specs.stitchingTypeLabelBn || stMeta?.bn || specs.stitchingTypeLabelEn || humanizeIdentifier(stKey)
      : specs.stitchingTypeLabelEn || stMeta?.en || humanizeIdentifier(stKey);
    if (value) {
      stitchingSpecItems.push({
        key: 'stitching',
        label: isBn ? 'সেলাই ফিনিশ' : 'Stitching Finish',
        value: String(value),
      });
    }
  }

  let monogram: ResolvedMonogramSummary | null = null;
  if (specs?.hasMonogram && typeof specs?.monogramText === 'string' && specs.monogramText.trim()) {
    const pMeta = specs.monogramPlacement ? MONOGRAM_PLACEMENTS[String(specs.monogramPlacement)] : undefined;
    const fMeta = specs.monogramFont ? MONOGRAM_FONTS[String(specs.monogramFont)] : undefined;
    monogram = {
      text: specs.monogramText.trim(),
      placementLabel: pMeta
        ? isBn
          ? pMeta.bn
          : pMeta.en
        : specs.monogramPlacement
        ? humanizeIdentifier(specs.monogramPlacement)
        : undefined,
      fontLabel: fMeta
        ? isBn
          ? fMeta.bn
          : fMeta.en
        : specs.monogramFont
        ? humanizeIdentifier(specs.monogramFont)
        : undefined,
      color: typeof specs.monogramColor === 'string' && specs.monogramColor.trim() ? specs.monogramColor.trim() : undefined,
    };
  }

  const rawNote =
    typeof order?.fabricDetails?.specialInstructions === 'string'
      ? order.fabricDetails.specialInstructions.trim()
      : '';
  const specialInstructions = rawNote;

  // 4. Own Fabric & Sample Photos (URL-validated and deduplicated)
  const ownFabricPhotos = collectSafeUniquePhotos(
    [
      ...(Array.isArray(order?.fabricDetails?.fabricPhotos) ? order.fabricDetails.fabricPhotos : []),
      order?.fabricDetails?.fabricPhotoUrl,
    ],
    'fabric',
    isBn
  );

  const samplePhotos = isSampleMeasurement
    ? collectSafeUniquePhotos(
        [
          ...(Array.isArray(order?.referenceClothDetails?.samplePhotos)
            ? order.referenceClothDetails.samplePhotos
            : []),
          order?.referenceClothDetails?.samplePhotoUrl,
        ],
        'sample',
        isBn
      )
    : [];

  return {
    isSampleMeasurement,
    designOptions,
    stitchingSpecItems,
    monogram,
    specialInstructions,
    ownFabricPhotos,
    samplePhotos,
  };
}
