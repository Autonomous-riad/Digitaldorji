import React, { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useTailor } from '../../context/TailorContext';
import { useRouter } from '../../context/RouterContext';
import { ViewportPortal } from '../common/ViewportPortal';
import {
  hasPermission,
  canAccessRoute,
  getStaffRoleTier
} from '../../utils/permissions';
import {
  Scissors,
  LayoutDashboard,
  ShoppingBag,
  Users,
  Settings,
  LogOut,
  ChevronRight,
  ShieldCheck,
  ShieldAlert,
  ExternalLink,
  Menu,
  X,
  Shirt,
  Truck,
  BarChart2,
  MoreHorizontal
} from 'lucide-react';

interface AdminNavItem {
  path: string;
  matchPaths?: string[];
  icon: React.ComponentType<{ className?: string }>;
  labelEn: string;
  labelBn: string;
  shortEn?: string;
  shortBn?: string;
}

interface AdminNavGroup {
  titleEn: string;
  titleBn: string;
  items: AdminNavItem[];
}

export const AdminLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, logout } = useAuth();
  const { lang, setLang, t } = useTailor();
  const { currentPath, navigate } = useRouter();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileMenuOpen]);

  const activeRoute = currentPath.split('?')[0];

  const roleTier = getStaffRoleTier(user);
  const canAccessCurrent = canAccessRoute(user, activeRoute);
  const canManageStaff = hasPermission(user, 'staff', 'view') || hasPermission(user, 'staff', 'manage');

  const handleLogout = async () => {
    setMobileMenuOpen(false);
    await logout();
    navigate('/');
  };

  const navGroups: AdminNavGroup[] = [
    {
      titleEn: 'Overview',
      titleBn: 'সারসংক্ষেপ',
      items: [
        {
          path: '/admin/dashboard',
          matchPaths: ['/admin', '/admin/dashboard'],
          icon: LayoutDashboard,
          labelEn: 'Dashboard',
          labelBn: 'ড্যাশবোর্ড',
          shortEn: 'Home',
          shortBn: 'ড্যাশবোর্ড'
        }
      ]
    },
    {
      titleEn: 'Orders & Workshop',
      titleBn: 'অর্ডার ও ডেলিভারি',
      items: [
        {
          path: '/admin/orders',
          matchPaths: ['/admin/orders'],
          icon: ShoppingBag,
          labelEn: 'All Orders',
          labelBn: 'সকল অর্ডার',
          shortEn: 'Orders',
          shortBn: 'অর্ডার'
        },
        {
          path: '/admin/production',
          matchPaths: ['/admin/production'],
          icon: Scissors,
          labelEn: 'Workshop Floor',
          labelBn: 'সেলাই ওয়ার্কশপ',
          shortEn: 'Workshop',
          shortBn: 'ওয়ার্কশপ'
        },
        {
          path: '/admin/logistics',
          matchPaths: ['/admin/logistics', '/admin/pickups', '/admin/delivery'],
          icon: Truck,
          labelEn: 'Pickups & Delivery',
          labelBn: 'পিকআপ ও ডেলিভারি',
          shortEn: 'Logistics',
          shortBn: 'লজিস্টিকস'
        }
      ]
    },
    {
      titleEn: 'Catalog & Customers',
      titleBn: 'ক্যাটালগ ও গ্রাহক',
      items: [
        {
          path: '/admin/products',
          matchPaths: ['/admin/products', '/admin/catalog', '/admin/ready-made'],
          icon: Shirt,
          labelEn: 'Product Studio',
          labelBn: 'প্রোডাক্ট স্টুডিও'
        },
        {
          path: '/admin/customers',
          matchPaths: ['/admin/customers', '/admin/measurements'],
          icon: Users,
          labelEn: 'Customers & Sizing',
          labelBn: 'গ্রাহক ও মাপের ভল্ট'
        }
      ]
    },
    {
      titleEn: 'Finance & Admin',
      titleBn: 'ফিন্যান্স ও প্রশাসন',
      items: [
        {
          path: '/admin/reports',
          matchPaths: ['/admin/reports', '/admin/payments'],
          icon: BarChart2,
          labelEn: 'Finance & Reports',
          labelBn: 'ফিন্যান্স ও রিপোর্ট'
        },
        {
          path: '/admin/staff',
          matchPaths: ['/admin/staff', '/admin/users'],
          icon: ShieldCheck,
          labelEn: 'Team & Permissions',
          labelBn: 'টিম ও পারমিশন'
        },
        {
          path: '/admin/settings',
          matchPaths: ['/admin/settings', '/admin/database'],
          icon: Settings,
          labelEn: 'Shop Settings',
          labelBn: 'সেটিংস'
        }
      ]
    }
  ];

  const visibleNavGroups = navGroups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => canAccessRoute(user, item.path))
    }))
    .filter((group) => group.items.length > 0);

  const allVisibleItems = visibleNavGroups.flatMap((g) => g.items);

  const isItemActive = (item: AdminNavItem) => {
    const targets = item.matchPaths || [item.path];
    return targets.some((p) => activeRoute === p || (p !== '/admin' && activeRoute.startsWith(`${p}/`)));
  };

  // Primary 4 quick-access tabs for the 5-tab mobile bottom bar (5th tab is "More / আরও")
  const primaryMobilePaths = ['/admin/dashboard', '/admin/orders', '/admin/production', '/admin/logistics'];
  const mobileQuickTabs = primaryMobilePaths
    .map((p) => allVisibleItems.find((item) => item.path === p))
    .filter((item): item is AdminNavItem => Boolean(item));

  const isMoreTabActive =
    mobileMenuOpen ||
    allVisibleItems.some((item) => !primaryMobilePaths.includes(item.path) && isItemActive(item));

  const activeNavItem = allVisibleItems.find((item) => isItemActive(item));

  const roleLabel =
    {
      admin: t('Owner', 'মালিক'),
      manager: t('Manager', 'ম্যানেজার'),
      editor: t('Editor', 'এডিটর'),
      viewer: t('View-Only', 'ভিউ-অনলি')
    }[roleTier] || t('Staff', 'স্টাফ');

  return (
    <div className="h-screen w-full bg-[#F4F1EA] text-[#0F172A] flex flex-col font-sans overflow-hidden">
      {/* Top Header Navigation */}
      <header className="h-14 sm:h-16 w-full bg-[#FCFBF8] border-b border-[#DCE0E6] flex items-center justify-between px-3 sm:px-6 shrink-0 z-20 gap-2">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="lg:hidden min-w-[44px] min-h-[44px] -ml-1.5 flex items-center justify-center text-[#1E293B] hover:bg-[#EFECE6] rounded-xl transition-colors shrink-0 cursor-pointer"
            aria-label={t('Open menu', 'মেনু খুলুন')}
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>

          <button
            type="button"
            onClick={() => navigate('/admin/dashboard')}
            className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
          >
            <div className="w-9 h-9 rounded-xl bg-[#1E293B] flex items-center justify-center text-[#FCFBF8] shrink-0">
              <Scissors className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <span className="text-sm sm:text-base font-bold tracking-tight text-[#0F172A] font-serif-title block truncate">
                {t('Digital Dorji', 'ডিজিটাল দর্জি')}
              </span>
              <span className="text-[11px] text-[#475569] hidden sm:block truncate">
                {activeNavItem
                  ? t(activeNavItem.labelEn, activeNavItem.labelBn)
                  : t('Owner Control Panel', 'মালিক কন্ট্রোল প্যানেল')}
              </span>
            </div>
          </button>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          {/* Language Switcher */}
          <div className="flex items-center bg-[#EFECE6] rounded-xl p-0.5 border border-[#DCE0E6] text-xs shrink-0">
            <button
              type="button"
              onClick={() => setLang('en')}
              className={`min-h-[34px] px-2 sm:px-2.5 rounded-lg font-semibold cursor-pointer transition-colors ${
                lang === 'en' ? 'bg-[#FCFBF8] text-[#0F172A] shadow-2xs' : 'text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              EN
            </button>
            <button
              type="button"
              onClick={() => setLang('bn')}
              className={`min-h-[34px] px-2 sm:px-2.5 rounded-lg font-semibold font-bengali cursor-pointer transition-colors ${
                lang === 'bn' ? 'bg-[#FCFBF8] text-[#0F172A] shadow-2xs' : 'text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              বাংলা
            </button>
          </div>

          {/* Switch to Storefront Button */}
          <button
            type="button"
            onClick={() => navigate('/')}
            className="hidden sm:inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 bg-[#FCFBF8] hover:bg-[#EFECE6] text-[#0F172A] text-xs font-semibold rounded-xl border border-[#C5CBD4] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <ExternalLink className="w-3.5 h-3.5 text-[#334155]" />
            <span>{t('Storefront', 'দোকান দেখুন')}</span>
          </button>

          {/* Profile */}
          <button
            type="button"
            onClick={() => {
              if (canManageStaff) {
                navigate('/admin/staff');
              }
            }}
            className={`flex items-center gap-2 min-h-[40px] px-2 sm:px-3 py-1 bg-[#FCFBF8] hover:bg-[#EFECE6] rounded-xl border border-[#DCE0E6] transition-colors text-left shrink-0 ${
              canManageStaff ? 'cursor-pointer' : 'cursor-default'
            }`}
            title={
              canManageStaff
                ? t('Open Team & Permissions', 'টিম ও পারমিশন খুলুন')
                : roleLabel
            }
          >
            {user?.avatar ? (
              <img
                src={user.avatar}
                alt={user.name}
                referrerPolicy="no-referrer"
                className="w-7 h-7 rounded-full object-cover border border-[#DCE0E6] shrink-0"
              />
            ) : (
              <div
                aria-label={user?.name || 'Owner'}
                className="w-7 h-7 rounded-full bg-[#1E293B] text-[#FCFBF8] flex items-center justify-center text-xs font-bold shrink-0"
              >
                {(user?.name || 'A').trim().charAt(0).toUpperCase()}
              </div>
            )}
            <div className="hidden md:block min-w-0">
              <span className="text-xs font-semibold text-[#0F172A] block leading-tight truncate max-w-[130px]">
                {user?.name || t('Shop Owner', 'মালিক')}
              </span>
              <span className="text-[11px] text-[#475569] block leading-tight">
                {roleLabel}
              </span>
            </div>
          </button>

          {/* Logout button */}
          <button
            type="button"
            onClick={handleLogout}
            className="min-w-[40px] min-h-[40px] flex items-center justify-center text-[#334155] hover:text-rose-700 hover:bg-rose-50 rounded-xl transition-colors cursor-pointer shrink-0"
            title={t('Sign Out', 'লগআউট')}
            aria-label={t('Sign Out', 'লগআউট')}
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      <div className="flex-1 flex min-w-0 overflow-hidden">
        {/* Desktop Sidebar Navigation */}
        <aside className="hidden lg:flex flex-col w-64 bg-[#FCFBF8] border-r border-[#DCE0E6] p-4 space-y-5 shrink-0 overflow-y-auto">
          {visibleNavGroups.map((group) => (
            <div key={group.titleEn} className="space-y-1">
              <div className="px-3 pb-1 text-xs font-semibold text-[#475569]">
                {t(group.titleEn, group.titleBn)}
              </div>
              {group.items.map((item) => {
                const Icon = item.icon;
                const isActive = isItemActive(item);

                return (
                  <button
                    key={item.path}
                    type="button"
                    onClick={() => navigate(item.path)}
                    className={`w-full min-h-[42px] flex items-center justify-between px-3 py-2 rounded-xl text-[13.5px] font-semibold transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-[#1E293B] text-[#FCFBF8]'
                        : 'text-[#1E293B] hover:bg-[#EFECE6]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-[#FCFBF8]' : 'text-[#475569]'}`} />
                      <span className="truncate">{t(item.labelEn, item.labelBn)}</span>
                    </div>
                    {isActive && <ChevronRight className="w-3.5 h-3.5 text-[#FCFBF8]/80 shrink-0" />}
                  </button>
                );
              })}
            </div>
          ))}

          <div className="mt-auto pt-4 border-t border-[#DCE0E6] space-y-2">
            <button
              type="button"
              onClick={() => navigate('/')}
              className="w-full min-h-[40px] flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-[#334155] hover:text-[#0F172A] hover:bg-[#EFECE6] transition-colors cursor-pointer"
            >
              <ExternalLink className="w-4 h-4 shrink-0" />
              <span>{t('Visit Customer Storefront', 'গ্রাহক দোকানে যান')}</span>
            </button>
          </div>
        </aside>

        {/* Mobile Navigation Drawer */}
        {mobileMenuOpen && (
          <ViewportPortal>
            <div className="fixed inset-0 z-50 lg:hidden flex overscroll-contain" role="dialog" aria-modal="true">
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
                    className="min-w-[40px] min-h-[40px] flex items-center justify-center text-[#334155] hover:bg-[#EFECE6] rounded-xl cursor-pointer"
                    aria-label={t('Close menu', 'মেনু বন্ধ করুন')}
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="space-y-4 flex-1">
                  {visibleNavGroups.map((group) => (
                    <div key={group.titleEn} className="space-y-1">
                      <div className="px-3 pb-1 text-xs font-semibold text-[#475569]">
                        {t(group.titleEn, group.titleBn)}
                      </div>
                      {group.items.map((item) => {
                        const Icon = item.icon;
                        const isActive = isItemActive(item);

                        return (
                          <button
                            key={item.path}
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
                            {isActive && <ChevronRight className="w-4 h-4 text-[#FCFBF8]/80 shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                  ))}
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

        {/* Main Admin Content View Area */}
        <main className="flex-1 min-w-0 overflow-y-auto px-3.5 pt-4 pb-24 sm:px-6 sm:pt-6 lg:p-8 bg-[#F4F1EA]">
          <div className="max-w-7xl w-full mx-auto space-y-6 min-w-0">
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
                    {t('Back to Dashboard', 'ড্যাশবোর্ডে ফিরে যান')}
                  </button>
                  {hasPermission(user, 'orders', 'view') && (
                    <button
                      type="button"
                      onClick={() => navigate('/admin/orders')}
                      className="min-h-[44px] px-5 py-2.5 bg-[#EFECE6] hover:bg-[#DCE0E6] text-[#0F172A] rounded-xl text-xs font-semibold border border-[#C5CBD4] transition-colors cursor-pointer"
                    >
                      {t('View Orders', 'অর্ডারসমূহ দেখুন')}
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </main>
      </div>

      {/* Fixed 5-Tab Mobile Quick Navigation Bar */}
      <nav
        aria-label={t('Admin Quick Navigation', 'অ্যাডমিন কুইক নেভিগেশন')}
        className="fixed bottom-0 left-0 right-0 z-30 lg:hidden bg-[#FCFBF8]/95 backdrop-blur-md border-t border-[#DCE0E6] pb-safe"
      >
        <div
          className="grid items-center h-[60px] max-w-lg mx-auto"
          style={{ gridTemplateColumns: `repeat(${mobileQuickTabs.length + 1}, minmax(0, 1fr))` }}
        >
          {mobileQuickTabs.map((item) => {
            const Icon = item.icon;
            const active = isItemActive(item) && !mobileMenuOpen;

            return (
              <button
                key={item.path}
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
                <Icon className={`w-5 h-5 shrink-0 ${active ? 'stroke-[2.25]' : 'stroke-[1.75]'}`} />
                <span className="text-[11px] font-semibold leading-none truncate max-w-full">
                  {t(item.shortEn || item.labelEn, item.shortBn || item.labelBn)}
                </span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className={`relative h-full flex flex-col items-center justify-center gap-1 px-1 transition-colors cursor-pointer ${
              isMoreTabActive ? 'text-[#0F172A]' : 'text-[#475569] hover:text-[#0F172A]'
            }`}
          >
            {isMoreTabActive && (
              <span className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-0.5 rounded-full bg-[#1E293B]" />
            )}
            <MoreHorizontal className={`w-5 h-5 shrink-0 ${isMoreTabActive ? 'stroke-[2.25]' : 'stroke-[1.75]'}`} />
            <span className="text-[11px] font-semibold leading-none">
              {t('More', 'আরও')}
            </span>
          </button>
        </div>
      </nav>
    </div>
  );
};
