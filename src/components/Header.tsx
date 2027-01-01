import React, { useState } from 'react';
import { useTailor } from '../context/TailorContext';
import { useAuth } from '../context/AuthContext';
import { useRouter } from '../context/RouterContext';
import { useReadyMadeCart } from '../context/ReadyMadeCartContext';
import { useWishlist } from '../context/WishlistContext';
import {
  CustomIconName,
  NavTargetType,
  HomepageCustomizationConfig,
  StudioZoneId,
} from '../data/defaultHomepageConfig';
import { resolveFontFamilyCss, resolveSurfaceStyle } from '../utils/surfaceStyles';
import { toBengaliNumerals } from '../utils/currency';
import { PreviewSelectableZone } from './homepage/PreviewSelectableZone';
import { ViewportPortal } from './common/ViewportPortal';
import { 
  Scissors, 
  Layers,
  Shirt,
  Briefcase,
  ShoppingBag,
  User, 
  LogOut, 
  Globe,
  Home,
  Package,
  Sparkles,
  Phone,
  MapPin,
  Clock,
  ShieldCheck,
  Truck,
  Award,
  Ruler,
  Menu,
  X,
  Info,
  Heart,
  HelpCircle
} from 'lucide-react';

export const renderCustomIcon = (icon: CustomIconName, className = 'w-3.5 h-3.5 shrink-0') => {
  switch (icon) {
    case 'home':
      return <Home className={className} />;
    case 'scissors':
      return <Scissors className={className} />;
    case 'layers':
      return <Layers className={className} />;
    case 'shirt':
      return <Shirt className={className} />;
    case 'briefcase':
      return <Briefcase className={className} />;
    case 'package':
      return <Package className={className} />;
    case 'user':
      return <User className={className} />;
    case 'sparkles':
      return <Sparkles className={className} />;
    case 'phone':
      return <Phone className={className} />;
    case 'map_pin':
      return <MapPin className={className} />;
    case 'clock':
      return <Clock className={className} />;
    case 'shield':
      return <ShieldCheck className={className} />;
    case 'truck':
      return <Truck className={className} />;
    case 'award':
      return <Award className={className} />;
    case 'ruler':
      return <Ruler className={className} />;
    default:
      return <Scissors className={className} />;
  }
};

interface HeaderProps {
  configOverride?: HomepageCustomizationConfig;
  previewMode?: boolean;
  selectedZone?: StudioZoneId | null;
  onSelectZone?: (zoneId: StudioZoneId) => void;
}

