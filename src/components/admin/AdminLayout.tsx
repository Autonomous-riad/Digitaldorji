import React, { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useTailor } from '../../context/TailorContext';
import { useRouter } from '../../context/RouterContext';
import { adminApi, ADMIN_COUNTS_CHANGED_EVENT } from '../../services/api';
import { ViewportPortal } from '../common/ViewportPortal';
import { safeFormatCount } from '../../utils/currency';
import {
  hasPermission,
  canAccessRoute,
  getStaffRoleTier
} from '../../utils/permissions';
import {
  Scissors,
  Home,
  ShoppingBag,
  Users,
  Settings,
  LogOut,
  ChevronRight,
  ShieldAlert,
  ExternalLink,
  Menu,
  X,
  Shirt,
  BarChart2,
  Search,
  Truck,
  CreditCard,
  ArrowRight,
  PanelLeftClose,
  PanelLeftOpen,
  MessageSquare
} from 'lucide-react';

interface AdminNavItem {
  id: 'home' | 'orders' | 'products' | 'accounts' | 'setup';
  path: string;
  matchPaths: string[];
  icon: React.ComponentType<{ className?: string }>;
  labelEn: string;
  labelBn: string;
  shortEn: string;
  shortBn: string;
  badgeCount?: number;
  badgeTone?: 'slate' | 'amber' | 'rose';
}

interface LiveCounts {
  ordersQueue: number;
  lowStock: number;
  pendingPayments: number;
}

