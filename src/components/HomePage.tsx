import React from 'react';
import { useTailor } from '../context/TailorContext';
import { useRouter } from '../context/RouterContext';
import { useAuth } from '../context/AuthContext';
import {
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
import { PromoBannerSlider } from './homepage/PromoBannerSlider';
import { PreviewSelectableZone } from './homepage/PreviewSelectableZone';
import {
  ShieldCheck,
  CheckCircle2,
  ArrowRight,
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
  const { t, setActiveStep, updateFabricDetails, shopSettings, homepageConfig } = useTailor();
  const { navigate } = useRouter();
  const { user } = useAuth();

  const hpConfig = configOverride || homepageConfig;
  const { hero, divisions, processCoverage, pageTheme } = hpConfig;

  const headingFontStyle = { fontFamily: resolveFontFamilyCss(pageTheme.headingFont) };
  const bodyFontStyle = { fontFamily: resolveFontFamilyCss(pageTheme.bodyFont) };
  const radiusClass = resolveCardRadiusClass(pageTheme.cardRadius);

  const liveRadiusKm =
    typeof shopSettings?.pickupServiceRadiusKm === 'number' &&
    shopSettings.pickupServiceRadiusKm > 0
      ? shopSettings.pickupServiceRadiusKm
      : 3;
  const liveHotline = shopSettings?.hotline?.trim() || '';
  const liveAddress = shopSettings?.address?.trim() || '';

  const toBanglaDigits = (value: number | string) =>
    String(value).replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[Number(d)]);

  const formatRadiusEn = (text: string) =>
    text.replace(/(~?\s*)3(\s*km)/gi, `$1${liveRadiusKm}$2`);

  const formatRadiusBn = (text: string) =>
    text.replace(/৩(\s*কি\.মি\.)/g, `${toBanglaDigits(liveRadiusKm)}$1`);

  const sanitizeTelHref = (phone: string) => {
    const cleaned = phone.replace(/[^+\d]/g, '');
    return cleaned ? `tel:${cleaned}` : '';
  };

  const handleNavigateTarget = (targetType: NavTargetType, customUrl?: string) => {
    if (previewMode) return;
    switch (targetType) {
      case 'home':
        setActiveStep('home');
        break;
      case 'tailoring':
        updateFabricDetails({ fabricSource: 'customer_provided' });
        setActiveStep('catalog');
        break;
      case 'fabrics':
        updateFabricDetails({ fabricSource: 'shop_fabric' });
        setActiveStep('fabric_catalog');
        break;
      case 'clothes':
        navigate('/ready-made');
        break;
      case 'accessories':
        navigate('/accessories');
        break;
      case 'track':
        setActiveStep('track_orders');
        break;
      case 'account':
      case 'login':
        navigate(user && user.role === 'customer' ? '/account' : '/login');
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
      ? 'text-xl sm:text-2xl lg:text-3xl'
      : hero.headingSize === 'md'
      ? 'text-2xl sm:text-3xl lg:text-4xl'
      : hero.headingSize === 'xl'
      ? 'text-2xl sm:text-4xl lg:text-5xl'
      : 'text-2xl sm:text-3xl lg:text-4xl';

  const heroPaddingClass =
    hero.paddingSize === 'compact'
      ? 'px-4 py-3 sm:px-6 sm:py-4 lg:px-8 lg:py-5'
      : hero.paddingSize === 'spacious'
      ? 'px-5 py-5 sm:px-10 sm:py-8 lg:px-14 lg:py-10'
      : 'px-4 py-3.5 sm:px-8 sm:py-6 lg:px-10 lg:py-7';

  const heroBackgroundStyle: React.CSSProperties = {
    ...resolveSurfaceStyle(hero.surfaceBackground, hero.bgSolidColor),
    color: hero.textColor || '#FCFBF8',
    borderColor: hero.borderColor || '#9BA3B0',
  };

  const renderHeroSection = (key: string) => {
    const isSignedInCustomer = Boolean(user && user.role === 'customer' && !previewMode);
    const configuredLoginBtn = hero.buttons.find(
      (b) => b.id === 'hero_btn_login' || b.targetType === 'login' || b.targetType === 'account'
    );
    const legacyTailoringBtn = hero.buttons.find((b) => b.id === 'hero_btn_tailoring');
    const isTranslucentOldBg =
      !configuredLoginBtn?.bgColor || configuredLoginBtn.bgColor.toLowerCase().startsWith('rgba(');
    const primaryBtn = {
      id: 'hero_btn_login',
      labelEn: isSignedInCustomer
        ? 'My Account'
        : configuredLoginBtn?.labelEn &&
          configuredLoginBtn.labelEn !== 'Customer Login' &&
          configuredLoginBtn.labelEn !== 'Login / Create Account' &&
          configuredLoginBtn.labelEn !== 'Login / New Account' &&
          configuredLoginBtn.labelEn !== 'Sign in / Create Account' &&
          configuredLoginBtn.labelEn !== 'Sign in / Create new'
        ? configuredLoginBtn.labelEn
        : 'Log in / Create new',
      labelBn: isSignedInCustomer
        ? 'আমার অ্যাকাউন্ট'
        : configuredLoginBtn?.labelBn &&
          configuredLoginBtn.labelBn !== 'লগইন / অ্যাকাউন্ট' &&
          configuredLoginBtn.labelBn !== 'লগইন / অ্যাকাউন্ট খুলুন' &&
          configuredLoginBtn.labelBn !== 'লগইন / নতুন অ্যাকাউন্ট' &&
          configuredLoginBtn.labelBn !== 'সাইন ইন / অ্যাকাউন্ট খুলুন' &&
          configuredLoginBtn.labelBn !== 'সাইন ইন / নতুন অ্যাকাউন্ট'
        ? configuredLoginBtn.labelBn
        : 'লগইন / নতুন অ্যাকাউন্ট',
      targetType: (isSignedInCustomer ? 'account' : 'login') as NavTargetType,
      bgColor: isTranslucentOldBg
        ? legacyTailoringBtn?.bgColor || '#FCFBF8'
        : configuredLoginBtn.bgColor,
      textColor: isTranslucentOldBg
        ? legacyTailoringBtn?.textColor || '#0F172A'
        : configuredLoginBtn.textColor,
      icon: configuredLoginBtn?.icon || ('user' as const),
      customUrl: configuredLoginBtn?.customUrl,
    };
    const secondaryBtns = hero.buttons.filter(
      (b) =>
        b.visible &&
        b.id !== 'hero_btn_tailoring' &&
        b.id !== 'hero_btn_login' &&
        b.targetType !== 'login' &&
        b.targetType !== 'account'
    );
    const heroMutedColor = hero.mutedTextColor || hero.textColor || '#E8ECF2';

    const textColumn = (
      <div className="lg:col-span-12 space-y-2 sm:space-y-3 lg:space-y-4">
        <h1
          style={{ ...headingFontStyle, color: hero.textColor }}
          className={`${heroHeadingSizeClass} font-extrabold tracking-tight leading-snug sm:leading-tight [text-wrap:balance] text-center`}
        >
          {t(hero.headingEn, hero.headingBn)}
        </h1>

        {hero.showSubtitle && (
          <p
            style={{ color: heroMutedColor, opacity: 0.94 }}
            className="text-sm sm:text-base lg:text-lg leading-relaxed lg:leading-relaxed max-w-2xl lg:max-w-3xl font-medium text-center mx-auto"
          >
            {t(hero.subtitleEn, hero.subtitleBn)}
          </p>
        )}

        <div className="flex justify-center pt-0.5 sm:pt-1 lg:pt-2">
          <div className="flex flex-nowrap items-center justify-center gap-1.5 sm:gap-2.5 lg:gap-3.5 max-w-full">
            <button
              key={primaryBtn.id}
              id={previewMode ? undefined : 'hero-login-button'}
              type="button"
              onClick={() => handleNavigateTarget(primaryBtn.targetType, primaryBtn.customUrl)}
              style={{
                backgroundColor: primaryBtn.bgColor,
                color: primaryBtn.textColor,
              }}
              className="min-h-[34px] sm:min-h-[38px] lg:min-h-[42px] px-2.5 min-[380px]:px-3 sm:px-4.5 lg:px-5.5 py-1 sm:py-1.5 lg:py-2 rounded-lg sm:rounded-xl border border-transparent hover:opacity-95 font-bold text-xs sm:text-sm lg:text-[15px] leading-tight inline-flex items-center justify-center gap-1 sm:gap-1.5 lg:gap-2 shadow-sm transition-all cursor-pointer whitespace-nowrap shrink-0"
            >
              {renderCustomIcon(primaryBtn.icon, 'w-3.5 h-3.5 sm:w-4 sm:h-4 lg:w-4.5 lg:h-4.5 shrink-0')}
              <span className="text-center whitespace-nowrap">{t(primaryBtn.labelEn, primaryBtn.labelBn)}</span>
            </button>

            {secondaryBtns.map((btn) => (
              <button
                key={btn.id}
                type="button"
                onClick={() => handleNavigateTarget(btn.targetType, btn.customUrl)}
                style={{
                  backgroundColor: primaryBtn.bgColor,
                  color: primaryBtn.textColor,
                }}
                className="min-h-[34px] sm:min-h-[38px] lg:min-h-[42px] px-2.5 min-[380px]:px-3 sm:px-4.5 lg:px-5.5 py-1 sm:py-1.5 lg:py-2 rounded-lg sm:rounded-xl border border-transparent hover:opacity-95 font-bold text-xs sm:text-sm lg:text-[15px] leading-tight inline-flex items-center justify-center gap-1 sm:gap-1.5 lg:gap-2 shadow-sm transition-all cursor-pointer whitespace-nowrap shrink-0"
              >
                {renderCustomIcon(btn.icon, 'w-3.5 h-3.5 sm:w-4 sm:h-4 lg:w-4.5 lg:h-4.5 shrink-0')}
                <span className="text-center whitespace-nowrap">{t(btn.labelEn, btn.labelBn)}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    );

    const sectionEl = (
      <section
        key={key}
        style={heroBackgroundStyle}
        className={`relative overflow-hidden ${radiusClass} sm:rounded-3xl ${heroPaddingClass} border shadow-md`}
      >
        <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 items-center">
          {textColumn}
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

  const renderBottomShopCardSection = () => {
    if (!hero.shopCard.visible) return null;

    const visibleInfoRows = hero.shopCard.infoRows.filter((r) => r.visible);
    const shopCardSurfaceStyle = resolveSurfaceStyle(
      hero.shopCard.surfaceBackground,
      hero.shopCard.bgColor
    );
    const shopCardText = hero.shopCard.textColor || '#0F172A';
    const shopCardBorder = hero.shopCard.borderColor || '#C5CBD4';

    const shopCardInner = (
      <div
        style={{
          ...shopCardSurfaceStyle,
          color: shopCardText,
          borderColor: shopCardBorder,
        }}
        className={`${radiusClass} px-3 py-2 sm:px-3.5 sm:py-2.5 lg:p-6 border shadow-lg space-y-1.5 lg:space-y-4`}
      >
        <div
          style={{ borderColor: shopCardBorder }}
          className="flex items-center justify-between gap-2 lg:gap-3 border-b pb-1.5 lg:pb-3.5"
        >
          <div className="flex items-center gap-2 lg:gap-3 min-w-0">
            {hero.shopCard.logoImageUrl ? (
              <img
                src={hero.shopCard.logoImageUrl}
                alt="Atelier Logo"
                style={{ borderColor: shopCardBorder }}
                className="w-7 h-7 lg:w-10 lg:h-10 rounded-lg lg:rounded-xl object-cover border shadow-xs shrink-0"
              />
            ) : (
              <div
                style={{ backgroundColor: hero.shopCard.iconBgColor }}
                className="w-7 h-7 lg:w-10 lg:h-10 rounded-lg lg:rounded-xl text-[#FCFBF8] flex items-center justify-center shadow-xs shrink-0"
              >
                <Building2 className="w-3.5 h-3.5 lg:w-5 lg:h-5" />
              </div>
            )}
            <div className="min-w-0">
              <h2
                style={{ ...headingFontStyle, color: shopCardText }}
                className="text-sm sm:text-base lg:text-xl font-extrabold leading-tight truncate"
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
              className="px-2 py-0.5 lg:px-3 lg:py-1 rounded-full text-[10px] lg:text-[13.5px] font-bold leading-none whitespace-nowrap shrink-0"
            >
              {t(hero.shopCard.statusBadgeEn, hero.shopCard.statusBadgeBn)}
            </span>
          )}
        </div>

        <div className="space-y-1.5 lg:space-y-3">
          {visibleInfoRows.length > 0 &&
            (() => {
              const resolveRowDisplay = (row: (typeof visibleInfoRows)[number]) => {
                const isLocationRow = row.id === 'row_location' || row.icon === 'map_pin';
                const isPhoneRow = row.id === 'row_phone' || row.icon === 'phone';

                let titleText = t(row.titleEn, row.titleBn);
                let subtitleText = t(
                  formatRadiusEn(row.subtitleEn),
                  formatRadiusBn(row.subtitleBn)
                );
                let telHref = '';

                if (
                  isLocationRow &&
                  liveAddress &&
                  row.titleEn.trim() === 'Oxygen, Chattogram, Bangladesh'
                ) {
                  titleText = liveAddress;
                }

                if (isPhoneRow) {
                  const isPlaceholder =
                    !row.subtitleEn?.trim() ||
                    row.subtitleEn.trim() === '+880 1800-000000';
                  subtitleText =
                    isPlaceholder && liveHotline
                      ? liveHotline
                      : t(row.subtitleEn, row.subtitleBn);
                  telHref = sanitizeTelHref(subtitleText);
                }

                return { titleText, subtitleText, telHref };
              };

              const firstRow = visibleInfoRows[0];
              const firstDisplay = firstRow ? resolveRowDisplay(firstRow) : null;

              return (
                <>
                  {firstRow && firstDisplay && (
                    <div
                      style={{
                        backgroundColor: firstRow.bgColor,
                        borderColor: shopCardBorder,
                        color: '#0F172A',
                      }}
                      className="flex items-start gap-2 lg:gap-3 px-2.5 py-1.5 lg:px-4 lg:py-3 rounded-lg lg:rounded-xl border"
                    >
                      {renderCustomIcon(firstRow.icon, 'w-3.5 h-3.5 lg:w-4.5 lg:h-4.5 shrink-0 mt-0.5')}
                      <div className="min-w-0">
                        <p className="text-xs lg:text-[15.5px] font-bold leading-tight lg:leading-snug">
                          {firstDisplay.titleText}
                        </p>
                        {firstDisplay.subtitleText &&
                          (firstDisplay.telHref ? (
                            <a
                              href={firstDisplay.telHref}
                              onClick={(e) => {
                                if (previewMode) e.preventDefault();
                              }}
                              className="text-[11px] lg:text-[14px] font-medium leading-tight lg:leading-relaxed lg:mt-0.5 opacity-85 hover:underline inline-block font-mono tabular-nums"
                            >
                              {firstDisplay.subtitleText}
                            </a>
                          ) : (
                            <p className="text-[11px] lg:text-[14px] font-medium leading-tight lg:leading-relaxed lg:mt-0.5 opacity-85">
                              {firstDisplay.subtitleText}
                            </p>
                          ))}
                      </div>
                    </div>
                  )}

                  {visibleInfoRows.length > 1 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 lg:gap-3.5">
                      {visibleInfoRows.slice(1).map((row) => {
                        const display = resolveRowDisplay(row);
                        return (
                          <div
                            key={row.id}
                            style={{
                              backgroundColor: row.bgColor,
                              borderColor: shopCardBorder,
                              color: '#0F172A',
                            }}
                            className="flex items-start gap-2 lg:gap-3 px-2.5 py-1.5 lg:px-4 lg:py-3 rounded-lg lg:rounded-xl border"
                          >
                            {renderCustomIcon(row.icon, 'w-3.5 h-3.5 lg:w-4.5 lg:h-4.5 shrink-0 mt-0.5')}
                            <div className="min-w-0">
                              <p className="text-xs lg:text-[15.5px] font-bold leading-tight lg:leading-snug">
                                {display.titleText}
                              </p>
                              {display.subtitleText &&
                                (display.telHref ? (
                                  <a
                                    href={display.telHref}
                                    onClick={(e) => {
                                      if (previewMode) e.preventDefault();
                                    }}
                                    className="text-[11px] lg:text-[14px] font-medium leading-tight lg:leading-relaxed lg:mt-0.5 opacity-85 hover:underline inline-block font-mono tabular-nums"
                                  >
                                    {display.subtitleText}
                                  </a>
                                ) : (
                                  <p className="text-[11px] lg:text-[14px] font-medium leading-tight lg:leading-relaxed lg:mt-0.5 opacity-85">
                                    {display.subtitleText}
                                  </p>
                                ))}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              );
            })()}

          {hero.shopCard.showGuaranteeBar && (
            <div
              style={{
                backgroundColor: hero.shopCard.guaranteeBgColor,
                color: hero.shopCard.guaranteeTextColor,
                borderColor: shopCardBorder,
              }}
              className="flex items-center justify-between gap-2 lg:gap-3 px-2.5 py-1 lg:px-4 lg:py-3 rounded-lg lg:rounded-xl border text-xs lg:text-[15px] font-semibold leading-tight lg:leading-snug"
            >
              <span className="flex items-center gap-1.5 lg:gap-2">
                <ShieldCheck className="w-3.5 h-3.5 lg:w-4.5 lg:h-4.5 shrink-0" />
                {t(hero.shopCard.guaranteeTextEn, hero.shopCard.guaranteeTextBn)}
              </span>
              <span className="font-bold shrink-0">
                {hero.shopCard.guaranteeRightBadge}
              </span>
            </div>
          )}
        </div>
      </div>
    );

    return (
      <section>
        <PreviewSelectableZone
          zoneId="hero_card"
          label="Hero Shop Card"
          previewMode={previewMode}
          selectedZone={selectedZone}
          onSelectZone={onSelectZone}
        >
          {shopCardInner}
        </PreviewSelectableZone>
      </section>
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
    const divBorderColor = divisions.borderColor || pageTheme.borderColor || '#DCE0E6';

    const sectionEl = (
      <section
        key={key}
        style={divSectionStyle}
        className={`space-y-5 ${hasSectionBg ? `${radiusClass} border p-5 sm:p-7` : ''}`}
      >
        {divisions.showSectionHeader && (
          <div className="flex flex-col items-center text-center">
            <div className="max-w-full">
              <h2
                style={{ ...headingFontStyle, color: divTextColor }}
                className="text-xs min-[355px]:text-sm min-[420px]:text-base sm:text-2xl lg:text-[28px] font-extrabold text-center leading-snug tracking-tight whitespace-nowrap"
              >
                {t(divisions.titleEn, divisions.titleBn)}
              </h2>
            </div>
            <div className="mt-1.5 sm:mt-2 w-full flex items-start" aria-hidden="true">
              <span
                style={{ backgroundColor: divBorderColor }}
                className="h-px flex-1"
              />
              <svg
                viewBox="0 0 24 14"
                className="w-5 h-3 sm:w-6 sm:h-3.5 shrink-0 drop-shadow-[0_2px_2px_rgba(15,23,42,0.22)]"
                fill="none"
                aria-hidden="true"
              >
                <polygon points="0,0 12,13 24,0" fill={divTextColor} opacity="0.9" />
                <polygon points="0,0 12,13 12,0" fill="#FFFFFF" opacity="0.28" />
                <polygon points="12,0 12,13 24,0" fill="#000000" opacity="0.24" />
                <line x1="12" y1="0.4" x2="12" y2="12.5" stroke="#FFFFFF" strokeOpacity="0.45" strokeWidth="0.8" />
                <line x1="0.5" y1="0.4" x2="23.5" y2="0.4" stroke="#FFFFFF" strokeOpacity="0.35" strokeWidth="0.8" />
              </svg>
              <span
                style={{ backgroundColor: divBorderColor }}
                className="h-px flex-1"
              />
            </div>
          </div>
        )}

        <div className={`grid ${gridColsClass} gap-2.5 sm:gap-3 lg:gap-5`}>
          {visibleCards.map((card) => {
            const cardSurface = resolveSurfaceStyle(card.surfaceBackground, card.cardBgColor);
            const cardText = card.textColor || '#0F172A';
            const cardMuted = card.mutedTextColor || cardText;
            const cardBorder = card.borderColor || '#C5CBD4';
            const cardDescription = t(card.descriptionEn, card.descriptionBn);

            return (
              <div
                key={card.id}
                style={{
                  ...cardSurface,
                  color: cardText,
                  borderColor: cardBorder,
                }}
                className={`${radiusClass} border px-2.5 py-1.5 sm:px-3 sm:py-2 lg:p-5 shadow-xs hover:shadow-md transition-all flex flex-col justify-between`}
              >
                <div className="space-y-1 lg:space-y-3">
                  {card.imageUrl && (
                    <div
                      style={{ borderColor: cardBorder }}
                      className="w-full h-24 sm:h-28 lg:h-36 rounded-lg lg:rounded-xl overflow-hidden border"
                    >
                      <img
                        src={card.imageUrl}
                        alt={t(card.titleEn, card.titleBn)}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </div>
                  )}

                  <div className="space-y-0.5 lg:space-y-2">
                    <div className="flex items-center gap-2 lg:gap-3">
                      <div
                        style={{ backgroundColor: card.iconBgColor }}
                        className="w-6 h-6 lg:w-9 lg:h-9 rounded-md lg:rounded-lg text-[#FCFBF8] flex items-center justify-center shadow-xs shrink-0"
                      >
                        {renderCustomIcon(card.icon, 'w-3.5 h-3.5 lg:w-4.5 lg:h-4.5')}
                      </div>
                      <h3
                        style={{ ...headingFontStyle, color: cardText }}
                        className="text-sm lg:text-[18px] font-bold leading-tight lg:leading-snug min-w-0"
                      >
                        {t(card.titleEn, card.titleBn)}
                      </h3>
                    </div>
                    {cardDescription && (
                      <p
                        style={{ color: cardMuted }}
                        className="text-xs lg:text-[15px] font-normal leading-tight lg:leading-relaxed opacity-90"
                      >
                        {cardDescription}
                      </p>
                    )}
                  </div>

                  {card.bullets.length > 0 && (
                    <ul
                      style={{ borderColor: cardBorder, color: cardText }}
                      className="space-y-0.5 lg:space-y-2 pt-1 lg:pt-3 border-t text-xs lg:text-[14.5px] leading-tight lg:leading-relaxed font-medium"
                    >
                      {card.bullets.map((b) => (
                        <li key={b.id} className="flex items-start gap-1.5 lg:gap-2">
                          <CheckCircle2 className="w-3 h-3 lg:w-4 lg:h-4 text-emerald-600 shrink-0 mt-0.5 lg:mt-1" />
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
                  className="mt-1.5 lg:mt-4 w-full py-1 lg:py-2.5 px-2.5 lg:px-4 lg:min-h-[40px] rounded-lg lg:rounded-xl hover:opacity-95 font-bold text-xs lg:text-[14.5px] leading-tight flex items-center justify-center gap-1.5 lg:gap-2 shadow-xs transition-all cursor-pointer"
                >
                  {renderCustomIcon(card.icon, 'w-3.5 h-3.5 lg:w-4 lg:h-4 shrink-0')}
                  <span>{t(card.buttonLabelEn, card.buttonLabelBn)}</span>
                  <ArrowRight className="w-3.5 h-3.5 lg:w-4 lg:h-4 shrink-0" />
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
    const visibleZones = processCoverage.zones.filter((z) => z.visible);

    const coverageSurfaceStyle = resolveSurfaceStyle(
      processCoverage.coverageSurface,
      processCoverage.coverageCardBgColor
    );
    const coverageText = processCoverage.coverageTextColor || '#0F172A';
    const coverageMuted = processCoverage.coverageMutedTextColor || coverageText;
    const coverageBorder = processCoverage.coverageBorderColor || '#C5CBD4';

    const coverageBadge = t(processCoverage.coverageBadgeEn, processCoverage.coverageBadgeBn);

    const coverageCardInner = (
      <div
        style={{
          ...coverageSurfaceStyle,
          color: coverageText,
          borderColor: coverageBorder,
        }}
        className={`${radiusClass} border px-3 py-2 sm:px-3.5 sm:py-2.5 lg:p-6 shadow-xs flex flex-col justify-between space-y-2 lg:space-y-4 h-full`}
      >
        <div className="space-y-1.5 lg:space-y-3">
          <div className="lg:space-y-1">
            {coverageBadge && (
              <span
                style={{ color: coverageMuted }}
                className="block text-[10px] lg:text-[13.5px] font-bold uppercase tracking-wider leading-none lg:leading-snug opacity-85"
              >
                {coverageBadge}
              </span>
            )}
            <h3
              style={{ ...headingFontStyle, color: coverageText }}
              className="text-sm sm:text-base lg:text-xl font-extrabold leading-tight"
            >
              {t(processCoverage.coverageTitleEn, processCoverage.coverageTitleBn)}
            </h3>
          </div>

          {visibleZones.map((zone) => {
            const zoneDescription = t(
              formatRadiusEn(zone.descriptionEn),
              formatRadiusBn(zone.descriptionBn)
            );
            return (
              <div
                key={zone.id}
                style={{
                  backgroundColor: zone.bgColor,
                  color: zone.textColor,
                  borderColor: zone.borderColor,
                }}
                className="px-2.5 py-1.5 lg:px-4 lg:py-3.5 rounded-lg lg:rounded-xl border space-y-0.5 lg:space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2 lg:gap-3">
                  <span className="text-xs lg:text-[15.5px] font-bold flex items-center gap-1.5 lg:gap-2 leading-tight lg:leading-snug">
                    {renderCustomIcon(zone.icon, 'w-3.5 h-3.5 lg:w-4.5 lg:h-4.5 shrink-0')}
                    {t(formatRadiusEn(zone.titleEn), formatRadiusBn(zone.titleBn))}
                  </span>
                  {zone.badgeText && (
                    <span
                      style={{
                        backgroundColor: zone.badgeBgColor,
                        color: zone.badgeTextColor,
                      }}
                      className="text-[10px] lg:text-[13.5px] font-bold px-2 py-0.5 lg:px-3 lg:py-1 rounded-full leading-none shrink-0"
                    >
                      {zone.badgeText}
                    </span>
                  )}
                </div>
                {zoneDescription && (
                  <p className="text-xs lg:text-[15px] font-normal leading-tight lg:leading-relaxed opacity-90">
                    {zoneDescription}
                  </p>
                )}
              </div>
            );
          })}
        </div>

        {processCoverage.showBottomLinks && (
          <div
            style={{ borderColor: coverageBorder }}
            className="pt-1.5 lg:pt-3 border-t flex flex-wrap items-center justify-between gap-2 lg:gap-4"
          >
            <button
              type="button"
              onClick={() => !previewMode && navigate('/about')}
              style={{ color: coverageText }}
              className="text-xs lg:text-[14.5px] font-bold leading-tight hover:underline cursor-pointer py-0"
            >
              {t(processCoverage.aboutLinkEn, processCoverage.aboutLinkBn)}
            </button>
            <button
              type="button"
              onClick={() => !previewMode && navigate('/contact')}
              style={{ color: coverageText }}
              className="text-xs lg:text-[14.5px] font-bold leading-tight hover:underline cursor-pointer py-0"
            >
              {t(processCoverage.contactLinkEn, processCoverage.contactLinkBn)}
            </button>
          </div>
        )}
      </div>
    );

    const coverageCol = processCoverage.showCoverageCard ? (
      <div className="lg:col-span-12">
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

    if (!coverageCol) return null;

    return (
      <section key={key} className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {coverageCol}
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

  const renderPromoSliderSection = (key: string) => {
    const sliderConfig = hpConfig.promoSlider;
    const hasVisibleSlides =
      sliderConfig?.enabled &&
      Array.isArray(sliderConfig.slides) &&
      sliderConfig.slides.some((s) => s.visible);

    if (!hasVisibleSlides) {
      if (!previewMode) return null;
      return (
        <PreviewSelectableZone
          key={key}
          zoneId="promo_slider"
          label="Promo Banner Slider (Hidden)"
          previewMode={previewMode}
          selectedZone={selectedZone}
          onSelectZone={onSelectZone}
        >
          <div className={`${radiusClass} border border-dashed border-[#C5CBD4] bg-[#FCFBF8] px-4 py-3 text-center text-xs font-semibold text-[#475569]`}>
            {t(
              'Promo Banner Slider is currently hidden — click to enable or add slides',
              'প্রমো ব্যানার স্লাইডার বন্ধ আছে — চালু করতে এখানে ক্লিক করুন'
            )}
          </div>
        </PreviewSelectableZone>
      );
    }

    return (
      <PreviewSelectableZone
        key={key}
        zoneId="promo_slider"
        label="Promo Banner Slider"
        previewMode={previewMode}
        selectedZone={selectedZone}
        onSelectZone={onSelectZone}
      >
        <PromoBannerSlider
          config={sliderConfig}
          cardRadius={pageTheme.cardRadius}
          headingFontStyle={headingFontStyle}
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
          if (sec.type === 'promo_slider') return renderPromoSliderSection(sec.id);
          if (sec.type === 'hero') return renderHeroSection(sec.id);
          if (sec.type === 'divisions') return renderDivisionsSection(sec.id);
          if (sec.type === 'process_coverage') return renderProcessCoverageSection(sec.id);
          if (sec.type === 'custom_block') return renderCustomBlockSection(sec);
          return null;
        })}
      {renderBottomShopCardSection()}
    </div>
  );
};
