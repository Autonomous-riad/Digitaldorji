import React, { useState, useMemo, useEffect } from 'react';
import { useTailor } from '../context/TailorContext';
import { useRouter } from '../context/RouterContext';
import { GenderCategory } from '../types/tailor';
import { consumeModalPopstate } from '../utils/modalStack';
import { resolveFontFamilyCss } from '../utils/surfaceStyles';
import { Scissors, Heart, User, Baby } from 'lucide-react';
import { EmptyState } from './common/EmptyState';
import { ItemCard } from './common/ItemCard';
import { tr } from '../i18n/translations';

type TailoringGenderFilter = 'all' | GenderCategory;

function readGenderFromUrl(): TailoringGenderFilter {
  if (typeof window === 'undefined') return 'all';
  const raw = (new URLSearchParams(window.location.search).get('gender') || 'all').toLowerCase();
  return raw === 'men' || raw === 'women' || raw === 'kids' ? raw : 'all';
}

export const GarmentCatalog: React.FC = () => {
  const { t, lang, startOrderWithGarment, garments, homepageConfig } = useTailor();
  const { replaceUrl } = useRouter();

  const headingFontStyle = {
    fontFamily: resolveFontFamilyCss(homepageConfig.pageTheme.headingFont, lang),
  };
  const headingColor = homepageConfig.pageTheme.primaryTextColor || '#0F172A';
  const dividerBorderColor = homepageConfig.pageTheme.borderColor || '#DCE0E6';

  const [selectedGender, setSelectedGender] = useState<TailoringGenderFilter>(readGenderFromUrl);

  // Sync gender tab with browser back/forward navigation
  useEffect(() => {
    const handlePopState = (event: PopStateEvent) => {
      if (consumeModalPopstate(event)) return;
      if (window.location.pathname !== '/catalog') return;
      setSelectedGender(readGenderFromUrl());
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Keep ?gender= URL parameter synced when on /catalog
  useEffect(() => {
    if (typeof window === 'undefined' || window.location.pathname !== '/catalog') return;
    const targetUrl = selectedGender === 'all' ? '/catalog' : `/catalog?gender=${selectedGender}`;
    const currentFullUrl = `${window.location.pathname}${window.location.search}`;
    if (targetUrl !== currentFullUrl) {
      replaceUrl(targetUrl);
    }
  }, [selectedGender, replaceUrl]);

  const allGarments = garments || [];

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

  // Filtered garments ordered with popular styles first
  const filteredGarments = useMemo(() => {
    return allGarments
      .filter((item) => selectedGender === 'all' || item.gender === selectedGender)
      .sort((a, b) => (b.popular ? 1 : 0) - (a.popular ? 1 : 0));
  }, [allGarments, selectedGender]);

  return (
    <div className="space-y-4 sm:space-y-6 pb-12">
      {/* Section Heading, Homepage-Style Pointer Divider & Centered Gender Tabs */}
      <div className="space-y-3">
        <div className="flex flex-col items-center text-center">
          <div className="max-w-full">
            <h1
              style={{ ...headingFontStyle, color: headingColor }}
              className="text-[clamp(0.75rem,3.3vw,1.5rem)] lg:text-[28px] font-extrabold text-center leading-snug tracking-tight whitespace-nowrap"
            >
              {t('Select Cloth Type For Tailoring', 'সেলাইয়ের জন্য পোশাকের ধরন নির্বাচন করুন')}
            </h1>
          </div>
          <div className="mt-1.5 sm:mt-2 w-full flex items-start" aria-hidden="true">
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

        <div className="flex items-center justify-center">
          <div
            className="flex items-center bg-cream-200 p-0.5 lg:p-1.5 rounded-lg lg:rounded-xl border border-cream-300 shadow-xs w-full sm:w-fit gap-0.5 lg:gap-1.5 overflow-x-auto no-scrollbar"
            role="tablist"
            aria-label={tr(lang, 'catalog.filterByGender')}
          >
          <button
            type="button"
            onClick={() => setSelectedGender('all')}
            role="tab"
            aria-selected={selectedGender === 'all'}
            aria-label={tr(lang, 'catalog.allGarments')}
            className={`flex-auto sm:flex-initial flex items-center justify-center gap-1 lg:gap-2 px-2 sm:px-2.5 lg:px-4.5 py-0.5 lg:py-2 lg:min-h-[38px] rounded-md lg:rounded-lg text-[11px] sm:text-xs lg:text-[14.5px] leading-tight font-semibold transition-all cursor-pointer min-w-0 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-950/30 ${
              selectedGender === 'all'
                ? 'bg-purple-950 text-cream-50 shadow-xs font-bold'
                : 'text-purple-950 hover:text-purple-900 hover:bg-cream-300/60'
            }`}
          >
            <span className="whitespace-nowrap">{t('All', 'সব')}</span>
            <span
              className={`text-[10px] lg:text-[13px] px-1 lg:px-2 py-0.5 rounded-full font-bold shrink-0 tabular-nums leading-none ${
                selectedGender === 'all' ? 'bg-purple-900 text-cream-50' : 'bg-cream-300 text-purple-950'
              }`}
            >
              {genderCounts.all}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setSelectedGender('men')}
            role="tab"
            aria-selected={selectedGender === 'men'}
            aria-label={tr(lang, 'catalog.menGarments')}
            className={`flex-auto sm:flex-initial flex items-center justify-center gap-1 lg:gap-2 px-2 sm:px-2.5 lg:px-4.5 py-0.5 lg:py-2 lg:min-h-[38px] rounded-md lg:rounded-lg text-[11px] sm:text-xs lg:text-[14.5px] leading-tight font-semibold transition-all cursor-pointer min-w-0 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-950/30 ${
              selectedGender === 'men'
                ? 'bg-purple-950 text-cream-50 shadow-xs font-bold'
                : 'text-purple-950 hover:text-purple-900 hover:bg-cream-300/60'
            }`}
          >
            <User className={`w-3 h-3 lg:w-4 lg:h-4 shrink-0 hidden sm:inline ${selectedGender === 'men' ? 'text-cream-50' : 'text-purple-950'}`} />
            <span className="whitespace-nowrap">{t("Men's", 'পুরুষ')}</span>
            <span
              className={`text-[10px] lg:text-[13px] px-1 lg:px-2 py-0.5 rounded-full font-bold shrink-0 tabular-nums leading-none ${
                selectedGender === 'men' ? 'bg-purple-900 text-cream-50' : 'bg-cream-300 text-purple-950'
              }`}
            >
              {genderCounts.men}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setSelectedGender('women')}
            role="tab"
            aria-selected={selectedGender === 'women'}
            aria-label={tr(lang, 'catalog.womenGarments')}
            className={`flex-auto sm:flex-initial flex items-center justify-center gap-1 lg:gap-2 px-2 sm:px-2.5 lg:px-4.5 py-0.5 lg:py-2 lg:min-h-[38px] rounded-md lg:rounded-lg text-[11px] sm:text-xs lg:text-[14.5px] leading-tight font-semibold transition-all cursor-pointer min-w-0 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-950/30 ${
              selectedGender === 'women'
                ? 'bg-purple-950 text-cream-50 shadow-xs font-bold'
                : 'text-purple-950 hover:text-purple-900 hover:bg-cream-300/60'
            }`}
          >
            <Heart
              className={`w-3 h-3 lg:w-4 lg:h-4 shrink-0 hidden sm:inline ${
                selectedGender === 'women' ? 'fill-cream-50 text-cream-50' : 'text-purple-950'
              }`}
            />
            <span className="whitespace-nowrap">{t("Women's", 'নারী')}</span>
            <span
              className={`text-[10px] lg:text-[13px] px-1 lg:px-2 py-0.5 rounded-full font-bold shrink-0 tabular-nums leading-none ${
                selectedGender === 'women' ? 'bg-purple-900 text-cream-50' : 'bg-cream-300 text-purple-950'
              }`}
            >
              {genderCounts.women}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setSelectedGender('kids')}
            role="tab"
            aria-selected={selectedGender === 'kids'}
            aria-label={tr(lang, 'catalog.kidsGarments')}
            className={`flex-auto sm:flex-initial flex items-center justify-center gap-1 lg:gap-2 px-2 sm:px-2.5 lg:px-4.5 py-0.5 lg:py-2 lg:min-h-[38px] rounded-md lg:rounded-lg text-[11px] sm:text-xs lg:text-[14.5px] leading-tight font-semibold transition-all cursor-pointer min-w-0 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-950/30 ${
              selectedGender === 'kids'
                ? 'bg-purple-950 text-cream-50 shadow-xs font-bold'
                : 'text-purple-950 hover:text-purple-900 hover:bg-cream-300/60'
            }`}
          >
            <Baby className={`w-3 h-3 lg:w-4 lg:h-4 shrink-0 hidden sm:inline ${selectedGender === 'kids' ? 'text-cream-50' : 'text-purple-950'}`} />
            <span className="whitespace-nowrap">{t("Kids'", 'ছোটদের')}</span>
            <span
              className={`text-[10px] lg:text-[13px] px-1 lg:px-2 py-0.5 rounded-full font-bold shrink-0 tabular-nums leading-none ${
                selectedGender === 'kids' ? 'bg-purple-900 text-cream-50' : 'bg-cream-300 text-purple-950'
              }`}
            >
              {genderCounts.kids}
            </span>
          </button>
          </div>
        </div>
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
          titleEn="No garments in this section yet"
          titleBn="এই বিভাগে এখনো কোনো পোশাক নেই"
          descriptionEn="Switch back to All to view all available custom tailoring styles."
          descriptionBn="সব কাস্টম টেইলারিং পোশাক দেখতে 'সব' ট্যাবে ফিরে যান।"
          actionText={t('Show All Garments', 'সব পোশাক দেখুন')}
          onAction={() => setSelectedGender('all')}
        />
      )}
    </div>
  );
};
