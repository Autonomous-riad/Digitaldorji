import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  Plus,
  Search,
  Edit2,
  Copy,
  Trash2,
  RefreshCw,
  Shirt,
  Scissors,
  Layers,
  SlidersHorizontal,
  Boxes,
  Check,
  X,
  AlertTriangle,
  Tag
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '../../context/AuthContext';
import { useTailor } from '../../context/TailorContext';
import { useRouter } from '../../context/RouterContext';
import { hasPermission } from '../../utils/permissions';
import { adminApi, apiRequest, productStudioApi } from '../../services/api';
import { LibraryUsageSummary, ProductLibraries } from '../../types/productStudio';
import { ReadyMadeProduct } from '../../types/readyMade';
import { ProductLibrariesManager } from './studio/ProductLibrariesManager';
import { ReadyMadeInspectorDrawer } from './studio/ReadyMadeInspectorDrawer';
import { BespokeGarmentDrawer } from './studio/BespokeGarmentDrawer';
import { FabricInspectorDrawer } from './studio/FabricInspectorDrawer';

type StudioTab = 'ready-made' | 'bespoke' | 'fabrics' | 'libraries' | 'inventory';

const EMPTY_LIBRARIES: ProductLibraries = {
  categories: [],
  sizes: [],
  colors: [],
  design_templates: [],
  attributes: []
};

