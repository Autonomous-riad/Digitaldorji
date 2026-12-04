import React, { useEffect, useState, Suspense, lazy } from 'react';
import { TailorProvider, useTailor } from './context/TailorContext';
import { mergeHomepageConfig } from './data/defaultHomepageConfig';
import { resolveFontFamilyCss, resolveSurfaceStyle } from './utils/surfaceStyles';
import { AuthProvider, useAuth } from './context/AuthContext';
import { RouterProvider, useRouter, Navigate } from './context/RouterContext';
import { NotificationProvider } from './context/NotificationContext';
import { Toaster } from 'sonner';
import { RealtimeToastBanner } from './components/notifications/RealtimeToastBanner';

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
const GarmentCatalog = lazy(() => import('./components/GarmentCatalog').then(m => ({ default: m.GarmentCatalog })));
const FabricCatalog = lazy(() => import('./components/FabricCatalog').then(m => ({ default: m.FabricCatalog })));
const CustomizerForm = lazy(() => import('./components/CustomizerForm').then(m => ({ default: m.CustomizerForm })));
const MeasurementForm = lazy(() => import('./components/MeasurementForm').then(m => ({ default: m.MeasurementForm })));
const FabricPickupForm = lazy(() => import('./components/FabricPickupForm').then(m => ({ default: m.FabricPickupForm })));
const CheckoutReview = lazy(() => import('./components/CheckoutReview').then(m => ({ default: m.CheckoutReview })));
const OrderSuccessModal = lazy(() => import('./components/OrderSuccessModal').then(m => ({ default: m.OrderSuccessModal })));
const OrderTracker = lazy(() => import('./components/OrderTracker').then(m => ({ default: m.OrderTracker })));
const SavedMeasurementsManager = lazy(() => import('./components/SavedMeasurementsManager').then(m => ({ default: m.SavedMeasurementsManager })));

// Lazy-Loaded Legal & Info Pages
const PrivacyPolicy = lazy(() => import('./components/legal/PrivacyPolicy').then(m => ({ default: m.PrivacyPolicy })));
const TermsOfService = lazy(() => import('./components/legal/TermsOfService').then(m => ({ default: m.TermsOfService })));
const RefundPolicy = lazy(() => import('./components/legal/RefundPolicy').then(m => ({ default: m.RefundPolicy })));
const ShippingPolicy = lazy(() => import('./components/legal/ShippingPolicy').then(m => ({ default: m.ShippingPolicy })));
const AboutPage = lazy(() => import('./components/legal/AboutPage').then(m => ({ default: m.AboutPage })));
const ContactPage = lazy(() => import('./components/legal/ContactPage').then(m => ({ default: m.ContactPage })));

// Lazy-Loaded Customer Portal Components
const CustomerDashboard = lazy(() => import('./components/customer/CustomerDashboard').then(m => ({ default: m.CustomerDashboard })));
const CustomerOrders = lazy(() => import('./components/customer/CustomerOrders').then(m => ({ default: m.CustomerOrders })));
const CustomerMeasurements = lazy(() => import('./components/customer/CustomerMeasurements').then(m => ({ default: m.CustomerMeasurements })));
const CustomerProfile = lazy(() => import('./components/customer/CustomerProfile').then(m => ({ default: m.CustomerProfile })));
const AccountPage = lazy(() => import('./components/customer/AccountPage').then(m => ({ default: m.AccountPage })));

// Ready-Made Commerce (Provider stays eager for cart count; pages & modals lazy-loaded)
import { ReadyMadeCartProvider, useReadyMadeCart } from './context/ReadyMadeCartContext';
const CartDrawer = lazy(() => import('./components/readymade/CartDrawer').then(m => ({ default: m.CartDrawer })));
const CheckoutModal = lazy(() => import('./components/readymade/CheckoutModal').then(m => ({ default: m.CheckoutModal })));
const ReadyMadeCatalogPage = lazy(() => import('./pages/ReadyMadeCatalogPage').then(m => ({ default: m.ReadyMadeCatalogPage })));
const ReadyMadeDetailPage = lazy(() => import('./pages/ReadyMadeDetailPage').then(m => ({ default: m.ReadyMadeDetailPage })));

// Lazy-Loaded Dedicated Auth Pages
const LoginPage = lazy(() => import('./components/auth/LoginPage').then(m => ({ default: m.LoginPage })));
const SignupPage = lazy(() => import('./components/auth/SignupPage').then(m => ({ default: m.SignupPage })));

