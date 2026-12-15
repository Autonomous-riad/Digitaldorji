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
  Tag,
  ExternalLink,
  ChevronLeft,
  ChevronRight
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
      if (tabParam && ['ready-made', 'bespoke', 'fabrics', 'libraries', 'inventory'].includes(tabParam)) {
        if (tabParam === 'ready-made' && !canViewRM) return canViewCat ? 'bespoke' : 'libraries';
        if (tabParam === 'inventory' && !canViewRM) return canViewCat ? 'bespoke' : 'libraries';
        if ((tabParam === 'bespoke' || tabParam === 'fabrics') && !canViewCat) return canViewRM ? 'ready-made' : 'libraries';
        return tabParam;
      }
    }
    const cleanPath = currentPath.split('?')[0];
    if (cleanPath.endsWith('/catalog') && canViewCat) return 'bespoke';
    if (cleanPath.endsWith('/ready-made') && canViewRM) return 'ready-made';
    if (canViewRM) return 'ready-made';
    if (canViewCat) return 'bespoke';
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

  // Bulk selection state
  const [selectedRmIds, setSelectedRmIds] = useState<string[]>([]);
  const [selectedGarmentIds, setSelectedGarmentIds] = useState<string[]>([]);
  const [selectedFabricIds, setSelectedFabricIds] = useState<string[]>([]);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkDeleteConfirm, setBulkDeleteConfirm] = useState(false);

  // Inventory sub-view, pagination & ledger
  const [inventoryView, setInventoryView] = useState<'ready-made' | 'fabrics'>('ready-made');
  const [inventoryLowOnly, setInventoryLowOnly] = useState(false);
  const [inventoryPage, setInventoryPage] = useState(1);
  const [showAllLedger, setShowAllLedger] = useState(false);
  const [fabricStockDrafts, setFabricStockDrafts] = useState<Record<string, string>>({});
  const [savingFabricStockId, setSavingFabricStockId] = useState<string | null>(null);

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

  // Filtered & sorted datasets
  const filteredRM = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = readyMadeProducts.filter((p) => {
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
  }, [readyMadeProducts, searchQuery, categoryFilter, statusFilter, rmSort]);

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
        (g.categoryEn || '').toLowerCase().includes(q)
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
        (f.colorName || '').toLowerCase().includes(q)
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
        (f.colorName || '').toLowerCase().includes(q)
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

  const INVENTORY_PAGE_SIZE = 20;
  const totalInventoryPages = Math.max(1, Math.ceil(filteredInventory.length / INVENTORY_PAGE_SIZE));
  const safeInventoryPage = Math.min(inventoryPage, totalInventoryPages);
  const paginatedInventory = useMemo(() => {
    const start = (safeInventoryPage - 1) * INVENTORY_PAGE_SIZE;
    return filteredInventory.slice(start, start + INVENTORY_PAGE_SIZE);
  }, [filteredInventory, safeInventoryPage]);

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

  const handleAdjustFabricYardage = async (fabric: any) => {
    const raw = fabricStockDrafts[fabric.id];
    const nextGaz = raw !== undefined ? Number(raw) : Number(fabric.stockGaz ?? 0);
    if (isNaN(nextGaz) || nextGaz < 0) {
      toast.error(t('Enter a valid non-negative yardage in Gaz', 'সঠিক গজ সংখ্যা দিন'));
      return;
    }
    setSavingFabricStockId(fabric.id);
    try {
      await adminApi.updateFabric(fabric.id, {
        stockGaz: nextGaz,
        ...(nextGaz === 0 ? { inStock: false } : Number(fabric.stockGaz ?? 0) <= 0 && nextGaz > 0 ? { inStock: true } : {})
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
    couponCodeInputRef.current?.focus();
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
      const payload = {
        code: couponCode.trim().toUpperCase(),
        discount_type: couponType,
        discount_value: valNum,
        min_order_amount: Math.max(0, Number(couponMinOrder) || 0),
        max_discount: couponMaxDiscount.trim() ? Math.max(0, Number(couponMaxDiscount) || 0) : undefined,
        usage_limit: couponUsageLimit.trim() ? Math.max(1, Math.floor(Number(couponUsageLimit) || 1)) : undefined,
        expires_at: couponExpiresAt.trim() ? new Date(`${couponExpiresAt}T23:59:59.000Z`).toISOString() : undefined,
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

  const rmCategories = useMemo(
    () => Array.from(new Set(readyMadeProducts.map((p) => p.category).filter(Boolean))),
    [readyMadeProducts]
  );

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
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-[#DCE0E6]">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-[#0F172A] font-serif-title tracking-tight">
            {t('Product Studio', 'প্রোডাক্ট স্টুডিও')}
          </h1>
          <p className="text-xs text-[#475569] mt-0.5">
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
            className="min-w-[40px] min-h-[40px] flex items-center justify-center border border-[#C5CBD4] bg-[#FCFBF8] hover:bg-[#EFECE6] rounded-xl text-[#334155] hover:text-[#0F172A] cursor-pointer transition-colors"
            title={t('Refresh catalog', 'রিফ্রেশ')}
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          {primaryAction()}
        </div>
      </div>

      {/* Top Segmented Navigation */}
      <div className="flex items-center gap-1 border-b border-[#DCE0E6] overflow-x-auto no-scrollbar">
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
                className={`min-h-[44px] flex items-center gap-2 px-3.5 py-2.5 text-xs font-semibold border-b-2 whitespace-nowrap transition-colors cursor-pointer shrink-0 ${
                  isActive
                    ? 'border-[#1E293B] text-[#0F172A]'
                    : 'border-transparent text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
                {tab.count !== undefined && (
                  <span className="text-[11px] font-mono tabular-nums text-[#64748B]">{tab.count}</span>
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
            className="min-h-[38px] px-3.5 py-1.5 text-xs font-semibold bg-[#FCFBF8] border border-rose-300 rounded-xl text-rose-800 hover:bg-rose-100 cursor-pointer"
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
              <Search className="w-4 h-4 text-[#475569] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t('Search ready-made by name, category, or SKU...', 'নাম, ক্যাটাগরি বা SKU খুঁজুন...')}
                className="w-full min-h-[42px] pl-9 pr-3 py-2 text-xs bg-[#FCFBF8] border border-[#C5CBD4] rounded-xl focus:outline-none focus:border-[#1E293B]"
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
            <select
              aria-label={t('Sort ready-made products', 'সাজান')}
              value={rmSort}
              onChange={(e) => setRmSort(e.target.value as any)}
              className="px-3 py-2 text-xs bg-white border border-cream-300 rounded-lg focus:outline-none focus:border-orange-500"
            >
              <option value="default">{t('Default Order', 'ডিফল্ট ক্রম')}</option>
              <option value="name">{t('Name A–Z', 'নাম ক–হ')}</option>
              <option value="price_asc">{t('Price: Low to High', 'দাম: কম থেকে বেশি')}</option>
              <option value="price_desc">{t('Price: High to Low', 'দাম: বেশি থেকে কম')}</option>
              <option value="stock_asc">{t('Stock: Low to High', 'স্টক: কম থেকে বেশি')}</option>
              <option value="stock_desc">{t('Stock: High to Low', 'স্টক: বেশি থেকে কম')}</option>
            </select>
          </div>

          {selectedRmIds.length > 0 && (canEditRM || canDeleteRM) && (
            <div className="px-4 py-2.5 bg-cream-100 border border-cream-300 rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-purple-950 font-mono tabular-nums">
                {selectedRmIds.length} {t('selected', 'নির্বাচিত')}
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {canEditRM && (
                  <>
                    <button
                      type="button"
                      disabled={bulkBusy}
                      onClick={() => handleBulkRmStatus('published')}
                      className="px-2.5 py-1 bg-white border border-cream-300 hover:border-emerald-600 text-emerald-800 rounded font-semibold cursor-pointer disabled:opacity-50"
                    >
                      {t('Publish', 'পাবলিশ')}
                    </button>
                    <button
                      type="button"
                      disabled={bulkBusy}
                      onClick={() => handleBulkRmStatus('draft')}
                      className="px-2.5 py-1 bg-white border border-cream-300 hover:border-amber-600 text-amber-800 rounded font-semibold cursor-pointer disabled:opacity-50"
                    >
                      {t('Move to Draft', 'ড্রাফট')}
                    </button>
                    <button
                      type="button"
                      disabled={bulkBusy}
                      onClick={() => handleBulkRmStatus('archived')}
                      className="px-2.5 py-1 bg-white border border-cream-300 hover:border-purple-950 text-purple-950 rounded font-semibold cursor-pointer disabled:opacity-50"
                    >
                      {t('Archive', 'আর্কাইভ')}
                    </button>
                  </>
                )}
                {canDeleteRM && (
                  bulkDeleteConfirm ? (
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        disabled={bulkBusy}
                        onClick={handleBulkRmDelete}
                        className="px-2.5 py-1 bg-rose-600 text-white rounded font-semibold cursor-pointer"
                      >
                        {t('Confirm Delete', 'নিশ্চিত মুছুন')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setBulkDeleteConfirm(false)}
                        className="px-2.5 py-1 bg-white border border-cream-300 text-purple-950 rounded cursor-pointer"
                      >
                        {t('Cancel', 'না')}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={bulkBusy}
                      onClick={() => setBulkDeleteConfirm(true)}
                      className="px-2.5 py-1 bg-rose-50 border border-rose-200 hover:bg-rose-100 text-rose-700 rounded font-semibold cursor-pointer"
                    >
                      {t('Delete Selected', 'মুছে ফেলুন')}
                    </button>
                  )
                )}
                <button
                  type="button"
                  onClick={() => { setSelectedRmIds([]); setBulkDeleteConfirm(false); }}
                  className="px-2 py-1 text-purple-950/60 hover:text-purple-950 cursor-pointer"
                >
                  {t('Clear', 'বাতিল')}
                </button>
              </div>
            </div>
          )}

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
                      {(canEditRM || canDeleteRM) && (
                        <th className="py-3 pl-4 pr-1 w-8">
                          <input
                            type="checkbox"
                            checked={filteredRM.length > 0 && filteredRM.every((p) => selectedRmIds.includes(p.id))}
                            onChange={(e) =>
                              setSelectedRmIds(e.target.checked ? filteredRM.map((p) => p.id) : [])
                            }
                            aria-label={t('Select all visible products', 'সব নির্বাচন করুন')}
                            className="rounded border-cream-400 text-purple-950 cursor-pointer"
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
                  <tbody className="divide-y divide-cream-200 text-xs">
                    {filteredRM.map((prod) => {
                      const totalStock = (prod.variants || []).reduce((acc, v) => acc + (Number(v.stock_quantity) || 0), 0);
                      const variantCount = (prod.variants || []).length;
                      const designCount = (prod.customization_groups || []).length;
                      const cover = prod.primary_image || prod.images?.[0]?.image_url || '/images/ready-made/panjabi-front.jpg';

                      return (
                        <tr key={prod.id} className="hover:bg-cream-50/60 transition-colors">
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
                                aria-label={prod.name_en}
                                className="rounded border-cream-400 text-purple-950 cursor-pointer"
                              />
                            </td>
                          )}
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
                                {prod.slug && (
                                  <button
                                    type="button"
                                    onClick={() => navigate(`/ready-made/${prod.slug}`)}
                                    title={t('View on Storefront', 'স্টোরফ্রন্টে দেখুন')}
                                    className="p-1.5 text-purple-950/60 hover:text-purple-950 hover:bg-cream-100 rounded-md cursor-pointer"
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
              value={bespokeCategoryFilter}
              onChange={(e) => setBespokeCategoryFilter(e.target.value)}
              className="px-3 py-2 text-xs bg-white border border-cream-300 rounded-lg"
            >
              <option value="all">{t('All Categories', 'সব ক্যাটাগরি')}</option>
              {bespokeCategories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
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
            <select
              aria-label={t('Sort garments', 'পোশাক সাজান')}
              value={garmentSort}
              onChange={(e) => setGarmentSort(e.target.value as any)}
              className="px-3 py-2 text-xs bg-white border border-cream-300 rounded-lg"
            >
              <option value="default">{t('Default Order', 'ডিফল্ট ক্রম')}</option>
              <option value="name">{t('Name A–Z', 'নাম ক–হ')}</option>
              <option value="price_asc">{t('Price: Low to High', 'দাম: কম থেকে বেশি')}</option>
              <option value="price_desc">{t('Price: High to Low', 'দাম: বেশি থেকে কম')}</option>
              <option value="days_asc">{t('Lead Time: Shortest', 'সময়: কম থেকে বেশি')}</option>
            </select>
          </div>

          {selectedGarmentIds.length > 0 && (canEditCat || canDeleteCat) && (
            <div className="px-4 py-2.5 bg-cream-100 border border-cream-300 rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-purple-950 font-mono tabular-nums">
                {selectedGarmentIds.length} {t('selected', 'নির্বাচিত')}
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {canEditCat && (
                  <>
                    <button
                      type="button"
                      disabled={bulkBusy}
                      onClick={() => handleBulkGarmentVisibility(true)}
                      className="px-2.5 py-1 bg-white border border-cream-300 hover:border-emerald-600 text-emerald-800 rounded font-semibold cursor-pointer disabled:opacity-50"
                    >
                      {t('Activate', 'সক্রিয়')}
                    </button>
                    <button
                      type="button"
                      disabled={bulkBusy}
                      onClick={() => handleBulkGarmentVisibility(false)}
                      className="px-2.5 py-1 bg-white border border-cream-300 hover:border-amber-600 text-amber-800 rounded font-semibold cursor-pointer disabled:opacity-50"
                    >
                      {t('Hide', 'লুকান')}
                    </button>
                  </>
                )}
                {canDeleteCat && (
                  bulkDeleteConfirm ? (
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        disabled={bulkBusy}
                        onClick={handleBulkGarmentDelete}
                        className="px-2.5 py-1 bg-rose-600 text-white rounded font-semibold cursor-pointer"
                      >
                        {t('Confirm Delete', 'নিশ্চিত মুছুন')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setBulkDeleteConfirm(false)}
                        className="px-2.5 py-1 bg-white border border-cream-300 text-purple-950 rounded cursor-pointer"
                      >
                        {t('Cancel', 'না')}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={bulkBusy}
                      onClick={() => setBulkDeleteConfirm(true)}
                      className="px-2.5 py-1 bg-rose-50 border border-rose-200 hover:bg-rose-100 text-rose-700 rounded font-semibold cursor-pointer"
                    >
                      {t('Delete Selected', 'মুছে ফেলুন')}
                    </button>
                  )
                )}
                <button
                  type="button"
                  onClick={() => { setSelectedGarmentIds([]); setBulkDeleteConfirm(false); }}
                  className="px-2 py-1 text-purple-950/60 hover:text-purple-950 cursor-pointer"
                >
                  {t('Clear', 'বাতিল')}
                </button>
              </div>
            </div>
          )}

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
                      {(canEditCat || canDeleteCat) && (
                        <th className="py-3 pl-4 pr-1 w-8">
                          <input
                            type="checkbox"
                            checked={filteredGarments.length > 0 && filteredGarments.every((g) => selectedGarmentIds.includes(g.id))}
                            onChange={(e) =>
                              setSelectedGarmentIds(e.target.checked ? filteredGarments.map((g) => g.id) : [])
                            }
                            aria-label={t('Select all visible garments', 'সব নির্বাচন করুন')}
                            className="rounded border-cream-400 text-purple-950 cursor-pointer"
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
                  <tbody className="divide-y divide-cream-200 text-xs">
                    {filteredGarments.map((g) => {
                      const groupCount = (g.customizationGroups || []).length;
                      const isActive = g.active !== false;
                      return (
                        <tr key={g.id} className="hover:bg-cream-50/60 transition-colors">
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
                                aria-label={g.nameEn}
                                className="rounded border-cream-400 text-purple-950 cursor-pointer"
                              />
                            </td>
                          )}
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
            <select
              aria-label={t('Sort fabrics', 'কাপড় সাজান')}
              value={fabricSort}
              onChange={(e) => setFabricSort(e.target.value as any)}
              className="px-3 py-2 text-xs bg-white border border-cream-300 rounded-lg"
            >
              <option value="default">{t('Default Order', 'ডিফল্ট ক্রম')}</option>
              <option value="name">{t('Name A–Z', 'নাম ক–হ')}</option>
              <option value="price_asc">{t('Price/Gaz: Low to High', 'দাম: কম থেকে বেশি')}</option>
              <option value="price_desc">{t('Price/Gaz: High to Low', 'দাম: বেশি থেকে কম')}</option>
              <option value="stock_asc">{t('Yardage: Low to High', 'মজুত: কম থেকে বেশি')}</option>
              <option value="stock_desc">{t('Yardage: High to Low', 'মজুত: বেশি থেকে কম')}</option>
            </select>
          </div>

          {selectedFabricIds.length > 0 && (canEditCat || canDeleteCat) && (
            <div className="px-4 py-2.5 bg-cream-100 border border-cream-300 rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-purple-950 font-mono tabular-nums">
                {selectedFabricIds.length} {t('selected', 'নির্বাচিত')}
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {canEditCat && (
                  <>
                    <button
                      type="button"
                      disabled={bulkBusy}
                      onClick={() => handleBulkFabricStock(true)}
                      className="px-2.5 py-1 bg-white border border-cream-300 hover:border-emerald-600 text-emerald-800 rounded font-semibold cursor-pointer disabled:opacity-50"
                    >
                      {t('Mark In Stock', 'স্টকে আছে')}
                    </button>
                    <button
                      type="button"
                      disabled={bulkBusy}
                      onClick={() => handleBulkFabricStock(false)}
                      className="px-2.5 py-1 bg-white border border-cream-300 hover:border-amber-600 text-amber-800 rounded font-semibold cursor-pointer disabled:opacity-50"
                    >
                      {t('Mark Out of Stock', 'স্টক শেষ')}
                    </button>
                  </>
                )}
                {canDeleteCat && (
                  bulkDeleteConfirm ? (
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        disabled={bulkBusy}
                        onClick={handleBulkFabricDelete}
                        className="px-2.5 py-1 bg-rose-600 text-white rounded font-semibold cursor-pointer"
                      >
                        {t('Confirm Delete', 'নিশ্চিত মুছুন')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setBulkDeleteConfirm(false)}
                        className="px-2.5 py-1 bg-white border border-cream-300 text-purple-950 rounded cursor-pointer"
                      >
                        {t('Cancel', 'না')}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={bulkBusy}
                      onClick={() => setBulkDeleteConfirm(true)}
                      className="px-2.5 py-1 bg-rose-50 border border-rose-200 hover:bg-rose-100 text-rose-700 rounded font-semibold cursor-pointer"
                    >
                      {t('Delete Selected', 'মুছে ফেলুন')}
                    </button>
                  )
                )}
                <button
                  type="button"
                  onClick={() => { setSelectedFabricIds([]); setBulkDeleteConfirm(false); }}
                  className="px-2 py-1 text-purple-950/60 hover:text-purple-950 cursor-pointer"
                >
                  {t('Clear', 'বাতিল')}
                </button>
              </div>
            </div>
          )}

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
                      {(canEditCat || canDeleteCat) && (
                        <th className="py-3 pl-4 pr-1 w-8">
                          <input
                            type="checkbox"
                            checked={filteredFabrics.length > 0 && filteredFabrics.every((f) => selectedFabricIds.includes(f.id))}
                            onChange={(e) =>
                              setSelectedFabricIds(e.target.checked ? filteredFabrics.map((f) => f.id) : [])
                            }
                            aria-label={t('Select all visible fabrics', 'সব নির্বাচন করুন')}
                            className="rounded border-cream-400 text-purple-950 cursor-pointer"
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
                  <tbody className="divide-y divide-cream-200 text-xs">
                    {filteredFabrics.map((f) => {
                      const isLow = Number(f.stockGaz ?? 0) <= Number(f.lowStockThresholdGaz ?? 15);
                      return (
                        <tr key={f.id} className="hover:bg-cream-50/60 transition-colors">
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
                                aria-label={f.nameEn}
                                className="rounded border-cream-400 text-purple-950 cursor-pointer"
                              />
                            </td>
                          )}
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
        <div className="space-y-5">
          {/* Stock KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white border border-cream-300 rounded-xl px-4 py-3">
              <div className="text-[11px] font-semibold text-purple-950/60 uppercase tracking-wider">
                {t('Total Ready-Made SKUs', 'মোট রেডিমেড SKU')}
              </div>
              <div className="text-xl font-bold font-mono tabular-nums text-purple-950 mt-0.5">
                {inventoryStats.totalSkus}
              </div>
            </div>
            <div className="bg-white border border-cream-300 rounded-xl px-4 py-3">
              <div className="text-[11px] font-semibold text-amber-800 uppercase tracking-wider">
                {t('Low Stock Alerts', 'কম স্টক সতর্কতা')}
              </div>
              <div className="text-xl font-bold font-mono tabular-nums text-amber-700 mt-0.5">
                {inventoryStats.lowStock}
              </div>
            </div>
            <div className="bg-white border border-cream-300 rounded-xl px-4 py-3">
              <div className="text-[11px] font-semibold text-rose-800 uppercase tracking-wider">
                {t('Out of Stock SKUs', 'স্টক শেষ SKU')}
              </div>
              <div className="text-xl font-bold font-mono tabular-nums text-rose-700 mt-0.5">
                {inventoryStats.outOfStock}
              </div>
            </div>
            <div className="bg-white border border-cream-300 rounded-xl px-4 py-3">
              <div className="text-[11px] font-semibold text-purple-950/60 uppercase tracking-wider">
                {t('Reserved Units', 'সংরক্ষিত ইউনিট')}
              </div>
              <div className="text-xl font-bold font-mono tabular-nums text-purple-950 mt-0.5">
                {inventoryStats.reservedUnits}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
            {/* Inventory Ledger & Quick Adjust */}
            <div className="lg:col-span-2 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                {canViewCat && (
                  <div className="inline-flex items-center gap-1 p-1 bg-cream-200/70 rounded-lg border border-cream-300">
                    <button
                      type="button"
                      onClick={() => setInventoryView('ready-made')}
                      className={`px-3 py-1 rounded text-xs font-semibold cursor-pointer transition-colors ${
                        inventoryView === 'ready-made'
                          ? 'bg-white text-purple-950 shadow-xs'
                          : 'text-purple-950/65 hover:text-purple-950'
                      }`}
                    >
                      {t('Ready-Made SKUs', 'রেডিমেড SKU')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setInventoryView('fabrics')}
                      className={`px-3 py-1 rounded text-xs font-semibold cursor-pointer transition-colors ${
                        inventoryView === 'fabrics'
                          ? 'bg-white text-purple-950 shadow-xs'
                          : 'text-purple-950/65 hover:text-purple-950'
                      }`}
                    >
                      {t('Fabric Yardage Stock', 'কাপড়ের গজ স্টক')}
                    </button>
                  </div>
                )}
                <div className="relative flex-1 min-w-[190px]">
                  <Search className="w-4 h-4 text-purple-950/40 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={
                      inventoryView === 'ready-made'
                        ? t('Filter SKU, product, size, color...', 'SKU, প্রোডাক্ট, সাইজ খুঁজুন...')
                        : t('Filter fabric SKU, name, color...', 'কাপড়ের SKU, নাম, রঙ খুঁজুন...')
                    }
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

              {inventoryView === 'ready-made' ? (
                <div className="bg-white border border-cream-300 rounded-xl overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-cream-300 bg-cream-50/70 text-[11px] font-bold uppercase tracking-wider text-purple-950/60">
                          <th className="py-2.5 px-4">{t('SKU / Variant', 'SKU / ভ্যারিয়েন্ট')}</th>
                          <th className="py-2.5 px-3">{t('Product', 'প্রোডাক্ট')}</th>
                          <th className="py-2.5 px-3">{t('Stock / Res.', 'স্টক / রিজার্ভ')}</th>
                          <th className="py-2.5 px-4 text-right">{t('Adjust', 'আপডেট')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-cream-200 text-xs">
                        {paginatedInventory.map((item) => {
                          const draftVal = stockDrafts[item.id] ?? String(item.stock_quantity);
                          const isDirty = stockDrafts[item.id] !== undefined && Number(stockDrafts[item.id]) !== item.stock_quantity;
                          const reserved = Number(item.reserved_quantity) || 0;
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
                                  {item.stock_quantity}
                                </span>
                                {reserved > 0 && (
                                  <span className="text-[11px] text-purple-950/55 ml-1.5">
                                    ({reserved} res)
                                  </span>
                                )}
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
                  {filteredInventory.length > INVENTORY_PAGE_SIZE && (
                    <div className="px-4 py-2.5 border-t border-cream-200 bg-cream-50/50 flex items-center justify-between text-xs text-purple-950/70">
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
                          className="p-1.5 bg-white border border-cream-300 rounded disabled:opacity-40 cursor-pointer"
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
                          className="p-1.5 bg-white border border-cream-300 rounded disabled:opacity-40 cursor-pointer"
                          aria-label={t('Next page', 'পরবর্তী')}
                        >
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="bg-white border border-cream-300 rounded-xl overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-cream-300 bg-cream-50/70 text-[11px] font-bold uppercase tracking-wider text-purple-950/60">
                          <th className="py-2.5 px-4">{t('Fabric / SKU', 'কাপড় / SKU')}</th>
                          <th className="py-2.5 px-3">{t('Alert Limit', 'সতর্ক সীমা')}</th>
                          <th className="py-2.5 px-3">{t('Current (Gaz)', 'বর্তমান (গজ)')}</th>
                          <th className="py-2.5 px-4 text-right">{t('Restock Gaz', 'গজ আপডেট')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-cream-200 text-xs">
                        {filteredFabricInventory.map((fab) => {
                          const currentGaz = Number(fab.stockGaz ?? 0);
                          const threshold = Number(fab.lowStockThresholdGaz ?? 15);
                          const draftVal = fabricStockDrafts[fab.id] ?? String(currentGaz);
                          const isDirty = fabricStockDrafts[fab.id] !== undefined && Number(fabricStockDrafts[fab.id]) !== currentGaz;
                          return (
                            <tr key={fab.id} className="hover:bg-cream-50/50">
                              <td className="py-2.5 px-4">
                                <div className="font-semibold text-purple-950 truncate max-w-[220px]">{fab.nameEn}</div>
                                <div className="text-[11px] font-mono text-purple-950/60 flex items-center gap-1.5">
                                  <span
                                    className="w-2.5 h-2.5 rounded-full border border-black/20 inline-block"
                                    style={{ backgroundColor: fab.colorHex || '#E2E8F0' }}
                                  />
                                  {fab.sku} · {fab.colorName}
                                </div>
                              </td>
                              <td className="py-2.5 px-3 font-mono tabular-nums text-purple-950/65">
                                {threshold} gaz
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
                                  {currentGaz} gaz
                                </span>
                              </td>
                              <td className="py-2.5 px-4 text-right whitespace-nowrap">
                                {canEditCat && (
                                  <div className="inline-flex items-center gap-1.5">
                                    <input
                                      type="number"
                                      min={0}
                                      step="0.5"
                                      value={draftVal}
                                      onChange={(e) => setFabricStockDrafts((prev) => ({ ...prev, [fab.id]: e.target.value }))}
                                      className="w-20 px-2 py-1 text-xs font-mono tabular-nums border border-cream-300 rounded text-right"
                                    />
                                    <button
                                      type="button"
                                      disabled={!isDirty || savingFabricStockId === fab.id}
                                      onClick={() => handleAdjustFabricYardage(fab)}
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
                        {filteredFabricInventory.length === 0 && (
                          <tr>
                            <td colSpan={4} className="py-8 text-center text-xs text-purple-950/60">
                              {t('No matching fabric yardage records', 'কোনো কাপড় পাওয়া যায়নি')}
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Recent Stock Ledger */}
              {inventoryTxns.length > 0 && (
                <div className="bg-white border border-cream-300 rounded-xl p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-purple-950/65">
                      {t('Recent Stock Ledger', 'সাম্প্রতিক স্টক পরিবর্তন')} ({inventoryTxns.length})
                    </h3>
                    {inventoryTxns.length > 8 && (
                      <button
                        type="button"
                        onClick={() => setShowAllLedger((prev) => !prev)}
                        className="text-[11px] font-semibold text-orange-700 hover:underline cursor-pointer"
                      >
                        {showAllLedger ? t('Show Recent 8', 'সাম্প্রতিক ৮টি দেখান') : t('Show All Entries', 'সবগুলো দেখান')}
                      </button>
                    )}
                  </div>
                  <div className="divide-y divide-cream-200 max-h-96 overflow-y-auto">
                    {(showAllLedger ? inventoryTxns : inventoryTxns.slice(0, 8)).map((tx) => (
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
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Tag className="w-4 h-4 text-orange-600" />
                    <h3 className="text-xs font-bold uppercase tracking-wider text-purple-950">
                      {editingCouponId ? t('Edit Coupon', 'কুপন এডিট') : t('Promo Coupons', 'প্রোমো কুপন')}
                    </h3>
                  </div>
                  {editingCouponId && (
                    <button
                      type="button"
                      onClick={resetCouponForm}
                      className="text-[11px] font-semibold text-purple-950/60 hover:text-purple-950 cursor-pointer"
                    >
                      {t('Cancel', 'বাতিল')}
                    </button>
                  )}
                </div>

                {(editingCouponId ? canEditRM : canCreateRM) && (
                  <form onSubmit={handleSaveCoupon} className="space-y-2.5 pb-3 border-b border-cream-200 text-xs">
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
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] text-purple-950/60 mb-0.5">{t('Min Order (৳)', 'সর্বনিম্ন অর্ডার')}</label>
                        <input
                          type="number"
                          min={0}
                          value={couponMinOrder}
                          onChange={(e) => setCouponMinOrder(e.target.value)}
                          className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums border border-cream-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-purple-950/60 mb-0.5">{t('Max Cap (৳)', 'সর্বোচ্চ ছাড়')}</label>
                        <input
                          type="number"
                          min={0}
                          value={couponMaxDiscount}
                          onChange={(e) => setCouponMaxDiscount(e.target.value)}
                          placeholder={t('Optional', 'ঐচ্ছিক')}
                          className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums border border-cream-300 rounded-lg"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] text-purple-950/60 mb-0.5">{t('Usage Limit', 'ব্যবহারের সীমা')}</label>
                        <input
                          type="number"
                          min={1}
                          value={couponUsageLimit}
                          onChange={(e) => setCouponUsageLimit(e.target.value)}
                          placeholder={t('Unlimited', 'অসীম')}
                          className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums border border-cream-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-purple-950/60 mb-0.5">{t('Expires On', 'মেয়াদ শেষ')}</label>
                        <input
                          type="date"
                          value={couponExpiresAt}
                          onChange={(e) => setCouponExpiresAt(e.target.value)}
                          className="w-full px-2 py-1.5 text-xs font-mono border border-cream-300 rounded-lg"
                        />
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <label className="inline-flex items-center gap-1.5 text-xs font-medium text-purple-950 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={couponActive}
                          onChange={(e) => setCouponActive(e.target.checked)}
                          className="rounded border-cream-300 text-purple-950"
                        />
                        {t('Active', 'সক্রিয়')}
                      </label>
                      <button
                        type="submit"
                        disabled={savingCoupon}
                        className="px-3.5 py-1.5 text-xs font-bold bg-orange-600 hover:bg-orange-700 text-white rounded-lg disabled:opacity-50 cursor-pointer"
                      >
                        {editingCouponId ? t('Update', 'আপডেট') : t('Save', 'সংরক্ষণ')}
                      </button>
                    </div>
                  </form>
                )}

                <div className="divide-y divide-cream-200">
                  {coupons.map((cpn) => {
                    const isExpired = Boolean(cpn.expires_at && new Date(cpn.expires_at).getTime() < Date.now());
                    const usedCount = Number(cpn.used_count) || 0;
                    const limit = cpn.usage_limit ? Number(cpn.usage_limit) : null;
                    return (
                      <div key={cpn.id} className="py-2.5 space-y-1.5 text-xs">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-mono font-bold text-purple-950">{cpn.code}</span>
                              <button
                                type="button"
                                disabled={!canEditRM}
                                onClick={() => handleToggleCouponActive(cpn)}
                                className={`text-[11px] font-semibold cursor-pointer disabled:cursor-default ${
                                  isExpired
                                    ? 'text-rose-700'
                                    : cpn.active
                                    ? 'text-emerald-700'
                                    : 'text-purple-950/45'
                                }`}
                              >
                                ● {isExpired ? t('Expired', 'মেয়াদোত্তীর্ণ') : cpn.active ? t('Active', 'সক্রিয়') : t('Inactive', 'নিষ্ক্রিয়')}
                              </button>
                            </div>
                            <div className="text-[11px] text-purple-950/65 font-mono tabular-nums mt-0.5">
                              {cpn.discount_type === 'percentage' ? `${cpn.discount_value}% off` : `৳${cpn.discount_value} off`} · Min ৳{cpn.min_order_amount}
                              {cpn.max_discount ? ` · Max ৳${cpn.max_discount}` : ''}
                            </div>
                            <div className="text-[10px] text-purple-950/55 font-mono tabular-nums mt-0.5">
                              {limit ? `${usedCount}/${limit} used` : `${usedCount} used`}
                              {cpn.expires_at ? ` · Exp ${String(cpn.expires_at).slice(0, 10)}` : ''}
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            {canEditRM && (
                              <button
                                type="button"
                                onClick={() => startEditCoupon(cpn)}
                                title={t('Edit coupon', 'কুপন এডিট')}
                                className="p-1 text-purple-950/60 hover:text-purple-950 hover:bg-cream-100 rounded cursor-pointer"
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
                                    className="px-2 py-0.5 bg-rose-600 text-white rounded text-[10px] font-semibold cursor-pointer"
                                  >
                                    {t('Yes', 'হ্যাঁ')}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteCouponId(null)}
                                    className="px-2 py-0.5 bg-white border border-cream-300 text-purple-950 rounded text-[10px] cursor-pointer"
                                  >
                                    {t('No', 'না')}
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteCouponId(cpn.id)}
                                  title={t('Delete coupon', 'কুপন মুছুন')}
                                  className="p-1 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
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
                    <p className="py-4 text-center text-xs text-purple-950/60">
                      {t('No promo coupons yet', 'এখনো কোনো কুপন নেই')}
                    </p>
                  )}
                </div>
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
