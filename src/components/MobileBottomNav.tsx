import React, { useState } from 'react';
import { useTailor } from '../context/TailorContext';
import { useRouter } from '../context/RouterContext';
import { useReadyMadeCart } from '../context/ReadyMadeCartContext';
import { useAuth } from '../context/AuthContext';
import { CustomIconName, NavTargetType } from '../data/defaultHomepageConfig';
import { renderCustomIcon } from './Header';
import { ArrowRight, Scissors, X } from 'lucide-react';
import { ViewportPortal } from './common/ViewportPortal';
import { tr } from '../i18n/translations';

const RESUME_BANNER_SESSION_KEY = 'dd_resume_order_banner_dismissed';

function readSessionDismissed(): boolean {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      return window.sessionStorage.getItem(RESUME_BANNER_SESSION_KEY) === '1';
    }
  } catch {
    // ignore sessionStorage errors
  }
  return false;
}

export const MobileBottomNav: React.FC = () => {
  const {
    activeStep,
    setActiveStep,
    lastWizardStep,
    t,
    lang,
    activeGarment,
    isPickingFabricForOrder,
    homepageConfig,
  } = useTailor();
  const { currentPath, search, navigate, getCatalogUrl } = useRouter();
  const { isCartOpen, isCheckoutOpen, setIsCartOpen } = useReadyMadeCart();
  const { user } = useAuth();
  const [dismissedForSession, setDismissedForSession] = useState<boolean>(readSessionDismissed);

  const handleDismissResumePill = () => {
    setDismissedForSession(true);
    try {
      if (typeof window !== 'undefined' && window.sessionStorage) {
        window.sessionStorage.setItem(RESUME_BANNER_SESSION_KEY, '1');
      }
    } catch {
      // ignore sessionStorage errors
    }
  };

  const hCfg = homepageConfig.header;
  const normalizedVisibleTabs = hCfg.navTabs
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

  const visibleTabs = (() => {
    const hasAccessoriesConfigured = hCfg.navTabs.some((tab) => tab.targetType === 'accessories');
    if (hasAccessoriesConfigured) {
      return normalizedVisibleTabs;
    }
    const othersTab = {
      id: 'tab_accessories',
      labelEn: 'Others',
      labelBn: 'অন্যান্য',
      icon: 'briefcase' as CustomIconName,
      targetType: 'accessories' as NavTargetType,
      customUrl: undefined as string | undefined,
      visible: true,
    };
    const clothesIdx = normalizedVisibleTabs.findIndex((tab) => tab.targetType === 'clothes');
    if (clothesIdx >= 0) {
      return [
        ...normalizedVisibleTabs.slice(0, clothesIdx + 1),
        othersTab,
        ...normalizedVisibleTabs.slice(clothesIdx + 1),
      ];
    }
    return [...normalizedVisibleTabs, othersTab];
  })();

  const cleanPath = currentPath.split('?')[0];

  // Hide bottom nav inside admin/staff portals or active 4-step tailoring wizard routes
  const isOrderingFlow =
    cleanPath === '/order/style' ||
    cleanPath === '/order/fit' ||
    cleanPath === '/order/pickup' ||
    cleanPath === '/order/review' ||
    cleanPath === '/customize' ||
    activeStep === 'customize' ||
    activeStep === 'measurements' ||
    activeStep === 'pickup_details' ||
    activeStep === 'checkout';

  if (
    cleanPath.startsWith('/admin') ||
    cleanPath.startsWith('/staff') ||
    isOrderingFlow ||
    visibleTabs.length === 0
  ) {
    return null;
  }

  // Authoritative single active tab resolution (guarantees mutual exclusion)
  const getActiveTab = (): NavTargetType | null => {
    if (cleanPath.startsWith('/accessories')) return 'accessories';
    if (cleanPath.startsWith('/ready-made')) return 'clothes';
    if (cleanPath === '/fabric-catalog' || (cleanPath === '/' && activeStep === 'fabric_catalog')) return 'fabrics';
    if (cleanPath === '/catalog' || (cleanPath === '/' && activeStep === 'catalog')) return 'tailoring';
    if (cleanPath === '/track-orders' || (cleanPath === '/' && activeStep === 'track_orders')) return 'track';
    if (cleanPath === '/about') return 'about';
    if (cleanPath === '/contact') return 'contact';
    if (cleanPath === '/account') return 'account';
    if (cleanPath === '/login') return 'login';
    if (cleanPath === '/' && activeStep === 'home') return 'home';
    return null;
  };

  const activeTab = getActiveTab();

  const handleNavClick = (targetType: NavTargetType, customUrl?: string) => {
    setIsCartOpen(false);
    const scrollToTop = () => window.scrollTo({ top: 0, behavior: 'smooth' });
    switch (targetType) {
      case 'home':
        if (cleanPath === '/' && activeStep === 'home') {
          scrollToTop();
        } else {
          setActiveStep('home');
        }
        break;
      case 'tailoring':
        if (cleanPath === '/catalog') {
          scrollToTop();
        } else {
          setActiveStep('catalog');
        }
        break;
      case 'fabrics':
        if (cleanPath === '/fabric-catalog' && !search.includes('mode=picker')) {
          scrollToTop();
        } else {
          setActiveStep('fabric_catalog');
        }
        break;
      case 'clothes':
        if (cleanPath === '/ready-made') {
          scrollToTop();
        } else {
          navigate(getCatalogUrl('/ready-made'));
        }
        break;
      case 'accessories':
        if (cleanPath === '/accessories') {
          scrollToTop();
        } else {
          navigate(getCatalogUrl('/accessories'));
        }
        break;
      case 'track':
        if (cleanPath === '/track-orders') {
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
          : '/login';
        if (cleanPath === dest) {
          scrollToTop();
        } else {
          navigate(dest);
        }
        break;
      }
      case 'about':
        if (cleanPath === '/about') {
          scrollToTop();
        } else {
          navigate('/about');
        }
        break;
      case 'contact':
        if (cleanPath === '/contact') {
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

  const isProductDetail =
    (cleanPath.startsWith('/ready-made/') && cleanPath !== '/ready-made/') ||
    (cleanPath.startsWith('/accessories/') && cleanPath !== '/accessories/');

  const isCartOrCheckoutOrOrderRoute =
    isCartOpen ||
    isCheckoutOpen ||
    cleanPath.startsWith('/order') ||
    cleanPath.startsWith('/cart') ||
    cleanPath.startsWith('/checkout');

  const showResumePill =
    Boolean(activeGarment) &&
    !dismissedForSession &&
    !isPickingFabricForOrder &&
    !isProductDetail &&
    !isCartOrCheckoutOrOrderRoute &&
    activeStep !== 'catalog' &&
    activeStep !== 'order_success';

  return (
    <ViewportPortal lockScroll={false}>
      {/* Compact, floating, session-dismissible Continue Order pill */}
      {showResumePill && activeGarment && (
        <div
          role="region"
          aria-label={tr(lang, 'resumeBar.continueOrder')}
          className="lg:hidden fixed left-1/2 -translate-x-1/2 bottom-[calc(4.15rem+env(safe-area-inset-bottom))] z-[44] max-w-[calc(100vw-1.5rem)] pointer-events-auto animate-fadeIn"
        >
          <div className="inline-flex items-center gap-1.5 pl-3 pr-1 py-1 rounded-full bg-[#2C3A52]/95 backdrop-blur-md text-[#FCFBF8] border border-[#FCFBF8]/15 shadow-lg max-w-full">
            <button
              type="button"
              onClick={() => {
                setIsCartOpen(false);
                const resumeStep = lastWizardStep || 'customize';
                setActiveStep(resumeStep);
              }}
              className="inline-flex items-center gap-1.5 min-h-[36px] min-w-0 pr-1.5 text-left cursor-pointer active:scale-[0.98] transition-transform"
            >
              <Scissors className="w-3.5 h-3.5 text-[#E8ECF2] shrink-0" />
              <span className="text-xs font-semibold text-[#E8ECF2] truncate max-w-[140px] sm:max-w-[200px]">
                {t(activeGarment.nameEn, activeGarment.nameBn)}
              </span>
              <span className="inline-flex items-center gap-0.5 px-2.5 py-1 rounded-full bg-[#FCFBF8] text-[#1E2530] text-[11px] font-bold shrink-0 whitespace-nowrap shadow-2xs">
                <span>{tr(lang, 'resumeBar.resume')}</span>
                <ArrowRight className="w-3 h-3 text-[#2C3A52]" />
              </span>
            </button>
            <button
              type="button"
              onClick={handleDismissResumePill}
              className="w-9 h-9 rounded-full text-[#E8ECF2] hover:text-white hover:bg-white/15 transition-colors cursor-pointer flex items-center justify-center shrink-0"
              aria-label={tr(lang, 'resumeBar.dismiss')}
              title={tr(lang, 'resumeBar.dismiss')}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Slim Bottom Navigation Bar */}
      <div
        style={{
          backgroundColor: hCfg.bgColor,
          borderColor: hCfg.borderColor,
        }}
        className="lg:hidden fixed bottom-0 left-0 right-0 z-[45] bg-[#FCFBF8]/96 backdrop-blur-lg border-t border-[#DCE0E6] px-2 md:px-6 py-1 pb-[max(0.4rem,env(safe-area-inset-bottom))] shadow-[0_-2px_10px_rgba(30,37,48,0.06)]"
      >
        <div
          style={{
            gridTemplateColumns: `repeat(${Math.min(visibleTabs.length, 6)}, minmax(0, 1fr))`,
          }}
          className="grid gap-1 md:gap-2 max-w-2xl mx-auto"
          role="navigation"
          aria-label={tr(lang, 'nav.mobileNavigation')}
        >
          {visibleTabs.slice(0, 6).map((tab) => {
            const isActive = activeTab === tab.targetType;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleNavClick(tab.targetType, tab.customUrl)}
                aria-label={t(tab.labelEn, tab.labelBn)}
                className={`flex flex-col items-center justify-center py-1.5 px-0.5 rounded-xl transition-all cursor-pointer min-h-[44px] focus-visible:ring-2 focus-visible:ring-[#2C3A52] ${
                  isActive
                    ? 'bg-[#E8ECF2] text-[#1E2530] font-bold shadow-2xs border border-[#C5CBD4]'
                    : 'text-[#5C6677] hover:text-[#1E2530] active:scale-95'
                }`}
              >
                <div className="relative">
                  {renderCustomIcon(
                    tab.icon,
                    `w-4 h-4 transition-transform ${
                      isActive ? 'text-[#2C3A52] scale-110' : 'text-[#5C6677]'
                    }`
                  )}
                </div>
                <span className="text-xs mt-0.5 font-semibold leading-tight tracking-tight truncate max-w-full">
                  {t(tab.labelEn, tab.labelBn)}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </ViewportPortal>
  );
};