// Lazy-Loaded Payment Gateway & Order Confirmation Pages
const OrderPaymentSuccess = lazy(() => import('./components/payment/OrderPaymentSuccess').then(m => ({ default: m.OrderPaymentSuccess })));
const OrderPaymentFailed = lazy(() => import('./components/payment/OrderPaymentFailed').then(m => ({ default: m.OrderPaymentFailed })));
const SSLCommerzSandboxGateway = lazy(() => import('./components/payment/SSLCommerzSandboxGateway').then(m => ({ default: m.SSLCommerzSandboxGateway })));

// Lazy Loaded Admin Components for Performance & Code Splitting
const AdminLogin = lazy(() => import('./components/admin/AdminLogin').then(m => ({ default: m.AdminLogin })));
const AdminLayout = lazy(() => import('./components/admin/AdminLayout').then(m => ({ default: m.AdminLayout })));
const AdminDashboard = lazy(() => import('./components/admin/AdminDashboard').then(m => ({ default: m.AdminDashboard })));
const AdminOrders = lazy(() => import('./components/admin/AdminOrders').then(m => ({ default: m.AdminOrders })));
const AdminCustomers = lazy(() => import('./components/admin/AdminCustomers').then(m => ({ default: m.AdminCustomers })));
const AdminPickups = lazy(() => import('./components/admin/AdminPickups').then(m => ({ default: m.AdminPickups })));
const AdminProduction = lazy(() => import('./components/admin/AdminProduction').then(m => ({ default: m.AdminProduction })));
const AdminDelivery = lazy(() => import('./components/admin/AdminDelivery').then(m => ({ default: m.AdminDelivery })));
const AdminLogistics = lazy(() => import('./components/admin/AdminLogistics').then(m => ({ default: m.AdminLogistics })));
const ProductStudio = lazy(() => import('./components/admin/ProductStudio').then(m => ({ default: m.ProductStudio })));
const AdminStaff = lazy(() => import('./components/admin/AdminStaff').then(m => ({ default: m.AdminStaff })));
const AdminSettings = lazy(() => import('./components/admin/AdminSettings').then(m => ({ default: m.AdminSettings })));
const AdminReports = lazy(() => import('./components/admin/AdminReports').then(m => ({ default: m.AdminReports })));

