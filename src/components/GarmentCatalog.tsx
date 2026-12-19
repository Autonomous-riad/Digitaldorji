import React, { useState, useMemo, useEffect, useRef } from 'react';
import { useTailor } from '../context/TailorContext';
import { useRouter } from '../context/RouterContext';
import { GarmentItem, GenderCategory } from '../types/tailor';
import { consumeModalPopstate } from '../utils/modalStack';
import {
  buildDynamicPriceBrackets,
  countFacetValues,
  crossFilterItems,
  matchesPriceBrackets,
  parseCsvParam,
  toggleArrayValue,
} from '../utils/facetedFilter';
import { ActiveFilterBar, ActiveFilterPill } from './common/ActiveFilterBar';
import {
  Scissors,
  Search,
  Ruler,
  Heart,
  User,
  Baby,
  X,
  ArrowUpDown,
  Check,
  SlidersHorizontal,
  Filter,
  Sparkles,
  Clock,
} from 'lucide-react';
import { MeasurementGuideModal } from './MeasurementGuideModal';
import { EmptyState } from './common/EmptyState';
import { ItemCard } from './common/ItemCard';

type TailoringGenderFilter = 'all' | GenderCategory;
type TailoringSortBy = 'popular' | 'price_asc' | 'price_desc' | 'fastest';

interface CategoryFacet {
  key: string;
  labelEn: string;
  labelBn: string;
  count: number;
}

function normalizeCategoryKey(categoryEn?: string, categoryBn?: string): string {
  return (categoryEn || categoryBn || 'other').toLowerCase().trim();
}

