import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  Plus,
  Minus,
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
  AlertTriangle,
  Tag,
  ExternalLink,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  ChevronDown,
  ChevronUp,
  Briefcase
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '../../context/AuthContext';
import { useTailor } from '../../context/TailorContext';
import { useRouter } from '../../context/RouterContext';
import { hasPermission } from '../../utils/permissions';
import { countAssignedGarmentsForFabric } from '../../utils/fabricCompatibility';
import { adminApi, apiRequest, productStudioApi } from '../../services/api';
import { LibraryUsageSummary, ProductLibraries } from '../../types/productStudio';
import { ReadyMadeProduct } from '../../types/readyMade';
import { ProductLibrariesManager } from './studio/ProductLibrariesManager';
import { ReadyMadeInspectorDrawer } from './studio/ReadyMadeInspectorDrawer';
import { BespokeGarmentDrawer } from './studio/BespokeGarmentDrawer';
import { FabricInspectorDrawer } from './studio/FabricInspectorDrawer';

type StudioTab = 'ready-made' | 'accessories' | 'bespoke' | 'fabrics' | 'libraries' | 'inventory';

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
  const { currentPath, search: routeSearch, navigate } = useRouter();

  const canViewRM = hasPermission(user, 'readyMade', 'view');
  const canCreateRM = hasPermission(user, 'readyMade', 'create');
  const canEditRM = hasPermission(user, 'readyMade', 'edit');
  const canDeleteRM = hasPermission(user, 'readyMade', 'delete');

  const canViewCat = hasPermission(user, 'catalog', 'view');
  const canCreateCat = hasPermission(user, 'catalog', 'create');
  const canEditCat = hasPermission(user, 'catalog', 'edit');
  const canDeleteCat = hasPermission(user, 'catalog', 'delete');

  const resolveTabFromPath = useCallback((): StudioTab => {
    if (routeSearch) {
      const params = new URLSearchParams(routeSearch);
      const tabParam = params.get('tab') as StudioTab | null;
      if (tabParam && ['ready-made', 'accessories', 'bespoke', 'fabrics', 'libraries', 'inventory'].includes(tabParam)) {
        if ((tabParam === 'ready-made' || tabParam === 'accessories') && !canViewRM) return canViewCat ? 'bespoke' : 'libraries';
        if (tabParam === 'inventory' && !canViewRM && !canViewCat) return 'libraries';
        if ((tabParam === 'bespoke' || tabParam === 'fabrics') && !canViewCat) return canViewRM ? 'ready-made' : 'libraries';
        return tabParam;
      }
    }
    const cleanPath = currentPath.split('?')[0];
    if (cleanPath.endsWith('/catalog') && canViewCat) return 'bespoke';
    if (cleanPath.endsWith('/accessories') && canViewRM) return 'accessories';
    if (cleanPath.endsWith('/ready-made') && canViewRM) return 'ready-made';
    if (canViewCat) return 'bespoke';
    if (canViewRM) return 'ready-made';
    return 'libraries';
  }, [currentPath, routeSearch, canViewRM, canViewCat]);

  const [activeTab, setActiveTab] = useState<StudioTab>(resolveTabFromPath);

  useEffect(() => {
    setActiveTab(resolveTabFromPath());
  }, [resolveTabFromPath]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Core datasets
  const [libraries, setLibraries] = useState<ProductLibraries>(EMPTY_LIBRARIES);
  const [libraryUsage, setLibraryUsage] = useState<LibraryUsageSummary | null>(null);
  const [readyMadeProducts, setReadyMadeProducts] = useState<ReadyMadeProduct[]>([]);
  const [garments, setGarments] = useState<any[]>([]);
  const [fabrics, setFabrics] = useState<any[]>([]);
  const liveGarmentIdSet = useMemo(() => new Set(garments.map((g) => g.id)), [garments]);
  const [inventoryItems, setInventoryItems] = useState<any[]>([]);
  const [inventoryTxns, setInventoryTxns] = useState<any[]>([]);
  const [coupons, setCoupons] = useState<any[]>([]);

  // Search, filters & sorting
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [bespokeCategoryFilter, setBespokeCategoryFilter] = useState('all');
  const [fabricAudienceFilter, setFabricAudienceFilter] = useState<'all' | 'men' | 'women' | 'kids'>('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [rmSort, setRmSort] = useState<'default' | 'name' | 'price_asc' | 'price_desc' | 'stock_asc' | 'stock_desc'>('default');
  const [garmentSort, setGarmentSort] = useState<'default' | 'name' | 'price_asc' | 'price_desc' | 'days_asc'>('default');
  const [fabricSort, setFabricSort] = useState<'default' | 'name' | 'price_asc' | 'price_desc' | 'stock_asc' | 'stock_desc'>('default');
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  // Bulk selection state
  const [selectedRmIds, setSelectedRmIds] = useState<string[]>([]);
  const [selectedGarmentIds, setSelectedGarmentIds] = useState<string[]>([]);
  const [selectedFabricIds, setSelectedFabricIds] = useState<string[]>([]);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkDeleteConfirm, setBulkDeleteConfirm] = useState(false);

  // Inventory sub-view, pagination & ledger
  const [inventoryView, setInventoryView] = useState<'ready-made' | 'fabrics'>(() =>
    canViewRM ? 'ready-made' : 'fabrics'
  );
  const [mobileInventoryPane, setMobileInventoryPane] = useState<'stock' | 'coupons'>('stock');
  const [inventoryLowOnly, setInventoryLowOnly] = useState(false);
  const [inventoryPage, setInventoryPage] = useState(1);
  const [showAllLedger, setShowAllLedger] = useState(false);
  const [fabricStockDrafts, setFabricStockDrafts] = useState<Record<string, string>>({});
  const [savingFabricStockId, setSavingFabricStockId] = useState<string | null>(null);

  // Ensure inventoryView matches current RBAC permissions
  useEffect(() => {
    if (!canViewRM && canViewCat) {
      setInventoryView('fabrics');
      setMobileInventoryPane('stock');
    } else if (canViewRM && !canViewCat && inventoryView === 'fabrics') {
      setInventoryView('ready-made');
    }
  }, [canViewRM, canViewCat, inventoryView]);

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

  // Coupon form (Create + Edit)
  const [editingCouponId, setEditingCouponId] = useState<string | null>(null);
  const [couponCode, setCouponCode] = useState('');
  const [couponType, setCouponType] = useState<'percentage' | 'fixed'>('percentage');
  const [couponValue, setCouponValue] = useState('10');
  const [couponMinOrder, setCouponMinOrder] = useState('1000');
  const [couponMaxDiscount, setCouponMaxDiscount] = useState('');
  const [couponUsageLimit, setCouponUsageLimit] = useState('');
  const [couponExpiresAt, setCouponExpiresAt] = useState('');
  const [couponActive, setCouponActive] = useState(true);
  const [savingCoupon, setSavingCoupon] = useState(false);
  const [confirmDeleteCouponId, setConfirmDeleteCouponId] = useState<string | null>(null);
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

  // Reset filters & selections when switching tabs
  useEffect(() => {
    setSearchQuery('');
    setCategoryFilter('all');
    setBespokeCategoryFilter('all');
    setFabricAudienceFilter('all');
    setStatusFilter('all');
    setRmSort('default');
    setGarmentSort('default');
    setFabricSort('default');
    setInventoryLowOnly(false);
    setMobileFiltersOpen(false);
    setConfirmDeleteId(null);
    setSelectedRmIds([]);
    setSelectedGarmentIds([]);
    setSelectedFabricIds([]);
    setBulkDeleteConfirm(false);
    setInventoryPage(1);
  }, [activeTab]);

  useEffect(() => {
    setInventoryPage(1);
  }, [searchQuery, inventoryLowOnly, inventoryView]);

  const handleDataMutated = async () => {
    setSelectedRmIds([]);
    setSelectedGarmentIds([]);
    setSelectedFabricIds([]);
    setBulkDeleteConfirm(false);
    await fetchAllData();
    await refreshCatalog();
  };

  const clothesProducts = useMemo(
    () => readyMadeProducts.filter((p) => (p.department || 'ready_made') !== 'accessories'),
    [readyMadeProducts]
  );

  const accessoryProducts = useMemo(
    () => readyMadeProducts.filter((p) => p.department === 'accessories'),
    [readyMadeProducts]
  );

  const isAccessoriesTab = activeTab === 'accessories';
  const activeCatalogProducts = isAccessoriesTab ? accessoryProducts : clothesProducts;

  // Filtered & sorted datasets
  const filteredRM = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = activeCatalogProducts.filter((p) => {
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
    if (rmSort === 'default') return list;
    return [...list].sort((a, b) => {
      const priceA = a.sale_price && a.sale_price < a.base_price ? a.sale_price : a.base_price;
      const priceB = b.sale_price && b.sale_price < b.base_price ? b.sale_price : b.base_price;
      const stockA = (a.variants || []).reduce((acc, v) => acc + (Number(v.stock_quantity) || 0), 0);
      const stockB = (b.variants || []).reduce((acc, v) => acc + (Number(v.stock_quantity) || 0), 0);
      if (rmSort === 'name') return a.name_en.localeCompare(b.name_en);
      if (rmSort === 'price_asc') return priceA - priceB;
      if (rmSort === 'price_desc') return priceB - priceA;
      if (rmSort === 'stock_asc') return stockA - stockB;
      if (rmSort === 'stock_desc') return stockB - stockA;
      return 0;
    });
  }, [activeCatalogProducts, searchQuery, categoryFilter, statusFilter, rmSort]);

  const filteredGarments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = garments.filter((g) => {
      if (categoryFilter !== 'all' && g.gender !== categoryFilter) return false;
      if (bespokeCategoryFilter !== 'all' && (g.categoryEn || '').toLowerCase() !== bespokeCategoryFilter.toLowerCase()) return false;
      if (statusFilter === 'active' && g.active === false) return false;
      if (statusFilter === 'hidden' && g.active !== false) return false;
      if (!q) return true;
      return (
        (g.nameEn || '').toLowerCase().includes(q) ||
        (g.nameBn || '').toLowerCase().includes(q) ||
        (g.categoryEn || '').toLowerCase().includes(q) ||
        (g.categoryBn || '').toLowerCase().includes(q)
      );
    });
    if (garmentSort === 'default') return list;
    return [...list].sort((a, b) => {
      if (garmentSort === 'name') return (a.nameEn || '').localeCompare(b.nameEn || '');
      if (garmentSort === 'price_asc') return (Number(a.basePrice) || 0) - (Number(b.basePrice) || 0);
      if (garmentSort === 'price_desc') return (Number(b.basePrice) || 0) - (Number(a.basePrice) || 0);
      if (garmentSort === 'days_asc') return (Number(a.standardDays) || 0) - (Number(b.standardDays) || 0);
      return 0;
    });
  }, [garments, searchQuery, categoryFilter, bespokeCategoryFilter, statusFilter, garmentSort]);

  const filteredFabrics = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = fabrics.filter((f) => {
      if (fabricAudienceFilter !== 'all' && (f.gender || 'men') !== fabricAudienceFilter) return false;
      if (categoryFilter !== 'all' && f.materialCategory !== categoryFilter) return false;
      if (statusFilter === 'in_stock' && f.inStock === false) return false;
      if (statusFilter === 'low_stock' && Number(f.stockGaz ?? 0) > Number(f.lowStockThresholdGaz ?? 15)) return false;
      if (!q) return true;
      return (
        (f.nameEn || '').toLowerCase().includes(q) ||
        (f.nameBn || '').toLowerCase().includes(q) ||
        (f.sku || '').toLowerCase().includes(q) ||
        (f.colorName || '').toLowerCase().includes(q) ||
        (f.colorNameBn || '').toLowerCase().includes(q)
      );
    });
    if (fabricSort === 'default') return list;
    return [...list].sort((a, b) => {
      if (fabricSort === 'name') return (a.nameEn || '').localeCompare(b.nameEn || '');
      if (fabricSort === 'price_asc') return (Number(a.pricePerGaz) || 0) - (Number(b.pricePerGaz) || 0);
      if (fabricSort === 'price_desc') return (Number(b.pricePerGaz) || 0) - (Number(a.pricePerGaz) || 0);
      if (fabricSort === 'stock_asc') return (Number(a.stockGaz) || 0) - (Number(b.stockGaz) || 0);
      if (fabricSort === 'stock_desc') return (Number(b.stockGaz) || 0) - (Number(a.stockGaz) || 0);
      return 0;
    });
  }, [fabrics, searchQuery, fabricAudienceFilter, categoryFilter, statusFilter, fabricSort]);

  // Auto-prune hidden selections & stale inline delete confirmations when filters change
  useEffect(() => {
    const visibleIds = new Set(filteredRM.map((p) => p.id));
    setSelectedRmIds((prev) => {
      const next = prev.filter((id) => visibleIds.has(id));
      return next.length === prev.length ? prev : next;
    });
    setConfirmDeleteId((prev) =>
      prev && (activeTab === 'ready-made' || activeTab === 'accessories') && !visibleIds.has(prev) ? null : prev
    );
  }, [filteredRM, activeTab]);

  useEffect(() => {
    const visibleIds = new Set(filteredGarments.map((g) => g.id));
    setSelectedGarmentIds((prev) => {
      const next = prev.filter((id) => visibleIds.has(id));
      return next.length === prev.length ? prev : next;
    });
    setConfirmDeleteId((prev) => (prev && activeTab === 'bespoke' && !visibleIds.has(prev) ? null : prev));
  }, [filteredGarments, activeTab]);

  useEffect(() => {
    const visibleIds = new Set(filteredFabrics.map((f) => f.id));
    setSelectedFabricIds((prev) => {
      const next = prev.filter((id) => visibleIds.has(id));
      return next.length === prev.length ? prev : next;
    });
    setConfirmDeleteId((prev) => (prev && activeTab === 'fabrics' && !visibleIds.has(prev) ? null : prev));
  }, [filteredFabrics, activeTab]);

  const filteredInventory = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return inventoryItems.filter((item) => {
      if (inventoryLowOnly && !item.is_low_stock && !item.is_out_of_stock) return false;
      if (!q) return true;
      return (
        (item.sku || '').toLowerCase().includes(q) ||
        (item.product_name_en || '').toLowerCase().includes(q) ||
        (item.product_name_bn || '').toLowerCase().includes(q) ||
        (item.size || '').toLowerCase().includes(q) ||
        (item.color || '').toLowerCase().includes(q)
      );
    });
  }, [inventoryItems, searchQuery, inventoryLowOnly]);

  const filteredFabricInventory = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return fabrics.filter((f) => {
      const gaz = Number(f.stockGaz ?? 0);
      const threshold = Number(f.lowStockThresholdGaz ?? 15);
      if (inventoryLowOnly && gaz > threshold) return false;
      if (!q) return true;
      return (
        (f.sku || '').toLowerCase().includes(q) ||
        (f.nameEn || '').toLowerCase().includes(q) ||
        (f.nameBn || '').toLowerCase().includes(q) ||
        (f.colorName || '').toLowerCase().includes(q) ||
        (f.colorNameBn || '').toLowerCase().includes(q)
      );
    });
  }, [fabrics, searchQuery, inventoryLowOnly]);

  const inventoryStats = useMemo(() => {
    const totalSkus = inventoryItems.length;
    const lowStock = inventoryItems.filter((i) => i.is_low_stock).length;
    const outOfStock = inventoryItems.filter((i) => i.is_out_of_stock).length;
    const reservedUnits = inventoryItems.reduce((acc, i) => acc + (Number(i.reserved_quantity) || 0), 0);
    return { totalSkus, lowStock, outOfStock, reservedUnits };
  }, [inventoryItems]);

  const fabricInventoryStats = useMemo(() => {
    const totalFabrics = fabrics.length;
    const lowStock = fabrics.filter((f) => {
      const g = Number(f.stockGaz ?? 0);
      const th = Number(f.lowStockThresholdGaz ?? 15);
      return g > 0 && g <= th;
    }).length;
    const outOfStock = fabrics.filter((f) => Number(f.stockGaz ?? 0) <= 0).length;
    const totalGaz = Math.round(fabrics.reduce((acc, f) => acc + (Number(f.stockGaz) || 0), 0) * 10) / 10;
    return { totalFabrics, lowStock, outOfStock, totalGaz };
  }, [fabrics]);

  const INVENTORY_PAGE_SIZE = 20;
  const totalInventoryPages = Math.max(1, Math.ceil(filteredInventory.length / INVENTORY_PAGE_SIZE));
  const safeInventoryPage = Math.min(inventoryPage, totalInventoryPages);
  const paginatedInventory = useMemo(() => {
    const start = (safeInventoryPage - 1) * INVENTORY_PAGE_SIZE;
    return filteredInventory.slice(start, start + INVENTORY_PAGE_SIZE);
  }, [filteredInventory, safeInventoryPage]);

  // Active filter counters & reset helpers
  const rmFilterCount = (categoryFilter !== 'all' ? 1 : 0) + (statusFilter !== 'all' ? 1 : 0) + (rmSort !== 'default' ? 1 : 0);
  const bespokeFilterCount =
    (categoryFilter !== 'all' ? 1 : 0) +
    (bespokeCategoryFilter !== 'all' ? 1 : 0) +
    (statusFilter !== 'all' ? 1 : 0) +
    (garmentSort !== 'default' ? 1 : 0);
  const fabricFilterCount =
    (fabricAudienceFilter !== 'all' ? 1 : 0) +
    (categoryFilter !== 'all' ? 1 : 0) +
    (statusFilter !== 'all' ? 1 : 0) +
    (fabricSort !== 'default' ? 1 : 0);

  const hasRmFilters = Boolean(searchQuery.trim()) || rmFilterCount > 0;
  const hasBespokeFilters = Boolean(searchQuery.trim()) || bespokeFilterCount > 0;
  const hasFabricFilters = Boolean(searchQuery.trim()) || fabricFilterCount > 0;
  const hasInventoryFilters = Boolean(searchQuery.trim()) || inventoryLowOnly;

  const resetRmFilters = () => {
    setSearchQuery('');
    setCategoryFilter('all');
    setStatusFilter('all');
    setRmSort('default');
  };

  const resetBespokeFilters = () => {
    setSearchQuery('');
    setCategoryFilter('all');
    setBespokeCategoryFilter('all');
    setStatusFilter('all');
    setGarmentSort('default');
  };

  const resetFabricFilters = () => {
    setSearchQuery('');
    setFabricAudienceFilter('all');
    setCategoryFilter('all');
    setStatusFilter('all');
    setFabricSort('default');
  };

  const resetInventoryFilters = () => {
    setSearchQuery('');
    setInventoryLowOnly(false);
  };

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
    if (nextStock && Number(f.stockGaz ?? 0) <= 0) {
      toast.error(
        t(
          'Cannot mark fabric In Stock when yardage is 0 Gaz. Restock yardage first.',
          'মজুত ০ গজ হলে স্টকে দেখানো যাবে না। আগে গজ যোগ করুন।'
        )
      );
      setEditingFabric(f);
      setFabricDrawerOpen(true);
      return;
    }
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

  // Bulk Actions
  const handleBulkRmStatus = async (status: 'published' | 'draft' | 'archived') => {
    if (!canEditRM || selectedRmIds.length === 0) return;
    setBulkBusy(true);
    try {
      await Promise.all(selectedRmIds.map((id) => productStudioApi.updateReadyMadeProduct(id, { status })));
      toast.success(t(`Updated ${selectedRmIds.length} product(s) to ${status}`, `${selectedRmIds.length}টি প্রোডাক্ট আপডেট হয়েছে`));
      await handleDataMutated();
    } catch (err: any) {
      toast.error(err.message || 'Bulk update failed');
    } finally {
      setBulkBusy(false);
    }
  };

  const handleBulkRmDelete = async () => {
    if (!canDeleteRM || selectedRmIds.length === 0) return;
    setBulkBusy(true);
    try {
      await Promise.all(selectedRmIds.map((id) => productStudioApi.deleteReadyMadeProduct(id)));
      toast.success(t(`Deleted ${selectedRmIds.length} product(s)`, `${selectedRmIds.length}টি প্রোডাক্ট মুছে ফেলা হয়েছে`));
      await handleDataMutated();
    } catch (err: any) {
      toast.error(err.message || 'Bulk delete failed');
    } finally {
      setBulkBusy(false);
    }
  };

  const handleBulkGarmentVisibility = async (active: boolean) => {
    if (!canEditCat || selectedGarmentIds.length === 0) return;
    setBulkBusy(true);
    try {
      await Promise.all(selectedGarmentIds.map((id) => adminApi.updateGarment(id, { active })));
      toast.success(t(`Updated ${selectedGarmentIds.length} garment(s)`, `${selectedGarmentIds.length}টি পোশাক আপডেট হয়েছে`));
      await handleDataMutated();
    } catch (err: any) {
      toast.error(err.message || 'Bulk update failed');
    } finally {
      setBulkBusy(false);
    }
  };

  const handleBulkGarmentDelete = async () => {
    if (!canDeleteCat || selectedGarmentIds.length === 0) return;
    setBulkBusy(true);
    try {
      await Promise.all(selectedGarmentIds.map((id) => adminApi.deleteGarment(id)));
      toast.success(t(`Deleted ${selectedGarmentIds.length} garment(s)`, `${selectedGarmentIds.length}টি পোশাক মুছে ফেলা হয়েছে`));
      await handleDataMutated();
    } catch (err: any) {
      toast.error(err.message || 'Bulk delete failed');
    } finally {
      setBulkBusy(false);
    }
  };

  const handleBulkFabricStock = async (inStock: boolean) => {
    if (!canEditCat || selectedFabricIds.length === 0) return;
    const targets = fabrics.filter((f) => selectedFabricIds.includes(f.id));
    const eligible = inStock ? targets.filter((f) => Number(f.stockGaz ?? 0) > 0) : targets;
    const skippedCount = targets.length - eligible.length;
    if (eligible.length === 0) {
      toast.error(t('Selected fabrics have 0 Gaz stock. Restock yardage first.', 'নির্বাচিত কাপড়গুলোর মজুত ০ গজ। আগে গজ যোগ করুন।'));
      return;
    }
    setBulkBusy(true);
    try {
      await Promise.all(eligible.map((f) => adminApi.updateFabric(f.id, { inStock })));
      toast.success(
        skippedCount > 0
          ? t(`Updated ${eligible.length} fabric(s) (${skippedCount} skipped with 0 Gaz)`, `${eligible.length}টি আপডেট (${skippedCount}টি ০ গজ বাদ)`)
          : t(`Updated ${eligible.length} fabric(s)`, `${eligible.length}টি কাপড় আপডেট হয়েছে`)
      );
      await handleDataMutated();
    } catch (err: any) {
      toast.error(err.message || 'Bulk update failed');
    } finally {
      setBulkBusy(false);
    }
  };

  const handleBulkFabricDelete = async () => {
    if (!canDeleteCat || selectedFabricIds.length === 0) return;
    setBulkBusy(true);
    try {
      await Promise.all(selectedFabricIds.map((id) => adminApi.deleteFabric(id)));
      toast.success(t(`Deleted ${selectedFabricIds.length} fabric(s)`, `${selectedFabricIds.length}টি কাপড় মুছে ফেলা হয়েছে`));
      await handleDataMutated();
    } catch (err: any) {
      toast.error(err.message || 'Bulk delete failed');
    } finally {
      setBulkBusy(false);
    }
  };

  // Actions: Inventory Adjust & Quick +/- Steppers
  const handleAdjustStock = async (variantId: string, fallbackQty: number, overrideQty?: number) => {
    if (!canEditRM) return;
    const raw = stockDrafts[variantId];
    const nextQty = overrideQty !== undefined ? overrideQty : raw !== undefined ? Number(raw) : fallbackQty;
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
          reason: overrideQty !== undefined ? 'Quick +/- via Product Studio' : 'Adjusted via Product Studio'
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

  const handleAdjustFabricYardage = async (fabric: any, overrideGaz?: number) => {
    if (!canEditCat) return;
    const currentGaz = Number(fabric.stockGaz ?? 0);
    const raw = fabricStockDrafts[fabric.id];
    const nextGaz = overrideGaz !== undefined ? overrideGaz : raw !== undefined ? Number(raw) : currentGaz;
    if (isNaN(nextGaz) || nextGaz < 0) {
      toast.error(t('Enter a valid non-negative yardage in Gaz', 'সঠিক গজ সংখ্যা দিন'));
      return;
    }
    setSavingFabricStockId(fabric.id);
    try {
      await adminApi.updateFabric(fabric.id, {
        stockGaz: nextGaz,
        ...(nextGaz === 0 ? { inStock: false } : currentGaz <= 0 && nextGaz > 0 ? { inStock: true } : {})
      });
      toast.success(t('Fabric yardage updated', 'কাপড়ের গজ আপডেট হয়েছে'));
      setFabricStockDrafts((prev) => {
        const copy = { ...prev };
        delete copy[fabric.id];
        return copy;
      });
      await handleDataMutated();
    } catch (err: any) {
      toast.error(err.message || 'Failed to adjust fabric stock');
    } finally {
      setSavingFabricStockId(null);
    }
  };

  const resetCouponForm = () => {
    setEditingCouponId(null);
    setCouponCode('');
    setCouponType('percentage');
    setCouponValue('10');
    setCouponMinOrder('1000');
    setCouponMaxDiscount('');
    setCouponUsageLimit('');
    setCouponExpiresAt('');
    setCouponActive(true);
  };

  const startEditCoupon = (cpn: any) => {
    setConfirmDeleteCouponId(null);
    setEditingCouponId(cpn.id);
    setCouponCode(cpn.code || '');
    setCouponType(cpn.discount_type === 'fixed' ? 'fixed' : 'percentage');
    setCouponValue(String(cpn.discount_value ?? 10));
    setCouponMinOrder(String(cpn.min_order_amount ?? 0));
    setCouponMaxDiscount(cpn.max_discount ? String(cpn.max_discount) : '');
    setCouponUsageLimit(cpn.usage_limit ? String(cpn.usage_limit) : '');
    setCouponExpiresAt(cpn.expires_at ? String(cpn.expires_at).slice(0, 10) : '');
    setCouponActive(cpn.active !== false);
    setMobileInventoryPane('coupons');
    setTimeout(() => couponCodeInputRef.current?.focus(), 40);
  };

  const handleSaveCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!couponCode.trim()) {
      couponCodeInputRef.current?.focus();
      toast.error(t('Please enter a coupon code before saving.', 'সংরক্ষণ করার আগে একটি কুপন কোড দিন।'));
      return;
    }
    const valNum = Number(couponValue);
    if (isNaN(valNum) || valNum <= 0) {
      toast.error(t('Discount value must be greater than 0.', 'ছাড়ের পরিমাণ ০-এর বেশি হতে হবে।'));
      return;
    }
    if (couponType === 'percentage' && valNum > 100) {
      toast.error(t('Percentage discount cannot exceed 100%.', 'শতকরা ছাড় ১০০%-এর বেশি হতে পারবে না।'));
      return;
    }

    setSavingCoupon(true);
    try {
      const payload: Record<string, any> = {
        code: couponCode.trim().toUpperCase(),
        discount_type: couponType,
        discount_value: valNum,
        min_order_amount: Math.max(0, Number(couponMinOrder) || 0),
        max_discount: couponMaxDiscount.trim() ? Math.max(0, Number(couponMaxDiscount) || 0) : editingCouponId ? null : undefined,
        usage_limit: couponUsageLimit.trim() ? Math.max(1, Math.floor(Number(couponUsageLimit) || 1)) : editingCouponId ? null : undefined,
        expires_at: couponExpiresAt.trim() ? new Date(`${couponExpiresAt}T23:59:59.000Z`).toISOString() : editingCouponId ? null : undefined,
        active: couponActive
      };
      if (editingCouponId) {
        await productStudioApi.updateCoupon(editingCouponId, payload);
        toast.success(t(`Coupon ${payload.code} updated`, `কুপন ${payload.code} আপডেট হয়েছে`));
      } else {
        await productStudioApi.createCoupon(payload);
        toast.success(t(`Coupon ${payload.code} saved`, `কুপন ${payload.code} সংরক্ষিত হয়েছে`));
      }
      resetCouponForm();
      await fetchAllData();
    } catch (err: any) {
      toast.error(err.message || 'Failed to save coupon');
    } finally {
      setSavingCoupon(false);
    }
  };

  const handleToggleCouponActive = async (cpn: any) => {
    if (!canEditRM) return;
    try {
      await productStudioApi.updateCoupon(cpn.id, { active: cpn.active === false });
      toast.success(cpn.active === false ? t('Coupon activated', 'কুপন সক্রিয় হয়েছে') : t('Coupon deactivated', 'কুপন নিষ্ক্রিয় হয়েছে'));
      await fetchAllData();
    } catch (err: any) {
      toast.error(err.message || 'Failed to update coupon');
    }
  };

  const handleDeleteCoupon = async (id: string) => {
    if (!canDeleteRM) return;
    try {
      await productStudioApi.deleteCoupon(id);
      toast.success(t('Coupon deleted', 'কুপন মুছে ফেলা হয়েছে'));
      setConfirmDeleteCouponId(null);
      if (editingCouponId === id) resetCouponForm();
      await fetchAllData();
    } catch (err: any) {
      toast.error(err.message || 'Failed to delete coupon');
    }
  };

  const rmCategories = useMemo(() => {
    const fromProducts = activeCatalogProducts.map((p) => p.category).filter(Boolean);
    const fromLib = (libraries.categories || [])
      .filter((c) => {
        if (c.active === false) return false;
        return isAccessoriesTab
          ? c.scope === 'accessories' || c.scope === 'all'
          : c.scope === 'ready_made' || c.scope === 'all';
      })
      .map((c) => c.name_en);
    return Array.from(new Set([...fromProducts, ...fromLib]));
  }, [activeCatalogProducts, libraries.categories, isAccessoriesTab]);

  const bespokeCategories = useMemo(() => {
    const fromGarments = garments.map((g) => g.categoryEn).filter(Boolean);
    const fromLib = (libraries.categories || [])
      .filter((c) => c.active !== false && (c.scope === 'bespoke' || c.scope === 'all'))
      .map((c) => c.name_en);
    return Array.from(new Set([...fromGarments, ...fromLib]));
  }, [garments, libraries.categories]);

  const fabricCategories = useMemo(
    () => Array.from(new Set(fabrics.map((f) => f.materialCategory).filter(Boolean))),
    [fabrics]
  );

  const formatCategoryLabel = (nameEn: string) => {
    const matched = (libraries.categories || []).find(
      (c) => c.name_en.toLowerCase() === (nameEn || '').toLowerCase()
    );
    if (matched) return t(matched.name_en, matched.name_bn || matched.name_en);
    return nameEn;
  };

  const formatMaterialFilterLabel = (slug: string) => {
    const matched = (libraries.categories || []).find(
      (c) => (c.scope === 'fabric' || c.scope === 'all') && c.slug.toLowerCase() === (slug || '').toLowerCase()
    );
    if (matched) return t(matched.name_en, matched.name_bn || matched.name_en);
    return (slug || '').replace(/[_-]+/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase());
  };

  const formatGenderLabel = (gender?: string) => {
    if (gender === 'women') return t('Women', 'নারী');
    if (gender === 'kids') return t('Kids', 'শিশু');
    return t('Men', 'পুরুষ');
  };

  const libraryTotalCount =
    (libraries.categories?.length || 0) +
    (libraries.sizes?.length || 0) +
    (libraries.colors?.length || 0) +
    (libraries.attributes?.length || 0) +
    (libraries.design_templates?.length || 0);

  const tabs: { id: StudioTab; label: string; count?: number; icon: React.ComponentType<{ className?: string }>; visible: boolean }[] = [
    { id: 'bespoke', label: t('Custom Tailoring', 'কাস্টম সেলাই'), count: garments.length, icon: Scissors, visible: canViewCat },
    { id: 'fabrics', label: t('Fabrics', 'কাপড়'), count: fabrics.length, icon: Layers, visible: canViewCat },
    { id: 'ready-made', label: t('Ready-Made', 'রেডিমেড'), count: clothesProducts.length, icon: Shirt, visible: canViewRM },
    { id: 'accessories', label: t('Others', 'অন্যান্য'), count: accessoryProducts.length, icon: Briefcase, visible: canViewRM },
    {
      id: 'inventory',
      label: canViewRM ? t('Stock & Coupons', 'স্টক ও কুপন') : t('Fabric Stock', 'কাপড়ের স্টক'),
      icon: Boxes,
      visible: canViewRM || canViewCat
    },
    {
      id: 'libraries',
      label: t('Options & Sizes', 'অপশন ও সাইজ'),
      count: libraryTotalCount,
      icon: SlidersHorizontal,
      visible: canViewRM || canViewCat
    }
  ];

  const primaryAction = () => {
    if ((activeTab === 'ready-made' || activeTab === 'accessories') && canCreateRM) {
      return (
        <button
          type="button"
          onClick={() => {
            setEditingRm(null);
            setRmDrawerOpen(true);
          }}
          className="min-h-[42px] px-4 py-2 text-xs font-semibold bg-[#1E293B] hover:bg-[#0F172A] text-white rounded-xl inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
        >
          <Plus className="w-4 h-4" />
          {activeTab === 'accessories'
            ? t('New Other Item', 'নতুন অন্যান্য পণ্য')
            : t('New Ready-Made Product', 'নতুন রেডিমেড প্রোডাক্ট')}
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
          className="min-h-[42px] px-4 py-2 text-xs font-semibold bg-[#1E293B] hover:bg-[#0F172A] text-white rounded-xl inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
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
          className="min-h-[42px] px-4 py-2 text-xs font-semibold bg-[#1E293B] hover:bg-[#0F172A] text-white rounded-xl inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
        >
          <Plus className="w-4 h-4" />
          {t('New Fabric', 'নতুন কাপড়')}
        </button>
      );
    }
    return null;
  };

  const showingFabricInventory = inventoryView === 'fabrics' || !canViewRM;

  const handleSelectStudioTab = (tabId: StudioTab) => {
    setActiveTab(tabId);
    const base = currentPath.split('?')[0];
    navigate(`${base}?tab=${tabId}`, { replace: true, scroll: false });
  };

  return (
    <div className="space-y-5">
      {/* Studio Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-[#DCE0E6]">
        <div>
          <h1 className="text-xl sm:text-2xl lg:text-[26px] font-bold text-[#0F172A] font-serif-title tracking-tight">
            {t('Shop Products', 'পণ্য ও স্টক')}
          </h1>
          <p className="text-xs lg:text-[13.5px] text-[#475569] mt-0.5">
            {activeTab === 'libraries'
              ? t(
                  'Manage reusable categories, sizes, colors, fabric attributes, and design templates used across your catalog.',
                  'আপনার দোকানের ক্যাটাগরি, সাইজ, রঙ, কাপড়ের ধরন ও ডিজাইন টেমপ্লেট এখান থেকে পরিচালনা করুন।'
                )
              : t(
                  'Manage custom tailoring garments, fabrics, ready-made clothes, others, stock, promo coupons, and reusable options.',
                  'কাস্টম সেলাই পোশাক, কাপড়, রেডিমেড পোশাক, অন্যান্য পণ্য, স্টক, কুপন এবং অপশন-সাইজ এক জায়গা থেকে পরিচালনা করুন।'
                )}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={fetchAllData}
            className="min-w-[42px] min-h-[42px] lg:min-w-[38px] lg:min-h-[38px] flex items-center justify-center border border-[#C5CBD4] bg-[#FCFBF8] hover:bg-[#EFECE6] rounded-xl text-[#334155] hover:text-[#0F172A] cursor-pointer transition-colors shrink-0"
            title={t('Refresh catalog', 'রিফ্রেশ')}
            aria-label={t('Refresh catalog', 'রিফ্রেশ')}
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          {primaryAction()}
        </div>
      </div>

      {/* Top Segmented Navigation */}
      <div className="flex items-center gap-1 lg:gap-1.5 border-b border-[#DCE0E6] overflow-x-auto no-scrollbar">
        {tabs
          .filter((tab) => tab.visible)
          .map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleSelectStudioTab(tab.id)}
                className={`min-h-[44px] lg:min-h-[40px] flex items-center gap-2 px-3.5 lg:px-4 py-2.5 lg:py-2 text-xs lg:text-[13.5px] font-semibold border-b-2 whitespace-nowrap transition-colors cursor-pointer shrink-0 ${
                  isActive
                    ? 'border-[#1E293B] text-[#0F172A]'
                    : 'border-transparent text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                <Icon className="w-3.5 h-3.5 lg:w-4 lg:h-4" />
                <span>{tab.label}</span>
                {tab.count !== undefined && (
                  <span className="text-[11px] lg:text-[12px] font-mono tabular-nums text-[#64748B]">{tab.count}</span>
                )}
              </button>
            );
          })}
      </div>

      {/* Error State */}
      {error && (
        <div className="p-4 border border-rose-200 bg-rose-50 rounded-2xl flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-rose-800 font-medium">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={fetchAllData}
            className="min-h-[40px] px-3.5 py-1.5 text-xs font-semibold bg-[#FCFBF8] border border-rose-300 rounded-xl text-rose-800 hover:bg-rose-100 cursor-pointer whitespace-nowrap shrink-0"
          >
            {t('Retry', 'আবার চেষ্টা করুন')}
          </button>
        </div>
      )}

      {/* TAB 1 & 2: READY-MADE CLOTHES & ACCESSORIES */}
      {(activeTab === 'ready-made' || activeTab === 'accessories') && (
        <div className="space-y-4">
          {/* Toolbar with Collapsible Mobile Filters */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-2">
              <div className="relative flex-1 min-w-0">
                <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={
                    isAccessoriesTab
                      ? t('Search other items by name, category, or SKU...', 'নাম, ক্যাটাগরি বা SKU দিয়ে অন্যান্য পণ্য খুঁজুন...')
                      : t('Search ready-made by name, category, or SKU...', 'নাম, ক্যাটাগরি বা SKU খুঁজুন...')
                  }
                  className="w-full min-h-[44px] pl-9 pr-3 py-2 text-xs bg-[#FCFBF8] border border-[#C5CBD4] rounded-xl text-[#0F172A] placeholder:text-[#64748B] focus:outline-none focus:border-[#1E293B]"
                />
              </div>
              <button
                type="button"
                onClick={() => setMobileFiltersOpen((v) => !v)}
                className={`md:hidden min-h-[44px] px-3 py-2 text-xs font-semibold border rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  mobileFiltersOpen || rmFilterCount > 0
                    ? 'bg-[#1E293B] text-white border-[#1E293B]'
                    : 'bg-[#FCFBF8] text-[#0F172A] border-[#C5CBD4]'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>{t('Filter', 'ফিল্টার')}</span>
                {rmFilterCount > 0 && <span className="font-mono tabular-nums">({rmFilterCount})</span>}
                {mobileFiltersOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>
              {hasRmFilters && (
                <button
                  type="button"
                  onClick={resetRmFilters}
                  className="hidden md:inline-flex min-h-[44px] px-3 py-2 text-xs font-semibold bg-[#FCFBF8] border border-[#C5CBD4] hover:bg-[#EFECE6] text-[#334155] rounded-xl items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  {t('Reset', 'রিসেট')}
                </button>
              )}
            </div>

            <div className={`${mobileFiltersOpen ? 'grid' : 'hidden'} md:flex grid-cols-1 sm:grid-cols-3 md:flex-wrap items-center gap-2`}>
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="min-h-[42px] px-3 py-2 text-xs bg-[#FCFBF8] border border-[#C5CBD4] rounded-xl text-[#0F172A] focus:outline-none focus:border-[#1E293B]"
              >
                <option value="all">{t('All Categories', 'সব ক্যাটাগরি')}</option>
                {rmCategories.map((c) => (
                  <option key={c} value={c}>
                    {formatCategoryLabel(c)}
                  </option>
                ))}
              </select>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="min-h-[42px] px-3 py-2 text-xs bg-[#FCFBF8] border border-[#C5CBD4] rounded-xl text-[#0F172A] focus:outline-none focus:border-[#1E293B]"
              >
                <option value="all">{t('All Status', 'সব স্ট্যাটাস')}</option>
                <option value="published">{t('Published', 'পাবলিশড')}</option>
                <option value="draft">{t('Draft', 'ড্রাফট')}</option>
                <option value="archived">{t('Archived', 'আর্কাইভ')}</option>
              </select>
              <select
                aria-label={t('Sort ready-made products', 'সাজান')}
                value={rmSort}
                onChange={(e) => setRmSort(e.target.value as any)}
                className="min-h-[42px] px-3 py-2 text-xs bg-[#FCFBF8] border border-[#C5CBD4] rounded-xl text-[#0F172A] focus:outline-none focus:border-[#1E293B]"
              >
                <option value="default">{t('Default Order', 'ডিফল্ট ক্রম')}</option>
                <option value="name">{t('Name A–Z', 'নাম ক–হ')}</option>
                <option value="price_asc">{t('Price: Low to High', 'দাম: কম থেকে বেশি')}</option>
                <option value="price_desc">{t('Price: High to Low', 'দাম: বেশি থেকে কম')}</option>
                <option value="stock_asc">{t('Stock: Low to High', 'স্টক: কম থেকে বেশি')}</option>
                <option value="stock_desc">{t('Stock: High to Low', 'স্টক: বেশি থেকে কম')}</option>
              </select>
              {hasRmFilters && (
                <button
                  type="button"
                  onClick={resetRmFilters}
                  className="md:hidden min-h-[42px] px-3 py-2 text-xs font-semibold bg-[#F6F4EF] border border-[#C5CBD4] text-[#0F172A] rounded-xl inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  {t('Reset Filters', 'ফিল্টার রিসেট')}
                </button>
              )}
            </div>
          </div>

          {selectedRmIds.length > 0 && (canEditRM || canDeleteRM) && (
            <div className="px-4 py-3 bg-[#EFECE6] border border-[#C5CBD4] rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-[#0F172A] font-mono tabular-nums">
                {selectedRmIds.length} {t('selected', 'নির্বাচিত')}
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {canEditRM && (
                  <>
                    <button
                      type="button"
                      disabled={bulkBusy}
                      onClick={() => handleBulkRmStatus('published')}
                      className="min-h-[38px] px-3 py-1.5 bg-[#FCFBF8] border border-[#C5CBD4] hover:border-emerald-600 text-emerald-800 rounded-lg font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap"
                    >
                      {t('Publish', 'পাবলিশ')}
                    </button>
                    <button
                      type="button"
                      disabled={bulkBusy}
                      onClick={() => handleBulkRmStatus('draft')}
                      className="min-h-[38px] px-3 py-1.5 bg-[#FCFBF8] border border-[#C5CBD4] hover:border-amber-600 text-amber-800 rounded-lg font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap"
                    >
                      {t('Move to Draft', 'ড্রাফট')}
                    </button>
                    <button
                      type="button"
                      disabled={bulkBusy}
                      onClick={() => handleBulkRmStatus('archived')}
                      className="min-h-[38px] px-3 py-1.5 bg-[#FCFBF8] border border-[#C5CBD4] hover:border-[#1E293B] text-[#0F172A] rounded-lg font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap"
                    >
                      {t('Archive', 'আর্কাইভ')}
                    </button>
                  </>
                )}
                {canDeleteRM && (
                  bulkDeleteConfirm ? (
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={bulkBusy}
                        onClick={handleBulkRmDelete}
                        className="min-h-[38px] px-3 py-1.5 bg-rose-600 text-white rounded-lg font-semibold cursor-pointer whitespace-nowrap"
                      >
                        {t('Confirm Delete', 'নিশ্চিত মুছুন')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setBulkDeleteConfirm(false)}
                        className="min-h-[38px] px-3 py-1.5 bg-[#FCFBF8] border border-[#C5CBD4] text-[#0F172A] rounded-lg cursor-pointer whitespace-nowrap"
                      >
                        {t('Cancel', 'না')}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={bulkBusy}
                      onClick={() => setBulkDeleteConfirm(true)}
                      className="min-h-[38px] px-3 py-1.5 bg-rose-50 border border-rose-200 hover:bg-rose-100 text-rose-700 rounded-lg font-semibold cursor-pointer whitespace-nowrap"
                    >
                      {t('Delete Selected', 'মুছে ফেলুন')}
                    </button>
                  )
                )}
                <button
                  type="button"
                  onClick={() => { setSelectedRmIds([]); setBulkDeleteConfirm(false); }}
                  className="min-h-[38px] px-2.5 py-1.5 text-[#475569] hover:text-[#0F172A] cursor-pointer whitespace-nowrap"
                >
                  {t('Clear', 'বাতিল')}
                </button>
              </div>
            </div>
          )}

          {/* List Container */}
          <div className="bg-[#FCFBF8] border border-[#DCE0E6] rounded-2xl overflow-hidden">
            {loading ? (
              <div className="p-5 space-y-3">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="h-14 bg-[#EFECE6] rounded-xl animate-pulse" />
                ))}
              </div>
            ) : filteredRM.length === 0 ? (
              <div className="p-10 text-center space-y-3">
                <p className="text-sm font-semibold text-[#0F172A]">
                  {isAccessoriesTab
                    ? t('No other items match your view', 'কোনো অন্যান্য পণ্য পাওয়া যায়নি')
                    : t('No ready-made products match your view', 'কোনো রেডিমেড প্রোডাক্ট পাওয়া যায়নি')}
                </p>
                <p className="text-xs text-[#475569]">
                  {isAccessoriesTab
                    ? t('Create a new item or adjust your search filters.', 'নতুন অন্যান্য পণ্য তৈরি করুন অথবা ফিল্টার পরিবর্তন করুন।')
                    : t('Create a product or adjust your search filters.', 'নতুন প্রোডাক্ট তৈরি করুন অথবা ফিল্টার পরিবর্তন করুন।')}
                </p>
                {hasRmFilters && (
                  <button
                    type="button"
                    onClick={resetRmFilters}
                    className="min-h-[42px] px-4 py-2 text-xs font-semibold bg-[#F6F4EF] hover:bg-[#EFECE6] border border-[#C5CBD4] text-[#0F172A] rounded-xl inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    {t('Reset Filters', 'ফিল্টার রিসেট করুন')}
                  </button>
                )}
              </div>
            ) : (
              <>
                {/* Mobile Card View */}
                <div className="md:hidden divide-y divide-[#DCE0E6]">
                  {filteredRM.map((prod) => {
                    const totalStock = (prod.variants || []).reduce((acc, v) => acc + (Number(v.stock_quantity) || 0), 0);
                    const variantCount = (prod.variants || []).length;
                    const designCount = (prod.customization_groups || []).length;
                    const fallbackCover =
                      prod.department === 'accessories' ? '/images/accessories/wallet.jpg' : '/images/ready-made/panjabi-front.jpg';
                    const cover = prod.primary_image || prod.images?.[0]?.image_url || fallbackCover;
                    const displayName = t(prod.name_en, prod.name_bn || prod.name_en);

                    return (
                      <div key={prod.id} className="p-4 space-y-3">
                        <div className="flex items-start gap-3">
                          {(canEditRM || canDeleteRM) && (
                            <input
                              type="checkbox"
                              checked={selectedRmIds.includes(prod.id)}
                              onChange={(e) =>
                                setSelectedRmIds((prev) =>
                                  e.target.checked ? [...prev, prod.id] : prev.filter((x) => x !== prod.id)
                                )
                              }
                              aria-label={displayName}
                              className="mt-1 w-4 h-4 rounded border-[#C5CBD4] accent-[#1E293B] cursor-pointer shrink-0"
                            />
                          )}
                          <img
                            src={cover}
                            alt={displayName}
                            referrerPolicy="no-referrer"
                            className="w-12 h-12 rounded-xl object-cover border border-[#DCE0E6] bg-[#EFECE6] shrink-0"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-start justify-between gap-2">
                              <div className="font-semibold text-sm text-[#0F172A] leading-snug line-clamp-2">
                                {displayName}
                              </div>
                              <button
                                type="button"
                                disabled={!canEditRM}
                                onClick={() => handleToggleRmStatus(prod)}
                                className={`text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-default ${
                                  prod.status === 'published'
                                    ? 'text-emerald-700'
                                    : prod.status === 'draft'
                                    ? 'text-amber-700'
                                    : 'text-[#64748B]'
                                }`}
                              >
                                {prod.status === 'published' ? t('Published', 'পাবলিশড') : prod.status === 'draft' ? t('Draft', 'ড্রাফট') : t('Archived', 'আর্কাইভ')}
                              </button>
                            </div>
                            <div className="text-xs text-[#475569] mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                              <span>{formatCategoryLabel(prod.category)}</span>
                              <span aria-hidden="true">·</span>
                              <span>{designCount} {t('designs', 'ডিজাইন')}</span>
                              {prod.featured && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="text-[#0F172A] font-medium">{t('Featured', 'ফিচার্ড')}</span>
                                </>
                              )}
                            </div>
                            <div className="flex items-center justify-between gap-2 mt-2 font-mono tabular-nums text-xs">
                              <div>
                                {prod.sale_price && prod.sale_price < prod.base_price ? (
                                  <>
                                    <span className="font-bold text-[#0F172A]">৳{prod.sale_price.toLocaleString()}</span>
                                    <span className="text-[11px] text-[#64748B] line-through ml-1.5">
                                      ৳{prod.base_price.toLocaleString()}
                                    </span>
                                  </>
                                ) : (
                                  <span className="font-bold text-[#0F172A]">৳{prod.base_price.toLocaleString()}</span>
                                )}
                              </div>
                              <div className="text-[#475569]">
                                <span className={`font-semibold ${totalStock <= 0 ? 'text-rose-700' : 'text-[#0F172A]'}`}>
                                  {totalStock} {t('pcs', 'টি')}
                                </span>
                                <span className="mx-1">·</span>
                                <span>{variantCount} {t('SKUs', 'SKU')}</span>
                              </div>
                            </div>
                            {(() => {
                              const unitCost = Number(prod.total_unit_cost ?? ((Number(prod.buying_cost) || 0) + (Number(prod.transport_cost) || 0) + (Number(prod.packaging_cost) || 0) + (Number(prod.other_cost) || 0)));
                              const sellPrice = prod.sale_price && prod.sale_price < prod.base_price ? prod.sale_price : prod.base_price;
                              const unitProfit = Math.round((sellPrice - unitCost) * 100) / 100;
                              const marginPct = sellPrice > 0 ? Math.round((unitProfit / sellPrice) * 100) : 0;
                              return (
                                <div className="flex items-center justify-between gap-2 mt-1.5 pt-1.5 border-t border-[#EFECE6] font-mono tabular-nums text-[11px]">
                                  {unitCost > 0 ? (
                                    <>
                                      <span className="text-[#475569]">
                                        {t('Cost', 'খরচ')}: <strong className="text-[#0F172A]">৳{unitCost.toLocaleString()}</strong>
                                      </span>
                                      <span className={`font-semibold ${unitProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                                        {unitProfit >= 0 ? t('Profit', 'লাভ') : t('Loss', 'লোকসান')}{' '}
                                        {unitProfit >= 0 ? '+' : '−'}৳{Math.abs(unitProfit).toLocaleString()} ({marginPct}%)
                                      </span>
                                    </>
                                  ) : (
                                    <span className="text-amber-700 font-medium font-sans">
                                      {t('Buying cost not set', 'ক্রয়মূল্য সেট করা নেই')}
                                    </span>
                                  )}
                                </div>
                              );
                            })()}
                          </div>
                        </div>

                        {confirmDeleteId === prod.id ? (
                          <div className="flex items-center gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => handleDeleteRm(prod.id)}
                              className="flex-1 min-h-[44px] px-3 py-2 text-xs font-semibold bg-rose-600 text-white rounded-xl cursor-pointer"
                            >
                              {t('Confirm Delete', 'নিশ্চিত মুছুন')}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="min-h-[44px] px-4 py-2 text-xs font-semibold bg-[#FCFBF8] border border-[#C5CBD4] text-[#0F172A] rounded-xl cursor-pointer"
                            >
                              {t('Cancel', 'না')}
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-2 pt-1">
                            {canEditRM && (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingRm(prod);
                                  setRmDrawerOpen(true);
                                }}
                                className="flex-1 min-h-[44px] px-3 py-2 text-xs font-semibold border border-[#C5CBD4] bg-[#F6F4EF] hover:bg-[#EFECE6] text-[#0F172A] rounded-xl inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                                {t('Customize', 'কাস্টমাইজ')}
                              </button>
                            )}
                            {prod.slug && (
                              <button
                                type="button"
                                onClick={() =>
                                  navigate(prod.department === 'accessories' ? `/accessories/${prod.slug}` : `/ready-made/${prod.slug}`)
                                }
                                title={t('View on Storefront', 'স্টোরফ্রন্টে দেখুন')}
                                aria-label={t('View on Storefront', 'স্টোরফ্রন্টে দেখুন')}
                                className="min-w-[44px] min-h-[44px] flex items-center justify-center border border-[#C5CBD4] bg-[#FCFBF8] hover:bg-[#EFECE6] text-[#334155] rounded-xl cursor-pointer shrink-0"
                              >
                                <ExternalLink className="w-4 h-4" />
                              </button>
                            )}
                            {canCreateRM && (
                              <button
                                type="button"
                                onClick={() => handleDuplicateRm(prod.id)}
                                title={t('Duplicate', 'কপি')}
                                aria-label={t('Duplicate', 'কপি')}
                                className="min-w-[44px] min-h-[44px] flex items-center justify-center border border-[#C5CBD4] bg-[#FCFBF8] hover:bg-[#EFECE6] text-[#334155] rounded-xl cursor-pointer shrink-0"
                              >
                                <Copy className="w-4 h-4" />
                              </button>
                            )}
                            {canDeleteRM && (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(prod.id)}
                                title={t('Delete', 'মুছুন')}
                                aria-label={t('Delete', 'মুছুন')}
                                className="min-w-[44px] min-h-[44px] flex items-center justify-center border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded-xl cursor-pointer shrink-0"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Desktop Table View */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#DCE0E6] bg-[#F6F4EF] text-[11px] font-semibold text-[#475569]">
                        {(canEditRM || canDeleteRM) && (
                          <th className="py-3 pl-4 pr-1 w-8">
                            <input
                              type="checkbox"
                              checked={filteredRM.length > 0 && filteredRM.every((p) => selectedRmIds.includes(p.id))}
                              onChange={(e) =>
                                setSelectedRmIds(e.target.checked ? filteredRM.map((p) => p.id) : [])
                              }
                              aria-label={t('Select all visible products', 'সব নির্বাচন করুন')}
                              className="rounded border-[#C5CBD4] accent-[#1E293B] cursor-pointer"
                            />
                          </th>
                        )}
                        <th className="py-3 px-4">{t('Product', 'প্রোডাক্ট')}</th>
                        <th className="py-3 px-3">{t('Price', 'মূল্য')}</th>
                        <th className="py-3 px-3">{t('Variants & Stock', 'ভ্যারিয়েন্ট ও স্টক')}</th>
                        <th className="py-3 px-3">{t('Status', 'স্ট্যাটাস')}</th>
                        <th className="py-3 px-4 text-right">{t('Actions', 'অ্যাকশন')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#DCE0E6] text-xs">
                      {filteredRM.map((prod) => {
                        const totalStock = (prod.variants || []).reduce((acc, v) => acc + (Number(v.stock_quantity) || 0), 0);
                        const variantCount = (prod.variants || []).length;
                        const designCount = (prod.customization_groups || []).length;
                        const fallbackCover =
                          prod.department === 'accessories' ? '/images/accessories/wallet.jpg' : '/images/ready-made/panjabi-front.jpg';
                        const cover = prod.primary_image || prod.images?.[0]?.image_url || fallbackCover;
                        const displayName = t(prod.name_en, prod.name_bn || prod.name_en);

                        return (
                          <tr key={prod.id} className="hover:bg-[#F6F4EF] transition-colors">
                            {(canEditRM || canDeleteRM) && (
                              <td className="py-3 pl-4 pr-1">
                                <input
                                  type="checkbox"
                                  checked={selectedRmIds.includes(prod.id)}
                                  onChange={(e) =>
                                    setSelectedRmIds((prev) =>
                                      e.target.checked ? [...prev, prod.id] : prev.filter((x) => x !== prod.id)
                                    )
                                  }
                                  aria-label={displayName}
                                  className="rounded border-[#C5CBD4] accent-[#1E293B] cursor-pointer"
                                />
                              </td>
                            )}
                            <td className="py-3 px-4">
                              <div className="flex items-center gap-3 min-w-[220px]">
                                <img
                                  src={cover}
                                  alt={displayName}
                                  referrerPolicy="no-referrer"
                                  className="w-10 h-10 rounded-lg object-cover border border-[#DCE0E6] bg-[#EFECE6] shrink-0"
                                />
                                <div className="min-w-0">
                                  <div className="font-semibold text-[#0F172A] truncate">{displayName}</div>
                                  <div className="text-[11px] text-[#475569] truncate">
                                    {formatCategoryLabel(prod.category)} · {designCount} {t('designs', 'ডিজাইন')}
                                    {prod.featured ? ` · ${t('Featured', 'ফিচার্ড')}` : ''}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="py-3 px-3 font-mono tabular-nums whitespace-nowrap">
                              {prod.sale_price && prod.sale_price < prod.base_price ? (
                                <div>
                                  <span className="font-bold text-[#0F172A]">৳{prod.sale_price.toLocaleString()}</span>
                                  <span className="text-[11px] text-[#64748B] line-through ml-1.5">
                                    ৳{prod.base_price.toLocaleString()}
                                  </span>
                                </div>
                              ) : (
                                <div className="font-bold text-[#0F172A]">৳{prod.base_price.toLocaleString()}</div>
                              )}
                              {(() => {
                                const unitCost = Number(prod.total_unit_cost ?? ((Number(prod.buying_cost) || 0) + (Number(prod.transport_cost) || 0) + (Number(prod.packaging_cost) || 0) + (Number(prod.other_cost) || 0)));
                                const sellPrice = prod.sale_price && prod.sale_price < prod.base_price ? prod.sale_price : prod.base_price;
                                const unitProfit = Math.round((sellPrice - unitCost) * 100) / 100;
                                const marginPct = sellPrice > 0 ? Math.round((unitProfit / sellPrice) * 100) : 0;
                                if (unitCost <= 0) {
                                  return (
                                    <div className="text-[10px] font-sans text-amber-700 mt-0.5">
                                      {t('Cost not set', 'খরচ সেট নেই')}
                                    </div>
                                  );
                                }
                                return (
                                  <div className="text-[11px] text-[#475569] mt-0.5">
                                    {t('Cost', 'খরচ')} ৳{unitCost.toLocaleString()} ·{' '}
                                    <span className={`font-semibold ${unitProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                                      {unitProfit >= 0 ? '+' : '−'}৳{Math.abs(unitProfit).toLocaleString()} ({marginPct}%)
                                    </span>
                                  </div>
                                );
                              })()}
                            </td>
                            <td className="py-3 px-3 font-mono tabular-nums whitespace-nowrap">
                              <div className={`font-semibold ${totalStock <= 0 ? 'text-rose-700' : 'text-[#0F172A]'}`}>
                                {totalStock} {t('pcs', 'টি')}
                              </div>
                              <div className="text-[11px] text-[#64748B]">{variantCount} {t('SKUs', 'SKU')}</div>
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
                                    : 'text-[#64748B]'
                                }`}
                              >
                                {prod.status === 'published' ? t('Published', 'পাবলিশড') : prod.status === 'draft' ? t('Draft', 'ড্রাফট') : t('Archived', 'আর্কাইভ')}
                              </button>
                            </td>
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              {confirmDeleteId === prod.id ? (
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteRm(prod.id)}
                                    className="px-2.5 py-1.5 text-[11px] font-semibold bg-rose-600 text-white rounded-lg cursor-pointer"
                                  >
                                    {t('Confirm', 'নিশ্চিত')}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(null)}
                                    className="px-2.5 py-1.5 text-[11px] font-semibold border border-[#C5CBD4] bg-[#FCFBF8] text-[#0F172A] rounded-lg cursor-pointer"
                                  >
                                    {t('Cancel', 'না')}
                                  </button>
                                </div>
                              ) : (
                                <div className="inline-flex items-center gap-1">
                                  {prod.slug && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        navigate(prod.department === 'accessories' ? `/accessories/${prod.slug}` : `/ready-made/${prod.slug}`)
                                      }
                                      title={t('View on Storefront', 'স্টোরফ্রন্টে দেখুন')}
                                      className="p-2 text-[#475569] hover:text-[#0F172A] hover:bg-[#EFECE6] rounded-lg cursor-pointer"
                                    >
                                      <ExternalLink className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                  {canEditRM && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingRm(prod);
                                        setRmDrawerOpen(true);
                                      }}
                                      className="px-2.5 py-1.5 text-[11px] font-semibold border border-[#C5CBD4] bg-[#FCFBF8] hover:border-[#1E293B] hover:bg-[#EFECE6] text-[#0F172A] rounded-lg inline-flex items-center gap-1 cursor-pointer transition-colors"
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
                                      className="p-2 text-[#475569] hover:text-[#0F172A] hover:bg-[#EFECE6] rounded-lg cursor-pointer"
                                    >
                                      <Copy className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                  {canDeleteRM && (
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteId(prod.id)}
                                      title={t('Delete', 'মুছুন')}
                                      className="p-2 text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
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
              </>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: BESPOKE GARMENTS */}
      {activeTab === 'bespoke' && (
        <div className="space-y-4">
          <div className="space-y-2.5">
            <div className="flex items-center gap-2">
              <div className="relative flex-1 min-w-0">
                <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t('Search bespoke garments by name or category...', 'কাস্টম পোশাক বা ক্যাটাগরি খুঁজুন...')}
                  className="w-full min-h-[44px] pl-9 pr-3 py-2 text-xs bg-[#FCFBF8] border border-[#C5CBD4] rounded-xl text-[#0F172A] placeholder:text-[#64748B] focus:outline-none focus:border-[#1E293B]"
                />
              </div>
              <button
                type="button"
                onClick={() => setMobileFiltersOpen((v) => !v)}
                className={`md:hidden min-h-[44px] px-3 py-2 text-xs font-semibold border rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  mobileFiltersOpen || bespokeFilterCount > 0
                    ? 'bg-[#1E293B] text-white border-[#1E293B]'
                    : 'bg-[#FCFBF8] text-[#0F172A] border-[#C5CBD4]'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>{t('Filter', 'ফিল্টার')}</span>
                {bespokeFilterCount > 0 && <span className="font-mono tabular-nums">({bespokeFilterCount})</span>}
                {mobileFiltersOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>
              {hasBespokeFilters && (
                <button
                  type="button"
                  onClick={resetBespokeFilters}
                  className="hidden md:inline-flex min-h-[44px] px-3 py-2 text-xs font-semibold bg-[#FCFBF8] border border-[#C5CBD4] hover:bg-[#EFECE6] text-[#334155] rounded-xl items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  {t('Reset', 'রিসেট')}
                </button>
              )}
            </div>

            <div className={`${mobileFiltersOpen ? 'grid' : 'hidden'} md:flex grid-cols-1 sm:grid-cols-2 md:flex-wrap items-center gap-2`}>
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="min-h-[42px] px-3 py-2 text-xs bg-[#FCFBF8] border border-[#C5CBD4] rounded-xl text-[#0F172A] focus:outline-none focus:border-[#1E293B]"
              >
                <option value="all">{t('All Genders', 'সব বিভাগ')}</option>
                <option value="men">{t('Men', 'পুরুষ')}</option>
                <option value="women">{t('Women', 'নারী')}</option>
                <option value="kids">{t('Kids', 'শিশু')}</option>
              </select>
              <select
                value={bespokeCategoryFilter}
                onChange={(e) => setBespokeCategoryFilter(e.target.value)}
                className="min-h-[42px] px-3 py-2 text-xs bg-[#FCFBF8] border border-[#C5CBD4] rounded-xl text-[#0F172A] focus:outline-none focus:border-[#1E293B]"
              >
                <option value="all">{t('All Categories', 'সব ক্যাটাগরি')}</option>
                {bespokeCategories.map((c) => (
                  <option key={c} value={c}>
                    {formatCategoryLabel(c)}
                  </option>
                ))}
              </select>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="min-h-[42px] px-3 py-2 text-xs bg-[#FCFBF8] border border-[#C5CBD4] rounded-xl text-[#0F172A] focus:outline-none focus:border-[#1E293B]"
              >
                <option value="all">{t('All Visibility', 'সব অবস্থা')}</option>
                <option value="active">{t('Active', 'সক্রিয়')}</option>
                <option value="hidden">{t('Hidden', 'লুকানো')}</option>
              </select>
              <select
                aria-label={t('Sort garments', 'পোশাক সাজান')}
                value={garmentSort}
                onChange={(e) => setGarmentSort(e.target.value as any)}
                className="min-h-[42px] px-3 py-2 text-xs bg-[#FCFBF8] border border-[#C5CBD4] rounded-xl text-[#0F172A] focus:outline-none focus:border-[#1E293B]"
              >
                <option value="default">{t('Default Order', 'ডিফল্ট ক্রম')}</option>
                <option value="name">{t('Name A–Z', 'নাম ক–হ')}</option>
                <option value="price_asc">{t('Price: Low to High', 'দাম: কম থেকে বেশি')}</option>
                <option value="price_desc">{t('Price: High to Low', 'দাম: বেশি থেকে কম')}</option>
                <option value="days_asc">{t('Lead Time: Shortest', 'সময়: কম থেকে বেশি')}</option>
              </select>
              {hasBespokeFilters && (
                <button
                  type="button"
                  onClick={resetBespokeFilters}
                  className="md:hidden sm:col-span-2 min-h-[42px] px-3 py-2 text-xs font-semibold bg-[#F6F4EF] border border-[#C5CBD4] text-[#0F172A] rounded-xl inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  {t('Reset Filters', 'ফিল্টার রিসেট')}
                </button>
              )}
            </div>
          </div>

          {selectedGarmentIds.length > 0 && (canEditCat || canDeleteCat) && (
            <div className="px-4 py-3 bg-[#EFECE6] border border-[#C5CBD4] rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-[#0F172A] font-mono tabular-nums">
                {selectedGarmentIds.length} {t('selected', 'নির্বাচিত')}
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {canEditCat && (
                  <>
                    <button
                      type="button"
                      disabled={bulkBusy}
                      onClick={() => handleBulkGarmentVisibility(true)}
                      className="min-h-[38px] px-3 py-1.5 bg-[#FCFBF8] border border-[#C5CBD4] hover:border-emerald-600 text-emerald-800 rounded-lg font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap"
                    >
                      {t('Activate', 'সক্রিয়')}
                    </button>
                    <button
                      type="button"
                      disabled={bulkBusy}
                      onClick={() => handleBulkGarmentVisibility(false)}
                      className="min-h-[38px] px-3 py-1.5 bg-[#FCFBF8] border border-[#C5CBD4] hover:border-amber-600 text-amber-800 rounded-lg font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap"
                    >
                      {t('Hide', 'লুকান')}
                    </button>
                  </>
                )}
                {canDeleteCat && (
                  bulkDeleteConfirm ? (
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={bulkBusy}
                        onClick={handleBulkGarmentDelete}
                        className="min-h-[38px] px-3 py-1.5 bg-rose-600 text-white rounded-lg font-semibold cursor-pointer whitespace-nowrap"
                      >
                        {t('Confirm Delete', 'নিশ্চিত মুছুন')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setBulkDeleteConfirm(false)}
                        className="min-h-[38px] px-3 py-1.5 bg-[#FCFBF8] border border-[#C5CBD4] text-[#0F172A] rounded-lg cursor-pointer whitespace-nowrap"
                      >
                        {t('Cancel', 'না')}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={bulkBusy}
                      onClick={() => setBulkDeleteConfirm(true)}
                      className="min-h-[38px] px-3 py-1.5 bg-rose-50 border border-rose-200 hover:bg-rose-100 text-rose-700 rounded-lg font-semibold cursor-pointer whitespace-nowrap"
                    >
                      {t('Delete Selected', 'মুছে ফেলুন')}
                    </button>
                  )
                )}
                <button
                  type="button"
                  onClick={() => { setSelectedGarmentIds([]); setBulkDeleteConfirm(false); }}
                  className="min-h-[38px] px-2.5 py-1.5 text-[#475569] hover:text-[#0F172A] cursor-pointer whitespace-nowrap"
                >
                  {t('Clear', 'বাতিল')}
                </button>
              </div>
            </div>
          )}

          <div className="bg-[#FCFBF8] border border-[#DCE0E6] rounded-2xl overflow-hidden">
            {loading ? (
              <div className="p-5 space-y-3">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="h-14 bg-[#EFECE6] rounded-xl animate-pulse" />
                ))}
              </div>
            ) : filteredGarments.length === 0 ? (
              <div className="p-10 text-center space-y-3">
                <p className="text-sm font-semibold text-[#0F172A]">
                  {t('No bespoke garments found', 'কোনো কাস্টম পোশাক পাওয়া যায়নি')}
                </p>
                {hasBespokeFilters && (
                  <button
                    type="button"
                    onClick={resetBespokeFilters}
                    className="min-h-[42px] px-4 py-2 text-xs font-semibold bg-[#F6F4EF] hover:bg-[#EFECE6] border border-[#C5CBD4] text-[#0F172A] rounded-xl inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    {t('Reset Filters', 'ফিল্টার রিসেট করুন')}
                  </button>
                )}
              </div>
            ) : (
              <>
                {/* Mobile Card View */}
                <div className="md:hidden divide-y divide-[#DCE0E6]">
                  {filteredGarments.map((g) => {
                    const groupCount = (g.customizationGroups || []).length;
                    const isActive = g.active !== false;
                    const displayName = t(g.nameEn, g.nameBn || g.nameEn);
                    const displayCat = t(g.categoryEn, g.categoryBn || g.categoryEn);

                    return (
                      <div key={g.id} className="p-4 space-y-3">
                        <div className="flex items-start gap-3">
                          {(canEditCat || canDeleteCat) && (
                            <input
                              type="checkbox"
                              checked={selectedGarmentIds.includes(g.id)}
                              onChange={(e) =>
                                setSelectedGarmentIds((prev) =>
                                  e.target.checked ? [...prev, g.id] : prev.filter((x) => x !== g.id)
                                )
                              }
                              aria-label={displayName}
                              className="mt-1 w-4 h-4 rounded border-[#C5CBD4] accent-[#1E293B] cursor-pointer shrink-0"
                            />
                          )}
                          <img
                            src={g.image || '/images/garments/panjabi-kurta.jpg'}
                            alt={displayName}
                            referrerPolicy="no-referrer"
                            className="w-12 h-12 rounded-xl object-cover border border-[#DCE0E6] bg-[#EFECE6] shrink-0"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-start justify-between gap-2">
                              <div className="font-semibold text-sm text-[#0F172A] leading-snug line-clamp-2">
                                {displayName}
                              </div>
                              <button
                                type="button"
                                disabled={!canEditCat}
                                onClick={() => handleToggleGarmentActive(g)}
                                className={`text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-default ${
                                  isActive ? 'text-emerald-700' : 'text-[#64748B]'
                                }`}
                              >
                                {isActive ? t('Active', 'সক্রিয়') : t('Hidden', 'লুকানো')}
                              </button>
                            </div>
                            <div className="text-xs text-[#475569] mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                              <span>{displayCat}</span>
                              <span aria-hidden="true">·</span>
                              <span>{formatGenderLabel(g.gender)}</span>
                              <span aria-hidden="true">·</span>
                              <span>{groupCount} {t('design groups', 'ডিজাইন গ্রুপ')}</span>
                            </div>
                            <div className="flex items-center justify-between gap-2 mt-2 font-mono tabular-nums text-xs">
                              <span className="font-bold text-[#0F172A]">
                                ৳{Number(g.basePrice || 0).toLocaleString()}
                              </span>
                              <span className="text-[#475569]">
                                {g.standardDays} {t('d', 'দিন')} · {g.recommendedFabricGaz} {t('gaz', 'গজ')}
                              </span>
                            </div>
                          </div>
                        </div>

                        {confirmDeleteId === g.id ? (
                          <div className="flex items-center gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => handleDeleteGarment(g.id)}
                              className="flex-1 min-h-[44px] px-3 py-2 text-xs font-semibold bg-rose-600 text-white rounded-xl cursor-pointer"
                            >
                              {t('Confirm Delete', 'নিশ্চিত মুছুন')}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="min-h-[44px] px-4 py-2 text-xs font-semibold bg-[#FCFBF8] border border-[#C5CBD4] text-[#0F172A] rounded-xl cursor-pointer"
                            >
                              {t('Cancel', 'না')}
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-2 pt-1">
                            {canEditCat && (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingGarment(g);
                                  setGarmentDrawerOpen(true);
                                }}
                                className="flex-1 min-h-[44px] px-3 py-2 text-xs font-semibold border border-[#C5CBD4] bg-[#F6F4EF] hover:bg-[#EFECE6] text-[#0F172A] rounded-xl inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                                {t('Customize', 'কাস্টমাইজ')}
                              </button>
                            )}
                            {canCreateCat && (
                              <button
                                type="button"
                                onClick={() => handleDuplicateGarment(g.id)}
                                title={t('Duplicate', 'কপি')}
                                aria-label={t('Duplicate', 'কপি')}
                                className="min-w-[44px] min-h-[44px] flex items-center justify-center border border-[#C5CBD4] bg-[#FCFBF8] hover:bg-[#EFECE6] text-[#334155] rounded-xl cursor-pointer shrink-0"
                              >
                                <Copy className="w-4 h-4" />
                              </button>
                            )}
                            {canDeleteCat && (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(g.id)}
                                title={t('Delete', 'মুছুন')}
                                aria-label={t('Delete', 'মুছুন')}
                                className="min-w-[44px] min-h-[44px] flex items-center justify-center border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded-xl cursor-pointer shrink-0"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Desktop Table View */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#DCE0E6] bg-[#F6F4EF] text-[11px] font-semibold text-[#475569]">
                        {(canEditCat || canDeleteCat) && (
                          <th className="py-3 pl-4 pr-1 w-8">
                            <input
                              type="checkbox"
                              checked={filteredGarments.length > 0 && filteredGarments.every((g) => selectedGarmentIds.includes(g.id))}
                              onChange={(e) =>
                                setSelectedGarmentIds(e.target.checked ? filteredGarments.map((g) => g.id) : [])
                              }
                              aria-label={t('Select all visible garments', 'সব নির্বাচন করুন')}
                              className="rounded border-[#C5CBD4] accent-[#1E293B] cursor-pointer"
                            />
                          </th>
                        )}
                        <th className="py-3 px-4">{t('Garment Style', 'পোশাকের ধরণ')}</th>
                        <th className="py-3 px-3">{t('Base Price', 'মূল্য')}</th>
                        <th className="py-3 px-3">{t('Lead Time & Fabric', 'সময় ও কাপড়')}</th>
                        <th className="py-3 px-3">{t('Visibility', 'অবস্থা')}</th>
                        <th className="py-3 px-4 text-right">{t('Actions', 'অ্যাকশন')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#DCE0E6] text-xs">
                      {filteredGarments.map((g) => {
                        const groupCount = (g.customizationGroups || []).length;
                        const isActive = g.active !== false;
                        const displayName = t(g.nameEn, g.nameBn || g.nameEn);
                        const displayCat = t(g.categoryEn, g.categoryBn || g.categoryEn);

                        return (
                          <tr key={g.id} className="hover:bg-[#F6F4EF] transition-colors">
                            {(canEditCat || canDeleteCat) && (
                              <td className="py-3 pl-4 pr-1">
                                <input
                                  type="checkbox"
                                  checked={selectedGarmentIds.includes(g.id)}
                                  onChange={(e) =>
                                    setSelectedGarmentIds((prev) =>
                                      e.target.checked ? [...prev, g.id] : prev.filter((x) => x !== g.id)
                                    )
                                  }
                                  aria-label={displayName}
                                  className="rounded border-[#C5CBD4] accent-[#1E293B] cursor-pointer"
                                />
                              </td>
                            )}
                            <td className="py-3 px-4">
                              <div className="flex items-center gap-3 min-w-[220px]">
                                <img
                                  src={g.image || '/images/garments/panjabi-kurta.jpg'}
                                  alt={displayName}
                                  referrerPolicy="no-referrer"
                                  className="w-10 h-10 rounded-lg object-cover border border-[#DCE0E6] bg-[#EFECE6] shrink-0"
                                />
                                <div className="min-w-0">
                                  <div className="font-semibold text-[#0F172A] truncate">{displayName}</div>
                                  <div className="text-[11px] text-[#475569] truncate">
                                    {displayCat} · {formatGenderLabel(g.gender)} · {groupCount} {t('design groups', 'ডিজাইন গ্রুপ')}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="py-3 px-3 font-mono tabular-nums font-bold text-[#0F172A] whitespace-nowrap">
                              ৳{Number(g.basePrice || 0).toLocaleString()}
                            </td>
                            <td className="py-3 px-3 font-mono tabular-nums text-[#334155] whitespace-nowrap">
                              {g.standardDays} {t('d', 'দিন')} · {g.recommendedFabricGaz} {t('gaz', 'গজ')}
                            </td>
                            <td className="py-3 px-3 whitespace-nowrap">
                              <button
                                type="button"
                                disabled={!canEditCat}
                                onClick={() => handleToggleGarmentActive(g)}
                                className={`text-[11px] font-semibold cursor-pointer disabled:cursor-default ${
                                  isActive ? 'text-emerald-700' : 'text-[#64748B]'
                                }`}
                              >
                                {isActive ? t('Active', 'সক্রিয়') : t('Hidden', 'লুকানো')}
                              </button>
                            </td>
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              {confirmDeleteId === g.id ? (
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteGarment(g.id)}
                                    className="px-2.5 py-1.5 text-[11px] font-semibold bg-rose-600 text-white rounded-lg cursor-pointer"
                                  >
                                    {t('Confirm', 'নিশ্চিত')}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(null)}
                                    className="px-2.5 py-1.5 text-[11px] font-semibold border border-[#C5CBD4] bg-[#FCFBF8] text-[#0F172A] rounded-lg cursor-pointer"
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
                                      className="px-2.5 py-1.5 text-[11px] font-semibold border border-[#C5CBD4] bg-[#FCFBF8] hover:border-[#1E293B] hover:bg-[#EFECE6] text-[#0F172A] rounded-lg inline-flex items-center gap-1 cursor-pointer transition-colors"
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
                                      className="p-2 text-[#475569] hover:text-[#0F172A] hover:bg-[#EFECE6] rounded-lg cursor-pointer"
                                    >
                                      <Copy className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                  {canDeleteCat && (
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteId(g.id)}
                                      title={t('Delete', 'মুছুন')}
                                      className="p-2 text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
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
              </>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: FABRICS */}
      {activeTab === 'fabrics' && (
        <div className="space-y-4">
          <div className="space-y-2.5">
            <div className="flex items-center gap-2">
              <div className="relative flex-1 min-w-0">
                <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t('Search fabrics by name, SKU, or color...', 'কাপড়ের নাম, SKU বা রঙ খুঁজুন...')}
                  className="w-full min-h-[44px] pl-9 pr-3 py-2 text-xs bg-[#FCFBF8] border border-[#C5CBD4] rounded-xl text-[#0F172A] placeholder:text-[#64748B] focus:outline-none focus:border-[#1E293B]"
                />
              </div>
              <button
                type="button"
                onClick={() => setMobileFiltersOpen((v) => !v)}
                className={`md:hidden min-h-[44px] px-3 py-2 text-xs font-semibold border rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  mobileFiltersOpen || fabricFilterCount > 0
                    ? 'bg-[#1E293B] text-white border-[#1E293B]'
                    : 'bg-[#FCFBF8] text-[#0F172A] border-[#C5CBD4]'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>{t('Filter', 'ফিল্টার')}</span>
                {fabricFilterCount > 0 && <span className="font-mono tabular-nums">({fabricFilterCount})</span>}
                {mobileFiltersOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>
              {hasFabricFilters && (
                <button
                  type="button"
                  onClick={resetFabricFilters}
                  className="hidden md:inline-flex min-h-[44px] px-3 py-2 text-xs font-semibold bg-[#FCFBF8] border border-[#C5CBD4] hover:bg-[#EFECE6] text-[#334155] rounded-xl items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  {t('Reset', 'রিসেট')}
                </button>
              )}
            </div>

            <div className={`${mobileFiltersOpen ? 'grid' : 'hidden'} md:flex grid-cols-1 sm:grid-cols-2 md:flex-wrap items-center gap-2`}>
              <select
                aria-label={t('Filter by audience', 'শ্রেণি অনুযায়ী ফিল্টার')}
                value={fabricAudienceFilter}
                onChange={(e) => setFabricAudienceFilter(e.target.value as 'all' | 'men' | 'women' | 'kids')}
                className="min-h-[42px] px-3 py-2 text-xs bg-[#FCFBF8] border border-[#C5CBD4] rounded-xl text-[#0F172A] focus:outline-none focus:border-[#1E293B]"
              >
                <option value="all">{t('All Audiences', 'সব শ্রেণি')}</option>
                <option value="men">{t("Men's", 'পুরুষ')}</option>
                <option value="women">{t("Women's", 'নারী')}</option>
                <option value="kids">{t("Kids'", 'শিশু')}</option>
              </select>
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="min-h-[42px] px-3 py-2 text-xs bg-[#FCFBF8] border border-[#C5CBD4] rounded-xl text-[#0F172A] focus:outline-none focus:border-[#1E293B]"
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
                className="min-h-[42px] px-3 py-2 text-xs bg-[#FCFBF8] border border-[#C5CBD4] rounded-xl text-[#0F172A] focus:outline-none focus:border-[#1E293B]"
              >
                <option value="all">{t('All Stock', 'সব মজুত')}</option>
                <option value="in_stock">{t('In Stock', 'স্টকে আছে')}</option>
                <option value="low_stock">{t('Low Stock', 'কম মজুত')}</option>
              </select>
              <select
                aria-label={t('Sort fabrics', 'কাপড় সাজান')}
                value={fabricSort}
                onChange={(e) => setFabricSort(e.target.value as any)}
                className="min-h-[42px] px-3 py-2 text-xs bg-[#FCFBF8] border border-[#C5CBD4] rounded-xl text-[#0F172A] focus:outline-none focus:border-[#1E293B]"
              >
                <option value="default">{t('Default Order', 'ডিফল্ট ক্রম')}</option>
                <option value="name">{t('Name A–Z', 'নাম ক–হ')}</option>
                <option value="price_asc">{t('Price/Gaz: Low to High', 'দাম: কম থেকে বেশি')}</option>
                <option value="price_desc">{t('Price/Gaz: High to Low', 'দাম: বেশি থেকে কম')}</option>
                <option value="stock_asc">{t('Yardage: Low to High', 'মজুত: কম থেকে বেশি')}</option>
                <option value="stock_desc">{t('Yardage: High to Low', 'মজুত: বেশি থেকে কম')}</option>
              </select>
              {hasFabricFilters && (
                <button
                  type="button"
                  onClick={resetFabricFilters}
                  className="md:hidden sm:col-span-2 min-h-[42px] px-3 py-2 text-xs font-semibold bg-[#F6F4EF] border border-[#C5CBD4] text-[#0F172A] rounded-xl inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  {t('Reset Filters', 'ফিল্টার রিসেট')}
                </button>
              )}
            </div>
          </div>

          {selectedFabricIds.length > 0 && (canEditCat || canDeleteCat) && (
            <div className="px-4 py-3 bg-[#EFECE6] border border-[#C5CBD4] rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-[#0F172A] font-mono tabular-nums">
                {selectedFabricIds.length} {t('selected', 'নির্বাচিত')}
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {canEditCat && (
                  <>
                    <button
                      type="button"
                      disabled={bulkBusy}
                      onClick={() => handleBulkFabricStock(true)}
                      className="min-h-[38px] px-3 py-1.5 bg-[#FCFBF8] border border-[#C5CBD4] hover:border-emerald-600 text-emerald-800 rounded-lg font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap"
                    >
                      {t('Mark In Stock', 'স্টকে আছে')}
                    </button>
                    <button
                      type="button"
                      disabled={bulkBusy}
                      onClick={() => handleBulkFabricStock(false)}
                      className="min-h-[38px] px-3 py-1.5 bg-[#FCFBF8] border border-[#C5CBD4] hover:border-amber-600 text-amber-800 rounded-lg font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap"
                    >
                      {t('Mark Out of Stock', 'স্টক শেষ')}
                    </button>
                  </>
                )}
                {canDeleteCat && (
                  bulkDeleteConfirm ? (
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={bulkBusy}
                        onClick={handleBulkFabricDelete}
                        className="min-h-[38px] px-3 py-1.5 bg-rose-600 text-white rounded-lg font-semibold cursor-pointer whitespace-nowrap"
                      >
                        {t('Confirm Delete', 'নিশ্চিত মুছুন')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setBulkDeleteConfirm(false)}
                        className="min-h-[38px] px-3 py-1.5 bg-[#FCFBF8] border border-[#C5CBD4] text-[#0F172A] rounded-lg cursor-pointer whitespace-nowrap"
                      >
                        {t('Cancel', 'না')}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={bulkBusy}
                      onClick={() => setBulkDeleteConfirm(true)}
                      className="min-h-[38px] px-3 py-1.5 bg-rose-50 border border-rose-200 hover:bg-rose-100 text-rose-700 rounded-lg font-semibold cursor-pointer whitespace-nowrap"
                    >
                      {t('Delete Selected', 'মুছে ফেলুন')}
                    </button>
                  )
                )}
                <button
                  type="button"
                  onClick={() => { setSelectedFabricIds([]); setBulkDeleteConfirm(false); }}
                  className="min-h-[38px] px-2.5 py-1.5 text-[#475569] hover:text-[#0F172A] cursor-pointer whitespace-nowrap"
                >
                  {t('Clear', 'বাতিল')}
                </button>
              </div>
            </div>
          )}

          <div className="bg-[#FCFBF8] border border-[#DCE0E6] rounded-2xl overflow-hidden">
            {loading ? (
              <div className="p-5 space-y-3">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="h-14 bg-[#EFECE6] rounded-xl animate-pulse" />
                ))}
              </div>
            ) : filteredFabrics.length === 0 ? (
              <div className="p-10 text-center space-y-3">
                <p className="text-sm font-semibold text-[#0F172A]">
                  {t('No fabrics match your search', 'কোনো কাপড় পাওয়া যায়নি')}
                </p>
                {hasFabricFilters && (
                  <button
                    type="button"
                    onClick={resetFabricFilters}
                    className="min-h-[42px] px-4 py-2 text-xs font-semibold bg-[#F6F4EF] hover:bg-[#EFECE6] border border-[#C5CBD4] text-[#0F172A] rounded-xl inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    {t('Reset Filters', 'ফিল্টার রিসেট করুন')}
                  </button>
                )}
              </div>
            ) : (
              <>
                {/* Mobile Card View */}
                <div className="md:hidden divide-y divide-[#DCE0E6]">
                  {filteredFabrics.map((f) => {
                    const isLow = Number(f.stockGaz ?? 0) <= Number(f.lowStockThresholdGaz ?? 15);
                    const displayName = t(f.nameEn, f.nameBn || f.nameEn);
                    const displayColor = t(f.colorName, f.colorNameBn || f.colorName);

                    return (
                      <div key={f.id} className="p-4 space-y-3">
                        <div className="flex items-start gap-3">
                          {(canEditCat || canDeleteCat) && (
                            <input
                              type="checkbox"
                              checked={selectedFabricIds.includes(f.id)}
                              onChange={(e) =>
                                setSelectedFabricIds((prev) =>
                                  e.target.checked ? [...prev, f.id] : prev.filter((x) => x !== f.id)
                                )
                              }
                              aria-label={displayName}
                              className="mt-1 w-4 h-4 rounded border-[#C5CBD4] accent-[#1E293B] cursor-pointer shrink-0"
                            />
                          )}
                          <div className="relative shrink-0">
                            <img
                              src={f.image || '/images/fabrics/giza-egyptian-cotton.jpg'}
                              alt={displayName}
                              referrerPolicy="no-referrer"
                              className="w-12 h-12 rounded-xl object-cover border border-[#DCE0E6] bg-[#EFECE6]"
                            />
                            <span
                              className="absolute -bottom-1 -right-1 w-3.5 h-3.5 rounded-full border-2 border-[#FCFBF8]"
                              style={{ backgroundColor: f.colorHex || '#E2E8F0' }}
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-start justify-between gap-2">
                              <div className="font-semibold text-sm text-[#0F172A] leading-snug line-clamp-2">
                                {displayName}
                              </div>
                              <button
                                type="button"
                                disabled={!canEditCat}
                                onClick={() => handleToggleFabricStock(f)}
                                className={`text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-default ${
                                  f.inStock !== false ? 'text-emerald-700' : 'text-rose-700'
                                }`}
                              >
                                {f.inStock !== false ? t('In Stock', 'মজুত আছে') : t('Out of Stock', 'স্টক শেষ')}
                              </button>
                            </div>
                            <div className="text-xs text-[#475569] mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                              <span className="font-mono text-[11px]">{f.sku}</span>
                              <span aria-hidden="true">·</span>
                              <span>{formatGenderLabel(f.gender)}</span>
                              <span aria-hidden="true">·</span>
                              <span>{formatMaterialFilterLabel(f.materialCategory || 'cotton')}</span>
                              <span aria-hidden="true">·</span>
                              <span>{displayColor}</span>
                              <span aria-hidden="true">·</span>
                              {(() => {
                                const assignedCount = countAssignedGarmentsForFabric(f, liveGarmentIdSet);
                                return (
                                  <span
                                    className={
                                      assignedCount > 0
                                        ? 'font-medium text-[#0F172A] tabular-nums'
                                        : 'text-[#64748B]'
                                    }
                                  >
                                    {assignedCount > 0
                                      ? t(
                                          `${assignedCount} ${assignedCount === 1 ? 'cloth type' : 'cloth types'}`,
                                          `${assignedCount}টি পোশাক`
                                        )
                                      : t('All cloth types', 'সব পোশাক')}
                                  </span>
                                );
                              })()}
                            </div>
                            <div className="flex items-center justify-between gap-2 mt-2 font-mono tabular-nums text-xs">
                              <span className="font-bold text-[#0F172A]">
                                ৳{Number(f.pricePerGaz || 0).toLocaleString()} / {t('gaz', 'গজ')}
                              </span>
                              <span className={isLow ? 'font-bold text-amber-700' : 'text-[#0F172A] font-semibold'}>
                                {Number(f.stockGaz ?? 0)} {t('gaz', 'গজ')}
                                {isLow ? ` (${t('Low', 'কম')})` : ''}
                              </span>
                            </div>
                            {(() => {
                              const unitCost = Number(f.totalUnitCostPerGaz ?? ((Number(f.buyingCostPerGaz) || 0) + (Number(f.transportCostPerGaz) || 0) + (Number(f.packagingCostPerGaz) || 0) + (Number(f.otherCostPerGaz) || 0)));
                              const sellPrice = Number(f.pricePerGaz || 0);
                              const unitProfit = Math.round((sellPrice - unitCost) * 100) / 100;
                              const marginPct = sellPrice > 0 ? Math.round((unitProfit / sellPrice) * 100) : 0;
                              return (
                                <div className="flex items-center justify-between gap-2 mt-1.5 pt-1.5 border-t border-[#EFECE6] font-mono tabular-nums text-[11px]">
                                  {unitCost > 0 ? (
                                    <>
                                      <span className="text-[#475569]">
                                        {t('Cost/gaz', 'খরচ/গজ')}: <strong className="text-[#0F172A]">৳{unitCost.toLocaleString()}</strong>
                                      </span>
                                      <span className={`font-semibold ${unitProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                                        {unitProfit >= 0 ? t('Profit', 'লাভ') : t('Loss', 'লোকসান')}{' '}
                                        {unitProfit >= 0 ? '+' : '−'}৳{Math.abs(unitProfit).toLocaleString()} ({marginPct}%)
                                      </span>
                                    </>
                                  ) : (
                                    <span className="text-amber-700 font-medium font-sans">
                                      {t('Buying cost not set', 'ক্রয়মূল্য সেট করা নেই')}
                                    </span>
                                  )}
                                </div>
                              );
                            })()}
                          </div>
                        </div>

                        {confirmDeleteId === f.id ? (
                          <div className="flex items-center gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => handleDeleteFabric(f.id)}
                              className="flex-1 min-h-[44px] px-3 py-2 text-xs font-semibold bg-rose-600 text-white rounded-xl cursor-pointer"
                            >
                              {t('Confirm Delete', 'নিশ্চিত মুছুন')}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="min-h-[44px] px-4 py-2 text-xs font-semibold bg-[#FCFBF8] border border-[#C5CBD4] text-[#0F172A] rounded-xl cursor-pointer"
                            >
                              {t('Cancel', 'না')}
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-2 pt-1">
                            {canEditCat && (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingFabric(f);
                                  setFabricDrawerOpen(true);
                                }}
                                className="flex-1 min-h-[44px] px-3 py-2 text-xs font-semibold border border-[#C5CBD4] bg-[#F6F4EF] hover:bg-[#EFECE6] text-[#0F172A] rounded-xl inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                                {t('Customize', 'কাস্টমাইজ')}
                              </button>
                            )}
                            {canCreateCat && (
                              <button
                                type="button"
                                onClick={() => handleDuplicateFabric(f.id)}
                                title={t('Duplicate', 'কপি')}
                                aria-label={t('Duplicate', 'কপি')}
                                className="min-w-[44px] min-h-[44px] flex items-center justify-center border border-[#C5CBD4] bg-[#FCFBF8] hover:bg-[#EFECE6] text-[#334155] rounded-xl cursor-pointer shrink-0"
                              >
                                <Copy className="w-4 h-4" />
                              </button>
                            )}
                            {canDeleteCat && (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(f.id)}
                                title={t('Delete', 'মুছুন')}
                                aria-label={t('Delete', 'মুছুন')}
                                className="min-w-[44px] min-h-[44px] flex items-center justify-center border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded-xl cursor-pointer shrink-0"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Desktop Table View */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#DCE0E6] bg-[#F6F4EF] text-[11px] font-semibold text-[#475569]">
                        {(canEditCat || canDeleteCat) && (
                          <th className="py-3 pl-4 pr-1 w-8">
                            <input
                              type="checkbox"
                              checked={filteredFabrics.length > 0 && filteredFabrics.every((f) => selectedFabricIds.includes(f.id))}
                              onChange={(e) =>
                                setSelectedFabricIds(e.target.checked ? filteredFabrics.map((f) => f.id) : [])
                              }
                              aria-label={t('Select all visible fabrics', 'সব নির্বাচন করুন')}
                              className="rounded border-[#C5CBD4] accent-[#1E293B] cursor-pointer"
                            />
                          </th>
                        )}
                        <th className="py-3 px-4">{t('Fabric & Color', 'কাপড় ও রঙ')}</th>
                        <th className="py-3 px-3">{t('Price / Gaz', 'দাম / গজ')}</th>
                        <th className="py-3 px-3">{t('Yardage Stock', 'মজুত (গজ)')}</th>
                        <th className="py-3 px-3">{t('Availability', 'অবস্থা')}</th>
                        <th className="py-3 px-4 text-right">{t('Actions', 'অ্যাকশন')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#DCE0E6] text-xs">
                      {filteredFabrics.map((f) => {
                        const isLow = Number(f.stockGaz ?? 0) <= Number(f.lowStockThresholdGaz ?? 15);
                        const displayName = t(f.nameEn, f.nameBn || f.nameEn);
                        const displayColor = t(f.colorName, f.colorNameBn || f.colorName);

                        return (
                          <tr key={f.id} className="hover:bg-[#F6F4EF] transition-colors">
                            {(canEditCat || canDeleteCat) && (
                              <td className="py-3 pl-4 pr-1">
                                <input
                                  type="checkbox"
                                  checked={selectedFabricIds.includes(f.id)}
                                  onChange={(e) =>
                                    setSelectedFabricIds((prev) =>
                                      e.target.checked ? [...prev, f.id] : prev.filter((x) => x !== f.id)
                                    )
                                  }
                                  aria-label={displayName}
                                  className="rounded border-[#C5CBD4] accent-[#1E293B] cursor-pointer"
                                />
                              </td>
                            )}
                            <td className="py-3 px-4">
                              <div className="flex items-center gap-3 min-w-[230px]">
                                <div className="relative shrink-0">
                                  <img
                                    src={f.image || '/images/fabrics/giza-egyptian-cotton.jpg'}
                                    alt={displayName}
                                    referrerPolicy="no-referrer"
                                    className="w-10 h-10 rounded-lg object-cover border border-[#DCE0E6] bg-[#EFECE6]"
                                  />
                                  <span
                                    className="absolute -bottom-1 -right-1 w-3.5 h-3.5 rounded-full border-2 border-[#FCFBF8]"
                                    style={{ backgroundColor: f.colorHex || '#E2E8F0' }}
                                  />
                                </div>
                                <div className="min-w-0">
                                  <div className="font-semibold text-[#0F172A] truncate">{displayName}</div>
                                  <div className="text-[11px] text-[#475569] truncate">
                                    <span className="font-mono">{f.sku}</span> · {formatGenderLabel(f.gender)} · {formatMaterialFilterLabel(f.materialCategory || 'cotton')} · {displayColor} · {f.weightGsm} GSM ·{' '}
                                    {(() => {
                                      const assignedCount = countAssignedGarmentsForFabric(f, liveGarmentIdSet);
                                      return (
                                        <span
                                          className={
                                            assignedCount > 0
                                              ? 'font-medium text-[#0F172A] tabular-nums'
                                              : 'text-[#64748B]'
                                          }
                                        >
                                          {assignedCount > 0
                                            ? t(
                                                `${assignedCount} ${assignedCount === 1 ? 'cloth type' : 'cloth types'}`,
                                                `${assignedCount}টি পোশাক`
                                              )
                                            : t('All cloth types', 'সব পোশাক')}
                                        </span>
                                      );
                                    })()}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="py-3 px-3 font-mono tabular-nums whitespace-nowrap">
                              <div className="font-bold text-[#0F172A]">৳{Number(f.pricePerGaz || 0).toLocaleString()}</div>
                              {(() => {
                                const unitCost = Number(f.totalUnitCostPerGaz ?? ((Number(f.buyingCostPerGaz) || 0) + (Number(f.transportCostPerGaz) || 0) + (Number(f.packagingCostPerGaz) || 0) + (Number(f.otherCostPerGaz) || 0)));
                                const sellPrice = Number(f.pricePerGaz || 0);
                                const unitProfit = Math.round((sellPrice - unitCost) * 100) / 100;
                                const marginPct = sellPrice > 0 ? Math.round((unitProfit / sellPrice) * 100) : 0;
                                if (unitCost <= 0) {
                                  return (
                                    <div className="text-[10px] font-sans text-amber-700 mt-0.5">
                                      {t('Cost not set', 'খরচ সেট নেই')}
                                    </div>
                                  );
                                }
                                return (
                                  <div className="text-[11px] text-[#475569] mt-0.5">
                                    {t('Cost', 'খরচ')} ৳{unitCost.toLocaleString()} ·{' '}
                                    <span className={`font-semibold ${unitProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                                      {unitProfit >= 0 ? '+' : '−'}৳{Math.abs(unitProfit).toLocaleString()} ({marginPct}%)
                                    </span>
                                  </div>
                                );
                              })()}
                            </td>
                            <td className="py-3 px-3 font-mono tabular-nums whitespace-nowrap">
                              <span className={isLow ? 'font-bold text-amber-700' : 'text-[#0F172A]'}>
                                {Number(f.stockGaz ?? 0)} {t('gaz', 'গজ')}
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
                                {f.inStock !== false ? t('In Stock', 'মজুত আছে') : t('Out of Stock', 'স্টক শেষ')}
                              </button>
                            </td>
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              {confirmDeleteId === f.id ? (
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteFabric(f.id)}
                                    className="px-2.5 py-1.5 text-[11px] font-semibold bg-rose-600 text-white rounded-lg cursor-pointer"
                                  >
                                    {t('Confirm', 'নিশ্চিত')}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(null)}
                                    className="px-2.5 py-1.5 text-[11px] font-semibold border border-[#C5CBD4] bg-[#FCFBF8] text-[#0F172A] rounded-lg cursor-pointer"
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
                                      className="px-2.5 py-1.5 text-[11px] font-semibold border border-[#C5CBD4] bg-[#FCFBF8] hover:border-[#1E293B] hover:bg-[#EFECE6] text-[#0F172A] rounded-lg inline-flex items-center gap-1 cursor-pointer transition-colors"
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
                                      className="p-2 text-[#475569] hover:text-[#0F172A] hover:bg-[#EFECE6] rounded-lg cursor-pointer"
                                    >
                                      <Copy className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                  {canDeleteCat && (
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteId(f.id)}
                                      title={t('Delete', 'মুছুন')}
                                      className="p-2 text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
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
              </>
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
        <div className="space-y-5">
          {/* Mobile 3-Way Sub-Switcher (Ready-Made Stock | Fabric Yardage | Promo Coupons) */}
          <div className="lg:hidden flex items-center gap-1 p-1 bg-[#EFECE6] border border-[#DCE0E6] rounded-xl overflow-x-auto no-scrollbar">
            {canViewRM && (
              <button
                type="button"
                onClick={() => {
                  setInventoryView('ready-made');
                  setMobileInventoryPane('stock');
                }}
                className={`flex-1 min-h-[42px] px-3 py-2 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                  mobileInventoryPane === 'stock' && inventoryView === 'ready-made'
                    ? 'bg-[#1E293B] text-white'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                {t('Ready-Made Stock', 'রেডিমেড স্টক')}
              </button>
            )}
            {canViewCat && (
              <button
                type="button"
                onClick={() => {
                  setInventoryView('fabrics');
                  setMobileInventoryPane('stock');
                }}
                className={`flex-1 min-h-[42px] px-3 py-2 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                  mobileInventoryPane === 'stock' && showingFabricInventory
                    ? 'bg-[#1E293B] text-white'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                {t('Fabric Yardage', 'কাপড়ের গজ')}
              </button>
            )}
            {canViewRM && (
              <button
                type="button"
                onClick={() => setMobileInventoryPane('coupons')}
                className={`flex-1 min-h-[42px] px-3 py-2 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                  mobileInventoryPane === 'coupons'
                    ? 'bg-[#1E293B] text-white'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                {t('Promo Coupons', 'প্রোমো কুপন')} ({coupons.length})
              </button>
            )}
          </div>

          {/* Adaptive Stock KPI Strip */}
          {showingFabricInventory ? (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="bg-[#FCFBF8] border border-[#DCE0E6] rounded-2xl px-4 py-3.5">
                <div className="text-[11px] font-semibold text-[#475569]">
                  {t('Total Fabrics', 'মোট কাপড়')}
                </div>
                <div className="text-xl font-bold font-mono tabular-nums text-[#0F172A] mt-0.5">
                  {fabricInventoryStats.totalFabrics}
                </div>
              </div>
              <div className="bg-[#FCFBF8] border border-[#DCE0E6] rounded-2xl px-4 py-3.5">
                <div className="text-[11px] font-semibold text-amber-800">
                  {t('Low Stock Rolls', 'কম মজুত রোল')}
                </div>
                <div className="text-xl font-bold font-mono tabular-nums text-amber-700 mt-0.5">
                  {fabricInventoryStats.lowStock}
                </div>
              </div>
              <div className="bg-[#FCFBF8] border border-[#DCE0E6] rounded-2xl px-4 py-3.5">
                <div className="text-[11px] font-semibold text-rose-800">
                  {t('Out of Stock', 'স্টক শেষ')}
                </div>
                <div className="text-xl font-bold font-mono tabular-nums text-rose-700 mt-0.5">
                  {fabricInventoryStats.outOfStock}
                </div>
              </div>
              <div className="bg-[#FCFBF8] border border-[#DCE0E6] rounded-2xl px-4 py-3.5">
                <div className="text-[11px] font-semibold text-[#475569]">
                  {t('Total Yardage', 'মোট মজুত (গজ)')}
                </div>
                <div className="text-xl font-bold font-mono tabular-nums text-[#0F172A] mt-0.5">
                  {fabricInventoryStats.totalGaz} {t('gaz', 'গজ')}
                </div>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="bg-[#FCFBF8] border border-[#DCE0E6] rounded-2xl px-4 py-3.5">
                <div className="text-[11px] font-semibold text-[#475569]">
                  {t('Total Ready-Made SKUs', 'মোট রেডিমেড SKU')}
                </div>
                <div className="text-xl font-bold font-mono tabular-nums text-[#0F172A] mt-0.5">
                  {inventoryStats.totalSkus}
                </div>
              </div>
              <div className="bg-[#FCFBF8] border border-[#DCE0E6] rounded-2xl px-4 py-3.5">
                <div className="text-[11px] font-semibold text-amber-800">
                  {t('Low Stock Alerts', 'কম স্টক সতর্কতা')}
                </div>
                <div className="text-xl font-bold font-mono tabular-nums text-amber-700 mt-0.5">
                  {inventoryStats.lowStock}
                </div>
              </div>
              <div className="bg-[#FCFBF8] border border-[#DCE0E6] rounded-2xl px-4 py-3.5">
                <div className="text-[11px] font-semibold text-rose-800">
                  {t('Out of Stock SKUs', 'স্টক শেষ SKU')}
                </div>
                <div className="text-xl font-bold font-mono tabular-nums text-rose-700 mt-0.5">
                  {inventoryStats.outOfStock}
                </div>
              </div>
              <div className="bg-[#FCFBF8] border border-[#DCE0E6] rounded-2xl px-4 py-3.5">
                <div className="text-[11px] font-semibold text-[#475569]">
                  {t('Reserved Units', 'সংরক্ষিত ইউনিট')}
                </div>
                <div className="text-xl font-bold font-mono tabular-nums text-[#0F172A] mt-0.5">
                  {inventoryStats.reservedUnits}
                </div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
            {/* Inventory Ledger & Quick Adjust */}
            <div
              className={`${canViewRM ? 'lg:col-span-2' : 'lg:col-span-3'} space-y-4 ${
                mobileInventoryPane === 'coupons' ? 'hidden lg:block' : 'block'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                {canViewRM && canViewCat && (
                  <div className="hidden lg:inline-flex items-center gap-1 p-1 bg-[#EFECE6] rounded-xl border border-[#DCE0E6]">
                    <button
                      type="button"
                      onClick={() => setInventoryView('ready-made')}
                      className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                        inventoryView === 'ready-made'
                          ? 'bg-[#1E293B] text-white'
                          : 'text-[#475569] hover:text-[#0F172A]'
                      }`}
                    >
                      {t('Ready-Made SKUs', 'রেডিমেড SKU')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setInventoryView('fabrics')}
                      className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                        inventoryView === 'fabrics'
                          ? 'bg-[#1E293B] text-white'
                          : 'text-[#475569] hover:text-[#0F172A]'
                      }`}
                    >
                      {t('Fabric Yardage Stock', 'কাপড়ের গজ স্টক')}
                    </button>
                  </div>
                )}
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={
                      !showingFabricInventory
                        ? t('Filter SKU, product, size, color...', 'SKU, প্রোডাক্ট, সাইজ খুঁজুন...')
                        : t('Filter fabric SKU, name, color...', 'কাপড়ের SKU, নাম, রঙ খুঁজুন...')
                    }
                    className="w-full min-h-[42px] pl-9 pr-3 py-2 text-xs bg-[#FCFBF8] border border-[#C5CBD4] rounded-xl text-[#0F172A] placeholder:text-[#64748B] focus:outline-none focus:border-[#1E293B]"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <label className="min-h-[42px] px-3 py-2 bg-[#FCFBF8] border border-[#C5CBD4] rounded-xl inline-flex items-center gap-2 text-xs font-semibold text-[#0F172A] cursor-pointer whitespace-nowrap">
                    <input
                      type="checkbox"
                      checked={inventoryLowOnly}
                      onChange={(e) => setInventoryLowOnly(e.target.checked)}
                      className="rounded border-[#C5CBD4] accent-[#1E293B]"
                    />
                    {t('Low / Out Only', 'শুধু কম স্টক')}
                  </label>
                  {hasInventoryFilters && (
                    <button
                      type="button"
                      onClick={resetInventoryFilters}
                      className="min-h-[42px] px-3 py-2 text-xs font-semibold bg-[#F6F4EF] border border-[#C5CBD4] hover:bg-[#EFECE6] text-[#0F172A] rounded-xl inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      {t('Reset', 'রিসেট')}
                    </button>
                  )}
                </div>
              </div>

              {!showingFabricInventory ? (
                <div className="bg-[#FCFBF8] border border-[#DCE0E6] rounded-2xl overflow-hidden">
                  {/* Mobile Ready-Made Stock Cards */}
                  <div className="md:hidden divide-y divide-[#DCE0E6]">
                    {paginatedInventory.map((item) => {
                      const draftVal = stockDrafts[item.id] ?? String(item.stock_quantity);
                      const isDirty = stockDrafts[item.id] !== undefined && Number(stockDrafts[item.id]) !== item.stock_quantity;
                      const reserved = Number(item.reserved_quantity) || 0;
                      const isSaving = savingStockId === item.id;
                      const prodTitle = t(item.product_name_en, item.product_name_bn || item.product_name_en);

                      return (
                        <div key={item.id} className="p-4 space-y-3">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-semibold text-sm text-[#0F172A] truncate">{prodTitle}</div>
                              <div className="text-xs text-[#475569] mt-0.5 flex flex-wrap items-center gap-1.5">
                                <span className="font-mono font-semibold text-[#0F172A]">{item.sku}</span>
                                <span aria-hidden="true">·</span>
                                <span
                                  className="w-2.5 h-2.5 rounded-full border border-black/20 inline-block"
                                  style={{ backgroundColor: item.color_code || '#1E293B' }}
                                />
                                <span>{item.size} · {item.color}</span>
                              </div>
                            </div>
                            <div className="text-right font-mono tabular-nums shrink-0">
                              <div
                                className={`text-base font-bold ${
                                  item.is_out_of_stock
                                    ? 'text-rose-700'
                                    : item.is_low_stock
                                    ? 'text-amber-700'
                                    : 'text-emerald-700'
                                }`}
                              >
                                {item.stock_quantity} {t('pcs', 'টি')}
                              </div>
                              {reserved > 0 && (
                                <div className="text-[11px] text-[#64748B]">
                                  {reserved} {t('res', 'সংরক্ষিত')}
                                </div>
                              )}
                            </div>
                          </div>

                          {canEditRM && (
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={isSaving || item.stock_quantity <= 0}
                                onClick={() => handleAdjustStock(item.id, item.stock_quantity, Math.max(0, item.stock_quantity - 1))}
                                aria-label={t('Decrease stock by 1', 'স্টক ১ কমান')}
                                className="min-w-[44px] min-h-[44px] flex items-center justify-center bg-[#F6F4EF] hover:bg-[#EFECE6] border border-[#C5CBD4] text-[#0F172A] rounded-xl disabled:opacity-40 cursor-pointer shrink-0"
                              >
                                <Minus className="w-4 h-4" />
                              </button>
                              <input
                                type="number"
                                min={0}
                                value={draftVal}
                                onChange={(e) => setStockDrafts((prev) => ({ ...prev, [item.id]: e.target.value }))}
                                className="flex-1 min-h-[44px] px-3 py-2 text-sm font-mono tabular-nums bg-[#FCFBF8] border border-[#C5CBD4] rounded-xl text-center text-[#0F172A] focus:outline-none focus:border-[#1E293B]"
                              />
                              <button
                                type="button"
                                disabled={isSaving}
                                onClick={() => handleAdjustStock(item.id, item.stock_quantity, item.stock_quantity + 1)}
                                aria-label={t('Increase stock by 1', 'স্টক ১ বাড়ান')}
                                className="min-w-[44px] min-h-[44px] flex items-center justify-center bg-[#F6F4EF] hover:bg-[#EFECE6] border border-[#C5CBD4] text-[#0F172A] rounded-xl disabled:opacity-40 cursor-pointer shrink-0"
                              >
                                <Plus className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                disabled={!isDirty || isSaving}
                                onClick={() => handleAdjustStock(item.id, item.stock_quantity)}
                                aria-label={t('Save stock', 'সংরক্ষণ')}
                                className="min-w-[44px] min-h-[44px] px-3 flex items-center justify-center bg-[#1E293B] hover:bg-[#0F172A] text-white rounded-xl disabled:opacity-40 cursor-pointer shrink-0"
                              >
                                <Check className="w-4 h-4" />
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                    {filteredInventory.length === 0 && (
                      <div className="p-8 text-center space-y-2">
                        <p className="text-xs text-[#475569]">
                          {t('No matching inventory variants', 'কোনো স্টক ভ্যারিয়েন্ট পাওয়া যায়নি')}
                        </p>
                        {hasInventoryFilters && (
                          <button
                            type="button"
                            onClick={resetInventoryFilters}
                            className="min-h-[40px] px-3.5 py-1.5 text-xs font-semibold bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-[#0F172A] cursor-pointer"
                          >
                            {t('Reset Filters', 'ফিল্টার রিসেট')}
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Desktop Ready-Made Stock Table */}
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-[#DCE0E6] bg-[#F6F4EF] text-[11px] font-semibold text-[#475569]">
                          <th className="py-2.5 px-4">{t('SKU / Variant', 'SKU / ভ্যারিয়েন্ট')}</th>
                          <th className="py-2.5 px-3">{t('Product', 'প্রোডাক্ট')}</th>
                          <th className="py-2.5 px-3">{t('Stock / Res.', 'স্টক / সংরক্ষিত')}</th>
                          <th className="py-2.5 px-4 text-right">{t('Quick Adjust', 'দ্রুত আপডেট')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#DCE0E6] text-xs">
                        {paginatedInventory.map((item) => {
                          const draftVal = stockDrafts[item.id] ?? String(item.stock_quantity);
                          const isDirty = stockDrafts[item.id] !== undefined && Number(stockDrafts[item.id]) !== item.stock_quantity;
                          const reserved = Number(item.reserved_quantity) || 0;
                          const isSaving = savingStockId === item.id;
                          const prodTitle = t(item.product_name_en, item.product_name_bn || item.product_name_en);

                          return (
                            <tr key={item.id} className="hover:bg-[#F6F4EF]">
                              <td className="py-2.5 px-4 font-mono">
                                <div className="font-semibold text-[#0F172A]">{item.sku}</div>
                                <div className="text-[11px] text-[#475569] flex items-center gap-1.5">
                                  <span
                                    className="w-2.5 h-2.5 rounded-full border border-black/20 inline-block"
                                    style={{ backgroundColor: item.color_code || '#1E293B' }}
                                  />
                                  {item.size} · {item.color}
                                </div>
                              </td>
                              <td className="py-2.5 px-3 text-[#334155] max-w-[180px] truncate">{prodTitle}</td>
                              <td className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap">
                                <span
                                  className={`font-bold ${
                                    item.is_out_of_stock
                                      ? 'text-rose-700'
                                      : item.is_low_stock
                                      ? 'text-amber-700'
                                      : 'text-emerald-700'
                                  }`}
                                >
                                  {item.stock_quantity} {t('pcs', 'টি')}
                                </span>
                                {reserved > 0 && (
                                  <span className="text-[11px] text-[#64748B] ml-1.5">
                                    ({reserved} {t('res', 'সংরক্ষিত')})
                                  </span>
                                )}
                              </td>
                              <td className="py-2.5 px-4 text-right whitespace-nowrap">
                                {canEditRM && (
                                  <div className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      disabled={isSaving || item.stock_quantity <= 0}
                                      onClick={() => handleAdjustStock(item.id, item.stock_quantity, Math.max(0, item.stock_quantity - 1))}
                                      title={t('Decrease by 1', '১ কমান')}
                                      className="w-8 h-8 flex items-center justify-center bg-[#F6F4EF] hover:bg-[#EFECE6] border border-[#C5CBD4] text-[#0F172A] rounded-lg disabled:opacity-40 cursor-pointer"
                                    >
                                      <Minus className="w-3.5 h-3.5" />
                                    </button>
                                    <input
                                      type="number"
                                      min={0}
                                      value={draftVal}
                                      onChange={(e) => setStockDrafts((prev) => ({ ...prev, [item.id]: e.target.value }))}
                                      className="w-16 h-8 px-2 text-xs font-mono tabular-nums bg-[#FCFBF8] border border-[#C5CBD4] rounded-lg text-right text-[#0F172A] focus:outline-none focus:border-[#1E293B]"
                                    />
                                    <button
                                      type="button"
                                      disabled={isSaving}
                                      onClick={() => handleAdjustStock(item.id, item.stock_quantity, item.stock_quantity + 1)}
                                      title={t('Increase by 1', '১ বাড়ান')}
                                      className="w-8 h-8 flex items-center justify-center bg-[#F6F4EF] hover:bg-[#EFECE6] border border-[#C5CBD4] text-[#0F172A] rounded-lg disabled:opacity-40 cursor-pointer"
                                    >
                                      <Plus className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={!isDirty || isSaving}
                                      onClick={() => handleAdjustStock(item.id, item.stock_quantity)}
                                      title={t('Save', 'সংরক্ষণ')}
                                      className="w-8 h-8 flex items-center justify-center bg-[#1E293B] hover:bg-[#0F172A] text-white rounded-lg disabled:opacity-35 cursor-pointer"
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
                            <td colSpan={4} className="py-8 text-center text-xs text-[#475569]">
                              {t('No matching inventory variants', 'কোনো স্টক ভ্যারিয়েন্ট পাওয়া যায়নি')}
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>

                  {filteredInventory.length > INVENTORY_PAGE_SIZE && (
                    <div className="px-4 py-2.5 border-t border-[#DCE0E6] bg-[#F6F4EF] flex items-center justify-between text-xs text-[#475569]">
                      <span className="font-mono tabular-nums">
                        {t(
                          `Showing ${(safeInventoryPage - 1) * INVENTORY_PAGE_SIZE + 1}–${Math.min(
                            safeInventoryPage * INVENTORY_PAGE_SIZE,
                            filteredInventory.length
                          )} of ${filteredInventory.length}`,
                          `${(safeInventoryPage - 1) * INVENTORY_PAGE_SIZE + 1}–${Math.min(
                            safeInventoryPage * INVENTORY_PAGE_SIZE,
                            filteredInventory.length
                          )} / ${filteredInventory.length}`
                        )}
                      </span>
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={safeInventoryPage <= 1}
                          onClick={() => setInventoryPage((p) => Math.max(1, p - 1))}
                          className="min-w-[36px] min-h-[36px] flex items-center justify-center bg-[#FCFBF8] border border-[#C5CBD4] rounded-lg disabled:opacity-40 cursor-pointer"
                          aria-label={t('Previous page', 'পূর্ববর্তী')}
                        >
                          <ChevronLeft className="w-3.5 h-3.5" />
                        </button>
                        <span className="font-mono tabular-nums px-1.5">
                          {safeInventoryPage} / {totalInventoryPages}
                        </span>
                        <button
                          type="button"
                          disabled={safeInventoryPage >= totalInventoryPages}
                          onClick={() => setInventoryPage((p) => Math.min(totalInventoryPages, p + 1))}
                          className="min-w-[36px] min-h-[36px] flex items-center justify-center bg-[#FCFBF8] border border-[#C5CBD4] rounded-lg disabled:opacity-40 cursor-pointer"
                          aria-label={t('Next page', 'পরবর্তী')}
                        >
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="bg-[#FCFBF8] border border-[#DCE0E6] rounded-2xl overflow-hidden">
                  {/* Mobile Fabric Yardage Cards */}
                  <div className="md:hidden divide-y divide-[#DCE0E6]">
                    {filteredFabricInventory.map((fab) => {
                      const currentGaz = Number(fab.stockGaz ?? 0);
                      const threshold = Number(fab.lowStockThresholdGaz ?? 15);
                      const draftVal = fabricStockDrafts[fab.id] ?? String(currentGaz);
                      const isDirty = fabricStockDrafts[fab.id] !== undefined && Number(fabricStockDrafts[fab.id]) !== currentGaz;
                      const isSaving = savingFabricStockId === fab.id;
                      const displayName = t(fab.nameEn, fab.nameBn || fab.nameEn);
                      const displayColor = t(fab.colorName, fab.colorNameBn || fab.colorName);

                      return (
                        <div key={fab.id} className="p-4 space-y-3">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-semibold text-sm text-[#0F172A] truncate">{displayName}</div>
                              <div className="text-xs text-[#475569] mt-0.5 flex flex-wrap items-center gap-1.5">
                                <span
                                  className="w-2.5 h-2.5 rounded-full border border-black/20 inline-block"
                                  style={{ backgroundColor: fab.colorHex || '#E2E8F0' }}
                                />
                                <span className="font-mono">{fab.sku}</span>
                                <span aria-hidden="true">·</span>
                                <span>{displayColor}</span>
                              </div>
                            </div>
                            <div className="text-right font-mono tabular-nums shrink-0">
                              <div
                                className={`text-base font-bold ${
                                  currentGaz <= 0
                                    ? 'text-rose-700'
                                    : currentGaz <= threshold
                                    ? 'text-amber-700'
                                    : 'text-emerald-700'
                                }`}
                              >
                                {currentGaz} {t('gaz', 'গজ')}
                              </div>
                              <div className="text-[11px] text-[#64748B]">
                                {t('Alert', 'সীমা')} {threshold} {t('gaz', 'গজ')}
                              </div>
                            </div>
                          </div>

                          {canEditCat && (
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={isSaving || currentGaz <= 0}
                                onClick={() =>
                                  handleAdjustFabricYardage(fab, Math.max(0, Math.round((currentGaz - 1) * 10) / 10))
                                }
                                aria-label={t('Decrease yardage by 1 gaz', '১ গজ কমান')}
                                className="min-w-[44px] min-h-[44px] flex items-center justify-center bg-[#F6F4EF] hover:bg-[#EFECE6] border border-[#C5CBD4] text-[#0F172A] rounded-xl disabled:opacity-40 cursor-pointer shrink-0"
                              >
                                <Minus className="w-4 h-4" />
                              </button>
                              <input
                                type="number"
                                min={0}
                                step="0.5"
                                value={draftVal}
                                onChange={(e) => setFabricStockDrafts((prev) => ({ ...prev, [fab.id]: e.target.value }))}
                                className="flex-1 min-h-[44px] px-3 py-2 text-sm font-mono tabular-nums bg-[#FCFBF8] border border-[#C5CBD4] rounded-xl text-center text-[#0F172A] focus:outline-none focus:border-[#1E293B]"
                              />
                              <button
                                type="button"
                                disabled={isSaving}
                                onClick={() =>
                                  handleAdjustFabricYardage(fab, Math.round((currentGaz + 1) * 10) / 10)
                                }
                                aria-label={t('Increase yardage by 1 gaz', '১ গজ বাড়ান')}
                                className="min-w-[44px] min-h-[44px] flex items-center justify-center bg-[#F6F4EF] hover:bg-[#EFECE6] border border-[#C5CBD4] text-[#0F172A] rounded-xl disabled:opacity-40 cursor-pointer shrink-0"
                              >
                                <Plus className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                disabled={!isDirty || isSaving}
                                onClick={() => handleAdjustFabricYardage(fab)}
                                aria-label={t('Save yardage', 'সংরক্ষণ')}
                                className="min-w-[44px] min-h-[44px] px-3 flex items-center justify-center bg-[#1E293B] hover:bg-[#0F172A] text-white rounded-xl disabled:opacity-40 cursor-pointer shrink-0"
                              >
                                <Check className="w-4 h-4" />
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                    {filteredFabricInventory.length === 0 && (
                      <div className="p-8 text-center space-y-2">
                        <p className="text-xs text-[#475569]">
                          {t('No matching fabric yardage records', 'কোনো কাপড় পাওয়া যায়নি')}
                        </p>
                        {hasInventoryFilters && (
                          <button
                            type="button"
                            onClick={resetInventoryFilters}
                            className="min-h-[40px] px-3.5 py-1.5 text-xs font-semibold bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-[#0F172A] cursor-pointer"
                          >
                            {t('Reset Filters', 'ফিল্টার রিসেট')}
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Desktop Fabric Yardage Table */}
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-[#DCE0E6] bg-[#F6F4EF] text-[11px] font-semibold text-[#475569]">
                          <th className="py-2.5 px-4">{t('Fabric / SKU', 'কাপড় / SKU')}</th>
                          <th className="py-2.5 px-3">{t('Alert Limit', 'সতর্ক সীমা')}</th>
                          <th className="py-2.5 px-3">{t('Current (Gaz)', 'বর্তমান (গজ)')}</th>
                          <th className="py-2.5 px-4 text-right">{t('Quick Restock', 'দ্রুত গজ আপডেট')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#DCE0E6] text-xs">
                        {filteredFabricInventory.map((fab) => {
                          const currentGaz = Number(fab.stockGaz ?? 0);
                          const threshold = Number(fab.lowStockThresholdGaz ?? 15);
                          const draftVal = fabricStockDrafts[fab.id] ?? String(currentGaz);
                          const isDirty = fabricStockDrafts[fab.id] !== undefined && Number(fabricStockDrafts[fab.id]) !== currentGaz;
                          const isSaving = savingFabricStockId === fab.id;
                          const displayName = t(fab.nameEn, fab.nameBn || fab.nameEn);
                          const displayColor = t(fab.colorName, fab.colorNameBn || fab.colorName);

                          return (
                            <tr key={fab.id} className="hover:bg-[#F6F4EF]">
                              <td className="py-2.5 px-4">
                                <div className="font-semibold text-[#0F172A] truncate max-w-[220px]">{displayName}</div>
                                <div className="text-[11px] text-[#475569] flex items-center gap-1.5">
                                  <span
                                    className="w-2.5 h-2.5 rounded-full border border-black/20 inline-block"
                                    style={{ backgroundColor: fab.colorHex || '#E2E8F0' }}
                                  />
                                  <span className="font-mono">{fab.sku}</span> · {displayColor}
                                </div>
                              </td>
                              <td className="py-2.5 px-3 font-mono tabular-nums text-[#475569]">
                                {threshold} {t('gaz', 'গজ')}
                              </td>
                              <td className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap">
                                <span
                                  className={`font-bold ${
                                    currentGaz <= 0
                                      ? 'text-rose-700'
                                      : currentGaz <= threshold
                                      ? 'text-amber-700'
                                      : 'text-emerald-700'
                                  }`}
                                >
                                  {currentGaz} {t('gaz', 'গজ')}
                                </span>
                              </td>
                              <td className="py-2.5 px-4 text-right whitespace-nowrap">
                                {canEditCat && (
                                  <div className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      disabled={isSaving || currentGaz <= 0}
                                      onClick={() =>
                                        handleAdjustFabricYardage(fab, Math.max(0, Math.round((currentGaz - 1) * 10) / 10))
                                      }
                                      title={t('Decrease by 1 gaz', '১ গজ কমান')}
                                      className="w-8 h-8 flex items-center justify-center bg-[#F6F4EF] hover:bg-[#EFECE6] border border-[#C5CBD4] text-[#0F172A] rounded-lg disabled:opacity-40 cursor-pointer"
                                    >
                                      <Minus className="w-3.5 h-3.5" />
                                    </button>
                                    <input
                                      type="number"
                                      min={0}
                                      step="0.5"
                                      value={draftVal}
                                      onChange={(e) => setFabricStockDrafts((prev) => ({ ...prev, [fab.id]: e.target.value }))}
                                      className="w-18 h-8 px-2 text-xs font-mono tabular-nums bg-[#FCFBF8] border border-[#C5CBD4] rounded-lg text-right text-[#0F172A] focus:outline-none focus:border-[#1E293B]"
                                    />
                                    <button
                                      type="button"
                                      disabled={isSaving}
                                      onClick={() =>
                                        handleAdjustFabricYardage(fab, Math.round((currentGaz + 1) * 10) / 10)
                                      }
                                      title={t('Increase by 1 gaz', '১ গজ বাড়ান')}
                                      className="w-8 h-8 flex items-center justify-center bg-[#F6F4EF] hover:bg-[#EFECE6] border border-[#C5CBD4] text-[#0F172A] rounded-lg disabled:opacity-40 cursor-pointer"
                                    >
                                      <Plus className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={!isDirty || isSaving}
                                      onClick={() => handleAdjustFabricYardage(fab)}
                                      title={t('Save', 'সংরক্ষণ')}
                                      className="w-8 h-8 flex items-center justify-center bg-[#1E293B] hover:bg-[#0F172A] text-white rounded-lg disabled:opacity-35 cursor-pointer"
                                    >
                                      <Check className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                        {filteredFabricInventory.length === 0 && (
                          <tr>
                            <td colSpan={4} className="py-8 text-center text-xs text-[#475569]">
                              {t('No matching fabric yardage records', 'কোনো কাপড় পাওয়া যায়নি')}
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Recent Stock Ledger (Ready-Made) */}
              {canViewRM && !showingFabricInventory && inventoryTxns.length > 0 && (
                <div className="bg-[#FCFBF8] border border-[#DCE0E6] rounded-2xl p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-bold text-[#0F172A]">
                      {t('Recent Stock Ledger', 'সাম্প্রতিক স্টক পরিবর্তন')} ({inventoryTxns.length})
                    </h3>
                    {inventoryTxns.length > 8 && (
                      <button
                        type="button"
                        onClick={() => setShowAllLedger((prev) => !prev)}
                        className="text-xs font-semibold text-[#1E293B] hover:underline cursor-pointer"
                      >
                        {showAllLedger ? t('Show Recent 8', 'সাম্প্রতিক ৮টি দেখান') : t('Show All Entries', 'সবগুলো দেখান')}
                      </button>
                    )}
                  </div>
                  <div className="divide-y divide-[#DCE0E6] max-h-96 overflow-y-auto">
                    {(showAllLedger ? inventoryTxns : inventoryTxns.slice(0, 8)).map((tx) => (
                      <div key={tx.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                        <div className="min-w-0">
                          <span className="font-mono font-semibold text-[#0F172A]">{tx.sku}</span>
                          <span className="text-[#334155] ml-2 truncate">{tx.product_name}</span>
                          <span className="text-[11px] text-[#64748B] ml-2">· {tx.reason}</span>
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

            {/* Promo Coupons Column (gated by readyMade permissions) */}
            {canViewRM && (
              <div className={`space-y-4 ${mobileInventoryPane === 'coupons' ? 'block' : 'hidden lg:block'}`}>
                <div className="bg-[#FCFBF8] border border-[#DCE0E6] rounded-2xl p-4 space-y-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Tag className="w-4 h-4 text-[#1E293B]" />
                      <h3 className="text-xs font-bold text-[#0F172A]">
                        {editingCouponId ? t('Edit Coupon', 'কুপন এডিট') : t('Promo Coupons', 'প্রোমো কুপন')}
                      </h3>
                    </div>
                    {editingCouponId && (
                      <button
                        type="button"
                        onClick={resetCouponForm}
                        className="text-xs font-semibold text-[#475569] hover:text-[#0F172A] cursor-pointer"
                      >
                        {t('Cancel', 'বাতিল')}
                      </button>
                    )}
                  </div>

                  {(editingCouponId ? canEditRM : canCreateRM) && (
                    <form onSubmit={handleSaveCoupon} className="space-y-2.5 pb-3.5 border-b border-[#DCE0E6] text-xs">
                      <input
                        ref={couponCodeInputRef}
                        value={couponCode}
                        onChange={(e) => setCouponCode(e.target.value)}
                        placeholder={t('CODE (e.g. EID20)', 'কুপন কোড (যেমন EID20)')}
                        className="w-full min-h-[42px] px-3 py-2 text-xs font-mono uppercase bg-[#FCFBF8] border border-[#C5CBD4] rounded-xl text-[#0F172A] focus:outline-none focus:border-[#1E293B]"
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <select
                          value={couponType}
                          onChange={(e) => setCouponType(e.target.value as 'percentage' | 'fixed')}
                          className="min-h-[42px] px-2.5 py-2 text-xs border border-[#C5CBD4] rounded-xl bg-[#FCFBF8] text-[#0F172A] focus:outline-none focus:border-[#1E293B]"
                        >
                          <option value="percentage">{t('% Percent', '% শতকরা')}</option>
                          <option value="fixed">{t('৳ Fixed', '৳ নির্দিষ্ট')}</option>
                        </select>
                        <input
                          type="number"
                          min={1}
                          value={couponValue}
                          onChange={(e) => setCouponValue(e.target.value)}
                          placeholder={t('Value', 'পরিমাণ')}
                          className="min-h-[42px] px-2.5 py-2 text-xs font-mono tabular-nums bg-[#FCFBF8] border border-[#C5CBD4] rounded-xl text-[#0F172A] focus:outline-none focus:border-[#1E293B]"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[11px] text-[#475569] mb-1">{t('Min Order (৳)', 'সর্বনিম্ন অর্ডার (৳)')}</label>
                          <input
                            type="number"
                            min={0}
                            value={couponMinOrder}
                            onChange={(e) => setCouponMinOrder(e.target.value)}
                            className="w-full min-h-[40px] px-2.5 py-1.5 text-xs font-mono tabular-nums bg-[#FCFBF8] border border-[#C5CBD4] rounded-xl text-[#0F172A] focus:outline-none focus:border-[#1E293B]"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-[#475569] mb-1">{t('Max Cap (৳)', 'সর্বোচ্চ ছাড় (৳)')}</label>
                          <input
                            type="number"
                            min={0}
                            value={couponMaxDiscount}
                            onChange={(e) => setCouponMaxDiscount(e.target.value)}
                            placeholder={t('Optional', 'ঐচ্ছিক')}
                            className="w-full min-h-[40px] px-2.5 py-1.5 text-xs font-mono tabular-nums bg-[#FCFBF8] border border-[#C5CBD4] rounded-xl text-[#0F172A] focus:outline-none focus:border-[#1E293B]"
                          />
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[11px] text-[#475569] mb-1">{t('Usage Limit', 'ব্যবহারের সীমা')}</label>
                          <input
                            type="number"
                            min={1}
                            value={couponUsageLimit}
                            onChange={(e) => setCouponUsageLimit(e.target.value)}
                            placeholder={t('Unlimited', 'অসীম')}
                            className="w-full min-h-[40px] px-2.5 py-1.5 text-xs font-mono tabular-nums bg-[#FCFBF8] border border-[#C5CBD4] rounded-xl text-[#0F172A] focus:outline-none focus:border-[#1E293B]"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-[#475569] mb-1">{t('Expires On', 'মেয়াদ শেষ')}</label>
                          <input
                            type="date"
                            value={couponExpiresAt}
                            onChange={(e) => setCouponExpiresAt(e.target.value)}
                            className="w-full min-h-[40px] px-2 py-1.5 text-xs font-mono bg-[#FCFBF8] border border-[#C5CBD4] rounded-xl text-[#0F172A] focus:outline-none focus:border-[#1E293B]"
                          />
                        </div>
                      </div>
                      <div className="flex items-center justify-between gap-2 pt-1">
                        <label className="inline-flex items-center gap-2 text-xs font-medium text-[#0F172A] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={couponActive}
                            onChange={(e) => setCouponActive(e.target.checked)}
                            className="rounded border-[#C5CBD4] accent-[#1E293B]"
                          />
                          {t('Active', 'সক্রিয়')}
                        </label>
                        <button
                          type="submit"
                          disabled={savingCoupon}
                          className="min-h-[42px] px-4 py-2 text-xs font-semibold bg-[#1E293B] hover:bg-[#0F172A] text-white rounded-xl disabled:opacity-50 cursor-pointer whitespace-nowrap transition-colors"
                        >
                          {editingCouponId ? t('Update', 'আপডেট') : t('Save', 'সংরক্ষণ')}
                        </button>
                      </div>
                    </form>
                  )}

                  <div className="divide-y divide-[#DCE0E6]">
                    {coupons.map((cpn) => {
                      const isExpired = Boolean(cpn.expires_at && new Date(cpn.expires_at).getTime() < Date.now());
                      const usedCount = Number(cpn.used_count) || 0;
                      const limit = cpn.usage_limit ? Number(cpn.usage_limit) : null;
                      return (
                        <div key={cpn.id} className="py-3 space-y-1.5 text-xs">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-mono font-bold text-[#0F172A]">{cpn.code}</span>
                                <button
                                  type="button"
                                  disabled={!canEditRM}
                                  onClick={() => handleToggleCouponActive(cpn)}
                                  className={`text-[11px] font-semibold cursor-pointer disabled:cursor-default ${
                                    isExpired
                                      ? 'text-rose-700'
                                      : cpn.active
                                      ? 'text-emerald-700'
                                      : 'text-[#64748B]'
                                  }`}
                                >
                                  {isExpired ? t('Expired', 'মেয়াদোত্তীর্ণ') : cpn.active ? t('Active', 'সক্রিয়') : t('Inactive', 'নিষ্ক্রিয়')}
                                </button>
                              </div>
                              <div className="text-[11px] text-[#475569] font-mono tabular-nums mt-0.5">
                                {cpn.discount_type === 'percentage'
                                  ? `${cpn.discount_value}% ${t('off', 'ছাড়')}`
                                  : `৳${cpn.discount_value} ${t('off', 'ছাড়')}`}{' '}
                                · {t('Min', 'সর্বনিম্ন')} ৳{cpn.min_order_amount}
                                {cpn.max_discount ? ` · ${t('Max', 'সর্বোচ্চ')} ৳${cpn.max_discount}` : ''}
                              </div>
                              <div className="text-[11px] text-[#64748B] font-mono tabular-nums mt-0.5">
                                {limit
                                  ? `${usedCount}/${limit} ${t('used', 'বার ব্যবহৃত')}`
                                  : `${usedCount} ${t('used', 'বার ব্যবহৃত')}`}
                                {cpn.expires_at
                                  ? ` · ${t('Exp', 'মেয়াদ')} ${String(cpn.expires_at).slice(0, 10)}`
                                  : ` · ${t('No expiry', 'মেয়াদহীন')}`}
                              </div>
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              {canEditRM && (
                                <button
                                  type="button"
                                  onClick={() => startEditCoupon(cpn)}
                                  title={t('Edit coupon', 'কুপন এডিট')}
                                  className="min-w-[36px] min-h-[36px] flex items-center justify-center text-[#475569] hover:text-[#0F172A] hover:bg-[#EFECE6] rounded-lg cursor-pointer"
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                              {canDeleteRM && (
                                confirmDeleteCouponId === cpn.id ? (
                                  <div className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteCoupon(cpn.id)}
                                      className="min-h-[34px] px-2.5 bg-rose-600 text-white rounded-lg text-[11px] font-semibold cursor-pointer"
                                    >
                                      {t('Yes', 'হ্যাঁ')}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteCouponId(null)}
                                      className="min-h-[34px] px-2.5 bg-[#FCFBF8] border border-[#C5CBD4] text-[#0F172A] rounded-lg text-[11px] cursor-pointer"
                                    >
                                      {t('No', 'না')}
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteCouponId(cpn.id)}
                                    title={t('Delete coupon', 'কুপন মুছুন')}
                                    className="min-w-[36px] min-h-[36px] flex items-center justify-center text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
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
                    {coupons.length === 0 && (
                      <p className="py-5 text-center text-xs text-[#475569]">
                        {t('No promo coupons yet', 'এখনো কোনো কুপন নেই')}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Inspector Drawers */}
      {rmDrawerOpen && (
        <ReadyMadeInspectorDrawer
          product={editingRm}
          defaultDepartment={editingRm?.department || (activeTab === 'accessories' ? 'accessories' : 'ready_made')}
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
