import React, { useState, useMemo, useEffect, useRef } from 'react';
import { useTailor } from '../context/TailorContext';
import { useRouter } from '../context/RouterContext';
import { FabricProduct, GarmentItem, GenderCategory } from '../types/tailor';
import { formatBDT, toBengaliNumerals } from '../utils/currency';
import { consumeModalPopstate } from '../utils/modalStack';
import { getFabricAvailabilityStatus } from '../utils/stockAvailability';
import { tr, translateFabricDescriptor } from '../i18n/translations';
import { resolveFontFamilyCss } from '../utils/surfaceStyles';
import {
  getCompatibleGarmentsForFabric,
  isFabricCompatibleWithGarment,
} from '../utils/fabricCompatibility';
import {
  buildDynamicPriceBrackets,
  countFacetValues,
  crossFilterItems,
  matchesPriceBrackets,
  parseCsvParam,
  toggleArrayValue,
} from '../utils/facetedFilter';
import { ActiveFilterBar, ActiveFilterPill } from './common/ActiveFilterBar';
import { OptimizedImage } from './common/OptimizedImage';
import { EmptyState } from './common/EmptyState';
import { ItemCard } from './common/ItemCard';
import { ModalShell } from './common/ModalShell';
import {
  Search,
  Filter,
  SlidersHorizontal,
  Scissors,
  Check,
  Layers,
  X,
  ArrowLeft,
  ArrowRight,
  ArrowUpDown,
  User,
  Heart,
  Baby,
} from 'lucide-react';
import { toast } from 'sonner';

type FabricSortBy = 'featured' | 'price_low' | 'price_high' | 'weight_light';
type FabricGenderFilter = 'all' | GenderCategory;

function isFabricInStock(fab: FabricProduct): boolean {
  return fab.inStock !== false && (fab.stockGaz === undefined || fab.stockGaz > 0);
}

function hasEnoughStockForGaz(fab: FabricProduct, reqGaz: number): boolean {
  if (!isFabricInStock(fab)) return false;
  if (fab.stockGaz === undefined) return true;
  return Number(fab.stockGaz) >= reqGaz;
}

