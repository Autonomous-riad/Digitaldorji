import React, { Suspense, useState } from 'react';
import { useTailor } from '../context/TailorContext';
import { useAuth } from '../context/AuthContext';
import { useRouter } from '../context/RouterContext';
import { useReadyMadeCart } from '../context/ReadyMadeCartContext';
import { lazyNamed } from '../utils/lazyWithRetry';
import {
  CustomIconName,
  NavTargetType,
  HomepageCustomizationConfig,
  StudioZoneId,
} from '../data/defaultHomepageConfig';
import { resolveFontFamilyCss, resolveSurfaceStyle } from '../utils/surfaceStyles';
import { PreviewSelectableZone } from './homepage/PreviewSelectableZone';

const CustomerAuthModal = lazyNamed(
  () => import('./customer/CustomerAuthModal'),
  'CustomerAuthModal'
);
import { 
  Scissors, 
  Layers,
  Shirt,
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
  Ruler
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
  const { lang, setLang, t, activeStep, setActiveStep, homepageConfig } = useTailor();
  const { user, logout } = useAuth();
  const { currentPath, search, navigate, getCatalogUrl } = useRouter();
  const { cartCount, setIsCartOpen } = useReadyMadeCart();

  const [authModalOpen, setAuthModalOpen] = useState(false);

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
      ? 'h-12 sm:h-14'
      : hCfg.heightPreset === 'tall'
      ? 'h-16 sm:h-20'
      : 'h-14 sm:h-16';

  // Authoritative single active nav item resolution (guarantees mutual exclusion)
  const getActiveNav = (): NavTargetType | null => {
    if (currentPath.startsWith('/ready-made')) return 'clothes';
    if (currentPath === '/fabric-catalog' || activeStep === 'fabric_catalog') return 'fabrics';
    if (currentPath === '/catalog' || (currentPath === '/' && activeStep === 'catalog')) return 'tailoring';
    if (currentPath === '/track-orders' || activeStep === 'track_orders') return 'track';
    if (currentPath === '/about') return 'about';
    if (currentPath === '/contact') return 'contact';
    if (currentPath === '/account') return 'account';
    if (currentPath === '/login') return 'login';
    if (currentPath === '/' && activeStep === 'home') return 'home';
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
      case 'track':
        if (currentPath === '/track-orders') {
          scrollToTop();
        } else {
          setActiveStep('track_orders');
        }
        break;
      case 'account':
      case 'login': {
        const dest = user ? '/account' : '/login';
        if (currentPath === dest) {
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
          if (customUrl.startsWith('http://') || customUrl.startsWith('https://')) {
            window.location.href = customUrl;
          } else {
            navigate(customUrl);
          }
        }
        break;
    }
  };

  const visibleTabs = hCfg.navTabs.filter((tab) => tab.visible);

  const logoBoxSizeClass =
    hCfg.logoSize === 'sm'
      ? 'w-6 h-6 sm:w-8 sm:h-8'
      : hCfg.logoSize === 'lg'
      ? 'w-8 h-8 sm:w-12 sm:h-12'
      : 'w-7 h-7 sm:w-10 sm:h-10';

  const titleSizeClass =
    hCfg.titleSize === 'sm'
      ? 'text-[13px] sm:text-xl'
      : hCfg.titleSize === 'lg'
      ? 'text-[16px] sm:text-3xl'
      : 'text-[15px] sm:text-2xl';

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
        <div className="flex flex-wrap items-center gap-4 sm:gap-6">
          {visibleTabs.map((tab) => {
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
                className={`py-1.5 text-[13px] sm:text-sm transition-all flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
                  linkStyle === 'underline' ? 'border-b-2' : ''
                } ${isActive ? 'font-bold opacity-100' : 'font-semibold opacity-85 hover:opacity-100'}`}
              >
                {renderCustomIcon(tab.icon, 'w-3.5 h-3.5 shrink-0')}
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
        className="flex flex-wrap items-center gap-1 p-1 rounded-full border shadow-2xs"
      >
        {visibleTabs.map((tab) => {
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
              className={`px-3.5 sm:px-4 py-1.5 rounded-full text-[13px] sm:text-sm transition-all flex items-center gap-1.5 cursor-pointer min-h-[36px] whitespace-nowrap shrink-0 ${
                isActive
                  ? 'shadow-xs font-bold'
                  : 'hover:bg-black/5 font-semibold opacity-90 hover:opacity-100'
              }`}
            >
              {renderCustomIcon(tab.icon, 'w-3.5 h-3.5 shrink-0')}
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
      <div className={`${hpConfig.pageTheme.containerWidth || 'max-w-7xl'} mx-auto px-2.5 sm:px-6 lg:px-8`}>
        <div className={`flex items-center justify-between ${headerHeightClass} gap-1.5 sm:gap-3`}>
          <div className="flex items-center shrink-0">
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
              {hCfg.logoImageUrl ? (
                <img
                  src={hCfg.logoImageUrl}
                  alt={hCfg.logoTitle || 'Digital Dorji'}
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

          <div className="flex items-center justify-end gap-1 sm:gap-2.5 shrink-0">
            {hCfg.showLanguageButton && (
              <button
                type="button"
                onClick={() => !previewMode && setLang(lang === 'en' ? 'bn' : 'en')}
                style={{
                  backgroundColor: hCfg.navPillBarBgColor,
                  color: headerTextColor,
                  borderColor: headerBorderColor,
                }}
                className="flex items-center gap-1 px-2 sm:px-3 py-1 sm:py-1.5 rounded-full text-[11px] sm:text-xs font-bold hover:opacity-90 transition-colors cursor-pointer border shadow-2xs min-h-[32px] sm:min-h-[36px] whitespace-nowrap shrink-0"
                title={t('Switch Language', 'ভাষা পরিবর্তন করুন')}
              >
                <Globe className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0 opacity-85" />
                <span>{lang === 'en' ? 'বাংলা' : 'EN'}</span>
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
                className="relative flex items-center gap-1 sm:gap-1.5 px-2 sm:px-3.5 py-1 sm:py-2 rounded-lg text-[11px] sm:text-sm font-bold border hover:opacity-90 transition-colors shadow-2xs cursor-pointer min-h-[32px] sm:min-h-[38px] whitespace-nowrap shrink-0"
              >
                <ShoppingBag className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                <span>{t(hCfg.cartLabelEn || 'Cart', hCfg.cartLabelBn || 'কার্ট')}</span>
                {cartCount > 0 && (
                  <span
                    style={{
                      backgroundColor: hCfg.activeTabBgColor,
                      color: hCfg.activeTabTextColor,
                    }}
                    className="px-1 sm:px-1.5 py-0.2 text-[10px] sm:text-[11px] font-bold rounded-full flex items-center justify-center min-w-[16px] sm:min-w-[18px] h-[16px] sm:h-[18px] shadow-xs"
                  >
                    {cartCount}
                  </span>
                )}
              </button>
            )}

            {hCfg.showLoginButton &&
              (user && user.role === 'customer' && !previewMode ? (
                <div className="flex items-center gap-1 sm:gap-2" id="header-authenticated-user">
                  <button
                    type="button"
                    onClick={() => navigate('/account')}
                    id="header-user-name-button"
                    style={{
                      backgroundColor: hCfg.navPillBarBgColor,
                      color: headerTextColor,
                      borderColor: headerBorderColor,
                    }}
                    className="flex items-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-1 sm:py-1.5 rounded-full border transition-colors cursor-pointer text-[11px] sm:text-xs font-bold shadow-2xs min-h-[32px] sm:min-h-[36px] whitespace-nowrap shrink-0"
                    title={t('My Customer Account', 'আমার গ্রাহক অ্যাকাউন্ট')}
                  >
                    <div
                      style={{
                        backgroundColor: hCfg.activeTabBgColor,
                        color: hCfg.activeTabTextColor,
                      }}
                      className="w-4.5 h-4.5 sm:w-5 sm:h-5 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0"
                    >
                      {user.name ? user.name[0].toUpperCase() : 'C'}
                    </div>
                    <span className="truncate max-w-[60px] sm:max-w-[140px]">{user.name}</span>
                  </button>

                  <button
                    type="button"
                    onClick={logout}
                    id="header-logout-button"
                    className="hidden sm:flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-semibold bg-[#FCFBF8] border border-[#C5CBD4] text-[#434C5E] hover:text-rose-700 hover:bg-rose-50 hover:border-rose-300 transition-colors shadow-2xs cursor-pointer min-h-[36px] whitespace-nowrap shrink-0"
                    title={t('Sign out of customer account', 'লগআউট')}
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>{t('Logout', 'লগআউট')}</span>
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => !previewMode && navigate('/login')}
                  id={previewMode ? undefined : 'header-login-button'}
                  title={t('Customer Login or Create Account', 'গ্রাহক লগইন বা নতুন অ্যাকাউন্ট খুলুন')}
                  style={{
                    backgroundColor: hCfg.loginBgColor,
                    color: hCfg.loginTextColor,
                  }}
                  className="flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-4 py-1 sm:py-2 rounded-lg text-[11px] sm:text-sm font-bold hover:opacity-90 transition-colors shadow-xs cursor-pointer min-h-[32px] sm:min-h-[38px] whitespace-nowrap shrink-0"
                >
                  <User className="w-3 h-3 sm:w-4 sm:h-4 shrink-0" />
                  <span>{t(hCfg.loginLabelEn || 'Login', hCfg.loginLabelBn || 'লগইন')}</span>
                </button>
              ))}
          </div>
        </div>
      </div>
    </header>
  );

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

      {!previewMode && authModalOpen && (
        <Suspense fallback={null}>
          <CustomerAuthModal
            isOpen={authModalOpen}
            onClose={() => setAuthModalOpen(false)}
          />
        </Suspense>
      )}
    </>
  );
};

