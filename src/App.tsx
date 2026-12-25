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

// Core UI & Layout Components (Eager for immediate homepage paint)
import { Header } from './components/Header';
import { Footer } from './components/Footer';
import { MobileBottomNav } from './components/MobileBottomNav';
import { MobileOrderStepBar } from './components/MobileOrderStepBar';
import { HomePage } from './components/HomePage';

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
const SavedMeasurementsManager = lazyNamed(() => import('./components/SavedMeasurementsManager'), 'SavedMeasurementsManager');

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
const AdminPickups = lazyNamed(() => import('./components/admin/AdminPickups'), 'AdminPickups');
const AdminProduction = lazyNamed(() => import('./components/admin/AdminProduction'), 'AdminProduction');
const AdminDelivery = lazyNamed(() => import('./components/admin/AdminDelivery'), 'AdminDelivery');
const AdminLogistics = lazyNamed(() => import('./components/admin/AdminLogistics'), 'AdminLogistics');
const AdminAlterations = lazyNamed(() => import('./components/admin/AdminAlterations'), 'AdminAlterations');
const AdminInquiries = lazyNamed(() => import('./components/admin/AdminInquiries'), 'AdminInquiries');
const ProductStudio = lazyNamed(() => import('./components/admin/ProductStudio'), 'ProductStudio');
const AdminStaff = lazyNamed(() => import('./components/admin/AdminStaff'), 'AdminStaff');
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

  // Sync route changes with activeStep for storefront without creating history loops
  useEffect(() => {
    if (currentPath === '/order' || currentPath === '/order/') {
      const { activeGarment: currentGarment, lastWizardStep: resumeStep } = wizardResumeRef.current;
      const targetStep = currentGarment ? resumeStep : 'catalog';
      const targetPath = currentGarment ? (STEP_TO_PATH[resumeStep] || '/order/style') : '/catalog';
      syncActiveStepFromRoute(targetStep);
      navigate(targetPath, { replace: true, scroll: false });
      return;
    }
    if (currentPath === '/customize' || currentPath === '/customize/') {
      syncActiveStepFromRoute('customize');
      navigate('/order/style', { replace: true, scroll: false });
      return;
    }
    const mappedStep = resolveStepFromPath(currentPath);
    if (mappedStep) {
      syncActiveStepFromRoute(mappedStep);
    }
  }, [currentPath, navigate, syncActiveStepFromRoute]);

  // Scroll to top on route or step change
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, [currentPath, activeStep]);

  // Dynamic SEO metadata per route
  const getRouteSEO = () => {
    if (currentPath.startsWith('/admin')) {
      return {
        title: 'Master Atelier Admin Portal | Digital Dorji',
        description: 'Shop Master Order Management, Tailoring Logistics, and Customer Directory.',
      };
    }
    if (currentPath === '/staff' || currentPath.startsWith('/staff/')) {
      return {
        title: 'Staff & Local Delivery Portal | Digital Dorji',
        description: 'Workshop staff operations, 3km fabric pickups, and local doorstep delivery follow-up.',
      };
    }
    if (currentPath === '/track-orders' || activeStep === 'track_orders') {
      return {
        title: 'অর্ডার ট্র্যাকিং (Live Order Tracking) | Digital Dorji',
        description: 'আপনার কাস্টম পোশাকের পিকআপ, কাটিং, সেলাই ও ডেলিভারির লাইভ আপডেট জানুন।',
      };
    }
    if (currentPath === '/fabric-catalog' || activeStep === 'fabric_catalog') {
      return {
        title: 'কাপড়ের ক্যাটালগ (Fabric Swatches) | Digital Dorji',
        description: 'প্রিমিয়াম কটন, লিনেন, রেশম ও জর্জেট ফেব্রিক কালেকশন।',
      };
    }
    if (currentPath === '/ready-made') {
      return {
        title: 'রেডিমেড কালেকশন (Ready-Made Products) | Digital Dorji',
        description: 'প্রিমিয়াম রেডি-টু-ওয়্যার পাঞ্জাবি, শার্ট, প্যান্ট ও কোটি কালেকশন। দ্রুত হোম ডেলিভারি।',
      };
    }
    if (currentPath.startsWith('/ready-made/')) {
      return {
        title: 'রেডিমেড প্রিমিয়াম পোশাক | Digital Dorji',
        description: 'রেডি-টু-ওয়্যার প্রিমিয়াম পোশাকের বিবরণ, সাইজ চার্ট ও কাস্টমাইজেশন পছন্দ।',
      };
    }
    if (currentPath === '/accessories' || currentPath === '/accessories/') {
      return {
        title: 'অন্যান্য কালেকশন (Others — Wallets, Bags, Belts & More) | Digital Dorji',
        description: 'প্রিমিয়াম লেদার ওয়ালেট, ব্যাগ, বেল্ট, গিফট ও অন্যান্য কালেকশন। দ্রুত হোম ডেলিভারি।',
      };
    }
    if (currentPath.startsWith('/accessories/')) {
      return {
        title: 'অন্যান্য প্রিমিয়াম পণ্য | Digital Dorji',
        description: 'প্রিমিয়াম লেদার ওয়ালেট, ব্যাগ, বেল্ট, গিফট ও অন্যান্য পণ্যের বিবরণ ও দ্রুত অর্ডার।',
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
  if (currentPath === '/login') {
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

  if (currentPath === '/signup') {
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
  const lowerPath = currentPath.toLowerCase();
  if (lowerPath === '/autonomous' || lowerPath === '/autonomous/') {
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
  if (currentPath === '/sandbox/sslcommerz' || currentPath === '/payment/sandbox') {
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
  const cleanCustomerPath = currentPath.split('?')[0];
  const isCustomerAccountRoute =
    cleanCustomerPath === '/account' ||
    cleanCustomerPath === '/dashboard' ||
    cleanCustomerPath.startsWith('/customer');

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
        cleanCustomerPath === '/customer/measurements'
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

    if (currentPath.startsWith('/order/') && currentPath.includes('/success')) {
      const pathParts = currentPath.split('/');
      const orderNum = pathParts[2] || 'success';
      return (
        <div className="desktop-storefront-shell min-h-screen bg-cream flex flex-col font-sans text-[#1E2530] selection:bg-[#DCE0E6] selection:text-[#1E2530]">
          <SEOHead title="অর্ডার কনফার্মেশন (Order Confirmed) | Digital Dorji" />
          <Header />
          <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 lg:px-8 xl:px-10 py-6 lg:py-8 pb-28 lg:pb-14">
            <Suspense fallback={<StorefrontLoadingFallback />}>
              <OrderPaymentSuccess orderNumber={orderNum} />
            </Suspense>
          </main>
          <MobileBottomNav />
        </div>
      );
    }

    if (currentPath.startsWith('/order/') && currentPath.includes('/failed')) {
      const pathParts = currentPath.split('/');
      const orderNum = pathParts[2] || '';
      return (
        <div className="desktop-storefront-shell min-h-screen bg-cream flex flex-col font-sans text-[#1E2530] selection:bg-[#DCE0E6] selection:text-[#1E2530]">
          <SEOHead title="পেমেন্ট ব্যর্থ হয়েছে (Payment Failed) | Digital Dorji" />
          <Header />
          <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 lg:px-8 xl:px-10 py-6 lg:py-8 pb-28 lg:pb-14">
            <Suspense fallback={<StorefrontLoadingFallback />}>
              <OrderPaymentFailed orderNumber={orderNum} />
            </Suspense>
          </main>
          <MobileBottomNav />
        </div>
      );
    }

    if (
      currentPath === '/privacy-policy' ||
      currentPath === '/terms' ||
      currentPath === '/refund-policy' ||
      currentPath === '/shipping-policy' ||
      currentPath === '/legal/privacy' ||
      currentPath === '/legal/terms' ||
      currentPath === '/legal/refund' ||
      currentPath === '/legal/shipping' ||
      currentPath === '/about' ||
      currentPath === '/contact'
    ) {
      return (
        <div className="desktop-storefront-shell min-h-screen bg-cream flex flex-col font-sans text-[#1E2530] selection:bg-[#DCE0E6] selection:text-[#1E2530]">
          <SEOHead {...seo} />
          <Header />
          <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 lg:px-8 xl:px-10 py-6 lg:py-8 pb-28 lg:pb-14">
            <Suspense fallback={<StorefrontLoadingFallback />}>
              {(currentPath === '/privacy-policy' || currentPath === '/legal/privacy') && <PrivacyPolicy />}
              {(currentPath === '/terms' || currentPath === '/legal/terms') && <TermsOfService />}
              {(currentPath === '/refund-policy' || currentPath === '/legal/refund') && <RefundPolicy />}
              {(currentPath === '/shipping-policy' || currentPath === '/legal/shipping') && <ShippingPolicy />}
              {currentPath === '/about' && <AboutPage />}
              {currentPath === '/contact' && <ContactPage />}
            </Suspense>
          </main>
          <MobileBottomNav />
        </div>
      );
    }

    if (currentPath === '/ready-made' || currentPath === '/ready-made/') {
      return (
        <div className="desktop-storefront-shell min-h-screen bg-cream flex flex-col font-sans text-[#1E2530] selection:bg-[#DCE0E6] selection:text-[#1E2530]">
          <SEOHead {...seo} />
          <Header />
          <main className="flex-1 w-full">
            <Suspense fallback={<StorefrontLoadingFallback />}>
              <ReadyMadeCatalogPage key="ready_made" department="ready_made" />
            </Suspense>
          </main>
          <MobileBottomNav />
        </div>
      );
    }

    if (currentPath.startsWith('/ready-made/') && currentPath !== '/ready-made/') {
      return (
        <div className="desktop-storefront-shell min-h-screen bg-cream flex flex-col font-sans text-[#1E2530] selection:bg-[#DCE0E6] selection:text-[#1E2530]">
          <SEOHead {...seo} />
          <Header />
          <main className="flex-1 w-full">
            <Suspense fallback={<StorefrontLoadingFallback />}>
              <ReadyMadeDetailPage />
            </Suspense>
          </main>
          <MobileBottomNav />
        </div>
      );
    }

    if (currentPath === '/accessories' || currentPath === '/accessories/') {
      return (
        <div className="desktop-storefront-shell min-h-screen bg-cream flex flex-col font-sans text-[#1E2530] selection:bg-[#DCE0E6] selection:text-[#1E2530]">
          <SEOHead {...seo} />
          <Header />
          <main className="flex-1 w-full">
            <Suspense fallback={<StorefrontLoadingFallback />}>
              <ReadyMadeCatalogPage key="accessories" department="accessories" />
            </Suspense>
          </main>
          <MobileBottomNav />
        </div>
      );
    }

    if (currentPath.startsWith('/accessories/') && currentPath !== '/accessories/') {
      return (
        <div className="desktop-storefront-shell min-h-screen bg-cream flex flex-col font-sans text-[#1E2530] selection:bg-[#DCE0E6] selection:text-[#1E2530]">
          <SEOHead {...seo} />
          <Header />
          <main className="flex-1 w-full">
            <Suspense fallback={<StorefrontLoadingFallback />}>
              <ReadyMadeDetailPage />
            </Suspense>
          </main>
          <MobileBottomNav />
        </div>
      );
    }

    // PUBLIC STOREFRONT & BESPOKE ORDERING FLOW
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

        <main className={`flex-1 ${hpConfig.pageTheme.containerWidth || 'max-w-7xl'} w-full mx-auto px-3 sm:px-6 lg:px-8 xl:px-10 py-4 sm:py-8 lg:py-8 pb-28 lg:pb-14`}>
          <MobileOrderStepBar />
          <div key={activeStep} className="animate-stepFadeIn">
            {activeStep === 'home' && <HomePage />}
            {activeStep !== 'home' && (
              <Suspense fallback={<StorefrontLoadingFallback />}>
                {activeStep === 'catalog' && <GarmentCatalog />}
                {activeStep === 'fabric_catalog' && <FabricCatalog />}
                {activeStep === 'customize' && <CustomizerForm />}
                {activeStep === 'measurements' && <MeasurementForm />}
                {activeStep === 'pickup_details' && <FabricPickupForm />}
                {activeStep === 'checkout' && <CheckoutReview />}
                {activeStep === 'order_success' && <OrderSuccessModal />}
                {activeStep === 'track_orders' && <OrderTracker />}
                {activeStep === 'saved_measurements' && <SavedMeasurementsManager />}
              </Suspense>
            )}
          </div>
        </main>

        {/* Persistent Mobile Bottom Navigation Bar */}
        <MobileBottomNav />

        {/* Storefront Footer — Shown on Homepage ONLY */}
        {activeStep === 'home' && hpConfig.footer.visible && <Footer />}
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
          <span>
            Google Maps demo key quota reached. Switch to your own Google Cloud API key to continue:{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold"
            >
              How to switch keys
            </a>
          </span>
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

