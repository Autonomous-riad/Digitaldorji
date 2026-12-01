import React, { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useTailor } from '../../context/TailorContext';
import { useRouter } from '../../context/RouterContext';
import { ViewportPortal } from '../common/ViewportPortal';
import {
  canAccessStaffRoute,
  getStaffRoleTier,
  isDeliveryStaffUser,
} from '../../utils/permissions';
import {
  LayoutDashboard,
  ShoppingBag,
  Scissors,
  Truck,
  PackageCheck,
  Navigation,
  Shirt,
  Ruler,
  Users,
  UserCircle,
  LogOut,
  Menu,
  X,
  Briefcase,
  Lock,
  ExternalLink,
} from 'lucide-react';

export const StaffLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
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
  const isDeliveryStaff = isDeliveryStaffUser(user);
  const canAccessCurrent = canAccessStaffRoute(user, activeRoute);

  const handleLogout = async () => {
    await logout();
    navigate('/staff');
  };

  const allStaffNavItems = [
    {
      path: '/staff/dashboard',
      icon: LayoutDashboard,
      labelEn: isDeliveryStaff ? 'Delivery Workbench' : 'Staff Workbench',
      labelBn: isDeliveryStaff ? 'ডেলিভারি ড্যাশবোর্ড' : 'স্টাফ ওয়ার্কবেঞ্চ',
    },
    {
      path: '/staff/local-logistics',
      icon: Navigation,
      labelEn: 'Local Pickup & Delivery',
      labelBn: 'লোকাল পিকআপ ও ডেলিভারি',
      highlight: isDeliveryStaff,
    },
    {
      path: '/staff/pickups',
      icon: Truck,
      labelEn: '3km Fabric Pickups',
      labelBn: '৩ কি.মি. কাপড় পিকআপ',
    },
    {
      path: '/staff/delivery',
      icon: PackageCheck,
      labelEn: 'Delivery Dispatch',
      labelBn: 'ডেলিভারি ডিসপ্যাচ',
    },
    {
      path: '/staff/orders',
      icon: ShoppingBag,
      labelEn: 'Orders Follow-up',
      labelBn: 'অর্ডার ফলো-আপ',
    },
    {
      path: '/staff/production',
      icon: Scissors,
      labelEn: 'Tailoring Queue',
      labelBn: 'দর্জিদের কাজের তালিকা',
    },
    {
      path: '/staff/products',
      icon: Shirt,
      labelEn: 'Product Studio',
      labelBn: 'প্রোডাক্ট স্টুডিও',
      highlight: roleTier === 'manager',
    },
    {
      path: '/staff/customers',
      icon: Users,
      labelEn: 'Customer Directory',
      labelBn: 'কাস্টমার তালিকা',
    },
    {
      path: '/staff/profile',
      icon: UserCircle,
      labelEn: 'My Profile & Access',
      labelBn: 'আমার প্রোফাইল ও এক্সেস',
    },
  ];

  const navItems = allStaffNavItems.filter((item) => canAccessStaffRoute(user, item.path));

  const badgeInfo = roleTier === 'manager'
    ? {
        label: t('Manager', 'ম্যানেজার'),
        className: 'bg-purple-100 text-purple-900 border-purple-300',
      }
    : isDeliveryStaff
    ? {
        label: t('Delivery & Pickup Staff', 'ডেলিভারি ও পিকআপ স্টাফ'),
        className: 'bg-teal-100 text-teal-900 border-teal-300',
      }
    : roleTier === 'viewer'
    ? {
        label: t('View-Only Staff', 'ভিউ-অনলি স্টাফ'),
        className: 'bg-amber-100 text-amber-900 border-amber-300',
      }
    : {
        label: t('Workshop Staff', 'ওয়ার্কশপ স্টাফ'),
        className: 'bg-sky-100 text-sky-900 border-sky-300',
      };

  const renderSidebarLinks = (onItemClick?: () => void) => (
    <nav className="flex-1 overflow-y-auto py-4 px-3 space-y-1">
      {navItems.map((item) => {
        const Icon = item.icon;
        const isActive =
          activeRoute === item.path ||
          (item.path === '/staff/products' &&
            (activeRoute === '/staff/catalog' || activeRoute === '/staff/ready-made')) ||
          (item.path !== '/staff/dashboard' && activeRoute.startsWith(item.path + '/'));
        return (
          <button
            key={item.path}
            type="button"
            onClick={() => {
              navigate(item.path);
              onItemClick?.();
            }}
            className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-semibold transition-all cursor-pointer text-left ${
              isActive
                ? 'bg-[#115E59] text-white shadow-xs font-bold'
                : 'text-slate-700 hover:bg-teal-50/70 hover:text-teal-950'
            }`}
          >
            <Icon
              className={`w-4 h-4 shrink-0 ${
                isActive ? 'text-white' : item.highlight ? 'text-teal-700' : 'text-slate-500'
              }`}
            />
            <span className="truncate">{t(item.labelEn, item.labelBn)}</span>
          </button>
        );
      })}
    </nav>
  );

  return (
    <div className="h-screen w-full bg-[#F4F6F5] flex flex-col font-sans overflow-hidden">
      {/* Top Staff Header */}
      <header className="h-16 w-full bg-white border-b border-slate-200 flex items-center justify-between px-3 sm:px-6 shrink-0 z-20">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="lg:hidden p-2 rounded-xl text-slate-700 hover:bg-slate-100 cursor-pointer"
            aria-label="Open staff menu"
          >
            <Menu className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => navigate('/staff/dashboard')}
            className="flex items-center gap-2.5 text-left cursor-pointer min-w-0"
          >
            <div className="w-9 h-9 rounded-xl bg-[#115E59] text-white flex items-center justify-center shrink-0 shadow-xs">
              {isDeliveryStaff ? <Truck className="w-4 h-4" /> : <Briefcase className="w-4 h-4" />}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-bold text-sm sm:text-base text-slate-950 font-serif-title truncate">
                  {t('Digital Dorji Staff', 'ডিজিটাল দর্জি স্টাফ')}
                </span>
                <span
                  className={`hidden sm:inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${badgeInfo.className}`}
                >
                  {badgeInfo.label}
                </span>
              </div>
              <span className="text-[11px] text-slate-500 block truncate">
                {user?.name} {user?.title ? `• ${user.title}` : ''}
              </span>
            </div>
          </button>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setLang(lang === 'en' ? 'bn' : 'en')}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-slate-700 cursor-pointer"
          >
            {lang === 'en' ? 'বাংলা' : 'EN'}
          </button>

          <button
            type="button"
            onClick={() => navigate('/')}
            className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>{t('Storefront', 'স্টোরফ্রন্ট')}</span>
          </button>

          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200 text-xs font-bold cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{t('Sign Out', 'লগআউট')}</span>
          </button>
        </div>
      </header>

      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:flex flex-col w-64 bg-white border-r border-slate-200 shrink-0">
          {renderSidebarLinks()}
          <div className="p-3 border-t border-slate-200 bg-slate-50/70">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
              {t('Staff Portal', 'স্টাফ পোর্টাল')}
            </div>
            <div className="text-[11px] text-slate-600 font-mono mt-0.5 truncate">
              {user?.email}
            </div>
          </div>
        </aside>

        {/* Mobile Slide-Over Drawer */}
        {mobileMenuOpen && (
          <ViewportPortal>
            <div className="fixed inset-0 z-50 lg:hidden flex overscroll-contain" role="dialog" aria-modal="true">
              <div
                className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs animate-fadeIn"
                onClick={() => setMobileMenuOpen(false)}
              />
              <aside className="relative w-72 max-w-[85vw] bg-white h-full flex flex-col shadow-2xl z-10">
                <div className="h-16 px-4 border-b border-slate-200 flex items-center justify-between">
                  <span className="font-bold text-sm text-slate-950 font-serif-title">
                    {t('Staff Navigation', 'স্টাফ মেনু')}
                  </span>
                  <button
                    type="button"
                    onClick={() => setMobileMenuOpen(false)}
                    className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
                    aria-label="Close navigation menu"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
                {renderSidebarLinks(() => setMobileMenuOpen(false))}
              </aside>
            </div>
          </ViewportPortal>
        )}

        {/* Main Workspace Content */}
        <main className="flex-1 overflow-y-auto p-4 sm:p-6">
          {canAccessCurrent ? (
            <div className="max-w-7xl mx-auto">{children}</div>
          ) : (
            <div className="max-w-md mx-auto my-12 bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-3 shadow-xs">
              <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-700 border border-amber-200 flex items-center justify-center mx-auto">
                <Lock className="w-6 h-6" />
              </div>
              <h2 className="text-base font-bold text-slate-950">
                {t('Access Restricted for Your Role', 'এই বিভাগে আপনার এক্সেস নেই')}
              </h2>
              <p className="text-xs text-slate-600 leading-relaxed">
                {t(
                  'Your current staff permissions do not include this module. Contact the Shop Master Administrator if you need access.',
                  'আপনার বর্তমান স্টাফ পারমিশনে এই বিভাগটি অন্তর্ভুক্ত নয়। প্রয়োজনে শপ মাস্টার অ্যাডমিনের সাথে যোগাযোগ করুন।'
                )}
              </p>
              <button
                type="button"
                onClick={() => navigate('/staff/dashboard')}
                className="px-4 py-2 bg-[#115E59] text-white text-xs font-bold rounded-xl cursor-pointer"
              >
                {t('Return to Workbench', 'ড্যাশবোর্ডে ফিরে যান')}
              </button>
            </div>
          )}
        </main>
      </div>
    </div>
  );
};
