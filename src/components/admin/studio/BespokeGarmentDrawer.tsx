import React, { useState, useRef, useMemo, useEffect } from 'react';
import {
  X,
  Check,
  Plus,
  Trash2,
  Upload,
  Loader2,
  ArrowUp,
  ArrowDown,
  Star,
  Sparkles,
  Image as ImageIcon,
  ZoomIn,
  Settings2,
  SlidersHorizontal,
  ChevronUp,
  ChevronDown,
  Link as LinkIcon
} from 'lucide-react';
import { toast } from 'sonner';
import {
  LibraryUsageSummary,
  ProductLibraries,
  ProductLibraryDesignTemplate
} from '../../../types/productStudio';
import { MeasurementField, MeasurementSchemaField } from '../../../types/tailor';
import { adminApi, uploadApi } from '../../../services/api';
import { useTailor } from '../../../context/TailorContext';
import { useAuth } from '../../../context/AuthContext';
import { NumericInput } from '../../common/NumericInput';
import { hasPermission } from '../../../utils/permissions';
import { ViewportPortal } from '../../common/ViewportPortal';
import { LibraryOptionsManagerModal } from './LibraryOptionsManagerModal';
import {
  buildDefaultSchemaFieldForPrompt,
  formatPromptFromField,
  parseMeasurementPromptLabel,
  syncMeasurementPromptsToFields
} from '../../../utils/measurementPromptSync';

interface BespokeGarmentDrawerProps {
  garment: any | null;
  libraries: ProductLibraries;
  usage?: LibraryUsageSummary | null;
  canCreateOptions?: boolean;
  canEditOptions?: boolean;
  canDeleteOptions?: boolean;
  onClose: () => void;
  onSaved: () => void;
  onLibraryAdded: (next: ProductLibraries, usage?: LibraryUsageSummary) => void;
}

type DrawerTab = 'identity' | 'pricing' | 'measurements' | 'designs' | 'media';

interface PromptRow {
  id: string;
  key: string;
  text: string;
  labelEn: string;
  labelBn: string;
  min: string;
  max: string;
  defaultVal: string;
  step: string;
  required: boolean;
  hintEn: string;
  hintBn: string;
  diagram: string;
  image: string;
}

const DIAGRAM_PRESET_OPTIONS = [
  { key: 'chest', label: 'Chest' },
  { key: 'waist', label: 'Waist' },
  { key: 'hip', label: 'Hip' },
  { key: 'shoulder', label: 'Shoulder' },
  { key: 'sleeve', label: 'Sleeve' },
  { key: 'neck', label: 'Collar / Neck' },
  { key: 'length', label: 'Length' },
  { key: 'armhole', label: 'Armhole' },
  { key: 'cuff', label: 'Cuff / Wrist' },
  { key: 'thigh', label: 'Thigh' },
  { key: 'pant_length', label: 'Pant Length' },
  { key: 'bottom_flare', label: 'Bottom / Hem' },
  { key: 'blouse', label: 'Blouse' },
  { key: 'lehenga', label: 'Lehenga' }
];

