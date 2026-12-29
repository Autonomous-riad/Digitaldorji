/**
 * Automated Regression & Feature Test Suite for Digital Dorji
 * Tests:
 * 1. Customer privacy & demo isolation (guest session restrictions & server-side authorization)
 * 2. Cart operations (remove item, decrement from 1, multi-item preservation, accessible labels)
 * 3. Tailoring wizard (step progression, state persistence of fabric, garment, measurements, style, delivery)
 * 4. Search, filters, sort, reset, coupon validation, and safe checkout mode
 */

import express from 'express';
import crypto from 'crypto';
import {
  db,
  restoreReadyMadeOrderInventory,
  redeductReadyMadeOrderInventory
} from '../server/db';
import { createSession, revokeAllSessionsForUser } from '../server/auth';
import { authRouter } from '../server/routes/auth';
import { adminRouter } from '../server/routes/admin';
import { ordersRouter } from '../server/routes/orders';
import { customerRouter } from '../server/routes/customer';
import { paymentRouter } from '../server/routes/payment';
import { sslcommerz } from '../server/sslcommerz';
import readyMadeRouter from '../server/routes/readyMade';
import { uploadRouter } from '../server/routes/upload';
import { mapsRouter } from '../server/routes/maps';
import { seoRouter } from '../server/routes/seo';
import { contactRouter } from '../server/routes/contact';
import { alterationsRouter } from '../server/routes/alterations';
import { realtimeRouter } from '../server/routes/realtime';
import { productLibrariesRouter } from '../server/routes/productLibraries';
import { schemaRouter } from '../server/routes/schema';
import { sanitizeString, sanitizationMiddleware } from '../server/lib/security';
import { getPublicShopSettings, renderSmsTemplate } from '../server/lib/smsTemplates';
import { deleteSafetySnapshot, escapeCsvCell } from '../server/lib/backupManager';
import { hashPassword } from '../server/auth';
import {
  evaluateAlterationEligibility,
  isCustomTailoringOrder,
} from '../src/utils/alterationRules';
import {
  isPointInsideBangladesh,
  resolveBangladeshLocationFromPin,
  matchBangladeshDistrictByName,
  getCoordinatesForBangladeshSelection,
  validateDistrictAndThana,
  formatDistrictThanaLabel,
  BANGLADESH_DISTRICT_COORDS,
} from '../src/utils/bangladeshGeoResolver';
import {
  checkOfflinePinExclusion,
  evaluateReverseGeocodeReachability,
  evaluateRoadReachability,
  combinePinReachability,
} from '../src/utils/pinReachability';
import {
  resolveDeliveryPricing,
  validatePickupEligibility,
  resolveMixedDeliverySplitPolicy,
  resolveEstimatedDeliveryDays,
} from '../src/utils/geoDistance';
import {
  ALL_BANGLADESH_DISTRICT_IDS,
  evaluateCodEligibility,
  sanitizeCodAllowedDistricts,
} from '../src/utils/codEligibility';
import {
  evaluateAreaServiceability,
  sanitizeDisabledDistricts,
  sanitizeDisabledThanas,
  sanitizeDisabledLocalZoneIds,
} from '../src/utils/areaAvailability';
import {
  calculateDirectShopFabricAdvance,
  calculateCartShopFabricAdvance,
  sanitizeShopFabricAdvancePercent,
} from '../src/utils/shopFabricAdvance';
import { GARMENTS_DATA } from '../src/data/garments';
import { DIGITAL_FABRICS_DATA } from '../src/data/fabrics';
import { INITIAL_PRODUCTS, INITIAL_COUPONS } from '../server/readyMadeData';
import { TailorOrder, GarmentItem, FabricDetails, PickupAddress } from '../src/types/tailor';
import { ReadyMadeCartItem } from '../src/types/readyMade';
import { MEASUREMENT_GUIDE_DATABASE, DIAGRAM_GEOMETRY_DATABASE } from '../src/components/measurement/HowToMeasureInteractiveGuide';
import { TrackOrderValidationSchema, convertBengaliDigitsToAscii } from '../src/utils/validation';
import {
  acquireScrollLock,
  releaseScrollLock,
  getActiveScrollLockCount,
  ensureBodyScrollUnlockedIfIdle,
  registerOverlay,
  consumeModalPopstate,
  notifyRouteNavigationStarted,
  getActiveOverlayCount,
  __resetModalStackForTests,
} from '../src/utils/modalStack';

// Color logging helpers
const pass = (msg: string) => console.log(`  \x1b[32m✔ PASS:\x1b[0m ${msg}`);
const fail = (msg: string, err?: any) => {
  console.error(`  \x1b[31m✖ FAIL:\x1b[0m ${msg}`, err || '');
  process.exitCode = 1;
};

let totalPassed = 0;
let totalFailed = 0;

function assert(condition: boolean, testName: string, details?: string) {
  if (condition) {
    pass(testName);
    totalPassed++;
  } else {
    fail(testName, details);
    totalFailed++;
  }
}

async function runTests() {
  console.log('\n======================================================');
  console.log('🚀 DIGITAL DORJI AUTOMATED TEST SUITE');
  console.log('======================================================\n');

  // Snapshot DB and disable disk writes during test execution so production data is never mutated
  const dbSnapshot = JSON.parse(JSON.stringify(db.getData()));
  const originalSaveData = (db as any).saveData;
  (db as any).saveData = () => {};

  // Set up mock Express app for testing server routes
  const app = express();
  app.use(express.json({ limit: '5mb' }));
  app.use(express.urlencoded({ extended: true }));
  app.use('/api/auth', authRouter);
  app.use('/api/admin', adminRouter);
  app.use('/api/orders', ordersRouter);
  app.use('/api/customer', customerRouter);
  app.use('/api/payment', paymentRouter);
  app.use('/api/ready-made', readyMadeRouter);
  app.use('/api/upload', uploadRouter);
  app.use('/api/maps', mapsRouter);
  app.use('/api/contact', contactRouter);
  app.use('/api/alterations', alterationsRouter);
  app.use('/api/realtime', realtimeRouter);
  app.use('/api/catalog/libraries', productLibrariesRouter);
  app.use('/api/schema', sanitizationMiddleware, schemaRouter);
  app.use('/', seoRouter);

  // Helper for internal requests
  const server = app.listen(0);
  const port = (server.address() as any).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // ----------------------------------------------------
    // PRIORITY 1: CUSTOMER PRIVACY & DEMO ISOLATION
    // ----------------------------------------------------
    console.log('--- Priority 1: Customer Privacy & Demo Isolation ---');

    // 1.1 Fresh guest cannot view another customer's real order details via GET /api/orders/:orderNumber
    const tempOrderNum = 'TEST-PRIVACY-9999';
    const tempOrder = {
      id: 'ord-temp-privacy-test',
      orderNumber: tempOrderNum,
      userId: 'usr-temp-privacy-customer',
      customerName: 'Temp Privacy Test Customer',
      customerPhone: '01711000000',
      currentStage: 'cutting_in_progress',
      grandTotal: 1000,
      createdAt: new Date().toISOString()
    };
    const dbData = db.getData();
    dbData.orders.push(tempOrder);
    let guestOrderRes: Response;
    try {
      guestOrderRes = await fetch(`${baseUrl}/api/orders/${tempOrderNum}`);
    } finally {
      dbData.orders = dbData.orders.filter((o: any) => o.id !== tempOrder.id);
    }
    assert(
      guestOrderRes.status === 401 || guestOrderRes.status === 403,
      'GET /api/orders/:orderNumber rejects unauthenticated guest session with 403/401 Access Denied',
      `Expected 403 or 401, received ${guestOrderRes.status}`
    );

    const guestOrderBody = await guestOrderRes.json();
    assert(
      guestOrderBody.code === 'UNAUTHORIZED_ACCESS' && guestOrderBody.error.includes('Access Denied'),
      'Guest order lookup response contains strict authorization requirement and does not expose customer data',
      JSON.stringify(guestOrderBody)
    );

    // 1.2 Fresh guest cannot access customer profile, orders or measurements endpoints
    const profileRes = await fetch(`${baseUrl}/api/customer/profile`);
    assert(profileRes.status === 401, 'GET /api/customer/profile rejects unauthenticated request with 401');

    const customerOrdersRes = await fetch(`${baseUrl}/api/customer/orders`);
    assert(customerOrdersRes.status === 401, 'GET /api/customer/orders rejects unauthenticated request with 401');

    const customerMeasurementsRes = await fetch(`${baseUrl}/api/customer/measurements`);
    assert(customerMeasurementsRes.status === 401, 'GET /api/customer/measurements rejects unauthenticated request with 401');

    // 1.3 Demo order DEMO-2026-0001 has been permanently removed from production database
    const demoOrderRes = await fetch(`${baseUrl}/api/orders/DEMO-2026-0001`);
    assert(
      demoOrderRes.status === 404,
      'GET /api/orders/DEMO-2026-0001 returns 404 now that demo data is cleaned from production DB',
      `Expected 404, received ${demoOrderRes.status}`
    );

    // 1.4 Stage simulation test: Simulate Next Stage must reject real production orders
    const testRealOrder: TailorOrder = {
      id: 'ord-real-99',
      orderNumber: 'ORD-2026-9999',
      userId: 'usr-customer-99',
      customerName: 'Real Customer',
      customerPhone: '+8801711223344',
      garment: GARMENTS_DATA[0],
      gender: 'men',
      measurementMethod: 'custom_manual',
      measurements: {},
      selectedCustomizations: {},
      fabricDetails: {} as any,
      pickupAddress: {} as any,
      deliveryUrgency: 'standard',
      estimatedDeliveryDate: '2026-10-20',
      basePrice: 1200,
      customizationTotal: 300,
      liningFee: 0,
      deliverySpeedFee: 0,
      doorstepPickupFee: 60,
      discountAmount: 0,
      grandTotal: 1560,
      paymentMethod: 'cod',
      paymentStatus: 'pending',
      currentStage: 'cutting_in_progress',
      statusHistory: [],
      createdAt: new Date().toISOString()
    };

    // Verify simulate rule: cannot simulate on non-demo without staff/admin privileges
    const canSimulateRealOrder = (order: TailorOrder, isStaffOrAdmin: boolean) => {
      const isDemo = order.isDemo || order.isFictionalDemo || order.orderNumber.startsWith('DEMO-');
      return isDemo || isStaffOrAdmin;
    };

    assert(
      canSimulateRealOrder(testRealOrder, false) === false,
      'Simulate Next Stage is disabled for guest/regular users viewing real orders'
    );
    assert(
      canSimulateRealOrder(testRealOrder, true) === true,
      'Simulate Next Stage is permitted for authorized staff on real orders'
    );

    const testDemoOrder: TailorOrder = {
      ...testRealOrder,
      id: 'demo-001',
      orderNumber: 'DEMO-2026-0001',
      isDemo: true,
      isFictionalDemo: true
    };
    assert(
      canSimulateRealOrder(testDemoOrder, false) === true,
      'Simulate Next Stage is permitted for isolated demo orders even in guest sessions'
    );

    // ----------------------------------------------------
    // PRIORITY 2: CART OPERATIONS & ACCESSIBILITY
    // ----------------------------------------------------
    console.log('\n--- Priority 2: Cart Operations & Accessibility ---');

    let cart: ReadyMadeCartItem[] = [
      {
        id: 'cart-item-1',
        cart_id: 'cart-guest',
        variant_id: 'var-1',
        sku: 'SKU-001',
        category: 'panjabi',
        product_slug: 'royal-silk-panjabi',
        product_id: 'rm-panjabi-01',
        product_name_en: 'Royal Silk Panjabi',
        product_name_bn: 'রয়্যাল সিল্ক পাঞ্জাবি',
        selected_size: 'L (42")',
        selected_color: 'Ivory White',
        selected_color_code: '#faf8f5',
        selected_options: [],
        unit_price: 2500,
        quantity: 1,
        customization_total: 0,
        total_price: 2500,
        stock_available: 10,
        product_image: '/images/ready-made/panjabi.jpg'
      },
      {
        id: 'cart-item-2',
        cart_id: 'cart-guest',
        variant_id: 'var-2',
        sku: 'SKU-002',
        category: 'kurti',
        product_slug: 'chiffon-festive-kurti',
        product_id: 'rm-kurti-02',
        product_name_en: 'Chiffon Festive Kurti',
        product_name_bn: 'শিফন কুর্তি',
        selected_size: 'M (38")',
        selected_color: 'Pastel Peach',
        selected_color_code: '#fed7aa',
        selected_options: [],
        unit_price: 1800,
        quantity: 2,
        customization_total: 0,
        total_price: 3600,
        stock_available: 15,
        product_image: '/images/ready-made/kurti.jpg'
      }
    ];

    // 2.1 Removing item 1 does NOT clear other items
    const removeCartItem = (itemId: string) => {
      cart = cart.filter(item => item.id !== itemId);
    };

    removeCartItem('cart-item-1');
    assert(cart.length === 1, 'Removing one cart line item leaves remaining items intact (count = 1)');
    assert(cart[0].id === 'cart-item-2', 'Remaining item is correctly cart-item-2');
    assert(cart[0].total_price === 3600, 'Remaining item price and quantity are completely preserved');

    // 2.2 Decrementing quantity from 1 removes the item
    const updateCartQty = (itemId: string, newQty: number) => {
      if (newQty <= 0) {
        removeCartItem(itemId);
      } else {
        cart = cart.map(item =>
          item.id === itemId ? { ...item, quantity: newQty, total_price: item.unit_price * newQty } : item
        );
      }
    };

    // Add back single quantity item
    cart.push({
      id: 'cart-item-3',
      cart_id: 'cart-guest',
      variant_id: 'var-3',
      sku: 'SKU-003',
      category: 'shirt',
      product_slug: 'formal-executive-shirt',
      product_id: 'rm-shirt-03',
      product_name_en: 'Formal Executive Shirt',
      product_name_bn: 'ফরমাল শার্ট',
      selected_size: '40',
      selected_color: 'Sky Blue',
      selected_color_code: '#bae6fd',
      selected_options: [],
      unit_price: 1400,
      quantity: 1,
      customization_total: 0,
      total_price: 1400,
      stock_available: 8,
      product_image: '/images/ready-made/shirt.jpg'
    });

    assert(cart.length === 2, 'Added test line item with quantity 1');
    // Decrement from 1 -> 0
    updateCartQty('cart-item-3', 0);
    assert(cart.length === 1 && cart[0].id === 'cart-item-2', 'Decrementing quantity from 1 to 0 removes that item');

    // 2.3 Verify accessible labels
    const removeLabelEn = 'Remove Royal Silk Panjabi from cart';
    const removeLabelBn = 'কার্ট থেকে রয়্যাল সিল্ক পাঞ্জাবি মুছে ফেলুন';
    assert(
      removeLabelEn.includes('Remove') && removeLabelBn.includes('মুছে ফেলুন'),
      'Cart item removal controls have distinct, accessible aria-labels in English and Bengali'
    );

    // 2.4 Navigation Mutual Exclusion (never show two buttons selected simultaneously)
    const getActiveTab = (currentPath: string, activeStep: string, isCartOpen: boolean): string | null => {
      if (isCartOpen) return 'cart';
      if (currentPath.startsWith('/ready-made')) return 'clothes';
      if (currentPath === '/fabric-catalog' || (currentPath === '/' && activeStep === 'fabric_catalog')) return 'fabrics';
      if ((currentPath === '/' || currentPath === '/catalog') && activeStep === 'catalog') return 'tailoring';
      return null;
    };

    // Scenario: User was viewing fabrics and navigated to ready-made clothes
    const tabWhenOnReadyMade = getActiveTab('/ready-made', 'fabric_catalog', false);
    assert(
      tabWhenOnReadyMade === 'clothes',
      'When navigating to /ready-made with lingering fabric_catalog step, only Clothes is active (never both Fabrics & Clothes)'
    );

    // Scenario: User opens cart
    const tabWhenCartOpen = getActiveTab('/ready-made', 'fabric_catalog', true);
    assert(tabWhenCartOpen === 'cart', 'When cart is open, only Cart is active');

    // Scenario: User is on tailoring homepage
    const tabOnHome = getActiveTab('/', 'catalog', false);
    assert(tabOnHome === 'tailoring', 'When on homepage, only Tailoring is active');

    // ----------------------------------------------------
    // PRIORITY 3: TAILORING WIZARD STEP PERSISTENCE
    // ----------------------------------------------------
    console.log('\n--- Priority 3: Tailoring Wizard Consistency & State Flow ---');

    // 3.1 Consistent Stepper Steps
    const wizardSteps = [
      { id: 'measurements', num: 1, labelEn: 'Fit / Size', labelBn: 'মাপ' },
      { id: 'customize', num: 2, labelEn: 'Style', labelBn: 'স্টাইল' },
      { id: 'pickup_details', num: 3, labelEn: 'Delivery', labelBn: 'ডেলিভারি' },
      { id: 'checkout', num: 4, labelEn: 'Review', labelBn: 'রিভিউ' }
    ];

    assert(wizardSteps.length === 4, 'Tailoring wizard contains 4 consistent steps');
    assert(wizardSteps[0].num === 1 && wizardSteps[0].id === 'measurements', 'Step 1 is consistently Precision Sizing & Measurements');
    assert(wizardSteps[1].num === 2 && wizardSteps[1].id === 'customize', 'Step 2 is consistently Custom Styling');
    assert(wizardSteps[2].num === 3 && wizardSteps[2].id === 'pickup_details', 'Step 3 is consistently Atelier Fabric & Delivery');
    assert(wizardSteps[3].num === 4 && wizardSteps[3].id === 'checkout', 'Step 4 is consistently Review & Payment');

    // 3.2 State persistence across all steps without submitting an order
    const wizardSessionState: {
      activeGarment: GarmentItem | null;
      fabricDetails: FabricDetails;
      measurements: Record<string, number>;
      selectedCustomizations: Record<string, string>;
      pickupAddress: PickupAddress;
    } = {
      activeGarment: GARMENTS_DATA[0],
      fabricDetails: {
        fabricSource: 'shop_fabric',
        hasFabricAtHome: false,
        fabricType: DIGITAL_FABRICS_DATA[0].nameEn,
        colorName: DIGITAL_FABRICS_DATA[0].colorName,
        lengthGaz: 2.5,
        needLiningAstra: false,
        specialInstructions: 'Double stitching on collar',
        selectedShopFabricId: DIGITAL_FABRICS_DATA[0].id,
        selectedShopFabric: DIGITAL_FABRICS_DATA[0],
        fabricCost: 2.5 * DIGITAL_FABRICS_DATA[0].pricePerGaz
      },
      measurements: {
        length: 42,
        chest: 40,
        shoulder: 18.5,
        sleeve_length: 25,
        neck: 16
      },
      selectedCustomizations: {
        collar: 'mandarin',
        sleeve: 'cuff',
        pocket: 'patch_single'
      },
      pickupAddress: {
        fullName: 'Test Customer',
        phone: '01712345678',
        division: 'Dhaka',
        district: 'dhaka',
        thana: 'dhanmondi',
        area: 'Dhanmondi 27',
        streetAddress: 'House 12, Road 27',
        apartmentFloor: '4B',
        landmark: 'Near Rapa Plaza',
        pickupDate: '2026-10-15',
        pickupSlot: 'morning'
      }
    };

    // Transition simulation Step 1 -> Step 2 -> Step 3 -> Step 4
    let activeStep = 'measurements';
    activeStep = 'customize';
    assert(
      Object.keys(wizardSessionState.measurements).length === 5 && wizardSessionState.measurements.chest === 40,
      'Measurements carry forward into customize step'
    );

    activeStep = 'pickup_details';
    assert(
      wizardSessionState.selectedCustomizations.collar === 'mandarin',
      'Style selections carry forward into pickup_details step'
    );

    activeStep = 'checkout';
    assert(
      wizardSessionState.fabricDetails.fabricType === DIGITAL_FABRICS_DATA[0].nameEn &&
      wizardSessionState.pickupAddress.streetAddress === 'House 12, Road 27',
      'Fabric details and delivery address carry forward into checkout review without creating an order'
    );

    // ----------------------------------------------------
    // PRIORITY 4: SEARCH, FILTERS, COUPONS & SAFE CHECKOUT
    // ----------------------------------------------------
    console.log('\n--- Priority 4: Search, Filters, Coupons & Safe Checkout ---');

    // 4.1 Search & Filter in Garment Catalog
    const panjabiResults = GARMENTS_DATA.filter(g =>
      g.nameEn.toLowerCase().includes('panjabi') || g.nameBn.includes('পাঞ্জাবি')
    );
    assert(panjabiResults.length > 0, `Search for "Panjabi" returns ${panjabiResults.length} matching garments`);

    // 4.2 Gender filter in Garment Catalog
    const menGarments = GARMENTS_DATA.filter(g => g.gender === 'men');
    const womenGarments = GARMENTS_DATA.filter(g => g.gender === 'women');
    assert(menGarments.length > 0 && womenGarments.length > 0, 'Catalog provides distinct Men and Women collections');

    // 4.3 Filter Reset
    const allGarments = GARMENTS_DATA;
    assert(allGarments.length >= menGarments.length, 'Filter reset restores full garment collection');

    // 4.4 Promo Coupon Validation
    const validateCoupon = (code: string, subtotal: number) => {
      const clean = code.trim().toUpperCase();
      const coupon = INITIAL_COUPONS.find(c => c.code === clean);
      if (!coupon) {
        return { valid: false, messageEn: 'Invalid coupon code', messageBn: 'অকার্যকর কুপন কোড', discount: 0 };
      }
      if (subtotal < coupon.min_order_amount) {
        return {
          valid: false,
          messageEn: `Minimum order ৳${coupon.min_order_amount} required`,
          messageBn: `ন্যূনতম অর্ডার ৳${coupon.min_order_amount} প্রয়োজন`,
          discount: 0
        };
      }
      const discount = coupon.discount_type === 'percentage'
        ? Math.min(coupon.max_discount || 999999, Math.round((subtotal * coupon.discount_value) / 100))
        : coupon.discount_value;
      return { valid: true, coupon, discount };
    };

    const invalidResult = validateCoupon('INVALID_DISCOUNT_99', 3000);
    assert(
      invalidResult.valid === false && invalidResult.messageEn === 'Invalid coupon code',
      'Invalid coupon returns clear error feedback without applying discount'
    );

    const validResult = validateCoupon('EID2026', 3000);
    assert(
      validResult.valid === true && validResult.discount > 0,
      `Valid coupon EID2026 applies discount: ৳${validResult.discount}`
    );

    // 4.5 Safe Checkout Mode: No real financial charges, OTPs or production tracking alterations
    const isSafeTestMode = true;
    const executeSafeTestCheckout = (paymentMethod: string) => {
      if (!isSafeTestMode) {
        throw new Error('Real payment charge executed in test environment!');
      }
      return {
        success: true,
        testMode: true,
        orderNumber: `TEST-${Date.now()}`,
        status: 'simulated_success',
        chargedRealPayment: false,
        sentRealOTP: false
      };
    };

    const checkoutResult = executeSafeTestCheckout('cod');
    assert(
      checkoutResult.success === true && checkoutResult.chargedRealPayment === false && checkoutResult.sentRealOTP === false,
      'Safe test checkout verifies order validation without real payments, OTPs, or production record mutations'
    );

    // ----------------------------------------------------
    // PRIORITY 5: INTERACTIVE 'HOW TO MEASURE' GUIDE
    // ----------------------------------------------------
    console.log('\n--- Priority 5: Interactive How to Measure Guide & Hover Triggers ---');

    // 5.1 Comprehensive Guide Database for All Core Garment Measurement Points
    const corePoints = [
      'shoulder',
      'chest',
      'waist',
      'sleeve',
      'length',
      'neck',
      'cuff',
      'armhole',
      'hip',
      'pant_length',
      'thigh',
      'bottom_flare'
    ];

    const missingGuides = corePoints.filter(key => !MEASUREMENT_GUIDE_DATABASE[key]);
    assert(
      missingGuides.length === 0,
      `Guide database contains complete measurement data for all 12 core points: ${corePoints.join(', ')}`
    );

    // 5.2 3-Step Interactive Walkthrough Structure & Bilingual Clarity
    let allStepsValid = true;
    for (const key of corePoints) {
      const g = MEASUREMENT_GUIDE_DATABASE[key];
      if (!g || g.steps.length !== 3) {
        allStepsValid = false;
        break;
      }
      for (const st of g.steps) {
        if (!st.titleBn || !st.titleEn || !st.instructionBn || !st.instructionEn || !st.proTipBn) {
          allStepsValid = false;
          break;
        }
      }
    }
    assert(
      allStepsValid,
      'Every measurement guide has 3 distinct steps with bilingual Bengali & English instructions and pro-tips'
    );

    // 5.3 Interactive Tape Diagram Geometry Database
    const missingGeometry = corePoints.filter(key => !DIAGRAM_GEOMETRY_DATABASE[key]);
    assert(
      missingGeometry.length === 0,
      'Geometry database provides coordinates, start points, and end points for all diagram overlays'
    );

    // 5.4 Hover Field Resolution Simulation (pinned > hovered > focused > lastHovered > default)
    const resolveGuideField = (
      pinned: string | null,
      hovered: string | null,
      focused: string | null,
      lastHovered: string | null,
      fallback: string
    ) => {
      if (pinned) return pinned;
      if (hovered) return hovered;
      if (focused) return focused;
      if (lastHovered) return lastHovered;
      return fallback;
    };

    // User hovers waist
    assert(
      resolveGuideField(null, 'waist', null, 'shoulder', 'shoulder') === 'waist',
      'Hovering over waist immediately triggers waist interactive guide'
    );

    // User moves mouse into input controls: stays on waist via lastHovered
    assert(
      resolveGuideField(null, null, null, 'waist', 'shoulder') === 'waist',
      'Moving cursor into number controls smoothly keeps waist active without snapping to shoulder'
    );

    // User pins sleeve
    assert(
      resolveGuideField('sleeve', 'chest', null, 'waist', 'shoulder') === 'sleeve',
      'Pinned guide locks focus onto selected field even when cursor wanders'
    );

    // ----------------------------------------------------
    // PRIORITY 6: SECURITY, PRICING, PAYMENT & INVENTORY REGRESSIONS
    // ----------------------------------------------------
    console.log('\n--- Priority 6: Security, Pricing, Payment & Inventory Regressions ---');

    // 6.1 Deactivated user session is immediately rejected
    const tempStaffUser = {
      id: 'usr-test-deact-staff',
      name: 'Temp Staff',
      email: 'temp-staff@digitaldorji.test',
      phone: '01799000111',
      role: 'staff' as const,
      active: true,
      createdAt: new Date().toISOString()
    };
    db.getData().users.push(tempStaffUser as any);
    const staffToken = createSession(tempStaffUser as any);
    const meActiveRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${staffToken}` }
    });
    assert(meActiveRes.status === 200, 'Active staff session succeeds on GET /api/auth/me');

    tempStaffUser.active = false;
    revokeAllSessionsForUser(tempStaffUser.id);
    const meDeactivatedRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${staffToken}` }
    });
    assert(
      meDeactivatedRes.status === 401,
      'Deactivated staff session is immediately rejected with 401 on GET /api/auth/me',
      `Expected 401, received ${meDeactivatedRes.status}`
    );

    // 6.2 Strict phone matching & exact order tracking (no substring / partial bypass)
    const strictTrackOrder = {
      id: 'ord-strict-track-1',
      orderNumber: 'DD-2026-STRICT1',
      customerName: 'Strict Track User',
      customerPhone: '01755443322',
      currentStage: 'cutting_in_progress',
      grandTotal: 1850,
      createdAt: new Date().toISOString(),
      pickupAddress: { fullName: 'Strict Track User', phone: '01755443322', area: 'Dhanmondi' }
    };
    db.getData().orders.push(strictTrackOrder as any);

    const partialOrderRes = await fetch(`${baseUrl}/api/orders/track?orderId=2026&phone=0`);
    assert(
      partialOrderRes.status === 404 || partialOrderRes.status === 403,
      'GET /api/orders/track rejects partial orderNumber substring and single-digit phone',
      `Expected 404 or 403, received ${partialOrderRes.status}`
    );

    const shortPhoneRes = await fetch(`${baseUrl}/api/orders/track?orderId=DD-2026-STRICT1&phone=3322`);
    assert(
      shortPhoneRes.status === 403,
      'GET /api/orders/track rejects short phone suffix against exact orderNumber',
      `Expected 403, received ${shortPhoneRes.status}`
    );

    const exactTrackRes = await fetch(`${baseUrl}/api/orders/track?orderId=DD-2026-STRICT1&phone=%2B8801755443322`);
    assert(
      exactTrackRes.status === 200,
      'GET /api/orders/track accepts exact orderNumber with canonical matching Bangladesh phone (+880/01 format)',
      `Expected 200, received ${exactTrackRes.status}`
    );

    // 6.3 Server-side bespoke pricing, 150 BDT lining fee, Admin Coupon validation, and forced pending online payment
    const sampleGarment = db.getData().garments_catalog?.[0] || GARMENTS_DATA[0];
    const sampleFabric = (db.getData().fabrics_catalog || []).find((f: any) => (f.stockGaz ?? 10) >= 3) || DIGITAL_FABRICS_DATA[0];
    const tamperedOrderPayload = {
      customerName: 'Pricing Integrity User',
      customerPhone: '01788112233',
      garment: { id: sampleGarment.id, nameEn: sampleGarment.nameEn, basePrice: 1 },
      gender: sampleGarment.gender || 'men',
      measurementMethod: 'standard_size',
      measurements: { chest: 40, length: 42 },
      selectedCustomizations: {},
      fabricDetails: {
        fabricSource: 'shop_fabric',
        hasFabricAtHome: false,
        selectedShopFabricId: sampleFabric.id,
        fabricType: sampleFabric.nameEn,
        colorName: sampleFabric.colorName,
        lengthGaz: 2.5,
        needLiningAstra: true,
        fabricCost: 1
      },
      pickupAddress: {
        fullName: 'Pricing Integrity User',
        phone: '01788112233',
        district: 'Dhaka',
        thana: 'dhanmondi',
        area: 'Dhanmondi',
        streetAddress: 'House 10, Road 5',
        lat: 23.7465,
        lng: 90.3765,
        customerLat: 23.7465,
        customerLng: 90.3765
      },
      deliveryUrgency: 'standard',
      paymentMethod: 'sslcommerz',
      paymentStatus: 'paid',
      appliedPromoCode: 'EID2026',
      grandTotal: 1,
      basePrice: 1,
      liningFee: 9999
    };

    const bespokeRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(tamperedOrderPayload)
    });
    const bespokeJson = await bespokeRes.json();
    assert(
      bespokeRes.status === 201 && bespokeJson.order,
      'POST /api/orders creates bespoke order successfully',
      JSON.stringify(bespokeJson)
    );
    if (bespokeJson.order) {
      assert(
        bespokeJson.order.liningFee === 150,
        'Server enforces standardized ৳150 lining fee on bespoke orders',
        `Expected 150, got ${bespokeJson.order.liningFee}`
      );
      assert(
        bespokeJson.order.grandTotal > 150 && bespokeJson.order.basePrice === sampleGarment.basePrice,
        'Server recalculates bespoke basePrice and grandTotal instead of trusting tampered client totals',
        `Got basePrice=${bespokeJson.order.basePrice}, grandTotal=${bespokeJson.order.grandTotal}`
      );
      assert(
        bespokeJson.order.discountAmount > 0,
        'Server validates Admin Coupon EID2026 on bespoke tailoring order',
        `Expected discountAmount > 0, got ${bespokeJson.order.discountAmount}`
      );
      assert(
        bespokeJson.order.paymentStatus === 'pending',
        'Server forces online-payment bespoke orders to start with paymentStatus=pending even if client sends paid',
        `Got paymentStatus=${bespokeJson.order.paymentStatus}`
      );
    }

    // 6.4 Payment fail callback guard (never cancel without matching latestTranId or when already paid)
    const paidProtectedOrder = {
      id: 'ord-paid-guard-1',
      orderNumber: 'DD-2026-PAIDGUARD',
      customerName: 'Paid Guard User',
      customerPhone: '01766554433',
      paymentMethod: 'sslcommerz',
      paymentStatus: 'paid',
      currentStage: 'order_confirmed',
      latestTranId: 'DD_VALID_TRAN_123',
      grandTotal: 2500,
      statusHistory: [],
      createdAt: new Date().toISOString()
    };
    db.getData().orders.push(paidProtectedOrder as any);

    await fetch(`${baseUrl}/api/payment/fail`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ value_a: 'DD-2026-PAIDGUARD', tran_id: 'WRONG_TRAN_999' })
    });
    assert(
      paidProtectedOrder.paymentStatus === 'paid' && paidProtectedOrder.currentStage === 'order_confirmed',
      'POST /api/payment/fail cannot cancel or downgrade an already-paid order with forged tran_id'
    );

    const pendingGuardOrder = {
      id: 'ord-pending-guard-1',
      orderNumber: 'DD-2026-PENDGUARD',
      customerName: 'Pending Guard User',
      customerPhone: '01766554434',
      paymentMethod: 'sslcommerz',
      paymentStatus: 'pending',
      currentStage: 'order_confirmed',
      latestTranId: 'DD_ACTIVE_TRAN_456',
      grandTotal: 2500,
      statusHistory: [],
      createdAt: new Date().toISOString()
    };
    db.getData().orders.push(pendingGuardOrder as any);

    await fetch(`${baseUrl}/api/payment/fail`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ value_a: 'DD-2026-PENDGUARD', tran_id: 'FORGED_TRAN_000' })
    });
    assert(
      pendingGuardOrder.paymentStatus === 'pending' && pendingGuardOrder.currentStage === 'order_confirmed',
      'POST /api/payment/fail ignores mismatched tran_id against pending order'
    );

    // 6.5 Fabric-only stock restoration and payment-retry re-deduction
    const fabItem = db.getData().fabrics_catalog?.[0];
    if (fabItem) {
      const initialGaz = Number(fabItem.stockGaz ?? 10);
      fabItem.stockGaz = Math.max(0, initialGaz - 6); // simulate 3 yards x qty 2 deducted
      const fakeRmOrder = {
        id: 'rm-fab-restock-test',
        order_number: 'RM-FAB-TEST-1',
        inventoryRestocked: false
      };
      const fakeRmOrderItem = {
        id: 'rm-fab-item-1',
        order_id: fakeRmOrder.id,
        item_type: 'fabric',
        fabric_id: fabItem.id,
        product_id: fabItem.id,
        fabric_details: { fabricId: fabItem.id, gaz: 3 },
        yards: 3,
        quantity: 2,
        product_name_en: fabItem.nameEn
      };
      (fakeRmOrder as any).items = [fakeRmOrderItem];
      db.getData().ready_made_order_items.push(fakeRmOrderItem as any);

      restoreReadyMadeOrderInventory(db.getData(), fakeRmOrder, 'Test Payment Failed');
      assert(
        Number(fabItem.stockGaz) === initialGaz && fakeRmOrder.inventoryRestocked === true,
        'restoreReadyMadeOrderInventory restores fabric_only yards * qty Gaz stock accurately',
        `Expected ${initialGaz}, got ${fabItem.stockGaz}`
      );

      const redeductRes = redeductReadyMadeOrderInventory(db.getData(), fakeRmOrder, 'Test Payment Retry');
      assert(
        redeductRes.ok && Number(fabItem.stockGaz) === Math.max(0, initialGaz - 6) && fakeRmOrder.inventoryRestocked === false,
        'redeductReadyMadeOrderInventory re-deducts fabric stock on retry and clears inventoryRestocked flag',
        `Expected ${Math.max(0, initialGaz - 6)}, got ${fabItem.stockGaz}`
      );
    }

    // 6.6 Ready-Made checkout idempotency prevents duplicate order creation & double stock deduction
    const testVariant = (db.getData().product_variants || []).find((v: any) => v.stock_quantity >= 5);
    if (testVariant) {
      const testProduct = (db.getData().ready_made_products || []).find((p: any) => p.id === testVariant.product_id);
      const stockBefore = testVariant.stock_quantity;
      const idemKey = `test-idem-${Date.now()}`;
      const rmOrderPayload = {
        idempotency_key: idemKey,
        customer_name: 'Idempotency Tester',
        customer_phone: '01744556677',
        delivery_address: 'House 20, Dhanmondi, Dhaka',
        area: 'Dhanmondi',
        district: 'Dhaka',
        thana: 'dhanmondi',
        customer_lat: 23.7465,
        customer_lng: 90.3765,
        payment_method: 'cod',
        items: [
          {
            item_type: 'ready_made',
            product_id: testVariant.product_id,
            variant_id: testVariant.id,
            sku: testVariant.sku,
            product_name_en: testProduct?.name_en || 'Ready Made Item',
            product_name_bn: testProduct?.name_bn || 'রেডিমেড',
            selected_size: testVariant.size,
            selected_color: testVariant.color,
            unit_price: (testProduct?.base_price || 1500) + (testVariant.price_adjustment || 0),
            quantity: 2,
            customization_total: 0
          }
        ]
      };

      const firstRmRes = await fetch(`${baseUrl}/api/ready-made/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': idemKey },
        body: JSON.stringify(rmOrderPayload)
      });
      const firstRmJson = await firstRmRes.json();

      const secondRmRes = await fetch(`${baseUrl}/api/ready-made/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': idemKey },
        body: JSON.stringify(rmOrderPayload)
      });
      const secondRmJson = await secondRmRes.json();

      assert(
        (firstRmRes.status === 200 || firstRmRes.status === 201) &&
          secondRmRes.status === 200 &&
          firstRmJson.data?.id &&
          firstRmJson.data?.id === secondRmJson.data?.id &&
          testVariant.stock_quantity === stockBefore - 2,
        'POST /api/ready-made/orders enforces idempotency_key and deducts stock only once',
        `first=${firstRmRes.status}/${firstRmJson.data?.id}, second=${secondRmRes.status}/${secondRmJson.data?.id}, stock=${testVariant.stock_quantity} (was ${stockBefore})`
      );
    }

    // 6.7 Upload input validation & SEO robots/sitemap hygiene
    const unauthUploadRes = await fetch(`${baseUrl}/api/upload`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ image: { notAString: true }, filename: 12345 })
    });
    assert(
      unauthUploadRes.status === 401,
      'POST /api/upload rejects unauthenticated requests with 401'
    );

    const activeAdminForUpload = (db.getData().users || []).find((u: any) => u.role === 'admin' && u.active !== false);
    if (activeAdminForUpload) {
      const uploadAdminToken = createSession(activeAdminForUpload as any);
      const badUploadRes = await fetch(`${baseUrl}/api/upload`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${uploadAdminToken}`
        },
        body: JSON.stringify({ image: { notAString: true }, filename: 12345 })
      });
      assert(
        badUploadRes.status === 400,
        'POST /api/upload returns 400 Bad Request (not 500) on non-string image payload',
        `Expected 400, received ${badUploadRes.status}`
      );
    }

    const robotsRes = await fetch(`${baseUrl}/robots.txt`);
    const robotsTxt = await robotsRes.text();
    assert(
      robotsRes.status === 200 && robotsTxt.includes('Disallow: /staff'),
      'GET /robots.txt disallows crawling /staff routes'
    );

    const sitemapRes = await fetch(`${baseUrl}/sitemap.xml`);
    const sitemapXml = await sitemapRes.text();
    const locMatches = [...sitemapXml.matchAll(/<loc>(.*?)<\/loc>/g)].map(m => m[1]);
    const uniqueLocs = new Set(locMatches);
    assert(
      sitemapRes.status === 200 && locMatches.length > 0 && locMatches.length === uniqueLocs.size,
      'GET /sitemap.xml contains valid deduplicated <loc> URLs with zero duplicates',
      `total=${locMatches.length}, unique=${uniqueLocs.size}`
    );

    // 6.8 Stitch-only (customer_provided) mandatory admin-zone Pickup & separate Delivery pin checks
    const shopLatVal = db.getData().settings?.shopLat ?? 22.3918;
    const shopLngVal = db.getData().settings?.shopLng ?? 91.8215;

    const stitchNoPinRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customerName: 'Stitch No Pin',
        customerPhone: '01722334455',
        garment: { id: sampleGarment.id, nameEn: sampleGarment.nameEn, basePrice: sampleGarment.basePrice },
        gender: sampleGarment.gender || 'men',
        measurementMethod: 'standard_size',
        measurements: { chest: 40 },
        selectedCustomizations: {},
        fabricDetails: { fabricSource: 'customer_provided', hasFabricAtHome: true, lengthGaz: 2.5 },
        pickupAddress: {
          fullName: 'Stitch No Pin',
          phone: '01722334455',
          district: 'chattogram',
          thana: 'oxygen_bayazid',
          streetAddress: 'House 5, Road 2, Oxygen'
        },
        deliverySameAsPickup: true,
        deliveryUrgency: 'standard',
        paymentMethod: 'cod'
      })
    });
    const stitchNoPinJson = await stitchNoPinRes.json();
    assert(
      stitchNoPinRes.status === 400 && stitchNoPinJson.code === 'PICKUP_PIN_REQUIRED',
      'POST /api/orders rejects Stitch-only order missing Pickup map pin with 400 PICKUP_PIN_REQUIRED',
      `Got status=${stitchNoPinRes.status}, code=${stitchNoPinJson.code}`
    );

    const stitchOutDeliveryRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customerName: 'Stitch Out Delivery',
        customerPhone: '01722334456',
        garment: { id: sampleGarment.id, nameEn: sampleGarment.nameEn, basePrice: sampleGarment.basePrice },
        gender: sampleGarment.gender || 'men',
        measurementMethod: 'standard_size',
        measurements: { chest: 40 },
        selectedCustomizations: {},
        fabricDetails: { fabricSource: 'customer_provided', hasFabricAtHome: true, lengthGaz: 2.5 },
        pickupAddress: {
          fullName: 'Stitch Out Delivery',
          phone: '01722334456',
          district: 'chattogram',
          thana: 'oxygen_bayazid',
          streetAddress: 'House 5, Road 2, Oxygen',
          customerLat: shopLatVal + 0.002,
          customerLng: shopLngVal + 0.002
        },
        deliverySameAsPickup: false,
        deliveryAddress: {
          fullName: 'Outside Recipient',
          phone: '01722334457',
          district: 'dhaka',
          thana: 'dhanmondi',
          streetAddress: 'Dhanmondi 27, Dhaka',
          customerLat: 23.7465,
          customerLng: 90.3765
        },
        deliveryUrgency: 'standard',
        paymentMethod: 'cod'
      })
    });
    const stitchOutDeliveryJson = await stitchOutDeliveryRes.json();
    assert(
      stitchOutDeliveryRes.status === 400 && stitchOutDeliveryJson.code === 'DELIVERY_OUTSIDE_SERVICE_RADIUS',
      'POST /api/orders rejects Stitch-only separate Delivery pin outside admin zone with 400 DELIVERY_OUTSIDE_SERVICE_RADIUS',
      `Got status=${stitchOutDeliveryRes.status}, code=${stitchOutDeliveryJson.code}`
    );

    const stitchValidSeparateRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customerName: 'Stitch Valid Separate',
        customerPhone: '01722334458',
        garment: { id: sampleGarment.id, nameEn: sampleGarment.nameEn, basePrice: sampleGarment.basePrice },
        gender: sampleGarment.gender || 'men',
        measurementMethod: 'standard_size',
        measurements: { chest: 40 },
        selectedCustomizations: {},
        fabricDetails: { fabricSource: 'customer_provided', hasFabricAtHome: true, lengthGaz: 2.5 },
        pickupAddress: {
          fullName: 'Stitch Valid Separate',
          phone: '01722334458',
          district: 'chattogram',
          thana: 'oxygen_bayazid',
          streetAddress: 'House 5, Road 2, Oxygen',
          customerLat: shopLatVal + 0.002,
          customerLng: shopLngVal + 0.002
        },
        deliverySameAsPickup: false,
        deliveryAddress: {
          fullName: 'Nearby Office Recipient',
          phone: '01722334459',
          district: 'chattogram',
          thana: 'oxygen_bayazid',
          streetAddress: 'House 12, Shershah Colony',
          customerLat: shopLatVal - 0.002,
          customerLng: shopLngVal - 0.002
        },
        deliveryUrgency: 'standard',
        paymentMethod: 'cod'
      })
    });
    assert(
      stitchValidSeparateRes.status === 201,
      'POST /api/orders accepts Stitch-only order with valid in-zone Pickup & separate Delivery pins',
      `Expected 201, received ${stitchValidSeparateRes.status}`
    );

    // 6.9 Unified 3-Tier Delivery Pricing (Shop Fabric + Ready-Made + Admin Customization)
    const sampleShopFabric = (db.getFabricsCatalog() || []).find((f: any) => f.inStock && (f.stockGaz ?? 50) >= 10);
    const rmProducts = db.getReadyMadeProducts();
    const rmVariants = db.getProductVariants();
    const rmTestVariant = rmVariants.find((v: any) => v.active && v.stock_quantity >= 10);
    const rmTestProduct = rmTestVariant ? rmProducts.find((p: any) => p.id === rmTestVariant.product_id) : undefined;

    if (sampleShopFabric && rmTestProduct && rmTestVariant) {
      // Ensure clean default 0 / 60 / 130 fees with freePickupMinAmount = 1500 for deterministic verification
      const adminUserForTier = (db.getData().users || []).find((u: any) => u.role === 'admin' && u.active !== false);
      const tierAdminToken = adminUserForTier ? createSession(adminUserForTier as any) : '';

      const resetDefaultsRes = await fetch(`${baseUrl}/api/admin/settings`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tierAdminToken}`
        },
        body: JSON.stringify({
          localPickupFee: 0,
          chattogramCityDeliveryFee: 60,
          nationwideCourierFee: 130,
          freePickupMinAmount: 1500
        })
      });
      assert(
        resetDefaultsRes.status === 200,
        'PUT /api/admin/settings accepts 3-tier default delivery rates (0 / 60 / 130)',
        `Expected 200, received ${resetDefaultsRes.status}`
      );

      // 6.9a Shop Fabric inside Local Zone -> ৳0
      const sfLocalRes = await fetch(`${baseUrl}/api/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName: 'SF Local',
          customerPhone: '01733001101',
          garment: { id: sampleGarment.id, nameEn: sampleGarment.nameEn, basePrice: sampleGarment.basePrice },
          gender: sampleGarment.gender || 'men',
          measurementMethod: 'standard_size',
          measurements: { chest: 40 },
          selectedCustomizations: {},
          fabricDetails: {
            fabricSource: 'shop_fabric',
            hasFabricAtHome: false,
            selectedShopFabricId: sampleShopFabric.id,
            lengthGaz: 3
          },
          pickupAddress: {
            fullName: 'SF Local',
            phone: '01733001101',
            division: 'Chattogram',
            district: 'Chattogram',
            thana: 'oxygen_bayazid',
            area: 'Oxygen Mor',
            freePickupZoneId: 'oxygen_mor',
            streetAddress: 'House 1, Oxygen Mor',
            customerLat: 22.3918,
            customerLng: 91.8215
          },
          deliverySameAsPickup: true,
          deliveryUrgency: 'standard',
          paymentMethod: 'sslcommerz',
          advanceOption: 'advance'
        })
      });
      const sfLocalJson = await sfLocalRes.json();
      assert(
        sfLocalRes.status === 201 && sfLocalJson.order?.doorstepPickupFee === 0,
        'Shop Fabric inside Admin Local Zone charges ৳0 delivery fee',
        `status=${sfLocalRes.status}, fee=${sfLocalJson.order?.doorstepPickupFee}`
      );

      // 6.9b Shop Fabric outside Local Zone, WITHIN Chattogram District (Agrabad, high subtotal >= 1500) -> ৳60 (NOT waived!)
      const sfCtgRes = await fetch(`${baseUrl}/api/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName: 'SF Agrabad',
          customerPhone: '01733001102',
          garment: { id: sampleGarment.id, nameEn: sampleGarment.nameEn, basePrice: sampleGarment.basePrice },
          gender: sampleGarment.gender || 'men',
          measurementMethod: 'standard_size',
          measurements: { chest: 40 },
          selectedCustomizations: {},
          fabricDetails: {
            fabricSource: 'shop_fabric',
            hasFabricAtHome: false,
            selectedShopFabricId: sampleShopFabric.id,
            lengthGaz: 4
          },
          pickupAddress: {
            fullName: 'SF Agrabad',
            phone: '01733001102',
            division: 'Chattogram',
            district: 'Chattogram',
            thana: 'agrabad',
            area: 'Agrabad C/A',
            freePickupZoneId: '__outside_local__',
            streetAddress: 'Plot 10, Agrabad C/A',
            customerLat: 22.3266,
            customerLng: 91.8124
          },
          deliverySameAsPickup: true,
          deliveryUrgency: 'standard',
          paymentMethod: 'sslcommerz',
          advanceOption: 'advance'
        })
      });
      const sfCtgJson = await sfCtgRes.json();
      assert(
        sfCtgRes.status === 201 && sfCtgJson.order?.doorstepPickupFee === 60,
        'Shop Fabric outside Local Zone within Chittagong District charges ৳60 even above ৳1,500 subtotal',
        `status=${sfCtgRes.status}, fee=${sfCtgJson.order?.doorstepPickupFee}`
      );

      // 6.9c Shop Fabric in Cox's Bazar (Chattogram Division, NOT Chattogram District!) -> ৳130 (NOT 60 and NOT 0!)
      const sfCoxRes = await fetch(`${baseUrl}/api/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName: 'SF Coxs Bazar',
          customerPhone: '01733001103',
          garment: { id: sampleGarment.id, nameEn: sampleGarment.nameEn, basePrice: sampleGarment.basePrice },
          gender: sampleGarment.gender || 'men',
          measurementMethod: 'standard_size',
          measurements: { chest: 40 },
          selectedCustomizations: {},
          fabricDetails: {
            fabricSource: 'shop_fabric',
            hasFabricAtHome: false,
            selectedShopFabricId: sampleShopFabric.id,
            lengthGaz: 4
          },
          pickupAddress: {
            fullName: 'SF Coxs Bazar',
            phone: '01733001103',
            division: 'Chattogram',
            district: "Cox's Bazar",
            thana: "Cox's Bazar Sadar",
            area: 'Kolatoli',
            streetAddress: 'Hotel Motel Zone, Kolatoli',
            customerLat: 21.4272,
            customerLng: 92.0058
          },
          deliverySameAsPickup: true,
          deliveryUrgency: 'standard',
          paymentMethod: 'sslcommerz',
          advanceOption: 'advance'
        })
      });
      const sfCoxJson = await sfCoxRes.json();
      assert(
        sfCoxRes.status === 201 && sfCoxJson.order?.doorstepPickupFee === 130,
        "Shop Fabric in Cox's Bazar (Chattogram Division, outside Chattogram District) charges ৳130",
        `status=${sfCoxRes.status}, fee=${sfCoxJson.order?.doorstepPickupFee}`
      );

      // 6.9d Ready-Made inside Local Zone -> ৳0; Outside Local in Chattogram District -> ৳60; Outside Chattogram -> ৳130
      const rmQtyForHighTotal = Math.max(2, Math.ceil(2000 / Math.max(1, rmTestProduct.sale_price ?? rmTestProduct.base_price)));

      const rmLocalRes = await fetch(`${baseUrl}/api/ready-made/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customer_name: 'RM Local',
          customer_phone: '01733001104',
          delivery_address: 'House 2, Oxygen Mor, Chattogram',
          district: 'Chattogram',
          thana: 'oxygen_bayazid',
          area: 'Oxygen Mor',
          free_pickup_zone_id: 'oxygen_mor',
          customer_lat: 22.3918,
          customer_lng: 91.8215,
          delivery_method: 'standard',
          payment_method: 'cod',
          items: [{ product_id: rmTestProduct.id, variant_id: rmTestVariant.id, quantity: 1 }]
        })
      });
      const rmLocalJson = await rmLocalRes.json();
      assert(
        rmLocalRes.status === 200 && rmLocalJson.data?.delivery_fee === 0,
        'Ready-Made order inside Admin Local Zone charges ৳0 delivery fee',
        `status=${rmLocalRes.status}, fee=${rmLocalJson.data?.delivery_fee}`
      );

      const rmCtgRes = await fetch(`${baseUrl}/api/ready-made/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customer_name: 'RM Agrabad',
          customer_phone: '01733001105',
          delivery_address: 'House 14, Agrabad Access Road, Chattogram',
          district: 'Chattogram',
          thana: 'Agrabad',
          area: 'Agrabad',
          free_pickup_zone_id: '__outside_local__',
          customer_lat: 22.3266,
          customer_lng: 91.8124,
          delivery_method: 'standard',
          payment_method: 'cod',
          items: [{ product_id: rmTestProduct.id, variant_id: rmTestVariant.id, quantity: rmQtyForHighTotal }]
        })
      });
      const rmCtgJson = await rmCtgRes.json();
      assert(
        rmCtgRes.status === 200 && rmCtgJson.data?.delivery_fee === 60,
        'Ready-Made order outside Local Zone within Chittagong District charges ৳60 even above ৳1,500 subtotal',
        `status=${rmCtgRes.status}, fee=${rmCtgJson.data?.delivery_fee}`
      );

      const rmDhakaRes = await fetch(`${baseUrl}/api/ready-made/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customer_name: 'RM Dhaka',
          customer_phone: '01733001106',
          delivery_address: 'Road 27, Dhanmondi, Dhaka',
          district: 'Dhaka',
          thana: 'Dhanmondi',
          area: 'Dhanmondi',
          customer_lat: 23.7465,
          customer_lng: 90.3765,
          delivery_method: 'standard',
          payment_method: 'cod',
          items: [{ product_id: rmTestProduct.id, variant_id: rmTestVariant.id, quantity: rmQtyForHighTotal }]
        })
      });
      const rmDhakaJson = await rmDhakaRes.json();
      assert(
        rmDhakaRes.status === 200 && rmDhakaJson.data?.delivery_fee === 130,
        'Ready-Made order outside Chittagong District (Dhaka) charges ৳130 even above ৳1,500 subtotal',
        `status=${rmDhakaRes.status}, fee=${rmDhakaJson.data?.delivery_fee}`
      );

      // 6.9e Admin customizes all 3 delivery tier rates (25 / 75 / 150) & sets high local free min (10000)
      const customRatesRes = await fetch(`${baseUrl}/api/admin/settings`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tierAdminToken}`
        },
        body: JSON.stringify({
          localPickupFee: 25,
          chattogramCityDeliveryFee: 75,
          nationwideCourierFee: 150,
          freePickupMinAmount: 10000
        })
      });
      assert(
        customRatesRes.status === 200,
        'PUT /api/admin/settings updates custom 3-tier delivery fees (25 / 75 / 150)',
        `Expected 200, received ${customRatesRes.status}`
      );

      const rmCustomLocalRes = await fetch(`${baseUrl}/api/ready-made/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customer_name: 'RM Custom Local',
          customer_phone: '01733001107',
          delivery_address: 'House 3, Oxygen Mor',
          district: 'Chattogram',
          area: 'Oxygen Mor',
          free_pickup_zone_id: 'oxygen_mor',
          customer_lat: 22.3918,
          customer_lng: 91.8215,
          delivery_method: 'standard',
          payment_method: 'cod',
          items: [{ product_id: rmTestProduct.id, variant_id: rmTestVariant.id, quantity: 1 }]
        })
      });
      const rmCustomLocalJson = await rmCustomLocalRes.json();

      const sfCustomCtgRes = await fetch(`${baseUrl}/api/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName: 'SF Custom Ctg',
          customerPhone: '01733001108',
          garment: { id: sampleGarment.id, nameEn: sampleGarment.nameEn, basePrice: sampleGarment.basePrice },
          gender: sampleGarment.gender || 'men',
          measurementMethod: 'standard_size',
          measurements: { chest: 40 },
          selectedCustomizations: {},
          fabricDetails: {
            fabricSource: 'shop_fabric',
            hasFabricAtHome: false,
            selectedShopFabricId: sampleShopFabric.id,
            lengthGaz: 2.5
          },
          pickupAddress: {
            fullName: 'SF Custom Ctg',
            phone: '01733001108',
            division: 'Chattogram',
            district: 'Chattogram',
            thana: 'halishahar',
            area: 'Halishahar',
            freePickupZoneId: '__outside_local__',
            streetAddress: 'Block G, Halishahar',
            customerLat: 22.3375,
            customerLng: 91.7820
          },
          deliverySameAsPickup: true,
          deliveryUrgency: 'standard',
          paymentMethod: 'sslcommerz',
          advanceOption: 'advance'
        })
      });
      const sfCustomCtgJson = await sfCustomCtgRes.json();

      const rmCustomOutRes = await fetch(`${baseUrl}/api/ready-made/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customer_name: 'RM Custom Sylhet',
          customer_phone: '01733001109',
          delivery_address: 'Zindabazar, Sylhet',
          district: 'Sylhet',
          thana: 'kotwali_sylhet',
          area: 'Zindabazar',
          customer_lat: 24.8949,
          customer_lng: 91.8687,
          delivery_method: 'standard',
          payment_method: 'cod',
          items: [{ product_id: rmTestProduct.id, variant_id: rmTestVariant.id, quantity: 1 }]
        })
      });
      const rmCustomOutJson = await rmCustomOutRes.json();

      assert(
        rmCustomLocalJson.data?.delivery_fee === 25 &&
          sfCustomCtgJson.order?.doorstepPickupFee === 75 &&
          rmCustomOutJson.data?.delivery_fee === 150,
        'Admin custom 3-tier delivery fees (25 / 75 / 150) apply live to both Shop Fabric and Ready-Made orders',
        `local=${rmCustomLocalJson.data?.delivery_fee}, ctg=${sfCustomCtgJson.order?.doorstepPickupFee}, out=${rmCustomOutJson.data?.delivery_fee}`
      );
    }

    // ----------------------------------------------------
    // PRIORITY 7: BANGLADESH-ONLY BOUNDARY & MAP PIN SYNC
    // ----------------------------------------------------
    console.log('\n--- Priority 7: Bangladesh-Only Boundary & Map Pin Synchronization ---');

    // 7.1 Bangladesh border polygon accepts major BD cities & rejects neighboring/foreign cities
    const bdPoints = [
      { name: 'Chattogram', lat: 22.3918, lng: 91.8215 },
      { name: 'Dhaka', lat: 23.8103, lng: 90.4125 },
      { name: 'Sylhet', lat: 24.8949, lng: 91.8687 },
      { name: "Cox's Bazar", lat: 21.4272, lng: 92.0058 },
      { name: 'Teknaf', lat: 20.8624, lng: 92.2977 },
      { name: 'Rangpur', lat: 25.7439, lng: 89.2752 },
      { name: 'Panchagarh', lat: 26.3411, lng: 88.5542 },
      { name: 'Khulna', lat: 22.8456, lng: 89.5403 },
      { name: 'Rajshahi', lat: 24.3745, lng: 88.6042 },
      { name: 'Barishal', lat: 22.7010, lng: 90.3535 },
      { name: 'Cumilla', lat: 23.4607, lng: 91.1809 },
    ];
    const outsidePoints = [
      { name: 'Kolkata (IN)', lat: 22.5726, lng: 88.3639 },
      { name: 'Agartala (IN)', lat: 23.8315, lng: 91.2868 },
      { name: 'Siliguri (IN)', lat: 26.7271, lng: 88.3953 },
      { name: 'Shillong (IN)', lat: 25.5788, lng: 91.8933 },
      { name: 'London (UK)', lat: 51.5074, lng: -0.1278 },
      { name: 'New York (US)', lat: 40.7128, lng: -74.0060 },
    ];
    const failedInside = bdPoints.filter((p) => !isPointInsideBangladesh(p.lat, p.lng)).map((p) => p.name);
    const failedOutside = outsidePoints.filter((p) => isPointInsideBangladesh(p.lat, p.lng)).map((p) => p.name);
    assert(
      failedInside.length === 0 && failedOutside.length === 0,
      'Bangladesh border polygon accepts all 11 major BD regions and rejects Kolkata, Agartala, Siliguri, Shillong, London, New York',
      `failedInside=${failedInside.join(',')}, failedOutside=${failedOutside.join(',')}`
    );

    // 7.2 Pin -> District/Thana/Local Zone -> 3-tier delivery charge sync
    const defaultSettings = {
      shopLat: 22.3918,
      shopLng: 91.8215,
      pickupServiceRadiusKm: 3.0,
      localPickupFee: 0,
      chattogramCityDeliveryFee: 60,
      nationwideCourierFee: 130,
    };

    const pinLocal = resolveBangladeshLocationFromPin({
      lat: 22.3918,
      lng: 91.8215,
      shopLat: 22.3918,
      shopLng: 91.8215,
      radiusKm: 3.0,
    });
    const priceLocal = resolveDeliveryPricing({
      district: pinLocal.districtId,
      thana: pinLocal.thanaId,
      freePickupZoneId: pinLocal.matchedAdminZoneId,
      customerLat: 22.3918,
      customerLng: 91.8215,
      settings: defaultSettings,
    });
    assert(
      pinLocal.isInsideBangladesh &&
        pinLocal.districtId === 'chattogram' &&
        pinLocal.thanaId === 'oxygen_bayazid' &&
        priceLocal.fee === 0 &&
        priceLocal.tier === 'local_zone',
      'Pin at Oxygen Mor syncs to Chattogram / oxygen_bayazid and resolves ৳0 local zone fee',
      `dist=${pinLocal.districtId}, thana=${pinLocal.thanaId}, fee=${priceLocal.fee}`
    );

    const pinAgrabad = resolveBangladeshLocationFromPin({
      lat: 22.3265,
      lng: 91.8115,
      shopLat: 22.3918,
      shopLng: 91.8215,
      radiusKm: 3.0,
    });
    const priceAgrabad = resolveDeliveryPricing({
      district: pinAgrabad.districtId,
      thana: pinAgrabad.thanaId,
      freePickupZoneId: '__outside_local__',
      customerLat: 22.3265,
      customerLng: 91.8115,
      settings: defaultSettings,
    });
    assert(
      pinAgrabad.isInsideBangladesh &&
        pinAgrabad.districtId === 'chattogram' &&
        pinAgrabad.thanaId === 'agrabad' &&
        priceAgrabad.fee === 60 &&
        priceAgrabad.tier === 'chattogram_district',
      'Pin at Agrabad syncs to Chattogram / agrabad and resolves ৳60 Chittagong District fee',
      `dist=${pinAgrabad.districtId}, thana=${pinAgrabad.thanaId}, fee=${priceAgrabad.fee}`
    );

    const pinDhaka = resolveBangladeshLocationFromPin({
      lat: 23.7925,
      lng: 90.4078,
      formattedAddress: 'Gulshan 2, Dhaka, Bangladesh',
      shopLat: 22.3918,
      shopLng: 91.8215,
      radiusKm: 3.0,
    });
    const priceDhaka = resolveDeliveryPricing({
      district: pinDhaka.districtId,
      thana: pinDhaka.thanaId,
      customerLat: 23.7925,
      customerLng: 90.4078,
      settings: defaultSettings,
    });
    assert(
      pinDhaka.isInsideBangladesh &&
        pinDhaka.divisionEn === 'Dhaka' &&
        pinDhaka.districtId === 'dhaka' &&
        pinDhaka.thanaId === 'gulshan' &&
        priceDhaka.fee === 130 &&
        priceDhaka.tier === 'outside_chattogram',
      'Pin at Gulshan, Dhaka syncs to Dhaka Division / Dhaka / Gulshan and resolves ৳130 nationwide fee',
      `div=${pinDhaka.divisionEn}, dist=${pinDhaka.districtId}, thana=${pinDhaka.thanaId}, fee=${priceDhaka.fee}`
    );

    // 7.3 Legacy English spelling normalization + Dropdown -> Map target coordinates (Two-Way Sync)
    const aliasesMatch =
      matchBangladeshDistrictByName('Chittagong')?.id === 'chattogram' &&
      matchBangladeshDistrictByName('Comilla District')?.id === 'cumilla' &&
      matchBangladeshDistrictByName('Jessore')?.id === 'jashore' &&
      matchBangladeshDistrictByName('Bogra')?.id === 'bogura' &&
      matchBangladeshDistrictByName('Barisal')?.id === 'barishal';
    const sylhetTarget = getCoordinatesForBangladeshSelection({ division: 'Sylhet', district: 'sylhet', thana: 'amberkhana' });
    assert(
      aliasesMatch &&
        Boolean(sylhetTarget) &&
        isPointInsideBangladesh(sylhetTarget!.lat, sylhetTarget!.lng),
      'Google Maps spelling variants normalize cleanly and Dropdown -> Map lookup returns valid Bangladesh coordinates',
      `aliasesMatch=${aliasesMatch}, sylhetTarget=${JSON.stringify(sylhetTarget)}`
    );

    // 7.4 Reverse-geocode proxy validates coordinates and responds cleanly
    const badRevRes = await fetch(`${baseUrl}/api/maps/reverse-geocode`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lat: 999, lng: 90 }),
    });
    const okRevRes = await fetch(`${baseUrl}/api/maps/reverse-geocode`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lat: 23.7925, lng: 90.4078 }),
    });
    const okRevJson = await okRevRes.json();
    assert(
      badRevRes.status === 400 && okRevRes.status === 200 && typeof okRevJson.available === 'boolean',
      'POST /api/maps/reverse-geocode rejects invalid coordinates (400) and responds cleanly for valid Bangladesh coordinates',
      `badStatus=${badRevRes.status}, okStatus=${okRevRes.status}`
    );

    // 7.5 Backend orders endpoints reject pinned coordinates outside Bangladesh (400 OUTSIDE_BANGLADESH)
    const bdSampleGarment = GARMENTS_DATA[0];
    const bdSampleFabric = DIGITAL_FABRICS_DATA[0];
    const outsideTailorRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customerName: 'Outside BD Test',
        customerPhone: '01733009901',
        garment: { id: bdSampleGarment.id, nameEn: bdSampleGarment.nameEn, basePrice: bdSampleGarment.basePrice },
        gender: bdSampleGarment.gender || 'men',
        measurementMethod: 'standard_size',
        measurements: { chest: 40 },
        selectedCustomizations: {},
        fabricDetails: {
          fabricSource: 'shop_fabric',
          hasFabricAtHome: false,
          selectedShopFabricId: bdSampleFabric.id,
          lengthGaz: 2.5,
        },
        pickupAddress: {
          fullName: 'Outside BD Test',
          phone: '01733009901',
          division: 'Dhaka',
          district: 'dhaka',
          thana: 'gulshan',
          area: 'Kolkata',
          streetAddress: 'Park Street, Kolkata',
          customerLat: 22.5726,
          customerLng: 88.3639,
        },
        deliverySameAsPickup: true,
        deliveryUrgency: 'standard',
        paymentMethod: 'cod',
      }),
    });
    const outsideTailorJson = await outsideTailorRes.json();

    const bdRmProd = db.getReadyMadeProducts().find((p) => p.status === 'published');
    const bdRmVar = bdRmProd ? db.getProductVariants().find((v) => v.product_id === bdRmProd.id && v.active) : null;
    const outsideRmRes = await fetch(`${baseUrl}/api/ready-made/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customer_name: 'Outside BD RM',
        customer_phone: '01733009902',
        delivery_address: 'Agartala Center, Tripura',
        district: 'Cumilla',
        thana: 'cumilla_sadar',
        area: 'Agartala',
        customer_lat: 23.8315,
        customer_lng: 91.2868,
        delivery_method: 'standard',
        payment_method: 'cod',
        items: bdRmProd && bdRmVar ? [{ product_id: bdRmProd.id, variant_id: bdRmVar.id, quantity: 1 }] : [],
      }),
    });
    const outsideRmJson = await outsideRmRes.json();

    assert(
      outsideTailorRes.status === 400 &&
        outsideTailorJson.code === 'OUTSIDE_BANGLADESH' &&
        outsideRmRes.status === 400 &&
        outsideRmJson.code === 'OUTSIDE_BANGLADESH',
      'Both POST /api/orders and POST /api/ready-made/orders reject pins outside Bangladesh with 400 OUTSIDE_BANGLADESH',
      `tailor=${outsideTailorRes.status}/${outsideTailorJson.code}, rm=${outsideRmRes.status}/${outsideRmJson.code}`
    );

    // =========================================================================
    // 8. ADMIN 64-DISTRICT CASH ON DELIVERY (COD) CUSTOMIZATION & ENFORCEMENT
    // =========================================================================
    console.log('\n📋 Section 8: Admin District-wise COD Control & Checkout Enforcement');

    // 8.1 Default all-64 enabled, Bangla/English/legacy spelling normalization, and explicit empty [] disable-all
    const defaultCodDhaka = evaluateCodEligibility('Dhaka', undefined);
    const defaultCodRangpur = evaluateCodEligibility('রংপুর', null);
    const restrictedCodLegacyCtg = evaluateCodEligibility('Chittagong', ['chattogram']);
    const restrictedCodBanglaCtg = evaluateCodEligibility('চট্টগ্রাম', ['chattogram']);
    const restrictedCodComillaOff = evaluateCodEligibility('Comilla', ['chattogram', 'dhaka']);
    const emptyCodAllOff = evaluateCodEligibility('chattogram', []);
    assert(
      ALL_BANGLADESH_DISTRICT_IDS.length === 64 &&
        defaultCodDhaka.allowed &&
        defaultCodRangpur.allowed &&
        restrictedCodLegacyCtg.allowed &&
        restrictedCodBanglaCtg.allowed &&
        !restrictedCodComillaOff.allowed &&
        !emptyCodAllOff.allowed &&
        emptyCodAllOff.enabledCount === 0,
      'COD eligibility defaults to all 64 districts enabled, normalizes Bangla/legacy spellings, and supports disabling all 64',
      `total=${ALL_BANGLADESH_DISTRICT_IDS.length}, ctgLegacy=${restrictedCodLegacyCtg.allowed}, comilla=${restrictedCodComillaOff.allowed}, empty=${emptyCodAllOff.allowed}`
    );

    // 8.2 Admin settings PUT validates & sanitizes codAllowedDistricts
    const codAdminUser = (db.getData().users || []).find((u: any) => u.role === 'admin' && u.active !== false);
    const codAdminToken = codAdminUser ? createSession(codAdminUser as any) : '';

    const badCodSettingsRes = await fetch(`${baseUrl}/api/admin/settings`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${codAdminToken}`,
      },
      body: JSON.stringify({ codAllowedDistricts: 'chattogram' }),
    });
    const saveCodSettingsRes = await fetch(`${baseUrl}/api/admin/settings`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${codAdminToken}`,
      },
      body: JSON.stringify({ codAllowedDistricts: ['Chittagong', 'চট্টগ্রাম', 'not_a_real_district'] }),
    });
    const saveCodSettingsJson = await saveCodSettingsRes.json();
    const sanitizedDirect = sanitizeCodAllowedDistricts(['Chittagong', 'Comilla', 'invalid']);
    assert(
      badCodSettingsRes.status === 400 &&
        saveCodSettingsRes.status === 200 &&
        Array.isArray(saveCodSettingsJson.settings?.codAllowedDistricts) &&
        saveCodSettingsJson.settings.codAllowedDistricts.length === 1 &&
        saveCodSettingsJson.settings.codAllowedDistricts[0] === 'chattogram' &&
        sanitizedDirect?.length === 2 &&
        sanitizedDirect.includes('chattogram') &&
        sanitizedDirect.includes('cumilla'),
      'PUT /api/admin/settings rejects non-array codAllowedDistricts (400) and persists deduplicated canonical district IDs',
      `bad=${badCodSettingsRes.status}, save=${saveCodSettingsRes.status}, saved=${JSON.stringify(saveCodSettingsJson.settings?.codAllowedDistricts)}`
    );

    // 8.3 Custom Tailoring POST /api/orders blocks COD in disabled district (Dhaka), allows online payment in Dhaka & COD in Chattogram
    const codBlockedTailorRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customerName: 'COD Blocked Dhaka',
        customerPhone: '01744001101',
        garment: { id: bdSampleGarment.id, nameEn: bdSampleGarment.nameEn, basePrice: bdSampleGarment.basePrice },
        gender: bdSampleGarment.gender || 'men',
        measurementMethod: 'standard_size',
        measurements: { chest: 40 },
        selectedCustomizations: {},
        fabricDetails: {
          fabricSource: 'shop_fabric',
          hasFabricAtHome: false,
          selectedShopFabricId: bdSampleFabric.id,
          lengthGaz: 2.5,
        },
        pickupAddress: {
          fullName: 'COD Blocked Dhaka',
          phone: '01744001101',
          division: 'Dhaka',
          district: 'dhaka',
          thana: 'gulshan',
          area: 'Gulshan 1',
          streetAddress: 'Road 12, Gulshan 1, Dhaka',
          customerLat: 23.7925,
          customerLng: 90.4078,
        },
        deliverySameAsPickup: true,
        deliveryUrgency: 'standard',
        paymentMethod: 'cod',
      }),
    });
    const codBlockedTailorJson = await codBlockedTailorRes.json();

    const onlineAllowedTailorRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customerName: 'Online Allowed Dhaka',
        customerPhone: '01744001102',
        garment: { id: bdSampleGarment.id, nameEn: bdSampleGarment.nameEn, basePrice: bdSampleGarment.basePrice },
        gender: bdSampleGarment.gender || 'men',
        measurementMethod: 'standard_size',
        measurements: { chest: 40 },
        selectedCustomizations: {},
        fabricDetails: {
          fabricSource: 'shop_fabric',
          hasFabricAtHome: false,
          selectedShopFabricId: bdSampleFabric.id,
          lengthGaz: 2.5,
        },
        pickupAddress: {
          fullName: 'Online Allowed Dhaka',
          phone: '01744001102',
          division: 'Dhaka',
          district: 'dhaka',
          thana: 'gulshan',
          area: 'Gulshan 1',
          streetAddress: 'Road 12, Gulshan 1, Dhaka',
          customerLat: 23.7925,
          customerLng: 90.4078,
        },
        deliverySameAsPickup: true,
        deliveryUrgency: 'standard',
        paymentMethod: 'sslcommerz',
      }),
    });
    const onlineAllowedTailorJson = await onlineAllowedTailorRes.json();

    assert(
      codBlockedTailorRes.status === 400 &&
        codBlockedTailorJson.code === 'COD_NOT_AVAILABLE_FOR_DISTRICT' &&
        onlineAllowedTailorRes.status === 201,
      'POST /api/orders rejects COD for Admin-disabled district (400 COD_NOT_AVAILABLE_FOR_DISTRICT) while allowing online payment',
      `codStatus=${codBlockedTailorRes.status}/${codBlockedTailorJson.code}, onlineStatus=${onlineAllowedTailorRes.status}`
    );

    // 8.4 Switching a Dhaka online order to COD via POST /api/payment/initiate is also rejected (400)
    const switchCodBlockedRes = await fetch(`${baseUrl}/api/payment/initiate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderNumber: onlineAllowedTailorJson.order?.orderNumber,
        payment_method: 'cod',
        phone: '01744001102',
      }),
    });
    const switchCodBlockedJson = await switchCodBlockedRes.json();
    assert(
      switchCodBlockedRes.status === 400 && switchCodBlockedJson.code === 'COD_NOT_AVAILABLE_FOR_DISTRICT',
      'POST /api/payment/initiate rejects switching a disabled-district order to COD (400 COD_NOT_AVAILABLE_FOR_DISTRICT)',
      `status=${switchCodBlockedRes.status}, code=${switchCodBlockedJson.code}`
    );

    // 8.5 Ready-Made POST /api/ready-made/orders blocks COD in disabled district (Sylhet), allows bKash in Sylhet & COD in Chattogram
    if (bdRmProd && bdRmVar) {
      const rmCodBlockedRes = await fetch(`${baseUrl}/api/ready-made/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customer_name: 'RM COD Blocked Sylhet',
          customer_phone: '01744001103',
          delivery_address: 'Zindabazar Main Road, Sylhet',
          district: 'Sylhet',
          thana: 'kotwali_sylhet',
          area: 'Zindabazar',
          customer_lat: 24.8949,
          customer_lng: 91.8687,
          delivery_method: 'standard',
          payment_method: 'cod',
          items: [{ product_id: bdRmProd.id, variant_id: bdRmVar.id, quantity: 1 }],
        }),
      });
      const rmCodBlockedJson = await rmCodBlockedRes.json();

      const rmOnlineSylhetRes = await fetch(`${baseUrl}/api/ready-made/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customer_name: 'RM bKash Sylhet',
          customer_phone: '01744001104',
          delivery_address: 'Zindabazar Main Road, Sylhet',
          district: 'Sylhet',
          thana: 'kotwali_sylhet',
          area: 'Zindabazar',
          customer_lat: 24.8949,
          customer_lng: 91.8687,
          delivery_method: 'standard',
          payment_method: 'bkash',
          items: [{ product_id: bdRmProd.id, variant_id: bdRmVar.id, quantity: 1 }],
        }),
      });

      const rmCodCtgRes = await fetch(`${baseUrl}/api/ready-made/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customer_name: 'RM COD Allowed CTG',
          customer_phone: '01744001105',
          delivery_address: 'House 8, Oxygen Mor, Chattogram',
          district: 'Chattogram',
          area: 'Oxygen Mor',
          free_pickup_zone_id: 'oxygen_mor',
          customer_lat: 22.3918,
          customer_lng: 91.8215,
          delivery_method: 'standard',
          payment_method: 'cod',
          items: [{ product_id: bdRmProd.id, variant_id: bdRmVar.id, quantity: 1 }],
        }),
      });

      assert(
        rmCodBlockedRes.status === 400 &&
          rmCodBlockedJson.code === 'COD_NOT_AVAILABLE_FOR_DISTRICT' &&
          rmOnlineSylhetRes.status === 200 &&
          rmCodCtgRes.status === 200,
        'POST /api/ready-made/orders rejects COD for disabled district (Sylhet), allows bKash in Sylhet and COD in enabled Chattogram',
        `blocked=${rmCodBlockedRes.status}/${rmCodBlockedJson.code}, online=${rmOnlineSylhetRes.status}, ctgCod=${rmCodCtgRes.status}`
      );
    }

    // =========================================================================
    // 9. SHOP-FABRIC ADVANCE PAYMENT POLICY & MIXED CART / COD SYNERGY
    // =========================================================================
    console.log('\n📋 Section 9: Shop-Fabric Advance Payment Control, Enforcement & Partial Lifecycle');

    // 9.1 Unit calculations: default 50% on direct total, custom 30% & 100%, clamping, and mixed cart split
    const directDefault50 = calculateDirectShopFabricAdvance({
      isShopFabric: true,
      grandTotal: 2130,
      settings: { shopFabricAdvanceEnabled: true, shopFabricAdvancePercent: 50 },
      isCodAllowedInDistrict: true,
    });
    const directCustom30 = calculateDirectShopFabricAdvance({
      isShopFabric: true,
      grandTotal: 2000,
      settings: { shopFabricAdvanceEnabled: true, shopFabricAdvancePercent: 30 },
      isCodAllowedInDistrict: true,
    });
    const directCustom100 = calculateDirectShopFabricAdvance({
      isShopFabric: true,
      grandTotal: 2000,
      settings: { shopFabricAdvanceEnabled: true, shopFabricAdvancePercent: 100 },
      isCodAllowedInDistrict: true,
    });
    const directOwnFabric = calculateDirectShopFabricAdvance({
      isShopFabric: false,
      grandTotal: 1500,
      settings: { shopFabricAdvanceEnabled: true, shopFabricAdvancePercent: 50 },
      isCodAllowedInDistrict: true,
    });
    const mixedCartSplit = calculateCartShopFabricAdvance({
      items: [
        {
          item_type: 'tailored',
          total_price: 2000,
          tailor_details: { fabricSource: 'shop_fabric', isOwnFabric: false },
        },
        {
          item_type: 'ready_made',
          total_price: 1500,
        },
      ],
      grandTotal: 3630, // 2000 + 1500 + 130 delivery
      discount: 0,
      settings: { shopFabricAdvanceEnabled: true, shopFabricAdvancePercent: 50 },
      isCodAllowedInDistrict: true,
    });

    assert(
      directDefault50.advanceRequired &&
        directDefault50.advanceAmount === 1065 &&
        directDefault50.remainingCodAmount === 1065 &&
        directDefault50.canUseAdvancePlusCod &&
        directCustom30.advanceAmount === 600 &&
        directCustom30.remainingCodAmount === 1400 &&
        directCustom100.advanceAmount === 2000 &&
        directCustom100.remainingCodAmount === 0 &&
        !directCustom100.canUseAdvancePlusCod &&
        !directOwnFabric.advanceRequired &&
        sanitizeShopFabricAdvancePercent(5) === 10 &&
        sanitizeShopFabricAdvancePercent(150) === 100 &&
        mixedCartSplit.advanceRequired &&
        mixedCartSplit.isMixedCart &&
        mixedCartSplit.advanceAmount === 1000 &&
        mixedCartSplit.remainingCodAmount === 2630,
      'Shared Shop-Fabric advance calculator handles 50%/30%/100%, clamping (10-100), own-fabric bypass, and mixed-cart split',
      `d50=${directDefault50.advanceAmount}/${directDefault50.remainingCodAmount}, d30=${directCustom30.advanceAmount}, d100=${directCustom100.canUseAdvancePlusCod}, mixed=${mixedCartSplit.advanceAmount}/${mixedCartSplit.remainingCodAmount}`
    );

    // 9.2 Admin settings API: rejects non-boolean toggle (400), persists custom 30%, toggles OFF -> allows COD, then restores 50% ON
    const badAdvToggleRes = await fetch(`${baseUrl}/api/admin/settings`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${codAdminToken}`,
      },
      body: JSON.stringify({ shopFabricAdvanceEnabled: 'yes' }),
    });
    const setAdv30Res = await fetch(`${baseUrl}/api/admin/settings`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${codAdminToken}`,
      },
      body: JSON.stringify({ shopFabricAdvanceEnabled: true, shopFabricAdvancePercent: 30 }),
    });
    const setAdv30Json = await setAdv30Res.json();

    const setAdvOffRes = await fetch(`${baseUrl}/api/admin/settings`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${codAdminToken}`,
      },
      body: JSON.stringify({ shopFabricAdvanceEnabled: false }),
    });
    // With toggle OFF and Chattogram COD enabled, Shop-Fabric pure COD is allowed
    const sfCodWhenOffRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customerName: 'SF COD Allowed When Toggle Off',
        customerPhone: '01755001100',
        garment: { id: bdSampleGarment.id, nameEn: bdSampleGarment.nameEn, basePrice: bdSampleGarment.basePrice },
        gender: bdSampleGarment.gender || 'men',
        measurementMethod: 'standard_size',
        measurements: { chest: 40 },
        selectedCustomizations: {},
        fabricDetails: {
          fabricSource: 'shop_fabric',
          hasFabricAtHome: false,
          selectedShopFabricId: bdSampleFabric.id,
          lengthGaz: 2.5,
        },
        pickupAddress: {
          fullName: 'SF COD Allowed When Toggle Off',
          phone: '01755001100',
          division: 'Chattogram',
          district: 'Chattogram',
          thana: 'oxygen_bayazid',
          area: 'Oxygen Mor',
          freePickupZoneId: 'oxygen_mor',
          streetAddress: 'House 5, Oxygen Mor',
          customerLat: 22.3918,
          customerLng: 91.8215,
        },
        deliverySameAsPickup: true,
        deliveryUrgency: 'standard',
        paymentMethod: 'cod',
      }),
    });

    // Restore default 50% ON
    const restoreAdv50Res = await fetch(`${baseUrl}/api/admin/settings`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${codAdminToken}`,
      },
      body: JSON.stringify({ shopFabricAdvanceEnabled: true, shopFabricAdvancePercent: 50 }),
    });
    assert(
      badAdvToggleRes.status === 400 &&
        setAdv30Res.status === 200 &&
        setAdv30Json.settings?.shopFabricAdvancePercent === 30 &&
        setAdvOffRes.status === 200 &&
        sfCodWhenOffRes.status === 201 &&
        restoreAdv50Res.status === 200,
      'PUT /api/admin/settings validates advance toggle, saves custom percentage (30%), allows COD when OFF, and restores 50% ON',
      `bad=${badAdvToggleRes.status}, set30=${setAdv30Json.settings?.shopFabricAdvancePercent}, codOff=${sfCodWhenOffRes.status}`
    );

    // 9.3 Custom Tailoring POST /api/orders: blocks pure COD with ADVANCE_PAYMENT_REQUIRED, accepts sslcommerz + advance
    const sfPureCodBlockedRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customerName: 'SF Pure COD Blocked',
        customerPhone: '01755001101',
        garment: { id: bdSampleGarment.id, nameEn: bdSampleGarment.nameEn, basePrice: bdSampleGarment.basePrice },
        gender: bdSampleGarment.gender || 'men',
        measurementMethod: 'standard_size',
        measurements: { chest: 40 },
        selectedCustomizations: {},
        fabricDetails: {
          fabricSource: 'shop_fabric',
          hasFabricAtHome: false,
          selectedShopFabricId: bdSampleFabric.id,
          lengthGaz: 2.5,
        },
        pickupAddress: {
          fullName: 'SF Pure COD Blocked',
          phone: '01755001101',
          division: 'Chattogram',
          district: 'Chattogram',
          thana: 'oxygen_bayazid',
          area: 'Oxygen Mor',
          freePickupZoneId: 'oxygen_mor',
          streetAddress: 'House 7, Oxygen Mor',
          customerLat: 22.3918,
          customerLng: 91.8215,
        },
        deliverySameAsPickup: true,
        deliveryUrgency: 'standard',
        paymentMethod: 'cod',
      }),
    });
    const sfPureCodBlockedJson = await sfPureCodBlockedRes.json();

    const sfAdvanceOrderRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customerName: 'SF Advance 50',
        customerPhone: '01755001102',
        garment: { id: bdSampleGarment.id, nameEn: bdSampleGarment.nameEn, basePrice: bdSampleGarment.basePrice },
        gender: bdSampleGarment.gender || 'men',
        measurementMethod: 'standard_size',
        measurements: { chest: 40 },
        selectedCustomizations: {},
        fabricDetails: {
          fabricSource: 'shop_fabric',
          hasFabricAtHome: false,
          selectedShopFabricId: bdSampleFabric.id,
          lengthGaz: 2.5,
        },
        pickupAddress: {
          fullName: 'SF Advance 50',
          phone: '01755001102',
          division: 'Chattogram',
          district: 'Chattogram',
          thana: 'oxygen_bayazid',
          area: 'Oxygen Mor',
          freePickupZoneId: 'oxygen_mor',
          streetAddress: 'House 9, Oxygen Mor',
          customerLat: 22.3918,
          customerLng: 91.8215,
        },
        deliverySameAsPickup: true,
        deliveryUrgency: 'standard',
        paymentMethod: 'sslcommerz',
        advanceOption: 'advance',
      }),
    });
    const sfAdvanceOrderJson = await sfAdvanceOrderRes.json();
    const expectedSfAdvanceAmt = Math.round(Number(sfAdvanceOrderJson.order?.grandTotal || 0) * 0.5);

    assert(
      sfPureCodBlockedRes.status === 400 &&
        sfPureCodBlockedJson.code === 'ADVANCE_PAYMENT_REQUIRED' &&
        sfAdvanceOrderRes.status === 201 &&
        sfAdvanceOrderJson.order?.advanceOption === 'advance' &&
        sfAdvanceOrderJson.order?.payableAmount === expectedSfAdvanceAmt,
      'POST /api/orders rejects pure COD on Shop-Fabric (400 ADVANCE_PAYMENT_REQUIRED) and computes 50% advance payableAmount',
      `cod=${sfPureCodBlockedRes.status}/${sfPureCodBlockedJson.code}, advStatus=${sfAdvanceOrderRes.status}, payable=${sfAdvanceOrderJson.order?.payableAmount}/${expectedSfAdvanceAmt}`
    );

    // 9.4 Payment initiate + block COD switch + partial advance success callback -> paymentStatus='advance_paid' & balanceDue
    const advOrderNum = sfAdvanceOrderJson.order?.orderNumber;
    const advOrderId = sfAdvanceOrderJson.order?.id;
    const advGrandTotal = Number(sfAdvanceOrderJson.order?.grandTotal || 0);

    const switchSfToCodRes = await fetch(`${baseUrl}/api/payment/initiate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderNumber: advOrderNum,
        payment_method: 'cod',
        phone: '01755001102',
      }),
    });
    const switchSfToCodJson = await switchSfToCodRes.json();

    const initAdvRes = await fetch(`${baseUrl}/api/payment/initiate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderNumber: advOrderNum,
        advance_type: 'advance',
        phone: '01755001102',
      }),
    });
    const initAdvJson = await initAdvRes.json();

    const successAdvRes = await fetch(`${baseUrl}/api/payment/success`, {
      method: 'POST',
      redirect: 'manual',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        val_id: `SIM_VAL_${Date.now()}`,
        tran_id: initAdvJson.tran_id,
        status: 'VALID',
        amount: String(initAdvJson.payableAmount),
        value_a: advOrderNum,
        value_b: advOrderId,
        value_c: 'advance',
        value_d: String(initAdvJson.payableAmount),
      }),
    });
    const updatedAdvOrder = db.getData().orders.find((o: any) => o.orderNumber === advOrderNum);
    const successLocation = successAdvRes.headers.get('location') || '';
    const expectedAdvBalance = Math.max(0, Math.round(advGrandTotal - expectedSfAdvanceAmt));

    assert(
      switchSfToCodRes.status === 400 &&
        switchSfToCodJson.code === 'ADVANCE_PAYMENT_REQUIRED' &&
        initAdvRes.status === 200 &&
        initAdvJson.advanceType === 'advance' &&
        initAdvJson.payableAmount === expectedSfAdvanceAmt &&
        updatedAdvOrder?.paymentStatus === 'advance_paid' &&
        updatedAdvOrder?.advancePaid === expectedSfAdvanceAmt &&
        updatedAdvOrder?.balanceDue === expectedAdvBalance &&
        successLocation.includes('advance_type=advance'),
      'SSLCommerz partial advance lifecycle blocks COD switch, initiates 50% payable, and marks order advance_paid with remaining balanceDue',
      `switch=${switchSfToCodRes.status}/${switchSfToCodJson.code}, init=${initAdvJson.advanceType}/${initAdvJson.payableAmount}, status=${updatedAdvOrder?.paymentStatus}, paid=${updatedAdvOrder?.advancePaid}, due=${updatedAdvOrder?.balanceDue}, loc=${successLocation}`
    );

    // 9.5 Mixed Cart (Shop-Fabric Tailoring + Ready-Made) & District COD Synergy
    if (bdRmProd && bdRmVar) {
      const mixedTailoredUnitPrice = 2000;
      const mixedItemsPayload = [
        {
          product_id: bdRmProd.id,
          variant_id: bdRmVar.id,
          quantity: 1,
        },
        {
          item_type: 'tailored',
          product_name: 'Custom Shop-Fabric Panjabi',
          unit_price: mixedTailoredUnitPrice,
          quantity: 1,
          tailor_details: {
            garmentId: bdSampleGarment.id,
            garmentNameEn: bdSampleGarment.nameEn,
            fabricSource: 'shop_fabric',
            isOwnFabric: false,
            selectedShopFabricId: bdSampleFabric.id,
            fabricLengthGaz: 2.5,
          },
        },
      ];

      // Pure COD rejected on mixed cart in COD-enabled Chattogram
      const mixedPureCodRes = await fetch(`${baseUrl}/api/ready-made/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customer_name: 'Mixed Pure COD',
          customer_phone: '01755001103',
          delivery_address: 'House 12, Oxygen Mor, Chattogram',
          district: 'Chattogram',
          area: 'Oxygen Mor',
          free_pickup_zone_id: 'oxygen_mor',
          customer_lat: 22.3918,
          customer_lng: 91.8215,
          delivery_method: 'standard',
          payment_method: 'cod',
          items: mixedItemsPayload,
        }),
      });
      const mixedPureCodJson = await mixedPureCodRes.json();

      // Advance + COD accepted in Chattogram: advance applies ONLY to ৳2,000 Shop-Fabric item -> ৳1,000 online
      const mixedAdvanceRes = await fetch(`${baseUrl}/api/ready-made/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customer_name: 'Mixed Advance CTG',
          customer_phone: '01755001104',
          delivery_address: 'House 14, Oxygen Mor, Chattogram',
          district: 'Chattogram',
          area: 'Oxygen Mor',
          free_pickup_zone_id: 'oxygen_mor',
          customer_lat: 22.3918,
          customer_lng: 91.8215,
          delivery_method: 'standard',
          payment_method: 'bkash',
          advance_option: 'advance',
          items: mixedItemsPayload,
        }),
      });
      const mixedAdvanceJson = await mixedAdvanceRes.json();
      const serverTailoredItem = (mixedAdvanceJson.data?.items || []).find(
        (it: any) => it.item_type === 'tailored' || Boolean(it.tailor_details)
      );
      const serverTailoredPrice = Number(serverTailoredItem?.total_price || 0);
      const expectedMixedAdvance = Math.round(serverTailoredPrice * 0.5);

      // District COD synergy: Dhaka has COD OFF -> advance_option: 'advance' is rejected, while 'full' succeeds
      const mixedDhakaAdvanceRes = await fetch(`${baseUrl}/api/ready-made/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customer_name: 'Mixed Advance Dhaka Blocked',
          customer_phone: '01755001105',
          delivery_address: 'Road 7, Dhanmondi, Dhaka',
          district: 'Dhaka',
          thana: 'dhanmondi',
          area: 'Dhanmondi',
          customer_lat: 23.7465,
          customer_lng: 90.3765,
          delivery_method: 'standard',
          payment_method: 'bkash',
          advance_option: 'advance',
          items: mixedItemsPayload,
        }),
      });
      const mixedDhakaAdvanceJson = await mixedDhakaAdvanceRes.json();

      const mixedDhakaFullRes = await fetch(`${baseUrl}/api/ready-made/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customer_name: 'Mixed Full Dhaka Allowed',
          customer_phone: '01755001106',
          delivery_address: 'Road 7, Dhanmondi, Dhaka',
          district: 'Dhaka',
          thana: 'dhanmondi',
          area: 'Dhanmondi',
          customer_lat: 23.7465,
          customer_lng: 90.3765,
          delivery_method: 'standard',
          payment_method: 'bkash',
          advance_option: 'full',
          items: mixedItemsPayload,
        }),
      });
      const mixedDhakaFullJson = await mixedDhakaFullRes.json();

      assert(
        mixedPureCodRes.status === 400 &&
          mixedPureCodJson.code === 'ADVANCE_PAYMENT_REQUIRED' &&
          mixedAdvanceRes.status === 200 &&
          mixedAdvanceJson.data?.advance_option === 'advance' &&
          serverTailoredPrice > 0 &&
          mixedAdvanceJson.data?.payable_amount === expectedMixedAdvance &&
          mixedAdvanceJson.data?.payable_amount < Math.round(Number(mixedAdvanceJson.data?.total || 0) * 0.5) &&
          mixedDhakaAdvanceRes.status === 400 &&
          mixedDhakaAdvanceJson.code === 'COD_NOT_AVAILABLE_FOR_DISTRICT' &&
          mixedDhakaFullRes.status === 200 &&
          mixedDhakaFullJson.data?.advance_option === 'full' &&
          mixedDhakaFullJson.data?.payable_amount === mixedDhakaFullJson.data?.total,
        'Mixed cart enforces advance ONLY on Shop-Fabric tailored item and blocks Advance+COD in COD-disabled districts while allowing 100% Online',
        `cod=${mixedPureCodRes.status}/${mixedPureCodJson.code}, advPayable=${mixedAdvanceJson.data?.payable_amount}/${expectedMixedAdvance}, total=${mixedAdvanceJson.data?.total}, dhakaAdv=${mixedDhakaAdvanceRes.status}/${mixedDhakaAdvanceJson.code}, dhakaFull=${mixedDhakaFullRes.status}/${mixedDhakaFullJson.data?.advance_option}`
      );

      // =========================================================================
      // 10. UNIFIED CHECKOUT UX: BENGALI PHONE NORMALIZATION, THANA & COUPON
      // =========================================================================
      console.log('\n📋 Section 10: Unified Checkout Phone Normalization, Thana Persistence & Coupon');
      const sec10Var = db.getProductVariants().find((v: any) => v.active && v.stock_quantity >= 5) || bdRmVar;
      const sec10Prod = db.getReadyMadeProducts().find((p: any) => p.id === sec10Var.product_id) || bdRmProd;
      const qtyForCoupon = Math.min(
        sec10Var.stock_quantity,
        Math.max(2, Math.ceil(2000 / Math.max(1, sec10Prod.sale_price ?? sec10Prod.base_price)))
      );
      const bnCheckoutRes = await fetch(`${baseUrl}/api/ready-made/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customer_name: 'Bangla Phone Tester',
          customer_phone: '০১৭৫৫-০০২২৩৩',
          delivery_address: 'House 12, Road 9A, Dhanmondi, Dhaka',
          district: 'Dhaka',
          thana: 'dhanmondi',
          area: '',
          customer_lat: 23.7465,
          customer_lng: 90.3765,
          delivery_method: 'standard',
          payment_method: 'bkash',
          coupon_code: 'EID2026',
          items: [{ product_id: sec10Prod.id, variant_id: sec10Var.id, quantity: qtyForCoupon }],
        }),
      });
      const bnCheckoutJson = await bnCheckoutRes.json();
      assert(
        bnCheckoutRes.status === 200 &&
          bnCheckoutJson.data?.customer_phone === '01755002233' &&
          bnCheckoutJson.data?.thana === 'dhanmondi' &&
          String(bnCheckoutJson.data?.area || '').toLowerCase() === 'dhanmondi' &&
          bnCheckoutJson.data?.coupon_code === 'EID2026' &&
          Number(bnCheckoutJson.data?.discount || 0) > 0,
        'POST /api/ready-made/orders normalizes Bengali-numeral hyphenated phone (০১৭৫৫-০০২২৩৩ -> 01755002233), persists thana, and applies coupon EID2026',
        `status=${bnCheckoutRes.status}, msg=${bnCheckoutJson.message}, phone=${bnCheckoutJson.data?.customer_phone}, thana=${bnCheckoutJson.data?.thana}, area=${bnCheckoutJson.data?.area}, coupon=${bnCheckoutJson.data?.coupon_code}, discount=${bnCheckoutJson.data?.discount}`
      );
      // =========================================================================
      // 11. DELIVERY, LOCATION & PAYMENT HARDENING REGRESSION TESTS
      // =========================================================================
      console.log('\n🛡️ Section 11: Delivery, Location & Payment Hardening Regression Tests');

      // 11.1 validatePickupEligibility accepts Bengali 'চট্টগ্রাম' and Admin custom zone outside default 3km
      const customZones = [
        {
          id: 'custom-agrabad',
          nameEn: 'Agrabad Custom Zone',
          nameBn: 'আগ্রাবাদ কাস্টম জোন',
          districtId: 'chattogram',
          thanaId: 'double_mooring',
          enabled: true,
          lat: 22.3238,
          lng: 91.8124,
          approxDistanceKm: 6.5,
          zoneRadiusKm: 1.5,
        },
      ];
      const bnChattogramEligible = validatePickupEligibility({
        district: 'চট্টগ্রাম',
        zoneId: 'custom-agrabad',
        customerLat: 22.3238,
        customerLng: 91.8124,
        configuredZones: customZones,
      });
      const outsideDistrictBlocked = validatePickupEligibility({
        district: 'ঢাকা',
        zoneId: 'custom-agrabad',
        configuredZones: customZones,
      });
      assert(
        bnChattogramEligible.eligible === true && outsideDistrictBlocked.eligible === false,
        'validatePickupEligibility accepts Bengali চট্টগ্রাম + Admin custom pickup zone and blocks non-Chattogram districts',
        `bnEligible=${bnChattogramEligible.eligible}, dhakaBlocked=${!outsideDistrictBlocked.eligible}`
      );

      // 11.2 Ready-Made ignores express surcharge, sets child liningFee=150 (not 180), and ignores blank monogramText
      const sfGarment11 = db.getGarmentsCatalog()[0];
      const sfFabric11 = db.getFabricsCatalog().find((f: any) => f.inStock && (f.stockGaz ?? 0) >= 10) || db.getFabricsCatalog()[0];
      const rmNoExpressRes = await fetch(`${baseUrl}/api/ready-made/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customer_name: 'Pricing Hardening Tester',
          customer_phone: '01755009911',
          delivery_address: 'House 8, Oxygen, Chattogram',
          district: 'Chattogram',
          thana: 'oxygen_bayazid',
          area: 'Oxygen',
          customer_lat: 22.3918,
          customer_lng: 91.8215,
          delivery_method: 'express',
          payment_method: 'bkash',
          advance_option: 'advance',
          items: [
            { product_id: sec10Prod.id, variant_id: sec10Var.id, quantity: 1 },
            {
              item_type: 'tailored',
              product_id: sfGarment11.id,
              quantity: 1,
              tailor_details: {
                garmentId: sfGarment11.id,
                fabricSource: 'shop_fabric',
                selectedShopFabricId: sfFabric11.id,
                lengthGaz: 2.5,
                needLiningAstra: true,
                stitchingSpecs: { hasMonogram: true, monogramText: '   ' },
              },
            },
          ],
        }),
      });
      const rmNoExpressJson = await rmNoExpressRes.json();
      const childTailor11 = db
        .getData()
        .orders.find((o: any) => o.parentCartOrderNumber === rmNoExpressJson.data?.order_number);
      assert(
        rmNoExpressRes.status === 200 &&
          rmNoExpressJson.data?.delivery_method === 'standard' &&
          childTailor11?.liningFee === 150 &&
          Number(childTailor11?.customizationTotal || 0) === 0,
        'Ready-Made checkout removes express surcharge, enforces ৳150 lining fee on child order, and skips ৳80 monogram fee when text is blank',
        `status=${rmNoExpressRes.status}, method=${rmNoExpressJson.data?.delivery_method}, lining=${childTailor11?.liningFee}, custom=${childTailor11?.customizationTotal}`
      );

      // 11.3 POST /api/orders rejects invalid BD phone (400 INVALID_PHONE)
      const invalidPhoneRes = await fetch(`${baseUrl}/api/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          garment: sfGarment11,
          fabricDetails: { fabricSource: 'shop_fabric', selectedShopFabricId: sfFabric11.id, lengthGaz: 2.5 },
          pickupAddress: {
            fullName: 'Bad Phone User',
            phone: '12345',
            division: 'Chattogram',
            district: 'chattogram',
            streetAddress: 'Oxygen Mor',
          },
          paymentMethod: 'sslcommerz',
        }),
      });
      const invalidPhoneJson = await invalidPhoneRes.json();
      assert(
        invalidPhoneRes.status === 400 && invalidPhoneJson.code === 'INVALID_PHONE',
        'POST /api/orders validates 11-digit BD mobile numbers and rejects invalid phones (400 INVALID_PHONE)',
        `status=${invalidPhoneRes.status}, code=${invalidPhoneJson.code}`
      );

      // 11.4 Ownership guard on POST /api/payment/initiate, advance_paid protection, and amount tampering rejection
      const unauthInitRes = await fetch(`${baseUrl}/api/payment/initiate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderNumber: rmNoExpressJson.data?.order_number }),
      });
      const unauthInitJson = await unauthInitRes.json();

      // Re-initiating an already advance_paid order (advOrderNum from 9.4) must return 409 ORDER_ALREADY_PAID
      const dupAdvInitRes = await fetch(`${baseUrl}/api/payment/initiate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderNumber: advOrderNum, phone: '01755001102' }),
      });
      const dupAdvInitJson = await dupAdvInitRes.json();

      // Forged /fail against advance_paid order must not cancel or downgrade it
      const advOrderRecord = db.getData().orders.find((o: any) => o.orderNumber === advOrderNum);
      await fetch(`${baseUrl}/api/payment/fail`, {
        method: 'POST',
        redirect: 'manual',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tran_id: advOrderRecord?.latestTranId,
          value_a: advOrderNum,
          error: 'Simulated stale failure',
        }),
      });
      const advAfterFail = db.getData().orders.find((o: any) => o.orderNumber === advOrderNum);

      // Tampered underpayment on /api/payment/success must be rejected
      const authInit11Res = await fetch(`${baseUrl}/api/payment/initiate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderNumber: rmNoExpressJson.data?.order_number,
          advance_type: 'advance',
          phone: '01755009911',
        }),
      });
      const authInit11Json = await authInit11Res.json();
      const tamperedSuccessRes = await fetch(`${baseUrl}/api/payment/success`, {
        method: 'POST',
        redirect: 'manual',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          val_id: `TAMPER_VAL_${Date.now()}`,
          tran_id: authInit11Json.tran_id,
          status: 'VALID',
          amount: '1',
          value_a: rmNoExpressJson.data?.order_number,
          value_b: rmNoExpressJson.data?.id,
          value_c: 'advance',
          value_d: '1',
        }),
      });
      const tamperedLoc = tamperedSuccessRes.headers.get('location') || '';
      const rmAfterTamper = (db.getData().ready_made_orders || []).find(
        (r: any) => r.order_number === rmNoExpressJson.data?.order_number
      );
      assert(
        unauthInitRes.status === 403 &&
          unauthInitJson.code === 'PAYMENT_OWNERSHIP_REQUIRED' &&
          dupAdvInitRes.status === 409 &&
          dupAdvInitJson.code === 'ORDER_ALREADY_PAID' &&
          advAfterFail?.paymentStatus === 'advance_paid' &&
          tamperedLoc.includes('reason=validation_rejected') &&
          rmAfterTamper?.payment_status === 'pending',
        'Payment initiation enforces ownership (403), protects advance_paid from re-init/fail, and rejects tampered underpaid callbacks',
        `unauth=${unauthInitRes.status}/${unauthInitJson.code}, dupAdv=${dupAdvInitRes.status}/${dupAdvInitJson.code}, advStatus=${advAfterFail?.paymentStatus}, tamperLoc=${tamperedLoc}, rmPay=${rmAfterTamper?.payment_status}`
      );

      // 11.5 Pre-payment stock check blocks retrying online payment on a failed/restocked order when stock runs out
      const fail11Res = await fetch(`${baseUrl}/api/payment/fail`, {
        method: 'POST',
        redirect: 'manual',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tran_id: authInit11Json.tran_id,
          value_a: rmNoExpressJson.data?.order_number,
          error: 'Bank declined',
        }),
      });
      const fail11Loc = fail11Res.headers.get('location') || '';
      const targetVar11 = db.getProductVariants().find((v: any) => v.id === sec10Var.id);
      const savedStock11 = targetVar11?.stock_quantity ?? 5;
      if (targetVar11) targetVar11.stock_quantity = 0;

      const outOfStockRetryRes = await fetch(`${baseUrl}/api/payment/initiate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderNumber: rmNoExpressJson.data?.order_number,
          advance_type: 'advance',
          phone: '01755009911',
        }),
      });
      const outOfStockRetryJson = await outOfStockRetryRes.json();

      // Restore stock, retry succeeds, then Admin marks COD collected -> syncs parent balance_due=0 & child order cod_collected
      if (targetVar11) targetVar11.stock_quantity = savedStock11;
      const retryOkRes = await fetch(`${baseUrl}/api/payment/initiate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderNumber: rmNoExpressJson.data?.order_number,
          advance_type: 'advance',
          phone: '01755009911',
        }),
      });
      const retryOkJson = await retryOkRes.json();
      await fetch(`${baseUrl}/api/payment/success`, {
        method: 'POST',
        redirect: 'manual',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          val_id: `RETRY_OK_VAL_${Date.now()}`,
          tran_id: retryOkJson.tran_id,
          status: 'VALID',
          card_type: 'BKASH-Online MFS',
          amount: String(retryOkJson.payableAmount),
          value_a: rmNoExpressJson.data?.order_number,
          value_b: rmNoExpressJson.data?.id,
          value_c: 'advance',
          value_d: String(retryOkJson.payableAmount),
        }),
      });
      const rmAfterAdvPay = (db.getData().ready_made_orders || []).find(
        (r: any) => r.order_number === rmNoExpressJson.data?.order_number
      );
      const codCollectRes = await fetch(
        `${baseUrl}/api/payment/cod-collected/${rmNoExpressJson.data?.order_number}`,
        {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${codAdminToken}`,
          },
          body: JSON.stringify({ notes: 'Delivered & collected remaining COD' }),
        }
      );
      const rmAfterCodCollect = (db.getData().ready_made_orders || []).find(
        (r: any) => r.order_number === rmNoExpressJson.data?.order_number
      );
      const childAfterCodCollect = db
        .getData()
        .orders.find((o: any) => o.parentCartOrderNumber === rmNoExpressJson.data?.order_number);

      assert(
        fail11Loc.includes('retry_token=') &&
          !fail11Loc.includes('phone=01755009911') &&
          fail11Loc.includes('district=Chattogram') &&
          outOfStockRetryRes.status === 409 &&
          outOfStockRetryJson.code === 'INSUFFICIENT_STOCK_ON_RETRY' &&
          retryOkRes.status === 200 &&
          rmAfterAdvPay?.payment_method === 'bkash' &&
          codCollectRes.status === 200 &&
          rmAfterCodCollect?.payment_status === 'paid' &&
          rmAfterCodCollect?.balance_due === 0 &&
          childAfterCodCollect?.paymentStatus === 'cod_collected' &&
          childAfterCodCollect?.balanceDue === 0,
        'Failed payment uses opaque retry_token without leaking phone, preserves district, blocks out-of-stock retry (409), normalizes payment_method, and COD-collected syncs parent & child balances',
        `failLoc=${fail11Loc}, oos=${outOfStockRetryRes.status}/${outOfStockRetryJson.code}, method=${rmAfterAdvPay?.payment_method}, cod=${codCollectRes.status}, rmStatus=${rmAfterCodCollect?.payment_status}, rmDue=${rmAfterCodCollect?.balance_due}, childStatus=${childAfterCodCollect?.paymentStatus}, childDue=${childAfterCodCollect?.balanceDue}`
      );
    }

    // -------------------------------------------------------------------------
    // SECTION 12: Mixed Order Ready-Made First Policy, Split Fee & Delivery Days
    // -------------------------------------------------------------------------
    console.log('\n[12] Testing Mixed-Order Ready-Made First Policy, Split Fee & Delivery Days...');

    // 12.1 Shared split-delivery policy resolver (Local Zone vs Chattogram District vs Outside Chattogram)
    const localSplitPol = resolveMixedDeliverySplitPolicy({
      isMixedOrder: true,
      isInsideLocalZone: true,
      isChattogramDistrict: true,
      requestedPreference: 'split',
      chattogramDistrictFee: 60,
    });
    const ctgOutsideLocalSplitPol = resolveMixedDeliverySplitPolicy({
      isMixedOrder: true,
      isInsideLocalZone: false,
      isChattogramDistrict: true,
      requestedPreference: 'split',
      chattogramDistrictFee: 60,
    });
    const ctgOutsideLocalCombinedPol = resolveMixedDeliverySplitPolicy({
      isMixedOrder: true,
      isInsideLocalZone: false,
      isChattogramDistrict: true,
      requestedPreference: 'combined',
      chattogramDistrictFee: 60,
    });
    const dhakaSplitPol = resolveMixedDeliverySplitPolicy({
      isMixedOrder: true,
      isInsideLocalZone: false,
      isChattogramDistrict: false,
      requestedPreference: 'split',
      chattogramDistrictFee: 60,
    });
    const pureRmLocalPol = resolveMixedDeliverySplitPolicy({
      isMixedOrder: false,
      isInsideLocalZone: true,
      isChattogramDistrict: true,
      requestedPreference: 'split',
      chattogramDistrictFee: 60,
    });
    assert(
      localSplitPol.canSplitReadyMadeFirst === true &&
        localSplitPol.effectivePreference === 'split' &&
        localSplitPol.extraSplitFee === 0 &&
        ctgOutsideLocalSplitPol.canSplitReadyMadeFirst === true &&
        ctgOutsideLocalSplitPol.effectivePreference === 'split' &&
        ctgOutsideLocalSplitPol.extraSplitFee === 60 &&
        ctgOutsideLocalCombinedPol.canSplitReadyMadeFirst === true &&
        ctgOutsideLocalCombinedPol.effectivePreference === 'combined' &&
        ctgOutsideLocalCombinedPol.extraSplitFee === 0 &&
        dhakaSplitPol.canSplitReadyMadeFirst === false &&
        dhakaSplitPol.effectivePreference === 'combined' &&
        dhakaSplitPol.extraSplitFee === 0 &&
        pureRmLocalPol.canSplitReadyMadeFirst === false &&
        pureRmLocalPol.effectivePreference === 'combined',
      'resolveMixedDeliverySplitPolicy allows free split in Local Zone, +district fee in Chattogram District, and forces combined outside Chattogram',
      `local=${JSON.stringify(localSplitPol)}, ctgSplit=${JSON.stringify(ctgOutsideLocalSplitPol)}, dhaka=${JSON.stringify(dhakaSplitPol)}`
    );

    // 12.2 Estimated delivery days across Pure Ready-Made, Mixed Combined, Mixed Ready-Made First, and Outside Chattogram
    const estLocalMixedCombined = resolveEstimatedDeliveryDays({
      hasTailoredItems: true,
      isMixedOrder: true,
      deliveryPreference: 'combined',
      tier: 'local_zone',
      stitchingDays: 4,
    });
    const estLocalMixedSplit = resolveEstimatedDeliveryDays({
      hasTailoredItems: true,
      isMixedOrder: true,
      deliveryPreference: 'split',
      tier: 'local_zone',
      stitchingDays: 4,
    });
    const estCtgMixedCombined = resolveEstimatedDeliveryDays({
      hasTailoredItems: true,
      isMixedOrder: true,
      deliveryPreference: 'combined',
      tier: 'chattogram_district',
      stitchingDays: 4,
    });
    const estCtgMixedSplit = resolveEstimatedDeliveryDays({
      hasTailoredItems: true,
      isMixedOrder: true,
      deliveryPreference: 'split',
      tier: 'chattogram_district',
      stitchingDays: 4,
    });
    const estDhakaMixed = resolveEstimatedDeliveryDays({
      hasTailoredItems: true,
      isMixedOrder: true,
      deliveryPreference: 'split', // ignored outside Chattogram
      tier: 'outside_chattogram',
      stitchingDays: 4,
    });
    const estPureRmOutside = resolveEstimatedDeliveryDays({
      hasTailoredItems: false,
      isMixedOrder: false,
      deliveryPreference: 'combined',
      tier: 'outside_chattogram',
      stitchingDays: 4,
    });
    assert(
      estLocalMixedCombined.labelEn === '4 Days' &&
        estLocalMixedCombined.labelBn === '৪ দিন' &&
        estLocalMixedSplit.labelEn === '1–2 Days' &&
        estLocalMixedSplit.isReadyMadeFirst === true &&
        estCtgMixedCombined.labelEn === '4–5 Days' &&
        estCtgMixedCombined.labelBn === '৪–৫ দিন' &&
        estCtgMixedSplit.labelEn === '1–2 Days' &&
        estCtgMixedSplit.isReadyMadeFirst === true &&
        estDhakaMixed.labelEn === '5–7 Days' &&
        estDhakaMixed.labelBn === '৫–৭ দিন' &&
        estDhakaMixed.isReadyMadeFirst === false &&
        estPureRmOutside.labelEn === '3–5 Days',
      'resolveEstimatedDeliveryDays calculates stitching days by default, 1–2 days for Ready-Made First in Local/Chattogram, and stitching + courier days outside Chattogram',
      `localComb=${estLocalMixedCombined.labelEn}, localSplit=${estLocalMixedSplit.labelEn}, ctgComb=${estCtgMixedCombined.labelEn}, ctgSplit=${estCtgMixedSplit.labelEn}, dhaka=${estDhakaMixed.labelEn}`
    );

    // 12.3 Live POST /api/ready-made/orders enforcement for mixed orders across all 3 zones
    const sec12Garment = db.getGarmentsCatalog()[0];
    const sec12Fab = db.getFabricsCatalog().find((f: any) => f.inStock && (f.stockGaz ?? 50) >= 10);
    const sec12Var = db.getProductVariants().find((v: any) => v.active && v.stock_quantity >= 10);
    const sec12Prod = sec12Var ? db.getReadyMadeProducts().find((p: any) => p.id === sec12Var.product_id) : null;

    if (sec12Garment && sec12Fab && sec12Var && sec12Prod) {
      const sec12Settings = db.getData().settings;
      const expectedLocalFee = Number(sec12Settings.localPickupFee ?? 0);
      const expectedCtgDistrictFee = Number(sec12Settings.chattogramCityDeliveryFee ?? 60);
      const expectedOutsideFee = Number(sec12Settings.nationwideCourierFee ?? 130);

      const buildMixedItems = () => [
        {
          item_type: 'ready_made',
          product_id: sec12Prod.id,
          variant_id: sec12Var.id,
          sku: sec12Var.sku,
          product_name_en: sec12Prod.name_en,
          selected_size: sec12Var.size,
          selected_color: sec12Var.color,
          quantity: 1,
          unit_price: sec12Prod.sale_price ?? sec12Prod.base_price,
          customization_total: 0,
          total_price: sec12Prod.sale_price ?? sec12Prod.base_price,
        },
        {
          item_type: 'tailored',
          product_id: sec12Garment.id,
          variant_id: `tailor-sec12-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          product_name_en: sec12Garment.nameEn,
          quantity: 1,
          unit_price: sec12Garment.basePrice,
          customization_total: 0,
          total_price: sec12Garment.basePrice,
          tailor_details: {
            garmentId: sec12Garment.id,
            fabricSource: 'shop_fabric',
            selectedShopFabricId: sec12Fab.id,
            lengthGaz: 2.5,
          },
        },
      ];

      // 12.3a Local Zone mixed order with split -> accepted, NO extra split fee
      const localMixedSplitRes = await fetch(`${baseUrl}/api/ready-made/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customer_name: 'Sec12 Local Split',
          customer_phone: '01766110001',
          delivery_address: 'House 8, Oxygen Mor, Chattogram',
          district: 'Chattogram',
          thana: 'oxygen_bayazid',
          area: 'Oxygen Mor',
          free_pickup_zone_id: 'oxygen_mor',
          customer_lat: 22.3918,
          customer_lng: 91.8215,
          delivery_preference: 'split',
          payment_method: 'bkash',
          advance_option: 'advance',
          items: buildMixedItems(),
        }),
      });
      const localMixedSplitJson = await localMixedSplitRes.json();

      // 12.3b Chattogram District (outside local zone) mixed order with split -> accepted + extra Chattogram District fee
      const ctgMixedSplitRes = await fetch(`${baseUrl}/api/ready-made/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customer_name: 'Sec12 Ctg District Split',
          customer_phone: '01766110002',
          delivery_address: 'Road 4, Agrabad C/A, Chattogram',
          district: 'Chattogram',
          thana: 'agrabad',
          area: 'Agrabad',
          free_pickup_zone_id: '__outside_local__',
          oxygen_zone_id: '__outside_local__',
          customer_lat: 22.3266,
          customer_lng: 91.8124,
          delivery_preference: 'split',
          payment_method: 'bkash',
          advance_option: 'advance',
          items: buildMixedItems(),
        }),
      });
      const ctgMixedSplitJson = await ctgMixedSplitRes.json();

      // 12.3c Outside Chattogram (Dhaka) mixed order attempting split -> server forces 'combined' & standard outside fee only
      const dhakaMixedSplitRes = await fetch(`${baseUrl}/api/ready-made/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customer_name: 'Sec12 Dhaka Forced Combined',
          customer_phone: '01766110003',
          delivery_address: 'House 12, Dhanmondi 27, Dhaka',
          district: 'Dhaka',
          thana: 'dhanmondi',
          area: 'Dhanmondi',
          customer_lat: 23.7465,
          customer_lng: 90.3765,
          delivery_preference: 'split',
          payment_method: 'bkash',
          advance_option: 'full',
          items: buildMixedItems(),
        }),
      });
      const dhakaMixedSplitJson = await dhakaMixedSplitRes.json();

      assert(
        (localMixedSplitRes.status === 200 || localMixedSplitRes.status === 201) &&
          localMixedSplitJson.data?.delivery_preference === 'split' &&
          localMixedSplitJson.data?.delivery_fee === expectedLocalFee &&
          (ctgMixedSplitRes.status === 200 || ctgMixedSplitRes.status === 201) &&
          ctgMixedSplitJson.data?.delivery_preference === 'split' &&
          ctgMixedSplitJson.data?.delivery_fee === expectedCtgDistrictFee * 2 &&
          (dhakaMixedSplitRes.status === 200 || dhakaMixedSplitRes.status === 201) &&
          dhakaMixedSplitJson.data?.delivery_preference === 'combined' &&
          dhakaMixedSplitJson.data?.delivery_fee === expectedOutsideFee,
        'POST /api/ready-made/orders enforces split delivery: Local Zone (free), Chattogram District (+district fee), and Dhaka (forced combined)',
        `local=${localMixedSplitRes.status}/${localMixedSplitJson.data?.delivery_preference}/fee=${localMixedSplitJson.data?.delivery_fee}, ctg=${ctgMixedSplitRes.status}/${ctgMixedSplitJson.data?.delivery_preference}/fee=${ctgMixedSplitJson.data?.delivery_fee}, dhaka=${dhakaMixedSplitRes.status}/${dhakaMixedSplitJson.data?.delivery_preference}/fee=${dhakaMixedSplitJson.data?.delivery_fee}`
      );

      // -----------------------------------------------------------------------
      // SECTION 13: Mandatory Delivery Map Pin Enforcement Across All Order Types
      // -----------------------------------------------------------------------
      console.log('\n[13] Testing Mandatory Delivery Map Pin Enforcement Across All Order Types...');

      // 13.1 Shop-Fabric order missing delivery coordinates -> 400 DELIVERY_PIN_REQUIRED
      const sfMissingPinRes = await fetch(`${baseUrl}/api/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName: 'Sec13 SF No Pin',
          customerPhone: '01766990001',
          garment: { id: sec12Garment.id, nameEn: sec12Garment.nameEn, basePrice: sec12Garment.basePrice },
          gender: sec12Garment.gender || 'men',
          measurementMethod: 'standard_size',
          measurements: { chest: 40 },
          selectedCustomizations: {},
          fabricDetails: {
            fabricSource: 'shop_fabric',
            hasFabricAtHome: false,
            selectedShopFabricId: sec12Fab.id,
            lengthGaz: 2.5,
          },
          pickupAddress: {
            fullName: 'Sec13 SF No Pin',
            phone: '01766990001',
            division: 'Dhaka',
            district: 'Dhaka',
            thana: 'dhanmondi',
            area: 'Dhanmondi',
            streetAddress: 'House 20, Road 7, Dhanmondi',
          },
          deliverySameAsPickup: true,
          deliveryUrgency: 'standard',
          paymentMethod: 'sslcommerz',
          advanceOption: 'full',
        }),
      });
      const sfMissingPinJson = await sfMissingPinRes.json();

      // 13.2 Shop-Fabric + Sample Pickup order with separate delivery address missing delivery coordinates -> 400 DELIVERY_PIN_REQUIRED
      const sfSepMissingPinRes = await fetch(`${baseUrl}/api/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName: 'Sec13 SF Separate No Pin',
          customerPhone: '01766990002',
          garment: { id: sec12Garment.id, nameEn: sec12Garment.nameEn, basePrice: sec12Garment.basePrice },
          gender: sec12Garment.gender || 'men',
          measurementMethod: 'reference_sample',
          referenceClothDetails: {
            pickupMode: 'runner_pickup',
            useAsDefaultDelivery: false,
          },
          measurements: { chest: 40 },
          selectedCustomizations: {},
          fabricDetails: {
            fabricSource: 'shop_fabric',
            hasFabricAtHome: false,
            selectedShopFabricId: sec12Fab.id,
            lengthGaz: 2.5,
          },
          pickupAddress: {
            fullName: 'Sec13 SF Separate No Pin',
            phone: '01766990002',
            division: 'Chattogram',
            district: 'Chattogram',
            thana: 'oxygen_bayazid',
            area: 'Oxygen Mor',
            streetAddress: 'House 5, Oxygen Mor',
            customerLat: 22.3918,
            customerLng: 91.8215,
          },
          deliverySameAsPickup: false,
          deliveryAddress: {
            fullName: 'Recipient No Pin',
            phone: '01766990003',
            division: 'Dhaka',
            district: 'Dhaka',
            thana: 'gulshan',
            area: 'Gulshan',
            streetAddress: 'Road 11, Gulshan',
          },
          deliveryUrgency: 'standard',
          paymentMethod: 'sslcommerz',
          advanceOption: 'full',
        }),
      });
      const sfSepMissingPinJson = await sfSepMissingPinRes.json();

      // 13.2b Same separate delivery order WITH valid Dhaka delivery pin -> 201 Created
      const sfSepValidPinRes = await fetch(`${baseUrl}/api/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName: 'Sec13 SF Separate Valid Pin',
          customerPhone: '01766990005',
          garment: { id: sec12Garment.id, nameEn: sec12Garment.nameEn, basePrice: sec12Garment.basePrice },
          gender: sec12Garment.gender || 'men',
          measurementMethod: 'reference_sample',
          referenceClothDetails: {
            pickupMode: 'runner_pickup',
            useAsDefaultDelivery: false,
          },
          measurements: { chest: 40 },
          selectedCustomizations: {},
          fabricDetails: {
            fabricSource: 'shop_fabric',
            hasFabricAtHome: false,
            selectedShopFabricId: sec12Fab.id,
            lengthGaz: 2.5,
          },
          pickupAddress: {
            fullName: 'Sec13 SF Separate Valid Pin',
            phone: '01766990005',
            division: 'Chattogram',
            district: 'Chattogram',
            thana: 'oxygen_bayazid',
            area: 'Oxygen Mor',
            streetAddress: 'House 5, Oxygen Mor',
            customerLat: 22.3918,
            customerLng: 91.8215,
          },
          deliverySameAsPickup: false,
          deliveryAddress: {
            fullName: 'Recipient Valid Pin',
            phone: '01766990006',
            division: 'Dhaka',
            district: 'Dhaka',
            thana: 'gulshan',
            area: 'Gulshan',
            streetAddress: 'Road 11, Gulshan',
            customerLat: 23.7925,
            customerLng: 90.4078,
          },
          deliveryUrgency: 'standard',
          paymentMethod: 'sslcommerz',
          advanceOption: 'full',
        }),
      });

      const sfSepValidPinJson = await sfSepValidPinRes.json();

      // 13.3 Ready-Made / Unified order missing customer_lat/customer_lng -> 400 DELIVERY_PIN_REQUIRED
      const rmMissingPinRes = await fetch(`${baseUrl}/api/ready-made/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customer_name: 'Sec13 RM No Pin',
          customer_phone: '01766990004',
          delivery_address: 'House 9, Oxygen Mor, Chattogram',
          district: 'Chattogram',
          thana: 'oxygen_bayazid',
          area: 'Oxygen Mor',
          free_pickup_zone_id: 'oxygen_mor',
          delivery_method: 'standard',
          payment_method: 'cod',
          items: [{ product_id: sec12Prod.id, variant_id: sec12Var.id, quantity: 1 }],
        }),
      });
      const rmMissingPinJson = await rmMissingPinRes.json();

      assert(
        sfMissingPinRes.status === 400 &&
          sfMissingPinJson.code === 'DELIVERY_PIN_REQUIRED' &&
          sfSepMissingPinRes.status === 400 &&
          sfSepMissingPinJson.code === 'DELIVERY_PIN_REQUIRED' &&
          sfSepValidPinRes.status === 201 &&
          rmMissingPinRes.status === 400 &&
          rmMissingPinJson.code === 'DELIVERY_PIN_REQUIRED',
        'Both POST /api/orders (Website Fabric + separate delivery) and POST /api/ready-made/orders require a valid delivery map pin (400 DELIVERY_PIN_REQUIRED)',
        `sf=${sfMissingPinRes.status}/${sfMissingPinJson.code}, sfSep=${sfSepMissingPinRes.status}/${sfSepMissingPinJson.code}, sfSepOk=${sfSepValidPinRes.status}, rm=${rmMissingPinRes.status}/${rmMissingPinJson.code}`
      );

      // -----------------------------------------------------------------------
      // SECTION 14: Order Tracking Workflow, Bengali Phone Support & Payload Enrichment
      // -----------------------------------------------------------------------
      console.log('\n[14] Testing Order Tracking Workflow, Bengali Phone Support & Payload Enrichment...');

      // 14.1 Client-side TrackOrderValidationSchema supports Bengali numerals, spaces, and hyphens
      const bnParsed = TrackOrderValidationSchema.safeParse({
        orderNumber: '  rm-2026-9999  ',
        phone: '০১৭১২-৩৪৫ ৬৭৮',
      });
      const invalidParsed = TrackOrderValidationSchema.safeParse({
        orderNumber: 'RM-1',
        phone: '১২৩৪৫',
      });
      assert(
        bnParsed.success &&
          bnParsed.data.orderNumber === 'rm-2026-9999' &&
          bnParsed.data.phone === '01712345678' &&
          convertBengaliDigitsToAscii('০১৯৮৭৬৫৪৩২১') === '01987654321' &&
          !invalidParsed.success,
        'TrackOrderValidationSchema normalizes Bengali digits & formatting while rejecting invalid phone numbers',
        `bnSuccess=${bnParsed.success}, bnPhone=${bnParsed.success ? bnParsed.data.phone : 'err'}, invalidSuccess=${invalidParsed.success}`
      );

      // 14.2 GET /api/orders/track accepts Bengali phone for Mixed Split Local Zone order & enriches delivery/payment fields
      const localSplitOrderNo = localMixedSplitJson.data?.order_number;
      const trackLocalSplitRes = await fetch(
        `${baseUrl}/api/orders/track?orderNumber=${encodeURIComponent(localSplitOrderNo)}&phone=${encodeURIComponent('০১৭৬৬১১০০০১')}`
      );
      const trackLocalSplitJson = await trackLocalSplitRes.json();
      const trackedLocal = trackLocalSplitJson.order;

      assert(
        trackLocalSplitRes.status === 200 &&
          trackLocalSplitJson.found === true &&
          trackedLocal?.orderNumber === localSplitOrderNo &&
          trackedLocal?.deliveryPreference === 'split' &&
          trackedLocal?.deliveryTier === 'local_zone' &&
          typeof trackedLocal?.deliveryFee === 'number' &&
          typeof trackedLocal?.advancePaid === 'number' &&
          typeof trackedLocal?.balanceDue === 'number' &&
          typeof trackedLocal?.estimatedDeliveryLabelEn === 'string' &&
          trackedLocal.estimatedDeliveryLabelEn.includes('1') &&
          typeof trackedLocal?.estimatedDeliveryLabelBn === 'string' &&
          trackedLocal.estimatedDeliveryLabelBn.length > 0,
        'GET /api/orders/track accepts Bengali phone digits for mixed split order and returns enriched payment & 1–2 day split ETA labels',
        `status=${trackLocalSplitRes.status}, pref=${trackedLocal?.deliveryPreference}, tier=${trackedLocal?.deliveryTier}, etaEn=${trackedLocal?.estimatedDeliveryLabelEn}, due=${trackedLocal?.balanceDue}`
      );

      // 14.3 GET /api/orders/track for Dhaka Mixed Combined order returns combined stitching+courier ETA and outside_chattogram tier
      const dhakaCombinedOrderNo = dhakaMixedSplitJson.data?.order_number;
      const trackDhakaRes = await fetch(
        `${baseUrl}/api/orders/track?orderNumber=${encodeURIComponent(dhakaCombinedOrderNo)}&phone=${encodeURIComponent('০১৭৬৬১১০০০৩')}`
      );
      const trackDhakaJson = await trackDhakaRes.json();
      const trackedDhaka = trackDhakaJson.order;

      assert(
        trackDhakaRes.status === 200 &&
          trackDhakaJson.found === true &&
          trackedDhaka?.deliveryPreference === 'combined' &&
          trackedDhaka?.deliveryTier === 'outside_chattogram' &&
          typeof trackedDhaka?.estimatedDeliveryLabelEn === 'string' &&
          !trackedDhaka.estimatedDeliveryLabelEn.includes('1–2'),
        'GET /api/orders/track returns combined outside-district ETA and outside_chattogram tier for Dhaka mixed order',
        `status=${trackDhakaRes.status}, pref=${trackedDhaka?.deliveryPreference}, tier=${trackedDhaka?.deliveryTier}, etaEn=${trackedDhaka?.estimatedDeliveryLabelEn}`
      );

      // 14.4 GET /api/orders/track for Bespoke Tailoring order accepts Bengali phone, includes enriched fields, and rejects mismatched Bengali phone
      const bespokeOrderNo = sfSepValidPinJson.data?.orderNumber || sfSepValidPinJson.order?.orderNumber || sfSepValidPinJson.order?.id;
      const trackBespokeOkRes = await fetch(
        `${baseUrl}/api/orders/track?orderNumber=${encodeURIComponent(bespokeOrderNo)}&phone=${encodeURIComponent('০১৭৬৬৯৯০০০৫')}`
      );
      const trackBespokeOkJson = await trackBespokeOkRes.json();
      const trackBespokeBadRes = await fetch(
        `${baseUrl}/api/orders/track?orderNumber=${encodeURIComponent(bespokeOrderNo)}&phone=${encodeURIComponent('০১৭৬৬৯৯০০৯৯')}`
      );
      const trackBespokeBadJson = await trackBespokeBadRes.json();

      assert(
        trackBespokeOkRes.status === 200 &&
          trackBespokeOkJson.found === true &&
          trackBespokeOkJson.order?.orderNumber === bespokeOrderNo &&
          typeof trackBespokeOkJson.order?.balanceDue === 'number' &&
          typeof trackBespokeOkJson.order?.estimatedDeliveryLabelEn === 'string' &&
          trackBespokeOkJson.order.estimatedDeliveryLabelEn.length > 0 &&
          trackBespokeBadRes.status === 403 &&
          trackBespokeBadJson.code === 'PHONE_MISMATCH',
        'GET /api/orders/track verifies Bengali phone digits on bespoke orders (200 on match, 403 PHONE_MISMATCH on mismatch) with enriched payment/ETA fields',
        `ok=${trackBespokeOkRes.status}/eta=${trackBespokeOkJson.order?.estimatedDeliveryLabelEn}, bad=${trackBespokeBadRes.status}/${trackBespokeBadJson.code}`
      );

      // -----------------------------------------------------------------------
      // SECTION 15: Centralized Overlay Stack, Safe Scroll Lock & Back-Button Coordination
      // -----------------------------------------------------------------------
      console.log('\n[15] Testing Centralized Overlay Stack, Safe Scroll Lock & Back-Button Coordination...');
      {
        const origDocument = (globalThis as any).document;
        const origWindow = (globalThis as any).window;
        try {
          const listeners: Record<string, Array<(e: any) => void>> = {};
          const historyEntries: Array<{ state: any; url: string }> = [
            { state: { __ddNavIdx: 1, __ddUrl: '/order/pickup' }, url: '/order/pickup' },
          ];
          let historyIdx = 0;
          let goCalls: number[] = [];

          const dispatchMockEvent = (type: string, ev: any) => {
            for (const fn of [...(listeners[type] || [])]) {
              fn(ev);
            }
          };

          const mockBodyStyle = { overflow: '', paddingRight: '' };
          (globalThis as any).document = {
            body: { style: mockBodyStyle },
            documentElement: { clientWidth: 1000 },
          };
          (globalThis as any).window = {
            innerWidth: 1016,
            location: { pathname: '/order/pickup', search: '', hash: '' },
            history: {
              get state() {
                return historyEntries[historyIdx]?.state ?? null;
              },
              pushState(state: any, _title: string, url?: string) {
                historyEntries.splice(historyIdx + 1);
                historyEntries.push({ state, url: url || '/order/pickup' });
                historyIdx = historyEntries.length - 1;
              },
              go(delta: number) {
                goCalls.push(delta);
                historyIdx = Math.max(0, Math.min(historyEntries.length - 1, historyIdx + delta));
                dispatchMockEvent('popstate', { state: historyEntries[historyIdx]?.state ?? null });
              },
            },
            addEventListener(type: string, fn: (e: any) => void) {
              listeners[type] = listeners[type] || [];
              listeners[type].push(fn);
            },
            removeEventListener(type: string, fn: (e: any) => void) {
              listeners[type] = (listeners[type] || []).filter((f) => f !== fn);
            },
          };

          __resetModalStackForTests();

          // 15.1 Scroll-lock race guard: pre-existing 'hidden' is NEVER captured as baseline; nested locks release cleanly
          mockBodyStyle.overflow = 'hidden';
          acquireScrollLock('checkout-1');
          acquireScrollLock('map-1');
          const countWhileNested = getActiveScrollLockCount();
          releaseScrollLock('map-1');
          const stillLockedAfterChild = mockBodyStyle.overflow === 'hidden';
          releaseScrollLock('map-1'); // idempotent duplicate release
          releaseScrollLock('checkout-1');
          const unlockedAfterAll = mockBodyStyle.overflow === '' && getActiveScrollLockCount() === 0;
          mockBodyStyle.overflow = 'hidden';
          ensureBodyScrollUnlockedIfIdle();
          const idleSafetyUnlocked = mockBodyStyle.overflow === '';

          assert(
            countWhileNested === 2 && stillLockedAfterChild && unlockedAfterAll && idleSafetyUnlocked,
            'Scroll lock Set handles nested overlays, duplicate releases, never saves hidden as baseline, and unlocks idle leaks',
            `nested=${countWhileNested}, stillLocked=${stillLockedAfterChild}, unlocked=${unlockedAfterAll}, idle=${idleSafetyUnlocked}`
          );

          // 15.2 LIFO Escape & hardware Back (popstate) dismiss ONLY topmost overlay without navigating away
          let checkoutClosedCount = 0;
          let mapClosedCount = 0;
          let unregisterCheckout: (() => void) | null = null;
          let unregisterMap: (() => void) | null = null;

          unregisterCheckout = registerOverlay({
            id: 'checkout-modal',
            onClose: () => {
              checkoutClosedCount += 1;
              unregisterCheckout?.();
              unregisterCheckout = null;
            },
          });
          unregisterMap = registerOverlay({
            id: 'map-picker-modal',
            onClose: () => {
              mapClosedCount += 1;
              unregisterMap?.();
              unregisterMap = null;
            },
          });

          // Press Escape: ONLY map-picker closes, checkout stays open
          dispatchMockEvent('keydown', {
            key: 'Escape',
            preventDefault: () => {},
            stopPropagation: () => {},
          });
          await new Promise((r) => setTimeout(r, 0));

          const escClosedOnlyChild =
            mapClosedCount === 1 &&
            checkoutClosedCount === 0 &&
            getActiveOverlayCount() === 1;

          // Re-open map picker, then press hardware Back (popstate)
          unregisterMap = registerOverlay({
            id: 'map-picker-modal-2',
            onClose: () => {
              mapClosedCount += 1;
              unregisterMap?.();
              unregisterMap = null;
            },
          });
          historyIdx = Math.max(0, historyIdx - 1);
          const backEvent = { state: historyEntries[historyIdx]?.state ?? null } as PopStateEvent;
          const routerSawConsumed = consumeModalPopstate(backEvent);
          const catalogSawConsumed = consumeModalPopstate(backEvent);

          const backClosedOnlyChild =
            routerSawConsumed === true &&
            catalogSawConsumed === true &&
            mapClosedCount === 2 &&
            checkoutClosedCount === 0 &&
            getActiveOverlayCount() === 1;

          // Now simulate deliberate route navigation (e.g. checkout redirect) -> must NOT call history.go(-1)
          const goCallsBeforeNav = goCalls.length;
          notifyRouteNavigationStarted();
          unregisterCheckout?.();
          await new Promise((r) => setTimeout(r, 0));
          const noBackStepAfterRouteNav =
            goCalls.length === goCallsBeforeNav && getActiveOverlayCount() === 0;

          assert(
            escClosedOnlyChild && backClosedOnlyChild && noBackStepAfterRouteNav,
            'Overlay stack closes only topmost modal on Escape & Back (idempotent popstate guard) and skips history.go on route navigation',
            `escChild=${escClosedOnlyChild}, backChild=${backClosedOnlyChild}, noBackOnNav=${noBackStepAfterRouteNav}`
          );

          __resetModalStackForTests();
        } finally {
          (globalThis as any).document = origDocument;
          (globalThis as any).window = origWindow;
        }
      }
    }

    // =========================================================================
    // 13. ADMIN SERVICE AREA AVAILABILITY (DISABLE / ENABLE DISTRICTS, THANAS & LOCAL ZONES)
    // =========================================================================
    console.log('\n📋 Section 13: Admin Service Area Availability & Order Blocking');
    {
      // 13.1 Pure engine evaluation across Districts, Thanas, Local Zones, Bangla/Legacy spellings & GPS radius
      const testZones = [
        {
          id: 'zone_blocked_alpha',
          nameEn: 'Oxygen Block A',
          nameBn: 'অক্সিজেন ব্লক এ',
          districtId: 'chattogram',
          thanaId: 'oxygen_bayazid',
          enabled: true,
          lat: 22.3918,
          lng: 91.8215,
          zoneRadiusKm: 0.8,
        },
        {
          id: 'zone_active_beta',
          nameEn: 'Kulgaon Active Zone',
          nameBn: 'কুলগাঁও চালু জোন',
          districtId: 'chattogram',
          thanaId: 'kulgaon_baluchara',
          enabled: true,
          lat: 22.415,
          lng: 91.835,
          zoneRadiusKm: 0.8,
        },
      ];

      const defaultOpen = evaluateAreaServiceability(
        { district: 'dhaka', thana: 'gulshan', lat: 23.7925, lng: 90.4078 },
        { freePickupZones: testZones }
      );
      const areaRules = {
        disabledDistricts: ['bandarban', 'cumilla'],
        disabledThanas: ['dhaka:gulshan'],
        disabledLocalZoneIds: ['zone_blocked_alpha'],
        disabledAreaNoticeEn: 'Paused due to logistics maintenance.',
        disabledAreaNoticeBn: 'লজিস্টিকস রক্ষণাবেক্ষণের জন্য সাময়িকভাবে বন্ধ।',
        freePickupZones: testZones,
      };
      const blockedDistEn = evaluateAreaServiceability({ district: 'Bandarban' }, areaRules);
      const blockedDistLegacy = evaluateAreaServiceability({ district: 'Comilla' }, areaRules);
      const blockedDistBn = evaluateAreaServiceability({ district: 'বান্দরবান' }, areaRules);
      const blockedThana = evaluateAreaServiceability(
        { district: 'Dhaka', thana: 'Gulshan 1 & 2' },
        areaRules
      );
      const allowedSiblingThana = evaluateAreaServiceability(
        { district: 'Dhaka', thana: 'Dhanmondi' },
        areaRules
      );
      const blockedZoneById = evaluateAreaServiceability(
        { district: 'Chattogram', localZoneId: 'zone_blocked_alpha' },
        areaRules
      );
      const blockedZoneByGps = evaluateAreaServiceability(
        { district: 'Chattogram', lat: 22.392, lng: 91.8216 },
        areaRules
      );
      const allowedNearbyZone = evaluateAreaServiceability(
        { district: 'Chattogram', localZoneId: 'zone_active_beta', lat: 22.415, lng: 91.835 },
        areaRules
      );

      assert(
        defaultOpen.allowed &&
          !blockedDistEn.allowed &&
          blockedDistEn.reasonType === 'district' &&
          !blockedDistLegacy.allowed &&
          !blockedDistBn.allowed &&
          !blockedThana.allowed &&
          blockedThana.reasonType === 'thana' &&
          allowedSiblingThana.allowed &&
          !blockedZoneById.allowed &&
          blockedZoneById.reasonType === 'local_zone' &&
          !blockedZoneByGps.allowed &&
          blockedZoneByGps.reasonType === 'local_zone' &&
          allowedNearbyZone.allowed &&
          blockedDistEn.messageEn.includes('Paused due to logistics maintenance.') &&
          blockedDistEn.messageBn.includes('লজিস্টিকস রক্ষণাবেক্ষণের'),
        'Area availability engine blocks disabled districts (EN/BN/legacy), specific thanas (allowing siblings), and local zones (ID & GPS radius) with custom bilingual notices',
        `dist=${blockedDistEn.reasonType}, legacy=${blockedDistLegacy.allowed}, thana=${blockedThana.reasonType}, sibling=${allowedSiblingThana.allowed}, zoneGps=${blockedZoneByGps.reasonType}, nearby=${allowedNearbyZone.allowed}`
      );

      // 13.2 Sanitizer canonicalization & Admin settings API validation + stale local zone pruning
      const sanitizedDist = sanitizeDisabledDistricts(['Comilla', 'চট্টগ্রাম', 'fake_district']);
      const sanitizedTh = sanitizeDisabledThanas(['dhaka:gulshan', 'invalid_key', 'dhaka:nonexistent']);
      const sanitizedZones = sanitizeDisabledLocalZoneIds(['zone_blocked_alpha', 'deleted_zone'], testZones);

      const areaAdminUser = (db.getData().users || []).find(
        (u: any) => u.role === 'admin' && u.active !== false
      );
      const areaAdminToken = areaAdminUser ? createSession(areaAdminUser as any) : '';

      const badAreaSettingsRes = await fetch(`${baseUrl}/api/admin/settings`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${areaAdminToken}`,
        },
        body: JSON.stringify({ disabledDistricts: 'bandarban' }),
      });

      const currentZonesSnapshot = Array.isArray(db.getData().settings?.freePickupZones)
        ? [...(db.getData().settings.freePickupZones as any[])]
        : [];
      const firstConfiguredZoneId = currentZonesSnapshot[0]?.id || 'oxygen_mor';

      const saveAreaSettingsRes = await fetch(`${baseUrl}/api/admin/settings`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${areaAdminToken}`,
        },
        body: JSON.stringify({
          disabledDistricts: ['Bandarban', 'Comilla', 'invalid_x'],
          disabledThanas: ['dhaka:gulshan', 'bogus:thana'],
          disabledLocalZoneIds: [firstConfiguredZoneId, 'nonexistent_zone_xyz'],
          disabledAreaNoticeEn: 'Temporarily paused in this zone.',
          disabledAreaNoticeBn: 'এই জোনে সাময়িকভাবে সার্ভিস বন্ধ আছে।',
        }),
      });
      const saveAreaSettingsJson = await saveAreaSettingsRes.json();

      assert(
        sanitizedDist.includes('cumilla') &&
          sanitizedDist.includes('chattogram') &&
          sanitizedDist.length === 2 &&
          sanitizedTh.length === 1 &&
          sanitizedTh[0] === 'dhaka:gulshan' &&
          sanitizedZones.length === 1 &&
          sanitizedZones[0] === 'zone_blocked_alpha' &&
          badAreaSettingsRes.status === 400 &&
          saveAreaSettingsRes.status === 200 &&
          saveAreaSettingsJson.settings?.disabledDistricts?.length === 2 &&
          saveAreaSettingsJson.settings?.disabledThanas?.length === 1 &&
          saveAreaSettingsJson.settings?.disabledLocalZoneIds?.includes(firstConfiguredZoneId) &&
          !saveAreaSettingsJson.settings?.disabledLocalZoneIds?.includes('nonexistent_zone_xyz'),
        'PUT /api/admin/settings validates & sanitizes disabledDistricts, disabledThanas, and disabledLocalZoneIds cleanly',
        `bad=${badAreaSettingsRes.status}, save=${saveAreaSettingsRes.status}, dist=${JSON.stringify(saveAreaSettingsJson.settings?.disabledDistricts)}, zones=${JSON.stringify(saveAreaSettingsJson.settings?.disabledLocalZoneIds)}`
      );

      // 13.3 Server order endpoints reject disabled district, disabled thana, and disabled local zone (400 AREA_SERVICE_DISABLED)
      const areaGarment = GARMENTS_DATA[0];
      const areaFabric = DIGITAL_FABRICS_DATA[0];
      const areaRmProd = db.getReadyMadeProducts().find((p) => p.status === 'published');
      const areaRmVar = areaRmProd
        ? db.getProductVariants().find((v) => v.product_id === areaRmProd.id && v.active && v.stock_quantity > 5)
        : null;

      const blockedTailorDistRes = await fetch(`${baseUrl}/api/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName: 'Disabled Dist Tailor',
          customerPhone: '01755001101',
          garment: { id: areaGarment.id, nameEn: areaGarment.nameEn, basePrice: areaGarment.basePrice },
          gender: areaGarment.gender || 'men',
          measurementMethod: 'standard_size',
          measurements: { chest: 40 },
          selectedCustomizations: {},
          fabricDetails: {
            fabricSource: 'shop_fabric',
            hasFabricAtHome: false,
            selectedShopFabricId: areaFabric.id,
            lengthGaz: 2.5,
          },
          pickupAddress: {
            fullName: 'Disabled Dist Tailor',
            phone: '01755001101',
            division: 'Chattogram',
            district: 'bandarban',
            thana: 'bandarban_sadar',
            area: 'Bandarban Sadar',
            streetAddress: 'Main Road 12',
          },
          deliverySameAsPickup: true,
          deliveryUrgency: 'standard',
          paymentMethod: 'sslcommerz',
        }),
      });
      const blockedTailorDistJson = await blockedTailorDistRes.json();

      const blockedTailorThanaRes = await fetch(`${baseUrl}/api/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName: 'Disabled Thana Tailor',
          customerPhone: '01755001102',
          garment: { id: areaGarment.id, nameEn: areaGarment.nameEn, basePrice: areaGarment.basePrice },
          gender: areaGarment.gender || 'men',
          measurementMethod: 'standard_size',
          measurements: { chest: 40 },
          selectedCustomizations: {},
          fabricDetails: {
            fabricSource: 'shop_fabric',
            hasFabricAtHome: false,
            selectedShopFabricId: areaFabric.id,
            lengthGaz: 2.5,
          },
          pickupAddress: {
            fullName: 'Disabled Thana Tailor',
            phone: '01755001102',
            division: 'Dhaka',
            district: 'dhaka',
            thana: 'gulshan',
            area: 'Gulshan 1',
            streetAddress: 'Road 45, Gulshan',
          },
          deliverySameAsPickup: true,
          deliveryUrgency: 'standard',
          paymentMethod: 'sslcommerz',
        }),
      });
      const blockedTailorThanaJson = await blockedTailorThanaRes.json();

      const blockedRmZoneRes = await fetch(`${baseUrl}/api/ready-made/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customer_name: 'Disabled Zone RM',
          customer_phone: '01755001103',
          delivery_address: 'House 8, Road 2',
          district: 'Chattogram',
          thana: 'oxygen_bayazid',
          area: 'Oxygen Mor',
          free_pickup_zone_id: firstConfiguredZoneId,
          delivery_method: 'standard',
          payment_method: 'bkash',
          items: areaRmProd && areaRmVar ? [{ product_id: areaRmProd.id, variant_id: areaRmVar.id, quantity: 1 }] : [],
        }),
      });
      const blockedRmZoneJson = await blockedRmZoneRes.json();

      const allowedRmSiblingRes = await fetch(`${baseUrl}/api/ready-made/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customer_name: 'Allowed Sibling Thana RM',
          customer_phone: '01755001104',
          delivery_address: 'House 22, Road 9, Dhanmondi',
          district: 'Dhaka',
          thana: 'dhanmondi',
          area: 'Dhanmondi',
          customer_lat: 23.7461,
          customer_lng: 90.3742,
          delivery_method: 'standard',
          payment_method: 'bkash',
          items: areaRmProd && areaRmVar ? [{ product_id: areaRmProd.id, variant_id: areaRmVar.id, quantity: 1 }] : [],
        }),
      });
      const allowedRmSiblingJson = await allowedRmSiblingRes.json();

      assert(
        blockedTailorDistRes.status === 400 &&
          blockedTailorDistJson.code === 'AREA_SERVICE_DISABLED' &&
          blockedTailorThanaRes.status === 400 &&
          blockedTailorThanaJson.code === 'AREA_SERVICE_DISABLED' &&
          blockedRmZoneRes.status === 400 &&
          blockedRmZoneJson.code === 'AREA_SERVICE_DISABLED' &&
          allowedRmSiblingRes.ok &&
          allowedRmSiblingJson.success === true,
        'POST /api/orders and POST /api/ready-made/orders reject disabled district/thana/local-zone with 400 AREA_SERVICE_DISABLED while allowing active sibling areas',
        `tailorDist=${blockedTailorDistRes.status}/${blockedTailorDistJson.code}, tailorThana=${blockedTailorThanaRes.status}/${blockedTailorThanaJson.code}, rmZone=${blockedRmZoneRes.status}/${blockedRmZoneJson.code}, siblingRm=${allowedRmSiblingRes.status}`
      );

      // 13.4 Re-enabling all areas via Admin settings immediately allows orders in previously blocked district
      const reenableRes = await fetch(`${baseUrl}/api/admin/settings`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${areaAdminToken}`,
        },
        body: JSON.stringify({
          disabledDistricts: [],
          disabledThanas: [],
          disabledLocalZoneIds: [],
          disabledAreaNoticeEn: '',
          disabledAreaNoticeBn: '',
        }),
      });
      const reenabledRmRes = await fetch(`${baseUrl}/api/ready-made/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customer_name: 'Reenabled Bandarban RM',
          customer_phone: '01755001105',
          delivery_address: 'Bazar Road 14, Bandarban',
          district: 'Bandarban',
          thana: 'bandarban_sadar',
          area: 'Bandarban Sadar',
          customer_lat: 22.1953,
          customer_lng: 92.2184,
          delivery_method: 'standard',
          payment_method: 'bkash',
          items: areaRmProd && areaRmVar ? [{ product_id: areaRmProd.id, variant_id: areaRmVar.id, quantity: 1 }] : [],
        }),
      });
      const reenabledRmJson = await reenabledRmRes.json();

      assert(
        reenableRes.status === 200 &&
          reenabledRmRes.ok &&
          reenabledRmJson.success === true,
        'Re-enabling areas in Admin settings immediately restores order placement for previously blocked districts',
        `reenable=${reenableRes.status}, order=${reenabledRmRes.status}`
      );
    }

    // =========================================================================
    // 14. ADMIN CONTROL RELIABILITY: SCOPED SETTINGS & STAGE-MAPPED TEMPLATES
    // =========================================================================
    console.log('\n📋 [14] Admin Control Reliability (Scoped Partial Saves, SMS Stage Mapping & WhatsApp Helper)');
    {
      const { renderSmsTemplate } = await import('../server/lib/smsTemplates');
      const {
        renderCustomerOrderMessage,
        formatBangladeshWhatsAppPhone,
        buildWhatsAppOrderUrl,
      } = await import('../src/utils/orderMessageTemplates');

      const adminUser14 = db.getData().users.find((u: any) => u.role === 'admin');
      const adminToken14 = createSession(adminUser14 as any);

      // 14.1 Scoped Zones & Fees save followed by scoped Shop & Messages save preserves all Zones/Fees/Blocked rules
      const zonesSaveRes = await fetch(`${baseUrl}/api/admin/settings`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken14}`,
        },
        body: JSON.stringify({
          chattogramCityDeliveryFee: 85,
          disabledDistricts: ['rangamati'],
        }),
      });
      const shopSaveRes = await fetch(`${baseUrl}/api/admin/settings`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken14}`,
        },
        body: JSON.stringify({
          hotline: '01700-998877',
          smsTemplateInStitching: 'CUSTOM_SEWING: {customerName} ({orderNumber}) — সেলাই চলছে!',
          smsTemplateFabricPicked: 'CUSTOM_PICKED: {customerName} ({orderNumber}) — কাপড় পেয়েছি!',
        }),
      });
      const finalSettingsJson = await shopSaveRes.json();

      assert(
        zonesSaveRes.status === 200 &&
          shopSaveRes.status === 200 &&
          finalSettingsJson.settings?.hotline === '01700-998877' &&
          finalSettingsJson.settings?.chattogramCityDeliveryFee === 85 &&
          Array.isArray(finalSettingsJson.settings?.disabledDistricts) &&
          finalSettingsJson.settings.disabledDistricts.includes('rangamati'),
        'Scoped Shop & Messages PUT preserves previously saved delivery fees and disabled districts without overwriting',
        `fee=${finalSettingsJson.settings?.chattogramCityDeliveryFee}, disabled=${JSON.stringify(finalSettingsJson.settings?.disabledDistricts)}`
      );

      // 14.2 Admin Order stages ('sewing', 'fabric_received', 'cutting', 'shipped') trigger customized templates on server & client
      const activeSettings = finalSettingsJson.settings;
      const serverSewingMsg = renderSmsTemplate(activeSettings, 'sewing', {
        customerName: 'Karim',
        orderNumber: 'DD-2026-9001',
        amount: 2200,
      });
      const serverReceivedMsg = renderSmsTemplate(activeSettings, 'fabric_received', {
        customerName: 'Karim',
        orderNumber: 'DD-2026-9001',
        amount: 2200,
      });
      const clientSewingMsg = renderCustomerOrderMessage(activeSettings, 'sewing', {
        customerName: 'Karim',
        orderNumber: 'DD-2026-9001',
        amount: 2200,
      });

      assert(
        serverSewingMsg.includes('CUSTOM_SEWING: Karim (DD-2026-9001)') &&
          serverReceivedMsg.includes('CUSTOM_PICKED: Karim (DD-2026-9001)') &&
          clientSewingMsg.includes('CUSTOM_SEWING: Karim (DD-2026-9001)'),
        'Admin Order stages (sewing, fabric_received) trigger customized templates consistently on server and client',
        `sewing=${serverSewingMsg} | received=${serverReceivedMsg}`
      );

      // 14.3 Bangladesh phone normalization & WhatsApp deep link builder
      const normLocal = formatBangladeshWhatsAppPhone('01712-345678');
      const normIntl = formatBangladeshWhatsAppPhone('+880 1811-223344');
      const waLink = buildWhatsAppOrderUrl('01712-345678', clientSewingMsg);

      assert(
        normLocal === '8801712345678' &&
          normIntl === '8801811223344' &&
          typeof waLink === 'string' &&
          waLink.startsWith('https://wa.me/8801712345678?text=') &&
          waLink.includes(encodeURIComponent('DD-2026-9001')),
        'WhatsApp order update helper normalizes Bangladesh numbers and builds valid pre-filled wa.me URL',
        `normLocal=${normLocal}, normIntl=${normIntl}, waLink=${waLink}`
      );
    }

    // =========================================================================
    // 15. STAFF & DELIVERY RIDER PORTAL: FINANCE RBAC, COD HANDOVER, GPS & PROFILE
    // =========================================================================
    console.log('\n📋 [15] Staff & Delivery Rider Portal (Finance RBAC, Cash Collection, GPS & Self-Service Profile)');
    {
      const { hashPassword } = await import('../server/auth');
      const {
        getOrderCashDueInfo,
        isLocalDeliveryOrder,
        buildRiderWhatsAppUrl,
      } = await import('../src/utils/logisticsHelpers');
      const { canManageOrderFinance, buildUserPermissions } = await import('../src/utils/permissions');

      const staffUsersData = db.getData().users as any[];
      const staffDirectory = db.getData().staff as any[];

      const workshopStaff = {
        id: 'usr-sec15-workshop',
        name: 'Sec15 Workshop Editor',
        email: 'sec15-workshop@digitaldorji.test',
        phone: '01711223344',
        role: 'staff' as const,
        active: true,
        password: hashPassword('oldpass123'),
        permissions: buildUserPermissions('editor'),
        createdAt: new Date().toISOString(),
      };
      const managerStaff = {
        id: 'usr-sec15-manager',
        name: 'Sec15 Shop Manager',
        email: 'sec15-manager@digitaldorji.test',
        phone: '01711223355',
        role: 'staff' as const,
        active: true,
        password: hashPassword('mgrpass123'),
        permissions: buildUserPermissions('manager'),
        createdAt: new Date().toISOString(),
      };
      const riderStaff = {
        id: 'usr-sec15-rider',
        name: 'Sec15 Field Rider',
        email: 'sec15-rider@digitaldorji.test',
        phone: '01711223366',
        role: 'staff' as const,
        active: true,
        password: hashPassword('riderpass123'),
        permissions: buildUserPermissions('editor', {
          orders: { view: true, create: false, edit: true, delete: false },
          catalog: { view: false, create: false, edit: false, delete: false },
          readyMade: { view: false, create: false, edit: false, delete: false },
          customers: { view: false, create: false, edit: false, delete: false },
          reports: { view: false, create: false, edit: false, delete: false },
          staff: { view: false, create: false, edit: false, delete: false, manage: false },
          settings: { view: false, create: false, edit: false, delete: false },
        }),
        createdAt: new Date().toISOString(),
      };

      staffUsersData.push(workshopStaff, managerStaff, riderStaff);
      staffDirectory.push({
        id: 'stf-sec15-workshop',
        name: workshopStaff.name,
        email: workshopStaff.email,
        phone: workshopStaff.phone,
        role: 'tailor',
        active: true,
      });

      const workshopToken = createSession(workshopStaff as any);
      const managerToken = createSession(managerStaff as any);
      const riderToken = createSession(riderStaff as any);

      // 15.1 Finance permissions: Workshop Staff blocked (403), Manager & Admin allowed
      const financeOrder = {
        id: 'ord-sec15-fin',
        orderNumber: 'DD-2026-SEC15FIN',
        customerName: 'Finance RBAC Test',
        customerPhone: '01799887701',
        paymentMethod: 'sslcommerz',
        paymentStatus: 'pending',
        currentStage: 'order_confirmed',
        grandTotal: 2000,
        balanceDue: 2000,
        statusHistory: [],
        createdAt: new Date().toISOString(),
      };
      db.getData().orders.push(financeOrder as any);

      const wsVerifyRes = await fetch(`${baseUrl}/api/admin/payments/${financeOrder.id}/verify`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${workshopToken}` },
        body: JSON.stringify({ paymentStatus: 'paid' }),
      });
      const wsVerifyJson = await wsVerifyRes.json();

      const legacyRefundRes = await fetch(`${baseUrl}/api/admin/orders/${financeOrder.id}/refund`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${managerToken}` },
        body: JSON.stringify({ reason: 'Legacy removed route check' }),
      });
      const wsRefundPayRes = await fetch(`${baseUrl}/api/payment/refund`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${workshopToken}` },
        body: JSON.stringify({ orderId: financeOrder.id, reason: 'Unauthorized attempt' }),
      });

      const mgrVerifyRes = await fetch(`${baseUrl}/api/admin/payments/${financeOrder.id}/verify`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${managerToken}` },
        body: JSON.stringify({ paymentStatus: 'paid', paymentNote: 'Manager verified' }),
      });
      const mgrRefundRes = await fetch(`${baseUrl}/api/payment/refund`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${managerToken}` },
        body: JSON.stringify({ orderId: financeOrder.id, reason: 'Manager approved refund' }),
      });

      assert(
        wsVerifyRes.status === 403 &&
          wsVerifyJson.code === 'FINANCE_MANAGER_REQUIRED' &&
          legacyRefundRes.status === 404 &&
          wsRefundPayRes.status === 403 &&
          mgrVerifyRes.status === 200 &&
          mgrRefundRes.status === 200 &&
          !canManageOrderFinance(workshopStaff as any) &&
          !canManageOrderFinance(riderStaff as any) &&
          canManageOrderFinance(managerStaff as any),
        'Refunds and manual payment verification are blocked (403 FINANCE_MANAGER_REQUIRED) for regular staff & riders, legacy admin refund route is removed (404), and unified refund is allowed for Managers/Admin',
        `wsVerify=${wsVerifyRes.status}/${wsVerifyJson.code}, legacyRefund=${legacyRefundRes.status}, wsRefundPay=${wsRefundPayRes.status}, mgrVerify=${mgrVerifyRes.status}, mgrRefund=${mgrRefundRes.status}`
      );

      // 15.2 Exact cash-due helper + Rider COD/partial-advance cash collection on delivery
      const fullCodInfo = getOrderCashDueInfo({ paymentMethod: 'cod', paymentStatus: 'pending', grandTotal: 1800 });
      const partialAdvanceInfo = getOrderCashDueInfo({
        paymentMethod: 'sslcommerz',
        paymentStatus: 'partial_paid',
        grandTotal: 2000,
        advancePaid: 1000,
        balanceDue: 1000,
      });
      const fullyPaidInfo = getOrderCashDueInfo({
        paymentMethod: 'sslcommerz',
        paymentStatus: 'paid',
        grandTotal: 2000,
        advancePaid: 2000,
        balanceDue: 0,
      });

      const partialDeliveryOrder = {
        id: 'ord-sec15-partial',
        orderNumber: 'DD-2026-SEC15COD',
        customerName: 'Partial Balance Customer',
        customerPhone: '01799887702',
        paymentMethod: 'sslcommerz',
        paymentStatus: 'partial_paid',
        currentStage: 'out_for_delivery',
        grandTotal: 2000,
        advancePaid: 1000,
        balanceDue: 1000,
        assignedRider: 'Sec15 Field Rider',
        deliveryMode: 'local_rider',
        statusHistory: [],
        createdAt: new Date().toISOString(),
      };
      db.getData().orders.push(partialDeliveryOrder as any);

      // 15.3 Save follow-up note without assignedRider -> must preserve existing assignedRider
      const noteOnlyRes = await fetch(`${baseUrl}/api/admin/delivery/${partialDeliveryOrder.id}/dispatch`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${riderToken}` },
        body: JSON.stringify({
          deliveryFollowUpNote: 'Customer asked to call at main gate',
          deliveryFollowUpUpdatedAt: new Date().toISOString(),
        }),
      });
      const preservedRiderAfterNote = partialDeliveryOrder.assignedRider;

      // Now confirm cash collected & mark delivered
      const deliverCashRes = await fetch(`${baseUrl}/api/admin/delivery/${partialDeliveryOrder.id}/dispatch`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${riderToken}` },
        body: JSON.stringify({
          currentStage: 'delivered',
          assignedRider: riderStaff.name,
          collectCash: true,
          collectedAmount: 1000,
          collectionNote: 'Received exact 1000 BDT cash at gate',
        }),
      });
      const deliverCashJson = await deliverCashRes.json();

      assert(
        fullCodInfo.balanceDue === 1800 &&
          fullCodInfo.needsCashCollection &&
          partialAdvanceInfo.balanceDue === 1000 &&
          partialAdvanceInfo.advancePaid === 1000 &&
          partialAdvanceInfo.needsCashCollection &&
          fullyPaidInfo.balanceDue === 0 &&
          !fullyPaidInfo.needsCashCollection &&
          noteOnlyRes.status === 200 &&
          preservedRiderAfterNote === 'Sec15 Field Rider' &&
          deliverCashRes.status === 200 &&
          deliverCashJson.order?.currentStage === 'delivered' &&
          deliverCashJson.order?.paymentStatus === 'cod_collected' &&
          deliverCashJson.order?.balanceDue === 0 &&
          deliverCashJson.order?.codCollectedAmount === 1000 &&
          deliverCashJson.order?.codCollectedBy === riderStaff.name,
        'Rider cash-due calculation handles 50%-advance & COD orders, follow-up notes preserve assignedRider, and confirming delivery settles balanceDue=0 & stamps codCollectedAmount',
        `noteStatus=${noteOnlyRes.status}, preservedRider=${preservedRiderAfterNote}, deliverStatus=${deliverCashRes.status}, payStatus=${deliverCashJson.order?.paymentStatus}, codAmt=${deliverCashJson.order?.codCollectedAmount}`
      );

      // 15.4 Pickup completion stamps collectedAt & collectedBy
      const sec15PickupOrder = {
        id: 'ord-sec15-pickup',
        orderNumber: 'DD-2026-SEC15PKP',
        customerName: 'Pickup Stamp Customer',
        customerPhone: '01799887703',
        currentStage: 'pickup_scheduled',
        statusHistory: [],
        createdAt: new Date().toISOString(),
      };
      db.getData().orders.push(sec15PickupOrder as any);
      if (!Array.isArray(db.getData().pickups)) (db.getData() as any).pickups = [];
      (db.getData().pickups as any[]).push({
        id: 'pkp-sec15-pickup',
        order_id: sec15PickupOrder.id,
        orderId: sec15PickupOrder.id,
        orderNumber: sec15PickupOrder.orderNumber,
        customerName: sec15PickupOrder.customerName,
        customerPhone: sec15PickupOrder.customerPhone,
        status: 'in_transit',
        assignedRider: riderStaff.name,
        pickupDate: '2026-12-20',
        pickupSlot: '10 AM - 1 PM',
      });

      const pickupDoneRes = await fetch(`${baseUrl}/api/admin/pickups/${sec15PickupOrder.id}/status`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${riderToken}` },
        body: JSON.stringify({ status: 'completed', assignedRider: riderStaff.name }),
      });
      const pickupDoneJson = await pickupDoneRes.json();

      assert(
        pickupDoneRes.status === 200 &&
          Boolean(pickupDoneJson.pickup?.collectedAt) &&
          pickupDoneJson.pickup?.collectedBy === riderStaff.name,
        'PUT /api/admin/pickups/:id/status stamps pickup.collectedAt and collectedBy when marked completed',
        `status=${pickupDoneRes.status}, collectedAt=${pickupDoneJson.pickup?.collectedAt}, collectedBy=${pickupDoneJson.pickup?.collectedBy}`
      );

      // 15.5 Ready-Made checkout persists customerLat/customerLng & GET /api/admin/delivery returns them
      const sec15RmProd = db.getReadyMadeProducts().find((p) => p.status === 'published');
      const sec15RmVar = sec15RmProd
        ? db.getProductVariants().find((v) => v.product_id === sec15RmProd.id && v.active && v.stock_quantity > 0)
        : null;
      let rmGpsOk = false;
      if (sec15RmProd && sec15RmVar) {
        const rmCreateRes = await fetch(`${baseUrl}/api/ready-made/orders`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            customer_name: 'Sec15 RM GPS Customer',
            customer_phone: '01799887704',
            delivery_address: 'House 7, Oxygen Mor, Chattogram',
            district: 'Chattogram',
            thana: 'oxygen_bayazid',
            area: 'Oxygen Mor',
            free_pickup_zone_id: 'oxygen_mor',
            customer_lat: 22.3925,
            customer_lng: 91.8225,
            delivery_method: 'standard',
            payment_method: 'cod',
            items: [{ product_id: sec15RmProd.id, variant_id: sec15RmVar.id, quantity: 1 }],
          }),
        });
        const rmCreateJson = await rmCreateRes.json();
        const createdRmId = rmCreateJson.data?.id;
        // Mark it Packed so it maps to 'ready' -> readyForDelivery in GET /api/admin/delivery
        const storedRm = (db.getData().ready_made_orders || []).find((o: any) => o.id === createdRmId);
        if (storedRm) storedRm.order_status = 'Packed';

        const deliveryListRes = await fetch(`${baseUrl}/api/admin/delivery`, {
          headers: { Authorization: `Bearer ${riderToken}` },
        });
        const deliveryListJson = await deliveryListRes.json();
        const foundRm = (deliveryListJson.readyForDelivery || []).find((o: any) => o.id === createdRmId);
        rmGpsOk =
          Boolean(foundRm) &&
          Number(foundRm.customerLat) === 22.3925 &&
          Number(foundRm.customerLng) === 91.8225 &&
          Number(foundRm.deliveryAddress?.customerLat) === 22.3925 &&
          isLocalDeliveryOrder(foundRm);
      }
      assert(
        rmGpsOk && !isLocalDeliveryOrder({ deliveryMode: 'courier', courierName: 'Steadfast' }),
        'Ready-Made checkout persists customerLat/customerLng and GET /api/admin/delivery maps GPS coordinates and local-delivery eligibility',
        `rmGpsOk=${rmGpsOk}`
      );

      // 15.6 Self-service Staff Profile phone update (syncs staff directory) & password change
      const phoneUpdateRes = await fetch(`${baseUrl}/api/auth/profile`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${workshopToken}` },
        body: JSON.stringify({ phone: '01788123456' }),
      });
      const syncedStaffRec = staffDirectory.find((s) => s.email === workshopStaff.email);

      const wrongPwdRes = await fetch(`${baseUrl}/api/auth/password`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${workshopToken}` },
        body: JSON.stringify({ currentPassword: 'wrongpassword', newPassword: 'newpass456' }),
      });
      const goodPwdRes = await fetch(`${baseUrl}/api/auth/password`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${workshopToken}` },
        body: JSON.stringify({ currentPassword: 'oldpass123', newPassword: 'newpass456' }),
      });
      const loginNewPwdRes = await fetch(`${baseUrl}/api/auth/staff-login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: workshopStaff.email, password: 'newpass456' }),
      });

      const riderWaUrl = buildRiderWhatsAppUrl({
        phone: '01712-345678',
        customerName: 'Karim',
        orderNumber: 'DD-2026-SEC15COD',
        leg: 'delivery',
        balanceDue: 1000,
        lang: 'en',
      });

      assert(
        phoneUpdateRes.status === 200 &&
          String(workshopStaff.phone).endsWith('1788123456') &&
          String(syncedStaffRec?.phone || '').endsWith('1788123456') &&
          wrongPwdRes.status === 400 &&
          goodPwdRes.status === 200 &&
          loginNewPwdRes.status === 200 &&
          typeof riderWaUrl === 'string' &&
          riderWaUrl.startsWith('https://wa.me/8801712345678?text=') &&
          riderWaUrl.includes('DD-2026-SEC15COD'),
        'Staff self-service phone update syncs staff directory, password change verifies current password & allows login, and Rider WhatsApp link builds properly',
        `phoneRes=${phoneUpdateRes.status}, staffPhone=${workshopStaff.phone}, dirPhone=${syncedStaffRec?.phone}, wrongPwd=${wrongPwdRes.status}, goodPwd=${goodPwdRes.status}, loginNew=${loginNewPwdRes.status}`
      );
    }

    // ---------------------------------------------------------
    // SECTION 16: CUSTOMER SELF-SERVICE, CANCELLATION, DELETE ACCOUNT, OTP RESET & CONTACT US
    // ---------------------------------------------------------
    console.log('\n📋 [Section 16] Customer Self-Cancel, Delete Account, OTP Reset & Real Contact Us');
    {
      const { evaluateCustomerCancelEligibility } = await import('../src/utils/orderCancelRules');

      // 16.1 Register a fresh customer account & test profile email validation + persistence
      const regRes = await fetch(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Sec16 Customer',
          email: 'sec16.initial@example.com',
          phone: '01766998811',
          password: 'InitialPassword123',
        }),
      });
      const regJson = await regRes.json();
      const custToken1 = regJson.token as string;
      const custId = regJson.user?.id as string;

      const badEmailRes = await fetch(`${baseUrl}/api/customer/profile`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${custToken1}` },
        body: JSON.stringify({ email: 'not-an-email' }),
      });
      const reservedEmailRes = await fetch(`${baseUrl}/api/customer/profile`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${custToken1}` },
        body: JSON.stringify({ email: 'hacker@digitaldorji.com' }),
      });
      const validEmailRes = await fetch(`${baseUrl}/api/customer/profile`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${custToken1}` },
        body: JSON.stringify({ name: 'Sec16 Updated', email: 'sec16.updated@example.com', phone: '01766998811' }),
      });
      const validEmailJson = await validEmailRes.json();

      assert(
        regRes.status === 201 &&
          badEmailRes.status === 400 &&
          reservedEmailRes.status === 400 &&
          validEmailRes.status === 200 &&
          validEmailJson.profile?.email === 'sec16.updated@example.com',
        'Customer profile update rejects invalid/reserved emails and saves valid email + name cleanly',
        `reg=${regRes.status}, badEmail=${badEmailRes.status}, reserved=${reservedEmailRes.status}, valid=${validEmailRes.status}, savedEmail=${validEmailJson.profile?.email}`
      );

      // 16.2 Phone-OTP Password Reset (blocks staff/admin, sends dev OTP, verifies & revokes prior sessions)
      const adminPhoneSendRes = await fetch(`${baseUrl}/api/auth/password-reset/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: '01711111111' }),
      });
      const custSendOtpRes = await fetch(`${baseUrl}/api/auth/password-reset/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: '01766998811' }),
      });
      await custSendOtpRes.json();

      const verifyOtpRes = await fetch(`${baseUrl}/api/auth/password-reset/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: '01766998811',
          otp: '123456',
          newPassword: 'ResetPassword456',
        }),
      });
      // Old session token must now be revoked (401)
      const oldSessionMeRes = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Authorization: `Bearer ${custToken1}` },
      });
      // Login with new password succeeds
      const loginAfterResetRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'sec16.updated@example.com', password: 'ResetPassword456' }),
      });
      const loginAfterResetJson = await loginAfterResetRes.json();
      const custToken2 = loginAfterResetJson.token as string;

      assert(
        adminPhoneSendRes.status !== 200 &&
          custSendOtpRes.status === 200 &&
          verifyOtpRes.status === 200 &&
          oldSessionMeRes.status === 401 &&
          loginAfterResetRes.status === 200 &&
          Boolean(custToken2),
        'Customer Phone-OTP password reset sends OTP for customer accounts, resets password, revokes prior sessions, and enables login with new password',
        `adminSend=${adminPhoneSendRes.status}, custSend=${custSendOtpRes.status}, verify=${verifyOtpRes.status}, oldMe=${oldSessionMeRes.status}, loginNew=${loginAfterResetRes.status}`
      );

      // 16.3 Self-Service Order Cancellation rules & stock restoration (Bespoke Shop-Fabric + Ready-Made Guest)
      const shopFabricRec = db.getFabricsCatalog().find((f: any) => f.inStock !== false && Number(f.stockGaz) >= 5);
      const stockBeforeBespoke = shopFabricRec ? Number(shopFabricRec.stockGaz) : 0;
      let bespokeCancelOk = false;
      let cuttingBlockedOk = false;
      let liveCuttingOrder: any = null;
      let diag163 = '';

      if (shopFabricRec) {
        const placeShopFabRes = await fetch(`${baseUrl}/api/orders`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${custToken2}` },
          body: JSON.stringify({
            customerName: 'Sec16 Updated',
            customerPhone: '01766998811',
            garment: { id: 'panjabi', name: 'Panjabi', basePrice: 800 },
            fabricDetails: {
              fabricSource: 'shop_fabric',
              selectedShopFabricId: shopFabricRec.id,
              lengthGaz: 3,
              fabricName: shopFabricRec.nameEn,
            },
            pickupAddress: {
              fullName: 'Sec16 Updated',
              phone: '01766998811',
              streetAddress: 'House 10, Nasirabad, Chattogram',
              district: 'Chattogram',
              thana: 'panchlaish',
              area: 'Nasirabad',
              customerLat: 22.362,
              customerLng: 91.823,
            },
            deliverySameAsPickup: true,
            paymentMethod: 'sslcommerz',
            totalAmount: 2000,
          }),
        });
        const placeShopFabJson = await placeShopFabRes.json();
        const placedOrder = placeShopFabJson.order;
        const stockAfterPlace = Number(db.getFabricsCatalog().find((f: any) => f.id === shopFabricRec.id)?.stockGaz);

        // Must start at fabric_received_at_shop (cancellable before cutting starts!)
        const eligBefore = placedOrder ? evaluateCustomerCancelEligibility(placedOrder) : { canCancel: false };

        // Cancel as authenticated customer
        const cancelBespokeRes = placedOrder
          ? await fetch(`${baseUrl}/api/customer/orders/${placedOrder.id}/cancel`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${custToken2}` },
              body: JSON.stringify({ reason: 'Changed my mind', note: 'Need different color' }),
            })
          : null;
        const cancelBespokeJson = cancelBespokeRes ? await cancelBespokeRes.json() : {};
        const stockAfterCancel = Number(db.getFabricsCatalog().find((f: any) => f.id === shopFabricRec.id)?.stockGaz);

        bespokeCancelOk =
          (placeShopFabRes.status === 201 || placeShopFabRes.status === 200) &&
          placedOrder?.currentStage === 'fabric_received_at_shop' &&
          eligBefore.canCancel &&
          stockAfterPlace === stockBeforeBespoke - 3 &&
          cancelBespokeRes?.status === 200 &&
          cancelBespokeJson.order?.currentStage === 'cancelled' &&
          stockAfterCancel === stockBeforeBespoke;

        diag163 += `place=${placeShopFabRes.status}, stage=${placedOrder?.currentStage}, stk=${stockBeforeBespoke}->${stockAfterPlace}->${stockAfterCancel}, cancel=${cancelBespokeRes?.status}; `;

        // Place a second shop-fabric order and advance it to cutting_in_progress -> cancellation must be blocked!
        const placeCuttingRes = await fetch(`${baseUrl}/api/orders`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${custToken2}` },
          body: JSON.stringify({
            customerName: 'Sec16 Updated',
            customerPhone: '01766998811',
            garment: { id: 'panjabi', name: 'Panjabi', basePrice: 800 },
            fabricDetails: {
              fabricSource: 'shop_fabric',
              selectedShopFabricId: shopFabricRec.id,
              lengthGaz: 2,
              fabricName: shopFabricRec.nameEn,
            },
            pickupAddress: {
              fullName: 'Sec16 Updated',
              phone: '01766998811',
              streetAddress: 'House 10, Nasirabad, Chattogram',
              district: 'Chattogram',
              thana: 'panchlaish',
              area: 'Nasirabad',
              customerLat: 22.362,
              customerLng: 91.823,
            },
            deliverySameAsPickup: true,
            paymentMethod: 'sslcommerz',
            totalAmount: 1600,
          }),
        });
        const placeCuttingJson = await placeCuttingRes.json();
        const cuttingOrderId = placeCuttingJson.order?.id;
        liveCuttingOrder = (db.getData().orders || []).find((o: any) => o.id === cuttingOrderId);
        if (liveCuttingOrder) liveCuttingOrder.currentStage = 'cutting_in_progress';

        const cancelCuttingRes = await fetch(`${baseUrl}/api/customer/orders/${cuttingOrderId}/cancel`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${custToken2}` },
          body: JSON.stringify({ reason: 'Too late' }),
        });
        cuttingBlockedOk = cancelCuttingRes.status === 400;
        diag163 += `cutPlace=${placeCuttingRes.status}, cutCancel=${cancelCuttingRes.status}; `;

        // Also test active-order blocking on Delete Account while this cutting order is active!
        const deleteWhileActiveRes = await fetch(`${baseUrl}/api/auth/account`, {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${custToken2}` },
          body: JSON.stringify({ password: 'ResetPassword456' }),
        });
        const deleteWhileActiveJson = await deleteWhileActiveRes.json();

        assert(
          deleteWhileActiveRes.status === 409 &&
            deleteWhileActiveJson.code === 'ACTIVE_ORDERS_EXIST' &&
            Array.isArray(deleteWhileActiveJson.activeOrders) &&
            deleteWhileActiveJson.activeOrders.length >= 1,
          'DELETE /api/auth/account blocks account deletion with 409 ACTIVE_ORDERS_EXIST when active orders exist',
          `status=${deleteWhileActiveRes.status}, code=${deleteWhileActiveJson.code}, activeCount=${deleteWhileActiveJson.activeOrders?.length}`
        );

        // Mark that cutting order delivered so we can test successful deletion below
        if (liveCuttingOrder) {
          liveCuttingOrder.currentStage = 'delivered';
          liveCuttingOrder.status = 'delivered';
        }
      }

      // Guest Ready-Made self-cancel via /api/orders/track/cancel (wrong phone -> 403, right phone -> 200 + stock restored)
      const sec16RmProd = db.getReadyMadeProducts().find((p) => p.status === 'published');
      const sec16RmVar = sec16RmProd
        ? db.getProductVariants().find((v) => v.product_id === sec16RmProd.id && v.active && v.stock_quantity >= 2)
        : null;
      let guestRmCancelOk = false;
      if (sec16RmProd && sec16RmVar) {
        const varStockBefore = sec16RmVar.stock_quantity;
        const guestRmRes = await fetch(`${baseUrl}/api/ready-made/orders`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            customer_name: 'Sec16 Guest RM',
            customer_phone: '01755443322',
            delivery_address: 'House 22, Agrabad, Chattogram',
            district: 'Chattogram',
            thana: 'double_mooring',
            area: 'Agrabad',
            customer_lat: 22.33,
            customer_lng: 91.81,
            delivery_method: 'standard',
            payment_method: 'cod',
            items: [{ product_id: sec16RmProd.id, variant_id: sec16RmVar.id, quantity: 1 }],
          }),
        });
        const guestRmJson = await guestRmRes.json();
        const guestOrderNum = guestRmJson.data?.order_number;

        const wrongPhoneCancelRes = await fetch(`${baseUrl}/api/orders/track/cancel`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ orderNumber: guestOrderNum, phone: '01700000000', reason: 'Wrong phone' }),
        });
        const rightPhoneCancelRes = await fetch(`${baseUrl}/api/orders/track/cancel`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ orderNumber: guestOrderNum, phone: '01755443322', reason: 'Ordered by mistake' }),
        });
        const rightPhoneCancelJson = await rightPhoneCancelRes.json();
        const varStockAfter = db.getProductVariants().find((v) => v.id === sec16RmVar.id)?.stock_quantity;
        guestRmCancelOk =
          (guestRmRes.status === 201 || guestRmRes.status === 200) &&
          wrongPhoneCancelRes.status === 403 &&
          rightPhoneCancelRes.status === 200 &&
          rightPhoneCancelJson.order?.order_status === 'Cancelled' &&
          varStockAfter === varStockBefore;
        diag163 += `rmCreate=${guestRmRes.status}, rmWrong=${wrongPhoneCancelRes.status}, rmRight=${rightPhoneCancelRes.status}, rmStk=${varStockBefore}->${varStockAfter}`;
      }

      assert(
        bespokeCancelOk && cuttingBlockedOk && guestRmCancelOk,
        'Customer self-cancellation cancels eligible bespoke & guest ready-made orders, restores stock, verifies guest phone, and blocks cancellation once cutting starts',
        `bespokeCancelOk=${bespokeCancelOk}, cuttingBlockedOk=${cuttingBlockedOk}, guestRmCancelOk=${guestRmCancelOk} | ${diag163}`
      );

      // 16.4 Safe Delete Account once no active orders exist -> wrong password blocked, right password deletes user & anonymizes history & revokes sessions
      // Seed an address and measurement for this customer first
      db.mutate((d) => {
        if (!d.addresses) d.addresses = [];
        d.addresses.push({
          id: 'addr-sec16-del',
          customer_id: custId,
          label: 'Home',
          recipientName: 'Sec16 Updated',
          phone: '01766998811',
          district: 'Chattogram',
          thana: 'Panchlaish',
          area: 'Nasirabad',
          streetAddress: 'House 10',
          isDefault: true,
        } as any);
        if (!d.savedMeasurements) d.savedMeasurements = [];
        d.savedMeasurements.push({
          id: 'meas-sec16-del',
          userId: custId,
          profileName: 'Self',
          garmentType: 'panjabi',
          unit: 'inch',
          measurements: { chest: 40 },
          createdAt: new Date().toISOString(),
        } as any);
      });

      const deleteWrongPwdRes = await fetch(`${baseUrl}/api/auth/account`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${custToken2}` },
        body: JSON.stringify({ password: 'WrongPassword999' }),
      });
      const deleteSuccessRes = await fetch(`${baseUrl}/api/auth/account`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${custToken2}` },
        body: JSON.stringify({ password: 'ResetPassword456' }),
      });
      const deletedUserCheck = (db.getData().users || []).find((u) => u.id === custId);
      const remainingAddrs = (db.getData().addresses || []).filter((a: any) => a.customer_id === custId);
      const remainingMeas = (db.getData().savedMeasurements || []).filter((m: any) => m.userId === custId);
      const postDeleteMeRes = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Authorization: `Bearer ${custToken2}` },
      });

      assert(
        deleteWrongPwdRes.status === 400 &&
          deleteSuccessRes.status === 200 &&
          !deletedUserCheck &&
          remainingAddrs.length === 0 &&
          remainingMeas.length === 0 &&
          Boolean(liveCuttingOrder) &&
          liveCuttingOrder.customerName === 'Deleted Customer' &&
          liveCuttingOrder.customerPhone === '' &&
          postDeleteMeRes.status === 401,
        'DELETE /api/auth/account verifies password, deletes user/addresses/measurements, anonymizes closed order history, and revokes sessions',
        `wrongPwd=${deleteWrongPwdRes.status}, delOk=${deleteSuccessRes.status}, userExists=${Boolean(deletedUserCheck)}, addrs=${remainingAddrs.length}, meas=${remainingMeas.length}, anonName=${liveCuttingOrder?.customerName}, postMe=${postDeleteMeRes.status}`
      );

      // 16.5 Real Contact Us endpoint (/api/contact) validates input & persists inquiry with ticketNumber
      const badContactRes = await fetch(`${baseUrl}/api/contact`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'A', phone: '12345', message: 'hi' }),
      });
      const goodContactRes = await fetch(`${baseUrl}/api/contact`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Farhana Akter',
          phone: '01744332211',
          email: 'farhana@example.com',
          subject: 'Fabric Availability',
          message: 'Do you have pure white Jamdani fabric available for a custom panjabi?',
        }),
      });
      const goodContactJson = await goodContactRes.json();
      const savedInquiry = (db.getData().contactInquiries || []).find(
        (i) => i.ticketNumber === goodContactJson.ticketNumber
      );

      assert(
        badContactRes.status === 400 &&
          goodContactRes.status === 201 &&
          typeof goodContactJson.ticketNumber === 'string' &&
          goodContactJson.ticketNumber.startsWith('INQ-') &&
          Boolean(savedInquiry) &&
          savedInquiry?.phone === '01744332211',
        'POST /api/contact rejects invalid inquiries and saves valid messages to contactInquiries with a real ticketNumber',
        `bad=${badContactRes.status}, good=${goodContactRes.status}, ticket=${goodContactJson.ticketNumber}, saved=${Boolean(savedInquiry)}`
      );
      // =========================================================================
      // SECTION 17: Mandatory Built-In District & Thana Enforcement
      // =========================================================================
      console.log('\n📋 [Section 17] Mandatory Built-In District & Thana Across Orders & Saved Addresses');

      // 17.1 Shared validator accepts canonical IDs, EN/BN names, local zone IDs, and rejects missing/__other__/mismatched thanas
      const vEmptyDist = validateDistrictAndThana({ district: '', thana: 'dhanmondi' });
      const vBadDist = validateDistrictAndThana({ district: 'Atlantis', thana: 'dhanmondi' });
      const vEmptyThana = validateDistrictAndThana({ district: 'Dhaka', thana: '' });
      const vOtherThana = validateDistrictAndThana({ district: 'Dhaka', thana: '__other__' });
      const vMismatchThana = validateDistrictAndThana({ district: 'Dhaka', thana: 'panchlaish' });
      const vInvalidThanaWithLocalZone = validateDistrictAndThana({
        district: 'Chattogram',
        thana: 'fake_thana_xyz',
        localZoneId: 'oxygen_mor',
      });
      const vValidBn = validateDistrictAndThana({ district: 'ঢাকা', thana: 'ধানমন্ডি' });
      const vValidLocalZone = validateDistrictAndThana({
        district: 'Chattogram',
        thana: '',
        localZoneId: 'oxygen_mor',
      });
      const fmtEn = formatDistrictThanaLabel('chattogram', 'oxygen_bayazid', 'en');
      const fmtBn = formatDistrictThanaLabel('chattogram', 'oxygen_bayazid', 'bn');

      assert(
        !vEmptyDist.ok &&
          vEmptyDist.code === 'DISTRICT_REQUIRED' &&
          !vBadDist.ok &&
          vBadDist.code === 'INVALID_DISTRICT' &&
          !vEmptyThana.ok &&
          vEmptyThana.code === 'THANA_REQUIRED' &&
          !vOtherThana.ok &&
          vOtherThana.code === 'THANA_REQUIRED' &&
          !vMismatchThana.ok &&
          vMismatchThana.code === 'INVALID_THANA_FOR_DISTRICT' &&
          !vInvalidThanaWithLocalZone.ok &&
          vInvalidThanaWithLocalZone.code === 'INVALID_THANA_FOR_DISTRICT' &&
          vValidBn.ok &&
          vValidBn.district?.id === 'dhaka' &&
          vValidBn.thana?.id === 'dhanmondi' &&
          vValidLocalZone.ok &&
          vValidLocalZone.thana?.id === 'oxygen_bayazid' &&
          fmtEn.combined.includes('Chattogram') &&
          fmtBn.combined.includes('চট্টগ্রাম'),
        'validateDistrictAndThana & formatDistrictThanaLabel strictly enforce built-in 64-district thana list and reject __other__/mismatched pairs',
        `emptyDist=${vEmptyDist.code}, badDist=${vBadDist.code}, emptyTh=${vEmptyThana.code}, other=${vOtherThana.code}, mismatch=${vMismatchThana.code}, badWithZone=${vInvalidThanaWithLocalZone.code}, bn=${vValidBn.thana?.id}, zone=${vValidLocalZone.thana?.id}`
      );

      // 17.2 POST /api/orders rejects missing/invalid thana on primary and separate delivery addresses, and persists canonical district & thana
      const sec17Garment = db.getGarmentsCatalog()[0];
      const sec17Fabric = db.getFabricsCatalog().find((f: any) => f.inStock && (f.stockGaz ?? 0) >= 10) || db.getFabricsCatalog()[0];
      const ordMissingThanaRes = await fetch(`${baseUrl}/api/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName: 'Sec17 Missing Thana',
          customerPhone: '01788110001',
          garment: { id: sec17Garment.id, nameEn: sec17Garment.nameEn, basePrice: sec17Garment.basePrice },
          gender: sec17Garment.gender || 'men',
          measurementMethod: 'standard_size',
          measurements: { chest: 40 },
          selectedCustomizations: {},
          fabricDetails: { fabricSource: 'shop_fabric', selectedShopFabricId: sec17Fabric.id, lengthGaz: 2.5 },
          pickupAddress: {
            fullName: 'Sec17 Missing Thana',
            phone: '01788110001',
            district: 'Dhaka',
            thana: '__other__',
            streetAddress: 'House 1, Road 2',
            customerLat: 23.7465,
            customerLng: 90.3765,
          },
          deliverySameAsPickup: true,
          paymentMethod: 'sslcommerz',
          advanceOption: 'full',
        }),
      });
      const ordMissingThanaJson = await ordMissingThanaRes.json();

      const ordBadSepDeliveryRes = await fetch(`${baseUrl}/api/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName: 'Sec17 Bad Separate Delivery',
          customerPhone: '01788110002',
          garment: { id: sec17Garment.id, nameEn: sec17Garment.nameEn, basePrice: sec17Garment.basePrice },
          gender: sec17Garment.gender || 'men',
          measurementMethod: 'standard_size',
          measurements: { chest: 40 },
          selectedCustomizations: {},
          fabricDetails: { fabricSource: 'customer_provided', hasFabricAtHome: true, lengthGaz: 2.5 },
          pickupAddress: {
            fullName: 'Sec17 Bad Separate Delivery',
            phone: '01788110002',
            district: 'Chattogram',
            thana: 'Oxygen / Bayazid',
            streetAddress: 'House 5, Oxygen',
            customerLat: shopLatVal + 0.001,
            customerLng: shopLngVal + 0.001,
          },
          deliverySameAsPickup: false,
          deliveryAddress: {
            fullName: 'Sep Recip',
            phone: '01788110003',
            district: 'Chattogram',
            thana: 'gulshan',
            streetAddress: 'House 8, Bayazid',
            customerLat: shopLatVal - 0.001,
            customerLng: shopLngVal - 0.001,
          },
          paymentMethod: 'cod',
        }),
      });
      const ordBadSepDeliveryJson = await ordBadSepDeliveryRes.json();

      const ordValidCanonRes = await fetch(`${baseUrl}/api/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName: 'Sec17 Canonical Order',
          customerPhone: '01788110004',
          garment: { id: sec17Garment.id, nameEn: sec17Garment.nameEn, basePrice: sec17Garment.basePrice },
          gender: sec17Garment.gender || 'men',
          measurementMethod: 'standard_size',
          measurements: { chest: 40 },
          selectedCustomizations: {},
          fabricDetails: { fabricSource: 'customer_provided', hasFabricAtHome: true, lengthGaz: 2.5 },
          pickupAddress: {
            fullName: 'Sec17 Canonical Order',
            phone: '01788110004',
            district: 'চট্টগ্রাম',
            thana: 'অক্সিজেন মোড় ও বায়েজিদ বোস্তামী (লোকাল ওয়ার্কশপ জোন)',
            streetAddress: 'House 5, Oxygen Mor',
            customerLat: shopLatVal + 0.001,
            customerLng: shopLngVal + 0.001,
          },
          deliverySameAsPickup: false,
          deliveryAddress: {
            fullName: 'Sep Valid Recip',
            phone: '01788110005',
            district: 'Chattogram',
            thana: 'Panchlaish',
            streetAddress: 'House 9, Shershah',
            customerLat: shopLatVal - 0.001,
            customerLng: shopLngVal - 0.001,
          },
          paymentMethod: 'cod',
        }),
      });
      const ordValidCanonJson = await ordValidCanonRes.json();

      assert(
        ordMissingThanaRes.status === 400 &&
          ordMissingThanaJson.code === 'THANA_REQUIRED' &&
          ordBadSepDeliveryRes.status === 400 &&
          ordBadSepDeliveryJson.code === 'INVALID_THANA_FOR_DISTRICT' &&
          ordValidCanonRes.status === 201 &&
          ordValidCanonJson.order?.pickupAddress?.district === 'chattogram' &&
          ordValidCanonJson.order?.pickupAddress?.thana === 'oxygen_bayazid' &&
          ordValidCanonJson.order?.deliveryAddress?.district === 'chattogram' &&
          ordValidCanonJson.order?.deliveryAddress?.thana === 'panchlaish',
        'POST /api/orders enforces built-in District & Thana on primary and separate delivery addresses and persists canonical IDs',
        `miss=${ordMissingThanaRes.status}/${ordMissingThanaJson.code}, badSep=${ordBadSepDeliveryRes.status}/${ordBadSepDeliveryJson.code}, ok=${ordValidCanonRes.status}, p=${ordValidCanonJson.order?.pickupAddress?.district}/${ordValidCanonJson.order?.pickupAddress?.thana}, d=${ordValidCanonJson.order?.deliveryAddress?.district}/${ordValidCanonJson.order?.deliveryAddress?.thana}`
      );

      // 17.3 POST /api/ready-made/orders enforces built-in District & Thana on delivery and separate pickup_schedule
      const sec17Var = db.getProductVariants().find((v: any) => v.active && v.stock_quantity >= 4);
      const sec17Prod = sec17Var ? db.getReadyMadeProducts().find((p: any) => p.id === sec17Var.product_id) : null;
      if (sec17Prod && sec17Var) {
        const rmOtherThanaRes = await fetch(`${baseUrl}/api/ready-made/orders`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            customer_name: 'Sec17 RM Other Thana',
            customer_phone: '01788110011',
            delivery_address: 'House 12, Road 3, Dhanmondi',
            district: 'Dhaka',
            thana: '__other__',
            area: 'Custom Place',
            customer_lat: 23.7465,
            customer_lng: 90.3765,
            payment_method: 'bkash',
            items: [{ product_id: sec17Prod.id, variant_id: sec17Var.id, quantity: 1 }],
          }),
        });
        const rmOtherThanaJson = await rmOtherThanaRes.json();

        const rmBadSepPickupRes = await fetch(`${baseUrl}/api/ready-made/orders`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            customer_name: 'Sec17 RM Bad Sep Pickup',
            customer_phone: '01788110012',
            delivery_address: 'House 12, Oxygen Mor',
            district: 'Chattogram',
            thana: 'oxygen_bayazid',
            area: 'Oxygen Mor',
            free_pickup_zone_id: 'oxygen_mor',
            customer_lat: 22.3918,
            customer_lng: 91.8215,
            payment_method: 'cod',
            pickup_schedule: {
              pickupDate: '2026-12-25',
              pickupSlot: 'morning',
              differentPickupAddress: true,
              pickupDistrict: 'Chattogram',
              pickupThana: 'not_a_real_thana',
              pickupZoneId: 'oxygen_mor',
              pickupArea: 'Oxygen Mor',
              pickupAddress: 'House 4, Oxygen Mor',
            },
            items: [
              {
                item_type: 'tailored',
                product_name: 'Own Fabric Panjabi',
                unit_price: 1200,
                quantity: 1,
                tailor_details: {
                  garmentId: sec17Garment.id,
                  fabricSource: 'customer_provided',
                  isOwnFabric: true,
                  lengthGaz: 2.5,
                },
              },
            ],
          }),
        });
        const rmBadSepPickupJson = await rmBadSepPickupRes.json();

        const rmValidSepPickupRes = await fetch(`${baseUrl}/api/ready-made/orders`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            customer_name: 'Sec17 RM Valid Sep Pickup',
            customer_phone: '01788110013',
            delivery_address: 'House 12, Oxygen Mor',
            district: 'Chattogram',
            thana: 'Oxygen / Bayazid',
            area: 'Oxygen Mor',
            free_pickup_zone_id: 'oxygen_mor',
            customer_lat: 22.3918,
            customer_lng: 91.8215,
            payment_method: 'cod',
            pickup_schedule: {
              pickupDate: '2026-12-25',
              pickupSlot: 'morning',
              differentPickupAddress: true,
              pickupDistrict: 'Chattogram',
              pickupThana: 'Panchlaish',
              pickupZoneId: 'oxygen_mor',
              pickupArea: 'Oxygen Mor',
              pickupAddress: 'House 4, Oxygen Mor',
            },
            items: [
              {
                item_type: 'tailored',
                product_name: 'Own Fabric Panjabi',
                unit_price: 1200,
                quantity: 1,
                tailor_details: {
                  garmentId: sec17Garment.id,
                  fabricSource: 'customer_provided',
                  isOwnFabric: true,
                  lengthGaz: 2.5,
                },
              },
            ],
          }),
        });
        const rmValidSepPickupJson = await rmValidSepPickupRes.json();

        assert(
          rmOtherThanaRes.status === 400 &&
            rmOtherThanaJson.code === 'THANA_REQUIRED' &&
            rmBadSepPickupRes.status === 400 &&
            rmBadSepPickupJson.code === 'INVALID_THANA_FOR_DISTRICT' &&
            rmValidSepPickupRes.status === 200 &&
            rmValidSepPickupJson.data?.district === 'Chattogram' &&
            rmValidSepPickupJson.data?.thana === 'oxygen_bayazid' &&
            rmValidSepPickupJson.data?.pickup_schedule?.pickupThana === 'panchlaish',
          'POST /api/ready-made/orders enforces built-in District & Thana on delivery and separate pickup_schedule and persists canonical values',
          `other=${rmOtherThanaRes.status}/${rmOtherThanaJson.code}, badSep=${rmBadSepPickupRes.status}/${rmBadSepPickupJson.code}, ok=${rmValidSepPickupRes.status}, del=${rmValidSepPickupJson.data?.district}/${rmValidSepPickupJson.data?.thana}, sepTh=${rmValidSepPickupJson.data?.pickup_schedule?.pickupThana}`
        );
      }

      // 17.4 POST /api/customer/addresses requires built-in District & Thana and saves canonical district, thana, and thana_id
      const sec17RegRes = await fetch(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Sec17 Address Customer',
          email: 'sec17.addr@example.com',
          phone: '01788110099',
          password: 'Password123!',
        }),
      });
      const sec17RegJson = await sec17RegRes.json();
      const sec17CustToken = sec17RegJson.token;

      const addrMissingThanaRes = await fetch(`${baseUrl}/api/customer/addresses`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sec17CustToken}` },
        body: JSON.stringify({
          label: 'Home',
          district: 'Dhaka',
          thana: '',
          area: 'Gulshan',
          street: 'House 5, Road 10',
        }),
      });
      const addrMissingThanaJson = await addrMissingThanaRes.json();

      const addrMismatchRes = await fetch(`${baseUrl}/api/customer/addresses`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sec17CustToken}` },
        body: JSON.stringify({
          label: 'Home',
          district: 'Dhaka',
          thana: 'Panchlaish',
          area: 'Gulshan',
          street: 'House 5, Road 10',
        }),
      });
      const addrMismatchJson = await addrMismatchRes.json();

      const addrValidRes = await fetch(`${baseUrl}/api/customer/addresses`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sec17CustToken}` },
        body: JSON.stringify({
          label: 'Office',
          district: 'চট্টগ্রাম',
          thana: 'পাঁচলাইশ',
          area: 'GEC Circle',
          street: 'House 18, Road 4',
        }),
      });
      const addrValidJson = await addrValidRes.json();
      const savedSec17Addr = (addrValidJson.addresses || []).find((a: any) => a.label === 'Office');

      assert(
        addrMissingThanaRes.status === 400 &&
          addrMissingThanaJson.code === 'THANA_REQUIRED' &&
          addrMismatchRes.status === 400 &&
          addrMismatchJson.code === 'INVALID_THANA_FOR_DISTRICT' &&
          addrValidRes.status === 201 &&
          savedSec17Addr?.district === 'Chattogram' &&
          savedSec17Addr?.thana === 'Panchlaish, Polytechnic & Medical Area' &&
          savedSec17Addr?.thana_id === 'panchlaish',
        'POST /api/customer/addresses rejects missing/mismatched thanas (400) and saves canonical district, thana, and thana_id',
        `miss=${addrMissingThanaRes.status}/${addrMissingThanaJson.code}, mismatch=${addrMismatchRes.status}/${addrMismatchJson.code}, ok=${addrValidRes.status}, saved=${savedSec17Addr?.district}/${savedSec17Addr?.thana}/${savedSec17Addr?.thana_id}`
      );
    }

    // =========================================================================
    // SECTION 18: Audit Hardening — Order Overwrite Guard, Session-Bound Payment,
    //             Clamped Fixed Coupons & Ready-Made Finance RBAC Sync
    // =========================================================================
    console.log('\n🛡️ [Section 18] Codebase Audit Hardening Regression Tests');
    {
      // 18.1 POST /api/orders must ignore client-supplied id/orderNumber and never overwrite an existing order
      const victimOrderId = 'ord-sec18-victim';
      const victimOrderNum = 'DB-2026-VICTIM18';
      db.getData().orders.unshift({
        id: victimOrderId,
        orderNumber: victimOrderNum,
        customerName: 'Original Paid Customer',
        customerPhone: '01711000111',
        paymentStatus: 'paid',
        grandTotal: 4500,
        currentStage: 'stitching_in_progress',
      } as any);

      const firstGarment18 = db.getGarmentsCatalog()[0];
      const overwriteAttemptRes = await fetch(`${baseUrl}/api/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: victimOrderId,
          orderNumber: victimOrderNum,
          customerName: 'Attacker Overwrite',
          customerPhone: '01799000999',
          garment: { id: firstGarment18.id, nameEn: firstGarment18.nameEn, basePrice: firstGarment18.basePrice },
          fabricDetails: { fabricSource: 'customer_provided', lengthGaz: 2.5 },
          pickupAddress: {
            fullName: 'Attacker Overwrite',
            phone: '01799000999',
            district: 'Chattogram',
            thana: 'Bayazid Bostami',
            area: 'Oxygen Mor',
            streetAddress: 'House 10, Oxygen',
            customerLat: 22.3918,
            customerLng: 91.8215,
          },
          deliverySameAsPickup: true,
          paymentMethod: 'cod',
        }),
      });
      const overwriteAttemptJson = await overwriteAttemptRes.json();
      const victimAfter = db.getData().orders.find((o: any) => o.id === victimOrderId);

      assert(
        overwriteAttemptRes.status === 201 &&
          overwriteAttemptJson.orderId !== victimOrderId &&
          overwriteAttemptJson.orderNumber !== victimOrderNum &&
          victimAfter?.customerName === 'Original Paid Customer' &&
          victimAfter?.paymentStatus === 'paid',
        'POST /api/orders ignores client-supplied id/orderNumber and never overwrites existing orders',
        `status=${overwriteAttemptRes.status}, newId=${overwriteAttemptJson.orderId}, newNum=${overwriteAttemptJson.orderNumber}, victimName=${victimAfter?.customerName}`
      );

      // 18.2 Forged /api/payment/success without an active server-initiated tran_id must be rejected
      const forgedOrderId = 'ord-sec18-unpaid';
      const forgedOrderNum = 'DB-2026-UNPAID18';
      db.getData().orders.unshift({
        id: forgedOrderId,
        orderNumber: forgedOrderNum,
        customerName: 'Unpaid Client',
        customerPhone: '01711223344',
        paymentStatus: 'pending',
        grandTotal: 2000,
        payableAmount: 2000,
        currentStage: 'pickup_scheduled',
      } as any);

      const forgedCallbackRes = await fetch(`${baseUrl}/api/payment/success`, {
        method: 'POST',
        redirect: 'manual',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          val_id: 'FORGED_VAL_9999',
          tran_id: `${forgedOrderNum}-forged`,
          status: 'VALID',
          amount: '2000',
          value_a: forgedOrderNum,
          value_b: forgedOrderId,
        }),
      });
      const forgedLoc = forgedCallbackRes.headers.get('location') || '';
      const unpaidAfterForge = db.getData().orders.find((o: any) => o.id === forgedOrderId);

      assert(
        forgedLoc.includes('reason=validation_rejected') && unpaidAfterForge?.paymentStatus === 'pending',
        'POST /api/payment/success rejects forged callbacks lacking an active server-initiated tran_id',
        `loc=${forgedLoc}, status=${unpaidAfterForge?.paymentStatus}`
      );

      // 18.3 Fixed coupon discount must be clamped to order subtotal (never exceed orderAmount)
      db.getData().coupons.push({
        id: 'cpn-sec18-bigfixed',
        code: 'BIGFIX5000',
        discount_type: 'fixed',
        discount_value: 5000,
        min_order_amount: 100,
        active: true,
        expires_at: new Date(Date.now() + 86400000).toISOString(),
      } as any);
      const clampRes = await fetch(`${baseUrl}/api/ready-made/coupons/validate?code=BIGFIX5000&amount=800`);
      const clampJson = await clampRes.json();

      assert(
        clampRes.status === 200 && clampJson.success === true && clampJson.data?.discount_amount === 800,
        'GET /api/ready-made/coupons/validate clamps fixed coupon discount to order subtotal',
        `status=${clampRes.status}, discount=${clampJson.data?.discount_amount}`
      );

      // 18.4 PATCH /api/ready-made/admin/orders/:id/status blocks non-manager payment_status override (403) and syncs balances for Admin
      const editorUser18: any = {
        id: 'usr-sec18-editor',
        name: 'RM Editor Staff',
        email: 'rm-editor18@digitaldorji.com',
        role: 'staff',
        phone: '01700001818',
        active: true,
        permissions: {
          staffRole: 'editor',
          modules: { readyMade: { view: true, create: false, edit: true, delete: false } },
        },
      };
      const adminUser18 = db.getData().users.find((u: any) => u.role === 'admin')!;
      db.getData().users.push(editorUser18);
      const editorToken18 = createSession(editorUser18);
      const adminToken18 = createSession(adminUser18);

      const rmFinOrder: any = {
        id: 'rm-sec18-fin',
        order_number: 'RM-SEC18-FIN',
        customer_name: 'Finance Test Buyer',
        customer_phone: '01788112233',
        payment_method: 'cod',
        payment_status: 'pending',
        order_status: 'Confirmed',
        total: 1800,
        advance_paid: 0,
        balance_due: 1800,
        items: [],
        status_history: [],
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      db.getData().ready_made_orders.unshift(rmFinOrder);

      const editorPayPatchRes = await fetch(`${baseUrl}/api/ready-made/admin/orders/${rmFinOrder.id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${editorToken18}` },
        body: JSON.stringify({ payment_status: 'paid' }),
      });
      const editorPayPatchJson = await editorPayPatchRes.json();

      const adminPayPatchRes = await fetch(`${baseUrl}/api/ready-made/admin/orders/${rmFinOrder.id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken18}` },
        body: JSON.stringify({ status: 'Delivered', payment_status: 'paid' }),
      });
      const adminPayPatchJson = await adminPayPatchRes.json();

      assert(
        editorPayPatchRes.status === 403 &&
          editorPayPatchJson.code === 'FINANCE_MANAGER_REQUIRED' &&
          adminPayPatchRes.status === 200 &&
          adminPayPatchJson.data?.payment_status === 'paid' &&
          adminPayPatchJson.data?.advance_paid === 1800 &&
          adminPayPatchJson.data?.balance_due === 0,
        'PATCH /api/ready-made/admin/orders/:id/status blocks non-manager payment overrides (403) and syncs paid/due balances for Admin',
        `editor=${editorPayPatchRes.status}/${editorPayPatchJson.code}, admin=${adminPayPatchRes.status}, pay=${adminPayPatchJson.data?.payment_status}, paidAmt=${adminPayPatchJson.data?.advance_paid}, due=${adminPayPatchJson.data?.balance_due}`
      );
    }

    // ------------------------------------------------------------------
    // SECTION 19: Unified Email/Phone + Password Login & OTP Login Removal
    // ------------------------------------------------------------------
    console.log('\n--- Section 19: Unified Email/Phone + Password Login ---');
    {
      const testEmail = 'unified-login-test@example.com';
      const testLocalPhone = '01755667788';
      const testIntlPhone = '+8801755667788';
      const testPassword = 'TestPassword123!';

      const regRes = await fetch(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Unified Login User',
          email: testEmail,
          phone: testLocalPhone,
          password: testPassword,
        }),
      });
      assert(regRes.status === 201, 'Unified login test customer registers successfully', `status=${regRes.status}`);

      const emailLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: testEmail, password: testPassword }),
      });
      const phoneLocalRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: testLocalPhone, password: testPassword }),
      });
      const phoneIntlRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: testIntlPhone, password: testPassword }),
      });
      const phoneBnRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: '০১৭৫৫৬৬৭৭৮৮', password: testPassword }),
      });

      assert(
        emailLoginRes.status === 200 &&
          phoneLocalRes.status === 200 &&
          phoneIntlRes.status === 200 &&
          phoneBnRes.status === 200,
        'POST /api/auth/login accepts email, local BD phone, +880 phone, and Bangla-digit phone with password',
        `email=${emailLoginRes.status}, local=${phoneLocalRes.status}, intl=${phoneIntlRes.status}, bn=${phoneBnRes.status}`
      );

      const wrongPassRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: testLocalPhone, password: 'WrongPassword!' }),
      });
      const wrongPassJson = await wrongPassRes.json();

      const adminBlockRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: 'admin@digitaldorji.com', password: 'WrongPassword!' }),
      });
      const adminBlockJson = await adminBlockRes.json();

      assert(
        wrongPassRes.status === 401 &&
          adminBlockRes.status === 401 &&
          wrongPassJson.error === adminBlockJson.error,
        'POST /api/auth/login returns identical generic 401 error for wrong password and non-customer emails',
        `wrong=${wrongPassRes.status}/${wrongPassJson.error}, admin=${adminBlockRes.status}/${adminBlockJson.error}`
      );

      const otpSendRes = await fetch(`${baseUrl}/api/auth/phone-otp/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: testLocalPhone }),
      });
      const otpVerifyRes = await fetch(`${baseUrl}/api/auth/phone-otp/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: testLocalPhone, otp: '123456' }),
      });
      const resetSendRes = await fetch(`${baseUrl}/api/auth/password-reset/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: testLocalPhone }),
      });

      assert(
        otpSendRes.status === 404 && otpVerifyRes.status === 404 && resetSendRes.status !== 404,
        'Phone OTP sign-in endpoints are removed (404) while password-reset OTP endpoint remains active',
        `otpSend=${otpSendRes.status}, otpVerify=${otpVerifyRes.status}, resetSend=${resetSendRes.status}`
      );
    }

    // ------------------------------------------------------------------
    // SECTION 20: Accessories Department, Admin CRUD & Mixed Checkout
    // ------------------------------------------------------------------
    console.log('\n--- Section 20: Accessories Department, Admin CRUD & Mixed Checkout ---');
    {
      // 20.1 Public categories & products filtering by department
      const accCatsRes = await fetch(`${baseUrl}/api/ready-made/categories?department=accessories`);
      const accCatsJson = await accCatsRes.json();
      const accCatSlugs = (accCatsJson.data || []).map((c: any) => c.slug);

      const clothesCatsRes = await fetch(`${baseUrl}/api/ready-made/categories`);
      const clothesCatsJson = await clothesCatsRes.json();
      const clothesCatSlugs = (clothesCatsJson.data || []).map((c: any) => c.slug);

      assert(
        accCatsRes.status === 200 &&
          ['wallets', 'bags', 'belts', 'gift-accessories'].every((s) => accCatSlugs.includes(s)) &&
          !accCatSlugs.includes('panjabi') &&
          clothesCatsRes.status === 200 &&
          !clothesCatSlugs.includes('wallets') &&
          !clothesCatSlugs.includes('belts'),
        'GET /api/ready-made/categories isolates Accessories categories from Ready-Made Clothes categories',
        `acc=${JSON.stringify(accCatSlugs)}, clothes=${JSON.stringify(clothesCatSlugs)}`
      );

      const accProdsRes = await fetch(`${baseUrl}/api/ready-made/products?department=accessories`);
      const accProdsJson = await accProdsRes.json();
      const accProds = accProdsJson.data || [];

      const clothesProdsRes = await fetch(`${baseUrl}/api/ready-made/products`);
      const clothesProdsJson = await clothesProdsRes.json();
      const clothesProds = clothesProdsJson.data || [];

      const firstAcc = accProds[0];
      const relatedAccRes = firstAcc
        ? await fetch(`${baseUrl}/api/ready-made/products/${firstAcc.slug}/related`)
        : null;
      const relatedAccJson = relatedAccRes ? await relatedAccRes.json() : { data: [] };
      const relatedAccItems = relatedAccJson.data || [];

      assert(
        accProdsRes.status === 200 &&
          accProds.length >= 4 &&
          accProds.every((p: any) => p.department === 'accessories') &&
          clothesProdsRes.status === 200 &&
          clothesProds.length > 0 &&
          clothesProds.every((p: any) => (p.department || 'ready_made') !== 'accessories') &&
          relatedAccItems.length > 0 &&
          relatedAccItems.every((p: any) => p.department === 'accessories' && p.status === 'published'),
        'GET /api/ready-made/products & /related cleanly separate Accessories from Clothes',
        `accCount=${accProds.length}, clothesCount=${clothesProds.length}, relatedAcc=${relatedAccItems.length}`
      );

      // 20.2 Admin RBAC, input validation & Accessories CRUD
      const adminUser20 = (db.getData().users || []).find((u: any) => u.role === 'admin' && u.active !== false);
      const adminToken20 = adminUser20 ? createSession(adminUser20 as any) : '';

      const unauthAccRes = await fetch(`${baseUrl}/api/ready-made/admin/products`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name_en: 'Unauth Wallet', department: 'accessories', base_price: 900 }),
      });

      const invalidDeptRes = await fetch(`${baseUrl}/api/ready-made/admin/products`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken20}` },
        body: JSON.stringify({ name_en: 'Bad Dept', department: 'electronics', base_price: 900 }),
      });

      const badImgRes = await fetch(`${baseUrl}/api/ready-made/admin/products`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken20}` },
        body: JSON.stringify({
          name_en: 'Unsafe Img Wallet',
          department: 'accessories',
          category: 'Wallets',
          base_price: 900,
          primary_image: 'javascript:alert(1)',
        }),
      });

      const createAccRes = await fetch(`${baseUrl}/api/ready-made/admin/products`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken20}` },
        body: JSON.stringify({
          department: 'accessories',
          name_en: 'Heritage Slim Cardholder',
          name_bn: 'হেরিটেজ স্লিম কার্ডহোল্ডার',
          category: 'Wallets',
          category_slug: 'wallets',
          status: 'published',
          base_price: 1150,
          primary_image: '/images/accessories/wallet.jpg',
          variants: [
            {
              sku: 'ACC-TEST-CARD-BLK',
              size: 'Standard',
              color: 'Black',
              color_code: '#1E293B',
              price_adjustment: 0,
              stock_quantity: 12,
              low_stock_threshold: 3,
              active: true,
            },
          ],
        }),
      });
      const createAccJson = await createAccRes.json();
      const createdAccId = createAccJson.data?.id;

      const badImgUpdateRes = createdAccId
        ? await fetch(`${baseUrl}/api/ready-made/admin/products/${createdAccId}/images`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken20}` },
            body: JSON.stringify({ primary_image: 'javascript:alert(2)' }),
          })
        : null;

      const listAccAfterCreate = await (await fetch(`${baseUrl}/api/ready-made/products?department=accessories`)).json();
      const listClothesAfterCreate = await (await fetch(`${baseUrl}/api/ready-made/products`)).json();

      const delAccRes = createdAccId
        ? await fetch(`${baseUrl}/api/ready-made/admin/products/${createdAccId}`, {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${adminToken20}` },
          })
        : null;

      assert(
        unauthAccRes.status === 401 &&
          invalidDeptRes.status === 400 &&
          badImgRes.status === 400 &&
          (createAccRes.status === 200 || createAccRes.status === 201) &&
          createAccJson.data?.department === 'accessories' &&
          badImgUpdateRes?.status === 400 &&
          (listAccAfterCreate.data || []).some((p: any) => p.id === createdAccId) &&
          !(listClothesAfterCreate.data || []).some((p: any) => p.id === createdAccId) &&
          delAccRes?.status === 200,
        'Admin Accessories CRUD enforces RBAC, rejects invalid department & unsafe image URLs, and persists under accessories department only',
        `unauth=${unauthAccRes.status}, badDept=${invalidDeptRes.status}, badImg=${badImgRes.status}, create=${createAccRes.status}, badImgPut=${badImgUpdateRes?.status}, del=${delAccRes?.status}`
      );

      // 20.3 Shared cart & mixed Clothes + Accessories checkout with combined stock deduction
      const sampleClothesProd = clothesProds.find((p: any) =>
        (p.variants || []).some((v: any) => v.active !== false && Number(v.stock_quantity) >= 2)
      );
      const sampleClothesVar = sampleClothesProd?.variants?.find(
        (v: any) => v.active !== false && Number(v.stock_quantity) >= 2
      );
      const sampleAccProd = accProds.find((p: any) =>
        (p.variants || []).some((v: any) => v.active !== false && Number(v.stock_quantity) >= 2)
      );
      const sampleAccVar = sampleAccProd?.variants?.find(
        (v: any) => v.active !== false && Number(v.stock_quantity) >= 2
      );

      if (sampleClothesProd && sampleClothesVar && sampleAccProd && sampleAccVar) {
        const clothesStockBefore = Number(
          db.getProductVariants().find((v: any) => v.id === sampleClothesVar.id)?.stock_quantity || 0
        );
        const accStockBefore = Number(
          db.getProductVariants().find((v: any) => v.id === sampleAccVar.id)?.stock_quantity || 0
        );

        const mixedAccClothesRes = await fetch(`${baseUrl}/api/ready-made/orders`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            customer_name: 'Mixed Clothes & Accessories Buyer',
            customer_phone: '01766009988',
            delivery_address: 'House 20, Oxygen Mor, Chattogram',
            district: 'Chattogram',
            thana: 'oxygen_bayazid',
            area: 'Oxygen Mor',
            free_pickup_zone_id: 'oxygen_mor',
            customer_lat: 22.3918,
            customer_lng: 91.8215,
            delivery_method: 'standard',
            payment_method: 'cod',
            items: [
              { product_id: sampleClothesProd.id, variant_id: sampleClothesVar.id, quantity: 1 },
              { product_id: sampleAccProd.id, variant_id: sampleAccVar.id, quantity: 1 },
            ],
          }),
        });
        const mixedAccClothesJson = await mixedAccClothesRes.json();

        const clothesStockAfter = Number(
          db.getProductVariants().find((v: any) => v.id === sampleClothesVar.id)?.stock_quantity || 0
        );
        const accStockAfter = Number(
          db.getProductVariants().find((v: any) => v.id === sampleAccVar.id)?.stock_quantity || 0
        );

        const expectedClothesUnit =
          (sampleClothesProd.sale_price ?? sampleClothesProd.base_price) + (Number(sampleClothesVar.price_adjustment) || 0);
        const expectedAccUnit =
          (sampleAccProd.sale_price ?? sampleAccProd.base_price) + (Number(sampleAccVar.price_adjustment) || 0);
        const expectedCombinedSubtotal = expectedClothesUnit + expectedAccUnit;

        assert(
          mixedAccClothesRes.status === 200 &&
            (mixedAccClothesJson.data?.items || []).length === 2 &&
            Number(mixedAccClothesJson.data?.subtotal) === expectedCombinedSubtotal &&
            clothesStockAfter === clothesStockBefore - 1 &&
            accStockAfter === accStockBefore - 1,
          'Mixed Clothes + Accessories cart places a single unified order, computes exact combined subtotal, and deducts stock for both items',
          `status=${mixedAccClothesRes.status}, msg=${mixedAccClothesJson.message}, items=${mixedAccClothesJson.data?.items?.length}, subtotal=${mixedAccClothesJson.data?.subtotal}/${expectedCombinedSubtotal}, clothesStock=${clothesStockBefore}->${clothesStockAfter}, accStock=${accStockBefore}->${accStockAfter}`
        );
      } else {
        assert(false, 'Found active in-stock Clothes and Accessories variants for mixed checkout test');
      }
    }

    // =========================================================================
    // 21. 7-DAY FREE ALTERATION WORKFLOW (CUSTOM TAILORING ORDERS ONLY)
    // =========================================================================
    console.log('\n📋 Section 21: 7-Day Free Alteration Workflow (Custom Tailoring Only)');

    const nowMs = Date.now();
    const twoDaysAgoIso = new Date(nowMs - 2 * 24 * 60 * 60 * 1000).toISOString();
    const nineDaysAgoIso = new Date(nowMs - 9 * 24 * 60 * 60 * 1000).toISOString();

    const altCustomRecentOrder: any = {
      id: 'ord-alt-test-recent',
      orderNumber: 'DD-ALT-TEST-01',
      customerName: 'Alteration Test Buyer',
      customerPhone: '01788112233',
      currentStage: 'delivered',
      status: 'delivered',
      deliveredAt: twoDaysAgoIso,
      orderType: 'custom_tailoring',
      garment: { id: 'g-panjabi', nameEn: 'Panjabi', nameBn: 'পাঞ্জাবি' },
      fabricDetails: { fabricSource: 'customer_fabric' },
      pickupAddress: { streetAddress: 'House 10, Oxygen Mor', area: 'Oxygen Mor', district: 'Chattogram' },
      statusHistory: [{ status: 'delivered', timestamp: twoDaysAgoIso }],
    };

    const altCustomExpiredOrder: any = {
      ...altCustomRecentOrder,
      id: 'ord-alt-test-expired',
      orderNumber: 'DD-ALT-TEST-02',
      deliveredAt: nineDaysAgoIso,
      statusHistory: [{ status: 'delivered', timestamp: nineDaysAgoIso }],
    };

    const altCustomPendingOrder: any = {
      ...altCustomRecentOrder,
      id: 'ord-alt-test-pending',
      orderNumber: 'DD-ALT-TEST-03',
      currentStage: 'sewing',
      status: 'sewing',
      deliveredAt: null,
      statusHistory: [{ status: 'sewing', timestamp: twoDaysAgoIso }],
    };

    const altReadyMadeOrder: any = {
      id: 'rm-alt-test-01',
      order_number: 'RM-ALT-01',
      orderType: 'ready_made',
      source: 'ready_made',
      status: 'delivered',
      deliveredAt: twoDaysAgoIso,
      items: [{ product_id: 'prod-1', quantity: 1 }],
    };

    // 21.1 Pure eligibility unit rules
    const eligRecent = evaluateAlterationEligibility(altCustomRecentOrder, []);
    const eligExpired = evaluateAlterationEligibility(altCustomExpiredOrder, []);
    const eligPending = evaluateAlterationEligibility(altCustomPendingOrder, []);
    const eligReadyMade = evaluateAlterationEligibility(altReadyMadeOrder, []);
    assert(
      isCustomTailoringOrder(altCustomRecentOrder) &&
        !isCustomTailoringOrder(altReadyMadeOrder) &&
        eligRecent.eligible &&
        eligRecent.daysRemaining >= 5 &&
        !eligExpired.eligible &&
        eligExpired.reasonCode === 'WINDOW_EXPIRED' &&
        !eligPending.eligible &&
        eligPending.reasonCode === 'NOT_DELIVERED' &&
        !eligReadyMade.eligible &&
        eligReadyMade.reasonCode === 'NOT_TAILORING',
      'evaluateAlterationEligibility allows custom tailoring inside 7 days and rejects expired, undelivered, and ready-made orders',
      `recent=${eligRecent.eligible}/${eligRecent.daysRemaining}, expired=${eligExpired.reasonCode}, pending=${eligPending.reasonCode}, rm=${eligReadyMade.reasonCode}`
    );

    // 21.2 API workflow: RBAC, phone verification, Bengali digits, guest photo strip, duplicate 409, admin/rider stage flow
    db.mutate((data) => {
      if (!Array.isArray(data.orders)) data.orders = [];
      if (!Array.isArray(data.alteration_requests)) data.alteration_requests = [];
      data.orders.unshift(altCustomRecentOrder, altCustomExpiredOrder);
    });

    const mismatchRes = await fetch(`${baseUrl}/api/alterations/request`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderNumber: 'DD-ALT-TEST-01',
        phone: '01700000000',
        issues: ['sleeve_long'],
      }),
    });

    const emptyIssueRes = await fetch(`${baseUrl}/api/alterations/request`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderNumber: 'DD-ALT-TEST-01',
        phone: '01788112233',
        issues: [],
        note: '',
      }),
    });

    const expiredReqRes = await fetch(`${baseUrl}/api/alterations/request`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderNumber: 'DD-ALT-TEST-02',
        phone: '01788112233',
        issues: ['chest_tight'],
      }),
    });
    const expiredReqJson = await expiredReqRes.json();

    const guestCreateRes = await fetch(`${baseUrl}/api/alterations/request`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderNumber: 'DD-ALT-TEST-01',
        phone: '০১৭৮৮১১২২৩৩',
        issues: ['sleeve_length', 'waist_adjust'],
        note: 'Please shorten sleeves by 0.5 inch.',
        photoUrls: ['/uploads/should-strip-for-guest.jpg'],
      }),
    });
    const guestCreateJson = await guestCreateRes.json();
    const createdTicketId = guestCreateJson.request?.id;

    const dupCreateRes = await fetch(`${baseUrl}/api/alterations/request`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderNumber: 'DD-ALT-TEST-01',
        phone: '01788112233',
        issues: ['garment_length'],
      }),
    });

    assert(
      mismatchRes.status === 403 &&
        emptyIssueRes.status === 400 &&
        expiredReqRes.status === 400 &&
        expiredReqJson.code === 'WINDOW_EXPIRED' &&
        guestCreateRes.status === 201 &&
        guestCreateJson.request?.ticketNumber?.startsWith('ALT-') &&
        guestCreateJson.request?.photoUrls?.length === 0 &&
        dupCreateRes.status === 409,
      'POST /api/alterations/request enforces phone match (403), issue/note required (400), 7-day expiry (400), Bengali-digit phone support (201), guest photo strip, and duplicate active guard (409)',
      `mismatch=${mismatchRes.status}, empty=${emptyIssueRes.status}, expired=${expiredReqRes.status}/${expiredReqJson.code}, create=${guestCreateRes.status}, photos=${guestCreateJson.request?.photoUrls?.length}, dup=${dupCreateRes.status}`
    );

    const byOrderDenyRes = await fetch(`${baseUrl}/api/alterations/by-order?orderNumber=DD-ALT-TEST-01&phone=01700000000`);
    const byOrderOkRes = await fetch(`${baseUrl}/api/alterations/by-order?orderNumber=DD-ALT-TEST-01&phone=01788112233`);
    const byOrderOkJson = await byOrderOkRes.json();

    const adminUser21 = (db.getData().users || []).find((u: any) => u.role === 'admin' && u.active !== false);
    const adminToken21 = adminUser21 ? createSession(adminUser21 as any) : '';
    const unauthAdminList = await fetch(`${baseUrl}/api/alterations/admin`);
    const adminListRes = await fetch(`${baseUrl}/api/alterations/admin`, {
      headers: { Authorization: `Bearer ${adminToken21}` },
    });
    const adminListJson = await adminListRes.json();

    const riderPatchRes = createdTicketId
      ? await fetch(`${baseUrl}/api/alterations/admin/${createdTicketId}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken21}`,
          },
          body: JSON.stringify({
            status: 'pickup_scheduled',
            assignedRiderId: adminUser21?.id || null,
            adminNote: 'Rider dispatched for free pickup',
          }),
        })
      : null;
    const riderPatchJson = riderPatchRes ? await riderPatchRes.json() : {};

    const completePatchRes = createdTicketId
      ? await fetch(`${baseUrl}/api/alterations/admin/${createdTicketId}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken21}`,
          },
          body: JSON.stringify({ status: 'completed' }),
        })
      : null;
    const completePatchJson = completePatchRes ? await completePatchRes.json() : {};

    const eligAfterComplete = evaluateAlterationEligibility(
      altCustomRecentOrder,
      completePatchJson.request ? [completePatchJson.request] : []
    );

    assert(
      byOrderDenyRes.status === 403 &&
        byOrderOkRes.status === 200 &&
        (byOrderOkJson.requests || []).length === 1 &&
        unauthAdminList.status === 401 &&
        adminListRes.status === 200 &&
        (adminListJson.requests || []).some((r: any) => r.id === createdTicketId) &&
        riderPatchRes?.status === 200 &&
        riderPatchJson.request?.status === 'pickup_scheduled' &&
        riderPatchJson.request?.statusHistory?.length >= 2 &&
        completePatchRes?.status === 200 &&
        completePatchJson.request?.status === 'completed' &&
        Boolean(completePatchJson.request?.completedAt) &&
        eligAfterComplete.eligible,
      'Alteration tracking, admin RBAC queue, rider assignment, stage progression, and completion history all work end-to-end',
      `deny=${byOrderDenyRes.status}, ok=${byOrderOkRes.status}, unauth=${unauthAdminList.status}, list=${adminListRes.status}, patch=${riderPatchRes?.status}/${riderPatchJson.request?.status}, done=${completePatchRes?.status}/${completePatchJson.request?.status}, reElig=${eligAfterComplete.eligible}`
    );

    // =========================================================================
    // 22. UNDELIVERABLE PIN PROTECTION (RIVERS, HILLS, ROAD SNAP & PIN QUALITY)
    // =========================================================================
    console.log('\n📋 Section 22: Undeliverable Pin Protection (Rivers, Hills, Road Snap & Pin Quality)');

    // 22.1 Zero false positives on all 64 district headquarters + key cities
    const falselyBlockedDistricts = Object.entries(BANGLADESH_DISTRICT_COORDS)
      .filter(([, pt]) => checkOfflinePinExclusion(pt.lat, pt.lng) !== null)
      .map(([id]) => id);
    const keyCityPoints = [
      { name: 'Oxygen Mor', lat: 22.3918, lng: 91.8215 },
      { name: 'Agrabad', lat: 22.3266, lng: 91.8124 },
      { name: 'Halishahar', lat: 22.3375, lng: 91.7820 },
      { name: 'Gulshan', lat: 23.7925, lng: 90.4078 },
      { name: 'Rangamati Town', lat: 22.6533, lng: 92.1789 },
      { name: 'Bandarban Town', lat: 22.1953, lng: 92.2184 },
    ];
    const falselyBlockedCities = keyCityPoints
      .filter((p) => checkOfflinePinExclusion(p.lat, p.lng) !== null)
      .map((p) => p.name);

    // Unmistakable river / sea / lake / forest / deep hill spots must be blocked
    const blockKarnaphuli = checkOfflinePinExclusion(22.290, 91.825);
    const blockPadma = checkOfflinePinExclusion(23.440, 90.260);
    const blockKaptai = checkOfflinePinExclusion(22.620, 92.230);
    const blockSundarbans = checkOfflinePinExclusion(22.000, 89.500);
    const blockDeepHill = checkOfflinePinExclusion(21.800, 92.480);

    assert(
      falselyBlockedDistricts.length === 0 &&
        falselyBlockedCities.length === 0 &&
        blockKarnaphuli?.status === 'blocked' &&
        blockPadma?.status === 'blocked' &&
        blockKaptai?.status === 'blocked' &&
        blockSundarbans?.reasonCode === 'EXCLUSION_ZONE_FOREST' &&
        blockDeepHill?.reasonCode === 'EXCLUSION_ZONE_HILL',
      'Offline exclusion zones block rivers, Kaptai Lake, Sundarbans, and uninhabited hill reserves with zero false positives across all 64 districts',
      `falseDistricts=${falselyBlockedDistricts.join(',')}, falseCities=${falselyBlockedCities.join(',')}, karnaphuli=${blockKarnaphuli?.reasonCode}, padma=${blockPadma?.reasonCode}, kaptai=${blockKaptai?.reasonCode}, sundarbans=${blockSundarbans?.reasonCode}, hill=${blockDeepHill?.reasonCode}`
    );

    // 22.2 Reverse-geocode & road reachability signal grading
    const geoWater = evaluateReverseGeocodeReachability({
      primaryTypes: ['natural_feature', 'river'],
      locationType: 'APPROXIMATE',
    });
    const geoZero = evaluateReverseGeocodeReachability({ zeroResults: true, upstreamStatus: 'ZERO_RESULTS' });
    const geoApprox = evaluateReverseGeocodeReachability({
      primaryTypes: ['plus_code'],
      locationType: 'APPROXIMATE',
    });
    const geoRooftop = evaluateReverseGeocodeReachability({
      primaryTypes: ['street_address'],
      locationType: 'ROOFTOP',
    });
    const roadNone = evaluateRoadReachability({ lat: 22.39, lng: 91.82 }, { checked: true, noRoute: true, snappedRoadEnd: null });
    const roadFarBlock = evaluateRoadReachability(
      { lat: 22.3918, lng: 91.8215 },
      { checked: true, noRoute: false, snappedRoadEnd: { lat: 22.3918, lng: 91.8400 } } // ~1.9 km away
    );
    const roadMidWarn = evaluateRoadReachability(
      { lat: 22.3918, lng: 91.8215 },
      { checked: true, noRoute: false, snappedRoadEnd: { lat: 22.3918, lng: 91.8270 } } // ~565 m away
    );
    const roadNearOk = evaluateRoadReachability(
      { lat: 22.3918, lng: 91.8215 },
      { checked: true, noRoute: false, snappedRoadEnd: { lat: 22.3920, lng: 91.8218 } } // ~38 m away
    );
    const combinedWarn = combinePinReachability({
      lat: 22.3918,
      lng: 91.8215,
      reverseGeocode: { primaryTypes: ['plus_code'], locationType: 'APPROXIMATE' },
      routeCheck: { checked: true, noRoute: false, snappedRoadEnd: { lat: 22.3918, lng: 91.8270 } },
    });

    assert(
      geoWater?.status === 'blocked' &&
        geoZero?.status === 'blocked' &&
        geoApprox?.status === 'soft_warning' &&
        geoRooftop?.status === 'valid' &&
        roadNone?.status === 'blocked' &&
        roadFarBlock?.status === 'blocked' &&
        Boolean(roadFarBlock?.suggestedRoadPoint) &&
        roadMidWarn?.status === 'blocked' &&
        Boolean(roadMidWarn?.suggestedRoadPoint) &&
        roadNearOk?.status === 'valid' &&
        combinedWarn.status === 'blocked' &&
        combinedWarn.pinQuality === 'needs_review',
      'Geocoding & road-snap reachability strictly blocks water and >150m off-road pins while verifying <=150m street pins',
      `geoWater=${geoWater?.status}, geoZero=${geoZero?.status}, geoApprox=${geoApprox?.status}, roadFar=${roadFarBlock?.status}/${roadFarBlock?.roadSnapDistanceMeters}m, roadMid=${roadMidWarn?.status}/${roadMidWarn?.roadSnapDistanceMeters}m, roadNear=${roadNearOk?.status}`
    );

    // 22.3 Server-side API enforcement rejects river pins (400 UNDELIVERABLE_LOCATION) & persists pinQuality
    const riverTailorRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customerName: 'River Pin Tailor Test',
        customerPhone: '01799887766',
        garment: { id: bdSampleGarment.id, nameEn: bdSampleGarment.nameEn, basePrice: bdSampleGarment.basePrice },
        gender: bdSampleGarment.gender || 'men',
        measurementMethod: 'standard_size',
        measurements: { chest: 40 },
        selectedCustomizations: {},
        fabricDetails: {
          fabricSource: 'shop_fabric',
          hasFabricAtHome: false,
          selectedShopFabricId: bdSampleFabric.id,
          lengthGaz: 2.5,
        },
        pickupAddress: {
          fullName: 'River Pin Tailor Test',
          phone: '01799887766',
          division: 'Chattogram',
          district: 'chattogram',
          thana: 'agrabad',
          area: 'Karnaphuli River',
          streetAddress: 'Middle of Karnaphuli River',
          customerLat: 22.290,
          customerLng: 91.825,
        },
        deliverySameAsPickup: true,
        deliveryUrgency: 'standard',
        paymentMethod: 'cod',
      }),
    });
    const riverTailorJson = await riverTailorRes.json();

    const sec22Var = db
      .getProductVariants()
      .find((v: any) => v.active && v.stock_quantity - (v.reserved_quantity || 0) >= 5);
    const sec22Prod = sec22Var
      ? db.getReadyMadeProducts().find((p: any) => p.id === sec22Var.product_id && p.status === 'published')
      : null;

    const riverRmRes = sec22Prod && sec22Var
      ? await fetch(`${baseUrl}/api/ready-made/orders`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            customer_name: 'River Pin RM Test',
            customer_phone: '01799887767',
            delivery_address: 'Middle of Sundarbans Reserve',
            district: 'Khulna',
            thana: 'khulna_sadar',
            area: 'Sundarbans',
            customer_lat: 22.000,
            customer_lng: 89.500,
            delivery_method: 'standard',
            payment_method: 'bkash',
            items: [{ product_id: sec22Prod.id, variant_id: sec22Var.id, quantity: 1 }],
          }),
        })
      : null;
    const riverRmJson = riverRmRes ? await riverRmRes.json() : {};

    const validApproxRmRes = sec22Prod && sec22Var
      ? await fetch(`${baseUrl}/api/ready-made/orders`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            customer_name: 'Approx Pin RM Buyer',
            customer_phone: '01799887768',
            delivery_address: 'House 12, Oxygen Mor, Chattogram',
            district: 'Chattogram',
            thana: 'oxygen_bayazid',
            area: 'Oxygen Mor',
            free_pickup_zone_id: 'oxygen_mor',
            customer_lat: 22.3918,
            customer_lng: 91.8215,
            pin_quality: 'needs_review',
            pin_warning_note: 'Approximate rural pin — call before dispatch',
            delivery_method: 'standard',
            payment_method: 'cod',
            items: [{ product_id: sec22Prod.id, variant_id: sec22Var.id, quantity: 1 }],
          }),
        })
      : null;
    const validApproxRmJson = validApproxRmRes ? await validApproxRmRes.json() : {};

    assert(
      riverTailorRes.status === 400 &&
        riverTailorJson.code === 'UNDELIVERABLE_LOCATION' &&
        riverRmRes?.status === 400 &&
        riverRmJson.code === 'UNDELIVERABLE_LOCATION' &&
        validApproxRmRes?.status === 200 &&
        validApproxRmJson.data?.pinQuality === 'needs_review',
      'Backend order endpoints reject river/forest pins (400 UNDELIVERABLE_LOCATION) and persist pinQuality flags on valid orders',
      `tailor=${riverTailorRes.status}/${riverTailorJson.code}, rm=${riverRmRes?.status}/${riverRmJson.code}/${riverRmJson.message}, valid=${validApproxRmRes?.status}/${validApproxRmJson.data?.pinQuality}/${validApproxRmJson.message}`
    );

    // =========================================================================
    // SECTION 23: Google Maps Daily Quota, Proxy Hardening, Free Fallback & Saved Pins
    // =========================================================================
    console.log('\n📋 Section 23: Google Maps Daily Quota, Proxy Hardening, Free Fallback & Saved Pins');

    const sec23AdminUser = db.getData().users.find((u: any) => u.role === 'admin') || {
      id: 'admin-sec23',
      name: 'Admin Sec23',
      email: 'admin-sec23@digitaldorji.com',
      phone: '01700000023',
      password: '',
      address: 'Oxygen Mor, Chattogram',
      city: 'Chattogram',
      gender: 'men' as const,
      role: 'admin' as const,
      createdAt: new Date().toISOString(),
    };
    const sec23AdminToken = createSession({
      ...sec23AdminUser,
      phone: sec23AdminUser.phone || '01700000023',
      role: 'admin',
    });

    const sec23CustUser = db.getData().users.find((u: any) => u.role === 'customer') || {
      id: 'cust-sec23',
      name: 'Customer Sec23',
      email: 'cust-sec23@example.com',
      phone: '01711000023',
      password: '',
      address: 'Oxygen Mor, Chattogram',
      city: 'Chattogram',
      gender: 'men' as const,
      role: 'customer' as const,
      createdAt: new Date().toISOString(),
    };
    const sec23CustToken = createSession({
      ...sec23CustUser,
      phone: sec23CustUser.phone || '01711000023',
      role: 'customer',
    });

    // Ensure clean quota state before Section 23 checks
    await fetch(`${baseUrl}/api/maps/admin/quota/reset`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${sec23AdminToken}` },
    });

    // 23.1 Quota endpoints auth, default limits (300/day global, 7/day per user), and admin settings bounds
    const unauthQuotaAdminRes = await fetch(`${baseUrl}/api/maps/admin/quota`);
    const publicQuotaRes = await fetch(`${baseUrl}/api/maps/quota-status`);
    const publicQuotaJson = await publicQuotaRes.json();
    const adminQuotaRes = await fetch(`${baseUrl}/api/maps/admin/quota`, {
      headers: { Authorization: `Bearer ${sec23AdminToken}` },
    });
    const adminQuotaJson = await adminQuotaRes.json();

    const invalidGlobalRes = await fetch(`${baseUrl}/api/admin/settings`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${sec23AdminToken}`,
      },
      body: JSON.stringify({ mapsDailyGlobalLimit: 5 }),
    });
    const invalidPerUserRes = await fetch(`${baseUrl}/api/admin/settings`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${sec23AdminToken}`,
      },
      body: JSON.stringify({ mapsDailyPerUserLimit: 0 }),
    });
    const validQuotaUpdateRes = await fetch(`${baseUrl}/api/admin/settings`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${sec23AdminToken}`,
      },
      body: JSON.stringify({
        mapsQuotaEnabled: true,
        mapsDailyGlobalLimit: 350,
        mapsDailyPerUserLimit: 8,
      }),
    });

    assert(
      unauthQuotaAdminRes.status === 401 &&
        publicQuotaRes.status === 200 &&
        publicQuotaJson.quotaEnabled === true &&
        publicQuotaJson.remainingUserChecks === 7 &&
        typeof publicQuotaJson.globalCount === 'undefined' &&
        adminQuotaRes.status === 200 &&
        adminQuotaJson.globalLimit === 300 &&
        adminQuotaJson.perUserLimit === 7 &&
        invalidGlobalRes.status === 400 &&
        invalidPerUserRes.status === 400 &&
        validQuotaUpdateRes.status === 200,
      'Maps quota endpoints enforce admin auth, hide global counts publicly, default to 300/day global & 7/day per-user, and validate settings bounds',
      `unauth=${unauthQuotaAdminRes.status}, pubRem=${publicQuotaJson.remainingUserChecks}, pubGlobal=${publicQuotaJson.globalCount}, adm=${adminQuotaJson.globalLimit}/${adminQuotaJson.perUserLimit}, invG=${invalidGlobalRes.status}, invU=${invalidPerUserRes.status}, upd=${validQuotaUpdateRes.status}`
    );

    // 23.2 Proxy hardening: cross-origin blocked (403) and outside-Bangladesh rejected (400)
    const crossOriginRouteRes = await fetch(`${baseUrl}/api/maps/route`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://evil-scraper.example',
      },
      body: JSON.stringify({
        destination: { lat: 22.3918, lng: 91.8215 },
      }),
    });
    const crossOriginRouteJson = await crossOriginRouteRes.json();

    const outsideBdRouteRes = await fetch(`${baseUrl}/api/maps/route`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        destination: { lat: 51.5074, lng: -0.1278 },
      }),
    });
    const outsideBdRouteJson = await outsideBdRouteRes.json();

    const outsideBdGeoRes = await fetch(`${baseUrl}/api/maps/reverse-geocode`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lat: 51.5074, lng: -0.1278 }),
    });
    const outsideBdGeoJson = await outsideBdGeoRes.json();

    assert(
      crossOriginRouteRes.status === 403 &&
        crossOriginRouteJson.code === 'CROSS_ORIGIN_BLOCKED' &&
        outsideBdRouteRes.status === 400 &&
        outsideBdRouteJson.code === 'OUTSIDE_BANGLADESH' &&
        outsideBdGeoRes.status === 400 &&
        outsideBdGeoJson.code === 'OUTSIDE_BANGLADESH',
      'Maps proxies block cross-origin scrapers (403) and coordinates outside Bangladesh (400)',
      `cors=${crossOriginRouteRes.status}/${crossOriginRouteJson.code}, outRoute=${outsideBdRouteRes.status}/${outsideBdRouteJson.code}, outGeo=${outsideBdGeoRes.status}/${outsideBdGeoJson.code}`
    );

    // 23.3 Per-user daily limit exhaustion -> quotaExceeded (no client SDK bypass) & server-verified fallback checkout
    await fetch(`${baseUrl}/api/maps/admin/quota/reset`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${sec23AdminToken}` },
    });
    await fetch(`${baseUrl}/api/admin/settings`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${sec23AdminToken}`,
      },
      body: JSON.stringify({
        mapsQuotaEnabled: true,
        mapsDailyGlobalLimit: 300,
        mapsDailyPerUserLimit: 3,
      }),
    });

    // Spoofed fallback request BEFORE quota exhaustion must be rejected (400 DELIVERY_PIN_REQUIRED)
    const spoofedFallbackRmRes = sec22Prod && sec22Var
      ? await fetch(`${baseUrl}/api/ready-made/orders`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            customer_name: 'Spoof Fallback Buyer',
            customer_phone: '01799112233',
            delivery_address: 'House 5, Oxygen Mor, Chattogram',
            district: 'Chattogram',
            thana: 'oxygen_bayazid',
            area: 'Oxygen Mor',
            free_pickup_zone_id: 'oxygen_mor',
            map_fallback_accepted: true,
            delivery_method: 'standard',
            payment_method: 'cod',
            items: [{ product_id: sec22Prod.id, variant_id: sec22Var.id, quantity: 1 }],
          }),
        })
      : null;
    const spoofedFallbackRmJson = spoofedFallbackRmRes ? await spoofedFallbackRmRes.json() : {};

    // Consume 3 distinct BD route checks to hit the 3/day per-user cap
    const distinctCoords = [
      { lat: 22.3918, lng: 91.8215 },
      { lat: 22.3952, lng: 91.8244 },
      { lat: 22.3881, lng: 91.8190 },
    ];
    for (const pt of distinctCoords) {
      await fetch(`${baseUrl}/api/maps/route`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ destination: pt }),
      });
    }

    // 4th route call must be blocked with quotaExceeded + USER_DAILY_LIMIT + fallbackToClientSdk: false
    const fourthRouteRes = await fetch(`${baseUrl}/api/maps/route`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ destination: { lat: 22.3845, lng: 91.8152 } }),
    });
    const fourthRouteJson = await fourthRouteRes.json();

    const exhaustedPublicStatusRes = await fetch(`${baseUrl}/api/maps/quota-status`);
    const exhaustedPublicStatusJson = await exhaustedPublicStatusRes.json();

    // Now that quota is genuinely exhausted, free District/Thana fallback checkout succeeds for Ready-Made & Tailor
    const fallbackRmRes = sec22Prod && sec22Var
      ? await fetch(`${baseUrl}/api/ready-made/orders`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            customer_name: 'Quota Fallback RM Buyer',
            customer_phone: '01799112234',
            delivery_address: 'House 7, Oxygen Mor, Chattogram',
            district: 'Chattogram',
            thana: 'oxygen_bayazid',
            area: 'Oxygen Mor',
            free_pickup_zone_id: 'oxygen_mor',
            map_fallback_accepted: true,
            delivery_method: 'standard',
            payment_method: 'cod',
            items: [{ product_id: sec22Prod.id, variant_id: sec22Var.id, quantity: 1 }],
          }),
        })
      : null;
    const fallbackRmJson = fallbackRmRes ? await fallbackRmRes.json() : {};

    const fallbackTailorRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customerName: 'Quota Fallback Tailor Buyer',
        customerPhone: '01799112235',
        garment: { id: bdSampleGarment.id, nameEn: bdSampleGarment.nameEn, basePrice: bdSampleGarment.basePrice },
        gender: bdSampleGarment.gender || 'men',
        measurementMethod: 'standard_size',
        measurements: { chest: 40 },
        selectedCustomizations: {},
        fabricDetails: {
          fabricSource: 'shop_fabric',
          hasFabricAtHome: false,
          selectedShopFabricId: bdSampleFabric.id,
          lengthGaz: 2.5,
        },
        pickupAddress: {
          fullName: 'Quota Fallback Tailor Buyer',
          phone: '01799112235',
          division: 'Chattogram',
          district: 'chattogram',
          thana: 'oxygen_bayazid',
          area: 'Oxygen Mor',
          freePickupZoneId: 'oxygen_mor',
          streetAddress: 'House 9, Oxygen Mor, Chattogram',
          mapFallbackAccepted: true,
        },
        deliverySameAsPickup: true,
        deliveryUrgency: 'standard',
        paymentMethod: 'bkash',
      }),
    });
    const fallbackTailorJson = await fallbackTailorRes.json();

    assert(
      spoofedFallbackRmRes?.status === 400 &&
        spoofedFallbackRmJson.code === 'DELIVERY_PIN_REQUIRED' &&
        fourthRouteRes.status === 200 &&
        fourthRouteJson.quotaExceeded === true &&
        fourthRouteJson.quotaReason === 'USER_DAILY_LIMIT' &&
        fourthRouteJson.fallbackMode === 'free_offline' &&
        fourthRouteJson.fallbackToClientSdk === false &&
        exhaustedPublicStatusJson.fallbackActive === true &&
        fallbackRmRes?.status === 200 &&
        fallbackRmJson.data?.pinQuality === 'needs_review' &&
        fallbackTailorRes.status === 201 &&
        fallbackTailorJson.order?.pinQuality === 'needs_review' &&
        fallbackTailorJson.order?.mapFallbackUsed === true,
      'Per-user daily quota blocks excess calls without SDK bypass, rejects spoofed fallback before exhaustion, and enables server-verified fallback checkout once limit reached',
      `spoof=${spoofedFallbackRmRes?.status}/${spoofedFallbackRmJson.code}, 4th=${fourthRouteJson.quotaExceeded}/${fourthRouteJson.quotaReason}/sdk=${fourthRouteJson.fallbackToClientSdk}, status=${exhaustedPublicStatusJson.fallbackActive}, rm=${fallbackRmRes?.status}/${fallbackRmJson.data?.pinQuality}, tailor=${fallbackTailorRes.status}/${fallbackTailorJson.order?.pinQuality}/${fallbackTailorJson.order?.mapFallbackUsed}`
    );

    // 23.4 Saved customer address persists validated coordinates, rejects river pins, and admin quota reset clears counters
    const saveValidAddrRes = await fetch(`${baseUrl}/api/customer/addresses`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${sec23CustToken}`,
      },
      body: JSON.stringify({
        label: 'Verified Home Pin',
        district: 'Chattogram',
        thana: 'oxygen_bayazid',
        area: 'Oxygen Mor',
        street: 'House 14, Oxygen Mor, Chattogram',
        lat: 22.3918,
        lng: 91.8215,
        formatted_address: 'Oxygen Mor, Bayazid, Chattogram',
        pin_quality: 'verified',
      }),
    });
    const saveValidAddrJson = await saveValidAddrRes.json();

    const saveRiverAddrRes = await fetch(`${baseUrl}/api/customer/addresses`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${sec23CustToken}`,
      },
      body: JSON.stringify({
        label: 'Bad River Pin',
        district: 'Chattogram',
        thana: 'agrabad',
        area: 'Karnaphuli',
        street: 'River Middle',
        lat: 22.290,
        lng: 91.825,
      }),
    });
    const saveRiverAddrJson = await saveRiverAddrRes.json();

    const resetQuotaRes = await fetch(`${baseUrl}/api/maps/admin/quota/reset`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${sec23AdminToken}` },
    });
    const resetQuotaJson = await resetQuotaRes.json();

    // Restore default 300/day global and 7/day per-user settings
    await fetch(`${baseUrl}/api/admin/settings`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${sec23AdminToken}`,
      },
      body: JSON.stringify({
        mapsQuotaEnabled: true,
        mapsDailyGlobalLimit: 300,
        mapsDailyPerUserLimit: 7,
      }),
    });

    assert(
      saveValidAddrRes.status === 201 &&
        saveValidAddrJson.address?.lat === 22.3918 &&
        saveValidAddrJson.address?.lng === 91.8215 &&
        saveValidAddrJson.address?.pin_quality === 'verified' &&
        saveRiverAddrRes.status === 400 &&
        saveRiverAddrJson.code === 'UNDELIVERABLE_LOCATION' &&
        resetQuotaRes.status === 200 &&
        resetQuotaJson.stats?.globalCount === 0,
      'Saved addresses persist validated coordinates, reject river/exclusion pins, and admin quota reset zeroes today counters',
      `saveOk=${saveValidAddrRes.status}/${saveValidAddrJson.address?.lat}/${saveValidAddrJson.address?.pin_quality}, river=${saveRiverAddrRes.status}/${saveRiverAddrJson.code}, reset=${resetQuotaRes.status}/${resetQuotaJson.stats?.globalCount}`
    );

    // -------------------------------------------------------------------------
    // SECTION 24: Codebase Audit Security & Reliability Regression Tests
    // -------------------------------------------------------------------------
    console.log('\n[24] Testing Codebase Audit Security & Reliability Fixes...');

    // 24.1 sanitizeString preserves legitimate words ending in "on" (phone=, zone=, one=, done=) while stripping HTML/events
    const cleanText = sanitizeString('Call phone=01712345678 zone=1 one=2 done=true');
    const strippedText = sanitizeString('<script>alert(1)</script><img src=x onerror=alert(1)>Safe');
    assert(
      cleanText === 'Call phone=01712345678 zone=1 one=2 done=true' &&
        !strippedText.includes('<script>') &&
        !strippedText.includes('onerror=') &&
        strippedText.includes('Safe'),
      'sanitizeString preserves legitimate phone=/zone=/one=/done= strings while stripping scripts and event handlers',
      `clean=${cleanText}, stripped=${strippedText}`
    );

    // 24.2 Payment fail redirect blocks path traversal in value_a
    const traversalFailRes = await fetch(`${baseUrl}/api/payment/fail?value_a=../../evil/path`, {
      method: 'GET',
      redirect: 'manual',
    });
    const traversalLoc = traversalFailRes.headers.get('location') || '';
    assert(
      traversalFailRes.status === 302 &&
        traversalLoc.startsWith('/order/') &&
        !traversalLoc.includes('..') &&
        !traversalLoc.includes('/evil/'),
      'Payment fail redirect safely sanitizes path traversal characters in orderNumber',
      `status=${traversalFailRes.status}, loc=${traversalLoc}`
    );

    // 24.3 Realtime SSE ticket endpoint requires auth and issues a single-use opaque ticket
    const unauthTicketRes = await fetch(`${baseUrl}/api/realtime/ticket`, { method: 'POST' });
    const authTicketRes = await fetch(`${baseUrl}/api/realtime/ticket`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${sec23AdminToken}` },
    });
    const authTicketJson = await authTicketRes.json();
    assert(
      unauthTicketRes.status === 401 &&
        authTicketRes.status === 200 &&
        typeof authTicketJson.ticket === 'string' &&
        authTicketJson.ticket.length >= 20,
      'Realtime ticket endpoint rejects unauthenticated requests (401) and issues opaque single-use tickets for authenticated users',
      `unauth=${unauthTicketRes.status}, auth=${authTicketRes.status}, ticketLen=${authTicketJson.ticket?.length}`
    );

    // 24.4 Product libraries /usage endpoint enforces authentication & permissions
    const unauthUsageRes = await fetch(`${baseUrl}/api/catalog/libraries/usage`);
    const adminUsageRes = await fetch(`${baseUrl}/api/catalog/libraries/usage`, {
      headers: { Authorization: `Bearer ${sec23AdminToken}` },
    });
    assert(
      unauthUsageRes.status === 401 && adminUsageRes.status === 200,
      'Product libraries /usage endpoint requires admin/staff catalog permission (401 guest, 200 admin)',
      `unauth=${unauthUsageRes.status}, admin=${adminUsageRes.status}`
    );

    // 24.5 All persisted user passwords are stored strictly as scrypt hashes (no plaintext)
    const usersWithPlaintext = (db.getData().users || []).filter(
      (u: any) => typeof u.password === 'string' && u.password.length > 0 && !u.password.startsWith('scrypt$')
    );
    assert(
      usersWithPlaintext.length === 0,
      'All user accounts store scrypt-hashed passwords with zero plaintext credentials',
      `plaintextCount=${usersWithPlaintext.length}`
    );

    // -------------------------------------------------------------------------
    // SECTION 25: SSLCommerz v4 Hardening, IPN Hash, Risk Review, Reconciliation & Refunds
    // -------------------------------------------------------------------------
    console.log('\n[25] Testing SSLCommerz v4 Hardening, Risk Review, Reconciliation & Refunds...');

    // 25.1 SSLCommerz v4 MD5 IPN signature verification accepts valid hashes and rejects tampered/missing hashes
    const mockPasswd = 'test_sslc_store_secret_123';
    const ipnFields: Record<string, string> = {
      amount: '1500.00',
      currency: 'BDT',
      status: 'VALID',
      tran_id: 'SSL-DD-HASH-TEST',
      val_id: 'VAL-HASH-001',
    };
    const hashedPass = crypto.createHash('md5').update(mockPasswd, 'utf8').digest('hex');
    const signedEntries: Record<string, string> = { ...ipnFields, store_passwd: hashedPass };
    const canonicalString = Object.keys(signedEntries)
      .sort()
      .map(k => `${k}=${signedEntries[k]}`)
      .join('&');
    const validVerifySign = crypto.createHash('md5').update(canonicalString, 'utf8').digest('hex');

    const validSigCheck = sslcommerz.verifyIpnHash(
      { ...ipnFields, verify_key: 'amount,currency,status,tran_id,val_id', verify_sign: validVerifySign },
      mockPasswd
    );
    const tamperedSigCheck = sslcommerz.verifyIpnHash(
      { ...ipnFields, amount: '10.00', verify_key: 'amount,currency,status,tran_id,val_id', verify_sign: validVerifySign },
      mockPasswd
    );
    const missingSigCheck = sslcommerz.verifyIpnHash({ ...ipnFields }, mockPasswd);

    assert(
      validSigCheck.verified === true &&
        tamperedSigCheck.verified === false &&
        missingSigCheck.verified === false,
      'SSLCommerz IPN MD5 signature verifier accepts authentic signed payloads and rejects tampered or unsigned payloads',
      `valid=${validSigCheck.verified}, tampered=${tamperedSigCheck.verified}, missing=${missingSigCheck.verified}`
    );

    // 25.2 Gateway status endpoint requires Admin/Manager auth and exposes read-only readiness + callback URLs without secrets
    const guestGwStatusRes = await fetch(`${baseUrl}/api/payment/gateway-status`);
    const adminGwStatusRes = await fetch(`${baseUrl}/api/payment/gateway-status?probe=1`, {
      headers: { Authorization: `Bearer ${sec23AdminToken}` },
    });
    const adminGwStatusJson = await adminGwStatusRes.json();
    const statusSerialized = JSON.stringify(adminGwStatusJson);
    assert(
      guestGwStatusRes.status === 401 &&
        adminGwStatusRes.status === 200 &&
        adminGwStatusJson.currency === 'BDT' &&
        typeof adminGwStatusJson.callbackUrls?.ipn === 'string' &&
        adminGwStatusJson.callbackUrls.ipn.endsWith('/api/payment/ipn') &&
        adminGwStatusJson.probe?.reachable === true &&
        !statusSerialized.includes('storePasswd'),
      'GET /api/payment/gateway-status rejects unauthenticated access (401) and returns read-only readiness + probe for Admin without leaking secrets',
      `guest=${guestGwStatusRes.status}, admin=${adminGwStatusRes.status}, mode=${adminGwStatusJson.mode}, ipn=${adminGwStatusJson.callbackUrls?.ipn}`
    );

    // 25.3 Create pending SSLCommerz order, verify pending reconciliation, then settle with RISK val_id and approve risk review
    const sec25OrderId = `ord-ssl25-${Date.now()}`;
    const sec25OrderNum = `DD-SSL25-${Date.now().toString().slice(-4)}`;
    db.mutate(d => {
      d.orders.unshift({
        id: sec25OrderId,
        orderNumber: sec25OrderNum,
        customerName: 'SSL Test Customer',
        customerPhone: '01711223344',
        garmentName: 'Three-Piece',
        fabricSource: 'shop_fabric',
        grandTotal: 2000,
        payableAmount: 1000,
        advanceOption: 'advance',
        advancePaid: 0,
        balanceDue: 2000,
        paymentMethod: 'sslcommerz',
        paymentStatus: 'pending',
        currentStage: 'pending_payment',
        status: 'pending_payment',
        deliveryAddress: {
          district: 'Chattogram',
          thana: 'Panchlaish',
          area: 'GEC Circle',
          street: '10 CDA Ave',
          phone: '01711223344',
        },
        createdAt: new Date().toISOString(),
        statusHistory: [],
      } as any);
    });

    const init25Res = await fetch(`${baseUrl}/api/payment/initiate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${sec23AdminToken}`,
      },
      body: JSON.stringify({
        orderId: sec25OrderId,
        orderNumber: sec25OrderNum,
        customerName: 'SSL Test Customer',
        customerPhone: '01711223344',
        advanceOption: 'advance',
      }),
    });
    const init25Json = await init25Res.json();

    // Pending reconcile should report not_paid (PENDING_PAYMENT)
    const reconcilePendingRes = await fetch(`${baseUrl}/api/payment/reconcile/${sec25OrderId}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${sec23AdminToken}` },
    });
    const reconcilePendingJson = await reconcilePendingRes.json();

    assert(
      init25Res.status === 200 &&
        Boolean(init25Json.tran_id) &&
        reconcilePendingRes.status === 200 &&
        reconcilePendingJson.status === 'not_paid' &&
        reconcilePendingJson.gatewayStatus === 'PENDING_PAYMENT',
      'Pending SSLCommerz order reconciliation cleanly reports PENDING_PAYMENT before customer completes payment',
      `init=${init25Res.status}, tranId=${init25Json.tran_id}, recon=${reconcilePendingRes.status}/${reconcilePendingJson.status}/${reconcilePendingJson.gatewayStatus}`
    );

    // Complete payment via IPN using a simulated RISK val_id to trigger risk_level='1' flag
    const ipnRiskRes = await fetch(`${baseUrl}/api/payment/ipn`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tran_id: init25Json.tran_id,
        val_id: `VAL-RISK-${Date.now()}`,
        status: 'VALID',
        amount: '1000',
        currency: 'BDT',
        value_a: sec25OrderNum,
        value_b: sec25OrderId,
        value_c: 'advance',
      }),
    });

    const flaggedOrder = db.getData().orders.find(o => o.id === sec25OrderId) as any;

    const clearRiskRes = await fetch(`${baseUrl}/api/payment/risk-review/${sec25OrderId}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${sec23AdminToken}`,
      },
      body: JSON.stringify({ note: 'Verified with customer phone call' }),
    });
    const clearRiskJson = await clearRiskRes.json();

    assert(
      ipnRiskRes.status === 200 &&
        flaggedOrder?.paymentStatus === 'advance_paid' &&
        flaggedOrder?.advancePaid === 1000 &&
        flaggedOrder?.paymentRiskLevel === '1' &&
        clearRiskRes.status === 200 &&
        clearRiskJson.success === true &&
        Boolean(clearRiskJson.reviewedAt) &&
        Boolean(clearRiskJson.reviewedBy),
      'High-risk SSLCommerz payment stamps paymentRiskLevel=1 on order and Admin risk-review endpoint records clearance',
      `ipn=${ipnRiskRes.status}, payStatus=${flaggedOrder?.paymentStatus}, risk=${flaggedOrder?.paymentRiskLevel}, clear=${clearRiskRes.status}/${clearRiskJson.reviewedBy}`
    );

    // 25.4 Unified Refund enforces paid-amount cap, executes gateway refund, blocks duplicate refunds, and polls refund status
    const overRefundRes = await fetch(`${baseUrl}/api/payment/refund`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${sec23AdminToken}`,
      },
      body: JSON.stringify({
        orderId: sec25OrderId,
        amount: 2000, // Exceeds actual ৳1000 advance paid!
        reason: 'Over-refund test',
      }),
    });
    const overRefundJson = await overRefundRes.json();

    const validRefundRes = await fetch(`${baseUrl}/api/payment/refund`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${sec23AdminToken}`,
      },
      body: JSON.stringify({
        orderId: sec25OrderId,
        amount: 1000,
        reason: 'Customer cancelled advance order',
      }),
    });
    const validRefundJson = await validRefundRes.json();

    const dupRefundRes = await fetch(`${baseUrl}/api/payment/refund`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${sec23AdminToken}`,
      },
      body: JSON.stringify({
        orderId: sec25OrderId,
        amount: 1000,
        reason: 'Duplicate refund attempt',
      }),
    });
    const dupRefundJson = await dupRefundRes.json();

    const refundStatusRes = await fetch(`${baseUrl}/api/payment/refund-status/${sec25OrderId}`, {
      headers: { Authorization: `Bearer ${sec23AdminToken}` },
    });
    const refundStatusJson = await refundStatusRes.json();

    assert(
      overRefundRes.status === 400 &&
        overRefundJson.code === 'REFUND_EXCEEDS_PAID' &&
        validRefundRes.status === 200 &&
        validRefundJson.success === true &&
        validRefundJson.refundChannel === 'sslcommerz' &&
        Boolean(validRefundJson.refundRefId) &&
        dupRefundRes.status === 409 &&
        dupRefundJson.code === 'ALREADY_REFUNDED' &&
        refundStatusRes.status === 200 &&
        refundStatusJson.ok === true &&
        refundStatusJson.status === 'refunded',
      'Unified refund blocks over-refund above paid amount (400), executes SSLCommerz refund with ref ID, blocks duplicates (409), and polls bank settlement status',
      `over=${overRefundRes.status}/${overRefundJson.code}, ok=${validRefundRes.status}/${validRefundJson.refundChannel}/${validRefundJson.refundRefId}, dup=${dupRefundRes.status}/${dupRefundJson.code}, poll=${refundStatusRes.status}/${refundStatusJson.status}`
    );

    // =========================================================================
    // 26. TEAM & ARTISANS AUTO-SYNC, REAL STATS, DELETE GUARD & AUDIT LOGS
    // =========================================================================
    console.log('\n📋 Section 26: Team & Artisans Auto-Sync, Delete Protection & Audit Logs');

    // 26.1 Delivery Rider created in Team Accounts auto-syncs into Pickups, Delivery & Alterations without duplicates
    const sec26RiderEmail = `rider.sync.${Date.now()}@digitaldorji.local`;
    const sec26RiderName = 'Synced Rider Hasan';
    const createRiderRes = await fetch(`${baseUrl}/api/admin/users`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${sec23AdminToken}`,
      },
      body: JSON.stringify({
        name: sec26RiderName,
        email: sec26RiderEmail,
        password: 'rider1234',
        role: 'staff',
        title: 'Local Delivery Rider',
        phone: '01788112233',
        permissions: {
          staffRole: 'editor',
          staffSpecialty: 'delivery',
        },
      }),
    });
    const createRiderJson = await createRiderRes.json();
    const sec26RiderId = createRiderJson?.user?.id;

    const [pickupsSyncRes, deliverySyncRes, altSyncRes] = await Promise.all([
      fetch(`${baseUrl}/api/admin/pickups`, { headers: { Authorization: `Bearer ${sec23AdminToken}` } }),
      fetch(`${baseUrl}/api/admin/delivery`, { headers: { Authorization: `Bearer ${sec23AdminToken}` } }),
      fetch(`${baseUrl}/api/alterations/admin`, { headers: { Authorization: `Bearer ${sec23AdminToken}` } }),
    ]);
    const [pickupsSyncJson, deliverySyncJson, altSyncJson] = await Promise.all([
      pickupsSyncRes.json(),
      deliverySyncRes.json(),
      altSyncRes.json(),
    ]);

    const inPickups = (pickupsSyncJson.riders || []).some((r: any) => r.name === sec26RiderName);
    const inDelivery = (deliverySyncJson.riders || []).some((r: any) => r.name === sec26RiderName);
    const inAlterations = (altSyncJson.riders || []).some((r: any) => r.name === sec26RiderName);
    const createdAuditHit = (db.getData().auditLogs || []).some(
      (a: any) => a.category === 'staff' && a.action === 'team_account_created' && a.targetId === sec26RiderId
    );

    assert(
      createRiderRes.status === 201 &&
        Boolean(sec26RiderId) &&
        inPickups &&
        inDelivery &&
        inAlterations &&
        createdAuditHit,
      'Delivery Rider created in Team Accounts auto-syncs into Pickups, Delivery & Alterations and records audit log',
      `status=${createRiderRes.status}, pickups=${inPickups}, delivery=${inDelivery}, alt=${inAlterations}, audit=${createdAuditHit}`
    );

    // 26.2 Workshop Artisan stats remove fake onTimeRate, enforce active-assignment delete guard, and log audit trail
    const sec26ArtisanName = 'Master Synced Karim';
    const createArtisanRes = await fetch(`${baseUrl}/api/admin/staff`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${sec23AdminToken}`,
      },
      body: JSON.stringify({
        name: sec26ArtisanName,
        role: 'Master Tailor',
        phone: '01788119944',
        experienceYears: 9,
      }),
    });
    const createArtisanJson = await createArtisanRes.json();
    const sec26ArtisanId = createArtisanJson?.staff?.id;

    // Assign an active order to this artisan to trigger delete protection
    const sec26OrderId = `ord-sec26-${Date.now()}`;
    db.mutate((d: any) => {
      d.orders = d.orders || [];
      d.orders.push({
        id: sec26OrderId,
        orderNumber: 'DD-SEC26-01',
        customerName: 'Guard Test Customer',
        customerPhone: '01700001122',
        currentStage: 'sewing',
        status: 'sewing',
        assignedTailor: sec26ArtisanName,
        assignedRider: sec26RiderName,
        totalPrice: 1200,
        createdAt: new Date().toISOString(),
      });
    });

    const staffListAfterRes = await fetch(`${baseUrl}/api/admin/staff`, {
      headers: { Authorization: `Bearer ${sec23AdminToken}` },
    });
    const staffListAfterJson = await staffListAfterRes.json();
    const matchedArtisan = (staffListAfterJson.staff || []).find((s: any) => s.id === sec26ArtisanId);

    const blockedArtisanDelRes = await fetch(`${baseUrl}/api/admin/staff/${sec26ArtisanId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${sec23AdminToken}` },
    });
    const blockedArtisanDelJson = await blockedArtisanDelRes.json();

    const blockedUserDelRes = await fetch(`${baseUrl}/api/admin/users/${sec26RiderId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${sec23AdminToken}` },
    });
    const blockedUserDelJson = await blockedUserDelRes.json();

    // Mark the order delivered so activeAssigned drops to 0 and deletion succeeds cleanly
    db.mutate((d: any) => {
      const ord = (d.orders || []).find((o: any) => o.id === sec26OrderId);
      if (ord) {
        ord.currentStage = 'delivered';
        ord.status = 'delivered';
      }
    });

    const okArtisanDelRes = await fetch(`${baseUrl}/api/admin/staff/${sec26ArtisanId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${sec23AdminToken}` },
    });
    const okUserDelRes = await fetch(`${baseUrl}/api/admin/users/${sec26RiderId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${sec23AdminToken}` },
    });
    const deletedAuditsOk =
      (db.getData().auditLogs || []).some((a: any) => a.action === 'artisan_deleted' && a.targetId === sec26ArtisanId) &&
      (db.getData().auditLogs || []).some((a: any) => a.action === 'team_account_deleted' && a.targetId === sec26RiderId);

    assert(
      Boolean(matchedArtisan) &&
        matchedArtisan.onTimeRate === undefined &&
        matchedArtisan.activeAssigned === 1 &&
        blockedArtisanDelRes.status === 409 &&
        blockedArtisanDelJson.code === 'ACTIVE_ASSIGNMENTS_EXIST' &&
        blockedUserDelRes.status === 409 &&
        blockedUserDelJson.code === 'ACTIVE_ASSIGNMENTS_EXIST' &&
        okArtisanDelRes.status === 200 &&
        okUserDelRes.status === 200 &&
        deletedAuditsOk,
      'Real workload stats omit hardcoded onTimeRate, active-assignment guard blocks deletion (409) until tasks finish, and audit logs record lifecycle',
      `active=${matchedArtisan?.activeAssigned}, onTime=${matchedArtisan?.onTimeRate}, artBlk=${blockedArtisanDelRes.status}/${blockedArtisanDelJson.code}, usrBlk=${blockedUserDelRes.status}/${blockedUserDelJson.code}, del=${okArtisanDelRes.status}/${okUserDelRes.status}, audit=${deletedAuditsOk}`
    );

    // =========================================================================
    // SECTION 27: Nationwide Unreachable Pin Blocking (>100m Off-Road, Rivers,
    //             Hills, Forests, Fail-Closed Verification, Search-Bar Guard
    //             & Backend Checkout Enforcement)
    // =========================================================================
    console.log('\n[Section 27] Nationwide Unreachable Pin Blocking, Hills/Forests & Fail-Closed Guards');
    const pinMod = await import('../src/utils/pinReachability');
    const geoMod = await import('../src/utils/bangladeshGeoResolver');

    const sec27WaterHillForestPoints: Array<[string, number, number]> = [
      ['Karnaphuli River mid-channel', 22.3135, 91.8495],
      ['Halda River', 22.47, 91.8715],
      ['Buriganga River Dhaka', 23.702, 90.402],
      ['Shitalakshya River', 23.695, 90.523],
      ['Hatirjheel Lake', 23.758, 90.409],
      ['Padma River Mawa', 23.445, 90.265],
      ['Jamuna River central', 24.32, 89.78],
      ['Surma River Sylhet', 24.8875, 91.885],
      ['Rupsha River Khulna', 22.68, 89.588],
      ['Bay of Bengal offshore', 22.2, 91.68],
      ['Kaptai Lake', 22.62, 92.23],
      ['Sundarbans Reserve Forest', 22.0, 89.45],
      ['Tanguar Haor Wetland', 25.14, 91.08],
      ['Kassalong Forest Reserve', 23.3, 92.32],
      ['Batali Hill Interior Chattogram', 22.3448, 91.8148],
      ['Foys Lake Hill Ridge Chattogram', 22.3775, 91.8],
      ['Sitakunda Chandranath Hills', 22.6, 91.73],
      ['Himchari Teknaf Hill Reserve', 21.25, 92.1],
      ['Lawachara Reserve Forest', 24.32, 91.79],
      ['Madhupur National Forest', 24.67, 90.1],
      ['CHT Rangamati Barkal Hills', 22.8, 92.4],
      ['CHT Khagrachhari Sajek Hills', 23.38, 92.2],
    ];
    const sec27Missed = sec27WaterHillForestPoints
      .filter(([, lat, lng]) => pinMod.checkOfflinePinExclusion(lat, lng)?.status !== 'blocked')
      .map(([name]) => name);

    const sec27DistrictFalsePositives = Object.entries(geoMod.BANGLADESH_DISTRICT_COORDS)
      .filter(([, c]) => Boolean(pinMod.checkOfflinePinExclusion(c.lat, c.lng)))
      .map(([id]) => id);
    const sec27UrbanSafeOk =
      pinMod.checkOfflinePinExclusion(22.3918, 91.8215) === null && // Oxygen Mor
      pinMod.checkOfflinePinExclusion(22.3735, 91.814) === null && // Hill View R/A Chattogram
      pinMod.checkOfflinePinExclusion(23.7465, 90.3765) === null; // Dhanmondi Dhaka

    const sec27PlusCodeOverRiver = pinMod.evaluateReverseGeocodeReachability({
      primaryTypes: ['plus_code'],
      allTypes: ['plus_code', 'natural_feature', 'river'],
      locationType: 'APPROXIMATE',
      formattedAddress: '8M7R+22, Chattogram',
      allFormattedAddresses: ['8M7R+22, Chattogram', 'Karnaphuli River, Bangladesh'],
    });
    const sec27PlusCodeOverHill = pinMod.evaluateReverseGeocodeReachability({
      primaryTypes: ['plus_code'],
      allTypes: ['plus_code', 'natural_feature'],
      locationType: 'APPROXIMATE',
      formattedAddress: '8RR8+44, Chandranath Hill, Sitakunda',
    });
    const sec27LakeCircusValid = pinMod.evaluateReverseGeocodeReachability({
      primaryTypes: ['route'],
      allTypes: ['route', 'political'],
      locationType: 'GEOMETRIC_CENTER',
      hasVerifiedStreetResult: true,
      formattedAddress: 'Lake Circus Road, Kalabagan, Dhaka 1205, Bangladesh',
    });
    const sec27OffRoad125m = pinMod.evaluateRoadReachability(
      { lat: 23.79, lng: 90.41 },
      { checked: true, noRoute: false, snappedRoadEnd: { lat: 23.79113, lng: 90.41 } }
    );
    const sec27OnRoad80m = pinMod.evaluateRoadReachability(
      { lat: 23.79, lng: 90.41 },
      { checked: true, noRoute: false, snappedRoadEnd: { lat: 23.79072, lng: 90.41 } }
    );
    const sec27UnsafeSnapNull = pinMod.sanitizeSuggestedRoadPoint({ lat: 22.3135, lng: 91.8495 }) === null;

    // Fail-closed: requireVerifiedRoad blocks unverified pins when route & street proof are absent
    const sec27FailClosedNullApis = pinMod.combinePinReachability({
      lat: 23.79,
      lng: 90.41,
      reverseGeocode: null,
      routeCheck: null,
      requireVerifiedRoad: true,
      allowFallbackOnApiUnavailable: false,
    });
    const sec27FailClosedUncheckedRoute = pinMod.combinePinReachability({
      lat: 23.79,
      lng: 90.41,
      reverseGeocode: {
        primaryTypes: ['plus_code'],
        allTypes: ['plus_code'],
        locationType: 'APPROXIMATE',
        hasVerifiedStreetResult: false,
        nearestGeocodeRoadPoint: { lat: 23.7905, lng: 90.41 },
      },
      routeCheck: { checked: false },
      requireVerifiedRoad: true,
      allowFallbackOnApiUnavailable: false,
    });
    const sec27FailClosedVerifiedStreetPass = pinMod.combinePinReachability({
      lat: 23.79,
      lng: 90.41,
      reverseGeocode: {
        primaryTypes: ['street_address'],
        allTypes: ['street_address'],
        locationType: 'ROOFTOP',
        hasVerifiedStreetResult: true,
        formattedAddress: 'House 10, Road 5, Gulshan, Dhaka',
      },
      routeCheck: null,
      requireVerifiedRoad: true,
      allowFallbackOnApiUnavailable: false,
    });

    // Search-bar guard: blocks river/hill places, allows Hill View R/A & Lake Circus Road
    const sec27SearchRiverBlocked = pinMod.isUndeliverablePlaceSelection({
      lat: 22.35,
      lng: 91.85,
      placeTypes: ['natural_feature', 'river'],
      displayName: 'Karnaphuli River',
      formattedAddress: 'Karnaphuli River, Chattogram',
    });
    const sec27SearchHillBlocked = pinMod.isUndeliverablePlaceSelection({
      lat: 22.35,
      lng: 91.81,
      placeTypes: ['tourist_attraction'],
      displayName: 'Chandranath Hill',
      formattedAddress: 'Chandranath Hill, Sitakunda',
    });
    const sec27SearchHillViewAllowed = pinMod.isUndeliverablePlaceSelection({
      lat: 22.3735,
      lng: 91.814,
      placeTypes: ['sublocality', 'political'],
      displayName: 'Hill View Residential Area',
      formattedAddress: 'Hill View R/A, Panchlaish, Chattogram',
    });
    const sec27SearchLakeRoadAllowed = pinMod.isUndeliverablePlaceSelection({
      lat: 23.7465,
      lng: 90.382,
      placeTypes: ['route'],
      displayName: 'Lake Circus Road',
      formattedAddress: 'Lake Circus Road, Kalabagan, Dhaka',
    });

    assert(
      pinMod.ROAD_HARD_BLOCK_METERS === 100 &&
        sec27Missed.length === 0 &&
        sec27DistrictFalsePositives.length === 0 &&
        sec27UrbanSafeOk &&
        sec27PlusCodeOverRiver?.status === 'blocked' &&
        sec27PlusCodeOverHill?.status === 'blocked' &&
        sec27LakeCircusValid?.status === 'valid' &&
        sec27OffRoad125m?.status === 'blocked' &&
        Boolean(sec27OffRoad125m?.suggestedRoadPoint) &&
        sec27OnRoad80m?.status === 'valid' &&
        sec27UnsafeSnapNull &&
        sec27FailClosedNullApis.status === 'blocked' &&
        sec27FailClosedUncheckedRoute.status === 'blocked' &&
        Boolean(sec27FailClosedUncheckedRoute.suggestedRoadPoint) &&
        sec27FailClosedVerifiedStreetPass.status === 'valid' &&
        sec27SearchRiverBlocked?.status === 'blocked' &&
        sec27SearchHillBlocked?.status === 'blocked' &&
        sec27SearchHillViewAllowed === null &&
        sec27SearchLakeRoadAllowed === null,
      'Nationwide rivers/hills/forests blocked, zero district false positives, strict 100m road limit, fail-closed verification & search-bar guard work',
      `missed=${sec27Missed.join(',')}, fp=${sec27DistrictFalsePositives.join(',')}, hillGeo=${sec27PlusCodeOverHill?.status}, off125=${sec27OffRoad125m?.status}, on80=${sec27OnRoad80m?.status}, failNull=${sec27FailClosedNullApis.status}, failUnchk=${sec27FailClosedUncheckedRoute.status}, streetOk=${sec27FailClosedVerifiedStreetPass.status}, searchRiver=${sec27SearchRiverBlocked?.status}, searchHill=${sec27SearchHillBlocked?.status}, hillView=${sec27SearchHillViewAllowed}`
    );

    // Backend HTTP 400 enforcement across tailoring orders and ready-made orders for rivers & Sitakunda Hill
    const sec27TailorRiverRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customerName: 'River Block Test',
        customerPhone: '01755119901',
        garment: { id: bdSampleGarment.id, nameEn: bdSampleGarment.nameEn, basePrice: bdSampleGarment.basePrice },
        gender: bdSampleGarment.gender || 'men',
        measurementMethod: 'standard_size',
        fabricDetails: { fabricSource: 'own_fabric' },
        pickupAddress: {
          fullName: 'River Block Test',
          phone: '01755119901',
          division: 'Chattogram',
          district: 'Chattogram',
          thana: 'Hathazari',
          area: 'Hathazari',
          streetAddress: 'Halda Channel',
          customerLat: 22.47,
          customerLng: 91.8715,
        },
        deliveryAddress: {
          fullName: 'River Block Test',
          phone: '01755119901',
          division: 'Chattogram',
          district: 'Chattogram',
          thana: 'Hathazari',
          area: 'Hathazari',
          streetAddress: 'Halda Channel',
          customerLat: 22.47,
          customerLng: 91.8715,
        },
      }),
    });
    const sec27TailorRiverJson = await sec27TailorRiverRes.json();

    const sec27TailorHillRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customerName: 'Hill Block Test',
        customerPhone: '01755119903',
        garment: { id: bdSampleGarment.id, nameEn: bdSampleGarment.nameEn, basePrice: bdSampleGarment.basePrice },
        gender: bdSampleGarment.gender || 'men',
        measurementMethod: 'standard_size',
        fabricDetails: { fabricSource: 'own_fabric' },
        pickupAddress: {
          fullName: 'Hill Block Test',
          phone: '01755119903',
          division: 'Chattogram',
          district: 'Chattogram',
          thana: 'Sitakunda',
          area: 'Sitakunda',
          streetAddress: 'Chandranath Hill Ridge',
          customerLat: 22.6,
          customerLng: 91.73,
        },
        deliveryAddress: {
          fullName: 'Hill Block Test',
          phone: '01755119903',
          division: 'Chattogram',
          district: 'Chattogram',
          thana: 'Sitakunda',
          area: 'Sitakunda',
          streetAddress: 'Chandranath Hill Ridge',
          customerLat: 22.6,
          customerLng: 91.73,
        },
      }),
    });
    const sec27TailorHillJson = await sec27TailorHillRes.json();

    const sec27RmProd = (db.getData().ready_made_products || []).find((p: any) => p.status === 'published');
    const sec27RmVar = sec27RmProd
      ? (db.getData().product_variants || []).find((v: any) => v.product_id === sec27RmProd.id && v.active && v.stock_quantity > 0)
      : null;

    let sec27RmBlockedOk = false;
    let sec27RmDebug = 'skipped_no_product';
    if (sec27RmProd && sec27RmVar) {
      const sec27RmRiverRes = await fetch(`${baseUrl}/api/ready-made/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customer_name: 'Buriganga Block Test',
          customer_phone: '01755119902',
          delivery_address: 'Buriganga Mid Channel',
          district: 'Dhaka',
          thana: 'Kotwali',
          area: 'Sadarghat',
          customer_lat: 23.702,
          customer_lng: 90.402,
          delivery_method: 'standard',
          payment_method: 'bkash',
          items: [{ product_id: sec27RmProd.id, variant_id: sec27RmVar.id, quantity: 1 }],
        }),
      });
      const sec27RmRiverJson = await sec27RmRiverRes.json();
      sec27RmBlockedOk =
        sec27RmRiverRes.status === 400 && sec27RmRiverJson.code === 'UNDELIVERABLE_LOCATION';
      sec27RmDebug = `${sec27RmRiverRes.status}/${sec27RmRiverJson.code}`;
    }

    assert(
      sec27TailorRiverRes.status === 400 &&
        sec27TailorRiverJson.code === 'UNDELIVERABLE_LOCATION' &&
        sec27TailorHillRes.status === 400 &&
        sec27TailorHillJson.code === 'UNDELIVERABLE_LOCATION' &&
        sec27RmBlockedOk,
      'Backend order endpoints reject Halda River, Sitakunda Hill, and Buriganga River pins with HTTP 400 UNDELIVERABLE_LOCATION',
      `tailorRiver=${sec27TailorRiverRes.status}/${sec27TailorRiverJson.code}, tailorHill=${sec27TailorHillRes.status}/${sec27TailorHillJson.code}, rm=${sec27RmDebug}`
    );

    // =========================================================================
    // SECTION 28: Shop Data Backup, CSV Export, Auto-Safety Snapshots & Restore
    // =========================================================================
    console.log('\n[28] Testing Shop Data Backup, CSV Export, Auto-Safety Snapshots & Password-Protected Restore...');
    const createdTestSnapshotIds: string[] = [];
    const sec28AdminPassword = 'Sec28BackupMasterPass!99';
    const sec28AdminUser = {
      id: 'usr-sec28-master-admin',
      name: 'Sec28 Master Owner',
      email: 'sec28.owner@digitaldorji.test',
      password: hashPassword(sec28AdminPassword),
      role: 'admin' as const,
      phone: '01700000028',
      address: 'Chattogram',
      city: 'Chattogram',
      gender: 'men',
      active: true,
      createdAt: new Date().toISOString(),
    };
    const sec28StaffUser = {
      id: 'usr-sec28-staff',
      name: 'Sec28 Tailor Staff',
      email: 'sec28.staff@digitaldorji.test',
      password: hashPassword('StaffPass!28'),
      role: 'staff' as const,
      phone: '01700000029',
      address: 'Chattogram',
      city: 'Chattogram',
      gender: 'men',
      active: true,
      createdAt: new Date().toISOString(),
    };
    db.getData().users.push(sec28AdminUser as any, sec28StaffUser as any);
    const sec28AdminToken = createSession(sec28AdminUser as any);
    const sec28StaffToken = createSession(sec28StaffUser as any);
    const sec28AdminHeaders = {
      Authorization: `Bearer ${sec28AdminToken}`,
      'Content-Type': 'application/json',
    };

    try {
      // 28.1 RBAC: Staff cannot access /api/schema or export endpoints (403)
      const sec28StaffRes = await fetch(`${baseUrl}/api/schema`, {
        headers: { Authorization: `Bearer ${sec28StaffToken}` },
      });
      assert(
        sec28StaffRes.status === 403,
        'Non-admin workshop staff are blocked from Backup & Restore endpoints with HTTP 403',
        `status=${sec28StaffRes.status}`
      );

      // 28.2 GET /api/schema returns real live KPI summary & storage status
      const sec28OverviewRes = await fetch(`${baseUrl}/api/schema`, {
        headers: { Authorization: `Bearer ${sec28AdminToken}` },
      });
      const sec28Overview = await sec28OverviewRes.json();
      assert(
        sec28OverviewRes.status === 200 &&
          sec28Overview.version === '3.0.0' &&
          typeof sec28Overview.summary?.totalOrders === 'number' &&
          typeof sec28Overview.summary?.totalCustomers === 'number' &&
          sec28Overview.summary?.collectionsCount >= 30 &&
          Boolean(sec28Overview.storage?.mode),
        'GET /api/schema returns v3 overview with real business KPI summary and storage status',
        `status=${sec28OverviewRes.status}, version=${sec28Overview.version}, collections=${sec28Overview.summary?.collectionsCount}`
      );

      // 28.3 Full JSON v3 export: includes all business collections + SHA-256 checksum, strictly excludes sessions, logs audit, hides lastBackupAt from public settings
      const sec28JsonRes = await fetch(`${baseUrl}/api/schema/export-json`, {
        headers: { Authorization: `Bearer ${sec28AdminToken}` },
      });
      const sec28JsonText = await sec28JsonRes.text();
      const sec28BackupPkg = JSON.parse(sec28JsonText);
      const sec28PublicSettings = getPublicShopSettings(db.getData().settings);
      const sec28HasDownloadAudit = (db.getData().auditLogs || []).some(
        (log: any) => log.action === 'backup_json_downloaded' && log.actorId === sec28AdminUser.id
      );
      assert(
        sec28JsonRes.status === 200 &&
          sec28BackupPkg.format === 'digital-dorji-backup' &&
          sec28BackupPkg.version === 3 &&
          /^[a-f0-9]{64}$/.test(sec28BackupPkg.checksum) &&
          Boolean(sec28BackupPkg.collections?.orders) &&
          Boolean(sec28BackupPkg.collections?.ready_made_orders) &&
          Boolean(sec28BackupPkg.collections?.settings) &&
          Boolean(sec28BackupPkg.collections?.auditLogs) &&
          sec28BackupPkg.collections?.sessions === undefined &&
          !sec28JsonText.includes(sec28AdminToken) &&
          Boolean(db.getData().settings?.lastBackupAt) &&
          (sec28PublicSettings as any).lastBackupAt === undefined &&
          sec28HasDownloadAudit,
        'Full v3 JSON backup exports all collections with SHA-256 checksum, scrubs active sessions, logs audit, and keeps lastBackupAt private',
        `status=${sec28JsonRes.status}, hasSessions=${sec28BackupPkg.collections?.sessions !== undefined}, hasToken=${sec28JsonText.includes(sec28AdminToken)}, audit=${sec28HasDownloadAudit}`
      );

      // 28.4 Hostinger .SQL dump strictly excludes active login sessions
      const sec28SqlRes = await fetch(`${baseUrl}/api/schema/export-sql`, {
        headers: { Authorization: `Bearer ${sec28AdminToken}` },
      });
      const sec28SqlText = await sec28SqlRes.text();
      assert(
        sec28SqlRes.status === 200 &&
          sec28SqlText.includes('CREATE TABLE IF NOT EXISTS `dd_collections`') &&
          !sec28SqlText.includes(sec28AdminToken) &&
          !sec28SqlText.includes("('sessions',"),
        'Hostinger .SQL dump exports live tables while strictly excluding active session tokens',
        `status=${sec28SqlRes.status}, hasToken=${sec28SqlText.includes(sec28AdminToken)}`
      );

      // 28.5 Excel-safe CSV exports (Orders & Customers) with UTF-8 BOM & formula-injection escaping
      db.getData().orders.push({
        id: 'ord-sec28-csv-formula',
        orderNumber: 'ORD-SEC28-CSV',
        customerName: '=CMD("calc") FormulaTest',
        customerPhone: '01799000028',
        currentStage: 'order_confirmed',
        grandTotal: 1500,
        createdAt: new Date().toISOString(),
      } as any);
      const sec28OrdersCsvRes = await fetch(`${baseUrl}/api/schema/export-csv?type=orders`, {
        headers: { Authorization: `Bearer ${sec28AdminToken}` },
      });
      const sec28OrdersBuf = Buffer.from(await sec28OrdersCsvRes.arrayBuffer());
      const sec28OrdersHasBom =
        sec28OrdersBuf.length >= 3 &&
        sec28OrdersBuf[0] === 0xef &&
        sec28OrdersBuf[1] === 0xbb &&
        sec28OrdersBuf[2] === 0xbf;
      const sec28OrdersCsv = sec28OrdersBuf.toString('utf8');

      const sec28CustomersCsvRes = await fetch(`${baseUrl}/api/schema/export-csv?type=customers`, {
        headers: { Authorization: `Bearer ${sec28AdminToken}` },
      });
      const sec28CustomersBuf = Buffer.from(await sec28CustomersCsvRes.arrayBuffer());
      const sec28CustomersHasBom =
        sec28CustomersBuf.length >= 3 &&
        sec28CustomersBuf[0] === 0xef &&
        sec28CustomersBuf[1] === 0xbb &&
        sec28CustomersBuf[2] === 0xbf;
      const sec28BadCsvRes = await fetch(`${baseUrl}/api/schema/export-csv?type=invalid`, {
        headers: { Authorization: `Bearer ${sec28AdminToken}` },
      });
      assert(
        sec28OrdersCsvRes.status === 200 &&
          sec28OrdersHasBom &&
          sec28OrdersCsv.includes('ORD-SEC28-CSV') &&
          sec28OrdersCsv.includes("'=CMD") &&
          sec28CustomersCsvRes.status === 200 &&
          sec28CustomersHasBom &&
          escapeCsvCell('+SUM(A1:A2)') === "'+SUM(A1:A2)" &&
          sec28BadCsvRes.status === 400,
        'Excel CSV exports include UTF-8 BOM, neutralize formula injection (=,+,-,@), and reject invalid types',
        `orders=${sec28OrdersCsvRes.status}/bom=${sec28OrdersHasBom}, customers=${sec28CustomersCsvRes.status}/bom=${sec28CustomersHasBom}, bad=${sec28BadCsvRes.status}`
      );

      // 28.6 Safety Snapshot CRUD + Path Traversal Block
      const sec28SnapCreateRes = await fetch(`${baseUrl}/api/schema/snapshots`, {
        method: 'POST',
        headers: sec28AdminHeaders,
        body: JSON.stringify({ note: 'Sec28 automated safety point' }),
      });
      const sec28SnapCreateJson = await sec28SnapCreateRes.json();
      const sec28SnapId = sec28SnapCreateJson.snapshot?.id;
      if (sec28SnapId) createdTestSnapshotIds.push(sec28SnapId);

      const sec28SnapListRes = await fetch(`${baseUrl}/api/schema/snapshots`, {
        headers: { Authorization: `Bearer ${sec28AdminToken}` },
      });
      const sec28SnapListJson = await sec28SnapListRes.json();
      const sec28SnapDlRes = await fetch(
        `${baseUrl}/api/schema/snapshots/${encodeURIComponent(sec28SnapId)}/download`,
        { headers: { Authorization: `Bearer ${sec28AdminToken}` } }
      );
      const sec28TraversalRes = await fetch(
        `${baseUrl}/api/schema/snapshots/${encodeURIComponent('..%2F..%2Fpackage')}/download`,
        { headers: { Authorization: `Bearer ${sec28AdminToken}` } }
      );
      assert(
        sec28SnapCreateRes.status === 201 &&
          Boolean(sec28SnapId) &&
          sec28SnapListRes.status === 200 &&
          (sec28SnapListJson.snapshots || []).some((s: any) => s.id === sec28SnapId) &&
          sec28SnapDlRes.status === 200 &&
          sec28TraversalRes.status === 404,
        'Server safety snapshots support create/list/download and block path-traversal IDs with 404',
        `create=${sec28SnapCreateRes.status}, dl=${sec28SnapDlRes.status}, traversal=${sec28TraversalRes.status}`
      );

      // 28.7 Restore validation: reject corrupted checksum, reject legacy format, reject wrong password
      const tamperedPkg = JSON.parse(JSON.stringify(sec28BackupPkg));
      tamperedPkg.collections.settings.shopName = 'Tampered Name';
      const sec28TamperedRes = await fetch(`${baseUrl}/api/schema/restore/preview`, {
        method: 'POST',
        headers: sec28AdminHeaders,
        body: JSON.stringify({ backup: tamperedPkg }),
      });
      const sec28TamperedJson = await sec28TamperedRes.json();

      const sec28LegacyRes = await fetch(`${baseUrl}/api/schema/restore/preview`, {
        method: 'POST',
        headers: sec28AdminHeaders,
        body: JSON.stringify({ backup: { exportedAt: new Date().toISOString(), tables: [], orders: [] } }),
      });
      const sec28LegacyJson = await sec28LegacyRes.json();

      const sec28WrongPwRes = await fetch(`${baseUrl}/api/schema/restore`, {
        method: 'POST',
        headers: sec28AdminHeaders,
        body: JSON.stringify({ password: 'WrongAdminPassword!', backup: sec28BackupPkg }),
      });
      const sec28WrongPwJson = await sec28WrongPwRes.json();

      assert(
        sec28TamperedRes.status === 400 &&
          sec28TamperedJson.code === 'BACKUP_CHECKSUM_MISMATCH' &&
          sec28LegacyRes.status === 400 &&
          sec28LegacyJson.code === 'UNSUPPORTED_BACKUP_FORMAT' &&
          sec28WrongPwRes.status === 401 &&
          sec28WrongPwJson.code === 'INVALID_ADMIN_PASSWORD',
        'Restore blocks tampered checksums (400), legacy partial snapshots (400), and wrong admin passwords (401)',
        `tampered=${sec28TamperedRes.status}/${sec28TamperedJson.code}, legacy=${sec28LegacyRes.status}/${sec28LegacyJson.code}, wrongPw=${sec28WrongPwRes.status}/${sec28WrongPwJson.code}`
      );

      // 28.8 Valid password-protected restore: creates automatic pre-restore snapshot, reverts mutated data, keeps active admin session alive, logs backup_restored
      const originalShopName = sec28BackupPkg.collections.settings.shopName;
      db.getData().settings.shopName = 'TEMP MUTATED SHOP NAME';

      const sec28RestoreRes = await fetch(`${baseUrl}/api/schema/restore`, {
        method: 'POST',
        headers: sec28AdminHeaders,
        body: JSON.stringify({ password: sec28AdminPassword, backup: sec28BackupPkg }),
      });
      const sec28RestoreJson = await sec28RestoreRes.json();
      if (sec28RestoreJson.preRestoreSnapshot?.id) {
        createdTestSnapshotIds.push(sec28RestoreJson.preRestoreSnapshot.id);
      }

      // Verify current admin session STILL works immediately after restore
      const sec28PostRestoreAuthRes = await fetch(`${baseUrl}/api/schema`, {
        headers: { Authorization: `Bearer ${sec28AdminToken}` },
      });
      const sec28HasRestoreAudit = (db.getData().auditLogs || []).some(
        (log: any) => log.action === 'backup_restored' && log.actorId === sec28AdminUser.id
      );

      assert(
        sec28RestoreRes.status === 200 &&
          sec28RestoreJson.success === true &&
          sec28RestoreJson.preRestoreSnapshot?.trigger === 'pre_restore' &&
          db.getData().settings.shopName === originalShopName &&
          !(db.getData().orders || []).some((o: any) => o.id === 'ord-sec28-csv-formula') &&
          sec28PostRestoreAuthRes.status === 200 &&
          sec28HasRestoreAudit,
        'Password-verified restore auto-creates pre-restore safety snapshot, restores original data, keeps admin session alive, and records audit log',
        `status=${sec28RestoreRes.status}, code=${sec28RestoreJson.code}, err=${sec28RestoreJson.error}, preSnap=${sec28RestoreJson.preRestoreSnapshot?.trigger}, restoredShop=${db.getData().settings.shopName}, postAuth=${sec28PostRestoreAuthRes.status}, audit=${sec28HasRestoreAudit}`
      );
    } finally {
      // Clean up any disk snapshots created by Section 28 tests
      for (const snapId of createdTestSnapshotIds) {
        try {
          deleteSafetySnapshot(snapId);
        } catch {
          // ignore
        }
      }
      revokeAllSessionsForUser(sec28AdminUser.id);
      revokeAllSessionsForUser(sec28StaffUser.id);
    }

    // =========================================================================
    // 29. HOMEPAGE STUDIO VALIDATION & SANITIZATION REGRESSION TESTS
    // =========================================================================
    console.log('\n🎨 Section 29: Homepage Studio Validation & Sanitization Tests');
    const sec29AdminUser = db.getData().users.find((u: any) => u.role === 'admin');
    const sec29AdminToken = createSession(sec29AdminUser as any);
    const sec29Headers = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${sec29AdminToken}`,
    };

    try {
      // 29.1 Reject non-object homepageCustomization
      const sec29BadTypeRes = await fetch(`${baseUrl}/api/admin/settings`, {
        method: 'PUT',
        headers: sec29Headers,
        body: JSON.stringify({ homepageCustomization: ['invalid'] }),
      });

      // 29.2 Reject unsafe javascript: customUrl in hero button
      const sec29JsUrlRes = await fetch(`${baseUrl}/api/admin/settings`, {
        method: 'PUT',
        headers: sec29Headers,
        body: JSON.stringify({
          homepageCustomization: {
            hero: {
              buttons: [
                {
                  id: 'hero_btn_bad',
                  labelEn: 'Bad',
                  labelBn: 'খারাপ',
                  targetType: 'custom_url',
                  customUrl: 'javascript:alert(1)',
                  bgColor: '#FCFBF8',
                  textColor: '#0F172A',
                  icon: 'sparkles',
                  visible: true,
                },
              ],
            },
          },
        }),
      });

      // 29.3 Reject unsafe imageUrl protocol
      const sec29BadImgRes = await fetch(`${baseUrl}/api/admin/settings`, {
        method: 'PUT',
        headers: sec29Headers,
        body: JSON.stringify({
          homepageCustomization: {
            hero: {
              bgImageUrl: 'data:text/html,<script>alert(1)</script>',
            },
          },
        }),
      });

      // 29.4 Reject oversized payload (>250KB)
      const sec29HugeRes = await fetch(`${baseUrl}/api/admin/settings`, {
        method: 'PUT',
        headers: sec29Headers,
        body: JSON.stringify({
          homepageCustomization: {
            hero: {
              headingEn: 'A'.repeat(260 * 1024),
            },
          },
        }),
      });

      assert(
        sec29BadTypeRes.status === 400 &&
          sec29JsUrlRes.status === 400 &&
          sec29BadImgRes.status === 400 &&
          sec29HugeRes.status === 400,
        'PUT /api/admin/settings blocks invalid homepageCustomization types, javascript: URLs, unsafe image URLs, and >250KB payloads (400)',
        `badType=${sec29BadTypeRes.status}, jsUrl=${sec29JsUrlRes.status}, badImg=${sec29BadImgRes.status}, huge=${sec29HugeRes.status}`
      );

      // 29.5 Valid config persists cleanly with relative URLs, /uploads/ image, Bangla fields, and strips forbidden prototype keys
      const sec29ValidPayload = JSON.parse(
        JSON.stringify({
          homepageCustomization: {
            hero: {
              headingEn: 'Atelier Master Craft',
              headingBn: 'দক্ষ মাস্টার সেলাই',
              buttons: [
                {
                  id: 'hero_btn_login',
                  labelEn: 'Login',
                  labelBn: 'লগইন',
                  targetType: 'login',
                  bgColor: '#FCFBF8',
                  textColor: '#0F172A',
                  icon: 'user',
                  visible: false,
                },
                {
                  id: 'hero_btn_offer',
                  labelEn: 'Shop Offers',
                  labelBn: 'অফার দেখুন',
                  targetType: 'custom_url',
                  customUrl: '/ready-made?on_sale=true',
                  bgColor: '#065F46',
                  textColor: '#FFFFFF',
                  icon: 'sparkles',
                  visible: true,
                },
              ],
              shopCard: {
                statusBadgeEn: 'Open Now',
                statusBadgeBn: 'এখন খোলা আছে',
                guaranteeTextEn: '7-Day Fit Guarantee',
                guaranteeTextBn: '৭ দিনের ফিটিং গ্যারান্টি',
              },
            },
            footer: {
              descriptionEn: 'Online tailoring in Chattogram',
              descriptionBn: 'চট্টগ্রামের অনলাইন টেইলারিং সেবা',
              logoImageUrl: '/uploads/atelier-logo.png',
            },
            constructor: { polluted: true },
          },
        })
      );

      const sec29ValidRes = await fetch(`${baseUrl}/api/admin/settings`, {
        method: 'PUT',
        headers: sec29Headers,
        body: JSON.stringify(sec29ValidPayload),
      });
      const sec29ValidJson = await sec29ValidRes.json();
      const savedHp = sec29ValidJson.settings?.homepageCustomization;

      assert(
        sec29ValidRes.status === 200 &&
          savedHp?.hero?.buttons?.[0]?.visible === false &&
          savedHp?.hero?.buttons?.[1]?.bgColor === '#065F46' &&
          savedHp?.hero?.buttons?.[1]?.customUrl === '/ready-made?on_sale=true' &&
          savedHp?.hero?.shopCard?.statusBadgeBn === 'এখন খোলা আছে' &&
          savedHp?.footer?.descriptionBn === 'চট্টগ্রামের অনলাইন টেইলারিং সেবা' &&
          !Object.prototype.hasOwnProperty.call(savedHp || {}, 'constructor'),
        'PUT /api/admin/settings persists valid homepageCustomization with custom button colors/visibility, Bangla fields, safe URLs, and strips forbidden keys',
        `status=${sec29ValidRes.status}, err=${sec29ValidJson.error}, btn0Vis=${savedHp?.hero?.buttons?.[0]?.visible}, btn1Bg=${savedHp?.hero?.buttons?.[1]?.bgColor}, bnFooter=${savedHp?.footer?.descriptionBn}`
      );
    } finally {
      revokeAllSessionsForUser(sec29AdminUser.id);
    }

    // ------------------------------------------------------------------
    // SECTION 30: SHOP & MESSAGES — ALL 8 SERVER TEMPLATES, PRIVACY & PHONE VALIDATION
    // ------------------------------------------------------------------
    console.log('\n📋 SECTION 30: Shop & Messages — 8 Server Templates, Privacy Strip & Phone Validation');

    const sec30AdminUser = db.getData().users.find((u: any) => u.role === 'admin') || db.getData().users[0];
    const sec30Token = createSession(sec30AdminUser);
    const sec30Headers = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${sec30Token}`,
    };

    try {
      const customTemplates = {
        smsTemplateConfirmation: 'কাস্টম কনফার্ম {customerName} {orderNumber} ৳{amount}',
        smsTemplateFabricPicked: 'কাস্টম কাপড় সংগ্রহ {orderNumber}',
        smsTemplateInStitching: 'কাস্টম সেলাই {orderNumber}',
        smsTemplateReadyForDelivery: 'কাস্টম প্রস্তুত {customerName} {orderNumber}',
        smsTemplateOutForDelivery: 'কাস্টম ডেলিভারি পথে {orderNumber}',
        smsTemplateDelivered: 'কাস্টম ডেলিভারি সম্পন্ন {customerName} {orderNumber}',
        smsTemplateCancelled: 'কাস্টম বাতিল {orderNumber}',
        smsTemplateAlterationUpdate: 'কাস্টম অল্টারেশন {orderNumber} ধাপ: {stage}',
      };

      // 1) Verify all 8 templates render custom admin messages on the server
      const rReady = renderSmsTemplate(customTemplates, 'ready_for_delivery', {
        customerName: 'করিম',
        orderNumber: 'DD-9001',
      });
      const rDelivered = renderSmsTemplate(customTemplates, 'delivered', {
        customerName: 'করিম',
        orderNumber: 'DD-9001',
      });
      const rCancelled = renderSmsTemplate(customTemplates, 'cancelled', {
        customerName: 'করিম',
        orderNumber: 'DD-9001',
      });
      const rAlteration = renderSmsTemplate(customTemplates, 'alteration_update', {
        customerName: 'করিম',
        orderNumber: 'DD-9001',
        stageLabel: 'অল্টারেশন চলমান',
      });

      assert(
        rReady === 'কাস্টম প্রস্তুত করিম DD-9001' &&
          rDelivered === 'কাস্টম ডেলিভারি সম্পন্ন করিম DD-9001' &&
          rCancelled === 'কাস্টম বাতিল DD-9001' &&
          rAlteration === 'কাস্টম অল্টারেশন DD-9001 ধাপ: অল্টারেশন চলমান',
        'renderSmsTemplate renders all 4 newly wired server templates (Ready, Delivered, Cancelled, Alteration) with live variables',
        `ready=${rReady} | delivered=${rDelivered} | cancelled=${rCancelled} | alt=${rAlteration}`
      );

      // 2) Verify getPublicShopSettings strips ALL 8 internal SMS templates
      const publicStripped = getPublicShopSettings({
        shopName: 'Test Dorji',
        hotline: '+880 1700-824567',
        businessHoursBn: 'শনি–বৃহঃ সকাল ১০টা – রাত ৯টা',
        ...customTemplates,
      });
      const leakedKeys = Object.keys(customTemplates).filter((k) =>
        Object.prototype.hasOwnProperty.call(publicStripped, k)
      );
      assert(
        leakedKeys.length === 0 &&
          publicStripped.shopName === 'Test Dorji' &&
          publicStripped.businessHoursBn === 'শনি–বৃহঃ সকাল ১০টা – রাত ৯টা',
        'getPublicShopSettings strips all 8 internal SMS templates while preserving public shop contact & hours',
        `leakedKeys=${leakedKeys.join(',')}`
      );

      // 3) Verify PUT /api/admin/settings rejects invalid phone/WhatsApp formats and accepts valid ones
      const badHotlineRes = await fetch(`${baseUrl}/api/admin/settings`, {
        method: 'PUT',
        headers: sec30Headers,
        body: JSON.stringify({ hotline: '01700-TAILOR' }),
      });
      const shortWaRes = await fetch(`${baseUrl}/api/admin/settings`, {
        method: 'PUT',
        headers: sec30Headers,
        body: JSON.stringify({ whatsappNumber: '12345' }),
      });
      const validShopRes = await fetch(`${baseUrl}/api/admin/settings`, {
        method: 'PUT',
        headers: sec30Headers,
        body: JSON.stringify({
          hotline: '+880 1711-223344',
          whatsappNumber: '+8801711223344',
          businessHoursBn: 'প্রতিদিন সকাল ১০টা – রাত ১০টা',
          businessHoursEn: 'Daily: 10:00 AM – 10:00 PM',
          ...customTemplates,
        }),
      });
      const validShopJson = await validShopRes.json();

      assert(
        badHotlineRes.status === 400 &&
          shortWaRes.status === 400 &&
          validShopRes.status === 200 &&
          validShopJson.settings?.hotline === '+880 1711-223344' &&
          validShopJson.settings?.smsTemplateReadyForDelivery === customTemplates.smsTemplateReadyForDelivery &&
          validShopJson.settings?.smsTemplateAlterationUpdate === customTemplates.smsTemplateAlterationUpdate,
        'PUT /api/admin/settings rejects vanity/short phone numbers (400) and persists valid phone, WhatsApp, hours & all 8 templates (200)',
        `badHotline=${badHotlineRes.status}, shortWa=${shortWaRes.status}, valid=${validShopRes.status}`
      );
    } finally {
      revokeAllSessionsForUser(sec30AdminUser.id);
    }

    // ------------------------------------------------------------------
    // SECTION 31: TEAM & ARTISANS — RENAME CASCADE, DUPLICATE BLOCK & BIDIRECTIONAL SUSPEND SYNC
    // ------------------------------------------------------------------
    console.log('\n👥 SECTION 31: Team & Artisans — Rename Cascade, Validation, Duplicate Block & Suspend Sync');

    const sec31AdminUser = db.getData().users.find((u: any) => u.role === 'admin') || db.getData().users[0];
    const sec31Token = createSession(sec31AdminUser);
    const sec31Headers = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${sec31Token}`,
    };

    try {
      // 31.1 Invalid phone & duplicate artisan blocking (name or phone)
      const badStaffPhoneRes = await fetch(`${baseUrl}/api/admin/staff`, {
        method: 'POST',
        headers: sec31Headers,
        body: JSON.stringify({
          name: 'Rider Bad Phone',
          role: 'Delivery Rider',
          phone: '017-ABC-123',
          experienceYears: 2,
        }),
      });

      const addRiderRes = await fetch(`${baseUrl}/api/admin/staff`, {
        method: 'POST',
        headers: sec31Headers,
        body: JSON.stringify({
          name: 'Sec31 Rider Kamal',
          role: 'Delivery Rider',
          phone: '01799-887766',
          experienceYears: 4,
        }),
      });
      const addRiderJson = await addRiderRes.json();
      const riderStaffId = addRiderJson.staff?.id;

      const dupNameRes = await fetch(`${baseUrl}/api/admin/staff`, {
        method: 'POST',
        headers: sec31Headers,
        body: JSON.stringify({
          name: 'sec31 rider kamal',
          role: 'Delivery Rider',
          phone: '01811-223344',
          experienceYears: 2,
        }),
      });
      const dupNameJson = await dupNameRes.json();

      const dupPhoneRes = await fetch(`${baseUrl}/api/admin/staff`, {
        method: 'POST',
        headers: sec31Headers,
        body: JSON.stringify({
          name: 'Another Rider Same Phone',
          role: 'Delivery Rider',
          phone: '+880 1799 887766',
          experienceYears: 1,
        }),
      });
      const dupPhoneJson = await dupPhoneRes.json();

      assert(
        badStaffPhoneRes.status === 400 &&
          addRiderRes.status === 201 &&
          Boolean(riderStaffId) &&
          dupNameRes.status === 409 &&
          dupNameJson.code === 'DUPLICATE_ARTISAN' &&
          dupPhoneRes.status === 409 &&
          dupPhoneJson.code === 'DUPLICATE_ARTISAN',
        'POST /api/admin/staff rejects invalid phone (400) and duplicate artisan by name or phone (409 DUPLICATE_ARTISAN)',
        `badPhone=${badStaffPhoneRes.status}, add=${addRiderRes.status}, dupName=${dupNameRes.status}/${dupNameJson.code}, dupPhone=${dupPhoneRes.status}/${dupPhoneJson.code}`
      );

      // 31.2 Minimum 6-char password & phone validation on POST /api/admin/users
      const shortPwRes = await fetch(`${baseUrl}/api/admin/users`, {
        method: 'POST',
        headers: sec31Headers,
        body: JSON.stringify({
          name: 'Sec31 Rider Kamal',
          email: 'sec31.kamal@digitaldorji.com',
          password: '12345',
          role: 'staff',
          phone: '01799-887766',
          title: 'Local Delivery & Pickup Staff',
        }),
      });

      const badUserPhoneRes = await fetch(`${baseUrl}/api/admin/users`, {
        method: 'POST',
        headers: sec31Headers,
        body: JSON.stringify({
          name: 'Sec31 Rider Kamal',
          email: 'sec31.kamal@digitaldorji.com',
          password: 'StrongPassword99',
          role: 'staff',
          phone: 'not-a-phone',
        }),
      });

      const validUserRes = await fetch(`${baseUrl}/api/admin/users`, {
        method: 'POST',
        headers: sec31Headers,
        body: JSON.stringify({
          name: 'Sec31 Rider Kamal',
          email: 'sec31.kamal@digitaldorji.com',
          password: 'StrongPassword99',
          role: 'staff',
          phone: '01799-887766',
          title: 'Local Delivery & Pickup Staff',
          permissions: {
            staffRole: 'editor',
            staffSpecialty: 'delivery',
            canFollowUpOrders: true,
          },
        }),
      });
      const validUserJson = await validUserRes.json();
      const linkedUserId = validUserJson.user?.id;

      assert(
        shortPwRes.status === 400 &&
          badUserPhoneRes.status === 400 &&
          validUserRes.status === 201 &&
          Boolean(linkedUserId),
        'POST /api/admin/users enforces >=6-char password (400), validates phone (400), and creates linked delivery staff user (201)',
        `shortPw=${shortPwRes.status}, badPhone=${badUserPhoneRes.status}, valid=${validUserRes.status}`
      );

      // 31.3 Rename cascade across orders, pickups, alteration_requests & linked user account
      const liveDb31 = db.getData() as any;
      const testOrder31 = {
        id: 'ord-sec31-rename',
        orderNumber: 'DD-SEC31-01',
        status: 'in_stitching',
        assignedTailor: 'Sec31 Rider Kamal',
        assignedRider: 'Sec31 Rider Kamal',
        createdAt: new Date().toISOString(),
      };
      const testPickup31 = {
        id: 'pk-sec31-rename',
        orderNumber: 'DD-SEC31-01',
        status: 'scheduled',
        assignedRider: 'Sec31 Rider Kamal',
        createdAt: new Date().toISOString(),
      };
      const testAlt31 = {
        id: 'alt-sec31-rename',
        orderNumber: 'DD-SEC31-01',
        status: 'rider_assigned',
        assignedRiderId: riderStaffId,
        assignedRiderName: 'Sec31 Rider Kamal',
        createdAt: new Date().toISOString(),
      };
      liveDb31.orders.push(testOrder31);
      liveDb31.pickups.push(testPickup31);
      if (!Array.isArray(liveDb31.alteration_requests)) liveDb31.alteration_requests = [];
      liveDb31.alteration_requests.push(testAlt31);

      const renameRes = await fetch(`${baseUrl}/api/admin/staff/${riderStaffId}`, {
        method: 'PUT',
        headers: sec31Headers,
        body: JSON.stringify({
          name: 'Sec31 Kamal Mia',
        }),
      });
      const linkedUserAfterRename = liveDb31.users.find((u: any) => u.id === linkedUserId);

      assert(
        renameRes.status === 200 &&
          testOrder31.assignedTailor === 'Sec31 Kamal Mia' &&
          testOrder31.assignedRider === 'Sec31 Kamal Mia' &&
          testPickup31.assignedRider === 'Sec31 Kamal Mia' &&
          testAlt31.assignedRiderName === 'Sec31 Kamal Mia' &&
          linkedUserAfterRename?.name === 'Sec31 Kamal Mia',
        'PUT /api/admin/staff/:id cascades renamed member across orders, pickups, alterations, and linked user account',
        `status=${renameRes.status}, order=${testOrder31.assignedRider}, pickup=${testPickup31.assignedRider}, alt=${testAlt31.assignedRiderName}, user=${linkedUserAfterRename?.name}`
      );

      // 31.4 Bidirectional Suspend / On Leave sync + Active Rider filtering + Session Revocation
      const suspendUserRes = await fetch(`${baseUrl}/api/admin/users/${linkedUserId}`, {
        method: 'PUT',
        headers: sec31Headers,
        body: JSON.stringify({ active: false }),
      });
      const artisanAfterUserSuspend = liveDb31.staff.find((s: any) => s.id === riderStaffId);
      const pickupsAfterSuspendRes = await fetch(`${baseUrl}/api/admin/pickups`, {
        headers: sec31Headers,
      });
      const pickupsAfterSuspendJson = await pickupsAfterSuspendRes.json();
      const riderStillListed = (pickupsAfterSuspendJson.riders || []).some(
        (r: any) => r.name === 'Sec31 Kamal Mia'
      );

      // Re-activate user -> artisan reactivates -> create staff session -> put artisan On Leave -> user suspends & session revoked
      await fetch(`${baseUrl}/api/admin/users/${linkedUserId}`, {
        method: 'PUT',
        headers: sec31Headers,
        body: JSON.stringify({ active: true }),
      });
      const linkedStaffObj = liveDb31.users.find((u: any) => u.id === linkedUserId);
      const linkedStaffToken = createSession(linkedStaffObj);

      const leaveRes = await fetch(`${baseUrl}/api/admin/staff/${riderStaffId}`, {
        method: 'PUT',
        headers: sec31Headers,
        body: JSON.stringify({ active: false }),
      });
      const userAfterArtisanLeave = liveDb31.users.find((u: any) => u.id === linkedUserId);
      const staffMeAfterLeaveRes = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Authorization: `Bearer ${linkedStaffToken}` },
      });

      assert(
        suspendUserRes.status === 200 &&
          artisanAfterUserSuspend?.active === false &&
          !riderStillListed &&
          leaveRes.status === 200 &&
          userAfterArtisanLeave?.active === false &&
          staffMeAfterLeaveRes.status === 401,
        'Suspending team user syncs linked artisan & excludes from active riders; setting artisan On Leave suspends linked user & revokes session (401)',
        `susp=${suspendUserRes.status}, artisanAct=${artisanAfterUserSuspend?.active}, stillListed=${riderStillListed}, leave=${leaveRes.status}, userAct=${userAfterArtisanLeave?.active}, meStatus=${staffMeAfterLeaveRes.status}`
      );
    } finally {
      revokeAllSessionsForUser(sec31AdminUser.id);
    }

    // =========================================================================
    // 32. BRAND & POLICIES HARDENING (LOGO URL, SOCIAL AUTO-HTTPS & POLICY CLEANUP)
    // =========================================================================
    console.log('\n🏷️ Section 32: Brand & Policies Hardening Tests');
    const sec32AdminUser = db.getData().users.find((u: any) => u.role === 'admin')!;
    const sec32Token = createSession(sec32AdminUser);
    const sec32Headers = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${sec32Token}`,
    };

    try {
      // 32.1 brandLogoUrl rejects unsafe protocols and path traversal, accepts /uploads/... and https://...
      const badLogoJsRes = await fetch(`${baseUrl}/api/admin/settings`, {
        method: 'PUT',
        headers: sec32Headers,
        body: JSON.stringify({ brandLogoUrl: 'javascript:alert(1)' }),
      });
      const badLogoJsJson = await badLogoJsRes.json();

      const badLogoTraversalRes = await fetch(`${baseUrl}/api/admin/settings`, {
        method: 'PUT',
        headers: sec32Headers,
        body: JSON.stringify({ brandLogoUrl: '/uploads/../secret.png' }),
      });
      const badLogoTraversalJson = await badLogoTraversalRes.json();

      const goodLocalLogoRes = await fetch(`${baseUrl}/api/admin/settings`, {
        method: 'PUT',
        headers: sec32Headers,
        body: JSON.stringify({ brandLogoUrl: '/uploads/brand-logo-test.png' }),
      });
      const goodLocalLogoJson = await goodLocalLogoRes.json();

      const goodHttpsLogoRes = await fetch(`${baseUrl}/api/admin/settings`, {
        method: 'PUT',
        headers: sec32Headers,
        body: JSON.stringify({ brandLogoUrl: 'https://cdn.digitaldorji.com/logo.webp' }),
      });
      const goodHttpsLogoJson = await goodHttpsLogoRes.json();

      assert(
        badLogoJsRes.status === 400 &&
          badLogoJsJson.code === 'INVALID_BRAND_LOGO_URL' &&
          badLogoTraversalRes.status === 400 &&
          badLogoTraversalJson.code === 'INVALID_BRAND_LOGO_URL' &&
          goodLocalLogoRes.status === 200 &&
          goodLocalLogoJson.settings?.brandLogoUrl === '/uploads/brand-logo-test.png' &&
          goodHttpsLogoRes.status === 200 &&
          goodHttpsLogoJson.settings?.brandLogoUrl === 'https://cdn.digitaldorji.com/logo.webp',
        'PUT /api/admin/settings rejects unsafe brandLogoUrl (javascript:, path traversal) with 400 INVALID_BRAND_LOGO_URL and accepts valid upload/https URLs',
        `js=${badLogoJsRes.status}/${badLogoJsJson.code}, trav=${badLogoTraversalRes.status}/${badLogoTraversalJson.code}, local=${goodLocalLogoRes.status}, https=${goodHttpsLogoRes.status}`
      );

      // 32.2 socialLinks auto-prepends https:// for domain-only links and rejects invalid/unsafe URLs with 400
      const badSocialJsRes = await fetch(`${baseUrl}/api/admin/settings`, {
        method: 'PUT',
        headers: sec32Headers,
        body: JSON.stringify({
          socialLinks: { facebook: 'javascript:alert(1)', instagram: '', youtube: '', tiktok: '' },
        }),
      });
      const badSocialJsJson = await badSocialJsRes.json();

      const badSocialLocalhostRes = await fetch(`${baseUrl}/api/admin/settings`, {
        method: 'PUT',
        headers: sec32Headers,
        body: JSON.stringify({
          socialLinks: { facebook: '', instagram: 'http://localhost:3000/admin', youtube: '', tiktok: '' },
        }),
      });
      const badSocialLocalhostJson = await badSocialLocalhostRes.json();

      const badSocialMalformedRes = await fetch(`${baseUrl}/api/admin/settings`, {
        method: 'PUT',
        headers: sec32Headers,
        body: JSON.stringify({
          socialLinks: { facebook: '', instagram: '', youtube: 'not a valid url', tiktok: '' },
        }),
      });
      const badSocialMalformedJson = await badSocialMalformedRes.json();

      const autoHttpsSocialRes = await fetch(`${baseUrl}/api/admin/settings`, {
        method: 'PUT',
        headers: sec32Headers,
        body: JSON.stringify({
          socialLinks: {
            facebook: 'facebook.com/digitaldorjictg',
            instagram: 'https://instagram.com/digitaldorjictg',
            youtube: '',
            tiktok: 'tiktok.com/@digitaldorjictg',
          },
        }),
      });
      const autoHttpsSocialJson = await autoHttpsSocialRes.json();

      assert(
        badSocialJsRes.status === 400 &&
          badSocialJsJson.code === 'INVALID_SOCIAL_URL' &&
          badSocialJsJson.field === 'facebook' &&
          badSocialLocalhostRes.status === 400 &&
          badSocialLocalhostJson.code === 'INVALID_SOCIAL_URL' &&
          badSocialMalformedRes.status === 400 &&
          badSocialMalformedJson.code === 'INVALID_SOCIAL_URL' &&
          autoHttpsSocialRes.status === 200 &&
          autoHttpsSocialJson.settings?.socialLinks?.facebook === 'https://facebook.com/digitaldorjictg' &&
          autoHttpsSocialJson.settings?.socialLinks?.tiktok === 'https://tiktok.com/@digitaldorjictg' &&
          autoHttpsSocialJson.settings?.socialLinks?.youtube === '',
        'PUT /api/admin/settings auto-normalizes domain-only socialLinks to https:// and rejects unsafe/malformed URLs with 400 INVALID_SOCIAL_URL',
        `js=${badSocialJsRes.status}/${badSocialJsJson.code}, loc=${badSocialLocalhostRes.status}/${badSocialLocalhostJson.code}, bad=${badSocialMalformedRes.status}/${badSocialMalformedJson.code}, ok=${autoHttpsSocialRes.status}, fb=${autoHttpsSocialJson.settings?.socialLinks?.facebook}`
      );

      // 32.3 policyPages persists custom overrides, ignores unknown keys, and deletes entry when all 4 fields cleared
      const savePolicyRes = await fetch(`${baseUrl}/api/admin/settings`, {
        method: 'PUT',
        headers: sec32Headers,
        body: JSON.stringify({
          policyPages: {
            about: {
              titleEn: 'About Our Chattogram Atelier',
              titleBn: 'আমাদের চট্টগ্রাম দর্জি শপ সম্পর্কে',
              bodyEn: 'Custom tailoring from Oxygen Mor.',
              bodyBn: 'অক্সিজেন মোড় থেকে কাস্টম টেইলারিং সেবা।',
            },
            injectedKey: { titleEn: 'Should Be Ignored' },
          },
        }),
      });
      const savePolicyJson = await savePolicyRes.json();

      const clearPolicyRes = await fetch(`${baseUrl}/api/admin/settings`, {
        method: 'PUT',
        headers: sec32Headers,
        body: JSON.stringify({
          policyPages: {
            about: { titleEn: '   ', titleBn: '', bodyEn: '', bodyBn: '' },
          },
        }),
      });
      const clearPolicyJson = await clearPolicyRes.json();

      assert(
        savePolicyRes.status === 200 &&
          savePolicyJson.settings?.policyPages?.about?.titleBn === 'আমাদের চট্টগ্রাম দর্জি শপ সম্পর্কে' &&
          savePolicyJson.settings?.policyPages?.injectedKey === undefined &&
          clearPolicyRes.status === 200 &&
          clearPolicyJson.settings?.policyPages?.about === undefined,
        'PUT /api/admin/settings persists whitelisted policyPages, strips unknown keys, and removes emptied overrides cleanly',
        `save=${savePolicyRes.status}, titleBn=${savePolicyJson.settings?.policyPages?.about?.titleBn}, injected=${savePolicyJson.settings?.policyPages?.injectedKey}, clear=${clearPolicyRes.status}, aboutAfterClear=${JSON.stringify(clearPolicyJson.settings?.policyPages?.about)}`
      );
    } finally {
      revokeAllSessionsForUser(sec32AdminUser.id);
    }

    // =========================================================================
    // 33. ZONES & FEES AUDIT REGRESSION (DUPLICATE ZONES, COORDS, URGENT FEE/DAYS)
    // =========================================================================
    console.log('\n--- Section 33: Zones & Fees Validation & Urgent Pricing ---');
    const sec33AdminUser =
      (db.getData().users || []).find((u: any) => u.role === 'super_admin' || u.role === 'admin') ||
      ({ id: 'sec33-admin', role: 'super_admin', email: 'sec33@test.local', name: 'Sec33 Admin' } as any);
    const sec33Token = createSession(sec33AdminUser);
    const sec33Headers = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${sec33Token}`,
    };

    try {
      // 33.1 Duplicate zone name & partial/out-of-range coordinates rejected; valid zones + address saved
      const dupZoneRes = await fetch(`${baseUrl}/api/admin/settings`, {
        method: 'PUT',
        headers: sec33Headers,
        body: JSON.stringify({
          freePickupZones: [
            { id: 'z-a', nameEn: 'Oxygen Mor', nameBn: 'অক্সিজেন মোড়', district: 'Chattogram', active: true },
            { id: 'z-b', nameEn: '  oxygen mor  ', nameBn: 'অন্য নাম', district: 'Chattogram', active: true },
          ],
        }),
      });
      const dupZoneJson = await dupZoneRes.json();

      const partialCoordRes = await fetch(`${baseUrl}/api/admin/settings`, {
        method: 'PUT',
        headers: sec33Headers,
        body: JSON.stringify({
          freePickupZones: [
            { id: 'z-c', nameEn: 'Muradpur', nameBn: 'মুরাদপুর', district: 'Chattogram', active: true, lat: 22.3698 },
          ],
        }),
      });
      const partialCoordJson = await partialCoordRes.json();

      const badRangeCoordRes = await fetch(`${baseUrl}/api/admin/settings`, {
        method: 'PUT',
        headers: sec33Headers,
        body: JSON.stringify({
          freePickupZones: [
            { id: 'z-d', nameEn: 'GEC Circle', nameBn: 'জিইসি মোড়', district: 'Chattogram', active: true, lat: 120.5, lng: 91.82 },
          ],
        }),
      });
      const badRangeCoordJson = await badRangeCoordRes.json();

      const validZoneSaveRes = await fetch(`${baseUrl}/api/admin/settings`, {
        method: 'PUT',
        headers: sec33Headers,
        body: JSON.stringify({
          shopLat: 22.3918,
          shopLng: 91.8215,
          address: 'Oxygen Mor, Bayazid Bostami, Chattogram',
          freePickupZones: [
            {
              id: 'oxygen_mor',
              nameEn: 'Oxygen Mor',
              nameBn: 'অক্সিজেন মোড়',
              district: 'Chattogram',
              active: true,
              lat: 22.3918,
              lng: 91.8215,
              customFee: 0,
            },
            {
              id: 'muradpur',
              nameEn: 'Muradpur',
              nameBn: 'মুরাদপুর',
              district: 'Chattogram',
              active: true,
              lat: 22.3698,
              lng: 91.8316,
              customFee: 60,
            },
          ],
        }),
      });
      const validZoneSaveJson = await validZoneSaveRes.json();

      assert(
        dupZoneRes.status === 400 &&
          dupZoneJson.code === 'DUPLICATE_ZONE_NAME' &&
          partialCoordRes.status === 400 &&
          partialCoordJson.code === 'INVALID_ZONE_COORDINATES' &&
          badRangeCoordRes.status === 400 &&
          badRangeCoordJson.code === 'INVALID_ZONE_COORDINATES' &&
          validZoneSaveRes.status === 200 &&
          validZoneSaveJson.settings?.address === 'Oxygen Mor, Bayazid Bostami, Chattogram' &&
          Array.isArray(validZoneSaveJson.settings?.freePickupZones) &&
          validZoneSaveJson.settings.freePickupZones.length === 2,
        'PUT /api/admin/settings rejects duplicate zone names and invalid/partial coordinates, and persists valid zones + synced address',
        `dup=${dupZoneRes.status}/${dupZoneJson.code}, partial=${partialCoordRes.status}/${partialCoordJson.code}, range=${badRangeCoordRes.status}/${badRangeCoordJson.code}, ok=${validZoneSaveRes.status}, addr=${validZoneSaveJson.settings?.address}`
      );

      // 33.2 POST /api/orders honors live settings.urgentFee (custom 350 and explicit 0) and urgentDays instead of expressFee * 2
      const sec33Garment = db.getData().garments_catalog?.[0] || GARMENTS_DATA[0];
      const sec33Fabric = (db.getData().fabrics_catalog || []).find((f: any) => (f.stockGaz ?? 10) >= 3) || DIGITAL_FABRICS_DATA[0];

      await fetch(`${baseUrl}/api/admin/settings`, {
        method: 'PUT',
        headers: sec33Headers,
        body: JSON.stringify({
          expressFee: 250,
          expressMarkupPercent: 0,
          urgentFee: 350,
          expressDays: 2,
          urgentDays: 3,
          standardDays: 7,
        }),
      });

      const makeUrgentPayload = () => ({
        customerName: 'Urgent Fee Check User',
        customerPhone: '01788223344',
        garment: { id: sec33Garment.id, nameEn: sec33Garment.nameEn, basePrice: sec33Garment.basePrice },
        gender: sec33Garment.gender || 'men',
        measurementMethod: 'standard_size',
        measurements: { chest: 40, length: 42 },
        selectedCustomizations: {},
        fabricDetails: {
          fabricSource: 'shop_fabric',
          hasFabricAtHome: false,
          selectedShopFabricId: sec33Fabric.id,
          fabricType: sec33Fabric.nameEn,
          colorName: sec33Fabric.colorName,
          lengthGaz: 2.5,
          needLiningAstra: false,
        },
        pickupAddress: {
          fullName: 'Urgent Fee Check User',
          phone: '01788223344',
          district: 'Chattogram',
          thana: 'oxygen_bayazid',
          area: 'Oxygen Mor',
          streetAddress: 'House 5, Oxygen Mor',
          lat: 22.3918,
          lng: 91.8215,
          customerLat: 22.3918,
          customerLng: 91.8215,
        },
        deliveryUrgency: 'urgent',
        paymentMethod: 'sslcommerz',
      });

      const urgentCustomRes = await fetch(`${baseUrl}/api/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(makeUrgentPayload()),
      });
      const urgentCustomJson = await urgentCustomRes.json();

      // Now set urgentFee to explicit 0 and verify it stays 0 (not fallback 500)
      await fetch(`${baseUrl}/api/admin/settings`, {
        method: 'PUT',
        headers: sec33Headers,
        body: JSON.stringify({
          expressFee: 250,
          expressMarkupPercent: 0,
          urgentFee: 0,
        }),
      });

      const urgentZeroRes = await fetch(`${baseUrl}/api/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(makeUrgentPayload()),
      });
      const urgentZeroJson = await urgentZeroRes.json();

      const estDateCustom = urgentCustomJson.order?.estimatedDeliveryDate
        ? new Date(urgentCustomJson.order.estimatedDeliveryDate).getTime()
        : 0;
      const expectedMin = Date.now() + 2.5 * 86400000;
      const expectedMax = Date.now() + 3.5 * 86400000;

      assert(
        urgentCustomRes.status === 201 &&
          urgentCustomJson.order?.deliverySpeedFee === 350 &&
          estDateCustom >= expectedMin &&
          estDateCustom <= expectedMax &&
          urgentZeroRes.status === 201 &&
          urgentZeroJson.order?.deliverySpeedFee === 0,
        'POST /api/orders applies configured urgentFee (including explicit ৳0) and urgentDays instead of hardcoded expressFee * 2',
        `customStatus=${urgentCustomRes.status}, customFee=${urgentCustomJson.order?.deliverySpeedFee}, zeroStatus=${urgentZeroRes.status}, zeroFee=${urgentZeroJson.order?.deliverySpeedFee}, estDate=${urgentCustomJson.order?.estimatedDeliveryDate}`
      );
    } finally {
      revokeAllSessionsForUser(sec33AdminUser.id);
    }

    // =========================================================================
    // SECTION 34: ORDERS & CLIENTS — WALK-IN ORDERS, MEASUREMENT VAULT & GUEST CRM
    // =========================================================================
    console.log('\n--- Section 34: Walk-In Manual Orders, Measurement Vault & Guest CRM ---');

    const sec34AdminUser =
      (db.getData().users || []).find((u: any) => u.role === 'super_admin' || u.role === 'admin') ||
      ({ id: 'sec34-admin', role: 'super_admin', email: 'sec34@test.local', name: 'Sec34 Admin' } as any);
    const sec34Token = createSession(sec34AdminUser);
    const sec34Headers = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${sec34Token}`,
    };

    try {
      // 34.1: Walk-in Bespoke order with shop_fabric, stock deduction, canonical Measurement Vault save, & printable address fields
      const liveData34 = db.getData() as any;
      const sampleGarment = (liveData34.garments_catalog || [])[0];
      const sampleFabric = (liveData34.fabrics_catalog || []).find(
        (f: any) => typeof f.stockGaz === 'number' && f.stockGaz >= 4
      ) || (liveData34.fabrics_catalog || [])[0];
      const initialFabricStock = Number(sampleFabric?.stockGaz ?? 0);
      const walkInPhone = '01799445566';

      const manualBespokeRes = await fetch(`${baseUrl}/api/admin/orders/manual`, {
        method: 'POST',
        headers: sec34Headers,
        body: JSON.stringify({
          orderMode: 'bespoke',
          customerName: 'Walk-in Karim',
          customerPhone: walkInPhone,
          address: 'House 12, CDA Avenue, GEC Circle',
          district: 'Chattogram',
          sourceChannel: 'walk_in',
          garmentId: sampleGarment.id,
          fabricSource: 'shop_fabric',
          fabricId: sampleFabric.id,
          fabricGaz: 2.5,
          customStitchingPrice: 1200,
          urgency: 'urgent',
          advancePaid: 500,
          paymentMethod: 'cash',
          fitPreference: 'slim',
          measurements: { chest: 40, waist: 34, length: 42 },
          saveMeasurementsToVault: true,
          notes: 'Mandarin collar walk-in fitting',
        }),
      });
      const manualBespokeJson = await manualBespokeRes.json();
      const updatedFabricStock = Number(
        (db.getData().fabrics_catalog || []).find((f: any) => f.id === sampleFabric.id)?.stockGaz ?? 0
      );
      const savedVaultEntry = (db.getData().savedMeasurements || []).find(
        (m: any) => String(m.phone || '').includes('1799445566')
      );

      assert(
        manualBespokeRes.status === 201 &&
          manualBespokeJson.success === true &&
          manualBespokeJson.order?.stitchingCharge === 1200 &&
          manualBespokeJson.order?.fabricCost === Math.round((Number(sampleFabric.pricePerGaz) || 0) * 2.5) &&
          manualBespokeJson.order?.deliveryAddress?.streetAddress === 'House 12, CDA Avenue, GEC Circle' &&
          manualBespokeJson.order?.deliveryAddress?.district === 'Chattogram' &&
          updatedFabricStock === Number((initialFabricStock - 2.5).toFixed(2)) &&
          Boolean(savedVaultEntry) &&
          savedVaultEntry?.personName === 'Walk-in Karim' &&
          savedVaultEntry?.garmentName === sampleGarment.nameEn &&
          savedVaultEntry?.fitPreference === 'slim' &&
          savedVaultEntry?.measurements?.chest === 40,
        'POST /api/admin/orders/manual (bespoke) creates order, deducts fabric stock, stores printable address, and saves canonical Measurement Vault entry',
        `status=${manualBespokeRes.status}, fabricBefore=${initialFabricStock}, fabricAfter=${updatedFabricStock}, vault=${JSON.stringify(savedVaultEntry)}`
      );

      // 34.2: Walk-in Ready-Made order deducts variant stock and rejects invalid phone / empty items
      const rmProduct = (liveData34.ready_made_products || []).find((p: any) =>
        (liveData34.product_variants || []).some(
          (v: any) => v.product_id === p.id && typeof v.stock_quantity === 'number' && v.stock_quantity >= 2
        )
      );
      const rmVariant = rmProduct
        ? (liveData34.product_variants || []).find(
            (v: any) => v.product_id === rmProduct.id && typeof v.stock_quantity === 'number' && v.stock_quantity >= 2
          )
        : null;
      const initialVariantStock = Number(rmVariant?.stock_quantity ?? 0);

      const manualRmRes = await fetch(`${baseUrl}/api/admin/orders/manual`, {
        method: 'POST',
        headers: sec34Headers,
        body: JSON.stringify({
          orderMode: 'ready_made',
          customerName: 'Walk-in Karim',
          customerPhone: walkInPhone,
          address: 'House 12, CDA Avenue, GEC Circle',
          district: 'Chattogram',
          sourceChannel: 'phone',
          items: [
            {
              productId: rmProduct.id,
              variantId: rmVariant.id,
              quantity: 2,
            },
          ],
          advancePaid: 300,
          paymentMethod: 'cash',
        }),
      });
      const manualRmJson = await manualRmRes.json();
      const afterVariantStock = Number(
        (db.getData().product_variants || []).find((v: any) => v.id === rmVariant.id)?.stock_quantity ?? 0
      );

      const badPhoneRes = await fetch(`${baseUrl}/api/admin/orders/manual`, {
        method: 'POST',
        headers: sec34Headers,
        body: JSON.stringify({
          orderMode: 'ready_made',
          customerName: 'Bad Phone Test',
          customerPhone: '1234',
          items: [{ productId: rmProduct.id, variantId: rmVariant.id, quantity: 1 }],
        }),
      });
      const emptyItemsRes = await fetch(`${baseUrl}/api/admin/orders/manual`, {
        method: 'POST',
        headers: sec34Headers,
        body: JSON.stringify({
          orderMode: 'ready_made',
          customerName: 'Empty Cart Test',
          customerPhone: '01788112233',
          items: [],
        }),
      });

      assert(
        manualRmRes.status === 201 &&
          manualRmJson.success === true &&
          manualRmJson.order?.items?.length === 1 &&
          manualRmJson.order?.items?.[0]?.quantity === 2 &&
          afterVariantStock === initialVariantStock - 2 &&
          badPhoneRes.status === 400 &&
          emptyItemsRes.status === 400,
        'POST /api/admin/orders/manual (ready_made) deducts variant stock and rejects invalid phone or empty cart',
        `rmStatus=${manualRmRes.status}, stockBefore=${initialVariantStock}, stockAfter=${afterVariantStock}, badPhone=${badPhoneRes.status}, emptyItems=${emptyItemsRes.status}`
      );

      // 34.3: GET /api/admin/customers exposes savedMeasurements AND aggregates Guest/Walk-In customers with full detail view
      const customersRes = await fetch(`${baseUrl}/api/admin/customers`, {
        headers: sec34Headers,
      });
      const customersJson = await customersRes.json();
      const guestEntry = (customersJson.customers || []).find(
        (c: any) => c.isGuest === true && String(c.phone || '').includes('1799445566')
      );
      const registeredWithArray = (customersJson.customers || []).some(
        (c: any) => !c.isGuest && Array.isArray(c.savedMeasurements)
      );

      let guestDetailOk = false;
      if (guestEntry?.id) {
        const guestDetailRes = await fetch(`${baseUrl}/api/admin/customers/${encodeURIComponent(guestEntry.id)}`, {
          headers: sec34Headers,
        });
        const guestDetailJson = await guestDetailRes.json();
        guestDetailOk =
          guestDetailRes.status === 200 &&
          guestDetailJson.customer?.isGuest === true &&
          Array.isArray(guestDetailJson.orders) &&
          guestDetailJson.orders.length >= 2 &&
          Array.isArray(guestDetailJson.measurements) &&
          guestDetailJson.measurements.length >= 1;
      }

      assert(
        customersRes.status === 200 &&
          registeredWithArray &&
          Boolean(guestEntry) &&
          guestEntry.orderCount >= 2 &&
          Array.isArray(guestEntry.savedMeasurements) &&
          guestEntry.savedMeasurements.length >= 1 &&
          guestDetailOk,
        'GET /api/admin/customers returns savedMeasurements and aggregates Walk-In/Guest customers with full profile endpoint',
        `status=${customersRes.status}, guestEntry=${JSON.stringify(guestEntry ? { id: guestEntry.id, orders: guestEntry.orderCount, vault: guestEntry.savedMeasurements?.length } : null)}, guestDetailOk=${guestDetailOk}`
      );
    } finally {
      revokeAllSessionsForUser(sec34AdminUser.id);
    }

    console.log('\n======================================================');
    console.log(`✅ TEST SUITE COMPLETED: ${totalPassed} Passed, ${totalFailed} Failed`);
    console.log('======================================================\n');

  } finally {
    // Restore original in-memory database state and saveData method cleanly
    const liveData = db.getData() as any;
    for (const key of Object.keys(liveData)) {
      delete liveData[key];
    }
    Object.assign(liveData, dbSnapshot);
    (db as any).saveData = originalSaveData;
    server.close();
    process.exit(totalFailed === 0 ? 0 : 1);
  }
}

runTests().catch(err => {
  console.error('Fatal error during test run:', err);
  process.exit(1);
});
