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
  Wand2,
  ZoomIn,
  Settings2,
  ExternalLink
} from 'lucide-react';
import { toast } from 'sonner';
import { ProductDepartment, ReadyMadeProduct, SizeChartEntry } from '../../../types/readyMade';
import { LibraryUsageSummary, ProductLibraries } from '../../../types/productStudio';
import { productStudioApi, uploadApi } from '../../../services/api';
import { useTailor } from '../../../context/TailorContext';
import { useAuth } from '../../../context/AuthContext';
import { useRouter } from '../../../context/RouterContext';
import { hasPermission } from '../../../utils/permissions';
import { ViewportPortal } from '../../common/ViewportPortal';
import { LibraryOptionsManagerModal } from './LibraryOptionsManagerModal';
import { NumericInput } from '../../common/NumericInput';

interface ReadyMadeInspectorDrawerProps {
  product: ReadyMadeProduct | null; // null = create new
  defaultDepartment?: ProductDepartment;
  libraries: ProductLibraries;
  usage?: LibraryUsageSummary | null;
  canCreateOptions?: boolean;
  canEditOptions?: boolean;
  canDeleteOptions?: boolean;
  onClose: () => void;
  onSaved: () => void;
  onLibraryAdded: (next: ProductLibraries, usage?: LibraryUsageSummary) => void;
}

type DrawerTab = 'identity' | 'pricing' | 'matrix' | 'designs' | 'media';

interface VariantDraft {
  id?: string;
  sku: string;
  size: string;
  color: string;
  color_code: string;
  price_adjustment: number;
  stock_quantity: number;
  low_stock_threshold: number;
  active: boolean;
}

interface ImageDraft {
  id?: string;
  image_url: string;
  alt_en: string;
  alt_bn: string;
  is_primary: boolean;
}

const READY_MADE_IMAGE_PRESETS = [
  { name: 'Classic Panjabi', url: '/images/ready-made/panjabi-front.jpg' },
  { name: 'Formal Shirt', url: '/images/ready-made/formal-shirt-front.jpg' },
  { name: 'Casual Linen Shirt', url: '/images/ready-made/casual-shirt-front.jpg' },
  { name: 'Formal Trouser', url: '/images/ready-made/formal-pant-front.jpg' },
  { name: 'Velvet Waistcoat', url: '/images/ready-made/waistcoat-front.jpg' },
  { name: 'Aligarhi Pajama', url: '/images/ready-made/pajama-front.jpg' },
  { name: 'Three-Piece Kameez', url: '/images/ready-made/three-piece-front.jpg' },
  { name: 'Contemporary Kurti', url: '/images/ready-made/kurti-front.jpg' },
  { name: 'Heritage Saree', url: '/images/ready-made/saree-front.jpg' },
  { name: 'Designer Blouse', url: '/images/ready-made/saree-blouse-front.jpg' },
  { name: 'Kids Festive Suit', url: '/images/ready-made/kids-panjabi-set-v2.jpg' }
];

const ACCESSORY_IMAGE_PRESETS = [
  { name: 'Leather Bifold Wallet', url: '/images/accessories/wallet.jpg' },
  { name: 'Leather Messenger Bag', url: '/images/accessories/messenger-bag.jpg' },
  { name: 'Formal Dress Belt', url: '/images/accessories/leather-belt.jpg' },
  { name: 'Luxury Gift Set', url: '/images/accessories/gift-set.jpg' }
];

const ACCESSORY_OPTION_CODES = ['Standard', '32', '34', '36', '38', '40', '15 inch', 'Gift Box'];