export const FabricCatalog: React.FC = () => {
  const {
    t,
    lang,
    fabrics,
    garments,
    libraries,
    homepageConfig,
    activeGarment,
    measurementMethod,
    selectedSizePreset,
    selectedShopFabric,
    isPickingFabricForOrder,
    fabricPickerReturnStep,
    startOrderWithFabric,
    attachFabricToCurrentOrder,
    cancelFabricCatalogForOrder,
  } = useTailor();
  const { replaceUrl } = useRouter();

  const headingFontStyle = {
    fontFamily: resolveFontFamilyCss(homepageConfig.pageTheme.headingFont, lang),
  };
  const headingColor = homepageConfig.pageTheme.primaryTextColor || '#0F172A';
  const dividerBorderColor = homepageConfig.pageTheme.borderColor || '#DCE0E6';

  const orderPickerActive = Boolean(isPickingFabricForOrder && activeGarment);

  const formatMaterialLabel = (key: string, currentLang: 'en' | 'bn'): string => {
    const lower = (key || '').toLowerCase();
    const cat = (libraries?.categories || []).find(
      (c) =>
        (c.scope === 'fabric' || c.scope === 'all') &&
        (c.slug.toLowerCase() === lower || c.name_en.toLowerCase() === lower)
    );
    if (cat) return currentLang === 'bn' ? (cat.name_bn || cat.name_en) : cat.name_en;
    return (key || '')
      .replace(/[_-]+/g, ' ')
      .replace(/\b\w/g, (c) => c.toUpperCase());
  };

  const formatPatternLabel = (patternKey: string, fallbackBn: string | undefined, currentLang: 'en' | 'bn'): string => {
    const lower = (patternKey || '').toLowerCase();
    const attr = (libraries?.attributes || []).find(
      (a) =>
        a.group === 'fabric_pattern' &&
        (a.key.toLowerCase() === lower || a.name_en.toLowerCase() === lower)
    );
    if (attr) return currentLang === 'bn' ? (attr.name_bn || attr.name_en) : attr.name_en;
    return currentLang === 'bn' ? (fallbackBn || patternKey) : patternKey;
  };

  const formatSeasonLabel = (seasonKey: string, fallbackBn: string | undefined, currentLang: 'en' | 'bn'): string => {
    const lower = (seasonKey || '').toLowerCase();
    const attr = (libraries?.attributes || []).find(
      (a) =>
        a.group === 'fabric_season' &&
        (a.key.toLowerCase() === lower || a.name_en.toLowerCase() === lower)
    );
    if (attr) return currentLang === 'bn' ? (attr.name_bn || attr.name_en) : attr.name_en;
    return currentLang === 'bn' ? (fallbackBn || seasonKey) : seasonKey;
  };

  const formatOpacityLabel = (opacityKey: string, currentLang: 'en' | 'bn'): string => {
    const lower = (opacityKey || '').toLowerCase();
    const attr = (libraries?.attributes || []).find(
      (a) =>
        a.group === 'fabric_opacity' &&
        (a.key.toLowerCase() === lower || a.name_en.toLowerCase() === lower)
    );
    if (attr) return currentLang === 'bn' ? (attr.name_bn || attr.name_en) : attr.name_en;
    return opacityKey;
  };

  const getInitialParams = () => {
    if (typeof window === 'undefined') return new URLSearchParams();
    return new URLSearchParams(window.location.search);
  };

  const initialParams = getInitialParams();
  const rawGender = (initialParams.get('gender') || 'all').toLowerCase();
  const [selectedGender, setSelectedGender] = useState<FabricGenderFilter>(
    rawGender === 'men' || rawGender === 'women' || rawGender === 'kids' ? rawGender : 'all'
  );

  const [searchQuery, setSearchQuery] = useState<string>(
    initialParams.get('q') || initialParams.get('search') || ''
  );
  const [selectedMaterials, setSelectedMaterials] = useState<string[]>(() =>
    parseCsvParam(initialParams, ['materials', 'material'], true)
  );
  const [selectedPatterns, setSelectedPatterns] = useState<string[]>(() =>
    parseCsvParam(initialParams, ['patterns', 'pattern'])
  );
  const [selectedSeasons, setSelectedSeasons] = useState<string[]>(() =>
    parseCsvParam(initialParams, ['seasons', 'season'])
  );
  const [selectedColors, setSelectedColors] = useState<string[]>(() =>
    parseCsvParam(initialParams, ['colors', 'color'])
  );
  const [selectedGarmentIds, setSelectedGarmentIds] = useState<string[]>(() =>
    parseCsvParam(initialParams, ['garments', 'garment'])
  );
  const [selectedPriceBrackets, setSelectedPriceBrackets] = useState<string[]>(() =>
    parseCsvParam(initialParams, ['prices', 'price'])
  );
  const [onlyInStock, setOnlyInStock] = useState<boolean>(
    initialParams.get('in_stock') === 'true' || initialParams.get('in_stock') === '1'
  );
  const [sortBy, setSortBy] = useState<FabricSortBy>(() => {
    const s = initialParams.get('sort') || 'featured';
    return s === 'price_low' || s === 'price_high' || s === 'weight_light' ? s : 'featured';
  });
  const [isFilterPanelOpen, setIsFilterPanelOpen] = useState<boolean>(false);

  const [inspectFabric, setInspectFabric] = useState<FabricProduct | null>(null);
  const [showGarmentSelectModal, setShowGarmentSelectModal] = useState<FabricProduct | null>(null);

  // Modal internal filter state (Fabric -> Garment picker)
  const [modalGenderFilter, setModalGenderFilter] = useState<'all' | GenderCategory>('all');
  const [modalGarmentSearch, setModalGarmentSearch] = useState<string>('');

  // Reset modal filters whenever a new fabric modal opens
  useEffect(() => {
    if (showGarmentSelectModal) {
      setModalGenderFilter('all');
      setModalGarmentSearch('');
    }
  }, [showGarmentSelectModal]);

  // Sync state with browser back/forward navigation
  useEffect(() => {
    const handlePopState = (event: PopStateEvent) => {
      if (consumeModalPopstate(event)) return;
      if (window.location.pathname !== '/fabric-catalog') return;
      const params = new URLSearchParams(window.location.search);
      const g = (params.get('gender') || 'all').toLowerCase();
      setSelectedGender(g === 'men' || g === 'women' || g === 'kids' ? g : 'all');
      setSearchQuery(params.get('q') || params.get('search') || '');
      setSelectedMaterials(parseCsvParam(params, ['materials', 'material'], true));
      setSelectedPatterns(parseCsvParam(params, ['patterns', 'pattern']));
      setSelectedSeasons(parseCsvParam(params, ['seasons', 'season']));
      setSelectedColors(parseCsvParam(params, ['colors', 'color']));
      setSelectedGarmentIds(parseCsvParam(params, ['garments', 'garment']));
      setSelectedPriceBrackets(parseCsvParam(params, ['prices', 'price']));
      setOnlyInStock(params.get('in_stock') === 'true' || params.get('in_stock') === '1');
      const s = params.get('sort') || 'featured';
      setSortBy(s === 'price_low' || s === 'price_high' || s === 'weight_light' ? s : 'featured');
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Debounced URL query sync when on /fabric-catalog
  const syncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (typeof window === 'undefined' || window.location.pathname !== '/fabric-catalog') return;
    if (syncTimerRef.current) clearTimeout(syncTimerRef.current);

    syncTimerRef.current = setTimeout(() => {
      const params = new URLSearchParams();
      if (isPickingFabricForOrder) {
        params.set('mode', 'picker');
        params.set('returnStep', fabricPickerReturnStep);
      }
      if (selectedGender !== 'all') params.set('gender', selectedGender);
      if (selectedMaterials.length > 0) params.set('materials', selectedMaterials.join(','));
      if (selectedPatterns.length > 0) params.set('patterns', selectedPatterns.join(','));
      if (selectedSeasons.length > 0) params.set('seasons', selectedSeasons.join(','));
      if (selectedColors.length > 0) params.set('colors', selectedColors.join(','));
      if (selectedGarmentIds.length > 0) params.set('garments', selectedGarmentIds.join(','));
      if (selectedPriceBrackets.length > 0) params.set('prices', selectedPriceBrackets.join(','));
      if (onlyInStock) params.set('in_stock', 'true');
      if (searchQuery.trim()) params.set('q', searchQuery.trim());
      if (sortBy !== 'featured') params.set('sort', sortBy);

      const qs = params.toString();
      const targetUrl = qs ? `/fabric-catalog?${qs}` : '/fabric-catalog';
      const currentFullUrl = `${window.location.pathname}${window.location.search}`;
      if (targetUrl !== currentFullUrl) {
        replaceUrl(targetUrl);
      }
    }, 200);

    return () => {
      if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
    };
  }, [
    isPickingFabricForOrder,
    fabricPickerReturnStep,
    selectedGender,
    selectedMaterials,
    selectedPatterns,
    selectedSeasons,
    selectedColors,
    selectedGarmentIds,
    selectedPriceBrackets,
    onlyInStock,
    searchQuery,
    sortBy,
    replaceUrl,
  ]);

  const rawFabrics = fabrics || [];
  const allGarments = garments || [];
  const liveGarmentIdSet = useMemo(
    () => new Set(allGarments.map((g) => g.id)),
    [allGarments]
  );

  // Reverse flow (Cloth Type -> Pick Shop Fabric): scope base pool to fabrics compatible
  // with activeGarment (including unassigned fabrics as a safe fallback).
  const allFabrics = useMemo(() => {
    if (!orderPickerActive || !activeGarment) return rawFabrics;
    const compatible = rawFabrics.filter((f) =>
      isFabricCompatibleWithGarment(f, activeGarment.id, liveGarmentIdSet)
    );
    return compatible.length > 0 ? compatible : rawFabrics;
  }, [rawFabrics, orderPickerActive, activeGarment, liveGarmentIdSet]);

  // Dynamic price brackets built from actual catalog prices
  const priceBrackets = useMemo(
    () => buildDynamicPriceBrackets(allFabrics.map((f) => f.pricePerGaz)),
    [allFabrics]
  );

  // Map garment ID -> gender so unisex/shared fabrics appear under every audience they suit
  const garmentGenderMap = useMemo(() => {
    const map = new Map<string, GenderCategory>();
    allGarments.forEach((g) => {
      if (g.id && g.gender) map.set(g.id, g.gender);
    });
    return map;
  }, [allGarments]);

  const getFabricAudiences = useMemo(() => {
    return (fab: FabricProduct): Set<GenderCategory> => {
      const set = new Set<GenderCategory>();
      set.add(fab.gender || 'men');
      (fab.suitableGarmentIds || []).forEach((gid) => {
        const g = garmentGenderMap.get(gid);
        if (g) set.add(g);
      });
      return set;
    };
  }, [garmentGenderMap]);

  // Live audience counts derived directly from fabrics + their suitable garments
  const genderCounts = useMemo(() => {
    let men = 0;
    let women = 0;
    let kids = 0;
    allFabrics.forEach((fab) => {
      const audiences = getFabricAudiences(fab);
      if (audiences.has('men')) men++;
      if (audiences.has('women')) women++;
      if (audiences.has('kids')) kids++;
    });
    return { all: allFabrics.length, men, women, kids };
  }, [allFabrics, getFabricAudiences]);

  // Automatically reset selectedGender if it points to an empty hidden category (e.g. stale URL)
  useEffect(() => {
    if (selectedGender !== 'all' && genderCounts[selectedGender] === 0) {
      setSelectedGender('all');
    }
  }, [selectedGender, genderCounts]);

  // Build facet predicates for standard cross-filtering
  const facetPredicates = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return {
      gender: (fab: FabricProduct) =>
        selectedGender === 'all' || getFabricAudiences(fab).has(selectedGender),
      search: (fab: FabricProduct) => {
        if (!q) return true;
        return (
          (fab.nameEn || '').toLowerCase().includes(q) ||
          (fab.nameBn || '').toLowerCase().includes(q) ||
          (fab.materialComposition || '').toLowerCase().includes(q) ||
          (fab.materialCategory || '').toLowerCase().includes(q) ||
          (fab.sku || '').toLowerCase().includes(q) ||
          (fab.colorName || '').toLowerCase().includes(q) ||
          (fab.colorNameBn || '').toLowerCase().includes(q) ||
          (fab.pattern || '').toLowerCase().includes(q) ||
          (fab.patternBn || '').toLowerCase().includes(q) ||
          (fab.season || '').toLowerCase().includes(q) ||
          (fab.descriptionEn || '').toLowerCase().includes(q) ||
          (fab.descriptionBn || '').toLowerCase().includes(q) ||
          (fab.tags || []).some((tag) => tag.toLowerCase().includes(q))
        );
      },
      material: (fab: FabricProduct) =>
        selectedMaterials.length === 0 ||
        selectedMaterials.includes((fab.materialCategory || '').toLowerCase()),
      pattern: (fab: FabricProduct) =>
        selectedPatterns.length === 0 || selectedPatterns.includes(fab.pattern),
      season: (fab: FabricProduct) =>
        selectedSeasons.length === 0 || selectedSeasons.includes(fab.season),
      color: (fab: FabricProduct) =>
        selectedColors.length === 0 || selectedColors.includes(fab.colorHex),
      garment: (fab: FabricProduct) =>
        selectedGarmentIds.length === 0 ||
        selectedGarmentIds.some((gid) => (fab.suitableGarmentIds || []).includes(gid)),
      price: (fab: FabricProduct) =>
        matchesPriceBrackets(fab.pricePerGaz, selectedPriceBrackets, priceBrackets),
      inStock: (fab: FabricProduct) => !onlyInStock || isFabricInStock(fab),
    };
  }, [
    selectedGender,
    getFabricAudiences,
    searchQuery,
    selectedMaterials,
    selectedPatterns,
    selectedSeasons,
    selectedColors,
    selectedGarmentIds,
    selectedPriceBrackets,
    priceBrackets,
    onlyInStock,
  ]);

  // Cross-filtered facet options with live counts
  const materialFacets = useMemo(() => {
    const scope = crossFilterItems(allFabrics, facetPredicates, 'material');
    const counts = countFacetValues(scope, (f) => [(f.materialCategory || '').toLowerCase()]);
    const allKeys = Array.from(
      new Set(allFabrics.map((f) => (f.materialCategory || '').toLowerCase()).filter(Boolean))
    );
    return allKeys
      .map((key) => ({
        key,
        label: formatMaterialLabel(key, lang),
        count: counts.get(key) || 0,
      }))
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  }, [allFabrics, facetPredicates, lang, libraries]);

  const patternFacets = useMemo(() => {
    const scope = crossFilterItems(allFabrics, facetPredicates, 'pattern');
    const counts = countFacetValues(scope, (f) => (f.pattern ? [f.pattern] : []));
    const seen = new Map<string, string>();
    allFabrics.forEach((f) => {
      if (f.pattern && !seen.has(f.pattern)) {
        seen.set(f.pattern, f.patternBn || f.pattern);
      }
    });
    return Array.from(seen.entries())
      .map(([patternEn, patternBn]) => ({
        key: patternEn,
        label: formatPatternLabel(patternEn, patternBn, lang),
        count: counts.get(patternEn) || 0,
      }))
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  }, [allFabrics, facetPredicates, lang, libraries]);

  const seasonFacets = useMemo(() => {
    const scope = crossFilterItems(allFabrics, facetPredicates, 'season');
    const counts = countFacetValues(scope, (f) => (f.season ? [f.season] : []));
    const seen = new Map<string, string>();
    allFabrics.forEach((f) => {
      if (f.season && !seen.has(f.season)) {
        seen.set(f.season, f.seasonBn || f.season);
      }
    });
    return Array.from(seen.entries())
      .map(([seasonKey, seasonBn]) => ({
        key: seasonKey,
        label: formatSeasonLabel(seasonKey, seasonBn, lang),
        count: counts.get(seasonKey) || 0,
      }))
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  }, [allFabrics, facetPredicates, lang, libraries]);

  const colorFacets = useMemo(() => {
    const scope = crossFilterItems(allFabrics, facetPredicates, 'color');
    const counts = countFacetValues(scope, (f) => (f.colorHex ? [f.colorHex] : []));
    const seen = new Map<string, { nameEn: string; nameBn: string }>();
    allFabrics.forEach((f) => {
      if (f.colorHex && !seen.has(f.colorHex)) {
        seen.set(f.colorHex, {
          nameEn: f.colorName || f.colorHex,
          nameBn: f.colorNameBn || f.colorName || f.colorHex,
        });
      }
    });
    return Array.from(seen.entries())
      .map(([hex, meta]) => ({
        hex,
        label: lang === 'bn' ? meta.nameBn : meta.nameEn,
        count: counts.get(hex) || 0,
      }))
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  }, [allFabrics, facetPredicates, lang]);

  const garmentFacets = useMemo(() => {
    const scope = crossFilterItems(allFabrics, facetPredicates, 'garment');
    const counts = countFacetValues(scope, (f) => f.suitableGarmentIds || []);
    const allIds = Array.from(
      new Set(allFabrics.flatMap((f) => f.suitableGarmentIds || []).filter(Boolean))
    );
    return allIds
      .map((gid) => {
        const gObj = allGarments.find((g) => g.id === gid);
        const fallback = gid
          .replace(/[-_]+/g, ' ')
          .replace(/\b\w/g, (c) => c.toUpperCase());
        return {
          id: gid,
          label: gObj ? (lang === 'bn' ? gObj.nameBn : gObj.nameEn) : fallback,
          count: counts.get(gid) || 0,
        };
      })
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  }, [allFabrics, allGarments, facetPredicates, lang]);

  const priceBracketFacets = useMemo(() => {
    const scope = crossFilterItems(allFabrics, facetPredicates, 'price');
    return priceBrackets.map((br) => ({
      ...br,
      count: scope.filter((f) => matchesPriceBrackets(f.pricePerGaz, [br.id], priceBrackets)).length,
    }));
  }, [allFabrics, facetPredicates, priceBrackets]);

  const activeOrderMatchCount = orderPickerActive ? allFabrics.length : 0;

  // Final filtered & sorted fabric list
  const filteredFabrics = useMemo(() => {
    const list = crossFilterItems(allFabrics, facetPredicates);
    return list.sort((a, b) => {
      if (orderPickerActive && activeGarment && sortBy === 'featured') {
        const aMatch = (a.suitableGarmentIds || []).includes(activeGarment.id) ? 1 : 0;
        const bMatch = (b.suitableGarmentIds || []).includes(activeGarment.id) ? 1 : 0;
        if (bMatch !== aMatch) return bMatch - aMatch;
      }
      if (sortBy === 'price_low') return a.pricePerGaz - b.pricePerGaz;
      if (sortBy === 'price_high') return b.pricePerGaz - a.pricePerGaz;
      if (sortBy === 'weight_light') return (a.weightGsm || 999) - (b.weightGsm || 999);
      return (b.featured ? 1 : 0) - (a.featured ? 1 : 0);
    });
  }, [allFabrics, facetPredicates, sortBy, orderPickerActive, activeGarment]);

  const drawerActiveFiltersCount =
    selectedPatterns.length +
    selectedSeasons.length +
    selectedColors.length +
    selectedGarmentIds.length +
    selectedPriceBrackets.length;

  const resetAllFilters = () => {
    setSelectedGender('all');
    setSelectedMaterials([]);
    setSelectedPatterns([]);
    setSelectedSeasons([]);
    setSelectedColors([]);
    setSelectedGarmentIds([]);
    setSelectedPriceBrackets([]);
    setOnlyInStock(false);
    setSearchQuery('');
    setSortBy('featured');
  };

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
        onRemove: () => setSelectedGender('all'),
      });
    }

    selectedMaterials.forEach((mat) => {
      pills.push({
        key: `mat-${mat}`,
        label: formatMaterialLabel(mat, lang),
        variant: 'accent',
        onRemove: () => setSelectedMaterials((prev) => prev.filter((m) => m !== mat)),
      });
    });

    selectedGarmentIds.forEach((gid) => {
      const f = garmentFacets.find((g) => g.id === gid);
      pills.push({
        key: `garment-${gid}`,
        label: `${t('For:', 'জন্য:')} ${f?.label || gid}`,
        variant: 'accent',
        onRemove: () => setSelectedGarmentIds((prev) => prev.filter((id) => id !== gid)),
      });
    });

    selectedSeasons.forEach((season) => {
      const f = seasonFacets.find((s) => s.key === season);
      pills.push({
        key: `season-${season}`,
        label: f?.label || formatSeasonLabel(season, undefined, lang),
        onRemove: () => setSelectedSeasons((prev) => prev.filter((s) => s !== season)),
      });
    });

    selectedPatterns.forEach((pat) => {
      const f = patternFacets.find((p) => p.key === pat);
      pills.push({
        key: `pat-${pat}`,
        label: f?.label || pat,
        onRemove: () => setSelectedPatterns((prev) => prev.filter((p) => p !== pat)),
      });
    });

    selectedColors.forEach((hex) => {
      const f = colorFacets.find((c) => c.hex === hex);
      pills.push({
        key: `color-${hex}`,
        label: f?.label || hex,
        colorHex: hex,
        onRemove: () => setSelectedColors((prev) => prev.filter((c) => c !== hex)),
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

    if (onlyInStock) {
      pills.push({
        key: 'in-stock',
        label: t('In Stock Only', 'স্টকে আছে'),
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
    selectedMaterials,
    selectedGarmentIds,
    selectedSeasons,
    selectedPatterns,
    selectedColors,
    selectedPriceBrackets,
    onlyInStock,
    searchQuery,
    garmentFacets,
    seasonFacets,
    patternFacets,
    colorFacets,
    priceBrackets,
    libraries,
    lang,
    t,
  ]);

  // Modal compatible garments (Fabric -> Garment Selection Modal)
  const modalCompatibility = useMemo(
    () => getCompatibleGarmentsForFabric(showGarmentSelectModal, allGarments),
    [showGarmentSelectModal, allGarments]
  );

  const modalCompatibleGarments = modalCompatibility.garments;

  const modalGarmentGenderCounts = useMemo(() => {
    let men = 0;
    let women = 0;
    let kids = 0;
    modalCompatibleGarments.forEach((g) => {
      if (g.gender === 'men') men++;
      else if (g.gender === 'women') women++;
      else if (g.gender === 'kids') kids++;
    });
    return { all: modalCompatibleGarments.length, men, women, kids };
  }, [modalCompatibleGarments]);

  const modalPopulatedGendersCount =
    (modalGarmentGenderCounts.men > 0 ? 1 : 0) +
    (modalGarmentGenderCounts.women > 0 ? 1 : 0) +
    (modalGarmentGenderCounts.kids > 0 ? 1 : 0);

  const showModalGenderTabs = modalPopulatedGendersCount >= 2;
  const showModalSearch = modalCompatibleGarments.length > 4;

  const modalFilteredGarments = useMemo(() => {
    if (!showGarmentSelectModal) return [];
    const q = modalGarmentSearch.trim().toLowerCase();

    return modalCompatibleGarments
      .filter((garment) => {
        if (showModalGenderTabs && modalGenderFilter !== 'all' && garment.gender !== modalGenderFilter) {
          return false;
        }
        if (q) {
          const hit =
            (garment.nameEn || '').toLowerCase().includes(q) ||
            (garment.nameBn || '').toLowerCase().includes(q) ||
            (garment.categoryEn || '').toLowerCase().includes(q) ||
            (garment.categoryBn || '').toLowerCase().includes(q);
          if (!hit) return false;
        }
        return true;
      })
      .sort((a, b) => (b.popular ? 1 : 0) - (a.popular ? 1 : 0));
  }, [
    showGarmentSelectModal,
    modalCompatibleGarments,
    showModalGenderTabs,
    modalGenderFilter,
    modalGarmentSearch,
  ]);

  const handleStartCustomization = (fabric: FabricProduct, garment?: GarmentItem) => {
    const reqGaz = garment?.recommendedFabricGaz || 2.5;
    if (!hasEnoughStockForGaz(fabric, reqGaz)) {
      toast.error(
        t(
          `Not enough stock of "${fabric.nameEn}" for ${garment?.nameEn || 'this garment'} (${reqGaz} Gaz needed).`,
          `${garment?.nameBn || 'এই পোশাকের'} জন্য "${fabric.nameBn}" কাপড়ে পর্যাপ্ত স্টক নেই (${reqGaz} গজ প্রয়োজন)।`
        )
      );
      return;
    }
    setInspectFabric(null);
    setShowGarmentSelectModal(null);
    startOrderWithFabric(fabric, garment);
  };

  const handleSelectFabricForCurrentOrder = (fabric: FabricProduct) => {
    const reqGaz = activeGarment?.recommendedFabricGaz || 2.5;
    if (!isFabricInStock(fabric)) {
      toast.error(t('This fabric is currently out of stock.', 'এই কাপড়টি বর্তমানে স্টকে নেই।'));
      return;
    }
    if (!hasEnoughStockForGaz(fabric, reqGaz)) {
      toast.error(
        t(
          `"${fabric.nameEn}" does not have enough yardage for ${activeGarment?.nameEn || 'this garment'} (${reqGaz} Gaz needed).`,
          `আপনার ${activeGarment?.nameBn || 'পোশাকের'} জন্য "${fabric.nameBn}" কাপড়ে পর্যাপ্ত গজ স্টকে নেই (${reqGaz} গজ প্রয়োজন)।`
        )
      );
      return;
    }
    setInspectFabric(null);
    setShowGarmentSelectModal(null);
    const totalCost = Math.round(reqGaz * fabric.pricePerGaz);
    const formattedTotal = formatBDT(totalCost, { useBanglaNumerals: lang === 'bn' });
    attachFabricToCurrentOrder(fabric);
    toast.success(
      t(
        `Selected "${fabric.nameEn}" (${reqGaz} Gaz · ${formattedTotal}) for your ${activeGarment?.nameEn || 'order'}.`,
        `আপনার ${activeGarment?.nameBn || 'অর্ডার'}-এর জন্য "${fabric.nameBn}" (${reqGaz} গজ · ${formattedTotal}) বাছাই করা হয়েছে।`
      )
    );
  };

  const activeOrderSizeSummary = useMemo(() => {
    if (measurementMethod === 'preset_size') {
      return selectedSizePreset
        ? t(`Standard Size ${selectedSizePreset}`, `স্ট্যান্ডার্ড সাইজ ${selectedSizePreset}`)
        : t('Standard Size', 'স্ট্যান্ডার্ড সাইজ');
    }
    if (measurementMethod === 'reference_sample') {
      return t('Sample Cloth Fit', 'স্যাম্পল পোশাক মাপ');
    }
    if (measurementMethod === 'home_technician') {
      return t('Home Tailor Measurement', 'হোম টেইলার মাপ');
    }
    return t('Manual Tape Fit', 'ম্যানুয়াল মাপ');
  }, [measurementMethod, selectedSizePreset, t]);

  return (
    <div className="space-y-3 sm:space-y-4 pb-28 sm:pb-12">
      {/* Order-Aware Fabric Picker Banner (Shown when opened from Step 3) */}
      {orderPickerActive && activeGarment ? (
        <div className="bg-[#F4F1EA] border border-[#C5CBD4] rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start sm:items-center gap-3.5 min-w-0">
            <OptimizedImage
              src={activeGarment.image}
              alt={activeGarment.nameEn}
              fallbackSrc="/images/garments/panjabi-kurta.jpg"
              className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl object-cover border border-[#DCE0E6] shrink-0"
            />
            <div className="min-w-0">
              <h2 className="text-xl sm:text-2xl font-bold text-[#1E2530] font-serif-title leading-snug">
                {t(
                  `Choose Atelier Fabric for ${activeGarment.nameEn}`,
                  `${activeGarment.nameBn}-এর জন্য অ্যাটেলিয়ার কাপড় বেছে নিন`
                )}
              </h2>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#434C5E] mt-1">
                <span>{activeOrderSizeSummary}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums font-semibold text-[#1E2530]">
                  {activeGarment.recommendedFabricGaz} {t('Gaz required', 'গজ প্রয়োজন')}
                </span>
                <span aria-hidden="true">·</span>
                <span>{t('Your size & design are saved', 'আপনার সাইজ ও ডিজাইন সংরক্ষিত আছে')}</span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <div className="px-3 py-2 rounded-xl bg-[#EFECE6] border border-[#DCE0E6] text-xs font-semibold text-[#1E2530] flex items-center gap-1.5 whitespace-nowrap">
              <span className="font-mono tabular-nums font-bold text-[#2C3A52]">
                {activeOrderMatchCount}
              </span>
              <span>
                {t(
                  `compatible fabrics for ${activeGarment.nameEn}`,
                  `টি উপযোগী কাপড় (${activeGarment.nameBn})`
                )}
              </span>
            </div>

            <button
              type="button"
              onClick={cancelFabricCatalogForOrder}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-[#FCFBF8] hover:bg-[#EFECE6] text-[#1E2530] border border-[#C5CBD4] text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2C3A52]/30"
            >
              <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
              <span>{t('Cancel & Return', 'ফিরে যান')}</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col items-center text-center">
          <div className="max-w-full overflow-hidden">
            <h1
              style={{ ...headingFontStyle, color: headingColor }}
              className="text-[clamp(0.75rem,3.3vw,1.5rem)] lg:text-[28px] font-extrabold text-center leading-snug tracking-tight whitespace-nowrap"
            >
              {t(
                'Pick Your Fabric & Make Your Outfit',
                'আপনার পছন্দের কাপড় বাছাই করে পোশাক বানান'
              )}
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
      )}

      {/* Modern Data-Driven Faceted Filter & Search Controls */}
      <div className="space-y-1 lg:space-y-2">
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-1 sm:gap-1.5 lg:gap-2.5 bg-cream-50 p-1 sm:px-2 sm:py-1 lg:p-2 rounded-xl border border-cream-300 shadow-xs">
          {/* Primary Audience Tabs: Dynamically show only populated categories (All + Men's / Women's / Kids') */}
          <div
            className="flex items-center bg-cream-200 p-0.5 lg:p-1 rounded-lg border border-cream-300 w-full lg:w-auto gap-0.5 lg:gap-1 shrink-0 overflow-x-auto no-scrollbar"
            role="tablist"
            aria-label={t('Filter fabrics by audience', 'লিঙ্গ অনুসারে কাপড় ফিল্টার')}
          >
            <button
              type="button"
              onClick={() => setSelectedGender('all')}
              role="tab"
              aria-selected={selectedGender === 'all'}
              aria-label={t('All fabrics', 'সব কাপড়')}
              className={`flex-1 sm:flex-initial flex items-center justify-center gap-1 lg:gap-1.5 px-2 sm:px-2.5 lg:px-4 py-0.5 lg:h-9 rounded-md text-[11px] sm:text-xs lg:text-[14.5px] leading-tight font-semibold transition-all cursor-pointer min-w-0 whitespace-nowrap focus-visible:ring-2 focus-visible:ring-purple-950/20 ${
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
                type="button"
                onClick={() => setSelectedGender('men')}
                role="tab"
                aria-selected={selectedGender === 'men'}
                aria-label={t("Men's fabrics", 'পুরুষদের কাপড়')}
                className={`flex-1 sm:flex-initial flex items-center justify-center gap-1 lg:gap-1.5 px-2 sm:px-2.5 lg:px-4 py-0.5 lg:h-9 rounded-md text-[11px] sm:text-xs lg:text-[14.5px] leading-tight font-semibold transition-all cursor-pointer min-w-0 whitespace-nowrap focus-visible:ring-2 focus-visible:ring-purple-950/20 ${
                  selectedGender === 'men'
                    ? 'bg-purple-950 text-cream-50 shadow-xs font-bold'
                    : 'text-purple-950 hover:text-purple-900'
                }`}
              >
                <User className={`w-3 h-3 lg:w-4 lg:h-4 shrink-0 hidden sm:inline ${selectedGender === 'men' ? 'text-cream-50' : 'text-purple-950'}`} />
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
                type="button"
                onClick={() => setSelectedGender('women')}
                role="tab"
                aria-selected={selectedGender === 'women'}
                aria-label={t("Women's fabrics", 'নারীদের কাপড়')}
                className={`flex-1 sm:flex-initial flex items-center justify-center gap-1 lg:gap-1.5 px-2 sm:px-2.5 lg:px-4 py-0.5 lg:h-9 rounded-md text-[11px] sm:text-xs lg:text-[14.5px] leading-tight font-semibold transition-all cursor-pointer min-w-0 whitespace-nowrap focus-visible:ring-2 focus-visible:ring-purple-950/20 ${
                  selectedGender === 'women'
                    ? 'bg-purple-950 text-cream-50 shadow-xs font-bold'
                    : 'text-purple-950 hover:text-purple-900'
                }`}
              >
                <Heart
                  className={`w-3 h-3 lg:w-4 lg:h-4 shrink-0 hidden sm:inline ${
                    selectedGender === 'women' ? 'fill-cream-50 text-cream-50' : 'text-purple-950'
                  }`}
                />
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
                type="button"
                onClick={() => setSelectedGender('kids')}
                role="tab"
                aria-selected={selectedGender === 'kids'}
                aria-label={t("Kids' fabrics", 'ছোটদের কাপড়')}
                className={`flex-1 sm:flex-initial flex items-center justify-center gap-1 lg:gap-1.5 px-2 sm:px-2.5 lg:px-4 py-0.5 lg:h-9 rounded-md text-[11px] sm:text-xs lg:text-[14.5px] leading-tight font-semibold transition-all cursor-pointer min-w-0 whitespace-nowrap focus-visible:ring-2 focus-visible:ring-purple-950/20 ${
                  selectedGender === 'kids'
                    ? 'bg-purple-950 text-cream-50 shadow-xs font-bold'
                    : 'text-purple-950 hover:text-purple-900'
                }`}
              >
                <Baby className={`w-3 h-3 lg:w-4 lg:h-4 shrink-0 hidden sm:inline ${selectedGender === 'kids' ? 'text-cream-50' : 'text-purple-950'}`} />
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
          </div>

          {/* Search input, Sort, In-Stock & Faceted Drawer Trigger */}
          <div className="grid grid-cols-[minmax(0,1.4fr)_auto_auto] gap-1 sm:flex sm:flex-nowrap sm:items-center sm:gap-1 lg:gap-2 flex-1 lg:justify-end">
            <div className="relative col-span-3 sm:col-span-1 sm:flex-1 sm:min-w-[150px] lg:max-w-xs xl:max-w-sm">
              <Search className="w-3 h-3 lg:w-4 lg:h-4 text-purple-950/50 absolute left-2 lg:left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                aria-label={tr(lang, 'catalog.searchFabrics')}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t(
                  'Search Giza Cotton, Linen, Silk, Color, Pattern, SKU...',
                  'গিজা কটন, লিনেন, সিল্ক, রঙ, প্যাটার্ন বা SKU খুঁজুন...'
                )}
                className="w-full h-7 lg:h-9 pl-7 lg:pl-8 pr-7 py-0.5 text-xs lg:text-[14px] rounded-lg border border-cream-300 bg-cream-100/50 text-purple-950 placeholder:text-purple-950/50 focus:bg-cream-50 focus:outline-none focus:ring-2 focus:ring-purple-950/20 focus:border-purple-800 transition-colors"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label={tr(lang, 'common.clearSearch')}
                  className="absolute right-1 top-1/2 -translate-y-1/2 text-purple-950/50 hover:text-purple-950 p-1 cursor-pointer"
                >
                  <X className="w-3 h-3 lg:w-3.5 lg:h-3.5" />
                </button>
              )}
            </div>

            {/* Sort By Dropdown */}
            <div className="relative flex items-center min-w-0 w-full sm:w-auto sm:shrink-0">
              <ArrowUpDown className="w-3 h-3 lg:w-3.5 lg:h-3.5 text-purple-950/60 absolute left-1.5 lg:left-2.5 pointer-events-none shrink-0" />
              <select
                aria-label={t('Sort fabrics', 'কাপড় সাজান')}
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as FabricSortBy)}
                className="w-full min-w-0 h-7 lg:h-9 pl-6 lg:pl-8 pr-1.5 lg:pr-3 py-0.5 text-[11px] sm:text-xs lg:text-[14px] font-semibold rounded-lg border border-cream-300 bg-cream-200 hover:bg-cream-300 text-purple-950 focus:outline-none focus:ring-2 focus:ring-purple-950/20 cursor-pointer transition-colors truncate"
              >
                <option value="featured">{t('Featured', 'জনপ্রিয়')}</option>
                <option value="price_low">{t('Price/Gaz: Low to High', 'দাম: কম থেকে বেশি')}</option>
                <option value="price_high">{t('Price/Gaz: High to Low', 'দাম: বেশি থেকে কম')}</option>
                <option value="weight_light">{t('Weight: Lightest First (GSM)', 'হালকা কাপড় আগে (GSM)')}</option>
              </select>
            </div>

            {/* In Stock Only Toggle */}
            <button
              type="button"
              onClick={() => setOnlyInStock((prev) => !prev)}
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

            {/* Collapsible Faceted Drawer Toggle */}
            <button
              type="button"
              onClick={() => setIsFilterPanelOpen((prev) => !prev)}
              aria-expanded={isFilterPanelOpen}
              className={`h-7 lg:h-9 w-full sm:w-auto flex items-center justify-center gap-1 lg:gap-1.5 px-2 lg:px-3 py-0.5 rounded-lg text-[11px] sm:text-xs lg:text-[14px] leading-tight font-semibold border transition-all cursor-pointer whitespace-nowrap min-w-0 sm:shrink-0 ${
                isFilterPanelOpen || drawerActiveFiltersCount > 0
                  ? 'bg-purple-950 text-cream-50 border-purple-950 shadow-xs font-bold'
                  : 'bg-cream-200 text-purple-950 border-cream-300 hover:bg-cream-300'
              }`}
              aria-label={tr(lang, 'common.toggleFilters')}
            >
              <Filter className="w-3 h-3 lg:w-3.5 lg:h-3.5 shrink-0" />
              <span className="sm:hidden truncate">{t('Filters', 'ফিল্টার')}</span>
              <span className="hidden sm:inline">{t('More Filters', 'আরো ফিল্টার')}</span>
              {drawerActiveFiltersCount > 0 && (
                <span className="px-1 lg:px-1.5 py-0.5 rounded-full text-[10px] lg:text-[12px] bg-amber-400 text-purple-950 font-bold shrink-0 tabular-nums leading-none">
                  {drawerActiveFiltersCount}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Dynamic Multi-Select Material Facet Chips (100% Data-Driven with Live Cross-Filtered Counts) */}
        <div
          className="flex items-center gap-1 overflow-x-auto pb-0.5 no-scrollbar text-[11px] sm:text-xs"
          role="group"
          aria-label={tr(lang, 'catalog.filterFabricMaterial')}
        >
          <span className="text-[11px] font-bold text-purple-950/70 uppercase tracking-wide shrink-0 mr-0.5 flex items-center gap-1">
            <SlidersHorizontal className="w-3 h-3" />
            {t('Material:', 'কাপড়:')}
          </span>

          <button
            type="button"
            onClick={() => setSelectedMaterials([])}
            aria-pressed={selectedMaterials.length === 0}
            className={`px-2 py-0.5 rounded-full leading-tight font-semibold shrink-0 cursor-pointer transition-all flex items-center gap-1 ${
              selectedMaterials.length === 0
                ? 'bg-purple-950 text-cream-50 shadow-xs'
                : 'bg-cream-50 text-purple-950 border border-cream-300 hover:bg-cream-200'
            }`}
          >
            <span>{t('All Materials', 'সব কাপড়')}</span>
            <span
              className={`text-[10px] px-1 py-0.5 rounded-full font-bold leading-none ${
                selectedMaterials.length === 0
                  ? 'bg-purple-900 text-cream-50'
                  : 'bg-cream-200 text-purple-950'
              }`}
            >
              {crossFilterItems(allFabrics, facetPredicates, 'material').length}
            </span>
          </button>

          {materialFacets.map((facet) => {
            const isSelected = selectedMaterials.includes(facet.key);
            const isZero = facet.count === 0 && !isSelected;
            return (
              <button
                key={facet.key}
                type="button"
                disabled={isZero}
                onClick={() => setSelectedMaterials((prev) => toggleArrayValue(prev, facet.key))}
                aria-pressed={isSelected}
                className={`px-2 py-0.5 rounded-full leading-tight font-semibold shrink-0 transition-all flex items-center gap-1 ${
                  isSelected
                    ? 'bg-purple-950 text-cream-50 shadow-xs cursor-pointer'
                    : isZero
                    ? 'bg-cream-100 text-purple-950/35 border border-cream-200 cursor-not-allowed'
                    : 'bg-cream-50 text-purple-950 border border-cream-300 hover:bg-cream-200 cursor-pointer'
                }`}
              >
                {isSelected && <Check className="w-3 h-3 shrink-0" />}
                <span>{facet.label}</span>
                <span
                  className={`text-[10px] px-1 py-0.5 rounded-full font-bold leading-none ${
                    isSelected ? 'bg-purple-900 text-cream-50' : 'bg-cream-200 text-purple-950'
                  }`}
                >
                  {facet.count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Collapsible Faceted Filter Panel (Best For Garment, Season, Pattern, Price/Gaz, Colors) */}
        {isFilterPanelOpen && (
          <div className="bg-cream-50 rounded-2xl border border-cream-300 p-3.5 sm:p-4 space-y-4 text-xs shadow-xs animate-fadeIn">
            <div className="flex items-center justify-between border-b border-cream-200 pb-2">
              <span className="font-bold text-purple-950 text-xs uppercase tracking-wider flex items-center gap-1.5">
                <SlidersHorizontal className="w-3.5 h-3.5" />
                {t('Refine Fabric Selection (Multi-Select)', 'একাধিক ফিল্টার দিয়ে কাপড় বাছাই করুন')}
              </span>
              {activeFilterPills.length > 0 && (
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="text-xs text-rose-700 hover:text-rose-900 font-bold flex items-center gap-1 hover:underline cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>{t('Reset All', 'সব রিসেট')}</span>
                </button>
              )}
            </div>

            {/* Row 1: Best For Garment */}
            {garmentFacets.length > 0 && (
              <div>
                <span className="text-purple-950/70 font-bold block mb-1.5 uppercase tracking-wide text-xs">
                  {t('Best For Garment:', 'কোন পোশাকের জন্য উপযোগী:')}
                </span>
                <div className="flex items-center gap-1.5 flex-wrap">
                  {garmentFacets.map((gf) => {
                    const isSelected = selectedGarmentIds.includes(gf.id);
                    const isZero = gf.count === 0 && !isSelected;
                    return (
                      <button
                        key={gf.id}
                        type="button"
                        disabled={isZero}
                        onClick={() => setSelectedGarmentIds((prev) => toggleArrayValue(prev, gf.id))}
                        aria-pressed={isSelected}
                        className={`px-2.5 py-1.5 rounded-lg font-semibold transition-all flex items-center gap-1.5 min-h-[30px] ${
                          isSelected
                            ? 'bg-purple-950 text-cream-50 shadow-2xs cursor-pointer'
                            : isZero
                            ? 'bg-cream-100 text-purple-950/35 border border-cream-200 cursor-not-allowed'
                            : 'bg-cream-100 text-purple-950 border border-cream-300 hover:bg-cream-200 cursor-pointer'
                        }`}
                      >
                        {isSelected && <Check className="w-3 h-3 shrink-0" />}
                        <span>{gf.label}</span>
                        <span
                          className={`text-xs px-1.5 py-0.5 rounded-full font-bold leading-none ${
                            isSelected ? 'bg-purple-900 text-cream-50' : 'bg-cream-200 text-purple-950'
                          }`}
                        >
                          {gf.count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Row 2: Season & Price Range side-by-side */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-cream-200">
              {/* Season / Occasion */}
              {seasonFacets.length > 0 && (
                <div>
                  <span className="text-purple-950/70 font-bold block mb-1.5 uppercase tracking-wide text-xs">
                    {t('Season & Occasion:', 'মৌসুম ও উপলক্ষ:')}
                  </span>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {seasonFacets.map((sf) => {
                      const isSelected = selectedSeasons.includes(sf.key);
                      const isZero = sf.count === 0 && !isSelected;
                      return (
                        <button
                          key={sf.key}
                          type="button"
                          disabled={isZero}
                          onClick={() => setSelectedSeasons((prev) => toggleArrayValue(prev, sf.key))}
                          aria-pressed={isSelected}
                          className={`px-2.5 py-1 rounded-lg font-semibold text-xs transition-colors flex items-center gap-1 min-h-[30px] ${
                            isSelected
                              ? 'bg-purple-950 text-cream-50 font-bold cursor-pointer'
                              : isZero
                              ? 'bg-cream-100 text-purple-950/35 border border-cream-200 cursor-not-allowed'
                              : 'bg-cream-100 text-purple-950 border border-cream-300 hover:bg-cream-200 cursor-pointer'
                          }`}
                        >
                          {isSelected && <Check className="w-3 h-3 shrink-0" />}
                          <span>{sf.label}</span>
                          <span
                            className={`text-xs px-1.5 rounded-full font-bold ${
                              isSelected ? 'bg-purple-900 text-cream-50' : 'bg-cream-200 text-purple-950'
                            }`}
                          >
                            {sf.count}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Dynamic Price Per Gaz Brackets */}
              {priceBracketFacets.length > 0 && (
                <div>
                  <span className="text-purple-950/70 font-bold block mb-1.5 uppercase tracking-wide text-xs">
                    {t('Price per Gaz:', 'প্রতি গজ মূল্য:')}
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
                          className={`px-2.5 py-1 rounded-lg font-semibold text-xs transition-colors flex items-center gap-1 min-h-[30px] ${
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
            </div>

            {/* Row 3: Pattern & Color Swatches */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-cream-200">
              {/* Pattern Multi-Select */}
              {patternFacets.length > 0 && (
                <div>
                  <span className="text-purple-950/70 font-bold block mb-1.5 uppercase tracking-wide text-xs">
                    {t('Pattern & Weave:', 'প্যাটার্ন ও উইভ:')}
                  </span>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {patternFacets.map((pf) => {
                      const isSelected = selectedPatterns.includes(pf.key);
                      const isZero = pf.count === 0 && !isSelected;
                      return (
                        <button
                          key={pf.key}
                          type="button"
                          disabled={isZero}
                          onClick={() => setSelectedPatterns((prev) => toggleArrayValue(prev, pf.key))}
                          aria-pressed={isSelected}
                          className={`px-2.5 py-1 rounded-lg font-semibold text-xs transition-colors flex items-center gap-1 min-h-[30px] ${
                            isSelected
                              ? 'bg-purple-950 text-cream-50 font-bold cursor-pointer'
                              : isZero
                              ? 'bg-cream-100 text-purple-950/35 border border-cream-200 cursor-not-allowed'
                              : 'bg-cream-100 text-purple-950 border border-cream-300 hover:bg-cream-200 cursor-pointer'
                          }`}
                        >
                          {isSelected && <Check className="w-3 h-3 shrink-0" />}
                          <span>{pf.label}</span>
                          <span
                            className={`text-xs px-1.5 rounded-full font-bold ${
                              isSelected ? 'bg-purple-900 text-cream-50' : 'bg-cream-200 text-purple-950'
                            }`}
                          >
                            {pf.count}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* All Available Color Swatches (No 8-item cap, Multi-Select with Live Counts) */}
              {colorFacets.length > 0 && (
                <div>
                  <span className="text-purple-950/70 font-bold block mb-1.5 uppercase tracking-wide text-xs">
                    {t('Color Shades:', 'রঙের শেড:')}
                  </span>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {colorFacets.map((c) => {
                      const isSelected = selectedColors.includes(c.hex);
                      const isZero = c.count === 0 && !isSelected;
                      return (
                        <button
                          key={c.hex}
                          type="button"
                          disabled={isZero}
                          onClick={() => setSelectedColors((prev) => toggleArrayValue(prev, c.hex))}
                          aria-label={`${tr(lang, 'catalog.filterColorPrefix')}: ${c.label}`}
                          aria-pressed={isSelected}
                          title={`${c.label} (${lang === 'bn' ? toBengaliNumerals(c.count) : c.count})`}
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
                          <span className="max-w-[96px] truncate">{c.label}</span>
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
            </div>
          </div>
        )}

        {/* Unified Active Filters Summary & Result Counter Bar (Shown when filters are active or results narrowed) */}
        {(activeFilterPills.length > 0 || filteredFabrics.length !== allFabrics.length) && (
          <ActiveFilterBar
            shownCount={filteredFabrics.length}
            totalCount={allFabrics.length}
            itemLabelEn="fabrics"
            itemLabelBn="টি কাপড়"
            pills={activeFilterPills}
            onResetAll={resetAllFilters}
            t={t}
          />
        )}
      </div>

      {/* Fabric Cards Grid - Responsive CSS Grid with equal height ItemCards */}
      <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-6">
        {filteredFabrics.map((fabric) => {
          const isMatch =
            orderPickerActive &&
            activeGarment &&
            (fabric.suitableGarmentIds || []).includes(activeGarment.id);
          const reqGaz = activeGarment?.recommendedFabricGaz || 2.5;
          const estimatedTotal = Math.round(reqGaz * fabric.pricePerGaz);
          const isCurrentlyChosen =
            orderPickerActive && selectedShopFabric?.id === fabric.id;
          const insufficientForActiveGarment =
            orderPickerActive && isFabricInStock(fabric) && !hasEnoughStockForGaz(fabric, reqGaz);

          return (
            <ItemCard
              key={fabric.id}
              type="fabric"
              item={fabric}
              loading="lazy"
              onInspect={(fab) => setInspectFabric(fab)}
              onAction={(fab) => {
                if (orderPickerActive) {
                  handleSelectFabricForCurrentOrder(fab);
                } else {
                  setShowGarmentSelectModal(fab);
                }
              }}
              actionLabel={
                orderPickerActive
                  ? insufficientForActiveGarment
                    ? t('Low Stock', 'স্টক কম')
                    : isCurrentlyChosen
                    ? t('Selected Cloth', 'বাছাইকৃত কাপড়')
                    : t('Use This Fabric', 'এই কাপড় বাছাই')
                  : undefined
              }
              actionDisabled={insufficientForActiveGarment}
              stockWarningLabel={
                insufficientForActiveGarment
                  ? t(`Needs ${reqGaz} Gaz`, `${reqGaz} গজ প্রয়োজন`)
                  : undefined
              }
              matchNote={isMatch ? t('Best Match', 'সেরা মানানসই') : undefined}
              estimatedTotalLabel={
                orderPickerActive && activeGarment
                  ? `${reqGaz} ${t('Gaz', 'গজ')} · ${formatBDT(estimatedTotal, {
                      useBanglaNumerals: lang === 'bn',
                    })}`
                  : undefined
              }
              isSelected={isCurrentlyChosen}
            />
          );
        })}
      </div>

      {/* Empty State */}
      {filteredFabrics.length === 0 && (
        <EmptyState
          icon={Layers}
          titleEn={
            selectedGender === 'kids' && genderCounts.kids === 0
              ? tr('en', 'catalog.noKidsFabricsTitle')
              : 'No fabrics matched your criteria'
          }
          titleBn={
            selectedGender === 'kids' && genderCounts.kids === 0
              ? tr('bn', 'catalog.noKidsFabricsTitle')
              : 'কোনো কাপড় পাওয়া যায়নি'
          }
          descriptionEn={
            selectedGender === 'kids' && genderCounts.kids === 0
              ? tr('en', 'catalog.noKidsFabricsDesc')
              : 'Try removing a filter chip or searching for cotton, linen, silk, twill, or stripe.'
          }
          descriptionBn={
            selectedGender === 'kids' && genderCounts.kids === 0
              ? tr('bn', 'catalog.noKidsFabricsDesc')
              : 'কিছু ফিল্টার বাদ দিয়ে অথবা সুতি, লিনেন, সিল্ক বা টুইল লিখে অনুসন্ধান করুন।'
          }
          actionText={
            selectedGender === 'kids' && genderCounts.kids === 0
              ? t('Show All Fabrics', 'সব কাপড় দেখুন')
              : t('Reset All Filters', 'সব ফিল্টার রিসেট')
          }
          onAction={resetAllFilters}
        />
      )}

      {/* Fabric Detail Modal (Quick View & Texture Zoom) */}
      {inspectFabric && (() => {
        const inspectReqGaz = activeGarment?.recommendedFabricGaz || 2.5;
        const inspectHasEnoughStock = orderPickerActive
          ? hasEnoughStockForGaz(inspectFabric, inspectReqGaz)
          : isFabricInStock(inspectFabric);
        const hasDistinctSwatch = Boolean(
          inspectFabric.swatchImage && inspectFabric.swatchImage !== inspectFabric.image
        );

        return (
        <ModalShell
          onClose={() => setInspectFabric(null)}
          maxWidthClass="max-w-2xl"
          backdropClassName="modal-backdrop-dorji"
          panelClassName="bg-[#FCFBF8] text-[#1E2530] border-[#C5CBD4]"
          headerClassName="bg-[#EFECE6] text-[#1E2530] border-[#DCE0E6]"
          footerClassName="bg-[#F6F4EF] border-[#DCE0E6]"
          closeButtonClassName="text-[#434C5E] hover:text-[#1E2530] hover:bg-[#DCE0E6]"
          icon={<span className="w-2.5 h-2.5 rounded-full bg-[#2C3A52] inline-block mt-2" />}
          title={<span className="font-serif-title">{t(inspectFabric.nameEn, inspectFabric.nameBn)}</span>}
          bodyClassName="p-4 sm:p-6 space-y-5"
          footer={
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
              <div>
                <span className="text-xs text-purple-950/70 block">
                  {orderPickerActive && activeGarment
                    ? t(
                        `Price per Gaz · Est. ${inspectReqGaz} Gaz Total`,
                        `প্রতি গজ · আনুমানিক ${inspectReqGaz} গজ মোট`
                      )
                    : t('Price per Gaz', 'প্রতি গজ মূল্য')}
                </span>
                <div className="flex items-baseline gap-2 flex-wrap">
                  <span className="text-xl sm:text-2xl font-black text-purple-950 font-mono tabular-nums">
                    {formatBDT(inspectFabric.pricePerGaz, { useBanglaNumerals: lang === 'bn' })}
                  </span>
                  {orderPickerActive && activeGarment && (
                    <span className="text-sm font-bold text-[#2C3A52] font-mono tabular-nums">
                      ({formatBDT(Math.round(inspectReqGaz * inspectFabric.pricePerGaz), { useBanglaNumerals: lang === 'bn' })})
                    </span>
                  )}
                </div>
              </div>

              <button
                type="button"
                disabled={!inspectHasEnoughStock}
                onClick={() => {
                  const fab = inspectFabric;
                  setInspectFabric(null);
                  if (orderPickerActive) {
                    handleSelectFabricForCurrentOrder(fab);
                  } else {
                    setShowGarmentSelectModal(fab);
                  }
                }}
                className="px-6 py-2.5 bg-[#2C3A52] hover:bg-[#1F2A3D] disabled:opacity-50 disabled:cursor-not-allowed text-[#FCFBF8] rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-xs whitespace-nowrap"
              >
                <Scissors className="w-4 h-4" />
                <span>
                  {!inspectHasEnoughStock && orderPickerActive
                    ? t(`Insufficient Stock (${inspectReqGaz} Gaz needed)`, `পর্যাপ্ত স্টক নেই (${inspectReqGaz} গজ প্রয়োজন)`)
                    : orderPickerActive && activeGarment
                    ? t(`Use for ${activeGarment.nameEn}`, `${activeGarment.nameBn}-এ এই কাপড় নিন`)
                    : t('Tailor with this Fabric', 'এই কাপড় দিয়ে সেলাই করুন')}
                </span>
                {inspectHasEnoughStock && <ArrowRight className="w-4 h-4" />}
              </button>
            </div>
          }
        >
          {/* Show single clean hero texture image when swatchImage matches image; side-by-side only when distinct */}
          {hasDistinctSwatch ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="relative h-48 rounded-xl overflow-hidden border border-cream-300">
                <OptimizedImage
                  src={inspectFabric.image}
                  alt={`${inspectFabric.nameEn} - Macro Texture Swatch`}
                  fallbackSrc="/images/fabrics/giza-egyptian-cotton.jpg"
                  loading="lazy"
                  className="w-full h-full object-cover"
                />
                <span className="absolute bottom-2 left-2 px-2 py-0.5 bg-purple-950/85 text-cream-50 text-xs rounded font-bold">
                  {t('Fabric Texture Macro', 'ফেব্রিক ম্যাক্রো টেক্সচার')}
                </span>
              </div>
              <div className="relative h-48 rounded-xl overflow-hidden border border-cream-300">
                <OptimizedImage
                  src={inspectFabric.swatchImage}
                  alt={`${inspectFabric.nameEn} - Drape & Weave Swatch`}
                  fallbackSrc="/images/fabrics/giza-egyptian-cotton.jpg"
                  loading="lazy"
                  className="w-full h-full object-cover"
                />
                <span className="absolute bottom-2 left-2 px-2 py-0.5 bg-purple-950/85 text-cream-50 text-xs rounded font-bold">
                  {t('Weave & Draping View', 'উইভ ও ড্রাপিং ভিউ')}
                </span>
              </div>
            </div>
          ) : (
            <div className="relative h-52 sm:h-60 rounded-xl overflow-hidden border border-cream-300">
              <OptimizedImage
                src={inspectFabric.image}
                alt={`${t(inspectFabric.nameEn, inspectFabric.nameBn)} - ${tr(lang, 'card.fabricTextureSuffix')}`}
                fallbackSrc="/images/fabrics/giza-egyptian-cotton.jpg"
                loading="lazy"
                className="w-full h-full object-cover"
              />
              <span className="absolute bottom-2 left-2 px-2 py-0.5 bg-purple-950/85 text-cream-50 text-xs rounded font-bold">
                {t('Fabric Texture & Weave', 'কাপড়ের টেক্সচার ও উইভ')}
              </span>
            </div>
          )}

          {/* Description */}
          <div>
            <h4 className="text-xs font-bold text-purple-950/70 uppercase tracking-wider mb-1">
              {t('Fabric Overview', 'কাপড়ের বিস্তারিত')}
            </h4>
            <p className="text-sm text-purple-950 leading-relaxed">
              {t(inspectFabric.descriptionEn, inspectFabric.descriptionBn)}
            </p>
          </div>

          {/* Technical Spec Table */}
          <div className="border border-cream-300 rounded-xl overflow-hidden text-xs">
            <div className="grid grid-cols-2 p-2.5 bg-cream-200/60 border-b border-cream-300">
              <span className="text-purple-950/70">{t('Material Composition', 'উপাদান:')}</span>
              <span className="font-bold text-purple-950">
                {translateFabricDescriptor(inspectFabric.materialComposition, lang)}
              </span>
            </div>
            <div className="grid grid-cols-2 p-2.5 border-b border-cream-300">
              <span className="text-purple-950/70">{t('Pattern & Weave', 'প্যাটার্ন:')}</span>
              <span className="font-bold text-purple-950">
                {formatPatternLabel(inspectFabric.pattern, inspectFabric.patternBn, lang)}
              </span>
            </div>
            <div className="grid grid-cols-2 p-2.5 bg-cream-200/60 border-b border-cream-300">
              <span className="text-purple-950/70">{t('Weight & Yarn Count', 'ওজন ও সুতা:')}</span>
              <span className="font-bold text-purple-950 tabular-nums">
                {lang === 'bn' ? toBengaliNumerals(inspectFabric.weightGsm) : inspectFabric.weightGsm}{' '}
                {tr(lang, 'unit.gsm')} ({translateFabricDescriptor(inspectFabric.yarnCount, lang)})
              </span>
            </div>
            <div className="grid grid-cols-2 p-2.5 border-b border-cream-300">
              <span className="text-purple-950/70">{t('Season & Transparency', 'মৌসুম ও স্বচ্ছতা:')}</span>
              <span className="font-bold text-purple-950">
                {formatSeasonLabel(inspectFabric.season, inspectFabric.seasonBn, lang)} • {formatOpacityLabel(inspectFabric.opacity, lang)}
              </span>
            </div>
            <div className="grid grid-cols-2 p-2.5 bg-cream-200/60 border-b border-cream-300">
              <span className="text-purple-950/70">{t('Availability', 'প্রাপ্যতা:')}</span>
              {(() => {
                const status = getFabricAvailabilityStatus(inspectFabric.inStock, inspectFabric.stockGaz);
                return (
                  <span className={`font-bold ${status.textClass}`}>
                    {t(status.labelEn, status.labelBn)}
                  </span>
                );
              })()}
            </div>
            <div className="grid grid-cols-2 p-2.5">
              <span className="text-purple-950/70">{t('Wash & Care', 'পরিচর্যা ও ওয়াশ:')}</span>
              <span className="font-bold text-purple-950">
                {t(inspectFabric.washCareEn, inspectFabric.washCareBn)}
              </span>
            </div>
          </div>
        </ModalShell>
        );
      })()}

      {/* Garment Selection Modal (Choose which garment to tailor with this fabric) — Enhanced with Faceted Filters */}
      {showGarmentSelectModal && (
        <ModalShell
          onClose={() => setShowGarmentSelectModal(null)}
          maxWidthClass="max-w-2xl"
          backdropClassName="modal-backdrop-dorji"
          panelClassName="bg-[#FCFBF8] text-[#1E2530] border-[#C5CBD4]"
          headerClassName="bg-[#EFECE6] text-[#1E2530] border-[#DCE0E6]"
          closeButtonClassName="text-[#434C5E] hover:text-[#1E2530] hover:bg-[#DCE0E6]"
          title={
            <span className="font-serif-title">
              {t('Tailoring with', 'বাছাইকৃত কাপড়:')} {t(showGarmentSelectModal.nameEn, showGarmentSelectModal.nameBn)}
            </span>
          }
          subtitle={
            <span className="text-[#2C3A52] font-bold uppercase tracking-wide text-xs">
              {t('Step 2: Choose Garment to Tailor', 'ধাপ ২: পোশাক নির্বাচন করুন')}
            </span>
          }
          bodyClassName="p-4 sm:p-5 space-y-4"
        >
              <p className="text-sm text-purple-950/80">
                {modalCompatibility.isRestricted
                  ? t(
                      'Showing cloth types suited for this fabric. Estimated stitching + fabric total is calculated automatically.',
                      'এই কাপড়ের জন্য উপযোগী পোশাকগুলো দেখানো হচ্ছে। সেলাই চার্জ ও প্রয়োজনীয় কাপড়ের মোট আনুমানিক মূল্য স্বয়ংক্রিয়ভাবে হিসাব করা আছে।'
                    )
                  : t(
                      'Select the cloth type you want our master tailors to craft using this fabric. Estimated stitching + fabric total is calculated automatically.',
                      'এই কাপড় দিয়ে যে পোশাকটি তৈরি করতে চান তা নির্বাচন করুন। সেলাই চার্জ ও প্রয়োজনীয় কাপড়ের মোট আনুমানিক মূল্য স্বয়ংক্রিয়ভাবে হিসাব করা আছে।'
                    )}
              </p>

              {/* Modal Filter Controls: Gender tabs only when 2+ genders exist; search only when >4 cloth types */}
              {(showModalGenderTabs || showModalSearch) && (
                <div className="space-y-2.5 bg-cream-100/70 p-3 rounded-xl border border-cream-300">
                  {showModalGenderTabs && (
                    <div className="flex items-center gap-1 bg-cream-200 p-1 rounded-lg border border-cream-300 text-xs">
                      {(
                        [
                          { id: 'all' as const, label: t('All', 'সব'), count: modalGarmentGenderCounts.all },
                          { id: 'men' as const, label: t("Men's", 'পুরুষ'), count: modalGarmentGenderCounts.men },
                          { id: 'women' as const, label: t("Women's", 'নারী'), count: modalGarmentGenderCounts.women },
                          { id: 'kids' as const, label: t("Kids'", 'ছোটদের'), count: modalGarmentGenderCounts.kids },
                        ].filter((tab) => tab.id === 'all' || tab.count > 0)
                      ).map((tab) => {
                        const active = modalGenderFilter === tab.id;
                        return (
                          <button
                            key={tab.id}
                            type="button"
                            onClick={() => setModalGenderFilter(tab.id)}
                            className={`flex-1 flex items-center justify-center gap-1 px-2 py-1.5 rounded-md font-semibold transition-all cursor-pointer min-w-0 ${
                              active
                                ? 'bg-purple-950 text-cream-50 font-bold shadow-2xs'
                                : 'text-purple-950 hover:bg-cream-300/60'
                            }`}
                          >
                            <span className="truncate">{tab.label}</span>
                            <span
                              className={`text-xs px-1.5 rounded-full font-bold tabular-nums ${
                                active ? 'bg-purple-900 text-cream-50' : 'bg-cream-300 text-purple-950'
                              }`}
                            >
                              {tab.count}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {showModalSearch && (
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-purple-950/50 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={modalGarmentSearch}
                        onChange={(e) => setModalGarmentSearch(e.target.value)}
                        placeholder={t('Filter cloth types by name...', 'পোশাকের নাম দিয়ে খুঁজুন...')}
                        className="w-full h-9 pl-8 pr-7 text-sm rounded-lg border border-cream-300 bg-cream-50 text-purple-950 focus:outline-none focus:ring-2 focus:ring-purple-950/20"
                      />
                      {modalGarmentSearch && (
                        <button
                          type="button"
                          onClick={() => setModalGarmentSearch('')}
                          className="absolute right-2 top-1/2 -translate-y-1/2 text-purple-950/50 hover:text-purple-950 cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}

              {modalFilteredGarments.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {modalFilteredGarments.map((garment) => {
                    const reqGaz = garment.recommendedFabricGaz || 2.5;
                    const enoughStock = hasEnoughStockForGaz(showGarmentSelectModal, reqGaz);
                    const totalEstFabricCost = Math.round(reqGaz * showGarmentSelectModal.pricePerGaz);
                    const combinedTotal = garment.basePrice + totalEstFabricCost;

                    return (
                      <button
                        key={garment.id}
                        type="button"
                        disabled={!enoughStock}
                        onClick={() => handleStartCustomization(showGarmentSelectModal, garment)}
                        className={`p-3.5 rounded-xl border text-left transition-all flex flex-col justify-between group focus-visible:ring-2 focus-visible:ring-purple-950 ${
                          !enoughStock
                            ? 'border-cream-300 bg-cream-100/60 opacity-60 cursor-not-allowed'
                            : 'border-cream-300 bg-cream-50 hover:border-purple-900 hover:bg-cream-100 cursor-pointer'
                        }`}
                      >
                        <div className="flex items-start gap-3 mb-2">
                          <OptimizedImage
                            src={garment.image}
                            alt={garment.nameEn}
                            loading="lazy"
                            className="w-12 h-12 rounded-lg object-cover border border-cream-300 shrink-0"
                          />
                          <div className="min-w-0 flex-1">
                            <h4 className="font-bold text-sm text-purple-950 group-hover:text-purple-800 transition-colors leading-snug">
                              {t(garment.nameEn, garment.nameBn)}
                            </h4>
                            <span className="text-xs text-purple-950/70 block">
                              {t(garment.categoryEn, garment.categoryBn)}
                            </span>
                            {!enoughStock && (
                              <span className="block mt-0.5 text-xs font-bold text-amber-800">
                                {t(`Insufficient fabric (${reqGaz} Gaz needed)`, `পর্যাপ্ত কাপড় নেই (${reqGaz} গজ প্রয়োজন)`)}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="pt-2 border-t border-cream-300 space-y-1 text-xs">
                          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-purple-950/75 font-mono tabular-nums">
                            <span className="whitespace-nowrap">
                              {reqGaz} {t('Gaz', 'গজ')} ({formatBDT(totalEstFabricCost, { useBanglaNumerals: lang === 'bn' })})
                            </span>
                            <span className="whitespace-nowrap">
                              + {t('Stitch', 'সেলাই')} {formatBDT(garment.basePrice, { useBanglaNumerals: lang === 'bn' })}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-2 font-bold text-purple-950 font-mono tabular-nums">
                            <span className="font-sans text-xs truncate">{t('Est. Total', 'আনুমানিক মোট')}</span>
                            <span className="text-sm shrink-0 whitespace-nowrap">
                              {formatBDT(combinedTotal, { useBanglaNumerals: lang === 'bn' })}
                            </span>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="text-center py-8 bg-cream-100/60 rounded-xl border border-cream-300 space-y-2">
                  <p className="text-xs font-semibold text-purple-950/80">
                    {t('No cloth types match this filter.', 'এই ফিল্টারে কোনো পোশাক পাওয়া যায়নি।')}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setModalGenderFilter('all');
                      setModalGarmentSearch('');
                    }}
                    className="text-xs font-bold text-purple-950 underline cursor-pointer"
                  >
                    {t('Show all compatible cloth types', 'সব উপযোগী পোশাক দেখুন')}
                  </button>
                </div>
              )}
        </ModalShell>
      )}
    </div>
  );
};
