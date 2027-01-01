import { Router, Request, Response } from 'express';
import { db, restoreReadyMadeOrderInventory } from '../db';
import { requirePermission, getStaffRoleTier } from '../lib/permissions';
import { AuthenticatedRequest, optionalAuth } from '../auth';
import {
  phonesMatchStrict,
  generateId,
  generateOpaqueTrackingToken,
  couponRateLimiter,
  validatePickupDateNotPast,
} from '../lib/security';
import { paginateArray, parsePaginationParams } from '../lib/catalogCache';
import { cascadeCancelChildTailoringOrders } from '../lib/orderCancellation';
import {
  ProductDepartment,
  ReadyMadeProduct,
  ProductVariant,
  CustomizationGroup,
  ReadyMadeOrder,
  ReadyMadeOrderItem,
  InventoryTransaction
} from '../../src/types/readyMade';
import {
  validatePickupEligibility,
  evaluateAdminServiceArea,
  resolveConfiguredFreePickupZones,
  findMatchingConfiguredZone,
  resolveDeliveryPricing,
  resolveMixedDeliverySplitPolicy,
} from '../../src/utils/geoDistance';
import {
  isPointInsideBangladesh,
  validateDistrictAndThana,
  getCoordinatesForBangladeshSelection,
} from '../../src/utils/bangladeshGeoResolver';
import { evaluateCodEligibility } from '../../src/utils/codEligibility';
import { evaluateAreaServiceability } from '../../src/utils/areaAvailability';
import { sanitizePinQuality } from '../../src/utils/pinReachability';
import { isMapsFallbackActiveForRequest, extractClientIp } from '../lib/mapsQuota';
import { verifyPinReachabilityOnServer } from './maps';
import { calculateCartShopFabricAdvance } from '../../src/utils/shopFabricAdvance';
import { formatProductSeedDeliveryLine } from '../../src/config/deliveryFees';
import {
  computeProductCostFields,
  getProductUnitCostBreakdown,
  getFabricUnitCostBreakdown,
  buildFabricCostSnapshot,
  roundMoney,
  stripPublicProductCosts,
  stripPublicOrderCosts,
} from '../lib/costAccounting';
import { appendAuditLog } from '../lib/audit';
import {
  resolveCanonicalOrderState,
  applyCanonicalStageFields,
  applyCanonicalPaymentFields,
  capturePaymentSnapshot,
} from '../lib/orderIntegrity';
import { canTransitionStage } from '../../src/utils/orderTransitions';
import { mapReadyMadeStatusToStage } from '../../src/utils/orderStageMeta';

function sanitizeCoordinate(val: unknown, min: number, max: number): number | undefined {
  if (val === undefined || val === null || val === '') return undefined;
  const n = Number(val);
  if (!Number.isFinite(n) || n < min || n > max) return undefined;
  return Number(n.toFixed(6));
}

function resolveDepartment(val: unknown): ProductDepartment {
  return String(val || '').trim().toLowerCase() === 'accessories' ? 'accessories' : 'ready_made';
}

function parseDepartmentQuery(val: unknown): ProductDepartment | 'all' {
  const normalized = String(val || '').trim().toLowerCase();
  if (normalized === 'accessories') return 'accessories';
  if (normalized === 'all') return 'all';
  return 'ready_made';
}

function sanitizeImageUrl(url: unknown): string | null {
  if (typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  if (
    trimmed.startsWith('/') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('data:image/')
  ) {
    return trimmed;
  }
  return null;
}

const router = Router();

function normalizeProductDeliveryLine(raw?: string): string {
  const trimmed = (raw || '').trim();
  if (
    !trimmed ||
    /^1-2\s*days\s+in\s+chattogram\s*\|\s*3-5\s*days\s+nationwide$/i.test(trimmed) ||
    /^24-48\s*hours$/i.test(trimmed)
  ) {
    return formatProductSeedDeliveryLine();
  }
  return trimmed;
}

// Pre-indexed batch hydration to avoid O(N*M) array scans across products
function hydrateProductWithLookup(
  product: ReadyMadeProduct,
  imagesByProduct: Map<string, ReturnType<typeof db.getProductImages>>,
  variantsByProduct: Map<string, ReturnType<typeof db.getProductVariants>>,
  groupsById: Map<string, CustomizationGroup>
) {
  const images = (imagesByProduct.get(product.id) || []).slice().sort((a, b) => a.sort_order - b.sort_order);
  const imageById = new Map(images.map(img => [img.id, img.image_url]));
  const rawVariants = variantsByProduct.get(product.id) || [];
  const variants = rawVariants
    .filter(v => v.active)
    .map(v => ({
      ...v,
      image_url: v.image_url || (v.image_id ? imageById.get(v.image_id) : undefined),
      price: (product.sale_price ?? product.base_price) + (v.price_adjustment || 0)
    }));
  const groups = (product.customization_group_ids || [])
    .map(gid => groupsById.get(gid))
    .filter((g): g is CustomizationGroup => Boolean(g));

  const available_sizes = Array.from(new Set(variants.map(v => v.size)));
  const colorMap = new Map<string, string>();
  variants.forEach(v => {
    if (!colorMap.has(v.color)) {
      colorMap.set(v.color, v.color_code);
    }
  });
  const available_colors = Array.from(colorMap.entries()).map(([name, hex]) => ({ name, hex }));

  const department = resolveDepartment(product.department);
  const fallbackImage = department === 'accessories' ? '/images/accessories/wallet.jpg' : '/images/ready-made/panjabi-front.jpg';
  const total_stock = variants.reduce((sum, v) => sum + Math.max(0, v.stock_quantity - (v.reserved_quantity || 0)), 0);
  const primary_image = images.find(img => img.is_primary)?.image_url || images[0]?.image_url || fallbackImage;

  const publicProduct = stripPublicProductCosts(product);

  return {
    ...publicProduct,
    delivery_time_days: normalizeProductDeliveryLine(publicProduct.delivery_time_days),
    department,
    images,
    variants,
    customization_groups: groups,
    primary_image,
    available_sizes,
    available_colors,
    total_stock,
    in_stock: total_stock > 0
  };
}

// Helper to populate full product with images, variants, customization groups, colors, sizes, stock
function hydrateProduct(product: ReadyMadeProduct, includeInactiveVariants: boolean = false) {
  const images = db.getProductImages().filter(img => img.product_id === product.id).sort((a, b) => a.sort_order - b.sort_order);
  const imageById = new Map(images.map(img => [img.id, img.image_url]));
  const variants = db.getProductVariants()
    .filter(v => v.product_id === product.id && (includeInactiveVariants || v.active))
    .map(v => ({
      ...v,
      image_url: v.image_url || (v.image_id ? imageById.get(v.image_id) : undefined),
      price: (product.sale_price ?? product.base_price) + (v.price_adjustment || 0)
    }));
  const groups = db.getCustomizationGroups().filter(g => product.customization_group_ids?.includes(g.id));

  const available_sizes = Array.from(new Set(variants.map(v => v.size)));
  const colorMap = new Map<string, string>();
  variants.forEach(v => {
    if (!colorMap.has(v.color)) {
      colorMap.set(v.color, v.color_code);
    }
  });
  const available_colors = Array.from(colorMap.entries()).map(([name, hex]) => ({ name, hex }));

  const department = resolveDepartment(product.department);
  const fallbackImage = department === 'accessories' ? '/images/accessories/wallet.jpg' : '/images/ready-made/panjabi-front.jpg';
  const total_stock = variants
    .filter(v => v.active)
    .reduce((sum, v) => sum + Math.max(0, v.stock_quantity - (v.reserved_quantity || 0)), 0);
  const primary_image = images.find(img => img.is_primary)?.image_url || images[0]?.image_url || fallbackImage;

  const baseProduct = includeInactiveVariants ? product : stripPublicProductCosts(product);

  return {
    ...baseProduct,
    delivery_time_days: normalizeProductDeliveryLine(baseProduct.delivery_time_days),
    department,
    images,
    variants,
    customization_groups: groups,
    primary_image,
    available_sizes,
    available_colors,
    total_stock,
    in_stock: total_stock > 0
  };
}

// 1. GET /api/ready-made/categories
router.get('/categories', (req: Request, res: Response) => {
  try {
    const rawCategories = db.getReadyMadeCategories();
    if (!rawCategories || !Array.isArray(rawCategories)) {
      return res.status(503).json({
        success: false,
        message: 'Ready-Made categories service temporarily unavailable'
      });
    }

    const targetDept = parseDepartmentQuery(req.query.department);
    const filteredCategories =
      targetDept === 'all'
        ? rawCategories
        : rawCategories.filter(cat => resolveDepartment(cat.department) === targetDept);

    const products = db
      .getReadyMadeProducts()
      .filter(p => p.status === 'published' && (targetDept === 'all' || resolveDepartment(p.department) === targetDept));

    const enriched = filteredCategories.map(cat => {
      const catDept = resolveDepartment(cat.department);
      const count = products.filter(p =>
        resolveDepartment(p.department) === catDept &&
        (
          p.category_slug === cat.slug ||
          p.category === cat.name_en ||
          (cat.slug === 'panjabi-kurta' && p.category_slug.includes('panjabi'))
        )
      ).length;
      return {
        id: cat.id,
        slug: cat.slug,
        department: catDept,
        name_en: cat.name_en,
        name_bn: cat.name_bn,
        count: count,
        product_count: count,
        description_en: cat.description_en,
        description_bn: cat.description_bn,
        image_url: cat.image_url
      };
    });

    res.json({ success: true, data: enriched });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message || 'Failed to fetch categories' });
  }
});

// 2. GET /api/ready-made/products
router.get('/products', (req: Request, res: Response) => {
  try {
    const rawProducts = db.getReadyMadeProducts();
    if (!rawProducts || !Array.isArray(rawProducts)) {
      return res.status(503).json({
        success: false,
        message: 'Ready-Made products service temporarily unavailable'
      });
    }

    const {
      department,
      gender,
      category,
      search,
      minPrice,
      maxPrice,
      size,
      color,
      inStock,
      in_stock,
      sort
    } = req.query;

    const targetDept = parseDepartmentQuery(department);
    let products = rawProducts.filter(
      p => p.status === 'published' && (targetDept === 'all' || resolveDepartment(p.department) === targetDept)
    );

    if (gender && typeof gender === 'string' && gender !== 'all') {
      const g = gender.toLowerCase().trim();
      const menSlugs = new Set(['panjabi-kurta', 'panjabi', 'formal-shirt', 'casual-shirt', 'formal-trousers', 'pajama', 'waistcoat']);
      const womenSlugs = new Set(['three-piece', 'kurti', 'saree-blouse', 'saree', 'hijab-dupatta', 'burkha', 'abaya']);
      const kidsSlugs = new Set(['kids-wear', 'kids']);
      products = products.filter(p => {
        const s = (p.category_slug || '').toLowerCase();
        if (g === 'men') return menSlugs.has(s) || s.includes('panjabi') || s.includes('shirt') || s.includes('trouser') || s.includes('pajama') || s.includes('waistcoat');
        if (g === 'women') return womenSlugs.has(s) || s.includes('women') || s.includes('saree') || s.includes('blouse') || s.includes('kurti') || s.includes('three-piece') || s.includes('hijab') || s.includes('dupatta');
        if (g === 'kids') return kidsSlugs.has(s) || s.includes('kid');
        return true;
      });
    }

    if (category && typeof category === 'string' && category !== 'all') {
      const catLower = category.toLowerCase().trim();
      products = products.filter(p => 
        p.category_slug === category ||
        p.category_slug.toLowerCase() === catLower ||
        p.category.toLowerCase() === catLower ||
        (catLower === 'panjabi' && p.category_slug.includes('panjabi')) ||
        (catLower === 'shirt' && p.category_slug.includes('shirt'))
      );
    }

    // Build lookup indexes once per request (O(M) total instead of O(N*M))
    const imagesByProduct = new Map<string, ReturnType<typeof db.getProductImages>>();
    for (const img of db.getProductImages()) {
      const list = imagesByProduct.get(img.product_id);
      if (list) list.push(img);
      else imagesByProduct.set(img.product_id, [img]);
    }
    const variantsByProduct = new Map<string, ReturnType<typeof db.getProductVariants>>();
    for (const variant of db.getProductVariants()) {
      const list = variantsByProduct.get(variant.product_id);
      if (list) list.push(variant);
      else variantsByProduct.set(variant.product_id, [variant]);
    }
    const groupsById = new Map<string, CustomizationGroup>();
    for (const group of db.getCustomizationGroups()) {
      groupsById.set(group.id, group);
    }

    if (search && typeof search === 'string' && search.trim()) {
      const term = search.toLowerCase().trim();
      products = products.filter(p => {
        const variants = variantsByProduct.get(p.id) || [];
        const skuMatch = variants.some(v => (v.sku || '').toLowerCase().includes(term));
        return (
          p.name_en.toLowerCase().includes(term) ||
          p.name_bn.toLowerCase().includes(term) ||
          p.description_en.toLowerCase().includes(term) ||
          p.description_bn.toLowerCase().includes(term) ||
          p.category.toLowerCase().includes(term) ||
          p.fabric_description.toLowerCase().includes(term) ||
          skuMatch
        );
      });
    }

    let hydrated = products.map(p =>
      hydrateProductWithLookup(p, imagesByProduct, variantsByProduct, groupsById)
    );

    if (minPrice) {
      const min = Number(minPrice);
      if (!isNaN(min)) {
        hydrated = hydrated.filter(p => (p.sale_price ?? p.base_price) >= min);
      }
    }

    if (maxPrice) {
      const max = Number(maxPrice);
      if (!isNaN(max)) {
        hydrated = hydrated.filter(p => (p.sale_price ?? p.base_price) <= max);
      }
    }

    if (size && typeof size === 'string') {
      const targetSize = size.trim().toLowerCase();
      const matchesCompositeSize = (vSize: string) => {
        const v = (vSize || '').toLowerCase().trim();
        if (v === targetSize) return true;
        if (targetSize === 'free / standard') return v.includes('standard') || v.includes('free');
        if (targetSize === 'kids') return v.includes('yr') || v.includes('kid');
        if (/^\d+$/.test(targetSize)) {
          if (v.includes('yr')) return false;
          const targetNum = parseInt(targetSize, 10);
          if (new RegExp(`(^|[^\\d])${targetSize}([^\\d]|$)`).test(v)) return true;
          const range = v.match(/(\d+)\s*-\s*(\d+)/);
          if (range && targetNum >= parseInt(range[1], 10) && targetNum <= parseInt(range[2], 10)) return true;
          return false;
        }
        const escaped = targetSize.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        return new RegExp(`(^|[\\s(/-])${escaped}($|[\\s)/-])`, 'i').test(v);
      };
      hydrated = hydrated.filter(p =>
        Array.isArray(p.variants) && p.variants.length > 0
          ? p.variants.some(v => matchesCompositeSize(v.size) && (v.stock_quantity - (v.reserved_quantity || 0)) > 0)
          : p.available_sizes?.some(s => matchesCompositeSize(s))
      );
    }

    if (color && typeof color === 'string') {
      hydrated = hydrated.filter(p => p.available_colors?.some(c => c.name.toLowerCase() === color.toLowerCase()));
    }

    const stockParam = in_stock ?? inStock;
    if (stockParam === 'true' || stockParam === '1') {
      hydrated = hydrated.filter(p => (p.total_stock ?? 0) > 0);
    }

    // Sorting
    switch (sort) {
      case 'price_asc':
        hydrated.sort((a, b) => (a.sale_price ?? a.base_price) - (b.sale_price ?? b.base_price));
        break;
      case 'price_desc':
        hydrated.sort((a, b) => (b.sale_price ?? b.base_price) - (a.sale_price ?? a.base_price));
        break;
      case 'rating':
        hydrated.sort((a, b) => b.rating - a.rating);
        break;
      case 'newest':
        hydrated.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
        break;
      case 'featured':
      default:
        hydrated.sort((a, b) => (b.featured ? 1 : 0) - (a.featured ? 1 : 0));
        break;
    }

    const { page, limit } = parsePaginationParams(req.query as Record<string, any>, {
      defaultLimit: 100,
      maxLimit: 100,
    });
    const paged = paginateArray(hydrated, page, limit);

    res.setHeader('Cache-Control', 'public, max-age=15, stale-while-revalidate=45');
    res.json({
      success: true,
      total: paged.meta.total,
      meta: paged.meta,
      data: paged.items,
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message || 'Failed to fetch products' });
  }
});

