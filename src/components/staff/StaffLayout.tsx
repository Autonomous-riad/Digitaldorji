import React, { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useTailor } from '../../context/TailorContext';
import { useRouter } from '../../context/RouterContext';
import { adminApi, alterationsApi, authApi, ADMIN_COUNTS_CHANGED_EVENT } from '../../services/api';
import { ViewportPortal } from '../common/ViewportPortal';
import { toBengaliNumerals } from '../../utils/currency';
import { toast } from 'sonner';
import {
  canAccessStaffRoute,
  getStaffRoleTier,
  isDeliveryStaffUser,
  isOrderCoordinatorUser,
} from '../../utils/permissions';
import { isLocalDeliveryOrder } from '../../utils/logisticsHelpers';
import {
  Home,
  ShoppingBag,
  Truck,
  Shirt,
  UserCircle,
  LogOut,
  Menu,
  X,
  Scissors,
  Users,
  Lock,
  ExternalLink,
  ChevronRight,
  Search,
  ArrowRight,
  RefreshCw,
  PanelLeftClose,
  PanelLeftOpen,
  KeyRound,
  Eye,
  EyeOff,
  ShieldCheck,
} from 'lucide-react';

interface StaffNavItem {
  id: string;
  path: string;
  matchPaths: string[];
  icon: React.ComponentType<{ className?: string }>;
  labelEn: string;
  labelBn: string;
  shortEn: string;
  shortBn: string;
  badgeCount?: number;
  badgeTone?: 'amber' | 'slate';
}

const isSafeLogoUrl = (url?: string) => {
  const s = String(url || '').trim();
  if (!s) return false;
  return s.startsWith('/uploads/') || s.startsWith('https://') || s.startsWith('http://');
};

