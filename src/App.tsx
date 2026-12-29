import React, { useEffect, useState, Suspense } from 'react';
import { TailorProvider, useTailor, STEP_TO_PATH, resolveStepFromPath } from './context/TailorContext';
import { resolveFontFamilyCss, resolveSurfaceStyle } from './utils/surfaceStyles';
import { AuthProvider, useAuth } from './context/AuthContext';
import { RouterProvider, useRouter, Navigate } from './context/RouterContext';
import { NotificationProvider } from './context/NotificationContext';
import { Toaster } from 'sonner';
import { RealtimeToastBanner } from './components/notifications/RealtimeToastBanner';
import { lazyNamed } from './utils/lazyWithRetry';
import { resolveSafeAuthRedirect } from './utils/validation';
import { getSavedLanguage, tr } from './i18n/translations';

// Core UI & Layout Components (Eager for immediate homepage paint)
import { Header } from './components/Header';
import { Footer } from './components/Footer';
import { MobileBottomNav } from './components/MobileBottomNav';
import { MobileOrderStepBar } from './components/MobileOrderStepBar';
import { HomePage } from './components/HomePage';
import { NotFoundPage } from './pages/NotFoundPage';

// Error Boundary & SEO
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { SEOHead } from './components/common/SEOHead';
import { Skeleton, TableSkeleton } from './components/common/Skeleton';

// Lazy-Loaded Storefront & Ordering Flow Views
const GarmentCatalog = lazyNamed(() => import('./components/GarmentCatalog'), 'GarmentCatalog');
const FabricCatalog = lazyNamed(() => import('./components/FabricCatalog'), 'FabricCatalog');
const CustomizerForm = lazyNamed(() => import('./components/CustomizerForm'), 'CustomizerForm');
const MeasurementForm = lazyNamed(() => import('./components/MeasurementForm'), 'MeasurementForm');
const FabricPickupForm = lazyNamed(() => import('./components/FabricPickupForm'), 'FabricPickupForm');
const CheckoutReview = lazyNamed(() => import('./components/CheckoutReview'), 'CheckoutReview');
const OrderSuccessModal = lazyNamed(() => import('./components/OrderSuccessModal'), 'OrderSuccessModal');
const OrderTracker = lazyNamed(() => import('./components/OrderTracker'), 'OrderTracker');

// Lazy-Loaded Legal & Info Pages
const PrivacyPolicy = lazyNamed(() => import('./components/legal/PrivacyPolicy'), 'PrivacyPolicy');
const TermsOfService = lazyNamed(() => import('./components/legal/TermsOfService'), 'TermsOfService');
const RefundPolicy = lazyNamed(() => import('./components/legal/RefundPolicy'), 'RefundPolicy');
const ShippingPolicy = lazyNamed(() => import('./components/legal/ShippingPolicy'), 'ShippingPolicy');
const AboutPage = lazyNamed(() => import('./components/legal/AboutPage'), 'AboutPage');
const ContactPage = lazyNamed(() => import('./components/legal/ContactPage'), 'ContactPage');

// Lazy-Loaded Unified Customer Account Portal
const AccountPage = lazyNamed(() => import('./components/customer/AccountPage'), 'AccountPage');

// Ready-Made Commerce (Provider stays eager for cart count; pages & modals lazy-loaded)
import { ReadyMadeCartProvider, useReadyMadeCart } from './context/ReadyMadeCartContext';
const CartDrawer = lazyNamed(() => import('./components/readymade/CartDrawer'), 'CartDrawer');
const CheckoutModal = lazyNamed(() => import('./components/readymade/CheckoutModal'), 'CheckoutModal');
const ReadyMadeCatalogPage = lazyNamed(() => import('./pages/ReadyMadeCatalogPage'), 'ReadyMadeCatalogPage');
const ReadyMadeDetailPage = lazyNamed(() => import('./pages/ReadyMadeDetailPage'), 'ReadyMadeDetailPage');

// Lazy-Loaded Dedicated Auth Pages
const LoginPage = lazyNamed(() => import('./components/auth/LoginPage'), 'LoginPage');
const SignupPage = lazyNamed(() => import('./components/auth/SignupPage'), 'SignupPage');

