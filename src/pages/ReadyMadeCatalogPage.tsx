import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { consumeModalPopstate } from '../utils/modalStack';
import {
  Search,
  ArrowUpDown,
  X,
  Sparkles,
  ShoppingBag,
  Filter,
  AlertTriangle,
  RefreshCw,
  Scissors,
  Shirt,
  Check,
  SlidersHorizontal,
  Tag,
  Briefcase,
} from 'lucide-react';
import { ProductDepartment, ReadyMadeProduct, ReadyMadeCategory } from '../types/readyMade';
import { ProductCard } from '../components/readymade/ProductCard';
import { ActiveFilterBar, ActiveFilterPill } from '../components/common/ActiveFilterBar';
import {
  buildDynamicPriceBrackets,
  countFacetValues,
  crossFilterItems,
  matchesPriceBrackets,
  parseCsvParam,
  toggleArrayValue,
} from '../utils/facetedFilter';
import { useTailor } from '../context/TailorContext';
import { useRouter } from '../context/RouterContext';
import { resolveFontFamilyCss } from '../utils/surfaceStyles';
import { tr } from '../i18n/translations';
import { fetchWithTimeout, getFriendlyNetworkErrorMessage } from '../services/api';

type ReadyMadeGender = 'all' | 'men' | 'women' | 'kids';

interface DepartmentCacheEntry {
  categories: ReadyMadeCategory[];
  products: ReadyMadeProduct[];
  timestamp: number;
}

const READY_MADE_CACHE_TTL_MS = 30_000;
const readyMadeCatalogCacheByDept: Partial<Record<ProductDepartment, DepartmentCacheEntry>> = {};
const readyMadeInFlightByDept: Partial<Record<ProductDepartment, Promise<[any, any]>>> = {};

const MEN_CATEGORY_SLUGS = new Set([
  'panjabi-kurta',
  'panjabi',
  'formal-shirt',
  'casual-shirt',
  'formal-trousers',
  'pajama',
  'waistcoat',
]);

const WOMEN_CATEGORY_SLUGS = new Set([
  'three-piece',
  'kurti',
  'saree-blouse',
  'saree',
  'hijab-dupatta',
  'burkha',
  'abaya',
]);

const KIDS_CATEGORY_SLUGS = new Set(['kids-wear', 'kids']);

function getCategoryGender(slug?: string, name?: string): Exclude<ReadyMadeGender, 'all'> | 'other' {
  const s = (slug || '').toLowerCase().trim();
  const n = (name || '').toLowerCase().trim();
  if (KIDS_CATEGORY_SLUGS.has(s) || s.includes('kid') || n.includes('kid')) return 'kids';
  if (
    WOMEN_CATEGORY_SLUGS.has(s) ||
    s.includes('women') ||
    s.includes('saree') ||
    s.includes('blouse') ||
    s.includes('kurti') ||
    s.includes('three-piece') ||
    s.includes('hijab') ||
    s.includes('dupatta') ||
    s.includes('abaya') ||
    s.includes('burkha') ||
    n.includes('women') ||
    n.includes('saree') ||
    n.includes('kurti') ||
    n.includes('hijab')
  ) {
    return 'women';
  }
  if (
    MEN_CATEGORY_SLUGS.has(s) ||
    s.includes('men') ||
    s.includes('panjabi') ||
    s.includes('shirt') ||
    s.includes('trouser') ||
    s.includes('pant') ||
    s.includes('pajama') ||
    s.includes('waistcoat') ||
    n.includes('panjabi') ||
    n.includes('shirt') ||
    n.includes('trouser') ||
    n.includes('pajama') ||
    n.includes('waistcoat')
  ) {
    return 'men';
  }
  return 'other';
}

function doesVariantSizeMatch(variantSize: string, selectedSize: string): boolean {
  const v = (variantSize || '').toLowerCase().trim();
  const target = (selectedSize || '').toLowerCase().trim();
  if (!v || !target) return false;
  if (v === target) return true;

  if (target === 'free / standard') {
    return v.includes('standard') || v.includes('free');
  }
  if (target === 'kids') {
    return v.includes('yr') || v.includes('kid');
  }

  // Numeric size (e.g., "32", "38", "40") matches exact token or range like "38-40" / "39-40"
  if (/^\d+$/.test(target)) {
    const targetNum = parseInt(target, 10);
    if (v.includes('yr')) return false;
    const exactNumRegex = new RegExp(`(^|[^\\d])${target}([^\\d]|$)`);
    if (exactNumRegex.test(v)) return true;
    const rangeMatch = v.match(/(\d+)\s*-\s*(\d+)/);
    if (rangeMatch) {
      const start = parseInt(rangeMatch[1], 10);
      const end = parseInt(rangeMatch[2], 10);
      if (targetNum >= start && targetNum <= end) return true;
    }
    return false;
  }

  // Letter size (S, M, L, XL, XXL) matches whole token so "S" doesn't match "Standard" and "L" doesn't match "XL"
  const escaped = target.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const tokenRegex = new RegExp(`(^|[\\s(/-])${escaped}($|[\\s)/-])`, 'i');
  return tokenRegex.test(v);
}

function productHasSize(product: ReadyMadeProduct, sizeOption: string): boolean {
  const hasVariantList = Array.isArray(product.variants) && product.variants.length > 0;
  return hasVariantList
    ? product.variants!.some(
        (v) =>
          doesVariantSizeMatch(v.size, sizeOption) &&
          v.stock_quantity - (v.reserved_quantity || 0) > 0
      )
    : Boolean(product.available_sizes?.some((s) => doesVariantSizeMatch(s, sizeOption)));
}

function getProductColors(product: ReadyMadeProduct): Array<{ key: string; name: string; hex: string }> {
  const result = new Map<string, { key: string; name: string; hex: string }>();
  if (Array.isArray(product.available_colors)) {
    product.available_colors.forEach((c) => {
      if (!c?.name && !c?.hex) return;
      const key = (c.name || c.hex).trim().toLowerCase();
      if (!result.has(key)) {
        result.set(key, {
          key,
          name: c.name || c.hex,
          hex: c.hex || '#4B5565',
        });
      }
    });
  }
  if (result.size === 0 && Array.isArray(product.variants)) {
    product.variants.forEach((v) => {
      if (!v.color) return;
      const key = v.color.trim().toLowerCase();
      if (!result.has(key)) {
        result.set(key, {
          key,
          name: v.color,
          hex: v.color_code || '#4B5565',
        });
      }
    });
  }
  return Array.from(result.values());
}

function isProductOnSale(product: ReadyMadeProduct): boolean {
  return product.sale_price != null && product.sale_price > 0 && product.sale_price < product.base_price;
}

const CANDIDATE_SIZES = ['32', '34', '36', '38', '40', '42', '44', 'S', 'M', 'L', 'XL', 'XXL', 'Free / Standard', 'Kids'];

export interface ReadyMadeCatalogPageProps {
  department?: ProductDepartment;
}