export const StaffLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, logout, refreshUser } = useAuth();
  const { lang, setLang, t, shopSettings } = useTailor();
  const { currentPath, navigate } = useRouter();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [logoFailed, setLogoFailed] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return typeof window !== 'undefined' && window.localStorage.getItem('dd_staff_sidebar_collapsed') === '1';
    } catch {
      return false;
    }
  });
  const [quickSearchOpen, setQuickSearchOpen] = useState(false);
  const [quickQuery, setQuickQuery] = useState('');
  const [badges, setBadges] = useState({
    logisticsPending: 0,
    activeWorkOrders: 0,
    alterationsPending: 0,
  });

  // Forced first-login / post-reset password change state
  const [forceCurrentPw, setForceCurrentPw] = useState('');
  const [forceNewPw, setForceNewPw] = useState('');
  const [forceConfirmPw, setForceConfirmPw] = useState('');
  const [forceShowPw, setForceShowPw] = useState(false);
  const [forceSubmitting, setForceSubmitting] = useState(false);
  const [forceError, setForceError] = useState('');

  const mustChangePassword = user?.role === 'staff' && user?.mustChangePassword === true;

  const brandName = (shopSettings?.shopName || '').trim() || 'Digital Dorji';
  const brandLogoUrl = !logoFailed && isSafeLogoUrl(shopSettings?.brandLogoUrl) ? shopSettings?.brandLogoUrl : '';

  const toggleDesktopSidebar = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('dd_staff_sidebar_collapsed', next ? '1' : '0');
      } catch {}
      return next;
    });
  };

  const isBn = lang === 'bn';
  const fmtNum = (val: number) => (isBn ? toBengaliNumerals(val) : String(val));

  const activeRoute = currentPath.split('?')[0];
  const roleTier = getStaffRoleTier(user);
  const isDeliveryStaff = isDeliveryStaffUser(user);
  const canAccessCurrent = canAccessStaffRoute(user, activeRoute);

  const canOrders = canAccessStaffRoute(user, '/staff/orders');
  const canProduction = canAccessStaffRoute(user, '/staff/production');
  const canCustomers = canAccessStaffRoute(user, '/staff/customers');
  const canLogistics = canAccessStaffRoute(user, '/staff/local-logistics');
  const canAlterations = canAccessStaffRoute(user, '/staff/alterations');
  const canProducts = !isDeliveryStaff && canAccessStaffRoute(user, '/staff/products');
  const canQuickSearch = !isDeliveryStaff && (canOrders || canCustomers);

  // Desktop keyboard shortcut (Ctrl/Cmd + K) for Quick Search when allowed
  useEffect(() => {
    if (!canQuickSearch) return;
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
  }, [canQuickSearch]);

  // Quietly refresh live pending task counters for sidebar & mobile bottom bar (only on login / live mutations, never on every tab switch)
  useEffect(() => {
    let active = true;
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;

    const loadCounts = async () => {
      if (!user || user.role !== 'staff' || mustChangePassword) return;
      try {
        const [pickupsRes, deliveryRes, ordersRes, altRes] = await Promise.all([
          canLogistics ? adminApi.getPickups().catch(() => ({ pickups: [] })) : Promise.resolve({ pickups: [] }),
          canLogistics ? adminApi.getDelivery().catch(() => ({})) : Promise.resolve({}),
          !isDeliveryStaff && canOrders ? adminApi.getOrders().catch(() => ({ orders: [] })) : Promise.resolve({ orders: [] }),
          canAlterations ? alterationsApi.adminList().catch(() => ({ requests: [] })) : Promise.resolve({ requests: [] }),
        ]);

        if (!active) return;

        const pickups = pickupsRes.pickups || [];
        const pendingPickups = pickups.filter(
          (p: any) => p.status !== 'completed' && p.status !== 'collected'
        ).length;

        const d: any = deliveryRes || {};
        const readyList: any[] = d.readyForDelivery || d.pendingDelivery || [];
        const outList: any[] = d.enrouteDelivery || d.outForDelivery || [];
        const activeDeliveries = isDeliveryStaff
          ? [...readyList, ...outList].filter((o) => isLocalDeliveryOrder(o)).length
          : readyList.length + outList.length;

        const allOrders = ordersRes.orders || [];
        const activeWorkOrders = allOrders.filter((o: any) => {
          const st = o.currentStage || o.status || '';
          return st !== 'delivered' && st !== 'cancelled';
        }).length;

        const altList: any[] = Array.isArray((altRes as any)?.requests) ? (altRes as any).requests : [];
        const alterationsPending = altList.filter(
          (r: any) => r.status !== 'completed' && r.status !== 'closed'
        ).length;

        setBadges({
          logisticsPending: pendingPickups + activeDeliveries,
          activeWorkOrders,
          alterationsPending,
        });
      } catch {
        // Keep shell calm if background counter fetch fails
      }
    };

    const handleRealtimeUpdate = () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        loadCounts();
      }, 250);
    };

    loadCounts();
    window.addEventListener('digitaldorji:order_updated', handleRealtimeUpdate);
    window.addEventListener(ADMIN_COUNTS_CHANGED_EVENT, handleRealtimeUpdate);
    return () => {
      active = false;
      if (debounceTimer) clearTimeout(debounceTimer);
      window.removeEventListener('digitaldorji:order_updated', handleRealtimeUpdate);
      window.removeEventListener(ADMIN_COUNTS_CHANGED_EVENT, handleRealtimeUpdate);
    };
  }, [user?.id, mustChangePassword, canLogistics, canOrders, canAlterations, isDeliveryStaff]);

  const handleLogout = async () => {
    await logout();
    navigate('/staff');
  };

  const navItems: StaffNavItem[] = [
    {
      id: 'home',
      path: '/staff/dashboard',
      matchPaths: ['/staff', '/staff/dashboard'],
      icon: Home,
      labelEn: 'Today',
      labelBn: 'আজকের কাজ',
      shortEn: 'Today',
      shortBn: 'আজ',
    },
    ...(!isDeliveryStaff && canOrders
      ? [
          {
            id: 'orders',
            path: '/staff/orders',
            matchPaths: ['/staff/orders'],
            icon: ShoppingBag,
            labelEn: 'All Orders',
            labelBn: 'সকল অর্ডার',
            shortEn: 'Orders',
            shortBn: 'অর্ডার',
            badgeCount: badges.activeWorkOrders,
            badgeTone: 'slate' as const,
          },
        ]
      : []),
    ...(!isDeliveryStaff && canProduction
      ? [
          {
            id: 'workshop',
            path: '/staff/production',
            matchPaths: ['/staff/production'],
            icon: Scissors,
            labelEn: 'Workshop',
            labelBn: 'সেলাই ওয়ার্কশপ',
            shortEn: 'Workshop',
            shortBn: 'ওয়ার্কশপ',
          },
        ]
      : []),
    ...(canLogistics
      ? [
          {
            id: 'logistics',
            path: '/staff/local-logistics',
            matchPaths: ['/staff/local-logistics', '/staff/pickups', '/staff/delivery'],
            icon: Truck,
            labelEn: 'Pickups & Delivery',
            labelBn: 'পিকআপ ও ডেলিভারি',
            shortEn: 'Delivery',
            shortBn: 'ডেলিভারি',
            badgeCount: badges.logisticsPending,
            badgeTone: 'amber' as const,
          },
        ]
      : []),
    ...(canAlterations
      ? [
          {
            id: 'alterations',
            path: '/staff/alterations',
            matchPaths: ['/staff/alterations'],
            icon: RefreshCw,
            labelEn: 'Alterations',
            labelBn: 'অলটারেশন',
            shortEn: 'Alterations',
            shortBn: 'অলটারেশন',
            badgeCount: badges.alterationsPending,
            badgeTone: 'amber' as const,
          },
        ]
      : []),
    ...(!isDeliveryStaff && canCustomers
      ? [
          {
            id: 'customers',
            path: '/staff/customers',
            matchPaths: ['/staff/customers'],
            icon: Users,
            labelEn: 'Customers',
            labelBn: 'গ্রাহক ও মাপ',
            shortEn: 'Customers',
            shortBn: 'গ্রাহক',
          },
        ]
      : []),
    ...(canProducts
      ? [
          {
            id: 'products',
            path: '/staff/products',
            matchPaths: ['/staff/products', '/staff/catalog', '/staff/ready-made'],
            icon: Shirt,
            labelEn: 'Shop Products',
            labelBn: 'পণ্য ও স্টক',
            shortEn: 'Products',
            shortBn: 'পণ্য',
          },
        ]
      : []),
    {
      id: 'profile',
      path: '/staff/profile',
      matchPaths: ['/staff/profile'],
      icon: UserCircle,
      labelEn: 'My Profile',
      labelBn: 'আমার প্রোফাইল',
      shortEn: 'Profile',
      shortBn: 'প্রোফাইল',
    },
  ];

  const isItemActive = (item: StaffNavItem) =>
    item.matchPaths.some(
      (p) => activeRoute === p || (p !== '/staff' && activeRoute.startsWith(`${p}/`))
    );

  const activeNavItem = navItems.find(isItemActive);

  const isOrderCoordinator = isOrderCoordinatorUser(user);

  const roleLabel =
    roleTier === 'manager'
      ? t('Manager', 'ম্যানেজার')
      : isDeliveryStaff
      ? t('Delivery Rider', 'ডেলিভারি রাইডার')
      : isOrderCoordinator
      ? t('Order Coordinator', 'অর্ডার কো-অর্ডিনেটর')
      : roleTier === 'viewer'
      ? t('View-Only', 'ভিউ-অনলি')
      : t('Workshop Staff', 'ওয়ার্কশপ স্টাফ');

  const getBadgeClasses = (tone: StaffNavItem['badgeTone'], isActive: boolean) => {
    if (isActive) return 'bg-[#FCFBF8]/20 text-[#FCFBF8]';
    if (tone === 'amber') return 'bg-[#FEF3C7] text-[#92400E]';
    return 'bg-[#EFECE6] text-[#1E293B]';
  };

  const handleQuickJump = (target: 'orders' | 'customers') => {
    const q = quickQuery.trim();
    setQuickSearchOpen(false);
    setQuickQuery('');
    if (target === 'customers') {
      navigate(q ? `/staff/customers?search=${encodeURIComponent(q)}` : '/staff/customers');
    } else {
      navigate(q ? `/staff/orders?order=${encodeURIComponent(q)}` : '/staff/orders');
    }
  };

  const mobileNavItems: StaffNavItem[] =
    navItems.length <= 5
      ? navItems
      : (() => {
          const priority = ['home', 'orders', 'workshop', 'logistics', 'alterations', 'customers', 'products'];
          const profileItem = navItems.find((i) => i.id === 'profile');
          const picked: StaffNavItem[] = [];
          for (const id of priority) {
            if (picked.length >= (profileItem ? 4 : 5)) break;
            const found = navItems.find((i) => i.id === id);
            if (found) picked.push(found);
          }
          if (profileItem) picked.push(profileItem);
          return picked;
        })();

  const mobileGridClass =
    mobileNavItems.length <= 3
      ? 'grid-cols-3'
      : mobileNavItems.length === 4
      ? 'grid-cols-4'
      : 'grid-cols-5';

  const handleForcePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setForceError('');
    if (!forceCurrentPw.trim()) {
      setForceError(t('Please enter your temporary password.', 'অনুগ্রহ করে আপনার অস্থায়ী পাসওয়ার্ড লিখুন।'));
      return;
    }
    if (forceNewPw.length < 6) {
      setForceError(t('New password must be at least 6 characters.', 'নতুন পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।'));
      return;
    }
    if (forceNewPw === forceCurrentPw) {
      setForceError(t('Choose a new password different from your temporary password.', 'অস্থায়ী পাসওয়ার্ড থেকে ভিন্ন একটি নতুন পাসওয়ার্ড দিন।'));
      return;
    }
    if (forceNewPw !== forceConfirmPw) {
      setForceError(t('New passwords do not match.', 'নতুন পাসওয়ার্ড দুটি মেলেনি।'));
      return;
    }
    setForceSubmitting(true);
    try {
      await authApi.changePassword(forceCurrentPw, forceNewPw);
      setForceCurrentPw('');
      setForceNewPw('');
      setForceConfirmPw('');
      await refreshUser();
      toast.success(t('Password updated! Welcome to the staff portal.', 'পাসওয়ার্ড পরিবর্তন সম্পন্ন! স্টাফ পোর্টালে স্বাগতম।'));
    } catch (err: any) {
      setForceError(err?.message || t('Could not update password. Check your temporary password.', 'পাসওয়ার্ড পরিবর্তন করা যায়নি।'));
    } finally {
      setForceSubmitting(false);
    }
  };

  if (mustChangePassword) {
    return (
      <div className="min-h-screen w-full bg-[#F4F1EA] text-[#0F172A] flex flex-col items-center justify-center p-4 font-sans">
        <div className="w-full max-w-md bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] shadow-sm overflow-hidden">
          <div className="px-6 py-5 bg-[#1E293B] text-[#FCFBF8] flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-[#FCFBF8]/15 flex items-center justify-center shrink-0">
                <KeyRound className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h1 className="text-base font-bold font-serif-title truncate">
                  {t('Set Your Personal Password', 'আপনার ব্যক্তিগত পাসওয়ার্ড সেট করুন')}
                </h1>
                <p className="text-[11px] text-[#CBD5E1] truncate">
                  {user?.name} · {user?.email}
                </p>
              </div>
            </div>
            <div className="flex items-center bg-[#FCFBF8]/10 rounded-lg p-0.5 text-[11px] shrink-0">
              <button
                type="button"
                onClick={() => setLang('en')}
                className={`px-2 py-1 rounded-md font-semibold cursor-pointer ${
                  lang === 'en' ? 'bg-[#FCFBF8] text-[#0F172A]' : 'text-[#E2E8F0]'
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => setLang('bn')}
                className={`px-2 py-1 rounded-md font-semibold font-bengali cursor-pointer ${
                  lang === 'bn' ? 'bg-[#FCFBF8] text-[#0F172A]' : 'text-[#E2E8F0]'
                }`}
              >
                বাংলা
              </button>
            </div>
          </div>

          <form onSubmit={handleForcePasswordSubmit} className="p-6 space-y-4 text-xs">
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <p className="leading-relaxed">
                {t(
                  'For account security, you must replace your temporary password before accessing staff orders or stops.',
                  'অ্যাকাউন্টের নিরাপত্তার জন্য, কাজ শুরু করার আগে অবশ্যই আপনার অস্থায়ী পাসওয়ার্ডটি পরিবর্তন করতে হবে।'
                )}
              </p>
            </div>

            {forceError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-medium">
                {forceError}
              </div>
            )}

            <div>
              <label className="block font-semibold text-[#0F172A] mb-1.5">
                {t('Temporary Password', 'অস্থায়ী পাসওয়ার্ড')}
              </label>
              <input
                type={forceShowPw ? 'text' : 'password'}
                required
                autoComplete="current-password"
                value={forceCurrentPw}
                onChange={(e) => setForceCurrentPw(e.target.value)}
                placeholder={t('Enter the temporary password you signed in with', 'লগইন করা অস্থায়ী পাসওয়ার্ডটি লিখুন')}
                className="w-full min-h-[44px] px-3.5 py-2.5 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-[#0F172A] focus:outline-none focus:bg-[#FCFBF8] focus:border-[#1E293B]"
              />
            </div>

            <div>
              <label className="block font-semibold text-[#0F172A] mb-1.5">
                {t('New Personal Password (min 6 characters)', 'নতুন পাসওয়ার্ড (কমপক্ষে ৬ অক্ষর)')}
              </label>
              <div className="relative">
                <input
                  type={forceShowPw ? 'text' : 'password'}
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={forceNewPw}
                  onChange={(e) => setForceNewPw(e.target.value)}
                  placeholder={t('Choose a strong personal password', 'একটি শক্তিশালী ব্যক্তিগত পাসওয়ার্ড দিন')}
                  className="w-full min-h-[44px] px-3.5 pr-11 py-2.5 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-[#0F172A] focus:outline-none focus:bg-[#FCFBF8] focus:border-[#1E293B]"
                />
                <button
                  type="button"
                  onClick={() => setForceShowPw((v) => !v)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] flex items-center justify-center text-[#475569] hover:text-[#0F172A] cursor-pointer"
                  aria-label={forceShowPw ? t('Hide passwords', 'পাসওয়ার্ড লুকান') : t('Show passwords', 'পাসওয়ার্ড দেখুন')}
                >
                  {forceShowPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block font-semibold text-[#0F172A] mb-1.5">
                {t('Confirm New Password', 'নতুন পাসওয়ার্ড আবার লিখুন')}
              </label>
              <input
                type={forceShowPw ? 'text' : 'password'}
                required
                minLength={6}
                autoComplete="new-password"
                value={forceConfirmPw}
                onChange={(e) => setForceConfirmPw(e.target.value)}
                placeholder={t('Re-enter your new password', 'নতুন পাসওয়ার্ড পুনরায় লিখুন')}
                className="w-full min-h-[44px] px-3.5 py-2.5 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-[#0F172A] focus:outline-none focus:bg-[#FCFBF8] focus:border-[#1E293B]"
              />
            </div>

            <div className="pt-2 flex flex-col gap-2">
              <button
                type="submit"
                disabled={forceSubmitting}
                className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 transition-colors"
              >
                {forceSubmitting ? <RefreshCw className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />}
                <span>{t('Update Password & Continue', 'পাসওয়ার্ড সেভ করে প্রবেশ করুন')}</span>
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="w-full min-h-[42px] px-4 py-2 rounded-xl bg-[#F6F4EF] hover:bg-[#EFECE6] text-[#475569] border border-[#DCE0E6] font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>{t('Sign Out', 'লগআউট')}</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="desktop-portal-shell h-screen w-full bg-[#F4F1EA] text-[#0F172A] flex flex-col font-sans overflow-hidden">
      {/* Top Staff Header */}
      <header className="h-14 sm:h-16 lg:h-[60px] w-full bg-[#FCFBF8] border-b border-[#DCE0E6] flex items-center justify-between px-3 sm:px-6 lg:px-5 shrink-0 z-20 gap-2">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="lg:hidden min-w-[44px] min-h-[44px] -ml-1.5 flex items-center justify-center text-[#1E293B] hover:bg-[#EFECE6] rounded-xl transition-colors shrink-0 cursor-pointer"
            aria-label={t('Open staff menu', 'স্টাফ মেনু খুলুন')}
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
            onClick={() => navigate('/staff/dashboard')}
            className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
          >
            {brandLogoUrl ? (
              <div className="w-9 h-9 lg:w-8 lg:h-8 rounded-xl bg-[#F6F4EF] border border-[#DCE0E6] p-1 flex items-center justify-center overflow-hidden shrink-0">
                <img
                  src={brandLogoUrl}
                  alt={brandName}
                  referrerPolicy="no-referrer"
                  onError={() => setLogoFailed(true)}
                  className="w-full h-full object-contain"
                />
              </div>
            ) : (
              <div className="w-9 h-9 lg:w-8 lg:h-8 rounded-xl bg-[#1E293B] flex items-center justify-center text-[#FCFBF8] shrink-0">
                {isDeliveryStaff ? <Truck className="w-4 h-4" /> : <Scissors className="w-4 h-4" />}
              </div>
            )}
            <div className="min-w-0">
              <span className="text-sm sm:text-base lg:text-[15.5px] font-bold tracking-tight text-[#0F172A] font-serif-title block truncate whitespace-nowrap leading-tight">
                {t(`${brandName} Staff`, `${brandName} স্টাফ`)}
              </span>
              <span className="text-[11px] lg:text-[12px] text-[#475569] hidden sm:block truncate leading-tight">
                {activeNavItem ? t(activeNavItem.labelEn, activeNavItem.labelBn) : roleLabel}
              </span>
            </div>
          </button>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          {/* Quick Jump Search Trigger (Non-Delivery Staff) */}
          {canQuickSearch && (
            <button
              type="button"
              onClick={() => setQuickSearchOpen(true)}
              className="min-w-[40px] min-h-[40px] lg:min-h-[36px] lg:h-9 sm:px-3 lg:px-3.5 bg-[#F6F4EF] hover:bg-[#EFECE6] text-[#334155] rounded-xl border border-[#DCE0E6] flex items-center justify-center gap-2 lg:gap-2.5 text-xs lg:text-[13px] font-medium cursor-pointer transition-colors shrink-0"
              aria-label={t('Find order or customer', 'অর্ডার বা গ্রাহক খুঁজুন')}
            >
              <Search className="w-4 h-4 text-[#475569] shrink-0" />
              <span className="hidden md:inline text-[#64748B] whitespace-nowrap">
                {t('Find order or customer...', 'অর্ডার বা গ্রাহক খুঁজুন...')}
              </span>
              <kbd className="hidden xl:inline-flex items-center px-1.5 py-0.5 text-[11px] font-mono font-semibold text-[#64748B] bg-[#FCFBF8] border border-[#DCE0E6] rounded-md leading-none">
                ⌘K
              </kbd>
            </button>
          )}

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

          {/* Profile Quick Button */}
          <button
            type="button"
            onClick={() => navigate('/staff/profile')}
            className="flex items-center gap-2 min-h-[40px] lg:min-h-[36px] lg:h-9 px-2 sm:px-3 py-1 bg-[#FCFBF8] hover:bg-[#EFECE6] rounded-xl border border-[#DCE0E6] transition-colors text-left cursor-pointer shrink-0"
            title={roleLabel}
          >
            <div className="w-7 h-7 rounded-full bg-[#1E293B] text-[#FCFBF8] flex items-center justify-center text-xs font-bold shrink-0">
              {(user?.name || 'S').trim().charAt(0).toUpperCase()}
            </div>
            <div className="hidden md:block min-w-0">
              <span className="text-xs lg:text-[13px] font-semibold text-[#0F172A] block leading-tight truncate max-w-[130px]">
                {user?.name || t('Staff', 'স্টাফ')}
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
        {/* Desktop Sidebar — Collapsible 248px <-> 72px Role-Based Workspace Rail */}
        <aside
          className={`hidden lg:flex flex-col bg-[#FCFBF8] border-r border-[#DCE0E6] shrink-0 overflow-y-auto transition-[width] duration-200 ${
            sidebarCollapsed ? 'w-[72px] p-2.5' : 'w-[248px] p-3.5'
          }`}
        >
          <div className="space-y-1">
            {!sidebarCollapsed && (
              <div className="px-3 pb-1 text-[11.5px] font-bold uppercase tracking-wider text-[#64748B]">
                {isDeliveryStaff
                  ? t('Field Workspace', 'ফিল্ড ডেলিভারি')
                  : t('Staff Workspace', 'স্টাফ ওয়ার্কস্পেস')}
              </div>
            )}

            {navItems.map((item) => {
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
                          item.badgeTone === 'amber'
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

          <div className="mt-auto pt-3 border-t border-[#DCE0E6] space-y-1.5">
            {!sidebarCollapsed && user?.email && (
              <div className="px-3 text-[11.5px] text-[#475569] truncate font-mono">
                {user.email}
              </div>
            )}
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
              <aside className="relative flex-1 flex flex-col max-w-[300px] w-full bg-[#FCFBF8] border-r border-[#DCE0E6] p-4 space-y-4 z-50 overflow-y-auto shadow-xl">
                <div className="flex items-center justify-between pb-3 border-b border-[#DCE0E6]">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {brandLogoUrl ? (
                      <div className="w-8 h-8 rounded-lg bg-[#F6F4EF] border border-[#DCE0E6] p-1 flex items-center justify-center overflow-hidden shrink-0">
                        <img
                          src={brandLogoUrl}
                          alt={brandName}
                          referrerPolicy="no-referrer"
                          onError={() => setLogoFailed(true)}
                          className="w-full h-full object-contain"
                        />
                      </div>
                    ) : (
                      <div className="w-8 h-8 rounded-lg bg-[#1E293B] text-[#FCFBF8] flex items-center justify-center shrink-0">
                        {isDeliveryStaff ? <Truck className="w-4 h-4" /> : <Scissors className="w-4 h-4" />}
                      </div>
                    )}
                    <div className="min-w-0">
                      <span className="font-bold text-sm text-[#0F172A] font-serif-title block leading-tight truncate">
                        {t(`${brandName} Staff`, `${brandName} স্টাফ`)}
                      </span>
                      <span className="text-[11px] text-[#475569] block leading-tight truncate">
                        {user?.name} · {roleLabel}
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

                <div className="space-y-1.5">
                  {navItems.map((item) => {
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
                        className={`w-full min-h-[44px] flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-sm font-semibold transition-colors cursor-pointer ${
                          isActive
                            ? 'bg-[#1E293B] text-[#FCFBF8]'
                            : 'text-[#1E293B] hover:bg-[#EFECE6]'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Icon className="w-4 h-4 shrink-0" />
                          <span className="truncate">{t(item.labelEn, item.labelBn)}</span>
                        </div>
                        {showBadge && (
                          <span
                            className={`px-1.5 py-0.5 rounded-md text-[11px] font-mono tabular-nums font-bold ${getBadgeClasses(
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
                </div>

                <div className="mt-auto pt-4 border-t border-[#DCE0E6] space-y-2">
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      navigate('/');
                    }}
                    className="w-full min-h-[44px] flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-semibold text-[#1E293B] bg-[#F6F4EF] hover:bg-[#EFECE6] border border-[#DCE0E6] cursor-pointer"
                  >
                    <ExternalLink className="w-4 h-4 shrink-0" />
                    <span>{t('Visit Customer Storefront', 'গ্রাহক দোকানে যান')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="w-full min-h-[44px] flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 cursor-pointer"
                  >
                    <LogOut className="w-4 h-4 shrink-0" />
                    <span>{t('Sign Out', 'লগআউট')}</span>
                  </button>
                </div>
              </aside>
            </div>
          </ViewportPortal>
        )}

        {/* Quick Jump Search Modal (Non-Delivery Staff) */}
        {quickSearchOpen && canQuickSearch && (
          <ViewportPortal onClose={() => setQuickSearchOpen(false)}>
            <div
              className="fixed inset-0 z-[60] bg-[#0F172A]/45 backdrop-blur-xs flex items-start justify-center p-4 pt-16 sm:pt-24"
              onClick={() => setQuickSearchOpen(false)}
              role="dialog"
              aria-modal="true"
            >
              <div
                className="w-full max-w-lg bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] shadow-xl overflow-hidden"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="p-3.5 border-b border-[#DCE0E6] flex items-center gap-2.5">
                  <Search className="w-4 h-4 text-[#475569] shrink-0" />
                  <input
                    type="text"
                    autoFocus
                    value={quickQuery}
                    onChange={(e) => setQuickQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        handleQuickJump(canOrders ? 'orders' : 'customers');
                      }
                    }}
                    placeholder={t(
                      'Type order number (DD-...) or customer phone / name...',
                      'অর্ডার নম্বর (DD-...) অথবা গ্রাহকের ফোন বা নাম লিখুন...'
                    )}
                    className="flex-1 bg-transparent text-sm text-[#0F172A] placeholder:text-[#64748B] focus:outline-none min-h-[38px]"
                  />
                  <button
                    type="button"
                    onClick={() => setQuickSearchOpen(false)}
                    className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-[#475569] hover:bg-[#EFECE6] cursor-pointer"
                    aria-label={t('Close search', 'বন্ধ করুন')}
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="p-3.5 space-y-2.5 text-xs">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {canOrders && (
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

                    {canCustomers && (
                      <button
                        type="button"
                        onClick={() => handleQuickJump('customers')}
                        className="min-h-[44px] px-3.5 py-2 bg-[#F6F4EF] hover:bg-[#EFECE6] text-[#0F172A] rounded-xl border border-[#C5CBD4] font-semibold flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <span>
                          {quickQuery.trim()
                            ? t(`Search Customers: "${quickQuery.trim()}"`, `গ্রাহকে খুঁজুন: "${quickQuery.trim()}"`)
                            : t('Open Customers', 'গ্রাহক তালিকা খুলুন')}
                        </span>
                        <ArrowRight className="w-4 h-4 shrink-0" />
                      </button>
                    )}
                  </div>

                  <div className="pt-2 border-t border-[#DCE0E6] flex flex-wrap gap-1.5">
                    {[
                      { label: t('Tailoring Workshop', 'সেলাই ওয়ার্কশপ'), path: '/staff/production', show: canProduction },
                      { label: t('Pickups & Delivery', 'পিকআপ ও ডেলিভারি'), path: '/staff/local-logistics', show: canLogistics },
                      { label: t('Alterations', 'অলটারেশন'), path: '/staff/alterations', show: canAlterations },
                      { label: t('Shop Products', 'পণ্য ও স্টক'), path: '/staff/products', show: canProducts },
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

        {/* Main Workspace Content */}
        <main className="flex-1 min-w-0 overflow-y-auto px-3.5 pt-4 pb-24 sm:px-6 sm:pt-6 lg:px-7 lg:py-6 xl:px-8 bg-[#F4F1EA]">
          <div className="max-w-7xl lg:max-w-[1560px] 2xl:max-w-[1680px] w-full mx-auto space-y-6 lg:space-y-5 min-w-0">
            {canAccessCurrent ? (
              children
            ) : (
              <div className="bg-[#FCFBF8] rounded-2xl border border-rose-200 p-7 sm:p-10 text-center max-w-xl mx-auto my-8 space-y-4">
                <div className="w-14 h-14 rounded-2xl bg-rose-50 text-rose-700 border border-rose-200 flex items-center justify-center mx-auto">
                  <Lock className="w-7 h-7" />
                </div>
                <div>
                  <h2 className="text-lg sm:text-xl font-bold text-[#0F172A] font-serif-title">
                    {t('Access Restricted for Your Role', 'এই বিভাগে আপনার অনুমতি নেই')}
                  </h2>
                  <p className="text-xs sm:text-sm text-[#475569] mt-2 leading-relaxed">
                    {t(
                      'Your current staff permissions do not include this section. Please contact the shop owner if you need access.',
                      'আপনার বর্তমান স্টাফ পারমিশনে এই বিভাগটি অন্তর্ভুক্ত নয়। প্রয়োজনে দোকানের মালিকের সাথে যোগাযোগ করুন।'
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('/staff/dashboard')}
                  className="min-h-[44px] px-5 py-2 bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] text-xs font-semibold rounded-xl cursor-pointer transition-colors"
                >
                  {t('Back to Today', 'আজকের কাজে ফিরুন')}
                </button>
              </div>
            )}
          </div>
        </main>
      </div>

      {/* Fixed Mobile Bottom Navigation Bar — Core Thumb-Friendly Tabs (All items in drawer) */}
      <nav
        aria-label={t('Staff mobile navigation', 'স্টাফ মোবাইল নেভিগেশন')}
        className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-[#FCFBF8]/95 backdrop-blur-md border-t border-[#DCE0E6]"
      >
        <div className={`grid ${mobileGridClass} h-16 max-w-xl mx-auto`}>
          {mobileNavItems.map((item) => {
            const Icon = item.icon;
            const isActive = isItemActive(item);
            const showBadge = Boolean(item.badgeCount && item.badgeCount > 0);

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.path)}
                className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[44px] px-1 cursor-pointer transition-colors ${
                  isActive ? 'text-[#0F172A]' : 'text-[#64748B] hover:text-[#1E293B]'
                }`}
              >
                {isActive && (
                  <span className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-0.5 rounded-full bg-[#1E293B]" />
                )}
                <div className="relative">
                  <Icon className="w-5 h-5" />
                  {showBadge && (
                    <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-[#1E293B] text-[#FCFBF8] text-[9px] font-mono tabular-nums font-bold flex items-center justify-center leading-none">
                      {item.badgeCount && item.badgeCount > 99 ? '99+' : fmtNum(item.badgeCount || 0)}
                    </span>
                  )}
                </div>
                <span className="text-[10px] font-semibold truncate max-w-full whitespace-nowrap">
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
