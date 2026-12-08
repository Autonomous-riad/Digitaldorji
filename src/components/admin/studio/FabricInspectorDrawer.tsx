import React, { useState, useRef, useMemo, useEffect } from 'react';
import {
  X,
  Check,
  Upload,
  Loader2,
  ZoomIn,
  RotateCcw,
  Settings2
} from 'lucide-react';
import { toast } from 'sonner';
import {
  LibraryAttributeGroup,
  LibraryUsageSummary,
  ProductLibraries
} from '../../../types/productStudio';
import { adminApi, uploadApi } from '../../../services/api';
import { useTailor } from '../../../context/TailorContext';
import { useAuth } from '../../../context/AuthContext';
import { hasPermission } from '../../../utils/permissions';
import { ViewportPortal } from '../../common/ViewportPortal';
import { LibraryOptionsManagerModal } from './LibraryOptionsManagerModal';

interface FabricInspectorDrawerProps {
  fabric: any | null;
  garments: any[];
  libraries: ProductLibraries;
  usage?: LibraryUsageSummary | null;
  canCreateOptions?: boolean;
  canEditOptions?: boolean;
  canDeleteOptions?: boolean;
  onClose: () => void;
  onSaved: () => void;
  onLibraryAdded: (next: ProductLibraries, usage?: LibraryUsageSummary) => void;
}

type DrawerTab = 'identity' | 'pricing' | 'specs' | 'media';

const FABRIC_IMAGE_PRESETS = [
  { name: 'Giza Egyptian Cotton', url: '/images/fabrics/giza-egyptian-cotton.jpg' },
  { name: 'Irish Flax Linen', url: '/images/fabrics/irish-flax-linen.jpg' },
  { name: 'Mulberry Raw Silk', url: '/images/fabrics/mulberry-raw-silk.jpg' },
  { name: 'Tropical Poly-Wool Suiting', url: '/images/fabrics/tropical-poly-wool-suiting.jpg' },
  { name: 'Handloom Khadi Cotton', url: '/images/fabrics/handloom-khadi-cotton.jpg' },
  { name: 'Zari Brocade Jamdani', url: '/images/fabrics/zari-brocade-jamdani.jpg' }
];

type ManageTarget =
  | { kind: 'category'; title: string; subtitle: string }
  | { kind: 'attribute'; group: LibraryAttributeGroup; title: string; subtitle: string };