const makePromptRow = (
  rawPrompt: string,
  schemaOverride?: Partial<MeasurementSchemaField>,
  legacyOverride?: Partial<MeasurementField>,
  idx = 0
): PromptRow => {
  const defaults = buildDefaultSchemaFieldForPrompt(rawPrompt, idx);
  const labelEn = schemaOverride?.label_en || legacyOverride?.nameEn || defaults.label_en;
  const labelBn = schemaOverride?.label_bn || legacyOverride?.nameBn || defaults.label_bn;
  const minNum = schemaOverride?.min ?? legacyOverride?.minInch ?? defaults.min;
  const maxNum = schemaOverride?.max ?? legacyOverride?.maxInch ?? defaults.max;
  const defNum = schemaOverride?.default ?? legacyOverride?.defaultInch ?? defaults.default ?? minNum;
  const stepNum = schemaOverride?.step ?? legacyOverride?.step ?? defaults.step ?? 0.25;

  return {
    id: `mp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    key: schemaOverride?.key || legacyOverride?.key || legacyOverride?.id || defaults.key,
    text: rawPrompt || formatPromptFromField({ label_en: labelEn, label_bn: labelBn }),
    labelEn,
    labelBn,
    min: String(minNum),
    max: String(maxNum),
    defaultVal: String(defNum),
    step: String(stepNum),
    required: schemaOverride?.required ?? legacyOverride?.required ?? true,
    hintEn: schemaOverride?.hint_en ?? legacyOverride?.hintEn ?? defaults.hint_en ?? '',
    hintBn: schemaOverride?.hint_bn ?? legacyOverride?.hintBn ?? defaults.hint_bn ?? '',
    diagram: schemaOverride?.diagram || legacyOverride?.diagram || defaults.diagram || 'shoulder',
    image: schemaOverride?.image || legacyOverride?.image || ''
  };
};

interface CustomOptionDraft {
  id: string;
  labelEn: string;
  labelBn: string;
  priceDelta: number;
  image?: string;
}

interface CustomGroupDraft {
  id: string;
  titleEn: string;
  titleBn: string;
  defaultOptionId: string;
  options: CustomOptionDraft[];
}

const GARMENT_IMAGE_PRESETS = [
  { name: 'Panjabi Kurta', url: '/images/garments/panjabi-kurta.jpg' },
  { name: 'Formal Shirt', url: '/images/garments/formal-shirt.jpg' },
  { name: 'Formal Trouser', url: '/images/garments/formal-pant.jpg' },
  { name: 'Tailored Waistcoat', url: '/images/ready-made/waistcoat-front.jpg' },
  { name: 'Aligarhi Pajama', url: '/images/garments/pajama-aligarhi.jpg' },
  { name: 'Three-Piece Kameez', url: '/images/garments/three-piece.jpg' },
  { name: 'Saree Blouse', url: '/images/garments/saree-blouse.jpg' },
  { name: 'Kurti Tunic', url: '/images/garments/kurti-tunic.jpg' },
  { name: 'Burkha & Abaya', url: '/images/garments/burkha-abaya.jpg' }
];

const MEASUREMENT_PRESETS: Record<string, string[]> = {
  'Men Upper': ['Chest / বুকে', 'Waist / কোমর', 'Shoulder / কাঁধ', 'Sleeve / হাতা', 'Length / দৈর্ঘ্য', 'Collar / কলার'],
  'Men Lower': ['Waist / কোমর', 'Hip / হিপ', 'Inseam / ইনসিম', 'Length / দৈর্ঘ্য', 'Thigh / থাই', 'Bottom / বটম'],
  'Women Suit': ['Bust / বুকে', 'Waist / কোমর', 'Hip / হিপ', 'Shoulder / কাঁধ', 'Sleeve / হাতা', 'Kameez Length / কামিজের লম্বা', 'Salwar Length / সালোয়ারের লম্বা']
};

export const BespokeGarmentDrawer: React.FC<BespokeGarmentDrawerProps> = ({
  garment,
  libraries,
  usage,
  canCreateOptions,
  canEditOptions,
  canDeleteOptions,
  onClose,
  onSaved,
  onLibraryAdded
}) => {
  const { t } = useTailor();
  const { user } = useAuth();
  const effectiveCanCreate = canCreateOptions ?? hasPermission(user, 'catalog', 'create');
  const effectiveCanEdit = canEditOptions ?? hasPermission(user, 'catalog', 'edit');
  const effectiveCanDelete = canDeleteOptions ?? hasPermission(user, 'catalog', 'delete');
  const canOpenManage = effectiveCanCreate || effectiveCanEdit || effectiveCanDelete;

  const isEditing = Boolean(garment?.id);
  const [activeTab, setActiveTab] = useState<DrawerTab>('identity');
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadingOptId, setUploadingOptId] = useState<string | null>(null);
  const [previewOption, setPreviewOption] = useState<{ groupIdx: number; optIdx: number } | null>(null);
  const [newImageUrl, setNewImageUrl] = useState('');
  const [manageCategoryOpen, setManageCategoryOpen] = useState(false);
  const [newMeasureField, setNewMeasureField] = useState('');
  const [expandedMeasureId, setExpandedMeasureId] = useState<string | null>(null);
  const [uploadingMeasureId, setUploadingMeasureId] = useState<string | null>(null);
  const [measureImageModalId, setMeasureImageModalId] = useState<string | null>(null);
  const [measureImageUrlInput, setMeasureImageUrlInput] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const optFileInputRef = useRef<HTMLInputElement>(null);
  const measureFileInputRef = useRef<HTMLInputElement>(null);
  const measureImageUrlInputRef = useRef<HTMLInputElement>(null);
  const newMeasureInputRef = useRef<HTMLInputElement>(null);
  const newImageUrlInputRef = useRef<HTMLInputElement>(null);
  const lastAddedOptIdRef = useRef<string | null>(null);
  const pendingOptTargetRef = useRef<{ groupIdx: number; optIdx: number; optId: string } | null>(null);
  const pendingMeasureTargetIdRef = useRef<string | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (manageCategoryOpen) {
        setManageCategoryOpen(false);
      } else if (measureImageModalId) {
        setMeasureImageModalId(null);
      } else if (previewOption) {
        setPreviewOption(null);
      } else {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [manageCategoryOpen, measureImageModalId, previewOption, onClose]);

  const availableCategories = useMemo(
    () =>
      (libraries.categories || [])
        .filter((c) => (c.scope === 'bespoke' || c.scope === 'all') && c.active !== false)
        .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0)),
    [libraries.categories]
  );

  const availableDesignTemplates = useMemo(
    () => (libraries.design_templates || []).filter((d) => d.scope === 'bespoke' || d.scope === 'all'),
    [libraries.design_templates]
  );

  // Identity
  const [nameEn, setNameEn] = useState(garment?.nameEn || '');
  const [nameBn, setNameBn] = useState(garment?.nameBn || '');
  const [categoryEn, setCategoryEn] = useState(garment?.categoryEn || availableCategories[0]?.name_en || 'Traditional');
  const [categoryBn, setCategoryBn] = useState(garment?.categoryBn || availableCategories[0]?.name_bn || 'ঐতিহ্যবাহী');
  const [gender, setGender] = useState<'men' | 'women' | 'kids'>(
    garment?.gender === 'women' ? 'women' : garment?.gender === 'kids' ? 'kids' : 'men'
  );
  const [popular, setPopular] = useState(garment?.popular !== false);
  const [active, setActive] = useState(garment?.active !== false);
  const [descriptionEn, setDescriptionEn] = useState(garment?.descriptionEn || '');
  const [descriptionBn, setDescriptionBn] = useState(garment?.descriptionBn || '');
  const [tagsText, setTagsText] = useState(Array.isArray(garment?.tags) ? garment.tags.join(', ') : '');

  // Pricing & Lead Time
  const [basePrice, setBasePrice] = useState(String(garment?.basePrice ?? 1200));
  const [recommendedFabricGaz, setRecommendedFabricGaz] = useState(String(garment?.recommendedFabricGaz ?? 2.5));
  const [standardDays, setStandardDays] = useState(String(garment?.standardDays ?? 5));
  const [expressDays, setExpressDays] = useState(String(garment?.expressDays ?? 2));
  const [expressPriceExtra, setExpressPriceExtra] = useState(String(garment?.expressPriceExtra ?? 500));

  // Sizes, Colors & Measurements
  const [availableSizes, setAvailableSizes] = useState<string[]>(
    Array.isArray(garment?.availableSizes) ? garment.availableSizes : ['S', 'M', 'L', 'XL', 'XXL']
  );
  const [availableColors, setAvailableColors] = useState<string[]>(
    Array.isArray(garment?.availableColors) ? garment.availableColors : []
  );
  const [measurementSchema, setMeasurementSchema] = useState<PromptRow[]>(() => {
    const schemaFields: MeasurementSchemaField[] = Array.isArray(garment?.measurement_schema?.fields)
      ? garment.measurement_schema.fields
      : [];
    const legacyFields: MeasurementField[] = Array.isArray(garment?.measurementFields)
      ? garment.measurementFields
      : [];

    if (Array.isArray(garment?.measurementSchema)) {
      return garment.measurementSchema.map((raw: string, idx: number) => {
        const prompt = String(raw || '');
        const parsed = parseMeasurementPromptLabel(prompt);
        const matchedSchema =
          (schemaFields[idx] &&
          (formatPromptFromField(schemaFields[idx]) === prompt.trim() ||
            schemaFields[idx].label_en?.toLowerCase() === parsed.nameEn.toLowerCase())
            ? schemaFields[idx]
            : undefined) ||
          schemaFields.find(
            (f) =>
              f.label_en?.toLowerCase() === parsed.nameEn.toLowerCase() ||
              (parsed.nameBn && f.label_bn?.toLowerCase() === parsed.nameBn.toLowerCase())
          );
        const matchedLegacy =
          legacyFields.find((f) => matchedSchema && (f.key || f.id) === matchedSchema.key) ||
          legacyFields.find(
            (f) =>
              f.nameEn?.toLowerCase() === parsed.nameEn.toLowerCase() ||
              (parsed.nameBn && f.nameBn?.toLowerCase() === parsed.nameBn.toLowerCase())
          );
        return makePromptRow(prompt, matchedSchema, matchedLegacy, idx);
      });
    }
    if (schemaFields.length > 0) {
      return schemaFields
        .map((f, idx) => {
          const matchedLegacy = legacyFields.find((lf) => (lf.key || lf.id) === f.key);
          return makePromptRow(formatPromptFromField(f), f, matchedLegacy, idx);
        })
        .filter((r) => Boolean(r.text.trim()));
    }
    if (legacyFields.length > 0) {
      return legacyFields
        .map((f, idx) => makePromptRow(formatPromptFromField(f), undefined, f, idx))
        .filter((r) => Boolean(r.text.trim()));
    }
    return ['Chest / বুকে', 'Waist / কোমর', 'Length / দৈর্ঘ্য', 'Shoulder / কাঁধ', 'Sleeve / হাতা'].map(
      (p, idx) => makePromptRow(p, undefined, undefined, idx)
    );
  });

  // Designs & Customizations
  const [customizationGroups, setCustomizationGroups] = useState<CustomGroupDraft[]>(() =>
    (garment?.customizationGroups || []).map((g: any) => ({
      id: g.id || `grp-${Date.now().toString(36)}`,
      titleEn: g.titleEn || g.name_en || '',
      titleBn: g.titleBn || g.name_bn || '',
      defaultOptionId: g.defaultOptionId || g.options?.[0]?.id || '',
      options: (g.options || []).map((o: any) => ({
        id: o.id || `opt-${Math.random().toString(36).slice(2, 7)}`,
        labelEn: o.labelEn || o.label_en || '',
        labelBn: o.labelBn || o.label_bn || '',
        priceDelta: Number(o.priceDelta ?? o.price_adjustment ?? 0),
        image: o.image || o.image_url || ''
      }))
    }))
  );

  // Media
  const [coverImage, setCoverImage] = useState(garment?.image || '/images/garments/panjabi-kurta.jpg');
  const [galleryImages, setGalleryImages] = useState<string[]>(() => {
    const list: string[] = [];
    if (garment?.image) list.push(garment.image);
    if (Array.isArray(garment?.galleryImages)) {
      garment.galleryImages.forEach((u: string) => {
        if (u && !list.includes(u)) list.push(u);
      });
    }
    return list;
  });

  const handleCategoryChange = (nextEn: string) => {
    setCategoryEn(nextEn);
    const matched = availableCategories.find((c) => c.name_en === nextEn);
    if (matched?.name_bn) setCategoryBn(matched.name_bn);
  };

  const toggleSize = (code: string) => {
    setAvailableSizes((prev) => (prev.includes(code) ? prev.filter((s) => s !== code) : [...prev, code]));
  };

  const toggleColor = (nameEn: string) => {
    setAvailableColors((prev) => (prev.includes(nameEn) ? prev.filter((c) => c !== nameEn) : [...prev, nameEn]));
  };

  const addMeasurementField = () => {
    const val = newMeasureField.trim();
    if (!val) {
      newMeasureInputRef.current?.focus();
      toast.error(t('Enter a measurement prompt name before clicking Add.', 'যোগ করার আগে একটি মাপের নাম লিখুন।'));
      return;
    }
    if (measurementSchema.some((item) => item.text.trim().toLowerCase() === val.toLowerCase())) {
      newMeasureInputRef.current?.focus();
      toast.error(t(`"${val}" is already in the measurement list.`, `"${val}" ইতিমধ্যেই মাপের তালিকায় রয়েছে।`));
      return;
    }
    const created = makePromptRow(val, undefined, undefined, measurementSchema.length);
    setMeasurementSchema((prev) => [...prev, created]);
    setNewMeasureField('');
    setExpandedMeasureId(created.id);
    requestAnimationFrame(() => newMeasureInputRef.current?.focus());
  };

  const updateMeasureRow = (rowId: string, patch: Partial<PromptRow>) => {
    setMeasurementSchema((prev) =>
      prev.map((item) => {
        if (item.id !== rowId) return item;
        const next = { ...item, ...patch };
        if (patch.text !== undefined && patch.labelEn === undefined && patch.labelBn === undefined) {
          const parsed = parseMeasurementPromptLabel(patch.text);
          next.labelEn = parsed.nameEn;
          next.labelBn = parsed.nameBn;
        } else if (
          (patch.labelEn !== undefined || patch.labelBn !== undefined) &&
          patch.text === undefined
        ) {
          next.text = formatPromptFromField({
            label_en: next.labelEn,
            label_bn: next.labelBn
          });
        }
        return next;
      })
    );
  };

  const openMeasureImageModal = (row: PromptRow) => {
    setMeasureImageModalId(row.id);
    setMeasureImageUrlInput(row.image || '');
  };

  const triggerMeasurePhotoPicker = (rowId: string) => {
    pendingMeasureTargetIdRef.current = rowId;
    measureFileInputRef.current?.click();
  };

  const handleMeasureImageUpload = async (rowId: string, file: File) => {
    setUploadingMeasureId(rowId);
    try {
      const res = await uploadApi.uploadImage(file);
      updateMeasureRow(rowId, { image: res.url });
      if (measureImageModalId === rowId) {
        setMeasureImageUrlInput(res.url);
      }
      toast.success(t('Measurement image uploaded', 'মাপের ছবি আপলোড হয়েছে'));
    } catch (err: any) {
      toast.error(err.message || 'Upload failed');
    } finally {
      setUploadingMeasureId(null);
      if (measureFileInputRef.current) measureFileInputRef.current.value = '';
    }
  };

  const handleApplyMeasureImageUrl = (rowId: string) => {
    const clean = measureImageUrlInput.trim();
    if (!clean) {
      measureImageUrlInputRef.current?.focus();
      toast.error(t('Paste an image URL before applying.', 'যোগ করার আগে ছবির URL দিন।'));
      return;
    }
    updateMeasureRow(rowId, { image: clean });
    toast.success(t('Custom measurement image updated', 'কাস্টম মাপের ছবি আপডেট হয়েছে'));
  };

  const handleDeleteMeasureImage = (rowId: string) => {
    updateMeasureRow(rowId, { image: '' });
    if (measureImageModalId === rowId) {
      setMeasureImageUrlInput('');
    }
    toast.success(t('Measurement image removed', 'মাপের ছবি মুছে ফেলা হয়েছে'));
  };

  const moveMeasurement = (idx: number, dir: -1 | 1) => {
    setMeasurementSchema((prev) => {
      const target = idx + dir;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      [next[idx], next[target]] = [next[target], next[idx]];
      return next;
    });
  };

  const importDesignTemplate = (tpl: ProductLibraryDesignTemplate) => {
    if (customizationGroups.some((g) => g.titleEn.toLowerCase() === tpl.name_en.toLowerCase())) {
      toast.info(t(`"${tpl.name_en}" is already added`, `"${tpl.name_en}" ইতিমধ্যেই যুক্ত আছে`));
      return;
    }
    const opts: CustomOptionDraft[] = (tpl.options || []).map((o) => ({
      id: `${o.id}-${Date.now().toString(36).slice(-3)}`,
      labelEn: o.label_en,
      labelBn: o.label_bn || o.label_en,
      priceDelta: Number(o.price_adjustment) || 0,
      image: o.image_url || ''
    }));
    const defaultOpt = (tpl.options || []).find((o) => o.is_default);
    const defaultId = defaultOpt
      ? opts[(tpl.options || []).indexOf(defaultOpt)]?.id || opts[0]?.id || ''
      : opts[0]?.id || '';

    setCustomizationGroups((prev) => [
      ...prev,
      {
        id: `grp-${tpl.id}-${Date.now().toString(36).slice(-3)}`,
        titleEn: tpl.name_en,
        titleBn: tpl.name_bn || tpl.name_en,
        defaultOptionId: defaultId,
        options: opts
      }
    ]);
    toast.success(t(`Imported "${tpl.name_en}" design group`, `"${tpl.name_en}" ডিজাইন গ্রুপ যুক্ত হয়েছে`));
  };

  const addBlankGroup = () => {
    const optId = `opt-${Date.now().toString(36)}`;
    setCustomizationGroups((prev) => [
      ...prev,
      {
        id: `grp-${Date.now().toString(36)}`,
        titleEn: 'New Style Option',
        titleBn: 'নতুন ডিজাইন অপশন',
        defaultOptionId: optId,
        options: [
          { id: optId, labelEn: 'Standard Style', labelBn: 'স্ট্যান্ডার্ড ডিজাইন', priceDelta: 0, image: '' }
        ]
      }
    ]);
  };

  const updateGroup = (groupIdx: number, patch: Partial<CustomGroupDraft>) => {
    setCustomizationGroups((prev) => prev.map((g, i) => (i === groupIdx ? { ...g, ...patch } : g)));
  };

  const removeGroup = (groupIdx: number) => {
    setCustomizationGroups((prev) => prev.filter((_, i) => i !== groupIdx));
  };

  const addOptionToGroup = (groupIdx: number) => {
    const optId = `opt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
    lastAddedOptIdRef.current = optId;
    setCustomizationGroups((prev) =>
      prev.map((g, i) =>
        i === groupIdx
          ? {
              ...g,
              defaultOptionId: g.defaultOptionId || optId,
              options: [
                ...g.options,
                { id: optId, labelEn: '', labelBn: '', priceDelta: 0, image: '' }
              ]
            }
          : g
      )
    );
  };

  const updateOption = (groupIdx: number, optIdx: number, patch: Partial<CustomOptionDraft>) => {
    setCustomizationGroups((prev) =>
      prev.map((g, i) =>
        i === groupIdx
          ? { ...g, options: g.options.map((o, oi) => (oi === optIdx ? { ...o, ...patch } : o)) }
          : g
      )
    );
  };

  const removeOption = (groupIdx: number, optIdx: number) => {
    setCustomizationGroups((prev) =>
      prev.map((g, i) => {
        if (i !== groupIdx) return g;
        const nextOpts = g.options.filter((_, oi) => oi !== optIdx);
        const nextDef = nextOpts.some((o) => o.id === g.defaultOptionId)
          ? g.defaultOptionId
          : nextOpts[0]?.id || '';
        return { ...g, options: nextOpts, defaultOptionId: nextDef };
      })
    );
  };

  const handleOptionImageUpload = async (groupIdx: number, optIdx: number, optId: string, file: File) => {
    setUploadingOptId(optId);
    try {
      const res = await uploadApi.uploadImage(file);
      updateOption(groupIdx, optIdx, { image: res.url });
      toast.success(t('Option photo uploaded', 'অপশন ছবি আপলোড হয়েছে'));
    } catch (err: any) {
      toast.error(err.message || 'Upload failed');
    } finally {
      setUploadingOptId(null);
      if (optFileInputRef.current) optFileInputRef.current.value = '';
    }
  };

  const triggerOptionPhotoPicker = (groupIdx: number, optIdx: number, optId: string) => {
    pendingOptTargetRef.current = { groupIdx, optIdx, optId };
    optFileInputRef.current?.click();
  };

  const handleDeleteOptionImage = (groupIdx: number, optIdx: number) => {
    updateOption(groupIdx, optIdx, { image: '' });
    setPreviewOption((prev) =>
      prev && prev.groupIdx === groupIdx && prev.optIdx === optIdx ? null : prev
    );
    toast.success(t('Option photo deleted', 'অপশন ছবি মুছে ফেলা হয়েছে'));
  };

  const handleUploadGallery = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const res = await uploadApi.uploadImage(file);
      if (!galleryImages.includes(res.url)) {
        setGalleryImages((prev) => [...prev, res.url]);
      }
      if (!coverImage) setCoverImage(res.url);
      toast.success(t('Photo uploaded', 'ছবি আপলোড হয়েছে'));
    } catch (err: any) {
      toast.error(err.message || 'Upload failed');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const addImageUrl = (url: string, fromManualInput: boolean = false) => {
    const clean = url.trim();
    if (!clean) {
      if (fromManualInput) {
        newImageUrlInputRef.current?.focus();
        toast.error(t('Paste an image URL before clicking Add URL.', 'যোগ করার আগে ছবির URL দিন।'));
      }
      return;
    }
    if (galleryImages.includes(clean)) {
      if (fromManualInput) {
        newImageUrlInputRef.current?.focus();
        toast.info(t('This photo URL is already in the gallery.', 'এই ছবির URL ইতিমধ্যেই গ্যালারিতে রয়েছে।'));
      }
      return;
    }
    setGalleryImages((prev) => [...prev, clean]);
    if (!coverImage) setCoverImage(clean);
    if (fromManualInput) setNewImageUrl('');
  };

  const handleSave = async () => {
    if (!nameEn.trim()) {
      toast.error(t('Garment name (English) is required', 'পোশাকের ইংরেজি নাম আবশ্যক'));
      setActiveTab('identity');
      return;
    }

    const priceNum = Number(basePrice);
    if (isNaN(priceNum) || priceNum < 0) {
      toast.error(t('Enter a valid base price', 'সঠিক মূল মূল্য দিন'));
      setActiveTab('pricing');
      return;
    }

    if (measurementSchema.some((m) => !m.text.trim() && !m.labelEn.trim())) {
      toast.error(t('Please fill or delete any blank measurement prompt rows.', 'খালি মাপের সারি পূরণ করুন অথবা মুছে ফেলুন।'));
      setActiveTab('measurements');
      return;
    }

    const invalidMeasureRow = measurementSchema.find((m) => {
      const minV = Number(m.min);
      const maxV = Number(m.max);
      const defV = Number(m.defaultVal);
      const stepV = Number(m.step);
      return (
        isNaN(minV) ||
        isNaN(maxV) ||
        minV < 0 ||
        maxV <= minV ||
        isNaN(defV) ||
        defV < minV ||
        defV > maxV ||
        isNaN(stepV) ||
        stepV <= 0
      );
    });
    if (invalidMeasureRow) {
      toast.error(
        t(
          `Check min, max, default, and step values for "${invalidMeasureRow.labelEn || invalidMeasureRow.text}".`,
          `"${invalidMeasureRow.labelEn || invalidMeasureRow.text}" এর মিনিমাম, ম্যাক্সিমাম ও ডিফল্ট মান যাচাই করুন।`
        )
      );
      setActiveTab('measurements');
      setExpandedMeasureId(invalidMeasureRow.id);
      return;
    }

    const hasIncompleteGroup = customizationGroups.some(
      (g) => !g.titleEn.trim() || g.options.some((o) => !o.labelEn.trim())
    );
    if (hasIncompleteGroup) {
      toast.error(t('Please enter names for every design group and option (or remove blank rows).', 'প্রতিটি ডিজাইন গ্রুপ ও অপশনের নাম দিন অথবা খালি সারি মুছুন।'));
      setActiveTab('designs');
      return;
    }

    setSaving(true);
    try {
      const cleanedGroups = customizationGroups.map((g) => {
        const validOpts = g.options.map((o) => ({
          id: o.id,
          labelEn: o.labelEn.trim(),
          labelBn: o.labelBn.trim() || o.labelEn.trim(),
          priceDelta: Math.max(0, Number(o.priceDelta) || 0),
          ...(o.image ? { image: o.image } : {})
        }));
        return {
          id: g.id,
          titleEn: g.titleEn.trim(),
          titleBn: g.titleBn.trim() || g.titleEn.trim(),
          defaultOptionId: validOpts.some((o) => o.id === g.defaultOptionId)
            ? g.defaultOptionId
            : validOpts[0]?.id || '',
          options: validOpts
        };
      });

      const richSchemaOverrides: MeasurementSchemaField[] = measurementSchema.map((m) => {
        const parsed = parseMeasurementPromptLabel(m.text);
        const labelEn = m.labelEn.trim() || parsed.nameEn;
        const labelBn = m.labelBn.trim() || parsed.nameBn || labelEn;
        const min = Number(m.min);
        const max = Number(m.max);
        const def = Number(m.defaultVal);
        const step = Number(m.step) || 0.25;
        return {
          key: m.key,
          label_en: labelEn,
          label_bn: labelBn,
          required: m.required,
          min,
          max,
          default: def,
          step,
          diagram: m.diagram || 'shoulder',
          image: m.image.trim() || '',
          hint_en: m.hintEn.trim(),
          hint_bn: m.hintBn.trim()
        };
      });

      const richLegacyOverrides: MeasurementField[] = richSchemaOverrides.map((sf) => ({
        id: sf.key,
        key: sf.key,
        nameEn: sf.label_en,
        nameBn: sf.label_bn,
        description: sf.hint_en || '',
        minInch: sf.min,
        maxInch: sf.max,
        defaultInch: sf.default ?? sf.min,
        required: sf.required,
        unit: 'inch',
        step: sf.step || 0.25,
        diagram: sf.diagram,
        ...(sf.image ? { image: sf.image } : {}),
        category: 'upper',
        hintEn: sf.hint_en || '',
        hintBn: sf.hint_bn || ''
      }));

      const syncedMeasurements = syncMeasurementPromptsToFields(
        richSchemaOverrides.map((sf) => formatPromptFromField(sf)),
        richLegacyOverrides,
        {
          fields: richSchemaOverrides,
          default_unit: garment?.measurement_schema?.default_unit || 'inch'
        }
      );

      const payload = {
        nameEn: nameEn.trim(),
        nameBn: nameBn.trim() || nameEn.trim(),
        categoryEn: categoryEn.trim() || 'Traditional',
        categoryBn: categoryBn.trim() || categoryEn.trim() || 'ঐতিহ্যবাহী',
        gender,
        popular,
        active,
        descriptionEn: descriptionEn.trim(),
        descriptionBn: descriptionBn.trim(),
        basePrice: priceNum,
        recommendedFabricGaz: Math.max(0.5, Number(recommendedFabricGaz) || 2.5),
        standardDays: Math.max(1, Number(standardDays) || 5),
        expressDays: Math.max(1, Number(expressDays) || 2),
        expressPriceExtra: Math.max(0, Number(expressPriceExtra) || 0),
        availableSizes,
        availableColors,
        measurementSchema: syncedMeasurements.measurementSchema,
        measurementFields: syncedMeasurements.measurementFields,
        measurement_schema: syncedMeasurements.measurement_schema,
        customizationGroups: cleanedGroups,
        image: coverImage || galleryImages[0] || '/images/garments/panjabi-kurta.jpg',
        galleryImages: galleryImages.filter((u) => u.trim()),
        tags: tagsText
          .split(',')
          .map((x) => x.trim())
          .filter(Boolean)
      };

      if (isEditing && garment?.id) {
        await adminApi.updateGarment(garment.id, payload);
        toast.success(t('Bespoke garment updated', 'বেসপোক পোশাক আপডেট হয়েছে'));
      } else {
        await adminApi.createGarment(payload);
        toast.success(t('Bespoke garment created', 'নতুন বেসপোক পোশাক তৈরি হয়েছে'));
      }
      onSaved();
    } catch (err: any) {
      toast.error(err.message || 'Failed to save garment');
    } finally {
      setSaving(false);
    }
  };

  const tabs: { id: DrawerTab; label: string }[] = [
    { id: 'identity', label: t('Identity', 'পরিচিতি') },
    { id: 'pricing', label: t('Pricing & Time', 'মূল্য ও সময়') },
    { id: 'measurements', label: t('Sizes & Measure', 'সাইজ ও মাপ') },
    { id: 'designs', label: t(`Designs (${customizationGroups.length})`, `ডিজাইন (${customizationGroups.length})`) },
    { id: 'media', label: t(`Media (${galleryImages.length})`, `ছবি (${galleryImages.length})`) }
  ];

  return (
    <ViewportPortal>
      <div className="fixed inset-0 z-50 flex justify-end overscroll-contain animate-fadeIn">
        <div className="fixed inset-0 bg-purple-950/45 backdrop-blur-[1px]" onClick={onClose} />
        <div className="relative z-10 w-full max-w-3xl bg-white h-full flex flex-col border-l border-cream-300 shadow-2xl">
        {/* Live Preview Header */}
        <div className="px-5 py-4 border-b border-cream-300 flex items-center justify-between gap-4 bg-cream-50/70">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={coverImage || '/images/garments/panjabi-kurta.jpg'}
              alt={nameEn || 'Garment'}
              className="w-12 h-12 rounded-lg object-cover border border-cream-300 bg-cream-100 shrink-0"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-purple-950 truncate">
                  {nameEn.trim() || (isEditing ? t('Edit Bespoke Garment', 'বেসপোক পোশাক সম্পাদনা') : t('New Bespoke Garment', 'নতুন বেসপোক পোশাক'))}
                </h2>
                <span className={`text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded ${active ? 'bg-emerald-50 text-emerald-700' : 'bg-cream-200 text-purple-950/60'}`}>
                  {active ? t('Active', 'সক্রিয়') : t('Hidden', 'লুকানো')}
                </span>
              </div>
              <p className="text-xs text-purple-950/65 truncate font-mono tabular-nums mt-0.5">
                {categoryEn} · {gender.toUpperCase()} · ৳{Number(basePrice || 0).toLocaleString()} · {standardDays}d · {recommendedFabricGaz} gaz
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-purple-950/60 hover:text-purple-950 hover:bg-cream-200 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Section Tabs */}
        <div className="px-5 border-b border-cream-300 flex gap-1 overflow-x-auto bg-white shrink-0">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-3 py-3 text-xs font-semibold border-b-2 whitespace-nowrap transition-colors cursor-pointer ${
                activeTab === tab.id
                  ? 'border-orange-600 text-orange-700'
                  : 'border-transparent text-purple-950/65 hover:text-purple-950'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Drawer Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {activeTab === 'identity' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-purple-950/65 mb-1">
                    {t('Garment Name (English) *', 'পোশাকের নাম (ইংরেজি) *')}
                  </label>
                  <input
                    value={nameEn}
                    onChange={(e) => setNameEn(e.target.value)}
                    placeholder="e.g., Royal Silk Panjabi"
                    className="w-full px-3 py-2 text-sm border border-cream-300 rounded-lg focus:outline-none focus:border-orange-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-purple-950/65 mb-1">
                    {t('Garment Name (Bangla)', 'পোশাকের নাম (বাংলা)')}
                  </label>
                  <input
                    value={nameBn}
                    onChange={(e) => setNameBn(e.target.value)}
                    placeholder="যেমন: রয়্যাল সিল্ক পাঞ্জাবি"
                    className="w-full px-3 py-2 text-sm border border-cream-300 rounded-lg focus:outline-none focus:border-orange-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-purple-950/65">
                      {t('Category (Shared Library)', 'ক্যাটাগরি (লাইব্রেরি)')}
                    </label>
                    {canOpenManage && (
                      <button
                        type="button"
                        onClick={() => setManageCategoryOpen(true)}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-orange-700 hover:text-orange-800 hover:underline cursor-pointer"
                      >
                        <Settings2 className="w-3 h-3" />
                        {t('Manage', 'ম্যানেজ')}
                      </button>
                    )}
                  </div>
                  <select
                    value={categoryEn}
                    onChange={(e) => handleCategoryChange(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-cream-300 rounded-lg bg-white focus:outline-none focus:border-orange-500"
                  >
                    {!availableCategories.some((c) => c.name_en === categoryEn) && categoryEn && (
                      <option value={categoryEn}>{categoryEn}</option>
                    )}
                    {availableCategories.map((cat) => (
                      <option key={cat.id} value={cat.name_en}>
                        {cat.name_en} ({cat.name_bn})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-purple-950/65 mb-1">
                    {t('Category (Bangla)', 'ক্যাটাগরি (বাংলা)')}
                  </label>
                  <input
                    value={categoryBn}
                    onChange={(e) => setCategoryBn(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-cream-300 rounded-lg focus:outline-none focus:border-orange-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-purple-950/65 mb-1">
                    {t('Target Audience', 'বিভাগ')}
                  </label>
                  <select
                    value={gender}
                    onChange={(e) => setGender(e.target.value as 'men' | 'women' | 'kids')}
                    className="w-full px-3 py-2 text-sm border border-cream-300 rounded-lg bg-white focus:outline-none focus:border-orange-500"
                  >
                    <option value="men">{t('Men', 'পুরুষ')}</option>
                    <option value="women">{t('Women', 'নারী')}</option>
                    <option value="kids">{t('Kids', 'শিশু')}</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-purple-950/65 mb-1">
                    {t('Description (English)', 'বিবরণ (ইংরেজি)')}
                  </label>
                  <textarea
                    rows={3}
                    value={descriptionEn}
                    onChange={(e) => setDescriptionEn(e.target.value)}
                    placeholder="Tailoring style notes, collar finish, occasion..."
                    className="w-full px-3 py-2 text-sm border border-cream-300 rounded-lg focus:outline-none focus:border-orange-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-purple-950/65 mb-1">
                    {t('Description (Bangla)', 'বিবরণ (বাংলা)')}
                  </label>
                  <textarea
                    rows={3}
                    value={descriptionBn}
                    onChange={(e) => setDescriptionBn(e.target.value)}
                    placeholder="সেলাইয়ের বিবরণ ও বৈশিষ্ট্য..."
                    className="w-full px-3 py-2 text-sm border border-cream-300 rounded-lg focus:outline-none focus:border-orange-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-purple-950/65 mb-1">
                  {t('Search Tags (comma separated)', 'ট্যাগ (কমা দিয়ে)')}
                </label>
                <input
                  value={tagsText}
                  onChange={(e) => setTagsText(e.target.value)}
                  placeholder="Eid Special, Bespoke Fit, Hand-Finished"
                  className="w-full px-3 py-2 text-sm border border-cream-300 rounded-lg focus:outline-none focus:border-orange-500"
                />
              </div>

              <div className="flex flex-wrap items-center gap-6 pt-2 border-t border-cream-200">
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-purple-950 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={active}
                    onChange={(e) => setActive(e.target.checked)}
                    className="rounded border-cream-300 text-orange-600 focus:ring-orange-500"
                  />
                  {t('Active on Storefront', 'স্টোরফ্রন্টে দৃশ্যমান')}
                </label>
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-purple-950 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={popular}
                    onChange={(e) => setPopular(e.target.checked)}
                    className="rounded border-cream-300 text-orange-600 focus:ring-orange-500"
                  />
                  {t('Highlight as Popular', 'জনপ্রিয় হিসেবে দেখান')}
                </label>
              </div>
            </div>
          )}

          {activeTab === 'pricing' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-purple-950/65 mb-1">
                    {t('Base Tailoring Charge (৳) *', 'মূল সেলাই চার্জ (৳) *')}
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={basePrice}
                    onChange={(e) => setBasePrice(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-cream-300 rounded-lg focus:outline-none focus:border-orange-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-purple-950/65 mb-1">
                    {t('Recommended Fabric (Gaz)', 'প্রয়োজনীয় কাপড় (গজ)')}
                  </label>
                  <input
                    type="number"
                    step="0.25"
                    min={0.5}
                    value={recommendedFabricGaz}
                    onChange={(e) => setRecommendedFabricGaz(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-cream-300 rounded-lg focus:outline-none focus:border-orange-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-cream-200">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-purple-950/65 mb-1">
                    {t('Standard Lead Time (Days)', 'সাধারণ সময় (দিন)')}
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={standardDays}
                    onChange={(e) => setStandardDays(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-cream-300 rounded-lg focus:outline-none focus:border-orange-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-purple-950/65 mb-1">
                    {t('Express Lead Time (Days)', 'এক্সপ্রেস সময় (দিন)')}
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={expressDays}
                    onChange={(e) => setExpressDays(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-cream-300 rounded-lg focus:outline-none focus:border-orange-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-purple-950/65 mb-1">
                    {t('Express Extra Charge (৳)', 'এক্সপ্রেস অতিরিক্ত চার্জ (৳)')}
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={expressPriceExtra}
                    onChange={(e) => setExpressPriceExtra(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-cream-300 rounded-lg focus:outline-none focus:border-orange-500"
                  />
                </div>
              </div>
            </div>
          )}

          {activeTab === 'measurements' && (
            <div className="space-y-5">
              {/* Shared Sizes */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-purple-950/65">
                    {t('Supported Preset Sizes (Shared Library)', 'সমর্থিত সাইজ (লাইব্রেরি)')}
                  </label>
                  <span className="text-xs font-mono tabular-nums text-purple-950/60">
                    {availableSizes.length} {t('selected', 'নির্বাচিত')}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(libraries.sizes || []).filter((s) => s.active).map((sz) => {
                    const selected = availableSizes.includes(sz.code);
                    return (
                      <button
                        key={sz.id}
                        type="button"
                        onClick={() => toggleSize(sz.code)}
                        className={`px-2.5 py-1.5 text-xs font-mono font-semibold rounded-md border transition-colors cursor-pointer ${
                          selected
                            ? 'bg-purple-950 text-white border-purple-950'
                            : 'bg-white text-purple-950 border-cream-300 hover:bg-cream-100'
                        }`}
                      >
                        {sz.code}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Shared Colors */}
              <div className="pt-3 border-t border-cream-200">
                <div className="flex items-center justify-between mb-2">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-purple-950/65">
                    {t('Recommended Color Palette (Shared Library)', 'প্রস্তাবিত রঙের তালিকা (লাইব্রেরি)')}
                  </label>
                  <span className="text-xs font-mono tabular-nums text-purple-950/60">
                    {availableColors.length} {t('selected', 'নির্বাচিত')}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(libraries.colors || []).filter((c) => c.active).map((col) => {
                    const selected = availableColors.includes(col.name_en);
                    return (
                      <button
                        key={col.id}
                        type="button"
                        onClick={() => toggleColor(col.name_en)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                          selected
                            ? 'bg-orange-50 text-orange-950 border-orange-500 font-semibold'
                            : 'bg-white text-purple-950 border-cream-300 hover:bg-cream-100'
                        }`}
                      >
                        <span
                          className="w-3 h-3 rounded-full border border-black/20 shrink-0"
                          style={{ backgroundColor: col.hex }}
                        />
                        {col.name_en}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Measurement Fields Schema */}
              <div className="pt-3 border-t border-cream-200 space-y-3">
                <input
                  ref={measureFileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    const targetId = pendingMeasureTargetIdRef.current;
                    if (f && targetId) {
                      handleMeasureImageUpload(targetId, f);
                    }
                  }}
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-purple-950/65">
                    {t('Tailoring Measurement Prompts', 'দর্জির মাপের তালিকা')}
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {Object.keys(MEASUREMENT_PRESETS).map((presetKey) => (
                      <button
                        key={presetKey}
                        type="button"
                        onClick={() => {
                          setMeasurementSchema(
                            MEASUREMENT_PRESETS[presetKey].map((p, idx) =>
                              makePromptRow(p, undefined, undefined, idx)
                            )
                          );
                          setExpandedMeasureId(null);
                          toast.info(t(`Applied "${presetKey}" preset`, `"${presetKey}" প্রিসেট যুক্ত হয়েছে`));
                        }}
                        className="px-2 py-1 text-[11px] font-semibold text-purple-950/75 border border-cream-300 rounded hover:bg-cream-100 cursor-pointer"
                      >
                        {presetKey}
                      </button>
                    ))}
                  </div>
                </div>

                {measurementSchema.length === 0 ? (
                  <div className="border border-dashed border-cream-300 rounded-lg bg-cream-50/40 px-4 py-4 text-center text-xs text-purple-950/60">
                    {t('No measurement prompts configured. Type one below or pick a preset above.', 'কোনো মাপের তালিকা নেই। নিচে যোগ করুন অথবা উপর থেকে প্রিসেট নির্বাচন করুন।')}
                  </div>
                ) : (
                  <div className="divide-y divide-cream-200 border border-cream-300 rounded-lg bg-white">
                    {measurementSchema.map((row, idx) => {
                      const isExpanded = expandedMeasureId === row.id;
                      const isUploadingThis = uploadingMeasureId === row.id;
                      const hasCustomImg = Boolean(row.image.trim());
                      const fallbackDiagramUrl = `/diagrams/${row.diagram || 'shoulder'}.svg`;

                      return (
                        <div key={row.id} className="transition-colors">
                          <div className="flex items-center gap-2 px-3 py-2">
                            <span className="text-[11px] font-mono tabular-nums text-purple-950/45 w-5 shrink-0">
                              {idx + 1}.
                            </span>

                            {/* Row Image Thumbnail + Quick Add/Delete */}
                            {hasCustomImg ? (
                              <div className="relative w-9 h-9 shrink-0 group">
                                <button
                                  type="button"
                                  disabled={isUploadingThis}
                                  onClick={() => openMeasureImageModal(row)}
                                  title={t('Preview or change custom image', 'কাস্টম ছবি দেখুন বা পরিবর্তন করুন')}
                                  className="relative w-full h-full rounded border border-orange-300 bg-cream-50 flex items-center justify-center overflow-hidden cursor-pointer hover:border-orange-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
                                >
                                  {isUploadingThis ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin text-orange-600" />
                                  ) : (
                                    <>
                                      <img
                                        src={row.image}
                                        alt={row.labelEn || row.text || 'Measurement'}
                                        className="w-full h-full object-cover"
                                      />
                                      <span className="absolute inset-0 bg-purple-950/45 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                                        <ZoomIn className="w-3.5 h-3.5 text-white" />
                                      </span>
                                    </>
                                  )}
                                </button>
                                <button
                                  type="button"
                                  disabled={isUploadingThis}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleDeleteMeasureImage(row.id);
                                  }}
                                  title={t('Delete custom image', 'ছবি মুছুন')}
                                  aria-label={t('Delete custom measurement image', 'মাপের কাস্টম ছবি মুছুন')}
                                  className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-rose-600 hover:bg-rose-700 text-white flex items-center justify-center shadow-xs border border-white cursor-pointer"
                                >
                                  <X className="w-2.5 h-2.5" />
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                disabled={isUploadingThis}
                                onClick={() => openMeasureImageModal(row)}
                                title={t('Add measurement image or choose diagram', 'মাপের ছবি যোগ করুন বা ডায়াগ্রাম বাছাই করুন')}
                                className="relative w-9 h-9 rounded border border-dashed border-cream-300 bg-cream-50 flex items-center justify-center overflow-hidden shrink-0 cursor-pointer hover:border-orange-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 group"
                              >
                                {isUploadingThis ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin text-orange-600" />
                                ) : (
                                  <>
                                    <img
                                      src={fallbackDiagramUrl}
                                      alt=""
                                      className="w-6 h-6 object-contain opacity-65 group-hover:opacity-35 transition-opacity"
                                      onError={(e) => {
                                        (e.target as HTMLImageElement).style.display = 'none';
                                      }}
                                    />
                                    <span className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity bg-orange-50/70">
                                      <Plus className="w-3.5 h-3.5 text-orange-700" />
                                    </span>
                                  </>
                                )}
                              </button>
                            )}

                            <input
                              value={row.text}
                              onChange={(e) => updateMeasureRow(row.id, { text: e.target.value })}
                              placeholder={t('Measurement field name...', 'মাপের নাম...')}
                              className="flex-1 min-w-[110px] text-xs font-medium text-purple-950 bg-transparent focus:outline-none"
                            />

                            {/* Compact summary pills on desktop */}
                            <div className="hidden sm:flex items-center gap-1 shrink-0">
                              <span className="text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded bg-cream-100 text-purple-950/75 border border-cream-200">
                                {row.min}-{row.max}&quot;
                              </span>
                              <span
                                className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${
                                  row.required
                                    ? 'bg-orange-50 text-orange-800 border-orange-200'
                                    : 'bg-slate-50 text-slate-600 border-slate-200'
                                }`}
                              >
                                {row.required ? t('Req', 'আবশ্যক') : t('Opt', 'ঐচ্ছিক')}
                              </span>
                            </div>

                            <button
                              type="button"
                              onClick={() =>
                                setExpandedMeasureId((prev) => (prev === row.id ? null : row.id))
                              }
                              aria-expanded={isExpanded}
                              title={t('Customize labels, range, hint & image', 'বিস্তারিত কাস্টমাইজ করুন')}
                              className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded border transition-colors cursor-pointer shrink-0 ${
                                isExpanded
                                  ? 'bg-purple-950 text-white border-purple-950'
                                  : 'bg-cream-50 text-purple-950/80 border-cream-300 hover:bg-cream-100'
                              }`}
                            >
                              <SlidersHorizontal className="w-3 h-3" />
                              <span className="hidden md:inline">{t('Customize', 'কাস্টমাইজ')}</span>
                              {isExpanded ? (
                                <ChevronUp className="w-3 h-3" />
                              ) : (
                                <ChevronDown className="w-3 h-3" />
                              )}
                            </button>

                            <button
                              type="button"
                              onClick={() => moveMeasurement(idx, -1)}
                              disabled={idx === 0}
                              aria-label={t('Move up', 'উপরে নিন')}
                              className="p-1 text-purple-950/50 hover:text-purple-950 disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => moveMeasurement(idx, 1)}
                              disabled={idx === measurementSchema.length - 1}
                              aria-label={t('Move down', 'নিচে নিন')}
                              className="p-1 text-purple-950/50 hover:text-purple-950 disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setMeasurementSchema((prev) => prev.filter((item) => item.id !== row.id));
                                if (expandedMeasureId === row.id) setExpandedMeasureId(null);
                                if (measureImageModalId === row.id) setMeasureImageModalId(null);
                              }}
                              aria-label={t('Remove measurement prompt', 'মাপের সারি মুছুন')}
                              className="p-1 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          {/* Expandable Full Customization Panel */}
                          {isExpanded && (
                            <div className="px-3.5 py-3 bg-cream-50/70 border-t border-cream-200 space-y-3">
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                <div>
                                  <label className="block text-[10px] font-bold uppercase tracking-wider text-purple-950/65 mb-1">
                                    {t('Label (English)', 'নাম (ইংরেজি)')}
                                  </label>
                                  <input
                                    value={row.labelEn}
                                    onChange={(e) => updateMeasureRow(row.id, { labelEn: e.target.value })}
                                    placeholder="e.g., Chest"
                                    className="w-full px-2.5 py-1.5 text-xs bg-white border border-cream-300 rounded-md focus:outline-none focus:border-orange-500"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[10px] font-bold uppercase tracking-wider text-purple-950/65 mb-1">
                                    {t('Label (Bangla)', 'নাম (বাংলা)')}
                                  </label>
                                  <input
                                    value={row.labelBn}
                                    onChange={(e) => updateMeasureRow(row.id, { labelBn: e.target.value })}
                                    placeholder="যেমন: বুকে"
                                    className="w-full px-2.5 py-1.5 text-xs bg-white border border-cream-300 rounded-md focus:outline-none focus:border-orange-500"
                                  />
                                </div>
                              </div>

                              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 items-end">
                                <div>
                                  <label className="block text-[10px] font-bold uppercase tracking-wider text-purple-950/65 mb-1">
                                    {t('Min (in)', 'সর্বনিম্ন')}
                                  </label>
                                  <input
                                    type="number"
                                    step="0.25"
                                    min={0}
                                    value={row.min}
                                    onChange={(e) => updateMeasureRow(row.id, { min: e.target.value })}
                                    className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white border border-cream-300 rounded-md focus:outline-none focus:border-orange-500"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[10px] font-bold uppercase tracking-wider text-purple-950/65 mb-1">
                                    {t('Max (in)', 'সর্বোচ্চ')}
                                  </label>
                                  <input
                                    type="number"
                                    step="0.25"
                                    min={1}
                                    value={row.max}
                                    onChange={(e) => updateMeasureRow(row.id, { max: e.target.value })}
                                    className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white border border-cream-300 rounded-md focus:outline-none focus:border-orange-500"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[10px] font-bold uppercase tracking-wider text-purple-950/65 mb-1">
                                    {t('Default (in)', 'ডিফল্ট')}
                                  </label>
                                  <input
                                    type="number"
                                    step="0.25"
                                    value={row.defaultVal}
                                    onChange={(e) => updateMeasureRow(row.id, { defaultVal: e.target.value })}
                                    className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white border border-cream-300 rounded-md focus:outline-none focus:border-orange-500"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[10px] font-bold uppercase tracking-wider text-purple-950/65 mb-1">
                                    {t('Step', 'ধাপ')}
                                  </label>
                                  <select
                                    value={row.step}
                                    onChange={(e) => updateMeasureRow(row.id, { step: e.target.value })}
                                    className="w-full px-2 py-1.5 text-xs font-mono bg-white border border-cream-300 rounded-md focus:outline-none focus:border-orange-500"
                                  >
                                    <option value="0.25">0.25&quot;</option>
                                    <option value="0.5">0.5&quot;</option>
                                    <option value="1">1&quot;</option>
                                  </select>
                                </div>
                                <div>
                                  <label className="block text-[10px] font-bold uppercase tracking-wider text-purple-950/65 mb-1">
                                    {t('Requirement', 'আবশ্যকতা')}
                                  </label>
                                  <button
                                    type="button"
                                    onClick={() => updateMeasureRow(row.id, { required: !row.required })}
                                    className={`w-full py-1.5 px-2.5 text-xs font-semibold rounded-md border transition-colors cursor-pointer ${
                                      row.required
                                        ? 'bg-orange-600 text-white border-orange-600'
                                        : 'bg-white text-purple-950 border-cream-300 hover:bg-cream-100'
                                    }`}
                                  >
                                    {row.required ? t('Required *', 'আবশ্যক *') : t('Optional', 'ঐচ্ছিক')}
                                  </button>
                                </div>
                              </div>

                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                <div>
                                  <label className="block text-[10px] font-bold uppercase tracking-wider text-purple-950/65 mb-1">
                                    {t('Measuring Hint (English)', 'পরিমাপের নির্দেশনা (ইংরেজি)')}
                                  </label>
                                  <input
                                    value={row.hintEn}
                                    onChange={(e) => updateMeasureRow(row.id, { hintEn: e.target.value })}
                                    placeholder="How customers should measure this point..."
                                    className="w-full px-2.5 py-1.5 text-xs bg-white border border-cream-300 rounded-md focus:outline-none focus:border-orange-500"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[10px] font-bold uppercase tracking-wider text-purple-950/65 mb-1">
                                    {t('Measuring Hint (Bangla)', 'পরিমাপের নির্দেশনা (বাংলা)')}
                                  </label>
                                  <input
                                    value={row.hintBn}
                                    onChange={(e) => updateMeasureRow(row.id, { hintBn: e.target.value })}
                                    placeholder="গ্রাহক কীভাবে মাপ নেবেন..."
                                    className="w-full px-2.5 py-1.5 text-xs bg-white border border-cream-300 rounded-md focus:outline-none focus:border-orange-500"
                                  />
                                </div>
                              </div>

                              {/* Image & Diagram Strip */}
                              <div className="pt-2 border-t border-cream-200 flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <img
                                    src={hasCustomImg ? row.image : fallbackDiagramUrl}
                                    alt={row.labelEn || 'Diagram'}
                                    className="w-10 h-10 rounded-md border border-cream-300 bg-white object-cover shrink-0"
                                    onError={(e) => {
                                      (e.target as HTMLImageElement).src = '/diagrams/shoulder.svg';
                                    }}
                                  />
                                  <div className="min-w-0">
                                    <div className="text-[11px] font-semibold text-purple-950 truncate">
                                      {hasCustomImg
                                        ? t('Custom Photo Active', 'কাস্টম ছবি যুক্ত আছে')
                                        : `${t('Diagram Preset:', 'ডায়াগ্রাম প্রিসেট:')} ${row.diagram || 'shoulder'}`}
                                    </div>
                                    <div className="text-[10px] text-purple-950/60 truncate">
                                      {t('Shown on customer Measurement Form & Interactive Guide', 'গ্রাহকের মাপ ও গাইড ফর্মে দেখাবে')}
                                    </div>
                                  </div>
                                </div>

                                <div className="flex flex-wrap items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={isUploadingThis}
                                    onClick={() => triggerMeasurePhotoPicker(row.id)}
                                    className="px-2.5 py-1 text-[11px] font-semibold bg-purple-950 text-white rounded-md hover:bg-purple-900 inline-flex items-center gap-1 disabled:opacity-50 cursor-pointer"
                                  >
                                    {isUploadingThis ? (
                                      <Loader2 className="w-3 h-3 animate-spin" />
                                    ) : (
                                      <Upload className="w-3 h-3" />
                                    )}
                                    {hasCustomImg ? t('Replace Image', 'ছবি বদলান') : t('Upload Image', 'ছবি আপলোড')}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => openMeasureImageModal(row)}
                                    className="px-2.5 py-1 text-[11px] font-semibold bg-white text-purple-950 border border-cream-300 rounded-md hover:bg-cream-100 inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <ImageIcon className="w-3 h-3" />
                                    {t('URL / Diagram', 'URL / ডায়াগ্রাম')}
                                  </button>
                                  {hasCustomImg && (
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteMeasureImage(row.id)}
                                      className="px-2.5 py-1 text-[11px] font-semibold bg-rose-50 text-rose-700 border border-rose-200 rounded-md hover:bg-rose-100 inline-flex items-center gap-1 cursor-pointer"
                                    >
                                      <Trash2 className="w-3 h-3" />
                                      {t('Delete Image', 'ছবি মুছুন')}
                                    </button>
                                  )}
                                </div>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="flex gap-2">
                  <input
                    ref={newMeasureInputRef}
                    value={newMeasureField}
                    onChange={(e) => setNewMeasureField(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addMeasurementField();
                      }
                    }}
                    placeholder={t('Add field e.g. Armhole / আর্মহোল', 'নতুন মাপ যোগ করুন যেমন: আর্মহোল')}
                    className="flex-1 px-3 py-1.5 text-xs border border-cream-300 rounded-lg focus:outline-none focus:border-orange-500"
                  />
                  <button
                    type="button"
                    onClick={addMeasurementField}
                    className="px-3 py-1.5 text-xs font-semibold bg-purple-950 text-white rounded-lg hover:bg-purple-900 cursor-pointer flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {t('Add', 'যোগ')}
                  </button>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'designs' && (
            <div className="space-y-5">
              <input
                ref={optFileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  const target = pendingOptTargetRef.current;
                  if (f && target) {
                    handleOptionImageUpload(target.groupIdx, target.optIdx, target.optId, f);
                  }
                }}
              />
              {/* 1-click Import from Shared Design Templates */}
              <div className="border border-cream-300 rounded-lg p-3.5 bg-cream-50/60 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-purple-950">
                    <Sparkles className="w-3.5 h-3.5 text-orange-600" />
                    {t('Import from Shared Design Library', 'শেয়ার্ড ডিজাইন লাইব্রেরি থেকে যুক্ত করুন')}
                  </div>
                  <button
                    type="button"
                    onClick={addBlankGroup}
                    className="text-xs font-semibold text-orange-700 hover:underline cursor-pointer flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {t('New Custom Group', 'নতুন গ্রুপ')}
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {availableDesignTemplates.map((tpl) => (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => importDesignTemplate(tpl)}
                      className="px-2.5 py-1.5 text-xs font-medium bg-white border border-cream-300 rounded-md hover:border-orange-500 hover:text-orange-800 cursor-pointer flex items-center gap-1"
                    >
                      <Plus className="w-3 h-3 text-orange-600" />
                      {tpl.name_en} ({tpl.options?.length || 0})
                    </button>
                  ))}
                  {availableDesignTemplates.length === 0 && (
                    <p className="text-xs text-purple-950/60">
                      {t('No shared design templates yet. Create them in Shared Libraries.', 'এখনো কোন ডিজাইন টেমপ্লেট নেই।')}
                    </p>
                  )}
                </div>
              </div>

              {/* Active Customization Groups */}
              {customizationGroups.length === 0 ? (
                <div className="border border-dashed border-cream-300 rounded-lg p-8 text-center">
                  <p className="text-xs text-purple-950/65 mb-3">
                    {t('No design options configured yet. Import a template above or create a custom group.', 'এখনো কোন ডিজাইন অপশন নেই।')}
                  </p>
                  <button
                    type="button"
                    onClick={addBlankGroup}
                    className="px-3 py-1.5 text-xs font-semibold bg-purple-950 text-white rounded-lg cursor-pointer"
                  >
                    {t('Add Design Group', 'ডিজাইন গ্রুপ যোগ করুন')}
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  {customizationGroups.map((group, gIdx) => (
                    <div key={group.id} className="border border-cream-300 rounded-lg bg-white overflow-hidden">
                      <div className="px-3.5 py-2.5 bg-cream-50 border-b border-cream-300 flex items-center gap-2">
                        <input
                          value={group.titleEn}
                          onChange={(e) => updateGroup(gIdx, { titleEn: e.target.value })}
                          placeholder="Group Title (EN) e.g. Collar Style"
                          className="flex-1 px-2.5 py-1 text-xs font-semibold bg-white border border-cream-300 rounded focus:outline-none focus:border-orange-500"
                        />
                        <input
                          value={group.titleBn}
                          onChange={(e) => updateGroup(gIdx, { titleBn: e.target.value })}
                          placeholder="বাংলা নাম"
                          className="flex-1 px-2.5 py-1 text-xs bg-white border border-cream-300 rounded focus:outline-none focus:border-orange-500"
                        />
                        <button
                          type="button"
                          onClick={() => removeGroup(gIdx)}
                          className="p-1.5 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                          title="Remove group"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="divide-y divide-cream-200">
                        {group.options.map((opt, oIdx) => (
                          <div key={opt.id} className="px-3.5 py-2.5 flex flex-wrap sm:flex-nowrap items-center gap-2">
                            <input
                              type="radio"
                              name={`def-${group.id}`}
                              checked={group.defaultOptionId === opt.id}
                              onChange={() => updateGroup(gIdx, { defaultOptionId: opt.id })}
                              title="Default option"
                              className="text-orange-600 cursor-pointer"
                            />
                            {opt.image ? (
                              <div className="relative w-10 h-10 shrink-0 group">
                                <button
                                  type="button"
                                  disabled={uploadingOptId === opt.id}
                                  onClick={() => setPreviewOption({ groupIdx: gIdx, optIdx: oIdx })}
                                  title={t('Click to preview picture', 'ছবি বড় করে দেখতে ক্লিক করুন')}
                                  className="relative w-full h-full rounded border border-cream-300 bg-cream-50 flex items-center justify-center overflow-hidden cursor-pointer hover:border-orange-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
                                >
                                  {uploadingOptId === opt.id ? (
                                    <Loader2 className="w-4 h-4 animate-spin text-orange-600" />
                                  ) : (
                                    <>
                                      <img
                                        src={opt.image}
                                        alt={opt.labelEn || 'Design option'}
                                        className="w-full h-full object-cover"
                                      />
                                      <span className="absolute inset-0 bg-purple-950/45 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                                        <ZoomIn className="w-3.5 h-3.5 text-white" />
                                      </span>
                                    </>
                                  )}
                                </button>
                                <button
                                  type="button"
                                  disabled={uploadingOptId === opt.id}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleDeleteOptionImage(gIdx, oIdx);
                                  }}
                                  title={t('Delete picture', 'ছবি মুছুন')}
                                  aria-label={t('Delete option picture', 'অপশনের ছবি মুছুন')}
                                  className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-rose-600 hover:bg-rose-700 text-white flex items-center justify-center shadow-xs border border-white cursor-pointer"
                                >
                                  <X className="w-2.5 h-2.5" />
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                disabled={uploadingOptId === opt.id}
                                onClick={() => triggerOptionPhotoPicker(gIdx, oIdx, opt.id)}
                                title={t('Upload option picture', 'ছবি আপলোড করুন')}
                                className="relative w-10 h-10 rounded border border-dashed border-cream-300 bg-cream-50 flex items-center justify-center overflow-hidden shrink-0 cursor-pointer hover:border-orange-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
                              >
                                {uploadingOptId === opt.id ? (
                                  <Loader2 className="w-4 h-4 animate-spin text-orange-600" />
                                ) : (
                                  <ImageIcon className="w-4 h-4 text-purple-950/35" />
                                )}
                              </button>
                            )}
                            <input
                              ref={(el) => {
                                if (el && lastAddedOptIdRef.current === opt.id) {
                                  el.focus();
                                  lastAddedOptIdRef.current = null;
                                }
                              }}
                              value={opt.labelEn}
                              onChange={(e) => updateOption(gIdx, oIdx, { labelEn: e.target.value })}
                              placeholder="Option (EN)"
                              className="flex-1 min-w-[110px] px-2 py-1 text-xs border border-cream-300 rounded focus:outline-none focus:border-orange-500"
                            />
                            <input
                              value={opt.labelBn}
                              onChange={(e) => updateOption(gIdx, oIdx, { labelBn: e.target.value })}
                              placeholder="অপশন (বাংলা)"
                              className="flex-1 min-w-[110px] px-2 py-1 text-xs border border-cream-300 rounded focus:outline-none focus:border-orange-500"
                            />
                            <div className="flex items-center gap-1 w-24 shrink-0">
                              <span className="text-[11px] text-purple-950/50">+৳</span>
                              <NumericInput
                                min={0}
                                value={opt.priceDelta}
                                onValueChange={(val) => updateOption(gIdx, oIdx, { priceDelta: val })}
                                className="w-full px-2 py-1 text-xs font-mono tabular-nums border border-cream-300 rounded focus:outline-none focus:border-orange-500"
                              />
                            </div>
                            <button
                              type="button"
                              onClick={() => removeOption(gIdx, oIdx)}
                              className="p-1 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>

                      <div className="px-3.5 py-2 bg-cream-50/40 border-t border-cream-200">
                        <button
                          type="button"
                          onClick={() => addOptionToGroup(gIdx)}
                          className="text-xs font-semibold text-orange-700 hover:underline flex items-center gap-1 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          {t('Add Option', 'নতুন অপশন যোগ করুন')}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === 'media' && (
            <div className="space-y-5">
              <div className="flex flex-wrap gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleUploadGallery}
                />
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => fileInputRef.current?.click()}
                  className="px-3 py-2 text-xs font-semibold bg-purple-950 text-white rounded-lg hover:bg-purple-900 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                  {t('Upload Photo', 'ছবি আপলোড')}
                </button>
                <div className="flex-1 flex gap-2 min-w-[220px]">
                  <input
                    ref={newImageUrlInputRef}
                    value={newImageUrl}
                    onChange={(e) => setNewImageUrl(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addImageUrl(newImageUrl, true);
                      }
                    }}
                    placeholder={t('Or paste image URL...', 'অথবা ছবির URL দিন...')}
                    className="flex-1 px-3 py-2 text-xs border border-cream-300 rounded-lg focus:outline-none focus:border-orange-500"
                  />
                  <button
                    type="button"
                    onClick={() => addImageUrl(newImageUrl, true)}
                    className="px-3 py-2 text-xs font-semibold border border-cream-300 rounded-lg hover:bg-cream-100 cursor-pointer"
                  >
                    {t('Add URL', 'যোগ')}
                  </button>
                </div>
              </div>

              {/* Current Gallery */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {galleryImages.map((url, idx) => {
                  const isCover = coverImage === url;
                  return (
                    <div
                      key={url + idx}
                      className={`rounded-lg border overflow-hidden bg-white ${
                        isCover ? 'border-orange-500 ring-1 ring-orange-500' : 'border-cream-300'
                      }`}
                    >
                      <img src={url} alt="" className="w-full h-32 object-cover bg-cream-100" />
                      <div className="p-2 flex items-center justify-between gap-1 border-t border-cream-200">
                        <button
                          type="button"
                          onClick={() => setCoverImage(url)}
                          className={`text-[11px] font-semibold flex items-center gap-1 cursor-pointer ${
                            isCover ? 'text-orange-700' : 'text-purple-950/65 hover:text-purple-950'
                          }`}
                        >
                          <Star className={`w-3 h-3 ${isCover ? 'fill-orange-500 text-orange-500' : ''}`} />
                          {isCover ? t('Cover', 'কভার') : t('Set Cover', 'কভার করুন')}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const next = galleryImages.filter((_, i) => i !== idx);
                            setGalleryImages(next);
                            if (isCover) setCoverImage(next[0] || '');
                          }}
                          className="p-1 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Presets */}
              <div className="pt-3 border-t border-cream-200">
                <p className="text-[11px] font-bold uppercase tracking-wider text-purple-950/60 mb-2">
                  {t('Atelier Garment Presets', 'স্টুডিও গার্মেন্ট প্রিসেট')}
                </p>
                <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                  {GARMENT_IMAGE_PRESETS.map((p) => (
                    <button
                      key={p.url}
                      type="button"
                      onClick={() => {
                        addImageUrl(p.url);
                        setCoverImage(p.url);
                      }}
                      className="text-left border border-cream-300 rounded-md overflow-hidden hover:border-orange-500 cursor-pointer"
                    >
                      <img src={p.url} alt={p.name} className="w-full h-16 object-cover" />
                      <div className="px-1.5 py-1 text-[10px] font-medium text-purple-950 truncate">{p.name}</div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Sticky Footer */}
        <div className="px-5 py-3.5 border-t border-cream-300 bg-cream-50/70 flex items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-purple-950/75 hover:text-purple-950 border border-cream-300 rounded-lg bg-white cursor-pointer"
          >
            {t('Cancel', 'বাতিল')}
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="px-5 py-2 text-xs font-bold bg-orange-600 hover:bg-orange-700 text-white rounded-lg flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
            {isEditing ? t('Save Changes', 'পরিবর্তন সংরক্ষণ করুন') : t('Create Bespoke Garment', 'পোশাক তৈরি করুন')}
          </button>
        </div>
      </div>

      {/* Option Picture Preview Modal */}
      {(() => {
        if (!previewOption) return null;
        const activeGroup = customizationGroups[previewOption.groupIdx];
        const activeOpt = activeGroup?.options?.[previewOption.optIdx];
        if (!activeOpt?.image) return null;
        const isUploadingThis = uploadingOptId === activeOpt.id;

        return (
          <ViewportPortal>
            <div
              className="fixed inset-0 z-[60] bg-purple-950/65 backdrop-blur-[2px] flex items-center justify-center p-4 overscroll-contain animate-fadeIn"
              onClick={() => setPreviewOption(null)}
              role="dialog"
              aria-modal="true"
            >
            <div
              className="w-full max-w-lg bg-white border border-cream-300 rounded-xl overflow-hidden shadow-2xl animate-modalPop"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-5 py-3.5 border-b border-cream-300 flex items-center justify-between gap-3 bg-cream-50/70">
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-purple-950 truncate">
                    {activeOpt.labelEn || t('Design Option Preview', 'ডিজাইন অপশন প্রিভিউ')}
                  </h3>
                  <div className="flex items-center gap-2 text-xs text-purple-950/65 mt-0.5">
                    <span className="truncate">{activeGroup.titleEn}</span>
                    {activeOpt.labelBn && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="truncate">{activeOpt.labelBn}</span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">+৳{Number(activeOpt.priceDelta || 0).toLocaleString()}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setPreviewOption(null)}
                  aria-label={t('Close preview', 'প্রিভিউ বন্ধ করুন')}
                  className="p-2 rounded-lg text-purple-950/60 hover:text-purple-950 hover:bg-cream-200 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 bg-cream-50/60 flex items-center justify-center min-h-[260px]">
                {isUploadingThis ? (
                  <div className="flex flex-col items-center gap-2 text-xs text-purple-950/70">
                    <Loader2 className="w-6 h-6 animate-spin text-orange-600" />
                    <span>{t('Uploading new photo...', 'নতুন ছবি আপলোড হচ্ছে...')}</span>
                  </div>
                ) : (
                  <img
                    src={activeOpt.image}
                    alt={activeOpt.labelEn || 'Design option'}
                    className="max-h-[58vh] w-auto max-w-full object-contain rounded-lg border border-cream-300 bg-white"
                  />
                )}
              </div>

              <div className="px-5 py-3.5 border-t border-cream-300 bg-white flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  disabled={isUploadingThis}
                  onClick={() => handleDeleteOptionImage(previewOption.groupIdx, previewOption.optIdx)}
                  className="px-4 py-2 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{t('Delete Photo', 'ছবি মুছুন')}</span>
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={isUploadingThis}
                    onClick={() =>
                      triggerOptionPhotoPicker(previewOption.groupIdx, previewOption.optIdx, activeOpt.id)
                    }
                    className="px-4 py-2 text-xs font-semibold text-purple-950 bg-cream-100 hover:bg-cream-200 border border-cream-300 rounded-lg inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>{t('Change Photo', 'ছবি পরিবর্তন')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewOption(null)}
                    className="px-4 py-2 text-xs font-semibold bg-purple-950 hover:bg-purple-900 text-white rounded-lg cursor-pointer"
                  >
                    {t('Done', 'ঠিক আছে')}
                  </button>
                </div>
              </div>
            </div>
            </div>
          </ViewportPortal>
        );
      })()}

      {/* Measurement Image & Diagram Picker / Preview Modal */}
      {(() => {
        if (!measureImageModalId) return null;
        const activeRow = measurementSchema.find((r) => r.id === measureImageModalId);
        if (!activeRow) return null;
        const isUploadingThis = uploadingMeasureId === activeRow.id;
        const hasCustomImg = Boolean(activeRow.image.trim());
        const currentImgSrc = hasCustomImg ? activeRow.image : `/diagrams/${activeRow.diagram || 'shoulder'}.svg`;

        return (
          <ViewportPortal>
            <div
              className="fixed inset-0 z-[60] bg-purple-950/65 backdrop-blur-[2px] flex items-center justify-center p-4 overscroll-contain animate-fadeIn"
              onClick={() => setMeasureImageModalId(null)}
              role="dialog"
              aria-modal="true"
            >
              <div
                className="w-full max-w-lg bg-white border border-cream-300 rounded-xl overflow-hidden shadow-2xl animate-modalPop flex flex-col max-h-[90vh]"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="px-5 py-3.5 border-b border-cream-300 flex items-center justify-between gap-3 bg-cream-50/70">
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-purple-950 truncate">
                      {activeRow.labelEn || activeRow.text || t('Measurement Guide Image', 'মাপের গাইড ছবি')}
                    </h3>
                    <p className="text-xs text-purple-950/65 truncate mt-0.5">
                      {hasCustomImg
                        ? t('Custom photo active — overrides built-in diagram', 'কাস্টম ছবি সক্রিয় আছে')
                        : `${t('Built-in diagram:', 'ডিফল্ট ডায়াগ্রাম:')} ${activeRow.diagram || 'shoulder'}`}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setMeasureImageModalId(null)}
                    aria-label={t('Close preview', 'বন্ধ করুন')}
                    className="p-2 rounded-lg text-purple-950/60 hover:text-purple-950 hover:bg-cream-200 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="p-5 overflow-y-auto space-y-4">
                  {/* Live Visual Stage */}
                  <div className="bg-cream-50/70 border border-cream-200 rounded-lg p-4 flex items-center justify-center min-h-[180px]">
                    {isUploadingThis ? (
                      <div className="flex flex-col items-center gap-2 text-xs text-purple-950/70">
                        <Loader2 className="w-6 h-6 animate-spin text-orange-600" />
                        <span>{t('Uploading image...', 'ছবি আপলোড হচ্ছে...')}</span>
                      </div>
                    ) : (
                      <img
                        src={currentImgSrc}
                        alt={activeRow.labelEn || 'Measurement guide'}
                        className="max-h-44 w-auto max-w-full object-contain rounded-lg border border-cream-200 bg-white p-1"
                      />
                    )}
                  </div>

                  {/* Upload / URL Controls */}
                  <div className="space-y-2">
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-purple-950/65">
                      {t('Custom Image Upload or URL', 'কাস্টম ছবি আপলোড বা URL')}
                    </label>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={isUploadingThis}
                        onClick={() => triggerMeasurePhotoPicker(activeRow.id)}
                        className="px-3 py-2 text-xs font-semibold bg-purple-950 hover:bg-purple-900 text-white rounded-lg inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        {t('Upload Photo', 'ছবি আপলোড')}
                      </button>
                      <div className="flex-1 flex gap-1.5 min-w-[200px]">
                        <div className="relative flex-1">
                          <LinkIcon className="w-3.5 h-3.5 text-purple-950/40 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            ref={measureImageUrlInputRef}
                            value={measureImageUrlInput}
                            onChange={(e) => setMeasureImageUrlInput(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleApplyMeasureImageUrl(activeRow.id);
                              }
                            }}
                            placeholder={t('Paste custom image URL...', 'ছবির URL পেস্ট করুন...')}
                            className="w-full pl-8 pr-2.5 py-2 text-xs border border-cream-300 rounded-lg focus:outline-none focus:border-orange-500"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => handleApplyMeasureImageUrl(activeRow.id)}
                          className="px-3 py-2 text-xs font-semibold border border-cream-300 bg-cream-50 hover:bg-cream-100 text-purple-950 rounded-lg cursor-pointer"
                        >
                          {t('Apply', 'প্রয়োগ')}
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Built-In Diagram Presets */}
                  <div className="pt-2 border-t border-cream-200 space-y-2">
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-purple-950/65">
                      {t('Or Choose Built-In Atelier Diagram', 'অথবা স্টুডিও ডায়াগ্রাম বাছাই করুন')}
                    </label>
                    <div className="grid grid-cols-4 sm:grid-cols-5 gap-2">
                      {DIAGRAM_PRESET_OPTIONS.map((preset) => {
                        const isSelected = !hasCustomImg && activeRow.diagram === preset.key;
                        return (
                          <button
                            key={preset.key}
                            type="button"
                            onClick={() => {
                              updateMeasureRow(activeRow.id, { diagram: preset.key, image: '' });
                              setMeasureImageUrlInput('');
                              toast.info(t(`Selected "${preset.label}" diagram`, `"${preset.label}" ডায়াগ্রাম নির্বাচিত`));
                            }}
                            className={`p-1.5 rounded-lg border text-center transition-colors cursor-pointer ${
                              isSelected
                                ? 'border-orange-600 bg-orange-50 ring-1 ring-orange-500'
                                : 'border-cream-300 bg-white hover:border-orange-400'
                            }`}
                          >
                            <img
                              src={`/diagrams/${preset.key}.svg`}
                              alt={preset.label}
                              className="w-8 h-8 mx-auto object-contain"
                            />
                            <span className="block text-[10px] font-semibold text-purple-950 truncate mt-1">
                              {preset.label}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <div className="px-5 py-3.5 border-t border-cream-300 bg-cream-50/70 flex items-center justify-between gap-2">
                  {hasCustomImg ? (
                    <button
                      type="button"
                      disabled={isUploadingThis}
                      onClick={() => handleDeleteMeasureImage(activeRow.id)}
                      className="px-3.5 py-2 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{t('Delete Custom Image', 'কাস্টম ছবি মুছুন')}</span>
                    </button>
                  ) : (
                    <span className="text-[11px] text-purple-950/60">
                      {t('Using default SVG diagram', 'ডিফল্ট ডায়াগ্রাম ব্যবহৃত হচ্ছে')}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => setMeasureImageModalId(null)}
                    className="px-4 py-2 text-xs font-semibold bg-purple-950 hover:bg-purple-900 text-white rounded-lg cursor-pointer"
                  >
                    {t('Done', 'ঠিক আছে')}
                  </button>
                </div>
              </div>
            </div>
          </ViewportPortal>
        );
      })()}
      </div>

      {manageCategoryOpen && (
        <LibraryOptionsManagerModal
          title={t('Manage Bespoke Categories', 'বেসপোক ক্যাটাগরি ম্যানেজ করুন')}
          subtitle={t(
            'Add, rename, or delete bespoke categories across garments and storefront filters.',
            'বেসপোক ক্যাটাগরি যোগ, এডিট বা মুছুন।'
          )}
          mode="category"
          categoryScope="bespoke"
          libraries={libraries}
          usage={usage}
          canCreate={effectiveCanCreate}
          canEdit={effectiveCanEdit}
          canDelete={effectiveCanDelete}
          selectedValue={categoryEn}
          onSelectValue={(nextEn) => {
            setCategoryEn(nextEn);
            const matched = (libraries.categories || []).find(
              (c) => (c.scope === 'bespoke' || c.scope === 'all') && c.name_en === nextEn
            );
            if (matched?.name_bn) setCategoryBn(matched.name_bn);
          }}
          onLibrariesUpdated={(next, nextUsage) => {
            onLibraryAdded(next, nextUsage);
            const matched = (next.categories || []).find(
              (c) => (c.scope === 'bespoke' || c.scope === 'all') && c.name_en === categoryEn
            );
            if (matched?.name_bn) setCategoryBn(matched.name_bn);
          }}
          onClose={() => setManageCategoryOpen(false)}
        />
      )}
    </ViewportPortal>
  );
};