// 3. GET /api/ready-made/products/:slug
router.get('/products/:slug', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
  try {
    const { slug } = req.params;
    const product = db.getReadyMadeProducts().find(p => p.slug === slug || p.id === slug);
    const isPrivileged = req.user?.role === 'admin' || req.user?.role === 'staff';

    if (!product || (product.status !== 'published' && !isPrivileged)) {
      return res.status(404).json({ success: false, message: 'Product not found' });
    }

    const hydrated = hydrateProduct(product);
    res.json({ success: true, data: hydrated, isDraftPreview: product.status !== 'published' });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// 4. GET /api/ready-made/products/:slug/related
router.get('/products/:slug/related', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
  try {
    const { slug } = req.params;
    const current = db.getReadyMadeProducts().find(p => p.slug === slug || p.id === slug);
    const isPrivileged = req.user?.role === 'admin' || req.user?.role === 'staff';

    if (!current || (current.status !== 'published' && !isPrivileged)) {
      return res.status(404).json({ success: false, message: 'Product not found' });
    }

    const currentDept = resolveDepartment(current.department);
    const related = db.getReadyMadeProducts()
      .filter(
        p =>
          p.id !== current.id &&
          p.status === 'published' &&
          resolveDepartment(p.department) === currentDept &&
          (p.category_slug === current.category_slug || p.featured)
      )
      .slice(0, 4)
      .map(p => hydrateProduct(p));

    res.json({ success: true, data: related });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// 6. GET & POST /api/ready-made/coupons/validate
export function handleCouponValidation(req: Request, res: Response) {
  try {
    const rawCode = req.method === 'POST' ? req.body?.code ?? req.query?.code : req.query?.code;
    const rawAmount =
      req.method === 'POST'
        ? req.body?.subtotal ?? req.body?.amount ?? req.query?.subtotal ?? req.query?.amount
        : req.query?.amount ?? req.query?.subtotal;

    if (!rawCode || typeof rawCode !== 'string' || !rawCode.trim()) {
      return res.status(400).json({
        success: false,
        code: 'COUPON_REQUIRED',
        message: 'Please enter a coupon code.',
        messageBn: 'অনুগ্রহ করে একটি কুপন কোড লিখুন।',
      });
    }

    const normalizedCode = rawCode.trim().toUpperCase();
    const orderAmount = Math.max(0, Number(rawAmount) || 0);
    const coupon = db.getCoupons().find((c) => c.code.toUpperCase() === normalizedCode);

    const isExpired = Boolean(coupon?.expires_at && new Date(coupon.expires_at) < new Date());
    const isLimitReached = Boolean(
      coupon && (coupon as any).usage_limit && ((coupon as any).used_count || 0) >= (coupon as any).usage_limit
    );

    // Return ONE generic message for invalid, inactive, expired, or usage-limit-reached codes
    // so attackers cannot probe or enumerate coupon validity/expiry status.
    if (!coupon || !coupon.active || isExpired || isLimitReached) {
      return res.status(400).json({
        success: false,
        code: 'COUPON_NOT_ACCEPTED',
        message: 'This coupon code was not accepted.',
        messageBn: 'এই কুপন কোডটি গ্রহণ করা হয়নি।',
      });
    }

    const minOrderAmount = Number(coupon.min_order_amount) || 0;
    if (orderAmount < minOrderAmount) {
      const remaining = Math.max(1, Math.ceil(minOrderAmount - orderAmount));
      return res.status(400).json({
        success: false,
        code: 'COUPON_MIN_NOT_MET',
        basis: 'subtotal',
        current_subtotal: orderAmount,
        min_order_amount: minOrderAmount,
        remaining_amount: remaining,
        message: `Minimum item subtotal of ৳${minOrderAmount} (excluding delivery fee) is required for "${coupon.code}". Current subtotal: ৳${orderAmount}. Add ৳${remaining} more in items to apply.`,
        messageBn: `"${coupon.code}" কুপন ব্যবহার করতে ডেলিভারি ফি ছাড়া ন্যূনতম ৳${minOrderAmount} পণ্যের সাবটোটাল প্রয়োজন (বর্তমান সাবটোটাল: ৳${orderAmount})। আরও ৳${remaining} মূল্যের পণ্য যোগ করুন।`,
      });
    }

    let discount = 0;
    if (coupon.discount_type === 'percentage') {
      discount = Math.round((orderAmount * coupon.discount_value) / 100);
      if (coupon.max_discount && discount > coupon.max_discount) {
        discount = coupon.max_discount;
      }
    } else {
      discount = coupon.discount_value;
    }
    discount = Math.max(0, Math.min(orderAmount, discount));

    const labelEn =
      coupon.discount_type === 'percentage'
        ? `${coupon.discount_value}% off${coupon.max_discount ? ` (up to ৳${coupon.max_discount})` : ''}`
        : `৳${coupon.discount_value} flat discount`;
    const labelBn =
      coupon.discount_type === 'percentage'
        ? `${coupon.discount_value}% ছাড়${coupon.max_discount ? ` (সর্বোচ্চ ৳${coupon.max_discount})` : ''}`
        : `৳${coupon.discount_value} ফ্ল্যাট ছাড়`;

    return res.json({
      success: true,
      valid: true,
      discount,
      code: coupon.code,
      message: `Coupon "${coupon.code}" applied (${labelEn}) — you save ৳${discount}.`,
      messageBn: `"${coupon.code}" কুপন প্রয়োগ হয়েছে (${labelBn}) — ৳${discount} ছাড় পেলেন।`,
      data: {
        code: coupon.code,
        discount_type: coupon.discount_type,
        discount_value: coupon.discount_value,
        discount_amount: discount,
        min_order_amount: minOrderAmount,
        max_discount: coupon.max_discount,
        label_en: labelEn,
        label_bn: labelBn,
      },
    });
  } catch (error: any) {
    console.error('Coupon validation error:', error);
    return res.status(500).json({
      success: false,
      code: 'COUPON_ERROR',
      message: 'Could not verify coupon right now. Please try again.',
      messageBn: 'এই মুহূর্তে কুপন যাচাই করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।',
    });
  }
}

router.get('/coupons/validate', couponRateLimiter, handleCouponValidation);
router.post('/coupons/validate', couponRateLimiter, handleCouponValidation);

// 7. POST /api/ready-made/orders (Place ready-made or unified mixed cart order)
router.post('/orders', optionalAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const {
      customer_name,
      customer_phone,
      customer_email,
      delivery_address,
      district,
      thana,
      area,
      free_pickup_zone_id,
      oxygen_zone_id,
      customer_lat,
      customer_lng,
      pin_quality,
      pin_warning_note,
      location_selection_mode,
      map_fallback_accepted,
      mapFallbackAccepted,
      delivery_method,
      delivery_preference,
      pickup_schedule,
      payment_method,
      advance_option,
      items,
      coupon_code,
      notes
    } = req.body;

    if (!customer_name || !customer_phone || !delivery_address || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ success: false, message: 'Missing required customer or item information' });
    }

    const cleanName = String(customer_name).trim();
    const rawPhoneStr = String(customer_phone)
      .replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d)))
      .replace(/[\s\-()]/g, '')
      .trim();
    const cleanPhone = rawPhoneStr.replace(/^\+?88(?=01[3-9]\d{8}$)/, '');
    const cleanDeliveryAddress = String(delivery_address).trim();
    const cleanThana = thana ? String(thana).trim() : '';
    if (!cleanName || !cleanPhone || cleanDeliveryAddress.length < 4) {
      return res.status(400).json({ success: false, message: 'Please provide valid customer name, phone, and delivery address.' });
    }

    // Idempotency guard to prevent duplicate orders & double stock deduction on rapid double-click
    const idempotencyKey =
      (typeof req.body.idempotency_key === 'string' && req.body.idempotency_key.trim()) ||
      (typeof req.body.idempotencyKey === 'string' && req.body.idempotencyKey.trim()) ||
      (typeof req.headers['idempotency-key'] === 'string' && req.headers['idempotency-key'].trim()) ||
      '';
    if (idempotencyKey) {
      const existingOrder = db.getReadyMadeOrders().find((o: any) => o.idempotency_key === idempotencyKey);
      if (existingOrder) {
        return res.status(200).json({
          success: true,
          message: 'Order already created (idempotent)',
          data: stripPublicOrderCosts(existingOrder)
        });
      }
    }

    const settings = db.getData().settings;
    const products = db.getReadyMadeProducts();
    const variants = db.getProductVariants();
    const rmCustomGroups = db.getCustomizationGroups();
    const garmentsCatalog = db.getGarmentsCatalog();
    const fabrics = db.getFabricsCatalog();

    // Strictly validate delivery District & Thana against Bangladesh's 64-district catalog
    const deliveryGeoCheck = validateDistrictAndThana({
      district: district ? String(district).trim() : '',
      thana: cleanThana,
      localZoneId:
        free_pickup_zone_id
          ? String(free_pickup_zone_id).trim()
          : oxygen_zone_id
          ? String(oxygen_zone_id).trim()
          : undefined,
      configuredZones: settings.freePickupZones,
    });
    if (!deliveryGeoCheck.ok || !deliveryGeoCheck.district || !deliveryGeoCheck.thana) {
      return res.status(400).json({
        success: false,
        code: deliveryGeoCheck.code || 'THANA_REQUIRED',
        message: deliveryGeoCheck.errorEn || 'Please select a valid District and Thana / Upazila.',
        messageBn: deliveryGeoCheck.errorBn || 'অনুগ্রহ করে সঠিক জেলা এবং থানা / উপজেলা নির্বাচন করুন।',
        error: deliveryGeoCheck.errorEn || 'Please select a valid District and Thana / Upazila.',
        errorBn: deliveryGeoCheck.errorBn || 'অনুগ্রহ করে সঠিক জেলা এবং থানা / উপজেলা নির্বাচন করুন।',
      });
    }
    const canonicalDistrictName = deliveryGeoCheck.district.nameEn;
    const canonicalThanaId = deliveryGeoCheck.thana.id;
    const canonicalThanaNameEn = deliveryGeoCheck.thana.nameEn;

    // Build authoritative option lookup for ready-made customizations
    const rmOptionDeltaById = new Map<string, number>();
    rmCustomGroups.forEach(group => {
      (group.options || []).forEach(opt => {
        if (opt.id) rmOptionDeltaById.set(opt.id, Number(opt.price_adjustment) || 0);
      });
    });

    let sanitizedPickupSchedule: {
      pickupDate: string;
      pickupSlot: 'morning' | 'afternoon' | 'evening';
      differentPickupAddress: boolean;
      pickupDistrict: string;
      pickupThana: string;
      pickupArea: string;
      pickupZoneId?: string;
      pickupAddress: string;
    } | null = null;

    if (pickup_schedule && typeof pickup_schedule === 'object') {
      const isDiffPickup = Boolean(pickup_schedule.differentPickupAddress);
      let resolvedPickupDist = canonicalDistrictName;
      let resolvedPickupThana = canonicalThanaId;
      let resolvedPickupArea = String(pickup_schedule.pickupArea || area || canonicalThanaNameEn).trim();

      if (isDiffPickup) {
        const pickupGeoCheck = validateDistrictAndThana({
          district: String(pickup_schedule.pickupDistrict || '').trim(),
          thana: String(pickup_schedule.pickupThana || '').trim(),
          localZoneId: pickup_schedule.pickupZoneId ? String(pickup_schedule.pickupZoneId).trim() : undefined,
          configuredZones: settings.freePickupZones,
        });
        if (!pickupGeoCheck.ok || !pickupGeoCheck.district || !pickupGeoCheck.thana) {
          return res.status(400).json({
            success: false,
            code: pickupGeoCheck.code || 'THANA_REQUIRED',
            message: pickupGeoCheck.errorEn || 'Please select a valid Pickup District and Thana / Upazila.',
            messageBn: pickupGeoCheck.errorBn || 'অনুগ্রহ করে পিকআপের সঠিক জেলা এবং থানা / উপজেলা নির্বাচন করুন।',
            error: pickupGeoCheck.errorEn || 'Please select a valid Pickup District and Thana / Upazila.',
            errorBn: pickupGeoCheck.errorBn || 'অনুগ্রহ করে পিকআপের সঠিক জেলা এবং থানা / উপজেলা নির্বাচন করুন।',
          });
        }
        resolvedPickupDist = pickupGeoCheck.district.nameEn;
        resolvedPickupThana = pickupGeoCheck.thana.id;
        if (!resolvedPickupArea) resolvedPickupArea = pickupGeoCheck.thana.nameEn;
      }

      const rawPickupDateStr = pickup_schedule.pickupDate ? String(pickup_schedule.pickupDate).slice(0, 20) : '';
      if (rawPickupDateStr) {
        const pickupDateCheck = validatePickupDateNotPast(rawPickupDateStr);
        if (!pickupDateCheck.valid) {
          return res.status(400).json({
            success: false,
            code: 'PAST_PICKUP_DATE',
            message: pickupDateCheck.errorEn,
            messageBn: pickupDateCheck.errorBn,
            error: pickupDateCheck.errorEn,
            errorBn: pickupDateCheck.errorBn,
          });
        }
      }

      sanitizedPickupSchedule = {
        pickupDate: rawPickupDateStr || new Date(Date.now() + 86400000).toISOString().split('T')[0],
        pickupSlot: (['morning', 'afternoon', 'evening'].includes(pickup_schedule.pickupSlot)
          ? pickup_schedule.pickupSlot
          : 'morning') as 'morning' | 'afternoon' | 'evening',
        differentPickupAddress: isDiffPickup,
        pickupDistrict: resolvedPickupDist,
        pickupThana: resolvedPickupThana,
        pickupArea: resolvedPickupArea,
        pickupZoneId: pickup_schedule.pickupZoneId ? String(pickup_schedule.pickupZoneId).trim() : oxygen_zone_id,
        pickupAddress: String(pickup_schedule.pickupAddress || cleanDeliveryAddress).trim()
      };
    }

    // Enforce Admin disabled service areas (Districts, Thanas/Upazilas, Local Zones)
    const rawOrderLat = sanitizeCoordinate(customer_lat, -90, 90);
    const rawOrderLng = sanitizeCoordinate(customer_lng, -180, 180);
    const deliveryAreaAvailability = evaluateAreaServiceability(
      {
        district: canonicalDistrictName,
        thana: canonicalThanaId,
        area: area ? String(area).trim() : canonicalThanaNameEn,
        localZoneId: free_pickup_zone_id
          ? String(free_pickup_zone_id).trim()
          : oxygen_zone_id
          ? String(oxygen_zone_id).trim()
          : '',
        lat: rawOrderLat,
        lng: rawOrderLng,
      },
      settings
    );
    if (!deliveryAreaAvailability.allowed) {
      return res.status(400).json({
        success: false,
        code: 'AREA_SERVICE_DISABLED',
        message: deliveryAreaAvailability.messageEn,
        messageBn: deliveryAreaAvailability.messageBn,
        error: deliveryAreaAvailability.messageEn,
        errorBn: deliveryAreaAvailability.messageBn,
        reasonType: deliveryAreaAvailability.reasonType,
        blockedAreaEn: deliveryAreaAvailability.areaLabelEn,
        blockedAreaBn: deliveryAreaAvailability.areaLabelBn,
      });
    }

    if (sanitizedPickupSchedule) {
      const rawPickupSchedLat = sanitizeCoordinate(pickup_schedule?.pickupLat, -90, 90);
      const rawPickupSchedLng = sanitizeCoordinate(pickup_schedule?.pickupLng, -180, 180);
      const pickupAreaAvailability = evaluateAreaServiceability(
        {
          district: sanitizedPickupSchedule.pickupDistrict,
          thana: sanitizedPickupSchedule.pickupThana,
          area: sanitizedPickupSchedule.pickupArea,
          localZoneId: sanitizedPickupSchedule.pickupZoneId || '',
          lat: rawPickupSchedLat,
          lng: rawPickupSchedLng,
        },
        settings
      );
      if (!pickupAreaAvailability.allowed) {
        return res.status(400).json({
          success: false,
          code: 'AREA_SERVICE_DISABLED',
          message: pickupAreaAvailability.messageEn,
          messageBn: pickupAreaAvailability.messageBn,
          error: pickupAreaAvailability.messageEn,
          errorBn: pickupAreaAvailability.messageBn,
          reasonType: pickupAreaAvailability.reasonType,
          blockedAreaEn: pickupAreaAvailability.areaLabelEn,
          blockedAreaBn: pickupAreaAvailability.areaLabelBn,
        });
      }
    }

    // 1. Aggregate stock checks, pickup zone eligibility, and authoritative server-side pricing
    const requestedVariantQty = new Map<string, number>();
    const requestedFabricGaz = new Map<string, number>();
    let requiresHomePickup = false;

    const computedItems: ReadyMadeOrderItem[] = [];
    const costLockedAt = new Date().toISOString();
    let subtotal = 0;
    let customization_total = 0;

    for (let idx = 0; idx < items.length; idx++) {
      const item = items[idx];
      const qty = Math.floor(Number(item?.quantity) || 0);
      if (qty < 1 || qty > 50) {
        return res.status(400).json({
          success: false,
          message: 'Each item quantity must be between 1 and 50.'
        });
      }

      const isTailored =
        item.item_type === 'tailored' ||
        Boolean(item.tailor_details) ||
        String(item.variant_id || '').startsWith('tailored-') ||
        String(item.variant_id || '').startsWith('tailor-');
      const isFabricOnly =
        !isTailored &&
        (item.item_type === 'fabric' ||
          item.category === 'fabric' ||
          String(item.variant_id || '').startsWith('fabric-'));

      if (isTailored) {
        const tDetails: any = item.tailor_details || {};
        const fDetails: any = item.fabric_details || {};
        const fabSourceRaw = tDetails.fabricSource || fDetails.fabricSource || 'shop_fabric';
        const isOwnFabric = fabSourceRaw === 'customer_provided' || fabSourceRaw === 'customer_own';
        const isSamplePickup =
          tDetails.measurementMethod === 'reference_sample' &&
          tDetails.referenceClothDetails?.pickupMode !== 'photo_only';

        if (isOwnFabric || isSamplePickup) {
          requiresHomePickup = true;
        }

        const garmentId = tDetails.garmentId || item.product_id;
        const garment = garmentsCatalog.find((g: any) => g.id === garmentId);
        if (!garment) {
          return res.status(400).json({
            success: false,
            message: `Tailoring garment "${item.product_name_en || garmentId}" is no longer available.`
          });
        }

        const basePrice = Math.max(0, Number(garment.basePrice) || 0);
        const needLining = Boolean(tDetails.needLiningAstra);
        const liningFee = needLining ? 150 : 0;

        // Authoritative garment customization deltas
        let garmentCustomDelta = 0;
        const selectedCustoms = tDetails.selectedCustomizations && typeof tDetails.selectedCustomizations === 'object'
          ? tDetails.selectedCustomizations
          : {};
        (garment.customizationGroups || []).forEach((grp: any) => {
          const chosenOptId = selectedCustoms[grp.id];
          if (chosenOptId) {
            const matchedOpt = (grp.options || []).find((o: any) => o.id === chosenOptId);
            if (matchedOpt) {
              garmentCustomDelta += Number(matchedOpt.priceDelta) || 0;
            }
          }
        });
        const monogramFee =
          tDetails.stitchingSpecs?.hasMonogram && String(tDetails.stitchingSpecs?.monogramText || '').trim()
            ? 80
            : 0;
        const authoritativeCustomTotal = garmentCustomDelta + monogramFee;

        // Authoritative store fabric pricing & aggregated stock tracking
        const shopFabId = tDetails.selectedShopFabricId || tDetails.fabricId || fDetails.fabricId;
        const rawGaz = Number(tDetails.lengthGaz || fDetails.gaz || fDetails.yards || garment.recommendedFabricGaz || 2.5);
        const lengthGaz = Math.max(0.5, Math.min(20, isNaN(rawGaz) ? 2.5 : rawGaz));
        let fabricCost = 0;
        let matchedShopFab: any = null;

        if (!isOwnFabric) {
          if (!shopFabId) {
            return res.status(400).json({
              success: false,
              message: `Please select a valid store fabric for ${garment.nameEn}.`
            });
          }
          matchedShopFab = fabrics.find((f: any) => f.id === shopFabId);
          if (!matchedShopFab) {
            return res.status(400).json({
              success: false,
              message: `Selected fabric for ${garment.nameEn} was not found.`
            });
          }
          const totalGazForItem = Number((lengthGaz * qty).toFixed(2));
          requestedFabricGaz.set(
            matchedShopFab.id,
            Number(((requestedFabricGaz.get(matchedShopFab.id) || 0) + totalGazForItem).toFixed(2))
          );
          fabricCost = Math.round(lengthGaz * Math.max(0, Number(matchedShopFab.pricePerGaz) || 0));
        }

        const authoritativeUnitPrice = basePrice + fabricCost + liningFee;
        const clampedUnitWithCustom = Math.max(0, authoritativeUnitPrice + authoritativeCustomTotal);
        const lineTotal = clampedUnitWithCustom * qty;
        subtotal += authoritativeUnitPrice * qty;
        customization_total += (clampedUnitWithCustom - authoritativeUnitPrice) * qty;

        const tailoredFabBreakdown = !isOwnFabric && matchedShopFab
          ? getFabricUnitCostBreakdown(matchedShopFab)
          : null;
        const tailoredUnitCost = tailoredFabBreakdown
          ? roundMoney(tailoredFabBreakdown.totalUnitCostPerGaz * lengthGaz)
          : 0;
        const tailoredLineCostTotal = roundMoney(tailoredUnitCost * qty);

        computedItems.push({
          id: `rm-item-${Date.now()}-${idx + 1}`,
          order_id: '',
          item_type: 'tailored',
          product_id: garment.id,
          variant_id: item.variant_id || `tailor-${garment.id}-${idx + 1}`,
          sku: item.sku || `CUSTOM-${String(garment.id).toUpperCase()}`,
          product_name_en: garment.nameEn || item.product_name_en,
          product_name_bn: garment.nameBn || item.product_name_bn || garment.nameEn,
          product_image: (matchedShopFab?.image || garment.image || item.product_image || '/images/garments/panjabi-kurta.jpg'),
          selected_size: item.selected_size || 'Custom Fit',
          selected_color: matchedShopFab?.colorName || tDetails.colorName || (isOwnFabric ? 'Own Fabric' : 'Atelier Fabric'),
          selected_options: Array.isArray(item.selected_options) ? item.selected_options : [],
          quantity: qty,
          unit_price: authoritativeUnitPrice,
          customization_total: authoritativeCustomTotal,
          total_price: lineTotal,
          unit_cost: tailoredUnitCost,
          line_cost_total: tailoredLineCostTotal,
          ...(tailoredFabBreakdown
            ? {
                unit_cost_breakdown: {
                  buying_cost: roundMoney(tailoredFabBreakdown.buyingCostPerGaz * lengthGaz),
                  transport_cost: roundMoney(tailoredFabBreakdown.transportCostPerGaz * lengthGaz),
                  packaging_cost: roundMoney(tailoredFabBreakdown.packagingCostPerGaz * lengthGaz),
                  other_cost: roundMoney(tailoredFabBreakdown.otherCostPerGaz * lengthGaz),
                  total_unit_cost: tailoredUnitCost,
                },
              }
            : {}),
          cost_locked_at: costLockedAt,
          fabric_details: item.fabric_details,
          tailor_details: {
            ...tDetails,
            garmentId: garment.id,
            garmentNameEn: garment.nameEn,
            garmentNameBn: garment.nameBn,
            gender: tDetails.gender || garment.gender || 'men',
            fabricSource: isOwnFabric ? 'customer_provided' : 'shop_fabric',
            fabricId: matchedShopFab?.id,
            selectedShopFabricId: matchedShopFab?.id,
            fabricName: matchedShopFab ? `${matchedShopFab.nameEn} (${lengthGaz} Gaz)` : 'Customer-Provided Fabric',
            fabricNameBn: matchedShopFab ? `${matchedShopFab.nameBn} (${lengthGaz} গজ)` : 'গ্রাহকের নিজস্ব কাপড়',
            fabricType: matchedShopFab?.nameEn || tDetails.fabricType || 'Own Fabric',
            colorName: matchedShopFab?.colorName || tDetails.colorName || 'Own Cloth',
            lengthGaz,
            fabricPricePerGaz: matchedShopFab ? Number(matchedShopFab.pricePerGaz) || 0 : 0,
            fabricCost,
            stitchingBasePrice: basePrice,
            customizationTotal: authoritativeCustomTotal,
            liningFee,
            needLiningAstra: needLining,
            selectedSizePreset: tDetails.selectedSizePreset || tDetails.sizePreset
          }
        });
        continue;
      }

      if (isFabricOnly) {
        const fabId = item.fabric_details?.fabricId || item.product_id;
        const fab = fabrics.find((f: any) => f.id === fabId);
        if (!fab) {
          return res.status(400).json({
            success: false,
            message: `Selected fabric "${item.product_name_en || fabId}" was not found.`
          });
        }
        const yards = Math.max(0.5, Math.min(30, Number(item.fabric_details?.gaz || item.fabric_details?.yards) || 2.5));
        const reqGaz = Number((yards * qty).toFixed(2));
        requestedFabricGaz.set(fab.id, Number(((requestedFabricGaz.get(fab.id) || 0) + reqGaz).toFixed(2)));

        const unit = Math.round(yards * Math.max(0, Number(fab.pricePerGaz) || 0));
        const lineTotal = unit * qty;
        subtotal += lineTotal;

        const fabCostBreakdown = getFabricUnitCostBreakdown(fab);
        const fabUnitCost = roundMoney(fabCostBreakdown.totalUnitCostPerGaz * yards);
        const fabLineCostTotal = roundMoney(fabUnitCost * qty);

        computedItems.push({
          id: `rm-item-${Date.now()}-${idx + 1}`,
          order_id: '',
          item_type: 'fabric',
          product_id: fab.id,
          variant_id: item.variant_id || `fabric-${fab.id}`,
          sku: item.sku || fab.sku || fab.id,
          product_name_en: fab.nameEn,
          product_name_bn: fab.nameBn || fab.nameEn,
          product_image: fab.image || item.product_image || '/images/ready-made/panjabi-front.jpg',
          selected_size: `${yards} Gaz`,
          selected_color: fab.colorName || item.selected_color || 'Standard',
          selected_options: [],
          quantity: qty,
          unit_price: unit,
          customization_total: 0,
          total_price: lineTotal,
          unit_cost: fabUnitCost,
          line_cost_total: fabLineCostTotal,
          unit_cost_breakdown: {
            buying_cost: roundMoney(fabCostBreakdown.buyingCostPerGaz * yards),
            transport_cost: roundMoney(fabCostBreakdown.transportCostPerGaz * yards),
            packaging_cost: roundMoney(fabCostBreakdown.packagingCostPerGaz * yards),
            other_cost: roundMoney(fabCostBreakdown.otherCostPerGaz * yards),
            total_unit_cost: fabUnitCost,
          },
          cost_locked_at: costLockedAt,
          fabric_details: {
            ...item.fabric_details,
            fabricId: fab.id,
            gaz: yards,
            yards
          }
        });
        continue;
      }

      // Ready-Made Item: look up authoritative product & variant
      const variant = variants.find(v => v.id === item.variant_id);
      if (!variant || !variant.active) {
        return res.status(400).json({
          success: false,
          message: `Product variant ${item.sku || item.product_name_en || ''} is unavailable.`
        });
      }
      const product = products.find(p => p.id === variant.product_id);
      if (!product || product.status !== 'published') {
        return res.status(400).json({
          success: false,
          message: `Product "${item.product_name_en || variant.product_id}" is no longer available.`
        });
      }

      requestedVariantQty.set(variant.id, (requestedVariantQty.get(variant.id) || 0) + qty);

      const unit = Math.max(0, (product.sale_price ?? product.base_price) + (variant.price_adjustment || 0));
      let customTotal = 0;
      const sanitizedOptions = Array.isArray(item.selected_options)
        ? item.selected_options.map((opt: any) => {
            const authDelta = opt?.option_id && rmOptionDeltaById.has(opt.option_id)
              ? rmOptionDeltaById.get(opt.option_id)!
              : 0;
            customTotal += Math.max(0, authDelta);
            return {
              ...opt,
              price_adjustment: Math.max(0, authDelta)
            };
          })
        : [];

      const lineTotal = (unit + customTotal) * qty;
      subtotal += unit * qty;
      customization_total += customTotal * qty;

      const productDept = resolveDepartment(product.department);
      const defaultProductImg =
        productDept === 'accessories'
          ? '/images/accessories/wallet.jpg'
          : '/images/ready-made/panjabi-front.jpg';

      const prodCost = getProductUnitCostBreakdown(product);
      const rmUnitCost = prodCost.total_unit_cost;
      const rmLineCostTotal = roundMoney(rmUnitCost * qty);

      const resolvedVariantImg =
        variant.image_url ||
        (variant.image_id
          ? db.getProductImages().find(img => img.id === variant.image_id)?.image_url
          : undefined);

      computedItems.push({
        id: `rm-item-${Date.now()}-${idx + 1}`,
        order_id: '',
        item_type: 'ready_made',
        department: productDept,
        product_id: product.id,
        variant_id: variant.id,
        sku: variant.sku,
        product_name_en: product.name_en,
        product_name_bn: product.name_bn || product.name_en,
        product_image: resolvedVariantImg || item.product_image || product.primary_image || defaultProductImg,
        selected_size: variant.size,
        selected_color: variant.color,
        selected_options: sanitizedOptions,
        quantity: qty,
        unit_price: unit,
        customization_total: customTotal,
        total_price: lineTotal,
        unit_cost: rmUnitCost,
        line_cost_total: rmLineCostTotal,
        unit_cost_breakdown: {
          buying_cost: prodCost.buying_cost,
          transport_cost: prodCost.transport_cost,
          packaging_cost: prodCost.packaging_cost,
          other_cost: prodCost.other_cost,
          total_unit_cost: prodCost.total_unit_cost,
        },
        cost_locked_at: costLockedAt
      });
    }

    // 2. Validate aggregated Ready-Made variant stock across all cart rows (accounting for reserved stock)
    for (const [variantId, totalQty] of requestedVariantQty.entries()) {
      const variant = variants.find(v => v.id === variantId);
      const availableStock = variant
        ? Math.max(0, variant.stock_quantity - (variant.reserved_quantity || 0))
        : 0;
      if (!variant || availableStock < totalQty) {
        const prod = variant ? products.find(p => p.id === variant.product_id) : null;
        return res.status(400).json({
          success: false,
          message: `Insufficient stock available for ${prod?.name_en || 'selected item'} (${variant?.size || ''}, ${variant?.color || ''}). Available: ${availableStock}.`
        });
      }
    }

    // 3. Validate aggregated Store Fabric yardage across all tailored/fabric rows
    for (const [fabId, totalGaz] of requestedFabricGaz.entries()) {
      const fab = fabrics.find((f: any) => f.id === fabId);
      if (!fab || !fab.inStock || (typeof fab.stockGaz === 'number' && fab.stockGaz < totalGaz)) {
        return res.status(400).json({
          success: false,
          message: `Insufficient fabric yardage available for ${fab?.nameEn || 'selected fabric'}. Available: ${fab?.stockGaz ?? 0} Gaz, Requested: ${totalGaz} Gaz.`
        });
      }
    }

    let safeCustomerLat = sanitizeCoordinate(customer_lat, -90, 90);
    let safeCustomerLng = sanitizeCoordinate(customer_lng, -180, 180);
    let fallbackUsedForRmOrder = false;

    const mapFallbackRequested = Boolean(map_fallback_accepted || mapFallbackAccepted);
    const mapFallbackVerified = Boolean(
      mapFallbackRequested && isMapsFallbackActiveForRequest(req, settings)
    );
    const manualAreaSelected =
      String(location_selection_mode || '').toLowerCase() === 'manual' &&
      Boolean(canonicalDistrictName && canonicalThanaId);

    if (safeCustomerLat === undefined || safeCustomerLng === undefined) {
      if (mapFallbackVerified) {
        const derivedCoords = getCoordinatesForBangladeshSelection({
          district: canonicalDistrictName,
          thana: canonicalThanaId,
          freePickupZoneId:
            typeof free_pickup_zone_id === 'string' && free_pickup_zone_id.trim()
              ? free_pickup_zone_id.trim()
              : typeof oxygen_zone_id === 'string' && oxygen_zone_id.trim()
              ? oxygen_zone_id.trim()
              : undefined,
          configuredZones: settings.freePickupZones,
        }) || {
          lat: typeof settings.shopLat === 'number' ? settings.shopLat : 22.3918,
          lng: typeof settings.shopLng === 'number' ? settings.shopLng : 91.8215,
        };
        safeCustomerLat = Number(derivedCoords.lat.toFixed(6));
        safeCustomerLng = Number(derivedCoords.lng.toFixed(6));
        fallbackUsedForRmOrder = true;
      } else if (!manualAreaSelected) {
        return res.status(400).json({
          success: false,
          message: 'Please drop a pin on the map or select your Thana / Area before confirming your order.',
          messageBn: 'অর্ডার নিশ্চিত করার আগে অনুগ্রহ করে ম্যাপে পিন দিন অথবা আপনার থানা / এলাকা নির্বাচন করুন।',
          code: 'DELIVERY_LOCATION_REQUIRED',
        });
      }
    }

    if (safeCustomerLat !== undefined && safeCustomerLng !== undefined) {
      if (!isPointInsideBangladesh(safeCustomerLat, safeCustomerLng)) {
        return res.status(400).json({
          success: false,
          message: 'Delivery is only available within Bangladesh. Please pin a location inside Bangladesh.',
          code: 'OUTSIDE_BANGLADESH',
        });
      }
      const rmPinReachability = await verifyPinReachabilityOnServer(safeCustomerLat, safeCustomerLng, {
        ip: extractClientIp(req),
      });
      if (rmPinReachability.status === 'blocked') {
        return res.status(400).json({
          success: false,
          message: rmPinReachability.messageEn,
          messageBn: rmPinReachability.messageBn,
          code: 'UNDELIVERABLE_LOCATION',
          reasonCode: rmPinReachability.reasonCode,
          zoneNameEn: rmPinReachability.zoneNameEn,
          zoneNameBn: rmPinReachability.zoneNameBn,
          roadSnapDistanceMeters: rmPinReachability.roadSnapDistanceMeters,
          suggestedRoadPoint: rmPinReachability.suggestedRoadPoint || null,
        });
      }
    }

    // Enforce Admin district-level Cash on Delivery (COD) availability
    const requestedPaymentMethod = String(payment_method || 'cod').toLowerCase();
    if (requestedPaymentMethod === 'cod') {
      const codCheck = evaluateCodEligibility(district, settings.codAllowedDistricts);
      if (!codCheck.allowed) {
        return res.status(400).json({
          success: false,
          message: codCheck.messageEn,
          messageBn: codCheck.messageBn,
          code: 'COD_NOT_AVAILABLE_FOR_DISTRICT',
          district: codCheck.districtNameEn,
        });
      }
    }
    const cleanFreePickupZoneId =
      typeof free_pickup_zone_id === 'string' && free_pickup_zone_id.trim()
        ? free_pickup_zone_id.trim()
        : undefined;
    const cleanOxygenZoneId =
      typeof oxygen_zone_id === 'string' && oxygen_zone_id.trim()
        ? oxygen_zone_id.trim()
        : undefined;

    // 4. Validate Home Pickup Eligibility against active pickup address (only when own fabric or sample pickup is required)
    const activePickupDistrict = sanitizedPickupSchedule?.differentPickupAddress
      ? sanitizedPickupSchedule.pickupDistrict
      : district;
    const activePickupArea = sanitizedPickupSchedule?.differentPickupAddress
      ? sanitizedPickupSchedule.pickupArea
      : area;
    const activePickupStreet = sanitizedPickupSchedule?.differentPickupAddress
      ? sanitizedPickupSchedule.pickupAddress
      : cleanDeliveryAddress;
    const activePickupZoneId = sanitizedPickupSchedule?.differentPickupAddress
      ? sanitizedPickupSchedule.pickupZoneId
      : (cleanFreePickupZoneId || cleanOxygenZoneId);

    if (requiresHomePickup) {
      const enabledAdminZones = resolveConfiguredFreePickupZones(settings.freePickupZones).filter(
        (z) => z.enabled !== false
      );
      const adminMapEval = !sanitizedPickupSchedule?.differentPickupAddress
        ? evaluateAdminServiceArea(
            safeCustomerLat,
            safeCustomerLng,
            settings.shopLat,
            settings.shopLng,
            settings.pickupServiceRadiusKm,
            enabledAdminZones
          )
        : { hasCoordinates: false, isInsideFreeZone: false };
      const activePickupThana = sanitizedPickupSchedule?.differentPickupAddress ? undefined : thana;
      const matchedAdminPickupZone = findMatchingConfiguredZone(settings.freePickupZones, {
        freePickupZoneId: activePickupZoneId,
        oxygenZoneId: activePickupZoneId,
        district: activePickupDistrict,
        thana: activePickupThana,
        area: activePickupArea,
      });

      const eligibleByAdminZones = adminMapEval.hasCoordinates
        ? adminMapEval.isInsideFreeZone
        : Boolean(matchedAdminPickupZone);

      if (!eligibleByAdminZones) {
        const pickupEligibility = validatePickupEligibility({
          division: activePickupDistrict,
          district: activePickupDistrict,
          thana: activePickupThana,
          area: activePickupArea,
          streetAddress: activePickupStreet,
          customerLat: sanitizedPickupSchedule?.differentPickupAddress ? undefined : safeCustomerLat,
          customerLng: sanitizedPickupSchedule?.differentPickupAddress ? undefined : safeCustomerLng,
          zoneId: activePickupZoneId,
          shopLat: settings.shopLat,
          shopLng: settings.shopLng,
          maxRadiusKm: settings.pickupServiceRadiusKm,
          configuredZones: enabledAdminZones,
        });
        if (!pickupEligibility.eligible) {
          return res.status(400).json({
            success: false,
            message: pickupEligibility.reasonEn,
            code: 'OUTSIDE_SERVICE_RADIUS'
          });
        }
      }
    }

    // 5. Calculate authoritative delivery fee from the shared delivery fee rule
    const hasReadyMadeInCart = computedItems.some(
      (i) => i.item_type !== 'tailored' && !i.tailor_details
    );
    const hasTailoredInCart = computedItems.some(
      (i) => i.item_type === 'tailored' || Boolean(i.tailor_details)
    );
    const isMixedCart = hasReadyMadeInCart && hasTailoredInCart;
    const resolvedCartOrderType = isMixedCart
      ? 'mixed'
      : requiresHomePickup
      ? 'tailoring_own_fabric'
      : hasTailoredInCart
      ? 'tailoring_shop_fabric'
      : 'ready_made';

    const itemsSubtotal = Math.max(0, subtotal + customization_total);
    const deliveryPricing = resolveDeliveryPricing({
      district,
      thana,
      area,
      freePickupZoneId: cleanFreePickupZoneId,
      oxygenZoneId: cleanOxygenZoneId,
      customerLat: safeCustomerLat,
      customerLng: safeCustomerLng,
      orderSubtotal: itemsSubtotal,
      orderType: resolvedCartOrderType,
      needsTailoringPickup: requiresHomePickup,
      settings,
    });

    const hasOwnFabricTailoring = computedItems.some(
      (i) =>
        (i.item_type === 'tailored' || Boolean(i.tailor_details)) &&
        i.tailor_details?.fabricSource === 'customer_provided'
    );
    const hasShopFabricTailoring = computedItems.some(
      (i) =>
        (i.item_type === 'tailored' || Boolean(i.tailor_details)) &&
        i.tailor_details?.fabricSource !== 'customer_provided'
    );

    const splitPolicy = resolveMixedDeliverySplitPolicy({
      isMixedOrder: isMixedCart,
      isInsideLocalZone: deliveryPricing.isInsideLocalZone,
      isChattogramDistrict: deliveryPricing.isChattogramDistrict,
      requestedPreference: delivery_preference === 'split' ? 'split' : 'combined',
      chattogramDistrictFee: deliveryPricing.chattogramDistrictFee,
      orderSubtotal: itemsSubtotal,
      freeDeliveryAbove: deliveryPricing.freeDeliveryAbove,
      baseZoneFee: deliveryPricing.baseTierFee,
      hasOwnFabricTailoring,
      hasShopFabricTailoring,
    });

    const normalizedDeliveryPref: 'combined' | 'split' = splitPolicy.effectivePreference;
    const delivery_fee = isMixedCart
      ? splitPolicy.effectiveDeliveryFee + deliveryPricing.pickupFee
      : deliveryPricing.fee;

    // 6. Validate and apply coupon discount server-side
    let discount = 0;
    let appliedCouponCode = '';
    if (coupon_code && typeof coupon_code === 'string') {
      const coupon = db.getCoupons().find(c => c.code.toUpperCase() === coupon_code.trim().toUpperCase() && c.active);
      const isNotExpired = !coupon?.expires_at || new Date(coupon.expires_at).getTime() >= Date.now();
      const underUsageLimit = !(coupon as any)?.usage_limit || ((coupon as any).used_count || 0) < (coupon as any).usage_limit;
      if (coupon && isNotExpired && underUsageLimit && itemsSubtotal >= coupon.min_order_amount) {
        appliedCouponCode = coupon.code;
        if (coupon.discount_type === 'percentage') {
          discount = Math.round((itemsSubtotal * coupon.discount_value) / 100);
          if (coupon.max_discount && discount > coupon.max_discount) {
            discount = coupon.max_discount;
          }
        } else {
          discount = coupon.discount_value;
        }
        discount = Math.max(0, Math.min(itemsSubtotal, discount));
      }
    }

    const total = Math.max(0, itemsSubtotal + delivery_fee - discount);

    const now = new Date();
    const dateStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(now).replace(/-/g, '');
    const randomSuffix = Math.floor(1000 + Math.random() * 9000);
    const order_number = `RM-${dateStr}-${randomSuffix}`;
    const orderId = `rm-ord-${Date.now()}`;

    computedItems.forEach(item => { item.order_id = orderId; });

    const allowedPaymentMethod = ['cod', 'bkash', 'nagad', 'card', 'rocket', 'sslcommerz'].includes(payment_method)
      ? payment_method
      : 'cod';

    // Authoritative Multi-Division Advance Payment Enforcement for Pure & Mixed Cart Orders
    const codCheckForAdvance = evaluateCodEligibility(district, settings.codAllowedDistricts);
    const divisionDeliveryShare =
      isMixedCart && normalizedDeliveryPref === 'split'
        ? {
            shopFabric: hasShopFabricTailoring ? splitPolicy.tailoringParcelFee : 0,
            clothes: splitPolicy.readyMadeParcelFee,
            accessories: splitPolicy.readyMadeParcelFee,
          }
        : undefined;
    const advanceCalc = calculateCartShopFabricAdvance({
      items: computedItems,
      grandTotal: total,
      discount,
      deliveryFee: delivery_fee,
      divisionDeliveryShare,
      settings,
      isCodAllowedInDistrict: codCheckForAdvance.allowed,
    });

    if (advanceCalc.advanceRequired && allowedPaymentMethod === 'cod') {
      return res.status(400).json({
        success: false,
        message: advanceCalc.errorEn,
        messageBn: advanceCalc.errorBn,
        code: 'ADVANCE_PAYMENT_REQUIRED',
        advanceMode: advanceCalc.mode,
        advancePercent: advanceCalc.percent,
        advanceAmount: advanceCalc.advanceAmount,
        remainingCodAmount: advanceCalc.remainingCodAmount,
      });
    }

    const requestedAdvanceOption = advance_option === 'advance' ? 'advance' : 'full';
    if (advanceCalc.advanceRequired && requestedAdvanceOption === 'advance' && !codCheckForAdvance.allowed) {
      return res.status(400).json({
        success: false,
        message: codCheckForAdvance.messageEn,
        messageBn: codCheckForAdvance.messageBn,
        code: 'COD_NOT_AVAILABLE_FOR_DISTRICT',
        district: codCheckForAdvance.districtNameEn,
      });
    }

    const resolvedAdvanceOption: 'advance' | 'full' =
      advanceCalc.advanceRequired && requestedAdvanceOption === 'advance' && advanceCalc.canUseAdvancePlusCod
        ? 'advance'
        : 'full';
    const resolvedPayableAmount =
      advanceCalc.advanceRequired && resolvedAdvanceOption === 'advance'
        ? advanceCalc.advanceAmount
        : total;

    const persistedTrackingToken = generateOpaqueTrackingToken();
    const newOrder: ReadyMadeOrder & { idempotency_key?: string; tracking_token?: string } = {
      id: orderId,
      order_number,
      tracking_token: persistedTrackingToken,
      ...(idempotencyKey ? { idempotency_key: idempotencyKey } : {}),
      customer_id: req.user?.id || null,
      customer_name: cleanName,
      customer_email: customer_email ? String(customer_email).trim() : '',
      customer_phone: cleanPhone,
      delivery_address: cleanDeliveryAddress,
      district: canonicalDistrictName,
      thana: canonicalThanaId,
      area: area ? String(area).trim() : canonicalThanaNameEn,
      ...(safeCustomerLat !== undefined ? { customerLat: safeCustomerLat } : {}),
      ...(safeCustomerLng !== undefined ? { customerLng: safeCustomerLng } : {}),
      ...(fallbackUsedForRmOrder
        ? {
            pinQuality: 'needs_review' as const,
            pinWarningNote:
              'Daily map limit fallback — confirm exact delivery spot by phone before dispatch.',
            mapFallbackUsed: true,
          }
        : safeCustomerLat !== undefined && safeCustomerLng !== undefined
        ? {
            pinQuality: sanitizePinQuality(pin_quality),
            ...(typeof pin_warning_note === 'string' && pin_warning_note.trim()
              ? { pinWarningNote: pin_warning_note.trim().slice(0, 300) }
              : {}),
          }
        : {}),
      delivery_method: 'standard',
      delivery_preference: normalizedDeliveryPref,
      pickup_schedule: requiresHomePickup ? sanitizedPickupSchedule : null,
      payment_method: allowedPaymentMethod,
      payment_status: 'pending',
      order_status: allowedPaymentMethod === 'cod' ? 'Confirmed' : 'Payment Pending',
      items: computedItems,
      subtotal,
      customization_total,
      delivery_fee,
      discount,
      coupon_code: appliedCouponCode,
      total,
      total_item_cost: roundMoney(
        computedItems.reduce((sum, ci) => sum + (Number(ci.line_cost_total) || 0), 0)
      ),
      advance_option: resolvedAdvanceOption,
      ...(advanceCalc.advanceRequired ? { advance_percent: advanceCalc.percent } : {}),
      advance_paid: 0,
      balance_due: total,
      payable_amount: resolvedPayableAmount,
      notes: notes ? String(notes).trim() : '',
      status_history: [
        {
          status: allowedPaymentMethod === 'cod' ? 'Confirmed' : 'Payment Pending',
          timestamp: now.toISOString(),
          note: allowedPaymentMethod === 'cod'
            ? 'Order confirmed (Cash on Delivery).'
            : advanceCalc.advanceRequired && resolvedAdvanceOption === 'advance'
            ? `Order placed. Awaiting ${advanceCalc.percent}% online advance payment (৳${resolvedPayableAmount}).`
            : 'Order placed. Awaiting online payment confirmation.'
        }
      ],
      created_at: now.toISOString(),
      updated_at: now.toISOString()
    };

    const createdChildSummaries: NonNullable<ReadyMadeOrder['childTailoringOrders']> = [];

    const slotLabelMap: Record<string, { time: string; label: string }> = {
      morning: { time: '10:00 AM - 01:00 PM', label: 'Morning (10 AM - 1 PM)' },
      afternoon: { time: '02:00 PM - 05:00 PM', label: 'Afternoon (2 PM - 5 PM)' },
      evening: { time: '06:00 PM - 09:00 PM', label: 'Evening (6 PM - 9 PM)' }
    };

    // 7. Persist order, deduct inventory, and create linked workshop orders for tailored items
    db.mutate(data => {
      if (appliedCouponCode) {
        const usedCpn: any = data.coupons.find(c => c.code === appliedCouponCode);
        if (usedCpn) {
          usedCpn.used_count = (usedCpn.used_count || 0) + 1;
        }
      }

      data.ready_made_orders.unshift(newOrder);
      data.ready_made_order_items.push(...computedItems);

      computedItems.forEach((item, idx) => {
        if (item.item_type === 'ready_made') {
          const variant = data.product_variants.find(v => v.id === item.variant_id);
          if (variant) {
            const prev = variant.stock_quantity;
            variant.stock_quantity = Math.max(0, variant.stock_quantity - item.quantity);
            const txn: InventoryTransaction = {
              id: `inv-txn-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              variant_id: variant.id,
              product_id: item.product_id,
              sku: variant.sku,
              product_name: item.product_name_en,
              transaction_type: 'order_placed',
              quantity_change: -item.quantity,
              previous_stock: prev,
              new_stock: variant.stock_quantity,
              reason: `Order ${order_number}`,
              created_at: now.toISOString()
            };
            data.inventory_transactions.unshift(txn);
          }
        } else if (item.item_type === 'fabric') {
          const fDetails: any = item.fabric_details || {};
          const fabId = fDetails.fabricId || item.product_id;
          const usedGaz = Number(((Number(fDetails.gaz || fDetails.yards) || 2.5) * item.quantity).toFixed(2));
          const fab = data.fabrics_catalog?.find((f: any) => f.id === fabId);
          if (fab) {
            const prevGaz = typeof fab.stockGaz === 'number' ? fab.stockGaz : 85;
            const nextGaz = Math.max(0, Number((prevGaz - usedGaz).toFixed(2)));
            fab.stockGaz = nextGaz;
            fab.inStock = nextGaz > 0;
            data.inventory_transactions.unshift({
              id: `inv-fab-${Date.now()}-${idx}`,
              variant_id: fab.id,
              product_id: fab.id,
              sku: fab.sku || fab.id,
              product_name: `${fab.nameEn} (Gaz)`,
              transaction_type: 'order_placed',
              quantity_change: -usedGaz,
              previous_stock: prevGaz,
              new_stock: nextGaz,
              reason: `Fabric Order ${order_number} (${usedGaz} Gaz)`,
              created_at: now.toISOString()
            });
          }
        } else if (item.item_type === 'tailored') {
          const tDetails: any = item.tailor_details || {};
          const isShopFab = tDetails.fabricSource === 'shop_fabric';
          const isSamplePickup =
            tDetails.measurementMethod === 'reference_sample' &&
            tDetails.referenceClothDetails?.pickupMode !== 'photo_only';
          const needsPickupForThisItem = !isShopFab || isSamplePickup;
          const usedGaz = Number(((Number(tDetails.lengthGaz) || 2.5) * item.quantity).toFixed(2));
          const shopFabId = tDetails.selectedShopFabricId || tDetails.fabricId;

          if (isShopFab && shopFabId) {
            const fab = data.fabrics_catalog?.find((f: any) => f.id === shopFabId);
            if (fab) {
              const prevGaz = typeof fab.stockGaz === 'number' ? fab.stockGaz : 85;
              const nextGaz = Math.max(0, Number((prevGaz - usedGaz).toFixed(2)));
              fab.stockGaz = nextGaz;
              fab.inStock = nextGaz > 0;
              data.inventory_transactions.unshift({
                id: `inv-fab-t-${Date.now()}-${idx}`,
                variant_id: fab.id,
                product_id: fab.id,
                sku: fab.sku || fab.id,
                product_name: `${fab.nameEn} (Gaz)`,
                transaction_type: 'order_placed',
                quantity_change: -usedGaz,
                previous_stock: prevGaz,
                new_stock: nextGaz,
                reason: `Combined Fabric + Tailoring Order ${order_number} (${usedGaz} Gaz)`,
                created_at: now.toISOString()
              });
            }
          }

          const bespokeOrderId = `ord-cart-${Date.now()}-${idx + 1}`;
          const bespokeOrderNumber = `${order_number}-T${idx + 1}`;
          const workshopStage = needsPickupForThisItem ? 'pickup_scheduled' : 'fabric_received_at_shop';
          const pDate = sanitizedPickupSchedule?.pickupDate || new Date(Date.now() + 86400000).toISOString().split('T')[0];
          const pSlot = sanitizedPickupSchedule?.pickupSlot || 'morning';
          const pSlotMeta = slotLabelMap[pSlot] || slotLabelMap.morning;
          const standardDeliveryDays =
            typeof settings.standardDays === 'number' && Number.isFinite(settings.standardDays) && settings.standardDays >= 0
              ? settings.standardDays
              : 4;
          const estDeliveryIso = new Date(
            Date.now() + standardDeliveryDays * 86400000
          ).toISOString();

          const bespokeOrder = {
            id: bespokeOrderId,
            orderNumber: bespokeOrderNumber,
            parentCartOrderNumber: order_number,
            deliveryPreference: normalizedDeliveryPref,
            userId: req.user?.id || undefined,
            orderType: isShopFab ? 'fabric_and_tailoring' : 'custom_own_fabric',
            customerName: cleanName,
            customerPhone: cleanPhone,
            customerEmail: customer_email ? String(customer_email).trim() : '',
            createdAt: now.toISOString(),
            garment: {
              id: item.product_id,
              nameEn: tDetails.garmentNameEn || item.product_name_en,
              nameBn: tDetails.garmentNameBn || item.product_name_bn,
              gender: tDetails.gender || 'men',
              basePrice: Number(tDetails.stitchingBasePrice) || item.unit_price,
              image: tDetails.garmentImage || item.product_image
            },
            quantity: Math.max(1, Math.round(Number(item.quantity) || 1)),
            gender: tDetails.gender || 'men',
            measurementMethod: tDetails.measurementMethod || 'custom_manual',
            measurements: tDetails.measurements || {},
            selectedSizePreset: tDetails.selectedSizePreset || tDetails.sizePreset,
            referenceClothDetails:
              (tDetails.measurementMethod || 'custom_manual') === 'reference_sample' && tDetails.referenceClothDetails
                ? tDetails.referenceClothDetails
                : undefined,
            selectedCustomizations: tDetails.selectedCustomizations || {},
            fabricDetails: {
              fabricSource: isShopFab ? 'shop_fabric' : 'customer_provided',
              hasFabricAtHome: !isShopFab,
              selectedShopFabricId: shopFabId,
              fabricType: tDetails.fabricType || 'Custom Fabric',
              colorName: tDetails.colorName || item.selected_color,
              lengthGaz: usedGaz,
              needLiningAstra: Boolean(tDetails.needLiningAstra),
              specialInstructions: tDetails.specialInstructions || notes || '',
              fabricPhotoUrl: tDetails.fabricPhotoUrl,
              fabricPhotos: Array.isArray(tDetails.fabricPhotos) && tDetails.fabricPhotos.length > 0
                ? tDetails.fabricPhotos
                : tDetails.fabricPhotoUrl
                ? [tDetails.fabricPhotoUrl]
                : [],
              stitchingSpecs: tDetails.stitchingSpecs
            },
            pickupAddress: {
              fullName: cleanName,
              phone: cleanPhone,
              division: activePickupDistrict || 'Chattogram',
              district: activePickupDistrict || 'Chattogram',
              thana: sanitizedPickupSchedule?.pickupThana || canonicalThanaId,
              area: activePickupArea || activePickupDistrict || 'Oxygen, Chattogram',
              streetAddress: activePickupStreet || cleanDeliveryAddress,
              apartmentFloor: '',
              pickupDate: pDate,
              pickupSlot: pSlot,
              oxygenZoneId: activePickupZoneId,
              freePickupZoneId: activePickupZoneId,
              ...(!sanitizedPickupSchedule?.differentPickupAddress && safeCustomerLat !== undefined && safeCustomerLng !== undefined
                ? { customerLat: safeCustomerLat, customerLng: safeCustomerLng }
                : {}),
              distanceFromShopKm: deliveryPricing.distanceKm ?? undefined
            },
            deliverySameAsPickup: !sanitizedPickupSchedule?.differentPickupAddress,
            deliveryAddress: {
              fullName: cleanName,
              phone: cleanPhone,
              division: deliveryGeoCheck.district.divisionEn,
              district: canonicalDistrictName,
              thana: canonicalThanaId,
              area: area || canonicalThanaNameEn,
              streetAddress: cleanDeliveryAddress,
              apartmentFloor: '',
              oxygenZoneId: cleanOxygenZoneId,
              freePickupZoneId: cleanFreePickupZoneId,
              ...(safeCustomerLat !== undefined && safeCustomerLng !== undefined
                ? { customerLat: safeCustomerLat, customerLng: safeCustomerLng }
                : {}),
              distanceFromShopKm: deliveryPricing.distanceKm ?? undefined
            },
            distanceFromShopKm: deliveryPricing.distanceKm ?? undefined,
            deliveryMode:
              deliveryPricing.isInsideLocalZone || deliveryPricing.isChattogramDistrict
                ? 'local_rider'
                : 'nationwide_courier',
            deliveryUrgency: 'standard',
            estimatedDeliveryDate: estDeliveryIso,
            basePrice: Number(tDetails.stitchingBasePrice) || item.unit_price,
            customizationTotal: item.customization_total,
            fabricCost: Number(tDetails.fabricCost) || 0,
            liningFee: tDetails.needLiningAstra ? 150 : 0,
            deliverySpeedFee: 0,
            doorstepPickupFee: 0,
            discountAmount: 0,
            grandTotal: item.total_price,
            ...(isShopFab && shopFabId
              ? (() => {
                  const snap = buildFabricCostSnapshot(
                    data.fabrics_catalog?.find((f: any) => f.id === shopFabId),
                    usedGaz,
                    costLockedAt
                  );
                  return snap ? { fabricCostSnapshot: snap, totalItemCost: snap.totalFabricCost } : {};
                })()
              : { totalItemCost: 0 }),
            paymentMethod: allowedPaymentMethod,
            paymentStatus: allowedPaymentMethod === 'cod' ? 'pay_on_delivery' : 'pending',
            currentStage: workshopStage,
            statusHistory: [
              {
                stage: workshopStage,
                timestamp: now.toISOString(),
                noteEn: needsPickupForThisItem
                  ? `Home pickup scheduled (${pDate}, ${pSlotMeta.label}) for combined order ${order_number}.`
                  : `Store fabric (${usedGaz} Gaz) allocated & sent to Oxygen Cutting Table (Order ${order_number}).`,
                noteBn: needsPickupForThisItem
                  ? `একীভূত অর্ডার ${order_number}-এর জন্য হোম পিকআপ নির্ধারিত হয়েছে (${pDate})।`
                  : `স্টোর কাপড় (${usedGaz} গজ) বরাদ্দ করে অক্সিজেন কাটিং টেবিলে পাঠানো হয়েছে (${order_number})।`
              }
            ],
            masterTailorName: 'Ustad Moinul Islam',
            tailorNotes: tDetails.specialInstructions || notes || `Unified cart tailoring order (${order_number}).`
          };

          data.orders.unshift(bespokeOrder);

          createdChildSummaries.push({
            id: bespokeOrder.id,
            orderNumber: bespokeOrder.orderNumber,
            orderType: bespokeOrder.orderType,
            garmentNameEn: bespokeOrder.garment.nameEn,
            garmentNameBn: bespokeOrder.garment.nameBn,
            garmentImage: bespokeOrder.garment.image,
            fabricSource: isShopFab ? 'shop_fabric' : 'customer_provided',
            fabricName: tDetails.fabricName,
            currentStage: workshopStage,
            estimatedDeliveryDate: estDeliveryIso,
            grandTotal: item.total_price
          });

          if (needsPickupForThisItem) {
            const hasCartSampleRunner =
              tDetails.measurementMethod === 'reference_sample' &&
              tDetails.referenceClothDetails?.pickupMode !== 'photo_only' &&
              !tDetails.referenceClothDetails?.usePhotoAndDimensionsOnly;
            const cartPickupKind: 'own_fabric' | 'sample_garment' | 'fabric_and_sample' =
              hasCartSampleRunner
                ? isShopFab
                  ? 'sample_garment'
                  : 'fabric_and_sample'
                : 'own_fabric';

            data.pickups.unshift({
              id: `pic-cart-${Date.now()}-${idx + 1}`,
              orderId: bespokeOrder.id,
              order_id: bespokeOrder.id,
              orderNumber: bespokeOrder.orderNumber,
              order_number: bespokeOrder.orderNumber,
              pickupKind: cartPickupKind,
              garmentNameEn: bespokeOrder.garment.nameEn,
              garmentNameBn: bespokeOrder.garment.nameBn,
              garmentQuantity: Math.max(1, Math.round(Number(item.quantity) || 1)),
              sampleTagNumber: tDetails.referenceClothDetails?.tagNumber,
              sampleGarmentProvided: hasCartSampleRunner,
              customerName: cleanName,
              customer_name: cleanName,
              customerPhone: cleanPhone,
              phone: cleanPhone,
              division: activePickupDistrict || 'Chattogram',
              area: activePickupArea || 'Oxygen, Chattogram',
              address: activePickupStreet || cleanDeliveryAddress,
              pickup_address: activePickupStreet || cleanDeliveryAddress,
              scheduledDate: pDate,
              preferred_date: pDate,
              timeSlot: pSlotMeta.time,
              slot: pSlotMeta.label,
              preferred_slot: pSlot,
              status: 'scheduled',
              assignedRider: 'Rashedul Karim',
              fabricType: bespokeOrder.fabricDetails.fabricType,
              colorName: bespokeOrder.fabricDetails.colorName,
              lengthGaz: usedGaz,
              fabricPhotos: bespokeOrder.fabricDetails.fabricPhotos || [],
              samplePhotos: Array.isArray(tDetails.referenceClothDetails?.samplePhotos) && tDetails.referenceClothDetails.samplePhotos.length > 0
                ? tDetails.referenceClothDetails.samplePhotos
                : tDetails.referenceClothDetails?.samplePhotoUrl
                ? [tDetails.referenceClothDetails.samplePhotoUrl]
                : [],
              securityBagCode: `BAG-CTG-${Math.floor(100 + Math.random() * 900)}`,
              fabricNotes: bespokeOrder.tailorNotes,
              ...(!sanitizedPickupSchedule?.differentPickupAddress && safeCustomerLat !== undefined && safeCustomerLng !== undefined
                ? { customerLat: safeCustomerLat, customerLng: safeCustomerLng }
                : {})
            });
          }
        }
      });
    });

    const trackToken = newOrder.tracking_token || generateOpaqueTrackingToken();
    res.json({
      success: true,
      message: 'Order created successfully',
      trackToken,
      data: {
        ...stripPublicOrderCosts(newOrder),
        trackToken,
        childTailoringOrders: createdChildSummaries
      }
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// 8. GET /api/ready-made/orders (All ready-made orders - protected by permission)
router.get('/orders', requirePermission('readyMade', 'view'), (req: AuthenticatedRequest, res: Response) => {
  try {
    const orders = db.getReadyMadeOrders();
    res.json({ success: true, data: orders });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message || 'Failed to fetch ready-made orders' });
  }
});

// 10. GET /api/ready-made/orders/:orderNumber (Tracking with phone or auth check)
router.get('/orders/:orderNumber', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
  try {
    const { orderNumber } = req.params;
    const phone = req.query.phone ? String(req.query.phone).trim() : null;

    const order = db.getReadyMadeOrders().find(o => 
      o.order_number.toUpperCase() === orderNumber.toUpperCase() ||
      o.id === orderNumber
    );

    if (!order) {
      return res.status(404).json({ success: false, message: 'Ready-made order not found' });
    }

    const isStaffOrAdmin = req.user && (req.user.role === 'admin' || req.user.role === 'staff');
    const isOrderOwner = Boolean(req.user && order.customer_id && order.customer_id === req.user.id);

    if (!isStaffOrAdmin && !isOrderOwner) {
      const candidatePhone = phone || req.user?.phone || '';
      if (!phonesMatchStrict(candidatePhone, order.customer_phone)) {
        return res.status(403).json({
          success: false,
          message: 'Phone number verification is required to view this order.'
        });
      }
    }

    res.json({ success: true, data: isStaffOrAdmin ? order : stripPublicOrderCosts(order) });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// ==========================================
// ADMIN READY-MADE APIS
// ==========================================

// Enforce readyMade view permission for all admin readyMade endpoints
router.use('/admin', requirePermission('readyMade', 'view'));

// GET /api/ready-made/admin/products
router.get('/admin/products', (req: Request, res: Response) => {
  try {
    const deptParam = typeof req.query.department === 'string' ? req.query.department.trim().toLowerCase() : '';
    let list = db.getReadyMadeProducts();
    if (deptParam === 'ready_made' || deptParam === 'accessories') {
      list = list.filter(p => resolveDepartment(p.department) === deptParam);
    }
    const products = list.map(p => hydrateProduct(p, true));
    res.json({ success: true, data: products });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// POST /api/ready-made/admin/products
router.post('/admin/products', requirePermission('readyMade', 'create'), (req: Request, res: Response) => {
  try {
    const payload = req.body || {};
    if (!payload.name_en || !String(payload.name_en).trim()) {
      return res.status(400).json({ success: false, message: 'Product English name is required' });
    }

    const basePrice = Number(payload.base_price);
    if (isNaN(basePrice) || basePrice < 0) {
      return res.status(400).json({ success: false, message: 'Base price must be a non-negative number' });
    }

    const salePrice = payload.sale_price !== undefined && payload.sale_price !== null && payload.sale_price !== ''
      ? Number(payload.sale_price)
      : null;
    if (salePrice !== null && (isNaN(salePrice) || salePrice < 0 || salePrice >= basePrice)) {
      return res.status(400).json({ success: false, message: 'Sale price must be less than base price' });
    }

    const now = new Date().toISOString();
    const id = payload.id || `prod-${Date.now()}`;
    const rawSlug = payload.slug && String(payload.slug).trim()
      ? String(payload.slug)
      : String(payload.name_en || 'product');
    const slug = rawSlug.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') || `product-${Date.now().toString(36)}`;

    const existingSlug = db.getReadyMadeProducts().find(
      p => p.id !== id && p.slug.toLowerCase() === slug.toLowerCase()
    );
    if (existingSlug) {
      return res.status(409).json({
        success: false,
        message: `A product with slug "${slug}" already exists. Please enter a unique URL slug.`
      });
    }

    const department = resolveDepartment(payload.department);
    if (payload.department !== undefined && !['ready_made', 'accessories'].includes(String(payload.department).trim().toLowerCase())) {
      return res.status(400).json({ success: false, message: 'Invalid product department' });
    }

    if (Array.isArray(payload.images)) {
      for (const img of payload.images) {
        const rawUrl = typeof img === 'string' ? img : img?.image_url;
        if (rawUrl !== undefined && rawUrl !== '' && !sanitizeImageUrl(rawUrl)) {
          return res.status(400).json({ success: false, message: 'Invalid image URL protocol' });
        }
      }
    }
    if (payload.primary_image && !sanitizeImageUrl(payload.primary_image)) {
      return res.status(400).json({ success: false, message: 'Invalid primary image URL protocol' });
    }

    const costValidation = computeProductCostFields(payload);
    if (!costValidation.ok) {
      return res.status(400).json({ success: false, message: costValidation.error });
    }

    const newProduct: ReadyMadeProduct = {
      id,
      slug,
      department,
      category: payload.category || (department === 'accessories' ? 'Wallets' : 'General'),
      category_slug: payload.category_slug || (payload.category || (department === 'accessories' ? 'wallets' : 'general')).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, ''),
      name_en: String(payload.name_en).trim(),
      name_bn: (payload.name_bn && String(payload.name_bn).trim()) || String(payload.name_en).trim(),
      description_en: payload.description_en || '',
      description_bn: payload.description_bn || '',
      fabric_description: payload.fabric_description || '',
      fabric_description_bn: payload.fabric_description_bn || '',
      care_instructions: payload.care_instructions || '',
      care_instructions_bn: payload.care_instructions_bn || '',
      base_price: basePrice,
      sale_price: salePrice,
      ...costValidation.fields,
      status: payload.status || 'published',
      featured: Boolean(payload.featured),
      rating: Number(payload.review_count) > 0 && Number(payload.rating) > 0 ? Number(payload.rating) : 0,
      review_count: Number(payload.review_count) > 0 ? Math.floor(Number(payload.review_count)) : 0,
      delivery_time_days: payload.delivery_time_days || formatProductSeedDeliveryLine(),
      ready_to_ship: payload.ready_to_ship !== false,
      return_policy_en: payload.return_policy_en || '7-day replacement',
      return_policy_bn: payload.return_policy_bn || '৭ দিনের রিটার্ন পলিসি',
      size_chart: payload.size_chart || [],
      customization_group_ids: payload.customization_group_ids || [],
      created_at: now,
      updated_at: now
    };

    db.mutate(data => {
      const idx = data.ready_made_products.findIndex(p => p.id === id);
      if (idx >= 0) {
        data.ready_made_products[idx] = { ...data.ready_made_products[idx], ...newProduct, updated_at: now };
      } else {
        data.ready_made_products.unshift(newProduct);
      }

      // Persist full gallery images array if supplied; otherwise fall back to primary_image
      if (Array.isArray(payload.images) && payload.images.length > 0) {
        data.product_images = data.product_images.filter(img => img.product_id !== id);
        payload.images.forEach((img: any, iIdx: number) => {
          const safeUrl = sanitizeImageUrl(typeof img === 'string' ? img : img?.image_url);
          if (safeUrl) {
            const isPrim = img.is_primary !== undefined ? Boolean(img.is_primary) : (iIdx === 0);
            data.product_images.push({
              id: img.id || `img-${id}-${Date.now()}-${iIdx}`,
              product_id: id,
              image_url: safeUrl,
              alt_en: img.alt_en || newProduct.name_en,
              alt_bn: img.alt_bn || newProduct.name_bn,
              sort_order: img.sort_order ?? (iIdx + 1),
              is_primary: isPrim
            });
          }
        });
        const primaryEntry = data.product_images.find(img => img.product_id === id && img.is_primary) || data.product_images.find(img => img.product_id === id);
        if (primaryEntry) {
          primaryEntry.is_primary = true;
          newProduct.primary_image = primaryEntry.image_url;
        }
      } else if (payload.primary_image) {
        const safePrimary = sanitizeImageUrl(payload.primary_image);
        if (safePrimary) {
          newProduct.primary_image = safePrimary;
          const existingImg = data.product_images.find(img => img.product_id === id && img.is_primary);
          if (existingImg) {
            existingImg.image_url = newProduct.primary_image;
          } else {
            data.product_images.push({
              id: `img-${id}-1`,
              product_id: id,
              image_url: newProduct.primary_image,
              alt_en: newProduct.name_en,
              alt_bn: newProduct.name_bn,
              sort_order: 1,
              is_primary: true
            });
          }
        }
      }

      // If initial variants provided as array
      if (Array.isArray(payload.variants) && payload.variants.length > 0) {
        payload.variants.forEach((v: any, vIdx: number) => {
          const varId = v.id || `var-${id}-${vIdx + 1}`;
          const existingVar = data.product_variants.find(pv => pv.id === varId);
          const newVar: ProductVariant = {
            id: varId,
            product_id: id,
            sku: v.sku || `${slug.toUpperCase().slice(0, 4)}-${v.size}-${v.color}`.replace(/\s+/g, ''),
            size: v.size || '40',
            color: v.color || 'Default',
            color_code: v.color_code || '#1E293B',
            price_adjustment: Number(v.price_adjustment) || 0,
            stock_quantity: Math.max(0, Number(v.stock_quantity) || 0),
            reserved_quantity: 0,
            low_stock_threshold: Math.max(0, Number(v.low_stock_threshold) || 5),
            active: v.active !== false
          };
          if (existingVar) {
            Object.assign(existingVar, newVar);
          } else {
            data.product_variants.push(newVar);
            if (newVar.stock_quantity > 0) {
              data.inventory_transactions.unshift({
                id: `inv-txn-${Date.now()}-${vIdx}`,
                variant_id: newVar.id,
                product_id: id,
                sku: newVar.sku,
                product_name: newProduct.name_en,
                transaction_type: 'restock',
                quantity_change: newVar.stock_quantity,
                previous_stock: 0,
                new_stock: newVar.stock_quantity,
                reason: 'Initial Product Variant Creation',
                created_at: now
              });
            }
          }
        });
      }
      appendAuditLog(data, {
        category: 'catalog',
        action: 'product_created',
        targetId: newProduct.id,
        targetLabel: newProduct.name_en,
        summary: `Created ${department === 'accessories' ? 'accessory' : 'ready-made product'} "${newProduct.name_en}" (৳${newProduct.base_price})`,
        actorId: (req as AuthenticatedRequest).user?.id,
        actorName: (req as AuthenticatedRequest).user?.name || (req as AuthenticatedRequest).user?.email || 'Admin',
        actorRole: (req as AuthenticatedRequest).user?.role,
        after: { name_en: newProduct.name_en, base_price: newProduct.base_price, sale_price: newProduct.sale_price, status: newProduct.status },
      });
    });

    res.status(201).json({ success: true, data: hydrateProduct(newProduct, true) });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// PUT /api/ready-made/admin/products/:id
router.put('/admin/products/:id', requirePermission('readyMade', 'edit'), (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const payload = req.body || {};
    const now = new Date().toISOString();

    const existing = db.getReadyMadeProducts().find(p => p.id === id);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Product not found' });
    }

    const effectiveBasePrice = payload.base_price !== undefined ? Number(payload.base_price) : existing.base_price;
    if (isNaN(effectiveBasePrice) || effectiveBasePrice < 0) {
      return res.status(400).json({ success: false, message: 'Base price must be a non-negative number' });
    }

    const effectiveSalePrice = payload.sale_price !== undefined
      ? (payload.sale_price !== null && payload.sale_price !== '' ? Number(payload.sale_price) : null)
      : existing.sale_price;
    if (effectiveSalePrice !== null && effectiveSalePrice !== undefined && (isNaN(effectiveSalePrice) || effectiveSalePrice < 0 || effectiveSalePrice >= effectiveBasePrice)) {
      return res.status(400).json({ success: false, message: 'Sale price must be less than base price' });
    }

    const nextSlug =
      payload.slug && String(payload.slug).trim()
        ? String(payload.slug).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')
        : existing.slug;
    if (nextSlug && db.getReadyMadeProducts().some(p => p.id !== id && p.slug.toLowerCase() === nextSlug.toLowerCase())) {
      return res.status(409).json({ success: false, message: `Slug "${nextSlug}" is already used by another product.` });
    }

    if (payload.department !== undefined && !['ready_made', 'accessories'].includes(String(payload.department).trim().toLowerCase())) {
      return res.status(400).json({ success: false, message: 'Invalid product department' });
    }
    if (Array.isArray(payload.images)) {
      for (const img of payload.images) {
        const rawUrl = typeof img === 'string' ? img : img?.image_url;
        if (rawUrl !== undefined && rawUrl !== '' && !sanitizeImageUrl(rawUrl)) {
          return res.status(400).json({ success: false, message: 'Invalid image URL protocol' });
        }
      }
    }
    if (payload.primary_image && !sanitizeImageUrl(payload.primary_image)) {
      return res.status(400).json({ success: false, message: 'Invalid primary image URL protocol' });
    }

    const costValidation = computeProductCostFields(payload, existing);
    if (!costValidation.ok) {
      return res.status(400).json({ success: false, message: costValidation.error });
    }

    let updatedProduct: ReadyMadeProduct | null = null;

    db.mutate(data => {
      const idx = data.ready_made_products.findIndex(p => p.id === id);
      if (idx === -1) return;

      const current = data.ready_made_products[idx];

      const merged: ReadyMadeProduct = {
        ...current,
        slug: nextSlug || current.slug,
        department: payload.department !== undefined ? resolveDepartment(payload.department) : resolveDepartment(current.department),
        name_en: payload.name_en ?? current.name_en,
        name_bn: payload.name_bn ?? current.name_bn,
        category: payload.category ?? current.category,
        category_slug: payload.category_slug ?? (payload.category ? payload.category.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') : current.category_slug),
        description_en: payload.description_en ?? current.description_en,
        description_bn: payload.description_bn ?? current.description_bn,
        fabric_description: payload.fabric_description ?? current.fabric_description,
        fabric_description_bn: payload.fabric_description_bn ?? current.fabric_description_bn,
        care_instructions: payload.care_instructions ?? current.care_instructions,
        care_instructions_bn: payload.care_instructions_bn ?? current.care_instructions_bn,
        base_price: effectiveBasePrice,
        sale_price: effectiveSalePrice ?? null,
        ...costValidation.fields,
        status: payload.status ?? current.status,
        featured: payload.featured !== undefined ? Boolean(payload.featured) : current.featured,
        delivery_time_days: payload.delivery_time_days ?? current.delivery_time_days,
        ready_to_ship: payload.ready_to_ship !== undefined ? Boolean(payload.ready_to_ship) : current.ready_to_ship,
        return_policy_en: payload.return_policy_en ?? current.return_policy_en,
        return_policy_bn: payload.return_policy_bn ?? current.return_policy_bn,
        size_chart: payload.size_chart ?? current.size_chart,
        customization_group_ids: payload.customization_group_ids ?? current.customization_group_ids,
        updated_at: now
      };

      data.ready_made_products[idx] = merged;
      updatedProduct = merged;

      // Update gallery images if array passed (takes precedence)
      if (Array.isArray(payload.images)) {
        data.product_images = data.product_images.filter(img => img.product_id !== id);
        payload.images.forEach((img: any, iIdx: number) => {
          const safeUrl = sanitizeImageUrl(typeof img === 'string' ? img : img?.image_url);
          if (safeUrl) {
            const isPrim = img.is_primary !== undefined ? Boolean(img.is_primary) : (iIdx === 0);
            data.product_images.push({
              id: img.id || `img-${id}-${Date.now()}-${iIdx}`,
              product_id: id,
              image_url: safeUrl,
              alt_en: img.alt_en || merged.name_en,
              alt_bn: img.alt_bn || merged.name_bn,
              sort_order: img.sort_order ?? (iIdx + 1),
              is_primary: isPrim
            });
          }
        });
        const primaryEntry = data.product_images.find(img => img.product_id === id && img.is_primary) || data.product_images.find(img => img.product_id === id);
        if (primaryEntry) {
          primaryEntry.is_primary = true;
          merged.primary_image = primaryEntry.image_url;
        }
      } else if (payload.primary_image) {
        const safePrimary = sanitizeImageUrl(payload.primary_image);
        if (safePrimary) {
          merged.primary_image = safePrimary;
          const existingImg = data.product_images.find(img => img.product_id === id && img.is_primary);
          if (existingImg) {
            existingImg.image_url = safePrimary;
          } else {
            data.product_images.push({
              id: `img-${id}-${Date.now()}`,
              product_id: id,
              image_url: safePrimary,
              alt_en: merged.name_en,
              alt_bn: merged.name_bn,
              sort_order: 1,
              is_primary: true
            });
          }
        }
      }

      // Atomic variant matrix sync if variants array is provided
      if (Array.isArray(payload.variants)) {
        const existingMap = new Map(
          data.product_variants
            .filter(v => v.product_id === id)
            .map(v => [v.id, v])
        );
        const nextVariants: ProductVariant[] = payload.variants.map((v: any, vIdx: number) => {
          const prev = v.id ? existingMap.get(v.id) : undefined;
          const varId = prev ? prev.id : (v.id || `var-${id}-${Date.now()}-${vIdx}`);
          const nextStock = Math.max(0, Number(v.stock_quantity) || 0);
          const nextSku = (v.sku && String(v.sku).trim()) || `${merged.slug.toUpperCase().slice(0, 4)}-${v.size || 'STD'}-${String(v.color || 'DEF').slice(0, 3).toUpperCase()}`.replace(/\s+/g, '');

          if (prev && prev.stock_quantity !== nextStock) {
            data.inventory_transactions.unshift({
              id: `inv-txn-${Date.now()}-${vIdx}`,
              variant_id: varId,
              product_id: id,
              sku: nextSku,
              product_name: `${merged.name_en} (${v.size || prev.size}/${v.color || prev.color})`,
              transaction_type: nextStock > prev.stock_quantity ? 'restock' : 'manual_adjustment',
              quantity_change: nextStock - prev.stock_quantity,
              previous_stock: prev.stock_quantity,
              new_stock: nextStock,
              reason: 'Product Studio Variant Update',
              created_at: now
            });
          } else if (!prev && nextStock > 0) {
            data.inventory_transactions.unshift({
              id: `inv-txn-${Date.now()}-${vIdx}`,
              variant_id: varId,
              product_id: id,
              sku: nextSku,
              product_name: `${merged.name_en} (${v.size || 'STD'}/${v.color || 'Default'})`,
              transaction_type: 'restock',
              quantity_change: nextStock,
              previous_stock: 0,
              new_stock: nextStock,
              reason: 'New Variant Added in Product Studio',
              created_at: now
            });
          }

          return {
            id: varId,
            product_id: id,
            sku: nextSku,
            size: String(v.size || 'M').trim(),
            color: String(v.color || 'Default').trim(),
            color_code: String(v.color_code || '#1E293B').trim(),
            price_adjustment: Number(v.price_adjustment) || 0,
            stock_quantity: nextStock,
            reserved_quantity: prev?.reserved_quantity || 0,
            low_stock_threshold: Math.max(0, Number(v.low_stock_threshold) ?? 5),
            image_id: v.image_id,
            active: v.active !== false
          };
        });

        data.product_variants = [
          ...data.product_variants.filter(v => v.product_id !== id),
          ...nextVariants
        ];
      }
      appendAuditLog(data, {
        category: 'catalog',
        action: 'product_updated',
        targetId: id,
        targetLabel: merged.name_en,
        summary: `Updated product "${merged.name_en}"`,
        actorId: (req as AuthenticatedRequest).user?.id,
        actorName: (req as AuthenticatedRequest).user?.name || (req as AuthenticatedRequest).user?.email || 'Admin',
        actorRole: (req as AuthenticatedRequest).user?.role,
        before: { name_en: current.name_en, base_price: current.base_price, sale_price: current.sale_price, status: current.status },
        after: { name_en: merged.name_en, base_price: merged.base_price, sale_price: merged.sale_price, status: merged.status },
      });
    });

    if (!updatedProduct) {
      return res.status(404).json({ success: false, message: 'Product not found' });
    }

    res.json({ success: true, data: hydrateProduct(updatedProduct, true) });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// POST /api/ready-made/admin/products/:id/duplicate - Clone product with variants and images
router.post('/admin/products/:id/duplicate', requirePermission('readyMade', 'create'), (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const now = new Date().toISOString();
    let clonedProduct: ReadyMadeProduct | null = null;

    db.mutate(data => {
      const source = data.ready_made_products.find(p => p.id === id);
      if (!source) return;

      const newId = `prod-${Date.now().toString(36)}`;
      const newSlug = `${source.slug}-copy-${Date.now().toString(36).slice(-3)}`;

      clonedProduct = {
        ...JSON.parse(JSON.stringify(source)),
        id: newId,
        slug: newSlug,
        name_en: `${source.name_en} (Copy)`,
        name_bn: `${source.name_bn || source.name_en} (কপি)`,
        status: 'draft',
        featured: false,
        created_at: now,
        updated_at: now
      };
      data.ready_made_products.unshift(clonedProduct!);

      const sourceImages = data.product_images.filter(img => img.product_id === id);
      sourceImages.forEach((img, idx) => {
        data.product_images.push({
          ...img,
          id: `img-${newId}-${idx + 1}`,
          product_id: newId
        });
      });

      const sourceVariants = data.product_variants.filter(v => v.product_id === id);
      sourceVariants.forEach((v, idx) => {
        data.product_variants.push({
          ...v,
          id: `var-${newId}-${idx + 1}`,
          product_id: newId,
          sku: `${v.sku}-CPY`,
          reserved_quantity: 0
        });
      });
      appendAuditLog(data, {
        category: 'catalog',
        action: 'product_duplicated',
        targetId: newId,
        targetLabel: clonedProduct!.name_en,
        summary: `Duplicated product "${source.name_en}" → "${clonedProduct!.name_en}"`,
        actorId: (req as AuthenticatedRequest).user?.id,
        actorName: (req as AuthenticatedRequest).user?.name || (req as AuthenticatedRequest).user?.email || 'Admin',
        actorRole: (req as AuthenticatedRequest).user?.role,
        after: { id: newId, name_en: clonedProduct!.name_en, sourceId: id },
      });
    });

    if (!clonedProduct) {
      return res.status(404).json({ success: false, message: 'Product not found' });
    }

    res.status(201).json({ success: true, data: hydrateProduct(clonedProduct, true) });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// PUT /api/ready-made/admin/products/:id/images (Dedicated image updater)
router.put('/admin/products/:id/images', requirePermission('readyMade', 'edit'), (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { primary_image, images } = req.body;
    let safePrimaryImage: string | undefined;
    if (primary_image !== undefined && primary_image !== null && String(primary_image).trim() !== '') {
      const checked = sanitizeImageUrl(primary_image);
      if (!checked) {
        return res.status(400).json({ success: false, message: 'Invalid primary_image URL' });
      }
      safePrimaryImage = checked;
    }

    let safeImages: any[] | undefined;
    if (Array.isArray(images)) {
      safeImages = [];
      for (const img of images) {
        const rawUrl = typeof img === 'string' ? img : img?.image_url;
        if (!rawUrl || !String(rawUrl).trim()) continue;
        const checkedUrl = sanitizeImageUrl(rawUrl);
        if (!checkedUrl) {
          return res.status(400).json({ success: false, message: 'Invalid image URL in images array' });
        }
        safeImages.push(typeof img === 'string' ? { image_url: checkedUrl } : { ...img, image_url: checkedUrl });
      }
    }

    let updatedProduct: ReadyMadeProduct | null = null;

    db.mutate(data => {
      const idx = data.ready_made_products.findIndex(p => p.id === id);
      if (idx === -1) return;

      const prod = data.ready_made_products[idx];
      if (safePrimaryImage) {
        prod.primary_image = safePrimaryImage;
      }
      prod.updated_at = new Date().toISOString();
      updatedProduct = prod;

      if (safeImages && safeImages.length > 0) {
        data.product_images = data.product_images.filter(img => img.product_id !== id);
        safeImages.forEach((img: any, iIdx: number) => {
          const imgUrl = img.image_url;
          if (imgUrl) {
            const isPrim = img.is_primary !== undefined ? img.is_primary : (safePrimaryImage ? imgUrl === safePrimaryImage : iIdx === 0);
            data.product_images.push({
              id: img.id || `img-${id}-${Date.now()}-${iIdx}`,
              product_id: id,
              image_url: imgUrl,
              alt_en: img.alt_en || prod.name_en,
              alt_bn: img.alt_bn || prod.name_bn,
              sort_order: img.sort_order ?? (iIdx + 1),
              is_primary: isPrim
            });
          }
        });
      } else if (safePrimaryImage) {
        const prim = data.product_images.find(img => img.product_id === id && img.is_primary);
        if (prim) {
          prim.image_url = safePrimaryImage;
        } else {
          data.product_images.push({
            id: `img-${id}-${Date.now()}`,
            product_id: id,
            image_url: safePrimaryImage,
            alt_en: prod.name_en,
            alt_bn: prod.name_bn,
            sort_order: 1,
            is_primary: true
          });
        }
      }
    });

    if (!updatedProduct) {
      return res.status(404).json({ success: false, message: 'Product not found' });
    }

    res.json({ success: true, data: hydrateProduct(updatedProduct, true) });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// DELETE /api/ready-made/admin/products/:id
router.delete('/admin/products/:id', requirePermission('readyMade', 'delete'), (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    let deleted = false;

    db.mutate(data => {
      const idx = data.ready_made_products.findIndex(p => p.id === id);
      if (idx !== -1) {
        const target = data.ready_made_products[idx];
        data.ready_made_products.splice(idx, 1);
        // Clean up variants and images
        data.product_variants = data.product_variants.filter(v => v.product_id !== id);
        data.product_images = data.product_images.filter(img => img.product_id !== id);
        deleted = true;
        appendAuditLog(data, {
          category: 'catalog',
          action: 'product_deleted',
          targetId: id,
          targetLabel: target.name_en || id,
          summary: `Deleted product "${target.name_en || id}"`,
          actorId: (req as AuthenticatedRequest).user?.id,
          actorName: (req as AuthenticatedRequest).user?.name || (req as AuthenticatedRequest).user?.email || 'Admin',
          actorRole: (req as AuthenticatedRequest).user?.role,
          before: { name_en: target.name_en, base_price: target.base_price },
        });
      }
    });

    if (!deleted) {
      return res.status(404).json({ success: false, message: 'Product not found' });
    }

    res.json({ success: true, message: 'Product deleted successfully' });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// POST /api/ready-made/admin/products/:id/variants (Add variant to product)
router.post('/admin/products/:id/variants', requirePermission('readyMade', 'edit'), (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const payload = req.body;
    const now = new Date().toISOString();

    let newVariant: ProductVariant | null = null;

    db.mutate(data => {
      const prod = data.ready_made_products.find(p => p.id === id);
      if (!prod) return;

      const varId = payload.id || `var-${id}-${Date.now()}`;
      const sku = payload.sku || `${(prod.slug || 'PROD').toUpperCase().slice(0, 4)}-${payload.size}-${payload.color}`.replace(/\s+/g, '');
      const stock = Number(payload.stock_quantity) || 0;

      const variant: ProductVariant = {
        id: varId,
        product_id: id,
        sku,
        size: payload.size || 'Standard',
        color: payload.color || 'Default',
        color_code: payload.color_code || '#1E293B',
        price_adjustment: Number(payload.price_adjustment) || 0,
        stock_quantity: stock,
        reserved_quantity: 0,
        low_stock_threshold: Number(payload.low_stock_threshold) || 5,
        active: payload.active !== false
      };

      data.product_variants.push(variant);
      newVariant = variant;

      if (stock > 0) {
        data.inventory_transactions.unshift({
          id: `inv-txn-${Date.now()}`,
          variant_id: variant.id,
          product_id: id,
          sku: variant.sku,
          product_name: prod.name_en,
          transaction_type: 'restock',
          quantity_change: stock,
          previous_stock: 0,
          new_stock: stock,
          reason: payload.reason || 'New Variant Creation Initial Stock',
          created_at: now
        });
      }
    });

    if (!newVariant) {
      return res.status(404).json({ success: false, message: 'Product not found' });
    }

    res.json({ success: true, data: newVariant });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// GET /api/ready-made/admin/inventory
router.get('/admin/inventory', (req: Request, res: Response) => {
  try {
    const variants = db.getProductVariants();
    const products = db.getReadyMadeProducts();
    const transactions = db.getInventoryTransactions();

    const items = variants.map(v => {
      const prod = products.find(p => p.id === v.product_id);
      const available = Math.max(0, v.stock_quantity - (v.reserved_quantity || 0));
      return {
        ...v,
        available_quantity: available,
        product_name_en: prod?.name_en || 'Unknown',
        product_name_bn: prod?.name_bn || 'Unknown',
        category: prod?.category || 'General',
        is_low_stock: v.stock_quantity > 0 && v.stock_quantity <= v.low_stock_threshold,
        is_out_of_stock: v.stock_quantity <= 0
      };
    });

    res.json({
      success: true,
      data: items,
      transactions: transactions.slice(0, 250),
      total_transactions: transactions.length
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// POST /api/ready-made/admin/inventory/adjust
router.post('/admin/inventory/adjust', requirePermission('readyMade', 'edit'), (req: Request, res: Response) => {
  try {
    const { variant_id, new_quantity, reason } = req.body;
    if (!variant_id || new_quantity === undefined) {
      return res.status(400).json({ success: false, message: 'variant_id and new_quantity are required' });
    }

    const qty = Number(new_quantity);
    if (isNaN(qty) || qty < 0) {
      return res.status(400).json({ success: false, message: 'Invalid quantity' });
    }

    let updatedVariant: ProductVariant | null = null;
    let txn: InventoryTransaction | null = null;

    db.mutate(data => {
      const variant = data.product_variants.find(v => v.id === variant_id);
      if (!variant) return;

      const prod = data.ready_made_products.find(p => p.id === variant.product_id);
      const prev = variant.stock_quantity;
      const diff = qty - prev;
      variant.stock_quantity = qty;

      txn = {
        id: generateId('inv-txn'),
        variant_id: variant.id,
        product_id: variant.product_id,
        sku: variant.sku,
        product_name: prod?.name_en || 'Product',
        transaction_type: diff >= 0 ? 'restock' : 'manual_adjustment',
        quantity_change: diff,
        previous_stock: prev,
        new_stock: qty,
        reason: reason || 'Manual Admin Stock Adjustment',
        created_at: new Date().toISOString()
      };

      data.inventory_transactions.unshift(txn);
      updatedVariant = variant;
    });

    if (!updatedVariant) {
      return res.status(404).json({ success: false, message: 'Variant not found' });
    }

    res.json({ success: true, data: updatedVariant, transaction: txn });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// GET /api/ready-made/admin/orders
router.get('/admin/orders', (req: Request, res: Response) => {
  try {
    const orders = db.getReadyMadeOrders();
    res.json({ success: true, data: orders });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// PATCH /api/ready-made/admin/orders/:id/status
router.patch('/admin/orders/:id/status', requirePermission('readyMade', 'edit'), (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { status, note, payment_status } = req.body;

    // Changing payment_status is a financial override restricted to Admin or Manager tier
    if (payment_status !== undefined && payment_status !== null && payment_status !== '') {
      const user = req.user;
      const isFinanceAuthorized =
        user?.role === 'admin' ||
        (user?.role === 'staff' && getStaffRoleTier(user as any) === 'manager');
      if (!isFinanceAuthorized) {
        return res.status(403).json({
          success: false,
          error: 'Permission denied: Only Shop Admin or Managers can modify payment status.',
          message: 'Permission denied: Only Shop Admin or Managers can modify payment status.',
          code: 'FINANCE_MANAGER_REQUIRED',
        });
      }
      const allowedPaymentStatuses = new Set(['pending', 'cod_pending', 'paid', 'cod_collected', 'advance_paid', 'failed', 'cancelled']);
      if (String(payment_status) === 'refunded') {
        return res.status(400).json({
          success: false,
          code: 'REFUND_ENDPOINT_REQUIRED',
          message: 'Refunds must be processed via the Refund dialog with an explicit amount and reason.',
        });
      }
      if (!allowedPaymentStatuses.has(String(payment_status))) {
        return res.status(400).json({
          success: false,
          message: 'Invalid payment status value.',
        });
      }
    }

    let updatedOrder: ReadyMadeOrder | null = null;
    let rejection: { status: number; message: string; code: string } | null = null;
    const actorName = req.user?.name || req.user?.email || 'Admin';

    db.mutate(data => {
      const order = data.ready_made_orders.find(o => o.id === id || o.order_number === id);
      if (!order) return;

      const nowIso = new Date().toISOString();
      const prevState = resolveCanonicalOrderState(order, true);

      if (status) {
        const nextCanonical = mapReadyMadeStatusToStage(String(status));
        const check = canTransitionStage(prevState.canonicalStage, nextCanonical);
        if (!check.allowed) {
          rejection = {
            status: 400,
            code: 'INVALID_STAGE_TRANSITION',
            message: check.reason || `Cannot move order from ${prevState.canonicalStage} to ${nextCanonical}.`,
          };
          return;
        }
        applyCanonicalStageFields(order, true, nextCanonical, data);
        order.status_history.push({
          status: order.order_status,
          stage: nextCanonical,
          changedBy: actorName,
          timestamp: nowIso,
          note: note || `Order status updated to ${order.order_status} by ${actorName}`,
        } as any);
        if (nextCanonical === 'cancelled') {
          restoreReadyMadeOrderInventory(data, order, note || 'Admin Cancelled Order');
          cascadeCancelChildTailoringOrders(
            data,
            order,
            actorName,
            note || `Parent order cancelled by ${actorName}`,
            nowIso
          );
        }
      }

      if (payment_status) {
        const currState = resolveCanonicalOrderState(order, true);
        if (currState.isCancelled || currState.isReturned) {
          rejection = {
            status: 400,
            code: 'ORDER_CANCELLED',
            message: 'Payment controls are locked for cancelled or returned orders.',
          };
          return;
        }
        capturePaymentSnapshot(order, true, 'ready_made_payment_status_update');
        const nextPay = String(payment_status) as any;
        const totalAmt = currState.totalAmount;
        if (nextPay === 'paid' || nextPay === 'cod_collected') {
          applyCanonicalPaymentFields(
            order,
            true,
            { paymentStatus: nextPay, paidAmount: totalAmt, dueAmount: 0 },
            data
          );
        } else if (nextPay === 'pending' || nextPay === 'cod_pending' || nextPay === 'failed' || nextPay === 'cancelled') {
          applyCanonicalPaymentFields(
            order,
            true,
            { paymentStatus: nextPay, paidAmount: 0, dueAmount: totalAmt, clearCodMeta: true },
            data
          );
        } else if (nextPay === 'advance_paid') {
          const adv = currState.paidAmount > 0 ? currState.paidAmount : Math.round(totalAmt * 0.5);
          applyCanonicalPaymentFields(
            order,
            true,
            { paymentStatus: 'advance_paid', paidAmount: adv, dueAmount: Math.max(0, totalAmt - adv) },
            data
          );
        }
      }

      order.updated_at = nowIso;
      const afterState = resolveCanonicalOrderState(order, true);
      appendAuditLog(data, {
        category: payment_status && !status ? 'payment' : 'order',
        action: payment_status && !status ? 'payment_status_updated' : 'order_stage_updated',
        targetId: order.id,
        targetLabel: order.order_number,
        orderNumber: order.order_number,
        summary: `Updated ${order.order_number} (${prevState.canonicalStage} → ${afterState.canonicalStage}, ${prevState.paymentStatus} → ${afterState.paymentStatus})`,
        actorId: req.user?.id,
        actorName,
        actorRole: req.user?.role,
        before: {
          stage: prevState.canonicalStage,
          paymentStatus: prevState.paymentStatus,
          paidAmount: prevState.paidAmount,
          dueAmount: prevState.dueAmount,
        },
        after: {
          stage: afterState.canonicalStage,
          paymentStatus: afterState.paymentStatus,
          paidAmount: afterState.paidAmount,
          dueAmount: afterState.dueAmount,
        },
      });
      updatedOrder = order;
    });

    if (rejection) {
      return res.status(rejection.status).json({
        success: false,
        code: rejection.code,
        error: rejection.message,
        message: rejection.message,
      });
    }

    if (!updatedOrder) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }

    res.json({ success: true, data: updatedOrder });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// GET /api/ready-made/admin/coupons
router.get('/admin/coupons', (req: Request, res: Response) => {
  try {
    const coupons = db.getCoupons();
    res.json({ success: true, data: coupons });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// POST /api/ready-made/admin/coupons
router.post('/admin/coupons', requirePermission('readyMade', 'create'), (req: Request, res: Response) => {
  try {
    const payload = req.body || {};
    const code = String(payload.code || '').toUpperCase().trim();
    if (!code) {
      return res.status(400).json({ success: false, message: 'Coupon code is required' });
    }
    const discountType = payload.discount_type === 'fixed' ? 'fixed' : 'percentage';
    const discountValue = Number(payload.discount_value);
    if (isNaN(discountValue) || discountValue <= 0) {
      return res.status(400).json({ success: false, message: 'Discount value must be greater than 0' });
    }
    if (discountType === 'percentage' && discountValue > 100) {
      return res.status(400).json({ success: false, message: 'Percentage discount cannot exceed 100%' });
    }

    const exists = db.getCoupons().some(c => c.code.toUpperCase() === code);
    if (exists) {
      return res.status(409).json({ success: false, message: `Coupon "${code}" already exists` });
    }

    const maxDiscountNum = payload.max_discount !== undefined && payload.max_discount !== null && payload.max_discount !== ''
      ? Math.max(0, Number(payload.max_discount))
      : undefined;
    const usageLimitNum = payload.usage_limit !== undefined && payload.usage_limit !== null && payload.usage_limit !== ''
      ? Math.max(1, Number(payload.usage_limit))
      : undefined;

    const newCoupon: any = {
      id: payload.id || `cpn-${Date.now()}`,
      code,
      discount_type: discountType,
      discount_value: discountValue,
      min_order_amount: Math.max(0, Number(payload.min_order_amount) || 0),
      ...(maxDiscountNum && maxDiscountNum > 0 ? { max_discount: maxDiscountNum } : {}),
      ...(usageLimitNum && !isNaN(usageLimitNum) ? { usage_limit: usageLimitNum } : {}),
      used_count: 0,
      active: payload.active !== false,
      ...(payload.expires_at ? { expires_at: new Date(payload.expires_at).toISOString() } : {})
    };

    db.mutate(data => {
      data.coupons.unshift(newCoupon);
      appendAuditLog(data, {
        category: 'catalog',
        action: 'coupon_created',
        targetId: newCoupon.id,
        targetLabel: newCoupon.code,
        summary: `Created coupon "${newCoupon.code}" (${newCoupon.discount_type === 'percentage' ? `${newCoupon.discount_value}%` : `৳${newCoupon.discount_value}`})`,
        actorId: (req as AuthenticatedRequest).user?.id,
        actorName: (req as AuthenticatedRequest).user?.name || (req as AuthenticatedRequest).user?.email || 'Admin',
        actorRole: (req as AuthenticatedRequest).user?.role,
        after: { code: newCoupon.code, discount_type: newCoupon.discount_type, discount_value: newCoupon.discount_value, active: newCoupon.active },
      });
    });

    res.status(201).json({ success: true, data: newCoupon });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// PUT /api/ready-made/admin/coupons/:id
router.put('/admin/coupons/:id', requirePermission('readyMade', 'edit'), (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const payload = req.body || {};

    const existing = db.getCoupons().find(c => c.id === id);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Coupon not found' });
    }

    const nextCode = payload.code !== undefined ? String(payload.code).toUpperCase().trim() : existing.code;
    if (!nextCode) {
      return res.status(400).json({ success: false, message: 'Coupon code cannot be empty' });
    }
    if (db.getCoupons().some(c => c.id !== id && c.code.toUpperCase() === nextCode)) {
      return res.status(409).json({ success: false, message: `Coupon "${nextCode}" already exists` });
    }

    const nextType = payload.discount_type !== undefined
      ? (payload.discount_type === 'fixed' ? 'fixed' : 'percentage')
      : existing.discount_type;
    const nextValue = payload.discount_value !== undefined ? Number(payload.discount_value) : existing.discount_value;
    if (isNaN(nextValue) || nextValue <= 0) {
      return res.status(400).json({ success: false, message: 'Discount value must be greater than 0' });
    }
    if (nextType === 'percentage' && nextValue > 100) {
      return res.status(400).json({ success: false, message: 'Percentage discount cannot exceed 100%' });
    }

    let updatedCoupon: any = null;
    db.mutate(data => {
      const target: any = data.coupons.find(c => c.id === id);
      if (!target) return;
      const beforeCoupon = {
        code: target.code,
        discount_type: target.discount_type,
        discount_value: target.discount_value,
        active: target.active,
      };
      target.code = nextCode;
      target.discount_type = nextType;
      target.discount_value = nextValue;
      if (payload.min_order_amount !== undefined) {
        target.min_order_amount = Math.max(0, Number(payload.min_order_amount) || 0);
      }
      if (payload.max_discount !== undefined) {
        const md = Number(payload.max_discount);
        if (payload.max_discount === null || payload.max_discount === '' || isNaN(md) || md <= 0) {
          delete target.max_discount;
        } else {
          target.max_discount = md;
        }
      }
      if (payload.usage_limit !== undefined) {
        const ul = Number(payload.usage_limit);
        if (payload.usage_limit === null || payload.usage_limit === '' || isNaN(ul) || ul <= 0) {
          delete target.usage_limit;
        } else {
          target.usage_limit = ul;
        }
      }
      if (payload.active !== undefined) {
        target.active = Boolean(payload.active);
      }
      if (payload.expires_at !== undefined) {
        if (payload.expires_at === null || payload.expires_at === '') {
          delete target.expires_at;
        } else {
          const parsed = new Date(payload.expires_at);
          if (!isNaN(parsed.getTime())) {
            target.expires_at = parsed.toISOString();
          }
        }
      }
      updatedCoupon = target;
      appendAuditLog(data, {
        category: 'catalog',
        action: 'coupon_updated',
        targetId: id,
        targetLabel: target.code,
        summary: `Updated coupon "${target.code}"`,
        actorId: (req as AuthenticatedRequest).user?.id,
        actorName: (req as AuthenticatedRequest).user?.name || (req as AuthenticatedRequest).user?.email || 'Admin',
        actorRole: (req as AuthenticatedRequest).user?.role,
        before: beforeCoupon,
        after: { code: target.code, discount_type: target.discount_type, discount_value: target.discount_value, active: target.active },
      });
    });

    res.json({ success: true, data: updatedCoupon });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// DELETE /api/ready-made/admin/coupons/:id
router.delete('/admin/coupons/:id', requirePermission('readyMade', 'delete'), (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    let deleted = false;
    db.mutate(data => {
      const idx = data.coupons.findIndex(c => c.id === id);
      if (idx !== -1) {
        const target = data.coupons[idx];
        data.coupons.splice(idx, 1);
        deleted = true;
        appendAuditLog(data, {
          category: 'catalog',
          action: 'coupon_deleted',
          targetId: id,
          targetLabel: target.code || id,
          summary: `Deleted coupon "${target.code || id}"`,
          actorId: (req as AuthenticatedRequest).user?.id,
          actorName: (req as AuthenticatedRequest).user?.name || (req as AuthenticatedRequest).user?.email || 'Admin',
          actorRole: (req as AuthenticatedRequest).user?.role,
          before: { code: target.code, discount_value: target.discount_value },
        });
      }
    });
    if (!deleted) {
      return res.status(404).json({ success: false, message: 'Coupon not found' });
    }
    res.json({ success: true, message: 'Coupon deleted' });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
});

export default router;