export const ProductStudio: React.FC = () => {
  const { user } = useAuth();
  const { t, refreshCatalog } = useTailor();
  const { currentPath } = useRouter();

  const canViewRM = hasPermission(user, 'readyMade', 'view');
  const canCreateRM = hasPermission(user, 'readyMade', 'create');
  const canEditRM = hasPermission(user, 'readyMade', 'edit');
  const canDeleteRM = hasPermission(user, 'readyMade', 'delete');

  const canViewCat = hasPermission(user, 'catalog', 'view');
  const canCreateCat = hasPermission(user, 'catalog', 'create');
  const canEditCat = hasPermission(user, 'catalog', 'edit');
  const canDeleteCat = hasPermission(user, 'catalog', 'delete');

  const resolveInitialTab = (): StudioTab => {
    const queryIndex = currentPath.indexOf('?');
    if (queryIndex !== -1) {
      const params = new URLSearchParams(currentPath.slice(queryIndex + 1));
      const tabParam = params.get('tab') as StudioTab | null;
      if (tabParam && ['ready-made', 'bespoke', 'fabrics', 'libraries', 'inventory'].includes(tabParam)) {
        return tabParam;
      }
    }
    const cleanPath = currentPath.split('?')[0];
    if (cleanPath.endsWith('/catalog') && canViewCat) return 'bespoke';
    if (cleanPath.endsWith('/ready-made') && canViewRM) return 'ready-made';
    if (canViewRM) return 'ready-made';
    if (canViewCat) return 'bespoke';
    return 'libraries';
  };

  const [activeTab, setActiveTab] = useState<StudioTab>(resolveInitialTab);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Core datasets
  const [libraries, setLibraries] = useState<ProductLibraries>(EMPTY_LIBRARIES);
  const [libraryUsage, setLibraryUsage] = useState<LibraryUsageSummary | null>(null);
  const [readyMadeProducts, setReadyMadeProducts] = useState<ReadyMadeProduct[]>([]);
  const [garments, setGarments] = useState<any[]>([]);
  const [fabrics, setFabrics] = useState<any[]>([]);
  const [inventoryItems, setInventoryItems] = useState<any[]>([]);
  const [inventoryTxns, setInventoryTxns] = useState<any[]>([]);
  const [coupons, setCoupons] = useState<any[]>([]);

  // Search & filters
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [fabricAudienceFilter, setFabricAudienceFilter] = useState<'all' | 'men' | 'women' | 'kids'>('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [inventoryLowOnly, setInventoryLowOnly] = useState(false);

  // Drawers
  const [rmDrawerOpen, setRmDrawerOpen] = useState(false);
  const [editingRm, setEditingRm] = useState<ReadyMadeProduct | null>(null);

  const [garmentDrawerOpen, setGarmentDrawerOpen] = useState(false);
  const [editingGarment, setEditingGarment] = useState<any | null>(null);

  const [fabricDrawerOpen, setFabricDrawerOpen] = useState(false);
  const [editingFabric, setEditingFabric] = useState<any | null>(null);

  // Inline delete confirmation & quick edits
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [stockDrafts, setStockDrafts] = useState<Record<string, string>>({});
  const [savingStockId, setSavingStockId] = useState<string | null>(null);

  // Coupon form
  const [couponCode, setCouponCode] = useState('');
  const [couponType, setCouponType] = useState<'percentage' | 'fixed'>('percentage');
  const [couponValue, setCouponValue] = useState('10');
  const [couponMinOrder, setCouponMinOrder] = useState('1000');
  const [savingCoupon, setSavingCoupon] = useState(false);
  const couponCodeInputRef = useRef<HTMLInputElement>(null);

  const fetchAllData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const promises: Promise<any>[] = [
        productStudioApi.getLibraries().catch(() => ({ libraries: EMPTY_LIBRARIES }))
      ];

      if (canViewRM) {
        promises.push(
          productStudioApi.getReadyMadeProducts().catch(() => ({ data: [] })),
          apiRequest<{ success: boolean; data: any[]; transactions: any[] }>('/api/ready-made/admin/inventory').catch(() => ({ data: [], transactions: [] })),
          apiRequest<{ success: boolean; data: any[] }>('/api/ready-made/admin/coupons').catch(() => ({ data: [] }))
        );
      } else {
        promises.push(Promise.resolve({ data: [] }), Promise.resolve({ data: [], transactions: [] }), Promise.resolve({ data: [] }));
      }

      if (canViewCat) {
        promises.push(adminApi.getCatalog().catch(() => ({ garments: [], fabrics: [] })));
      } else {
        promises.push(Promise.resolve({ garments: [], fabrics: [] }));
      }

      const [libRes, rmRes, invRes, cpnRes, catRes] = await Promise.all(promises);
      setLibraries({
        ...EMPTY_LIBRARIES,
        ...(libRes?.libraries || {}),
        attributes: Array.isArray(libRes?.libraries?.attributes) ? libRes.libraries.attributes : []
      });
      setLibraryUsage(libRes?.usage || null);
      setReadyMadeProducts(Array.isArray(rmRes?.data) ? rmRes.data : []);
      setInventoryItems(Array.isArray(invRes?.data) ? invRes.data : []);
      setInventoryTxns(Array.isArray(invRes?.transactions) ? invRes.transactions : []);
      setCoupons(Array.isArray(cpnRes?.data) ? cpnRes.data : []);
      setGarments(Array.isArray(catRes?.garments) ? catRes.garments : []);
      setFabrics(Array.isArray(catRes?.fabrics) ? catRes.fabrics : []);
    } catch (err: any) {
      setError(err.message || 'Failed to load Product Studio data');
    } finally {
      setLoading(false);
    }
  }, [canViewRM, canViewCat]);

  useEffect(() => {
    fetchAllData();
  }, [fetchAllData]);

  // Reset filters when switching tabs
  useEffect(() => {
    setSearchQuery('');
    setCategoryFilter('all');
    setFabricAudienceFilter('all');
    setStatusFilter('all');
    setConfirmDeleteId(null);
  }, [activeTab]);

  const handleDataMutated = async () => {
    await fetchAllData();
    await refreshCatalog();
  };

  // Filtered datasets
  const filteredRM = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return readyMadeProducts.filter((p) => {
      if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (!q) return true;
      return (
        p.name_en.toLowerCase().includes(q) ||
        (p.name_bn || '').toLowerCase().includes(q) ||
        (p.category || '').toLowerCase().includes(q) ||
        (p.variants || []).some((v) => v.sku.toLowerCase().includes(q))
      );
    });
  }, [readyMadeProducts, searchQuery, categoryFilter, statusFilter]);

  const filteredGarments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return garments.filter((g) => {
      if (categoryFilter !== 'all' && g.gender !== categoryFilter) return false;
      if (statusFilter === 'active' && g.active === false) return false;
      if (statusFilter === 'hidden' && g.active !== false) return false;
      if (!q) return true;
      return (
        (g.nameEn || '').toLowerCase().includes(q) ||
        (g.nameBn || '').toLowerCase().includes(q) ||
        (g.categoryEn || '').toLowerCase().includes(q)
      );
    });
  }, [garments, searchQuery, categoryFilter, statusFilter]);

  const filteredFabrics = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return fabrics.filter((f) => {
      if (fabricAudienceFilter !== 'all' && (f.gender || 'men') !== fabricAudienceFilter) return false;
      if (categoryFilter !== 'all' && f.materialCategory !== categoryFilter) return false;
      if (statusFilter === 'in_stock' && f.inStock === false) return false;
      if (statusFilter === 'low_stock' && Number(f.stockGaz ?? 0) > Number(f.lowStockThresholdGaz ?? 15)) return false;
      if (!q) return true;
      return (
        (f.nameEn || '').toLowerCase().includes(q) ||
        (f.nameBn || '').toLowerCase().includes(q) ||
        (f.sku || '').toLowerCase().includes(q) ||
        (f.colorName || '').toLowerCase().includes(q)
      );
    });
  }, [fabrics, searchQuery, fabricAudienceFilter, categoryFilter, statusFilter]);

  const filteredInventory = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return inventoryItems.filter((item) => {
      if (inventoryLowOnly && !item.is_low_stock && !item.is_out_of_stock) return false;
      if (!q) return true;
      return (
        (item.sku || '').toLowerCase().includes(q) ||
        (item.product_name_en || '').toLowerCase().includes(q) ||
        (item.size || '').toLowerCase().includes(q) ||
        (item.color || '').toLowerCase().includes(q)
      );
    });
  }, [inventoryItems, searchQuery, inventoryLowOnly]);

  // Actions: Ready-Made
  const handleToggleRmStatus = async (prod: ReadyMadeProduct) => {
    if (!canEditRM) return;
    const nextStatus = prod.status === 'published' ? 'draft' : 'published';
    try {
      await productStudioApi.updateReadyMadeProduct(prod.id, { status: nextStatus });
      toast.success(nextStatus === 'published' ? t('Product published', 'প্রোডাক্ট পাবলিশ হয়েছে') : t('Moved to draft', 'ড্রাফটে নেওয়া হয়েছে'));
      await handleDataMutated();
    } catch (err: any) {
      toast.error(err.message || 'Failed to update status');
    }
  };

  const handleDuplicateRm = async (id: string) => {
    if (!canCreateRM) return;
    try {
      await productStudioApi.duplicateReadyMadeProduct(id);
      toast.success(t('Product duplicated as draft', 'প্রোডাক্ট ডুপ্লিকেট হয়েছে'));
      await handleDataMutated();
    } catch (err: any) {
      toast.error(err.message || 'Failed to duplicate product');
    }
  };

  const handleDeleteRm = async (id: string) => {
    if (!canDeleteRM) return;
    try {
      await productStudioApi.deleteReadyMadeProduct(id);
      toast.success(t('Product deleted', 'প্রোডাক্ট মুছে ফেলা হয়েছে'));
      setConfirmDeleteId(null);
      await handleDataMutated();
    } catch (err: any) {
      toast.error(err.message || 'Failed to delete product');
    }
  };

  // Actions: Bespoke Garments
  const handleToggleGarmentActive = async (g: any) => {
    if (!canEditCat) return;
    const nextActive = g.active === false;
    try {
      await adminApi.updateGarment(g.id, { active: nextActive });
      toast.success(nextActive ? t('Garment activated', 'পোশাক সক্রিয় হয়েছে') : t('Garment hidden', 'পোশাক লুকানো হয়েছে'));
      await handleDataMutated();
    } catch (err: any) {
      toast.error(err.message || 'Failed to update garment');
    }
  };

  const handleDuplicateGarment = async (id: string) => {
    if (!canCreateCat) return;
    try {
      await adminApi.duplicateGarment(id);
      toast.success(t('Garment duplicated', 'পোশাক ডুপ্লিকেট হয়েছে'));
      await handleDataMutated();
    } catch (err: any) {
      toast.error(err.message || 'Failed to duplicate garment');
    }
  };

  const handleDeleteGarment = async (id: string) => {
    if (!canDeleteCat) return;
    try {
      await adminApi.deleteGarment(id);
      toast.success(t('Garment removed', 'পোশাক মুছে ফেলা হয়েছে'));
      setConfirmDeleteId(null);
      await handleDataMutated();
    } catch (err: any) {
      toast.error(err.message || 'Failed to delete garment');
    }
  };

  // Actions: Fabrics
  const handleToggleFabricStock = async (f: any) => {
    if (!canEditCat) return;
    const nextStock = f.inStock === false;
    try {
      await adminApi.updateFabric(f.id, { inStock: nextStock });
      toast.success(nextStock ? t('Fabric marked in stock', 'কাপড় স্টকে আছে হিসেবে চিহ্নিত') : t('Fabric marked out of stock', 'কাপড় স্টক শেষ হিসেবে চিহ্নিত'));
      await handleDataMutated();
    } catch (err: any) {
      toast.error(err.message || 'Failed to update fabric');
    }
  };

  const handleDuplicateFabric = async (id: string) => {
    if (!canCreateCat) return;
    try {
      await adminApi.duplicateFabric(id);
      toast.success(t('Fabric duplicated', 'কাপড় ডুপ্লিকেট হয়েছে'));
      await handleDataMutated();
    } catch (err: any) {
      toast.error(err.message || 'Failed to duplicate fabric');
    }
  };

  const handleDeleteFabric = async (id: string) => {
    if (!canDeleteCat) return;
    try {
      await adminApi.deleteFabric(id);
      toast.success(t('Fabric removed', 'কাপড় মুছে ফেলা হয়েছে'));
      setConfirmDeleteId(null);
      await handleDataMutated();
    } catch (err: any) {
      toast.error(err.message || 'Failed to delete fabric');
    }
  };

  // Actions: Inventory Adjust & Coupons
  const handleAdjustStock = async (variantId: string, fallbackQty: number) => {
    const raw = stockDrafts[variantId];
    const nextQty = raw !== undefined ? Number(raw) : fallbackQty;
    if (isNaN(nextQty) || nextQty < 0) {
      toast.error(t('Enter a valid non-negative stock quantity', 'সঠিক স্টক সংখ্যা দিন'));
      return;
    }
    setSavingStockId(variantId);
    try {
      await apiRequest('/api/ready-made/admin/inventory/adjust', {
        method: 'POST',
        body: JSON.stringify({
          variant_id: variantId,
          new_quantity: nextQty,
          reason: 'Adjusted via Product Studio'
        })
      });
      toast.success(t('Stock updated', 'স্টক আপডেট হয়েছে'));
      setStockDrafts((prev) => {
        const copy = { ...prev };
        delete copy[variantId];
        return copy;
      });
      await fetchAllData();
    } catch (err: any) {
      toast.error(err.message || 'Failed to adjust stock');
    } finally {
      setSavingStockId(null);
    }
  };

  const handleCreateCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!couponCode.trim()) {
      couponCodeInputRef.current?.focus();
      toast.error(t('Please enter a coupon code before saving.', 'সংরক্ষণ করার আগে একটি কুপন কোড দিন।'));
      return;
    }
    setSavingCoupon(true);
    try {
      await apiRequest('/api/ready-made/admin/coupons', {
        method: 'POST',
        body: JSON.stringify({
          code: couponCode.trim().toUpperCase(),
          discount_type: couponType,
          discount_value: Number(couponValue) || 0,
          min_order_amount: Number(couponMinOrder) || 0,
          active: true
        })
      });
      toast.success(t(`Coupon ${couponCode.toUpperCase()} saved`, `কুপন ${couponCode.toUpperCase()} সংরক্ষিত হয়েছে`));
      setCouponCode('');
      await fetchAllData();
    } catch (err: any) {
      toast.error(err.message || 'Failed to save coupon');
    } finally {
      setSavingCoupon(false);
    }
  };

  const rmCategories = useMemo(
    () => Array.from(new Set(readyMadeProducts.map((p) => p.category).filter(Boolean))),
    [readyMadeProducts]
  );

  const fabricCategories = useMemo(
    () => Array.from(new Set(fabrics.map((f) => f.materialCategory).filter(Boolean))),
    [fabrics]
  );

  const formatMaterialFilterLabel = (slug: string) => {
    const matched = (libraries.categories || []).find(
      (c) => (c.scope === 'fabric' || c.scope === 'all') && c.slug.toLowerCase() === slug.toLowerCase()
    );
    if (matched) return matched.name_en;
    return slug.replace(/[_-]+/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase());
  };

  const tabs: { id: StudioTab; label: string; count?: number; icon: React.ComponentType<{ className?: string }>; visible: boolean }[] = [
    { id: 'ready-made', label: t('Ready-Made', 'রেডিমেড'), count: readyMadeProducts.length, icon: Shirt, visible: canViewRM },
    { id: 'bespoke', label: t('Bespoke Garments', 'কাস্টম পোশাক'), count: garments.length, icon: Scissors, visible: canViewCat },
    { id: 'fabrics', label: t('Fabrics', 'কাপড়'), count: fabrics.length, icon: Layers, visible: canViewCat },
    {
      id: 'libraries',
      label: t('Shared Libraries', 'শেয়ার্ড লাইব্রেরি'),
      count:
        (libraries.categories?.length || 0) +
        (libraries.attributes?.length || 0) +
        (libraries.sizes?.length || 0) +
        (libraries.colors?.length || 0) +
        (libraries.design_templates?.length || 0),
      icon: SlidersHorizontal,
      visible: canViewRM || canViewCat
    },
    { id: 'inventory', label: t('Inventory & Coupons', 'স্টক ও কুপন'), icon: Boxes, visible: canViewRM }
  ];

  const primaryAction = () => {
    if (activeTab === 'ready-made' && canCreateRM) {
      return (
        <button
          type="button"
          onClick={() => {
            setEditingRm(null);
            setRmDrawerOpen(true);
          }}
          className="px-4 py-2 text-xs font-bold bg-orange-600 hover:bg-orange-700 text-white rounded-lg flex items-center gap-1.5 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          {t('New Ready-Made Product', 'নতুন রেডিমেড প্রোডাক্ট')}
        </button>
      );
    }
    if (activeTab === 'bespoke' && canCreateCat) {
      return (
        <button
          type="button"
          onClick={() => {
            setEditingGarment(null);
            setGarmentDrawerOpen(true);
          }}
          className="px-4 py-2 text-xs font-bold bg-orange-600 hover:bg-orange-700 text-white rounded-lg flex items-center gap-1.5 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          {t('New Bespoke Garment', 'নতুন কাস্টম পোশাক')}
        </button>
      );
    }
    if (activeTab === 'fabrics' && canCreateCat) {
      return (
        <button
          type="button"
          onClick={() => {
            setEditingFabric(null);
            setFabricDrawerOpen(true);
          }}
          className="px-4 py-2 text-xs font-bold bg-orange-600 hover:bg-orange-700 text-white rounded-lg flex items-center gap-1.5 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          {t('New Fabric', 'নতুন কাপড়')}
        </button>
      );
    }
    return null;
  };

  return (
    <div className="space-y-5">
      {/* Studio Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-cream-300">
        <div>
          <h1 className="text-xl font-bold text-purple-950 font-serif-title tracking-tight">
            {t('Product Studio', 'প্রোডাক্ট স্টুডিও')}
          </h1>
          <p className="text-xs text-purple-950/65 mt-0.5">
            {t(
              'Customize every product name, category, size, color, price, design option, and photo from one unified workspace.',
              'সব প্রোডাক্টের নাম, ক্যাটাগরি, সাইজ, রঙ, মূল্য, ডিজাইন এবং ছবি এক জায়গা থেকে সম্পূর্ণ কাস্টমাইজ করুন।'
            )}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={fetchAllData}
            className="p-2 border border-cream-300 bg-white hover:bg-cream-100 rounded-lg text-purple-950/70 hover:text-purple-950 cursor-pointer"
            title={t('Refresh catalog', 'রিফ্রেশ')}
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          {primaryAction()}
        </div>
      </div>

      {/* Top Segmented Navigation */}
      <div className="flex items-center gap-1 border-b border-cream-300 overflow-x-auto">
        {tabs
          .filter((tab) => tab.visible)
          .map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-2 px-3.5 py-2.5 text-xs font-semibold border-b-2 whitespace-nowrap transition-colors cursor-pointer ${
                  isActive
                    ? 'border-orange-600 text-orange-700'
                    : 'border-transparent text-purple-950/65 hover:text-purple-950'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
                {tab.count !== undefined && (
                  <span className="text-[11px] font-mono tabular-nums text-purple-950/45">{tab.count}</span>
                )}
              </button>
            );
          })}
      </div>

      {/* Error State */}
      {error && (
        <div className="p-4 border border-rose-300 bg-rose-50/70 rounded-xl flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-rose-800 font-medium">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={fetchAllData}
            className="px-3 py-1.5 text-xs font-semibold bg-white border border-rose-300 rounded-lg text-rose-800 hover:bg-rose-50 cursor-pointer"
          >
            {t('Retry', 'আবার চেষ্টা করুন')}
          </button>
        </div>
      )}

      {/* TAB 1: READY-MADE PRODUCTS */}
      {activeTab === 'ready-made' && (
        <div className="space-y-4">
          {/* Toolbar */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-purple-950/40 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t('Search ready-made by name, category, or SKU...', 'নাম, ক্যাটাগরি বা SKU খুঁজুন...')}
                className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-cream-300 rounded-lg focus:outline-none focus:border-orange-500"
              />
            </div>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="px-3 py-2 text-xs bg-white border border-cream-300 rounded-lg focus:outline-none focus:border-orange-500"
            >
              <option value="all">{t('All Categories', 'সব ক্যাটাগরি')}</option>
              {rmCategories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2 text-xs bg-white border border-cream-300 rounded-lg focus:outline-none focus:border-orange-500"
            >
              <option value="all">{t('All Status', 'সব স্ট্যাটাস')}</option>
              <option value="published">{t('Published', 'পাবলিশড')}</option>
              <option value="draft">{t('Draft', 'ড্রাফট')}</option>
              <option value="archived">{t('Archived', 'আর্কাইভ')}</option>
            </select>
          </div>

          {/* Table */}
          <div className="bg-white border border-cream-300 rounded-xl overflow-hidden">
            {loading ? (
              <div className="p-6 space-y-3">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="h-12 bg-cream-100 rounded-lg animate-pulse" />
                ))}
              </div>
            ) : filteredRM.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <p className="text-sm font-semibold text-purple-950">
                  {t('No ready-made products match your view', 'কোনো রেডিমেড প্রোডাক্ট পাওয়া যায়নি')}
                </p>
                <p className="text-xs text-purple-950/60">
                  {t('Create a product or adjust your search filters.', 'নতুন প্রোডাক্ট তৈরি করুন অথবা ফিল্টার পরিবর্তন করুন।')}
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-cream-300 bg-cream-50/70 text-[11px] font-bold uppercase tracking-wider text-purple-950/60">
                      <th className="py-3 px-4">{t('Product', 'প্রোডাক্ট')}</th>
                      <th className="py-3 px-3">{t('Price', 'মূল্য')}</th>
                      <th className="py-3 px-3">{t('Variants & Stock', 'ভ্যারিয়েন্ট ও স্টক')}</th>
                      <th className="py-3 px-3">{t('Status', 'স্ট্যাটাস')}</th>
                      <th className="py-3 px-4 text-right">{t('Actions', 'অ্যাকশন')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-cream-200 text-xs">
                    {filteredRM.map((prod) => {
                      const totalStock = (prod.variants || []).reduce((acc, v) => acc + (Number(v.stock_quantity) || 0), 0);
                      const variantCount = (prod.variants || []).length;
                      const designCount = (prod.customization_groups || []).length;
                      const cover = prod.primary_image || prod.images?.[0]?.image_url || '/images/ready-made/panjabi-front.jpg';

                      return (
                        <tr key={prod.id} className="hover:bg-cream-50/60 transition-colors">
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-3 min-w-[220px]">
                              <img
                                src={cover}
                                alt={prod.name_en}
                                className="w-10 h-10 rounded-md object-cover border border-cream-300 bg-cream-100 shrink-0"
                              />
                              <div className="min-w-0">
                                <div className="font-semibold text-purple-950 truncate">{prod.name_en}</div>
                                <div className="text-[11px] text-purple-950/60 truncate">
                                  {prod.category} · {designCount} {t('designs', 'ডিজাইন')}
                                  {prod.featured ? ` · ${t('Featured', 'ফিচার্ড')}` : ''}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-3 font-mono tabular-nums whitespace-nowrap">
                            {prod.sale_price && prod.sale_price < prod.base_price ? (
                              <div>
                                <span className="font-bold text-purple-950">৳{prod.sale_price.toLocaleString()}</span>
                                <span className="text-[11px] text-purple-950/45 line-through ml-1.5">
                                  ৳{prod.base_price.toLocaleString()}
                                </span>
                              </div>
                            ) : (
                              <span className="font-bold text-purple-950">৳{prod.base_price.toLocaleString()}</span>
                            )}
                          </td>
                          <td className="py-3 px-3 font-mono tabular-nums whitespace-nowrap">
                            <div className="text-purple-950 font-semibold">{totalStock} pcs</div>
                            <div className="text-[11px] text-purple-950/55">{variantCount} SKUs</div>
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            <button
                              type="button"
                              disabled={!canEditRM}
                              onClick={() => handleToggleRmStatus(prod)}
                              className={`text-[11px] font-semibold cursor-pointer disabled:cursor-default ${
                                prod.status === 'published'
                                  ? 'text-emerald-700'
                                  : prod.status === 'draft'
                                  ? 'text-amber-700'
                                  : 'text-purple-950/50'
                              }`}
                            >
                              ● {prod.status === 'published' ? t('Published', 'পাবলিশড') : prod.status === 'draft' ? t('Draft', 'ড্রাফট') : t('Archived', 'আর্কাইভ')}
                            </button>
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            {confirmDeleteId === prod.id ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleDeleteRm(prod.id)}
                                  className="px-2 py-1 text-[11px] font-bold bg-rose-600 text-white rounded cursor-pointer"
                                >
                                  {t('Confirm', 'নিশ্চিত')}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="px-2 py-1 text-[11px] font-semibold border border-cream-300 rounded cursor-pointer"
                                >
                                  {t('Cancel', 'না')}
                                </button>
                              </div>
                            ) : (
                              <div className="inline-flex items-center gap-1">
                                {canEditRM && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingRm(prod);
                                      setRmDrawerOpen(true);
                                    }}
                                    className="px-2.5 py-1.5 text-[11px] font-semibold border border-cream-300 bg-white hover:border-orange-500 hover:text-orange-700 rounded-md inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <Edit2 className="w-3 h-3" />
                                    {t('Customize', 'কাস্টমাইজ')}
                                  </button>
                                )}
                                {canCreateRM && (
                                  <button
                                    type="button"
                                    onClick={() => handleDuplicateRm(prod.id)}
                                    title={t('Duplicate', 'কপি')}
                                    className="p-1.5 text-purple-950/60 hover:text-purple-950 hover:bg-cream-100 rounded-md cursor-pointer"
                                  >
                                    <Copy className="w-3.5 h-3.5" />
                                  </button>
                                )}
                                {canDeleteRM && (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(prod.id)}
                                    title={t('Delete', 'মুছুন')}
                                    className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-md cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            )}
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

      {/* TAB 2: BESPOKE GARMENTS */}
      {activeTab === 'bespoke' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-purple-950/40 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t('Search bespoke garments by name or category...', 'বেসপোক পোশাক খুঁজুন...')}
                className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-cream-300 rounded-lg focus:outline-none focus:border-orange-500"
              />
            </div>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="px-3 py-2 text-xs bg-white border border-cream-300 rounded-lg"
            >
              <option value="all">{t('All Genders', 'সব বিভাগ')}</option>
              <option value="men">{t('Men', 'পুরুষ')}</option>
              <option value="women">{t('Women', 'নারী')}</option>
              <option value="kids">{t('Kids', 'শিশু')}</option>
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2 text-xs bg-white border border-cream-300 rounded-lg"
            >
              <option value="all">{t('All Visibility', 'সব')}</option>
              <option value="active">{t('Active', 'সক্রিয়')}</option>
              <option value="hidden">{t('Hidden', 'লুকানো')}</option>
            </select>
          </div>

          <div className="bg-white border border-cream-300 rounded-xl overflow-hidden">
            {loading ? (
              <div className="p-6 space-y-3">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="h-12 bg-cream-100 rounded-lg animate-pulse" />
                ))}
              </div>
            ) : filteredGarments.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <p className="text-sm font-semibold text-purple-950">
                  {t('No bespoke garments found', 'কোনো কাস্টম পোশাক পাওয়া যায়নি')}
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-cream-300 bg-cream-50/70 text-[11px] font-bold uppercase tracking-wider text-purple-950/60">
                      <th className="py-3 px-4">{t('Garment Style', 'পোশাকের ধরণ')}</th>
                      <th className="py-3 px-3">{t('Base Price', 'মূল্য')}</th>
                      <th className="py-3 px-3">{t('Lead Time & Fabric', 'সময় ও কাপড়')}</th>
                      <th className="py-3 px-3">{t('Visibility', 'অবস্থা')}</th>
                      <th className="py-3 px-4 text-right">{t('Actions', 'অ্যাকশন')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-cream-200 text-xs">
                    {filteredGarments.map((g) => {
                      const groupCount = (g.customizationGroups || []).length;
                      const isActive = g.active !== false;
                      return (
                        <tr key={g.id} className="hover:bg-cream-50/60 transition-colors">
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-3 min-w-[220px]">
                              <img
                                src={g.image || '/images/garments/panjabi-kurta.jpg'}
                                alt={g.nameEn}
                                className="w-10 h-10 rounded-md object-cover border border-cream-300 bg-cream-100 shrink-0"
                              />
                              <div className="min-w-0">
                                <div className="font-semibold text-purple-950 truncate">{g.nameEn}</div>
                                <div className="text-[11px] text-purple-950/60 truncate">
                                  {g.categoryEn} · {(g.gender || 'men').toUpperCase()} · {groupCount} {t('design groups', 'ডিজাইন গ্রুপ')}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-3 font-mono tabular-nums font-bold text-purple-950 whitespace-nowrap">
                            ৳{Number(g.basePrice || 0).toLocaleString()}
                          </td>
                          <td className="py-3 px-3 font-mono tabular-nums text-purple-950/75 whitespace-nowrap">
                            {g.standardDays}d · {g.recommendedFabricGaz} gaz
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            <button
                              type="button"
                              disabled={!canEditCat}
                              onClick={() => handleToggleGarmentActive(g)}
                              className={`text-[11px] font-semibold cursor-pointer disabled:cursor-default ${
                                isActive ? 'text-emerald-700' : 'text-purple-950/45'
                              }`}
                            >
                              ● {isActive ? t('Active', 'সক্রিয়') : t('Hidden', 'লুকানো')}
                            </button>
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            {confirmDeleteId === g.id ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleDeleteGarment(g.id)}
                                  className="px-2 py-1 text-[11px] font-bold bg-rose-600 text-white rounded cursor-pointer"
                                >
                                  {t('Confirm', 'নিশ্চিত')}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="px-2 py-1 text-[11px] font-semibold border border-cream-300 rounded cursor-pointer"
                                >
                                  {t('Cancel', 'না')}
                                </button>
                              </div>
                            ) : (
                              <div className="inline-flex items-center gap-1">
                                {canEditCat && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingGarment(g);
                                      setGarmentDrawerOpen(true);
                                    }}
                                    className="px-2.5 py-1.5 text-[11px] font-semibold border border-cream-300 bg-white hover:border-orange-500 hover:text-orange-700 rounded-md inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <Edit2 className="w-3 h-3" />
                                    {t('Customize', 'কাস্টমাইজ')}
                                  </button>
                                )}
                                {canCreateCat && (
                                  <button
                                    type="button"
                                    onClick={() => handleDuplicateGarment(g.id)}
                                    title={t('Duplicate', 'কপি')}
                                    className="p-1.5 text-purple-950/60 hover:text-purple-950 hover:bg-cream-100 rounded-md cursor-pointer"
                                  >
                                    <Copy className="w-3.5 h-3.5" />
                                  </button>
                                )}
                                {canDeleteCat && (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(g.id)}
                                    title={t('Delete', 'মুছুন')}
                                    className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-md cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            )}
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

      {/* TAB 3: FABRICS */}
      {activeTab === 'fabrics' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-purple-950/40 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t('Search fabrics by name, SKU, or color...', 'কাপড়ের নাম, SKU বা রঙ খুঁজুন...')}
                className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-cream-300 rounded-lg focus:outline-none focus:border-orange-500"
              />
            </div>
            <select
              aria-label={t('Filter by audience', 'শ্রেণি অনুযায়ী ফিল্টার')}
              value={fabricAudienceFilter}
              onChange={(e) => setFabricAudienceFilter(e.target.value as 'all' | 'men' | 'women' | 'kids')}
              className="px-3 py-2 text-xs bg-white border border-cream-300 rounded-lg"
            >
              <option value="all">{t('All Audiences', 'সব শ্রেণি')}</option>
              <option value="men">{t("Men's", 'পুরুষ')}</option>
              <option value="women">{t("Women's", 'নারী')}</option>
              <option value="kids">{t("Kids'", 'ছোটদের')}</option>
            </select>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="px-3 py-2 text-xs bg-white border border-cream-300 rounded-lg"
            >
              <option value="all">{t('All Materials', 'সব ধরণ')}</option>
              {fabricCategories.map((c) => (
                <option key={c} value={c}>
                  {formatMaterialFilterLabel(c)}
                </option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2 text-xs bg-white border border-cream-300 rounded-lg"
            >
              <option value="all">{t('All Stock', 'সব মজুত')}</option>
              <option value="in_stock">{t('In Stock', 'স্টকে আছে')}</option>
              <option value="low_stock">{t('Low Stock', 'কম মজুত')}</option>
            </select>
          </div>

          <div className="bg-white border border-cream-300 rounded-xl overflow-hidden">
            {loading ? (
              <div className="p-6 space-y-3">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="h-12 bg-cream-100 rounded-lg animate-pulse" />
                ))}
              </div>
            ) : filteredFabrics.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <p className="text-sm font-semibold text-purple-950">
                  {t('No fabrics match your search', 'কোনো কাপড় পাওয়া যায়নি')}
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-cream-300 bg-cream-50/70 text-[11px] font-bold uppercase tracking-wider text-purple-950/60">
                      <th className="py-3 px-4">{t('Fabric & Color', 'কাপড় ও রঙ')}</th>
                      <th className="py-3 px-3">{t('Price / Gaz', 'দাম / গজ')}</th>
                      <th className="py-3 px-3">{t('Yardage Stock', 'মজুত (গজ)')}</th>
                      <th className="py-3 px-3">{t('Availability', 'অবস্থা')}</th>
                      <th className="py-3 px-4 text-right">{t('Actions', 'অ্যাকশন')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-cream-200 text-xs">
                    {filteredFabrics.map((f) => {
                      const isLow = Number(f.stockGaz ?? 0) <= Number(f.lowStockThresholdGaz ?? 15);
                      return (
                        <tr key={f.id} className="hover:bg-cream-50/60 transition-colors">
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-3 min-w-[230px]">
                              <div className="relative shrink-0">
                                <img
                                  src={f.image || '/images/fabrics/giza-egyptian-cotton.jpg'}
                                  alt={f.nameEn}
                                  className="w-10 h-10 rounded-md object-cover border border-cream-300 bg-cream-100"
                                />
                                <span
                                  className="absolute -bottom-1 -right-1 w-3.5 h-3.5 rounded-full border-2 border-white"
                                  style={{ backgroundColor: f.colorHex || '#E2E8F0' }}
                                />
                              </div>
                              <div className="min-w-0">
                                <div className="font-semibold text-purple-950 truncate">{f.nameEn}</div>
                                <div className="text-[11px] text-purple-950/60 truncate font-mono">
                                  {f.sku} · {(f.gender || 'men').toUpperCase()} · {formatMaterialFilterLabel(f.materialCategory || 'cotton')} · {f.colorName} · {f.weightGsm} GSM
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-3 font-mono tabular-nums font-bold text-purple-950 whitespace-nowrap">
                            ৳{Number(f.pricePerGaz || 0).toLocaleString()}
                          </td>
                          <td className="py-3 px-3 font-mono tabular-nums whitespace-nowrap">
                            <span className={isLow ? 'font-bold text-amber-700' : 'text-purple-950'}>
                              {Number(f.stockGaz ?? 0)} gaz
                            </span>
                            {isLow && <span className="text-[10px] text-amber-700 ml-1">({t('Low', 'কম')})</span>}
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            <button
                              type="button"
                              disabled={!canEditCat}
                              onClick={() => handleToggleFabricStock(f)}
                              className={`text-[11px] font-semibold cursor-pointer disabled:cursor-default ${
                                f.inStock !== false ? 'text-emerald-700' : 'text-rose-700'
                              }`}
                            >
                              ● {f.inStock !== false ? t('In Stock', 'মজুত আছে') : t('Out of Stock', 'স্টক শেষ')}
                            </button>
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            {confirmDeleteId === f.id ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleDeleteFabric(f.id)}
                                  className="px-2 py-1 text-[11px] font-bold bg-rose-600 text-white rounded cursor-pointer"
                                >
                                  {t('Confirm', 'নিশ্চিত')}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="px-2 py-1 text-[11px] font-semibold border border-cream-300 rounded cursor-pointer"
                                >
                                  {t('Cancel', 'না')}
                                </button>
                              </div>
                            ) : (
                              <div className="inline-flex items-center gap-1">
                                {canEditCat && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingFabric(f);
                                      setFabricDrawerOpen(true);
                                    }}
                                    className="px-2.5 py-1.5 text-[11px] font-semibold border border-cream-300 bg-white hover:border-orange-500 hover:text-orange-700 rounded-md inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <Edit2 className="w-3 h-3" />
                                    {t('Customize', 'কাস্টমাইজ')}
                                  </button>
                                )}
                                {canCreateCat && (
                                  <button
                                    type="button"
                                    onClick={() => handleDuplicateFabric(f.id)}
                                    title={t('Duplicate', 'কপি')}
                                    className="p-1.5 text-purple-950/60 hover:text-purple-950 hover:bg-cream-100 rounded-md cursor-pointer"
                                  >
                                    <Copy className="w-3.5 h-3.5" />
                                  </button>
                                )}
                                {canDeleteCat && (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(f.id)}
                                    title={t('Delete', 'মুছুন')}
                                    className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-md cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            )}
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

      {/* TAB 4: SHARED LIBRARIES */}
      {activeTab === 'libraries' && (
        <ProductLibrariesManager
          libraries={libraries}
          usage={libraryUsage}
          onLibrariesUpdated={(next, nextUsage) => {
            setLibraries(next);
            if (nextUsage) setLibraryUsage(nextUsage);
            refreshCatalog();
          }}
          canCreate={canCreateRM || canCreateCat}
          canEdit={canEditRM || canEditCat}
          canDelete={canDeleteRM || canDeleteCat}
        />
      )}

      {/* TAB 5: INVENTORY & COUPONS */}
      {activeTab === 'inventory' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Inventory Ledger & Quick Adjust */}
          <div className="lg:col-span-2 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-4 h-4 text-purple-950/40 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t('Filter SKU, product, size, color...', 'SKU, প্রোডাক্ট, সাইজ খুঁজুন...')}
                  className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-cream-300 rounded-lg focus:outline-none focus:border-orange-500"
                />
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-purple-950 cursor-pointer">
                <input
                  type="checkbox"
                  checked={inventoryLowOnly}
                  onChange={(e) => setInventoryLowOnly(e.target.checked)}
                  className="rounded border-cream-300 text-orange-600"
                />
                {t('Low / Out of Stock Only', 'শুধু কম স্টক')}
              </label>
            </div>

            <div className="bg-white border border-cream-300 rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-cream-300 bg-cream-50/70 text-[11px] font-bold uppercase tracking-wider text-purple-950/60">
                      <th className="py-2.5 px-4">{t('SKU / Variant', 'SKU / ভ্যারিয়েন্ট')}</th>
                      <th className="py-2.5 px-3">{t('Product', 'প্রোডাক্ট')}</th>
                      <th className="py-2.5 px-3">{t('Stock Qty', 'স্টক')}</th>
                      <th className="py-2.5 px-4 text-right">{t('Adjust', 'আপডেট')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-cream-200 text-xs">
                    {filteredInventory.slice(0, 40).map((item) => {
                      const draftVal = stockDrafts[item.id] ?? String(item.stock_quantity);
                      const isDirty = stockDrafts[item.id] !== undefined && Number(stockDrafts[item.id]) !== item.stock_quantity;
                      return (
                        <tr key={item.id} className="hover:bg-cream-50/50">
                          <td className="py-2.5 px-4 font-mono">
                            <div className="font-semibold text-purple-950">{item.sku}</div>
                            <div className="text-[11px] text-purple-950/60 flex items-center gap-1.5">
                              <span
                                className="w-2.5 h-2.5 rounded-full border border-black/20 inline-block"
                                style={{ backgroundColor: item.color_code || '#1E293B' }}
                              />
                              {item.size} · {item.color}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-purple-950/85 max-w-[180px] truncate">{item.product_name_en}</td>
                          <td className="py-2.5 px-3 font-mono tabular-nums">
                            <span
                              className={`font-bold ${
                                item.is_out_of_stock
                                  ? 'text-rose-700'
                                  : item.is_low_stock
                                  ? 'text-amber-700'
                                  : 'text-emerald-700'
                              }`}
                            >
                              {item.stock_quantity}
                            </span>
                          </td>
                          <td className="py-2.5 px-4 text-right whitespace-nowrap">
                            {canEditRM && (
                              <div className="inline-flex items-center gap-1.5">
                                <input
                                  type="number"
                                  min={0}
                                  value={draftVal}
                                  onChange={(e) => setStockDrafts((prev) => ({ ...prev, [item.id]: e.target.value }))}
                                  className="w-16 px-2 py-1 text-xs font-mono tabular-nums border border-cream-300 rounded text-right"
                                />
                                <button
                                  type="button"
                                  disabled={!isDirty || savingStockId === item.id}
                                  onClick={() => handleAdjustStock(item.id, item.stock_quantity)}
                                  className="px-2 py-1 text-[11px] font-semibold bg-purple-950 text-white rounded disabled:opacity-40 cursor-pointer"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                    {filteredInventory.length === 0 && (
                      <tr>
                        <td colSpan={4} className="py-8 text-center text-xs text-purple-950/60">
                          {t('No matching inventory variants', 'কোনো স্টক ভ্যারিয়েন্ট পাওয়া যায়নি')}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Recent Stock Ledger */}
            {inventoryTxns.length > 0 && (
              <div className="bg-white border border-cream-300 rounded-xl p-4 space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-purple-950/65">
                  {t('Recent Stock Ledger', 'সাম্প্রতিক স্টক পরিবর্তন')}
                </h3>
                <div className="divide-y divide-cream-200">
                  {inventoryTxns.slice(0, 8).map((tx) => (
                    <div key={tx.id} className="py-2 flex items-center justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <span className="font-mono font-semibold text-purple-950">{tx.sku}</span>
                        <span className="text-purple-950/65 ml-2 truncate">{tx.product_name}</span>
                        <span className="text-[11px] text-purple-950/50 ml-2">· {tx.reason}</span>
                      </div>
                      <span
                        className={`font-mono tabular-nums font-bold shrink-0 ${
                          tx.quantity_change >= 0 ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {tx.quantity_change >= 0 ? `+${tx.quantity_change}` : tx.quantity_change} ({tx.new_stock})
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Promo Coupons Column */}
          <div className="space-y-4">
            <div className="bg-white border border-cream-300 rounded-xl p-4 space-y-3">
              <div className="flex items-center gap-2">
                <Tag className="w-4 h-4 text-orange-600" />
                <h3 className="text-xs font-bold uppercase tracking-wider text-purple-950">
                  {t('Promo Coupons', 'প্রোমো কুপন')}
                </h3>
              </div>

              {canCreateRM && (
                <form onSubmit={handleCreateCoupon} className="space-y-2.5 pb-3 border-b border-cream-200">
                  <input
                    ref={couponCodeInputRef}
                    value={couponCode}
                    onChange={(e) => setCouponCode(e.target.value)}
                    placeholder="CODE (e.g. EID20)"
                    className="w-full px-3 py-1.5 text-xs font-mono uppercase border border-cream-300 rounded-lg focus:outline-none focus:border-orange-500"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={couponType}
                      onChange={(e) => setCouponType(e.target.value as 'percentage' | 'fixed')}
                      className="px-2.5 py-1.5 text-xs border border-cream-300 rounded-lg bg-white"
                    >
                      <option value="percentage">% Percent</option>
                      <option value="fixed">৳ Fixed</option>
                    </select>
                    <input
                      type="number"
                      min={1}
                      value={couponValue}
                      onChange={(e) => setCouponValue(e.target.value)}
                      placeholder="Value"
                      className="px-2.5 py-1.5 text-xs font-mono tabular-nums border border-cream-300 rounded-lg"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={0}
                      value={couponMinOrder}
                      onChange={(e) => setCouponMinOrder(e.target.value)}
                      placeholder="Min order ৳"
                      className="flex-1 px-2.5 py-1.5 text-xs font-mono tabular-nums border border-cream-300 rounded-lg"
                    />
                    <button
                      type="submit"
                      disabled={savingCoupon}
                      className="px-3 py-1.5 text-xs font-bold bg-orange-600 hover:bg-orange-700 text-white rounded-lg disabled:opacity-50 cursor-pointer"
                    >
                      {t('Save', 'সংরক্ষণ')}
                    </button>
                  </div>
                </form>
              )}

              <div className="divide-y divide-cream-200">
                {coupons.map((cpn) => (
                  <div key={cpn.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                    <div>
                      <div className="font-mono font-bold text-purple-950">{cpn.code}</div>
                      <div className="text-[11px] text-purple-950/60 font-mono tabular-nums">
                        {cpn.discount_type === 'percentage' ? `${cpn.discount_value}% off` : `৳${cpn.discount_value} off`} · Min ৳{cpn.min_order_amount}
                      </div>
                    </div>
                    <span className={`text-[11px] font-semibold ${cpn.active ? 'text-emerald-700' : 'text-purple-950/45'}`}>
                      ● {cpn.active ? t('Active', 'সক্রিয়') : t('Inactive', 'নিষ্ক্রিয়')}
                    </span>
                  </div>
                ))}
                {coupons.length === 0 && (
                  <p className="py-4 text-center text-xs text-purple-950/60">
                    {t('No promo coupons yet', 'এখনো কোনো কুপন নেই')}
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Inspector Drawers */}
      {rmDrawerOpen && (
        <ReadyMadeInspectorDrawer
          product={editingRm}
          libraries={libraries}
          usage={libraryUsage}
          canCreateOptions={canCreateRM || canCreateCat}
          canEditOptions={canEditRM || canEditCat}
          canDeleteOptions={canDeleteRM || canDeleteCat}
          onClose={() => {
            setRmDrawerOpen(false);
            setEditingRm(null);
          }}
          onSaved={async () => {
            setRmDrawerOpen(false);
            setEditingRm(null);
            await handleDataMutated();
          }}
          onLibraryAdded={(next, nextUsage) => {
            setLibraries(next);
            if (nextUsage) setLibraryUsage(nextUsage);
            refreshCatalog();
          }}
        />
      )}

      {garmentDrawerOpen && (
        <BespokeGarmentDrawer
          garment={editingGarment}
          libraries={libraries}
          usage={libraryUsage}
          canCreateOptions={canCreateRM || canCreateCat}
          canEditOptions={canEditRM || canEditCat}
          canDeleteOptions={canDeleteRM || canDeleteCat}
          onClose={() => {
            setGarmentDrawerOpen(false);
            setEditingGarment(null);
          }}
          onSaved={async () => {
            setGarmentDrawerOpen(false);
            setEditingGarment(null);
            await handleDataMutated();
          }}
          onLibraryAdded={(next, nextUsage) => {
            setLibraries(next);
            if (nextUsage) setLibraryUsage(nextUsage);
            refreshCatalog();
          }}
        />
      )}

      {fabricDrawerOpen && (
        <FabricInspectorDrawer
          fabric={editingFabric}
          garments={garments}
          libraries={libraries}
          usage={libraryUsage}
          canCreateOptions={canCreateRM || canCreateCat}
          canEditOptions={canEditRM || canEditCat}
          canDeleteOptions={canDeleteRM || canDeleteCat}
          onClose={() => {
            setFabricDrawerOpen(false);
            setEditingFabric(null);
          }}
          onSaved={async () => {
            setFabricDrawerOpen(false);
            setEditingFabric(null);
            await handleDataMutated();
          }}
          onLibraryAdded={(next, nextUsage) => {
            setLibraries(next);
            if (nextUsage) setLibraryUsage(nextUsage);
            refreshCatalog();
          }}
        />
      )}
    </div>
  );
};
