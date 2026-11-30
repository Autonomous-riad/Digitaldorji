import React from 'react';
import { useTailor } from '../context/TailorContext';
import { useRouter } from '../context/RouterContext';
import { useAuth } from '../context/AuthContext';
import {
  mergeHomepageConfig,
  NavTargetType,
  HomepageSectionEntry,
  HomepageCustomizationConfig,
  StudioZoneId,
} from '../data/defaultHomepageConfig';
import { renderCustomIcon } from './Header';
import {
  resolveCardRadiusClass,
  resolveFontFamilyCss,
  resolveSurfaceStyle,
} from '../utils/surfaceStyles';
import { CustomSectionRenderer } from './homepage/CustomSectionRenderer';
import { PreviewSelectableZone } from './homepage/PreviewSelectableZone';
import {
  ShieldCheck,
  CheckCircle2,
  ArrowRight,
  Sparkles,
  Building2,
} from 'lucide-react';

interface HomePageProps {
  configOverride?: HomepageCustomizationConfig;
  previewMode?: boolean;
  selectedZone?: StudioZoneId | null;
  onSelectZone?: (zoneId: StudioZoneId) => void;
}

export const HomePage: React.FC<HomePageProps> = ({
  configOverride,
  previewMode = false,
  selectedZone,
  onSelectZone,
}) => {
  const { t, setActiveStep, updateFabricDetails, shopSettings } = useTailor();
  const { navigate } = useRouter();
  const { user } = useAuth();

  const hpConfig = configOverride || mergeHomepageConfig(shopSettings?.homepageCustomization);
  const { hero, divisions, processCoverage, pageTheme } = hpConfig;

  const headingFontStyle = { fontFamily: resolveFontFamilyCss(pageTheme.headingFont) };
  const bodyFontStyle = { fontFamily: resolveFontFamilyCss(pageTheme.bodyFont) };
  const radiusClass = resolveCardRadiusClass(pageTheme.cardRadius);

  const handleNavigateTarget = (targetType: NavTargetType, customUrl?: string) => {
    if (previewMode) return;
    switch (targetType) {
      case 'home':
        setActiveStep('home');
        navigate('/');
        break;
      case 'tailoring':
        updateFabricDetails({ fabricSource: 'customer_provided' });
        setActiveStep('catalog');
        navigate('/catalog');
        break;
      case 'fabrics':
        updateFabricDetails({ fabricSource: 'shop_fabric' });
        setActiveStep('fabric_catalog');
        navigate('/fabric-catalog');
        break;
      case 'clothes':
        navigate('/ready-made');
        break;
      case 'track':
        setActiveStep('track_orders');
        navigate('/track-orders');
        break;
      case 'account':
      case 'login':
        navigate(user ? '/account' : '/login');
        break;
      case 'about':
        navigate('/about');
        break;
      case 'contact':
        navigate('/contact');
        break;
      case 'custom_url':
        if (customUrl) {
          if (customUrl.startsWith('http://') || customUrl.startsWith('https://')) {
            window.location.href = customUrl;
          } else {
            navigate(customUrl);
          }
        }
        break;
    }
  };

  const spacingClass =
    pageTheme.sectionSpacing === 'compact'
      ? 'space-y-4 sm:space-y-6 pb-8'
      : pageTheme.sectionSpacing === 'spacious'
      ? 'space-y-10 sm:space-y-14 pb-16'
      : 'space-y-6 sm:space-y-10 pb-12';

  const heroHeadingSizeClass =
    hero.headingSize === 'sm'
      ? 'text-lg sm:text-2xl lg:text-3xl'
      : hero.headingSize === 'md'
      ? 'text-xl sm:text-3xl lg:text-4xl'
      : hero.headingSize === 'xl'
      ? 'text-2xl sm:text-5xl lg:text-6xl'
      : 'text-xl sm:text-4xl lg:text-5xl';

  const heroPaddingClass =
    hero.paddingSize === 'compact'
      ? 'p-4 sm:p-6 lg:p-8'
      : hero.paddingSize === 'spacious'
      ? 'p-6 sm:p-12 lg:p-16'
      : 'p-5 sm:p-10 lg:p-12';

  const heroBackgroundStyle: React.CSSProperties = {
    ...resolveSurfaceStyle(hero.surfaceBackground, hero.bgSolidColor),
    color: hero.textColor || '#FCFBF8',
    borderColor: hero.borderColor || '#9BA3B0',
  };

  const renderHeroSection = (key: string) => {
    const visibleButtons = hero.buttons.filter((b) => b.visible);
    const visibleInfoRows = hero.shopCard.infoRows.filter((r) => r.visible);
    const primaryBtn = visibleButtons[0];
    const secondaryBtns = visibleButtons.slice(1);
    const heroMutedColor = hero.mutedTextColor || hero.textColor || '#E8ECF2';

    const textColumn = (
      <div
        className={`${
          !hero.shopCard.visible || hero.layoutOrder === 'stacked'
            ? 'lg:col-span-12'
            : 'lg:col-span-7'
        } space-y-3.5 sm:space-y-5`}
      >
        {hero.showTopBadge && (
          <div
            style={{
              backgroundColor: hero.topBadgeBgColor,
              color: hero.topBadgeTextColor,
            }}
            className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-[11px] sm:text-sm font-bold border border-white/25 backdrop-blur-xs"
          >
            <Sparkles className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-300 shrink-0" />
            <span className="line-clamp-1">{t(hero.topBadgeEn, hero.topBadgeBn)}</span>
          </div>
        )}

        <h1
          style={{ ...headingFontStyle, color: hero.textColor }}
          className={`${heroHeadingSizeClass} font-extrabold tracking-tight leading-snug sm:leading-tight [text-wrap:balance]`}
        >
          {t(hero.headingEn, hero.headingBn)}
        </h1>

        {hero.showSubtitle && (
          <p
            style={{ color: heroMutedColor, opacity: 0.94 }}
            className="text-xs sm:text-base leading-relaxed max-w-2xl font-medium"
          >
            {t(hero.subtitleEn, hero.subtitleBn)}
          </p>
        )}

        {visibleButtons.length > 0 && (
          <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-stretch sm:items-center gap-2.5 sm:gap-3 pt-1 sm:pt-2">
            {primaryBtn && (
              <button
                key={primaryBtn.id}
                type="button"
                onClick={() => handleNavigateTarget(primaryBtn.targetType, primaryBtn.customUrl)}
                style={{
                  backgroundColor: primaryBtn.bgColor,
                  color: primaryBtn.textColor,
                }}
                className="w-full sm:w-auto px-5 py-3 rounded-xl hover:opacity-95 font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer min-h-[44px] whitespace-nowrap"
              >
                {renderCustomIcon(primaryBtn.icon, 'w-4 h-4 shrink-0')}
                <span>{t(primaryBtn.labelEn, primaryBtn.labelBn)}</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </button>
            )}

            {secondaryBtns.length > 0 && (
              <div className="grid grid-cols-2 sm:flex items-center gap-2 sm:gap-3">
                {secondaryBtns.map((btn) => {
                  const isLoginTarget = btn.targetType === 'login' || btn.targetType === 'account';
                  const displayLabel =
                    isLoginTarget && user && !previewMode
                      ? t('My Account', 'আমার প্যানেল')
                      : t(btn.labelEn, btn.labelBn);
                  return (
                    <button
                      key={btn.id}
                      type="button"
                      onClick={() => handleNavigateTarget(btn.targetType, btn.customUrl)}
                      style={{
                        backgroundColor: btn.bgColor,
                        color: btn.textColor,
                        borderColor: btn.borderColor || 'rgba(197,203,212,0.4)',
                      }}
                      className="px-3.5 sm:px-4 py-2.5 sm:py-3 rounded-xl hover:opacity-90 border font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 sm:gap-2 transition-all cursor-pointer min-h-[44px] whitespace-nowrap"
                    >
                      {renderCustomIcon(btn.icon, 'w-4 h-4 shrink-0')}
                      <span className="truncate">{displayLabel}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    );

    const shopCardSurfaceStyle = resolveSurfaceStyle(
      hero.shopCard.surfaceBackground,
      hero.shopCard.bgColor
    );
    const shopCardText = hero.shopCard.textColor || '#0F172A';
    const shopCardMuted = hero.shopCard.mutedTextColor || shopCardText;
    const shopCardBorder = hero.shopCard.borderColor || '#C5CBD4';

    const shopCardInner = (
      <div
        style={{
          ...shopCardSurfaceStyle,
          color: shopCardText,
          borderColor: shopCardBorder,
        }}
        className={`${radiusClass} p-4 sm:p-6 border shadow-lg space-y-3.5 sm:space-y-4`}
      >
        <div
          style={{ borderColor: shopCardBorder }}
          className="flex items-center justify-between border-b pb-3.5"
        >
          <div className="flex items-center gap-3">
            {hero.shopCard.logoImageUrl ? (
              <img
                src={hero.shopCard.logoImageUrl}
                alt="Atelier Logo"
                style={{ borderColor: shopCardBorder }}
                className="w-11 h-11 rounded-xl object-cover border shadow-xs shrink-0"
              />
            ) : (
              <div
                style={{ backgroundColor: hero.shopCard.iconBgColor }}
                className="w-11 h-11 rounded-xl text-[#FCFBF8] flex items-center justify-center shadow-xs shrink-0"
              >
                <Building2 className="w-5 h-5" />
              </div>
            )}
            <div>
              <h2
                style={{ ...headingFontStyle, color: shopCardText }}
                className="text-lg font-extrabold"
              >
                {hero.shopCard.customTitle || shopSettings?.shopName || 'Digital Dorji Atelier'}
              </h2>
            </div>
          </div>
          {hero.shopCard.showStatusBadge && (
            <span
              style={{
                backgroundColor: hero.shopCard.statusBadgeBgColor,
                color: hero.shopCard.statusBadgeTextColor,
              }}
              className="px-2.5 py-1 rounded-full text-xs font-extrabold whitespace-nowrap"
            >
              {t(hero.shopCard.statusBadgeEn, hero.shopCard.statusBadgeBn)}
            </span>
          )}
        </div>

        <div className="space-y-3 text-sm">
          {visibleInfoRows.length > 0 && (
            <>
              {visibleInfoRows[0] && (
                <div
                  style={{
                    backgroundColor: visibleInfoRows[0].bgColor,
                    borderColor: shopCardBorder,
                    color: '#0F172A',
                  }}
                  className="flex items-start gap-3 p-3 rounded-xl border"
                >
                  {renderCustomIcon(visibleInfoRows[0].icon, 'w-4 h-4 shrink-0 mt-0.5')}
                  <div>
                    <p className="font-extrabold">
                      {t(visibleInfoRows[0].titleEn, visibleInfoRows[0].titleBn)}
                    </p>
                    <p className="text-xs font-medium mt-0.5 opacity-80">
                      {t(visibleInfoRows[0].subtitleEn, visibleInfoRows[0].subtitleBn)}
                    </p>
                  </div>
                </div>
              )}

              {visibleInfoRows.length > 1 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {visibleInfoRows.slice(1).map((row) => (
                    <div
                      key={row.id}
                      style={{
                        backgroundColor: row.bgColor,
                        borderColor: shopCardBorder,
                        color: '#0F172A',
                      }}
                      className="flex items-start gap-2.5 p-3 rounded-xl border"
                    >
                      {renderCustomIcon(row.icon, 'w-4 h-4 shrink-0 mt-0.5')}
                      <div>
                        <p className="text-xs font-extrabold">
                          {t(row.titleEn, row.titleBn)}
                        </p>
                        <p className="text-xs font-semibold mt-0.5 opacity-80">
                          {t(row.subtitleEn, row.subtitleBn)}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {hero.shopCard.showGuaranteeBar && (
            <div
              style={{
                backgroundColor: hero.shopCard.guaranteeBgColor,
                color: hero.shopCard.guaranteeTextColor,
                borderColor: shopCardBorder,
              }}
              className="flex items-center justify-between px-3.5 py-2.5 rounded-xl border text-xs font-bold"
            >
              <span className="flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                {t(hero.shopCard.guaranteeTextEn, hero.shopCard.guaranteeTextBn)}
              </span>
              <span className="font-extrabold">
                {hero.shopCard.guaranteeRightBadge}
              </span>
            </div>
          )}
        </div>
      </div>
    );

    const shopCardColumn = hero.shopCard.visible ? (
      <div className={hero.layoutOrder === 'stacked' ? 'lg:col-span-12' : 'lg:col-span-5'}>
        <PreviewSelectableZone
          zoneId="hero_card"
          label="Hero Shop Card"
          previewMode={previewMode}
          selectedZone={selectedZone}
          onSelectZone={onSelectZone}
        >
          {shopCardInner}
        </PreviewSelectableZone>
      </div>
    ) : null;

    const sectionEl = (
      <section
        key={key}
        style={heroBackgroundStyle}
        className={`relative overflow-hidden ${radiusClass} sm:rounded-3xl ${heroPaddingClass} border shadow-md`}
      >
        <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 items-center">
          {hero.layoutOrder === 'card_left_text_right' ? (
            <>
              {shopCardColumn}
              {textColumn}
            </>
          ) : (
            <>
              {textColumn}
              {shopCardColumn}
            </>
          )}
        </div>
      </section>
    );

    return (
      <PreviewSelectableZone
        key={key}
        zoneId="hero"
        label="Hero Banner"
        previewMode={previewMode}
        selectedZone={selectedZone}
        onSelectZone={onSelectZone}
      >
        {sectionEl}
      </PreviewSelectableZone>
    );
  };

  const renderDivisionsSection = (key: string) => {
    const visibleCards = divisions.cards.filter((c) => c.visible);
    const gridColsClass =
      divisions.columns === 1
        ? 'grid-cols-1'
        : divisions.columns === 2
        ? 'grid-cols-1 lg:grid-cols-2'
        : 'grid-cols-1 lg:grid-cols-3';

    const hasSectionBg =
      divisions.surfaceBackground &&
      (divisions.surfaceBackground.mode !== 'solid' ||
        divisions.surfaceBackground.solidColor !== '#FCFBF8');
    const divSectionStyle = hasSectionBg
      ? {
          ...resolveSurfaceStyle(divisions.surfaceBackground),
          color: divisions.textColor || pageTheme.primaryTextColor,
          borderColor: divisions.borderColor || pageTheme.borderColor || '#DCE0E6',
        }
      : undefined;

    const divTextColor = divisions.textColor || pageTheme.primaryTextColor || '#0F172A';
    const divMutedColor = divisions.mutedTextColor || pageTheme.mutedTextColor || '#334155';
    const divBorderColor = divisions.borderColor || pageTheme.borderColor || '#DCE0E6';

    const sectionEl = (
      <section
        key={key}
        style={divSectionStyle}
        className={`space-y-5 ${hasSectionBg ? `${radiusClass} border p-5 sm:p-7` : ''}`}
      >
        {divisions.showSectionHeader && (
          <div
            style={{ borderColor: divBorderColor }}
            className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 border-b pb-4"
          >
            <div>
              <span
                style={{ color: divMutedColor }}
                className="text-xs font-extrabold uppercase tracking-wider block mb-1"
              >
                {t(divisions.badgeEn, divisions.badgeBn)}
              </span>
              <h2
                style={{ ...headingFontStyle, color: divTextColor }}
                className="text-2xl sm:text-3xl font-extrabold"
              >
                {t(divisions.titleEn, divisions.titleBn)}
              </h2>
            </div>
            <p style={{ color: divMutedColor }} className="text-xs sm:text-sm font-semibold">
              {t(divisions.subtitleEn, divisions.subtitleBn)}
            </p>
          </div>
        )}

        <div className={`grid ${gridColsClass} gap-6`}>
          {visibleCards.map((card) => {
            const cardSurface = resolveSurfaceStyle(card.surfaceBackground, card.cardBgColor);
            const cardText = card.textColor || '#0F172A';
            const cardMuted = card.mutedTextColor || cardText;
            const cardBorder = card.borderColor || '#C5CBD4';

            return (
              <div
                key={card.id}
                style={{
                  ...cardSurface,
                  color: cardText,
                  borderColor: cardBorder,
                }}
                className={`${radiusClass} border p-6 shadow-xs hover:shadow-md transition-all flex flex-col justify-between`}
              >
                <div className="space-y-4">
                  {card.imageUrl && (
                    <div
                      style={{ borderColor: cardBorder }}
                      className="w-full h-44 rounded-xl overflow-hidden border"
                    >
                      <img
                        src={card.imageUrl}
                        alt={t(card.titleEn, card.titleBn)}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-2">
                    <div
                      style={{ backgroundColor: card.iconBgColor }}
                      className="w-12 h-12 rounded-2xl text-[#FCFBF8] flex items-center justify-center shadow-xs shrink-0"
                    >
                      {renderCustomIcon(card.icon, 'w-6 h-6')}
                    </div>
                    <span
                      style={{
                        backgroundColor: card.badgeBgColor,
                        color: card.badgeTextColor,
                        borderColor: cardBorder,
                      }}
                      className="px-3 py-1 rounded-full text-xs font-extrabold border"
                    >
                      {t(card.badgeEn, card.badgeBn)}
                    </span>
                  </div>

                  <div>
                    <h3
                      style={{ ...headingFontStyle, color: cardText }}
                      className="text-xl font-extrabold"
                    >
                      {t(card.titleEn, card.titleBn)}
                    </h3>
                    <p
                      style={{ color: cardMuted }}
                      className="text-sm font-medium mt-1.5 leading-relaxed opacity-90"
                    >
                      {t(card.descriptionEn, card.descriptionBn)}
                    </p>
                  </div>

                  {card.bullets.length > 0 && (
                    <ul
                      style={{ borderColor: cardBorder, color: cardText }}
                      className="space-y-2 pt-2 border-t text-xs sm:text-sm font-semibold"
                    >
                      {card.bullets.map((b) => (
                        <li key={b.id} className="flex items-center gap-2">
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                          <span>{t(b.textEn, b.textBn)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => handleNavigateTarget(card.targetType, card.customUrl)}
                  style={{
                    backgroundColor: card.buttonBgColor,
                    color: card.buttonTextColor,
                  }}
                  className="mt-6 w-full py-3.5 px-4 rounded-xl hover:opacity-95 font-extrabold text-sm flex items-center justify-center gap-2 shadow-xs transition-all cursor-pointer"
                >
                  {renderCustomIcon(card.icon, 'w-4 h-4')}
                  <span>{t(card.buttonLabelEn, card.buttonLabelBn)}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            );
          })}
        </div>
      </section>
    );

    return (
      <PreviewSelectableZone
        key={key}
        zoneId="divisions"
        label="Service Divisions"
        previewMode={previewMode}
        selectedZone={selectedZone}
        onSelectZone={onSelectZone}
      >
        {sectionEl}
      </PreviewSelectableZone>
    );
  };

  const renderProcessCoverageSection = (key: string) => {
    const visibleSteps = processCoverage.steps.filter((s) => s.visible);
    const visibleZones = processCoverage.zones.filter((z) => z.visible);

    const processSurfaceStyle = resolveSurfaceStyle(
      processCoverage.processSurface,
      processCoverage.processCardBgColor
    );
    const processText = processCoverage.processTextColor || '#0F172A';
    const processMuted = processCoverage.processMutedTextColor || processText;
    const processBorder = processCoverage.processBorderColor || '#C5CBD4';
    const stepBadgeBg = processCoverage.stepBadgeBgColor || '#2C3A52';
    const stepBadgeText = processCoverage.stepBadgeTextColor || '#FCFBF8';
    const stepText = processCoverage.stepTextColor || '#0F172A';
    const stepBorder = processCoverage.stepBorderColor || '#DCE0E6';

    const processCardInner = (
      <div
        style={{
          ...processSurfaceStyle,
          color: processText,
          borderColor: processBorder,
        }}
        className={`${radiusClass} border p-6 shadow-xs space-y-5 h-full`}
      >
        <div>
          <span
            style={{ color: processMuted }}
            className="text-xs font-extrabold uppercase tracking-wider opacity-85"
          >
            {t(processCoverage.processBadgeEn, processCoverage.processBadgeBn)}
          </span>
          <h3
            style={{ ...headingFontStyle, color: processText }}
            className="text-xl font-extrabold mt-0.5"
          >
            {t(processCoverage.processTitleEn, processCoverage.processTitleBn)}
          </h3>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {visibleSteps.map((step) => (
            <div
              key={step.id}
              style={{
                backgroundColor: step.bgColor,
                color: stepText,
                borderColor: stepBorder,
              }}
              className="p-4 rounded-xl border space-y-1.5"
            >
              <div className="flex items-center justify-between">
                <span
                  style={{
                    backgroundColor: stepBadgeBg,
                    color: stepBadgeText,
                  }}
                  className="text-xs font-extrabold px-2.5 py-0.5 rounded-md"
                >
                  {step.stepBadge}
                </span>
                {renderCustomIcon(step.icon, 'w-4 h-4 opacity-80')}
              </div>
              <h4 style={{ color: stepText }} className="font-extrabold text-sm">
                {t(step.titleEn, step.titleBn)}
              </h4>
              <p
                style={{ color: stepText }}
                className="text-xs font-medium leading-relaxed opacity-85"
              >
                {t(step.descriptionEn, step.descriptionBn)}
              </p>
            </div>
          ))}
        </div>
      </div>
    );

    const processCol = processCoverage.showProcessCard ? (
      <div
        className={
          !processCoverage.showCoverageCard || processCoverage.layoutOrder === 'stacked'
            ? 'lg:col-span-12'
            : 'lg:col-span-7'
        }
      >
        <PreviewSelectableZone
          zoneId="process_card"
          label="Process Card"
          previewMode={previewMode}
          selectedZone={selectedZone}
          onSelectZone={onSelectZone}
          className="h-full"
        >
          {processCardInner}
        </PreviewSelectableZone>
      </div>
    ) : null;

    const coverageSurfaceStyle = resolveSurfaceStyle(
      processCoverage.coverageSurface,
      processCoverage.coverageCardBgColor
    );
    const coverageText = processCoverage.coverageTextColor || '#0F172A';
    const coverageMuted = processCoverage.coverageMutedTextColor || coverageText;
    const coverageBorder = processCoverage.coverageBorderColor || '#C5CBD4';

    const coverageCardInner = (
      <div
        style={{
          ...coverageSurfaceStyle,
          color: coverageText,
          borderColor: coverageBorder,
        }}
        className={`${radiusClass} border p-6 shadow-xs flex flex-col justify-between space-y-5 h-full`}
      >
        <div className="space-y-4">
          <div>
            <span
              style={{ color: coverageMuted }}
              className="text-xs font-extrabold uppercase tracking-wider opacity-85"
            >
              {t(processCoverage.coverageBadgeEn, processCoverage.coverageBadgeBn)}
            </span>
            <h3
              style={{ ...headingFontStyle, color: coverageText }}
              className="text-xl font-extrabold mt-0.5"
            >
              {t(processCoverage.coverageTitleEn, processCoverage.coverageTitleBn)}
            </h3>
          </div>

          {visibleZones.map((zone) => (
            <div
              key={zone.id}
              style={{
                backgroundColor: zone.bgColor,
                color: zone.textColor,
                borderColor: zone.borderColor,
              }}
              className="p-4 rounded-xl border space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold flex items-center gap-1.5">
                  {renderCustomIcon(zone.icon, 'w-4 h-4 shrink-0')}
                  {t(zone.titleEn, zone.titleBn)}
                </span>
                <span
                  style={{
                    backgroundColor: zone.badgeBgColor,
                    color: zone.badgeTextColor,
                  }}
                  className="text-[11px] font-extrabold px-2 py-0.5 rounded-full shrink-0"
                >
                  {zone.badgeText}
                </span>
              </div>
              <p className="text-xs font-medium leading-relaxed opacity-90">
                {t(zone.descriptionEn, zone.descriptionBn)}
              </p>
            </div>
          ))}
        </div>

        {processCoverage.showBottomLinks && (
          <div
            style={{ borderColor: coverageBorder }}
            className="pt-2 border-t flex flex-wrap items-center justify-between gap-3"
          >
            <button
              type="button"
              onClick={() => !previewMode && navigate('/about')}
              style={{ color: coverageText }}
              className="text-xs font-extrabold hover:underline cursor-pointer"
            >
              {t(processCoverage.aboutLinkEn, processCoverage.aboutLinkBn)}
            </button>
            <button
              type="button"
              onClick={() => !previewMode && navigate('/contact')}
              style={{ color: coverageText }}
              className="text-xs font-extrabold hover:underline cursor-pointer"
            >
              {t(processCoverage.contactLinkEn, processCoverage.contactLinkBn)}
            </button>
          </div>
        )}
      </div>
    );

    const coverageCol = processCoverage.showCoverageCard ? (
      <div
        className={
          !processCoverage.showProcessCard || processCoverage.layoutOrder === 'stacked'
            ? 'lg:col-span-12'
            : 'lg:col-span-5'
        }
      >
        <PreviewSelectableZone
          zoneId="coverage_card"
          label="Delivery Coverage Card"
          previewMode={previewMode}
          selectedZone={selectedZone}
          onSelectZone={onSelectZone}
          className="h-full"
        >
          {coverageCardInner}
        </PreviewSelectableZone>
      </div>
    ) : null;

    return (
      <section key={key} className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {processCoverage.layoutOrder === 'coverage_left' ? (
          <>
            {coverageCol}
            {processCol}
          </>
        ) : (
          <>
            {processCol}
            {coverageCol}
          </>
        )}
      </section>
    );
  };

  const renderCustomBlockSection = (sec: HomepageSectionEntry) => {
    if (!sec.customBlock) return null;
    return (
      <PreviewSelectableZone
        key={sec.id}
        zoneId={`section:${sec.id}`}
        label={sec.title || 'Custom Section'}
        previewMode={previewMode}
        selectedZone={selectedZone}
        onSelectZone={onSelectZone}
      >
        <CustomSectionRenderer
          section={sec}
          cardRadius={pageTheme.cardRadius}
          onNavigateTarget={handleNavigateTarget}
          previewMode={previewMode}
        />
      </PreviewSelectableZone>
    );
  };

  return (
    <div style={bodyFontStyle} className={spacingClass}>
      {hpConfig.sections
        .filter((sec) => sec.visible)
        .map((sec) => {
          if (sec.type === 'hero') return renderHeroSection(sec.id);
          if (sec.type === 'divisions') return renderDivisionsSection(sec.id);
          if (sec.type === 'process_coverage') return renderProcessCoverageSection(sec.id);
          if (sec.type === 'custom_block') return renderCustomBlockSection(sec);
          return null;
        })}
    </div>
  );
};