// Lazy-Loaded Payment Gateway & Order Confirmation Pages
const OrderPaymentSuccess = lazyNamed(() => import('./components/payment/OrderPaymentSuccess'), 'OrderPaymentSuccess');
const OrderPaymentFailed = lazyNamed(() => import('./components/payment/OrderPaymentFailed'), 'OrderPaymentFailed');
const SSLCommerzSandboxGateway = lazyNamed(() => import('./components/payment/SSLCommerzSandboxGateway'), 'SSLCommerzSandboxGateway');

// Lazy Loaded Admin Components for Performance & Code Splitting
const AdminLogin = lazyNamed(() => import('./components/admin/AdminLogin'), 'AdminLogin');
const AdminLayout = lazyNamed(() => import('./components/admin/AdminLayout'), 'AdminLayout');
const AdminDashboard = lazyNamed(() => import('./components/admin/AdminDashboard'), 'AdminDashboard');
const AdminOrders = lazyNamed(() => import('./components/admin/AdminOrders'), 'AdminOrders');
const AdminCustomers = lazyNamed(() => import('./components/admin/AdminCustomers'), 'AdminCustomers');
const AdminProduction = lazyNamed(() => import('./components/admin/AdminProduction'), 'AdminProduction');
const AdminLogistics = lazyNamed(() => import('./components/admin/AdminLogistics'), 'AdminLogistics');
const AdminAlterations = lazyNamed(() => import('./components/admin/AdminAlterations'), 'AdminAlterations');
const AdminInquiries = lazyNamed(() => import('./components/admin/AdminInquiries'), 'AdminInquiries');
const ProductStudio = lazyNamed(() => import('./components/admin/ProductStudio'), 'ProductStudio');
const AdminSettings = lazyNamed(() => import('./components/admin/AdminSettings'), 'AdminSettings');
const AdminReports = lazyNamed(() => import('./components/admin/AdminReports'), 'AdminReports');

// Lazy Loaded Dedicated Staff Portal Components (/staff)
const StaffLogin = lazyNamed(() => import('./components/staff/StaffLogin'), 'StaffLogin');
const StaffLayout = lazyNamed(() => import('./components/staff/StaffLayout'), 'StaffLayout');
const StaffDashboard = lazyNamed(() => import('./components/staff/StaffDashboard'), 'StaffDashboard');
const StaffLocalLogistics = lazyNamed(() => import('./components/staff/StaffLocalLogistics'), 'StaffLocalLogistics');
const StaffProfile = lazyNamed(() => import('./components/staff/StaffProfile'), 'StaffProfile');

import { Loader2 } from 'lucide-react';

const AdminLoadingFallback = () => (
  <div className="p-6 space-y-6">
    <div className="flex justify-between items-center">
      <Skeleton className="w-48 h-8 rounded-lg" />
      <Skeleton className="w-32 h-8 rounded-lg" />
    </div>
    <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
      {Array.from({ length: 4 }).map((_, i) => (
        <Skeleton key={i} className="h-28 rounded-2xl" />
      ))}
    </div>
    <TableSkeleton rows={6} cols={5} />
  </div>
);

const StorefrontLoadingFallback = () => (
  <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-6 space-y-6">
    <div className="flex flex-col sm:flex-row justify-between gap-3">
      <Skeleton className="w-56 h-9 rounded-xl" />
      <Skeleton className="w-40 h-9 rounded-xl" />
    </div>
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5">
      {Array.from({ length: 8 }).map((_, i) => (
        <Skeleton key={i} className="h-64 rounded-2xl" />
      ))}
    </div>
  </div>
);

