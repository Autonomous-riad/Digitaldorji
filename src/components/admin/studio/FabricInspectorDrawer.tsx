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

type DrawerTab = 'identity' | 'pricing' | 'garments' | 'specs' | 'media';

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

  // Admin-Only Landed Cost per Gaz
  const [buyingCostPerGaz, setBuyingCostPerGaz] = useState(
    fabric?.buyingCostPerGaz ? String(fabric.buyingCostPerGaz) : ''
  );
  const [transportCostPerGaz, setTransportCostPerGaz] = useState(
    fabric?.transportCostPerGaz ? String(fabric.transportCostPerGaz) : ''
  );
  const [packagingCostPerGaz, setPackagingCostPerGaz] = useState(
    fabric?.packagingCostPerGaz ? String(fabric.packagingCostPerGaz) : ''
  );
  const [otherCostPerGaz, setOtherCostPerGaz] = useState(
    fabric?.otherCostPerGaz ? String(fabric.otherCostPerGaz) : ''
  );
  const [costNotes, setCostNotes] = useState(fabric?.costNotes || '');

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
  const sellingPerGazNum = Math.max(0, Number(pricePerGaz) || 0);
  const buyingPerGazNum = Math.max(0, Number(buyingCostPerGaz) || 0);
  const transportPerGazNum = Math.max(0, Number(transportCostPerGaz) || 0);
  const packagingPerGazNum = Math.max(0, Number(packagingCostPerGaz) || 0);
  const otherPerGazNum = Math.max(0, Number(otherCostPerGaz) || 0);
  const totalUnitCostPerGaz =
    Math.round((buyingPerGazNum + transportPerGazNum + packagingPerGazNum + otherPerGazNum) * 100) / 100;
  const profitPerGaz = Math.round((sellingPerGazNum - totalUnitCostPerGaz) * 100) / 100;
  const marginPerGazPct =
    sellingPerGazNum > 0 ? Math.round((profitPerGaz / sellingPerGazNum) * 1000) / 10 : 0;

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

  const liveGarmentIdSet = useMemo(
    () => new Set(garments.map((g) => g.id)),
    [garments]
  );

  const validSuitableGarmentIds = useMemo(
    () => suitableGarmentIds.filter((id) => liveGarmentIdSet.has(id)),
    [suitableGarmentIds, liveGarmentIdSet]
  );

  const garmentsByGender = useMemo(() => {
    const groups: { key: 'men' | 'women' | 'kids'; label: string; items: any[] }[] = [
      { key: 'men', label: t("Men's Tailoring", 'পুরুষদের পোশাক'), items: [] },
      { key: 'women', label: t("Women's Tailoring", 'মহিলাদের পোশাক'), items: [] },
      { key: 'kids', label: t("Kids' Tailoring", 'ছোটদের পোশাক'), items: [] }
    ];
    garments.forEach((g) => {
      const normalized = g.gender === 'women' ? 'women' : g.gender === 'kids' ? 'kids' : 'men';
      const bucket = groups.find((grp) => grp.key === normalized);
      if (bucket) bucket.items.push(g);
    });
    return groups.filter((grp) => grp.items.length > 0);
  }, [garments, t]);

  const toggleSuitableGarment = (id: string) => {
    setSuitableGarmentIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const selectAllGarments = () => {
    setSuitableGarmentIds(garments.map((g) => g.id));
  };

  const clearAllGarments = () => {
    setSuitableGarmentIds([]);
  };

  const toggleGenderGroup = (groupIds: string[], allSelected: boolean) => {
    setSuitableGarmentIds((prev) => {
      if (allSelected) {
        const removeSet = new Set(groupIds);
        return prev.filter((id) => !removeSet.has(id));
      }
      const next = new Set(prev);
      groupIds.forEach((id) => next.add(id));
      return Array.from(next);
    });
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

    const costFieldsToCheck = [
      { raw: buyingCostPerGaz, label: t('Buying cost', 'ক্রয়মূল্য') },
      { raw: transportCostPerGaz, label: t('Transport cost', 'পরিবহন খরচ') },
      { raw: packagingCostPerGaz, label: t('Packaging cost', 'প্যাকেজিং খরচ') },
      { raw: otherCostPerGaz, label: t('Other cost', 'অন্যান্য খরচ') },
    ];
    for (const cf of costFieldsToCheck) {
      if (cf.raw.trim() !== '') {
        const parsed = Number(cf.raw);
        if (isNaN(parsed) || parsed < 0) {
          toast.error(`${cf.label}: ${t('must be 0 or higher', '০ বা তার বেশি হতে হবে')}`);
          setActiveTab('pricing');
          return;
        }
      }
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
        buyingCostPerGaz: buyingPerGazNum,
        transportCostPerGaz: transportPerGazNum,
        packagingCostPerGaz: packagingPerGazNum,
        otherCostPerGaz: otherPerGazNum,
        totalUnitCostPerGaz,
        costNotes: costNotes.trim(),
        stockGaz: stockNum,
        lowStockThresholdGaz: Math.max(0, Number(lowStockThresholdGaz) ?? 15),
        inStock: stockNum > 0 && inStock,
        colorName: colorName.trim() || 'Classic',
        colorNameBn: colorNameBn.trim() || colorName.trim(),
        colorHex: colorHex.trim() || '#E2E8F0',
        weightGsm: Math.max(20, Number(weightGsm) || 140),
        yarnCount: yarnCount.trim(),
        opacity,
        suitableGarmentIds: validSuitableGarmentIds,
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
    { id: 'pricing', label: t('Price, Cost & Stock', 'দাম, খরচ ও মজুত') },
    {
      id: 'garments',
      label:
        validSuitableGarmentIds.length > 0
          ? t(
              `Tailoring Clothes (${validSuitableGarmentIds.length})`,
              `সেলাইয়ের পোশাক (${validSuitableGarmentIds.length})`
            )
          : t('Tailoring Clothes', 'সেলাইয়ের পোশাক')
    },
    { id: 'specs', label: t('Color & Specs', 'রঙ ও বিবরণ') },
    { id: 'media', label: t('Media', 'ছবি') }
  ];

  return (
    <ViewportPortal onClose={onClose}>
      <div className="fixed inset-0 z-[60] flex justify-end overscroll-contain">
      <div className="fixed inset-0 bg-[#0F172A]/45 backdrop-blur-[1px]" onClick={onClose} />
      <div className="relative z-10 w-full max-w-3xl bg-[#FCFBF8] h-full flex flex-col border-l border-[#C5CBD4] shadow-2xl">
        {/* Live Preview Header */}
        <div className="px-5 py-4 border-b border-[#C5CBD4] flex items-center justify-between gap-4 bg-[#F6F4EF]">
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
                className="w-12 h-12 rounded-lg object-cover border border-[#C5CBD4] bg-[#EFECE6]"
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
                <h2 className="text-base font-bold text-[#0F172A] truncate">
                  {nameEn.trim() || (isEditing ? t('Edit Tailoring Fabric', 'কাপড় সম্পাদনা') : t('New Tailoring Fabric', 'নতুন কাপড়'))}
                </h2>
                <span className={`text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded ${inStock ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>
                  {inStock ? t('In Stock', 'মজুত আছে') : t('Out of Stock', 'স্টক শেষ')}
                </span>
              </div>
              <p className="text-xs text-[#475569] truncate font-mono tabular-nums mt-0.5">
                {sku} · {gender.toUpperCase()} · {materialCategory} · ৳{Number(pricePerGaz || 0).toLocaleString()}/gaz · {stockGaz} gaz
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-[#475569] hover:text-[#0F172A] hover:bg-[#EFECE6] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="px-5 border-b border-[#C5CBD4] flex gap-1 overflow-x-auto bg-[#FCFBF8] shrink-0">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[44px] px-3 py-3 text-xs font-semibold border-b-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                activeTab === tab.id
                  ? 'border-[#1E293B] text-[#1E293B]'
                  : 'border-transparent text-[#475569] hover:text-[#0F172A]'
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
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-[#475569] mb-1">
                    {t('Fabric Name (English) *', 'কাপড়ের নাম (ইংরেজি) *')}
                  </label>
                  <input
                    value={nameEn}
                    onChange={(e) => setNameEn(e.target.value)}
                    placeholder="e.g., Giza Egyptian Royal White Cotton"
                    className="w-full px-3 py-2 text-sm border border-[#C5CBD4] rounded-lg focus:outline-none focus:border-[#1E293B]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-[#475569] mb-1">
                    {t('Fabric Name (Bangla)', 'কাপড়ের নাম (বাংলা)')}
                  </label>
                  <input
                    value={nameBn}
                    onChange={(e) => setNameBn(e.target.value)}
                    placeholder="যেমন: গিজা ইজিপশিয়ান কটন"
                    className="w-full px-3 py-2 text-sm border border-[#C5CBD4] rounded-lg focus:outline-none focus:border-[#1E293B]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-[#475569] mb-1.5">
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
                          ? 'bg-[#1E293B] text-white border-[#1E293B]'
                          : 'bg-[#FCFBF8] text-[#334155] border-[#C5CBD4] hover:bg-[#EFECE6]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-[#475569] mb-1">
                    SKU
                  </label>
                  <input
                    value={sku}
                    onChange={(e) => setSku(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-[#C5CBD4] rounded-lg focus:outline-none focus:border-[#1E293B]"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-[#475569]">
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
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1E293B] hover:text-[#1E293B] hover:underline cursor-pointer"
                      >
                        <Settings2 className="w-3 h-3" />
                        {t('Manage', 'ম্যানেজ')}
                      </button>
                    )}
                  </div>
                  <select
                    value={materialCategory}
                    onChange={(e) => setMaterialCategory(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[#C5CBD4] rounded-lg bg-[#FCFBF8] focus:outline-none focus:border-[#1E293B]"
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
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-[#475569]">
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
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1E293B] hover:text-[#1E293B] hover:underline cursor-pointer"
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
                    className="w-full px-3 py-2 text-sm border border-[#C5CBD4] rounded-lg bg-[#FCFBF8] focus:outline-none focus:border-[#1E293B]"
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
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-[#475569] mb-1">
                    {t('Material Composition', 'উপাদান')}
                  </label>
                  <input
                    value={materialComposition}
                    onChange={(e) => setMaterialComposition(e.target.value)}
                    placeholder="100% Giza Egyptian Long-Staple Cotton"
                    className="w-full px-3 py-2 text-sm border border-[#C5CBD4] rounded-lg focus:outline-none focus:border-[#1E293B]"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-[#475569]">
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
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1E293B] hover:text-[#1E293B] hover:underline cursor-pointer"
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
                    className="w-full px-3 py-2 text-sm border border-[#C5CBD4] rounded-lg bg-[#FCFBF8] focus:outline-none focus:border-[#1E293B]"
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
                <label className="block text-[11px] font-bold uppercase tracking-wider text-[#475569] mb-1">
                  {t('Tags (comma separated)', 'ট্যাগ (কমা দিয়ে)')}
                </label>
                <input
                  value={tagsText}
                  onChange={(e) => setTagsText(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#C5CBD4] rounded-lg focus:outline-none focus:border-[#1E293B]"
                />
              </div>

              <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#0F172A] cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={featured}
                  onChange={(e) => setFeatured(e.target.checked)}
                  className="rounded border-[#C5CBD4] text-[#1E293B] focus:ring-[#1E293B]/25"
                />
                {t('Feature on Fabric Catalog Showcase', 'ফেব্রিক ক্যাটালগে ফিচার করুন')}
              </label>
            </div>
          )}

          {activeTab === 'pricing' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-[#475569] mb-1">
                    {t('Selling Price / Gaz (৳) *', 'প্রতি গজের বিক্রয়মূল্য (৳) *')}
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step="any"
                    value={pricePerGaz}
                    onChange={(e) => setPricePerGaz(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 text-sm font-mono tabular-nums border border-[#C5CBD4] rounded-lg bg-white focus:outline-none focus:border-[#1E293B]"
                  />
                  <p className="text-[11px] text-[#475569] mt-1 font-mono tabular-nums">
                    {t('Auto-computed per meter:', 'প্রতি মিটার আনুমানিক:')} ৳{computedPricePerMeter.toLocaleString()}
                  </p>
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-[#475569] mb-1">
                    {t('Available Stock (Gaz)', 'বর্তমান মজুত (গজ)')}
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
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
                    className="w-full min-h-[44px] px-3 py-2 text-sm font-mono tabular-nums border border-[#C5CBD4] rounded-lg bg-white focus:outline-none focus:border-[#1E293B]"
                  />
                </div>
              </div>

              {/* Admin-Only Buying & Landed Cost per Gaz (Mobile-First 2x2 Grid) */}
              <div className="rounded-xl border border-[#C5CBD4] bg-[#F6F4EF] p-3.5 sm:p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#0F172A]">
                      {t('Buying & Landed Cost (per Gaz)', 'ক্রয় ও আনুষঙ্গিক খরচ (প্রতি গজ)')}
                    </h3>
                    <p className="text-[11px] text-[#475569] mt-0.5">
                      {t('Admin-only · Used for accurate order profit & loss', 'শুধুমাত্র অ্যাডমিন · সঠিক লাভ-ক্ষতি হিসাবের জন্য')}
                    </p>
                  </div>
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[#475569] bg-white border border-[#DCE0E6] px-2 py-0.5 rounded shrink-0">
                    {t('Private', 'গোপন')}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-[#334155] mb-1">
                      {t('Buying / Material (৳)', 'ক্রয়মূল্য / কাপড় (৳)')}
                    </label>
                    <input
                      type="number"
                      inputMode="decimal"
                      min={0}
                      step="any"
                      placeholder="0"
                      value={buyingCostPerGaz}
                      onChange={(e) => setBuyingCostPerGaz(e.target.value)}
                      className="w-full min-h-[44px] px-3 py-2 text-sm font-mono tabular-nums bg-white border border-[#C5CBD4] rounded-lg text-[#0F172A] focus:outline-none focus:border-[#1E293B]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#334155] mb-1">
                      {t('Transport (৳)', 'পরিবহন খরচ (৳)')}
                    </label>
                    <input
                      type="number"
                      inputMode="decimal"
                      min={0}
                      step="any"
                      placeholder="0"
                      value={transportCostPerGaz}
                      onChange={(e) => setTransportCostPerGaz(e.target.value)}
                      className="w-full min-h-[44px] px-3 py-2 text-sm font-mono tabular-nums bg-white border border-[#C5CBD4] rounded-lg text-[#0F172A] focus:outline-none focus:border-[#1E293B]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#334155] mb-1">
                      {t('Packaging (৳)', 'প্যাকেজিং খরচ (৳)')}
                    </label>
                    <input
                      type="number"
                      inputMode="decimal"
                      min={0}
                      step="any"
                      placeholder="0"
                      value={packagingCostPerGaz}
                      onChange={(e) => setPackagingCostPerGaz(e.target.value)}
                      className="w-full min-h-[44px] px-3 py-2 text-sm font-mono tabular-nums bg-white border border-[#C5CBD4] rounded-lg text-[#0F172A] focus:outline-none focus:border-[#1E293B]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#334155] mb-1">
                      {t('Other Cost (৳)', 'অন্যান্য খরচ (৳)')}
                    </label>
                    <input
                      type="number"
                      inputMode="decimal"
                      min={0}
                      step="any"
                      placeholder="0"
                      value={otherCostPerGaz}
                      onChange={(e) => setOtherCostPerGaz(e.target.value)}
                      className="w-full min-h-[44px] px-3 py-2 text-sm font-mono tabular-nums bg-white border border-[#C5CBD4] rounded-lg text-[#0F172A] focus:outline-none focus:border-[#1E293B]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-[#334155] mb-1">
                    {t('Supplier / Cost Note (Optional)', 'সাপ্লায়ার / খরচের নোট (ঐচ্ছিক)')}
                  </label>
                  <input
                    type="text"
                    maxLength={300}
                    value={costNotes}
                    onChange={(e) => setCostNotes(e.target.value)}
                    placeholder={t('e.g., Islampur wholesale lot + van delivery', 'যেমন: ইসলামপুর পাইকারি + ভ্যান ভাড়া')}
                    className="w-full min-h-[42px] px-3 py-2 text-xs bg-white border border-[#C5CBD4] rounded-lg text-[#0F172A] focus:outline-none focus:border-[#1E293B]"
                  />
                </div>

                {/* Live Unit Economics Summary Strip */}
                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[#DCE0E6]">
                  <div className="bg-white border border-[#DCE0E6] rounded-lg px-2.5 py-2 min-w-0">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] truncate">
                      {t('Cost / Gaz', 'খরচ / গজ')}
                    </div>
                    <div className="text-sm font-bold font-mono tabular-nums text-[#0F172A] mt-0.5 truncate">
                      ৳{totalUnitCostPerGaz.toLocaleString()}
                    </div>
                  </div>
                  <div className="bg-white border border-[#DCE0E6] rounded-lg px-2.5 py-2 min-w-0">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] truncate">
                      {profitPerGaz >= 0 ? t('Profit / Gaz', 'লাভ / গজ') : t('Loss / Gaz', 'লোকসান / গজ')}
                    </div>
                    <div
                      className={`text-sm font-bold font-mono tabular-nums mt-0.5 truncate ${
                        totalUnitCostPerGaz <= 0
                          ? 'text-[#64748B]'
                          : profitPerGaz >= 0
                          ? 'text-emerald-700'
                          : 'text-rose-700'
                      }`}
                    >
                      {totalUnitCostPerGaz <= 0
                        ? '—'
                        : `${profitPerGaz >= 0 ? '+' : '−'}৳${Math.abs(profitPerGaz).toLocaleString()}`}
                    </div>
                  </div>
                  <div className="bg-white border border-[#DCE0E6] rounded-lg px-2.5 py-2 min-w-0">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] truncate">
                      {t('Margin', 'মার্জিন')}
                    </div>
                    <div
                      className={`text-sm font-bold font-mono tabular-nums mt-0.5 truncate ${
                        totalUnitCostPerGaz <= 0
                          ? 'text-[#64748B]'
                          : profitPerGaz >= 0
                          ? 'text-emerald-700'
                          : 'text-rose-700'
                      }`}
                    >
                      {totalUnitCostPerGaz <= 0 ? '—' : `${marginPerGazPct >= 0 ? '+' : '−'}${Math.abs(marginPerGazPct)}%`}
                    </div>
                  </div>
                </div>

                {totalUnitCostPerGaz > 0 && profitPerGaz < 0 && (
                  <p className="text-[11px] font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                    {t(
                      'Warning: Total cost per Gaz exceeds the selling price — this fabric will sell at a loss.',
                      'সতর্কতা: প্রতি গজের মোট খরচ বিক্রয়মূল্যের চেয়ে বেশি — এতে লোকসান হবে।'
                    )}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[#DCE0E6]">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-[#475569] mb-1">
                    {t('Low-Stock Alert Threshold (Gaz)', 'লো-স্টক সতর্কতা সীমা (গজ)')}
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={lowStockThresholdGaz}
                    onChange={(e) => setLowStockThresholdGaz(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#C5CBD4] rounded-lg focus:outline-none focus:border-[#1E293B]"
                  />
                </div>
                <div className="flex items-end pb-2">
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#0F172A] cursor-pointer">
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
                      className="rounded border-[#C5CBD4] text-[#1E293B] focus:ring-[#1E293B]/25"
                    />
                    {t('Available for Customer Orders (In Stock)', 'কাস্টমার অর্ডারের জন্য উপলব্ধ')}
                  </label>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'garments' && (
            <div className="space-y-5">
              {/* Live Rule Summary Banner */}
              <div className="rounded-xl border border-[#DCE0E6] bg-[#F6F4EF] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-bold text-[#0F172A] tabular-nums">
                      {validSuitableGarmentIds.length > 0
                        ? t(
                            `Restricted to ${validSuitableGarmentIds.length} cloth ${
                              validSuitableGarmentIds.length === 1 ? 'type' : 'types'
                            }`,
                            `${validSuitableGarmentIds.length}টি পোশাকের জন্য নির্ধারিত`
                          )
                        : t('All cloth types allowed (fallback)', 'সব ধরনের পোশাক প্রযোজ্য (ডিফল্ট)')}
                    </h3>
                  </div>
                  <p className="text-xs text-[#475569] mt-1 leading-relaxed">
                    {validSuitableGarmentIds.length > 0
                      ? t(
                          'When customers select this fabric, only these cloth types will appear for tailoring. This fabric will also appear only when ordering these cloth types.',
                          'গ্রাহক এই কাপড় নির্বাচন করলে কেবল নিচের নির্বাচিত পোশাকগুলো দেখাবে, এবং এই পোশাকগুলোর অর্ডারেই কাপড়টি দেখাবে।'
                        )
                      : t(
                          'No specific cloth types are selected yet. Customers can pair this fabric with any tailoring garment until you select specific ones below.',
                          'কোনো নির্দিষ্ট পোশাক বাছাই করা হয়নি। নিচে নির্দিষ্ট পোশাক নির্বাচন না করা পর্যন্ত সব পোশাকের সাথে এই কাপড়টি দেখাবে।'
                        )}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={selectAllGarments}
                    disabled={garments.length === 0 || validSuitableGarmentIds.length === garments.length}
                    className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#C5CBD4] bg-[#FCFBF8] text-[#0F172A] hover:bg-[#EFECE6] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
                  >
                    {t('Select All', 'সবগুলো')}
                  </button>
                  <button
                    type="button"
                    onClick={clearAllGarments}
                    disabled={validSuitableGarmentIds.length === 0}
                    className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#C5CBD4] bg-[#FCFBF8] text-[#334155] hover:bg-[#EFECE6] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
                  >
                    {t('Clear All', 'সব মুছুন')}
                  </button>
                </div>
              </div>

              {garmentsByGender.length === 0 ? (
                <div className="rounded-xl border border-[#DCE0E6] bg-[#FCFBF8] p-6 text-center text-xs text-[#475569]">
                  {t(
                    'No tailoring garments found in the catalog yet.',
                    'ক্যাটালগে এখনো কোনো সেলাইয়ের পোশাক পাওয়া যায়নি।'
                  )}
                </div>
              ) : (
                <div className="space-y-5">
                  {garmentsByGender.map((group) => {
                    const groupIds = group.items.map((g) => g.id);
                    const selectedCount = groupIds.filter((id) => validSuitableGarmentIds.includes(id)).length;
                    const allSelected = selectedCount === groupIds.length && groupIds.length > 0;

                    return (
                      <div key={group.key} className="space-y-2.5">
                        <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[#DCE0E6]">
                          <div className="flex items-center gap-2">
                            <span className="text-[11px] font-bold uppercase tracking-wider text-[#334155]">
                              {group.label}
                            </span>
                            <span className="text-[11px] font-mono tabular-nums text-[#64748B]">
                              {selectedCount}/{groupIds.length}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => toggleGenderGroup(groupIds, allSelected)}
                            className="text-[11px] font-semibold text-[#1E293B] hover:underline cursor-pointer"
                          >
                            {allSelected ? t('Clear', 'মুছুন') : t('Select All', 'সবগুলো')}
                          </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          {group.items.map((g) => {
                            const checked = validSuitableGarmentIds.includes(g.id);
                            const displayName = t(g.nameEn, g.nameBn || g.nameEn);
                            const gazValue = Number(g.recommendedFabricGaz ?? 2.5);

                            return (
                              <label
                                key={g.id}
                                className={`flex items-center gap-3 p-2.5 rounded-xl border transition-colors cursor-pointer ${
                                  checked
                                    ? 'bg-[#EFECE6] border-[#1E293B] text-[#0F172A]'
                                    : 'bg-[#FCFBF8] border-[#C5CBD4] text-[#334155] hover:bg-[#F6F4EF]'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleSuitableGarment(g.id)}
                                  className="rounded border-[#C5CBD4] accent-[#1E293B] shrink-0 cursor-pointer"
                                />
                                <img
                                  src={g.image || '/images/garments/executive-shirt.jpg'}
                                  alt={displayName}
                                  referrerPolicy="no-referrer"
                                  className="w-10 h-10 rounded-lg object-cover border border-[#DCE0E6] bg-[#EFECE6] shrink-0"
                                />
                                <div className="min-w-0 flex-1">
                                  <div className={`text-xs truncate ${checked ? 'font-bold text-[#0F172A]' : 'font-semibold text-[#0F172A]'}`}>
                                    {displayName}
                                  </div>
                                  <div className="text-[11px] text-[#475569] font-mono tabular-nums mt-0.5">
                                    {gazValue} {t('Gaz', 'গজ')}
                                  </div>
                                </div>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {activeTab === 'specs' && (
            <div className="space-y-5">
              {/* Shared Color Library Picker */}
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-[#475569] mb-2">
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
                            ? 'bg-[#EFECE6] border-[#1E293B] font-semibold text-[#0F172A]'
                            : 'bg-[#FCFBF8] border-[#C5CBD4] text-[#0F172A] hover:bg-[#EFECE6]'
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
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-[#475569] mb-1">
                      {t('Color Swatch Hex', 'রঙের কোড')}
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={colorHex}
                        onChange={(e) => setColorHex(e.target.value)}
                        className="w-9 h-9 rounded border border-[#C5CBD4] p-0.5 cursor-pointer"
                      />
                      <input
                        value={colorHex}
                        onChange={(e) => setColorHex(e.target.value)}
                        className="flex-1 px-2.5 py-2 text-xs font-mono border border-[#C5CBD4] rounded-lg"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-[#475569] mb-1">
                      {t('Color Name (EN)', 'রঙের নাম (ইংরেজি)')}
                    </label>
                    <input
                      value={colorName}
                      onChange={(e) => setColorName(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-[#C5CBD4] rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-[#475569] mb-1">
                      {t('Color Name (BN)', 'রঙের নাম (বাংলা)')}
                    </label>
                    <input
                      value={colorNameBn}
                      onChange={(e) => setColorNameBn(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-[#C5CBD4] rounded-lg"
                    />
                  </div>
                </div>
              </div>

              {/* Technical Specs */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-3 border-t border-[#DCE0E6]">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-[#475569] mb-1">
                    {t('Weight (GSM)', 'ওজন (GSM)')}
                  </label>
                  <input
                    type="number"
                    min={20}
                    value={weightGsm}
                    onChange={(e) => setWeightGsm(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#C5CBD4] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-[#475569] mb-1">
                    {t('Yarn Count', 'সুতার মান')}
                  </label>
                  <input
                    value={yarnCount}
                    onChange={(e) => setYarnCount(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[#C5CBD4] rounded-lg"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-[#475569]">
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
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1E293B] hover:text-[#1E293B] hover:underline cursor-pointer"
                      >
                        <Settings2 className="w-3 h-3" />
                        {t('Manage', 'ম্যানেজ')}
                      </button>
                    )}
                  </div>
                  <select
                    value={opacity}
                    onChange={(e) => setOpacity(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[#C5CBD4] rounded-lg bg-[#FCFBF8]"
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

              {/* Descriptions & Wash Care */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-[#DCE0E6]">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-[#475569] mb-1">
                    {t('Description (EN)', 'বিবরণ (ইংরেজি)')}
                  </label>
                  <textarea
                    rows={2}
                    value={descriptionEn}
                    onChange={(e) => setDescriptionEn(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-[#C5CBD4] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-[#475569] mb-1">
                    {t('Description (BN)', 'বিবরণ (বাংলা)')}
                  </label>
                  <textarea
                    rows={2}
                    value={descriptionBn}
                    onChange={(e) => setDescriptionBn(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-[#C5CBD4] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-[#475569] mb-1">
                    {t('Wash Care (EN)', 'ধোয়ার নিয়ম (ইংরেজি)')}
                  </label>
                  <input
                    value={washCareEn}
                    onChange={(e) => setWashCareEn(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-[#C5CBD4] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-[#475569] mb-1">
                    {t('Wash Care (BN)', 'ধোয়ার নিয়ম (বাংলা)')}
                  </label>
                  <input
                    value={washCareBn}
                    onChange={(e) => setWashCareBn(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-[#C5CBD4] rounded-lg"
                  />
                </div>
              </div>
            </div>
          )}

          {activeTab === 'media' && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="border border-[#C5CBD4] rounded-lg p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#0F172A]">{t('Main Fabric Photo', 'মূল কাপড়ের ছবি')}</span>
                    <div className="flex items-center gap-1.5">
                      {image && (
                        <button
                          type="button"
                          onClick={() => setImage('/images/fabrics/giza-egyptian-cotton.jpg')}
                          className="p-1 text-[#475569] hover:text-[#0F172A] hover:bg-[#EFECE6] rounded cursor-pointer"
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
                        className="px-2.5 py-1 text-[11px] font-semibold bg-[#1E293B] text-white rounded flex items-center gap-1 cursor-pointer"
                      >
                        {uploadingField === 'main' ? <Loader2 className="w-3 h-3 animate-spin" /> : <Upload className="w-3 h-3" />}
                        {t('Upload', 'আপলোড')}
                      </button>
                    </div>
                  </div>
                  <div
                    onClick={() => image && setPreviewImage({ url: image, label: t('Main Fabric Photo', 'মূল কাপড়ের ছবি') })}
                    className={`relative rounded border border-[#DCE0E6] bg-[#F6F4EF] overflow-hidden group ${image ? 'cursor-zoom-in' : ''}`}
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
                        className="absolute bottom-2 right-2 p-1.5 rounded-lg bg-white/95 hover:bg-[#FCFBF8] text-[#0F172A] border border-[#C5CBD4] shadow-xs cursor-pointer"
                      >
                        <ZoomIn className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <input
                    value={image}
                    onChange={(e) => setImage(e.target.value)}
                    placeholder="Image URL"
                    className="w-full px-2.5 py-1.5 text-xs border border-[#C5CBD4] rounded"
                  />
                </div>

                <div className="border border-[#C5CBD4] rounded-lg p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#0F172A]">{t('Texture Swatch Close-up', 'টেক্সচার সোয়াচ ছবি')}</span>
                    <div className="flex items-center gap-1.5">
                      {swatchImage && (
                        <button
                          type="button"
                          onClick={() => setSwatchImage('/images/fabrics/giza-egyptian-cotton.jpg')}
                          className="p-1 text-[#475569] hover:text-[#0F172A] hover:bg-[#EFECE6] rounded cursor-pointer"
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
                        className="px-2.5 py-1 text-[11px] font-semibold bg-[#1E293B] text-white rounded flex items-center gap-1 cursor-pointer"
                      >
                        {uploadingField === 'swatch' ? <Loader2 className="w-3 h-3 animate-spin" /> : <Upload className="w-3 h-3" />}
                        {t('Upload', 'আপলোড')}
                      </button>
                    </div>
                  </div>
                  <div
                    onClick={() => swatchImage && setPreviewImage({ url: swatchImage, label: t('Texture Swatch Close-up', 'টেক্সচার সোয়াচ ছবি') })}
                    className={`relative rounded border border-[#DCE0E6] bg-[#F6F4EF] overflow-hidden group ${swatchImage ? 'cursor-zoom-in' : ''}`}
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
                        className="absolute bottom-2 right-2 p-1.5 rounded-lg bg-white/95 hover:bg-[#FCFBF8] text-[#0F172A] border border-[#C5CBD4] shadow-xs cursor-pointer"
                      >
                        <ZoomIn className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <input
                    value={swatchImage}
                    onChange={(e) => setSwatchImage(e.target.value)}
                    placeholder="Swatch URL"
                    className="w-full px-2.5 py-1.5 text-xs border border-[#C5CBD4] rounded"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-[#DCE0E6]">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#475569] mb-2">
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
                      className="text-left border border-[#C5CBD4] rounded-md overflow-hidden hover:border-[#1E293B] cursor-pointer"
                    >
                      <img src={p.url} alt={p.name} className="w-full h-14 object-cover" />
                      <div className="px-1.5 py-1 text-[10px] font-medium text-[#0F172A] truncate">{p.name}</div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Sticky Footer */}
        <div className="px-4 sm:px-5 py-3.5 border-t border-[#C5CBD4] bg-[#F6F4EF] flex items-center justify-between gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-4 py-2 text-xs font-semibold text-[#334155] hover:text-[#0F172A] border border-[#C5CBD4] rounded-xl bg-[#FCFBF8] hover:bg-[#EFECE6] cursor-pointer whitespace-nowrap"
          >
            {t('Cancel', 'বাতিল')}
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="flex-1 sm:flex-none min-h-[44px] px-5 py-2 text-xs font-semibold bg-[#1E293B] hover:bg-[#0F172A] text-white rounded-xl flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
            {isEditing ? t('Save Changes', 'পরিবর্তন সংরক্ষণ করুন') : t('Add Fabric', 'কাপড় যোগ করুন')}
          </button>
        </div>
      </div>
      </div>

      {/* Fabric Photo Lightbox Preview */}
      {previewImage && (
        <ViewportPortal onClose={() => setPreviewImage(null)}>
          <div
            className="fixed inset-0 z-[70] bg-[#0F172A]/65 backdrop-blur-[2px] flex items-center justify-center p-4 overscroll-contain animate-fadeIn"
            onClick={() => setPreviewImage(null)}
            role="dialog"
            aria-modal="true"
          >
          <div
            className="w-full max-w-xl bg-[#FCFBF8] border border-[#C5CBD4] rounded-2xl overflow-hidden shadow-2xl animate-modalPop"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-[#C5CBD4] flex items-center justify-between gap-3 bg-[#F6F4EF]">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-[#0F172A] truncate">
                  {nameEn.trim() || t('Fabric Photo', 'কাপড়ের ছবি')} — {previewImage.label}
                </h3>
                <p className="text-[11px] font-mono text-[#475569] truncate">{previewImage.url}</p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewImage(null)}
                aria-label={t('Close preview', 'প্রিভিউ বন্ধ করুন')}
                className="p-2 rounded-lg text-[#475569] hover:text-[#0F172A] hover:bg-[#EFECE6] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 bg-[#F6F4EF] flex items-center justify-center min-h-[260px]">
              <img
                src={previewImage.url}
                alt={previewImage.label}
                referrerPolicy="no-referrer"
                className="max-h-[65dvh] max-w-full object-contain rounded-lg border border-[#C5CBD4] bg-[#FCFBF8]"
              />
            </div>
            <div className="px-5 py-3 border-t border-[#C5CBD4] bg-[#FCFBF8] flex items-center justify-end">
              <button
                type="button"
                onClick={() => setPreviewImage(null)}
                className="px-4 py-1.5 rounded-lg bg-[#1E293B] hover:bg-[#0F172A] text-white text-xs font-semibold cursor-pointer"
              >
                {t('Close', 'বন্ধ করুন')}
              </button>
            </div>
          </div>
          </div>
        </ViewportPortal>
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