export const Header: React.FC<HeaderProps> = ({
  configOverride,
  previewMode = false,
  selectedZone,
  onSelectZone,
}) => {
  const { lang, setLang, t, activeStep, setActiveStep, homepageConfig, shopSettings } = useTailor();
  const { user, logout } = useAuth();
  const { currentPath, fullUrl, search, navigate, getCatalogUrl } = useRouter();
  const { cartCount, setIsCartOpen } = useReadyMadeCart();
  const { wishlistCount } = useWishlist();
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  const buildLoginUrl = () => {
    const clean = currentPath.split('?')[0];
    if (clean && clean !== '/login' && clean !== '/signup' && clean !== '/account') {
      return `/login?redirect=${encodeURIComponent(fullUrl)}`;
    }
    return '/login';
  };

  const hpConfig = configOverride || homepageConfig;
  const hCfg = hpConfig.header;
  const headingFontStyle = { fontFamily: resolveFontFamilyCss(hpConfig.pageTheme.headingFont) };
  const bodyFontStyle = { fontFamily: resolveFontFamilyCss(hpConfig.pageTheme.bodyFont) };
  const headerSurfaceStyle = resolveSurfaceStyle(hCfg.surfaceBackground, hCfg.bgColor);
  const headerTextColor = hCfg.textColor || '#1E2530';
  const headerMutedColor = hCfg.mutedTextColor || headerTextColor;
  const headerBorderColor = hCfg.borderColor || '#DCE0E6';
  const headerHeightClass =
    hCfg.heightPreset === 'compact'
      ? 'h-12 sm:h-14 lg:h-[58px]'
      : hCfg.heightPreset === 'tall'
      ? 'h-16 sm:h-20 lg:h-[78px]'
      : 'h-14 sm:h-16 lg:h-[68px]';

  // Authoritative single active nav item resolution (guarantees mutual exclusion)
  const getActiveNav = (): NavTargetType | null => {
    const clean = currentPath.split('?')[0].split('#')[0] || '/';
    const normalized = clean.length > 1 ? clean.replace(/\/+$/, '') : clean;
    if (normalized === '/accessories' || normalized.startsWith('/accessories/')) return 'accessories';
    if (normalized === '/ready-made' || normalized.startsWith('/ready-made/')) return 'clothes';
    if (normalized === '/fabric-catalog' || (normalized === '/' && activeStep === 'fabric_catalog')) return 'fabrics';
    if (normalized === '/catalog' || (normalized === '/' && activeStep === 'catalog')) return 'tailoring';
    if (normalized === '/track-orders' || normalized === '/track' || (normalized === '/' && activeStep === 'track_orders')) return 'track';
    if (normalized === '/about') return 'about';
    if (normalized === '/contact') return 'contact';
    if (normalized === '/account') return 'account';
    if (normalized === '/login') return 'login';
    if ((normalized === '/' || normalized === '/home') && activeStep === 'home') return 'home';
    return null;
  };

  const activeNav = getActiveNav();

  const handleNavClick = (targetType: NavTargetType, customUrl?: string) => {
    const scrollToTop = () => window.scrollTo({ top: 0, behavior: 'smooth' });
    switch (targetType) {
      case 'home':
        if (currentPath === '/' && activeStep === 'home') {
          scrollToTop();
        } else {
          setActiveStep('home');
        }
        break;
      case 'tailoring':
        if (currentPath === '/catalog') {
          scrollToTop();
        } else {
          setActiveStep('catalog');
        }
        break;
      case 'fabrics':
        if (currentPath === '/fabric-catalog' && !search.includes('mode=picker')) {
          scrollToTop();
        } else {
          setActiveStep('fabric_catalog');
        }
        break;
      case 'clothes':
        if (currentPath === '/ready-made') {
          scrollToTop();
        } else {
          navigate(getCatalogUrl('/ready-made'));
        }
        break;
      case 'accessories':
        if (currentPath === '/accessories') {
          scrollToTop();
        } else {
          navigate(getCatalogUrl('/accessories'));
        }
        break;
      case 'track':
        if (currentPath === '/track-orders') {
          scrollToTop();
        } else {
          setActiveStep('track_orders');
        }
        break;
      case 'account':
      case 'login': {
        const dest = user
          ? user.role === 'admin'
            ? '/admin/dashboard'
            : user.role === 'staff'
              ? '/staff/dashboard'
              : '/account'
          : buildLoginUrl();
        const destPath = dest.split('?')[0];
        if (currentPath === destPath) {
          scrollToTop();
        } else {
          navigate(dest);
        }
        break;
      }
      case 'about':
        if (currentPath === '/about') {
          scrollToTop();
        } else {
          navigate('/about');
        }
        break;
      case 'contact':
        if (currentPath === '/contact') {
          scrollToTop();
        } else {
          navigate('/contact');
        }
        break;
      case 'custom_url':
        if (customUrl) {
          const clean = customUrl.trim();
          if (clean.startsWith('http://') || clean.startsWith('https://')) {
            window.location.href = clean;
          } else if (clean.startsWith('/') && !clean.startsWith('//')) {
            navigate(clean);
          }
        }
        break;
    }
  };

  const visibleTabs = hCfg.navTabs
    .filter((tab) => tab.visible)
    .map((tab) => {
      if (tab.targetType === 'accessories') {
        const isDefaultEn = !tab.labelEn || /^accessories$/i.test(tab.labelEn.trim());
        const isDefaultBn = !tab.labelBn || tab.labelBn.trim() === 'অ্যাক্সেসরিজ';
        if (isDefaultEn || isDefaultBn) {
          return {
            ...tab,
            labelEn: isDefaultEn ? 'Others' : tab.labelEn,
            labelBn: isDefaultBn ? 'অন্যান্য' : tab.labelBn,
          };
        }
      }
      if ((tab.targetType === 'login' || tab.targetType === 'account') && user) {
        if (user.role === 'admin') {
          return { ...tab, labelEn: 'Admin', labelBn: 'অ্যাডমিন' };
        }
        if (user.role === 'staff') {
          return { ...tab, labelEn: 'Staff', labelBn: 'স্টাফ' };
        }
        return { ...tab, labelEn: 'Account', labelBn: 'অ্যাকাউন্ট' };
      }
      return tab;
    });

  // Desktop-only navigation tabs: always include Others right next to Clothes
  const desktopNavTabs = (() => {
    const hasAccessoriesConfigured = hCfg.navTabs.some((tab) => tab.targetType === 'accessories');
    if (hasAccessoriesConfigured) {
      return visibleTabs;
    }
    const othersDesktopTab = {
      id: 'tab_accessories',
      labelEn: 'Others',
      labelBn: 'অন্যান্য',
      icon: 'briefcase' as CustomIconName,
      targetType: 'accessories' as NavTargetType,
      customUrl: undefined as string | undefined,
      visible: true,
    };
    const clothesIdx = visibleTabs.findIndex((tab) => tab.targetType === 'clothes');
    if (clothesIdx >= 0) {
      return [
        ...visibleTabs.slice(0, clothesIdx + 1),
        othersDesktopTab,
        ...visibleTabs.slice(clothesIdx + 1),
      ];
    }
    return [...visibleTabs, othersDesktopTab];
  })();

  const logoBoxSizeClass =
    hCfg.logoSize === 'sm'
      ? 'w-6 h-6 sm:w-8 sm:h-8'
      : hCfg.logoSize === 'lg'
      ? 'w-8 h-8 sm:w-12 sm:h-12'
      : 'w-7 h-7 sm:w-10 sm:h-10';

  const titleSizeClass =
    hCfg.titleSize === 'sm'
      ? 'text-base sm:text-lg'
      : hCfg.titleSize === 'lg'
      ? 'text-lg sm:text-2xl'
      : 'text-base sm:text-xl';

  const navAlignClass =
    hCfg.navAlignment === 'left'
      ? 'justify-start pl-4'
      : hCfg.navAlignment === 'right'
      ? 'justify-end pr-4'
      : 'justify-center';

  const NavLinks = () => {
    const linkStyle = hCfg.linkStyle || 'pill_bar';
    if (linkStyle === 'clean_text' || linkStyle === 'underline') {
      return (
        <div className="flex flex-nowrap items-center gap-4 lg:gap-5 xl:gap-7">
          {desktopNavTabs.map((tab) => {
            const isActive = activeNav === tab.targetType;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => !previewMode && handleNavClick(tab.targetType, tab.customUrl)}
                style={{
                  color: isActive ? hCfg.activeTabBgColor : headerMutedColor,
                  borderBottomColor:
                    linkStyle === 'underline' && isActive ? hCfg.activeTabBgColor : 'transparent',
                }}
                className={`py-1.5 lg:py-2 text-sm lg:text-[14.5px] transition-all flex items-center gap-1.5 lg:gap-2 cursor-pointer whitespace-nowrap shrink-0 ${
                  linkStyle === 'underline' ? 'border-b-2' : ''
                } ${isActive ? 'font-bold opacity-100' : 'font-semibold opacity-85 hover:opacity-100'}`}
              >
                {renderCustomIcon(tab.icon, 'w-3.5 h-3.5 lg:w-4 lg:h-4 shrink-0')}
                <span>{t(tab.labelEn, tab.labelBn)}</span>
              </button>
            );
          })}
        </div>
      );
    }

    return (
      <div
        style={{
          backgroundColor: hCfg.navPillBarBgColor,
          borderColor: headerBorderColor,
        }}
        className="flex flex-nowrap items-center gap-1 lg:gap-1.5 p-1 rounded-full border shadow-2xs"
      >
        {desktopNavTabs.map((tab) => {
          const isActive = activeNav === tab.targetType;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => !previewMode && handleNavClick(tab.targetType, tab.customUrl)}
              style={
                isActive
                  ? {
                      backgroundColor: hCfg.activeTabBgColor,
                      color: hCfg.activeTabTextColor,
                    }
                  : { color: headerMutedColor }
              }
              className={`px-3 lg:px-3.5 xl:px-4 py-1.5 rounded-full text-sm lg:text-[14px] transition-all flex items-center gap-1.5 cursor-pointer min-h-[36px] lg:min-h-[36px] whitespace-nowrap shrink-0 ${
                isActive
                  ? 'shadow-xs font-bold'
                  : 'hover:bg-black/5 font-semibold opacity-90 hover:opacity-100'
              }`}
            >
              {renderCustomIcon(tab.icon, 'w-3.5 h-3.5 lg:w-4 lg:h-4 shrink-0')}
              <span>{t(tab.labelEn, tab.labelBn)}</span>
            </button>
          );
        })}
      </div>
    );
  };

  const headerElement = (
    <header
      style={{
        ...headerSurfaceStyle,
        ...bodyFontStyle,
        color: headerTextColor,
        borderColor: headerBorderColor,
      }}
      className={`${
        !previewMode && hCfg.sticky ? 'sticky top-0' : 'relative'
      } z-40 border-b shadow-[0_1px_3px_rgba(30,37,48,0.05)] transition-colors`}
    >
      <div className={`${hpConfig.pageTheme.containerWidth || 'max-w-7xl'} mx-auto px-2.5 sm:px-6 lg:px-8 xl:px-10`}>
        <div className={`flex items-center justify-between ${headerHeightClass} gap-1.5 sm:gap-3 lg:gap-5`}>
          <div className="flex items-center gap-6 sm:gap-5 lg:gap-4 shrink-0">
            <button
              type="button"
              id={previewMode ? undefined : 'header-menu-button'}
              onClick={() => !previewMode && setIsMenuOpen((prev) => !prev)}
              aria-label={t('Open menu', 'মেনু খুলুন')}
              aria-expanded={isMenuOpen}
              aria-controls={previewMode ? undefined : 'header-nav-drawer'}
              title={t('Menu', 'মেনু')}
              style={{
                backgroundColor: hCfg.navPillBarBgColor,
                color: headerTextColor,
                borderColor: headerBorderColor,
              }}
              className="flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 rounded-lg sm:rounded-xl border hover:opacity-90 transition-colors shadow-2xs cursor-pointer shrink-0"
            >
              <Menu className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => {
                if (previewMode) return;
                if (currentPath === '/' && activeStep === 'home') {
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                } else {
                  setActiveStep('home');
                }
              }}
              className="flex items-center gap-1.5 sm:gap-3 text-left focus:outline-none group cursor-pointer shrink-0"
            >
              {(shopSettings?.brandLogoUrl?.trim() || hCfg.logoImageUrl) ? (
                <img
                  src={shopSettings?.brandLogoUrl?.trim() || hCfg.logoImageUrl}
                  alt={hCfg.logoTitle || shopSettings?.shopName || 'Digital Dorji'}
                  style={{ borderColor: headerBorderColor }}
                  className={`${logoBoxSizeClass} rounded-lg sm:rounded-xl object-cover border shadow-xs shrink-0`}
                />
              ) : (
                <div
                  style={{
                    backgroundColor: hCfg.logoIconBgColor,
                    color: hCfg.logoTextColor,
                    borderColor: headerBorderColor,
                  }}
                  className={`${logoBoxSizeClass} rounded-lg sm:rounded-xl border flex items-center justify-center shadow-xs transition-all shrink-0`}
                >
                  <Scissors className="w-3.5 h-3.5 sm:w-4.5 sm:h-4.5" />
                </div>
              )}
              <div>
                <span
                  style={{ ...headingFontStyle, color: headerTextColor }}
                  className={`${titleSizeClass} font-extrabold tracking-tight leading-none block whitespace-nowrap`}
                >
                  {hCfg.logoTitle || 'Digital Dorji'}
                </span>
              </div>
            </button>
          </div>

          <nav className={`hidden lg:flex items-center ${navAlignClass} flex-1 gap-1`}>
            <NavLinks />
          </nav>

          <div className="flex items-center justify-end gap-1 sm:gap-2.5 lg:gap-3 shrink-0">
            {hCfg.showLanguageButton && (
              <button
                type="button"
                onClick={() => !previewMode && setLang(lang === 'en' ? 'bn' : 'en')}
                style={{
                  backgroundColor: hCfg.navPillBarBgColor,
                  color: headerTextColor,
                  borderColor: headerBorderColor,
                }}
                className="flex items-center gap-1 lg:gap-1.5 px-2.5 sm:px-3 lg:px-3.5 py-1 sm:py-1.5 rounded-full text-xs sm:text-sm lg:text-[13.5px] font-bold hover:opacity-90 transition-colors cursor-pointer border shadow-2xs min-h-[34px] sm:min-h-[38px] lg:min-h-[38px] whitespace-nowrap shrink-0"
                title={t('Switch Language', 'ভাষা পরিবর্তন করুন')}
              >
                <Globe className="w-3.5 h-3.5 lg:w-4 lg:h-4 shrink-0 opacity-85" />
                <span>{lang === 'en' ? 'বাংলা' : 'EN'}</span>
              </button>
            )}

            {!previewMode && (
              <button
                type="button"
                onClick={() => navigate('/wishlist')}
                aria-label={t('Saved Wishlist', 'উইশলিস্ট')}
                title={t('Saved Wishlist', 'উইশলিস্ট')}
                style={{
                  backgroundColor: hCfg.navPillBarBgColor,
                  color: headerTextColor,
                  borderColor: headerBorderColor,
                }}
                className="relative flex items-center justify-center gap-1 px-2 sm:px-2.5 py-1 sm:py-1.5 rounded-lg lg:rounded-xl text-xs font-bold border hover:opacity-90 transition-colors shadow-2xs cursor-pointer min-h-[34px] sm:min-h-[38px] shrink-0"
              >
                <Heart className={`w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0 ${wishlistCount > 0 ? 'text-rose-600 fill-rose-600' : ''}`} />
                {wishlistCount > 0 && (
                  <span className="px-1.5 py-0.5 text-[11px] font-bold leading-none rounded-full bg-rose-600 text-white min-w-[18px] h-[18px] flex items-center justify-center tabular-nums">
                    {lang === 'bn' ? toBengaliNumerals(wishlistCount) : wishlistCount}
                  </span>
                )}
              </button>
            )}

            {hCfg.showCartButton && (
              <button
                type="button"
                onClick={() => {
                  if (!previewMode) setIsCartOpen(true);
                }}
                id={previewMode ? undefined : 'header-cart-button'}
                aria-label={t('View Shopping Cart', 'শপিং কার্ট দেখুন')}
                title={t('View Shopping Cart', 'শপিং কার্ট দেখুন')}
                style={{
                  backgroundColor: hCfg.cartBgColor,
                  color: hCfg.cartTextColor,
                  borderColor: headerBorderColor,
                }}
                className="relative flex items-center gap-1.5 lg:gap-2 px-2.5 sm:px-3.5 lg:px-4 py-1 sm:py-2 rounded-lg lg:rounded-xl text-xs sm:text-sm lg:text-[13.5px] font-bold border hover:opacity-90 transition-colors shadow-2xs cursor-pointer min-h-[34px] sm:min-h-[38px] lg:min-h-[38px] whitespace-nowrap shrink-0"
              >
                <ShoppingBag className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                <span>{t(hCfg.cartLabelEn || 'Cart', hCfg.cartLabelBn || 'কার্ট')}</span>
                {cartCount > 0 && (
                  <span
                    style={{
                      backgroundColor: hCfg.activeTabBgColor,
                      color: hCfg.activeTabTextColor,
                    }}
                    className="px-1.5 py-0.5 text-xs font-bold leading-none rounded-full flex items-center justify-center min-w-[18px] lg:min-w-[20px] h-[18px] lg:h-[20px] shadow-xs tabular-nums"
                  >
                    {lang === 'bn' ? toBengaliNumerals(cartCount) : cartCount}
                  </span>
                )}
              </button>
            )}
          </div>
        </div>
      </div>
    </header>
  );

  const baseDrawerExploreItems = visibleTabs.filter(
    (tab) =>
      tab.targetType !== 'home' &&
      tab.targetType !== 'login' &&
      tab.targetType !== 'account' &&
      tab.targetType !== 'track' &&
      tab.targetType !== 'about' &&
      tab.targetType !== 'contact'
  );

  const drawerExploreItems = (() => {
    if (baseDrawerExploreItems.some((tab) => tab.targetType === 'accessories')) {
      return baseDrawerExploreItems;
    }
    const othersDrawerItem = {
      id: 'drawer_accessories',
      labelEn: 'Others',
      labelBn: 'অন্যান্য',
      icon: 'briefcase' as CustomIconName,
      targetType: 'accessories' as NavTargetType,
      customUrl: undefined as string | undefined,
      visible: true,
    };
    const clothesIdx = baseDrawerExploreItems.findIndex((tab) => tab.targetType === 'clothes');
    if (clothesIdx >= 0) {
      return [
        ...baseDrawerExploreItems.slice(0, clothesIdx + 1),
        othersDrawerItem,
        ...baseDrawerExploreItems.slice(clothesIdx + 1),
      ];
    }
    return [...baseDrawerExploreItems, othersDrawerItem];
  })();

  const drawerTrackItem = visibleTabs.find((tab) => tab.targetType === 'track') || {
    id: 'drawer_track_order',
    labelEn: 'Track Order',
    labelBn: 'অর্ডার ট্র্যাক',
    icon: 'package' as CustomIconName,
    targetType: 'track' as NavTargetType,
    visible: true,
  };

  const handleDrawerNavigate = (targetType: NavTargetType, customUrl?: string) => {
    setIsMenuOpen(false);
    handleNavClick(targetType, customUrl);
  };

  return (
    <>
      <PreviewSelectableZone
        zoneId="header"
        label="Site Header"
        previewMode={previewMode}
        selectedZone={selectedZone}
        onSelectZone={onSelectZone}
      >
        {headerElement}
      </PreviewSelectableZone>

      {isMenuOpen && !previewMode && (
        <ViewportPortal onClose={() => setIsMenuOpen(false)}>
          <div
            className="fixed inset-0 z-[70] flex justify-start"
            role="dialog"
            aria-modal="true"
            aria-label={t('Navigation Menu', 'নেভিগেশন মেনু')}
          >
            <div
              className="absolute inset-0 modal-backdrop-dorji transition-opacity animate-fadeIn cursor-pointer"
              onClick={() => setIsMenuOpen(false)}
              aria-hidden="true"
            />

            <aside
              id="header-nav-drawer"
              style={bodyFontStyle}
              className="relative z-10 w-[290px] max-w-[85vw] h-[100dvh] bg-[#FCFBF8] text-[#1E2530] border-r border-[#C5CBD4] shadow-2xl flex flex-col"
            >
              {/* Drawer Header */}
              <div className="px-4 py-3.5 border-b border-[#DCE0E6] bg-[#EFECE6] flex items-center justify-between gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleDrawerNavigate('home')}
                  className="flex items-center gap-2.5 text-left min-w-0 cursor-pointer"
                >
                  {hCfg.logoImageUrl ? (
                    <img
                      src={hCfg.logoImageUrl}
                      alt={hCfg.logoTitle || 'Digital Dorji'}
                      className="w-8 h-8 rounded-lg object-cover border border-[#C5CBD4] shrink-0"
                    />
                  ) : (
                    <div
                      style={{
                        backgroundColor: hCfg.logoIconBgColor,
                        color: hCfg.logoTextColor,
                      }}
                      className="w-8 h-8 rounded-lg flex items-center justify-center shadow-xs shrink-0"
                    >
                      <Scissors className="w-4 h-4" />
                    </div>
                  )}
                  <span
                    style={headingFontStyle}
                    className="text-base font-extrabold tracking-tight text-[#1E2530] truncate"
                  >
                    {hCfg.logoTitle || 'Digital Dorji'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsMenuOpen(false)}
                  aria-label={t('Close menu', 'মেনু বন্ধ করুন')}
                  className="w-9 h-9 rounded-lg flex items-center justify-center text-[#434C5E] hover:text-[#1E2530] hover:bg-[#DCE0E6]/60 transition-colors cursor-pointer shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Scrollable Navigation Groups */}
              <div className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
                <div className="space-y-1">
                  <p className="px-3 pb-1 text-xs font-bold uppercase tracking-wider text-[#5C6677]">
                    {t('Products and Services', 'পণ্য ও সেবা')}
                  </p>
                  {drawerExploreItems.map((item) => {
                    const isActive = activeNav === item.targetType;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleDrawerNavigate(item.targetType, item.customUrl)}
                        className={`w-full min-h-[44px] px-3 py-2.5 rounded-xl flex items-center gap-3 text-sm transition-colors cursor-pointer text-left ${
                          isActive
                            ? 'bg-[#EFECE6] text-[#1E2530] font-bold border border-[#C5CBD4]'
                            : 'text-[#434C5E] hover:bg-[#F6F4EF] hover:text-[#1E2530] font-semibold border border-transparent'
                        }`}
                      >
                        <span className={isActive ? 'text-[#2C3A52]' : 'text-[#5C6677]'}>
                          {renderCustomIcon(item.icon, 'w-4 h-4 shrink-0')}
                        </span>
                        <span className="truncate">{t(item.labelEn, item.labelBn)}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="pt-4 border-t border-[#DCE0E6] space-y-1">
                  <p className="px-3 pb-1 text-xs font-bold uppercase tracking-wider text-[#5C6677]">
                    {t('Account', 'অ্যাকাউন্ট')}
                  </p>
                  {user ? (
                    <button
                      type="button"
                      onClick={() => handleDrawerNavigate('account')}
                      className={`w-full min-h-[44px] px-3 py-2.5 rounded-xl flex items-center gap-3 text-sm transition-colors cursor-pointer text-left ${
                        activeNav === 'account'
                          ? 'bg-[#EFECE6] text-[#1E2530] font-bold border border-[#C5CBD4]'
                          : 'text-[#434C5E] hover:bg-[#F6F4EF] hover:text-[#1E2530] font-semibold border border-transparent'
                      }`}
                    >
                      <User className={`w-4 h-4 shrink-0 ${activeNav === 'account' ? 'text-[#2C3A52]' : 'text-[#5C6677]'}`} />
                      <div className="min-w-0 flex-1">
                        <span className="block truncate leading-tight">
                          {user.role === 'admin'
                            ? t('Admin Portal', 'অ্যাডমিন পোর্টাল')
                            : user.role === 'staff'
                              ? t('Staff Portal', 'স্টাফ পোর্টাল')
                              : t('My Account', 'আমার অ্যাকাউন্ট')}
                        </span>
                        {(user.name || user.phone || user.email) && (
                          <span className="block text-xs font-normal text-[#5C6677] truncate leading-tight mt-0.5">
                            {user.name || user.phone || user.email}
                          </span>
                        )}
                      </div>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleDrawerNavigate('login')}
                      className={`w-full min-h-[44px] px-3 py-2.5 rounded-xl flex items-center gap-3 text-sm transition-colors cursor-pointer text-left ${
                        activeNav === 'login'
                          ? 'bg-[#EFECE6] text-[#1E2530] font-bold border border-[#C5CBD4]'
                          : 'text-[#434C5E] hover:bg-[#F6F4EF] hover:text-[#1E2530] font-semibold border border-transparent'
                      }`}
                    >
                      <User className={`w-4 h-4 shrink-0 ${activeNav === 'login' ? 'text-[#2C3A52]' : 'text-[#5C6677]'}`} />
                      <span className="truncate">{t('Log in / Create Account', 'লগইন / অ্যাকাউন্ট খুলুন')}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleDrawerNavigate('track')}
                    className={`w-full min-h-[44px] px-3 py-2.5 rounded-xl flex items-center gap-3 text-sm transition-colors cursor-pointer text-left ${
                      activeNav === 'track'
                        ? 'bg-[#EFECE6] text-[#1E2530] font-bold border border-[#C5CBD4]'
                        : 'text-[#434C5E] hover:bg-[#F6F4EF] hover:text-[#1E2530] font-semibold border border-transparent'
                    }`}
                  >
                    <span className={activeNav === 'track' ? 'text-[#2C3A52]' : 'text-[#5C6677]'}>
                      {renderCustomIcon(drawerTrackItem.icon, 'w-4 h-4 shrink-0')}
                    </span>
                    <span className="truncate">{t(drawerTrackItem.labelEn, drawerTrackItem.labelBn)}</span>
                  </button>
                </div>

                <div className="pt-4 border-t border-[#DCE0E6] space-y-1">
                  <p className="px-3 pb-1 text-xs font-bold uppercase tracking-wider text-[#5C6677]">
                    {t('Info & Support', 'তথ্য ও সহায়তা')}
                  </p>
                  <button
                    type="button"
                    onClick={() => handleDrawerNavigate('about')}
                    className={`w-full min-h-[44px] px-3 py-2.5 rounded-xl flex items-center gap-3 text-sm transition-colors cursor-pointer text-left ${
                      activeNav === 'about'
                        ? 'bg-[#EFECE6] text-[#1E2530] font-bold border border-[#C5CBD4]'
                        : 'text-[#434C5E] hover:bg-[#F6F4EF] hover:text-[#1E2530] font-semibold border border-transparent'
                    }`}
                  >
                    <Info className={`w-4 h-4 shrink-0 ${activeNav === 'about' ? 'text-[#2C3A52]' : 'text-[#5C6677]'}`} />
                    <span className="truncate">{t('About Us', 'আমাদের সম্পর্কে')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsMenuOpen(false);
                      navigate('/wishlist');
                    }}
                    className={`w-full min-h-[44px] px-3 py-2.5 rounded-xl flex items-center justify-between gap-3 text-sm transition-colors cursor-pointer text-left ${
                      currentPath === '/wishlist'
                        ? 'bg-[#EFECE6] text-[#1E2530] font-bold border border-[#C5CBD4]'
                        : 'text-[#434C5E] hover:bg-[#F6F4EF] hover:text-[#1E2530] font-semibold border border-transparent'
                    }`}
                  >
                    <span className="flex items-center gap-3 min-w-0">
                      <Heart className={`w-4 h-4 shrink-0 ${wishlistCount > 0 ? 'text-rose-600 fill-rose-600' : 'text-[#5C6677]'}`} />
                      <span className="truncate">{t('My Wishlist', 'আমার উইশলিস্ট')}</span>
                    </span>
                    {wishlistCount > 0 && (
                      <span className="px-2 py-0.5 text-xs font-bold rounded-full bg-rose-600 text-white tabular-nums">
                        {lang === 'bn' ? toBengaliNumerals(wishlistCount) : wishlistCount}
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsMenuOpen(false);
                      navigate('/faq');
                    }}
                    className={`w-full min-h-[44px] px-3 py-2.5 rounded-xl flex items-center gap-3 text-sm transition-colors cursor-pointer text-left ${
                      currentPath === '/faq'
                        ? 'bg-[#EFECE6] text-[#1E2530] font-bold border border-[#C5CBD4]'
                        : 'text-[#434C5E] hover:bg-[#F6F4EF] hover:text-[#1E2530] font-semibold border border-transparent'
                    }`}
                  >
                    <HelpCircle className={`w-4 h-4 shrink-0 ${currentPath === '/faq' ? 'text-[#2C3A52]' : 'text-[#5C6677]'}`} />
                    <span className="truncate">{t('FAQ & Help', 'সাধারণ জিজ্ঞাসা')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDrawerNavigate('contact')}
                    className={`w-full min-h-[44px] px-3 py-2.5 rounded-xl flex items-center gap-3 text-sm transition-colors cursor-pointer text-left ${
                      activeNav === 'contact'
                        ? 'bg-[#EFECE6] text-[#1E2530] font-bold border border-[#C5CBD4]'
                        : 'text-[#434C5E] hover:bg-[#F6F4EF] hover:text-[#1E2530] font-semibold border border-transparent'
                    }`}
                  >
                    <Phone className={`w-4 h-4 shrink-0 ${activeNav === 'contact' ? 'text-[#2C3A52]' : 'text-[#5C6677]'}`} />
                    <span className="truncate">{t('Contact Us', 'যোগাযোগ করুন')}</span>
                  </button>
                </div>
              </div>

              {/* Pinned Logout Footer (all signed-in users: customer, staff, admin) */}
              {user && (
                <div className="p-3.5 border-t border-[#DCE0E6] bg-[#F6F4EF] shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setIsMenuOpen(false);
                      logout();
                    }}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#DCE0E6] bg-[#FCFBF8] text-[#434C5E] hover:text-rose-700 hover:bg-rose-50 hover:border-rose-300 text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <LogOut className="w-4 h-4 shrink-0" />
                    <span>{t('Logout', 'লগআউট')}</span>
                  </button>
                </div>
              )}
            </aside>
          </div>
        </ViewportPortal>
      )}
    </>
  );
};