export const FabricInspectorDrawer: React.FC<FabricInspectorDrawerProps> = ({
  fabric,
  garments,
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

  const isEditing = Boolean(fabric?.id);
  const [activeTab, setActiveTab] = useState<DrawerTab>('identity');
  const [saving, setSaving] = useState(false);
  const [uploadingField, setUploadingField] = useState<'main' | 'swatch' | null>(null);
  const [manageModal, setManageModal] = useState<ManageTarget | null>(null);
  const [previewImage, setPreviewImage] = useState<{ url: string; label: string } | null>(null);
  const mainFileRef = useRef<HTMLInputElement>(null);
  const swatchFileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (manageModal) {
          setManageModal(null);
        } else if (previewImage) {
          setPreviewImage(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [manageModal, previewImage, onClose]);

  const fabricCategories = useMemo(
    () =>
      (libraries.categories || [])
        .filter((c) => (c.scope === 'fabric' || c.scope === 'all') && c.active !== false)
        .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0)),
    [libraries.categories]
  );

  const patternOptions = useMemo(
    () =>
      (libraries.attributes || [])
        .filter((a) => a.group === 'fabric_pattern' && a.active !== false)
        .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0)),
    [libraries.attributes]
  );

  const seasonOptions = useMemo(
    () =>
      (libraries.attributes || [])
        .filter((a) => a.group === 'fabric_season' && a.active !== false)
        .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0)),
    [libraries.attributes]
  );

  const opacityOptions = useMemo(
    () =>
      (libraries.attributes || [])
        .filter((a) => a.group === 'fabric_opacity' && a.active !== false)
        .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0)),
    [libraries.attributes]
  );

  // Identity
  const [nameEn, setNameEn] = useState(fabric?.nameEn || '');
  const [nameBn, setNameBn] = useState(fabric?.nameBn || '');
  const [gender, setGender] = useState<'men' | 'women' | 'kids'>(
    fabric?.gender === 'women' ? 'women' : fabric?.gender === 'kids' ? 'kids' : 'men'
  );
  const [sku, setSku] = useState(fabric?.sku || `FAB-${Math.floor(100 + Math.random() * 900)}`);
  const [materialCategory, setMaterialCategory] = useState(
    fabric?.materialCategory || fabricCategories[0]?.slug || 'cotton'
  );
  const [materialComposition, setMaterialComposition] = useState(
    fabric?.materialComposition || '100% Premium Woven Cotton'
  );
  const [pattern, setPattern] = useState(fabric?.pattern || 'Solid');
  const [patternBn, setPatternBn] = useState(fabric?.patternBn || 'এক রঙা সলিড');
  const [season, setSeason] = useState(fabric?.season || 'All-Season');
  const [seasonBn, setSeasonBn] = useState(fabric?.seasonBn || 'সব ঋতুর উপযোগী');
  const [featured, setFeatured] = useState(Boolean(fabric?.featured));
  const [tagsText, setTagsText] = useState(Array.isArray(fabric?.tags) ? fabric.tags.join(', ') : 'Bespoke Fabric');

  // Pricing & Stock
  const [pricePerGaz, setPricePerGaz] = useState(String(fabric?.pricePerGaz ?? 550));
  const [stockGaz, setStockGaz] = useState(String(fabric?.stockGaz ?? 60));
  const [lowStockThresholdGaz, setLowStockThresholdGaz] = useState(String(fabric?.lowStockThresholdGaz ?? 15));
  const [inStock, setInStock] = useState(fabric?.inStock !== false);

  // Color, Specs & Pairing
  const [colorName, setColorName] = useState(fabric?.colorName || 'Classic White');
  const [colorNameBn, setColorNameBn] = useState(fabric?.colorNameBn || 'ক্লাসিক সাদা');
  const [colorHex, setColorHex] = useState(fabric?.colorHex || '#F8FAFC');
  const [weightGsm, setWeightGsm] = useState(String(fabric?.weightGsm ?? 140));
  const [yarnCount, setYarnCount] = useState(fabric?.yarnCount || '80/2 Compact Yarn');
  const [opacity, setOpacity] = useState(fabric?.opacity || 'Opaque (No lining needed)');
  const [suitableGarmentIds, setSuitableGarmentIds] = useState<string[]>(
    Array.isArray(fabric?.suitableGarmentIds) ? fabric.suitableGarmentIds : []
  );
  const [descriptionEn, setDescriptionEn] = useState(fabric?.descriptionEn || '');
  const [descriptionBn, setDescriptionBn] = useState(fabric?.descriptionBn || '');
  const [washCareEn, setWashCareEn] = useState(fabric?.washCareEn || 'Gentle machine wash cool, warm steam iron.');
  const [washCareBn, setWashCareBn] = useState(fabric?.washCareBn || 'হালকা ঠান্ডা পানিতে ধৌত করুন এবং স্টিম আয়রন করুন।');

  // Media
  const [image, setImage] = useState(fabric?.image || '/images/fabrics/giza-egyptian-cotton.jpg');
  const [swatchImage, setSwatchImage] = useState(fabric?.swatchImage || fabric?.image || '/images/fabrics/giza-egyptian-cotton.jpg');

  const computedPricePerMeter = Math.round((Number(pricePerGaz) || 0) * 1.0936);

  const handleManageLibrariesUpdated = (next: ProductLibraries, nextUsage?: LibraryUsageSummary) => {
    onLibraryAdded(next, nextUsage);
    const patMatch = (next.attributes || []).find(
      (a) => a.group === 'fabric_pattern' && a.key.toLowerCase() === pattern.toLowerCase()
    );
    if (patMatch) setPatternBn(patMatch.name_bn || patMatch.name_en);

    const seaMatch = (next.attributes || []).find(
      (a) => a.group === 'fabric_season' && a.key.toLowerCase() === season.toLowerCase()
    );
    if (seaMatch) setSeasonBn(seaMatch.name_bn || seaMatch.name_en);
  };

  const handleUpload = async (field: 'main' | 'swatch', file: File) => {
    setUploadingField(field);
    try {
      const res = await uploadApi.uploadImage(file);
      if (field === 'main') {
        setImage(res.url);
        if (!swatchImage) setSwatchImage(res.url);
      } else {
        setSwatchImage(res.url);
      }
      toast.success(t('Image uploaded', 'ছবি আপলোড হয়েছে'));
    } catch (err: any) {
      toast.error(err.message || 'Upload failed');
    } finally {
      setUploadingField(null);
    }
  };

  const toggleSuitableGarment = (id: string) => {
    setSuitableGarmentIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleSave = async () => {
    if (!nameEn.trim()) {
      toast.error(t('Fabric English name is required', 'কাপড়ের ইংরেজি নাম আবশ্যক'));
      setActiveTab('identity');
      return;
    }

    const priceNum = Number(pricePerGaz);
    if (isNaN(priceNum) || priceNum < 0) {
      toast.error(t('Enter a valid price per gaz', 'প্রতি গজের সঠিক মূল্য দিন'));
      setActiveTab('pricing');
      return;
    }

    const stockNum = Math.max(0, Number(stockGaz) || 0);
    if (inStock && stockNum <= 0) {
      toast.error(
        t(
          'Cannot mark fabric In Stock when yardage is 0 Gaz. Restock yardage first.',
          'মজুত ০ গজ হলে স্টকে আছে দেখানো যাবে না। আগে গজ যোগ করুন।'
        )
      );
      setActiveTab('pricing');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        nameEn: nameEn.trim(),
        nameBn: nameBn.trim() || nameEn.trim(),
        gender,
        sku: sku.trim() || `FAB-${Date.now().toString(36).slice(-4).toUpperCase()}`,
        materialCategory: materialCategory.trim() || fabricCategories[0]?.slug || 'cotton',
        materialComposition: materialComposition.trim(),
        pattern,
        patternBn: patternBn.trim() || pattern,
        season,
        seasonBn: seasonBn.trim() || season,
        featured,
        pricePerGaz: priceNum,
        stockGaz: stockNum,
        lowStockThresholdGaz: Math.max(0, Number(lowStockThresholdGaz) ?? 15),
        inStock: stockNum > 0 && inStock,
        colorName: colorName.trim() || 'Classic',
        colorNameBn: colorNameBn.trim() || colorName.trim(),
        colorHex: colorHex.trim() || '#E2E8F0',
        weightGsm: Math.max(20, Number(weightGsm) || 140),
        yarnCount: yarnCount.trim(),
        opacity,
        suitableGarmentIds,
        descriptionEn: descriptionEn.trim(),
        descriptionBn: descriptionBn.trim(),
        washCareEn: washCareEn.trim(),
        washCareBn: washCareBn.trim(),
        image: image.trim() || '/images/fabrics/giza-egyptian-cotton.jpg',
        swatchImage: swatchImage.trim() || image.trim() || '/images/fabrics/giza-egyptian-cotton.jpg',
        tags: tagsText
          .split(',')
          .map((x) => x.trim())
          .filter(Boolean)
      };

      if (isEditing && fabric?.id) {
        await adminApi.updateFabric(fabric.id, payload);
        toast.success(t('Fabric updated', 'কাপড় আপডেট হয়েছে'));
      } else {
        await adminApi.createFabric(payload);
        toast.success(t('Fabric added to catalog', 'নতুন কাপড় ক্যাটালগে যোগ হয়েছে'));
      }
      onSaved();
    } catch (err: any) {
      toast.error(err.message || 'Failed to save fabric');
    } finally {
      setSaving(false);
    }
  };

  const tabs: { id: DrawerTab; label: string }[] = [
    { id: 'identity', label: t('Identity', 'পরিচিতি') },
    { id: 'pricing', label: t('Price & Yardage', 'দাম ও মজুত') },
    { id: 'specs', label: t('Color, Specs & Pairing', 'রঙ ও বিবরণ') },
    { id: 'media', label: t('Media', 'ছবি') }
  ];

  return (
    <ViewportPortal>
      <div className="fixed inset-0 z-50 flex justify-end overscroll-contain">
      <div className="fixed inset-0 bg-purple-950/45 backdrop-blur-[1px]" onClick={onClose} />
      <div className="relative z-10 w-full max-w-3xl bg-white h-full flex flex-col border-l border-cream-300 shadow-2xl">
        {/* Live Preview Header */}
        <div className="px-5 py-4 border-b border-cream-300 flex items-center justify-between gap-4 bg-cream-50/70">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setPreviewImage({ url: image || '/images/fabrics/giza-egyptian-cotton.jpg', label: nameEn || t('Main Fabric Photo', 'মূল কাপড়ের ছবি') })}
              className="relative shrink-0 group cursor-pointer"
              title={t('Preview fabric photo', 'বড় ছবি দেখুন')}
            >
              <img
                src={image || '/images/fabrics/giza-egyptian-cotton.jpg'}
                alt={nameEn || 'Fabric'}
                className="w-12 h-12 rounded-lg object-cover border border-cream-300 bg-cream-100"
              />
              <span className="absolute inset-0 rounded-lg bg-slate-950/35 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                <ZoomIn className="w-4 h-4 text-white" />
              </span>
              <span
                className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full border-2 border-white shadow-xs"
                style={{ backgroundColor: colorHex }}
              />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-purple-950 truncate">
                  {nameEn.trim() || (isEditing ? t('Edit Tailoring Fabric', 'কাপড় সম্পাদনা') : t('New Tailoring Fabric', 'নতুন কাপড়'))}
                </h2>
                <span className={`text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded ${inStock ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>
                  {inStock ? t('In Stock', 'মজুত আছে') : t('Out of Stock', 'স্টক শেষ')}
                </span>
              </div>
              <p className="text-xs text-purple-950/65 truncate font-mono tabular-nums mt-0.5">
                {sku} · {gender.toUpperCase()} · {materialCategory} · ৳{Number(pricePerGaz || 0).toLocaleString()}/gaz · {stockGaz} gaz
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

        {/* Tabs */}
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

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {activeTab === 'identity' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-purple-950/65 mb-1">
                    {t('Fabric Name (English) *', 'কাপড়ের নাম (ইংরেজি) *')}
                  </label>
                  <input
                    value={nameEn}
                    onChange={(e) => setNameEn(e.target.value)}
                    placeholder="e.g., Giza Egyptian Royal White Cotton"
                    className="w-full px-3 py-2 text-sm border border-cream-300 rounded-lg focus:outline-none focus:border-orange-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-purple-950/65 mb-1">
                    {t('Fabric Name (Bangla)', 'কাপড়ের নাম (বাংলা)')}
                  </label>
                  <input
                    value={nameBn}
                    onChange={(e) => setNameBn(e.target.value)}
                    placeholder="যেমন: গিজা ইজিপশিয়ান কটন"
                    className="w-full px-3 py-2 text-sm border border-cream-300 rounded-lg focus:outline-none focus:border-orange-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-purple-950/65 mb-1.5">
                  {t('Primary Audience Category *', 'কাপড়ের প্রধান শ্রেণি *')}
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'men' as const, label: t("Men's", 'পুরুষ') },
                    { id: 'women' as const, label: t("Women's", 'নারী') },
                    { id: 'kids' as const, label: t("Kids'", 'ছোটদের') }
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setGender(opt.id)}
                      className={`py-2 px-3 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                        gender === opt.id
                          ? 'bg-purple-950 text-white border-purple-950'
                          : 'bg-white text-purple-950/75 border-cream-300 hover:bg-cream-100'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-purple-950/65 mb-1">
                    SKU
                  </label>
                  <input
                    value={sku}
                    onChange={(e) => setSku(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-cream-300 rounded-lg focus:outline-none focus:border-orange-500"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-purple-950/65">
                      {t('Material Category', 'কাপড়ের ধরণ')}
                    </label>
                    {canOpenManage && (
                      <button
                        type="button"
                        onClick={() =>
                          setManageModal({
                            kind: 'category',
                            title: t('Manage Material Categories', 'কাপড়ের ধরণ ম্যানেজ করুন'),
                            subtitle: t(
                              'Add, rename, or delete fabric material categories across drawers & storefront filters.',
                              'নতুন ধরণ যোগ, নাম পরিবর্তন বা নিরাপদ ডিলিট করুন।'
                            )
                          })
                        }
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-orange-700 hover:text-orange-800 hover:underline cursor-pointer"
                      >
                        <Settings2 className="w-3 h-3" />
                        {t('Manage', 'ম্যানেজ')}
                      </button>
                    )}
                  </div>
                  <select
                    value={materialCategory}
                    onChange={(e) => setMaterialCategory(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-cream-300 rounded-lg bg-white focus:outline-none focus:border-orange-500"
                  >
                    {materialCategory &&
                      !fabricCategories.some((c) => c.slug.toLowerCase() === materialCategory.toLowerCase()) && (
                        <option value={materialCategory}>{materialCategory}</option>
                      )}
                    {fabricCategories.map((c) => (
                      <option key={c.id} value={c.slug}>
                        {c.name_en} ({c.name_bn})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-purple-950/65">
                      {t('Pattern / Weave', 'প্যাটার্ন / বুনন')}
                    </label>
                    {canOpenManage && (
                      <button
                        type="button"
                        onClick={() =>
                          setManageModal({
                            kind: 'attribute',
                            group: 'fabric_pattern',
                            title: t('Manage Pattern / Weave Options', 'প্যাটার্ন ও বুনন অপশন ম্যানেজ'),
                            subtitle: t(
                              'Add, rename, or remove fabric patterns. Renames automatically update existing rolls and filters.',
                              'প্যাটার্ন যোগ, এডিট বা মুছুন।'
                            )
                          })
                        }
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-orange-700 hover:text-orange-800 hover:underline cursor-pointer"
                      >
                        <Settings2 className="w-3 h-3" />
                        {t('Manage', 'ম্যানেজ')}
                      </button>
                    )}
                  </div>
                  <select
                    value={pattern}
                    onChange={(e) => {
                      const nextKey = e.target.value;
                      setPattern(nextKey);
                      const found = patternOptions.find((p) => p.key === nextKey);
                      if (found) setPatternBn(found.name_bn || found.name_en);
                    }}
                    className="w-full px-3 py-2 text-sm border border-cream-300 rounded-lg bg-white focus:outline-none focus:border-orange-500"
                  >
                    {pattern &&
                      !patternOptions.some((p) => p.key.toLowerCase() === pattern.toLowerCase()) && (
                        <option value={pattern}>{pattern}</option>
                      )}
                    {patternOptions.map((p) => (
                      <option key={p.id} value={p.key}>
                        {p.name_en}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-purple-950/65 mb-1">
                    {t('Material Composition', 'উপাদান')}
                  </label>
                  <input
                    value={materialComposition}
                    onChange={(e) => setMaterialComposition(e.target.value)}
                    placeholder="100% Giza Egyptian Long-Staple Cotton"
                    className="w-full px-3 py-2 text-sm border border-cream-300 rounded-lg focus:outline-none focus:border-orange-500"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-purple-950/65">
                      {t('Season Suitability', 'ঋতু উপযোগিতা')}
                    </label>
                    {canOpenManage && (
                      <button
                        type="button"
                        onClick={() =>
                          setManageModal({
                            kind: 'attribute',
                            group: 'fabric_season',
                            title: t('Manage Season Options', 'ঋতু উপযোগিতা অপশন ম্যানেজ'),
                            subtitle: t(
                              'Customize season and occasion tags for fabric cards and storefront filters.',
                              'ঋতু ও উপলক্ষের অপশন যোগ বা এডিট করুন।'
                            )
                          })
                        }
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-orange-700 hover:text-orange-800 hover:underline cursor-pointer"
                      >
                        <Settings2 className="w-3 h-3" />
                        {t('Manage', 'ম্যানেজ')}
                      </button>
                    )}
                  </div>
                  <select
                    value={season}
                    onChange={(e) => {
                      const nextKey = e.target.value;
                      setSeason(nextKey);
                      const found = seasonOptions.find((s) => s.key === nextKey);
                      if (found) setSeasonBn(found.name_bn || found.name_en);
                    }}
                    className="w-full px-3 py-2 text-sm border border-cream-300 rounded-lg bg-white focus:outline-none focus:border-orange-500"
                  >
                    {season &&
                      !seasonOptions.some((s) => s.key.toLowerCase() === season.toLowerCase()) && (
                        <option value={season}>{season}</option>
                      )}
                    {seasonOptions.map((s) => (
                      <option key={s.id} value={s.key}>
                        {s.name_en} ({s.name_bn})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-purple-950/65 mb-1">
                  {t('Tags (comma separated)', 'ট্যাগ (কমা দিয়ে)')}
                </label>
                <input
                  value={tagsText}
                  onChange={(e) => setTagsText(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-cream-300 rounded-lg focus:outline-none focus:border-orange-500"
                />
              </div>

              <label className="inline-flex items-center gap-2 text-xs font-semibold text-purple-950 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={featured}
                  onChange={(e) => setFeatured(e.target.checked)}
                  className="rounded border-cream-300 text-orange-600 focus:ring-orange-500"
                />
                {t('Feature on Fabric Catalog Showcase', 'ফেব্রিক ক্যাটালগে ফিচার করুন')}
              </label>
            </div>
          )}

          {activeTab === 'pricing' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-purple-950/65 mb-1">
                    {t('Price Per Gaz / Yard (৳) *', 'প্রতি গজের মূল্য (৳) *')}
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={pricePerGaz}
                    onChange={(e) => setPricePerGaz(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-cream-300 rounded-lg focus:outline-none focus:border-orange-500"
                  />
                  <p className="text-[11px] text-purple-950/60 mt-1 font-mono tabular-nums">
                    {t('Auto-computed per meter:', 'প্রতি মিটার আনুমানিক:')} ৳{computedPricePerMeter.toLocaleString()}
                  </p>
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-purple-950/65 mb-1">
                    {t('Available Stock (Gaz)', 'বর্তমান মজুত (গজ)')}
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.5"
                    value={stockGaz}
                    onChange={(e) => {
                      const val = e.target.value;
                      setStockGaz(val);
                      if (Number(val) <= 0) {
                        setInStock(false);
                      }
                    }}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-cream-300 rounded-lg focus:outline-none focus:border-orange-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-cream-200">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-purple-950/65 mb-1">
                    {t('Low-Stock Alert Threshold (Gaz)', 'লো-স্টক সতর্কতা সীমা (গজ)')}
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={lowStockThresholdGaz}
                    onChange={(e) => setLowStockThresholdGaz(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-cream-300 rounded-lg focus:outline-none focus:border-orange-500"
                  />
                </div>
                <div className="flex items-end pb-2">
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-purple-950 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={inStock}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        if (checked && (Number(stockGaz) || 0) <= 0) {
                          toast.error(
                            t(
                              'Increase Available Stock above 0 Gaz before marking In Stock.',
                              'স্টকে আছে চিহ্নিত করার আগে মজুত ০ গজের বেশি করুন।'
                            )
                          );
                          return;
                        }
                        setInStock(checked);
                      }}
                      className="rounded border-cream-300 text-orange-600 focus:ring-orange-500"
                    />
                    {t('Available for Customer Orders (In Stock)', 'কাস্টমার অর্ডারের জন্য উপলব্ধ')}
                  </label>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'specs' && (
            <div className="space-y-5">
              {/* Shared Color Library Picker */}
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-purple-950/65 mb-2">
                  {t('Pick from Shared Color Library', 'শেয়ার্ড কালার লাইব্রেরি থেকে বেছে নিন')}
                </label>
                <div className="flex flex-wrap gap-1.5 mb-3">
                  {(libraries.colors || []).filter((c) => c.active).map((col) => {
                    const activeCol = colorHex.toLowerCase() === col.hex.toLowerCase();
                    return (
                      <button
                        key={col.id}
                        type="button"
                        onClick={() => {
                          setColorHex(col.hex);
                          setColorName(col.name_en);
                          setColorNameBn(col.name_bn);
                        }}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-md border cursor-pointer ${
                          activeCol
                            ? 'bg-orange-50 border-orange-500 font-semibold text-orange-950'
                            : 'bg-white border-cream-300 text-purple-950 hover:bg-cream-100'
                        }`}
                      >
                        <span className="w-3 h-3 rounded-full border border-black/20" style={{ backgroundColor: col.hex }} />
                        {col.name_en}
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-purple-950/65 mb-1">
                      {t('Color Swatch Hex', 'রঙের কোড')}
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={colorHex}
                        onChange={(e) => setColorHex(e.target.value)}
                        className="w-9 h-9 rounded border border-cream-300 p-0.5 cursor-pointer"
                      />
                      <input
                        value={colorHex}
                        onChange={(e) => setColorHex(e.target.value)}
                        className="flex-1 px-2.5 py-2 text-xs font-mono border border-cream-300 rounded-lg"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-purple-950/65 mb-1">
                      {t('Color Name (EN)', 'রঙের নাম (ইংরেজি)')}
                    </label>
                    <input
                      value={colorName}
                      onChange={(e) => setColorName(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-cream-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-purple-950/65 mb-1">
                      {t('Color Name (BN)', 'রঙের নাম (বাংলা)')}
                    </label>
                    <input
                      value={colorNameBn}
                      onChange={(e) => setColorNameBn(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-cream-300 rounded-lg"
                    />
                  </div>
                </div>
              </div>

              {/* Technical Specs */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-3 border-t border-cream-200">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-purple-950/65 mb-1">
                    {t('Weight (GSM)', 'ওজন (GSM)')}
                  </label>
                  <input
                    type="number"
                    min={20}
                    value={weightGsm}
                    onChange={(e) => setWeightGsm(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-cream-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-purple-950/65 mb-1">
                    {t('Yarn Count', 'সুতার মান')}
                  </label>
                  <input
                    value={yarnCount}
                    onChange={(e) => setYarnCount(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-cream-300 rounded-lg"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-purple-950/65">
                      {t('Opacity / Lining', 'স্বচ্ছতা / আস্তর')}
                    </label>
                    {canOpenManage && (
                      <button
                        type="button"
                        onClick={() =>
                          setManageModal({
                            kind: 'attribute',
                            group: 'fabric_opacity',
                            title: t('Manage Opacity & Lining Options', 'স্বচ্ছতা ও আস্তর অপশন ম্যানেজ'),
                            subtitle: t(
                              'Configure opacity tiers and whether customers are recommended inner lining (Astra).',
                              'স্বচ্ছতার স্তর এবং আস্তর সুপারিশ অপশন ঠিক করুন।'
                            )
                          })
                        }
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-orange-700 hover:text-orange-800 hover:underline cursor-pointer"
                      >
                        <Settings2 className="w-3 h-3" />
                        {t('Manage', 'ম্যানেজ')}
                      </button>
                    )}
                  </div>
                  <select
                    value={opacity}
                    onChange={(e) => setOpacity(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-cream-300 rounded-lg bg-white"
                  >
                    {opacity &&
                      !opacityOptions.some((o) => o.key.toLowerCase() === opacity.toLowerCase()) && (
                        <option value={opacity}>{opacity}</option>
                      )}
                    {opacityOptions.map((o) => (
                      <option key={o.id} value={o.key}>
                        {o.name_en}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Suitable Garment Pairing */}
              <div className="pt-3 border-t border-cream-200">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-purple-950/65 mb-2">
                  {t('Best Paired With Garments', 'যেসব পোশাকের জন্য উপযোগী')}
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {garments.map((g) => {
                    const checked = suitableGarmentIds.includes(g.id);
                    return (
                      <label
                        key={g.id}
                        className={`flex items-center gap-2 px-2.5 py-2 rounded-lg border text-xs cursor-pointer ${
                          checked ? 'bg-orange-50/70 border-orange-400 text-purple-950 font-semibold' : 'bg-white border-cream-300 text-purple-950/75'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleSuitableGarment(g.id)}
                          className="rounded border-cream-300 text-orange-600"
                        />
                        <span className="truncate flex-1">{g.nameEn}</span>
                        <span className="text-[10px] font-mono uppercase text-purple-950/50 shrink-0">
                          {g.gender || 'men'}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Descriptions & Wash Care */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-cream-200">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-purple-950/65 mb-1">
                    {t('Description (EN)', 'বিবরণ (ইংরেজি)')}
                  </label>
                  <textarea
                    rows={2}
                    value={descriptionEn}
                    onChange={(e) => setDescriptionEn(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-cream-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-purple-950/65 mb-1">
                    {t('Description (BN)', 'বিবরণ (বাংলা)')}
                  </label>
                  <textarea
                    rows={2}
                    value={descriptionBn}
                    onChange={(e) => setDescriptionBn(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-cream-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-purple-950/65 mb-1">
                    {t('Wash Care (EN)', 'ধোয়ার নিয়ম (ইংরেজি)')}
                  </label>
                  <input
                    value={washCareEn}
                    onChange={(e) => setWashCareEn(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-cream-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-purple-950/65 mb-1">
                    {t('Wash Care (BN)', 'ধোয়ার নিয়ম (বাংলা)')}
                  </label>
                  <input
                    value={washCareBn}
                    onChange={(e) => setWashCareBn(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-cream-300 rounded-lg"
                  />
                </div>
              </div>
            </div>
          )}

          {activeTab === 'media' && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="border border-cream-300 rounded-lg p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-purple-950">{t('Main Fabric Photo', 'মূল কাপড়ের ছবি')}</span>
                    <div className="flex items-center gap-1.5">
                      {image && (
                        <button
                          type="button"
                          onClick={() => setImage('/images/fabrics/giza-egyptian-cotton.jpg')}
                          className="p-1 text-purple-950/60 hover:text-purple-950 hover:bg-cream-100 rounded cursor-pointer"
                          title={t('Reset to default photo', 'ডিফল্ট ছবিতে ফিরুন')}
                        >
                          <RotateCcw className="w-3 h-3" />
                        </button>
                      )}
                      <input
                        ref={mainFileRef}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => e.target.files?.[0] && handleUpload('main', e.target.files[0])}
                      />
                      <button
                        type="button"
                        disabled={uploadingField === 'main'}
                        onClick={() => mainFileRef.current?.click()}
                        className="px-2.5 py-1 text-[11px] font-semibold bg-purple-950 text-white rounded flex items-center gap-1 cursor-pointer"
                      >
                        {uploadingField === 'main' ? <Loader2 className="w-3 h-3 animate-spin" /> : <Upload className="w-3 h-3" />}
                        {t('Upload', 'আপলোড')}
                      </button>
                    </div>
                  </div>
                  <div
                    onClick={() => image && setPreviewImage({ url: image, label: t('Main Fabric Photo', 'মূল কাপড়ের ছবি') })}
                    className={`relative rounded border border-cream-200 bg-cream-50 overflow-hidden group ${image ? 'cursor-zoom-in' : ''}`}
                  >
                    <img src={image} alt="Main" className="w-full h-36 object-cover" />
                    {image && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setPreviewImage({ url: image, label: t('Main Fabric Photo', 'মূল কাপড়ের ছবি') });
                        }}
                        aria-label={t('Preview main fabric photo', 'বড় ছবি দেখুন')}
                        className="absolute bottom-2 right-2 p-1.5 rounded-lg bg-white/95 hover:bg-white text-purple-950 border border-cream-300 shadow-xs cursor-pointer"
                      >
                        <ZoomIn className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <input
                    value={image}
                    onChange={(e) => setImage(e.target.value)}
                    placeholder="Image URL"
                    className="w-full px-2.5 py-1.5 text-xs border border-cream-300 rounded"
                  />
                </div>

                <div className="border border-cream-300 rounded-lg p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-purple-950">{t('Texture Swatch Close-up', 'টেক্সচার সোয়াচ ছবি')}</span>
                    <div className="flex items-center gap-1.5">
                      {swatchImage && (
                        <button
                          type="button"
                          onClick={() => setSwatchImage('/images/fabrics/giza-egyptian-cotton.jpg')}
                          className="p-1 text-purple-950/60 hover:text-purple-950 hover:bg-cream-100 rounded cursor-pointer"
                          title={t('Reset to default swatch', 'ডিফল্ট সোয়াচে ফিরুন')}
                        >
                          <RotateCcw className="w-3 h-3" />
                        </button>
                      )}
                      <input
                        ref={swatchFileRef}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => e.target.files?.[0] && handleUpload('swatch', e.target.files[0])}
                      />
                      <button
                        type="button"
                        disabled={uploadingField === 'swatch'}
                        onClick={() => swatchFileRef.current?.click()}
                        className="px-2.5 py-1 text-[11px] font-semibold bg-purple-950 text-white rounded flex items-center gap-1 cursor-pointer"
                      >
                        {uploadingField === 'swatch' ? <Loader2 className="w-3 h-3 animate-spin" /> : <Upload className="w-3 h-3" />}
                        {t('Upload', 'আপলোড')}
                      </button>
                    </div>
                  </div>
                  <div
                    onClick={() => swatchImage && setPreviewImage({ url: swatchImage, label: t('Texture Swatch Close-up', 'টেক্সচার সোয়াচ ছবি') })}
                    className={`relative rounded border border-cream-200 bg-cream-50 overflow-hidden group ${swatchImage ? 'cursor-zoom-in' : ''}`}
                  >
                    <img src={swatchImage} alt="Swatch" className="w-full h-36 object-cover" />
                    {swatchImage && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setPreviewImage({ url: swatchImage, label: t('Texture Swatch Close-up', 'টেক্সচার সোয়াচ ছবি') });
                        }}
                        aria-label={t('Preview texture swatch', 'বড় ছবি দেখুন')}
                        className="absolute bottom-2 right-2 p-1.5 rounded-lg bg-white/95 hover:bg-white text-purple-950 border border-cream-300 shadow-xs cursor-pointer"
                      >
                        <ZoomIn className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <input
                    value={swatchImage}
                    onChange={(e) => setSwatchImage(e.target.value)}
                    placeholder="Swatch URL"
                    className="w-full px-2.5 py-1.5 text-xs border border-cream-300 rounded"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-cream-200">
                <p className="text-[11px] font-bold uppercase tracking-wider text-purple-950/60 mb-2">
                  {t('Atelier Fabric Presets', 'স্টুডিও ফেব্রিক প্রিসেট')}
                </p>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                  {FABRIC_IMAGE_PRESETS.map((p) => (
                    <button
                      key={p.url}
                      type="button"
                      onClick={() => {
                        setImage(p.url);
                        setSwatchImage(p.url);
                      }}
                      className="text-left border border-cream-300 rounded-md overflow-hidden hover:border-orange-500 cursor-pointer"
                    >
                      <img src={p.url} alt={p.name} className="w-full h-14 object-cover" />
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
            {isEditing ? t('Save Changes', 'পরিবর্তন সংরক্ষণ করুন') : t('Add Fabric', 'কাপড় যোগ করুন')}
          </button>
        </div>
      </div>
      </div>

      {/* Fabric Photo Lightbox Preview */}
      {previewImage && (
        <div
          className="fixed inset-0 z-[60] bg-purple-950/65 backdrop-blur-[2px] flex items-center justify-center p-4 overscroll-contain animate-fadeIn"
          onClick={() => setPreviewImage(null)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="w-full max-w-xl bg-white border border-cream-300 rounded-2xl overflow-hidden shadow-2xl animate-modalPop"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-cream-300 flex items-center justify-between gap-3 bg-cream-50/70">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-purple-950 truncate">
                  {nameEn.trim() || t('Fabric Photo', 'কাপড়ের ছবি')} — {previewImage.label}
                </h3>
                <p className="text-[11px] font-mono text-purple-950/60 truncate">{previewImage.url}</p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewImage(null)}
                aria-label={t('Close preview', 'প্রিভিউ বন্ধ করুন')}
                className="p-2 rounded-lg text-purple-950/60 hover:text-purple-950 hover:bg-cream-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 bg-cream-50/60 flex items-center justify-center min-h-[260px]">
              <img
                src={previewImage.url}
                alt={previewImage.label}
                referrerPolicy="no-referrer"
                className="max-h-[65dvh] max-w-full object-contain rounded-lg border border-cream-300 bg-white"
              />
            </div>
            <div className="px-5 py-3 border-t border-cream-300 bg-white flex items-center justify-end">
              <button
                type="button"
                onClick={() => setPreviewImage(null)}
                className="px-4 py-1.5 rounded-lg bg-purple-950 hover:bg-purple-900 text-white text-xs font-semibold cursor-pointer"
              >
                {t('Close', 'বন্ধ করুন')}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Inline Library Options Manager Modal */}
      {manageModal && (
        <LibraryOptionsManagerModal
          title={manageModal.title}
          subtitle={manageModal.subtitle}
          mode={manageModal.kind}
          categoryScope="fabric"
          attributeGroup={manageModal.kind === 'attribute' ? manageModal.group : undefined}
          libraries={libraries}
          usage={usage}
          canCreate={effectiveCanCreate}
          canEdit={effectiveCanEdit}
          canDelete={effectiveCanDelete}
          selectedValue={
            manageModal.kind === 'category'
              ? materialCategory
              : manageModal.group === 'fabric_pattern'
              ? pattern
              : manageModal.group === 'fabric_season'
              ? season
              : opacity
          }
          onSelectValue={(nextVal) => {
            if (manageModal.kind === 'category') {
              setMaterialCategory(nextVal);
            } else if (manageModal.group === 'fabric_pattern') {
              setPattern(nextVal);
              const found = (libraries.attributes || []).find(
                (a) => a.group === 'fabric_pattern' && a.key.toLowerCase() === nextVal.toLowerCase()
              );
              if (found) setPatternBn(found.name_bn || found.name_en);
            } else if (manageModal.group === 'fabric_season') {
              setSeason(nextVal);
              const found = (libraries.attributes || []).find(
                (a) => a.group === 'fabric_season' && a.key.toLowerCase() === nextVal.toLowerCase()
              );
              if (found) setSeasonBn(found.name_bn || found.name_en);
            } else if (manageModal.group === 'fabric_opacity') {
              setOpacity(nextVal);
            }
          }}
          onLibrariesUpdated={handleManageLibrariesUpdated}
          onClose={() => setManageModal(null)}
        />
      )}
    </ViewportPortal>
  );
};