export const ReadyMadeCatalogPage: React.FC<ReadyMadeCatalogPageProps> = ({
  department = 'ready_made',
}) => {
  const { t, lang, homepageConfig } = useTailor();
  const { navigate, replaceUrl } = useRouter();
  const isAccessories = department === 'accessories';
  const basePath = isAccessories ? '/accessories' : '/ready-made';

  const headingFontStyle = {
    fontFamily: resolveFontFamilyCss(homepageConfig.pageTheme.headingFont, lang),
  };
  const headingColor = homepageConfig.pageTheme.primaryTextColor || '#0F172A';
  const dividerBorderColor = homepageConfig.pageTheme.borderColor || '#DCE0E6';

  // Data states
  const [products, setProducts] = useState<ReadyMadeProduct[]>([]);
  const [categories, setCategories] = useState<ReadyMadeCategory[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Parse initial state from URL query parameters
  const getUrlParams = useCallback(() => {
    if (typeof window === 'undefined') return new URLSearchParams();
    return new URLSearchParams(window.location.search);
  }, []);

  const initialParams = getUrlParams();
  const initialGenderParam = (initialParams.get('gender') || 'all').toLowerCase();
  const [selectedGender, setSelectedGender] = useState<ReadyMadeGender>(
    !isAccessories &&
      (initialGenderParam === 'men' || initialGenderParam === 'women' || initialGenderParam === 'kids')
      ? initialGenderParam
      : 'all'
  );
  const [selectedCategories, setSelectedCategories] = useState<string[]>(() =>
    parseCsvParam(initialParams, ['category', 'categories'], true)
  );
  const [selectedColors, setSelectedColors] = useState<string[]>(() =>
    parseCsvParam(initialParams, ['colors', 'color'], true)
  );
  const [selectedPriceBrackets, setSelectedPriceBrackets] = useState<string[]>(() =>
    parseCsvParam(initialParams, ['prices', 'price'])
  );
  const [searchQuery, setSearchQuery] = useState<string>(
    initialParams.get('q') || initialParams.get('search') || ''
  );
  const [selectedSize, setSelectedSize] = useState<string>(initialParams.get('size') || '');
  const [onlyInStock, setOnlyInStock] = useState<boolean>(
    initialParams.get('in_stock') === 'true' ||
      initialParams.get('in_stock') === '1' ||
      initialParams.get('inStock') === 'true'
  );
  const [onlyOnSale, setOnlyOnSale] = useState<boolean>(
    initialParams.get('on_sale') === 'true' || initialParams.get('on_sale') === '1'
  );
  const [sortBy, setSortBy] = useState<string>(initialParams.get('sort') || 'featured');
  const [isFilterPanelOpen, setIsFilterPanelOpen] = useState<boolean>(false);

  // Sync state when browser back/forward buttons are clicked
  useEffect(() => {
    const handlePopState = (event: PopStateEvent) => {
      if (consumeModalPopstate(event)) return;
      if (window.location.pathname !== basePath) return;
      const params = new URLSearchParams(window.location.search);
      const g = (params.get('gender') || 'all').toLowerCase();
      setSelectedGender(!isAccessories && (g === 'men' || g === 'women' || g === 'kids') ? g : 'all');
      setSelectedCategories(parseCsvParam(params, ['category', 'categories'], true));
      setSelectedColors(parseCsvParam(params, ['colors', 'color'], true));
      setSelectedPriceBrackets(parseCsvParam(params, ['prices', 'price']));
      setSearchQuery(params.get('q') || params.get('search') || '');
      setSelectedSize(params.get('size') || '');
      setOnlyInStock(
        params.get('in_stock') === 'true' ||
          params.get('in_stock') === '1' ||
          params.get('inStock') === 'true'
      );
      setOnlyOnSale(params.get('on_sale') === 'true' || params.get('on_sale') === '1');
      setSortBy(params.get('sort') || 'featured');
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [basePath, isAccessories]);

  // Short-lived in-memory cache partitioned per department
  const loadCatalogData = useCallback(async (force = false) => {
    const now = Date.now();
    const cached = readyMadeCatalogCacheByDept[department];
    if (
      !force &&
      cached &&
      now - cached.timestamp < READY_MADE_CACHE_TTL_MS
    ) {
      setCategories(cached.categories);
      setProducts(cached.products);
      setLoading(false);
      return;
    }

    if (cached && cached.products.length > 0) {
      setCategories(cached.categories);
      setProducts(cached.products);
      setLoading(false);
    } else {
      setLoading(true);
    }
    setError(null);
    try {
      if (!readyMadeInFlightByDept[department]) {
        const deptParam = encodeURIComponent(department);
        readyMadeInFlightByDept[department] = Promise.all([
          fetchWithTimeout(`/api/ready-made/categories?department=${deptParam}`, { timeoutMs: 15000 }).then(async (r) => {
            if (!r.ok) throw new Error(getFriendlyNetworkErrorMessage(r.status));
            return r.json();
          }),
          fetchWithTimeout(`/api/ready-made/products?department=${deptParam}`, { timeoutMs: 15000 }).then(async (r) => {
            if (!r.ok) throw new Error(getFriendlyNetworkErrorMessage(r.status));
            return r.json();
          }),
        ]).finally(() => {
          delete readyMadeInFlightByDept[department];
        });
      }

      const [catData, prodData] = await readyMadeInFlightByDept[department]!;

      if (!catData.success || !Array.isArray(catData.data)) {
        throw new Error(getFriendlyNetworkErrorMessage(503));
      }
      if (!prodData.success || !Array.isArray(prodData.data)) {
        throw new Error(getFriendlyNetworkErrorMessage(503));
      }

      readyMadeCatalogCacheByDept[department] = {
        categories: catData.data,
        products: prodData.data,
        timestamp: Date.now(),
      };
      setCategories(catData.data);
      setProducts(prodData.data);
    } catch (err: any) {
      if (!readyMadeCatalogCacheByDept[department]) {
        setError(err?.message || getFriendlyNetworkErrorMessage(0));
      }
    } finally {
      setLoading(false);
    }
  }, [department]);

  useEffect(() => {
    loadCatalogData();
  }, [loadCatalogData]);

  // Debounced URL synchronization for filters
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || window.location.pathname !== basePath) return;
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }

    debounceTimerRef.current = setTimeout(() => {
      const params = new URLSearchParams();

      if (!isAccessories && selectedGender && selectedGender !== 'all') params.set('gender', selectedGender);
      if (selectedCategories.length > 0) params.set('category', selectedCategories.join(','));
      if (selectedColors.length > 0) params.set('colors', selectedColors.join(','));
      if (selectedPriceBrackets.length > 0) params.set('prices', selectedPriceBrackets.join(','));
      if (searchQuery.trim()) params.set('q', searchQuery.trim());
      if (selectedSize) params.set('size', selectedSize);
      if (onlyInStock) params.set('in_stock', 'true');
      if (onlyOnSale) params.set('on_sale', 'true');
      if (sortBy && sortBy !== 'featured') params.set('sort', sortBy);

      const newQuery = params.toString();
      const targetUrl = newQuery ? `${basePath}?${newQuery}` : basePath;
      const currentFullUrl = `${window.location.pathname}${window.location.search}`;

      if (targetUrl !== currentFullUrl) {
        replaceUrl(targetUrl);
      }
    }, 250);

    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, [
    basePath,
    isAccessories,
    selectedGender,
    selectedCategories,
    selectedColors,
    selectedPriceBrackets,
    searchQuery,
    selectedSize,
    onlyInStock,
    onlyOnSale,
    sortBy,
    replaceUrl,
  ]);

  // Gender counts for primary tabs
  const genderCounts = useMemo(() => {
    let men = 0;
    let women = 0;
    let kids = 0;
    products.forEach((p) => {
      const g = getCategoryGender(p.category_slug, p.category);
      if (g === 'men') men++;
      else if (g === 'women') women++;
      else if (g === 'kids') kids++;
    });
    return { all: products.length, men, women, kids };
  }, [products]);

  // Auto-reset gender tab if selected tab has 0 products once loaded
  useEffect(() => {
    if (!loading && products.length > 0 && selectedGender !== 'all' && genderCounts[selectedGender] === 0) {
      setSelectedGender('all');
    }
  }, [loading, products.length, selectedGender, genderCounts]);

  const categoryBnBySlug = useMemo(() => {
    const map = new Map<string, string>();
    categories.forEach((c) => {
      if (c.slug && c.name_bn) map.set(c.slug.toLowerCase(), c.name_bn);
    });
    return map;
  }, [categories]);

  const productMatchesCategories = useCallback((product: ReadyMadeProduct, cats: string[]) => {
    if (cats.length === 0) return true;
    const pCatSlug = (product.category_slug || '').toLowerCase();
    const pCatName = (product.category || '').toLowerCase();
    return cats.some(
      (cat) =>
        pCatSlug === cat ||
        pCatName === cat ||
        (cat === 'panjabi' && pCatSlug.includes('panjabi')) ||
        (cat === 'shirt' && pCatSlug.includes('shirt'))
    );
  }, []);

  // Dynamic Price Range Brackets from effective selling prices
  const priceBrackets = useMemo(
    () => buildDynamicPriceBrackets(products.map((p) => p.sale_price ?? p.base_price)),
    [products]
  );

  // Unified Facet Predicates for Cross-Filtering
  const facetPredicates = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return {
      gender: (product: ReadyMadeProduct) =>
        selectedGender === 'all' ||
        getCategoryGender(product.category_slug, product.category) === selectedGender,
      category: (product: ReadyMadeProduct) =>
        productMatchesCategories(product, selectedCategories),
      search: (product: ReadyMadeProduct) => {
        if (!q) return true;
        const matchNameEn = (product.name_en || '').toLowerCase().includes(q);
        const matchNameBn = (product.name_bn || '').toLowerCase().includes(q);
        const matchCat = (product.category || '').toLowerCase().includes(q);
        const matchFabric = (product.fabric_description || '').toLowerCase().includes(q);
        const matchDescEn = (product.description_en || '').toLowerCase().includes(q);
        const matchDescBn = (product.description_bn || '').toLowerCase().includes(q);
        const matchSku = product.variants?.some((v) => (v.sku || '').toLowerCase().includes(q));
        const matchColor = getProductColors(product).some((c) => c.name.toLowerCase().includes(q));
        return (
          matchNameEn ||
          matchNameBn ||
          matchCat ||
          matchFabric ||
          matchDescEn ||
          matchDescBn ||
          Boolean(matchSku) ||
          matchColor
        );
      },
      size: (product: ReadyMadeProduct) => !selectedSize || productHasSize(product, selectedSize),
      color: (product: ReadyMadeProduct) =>
        selectedColors.length === 0 ||
        getProductColors(product).some((c) => selectedColors.includes(c.key)),
      price: (product: ReadyMadeProduct) =>
        matchesPriceBrackets(
          product.sale_price ?? product.base_price,
          selectedPriceBrackets,
          priceBrackets
        ),
      inStock: (product: ReadyMadeProduct) => !onlyInStock || (product.total_stock ?? 0) > 0,
      onSale: (product: ReadyMadeProduct) => !onlyOnSale || isProductOnSale(product),
    };
  }, [
    selectedGender,
    selectedCategories,
    productMatchesCategories,
    searchQuery,
    selectedSize,
    selectedColors,
    selectedPriceBrackets,
    priceBrackets,
    onlyInStock,
    onlyOnSale,
  ]);

  // Categories visible in chip bar with live cross-filtered counts
  const visibleCategoryFacets = useMemo(() => {
    const scope = crossFilterItems(products, facetPredicates, 'category');
    const filteredCats =
      selectedGender === 'all'
        ? categories
        : categories.filter((cat) => getCategoryGender(cat.slug, cat.name_en) === selectedGender);

    return filteredCats.map((cat) => {
      const slug = cat.slug.toLowerCase();
      const liveCount = scope.filter((p) => productMatchesCategories(p, [slug])).length;
      return { ...cat, liveCount };
    });
  }, [categories, selectedGender, products, facetPredicates, productMatchesCategories]);

  // Dynamic size chips with live cross-filtered counts
  const visibleSizeFacets = useMemo(() => {
    const scope = crossFilterItems(products, facetPredicates, 'size');
    const candidates = isAccessories
      ? Array.from(
          new Set(
            products.flatMap((p) =>
              Array.isArray(p.variants) && p.variants.length > 0
                ? p.variants.map((v) => v.size).filter(Boolean)
                : p.available_sizes || []
            )
          )
        )
      : CANDIDATE_SIZES;

    const matching = candidates
      .map((sizeOption) => ({
        size: sizeOption,
        count: scope.filter((p) => productHasSize(p, sizeOption)).length,
      }))
      .filter((entry) => entry.count > 0 || entry.size === selectedSize);

    return matching;
  }, [products, facetPredicates, selectedSize, isAccessories]);

  // Dynamic Color Swatch facets with live cross-filtered counts
  const colorFacets = useMemo(() => {
    const scope = crossFilterItems(products, facetPredicates, 'color');
    const counts = countFacetValues(scope, (p) => getProductColors(p).map((c) => c.key));
    const seen = new Map<string, { name: string; hex: string }>();

    products.forEach((p) => {
      getProductColors(p).forEach((c) => {
        if (!seen.has(c.key)) {
          seen.set(c.key, { name: c.name, hex: c.hex });
        }
      });
    });

    return Array.from(seen.entries())
      .map(([key, meta]) => ({
        key,
        name: meta.name,
        hex: meta.hex,
        count: counts.get(key) || 0,
      }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  }, [products, facetPredicates]);

  // Dynamic Price Bracket facets with live cross-filtered counts
  const priceBracketFacets = useMemo(() => {
    const scope = crossFilterItems(products, facetPredicates, 'price');
    return priceBrackets.map((br) => ({
      ...br,
      count: scope.filter((p) =>
        matchesPriceBrackets(p.sale_price ?? p.base_price, [br.id], priceBrackets)
      ).length,
    }));
  }, [products, facetPredicates, priceBrackets]);

  // On Sale cross-filtered count
  const onSaleCount = useMemo(() => {
    const scope = crossFilterItems(products, facetPredicates, 'onSale');
    return scope.filter((p) => isProductOnSale(p)).length;
  }, [products, facetPredicates]);

  const hasVerifiedRatings = useMemo(
    () => products.some((p) => p.review_count > 0 && p.rating > 0),
    [products]
  );

  // Final Filtered & Sorted products
  const filteredProducts = useMemo(() => {
    return crossFilterItems(products, facetPredicates).sort((a, b) => {
      if (sortBy === 'price_asc') {
        return (a.sale_price ?? a.base_price) - (b.sale_price ?? b.base_price);
      }
      if (sortBy === 'price_desc') {
        return (b.sale_price ?? b.base_price) - (a.sale_price ?? a.base_price);
      }
      if (sortBy === 'rating') {
        return (b.review_count > 0 ? b.rating : 0) - (a.review_count > 0 ? a.rating : 0);
      }
      if (sortBy === 'newest') {
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      }
      return (b.featured ? 1 : 0) - (a.featured ? 1 : 0);
    });
  }, [products, facetPredicates, sortBy]);

  const handleSelectGender = (gender: ReadyMadeGender) => {
    setSelectedGender(gender);
    setSelectedCategories([]);
    setSelectedSize('');
  };

  const handleToggleCategory = (slug: string) => {
    const normalized = slug.toLowerCase();
    if (normalized === 'all') {
      setSelectedCategories([]);
      setSelectedSize('');
      return;
    }
    setSelectedCategories((prev) => toggleArrayValue(prev, normalized));
    setSelectedSize('');
  };

  const clearAllFilters = () => {
    setSelectedGender('all');
    setSelectedCategories([]);
    setSelectedColors([]);
    setSelectedPriceBrackets([]);
    setSearchQuery('');
    setSelectedSize('');
    setOnlyInStock(false);
    setOnlyOnSale(false);
    setSortBy('featured');
    replaceUrl(basePath);
  };

  const drawerActiveCount =
    (selectedSize ? 1 : 0) + selectedColors.length + selectedPriceBrackets.length + (onlyOnSale ? 1 : 0);

  // Build unified removable pills for ActiveFilterBar
  const activeFilterPills = useMemo<ActiveFilterPill[]>(() => {
    const pills: ActiveFilterPill[] = [];

    if (selectedGender !== 'all') {
      pills.push({
        key: 'gender',
        label:
          selectedGender === 'men'
            ? t("Men's", 'পুরুষ')
            : selectedGender === 'women'
            ? t("Women's", 'নারী')
            : t("Kids'", 'ছোটদের'),
        onRemove: () => handleSelectGender('all'),
      });
    }

    selectedCategories.forEach((slug) => {
      const catObj = categories.find((c) => c.slug.toLowerCase() === slug);
      pills.push({
        key: `cat-${slug}`,
        label: catObj ? (lang === 'bn' ? catObj.name_bn : catObj.name_en) : slug,
        variant: 'accent',
        onRemove: () => handleToggleCategory(slug),
      });
    });

    if (selectedSize) {
      const displaySizeLabel =
        selectedSize === 'Standard'
          ? t('Standard', 'স্ট্যান্ডার্ড')
          : selectedSize === 'Free / Standard'
          ? t('Free / Standard', 'ফ্রি / স্ট্যান্ডার্ড')
          : selectedSize;
      pills.push({
        key: 'size',
        label: `${isAccessories ? t('Option:', 'অপশন:') : t('Size:', 'সাইজ:')} ${displaySizeLabel}`,
        onRemove: () => setSelectedSize(''),
      });
    }

    selectedColors.forEach((ckey) => {
      const cf = colorFacets.find((c) => c.key === ckey);
      pills.push({
        key: `color-${ckey}`,
        label: cf?.name || ckey,
        colorHex: cf?.hex,
        onRemove: () => setSelectedColors((prev) => prev.filter((k) => k !== ckey)),
      });
    });

    selectedPriceBrackets.forEach((bid) => {
      const br = priceBrackets.find((b) => b.id === bid);
      if (br) {
        pills.push({
          key: `price-${bid}`,
          label: lang === 'bn' ? br.labelBn : br.labelEn,
          onRemove: () => setSelectedPriceBrackets((prev) => prev.filter((id) => id !== bid)),
        });
      }
    });

    if (onlyOnSale) {
      pills.push({
        key: 'on-sale',
        label: t('On Sale', 'ডিসকাউন্ট'),
        variant: 'accent',
        onRemove: () => setOnlyOnSale(false),
      });
    }

    if (onlyInStock) {
      pills.push({
        key: 'in-stock',
        label: t('In Stock', 'স্টকে আছে'),
        variant: 'emerald',
        onRemove: () => setOnlyInStock(false),
      });
    }

    if (searchQuery.trim()) {
      pills.push({
        key: 'search',
        label: `"${searchQuery.trim()}"`,
        onRemove: () => setSearchQuery(''),
      });
    }

    return pills;
  }, [
    selectedGender,
    selectedCategories,
    selectedSize,
    selectedColors,
    selectedPriceBrackets,
    onlyOnSale,
    onlyInStock,
    searchQuery,
    categories,
    colorFacets,
    priceBrackets,
    lang,
    t,
  ]);

  return (
    <div className="max-w-7xl mx-auto px-3.5 sm:px-6 lg:px-8 xl:px-10 py-3 sm:py-6 lg:py-7 space-y-3 sm:space-y-4 lg:space-y-5 pb-28 sm:pb-24 lg:pb-14">
      {/* Centered Department Header & Pointer Divider */}
      <div className="flex flex-col items-center text-center">
        <div className="max-w-full overflow-hidden">
          <h1
            style={{ ...headingFontStyle, color: headingColor }}
            className="text-[clamp(0.75rem,3.3vw,1.5rem)] lg:text-[28px] font-extrabold text-center leading-snug tracking-tight whitespace-nowrap"
          >
            {isAccessories
              ? t('Other Accessories', 'অন্যান্য আনুষঙ্গিক পণ্যসমূহ')
              : t('Shop Ready-Made Clothes', 'রেডি-মেড পোশাক কিনুন')}
          </h1>
        </div>
        <div className="mt-1 sm:mt-1.5 lg:mt-2 w-full flex items-start" aria-hidden="true">
          <span
            style={{ backgroundColor: dividerBorderColor }}
            className="h-px flex-1"
          />
          <svg
            viewBox="0 0 24 14"
            className="w-5 h-3 sm:w-6 sm:h-3.5 shrink-0 drop-shadow-[0_2px_2px_rgba(15,23,42,0.22)]"
            fill="none"
            aria-hidden="true"
          >
            <polygon points="0,0 12,13 24,0" fill={headingColor} opacity="0.9" />
            <polygon points="0,0 12,13 12,0" fill="#FFFFFF" opacity="0.28" />
            <polygon points="12,0 12,13 24,0" fill="#000000" opacity="0.24" />
            <line x1="12" y1="0.4" x2="12" y2="12.5" stroke="#FFFFFF" strokeOpacity="0.45" strokeWidth="0.8" />
            <line x1="0.5" y1="0.4" x2="23.5" y2="0.4" stroke="#FFFFFF" strokeOpacity="0.35" strokeWidth="0.8" />
          </svg>
          <span
            style={{ backgroundColor: dividerBorderColor }}
            className="h-px flex-1"
          />
        </div>
      </div>

      {/* Filter and Search Controls */}
      <div className="space-y-1 lg:space-y-2">
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-1 sm:gap-1.5 lg:gap-2.5 bg-cream-50 p-1 sm:px-2 sm:py-1 lg:p-2 rounded-xl border border-cream-300 shadow-xs">
          {/* Primary Gender Switcher Tabs (Clothes) or Department Title (Accessories — desktop inline, compact on mobile) */}
          {isAccessories ? (
            <div className="hidden lg:flex items-center gap-2 px-3.5 py-1.5 lg:h-9 rounded-lg bg-cream-200 border border-cream-300 shrink-0">
              <Briefcase className="w-4 h-4 text-purple-950 shrink-0" />
              <span className="text-[14.5px] font-bold text-purple-950 whitespace-nowrap">
                {t('Others', 'অন্যান্য')}
              </span>
              <span className="text-[12.5px] px-1.5 py-0.5 rounded-full font-bold bg-purple-950 text-cream-50 tabular-nums leading-none">
                {loading && products.length === 0 ? '…' : products.length}
              </span>
            </div>
          ) : (
            <div
              className="flex items-center bg-cream-200 p-0.5 lg:p-1 rounded-lg border border-cream-300 w-full lg:w-auto gap-0.5 lg:gap-1 shrink-0 overflow-x-auto no-scrollbar"
              role="tablist"
              aria-label={tr(lang, 'catalog.filterReadyMadeCategory')}
            >
              {loading && products.length === 0 ? (
                <div className="flex items-center gap-1.5 px-2 py-1" aria-busy="true">
                  <span className="h-6 lg:h-8 w-16 rounded-md bg-cream-300 animate-pulse" />
                  <span className="h-6 lg:h-8 w-20 rounded-md bg-cream-300/80 animate-pulse" />
                  <span className="h-6 lg:h-8 w-20 rounded-md bg-cream-300/70 animate-pulse" />
                </div>
              ) : (
                <>
              <button
                onClick={() => handleSelectGender('all')}
                role="tab"
                aria-selected={selectedGender === 'all'}
                className={`flex-auto sm:flex-initial flex items-center justify-center gap-1 lg:gap-1.5 px-2 sm:px-2.5 lg:px-4 py-0.5 lg:h-9 rounded-md text-[11px] sm:text-xs lg:text-[14.5px] leading-tight font-semibold transition-all cursor-pointer min-w-0 whitespace-nowrap focus-visible:ring-2 focus-visible:ring-purple-950/20 ${
                  selectedGender === 'all'
                    ? 'bg-purple-950 text-cream-50 shadow-xs font-bold'
                    : 'text-purple-950 hover:text-purple-900'
                }`}
              >
                <span className="whitespace-nowrap">{t('All', 'সব')}</span>
                <span
                  className={`text-[10px] lg:text-[12.5px] px-1 lg:px-1.5 py-0.5 rounded-full font-bold shrink-0 tabular-nums leading-none ${
                    selectedGender === 'all' ? 'bg-purple-900 text-cream-50' : 'bg-cream-300 text-purple-950'
                  }`}
                >
                  {genderCounts.all}
                </span>
              </button>

              {genderCounts.men > 0 && (
                <button
                  onClick={() => handleSelectGender('men')}
                  role="tab"
                  aria-selected={selectedGender === 'men'}
                  className={`flex-auto sm:flex-initial flex items-center justify-center gap-1 lg:gap-1.5 px-2 sm:px-2.5 lg:px-4 py-0.5 lg:h-9 rounded-md text-[11px] sm:text-xs lg:text-[14.5px] leading-tight font-semibold transition-all cursor-pointer min-w-0 whitespace-nowrap focus-visible:ring-2 focus-visible:ring-purple-950/20 ${
                    selectedGender === 'men'
                      ? 'bg-purple-950 text-cream-50 shadow-xs font-bold'
                      : 'text-purple-950 hover:text-purple-900'
                  }`}
                >
                  <Shirt className={`w-3 h-3 lg:w-4 lg:h-4 shrink-0 hidden sm:inline ${selectedGender === 'men' ? 'text-cream-50' : 'text-purple-950'}`} />
                  <span className="whitespace-nowrap">{t("Men's", 'পুরুষ')}</span>
                  <span
                    className={`text-[10px] lg:text-[12.5px] px-1 lg:px-1.5 py-0.5 rounded-full font-bold shrink-0 tabular-nums leading-none ${
                      selectedGender === 'men' ? 'bg-purple-900 text-cream-50' : 'bg-cream-300 text-purple-950'
                    }`}
                  >
                    {genderCounts.men}
                  </span>
                </button>
              )}

              {genderCounts.women > 0 && (
                <button
                  onClick={() => handleSelectGender('women')}
                  role="tab"
                  aria-selected={selectedGender === 'women'}
                  className={`flex-auto sm:flex-initial flex items-center justify-center gap-1 lg:gap-1.5 px-2 sm:px-2.5 lg:px-4 py-0.5 lg:h-9 rounded-md text-[11px] sm:text-xs lg:text-[14.5px] leading-tight font-semibold transition-all cursor-pointer min-w-0 whitespace-nowrap focus-visible:ring-2 focus-visible:ring-purple-950/20 ${
                    selectedGender === 'women'
                      ? 'bg-purple-950 text-cream-50 shadow-xs font-bold'
                      : 'text-purple-950 hover:text-purple-900'
                  }`}
                >
                  <Sparkles className={`w-3 h-3 lg:w-4 lg:h-4 shrink-0 hidden sm:inline ${selectedGender === 'women' ? 'text-cream-50' : 'text-purple-950'}`} />
                  <span className="whitespace-nowrap">{t("Women's", 'নারী')}</span>
                  <span
                    className={`text-[10px] lg:text-[12.5px] px-1 lg:px-1.5 py-0.5 rounded-full font-bold shrink-0 tabular-nums leading-none ${
                      selectedGender === 'women' ? 'bg-purple-900 text-cream-50' : 'bg-cream-300 text-purple-950'
                    }`}
                  >
                    {genderCounts.women}
                  </span>
                </button>
              )}

              {genderCounts.kids > 0 && (
                <button
                  onClick={() => handleSelectGender('kids')}
                  role="tab"
                  aria-selected={selectedGender === 'kids'}
                  className={`flex-auto sm:flex-initial flex items-center justify-center gap-1 lg:gap-1.5 px-2 sm:px-2.5 lg:px-4 py-0.5 lg:h-9 rounded-md text-[11px] sm:text-xs lg:text-[14.5px] leading-tight font-semibold transition-all cursor-pointer min-w-0 whitespace-nowrap focus-visible:ring-2 focus-visible:ring-purple-950/20 ${
                    selectedGender === 'kids'
                      ? 'bg-purple-950 text-cream-50 shadow-xs font-bold'
                      : 'text-purple-950 hover:text-purple-900'
                  }`}
                >
                  <span className="whitespace-nowrap">{t("Kids'", 'ছোটদের')}</span>
                  <span
                    className={`text-[10px] lg:text-[12.5px] px-1 lg:px-1.5 py-0.5 rounded-full font-bold shrink-0 tabular-nums leading-none ${
                      selectedGender === 'kids' ? 'bg-purple-900 text-cream-50' : 'bg-cream-300 text-purple-950'
                    }`}
                  >
                    {genderCounts.kids}
                  </span>
                </button>
              )}
                </>
              )}
            </div>
          )}

          {/* Search Input, Sort, Stock & More Filters Controls */}
          <div className="grid grid-cols-[minmax(0,1.4fr)_auto_auto] gap-1 sm:flex sm:flex-nowrap sm:items-center sm:gap-1 lg:gap-2 flex-1 lg:justify-end">
            <div className="relative col-span-3 sm:col-span-1 sm:flex-1 sm:min-w-[150px] lg:max-w-xs xl:max-w-sm">
              <Search className="w-3 h-3 lg:w-4 lg:h-4 text-purple-950/50 absolute left-2 lg:left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  isAccessories
                    ? t('Search Wallet, Bag, Belt, Color...', 'ওয়ালেট, ব্যাগ, বেল্ট বা রঙ খুঁজুন...')
                    : t('Search Panjabi, Saree, Color...', 'পাঞ্জাবি, শাড়ি বা রঙ খুঁজুন...')
                }
                className="w-full h-7 lg:h-9 pl-7 lg:pl-8 pr-7 py-0.5 text-xs lg:text-[14px] rounded-lg border border-cream-300 bg-cream-100/50 text-purple-950 placeholder:text-purple-950/50 focus:bg-cream-50 focus:outline-none focus:ring-2 focus:ring-purple-950/20 focus:border-purple-800 transition-all"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute right-1 top-1/2 -translate-y-1/2 text-purple-950/40 hover:text-purple-950 p-1 cursor-pointer"
                  aria-label={tr(lang, 'common.clearSearch')}
                >
                  <X className="w-3 h-3 lg:w-3.5 lg:h-3.5" />
                </button>
              )}
            </div>

            {/* Sort By selector */}
            <div className="relative flex items-center min-w-0 w-full sm:w-auto sm:shrink-0">
              <ArrowUpDown className="w-3 h-3 lg:w-3.5 lg:h-3.5 text-purple-950/60 absolute left-1.5 lg:left-2.5 pointer-events-none shrink-0" />
              <select
                aria-label={t('Sort products', 'পণ্য সাজান')}
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                className="w-full min-w-0 h-7 lg:h-9 pl-6 lg:pl-8 pr-1.5 lg:pr-3 py-0.5 text-[11px] sm:text-xs lg:text-[14px] font-semibold rounded-lg border border-cream-300 bg-cream-200 hover:bg-cream-300 text-purple-950 focus:outline-none focus:ring-2 focus:ring-purple-950/20 cursor-pointer transition-colors truncate"
              >
                <option value="featured">{t('Featured', 'জনপ্রিয়')}</option>
                <option value="price_asc">{t('Price: Low to High', 'দাম: কম থেকে বেশি')}</option>
                <option value="price_desc">{t('Price: High to Low', 'দাম: বেশি থেকে কম')}</option>
                {hasVerifiedRatings && (
                  <option value="rating">{t('Top Rated', 'সেরা রেটিং')}</option>
                )}
                <option value="newest">{t('Newest', 'নতুন')}</option>
              </select>
            </div>

            {/* In Stock toggle button */}
            <button
              type="button"
              onClick={() => setOnlyInStock(!onlyInStock)}
              aria-pressed={onlyInStock}
              className={`h-7 lg:h-9 w-full sm:w-auto px-2 lg:px-3 py-0.5 text-[11px] sm:text-xs lg:text-[14px] leading-tight font-semibold rounded-lg border transition-all flex items-center justify-center gap-1 lg:gap-1.5 cursor-pointer whitespace-nowrap min-w-0 sm:shrink-0 ${
                onlyInStock
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-300 shadow-2xs font-bold'
                  : 'bg-cream-200 text-purple-950 border-cream-300 hover:bg-cream-300'
              }`}
            >
              <span className={`w-1.5 h-1.5 lg:w-2 lg:h-2 rounded-full shrink-0 ${onlyInStock ? 'bg-emerald-600' : 'bg-cream-400'}`} />
              <span className="sm:hidden">{t('Stock', 'স্টক')}</span>
              <span className="hidden sm:inline">{t('In Stock', 'স্টকে আছে')}</span>
            </button>

            {/* Collapsible Color / Price / Sale Facets Trigger */}
            <button
              type="button"
              onClick={() => setIsFilterPanelOpen((prev) => !prev)}
              aria-expanded={isFilterPanelOpen}
              className={`h-7 lg:h-9 w-full sm:w-auto flex items-center justify-center gap-1 lg:gap-1.5 px-2 lg:px-3 py-0.5 rounded-lg text-[11px] sm:text-xs lg:text-[14px] leading-tight font-semibold border transition-all cursor-pointer whitespace-nowrap min-w-0 sm:shrink-0 ${
                isFilterPanelOpen || drawerActiveCount > 0
                  ? 'bg-purple-950 text-cream-50 border-purple-950 shadow-xs font-bold'
                  : 'bg-cream-200 text-purple-950 border-cream-300 hover:bg-cream-300'
              }`}
            >
              <Filter className="w-3 h-3 lg:w-3.5 lg:h-3.5 shrink-0" />
              <span className="truncate">{t('Filters', 'ফিল্টার')}</span>
              {drawerActiveCount > 0 && (
                <span className="px-1 lg:px-1.5 py-0.5 rounded-full text-[10px] lg:text-[12px] bg-amber-400 text-purple-950 font-bold shrink-0 tabular-nums leading-none">
                  {drawerActiveCount}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Category Filter Chips Carousel with Multi-Select & Live Cross-Filtered Counts */}
        <div
          className="flex items-center gap-1 lg:gap-1.5 overflow-x-auto pb-0.5 no-scrollbar text-[11px] sm:text-xs lg:text-[13.5px]"
          role="group"
          aria-label={
            isAccessories
              ? t('Others category filter', 'অন্যান্য ক্যাটাগরি ফিল্টার')
              : t('Ready-made category filter', 'রেডিমেড ক্যাটাগরি ফিল্টার')
          }
        >
          <span className="text-[11px] lg:text-[13px] font-bold text-purple-950/70 uppercase tracking-wide shrink-0 mr-0.5 flex items-center gap-1">
            <SlidersHorizontal className="w-3 h-3 lg:w-3.5 lg:h-3.5" />
            {selectedGender === 'men'
              ? t("Men's:", 'পুরুষ:')
              : selectedGender === 'women'
              ? t("Women's:", 'নারী:')
              : selectedGender === 'kids'
              ? t("Kids':", 'ছোটদের:')
              : t('Category:', 'ক্যাটাগরি:')}
          </span>
          <button
            onClick={() => handleToggleCategory('all')}
            aria-pressed={selectedCategories.length === 0}
            className={`px-2 lg:px-3 py-0.5 lg:py-1 rounded-full leading-tight font-semibold shrink-0 cursor-pointer transition-all ${
              selectedCategories.length === 0
                ? 'bg-purple-950 text-cream-50 shadow-xs'
                : 'bg-cream-50 text-purple-950 border border-cream-300 hover:bg-cream-200'
            }`}
          >
            {isAccessories
              ? t('All Others', 'সব অন্যান্য')
              : selectedGender === 'men'
              ? t("All Men's", 'সব পুরুষ')
              : selectedGender === 'women'
              ? t("All Women's", 'সব নারী')
              : selectedGender === 'kids'
              ? t("All Kids'", 'সব ছোটদের')
              : t('All Ready-Made', 'সব পোশাক')}
          </button>

          {visibleCategoryFacets.map((cat) => {
            const isSelected = selectedCategories.includes(cat.slug.toLowerCase());
            const isZero = cat.liveCount === 0 && !isSelected;
            return (
              <button
                key={cat.id || cat.slug}
                disabled={isZero}
                onClick={() => handleToggleCategory(cat.slug)}
                aria-pressed={isSelected}
                className={`px-2 lg:px-3 py-0.5 lg:py-1 rounded-full leading-tight font-semibold shrink-0 transition-all flex items-center gap-1 ${
                  isSelected
                    ? 'bg-purple-950 text-cream-50 shadow-xs cursor-pointer'
                    : isZero
                    ? 'bg-cream-100 text-purple-950/35 border border-cream-200 cursor-not-allowed'
                    : 'bg-cream-50 text-purple-950 border border-cream-300 hover:bg-cream-200 cursor-pointer'
                }`}
              >
                {isSelected && <Check className="w-3 h-3 shrink-0" />}
                <span>{lang === 'bn' ? cat.name_bn : cat.name_en}</span>
                <span
                  className={`text-[10px] lg:text-[12px] px-1 lg:px-1.5 py-0.5 rounded-full font-bold leading-none ${
                    isSelected ? 'bg-purple-900 text-cream-50' : 'bg-cream-200 text-purple-950'
                  }`}
                >
                  {cat.liveCount}
                </span>
              </button>
            );
          })}
        </div>

        {/* Collapsible More Filters Panel (Size, Color Swatches, Price Range, On Sale Only) */}
        {isFilterPanelOpen && (
          <div className="bg-cream-50 rounded-2xl border border-cream-300 p-3.5 sm:p-4 space-y-4 text-xs shadow-xs animate-fadeIn">
            <div className="flex items-center justify-between border-b border-cream-200 pb-2">
              <span className="font-bold text-purple-950 text-xs uppercase tracking-wider flex items-center gap-1.5">
                <SlidersHorizontal className="w-3.5 h-3.5" />
                {isAccessories
                  ? t('Option, Color, Price & Offers', 'অপশন, রঙ, দাম ও অফার ফিল্টার')
                  : t('Size, Color, Price & Offers', 'সাইজ, রঙ, দাম ও অফার ফিল্টার')}
              </span>
              {drawerActiveCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedSize('');
                    setSelectedColors([]);
                    setSelectedPriceBrackets([]);
                    setOnlyOnSale(false);
                  }}
                  className="text-xs text-rose-700 hover:text-rose-900 font-bold flex items-center gap-1 hover:underline cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>{t('Clear Panel Filters', 'প্যানেল ফিল্টার মুছুন')}</span>
                </button>
              )}
            </div>

            {/* Dynamic Cross-Filtered Size / Option Chips inside Filter Panel */}
            {visibleSizeFacets.length > 0 && (
              <div>
                <span className="text-purple-950/70 font-bold block mb-1.5 uppercase tracking-wide text-xs">
                  {isAccessories
                    ? t('Available Options / Sizes:', 'অপশন / সাইজ নির্বাচন করুন:')
                    : t('Available Sizes:', 'সাইজ নির্বাচন করুন:')}
                </span>
                <div className="flex items-center gap-1.5 flex-wrap">
                  {visibleSizeFacets.map(({ size, count }) => {
                    const isSelected = selectedSize === size;
                    return (
                      <button
                        key={size}
                        type="button"
                        onClick={() => setSelectedSize(isSelected ? '' : size)}
                        aria-pressed={isSelected}
                        className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer min-h-[32px] min-w-[34px] shrink-0 flex items-center gap-1 ${
                          isSelected
                            ? 'bg-purple-950 text-cream-50 shadow-2xs'
                            : 'bg-cream-100 text-purple-950 border border-cream-300 hover:bg-cream-200'
                        }`}
                      >
                        <span>
                          {size === 'Standard'
                            ? t('Standard', 'স্ট্যান্ডার্ড')
                            : size === 'Free / Standard'
                            ? t('Free / Standard', 'ফ্রি / স্ট্যান্ডার্ড')
                            : size === 'Kids'
                            ? t('Kids (2-9 Yrs)', 'ছোটদের (২-৯ বছর)')
                            : size}
                        </span>
                        <span
                          className={`text-xs px-1.5 rounded-full font-bold tabular-nums ${
                            isSelected ? 'bg-purple-900 text-cream-50' : 'bg-cream-200 text-purple-950'
                          }`}
                        >
                          {count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* Dynamic Color Swatches */}
              {colorFacets.length > 0 && (
                <div className="md:col-span-2">
                  <span className="text-purple-950/70 font-bold block mb-1.5 uppercase tracking-wide text-xs">
                    {t('Color Shades:', 'রঙের শেড:')}
                  </span>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {colorFacets.map((c) => {
                      const isSelected = selectedColors.includes(c.key);
                      const isZero = c.count === 0 && !isSelected;
                      return (
                        <button
                          key={c.key}
                          type="button"
                          disabled={isZero}
                          onClick={() => setSelectedColors((prev) => toggleArrayValue(prev, c.key))}
                          aria-pressed={isSelected}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border transition-all min-h-[30px] ${
                            isSelected
                              ? 'bg-purple-950 text-cream-50 border-purple-950 shadow-2xs cursor-pointer'
                              : isZero
                              ? 'bg-cream-100 text-purple-950/35 border-cream-200 opacity-50 cursor-not-allowed'
                              : 'bg-cream-100 text-purple-950 border-cream-300 hover:bg-cream-200 cursor-pointer'
                          }`}
                        >
                          <span
                            className="w-3.5 h-3.5 rounded-full border border-purple-950/30 shrink-0"
                            style={{ backgroundColor: c.hex }}
                          />
                          <span className="max-w-[100px] truncate">{c.name}</span>
                          <span
                            className={`text-xs px-1.5 rounded-full font-bold ${
                              isSelected ? 'bg-purple-900 text-cream-50' : 'bg-cream-200 text-purple-950'
                            }`}
                          >
                            {c.count}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Price Brackets + On Sale Toggle */}
              <div className="space-y-3">
                {priceBracketFacets.length > 0 && (
                  <div>
                    <span className="text-purple-950/70 font-bold block mb-1.5 uppercase tracking-wide text-xs">
                      {t('Price Range:', 'মূল্য পরিসীমা:')}
                    </span>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {priceBracketFacets.map((br) => {
                        const isSelected = selectedPriceBrackets.includes(br.id);
                        const isZero = br.count === 0 && !isSelected;
                        return (
                          <button
                            key={br.id}
                            type="button"
                            disabled={isZero}
                            onClick={() =>
                              setSelectedPriceBrackets((prev) => toggleArrayValue(prev, br.id))
                            }
                            aria-pressed={isSelected}
                            className={`px-2.5 py-1 rounded-lg font-semibold text-xs transition-colors flex items-center gap-1 ${
                              isSelected
                                ? 'bg-purple-950 text-cream-50 font-bold cursor-pointer'
                                : isZero
                                ? 'bg-cream-100 text-purple-950/35 border border-cream-200 cursor-not-allowed'
                                : 'bg-cream-100 text-purple-950 border border-cream-300 hover:bg-cream-200 cursor-pointer'
                            }`}
                          >
                            {isSelected && <Check className="w-3 h-3 shrink-0" />}
                            <span>{lang === 'bn' ? br.labelBn : br.labelEn}</span>
                            <span
                              className={`text-xs px-1.5 rounded-full font-bold ${
                                isSelected ? 'bg-purple-900 text-cream-50' : 'bg-cream-200 text-purple-950'
                              }`}
                            >
                              {br.count}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div>
                  <span className="text-purple-950/70 font-bold block mb-1.5 uppercase tracking-wide text-xs">
                    {t('Special Offers:', 'বিশেষ অফার:')}
                  </span>
                  <button
                    type="button"
                    disabled={onSaleCount === 0 && !onlyOnSale}
                    onClick={() => setOnlyOnSale((prev) => !prev)}
                    aria-pressed={onlyOnSale}
                    className={`px-3 py-1.5 rounded-lg font-semibold text-xs transition-colors flex items-center gap-1.5 ${
                      onlyOnSale
                        ? 'bg-purple-950 text-cream-50 border border-purple-950 font-bold cursor-pointer'
                        : onSaleCount === 0
                        ? 'bg-cream-100 text-purple-950/35 border border-cream-200 cursor-not-allowed'
                        : 'bg-cream-100 text-purple-950 border border-cream-300 hover:bg-cream-200 cursor-pointer'
                    }`}
                  >
                    <Tag className="w-3.5 h-3.5" />
                    <span>{t('On Sale / Discounted Only', 'শুধু ডিসকাউন্ট পণ্য')}</span>
                    <span
                      className={`text-xs px-1.5 py-0.5 rounded-full font-bold leading-none ${
                        onlyOnSale ? 'bg-purple-900 text-cream-50' : 'bg-cream-200 text-purple-950'
                      }`}
                    >
                      {onSaleCount}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Unified Active Filters & Live Result Counter Bar (Shown only when filtered) */}
        {!loading &&
          !error &&
          products.length > 0 &&
          (activeFilterPills.length > 0 || filteredProducts.length !== products.length) && (
            <ActiveFilterBar
              shownCount={filteredProducts.length}
              totalCount={products.length}
              itemLabelEn={isAccessories ? 'other items' : 'ready-made garments'}
              itemLabelBn={isAccessories ? 'টি অন্যান্য পণ্য' : 'টি রেডিমেড পোশাক'}
              pills={activeFilterPills}
              onResetAll={clearAllFilters}
              t={t}
            />
          )}

        {/* STATE 1: Loading Skeleton */}
        {loading && (
          <div className="space-y-4">
            <div className="h-4 bg-cream-300 rounded w-48 animate-pulse" />
            <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-6">
              {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                <div key={n} className="bg-cream-50 rounded-2xl border border-cream-300 p-3 sm:p-4 space-y-3 animate-pulse">
                  <div className="aspect-[4/3] bg-cream-200 rounded-xl" />
                  <div className="h-4 bg-cream-200 rounded w-3/4" />
                  <div className="h-3 bg-cream-200 rounded w-1/2" />
                  <div className="h-6 bg-cream-200 rounded w-1/3" />
                  <div className="h-9 bg-cream-200 rounded-xl w-full pt-2" />
                </div>
              ))}
            </div>
          </div>
        )}

        {/* STATE 2: API / Server Error State */}
        {!loading && error && (
          <div className="bg-cream-50 rounded-2xl border border-rose-200 p-8 sm:p-12 text-center max-w-lg mx-auto my-8 space-y-4 shadow-sm">
            <div className="w-16 h-16 rounded-2xl bg-rose-50 text-rose-700 flex items-center justify-center mx-auto">
              <AlertTriangle className="w-8 h-8" />
            </div>

            <div className="space-y-1.5">
              <h3 className="text-lg font-bold text-purple-950">
                {isAccessories
                  ? t('Others Catalog Unavailable', 'অন্যান্য পণ্যের ক্যাটালগ লোড করা যায়নি')
                  : t('Ready-Made Catalog Unavailable', 'রেডিমেড ক্যাটালগ লোড করা যায়নি')}
              </h3>
              <p className="text-xs text-rose-700 font-medium">{error}</p>
              <p className="text-sm text-[#434C5E] leading-relaxed max-w-md mx-auto pt-1">
                {tr(lang, 'catalog.loadError')}
              </p>
            </div>

            <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
              <button
                onClick={() => loadCatalogData(true)}
                className="w-full sm:w-auto px-5 py-2.5 bg-purple-950 hover:bg-purple-900 text-cream-50 rounded-xl text-sm font-bold transition-colors flex items-center justify-center gap-2 shadow-sm cursor-pointer min-h-[42px]"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{t('Retry Loading Catalog', 'পুনরায় লোড করুন')}</span>
              </button>

              <button
                onClick={() => navigate(isAccessories ? '/ready-made' : '/catalog')}
                className="w-full sm:w-auto px-5 py-2.5 bg-cream-200 hover:bg-cream-300 text-purple-950 rounded-xl text-sm font-bold transition-colors cursor-pointer min-h-[42px]"
              >
                {isAccessories
                  ? t('Browse Clothes Collection', 'পোশাক কালেকশন দেখুন')
                  : t('Go to Bespoke Tailoring', 'কাস্টম টেইলারিংয়ে যান')}
              </button>
            </div>
          </div>
        )}

        {/* STATE 3: Genuine Empty Catalog State */}
        {!loading && !error && products.length === 0 && (
          <div className="bg-cream-50 rounded-2xl border border-cream-300 p-10 sm:p-12 text-center max-w-lg mx-auto my-8 space-y-4 shadow-sm">
            <div className="w-16 h-16 rounded-2xl bg-cream-200 text-purple-950 flex items-center justify-center mx-auto">
              {isAccessories ? <Briefcase className="w-8 h-8" /> : <Scissors className="w-8 h-8" />}
            </div>

            <div className="space-y-2">
              <h3 className="text-lg font-bold text-purple-950 font-serif-title">
                {isAccessories
                  ? t('Others Collection Coming Soon', 'বর্তমানে কোনো অন্যান্য পণ্য নেই')
                  : t('Ready-Made Catalog Empty', 'বর্তমানে কোনো রেডিমেড পণ্য নেই')}
              </h3>
              <p className="text-sm text-[#434C5E] leading-relaxed max-w-md mx-auto">
                {isAccessories
                  ? t(
                      'Our curated leather wallets, bags, belts, and gift items are currently being restocked. Meanwhile, explore our ready-to-wear clothes collection.',
                      'আমাদের লেদার ওয়ালেট, ব্যাগ, বেল্ট ও অন্যান্য গিফট পণ্য বর্তমানে রিস্টক করা হচ্ছে। এর মধ্যে আমাদের রেডিমেড পোশাক কালেকশন ঘুরে দেখতে পারেন।'
                    )
                  : t(
                      'Our artisan tailors are currently crafting and restocking the upcoming seasonal ready-to-wear collection. In the meantime, you can order bespoke tailoring made exactly to your measurements.',
                      'আমাদের কারিগরেরা বর্তমানে পরবর্তী কালেকশনের রেডিমেড পোশাক তৈরিতে ব্যস্ত। আপনি এখনই নিজস্ব মাপে কাস্টম পোশাক তৈরি করে নিতে পারেন।'
                    )}
              </p>
            </div>

            <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
              <button
                onClick={() => navigate(isAccessories ? '/ready-made' : '/catalog')}
                className="w-full sm:w-auto px-6 py-2.5 bg-purple-950 hover:bg-purple-900 text-cream-50 rounded-xl text-sm font-bold transition-colors shadow-sm cursor-pointer min-h-[42px]"
              >
                {isAccessories
                  ? t('Browse Ready-Made Clothes', 'রেডিমেড পোশাক দেখুন')
                  : t('Order Custom Tailored Clothing', 'কাস্টম পোশাকের অর্ডার দিন')}
              </button>
            </div>
          </div>
        )}

        {/* STATE 4: No Search / Filter Results State */}
        {!loading && !error && products.length > 0 && filteredProducts.length === 0 && (
          <div className="bg-cream-50 rounded-2xl border border-cream-300 p-10 sm:p-12 text-center max-w-md mx-auto my-8 space-y-3">
            <div className="w-16 h-16 rounded-2xl bg-cream-200 text-purple-950 flex items-center justify-center mx-auto mb-2">
              <ShoppingBag className="w-8 h-8" />
            </div>
            <h3 className="text-lg font-bold text-purple-950">
              {t('No Products Match Your Criteria', 'কোনো পণ্য পাওয়া যায়নি')}
            </h3>
            <p className="text-sm text-[#434C5E] leading-relaxed">
              {t(
                'Try adjusting your search keyword, category, color, price, or size filters to view more items.',
                'অন্য কোনো কি-ওয়ার্ড অথবা ফিল্টার নির্বাচন করে আবার চেষ্টা করুন।'
              )}
            </p>
            <button
              onClick={clearAllFilters}
              className="mt-2 px-4 py-2.5 bg-purple-950 text-cream-50 rounded-xl text-sm font-bold hover:bg-purple-900 transition-colors shadow-sm cursor-pointer min-h-[40px]"
            >
              {t('Reset Filters & View All', 'সকল পণ্য দেখুন')}
            </button>
          </div>
        )}

        {/* Successful Product Grid Display */}
        {!loading && !error && filteredProducts.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-6 pt-1">
            {filteredProducts.map((product, index) => (
              <ProductCard
                key={product.id}
                product={product}
                priority={index < 4}
                categoryNameBn={categoryBnBySlug.get((product.category_slug || '').toLowerCase())}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