// Lazy Loaded Dedicated Staff Portal Components (/staff)
const StaffLogin = lazy(() => import('./components/staff/StaffLogin').then(m => ({ default: m.StaffLogin })));
const StaffLayout = lazy(() => import('./components/staff/StaffLayout').then(m => ({ default: m.StaffLayout })));
const StaffDashboard = lazy(() => import('./components/staff/StaffDashboard').then(m => ({ default: m.StaffDashboard })));
const StaffLocalLogistics = lazy(() => import('./components/staff/StaffLocalLogistics').then(m => ({ default: m.StaffLocalLogistics })));
const StaffProfile = lazy(() => import('./components/staff/StaffProfile').then(m => ({ default: m.StaffProfile })));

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
  const { currentPath } = useRouter();
  const { user, isLoading } = useAuth();
  const { activeStep, setActiveStep, shopSettings } = useTailor();
  const { isCartOpen, cartCount, isCheckoutOpen } = useReadyMadeCart();
  const [hasLoadedCart, setHasLoadedCart] = useState(() => isCartOpen || cartCount > 0);
  const [hasLoadedCheckout, setHasLoadedCheckout] = useState(() => isCheckoutOpen);

  useEffect(() => {
    if ((isCartOpen || cartCount > 0) && !hasLoadedCart) setHasLoadedCart(true);
  }, [isCartOpen, cartCount, hasLoadedCart]);

  useEffect(() => {
    if (isCheckoutOpen && !hasLoadedCheckout) setHasLoadedCheckout(true);
  }, [isCheckoutOpen, hasLoadedCheckout]);

  const hpConfig = mergeHomepageConfig(shopSettings?.homepageCustomization);

  // Sync route changes with activeStep for storefront
  useEffect(() => {
    if (currentPath === '/' || currentPath === '/home') {
      setActiveStep('home');
    } else if (currentPath === '/catalog') {
      setActiveStep('catalog');
    } else if (currentPath === '/fabric-catalog') {
      setActiveStep('fabric_catalog');
    } else if (currentPath === '/customize') {
      setActiveStep('customize');
    } else if (currentPath === '/track-orders' || currentPath === '/track') {
      setActiveStep('track_orders');
    }
  }, [currentPath, setActiveStep]);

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
      return <Navigate to="/account" replace />;
    }
    return (
      <Suspense fallback={<StorefrontLoadingFallback />}>
        <SEOHead title="লগইন (Customer Login) | Digital Dorji" />
        <LoginPage initialTab="signin" />
      </Suspense>
    );
  }

  if (currentPath === '/signup') {
    if (!isLoading && user && user.role === 'customer') {
      return <Navigate to="/account" replace />;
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
      <Suspense fallback={<div className="min-h-screen flex items-center justify-center"><Loader2 className="w-8 h-8 animate-spin text-orange-600" /></div>}>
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
      <Suspense fallback={<div className="min-h-screen flex items-center justify-center"><Loader2 className="w-8 h-8 animate-spin text-[#115E59]" /></div>}>
        <SEOHead title="Staff & Delivery Portal Login | Digital Dorji" />
        <StaffLogin />
      </Suspense>
    );
  }

  if (lowerPath.startsWith('/staff/')) {
    if (isLoading) {
      return (
        <div className="min-h-screen bg-[#F4F6F5] flex flex-col items-center justify-center p-4">
          <Loader2 className="w-8 h-8 animate-spin text-[#115E59] mb-2" />
          <p className="text-xs text-slate-600 font-medium">Verifying staff credentials...</p>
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
      if (staffPath === '/staff/local-logistics') return <StaffLocalLogistics />;
      if (staffPath === '/staff/pickups') return <AdminPickups />;
      if (staffPath === '/staff/delivery') return <AdminDelivery />;
      if (staffPath === '/staff/orders' || staffPath.startsWith('/staff/orders/')) return <AdminOrders />;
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
        <div className="min-h-screen bg-cream-100 flex flex-col items-center justify-center p-4">
          <Loader2 className="w-8 h-8 animate-spin text-orange-600 mb-2" />
          <p className="text-xs text-purple-950/70 font-medium">Verifying administrator credentials...</p>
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
      if (adminPath === '/admin/customers' || adminPath === '/admin/measurements') return <AdminCustomers />;
      if (adminPath === '/admin/production') return <AdminProduction />;
      if (adminPath === '/admin/logistics' || adminPath === '/admin/pickups' || adminPath === '/admin/delivery') return <AdminLogistics />;
      if (adminPath === '/admin/products' || adminPath === '/admin/catalog' || adminPath === '/admin/ready-made') return <ProductStudio />;
      if (adminPath === '/admin/staff' || adminPath === '/admin/users') return <AdminStaff />;
      if (adminPath === '/admin/reports' || adminPath === '/admin/payments') return <AdminReports />;
      if (adminPath === '/admin/settings' || adminPath === '/admin/database') return <AdminSettings />;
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
  // 3. CUSTOMER ACCOUNT & DASHBOARD (/account, /dashboard, /customer/*)
  // ==========================================
  if (currentPath === '/account' || currentPath === '/dashboard' || currentPath.startsWith('/customer')) {
    if (isLoading) {
      return (
        <div className="min-h-screen bg-cream-100 flex flex-col items-center justify-center p-4">
          <Loader2 className="w-8 h-8 animate-spin text-orange-600 mb-2" />
          <p className="text-xs text-purple-950/70 font-medium">Loading your atelier account...</p>
        </div>
      );
    }

    if (!user || user.role !== 'customer') {
      return <Navigate to="/login" replace />;
    }

    return (
      <div className="min-h-screen bg-cream flex flex-col font-sans text-[#1E2530] selection:bg-[#DCE0E6] selection:text-[#1E2530]">
        <SEOHead title="আমার একাউন্ট (Customer Portal) | Digital Dorji" />
        <Header />
        <main className="flex-1 w-full pb-20 md:pb-12">
          <Suspense fallback={<StorefrontLoadingFallback />}>
            {currentPath === '/account' && <AccountPage />}
            {(currentPath === '/dashboard' || currentPath === '/customer/dashboard') && <CustomerDashboard />}
            {currentPath === '/customer/orders' && <CustomerOrders />}
            {currentPath === '/customer/measurements' && <CustomerMeasurements />}
            {currentPath === '/customer/profile' && <CustomerProfile />}
          </Suspense>
        </main>
        <MobileBottomNav />
      </div>
    );
  }

  // ==========================================
  // 4. PAYMENT GATEWAY SANDBOX & ORDER CONFIRMATION
  // ==========================================
  if (currentPath === '/sandbox/sslcommerz' || currentPath === '/payment/sandbox') {
    return (
      <Suspense fallback={<StorefrontLoadingFallback />}>
        <SEOHead title="SSLCommerz Sandbox Gateway | Digital Dorji" />
        <SSLCommerzSandboxGateway />
      </Suspense>
    );
  }

  if (currentPath.startsWith('/order/') && currentPath.includes('/success')) {
    const pathParts = currentPath.split('/');
    const orderNum = pathParts[2] || 'success';
    return (
      <div className="min-h-screen bg-cream flex flex-col font-sans text-[#1E2530] selection:bg-[#DCE0E6] selection:text-[#1E2530]">
        <SEOHead title="অর্ডার কনফার্মেশন (Order Confirmed) | Digital Dorji" />
        <Header />
        <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 lg:px-8 py-6 pb-28 md:pb-12">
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
      <div className="min-h-screen bg-cream flex flex-col font-sans text-[#1E2530] selection:bg-[#DCE0E6] selection:text-[#1E2530]">
        <SEOHead title="পেমেন্ট ব্যর্থ হয়েছে (Payment Failed) | Digital Dorji" />
        <Header />
        <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 lg:px-8 py-6 pb-28 md:pb-12">
          <Suspense fallback={<StorefrontLoadingFallback />}>
            <OrderPaymentFailed orderNumber={orderNum} />
          </Suspense>
        </main>
        <MobileBottomNav />
      </div>
    );
  }

  // ==========================================
  // 5. LEGAL & INFORMATIONAL PAGES
  // ==========================================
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
      <div className="min-h-screen bg-cream flex flex-col font-sans text-[#1E2530] selection:bg-[#DCE0E6] selection:text-[#1E2530]">
        <SEOHead {...seo} />
        <Header />
        <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 lg:px-8 py-6 pb-28 md:pb-12">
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

  // ==========================================
  // 6. READY-MADE PRODUCTS COMMERCE (/ready-made, /ready-made/:slug)
  // ==========================================
  if (currentPath === '/ready-made' || currentPath === '/ready-made/') {
    return (
      <div className="min-h-screen bg-cream flex flex-col font-sans text-[#1E2530] selection:bg-[#DCE0E6] selection:text-[#1E2530]">
        <SEOHead {...seo} />
        <Header />
        <main className="flex-1 w-full">
          <Suspense fallback={<StorefrontLoadingFallback />}>
            <ReadyMadeCatalogPage />
          </Suspense>
        </main>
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
        <MobileBottomNav />
      </div>
    );
  }

  if (currentPath.startsWith('/ready-made/') && currentPath !== '/ready-made/') {
    return (
      <div className="min-h-screen bg-cream flex flex-col font-sans text-[#1E2530] selection:bg-[#DCE0E6] selection:text-[#1E2530]">
        <SEOHead {...seo} />
        <Header />
        <main className="flex-1 w-full">
          <Suspense fallback={<StorefrontLoadingFallback />}>
            <ReadyMadeDetailPage />
          </Suspense>
        </main>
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
        <MobileBottomNav />
      </div>
    );
  }

  // ==========================================
  // 6. PUBLIC STOREFRONT & BESPOKE ORDERING FLOW
  // ==========================================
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
      className="min-h-screen flex flex-col selection:bg-[#DCE0E6] selection:text-[#1E2530]"
    >
      <SEOHead {...seo} />
      <Header />

      <main className={`flex-1 ${hpConfig.pageTheme.containerWidth || 'max-w-7xl'} w-full mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-8 pb-28 md:pb-12`}>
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

      {/* Global Ready-Made Cart Drawer and Checkout Modal (loaded on demand) */}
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

      {/* Persistent Mobile Bottom Navigation Bar */}
      <MobileBottomNav />

      {/* Storefront Footer — Shown on Homepage ONLY */}
      {activeStep === 'home' && hpConfig.footer.visible && <Footer />}
    </div>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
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