const AppRouterContent: React.FC = () => {
  const { currentPath, search, previousUrl, navigate } = useRouter();
  const { user, isLoading } = useAuth();
  const {
    lang,
    activeStep,
    syncActiveStepFromRoute,
    activeGarment,
    lastWizardStep,
    homepageConfig: hpConfig,
  } = useTailor();
  const { isCartOpen, cartCount, isCheckoutOpen } = useReadyMadeCart();
  const [hasLoadedCart, setHasLoadedCart] = useState(() => isCartOpen || cartCount > 0);
  const [hasLoadedCheckout, setHasLoadedCheckout] = useState(() => isCheckoutOpen);

  useEffect(() => {
    if ((isCartOpen || cartCount > 0) && !hasLoadedCart) setHasLoadedCart(true);
  }, [isCartOpen, cartCount, hasLoadedCart]);

  useEffect(() => {
    if (isCheckoutOpen && !hasLoadedCheckout) setHasLoadedCheckout(true);
  }, [isCheckoutOpen, hasLoadedCheckout]);

  const wizardResumeRef = React.useRef({ activeGarment, lastWizardStep });
  wizardResumeRef.current = { activeGarment, lastWizardStep };

  const rawCleanPath = (currentPath || '/').split('?')[0].split('#')[0] || '/';
  const normalizedPath = rawCleanPath.length > 1 ? rawCleanPath.replace(/\/+$/, '') : rawCleanPath;
  const matchedStep = resolveStepFromPath(normalizedPath);

  // Sync route changes with activeStep for storefront without creating history loops
  useEffect(() => {
    if (normalizedPath === '/order') {
      const { activeGarment: currentGarment, lastWizardStep: resumeStep } = wizardResumeRef.current;
      const targetStep = currentGarment ? resumeStep : 'catalog';
      const targetPath = currentGarment ? (STEP_TO_PATH[resumeStep] || '/order/style') : '/catalog';
      syncActiveStepFromRoute(targetStep);
      navigate(targetPath, { replace: true, scroll: false });
      return;
    }
    if (normalizedPath === '/customize') {
      syncActiveStepFromRoute('customize');
      navigate('/order/style', { replace: true, scroll: false });
      return;
    }
    const mappedStep = resolveStepFromPath(normalizedPath);
    if (mappedStep) {
      syncActiveStepFromRoute(mappedStep);
    }
  }, [normalizedPath, navigate, syncActiveStepFromRoute]);

  // Scroll to top on route or step change
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, [currentPath, activeStep]);

  // Dynamic SEO metadata per route
  const getRouteSEO = () => {
    if (normalizedPath === '/admin' || normalizedPath.startsWith('/admin/')) {
      return {
        title: 'Master Atelier Admin Portal | Digital Dorji',
        description: 'Shop Master Order Management, Tailoring Logistics, and Customer Directory.',
      };
    }
    if (normalizedPath === '/staff' || normalizedPath.startsWith('/staff/')) {
      return {
        title: 'Staff & Local Delivery Portal | Digital Dorji',
        description: 'Workshop staff operations, 3km fabric pickups, and local doorstep delivery follow-up.',
      };
    }
    if (normalizedPath === '/track-orders' || normalizedPath === '/track') {
      return {
        title: 'অর্ডার ট্র্যাকিং (Live Order Tracking) | Digital Dorji',
        description: 'আপনার কাস্টম পোশাকের পিকআপ, কাটিং, সেলাই ও ডেলিভারির লাইভ আপডেট জানুন।',
      };
    }
    if (normalizedPath === '/fabric-catalog') {
      return {
        title: 'কাপড়ের ক্যাটালগ (Fabric Swatches) | Digital Dorji',
        description: 'প্রিমিয়াম কটন, লিনেন, রেশম ও জর্জেট ফেব্রিক কালেকশন।',
      };
    }
    if (normalizedPath === '/catalog') {
      return {
        title: 'টেইলরিং ক্যাটালগ (Custom Tailoring Catalog) | Digital Dorji',
        description: 'কাস্টম পাঞ্জাবি, শার্ট, প্যান্ট ও ব্লেজার সেলাই অর্ডার করুন। হোম মাপ ও পিকআপ সুবিধা।',
      };
    }
    if (normalizedPath === '/ready-made') {
      return {
        title: 'রেডিমেড কালেকশন (Ready-Made Products) | Digital Dorji',
        description: 'প্রিমিয়াম রেডি-টু-ওয়্যার পাঞ্জাবি, শার্ট, প্যান্ট ও কোটি কালেকশন। দ্রুত হোম ডেলিভারি।',
      };
    }
    if (/^\/ready-made\/[^/]+$/.test(normalizedPath)) {
      return {
        title: 'রেডিমেড প্রিমিয়াম পোশাক | Digital Dorji',
        description: 'রেডি-টু-ওয়্যার প্রিমিয়াম পোশাকের বিবরণ, সাইজ চার্ট ও কাস্টমাইজেশন পছন্দ।',
      };
    }
    if (normalizedPath === '/accessories') {
      return {
        title: 'অন্যান্য কালেকশন (Others — Wallets, Bags, Belts & More) | Digital Dorji',
        description: 'প্রিমিয়াম লেদার ওয়ালেট, ব্যাগ, বেল্ট, গিফট ও অন্যান্য কালেকশন। দ্রুত হোম ডেলিভারি।',
      };
    }
    if (/^\/accessories\/[^/]+$/.test(normalizedPath)) {
      return {
        title: 'অন্যান্য প্রিমিয়াম পণ্য | Digital Dorji',
        description: 'প্রিমিয়াম লেদার ওয়ালেট, ব্যাগ, বেল্ট, গিফট ও অন্যান্য পণ্যের বিবরণ ও দ্রুত অর্ডার।',
      };
    }
    if (normalizedPath === '/about') {
      return {
        title: 'আমাদের সম্পর্কে (About Us) | Digital Dorji',
        description: 'ডিজিটাল দর্জির কাস্টম টেইলরিং সেবা, ডোরস্টেপ মাপ ও ডেলিভারি সম্পর্কে জানুন।',
      };
    }
    if (normalizedPath === '/contact') {
      return {
        title: 'যোগাযোগ (Contact Us) | Digital Dorji',
        description: 'অর্ডার, মাপ বা ডেলিভারি সংক্রান্ত যেকোনো প্রশ্নে ডিজিটাল দর্জির সাথে যোগাযোগ করুন।',
      };
    }
    if (normalizedPath === '/privacy-policy' || normalizedPath === '/legal/privacy') {
      return {
        title: 'গোপনীয়তা নীতি (Privacy Policy) | Digital Dorji',
        description: 'ডিজিটাল দর্জির গ্রাহক তথ্য ও গোপনীয়তা নীতিমালা।',
      };
    }
    if (normalizedPath === '/terms' || normalizedPath === '/legal/terms') {
      return {
        title: 'শর্তাবলী (Terms of Service) | Digital Dorji',
        description: 'ডিজিটাল দর্জি ব্যবহারের শর্তাবলী।',
      };
    }
    if (normalizedPath === '/refund-policy' || normalizedPath === '/legal/refund') {
      return {
        title: 'রিফান্ড ও অলটারেশন নীতি (Refund Policy) | Digital Dorji',
        description: 'ডিজিটাল দর্জির রিফান্ড, রিটার্ন ও ফ্রি অলটারেশন নীতিমালা।',
      };
    }
    if (normalizedPath === '/shipping-policy' || normalizedPath === '/legal/shipping') {
      return {
        title: 'ডেলিভারি নীতি (Shipping Policy) | Digital Dorji',
        description: 'ডিজিটাল দর্জির ডেলিভারি চার্জ ও সময়সূচী।',
      };
    }
    return {
      title: 'Digital Dorji - Bespoke Tailoring & Doorstep Fabric Service',
      description: 'বাংলাদেশের প্রথম ডিজিটাল দর্জি সেবা। হোম পিকআপ, লাইভ ট্র্যাকিং এবং নিখুঁত ফিটিং গ্যারান্টি।',
    };
  };

  const seo = getRouteSEO();

  // ==========================================
  // 1. PUBLIC AUTH ROUTES (/login, /signup)
  // ==========================================
  if (normalizedPath === '/login') {
    if (!isLoading && user && user.role === 'customer') {
      const target = resolveSafeAuthRedirect(search, previousUrl, '/account');
      return <Navigate to={target} replace />;
    }
    return (
      <Suspense fallback={<StorefrontLoadingFallback />}>
        <SEOHead title="লগইন (Customer Log in) | Digital Dorji" />
        <LoginPage initialTab="signin" />
      </Suspense>
    );
  }

  if (normalizedPath === '/signup') {
    if (!isLoading && user && user.role === 'customer') {
      const target = resolveSafeAuthRedirect(search, previousUrl, '/account');
      return <Navigate to={target} replace />;
    }
    return (
      <Suspense fallback={<StorefrontLoadingFallback />}>
        <SEOHead title="রেজিস্ট্রেশন (Create Customer Account) | Digital Dorji" />
        <SignupPage />
      </Suspense>
    );
  }

  // Dedicated Master Portal entry route: /Autonomous only (do not expose via /admin or /admin/login)
  const lowerPath = normalizedPath.toLowerCase();
  if (lowerPath === '/autonomous') {
    if (!isLoading && user) {
      if (user.role === 'admin') {
        return <Navigate to="/admin/dashboard" replace />;
      }
      if (user.role === 'staff') {
        return <Navigate to="/staff/dashboard" replace />;
      }
    }
    return (
      <Suspense fallback={<div className="min-h-screen bg-[#F4F1EA] flex items-center justify-center"><Loader2 className="w-8 h-8 animate-spin text-[#1E293B]" /></div>}>
        <SEOHead title="Atelier Master Portal | Digital Dorji" />
        <AdminLogin />
      </Suspense>
    );
  }

  // ==========================================
  // 1B. DEDICATED STAFF PORTAL (/staff, /staff/*)
  // Strictly for role === 'staff' ONLY
  // ==========================================
  if (lowerPath === '/staff' || lowerPath === '/staff/' || lowerPath === '/staff/login') {
    if (!isLoading && user) {
      if (user.role === 'staff') {
        return <Navigate to="/staff/dashboard" replace />;
      }
      if (user.role === 'admin') {
        return <Navigate to="/admin/dashboard" replace />;
      }
    }
    return (
      <Suspense fallback={<div className="min-h-screen bg-[#F4F1EA] flex items-center justify-center"><Loader2 className="w-8 h-8 animate-spin text-[#1E293B]" /></div>}>
        <SEOHead title="Staff & Delivery Portal Login | Digital Dorji" />
        <StaffLogin />
      </Suspense>
    );
  }

  if (lowerPath.startsWith('/staff/')) {
    if (isLoading) {
      return (
        <div className="min-h-screen bg-[#F4F1EA] flex flex-col items-center justify-center p-4">
          <Loader2 className="w-8 h-8 animate-spin text-[#1E293B] mb-2" />
          <p className="text-xs text-[#475569] font-medium">Verifying staff credentials...</p>
        </div>
      );
    }

    if (!user) {
      return <Navigate to="/staff" replace />;
    }

    if (user.role === 'admin') {
      return <Navigate to="/admin/dashboard" replace />;
    }

    if (user.role !== 'staff') {
      return <Navigate to="/account" replace />;
    }

    const staffPath = currentPath.split('?')[0];
    const renderStaffPage = () => {
      if (staffPath === '/staff/dashboard') return <StaffDashboard />;
      if (staffPath === '/staff/local-logistics' || staffPath === '/staff/pickups' || staffPath === '/staff/delivery') return <StaffLocalLogistics />;
      if (staffPath === '/staff/orders' || staffPath.startsWith('/staff/orders/')) return <AdminOrders />;
      if (staffPath === '/staff/alterations') return <AdminAlterations />;
      if (staffPath === '/staff/production') return <AdminProduction />;
      if (staffPath === '/staff/products' || staffPath === '/staff/ready-made' || staffPath === '/staff/catalog') return <ProductStudio />;
      if (staffPath === '/staff/customers') return <AdminCustomers />;
      if (staffPath === '/staff/profile') return <StaffProfile />;
      return <Navigate to="/staff/dashboard" replace />;
    };

    return (
      <Suspense fallback={<AdminLoadingFallback />}>
        <SEOHead {...seo} />
        <StaffLayout>{renderStaffPage()}</StaffLayout>
      </Suspense>
    );
  }

  // ==========================================
  // 2. ADMIN ROUTES HANDLER (/admin, /admin/*)
  // Protected with session verification
  // ==========================================
  if (currentPath === '/admin' || currentPath.startsWith('/admin/')) {
    if (isLoading) {
      return (
        <div className="min-h-screen bg-[#F4F1EA] flex flex-col items-center justify-center p-4">
          <Loader2 className="w-8 h-8 animate-spin text-[#1E293B] mb-2" />
          <p className="text-xs text-[#475569] font-medium">অ্যাডমিন সেশন যাচাই করা হচ্ছে...</p>
        </div>
      );
    }

    if (!user) {
      return <Navigate to="/" replace />;
    }

    if (user.role === 'staff') {
      return <Navigate to="/staff/dashboard" replace />;
    }

    if (user.role !== 'admin') {
      return <Navigate to="/" replace />;
    }

    const adminPath = currentPath.split('?')[0];
    const renderAdminPage = () => {
      if (adminPath === '/admin' || adminPath === '/admin/dashboard') return <AdminDashboard />;
      if (adminPath === '/admin/orders' || adminPath.startsWith('/admin/orders/')) return <AdminOrders />;
      if (adminPath === '/admin/alterations') return <AdminAlterations />;
      if (adminPath === '/admin/inquiries') return <AdminInquiries />;
      if (adminPath === '/admin/customers' || adminPath === '/admin/measurements') return <AdminCustomers />;
      if (adminPath === '/admin/production') return <AdminProduction />;
      if (adminPath === '/admin/logistics' || adminPath === '/admin/pickups' || adminPath === '/admin/delivery') return <AdminLogistics />;
      if (adminPath === '/admin/products' || adminPath === '/admin/catalog' || adminPath === '/admin/ready-made') return <ProductStudio />;
      if (adminPath === '/admin/reports' || adminPath === '/admin/payments') return <AdminReports />;
      if (adminPath === '/admin/settings' || adminPath === '/admin/database' || adminPath === '/admin/staff' || adminPath === '/admin/users') return <AdminSettings />;
      return <Navigate to="/admin/dashboard" replace />;
    };

    return (
      <Suspense fallback={<AdminLoadingFallback />}>
        <SEOHead {...seo} />
        <AdminLayout>{renderAdminPage()}</AdminLayout>
      </Suspense>
    );
  }

  // ==========================================
  // 3. PAYMENT GATEWAY SANDBOX (Standalone, no Header/Cart)
  // ==========================================
  if (normalizedPath === '/sandbox/sslcommerz' || normalizedPath === '/payment/sandbox') {
    return (
      <Suspense fallback={<StorefrontLoadingFallback />}>
        <SEOHead title="SSLCommerz Sandbox Gateway | Digital Dorji" />
        <SSLCommerzSandboxGateway />
      </Suspense>
    );
  }

  // ==========================================
  // 4. UNIFIED CUSTOMER ACCOUNT REDIRECTS & GUARDS (/account + legacy)
  // ==========================================
  const cleanCustomerPath = normalizedPath;
  const isCustomerAccountRoute =
    cleanCustomerPath === '/account' ||
    cleanCustomerPath === '/dashboard' ||
    cleanCustomerPath === '/saved-measurements' ||
    cleanCustomerPath === '/customer' ||
    cleanCustomerPath.startsWith('/customer/');

  if (isCustomerAccountRoute) {
    if (isLoading) {
      return (
        <div className="min-h-screen bg-[#FCFBF8] flex flex-col items-center justify-center p-4">
          <Loader2 className="w-8 h-8 animate-spin text-[#2C3A52] mb-2" />
          <p className="text-xs text-[#434C5E] font-medium">Loading your atelier account...</p>
        </div>
      );
    }

    if (!user || user.role !== 'customer') {
      return <Navigate to="/login" replace />;
    }

    if (cleanCustomerPath !== '/account') {
      const tabTarget =
        cleanCustomerPath === '/customer/measurements' || cleanCustomerPath === '/saved-measurements'
          ? 'measurements'
          : cleanCustomerPath === '/customer/profile'
          ? 'profile'
          : 'orders';
      return <Navigate to={`/account?tab=${tabTarget}`} replace />;
    }
  }

  // ==========================================
  // 5. ALL CUSTOMER & PUBLIC STOREFRONT ROUTES (with persistent global Cart & Checkout)
  // ==========================================
  const renderCustomerPage = () => {
    if (isCustomerAccountRoute) {
      return (
        <div className="desktop-storefront-shell min-h-screen bg-cream flex flex-col font-sans text-[#1E2530] selection:bg-[#DCE0E6] selection:text-[#1E2530]">
          <SEOHead title="আমার একাউন্ট (Customer Portal) | Digital Dorji" />
          <Header />
          <main className="flex-1 w-full pb-20 lg:pb-14">
            <Suspense fallback={<StorefrontLoadingFallback />}>
              <AccountPage />
            </Suspense>
          </main>
          <MobileBottomNav />
        </div>
      );
    }

    const orderSuccessMatch = normalizedPath.match(/^\/order\/([^/]+)\/success$/);
    if (orderSuccessMatch) {
      const orderNum = orderSuccessMatch[1] || 'success';
      return (
        <div className="desktop-storefront-shell min-h-screen bg-cream flex flex-col font-sans text-[#1E2530] selection:bg-[#DCE0E6] selection:text-[#1E2530]">
          <SEOHead title={tr(lang, 'seo.orderConfirmed')} />
          <Header />
          <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 lg:px-8 xl:px-10 py-6 lg:py-8 pb-36 lg:pb-14">
            <Suspense fallback={<StorefrontLoadingFallback />}>
              <OrderPaymentSuccess orderNumber={orderNum} />
            </Suspense>
          </main>
          <MobileBottomNav />
        </div>
      );
    }

    const orderFailedMatch = normalizedPath.match(/^\/order\/([^/]+)\/failed$/);
    if (orderFailedMatch) {
      const orderNum = orderFailedMatch[1] || '';
      return (
        <div className="desktop-storefront-shell min-h-screen bg-cream flex flex-col font-sans text-[#1E2530] selection:bg-[#DCE0E6] selection:text-[#1E2530]">
          <SEOHead title={tr(lang, 'seo.paymentFailed')} />
          <Header />
          <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 lg:px-8 xl:px-10 py-6 lg:py-8 pb-36 lg:pb-14">
            <Suspense fallback={<StorefrontLoadingFallback />}>
              <OrderPaymentFailed orderNumber={orderNum} />
            </Suspense>
          </main>
          <MobileBottomNav />
        </div>
      );
    }

    if (
      normalizedPath === '/privacy-policy' ||
      normalizedPath === '/terms' ||
      normalizedPath === '/refund-policy' ||
      normalizedPath === '/shipping-policy' ||
      normalizedPath === '/legal/privacy' ||
      normalizedPath === '/legal/terms' ||
      normalizedPath === '/legal/refund' ||
      normalizedPath === '/legal/shipping' ||
      normalizedPath === '/about' ||
      normalizedPath === '/contact'
    ) {
      return (
        <div className="desktop-storefront-shell min-h-screen bg-cream flex flex-col font-sans text-[#1E2530] selection:bg-[#DCE0E6] selection:text-[#1E2530]">
          <SEOHead {...seo} />
          <Header />
          <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 lg:px-8 xl:px-10 py-6 lg:py-8 pb-36 lg:pb-14">
            <Suspense fallback={<StorefrontLoadingFallback />}>
              {(normalizedPath === '/privacy-policy' || normalizedPath === '/legal/privacy') && <PrivacyPolicy />}
              {(normalizedPath === '/terms' || normalizedPath === '/legal/terms') && <TermsOfService />}
              {(normalizedPath === '/refund-policy' || normalizedPath === '/legal/refund') && <RefundPolicy />}
              {(normalizedPath === '/shipping-policy' || normalizedPath === '/legal/shipping') && <ShippingPolicy />}
              {normalizedPath === '/about' && <AboutPage />}
              {normalizedPath === '/contact' && <ContactPage />}
            </Suspense>
          </main>
          <MobileBottomNav />
        </div>
      );
    }

    if (normalizedPath === '/ready-made') {
      return (
        <div className="desktop-storefront-shell min-h-screen bg-cream flex flex-col font-sans text-[#1E2530] selection:bg-[#DCE0E6] selection:text-[#1E2530]">
          <SEOHead {...seo} />
          <Header />
          <main className="flex-1 w-full pb-36 lg:pb-12">
            <Suspense fallback={<StorefrontLoadingFallback />}>
              <ReadyMadeCatalogPage key="ready_made" department="ready_made" />
            </Suspense>
          </main>
          <MobileBottomNav />
        </div>
      );
    }

    if (/^\/ready-made\/[^/]+$/.test(normalizedPath)) {
      return (
        <div className="desktop-storefront-shell min-h-screen bg-cream flex flex-col font-sans text-[#1E2530] selection:bg-[#DCE0E6] selection:text-[#1E2530]">
          <SEOHead {...seo} />
          <Header />
          <main className="flex-1 w-full pb-28 lg:pb-12">
            <Suspense fallback={<StorefrontLoadingFallback />}>
              <ReadyMadeDetailPage />
            </Suspense>
          </main>
          <MobileBottomNav />
        </div>
      );
    }

    if (normalizedPath === '/accessories') {
      return (
        <div className="desktop-storefront-shell min-h-screen bg-cream flex flex-col font-sans text-[#1E2530] selection:bg-[#DCE0E6] selection:text-[#1E2530]">
          <SEOHead {...seo} />
          <Header />
          <main className="flex-1 w-full pb-36 lg:pb-12">
            <Suspense fallback={<StorefrontLoadingFallback />}>
              <ReadyMadeCatalogPage key="accessories" department="accessories" />
            </Suspense>
          </main>
          <MobileBottomNav />
        </div>
      );
    }

    if (/^\/accessories\/[^/]+$/.test(normalizedPath)) {
      return (
        <div className="desktop-storefront-shell min-h-screen bg-cream flex flex-col font-sans text-[#1E2530] selection:bg-[#DCE0E6] selection:text-[#1E2530]">
          <SEOHead {...seo} />
          <Header />
          <main className="flex-1 w-full pb-28 lg:pb-12">
            <Suspense fallback={<StorefrontLoadingFallback />}>
              <ReadyMadeDetailPage />
            </Suspense>
          </main>
          <MobileBottomNav />
        </div>
      );
    }

    // CATCH-ALL 404 ROUTE: any path not matched above or by known storefront/order steps
    if (!matchedStep && normalizedPath !== '/order') {
      return (
        <div className="desktop-storefront-shell min-h-screen bg-cream flex flex-col font-sans text-[#1E2530] selection:bg-[#DCE0E6] selection:text-[#1E2530]">
          <SEOHead
            title={tr(lang, 'seo.notFoundTitle')}
            description={tr(lang, 'seo.notFoundDesc')}
            noIndex
          />
          <Header />
          <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 lg:px-8 xl:px-10 py-6 lg:py-10 pb-36 lg:pb-14">
            <NotFoundPage />
          </main>
          <MobileBottomNav />
        </div>
      );
    }

    // PUBLIC STOREFRONT & BESPOKE ORDERING FLOW
    const effectiveStep = matchedStep || activeStep;
    const pageSurfaceStyle = resolveSurfaceStyle(
      hpConfig.pageTheme.surfaceBackground,
      hpConfig.pageTheme.pageBgColor
    );
    const pageBodyFont = resolveFontFamilyCss(hpConfig.pageTheme.bodyFont);

    return (
      <div
        style={{
          ...pageSurfaceStyle,
          color: hpConfig.pageTheme.primaryTextColor,
          fontFamily: pageBodyFont,
        }}
        className="desktop-storefront-shell min-h-screen flex flex-col selection:bg-[#DCE0E6] selection:text-[#1E2530]"
      >
        <SEOHead {...seo} />
        <Header />

        <main className={`flex-1 ${hpConfig.pageTheme.containerWidth || 'max-w-7xl'} w-full mx-auto px-3 sm:px-6 lg:px-8 xl:px-10 py-4 sm:py-8 lg:py-8 pb-36 lg:pb-14`}>
          <MobileOrderStepBar />
          <div key={effectiveStep} className="animate-stepFadeIn">
            {effectiveStep === 'home' && <HomePage />}
            {effectiveStep !== 'home' && (
              <Suspense fallback={<StorefrontLoadingFallback />}>
                {effectiveStep === 'catalog' && <GarmentCatalog />}
                {effectiveStep === 'fabric_catalog' && <FabricCatalog />}
                {effectiveStep === 'customize' && <CustomizerForm />}
                {effectiveStep === 'measurements' && <MeasurementForm />}
                {effectiveStep === 'pickup_details' && <FabricPickupForm />}
                {effectiveStep === 'checkout' && <CheckoutReview />}
                {effectiveStep === 'order_success' && <OrderSuccessModal />}
                {effectiveStep === 'track_orders' && <OrderTracker />}
              </Suspense>
            )}
          </div>
        </main>

        {/* Persistent Mobile Bottom Navigation Bar */}
        <MobileBottomNav />

        {/* Storefront Footer — Shown on Homepage ONLY */}
        {effectiveStep === 'home' && hpConfig.footer.visible && <Footer />}
      </div>
    );
  };

  return (
    <>
      {renderCustomerPage()}

      {/* Global Unified Cart Drawer & Checkout Modal across all public & customer pages */}
      {hasLoadedCart && (
        <Suspense fallback={null}>
          <CartDrawer />
        </Suspense>
      )}
      {hasLoadedCheckout && (
        <Suspense fallback={null}>
          <CheckoutModal />
        </Suspense>
      )}
    </>
  );
};

export default function App() {
  const [quotaExceeded, setQuotaExceeded] = useState(false);

  useEffect(() => {
    const handler = () => setQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handler);
    return () => window.removeEventListener('gmp-quota-exceeded', handler);
  }, []);

  return (
    <ErrorBoundary>
      {quotaExceeded && (
        <div
          role="alert"
          className="sticky top-0 z-50 bg-amber-100 border-b border-amber-300 px-4 py-2 text-sm text-amber-900 flex items-center justify-between gap-2"
        >
          <span>{tr(getSavedLanguage(), 'map.searchLimitedNotice')}</span>
        </div>
      )}
      <AuthProvider>
        <RouterProvider>
          <TailorProvider>
            <ReadyMadeCartProvider>
              <NotificationProvider>
                <Toaster richColors position="top-center" duration={3500} />
                <RealtimeToastBanner />
                <AppRouterContent />
              </NotificationProvider>
            </ReadyMadeCartProvider>
          </TailorProvider>
        </RouterProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}