export const ReadyMadeInspectorDrawer: React.FC<ReadyMadeInspectorDrawerProps> = ({
  product,
  defaultDepartment = 'ready_made',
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
  const { navigate } = useRouter();
  const effectiveCanCreate = canCreateOptions ?? hasPermission(user, 'readyMade', 'create');
  const effectiveCanEdit = canEditOptions ?? hasPermission(user, 'readyMade', 'edit');
  const effectiveCanDelete = canDeleteOptions ?? hasPermission(user, 'readyMade', 'delete');
  const canOpenManage = effectiveCanCreate || effectiveCanEdit || effectiveCanDelete;

  const isEditing = Boolean(product?.id);
  const [department, setDepartment] = useState<ProductDepartment>(product?.department || defaultDepartment);
  const isAccessory = department === 'accessories';
  const [activeTab, setActiveTab] = useState<DrawerTab>('identity');
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [newImageUrl, setNewImageUrl] = useState('');
  const [manageCategoryOpen, setManageCategoryOpen] = useState(false);
  const [previewImage, setPreviewImage] = useState<{ url: string; alt: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const newImageUrlInputRef = useRef<HTMLInputElement>(null);
  const lastAddedSizeRowIdRef = useRef<string | null>(null);
  const lastAddedVariantRowIdRef = useRef<string | null>(null);

  const availableCategories = useMemo(
    () =>
      (libraries.categories || [])
        .filter((c) => {
          if (c.active === false) return false;
          return isAccessory
            ? c.scope === 'accessories' || c.scope === 'all'
            : c.scope === 'ready_made' || c.scope === 'all';
        })
        .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0)),
    [libraries.categories, isAccessory]
  );

  const availableDesigns = useMemo(
    () => (libraries.design_templates || []).filter((d) => d.scope === 'ready_made' || d.scope === 'all'),
    [libraries.design_templates]
  );

  // Form state
  const [nameEn, setNameEn] = useState(product?.name_en || '');
  const [nameBn, setNameBn] = useState(product?.name_bn || '');
  const [slug, setSlug] = useState(product?.slug || '');
  const [category, setCategory] = useState(
    product?.category ||
      availableCategories[0]?.name_en ||
      (defaultDepartment === 'accessories' ? 'Wallets' : 'Panjabi')
  );
  const [status, setStatus] = useState<'published' | 'draft' | 'archived'>(product?.status || 'published');
  const [featured, setFeatured] = useState(Boolean(product?.featured));
  const [descriptionEn, setDescriptionEn] = useState(product?.description_en || '');
  const [descriptionBn, setDescriptionBn] = useState(product?.description_bn || '');
  const [fabricDescription, setFabricDescription] = useState(product?.fabric_description || '');
  const [careInstructions, setCareInstructions] = useState(product?.care_instructions || '');

  const [basePrice, setBasePrice] = useState(String(product?.base_price ?? (defaultDepartment === 'accessories' ? 1450 : 1850)));
  const [salePrice, setSalePrice] = useState(product?.sale_price ? String(product.sale_price) : '');
  const [buyingCost, setBuyingCost] = useState(product?.buying_cost ? String(product.buying_cost) : '');
  const [transportCost, setTransportCost] = useState(product?.transport_cost ? String(product.transport_cost) : '');
  const [packagingCost, setPackagingCost] = useState(product?.packaging_cost ? String(product.packaging_cost) : '');
  const [otherCost, setOtherCost] = useState(product?.other_cost ? String(product.other_cost) : '');
  const [costNotes, setCostNotes] = useState(product?.cost_notes || '');
  const [deliveryDays, setDeliveryDays] = useState(product?.delivery_time_days || '24-48 hours');
  const [readyToShip, setReadyToShip] = useState(product?.ready_to_ship !== false);
  const [returnPolicyEn, setReturnPolicyEn] = useState(product?.return_policy_en || '7-day easy replacement');
  const [returnPolicyBn, setReturnPolicyBn] = useState(product?.return_policy_bn || '৭ দিনের সহজ রিপ্লেসমেন্ট');

  const [variants, setVariants] = useState<(VariantDraft & { _rowId?: string })[]>(() =>
    (product?.variants || []).map((v, idx) => ({
      _rowId: v.id || `v_${idx}_${Date.now().toString(36)}`,
      id: v.id,
      sku: v.sku,
      size: v.size,
      color: v.color,
      color_code: v.color_code || '#1E293B',
      price_adjustment: Number(v.price_adjustment) || 0,
      stock_quantity: Number(v.stock_quantity) || 0,
      low_stock_threshold: v.low_stock_threshold !== undefined ? Math.max(0, Number(v.low_stock_threshold)) : 5,
      active: v.active !== false
    }))
  );

  // Matrix Builder selections
  const [selectedSizes, setSelectedSizes] = useState<string[]>(() => {
    const existing = Array.from(new Set((product?.variants || []).map((v) => v.size)));
    if (existing.length > 0) return existing;
    return defaultDepartment === 'accessories' ? ['Standard'] : ['M', 'L', 'XL'];
  });
  const [selectedColorIds, setSelectedColorIds] = useState<string[]>(() => {
    const existingNames = new Set((product?.variants || []).map((v) => v.color.toLowerCase()));
    const matched = (libraries.colors || []).filter((c) => existingNames.has(c.name_en.toLowerCase())).map((c) => c.id);
    return matched.length > 0 ? matched : libraries.colors?.[0] ? [libraries.colors[0].id] : [];
  });
  const [defaultMatrixStock, setDefaultMatrixStock] = useState('15');

  const [sizeChart, setSizeChart] = useState<(SizeChartEntry & { _rowId?: string })[]>(() =>
    Array.isArray(product?.size_chart)
      ? product!.size_chart.map((r, idx) => ({
          ...r,
          _rowId: `sc_${idx}_${Date.now().toString(36)}`
        }))
      : []
  );

  const [customizationGroupIds, setCustomizationGroupIds] = useState<string[]>(
    product?.customization_group_ids || []
  );

  const [images, setImages] = useState<ImageDraft[]>(() => {
    if (product?.images && product.images.length > 0) {
      return [...product.images]
        .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0))
        .map((img) => ({
          id: img.id,
          image_url: img.image_url,
          alt_en: img.alt_en || product.name_en,
          alt_bn: img.alt_bn || product.name_bn,
          is_primary: Boolean(img.is_primary)
        }));
    }
    if (product?.primary_image) {
      return [{ image_url: product.primary_image, alt_en: product.name_en, alt_bn: product.name_bn, is_primary: true }];
    }
    return [];
  });

  const primaryPreviewImg = images.find((i) => i.is_primary)?.image_url || images[0]?.image_url || '';
  const basePriceNum = Math.max(0, Number(basePrice) || 0);
  const salePriceNum = salePrice.trim() ? Math.max(0, Number(salePrice) || 0) : null;
  const buyingCostNum = Math.max(0, Number(buyingCost) || 0);
  const transportCostNum = Math.max(0, Number(transportCost) || 0);
  const packagingCostNum = Math.max(0, Number(packagingCost) || 0);
  const otherCostNum = Math.max(0, Number(otherCost) || 0);
  const totalUnitCostNum =
    Math.round((buyingCostNum + transportCostNum + packagingCostNum + otherCostNum) * 100) / 100;
  const effectiveSellPrice = salePriceNum && salePriceNum < basePriceNum ? salePriceNum : basePriceNum;
  const regularProfitNum = Math.round((basePriceNum - totalUnitCostNum) * 100) / 100;
  const regularMarginPct =
    basePriceNum > 0 ? Math.round((regularProfitNum / basePriceNum) * 1000) / 10 : 0;
  const saleProfitNum =
    salePriceNum !== null && salePriceNum > 0 ? Math.round((salePriceNum - totalUnitCostNum) * 100) / 100 : null;
  const saleMarginPct =
    saleProfitNum !== null && salePriceNum && salePriceNum > 0
      ? Math.round((saleProfitNum / salePriceNum) * 1000) / 10
      : null;
  const activeUnitProfit = Math.round((effectiveSellPrice - totalUnitCostNum) * 100) / 100;
  const activeMarginPct =
    effectiveSellPrice > 0 ? Math.round((activeUnitProfit / effectiveSellPrice) * 1000) / 10 : 0;
  const discountPct =
    salePriceNum && basePriceNum > 0 && salePriceNum < basePriceNum
      ? Math.round(((basePriceNum - salePriceNum) / basePriceNum) * 100)
      : 0;

  const handleGenerateMatrix = () => {
    const chosenColors = (libraries.colors || []).filter((c) => selectedColorIds.includes(c.id));
    if (selectedSizes.length === 0 || chosenColors.length === 0) {
      toast.error(t('Select at least one size and one color.', 'অন্তত একটি সাইজ ও একটি রঙ নির্বাচন করুন।'));
      return;
    }

    const prefix = (slug || nameEn || 'PRD').replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 4) || 'PRD';
    const initialStock = Math.max(0, Number(defaultMatrixStock) || 0);
    const existingMap = new Map(variants.map((v) => [`${v.size.toLowerCase()}::${v.color.toLowerCase()}`, v]));

    const nextRows: (VariantDraft & { _rowId?: string })[] = [];
    for (const sz of selectedSizes) {
      for (const clr of chosenColors) {
        const key = `${sz.toLowerCase()}::${clr.name_en.toLowerCase()}`;
        const prev = existingMap.get(key);
        if (prev) {
          nextRows.push({
            ...prev,
            _rowId: prev._rowId || prev.id || `v_${sz}_${clr.id}_${Date.now().toString(36)}`,
            color_code: clr.hex
          });
        } else {
          nextRows.push({
            _rowId: `v_${sz}_${clr.id}_${Date.now().toString(36)}`,
            sku: `${prefix}-${sz.replace(/\s+/g, '')}-${clr.name_en.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 3)}`,
            size: sz,
            color: clr.name_en,
            color_code: clr.hex,
            price_adjustment: 0,
            stock_quantity: initialStock,
            low_stock_threshold: 5,
            active: true
          });
        }
      }
    }

    setVariants(nextRows);

    // Also auto-populate empty Size Chart rows from Shared Size Library defaults (clothes only)
    if (!isAccessory && sizeChart.length === 0) {
      const autoChart = selectedSizes.map((code, idx) => {
        const libSz = (libraries.sizes || []).find((s) => s.code === code);
        return {
          _rowId: `sc_${idx}_${Date.now().toString(36)}`,
          size: code,
          chest: libSz?.default_measurements?.chest || '',
          waist: libSz?.default_measurements?.waist || '',
          length: libSz?.default_measurements?.length || '',
          shoulder: libSz?.default_measurements?.shoulder || '',
          sleeve: libSz?.default_measurements?.sleeve || ''
        };
      });
      setSizeChart(autoChart);
    }

    toast.success(
      t(
        `Generated ${nextRows.length} Size × Color variants.`,
        `${nextRows.length} টি সাইজ × রঙ ভ্যারিয়েন্ট তৈরি হয়েছে।`
      )
    );
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const res = await uploadApi.uploadImage(file);
      const url = res?.url;
      if (url) {
        setImages((prev) => [
          ...prev,
          { image_url: url, alt_en: nameEn || 'Product Photo', alt_bn: nameBn || nameEn || 'প্রোডাক্টের ছবি', is_primary: prev.length === 0 }
        ]);
        toast.success(t('Photo uploaded to gallery.', 'ছবি গ্যালারিতে যোগ হয়েছে।'));
      }
    } catch (err: any) {
      toast.error(err?.message || 'Upload failed');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const addImageByUrl = (url: string, fromManualInput: boolean = false) => {
    const clean = url.trim();
    if (!clean) {
      if (fromManualInput) {
        newImageUrlInputRef.current?.focus();
        toast.error(t('Paste an image URL before clicking Add URL.', 'যোগ করার আগে ছবির URL দিন।'));
      }
      return;
    }
    if (images.some((i) => i.image_url === clean)) {
      if (fromManualInput) newImageUrlInputRef.current?.focus();
      toast.info(t('This photo is already in the gallery.', 'এই ছবিটি ইতিমধ্যেই গ্যালারিতে আছে।'));
      return;
    }
    setImages((prev) => [
      ...prev,
      { image_url: clean, alt_en: nameEn || 'Product Photo', alt_bn: nameBn || nameEn || 'ছবি', is_primary: prev.length === 0 }
    ]);
    if (fromManualInput) setNewImageUrl('');
  };

  const moveImage = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= images.length) return;
    setImages((prev) => {
      const copy = [...prev];
      [copy[idx], copy[target]] = [copy[target], copy[idx]];
      return copy;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nameEn.trim()) {
      setActiveTab('identity');
      toast.error(t('Product English name is required.', 'প্রোডাক্টের ইংরেজি নাম দিন।'));
      return;
    }
    if (basePriceNum <= 0) {
      setActiveTab('pricing');
      toast.error(t('Enter a valid base price.', 'সঠিক মূল্য দিন।'));
      return;
    }
    if (salePriceNum !== null && salePriceNum >= basePriceNum) {
      setActiveTab('pricing');
      toast.error(t('Sale price must be lower than base price.', 'অফার দাম মূল দামের চেয়ে কম হতে হবে।'));
      return;
    }
    const costChecks = [
      { raw: buyingCost, label: t('Buying cost', 'ক্রয়মূল্য') },
      { raw: transportCost, label: t('Transport cost', 'পরিবহন খরচ') },
      { raw: packagingCost, label: t('Packaging cost', 'প্যাকেজিং খরচ') },
      { raw: otherCost, label: t('Other cost', 'অন্যান্য খরচ') },
    ];
    for (const cc of costChecks) {
      if (cc.raw.trim() !== '') {
        const parsed = Number(cc.raw);
        if (isNaN(parsed) || parsed < 0) {
          setActiveTab('pricing');
          toast.error(`${cc.label}: ${t('must be 0 or higher.', '০ বা তার বেশি হতে হবে।')}`);
          return;
        }
      }
    }
    if (sizeChart.some((r) => !r.size.trim())) {
      setActiveTab('matrix');
      toast.error(t('Please enter a size name for every Size Chart row (or remove empty rows).', 'সাইজ চার্টের প্রতিটি সারিতে সাইজের নাম দিন অথবা খালি সারি মুছুন।'));
      return;
    }

    const cleanVariants: VariantDraft[] = variants.map(({ _rowId, ...rest }) => ({
      ...rest,
      price_adjustment: Math.max(0, Number(rest.price_adjustment) || 0),
      stock_quantity: Math.max(0, Number(rest.stock_quantity) || 0),
      low_stock_threshold: Math.max(0, Number(rest.low_stock_threshold) || 0)
    }));
    if (cleanVariants.length === 0 && status === 'published') {
      setActiveTab('matrix');
      toast.error(t('Add at least one size × color variant before publishing.', 'পাবলিশ করার আগে অন্তত একটি সাইজ × রঙ ভ্যারিয়েন্ট যোগ করুন।'));
      return;
    }

    setSaving(true);
    try {
      const matchedCat = availableCategories.find((c) => c.name_en === category);
      const cleanImages = images.map((img, i) => ({
        ...img,
        sort_order: i + 1,
        is_primary: img.is_primary || (!images.some((x) => x.is_primary) && i === 0)
      }));
      const cleanSizeChart: SizeChartEntry[] = sizeChart.map(({ _rowId, ...rest }) => rest);

      const payload: Record<string, any> = {
        department,
        name_en: nameEn.trim(),
        name_bn: nameBn.trim() || nameEn.trim(),
        slug: slug.trim() || undefined,
        category,
        category_slug: matchedCat?.slug || category.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
        status,
        featured,
        description_en: descriptionEn.trim(),
        description_bn: descriptionBn.trim(),
        fabric_description: fabricDescription.trim(),
        care_instructions: careInstructions.trim(),
        base_price: basePriceNum,
        sale_price: salePriceNum,
        buying_cost: buyingCostNum,
        transport_cost: transportCostNum,
        packaging_cost: packagingCostNum,
        other_cost: otherCostNum,
        total_unit_cost: totalUnitCostNum,
        cost_notes: costNotes.trim(),
        delivery_time_days: deliveryDays.trim() || '24-48 hours',
        ready_to_ship: readyToShip,
        return_policy_en: returnPolicyEn.trim(),
        return_policy_bn: returnPolicyBn.trim(),
        size_chart: cleanSizeChart,
        customization_group_ids: customizationGroupIds,
        primary_image:
          cleanImages.find((i) => i.is_primary)?.image_url ||
          cleanImages[0]?.image_url ||
          (isAccessory ? '/images/accessories/wallet.jpg' : '/images/ready-made/panjabi-front.jpg'),
        images: cleanImages,
        variants: cleanVariants
      };

      if (isEditing && product?.id) {
        await productStudioApi.updateReadyMadeProduct(product.id, payload);
        if (status === 'draft') {
          toast.success(
            isAccessory
              ? t('Other item saved as draft (hidden from storefront).', 'অন্যান্য পণ্য ড্রাফট হিসেবে সেভ হয়েছে (স্টোরফ্রন্ট থেকে গোপন)।')
              : t('Ready-Made product saved as draft (hidden from storefront).', 'রেডিমেড প্রোডাক্ট ড্রাফট হিসেবে সেভ হয়েছে (স্টোরফ্রন্ট থেকে গোপন)।')
          );
        } else if (status === 'archived') {
          toast.success(
            isAccessory
              ? t('Other item archived (hidden from storefront).', 'অন্যান্য পণ্য আর্কাইভ হয়েছে (স্টোরফ্রন্ট থেকে গোপন)।')
              : t('Ready-Made product archived (hidden from storefront).', 'রেডিমেড প্রোডাক্ট আর্কাইভ হয়েছে (স্টোরফ্রন্ট থেকে গোপন)।')
          );
        } else {
          toast.success(
            isAccessory
              ? t('Other item saved & live.', 'অন্যান্য পণ্য সেভ ও লাইভ হয়েছে।')
              : t('Ready-Made product saved & live.', 'রেডিমেড প্রোডাক্ট সেভ ও লাইভ হয়েছে।')
          );
        }
      } else {
        await productStudioApi.createReadyMadeProduct(payload);
        if (status === 'draft') {
          toast.success(
            isAccessory
              ? t('New other item saved as draft (hidden from storefront).', 'নতুন অন্যান্য পণ্য ড্রাফট হিসেবে সেভ হয়েছে।')
              : t('New Ready-Made product saved as draft (hidden from storefront).', 'নতুন রেডিমেড প্রোডাক্ট ড্রাফট হিসেবে সেভ হয়েছে।')
          );
        } else if (status === 'archived') {
          toast.success(
            isAccessory
              ? t('New other item created as archived.', 'নতুন অন্যান্য পণ্য আর্কাইভ হিসেবে তৈরি হয়েছে।')
              : t('New Ready-Made product created as archived.', 'নতুন রেডিমেড প্রোডাক্ট আর্কাইভ হিসেবে তৈরি হয়েছে।')
          );
        } else {
          toast.success(
            isAccessory
              ? t('New other item created & live.', 'নতুন অন্যান্য পণ্য তৈরি ও লাইভ হয়েছে।')
              : t('New Ready-Made product created & live.', 'নতুন রেডিমেড প্রোডাক্ট তৈরি ও লাইভ হয়েছে।')
          );
        }
      }
      onSaved();
      onClose();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to save product');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ViewportPortal onClose={onClose}>
      <div
        className="fixed inset-0 z-[60] flex justify-end bg-slate-950/45 backdrop-blur-[1px] overscroll-contain animate-fadeIn"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
        role="dialog"
        aria-modal="true"
      >
      <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleImageUpload} />

      <div className="w-full max-w-4xl bg-[#FCFBF8] h-full flex flex-col border-l border-[#C5CBD4] shadow-2xl">
        {/* Drawer Header + Live Preview Strip */}
        <div className="px-6 py-4 border-b border-[#C5CBD4] bg-[#F6F4EF] flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3.5 min-w-0">
            <button
              type="button"
              disabled={!primaryPreviewImg}
              onClick={() => primaryPreviewImg && setPreviewImage({ url: primaryPreviewImg, alt: nameEn || 'Product preview' })}
              className="w-12 h-12 rounded-lg bg-[#EFECE6] border border-[#C5CBD4] overflow-hidden shrink-0 flex items-center justify-center relative group cursor-pointer disabled:cursor-default"
              title={primaryPreviewImg ? t('Preview full image', 'বড় ছবি দেখুন') : undefined}
            >
              {primaryPreviewImg ? (
                <>
                  <img src={primaryPreviewImg} alt={nameEn || 'Preview'} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                  <span className="absolute inset-0 bg-slate-950/35 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                    <ZoomIn className="w-4 h-4 text-white" />
                  </span>
                </>
              ) : (
                <ImageIcon className="w-5 h-5 text-[#64748B]" />
              )}
            </button>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-[#0F172A] truncate">
                {nameEn.trim() ||
                  (isAccessory
                    ? isEditing
                      ? t('Edit Other Item', 'অন্যান্য পণ্য এডিট')
                      : t('New Other Item', 'নতুন অন্যান্য পণ্য')
                    : isEditing
                    ? t('Edit Ready-Made Product', 'প্রোডাক্ট এডিট')
                    : t('New Ready-Made Product', 'নতুন রেডিমেড প্রোডাক্ট'))}
              </h2>
              <div className="flex items-center gap-2 text-xs text-[#475569] mt-0.5 flex-wrap">
                <span>{category}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono font-semibold text-[#0F172A] tabular-nums">
                  ৳{(salePriceNum || basePriceNum).toLocaleString()}
                </span>
                {discountPct > 0 && (
                  <span className="text-emerald-700 font-semibold tabular-nums">({discountPct}% off)</span>
                )}
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{variants.length} {t('variants', 'ভ্যারিয়েন্ট')}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isEditing && product?.slug && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  navigate(isAccessory ? `/accessories/${product.slug}` : `/ready-made/${product.slug}`);
                }}
                className="px-2.5 py-1.5 text-[11px] font-semibold border border-[#C5CBD4] bg-[#FCFBF8] hover:border-[#1E293B] text-[#0F172A] rounded-lg inline-flex items-center gap-1 cursor-pointer shrink-0"
                title={t('View on Storefront', 'স্টোরফ্রন্টে দেখুন')}
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{t('Storefront', 'স্টোরফ্রন্ট')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 text-[#475569] hover:text-[#0F172A] hover:bg-[#EFECE6] rounded-lg cursor-pointer shrink-0"
              aria-label="Close drawer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Section Tabs */}
        <div className="px-6 py-2.5 border-b border-[#DCE0E6] bg-[#FCFBF8] flex items-center gap-1 overflow-x-auto shrink-0">
          {(
            [
              { id: 'identity', labelEn: 'Identity & Category', labelBn: 'পরিচিতি ও ক্যাটাগরি' },
              { id: 'pricing', labelEn: 'Price & Cost', labelBn: 'দাম ও খরচ' },
              { id: 'matrix', labelEn: `Sizes & Colors (${variants.length})`, labelBn: `সাইজ ও রঙ (${variants.length})` },
              { id: 'designs', labelEn: `Designs (${customizationGroupIds.length})`, labelBn: `ডিজাইন (${customizationGroupIds.length})` },
              { id: 'media', labelEn: `Photos (${images.length})`, labelBn: `ছবি (${images.length})` }
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[40px] px-3 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                activeTab === tab.id
                  ? 'bg-[#1E293B] text-white'
                  : 'text-[#334155] hover:bg-[#EFECE6] hover:text-[#0F172A]'
              }`}
            >
              {t(tab.labelEn, tab.labelBn)}
            </button>
          ))}
        </div>

        {/* Scrollable Form Body */}
        <form
          id="ready-made-studio-form"
          onSubmit={handleSubmit}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT') {
              e.preventDefault();
            }
          }}
          className="flex-1 overflow-y-auto px-6 py-5 space-y-5 text-xs"
        >
          {/* TAB 1: IDENTITY */}
          {activeTab === 'identity' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-semibold text-[#0F172A] mb-1">{t('Product Name (English) *', 'প্রোডাক্টের নাম (ইংরেজি) *')}</label>
                  <input
                    type="text"
                    required
                    value={nameEn}
                    onChange={(e) => setNameEn(e.target.value)}
                    placeholder={isAccessory ? 'e.g., Classic Full-Grain Bifold Wallet' : 'e.g., Royal Silk Eid Panjabi'}
                    className="w-full px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-lg text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#1E293B]/20"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#0F172A] mb-1">{t('Product Name (Bengali)', 'প্রোডাক্টের নাম (বাংলা)')}</label>
                  <input
                    type="text"
                    value={nameBn}
                    onChange={(e) => setNameBn(e.target.value)}
                    placeholder={isAccessory ? 'যেমন: ক্লাসিক ফুল-গ্রেইন লেদার ওয়ালেট' : 'যেমন: রয়্যাল সিল্ক ঈদ পাঞ্জাবি'}
                    className="w-full px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-lg text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#1E293B]/20"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div>
                  <label className="block font-semibold text-[#0F172A] mb-1">{t('Department', 'বিভাগ')}</label>
                  <select
                    value={department}
                    onChange={(e) => {
                      const nextDept = e.target.value as ProductDepartment;
                      setDepartment(nextDept);
                      const nextCats = (libraries.categories || [])
                        .filter((c) => {
                          if (c.active === false) return false;
                          return nextDept === 'accessories'
                            ? c.scope === 'accessories' || c.scope === 'all'
                            : c.scope === 'ready_made' || c.scope === 'all';
                        })
                        .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
                      if (!nextCats.some((c) => c.name_en === category)) {
                        setCategory(nextCats[0]?.name_en || (nextDept === 'accessories' ? 'Wallets' : 'Panjabi'));
                      }
                    }}
                    className="w-full px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-lg text-[#0F172A] focus:outline-none"
                  >
                    <option value="ready_made">{t('Clothes (Ready-Made)', 'পোশাক (রেডিমেড)')}</option>
                    <option value="accessories">{t('Others', 'অন্যান্য')}</option>
                  </select>
                </div>
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="block font-semibold text-[#0F172A]">{t('Category (Shared Library)', 'ক্যাটাগরি')}</label>
                    {canOpenManage && (
                      <button
                        type="button"
                        onClick={() => setManageCategoryOpen(true)}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1E293B] hover:text-[#1E293B] hover:underline cursor-pointer"
                      >
                        <Settings2 className="w-3 h-3" />
                        {t('Manage', 'ম্যানেজ')}
                      </button>
                    )}
                  </div>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-lg text-[#0F172A] focus:outline-none"
                  >
                    {availableCategories.map((c) => (
                      <option key={c.id} value={c.name_en}>{c.name_en}</option>
                    ))}
                    {!availableCategories.some((c) => c.name_en === category) && category && (
                      <option value={category}>{category}</option>
                    )}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-[#0F172A] mb-1">{t('URL Slug', 'ইউআরএল স্লাগ')}</label>
                  <input
                    type="text"
                    value={slug}
                    onChange={(e) => setSlug(e.target.value)}
                    placeholder="auto-generated-from-name"
                    className="w-full px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-lg font-mono text-[11px] text-[#0F172A] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#0F172A] mb-1">{t('Storefront Status', 'স্ট্যাটাস')}</label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as any)}
                    className="w-full px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-lg text-[#0F172A] focus:outline-none"
                  >
                    <option value="published">{t('Published (Live)', 'পাবলিশড (লাইভ)')}</option>
                    <option value="draft">{t('Draft (Hidden)', 'ড্রাফট (লুকানো)')}</option>
                    <option value="archived">{t('Archived', 'আর্কাইভ')}</option>
                  </select>
                </div>
              </div>

              <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={featured}
                  onChange={(e) => setFeatured(e.target.checked)}
                  className="rounded border-[#94A3B8] text-[#0F172A]"
                />
                <span className="font-medium text-[#0F172A]">{t('Feature this product on Storefront highlights', 'স্টোরফ্রন্ট ফিচার্ড তালিকায় দেখান')}</span>
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[#DCE0E6]">
                <div>
                  <label className="block font-semibold text-[#0F172A] mb-1">{t('Description (English)', 'বিবরণ (ইংরেজি)')}</label>
                  <textarea
                    rows={3}
                    value={descriptionEn}
                    onChange={(e) => setDescriptionEn(e.target.value)}
                    className="w-full px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-lg text-[#0F172A] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#0F172A] mb-1">{t('Description (Bengali)', 'বিবরণ (বাংলা)')}</label>
                  <textarea
                    rows={3}
                    value={descriptionBn}
                    onChange={(e) => setDescriptionBn(e.target.value)}
                    className="w-full px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-lg text-[#0F172A] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-semibold text-[#0F172A] mb-1">
                    {isAccessory ? t('Material & Craft Notes', 'উপাদান ও কারুকাজের বিবরণ') : t('Fabric & Material Notes', 'কাপড়ের বিবরণ')}
                  </label>
                  <input
                    type="text"
                    value={fabricDescription}
                    onChange={(e) => setFabricDescription(e.target.value)}
                    placeholder={
                      isAccessory
                        ? 'e.g., Full-grain cowhide leather, brushed brass hardware'
                        : 'e.g., 100% Pure Egyptian Cotton, Breathable'
                    }
                    className="w-full px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-lg text-[#0F172A] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#0F172A] mb-1">
                    {isAccessory ? t('Care Instructions', 'যত্নের নির্দেশনা') : t('Wash & Care Instructions', 'ধোয়া ও যত্নের নির্দেশনা')}
                  </label>
                  <input
                    type="text"
                    value={careInstructions}
                    onChange={(e) => setCareInstructions(e.target.value)}
                    placeholder={
                      isAccessory
                        ? 'e.g., Wipe with soft dry cloth; condition leather quarterly'
                        : 'e.g., Dry clean or gentle cold wash'
                    }
                    className="w-full px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-lg text-[#0F172A] focus:outline-none"
                  />
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: PRICING & POLICIES */}
          {activeTab === 'pricing' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#0F172A] mb-1">{t('Base Price (৳) *', 'মূল দাম (৳) *')}</label>
                  <input
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step="any"
                    required
                    value={basePrice}
                    onChange={(e) => setBasePrice(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-lg font-mono tabular-nums text-[#0F172A] focus:outline-none focus:border-[#1E293B]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#0F172A] mb-1">{t('Sale Price (৳)', 'অফার দাম (৳)')}</label>
                  <input
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step="any"
                    value={salePrice}
                    onChange={(e) => setSalePrice(e.target.value)}
                    placeholder={t('Optional', 'ঐচ্ছিক')}
                    className="w-full min-h-[44px] px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-lg font-mono tabular-nums text-[#0F172A] focus:outline-none focus:border-[#1E293B]"
                  />
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <label className="block text-xs font-semibold text-[#0F172A] mb-1">{t('Delivery Lead Time', 'ডেলিভারি সময়')}</label>
                  <input
                    type="text"
                    value={deliveryDays}
                    onChange={(e) => setDeliveryDays(e.target.value)}
                    placeholder="e.g., 24-48 hours"
                    className="w-full min-h-[44px] px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-lg text-[#0F172A] focus:outline-none focus:border-[#1E293B]"
                  />
                </div>
              </div>

              {/* Admin-Only Buying & Landed Cost per Unit (Mobile-First 2x2 Grid) */}
              <div className="rounded-xl border border-[#C5CBD4] bg-[#F6F4EF] p-3.5 sm:p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#0F172A]">
                      {isAccessory
                        ? t('Buying & Landed Cost (per Item)', 'ক্রয় ও আনুষঙ্গিক খরচ (প্রতি পিস)')
                        : t('Buying & Landed Cost (per Piece)', 'ক্রয় ও আনুষঙ্গিক খরচ (প্রতি পিস)')}
                    </h3>
                    <p className="text-[11px] text-[#475569] mt-0.5">
                      {t('Admin-only · Auto-locked on orders for Profit & Loss', 'শুধুমাত্র অ্যাডমিন · অর্ডারে স্বয়ংক্রিয়ভাবে লক হয়ে লাভ-ক্ষতি হিসাব হয়')}
                    </p>
                  </div>
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[#475569] bg-white border border-[#DCE0E6] px-2 py-0.5 rounded shrink-0">
                    {t('Private', 'গোপন')}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-[#334155] mb-1">
                      {t('Buying / Material (৳)', 'ক্রয়মূল্য (৳)')}
                    </label>
                    <input
                      type="number"
                      inputMode="decimal"
                      min={0}
                      step="any"
                      placeholder="0"
                      value={buyingCost}
                      onChange={(e) => setBuyingCost(e.target.value)}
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
                      value={transportCost}
                      onChange={(e) => setTransportCost(e.target.value)}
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
                      value={packagingCost}
                      onChange={(e) => setPackagingCost(e.target.value)}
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
                      value={otherCost}
                      onChange={(e) => setOtherCost(e.target.value)}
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
                    placeholder={t('e.g., Wholesale vendor + gift box + courier', 'যেমন: পাইকারি সাপ্লায়ার + বক্স + কুরিয়ার')}
                    className="w-full min-h-[42px] px-3 py-2 text-xs bg-white border border-[#C5CBD4] rounded-lg text-[#0F172A] focus:outline-none focus:border-[#1E293B]"
                  />
                </div>

                {/* Live Unit Economics Strip */}
                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[#DCE0E6]">
                  <div className="bg-white border border-[#DCE0E6] rounded-lg px-2.5 py-2 min-w-0">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] truncate">
                      {t('Unit Cost', 'প্রতি পিস খরচ')}
                    </div>
                    <div className="text-sm font-bold font-mono tabular-nums text-[#0F172A] mt-0.5 truncate">
                      ৳{totalUnitCostNum.toLocaleString()}
                    </div>
                  </div>
                  <div className="bg-white border border-[#DCE0E6] rounded-lg px-2.5 py-2 min-w-0">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] truncate">
                      {activeUnitProfit >= 0 ? t('Est. Profit', 'আনু. লাভ') : t('Est. Loss', 'লোকসান')}
                    </div>
                    <div
                      className={`text-sm font-bold font-mono tabular-nums mt-0.5 truncate ${
                        totalUnitCostNum <= 0
                          ? 'text-[#64748B]'
                          : activeUnitProfit >= 0
                          ? 'text-emerald-700'
                          : 'text-rose-700'
                      }`}
                    >
                      {totalUnitCostNum <= 0
                        ? '—'
                        : `${activeUnitProfit >= 0 ? '+' : '−'}৳${Math.abs(activeUnitProfit).toLocaleString()}`}
                    </div>
                  </div>
                  <div className="bg-white border border-[#DCE0E6] rounded-lg px-2.5 py-2 min-w-0">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] truncate">
                      {t('Margin', 'মার্জিন')}
                    </div>
                    <div
                      className={`text-sm font-bold font-mono tabular-nums mt-0.5 truncate ${
                        totalUnitCostNum <= 0
                          ? 'text-[#64748B]'
                          : activeUnitProfit >= 0
                          ? 'text-emerald-700'
                          : 'text-rose-700'
                      }`}
                    >
                      {totalUnitCostNum <= 0
                        ? '—'
                        : `${activeMarginPct >= 0 ? '+' : '−'}${Math.abs(activeMarginPct)}%`}
                    </div>
                  </div>
                </div>

                {totalUnitCostNum > 0 && saleProfitNum !== null && salePriceNum !== null && salePriceNum < basePriceNum && (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums bg-white border border-[#DCE0E6] rounded-lg px-3 py-1.5 text-[#334155]">
                    <span>
                      {t('Regular price profit:', 'মূল দামে লাভ:')}{' '}
                      <strong className={regularProfitNum >= 0 ? 'text-emerald-700' : 'text-rose-700'}>
                        {regularProfitNum >= 0 ? '+' : '−'}৳{Math.abs(regularProfitNum).toLocaleString()} ({regularMarginPct}%)
                      </strong>
                    </span>
                    <span>
                      {t('Sale price:', 'অফার দামে:')}{' '}
                      <strong className={saleProfitNum >= 0 ? 'text-emerald-700' : 'text-rose-700'}>
                        {saleProfitNum >= 0 ? '+' : '−'}৳{Math.abs(saleProfitNum).toLocaleString()} ({saleMarginPct}%)
                      </strong>
                    </span>
                  </div>
                )}

                {totalUnitCostNum > 0 && activeUnitProfit < 0 && (
                  <p className="text-[11px] font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                    {t(
                      'Warning: Total unit cost exceeds the active selling price — this item will sell at a loss.',
                      'সতর্কতা: প্রতি পিসের মোট খরচ বিক্রয়মূল্যের চেয়ে বেশি — এতে লোকসান হবে।'
                    )}
                  </p>
                )}
              </div>

              <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={readyToShip}
                  onChange={(e) => setReadyToShip(e.target.checked)}
                  className="rounded border-[#94A3B8] text-[#0F172A]"
                />
                <span className="font-medium text-[#0F172A]">{t('Ready to Ship immediately from stock', 'স্টক থেকে দ্রুত ডেলিভারির জন্য প্রস্তুত')}</span>
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-[#DCE0E6]">
                <div>
                  <label className="block font-semibold text-[#0F172A] mb-1">{t('Return Policy (English)', 'রিটার্ন পলিসি (ইংরেজি)')}</label>
                  <input
                    type="text"
                    value={returnPolicyEn}
                    onChange={(e) => setReturnPolicyEn(e.target.value)}
                    className="w-full px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-lg text-[#0F172A] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#0F172A] mb-1">{t('Return Policy (Bengali)', 'রিটার্ন পলিসি (বাংলা)')}</label>
                  <input
                    type="text"
                    value={returnPolicyBn}
                    onChange={(e) => setReturnPolicyBn(e.target.value)}
                    className="w-full px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-lg text-[#0F172A] focus:outline-none"
                  />
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: SIZES & COLORS MATRIX + SIZE CHART */}
          {activeTab === 'matrix' && (
            <div className="space-y-6">
              {/* Matrix Generator */}
              <div className="p-4 rounded-xl bg-[#F6F4EF] border border-[#C5CBD4] space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-[#0F172A]">{t('One-Click Variant Matrix Generator', 'এক ক্লিকে সাইজ ও রঙ ভ্যারিয়েন্ট জেনারেটর')}</h3>
                    <p className="text-[11px] text-[#475569]">
                      {t('Pick sizes & colors from your Shared Libraries to generate all SKU rows.', 'শেয়ার্ড লাইব্রেরি থেকে সাইজ ও রঙ নির্বাচন করে সব SKU তৈরি করুন।')}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={0}
                      value={defaultMatrixStock}
                      onChange={(e) => setDefaultMatrixStock(e.target.value)}
                      className="w-20 px-2.5 py-1.5 bg-[#FCFBF8] border border-[#C5CBD4] rounded-lg font-mono text-xs tabular-nums"
                      title={t('Default stock per new variant', 'ডিফল্ট স্টক')}
                    />
                    <button
                      type="button"
                      onClick={handleGenerateMatrix}
                      className="px-3.5 py-1.5 bg-[#1E293B] hover:bg-[#0F172A] text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <Wand2 className="w-3.5 h-3.5" />
                      <span>{t('Generate Matrix', 'ম্যাট্রিক্স তৈরি')}</span>
                    </button>
                  </div>
                </div>

                {/* Size / Option Pickers */}
                <div>
                  <span className="block text-[11px] font-semibold text-[#334155] mb-1.5">
                    {isAccessory ? t('1. Select Size / Option', '১. সাইজ বা অপশন বেছে নিন') : t('1. Select Sizes', '১. সাইজ বেছে নিন')}
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {(isAccessory
                      ? Array.from(
                          new Set([
                            ...ACCESSORY_OPTION_CODES,
                            ...(libraries.sizes || []).filter((s) => s.active !== false).map((s) => s.code)
                          ])
                        )
                      : (libraries.sizes || []).filter((s) => s.active !== false).map((s) => s.code)
                    ).map((code) => {
                      const active = selectedSizes.includes(code);
                      return (
                        <button
                          key={code}
                          type="button"
                          onClick={() =>
                            setSelectedSizes((prev) =>
                              prev.includes(code) ? prev.filter((x) => x !== code) : [...prev, code]
                            )
                          }
                          className={`px-2.5 py-1 rounded-md text-xs font-mono font-semibold border transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#1E293B] text-white border-[#1E293B]'
                              : 'bg-[#FCFBF8] text-[#0F172A] border-[#C5CBD4] hover:bg-[#EFECE6]'
                          }`}
                        >
                          {code}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Color Pickers */}
                <div>
                  <span className="block text-[11px] font-semibold text-[#334155] mb-1.5">{t('2. Select Colors', '২. রঙ বেছে নিন')}</span>
                  <div className="flex flex-wrap gap-1.5">
                    {(libraries.colors || []).filter((c) => c.active !== false).map((clr) => {
                      const active = selectedColorIds.includes(clr.id);
                      return (
                        <button
                          key={clr.id}
                          type="button"
                          onClick={() =>
                            setSelectedColorIds((prev) =>
                              prev.includes(clr.id) ? prev.filter((x) => x !== clr.id) : [...prev, clr.id]
                            )
                          }
                          className={`px-2.5 py-1 rounded-md text-xs font-medium border flex items-center gap-1.5 transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#1E293B] text-white border-[#1E293B]'
                              : 'bg-[#FCFBF8] text-[#0F172A] border-[#C5CBD4] hover:bg-[#EFECE6]'
                          }`}
                        >
                          <span className="w-3 h-3 rounded-sm border border-black/20 shrink-0" style={{ backgroundColor: clr.hex }} />
                          <span>{clr.name_en}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Editable Variants Table */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-[#0F172A]">
                    {t('Active Variants & Per-Variant Pricing / Stock', 'ভ্যারিয়েন্ট তালিকা, দাম সমন্বয় ও স্টক')} ({variants.length})
                  </h4>
                  <button
                    type="button"
                    onClick={() => {
                      const newId = `v_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
                      lastAddedVariantRowIdRef.current = newId;
                      setVariants((prev) => [
                        ...prev,
                        {
                          _rowId: newId,
                          sku: `SKU-${Date.now().toString(36).slice(-4).toUpperCase()}`,
                          size: isAccessory ? 'Standard' : 'M',
                          color: 'Custom',
                          color_code: '#1B2A4A',
                          price_adjustment: 0,
                          stock_quantity: 10,
                          low_stock_threshold: 5,
                          active: true
                        }
                      ]);
                    }}
                    className="px-2.5 py-1 bg-[#EFECE6] hover:bg-[#EFECE6] text-[#0F172A] rounded-lg text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    <span>{t('Add Row', 'সারি যোগ')}</span>
                  </button>
                </div>

                {variants.length === 0 ? (
                  <p className="p-6 text-center border border-dashed border-[#C5CBD4] rounded-xl text-[#475569]">
                    {t('Select sizes and colors above and click Generate Matrix.', 'উপরে সাইজ ও রঙ সিলেক্ট করে ম্যাট্রিক্স তৈরি করুন।')}
                  </p>
                ) : (
                  <>
                    {/* Mobile Variant Cards */}
                    <div className="md:hidden space-y-2.5">
                      {variants.map((v, idx) => {
                        const rowKey = v._rowId || v.id || String(idx);
                        return (
                          <div
                            key={rowKey}
                            className={`p-3.5 border border-[#DCE0E6] bg-[#FCFBF8] rounded-xl space-y-2.5 ${!v.active ? 'opacity-65' : ''}`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <input
                                  type="color"
                                  value={v.color_code}
                                  onChange={(e) => setVariants((prev) => prev.map((x, i) => (i === idx ? { ...x, color_code: e.target.value } : x)))}
                                  className="w-7 h-7 rounded border border-[#C5CBD4] cursor-pointer p-0 bg-[#FCFBF8] shrink-0"
                                />
                                <input
                                  type="text"
                                  value={v.size}
                                  placeholder={t('Size', 'সাইজ')}
                                  onChange={(e) => setVariants((prev) => prev.map((x, i) => (i === idx ? { ...x, size: e.target.value } : x)))}
                                  className="w-16 min-h-[38px] px-2 py-1 bg-[#F6F4EF] border border-[#C5CBD4] rounded-lg font-mono text-xs text-[#0F172A]"
                                />
                                <input
                                  type="text"
                                  value={v.color}
                                  placeholder={t('Color', 'রঙ')}
                                  onChange={(e) => setVariants((prev) => prev.map((x, i) => (i === idx ? { ...x, color: e.target.value } : x)))}
                                  className="flex-1 min-w-0 min-h-[38px] px-2 py-1 bg-[#F6F4EF] border border-[#C5CBD4] rounded-lg text-xs text-[#0F172A]"
                                />
                              </div>
                              <button
                                type="button"
                                onClick={() => setVariants((prev) => prev.filter((_, i) => i !== idx))}
                                aria-label={t('Remove variant', 'ভ্যারিয়েন্ট মুছুন')}
                                className="min-w-[38px] min-h-[38px] flex items-center justify-center text-rose-600 bg-rose-50 hover:bg-rose-100 rounded-lg cursor-pointer shrink-0"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                              <div>
                                <label className="block text-[10px] text-[#475569] mb-0.5">SKU</label>
                                <input
                                  type="text"
                                  value={v.sku}
                                  onChange={(e) => setVariants((prev) => prev.map((x, i) => (i === idx ? { ...x, sku: e.target.value } : x)))}
                                  className="w-full min-h-[38px] px-2 py-1 bg-[#F6F4EF] border border-[#C5CBD4] rounded-lg font-mono text-[11px] text-[#0F172A]"
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] text-[#475569] mb-0.5">{t('Price +/- (৳)', 'দাম (+/-)')}</label>
                                <NumericInput
                                  min={0}
                                  value={v.price_adjustment}
                                  onValueChange={(val) => setVariants((prev) => prev.map((x, i) => (i === idx ? { ...x, price_adjustment: val } : x)))}
                                  className="w-full min-h-[38px] px-2 py-1 bg-[#F6F4EF] border border-[#C5CBD4] rounded-lg font-mono tabular-nums text-xs text-[#0F172A]"
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] text-[#475569] mb-0.5">{t('Stock', 'স্টক')}</label>
                                <NumericInput
                                  min={0}
                                  value={v.stock_quantity}
                                  onValueChange={(val) => setVariants((prev) => prev.map((x, i) => (i === idx ? { ...x, stock_quantity: val } : x)))}
                                  className="w-full min-h-[38px] px-2 py-1 bg-[#F6F4EF] border border-[#C5CBD4] rounded-lg font-mono tabular-nums text-xs text-[#0F172A]"
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] text-[#475569] mb-0.5">{t('Low Alert', 'সতর্ক সীমা')}</label>
                                <NumericInput
                                  min={0}
                                  value={v.low_stock_threshold}
                                  onValueChange={(val) => setVariants((prev) => prev.map((x, i) => (i === idx ? { ...x, low_stock_threshold: val } : x)))}
                                  className="w-full min-h-[38px] px-2 py-1 bg-[#F6F4EF] border border-[#C5CBD4] rounded-lg font-mono tabular-nums text-xs text-[#0F172A]"
                                />
                              </div>
                            </div>
                            <label className="inline-flex items-center gap-2 text-xs font-medium text-[#0F172A] cursor-pointer">
                              <input
                                type="checkbox"
                                checked={v.active}
                                onChange={(e) => setVariants((prev) => prev.map((x, i) => (i === idx ? { ...x, active: e.target.checked } : x)))}
                                className="rounded border-[#C5CBD4] accent-[#1E293B] cursor-pointer"
                              />
                              {t('Active variant', 'সচল ভ্যারিয়েন্ট')}
                            </label>
                          </div>
                        );
                      })}
                    </div>

                    {/* Desktop Variant Table */}
                    <div className="hidden md:block border border-[#DCE0E6] rounded-xl overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-[#F6F4EF] border-b border-[#DCE0E6] text-[11px] text-[#475569]">
                            <th className="py-2 px-3">{t('Size', 'সাইজ')}</th>
                            <th className="py-2 px-3">{t('Color', 'রঙ')}</th>
                            <th className="py-2 px-3">SKU</th>
                            <th className="py-2 px-3">{t('Price +/- (৳)', 'দাম (+/-)')}</th>
                            <th className="py-2 px-3">{t('Stock', 'স্টক')}</th>
                            <th className="py-2 px-3">{t('Low Alert', 'সতর্ক সীমা')}</th>
                            <th className="py-2 px-2 text-center">{t('Active', 'সচল')}</th>
                            <th className="py-2 px-2"></th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#DCE0E6]">
                          {variants.map((v, idx) => {
                            const rowKey = v._rowId || v.id || String(idx);
                            return (
                              <tr key={rowKey} className={!v.active ? 'opacity-60 bg-[#F6F4EF]/50' : ''}>
                                <td className="py-1.5 px-2">
                                  <input
                                    ref={(el) => {
                                      if (el && lastAddedVariantRowIdRef.current === rowKey) {
                                        el.focus();
                                        el.select();
                                        lastAddedVariantRowIdRef.current = null;
                                      }
                                    }}
                                    type="text"
                                    value={v.size}
                                    onChange={(e) => setVariants((prev) => prev.map((x, i) => (i === idx ? { ...x, size: e.target.value } : x)))}
                                    className="w-16 px-2 py-1 bg-[#F6F4EF] border border-[#C5CBD4] rounded-lg font-mono text-xs text-[#0F172A]"
                                  />
                                </td>
                                <td className="py-1.5 px-2">
                                  <div className="flex items-center gap-1.5">
                                    <input
                                      type="color"
                                      value={v.color_code}
                                      onChange={(e) => setVariants((prev) => prev.map((x, i) => (i === idx ? { ...x, color_code: e.target.value } : x)))}
                                      className="w-6 h-6 rounded border border-[#C5CBD4] cursor-pointer p-0 bg-[#FCFBF8] shrink-0"
                                    />
                                    <input
                                      type="text"
                                      value={v.color}
                                      onChange={(e) => setVariants((prev) => prev.map((x, i) => (i === idx ? { ...x, color: e.target.value } : x)))}
                                      className="w-24 px-2 py-1 bg-[#F6F4EF] border border-[#C5CBD4] rounded-lg text-xs text-[#0F172A]"
                                    />
                                  </div>
                                </td>
                                <td className="py-1.5 px-2">
                                  <input
                                    type="text"
                                    value={v.sku}
                                    onChange={(e) => setVariants((prev) => prev.map((x, i) => (i === idx ? { ...x, sku: e.target.value } : x)))}
                                    className="w-28 px-2 py-1 bg-[#F6F4EF] border border-[#C5CBD4] rounded-lg font-mono text-[11px] text-[#0F172A]"
                                  />
                                </td>
                                <td className="py-1.5 px-2">
                                  <NumericInput
                                    min={0}
                                    value={v.price_adjustment}
                                    onValueChange={(val) => setVariants((prev) => prev.map((x, i) => (i === idx ? { ...x, price_adjustment: val } : x)))}
                                    className="w-18 px-2 py-1 bg-[#F6F4EF] border border-[#C5CBD4] rounded-lg font-mono tabular-nums text-xs text-[#0F172A]"
                                  />
                                </td>
                                <td className="py-1.5 px-2">
                                  <NumericInput
                                    min={0}
                                    value={v.stock_quantity}
                                    onValueChange={(val) => setVariants((prev) => prev.map((x, i) => (i === idx ? { ...x, stock_quantity: val } : x)))}
                                    className="w-16 px-2 py-1 bg-[#F6F4EF] border border-[#C5CBD4] rounded-lg font-mono tabular-nums text-xs text-[#0F172A]"
                                  />
                                </td>
                                <td className="py-1.5 px-2">
                                  <NumericInput
                                    min={0}
                                    value={v.low_stock_threshold}
                                    onValueChange={(val) => setVariants((prev) => prev.map((x, i) => (i === idx ? { ...x, low_stock_threshold: val } : x)))}
                                    className="w-16 px-2 py-1 bg-[#F6F4EF] border border-[#C5CBD4] rounded-lg font-mono tabular-nums text-xs text-[#0F172A]"
                                  />
                                </td>
                                <td className="py-1.5 px-2 text-center">
                                  <input
                                    type="checkbox"
                                    checked={v.active}
                                    onChange={(e) => setVariants((prev) => prev.map((x, i) => (i === idx ? { ...x, active: e.target.checked } : x)))}
                                    aria-label={t('Variant active', 'ভ্যারিয়েন্ট সচল')}
                                    className="rounded border-[#C5CBD4] accent-[#1E293B] cursor-pointer"
                                  />
                                </td>
                                <td className="py-1.5 px-2 text-right">
                                  <button
                                    type="button"
                                    onClick={() => setVariants((prev) => prev.filter((_, i) => i !== idx))}
                                    className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </div>

              {/* Editable Size Chart */}
              <div className="pt-4 border-t border-[#DCE0E6] space-y-2">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-[#0F172A]">{t('Product Size Chart (Storefront Table)', 'সাইজ চার্ট')}</h4>
                  <button
                    type="button"
                    onClick={() => {
                      const newId = `sc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
                      lastAddedSizeRowIdRef.current = newId;
                      setSizeChart((prev) => [...prev, { _rowId: newId, size: '', chest: '', waist: '', length: '', shoulder: '', sleeve: '' }]);
                    }}
                    className="px-2.5 py-1 bg-[#EFECE6] hover:bg-[#EFECE6] text-[#0F172A] rounded-lg text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    <span>{t('Add Size Row', 'সাইজ রো যোগ')}</span>
                  </button>
                </div>
                {sizeChart.length > 0 && (
                  <div className="border border-[#C5CBD4] rounded-xl overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-[#F6F4EF] border-b border-[#C5CBD4] text-[11px] text-[#334155]">
                          <th className="py-2 px-2">Size</th>
                          <th className="py-2 px-2">Chest</th>
                          <th className="py-2 px-2">Waist</th>
                          <th className="py-2 px-2">Length</th>
                          <th className="py-2 px-2">Shoulder</th>
                          <th className="py-2 px-2">Sleeve</th>
                          <th className="py-2 px-2"></th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#DCE0E6]">
                        {sizeChart.map((row, idx) => {
                          const rowKey = row._rowId || String(idx);
                          return (
                          <tr key={rowKey}>
                            {(['size', 'chest', 'waist', 'length', 'shoulder', 'sleeve'] as const).map((field) => (
                              <td key={field} className="p-1.5">
                                <input
                                  ref={(el) => {
                                    if (el && field === 'size' && lastAddedSizeRowIdRef.current === rowKey) {
                                      el.focus();
                                      lastAddedSizeRowIdRef.current = null;
                                    }
                                  }}
                                  type="text"
                                  value={(row as any)[field] || ''}
                                  placeholder={field === 'size' ? 'S/M/L...' : undefined}
                                  onChange={(e) =>
                                    setSizeChart((prev) => prev.map((r, i) => (i === idx ? { ...r, [field]: e.target.value } : r)))
                                  }
                                  className="w-full px-2 py-1 bg-[#F6F4EF] border border-[#C5CBD4] rounded font-mono text-[11px]"
                                />
                              </td>
                            ))}
                            <td className="p-1.5 text-right">
                              <button
                                type="button"
                                onClick={() => setSizeChart((prev) => prev.filter((_, i) => i !== idx))}
                                className="p-1 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 4: DESIGNS & CUSTOMIZATION GROUPS */}
          {activeTab === 'designs' && (
            <div className="space-y-4">
              <div>
                <h3 className="text-sm font-bold text-[#0F172A]">{t('Attach Design & Customization Groups', 'ডিজাইন ও কাস্টমাইজেশন অপশন যুক্ত করুন')}</h3>
                <p className="text-[11px] text-[#475569] mt-0.5">
                  {t('Customers can choose from these options on the product page. Edit options anytime in Shared Libraries → Design Templates.', 'গ্রাহকরা প্রোডাক্ট পেজে এই অপশনগুলো নির্বাচন করতে পারবেন।')}
                </p>
              </div>

              <div className="divide-y divide-[#DCE0E6] border border-[#C5CBD4] rounded-xl overflow-hidden">
                {availableDesigns.map((grp) => {
                  const checked = customizationGroupIds.includes(grp.id);
                  return (
                    <label
                      key={grp.id}
                      className={`p-3.5 flex items-start gap-3 cursor-pointer transition-colors ${
                        checked ? 'bg-[#EFECE6]' : 'bg-[#FCFBF8] hover:bg-[#F6F4EF]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setCustomizationGroupIds((prev) =>
                            prev.includes(grp.id) ? prev.filter((x) => x !== grp.id) : [...prev, grp.id]
                          )
                        }
                        className="mt-0.5 rounded border-[#94A3B8] text-[#0F172A]"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-[#0F172A]">{grp.name_en}</span>
                          {grp.name_bn && <span className="text-[#475569]">· {grp.name_bn}</span>}
                        </div>
                        <p className="text-[11px] text-[#475569] mt-1">
                          {(grp.options || [])
                            .map((o) => `${o.label_en}${o.price_adjustment > 0 ? ` (+৳${o.price_adjustment})` : ''}`)
                            .join(' · ')}
                        </p>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 5: MEDIA GALLERY */}
          {activeTab === 'media' && (
            <div className="space-y-5">
              <div className="flex flex-col sm:flex-row gap-2">
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => fileInputRef.current?.click()}
                  className="px-4 py-2 bg-[#1E293B] hover:bg-[#0F172A] text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                >
                  {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                  <span>{t('Upload Photo', 'ছবি আপলোড')}</span>
                </button>
                <div className="flex-1 flex gap-2">
                  <input
                    ref={newImageUrlInputRef}
                    type="text"
                    value={newImageUrl}
                    onChange={(e) => setNewImageUrl(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        e.stopPropagation();
                        addImageByUrl(newImageUrl, true);
                      }
                    }}
                    placeholder={t('Paste image URL (/images/... or https://...)', 'ছবির লিংক পেস্ট করুন')}
                    className="flex-1 px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-lg text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => addImageByUrl(newImageUrl, true)}
                    className="px-3.5 py-2 bg-[#EFECE6] hover:bg-[#E2DDD4] text-[#0F172A] rounded-lg text-xs font-semibold cursor-pointer shrink-0"
                  >
                    {t('Add URL', 'যোগ করুন')}
                  </button>
                </div>
              </div>

              {/* Current Gallery */}
              {images.length > 0 && (
                <div className="space-y-2">
                  <h4 className="font-bold text-[#0F172A]">{t('Product Gallery', 'প্রোডাক্ট গ্যালারি')} ({images.length})</h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {images.map((img, idx) => (
                      <div key={`${img.image_url}-${idx}`} className="p-2.5 rounded-xl border border-[#C5CBD4] flex items-center gap-3 bg-[#FCFBF8]">
                        <button
                          type="button"
                          onClick={() => setPreviewImage({ url: img.image_url, alt: img.alt_en || nameEn || 'Gallery image' })}
                          className="relative w-16 h-16 rounded-lg overflow-hidden border border-[#DCE0E6] shrink-0 group cursor-pointer bg-[#F6F4EF]"
                          title={t('Preview image', 'বড় ছবি দেখুন')}
                        >
                          <img
                            src={img.image_url}
                            alt={img.alt_en}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                          <span className="absolute inset-0 bg-slate-950/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                            <ZoomIn className="w-4 h-4 text-white" />
                          </span>
                        </button>
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="text-[11px] font-mono text-[#475569] truncate">{img.image_url}</div>
                          <div className="flex items-center gap-1 flex-wrap">
                            <button
                              type="button"
                              onClick={() => setPreviewImage({ url: img.image_url, alt: img.alt_en || nameEn || 'Gallery image' })}
                              className="p-1 bg-[#EFECE6] hover:bg-[#EFECE6] text-[#0F172A] rounded cursor-pointer"
                              title={t('Preview image', 'বড় ছবি দেখুন')}
                              aria-label={t('Preview image', 'বড় ছবি দেখুন')}
                            >
                              <ZoomIn className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setImages((prev) => prev.map((x, i) => ({ ...x, is_primary: i === idx })))}
                              className={`px-2 py-0.5 rounded text-[11px] font-semibold flex items-center gap-1 cursor-pointer ${
                                img.is_primary
                                  ? 'bg-emerald-100 text-emerald-900'
                                  : 'bg-[#EFECE6] text-[#0F172A] hover:bg-[#EFECE6]'
                              }`}
                            >
                              <Star className="w-3 h-3" />
                              <span>{img.is_primary ? t('Cover', 'কভার') : t('Set Cover', 'কভার করুন')}</span>
                            </button>
                            <button type="button" onClick={() => moveImage(idx, -1)} disabled={idx === 0} className="p-1 bg-[#EFECE6] rounded disabled:opacity-30 cursor-pointer"><ArrowUp className="w-3 h-3" /></button>
                            <button type="button" onClick={() => moveImage(idx, 1)} disabled={idx === images.length - 1} className="p-1 bg-[#EFECE6] rounded disabled:opacity-30 cursor-pointer"><ArrowDown className="w-3 h-3" /></button>
                            <button
                              type="button"
                              onClick={() => setImages((prev) => prev.filter((_, i) => i !== idx))}
                              className="p-1 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                              title={t('Remove image', 'ছবি মুছুন')}
                              aria-label={t('Remove image', 'ছবি মুছুন')}
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Atelier Preset Picker */}
              <div className="pt-3 border-t border-[#DCE0E6] space-y-2">
                <h4 className="font-bold text-[#0F172A] flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-[#334155]" />
                  <span>{isAccessory ? t('Quick Others Studio Presets', 'অন্যান্য স্টুডিও প্রিসেট ছবি') : t('Quick Atelier Presets', 'স্টুডিও প্রিসেট ছবি')}</span>
                </h4>
                <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-2">
                  {(isAccessory ? ACCESSORY_IMAGE_PRESETS : READY_MADE_IMAGE_PRESETS).map((preset) => (
                    <button
                      key={preset.url}
                      type="button"
                      onClick={() => addImageByUrl(preset.url)}
                      className="group text-left rounded-lg border border-[#C5CBD4] overflow-hidden hover:border-[#1E293B] transition-colors cursor-pointer bg-[#FCFBF8]"
                    >
                      <img src={preset.url} alt={preset.name} referrerPolicy="no-referrer" className="w-full h-16 object-cover" />
                      <div className="px-1.5 py-1 text-[10px] font-medium text-[#0F172A] truncate">{preset.name}</div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </form>

        {/* Sticky Footer */}
        <div className="px-4 sm:px-6 py-3.5 border-t border-[#C5CBD4] bg-[#F6F4EF] flex items-center justify-between gap-3 shrink-0">
          <span className="hidden sm:inline text-xs text-[#475569]">
            {t('Changes sync immediately with the customer storefront.', 'সেভ করার সাথে সাথে স্টোরফ্রন্টে আপডেট হবে।')}
          </span>
          <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 py-2 bg-[#FCFBF8] hover:bg-[#EFECE6] border border-[#C5CBD4] text-[#0F172A] rounded-xl text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              {t('Cancel', 'বাতিল')}
            </button>
            <button
              type="submit"
              form="ready-made-studio-form"
              disabled={saving}
              className="flex-1 sm:flex-none min-h-[44px] px-5 py-2 bg-[#1E293B] hover:bg-[#0F172A] disabled:opacity-50 text-white rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
              <span>
                {isEditing
                  ? t('Save Changes', 'পরিবর্তন সেভ করুন')
                  : isAccessory
                  ? t('Create Other Item', 'অন্যান্য পণ্য তৈরি করুন')
                  : t('Create Product', 'প্রোডাক্ট তৈরি করুন')}
              </span>
            </button>
          </div>
        </div>
      </div>
      </div>

      {/* Product Gallery Lightbox Preview */}
      {previewImage && (
        <ViewportPortal onClose={() => setPreviewImage(null)}>
          <div
            className="fixed inset-0 z-[70] bg-slate-950/70 backdrop-blur-[2px] flex items-center justify-center p-4 overscroll-contain animate-fadeIn"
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
                <h3 className="text-sm font-bold text-[#0F172A] truncate">{previewImage.alt}</h3>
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
                alt={previewImage.alt}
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
      {/* Inline Category Manager Modal */}
      {manageCategoryOpen && (
        <LibraryOptionsManagerModal
          title={
            isAccessory
              ? t('Manage Others Categories', 'অন্যান্য ক্যাটাগরি ম্যানেজ করুন')
              : t('Manage Ready-Made Categories', 'রেডিমেড ক্যাটাগরি ম্যানেজ করুন')
          }
          subtitle={
            isAccessory
              ? t('Add, rename, or safely delete others categories.', 'অন্যান্য ক্যাটাগরি যোগ, এডিট বা মুছুন।')
              : t('Add, rename, or safely delete ready-made product categories.', 'রেডিমেড প্রোডাক্টের ক্যাটাগরি যোগ, এডিট বা মুছুন।')
          }
          mode="category"
          categoryScope={isAccessory ? 'accessories' : 'ready_made'}
          libraries={libraries}
          usage={usage}
          canCreate={effectiveCanCreate}
          canEdit={effectiveCanEdit}
          canDelete={effectiveCanDelete}
          selectedValue={category}
          onSelectValue={(nextName) => setCategory(nextName)}
          onLibrariesUpdated={(next, nextUsage) => onLibraryAdded(next, nextUsage)}
          onClose={() => setManageCategoryOpen(false)}
        />
      )}
    </ViewportPortal>
  );
};
