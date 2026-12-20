import React, { useEffect, useMemo, useState, useRef } from 'react';
import {
  Plus,
  Edit2,
  Trash2,
  Check,
  X,
  Search,
  Layers,
  Ruler,
  Palette,
  SlidersHorizontal,
  Upload,
  Loader2,
  Tag,
  Sparkles,
  Settings2
} from 'lucide-react';
import { toast } from 'sonner';
import {
  LibraryAttributeGroup,
  LibraryUsageSummary,
  ProductLibraries,
  ProductLibraryAttribute,
  ProductLibraryCategory,
  ProductLibraryColor,
  ProductLibraryDesignOption,
  ProductLibraryDesignTemplate,
  ProductLibrarySize,
  LibraryScope
} from '../../../types/productStudio';
import { productStudioApi, uploadApi } from '../../../services/api';
import { useTailor } from '../../../context/TailorContext';
import { LibraryOptionsManagerModal } from './LibraryOptionsManagerModal';
import { NumericInput } from '../../common/NumericInput';

interface ProductLibrariesManagerProps {
  libraries: ProductLibraries;
  usage?: LibraryUsageSummary | null;
  onLibrariesUpdated: (next: ProductLibraries, usage?: LibraryUsageSummary) => void;
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
}

type LibrarySubTab = 'categories' | 'sizes' | 'colors' | 'designs' | 'fabric_attributes';
type FabricAttrSubGroup = 'fabric_pattern' | 'fabric_season' | 'fabric_opacity';

const SCOPE_LABELS: Record<LibraryScope, { en: string; bn: string }> = {
  all: { en: 'All Products', bn: 'সব প্রোডাক্ট' },
  ready_made: { en: 'Ready-Made', bn: 'রেডিমেড' },
  accessories: { en: 'Accessories', bn: 'অ্যাক্সেসরিজ' },
  bespoke: { en: 'Bespoke', bn: 'কাস্টম টেইলারিং' },
  fabric: { en: 'Fabrics', bn: 'কাপড়' }
};

const FABRIC_ATTR_META: Record<FabricAttrSubGroup, { en: string; bn: string; descEn: string; descBn: string }> = {
  fabric_pattern: {
    en: 'Patterns / Weaves',
    bn: 'প্যাটার্ন / বুনন',
    descEn: 'Used in fabric specifications and storefront pattern filters.',
    descBn: 'কাপড়ের বিবরণ ও স্টোরফ্রন্ট প্যাটার্ন ফিল্টারে ব্যবহৃত হয়।'
  },
  fabric_season: {
    en: 'Seasons',
    bn: 'ঋতু উপযোগিতা',
    descEn: 'Used for seasonal suitability and storefront season filters.',
    descBn: 'ঋতু অনুযায়ী কাপড় ফিল্টারে ব্যবহৃত হয়।'
  },
  fabric_opacity: {
    en: 'Opacity & Lining',
    bn: 'স্বচ্ছতা ও আস্তর',
    descEn: 'Controls fabric opacity choices and automatic inner-lining suggestions.',
    descBn: 'কাপড়ের স্বচ্ছতা এবং আস্তরের পরামর্শ নির্ধারণ করে।'
  }
};