export const GarmentCatalog: React.FC = () => {
  const { t, lang, startOrderWithGarment, garments } = useTailor();
  const { replaceUrl } = useRouter();

  const getInitialParams = () => {
    if (typeof window === 'undefined') return new URLSearchParams();
    return new URLSearchParams(window.location.search);
  };

  const initialParams = getInitialParams();
  const rawGender = (initialParams.get('gender') || 'all').toLowerCase();
  const [selectedGender, setSelectedGender] = useState<TailoringGenderFilter>(
    rawGender === 'men' || rawGender === 'women' || rawGender === 'kids' ? rawGender : 'all'
  );
  const [selectedCategories, setSelectedCategories] = useState<string[]>(() =>
    parseCsvParam(initialParams, ['categories', 'category'], true)
  );
  const [selectedPriceBrackets, setSelectedPriceBrackets] = useState<string[]>(() =>
    parseCsvParam(initialParams, ['prices', 'price'])
  );
  const [selectedDays, setSelectedDays] = useState<string[]>(() =>
    parseCsvParam(initialParams, ['days'])
  );
  const [onlyPopular, setOnlyPopular] = useState<boolean>(
    initialParams.get('popular') === 'true' || initialParams.get('popular') === '1'
  );
  const [searchQuery, setSearchQuery] = useState<string>(
    initialParams.get('q') || initialParams.get('search') || ''
  );
  const [sortBy, setSortBy] = useState<TailoringSortBy>(() => {
    const s = initialParams.get('sort') || 'popular';
    return s === 'price_asc' || s === 'price_desc' || s === 'fastest' ? s : 'popular';
  });
  const [isFilterPanelOpen, setIsFilterPanelOpen] = useState<boolean>(false);
  const [isGuideOpen, setIsGuideOpen] = useState<boolean>(false);

  // Sync state with browser back/forward navigation
  useEffect(() => {
    const handlePopState = (event: PopStateEvent) => {
      if (consumeModalPopstate(event)) return;
      if (window.location.pathname !== '/catalog') return;
      const params = new URLSearchParams(window.location.search);
      const g = (params.get('gender') || 'all').toLowerCase();
      setSelectedGender(g === 'men' || g === 'women' || g === 'kids' ? g : 'all');
      setSelectedCategories(parseCsvParam(params, ['categories', 'category'], true));
      setSelectedPriceBrackets(parseCsvParam(params, ['prices', 'price']));
      setSelectedDays(parseCsvParam(params, ['days']));
      setOnlyPopular(params.get('popular') === 'true' || params.get('popular') === '1');
      setSearchQuery(params.get('q') || params.get('search') || '');
      const s = params.get('sort') || 'popular';
      setSortBy(s === 'price_asc' || s === 'price_desc' || s === 'fastest' ? s : 'popular');
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Debounced URL query synchronization (only when on /catalog route)
  const syncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (typeof window === 'undefined' || window.location.pathname !== '/catalog') return;
    if (syncTimerRef.current) clearTimeout(syncTimerRef.current);

    syncTimerRef.current = setTimeout(() => {
      const params = new URLSearchParams();
      if (selectedGender !== 'all') params.set('gender', selectedGender);
      if (selectedCategories.length > 0) params.set('categories', selectedCategories.join(','));
      if (selectedPriceBrackets.length > 0) params.set('prices', selectedPriceBrackets.join(','));
      if (selectedDays.length > 0) params.set('days', selectedDays.join(','));
      if (onlyPopular) params.set('popular', 'true');
      if (searchQuery.trim()) params.set('q', searchQuery.trim());
      if (sortBy !== 'popular') params.set('sort', sortBy);

      const qs = params.toString();
      const targetUrl = qs ? `/catalog?${qs}` : '/catalog';
      const currentFullUrl = `${window.location.pathname}${window.location.search}`;
      if (targetUrl !== currentFullUrl) {
        replaceUrl(targetUrl);
      }
    }, 200);

    return () => {
      if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
    };
  }, [
    selectedGender,
    selectedCategories,
    selectedPriceBrackets,
    selectedDays,
    onlyPopular,
    searchQuery,
    sortBy,
    replaceUrl,
  ]);

  const allGarments = garments || [];

  // Dynamic Tailoring Fee price brackets built from catalog basePrice
  const priceBrackets = useMemo(
    () => buildDynamicPriceBrackets(allGarments.map((g) => g.basePrice)),
    [allGarments]
  );

  // Facet predicates for cross-filtering
  const facetPredicates = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return {
      gender: (item: GarmentItem) =>
        selectedGender === 'all' || item.gender === selectedGender,
      category: (item: GarmentItem) =>
        selectedCategories.length === 0 ||
        selectedCategories.includes(normalizeCategoryKey(item.categoryEn, item.categoryBn)),
      price: (item: GarmentItem) =>
        matchesPriceBrackets(item.basePrice, selectedPriceBrackets, priceBrackets),
      days: (item: GarmentItem) =>
        selectedDays.length === 0 || selectedDays.includes(String(item.standardDays)),
      popular: (item: GarmentItem) => !onlyPopular || Boolean(item.popular),
      search: (item: GarmentItem) => {
        if (!q) return true;
        return (
          (item.nameEn || '').toLowerCase().includes(q) ||
          (item.nameBn || '').toLowerCase().includes(q) ||
          (item.categoryEn || '').toLowerCase().includes(q) ||
          (item.categoryBn || '').toLowerCase().includes(q) ||
          (item.descriptionEn || '').toLowerCase().includes(q) ||
          (item.descriptionBn || '').toLowerCase().includes(q)
        );
      },
    };
  }, [
    selectedGender,
    selectedCategories,
    selectedPriceBrackets,
    priceBrackets,
    selectedDays,
    onlyPopular,
    searchQuery,
  ]);

  // Live gender counts derived directly from catalog data
  const genderCounts = useMemo(() => {
    let men = 0;
    let women = 0;
    let kids = 0;
    allGarments.forEach((g) => {
      if (g.gender === 'men') men++;
      else if (g.gender === 'women') women++;
      else if (g.gender === 'kids') kids++;
    });
    return { all: allGarments.length, men, women, kids };
  }, [allGarments]);

  // Cross-filtered Category facets scoped to active gender + other active facets
  const categoryFacets = useMemo<CategoryFacet[]>(() => {
    const scope = crossFilterItems(allGarments, facetPredicates, 'category');
    const counts = countFacetValues(scope, (item) => [
      normalizeCategoryKey(item.categoryEn, item.categoryBn),
    ]);

    const genderScoped = allGarments.filter(
      (item) => selectedGender === 'all' || item.gender === selectedGender
    );

    const map = new Map<string, CategoryFacet>();
    genderScoped.forEach((item) => {
      const key = normalizeCategoryKey(item.categoryEn, item.categoryBn);
      if (!map.has(key)) {
        map.set(key, {
          key,
          labelEn: item.categoryEn || 'Other',
          labelBn: item.categoryBn || item.categoryEn || 'অন্যান্য',
          count: counts.get(key) || 0,
        });
      }
    });

    return Array.from(map.values()).sort(
      (a, b) => b.count - a.count || a.labelEn.localeCompare(b.labelEn)
    );
  }, [allGarments, facetPredicates, selectedGender]);

  // Cross-filtered Tailoring Fee brackets
  const priceBracketFacets = useMemo(() => {
    const scope = crossFilterItems(allGarments, facetPredicates, 'price');
    return priceBrackets.map((br) => ({
      ...br,
      count: scope.filter((item) => matchesPriceBrackets(item.basePrice, [br.id], priceBrackets))
        .length,
    }));
  }, [allGarments, facetPredicates, priceBrackets]);

  // Cross-filtered Delivery Turnaround (standardDays) facets
  const daysFacets = useMemo(() => {
    const scope = crossFilterItems(allGarments, facetPredicates, 'days');
    const counts = countFacetValues(scope, (item) => [String(item.standardDays)]);
    const allDayVals = Array.from(
      new Set(allGarments.map((g) => g.standardDays).filter((d) => Number.isFinite(d)))
    ).sort((a, b) => a - b);

    return allDayVals.map((days) => ({
      key: String(days),
      days,
      count: counts.get(String(days)) || 0,
    }));
  }, [allGarments, facetPredicates]);

  // Cross-filtered Popular Picks count
  const popularCount = useMemo(() => {
    const scope = crossFilterItems(allGarments, facetPredicates, 'popular');
    return scope.filter((item) => Boolean(item.popular)).length;
  }, [allGarments, facetPredicates]);

  // Final filtered & sorted garments
  const filteredGarments = useMemo(() => {
    return crossFilterItems(allGarments, facetPredicates).sort((a, b) => {
      if (sortBy === 'price_asc') return a.basePrice - b.basePrice;
      if (sortBy === 'price_desc') return b.basePrice - a.basePrice;
      if (sortBy === 'fastest') return a.standardDays - b.standardDays || a.basePrice - b.basePrice;
      return (b.popular ? 1 : 0) - (a.popular ? 1 : 0);
    });
  }, [allGarments, facetPredicates, sortBy]);

  const handleSelectGender = (gender: TailoringGenderFilter) => {
    setSelectedGender(gender);
    setSelectedCategories([]);
  };

  const toggleCategory = (catKey: string) => {
    setSelectedCategories((prev) => toggleArrayValue(prev, catKey));
  };

  const resetAllFilters = () => {
    setSelectedGender('all');
    setSelectedCategories([]);
    setSelectedPriceBrackets([]);
    setSelectedDays([]);
    setOnlyPopular(false);
    setSearchQuery('');
    setSortBy('popular');
  };

  const drawerActiveCount =
    selectedPriceBrackets.length + selectedDays.length + (onlyPopular ? 1 : 0);

  const getCategoryLabel = (key: string) => {
    const facet = categoryFacets.find((f) => f.key === key);
    if (facet) return lang === 'bn' ? facet.labelBn : facet.labelEn;
    const match = allGarments.find((g) => normalizeCategoryKey(g.categoryEn, g.categoryBn) === key);
    return match ? (lang === 'bn' ? match.categoryBn : match.categoryEn) : key;
  };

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

    selectedCategories.forEach((catKey) => {
      pills.push({
        key: `cat-${catKey}`,
        label: getCategoryLabel(catKey),
        variant: 'accent',
        onRemove: () => toggleCategory(catKey),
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

    selectedDays.forEach((d) => {
      pills.push({
        key: `days-${d}`,
        label: t(`${d} Days Delivery`, `${d} দিনে ডেলিভারি`),
        onRemove: () => setSelectedDays((prev) => prev.filter((val) => val !== d)),
      });
    });

    if (onlyPopular) {
      pills.push({
        key: 'popular',
        label: t('Popular Picks', 'জনপ্রিয় পছন্দ'),
        variant: 'emerald',
        onRemove: () => setOnlyPopular(false),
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
    selectedPriceBrackets,
    selectedDays,
    onlyPopular,
    searchQuery,
    priceBrackets,
    lang,
    t,
    categoryFacets,
    allGarments,
  ]);

  return (
    <div className="space-y-6 sm:space-y-8 pb-12">
      {/* Filter and Search Bar */}
      <div className="space-y-2">
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-1.5 sm:gap-2 bg-cream-50 p-1.5 sm:px-3 sm:py-2 rounded-xl border border-cream-300 shadow-xs">
          {/* Primary Gender Tabs: All, Men's, Women's, Kids' */}
          <div
            className="flex items-center bg-cream-200 p-0.5 rounded-lg border border-cream-300 w-full lg:w-auto gap-0.5 shrink-0 overflow-x-auto no-scrollbar"
            role="tablist"
            aria-label="লিঙ্গ অনুসারে পোশাক ফিল্টার"
          >
            <button
              onClick={() => handleSelectGender('all')}
              role="tab"
              aria-selected={selectedGender === 'all'}
              aria-label="সব পোশাক (All garments)"
              className={`flex-auto sm:flex-initial flex items-center justify-center gap-1 px-2 sm:px-2.5 py-1 rounded-md text-[11px] sm:text-xs font-semibold transition-all cursor-pointer min-w-0 min-h-[34px] sm:min-h-[32px] whitespace-nowrap focus-visible:ring-2 focus-visible:ring-purple-950/20 ${
                selectedGender === 'all'
                  ? 'bg-purple-950 text-cream-50 shadow-xs font-bold'
                  : 'text-purple-950 hover:text-purple-900'
              }`}
            >
              <span className="whitespace-nowrap">{t('All', 'সব')}</span>
              <span
                className={`text-[10px] px-1 py-0.5 rounded-full font-bold shrink-0 tabular-nums leading-none ${
                  selectedGender === 'all' ? 'bg-purple-900 text-cream-50' : 'bg-cream-300 text-purple-950'
                }`}
              >
                {genderCounts.all}
              </span>
            </button>

            <button
              onClick={() => handleSelectGender('men')}
              role="tab"
              aria-selected={selectedGender === 'men'}
              aria-label="পুরুষদের পোশাক (Men garments)"
              className={`flex-auto sm:flex-initial flex items-center justify-center gap-1 px-2 sm:px-2.5 py-1 rounded-md text-[11px] sm:text-xs font-semibold transition-all cursor-pointer min-w-0 min-h-[34px] sm:min-h-[32px] whitespace-nowrap focus-visible:ring-2 focus-visible:ring-purple-950/20 ${
                selectedGender === 'men'
                  ? 'bg-purple-950 text-cream-50 shadow-xs font-bold'
                  : 'text-purple-950 hover:text-purple-900'
              }`}
            >
              <User className={`w-3 h-3 shrink-0 hidden sm:inline ${selectedGender === 'men' ? 'text-cream-50' : 'text-purple-950'}`} />
              <span className="whitespace-nowrap">{t("Men's", 'পুরুষ')}</span>
              <span
                className={`text-[10px] px-1 py-0.5 rounded-full font-bold shrink-0 tabular-nums leading-none ${
                  selectedGender === 'men' ? 'bg-purple-900 text-cream-50' : 'bg-cream-300 text-purple-950'
                }`}
              >
                {genderCounts.men}
              </span>
            </button>

            <button
              onClick={() => handleSelectGender('women')}
              role="tab"
              aria-selected={selectedGender === 'women'}
              aria-label="মহিলাদের পোশাক (Women garments)"
              className={`flex-auto sm:flex-initial flex items-center justify-center gap-1 px-2 sm:px-2.5 py-1 rounded-md text-[11px] sm:text-xs font-semibold transition-all cursor-pointer min-w-0 min-h-[34px] sm:min-h-[32px] whitespace-nowrap focus-visible:ring-2 focus-visible:ring-purple-950/20 ${
                selectedGender === 'women'
                  ? 'bg-purple-950 text-cream-50 shadow-xs font-bold'
                  : 'text-purple-950 hover:text-purple-900'
              }`}
            >
              <Heart
                className={`w-3 h-3 shrink-0 hidden sm:inline ${
                  selectedGender === 'women' ? 'fill-cream-50 text-cream-50' : 'text-purple-950'
                }`}
              />
              <span className="whitespace-nowrap">{t("Women's", 'নারী')}</span>
              <span
                className={`text-[10px] px-1 py-0.5 rounded-full font-bold shrink-0 tabular-nums leading-none ${
                  selectedGender === 'women' ? 'bg-purple-900 text-cream-50' : 'bg-cream-300 text-purple-950'
                }`}
              >
                {genderCounts.women}
              </span>
            </button>

            <button
              onClick={() => handleSelectGender('kids')}
              role="tab"
              aria-selected={selectedGender === 'kids'}
              aria-label="ছোটদের পোশাক (Kids garments)"
              className={`flex-auto sm:flex-initial flex items-center justify-center gap-1 px-2 sm:px-2.5 py-1 rounded-md text-[11px] sm:text-xs font-semibold transition-all cursor-pointer min-w-0 min-h-[34px] sm:min-h-[32px] whitespace-nowrap focus-visible:ring-2 focus-visible:ring-purple-950/20 ${
                selectedGender === 'kids'
                  ? 'bg-purple-950 text-cream-50 shadow-xs font-bold'
                  : 'text-purple-950 hover:text-purple-900'
              }`}
            >
              <Baby className={`w-3 h-3 shrink-0 hidden sm:inline ${selectedGender === 'kids' ? 'text-cream-50' : 'text-purple-950'}`} />
              <span className="whitespace-nowrap">{t("Kids'", 'ছোটদের')}</span>
              <span
                className={`text-[10px] px-1 py-0.5 rounded-full font-bold shrink-0 tabular-nums leading-none ${
                  selectedGender === 'kids' ? 'bg-purple-900 text-cream-50' : 'bg-cream-300 text-purple-950'
                }`}
              >
                {genderCounts.kids}
              </span>
            </button>
          </div>

          {/* Search input, Sort dropdown, More Filters & Measurement Guide */}
          <div className="grid grid-cols-[minmax(0,1.25fr)_auto_auto] gap-1.5 sm:flex sm:flex-nowrap sm:items-center sm:gap-1.5 flex-1 lg:justify-end">
            <div className="relative col-span-3 sm:col-span-1 sm:flex-1 sm:min-w-[150px] lg:max-w-xs">
              <Search className="w-3.5 h-3.5 text-[#4B5565] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                aria-label="পোশাক অনুসন্ধান"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t('Search Panjabi, Kids, Kurti...', 'পাঞ্জাবি, ছোটদের, কুর্তি খুঁজুন...')}
                className="w-full h-9 sm:h-[34px] pl-8 pr-8 py-1 text-xs sm:text-[13px] rounded-lg border border-cream-300 bg-cream-100/50 text-purple-950 placeholder:text-[#4B5565] focus:bg-cream-50 focus:outline-none focus:ring-2 focus:ring-purple-950/20 focus:border-purple-800 transition-colors"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className="absolute right-1 top-1/2 -translate-y-1/2 text-purple-950/50 hover:text-purple-950 p-1.5 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Sort By Dropdown */}
            <div className="relative flex items-center min-w-0 w-full sm:w-auto sm:shrink-0">
              <ArrowUpDown className="w-3 h-3 text-purple-950/60 absolute left-2 pointer-events-none shrink-0" />
              <select
                aria-label={t('Sort garments', 'পোশাক সাজান')}
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as TailoringSortBy)}
                className="w-full min-w-0 h-9 sm:h-[34px] pl-6.5 sm:pl-7 pr-2 py-1 text-[11px] sm:text-xs font-semibold rounded-lg border border-cream-300 bg-cream-200 hover:bg-cream-300 text-purple-950 focus:outline-none focus:ring-2 focus:ring-purple-950/20 cursor-pointer transition-colors truncate"
              >
                <option value="popular">{t('Popular', 'জনপ্রিয়')}</option>
                <option value="price_asc">{t('Fee: Low to High', 'চার্জ: কম থেকে বেশি')}</option>
                <option value="price_desc">{t('Fee: High to Low', 'চার্জ: বেশি থেকে কম')}</option>
                <option value="fastest">{t('Fastest Delivery', 'দ্রুত ডেলিভারি')}</option>
              </select>
            </div>

            {/* More Filters Toggle Button */}
            <button
              type="button"
              onClick={() => setIsFilterPanelOpen((prev) => !prev)}
              aria-expanded={isFilterPanelOpen}
              className={`h-9 sm:h-[34px] w-full sm:w-auto flex items-center justify-center gap-1 px-2.5 py-1 rounded-lg text-[11px] sm:text-xs font-semibold border transition-all cursor-pointer whitespace-nowrap min-w-0 sm:shrink-0 ${
                isFilterPanelOpen || drawerActiveCount > 0
                  ? 'bg-purple-950 text-cream-50 border-purple-950 shadow-xs font-bold'
                  : 'bg-cream-200 text-purple-950 border-cream-300 hover:bg-cream-300'
              }`}
            >
              <Filter className="w-3.5 h-3.5 shrink-0" />
              <span>{t('Filters', 'ফিল্টার')}</span>
              {drawerActiveCount > 0 && (
                <span className="px-1 py-0.5 rounded-full text-[10px] bg-amber-400 text-purple-950 font-bold shrink-0 tabular-nums leading-none">
                  {drawerActiveCount}
                </span>
              )}
            </button>

            <button
              onClick={() => setIsGuideOpen(true)}
              aria-label="পরিমাপ নির্দেশিকা খুলুন"
              className="h-9 sm:h-[34px] w-full sm:w-auto flex items-center justify-center gap-1 px-2.5 py-1 bg-cream-200 hover:bg-cream-300 text-purple-950 text-[11px] sm:text-xs font-semibold rounded-lg border border-cream-300 transition-colors whitespace-nowrap cursor-pointer min-w-0 sm:shrink-0 focus-visible:ring-2 focus-visible:ring-purple-950/20"
            >
              <Ruler className="w-3.5 h-3.5 text-purple-800 shrink-0" />
              <span className="hidden xl:inline">{t('Measurement Guide', 'পরিমাপ নির্দেশিকা')}</span>
              <span className="xl:hidden">{t('Guide', 'গাইড')}</span>
            </button>
          </div>
        </div>

        {/* Dynamic Multi-Select Category Facet Chips with Cross-Filtered Counts */}
        <div
          className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar text-xs"
          role="group"
          aria-label="পোশাক ক্যাটাগরি ফিল্টার"
        >
          <span className="text-[11px] font-bold text-purple-950/70 uppercase tracking-wide shrink-0 mr-1 flex items-center gap-1">
            <SlidersHorizontal className="w-3 h-3" />
            {selectedGender === 'men'
              ? t("Men's:", 'পুরুষ:')
              : selectedGender === 'women'
              ? t("Women's:", 'নারী:')
              : selectedGender === 'kids'
              ? t("Kids':", 'ছোটদের:')
              : t('Category:', 'ক্যাটাগরি:')}
          </span>

          <button
            type="button"
            onClick={() => setSelectedCategories([])}
            aria-pressed={selectedCategories.length === 0}
            className={`px-3 py-1.5 rounded-full font-semibold shrink-0 cursor-pointer transition-all flex items-center gap-1.5 ${
              selectedCategories.length === 0
                ? 'bg-purple-950 text-cream-50 shadow-xs'
                : 'bg-cream-50 text-purple-950 border border-cream-300 hover:bg-cream-200'
            }`}
          >
            <span>
              {selectedGender === 'men'
                ? t("All Men's", 'সব পুরুষ')
                : selectedGender === 'women'
                ? t("All Women's", 'সব নারী')
                : selectedGender === 'kids'
                ? t("All Kids'", 'সব ছোটদের')
                : t('All Styles', 'সব পোশাক')}
            </span>
          </button>

          {categoryFacets.map((facet) => {
            const isSelected = selectedCategories.includes(facet.key);
            const isZero = facet.count === 0 && !isSelected;
            return (
              <button
                key={facet.key}
                type="button"
                disabled={isZero}
                onClick={() => toggleCategory(facet.key)}
                aria-pressed={isSelected}
                className={`px-3 py-1.5 rounded-full font-semibold shrink-0 transition-all flex items-center gap-1.5 ${
                  isSelected
                    ? 'bg-purple-950 text-cream-50 shadow-xs cursor-pointer'
                    : isZero
                    ? 'bg-cream-100 text-purple-950/35 border border-cream-200 cursor-not-allowed'
                    : 'bg-cream-50 text-purple-950 border border-cream-300 hover:bg-cream-200 cursor-pointer'
                }`}
              >
                {isSelected && <Check className="w-3 h-3 shrink-0" />}
                <span>{lang === 'bn' ? facet.labelBn : facet.labelEn}</span>
                <span
                  className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                    isSelected ? 'bg-purple-900 text-cream-50' : 'bg-cream-200 text-purple-950'
                  }`}
                >
                  {facet.count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Collapsible More Filters Panel (Tailoring Fee, Turnaround Speed, Popular Picks) */}
        {isFilterPanelOpen && (
          <div className="bg-cream-50 rounded-2xl border border-cream-300 p-3.5 sm:p-4 space-y-3.5 text-xs shadow-xs animate-fadeIn">
            <div className="flex items-center justify-between border-b border-cream-200 pb-2">
              <span className="font-bold text-purple-950 text-xs uppercase tracking-wider flex items-center gap-1.5">
                <SlidersHorizontal className="w-3.5 h-3.5" />
                {t('Refine Tailoring Options', 'টেইলারিং অপশন ফিল্টার করুন')}
              </span>
              {drawerActiveCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedPriceBrackets([]);
                    setSelectedDays([]);
                    setOnlyPopular(false);
                  }}
                  className="text-xs text-rose-700 hover:text-rose-900 font-bold flex items-center gap-1 hover:underline cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>{t('Clear Panel Filters', 'প্যানেল ফিল্টার মুছুন')}</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* Tailoring Fee Brackets */}
              {priceBracketFacets.length > 0 && (
                <div>
                  <span className="text-purple-950/70 font-bold block mb-1.5 uppercase tracking-wide text-[11px]">
                    {t('Tailoring Fee:', 'সেলাই চার্জ:')}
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
                          className={`px-2.5 py-1.5 rounded-lg font-semibold text-[11px] transition-colors flex items-center gap-1 ${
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
                            className={`text-[10px] px-1 rounded-full font-bold ${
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

              {/* Standard Delivery Turnaround */}
              {daysFacets.length > 0 && (
                <div>
                  <span className="text-purple-950/70 font-bold block mb-1.5 uppercase tracking-wide text-[11px]">
                    {t('Standard Handover:', 'ডেলিভারি সময়:')}
                  </span>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {daysFacets.map((df) => {
                      const isSelected = selectedDays.includes(df.key);
                      const isZero = df.count === 0 && !isSelected;
                      return (
                        <button
                          key={df.key}
                          type="button"
                          disabled={isZero}
                          onClick={() => setSelectedDays((prev) => toggleArrayValue(prev, df.key))}
                          aria-pressed={isSelected}
                          className={`px-2.5 py-1.5 rounded-lg font-semibold text-[11px] transition-colors flex items-center gap-1 ${
                            isSelected
                              ? 'bg-purple-950 text-cream-50 font-bold cursor-pointer'
                              : isZero
                              ? 'bg-cream-100 text-purple-950/35 border border-cream-200 cursor-not-allowed'
                              : 'bg-cream-100 text-purple-950 border border-cream-300 hover:bg-cream-200 cursor-pointer'
                          }`}
                        >
                          <Clock className="w-3 h-3 shrink-0" />
                          <span>{t(`${df.days} Days`, `${df.days} দিন`)}</span>
                          <span
                            className={`text-[10px] px-1 rounded-full font-bold ${
                              isSelected ? 'bg-purple-900 text-cream-50' : 'bg-cream-200 text-purple-950'
                            }`}
                          >
                            {df.count}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Popular Picks Toggle */}
              <div>
                <span className="text-purple-950/70 font-bold block mb-1.5 uppercase tracking-wide text-[11px]">
                  {t('Quick Highlight:', 'বিশেষ বাছাই:')}
                </span>
                <button
                  type="button"
                  disabled={popularCount === 0 && !onlyPopular}
                  onClick={() => setOnlyPopular((prev) => !prev)}
                  aria-pressed={onlyPopular}
                  className={`px-3 py-1.5 rounded-lg font-semibold text-[11px] transition-colors flex items-center gap-1.5 ${
                    onlyPopular
                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-300 font-bold cursor-pointer'
                      : popularCount === 0
                      ? 'bg-cream-100 text-purple-950/35 border border-cream-200 cursor-not-allowed'
                      : 'bg-cream-100 text-purple-950 border border-cream-300 hover:bg-cream-200 cursor-pointer'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{t('Popular Picks Only', 'শুধু জনপ্রিয় পোশাক')}</span>
                  <span
                    className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                      onlyPopular ? 'bg-emerald-200 text-emerald-900' : 'bg-cream-200 text-purple-950'
                    }`}
                  >
                    {popularCount}
                  </span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Unified Active Filters Summary & Result Counter Bar */}
        <ActiveFilterBar
          shownCount={filteredGarments.length}
          totalCount={allGarments.length}
          itemLabelEn="tailoring styles"
          itemLabelBn="টি পোশাক"
          pills={activeFilterPills}
          onResetAll={resetAllFilters}
          t={t}
        />
      </div>

      {/* Garment Grid: Responsive CSS grid with equal height ItemCards */}
      <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-6">
        {filteredGarments.map((garment) => (
          <ItemCard
            key={garment.id}
            type="garment"
            item={garment}
            loading="lazy"
            onAction={startOrderWithGarment}
          />
        ))}
      </div>

      {/* Empty State */}
      {filteredGarments.length === 0 && (
        <EmptyState
          icon={Scissors}
          titleEn="No garments matched your search"
          titleBn="কোনো পোশাক পাওয়া যায়নি"
          descriptionEn="Try searching for Panjabi, Shirt, Three-piece, Kids, or reset your filter selection."
          descriptionBn="পাঞ্জাবি, শার্ট, থ্রি-পিস বা ছোটদের পোশাক লিখে অনুসন্ধান করুন অথবা ফিল্টার রিসেট করুন।"
          actionText={t('Reset Filters', 'ফিল্টার রিসেট')}
          onAction={resetAllFilters}
        />
      )}

      {/* Measurement Guide Modal */}
      <MeasurementGuideModal
        isOpen={isGuideOpen}
        onClose={() => setIsGuideOpen(false)}
      />
    </div>
  );
};