export const AdminLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, logout } = useAuth();
  const { lang, setLang, t } = useTailor();
  const { currentPath, navigate } = useRouter();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return typeof window !== 'undefined' && window.localStorage.getItem('dd_admin_sidebar_collapsed') === '1';
    } catch {
      return false;
    }
  });
  const [quickSearchOpen, setQuickSearchOpen] = useState(false);
  const [quickQuery, setQuickQuery] = useState('');
  const [liveCounts, setLiveCounts] = useState<LiveCounts>({
    ordersQueue: 0,
    lowStock: 0,
    pendingPayments: 0
  });

  const toggleDesktopSidebar = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('dd_admin_sidebar_collapsed', next ? '1' : '0');
      } catch {}
      return next;
    });
  };

  // Desktop keyboard shortcut (Ctrl/Cmd + K) for Quick Search
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
        e.preventDefault();
        setQuickSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const isBn = lang === 'bn';
  const fmtNum = (val: number | string | null | undefined) => safeFormatCount(val, isBn);

  const activeRoute = currentPath.split('?')[0];

  // Refresh canonical live counters on mount, route transitions, admin mutations, and SSE updates
  useEffect(() => {
    let active = true;
    if (!user || user.role === 'customer') return;

    const loadCounts = () => {
      adminApi
        .getCounts()
        .then((res: any) => {
          if (!active || !res?.counts) return;
          const c = res.counts;
          setLiveCounts({
            ordersQueue: Number(c.openOrdersCount) || 0,
            lowStock: Number(c.totalLowStockCount) || 0,
            pendingPayments: Number(c.pendingPaymentsCount) || 0,
          });
        })
        .catch(() => {});
    };

    loadCounts();

    let timer: ReturnType<typeof setTimeout> | null = null;
    const scheduleRefresh = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(loadCounts, 150);
    };

    window.addEventListener(ADMIN_COUNTS_CHANGED_EVENT, scheduleRefresh);
    window.addEventListener('digitaldorji:order_updated', scheduleRefresh);
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
      window.removeEventListener(ADMIN_COUNTS_CHANGED_EVENT, scheduleRefresh);
      window.removeEventListener('digitaldorji:order_updated', scheduleRefresh);
    };
  }, [activeRoute, user?.id]);

  const roleTier = getStaffRoleTier(user);
  const canAccessCurrent = canAccessRoute(user, activeRoute);
  const canAccessSetup =
    canAccessRoute(user, '/admin/settings') || canAccessRoute(user, '/admin/staff');

  const handleLogout = async () => {
    setMobileMenuOpen(false);
    await logout();
    navigate('/');
  };

  // 5 Clear Daily-First Sections (1-to-1 Parity across Desktop Sidebar & Mobile Bottom Bar)
  const navItems: AdminNavItem[] = [
    {
      id: 'home',
      path: '/admin/dashboard',
      matchPaths: ['/admin', '/admin/dashboard'],
      icon: Home,
      labelEn: 'Home',
      labelBn: 'আজকের কাজ',
      shortEn: 'Home',
      shortBn: 'হোম'
    },
    {
      id: 'orders',
      path: '/admin/orders',
      matchPaths: [
        '/admin/orders',
        '/admin/production',
        '/admin/logistics',
        '/admin/pickups',
        '/admin/delivery',
        '/admin/alterations',
        '/admin/inquiries',
        '/admin/customers',
        '/admin/measurements'
      ],
      icon: ShoppingBag,
      labelEn: 'Orders & Clients',
      labelBn: 'অর্ডার ও গ্রাহক',
      shortEn: 'Orders',
      shortBn: 'অর্ডার',
      badgeCount: liveCounts.ordersQueue,
      badgeTone: 'slate'
    },
    {
      id: 'products',
      path: '/admin/products',
      matchPaths: ['/admin/products', '/admin/catalog', '/admin/ready-made'],
      icon: Shirt,
      labelEn: 'Shop Products',
      labelBn: 'পণ্য ও স্টক',
      shortEn: 'Products',
      shortBn: 'পণ্য',
      badgeCount: liveCounts.lowStock,
      badgeTone: 'rose'
    },
    {
      id: 'accounts',
      path: '/admin/reports',
      matchPaths: ['/admin/reports', '/admin/payments'],
      icon: BarChart2,
      labelEn: 'Accounts',
      labelBn: 'হিসাব ও পেমেন্ট',
      shortEn: 'Accounts',
      shortBn: 'হিসাব',
      badgeCount: liveCounts.pendingPayments,
      badgeTone: 'amber'
    },
    {
      id: 'setup',
      path: '/admin/settings',
      matchPaths: ['/admin/settings', '/admin/staff', '/admin/users', '/admin/database'],
      icon: Settings,
      labelEn: 'Shop Setup',
      labelBn: 'দোকান সেটআপ',
      shortEn: 'Setup',
      shortBn: 'সেটআপ'
    }
  ];

  const isNavAllowed = (item: AdminNavItem): boolean => {
    if (item.id === 'setup') return canAccessSetup;
    if (item.id === 'orders') {
      return canAccessRoute(user, '/admin/orders') || canAccessRoute(user, '/admin/customers');
    }
    if (item.id === 'accounts') {
      return canAccessRoute(user, '/admin/reports') || canAccessRoute(user, '/admin/payments');
    }
    return canAccessRoute(user, item.path);
  };

  const visibleItems = navItems.filter(isNavAllowed);
  const dailyItems = visibleItems.filter((item) => item.id !== 'setup');
  const setupItem = visibleItems.find((item) => item.id === 'setup');

  const isItemActive = (item: AdminNavItem) => {
    return item.matchPaths.some(
      (p) => activeRoute === p || (p !== '/admin' && activeRoute.startsWith(`${p}/`))
    );
  };

  const activeNavItem = visibleItems.find((item) => isItemActive(item));

  const roleLabel =
    {
      admin: t('Owner', 'মালিক'),
      manager: t('Manager', 'ম্যানেজার'),
      editor: t('Editor', 'এডিটর'),
      viewer: t('View-Only', 'ভিউ-অনলি')
    }[roleTier] || t('Staff', 'স্টাফ');

  const getBadgeClasses = (tone: AdminNavItem['badgeTone'], isActive: boolean) => {
    if (isActive) return 'bg-[#FCFBF8]/20 text-[#FCFBF8]';
    if (tone === 'rose') return 'bg-rose-100 text-rose-800';
    if (tone === 'amber') return 'bg-[#FEF3C7] text-[#92400E]';
    return 'bg-[#EFECE6] text-[#1E293B]';
  };

  const handleQuickJump = (target: 'orders' | 'customers') => {
    const q = quickQuery.trim();
    setQuickSearchOpen(false);
    setQuickQuery('');
    if (target === 'customers') {
      navigate(q ? `/admin/customers?search=${encodeURIComponent(q)}` : '/admin/customers');
    } else {
      navigate(q ? `/admin/orders?order=${encodeURIComponent(q)}` : '/admin/orders');
    }
  };

  return (
    <div className="desktop-portal-shell h-screen w-full bg-[#F4F1EA] text-[#0F172A] flex flex-col font-sans overflow-hidden">
      {/* Top Header Bar */}
      <header className="h-14 sm:h-16 lg:h-[60px] w-full bg-[#FCFBF8] border-b border-[#DCE0E6] flex items-center justify-between px-3 sm:px-6 lg:px-5 shrink-0 z-20 gap-2">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="lg:hidden min-w-[44px] min-h-[44px] -ml-1.5 flex items-center justify-center text-[#1E293B] hover:bg-[#EFECE6] rounded-xl transition-colors shrink-0 cursor-pointer"
            aria-label={t('Open quick menu', 'কুইক মেনু খুলুন')}
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>

          {/* Desktop Sidebar Collapse/Expand Toggle */}
          <button
            type="button"
            onClick={toggleDesktopSidebar}
            className="hidden lg:inline-flex items-center justify-center w-9 h-9 -ml-1 text-[#334155] hover:text-[#0F172A] hover:bg-[#EFECE6] rounded-xl transition-colors shrink-0 cursor-pointer"
            title={
              sidebarCollapsed
                ? t('Expand sidebar', 'সাইডবার বড় করুন')
                : t('Collapse sidebar', 'সাইডবার ছোট করুন')
            }
            aria-label={
              sidebarCollapsed
                ? t('Expand sidebar', 'সাইডবার বড় করুন')
                : t('Collapse sidebar', 'সাইডবার ছোট করুন')
            }
          >
            {sidebarCollapsed ? <PanelLeftOpen className="w-[18px] h-[18px]" /> : <PanelLeftClose className="w-[18px] h-[18px]" />}
          </button>

          <button
            type="button"
            onClick={() => navigate('/admin/dashboard')}
            className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
          >
            <div className="w-9 h-9 lg:w-8 lg:h-8 rounded-xl bg-[#1E293B] flex items-center justify-center text-[#FCFBF8] shrink-0">
              <Scissors className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <span className="text-sm sm:text-base lg:text-[15.5px] font-bold tracking-tight text-[#0F172A] font-serif-title block truncate whitespace-nowrap leading-tight">
                {t('Digital Dorji', 'ডিজিটাল দর্জি')}
              </span>
              <span className="text-[11px] lg:text-[12px] text-[#475569] hidden sm:block truncate leading-tight">
                {activeNavItem
                  ? t(activeNavItem.labelEn, activeNavItem.labelBn)
                  : t('Shop Control Panel', 'দোকান কন্ট্রোল প্যানেল')}
              </span>
            </div>
          </button>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          {/* Quick Jump Search Trigger */}
          <button
            type="button"
            onClick={() => setQuickSearchOpen(true)}
            className="min-w-[40px] min-h-[40px] lg:min-h-[36px] lg:h-9 sm:px-3 lg:px-3.5 bg-[#F6F4EF] hover:bg-[#EFECE6] text-[#334155] rounded-xl border border-[#DCE0E6] flex items-center justify-center gap-2 lg:gap-2.5 text-xs lg:text-[13px] font-medium cursor-pointer transition-colors shrink-0"
            aria-label={t('Quick search orders or customers', 'দ্রুত অর্ডার বা গ্রাহক খুঁজুন')}
          >
            <Search className="w-4 h-4 text-[#475569] shrink-0" />
            <span className="hidden md:inline text-[#64748B] whitespace-nowrap">
              {t('Find order or customer...', 'অর্ডার বা গ্রাহক খুঁজুন...')}
            </span>
            <kbd className="hidden xl:inline-flex items-center px-1.5 py-0.5 text-[11px] font-mono font-semibold text-[#64748B] bg-[#FCFBF8] border border-[#DCE0E6] rounded-md leading-none">
              ⌘K
            </kbd>
          </button>

          {/* Language Switcher */}
          <div className="flex items-center bg-[#EFECE6] rounded-xl p-0.5 border border-[#DCE0E6] text-xs shrink-0">
            <button
              type="button"
              onClick={() => setLang('en')}
              className={`min-h-[34px] lg:min-h-[30px] px-2 sm:px-2.5 rounded-lg font-semibold cursor-pointer transition-colors ${
                lang === 'en' ? 'bg-[#FCFBF8] text-[#0F172A] shadow-2xs' : 'text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              EN
            </button>
            <button
              type="button"
              onClick={() => setLang('bn')}
              className={`min-h-[34px] lg:min-h-[30px] px-2 sm:px-2.5 rounded-lg font-semibold font-bengali cursor-pointer transition-colors ${
                lang === 'bn' ? 'bg-[#FCFBF8] text-[#0F172A] shadow-2xs' : 'text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              বাংলা
            </button>
          </div>

          {/* Visit Storefront */}
          <button
            type="button"
            onClick={() => navigate('/')}
            className="hidden sm:inline-flex items-center gap-1.5 min-h-[40px] lg:min-h-[36px] lg:h-9 px-3 lg:px-3.5 py-1.5 bg-[#FCFBF8] hover:bg-[#EFECE6] text-[#0F172A] text-xs lg:text-[13px] font-semibold rounded-xl border border-[#C5CBD4] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <ExternalLink className="w-3.5 h-3.5 text-[#334155]" />
            <span>{t('Storefront', 'দোকান দেখুন')}</span>
          </button>

          {/* Profile Badge */}
          <button
            type="button"
            onClick={() => {
              if (canAccessSetup) navigate('/admin/settings?tab=team');
            }}
            className={`flex items-center gap-2 min-h-[40px] lg:min-h-[36px] lg:h-9 px-2 sm:px-3 py-1 bg-[#FCFBF8] hover:bg-[#EFECE6] rounded-xl border border-[#DCE0E6] transition-colors text-left shrink-0 ${
              canAccessSetup ? 'cursor-pointer' : 'cursor-default'
            }`}
            title={roleLabel}
          >
            <div className="w-7 h-7 rounded-full bg-[#1E293B] text-[#FCFBF8] flex items-center justify-center text-xs font-bold shrink-0">
              {(user?.name || 'A').trim().charAt(0).toUpperCase()}
            </div>
            <div className="hidden md:block min-w-0">
              <span className="text-xs lg:text-[13px] font-semibold text-[#0F172A] block leading-tight truncate max-w-[130px]">
                {user?.name || t('Shop Owner', 'মালিক')}
              </span>
              <span className="text-[11px] lg:text-[11.5px] text-[#475569] block leading-tight">
                {roleLabel}
              </span>
            </div>
          </button>

          {/* Sign Out */}
          <button
            type="button"
            onClick={handleLogout}
            className="min-w-[40px] min-h-[40px] lg:min-w-[36px] lg:min-h-[36px] lg:w-9 lg:h-9 flex items-center justify-center text-[#334155] hover:text-rose-700 hover:bg-rose-50 rounded-xl transition-colors cursor-pointer shrink-0"
            title={t('Sign Out', 'লগআউট')}
            aria-label={t('Sign Out', 'লগআউট')}
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      <div className="flex-1 flex min-w-0 overflow-hidden">
        {/* Desktop Sidebar Navigation — Collapsible 248px <-> 72px Workspace Rail */}
        <aside
          className={`hidden lg:flex flex-col bg-[#FCFBF8] border-r border-[#DCE0E6] shrink-0 overflow-y-auto transition-[width] duration-200 ${
            sidebarCollapsed ? 'w-[72px] p-2.5' : 'w-[248px] p-3.5'
          }`}
        >
          <div className="space-y-1">
            {!sidebarCollapsed && (
              <div className="px-3 pb-1 text-[11.5px] font-bold uppercase tracking-wider text-[#64748B]">
                {t('Daily Work', 'দৈনন্দিন কাজ')}
              </div>
            )}
            {dailyItems.map((item) => {
              const Icon = item.icon;
              const isActive = isItemActive(item);
              const showBadge = Boolean(item.badgeCount && item.badgeCount > 0);
              const label = t(item.labelEn, item.labelBn);

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigate(item.path)}
                  title={sidebarCollapsed ? `${label}${showBadge ? ` (${fmtNum(item.badgeCount || 0)})` : ''}` : undefined}
                  className={`relative w-full min-h-[38px] flex items-center rounded-xl text-[14px] font-semibold transition-colors cursor-pointer ${
                    sidebarCollapsed ? 'justify-center px-0 py-2.5' : 'justify-between gap-2 px-3 py-2'
                  } ${
                    isActive
                      ? 'bg-[#1E293B] text-[#FCFBF8] shadow-2xs'
                      : 'text-[#1E293B] hover:bg-[#EFECE6]'
                  }`}
                >
                  <div className={`flex items-center min-w-0 ${sidebarCollapsed ? 'justify-center' : 'gap-2.5'}`}>
                    <Icon className={`w-[17px] h-[17px] shrink-0 ${isActive ? 'text-[#FCFBF8]' : 'text-[#475569]'}`} />
                    {!sidebarCollapsed && <span className="truncate">{label}</span>}
                  </div>
                  {sidebarCollapsed ? (
                    showBadge && (
                      <span
                        className={`absolute top-1.5 right-2 min-w-[16px] h-4 px-1 rounded-full text-[10px] font-mono tabular-nums font-bold flex items-center justify-center leading-none ${
                          item.badgeTone === 'rose'
                            ? 'bg-rose-600 text-white'
                            : item.badgeTone === 'amber'
                            ? 'bg-[#B45309] text-white'
                            : isActive
                            ? 'bg-[#FCFBF8] text-[#0F172A]'
                            : 'bg-[#1E293B] text-[#FCFBF8]'
                        }`}
                      >
                        {(item.badgeCount || 0) > 99 ? '99+' : fmtNum(item.badgeCount || 0)}
                      </span>
                    )
                  ) : (
                    <div className="flex items-center gap-1.5 shrink-0">
                      {showBadge && (
                        <span
                          className={`px-1.5 py-0.5 rounded-md text-[11px] font-mono tabular-nums font-bold leading-none ${getBadgeClasses(
                            item.badgeTone,
                            isActive
                          )}`}
                        >
                          {fmtNum(item.badgeCount || 0)}
                        </span>
                      )}
                      {isActive && <ChevronRight className="w-3.5 h-3.5 text-[#FCFBF8]/80 shrink-0" />}
                    </div>
                  )}
                </button>
              );
            })}
          </div>

          {setupItem && (
            <div className="mt-5 pt-4 border-t border-[#DCE0E6] space-y-1">
              {!sidebarCollapsed && (
                <div className="px-3 pb-1 text-[11.5px] font-bold uppercase tracking-wider text-[#64748B]">
                  {t('Shop Configuration', 'দোকান পরিচালনা')}
                </div>
              )}
              {(() => {
                const Icon = setupItem.icon;
                const isActive = isItemActive(setupItem);
                const label = t(setupItem.labelEn, setupItem.labelBn);
                return (
                  <button
                    type="button"
                    onClick={() => navigate(setupItem.path)}
                    title={sidebarCollapsed ? label : undefined}
                    className={`w-full min-h-[38px] flex items-center rounded-xl text-[14px] font-semibold transition-colors cursor-pointer ${
                      sidebarCollapsed ? 'justify-center px-0 py-2.5' : 'justify-between gap-2 px-3 py-2'
                    } ${
                      isActive
                        ? 'bg-[#1E293B] text-[#FCFBF8] shadow-2xs'
                        : 'text-[#1E293B] hover:bg-[#EFECE6]'
                    }`}
                  >
                    <div className={`flex items-center min-w-0 ${sidebarCollapsed ? 'justify-center' : 'gap-2.5'}`}>
                      <Icon className={`w-[17px] h-[17px] shrink-0 ${isActive ? 'text-[#FCFBF8]' : 'text-[#475569]'}`} />
                      {!sidebarCollapsed && <span className="truncate">{label}</span>}
                    </div>
                    {!sidebarCollapsed && isActive && <ChevronRight className="w-3.5 h-3.5 text-[#FCFBF8]/80 shrink-0" />}
                  </button>
                );
              })()}
            </div>
          )}

          <div className="mt-auto pt-3 border-t border-[#DCE0E6] space-y-1">
            <button
              type="button"
              onClick={() => navigate('/')}
              title={sidebarCollapsed ? t('Visit Customer Storefront', 'গ্রাহক দোকানে যান') : undefined}
              className={`w-full min-h-[36px] flex items-center rounded-xl text-[13px] font-semibold text-[#334155] hover:text-[#0F172A] hover:bg-[#EFECE6] transition-colors cursor-pointer ${
                sidebarCollapsed ? 'justify-center px-0 py-2' : 'gap-2.5 px-3 py-2'
              }`}
            >
              <ExternalLink className="w-4 h-4 shrink-0" />
              {!sidebarCollapsed && <span className="truncate">{t('Visit Customer Storefront', 'গ্রাহক দোকানে যান')}</span>}
            </button>
          </div>
        </aside>

        {/* Mobile Slide-Over Quick Menu */}
        {mobileMenuOpen && (
          <ViewportPortal onClose={() => setMobileMenuOpen(false)}>
            <div className="fixed inset-0 z-[60] lg:hidden flex overscroll-contain" role="dialog" aria-modal="true">
              <div
                className="fixed inset-0 bg-[#0F172A]/45 backdrop-blur-xs animate-fadeIn"
                onClick={() => setMobileMenuOpen(false)}
              />

              <div className="relative flex-1 flex flex-col max-w-[300px] w-full bg-[#FCFBF8] border-r border-[#DCE0E6] p-4 space-y-4 z-50 overflow-y-auto shadow-xl">
                <div className="flex items-center justify-between pb-3 border-b border-[#DCE0E6]">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-[#1E293B] text-[#FCFBF8] flex items-center justify-center">
                      <Scissors className="w-4 h-4" />
                    </div>
                    <div>
                      <span className="font-bold text-sm text-[#0F172A] font-serif-title block leading-tight">
                        {t('Digital Dorji', 'ডিজিটাল দর্জি')}
                      </span>
                      <span className="text-[11px] text-[#475569] block leading-tight">
                        {user?.name || t('Shop Owner', 'মালিক')} · {roleLabel}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setMobileMenuOpen(false)}
                    className="min-w-[44px] min-h-[44px] flex items-center justify-center text-[#334155] hover:bg-[#EFECE6] rounded-xl cursor-pointer"
                    aria-label={t('Close menu', 'মেনু বন্ধ করুন')}
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="space-y-1.5 flex-1">
                  <div className="px-3 pb-1 text-xs font-semibold text-[#475569]">
                    {t('Main Sections', 'মূল বিভাগসমূহ')}
                  </div>
                  {visibleItems.map((item) => {
                    const Icon = item.icon;
                    const isActive = isItemActive(item);
                    const showBadge = Boolean(item.badgeCount && item.badgeCount > 0);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          navigate(item.path);
                          setMobileMenuOpen(false);
                        }}
                        className={`w-full min-h-[44px] flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-semibold cursor-pointer transition-colors ${
                          isActive
                            ? 'bg-[#1E293B] text-[#FCFBF8]'
                            : 'text-[#1E293B] hover:bg-[#EFECE6]'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-[#FCFBF8]' : 'text-[#475569]'}`} />
                          <span className="truncate">{t(item.labelEn, item.labelBn)}</span>
                        </div>
                        {showBadge && (
                          <span
                            className={`px-1.5 py-0.5 rounded-md text-[11px] font-mono tabular-nums font-bold leading-none ${getBadgeClasses(
                              item.badgeTone,
                              isActive
                            )}`}
                          >
                            {fmtNum(item.badgeCount || 0)}
                          </span>
                        )}
                      </button>
                    );
                  })}

                  <div className="pt-4 px-3 pb-1 text-xs font-semibold text-[#475569]">
                    {t('Direct Jumps', 'সরাসরি শর্টকাট')}
                  </div>
                  {[
                    {
                      label: t('Workshop Floor', 'সেলাই ওয়ার্কশপ'),
                      path: '/admin/production',
                      icon: Scissors,
                      show: canAccessRoute(user, '/admin/production')
                    },
                    {
                      label: t('Pickups & Delivery', 'পিকআপ ও ডেলিভারি'),
                      path: '/admin/logistics',
                      icon: Truck,
                      show: canAccessRoute(user, '/admin/logistics')
                    },
                    {
                      label: t('Alterations', 'অলটারেশন'),
                      path: '/admin/alterations',
                      icon: Scissors,
                      show: canAccessRoute(user, '/admin/alterations')
                    },
                    {
                      label: t('Customer Inquiries', 'গ্রাহকের বার্তা'),
                      path: '/admin/inquiries',
                      icon: MessageSquare,
                      show: canAccessRoute(user, '/admin/inquiries')
                    },
                    {
                      label: t('Customers & Sizing', 'গ্রাহক ও মাপের ভল্ট'),
                      path: '/admin/customers',
                      icon: Users,
                      show: canAccessRoute(user, '/admin/customers')
                    },
                    {
                      label: t('Verify Payments', 'পেমেন্ট যাচাই'),
                      path: '/admin/reports?tab=payments',
                      icon: CreditCard,
                      show: canAccessRoute(user, '/admin/reports') || canAccessRoute(user, '/admin/payments')
                    }
                  ]
                    .filter((s) => s.show)
                    .map((shortcut) => {
                      const SIcon = shortcut.icon;
                      return (
                        <button
                          key={shortcut.path}
                          type="button"
                          onClick={() => {
                            navigate(shortcut.path);
                            setMobileMenuOpen(false);
                          }}
                          className="w-full min-h-[42px] flex items-center gap-3 px-3 py-2 rounded-xl text-xs font-semibold text-[#334155] hover:bg-[#EFECE6] cursor-pointer"
                        >
                          <SIcon className="w-4 h-4 text-[#64748B] shrink-0" />
                          <span className="truncate">{shortcut.label}</span>
                        </button>
                      );
                    })}
                </div>

                <div className="pt-3 border-t border-[#DCE0E6] space-y-2 pb-safe">
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      navigate('/');
                    }}
                    className="w-full min-h-[44px] flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-[#1E293B] bg-[#F6F4EF] border border-[#DCE0E6] cursor-pointer"
                  >
                    <ExternalLink className="w-4 h-4 text-[#475569]" />
                    <span>{t('Visit Customer Storefront', 'গ্রাহক দোকানে যান')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="w-full min-h-[44px] flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-rose-700 hover:bg-rose-50 cursor-pointer"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>{t('Sign Out', 'লগআউট করুন')}</span>
                  </button>
                </div>
              </div>
            </div>
          </ViewportPortal>
        )}

        {/* Quick Jump Search Modal */}
        {quickSearchOpen && (
          <ViewportPortal onClose={() => setQuickSearchOpen(false)}>
            <div
              className="fixed inset-0 z-[60] flex items-start justify-center pt-16 sm:pt-24 px-4"
              role="dialog"
              aria-modal="true"
            >
              <div
                className="fixed inset-0 bg-[#0F172A]/45 backdrop-blur-xs"
                onClick={() => setQuickSearchOpen(false)}
              />
              <div className="relative z-10 w-full max-w-lg bg-[#FCFBF8] border border-[#DCE0E6] rounded-2xl shadow-xl overflow-hidden">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleQuickJump('orders');
                  }}
                  className="p-3.5 border-b border-[#DCE0E6] flex items-center gap-2"
                >
                  <Search className="w-4 h-4 text-[#475569] shrink-0" />
                  <input
                    type="text"
                    autoFocus
                    value={quickQuery}
                    onChange={(e) => setQuickQuery(e.target.value)}
                    placeholder={t(
                      'Type order #, customer phone, or name...',
                      'অর্ডার নং, গ্রাহকের ফোন বা নাম লিখুন...'
                    )}
                    className="flex-1 min-h-[40px] bg-transparent text-sm text-[#0F172A] placeholder:text-[#64748B] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setQuickSearchOpen(false)}
                    className="min-w-[36px] min-h-[36px] flex items-center justify-center text-[#475569] hover:bg-[#EFECE6] rounded-lg cursor-pointer"
                    aria-label={t('Close search', 'সার্চ বন্ধ করুন')}
                  >
                    <X className="w-4 h-4" />
                  </button>
                </form>

                <div className="p-3.5 space-y-2.5 text-xs">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {canAccessRoute(user, '/admin/orders') && (
                      <button
                        type="button"
                        onClick={() => handleQuickJump('orders')}
                        className="min-h-[44px] px-3.5 py-2 bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] rounded-xl font-semibold flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <span>
                          {quickQuery.trim()
                            ? t(`Search Orders: "${quickQuery.trim()}"`, `অর্ডারে খুঁজুন: "${quickQuery.trim()}"`)
                            : t('Open All Orders', 'সকল অর্ডার খুলুন')}
                        </span>
                        <ArrowRight className="w-4 h-4 shrink-0" />
                      </button>
                    )}

                    {canAccessRoute(user, '/admin/customers') && (
                      <button
                        type="button"
                        onClick={() => handleQuickJump('customers')}
                        className="min-h-[44px] px-3.5 py-2 bg-[#F6F4EF] hover:bg-[#EFECE6] text-[#0F172A] rounded-xl border border-[#C5CBD4] font-semibold flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <span>
                          {quickQuery.trim()
                            ? t(`Search Customers: "${quickQuery.trim()}"`, `গ্রাহকে খুঁজুন: "${quickQuery.trim()}"`)
                            : t('Open Customers & Sizing', 'গ্রাহক ও মাপ খুলুন')}
                        </span>
                        <ArrowRight className="w-4 h-4 shrink-0" />
                      </button>
                    )}
                  </div>

                  <div className="pt-2 border-t border-[#DCE0E6] flex flex-wrap gap-1.5">
                    {[
                      {
                        label: t('Workshop', 'ওয়ার্কশপ'),
                        path: '/admin/production',
                        show: canAccessRoute(user, '/admin/production')
                      },
                      {
                        label: t('Pickups', 'পিকআপ'),
                        path: '/admin/logistics?tab=pickups',
                        show: canAccessRoute(user, '/admin/logistics')
                      },
                      {
                        label: t('Alterations', 'অলটারেশন'),
                        path: '/admin/alterations',
                        show: canAccessRoute(user, '/admin/alterations')
                      },
                      {
                        label: t('Inquiries', 'গ্রাহকের বার্তা'),
                        path: '/admin/inquiries',
                        show: canAccessRoute(user, '/admin/inquiries')
                      },
                      {
                        label: t('Verify Payments', 'পেমেন্ট যাচাই'),
                        path: '/admin/reports?tab=payments',
                        show: canAccessRoute(user, '/admin/reports') || canAccessRoute(user, '/admin/payments')
                      },
                      {
                        label: t('Shop Setup', 'দোকান সেটআপ'),
                        path: '/admin/settings',
                        show: canAccessSetup
                      }
                    ]
                      .filter((q) => q.show)
                      .map((q) => (
                        <button
                          key={q.path}
                          type="button"
                          onClick={() => {
                            setQuickSearchOpen(false);
                            setQuickQuery('');
                            navigate(q.path);
                          }}
                          className="min-h-[36px] px-3 py-1.5 bg-[#F6F4EF] hover:bg-[#EFECE6] text-[#334155] rounded-lg border border-[#DCE0E6] font-semibold cursor-pointer"
                        >
                          {q.label}
                        </button>
                      ))}
                  </div>
                </div>
              </div>
            </div>
          </ViewportPortal>
        )}

        {/* Main Content Viewport */}
        <main className="flex-1 min-w-0 overflow-y-auto px-3.5 pt-4 pb-24 sm:px-6 sm:pt-6 lg:px-7 lg:py-6 xl:px-8 bg-[#F4F1EA]">
          <div className="max-w-7xl lg:max-w-[1560px] 2xl:max-w-[1680px] w-full mx-auto space-y-6 lg:space-y-5 min-w-0">
            {canAccessCurrent ? (
              children
            ) : (
              <div className="bg-[#FCFBF8] rounded-2xl border border-rose-200 p-7 sm:p-10 text-center max-w-xl mx-auto my-8 space-y-4">
                <div className="w-14 h-14 rounded-2xl bg-rose-50 text-rose-700 border border-rose-200 flex items-center justify-center mx-auto">
                  <ShieldAlert className="w-7 h-7" />
                </div>
                <div>
                  <h2 className="text-lg sm:text-xl font-bold text-[#0F172A] font-serif-title">
                    {t('Access Restricted', 'অ্যাক্সেস সংরক্ষিত')}
                  </h2>
                  <p className="text-xs sm:text-sm text-[#475569] mt-2 leading-relaxed">
                    {t(
                      `Your current role (${roleLabel}) does not have permission to view this section. Please contact the shop owner.`,
                      `আপনার বর্তমান ভূমিকায় (${roleLabel}) এই বিভাগটি দেখার অনুমতি নেই। প্রয়োজনে দোকানের মালিকের সাথে যোগাযোগ করুন।`
                    )}
                  </p>
                </div>
                <div className="pt-2 flex flex-wrap justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => navigate('/admin/dashboard')}
                    className="min-h-[44px] px-5 py-2.5 bg-[#1E293B] text-[#FCFBF8] hover:bg-[#0F172A] rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                  >
                    {t('Back to Home', 'হোমে ফিরে যান')}
                  </button>
                  {hasPermission(user, 'orders', 'view') && (
                    <button
                      type="button"
                      onClick={() => navigate('/admin/orders')}
                      className="min-h-[44px] px-5 py-2.5 bg-[#EFECE6] hover:bg-[#DCE0E6] text-[#0F172A] rounded-xl text-xs font-semibold border border-[#C5CBD4] transition-colors cursor-pointer"
                    >
                      {t('View Orders', 'অর্ডার দেখুন')}
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </main>
      </div>

      {/* Fixed 5-Tab Mobile Bottom Bar (Exact 1-to-1 Parity with Desktop Sidebar) */}
      <nav
        aria-label={t('Admin Navigation', 'অ্যাডমিন নেভিগেশন')}
        className="fixed bottom-0 left-0 right-0 z-30 lg:hidden bg-[#FCFBF8]/95 backdrop-blur-md border-t border-[#DCE0E6] pb-safe"
      >
        <div
          className="grid items-center h-[60px] max-w-lg mx-auto"
          style={{ gridTemplateColumns: `repeat(${Math.max(1, visibleItems.length)}, minmax(0, 1fr))` }}
        >
          {visibleItems.map((item) => {
            const Icon = item.icon;
            const active = isItemActive(item) && !mobileMenuOpen;
            const showBadge = Boolean(item.badgeCount && item.badgeCount > 0);

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  navigate(item.path);
                }}
                className={`relative h-full flex flex-col items-center justify-center gap-1 px-1 transition-colors cursor-pointer ${
                  active ? 'text-[#0F172A]' : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                {active && (
                  <span className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-0.5 rounded-full bg-[#1E293B]" />
                )}
                <div className="relative">
                  <Icon className={`w-5 h-5 shrink-0 ${active ? 'stroke-[2.25]' : 'stroke-[1.75]'}`} />
                  {showBadge && (
                    <span
                      className={`absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full text-[10px] font-mono tabular-nums font-bold flex items-center justify-center leading-none ${
                        item.badgeTone === 'rose'
                          ? 'bg-rose-600 text-white'
                          : item.badgeTone === 'amber'
                          ? 'bg-[#B45309] text-white'
                          : 'bg-[#1E293B] text-[#FCFBF8]'
                      }`}
                    >
                      {(item.badgeCount || 0) > 99 ? '99+' : fmtNum(item.badgeCount || 0)}
                    </span>
                  )}
                </div>
                <span className="text-[11px] font-semibold leading-none truncate max-w-full">
                  {t(item.shortEn, item.shortBn)}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
};