export const ProductLibrariesManager: React.FC<ProductLibrariesManagerProps> = ({
  libraries,
  usage: propUsage,
  onLibrariesUpdated,
  canCreate,
  canEdit,
  canDelete
}) => {
  const { t } = useTailor();
  const [subTab, setSubTab] = useState<LibrarySubTab>('categories');
  const [fabricAttrGroup, setFabricAttrGroup] = useState<FabricAttrSubGroup>('fabric_pattern');
  const [search, setSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [reassignTarget, setReassignTarget] = useState<string>('__keep__');
  const [usage, setUsage] = useState<LibraryUsageSummary | null>(propUsage || null);
  const [manageModalGroup, setManageModalGroup] = useState<LibraryAttributeGroup | null>(null);
  const lastAddedDesignOptIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (propUsage) setUsage(propUsage);
  }, [propUsage]);

  useEffect(() => {
    if (!propUsage) {
      productStudioApi.getLibraryUsage().then((res) => {
        if (res?.usage) setUsage(res.usage);
      }).catch(() => {});
    }
  }, [propUsage]);

  // Category Form State
  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [catForm, setCatForm] = useState({
    name_en: '',
    name_bn: '',
    slug: '',
    scope: 'all' as LibraryScope,
    description_en: '',
    description_bn: '',
    active: true
  });

  // Size Form State
  const [editingSizeId, setEditingSizeId] = useState<string | null>(null);
  const [sizeForm, setSizeForm] = useState({
    code: '',
    label_en: '',
    label_bn: '',
    group: 'adult' as 'adult' | 'kids' | 'numeric' | 'custom',
    chest: '',
    waist: '',
    length: '',
    shoulder: '',
    sleeve: '',
    active: true
  });

  // Color Form State
  const [editingColorId, setEditingColorId] = useState<string | null>(null);
  const [colorForm, setColorForm] = useState({
    name_en: '',
    name_bn: '',
    hex: '#1B2A4A',
    family: 'Blue',
    active: true
  });

  // Design Template Form State
  const [editingDesignId, setEditingDesignId] = useState<string | null>(null);
  const [designForm, setDesignForm] = useState<{
    name_en: string;
    name_bn: string;
    scope: 'all' | 'ready_made' | 'bespoke';
    type: string;
    required: boolean;
    options: ProductLibraryDesignOption[];
  }>({
    name_en: '',
    name_bn: '',
    scope: 'all',
    type: 'collar_style',
    required: false,
    options: []
  });
  const [uploadingOptionIdx, setUploadingOptionIdx] = useState<number | null>(null);
  const optionFileInputRef = useRef<HTMLInputElement>(null);
  const pendingUploadIdxRef = useRef<number | null>(null);

  const q = search.trim().toLowerCase();

  // Fabric Attribute Form State
  const [editingAttrId, setEditingAttrId] = useState<string | null>(null);
  const [attrForm, setAttrForm] = useState({
    name_en: '',
    name_bn: '',
    recommends_lining: false,
    active: true
  });

  // ---- CATEGORY HANDLERS ----
  const resetCatForm = () => {
    setEditingCatId(null);
    setCatForm({ name_en: '', name_bn: '', slug: '', scope: 'all', description_en: '', description_bn: '', active: true });
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catForm.name_en.trim()) {
      toast.error(t('Category name is required.', 'ক্যাটাগরির নাম দিন।'));
      return;
    }
    setSaving(true);
    try {
      const res = editingCatId
        ? await productStudioApi.updateCategory(editingCatId, { ...catForm, propagate: true })
        : await productStudioApi.createCategory(catForm);
      if (res.usage) setUsage(res.usage);
      onLibrariesUpdated(res.libraries, res.usage);
      toast.success(editingCatId ? t('Category updated.', 'ক্যাটাগরি আপডেট হয়েছে।') : t('Category added to library.', 'ক্যাটাগরি যোগ হয়েছে।'));
      resetCatForm();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to save category');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteCategory = async (id: string, useCount: number) => {
    setSaving(true);
    try {
      const res = await productStudioApi.deleteCategory(id, useCount > 0 ? reassignTarget : undefined);
      if (res.usage) setUsage(res.usage);
      onLibrariesUpdated(res.libraries, res.usage);
      toast.success(t('Category deleted.', 'ক্যাটাগরি মুছে ফেলা হয়েছে।'));
      setConfirmDeleteId(null);
      if (editingCatId === id) resetCatForm();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to delete category');
    } finally {
      setSaving(false);
    }
  };

  // ---- ATTRIBUTE HANDLERS (Patterns, Seasons, Opacity) ----
  const resetAttrForm = () => {
    setEditingAttrId(null);
    setAttrForm({ name_en: '', name_bn: '', recommends_lining: false, active: true });
  };

  const handleSaveAttribute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!attrForm.name_en.trim()) {
      toast.error(t('Option English name is required.', 'অপশনের ইংরেজি নাম দিন।'));
      return;
    }
    setSaving(true);
    try {
      const res = editingAttrId
        ? await productStudioApi.updateAttribute(editingAttrId, {
            name_en: attrForm.name_en.trim(),
            name_bn: attrForm.name_bn.trim() || attrForm.name_en.trim(),
            ...(fabricAttrGroup === 'fabric_opacity' ? { recommends_lining: attrForm.recommends_lining } : {}),
            active: attrForm.active,
            propagate: true
          })
        : await productStudioApi.createAttribute({
            group: fabricAttrGroup,
            name_en: attrForm.name_en.trim(),
            name_bn: attrForm.name_bn.trim() || attrForm.name_en.trim(),
            ...(fabricAttrGroup === 'fabric_opacity' ? { recommends_lining: attrForm.recommends_lining } : {}),
            active: attrForm.active
          });
      if (res.usage) setUsage(res.usage);
      onLibrariesUpdated(res.libraries, res.usage);
      toast.success(editingAttrId ? t('Option updated.', 'অপশন আপডেট হয়েছে।') : t('Option added.', 'অপশন যোগ হয়েছে।'));
      resetAttrForm();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to save option');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteAttribute = async (id: string, useCount: number) => {
    setSaving(true);
    try {
      const res = await productStudioApi.deleteAttribute(id, useCount > 0 ? reassignTarget : undefined);
      if (res.usage) setUsage(res.usage);
      onLibrariesUpdated(res.libraries, res.usage);
      toast.success(t('Option deleted.', 'অপশন মুছে ফেলা হয়েছে।'));
      setConfirmDeleteId(null);
      if (editingAttrId === id) resetAttrForm();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to delete option');
    } finally {
      setSaving(false);
    }
  };

  // ---- SIZE HANDLERS ----
  const resetSizeForm = () => {
    setEditingSizeId(null);
    setSizeForm({ code: '', label_en: '', label_bn: '', group: 'adult', chest: '', waist: '', length: '', shoulder: '', sleeve: '', active: true });
  };

  const handleSaveSize = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sizeForm.code.trim()) {
      toast.error(t('Size code is required (e.g., M, XL, 42).', 'সাইজ কোড দিন (যেমন: M, XL, 42)।'));
      return;
    }
    setSaving(true);
    try {
      const payload = {
        code: sizeForm.code.trim(),
        label_en: sizeForm.label_en.trim() || sizeForm.code.trim(),
        label_bn: sizeForm.label_bn.trim() || sizeForm.code.trim(),
        group: sizeForm.group,
        default_measurements: {
          ...(sizeForm.chest ? { chest: sizeForm.chest } : {}),
          ...(sizeForm.waist ? { waist: sizeForm.waist } : {}),
          ...(sizeForm.length ? { length: sizeForm.length } : {}),
          ...(sizeForm.shoulder ? { shoulder: sizeForm.shoulder } : {}),
          ...(sizeForm.sleeve ? { sleeve: sizeForm.sleeve } : {})
        },
        active: sizeForm.active
      };
      const res = editingSizeId
        ? await productStudioApi.updateSize(editingSizeId, payload)
        : await productStudioApi.createSize(payload);
      if (res.usage) setUsage(res.usage);
      onLibrariesUpdated(res.libraries, res.usage);
      toast.success(editingSizeId ? t('Size updated.', 'সাইজ আপডেট হয়েছে।') : t('Size added to library.', 'সাইজ যোগ হয়েছে।'));
      resetSizeForm();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to save size');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSize = async (id: string) => {
    setSaving(true);
    try {
      const res = await productStudioApi.deleteSize(id);
      if (res.usage) setUsage(res.usage);
      onLibrariesUpdated(res.libraries, res.usage);
      toast.success(t('Size removed.', 'সাইজ মুছে ফেলা হয়েছে।'));
      setConfirmDeleteId(null);
      if (editingSizeId === id) resetSizeForm();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to delete size');
    } finally {
      setSaving(false);
    }
  };

  // ---- COLOR HANDLERS ----
  const resetColorForm = () => {
    setEditingColorId(null);
    setColorForm({ name_en: '', name_bn: '', hex: '#1B2A4A', family: 'Blue', active: true });
  };

  const handleSaveColor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!colorForm.name_en.trim()) {
      toast.error(t('Color name is required.', 'রঙের নাম দিন।'));
      return;
    }
    setSaving(true);
    try {
      const res = editingColorId
        ? await productStudioApi.updateColor(editingColorId, colorForm)
        : await productStudioApi.createColor(colorForm);
      if (res.usage) setUsage(res.usage);
      onLibrariesUpdated(res.libraries, res.usage);
      toast.success(editingColorId ? t('Color updated.', 'রঙ আপডেট হয়েছে।') : t('Color swatch added.', 'রঙ যোগ হয়েছে।'));
      resetColorForm();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to save color');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteColor = async (id: string) => {
    setSaving(true);
    try {
      const res = await productStudioApi.deleteColor(id);
      if (res.usage) setUsage(res.usage);
      onLibrariesUpdated(res.libraries, res.usage);
      toast.success(t('Color removed.', 'রঙ মুছে ফেলা হয়েছে।'));
      setConfirmDeleteId(null);
      if (editingColorId === id) resetColorForm();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to delete color');
    } finally {
      setSaving(false);
    }
  };

  // ---- DESIGN TEMPLATE HANDLERS ----
  const resetDesignForm = () => {
    setEditingDesignId(null);
    setDesignForm({
      name_en: '',
      name_bn: '',
      scope: 'all',
      type: 'collar_style',
      required: false,
      options: []
    });
  };

  const addEmptyDesignOption = () => {
    const newId = `opt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
    lastAddedDesignOptIdRef.current = newId;
    setDesignForm((prev) => ({
      ...prev,
      options: [
        ...prev.options,
        {
          id: newId,
          label_en: '',
          label_bn: '',
          price_adjustment: 0,
          image_url: '',
          is_default: prev.options.length === 0,
          active: true
        }
      ]
    }));
  };

  const handleOptionPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const idx = pendingUploadIdxRef.current;
    if (!file || idx === null) return;
    setUploadingOptionIdx(idx);
    try {
      const uploaded = await uploadApi.uploadImage(file);
      const url = uploaded?.url || '';
      if (url) {
        setDesignForm((prev) => ({
          ...prev,
          options: prev.options.map((opt, i) => (i === idx ? { ...opt, image_url: url } : opt))
        }));
        toast.success(t('Option photo uploaded.', 'অপশনের ছবি আপলোড হয়েছে।'));
      }
    } catch (err: any) {
      toast.error(err?.message || 'Image upload failed');
    } finally {
      setUploadingOptionIdx(null);
      pendingUploadIdxRef.current = null;
      if (optionFileInputRef.current) optionFileInputRef.current.value = '';
    }
  };

  const handleSaveDesign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!designForm.name_en.trim()) {
      toast.error(t('Design group name is required.', 'ডিজাইন গ্রুপের নাম দিন।'));
      return;
    }
    if (designForm.options.length === 0) {
      toast.error(t('Add at least one design option.', 'অন্তত একটি ডিজাইন অপশন যোগ করুন।'));
      return;
    }
    if (designForm.options.some((o) => !o.label_en.trim())) {
      toast.error(t('Please enter a name for every design option (or remove blank rows).', 'প্রতিটি ডিজাইন অপশনের নাম দিন অথবা খালি সারি মুছে ফেলুন।'));
      return;
    }
    const validOptions = designForm.options.map((o) => ({
      ...o,
      label_en: o.label_en.trim(),
      label_bn: o.label_bn.trim() || o.label_en.trim(),
      price_adjustment: Math.max(0, Number(o.price_adjustment) || 0)
    }));
    setSaving(true);
    try {
      const payload = { ...designForm, options: validOptions };
      const res = editingDesignId
        ? await productStudioApi.updateDesignTemplate(editingDesignId, payload)
        : await productStudioApi.createDesignTemplate(payload);
      if (res.usage) setUsage(res.usage);
      onLibrariesUpdated(res.libraries, res.usage);
      toast.success(editingDesignId ? t('Design template updated.', 'ডিজাইন টেমপ্লেট আপডেট হয়েছে।') : t('Design template created.', 'ডিজাইন টেমপ্লেট তৈরি হয়েছে।'));
      resetDesignForm();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to save design template');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteDesign = async (id: string) => {
    setSaving(true);
    try {
      const res = await productStudioApi.deleteDesignTemplate(id);
      if (res.usage) setUsage(res.usage);
      onLibrariesUpdated(res.libraries, res.usage);
      toast.success(t('Design template removed.', 'ডিজাইন টেমপ্লেট মুছে ফেলা হয়েছে।'));
      setConfirmDeleteId(null);
      if (editingDesignId === id) resetDesignForm();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to delete design template');
    } finally {
      setSaving(false);
    }
  };

  const colorFamilies = useMemo(
    () => (libraries.attributes || []).filter((a) => a.group === 'color_family'),
    [libraries.attributes]
  );

  const designTypes = useMemo(
    () => (libraries.attributes || []).filter((a) => a.group === 'design_type'),
    [libraries.attributes]
  );

  const fabricAttrCount = useMemo(
    () =>
      (libraries.attributes || []).filter(
        (a) => a.group === 'fabric_pattern' || a.group === 'fabric_season' || a.group === 'fabric_opacity'
      ).length,
    [libraries.attributes]
  );

  const filteredFabricAttributes = useMemo(
    () =>
      (libraries.attributes || []).filter(
        (a) =>
          a.group === fabricAttrGroup &&
          (!q || a.name_en.toLowerCase().includes(q) || a.name_bn.toLowerCase().includes(q) || a.key.toLowerCase().includes(q))
      ),
    [libraries.attributes, fabricAttrGroup, q]
  );

  const filteredCategories = (libraries.categories || []).filter(
    (c) => !q || c.name_en.toLowerCase().includes(q) || c.name_bn.toLowerCase().includes(q) || c.slug.toLowerCase().includes(q)
  );
  const filteredSizes = (libraries.sizes || []).filter(
    (s) => !q || s.code.toLowerCase().includes(q) || s.label_en.toLowerCase().includes(q) || s.group.toLowerCase().includes(q)
  );
  const filteredColors = (libraries.colors || []).filter(
    (c) => !q || c.name_en.toLowerCase().includes(q) || c.name_bn.toLowerCase().includes(q) || c.hex.toLowerCase().includes(q) || c.family.toLowerCase().includes(q)
  );
  const filteredDesigns = (libraries.design_templates || []).filter(
    (d) =>
      !q ||
      d.name_en.toLowerCase().includes(q) ||
      d.name_bn.toLowerCase().includes(q) ||
      d.type.toLowerCase().includes(q) ||
      (d.options || []).some((o) => o.label_en.toLowerCase().includes(q))
  );

  const canWrite = Boolean((editingCatId || editingSizeId || editingColorId || editingDesignId || editingAttrId) ? canEdit : canCreate);

  return (
    <div className="space-y-6">
      <input
        ref={optionFileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleOptionPhotoUpload}
      />

      {/* Library Sub-Navigation + Search */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-4 border-b border-[#C5CBD4]">
        <div className="inline-flex items-center gap-1 p-1 bg-[#EFECE6] rounded-xl border border-[#C5CBD4] overflow-x-auto max-w-full">
          {(
            [
              { id: 'categories', icon: Layers, labelEn: 'Categories', labelBn: 'ক্যাটাগরি', count: libraries.categories?.length || 0 },
              { id: 'fabric_attributes', icon: Sparkles, labelEn: 'Fabric Attributes', labelBn: 'কাপড়ের বৈশিষ্ট্য', count: fabricAttrCount },
              { id: 'sizes', icon: Ruler, labelEn: 'Sizes & Charts', labelBn: 'সাইজ ও চার্ট', count: libraries.sizes?.length || 0 },
              { id: 'colors', icon: Palette, labelEn: 'Colors & Swatches', labelBn: 'রঙ ও সোয়াচ', count: libraries.colors?.length || 0 },
              { id: 'designs', icon: SlidersHorizontal, labelEn: 'Design Templates', labelBn: 'ডিজাইন টেমপ্লেট', count: libraries.design_templates?.length || 0 }
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = subTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setSubTab(item.id);
                  setSearch('');
                  setConfirmDeleteId(null);
                  resetAttrForm();
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#FCFBF8] text-[#0F172A] shadow-xs'
                    : 'text-[#334155] hover:text-[#0F172A]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t(item.labelEn, item.labelBn)}</span>
                <span className="text-[11px] font-mono tabular-nums text-[#64748B]">{item.count}</span>
              </button>
            );
          })}
        </div>

        <div className="relative w-full md:w-64">
          <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('Filter library items...', 'লাইব্রেরি খুঁজুন...')}
            className="w-full pl-8 pr-3 py-1.5 bg-[#FCFBF8] border border-[#C5CBD4] rounded-xl text-xs text-[#0F172A] placeholder:text-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#1E293B]/20"
          />
        </div>
      </div>

      {/* ==========================================
          1. CATEGORIES LIBRARY
         ========================================== */}
      {subTab === 'categories' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Form */}
          <form onSubmit={handleSaveCategory} className="lg:col-span-4 bg-[#FCFBF8] rounded-xl border border-[#C5CBD4] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#0F172A]">
                {editingCatId ? t('Edit Category', 'ক্যাটাগরি এডিট') : t('New Category', 'নতুন ক্যাটাগরি')}
              </h3>
              {editingCatId && (
                <button type="button" onClick={resetCatForm} className="text-xs text-[#475569] hover:text-[#0F172A] cursor-pointer">
                  {t('Cancel', 'বাতিল')}
                </button>
              )}
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-[#0F172A] mb-1">{t('English Name *', 'ইংরেজি নাম *')}</label>
                <input
                  type="text"
                  required
                  value={catForm.name_en}
                  onChange={(e) => setCatForm((p) => ({ ...p, name_en: e.target.value }))}
                  placeholder="e.g., Festive Panjabi"
                  className="w-full px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-lg text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#1E293B]/20"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#0F172A] mb-1">{t('Bengali Name', 'বাংলা নাম')}</label>
                <input
                  type="text"
                  value={catForm.name_bn}
                  onChange={(e) => setCatForm((p) => ({ ...p, name_bn: e.target.value }))}
                  placeholder="যেমন: উৎসবের পাঞ্জাবি"
                  className="w-full px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-lg text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#1E293B]/20"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-semibold text-[#0F172A] mb-1">{t('Applies To', 'প্রযোজ্য ক্ষেত্র')}</label>
                  <select
                    value={catForm.scope}
                    onChange={(e) => setCatForm((p) => ({ ...p, scope: e.target.value as LibraryScope }))}
                    className="w-full px-2.5 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-lg text-[#0F172A] focus:outline-none"
                  >
                    <option value="all">{t('All Products', 'সব প্রোডাক্ট')}</option>
                    <option value="ready_made">{t('Ready-Made', 'রেডিমেড')}</option>
                    <option value="accessories">{t('Accessories', 'অ্যাক্সেসরিজ')}</option>
                    <option value="bespoke">{t('Bespoke Garments', 'কাস্টম পোশাক')}</option>
                    <option value="fabric">{t('Fabrics', 'কাপড়')}</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-[#0F172A] mb-1">{t('URL Slug', 'স্লাগ')}</label>
                  <input
                    type="text"
                    value={catForm.slug}
                    onChange={(e) => setCatForm((p) => ({ ...p, slug: e.target.value }))}
                    placeholder="auto-generated"
                    className="w-full px-2.5 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-lg font-mono text-[11px] text-[#0F172A] focus:outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-[#0F172A] mb-1">{t('Short Description (EN)', 'সংক্ষিপ্ত বিবরণ (ইংরেজি)')}</label>
                <textarea
                  rows={2}
                  value={catForm.description_en}
                  onChange={(e) => setCatForm((p) => ({ ...p, description_en: e.target.value }))}
                  placeholder="Optional storefront description..."
                  className="w-full px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-lg text-[#0F172A] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#0F172A] mb-1">{t('Bengali Description (BN)', 'বাংলা বিবরণ')}</label>
                <textarea
                  rows={2}
                  value={catForm.description_bn}
                  onChange={(e) => setCatForm((p) => ({ ...p, description_bn: e.target.value }))}
                  placeholder="ঐচ্ছিক বাংলা বিবরণ..."
                  className="w-full px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-lg text-[#0F172A] focus:outline-none"
                />
              </div>
              <label className="flex items-center gap-2 cursor-pointer select-none pt-1">
                <input
                  type="checkbox"
                  checked={catForm.active}
                  onChange={(e) => setCatForm((p) => ({ ...p, active: e.target.checked }))}
                  className="rounded border-[#94A3B8] text-[#0F172A] focus:ring-[#1E293B]/25"
                />
                <span className="font-medium text-[#0F172A]">{t('Active in storefront & studio', 'স্টোরফ্রন্ট ও স্টুডিওতে সচল')}</span>
              </label>
            </div>

            <button
              type="submit"
              disabled={saving || !canWrite}
              className="w-full py-2 px-4 bg-[#1E293B] hover:bg-[#0F172A] disabled:opacity-50 text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
              <span>{editingCatId ? t('Update Category', 'ক্যাটাগরি আপডেট') : t('Save Category', 'ক্যাটাগরি যোগ করুন')}</span>
            </button>
          </form>

          {/* Right: Table */}
          <div className="lg:col-span-8 bg-[#FCFBF8] rounded-xl border border-[#C5CBD4] overflow-hidden">
            {filteredCategories.length === 0 ? (
              <div className="p-10 text-center text-xs text-[#475569]">
                <Tag className="w-6 h-6 mx-auto mb-2 opacity-40" />
                <p>{t('No categories match your search.', 'কোনো ক্যাটাগরি পাওয়া যায়নি।')}</p>
              </div>
            ) : (
              <div className="divide-y divide-[#DCE0E6]">
                {filteredCategories.map((cat) => {
                  const catUseCount = usage?.categories?.[cat.id] || 0;
                  const sameScopeAlternatives = (libraries.categories || []).filter(
                    (other) => other.id !== cat.id && (other.scope === cat.scope || cat.scope === 'all' || other.scope === 'all')
                  );
                  return (
                    <div key={cat.id} className="px-4 py-3 space-y-2 hover:bg-[#F6F4EF] transition-colors">
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-semibold text-[#0F172A] truncate">{cat.name_en}</span>
                            {cat.name_bn && cat.name_bn !== cat.name_en && (
                              <span className="text-xs text-[#475569] truncate">· {cat.name_bn}</span>
                            )}
                          </div>
                          <div className="flex items-center gap-2 text-[11px] text-[#475569] mt-0.5 tabular-nums flex-wrap">
                            <span className="font-mono">/{cat.slug}</span>
                            <span aria-hidden="true">·</span>
                            <span>{t(SCOPE_LABELS[cat.scope]?.en || cat.scope, SCOPE_LABELS[cat.scope]?.bn || cat.scope)}</span>
                            <span aria-hidden="true">·</span>
                            <span>{catUseCount > 0 ? t(`Used by ${catUseCount}`, `${catUseCount}টি ব্যবহৃত`) : t('Unused', 'অব্যবহৃত')}</span>
                            <span aria-hidden="true">·</span>
                            <span className={cat.active !== false ? 'text-emerald-700 font-medium' : 'text-amber-700 font-medium'}>
                              {cat.active !== false ? t('Active', 'সচল') : t('Hidden', 'লুকানো')}
                            </span>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmDeleteId(null);
                                setEditingCatId(cat.id);
                                setCatForm({
                                  name_en: cat.name_en,
                                  name_bn: cat.name_bn || '',
                                  slug: cat.slug,
                                  scope: cat.scope,
                                  description_en: cat.description_en || '',
                                  description_bn: cat.description_bn || '',
                                  active: cat.active !== false
                                });
                              }}
                              className="p-1.5 text-[#334155] hover:text-[#0F172A] hover:bg-[#EFECE6] rounded-lg cursor-pointer"
                              title={t('Edit', 'এডিট')}
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => {
                                if (confirmDeleteId === cat.id) {
                                  setConfirmDeleteId(null);
                                } else {
                                  setConfirmDeleteId(cat.id);
                                  setReassignTarget(sameScopeAlternatives[0]?.id || '__keep__');
                                }
                              }}
                              className="p-1.5 text-rose-600/70 hover:text-rose-700 hover:bg-rose-50 rounded-lg cursor-pointer"
                              title={t('Delete', 'মুছুন')}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      {confirmDeleteId === cat.id && (
                        <div className="p-2.5 rounded-lg bg-rose-50/70 border border-rose-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                          <div className="flex-1 min-w-0 space-y-1.5">
                            <p className="font-medium text-rose-900">
                              {catUseCount > 0
                                ? t(`Assigned to ${catUseCount} item(s). Choose replacement:`, `${catUseCount}টি আইটেমে ব্যবহৃত। বিকল্প দিন:`)
                                : t('Delete this unused category?', 'অব্যবহৃত ক্যাটাগরি মুছবেন?')}
                            </p>
                            {catUseCount > 0 && (
                              <select
                                value={reassignTarget}
                                onChange={(e) => setReassignTarget(e.target.value)}
                                className="w-full px-2 py-1 bg-[#FCFBF8] border border-rose-300 rounded text-xs text-[#0F172A]"
                              >
                                {sameScopeAlternatives.map((alt) => (
                                  <option key={alt.id} value={alt.id}>
                                    {t('Reassign to:', 'স্থানান্তর:')} {alt.name_en} ({alt.name_bn})
                                  </option>
                                ))}
                                <option value="__keep__">{t('Delete option only (keep text on items)', 'শুধু তালিকা থেকে মুছুন')}</option>
                              </select>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleDeleteCategory(cat.id, catUseCount)}
                              className="px-2.5 py-1 bg-rose-600 text-white rounded text-[11px] font-semibold cursor-pointer"
                            >
                              {t('Confirm Delete', 'নিশ্চিত মুছুন')}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2.5 py-1 bg-[#FCFBF8] border border-[#C5CBD4] text-[#0F172A] rounded text-[11px] cursor-pointer"
                            >
                              {t('Cancel', 'বাতিল')}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==========================================
          2. SIZES & DEFAULT CHARTS LIBRARY
         ========================================== */}
      {subTab === 'sizes' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form onSubmit={handleSaveSize} className="lg:col-span-4 bg-[#FCFBF8] rounded-xl border border-[#C5CBD4] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#0F172A]">
                {editingSizeId ? t('Edit Size', 'সাইজ এডিট') : t('New Size Preset', 'নতুন সাইজ')}
              </h3>
              {editingSizeId && (
                <button type="button" onClick={resetSizeForm} className="text-xs text-[#475569] hover:text-[#0F172A] cursor-pointer">
                  {t('Cancel', 'বাতিল')}
                </button>
              )}
            </div>

            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-semibold text-[#0F172A] mb-1">{t('Size Code *', 'সাইজ কোড *')}</label>
                  <input
                    type="text"
                    required
                    value={sizeForm.code}
                    onChange={(e) => setSizeForm((p) => ({ ...p, code: e.target.value }))}
                    placeholder="e.g., 3XL or 48"
                    className="w-full px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-lg font-mono text-[#0F172A] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#0F172A] mb-1">{t('Group', 'গ্রুপ')}</label>
                  <select
                    value={sizeForm.group}
                    onChange={(e) => setSizeForm((p) => ({ ...p, group: e.target.value as any }))}
                    className="w-full px-2.5 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-lg text-[#0F172A] focus:outline-none"
                  >
                    <option value="adult">{t('Adult (XS–XXL)', 'অ্যাডাল্ট')}</option>
                    <option value="numeric">{t('Numeric (38–48)', 'সংখ্যাগত')}</option>
                    <option value="kids">{t('Kids Ages', 'শিশুদের')}</option>
                    <option value="custom">{t('Custom / Free', 'কাস্টম')}</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-semibold text-[#0F172A] mb-1">{t('English Label', 'ইংরেজি লেবেল')}</label>
                  <input
                    type="text"
                    value={sizeForm.label_en}
                    onChange={(e) => setSizeForm((p) => ({ ...p, label_en: e.target.value }))}
                    placeholder="e.g., Triple XL (3XL)"
                    className="w-full px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-lg text-[#0F172A] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#0F172A] mb-1">{t('Bengali Label', 'বাংলা লেবেল')}</label>
                  <input
                    type="text"
                    value={sizeForm.label_bn}
                    onChange={(e) => setSizeForm((p) => ({ ...p, label_bn: e.target.value }))}
                    placeholder="যেমন: ৩এক্সএল"
                    className="w-full px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-lg text-[#0F172A] focus:outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-[#0F172A] mb-1">{t('Default Measurements (Optional)', 'ডিফল্ট মাপ (ঐচ্ছিক)')}</label>
                <div className="grid grid-cols-2 gap-2">
                  <input type="text" value={sizeForm.chest} onChange={(e) => setSizeForm((p) => ({ ...p, chest: e.target.value }))} placeholder='Chest (40")' className="px-2.5 py-1.5 bg-[#F6F4EF] border border-[#C5CBD4] rounded-lg font-mono text-[11px]" />
                  <input type="text" value={sizeForm.waist} onChange={(e) => setSizeForm((p) => ({ ...p, waist: e.target.value }))} placeholder='Waist (34")' className="px-2.5 py-1.5 bg-[#F6F4EF] border border-[#C5CBD4] rounded-lg font-mono text-[11px]" />
                  <input type="text" value={sizeForm.length} onChange={(e) => setSizeForm((p) => ({ ...p, length: e.target.value }))} placeholder='Length (42")' className="px-2.5 py-1.5 bg-[#F6F4EF] border border-[#C5CBD4] rounded-lg font-mono text-[11px]" />
                  <input type="text" value={sizeForm.shoulder} onChange={(e) => setSizeForm((p) => ({ ...p, shoulder: e.target.value }))} placeholder='Shoulder (18")' className="px-2.5 py-1.5 bg-[#F6F4EF] border border-[#C5CBD4] rounded-lg font-mono text-[11px]" />
                  <input type="text" value={sizeForm.sleeve} onChange={(e) => setSizeForm((p) => ({ ...p, sleeve: e.target.value }))} placeholder='Sleeve (24.5")' className="px-2.5 py-1.5 bg-[#F6F4EF] border border-[#C5CBD4] rounded-lg font-mono text-[11px] col-span-2" />
                </div>
              </div>
              <label className="flex items-center gap-2 cursor-pointer select-none pt-1">
                <input
                  type="checkbox"
                  checked={sizeForm.active}
                  onChange={(e) => setSizeForm((p) => ({ ...p, active: e.target.checked }))}
                  className="rounded border-[#94A3B8] text-[#0F172A] focus:ring-[#1E293B]/25"
                />
                <span className="font-medium text-[#0F172A]">{t('Active in matrix & size pickers', 'সাইজ ও ম্যাট্রিক্স পিকারে সচল')}</span>
              </label>
            </div>

            <button
              type="submit"
              disabled={saving || !canWrite}
              className="w-full py-2 px-4 bg-[#1E293B] hover:bg-[#0F172A] disabled:opacity-50 text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
              <span>{editingSizeId ? t('Update Size', 'সাইজ আপডেট') : t('Save Size', 'সাইজ যোগ করুন')}</span>
            </button>
          </form>

          <div className="lg:col-span-8 bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] overflow-hidden">
            {/* Mobile Size Cards */}
            <div className="md:hidden divide-y divide-[#DCE0E6]">
              {filteredSizes.map((sz) => {
                const m = sz.default_measurements || {};
                const summary = [
                  m.chest ? `${t('Chest', 'বুক')} ${m.chest}` : '',
                  m.waist ? `${t('Waist', 'কোমর')} ${m.waist}` : '',
                  m.length ? `${t('Len', 'লম্বা')} ${m.length}` : '',
                  m.shoulder ? `${t('Shld', 'কাঁধ')} ${m.shoulder}` : ''
                ].filter(Boolean).join(' · ');

                return (
                  <div key={sz.id} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono font-bold text-sm text-[#0F172A] tabular-nums">{sz.code}</span>
                          <span className="text-xs text-[#475569]">{t(sz.label_en, sz.label_bn || sz.label_en)}</span>
                          <span className="text-xs text-[#64748B] capitalize">· {sz.group}</span>
                          {sz.active === false && (
                            <span className="text-[11px] font-semibold text-amber-700">· {t('Hidden', 'লুকানো')}</span>
                          )}
                        </div>
                        <div className="font-mono text-[11px] tabular-nums text-[#475569] mt-1">
                          {summary || '—'}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingSizeId(sz.id);
                              setSizeForm({
                                code: sz.code,
                                label_en: sz.label_en,
                                label_bn: sz.label_bn || '',
                                group: sz.group,
                                chest: m.chest || '',
                                waist: m.waist || '',
                                length: m.length || '',
                                shoulder: m.shoulder || '',
                                sleeve: m.sleeve || '',
                                active: sz.active !== false
                              });
                            }}
                            aria-label={t('Edit size', 'সাইজ এডিট')}
                            className="min-w-[40px] min-h-[40px] flex items-center justify-center text-[#334155] hover:text-[#0F172A] bg-[#F6F4EF] hover:bg-[#EFECE6] border border-[#C5CBD4] rounded-xl cursor-pointer"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {canDelete && (
                          confirmDeleteId === sz.id ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleDeleteSize(sz.id)}
                                className="min-h-[40px] px-3 bg-rose-600 text-white rounded-xl text-xs font-semibold cursor-pointer"
                              >
                                {t('Yes', 'হ্যাঁ')}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="min-h-[40px] px-3 bg-[#FCFBF8] border border-[#C5CBD4] text-[#0F172A] rounded-xl text-xs cursor-pointer"
                              >
                                {t('No', 'না')}
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(sz.id)}
                              aria-label={t('Delete size', 'সাইজ মুছুন')}
                              className="min-w-[40px] min-h-[40px] flex items-center justify-center text-rose-600 bg-rose-50 border border-rose-200 hover:bg-rose-100 rounded-xl cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Size Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#DCE0E6] bg-[#F6F4EF] text-[11px] font-semibold text-[#475569]">
                    <th className="py-2.5 px-4">{t('Size', 'সাইজ')}</th>
                    <th className="py-2.5 px-3">{t('Group', 'গ্রুপ')}</th>
                    <th className="py-2.5 px-3">{t('Default Chart', 'ডিফল্ট চার্ট')}</th>
                    <th className="py-2.5 px-4 text-right">{t('Actions', 'অ্যাকশন')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE0E6]">
                  {filteredSizes.map((sz) => {
                    const m = sz.default_measurements || {};
                    const summary = [
                      m.chest ? `${t('Chest', 'বুক')} ${m.chest}` : '',
                      m.waist ? `${t('Waist', 'কোমর')} ${m.waist}` : '',
                      m.length ? `${t('Len', 'লম্বা')} ${m.length}` : '',
                      m.shoulder ? `${t('Shld', 'কাঁধ')} ${m.shoulder}` : ''
                    ].filter(Boolean).join(' · ');

                    return (
                      <tr key={sz.id} className="hover:bg-[#F6F4EF] transition-colors">
                        <td className="py-2.5 px-4">
                          <span className="font-mono font-bold text-[#0F172A] tabular-nums">{sz.code}</span>
                          <span className="text-[#475569] ml-2">{t(sz.label_en, sz.label_bn || sz.label_en)}</span>
                          {sz.active === false && (
                            <span className="ml-2 text-[11px] font-medium text-amber-700">{t('Hidden', 'লুকানো')}</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 capitalize text-[#475569]">{sz.group}</td>
                        <td className="py-2.5 px-3 font-mono text-[11px] tabular-nums text-[#475569]">
                          {summary || '—'}
                        </td>
                        <td className="py-2.5 px-4 text-right">
                          <div className="inline-flex items-center gap-1">
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingSizeId(sz.id);
                                  setSizeForm({
                                    code: sz.code,
                                    label_en: sz.label_en,
                                    label_bn: sz.label_bn || '',
                                    group: sz.group,
                                    chest: m.chest || '',
                                    waist: m.waist || '',
                                    length: m.length || '',
                                    shoulder: m.shoulder || '',
                                    sleeve: m.sleeve || '',
                                    active: sz.active !== false
                                  });
                                }}
                                className="p-2 text-[#475569] hover:text-[#0F172A] hover:bg-[#EFECE6] rounded-lg cursor-pointer"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {canDelete && (
                              confirmDeleteId === sz.id ? (
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteSize(sz.id)}
                                    className="px-2.5 py-1 bg-rose-600 text-white rounded-lg text-[11px] font-semibold cursor-pointer"
                                  >
                                    {t('Confirm', 'হ্যাঁ')}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(null)}
                                    className="px-2.5 py-1 bg-[#FCFBF8] border border-[#C5CBD4] text-[#0F172A] rounded-lg text-[11px] cursor-pointer"
                                  >
                                    {t('Cancel', 'বাতিল')}
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(sz.id)}
                                  className="p-2 text-rose-600/80 hover:text-rose-700 hover:bg-rose-50 rounded-lg cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ==========================================
          3. COLORS & SWATCHES LIBRARY
         ========================================== */}
      {subTab === 'colors' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form onSubmit={handleSaveColor} className="lg:col-span-4 bg-[#FCFBF8] rounded-xl border border-[#C5CBD4] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#0F172A]">
                {editingColorId ? t('Edit Color Swatch', 'রঙ এডিট') : t('New Color Swatch', 'নতুন রঙ')}
              </h3>
              {editingColorId && (
                <button type="button" onClick={resetColorForm} className="text-xs text-[#475569] hover:text-[#0F172A] cursor-pointer">
                  {t('Cancel', 'বাতিল')}
                </button>
              )}
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-[#0F172A] mb-1">{t('English Color Name *', 'রঙের নাম (ইংরেজি) *')}</label>
                <input
                  type="text"
                  required
                  value={colorForm.name_en}
                  onChange={(e) => setColorForm((p) => ({ ...p, name_en: e.target.value }))}
                  placeholder="e.g., Royal Emerald"
                  className="w-full px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-lg text-[#0F172A] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#0F172A] mb-1">{t('Bengali Name', 'বাংলা নাম')}</label>
                <input
                  type="text"
                  value={colorForm.name_bn}
                  onChange={(e) => setColorForm((p) => ({ ...p, name_bn: e.target.value }))}
                  placeholder="যেমন: পান্না সবুজ"
                  className="w-full px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-lg text-[#0F172A] focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-semibold text-[#0F172A] mb-1">{t('Swatch Color', 'রঙ নির্বাচন')}</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={colorForm.hex}
                      onChange={(e) => setColorForm((p) => ({ ...p, hex: e.target.value.toUpperCase() }))}
                      className="w-9 h-9 rounded-lg border border-[#C5CBD4] cursor-pointer p-0.5 bg-[#FCFBF8] shrink-0"
                    />
                    <input
                      type="text"
                      value={colorForm.hex}
                      onChange={(e) => setColorForm((p) => ({ ...p, hex: e.target.value.toUpperCase() }))}
                      className="w-full px-2.5 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-lg font-mono text-[11px] uppercase"
                    />
                  </div>
                </div>
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="block font-semibold text-[#0F172A]">{t('Color Family', 'রঙের ধরন')}</label>
                    {(canCreate || canEdit || canDelete) && (
                      <button
                        type="button"
                        onClick={() => setManageModalGroup('color_family')}
                        className="text-[11px] font-semibold text-[#1E293B] hover:text-[#1E293B] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Settings2 className="w-3 h-3" />
                        {t('Manage', 'ম্যানেজ')}
                      </button>
                    )}
                  </div>
                  <select
                    value={colorForm.family}
                    onChange={(e) => setColorForm((p) => ({ ...p, family: e.target.value }))}
                    className="w-full px-2.5 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-lg text-[#0F172A] focus:outline-none"
                  >
                    {!colorFamilies.some((cf) => cf.key === colorForm.family) && colorForm.family && (
                      <option value={colorForm.family}>{colorForm.family}</option>
                    )}
                    {colorFamilies.map((cf) => (
                      <option key={cf.id} value={cf.key}>
                        {t(cf.name_en, cf.name_bn)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <label className="flex items-center gap-2 cursor-pointer select-none pt-1">
                <input
                  type="checkbox"
                  checked={colorForm.active}
                  onChange={(e) => setColorForm((p) => ({ ...p, active: e.target.checked }))}
                  className="rounded border-[#94A3B8] text-[#0F172A] focus:ring-[#1E293B]/25"
                />
                <span className="font-medium text-[#0F172A]">{t('Active in color pickers', 'কালার পিকারে সচল')}</span>
              </label>
            </div>

            <button
              type="submit"
              disabled={saving || !canWrite}
              className="w-full py-2 px-4 bg-[#1E293B] hover:bg-[#0F172A] disabled:opacity-50 text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
              <span>{editingColorId ? t('Update Color', 'রঙ আপডেট') : t('Save Color', 'রঙ যোগ করুন')}</span>
            </button>
          </form>

          <div className="lg:col-span-8 bg-[#FCFBF8] rounded-xl border border-[#C5CBD4] p-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {filteredColors.map((clr) => (
                <div
                  key={clr.id}
                  className="px-3.5 py-2.5 rounded-lg border border-[#DCE0E6] flex items-center justify-between gap-3 hover:bg-[#F6F4EF] transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className="w-7 h-7 rounded-md border border-black/15 shrink-0"
                      style={{ backgroundColor: clr.hex }}
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#0F172A] truncate">{clr.name_en}</p>
                      <p className="text-[11px] text-[#475569] font-mono truncate">
                        {clr.hex} · {clr.family}
                        {clr.active === false && (
                          <span className="ml-1.5 font-sans text-amber-700 font-medium">· {t('Hidden', 'লুকানো')}</span>
                        )}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingColorId(clr.id);
                          setColorForm({
                            name_en: clr.name_en,
                            name_bn: clr.name_bn || '',
                            hex: clr.hex,
                            family: clr.family || 'Custom',
                            active: clr.active !== false
                          });
                        }}
                        className="p-1.5 text-[#334155] hover:text-[#0F172A] hover:bg-[#EFECE6] rounded-lg cursor-pointer"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {canDelete && (
                      confirmDeleteId === clr.id ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleDeleteColor(clr.id)}
                            className="px-2 py-1 bg-rose-600 text-white rounded text-[11px] font-semibold cursor-pointer"
                          >
                            {t('Delete', 'হ্যাঁ')}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2 py-1 bg-[#FCFBF8] border border-[#C5CBD4] text-[#0F172A] rounded text-[11px] cursor-pointer"
                          >
                            {t('Cancel', 'বাতিল')}
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(clr.id)}
                          className="p-1.5 text-rose-600/70 hover:text-rose-700 hover:bg-rose-50 rounded-lg cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ==========================================
          4. DESIGN & CUSTOMIZATION TEMPLATES LIBRARY
         ========================================== */}
      {subTab === 'designs' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form onSubmit={handleSaveDesign} className="lg:col-span-5 bg-[#FCFBF8] rounded-xl border border-[#C5CBD4] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#0F172A]">
                {editingDesignId ? t('Edit Design Template', 'ডিজাইন টেমপ্লেট এডিট') : t('New Design Template', 'নতুন ডিজাইন টেমপ্লেট')}
              </h3>
              {editingDesignId && (
                <button type="button" onClick={resetDesignForm} className="text-xs text-[#475569] hover:text-[#0F172A] cursor-pointer">
                  {t('Cancel', 'বাতিল')}
                </button>
              )}
            </div>

            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-semibold text-[#0F172A] mb-1">{t('Group Name (EN) *', 'গ্রুপ নাম (ইংরেজি) *')}</label>
                  <input
                    type="text"
                    required
                    value={designForm.name_en}
                    onChange={(e) => setDesignForm((p) => ({ ...p, name_en: e.target.value }))}
                    placeholder="e.g., Collar Style"
                    className="w-full px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-lg text-[#0F172A] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#0F172A] mb-1">{t('Group Name (BN)', 'বাংলা নাম')}</label>
                  <input
                    type="text"
                    value={designForm.name_bn}
                    onChange={(e) => setDesignForm((p) => ({ ...p, name_bn: e.target.value }))}
                    placeholder="যেমন: কলার ডিজাইন"
                    className="w-full px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-lg text-[#0F172A] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="block font-semibold text-[#0F172A]">{t('Design Category', 'ডিজাইনের ধরন')}</label>
                    {(canCreate || canEdit || canDelete) && (
                      <button
                        type="button"
                        onClick={() => setManageModalGroup('design_type')}
                        className="text-[11px] font-semibold text-[#1E293B] hover:text-[#1E293B] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Settings2 className="w-3 h-3" />
                        {t('Manage', 'ম্যানেজ')}
                      </button>
                    )}
                  </div>
                  <select
                    value={designForm.type}
                    onChange={(e) => setDesignForm((p) => ({ ...p, type: e.target.value }))}
                    className="w-full px-2.5 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-lg text-[#0F172A] focus:outline-none"
                  >
                    {!designTypes.some((dt) => dt.key === designForm.type) && designForm.type && (
                      <option value={designForm.type}>{designForm.type}</option>
                    )}
                    {designTypes.map((dt) => (
                      <option key={dt.id} value={dt.key}>{t(dt.name_en, dt.name_bn)}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-[#0F172A] mb-1">{t('Applies To', 'প্রযোজ্য')}</label>
                  <select
                    value={designForm.scope}
                    onChange={(e) => setDesignForm((p) => ({ ...p, scope: e.target.value as any }))}
                    className="w-full px-2.5 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-lg text-[#0F172A] focus:outline-none"
                  >
                    <option value="all">{t('Ready-Made & Bespoke', 'রেডিমেড ও কাস্টম উভয়ই')}</option>
                    <option value="ready_made">{t('Ready-Made Only', 'শুধু রেডিমেড')}</option>
                    <option value="bespoke">{t('Bespoke Only', 'শুধু কাস্টম টেইলারিং')}</option>
                  </select>
                </div>
              </div>

              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={designForm.required}
                  onChange={(e) => setDesignForm((p) => ({ ...p, required: e.target.checked }))}
                  className="rounded border-[#94A3B8] text-[#0F172A]"
                />
                <span className="font-medium text-[#0F172A]">{t('Required selection for customers', 'গ্রাহকের জন্য বাধ্যতামূলক নির্বাচন')}</span>
              </label>

              {/* Nested Options Builder */}
              <div className="pt-2 border-t border-[#DCE0E6] space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[#0F172A]">
                    {t('Design Options', 'ডিজাইন অপশনসমূহ')} ({designForm.options.length})
                  </span>
                  <button
                    type="button"
                    onClick={addEmptyDesignOption}
                    className="px-2.5 py-1 bg-[#EFECE6] hover:bg-[#EFECE6] text-[#0F172A] rounded-lg text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    <span>{t('Add Option', 'অপশন যোগ')}</span>
                  </button>
                </div>

                {designForm.options.length === 0 ? (
                  <p className="text-[11px] text-[#475569] py-2">
                    {t('Click "Add Option" to add selectable styles and extra charges.', 'নতুন স্টাইল ও চার্জ যোগ করতে "অপশন যোগ" ক্লিক করুন।')}
                  </p>
                ) : (
                  <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                    {designForm.options.map((opt, idx) => (
                      <div key={opt.id || idx} className={`p-2.5 rounded-lg border space-y-2 ${opt.active === false ? 'bg-[#EFECE6] border-[#C5CBD4] opacity-75' : 'bg-[#F6F4EF] border-[#DCE0E6]'}`}>
                        <div className="flex items-center gap-2">
                          <input
                            ref={(el) => {
                              if (el && lastAddedDesignOptIdRef.current === opt.id) {
                                el.focus();
                                lastAddedDesignOptIdRef.current = null;
                              }
                            }}
                            type="text"
                            value={opt.label_en}
                            onChange={(e) =>
                              setDesignForm((p) => ({
                                ...p,
                                options: p.options.map((o, i) => (i === idx ? { ...o, label_en: e.target.value } : o))
                              }))
                            }
                            placeholder="Option name (EN)"
                            className="flex-1 px-2.5 py-1.5 bg-[#FCFBF8] border border-[#C5CBD4] rounded text-xs"
                          />
                          <NumericInput
                            min={0}
                            value={opt.price_adjustment}
                            onValueChange={(val) =>
                              setDesignForm((p) => ({
                                ...p,
                                options: p.options.map((o, i) => (i === idx ? { ...o, price_adjustment: val } : o))
                              }))
                            }
                            placeholder="+৳"
                            className="w-20 px-2 py-1.5 bg-[#FCFBF8] border border-[#C5CBD4] rounded font-mono text-xs tabular-nums"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setDesignForm((p) => ({
                                ...p,
                                options: p.options.filter((_, i) => i !== idx)
                              }))
                            }
                            className="p-1 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                            title={t('Remove option', 'অপশন মুছুন')}
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={opt.label_bn}
                            onChange={(e) =>
                              setDesignForm((p) => ({
                                ...p,
                                options: p.options.map((o, i) => (i === idx ? { ...o, label_bn: e.target.value } : o))
                              }))
                            }
                            placeholder="বাংলা নাম"
                            className="flex-1 px-2.5 py-1 bg-[#FCFBF8] border border-[#C5CBD4] rounded text-[11px]"
                          />
                          <label className="inline-flex items-center gap-1 text-[11px] text-[#0F172A] cursor-pointer shrink-0">
                            <input
                              type="radio"
                              name="design-default-option"
                              checked={Boolean(opt.is_default)}
                              onChange={() =>
                                setDesignForm((p) => ({
                                  ...p,
                                  options: p.options.map((o, i) => ({ ...o, is_default: i === idx }))
                                }))
                              }
                              className="text-[#0F172A] cursor-pointer"
                            />
                            <span>{t('Default', 'ডিফল্ট')}</span>
                          </label>
                          <label className="inline-flex items-center gap-1 text-[11px] text-[#0F172A] cursor-pointer shrink-0">
                            <input
                              type="checkbox"
                              checked={opt.active !== false}
                              onChange={(e) =>
                                setDesignForm((p) => ({
                                  ...p,
                                  options: p.options.map((o, i) => (i === idx ? { ...o, active: e.target.checked } : o))
                                }))
                              }
                              className="rounded border-[#94A3B8] text-[#0F172A] cursor-pointer"
                            />
                            <span>{t('Active', 'সচল')}</span>
                          </label>
                        </div>
                        <div className="flex items-center gap-2">
                          {opt.image_url && (
                            <img
                              src={opt.image_url}
                              alt={opt.label_en || 'Option'}
                              referrerPolicy="no-referrer"
                              className="w-7 h-7 rounded object-cover border border-[#C5CBD4] bg-[#FCFBF8] shrink-0"
                            />
                          )}
                          <input
                            type="text"
                            value={opt.image_url || ''}
                            onChange={(e) =>
                              setDesignForm((p) => ({
                                ...p,
                                options: p.options.map((o, i) => (i === idx ? { ...o, image_url: e.target.value } : o))
                              }))
                            }
                            placeholder={t('Image URL (optional)', 'ছবির লিংক (ঐচ্ছিক)')}
                            className="flex-1 px-2 py-1 bg-[#FCFBF8] border border-[#C5CBD4] rounded text-[11px] font-mono"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              pendingUploadIdxRef.current = idx;
                              optionFileInputRef.current?.click();
                            }}
                            className="px-2 py-1 bg-[#FCFBF8] border border-[#C5CBD4] hover:bg-[#EFECE6] rounded text-[11px] flex items-center gap-1 cursor-pointer shrink-0"
                          >
                            {uploadingOptionIdx === idx ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <Upload className="w-3 h-3" />
                            )}
                            <span>{opt.image_url ? t('Change', 'বদলান') : t('Photo', 'ছবি')}</span>
                          </button>
                          {opt.image_url && (
                            <button
                              type="button"
                              onClick={() =>
                                setDesignForm((p) => ({
                                  ...p,
                                  options: p.options.map((o, i) => (i === idx ? { ...o, image_url: '' } : o))
                                }))
                              }
                              className="p-1 text-rose-600 hover:bg-rose-50 rounded cursor-pointer shrink-0"
                              title={t('Remove photo', 'ছবি সরান')}
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <button
              type="submit"
              disabled={saving || !canWrite}
              className="w-full py-2 px-4 bg-[#1E293B] hover:bg-[#0F172A] disabled:opacity-50 text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
              <span>{editingDesignId ? t('Update Template', 'টেমপ্লেট আপডেট') : t('Save Design Template', 'টেমপ্লেট সেভ করুন')}</span>
            </button>
          </form>

          <div className="lg:col-span-7 bg-[#FCFBF8] rounded-xl border border-[#C5CBD4] divide-y divide-[#DCE0E6] overflow-hidden">
            {filteredDesigns.length === 0 ? (
              <div className="p-10 text-center text-xs text-[#475569]">
                <p>{t('No design templates yet. Create your first reusable design group on the left.', 'কোনো ডিজাইন টেমপ্লেট পাওয়া যায়নি।')}</p>
              </div>
            ) : (
              filteredDesigns.map((tpl) => (
                <div key={tpl.id} className="p-4 hover:bg-[#F6F4EF] transition-colors">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h4 className="text-sm font-bold text-[#0F172A]">{tpl.name_en}</h4>
                      <div className="flex items-center gap-2 text-[11px] text-[#475569] mt-0.5 flex-wrap">
                        {tpl.name_bn && <span>{tpl.name_bn}</span>}
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">{tpl.type}</span>
                        <span aria-hidden="true">·</span>
                        <span>{(tpl.options || []).length} {t('options', 'টি অপশন')}</span>
                        {tpl.required && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-amber-800 font-medium">{t('Required', 'বাধ্যতামূলক')}</span>
                          </>
                        )}
                      </div>
                      <p className="text-xs text-[#334155] mt-2 leading-relaxed">
                        {(tpl.options || [])
                          .map((o) => `${o.label_en}${o.price_adjustment > 0 ? ` (+৳${o.price_adjustment})` : ''}`)
                          .join(' · ')}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingDesignId(tpl.id);
                            setDesignForm({
                              name_en: tpl.name_en,
                              name_bn: tpl.name_bn || '',
                              scope: tpl.scope || 'all',
                              type: tpl.type || 'collar_style',
                              required: Boolean(tpl.required),
                              options: (tpl.options || []).map((o) => ({ ...o }))
                            });
                          }}
                          className="p-1.5 text-[#334155] hover:text-[#0F172A] hover:bg-[#EFECE6] rounded-lg cursor-pointer"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {canDelete && (
                        confirmDeleteId === tpl.id ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleDeleteDesign(tpl.id)}
                              className="px-2 py-1 bg-rose-600 text-white rounded text-[11px] font-semibold cursor-pointer"
                            >
                              {t('Delete', 'হ্যাঁ')}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 py-1 bg-[#FCFBF8] border border-[#C5CBD4] text-[#0F172A] rounded text-[11px] cursor-pointer"
                            >
                              {t('Cancel', 'বাতিল')}
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(tpl.id)}
                            className="p-1.5 text-rose-600/70 hover:text-rose-700 hover:bg-rose-50 rounded-lg cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )
                      )}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* ==========================================
          5. FABRIC ATTRIBUTES LIBRARY (Patterns, Seasons, Opacity)
         ========================================== */}
      {subTab === 'fabric_attributes' && (
        <div className="space-y-4">
          <div className="inline-flex items-center gap-1 p-1 bg-[#EFECE6] rounded-xl border border-[#C5CBD4]">
            {(['fabric_pattern', 'fabric_season', 'fabric_opacity'] as FabricAttrSubGroup[]).map((grp) => (
              <button
                key={grp}
                type="button"
                onClick={() => {
                  setFabricAttrGroup(grp);
                  resetAttrForm();
                  setConfirmDeleteId(null);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  fabricAttrGroup === grp
                    ? 'bg-[#FCFBF8] text-[#0F172A] shadow-xs'
                    : 'text-[#334155] hover:text-[#0F172A]'
                }`}
              >
                {t(FABRIC_ATTR_META[grp].en, FABRIC_ATTR_META[grp].bn)}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <form onSubmit={handleSaveAttribute} className="lg:col-span-4 bg-[#FCFBF8] rounded-xl border border-[#C5CBD4] p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#0F172A]">
                  {editingAttrId
                    ? t(`Edit ${FABRIC_ATTR_META[fabricAttrGroup].en}`, `${FABRIC_ATTR_META[fabricAttrGroup].bn} এডিট`)
                    : t(`New ${FABRIC_ATTR_META[fabricAttrGroup].en}`, `নতুন ${FABRIC_ATTR_META[fabricAttrGroup].bn}`)}
                </h3>
                {editingAttrId && (
                  <button type="button" onClick={resetAttrForm} className="text-xs text-[#475569] hover:text-[#0F172A] cursor-pointer">
                    {t('Cancel', 'বাতিল')}
                  </button>
                )}
              </div>
              <p className="text-[11px] text-[#475569] leading-relaxed">
                {t(FABRIC_ATTR_META[fabricAttrGroup].descEn, FABRIC_ATTR_META[fabricAttrGroup].descBn)}
              </p>

              <div className="space-y-3 text-xs">
                <div>
                  <label className="block font-semibold text-[#0F172A] mb-1">{t('English Name *', 'ইংরেজি নাম *')}</label>
                  <input
                    type="text"
                    required
                    value={attrForm.name_en}
                    onChange={(e) => setAttrForm((p) => ({ ...p, name_en: e.target.value }))}
                    placeholder={
                      fabricAttrGroup === 'fabric_pattern'
                        ? 'e.g., Jacquard Weave'
                        : fabricAttrGroup === 'fabric_season'
                        ? 'e.g., Monsoon Light'
                        : 'e.g., Sheer Organza (Lining needed)'
                    }
                    className="w-full px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-lg text-[#0F172A] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#0F172A] mb-1">{t('Bengali Name', 'বাংলা নাম')}</label>
                  <input
                    type="text"
                    value={attrForm.name_bn}
                    onChange={(e) => setAttrForm((p) => ({ ...p, name_bn: e.target.value }))}
                    placeholder="বাংলা নাম লিখুন"
                    className="w-full px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-lg text-[#0F172A] focus:outline-none"
                  />
                </div>
                {fabricAttrGroup === 'fabric_opacity' && (
                  <label className="flex items-center gap-2 cursor-pointer select-none pt-1">
                    <input
                      type="checkbox"
                      checked={attrForm.recommends_lining}
                      onChange={(e) => setAttrForm((p) => ({ ...p, recommends_lining: e.target.checked }))}
                      className="rounded border-[#94A3B8] text-[#1E293B] focus:ring-[#1E293B]/25"
                    />
                    <span className="font-medium text-[#0F172A]">
                      {t('Recommend inner lining (Astra) at checkout', 'চেকআউটে আস্তর (Astra) সুপারিশ করুন')}
                    </span>
                  </label>
                )}
                <label className="flex items-center gap-2 cursor-pointer select-none pt-1">
                  <input
                    type="checkbox"
                    checked={attrForm.active}
                    onChange={(e) => setAttrForm((p) => ({ ...p, active: e.target.checked }))}
                    className="rounded border-[#94A3B8] text-[#0F172A] focus:ring-[#1E293B]/25"
                  />
                  <span className="font-medium text-[#0F172A]">{t('Active in fabric editor', 'ফেব্রিক এডিটরে সচল')}</span>
                </label>
              </div>

              <button
                type="submit"
                disabled={saving || !canWrite}
                className="w-full py-2 px-4 bg-[#1E293B] hover:bg-[#0F172A] disabled:opacity-50 text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                <span>{editingAttrId ? t('Update Option', 'অপশন আপডেট') : t('Save Option', 'অপশন যোগ করুন')}</span>
              </button>
            </form>

            <div className="lg:col-span-8 bg-[#FCFBF8] rounded-xl border border-[#C5CBD4] overflow-hidden">
              {filteredFabricAttributes.length === 0 ? (
                <div className="p-10 text-center text-xs text-[#475569]">
                  <p>{t('No options found for this attribute group.', 'এই গ্রুপে কোনো অপশন পাওয়া যায়নি।')}</p>
                </div>
              ) : (
                <div className="divide-y divide-[#DCE0E6]">
                  {filteredFabricAttributes.map((attr) => {
                    const attrUseCount = usage?.attributes?.[attr.id] || 0;
                    const altAttrs = (libraries.attributes || []).filter(
                      (o) => o.group === fabricAttrGroup && o.id !== attr.id
                    );
                    return (
                      <div key={attr.id} className="px-4 py-3 space-y-2 hover:bg-[#F6F4EF] transition-colors">
                        <div className="flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-semibold text-[#0F172A] truncate">{attr.name_en}</span>
                              {attr.name_bn && attr.name_bn !== attr.name_en && (
                                <span className="text-xs text-[#475569] truncate">· {attr.name_bn}</span>
                              )}
                            </div>
                            <div className="flex items-center gap-2 text-[11px] text-[#475569] mt-0.5 tabular-nums flex-wrap">
                              <span>
                                {attrUseCount > 0 ? t(`Used by ${attrUseCount}`, `${attrUseCount}টিতে ব্যবহৃত`) : t('Unused', 'অব্যবহৃত')}
                              </span>
                              {fabricAttrGroup === 'fabric_opacity' && attr.recommends_lining && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="text-amber-800 font-medium">{t('Recommends lining', 'আস্তর সুপারিশকৃত')}</span>
                                </>
                              )}
                              <span aria-hidden="true">·</span>
                              <span className={attr.active !== false ? 'text-emerald-700 font-medium' : 'text-amber-700 font-medium'}>
                                {attr.active !== false ? t('Active', 'সচল') : t('Hidden', 'লুকানো')}
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => {
                                  setConfirmDeleteId(null);
                                  setEditingAttrId(attr.id);
                                  setAttrForm({
                                    name_en: attr.name_en,
                                    name_bn: attr.name_bn || '',
                                    recommends_lining: Boolean(attr.recommends_lining),
                                    active: attr.active !== false
                                  });
                                }}
                                className="p-1.5 text-[#334155] hover:text-[#0F172A] hover:bg-[#EFECE6] rounded-lg cursor-pointer"
                                title={t('Edit', 'এডিট')}
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => {
                                  if (confirmDeleteId === attr.id) {
                                    setConfirmDeleteId(null);
                                  } else {
                                    setConfirmDeleteId(attr.id);
                                    setReassignTarget(altAttrs[0]?.id || '__keep__');
                                  }
                                }}
                                className="p-1.5 text-rose-600/70 hover:text-rose-700 hover:bg-rose-50 rounded-lg cursor-pointer"
                                title={t('Delete', 'মুছুন')}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>

                        {confirmDeleteId === attr.id && (
                          <div className="p-2.5 rounded-lg bg-rose-50/70 border border-rose-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                            <div className="flex-1 min-w-0 space-y-1.5">
                              <p className="font-medium text-rose-900">
                                {attrUseCount > 0
                                  ? t(`Assigned to ${attrUseCount} fabric(s). Choose replacement:`, `${attrUseCount}টি কাপড়ে ব্যবহৃত। বিকল্প দিন:`)
                                  : t('Delete this unused option?', 'অব্যবহৃত অপশনটি মুছবেন?')}
                              </p>
                              {attrUseCount > 0 && (
                                <select
                                  value={reassignTarget}
                                  onChange={(e) => setReassignTarget(e.target.value)}
                                  className="w-full px-2 py-1 bg-[#FCFBF8] border border-rose-300 rounded text-xs text-[#0F172A]"
                                >
                                  {altAttrs.map((alt) => (
                                    <option key={alt.id} value={alt.id}>
                                      {t('Reassign to:', 'স্থানান্তর:')} {alt.name_en} ({alt.name_bn})
                                    </option>
                                  ))}
                                  <option value="__keep__">{t('Delete option only (keep text on items)', 'শুধু তালিকা থেকে মুছুন')}</option>
                                </select>
                              )}
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleDeleteAttribute(attr.id, attrUseCount)}
                                className="px-2.5 py-1 bg-rose-600 text-white rounded text-[11px] font-semibold cursor-pointer"
                              >
                                {t('Confirm Delete', 'নিশ্চিত মুছুন')}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-2.5 py-1 bg-[#FCFBF8] border border-[#C5CBD4] text-[#0F172A] rounded text-[11px] cursor-pointer"
                              >
                                {t('Cancel', 'বাতিল')}
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {manageModalGroup && (
        <LibraryOptionsManagerModal
          title={
            manageModalGroup === 'design_type'
              ? t('Manage Design Category Types', 'ডিজাইন ক্যাটাগরির ধরন ম্যানেজ করুন')
              : t('Manage Color Families', 'রঙের ধরন ম্যানেজ করুন')
          }
          subtitle={t('Add, rename, or remove options cleanly with safe item reassignment.', 'সহজেই নতুন অপশন যোগ, নাম পরিবর্তন বা নিরাপদ স্থানান্তরসহ মুছে ফেলুন।')}
          mode="attribute"
          attributeGroup={manageModalGroup}
          libraries={libraries}
          usage={usage}
          canCreate={canCreate}
          canEdit={canEdit}
          canDelete={canDelete}
          selectedValue={manageModalGroup === 'design_type' ? designForm.type : colorForm.family}
          onSelectValue={(val) => {
            if (manageModalGroup === 'design_type') {
              setDesignForm((p) => ({ ...p, type: val }));
            } else {
              setColorForm((p) => ({ ...p, family: val }));
            }
          }}
          onLibrariesUpdated={(next, nextUsage) => {
            if (nextUsage) setUsage(nextUsage);
            onLibrariesUpdated(next, nextUsage);
          }}
          onClose={() => setManageModalGroup(null)}
        />
      )}
    </div>
  );
};
